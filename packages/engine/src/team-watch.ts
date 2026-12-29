import {
  and,
  type Database,
  desc,
  type Executor,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  not,
  rowsOf,
  type SQL,
  schema,
  sql,
} from "@agenteschat/db";
import { serverText } from "@agenteschat/i18n";
import { formatList } from "@agenteschat/i18n/format";
import type { AppLocale } from "@agenteschat/i18n/locale";
import { TOOL_CALL } from "./agent-audit";
import type { Agent } from "./agents";
import { type AccountNameRow, accountDisplayName } from "./ai-accounts/name";
import { agentAiState, backgroundAiState } from "./ai-status";
import { postApprovalsDigest } from "./approvals-digest";
import { agentOwnerIds, canTalkTo, managesAgentSql, speakerFor } from "./audience";
import type { JobDeps } from "./jobs";
import {
  inboxVisible,
  type NotificationDeps,
  type NotificationKind,
  type NotificationSource,
  notify,
  remindNotifications,
  resolveNotifications,
  rewriteNotification,
} from "./notifications";
import { can, getMembership, type Membership } from "./organizations";
import { enqueue } from "./outbox";
import { maySql, type RolePermission } from "./permissions";
import { personLocale } from "./requester";
import { defineLodiLane, liveLodiSwitches } from "./right-hand-lane";
import { knownZoneNames, knownZonesSql, lodiPrefsSql, zoneSql } from "./right-hand-prefs";
import { lodiFor, lodiSwitches, postFromLodi, saidKey, saidOnce } from "./right-hand-proactive";
import { lastGoodRun, outsideRoutineFailure, routineResumeKey } from "./routine-ledger";
import { ROUTINE_FATIGUE_LIMIT } from "./routine-state";
import { resumeRoutineBySystem } from "./routines";
import { agentsOn, openOrg } from "./standing";
import { FRICTION_CAUSES, frictionProblems } from "./team-friction";
import { answeredSql } from "./team-week";
import {
  agentBudgetState,
  DEFAULT_AGENT_BUDGET_NANO_USD,
  effectiveAgentBudget,
  monthStartUtc,
  budgetPeriodOf as periodOf,
} from "./usage";

/**
 * "Cuidar da equipe": the right hand looks for what stops the team and acts. It calls no model.
 *
 * - It fixes what is safe by itself, silently (the audit log says so): a scheduled routine that paused itself as
 *   `failing` for causes outside it is resumed once those passed (`resumeCleared`), and a routine's first failure for
 *   such a cause gets one more try before anyone is told (`routine-ledger.ts`).
 * - It tells the one person who can fix the rest, through "Esperando você" (`team_watch`), once, with the cause and
 *   the one way out: an AI sign-in that ended, an app, a mailbox or a database to reconnect, a budget used up or
 *   about to be, a computer gone while agents wait for it (`tellProblems`), and where the team trips over itself
 *   (`team-friction.ts`: an app refusing agents the same access, approvals always given, an archive's stopped
 *   dashboards, a plan's limit holding several agents). Those come as plain rows, which ring no device, and have their
 *   own daily limit: they never hold back a row about something broken.
 * - An AI sign-in that ended (a plan's or a computer's own CLI's) is told whatever the switch says and with no right
 *   hand (ADR 0177 addendum): an agent nobody messages would otherwise stay broken without a word. A plan's is told at
 *   once (`queueTeamWatch` when it signs out), and a Claude token that is about to end is told ahead of time.
 * - It reminds a person, once a day and never twice of the same thing, of what they left unread there for hours
 *   (`remindUnread`).
 * - It tells a person whose messages in a channel with a responsible agent got no answer twice in a day why, in one
 *   line in their DM with it, with a card that opens where the fix is (`tellNoReply`, cause `no_reply`).
 *
 * What was already old when it first looked (`OLD_NEWS_MS`) is nobody's news: it is neither told nor reminded of, so
 * the day it starts in a workspace is as quiet as any other.
 *
 * The contract with the rest of the server is `teamWatchLane` below: the server reads the jobs, the sweep and the
 * switch from it, so nothing else is wired by hand.
 * - `enqueueTeamWatches` runs on the worker's `rightHand` tick, every 10 minutes, for every workspace at once. It
 *   queues `TEAM_WATCH_JOB` (payload `{}`, the organization on the job) only for open workspaces that have the right
 *   hand, whose `organization_settings.team_watch` is on (no row counts as on) and that have something the job would
 *   act on: every 10 minutes while something is new, every hour while it only stands.
 * - `runTeamWatch` is that job. It reads the switch again and may run twice: every step is once-only by a key. With
 *   the switch off it closes the rows it had open.
 */

export const TEAM_WATCH_JOB = "team_watch.check";

/** What it tells, by cause (`latest.reason`, worded by `notifications.teamWatch.<cause>`). */
export const TEAM_WATCH_CAUSES = [
  "sign_in",
  "sign_in_soon",
  "sign_in_hold",
  "connector",
  "mailbox",
  "database",
  "budget_out",
  "budget_low",
  "computer",
  ...FRICTION_CAUSES,
] as const;
export type TeamWatchCause = (typeof TEAM_WATCH_CAUSES)[number];

const FRICTION: ReadonlySet<TeamWatchCause> = new Set<TeamWatchCause>(FRICTION_CAUSES);
/** A team watch row about the team rubbing (`FRICTION_CAUSES`), as its `latest.reason` says. */
const frictionRow = sql`coalesce(${schema.notifications.latest}->>'reason' in (${sql.join(
  FRICTION_CAUSES.map((c) => sql`${c}`),
  sql`, `,
)}), false)`;
/** Causes told as a plain row that rings no device. */
const QUIET_CAUSES: ReadonlySet<TeamWatchCause> = new Set<TeamWatchCause>(["budget_low", ...FRICTION_CAUSES]);

/**
 * A computer's own sign-in, an app or a mailbox is told once it stayed wrong this long: a blip tells nobody. Counted
 * from when the sign-in was first reported out, and from the last change of an app's or a mailbox's row. A plan's
 * sign-in needs none: the runner says signed out only on a conclusive look (`statusUnknown` otherwise).
 */
export const TELL_GRACE_MS = 20 * 60_000;
/**
 * How long `claude setup-token`'s token lasts from when it was made (Claude Code documents it as valid for one year),
 * and how long before that its owner is told. The CLI's own sign-in keeps no end date anywhere the runner could read
 * without the secret (its files hold only the access token's, renewed by itself every few hours).
 */
export const SETUP_TOKEN_LIFE_MS = 365 * 24 * 3600_000;
export const SIGN_IN_SOON_MS = 3 * 24 * 3600_000;
/** A brought computer is told once it has been gone this long with work waiting for it. */
export const OFFLINE_GRACE_MS = 30 * 60_000;
/** The share of a month's budget from which it is "about to end", when the month's pace would end it early. */
export const BUDGET_LOW_RATIO = 0.8;
/** New rows a person gets from it in a day, whatever is wrong. */
export const TEAM_WATCH_DAILY_ROWS = 3;
/** How many things a row names. The rest are counted. */
const MAX_NAMES = 3;
const DAY_MS = 24 * 3600_000;
/** A paused routine is looked at from this long after its pause (an outage needs time to pass) and for a day. */
export const ROUTINE_RESUME_AFTER_MS = 30 * 60_000;
const RESUME_WITHIN_MS = DAY_MS;
/** What began or moved within this long is looked at every 10 minutes. What only stands as it was, every hour. */
const NEW_FOR_MS = DAY_MS;
const WINDOW_MS = 10 * 60_000;
const WINDOWS_AN_HOUR = 6;
/** What waits on a person unread this long is reminded once, in their daytime. */
export const UNANSWERED_MS = 4 * 3600_000;
const DAY_STARTS = 9;
const DAY_ENDS = 18;
/** The asks it reminds of: what blocks an agent until this person answers. */
const REMINDED_KINDS: NotificationKind[] = ["approval", "agent_question", "secret_request"];
/**
 * Something wrong, or an ask left unread, for longer than this before it was ever told or reminded of is left alone.
 * A budget is not read by it: it is told for the month it is in.
 */
