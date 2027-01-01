import { afterEach, expect, test } from "bun:test";
import { schema } from "@agenteschat/db";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import {
  CONFIDENTIAL_META_KEY,
  type ConnectorDeps,
  connectCustomServer,
  createApiKeyConnection,
  createConnectorToolSource,
  createToolGateway,
  fileBytesOf,
  MAX_RESULT_CHARS,
  type McpConnect,
  mcpSessionOver,
  postPersonMessage,
  saveCustomTools,
  setOrgLimits,
  type ToolContext,
} from "../src";
import { type Fixture, setup } from "./fixtures";

let f: Fixture;
afterEach(async () => {
  const current = f;
  f = undefined as unknown as Fixture;
  await current?.close();
});

/** A 100 KB PDF: past what a tool result holds once it is base64. */
const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(100_000, 0x41), Buffer.from("%%EOF")]);

const text = (value: unknown) => ({
  type: "text" as const,
  text: typeof value === "string" ? value : JSON.stringify(value),
});
const blob = (uri: string, mimeType: string, bytes: Buffer) => ({
  type: "resource" as const,
  resource: { uri, mimeType, blob: bytes.toString("base64") },
});

/** An agent's run with a mail server connected by address (`mail_get_attachment`) and GitHub from the catalog. */
async function world() {
  f = await setup();
  const fx = f;
  let answer: CallToolResult = { content: [] };
  const connect: McpConnect = async () => {
    const server = new McpServer({ name: "files", version: "1" });
    for (const name of ["get_attachment", "get_file_contents"])
      server.registerTool(name, { description: name, annotations: { readOnlyHint: true } }, async () => answer);
    const [client, end] = InMemoryTransport.createLinkedPair();
    await server.connect(end);
    return mcpSessionOver(client);
  };
  const deps: ConnectorDeps = {
    db: fx.db,
    keyWrappers: [fx.keyWrapper],
    publicUrl: "https://chat.example.com",
    resolveHost: async () => ["93.184.216.34"],
    connect,
  };
  const started = await connectCustomServer(deps, fx.owner.id, fx.org.id, {
    initialAgentIds: [fx.agent.id],
    serverUrl: "https://mail.example.com/mcp",
    apiKey: "test-key-123456",
    label: "Mail",
  });
  if (started.status !== "connected") throw new Error(`expected connected, got ${started.status}`);
  await saveCustomTools(deps, fx.owner.id, fx.org.id, started.server.id, {
    label: "Mail",
    tools: [{ name: "get_attachment", access: "read", label: "Get an attachment" }],
  });
  await createApiKeyConnection(deps, fx.owner.id, fx.org.id, {
    initialAgentIds: [fx.agent.id],
    connector: "github",
    apiKey: "test-key-123456",
  });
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
      status: "done",
    })
    .returning();
  const ctx: ToolContext = {
    db: fx.db,
    orgId: fx.org.id,
    agentId: fx.agent.id,
    runId: run?.id ?? "",
    channelId: fx.general.id,
    threadRootId: msg.id,
    triggerMessageId: msg.id,
  };
  const source = createConnectorToolSource({
    ...deps,
    artifacts: fx.artifactDeps,
    callerIdentity: new Map([["mail.example.com", "test-secret-".padEnd(32, "x")]]),
  });
  const gateway = createToolGateway({ sources: [source] });
  return {
    /** What the agent is given when the server answers this. */
    async call(result: CallToolResult, over: Partial<ToolContext> = {}, name = "mail_get_attachment") {
      answer = result;
      const called = await gateway.invoke({ ...ctx, ...over }, { toolUseId: Bun.randomUUIDv7(), name, input: {} });
      if (called.type !== "result") throw new Error(`expected a result, got ${called.type}`);
      return called.output;
    },
    kept: () => fx.db.select().from(schema.artifacts),
    fileOf: (id: string) =>
      fileBytesOf(
        fx.artifactDeps,
        { type: "agent", agentId: fx.agent.id, channelId: fx.general.id, runId: ctx.runId },
        fx.org.id,
        id,
      ),
  };
}

