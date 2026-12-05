import { afterEach, expect, test } from "bun:test";
import { schema } from "@agenteschat/db";
import {
  type CustomDeps,
  connectCustomServer,
  connectorGrantValidator,
  createConnectorToolSource,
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
