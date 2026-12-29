import { afterEach, beforeEach, expect, test } from "bun:test";
import type { OutsideAsk, OutsideDecision } from "@agenteschat/adapters/approval-channel";
import { eq, schema } from "@agenteschat/db";
import { createReminder, grantScopes, type OutsideChannel, syncOutsideAsk, type ToolSource } from "@agenteschat/engine";
import { browser, createTestServer, joinByInvitation, seedOrg, signUp, type TestServer } from "./harness";

const merged: Record<string, unknown>[] = [];
const github: ToolSource = {
  name: "test-github",
  tools: async () => [
    {
      name: "github_merge_pr",
      description: "Merge a pull request",
      scope: "github:pr.merge",
      inputSchema: { type: "object", properties: { pr: { type: "integer" } }, required: ["pr"] },
      describe: (i) => ({ title: `Merge PR #${i.pr}` }),
      execute: async (input) => {
        merged.push(input);
        return { content: "merged" };
      },
    },
  ],
};

let t: TestServer;
beforeEach(async () => {
  merged.length = 0;
  t = await createTestServer({
    toolSources: [github],
    reply: (req) => {
      const last = JSON.stringify(req.messages.at(-1)?.content);
      if (last.includes("merged")) return { chunks: ["Merge done."] };
      if (last.includes("refused")) return { chunks: ["OK, leaving it."] };
      return {
        chunks: [],
        toolUses: [
          {
            name: "github_merge_pr",
            input: {
              pr: last.includes("43") ? 43 : 42,
              why: "CI passed and the review is done: merging ships the fix today.",
            },
          },
        ],
      };
    },
  });
});
afterEach(() => t.close());

test("approvals API: list, approve (resumes the run), and decisions are final", async () => {
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId, channelId, agentId } = await seedOrg(owner);
  await grantScopes(t.db, orgId, agentId, [{ connectionId: null, scope: "github:pr.merge" }]);
  await owner(`/api/app/organizations/${orgId}/channels/${channelId}/messages`, { json: { body: "@dev merge 42" } });
  await t.drain();

  const list = (await (await owner(`/api/app/organizations/${orgId}/approvals?status=pending`)).json()) as {
    approvals: { id: string; title: string; canDecide: boolean; params: unknown; messageId: string }[];
  };
  expect(list.approvals).toHaveLength(1);
  expect(list.approvals[0]).toMatchObject({ title: "Merge PR #42", canDecide: true, params: { pr: 42 } });
  const id = list.approvals[0]?.id;

  // Asked in the channel: the card is in the main timeline.
  const messages = (await (await owner(`/api/app/organizations/${orgId}/channels/${channelId}/messages`)).json()) as {
    messages: { body: string; meta: Record<string, unknown> }[];
  };
  expect(messages.messages.at(-1)).toMatchObject({ body: "Approval request: Merge PR #42", meta: { approvalId: id } });

  const approved = await owner(`/api/app/organizations/${orgId}/approvals/${id}/approve`, { json: {} });
  expect(approved.status).toBe(200);
  expect(await approved.json()).toMatchObject({ status: "approved", canDecide: false });
  await t.drain();
  expect(merged).toEqual([{ pr: 42 }]);
  expect((await owner(`/api/app/organizations/${orgId}/approvals/${id}/refuse`, { json: {} })).status).toBe(409);
  const one = (await (await owner(`/api/app/organizations/${orgId}/approvals/${id}`)).json()) as { status: string };
  expect(one.status).toBe("approved");
});

test("approvals API: one that holds something from inside is approved by itself, by who says they read it", async () => {
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId, channelId, agentId } = await seedOrg(owner);
  await grantScopes(t.db, orgId, agentId, [{ connectionId: null, scope: "github:pr.merge" }]);
  await owner(`/api/app/organizations/${orgId}/channels/${channelId}/messages`, { json: { body: "@dev merge 42" } });
  await t.drain();
  await t.db.update(schema.approvals).set({ origin: { kind: "unattended", stranger: true, inside: true } });
  const api = async (path: string, json?: Record<string, unknown>) => {
    const response = await owner(`/api/app/organizations/${orgId}/approvals${path}`, json && { json });
    return { status: response.status, body: await response.json() };
  };
  const { body: list } = await api("?status=pending");
  const [card] = (list as { approvals: { id: string }[] }).approvals;
  expect(card).toMatchObject({ readFirst: true, learns: false, origin: null });
  const id = card?.id ?? "";
  expect(await api(`/${id}/approve`, {})).toMatchObject({
    status: 409,
    body: { error: { code: "approval.read_first" } },
  });
  expect(await api("/decide", { ids: [id], decision: "approve" })).toMatchObject({
    status: 200,
    body: { approvals: [], skipped: [id] },
  });
  // An email with files also takes that they were named, which an app older than them never says.
  const [asked] = await t.db.select().from(schema.approvals);
  const email = { tool: "mail_own_send", params: { file_ids: [crypto.randomUUID()] } };
  await t.db.update(schema.approvals).set(email);
  expect(await api(`/${id}/approve`, { read: true })).toMatchObject({ status: 409 });
  await t.db.update(schema.approvals).set({ origin: null });
  expect(await api("/decide", { ids: [id], decision: "approve" })).toMatchObject({ body: { skipped: [id] } });
  await t.db.update(schema.approvals).set({ origin: asked?.origin, tool: asked?.tool, params: asked?.params });
  expect(await api(`/${id}/approve`, { read: true, files: true })).toMatchObject({
    status: 200,
    body: { status: "approved" },
  });
  await t.drain();
  expect(merged).toEqual([{ pr: 42 }]);
});

