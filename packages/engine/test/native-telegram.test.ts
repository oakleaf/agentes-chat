import { afterEach, expect, test } from "bun:test";
import { and, eq, schema } from "@agenteschat/db";
import {
  type ConnectorDeps,
  createAgent,
  createApiKeyConnection,
  createArtifact,
  createFileArtifact,
  createNativeConnectorToolSource,
  createRoutine,
  createScheduleToolSource,
  getRoutineView,
  handleTelegramWebhook,
  handRoutinesTo,
  openConnectionSecret,
  pollTelegramBots,
  redoAgentAction,
  revokeAtProvider,
  type ToolContext,
  undoAgentAction,
  updateRoutine,
} from "../src";
import { addMember, type Fixture, setup } from "./fixtures";
import { runContext } from "./mail-fixtures";
import { routineDeps } from "./routine-fixtures";

let f: Fixture;
afterEach(async () => {
  await f?.close();
  f = undefined as unknown as Fixture;
});

const TOKEN = "123456:fake-fixture-bot-token";
const BOT = { id: 9001, is_bot: true, first_name: "Acme", username: "acme_bot" };

/** Telegram's Bot API, in memory: what each method was called with, and its answer. */
function fakeTelegram(answers: Record<string, (body: Record<string, unknown>) => unknown> = {}) {
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  const http = (async (url: string | URL | Request, init?: RequestInit) => {
    const [, token, method = ""] = /\/bot([^/]+)\/(\w+)$/.exec(String(url)) ?? [];
    const body: Record<string, unknown> =
      init?.body instanceof FormData
        ? Object.fromEntries([...(init.body as unknown as Iterable<[string, unknown]>)])
        : JSON.parse(String(init?.body ?? "{}"));
    calls.push({ method, body });
    if (token !== TOKEN)
      return Response.json({ ok: false, error_code: 401, description: "Unauthorized" }, { status: 401 });
    const answer = answers[method];
    if (answer) {
      const result = answer(body);
      if (result instanceof Response) return result;
      return Response.json({ ok: true, result });
    }
    if (method === "getMe") return Response.json({ ok: true, result: BOT });
    if (method === "sendMessage") {
      return Response.json({
        ok: true,
        result: { message_id: 77, chat: { id: body.chat_id, type: "private" }, date: 1 },
      });
    }
    return Response.json({ ok: true, result: true });
  }) as typeof fetch;
  return { http, calls };
}

function deps(http: typeof fetch, publicUrl = "https://chat.example.com"): ConnectorDeps {
  return { db: f.db, keyWrappers: [f.keyWrapper], publicUrl, http, resolveHost: async () => ["93.184.216.34"] };
}

async function world(http: typeof fetch, publicUrl?: string) {
  f = await setup({
    toolSources: [
      {
        name: "native",
        tools: (ctx) =>
          createNativeConnectorToolSource({ ...deps(http, publicUrl), artifacts: f.artifactDeps }).tools(ctx),
      },
    ],
  });
  return runContext(f);
}

async function call(ctx: ToolContext, name: string, input: Record<string, unknown>) {
  const r = await f.tools?.invoke(ctx, { toolUseId: `tu_${Math.random()}`, name, input });
  if (r?.type !== "result") throw new Error(`expected a result, got ${r?.type}`);
  return r.output;
}

const privateMessage = (updateId: number, text: string) => ({
  update_id: updateId,
  message: {
    message_id: updateId,
    date: 1,
    chat: { id: 5150, type: "private", first_name: "Ada" },
    from: { id: 5150, first_name: "Ada" },
    text,
  },
});

