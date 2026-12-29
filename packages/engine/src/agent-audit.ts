import {
  and,
  type Database,
  desc,
  type Executor,
  eq,
  inArray,
  lt,
  ne,
  or,
  rowsOf,
  type SQL,
  schema,
  sql,
} from "@agenteschat/db";
import { recordAudit } from "./audit";
import type { RunAuthority } from "./authority";
import { readableChannelIds } from "./channels";
import { othersLabel } from "./connectors/personal";
import { serverUrlShown } from "./connectors/presets";
import { cutText } from "./format";
import { can, requirePermission } from "./organizations";
import { MAKE_KEY_TOOL, REQUEST_SECRET_TOOL } from "./secrets";
import { taskSeenSql } from "./task-access";
import { redactCredentials as masked, shownInput } from "./tool-detail";
import type { ToolOutput } from "./tools/types";
import { visibleWikiPageIds } from "./wiki-links";

const { auditLog, agents, approvals, channels, issues, machines, secretRequests, users } = schema;

/**
 * The audit of what agents do: every tool call that matters, written by the
 * Tool Gateway on every brain as one `tool.call` row in `audit_log` (with the
 * run, its conversation, the person behind it and how it ended), next to what
 * people change. Admins read it all (`listAudit`).
 */

export const TOOL_CALL = "tool.call";

// `contact`: a Vault contact's fields are personal data, kept out of audit rows (ADR 0144).
const SECRET_KEY =
  /pass(word|wd|phrase)?$|secret|token|api[_-]?key|authorization|cookie|credential|private[_-]?key|^contact$/i;
const MAX_STRING = 500;
const MAX_ITEMS = 20;
const MAX_DEPTH = 4;
const MAX_INPUT = 4000;

/**
 * A call's input as the audit keeps it: values under secret-looking keys
 * dropped, credentials masked in every string, long strings and lists cut.
 * Enough to tell what the agent did (to whom, which repository, what title),
 * never a key someone could use.
 */
export function auditInput(input: Record<string, unknown>): Record<string, unknown> {
  const clean = (value: unknown, depth: number): unknown => {
    if (typeof value === "string") {
      const text = masked(value);
      return text.length > MAX_STRING ? `${cutText(text, MAX_STRING)}…` : text;
    }
    if (value === null || typeof value !== "object") return value;
    if (depth >= MAX_DEPTH) return "…";
    if (Array.isArray(value)) {
      const items = value.slice(0, MAX_ITEMS).map((v) => clean(v, depth + 1));
      return value.length > MAX_ITEMS ? [...items, `… ${value.length - MAX_ITEMS} more`] : items;
    }
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SECRET_KEY.test(k) ? "***" : clean(v, depth + 1),
      ]),
    );
  };
  const out = clean(input, 0) as Record<string, unknown>;
  const text = JSON.stringify(out);
  return text.length > MAX_INPUT ? { cut: `${cutText(text, MAX_INPUT)}…` } : out;
}

/**
 * Which calls the audit keeps. Every refusal and failure; of the rest, what
 * changes or sends something, a connected app's reads (someone's data), and
 * the computer's commands. Not looking around inside the workspace (search,
 * reading a channel), a directory's search (but one listing a person's own
 * connection's tools) or `pass`: they would bury the rest.
 */
export function auditsCall(
  kind: string,
  tool: { connectionId?: string | null; ownerUserId?: string },
  outcome: schema.AuditOutcome,
): boolean {
  // Its row is what hides its result from a run's other readers (`othersPersonalTools`).
  if (kind === "directory") return Boolean(tool.ownerUserId);
  if (outcome === "refused" || outcome === "failed") return kind !== "directory";
  if (kind === "read") return Boolean(tool.connectionId);
  return kind !== "directory" && kind !== "pass" && kind !== "self" && kind !== "here";
}

const MAX_TITLE = 200;

/** The call in words, as its approval card says it ("Sentry: List issues"); null when the tool has none. */
export function callTitle(
  tool: { describe?: (input: Record<string, unknown>) => { title: string } },
  input: Record<string, unknown>,
): string | null {
  try {
    return tool.describe?.(input).title ?? null;
  } catch {
    return null;
  }
}