test("approvals API: an action approved ahead is on its routine and withdrawn with cancel before its time", async () => {
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const ownerId = ((await (await owner("/api/app/me")).json()) as { user: { id: string } }).user.id;
  const { orgId, channelId, agentId } = await seedOrg(owner);
  const at = new Date(Date.now() + 2 * 3600_000);
  const routine = await createReminder({ db: t.db, pubsub: t.adapters.pubsub }, ownerId, orgId, {
    agentId,
    channelId,
    threadId: null,
    at,
    timezone: "UTC",
    description: "in two hours",
    message: "Post de lançamento",
    askAgent: true,
  });
  const row = (id: string, runAt: Date | null) => ({
    id,
    orgId,
    agentId,
    channelId,
    threadRootId: crypto.randomUUID(),
    toolUseId: `call-${id}`,
    tool: "composio_COMPOSIO_MULTI_EXECUTE_TOOL",
    scope: "custom:x:write",
    params: { tools: [{ tool_slug: "LINKEDIN_PUBLISH_POST" }] },
    actionHash: "hash",
    title: "Composio: LINKEDIN_PUBLISH_POST",
    status: "approved" as const,
    expiresAt: at,
    ownerUserId: ownerId,
    routineId: runAt ? routine.id : null,
    runAt,
  });
  const ahead = crypto.randomUUID();
  const now = crypto.randomUUID();
  await t.db.insert(schema.approvals).values([row(ahead, at), row(now, null)]);
  const api = (path: string, init?: Parameters<typeof owner>[1]) =>
    owner(`/api/app/organizations/${orgId}${path}`, init);
  const listed = (await (await api("/routines")).json()) as { routines: { id: string; ahead: unknown[] }[] };
  expect(listed.routines.find((r) => r.id === routine.id)?.ahead).toEqual([
    expect.objectContaining({ id: ahead, status: "approved", runAt: at.toISOString(), canCancel: true }),
  ]);

  const canceled = await api(`/approvals/${ahead}/cancel`, { json: {} });
  expect(canceled.status).toBe(200);
  expect(await canceled.json()).toMatchObject({ status: "canceled", runAt: at.toISOString(), canCancel: false });
  const after = (await (await api("/routines")).json()) as {
    routines: { id: string; active: boolean; ahead: unknown[] }[];
  };
  // Its one-off had nothing else to do: it no longer fires.
  expect(after.routines.find((r) => r.id === routine.id)).toMatchObject({ active: false, ahead: [] });
  const again = await api(`/approvals/${ahead}/cancel`, { json: {} });
  expect(again.status).toBe(409);
  expect(await again.json()).toMatchObject({ error: { code: "approval.not_cancelable" } });
  const plain = await api(`/approvals/${now}/cancel`, { json: {} });
  expect(plain.status).toBe(409);
  expect(await plain.json()).toMatchObject({ error: { code: "approval.not_ahead" } });
});