export const OLD_NEWS_MS = 7 * DAY_MS;

const {
  agentBudgetPeriods,
  agentRuns,
  agents,
  channelMembers,
  channels,
  connectorConnections,
  dbConnections,
  machines,
  mailAccounts,
  notifications,
  organizationSettings,
  outbox,
  routineRuns,
  routines,
  routingDecisions,
} = schema;

// ── The sweep ─────────────────────────────────────────────────────────────────

/** The coding CLIs whose computer's own sign-in it reads, each with the brain that thinks with it (`k`). */
const OWN_SIGN_INS = sql`(values ('claude', 'claude_code'), ('codex', 'codex')) as k(cli, brain)`;
/** When `k`'s own sign-in on `machines m` was first reported out (`stampSignOuts`). */
const ownOutSince = sql`(m.executors->k.cli->>'outSince')::timestamptz`;
/**
 * `machines m` up lately (an offline one keeps its last word, which nobody can check) whose own sign-in of `k` is out
 * while a live agent thinks there with it, with no account of its own.
 */
const ownSignInOut = (at: SQL) => sql`m.kind in ('connected', 'managed') and m.deleted_at is null
  and m.last_seen_at > (${at} - make_interval(secs => ${OFFLINE_GRACE_MS / 1000}))
  and m.executors->k.cli->>'loggedIn' = 'false' and m.executors->k.cli->>'outSince' is not null
  and exists (select 1 from agents a where a.org_id = m.org_id and a.machine_id = m.id and a.brain = k.brain
    and a.brain_account_id is null and a.builtin is null and a.archived_at is null and a.deleted_at is null)`;

/** `machine_accounts ma` thought with: for all its owner's agents there, or by an agent of the team. */
const planInUse = sql`(ma.shared or exists (select 1 from agents a where a.org_id = ma.org_id
  and a.brain_account_id = ma.id and a.archived_at is null))`;
/**
 * `ma` can't think: signed out, or its status can't be read while its turns are refused for their sign-in since it
 * last worked (a status check that keeps failing).
 */
const planOut = sql`(ma.status = 'signed_out' or (ma.status = 'active' and ma.status_unknown
  and ma.last_failure_cause = 'auth_rejected'
  and ma.last_failure_at > coalesce(ma.last_success_at, ma.signed_in_at, ma.created_at)))`;
/** `ma` is held by its provider (`provider_hold`) and still signed in: a signed-out one is told as `sign_in`. */
const planHeld = sql`(ma.provider_hold is not null and ma.status = 'active' and not ${planOut})`;
/** Since when `ma` is held. */
const heldSince = sql`(ma.provider_hold->>'at')::timestamptz`;
/** Since when `ma` is in its state: its last sign-in or turn (a usage report rewrites the row, not these). */
const planSince = sql`greatest(ma.created_at, ma.signed_in_at, ma.last_used_at, ma.last_success_at)`;
/** When `ma`'s `claude setup-token` token ends (`SETUP_TOKEN_LIFE_MS`). */
const tokenEnds = sql`(coalesce(ma.signed_in_at, ma.created_at) + make_interval(secs => ${SETUP_TOKEN_LIFE_MS / 1000}))`;
/** `ma` signs in with a token that ends within `SIGN_IN_SOON_MS` of `at`, still signed in. */
const tokenEndsSoon = (at: SQL) => sql`ma.status = 'active' and ma.auth_method = 'setup_token'
  and ${tokenEnds} > ${at} and ${tokenEnds} < (${at} + make_interval(secs => ${SIGN_IN_SOON_MS / 1000}))`;

/** An ask left unread for hours and not reminded yet, over `notifications n`. */
const unreadAsk = (at: SQL) => sql`n.waiting and n.done_at is null and n.read_at is null
  and (n.snoozed_until is null or n.snoozed_until <= ${at})
  and n.kind in (${sql.join(
    REMINDED_KINDS.map((k) => sql`${k}`),
    sql`, `,
  )})
  and n.created_at < (${at} - make_interval(secs => ${UNANSWERED_MS / 1000}))
  and n.created_at > (${at} - make_interval(secs => ${OLD_NEWS_MS / 1000}))
  and n.latest->>'reminder' is null`;

/** The person's own clock (their zone, else the workspace's, else UTC), over `organization_members m` and settings `s`. */
const localClock = (at: SQL) =>
  sql`(${at} at time zone ${zoneSql(sql`m.timezone`, zoneSql(sql`s.timezone`, sql`'UTC'`))})`;
const daytime = (at: SQL) => sql`extract(hour from ${localClock(at)})::int between ${DAY_STARTS} and ${DAY_ENDS - 1}`;
const localDay = (at: SQL) => sql`to_char(${localClock(at)}, 'YYYY-MM-DD')`;
/** `saidOnce` key of a person's one reminder on their local day. */
const remindKey = (userId: string, day: string) => `team_watch.remind:${userId}:${day}`;

/** The share of the month gone, never zero: a budget's pace is what was spent over it. */
const monthShare = (now: Date) => {
  const start = monthStartUtc(now).getTime();
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return Math.max((now.getTime() - start) / (end - start), 0.001);
};

/**
 * Queues one check for each open workspace that has the right hand, "Cuidar da equipe" on and something the check
 * would act on: an open row of its own (to close once fixed), a problem as `problemsOf` reads it, a routine it may
 * resume, an ask to remind of today. A workspace with something new (`NEW_FOR_MS`) gets one check per 10-minute
 * window. One where everything only stands as it was, one an hour. With the switch off or the right hand gone, a check
 * every 10 minutes while a row of its own stays open (to close it), and for an AI sign-in that ended or is about to,
 * which is told whatever the switch says. Returns how many it queued.
 */
