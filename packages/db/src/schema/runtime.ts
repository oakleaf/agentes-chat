import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { agents, providerCredentials } from "./agents";
import { users } from "./auth";
import { connectorConnections } from "./connectors";
import { machines } from "./machines";
import { missions } from "./missions";
import { organizationMembers, organizations } from "./tenancy";
import { issues } from "./work";

export const outboxStatusEnum = pgEnum("outbox_status", ["pending", "processing", "done", "failed"]);

/**
 * Transactional outbox and job queue in one (docs/adr/0005-postgres-outbox.md).
 * Rows are written in the same transaction as the change that causes them;
 * in-process workers claim due rows with `FOR UPDATE SKIP LOCKED` plus a
 * lease, and retry with backoff. No Redis, no BullMQ.
 */
export const outbox = pgTable(
  "outbox",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    /** Null for jobs that belong to no organization (e.g. a password-reset email). */
    orgId: uuid().references(() => organizations.id, { onDelete: "cascade" }),
    /** Handler name, e.g. `message.posted` or `agent_run.execute`. */
    kind: text().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    status: outboxStatusEnum().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    maxAttempts: integer().notNull().default(8),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** While `processing`, other workers leave the row alone until this passes (crash recovery). */
    lockedUntil: timestamp({ withTimezone: true }),
    lockedBy: text(),
    lastError: text(),
    /** The HTTP status the error behind `lastError` carried (a provider's refusal), when it carried one. */
    lastErrorStatus: integer(),
    /** Optional idempotency key: enqueueing the same key twice is a no-op, also once the row left (`outboxDedupe`). */
    dedupeKey: text().unique(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("outbox_due_idx").on(t.nextAttemptAt).where(sql`${t.status} = 'pending'`),
    // A lane's due jobs (`claimWhere` filters by kind), without reading the other lanes' pending rows. Built
    // concurrently.
    index("outbox_pending_kind_idx").on(t.kind, t.nextAttemptAt).where(sql`${t.status} = 'pending'`).concurrently(),
    index("outbox_leased_idx").on(t.lockedUntil).where(sql`${t.status} = 'processing'`),
    // The operator's job list, newest first. With the id: a transaction's jobs share one time, and a page's cursor
    // has to land among them. Built concurrently, as any index of this table has to be: every job the server queues
    // is a row, and a plain build keeps them all waiting until it ends.
    index("outbox_created_idx").on(t.createdAt, t.id).concurrently(),
    // The same order over open jobs alone: the operator's stuck jobs, which are old, so a walk of the index above from
    // the newest job reads every finished one first. The stuck filter's states must be literals to match.
    index("outbox_open_created_idx")
      .on(t.createdAt, t.id)
      .where(sql`${t.status} in ('pending', 'processing')`)
      .concurrently(),
    // A run's jobs, by how their name starts (only those rows are indexed). `text_pattern_ops` compares bytes, so a
    // prefix is a range of this index whatever the database's collation; of the unique index on the name it is one
    // only in the C collation.
    index("outbox_run_jobs_idx")
      .on(t.dedupeKey.op("text_pattern_ops"))
      .where(sql`${t.kind} = 'agent_run.execute'`)
      .concurrently(),
    // Open jobs by the message they are for: a question's or a note's wake, a follow-up's return. They are a few
    // thousand rows among millions of finished ones, which a lookup by payload otherwise scans.
    index("outbox_open_message_idx")
      .on(t.kind, sql`(${t.payload}->>'messageId')`)
      .where(sql`${t.status} in ('pending', 'processing')`)
      .concurrently(),
    // Open jobs by their key's start: whether a routine run's job is still alive (`routineJobAlive`), a byte range of
    // this index. A handful among millions of finished rows.
    index("outbox_open_dedupe2_idx")
      .on(t.dedupeKey.op("text_pattern_ops"))
      .where(sql`${t.status} in ('pending', 'processing')`)
      .concurrently(),
    // Emails by when they were queued: the daily sweeps of their words and codes, and the operator's list of them.
    index("outbox_email_created_idx").on(t.createdAt).where(sql`${t.kind} = 'email.send'`).concurrently(),
  ],
);

/**
 * The dedupe keys of done jobs that left the outbox (`pruneDoneJobs`), until they expire. A row inserted into the
 * outbox with a key held here is skipped, as a conflict on the key would skip it: the `outbox_dedupe_refuses` trigger
 * (migration 0329), so every insert, raw SQL included, keeps refusing a key whose row was pruned.
 */
export const outboxDedupe = pgTable("outbox_dedupe", {
  dedupeKey: text().primaryKey(),
  orgId: uuid().references(() => organizations.id, { onDelete: "cascade" }),
  /** When its job was queued: the key expires from it. */
  createdAt: timestamp({ withTimezone: true }).notNull(),
});

/**
 * Durable state machine of one agent turn (docs/adr/0008-agent-runs.md):
 * `queued → running → ((waiting_approval | waiting_input) → running)* → done | failed`.
 * Suspending is a status change; resuming is enqueueing a new job.
 */
