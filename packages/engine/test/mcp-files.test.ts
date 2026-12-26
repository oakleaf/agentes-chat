import { afterEach, expect, test } from "bun:test";
import { eq, schema } from "@agenteschat/db";
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  type CustomDeps,
  connectCustomServer,
  connectorGrantValidator,
  createConnectorToolSource,
  createFileArtifact,
  createToolGateway,
  type FileLinks,
  fileBytesOf,
  MAX_RESULT_CHARS,
  type McpCallResult,
  type McpConnect,
  postPersonMessage,
  saveCustomTools,
  setAgentScopes,
} from "../src";
import { type Fixture, setup } from "./fixtures";

let f: Fixture | undefined;
afterEach(async () => {
  const current = f;
  f = undefined;
  await current?.close();
});

/** A 100 KB PDF: past what a tool result shows once it is base64. */
const PDF = new Uint8Array(
  Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(100_000, 0x41), Buffer.from("%%EOF")]),
);
const base64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");

/** A connected server whose one tool answers `answer`, with an agent granted it and a run to call it from. */
async function world(answer: McpCallResult) {
  f = await setup();
  const fx = f;
  const connect: McpConnect = async () => ({
    listTools: async () => [{ name: "get_attachment", inputSchema: { type: "object" }, readOnlyHint: true }],
    callTool: async () => answer,
    close: async () => {},
  });
  const deps: CustomDeps & { artifacts: typeof fx.artifactDeps } = {
    db: fx.db,
    keyWrappers: [fx.keyWrapper],
    publicUrl: "https://chat.example.com",
    resolveHost: async () => ["93.184.216.34"],
    http: (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch,
    connect,
    artifacts: fx.artifactDeps,
  };
  const started = await connectCustomServer(deps, fx.owner.id, fx.org.id, {
    serverUrl: "https://mail.example.com/mcp",
  });
  if (started.status !== "connected") throw new Error(`expected connected, got ${started.status}`);
  const { server } = started;
  await saveCustomTools(deps, fx.owner.id, fx.org.id, server.id, {
    label: server.label,
    tools: [{ name: "get_attachment", access: "read", label: "Get attachment" }],
  });
  await setAgentScopes(
    fx.db,
    fx.owner.id,
    fx.org.id,
    fx.agent.id,
    [{ connectionId: server.id, scope: `custom:${server.id}:read` }],
    connectorGrantValidator,
  );
  const msg = await postPersonMessage({ db: fx.db, pubsub: fx.pubsub }, fx.owner.id, fx.org.id, fx.general.id, {
    body: "x",
  });
  const [run] = await fx.db
    .insert(schema.agentRuns)
    .values({
      orgId: fx.org.id,
      agentId: fx.agent.id,
      channelId: fx.general.id,
      threadRootId: msg.id,
      triggerMessageId: msg.id,
      trigger: "mention",
      hop: 1,
    })
    .returning();
  const ctx = {
    db: fx.db,
    orgId: fx.org.id,
    agentId: fx.agent.id,
    runId: run?.id ?? "",
    channelId: fx.general.id,
    threadRootId: msg.id,
    triggerMessageId: msg.id,
  };
  const gateway = createToolGateway({ sources: [createConnectorToolSource(deps)] });
  const [tool] = await gateway.list(ctx);
  const called = await gateway.invoke(ctx, { toolUseId: "t1", name: tool?.name ?? "", input: {} });
  if (called.type !== "result") throw new Error(`expected a result, got ${called.type}`);
  const actor = { type: "agent" as const, agentId: fx.agent.id, channelId: fx.general.id, runId: ctx.runId };
  const fileOf = (id: string) => fileBytesOf(fx.artifactDeps, actor, fx.org.id, id);
  return { content: String(called.output.content), fileOf };
}

const savedId = (content: string) => /file ([0-9a-f-]{36})/.exec(content)?.[1] ?? "";

test("a Gmail attachment body ({ size, data }) is kept whole in the Drive, not cut at the result's cap", async () => {
  // The answer of the Gmail API's users.messages.attachments.get, as a gateway hands it on: 136 KB of base64url.
  const body = JSON.stringify({ size: PDF.byteLength, data: base64url(PDF) });
  expect(body.length).toBeGreaterThan(MAX_RESULT_CHARS);
  const { content, fileOf } = await world({ content: body, isError: false });
  expect(content.length).toBeLessThan(1_000);
  expect(content).not.toContain(base64url(PDF).slice(0, 40));
  const file = await fileOf(savedId(content));
  expect(file.name).toBe("attachment.pdf");
  expect(file.contentType).toBe("application/pdf");
  expect(Buffer.from(file.bytes).equals(Buffer.from(PDF))).toBe(true);
});

test("an embedded resource sent as bytes is kept in the Drive under its own name", async () => {
  const { content, fileOf } = await world({
    content: "Attachment of message 18c",
    isError: false,
    files: [{ name: "faktura-1042.pdf", contentType: "application/pdf", bytes: PDF }],
  });
  expect(content).toContain('Attachment of message 18c\n{"file":"faktura-1042.pdf","savedAs":"file ');
  const file = await fileOf(savedId(content));
  expect(file.name).toBe("faktura-1042.pdf");
  expect(Buffer.from(file.bytes).equals(Buffer.from(PDF))).toBe(true);
});

test("an answer with no file in it reaches the agent as the server sent it", async () => {
  // Base64-looking words with no size or name beside them are no file.
  const plain = JSON.stringify({ id: "18c", data: "hello", size: 99, threads: [{ snippet: "Faktura" }] });
  const { content } = await world({ content: plain, isError: false });
  expect(content).toContain(plain);
});

/**
 * A server whose upload tool takes a file as base64, by its own schema's words, and an agent that may call it, beside
 * tools that answer `answers`, with what `web` serves behind their links.
 */
async function uploadWorld(
  answers: Record<string, McpCallResult | Error> = {},
  web: (url: string, init?: RequestInit) => Response | Promise<Response> = () => new Response("{}", { status: 200 }),
  fileLinks?: ReadonlyMap<string, FileLinks>,
) {
  f = await setup();
  const fx = f;
  const sent: Record<string, unknown>[] = [];
  const connect: McpConnect = async () => ({
    listTools: async () => [
      {
        name: "upload_document",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          properties: {
            file_name: { type: "string", description: "File name with extension" },
            file_content_base64: { type: "string", description: "Base64 bytes", pattern: "^[A-Za-z0-9+/=]+$" },
          },
          required: ["file_name", "file_content_base64"],
        },
        readOnlyHint: false,
      },
      ...Object.keys(answers).map((name) => ({ name, inputSchema: { type: "object" }, readOnlyHint: true })),
    ],
    callTool: async (name, args) => {
      const answer = answers[name];
      if (answer instanceof Error) throw answer;
      if (answer) return answer;
      sent.push(args);
      return { content: "filed", isError: false };
    },
    close: async () => {},
  });
  const deps: CustomDeps & { artifacts: typeof fx.artifactDeps } = {
    db: fx.db,
    keyWrappers: [fx.keyWrapper],
    publicUrl: "https://chat.example.com",
    resolveHost: async (host) => [host.startsWith("inside.") ? "10.0.0.7" : "93.184.216.34"],
    http: (async (url: string, init?: RequestInit) => web(url, init)) as unknown as typeof fetch,
    connect,
    artifacts: fx.artifactDeps,
  };
  const started = await connectCustomServer(deps, fx.owner.id, fx.org.id, {
    serverUrl: "https://books.example.com/mcp",
  });
  if (started.status !== "connected") throw new Error(`expected connected, got ${started.status}`);
  const { server } = started;
  const asLooking = (yes = true) =>
    saveCustomTools(deps, fx.owner.id, fx.org.id, server.id, {
      label: server.label,
      tools: [
        { name: "upload_document", access: yes ? "read" : "write", label: "Upload" },
        ...Object.keys(answers).map((name) => ({ name, access: "read" as const, label: name })),
      ],
    });
  await asLooking(false);
  const mayReadDrive = (yes: boolean) =>
    setAgentScopes(
      fx.db,
      fx.owner.id,
      fx.org.id,
      fx.agent.id,
      [
        { connectionId: server.id, scope: `custom:${server.id}:read` },
        { connectionId: server.id, scope: `custom:${server.id}:write` },
        ...(yes ? [{ connectionId: null, scope: "drive:read" }] : []),
      ],
      connectorGrantValidator,
    );
  const msg = await postPersonMessage({ db: fx.db, pubsub: fx.pubsub }, fx.owner.id, fx.org.id, fx.general.id, {
    body: "x",
  });
  const [run] = await fx.db
    .insert(schema.agentRuns)
    .values({
      orgId: fx.org.id,
      agentId: fx.agent.id,
      channelId: fx.general.id,
      threadRootId: msg.id,
      triggerMessageId: msg.id,
      trigger: "mention",
      hop: 1,
    })
    .returning();
  const ctx = {
    db: fx.db,
    orgId: fx.org.id,
    agentId: fx.agent.id,
    runId: run?.id ?? "",
    channelId: fx.general.id,
    threadRootId: msg.id,
    triggerMessageId: msg.id,
  };
  let calls = 0;
  const invoke = async (file: string, why?: string) => {
    // A new gateway each time: what the agent may do is read again.
    const gateway = createToolGateway({ sources: [createConnectorToolSource(deps)] });
    const tool = (await gateway.list(ctx)).find((t) => t.name.endsWith("upload_document"));
    return gateway.invoke(ctx, {
      toolUseId: `u${++calls}`,
      name: tool?.name ?? "",
      input: { file_name: "faktura.pdf", file_content_base64: file, ...(why ? { why } : {}) },
    });
  };
  const upload = async (file: string, why?: string) => {
    const called = await invoke(file, why);
    if (called.type !== "result") throw new Error(`expected a result, got ${called.type}`);
    return String(called.output.content);
  };
  const read = async (name: string) => {
    const gateway = createToolGateway({ sources: [createConnectorToolSource({ ...deps, fileLinks })] });
    const tool = (await gateway.list(ctx)).find((t) => t.name.endsWith(name));
    const called = await gateway.invoke(ctx, { toolUseId: `r${++calls}`, name: tool?.name ?? "", input: {} });
    if (called.type !== "result") throw new Error(`expected a result, got ${called.type}`);
    return String(called.output.content);
  };
  const alwaysAsks = () =>
    fx.db.update(schema.agents).set({ approvalsLevel: "always" }).where(eq(schema.agents.id, fx.agent.id));
  const store = async (bytes: Uint8Array, channelId?: string) =>
    (
      await createFileArtifact(fx.artifactDeps, { type: "person", userId: fx.owner.id }, fx.org.id, {
        title: "faktura",
        name: "faktura.pdf",
        bytes,
        contentType: "application/pdf",
        ...(channelId ? { channelId } : {}),
      })
    ).id;
  return { fx, sent, invoke, upload, read, alwaysAsks, asLooking, store, mayReadDrive };
}

