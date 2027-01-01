import { afterEach, expect, test } from "bun:test";
import { and, eq, schema } from "@agenteschat/db";
import {
  addChannelMember,
  askAdmins,
  type ConnectAppCard,
  carryConnectCards,
  createAgent,
  createIssue,
  createSetupToolSource,
  createToolGateway,
  ensureTaskConversation,
  expireCardAsks,
  giveConnection,
  insertMessage,
  listNotifications,
  listWaiting,
  type ServerProbe,
  setAgentAccess,
  settleConnectCards,
  type ToolContext,
  wakeConnectCards,
} from "../src";
import { addMember, type Fixture, setup } from "./fixtures";

let f: Fixture;
afterEach(async () => {
  await f?.close();
});

async function runFor(fx: Fixture, userId: string, body: string): Promise<ToolContext> {
  const trigger = await insertMessage(fx.db, {
    orgId: fx.org.id,
    channelId: fx.general.id,
    author: { type: "person", userId },
    body,
  });
  const [run] = await fx.db
    .insert(schema.agentRuns)
    .values({
      orgId: fx.org.id,
      agentId: fx.agent.id,
      channelId: fx.general.id,
      threadRootId: trigger.id,
      triggerMessageId: trigger.id,
      trigger: "mention",
      hop: 1,
      status: "done",
    })
    .returning();
  if (!run) throw new Error("no run");
  return {
    db: fx.db,
    orgId: fx.org.id,
    agentId: fx.agent.id,
    runId: run.id,
    channelId: fx.general.id,
    threadRootId: trigger.id,
    triggerMessageId: trigger.id,
  };
}

const offer = async (fx: Fixture, ctx: ToolContext, input: Record<string, unknown>, probe?: ServerProbe) => {
  const gateway = createToolGateway({
    sources: [createSetupToolSource({ pubsub: fx.pubsub, ...(probe ? { probe: async () => probe } : {}) })],
  });
  const res = await gateway.invoke(ctx, { toolUseId: `tu_${crypto.randomUUID()}`, name: "offer_connect_app", input });
  if (res.type !== "result") throw new Error(res.type);
  const [card] = await fx.db
    .select()
    .from(schema.messages)
    .where(and(eq(schema.messages.orgId, fx.org.id), eq(schema.messages.agentRunId, ctx.runId)));
  if (!card) throw new Error(`no card: ${res.output.content}`);
  return card;
};

const connection = async (
  fx: Fixture,
  values: { connector: string; serverUrl: string; ownerUserId?: string; agentId?: string },
) => {
  const [row] = await fx.db
    .insert(schema.connectorConnections)
    .values({
      orgId: fx.org.id,
      label: "Acme",
      toolPrefix: `acme_${crypto.randomUUID().slice(0, 4)}`,
      authType: "none",
      createdByUserId: fx.owner.id,
      ...values,
    })
    .returning();
  if (!row) throw new Error("no connection");
  return row;
};

const waiting = async (fx: Fixture, userId: string) => (await listWaiting({ db: fx.db }, userId, fx.org.id)).items;

const noticesFor = async (fx: Fixture, messageId: string) =>
  (await fx.db.select().from(schema.messages).where(eq(schema.messages.orgId, fx.org.id))).filter(
    (m) => (m.meta.notice as { refs?: { messageId?: string } } | undefined)?.refs?.messageId === messageId,
  );

