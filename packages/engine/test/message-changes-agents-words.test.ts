import { afterEach, describe, expect, test } from "bun:test";
import { eq, rowsOf, schema, sql } from "@agenteschat/db";
import type { ModelRequest } from "@agenteschat/providers";
import {
  addChannelMember,
  consolidateItem,
  correctAgentMessage,
  createAgent,
  createArtifact,
  createChannel,
  createDriveLink,
  createFileArtifact,
  DELETED_MESSAGE_DAYS,
  deleteMessage,
  drainOutbox,
  ensureThreadSummary,
  getArtifact,
  insertMessage,
  inspectDriveLink,
  messageView,
  openDm,
  postPersonMessage,
  pruneMessageVersions,
  publishMessageCreated,
  restoreMessage,
} from "../src";
import { noteOnMessage } from "../src/agent-actions";
import { failCallRecap } from "../src/calls/recap";
import { settleConnectCards } from "../src/connectors/connect-cards";
import { openPublicDrive } from "../src/drive-links";
import { notifyQuestion } from "../src/notification-producers";
import { syncQuestionMessage } from "../src/questions";
import { setCardOnMessage } from "../src/right-hand-proactive";
import { markPassedOn, markTriage } from "../src/run-inbox";
import { syncSecretMessage } from "../src/secrets";
import { usageCardResumed, usageWaitNoteEnded } from "../src/usage-pause";
import { workView } from "../src/works";
import { addMember, type Fixture, insertRuns, setup } from "./fixtures";
import { channelRoutine, fire, messagesIn } from "./routine-fixtures";
import { besideUncommitted } from "./uncommitted";

/** What an agent wrote in a channel, deleted there by an administrator (ADR 0336): its copies, late writes, who hears. */

let f: Fixture;
let ana: { id: string };
let rui: { id: string };
afterEach(() => f?.close());
const start = async (options: Parameters<typeof setup>[0] = {}) => {
  f = await setup(options);
  ana = await addMember(f.db, f.org.id, "member", "Ana");
  rui = await addMember(f.db, f.org.id, "admin", "Rui");
  for (const u of [ana, rui]) await addChannelMember(f.db, f.owner.id, f.org.id, f.general.id, { userId: u.id });
};

const deps = () => ({ db: f.db, pubsub: f.pubsub, artifacts: f.artifactDeps });
type Extra = Partial<Parameters<typeof postPersonMessage>[4]>;
const post = (body: string, extra: Extra = {}, userId = ana.id, channelId = f.general.id) =>
  postPersonMessage({ db: f.db, pubsub: f.pubsub, files: f.artifactDeps }, userId, f.org.id, channelId, {
    body,
    ...extra,
  });
type Written = Partial<Parameters<typeof insertMessage>[1]> & { runId?: string | null };
const agentSays = (body: string, { runId = null, ...more }: Written = {}) =>
  insertMessage(f.db, {
    orgId: f.org.id,
    channelId: f.general.id,
    author: { type: "agent", agentId: f.agent.id, runId, hop: 0, stretchId: null },
    body,
    ...more,
  });
const remove = (id: string) => deleteMessage(deps(), rui.id, f.org.id, id);
const restore = (id: string) => restoreMessage(deps(), rui.id, f.org.id, id);
const drain = () => drainOutbox(f.db, f.handlers);
const row = async (id: string) => {
  const [m] = await f.db.select().from(schema.messages).where(eq(schema.messages.id, id));
  if (!m) throw new Error("no row");
  return m;
};
/** The tables, whichever they are, with a row that says `word`. */
const saying = async (word: string) => {
  const names = rowsOf<{ name: string }>(
    await f.db.execute(sql`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition order by 1`),
  );
  const each = names.map(
    ({ name }) =>
      sql`select ${name}::text as name where exists (select 1 from ${sql.identifier(name)} x where to_jsonb(x)::text like ${`%${word}%`})`,
  );
  return rowsOf<{ name: string }>(await f.db.execute(sql.join(each, sql` union all `)))
    .map((r) => r.name)
    .sort();
};