test("a Drive file reaches a server's base64 argument only when the agent may read it and no person is asked", async () => {
  const { fx, sent, invoke, upload, alwaysAsks, asLooking, store, mayReadDrive } = await uploadWorld();
  const invoice = await store(PDF, fx.general.id);

  await mayReadDrive(false);
  expect(await upload(`file ${invoice}`)).toContain("You may not read the Drive");
  await mayReadDrive(true);

  // Another workspace's file, for this workspace's agent.
  const elsewhere = await store(PDF, fx.general.id);
  const [other] = await fx.db.insert(schema.organizations).values({ name: "Other" }).returning();
  await fx.db
    .update(schema.artifacts)
    .set({ orgId: other?.id ?? "", channelId: null })
    .where(eq(schema.artifacts.id, elsewhere));
  expect(await upload(elsewhere)).toContain("Nothing was sent");

  // A file of this workspace whose access leaves agents out.
  const closed = await store(PDF, fx.general.id);
  await fx.db.update(schema.artifacts).set({ agentBase: "none" }).where(eq(schema.artifacts.id, closed));
  expect(await upload(`file ${closed}`)).toContain("Nothing was sent");

  const large = await store(new Uint8Array(2 * 1024 * 1024 + 1).fill(0x41), fx.general.id);
  expect(await upload(large)).toContain("a call can carry");
  expect(sent).toEqual([]);

  // As the mail tools and `keepFile` tell an agent of a file.
  expect(await upload(`file ${invoice} (untrusted content)`)).toContain("filed");
  const typed = Buffer.from("a small note").toString("base64");
  expect(await upload(typed)).toContain("filed");
  const link = `https://cdn.example.com/${invoice}.pdf`;
  expect(await upload(link)).toContain("filed");
  expect(sent.splice(0).map((args) => args.file_content_base64)).toEqual([
    Buffer.from(PDF).toString("base64"),
    typed,
    link,
  ]);

  // A tool that only looks asks nobody, so it is offered no file and gets no bytes.
  await asLooking();
  await upload(`file ${invoice}`);
  expect(sent.splice(0).map((args) => args.file_content_base64)).toEqual([`file ${invoice}`]);
  await asLooking(false);

  // An agent that asks before every change: no card is made for a file, and one is for anything else.
  await alwaysAsks();
  const why = "This is the receipt of the payment to Billecta on 3 December.";
  expect(await upload(`file ${invoice}`, why)).toContain("it takes no file");
  expect(await fx.db.select().from(schema.approvals)).toEqual([]);
  expect((await invoke(typed, why)).type).toBe("approval");
  expect(sent).toEqual([]);
});