test("a bot's token connects it as @its_name and sets its webhook where the internet reaches the server", async () => {
  const tg = fakeTelegram();
  await world(tg.http);
  const row = await createApiKeyConnection(deps(tg.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "telegram",
    apiKey: TOKEN,
  });
  expect(row).toMatchObject({ accountLabel: "@acme_bot", accountId: "9001" });
  const hook = tg.calls.find((c) => c.method === "setWebhook");
  expect(hook?.body.url).toBe(`https://chat.example.com/api/webhooks/telegram/${row.id}`);
  const secret = await openConnectionSecret([f.keyWrapper], row);
  expect(secret?.webhookSecret).toBe(String(hook?.body.secret_token));
  await expect(
    createApiKeyConnection(deps(tg.http), f.owner.id, f.org.id, {
      initialAgentIds: [f.agent.id],
      connector: "telegram",
      apiKey: "999:not-the-token",
    }),
  ).rejects.toThrow("Telegram refused the bot's token");
  // Disconnecting takes the webhook off.
  expect(await revokeAtProvider(deps(tg.http), f.org.id, row.id)).toBe(true);
  expect(tg.calls.at(-1)?.method).toBe("deleteWebhook");
});

test("the webhook keeps what the bot heard, a message to it fires its routines once, a wrong secret is nobody", async () => {
  const tg = fakeTelegram();
  await world(tg.http);
  const row = await createApiKeyConnection(deps(tg.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "telegram",
    apiKey: TOKEN,
  });
  const secret = String(tg.calls.find((c) => c.method === "setWebhook")?.body.secret_token);
  await createRoutine(routineDeps(f), f.owner.id, f.org.id, {
    agentId: f.agent.id,
    prompt: "Answer people on Telegram.",
    target: { type: "channel", channelId: f.general.id },
    trigger: { type: "event", event: "telegram.message" },
  });
  const raw = JSON.stringify(privateMessage(1, "Oi, vocês abrem sábado?"));
  await expect(handleTelegramWebhook(deps(tg.http), row.id, "wrong", raw)).rejects.toThrow("No Telegram bot");
  // Past its workspace's budget: refused before the update is kept.
  const asked: string[] = [];
  const admit = async (orgId: string) => {
    asked.push(orgId);
    return false;
  };
  const full = { ...deps(tg.http), admit };
  await expect(handleTelegramWebhook(full, row.id, secret, raw)).rejects.toThrow("Too many calls");
  expect(asked).toEqual([f.org.id]);
  expect(await handleTelegramWebhook(deps(tg.http), row.id, secret, raw)).toEqual({ fired: 1 });
  expect(await handleTelegramWebhook(deps(tg.http), row.id, secret, raw)).toEqual({ fired: 0 });
  // In a group, only what mentions or answers the bot is for it.
  const group = (id: number, text: string, entities: unknown[] = []) =>
    JSON.stringify({
      update_id: id,
      message: {
        message_id: id,
        date: 1,
        chat: { id: -100, type: "supergroup", title: "Acme" },
        from: { id: 1 },
        text,
        entities,
      },
    });
  expect(await handleTelegramWebhook(deps(tg.http), row.id, secret, group(2, "bom dia"))).toEqual({ fired: 0 });
  const mention = group(3, "@acme_bot qual o horário?", [{ type: "mention", offset: 0, length: 9 }]);
  expect(await handleTelegramWebhook(deps(tg.http), row.id, secret, mention)).toEqual({ fired: 1 });
  expect(await f.db.select().from(schema.telegramUpdates)).toHaveLength(3);
});

const CANT_READ = { code: "routine.connector_agent_cannot_read" };