test("approvals API: 'Aprovar tudo' decides exactly the ids sent and resumes the run once", async () => {
  await t.close();
  t = await createTestServer({
    toolSources: [github],
    reply: (req) => {
      const last = JSON.stringify(req.messages.at(-1)?.content);
      if (last.includes("merged")) return { chunks: ["Both merged."] };
      const why = "CI passed and the review is done: merging ships the fix today.";
      return {
        chunks: [],
        toolUses: [
          { name: "github_merge_pr", input: { pr: 42, why } },
          { name: "github_merge_pr", input: { pr: 43, why } },
        ],
      };
    },
  });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId, channelId, agentId } = await seedOrg(owner);
  await grantScopes(t.db, orgId, agentId, [{ connectionId: null, scope: "github:pr.merge" }]);
  await owner(`/api/app/organizations/${orgId}/channels/${channelId}/messages`, { json: { body: "@dev merge both" } });
  await t.drain();
  const list = (await (await owner(`/api/app/organizations/${orgId}/approvals?status=pending`)).json()) as {
    approvals: { id: string; messageId: string }[];
  };
  expect(list.approvals).toHaveLength(2);
  // One card for both.
  expect(new Set(list.approvals.map((a) => a.messageId)).size).toBe(1);
  // The card's requests by the card, wherever the org's list stops.
  const cardId = list.approvals[0]?.messageId ?? "";
  const onCard = (await (await owner(`/api/app/organizations/${orgId}/approvals?messageId=${cardId}`)).json()) as {
    approvals: unknown[];
  };
  expect(onCard.approvals).toHaveLength(2);
  const elsewhere = (await (
    await owner(`/api/app/organizations/${orgId}/approvals?messageId=${crypto.randomUUID()}`)
  ).json()) as { approvals: unknown[] };
  expect(elsewhere.approvals).toHaveLength(0);
  const ids = list.approvals.map((a) => a.id);
  const res = await owner(`/api/app/organizations/${orgId}/approvals/decide`, {
    json: { ids, decision: "approve" },
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { approvals: { status: string }[]; skipped: string[] };
  expect(body.approvals.map((a) => a.status)).toEqual(["approved", "approved"]);
  expect(body.skipped).toEqual([]);
  await t.drain();
  expect(merged.map((m) => m.pr).sort()).toEqual([42, 43]);
  expect(
    (await owner(`/api/app/organizations/${orgId}/approvals/decide`, { json: { ids: [], decision: "approve" } }))
      .status,
  ).toBe(400);
});

test("approvals API: who approves for me decides my approvals in my name while I'm out, and may say no", async () => {
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId, channelId, agentId } = await seedOrg(owner);
  await grantScopes(t.db, orgId, agentId, [{ connectionId: null, scope: "github:pr.merge" }]);
  const ana = await joinByInvitation(t, owner, orgId, "ana@example.com");
  const bruno = await joinByInvitation(t, owner, orgId, "bruno@example.com");
  const idOf = async (email: string) =>
    (await t.db.select().from(schema.users).where(eq(schema.users.email, email)))[0]?.id ?? "";
  const [anaId, brunoId] = [await idOf("ana@example.com"), await idOf("bruno@example.com")];
  await t.db.update(schema.agents).set({ ownerUserId: anaId }).where(eq(schema.agents.id, agentId));
  const cover = `/api/app/organizations/${orgId}/me/approval-cover`;

  const self = await ana(cover, {
    method: "PUT",
    json: { userId: anaId, mode: "while_out", risky: true, endsAt: null },
  });
  expect(self.status).toBe(400);
  const set = await ana(cover, {
    method: "PUT",
    json: { userId: brunoId, mode: "while_out", risky: true, endsAt: null },
  });
  expect(set.status).toBe(200);
  expect(await set.json()).toMatchObject({ cover: { userId: brunoId, mode: "while_out", risky: true, active: false } });
  await t.db
    .update(schema.organizationMembers)
    .set({ availability: "out" })
    .where(eq(schema.organizationMembers.userId, anaId));
  expect(await (await bruno(cover)).json()).toMatchObject({ cover: null, covering: [{ userId: anaId, active: true }] });

  await owner(`/api/app/organizations/${orgId}/channels/${channelId}/messages`, { json: { body: "@dev merge 42" } });
  await t.drain();
  const list = (await (await bruno(`/api/app/organizations/${orgId}/approvals?status=pending`)).json()) as {
    approvals: { id: string; canDecide: boolean }[];
  };
  expect(list.approvals).toMatchObject([{ canDecide: true }]);
  const id = list.approvals[0]?.id;
  const always = await bruno(`/api/app/organizations/${orgId}/approvals/${id}/approve`, { json: { always: true } });
  expect(always.status).toBe(409);
  const approved = await bruno(`/api/app/organizations/${orgId}/approvals/${id}/approve`, { json: {} });
  expect(await approved.json()).toMatchObject({
    status: "approved",
    decidedByUserId: brunoId,
    decidedForUserId: anaId,
  });

  expect((await bruno(`/api/app/organizations/${orgId}/approval-covers/${anaId}`, { method: "DELETE" })).status).toBe(
    204,
  );
  expect(await (await ana(cover)).json()).toMatchObject({ cover: null });
});

