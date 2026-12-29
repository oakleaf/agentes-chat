import { cleanOutside, type PubSub } from "@agenteschat/adapters";
import type { ApprovalChannel, OutsideAsk, OutsideAskState } from "@agenteschat/adapters/approval-channel";
import {
  and,
  type Database,
  desc,
  type Executor,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  schema,
  sql,
} from "@agenteschat/db";
import {
  type ApprovalView,
  approvalOf,
  auditDecision,
  ELSEWHERE,
  namesLabel,
  namesOf,
  publishApproval,
} from "./approvals";
import { ConflictError, ForbiddenError } from "./errors";
import { publishMessageCreated } from "./events";
import { inertLinks } from "./format";
import { AGENT_CHIME_IN_MAX_HOP, insertMessage, messageView, type PostedMessage } from "./messages";
import { bodyCode } from "./run-tools";
import { accountInUse } from "./standing";
import { type Approval, actionHash } from "./tools/gateway";

/**
 * Another system's requests for a person's approval, shown as this server's own cards and decided there alone
 * (ADR 0273). What is shown is what that system said, word for word; a press is sent to it before anything is kept
 * here; and what came of it is told in its own words. `decideApproval` refuses these cards unless its caller hands it
 * `settleOutside`, which the route behind a card's own buttons alone does.
 */

const { approvals, channels, organizationMembers, outsideAsks, users } = schema;

/** A channel set up on this server (`APPROVAL_CHANNELS`): whose requests, and the conversation they are shown in. */
export interface OutsideChannel {
  /** How it is named here: on the message that links to its page, and beside each request kept. */
  name: string;
  orgId: string;
  channelId: string;
  /** The agent whose name the cards and their outcomes are posted under; it takes no part in any of them. */
  agentId: string;
  /**
   * Who may press, by user id, each with the address the other system knows them by. Said by whoever runs the server:
   * an account's own address proves nothing, as a server that sends no email confirms none and lets a person change it.
   */
  people: Record<string, string>;
  client: ApprovalChannel;
}

export interface OutsideDeps {
  db: Database;
  pubsub: PubSub;
  now?: () => Date;
}

/** Names no app reworks into words of its own or takes for a risky action (one tap approves it). */
export const OUTSIDE_REQUEST = "outside_ask";
export const OUTSIDE_SCOPE = "outside:ask";

/** How far a state has come: word of requests may come late or twice, and a card never goes back. */
const STEP: Record<OutsideAskState, number> = {
  waiting: 0,
  approved: 1,
  running: 2,
  done: 3,
  replaced: 3,
  refused: 3,
  failed: 3,
  expired: 3,
  unclear: 3,
  gone: 3,
};
/** The ends in which what was asked did not, or not certainly, happen: no app calls one of these done. */
const NOT_DONE: OutsideAskState[] = ["failed", "unclear", "replaced"];

