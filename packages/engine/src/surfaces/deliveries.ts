import type { PubSub } from "@agenteschat/adapters";
import {
  and,
  asc,
  type Database,
  desc,
  type Executor,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  ne,
  not,
  or,
  rowsOf,
  schema,
  sql,
} from "@agenteschat/db";
import { serverText } from "@agenteschat/i18n";
import type { AppLocale } from "@agenteschat/i18n/locale";
import { normalizeAppearance } from "@agenteschat/tokens/look";
import { gradientOf, type SkyPair } from "@agenteschat/ui/agent/engine";
import { workspaceSky } from "@agenteschat/ui/sky/accent";
import { waitsOnPerson } from "../app-answers";
import { approvalTitleIn } from "../approval-wording";
import { getApproval } from "../approvals";
import { type ArtifactDeps, artifactFile, cleanFileName } from "../artifacts";
import { runAuthorityById } from "../authority";
import { markChannelRead } from "../dms";
import { ConflictError, ForbiddenError, NotFoundError } from "../errors";
import { firstName } from "../format";
import { isMediaAfterReply, mediaOf } from "../media";
import { fileLink, messageLink, publicPageLink } from "../message-links";
import { inMillisecondOf, postedBySql, readMarkFor } from "../message-place";
import { fileIdsOf, mentionsAsNames, parseMentionHandles } from "../messages";
import type { AnswerNowDeps } from "../no-ai";
import { notifyMessage, quietForPeople } from "../notification-producers";
import { can, getMembership, type Membership } from "../organizations";
import { enqueue } from "../outbox";
import { personLocale, routineCreatorOf } from "../requester";
import { RIGHT_HAND } from "../right-hand";
import { lodiFor, postFromLodi } from "../right-hand-proactive";
import { billingHold } from "../standing";
import { surfaceApprovalText } from "./approval-offer";
import { surfaceOn } from "./config";
import { accountAmong, activeLinkOf, type SurfaceSpeaker, surfaceWorkspaces } from "./links";
import { SURFACE_WINDOW_MS, unreadFor } from "./nudge";
import { chartOfFile, chartPng, surfaceCharts } from "./pictures";
import type { SurfaceQuestion } from "./questions";
import { surfaceReactionOn } from "./reactions";
import type { SurfaceViewLink } from "./views";

/**
 * What the right hand posts that goes out on the outside chat surface (ADR 0187) instead of an in-app notification:
 * its answer to a message from there, and what it posts later by itself while the person's conversation is there.
 * The surface's service pulls them, sends them and says which it sent. Anything it doesn't take within
 * `SURFACE_FALLBACK_MS`, or says it couldn't send, falls back to the in-app notification. Nothing older than that
 * is listed, so a service back from an outage never sends stale replies.
 */

const {
  surfaceDeliveries,
  surfaceLinks,
  surfaceCalls,
  messages,
  agentRuns,
  agents,
  channels,
  channelMembers,
  approvals,
  verifications,
} = schema;

export const SURFACE_FALLBACK_MS = 5 * 60_000;
export const SURFACE_FALLBACK_JOB = "surface.fallback";
/** A `connect_ai` page of the surface connected an AI: the message its no-AI card kept is answered (`answerKept`). */
export const SURFACE_ANSWER_JOB = "surface.answer_kept";
/** How long a delivery's files, buttons and questions answer. */
export const SURFACE_DELIVERY_KEEP_MS = 7 * 24 * 3600_000;
/** How long core knows which messages were read on the surface (`lastTalkThere`): their rows hold ids, no words. */
export const SURFACE_TALK_KEEP_MS = 90 * 24 * 3600_000;
const SURFACE_CALL_KEEP_MS = 90 * 24 * 3600_000;

export type DeliveryDeps = { db: Database; pubsub?: PubSub; artifacts?: ArtifactDeps };
type Outcome = "sent" | "unsent" | "fallback" | "dropped";
type CardKind = "question" | "approval" | "secret" | "block" | "poll" | "choices" | "artifact";

export interface SurfaceDeliveryView {
  id: string;
  /**
   * `relay`: a reply row whose message the right hand sent a teammate when asked to reach their chat (§13).
   * `reaction`: an agent reacted to the person's own message from the surface (`messageId`).
   */
  kind: "reply" | "linked" | "nudge" | "relay" | "reaction";
  linkId: string;
  externalId: string;
  /** The workspace the delivery is from, which a reply's may no longer be the one the link answers in. */
  orgId: string;
  orgName: string;
  /** How many workspaces the account can be answered in: past one, the service heads its message with `orgName`. */
  workspaces: number;
  /**
   * How many accounts the sender is linked to, and this delivery's account among them (null with one): past one, the
   * service names the account beside the workspace, since a delivery may come from an account the sender isn't
   * talking to now.
   */
  accounts: number;
  account: SurfaceSpeaker | null;
  locale: string;
  createdAt: string;
  messageId: string | null;
  inReplyTo: string | null;
  /**
   * No answer to a message from the surface: a result that came later, a follow-up the right hand posts by itself.
   * The service treats it as a first message (its own window, the person's stop word) and quotes nothing.
   */
  unprompted: boolean;
  text: string;
  files: { id: string; name: string; contentType: string; size: number }[];
  media: { kind: "gif"; id: string; title: string } | { kind: "sticker"; mood: string } | null;
  card: { kind: CardKind; url: string } | null;
  /**
   * The card's approval, when it is one of the few the linked person may decide from the surface: the service shows
   * `title` (`surfaceApprovalText`) with its two buttons, and their tap comes back through `decideSurfaceApproval`.
   * Null for one decided in the app (`approvalOf`), whose card goes out with its link.
   */
  approval: { id: string; title: string } | null;
  choices: string[] | null;
  /**
   * The question the person may answer with a tap (`surfaceQuestionOf`); null for any other reply. A one-line reply
   * that already asks it goes with its words as the title and an empty `text`, a relay never (`askedOnce`).
   */
  question: SurfaceQuestion | null;
  /**
   * Links to pages of ours the right hand asked to send with this reply (`send_view_link`): each opens one view for
   * the linked person, with no sign-in. Minted as the delivery is listed.
   */
  views: SurfaceViewLink[];
  /**
   * The right hand's card that it kept the person's message while the workspace waits for its plan (a billing hold).
   * Its `text` says so, and carries the plan view in `views` for someone who may pay (only with `plans=true`).
   */
  planHold: boolean;
  /** A nudge's counts as listed (ADR 0234): what waits unread in the workspace, and how much of it blocks someone. */
  nudge: { unread: number; waiting: number } | null;
  /** A relay's requester, by the name the workspace knows them by. */
  relay: { from: string } | null;
  /**
   * A reaction's emoji as the agents' reaction on the person's message (`messageId`) is now, null when taken away, and
   * the service's own id that message was posted with, when core has it.
   */
  reaction?: { emoji: string | null; inboundId: string | null };
}

/**
 * Whether the run is a surface turn: the latest person message it read (its trigger, or one steered into it while it
 * worked) came through the bridge from the surface replies are read on (`surfaceOn`). That message, its author and its
 * link; null otherwise, a message from a surface whose replies stay in the app (ADR 0322) included: the person last
 * wrote there, so the answer is the app's.
 */