const savedId = (content: string) =>
  /kept whole as file ([0-9a-f-]{36}) \(untrusted content\)/.exec(content)?.[1] ?? "";

test("a file's bytes in a JSON answer (the Gmail API's { size, data }) are kept whole and read, never cut", async () => {
  const w = await world();
  const data = PDF.toString("base64url");
  expect(data.length).toBeGreaterThan(MAX_RESULT_CHARS);
  // Its JSON is one block among others.
  const out = await w.call({ content: [text("Attachment:"), text({ id: "a1", size: PDF.byteLength, data })] });
  expect(out.content).toStartWith("<external_data");
  expect(out.content).toContain(`{"id":"a1","size":${PDF.byteLength},"data":"[file attachment.pdf: read below]"}`);
  expect(out.content).not.toContain(data.slice(0, 40));
  expect(out.images?.map((i) => i.mediaType)).toEqual(["application/pdf"]);
  const file = await w.fileOf(savedId(out.content));
  expect([file.name, file.contentType]).toEqual(["attachment.pdf", "application/pdf"]);
  expect(PDF.equals(Buffer.from(file.bytes))).toBe(true);
  // It is where the agent works, and nowhere else.
  expect(await w.kept()).toEqual([
    expect.objectContaining({
      channelId: f.general.id,
      untrusted: true,
      share: "conversation",
      createdById: f.agent.id,
    }),
  ]);
});

test("an embedded file is kept under its own name, from a server of the catalog too", async () => {
  const w = await world();
  const content = [blob("repo://acme/app/contents/docs/plan%20b.pdf", "application/pdf", PDF)];
  for (const tool of ["mail_get_attachment", "github_get_file_contents"]) {
    const out = await w.call({ content }, {}, tool);
    const file = await w.fileOf(savedId(out.content));
    expect(file.name).toBe("plan b.pdf");
    expect(PDF.equals(Buffer.from(file.bytes))).toBe(true);
  }
});

test("a text file is shown and not kept when it fits; one past the result's cap is kept whole", async () => {
  const w = await world();
  const small = await w.call({ content: [blob("desk://steps.txt", "text/plain", Buffer.from("1. open settings"))] });
  expect(small.content).toContain("1. open settings");
  expect(await w.kept()).toEqual([]);

  const long = "a line of the log\n".repeat(5_000);
  for (const part of [
    blob("desk://app.log", "text/plain", Buffer.from(long)),
    { type: "resource" as const, resource: { uri: "desk://app.log", mimeType: "text/plain", text: long } },
  ]) {
    const out = await w.call({ content: [part] });
    expect(out.content).toContain("a line of the log");
    expect(Buffer.from((await w.fileOf(savedId(out.content))).bytes).toString()).toBe(long);
  }
});

test("an answer with no file in it reaches the agent as the server wrote it", async () => {
  const w = await world();
  const ids = (start: string, count: number) => Array.from({ length: count }, (_, i) => `${start}${i}`).join("\n");
  const words = "words with no punctuation at all ".repeat(20);
  const key = "ab12".repeat(100);
  for (const plain of [
    // Written again by us, the number would lose its last digits.
    `{"id":12345678901234567890,"data":"${key}","size":99}`,
    JSON.stringify({ name: "notes.txt", data: words }),
    JSON.stringify({ name: "signing-key", data: key }),
    JSON.stringify({ contentType: "text/plain", encoding: "hex", data: key }),
    JSON.stringify({ size: 3, data: "aGk=" }),
    `{"name":"a.pdf","data":"${key}`,
    // Plain text whose every character base64 has too, beside a name or a type.
    JSON.stringify({ filename: "ids.txt", mimeType: "text/plain", data: ids("customer_", 60) }),
    JSON.stringify({ filename: "ids.txt", mimeType: "text/plain", data: ids("Order0", 60) }),
    JSON.stringify({ filename: "paths.txt", mimeType: "text/plain", data: ids("//server/share/", 60) }),
    // Ids that begin as a gzip's first two bytes do.
    JSON.stringify({ filename: "ids.txt", data: ids("H4sK", 60) }),
    JSON.stringify({ name: "firmware.bin", contentBytes: key }),
    ...["firmware.bin", "api.example.com", "v1.2"].map((name) => JSON.stringify({ name, data: key })),
  ])
    expect((await w.call({ content: [text(plain)] })).content).toContain(plain);
  expect(await w.kept()).toEqual([]);
});