describe("its copies", () => {
  test("replies, quotes, forwards, inboxes, search, a summary and memory lose the words; Undo writes them back", async () => {
    await start({ reply: () => ({ chunks: ["Vamos plantar abacaxi"] }) });
    const ask = await post("@dev o que plantar?");
    await drain();
    const said = (await f.db.select().from(schema.messages)).find((m) => m.authorType === "agent");
    if (!said) throw new Error("no answer");
    expect(said.body).toBe("Vamos plantar abacaxi");
    const dm = await openDm(f.db, ana.id, f.org.id, { userId: rui.id });
    const reply = await post("sim", { replyTo: said.id });
    const quote = await post("> plantar abacaxi\n\nmesmo?", {
      quotes: [{ text: "plantar abacaxi", messageId: said.id }],
    });
    const sent = await post("", { forward: said.id }, ana.id, dm.id);
    await post("eu topo", { threadId: said.id });
    await drain();
    await ensureThreadSummary(f.context, f.org.id, said.id, { force: true });
    const theo = await createAgent(
      f.db,
      f.owner.id,
      f.org.id,
      { name: "Theo", handle: "theo", role: "x", instructions: "x", credentialId: f.agent.credentialId },
      { model: "claude-sonnet-5-5" },
    );
    const learn = (content: string, more: object) =>
      consolidateItem(f.db, {
        orgId: f.org.id,
        kind: "fact",
        scopeType: "agent",
        scopeId: theo.id,
        agentId: theo.id,
        subject: content,
        content,
        sourceIds: [said.id],
        confidence: 0.9,
        ...more,
      } as never);
    const at = new Date().toISOString();
    const heard = { type: "agent" as const, ref: said.id, agentId: f.agent.id, at };
    // By the reflection on the thread, and by another agent that read it.
    await learn("o time planta abacaxi", { createdByKind: "job", evidence: [heard] });
    await learn("a feira pede abacaxi", { createdByKind: "agent", createdById: theo.id, evidence: [heard] });
    await learn("prefiro abacate", {
      createdByKind: "agent",
      createdById: theo.id,
      evidence: [{ ...heard, type: "self", agentId: theo.id }],
    });
    await drain();
    expect((await f.db.select().from(schema.notifications)).map((n) => [n.kind, n.userId])).toContainEqual([
      "agent_reply",
      ana.id,
    ]);
    const before = await Promise.all([said.id, reply.id, quote.id, sent.id].map(row));

    await remove(said.id);
    // The quoted passage is in the quoter's own words. The run keeps what it did.
    await f.db.update(schema.messages).set({ body: "mesmo?", meta: {} }).where(eq(schema.messages.id, quote.id));
    await f.db.delete(schema.searchDocuments).where(eq(schema.searchDocuments.sourceId, quote.id));
    expect(await saying("abacaxi")).toEqual(["agent_runs", "message_forwards", "message_versions"]);
    expect((await row(reply.id)).meta.replyTo).toMatchObject({ deleted: true, excerpt: "", authorName: "" });
    expect((await row(sent.id)).meta.forwarded).toMatchObject({ deleted: true, body: "" });
    expect((await saying("prefiro abacate")).length).toBeGreaterThan(0);

    await restore(said.id);
    await drain();
    expect(await row(said.id)).toEqual(before[0] as never);
    expect((await row(reply.id)).meta).toEqual(before[1]?.meta as never);
    expect((await row(sent.id)).meta).toEqual(before[3]?.meta as never);
    expect(await saying("o time planta abacaxi")).toContain("context_items");
    expect(await saying("a feira pede abacaxi")).toContain("context_items");
    expect(
      await f.db.select().from(schema.searchDocuments).where(eq(schema.searchDocuments.sourceId, said.id)),
    ).toHaveLength(1);
    expect((await row(ask.id)).deletedAt).toBeNull();

    await remove(said.id);
    await pruneMessageVersions({ db: f.db }, new Date(Date.now() + (DELETED_MESSAGE_DAYS + 1) * 864e5));
    expect((await saying("abacaxi")).filter((t) => !t.startsWith("agent_run"))).toEqual([]);
  });

  test("the items of its card and its report leave the inbox; one of several messages keeps its place, and a question loses the reply before it", async () => {
    await start();
    const [r] = await insertRuns(f, 1);
    const done = await agentSays("Relatório: abacaxi", { meta: { workEnd: { id: "w1", status: "done" } } });
    const card = await agentSays("Publicar abacaxi?", { meta: { approvalId: crypto.randomUUID() } });
    const before = await agentSays("Achei um abacaxi", { runId: r?.id });
    const item = (kind: string, groupKey: string, messageId: string, more = {}) =>
      f.db.insert(schema.notifications).values({
        orgId: f.org.id,
        userId: ana.id,
        kind,
        groupKey,
        source: { messageId, channelId: f.general.id },
        latest: { text: "abacaxi" },
        ...more,
      } as never);
    await item("agent_reply", "work_end:w1", done.id);
    await item("approval", `approval-card:${card.id}`, card.id, { doneAt: new Date(), count: 2 });
    await item("agent_reply", `agent_reply:${f.general.id}:top`, before.id, { count: 3 });
    const [q] = await f.db
      .insert(schema.agentQuestions)
      .values({
        orgId: f.org.id,
        runId: r?.id as string,
        agentId: f.agent.id,
        channelId: f.general.id,
        messageId: (await agentSays("Planto?", { runId: r?.id })).id,
        toolUseId: "t",
        text: "Planto?",
        requestedForUserId: ana.id,
        expiresAt: new Date(Date.now() + 3600_000),
      })
      .returning();
    await notifyQuestion(deps(), q as never);
    const inbox = () => f.db.select().from(schema.notifications).orderBy(schema.notifications.createdAt);
    expect((await inbox()).at(-1)?.latest).toMatchObject({ text: "Planto?", context: "Achei um abacaxi" });
    for (const m of [done, card, before]) await remove(m.id);
    expect((await inbox()).map((n) => n.groupKey).sort()).toEqual([
      `agent_question:${q?.id}`,
      `agent_reply:${f.general.id}:top`,
    ]);
    expect(JSON.stringify(await inbox())).not.toContain("abacaxi");
    expect((await inbox()).find((n) => n.kind === "agent_question")?.latest).toMatchObject({ text: "Planto?" });
  });

  test("what a person said to correct it stays, without the words it quoted; back, it quotes them again", async () => {
    await start();
    const m = await agentSays("Abacaxi dá em maio");
    const { item } = await correctAgentMessage(deps(), ana.id, f.org.id, m.id, "Dá em dezembro");
    const lesson = async () =>
      (await f.db.select().from(schema.contextItems).where(eq(schema.contextItems.id, item.id)))[0];
    const before = await lesson();
    expect(before?.content).toBe('A person corrected "Abacaxi dá em maio": Dá em dezembro');
    await drain();
    await remove(m.id);
    expect(await lesson()).toMatchObject({
      status: before?.status as "active",
      content: "A person corrected a reply deleted since: Dá em dezembro",
    });
    expect(await saying("Abacaxi")).toEqual(["message_versions"]);
    await restore(m.id);
    expect((await lesson())?.content).toBe(before?.content as string);
  });

  test("a work's line stops quoting the update that was deleted, and quotes it again once back", async () => {
    await start();
    const [work] = await f.db
      .insert(schema.agentWorks)
      .values({
        orgId: f.org.id,
        agentId: f.agent.id,
        channelId: f.general.id,
        anchorMessageId: (await agentSays("Vou cuidar disso")).id,
        ownThread: true,
        title: "Feira",
        status: "live",
        how: "agent",
        lastUpdateAt: new Date(),
        lastUpdateText: "Comprei abacaxi",
        updateSeq: 2,
      })
      .returning();
    const says = async () => (await workView(f.db, f.org.id, work?.id as string))?.lastUpdate?.text;
    const update = (text: string, seq: number) => agentSays(text, { meta: { workUpdate: { id: work?.id, seq } } });
    const [older, latest] = [await update("Fui à feira", 1), await update("Comprei abacaxi", 2)];
    await remove(older.id);
    expect(await says()).toBe("Comprei abacaxi");
    await remove(latest.id);
    expect(await says()).toBeUndefined();
    await restore(latest.id);
    expect(await says()).toBe("Comprei abacaxi");
  });
});

