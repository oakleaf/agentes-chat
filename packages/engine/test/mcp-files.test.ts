import { afterEach, expect, test } from "bun:test";
import { eq, schema } from "@agenteschat/db";
import {
  type CustomDeps,
  connectCustomServer,
  connectorGrantValidator,
  createConnectorToolSource,
  createFileArtifact,
  createToolGateway,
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

/** A server whose upload tool takes a file as base64, by its own schema's words, and an agent that may call it. */
async function uploadWorld() {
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
    ],
    callTool: async (_name, args) => {
      sent.push(args);
      return { content: "filed", isError: false };
    },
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
    serverUrl: "https://books.example.com/mcp",
  });
  if (started.status !== "connected") throw new Error(`expected connected, got ${started.status}`);
  const { server } = started;
  const asLooking = (yes = true) =>
    saveCustomTools(deps, fx.owner.id, fx.org.id, server.id, {
      label: server.label,
      tools: [{ name: "upload_document", access: yes ? "read" : "write", label: "Upload" }],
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
  return { fx, sent, invoke, upload, alwaysAsks, asLooking, store, mayReadDrive };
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