/** The task or wiki page a call wrote, so the audit shows its title only to who sees it. */
export type ToolCallSubject = { type: "issue" | "wiki_page"; id: string };

export function callSubject(output: ToolOutput): ToolCallSubject | null {
  const issue = (output.data?.issue as { id?: unknown } | undefined)?.id;
  if (typeof issue === "string") return { type: "issue", id: issue };
  const page = output.data?.wikiPageId;
  return typeof page === "string" ? { type: "wiki_page", id: page } : null;
}

/** One tool call an agent made (see `auditsCall`). Never fails the call. */
export async function recordToolCall(
  db: Executor,
  call: {
    orgId: string;
    agentId: string;
    runId: string | null;
    channelId: string | null;
    authority: RunAuthority | null;
    tool: string;
    /** `toolKind`'s kind (`external`, `internal`, `computer`…). */
    kind: string;
    connector?: string | null;
    /** `callTitle`, or an approval's title. */
    title?: string | null;
    input: Record<string, unknown>;
    outcome: schema.AuditOutcome;
    /** Why it was refused or failed, or the agent's `why` for an approval. */
    reason?: string | null;
    /** The Tool Gateway's own refusal, as a word the apps say (`data.refusal`): `reason` is the agent's English. */
    refusal?: string | null;
    approvalId?: string | null;
    /** A call waiting for a person's secret (`request_secret`): the request. */
    secretRequestId?: string | null;
    /** A call that ran without asking under "Aprovar sempre": its rules (`approval_rules`). */
    approvalRules?: string[] | null;
    /** A call that ran without the card its tool would open, because its agent never asks (ADR 0173). */
    unasked?: boolean;
    /** A call that ran without its card because the person's own words asked for it: how sure the judge was (ADR 0338). */
    asked?: number | null;
    about?: ToolCallSubject | null;
    /** A call in a person's own connection: that person, the only one whose audit log shows what it asked. */
    personalOf?: string | null;
    /**
     * A call of a run in a confidential thread (ADR 0190): the row says the tool and how it ended, never its
     * arguments, title or reason. Those may repeat what the run read, and this log is kept for good.
     */
    confidential?: boolean;
    /**
     * The call's place in its run's trace when it ran on a connected server (`connectors/trace-context.ts`): what the
     * server's own records name it by (W3C `traceparent`), so its record of this exact call is found from here.
     */
    trace?: { traceId: string; spanId: string } | null;
  },
) {
  // A secret's variable-style name is the agent's own: people read its label (the call's title), never this.
  const { name: secretName, ...rest } = call.input;
  const named = call.tool === REQUEST_SECRET_TOOL || call.tool === MAKE_KEY_TOOL;
  const asked = named && typeof secretName === "string" && secretName ? secretName : null;
  const unnamed = (text: string) => (asked ? text.replaceAll(asked, "the secret") : text);
  const input = call.confidential
    ? {}
    : asked === null
      ? shownInput(call.tool, call.input)
      : (JSON.parse(unnamed(JSON.stringify(rest))) as Record<string, unknown>);
  const reason = call.confidential ? null : call.reason && unnamed(call.reason);
  await recordAudit(db, {
    orgId: call.orgId,
    actor: { type: "agent", id: call.agentId },
    action: TOOL_CALL,
    target: { type: "tool", id: call.tool },
    details: {
      kind: call.kind,
      ...(call.connector ? { connector: call.connector } : {}),
      ...(call.title && !call.confidential ? { title: cutText(masked(call.title), MAX_TITLE) } : {}),
      ...(call.confidential ? { confidential: true } : {}),
      behind: call.authority?.kind ?? null,
      ...(call.authority?.kind === "routine" && call.authority.brief
        ? { routine: { id: call.authority.brief.routineId, name: call.authority.brief.name } }
        : {}),
      input: auditInput(input),
      ...(reason ? { reason: cutText(masked(reason), MAX_STRING) } : {}),
      ...(call.refusal ? { refusal: call.refusal } : {}),
      ...(call.approvalId ? { approvalId: call.approvalId } : {}),
      ...(call.secretRequestId ? { secretRequestId: call.secretRequestId } : {}),
      ...(call.approvalRules?.length ? { approvalRules: call.approvalRules } : {}),
      ...(call.unasked ? { approvalsLevel: "never" } : {}),
      ...(call.asked ? { asked: call.asked } : {}),
      ...(call.about && !call.confidential ? { about: call.about } : {}),
      ...(call.personalOf ? { personalOf: call.personalOf } : {}),
      ...(call.trace ? { trace: call.trace } : {}),
    },
    runId: call.runId,
    channelId: call.channelId,
    onBehalfOfUserId: call.authority?.personId ?? null,
    outcome: call.outcome,
  }).catch(() => {});
}

