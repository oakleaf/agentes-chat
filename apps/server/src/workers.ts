import type { ErrorReporter, PubSub, PushSender } from "@agenteschat/adapters";
import { type Database, ensureMessagePartitions } from "@agenteschat/db";
import {
  type ArtifactDeps,
  analyzeDatabase,
  type BrowserLive,
  CALENDAR_JOINS_JOB,
  CALL_SWEEP_JOB,
  type CallsEngine,
  CLI_RELEASES_JOB,
  type ConnectorDeps,
  type ContextDeps,
  claimStuckPhoneSetups,
  claimSweep,
  cleanAgentMail,
  clearOldOutboxPayloads,
  createAgentMailCatchUp,
  createAgentMailSweep,
  createOutboxPump,
  type DesktopControl,
  drainJobs,
  drainOutsideChannel,
  dropMissingAccounts,
  endLatePausedRuns,
  enqueue,
  enqueueAccountContacts,
  enqueueAutonomyReport,
  enqueueConsolidations,
  enqueueFirstDeliveryChecks,
  enqueueIdleReflections,
  enqueueOverdueAccountDeletions,
  enqueueOverdueDeletions,
  enqueueRightHandChecks,
  enqueueSkillUpdates,
  enqueueVaultSyncs,
  enqueueWaitingResets,
  enqueueWaitlistContacts,
  expireAgentProposalAsks,
  expireApprovals,
  expireBrowserHandoffs,
  expireCardAsks,
  expireConsultations,
  expireFolderRequests,
  expireQuestions,
  expireSecretRequests,
  type FeedbackFileDeps,
  finishSends,
  fireDueRoutines,
  type GitHubPollDeps,
  heldByMemory,
  isHandback,
  type JobHandlers,
  LANE_SLOW_FOR_MS,
  LANE_SLOW_MS,
  type Lane,
  type LaneLimits,
  LOOP_LATE_MS,
  listenForRunCancels,
  type MachineCaller,
  type MailDeps,
  MEETING_INVITES_JOB,
  type OutboxJob,
  type OutsideChannel,
  onceOnDatabase,
  type PluginDeps,
  pollGitHub,
  pollMailWatches,
  pollTelegramBots,
  postAutonomyDigests,
  pruneAgentPictures,
  pruneConfidential,
  pruneDeletionCodes,
  pruneDoneJobs,
  pruneEmailChanges,
  pruneJoinRequests,
  pruneMessageClientIds,
  pruneMessageVersions,
  pruneOperatorEvents,
  pruneRoutineHookCalls,
  pruneSurfaceRows,
  purgeApps,
  purgeDeletedArtifacts,
  purgeDeletedWikiPages,
  purgeTelegramUpdates,
  queueApprovalDigests,
  queueDomainChecks,
  queueSurfaceNudges,
  readDueOutsideAsks,
  reapRoutineRuns,
  recheckStuckPlans,
  reconcileComposioAccounts,
  reconcileComposioConnectors,
  reconcileWorks,
  recoverStaleRuns,
  refreshLearnedModels,
  refreshNativeTokens,
  refreshPlanModels,
  retryStoppedWidgets,
  runDueWikiGitSyncs,
  type SiteIcons,
  settleAllUnanswered,
  settlePlanNearLimits,
  sweepBrowserDevices,
  sweepEndedInboxes,
  sweepExpiredVoice,
  sweepFeedbackFiles,
  sweepFileUploads,
  sweepLiveActivityChannels,
  sweepPlugins,
  sweepSupportRequests,
  sweepWidgetDrafts,
  sweptBefore,
  type VoiceDeps,
  type WikiGitSyncDeps,
  wakeParkedWithRoom,
  wakeSnoozedNotifications,
  workerLive,
} from "@agenteschat/engine";
import { isExpectedError } from "./http/errors";
import type { Logger } from "./logger";

/** What each lane's jobs are, as an alarm says it. */
const LANE_WORDS: Record<Lane, string> = {
  quick: "Quick jobs (messages' routing, notifications, emails)",
  long: "Agents' runs",
  background: "Routines",
};

/**
 * The alarm of a lane whose jobs kept waiting for a slot (`laneAlarm`): which lane, and what to do. A worker process
 * shares a PostgreSQL database; the built-in one belongs to one process.
 */
export function slowLaneMessage(lane: Lane, builtInDatabase = false) {
  const ms = LANE_SLOW_MS[lane];
  const wait = ms >= 60_000 ? `${ms / 60_000} minutes` : `${ms / 1000} s`;
  const what = builtInDatabase
    ? "raise OUTBOX_MAX_IN_FLIGHT, or move to PostgreSQL to add worker processes"
    : "add a worker process (SERVER_ROLE=worker) on the same database";
  return `${LANE_WORDS[lane]} waited over ${wait} for a slot for ${LANE_SLOW_FOR_MS / 60_000} minutes: ${what}`;
}

/** An id from a job's payload, never the rest of it (it can hold people's text). */
const idOf = (value: unknown) => (typeof value === "string" ? value : undefined);

/**
 * A failed attempt of an outbox job, as an error line (so reported, with its kind and attempt) unless it is a worker
 * stopping, a refusal the engine expects, or a failure its code calls transient that will be tried again: one that
 * runs out of attempts is reported too.
 */
export function logJobFailure(log: Logger, job: OutboxJob, error: unknown, outcome: "retry" | "failed") {
  const transient = (error as { retryable?: unknown } | null)?.retryable === true && outcome === "retry";
  // `reported`: its handler already sent it to the error reports, grouped by what failed (`runCaptchaJobOrGiveUp`).
  const reported = (error as { reported?: unknown } | null)?.reported === true;
  const quiet = isHandback(error) || isExpectedError(error) || transient || reported;
  (quiet ? log.warn : log.error)("outbox job failed", {
    kind: job.kind,
    jobId: job.id,
    attempt: job.attempts,
    outcome,
    orgId: job.orgId ?? undefined,
    runId: idOf(job.payload.runId),
    agentId: idOf(job.payload.agentId),
    machineId: idOf(job.payload.machineId),
    error,
  });
}