export async function enqueueTeamWatches(db: Database, now: Date = new Date()): Promise<number> {
  const at = sql`${now.toISOString()}::timestamptz`;
  const ago = (ms: number) => sql`(${at} - make_interval(secs => ${ms / 1000}))`;
  const isNew = (since: SQL) => sql`${since} > ${ago(NEW_FOR_MS)}`;
  const budget = sql`coalesce(a.monthly_budget_nano_usd, s.default_agent_budget_nano_usd,
    ${DEFAULT_AGENT_BUDGET_NANO_USD}::bigint)`;
  const lastSeen = sql`coalesce(mc.last_seen_at, mc.updated_at)`;
  const ownRows = sql`notifications n where n.org_id = organizations.id and n.kind = 'team_watch'
    and n.done_at is null`;
  const ownSignIn = {
    from: sql`machines m cross join ${OWN_SIGN_INS} where m.org_id = organizations.id and ${ownSignInOut(at)}
      and ${ownOutSince} < ${ago(TELL_GRACE_MS)}`,
    fresh: isNew(ownOutSince),
  };
  const planSignIn = {
    from: sql`machine_accounts ma where ma.org_id = organizations.id and ${planOut} and ${planInUse}`,
    fresh: isNew(planSince),
  };
  const planSoon = {
    from: sql`machine_accounts ma where ma.org_id = organizations.id and ${tokenEndsSoon(at)} and ${planInUse}`,
    fresh: isNew(sql`(${tokenEnds} - make_interval(secs => ${SIGN_IN_SOON_MS / 1000}))`),
  };
  const planHold = {
    from: sql`machine_accounts ma where ma.org_id = organizations.id and ${planHeld} and ${planInUse}`,
    fresh: isNew(heldSince),
  };
  // Told whatever the switch says and with no right hand (`TeamWatchProblem.always`).
  const always = [ownSignIn, planSignIn, planSoon, planHold];
  // What there is to look at, each as rows under the workspace, and which of them are new. The conditions are the
  // check's own (`problemsOf`, `resumeCleared`, `remindUnread`): a row here that the check would pass over costs a
  // job each time.
  const reasons: { from: SQL; fresh?: SQL }[] = [
    { from: ownRows, fresh: isNew(sql`n.updated_at`) },
    ...always,
    {
      from: sql`connector_connections c where c.org_id = organizations.id and c.status = 'needs_reconnect'
        and c.revoked_at is null and c.updated_at < ${ago(TELL_GRACE_MS)}`,
      fresh: isNew(sql`c.updated_at`),
    },
    {
      from: sql`mail_accounts ml where ml.org_id = organizations.id and ml.status = 'needs_reconnect'
        and ml.revoked_at is null and ml.created_by_user_id is not null and ml.updated_at < ${ago(TELL_GRACE_MS)}`,
      fresh: isNew(sql`ml.updated_at`),
    },
    {
      from: sql`db_connections d where d.org_id = organizations.id and d.status = 'needs_reconnect'
        and d.revoked_at is null`,
      fresh: isNew(sql`d.updated_at`),
    },
    {
      from: sql`machines mc where mc.org_id = organizations.id and mc.kind = 'connected' and mc.deleted_at is null
        and ${lastSeen} < ${ago(OFFLINE_GRACE_MS)}
        and exists (select 1 from agent_runs r where r.waiting_machine_id = mc.id)`,
      fresh: isNew(lastSeen),
    },
    {
      from: sql`agent_budget_periods b join agents a on a.id = b.agent_id
        where b.org_id = organizations.id and b.period_start = ${periodOf(now)}::date and a.archived_at is null
          and ${budget} > 0 and (b.spent_nano_usd >= ${budget}
            or (b.spent_nano_usd >= ${BUDGET_LOW_RATIO}::numeric * ${budget}
              and b.spent_nano_usd > ${monthShare(now)}::float8 * ${budget}))`,
    },
    {
      from: sql`routines rt where rt.org_id = organizations.id and not rt.active and rt.paused_reason = 'failing'
        and rt.trigger_type = 'schedule' and rt.deleted_at is null
        and rt.target->>'type' is distinct from 'widget'
        and rt.updated_at < ${ago(ROUTINE_RESUME_AFTER_MS)} and rt.updated_at > ${ago(RESUME_WITHIN_MS)}`,
    },
    {
      // A person's message nobody was given to, just now, in a channel with a responsible agent (`tellNoReply`).
      // Hourly: a day's pattern told an hour later is as useful, and room talk nobody routes is common.
      from: sql`routing_decisions rd join channels c on c.id = rd.channel_id
        where rd.org_id = organizations.id and rd.created_at > ${ago(WINDOW_MS * WINDOWS_AN_HOUR)}
          and cardinality(rd.selected_agent_ids) = 0 and c.lead_agent_id is not null`,
    },
    // The team rubbing (`team-friction.ts`), read at the hour's look: a connected app's refusal or an approved
    // action in the last hour, a plan's limit holding agents now, and a week after an archive stopped an agent's
    // dashboard routines.
    {
      from: sql`audit_log al where al.org_id = organizations.id and al.created_at > ${ago(WINDOW_MS * WINDOWS_AN_HOUR)}
        and al.action = ${TOOL_CALL} and (al.outcome = 'refused' or al.outcome = 'failed' or al.details->>'approvalId' is not null)`,
    },
    {
      from: sql`agent_runs r where r.org_id = organizations.id and r.status = 'waiting_input'
        and coalesce(r.state, r.transcript)->'waitingForBrain'->>'code' = 'plan_limit'`,
    },
    {
      from: sql`routines rt join agents a on a.id = rt.agent_id where rt.org_id = organizations.id
        and rt.deleted_at is null and not rt.active and rt.paused_reason = 'agent_archived'
        and rt.target->>'type' = 'widget' and a.archived_at > ${ago(OLD_NEWS_MS)}`,
    },
    {
      // Nobody is reminded twice a day: the key is `saidKey(orgId, remindKey(userId, day))`, as `remindUnread` writes it.
      from: sql`notifications n join organization_members m on m.org_id = n.org_id and m.user_id = n.user_id
        where n.org_id = organizations.id and ${unreadAsk(at)} and ${daytime(at)}
          and not exists (select 1 from outbox ob where ob.dedupe_key = 'right_hand.said:' || n.org_id::text
            || ':team_watch.remind:' || n.user_id || ':' || ${localDay(at)})`,
      fresh: sql`true`,
    },
  ];
  // 2: something new. 1: only what stands. 0: nothing.
  const levelOf = (r: { from: SQL; fresh?: SQL }) =>
    sql`coalesce((select max(case when ${r.fresh ?? sql`false`} then 2 else 1 end) from ${r.from}), 0)`;
  const level = sql`greatest(${sql.join(reasons.map(levelOf), sql`, `)})`;
  const orgs = rowsOf<{ id: string; level: number }>(
    await db.execute(sql`with ${knownZonesSql(await knownZoneNames(db))}
      select t.id, t.level from (
        select organizations.id, case
          when coalesce(s.team_watch, true) and exists (select 1 from agents a where a.org_id = organizations.id
            and a.builtin = 'right_hand' and a.archived_at is null) then ${level}
          else greatest(case when exists (select 1 from ${ownRows}) then 2 else 0 end,
            ${sql.join(always.map(levelOf), sql`, `)})
          end as level
        from organizations
        left join organization_settings s on s.org_id = organizations.id
        where ${openOrg} and ${agentsOn}
      ) t where t.level > 0`),
  );
  if (orgs.length === 0) return 0;
  const window = Math.floor(now.getTime() / WINDOW_MS);
  const queued = await db
    .insert(outbox)
    .values(
      orgs.map((o) => ({
        orgId: o.id,
        kind: TEAM_WATCH_JOB,
        payload: {},
        dedupeKey: `${TEAM_WATCH_JOB}:${o.id}:${Number(o.level) > 1 ? window : window - (window % WINDOWS_AN_HOUR)}`,
        maxAttempts: 3,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: outbox.id });
  return queued.length;
}

// ── The job ───────────────────────────────────────────────────────────────────

/**
 * A look at the workspace now, before the sweep's next one: an AI sign-in just ended or was refused, which is told at
 * once, or came back, and what told it leaves. `key` names that event, so one event queues one look.
 */
export const queueTeamWatch = (db: Executor, orgId: string, key: string) =>
  enqueue(db, {
    orgId,
    kind: TEAM_WATCH_JOB,
    payload: {},
    dedupeKey: `${TEAM_WATCH_JOB}:${orgId}:${key}`,
    maxAttempts: 3,
  });

/**
 * One look at a workspace: what it may fix, what it tells, what it reminds of. With the switch off or the right hand
 * gone it closes the rows it had open (nobody is left with a notice that nothing will ever close) and tells only a
 * computer's own sign-in that ended (`TeamWatchProblem.always`).
 */
export async function runTeamWatch(deps: JobDeps, orgId: string, now: Date = new Date()): Promise<void> {
  const { db } = deps;
  const inbox: NotificationDeps = { db, pubsub: deps.pubsub, now: () => now };
  const lodi = (await lodiSwitches(db, orgId)).teamWatch ? await lodiFor(db, orgId) : null;
  if (!lodi) {
    // Only what is told whatever the switch says stays; the rest closes.
    await tellProblems(inbox, orgId, null, now);
    return;
  }
  await resumeCleared(deps, orgId, lodi, now);
  await tellProblems(inbox, orgId, lodi, now);
  await remindUnread(inbox, orgId, now);
  await tellNoReply(deps, orgId, now);
}

// ── Fixes ─────────────────────────────────────────────────────────────────────

/**
 * Scheduled routines that paused themselves as `failing`: one whose last failures were all for causes outside it
 * (`outsideRoutineFailure`) and whose agent can think now is resumed, once between two good runs. A routine that
 * fails for its own reasons, or pauses again after this, stays paused: its pause notice already told its people. A
 * widget's has one try of its own instead, late enough for a long outage to pass (`retryStoppedWidgets`).
 */
async function resumeCleared(deps: JobDeps, orgId: string, lodi: Agent, now: Date): Promise<number> {
  const { db } = deps;
  const paused = await db
    .select({ id: routines.id, agentId: routines.agentId })
    .from(routines)
    .where(
      and(
        eq(routines.orgId, orgId),
        eq(routines.active, false),
        eq(routines.pausedReason, "failing"),
        eq(routines.triggerType, "schedule"),
        isNull(routines.deletedAt),
        lt(routines.updatedAt, new Date(now.getTime() - ROUTINE_RESUME_AFTER_MS)),
        gt(routines.updatedAt, new Date(now.getTime() - RESUME_WITHIN_MS)),
        sql`${routines.target} ->> 'type' is distinct from 'widget'`,
      ),
    );
  let resumed = 0;
  for (const r of paused) {
    const lastGood = await lastGoodRun(db, r.id);
    const failures = await db
      .select({ code: routineRuns.code, error: agentRuns.error })
      .from(routineRuns)
      .leftJoin(agentRuns, eq(agentRuns.id, routineRuns.agentRunId))
      .where(
        and(
          eq(routineRuns.routineId, r.id),
          eq(routineRuns.status, "failed"),
          gt(routineRuns.finishedAt, new Date(lastGood)),
        ),
      )
      .orderBy(desc(routineRuns.finishedAt))
      .limit(ROUTINE_FATIGUE_LIMIT);
    if (failures.length < ROUTINE_FATIGUE_LIMIT || !failures.every((f) => outsideRoutineFailure(f.code, f.error)))
      continue;
    const [agent] = await db
      .select()
      .from(agents)
      .where(and(eq(agents.id, r.agentId), eq(agents.orgId, orgId), isNull(agents.archivedAt)));
    if (!agent) continue;
    const ai = await backgroundAiState({ db, gateway: deps.gateway, machines: deps.machines ?? null }, agent);
    // Not passed yet: looked at again on the next check, for a day.
    if (ai.state !== "ready") continue;
    if (!(await saidOnce(db, orgId, routineResumeKey(r.id, lastGood)))) continue;
    if (await resumeRoutineBySystem(deps, orgId, r.id, { type: "agent", id: lodi.id })) resumed++;
  }
  return resumed;
}

// ── Tells ─────────────────────────────────────────────────────────────────────

/** One thing wrong: what it is, which time it is wrong (`episode`), and who may fix it. */
export interface TeamWatchProblem {
  cause: TeamWatchCause;
  id: string;
  name: string;
  /**
   * The same thing wrong again later is another episode, told again. Read from what a write that leaves it as wrong
   * as it was cannot move, wherever its row keeps such a time.
   */
  episode: string;
  since: Date;
  /**
   * Wrong for long enough to tell, and not for so long that it is old news. One that is not opens no row and brings
   * none back unread.
   */
  ripe: boolean;
  /**
   * Whose it is to fix, when they still may (`needs`): one person, or several (an agent's owner role's holders, ADR
   * 0085, addendum of 2026-11-21), each told who may. Else the first person who may `orElse`, else nobody.
   */
  to: string | readonly string[] | null;
  needs?: RolePermission;
  orElse?: RolePermission;
  /**
   * The agent `id`'s own problem: with nobody it is theirs to fix, the first person who manages that agent
   * (`managesAgent`, ADR 0085 addendum of 2026-11-17) instead of `orElse`, so a private agent's news never reaches
   * who merely holds "Editar qualquer agente".
   */
  orElseManager?: true;
  /** Another kind's notice that says the same of this very thing (`saidElsewhere`). */
  elsewhere?: SQL;
  /** Told with the switch off or no right hand too. */
  always?: true;
  /** Its name in the row of the person `to` names alone, where that says more than `name` (an AI account's email). */
  ownName?: string;
  /** Its name in the person's language, where `name` is only its computer's. */
  label?: (locale: AppLocale) => string;
  /** What a row about it alone points at, where its `id` is no row's of its cause. */
  source?: NotificationSource;
}

/** A notice that names the agent: its actor, or one of the runs a `run_failed` row stands for. */
const namesAgent = (agentId: SQL | string) => sql`(${notifications.actors} @> jsonb_build_array(
    jsonb_build_object('type', 'agent', 'id', ${agentId}::text))
  or ${notifications.latest}->'failures' @> jsonb_build_array(jsonb_build_object('agentId', ${agentId}::text)))`;

/**
 * Notices of other kinds that already tell a person the same thing about the same object: with such a row of theirs
 * since the problem began, the right hand keeps none of its own. Each names its object, so one agent's notice never
 * hides another's problem.
 */
const saidElsewhere = {
  /** A run, a routine or a widget that could not go on for want of a sign-in, of an agent that thinks with this plan. */
  signIn: (orgId: string, accountId: string) =>
    sql`(${notifications.kind} in ('run_failed', 'routine_failed', 'widget_failed')
      and ${notifications.latest}->>'reason' = 'not_logged_in'
      and exists (select 1 from agents a where a.org_id = ${orgId} and a.brain_account_id = ${accountId}
        and ${namesAgent(sql`a.id`)}))`,
  /** The same, of an agent with no account of its own on that computer, thinking with that CLI. */
  ownSignIn: (orgId: string, machineId: string, brain: string) =>
    sql`(${notifications.kind} in ('run_failed', 'routine_failed', 'widget_failed')
      and ${notifications.latest}->>'reason' = 'not_logged_in'
      and exists (select 1 from agents a where a.org_id = ${orgId} and a.machine_id = ${machineId}
        and a.brain = ${brain} and a.brain_account_id is null and ${namesAgent(sql`a.id`)}))`,
  budget: (agentId: string) =>
    sql`((${notifications.kind} in ('run_failed', 'routine_failed', 'widget_failed')
        and ${notifications.latest}->>'reason' = 'budget_exceeded' and ${namesAgent(agentId)})
      or (${notifications.kind} = 'budget_paused' and ${notifications.source}->>'agentId' = ${agentId}))`,
  computer: (orgId: string, machineId: string) =>
    sql`((${notifications.kind} in ('routine_stalled', 'device.waiting')
        and ${notifications.source}->>'machineId' = ${machineId})
      or (${notifications.kind} = 'run_failed' and ${notifications.latest}->>'reason' = 'machine_offline'
        and exists (select 1 from agents a where a.org_id = ${orgId} and a.machine_id = ${machineId}
          and ${namesAgent(sql`a.id`)})))`,
};

/** Everything wrong in the workspace now, from stored rows only. */
async function problemsOf(db: Database, orgId: string, now: Date): Promise<TeamWatchProblem[]> {
  const stale = new Date(now.getTime() - TELL_GRACE_MS);
  const recent = (since: Date) => since.getTime() > now.getTime() - OLD_NEWS_MS;
  const out: TeamWatchProblem[] = [];
  const at = (d: Date) => String(d.getTime());

  // A plan's sign-in ended while an agent thinks with it, or a token of one ends soon: whose plan it is hears it, else
  // (they left) whoever may set the workspace up. Since its last sign-in or turn, not since its row last moved: every
  // usage report of its computer rewrites the row of a plan that is still signed out.
  const plans = rowsOf<AccountNameRow & { id: string; by: string | null; since: string; ends: string | null }>(
    await db.execute(sql`select ma.id, ma.kind, ma.label, ma.named, ma.provider, ma.plan, ma.email, ma.created_by as "ownerId",
        ma.created_by as by, ${planSince} as since,
        case when ${planOut} then null else ${tokenEnds} end as ends
      from machine_accounts ma
      where ma.org_id = ${orgId} and ${planInUse}
        and (${planOut} or ${tokenEndsSoon(sql`${now.toISOString()}::timestamptz`)})`),
  );
  for (const a of plans) {
    const since = new Date(a.since);
    // By its email only in its owner's own row (`ownName`): whoever else is told never reads it.
    const name = accountDisplayName(a);
    const ownName = accountDisplayName(a, a.by);
    out.push(
      a.ends
        ? {
            cause: "sign_in_soon",
            id: a.id,
            name,
            ownName,
            episode: at(new Date(a.ends)),
            since: new Date(new Date(a.ends).getTime() - SIGN_IN_SOON_MS),
            ripe: true,
            to: a.by,
            orElse: "configure",
            always: true,
          }
        : {
            cause: "sign_in",
            id: a.id,
            name,
            ownName,
            episode: at(since),
            since,
            ripe: recent(since),
            to: a.by,
            orElse: "configure",
            elsewhere: saidElsewhere.signIn(orgId, a.id),
            always: true,
          },
    );
  }

  // A plan its provider holds (on hold, restricted) while an agent thinks with it: whose plan it is and the owners of
  // the agents on it hear it, each able to do one of the ways out (appeal, or switch the agents to another account).
  const held = rowsOf<AccountNameRow & { id: string; by: string | null; since: string; owners: string[] | null }>(
    await db.execute(sql`select ma.id, ma.kind, ma.label, ma.named, ma.provider, ma.plan, ma.email, ma.created_by as "ownerId",
        ma.created_by as by, ${heldSince} as since,
        array(select distinct a.owner_user_id from agents a where a.org_id = ma.org_id and a.brain_account_id = ma.id
          and a.archived_at is null and a.owner_user_id is not null) as owners
      from machine_accounts ma
      where ma.org_id = ${orgId} and ${planHeld} and ${planInUse}`),
  );
  for (const a of held) {
    const since = new Date(a.since);
    out.push({
      cause: "sign_in_hold",
      id: a.id,
      name: accountDisplayName(a),
      ownName: accountDisplayName(a, a.by),
      episode: at(since),
      since,
      ripe: recent(since),
      to: [...new Set([...(a.by ? [a.by] : []), ...(a.owners ?? [])])],
      orElse: "configure",
      always: true,
    });
  }

  // A computer's own sign-in of a CLI, which an agent with no account of its own thinks with: its pairer hears it, else
  // whoever may set the workspace up (a managed computer has no pairer).
  const own = rowsOf<{
    id: string;
    name: string;
    by: string | null;
    cli: "claude" | "codex";
    brain: string;
    out: string;
  }>(
    await db.execute(sql`select m.id, m.name, m.paired_by_user_id as by, k.cli, k.brain, ${ownOutSince} as out
      from machines m cross join ${OWN_SIGN_INS}
      where m.org_id = ${orgId} and ${ownSignInOut(sql`${now.toISOString()}::timestamptz`)}`),
  );
  for (const m of own) {
    const since = new Date(m.out);
    out.push({
      cause: "sign_in",
      id: `${m.id}:${m.cli}`,
      name: m.name,
      label: (locale) =>
        serverText(locale, "notifications.teamWatch.ownSignIn", {
          cli: m.cli === "claude" ? "Claude Code" : "Codex",
          computer: m.name,
        }),
      episode: at(since),
      since,
      ripe: since < stale && recent(since),
      to: m.by,
      orElse: "configure",
      source: { machineId: m.id },
      elsewhere: saidElsewhere.ownSignIn(orgId, m.id, m.brain),
      always: true,
    });
  }

  // An app or a mailbox keeps no time of when it broke: its row's last change stands for it. A rename of one that
  // still needs reconnecting reads as a new episode.
  const connectors = await db
    .select({
      id: connectorConnections.id,
      name: connectorConnections.label,
      by: connectorConnections.createdByUserId,
      owner: connectorConnections.ownerUserId,
      since: connectorConnections.updatedAt,
    })
    .from(connectorConnections)
    .where(
      and(
        eq(connectorConnections.orgId, orgId),
        eq(connectorConnections.status, "needs_reconnect"),
        isNull(connectorConnections.revokedAt),
      ),
    );
  for (const { owner, ...c } of connectors)
    out.push({
      cause: "connector",
      ...c,
      episode: at(c.since),
      ripe: c.since < stale && recent(c.since),
      // A person's own connection is theirs alone to reconnect: nobody else hears of it, as a mailbox.
      ...(owner
        ? { to: owner }
        : { to: c.by, needs: "manage_connectors" as const, orElse: "manage_connectors" as const }),
    });

  // A mailbox is its owner's alone: nobody else hears of it, not even its address.
  const mailboxes = await db
    .select({
      id: mailAccounts.id,
      address: mailAccounts.address,
      label: mailAccounts.label,
      by: mailAccounts.createdByUserId,
      since: mailAccounts.updatedAt,
    })
    .from(mailAccounts)
    .where(
      and(eq(mailAccounts.orgId, orgId), eq(mailAccounts.status, "needs_reconnect"), isNull(mailAccounts.revokedAt)),
    );
  for (const m of mailboxes)
    out.push({
      cause: "mailbox",
      id: m.id,
      name: m.address || m.label,
      episode: at(m.since),
      since: m.since,
      ripe: m.since < stale && recent(m.since),
      to: m.by,
    });

  // A refused password does not heal by itself, and its row keeps no time of the refusal: told at the next look.
  const databases = await db
    .select({
      id: dbConnections.id,
      name: dbConnections.label,
      by: dbConnections.createdByUserId,
      since: dbConnections.updatedAt,
    })
    .from(dbConnections)
    .where(
      and(eq(dbConnections.orgId, orgId), eq(dbConnections.status, "needs_reconnect"), isNull(dbConnections.revokedAt)),
    );
  for (const d of databases)
    out.push({
      cause: "database",
      ...d,
      episode: at(d.since),
      ripe: recent(d.since),
      to: d.by,
      needs: "manage_connectors",
      orElse: "manage_connectors",
    });

  // A month's budget used up stops the agent. One at 80% is told only when the month's pace would end it early.
  const period = periodOf(now);
  const elapsed = monthShare(now);
  const [settings] = await db
    .select({ budget: organizationSettings.defaultAgentBudgetNanoUsd })
    .from(organizationSettings)
    .where(eq(organizationSettings.orgId, orgId));
  const spends = await db
    .select({
      id: agents.id,
      name: agents.name,
      ownerUserId: agents.ownerUserId,
      ownerRoleId: agents.ownerRoleId,
      budget: agents.monthlyBudgetNanoUsd,
      spent: agentBudgetPeriods.spentNanoUsd,
    })
    .from(agentBudgetPeriods)
    .innerJoin(agents, eq(agents.id, agentBudgetPeriods.agentId))
    .where(
      and(eq(agentBudgetPeriods.orgId, orgId), eq(agentBudgetPeriods.periodStart, period), isNull(agents.archivedAt)),
    );
  for (const a of spends) {
    const budget = a.budget ?? settings?.budget ?? DEFAULT_AGENT_BUDGET_NANO_USD;
    if (budget <= 0 || a.spent < BUDGET_LOW_RATIO * budget) continue;
    const usedUp = a.spent >= budget;
    if (!usedUp && a.spent / elapsed <= budget) continue;
    out.push({
      cause: usedUp ? "budget_out" : "budget_low",
      id: a.id,
      name: a.name,
      // Raised and used up again in the same month is told again.
      episode: `${period}:${budget}`,
      since: monthStartUtc(now),
      ripe: true,
      // Its owner, or everyone holding its owner role now.
      to: await agentOwnerIds(db, orgId, a),
      needs: "manage_agents",
      orElseManager: true,
      ...(usedUp ? { elsewhere: saidElsewhere.budget(a.id) } : {}),
    });
  }

  // A computer a person brought, gone while runs wait for it. The workspace's own computers are the operator's.
  const offline = await db
    .select({
      id: machines.id,
      name: machines.name,
      by: machines.pairedByUserId,
      seen: machines.lastSeenAt,
      at: machines.updatedAt,
    })
    .from(machines)
    .where(
      and(
        eq(machines.orgId, orgId),
        eq(machines.kind, "connected"),
        isNull(machines.deletedAt),
        sql`coalesce(${machines.lastSeenAt}, ${machines.updatedAt}) < ${new Date(now.getTime() - OFFLINE_GRACE_MS).toISOString()}::timestamptz`,
        sql`exists (select 1 from agent_runs r where r.waiting_machine_id = ${machines.id})`,
      ),
    );
  for (const m of offline) {
    const since = m.seen ?? m.at;
    out.push({
      cause: "computer",
      id: m.id,
      name: m.name,
      episode: at(since),
      since,
      ripe: recent(since),
      to: m.by,
      orElse: "configure",
      elsewhere: saidElsewhere.computer(orgId, m.id),
    });
  }
  out.push(...(await frictionProblems(db, orgId, now)));
  return out;
}

const toldKey = (userId: string, p: TeamWatchProblem) => `team_watch.told:${userId}:${p.cause}:${p.id}:${p.episode}`;

/** The names a row's sentence says, as a list in the person's language: the first ones, then how many more. */
export const teamWatchNames = (names: readonly string[], locale: AppLocale) =>
  formatList(locale, [
    ...names.slice(0, MAX_NAMES),
    ...(names.length > MAX_NAMES
      ? [serverText(locale, "notifications.namesMore", { count: String(names.length - MAX_NAMES) })]
      : []),
  ]);

/**
 * Tells each problem to the one person who can fix it: one open row per person and cause, listing all of that cause
 * that is theirs, rewritten in place as the list changes and done only once nothing of it is wrong any more (a
 * problem stays listed for as long as its own status says so, whatever else moved on its row). A new row comes only
 * for a problem wrong for long enough that this person was never told (`toldKey`), so one put away with "Feito" does
 * not return, and at most `TEAM_WATCH_DAILY_ROWS` new rows a person a day. What another notice of theirs says of the
 * same thing (`saidElsewhere`) is left to that notice, whichever came first.
 */
async function tellProblems(deps: NotificationDeps, orgId: string, lodi: Agent | null, now: Date): Promise<void> {
  const { db } = deps;
  const problems = (await problemsOf(db, orgId, now)).filter((p) => lodi || p.always);
  const members = new Map<string, Membership | null>();
  const memberOf = async (userId: string) => {
    if (!members.has(userId)) members.set(userId, await getMembership(db, userId, orgId));
    return members.get(userId) ?? null;
  };
  const firsts = new Map<RolePermission, string | null>();
  const firstWhoMay = async (permission: RolePermission) => {
    if (!firsts.has(permission)) {
      const [row] = rowsOf<{ user_id: string }>(
        await db.execute(sql`select m.user_id from organization_members m where m.org_id = ${orgId}
          and ${maySql(sql`m.org_id`, sql`m.user_id`, permission)}
          order by (m.role = 'owner') desc, m.created_at asc limit 1`),
      );
      firsts.set(permission, row?.user_id ?? null);
    }
    return firsts.get(permission) ?? null;
  };
  const firstManagers = new Map<string, string | null>();
  const firstManagerOf = async (agentId: string) => {
    if (!firstManagers.has(agentId)) {
      const [row] = rowsOf<{ user_id: string }>(
        await db.execute(sql`select m.user_id from organization_members m
          join agents a on a.org_id = m.org_id and a.id = ${agentId}
          where m.org_id = ${orgId} and ${managesAgentSql("a", sql`m.user_id`)}
          order by (m.role = 'owner') desc, m.created_at asc limit 1`),
      );
      firstManagers.set(agentId, row?.user_id ?? null);
    }
    return firstManagers.get(agentId) ?? null;
  };
  const markTold = async (userId: string, list: TeamWatchProblem[]) => {
    for (const p of list) await saidOnce(db, orgId, toldKey(userId, p));
  };

  // Who each problem is told to, by person and cause. One that another notice of theirs already says is that
  // notice's: told for good, and in no row of the right hand's.
  const groups = new Map<string, { userId: string; cause: TeamWatchCause; problems: TeamWatchProblem[] }>();
  for (const p of problems) {
    const userIds: string[] = [];
    for (const to of typeof p.to === "string" ? [p.to] : (p.to ?? [])) {
      const member = await memberOf(to);
      if (member && (!p.needs || can(member, p.needs))) userIds.push(to);
    }
    if (userIds.length === 0) {
      const other = p.orElseManager ? await firstManagerOf(p.id) : p.orElse ? await firstWhoMay(p.orElse) : null;
      if (other) userIds.push(other);
    }
    for (const userId of userIds) {
      if (p.elsewhere) {
        const [other] = await db
          .select({ id: notifications.id })
          .from(notifications)
          .where(
            and(
              eq(notifications.orgId, orgId),
              eq(notifications.userId, userId),
              p.elsewhere,
              gt(notifications.createdAt, p.since),
            ),
          )
          .limit(1);
        if (other) {
          await markTold(userId, [p]);
          continue;
        }
      }
      const key = `${userId}:${p.cause}`;
      const group = groups.get(key) ?? { userId, cause: p.cause, problems: [] };
      group.problems.push(p);
      groups.set(key, group);
    }
  }

  const causeOf = (row: { latest: Record<string, unknown> }) => String(row.latest.reason ?? "");
  const open = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.orgId, orgId), eq(notifications.kind, "team_watch"), isNull(notifications.doneAt)));
  // What is no longer wrong, or is another notice's now, leaves by itself.
  const fixed = open.filter((r) => !groups.has(`${r.userId}:${causeOf(r)}`));
  if (fixed.length) await resolveNotifications(deps, orgId, { ids: fixed.map((r) => r.id) });

  for (const g of groups.values()) {
    g.problems.sort((a, b) => a.since.getTime() - b.since.getTime());
    const keys = g.problems.map((p) => saidKey(orgId, toldKey(g.userId, p)));
    const told = new Set(
      (await db.select({ key: outbox.dedupeKey }).from(outbox).where(inArray(outbox.dedupeKey, keys))).map(
        (r) => r.key,
      ),
    );
    const fresh = g.problems.filter((p, i) => p.ripe && !told.has(keys[i] as string));
    const locale = await personLocale(db, g.userId);
    const names = g.problems.map((p) => p.label?.(locale) ?? (p.ownName && p.to === g.userId ? p.ownName : p.name));
    const only = g.problems.length === 1 ? g.problems[0] : undefined;
    const source: NotificationSource = only?.source ?? {
      ...(only && g.cause.startsWith("budget_") ? { agentId: only.id } : {}),
      ...(only && g.cause === "computer" ? { machineId: only.id } : {}),
      ...(only && g.cause.startsWith("sign_in") ? { accountId: only.id } : {}),
    };
    const latest = {
      reason: g.cause,
      names: names.slice(0, MAX_NAMES),
      text: serverText(locale, `notifications.teamWatch.${g.cause}`, {
        names: teamWatchNames(names, locale),
        count: String(names.length),
      }),
    };
    const row = open.find((r) => r.userId === g.userId && causeOf(r) === g.cause);
    if (row) {
      // It lists everything of that cause at once, and comes back unread only for what is wrong for long enough.
      if (fresh.length > 0 || row.count !== names.length || row.latest.text !== latest.text)
        await rewriteNotification(deps, row.id, { count: names.length, source, latest, unread: fresh.length > 0 });
      await markTold(g.userId, fresh);
      continue;
    }
    if (fresh.length === 0) continue;
    const [today] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        and(
          eq(notifications.orgId, orgId),
          eq(notifications.userId, g.userId),
          eq(notifications.kind, "team_watch"),
          gt(notifications.createdAt, new Date(now.getTime() - DAY_MS)),
          FRICTION.has(g.cause) ? frictionRow : not(frictionRow),
        ),
      );
    // Over the day's rows of its kind (the team rubbing has its own, so it never holds back something broken): it
    // waits, untold, for a later look.
    if ((today?.n ?? 0) >= TEAM_WATCH_DAILY_ROWS) continue;
    const first = fresh[0] as TeamWatchProblem;
    const [made] = await notify(deps, {
      orgId,
      userIds: [g.userId],
      kind: "team_watch",
      groupKey: `team_watch:${g.cause}:${first.id}:${first.episode}`,
      // What stops nothing yet (a budget about to end, the team rubbing) is a plain row, which reaches no device.
      waiting: !QUIET_CAUSES.has(g.cause),
      actor: lodi ? { type: "agent", id: lodi.id } : null,
      source,
      latest,
    });
    if (made && names.length > 1) await rewriteNotification(deps, made.id, { count: names.length, source, latest });
    await markTold(g.userId, fresh);
  }
}