/** The same refusal this many times in a day, in two runs or more, is a wall, not a hiccup. */
export const REPEATED_FAILURE_TIMES = 3;
/** Adds to the row of a call that waits for `card`, once it was written. */
export const noteOnPendingCall = (
  db: Executor,
  card: { id: string; orgId: string; runId: string | null },
  details: Record<string, unknown>,
) =>
  db
    .update(auditLog)
    .set({ details: sql`${auditLog.details} || ${JSON.stringify(details)}::jsonb` })
    .where(
      and(
        eq(auditLog.orgId, card.orgId),
        eq(auditLog.runId, card.runId ?? ""),
        eq(auditLog.action, TOOL_CALL),
        sql`${auditLog.details} ->> 'approvalId' = ${card.id}`,
      ),
    );

/**
 * A refusal's words with what changes between two of the same (ids, long numbers) taken out, cut to their start: two
 * calls refused for the same reason say the same here. Status codes stay. Over a SQL text.
 */
export const failureFingerprintSql = (text: SQL) =>
  sql`left(regexp_replace(coalesce(${text}, ''), '[0-9a-f]{8,}(-[0-9a-f]{4,})*|[0-9]{4,}', '', 'gi'), 120)`;
/**
 * Words that say access is missing (401/403, permission, scope, forbidden), not a hiccup that passes by itself (a
 * server error, a rate limit, a timeout, a dropped connection) nor a wrong input (404, a missing field). Over a SQL text.
 */
export const accessRefusalSql = (text: SQL) =>
  sql`(coalesce(${text}, '') ~* '(\\m40[13]\\M|unauthori[sz]ed|forbidden|permission|not allowed|access denied|denied|scope|refused)'
    and coalesce(${text}, '') !~* '(time[ds]? ?out|rate.?limit|too many requests|\\m5[0-9][0-9]\\M|connection refused|econnrefused|temporar|try again)')`;

/**
 * What a run is told beside a connected app's refusal of a call the workspace's agents already had refused at least
 * twice today, in another run, with the same input and words: it won't change by retrying or by a teammate trying,
 * so it says so once and goes on. Only for access refusals (`accessRefusalSql`) in the workspace's shared connections:
 * in a person's own one a teammate's account may have the access. Null: nothing repeated, or a confidential run's
 * (its rows keep no reason). Read only on a failure, over the workspace's day of audit rows.
 */
export async function repeatedFailureNote(
  db: Executor,
  call: { orgId: string; runId: string | null; tool: string; input: Record<string, unknown>; reason: string },
): Promise<string | null> {
  const reason = sql`${cutText(masked(call.reason), MAX_STRING)}::text`;
  const [row] = rowsOf<{ n: number; runs: number; agents: number }>(
    await db.execute(sql`select count(*)::int as n,
        count(distinct a.run_id) filter (where a.run_id is distinct from ${call.runId}::uuid)::int as runs,
        count(distinct a.actor_id)::int as agents
      from ${auditLog} a
      where ${accessRefusalSql(reason)}
        and a.org_id = ${call.orgId} and a.action = ${TOOL_CALL} and a.target_type = 'tool' and a.target_id = ${call.tool}
        and a.outcome in ('failed', 'refused') and a.created_at > now() - interval '1 day'
        and a.details->>'personalOf' is null
        and a.details->'input' = ${JSON.stringify(auditInput(call.input))}::jsonb
        and ${failureFingerprintSql(sql`a.details->>'reason'`)} = ${failureFingerprintSql(reason)}`),
  );
  if (!row || row.n + 1 < REPEATED_FAILURE_TIMES || row.runs < 1) return null;
  const who = row.agents > 1 ? "you and teammates" : "you";
  return `This same call was refused the same way ${row.n + 1} times in the last day here (${who}, in ${row.runs + 1} runs): retrying won't change it, and neither will a teammate trying for you. Don't retry it and don't ask a teammate to. Say once what you couldn't get and who can give it, then go on without it.`;
}