export const agentRunStatusEnum = pgEnum("agent_run_status", [
  "queued",
  "running",
  "waiting_approval",
  "waiting_input",
  "done",
  "failed",
  /** Stopped by a person (`POST …/runs/{id}/cancel`). */
  "canceled",
]);
/** `forum` is unused since the forum was removed (migration 0216); dropping it would rewrite `agent_runs`. */
export const agentRunTriggerEnum = pgEnum("agent_run_trigger", ["mention", "router", "dm", "forum"]);
/** The triggers a run has: no row is `forum` since migration 0216. */
export const RUN_TRIGGERS = [
  "mention",
  "router",
  "dm",
] as const satisfies readonly (typeof agentRunTriggerEnum.enumValues)[number][];
export type RunTrigger = (typeof RUN_TRIGGERS)[number];

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    channelId: uuid().notNull(),
    /** Thread the agent answers in (the trigger's thread, or the trigger itself when it is top-level). */
    threadRootId: uuid().notNull(),
    triggerMessageId: uuid().notNull(),
    /**
     * Asked in a channel's main timeline, it answers in the thread under its trigger (`replyThreadOf`): the channel's
     * `reply_in_threads` when the run was created, so turning it off or on never moves a run (ADR 0214).
     */
    replyInThread: boolean().notNull().default(false),
    trigger: agentRunTriggerEnum().$type<RunTrigger>().notNull(),
    /** Hop of the reply this run will post (trigger hop + 1). */
    hop: integer().notNull(),
    /**
     * Its stretch (ADR 0089): the trigger's (a person's message is its own), or a fresh one when a person let it
     * go on. Null on older rows: their stretch is their trigger.
     */
    stretchId: uuid(),
    status: agentRunStatusEnum().notNull().default("queued"),
    error: text(),
    replyMessageId: uuid(),
    /**
     * The conversation sent to the model, appended to turn by turn (system,
     * messages, pending tool calls). Lets a run resume after an approval with
     * exactly the history it had (append-only, so provider thinking blocks and
     * prompt caches stay valid). See docs/adr/0015-tool-gateway-and-approvals.md.
     */
    transcript: jsonb().$type<Record<string, unknown>>(),
    /**
     * The transcript's small keys that say where the run stands, copied by the `agent_runs_state` trigger on every write
     * of the transcript (`RUN_STATE_KEYS` in the engine), so status reads never decompress it. Null on a run whose
     * transcript wasn't written since the copy began (migration 0331): the runs that had ended by then.
     */
    state: jsonb().$type<Record<string, unknown>>(),
    /**
     * Each claim's stage profile (the last `RUN_PROFILES_KEPT`), for the operator's work analytics. Its own column so
     * analytics read it without decompressing the transcript; null on runs that ended before it existed.
     */
    profiles: jsonb().$type<unknown[]>(),
    /** Model calls made so far (no cap: a run found stuck ends at its `stuck.endAt`). */
    turns: integer().notNull().default(0),
    /**
     * People's messages for this run that arrived while it was active (one
     * active run per agent and conversation): delivered to the model at the
     * next call ("New message from …"), instead of starting a second run.
     */
    pendingMessageIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    /**
     * A separate request sent while the run worked (ADR 0112 addendum, `steerHandling` `queue`): out of what its steps
     * read, left for after its task. Every ending hands them on with its unread messages: a run of their own.
     */
    afterMessageIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    /**
     * The issue this run works on: set when someone asks the agent to
     * implement it, or when the run uses an issue tool on it. The issue shows
     * "working now" from a live run, and "stalled" when none is alive.
     */
    issueId: uuid(),
    /**
     * The browser this run is in (ADR 0110), set by `browser_profile`: a profile, or null for the agent's default.
     * `browserProfileTurnAt`: when it last took that profile's turn; a run that held a turn another took since
     * doesn't run its next command (the page may have changed under it).
     */
    browserProfileId: uuid(),
    browserProfileOwn: boolean(),
    browserProfileTurnAt: timestamp({ withTimezone: true }),
    /**
     * Another computer whose browser this run uses (`computer` on `browser_open` and `browser_do`), once the device
     * check let it; null for the agent's own. A computer removed since makes the browser say so.
     */
    browserMachineId: uuid(),
    /** Bumped by the worker while it executes the run; a stale one means the worker died (recovered on boot). */
    heartbeatAt: timestamp({ withTimezone: true }),
    /**
     * When the work it is doing now began, for the conversation's "thinking for …": set each time it goes back to
     * work (after waiting for a person, an approval or its computer) and each time it posts and goes on. Null until
     * then: its first stretch began when it was created. Never `startedAt`, which stays at its first start.
     */
    workingSince: timestamp({ withTimezone: true }),
    /**
     * The computer this run waits for (`waiting_input` with a computer brain
     * that can't answer now, ADR 0032 §5): queued again when it comes
     * back (`resumeRunsWaitingForMachine`). Null otherwise.
     */
    waitingMachineId: uuid(),
    /**
     * The computer brain's session this run thinks in (Claude Code/Codex):
     * kept for the whole run (a pause resumes it), carried to the next run in
     * the conversation while it is recent and small, else a fresh one
     * (`resolveBrain`). Null for the model brain.
     */
    brainSessionId: text(),
    /**
     * Background work (a routine's run): it holds no conversation's slot. People's messages
     * never join it and it never joins theirs; it posts no final reply (only cards and `hand_off`),
     * and its computer session is never carried to the conversation's next run.
     */
    background: boolean().notNull().default(false),
    /**
     * The brain this run actually thinks with (`model`, `claude_code`, `codex`): the agent's, a
     * mission's override, or the model brain an older release stood in with. Null until its first turn. Shared code reads this, never
     * the agent's stored brain.
     */
    brain: text(),
    /**
     * The coding CLI a computer brain thought with and its version, as its computer last reported it when the run took
     * that brain (`claude 2.1.308 (Claude Code)`): the operator's failures by CLI version (`GET /cli-runs`), which the
     * Cloud's rollouts of a CLI's new build read. Null for the model brain, a computer that didn't say, and older runs.
     */
    cli: text(),
    /**
     * Long work (ADR 0121): this run stepped out of its conversation into the background. Its replies land in the
     * work's thread and its end goes home; the newest run with this id is the work's current one.
     */
    workId: uuid().references((): AnyPgColumn => agentWorks.id, { onDelete: "set null" }),
    /**
     * A person moved the email it works on to Spam while it was at work (ADR 0333): it goes no further and asks nobody
     * anything, also once the email is back, which a run of its own answers then. Written with the move, never by the
     * run's own saves.
     */
    mailSetAside: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp({ withTimezone: true }),
    finishedAt: timestamp({ withTimezone: true }),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    index("agent_runs_work_idx").on(t.workId).where(sql`${t.workId} is not null`),
    // One run per (trigger, agent): redelivered outbox events can't double-answer.
    unique().on(t.triggerMessageId, t.agentId),
    index().on(t.orgId, t.status),
    index().on(t.threadRootId),
    // An agent's recent work across conversations (context: "Seu trabalho recente").
    index().on(t.orgId, t.agentId, t.createdAt),
    // The operator's work analytics read every workspace's runs in a range of dates.
    index().on(t.createdAt),
    index().on(t.issueId, t.createdAt),
    // A stretch's runs, read by their stretch (`consultations.ts`).
    index().on(t.orgId, t.stretchId).where(sql`${t.stretchId} is not null`),
    // A computer brain's session's runs (`resolveBrain`, a cut tool call read back from an earlier run).
    index().on(t.orgId, t.brainSessionId).where(sql`${t.brainSessionId} is not null`),
    // Runs waiting for a computer, found when it reconnects (only those rows are indexed).
    index("agent_runs_waiting_machine_idx").on(t.waitingMachineId).where(sql`${t.waitingMachineId} is not null`),
    // The task manager's count of today's finished tasks, asked at every poll: only today's rows read, not every run
    // the workspace ever finished. Built CONCURRENTLY (its migration), as agent_runs is large.
    index("agent_runs_done_finished_idx").on(t.orgId, t.finishedAt).where(sql`${t.status} = 'done'`),
    // The task manager's tasks that ended since a time, asked at every poll: without it each ask read every run the
    // workspace ever had, through (org_id, agent_id, created_at), to keep the last day's. Built concurrently.
    index("agent_runs_finished_idx").on(t.orgId, t.finishedAt).where(sql`${t.finishedAt} is not null`).concurrently(),
    // A conversation's runs: a run's context reads what agents did there before it starts, and most runs are in DMs,
    // where no thread narrows it; without it that read went through every run of the workspace. Built concurrently.
    index("agent_runs_channel_created_idx").on(t.channelId, t.createdAt).concurrently(),
    // Runs still holding unread messages, found by the inbox sweep (`sweepEndedInboxes`) every tick; the predicate is
    // the sweep's own expression, so the planner matches it. Not keyed on updated_at, which every update moves: that
    // would make all of agent_runs' updates non-HOT.
    index("agent_runs_inbox_idx")
      .on(t.status)
      .where(sql`cardinality(${t.pendingMessageIds}) + cardinality(${t.afterMessageIds}) > 0`),
    // Active runs per conversation (`activeRunsIn`), read on every conversation open.
    index("agent_runs_org_channel_active_idx")
      .on(t.orgId, t.channelId)
      .where(sql`${t.status} in ('queued', 'running', 'waiting_approval', 'waiting_input')`),
  ],
);

/** One step of a long work's plan, as the agent wrote it (ADR 0121 §4). */
export type WorkPlanItem = { id: string; text: string; state: "todo" | "doing" | "done" };

/**
 * Long work (ADR 0121): a run that stepped out of its conversation to keep working in the background, with its
 * anchor message ("Vou cuidar disso…"), the updates it promised and where its report goes. The live sub-state
 * (working, waiting on a person, paused) is read from its current run.
 */
export const agentWorks = pgTable(
  "agent_works",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    channelId: uuid().notNull(),
    /** Where the ask was; null = the main timeline. The report goes here. */
    homeThreadId: uuid(),
    anchorMessageId: uuid().notNull().unique(),
    /** Updates go to the anchor's own thread (the ask was in the main timeline). */
    ownThread: boolean().notNull(),
    title: text().notNull(),
    plan: jsonb().$type<WorkPlanItem[]>().notNull().default([]),
    /** The agent's own note for itself (`post_update`'s `progress_note`): done, next, key facts. Never shown to people. */
    progressNote: text(),
    issueId: uuid().references(() => issues.id, { onDelete: "set null" }),
    /** `queued` | `live` | `done` | `failed` | `canceled`. */
    status: text().notNull(),
    /**
     * `agent` (it called work_in_background) | `auto` (the safety net moved it) | `handed` (another agent handed it
     * over for a person: it runs in the agents' DM or a task's conversation and reports in the person's, ADR 0121).
     */
    how: text().notNull(),
    /** A handed work: the hand-off (note) it came from. */
    consultationId: uuid().references(() => agentConsultations.id, { onDelete: "set null" }),
    /** A handed work: the thread of `channelId` its updates and report go to (null: the main timeline). */
    handedThreadId: uuid(),
    /** The person behind it, for lists and notifications. */
    requestedByUserId: text(),
    updateSeq: integer().notNull().default(0),
    lastUpdateAt: timestamp({ withTimezone: true }).notNull(),
    lastUpdateText: text(),
    /** When the promised update is due; null while it waits on something (no check-in runs). */
    nextUpdateAt: timestamp({ withTimezone: true }),
    resultMessageId: uuid(),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    index().on(t.orgId, t.status).where(sql`${t.status} in ('queued', 'live')`),
    index().on(t.agentId, t.status).where(sql`${t.status} in ('queued', 'live')`),
    index().on(t.issueId).where(sql`${t.issueId} is not null`),
    index().on(t.consultationId).where(sql`${t.consultationId} is not null`),
    // A thread's listing reads every work handed into it (`handedWorksOf`).
    index().on(t.handedThreadId, t.channelId).where(sql`${t.handedThreadId} is not null`),
  ],
);