/** A connected bot with what its webhook sends, and a `telegram.message` routine to make. */
async function connectedBot(options: { personal?: boolean; actorId?: string } = {}) {
  const tg = fakeTelegram();
  await world(tg.http);
  const bot = await createApiKeyConnection(deps(tg.http), options.actorId ?? f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "telegram",
    apiKey: TOKEN,
    personal: options.personal,
  });
  const secret = String(tg.calls.find((c) => c.method === "setWebhook")?.body.secret_token);
  let update = 0;
  const { agentScopes } = schema;
  return {
    bot,
    /** Someone writes to the bot: how many routines it fired. */
    write: async () =>
      (
        await handleTelegramWebhook(
          deps(tg.http),
          bot.id,
          secret,
          JSON.stringify(privateMessage(++update, "Are you open on Saturday?")),
        )
      ).fired,
    routine: (agentId = f.agent.id, creatorId = f.owner.id) =>
      createRoutine(routineDeps(f), creatorId, f.org.id, {
        agentId,
        prompt: "Answer people on Telegram.",
        target: { type: "dm" },
        trigger: { type: "event", event: "telegram.message" },
      }),
    /** The agent's grants on the bot become these. */
    grant: async (agentId: string, ...scopes: { connectionId: string | null; scope: string }[]) => {
      await f.db.delete(agentScopes).where(and(eq(agentScopes.agentId, agentId), eq(agentScopes.connectionId, bot.id)));
      if (scopes.length) await f.db.insert(agentScopes).values(scopes.map((s) => ({ orgId: f.org.id, agentId, ...s })));
    },
  };
}

test("a routine hears only a bot its agent may read, as it is saved and as each message arrives", async () => {
  const { bot, write, routine, grant } = await connectedBot();
  const made = await routine();
  expect(await write()).toBe(1);
  // Its access went after it was saved: the bot's messages no longer reach it.
  await grant(f.agent.id);
  expect(await write()).toBe(0);
  await expect(routine()).rejects.toMatchObject(CANT_READ);
  await expect(
    updateRoutine(routineDeps(f), f.owner.id, f.org.id, made.id, {
      trigger: { type: "event", event: "telegram.message" },
    }),
  ).rejects.toMatchObject(CANT_READ);
  // Anything else of it still changes.
  await updateRoutine(routineDeps(f), f.owner.id, f.org.id, made.id, { name: "Support" });
  // Sending alone is not reading; reading alone is enough; the tool turned off is no access.
  await grant(f.agent.id, { connectionId: bot.id, scope: "telegram:messages.write" });
  expect(await write()).toBe(0);
  await grant(f.agent.id, { connectionId: bot.id, scope: "telegram:messages.read" });
  expect(await write()).toBe(1);
  await grant(
    f.agent.id,
    { connectionId: bot.id, scope: "connector:*" },
    { connectionId: bot.id, scope: "deny:telegram_read_messages" },
  );
  expect(await write()).toBe(0);
});

test("a Telegram routine goes to another agent only when that one may read the bot", async () => {
  const { bot, routine, grant } = await connectedBot();
  const made = await routine();
  const nova = await createAgent(
    f.db,
    f.owner.id,
    f.org.id,
    { name: "Nova", handle: "nova" },
    { model: f.agent.model },
  );
  await grant(nova.id);
  await expect(
    updateRoutine(routineDeps(f), f.owner.id, f.org.id, made.id, { agentId: nova.id }),
  ).rejects.toMatchObject(CANT_READ);
  expect(await handRoutinesTo(routineDeps(f), f.owner.id, f.org.id, f.agent.id, nova.id)).toBe(0);
  await grant(nova.id, { connectionId: bot.id, scope: "connector:*" });
  expect(await handRoutinesTo(routineDeps(f), f.owner.id, f.org.id, f.agent.id, nova.id)).toBe(1);
});

test("a person's own bot is heard only by their own routines, and never through all tools", async () => {
  const { bot, write, routine, grant } = await connectedBot({ personal: true });
  const all = { connectionId: null, scope: "*" };
  const held = { connectionId: bot.id, scope: "connector:*" };
  await grant(f.agent.id, all);
  await expect(routine()).rejects.toMatchObject(CANT_READ);
  await grant(f.agent.id, held);
  await routine();
  expect(await write()).toBe(1);
  // Someone else's routine of the same agent: they have no bot here, so it is saved, and hears nothing of this one.
  const other = await addMember(f.db, f.org.id, "admin", "Bia");
  await routine(f.agent.id, other.id);
  expect(await write()).toBe(1);
});