export interface WorkerDeps {
  db: Database;
  handlers: JobHandlers;
  pubsub: PubSub;
  /** Memory jobs (idle reflection, nightly consolidation). */
  context?: ContextDeps;
  /** Drive files (purging deleted ones after 30 days). */
  artifacts?: ArtifactDeps;
  /** Feedback's pictures and videos (ADR 0160): the sweep under their purge jobs. */
  feedbackFiles?: FeedbackFileDeps;
  /** Voice recordings (deleting them past their retention, ADR 0100). */
  voice?: VoiceDeps;
  /** Calls with agents (ADR 0298): their idle end's sweep is queued every minute. */
  calls?: CallsEngine;
  /** Websites' icons (ADR 0278 §9), looked at again once a day, spread over it. */
  siteIcons?: SiteIcons;
  /** Other systems' approval channels (`APPROVAL_CHANNELS`, ADR 0273): their queues, and the requests due a read. */
  outsideChannels?: OutsideChannel[];
  /** Approval reminder emails. */
  approvalDigest?: { publicUrl: string; afterHours: number };
  /** People's mailboxes (ADR 0038): IMAP polling for routines, and Composio account checks. */
  mail?: { deps: MailDeps; pollSeconds: number };
  /** Agents have email addresses of their own (`AGENT_MAIL_*`, ADR 0333): their sweeps run only then. */
  agentMail?: { webhookUrl: string };
  /** Connectors of our own (ADR 0170): Telegram bots without a webhook are polled. */
  connectors?: ConnectorDeps;
  /** Connected Git repositories for wiki Markdown sync. */
  wikiGitSync?: WikiGitSyncDeps;
  /** The server's GitHub App: polled when GitHub's webhook doesn't reach the server (ADR 0156 addendum of 2026-12-02). */
  github?: GitHubPollDeps;
  /** The agent browser's live view (ADR 0040): expired handoffs are told to its viewers. */
  browserLive?: BrowserLive;
  /** Connected computers: plans stuck at their limit are read again there (`recheckStuckPlans`). */
  machines?: Pick<MachineCaller, "call" | "status">;
  /**
   * Stops this process as a deploy does, for its supervisor to start it again: a worker that memory keeps from taking
   * runs (`heldByMemory`). Absent: a process that serves people, too, never does.
   */
  startOver?: () => void;
  /** Plugins on agents' computers (ADR 0280): installs left mid-way, invitations, and ready ones looked at again. */
  plugins?: PluginDeps;
  /** Agents' desktops (ADR 0058): the ones with an open handoff stay up. */
  desktops?: Pick<DesktopControl, "keepAlive">;
  /** The daily stall-and-noise report (`OPS_REPORT_EMAIL`); absent: none. */
  opsReport?: { to: string[]; publicUrl: string };
  /**
   * Job slots (`OUTBOX_MAX_IN_FLIGHT`, `OUTBOX_QUICK_SLOTS`), how far they grow (`laneLimits`) and the kinds left to
   * the app (a worker process: `APP_JOB_KINDS`), and the ramp after a restart; absent: the pump's own.
   */
  outbox?: {
    maxInFlight: number;
    quickSlots: number;
    limits?: LaneLimits;
    memoryBytes?: number;
    skipKinds?: string[];
    startupRamp?: { perSecond: number; forMs: number };
    maxPerWorkspace?: number;
  };
  /** Error reports (ADR 0104): phones whose setup stays stuck on one step go there, one each. */
  errors?: ErrorReporter;
  /** `CLI_RELEASES`: the coding CLIs' vendor releases are read hourly (job `clis.releases`, ADR 0327). */
  cliReleases?: boolean;
  /**
   * Live Activities' broadcast channels (ADR 0210 addendum of 2026-12-01), closed when their time comes: this server's
   * own through `push`, the ones its push relay opened for installations through `relay`.
   */
  liveActivityChannels?: { push?: PushSender | null; relay?: PushSender | null };
  /** The database is the built-in one (one process): the alarms advise what fits it. */
  builtInDatabase?: boolean;
  /**
   * `SERVER_ROLE`. A worker does the database's daily sweeps and boot work; an app process does them only while no
   * worker runs on the database (a single process, as self-hosting has it).
   */
  role?: "all" | "worker";
  /** Work each start has to do for the database (`BootTask`), done `BOOT_WORK_DELAY_MS` after it (the built-in one: at once). */
  bootTasks?: BootTask[];
  log: Logger;
  workerId?: string;
}

/** Work a start does for the database, in the process that does its sweeps, once that process has been up a while. */
export interface BootTask {
  name: string;
  /**
   * A one-off left from an upgrade: recorded once done (`onceOnDatabase`), so it runs once per database, and again only
   * after a start where it threw or resolved `false`. Without it, the task runs after every start.
   */
  once?: boolean;
  run: () => Promise<unknown>;
}

/** How long after a start a process does the database's sweeps and boot work: out of a deploy's reconnects. */
export const BOOT_WORK_DELAY_MS = 10 * 60_000;
/** How often a process that sweeps looks whether a daily sweep's turn came. */
const SWEEP_LOOK_MS = 3600_000;
/** How long after a start the built-in database is counted (`analyzeDatabase`): past the first screen, which waits behind it. */
const ANALYZE_DELAY_MS = 60_000;
/** The gap a daily sweep's turn waits for: looked at hourly, each runs every 23 to 24 hours, so no day goes without. */
const DAILY_SWEEP_GAP_MS = 23 * 3600_000;

/** A worker does the database's sweeps and boot work; an app process does them only while no worker runs on it. */
export async function sweepsHere(db: Database, role: WorkerDeps["role"] = "all") {
  return role === "worker" || !(await workerLive(db));
}

/**
 * The boot work, in a process that sweeps: each one-off once per database (`onceOnDatabase`), the rest at every start,
 * one after another. One that fails is logged and goes again at the next start; the others still run.
 */