describe("files", () => {
  test("what the agent made for it alone goes to the trash with its public link, and comes back without it; anything else stays", async () => {
    await start();
    const agent = { type: "agent" as const, agentId: f.agent.id, channelId: f.general.id, runId: null };
    const upload = (title: string) =>
      createFileArtifact(f.artifactDeps, agent, f.org.id, {
        title,
        name: title,
        bytes: new TextEncoder().encode(title),
        contentType: "text/plain",
        channelId: f.general.id,
      });
    const page = await createArtifact(f.artifactDeps, agent, f.org.id, {
      title: "Relatório",
      content: { kind: "html", html: "<p>oi</p>" },
      channelId: f.general.id,
    });
    const doc = await createArtifact(f.artifactDeps, agent, f.org.id, {
      title: "Documento",
      content: { kind: "document", markdown: "oi" },
      channelId: f.general.id,
    });
    const [own, shared] = [await upload("a.txt"), await upload("b.txt")];
    const anas = await createFileArtifact(f.artifactDeps, { type: "person", userId: ana.id }, f.org.id, {
      title: "c.txt",
      name: "c.txt",
      bytes: new TextEncoder().encode("c"),
      contentType: "text/plain",
      channelId: f.general.id,
    });
    const links = {
      ...f.artifactDeps,
      secret: "fake-link-secret".padEnd(48, "x"),
      publicUrl: "https://app.example.com",
    };
    const at = { artifactId: own.id };
    const { snapshot } = await inspectDriveLink(links as never, f.owner.id, f.org.id, at);
    const link = await createDriveLink(links as never, f.owner.id, f.org.id, { ...at, snapshot, minutes: 60 });
    const token = new URL(link.url).pathname.slice("/s/".length);
    const opens = () => openPublicDrive(links as never, token);
    expect(await opens()).toBeTruthy();

    const refs = [page, doc, own, shared, anas].map((a) => ({ id: a.id, version: 1, title: a.title }));
    const m = await agentSays("os arquivos", { meta: { artifacts: refs } });
    await agentSays("de novo", { meta: { artifacts: refs.filter((a) => a.id === shared.id) } });
    await remove(m.id);
    const there = async (id: string) =>
      getArtifact(f.artifactDeps, { type: "person", userId: rui.id }, f.org.id, id).then(
        () => true,
        () => false,
      );
    const files = [page.id, own.id, doc.id, shared.id, anas.id];
    expect(await Promise.all(files.map(there))).toEqual([false, false, true, true, true]);
    await expect(opens()).rejects.toThrow();
    await restore(m.id);
    expect(await Promise.all(files.map(there))).toEqual([true, true, true, true, true]);
    await expect(opens()).rejects.toThrow();
  });

  test("in a private channel the administrator isn't in: the message goes, with the file made for it", async () => {
    await start();
    const { id: channelId } = await createChannel(f.db, f.owner.id, f.org.id, { name: "caixa", visibility: "private" });
    await addChannelMember(f.db, f.owner.id, f.org.id, channelId, { agentId: f.agent.id });
    const agent = { type: "agent" as const, agentId: f.agent.id, channelId, runId: null };
    const file = await createFileArtifact(f.artifactDeps, agent, f.org.id, {
      title: "a.txt",
      name: "a.txt",
      bytes: new TextEncoder().encode("a"),
      contentType: "text/plain",
      channelId,
    });
    const m = await agentSays("o arquivo", {
      channelId,
      meta: { artifacts: [{ id: file.id, version: 1, title: "a" }] },
    });
    const trashed = async () =>
      Boolean((await f.db.select().from(schema.artifacts).where(eq(schema.artifacts.id, file.id)))[0]?.deletedAt);
    await remove(m.id);
    expect((await row(m.id)).body).toBe("");
    expect(await trashed()).toBe(true);
    await restore(m.id);
    expect(await trashed()).toBe(false);
  });
});