/** Someone else who may edit the owner's routines, and what refuses them. */
async function editorOf() {
  const bia = await addMember(f.db, f.org.id, "admin", "Bia");
  const onIssues = (creatorId: string) =>
    createRoutine(routineDeps(f), creatorId, f.org.id, {
      agentId: f.agent.id,
      prompt: "Sum up what came in.",
      target: { type: "dm" },
      trigger: { type: "event", event: "issue.created" },
    });
  const edit = (editorId: string, id: string, patch: Parameters<typeof updateRoutine>[4]) =>
    updateRoutine(routineDeps(f), editorId, f.org.id, id, patch);
  return { bia, onIssues, edit, TELEGRAM: { type: "event", event: "telegram.message" } as const };
}
const TAKE_OVER = { code: "routine.act_take_over" };

test("only a routine's creator puts it on Telegram, whoever's the bot is", async () => {
  const { bot, write, grant } = await connectedBot({ personal: true });
  await grant(f.agent.id, { connectionId: bot.id, scope: "connector:*" });
  const { bia, onIssues, edit, TELEGRAM } = await editorOf();
  const owners = await onIssues(f.owner.id);
  await expect(edit(bia.id, owners.id, { trigger: TELEGRAM })).rejects.toMatchObject(TAKE_OVER);
  // The other way round the routine would never hear the editor's bot.
  const bias = await onIssues(bia.id);
  await expect(edit(f.owner.id, bias.id, { trigger: TELEGRAM })).rejects.toMatchObject(TAKE_OVER);
  expect(await write()).toBe(0);
  expect((await edit(f.owner.id, owners.id, { trigger: TELEGRAM })).trigger).toMatchObject({ lacks: null });
  expect(await write()).toBe(1);
});

test("nor while there is no bot yet, or only the team's: the creator's own may come later", async () => {
  for (const bot of [() => world(fakeTelegram().http), () => connectedBot()]) {
    await bot();
    const { bia, onIssues, edit, TELEGRAM } = await editorOf();
    const owners = await onIssues(f.owner.id);
    await expect(edit(bia.id, owners.id, { trigger: TELEGRAM })).rejects.toMatchObject(TAKE_OVER);
    expect((await edit(f.owner.id, owners.id, { trigger: TELEGRAM })).trigger).toMatchObject(TELEGRAM);
  }
});

test("only its creator says where a Telegram routine reports; the rest is still any editor's", async () => {
  const { bot, routine, grant } = await connectedBot({ personal: true });
  await grant(f.agent.id, { connectionId: bot.id, scope: "connector:*" });
  const { bia, edit, TELEGRAM } = await editorOf();
  const mine = await routine();
  const elsewhere = { type: "channel" as const, channelId: f.general.id };
  await expect(edit(bia.id, mine.id, { target: elsewhere })).rejects.toMatchObject(TAKE_OVER);
  // A form that sends back what is there changes nothing.
  await edit(bia.id, mine.id, { name: "Support", trigger: TELEGRAM, target: mine.target });
  expect((await edit(f.owner.id, mine.id, { target: elsewhere })).target).toMatchObject(elsewhere);
});