// ── Reading it ────────────────────────────────────────────────────────────

/**
 * The tools of someone else's own connection a run called (`personalOf` other than `actorId`): a run's steps keep
 * their name only, as this log keeps only that the call happened.
 */
export async function othersPersonalTools(db: Database, orgId: string, runId: string, actorId: string) {
  const rows = await db
    .selectDistinct({ tool: auditLog.targetId })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.orgId, orgId),
        eq(auditLog.runId, runId),
        eq(auditLog.action, TOOL_CALL),
        sql`${auditLog.details} ->> 'personalOf' <> ${actorId}`,
      ),
    );
  return new Set(rows.flatMap((r) => (r.tool ? [r.tool] : [])));
}

/**
 * Rows a tool writes about itself while the gateway records the same call (`tool.call`): the reader leaves
 * them out so one action is one row. They stay in the table for whoever reads it raw.
 */
const TOOL_CALL_ECHOES = [
  "message.posted_elsewhere",
  "message.sent_dm",
  "call.agent_rang",
  "secret.requested",
  "desktop.app_opened",
  "desktop.file_opened",
];
/** A mailbox tool's own rows (`mail.sent`, `mail.archive`…), echoes too. */
const MAIL_ECHO = "mail.%";

export type AuditActorType = "person" | "agent" | "system";

export interface AuditFilter {
  actorType?: AuditActorType;
  /** An agent's or a person's id. */
  actorId?: string;
  /** An agent's id: what it did, and what people applied from its cards (`details.via`). */
  via?: string;
  /** Any of these endings (`refused` and `failed` together: what went wrong). */
  outcome?: schema.AuditOutcome[];
  /** Only calls whose approval nobody has answered yet. */
  waiting?: boolean;
  /** `tool`: agents' tool calls only; `change`: everything else. */
  kind?: "tool" | "change";
  /** Rows older than this id (ids grow with time): the next page. */
  before?: string;
  limit?: number;
}

export interface AuditRow {
  id: string;
  at: string;
  actor: { type: AuditActorType; id: string | null; name: string | null };
  action: string;
  target: { type: string; id: string | null };
  details: Record<string, unknown>;
  runId: string | null;
  channelId: string | null;
  /** Where it happened; null when there is no conversation or it was deleted. */
  channel: { id: string; name: string; kind: schema.ChannelKind } | null;
  onBehalfOf: { id: string; name: string | null } | null;
  outcome: schema.AuditOutcome | null;
  /** The approval a call waited for (or ran after), as it stands now: a `pending` row may be decided since. */
  approval: { id: string; status: string; decidedBy: { id: string; name: string | null } | null } | null;
  /** The secret a call waited for, as it stands now (`pending`, `delivered`, `declined`, `expired`, `canceled`). */
  secret: { id: string; status: (typeof schema.secretRequestStatusEnum.enumValues)[number] } | null;
}

export const AUDIT_PAGE = 50;
export const AUDIT_PAGE_MAX = 200;

/** Without the server's own numbers on its cards (`context/asked-measure.ts`), which tell a workspace nothing. */
const unmeasured = ({ measured: _, ...details }: Record<string, unknown>) => details;

/** Tools whose input names a task or a wiki page. */
const CONTENT_TOOLS = /^(create_issue|update_issue|comment_issue|create_wiki_page|update_wiki_page|link_to_wiki)$/;

type AuditLogRow = typeof auditLog.$inferSelect;

/** The task or wiki page a row is about, when it says. */
function subjectOf(r: AuditLogRow): ToolCallSubject | null {
  if (r.action === TOOL_CALL) return (r.details.about as ToolCallSubject | undefined) ?? null;
  return r.targetId && (r.targetType === "issue" || r.targetType === "wiki_page")
    ? { type: r.targetType, id: r.targetId }
    : null;
}