/**
 * Autonomy brakes (ADR 0131): what an agent's unrequested work met. A wake on an item (`wake`, `linked` to open work
 * on the same signature, `digest` held as noise for the next digest, `loop` stopped after repeated attempts, `later`
 * deferred by a cap), a costly step it took (`pr`, `install`) and a proposal waiting for a person's go (`proposal`,
 * `state` open → go / not_now / never / always).
 */
export const autonomySignals = pgTable(
  "autonomy_signals",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    kind: text().notNull(),
    /** The item's normalized fingerprint (`signatureOf`); null for steps that aren't about an item. */
    signature: text(),
    title: text().notNull().default(""),
    channelId: uuid(),
    runId: uuid(),
    messageId: uuid(),
    /** A proposal's: `open` | `go` | `not_now` | `never` | `always`. */
    state: text(),
    decidedByUserId: text(),
    /** A digest item once posted in a digest; a proposal once decided. */
    doneAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    index().on(t.orgId, t.agentId, t.signature, t.createdAt),
    index().on(t.orgId, t.agentId, t.kind, t.createdAt),
    index().on(t.kind).where(sql`${t.doneAt} is null`),
  ],
);

export const agentRunStepKindEnum = pgEnum("agent_run_step_kind", [
  "context",
  "model_call",
  "message",
  "error",
  "tool_call",
  "tool_result",
  "approval",
]);

/** What a run did, step by step: audit trail and the base for resuming after approvals. */
export const agentRunSteps = pgTable(
  "agent_run_steps",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    runId: uuid()
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    seq: integer().notNull(),
    kind: agentRunStepKindEnum().notNull(),
    data: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.runId, t.seq),
    // The operator's work analytics look up a run's waits for its computer among all its steps.
    // In line for room, or the computer just gone or waking: a `context` step, an `error` one on older runs. Away for
    // real: an `error` one.
    index("agent_run_steps_computer_wait_idx")
      .on(t.runId)
      .where(sql`(${t.kind} = 'error' or ${t.kind} = 'context') and ${t.data}->>'reason' = 'brain_unavailable'`)
      .concurrently(),
    // The same lookup for a run's waits on its provider. An index of its own: the planner reads rows through a partial
    // index only for a condition it can prove from the index's, and one reason by equality is all it proves here.
    // Built concurrently, as the next one is.
    index("agent_run_steps_provider_outage_idx")
      .on(t.runId)
      .where(sql`${t.kind} = 'error' and ${t.data}->>'reason' = 'provider_outage'`)
      .concurrently(),
    // A workspace's tool calls in a range of dates, for the operator API (only those steps are indexed). Built
    // concurrently: every step of every run is a row here, and a plain build keeps them all waiting until it ends.
    index("agent_run_steps_tool_calls_idx").on(t.orgId, t.createdAt).where(sql`${t.kind} = 'tool_call'`).concurrently(),
    // The task list's count of a run's tool calls and its latest one, without reading the run's other steps.
    index("agent_run_steps_tool_call_run_idx").on(t.runId, t.seq).where(sql`${t.kind} = 'tool_call'`),
    // A computer brain's own calls by run (`cliWorkSql`), for the search of an agent's past work. Built concurrently.
    index("agent_run_steps_cli_tool_run_idx")
      .on(t.runId)
      .where(sql`${t.kind} = 'context' and ${t.data} ? 'cliTool'`)
      .concurrently(),
  ],
);

/**
 * What a person's message asked for (ADR 0254), as Jev read it when its first run started: `chat`, `question`,
 * `lookup`, `action`, `task` or `project` (`ASK_KINDS`), with the chance of that kind. The operator's time per task
 * reads it; its times come from the runs and messages of the ask's stretch. One row per ask (a message is partitioned,
 * so no foreign key to it); none where Jev wasn't asked or didn't answer.
 */
export const askKinds = pgTable(
  "ask_kinds",
  {
    messageId: uuid().primaryKey(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text().notNull(),
    p: real().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.orgId, t.createdAt)],
);

/**
 * `image`: pictures made through the gateway (ADR 0197), billed like an agent's own calls when an agent asked; `video`:
 * clips made the same way (ADR 0293); `voice`: an agent's spoken answers in a call (ADR 0298), recorded with the agent
 * but never held against its budget.
 */
export const usageKindEnum = pgEnum("usage_kind", [
  "agent",
  "router",
  "embedding",
  "summary",
  "image",
  "video",
  "voice",
]);

/**
 * One row per model call, written by the Model Gateway only. Same numbers in
 * both editions; Cloud turns them into invoices and plan limits.
 * `agent_id` is null for calls made for the organization rather than an agent
 * (router, embeddings, summaries); `kind` tells them apart.
 */
export const usageRecords = pgTable(
  "usage_records",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid(),
    kind: usageKindEnum().notNull().default("agent"),
    runId: uuid().references(() => agentRuns.id, { onDelete: "set null" }),
    /** Null when the platform key paid (Cloud). */
    credentialId: uuid().references(() => providerCredentials.id, { onDelete: "set null" }),
    provider: text().notNull(),
    /** Model that actually answered (may differ from the requested one after a server-side fallback). */
    model: text().notNull(),
    requestedModel: text().notNull(),
    inputTokens: integer().notNull(),
    outputTokens: integer().notNull(),
    cacheReadTokens: integer().notNull().default(0),
    cacheWriteTokens: integer().notNull().default(0),
    /** Cost in nano-USD (1e-9 USD), computed from `MODEL_CATALOG` at call time. */
    costNanoUsd: bigint({ mode: "number" }).notNull(),
    /**
     * The stream failed midway: tokens are what the provider reported before
     * failing, or counted/estimated (docs/adr/0012-budget-reservation-and-usage.md).
     */
    partial: boolean().notNull().default(false),
    /** Priced at an estimate: a model a workspace's key listed before the catalog had its prices (`ModelInfo.estimated`). */
    costEstimated: boolean().notNull().default(false),
    /**
     * Who it is billed to: `org` for model calls and embeddings, also when the
     * platform model key paid (`credentialId` null), `platform` for internal
     * services on this server's own keys (Jev, with its TypeSafe key),
     * `plan` for a computer brain's plan, and `server` for what whoever runs
     * the server asked about the workspace, with no agent or run. Org usage
     * reports keep `platform` rows apart and never hold `server` ones.
     */
    billedTo: text().notNull().default("org"),
    /**
     * A plan row's computer and the account it spent (`machine_accounts.id`; null with a computer: that
     * computer's own sign-in). Null on API rows, and on plan rows from before accounts were recorded.
     * No foreign keys: the history outlives a removed account or computer.
     */
    machineId: uuid(),
    brainAccountId: uuid(),
    /**
     * The person behind the run at call time (ADR 0141): who asked, or a routine's creator. Null for calls nobody is
     * behind (an agent's own work, the router, embeddings) and rows from before it was recorded. No foreign key: the
     * history outlives a member who left.
     */
    personId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    index().on(t.orgId, t.agentId, t.createdAt),
    index().on(t.orgId, t.createdAt),
    index().on(t.orgId, t.personId, t.createdAt),
    // The operator's work analytics read every workspace's usage in a range of dates.
    index().on(t.createdAt),
    // Usage by run (the task list, routines, cost): read per run id, never by time.
    index().on(t.runId),
    // The platform AI cap's month sum (`platformSpendNano`), read from the index alone: the cost is in it. Most rows
    // of a busy workspace are its platform calls.
    index("usage_records_platform_month_idx")
      .on(t.orgId, t.createdAt, t.costNanoUsd)
      .where(sql`${t.billedTo} = 'platform'`)
      .concurrently(),
  ],
);