test("nor does an Undo or a Redo put one back on Telegram with another person's place to report", async () => {
  const { bot, routine, write, grant } = await connectedBot({ personal: true });
  await grant(f.agent.id, { connectionId: bot.id, scope: "connector:*" });
  const { bia, onIssues, edit, TELEGRAM } = await editorOf();
  const elsewhere = { type: "channel" as const, channelId: f.general.id };
  const undoDeps = { db: f.db, pubsub: f.pubsub };
  /** The agent changes a routine for someone: the receipt their Undo is on. */
  const agentEdits = async (personId: string, id: string, patch: Record<string, unknown>) => {
    const ctx = await runContext(f, personId);
    const tools = await createScheduleToolSource(routineDeps(f)).tools(ctx);
    const done = await tools.find((t) => t.name === "update_routine")?.execute({ id, ...patch }, ctx);
    expect(done?.isError).toBeFalsy();
    const [receipt] = await f.db.select().from(schema.agentActions).where(eq(schema.agentActions.runId, ctx.runId));
    return receipt?.id ?? "";
  };

  const mine = await routine();
  const takenOff = await agentEdits(bia.id, mine.id, { trigger: { type: "event", event: "issue.created" } });
  await edit(f.owner.id, mine.id, { target: elsewhere });
  await expect(undoAgentAction(undoDeps, bia.id, f.org.id, takenOff)).rejects.toMatchObject(TAKE_OVER);
  expect(await write()).toBe(0);
  // Refused, it is still there for the routine's creator.
  await undoAgentAction(undoDeps, f.owner.id, f.org.id, takenOff);
  expect(await write()).toBe(1);

  const another = await onIssues(f.owner.id);
  const putOn = await agentEdits(f.owner.id, another.id, { trigger: TELEGRAM });
  await undoAgentAction(undoDeps, bia.id, f.org.id, putOn);
  await edit(f.owner.id, another.id, { target: elsewhere });
  await expect(redoAgentAction(undoDeps, bia.id, f.org.id, putOn)).rejects.toMatchObject(TAKE_OVER);
  expect(await write()).toBe(1);
  await redoAgentAction(undoDeps, f.owner.id, f.org.id, putOn);
  expect(await write()).toBe(2);
});

test("a routine that hears no bot says what it lacks", async () => {
  const { bot, routine, grant } = await connectedBot({ personal: true });
  const held = { connectionId: bot.id, scope: "connector:*" };
  await grant(f.agent.id, held);
  const mine = await routine();
  const bia = await addMember(f.db, f.org.id, "admin", "Bia");
  const bias = await routine(f.agent.id, bia.id);
  const lacks = async (id: string) =>
    (await getRoutineView(f.db, bia.id, f.org.id, id)).trigger as { lacks?: string | null };
  // By the routine's creator, whoever looks: Bia sees the owner's working routine as working.
  expect((await lacks(mine.id)).lacks).toBeNull();
  expect((await lacks(bias.id)).lacks).toBe("bot");
  await grant(f.agent.id);
  expect((await lacks(mine.id)).lacks).toBe("access");
});

test("the tools: chats it heard, a chat's messages with its own sends, Telegram's limits in words", async () => {
  const tg = fakeTelegram();
  const ctx = await world(tg.http);
  const row = await createApiKeyConnection(deps(tg.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "telegram",
    apiKey: TOKEN,
  });
  const secret = String(tg.calls.find((c) => c.method === "setWebhook")?.body.secret_token);
  await handleTelegramWebhook(deps(tg.http), row.id, secret, JSON.stringify(privateMessage(1, "Oi")));
  expect((await call(ctx, "telegram_list_chats", {})).content).toContain(
    JSON.stringify([{ chat_id: "5150", type: "private", title: "Ada", admin: false }]),
  );
  const sent = await call(ctx, "telegram_send_message", { chat_id: "5150", text: "Abrimos sim, das 9 às 13h." });
  expect(sent.content).toBe("Sent (message 77).");
  const read = (await call(ctx, "telegram_read_messages", { chat_id: "5150" })).content;
  expect(read.indexOf('"from":"Ada","user_id":"5150","text":"Oi"')).toBeGreaterThan(-1);
  expect(read.indexOf('"from":"the bot","text":"Abrimos sim, das 9 às 13h."')).toBeGreaterThan(read.indexOf('"Oi"'));
  await f.close();

  const busy = fakeTelegram({
    sendMessage: () =>
      Response.json({ ok: false, error_code: 429, description: "Too Many Requests", parameters: { retry_after: 12 } }),
  });
  const again = await world(busy.http);
  await createApiKeyConnection(deps(busy.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "telegram",
    apiKey: TOKEN,
  });
  const limited = await call(again, "telegram_send_message", { chat_id: "5150", text: "oi" });
  expect(limited).toMatchObject({ isError: true, data: { code: "connector.rate_limited" } });
  expect(limited.content).toContain("Nothing was sent.");
});