/** The most characters of title and facts the phone's card shows whole, and the lines of facts its request screen does. */
const CARD_CHARS = 120;
const CARD_LINES = 4;
const LINE_CHARS = 36;
/** What an app would draw as formatting, a link or a mention, so the words shown would not be the words said. */
const DRAWN = /[`*_[\]<>@~|\\#\n\r]|:\/\/|(^|\s)[-+>]\s/;

/** What is not drawn at all, or reorders what is. */
const UNSEEN = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/u;

const factLine = (f: { label: string; value: string }) => `${f.label}: ${f.value}`;

/** Whether a card shows every word of it as it is written: else its message only links to the other system's page. */
export function fitsCard(ask: Pick<OutsideAsk, "whole" | "shown" | "title" | "facts">): boolean {
  const facts = ask.facts.map(factLine);
  const said = [ask.title, ...facts];
  return (
    ask.whole &&
    ask.shown !== null &&
    said.every((s) => !DRAWN.test(s) && !UNSEEN.test(s)) &&
    said.reduce((n, s) => n + s.length, 0) <= CARD_CHARS &&
    facts.reduce((n, s) => n + Math.ceil(s.length / LINE_CHARS), 0) <= CARD_LINES
  );
}

/**
 * The other system's words in a message of ours: they address nobody here (an `@name` in them would wake an agent or
 * notify a person) and link nowhere.
 */
const quiet = (text: string) => inertLinks(cleanOutside(text)).replace(/(^|[^\w.])@(?=\p{L}|\d)/gu, "$1@⁠");

/** Reads the request `review` names and makes its card match. */
export async function syncOutsideAsk(deps: OutsideDeps, channel: OutsideChannel, review: string): Promise<void> {
  await keepOutsideAsk(deps, channel, review, () => channel.client.read(review));
}

/**
 * A signed-in person's press on the card of another system's request: that system decides it, and the card keeps what
 * it answered. Throws with its words when it decided nothing; the card then stays as it was, and is read again soon.
 */
export async function settleOutside(
  deps: OutsideDeps,
  outside: OutsideChannel[],
  actorId: string,
  approval: Approval,
  decision: "approve" | "refuse",
): Promise<ApprovalView> {
  const { db } = deps;
  const [row] = await db.select().from(outsideAsks).where(eq(outsideAsks.approvalId, approval.id));
  const channel = outside.find((c) => c.orgId === approval.orgId && c.name === row?.source);
  if (!row || !channel) throw new ConflictError(ELSEWHERE, "approval.outside");
  const press = async (tx: Executor) => {
    // As it stands now that no other word of it is being kept: the press may have waited for one.
    const [card] = await tx
      .select({ status: approvals.status, shown: outsideAsks.shown })
      .from(outsideAsks)
      .innerJoin(approvals, eq(approvals.id, outsideAsks.approvalId))
      .where(eq(approvals.id, approval.id));
    if (card?.status !== "pending" || !card.shown) throw new ConflictError("This request was already decided");
    const person = channel.people[actorId];
    if (!person || (await peopleHere(tx, channel, [actorId])).length === 0) {
      throw new ForbiddenError("Only a person this channel names, who reads this conversation, decides this");
    }
    const answer = await channel.client
      .decide(row.review, { decision, shown: card.shown, person })
      .catch((error: unknown) => {
        // Whether it decided is not known: it is read again, and a second press is safe there.
        throw new Undecided(`${channel.name} didn't answer: try again`, "approval.outside_unanswered", {
          cause: error instanceof Error ? error.message : "unknown",
        });
      });
    if (answer.refused !== null || !answer.ask) {
      throw new Undecided(`Not decided: ${answer.refused ?? "no answer"}`, "approval.outside_refused");
    }
    return answer.ask;
  };
  try {
    await keepOutsideAsk(deps, channel, row.review, press, { userId: actorId, approvalId: approval.id });
  } catch (error) {
    // The card is set right a moment after this answer: the app puts its card back when it reads the refusal.
    if (error instanceof Undecided) {
      const soon = new Date((deps.now?.() ?? new Date()).getTime() + READ_SOON_MS);
      // One that ended meanwhile is due no read, and is read no more.
      await db
        .update(outsideAsks)
        .set({ readAt: soon })
        .where(and(eq(outsideAsks.id, row.id), isNotNull(outsideAsks.readAt)));
    }
    throw error;
  }
  return approvalOf(db, actorId, approval.id);
}

/** A press the other system refused or did not answer: the card still waits. */
class Undecided extends ConflictError {}

/** How long after a press whose outcome is unknown, or refused, the request is read again. */
const READ_SOON_MS = 3_000;
/** How long past its deadline, or after a read that failed, a request is read again. */
const READ_LATE_MS = 60_000;

type Ask = typeof outsideAsks.$inferSelect;

/** What a change left to tell the apps once it is committed. */
interface Told {
  approvals: { row: Approval; type: "approval.created" | "approval.decided" }[];
  messages: PostedMessage[];
}

/**
 * Asks the other system (`tell`: a read, or a press) and makes the card match, one at a time per channel whichever
 * process it is: an answer is kept before the next is asked for, so none is ever older than what is kept.
 */