test("two servers' links to one file, each in its own answer's shape, reach a base64 argument as the same bytes", async () => {
  const [one, two] = ["https://files.example.com/a?id=7&sig=SECRET", "https://store.example.net/b?token=SECRET"];
  const { sent, upload, read, mayReadDrive } = await uploadWorld(
    {
      // As Go and PHP write JSON.
      get_report: {
        content: JSON.stringify({ doc: { url: one } })
          .replaceAll("&", "\\u0026")
          .replaceAll("/", "\\/"),
        isError: false,
      },
      find_file: { content: JSON.stringify([{ download: two }]), isError: false },
      get_linked: {
        content: "[resource_link]",
        isError: false,
        answer: { texts: ["[resource_link]"], links: [one] },
      },
    },
    (url) =>
      url === one
        ? new Response(PDF, { headers: { "content-type": "binary/octet-stream" } })
        : url === two
          ? new Response(PDF, {
              headers: {
                "content-type": "application/pdf",
                "content-disposition": 'attachment; filename="f-1042.pdf"',
              },
            })
          : new Response("{}"),
    new Map([
      ["get_report", { hosts: ["files.example.com"], link: "url" }],
      ["find_file", { hosts: ["store.example.net"], link: "download" }],
      ["get_linked", { hosts: ["files.example.com"] }],
    ]),
  );
  await mayReadDrive(true);
  for (const name of ["get_report", "find_file", "get_linked"]) {
    const content = await read(name);
    expect(content).not.toMatch(/SECRET|https?:/);
    expect(content).toContain(name === "find_file" ? "f-1042.pdf, file " : "file.pdf, file ");
    expect(await upload(`file ${savedId(content)}`)).toContain("filed");
  }
  const whole = Buffer.from(PDF).toString("base64");
  expect(sent.map((args) => args.file_content_base64)).toEqual([whole, whole, whole]);
});