describe("a late write to its row", () => {
  test("whoever writes by its id, whatever it writes: the row stays empty and nobody is shown it", async () => {
    await start();
    const [r] = await insertRuns(f, 1);
    if (!r) throw new Error("no run");
    const id = crypto.randomUUID();
    const m = await agentSays("abacaxi", {
      runId: r.id,
      meta: {
        question: { id },
        secretRequest: { id },
        actionCard: { kind: "usage_paused", state: "resumed", runId: r.id },
        usageWait: { runId: r.id, ended: true },
        callRecap: { callId: id, state: "posted" },
      },
    });
    await f.db.update(schema.agentRuns).set({ status: "done" });
    await remove(m.id);
    const events = f.listen(f.general.id);
    const writers: Record<string, () => Promise<unknown>> = {
      question: () =>
        syncQuestionMessage(f.db, { id, orgId: f.org.id, messageId: m.id } as never, { text: "abacaxi" } as never),
      secret: () =>
        syncSecretMessage(f.db, { id, orgId: f.org.id, messageId: m.id } as never, { name: "abacaxi" } as never),
      card: () => setCardOnMessage(deps(), f.org.id, m.id, { kind: "team_week", why: "abacaxi" }),
      receipt: () =>
        noteOnMessage(
          f.db,
          {
            orgId: f.org.id,
            messageId: m.id,
            kind: "issue.created",
            target: { title: "abacaxi" },
            createdAt: new Date(),
            undoableUntil: new Date(),
            params: {},
          } as never,
          ana.id,
          "undo",
        ),
      plan: () => usageWaitNoteEnded(deps(), r, true),
      resumed: () => usageCardResumed(deps(), f.org.id, m.id),
      triage: () => markTriage(f.db, m, true),
      work: () => markPassedOn(f.db, f.org.id, m.id, id, r.id),
      recap: () => failCallRecap(deps(), id),
      connected: () =>
        settleConnectCards(deps() as never, {
          id,
          orgId: f.org.id,
          connector: "github",
          serverUrl: "https://mcp.example.com",
          label: "abacaxi",
          ownerUserId: null,
          createdByUserId: null,
          agentId: null,
        }),
      // An answer written again, its words, its cards and who it names, by any statement.
      answer: () =>
        f.db
          .update(schema.messages)
          .set({
            body: "abacaxi",
            mentionedUserIds: [ana.id],
            editedAt: new Date(),
            meta: Object.fromEntries(
              [
                "actionCard",
                "actionNotes",
                "artifacts",
                "browser",
                "browserHandoff",
                "calendarProposal",
                "callMeeting",
                "callRecap",
                "callRecording",
                "canceled",
                "codeSuggestion",
                "deviceWait",
                "feedbackOffer",
                "interrupted",
                "linkPreviews",
                "longWork",
                "media",
                "meetingInvite",
                "memoryUpdates",
                "noInternet",
                "question",
                "reach",
                "resolved",
                "routineAdds",
                "secretRequest",
                "sealedBody",
                "usageWait",
                "voice",
                "transcript",
                "workEnd",
                "aKeyOfTomorrow",
              ].map((key) => [key, { text: "abacaxi" }]),
            ),
          })
          .where(eq(schema.messages.id, m.id)),
    };
    for (const [name, write] of Object.entries(writers)) {
      await write();
      const now = await row(m.id);
      expect([name, now.body, now.mentionedUserIds, JSON.stringify(now.meta).includes("abacaxi")]).toEqual([
        name,
        "",
        [],
        false,
      ]);
      // Only ids and marks at most.
      expect(Object.keys(now.meta).filter((k) => k !== "steeredRunIds")).toEqual([]);
    }
    await publishMessageCreated(f.pubsub, messageView(await row(m.id)));
    await Bun.sleep(5);
    expect(JSON.stringify(events)).not.toContain("abacaxi");
    expect(events.filter((e) => e.type === "message.created")).toEqual([]);
  });

  test("a routine's report that comes as its post of the day is deleted is a post of its own, never lost in that one", async () => {
    const said = ["Testes: 41 passaram.", "Testes de novo: 43 passaram.", "Testes à noite: 44 passaram."];
    let n = 0;
    await start({
      handOff: true,
      reply: (req: ModelRequest) => {
        if (JSON.stringify(req.messages).includes("Posted.")) return { chunks: ["Feito."] };
        return { chunks: [], toolUses: [{ name: "hand_off", input: { message: said[n++] } }] };
      },
    });
    const routine = await channelRoutine(f, { name: "Testes", prompt: "Rode os testes e diga como foram." });
    const again = async () => {
      await fire(f, routine.id, new Date(), "schedule");
      await drain();
    };
    await again();
    const [first] = await messagesIn(f, f.general.id);
    if (!first) throw new Error("no post");
    await besideUncommitted(f.db, first.id, () => remove(first.id), again, [routine.id]);
    const posts = async () => (await messagesIn(f, f.general.id)).map((m) => m.body);
    expect(await posts()).toEqual(["", said[1] as string]);
    await again();
    expect(await posts()).toEqual(["", `${said[1]}\n\n${said[2]}`]);
    await restore(first.id);
    expect((await posts())[0]).toBe(said[0] as string);
  });
});