/**
 * Per-agent spend counter for one calendar month (UTC). The Model Gateway
 * reserves the worst-case cost of a call here (row lock) before calling and
 * settles to the actual cost after, so concurrent runs can't overshoot the
 * budget (docs/adr/0012-budget-reservation-and-usage.md).
 */
export const agentBudgetPeriods = pgTable(
  "agent_budget_periods",
  {
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    periodStart: date({ mode: "string" }).notNull(),
    spentNanoUsd: bigint({ mode: "number" }).notNull().default(0),
    reservedNanoUsd: bigint({ mode: "number" }).notNull().default(0),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.agentId, t.periodStart] }),
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    // A workspace's month (agents' statuses, the right hand's budget watch): the key starts with the agent.
    index().on(t.orgId, t.periodStart),
  ],
);

/**
 * A person's AI use for one calendar month (UTC), across every agent (ADR 0141): what the Model Gateway and the plan
 * brains add after each call (API cost, or the API-equivalent of a plan's tokens), read before the next one against
 * the person's monthly limit. `raised_limit_nano_usd`: an admin raised it for this month only; `requested_at`: the
 * person asked for more ("Pedir mais") and nobody answered yet.
 */
export const personUsageMonths = pgTable(
  "person_usage_months",
  {
    orgId: uuid().notNull(),
    personId: text().notNull(),
    periodStart: date({ mode: "string" }).notNull(),
    spentNanoUsd: bigint({ mode: "number" }).notNull().default(0),
    raisedLimitNanoUsd: bigint({ mode: "number" }),
    raisedByUserId: text(),
    requestedAt: timestamp({ withTimezone: true }),
    /** When this month's use first reached the limit in force then (cleared by a raise). */
    reachedAt: timestamp({ withTimezone: true }),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.personId, t.periodStart] }),
    foreignKey({
      columns: [t.orgId, t.personId],
      foreignColumns: [organizationMembers.orgId, organizationMembers.userId],
    }).onDelete("cascade"),
  ],
);

/** An open reservation. Released on settle, or when it expires (a worker died mid-call). */
export const budgetReservations = pgTable(
  "budget_reservations",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    periodStart: date({ mode: "string" }).notNull(),
    amountNanoUsd: bigint({ mode: "number" }).notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    index().on(t.agentId, t.expiresAt),
  ],
);

/**
 * What the router decided for one message without mentions (docs/adr/0013-router.md):
 * which strategy ranked the candidates, every candidate's score, and who was
 * picked after policy (threshold, at most 2, hop limit). Kept to compare
 * strategies over time.
 */
export const routingDecisions = pgTable(
  "routing_decisions",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    channelId: uuid().notNull(),
    messageId: uuid().notNull(),
    /**
     * Who decided (ADR 0074): `jev`, `llm:<model>`, `plan:<kind>`, `rule:<name>`, `none` (nobody could read
     * it), `no_ai`, a mention's judge, or another implementation's name.
     */
    strategy: text().notNull(),
    candidates: jsonb().$type<{ agentId: string; score: number }[]>().notNull(),
    /** Need-any-agent probability, when the strategy reports one. */
    needsAgentScore: real(),
    selectedAgentIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    /** Code's markers first (`follow-up`), then the deciding step's words after its name (`jev: …`). */
    reason: text(),
    /** The router's steps that failed before one decided (`jev: TypeSafe answered 529`), or `no_ai`. */
    error: text(),
    /** Agents code left out of `candidates` before any step read the message, and why (`out_of_office`). */
    dropped: jsonb().$type<{ agentId: string; why: "out_of_office" }[]>(),
    usageRecordId: uuid(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.messageId), index().on(t.orgId, t.createdAt)],
);

export const approvalStatusEnum = pgEnum("approval_status", [
  "pending",
  "approved",
  "refused",
  "expired",
  /** Its run was canceled. */
  "canceled",
]);

/**
 * Who decides an approval an agent asked with `request_approval` (ADR 0126), or one in a person's own mailbox (its
 * owner, ADR 0038).
 */
export interface ApprovalApprovers {
  /** The people asked: those named and the holders of the role named; empty: the agent's owner and admins. */
  userIds: string[];
  /** Who decides, as the card says it ("Diretoria", "Ana, Bruno"). */
  label: string;
  /** The person behind the run that asked: never decides it, unless `requesterDecides`. */
  requestedBy: string | null;
  /** The requester holds the role named: they may decide it, and the card says so. */
  requesterDecides: boolean;
  /** Only `userIds` decide it, admins too: someone else asked to act in that person's own mailbox. */
  required?: boolean;
  /**
   * An action in one person's own connection: listed only to `userIds` and to who is in its conversation, never to
   * admins or the agent's owner for being them (ADR 0099 addendum).
   */
  personal?: boolean;
}

/**
 * A sensitive action an agent wants to take (docs/adr/0015). Bound to the
 * exact action: `action_hash` = SHA-256 of the canonical JSON of (tool,
 * scope, connection, params); only that is ever executed. Who may decide:
 * the agent's owner (`owner_user_id`, snapshot at creation) and org admins.
 */
