import type { PubSub } from "@agenteschat/adapters";
import { and, type Database, type Executor, eq, isNull, schema } from "@agenteschat/db";
import { serverText } from "@agenteschat/i18n";
import type { AppLocale } from "@agenteschat/i18n/locale";
import type { Agent } from "./agents";
import { canTalkTo, speakerFor } from "./audience";
import { openPersonAgentDm } from "./dms";
import { NotFoundError } from "./errors";
import { publishMessageCreated } from "./events";
import { getMessage, insertMessage, messageView } from "./messages";
import { enqueue } from "./outbox";
import { placeName } from "./places";
import { personLocale } from "./requester";
import { isRightHand } from "./right-hand";
import { closedRefusal, orgStanding } from "./standing";

/**
 * What the right hand does without being asked rests on these: who it may write to, one message in a person's DM
 * with it, a thing said only once, a card rewritten in place and the workspace's two switches. Each feature built on
 * them is a lane (`right-hand-lane.ts`). No model is called from here.
 */

const { agents, messages, organizationSettings, outbox } = schema;

/**
 * The workspace's right hand, or null when it may not act: the workspace is closed to changes, it is archived, or
 * (with `userId`) it may not talk to that person.
 */
export async function lodiFor(db: Database, orgId: string, userId?: string): Promise<Agent | null> {
  if (closedRefusal(await orgStanding(db, orgId))) return null;
  const [lodi] = await db
    .select()
    .from(agents)
    .where(and(eq(agents.orgId, orgId), eq(agents.builtin, "right_hand"), isNull(agents.archivedAt)));
  if (!lodi || !isRightHand(lodi)) return null;
  if (userId && !canTalkTo(lodi, userId, await speakerFor(db, orgId, userId))) return null;
  return lodi;
}

export interface LodiPost {
  /** How the apps word the message (`chat.body.<bodyCode>` with `bodyParams`), each reader in their language. */
  bodyCode: string;
  bodyParams?: Record<string, unknown>;
  /**
   * The stored text, for pushes and builds that do not know the code. Absent: `chat.body.<bodyCode>` in the person's
   * language.
   */
  body?: (locale: AppLocale) => string;
  /** The rest of `meta` (`actionCard`, `replyChips`). */
  meta?: Record<string, unknown>;
  /** Whether it rings: the inbox row and the push of a new message. False posts quietly. */
  push: boolean;
  /** True when it was already said: asked once more inside the transaction, so two workers post one message. */
  posted?: (tx: Executor, lodiId: string) => Promise<boolean>;
  /** Kept in the message's own transaction: what has to know which message it is. */
  saved?: (tx: Executor, messageId: string) => Promise<unknown>;
  /** What `lodiFor` just answered the caller for this person, so it is not asked twice. */
  lodi?: Agent;
}

/**
 * One message from the right hand in this person's DM with it. Returns its id, or null when nothing was posted:
 * `lodiFor` says no, or `posted` says it was.
 */
export async function postFromLodi(
  deps: { db: Database; pubsub?: PubSub },
  orgId: string,
  userId: string,
  post: LodiPost,
): Promise<string | null> {
  const { db } = deps;
  const lodi = post.lodi ?? (await lodiFor(db, orgId, userId));
  if (!lodi) return null;
  const locale = await personLocale(db, userId);
  const vars = Object.fromEntries(Object.entries(post.bodyParams ?? {}).map(([k, v]) => [k, String(v)]));
  const body = post.body?.(locale) ?? serverText(locale, `chat.body.${post.bodyCode}`, vars);
  const message = await db.transaction(async (tx) => {
    const dm = await openPersonAgentDm(tx, orgId, userId, lodi.id);
    if (await post.posted?.(tx, lodi.id)) return null;
    const m = await insertMessage(tx, {
      orgId,
      channelId: dm.id,
      author: { type: "agent", agentId: lodi.id, runId: null, hop: 1, stretchId: null },
      body,
      meta: {
        ...post.meta,
        bodyCode: post.bodyCode,
        ...(post.bodyParams ? { bodyParams: post.bodyParams } : {}),
        // Nobody asked for it, so no run says whose it is: the inbox reads it here (`notifyMessage`).
        ...(post.push ? { forUserId: userId } : {}),
      },
    });
    await post.saved?.(tx, m.id);
    if (post.push)
      await enqueue(tx, {
        orgId,
        kind: "notifications.message",
        payload: { messageId: m.id },
        dedupeKey: `notifications.message:${m.id}`,
        maxAttempts: 4,
      });
    return m;
  });
  if (message && deps.pubsub) await publishMessageCreated(deps.pubsub, messageView(message));
  return message?.id ?? null;
}