test("a document written here goes to a chat as the file its id ends with", async () => {
  const tg = fakeTelegram({ sendDocument: () => ({ message_id: 78, chat: { id: 5150, type: "private" }, date: 1 }) });
  const ctx = await world(tg.http);
  await createApiKeyConnection(deps(tg.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "telegram",
    apiKey: TOKEN,
  });
  const doc = await createArtifact(f.artifactDeps, { type: "person", userId: f.owner.id }, f.org.id, {
    title: "Opening hours",
    content: { kind: "document", markdown: "Saturday, 9 to 13." },
    channelId: f.general.id,
  });
  const sent = await call(ctx, "telegram_send_file", { chat_id: "5150", file: `${doc.id}.docx` });
  expect(sent.content).toBe("Sent Opening hours.docx (message 78).");
  expect(tg.calls.at(-1)).toMatchObject({ method: "sendDocument", body: { document: { name: "Opening hours.docx" } } });
  // Over what Telegram takes from a bot: refused from its stored size.
  const big = await createFileArtifact(f.artifactDeps, { type: "person", userId: f.owner.id }, f.org.id, {
    title: "film.bin",
    name: "film.bin",
    bytes: new Uint8Array([1]),
    channelId: f.general.id,
  });
  await f.db
    .update(schema.artifactVersions)
    .set({ size: 50 * 1024 * 1024 + 1 })
    .where(eq(schema.artifactVersions.artifactId, big.id));
  const refused = await call(ctx, "telegram_send_file", { chat_id: "5150", file: big.id });
  expect(refused).toMatchObject({ isError: true, content: expect.stringContaining("max 50 MB") });
  expect(tg.calls.filter((c) => c.method === "sendDocument")).toHaveLength(1);
});

test("a sensitive tool asks, and a token Telegram stops taking marks the bot to reconnect", async () => {
  const tg = fakeTelegram();
  const ctx = await world(tg.http);
  const row = await createApiKeyConnection(deps(tg.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "telegram",
    apiKey: TOKEN,
  });
  const ask = await f.tools?.invoke(ctx, {
    toolUseId: "tu_ban",
    name: "telegram_ban_member",
    input: {
      chat_id: "-100",
      user_id: 1,
      why: "This account posted the same casino link in the group five times today.",
    },
  });
  expect(ask?.type).toBe("approval");
  // The token was revoked in @BotFather: the next call says who fixes it.
  const revoked = fakeTelegram();
  await f.close();
  const ctx2 = await world((async (url: string | URL | Request, init?: RequestInit) =>
    String(url).includes("sendMessage")
      ? Response.json({ ok: false, error_code: 401, description: "Unauthorized" }, { status: 401 })
      : revoked.http(url, init)) as typeof fetch);
  const bot = await createApiKeyConnection(deps(revoked.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "telegram",
    apiKey: TOKEN,
  });
  const out = await call(ctx2, "telegram_send_message", { chat_id: "5150", text: "oi" });
  expect(out).toMatchObject({ isError: true, data: { code: "connector.needs_reconnect" } });
  const [marked] = await f.db
    .select()
    .from(schema.connectorConnections)
    .where(eq(schema.connectorConnections.id, bot.id));
  expect(marked?.status).toBe("needs_reconnect");
  void row;
});

test("a server the internet doesn't reach polls its bots instead", async () => {
  const tg = fakeTelegram({ getUpdates: () => [privateMessage(10, "Olá")] });
  await world(tg.http, "http://localhost:3000");
  await createApiKeyConnection(deps(tg.http, "http://localhost:3000"), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "telegram",
    apiKey: TOKEN,
  });
  expect(tg.calls.some((c) => c.method === "setWebhook")).toBe(false);
  await pollTelegramBots(deps(tg.http, "http://localhost:3000"));
  expect(tg.calls.at(-1)?.method).toBe("getUpdates");
  const [kept] = await f.db.select().from(schema.telegramUpdates);
  expect(kept).toMatchObject({ updateId: 10, text: "Olá", chatId: "5150" });
});