// ── Messages nobody answered ─────────────────────────────────────────────────

/** How many of a person's messages in one channel, within a day, went unanswered before they are told why. */
export const NO_REPLY_TIMES = 2;
/** How many unanswered messages of the workspace's last day are looked at, newest first. */
const NO_REPLY_READ = 200;
/** Routing markers of a message that was not for an agent: for people, an ok or a thanks, or answered already. */
const NOT_FOR_AGENTS = ["for people", "held back", "already answered by another agent"];
/** The router's `DEFAULT_CAP` marker, written out: importing the router here would close an import cycle. */
const DEFAULT_CAP_MARKER = "default cap";

/** Why the channel's responsible agent did not answer, as `chat.body.no_reply_<reason>` says it. */
export const NO_REPLY_REASONS = ["mention_only", "may_not_talk", "no_ai", "budget", "cap", "not_needed"] as const;
export type NoReplyReason = (typeof NO_REPLY_REASONS)[number];

/** The reasons whose fix is on the agent's page; the others' is in the channel. */
const FIX_ON_AGENT: ReadonlySet<NoReplyReason> = new Set(["may_not_talk", "no_ai", "budget"]);

/**
 * Cause `no_reply`: a person whose messages in a channel with a responsible agent got no answer from anyone at least
 * `NO_REPLY_TIMES` times in the last day hears why from the right hand, once, in their DM with it: one line naming the
 * agent and the channel with the reason as things are now (`NoReplyReason`), and a card that opens where the fix is
 * (the channel, or the agent's page). Messages for people, an ok, and ones another agent answered don't count. Once
 * for each person, channel and reason, and one such line a person a day.
 */
