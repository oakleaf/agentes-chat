import type { Approval } from "../api/types";
import { aheadPhase, approvalEndedAt, approveAlwaysOffered, isOutsideRequest } from "./approval-kind";
import { approvalWords } from "./approval-origin";

/** The longest reason a person gives with a decision. Mirror: `APPROVAL_REASON_MAX` in packages/engine approvals.ts. */
export const APPROVAL_REASON_MAX = 1000;

/** In the order the agent asked: by when, then by id (time-ordered), so two asked in the same instant keep theirs. */
export const byAsked = (a: Pick<Approval, "createdAt" | "id">, b: Pick<Approval, "createdAt" | "id">) =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/**
 * The requests on one approval card, oldest first: the card's own (`first`) and every request of the agent
 * that joined it in that conversation (same `messageId`, server side `openApprovalCard`).
 */
export function approvalCardItems(list: readonly Approval[] | undefined, messageId: string, first?: Approval) {
  const byId = new Map<string, Approval>();
  // The first copy of an id wins: callers put the freshest list first.
  for (const a of [...(list ?? []), ...(first ? [first] : [])])
    if ((a.messageId === messageId || a === first) && !byId.has(a.id)) byId.set(a.id, a);
  return [...byId.values()].sort(byAsked);
}

/** A command that takes a certificate (engine `takesCertificate`): only its title says so. */
export const takesCertificate = (a: Pick<Approval, "tool" | "title">) =>
  a.tool === "run_code" && a.title.startsWith("Use the certificate ");

/** Approved only by itself, where the whole of it is shown: one to read first, or that takes a certificate. */
export const approvedAlone = (a: Approval) => a.readFirst === true || takesCertificate(a);

/**
 * What "Aprovar tudo" covers: the items still waiting that this person may decide, as listed now (the ids
 * sent, so one joining during the click is never approved unseen), and how many waiting ones they can't. One to read
 * first or that takes a certificate (`approvedAlone`) is theirs, and still approved only by itself.
 */
export function approveAllScope(items: readonly Approval[], now = Date.now()) {
  const waiting = items.filter((a) => a.status === "pending" && new Date(a.expiresAt).getTime() > now);
  const mine = waiting.filter((a) => a.canDecide);
  const ids = mine.filter((a) => !approvedAlone(a)).map((a) => a.id);
  return { ids, waiting: waiting.length, blocked: waiting.length - mine.length };
}

/**
 * "Aprovar todos" / "Recusar todos" per agent, over every card (the inbox, the phone's list): each agent with at least
 * two waiting requests this person may decide, its own requests in the order asked (what `approveAllScope` covers). An
 * email with files is decided where they are named, which this line doesn't do.
 */
export function approveAllByAgent(list: readonly Approval[], now = Date.now()) {
  const byAgent = new Map<string, Approval[]>();
  const said = list.filter((a) => !a.email?.files?.length);
  for (const a of said.sort(byAsked)) byAgent.set(a.agentId, [...(byAgent.get(a.agentId) ?? []), a]);
  return [...byAgent.entries()]
    .map(([agentId, items]) => ({ agentId, items, ids: approveAllScope(items, now).ids }))
    .filter((g) => g.ids.length > 1);
}

/** A request past its deadline reads as expired, before the server's event says so. */
export const asOfNow = (a: Approval, now = Date.now()): Approval =>
  a.status === "pending" && Date.parse(a.expiresAt) <= now ? { ...a, status: "expired" } : a;

/** The card's shared deadline: the earliest of its waiting items (null: nothing waits). */
export function cardDeadline(items: readonly Approval[]): string | null {
  const pending = items.filter((a) => a.status === "pending").map((a) => a.expiresAt);
  return pending.length ? pending.reduce((a, b) => (a < b ? a : b)) : null;
}

/**
 * A list of approvals as their cards (Aprovações, the phone's list), in the order the agents asked: requests sharing a
 * card come together at the place of its first one, each card's in the order asked; one without a card stands alone.
 */
export function approvalCards(list: readonly Approval[]): Approval[][] {
  const cards = new Map<string, Approval[]>();
  for (const a of [...list].sort(byAsked)) {
    const key = a.messageId ?? a.id;
    const card = cards.get(key);
    if (card) card.push(a);
    else cards.set(key, [a]);
  }
  return [...cards.values()];
}