export async function surfaceOfRun(
  db: Executor,
  orgId: string,
  runId: string,
): Promise<{ userId: string; messageId: string; linkId: string } | null> {
  const turn = await viaOfRun(db, orgId, runId);
  if (!turn || turn.surface !== surfaceOn()?.id) return null;
  return { userId: turn.userId, messageId: turn.messageId, linkId: turn.linkId };
}

/**
 * The latest person message the run read (its trigger, or one steered into it while it worked) when it came through
 * any surface's bridge: that message, its author, its link and its surface; null otherwise.
 */
export async function viaOfRun(
  db: Executor,
  orgId: string,
  runId: string,
): Promise<{ userId: string; messageId: string; linkId: string; surface: string } | null> {
  const [run] = await db
    .select({ channelId: agentRuns.channelId, createdAt: agentRuns.createdAt, triggerId: agentRuns.triggerMessageId })
    .from(agentRuns)
    .where(and(eq(agentRuns.orgId, orgId), eq(agentRuns.id, runId)));
  if (!run) return null;
  const read = { id: messages.id, createdAt: messages.createdAt, userId: messages.authorUserId, meta: messages.meta };
  const personal = and(eq(messages.orgId, orgId), eq(messages.authorType, "person"), isNull(messages.deletedAt));
  const [trigger] = await db
    .select(read)
    .from(messages)
    .where(and(personal, eq(messages.id, run.triggerId)));
  // Bounded by the run's start, so the partitioned table reads only the months it may be in (ADR 0009).
  const [steered] = await db
    .select(read)
    .from(messages)
    .where(
      and(
        personal,
        eq(messages.channelId, run.channelId),
        gte(messages.createdAt, run.createdAt),
        sql`${messages.meta} -> 'steeredRunIds' ? ${runId}`,
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(1);
  const latest = [trigger, steered]
    .filter((m) => m !== undefined)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  const via = latest?.meta.via as { kind?: unknown; linkId?: unknown; surface?: unknown } | undefined;
  if (!latest?.userId || via?.kind !== "surface" || typeof via.linkId !== "string") return null;
  // A mark written without its surface is the chat surface's, the only one a server had before ADR 0322.
  const surface = typeof via.surface === "string" ? via.surface : surfaceOn()?.id;
  if (!surface) return null;
  return { userId: latest.userId, messageId: latest.id, linkId: via.linkId, surface };
}

/**
 * Whether the DM was on the surface when `posted` (a message in it) was posted: the latest message a person had
 * written in it by then came through the bridge of the surface replies are read on (`surfaceOn`), within
 * `SURFACE_WINDOW_MS` before. One from a surface whose replies stay in the app (ADR 0322) puts the DM in the app. That person and the link they
 * wrote on; null otherwise. Told from `posted` and never from the clock, so a job that runs late decides as one that
 * ran at once: what the person wrote after `posted` moves nothing. Only a person's own DM with the right hand ever
 * holds such a message (`postFromSurface`), so another DM or a channel is never on the surface.
 */
export async function surfaceConversation(
  db: Executor,
  orgId: string,
  posted: { id: string; channelId: string; createdAt: Date },
): Promise<{ userId: string; linkId: string } | null> {
  const [latest] = await db
    .select({ userId: messages.authorUserId, meta: messages.meta })
    .from(messages)
    .where(
      and(
        eq(messages.orgId, orgId),
        eq(messages.channelId, posted.channelId),
        eq(messages.authorType, "person"),
        isNull(messages.deletedAt),
        // The window also bounds the read to the months the partitioned table may hold it in (ADR 0009).
        gt(messages.createdAt, new Date(posted.createdAt.getTime() - SURFACE_WINDOW_MS)),
        postedBySql(messages, posted),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(1);
  const via = latest?.meta.via as { kind?: unknown; linkId?: unknown; surface?: unknown } | undefined;
  if (!latest?.userId || via?.kind !== "surface" || typeof via.linkId !== "string") return null;
  if ((typeof via.surface === "string" ? via.surface : surfaceOn()?.id) !== surfaceOn()?.id) return null;
  return { userId: latest.userId, linkId: via.linkId };
}

/** `surfaceConversation` as of now: every message posted so far counts (the newest id there can be stands for it). */
export const surfaceConversationNow = (db: Executor, orgId: string, channelId: string) =>
  surfaceConversation(db, orgId, { id: "ffffffff-ffff-ffff-ffff-ffffffffffff", channelId, createdAt: new Date() });

/**
 * The linked person who reads what a run posts on the surface: the one whose surface message it answers, or, for what
 * it posts later by itself, the one whose conversation here is on the surface now, unless another member started the
 * run. Null for any other run.
 */
export async function surfaceReaderOfRun(
  db: Executor,
  orgId: string,
  runId: string,
  channelId: string,
): Promise<{ userId: string; linkId: string } | null> {
  const turn = await surfaceOfRun(db, orgId, runId);
  if (turn) return turn;
  const place = await surfaceConversationNow(db, orgId, channelId);
  // As `queueSurfaceDelivery` keeps it: what a run another member started posts here stays in the app.
  if (!place || (await startedByAnother(db, orgId, runId, place.userId))) return null;
  return place;
}

/** Whether a person other than `userId` started the run, or created the routine it runs for. */
export async function startedByAnother(db: Executor, orgId: string, runId: string, userId: string): Promise<boolean> {
  const authority = await runAuthorityById(db, orgId, runId);
  const starter = authority.personId ?? routineCreatorOf(authority);
  return Boolean(starter && starter !== userId);
}

/**
 * Called by the message's `notifications.message` job: what a run of the right hand posts in the linked person's DM
 * with it becomes a delivery (and its fallback job) instead of an in-app notification, when it answers a surface turn
 * or, unprompted, when the DM was on the surface as it was posted (`surfaceConversation`). False, with nothing
 * written, for anything else. The link may answer in another workspace by now: the message still goes out, under its
 * own workspace's name, while the person is a member of it and the link is the one their message came on. True with
 * nothing written for a card marked `doneOnSurface`: it neither goes out nor notifies.
 */
export async function queueSurfaceDelivery(db: Database, orgId: string, messageId: string): Promise<boolean> {
  if (!surfaceOn()) return false;
  const [message] = await db
    .select({
      id: messages.id,
      createdAt: messages.createdAt,
      channelId: messages.channelId,
      runId: messages.agentRunId,
      meta: messages.meta,
      builtin: agents.builtin,
      channelKind: channels.kind,
    })
    .from(messages)
    .innerJoin(agents, eq(agents.id, messages.authorAgentId))
    .innerJoin(channels, eq(channels.id, messages.channelId))
    .where(
      and(
        eq(messages.orgId, orgId),
        eq(messages.id, messageId),
        eq(messages.authorType, "agent"),
        isNull(messages.deletedAt),
      ),
    );
  if (!message?.runId || message.builtin !== RIGHT_HAND || message.channelKind !== "dm") return false;
  if (quietForPeople(message.meta) || isMediaAfterReply(message.meta)) return false;
  // A card a surface turn posted only as the record of what it made at once: its reply says it, and the app's
  // notification would say it again.
  if (message.meta.doneOnSurface === true) return true;
  // A message asked for the outside chat goes there only as its relay, whose row `queueSurfaceRelay` wrote: the app
  // hears of it only if it isn't sent. One refused has no row and stays in the app, wherever the DM's talk was.
  if (message.meta.surfaceRelay) {
    const [row] = await db
      .select({ id: surfaceDeliveries.id })
      .from(surfaceDeliveries)
      .where(and(eq(surfaceDeliveries.kind, "reply"), eq(surfaceDeliveries.messageId, message.id)));
    return Boolean(row);
  }
  const turn = await surfaceOfRun(db, orgId, message.runId);
  // Unprompted, a card stays in the app: a request that waits on the person keeps its own notice there, and an
  // action card or a no-AI line would arrive as words whose buttons the surface can't show.
  const card = waitsOnPerson(message.meta) || Boolean(message.meta.actionCard || message.meta.noAi);
  const place = turn ?? (card ? null : await surfaceConversation(db, orgId, message));
  if (!place) return false;
  // Unprompted, never what a run another member started posts: their request reaches this chat only as a relay, with
  // its rules and limits (`queueSurfaceRelay`). A run of this person's own, or one nobody is behind, goes as before.
  if (!turn && (await startedByAnother(db, orgId, message.runId, place.userId))) return false;
  const [member] = await db
    .select({ id: channelMembers.id })
    .from(channelMembers)
    .where(
      and(
        eq(channelMembers.orgId, orgId),
        eq(channelMembers.channelId, message.channelId),
        eq(channelMembers.userId, place.userId),
      ),
    );
  if (!member) return false;
  const link = await activeLinkOf(db, place.userId);
  // Only the link the person wrote on: a sender linked since then never asked this, so the reply stays in the app.
  if (!link || link.id !== place.linkId || !(await getMembership(db, place.userId, orgId))) return false;
  await db.transaction((tx) =>
    insertReply(tx, { orgId, linkId: link.id, message, inReplyTo: turn?.messageId ?? null }),
  );
  return true;
}

/**
 * A reply's delivery and its fallback job. Nothing when the message already has one (a retried job). `inReplyTo` is
 * null for what answers no message: an unprompted one, which a run posted, or the line about a dropped voice note,
 * which none did. `listSurfaceDeliveries` tells the two apart by that.
 */
export async function insertReply(
  tx: Executor,
  input: { orgId: string; linkId: string; message: { id: string; createdAt: Date }; inReplyTo: string | null },
): Promise<string | null> {
  const [row] = await tx
    .insert(surfaceDeliveries)
    .values({
      orgId: input.orgId,
      linkId: input.linkId,
      kind: "reply",
      messageId: input.message.id,
      messageCreatedAt: input.message.createdAt,
      inReplyTo: input.inReplyTo,
    })
    .onConflictDoNothing({
      target: surfaceDeliveries.messageId,
      where: sql`${surfaceDeliveries.kind} = 'reply'`,
    })
    .returning({ id: surfaceDeliveries.id });
  if (!row) return null;
  await enqueue(tx, {
    orgId: input.orgId,
    kind: SURFACE_FALLBACK_JOB,
    payload: { deliveryId: row.id },
    runAt: new Date(Date.now() + SURFACE_FALLBACK_MS),
    dedupeKey: `surface.fallback:${row.id}`,
  });
  return row.id;
}

/**
 * A voice note from the surface that its job dropped (no words, or refused): no message and no run follow, so the
 * right hand says so in the person's language and the line goes back out on the surface.
 */
export async function tellSurfaceVoiceDropped(
  deps: { db: Database; pubsub?: PubSub },
  clip: { orgId: string; userId: string; via: Record<string, unknown> },
): Promise<void> {
  const surface = surfaceOn();
  if (!surface || clip.via.kind !== "surface") return;
  const link = await activeLinkOf(deps.db, clip.userId);
  if (!link || link.id !== clip.via.linkId) return;
  await tellOnSurface(deps, clip.orgId, link, { bodyCode: "surfaceVoiceDropped", push: false });
}

/**
 * A value typed on a secret view's page went into the Vault: the right hand says so where the person is, by the
 * item's name alone. Nothing when the link the page came from ended meanwhile.
 */
export const tellSurfaceSecretSaved = (
  deps: { db: Database; pubsub?: PubSub },
  orgId: string,
  link: { id: string; userId: string },
  title: string,
) => tellOnActiveLink(deps, orgId, link, "surfaceSecretSaved", { title });

/**
 * A connect page of the surface (ADR 0187 §12) connected `name`: the right hand says so where the person reads it.
 * `nobody`: an app, which no agent can use until a person gives it to one.
 */
export const tellSurfaceConnected = (
  deps: { db: Database; pubsub?: PubSub },
  orgId: string,
  link: { id: string; userId: string },
  name: string,
  nobody: boolean,
) => tellOnActiveLink(deps, orgId, link, nobody ? "surfaceAppConnected" : "surfaceConnected", { name });

/**
 * What changed in an outside meeting, for who sent Lodi there from the surface: it shows no card, so the right hand says
 * it there. Nothing while their conversation is in the app.
 */
export async function tellSurfaceMeeting(
  deps: { db: Database; pubsub?: PubSub },
  at: { orgId: string; channelId: string; userId: string },
  line: (locale: AppLocale) => string,
): Promise<void> {
  const on = surfaceOn() ? await surfaceConversationNow(deps.db, at.orgId, at.channelId) : null;
  if (on?.userId !== at.userId) return;
  const said = line(await personLocale(deps.db, on.userId));
  await tellOnActiveLink(deps, at.orgId, { id: on.linkId, userId: on.userId }, "surfaceMeeting", { line: said });
}

/** A line of the right hand on the surface, while the link it is for is still active. */
async function tellOnActiveLink(
  deps: { db: Database; pubsub?: PubSub },
  orgId: string,
  link: { id: string; userId: string },
  bodyCode: string,
  bodyParams: Record<string, string>,
): Promise<void> {
  const [active] = await deps.db
    .select({ id: surfaceLinks.id })
    .from(surfaceLinks)
    .where(and(eq(surfaceLinks.id, link.id), eq(surfaceLinks.userId, link.userId), eq(surfaceLinks.status, "active")));
  if (!active || !surfaceOn()) return;
  await tellOnSurface(deps, orgId, link, { bodyCode, bodyParams, push: false });
}

/** A line of the right hand on the surface that answers no message (`insertReply` with no `inReplyTo`). */
async function tellOnSurface(
  deps: { db: Database; pubsub?: PubSub },
  orgId: string,
  link: { id: string; userId: string },
  post: Parameters<typeof postFromLodi>[3],
) {
  const id = await postFromLodi(deps, orgId, link.userId, post);
  if (!id) return;
  const [message] = await deps.db
    .select({ id: messages.id, createdAt: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.orgId, orgId), eq(messages.id, id)));
  if (message) await insertReply(deps.db, { orgId, linkId: link.id, message, inReplyTo: null });
}

/**
 * Job `surface.plan_started` (`SURFACE_PLAN_JOB`): a billing hold lifted. Each person linked on the surface to this
 * workspace hears that its first plan started (`first`), and the message they kept there is answered: their newest
 * `plan_hold` card restarts its runs (`answerNow`), whose reply goes out quoting it. With still no AI to answer, the
 * line says to connect one instead. A later lift (a plan paid again) only answers.
 */
export async function surfacePlanStarted(
  deps: AnswerNowDeps & {
    db: Database;
    pubsub?: PubSub;
    log?: { warn(message: string, data?: Record<string, unknown>): void };
  },
  orgId: string,
  first: boolean,
): Promise<void> {
  const surface = surfaceOn();
  if (!surface) return;
  const { db } = deps;
  const links = await db
    .select({ id: surfaceLinks.id, userId: surfaceLinks.userId })
    .from(surfaceLinks)
    .where(and(eq(surfaceLinks.orgId, orgId), eq(surfaceLinks.surface, surface.id), eq(surfaceLinks.status, "active")));
  const since = new Date(Date.now() - SURFACE_DELIVERY_KEEP_MS);
  for (const link of links) {
    const membership = await getMembership(db, link.userId, orgId);
    if (!membership) continue;
    const org = { org: membership.orgName };
    if (first) {
      await tellOnSurface(deps, orgId, link, {
        bodyCode: "surfacePlanStarted",
        bodyParams: org,
        push: false,
        posted: async (tx, lodiId) => {
          const [said] = await tx
            .select({ id: messages.id })
            .from(messages)
            .where(
              and(
                eq(messages.orgId, orgId),
                eq(messages.authorAgentId, lodiId),
                gt(messages.createdAt, since),
                sql`${messages.meta}->>'bodyCode' = 'surfacePlanStarted'`,
                sql`${messages.channelId} in (select ${channelMembers.channelId} from ${channelMembers} where ${channelMembers.orgId} = ${orgId} and ${channelMembers.userId} = ${link.userId})`,
              ),
            )
            .limit(1);
          return Boolean(said);
        },
      });
    }
    const [card] = await db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.orgId, orgId),
          eq(messages.authorType, "agent"),
          isNull(messages.deletedAt),
          gt(messages.createdAt, since),
          sql`${messages.meta}->'noAi'->>'reason' = 'plan_hold'`,
          sql`${messages.meta}->'noAi'->>'forUserId' = ${link.userId}`,
        ),
      )
      .orderBy(desc(messages.createdAt))
      .limit(1);
    if (card) await answerKept(deps, orgId, link, membership.orgName, card.id);
  }
}