export const approvals = pgTable(
  "approvals",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    /** The run that asked; null for a mission's executor asking through the `agentes` MCP server (ADR 0029). */
    runId: uuid().references(() => agentRuns.id, { onDelete: "cascade" }),
    /** Asked by a mission's executor (`request_approval`): the decision resumes that task's session, not a run. */
    missionId: uuid(),
    missionTaskId: uuid(),
    agentId: uuid().notNull(),
    channelId: uuid().notNull(),
    threadRootId: uuid().notNull(),
    /** The chat message showing the request (a card). */
    messageId: uuid(),
    /** Tool-use id in the run's transcript, to answer the model. */
    toolUseId: text().notNull(),
    tool: text().notNull(),
    scope: text().notNull(),
    connectionId: uuid(),
    params: jsonb().$type<Record<string, unknown>>().notNull(),
    actionHash: text().notNull(),
    /** Human summary, e.g. "Merge PR #42 into main". */
    title: text().notNull(),
    detail: text().notNull().default(""),
    /** The agent's own reason, required on every request (ADR 0053): what it found and why this action. */
    why: text().notNull().default(""),
    /**
     * Asked while nobody was watching (ADR 0053): `{ kind: "routine" | "unattended", routineId?,
     * routineName?, mail?, stranger?, inside? }`. The card and the notification say so, but where an email started the
     * run (`mail` a member's, `stranger` a stranger's, whose refusal teaches nothing): they show the email. Null when a
     * person was behind the run. `inside`: it may hold something from inside the workspace, so approving it takes having
     * read it whole. `door`: its company's door holds the tool, whoever was behind the run (`approval-doors.ts`).
     */
    origin: jsonb().$type<Record<string, unknown>>(),
    status: approvalStatusEnum().notNull().default("pending"),
    ownerUserId: text(),
    /**
     * The agent's owner role when it asked (`agents.owner_role_id`, ADR 0085 addendum of 2026-11-21), beside
     * `owner_user_id`: whoever holds it when deciding decides. No foreign key, like `owner_user_id`: a deleted role
     * simply matches nobody.
     */
    ownerRoleId: uuid(),
    decidedByUserId: text(),
    decidedAt: timestamp({ withTimezone: true }),
    /** Why it was refused (fed back to the model and to agent lessons). */
    reason: text(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    /** When approvers were last emailed about it (reminder digest). */
    remindedAt: timestamp({ withTimezone: true }),
    /** Set once when the approved action runs: never twice. */
    executedAt: timestamp({ withTimezone: true }),
    result: jsonb().$type<Record<string, unknown>>(),
    /**
     * "Aprovar sempre", decided by the Tool Gateway when it asked: the kind a decider may approve for good (the
     * server's own tool name and the actions it wraps, `approval_rules`). Null = not offered.
     */
    approveAlways: jsonb().$type<{ tool: string; actions: string[]; routineId?: string }>(),
    /**
     * Why the Tool Gateway offered no "Aprovar sempre" when it asked, for the card to say beside the faint choice (ADR
     * 0273, addendum of 2026-12-16): `level` (the agent always asks), `mail` (a mailbox's tool), `outside` (a run a
     * webhook or an integration app fed), `asked` (a tool whose job is asking), `once` (anything else). Null: offered,
     * or a request from before the column.
     */
    approveAlwaysOff: text(),
    /**
     * Approved ahead (ADR 0015 addendum, 2026-10-31): the routine whose run at `run_at` (that run's slot) this exact
     * action is for. Once approved, that run does it without asking until `run_at` plus a short grace. Both null for
     * an action that runs as soon as it is approved.
     */
    routineId: uuid(),
    runAt: timestamp({ withTimezone: true }),
    /**
     * Why nobody was asked about an action set ahead (ADR 0338), so its run lets it out only while that still holds:
     * `never` (the agent never asks), `order` (the person's own words asked for the post), `rule` (a saved "Aprovar
     * sempre") or `free` (a call of it opens no card). Null: a person decides it, or `never` in a row from before this.
     */
    unaskedFor: text().$type<"never" | "order" | "rule" | "free">(),
    /**
     * Asked with `request_approval` (ADR 0126): who decides it, snapshot when it was asked. Null: the agent's owner
     * and whoever may approve actions, as for any other approval.
     */
    approvers: jsonb().$type<ApprovalApprovers>(),
    /**
     * The person behind the run that asked (`accountablePerson`), when there was one: whoever covers someone never
     * decides their own request (`approval_covers`).
     */
    requestedByUserId: text(),
    /**
     * Merge, deploy, rollback, sends, deletes and the like (`highRisk` in the Tool Gateway): a cover decides these only
     * when the person turned that on. Rows from before the column count as high risk.
     */
    highRisk: boolean().notNull().default(true),
    /** Decided by someone covering this person (`approval_covers`): "Aprovado por Bruno, cobrindo Ana". */
    decidedForUserId: text(),
    /** The AI app the person decided it through (`/mcp`, ADR 0119 addendum of 2026-12-08): its card names it. */
    decidedViaApp: text(),
    /** Canceled because the agent asked the same action again in a later turn: the newer request. */
    supersededById: uuid(),
    /**
     * The other runs' requests its run was told were already waiting in its conversation when it started (`heldHere`,
     * ADR 0182 addendum of 2026-11-24): once approved, it runs only after these settle. Emptied by "Rodar este agora".
     */
    afterIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    /**
     * Another system's request, shown here (`outside_asks`, ADR 0273): only that system decides it, so nothing here
     * moves it but what that system answered.
     */
    outside: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    unique().on(t.runId, t.toolUseId),
    index().on(t.orgId, t.status, t.createdAt),
    index().on(t.expiresAt).where(sql`${t.status} = 'pending'`),
    index().on(t.routineId, t.runAt).where(sql`${t.runAt} is not null`),
    // Pending approvals per agent (`agentDetail`) and per thread (`listThreads`).
    index("approvals_org_agent_status_idx").on(t.orgId, t.agentId, t.status),
    index("approvals_org_thread_pending_idx")
      .on(t.orgId, t.threadRootId)
      .where(sql`${t.status} = 'pending' and ${t.threadRootId} is not null`),
  ],
);

/**
 * A request another system holds for a person's approval (ADR 0273), as this server last read it there: one row for
 * each time it was asked. Its card, when it has one, is the `approvals` row `approval_id` names.
 */
export const outsideAsks = pgTable(
  "outside_asks",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** The channel it came through (`APPROVAL_CHANNELS`' name), the request's id there and when it was asked. */
    source: text().notNull(),
    ref: text().notNull(),
    issuedAt: timestamp({ withTimezone: true }).notNull(),
    /** The link that names it there: what is read and decided. */
    review: text().notNull(),
    state: text().notNull(),
    title: text().notNull(),
    /** The digest it gave for its words when last read; null: only the other system's own page decides it. */
    shown: text(),
    /** Its card now: a request whose words changed gets a new one, and the old one is closed. */
    approvalId: uuid().references(() => approvals.id, { onDelete: "set null" }),
    /** When to read it again though no word of it came: past its deadline, or after a press whose answer is unknown. */
    readAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.orgId, t.source, t.ref, t.issuedAt),
    uniqueIndex().on(t.approvalId),
    index().on(t.readAt).where(sql`${t.readAt} is not null`),
  ],
);

/**
 * "Quem aprova por mim" (ADR 0139): one person who decides, in this person's name, the approvals asked of them
 * personally (as the agent's owner, or named by `request_approval`), always or only while their status says they are
 * out of office, until `ends_at`. Never what the cover asked for, a mailbox's actions or access for good; merge,
 * deploy and other high-risk actions only with `risky`. Gone when either person leaves the workspace.
 */
export const approvalCovers = pgTable(
  "approval_covers",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid().notNull(),
    fromUserId: text().notNull(),
    toUserId: text().notNull(),
    mode: text().$type<"always" | "while_out">().notNull().default("while_out"),
    risky: boolean().notNull().default(false),
    endsAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.orgId, t.fromUserId],
      foreignColumns: [organizationMembers.orgId, organizationMembers.userId],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.orgId, t.toUserId],
      foreignColumns: [organizationMembers.orgId, organizationMembers.userId],
    }).onDelete("cascade"),
    unique().on(t.orgId, t.fromUserId),
    index().on(t.orgId, t.toUserId),
  ],
);

/**
 * "O Gerente aprova por você" (ADR 0139 §2): whether the workspace's right hand decides, in this person's name, the
 * cards other agents post from their own request, for which of the two kinds, up to which budget per agent. The day
 * and month caps are code (`RIGHT_HAND_CAPS`). `paused_at`: three of its decisions undone in a week stopped it until
 * the person turns it back on.
 */
export const rightHandApprovals = pgTable(
  "right_hand_approvals",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid().notNull(),
    userId: text().notNull(),
    enabled: boolean().notNull().default(false),
    newAgents: boolean().notNull().default(true),
    agentChanges: boolean().notNull().default(true),
    budgetCapNanoUsd: bigint({ mode: "number" }).notNull().default(20_000_000_000),
    guidance: text().notNull().default(""),
    pausedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.orgId, t.userId],
      foreignColumns: [organizationMembers.orgId, organizationMembers.userId],
    }).onDelete("cascade"),
    unique().on(t.orgId, t.userId),
  ],
);

/**
 * One per card the right hand looked at for someone (ADR 0139 §2): approved (applied as them) or passed to them, with
 * its reason ("Por quê?"). The caps, Desfazer, the daily entry and the auto-pause read these rows. `budget_added`:
 * what the decision added to the workspace's monthly budgets, counted against the month's cap.
 */
export const rightHandDecisions = pgTable(
  "right_hand_decisions",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    forUserId: text().notNull(),
    rightHandId: uuid().notNull(),
    kind: text().$type<"agent_new" | "agent_settings">().notNull(),
    /** The card's message (messages are partitioned: no foreign key). */
    messageId: uuid().notNull(),
    proposedByAgentId: uuid(),
    /** `deciding` while its call runs (it holds its place under the caps). */
    outcome: text().$type<"deciding" | "approved" | "passed">().notNull(),
    reason: text().notNull().default(""),
    /** A decision call was made (the day's cap counts these). */
    called: boolean().notNull().default(false),
    budgetAddedNanoUsd: bigint({ mode: "number" }).notNull().default(0),
    /** The agent it created or changed. */
    targetAgentId: uuid(),
    undoneAt: timestamp({ withTimezone: true }),
    undoneByUserId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.orgId, t.messageId), index().on(t.orgId, t.forUserId, t.createdAt)],
);