export async function runBootTasks(
  deps: Pick<WorkerDeps, "db" | "role" | "log">,
  tasks: BootTask[],
  stopped: () => boolean = () => false,
) {
  if (!(await sweepsHere(deps.db, deps.role))) return;
  for (const task of tasks) {
    if (stopped()) return;
    try {
      if (task.once) await onceOnDatabase(deps.db, task.name, task.run);
      else await task.run();
    } catch (error) {
      deps.log.warn("boot work failed, tried again at the next start", { task: task.name, error: String(error) });
    }
  }
}

/** Pub/sub topic that wakes every instance's outbox worker (cross-replica, over LISTEN/NOTIFY). */
export const WAKE_TOPIC = "system:outbox-wake";

/** Sites looked at at once by the daily look, which leaves room for the ones someone just named. */
const SITE_ICON_SWEEP_RUNNING = 4;

/** Workers that memory holds start over this far apart, and none sooner after its own start (`WorkerDeps.startOver`). */
const WORKER_START_OVER_GAP_MS = 10 * 60_000;

/** How often each background job runs. */
export const WORKER_INTERVALS_MS = {
  outbox: 1_000,
  /** The job slots follow what each lane waited since the last look (`OutboxPump.tune`). */
  outboxTune: 30_000,
  /** The beat that counts how often the process's timers fire late (`OutboxPump.tune`'s `lateBeats`). */
  loopBeat: 100,
  approvals: 60_000,
  approvalDigest: 15 * 60_000,
  /** Word from another system's queue: each look waits there up to 20 s, so the next starts at once. */
  outsideWord: 1_000,
  /** Other systems' requests due a read of their own: past their deadline, or just after a press with no clear answer. */
  outsideDue: 2_000,
  reflections: 10 * 60_000,
  /** Each workspace's next daily consolidation, queued ahead at its own time of day (`enqueueConsolidations`). */
  consolidation: 3600_000,
  /** Often enough that the routines of one minute fire as the ramp their offsets make (`fireDueRoutines`). */
  routines: 5_000,
  /** Websites' icons whose daily look is due: a few hundred at a time on a big server. */
  siteIcons: 5 * 60_000,
  /** Websites' icons past their row cap: hourly, so someone naming sites by the thousand can't grow the table for long. */
  siteIconsPrune: 3600_000,
  /** Snoozed notifications whose time came back to the inbox. */
  notifications: 30_000,
  /** Runs whose worker died (deploy, crash): also once at boot. */
  recovery: 60_000,
  /** Ended runs still holding unread messages (safety net: they get a run of their own); routine runs left open. */
  inboxes: 30_000,
  /** Deleted files past 30 days lose their contents. */
  artifactPurge: 6 * 3600_000,
  /** Feedback files their purge job missed (it failed for good, or its row went first). */
  feedbackFiles: 6 * 3600_000,
  /** Wiki pages in the trash past 30 days are removed with their history. */
  wikiPurge: 6 * 3600_000,
  /** Connected Git repositories checked against their configured wiki sync cadence. */
  wikiGitSync: 60_000,
  /** Pictures of agents' browsers that no longer show (ADR 0040 §22). */
  agentPictures: 3600_000,
  browserDevices: 60_000,
  /** How often watched IMAP folders are looked at (each is checked every `MAIL_POLL_SECONDS`). */
  mailPoll: 30_000,
  /** Telegram bots on a server the internet doesn't reach: `getUpdates` (ADR 0170 §5). */
  telegramPoll: 30_000,
  /** GitHub on a server its webhook doesn't reach (ADR 0156 addendum of 2026-12-02). */
  githubPoll: 60_000,
  /** Long-lived tokens of our own connectors renewed before they end (Threads). */
  connectorTokens: 12 * 3600_000,
  /** What Telegram bots heard past 30 days. */
  telegramPurge: 6 * 3600_000,
  /** Plugins (ADR 0280): each install's own cadence is in `sweepPlugins`. */
  plugins: 60_000,
  /** Composio accounts' state: mailboxes (expired → "Reconnect") and connectors marked to reconnect (working again → active). */
  mailReconcile: 15 * 60_000,
  /** Workspaces past their deletion's date that nothing keeps any more (a hold lifted, a job lost): also at boot. */
  deletions: 3600_000,
  /** Yesterday's stall-and-noise report, queued for an hour after the UTC day ended (once per day: its dedupe key). */
  opsReport: 3600_000,
  /** AI apps' expired requests, tokens and unused registrations (ADR 0119). */
  apps: 3600_000,
  /** People due a nudge on the outside chat surface (ADR 0234): their delay is in whole hours. */
  surfaceNudges: 15 * 60_000,
  /**
   * Agents with no address get one, and inboxes nobody made are asked for again, a few a turn (`createAgentMailSweep`);
   * workspaces' own domains due a look get a job each.
   */
  agentMail: 60_000,
  /** Agents' email no webhook told of (`createAgentMailCatchUp`). */
  agentMailCatchUp: 5 * 60_000,
  /** Live Activities' broadcast channels whose time came are closed at Apple (ADR 0210 addendum of 2026-12-01). */
  liveActivityChannels: 5 * 60_000,
  /** Live calls looked at for their idle end (ADR 0298): a minute is the precision of its five. */
  calls: 60_000,
  /** Alerts the autonomy brakes held as noise, posted as one digest per agent and conversation (ADR 0131 §5). */
  autonomyDigest: 10 * 60_000,
  /** Widget tests nobody confirmed within a day go, with their routines (ADR 0135 §16). */
  widgetDrafts: 3600_000,
  /** Widgets that stopped after failing in a row get their one more try, a few a turn (`retryStoppedWidgets`). */
  stoppedWidgets: 10 * 60_000,
  /** Skills that update by themselves: each workspace queued once a day (the date in the job's dedupe key). */
  skillUpdates: 3600_000,
  /** Vault connections last read over 10 minutes ago, queued once per 10-minute window (ADR 0144). */
  vaultSyncs: 5 * 60_000,
  /**
   * What the right hand does by itself: the day's and the week's cards of whoever's slot just passed (ADR 0137 §9; one
   * per person and day or week: its dedupe key), then each of its lanes' sweeps.
   */
  rightHand: 10 * 60_000,
  /** The coding plans' public lists of models, each replica for itself: also at boot. */
  planModels: 3600_000,
  /** The public model price lists (`MODEL_FEEDS`), each replica (what they agree on is kept for all): also at boot. */
  modelFeeds: 3600_000,
  /** The coding CLIs' vendor releases (ADR 0327): one job an hour, whichever process queues it first. */
  cliReleases: 3600_000,
  /**
   * Plans stuck at their limit, read again on their computers (each at most every 5 or 10 minutes); runs parked on one
   * sign-in's limit while their agent has room on another go on there (`wakeParkedWithRoom`).
   */
  planRechecks: 60_000,
  /**
   * AI accounts a computer's list left out past their grace, with no list since (`dropMissingAccounts`), and the
   * near-limit notices of plans now gone or renewed (`settlePlanNearLimits`).
   */
  missingAccounts: 60_000,
  /** Phones whose setup sat on one step for 10 minutes, each reported once (`claimStuckPhoneSetups`). */
  phoneSetups: 60_000,
  /**
   * First deliveries still waiting for their plan, AI or computer (ADR 0264 addendum): each workspace's look is queued at
   * most once per its window (`firstDeliveryWindowMs`), 15 s while a delivery is new.
   */
  firstDeliveries: 15_000,
};