/**
 * Approved and free to run for this long without being done: its run ended without it (or it ran before results
 * were kept), so it stops reading as running.
 */
export const RUNNING_FOR_MS = 15 * 60_000;

/**
 * How long a request waiting for a person may hold another run's approved action.
 * Mirror: `STALE_HOLD_MS` in packages/engine approval-order.ts.
 */
export const STALE_HOLD_MS = 30 * 60_000;

/** Where a request stands in its card's line (`approvalLine`). */
export interface LinePlace {
  /** Its place among the card's requests in the order asked (1 = the first), and how many the card holds. */
  position: number;
  count: number;
  /** Approved and not done yet: the request it still waits for (its own run's, or one its run was told about). */
  waitsOn: Approval | null;
  /** `waitsOn`'s own place on this card (1 = the first), null when it is on another card. */
  waitsOnAt: number | null;
  /** Approved and free to run since then: its decision, or the last request it waited for settling. */
  freeSince: string | null;
}

/** When nothing more happens to a request: decided other than approved, or approved and done (null: not yet). */
function settledAt(a: Approval): string | null {
  if (a.status === "pending") return null;
  if (a.status === "approved") return a.result ? (a.executedAt ?? a.decidedAt ?? a.createdAt) : null;
  return a.decidedAt ?? (a.status === "expired" ? a.expiresAt : a.createdAt);
}

/**
 * The order of a card's requests (ADR 0182 and its addendum, the server's `approval-order.ts`): the agent's actions run
 * in the order it asked, whatever the order they were decided in. An approved action still to do waits for its own
 * run's requests still waiting for a person (the run goes on once all of them are decided), and for the other runs'
 * requests its run was told already waited (`afterIds`) that aren't settled: waiting for a person (for less than
 * `STALE_HOLD_MS`), or approved with no result yet. `known`: every request at hand (the org's list), where those may be;
 * the card's own by default. Actions approved ahead and a mission's requests stand outside the line.
 */
export function approvalLine(
  card: readonly Approval[],
  known: readonly Approval[] = card,
  now = Date.now(),
): Map<string, LinePlace> {
  const items = [...card].sort(byAsked);
  const all = [...new Map([...known, ...items].map((a) => [a.id, a])).values()].sort(byAsked);
  const lined = (a: Approval) => Boolean(a.runId) && !a.runAt;
  const toDo = (a: Approval) => a.status === "approved" && !a.executedAt && !a.result && lined(a);
  const holds = (b: Approval) =>
    (b.status === "pending" && now - Date.parse(b.createdAt) < STALE_HOLD_MS) || (b.status === "approved" && !b.result);
  const out = new Map<string, LinePlace>();
  items.forEach((a, i) => {
    let waitsOn: Approval | null = null;
    let freeSince: string | null = null;
    if (toDo(a)) {
      const own = all.filter((b) => b.id !== a.id && lined(b) && b.runId === a.runId);
      const after = new Set(all.filter((x) => x.runId === a.runId && toDo(x)).flatMap((x) => x.afterIds ?? []));
      const before = all.filter((b) => after.has(b.id) && lined(b) && b.runId !== a.runId);
      // The first in the line it waits for: its own run's request still waiting, or one its run was told about.
      waitsOn = own.find((b) => b.status === "pending") ?? before.find(holds) ?? null;
      if (!waitsOn) {
        const times = [...own, ...before].map(settledAt).filter((x): x is string => x !== null);
        freeSince = [a.decidedAt ?? a.createdAt, ...times].reduce((x, y) => (x > y ? x : y));
      }
    }
    const at = waitsOn ? items.indexOf(waitsOn) : -1;
    out.set(a.id, { position: i + 1, count: items.length, waitsOn, waitsOnAt: at < 0 ? null : at + 1, freeSince });
  });
  return out;
}

/**
 * A card's decided requests in runs that read as one line ("6 × Dismiss alert"): next to each other, with the same title
 * (`titleOf`, as the card says it), outcome, decider, who they covered and the app they decided through, ended in the
 * same minute. One that says more than how it ended (a refusal's reason, approved ahead, replaced, not run, waiting in
 * line: `alone`) stands on its own.
 */