async function tellNoReply(deps: JobDeps, orgId: string, now: Date): Promise<number> {
  const { db } = deps;
  // Loaded here: at load time it would close an import cycle through the router.
  const { operatorUnanswered } = await import("./operator-runs");
  const found = await operatorUnanswered(
    db,
    orgId,
    { from: new Date(now.getTime() - DAY_MS), to: now, limit: NO_REPLY_READ },
    now,
  );
  const unrouted = (found?.messages ?? []).filter(
    (m) => m.authorUserId && (m.outcome === "nobody_picked" || m.outcome === "no_ai"),
  );
  if (unrouted.length === 0) return 0;
  // What someone else, a person included, answered is no unanswered message.
  const answered = new Set(
    rowsOf<{ id: string }>(
      await db.execute(sql`select q.id from messages q where q.org_id = ${orgId}
        and q.created_at >= ${new Date(now.getTime() - DAY_MS).toISOString()}::timestamptz
        and q.id = any(${`{${unrouted.map((m) => m.id).join(",")}}`}::uuid[]) and ${answeredSql}`),
    ).map((r) => r.id),
  );
  const messages = unrouted.filter((m) => !answered.has(m.id));
  if (messages.length === 0) return 0;
  const [decisions, leads] = await Promise.all([
    db
      .select({ messageId: routingDecisions.messageId, reason: routingDecisions.reason })
      .from(routingDecisions)
      .where(
        and(
          eq(routingDecisions.orgId, orgId),
          inArray(
            routingDecisions.messageId,
            messages.map((m) => m.id),
          ),
        ),
      ),
    db
      .select({ id: channels.id, name: channels.name, leadId: channels.leadAgentId })
      .from(channels)
      .where(
        and(
          eq(channels.orgId, orgId),
          eq(channels.kind, "channel"),
          isNull(channels.archivedAt),
          sql`${channels.leadAgentId} is not null`,
          inArray(channels.id, [...new Set(messages.map((m) => m.channelId))]),
        ),
      ),
  ]);
  const markersOf = new Map(decisions.map((d) => [d.messageId, (d.reason ?? "").split("; ")]));
  const groups = new Map<string, { userId: string; channelId: string; count: number; capped: boolean }>();
  for (const m of messages) {
    const markers = markersOf.get(m.id) ?? [];
    if (!leads.some((c) => c.id === m.channelId) || markers.some((k) => NOT_FOR_AGENTS.includes(k))) continue;
    const key = `${m.authorUserId}:${m.channelId}`;
    const g = groups.get(key) ?? { userId: m.authorUserId as string, channelId: m.channelId, count: 0, capped: false };
    g.count++;
    g.capped ||= markers.includes(DEFAULT_CAP_MARKER);
    groups.set(key, g);
  }
  const day = now.toISOString().slice(0, 10);
  let told = 0;
  for (const g of [...groups.values()].sort((a, b) => b.count - a.count)) {
    if (g.count < NO_REPLY_TIMES) continue;
    const channel = leads.find((c) => c.id === g.channelId);
    const [lead] = channel?.leadId
      ? await db
          .select()
          .from(agents)
          .where(and(eq(agents.orgId, orgId), eq(agents.id, channel.leadId), isNull(agents.archivedAt)))
      : [];
    if (!channel || !lead) continue;
    const reason = await noReplyReason(deps, lead, g.channelId, g.userId, g.capped);
    if (!reason) continue;
    const key = `team_watch.no_reply:${g.userId}:${g.channelId}:${reason}`;
    const [said] = await db
      .select({ id: outbox.id })
      .from(outbox)
      .where(eq(outbox.dedupeKey, saidKey(orgId, key)));
    if (said) continue;
    if (!(await saidOnce(db, orgId, `team_watch.no_reply:${g.userId}:${day}`))) continue;
    await saidOnce(db, orgId, key);
    const posted = await postFromLodi(deps, orgId, g.userId, {
      bodyCode: `no_reply_${reason}`,
      bodyParams: { agent: lead.name, channel: channel.name },
      meta: {
        actionCard: {
          kind: "open_page",
          forUserId: g.userId,
          params: FIX_ON_AGENT.has(reason)
            ? { page: "agent", agentId: lead.id, why: "" }
            : { page: "channel", channelId: channel.id, why: "" },
        },
      },
      push: false,
    });
    if (posted) told++;
  }
  return told;
}