/**
 * "Aprovar sempre" (docs/adr/0015): a kind of call one agent makes without asking again, approved for good by
 * someone who decides its approvals. The kind is the connection, the server's own tool name and, for a tool that
 * runs other actions (Composio's executor), one wrapped action (`''`: the tool itself). Params are never part of
 * it. The Tool Gateway reads it fresh before every request it would make; it never grants access. A command on
 * the agent's computer has no connection: `tool` is `command` and `action` its kind (`gh issue create`).
 */
export const approvalRules = pgTable(
  "approval_rules",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    connectionId: uuid().references(() => connectorConnections.id, { onDelete: "cascade" }),
    tool: text().notNull(),
    action: text().notNull().default(""),
    createdByUserId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    unique().on(t.agentId, t.connectionId, t.tool, t.action),
    uniqueIndex("approval_rules_no_connection").on(t.agentId, t.tool, t.action).where(sql`${t.connectionId} is null`),
    index().on(t.connectionId),
  ],
);

/**
 * Act with undo (ADR 0037 round 2): an internal, reversible change an agent
 * made with a tool (an issue, a memory, a routine, a channel member, a wiki
 * page, a thread). Written with the change; linked to the run's reply
 * (`message_id`) so the message shows it as a receipt with "Desfazer".
 * `before`/`after`: what is needed to invert and to detect someone else's
 * change since. `undone_at` set = currently undone (redo clears it);
 * `undoable_until` moves forward on every undo or redo.
 */
export const agentActions = pgTable(
  "agent_actions",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    /** The run that made the change (no foreign key: receipts outlive pruned runs). */
    runId: uuid(),
    agentId: uuid().notNull(),
    channelId: uuid().notNull(),
    /** The run's reply (set when it is posted). */
    messageId: uuid(),
    /** The person the agent worked for (the trigger message's author); null for routines and agents. */
    requestedByUserId: text(),
    kind: text().notNull(),
    targetType: text().notNull(),
    targetId: text().notNull(),
    /** Label of the target for the receipt (`number`, `title`, `name`…) and the summary's params. */
    target: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    params: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    before: jsonb().$type<Record<string, unknown>>(),
    after: jsonb().$type<Record<string, unknown>>(),
    /** Bookkeeping of undo/redo (e.g. the wiki version an undo wrote). */
    state: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    undoableUntil: timestamp({ withTimezone: true }).notNull(),
    undoneAt: timestamp({ withTimezone: true }),
    undoneByUserId: text(),
    redoneAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    index().on(t.orgId, t.messageId),
    index().on(t.runId),
    // A skill's page lists the agents' changes to it.
    index().on(t.orgId, t.targetId),
  ],
);

/**
 * What an agent may do: one row per granted scope (docs/adr/0015, 0016).
 * `connection_id` null = a built-in tool scope (e.g. `context:read`);
 * otherwise a scope of one org connector connection (e.g. `github:pr.merge`).
 * The Tool Gateway checks this table on every call; prompts never matter.
 */
export const agentScopes = pgTable(
  "agent_scopes",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    connectionId: uuid(),
    scope: text().notNull(),
    grantedByUserId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    unique().on(t.agentId, t.connectionId, t.scope).nullsNotDistinct(),
    // A connection's grants across agents (a mailbox's or a database's people and agents).
    index().on(t.connectionId).where(sql`${t.connectionId} is not null`),
  ],
);

/**
 * The GitHub repositories an agent may use (`owner/name`, or `owner/*` for a
 * whole account), in order: the first is where it starts when nobody names
 * one. No rows = every repository the organization's GitHub reaches. The git
 * proxy and the Tool Gateway check it on every call (reads included).
 */
export const agentRepositories = pgTable(
  "agent_repositories",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    repo: text().notNull(),
    position: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    unique().on(t.agentId, t.repo),
  ],
);

export const agentQuestionStatusEnum = pgEnum("agent_question_status", [
  "open",
  "answered",
  "expired",
  /** Its run was canceled. */
  "canceled",
  /** A person skipped it: the run goes on without an answer. */
  "dismissed",
]);

/**
 * A question an agent asked a person (`ask_user`). The run waits
 * (`waiting_input`) until someone answers in the thread or through the API,
 * or the question expires; the answer goes back to the model as the tool
 * result.
 */
export const agentQuestions = pgTable(
  "agent_questions",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    runId: uuid()
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    agentId: uuid().notNull(),
    channelId: uuid().notNull(),
    /** Thread it was asked in; null = the main timeline (flat DMs). */
    threadId: uuid(),
    /** The chat message carrying the question. */
    messageId: uuid(),
    toolUseId: text().notNull(),
    text: text().notNull(),
    choices: text().array(),
    /** `location`: the agent asked for the person's location (`ask_location`, ADR 0277); `question`: `ask_user`. */
    kind: text().$type<"question" | "location">().notNull().default("question"),
    /** The one person it is for: only they answer it, and it waits on nobody else. Null: anyone in the conversation. */
    requestedForUserId: text(),
    status: agentQuestionStatusEnum().notNull().default("open"),
    /** What the agent reads. For a location, the point itself: never shown on the card (ADR 0277). */
    answer: text(),
    /**
     * A shared location as its card shows it (ADR 0277): the place the person's device named, kept only where the
     * asker alone reads, and whether the point was approximate.
     */
    sharedLocation: jsonb().$type<{ address: string | null; approximate: boolean }>(),
    answeredByUserId: text(),
    answeredAt: timestamp({ withTimezone: true }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    unique().on(t.runId, t.toolUseId),
    index().on(t.channelId, t.status),
    index().on(t.expiresAt).where(sql`${t.status} = 'open'`),
    // What a workspace's agents asked, in a range of dates (the operator API).
    index().on(t.orgId, t.createdAt),
  ],
);

export const agentConsultationStatusEnum = pgEnum("agent_consultation_status", [
  "open",
  "answered",
  "expired",
  "failed",
]);

/** A question (`ask_agent`) or work handed off (`tell_agent`): both come back by themselves (ADR 0095). */
export const agentConsultationKindEnum = pgEnum("agent_consultation_kind", ["question", "note"]);

/**
 * One agent asking another (`ask_agent`, ADR 0034) or handing it work (`tell_agent`, ADR 0095): the message goes to
 * a private DM between the two agents, the other agent runs there, and what comes of it goes back to the
 * conversation of the run that sent it.
 */
export const agentConsultations = pgTable(
  "agent_consultations",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    /** The run that asked or handed it off. */
    askerRunId: uuid()
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    askerAgentId: uuid().notNull(),
    targetAgentId: uuid().notNull(),
    /** The private DM between the two agents. */
    channelId: uuid().notNull(),
    /** The question or the note as posted there (the other agent's run's trigger). */
    messageId: uuid().notNull(),
    targetRunId: uuid(),
    waitId: text().notNull(),
    question: text().notNull(),
    /** Agents already in this chain of consultations (no cycles). */
    chain: uuid().array().notNull(),
    status: agentConsultationStatusEnum().notNull().default("open"),
    kind: agentConsultationKindEnum().notNull().default("question"),
    /** Once closed, what came of it; while open, what came back so far from agents its run handed part to. */
    answer: text(),
    /**
     * How it closed, for people (`ConsultationCloseReason` in the engine): `answer` is written for the agent that
     * asked, in English, so the apps word it from this. Null while open and on rows closed before the column.
     */
    closeReason: text(),
    answeredAt: timestamp({ withTimezone: true }),
    /** The sender heard what came of it, or there was nothing worth telling it (a note's acknowledgement). */
    reportedAt: timestamp({ withTimezone: true }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /**
     * The person behind the asking run when it was made (`runAuthorityById`), never changed; null with nobody behind
     * it (a routine's work) and on rows made before the column.
     */
    forUserId: text(),
    /**
     * The asking run had read outside content when it made this (`runReadOutside`), never changed: its words relay
     * that content. The question's own message carries the same mark for the agent that answers; a task's start line
     * is the server's and carries none.
     */
    askerReadOutside: boolean().notNull().default(false),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.askerAgentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.orgId, t.targetAgentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    unique().on(t.messageId),
    index().on(t.askerRunId),
    index().on(t.expiresAt).where(sql`${t.status} = 'open'`),
    index().on(t.targetRunId),
    index().on(t.orgId, t.askerAgentId, t.createdAt),
    // The hand-over of a task, found by the task's conversation.
    index().on(t.orgId, t.channelId),
    // What other agents handed an agent for a person, newest first (`handedFor`).
    index("agent_consultations_handed_for_idx").on(t.orgId, t.targetAgentId, t.forUserId, t.createdAt),
  ],
);