/**
 * The message a no-AI card kept is answered now (`answerNow`), its reply going out on the surface. With still no AI,
 * the line says to connect one, with a page for it where the surface shows one (`connectAiViewLinks`).
 */
async function answerKept(
  deps: AnswerNowDeps & { log?: { warn(message: string, data?: Record<string, unknown>): void } },
  orgId: string,
  link: { id: string; userId: string },
  orgName: string,
  cardId: string,
): Promise<void> {
  const { answerNow } = await import("../no-ai");
  try {
    await answerNow(deps, link.userId, orgId, cardId);
  } catch (error) {
    if (error instanceof ConflictError && error.code === "ai.still_missing") {
      await tellOnSurface(deps, orgId, link, {
        bodyCode: "surfacePlanNoAi",
        bodyParams: { org: orgName, url: publicPageLink(`/org/${orgId}`) },
        meta: { keptCardId: cardId },
        push: false,
      });
      return;
    }
    deps.log?.warn("surface: the kept message was not answered", {
      orgId,
      linkId: link.id,
      error: error instanceof Error ? error.message : String(error),
    });
    // Whatever stopped it (the agent no longer answers them, the card is gone), the person hears a way on.
    await tellOnSurface(deps, orgId, link, { bodyCode: "surfaceAnswerAgain", push: false });
  }
}