/**
 * Why `lead` doesn't answer this person's messages in the channel, as things are now: it answers there only when
 * mentioned, may not talk to them, has no AI, or spent its month's budget; else the hour's cap held it (`capped`), or
 * the router read the messages as needing no agent. Null: it is no longer in the channel.
 */
async function noReplyReason(
  deps: JobDeps,
  lead: Agent,
  channelId: string,
  userId: string,
  capped: boolean,
): Promise<NoReplyReason | null> {
  const { db } = deps;
  const [seat] = await db
    .select({ autoReply: channelMembers.autoReply })
    .from(channelMembers)
    .where(and(eq(channelMembers.channelId, channelId), eq(channelMembers.agentId, lead.id)));
  if (!seat) return null;
  if (!seat.autoReply) return "mention_only";
  if (!canTalkTo(lead, userId, await speakerFor(db, lead.orgId, userId))) return "may_not_talk";
  const ai = await agentAiState({ db, gateway: deps.gateway, machines: deps.machines ?? null }, lead);
  if (ai.state === "no_ai") return "no_ai";
  const [budget, spent] = await Promise.all([
    effectiveAgentBudget(db, lead),
    agentBudgetState(db, lead.orgId, lead.id),
  ]);
  if (budget > 0 && spent.spentNanoUsd >= budget) return "budget";
  return capped ? "cap" : "not_needed";
}