/**
 * The rows that keep their title from this reader (ADR 0151). Administrators see everything; `view_audit` given to
 * anyone else shows a task's or a page's title only to who sees it. A tool call that doesn't say what it wrote (from
 * before it did, or one that failed) goes by its conversation: who doesn't read it doesn't get what was typed there.
 */
async function hiddenFrom(db: Database, orgId: string, userId: string, rows: AuditLogRow[]) {
  const subjects = rows.map((r) => [r, subjectOf(r)] as const);
  const ids = (type: ToolCallSubject["type"]) => subjects.flatMap(([, s]) => (s?.type === type ? [s.id] : []));
  const issueIds = ids("issue");
  const unnamed = rows.filter((r) => r.action === TOOL_CALL && CONTENT_TOOLS.test(r.targetId ?? "") && !subjectOf(r));
  const places = [...new Set(unnamed.flatMap((r) => (r.channelId ? [r.channelId] : [])))];
  const [seenIssues, seenPages, read, open] = await Promise.all([
    issueIds.length
      ? db
          .select({ id: issues.id })
          .from(issues)
          .where(and(inArray(issues.id, issueIds), taskSeenSql("issues", sql`${userId}::text`)))
      : Promise.resolve([]),
    visibleWikiPageIds(db, userId, ids("wiki_page")),
    readableChannelIds(db, orgId, userId, places),
    places.length
      ? db
          .select({ id: channels.id })
          .from(channels)
          .where(and(inArray(channels.id, places), eq(channels.kind, "channel"), eq(channels.visibility, "public")))
      : Promise.resolve([]),
  ]);
  const seen = new Set([...seenIssues.map((i) => i.id), ...seenPages]);
  const publicPlaces = new Set(open.map((c) => c.id));
  const hidden = new Set<string>();
  for (const [r, s] of subjects) {
    if (
      s
        ? !seen.has(s.id)
        : unnamed.includes(r) && !(r.channelId && (read.has(r.channelId) || publicPlaces.has(r.channelId)))
    )
      hidden.add(r.id);
  }
  return hidden;
}

/** Rows that carry a custom server's address: `view_audit` is not `manage_connectors`, so it leaves as its origin. */
const CUSTOM_SERVER_ACTIONS: readonly string[] = ["connector.custom_connected", "connector.custom_reconnected"];

/**
 * What a change keeps of a computer (`machine.paired`, `machine.connected`, `machine.reconnected`,
 * `device.join_denied`) or of the device someone signed in on (`auth.signed_in_other_device`). By name, so another
 * action that keeps one is covered too.
 */
const COMPUTER_DETAILS: readonly string[] = ["hostname", "os", "arch", "ip", "location"];
const withoutComputer = (details: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(details).filter(([k]) => !COMPUTER_DETAILS.includes(k)));

/**
 * The rows that keep those from this reader, as `listDevices` and `listMachines` do (ADR 0025): `view_audit` is not
 * `configure`, so without it only a row's actor and the computer's owner read them.
 */
async function othersComputers(db: Database, orgId: string, userId: string, rows: AuditLogRow[]) {
  const told = rows.filter(
    (r) => r.action !== TOOL_CALL && r.actorId !== userId && COMPUTER_DETAILS.some((k) => k in r.details),
  );
  const ids = told.flatMap((r) => (r.targetType === "machine" && r.targetId ? [r.targetId] : []));
  const own = ids.length
    ? await db
        .select({ id: machines.id })
        .from(machines)
        .where(and(eq(machines.orgId, orgId), inArray(machines.id, ids), eq(machines.pairedByUserId, userId)))
    : [];
  return new Set(told.filter((r) => !own.some((m) => m.id === r.targetId)).map((r) => r.id));
}

/**
 * What a line about someone else's own connection (`personalOf`) keeps for anyone else: its name as others read it
 * (written so, `auditLabel`) and what a save says of the team's, never its tools, their levels or descriptions.
 */