test("a server's name and type for a file are not trusted", async () => {
  const w = await world();
  const page = Buffer.from(`<script>alert(1)</script>${"x".repeat(60_000)}`);
  const out = await w.call({ content: [blob("desk://files/..%2F..%2F%E2%80%AEpage%0A", "text/html", page)] });
  expect(await w.fileOf(savedId(out.content))).toMatchObject({ name: "page", contentType: "application/octet-stream" });
  // A name with nothing left in it, and a type its bytes deny.
  const denied = await w.call({ content: [blob("desk://files/..", "text/html", PDF)] });
  expect(await w.fileOf(savedId(denied.content))).toMatchObject({ name: "file.pdf", contentType: "application/pdf" });
  // A dot in its name that starts no ending: the bytes still say what it is.
  const dotted = await w.call({
    content: [blob("desk://files/Quote%20v1.2", "application/octet-stream", Buffer.concat([PDF, Buffer.from("\n")]))],
  });
  expect(await w.fileOf(savedId(dotted.content))).toMatchObject({ name: "Quote v1.2", contentType: "application/pdf" });
});

test("an answer's first ten files are kept, and the ids of all of them survive the result's cap", async () => {
  const w = await world();
  const files = Array.from({ length: 12 }, (_, i) =>
    blob(`desk://log-${i}.txt`, "text/plain", Buffer.from(`${i} `.repeat(30_000))),
  );
  const { content } = await w.call({ content: files });
  expect(await w.kept()).toHaveLength(10);
  expect(content.match(/kept whole as file/g)).toHaveLength(10);
  expect(content).toContain("[2 more files in this answer not read or kept");
});

test("with no room left in the workspace's storage nothing is kept, and the agent is told and still shown the file", async () => {
  const w = await world();
  await setOrgLimits(f.db, f.org.id, {
    members: null,
    membersMax: null,
    payerUserId: null,
    storageBytes: 1_000,
    uploadBytesPerDay: null,
    platformUsdPerMonth: null,
    connectorUsdPerMonth: null,
    biggerComputer: null,
    biggerDisk: null,
    mcpCallsPer10Min: null,
  });
  const out = await w.call({ content: [blob("desk://plan.pdf", "application/pdf", PDF)] });
  expect(out.content).toContain("[file plan.pdf: The file couldn't be kept: The workspace's file storage is full");
  expect(out.images).toHaveLength(1);
  expect(await w.kept()).toEqual([]);
});

test("each file of a JSON list is kept up to the limit, whatever writes its base64; the rest stays as it came", async () => {
  const w = await world();
  const bytes = (n: number) => Buffer.from(Array.from({ length: 600 }, (_, i) => (i + n) % 256));
  const content = (n: number) => bytes(n).toString("base64").replace(/.{76}/g, "$&\n");
  const list = Array.from({ length: 11 }, (_, i) => ({
    name: `part-${i}.bin`,
    encoding: "base64",
    content: content(i),
  }));
  // Asked for outside any run.
  const out = await w.call({ content: [text(list)] }, { runId: "" });
  const kept = await w.kept();
  expect(kept.map((a) => a.title).sort()).toEqual(list.slice(0, 10).map((l) => l.name));
  expect(Buffer.from((await w.fileOf(savedId(out.content))).bytes).equals(bytes(0))).toBe(true);
  expect(out.content).toContain(JSON.stringify(list[10]));
});