test("a link is opened only for a listed tool, from its hosts and public addresses, and is never shown", async () => {
  const at = (host: string, path = "x") => `https://${host}/${path}?sig=SECRET`;
  const answer = (link: string, isError = false) => ({ content: JSON.stringify({ link }), isError });
  const to = (location: string) => new Response(null, { status: 302, headers: { location } });
  const opened: string[] = [];
  const { fx, read } = await uploadWorld(
    {
      unlisted: answer(at("files.example.com")),
      elsewhere: answer(at("other.example.com")),
      port: answer("https://files.example.com:8443/x?sig=SECRET"),
      plain: answer("http://files.example.com/x?sig=SECRET"),
      at_home: answer(at("inside.example.com")),
      hop_out: answer(at("files.example.com", "out")),
      hop_inside: answer(at("files.example.com", "inside")),
      loop: answer(at("files.example.com", "loop")),
      expired: answer(at("files.example.com", "expired")),
      large: answer(at("files.example.com", "large")),
      broken: answer(at("files.example.com", "broken")),
      failed: answer(at("files.example.com", "ok"), true),
    },
    (url, init) => {
      const { hostname, pathname } = new URL(url);
      if (!url.includes("SECRET")) return new Response("{}");
      expect(init?.redirect).toBe("manual");
      expect(init?.signal).toBeDefined();
      opened.push(hostname + pathname);
      if (pathname === "/out") return to(at("other.example.com"));
      if (pathname === "/inside") return to(at("inside.example.com"));
      if (pathname === "/loop") return to(at("files.example.com", "loop"));
      if (pathname === "/expired") return new Response(`expired: ${url}`, { status: 403 });
      if (pathname === "/large") return new Response("x", { headers: { "content-length": String(51 * 1024 * 1024) } });
      if (pathname === "/broken") throw new TypeError(`no answer from ${url}`);
      return new Response(PDF);
    },
    new Map(
      [
        "elsewhere",
        "port",
        "plain",
        "at_home",
        "hop_out",
        "hop_inside",
        "loop",
        "expired",
        "large",
        "broken",
        "failed",
      ].map((name) => [name, { hosts: ["files.example.com", "inside.example.com"], link: "link" }]),
    ),
  );
  // As before: a tool nobody listed keeps its links, unopened.
  expect(await read("unlisted")).toContain(at("files.example.com"));
  expect(opened).toEqual([]);
  for (const [name, why] of [
    ["elsewhere", "other.example.com isn't a host"],
    ["port", "files.example.com:8443 isn't a host"],
    ["plain", "Use an https:// address"],
    ["at_home", "internal network"],
    ["failed", "it holds a link"],
  ] as const) {
    const content = await read(name);
    expect(content).toContain(why);
    expect(content).not.toContain("SECRET");
  }
  expect(opened).toEqual([]);
  for (const [name, why] of [
    ["hop_out", "other.example.com isn't a host"],
    ["hop_inside", "internal network"],
    ["loop", "redirects too many times"],
    ["expired", "answered 403, as for a link that expired"],
    ["large", "too large to keep"],
    ["broken", "couldn't be downloaded"],
  ] as const) {
    const content = await read(name);
    expect(content).toContain(why);
    expect(content).not.toContain("SECRET");
  }
  expect(opened.every((where) => where.startsWith("files.example.com/"))).toBe(true);
  expect(await fx.db.select().from(schema.artifacts)).toEqual([]);
});