/** Job `SURFACE_ANSWER_JOB`: while the link and the membership stand, the card's kept message is answered. */
export async function surfaceAnswerKept(
  deps: AnswerNowDeps & { log?: { warn(message: string, data?: Record<string, unknown>): void } },
  orgId: string,
  input: { linkId: string; userId: string; cardId: string },
): Promise<void> {
  const surface = surfaceOn();
  if (!surface) return;
  const [link] = await deps.db
    .select({ id: surfaceLinks.id, userId: surfaceLinks.userId })
    .from(surfaceLinks)
    .where(
      and(
        eq(surfaceLinks.id, input.linkId),
        eq(surfaceLinks.userId, input.userId),
        eq(surfaceLinks.surface, surface.id),
        eq(surfaceLinks.status, "active"),
      ),
    );
  const membership = link ? await getMembership(deps.db, link.userId, orgId) : null;
  if (link && membership) await answerKept(deps, orgId, link, membership.orgName, input.cardId);
}

type Closed = Pick<
  typeof surfaceDeliveries.$inferSelect,
  "id" | "orgId" | "linkId" | "kind" | "messageId" | "messageCreatedAt"
>;

/** Closes open rows once: the service and the fallback job may race, and only the first wins. */
async function close(db: Executor, ids: string[], outcome: Outcome): Promise<Closed[]> {
  if (ids.length === 0) return [];
  return db
    .update(surfaceDeliveries)
    .set({ takenAt: new Date(), outcome })
    .where(and(inArray(surfaceDeliveries.id, ids), isNull(surfaceDeliveries.takenAt)))
    .returning({
      id: surfaceDeliveries.id,
      orgId: surfaceDeliveries.orgId,
      linkId: surfaceDeliveries.linkId,
      kind: surfaceDeliveries.kind,
      messageId: surfaceDeliveries.messageId,
      messageCreatedAt: surfaceDeliveries.messageCreatedAt,
    });
}

/** The person hears of the reply in the app, as if there were no surface. A `linked` row has nothing to tell. */
async function notifyInApp(deps: DeliveryDeps, rows: Closed[]) {
  for (const row of rows) {
    if (row.kind === "reply" && row.messageId) {
      await notifyMessage({ db: deps.db, pubsub: deps.pubsub }, row.orgId, row.messageId);
    }
  }
}

/**
 * The surface showed the reply: the DM reads as read up to it, never moving the mark back. A relay stays unread: its
 * `sent` may be only the notice that it waits, and it has no other mark in the app.
 */
async function markSent(deps: DeliveryDeps, rows: Closed[]) {
  for (const row of rows) {
    if (row.kind !== "reply" || !row.messageId || !row.messageCreatedAt || !row.linkId) continue;
    const [place] = await deps.db
      .select({
        channelId: messages.channelId,
        userId: surfaceLinks.userId,
        readAt: schema.channelReads.lastReadAt,
        meta: messages.meta,
      })
      .from(messages)
      .innerJoin(surfaceLinks, eq(surfaceLinks.id, row.linkId))
      .leftJoin(
        schema.channelReads,
        and(eq(schema.channelReads.channelId, messages.channelId), eq(schema.channelReads.userId, surfaceLinks.userId)),
      )
      .where(
        and(
          eq(messages.orgId, row.orgId),
          eq(messages.id, row.messageId),
          inMillisecondOf(messages.createdAt, row.messageCreatedAt),
        ),
      );
    const mark = readMarkFor({ id: row.messageId, createdAt: row.messageCreatedAt });
    if (!place || place.meta.surfaceRelay || (place.readAt && place.readAt >= mark)) continue;
    try {
      await markChannelRead(deps.db, place.userId, row.orgId, place.channelId, mark, deps.pubsub);
    } catch (error) {
      // No longer in the DM: there is no mark to move.
      if (!(error instanceof NotFoundError)) throw error;
    }
  }
}

const openSince = () => new Date(Date.now() - SURFACE_FALLBACK_MS);