test("past the result's cap, the files of a JSON list beyond the limit are named and counted", async () => {
  const w = await world();
  const bytes = (n: number) => Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(20_000, 0x41 + n)]);
  const list = Array.from({ length: 11 }, (_, i) => ({
    name: `part-${i}.pdf`,
    contentBytes: bytes(i).toString("base64"),
  }));
  const out = await w.call({ content: [text(list)] });
  expect(await w.kept()).toHaveLength(10);
  expect(out.content).toContain("[1 more file in this answer not read or kept: only its first 10 are.");
  expect(out.content).toContain('{"name":"part-10.pdf","contentBytes":"[file part-10.pdf: not read]"}');
});

test("an answer with thousands of small files is read in one pass", async () => {
  const w = await world();
  // Alike but for their end, as the pictures of one listing are at their start.
  const list = Array.from({ length: 10_000 }, (_, i) => ({
    name: `part-${i}.bin`,
    contentBytes: Buffer.from("x".repeat(900) + i).toString("base64"),
  }));
  const started = performance.now();
  const out = await w.call({ content: [text(list)] });
  // Under a second in one pass, half a minute looking for each file in the whole answer. The runner's own limit doesn't
  // see a test that never yields.
  expect(performance.now() - started).toBeLessThan(10_000);
  expect(out.content).toContain("[9990 more files in this answer not read or kept");
  expect(await w.kept()).toHaveLength(10);
});

test("beside a file, all else in a JSON answer stays as the server wrote it", async () => {
  const w = await world();
  // A long id and a price that a JavaScript number would change, a quote inside a string, and base64 with its slashes
  // escaped.
  const answer = (data: string) =>
    `{ "message_id": 12345678901234567890, "amount": 10.50, "size": "6\\" pipe",\n  "files": [{"id": 9007199254740993, "name": "a.pdf", "contentBytes": ${data}}] }`;
  const written = JSON.stringify(PDF.toString("base64")).replaceAll("/", "\\/");
  const out = await w.call({ content: [text(answer(written))] });
  expect(out.content).toContain(answer('"[file a.pdf: read below]"'));
  expect(PDF.equals(Buffer.from((await w.fileOf(savedId(out.content))).bytes))).toBe(true);
});

test("a type with a charset is one, and bytes said to be written another way are no base64", async () => {
  const w = await world();
  const csv = "name,total\n".repeat(60);
  const data = Buffer.from(csv).toString("base64");
  const typed = await w.call({ content: [text({ name: "Report", mimeType: "text/csv; charset=utf-8", data })] });
  expect(typed.content).toContain('"data":"[file Report: read below]"');
  expect(typed.content).toContain(csv.slice(0, 40));
  const other = { name: "report.csv", encoding: "utf-8", size: csv.length, data };
  expect((await w.call({ content: [text(other)] })).content).toContain(JSON.stringify(other));
});

test("nothing is kept of a confidential answer, a failed one, or one a routine's script reads", async () => {
  const w = await world();
  const inline = { size: PDF.byteLength, data: PDF.toString("base64") };
  const content = [blob("desk://plan.pdf", "application/pdf", PDF)];
  await w.call({ content, _meta: { [CONFIDENTIAL_META_KEY]: true } }, { thinksWith: "model:anthropic" });
  await w.call({ content, isError: true });
  const script = await w.call({ content: [text(inline)] }, { byScript: true });
  expect(script.content).toContain(JSON.stringify(inline));
  expect(await w.kept()).toEqual([]);
});

test("under `data`, with no size nor encoding said, bytes that are a file's themselves are one", async () => {
  const w = await world();
  const mp3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(600, 0x55)]);
  const files = [
    { filename: "plan.pdf", bytes: PDF },
    { filename: "book.xlsx", bytes: Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(600)]) },
    { filename: "call.mp3", bytes: mp3 },
  ];
  const list = files.map(({ filename, bytes }) => ({ filename, data: bytes.toString("base64") }));
  const long = "olá, one line of the log\n".repeat(3_000);
  await w.call({ content: [text([...list, { filename: "app.log", data: Buffer.from(long).toString("base64") }])] });
  expect((await w.kept()).map((a) => a.title).sort()).toEqual(["app.log", "book.xlsx", "call.mp3", "plan.pdf"]);
});