export function decidedRuns(
  items: readonly Approval[],
  titleOf: (a: Approval) => string,
  alone: (a: Approval) => boolean = () => false,
): Approval[][] {
  const runs: Approval[][] = [];
  let last: string | null = null;
  for (const a of items) {
    const ended = approvalEndedAt(a);
    const single = !ended || a.reason || a.runAt || a.supersededById || a.result?.notRunAfter || alone(a);
    const key = single
      ? null
      : JSON.stringify([
          titleOf(a),
          a.status,
          a.decidedByUserId,
          a.decidedForUserId,
          a.decidedViaApp,
          ended?.slice(0, 16),
        ]);
    const run = runs.at(-1);
    if (key && key === last && run) run.push(a);
    else runs.push([a]);
    last = key;
  }
  return runs;
}

/** `approvalLine` of every card in a list, by request id. */
export function approvalLines(list: readonly Approval[], now = Date.now()): Map<string, LinePlace> {
  return new Map(approvalCards(list).flatMap((card) => [...approvalLine(card, list, now)]));
}

/** "Aprovar sempre" on a shared card: once per kind, on the first request where it is offered. */
export function approveAlwaysOn(items: readonly Approval[]): Set<string> {
  const kinds = new Map<string, string>();
  for (const a of items) {
    const kind = JSON.stringify(a.approveAlways);
    if (approveAlwaysOffered(a) && !kinds.has(kind)) kinds.set(kind, a.id);
  }
  return new Set(kinds.values());
}

// The same "Aprovar sempre" kind too: a SQL write (none offered) is never approved with reads.
const kindOf = (a: Approval) => JSON.stringify([a.agentId, a.tool, a.title, a.connectorAccount, a.approveAlways]);
const sameKind = (a: Approval, b: Approval) => kindOf(a) === kindOf(b);

/**
 * The other requests "Aprovar sempre" on `a` approves with it: those on its card that this person may decide and that
 * the same rule covers. The rule is per connection, which the agent's tool name says, so the same server tool on
 * another account keeps asking, as does a write among SQL reads, and one to read first is never approved with others.
 */
export function approveAlwaysAlso(card: readonly Approval[], a: Approval): string[] {
  if (!a.approveAlways) return [];
  return card
    .filter((x) => x.id !== a.id && x.status === "pending" && x.canDecide && !x.readFirst && sameKind(x, a))
    .map((x) => x.id);
}

/**
 * "Aprovar sempre" on the ⋯ at the foot of a card of several (ADR 0273, addendum of 2026-12-16): each kind offered,
 * on its first request with the others of that kind it approves too (`approveAlwaysOn`, `approveAlwaysAlso`). None
 * offered: the first request this person may decide, whose reason the faint "Aprovar sempre" says (`faint`).
 */
export function approveAlwaysKinds(items: readonly Approval[], now = Date.now()) {
  const on = approveAlwaysOn(items);
  const kinds = items.filter((a) => on.has(a.id)).map((a) => ({ approval: a, also: approveAlwaysAlso(items, a) }));
  const decides = (a: Approval) => asOfNow(a, now).status === "pending" && a.canDecide;
  return { kinds, faint: kinds.length > 0 ? null : (items.find(decides) ?? null) };
}

/**
 * A digest card's approvals as it draws them (the right hand's summary of what waits on a person): `routine`, the
 * ones one tap approves together. Routine is the server's word (`Approval.routine`), never worked out here, and the
 * tap sends `only: "routine"` so the server has the last say. Fewer than two routine ones are no group: each keeps its
 * own card.
 */
export function digestGroups(items: readonly Approval[], now = Date.now()) {
  const routine = items.filter(
    (a) => asOfNow(a, now).status === "pending" && a.canDecide && a.routine === true && !a.readFirst,
  );
  return { routine: routine.length > 1 ? routine : [] };
}

/**
 * What a digest's first line counts: how many of its approvals still wait, how many of them go in the routine group
 * and how many are left to read one by one.
 */