test("a server by address: the card says how it signs in and what it asks; connected, the card settles and wakes its agent once", async () => {
  f = await setup();
  const ctx = await runFor(f, f.owner.id, "connect https://mcp.acme.example.com/mcp");
  const card = await offer(
    f,
    ctx,
    { url: "https://mcp.acme.example.com/mcp", why: "To read Acme's tickets." },
    {
      kind: "oauth",
      resource: "https://mcp.acme.example.com/mcp",
      issuer: "https://auth.acme.example.com",
      scopes: ["read", "write"],
    },
  );
  expect((card.meta.actionCard as ConnectAppCard).params).toEqual({
    url: "https://mcp.acme.example.com/mcp",
    signIn: "oauth",
    scopes: ["read", "write"],
    why: "To read Acme's tickets.",
  });

  // A tool stored with no level (before tools came in working, ADR 0016 addendum of 2026-12-09): nothing settles yet.
  const c = await connection(f, {
    connector: `custom:${crypto.randomUUID()}`,
    serverUrl: "https://mcp.acme.example.com/mcp/",
  });
  const [tool] = await f.db
    .insert(schema.customTools)
    .values({ orgId: f.org.id, connectionId: c.id, name: "list_tickets" })
    .returning();
  expect(await settleConnectCards(f, c)).toBe(0);
  await f.db
    .update(schema.customTools)
    .set({ access: "read" })
    .where(eq(schema.customTools.id, tool?.id ?? ""));

  await f.db
    .insert(schema.agentScopes)
    .values({ orgId: f.org.id, agentId: f.agent.id, connectionId: c.id, scope: "connector:*" });
  const events = f.listen(f.general.id);
  expect(await settleConnectCards(f, c)).toBe(1);
  const [settled] = await f.db.select().from(schema.messages).where(eq(schema.messages.id, card.id));
  expect(settled?.meta.actionCard).toMatchObject({ connectionId: c.id, connectedAt: expect.any(String) });
  expect(events).toContainEqual(expect.objectContaining({ type: "message.created", messageId: card.id }));
  const [notice] = await noticesFor(f, card.id);
  expect(notice?.meta.notice).toMatchObject({
    kind: "proposal_result",
    refs: { runId: ctx.runId, connectionId: c.id },
  });
  expect(String((notice?.meta.notice as { text?: string } | undefined)?.text)).toContain(
    "Go on with what the person asked",
  );
  // The agent's run is over: the notice starts it again in that conversation.
  const runs = await f.db.select().from(schema.agentRuns).where(eq(schema.agentRuns.agentId, f.agent.id));
  expect(runs.length).toBe(2);

  // Settled once: another connection of it wakes nobody again.
  expect(await settleConnectCards(f, c)).toBe(0);
  expect(await noticesFor(f, card.id)).toHaveLength(1);
});

test("a catalog card settles on its connector; a personal connection only settles its own person's cards", async () => {
  f = await setup();
  const bia = await addMember(f.db, f.org.id, "member", "bia");
  const mine = await offer(f, await runFor(f, f.owner.id, "conecta o linear"), { app: "Linear", why: "x" });
  const hers = await offer(f, await runFor(f, bia.id, "conecta o linear"), { app: "Linear", why: "y" });
  // Bia may not connect it for the team: her card names who may.
  expect((hers.meta.actionCard as ConnectAppCard).params.deciderIds).toEqual([f.owner.id]);
  expect((mine.meta.actionCard as ConnectAppCard).params.deciderIds).toBeUndefined();

  const own = await connection(f, {
    connector: "linear",
    serverUrl: "https://mcp.linear.app/mcp",
    ownerUserId: bia.id,
  });
  expect(await settleConnectCards(f, own)).toBe(1);
  const [toHer] = await noticesFor(f, hers.id);
  // Bia's own connection isn't on the team's agent: it hears that, not that it may use it.
  expect(String((toHer?.meta.notice as { text?: string } | undefined)?.text)).toContain("It isn't on you");
  expect(await noticesFor(f, mine.id)).toHaveLength(0);

  // Bia asks the admins from her card; the team's connection answers them and settles the rest.
  await askAdmins(f, bia.id, f.org.id, { what: "connector", messageId: hers.id });
  const [asked] = await f.db.select().from(schema.notifications).where(eq(schema.notifications.kind, "admin_ask"));
  expect(asked).toMatchObject({ userId: f.owner.id, latest: { reason: "connector", title: "Linear" } });
  const team = await connection(f, { connector: "linear", serverUrl: "https://mcp.linear.app/mcp" });
  expect(await settleConnectCards(f, team)).toBe(1);
  // Nobody was picked yet: the agent hears nothing until a person gives it the connection, and then once.
  await wakeConnectCards(f, f.org.id, f.agent.id);
  expect(await noticesFor(f, mine.id)).toHaveLength(0);
  await giveConnection(f.db, f.owner.id, f.org.id, f.agent.id, team.id);
  await wakeConnectCards(f, f.org.id, f.agent.id);
  await wakeConnectCards(f, f.org.id, f.agent.id);
  const told = await noticesFor(f, mine.id);
  expect(told).toHaveLength(1);
  expect(String((told[0]?.meta.notice as { text?: string } | undefined)?.text)).toContain("Go on with what the person");
});

test("another agent's own connection settles no card; one given while the agent was at work isn't told again", async () => {
  f = await setup();
  const serverUrl = "https://mcp.linear.app/mcp";
  const card = await offer(f, await runFor(f, f.owner.id, "list issues"), { app: "Linear", why: "x" });
  const legal = await createAgent(
    f.db,
    f.owner.id,
    f.org.id,
    { name: "Legal", handle: "legal" },
    { model: "claude-sonnet-5-5" },
  );
  const own = await connection(f, {
    connector: `custom:${crypto.randomUUID()}`,
    serverUrl,
    agentId: legal.id,
  });
  expect(await settleConnectCards(f, own)).toBe(0);
  const team = await connection(f, { connector: "linear", serverUrl });
  expect(await settleConnectCards(f, team)).toBe(1);
  await giveConnection(f.db, f.owner.id, f.org.id, f.agent.id, team.id);
  await wakeConnectCards(f, f.org.id, f.agent.id, { atWorkIn: f.general.id });
  await wakeConnectCards(f, f.org.id, f.agent.id);
  expect(await noticesFor(f, card.id)).toHaveLength(0);
});