/** What each line `postFromLodi` posts is and why it went out, by `bodyCode`, as the right hand reads it back. */
const AUTO_POSTS: Record<string, string> = {
  // Mirrors `judgeCards` (IGNORED_TO_SLOW, PACES) and `set_team_week`'s `as_before`.
  lodi_slowed:
    "your daily summary slowed down a step by itself after 3 in a row went unread or with nothing done on them (daily, then every two days, then weekly); what needs them still comes that day. 'Keep it daily' (set_team_week as_before) puts it back to daily for good; set_team_week also moves or stops it",
  weekly_check_stopped:
    "you stopped their weekly check routine, since your weekly card does its job now; they may ask for it back",
  weekly_check_stoppedDaily:
    "you stopped their weekly check routine, since your daily summary does its job now; they may ask for it back",
  kpi_ask: "after their first weekly card, you asked once which numbers it should lead with (track_kpi)",
  action_approvals: "your summary of approvals waiting on them",
  rule_spread: "a rule they gave one agent may hold for every agent, so you asked whether it should",
  rule_conflict: "agents' instructions disagree, so you asked which one holds",
  // `tellSurfaceVoiceDropped`'s line. The server wrote it, so the right hand must not read it as a slip of its own.
  surfaceVoiceDropped:
    "an automatic notice that a voice note of theirs had no words that could be made out. Nothing went wrong on your side: never apologise for it or call it your mistake",
  // `confirmLink`'s line to an account whose sender was linked to another account too.
  surfaceShared: `an automatic notice that the chat app they linked was linked to another agentes.chat account too. Their own link works as before, and they end it under ${placeName("linked_accounts")} if that wasn't them. You don't know which account it is`,
  // `tellSurfaceSecretSaved`'s line, after a value typed on a secret view's page went into the Vault.
  surfaceSecretSaved:
    "an automatic notice that they typed a value on the private page you sent and it was saved in the Vault under that name. You never see it: use it by name",
  // `tellSurfaceConnected`'s line, after a connect page sent on the outside chat connected an AI, an app or a database.
  surfaceConnected:
    "an automatic notice that they connected it on the private page you sent. Go on with what needed it, and never ask for what they typed there",
  // Its line for an app, which starts on no agent.
  surfaceAppConnected:
    "an automatic notice that they connected the app on the private page you sent, and that no agent can use it yet, you included. Ask which agents should use it before going on with what needed it, and never ask for what they typed there",
  // `tellSurfaceMeeting`'s lines, one for each thing that changed in the meeting.
  surfaceMeeting: "an automatic notice of how the outside meeting they sent you to goes",
  meeting_invite:
    "a card about a calendar event you were put on: it asks whether you go to that meeting, or says you are about to. They answer with the card's buttons, and it names the meeting to them only",
  welcome_member: "your welcome when they joined",
  welcome_member_agent: "your welcome when they joined",
};

/**
 * The line the model reads under its own message the server posted with no run behind it (`postFromLodi`, and any
 * agent's line from a `bodyCode`): it is the agent's own, with what it is, so asked about it the agent explains it
 * rather than disowning it. "" for anything else.
 */
export function autoPostNote(m: { agentRunId?: string | null; meta?: Record<string, unknown> | null }): string {
  const code = m.meta?.bodyCode;
  if (m.agentRunId || typeof code !== "string") return "";
  const params = m.meta?.bodyParams as { period?: unknown } | undefined;
  const what =
    code === "team_week"
      ? params?.period === "day"
        ? "your daily summary card ('Resumo do dia'), on its schedule"
        : "your weekly card, on its schedule"
      : code.startsWith("no_reply_")
        ? "their messages in a channel went unanswered twice in a day, so you told them why and the way out"
        : AUTO_POSTS[code];
  return `[You posted the message above on your own${what ? `: ${what}` : ""}. It is yours: asked about it, explain it; never say you didn't send it.]`;
}

/**
 * How `saidOnce` stores a key. Dedupe keys are one list for every workspace and every job, so it carries the
 * workspace and a prefix no job uses.
 */
export const saidKey = (orgId: string, key: string) => `right_hand.said:${orgId}:${key}`;

/**
 * True the first time `key` is said in this workspace, false for ever after: a finished outbox row that is never
 * claimed, whose dedupe key is the memory. Its payload (`about`, read by `saidAbout`) is cleared with old jobs, the key
 * stays.
 */
export async function saidOnce(
  db: Executor,
  orgId: string,
  key: string,
  about: Record<string, unknown> = {},
): Promise<boolean> {
  const now = new Date();
  const rows = await db
    .insert(outbox)
    .values({
      orgId,
      kind: "right_hand.said",
      payload: about,
      status: "done",
      nextAttemptAt: now,
      completedAt: now,
      dedupeKey: saidKey(orgId, key),
    })
    .onConflictDoNothing()
    .returning({ id: outbox.id });
  return rows.length > 0;
}

/** What `saidOnce` kept with `key` lately, or null. */
export async function saidAbout(db: Executor, orgId: string, key: string): Promise<Record<string, unknown> | null> {
  const [row] = await db
    .select({ about: outbox.payload })
    .from(outbox)
    .where(eq(outbox.dedupeKey, saidKey(orgId, key)));
  return row?.about ?? null;
}

/** Forgets `key`, so `saidOnce` is true for it again: what it stood for didn't happen. */
export async function unsay(db: Executor, orgId: string, key: string) {
  await db.delete(outbox).where(eq(outbox.dedupeKey, saidKey(orgId, key)));
}

/** Rewrites a message's card (`meta.actionCard`) where it stands and tells who has the conversation open. */
export async function setCardOnMessage(
  deps: { db: Executor; pubsub?: PubSub },
  orgId: string,
  messageId: string,
  card: object,
): Promise<void> {
  const message = await getMessage(deps.db, orgId, messageId);
  if (!message) throw new NotFoundError("Card not found");
  const [updated] = await deps.db
    .update(messages)
    .set({ meta: { ...message.meta, actionCard: card } })
    .where(and(eq(messages.orgId, orgId), eq(messages.id, messageId)))
    .returning();
  if (updated && deps.pubsub) await publishMessageCreated(deps.pubsub, messageView(updated));
}

/** The workspace's two switches. A workspace that never saved a setting has no row, and both on. */
export async function lodiSwitches(
  db: Executor,
  orgId: string,
): Promise<{ teamWatch: boolean; welcomePeople: boolean }> {
  const [s] = await db
    .select({ teamWatch: organizationSettings.teamWatch, welcomePeople: organizationSettings.welcomePeople })
    .from(organizationSettings)
    .where(eq(organizationSettings.orgId, orgId));
  return { teamWatch: s?.teamWatch ?? true, welcomePeople: s?.welcomePeople ?? true };
}
