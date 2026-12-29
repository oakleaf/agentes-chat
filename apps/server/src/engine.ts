import { dirname, join } from "node:path";
import {
  type Adapters,
  type BrainTurnRequest,
  createGoogleCalendar,
  createMeetAccounts,
  type ErrorReporter,
  type S3Fetch,
  type SpeechFetch,
  STREAM_CLOSE,
} from "@agenteschat/adapters";
import {
  type Config,
  connectorOAuthApps,
  emailHelpOf,
  githubAppConfig,
  maxFileBytes,
  mcpCallerIdentity,
  mcpFileLinks,
  supportChatOf,
} from "@agenteschat/config";
import type { Database } from "@agenteschat/db";
import {
  type ActionServices,
  AntigravityBrain,
  APP_FAULT_HINT,
  type ArtifactDeps,
  agentInCall,
  agentScopeFromDb,
  approvalsLevelOf,
  asksOf,
  authorizeStream,
  type BrainTurn,
  blockSpecAt,
  type CallsEngine,
  type CliReleaseSettings,
  CodexBrain,
  type ContextDeps,
  CursorBrain,
  callPage,
  callScreenInUse,
  callStageChanged,
  callStep,
  captchaJobHandlers,
  captchaReporter,
  codeSessionTurnPermissions,
  composioConnectorsOf,
  connectOverHttp,
  connectorMediaLinks,
  connectorsInReview,
  createAgentGifPoster,
  createAgentMailToolSource,
  createAgentStyleToolSource,
  createApprovalRequestToolSource,
  createArtifactToolSource,
  createAskAgentToolSource,
  createAskLocationToolSource,
  createAskUserToolSource,
  createBlobStoreResolver,
  createBlockToolSource,
  createBrowserHandoffToolSource,
  createBrowserLive,
  createBrowserToolSource,
  createCalendarToolSource,
  createCallPersonToolSource,
  createCallVoiceToolSource,
  createCaptchaReports,
  createChatToolSource,
  createClaudeCodeBrain,
  createCoAuthorToolSource,
  createCodingToolSource,
  createCommentToolSource,
  createConnectorToolSource,
  createContextToolSource,
  createDashboardToolSource,
  createDatabaseToolSource,
  createDesktopControl,
  createDesktopPointers,
  createDesktopToolSource,
  createDeviceToolSource,
  createDriveLinkToolSource,
  createEgressFetch,
  createEgressRelay,
  createFeedbackToolSource,
  createFindAgentToolSource,
  createFollowUpToolSource,
  createGitHubAppSettings,
  createGitToolSource,
  createHandOffToolSource,
  createIssueToolSource,
  createJevJudge,
  createJevKey,
  createJobHandlers,
  createLiveDocs,
  createLiveFileToolSource,
  createLiveImages,
  createLlmIntentWriter,
  createLlmJudge,
  createLocalSpeech,
  createMachineHub,
  createMailToolSource,
  createMediaToolSource,
  createMeetingToolSource,
  createMissionHooks,
  createMissionRunToolSource,
  createMissionToolSource,
  createModelGateway,
  createNativeConnectorToolSource,
  createNotebookToolSource,
  createPassToolSource,
  createPermissionToolSource,
  createPersonAppsToolSource,
  createPersonalBrowserToolSource,
  createProductHelpToolSource,
  createReactToolSource,
  createReleaseAsksToolSource,
  createRoutineScriptToolSource,
  createSandboxToolSource,
  createSayNowToolSource,
  createScheduleToolSource,
  createSendFileToolSource,
  createSessionScreening,
  createSetStatusToolSource,
  createSetupToolSource,
  createSkillToolSource,
  createSpeechSettings,
  createStreamBroker,
  createSurfaceUndoToolSource,
  createSurfaceViewToolSource,
  createTalker,
  createTeamStatusToolSource,
  createToolGateway,
  createUsageToolSource,
  createVaultToolSource,
  createVideos,
  createWebhookCallToolSource,
  createWebToolSource,
  createWikiToolSource,
  createWithdrawRequestToolSource,
  createWorkspaceToolSource,
  createWorkToolSource,
  DevinBrain,
  deliverToApp,
  deviceWaitHooks,
  type EmailArt,
  emailArtAt,
  endpointPricesFromUsd,
  ensureCodeSessionsOn,
  envSpeechEngines,
  feedbackDestination,
  type GatewayEmbeddings,
  type GitProxyDeps,
  GrokBrain,
  getAgentCached,
  hubBrainLink,
  INTEGRATION_DELIVERY_JOB,
  type IntentSignal,
  type IntentWhere,
  type IntentWriter,
  isAgentesCloud,
  type JobDeps,
  type Judge,
  keepAgentPicture,
  type LiveDeps,
  type MailDeps,
  type McpConnect,
  messageRouter,
  missionTurnPermissions,
  noteWakeIntent,
  notifyOwnerOnBudget,
  notifyPlatformAiRefused,
  OpencodeBrain,
  officeLiveExporter,
  outboundFetch,
  ownMcpFields,
  platformCapFallback,
  platformCapJudge,
  prepareAgentCode,
  probeMcpServer,
  publishRecorderEvent,
  publishUserEvent,
  queueBudgetEmail,
  type ResolveHost,
  RIGHT_HAND_TURN,
  ROUTER_QUIET_MS,
  type RunExecutorDeps,
  reauthorizeStream,
  recheckStream,
  releaseRunPhones,
  reportLodiLaneErrors,
  resolveSummaryModel,
  type SandboxDeps,
  type ScheduleReader,
  type ServerModel,
  type SiteIcons,
  type SkillDeps,
  type StorageDeps,
  setLiveExporter,
  settleConnectCards,
  setWorkOrgCap,
  shareSavedFile,
  smallModelFor,
  speechOwnerIn,
  standingJudge,
  streamClosed,
  type ToolSource,
  turnLock,
  type VaultDeps,
  type VoiceDeps,
  warmAgentBrowser,
  warmWhileTyping,
  withComposio,
  withJudgeFallback,
} from "@agenteschat/engine";
import {
  createOpenAIEmbeddings,
  createVoyageEmbeddings,
  DEFAULT_OPENAI_EMBEDDING_MODEL,
  embeddingFallbackRefusal,
  type ModelProvider,
} from "@agenteschat/providers";
import { type AppleTokenRevoker, appleTokenRevoker } from "./auth";
import { hookConfig } from "./routes/app/context";
import { releaseOf, version } from "./version";
import { WAKE_TOPIC } from "./workers";

/** Why `/api/terminal` closes (with 4404) where sessions are screened (ADR 0076 §7). */
export const NO_TERMINAL = "no_terminal";