/**
 * SQL: the delivery is an unprompted reply, one that answers no message and whose message a run posted
 * (`insertReply`). The message is read in its own millisecond, so the partitioned table opens one month (ADR 0009).
 */
const unpromptedRow = sql`(${surfaceDeliveries.kind} = 'reply' and ${surfaceDeliveries.inReplyTo} is null and exists (
  select 1 from ${messages}
  where ${messages.orgId} = ${surfaceDeliveries.orgId}
    and ${messages.id} = ${surfaceDeliveries.messageId}
    and ${messages.createdAt} >= ${surfaceDeliveries.messageCreatedAt}
    and ${messages.createdAt} < ${surfaceDeliveries.messageCreatedAt} + interval '1 millisecond'
    and ${messages.agentRunId} is not null))`;

/**
 * What the service should send now, oldest first: open rows younger than `SURFACE_FALLBACK_MS`. Each is checked
 * again: a link that ended falls back to the app; a person no longer in the row's workspace, or a right hand that
 * may no longer talk to them there, drops it. A reply goes out whichever workspace the link answers in now, named by
 * its own; a `linked` notice or a nudge speaks for the link's workspace, so one from the workspace it left is closed.
 */
export async function listSurfaceDeliveries(
  deps: DeliveryDeps,
  limit: number,
  /**
   * Nudges go only to a service that asks for them: an older one can't read their kind. Unprompted replies too: one
   * that doesn't ask can't tell them from answers, and would send them to someone who told it to stop.
   */
  options: {
    nudges?: boolean;
    unprompted?: boolean;
    reactions?: boolean;
    plans?: boolean;
    secrets?: boolean;
    /** The service shows the `connect_ai`, `connect` and `approval` views (`PAGE_VIEW_KINDS`). */
    pages?: boolean;
  } = {},
): Promise<SurfaceDeliveryView[]> {
  const { db } = deps;
  const surface = surfaceOn();
  if (!surface) return [];
  const rows = await db
    .select({ row: surfaceDeliveries, link: surfaceLinks })
    .from(surfaceDeliveries)
    .leftJoin(surfaceLinks, eq(surfaceLinks.id, surfaceDeliveries.linkId))
    .where(
      and(
        isNull(surfaceDeliveries.takenAt),
        // Only this surface's: a row whose link ended falls back to the app here.
        or(isNull(surfaceLinks.id), eq(surfaceLinks.surface, surface.id)),
        gt(surfaceDeliveries.createdAt, openSince()),
        options.nudges ? undefined : ne(surfaceDeliveries.kind, "nudge"),
        // Reactions too: an older service would read one as a reply and send the person's own words back.
        options.reactions ? undefined : ne(surfaceDeliveries.kind, "reaction"),
        // Left out before the limit counts: however many wait, they never keep the answers behind them unlisted.
        options.unprompted ? undefined : not(unpromptedRow),
      ),
    )
    .orderBy(asc(surfaceDeliveries.createdAt))
    .limit(limit);
  const out: SurfaceDeliveryView[] = [];
  const counts = new Map<string, number>();
  const workspacesOf = async (userId: string) => {
    const known = counts.get(userId) ?? (await surfaceWorkspaces(db, userId)).length;
    counts.set(userId, known);
    return known;
  };
  for (const { row, link } of rows) {
    if (link?.status !== "active" || (row.kind !== "reply" && link.orgId !== row.orgId)) {
      await notifyInApp(deps, await close(db, [row.id], "fallback"));
      continue;
    }
    const membership = await getMembership(db, link.userId, row.orgId);
    const message = row.messageId ? await messageOf(db, row.orgId, row.messageId, row.messageCreatedAt) : null;
    const gone = row.kind === "reply" && (!message || message.deletedAt);
    // A "choose a plan" card listed after the hold lifted says what is no longer so: the message it kept is answered
    // by `surfacePlanStarted` instead.
    const stale = message !== null && isPlanHoldCard(message) && (await billingHold(db, row.orgId)) === null;
    if (!membership || gone || stale || !(await lodiFor(db, row.orgId, link.userId))) {
      await close(db, [row.id], "dropped");
      continue;
    }
    // An answer by a run always names the message it answers (`queueSurfaceDelivery`).
    const unprompted = row.kind === "reply" && row.inReplyTo === null && Boolean(message?.agentRunId);
    // Left open: its fallback job hands it to the app, as one that was never taken.
    if (unprompted && !options.unprompted) continue;
    const base = {
      id: row.id,
      kind: row.kind,
      linkId: link.id,
      externalId: link.externalId,
      orgId: row.orgId,
      orgName: membership.orgName,
      workspaces: await workspacesOf(link.userId),
      ...(await accountAmong(db, link)),
      locale: await personLocale(db, link.userId),
      createdAt: row.createdAt.toISOString(),
      inReplyTo: row.inReplyTo,
      unprompted,
    };
    if (row.kind === "nudge") {
      const waits = await unreadFor(db, row.orgId, link.userId, new Date());
      if (waits.unread === 0) {
        await close(db, [row.id], "dropped");
        continue;
      }
      // What blocks someone goes with the nudge as its page, so it is answered where it is read.
      const pages = { secrets: options.secrets === true, pages: options.pages === true };
      const { waitingViewLinks } = await import("./views");
      const views = waits.waiting > 0 ? await waitingViewLinks(db, row.orgId, link, base.locale, pages) : [];
      out.push({ ...base, ...NO_CONTENT, views, nudge: waits });
      continue;
    }
    if (row.kind === "reaction") {
      if (!message || message.deletedAt) {
        await close(db, [row.id], "dropped");
        continue;
      }
      const emoji = await surfaceReactionOn(db, row.orgId, message.id);
      const inboundId = (message.meta.via as { inboundId?: unknown } | undefined)?.inboundId;
      out.push({
        ...base,
        ...NO_CONTENT,
        messageId: message.id,
        reaction: { emoji, inboundId: typeof inboundId === "string" ? inboundId : null },
      });
      continue;
    }
    const relay = unprompted && message ? relayOf(message.meta.surfaceRelay) : null;
    out.push(
      message
        ? {
            ...base,
            ...(await contentOf(deps, row.orgId, message, link, base.locale, {
              membership,
              plans: options.plans === true,
              secrets: options.secrets === true,
              pages: options.pages === true,
              relay: relay !== null,
            })),
            ...(relay ? { kind: "relay" as const, relay } : {}),
          }
        : { ...base, ...NO_CONTENT },
    );
  }
  return out;
}

const NO_CONTENT = {
  messageId: null,
  text: "",
  files: [],
  media: null,
  card: null,
  approval: null,
  choices: null,
  question: null,
  views: [],
  planHold: false,
  nudge: null,
  relay: null,
};

/** Who asked for a relay (`meta.surfaceRelay`), by the name its message's line carries; null for any other message. */
const relayOf = (mark: unknown): { from: string } | null => {
  const name = (mark as { name?: unknown } | undefined)?.name;
  return typeof name === "string" ? { from: name } : null;
};

async function messageOf(db: Executor, orgId: string, id: string, createdAt: Date | null) {
  const [m] = await db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.orgId, orgId),
        eq(messages.id, id),
        createdAt ? inMillisecondOf(messages.createdAt, createdAt) : undefined,
      ),
    );
  return m ?? null;
}