export const secretRequestStatusEnum = pgEnum("secret_request_status", [
  "pending",
  "delivered",
  "declined",
  "expired",
  "canceled",
]);

/**
 * An agent asked a person for a secret for its computer (ADR 0027). The value
 * never comes here: the browser seals it to `publicKey` (made on the
 * computer, which keeps the private key) and we only relay the box. No column
 * holds the value or the box, on purpose.
 */
/** One of a request's `items`: what is asked, and how the person answered it. */
export interface SecretRequestItem {
  /** The agent's name for it: a key's variable name (`STRIPE_API_KEY`), a login's handle. */
  name: string;
  kind: "login" | "key";
  label: string | null;
  /** A login's site (`https://host`). */
  site: string | null;
  username: string | null;
  purpose: string;
  /** Where the person gets it (a provider's API keys page). */
  help: string | null;
  /** `saved` by the person on the card, `skipped` by them, `shared`: the Vault already shared it with the agent. */
  state: "saved" | "skipped" | "shared" | null;
  /** The Vault item that answered it. */
  itemId: string | null;
}

export const secretRequests = pgTable(
  "secret_requests",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    runId: uuid()
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    agentId: uuid().notNull(),
    channelId: uuid().notNull(),
    /** Thread it was asked in; null = the main timeline (flat DMs). */
    threadId: uuid(),
    /** The chat message carrying the card. */
    messageId: uuid(),
    toolUseId: text().notNull(),
    /** The only person who may answer: whoever started the run. */
    requestedForUserId: text().notNull(),
    /** `GITHUB_TOKEN`…: the agent's own name for it. People read `label`. */
    name: text().notNull(),
    /** What people read instead of `name` ("Senha da Conta Google"), in the agent's words; null: the apps derive one. */
    label: text(),
    purpose: text().notNull(),
    /**
     * `site`: only the agent browser types it, on `site`, never its commands (a runner that says it can, ADR 0027);
     * a site's password on an older runner is `env`, with `site` set.
     */
    targetKind: text().notNull().$type<"env" | "file" | "site">(),
    targetPath: text(),
    /** The connected machine holding the key (ADR 0025). */
    machineId: uuid(),
    /**
     * For a password the agent's browser types (ADR 0040): the only site
     * (`https://host[:port]`) it may be typed on. Shown to the person.
     */
    site: text(),
    /** A site password's username, when the agent knows it: the card prefills "Save to the Vault" with it (ADR 0144). */
    username: text(),
    /** The username the person typed on the card: for the agent alone, never in the card other people see. */
    typedUsername: text(),
    /** Answered by sharing this Vault item with the agent: nothing went to the computer (ADR 0144 §6). */
    vaultItemId: uuid(),
    /** A one-time code typed into this many boxes (ADR 0144); null unless the request is for a code. Never saved. */
    codeDigits: smallint(),
    /**
     * Several logins and keys asked in one card, each kept in the Vault for the agent as the person answers it; null for a
     * single secret for the computer. Never a value.
     */
    items: jsonb().$type<SecretRequestItem[]>(),
    /** The computer's public key for this request (raw P-256, base64). */
    publicKey: text().notNull(),
    status: secretRequestStatusEnum().notNull().default("pending"),
    deliveredAt: timestamp({ withTimezone: true }),
    deliveredSize: integer(),
    /** Removed from the computer (the row stays for the record). */
    removedAt: timestamp({ withTimezone: true }),
    /** When asked, the agent already held this name on this computer: a delivery replaces that value. */
    replaces: boolean().notNull().default(false),
    /** Why a `canceled` request closed; null on what closed before this was kept. */
    endReason: text().$type<"run_stopped" | "withdrawn" | "person_left" | "superseded" | "computer_changed">(),
    /** The newer request that took this one's place (`endReason: superseded`). */
    supersededBy: uuid(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    unique().on(t.runId, t.toolUseId),
    index().on(t.agentId, t.status),
    index().on(t.expiresAt).where(sql`${t.status} = 'pending'`),
    // What a workspace's agents asked, in a range of dates (the operator API).
    index().on(t.orgId, t.createdAt),
  ],
);

/**
 * Background tasks on a connected machine (ADR 0029 section 4): started by an
 * agent's `start_task`, run detached by the runner, and finished by its
 * `task.done`, which wakes the conversation. `interrupted`: the process went
 * away without an exit (the machine went offline); `ended_at` null means it
 * may still come back or be resumed, set means that was final.
 */
export const machineTaskStatusEnum = pgEnum("machine_task_status", [
  "queued",
  "running",
  "interrupted",
  "done",
  "failed",
  "canceled",
]);

export const machineTasks = pgTable(
  "machine_tasks",
  {
    /** Also the runner's task id. */
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    /** The id its computer knows the agent by when it isn't the agent's own: a seat of the right hand (ADR 0175). */
    scopeId: uuid(),
    machineId: uuid()
      .notNull()
      .references(() => machines.id, { onDelete: "cascade" }),
    channelId: uuid().notNull(),
    /** The thread it reports to; null = the main timeline (a flat DM). */
    threadRootId: uuid(),
    /** The run whose `start_task` started it (null: resumed by the server). */
    runId: uuid().references(() => agentRuns.id, { onDelete: "set null" }),
    /** The person behind that run (who the agent works for); null for routines and other agents' chains. */
    requestedByUserId: text(),
    /** A mission's task (its main session or an item's): its end goes to the mission, not to an agent run. */
    missionId: uuid().references(() => missions.id, { onDelete: "set null" }),
    title: text().notNull(),
    /** `claude`, `codex` or `shell`. */
    executor: text().notNull(),
    /** What the runner ran (capped); never secrets of ours. */
    command: text().notNull().default(""),
    /** The prompt for an executor (kept to resume it); capped. */
    prompt: text(),
    /** Claude Code's session (the thread id), resumed after an interruption. */
    sessionId: text(),
    branch: text(),
    /** Where it ran, relative to the agent's folder. */
    cwd: text(),
    status: machineTaskStatusEnum().notNull().default("queued"),
    exitCode: integer(),
    signal: text(),
    seconds: integer(),
    lastLine: text(),
    /**
     * The latest human lines (at most 50, oldest first), from `task.event`:
     * "Ver saída" when the computer is offline. Throttled like the events.
     */
    recentLines: jsonb().$type<string[]>().notNull().default([]),
    /** A pull request the task opened (from the executor's tools or its output). */
    prUrl: text(),
    /** Files it touched (relative paths, at most 50). */
    files: jsonb().$type<string[]>().notNull().default([]),
    /** The executor's final answer or the last lines of output (capped). */
    result: text(),
    /** `agent:<runId>` or a person's id, when someone canceled it. */
    canceledBy: text(),
    /** The task this one resumes after an interruption, and how many resumes the chain had. */
    resumedFromId: uuid(),
    resumedTaskId: uuid(),
    resumeCount: integer().notNull().default(0),
    /**
     * A mission task's executor stopped to wait for people (a blocking
     * `ask_decision`, `request_review` or `request_approval`): `decision`,
     * `review` or `approval`. Its end then means "waiting", not "done".
     */
    waitingFor: text(),
    /**
     * A mission task's kind (ADR 0044): `write` (one at a time in the
     * mission's folder, ending in a commit), `read` (in parallel, read only)
     * or `setup` (prepares the folder); null for other tasks. Validated in code.
     */
    mode: text(),
    /** `HEAD` when a write item started and after its commit at the end (equal: nothing changed). */
    startSha: text(),
    endSha: text(),
    /**
     * A task waiting in our queue (status `queued`): what to send the runner
     * when it may start (its mission's folder is free, the computer has a
     * slot or is back). Cleared when it is claimed to start.
     */
    startRequest: jsonb().$type<Record<string, unknown>>(),
    /** The conversation was woken for its end (the `machine.task_done` job ran). */
    wokeAt: timestamp({ withTimezone: true }),
    startedAt: timestamp({ withTimezone: true }),
    endedAt: timestamp({ withTimezone: true }),
    lastEventAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    index().on(t.machineId, t.status),
    index().on(t.orgId, t.agentId, t.createdAt),
    index().on(t.orgId, t.channelId, t.threadRootId),
    index().on(t.missionId),
    index().on(t.runId).where(sql`${t.runId} is not null`),
    // One live task per mission session: two resumes of the same session never run at once (ADR 0029).
    uniqueIndex("machine_tasks_live_session")
      .on(t.missionId, t.sessionId)
      .where(sql`${t.missionId} is not null and ${t.sessionId} is not null and ${t.endedAt} is null`),
  ],
);