export interface EngineOptions {
  db: Database;
  config: Config;
  adapters: Adapters;
  modelProviders: Record<string, ModelProvider>;
  /** Tests: extra tool sources, in-process MCP, fake HTTP, fake embeddings. */
  toolSources?: ToolSource[];
  mcpConnect?: McpConnect;
  /** Revokes Apple tokens at an account's deletion (ADR 0035); absent: from `config`. */
  appleRevoke?: AppleTokenRevoker;
  http?: typeof fetch;
  embeddings?: GatewayEmbeddings;
  /** Latency measurements from runs (logged by the server). */
  onTiming?(name: string, ms: number, attrs: Record<string, unknown>): void;
  /** Tests: fake TypeSafe transport. */
  jevFetch?: typeof fetch;
  /**
   * Tests: how close a person's messages are to be one request for the router, and the unit of how long a run holds
   * its first model call while they type (`ROUTER_QUIET_MS`).
   */
  routerQuietMs?: number;
  /** Websites' icons (ADR 0278 §9); absent (tests): a message's sites are left alone. */
  siteIcons?: SiteIcons;
  /** Tests: a fake judge (no model calls for "is this a stop?" and the like). */
  judge?: Judge;
  /** Tests: a fake writer of the working line's first words, or null for none (no model call at a run's start). */
  intents?: IntentWriter | null;
  /** Tests: a fake schedule reader (no model calls for "toda segunda às 9h" and the like). */
  schedules?: ScheduleReader;
  /** Tests: fake S3 server and DNS for org buckets. */
  s3Fetch?: S3Fetch;
  /** Tests: fake speech providers. */
  speechFetch?: SpeechFetch;
  resolveHost?: ResolveHost;
  /** Per-run stage breakdown (debug log). */
  onRunProfile?: RunExecutorDeps["onRunProfile"];
  /** Tests: a fake GitHub (git smart HTTP and REST) for the git proxy and tools. */
  github?: { gitUrl: string; apiUrl: string; fetch: typeof fetch };
  /** Tests: this process's replica id for the machine hub (default: random). */
  replicaId?: string;
  /** Tools on demand (ADR 0043; default on). Tests turn it off: every granted tool is listed. */
  toolsOnDemand?: boolean;
  /** Where emails get their pictures (`emailArtFor` at boot); default: linked from `PUBLIC_URL`'s `/email/`. */
  emailArt?: EmailArt;
  log?: {
    info(message: string, data?: Record<string, unknown>): void;
    warn(message: string, data?: Record<string, unknown>): void;
    error?(message: string, data?: Record<string, unknown>): void;
  };
  /** Error reports (ADR 0104) for failures nothing logs: learning's (`reportLearnFailure`). */
  errors?: ErrorReporter;
  /** Tests: where integration apps' webhooks are sent (default: `outboundFetch`). */
  integrationFetch?: typeof fetch;
}

/** How this server follows the coding CLIs' vendor releases (ADR 0327), from its settings. */
export const cliReleaseSettingsOf = (config: Config): CliReleaseSettings => ({
  on: config.CLI_RELEASES,
  channel: config.CLI_CHANNEL,
});

/** The embeddings servers the settings name; undefined when they name none, and search goes on words alone. */
export function embeddingsOf(config: Config): GatewayEmbeddings | undefined {
  const model = config.EMBEDDING_MODEL;
  const tuning = { kinds: config.EMBEDDINGS_KINDS, queryTimeoutMs: config.EMBEDDINGS_QUERY_TIMEOUT_MS };
  if (config.EMBEDDINGS_PROVIDER === "voyage" && config.VOYAGE_API_KEY)
    return { provider: createVoyageEmbeddings({ model }), apiKey: config.VOYAGE_API_KEY, ...tuning };
  if (config.EMBEDDINGS_PROVIDER !== "openai" || !config.EMBEDDINGS_URL) return undefined;
  const url = config.EMBEDDINGS_FALLBACK_URL;
  const servedAs = config.EMBEDDINGS_FALLBACK_MODEL ?? model ?? DEFAULT_OPENAI_EMBEDDING_MODEL;
  return {
    provider: createOpenAIEmbeddings({ url: config.EMBEDDINGS_URL, model }),
    apiKey: config.EMBEDDINGS_API_KEY ?? "",
    ...(url && !embeddingFallbackRefusal(model, servedAs)
      ? {
          fallback: {
            provider: createOpenAIEmbeddings({ url, model, servedAs }),
            apiKey: config.EMBEDDINGS_FALLBACK_API_KEY ?? "",
          },
        }
      : {}),
    ...tuning,
  };
}

/**
 * Wires the engine the same way for the server and the tests: Model Gateway
 * (budgets, embeddings), Tool Gateway (connectors + context tools + extra
 * sources), context deps (summaries, reflection), and the job handlers.
 */