test("an agent with every tool is told at once; a card that waits goes on with the app signed in again", async () => {
  f = await setup();
  const serverUrl = "https://mcp.linear.app/mcp";
  const every = (all: boolean) =>
    setAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id, {
      all,
      connectors: {},
      scopes: [{ connectionId: null, scope: "setup:write" }],
      tools: { allow: [], deny: [] },
    });
  await every(true);
  const first = await offer(f, await runFor(f, f.owner.id, "list issues"), { app: "Linear", why: "x" });
  const gone = () => f.db.update(schema.connectorConnections).set({ revokedAt: new Date() });
  expect(await settleConnectCards(f, await connection(f, { connector: "linear", serverUrl }))).toBe(1);
  expect(await noticesFor(f, first.id)).toHaveLength(1);

  await gone();
  await every(false);
  const second = await offer(f, await runFor(f, f.owner.id, "and again"), { app: "Linear", why: "x" });
  const old = await connection(f, { connector: "linear", serverUrl });
  expect(await settleConnectCards(f, old)).toBe(1);
  await gone();
  const now = await connection(f, { connector: "linear", serverUrl });
  await carryConnectCards(f.db, f.org.id, old.id, now.id);
  await giveConnection(f.db, f.owner.id, f.org.id, f.agent.id, now.id);
  await wakeConnectCards(f, f.org.id, f.agent.id);
  expect(await noticesFor(f, second.id)).toHaveLength(1);
});

test("a person's own git account settles no GitHub card: GitHub is the team's", async () => {
  f = await setup();
  const bia = await addMember(f.db, f.org.id, "member", "bia");
  const card = await offer(f, await runFor(f, bia.id, "connect github"), { app: "GitHub", why: "x" });
  const own = await connection(f, {
    connector: "github",
    serverUrl: "https://mcp.github.example.com/mcp",
    ownerUserId: bia.id,
  });
  expect(await settleConnectCards(f, own)).toBe(0);
  expect(await noticesFor(f, card.id)).toHaveLength(0);
});

test("a card waits in the inbox of who can answer it, quietly, and leaves once it is connected", async () => {
  f = await setup();
  const why = "To read Acme's tickets.";
  const url = "https://mcp.acme.example.com/mcp";
  const first = await offer(f, await runFor(f, f.owner.id, "connect it"), { url, why });
  expect(await waiting(f, f.owner.id)).toMatchObject([
    {
      kind: "change_request",
      question: why,
      source: { messageId: first.id, action: "connect_app", label: "mcp.acme.example.com" },
    },
  ]);
  expect(await f.db.select().from(schema.outbox).where(eq(schema.outbox.kind, "push.send"))).toEqual([]);
  // Offered again here: one row, the newest card's.
  const again = await offer(f, await runFor(f, f.owner.id, "again"), { url, why });
  expect((await waiting(f, f.owner.id)).map((w) => w.source.messageId)).toEqual([again.id]);
  await settleConnectCards(f, await connection(f, { connector: `custom:${crypto.randomUUID()}`, serverUrl: url }));
  expect(await waiting(f, f.owner.id)).toEqual([]);
});

test("who can't connect it doesn't get the row: whoever here may does, also once the person asks them", async () => {
  f = await setup();
  const bia = await addMember(f.db, f.org.id, "member", "Bia Rocha");
  await addChannelMember(f.db, f.owner.id, f.org.id, f.general.id, { userId: bia.id });
  const card = await offer(f, await runFor(f, bia.id, "connect GitHub"), { app: "GitHub", why: "To read the code." });
  expect(await waiting(f, bia.id)).toEqual([]);
  expect(await waiting(f, f.owner.id)).toMatchObject([{ source: { messageId: card.id, label: "GitHub" } }]);
  // Asked, it goes on waiting on who can connect it.
  await askAdmins({ db: f.db }, bia.id, f.org.id, { what: "connector", messageId: card.id });
  expect(await waiting(f, f.owner.id)).toMatchObject([{ source: { messageId: card.id } }]);
  // Every git host is the team's to connect.
  const why = "To read the code.";
  for (const app of ["GitLab", "Bitbucket"]) await offer(f, await runFor(f, bia.id, `connect ${app}`), { app, why });
  expect(await waiting(f, bia.id)).toEqual([]);
  expect((await waiting(f, f.owner.id)).map((w) => w.source.label).sort()).toEqual(["Bitbucket", "GitHub", "GitLab"]);
  // One they can connect as their own waits on them alone, until they send it on.
  const linear = await offer(f, await runFor(f, bia.id, "connect Linear"), { app: "Linear", why: "To read." });
  expect(await waiting(f, bia.id)).toMatchObject([{ source: { label: "Linear" } }]);
  expect(await waiting(f, f.owner.id)).toHaveLength(3);
  await askAdmins({ db: f.db }, bia.id, f.org.id, { what: "connector", messageId: linear.id });
  expect(await waiting(f, bia.id)).toEqual([]);
});