const OTHERS_KEEP: readonly string[] = [
  ...["label", "connection", "from", "to", "level", "connector", "connectionId", "personal", "agentId"],
  ...["all", "connectors", "scopes", "allow", "deny"],
];
const othersOwn = (details: Record<string, unknown>, actorId: string) =>
  typeof details.personalOf === "string" && details.personalOf !== actorId
    ? Object.fromEntries(Object.entries(details).filter(([k]) => OTHERS_KEEP.includes(k)))
    : details;

/**
 * The org's audit log, newest first, for who holds `view_audit`: what people
 * changed and what agents did, with names (an agent or person since removed
 * keeps its id and a null name).
 */
export async function listAudit(
  db: Database,
  actorId: string,
  orgId: string,
  filter: AuditFilter = {},
): Promise<{ rows: AuditRow[]; next: string | null }> {
  const membership = await requirePermission(db, actorId, orgId, "view_audit");
  const limit = Math.min(Math.max(filter.limit ?? AUDIT_PAGE, 1), AUDIT_PAGE_MAX);
  const found = await db
    .select()
    .from(auditLog)
    .where(
      and(
        eq(auditLog.orgId, orgId),
        filter.actorType ? eq(auditLog.actorType, filter.actorType) : undefined,
        filter.actorId ? eq(auditLog.actorId, filter.actorId) : undefined,
        filter.via
          ? or(
              and(eq(auditLog.actorType, "agent"), eq(auditLog.actorId, filter.via)),
              sql`${auditLog.details}->>'via' = ${filter.via}`,
            )
          : undefined,
        filter.outcome?.length ? inArray(auditLog.outcome, filter.outcome) : undefined,
        filter.waiting
          ? and(
              eq(auditLog.outcome, "pending"),
              sql`(exists (select 1 from ${approvals} where ${approvals.orgId} = ${auditLog.orgId}
                and ${approvals.id}::text = ${auditLog.details}->>'approvalId' and ${approvals.status} = 'pending')
              or exists (select 1 from ${secretRequests} where ${secretRequests.orgId} = ${auditLog.orgId}
                and ${secretRequests.id}::text = ${auditLog.details}->>'secretRequestId'
                and ${secretRequests.status} = 'pending'))`,
            )
          : undefined,
        sql`not (${auditLog.actorType} = 'agent' and (${inArray(auditLog.action, TOOL_CALL_ECHOES)}
          or ${auditLog.action} like ${MAIL_ECHO}))`,
        filter.kind === "tool" ? eq(auditLog.action, TOOL_CALL) : undefined,
        filter.kind === "change" ? ne(auditLog.action, TOOL_CALL) : undefined,
        filter.before ? lt(auditLog.id, filter.before) : undefined,
      ),
    )
    .orderBy(desc(auditLog.id))
    .limit(limit + 1);
  const page = found.slice(0, limit);
  const hidden = can(membership, "administrator") ? new Set<string>() : await hiddenFrom(db, orgId, actorId, page);
  // A call in someone else's personal connection keeps only that it happened, for admins too.
  for (const r of page)
    if (r.action === TOOL_CALL && typeof r.details.personalOf === "string" && r.details.personalOf !== actorId)
      hidden.add(r.id);
  const undetailed = can(membership, "configure") ? new Set<string>() : await othersComputers(db, orgId, actorId, page);

  const approvalOf = (r: (typeof page)[number]) =>
    typeof r.details.approvalId === "string" ? r.details.approvalId : null;
  const secretOf = (r: (typeof page)[number]) =>
    typeof r.details.secretRequestId === "string" ? r.details.secretRequestId : null;
  const ids = (of: (r: (typeof page)[number]) => string | null) => [
    ...new Set(page.map(of).filter((id): id is string => Boolean(id))),
  ];
  const approvalIds = ids(approvalOf);
  const secretIds = ids(secretOf);
  const channelIds = ids((r) => r.channelId);
  const [approvalRows, secretRows, channelRows] = await Promise.all([
    approvalIds.length
      ? db
          .select({ id: approvals.id, status: approvals.status, decidedBy: approvals.decidedByUserId })
          .from(approvals)
          .where(and(eq(approvals.orgId, orgId), inArray(approvals.id, approvalIds)))
      : Promise.resolve([]),
    secretIds.length
      ? db
          .select({ id: secretRequests.id, status: secretRequests.status })
          .from(secretRequests)
          .where(and(eq(secretRequests.orgId, orgId), inArray(secretRequests.id, secretIds)))
      : Promise.resolve([]),
    channelIds.length
      ? db
          .select({ id: channels.id, name: channels.name, kind: channels.kind })
          .from(channels)
          .where(and(eq(channels.orgId, orgId), inArray(channels.id, channelIds)))
      : Promise.resolve([]),
  ]);
  const approvalById = new Map(approvalRows.map((a) => [a.id, a]));
  const secretById = new Map(secretRows.map((s) => [s.id, s]));
  const channelById = new Map(channelRows.map((c) => [c.id, c]));

  const agentIds = new Set<string>();
  const userIds = new Set<string>();
  for (const r of page) {
    if (r.actorType === "agent" && r.actorId) agentIds.add(r.actorId);
    if (r.actorType === "person" && r.actorId) userIds.add(r.actorId);
    if (r.onBehalfOfUserId) userIds.add(r.onBehalfOfUserId);
  }
  for (const a of approvalRows) if (a.decidedBy) userIds.add(a.decidedBy);
  const [agentRows, userRows] = await Promise.all([
    agentIds.size
      ? db
          .select({ id: agents.id, name: agents.name })
          .from(agents)
          .where(and(eq(agents.orgId, orgId), inArray(agents.id, [...agentIds])))
      : Promise.resolve([]),
    userIds.size
      ? db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, [...userIds]))
      : Promise.resolve([]),
  ]);
  const agentName = new Map(agentRows.map((a) => [a.id, a.name]));
  const userName = new Map(userRows.map((u) => [u.id, u.name]));
  const nameOf = (type: string, id: string | null) =>
    id ? ((type === "agent" ? agentName.get(id) : type === "person" ? userName.get(id) : undefined) ?? null) : null;

  return {
    rows: page.map((r) => ({
      id: r.id,
      at: r.createdAt.toISOString(),
      actor: { type: r.actorType as AuditActorType, id: r.actorId, name: nameOf(r.actorType, r.actorId) },
      action: r.action,
      target: { type: r.targetType, id: r.targetId },
      // A tool call's input was cleaned when it was written; the rest (a server's address, a database's
      // host…) is cleaned here, as it leaves.
      details: hidden.has(r.id)
        ? r.action === TOOL_CALL
          ? { kind: r.details.kind, behind: r.details.behind, input: {} }
          : {}
        : r.action === TOOL_CALL
          ? unmeasured(r.details)
          : auditInput(
              !CUSTOM_SERVER_ACTIONS.includes(r.action)
                ? othersOwn(undetailed.has(r.id) ? withoutComputer(r.details) : r.details, actorId)
                : r.details.personal === true && r.actorId !== actorId
                  ? // Someone else's own server: its address and account stay theirs, as on the lists.
                    {
                      ...r.details,
                      serverUrl: "",
                      account: null,
                      label: othersLabel(
                        String(r.details.label ?? ""),
                        typeof r.details.account === "string" ? r.details.account : null,
                      ),
                    }
                  : typeof r.details.serverUrl === "string"
                    ? { ...r.details, serverUrl: serverUrlShown(r.details.serverUrl) }
                    : r.details,
            ),
      runId: r.runId,
      channelId: r.channelId,
      channel: (r.channelId && (channelById.get(r.channelId) as AuditRow["channel"])) || null,
      onBehalfOf: r.onBehalfOfUserId
        ? { id: r.onBehalfOfUserId, name: userName.get(r.onBehalfOfUserId) ?? null }
        : null,
      outcome: r.outcome ?? null,
      approval: (() => {
        const a = approvalById.get(approvalOf(r) ?? "");
        if (!a) return null;
        return {
          id: a.id,
          status: a.status,
          decidedBy: a.decidedBy ? { id: a.decidedBy, name: userName.get(a.decidedBy) ?? null } : null,
        };
      })(),
      secret: secretById.get(secretOf(r) ?? "") ?? null,
    })),
    next: found.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}