test("the same bytes brought again in a thread are the file already there", async () => {
  const w = await world();
  const content = [blob("desk://plan.pdf", "application/pdf", PDF)];
  const first = savedId((await w.call({ content })).content);
  expect(first).not.toBe("");
  expect(savedId((await w.call({ content })).content)).toBe(first);
  expect(await w.kept()).toHaveLength(1);
  // Another thread's file may be erased with it, and one in the trash is gone.
  const other = await postPersonMessage({ db: f.db, pubsub: f.pubsub }, f.owner.id, f.org.id, f.general.id, {
    body: "y",
  });
  expect(savedId((await w.call({ content }, { threadRootId: other.id })).content)).not.toBe(first);
  await f.db.update(schema.artifacts).set({ deletedAt: new Date() });
  expect(savedId((await w.call({ content })).content)).not.toBe(first);
  expect(await w.kept()).toHaveLength(3);
});

test("the icons of a listing that fits stay as the server wrote them; a larger picture is kept", async () => {
  const w = await world();
  const png = (size: number) =>
    Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(size, 7)]);
  const listing = (size: number) =>
    text({ total: 3, apps: [1, 2, 3].map((id) => ({ id, icon: { mimeType: "image/png", data: icon(id, size) } })) });
  const icon = (id: number, size: number) => Buffer.concat([png(size), Buffer.from([id])]).toString("base64");
  const small = listing(300);
  const out = await w.call({ content: [small] });
  expect(out.content).toContain(small.text);
  expect(out.images).toBeUndefined();
  expect(await w.kept()).toEqual([]);

  // Each entry's file has a name of its own, which its line and its id carry too.
  const large = await w.call({ content: [listing(11_000)] });
  expect((await w.kept()).map((a) => a.title).sort()).toEqual([
    "attachment-2.png",
    "attachment-3.png",
    "attachment.png",
  ]);
  for (const [id, name] of [
    [1, "attachment.png"],
    [2, "attachment-2.png"],
    [3, "attachment-3.png"],
  ] as const) {
    expect(large.content).toContain(`{"id":${id},"icon":{"mimeType":"image/png","data":"[file ${name}: read below]"}}`);
    const line = large.content.split("\n").find((l) => l.startsWith(`[file ${name}: kept whole`)) ?? "";
    expect(Buffer.from((await w.fileOf(savedId(line))).bytes).at(-1)).toBe(id);
  }
});

test("embedded texts that only together pass the cap are all there: shown, or kept whole", async () => {
  const w = await world();
  const log = (name: string, chars: number) => ({
    type: "resource" as const,
    resource: { uri: `desk://${name}`, mimeType: "text/plain", text: `${name} `.repeat(chars / 6) },
  });
  const a = log("a.log", 30_000);
  const b = log("b.log", 30_000);
  const out = await w.call({ content: [a, b] });
  expect(out.content).toContain(a.resource.text);
  expect(out.content).not.toContain("[truncated: ");
  expect(Buffer.from((await w.fileOf(savedId(out.content))).bytes).toString()).toBe(b.resource.text);

  // GitHub's shape: one line of text, then the file.
  const one = log("c.log", 49_980);
  const beside = await w.call({ content: [text("successfully downloaded text file (SHA: 0123456789abcdef)"), one] });
  expect(beside.content).not.toContain("[truncated: ");
  expect(Buffer.from((await w.fileOf(savedId(beside.content))).bytes).toString()).toBe(one.resource.text);

  const few = await w.call({ content: [log("d.log", 20_000), log("e.log", 20_000)] });
  expect(few.content).toContain("e.log e.log");
  expect(await w.kept()).toHaveLength(2);
});

test("a file sent twice in one answer is read and kept once", async () => {
  const w = await world();
  const out = await w.call({
    content: [
      text({ name: "plan.pdf", data: PDF.toString("base64") }),
      blob("desk://plan.pdf", "application/pdf", PDF),
    ],
  });
  expect(out.images).toHaveLength(1);
  expect(out.content.match(/kept whole as file/g)).toHaveLength(1);
  expect(await w.kept()).toHaveLength(1);
});