export function digestCounts(items: readonly Approval[], now = Date.now()) {
  const waiting = items.filter((a) => asOfNow(a, now).status === "pending").length;
  const routine = digestGroups(items, now).routine.length;
  return { waiting, routine, careful: waiting - routine };
}

/** How many rows of a routine group show before "Ver os outros". */
const DIGEST_ROWS = 3;
/** Up to this many different things a row's requests hold are said under it. More, and "Um por um" reads them. */
const DIGEST_DETAILS = 3;

export interface DigestRow {
  /** Its first request's id. */
  id: string;
  title: string;
  agentId: string;
  /** Keep different reasons separate even when two actions have the same title. */
  why: string | null;
  /** How many requests it stands for ("Criar página × 10"). */
  count: number;
  /** What its requests hold, each once, while they are few enough to say whole. Else nothing. */
  detail: string;
}

/**
 * A routine group's rows: one agent's requests with the same title and reason are one row with how many. The
 * first rows show and the rest wait behind one "Ver os outros" (`hidden`: the requests it holds back), unless that
 * would hide a single row. `folds`: there are rows to hold back, so shown whole (`all`) it can close again.
 */
export function digestRows(
  routine: readonly Approval[],
  titleOf: (a: Approval) => string,
  detailOf: (a: Approval) => string,
  all = false,
) {
  const byKey = new Map<string, DigestRow & { details: Set<string> }>();
  for (const a of routine) {
    const title = titleOf(a);
    const why = approvalWords(a);
    const key = JSON.stringify([a.agentId, title, why]);
    const row = byKey.get(key) ?? {
      id: a.id,
      title,
      why,
      agentId: a.agentId,
      count: 0,
      detail: "",
      details: new Set(),
    };
    row.count += 1;
    const detail = detailOf(a);
    if (detail) row.details.add(detail);
    byKey.set(key, row);
  }
  const rows: DigestRow[] = [...byKey.values()].map(({ details, ...row }) => {
    return { ...row, detail: details.size <= DIGEST_DETAILS ? [...details].join(", ") : "" };
  });
  const folds = rows.length > DIGEST_ROWS + 1;
  const shown = all || !folds ? rows : rows.slice(0, DIGEST_ROWS);
  return { rows: shown, hidden: rows.slice(shown.length).reduce((n, r) => n + r.count, 0), folds };
}

/**
 * Where a request stands, for its review on the web and the phone. `queued`: approved, its turn not come yet (a
 * request the agent asked before it on its card still waits or runs, or an admin paused every agent); `notRun`: approved, but one asked before it was
 * refused or expired after that.
 */
export type ApprovalPhase =
  | "waiting"
  | "queued"
  | "running"
  | "scheduled"
  | "done"
  | "failed"
  | "notRun"
  | "refused"
  | "expired"
  | "canceled";

/** `place`: where it stands on its card (`approvalLine`); without it, an approved one runs from its decision. */
export function approvalPhase(a: Approval, now = Date.now(), place?: LinePlace): ApprovalPhase {
  if (a.status === "pending") return "waiting";
  if (a.status === "approved") {
    if (a.result?.notRunAfter) return "notRun";
    if (a.result) return a.result.ok ? "done" : "failed";
    if (a.executedAt) return "done";
    // Approved ahead: it waits for its time, when its routine's run does it.
    if (aheadPhase(a) === "scheduled") return "scheduled";
    if (place?.waitsOn || a.agentsPaused) return "queued";
    // Another system says when it is done: time passing doesn't.
    if (isOutsideRequest(a)) return "running";
    const since = place?.freeSince ?? a.decidedAt;
    return now - (since ? new Date(since).getTime() : 0) < RUNNING_FOR_MS ? "running" : "done";
  }
  return a.status;
}

/** The `approvals.status.*` word of each phase. */
export const PHASE_STATUS: Record<
  Exclude<ApprovalPhase, "waiting">,
  "approved" | "failed" | "refused" | "expired" | "running" | "canceled" | "scheduled" | "queued" | "notRun"
> = {
  queued: "queued",
  notRun: "notRun",
  running: "running",
  scheduled: "scheduled",
  done: "approved",
  failed: "failed",
  refused: "refused",
  expired: "expired",
  canceled: "canceled",
};