export function buildEngine(o: EngineOptions) {
  const { db, config, adapters } = o;
  const keyWrappers = [adapters.keyWrapper];
  const embeddings = o.embeddings ?? embeddingsOf(config);
  const gateway = createModelGateway({
    db,
    keyWrappers,
    providers: o.modelProviders,
    platformCredentials: adapters.platformCredentials,
    onBudgetThreshold: async (e) => {
      await notifyOwnerOnBudget(adapters.pubsub, db)(e);
      await queueBudgetEmail(db, config.PUBLIC_URL, e);
    },
    embeddings,
    errors: o.errors,
  });
  const context: ContextDeps = {
    db,
    gateway,
    search: adapters.search,
    summaryModel: config.SUMMARY_MODEL,
    cheapModels: { openai: config.OPENAI_CHEAP_MODEL },
    pubsub: adapters.pubsub,
    judge: o.judge,
    schedules: o.schedules,
    errors: o.errors,
    reflect: {
      everyMessages: config.REFLECT_EVERY_MESSAGES,
      idleMinutes: config.REFLECT_IDLE_MINUTES,
      maxPerThread: config.REFLECT_MAX_PER_THREAD,
    },
    learn: {
      maxPerAgentDay: config.LEARN_MAX_PER_AGENT_DAY,
      minToolCalls: config.LEARN_MIN_TOOL_CALLS,
      skillAfter: config.LEARN_SKILL_AFTER,
    },
  };
  // The installation's Jev key (ADR 0073): `TYPESAFE_API_KEY`, else the one its owner adds in Settings.
  const jevKey = createJevKey({
    db,
    keyWrapper: adapters.keyWrapper,
    keyWrappers,
    envKey: config.TYPESAFE_API_KEY,
    fetch: o.jevFetch,
  });
  // The small model that routes and judges on an organization's keys (ADR 0074): the deployment's own on a
  // Claude or an OpenAI key, the catalog's routing pick on the others.
  const smallModels = { anthropic: config.ROUTER_MODEL, openai: config.OPENAI_CHEAP_MODEL };
  // Semantic judgments (stop requests, hand-offs, permission changes): Jev while the installation has its key,
  // with the org's small model as fallback (also past a workspace's platform AI for the month, ADR 0079).
  if (!context.judge) {
    const llmJudge = createLlmJudge({
      gateway,
      resolveModel: (orgId) => smallModelFor({ db, gateway }, orgId, smallModels),
    });
    // Past the platform AI, the workspace's own key refusing its small model is the cap too, and its admins hear it
    // once a month (ADR 0079 amendment of 2026-12-16).
    const toldRefused = new Set<string>();
    const fallback = withJudgeFallback(
      platformCapJudge(
        db,
        createJevJudge({
          key: jevKey,
          gateway,
          model: config.JEV_MODEL,
          memoryModel: config.JEV_MEMORY_MODEL,
          timeoutMs: config.JEV_TIMEOUT_MS,
          visionModel: config.JEV_VISION_MODEL,
          fetch: o.jevFetch,
        }),
      ),
      llmJudge,
      () => jevKey.usable(),
    );
    context.judge = platformCapFallback(db, fallback, async (orgId, model, reason) => {
      const month = new Date().toISOString().slice(0, 7);
      if (toldRefused.has(`${orgId}:${month}`)) return;
      toldRefused.add(`${orgId}:${month}`);
      await notifyPlatformAiRefused({ db, pubsub: adapters.pubsub }, orgId, month, { model, reason });
    });
  }
  context.intents =
    o.intents === undefined
      ? createLlmIntentWriter({ gateway, resolveModel: (orgId) => smallModelFor({ db, gateway }, orgId, smallModels) })
      : (o.intents ?? undefined);
  // Screenshots go only to Jev's vision model: with a fake judge (tests) nothing looks at them.
  const vision = o.judge ? undefined : () => jevKey.usable();
  // Nothing is judged for a workspace on hold or suspended: Jev bills the server, not the workspace.
  context.judge = standingJudge(db, context.judge);
  // The agents' conversation layer: a fast reply on the org's cheap model while a task works or waits.
  const talker = createTalker({
    db,
    pubsub: adapters.pubsub,
    gateway,
    resolveModel: (orgId) => resolveSummaryModel(context, orgId),
  });
  // Drive files a network fetches for a post (ADR 0170 §4).
  const media = connectorMediaLinks({
    secret: config.AGENTES_SECRET,
    publicUrl: config.PUBLIC_URL,
    resolveHost: o.resolveHost,
  });
  // Services through Composio (ADR 0107) share the mailboxes' client and its per-workspace count of calls.
  const composio = composioConnectorsOf(adapters.mail);
  const connectorDeps = {
    db,
    keyWrappers,
    oauthApps: connectorOAuthApps(config),
    inReview: connectorsInReview(
      connectorOAuthApps(config),
      isAgentesCloud(config.PUBLIC_URL),
      config.CONNECTOR_META_ADS_APPROVED,
    ),
    publicUrl: config.PUBLIC_URL,
    http: o.http,
    connect: withComposio(o.mcpConnect ?? connectOverHttp, composio),
    composio,
    onConnected: (connection: Parameters<typeof settleConnectCards>[1]) =>
      void settleConnectCards({ db, pubsub: adapters.pubsub }, connection),
  };
  const storage: StorageDeps = {
    db,
    keyWrappers,
    platform: adapters.platformBlobs,
    fetch: o.s3Fetch,
    resolveHost: o.resolveHost,
  };
  const artifacts: ArtifactDeps = {
    db,
    blobs: createBlobStoreResolver(storage),
    pubsub: adapters.pubsub,
    maxFileBytes: maxFileBytes(config),
  };
  // The coding CLIs follow their vendors' releases behind a canary (ADR 0327).
  const cliReleases = cliReleaseSettingsOf(config);
  // Agents' computers (ADR 0025): connected machines, through the hub that holds their sockets.
  const machineHub = createMachineHub({
    db,
    pubsub: adapters.pubsub,
    replicaId: o.replicaId,
    publicUrl: config.PUBLIC_URL,
    maxHellos: config.MACHINE_HELLOS_AT_ONCE,
    readyEmail: adapters.email.delivers ? { publicUrl: config.PUBLIC_URL, gateway } : null,
    errors: o.errors,
    keyWrappers,
    cliReleases,
    handsOver: config.SHUTDOWN_HANDOVER_MS > 0,
  });
  // The plans signed in on people's computers check a change where no key or judge can.
  context.plans = machineHub;
  // Live files (ADR 0196): the documents this process hosts, for people's sockets and for agents' tools, which may run
  // in any process. A change crosses processes through the database and pub/sub, so it names this one (`replicaId`).
  const liveDeps: LiveDeps = {
    ...artifacts,
    pubsub: adapters.pubsub,
    replicaId: machineHub.replicaId,
    // To the server's log (nowhere in tests), errors as errors where that log has them.
    log: {
      info: (message: string, data?: Record<string, unknown>) => o.log?.info(message, data),
      warn: (message: string, data?: Record<string, unknown>) => o.log?.warn(message, data),
      error: (message: string, data?: Record<string, unknown>) => (o.log?.error ?? o.log?.warn)?.(message, data),
    },
    // A live file an agent opens or edits for work asked in a call goes on that call's stage (ADR 0298).
    ...(adapters.voice ? { onAgentHere: (input) => callStageChanged({ db, pubsub: adapters.pubsub }, input) } : {}),
  };
  const live = createLiveDocs(liveDeps);
  // Live files' downloads as Excel, PowerPoint, CSV and PDF, versions included (ADR 0198).
  setLiveExporter(officeLiveExporter);
  // Pictures on canvases (ADR 0197): asked by people's routes and agents' tools, made by the `live.image` job, whose
  // workers in any process are woken as soon as one is asked.
  const images = createLiveImages({
    artifacts,
    live,
    gateway,
    wake: () => void adapters.pubsub.publish(WAKE_TOPIC, { type: "wake" }).catch(() => {}),
    log: o.log,
  });
  // Clips agents make (ADR 0293): handed to their provider by `generate_video`, followed by the `video.check` job.
  const videos = createVideos({ db, artifacts, gateway, pubsub: adapters.pubsub, log: o.log });
  const workspaceComputer =
    config.MACHINE_PROVISIONING === "external" ? { billing: Boolean(config.BILLING_URL) } : undefined;
  const sandbox: SandboxDeps = {
    db,
    machines: { hub: machineHub },
    workspaceComputer,
    // Git through our proxy (ADR 0024): the computer never gets a GitHub token.
    git: { publicUrl: config.PUBLIC_URL, secret: config.AGENTES_SECRET },
    publicUrl: config.PUBLIC_URL,
  };
  // Missions (ADR 0029): their executors' MCP calls and reconnects come through the hub.
  const missionDeps = {
    pubsub: adapters.pubsub,
    hub: machineHub,
    artifacts,
    search: context,
    publicUrl: config.PUBLIC_URL,
    judge: context.judge,
  };
  // The server's GitHub App (ADR 0156): `GITHUB_APP_*`, else the one its owner made from Settings, read on every call
  // (through the getters below), so one made or removed there works without a restart.
  const githubApp = createGitHubAppSettings({
    db,
    keyWrapper: adapters.keyWrapper,
    keyWrappers,
    env: githubAppConfig(config),
  });
  const githubHttp = o.github ? { apiUrl: o.github.apiUrl, fetch: o.github.fetch } : undefined;
  const githubAppAccess = {
    app: () => githubApp.current(),
    http: githubHttp ?? { apiUrl: "https://api.github.com", fetch: o.http ?? fetch },
  };
  const gitProxy: GitProxyDeps = {
    db,
    secret: config.AGENTES_SECRET,
    connectors: connectorDeps,
    upstream: o.github,
    get app() {
      return githubApp.current();
    },
  };
  // Skills read from their links (installing, updating): private repositories through the workspace's GitHub.
  const skillDeps: SkillDeps = {
    db,
    blobs: artifacts.blobs,
    fetch: o.http,
    resolveHost: o.resolveHost,
    github: {
      connectors: connectorDeps,
      get app() {
        return githubApp.current();
      },
    },
    pubsub: adapters.pubsub,
  };
  // The Vault (ADR 0144): built-in items sealed with the installation's key wrapper, plus the external sources
  // (1Password, Bitwarden, a module's) the adapters bring.
  const vault: VaultDeps = {
    db,
    keyWrapper: adapters.keyWrapper,
    keyWrappers,
    sources: adapters.vaultSources ?? {},
    pubsub: adapters.pubsub,
  };
  // Automatic verification's technical failures, one memory for the browser tools and the jobs (ADR 0040 §26).
  const captchaReports = createCaptchaReports(o.errors, releaseOf(config));
  // The agent's own browser on its connected computer (ADR 0040): `browser:use`, when the machine serves it.
  // Targets in words, checks and finds go to the judge (ADR 0054); screenshots only to Jev's vision model.
  // A saved login from the Vault is sealed for the agent's computer at the step that types it (ADR 0144).
  const browserTools = createBrowserToolSource({
    machines: { hub: machineHub },
    pubsub: adapters.pubsub,
    judge: context.judge,
    vision,
    publicUrl: config.PUBLIC_URL,
    errors: o.errors,
    captchaReports,
    vault,
    captcha:
      adapters.captchaRegistry ??
      (adapters.captcha
        ? { solvers: { [adapters.captcha.id]: adapters.captcha }, providerOrder: () => [adapters.captcha?.id ?? ""] }
        : undefined),
  });
  // The workspace's cap of live background works (ADR 0121 §7).
  setWorkOrgCap(config.AGENT_WORK_MAX_PER_ORG);
  // What the screens' routes pass (`actionServices` in routes/app/context.ts), from what this process holds: the right
  // hand's catalog actions, and their Undo by words on an outside chat.
  const actionServices: ActionServices = {
    hooks: { hooks: hookConfig(config), keyWrappers, rateLimiter: adapters.rateLimiter },
    routines: { context, mail: adapters.mail, hooks: hookConfig(config), connectors: connectorDeps },
    connectors: { ...connectorDeps, resolveHost: o.resolveHost },
    mail: { keyWrappers, mail: adapters.mail, publicUrl: config.PUBLIC_URL, resolveHost: o.resolveHost },
    artifacts,
    hub: machineHub,
    // Made below, from the same parts as these.
    get calls() {
      return calls;
    },
  };
  const connectorTools = createConnectorToolSource({
    ...connectorDeps,
    artifacts,
    log: o.log,
    judge: context.judge,
    media,
    askedMeansApproved: config.ASKED_MEANS_APPROVED,
    githubApp: githubAppAccess,
    callerIdentity: mcpCallerIdentity(config),
    fileLinks: mcpFileLinks(config),
  });
  const callVoice = adapters.voice;
  const tools = createToolGateway({
    // An agent's tile in a call shows its computer while its work there uses its browser or desktop, and its voice there
    // knows the step and the page that work is on.
    ...(callVoice
      ? {
          beforeTool: (tool, ctx, input) => void callStep(callVoice, ctx, tool, input).catch(() => {}),
          afterTool: (tool, ctx, output) => {
            void callPage(callVoice, ctx, output).catch(() => {});
            if (/^(browser|desktop)_/.test(tool.name))
              void callScreenInUse(callVoice, ctx, tool.name, { hub: machineHub, output }).catch(() => {});
          },
        }
      : {}),
    sources: [
      // A question for what the agent could find, or a secret asked in the chat, is held first (ADR 0109).
      createAskUserToolSource({ judge: context.judge, tools: () => tools }),
      // The person shares where they are, once, from a card (ADR 0277).
      createAskLocationToolSource(),
      // Missing something a request needs: ask for it (an approval card) instead of failing.
      createPermissionToolSource({ pubsub: adapters.pubsub, servedAgents: connectorTools.servedAgents }),
      // The agent browser asks a person for help (ADR 0040 §6).
      createBrowserHandoffToolSource({ pubsub: adapters.pubsub, machines: { hub: machineHub } }),
      // The agent takes back a request for a person it no longer needs (listed while it has one open).
      createWithdrawRequestToolSource({ pubsub: adapters.pubsub }),
      // An agent that handled what another waits to answer (its plan, budget or computer) lets it go.
      createReleaseAsksToolSource({ pubsub: adapters.pubsub }),
      // An agent with no AI connected is refused at once: its answer would never come.
      createAskAgentToolSource({
        pubsub: adapters.pubsub,
        ai: { gateway, machines: machineHub },
        judge: context.judge,
      }),
      createFindAgentToolSource({ machines: machineHub }),
      createUsageToolSource({ pubsub: adapters.pubsub }),
      // What people saved for the agent in the Vault, found before it asks them (ADR 0144).
      createVaultToolSource(vault),
      // What the agent says it is doing, next to its name (ADR 0084).
      createSetStatusToolSource({ pubsub: adapters.pubsub }),
      // How the person asked agents to talk to them (ADR 0147).
      createAgentStyleToolSource(),
      // Its own voice, screen and invites in a call, when someone there asks (ADR 0298): only with a voice service.
      ...(adapters.voice
        ? [createCallVoiceToolSource({ db, pubsub: adapters.pubsub, voice: adapters.voice, hub: machineHub })]
        : []),
      // The right hand in meetings held elsewhere: `calls` is made below, from the same parts as these tools.
      ...(adapters.voice ? [createMeetingToolSource(() => calls)] : []),
      // An agent rings a person, in the workspaces the voice service lists for it (ADR 0298).
      ...(adapters.voice ? [createCallPersonToolSource(() => calls)] : []),
      // The agents' own line on their commits, off or on again when a person asks any agent (ADR 0156).
      createCoAuthorToolSource(),
      // A person's feedback, sent by the agent they asked or offered by it when the app fails, where the server takes
      // feedback (ADR 0160 §11, §12).
      createFeedbackToolSource({
        to: feedbackDestination(config),
        version,
        rateLimiter: adapters.rateLimiter,
        contact: supportChatOf(config) !== null,
      }),
      createReactToolSource({ pubsub: adapters.pubsub }),
      createSayNowToolSource({ pubsub: adapters.pubsub }),
      // A GIF or the agent's sticker when asked (ADR 0091): listed by the workspace's switches and the agent's.
      createMediaToolSource({ pubsub: adapters.pubsub, gifs: adapters.gifs ?? null }),
      // Long work goes to the background and reports back by itself, on every brain (ADR 0121).
      createWorkToolSource({ pubsub: adapters.pubsub }),
      // An agent comes back to a conversation by itself (a CI run, a deploy), instead of promising to.
      createFollowUpToolSource({ pubsub: adapters.pubsub }),
      // The right hand sees what the team is doing, with no model call (ADR 0137 §13).
      createTeamStatusToolSource(),
      // Background runs (routines) speak only through it, with a GIF where the agent may send one (ADR 0091).
      createHandOffToolSource({
        pubsub: adapters.pubsub,
        judge: context.judge,
        tools: () => tools,
        gif: createAgentGifPoster(adapters.gifs),
        artifacts,
        routines: actionServices.routines,
      }),
      // A routine's agent writes its work as a script, proved against its own firings (ADR 0317).
      createRoutineScriptToolSource({ tools: () => tools, judge: context.judge }),
      // A webhook routine's run reads one of its calls whole: its text shortens long calls to fit.
      createWebhookCallToolSource(),
      // Runs nobody called by name may stay quiet (reply-policy.ts): listed only for them.
      createPassToolSource(),
      createArtifactToolSource(artifacts, live),
      createDriveLinkToolSource({
        ...artifacts,
        secret: config.AGENTES_SECRET,
        publicUrl: config.DRIVE_PUBLIC_URL ?? config.PUBLIC_URL,
        judge: context.judge,
        askedMeansApproved: config.ASKED_MEANS_APPROVED,
      }),
      // A Drive file to an upload address an app handed out, from the server, for every brain.
      createSendFileToolSource({ ...artifacts, fetch: outboundFetch({ resolveHost: o.resolveHost }) }),
      // Spreadsheets, presentations and canvases agents edit with people, and images onto a canvas (ADR 0196, 0197);
      // pictures from the web are downloaded through the public-address guard (ADR 0196 §8).
      createLiveFileToolSource({
        artifacts,
        live,
        images,
        videos,
        web: { resolveHost: o.resolveHost },
        // A canvas's screens are laid out by the agent's own browser when it has one (ADR 0276).
        screens: browserTools.screens,
      }),
      // Comments on a picture, a video or a PDF, seen, made and resolved by the agent there (ADR 0208).
      createCommentToolSource({ artifacts, pubsub: adapters.pubsub, judge: context.judge }),
      // Live blocks and votes in the agent's own conversation (ADR 0113).
      createBlockToolSource(artifacts),
      createChatToolSource({ pubsub: adapters.pubsub, artifacts, gif: createAgentGifPoster(adapters.gifs) }),
      createWorkspaceToolSource({ pubsub: adapters.pubsub }),
      // Setting up the workspace from the chat: Connect cards a person clicks, channels with Undo, new agents proposed.
      createSetupToolSource({
        pubsub: adapters.pubsub,
        ai: { gateway, machines: machineHub },
        context,
        catalog: {
          oauthApps: connectorDeps.oauthApps,
          mail: adapters.mail,
          composio,
          inReview: connectorDeps.inReview,
        },
        server: { publicUrl: config.PUBLIC_URL, secret: config.AGENTES_SECRET },
        probe: (url) => probeMcpServer({ ...connectorDeps, resolveHost: o.resolveHost }, url),
        services: actionServices,
      }),
      // A link to a page of ours with the right hand's reply on an outside chat (ADR 0187 §12).
      createSurfaceViewToolSource(),
      // Undo by words of what the right hand made at once for the person on an outside chat (ADR 0187).
      createSurfaceUndoToolSource({ pubsub: adapters.pubsub, services: actionServices }),
      createIssueToolSource(artifacts),
      // Dashboards and widgets (ADR 0135 §10): boards for the person, and a widget run's only voice (`update_widget`).
      createDashboardToolSource({ db, pubsub: adapters.pubsub, context, ai: { gateway, machines: machineHub } }),
      createSkillToolSource({
        ...skillDeps,
        judge: context.judge,
        computer: sandbox,
        context,
      }),
      createCalendarToolSource({
        db,
        pubsub: adapters.pubsub,
        publicUrl: config.PUBLIC_URL,
        // Made below, from the same parts as these tools.
        get calls() {
          return calls;
        },
      }),
      createScheduleToolSource({
        pubsub: adapters.pubsub,
        context,
        mail: adapters.mail,
        hooks: hookConfig(config),
        connectors: connectorDeps,
        ai: { gateway, machines: machineHub },
        askedMeansApproved: config.ASKED_MEANS_APPROVED,
      }),
      createWikiToolSource({ pubsub: adapters.pubsub, search: context }),
      createContextToolSource(context),
      createNotebookToolSource(),
      createProductHelpToolSource(isAgentesCloud(config.PUBLIC_URL) ? "cloud" : "selfhost"),
      createCodingToolSource({
        db,
        pubsub: adapters.pubsub,
        connectors: connectorDeps,
        hub: machineHub,
        github: githubAppAccess,
      }),
      connectorTools,
      // Connectors of our own (ADR 0170): no MCP server, every tool served here.
      createNativeConnectorToolSource({
        ...connectorDeps,
        artifacts,
        monthlyCaps: { x: config.CONNECTOR_X_CALLS_PER_MONTH },
        media,
      }),
      // The agent's own address (ADR 0333). Before people's mailboxes: `mail_own_…` names are its own.
      createAgentMailToolSource({ artifacts, pubsub: adapters.pubsub }),
      // People's mailboxes (ADR 0038): only when the server has a mail path (Composio, IMAP).
      createMailToolSource({
        keyWrappers,
        mail: adapters.mail,
        publicUrl: config.PUBLIC_URL,
        resolveHost: o.resolveHost,
        artifacts,
      }),
      // People's Postgres databases (ADR 0039): read-only queries, when the server has a driver.
      createDatabaseToolSource({ keyWrappers, databases: adapters.databases, resolveHost: o.resolveHost }),
      createMissionToolSource(missionDeps),
      // Approval from the people who decide (ADR 0126): after the missions source, whose own request_approval wins
      // in a mission's thread.
      createApprovalRequestToolSource(),
      // Computer-brain runs only (calls through the runner bridge): before the sandbox tools, so these
      // win a name clash (`start_task`) there.
      createMissionRunToolSource(missionDeps),
      createSandboxToolSource({
        ...sandbox,
        artifacts,
        skills: { blobs: artifacts.blobs },
        pubsub: adapters.pubsub,
        // Saved keys for one command (`run_code` with `keys`, ADR 0144).
        vault,
        live,
      }),
      // Phones through connected computers and waiting for a device (bring your own devices).
      createDeviceToolSource({
        db,
        machines: { hub: machineHub },
        pubsub: adapters.pubsub,
        artifacts,
        publicUrl: config.PUBLIC_URL,
        rateLimiter: adapters.rateLimiter,
      }),
      browserTools,
      createPersonalBrowserToolSource({ pubsub: adapters.pubsub, secret: config.AGENTES_SECRET }),
      // Reading the web, for every agent and run (ADR 0109): a search service when configured, else the agent's
      // own browser, else DuckDuckGo's HTML page.
      createWebToolSource({
        braveKey: config.BRAVE_SEARCH_API_KEY,
        searxngUrl: config.SEARXNG_URL,
        browser: browserTools.readPage,
        resolveHost: o.resolveHost,
        // ADR 0237 on a self-hosted server: pages through the computer that lends the workspace its internet.
        lent: (orgId) => egressFetch.lentFetch(orgId),
        usage: gateway,
        pubsub: adapters.pubsub,
        nameSites: (hosts) => void o.siteIcons?.name(hosts),
        // `show_image` (ADR 0217): pictures from the web saved where the run posts.
        artifacts,
      }),
      // The agent's own desktop (ADR 0062): `desktop:use` with Run code, when its computer serves desktop use.
      createDesktopToolSource({
        machines: { hub: machineHub },
        pubsub: adapters.pubsub,
        judge: context.judge,
        vision,
        publicUrl: config.PUBLIC_URL,
      }),
      // The person's own apps on their connected computer (ADR 0258): with Run code, when its runner serves them.
      createPersonAppsToolSource({ machines: { hub: machineHub }, pubsub: adapters.pubsub }),
      // Git through our proxy (ADR 0024): connected machines clone and push through the runner's `git.sync`
      // (only our credential reaches the machine; nothing global changes there).
      createGitToolSource({
        sandbox,
        connectors: connectorDeps,
        get app() {
          return githubApp.current();
        },
        github: githubHttp,
        pubsub: adapters.pubsub,
      }),
      ...(o.toolSources ?? []),
    ],
    catalog: { oauthApps: connectorDeps.oauthApps, mail: adapters.mail, composio, inReview: connectorDeps.inReview },
    pubsub: adapters.pubsub,
    askedMeansApproved: config.ASKED_MEANS_APPROVED,
    askedMeasure:
      config.ASKED_MEASURE && context.judge ? { judge: context.judge, rateLimiter: adapters.rateLimiter } : undefined,
    // One of our own tools broke: where the server takes feedback, the agent may offer a report (ADR 0160 §12).
    ...(feedbackDestination(config) ? { faultHint: APP_FAULT_HINT } : {}),
  });
  // Mission tasks' tools and computer-brain runs' tools come through the hub's MCP bridge (ADR 0032).
  // Runs waiting for a device (bring your own devices) go on when its computer is back or its phones report it free.
  const missionHooks = createMissionHooks({ db, ...missionDeps, tools });
  const deviceWaits = deviceWaitHooks({ db, pubsub: adapters.pubsub });
  const hooks = {
    ...missionHooks,
    online: async (machineId: string) => {
      await missionHooks.online?.(machineId);
      await deviceWaits.online(machineId).catch(() => undefined);
      // Code sessions whose worktree waited for this computer (ADR 0215) are prepared now.
      await ensureCodeSessionsOn({ db, pubsub: adapters.pubsub, hub: machineHub, git: sandbox.git }, machineId).catch(
        () => undefined,
      );
    },
    phonesChanged: deviceWaits.phonesChanged,
    callsStayHere: (orgId: string) => egressRelay.carriesReads(orgId),
  };
  machineHub.setMissionHooks(hooks);
  // The agent's Chrome started ahead of its first command (ADR 0040 §11): a head start, so a refusal costs nothing.
  const warmBrowser = (at: Parameters<typeof warmAgentBrowser>[2]) =>
    void warmAgentBrowser(db, machineHub, at).catch(() => {});
  // The page's picture for the agent's card (ADR 0040 §22): without it, the one from before stays.
  const keepPicture = (at: Parameters<typeof keepAgentPicture>[2]) =>
    void keepAgentPicture(db, machineHub, at).catch(() => {});
  // The agent browser's live view (ADR 0040 §7): the runner's frames go to viewers in memory. Its log says how each
  // view's own socket went (§7.1).
  const browserLive = createBrowserLive({
    db,
    pubsub: adapters.pubsub,
    hub: machineHub,
    warm: warmBrowser,
    keepPicture,
    log: o.log,
  });
  // The agent's pointer on its desktop (ADR 0062): to each person who has that screen open, the newest kept here.
  const desktopPointers = createDesktopPointers({
    viewers: (screenId, machineId) => streams.desktopViewers(screenId, machineId),
    send: (viewer, event) =>
      void (viewer.recording
        ? publishRecorderEvent(adapters.pubsub, viewer.recording, event)
        : publishUserEvent(adapters.pubsub, viewer.orgId, viewer.userId, event)),
  });
  machineHub.setBrowserHooks({
    ...browserLive.hubHooks,
    desktopPointer: desktopPointers.report,
    desktopStopped: desktopPointers.stopped,
    streamStarting: (machineId, streamId) => streams.starting(machineId, streamId),
    closed(machineId) {
      browserLive.hubHooks.closed(machineId);
      desktopPointers.closed(machineId);
    },
    watched: (machineId) => browserLive.watchingOn(machineId) || streams.some((s) => s.machineId === machineId),
  });
  // agentes.chat Cloud reads the screen's text while a person is in control (ADR 0076); a self-hosted server never.
  const sessions = config.SESSION_SCREENING ? createSessionScreening({ db, hub: machineHub, log: o.log }) : null;
  // Agents' desktops and terminals (ADR 0058): each person's stream paired with the runner's data socket for it,
  // its access checked again while open; control changing hands closes the views it hides. Where sessions are
  // screened no terminal opens: a shell nobody screens would be the way around it.
  const egressRelay = createEgressRelay({
    db,
    hub: machineHub,
    pubsub: adapters.pubsub,
    publicUrl: config.PUBLIC_URL,
    log: o.log,
  });
  const egressFetch = createEgressFetch(egressRelay);
  const streams = createStreamBroker({
    db,
    hub: machineHub,
    authorize: async (input) => {
      if (sessions && input.request.kind === "terminal") return { refused: STREAM_CLOSE.notFound, reason: NO_TERMINAL };
      const target = await authorizeStream(
        { db, hub: machineHub, rateLimiter: adapters.rateLimiter, pubsub: adapters.pubsub },
        input,
      );
      if (!("machineId" in target)) return target;
      // Someone opened the agent's desktop: its browser gets ready for the agent's next command meanwhile. Not for
      // a browser card's view (ADR 0058 §7): a card that only looks doesn't start Chrome again after Stop.
      if (input.request.kind === "desktop" && !target.held && !input.preview && !target.viaCall) {
        warmBrowser({ orgId: input.orgId, agentId: input.agentId, machineId: target.machineId });
      }
      // A call's tile and its hidden views watch as a card does; the agent an outside meeting is shown is in no call.
      // Not asked of the share itself: the apps hear of it from the voice service, maybe before it is written here.
      if (target.viaCall || (input.preview && (input.recording || (await agentInCall(db, input.orgId, input.agentId)))))
        return { ...target, inCall: true };
      return target;
    },
    recheck: (stream, soon) => recheckStream(db, stream, soon),
    reauthorize: (stream, mode) => reauthorizeStream(db, stream, mode),
    // An agent browser's live view has a data socket of its own too (ADR 0040 §7.1).
    // So does a lent connection's either side (ADR 0237).
    claim: (streamId, machineId, socket, hello) =>
      egressRelay.claim(hello, machineId, socket) ?? browserLive.claimView(streamId, machineId, socket),
    onReady: (stream) => {
      desktopPointers.opened(stream);
      return sessions?.ready(stream);
    },
    onClosed: (stream) => Promise.all([streamClosed(db, stream), sessions?.closed(stream)]),
    onPointer: desktopPointers.person,
    log: o.log,
  });
  const desktops = createDesktopControl({ db, pubsub: adapters.pubsub, hub: machineHub, streams });
  // Computer brains (ADR 0032): Claude Code and Codex on the agent's computer, through the hub. Each turn's
  // run tool token (issued by the engine) goes in `brain.turn.mcp.token`, so the runner bridge maps calls to the run.
  const agentScope = agentScopeFromDb(db);
  const brainLink = hubBrainLink({ hub: machineHub, pubsub: adapters.pubsub });
  /**
   * A computer turn's permission profile (ADR 0053 §3), the same for Claude Code and Codex: a mission run
   * keeps its own (plan before Start and while a write item is live, work otherwise; ADR 0044); a turn in a code
   * session's worktree only reads (plan) while another turn or task of the session changes its files (ADR 0215 §15,
   * one writer at a time); every other run works, whoever woke it (ADR 0109: one permission model, the agent's own).
   * Its own branches are agentes/<handle>/… (what the git proxy accepts). It carries how much the agent asks when that
   * isn't the default (ADR 0173); a mission's turn follows the mission's own setting. A routine's answer about its
   * script, its firing's work done, has our tools alone (ADR 0317 §1), which the gateway keeps to reads and the script.
   */
  const turnPermissions = async (turn: BrainTurn): Promise<BrainTurnRequest["permissions"]> => {
    if (turn.scriptAnswer) return RIGHT_HAND_TURN;
    const agent = await getAgentCached(db, turn.orgId, turn.agentId);
    const lock = await turnLock(db, agent, { ...turn, machineId: turn.session?.machineId, computer: true });
    const asks = () => approvalsLevelOf(db, turn.orgId, turn.agentId).then(asksOf);
    const ownBranches = async () => `agentes/${(await agentScope(turn)).handle}/`;
    // A turn in a code session's worktree only reads while another turn or task of the session holds its write
    // (ADR 0215 §15): one indexed read, for those turns alone.
    const placed = turn.session?.codeSession === true;
    const reads = placed && (await codeSessionTurnPermissions(db, turn)) === "plan";
    // "Files only" keeps Claude Code's file tools (its `--tools` allowlist); a CLI that can't be held to its files
    // gets the locked turn, with our file tools (ADR 0252 addendum 2026-12-03). So does its turn that only reads in a
    // code session: Claude Code's `files` turn edits by itself and its `plan` turn has a shell with the agent's
    // secrets, which "Files only" never gives, while our file tools refuse that turn's writes (ADR 0215 §15).
    if (lock === "files" && agent?.brain === "claude_code" && !reads) return { mode: "files", ...(await asks()) };
    // The team's right hand on a plan, a run outside text feeds (an app's message or a plain webhook's calls), and an
    // agent whose Run code or computer's Commands switch is off: our tools and nothing else (ADR 0137 §4, ADR 0252 and
    // its addenda).
    if (lock) return RIGHT_HAND_TURN;
    if (reads) return { mode: "plan", branchPrefix: await ownBranches(), ...(await asks()) };
    // A code session's conversation is never a mission's: its turns don't look for one.
    const mission = placed ? null : await missionTurnPermissions(db, turn);
    return mission ?? { mode: "work", branchPrefix: await ownBranches(), ...(await asks()) };
  };
  // Before a chat turn on a connected machine: the agent's checkouts updated through the git proxy, the turn
  // started in the repository it is about, and the "# Your code" block (ADR 0024 addendum).
  const prepareCode = (turn: Parameters<typeof prepareAgentCode>[1]) => {
    const app = githubApp.current();
    return prepareAgentCode(
      {
        db,
        hub: machineHub,
        git: { publicUrl: config.PUBLIC_URL, secret: config.AGENTES_SECRET },
        github: app ? { app, http: githubAppAccess.http } : null,
      },
      turn,
    );
  };
  // A background run (a routine's) keeps no computer process alive after its turn.
  const brains: RunExecutorDeps["brains"] = {
    claude_code: (_agent, run, setup) =>
      createClaudeCodeBrain({
        hub: machineHub,
        pubsub: adapters.pubsub,
        agentScope,
        mcpToken: () => setup.mcpToken(),
        permissions: turnPermissions,
        keepAlive: !run.background,
        prepare: prepareCode,
        ownMcp: (turn, agent, warm, signal) => ownMcpFields({ db, vault, hub: machineHub }, turn, agent, warm, signal),
      }),
    codex: (_agent, run, setup) =>
      new CodexBrain({
        link: brainLink,
        mcp: async () => ({ token: setup.mcpToken() }),
        agent: agentScope,
        permissions: turnPermissions,
        keepAlive: !run.background,
        prepare: prepareCode,
      }),
    // ADR 0114: Cursor's CLI, one process per turn (nothing kept alive between turns).
    cursor: (_agent, _run, setup) =>
      new CursorBrain({
        link: brainLink,
        mcp: async () => ({ token: setup.mcpToken() }),
        agent: agentScope,
        permissions: turnPermissions,
        prepare: prepareCode,
      }),
    // ADR 0132: OpenCode's CLI, one process per turn like Cursor's.
    opencode: (_agent, _run, setup) =>
      new OpencodeBrain({
        link: brainLink,
        mcp: async () => ({ token: setup.mcpToken() }),
        agent: agentScope,
        permissions: turnPermissions,
        prepare: prepareCode,
      }),
    // ADR 0142: Grok Build, one process per turn like Cursor's.
    grok: (_agent, _run, setup) =>
      new GrokBrain({
        link: brainLink,
        mcp: async () => ({ token: setup.mcpToken() }),
        agent: agentScope,
        permissions: turnPermissions,
        prepare: prepareCode,
      }),
    // ADR 0143: Google's Antigravity CLI, one process per turn like Grok's.
    antigravity: (_agent, _run, setup) =>
      new AntigravityBrain({
        link: brainLink,
        mcp: async () => ({ token: setup.mcpToken() }),
        agent: agentScope,
        permissions: turnPermissions,
        prepare: prepareCode,
      }),
    // ADR 0253: Cognition's Devin CLI over ACP, one process per turn like OpenCode's.
    devin: (_agent, _run, setup) =>
      new DevinBrain({
        link: brainLink,
        mcp: async () => ({ token: setup.mcpToken() }),
        agent: agentScope,
        permissions: turnPermissions,
        prepare: prepareCode,
      }),
  };
  // Voice messages (ADR 0100): engines from the environment, and on any other server the one its owner sets, or the
  // helper on this computer they set up (`speech-local.ts`), kept beside the files folder.
  const speechLocal = isAgentesCloud(config.PUBLIC_URL)
    ? null
    : createLocalSpeech({
        dir: config.FILES_DIR ? join(dirname(config.FILES_DIR), "speech") : null,
        fetch: o.speechFetch,
        log: (message, fields) => o.log?.info(message, fields),
      });
  const speech = createSpeechSettings({
    local: speechLocal,
    db,
    keyWrapper: adapters.keyWrapper,
    keyWrappers,
    envOnly: isAgentesCloud(config.PUBLIC_URL),
    fetch: o.speechFetch,
    envEngines: envSpeechEngines(
      config.SPEECH_ENGINES,
      {
        assemblyai: { apiKey: config.ASSEMBLYAI_API_KEY },
        elevenlabs: { apiKey: config.ELEVENLABS_API_KEY },
        soniox: { apiKey: config.SONIOX_API_KEY },
        groq: { apiKey: config.GROQ_API_KEY },
        openai: { apiKey: config.OPENAI_SPEECH_API_KEY },
        deepinfra: { apiKey: config.DEEPINFRA_API_KEY },
        local: {
          baseUrl: config.LOCAL_SPEECH_URL,
          model: config.LOCAL_SPEECH_MODEL,
          apiKey: config.LOCAL_SPEECH_API_KEY,
          warm: config.LOCAL_SPEECH_WARM === "on",
        },
      },
      { fetch: o.speechFetch },
    ),
  });
  // An audio file an agent opens is heard by the same engines as a voice message.
  artifacts.speech = speech.chain;
  const voice: VoiceDeps = {
    db,
    pubsub: adapters.pubsub,
    blobs: artifacts.blobs,
    engines: speech.chain,
    judge: context.judge,
    retentionDays: config.VOICE_RETENTION_DAYS,
    // Fair use is for what we pay for: a self-hosted server has no limit.
    limits: isAgentesCloud(config.PUBLIC_URL)
      ? {
          personMinutesPerDay: config.VOICE_LIMIT_PERSON_MINUTES_PER_DAY,
          orgMinutesPerMember: config.VOICE_LIMIT_ORG_MINUTES_PER_MEMBER,
          orgMinMinutesPerDay: config.VOICE_LIMIT_ORG_MIN_MINUTES_PER_DAY,
        }
      : null,
  };
  /** A model on the endpoint `VOICE_REPLY_*` names, at its own prices. */
  const callModel = (model: string | undefined, prices: Config["VOICE_REPLY_PRICES"]): ServerModel | undefined => {
    const { VOICE_REPLY_URL: url, VOICE_REPLY_API_KEY: apiKey, VOICE_REPLY_STYLE: style = "openai" } = config;
    if (!url || !apiKey || !model || !prices) return undefined;
    return {
      endpoint: { style, baseURL: url.replace(/\/+$/, "") },
      apiKey,
      model,
      prices: endpointPricesFromUsd({
        // That API's 5-minute cache: a read at a tenth of the input price, a write at 1.25 times it.
        ...(style === "anthropic" ? { cacheRead: prices.input / 10, cacheWrite: prices.input * 1.25 } : {}),
        ...prices,
      }),
    };
  };
  // Calls with agents (ADR 0298): only with a voice service; spoken answers and the recap on the server's own model
  // when set, else the workspace's small and summary ones.
  const calls: CallsEngine | undefined = adapters.voice
    ? {
        db,
        pubsub: adapters.pubsub,
        voice: adapters.voice,
        presence: adapters.presence,
        hub: machineHub,
        gateway,
        replyModel: (orgId) => smallModelFor({ db, gateway }, orgId, smallModels),
        judge: context.judge,
        whoModel: config.VOICE_WHO_MODEL ?? "reply",
        recapModel: (orgId) => resolveSummaryModel(context, orgId),
        files: artifacts,
        recordings: { blobs: artifacts.blobs, appUrl: config.PUBLIC_URL },
        // Agentes Cloud alone: its voice service seats the guest.
        ...(isAgentesCloud(config.PUBLIC_URL)
          ? {
              meetings: {
                keyWrappers,
                appUrl: config.PUBLIC_URL,
                ...(config.MEETING_CALENDAR_ADDRESS && config.MEETING_CALENDAR_KEY
                  ? {
                      calendar: createGoogleCalendar({
                        address: config.MEETING_CALENDAR_ADDRESS,
                        account: config.MEETING_CALENDAR_KEY,
                      }),
                    }
                  : {}),
                ...(config.MEETING_GOOGLE_ADDRESS && config.MEETING_GOOGLE_KEY && config.GOOGLE_CLIENT_ID
                  ? {
                      google: createMeetAccounts({
                        address: config.MEETING_GOOGLE_ADDRESS,
                        account: config.MEETING_GOOGLE_KEY,
                      }),
                    }
                  : {}),
                ...(o.log ? { log: o.log } : {}),
              },
            }
          : {}),
        serverModel: callModel(config.VOICE_REPLY_MODEL, config.VOICE_REPLY_PRICES),
        talkModel: callModel(config.VOICE_TALK_MODEL, config.VOICE_TALK_PRICES),
        wake: () => void adapters.pubsub.publish(WAKE_TOPIC, { type: "wake" }).catch(() => {}),
      }
    : undefined;
  const jobDeps: JobDeps = {
    calls,
    feedbackBlobs: adapters.platformBlobs,
    feedbackFetch: o.http,
    accountEmails: adapters.email.delivers ? { publicUrl: config.PUBLIC_URL, support: config.SUPPORT_EMAIL } : null,
    appleRevoke: o.appleRevoke ?? appleTokenRevoker(config),
    voice,
    db,
    gateway,
    pubsub: adapters.pubsub,
    tools,
    context,
    search: adapters.search,
    email: adapters.email,
    emailArt: { ...(o.emailArt ?? emailArtAt(config.PUBLIC_URL)), help: emailHelpOf(config) },
    push: adapters.push,
    // Product analytics' collector (ADR 0274), only with `ANALYTICS_API_URL`.
    productAnalytics: adapters.productAnalytics,
    // Browsers (ADR 0071): full text, encrypted to the browser.
    webPush: adapters.webPush,
    // A push not waiting on the person holds while they have the app open (ADR 0071 §7).
    presence: adapters.presence,
    // Phones signed in to several servers open the push's workspace on this one (ADR 0154).
    pushServer: new URL(config.PUBLIC_URL).origin,
    storage,
    artifacts,
    // The numbers people named that a database query reads (`kpis.ts`), when the server has a driver.
    databases: { keyWrappers, databases: adapters.databases, resolveHost: o.resolveHost },
    // The image job places pictures on canvases through the documents this process hosts (ADR 0197).
    live,
    sandbox,
    skills: skillDeps,
    // A workspace's deletion revokes its grants at GitHub and Composio, and leaves a line in the log.
    connectors: connectorDeps,
    githubApp: githubAppAccess,
    // External Vault sources synced every few minutes (ADR 0144).
    vault,
    mail: adapters.mail,
    siteIcons: o.siteIcons,
    cliReleases: { settings: cliReleases, errors: o.errors, ...(o.log ? { log: o.log } : {}) },
    // An agent's GIF after a light reply (ADR 0091): none without the server's GIF provider.
    gifs: adapters.gifs ?? null,
    log: o.log,
    signInConcurrency: config.CLAUDE_PLAN_CONCURRENCY,
    // A run started on a person's message holds its first model call while they are still typing (ADR 0112), and
    // Claude's API reads the prompt into its cache meanwhile.
    quietMs: o.routerQuietMs ?? ROUTER_QUIET_MS,
    prewarm: true,
    // Tools on demand (ADR 0043): each run lists what the judge expects it to need; the rest behind `find_tools`.
    toolsOnDemand: o.toolsOnDemand ?? true,
    warmBrowser,
    keepPicture,
    brains,
    prepareCode,
    // An image Codex's own tool made on the agent's computer goes to the Drive, as a shared screenshot does.
    shareFile: (ctx, machineId, path) =>
      shareSavedFile(
        { machines: { hub: machineHub }, pubsub: adapters.pubsub, publicUrl: config.PUBLIC_URL },
        ctx,
        machineId,
        path,
        { content: `Saved ${path} in your folder.` },
      ),
    machines: machineHub,
    workspaceComputer,
    // agentes.chat's servers always have their engines: nothing to say there.
    ...(isAgentesCloud(config.PUBLIC_URL)
      ? {}
      : {
          voiceStatus: async (orgId: string) => ({
            state: speech.state(),
            owner: (await speechOwnerIn(db, orgId))?.name ?? null,
          }),
        }),
    releaseRunPhones: (run) => releaseRunPhones({ db, hub: machineHub }, run),
    maxOutputTokens: config.AGENT_MAX_OUTPUT_TOKENS,
    contextMessages: config.AGENT_CONTEXT_MESSAGES,
    blockSpec: (orgId, artifactId, version) => blockSpecAt(artifacts, orgId, artifactId, version),
    maxHops: config.AGENT_MAX_HOPS,
    onTiming: o.onTiming,
    onRunProfile: o.onRunProfile,
    router: {
      enabled: config.ROUTER_ENABLED,
      model: smallModels.anthropic,
      cheapModels: { openai: smallModels.openai },
      // The author's own plan on their computer, where the server isn't the Cloud's (ADR 0074).
      plans: { hub: machineHub, publicUrl: config.PUBLIC_URL },
      minScore: config.ROUTER_MIN_SCORE,
      mentionThreshold: config.ROUTER_MENTION_THRESHOLD,
      quietMs: o.routerQuietMs ?? ROUTER_QUIET_MS,
      // Jev first whenever the installation has its key, unless ROUTER_STRATEGY=llm.
      ...((config.ROUTER_STRATEGY ?? "jev") === "jev"
        ? { jev: { key: jevKey, model: config.JEV_ROUTER_MODEL, timeoutMs: config.JEV_TIMEOUT_MS, fetch: o.jevFetch } }
        : {}),
    },
  };
  const handlers = createJobHandlers(jobDeps);
  Object.assign(
    handlers,
    captchaJobHandlers({
      db,
      reports: captchaReports,
      pubsub: adapters.pubsub,
      hub: machineHub,
      judge: context.judge,
      solvers:
        adapters.captchaRegistry?.solvers ?? (adapters.captcha ? { [adapters.captcha.id]: adapters.captcha } : {}),
      providerOrder: adapters.captchaRegistry?.providerOrder ?? (() => (adapters.captcha ? [adapters.captcha.id] : [])),
      freshRead: async (row, scope) => {
        if (!row.machineId) return { url: null };
        const reply = await machineHub.call(row.machineId, {
          op: "browser.act",
          agent: scope,
          command: "snapshot",
          args: [],
          timeoutSeconds: 30,
        });
        if (!reply.success || !reply.data || typeof reply.data !== "object") return { url: null };
        const data = reply.data as Record<string, unknown>;
        const url = typeof data.url === "string" ? data.url : typeof data.origin === "string" ? data.origin : null;
        if (row.kind === "recaptcha_v3") {
          const assessment = data.assessment;
          // No assessment on the page: the score is unknown, never read as too low.
          if (!assessment || typeof assessment !== "object") return { url };
          const verdict = assessment as Record<string, unknown>;
          return {
            url,
            ...(typeof verdict.action === "string" ? { actionMatches: verdict.action === row.action } : {}),
            ...(typeof verdict.score === "number" ? { score: verdict.score } : {}),
          };
        }
        return { url };
      },
      report: captchaReporter(
        adapters.captchaRegistry?.solvers ?? (adapters.captcha ? { [adapters.captcha.id]: adapters.captcha } : {}),
      ),
    }),
  );
  // An agent's reply where an integration app reads, to the app's webhook (ADR 0251), through the address-checking fetch.
  const integrationDelivery = { db, keyWrappers, fetch: o.integrationFetch ?? outboundFetch() };
  handlers[INTEGRATION_DELIVERY_JOB] = async (job) => {
    if (!job.orgId) return;
    await deliverToApp(integrationDelivery, job.orgId, String(job.payload.appId), String(job.payload.messageId));
  };
  // A failing block of one of the right hand's lanes is left out of its prompt: it shows here.
  reportLodiLaneErrors((lane, error) => {
    o.log?.warn("right hand lane failed", { lane, error: String(error) });
    o.errors?.capture(error, { lane });
  });
  // Mail accounts, inbound mail and polling (routes and workers).
  const mail: MailDeps = {
    db,
    keyWrappers,
    mail: adapters.mail,
    publicUrl: config.PUBLIC_URL,
    resolveHost: o.resolveHost,
  };
  return {
    gateway,
    /** The search index's vectors (undefined: words alone), for the boot backfill (`queueEmbeddingBackfill`). */
    embeddings,
    tools,
    context,
    handlers,
    /** The same router as `message.posted`'s, for "Responder agora" (null: routing is off). */
    router: messageRouter(jobDeps),
    connectorDeps,
    storage,
    artifacts,
    sandbox,
    /** The Vault (ADR 0144), for its routes. */
    vault,
    gitProxy,
    machineHub,
    browserLive,
    streams,
    /** Live files (ADR 0196): the documents this process hosts (its sockets, agents' tools, the routes). */
    live,
    /** What live files' engine functions take (making one, its pictures, office files). */
    liveDeps,
    /** Pictures on canvases (ADR 0197): the image routes and the agents' `generate_image`. */
    images,
    /** Screened sessions (ADR 0076), for the operator API's review door; null where nothing is screened. */
    sessions,
    desktops,
    mail,
    talker,
    /** Awaited before the server serves (`ready()`), and the owner's routes read and change it. */
    jevKey,
    /** Likewise: the server's GitHub App (ADR 0156). */
    githubApp,
    /** That app and GitHub's REST API, for the poller on a server GitHub's webhook doesn't reach. */
    githubAccess: githubAppAccess,
    /** Likewise: the speech engines, read before the first voice message. */
    speech,
    /** The helper on this computer (null on agentes.chat's servers). */
    speechLocal,
    voice,
    calls,
    /** A person typing where an agent on Claude Code answers: its CLI starts now (`warmWhileTyping`). */
    warmWhileTyping: (where: Parameters<typeof warmWhileTyping>[1]) => warmWhileTyping(jobDeps, where),
    /** A sign from a person's app that a message to an agent comes soon: its computer wakes on a guess. */
    noteWakeIntent: (signal: IntentSignal, where: IntentWhere) => noteWakeIntent(jobDeps, signal, where),
  };
}

export type Engine = ReturnType<typeof buildEngine>;