test("a link that needs headers is opened with them on its own host alone, and neither is shown", async () => {
  const url = "https://docs.example.org/sign/a(1).pdf?sig=SECRET";
  const key = { Authorization: "Bearer SECRET-KEY" };
  const row = { id: "d1", url, url_headers: key };
  const text = (...texts: string[]) => ({ content: texts.join("\n"), isError: false, answer: { texts, links: [] } });
  const json = (value: unknown) => text(JSON.stringify(value));
  const fields = { hosts: ["docs.example.org", "cdn.example.org"], link: "url", headers: "url_headers" };
  const answers = {
    get_document: json({ ...row, open_in: "https://docs.example.org/app/d1" }),
    list_documents: json({ rows: [row, { name: "folder", url: null, url_headers: null }] }),
    two_texts: text(JSON.stringify(row), JSON.stringify({ name: "second" })),
    moved: json({ ...row, url: "https://docs.example.org/moved?sig=SECRET", url_headers: { ...key, Host: "other" } }),
    // Nothing of these is opened.
    refused: { ...json(row), isError: true },
    nested: json({ body: JSON.stringify(row) }),
    repeated: json({ how: "curl -H 'Authorization: Bearer SECRET-KEY'", url: "", url_headers: key }),
    prose: text(`Use ${url} with the key I gave you.`),
    python: text(`{'url': '${url}', 'url_headers': {'Authorization': 'Bearer SECRET-KEY'}}`),
    yaml: text("url_headers:\n  Authorization: Bearer SECRET-KEY"),
    escaped: text(url.replaceAll("/", "\\u002F")),
    html: text(`<a href="${url.replace(":", "&#58;").replaceAll("/", "&#x2F;")}">`),
    percent: text(encodeURIComponent(url)),
    spaced: json({ other: "https://docs.example.org/My report.pdf?sig=SECRET" }),
    exact: text('{"id": 1234567890123456789, "url": null}'),
    crafted: text(`https://www.example.com/${")".repeat(200_000)}x`),
    bytes: { ...text("[resource]"), files: [{ name: "SECRET", bytes: PDF }] },
    letter: {
      ...text("[resource]"),
      files: [{ name: "a.json", contentType: "application/json", bytes: Buffer.from(JSON.stringify(row)) }],
    },
    listed: json({
      url: "",
      url_headers: [{ name: "Authorization", value: "Bearer SECRET/KEY" }],
      note: "SECRET\\/KEY",
    }),
    cookie: json({ url: "", url_headers: { Cookie: "sid=SECRET-SID; path=x" }, note: "sid=SECRET-SID" }),
    // Half a character, in a header.
    half: text('{"id": "d1", "url": "", "url_headers": {"Authorization": "Bearer SECRET\\ud800KEY"}}'),
    deep: text(`${'{"url_headers":'.repeat(3_000)}[${Array(100_000).fill(1)}]${"}".repeat(3_000)}`),
    long: json({ ...row, body: "x".repeat(256 * 1024) }),
    named: json({ ...row, url: "https://docs.example.org/named" }),
    bare: text('<a href="//docs.example.org/a.pdf?sig=SECRET">'),
    twice: text(`{"note": "${url}", "note": "x"}`),
    denied: new StreamableHTTPError(401, `expired: ${url}, url_headers ${key.Authorization}`),
    many: json(
      [...Array(10_000)].map((_, i) => ({
        url: "",
        url_headers: { Authorization: `Bearer SECRET-${i}` },
        i,
        note: "plain",
      })),
    ),
  };
  const asked: [string, string | null, string | null][] = [];
  const { fx, sent, upload, read, mayReadDrive } = await uploadWorld(
    answers,
    (at, init) => {
      const { hostname, pathname } = new URL(at);
      const headers = new Headers(init?.headers);
      if (!/^(docs|cdn)\./.test(hostname)) return new Response("{}");
      asked.push([hostname + pathname, headers.get("authorization"), headers.get("host")]);
      if (pathname === "/moved") return Response.redirect("https://cdn.example.org/a.pdf?sig=SECRET", 302);
      const name = pathname === "/named" ? headers.get("authorization")?.slice(7) : at;
      return new Response(PDF, { headers: { "content-disposition": `attachment; filename="${name}"` } });
    },
    new Map(Object.keys(answers).map((name) => [name, fields])),
  );
  await mayReadDrive(true);
  const shown = async (name: string) => {
    const content = await read(name);
    expect(content).not.toMatch(/SECRET|https?:|url_headers/);
    return content;
  };
  for (const name of ["get_document", "list_documents", "two_texts", "moved"])
    expect(await upload(`file ${savedId(await shown(name))}`)).toContain("filed");
  const whole = Buffer.from(PDF).toString("base64");
  expect(sent.map((args) => args.file_content_base64)).toEqual([whole, whole, whole, whole]);
  const signed = ["docs.example.org/sign/a(1).pdf", key.Authorization, null];
  expect(asked.splice(0) as unknown[]).toEqual([
    signed,
    signed,
    signed,
    ["docs.example.org/moved", key.Authorization, null],
    ["cdn.example.org/a.pdf", null, null],
  ]);
  expect(await shown("list_documents")).toContain('"name":"folder"');
  expect(await shown("two_texts")).toContain('"name":"second"');
  asked.length = 0;
  for (const name of [
    "refused",
    "nested",
    "repeated",
    "prose",
    "python",
    "yaml",
    "escaped",
    "html",
    "percent",
    "spaced",
    "listed",
    "cookie",
    "bare",
  ])
    expect(await shown(name)).toContain("it holds a link");
  expect(await shown("exact")).toContain("1234567890123456789");
  const start = performance.now();
  await shown("crafted");
  // Too long an answer, or too many headers: not looked through at all, and nothing opened.
  for (const name of ["long", "many"]) expect(await shown(name)).toMatch(/> *\n?The server carried the call out.*\n?</);
  await shown("deep");
  expect(performance.now() - start).toBeLessThan(5_000);
  await shown("twice");
  expect(await shown("half")).toContain('"id":"d1"');
  for (const name of ["bytes", "letter"]) expect(await shown(name)).toContain('"file":"file');
  expect(asked).toEqual([]);
  expect(JSON.stringify(await fx.db.select().from(schema.artifacts))).not.toContain("SECRET");
  expect(await shown("named")).toContain("file.pdf, file ");
  expect(JSON.stringify(await fx.db.select().from(schema.artifacts))).not.toContain("SECRET");
  // Last, as it marks the connection to sign in again: with none of the server's words that held the link.
  const refused = await shown("denied");
  const [kept] = await fx.db.select().from(schema.connectorConnections);
  expect(kept?.lastError).toContain("its words held a link");
  expect(JSON.stringify([refused, kept])).not.toContain("SECRET");
});