type StoredMessage = NonNullable<Awaited<ReturnType<typeof messageOf>>>;

const isPlanHoldCard = (m: StoredMessage) => (m.meta.noAi as { reason?: unknown } | undefined)?.reason === "plan_hold";

/** The no-AI cards the person ends by connecting an AI, and each one's line in the apps' words (`chat.body.*`). */
const SURFACE_NO_AI_KEYS = {
  no_key: "no_ai",
  not_signed_in: "no_ai_signed_out",
  plan_not_shared: "no_ai_plan_not_shared",
  plans_not_yours: "no_ai_plans_not_yours",
} as const;
type SurfaceNoAiReason = keyof typeof SURFACE_NO_AI_KEYS;

/**
 * A no-AI card (`meta.noAi`) whose way out is connecting an AI: no AI at all, its account signed out (never the
 * computer's own sign-in of a CLI, which no page of ours makes), or a plan that serves only someone else (the page
 * signs in the person's own). Its reason, else null.
 */
export function surfaceNoAiReason(noAi: unknown): SurfaceNoAiReason | null {
  const card = noAi as { reason?: unknown; own?: unknown } | undefined;
  const reason = card?.reason;
  if (typeof reason !== "string" || !Object.hasOwn(SURFACE_NO_AI_KEYS, reason)) return null;
  return reason === "not_signed_in" && card?.own ? null : (reason as SurfaceNoAiReason);
}

/**
 * The card a `connect_ai` page answers once it connects, the agent its plan thinks for, and the way the card's
 * message asked for (`ConnectIntent`): a no-AI card itself, or the one the right hand's "connect an AI" line after a
 * plan kept (`answerKept`). Null for anything else.
 */
function keptForAi(m: StoredMessage): { id: string; agentId: string; intent?: unknown; provider?: unknown } | null {
  if (!m.authorAgentId) return null;
  if (m.meta.bodyCode === "surfacePlanNoAi")
    return typeof m.meta.keptCardId === "string" ? { id: m.meta.keptCardId, agentId: m.authorAgentId } : null;
  const card = m.meta.noAi as { intent?: unknown; provider?: unknown } | undefined;
  return surfaceNoAiReason(card) ? { id: m.id, agentId: m.authorAgentId, ...card } : null;
}

/** A no-AI card's line in the reader's language, as the apps say it; null when its words need what it lacks. */
function surfaceNoAiText(locale: AppLocale, noAi: unknown): string | null {
  const reason = surfaceNoAiReason(noAi);
  if (!reason) return null;
  const { owner, plan } = noAi as { owner?: unknown; plan?: unknown };
  if (reason === "plan_not_shared")
    return typeof owner === "string"
      ? serverText(locale, "chat.body.no_ai_plan_not_shared", { owner: firstName(owner) })
      : null;
  if (reason !== "plans_not_yours") return serverText(locale, `chat.body.${SURFACE_NO_AI_KEYS[reason]}`);
  return typeof owner === "string"
    ? serverText(locale, "chat.body.no_ai_plans_not_yours", {
        owner: firstName(owner),
        plan: typeof plan === "string" ? plan : "Claude",
      })
    : null;
}

/** The tones the apps draw an agent's charts in: its own color, or the workspace's for one with none. */
async function chartTone(db: Executor, orgId: string, agentId: string | null): Promise<SkyPair> {
  const [agent] = agentId
    ? await db
        .select({ appearance: agents.appearance })
        .from(agents)
        .where(and(eq(agents.orgId, orgId), eq(agents.id, agentId)))
    : [];
  const color = normalizeAppearance(agent?.appearance).color;
  if (color && color !== "sky") return gradientOf(color);
  const [org] = await db
    .select({ accent: schema.organizations.accent })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, orgId));
  return workspaceSky(org?.accent);
}

/** A chart's picture as a file: named by the chart's title. */
const pictureFile = (id: string, title: string, png: Uint8Array) => ({
  id,
  name: cleanFileName(`${title.replace(/\s*[\\/]\s*/g, " ")}.png`),
  contentType: "image/png",
  size: png.byteLength,
  body: png,
});

/**
 * A reply's charts as the surface gets them (`surfaceCharts`): pictures, each one more file of the delivery, and the
 * reply's text with the charts that aren't pictures written out.
 */
async function chartsOf(db: Executor, orgId: string, m: StoredMessage, locale: string) {
  if (!m.body.includes("```chart")) return { text: m.body, files: [] };
  const charts = await surfaceCharts(m, locale, await chartTone(db, orgId, m.authorAgentId));
  return { text: charts.text, files: charts.pictures.map((p) => pictureFile(p.id, p.title, p.png)) };
}

/**
 * An approval card as the person reads it on the surface. The stored body is the server's line in English around the
 * tool's own title, which the apps never show: they word the card themselves. Here the same words are written in the
 * person's language (`approvalTitleIn`). Null when the request can't be read as the person: the stored body stands.
 *
 * `offer`: what the surface shows above its two buttons (ADR 0226). Only for a request it has a text for
 * (`surfaceApprovalText`), theirs to decide now, with no other request waiting on `messageId`, its card (a run waits
 * for every request of a card, so one answered there would leave the others unseen). Null otherwise: the card goes
 * out with its link, and the app shows the rest.
 */
async function approvalOf(
  db: Database,
  orgId: string,
  userId: string,
  card: { approvalId: string; messageId: string },
  locale: AppLocale,
) {
  // Whatever keeps it from being read (gone, not theirs to see, a failed read) leaves the stored body: one request
  // never holds up everyone's replies.
  const approval = await getApproval(db, userId, orgId, card.approvalId).catch(() => null);
  if (!approval) return null;
  const text = serverText(locale, "chat.body.approval_request", { title: approvalTitleIn(locale, approval) });
  // Of a pending request alone.
  if (!approval.canDecide) return { text, offer: null };
  const shown = await surfaceApprovalText(db, userId, locale, approval.id);
  if (!shown) return { text, offer: null };
  const [another] = await db
    .select({ id: approvals.id })
    .from(approvals)
    .where(
      and(
        eq(approvals.orgId, orgId),
        eq(approvals.messageId, card.messageId),
        eq(approvals.status, "pending"),
        ne(approvals.id, approval.id),
      ),
    )
    .limit(1);
  return { text, offer: another ? null : { id: approval.id, title: shown.text, hash: shown.hash } };
}

/**
 * Keeps on the card what its buttons were first listed with (`meta.surfaceOffer`), and says whether `hash` is that. The
 * first one stands: the service may be sending it while the card is listed again, so a text that changed since (a Vault
 * item renamed) has no buttons and is decided in the app.
 */
async function firstOffer(db: Database, card: StoredMessage, hash: string): Promise<boolean> {
  if (card.meta.surfaceOffer !== undefined) return card.meta.surfaceOffer === hash;
  const kept = sql`coalesce(${messages.meta} -> 'surfaceOffer', to_jsonb(${hash}::text))`;
  const [row] = await db
    .update(messages)
    .set({ meta: sql`jsonb_set(${messages.meta}, '{surfaceOffer}', ${kept})` })
    .where(
      and(
        eq(messages.orgId, card.orgId),
        eq(messages.id, card.id),
        inMillisecondOf(messages.createdAt, card.createdAt),
      ),
    )
    .returning({ meta: messages.meta });
  return row?.meta.surfaceOffer === hash;
}