// ── Reminders ─────────────────────────────────────────────────────────────────

/**
 * One reminder a day for what a person left unread in "Esperando você" for hours (an approval, an agent's question, a
 * secret to give), in their own daytime: the oldest comes back on top and goes to their devices once, saying how many
 * still wait, and every one of them is marked reminded, so none is ever reminded twice. Approvals are left to the
 * digest of approvals only when one of its cards holds them: it is asked to post or grow its card here, so a person
 * it never summed up for (their approvals are older than it, or they turned it on since) gets one, and a person it
 * cannot write to, or whose approvals it does not count, is reminded like anyone else.
 */
async function remindUnread(deps: NotificationDeps, orgId: string, now: Date): Promise<number> {
  const { db } = deps;
  const at = sql`${now.toISOString()}::timestamptz`;
  const people = rowsOf<{ user_id: string; day: string; digest_off: boolean }>(
    await db.execute(sql`with ${knownZonesSql(await knownZoneNames(db))}
      select distinct n.user_id, ${localDay(at)} as day,
        ${lodiPrefsSql.digestOff} as digest_off
      from notifications n
      join organization_members m on m.org_id = n.org_id and m.user_id = n.user_id
      left join organization_settings s on s.org_id = n.org_id
      where n.org_id = ${orgId} and ${unreadAsk(at)} and ${daytime(at)}`),
  );
  let reminded = 0;
  for (const p of people) {
    const mine = and(inboxVisible(orgId, p.user_id, now), eq(notifications.waiting, true));
    const asked = and(
      eq(notifications.waiting, true),
      isNull(notifications.readAt),
      inArray(notifications.kind, REMINDED_KINDS),
      lt(notifications.createdAt, new Date(now.getTime() - UNANSWERED_MS)),
      gt(notifications.createdAt, new Date(now.getTime() - OLD_NEWS_MS)),
      sql`${notifications.latest}->>'reminder' is null`,
    );
    let rows = await db
      .select({
        id: notifications.id,
        groupKey: notifications.groupKey,
        // Another system's request (ADR 0273) is in no digest, so it is reminded of as the other asks are.
        digested: sql<boolean>`${notifications.kind} = 'approval' and not exists (select 1 from approvals a
          where a.outside and a.org_id = ${orgId} and 'approval-card:' || a.message_id = ${notifications.groupKey})`,
      })
      .from(notifications)
      .where(and(mine, asked))
      .orderBy(notifications.createdAt);
    // Marked as reminded with no push: the digest's, all but the one the reminder brings back, and an approval this
    // person may no longer decide (it is out of their inbox, and unmarked it would be looked at for ever).
    const theirs = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.orgId, orgId),
          eq(notifications.userId, p.user_id),
          eq(notifications.kind, "approval"),
          isNull(notifications.doneAt),
          sql`(${notifications.snoozedUntil} is null or ${notifications.snoozedUntil} <= ${at})`,
          asked,
        ),
      );
    const quiet = theirs.map((r) => r.id).filter((id) => !rows.some((r) => r.id === id));
    if (
      liveLodiSwitches().includes("digest") &&
      !p.digest_off &&
      rows.some((r) => r.digested) &&
      (await postApprovalsDigest(deps, orgId, { userId: p.user_id }, now))
    ) {
      quiet.push(...rows.filter((r) => r.digested).map((r) => r.id));
      rows = rows.filter((r) => !r.digested);
    }
    const first = rows[0];
    const once = first ? await saidOnce(db, orgId, remindKey(p.user_id, p.day)) : false;
    if (once) quiet.push(...rows.slice(1).map((r) => r.id));
    if (quiet.length)
      await db
        .update(notifications)
        .set({ latest: sql`${notifications.latest} || '{"reminder": true}'::jsonb` })
        .where(inArray(notifications.id, quiet));
    if (!first || !once) continue;
    reminded += await remindNotifications(
      deps,
      orgId,
      first.groupKey,
      { reminder: true, still: rows.length },
      `team_watch:${p.day}`,
      [p.user_id],
    );
  }
  return reminded;
}

export const teamWatchLane = defineLodiLane({
  switch: "teamWatch",
  live: true,
  jobs: { [TEAM_WATCH_JOB]: (deps, orgId) => runTeamWatch(deps, orgId) },
  sweep: enqueueTeamWatches,
});