test("a card nobody answered leaves the inbox after a week, and at once when its message is deleted", async () => {
  f = await setup();
  const why = "To read the issues.";
  const linear = await offer(f, await runFor(f, f.owner.id, "Linear"), { app: "Linear", why });
  await offer(f, await runFor(f, f.owner.id, "Sentry"), { app: "Sentry", why });
  expect(await expireCardAsks({ db: f.db })).toBe(0);
  await f.db.update(schema.messages).set({ deletedAt: new Date() }).where(eq(schema.messages.id, linear.id));
  expect(await expireCardAsks({ db: f.db })).toBe(1);
  expect((await waiting(f, f.owner.id)).map((w) => w.source.label)).toEqual(["Sentry"]);
  const day = 24 * 3600_000;
  expect(await expireCardAsks({ db: f.db, now: () => new Date(Date.now() + 6 * day) })).toBe(0);
  expect(await expireCardAsks({ db: f.db, now: () => new Date(Date.now() + 7 * day) })).toBe(1);
  expect(await waiting(f, f.owner.id)).toEqual([]);
});

test("a card takes the place of the same person's older one alone, and two posted at once leave one", async () => {
  f = await setup();
  const why = "To read the issues.";
  const bia = await addMember(f.db, f.org.id, "member", "Bia Rocha");
  await addChannelMember(f.db, f.owner.id, f.org.id, f.general.id, { userId: bia.id });
  const hers = await offer(f, await runFor(f, bia.id, "Linear"), { app: "Linear", why });
  const [one, two] = [await runFor(f, f.owner.id, "Linear"), await runFor(f, f.owner.id, "Linear too")];
  const cards = await Promise.all([offer(f, one, { app: "Linear", why }), offer(f, two, { app: "Linear", why })]);
  const left = await waiting(f, f.owner.id);
  expect(left).toHaveLength(1);
  expect(cards.map((c) => c.id)).toContain(left[0]?.source.messageId ?? "");
  expect((await waiting(f, bia.id)).map((w) => w.source.messageId)).toEqual([hers.id]);
  // Two people who can't connect it ask the same admin: each card is its own.
  const caio = await addMember(f.db, f.org.id, "member", "Caio Lima");
  await addChannelMember(f.db, f.owner.id, f.org.id, f.general.id, { userId: caio.id });
  await offer(f, await runFor(f, bia.id, "GitHub"), { app: "GitHub", why });
  await offer(f, await runFor(f, caio.id, "GitHub"), { app: "GitHub", why });
  expect((await waiting(f, f.owner.id)).filter((w) => w.source.label === "GitHub")).toHaveLength(2);
});

test("a card with no address adds no row: nothing would say it was answered", async () => {
  f = await setup();
  await offer(f, await runFor(f, f.owner.id, "add our MCP"), { why: "To read Acme's tickets." });
  expect(await waiting(f, f.owner.id)).toEqual([]);
});

test("a card in a task's conversation waits on who reads the task, and on nobody else", async () => {
  f = await setup();
  const bia = await addMember(f.db, f.org.id, "member", "Bia Rocha");
  const caio = await addMember(f.db, f.org.id, "member", "Caio Lima");
  const task = await createIssue({ db: f.db, pubsub: f.pubsub }, { type: "person", userId: bia.id }, f.org.id, {
    title: "Weekly report",
    audience: { mode: "people", userIds: [bia.id] },
  });
  const room = await ensureTaskConversation(f.db, task.id);
  const at = async (userId: string) => ({
    ...(await runFor(f, userId, "connect Linear")),
    channelId: room.channelId,
    threadRootId: room.rootId,
    replyInThread: true,
  });
  const card = await offer(f, await at(bia.id), { app: "Linear", why: "To read the issues." });
  expect(card.channelId).toBe(room.channelId);
  expect(await waiting(f, bia.id)).toMatchObject([{ source: { messageId: card.id, threadId: room.rootId } }]);
  await offer(f, await at(caio.id), { app: "Linear", why: "To read the issues." });
  // Read as the inbox lists it: whatever row was written, whether its place can be read or not.
  expect((await listNotifications({ db: f.db }, caio.id, f.org.id)).items).toEqual([]);
});