/**
 * Whether `approval` went to this link with buttons and would again, saying the same: its card was listed with them
 * (`firstOffer`) in a delivery there that was sent or may be on its way, and the offer made anew is that one. A settled
 * one is offered no more: that it was is enough.
 */
export async function offeredOnSurface(
  db: Database,
  link: { id: string; userId: string },
  approval: Pick<typeof approvals.$inferSelect, "id" | "orgId" | "messageId" | "status">,
): Promise<boolean> {
  if (!approval.messageId) return false;
  const [row] = await db
    .select({ at: surfaceDeliveries.messageCreatedAt })
    .from(surfaceDeliveries)
    .where(
      and(
        eq(surfaceDeliveries.orgId, approval.orgId),
        eq(surfaceDeliveries.linkId, link.id),
        eq(surfaceDeliveries.kind, "reply"),
        eq(surfaceDeliveries.messageId, approval.messageId),
        gt(surfaceDeliveries.createdAt, new Date(Date.now() - SURFACE_DELIVERY_KEEP_MS)),
        or(isNull(surfaceDeliveries.outcome), eq(surfaceDeliveries.outcome, "sent")),
      ),
    );
  const card = row ? await messageOf(db, approval.orgId, approval.messageId, row.at) : null;
  // A request that joined another's card is never the one its delivery offers.
  if (!card || card.deletedAt || card.meta.approvalId !== approval.id) return false;
  if (card.meta.surfaceOffer === undefined) return false;
  if (approval.status !== "pending") return true;
  const locale = await personLocale(db, link.userId);
  const shown = await approvalOf(
    db,
    approval.orgId,
    link.userId,
    { approvalId: approval.id, messageId: card.id },
    locale,
  );
  return shown?.offer?.hash === card.meta.surfaceOffer;
}

/**
 * A reply as the service sends it: its words, its files, its GIF or sticker, where its card opens in the app, and the
 * approval the person may decide from the surface.
 */
async function contentOf(
  { db, artifacts: artifactDeps }: DeliveryDeps,
  orgId: string,
  m: StoredMessage,
  link: { id: string; userId: string },
  locale: AppLocale,
  /**
   * `plans`, `secrets`, `pages`: the service shows the plan view, the secret view, the `PAGE_VIEW_KINDS` (an older one
   * can't read their kind). `relay`: the service sends only a relay's `text`, so its words stay there (`askedOnce`).
   */
  hold: { membership: Membership; plans: boolean; secrets: boolean; pages: boolean; relay?: boolean },
) {
  const { artifacts, artifactVersions, agentQuestions } = schema;
  const ids = fileIdsOf(m.meta);
  const attached = ids.length
    ? await db
        .select({
          id: artifacts.id,
          kind: artifacts.kind,
          name: artifactVersions.fileName,
          title: artifacts.title,
          contentType: artifactVersions.contentType,
          size: artifactVersions.size,
        })
        .from(artifacts)
        .innerJoin(
          artifactVersions,
          and(eq(artifactVersions.artifactId, artifacts.id), eq(artifactVersions.version, artifacts.currentVersion)),
        )
        .where(and(eq(artifacts.orgId, orgId), inArray(artifacts.id, ids), isNull(artifacts.deletedAt)))
    : [];
  const files = ids.flatMap((id) => {
    const a = attached.find((x) => x.id === id && x.kind === "file");
    return a ? [{ id: a.id, name: a.name ?? a.title, contentType: a.contentType, size: a.size }] : [];
  });
  const charts = await chartsOf(db, orgId, m, locale);
  const media = mediaOf(m.meta);
  const meta = m.meta;
  const cardKind: CardKind | null = meta.questionId
    ? "question"
    : meta.approvalId
      ? "approval"
      : meta.secretRequestId
        ? "secret"
        : ((attached.find((a) => a.kind === "block" || a.kind === "poll" || a.kind === "choices")?.kind as
            | CardKind
            | undefined) ??
          // A document, table, diff or the like has no bytes to send: the person opens it in the app.
          (attached.some((a) => a.kind !== "file") ? "artifact" : null));
  const [asked] =
    typeof meta.questionId === "string"
      ? await db
          .select({ choices: agentQuestions.choices })
          .from(agentQuestions)
          .where(and(eq(agentQuestions.orgId, orgId), eq(agentQuestions.id, meta.questionId)))
      : [];
  const approval =
    typeof meta.approvalId === "string"
      ? await approvalOf(db, orgId, link.userId, { approvalId: meta.approvalId, messageId: m.id }, locale)
      : null;
  const offer = approval?.offer;
  const offered = offer ? await firstOffer(db, m, offer.hash).catch(() => false) : false;
  // Like an approval's, an event proposal's stored body is the server's line in English, which the apps never show.
  const proposal = meta.calendarProposal as { title?: unknown } | undefined;
  const proposed =
    typeof proposal?.title === "string"
      ? serverText(locale, "chat.body.calendar_proposal", { title: proposal.title })
      : null;
  // Imported on use, as `views.ts` below: it reads the calendar and the blocks, which import far more.
  const { askedOnce, surfaceQuestionOf, withEmailLine } = await import("./questions");
  // Imported on use: `views.ts` imports this file, and the screens and tasks it reads import far more.
  const views = await import("./views");
  // The card's own body says "a plan and an AI connected" in English: here it says what the person can do about it.
  const planHold = isPlanHoldCard(m);
  const mayPay = planHold && can(hold.membership, "manage_billing");
  const org = { org: hold.membership.orgName };
  // An agent's request for a secret: a page to type it in goes in place of the card's link to the app.
  const secretViews =
    hold.secrets && typeof meta.secretRequestId === "string"
      ? await views.secretViewLinks(db, orgId, link, meta.secretRequestId, locale)
      : [];
  // Nothing answers for want of an AI: a page to connect one goes with the line, and connecting there answers the
  // message it kept. A service with no such page gets the way to the app.
  const kept = keptForAi(m);
  const connectViews = kept && hold.pages ? await views.connectAiViewLinks(db, orgId, link, kept, locale) : [];
  // A page with the app's card, decided there by the same rules: the surface may yet decline to draw the buttons.
  const pageViews = [
    ...secretViews,
    ...(hold.pages && typeof meta.approvalId === "string"
      ? await views.approvalViewLinks(db, orgId, link, meta.approvalId, locale)
      : []),
    ...connectViews,
  ];
  const noAiLine =
    meta.bodyCode === "surfacePlanNoAi"
      ? serverText(
          locale,
          connectViews.length > 0 ? "chat.body.surfacePlanNoAi" : "chat.body.surfacePlanNoAiApp",
          (meta.bodyParams ?? {}) as Record<string, string>,
        )
      : surfaceNoAiText(locale, meta.noAi);
  const said = planHold
    ? serverText(locale, mayPay ? "chat.body.surfacePlanHold" : "chat.body.surfacePlanHoldAsk", org)
    : (noAiLine ?? (await withMentionNames(db, orgId, approval?.text ?? proposed ?? withEmailLine(meta, charts.text))));
  const question = await surfaceQuestionOf({ db, artifacts: artifactDeps }, orgId, m, link.userId, locale);
  // A document's card opens the document itself, not the conversation it was posted in.
  // ponytail: the first document only; a reply with several, or one beside a question's card, links the rest in the app.
  const opened =
    cardKind === "artifact"
      ? ids.map((id) => attached.find((a) => a.id === id)).find((a) => a && a.kind !== "file")
      : undefined;
  const cardUrl = opened ? fileLink(orgId, opened.id) : messageLink(orgId, m);
  const once = hold.relay ? { text: said, question } : askedOnce(said, question);
  return {
    messageId: m.id,
    text: once.text,
    files: [...files, ...charts.files.map(({ body: _, ...file }) => file)],
    media: media
      ? media.kind === "gif"
        ? { kind: "gif" as const, id: media.id, title: media.title }
        : { kind: "sticker" as const, mood: media.mood }
      : null,
    card: cardKind && pageViews.length === 0 ? { kind: cardKind, url: cardUrl } : null,
    approval: offer && offered ? { id: offer.id, title: offer.title } : null,
    choices: asked?.choices?.length ? asked.choices : null,
    question: once.question,
    views:
      mayPay && hold.plans
        ? await views.planViewLinks(db, orgId, link, locale)
        : pageViews.length > 0
          ? pageViews
          : await views.viewLinksOf(db, orgId, m, link, locale, { secrets: hold.secrets, pages: hold.pages }),
    planHold,
    nudge: null,
    relay: null,
  };
}