/**
 * What an agent keeps running on its computer (`keep_running`, ADR 0176): a hold the runner takes as the computer's
 * standard "don't go idle" lock, bound to one of its programs (`pid`), its browser, or a time (`until`). The words
 * people read are here only, never on the computer. Live while `ended_at` is null and `until` hasn't passed.
 */
export const machineHolds = pgTable(
  "machine_holds",
  {
    /** Also the runner's hold id. */
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    machineId: uuid()
      .notNull()
      .references(() => machines.id, { onDelete: "cascade" }),
    /** The run whose `keep_running` took or last changed it. */
    runId: uuid().references(() => agentRuns.id, { onDelete: "set null" }),
    /** What is kept, as people read it ("Telegram bot for the support group"). */
    what: text().notNull(),
    why: text().notNull(),
    pid: integer(),
    browser: boolean().notNull().default(false),
    /** The command that starts its program again, credentials masked: the agent reads it after the computer restarts. */
    restart: text(),
    until: timestamp({ withTimezone: true }),
    endedAt: timestamp({ withTimezone: true }),
    endReason: text().$type<"exited" | "expired" | "stopped_by_person" | "ended_by_agent" | "restarted">(),
    endedByUserId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    index().on(t.orgId, t.agentId, t.createdAt),
    index().on(t.machineId).where(sql`${t.endedAt} is null`),
    index().on(t.runId).where(sql`${t.runId} is not null`),
  ],
);

/**
 * An agent's request for a folder on its connected computer (ADR 0036 §8,
 * `request_folder_access`). The person decides on the machine; the runner
 * reports `access.decided`, and the server posts the outcome in the thread
 * the request came from and wakes the agent there (`woke_at`, once).
 */
export const machineAccessRequests = pgTable(
  "machine_access_requests",
  {
    /** Also the runner's request id. */
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    machineId: uuid()
      .notNull()
      .references(() => machines.id, { onDelete: "cascade" }),
    /** Where the agent asked: the outcome is posted there and wakes it there. */
    channelId: uuid().notNull(),
    /** The thread; null = the main timeline (a flat DM). */
    threadRootId: uuid(),
    runId: uuid().references(() => agentRuns.id, { onDelete: "set null" }),
    /** The person the agent worked for (the woken run's audience). */
    requestedByUserId: text(),
    /** Absolute path on the machine, as the agent asked for it. */
    path: text().notNull(),
    reason: text().notNull().default(""),
    /** `pending`, `granted`, `denied`, `expired` or `failed` (never reached the machine). */
    status: text().notNull().default("pending"),
    /** `agent` or `all` when granted. */
    scope: text(),
    decidedAt: timestamp({ withTimezone: true }),
    /** The outcome was posted and the agent woken (the `machine.access_decided` job ran). */
    wokeAt: timestamp({ withTimezone: true }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    index().on(t.machineId, t.status),
    index().on(t.orgId, t.agentId, t.createdAt),
    index().on(t.runId).where(sql`${t.runId} is not null`),
  ],
);

/**
 * A person asks to talk to an agent whose "Quem pode falar" leaves them out, from their message that named it. Who
 * owns or manages the agent decides under that message (or from the inbox): `once` runs the agent on that message
 * alone, `always` follows their adding the person to its audience, `denied` keeps it quiet. One per message and agent.
 */
export const agentTalkAsks = pgTable(
  "agent_talk_asks",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid().notNull(),
    agentId: uuid().notNull(),
    channelId: uuid().notNull(),
    /** The person's message that named the agent (no foreign key: `messages` is partitioned). */
    messageId: uuid().notNull(),
    requesterUserId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** `pending`, `once`, `always` or `denied`. */
    status: text().notNull().default("pending"),
    decidedByUserId: text().references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    unique().on(t.messageId, t.agentId),
    index().on(t.orgId, t.channelId),
  ],
);

/**
 * Tokens of the runner's `agentes` MCP bridge (ADR 0032): issued when a
 * computer-brain run or a mission task starts, bound to the org, agent,
 * machine and that run (or task). The runner sends it with every tool call;
 * the server checks the hash, the machine, the expiry and that the run (or
 * task) is still live. Stored as SHA-256 only.
 */
export const runToolTokens = pgTable(
  "run_tool_tokens",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    agentId: uuid().notNull(),
    machineId: uuid()
      .notNull()
      .references(() => machines.id, { onDelete: "cascade" }),
    /** The run it acts for (a computer-brain turn); null for a mission task started by the server. */
    runId: uuid().references(() => agentRuns.id, { onDelete: "cascade" }),
    /** The mission task it acts for (its tools are the mission's); null for a run. */
    taskId: uuid().references(() => machineTasks.id, { onDelete: "cascade" }),
    /** SHA-256 (hex) of `agr_…`. */
    tokenHash: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.runId), index().on(t.taskId)],
);

/**
 * A clip an agent asked for (ADR 0293), from the moment it is handed to its provider until it is posted in the
 * conversation or fails. The `video.check` job asks the provider about `job_id` until it ends; `reservation_id` holds
 * the agent's budget meanwhile. Where it lands: `channel_id` and `thread_id` (the run's reply place), posted as the
 * agent's message with `caption`; `then` is what the agent said it would do with it (it is woken with the video).
 */
export const videoRequests = pgTable(
  "video_requests",
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    agentId: uuid().notNull(),
    runId: uuid(),
    /** The person behind the run (ADR 0141), billed with the agent. No foreign key: the history outlives them. */
    personId: text(),
    channelId: uuid().notNull(),
    threadId: uuid(),
    hop: integer().notNull().default(0),
    stretchId: uuid(),
    model: text().notNull(),
    prompt: text().notNull(),
    seconds: integer().notNull(),
    aspect: text().notNull(),
    resolution: text().notNull(),
    audio: boolean().notNull(),
    /** The pictures it starts and ends on (file ids), when it does. */
    firstFrameId: uuid(),
    lastFrameId: uuid(),
    /** What the agent's message with the clip says, and what it said it would do once the clip is made (`then`). */
    caption: text().notNull().default(""),
    followUp: text(),
    provider: text().notNull(),
    /** The key it was made with (null: the platform's), asked again with the same one. */
    credentialId: uuid(),
    /** The provider's job; null until it took the clip. */
    jobId: text(),
    reservationId: uuid(),
    /** `working` | `done` | `failed`. */
    status: text().notNull().default("working"),
    /** Why it failed: `blocked`, `budget`, `limit`, `no_key`, `provider`, `timeout` or `too_large`. */
    error: text(),
    /** The provider's own words about a failure, when it gave any (shown to the agent, never to people as is). */
    said: text(),
    /** The video's file, its usage row (once settled: never settled twice) and the message it was posted with. */
    fileId: uuid(),
    usageRecordId: uuid(),
    messageId: uuid(),
    checks: integer().notNull().default(0),
    costNanoUsd: bigint({ mode: "number" }).notNull().default(0),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    index().on(t.orgId, t.agentId, t.createdAt),
    index().on(t.orgId, t.status),
  ],
);