test("approvals API: the right hand approves for me, within what I set (ADR 0139 §2)", async () => {
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId } = await seedOrg(owner);
  const ana = await joinByInvitation(t, owner, orgId, "ana@example.com");
  const path = `/api/app/organizations/${orgId}/me/right-hand-approvals`;

  expect(await (await ana(path)).json()).toMatchObject({
    enabled: false,
    newAgents: true,
    agentChanges: true,
    budgetCapNanoUsd: 20_000_000_000,
    mayDecide: { newAgents: true, agentChanges: false },
    caps: { decisionsPerDay: 10, newAgentsPerDay: 2, monthNanoUsd: 50_000_000_000 },
  });
  expect((await ana(path, { method: "PUT", json: { budgetCapNanoUsd: 60_000_000_000 } })).status).toBe(400);
  const set = await ana(path, {
    method: "PUT",
    json: { enabled: true, newAgents: false, budgetCapNanoUsd: 10_000_000_000, guidance: "Nada duplicado." },
  });
  expect(set.status).toBe(200);
  expect(await set.json()).toMatchObject({ enabled: true, newAgents: false, guidance: "Nada duplicado." });
  const undo = `/api/app/organizations/${orgId}/right-hand-decisions/${crypto.randomUUID()}/undo`;
  expect((await ana(undo, { json: {} })).status).toBe(404);
});

test("approvals API: 'Rodar este agora' runs an approved action waiting behind another conversation's request", async () => {
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId, channelId, agentId } = await seedOrg(owner);
  await grantScopes(t.db, orgId, agentId, [{ connectionId: null, scope: "github:pr.merge" }]);
  const post = (body: string) =>
    owner(`/api/app/organizations/${orgId}/channels/${channelId}/messages`, { json: { body } });
  await post("@dev merge 42");
  await t.drain();
  await post("@dev merge 43");
  await t.drain();
  type View = { id: string; messageId: string; afterIds: string[]; canRunNow: boolean; status: string };
  const listed = async () =>
    ((await (await owner(`/api/app/organizations/${orgId}/approvals`)).json()) as { approvals: View[] }).approvals;
  const [later, first] = await listed();
  if (!first || !later) throw new Error("two requests expected");
  // Two conversations, two cards; the later one was asked after the first.
  expect(later.messageId).not.toBe(first.messageId);
  expect(later.afterIds).toEqual([first.id]);
  await owner(`/api/app/organizations/${orgId}/approvals/${later.id}/approve`, { json: {} });
  await t.drain();
  expect(merged).toHaveLength(0);
  expect((await listed()).find((a) => a.id === later.id)?.canRunNow).toBe(true);
  const res = await owner(`/api/app/organizations/${orgId}/approvals/${later.id}/run-now`, { json: {} });
  expect(res.status).toBe(200);
  await t.drain();
  expect(merged).toHaveLength(1);
  const again = await owner(`/api/app/organizations/${orgId}/approvals/${later.id}/run-now`, { json: {} });
  expect(again.status).toBe(409);
  expect(await again.json()).toMatchObject({ error: { code: "approval.not_waiting" } });
});

test("approvals API: another system's request is decided there by its card's own buttons, never with the others at once", async () => {
  const outsideChannels: OutsideChannel[] = [];
  const s = await createTestServer({ outsideChannels });
  try {
    const owner = browser(s);
    await signUp(owner, "owner@example.com");
    const { orgId, channelId, agentId } = await seedOrg(owner);
    const pressed: OutsideDecision[] = [];
    const ask: OutsideAsk = {
      approval: "1",
      issuedAt: "2026-12-15T12:00:00Z",
      decideBy: new Date(Date.now() + 3600_000).toISOString(),
      state: "waiting",
      title: "Clerk asks to change the company acme",
      facts: [{ label: "Adds", value: "lease: true" }],
      whole: true,
      shown: "sha256:1",
      said: "",
      deciders: ["owner@example.com"],
      page: "https://there.example/?id=1",
    };
    const [person] = await s.db.select().from(schema.users).where(eq(schema.users.email, "owner@example.com"));
    if (!person) throw new Error("no owner");
    const channel: OutsideChannel = {
      name: "There",
      orgId,
      channelId,
      agentId,
      people: { [person.id]: "owner@example.com" },
      client: {
        take: async () => [],
        read: async () => ask,
        decide: async (_review, decision) => {
          pressed.push(decision);
          return { refused: null, ask: { ...ask, state: "approved" } };
        },
      },
    };
    outsideChannels.push(channel);
    await syncOutsideAsk({ db: s.db, pubsub: s.adapters.pubsub }, channel, ask.page);
    const [row] = await s.db.select().from(schema.approvals);
    const api = `/api/app/organizations/${orgId}/approvals`;
    const all = await owner(`${api}/decide`, { json: { ids: [row?.id], decision: "approve" } });
    expect(await all.json()).toMatchObject({ skipped: [row?.id] });
    expect(pressed).toEqual([]);
    const one = await owner(`${api}/${row?.id}/approve`, { json: {} });
    expect(await one.json()).toMatchObject({ status: "approved" });
    expect(pressed).toEqual([{ decision: "approve", shown: "sha256:1", person: "owner@example.com" }]);
  } finally {
    await s.close();
  }
});