describe("what agents are told", () => {
  const listening = async () => {
    const read: string[] = [];
    await start({
      reply: (req: ModelRequest) => {
        if (req.outputSchema) return { chunks: ['{"needs_agent":0,"scores":[],"reason":"none"}'] };
        read.push(JSON.stringify(req.messages));
        return { chunks: [`Resposta ${read.length}`] };
      },
    });
    return read;
  };

  test("of its own message, by who deleted it, once and with no blame; of a person's, never that its writer did it", async () => {
    const read = await listening();
    const anas = await post("o código é azul");
    await post("@dev oi");
    await drain();
    const own = (await f.db.select().from(schema.messages)).find((m) => m.body === "Resposta 1");
    await remove(own?.id as string);
    await remove(anas.id);
    await post("@dev e agora?");
    await drain();
    expect(read[1]).toContain("[Rui deleted a message of yours, sent ");
    expect(read[1]).toContain("[Rui deleted a message of this conversation, sent ");
    expect(read[1]).not.toContain("Ana deleted");
    expect(read[1]).not.toContain("azul");
    expect(read[1]).not.toContain("Resposta 1");
    expect(read[1]).not.toMatch(/wrong|mistake|not allowed/i);
    await post("@dev obrigado");
    await drain();
    expect(read[2]).not.toContain("deleted a message");
  });

  test("an agent asked by another's message that goes before it began ends without a word, and Undo asks it again", async () => {
    const read = await listening();
    const theo = await createAgent(
      f.db,
      f.owner.id,
      f.org.id,
      { name: "Theo", handle: "theo", role: "x", instructions: "x", credentialId: f.agent.credentialId },
      { model: "claude-sonnet-5-5" },
    );
    await addChannelMember(f.db, f.owner.id, f.org.id, f.general.id, { agentId: theo.id });
    const ask = await insertMessage(f.db, {
      orgId: f.org.id,
      channelId: f.general.id,
      author: { type: "agent", agentId: theo.id, runId: null, hop: 0, stretchId: null },
      body: "@dev publica a nota",
      mentionedAgentIds: [f.agent.id],
    } as never);
    await f.db.insert(schema.agentRuns).values({
      orgId: f.org.id,
      agentId: f.agent.id,
      channelId: f.general.id,
      threadRootId: ask.id,
      triggerMessageId: ask.id,
      trigger: "mention",
      hop: 1,
    });
    const execute = async () => {
      const [r] = await f.db.select().from(schema.agentRuns);
      await f.handlers["agent_run.execute"]?.(
        { payload: { runId: r?.id }, orgId: f.org.id, id: "j" } as never,
        {
          attempt: 1,
          lastAttempt: true,
        } as never,
      );
      return r;
    };
    await remove(ask.id);
    await execute();
    expect(read).toEqual([]);
    expect((await f.db.select().from(schema.agentRuns)).map((r) => r.status)).toEqual(["done"]);
    // Its context was never put together: no computer woken, nothing waited for.
    expect((await f.db.select().from(schema.agentRunSteps)).map((s) => s.data)).toEqual([
      { continuation: { outcome: "done", rule: "message_deleted" }, passed: { how: "deleted", silent: true } },
    ]);
    await restore(ask.id);
    await drain();
    expect(read).toHaveLength(1);
    expect(read[0]).toContain("publica a nota");
  });
});