/** `mentionsAsNames` for a delivery's text, over the workspace's people and agents. */
async function withMentionNames(db: Executor, orgId: string, text: string): Promise<string> {
  if (parseMentionHandles(text).length === 0) return text;
  // Every name, and the twins are counted in JS: under a C collation SQL's lower() leaves accented letters' case alone.
  // ponytail: one row per member for each delivery that has a handle; narrow it if a workspace's size calls for it.
  const members = rowsOf<{ name: string | null; handle: string | null; person: boolean }>(
    await db.execute(sql`select om.handle, u.name, true as person from ${schema.organizationMembers} om
        join ${schema.users} u on u.id = om.user_id where om.org_id = ${orgId}::uuid
      union all
      select a.handle, a.name, false from ${agents} a where a.org_id = ${orgId}::uuid and a.archived_at is null`),
  );
  return mentionsAsNames(text, members);
}

/**
 * The service's word on what it listed: `sent` marks the DM read up to each reply, `unsent` falls back to the in-app
 * notification. Ids closed before (by an earlier call or the fallback) come back in `late` and change nothing.
 */
export async function takeDeliveries(
  deps: DeliveryDeps,
  input: { sent: string[]; unsent: string[] },
): Promise<{ sent: number; unsent: number; late: string[] }> {
  const sent = await close(deps.db, input.sent, "sent");
  const unsent = await close(deps.db, input.unsent, "unsent");
  await markSent(deps, sent);
  await notifyInApp(deps, unsent);
  const closed = new Set([...sent, ...unsent].map((r) => r.id));
  return {
    sent: sent.length,
    unsent: unsent.length,
    late: [...input.sent, ...input.unsent].filter((id) => !closed.has(id)),
  };
}

/** Job `surface.fallback`: not taken in time, so the person hears of it in the app. A row already closed is left. */
export async function fallBack(deps: DeliveryDeps, deliveryId: string): Promise<void> {
  await notifyInApp(deps, await close(deps.db, [deliveryId], "fallback"));
}

/**
 * The bytes of one file of a delivery's reply, read as the linked person: a file on its message, or one of its charts
 * as the picture the delivery listed. `surface.file_gone` when the delivery is unknown or older than
 * `SURFACE_DELIVERY_KEEP_MS`, its link ended, the file isn't on its message, or the bytes are gone: the same answer
 * for each.
 */
export async function deliveryFile(deps: DeliveryDeps, deliveryId: string, artifactId: string) {
  const gone = () => new NotFoundError("This file is not available", "surface.file_gone");
  if (!deps.artifacts || !surfaceOn()) throw gone();
  const [found] = await deps.db
    .select({ row: surfaceDeliveries, userId: surfaceLinks.userId, link: surfaceLinks })
    .from(surfaceDeliveries)
    .innerJoin(surfaceLinks, eq(surfaceLinks.id, surfaceDeliveries.linkId))
    .where(
      and(
        eq(surfaceDeliveries.id, deliveryId),
        eq(surfaceDeliveries.kind, "reply"),
        isNotNull(surfaceDeliveries.messageId),
        gt(surfaceDeliveries.createdAt, new Date(Date.now() - SURFACE_DELIVERY_KEEP_MS)),
      ),
    );
  const row = found?.row;
  const message = row?.messageId ? await messageOf(deps.db, row.orgId, row.messageId, row.messageCreatedAt) : null;
  if (!found || !row || !message || message.deletedAt) throw gone();
  const audit = { linkId: row.linkId, userId: found.userId, orgId: row.orgId };
  if (!fileIdsOf(message.meta).includes(artifactId)) {
    // Not a file on the message: one of its charts, by the id its listing derived, or nothing. A picture has no
    // artifact whose access says who may read it, so the link and the membership are checked as the listing does.
    // Only the chart asked for is drawn, with no limit of count or time: a picture that was listed is there to read.
    const spec = chartOfFile(message, artifactId);
    const { link } = found;
    if (!spec || link.status !== "active") throw gone();
    if (!(await getMembership(deps.db, link.userId, row.orgId))) throw gone();
    const locale = await personLocale(deps.db, link.userId);
    const png = await chartPng(spec, locale, await chartTone(deps.db, row.orgId, message.authorAgentId));
    if (!png) throw gone();
    const { id: _, ...picture } = pictureFile(artifactId, spec.title, png);
    return { ...picture, audit };
  }
  try {
    const file = await artifactFile(deps.artifacts, found.userId, row.orgId, artifactId);
    return {
      body: file.body,
      contentType: file.contentType,
      size: file.body.byteLength,
      name: file.filename,
      audit,
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw gone();
    throw error;
  }
}

/**
 * Replies after `SURFACE_TALK_KEEP_MS`, other deliveries after `SURFACE_DELIVERY_KEEP_MS`, bridge call records after 90
 * days, and what ran out of view links: each listing of a waiting reply mints its own (`views.ts`), most of them never
 * sent. Returns the rows deleted.
 */
export async function pruneSurfaceRows(db: Executor): Promise<number> {
  const now = Date.now();
  const deliveries = await db
    .delete(surfaceDeliveries)
    .where(
      and(
        lt(surfaceDeliveries.createdAt, new Date(now - SURFACE_DELIVERY_KEEP_MS)),
        or(ne(surfaceDeliveries.kind, "reply"), lt(surfaceDeliveries.createdAt, new Date(now - SURFACE_TALK_KEEP_MS))),
      ),
    )
    .returning({ id: surfaceDeliveries.id });
  const calls = await db
    .delete(surfaceCalls)
    .where(lt(surfaceCalls.at, new Date(now - SURFACE_CALL_KEEP_MS)))
    .returning({ id: surfaceCalls.id });
  const views = await db
    .delete(verifications)
    .where(and(like(verifications.identifier, "surface-view%"), lt(verifications.expiresAt, new Date(now))))
    .returning({ id: verifications.id });
  return deliveries.length + calls.length + views.length;
}