async function keepOutsideAsk(
  deps: OutsideDeps,
  channel: OutsideChannel,
  review: string,
  tell: (tx: Executor) => Promise<OutsideAsk>,
  by?: { userId: string; approvalId: string },
) {
  const { orgId, name: source } = channel;
  const told: Told = { approvals: [], messages: [] };
  await deps.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`outside-ask:${orgId}:${source}`}))`);
    const ask = await tell(tx);
    const now = deps.now?.() ?? new Date();
    const rows = await tx
      .select()
      .from(outsideAsks)
      .where(and(eq(outsideAsks.orgId, orgId), eq(outsideAsks.source, source), eq(outsideAsks.ref, ask.approval)))
      .orderBy(desc(outsideAsks.issuedAt));
    if (ask.state === "gone") {
      for (const row of rows.filter((r) => STEP[r.state as OutsideAskState] < 3)) await move(tx, row, ask, now);
      return;
    }
    const issuedAt = new Date(ask.issuedAt as string);
    // Read before it was asked anew: what is kept is newer.
    if (rows.some((r) => r.issuedAt > issuedAt)) return;
    for (const row of rows.filter((r) => r.issuedAt < issuedAt && STEP[r.state as OutsideAskState] < 3)) {
      await closeCard(tx, row, now);
      await tx
        .update(outsideAsks)
        .set({ state: "gone", approvalId: null, readAt: null })
        .where(eq(outsideAsks.id, row.id));
    }
    const row = rows.find((r) => r.issuedAt.getTime() === issuedAt.getTime());
    if (row && STEP[ask.state] < STEP[row.state as OutsideAskState]) return;
    if (ask.state !== "waiting") {
      if (row) await move(tx, row, ask, now);
      // Over before this server heard of it: nothing was shown, so nothing is told.
      else
        await tx
          .insert(outsideAsks)
          .values({ orgId, source, ref: ask.approval, issuedAt, review, state: ask.state, title: ask.title });
      return;
    }
    // A minute past its deadline, or past now when the other system's clock runs behind.
    const readAt = new Date(Math.max(Date.parse(ask.decideBy as string), now.getTime()) + READ_LATE_MS);
    if (row && row.shown === ask.shown && row.title === ask.title) {
      await tx.update(outsideAsks).set({ readAt }).where(eq(outsideAsks.id, row.id));
      return;
    }
    // New, or what it says changed since: a card already posted never changes its words, so this is another card.
    if (row) await closeCard(tx, row, now);
    const approvalId = await post(tx, ask);
    const kept = { review, state: ask.state, title: ask.title, shown: ask.shown, approvalId, readAt };
    if (row) await tx.update(outsideAsks).set(kept).where(eq(outsideAsks.id, row.id));
    else await tx.insert(outsideAsks).values({ orgId, source, ref: ask.approval, issuedAt, ...kept });
  });
  for (const a of told.approvals) await publishApproval(deps, a.row, a.type);
  for (const m of told.messages) await publishMessageCreated(deps.pubsub, messageView(m));

  async function say(tx: Executor, body: string, meta?: Record<string, unknown>) {
    const message = await insertMessage(tx, {
      orgId,
      channelId: channel.channelId,
      // Past the last hop an agent's message may wake another at: this one wakes nobody.
      author: {
        type: "agent",
        agentId: channel.agentId,
        runId: null,
        hop: AGENT_CHIME_IN_MAX_HOP + 1,
        stretchId: null,
      },
      body,
      // Not the agent's own words: it and every other agent read them as outside text (`context.ts`).
      meta: { ...meta, outsideAsk: true, readOutside: true },
    });
    told.messages.push(message);
    return message;
  }

  /** Its card with buttons, when a card shows all of it to someone here who may decide it; else the link to its page. */
  async function post(tx: Executor, asked: OutsideAsk): Promise<string | null> {
    const userIds = fitsCard(asked) ? await decidersHere(tx, channel, asked.deciders) : [];
    if (userIds.length === 0) {
      await say(tx, `${quiet(asked.title)}\n\n[${channel.name}](${asked.page})`);
      return null;
    }
    const id = Bun.randomUUIDv7();
    const [made] = await tx
      .insert(approvals)
      .values({
        id,
        orgId,
        agentId: channel.agentId,
        channelId: channel.channelId,
        threadRootId: id,
        toolUseId: id,
        tool: OUTSIDE_REQUEST,
        scope: OUTSIDE_SCOPE,
        params: {},
        actionHash: actionHash({
          tool: OUTSIDE_REQUEST,
          scope: OUTSIDE_SCOPE,
          connectionId: null,
          params: { shown: asked.shown },
        }),
        title: asked.title,
        detail: asked.facts.map(factLine).join("\n"),
        approvers: {
          userIds,
          label: namesLabel(await namesOf(tx, userIds)),
          requestedBy: null,
          requesterDecides: false,
          required: true,
        },
        highRisk: true,
        expiresAt: new Date(asked.decideBy as string),
        outside: true,
      })
      .returning({ id: approvals.id });
    if (!made) throw new Error("approval insert returned nothing");
    const card = await say(tx, `Approval request: ${asked.title}`, {
      ...bodyCode("approval_request", { title: asked.title }),
      approvalId: id,
    });
    const [row] = await tx
      .update(approvals)
      .set({ messageId: card.id, threadRootId: card.id })
      .where(eq(approvals.id, id))
      .returning();
    if (row) told.approvals.push({ row, type: "approval.created" });
    return id;
  }

  /** What the other system says came of it: on its card, and in words in the conversation once it ended. */
  async function move(tx: Executor, row: Ask, to: OutsideAsk, now: Date) {
    if (row.state === to.state) return;
    const ended = STEP[to.state] === 3;
    const was = row.approvalId
      ? (await tx.select().from(approvals).where(eq(approvals.id, row.approvalId)).for("update"))[0]
      : undefined;
    const status =
      to.state === "refused" ? "refused" : to.state === "expired" || to.state === "gone" ? "expired" : "approved";
    // Pressed here: that person's. Decided elsewhere: the other system's word doesn't say whose.
    const mine = by && by.approvalId === was?.id ? by.userId : null;
    if (was && (was.status === "pending" || was.status === status)) {
      const [moved] = await tx
        .update(approvals)
        .set({
          status,
          ...(was.status === "pending" && status !== "expired" ? { decidedAt: now, decidedByUserId: mine } : {}),
          ...(ended && status === "approved"
            ? { result: { content: to.said, isError: NOT_DONE.includes(to.state) } }
            : {}),
        })
        .where(eq(approvals.id, was.id))
        .returning();
      if (moved) {
        if (was.status === "pending") await auditDecision(tx, moved, mine);
        told.approvals.push({ row: moved, type: "approval.decided" });
      }
    }
    await tx
      .update(outsideAsks)
      .set({ state: to.state, ...(ended ? { readAt: null } : {}) })
      .where(eq(outsideAsks.id, row.id));
    if (ended) await say(tx, [row.title, to.said].filter(Boolean).map(quiet).join("\n\n"));
  }

  /** A card whose request was asked anew, or says something else now: nothing is decided from it. */
  async function closeCard(tx: Executor, row: Ask, now: Date) {
    if (!row.approvalId) return;
    const [closed] = await tx
      .update(approvals)
      .set({ status: "canceled", decidedAt: now })
      .where(and(eq(approvals.id, row.approvalId), eq(approvals.status, "pending")))
      .returning();
    if (!closed) return;
    await auditDecision(tx, closed, null);
    told.approvals.push({ row: closed, type: "approval.decided" });
  }
}

/** Those of `deciders` who may press here. */
function decidersHere(tx: Executor, channel: OutsideChannel, deciders: string[]) {
  const there = new Set(deciders.map((d) => d.toLowerCase()));
  const ids = Object.entries(channel.people).filter(([, address]) => there.has(address.toLowerCase()));
  return peopleHere(
    tx,
    channel,
    ids.map(([id]) => id),
  );
}

/** Which of `ids` are people of the channel's workspace who read its conversation. */
async function peopleHere(tx: Executor, { orgId, channelId }: OutsideChannel, ids: string[]) {
  if (ids.length === 0) return [];
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .innerJoin(organizationMembers, and(eq(organizationMembers.userId, users.id), eq(organizationMembers.orgId, orgId)))
    .innerJoin(
      schema.channelMembers,
      and(eq(schema.channelMembers.userId, users.id), eq(schema.channelMembers.channelId, channelId)),
    )
    .where(and(inArray(users.id, ids), accountInUse));
  return rows.map((r) => r.id);
}

/**
 * One look at a channel's queue: each request it says moved is read and its card made to match. Word of one that could
 * not be read stays in the queue and comes again; `failed` hears each.
 */
export async function drainOutsideChannel(
  deps: OutsideDeps,
  channel: OutsideChannel,
  failed: (error: unknown) => void,
): Promise<number> {
  if (!(await outsideChannelFits(deps.db, channel))) {
    throw new Error("its conversation or agent is not its workspace's, or is gone: nothing is taken from its queue");
  }
  let dealt = 0;
  for (const word of await channel.client.take()) {
    try {
      if (word.review) await syncOutsideAsk(deps, channel, word.review);
      await word.done();
      dealt++;
    } catch (error) {
      failed(error);
    }
  }
  return dealt;
}

/** The requests of `channel` due a read though no word of them came: past their deadline, or pressed with no clear answer. */
export async function readDueOutsideAsks(deps: OutsideDeps, channel: OutsideChannel, failed: (error: unknown) => void) {
  const now = deps.now?.() ?? new Date();
  const due = await deps.db
    .select({ id: outsideAsks.id, review: outsideAsks.review })
    .from(outsideAsks)
    .where(
      and(eq(outsideAsks.orgId, channel.orgId), eq(outsideAsks.source, channel.name), lte(outsideAsks.readAt, now)),
    )
    .orderBy(outsideAsks.readAt)
    .limit(10);
  for (const row of due) {
    // Set ahead first: a read that fails is tried again later, and one that settles it clears this.
    await deps.db
      .update(outsideAsks)
      .set({ readAt: new Date(now.getTime() + READ_LATE_MS) })
      .where(and(eq(outsideAsks.id, row.id), isNotNull(outsideAsks.readAt)));
    await syncOutsideAsk(deps, channel, row.review).catch(failed);
  }
  return due.length;
}

/** Whether a channel's conversation and agent are its workspace's and in use: else a request would be posted unseen. */
async function outsideChannelFits(db: Database, channel: OutsideChannel): Promise<boolean> {
  const [row] = await db
    .select({ id: channels.id })
    .from(channels)
    .innerJoin(
      schema.agents,
      and(
        eq(schema.agents.id, channel.agentId),
        eq(schema.agents.orgId, channel.orgId),
        isNull(schema.agents.archivedAt),
        isNull(schema.agents.deletedAt),
      ),
    )
    .where(
      and(
        eq(channels.id, channel.channelId),
        eq(channels.orgId, channel.orgId),
        isNull(channels.archivedAt),
        isNull(channels.deletedAt),
      ),
    );
  return row !== undefined;
}