/**
 * Background jobs inside the server process (docs/adr/0005-postgres-outbox.md):
 * no separate worker deployment, no Redis. Every job is safe on several
 * replicas at once (outbox rows are claimed with SKIP LOCKED + lease;
 * partition creation takes an advisory lock).
 */
export function startWorkers(deps: WorkerDeps) {
  const { db, log } = deps;
  const workerId = deps.workerId ?? `${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
  const timers: Timer[] = [];
  const ticks = new Map<string, () => Promise<void>>();
  let stopped = false;
  // The built-in database's one process has no deploy's reconnects to stay out of, and may not stay up 10 minutes (the
  // desktop app): its sweeps and boot work start at once.
  const bootDelay = deps.builtInDatabase ? 0 : BOOT_WORK_DELAY_MS;

  /** Runs `job` every `ms`, never overlapping with itself, logging failures: first at once, or after `firstAfterMs`. */
  const every = (name: string, ms: number, job: () => Promise<void>, firstAfterMs = 0) => {
    let running = false;
    let again = false;
    const tick = async () => {
      if (stopped) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        await job();
      } catch (error) {
        log.error("background job failed", { job: name, error });
      } finally {
        running = false;
        if (again) {
          again = false;
          void tick();
        }
      }
    };
    ticks.set(name, tick);
    timers.push(setInterval(tick, ms));
    if (firstAfterMs > 0) timers.push(setTimeout(tick, firstAfterMs));
    else void tick();
  };

  /**
   * A daily sweep of the database: looked at hourly from `bootDelay` after the start, by the process that sweeps, and
   * run by whichever takes its turn (`claimSweep`): once a day, however many processes and restarts.
   */
  const daily = (name: string, job: () => Promise<void>) =>
    every(
      name,
      SWEEP_LOOK_MS,
      async () => {
        if ((await sweepsHere(db, deps.role)) && (await claimSweep(db, name, DAILY_SWEEP_GAP_MS))) await job();
      },
      bootDelay,
    );

  // A pool, not batches: a slow job (a long agent run) doesn't hold back the ones claimed after it, and quick jobs
  // keep slots of their own.
  const outboxPump = createOutboxPump(db, deps.handlers, {
    ...deps.outbox,
    workerId,
    onSlotFree: () => void ticks.get("outbox")?.(),
    onError: (job, error, outcome) => logJobFailure(log, job, error, outcome),
    // How long each job waited to be claimed (ADR 0053 §10): a person's run should never queue behind routines.
    onTiming: (name, ms, attrs) => log.debug(name, { ms, ...attrs }),
  });
  if (deps.builtInDatabase) {
    every("analyze", SWEEP_LOOK_MS, async () => void (await analyzeDatabase(db, DAILY_SWEEP_GAP_MS)), ANALYZE_DELAY_MS);
  }
  every("outbox", WORKER_INTERVALS_MS.outbox, async () => {
    while (!stopped && (await outboxPump.pump()) > 0) {}
  });
  // Beats that fired late since the last look at the slots, each beat a long block swallowed included: a busy
  // processor keeps them from growing. A count, so one pause (a full collection) doesn't hold them for a step.
  let lateBeats = 0;
  let beat = performance.now();
  timers.push(
    setInterval(() => {
      const now = performance.now();
      lateBeats += Math.floor(Math.max(0, now - beat - WORKER_INTERVALS_MS.loopBeat) / LOOP_LATE_MS);
      beat = now;
    }, WORKER_INTERVALS_MS.loopBeat),
  );
  const held = heldByMemory(deps.outbox?.memoryBytes);
  every("outboxTune", WORKER_INTERVALS_MS.outboxTune, async () => {
    const t = await outboxPump.tune({ lateBeats });
    const lanes = { quick: t.quick, long: t.long, waits: t.waits, braked: t.braked, lateBeats };
    lateBeats = 0;
    if (t.resized) {
      log.info("job slots resized", lanes);
      void ticks.get("outbox")?.();
    }
    for (const lane of t.slow) {
      const message = slowLaneMessage(lane, deps.builtInDatabase);
      log.error(message, { job: "outbox", lane, ...lanes, error: new Error(message) });
    }
    // One at a time across the workers, so the others take the runs meanwhile. Not one just started: its memory fills
    // with the runs themselves, and starting over would only put them off.
    if (
      held(t) &&
      deps.startOver &&
      process.uptime() * 1000 > WORKER_START_OVER_GAP_MS &&
      (await claimSweep(db, "worker.startOver", WORKER_START_OVER_GAP_MS))
    ) {
      log.warn(
        "memory keeps this worker from taking the runs that wait: it hands its work back and starts over",
        lanes,
      );
      deps.startOver();
    }
  });

  every("apps", WORKER_INTERVALS_MS.apps, () => purgeApps(db));
  const errors = deps.errors;
  if (errors) {
    every("phoneSetups", WORKER_INTERVALS_MS.phoneSetups, async () => {
      const now = Date.now();
      for (const p of await claimStuckPhoneSetups(db)) {
        // One issue per platform and step: never the phone's name or serial.
        errors.capture(new Error(`Device setup stuck: ${p.platform} ${p.reason ?? p.state}`), {
          org_id: p.orgId,
          machine_id: p.machineId,
          phone_state: p.state,
          os_version: p.osVersion,
          waited_s: Math.round((now - p.stateSince.getTime()) / 1000),
        });
      }
    });
  }
  every("planModels", WORKER_INTERVALS_MS.planModels, () => refreshPlanModels());
  every("modelFeeds", WORKER_INTERVALS_MS.modelFeeds, () => refreshLearnedModels(deps.db));
  if (deps.cliReleases) {
    every(
      "cliReleases",
      WORKER_INTERVALS_MS.cliReleases,
      async () => {
        const hour = Math.floor(Date.now() / WORKER_INTERVALS_MS.cliReleases);
        await enqueue(db, {
          orgId: null,
          kind: CLI_RELEASES_JOB,
          payload: {},
          dedupeKey: `${CLI_RELEASES_JOB}:${hour}`,
        });
      },
      bootDelay,
    );
  }
  const machines = deps.machines;
  if (machines)
    every("planRechecks", WORKER_INTERVALS_MS.planRechecks, async () => {
      await recheckStuckPlans({ db, hub: machines });
      await wakeParkedWithRoom(db);
    });
  every("missingAccounts", WORKER_INTERVALS_MS.missingAccounts, async () => {
    await dropMissingAccounts({ db, pubsub: deps.pubsub });
    await settlePlanNearLimits({ db, pubsub: deps.pubsub });
  });
  every("skillUpdates", WORKER_INTERVALS_MS.skillUpdates, async () => {
    if ((await enqueueSkillUpdates(db)) > 0) void ticks.get("outbox")?.();
  });
  every("vaultSyncs", WORKER_INTERVALS_MS.vaultSyncs, async () => {
    if ((await enqueueVaultSyncs(db)) > 0) void ticks.get("outbox")?.();
  });
  every(
    "surfaceNudges",
    WORKER_INTERVALS_MS.surfaceNudges,
    async () => {
      if (!(await sweepsHere(db, deps.role))) return;
      const queued = await queueSurfaceNudges(db);
      if (queued > 0) log.info("queued surface nudges", { queued });
    },
    bootDelay,
  );
  if (deps.agentMail) {
    const turn = createAgentMailSweep(db);
    every(
      "agentMail",
      WORKER_INTERVALS_MS.agentMail,
      async () => {
        if (!(await sweepsHere(db, deps.role))) return;
        // A turn is the whole database's, however many processes sweep: the provider makes only so many inboxes an hour.
        if (!(await claimSweep(db, "agentMail", WORKER_INTERVALS_MS.agentMail - 5_000))) return;
        await queueDomainChecks(db);
        const asked = await turn();
        if (asked > 0) log.info("agents' inboxes asked for", { asked });
      },
      bootDelay,
    );
    every(
      "agentMailSends",
      WORKER_INTERVALS_MS.agentMail,
      async () => {
        if (!(await sweepsHere(db, deps.role))) return;
        if (!(await claimSweep(db, "agentMailSends", WORKER_INTERVALS_MS.agentMail - 5_000))) return;
        const tried = await finishSends(db, new Date(), deps);
        if (tried > 0) log.info("went on with agents' unsent email", { tried });
      },
      bootDelay,
    );
    const catchUp = createAgentMailCatchUp(db, deps.agentMail.webhookUrl);
    every(
      "agentMailCatchUp",
      WORKER_INTERVALS_MS.agentMailCatchUp,
      async () => {
        if (!(await sweepsHere(db, deps.role))) return;
        if (!(await claimSweep(db, "agentMailCatchUp", WORKER_INTERVALS_MS.agentMailCatchUp - 5_000))) return;
        const { queued, webhook, waiting } = await catchUp();
        if (queued > 0) log.info("agents' email found without its webhook", { queued });
        if (webhook === "reenabled") log.warn("agents' email webhook was off at the provider: turned on again");
        if (webhook === "missing") log.error("agents' email webhook isn't registered at the provider");
        if (waiting) log.error("agents' email has been waiting at the provider", waiting);
      },
      bootDelay,
    );
  }
  // With the feature off too: the lines it left go away.
  every("agentMailUnanswered", WORKER_INTERVALS_MS.agentMailCatchUp, async () => {
    if (!(await sweepsHere(db, deps.role))) return;
    if (await claimSweep(db, "agentMailUnanswered", WORKER_INTERVALS_MS.agentMailCatchUp - 5_000))
      await settleAllUnanswered({ db, pubsub: deps.pubsub });
  });
  daily("agentMailRetention", async () => {
    // Turned off since, the email there is still goes in its time; where it was never on, nothing of it is read.
    if (!deps.agentMail && !(await sweptBefore(db, "agentMail"))) return;
    const deleted = await cleanAgentMail(db);
    if (deleted > 0) log.info("deleted old agent email", { conversations: deleted });
  });
  const icons = deps.siteIcons;
  if (icons) {
    every(
      "siteIcons",
      WORKER_INTERVALS_MS.siteIcons,
      async () => {
        if (await sweepsHere(db, deps.role)) await icons.runDue(SITE_ICON_SWEEP_RUNNING);
      },
      bootDelay,
    );
    every(
      "siteIconsPrune",
      WORKER_INTERVALS_MS.siteIconsPrune,
      async () => {
        if (!(await sweepsHere(db, deps.role))) return;
        const pruned = await icons.prune();
        if (pruned > 0) log.info("pruned site icons", { pruned });
      },
      bootDelay,
    );
  }
  const channelSenders = deps.liveActivityChannels;
  if (channelSenders) {
    every(
      "liveActivityChannels",
      WORKER_INTERVALS_MS.liveActivityChannels,
      async () => {
        if (!(await sweepsHere(db, deps.role))) return;
        const closed = await sweepLiveActivityChannels({ db, ...channelSenders });
        if (closed > 0) log.info("closed Live Activity channels", { closed });
      },
      bootDelay,
    );
  }
  const calls = deps.calls;
  if (calls) {
    // Every process may queue it: the minute in its key lets one through.
    every("calls", WORKER_INTERVALS_MS.calls, async () => {
      const minute = Math.floor(Date.now() / WORKER_INTERVALS_MS.calls);
      await enqueue(db, { orgId: null, kind: CALL_SWEEP_JOB, payload: {}, dedupeKey: `${CALL_SWEEP_JOB}:${minute}` });
      const joins = `${CALENDAR_JOINS_JOB}:${minute}`;
      await enqueue(db, { orgId: null, kind: CALENDAR_JOINS_JOB, payload: {}, dedupeKey: joins });
      if (calls.meetings?.calendar) {
        const dedupeKey = `${MEETING_INVITES_JOB}:${minute}`;
        await enqueue(db, { orgId: null, kind: MEETING_INVITES_JOB, payload: {}, dedupeKey });
      }
    });
  }
  // Next months' message partitions (the boot made this one), and what the server keeps only a while.
  daily("partitions", async () => {
    const created = await ensureMessagePartitions(db);
    if (created > 0) log.info("created message partitions", { created });
    // Old send ids (idempotent resends) are no longer needed.
    const pruned = await pruneMessageClientIds(db);
    if (pruned > 0) log.info("pruned message client ids", { pruned });
    const surfaceRows = await pruneSurfaceRows(db);
    if (surfaceRows > 0) log.info("pruned surface rows", { pruned: surfaceRows });
    const events = await pruneOperatorEvents(db);
    if (events > 0) log.info("pruned operator events", { pruned: events });
    const doneJobs = await pruneDoneJobs(db);
    if (doneJobs.jobs + doneJobs.keys > 0) log.info("pruned done jobs", doneJobs);
    const cleared = await clearOldOutboxPayloads(db);
    if (cleared > 0) log.info("cleared old job contents", { cleared });
    const calls = await pruneRoutineHookCalls(db);
    if (calls > 0) log.info("pruned webhook calls", { pruned: calls });
    // Requests to join answered or run out 90 days ago go; notices with nothing left waiting close (ADR 0068).
    const requests = await pruneJoinRequests({ db, pubsub: deps.pubsub });
    if (requests > 0) log.info("pruned join requests", { pruned: requests });
  });

  every("deletions", WORKER_INTERVALS_MS.deletions, async () => {
    await pruneDeletionCodes(db);
    await pruneEmailChanges(db);
    const accounts = await enqueueOverdueAccountDeletions(db);
    const due = await enqueueOverdueDeletions(db);
    const resets = await enqueueWaitingResets(db);
    if (due + accounts + resets > 0) {
      log.info("workspace deletions due", { due, accounts, resets });
      void ticks.get("outbox")?.();
    }
  });

  every("approvals", WORKER_INTERVALS_MS.approvals, async () => {
    const expired = await expireApprovals({ db, pubsub: deps.pubsub });
    if (expired > 0) log.info("approvals expired", { expired });
  });

  for (const channel of deps.outsideChannels ?? []) {
    const outside = { db, pubsub: deps.pubsub };
    const failed = (error: unknown) =>
      log.warn("another system's approval request wasn't read", { channel: channel.name, error: String(error) });
    let waitUntil = 0;
    every(`outsideWord:${channel.name}`, WORKER_INTERVALS_MS.outsideWord, async () => {
      if (Date.now() < waitUntil) return;
      try {
        await drainOutsideChannel(outside, channel, failed);
      } catch (error) {
        // Its role or queue refuses or doesn't answer: once a minute until it does.
        waitUntil = Date.now() + 60_000;
        failed(error);
      }
    });
    every(`outsideDue:${channel.name}`, WORKER_INTERVALS_MS.outsideDue, async () => {
      await readDueOutsideAsks(outside, channel, failed);
    });
  }

  every("questions", WORKER_INTERVALS_MS.approvals, async () => {
    const expired = await expireQuestions({ db, pubsub: deps.pubsub });
    if (expired > 0) log.info("agent questions expired", { expired });
  });

  every("browserHandoffs", WORKER_INTERVALS_MS.approvals, async () => {
    const expired = await expireBrowserHandoffs(deps.browserLive?.handoffDeps ?? { db, pubsub: deps.pubsub });
    if (expired > 0) log.info("browser handoffs expired", { expired });
    // A page or a desktop a person was asked to work in stays open past the runner's idle shutdown.
    await deps.browserLive?.keepAlive();
    await deps.desktops?.keepAlive();
  });

  every("consultations", WORKER_INTERVALS_MS.approvals, async () => {
    const expired = await expireConsultations({ db, pubsub: deps.pubsub, judge: deps.context?.judge });
    if (expired > 0) log.info("agent consultations expired", { expired });
    const asks =
      (await expireAgentProposalAsks({ db, pubsub: deps.pubsub })) +
      (await expireCardAsks({ db, pubsub: deps.pubsub }));
    if (asks > 0) log.info("expired cards left the inbox", { asks });
  });

  every("folderRequests", WORKER_INTERVALS_MS.approvals, async () => {
    const expired = await expireFolderRequests({ db, pubsub: deps.pubsub });
    if (expired > 0) log.info("folder requests expired", { expired });
  });

  every("secrets", WORKER_INTERVALS_MS.approvals, async () => {
    const expired = await expireSecretRequests({ db, pubsub: deps.pubsub });
    if (expired > 0) log.info("secret requests expired", { expired });
  });

  every("recovery", WORKER_INTERVALS_MS.recovery, async () => {
    const r = await recoverStaleRuns(
      { db, pubsub: deps.pubsub, judge: deps.context?.judge },
      { onError: (runId, error) => log.warn("a stale run couldn't be recovered", { runId, error: String(error) }) },
    );
    if (r.resumed.length + r.failed.length + r.requeued.length > 0) log.info("stale runs recovered", r);
    // Held too long by a pause of all agents: it never runs (ADR 0340).
    const late = await endLatePausedRuns({ db, pubsub: deps.pubsub });
    if (late > 0) log.info("runs paused for too long ended", { runs: late });
    // Long work whose run ended without closing it (a crash between the two) gets its end, once (ADR 0121 §7).
    const closed = await reconcileWorks({ db, pubsub: deps.pubsub });
    if (closed > 0) log.warn("background works closed by the sweep", { works: closed });
  });

  every("inboxes", WORKER_INTERVALS_MS.inboxes, async () => {
    const swept = await sweepEndedInboxes({ db, pubsub: deps.pubsub });
    if (swept > 0) log.warn("unread messages of ended runs handed on", { runs: swept });
    // Routine runs left open by an ending that didn't close them, or whose job died (ADR 0053 §5).
    const reaped = await reapRoutineRuns({ db, pubsub: deps.pubsub });
    if (reaped > 0) log.warn("routine runs closed by the reaper", { runs: reaped });
  });

  const files = deps.artifacts;
  if (files) {
    every("artifactPurge", WORKER_INTERVALS_MS.artifactPurge, async () => {
      const purged = await purgeDeletedArtifacts(files);
      if (purged > 0) log.info("deleted files purged", { versions: purged });
    });
    // Uploads in parts nobody finished in a day give their room and their parts back (ADR 0328).
    every(
      "fileUploads",
      SWEEP_LOOK_MS,
      async () => {
        if (!(await sweepsHere(db, deps.role))) return;
        const { dropped, failed } = await sweepFileUploads(files);
        if (dropped > 0) log.info("uploads past their time dropped", { dropped, failed });
      },
      bootDelay,
    );
  }

  const feedbackFiles = deps.feedbackFiles;
  if (feedbackFiles) {
    every("feedbackFiles", WORKER_INTERVALS_MS.feedbackFiles, async () => {
      const swept = await sweepFeedbackFiles(feedbackFiles);
      if (swept > 0) log.info("feedback files past their time swept", { files: swept });
    });
  }

  const connectors = deps.connectors;
  if (connectors) {
    every("telegramPoll", WORKER_INTERVALS_MS.telegramPoll, async () => {
      const fired = await pollTelegramBots(connectors);
      if (fired > 0) void ticks.get("outbox")?.();
    });
  }
  if (connectors) {
    // Threads' 60-day tokens no call renewed in time (ADR 0170 §3).
    every("connectorTokens", WORKER_INTERVALS_MS.connectorTokens, async () => {
      const renewed = await refreshNativeTokens(connectors);
      if (renewed > 0) log.info("connector tokens renewed", { renewed });
    });
  }
  const github = deps.github;
  if (github) {
    every("githubPoll", WORKER_INTERVALS_MS.githubPoll, async () => {
      if ((await pollGitHub(github)) > 0) void ticks.get("outbox")?.();
    });
  }
  every("telegramPurge", WORKER_INTERVALS_MS.telegramPurge, () => purgeTelegramUpdates(db));
  const plugins = deps.plugins;
  if (plugins) {
    every(
      "plugins",
      WORKER_INTERVALS_MS.plugins,
      async () => {
        if (!(await sweepsHere(db, deps.role))) return;
        await sweepPlugins(plugins);
      },
      bootDelay,
    );
  }

  every("agentPictures", WORKER_INTERVALS_MS.agentPictures, async () => void (await pruneAgentPictures(db)));
  every("browserDevices", WORKER_INTERVALS_MS.browserDevices, () => sweepBrowserDevices(db));

  every("wikiPurge", WORKER_INTERVALS_MS.wikiPurge, async () => {
    const purged = await purgeDeletedWikiPages(db);
    if (purged > 0) log.info("wiki pages past the trash purged", { pages: purged });
  });

  const wikiGitSync = deps.wikiGitSync;
  if (wikiGitSync) {
    every("wikiGitSync", WORKER_INTERVALS_MS.wikiGitSync, async () => {
      const synced = await runDueWikiGitSyncs(wikiGitSync);
      if (synced > 0) log.info("wiki Git repositories synchronized", { workspaces: synced });
    });
  }

  every("widgetDrafts", WORKER_INTERVALS_MS.widgetDrafts, async () => {
    const swept = await sweepWidgetDrafts({ db, pubsub: deps.pubsub });
    if (swept > 0) log.info("unconfirmed widget tests deleted", { swept });
  });
  every(
    "stoppedWidgets",
    WORKER_INTERVALS_MS.stoppedWidgets,
    async () => {
      if (!(await sweepsHere(db, deps.role))) return;
      // A turn is the whole database's, however many processes sweep: what bounds how many start at once.
      if (!(await claimSweep(db, "stoppedWidgets", WORKER_INTERVALS_MS.stoppedWidgets - 5_000))) return;
      const tried = await retryStoppedWidgets({ db, pubsub: deps.pubsub });
      if (tried > 0) log.info("stopped widgets tried once more", { tried });
    },
    bootDelay,
  );

  every("autonomyDigest", WORKER_INTERVALS_MS.autonomyDigest, async () => {
    const posted = await postAutonomyDigests({ db, pubsub: deps.pubsub });
    if (posted > 0) log.info("noise digests posted", { posted });
  });

  const voice = deps.voice;
  if (voice) {
    daily("voiceExpiry", async () => {
      const { swept, failed } = await sweepExpiredVoice(voice);
      if (swept + failed > 0) log.info("expired voice recordings deleted", { swept, failed });
    });
  }

  // Support requests past 90 days lose their words, past a year their row.
  daily("supportRequests", async () => {
    const { blanked, deleted } = await sweepSupportRequests(db);
    if (blanked + deleted > 0) log.info("old support requests swept", { blanked, deleted });
  });

  // Confidential threads past their time lose their words (ADR 0190).
  daily("confidentialPrune", async () => {
    const pruned = await pruneConfidential({ db, pubsub: deps.pubsub, blobs: voice?.blobs });
    if (pruned.sealed + pruned.messages + pruned.runs > 0) log.info("confidential threads pruned", pruned);
  });

  // Deleted messages past their time for Undo lose their words (ADR 0336).
  daily("messageVersions", async () => {
    const erased = await pruneMessageVersions({ db, blobs: voice?.blobs });
    if (erased > 0) log.info("deleted messages erased", { erased });
  });

  every("notifications", WORKER_INTERVALS_MS.notifications, async () => {
    const woke = await wakeSnoozedNotifications({ db, pubsub: deps.pubsub });
    if (woke > 0) log.info("snoozed notifications back", { woke });
  });

  every("rightHand", WORKER_INTERVALS_MS.rightHand, async () => {
    if ((await enqueueRightHandChecks(db)) > 0) void ticks.get("outbox")?.();
  });

  every("firstDeliveries", WORKER_INTERVALS_MS.firstDeliveries, async () => {
    if (!(await sweepsHere(db, deps.role))) return;
    if ((await enqueueFirstDeliveryChecks(db)) > 0) void ticks.get("outbox")?.();
  });

  every("routines", WORKER_INTERVALS_MS.routines, async () => {
    const fired = await fireDueRoutines({ db, pubsub: deps.pubsub });
    if (fired > 0) log.info("routines fired", { fired });
  });

  const mail = deps.mail;
  if (mail?.deps.mail?.imap) {
    every("mailPoll", Math.min(WORKER_INTERVALS_MS.mailPoll, mail.pollSeconds * 1000), async () => {
      const r = await pollMailWatches(mail.deps, { intervalMs: mail.pollSeconds * 1000, concurrency: 5 });
      if (r.fired > 0) {
        log.info("mail routines fired", r);
        void ticks.get("outbox")?.();
      } else if (r.failed > 0) log.warn("mail polls failed", r);
    });
  }
  const composio = mail?.deps.mail?.composio;
  if (mail && composio) {
    every("mailReconcile", WORKER_INTERVALS_MS.mailReconcile, async () => {
      const r = await reconcileComposioAccounts(mail.deps);
      for (const failure of r.failed) log.warn("mail account check failed", failure);
      const connectors = await reconcileComposioConnectors(db, composio.client);
      if (connectors.healed > 0) log.info("connectors working again at Composio", { healed: connectors.healed });
      for (const failure of connectors.failed) log.warn("connector account check failed", failure);
    });
  }

  const ops = deps.opsReport;
  if (ops) every("opsReport", WORKER_INTERVALS_MS.opsReport, () => enqueueAutonomyReport(db, ops));

  const digest = deps.approvalDigest;
  if (digest) {
    every("approvalDigest", WORKER_INTERVALS_MS.approvalDigest, async () => {
      const queued = await queueApprovalDigests(db, digest.publicUrl, digest.afterHours);
      if (queued > 0) log.info("approval reminder emails queued", { queued });
    });
  }

  const context = deps.context;
  if (context) {
    every("reflections", WORKER_INTERVALS_MS.reflections, async () => {
      const queued = await enqueueIdleReflections(context);
      if (queued > 0) log.info("idle threads queued for reflection", { queued });
    });
    // Hourly, so each workspace's next slot is always queued; in the process that sweeps, out of a deploy's
    // reconnects. The dedupe key keeps replicas and restarts from queuing a slot twice.
    every(
      "consolidation",
      WORKER_INTERVALS_MS.consolidation,
      async () => {
        if (await sweepsHere(db, deps.role)) await enqueueConsolidations(db);
      },
      bootDelay,
    );
  }

  const bootTasks: BootTask[] = [
    ...(deps.bootTasks ?? []),
    // Waiting list entries and accounts from before contacts were synced. None queued for accounts: this server syncs
    // none (yet), so a later start that does still catches them up.
    { name: "waitlist-contacts", once: true, run: () => enqueueWaitlistContacts(db) },
    { name: "account-contacts", once: true, run: async () => (await enqueueAccountContacts(db)) > 0 },
  ];
  timers.push(
    setTimeout(() => {
      runBootTasks(deps, bootTasks, () => stopped).catch((error) =>
        log.error("background job failed", { job: "bootTasks", error }),
      );
    }, bootDelay),
  );

  const offWake = deps.pubsub.subscribe(WAKE_TOPIC, () => void ticks.get("outbox")?.());
  // A person canceled a run: the instance executing it aborts it.
  const offCancel = listenForRunCancels(deps.pubsub);

  return {
    /** Process the outbox now instead of waiting for the next interval. */
    wake() {
      void ticks.get("outbox")?.();
    },
    /** Wake this instance and every other one (after a commit that enqueued work). */
    wakeAll() {
      void ticks.get("outbox")?.();
      void deps.pubsub.publish(WAKE_TOPIC, { type: "wake" }).catch(() => {});
    },
    stop() {
      stopped = true;
      offWake();
      offCancel();
      for (const timer of timers) clearInterval(timer);
    },
    /**
     * After `stop`: waits for the jobs running here to finish, until `until` settles, then hands the rest back to
     * the queue, due at once for the next instance. Returns how many went back.
     */
    drain: (until: Promise<unknown>) => drainJobs(db, outboxPump, workerId, until),
  };
}
