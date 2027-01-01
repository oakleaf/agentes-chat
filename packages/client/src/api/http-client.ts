import type { PackageCard, PackageDetails } from "@agenteschat/tokens/agent-package";
import { DRIVE_ZIP_IDS } from "@agenteschat/tokens/files";
import { createCallsApi } from "../calls/api";
import { createCodeApi } from "../code/api";
import { createDashboardsApi } from "../dashboards/api";
import type { ChatPrefs } from "../lib/chat-look";
import { goesInParts } from "../lib/files";
import { humanCheckHeaders } from "../lib/human-check";
import type { OnboardingStepId } from "../lib/onboarding";
import { type LodiPrefs, lodiPrefsOf } from "../lib/right-hand-prefs";
import { browserTimezone } from "../lib/routines";
import { CLOUD_SERVER, withoutTrailingSlashes } from "../lib/server";
import { fetchServerRelease } from "../lib/server-release";
import type {
  SurfaceView,
  ViewApproval,
  ViewBoard,
  ViewConnect,
  ViewConnectAi,
  ViewPlan,
  ViewScreen,
  ViewSecret,
  ViewSecretValue,
  ViewSignInStatus,
  ViewTask,
} from "../lib/surface-view";
import { type UnreadThreads, unreadThreadsOf } from "../lib/unread";
import { sampleVital } from "../lib/vitals";
import { createLiveApi } from "../live/api";
import type { PluginCatalog, PluginInstall } from "../plugins/types";
import { consultSeeds } from "../realtime/consults";
import { steerStore } from "../realtime/steer";
import type {
  SecretRequestSaved,
  VaultConnection,
  VaultImportResult,
  VaultItem,
  VaultItemDetail,
  VaultKeysImportResult,
  VaultOverview,
} from "../vault/types";
import type { BrainPageRead, HttpApi, OpenedWorkspace } from "./client";
import { ApiError, createFileRequester, createRequester, enc, type TransportOptions } from "./http";
import type {
  AccountDeletionPlan,
  AccountLoginStart,
  AccountLoginStatus,
  AccountOrderGroup,
  AccountPermissions,
  AccountReleaseResult,
  ActiveRun,
  Agent,
  AgentAccess,
  AgentAction,
  AgentAudience,
  AgentBrain,
  AgentBrowserSettings,
  AgentChannel,
  AgentComputer,
  AgentCopy,
  AgentDatabase,
  AgentDetail,
  AgentEmailConversation,
  AgentEmailFilter,
  AgentEmailPage,
  AgentEmailSettings,
  AgentForYou,
  AgentGroup,
  AgentHolds,
  AgentLineChange,
  AgentMailbox,
  AgentOwnMcp,
  AgentPerformance,
  AgentPlanUsage,
  AgentProposal,
  AgentProxies,
  AgentProxyTest,
  AgentProxyView,
  AgentQuestion,
  AgentSecret,
  AgentSetup,
  AgentSetupResult,
  AgentSkill,
  AgentStatus,
  AgentStyle,
  AgentsPause,
  AgentUsage,
  AiAccounts,
  AiStatus,
  AppConsent,
  AppNotification,
  Approval,
  ApprovalCovers,
  ApprovalRule,
  ApprovalsLevel,
  AppsList,
  ArchivedChannel,
  ArchiveHandover,
  ArchiveImpact,
  Artifact,
  ArtifactDetail,
  ArtifactFilters,
  ArtifactPage,
  ArtifactVersion,
  AskToJoinResult,
  AuditPage,
  AuthConfig,
  BatchInviteResult,
  BlockState,
  BrainMachine,
  BrowserHandoff,
  BrowserPairing,
  BrowserProfile,
  CalendarEvent,
  CalendarRange,
  CaptchaCancellation,
  CaptchaPolicy,
  CaptchaSettings,
  Channel,
  ChannelCard,
  ChannelMember,
  ChannelOverride,
  Choices,
  CliFetch,
  CliInstall,
  CodeSent,
  CommandApproval,
  ComposioUsage,
  ComputerDevice,
  ComputerQueue,
  ComputerSetup,
  ComputerTarget,
  Connection,
  ConnectLink,
  ConnectLinkState,
  ConnectOutcome,
  ConnectorCatalog,
  ConsultationConversation,
  CostlyDecision,
  CreatedPersonalToken,
  Credential,
  CustomConnectStart,
  CustomServer,
  DatabaseConnection,
  DatabaseTable,
  DesktopPictureView,
  DesktopRelease,
  DesktopStatus,
  DeviceAccount,
  DeviceRequest,
  DevicesList,
  DirectMessage,
  DmRead,
  DriveFolder,
  DriveLink,
  DriveLinkInspection,
  EmailChange,
  EmailDomain,
  EndpointCheck,
  EndpointModel,
  ExternalCalendar,
  FeedbackFile,
  FeedbackOffer,
  FileConversationRef,
  FileWave,
  FirstAgentPicked,
  FirstAgentRest,
  FirstAgents,
  FirstDeliveryRow,
  ForeignMailbox,
  FormerAgent,
  GifKey,
  GifPage,
  GitHubAppInfo,
  GitHubAppInstallation,
  GitHubAppSetup,
  GitHubOrgAccess,
  GitHubRepositories,
  Health,
  HostComputer,
  IdRef,
  ImportedFile,
  ImportedSource,
  ImportPlan,
  Instance,
  IntegrationApp,
  IntegrationAppSecrets,
  Invitation,
  InvitationPreview,
  InvitationState,
  InvitationWithStatus,
  InviteLink,
  InviteLinkChanged,
  InviteLinkMade,
  IphoneRepairView,
  Issue,
  IssueActivity,
  IssueColumn,
  IssueConversationRef,
  IssueProject,
  IssueProjectRef,
  IssueProjects,
  IssuesView,
  JevKey,
  JoinApproval,
  JoinClaim,
  JoinRequest,
  LearnedSkill,
  LinkPreview,
  LocalSpeech,
  Machine,
  MachineAccess,
  MachineAccount,
  MachineOutages,
  MachinePause,
  MachineTask,
  MailAccount,
  MailFolder,
  MailProviders,
  Me,
  MeetingGoogle,
  Member,
  Memory,
  Message,
  MessageCard,
  MessageCards,
  MessagePin,
  MessageVersion,
  Mission,
  MissionBrain,
  MissionCommand,
  MissionCommandRule,
  MissionDecision,
  MissionDelivery,
  MissionEligibleAgent,
  MissionFiles,
  MissionJoinRequest,
  MissionList,
  MissionParticipants,
  MissionPlan,
  MissionReview,
  MissionSettings,
  MissionSummary,
  Model,
  MoveAgentsResult,
  MySuggestion,
  NewAgentSetup,
  NotebookPage,
  NoticePrefs,
  NotificationCount,
  NotificationPage,
  OAuthStart,
  OpenConsult,
  Organization,
  OrgOverview,
  OrgPlanUsage,
  OrgRoles,
  OrgSettings,
  OwnOAuthClient,
  PageTarget,
  PendingReturn,
  PeopleUsage,
  Person,
  PersonLimits,
  PersonUsage,
  PhoneDevice,
  PhoneSignIn,
  PlanServes,
  Poll,
  ProblemReportPreview,
  Proposal,
  ReactionCount,
  RecentPlace,
  Reminder,
  RemovalPreview,
  RightHandApprovals,
  RightHandPlace,
  RoleMailLoss,
  RosterMember,
  Routine,
  RoutineHook,
  RoutineModelView,
  RoutineRun,
  RoutineRunCall,
  RoutineScriptDetail,
  RuleInfo,
  Run,
  RunConsultation,
  RunStep,
  ScopeGrant,
  SearchFilterInput,
  SearchHit,
  SecretRequest,
  ServerTelemetry,
  SidebarItem,
  SidebarItems,
  SidebarSection,
  SidebarView,
  SignInMethod,
  SignInOptions,
  Skill,
  SkillDetail,
  SkillDraft,
  SkillPick,
  SkillProposal,
  SkillSettings,
  SkillSourceUpdate,
  SkillSuggestion,
  SpeechKey,
  StartChoice,
  StorageConfig,
  StorageMigration,
  StorageTestResult,
  SuggestedAi,
  SupportChatIdentity,
  SurfaceLink,
  SurfaceLinkCode,
  SurfaceLinks,
  SurfaceNudge,
  TalkAsk,
  TaskManagerView,
  TaskOutput,
  TaskSteps,
  Team,
  TeamProposalCard,
  TeamTemplate,
  ThreadFilters,
  ThreadFollow,
  ThreadInfo,
  ThreadPage,
  TrashedArtifact,
  UndoAllResult,
  UnreadFile,
  UnreadTask,
  UsageOverview,
  UsageQueue,
  UsageReport,
  WaitingList,
  WebhookSetup,
  WifiIphones,
  WifiPairing,
  WikiGitConflictDetail,
  WikiGitSync,
  WikiGitSyncInput,
  WikiGitSyncResult,
  WikiGraph,
  WikiImportResult,
  WikiPage,
  WikiPageSummary,
  WikiTopRead,
  WikiVersion,
  WorkingRun,
  WorkspaceActionCard,
  WorkspaceActionCardView,
  WorkspaceBoot,
  WorkspaceEmail,
  WorkspaceLimits,
  WorkThreadResult,
  XcodeFixView,
} from "./types";
import { createPartUploads, formOptions } from "./upload";

/** Search filters as query parameters (lists comma-separated). */
const filterQuery = (f: SearchFilterInput | undefined) =>
  f
    ? Object.fromEntries(
        Object.entries(f).map(([k, v]) => [k, Array.isArray(v) ? v.join(",") || undefined : v === true ? "true" : v]),
      )
    : {};

const pageBody = (to: PageTarget) => (typeof to === "string" ? { url: to } : to);
const org = (orgId: string) => `/api/app/organizations/${enc(orgId)}`;
/** Who talks to an agent made from a card, for its body: nothing when the person chose nobody. */
const withAudience = (audience: AgentAudience | undefined) => (audience ? { audience } : {});
/** A view page's secret on its request: the page has no session cookie to send. */
const viewSession = (session: string) => ({ headers: { authorization: `Bearer ${session}` } });
/** `?others=1`: a list that also holds everyone else's personal connections (who manages connectors gets them). */
const othersQuery = (options?: { others?: boolean }) => (options?.others ? "?others=1" : "");
/** The most agents one `POST …/agent-setup` takes (the server's `SETUP_AGENTS_MAX`). */
const SETUP_AGENTS_PER_CALL = 200;
/** Pages of an agent's email looked through, on a server older than its folders, for one with anything of the folder. */
const OLDER_PAGES = 10;

/** The server's health: 200 while it serves, 503 while it drains or its database is down. */
export const HEALTH_PATH = "/api/health";

/** The list's query string (booleans as "true"; nothing for what isn't set). */
const threadQuery = (f: Partial<ThreadFilters>) => ({
  tab: f.tab,
  channelId: f.channelId,
  agentId: f.agentId,
  needsYou: f.needsYou ? "true" : undefined,
  mine: f.mine ? "true" : undefined,
  q: f.q?.trim() || undefined,
  cursor: f.cursor,
  limit: f.limit,
});

const csv = (list: readonly string[] | undefined) => (list?.length ? list.join(",") : undefined);

/** The Drive's filters as `GET …/artifacts` reads them. */
const artifactQuery = (f: ArtifactFilters) => ({
  q: f.q,
  kind: f.kind,
  kinds: csv(f.kinds),
  channelId: f.channelId,
  channelIds: csv(f.channelIds),
  authorType: f.author?.type,
  authorId: f.author?.id,
  changed: f.changed && f.author ? "1" : undefined,
  authors: csv(f.authors?.map((a) => `${a.type}:${a.id}`)),
  who: f.who,
  sort: f.sort && f.sort !== "recent" ? f.sort : undefined,
  folder: f.folderId === null ? "root" : f.folderId,
  limit: f.limit,
  counts: f.counts === false ? "0" : undefined,
});

/**
 * The real backend: `/api/health` and `/api/app/*` (apps/server/src/routes/app).
 * The web app calls it with no options (same origin, its cookie). The phone app
 * passes `baseUrl` and `headers` (its session cookie and `X-Agentes-Client`),
 * merged into every request, JSON and files alike.
 */
export function createHttpApi(options: TransportOptions = {}): HttpApi {
  const request = createRequester(options);
  const emailDomain = async (orgId: string, init: Parameters<typeof request>[1] = {}, path = "") =>
    (await request<{ domain: EmailDomain | null }>(`${org(orgId)}/email/domain${path}`, init)).domain;
  const files = createFileRequester(options);
  const inParts = createPartUploads(request, files);
  // agentes.chat itself, for its public answers (the desktop app's newest build): another origin, no cookie.
  const cloud = createRequester({ baseUrl: CLOUD_SERVER, ...(options.fetch ? { fetch: options.fetch } : {}) });
  /** Prefix for URLs the platform opens itself (file links); "" on the web. */
  const base = withoutTrailingSlashes(options.baseUrl ?? "");
  const nullOn = async <T>(status: number, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof ApiError && error.status === status) return null;
      throw error;
    }
  };
  // Every category this build has words for (`all=2`). A server from before that number refuses it: what it knows then.
  const noticePrefs = async (orgId: string, init?: Parameters<typeof request>[1]): Promise<NoticePrefs> => {
    const ask = (all: 1 | 2) => request<NoticePrefs>(`${org(orgId)}/notification-prefs?all=${all}`, init);
    try {
      return await ask(2);
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) return ask(1);
      throw error;
    }
  };

  return {
    actions: {
      undo: (orgId, actionId) => request<AgentAction>(`${org(orgId)}/actions/${enc(actionId)}/undo`, { json: {} }),
      redo: (orgId, actionId) => request<AgentAction>(`${org(orgId)}/actions/${enc(actionId)}/redo`, { json: {} }),
      undoMessage: (orgId, messageId) =>
        request<UndoAllResult>(`${org(orgId)}/messages/${enc(messageId)}/actions/undo`, { json: {} }),
    },
    actionCards: {
      get: (orgId, messageId) => request<WorkspaceActionCardView>(`${org(orgId)}/action-cards/${enc(messageId)}`),
      decide: (orgId, messageId, decision, knows) =>
        request<{ card: WorkspaceActionCard }>(`${org(orgId)}/action-cards/${enc(messageId)}/${decision}`, {
          json: knows ? { knows } : {},
        }),
    },
    agentPackages: {
      review: (orgId, messageId) => request<PackageDetails>(`${org(orgId)}/agent-packages/${enc(messageId)}`),
      decide: (orgId, messageId, decision, digest, choices) =>
        request<{ channelId: string; card: PackageCard }>(`${org(orgId)}/agent-packages/${enc(messageId)}`, {
          json: { decision, digest, ...(choices && { choices }) },
        }),
    },
    agentForYou: {
      get: (orgId, agentId, limit) =>
        request<AgentForYou>(`${org(orgId)}/agents/${enc(agentId)}/for-you`, { query: { limit } }),
    },
    pins: {
      list: async (orgId, channelId) =>
        (await request<{ pins: MessagePin[] }>(`${org(orgId)}/channels/${enc(channelId)}/pins`)).pins,
      pin: (orgId, channelId, messageId) =>
        request<MessagePin>(`${org(orgId)}/channels/${enc(channelId)}/pins/${enc(messageId)}`, { json: {} }),
      unpin: (orgId, channelId, messageId) =>
        request<void>(`${org(orgId)}/channels/${enc(channelId)}/pins/${enc(messageId)}`, { method: "DELETE" }),
    },
    threadFollows: {
      follow: (orgId, threadId) =>
        request<ThreadFollow>(`${org(orgId)}/threads/${enc(threadId)}/follow`, { method: "PUT", json: {} }),
      unfollow: (orgId, threadId) =>
        request<ThreadFollow>(`${org(orgId)}/threads/${enc(threadId)}/follow`, { method: "DELETE" }),
    },
    reads: {
      mute: (orgId, channelId, muted) =>
        request<void>(
          `${org(orgId)}/channels/${enc(channelId)}/mute`,
          muted ? { method: "PUT", json: {} } : { method: "DELETE" },
        ),
      markUnread: (orgId, channelId) =>
        request<void>(`${org(orgId)}/channels/${enc(channelId)}/read`, { method: "DELETE" }),
      markThreadRead: (orgId, threadId) => request<void>(`${org(orgId)}/threads/${enc(threadId)}/read`, { json: {} }),
      unreadThreads: async (orgId) => unreadThreadsOf(await request<UnreadThreads>(`${org(orgId)}/unread-threads`)),
      markAllThreadsRead: async (orgId) =>
        (await request<{ count: number }>(`${org(orgId)}/unread-threads/read`, { json: {} })).count,
      unreadTasks: async (orgId) => (await request<{ tasks: UnreadTask[] }>(`${org(orgId)}/unread-tasks`)).tasks,
      unreadFiles: async (orgId) => (await request<{ files: UnreadFile[] }>(`${org(orgId)}/unread-files`)).files,
    },
    recents: {
      list: async (orgId, limit) =>
        (await request<{ places: RecentPlace[] }>(`${org(orgId)}/recents`, { query: { limit } })).places,
    },
    working: {
      list: async (orgId) => (await request<{ runs: WorkingRun[] }>(`${org(orgId)}/active-runs`)).runs,
      taskManager: (orgId, since, doneToday) =>
        request<TaskManagerView>(`${org(orgId)}/task-manager`, {
          query: { since: since || undefined, doneToday: doneToday ? "true" : undefined },
        }),
      taskSteps: (orgId, runId) => request<TaskSteps>(`${org(orgId)}/task-manager/${enc(runId)}/steps`),
      continueTasks: (orgId, runIds) =>
        request<{ continued: number }>(`${org(orgId)}/task-manager/continue`, { json: { runIds } }),
      pauseAgents: (orgId) => request<{ paused: AgentsPause | null }>(`${org(orgId)}/agents-pause`, { json: {} }),
      resumeAgents: (orgId) => request<{ resumed: number }>(`${org(orgId)}/agents-pause`, { method: "DELETE" }),
    },
    mail: {
      providers: (orgId) => request<MailProviders>(`${org(orgId)}/mail/providers`),
      accounts: async (orgId, options) =>
        (await request<{ accounts: MailAccount[] }>(`${org(orgId)}/mail/accounts${othersQuery(options)}`)).accounts,
      connectImap: async (orgId, input) =>
        (await request<{ account: MailAccount }>(`${org(orgId)}/mail/accounts/imap`, { json: input })).account,
      connectComposio: (orgId, input) =>
        request<{ accountId: string; redirectUrl: string }>(`${org(orgId)}/mail/accounts/composio`, { json: input }),
      update: async (orgId, accountId, input) =>
        (
          await request<{ account: MailAccount }>(`${org(orgId)}/mail/accounts/${enc(accountId)}`, {
            method: "PATCH",
            json: input,
          })
        ).account,
      disconnect: (orgId, accountId) =>
        request<void>(`${org(orgId)}/mail/accounts/${enc(accountId)}`, { method: "DELETE" }),
      suggestedAddresses: async (orgId, accountId) =>
        (await request<{ addresses: string[] }>(`${org(orgId)}/mail/accounts/${enc(accountId)}/suggested-addresses`))
          .addresses,
      folders: async (orgId, accountId) =>
        (await request<{ folders: MailFolder[] }>(`${org(orgId)}/mail/accounts/${enc(accountId)}/folders`)).folders,
      agent: async (orgId, agentId) =>
        (await request<{ mailboxes: AgentMailbox[] }>(`${org(orgId)}/agents/${enc(agentId)}/mail`)).mailboxes,
      setAgent: (orgId, agentId, accountId, input) =>
        request<AgentMailbox>(`${org(orgId)}/agents/${enc(agentId)}/mail/${enc(accountId)}`, {
          method: "PUT",
          json: input,
        }),
    },
    databases: {
      list: async (orgId) =>
        (await request<{ connections: DatabaseConnection[] }>(`${org(orgId)}/databases`)).connections,
      connect: async (orgId, input) =>
        (await request<{ connection: DatabaseConnection }>(`${org(orgId)}/databases`, { json: input })).connection,
      update: async (orgId, connectionId, input) =>
        (
          await request<{ connection: DatabaseConnection }>(`${org(orgId)}/databases/${enc(connectionId)}`, {
            method: "PATCH",
            json: input,
          })
        ).connection,
      disconnect: (orgId, connectionId) =>
        request<void>(`${org(orgId)}/databases/${enc(connectionId)}`, { method: "DELETE" }),
      tables: async (orgId, connectionId, database) =>
        (
          await request<{ tables: DatabaseTable[] }>(
            `${org(orgId)}/databases/${enc(connectionId)}/tables${database ? `?database=${enc(database)}` : ""}`,
          )
        ).tables,
      serverDatabases: async (orgId, connectionId, refresh) =>
        (
          await request<{ databases: string[] }>(
            `${org(orgId)}/databases/${enc(connectionId)}/databases${refresh ? "?refresh=1" : ""}`,
          )
        ).databases,
      agent: async (orgId, agentId) =>
        (await request<{ databases: AgentDatabase[] }>(`${org(orgId)}/agents/${enc(agentId)}/databases`)).databases,
      setAgent: (orgId, agentId, connectionId, input) =>
        request<AgentDatabase>(`${org(orgId)}/agents/${enc(agentId)}/databases/${enc(connectionId)}`, {
          method: "PUT",
          json: input,
        }),
    },
    browser: {
      settings: (orgId, agentId) => request<AgentBrowserSettings>(`${org(orgId)}/agents/${enc(agentId)}/browser`),
      setDomains: (orgId, agentId, allowedDomains) =>
        request<AgentBrowserSettings>(`${org(orgId)}/agents/${enc(agentId)}/browser`, {
          method: "PUT",
          json: { allowedDomains },
        }),
      agentHandoff: async (orgId, agentId, screen = "browser", seat) =>
        (
          await request<{ handoff: BrowserHandoff | null }>(`${org(orgId)}/agents/${enc(agentId)}/${screen}/handoff`, {
            query: seat ? { seat } : {},
          })
        ).handoff,
      agentControl: async (orgId, agentId, screen = "browser", seat) =>
        (
          await request<{ canControl: boolean }>(`${org(orgId)}/agents/${enc(agentId)}/${screen}/control`, {
            query: seat ? { seat } : {},
          })
        ).canControl,
      handoff: (orgId, handoffId) => request<BrowserHandoff>(`${org(orgId)}/browser/handoffs/${enc(handoffId)}`),
      takeControl: (orgId, handoffId) =>
        request<BrowserHandoff>(`${org(orgId)}/browser/handoffs/${enc(handoffId)}/control`, { json: {} }),
      done: (orgId, handoffId, note) =>
        request<BrowserHandoff>(`${org(orgId)}/browser/handoffs/${enc(handoffId)}/done`, {
          json: note ? { note } : {},
        }),
      failed: (orgId, handoffId, note) =>
        request<BrowserHandoff>(`${org(orgId)}/browser/handoffs/${enc(handoffId)}/failed`, {
          json: note ? { note } : {},
        }),
      cancel: (orgId, handoffId) =>
        request<BrowserHandoff>(`${org(orgId)}/browser/handoffs/${enc(handoffId)}/cancel`, { json: {} }),
      takeover: (orgId, agentId, runId, screen = "browser", seat, callId, from) =>
        request<BrowserHandoff>(`${org(orgId)}/agents/${enc(agentId)}/${screen}/takeover`, {
          json: {
            ...(runId ? { runId } : {}),
            ...(seat ? { seat } : {}),
            ...(callId ? { callId } : {}),
            ...(from ? { from } : {}),
          },
        }),
      open: (orgId, agentId, to) =>
        request<void>(`${org(orgId)}/agents/${enc(agentId)}/browser/open`, { json: pageBody(to) }),
      stop: (orgId, agentId, seat) =>
        request<void>(`${org(orgId)}/agents/${enc(agentId)}/browser/stop`, { json: {}, query: seat ? { seat } : {} }),
      restart: (orgId, agentId) => request<void>(`${org(orgId)}/agents/${enc(agentId)}/browser/restart`, { json: {} }),
    },
    agentEmail: {
      list: async (orgId, agentId, { filter, q, cursor } = {}) => {
        const ask = (filter?: AgentEmailFilter, after = cursor) =>
          request<AgentEmailPage>(`${org(orgId)}/agents/${enc(agentId)}/email`, {
            query: { ...(filter ? { filter } : {}), ...(q ? { q } : {}), ...(after ? { cursor: after } : {}) },
          });
        try {
          return await ask(filter);
        } catch (error) {
          // A server older than these folders, as for the minutes of an update: what it has of them, never an error.
          const older = error instanceof ApiError && error.status === 400 && error.params?.field === "filter";
          if (!older || (filter !== "inbox" && filter !== "sent")) throw error;
          const its = (page: AgentEmailPage) =>
            page.threads.filter((row) => (filter === "sent" ? row.lastIsOurs : row.state !== "held"));
          let page = await ask();
          const counts = { ...page.counts, all: page.threads.length };
          // An empty page would say there is nothing at all.
          for (let n = 1; n < OLDER_PAGES && its(page).length === 0 && page.nextCursor; n++)
            page = await ask(undefined, page.nextCursor);
          return { ...page, counts, threads: its(page) };
        }
      },
      thread: (orgId, agentId, threadId) =>
        request<AgentEmailConversation>(`${org(orgId)}/agents/${enc(agentId)}/email/threads/${enc(threadId)}`),
      markRead: (orgId, agentId, threadId, read, asOf) =>
        request<void>(
          `${org(orgId)}/agents/${enc(agentId)}/email/threads/${enc(threadId)}/read`,
          read ? { json: { asOf } } : { method: "DELETE" },
        ),
      markAllRead: (orgId, agentId, asOf) =>
        request<void>(`${org(orgId)}/agents/${enc(agentId)}/email/read`, { json: { asOf } }),
      setSpam: (orgId, agentId, threadId, spam) =>
        request<AgentEmailConversation>(
          `${org(orgId)}/agents/${enc(agentId)}/email/threads/${enc(threadId)}/spam`,
          spam ? { json: {} } : { method: "DELETE" },
        ),
      heldText: (orgId, agentId, threadId, itemId) =>
        request<{ text: string }>(
          `${org(orgId)}/agents/${enc(agentId)}/email/threads/${enc(threadId)}/items/${enc(itemId)}/text`,
        ),
      file: (orgId, agentId, threadId, itemId, n) =>
        files.bytes(
          `${org(orgId)}/agents/${enc(agentId)}/email/threads/${enc(threadId)}/items/${enc(itemId)}/files/${n}`,
        ),
      release: (orgId, agentId, threadId, itemId) =>
        request<AgentEmailConversation>(
          `${org(orgId)}/agents/${enc(agentId)}/email/threads/${enc(threadId)}/items/${enc(itemId)}/release`,
          { json: {} },
        ),
      settings: (orgId, agentId) => request<AgentEmailSettings>(`${org(orgId)}/agents/${enc(agentId)}/email/settings`),
      update: (orgId, agentId, input) =>
        request<AgentEmailSettings>(`${org(orgId)}/agents/${enc(agentId)}/email/settings`, {
          method: "PATCH",
          json: input,
        }),
      workspace: (orgId) => request<WorkspaceEmail>(`${org(orgId)}/email`),
      updateWorkspace: (orgId, input) =>
        request<WorkspaceEmail>(`${org(orgId)}/email`, { method: "PATCH", json: input }),
    },
    agentProxies: {
      list: (orgId) => request<AgentProxies>(`${org(orgId)}/agent-proxies`),
      set: (orgId, input) => request<AgentProxyView>(`${org(orgId)}/agent-proxies`, { method: "PUT", json: input }),
      remove: (orgId, machineId) =>
        request<void>(`${org(orgId)}/agent-proxies`, { method: "DELETE", json: { machineId } }),
      test: (orgId, input) => request<AgentProxyTest>(`${org(orgId)}/agent-proxies/test`, { json: input }),
      fromCard: (orgId, messageId) =>
        request<{ proxy: AgentProxyView; test: AgentProxyTest }>(`${org(orgId)}/agent-proxies/from-card`, {
          json: { messageId },
        }),
    },
    emailDomain: {
      get: (orgId) => emailDomain(orgId),
      add: (orgId, domain) => emailDomain(orgId, { json: { domain } }),
      check: (orgId) => emailDomain(orgId, { json: {} }, "/check"),
      use: (orgId, inUse) => emailDomain(orgId, { method: "PATCH", json: { inUse } }),
      remove: (orgId) => emailDomain(orgId, { method: "DELETE" }),
    },
    browserProfiles: {
      list: async (orgId, machineId) =>
        (
          await request<{ profiles: BrowserProfile[] }>(`${org(orgId)}/browser-profiles`, {
            query: machineId ? { machineId } : {},
          })
        ).profiles,
      create: (orgId, input) => request<BrowserProfile>(`${org(orgId)}/browser-profiles`, { json: input }),
      update: (orgId, profileId, input) =>
        request<BrowserProfile>(`${org(orgId)}/browser-profiles/${enc(profileId)}`, { method: "PATCH", json: input }),
      remove: (orgId, profileId) =>
        request<void>(`${org(orgId)}/browser-profiles/${enc(profileId)}`, { method: "DELETE" }),
      takeover: (orgId, profileId) =>
        request<BrowserProfile>(`${org(orgId)}/browser-profiles/${enc(profileId)}/takeover`, { json: {} }),
      handback: (orgId, profileId) =>
        request<BrowserProfile>(`${org(orgId)}/browser-profiles/${enc(profileId)}/handback`, { json: {} }),
      open: (orgId, profileId, to) =>
        request<void>(`${org(orgId)}/browser-profiles/${enc(profileId)}/open`, { json: pageBody(to) }),
      setDefault: (orgId, agentId, profileId) =>
        request<void>(`${org(orgId)}/agents/${enc(agentId)}/browser-profile`, { method: "PUT", json: { profileId } }),
      request: (orgId, agentId) =>
        request<void>(`${org(orgId)}/agents/${enc(agentId)}/browser-profile/request`, { json: {} }),
    },
    desktop: {
      status: (orgId, agentId, seat, peek) =>
        request<DesktopStatus>(`${org(orgId)}/agents/${enc(agentId)}/desktop`, {
          query: { ...(seat ? { seat } : {}), ...(peek ? { peek: "1" } : {}) },
        }),
      picture: (orgId, agentId, seat) =>
        request<DesktopPictureView>(`${org(orgId)}/agents/${enc(agentId)}/desktop/picture`, {
          query: seat ? { seat } : {},
        }),
      holds: (orgId, agentId) => request<AgentHolds>(`${org(orgId)}/agents/${enc(agentId)}/holds`),
      stopHold: (orgId, agentId, holdId) =>
        request<void>(`${org(orgId)}/agents/${enc(agentId)}/holds/${enc(holdId)}`, { method: "DELETE" }),
    },
    plugins: {
      catalog: (orgId) => request<PluginCatalog>(`${org(orgId)}/plugins/catalog`),
      list: async (orgId) => (await request<{ plugins: PluginInstall[] }>(`${org(orgId)}/plugins`)).plugins,
      get: async (orgId, id) => (await request<{ plugin: PluginInstall }>(`${org(orgId)}/plugins/${enc(id)}`)).plugin,
      install: async (orgId, input) =>
        (await request<{ plugin: PluginInstall }>(`${org(orgId)}/plugins`, { json: input })).plugin,
      restart: async (orgId, id, input = {}) =>
        (await request<{ plugin: PluginInstall }>(`${org(orgId)}/plugins/${enc(id)}/restart`, { json: input })).plugin,
      remove: (orgId, id) => request<void>(`${org(orgId)}/plugins/${enc(id)}`, { method: "DELETE" }),
      finishXSignIn: async (orgId, search) =>
        (await request<{ plugin: PluginInstall }>(`${org(orgId)}/plugins/x-api/return`, { json: { search } })).plugin,
    },
    vault: {
      overview: (orgId) => request<VaultOverview>(`${org(orgId)}/vault`),
      item: (orgId, itemId) => request<VaultItemDetail>(`${org(orgId)}/vault/items/${enc(itemId)}`),
      create: (orgId, input) => request<VaultItem>(`${org(orgId)}/vault/items`, { json: input }),
      update: (orgId, itemId, patch) =>
        request<VaultItem>(`${org(orgId)}/vault/items/${enc(itemId)}`, { method: "PATCH", json: patch }),
      remove: (orgId, itemId) => request<void>(`${org(orgId)}/vault/items/${enc(itemId)}`, { method: "DELETE" }),
      setAccessMany: (orgId, ids, access) =>
        request(`${org(orgId)}/vault/items/bulk/access`, { method: "PUT", json: { ids, access } }),
      removeMany: (orgId, ids) => request(`${org(orgId)}/vault/items/bulk/delete`, { json: { ids } }),
      importCsv: (orgId, input) => request<VaultImportResult>(`${org(orgId)}/vault/import`, { json: input }),
      importKeys: (orgId, input) => request<VaultKeysImportResult>(`${org(orgId)}/vault/keys`, { json: input }),
      move: (orgId, itemId, scope) =>
        request<VaultItem>(`${org(orgId)}/vault/items/${enc(itemId)}/move`, { json: { scope } }),
      connect: (orgId, input) => request<VaultConnection>(`${org(orgId)}/vault/connections`, { json: input }),
      updateConnection: (orgId, connectionId, patch) =>
        request<VaultConnection>(`${org(orgId)}/vault/connections/${enc(connectionId)}`, {
          method: "PATCH",
          json: patch,
        }),
      syncConnection: (orgId, connectionId) =>
        request<VaultConnection>(`${org(orgId)}/vault/connections/${enc(connectionId)}/sync`, { json: {} }),
      removeConnection: (orgId, connectionId) =>
        request<void>(`${org(orgId)}/vault/connections/${enc(connectionId)}`, { method: "DELETE" }),
    },
    captcha: {
      get: (orgId) => request<CaptchaSettings>(`${org(orgId)}/captcha`),
      save: (orgId, input) => request<CaptchaPolicy>(`${org(orgId)}/captcha`, { method: "PUT", json: input }),
      cancel: (orgId, attemptId) =>
        request<CaptchaCancellation>(`${org(orgId)}/captcha/${enc(attemptId)}/cancel`, { json: {} }),
    },
    gifs: {
      search: (orgId, query) =>
        request<GifPage>(`${org(orgId)}/gifs`, {
          query: {
            q: query.q?.trim() || undefined,
            category: query.category ?? undefined,
            offset: query.offset || undefined,
            limit: query.limit,
            lang: query.lang,
          },
        }),
    },
    links: {
      preview: (orgId, url, messageId) =>
        request<{ preview: LinkPreview | null }>(`${org(orgId)}/link-preview`, { query: { url, messageId } }),
    },
    reminders: {
      create: (orgId, input) => request<Reminder>(`${org(orgId)}/reminders`, { json: input }),
      cancel: (orgId, reminderId) =>
        request<Reminder>(`${org(orgId)}/reminders/${enc(reminderId)}`, { method: "DELETE" }),
    },
    system: {
      health: async () => {
        try {
          return await request<Health>(HEALTH_PATH);
        } catch (error) {
          // 503 still carries the edition; anything else: assume Cloud.
          if (error instanceof ApiError) return { status: "degraded", version: "", edition: "cloud" };
          throw error;
        }
      },
      instance: () => request<Instance>("/api/instance"),
      serverRelease: () => fetchServerRelease(options.fetch ?? ((input, init) => fetch(input, init))),
      telemetry: () => nullOn(404, () => request<ServerTelemetry>("/api/app/telemetry")),
      setTelemetry: (enabled) => request<ServerTelemetry>("/api/app/telemetry", { method: "PUT", json: { enabled } }),
      reportVitals: (report) => request<void>("/api/app/client-vitals", { json: report }),
      previewProblemReport: (input) =>
        request<ProblemReportPreview>("/api/app/problem-reports/preview", { json: input }),
      sendProblemReport: (input) => request<{ id: string }>("/api/app/problem-reports/send", { json: input }),
      sendFeedback: (input) => request<void>("/api/app/feedback", { json: input }),
      uploadFeedbackFile: (file) => {
        const form = new FormData();
        form.append("file", file, file.name);
        return files.upload<FeedbackFile>("/api/app/feedback/files", form);
      },
      dropFeedbackFile: (id) => request<void>(`/api/app/feedback/files/${enc(id)}`, { method: "DELETE" }),
      decideFeedbackOffer: async (orgId, messageId, decision) =>
        (
          await request<{ offer: FeedbackOffer }>(`/api/app/feedback/offers/${enc(messageId)}`, {
            json: { orgId, decision },
          })
        ).offer,
      jev: () => nullOn(404, () => request<JevKey>("/api/app/jev")),
      saveJev: (input) =>
        request<JevKey>("/api/app/jev", { method: "PUT", json: typeof input === "string" ? { apiKey: input } : input }),
      checkJev: () => request<JevKey>("/api/app/jev/check", { method: "POST" }),
      removeJev: () => request<JevKey>("/api/app/jev", { method: "DELETE" }),
      gifKey: () => nullOn(404, () => request<GifKey>("/api/app/gif-key")),
      saveGifKey: (apiKey) => request<GifKey>("/api/app/gif-key", { method: "PUT", json: { apiKey } }),
      removeGifKey: () => request<GifKey>("/api/app/gif-key", { method: "DELETE" }),
      speechKey: () => nullOn(404, () => request<SpeechKey>("/api/app/speech-key")),
      saveSpeechKey: (input) => request<SpeechKey>("/api/app/speech-key", { method: "PUT", json: input }),
      removeSpeechKey: () => request<SpeechKey>("/api/app/speech-key", { method: "DELETE" }),
      speechLocal: () => nullOn(404, () => request<LocalSpeech>("/api/app/speech-local")),
      installSpeechLocal: () => request<LocalSpeech>("/api/app/speech-local", { method: "PUT", json: {} }),
      removeSpeechLocal: () => request<LocalSpeech>("/api/app/speech-local", { method: "DELETE" }),
    },
    account: {
      authConfig: () => request<AuthConfig>("/api/app/auth-config"),
      referralsLink: (returnTo) =>
        request<{ url: string; expiresAt: string }>("/api/app/referrals-link", { json: { returnTo } }),
      supportChatIdentity: () => request<SupportChatIdentity>("/api/app/support-chat/identity"),
      signInOptions: (input, humanCheck) =>
        request<SignInOptions>("/api/app/sign-in-options", { json: input, headers: humanCheckHeaders(humanCheck) }),
      me: () => nullOn(401, () => request<Me>("/api/app/me")),
      unread: () =>
        nullOn(401, () =>
          request<{ organizations: { orgId: string; unread: number; waiting: number }[] }>("/api/app/me/unread"),
        ),
      deviceAccounts: async () =>
        (await nullOn(404, () => request<{ accounts: DeviceAccount[] }>("/api/app/device-accounts")))?.accounts ?? [],
      switchDeviceAccount: (userId) =>
        request<void>("/api/app/device-accounts/switch", { method: "POST", json: { userId } }),
      signOutDeviceAccount: (userId) =>
        request<{ signedIn: boolean }>("/api/app/device-accounts/sign-out", {
          method: "POST",
          json: userId ? { userId } : {},
        }),
      updateMe: (input) => request<void>("/api/app/me", { method: "PATCH", json: input }),
      setWorkArea: (area) => request<void>("/api/app/me/work-area", { method: "PUT", json: { area } }),
      setProductAnalytics: (on) => request<void>("/api/app/me/product-analytics", { method: "PUT", json: { on } }),
      track: (call, body) => request<unknown>(`/api/app/t/${call}`, { json: body, keepalive: true }),
      phoneSignIn: () => request<PhoneSignIn>("/api/app/phone-sign-in", { json: {} }),
      addPassword: (password) => request<void>("/api/app/me/password", { json: { password } }),
      signIns: () => request<{ providers: SignInMethod[] }>("/api/app/me/sign-ins"),
      unlinkSignIn: (provider) => request<void>(`/api/app/me/sign-ins/${provider}`, { method: "DELETE" }),
      deletionPlan: () => request<AccountDeletionPlan>("/api/app/account/deletion"),
      deletionCode: () => request<CodeSent>("/api/app/account/deletion/code", { json: {} }),
      delete: (input = {}) => request<void>("/api/app/account", { method: "DELETE", json: input }),
      restore: () => request<void>("/api/app/account/deletion", { method: "DELETE" }),
      changeEmail: (input) => request<EmailChange>("/api/app/account/email", { json: input }),
      undoEmailChange: (token) => request<{ email: string }>("/api/app/email-undo", { json: { token } }),
    },
    views: {
      open: (token) => request<{ session: string; view: SurfaceView }>("/api/app/view/open", { json: { token } }),
      me: (session) => request<SurfaceView>("/api/app/view/me", viewSession(session)),
      board: (session) => request<ViewBoard>("/api/app/view/board", viewSession(session)),
      task: (session, taskId) => request<ViewTask>(`/api/app/view/tasks/${enc(taskId)}`, viewSession(session)),
      screen: (session) => request<ViewScreen>("/api/app/view/screen", viewSession(session)),
      takeover: (session) =>
        request<{ handoff: BrowserHandoff; view: SurfaceView }>("/api/app/view/screen/takeover", {
          json: {},
          ...viewSession(session),
        }),
      done: (session) =>
        request<{ handoff: BrowserHandoff | null }>("/api/app/view/screen/done", { json: {}, ...viewSession(session) }),
      plan: (session) => request<ViewPlan>("/api/app/view/plan", viewSession(session)),
      billingLink: (session) =>
        request<{ url: string }>("/api/app/view/billing-link", { json: {}, ...viewSession(session) }),
      secret: (session) => request<ViewSecret>("/api/app/view/secret", viewSession(session)),
      saveSecret: (session, input: ViewSecretValue) =>
        request<{ title: string; keyHint: string | null }>("/api/app/view/secret/vault", {
          json: input,
          ...viewSession(session),
        }),
      answerSecret: (session, input) =>
        request<{ saved: boolean }>("/api/app/view/secret/answer", { json: input, ...viewSession(session) }),
      declineSecret: (session) => request<void>("/api/app/view/secret/decline", { json: {}, ...viewSession(session) }),
      connectAi: (session) => request<ViewConnectAi>("/api/app/view/connect-ai", viewSession(session)),
      saveKey: (session, input) =>
        request<Credential & { checks?: EndpointCheck[] }>("/api/app/view/connect-ai/key", {
          json: input,
          ...viewSession(session),
        }),
      endpointModels: (session, input) =>
        request<{ baseURL: string; models: { id: string; label?: string; images?: boolean }[]; error?: string }>(
          "/api/app/view/connect-ai/endpoint-models",
          { json: input, ...viewSession(session) },
        ),
      pickHave: (session, input) =>
        request<{ label: string }>("/api/app/view/connect-ai/use", { json: input, ...viewSession(session) }),
      beginSignIn: (session, input) =>
        request<AccountLoginStart>("/api/app/view/connect-ai/sign-in", { json: input, ...viewSession(session) }),
      cancelSignIn: (session, loginId) =>
        request<void>("/api/app/view/connect-ai/sign-in", {
          method: "DELETE",
          query: { loginId },
          ...viewSession(session),
        }),
      sendSignInCode: (session, loginId, box) =>
        request<void>("/api/app/view/connect-ai/sign-in/code", { json: { box, loginId }, ...viewSession(session) }),
      signInStatus: (session, loginId) =>
        request<ViewSignInStatus>("/api/app/view/connect-ai/sign-in", { query: { loginId }, ...viewSession(session) }),
      connect: (session) => request<ViewConnect>("/api/app/view/connect", viewSession(session)),
      startConnect: (session) =>
        request<{ url: string | null; connected: boolean; via?: "computer" }>("/api/app/view/connect/start", {
          json: {},
          ...viewSession(session),
        }),
      completeConnect: (session, input) =>
        request<{ connected: boolean }>("/api/app/view/connect/complete", { json: input, ...viewSession(session) }),
      connectDatabase: (session, url) =>
        request<{ label: string }>("/api/app/view/connect/database", { json: { url }, ...viewSession(session) }),
      approval: (session) => request<ViewApproval>("/api/app/view/approval", viewSession(session)),
      decide: (session, input) =>
        request<{ status: string }>("/api/app/view/approval/decide", { json: input, ...viewSession(session) }),
    },
    meetingGoogle: {
      get: () => request<MeetingGoogle>("/api/app/me/meeting-google"),
      start: (orgId, returnTo) =>
        request<{ authorizeUrl: string }>("/api/app/me/meeting-google", { json: { orgId, returnTo } }),
      unlink: () => request<void>("/api/app/me/meeting-google", { method: "DELETE" }),
      offer: (orgId, callId) =>
        request<{ on: "meeting" | "recap" | null }>(
          `/api/app/me/meeting-google/offer?${new URLSearchParams({ orgId, callId })}`,
        ),
      skip: (orgId, callId) =>
        request<void>(`/api/app/me/meeting-google/skip?${new URLSearchParams({ orgId, callId })}`, { method: "POST" }),
    },
    surfaces: {
      list: () => request<SurfaceLinks>("/api/app/me/surface-links"),
      mintCode: (orgId, surface) =>
        request<SurfaceLinkCode>(`${org(orgId)}/surface-link/code`, { json: surface ? { surface } : {} }),
      confirm: (linkId, digits) =>
        request<SurfaceLink>(`/api/app/me/surface-links/${enc(linkId)}/confirm`, { json: digits ? { digits } : {} }),
      remove: (linkId) => request<void>(`/api/app/me/surface-links/${enc(linkId)}`, { method: "DELETE" }),
      setWorkspace: (linkId, orgId) =>
        request<SurfaceLink>(`/api/app/me/surface-links/${enc(linkId)}/workspace`, { method: "PUT", json: { orgId } }),
      setNudge: (linkId, input) =>
        request<SurfaceNudge>(`/api/app/me/surface-links/${enc(linkId)}/nudge`, { method: "PATCH", json: input }),
      undo: (token) =>
        request<{ unlinked: boolean; surface: string; display: string | null }>("/api/app/surface-undo", {
          json: { token },
        }),
    },
    push: {
      webKey: async () =>
        (await nullOn(404, () => request<{ publicKey: string }>("/api/app/push/web")))?.publicKey ?? null,
      register: (input) => request<void>("/api/app/push/devices", { json: input }),
      unregister: (token) => request<void>("/api/app/push/devices/forget", { json: { token } }),
      liveActivity: (input) => request<void>("/api/app/push/live-activity", { json: input }),
      liveActivityOff: (installId) =>
        request<void>("/api/app/push/live-activity", { method: "DELETE", json: { installId } }),
      stale: async (ids) => (await request<{ stale: string[] }>("/api/app/push/stale", { json: { ids } })).stale,
    },
    orgs: {
      create: (input) =>
        request<{ organization: Organization; generalChannelId: string } & OpenedWorkspace>("/api/app/organizations", {
          json: input,
        }),
      saveOnboarding: (orgId, input) =>
        nullOn(404, () =>
          request<{ step: OnboardingStepId; finished: boolean } & OpenedWorkspace>(`${org(orgId)}/onboarding`, {
            method: "PATCH",
            json: input,
          }),
        ),
      deletionCode: (orgId) => request<CodeSent>(`${org(orgId)}/deletion/code`, { json: {} }),
      deleteWorkspace: async (orgId, input = {}) =>
        (await request<{ deletion: { dueAt: string } }>(`${org(orgId)}/deletion`, { json: input })).deletion,
      restore: (orgId) => request<void>(`${org(orgId)}/deletion`, { method: "DELETE" }),
      resetCode: (orgId) => request<CodeSent>(`${org(orgId)}/reset/code`, { json: {} }),
      reset: async (orgId, input = {}) =>
        (await request<{ reset: { startedAt: string } }>(`${org(orgId)}/reset`, { json: input })).reset,
      setAvatar: (orgId, input) =>
        request<{ avatarUrl: string }>(`${org(orgId)}/me/avatar`, { method: "PUT", json: input }),
      removeAvatar: (orgId) => request<void>(`${org(orgId)}/me/avatar`, { method: "DELETE" }),
      setLogo: (orgId, input) => request<{ logo: string }>(`${org(orgId)}/logo`, { method: "PUT", json: input }),
      removeLogo: (orgId) => request<void>(`${org(orgId)}/logo`, { method: "DELETE" }),
      setAccent: (orgId, accent) =>
        request<{ accent: string | null }>(`${org(orgId)}/accent`, { method: "PUT", json: { accent } }),
      billingLink: (orgId, from, returnTo, plan) =>
        request<{ url: string; expiresAt: string }>(`${org(orgId)}/billing-link`, {
          json: { from, returnTo, ...(plan ? { plan } : {}) },
        }),
      billingOffer: (orgId) => request<{ url: string; expiresAt: string }>(`${org(orgId)}/billing-offer`),
      movePlan: async (orgId, to) => {
        await request(`${org(orgId)}/plan-move`, { json: { to } });
      },
      limits: (orgId) => request<WorkspaceLimits>(`${org(orgId)}/limits`),
      updateMe: (orgId, input) => request<Person>(`${org(orgId)}/me`, { method: "PATCH", json: input }),
      setStatus: (orgId, input) => request<Person>(`${org(orgId)}/me/status`, { method: "PUT", json: input }),
      setStart: (orgId, input) => request<StartChoice>(`${org(orgId)}/me/start`, { method: "PUT", json: input }),
      setShowActivity: async (orgId, show) =>
        (await request<{ show: boolean }>(`${org(orgId)}/me/activity`, { method: "PUT", json: { show } })).show,
      setAgentStyle: async (orgId, style) =>
        (await request<{ style: AgentStyle }>(`${org(orgId)}/me/agent-style`, { method: "PUT", json: { style } }))
          .style,
      setChatPrefs: (orgId, patch) => request<ChatPrefs>(`${org(orgId)}/me/chat`, { method: "PUT", json: patch }),
      setConversationWallpaper: (orgId, channelId, wallpaper) =>
        request<ChatPrefs>(
          `${org(orgId)}/channels/${enc(channelId)}/wallpaper`,
          wallpaper ? { method: "PUT", json: { wallpaper } } : { method: "DELETE" },
        ),
      uploadWallpaperPhoto: (orgId, input) =>
        request<{ url: string }>(`${org(orgId)}/me/wallpaper-photo`, { method: "PUT", json: input }),
      sidebarItems: async (orgId) => (await request<{ items: SidebarItems }>(`${org(orgId)}/me/sidebar`)).items,
      setSidebarItem: async (orgId, item, place) =>
        (await request<{ items: SidebarItems }>(`${org(orgId)}/me/sidebar`, { method: "PATCH", json: { item, place } }))
          .items,
      setSidebarItems: async (orgId, items) =>
        (await request<{ items: SidebarItems }>(`${org(orgId)}/me/sidebar`, { method: "PUT", json: { items } })).items,
      sidebarOrder: async (orgId) =>
        (await request<{ order: SidebarSection[] }>(`${org(orgId)}/me/sidebar/order`)).order,
      setSidebarOrder: async (orgId, order) =>
        (
          await request<{ order: SidebarSection[] }>(`${org(orgId)}/me/sidebar/order`, {
            method: "PUT",
            json: { order },
          })
        ).order,
      issuesView: async (orgId) => (await request<{ view: IssuesView }>(`${org(orgId)}/me/issues-view`)).view,
      setIssuesView: async (orgId, view) =>
        (await request<{ view: IssuesView }>(`${org(orgId)}/me/issues-view`, { method: "PUT", json: { view } })).view,
      sidebarView: async (orgId) => (await request<{ view: SidebarView }>(`${org(orgId)}/me/sidebar/view`)).view,
      boot: (orgId, parts) =>
        request<WorkspaceBoot>(`${org(orgId)}/boot`, { query: { parts: parts?.length ? parts.join(",") : undefined } }),
      setSidebarView: async (orgId, view) =>
        (await request<{ view: SidebarView }>(`${org(orgId)}/me/sidebar/view`, { method: "PUT", json: { view } })).view,
      sidebarToolOrder: async (orgId) =>
        (await request<{ order: SidebarItem[] }>(`${org(orgId)}/me/sidebar/tools`)).order,
      setSidebarToolOrder: async (orgId, order) =>
        (await request<{ order: SidebarItem[] }>(`${org(orgId)}/me/sidebar/tools`, { method: "PUT", json: { order } }))
          .order,
      members: async (orgId) => (await request<{ members: Member[] }>(`${org(orgId)}/members`)).members,
      changeRole: (orgId, userId, role, via) =>
        request<void>(`${org(orgId)}/members/${enc(userId)}`, {
          method: "PATCH",
          json: { role },
          query: via ? { via } : {},
        }),
      removal: (orgId, userId) => request<RemovalPreview>(`${org(orgId)}/members/${enc(userId)}/removal`),
      removeMember: (orgId, userId, via) =>
        request<void>(`${org(orgId)}/members/${enc(userId)}`, { method: "DELETE", query: via ? { via } : {} }),
      passwordLink: (orgId, userId) =>
        request<{ url: string; expiresAt: string }>(`${org(orgId)}/members/${enc(userId)}/password-link`, {
          method: "POST",
          json: {},
        }),
      invitations: async (orgId) =>
        (await request<{ invitations: Invitation[] }>(`${org(orgId)}/invitations`)).invitations,
      revokeInvitation: (orgId, id) => request<void>(`${org(orgId)}/invitations/${enc(id)}`, { method: "DELETE" }),
      previewInvitation: (token) => nullOn(404, () => request<InvitationPreview>(`/api/app/invitations/${enc(token)}`)),
      invitationState: (token) =>
        nullOn(404, () => request<InvitationState>(`/api/app/invitations/${enc(token)}/state`)),
      acceptInvitation: (token, mail) =>
        request<{ orgId: string }>(
          `/api/app/invitations/${enc(token)}/accept${mail ? `?${new URLSearchParams({ mail })}` : ""}`,
          { json: { timeZone: browserTimezone() ?? undefined } },
        ),
      settings: (orgId) => request<OrgSettings>(`${org(orgId)}/settings`),
      updateSettings: (orgId, input) =>
        request<OrgSettings>(`${org(orgId)}/settings`, { method: "PATCH", json: input }),
      setApprovalsLevel: (orgId, input) =>
        request<{ level: ApprovalsLevel; ownAgents: number }>(`${org(orgId)}/approvals-level`, {
          method: "PUT",
          json: input,
        }),
      overview: (orgId) => request<OrgOverview>(`${org(orgId)}/overview`),
      people: async (orgId) => (await request<{ people: Person[] }>(`${org(orgId)}/people`)).people,
      allInvitations: async (orgId) =>
        (await request<{ invitations: InvitationWithStatus[] }>(`${org(orgId)}/invitations/all`)).invitations,
      inviteMany: async (orgId, input) =>
        (await request<{ results: BatchInviteResult[] }>(`${org(orgId)}/invitations/batch`, { json: input })).results,
      resendInvitation: (orgId, id) =>
        request<{ url: string; expiresAt: string }>(`${org(orgId)}/invitations/${enc(id)}/resend`, { json: {} }),
      updateInvitation: (orgId, id, change) =>
        request<{ roleIds: string[]; channelIds: string[]; agentIds: string[] }>(
          `${org(orgId)}/invitations/${enc(id)}`,
          {
            method: "PATCH",
            json: change,
          },
        ),
      usageReport: (orgId, since) => request<UsageReport>(`${org(orgId)}/usage/report`, { query: { since } }),
      planUsage: (orgId) => request<OrgPlanUsage>(`${org(orgId)}/usage/plans`),
      usageOverview: (orgId, period, account, zone) =>
        request<UsageOverview>(`${org(orgId)}/usage/overview`, {
          query: { period, account: account || undefined, zone: zone || undefined },
        }),
      peopleUsage: (orgId, period = {}) => request<PeopleUsage>(`${org(orgId)}/usage/people`, { query: period }),
      peopleUsageCsvUrl: (orgId, period = {}) => {
        const qs = new URLSearchParams(Object.entries(period).filter((e): e is [string, string] => !!e[1]));
        return `${base}${org(orgId)}/usage/people.csv${qs.size ? `?${qs}` : ""}`;
      },
      personUsage: (orgId, userId, period = {}) =>
        request<PersonUsage>(`${org(orgId)}/usage/people/${enc(userId)}`, { query: period }),
      personLimits: (orgId) => request<PersonLimits>(`${org(orgId)}/usage/limits`),
      setPersonLimits: (orgId, limits) =>
        request<PersonLimits>(`${org(orgId)}/usage/limits`, { method: "PUT", json: limits }),
      requestMoreUsage: (orgId) => request<{ requestedAt: string }>(`${org(orgId)}/usage/limits/request`, { json: {} }),
      raisePersonLimit: (orgId, userId, limitUsd) =>
        request<void>(`${org(orgId)}/usage/people/${enc(userId)}/raise`, { json: { limitUsd } }),
      refuseMoreUsage: (orgId, userId) =>
        request<void>(`${org(orgId)}/usage/people/${enc(userId)}/refuse`, { json: {} }),
      teamWeek: (orgId) => request<LodiPrefs>(`${org(orgId)}/team-week`).then(lodiPrefsOf),
      setTeamWeek: (orgId, patch) =>
        request<LodiPrefs>(`${org(orgId)}/team-week`, { method: "PUT", json: patch }).then(lodiPrefsOf),
      actOnTeamWeek: (orgId, messageId, act) =>
        request<void>(`${org(orgId)}/team-week/${enc(messageId)}`, { json: act }),
      audit: (orgId, query = {}) =>
        request<AuditPage>(`${org(orgId)}/audit`, {
          query: {
            actorType: query.actorType,
            actorId: query.actorId,
            via: query.via,
            outcome: query.outcome?.length ? query.outcome.join(",") : undefined,
            waiting: query.waiting ? "true" : undefined,
            kind: query.kind,
            before: query.before,
            limit: query.limit,
          },
        }),
    },
    roles: {
      list: (orgId) => request<OrgRoles>(`${org(orgId)}/roles`),
      create: (orgId, input) => request<{ id: string }>(`${org(orgId)}/roles`, { json: input }),
      update: (orgId, roleId, patch) =>
        request<void>(`${org(orgId)}/roles/${enc(roleId)}`, { method: "PATCH", json: patch }),
      remove: (orgId, roleId) => request<void>(`${org(orgId)}/roles/${enc(roleId)}`, { method: "DELETE" }),
      reorder: (orgId, ids) => request<void>(`${org(orgId)}/roles/order`, { method: "PUT", json: { ids } }),
      setFor: (orgId, userId, roleIds, via, mailLossSeen) =>
        request<{ roleIds: string[] }>(`${org(orgId)}/members/${enc(userId)}/roles`, {
          method: "PUT",
          json: { roleIds, ...(mailLossSeen ? { mailLossSeen } : {}) },
          query: via ? { via } : {},
        }),
      setRow: (orgId, row, holders) =>
        request<OrgRoles>(`${org(orgId)}/permissions/${enc(row)}`, { method: "PUT", json: holders }),
      mailLoss: async (orgId, roleId, userIds) =>
        (
          await request<{ mailboxes: RoleMailLoss[] }>(`${org(orgId)}/roles/${enc(roleId)}/members/preview`, {
            json: { userIds },
          })
        ).mailboxes,
    },
    agentGroups: {
      list: async (orgId) => (await request<{ groups: AgentGroup[] }>(`${org(orgId)}/agent-groups`)).groups,
      create: async (orgId, input) =>
        (await request<{ groups: AgentGroup[] }>(`${org(orgId)}/agent-groups`, { json: input })).groups,
      update: async (orgId, groupId, patch) =>
        (
          await request<{ groups: AgentGroup[] }>(`${org(orgId)}/agent-groups/${enc(groupId)}`, {
            method: "PATCH",
            json: patch,
          })
        ).groups,
      remove: async (orgId, groupId) =>
        (await request<{ groups: AgentGroup[] }>(`${org(orgId)}/agent-groups/${enc(groupId)}`, { method: "DELETE" }))
          .groups,
      merge: async (orgId, groupId, into) =>
        (
          await request<{ groups: AgentGroup[] }>(`${org(orgId)}/agent-groups/${enc(groupId)}/merge`, {
            json: { into },
          })
        ).groups,
      move: async (orgId, agentId, input) =>
        (
          await request<{ groups: AgentGroup[] }>(`${org(orgId)}/agents/${enc(agentId)}/group`, {
            method: "PUT",
            json: input,
          })
        ).groups,
    },
    agents: {
      list: async (orgId) => (await request<{ agents: Agent[] }>(`${org(orgId)}/agents`)).agents,
      planUsage: (orgId, agentId) => request<AgentPlanUsage>(`${org(orgId)}/agents/${enc(agentId)}/usage`),
      performance: (orgId, agentId) => request<AgentPerformance>(`${org(orgId)}/agents/${enc(agentId)}/performance`),
      team: (orgId) => request<Team>(`${org(orgId)}/team`),
      setLines: (orgId, changes) =>
        request<{ previous: AgentLineChange[] }>(`${org(orgId)}/agent-lines`, { method: "PUT", json: { changes } }),
      proposeChannelMove: (orgId, input) => request(`${org(orgId)}/team/channel-move`, { json: input }),
      create: (orgId, input) => request<Agent>(`${org(orgId)}/agents`, { json: input }),
      duplicate: (orgId, agentId, name) =>
        request<AgentCopy>(`${org(orgId)}/agents/${enc(agentId)}/duplicate`, { json: { name } }),
      proposal: (orgId, messageId) => request<AgentProposal>(`${org(orgId)}/agent-proposals/${enc(messageId)}`),
      denyProposal: (orgId, messageId) =>
        request<AgentProposal>(`${org(orgId)}/agent-proposals/${enc(messageId)}/deny`, { json: {} }),
      createProposed: (orgId, messageId, options) =>
        request<{ agent: Agent; proposal: AgentProposal; ai: SuggestedAi["kind"]; testChannelId?: string | null }>(
          `${org(orgId)}/agent-proposals/${enc(messageId)}/create`,
          { json: { ...(options?.test ? { test: true } : {}), ...withAudience(options?.audience) } },
        ),
      askProposal: (orgId, messageId) =>
        request<AgentProposal>(`${org(orgId)}/agent-proposals/${enc(messageId)}/ask`, { json: {} }),
      createTeam: (orgId, messageId, audience) =>
        request<{ card: TeamProposalCard; noAi?: string[] }>(`${org(orgId)}/team-proposals/${enc(messageId)}/create`, {
          json: withAudience(audience),
        }),
      denyTeam: (orgId, messageId) =>
        request<{ card: TeamProposalCard }>(`${org(orgId)}/team-proposals/${enc(messageId)}/deny`, { json: {} }),
      undoTeam: (orgId, messageId) =>
        request<{ card: TeamProposalCard }>(`${org(orgId)}/team-proposals/${enc(messageId)}/undo`, { json: {} }),
      adjustTeamAgent: (orgId, messageId, handle, patch) =>
        request<{ card: TeamProposalCard }>(`${org(orgId)}/team-proposals/${enc(messageId)}/agents/${enc(handle)}`, {
          method: "PATCH",
          json: patch,
        }),
      teamTemplates: async (orgId, locale) =>
        (
          await request<{ templates: TeamTemplate[] }>(`${org(orgId)}/team-templates`, {
            ...(locale ? { query: { locale } } : {}),
          })
        ).templates,
      applyTeamTemplate: (orgId, templateId, locale, audience) =>
        request<{
          channelId: string;
          messageId: string;
          state: TeamProposalCard["state"];
          error: TeamProposalCard["error"] | null;
        }>(`${org(orgId)}/team-templates/${enc(templateId)}/use`, {
          json: { ...(locale ? { locale } : {}), ...withAudience(audience) },
        }),
      decideCostly: (orgId, signalId, decision) =>
        request<{ state: CostlyDecision }>(`${org(orgId)}/autonomy-proposals/${enc(signalId)}`, {
          json: { decision },
        }),
      proposalRoutine: (orgId, messageId) =>
        request<AgentProposal>(`${org(orgId)}/agent-proposals/${enc(messageId)}/routine`, { json: {} }),
      update: (orgId, agentId, input) =>
        request<Agent & { aiBefore?: AgentSetup }>(`${org(orgId)}/agents/${enc(agentId)}`, {
          method: "PATCH",
          json: input,
        }),
      confirmSetup: (orgId, agentId, step) =>
        request<Agent>(`${org(orgId)}/agents/${enc(agentId)}/setup/${enc(step)}`, { json: {} }),
      closeSetup: (orgId, agentId) =>
        request<Agent>(`${org(orgId)}/agents/${enc(agentId)}/setup`, { method: "PATCH", json: { closed: true } }),
      mailLoss: async (orgId, agentId, audience) =>
        (
          await request<{ mailboxes: ForeignMailbox[] }>(`${org(orgId)}/agents/${enc(agentId)}/audience/mail-loss`, {
            json: { audience },
          })
        ).mailboxes,
      archive: (orgId, agentId, choices) =>
        choices
          ? request<ArchiveHandover>(`${org(orgId)}/agents/${enc(agentId)}/archive`, { json: choices })
          : request<void>(`${org(orgId)}/agents/${enc(agentId)}`, { method: "DELETE" }).then(() => null),
      archiveImpact: (orgId, agentId) => request<ArchiveImpact>(`${org(orgId)}/agents/${enc(agentId)}/archive-impact`),
      unarchive: (orgId, agentId) => request<void>(`${org(orgId)}/agents/${enc(agentId)}/unarchive`, { json: {} }),
      purge: (orgId, agentId) =>
        request<void>(`${org(orgId)}/agents/${enc(agentId)}`, { method: "DELETE", query: { purge: "true" } }),
      former: async (orgId) => (await request<{ agents: FormerAgent[] }>(`${org(orgId)}/former-agents`)).agents,
      models: () => request<{ models: Model[]; defaultModel: string }>("/api/app/models"),
      credentials: async (orgId) =>
        (await request<{ credentials: Credential[] }>(`${org(orgId)}/credentials`)).credentials,
      addCredential: (orgId, input) =>
        request<Credential & { checks?: EndpointCheck[] }>(`${org(orgId)}/credentials`, { json: input }),
      endpointModels: (orgId, input) =>
        request<{ baseURL: string; models: { id: string; label?: string; images?: boolean }[]; error?: string }>(
          `${org(orgId)}/credentials/endpoint-models`,
          { json: input },
        ),
      setEndpointModels: (orgId, id, models) =>
        request<{ models: EndpointModel[]; checks: EndpointCheck[] }>(`${org(orgId)}/credentials/${enc(id)}/models`, {
          method: "PUT",
          json: { models },
        }),
      rotateCredential: (orgId, id, input) =>
        request<Credential>(`${org(orgId)}/credentials/${enc(id)}/rotate`, { json: input }),
      removeCredential: (orgId, id, purge, release) =>
        request<void>(`${org(orgId)}/credentials/${enc(id)}`, {
          method: "DELETE",
          query: { purge: purge ? "true" : undefined, release: release ? "true" : undefined },
        }),
      makeDefaultCredential: (orgId, id) =>
        request<Credential>(`${org(orgId)}/credentials/${enc(id)}/make-default`, { json: {} }),
      removeCredentialCopies: (orgId, id) =>
        request<{ removed: number }>(`${org(orgId)}/credentials/${enc(id)}/remove-copies`, { json: {} }),
      checkCredential: (orgId, id) =>
        request<{ check: "ok" | "unchecked" }>(`${org(orgId)}/credentials/${enc(id)}/check`, { json: {} }),
      platformKeyAvailable: async (orgId) =>
        (await request<{ available: boolean }>(`${org(orgId)}/credentials/platform`)).available,
      aiStatus: (orgId) => request<AiStatus>(`${org(orgId)}/ai-status`),
      statuses: async (orgId) => (await request<{ agents: AgentStatus[] }>(`${org(orgId)}/agent-status`)).agents,
      usageQueue: (orgId, agentId) => request<UsageQueue>(`${org(orgId)}/agents/${enc(agentId)}/usage-queue`),
      cancelUsageQueue: (orgId, agentId) =>
        request<{ canceled: number; skipped: number }>(`${org(orgId)}/agents/${enc(agentId)}/usage-queue/cancel`, {
          method: "POST",
        }),
      retryUsageQueue: (orgId, agentId) =>
        request<{ resumed: number }>(`${org(orgId)}/agents/${enc(agentId)}/usage-queue/retry`, { method: "POST" }),
      importFromGithub: (orgId, url) =>
        request<{ files: { path: string; text: string }[]; skipped?: string[] }>(`${org(orgId)}/agent-imports/github`, {
          json: { url },
        }),
      detail: (orgId, agentId) => request<AgentDetail>(`${org(orgId)}/agents/${enc(agentId)}`),
      channels: async (orgId, agentId) =>
        (await request<{ channels: AgentChannel[] }>(`${org(orgId)}/agents/${enc(agentId)}/channels`)).channels,
      setChannels: async (orgId, agentId, channels) =>
        (
          await request<{ channels: AgentChannel[] }>(`${org(orgId)}/agents/${enc(agentId)}/channels`, {
            method: "PUT",
            json: { channels },
          })
        ).channels,
      brain: (orgId, agentId, scope) =>
        request<AgentBrain>(`${org(orgId)}/agents/${enc(agentId)}/brain${scope ? `?scope=${scope}` : ""}`),
      setBrain: (orgId, agentId, input) =>
        request<AgentBrain>(`${org(orgId)}/agents/${enc(agentId)}/brain`, { method: "PUT", json: input }),
      brainMachines: async (orgId) =>
        (await request<{ machines: BrainMachine[] }>(`${org(orgId)}/brain-machines`)).machines,
      // ponytail: past 200 agents each call is its own transaction, so a preview's later calls don't see a one-agent
      // sign-in an earlier one took (the real run does). One transaction over all of them if workspaces grow so big.
      applySetup: async (orgId, input) => {
        const results: AgentSetupResult[] = [];
        for (let i = 0; i < input.agentIds.length; i += SETUP_AGENTS_PER_CALL) {
          const agentIds = input.agentIds.slice(i, i + SETUP_AGENTS_PER_CALL);
          const page = await request<{ results: AgentSetupResult[] }>(`${org(orgId)}/agent-setup`, {
            json: { ...input, agentIds },
          });
          results.push(...page.results);
        }
        return results;
      },
      newAgentSetup: async (orgId) =>
        (await request<{ setup: NewAgentSetup | null }>(`${org(orgId)}/agent-setup`)).setup,
      runs: async (orgId, filter = {}) =>
        (await request<{ runs: Run[] }>(`${org(orgId)}/runs`, { query: filter })).runs,
      run: (orgId, runId) => request<{ run: Run; steps: RunStep[] }>(`${org(orgId)}/runs/${enc(runId)}`),
      cancelRun: (orgId, runId, reason, chain) =>
        request<void>(`${org(orgId)}/runs/${enc(runId)}/cancel`, {
          json: { ...(reason ? { reason } : {}), ...(chain ? { chain } : {}) },
        }),
      continueRun: (orgId, runId) =>
        request<{ runId: string }>(`${org(orgId)}/runs/${enc(runId)}/continue`, { json: {} }),
      setWorkThread: (orgId, runId, inThread) =>
        request<WorkThreadResult>(`${org(orgId)}/runs/${enc(runId)}/work-thread`, {
          json: { inThread },
        }),
      activeRuns: async (orgId, channelId) => {
        const askedAt = Date.now();
        const res = await nullOn(404, () =>
          request<{ runs: ActiveRun[]; consults?: OpenConsult[] }>(
            `${org(orgId)}/channels/${enc(channelId)}/active-runs`,
          ),
        );
        // What the agents working here haven't read yet ("lê na próxima pausa" after a reload).
        if (res) steerStore.reconcile(channelId, res.runs, askedAt);
        // Questions agents asked from here still out (the "asking…" line after a reload).
        if (res?.consults) consultSeeds.publish(channelId, res.consults, askedAt);
        return res ? res.runs : null;
      },
      consultations: async (orgId, channelId) =>
        (
          (await nullOn(404, () =>
            request<{ consultations: RunConsultation[] }>(`${org(orgId)}/channels/${enc(channelId)}/consultations`),
          )) ?? { consultations: [] }
        ).consultations,
      consultation: (orgId, channelId, consultationId, whole) =>
        nullOn(404, () =>
          request<ConsultationConversation>(
            `${org(orgId)}/channels/${enc(channelId)}/consultations/${enc(consultationId)}${whole ? "?whole=1" : ""}`,
          ),
        ),
      usage: async (orgId) => {
        const res = await nullOn(403, () => request<{ usage: AgentUsage[] }>(`${org(orgId)}/usage`));
        return res ? res.usage : null;
      },
    },
    imports: {
      apply: (orgId, input) => request<ImportPlan>(`${org(orgId)}/imports`, { json: input }),
      sources: async (orgId) => (await request<{ sources: ImportedSource[] }>(`${org(orgId)}/imports`)).sources,
      copyFile: (orgId, input) => {
        const form = new FormData();
        form.append("file", input.file, input.name);
        form.append("agentId", input.agentId);
        form.append("path", input.path);
        if (input.note) form.append("note", input.note);
        return files.upload<ImportedFile>(`${org(orgId)}/imports/files`, form);
      },
      exportZip: async (orgId) => {
        const path = `${org(orgId)}/export/zip`;
        return { ...(await request<{ name: string }>(`${path}?check=1`)), url: `${base}${path}` };
      },
      exportUrl: (orgId) => `${base}${org(orgId)}/export`,
    },
    firstAgents: {
      latest: async (orgId) => (await request<{ proposal: FirstAgents | null }>(`${org(orgId)}/first-agents`)).proposal,
      paste: async (orgId, input) =>
        (await request<{ proposal: FirstAgents }>(`${org(orgId)}/first-agents`, { json: input })).proposal,
      pick: (orgId, proposalId, index, replace) =>
        request<FirstAgentPicked>(`${org(orgId)}/first-agents/${enc(proposalId)}/pick`, {
          json: { index, ...(replace ? { replace } : {}) },
        }),
      start: (orgId, input) => request<FirstAgentPicked>(`${org(orgId)}/first-agents/start`, { json: input }),
      adopt: (orgId, input) => request<FirstAgentPicked>(`${org(orgId)}/first-agents/adopt`, { json: input }),
      rest: async (orgId) => (await request<{ rest: FirstAgentRest | null }>(`${org(orgId)}/first-agents/rest`)).rest,
      dropRest: async (orgId) => {
        await request<{ ok: true }>(`${org(orgId)}/first-agents/rest`, { method: "DELETE" });
      },
      delivery: async (orgId) =>
        (await request<{ delivery: FirstDeliveryRow | null }>(`${org(orgId)}/first-delivery`)).delivery,
      keepDelivery: async (orgId, agentId) =>
        (
          await request<{ delivery: FirstDeliveryRow }>(`${org(orgId)}/first-delivery`, {
            method: "PUT",
            json: { agentId },
          })
        ).delivery,
    },
    voice: {
      allowed: (orgId) => request<{ allowed: boolean; reason?: "plan" }>(`${org(orgId)}/voice/allowed`),
      send: (orgId, channelId, input) => {
        const form = new FormData();
        const name = input.blob.type.startsWith("audio/webm") ? "voice.webm" : "voice.m4a";
        form.set("file", input.blob, name);
        form.set("durationMs", String(Math.round(input.durationMs)));
        form.set("peaks", JSON.stringify(input.peaks));
        form.set("clientId", input.clientId);
        if (input.threadId) form.set("threadId", input.threadId);
        if (input.replyTo) form.set("replyTo", input.replyTo);
        if (input.language) form.set("language", input.language);
        if (input.text?.trim()) form.set("text", input.text);
        if (input.attachments?.length) form.set("attachments", JSON.stringify(input.attachments));
        if (input.liveRef) form.set("liveRef", JSON.stringify(input.liveRef));
        if (input.openThread) form.set("openThread", "true");
        return files.upload<{ clipId: string }>(`${org(orgId)}/channels/${enc(channelId)}/voice`, form);
      },
    },
    chat: {
      channels: async (orgId) => (await request<{ channels: Channel[] }>(`${org(orgId)}/channels`)).channels,
      createChannel: (orgId, input) => request<Channel>(`${org(orgId)}/channels`, { json: input }),
      place: (orgId, channelId, input) =>
        request<void>(`${org(orgId)}/channels/${enc(channelId)}/place`, { method: "PUT", json: input }),
      join: (orgId, channelId) => request<void>(`${org(orgId)}/channels/${enc(channelId)}/join`, { json: {} }),
      leave: (orgId, channelId) => request<void>(`${org(orgId)}/channels/${enc(channelId)}/leave`, { json: {} }),
      card: (orgId, channelId) => request<ChannelCard>(`${org(orgId)}/channels/${enc(channelId)}/card`),
      messageCard: (orgId, messageId) => request<MessageCard>(`${org(orgId)}/messages/${enc(messageId)}/card`),
      idRef: (orgId, id) => request<IdRef>(`${org(orgId)}/refs/${enc(id)}`),
      update: (orgId, channelId, input) =>
        request<Channel>(`${org(orgId)}/channels/${enc(channelId)}`, { method: "PATCH", json: input }),
      editMessage: (orgId, messageId, body) =>
        request<Message>(`${org(orgId)}/messages/${enc(messageId)}`, { method: "PATCH", json: { body } }),
      deleteMessage: (orgId, messageId) =>
        request<void>(`${org(orgId)}/messages/${enc(messageId)}`, { method: "DELETE" }),
      restoreMessage: (orgId, messageId) =>
        request<Message>(`${org(orgId)}/messages/${enc(messageId)}/restore`, { json: {} }),
      messageVersions: async (orgId, messageId) =>
        (await request<{ versions: MessageVersion[] }>(`${org(orgId)}/messages/${enc(messageId)}/versions`)).versions,
      reactions: async (orgId, messageId) =>
        (await request<{ reactions: ReactionCount[] }>(`${org(orgId)}/messages/${enc(messageId)}/reactions`)).reactions,
      react: async (orgId, messageId, reaction) =>
        (
          await request<{ reactions: ReactionCount[] }>(`${org(orgId)}/messages/${enc(messageId)}/reactions`, {
            json: { reaction },
          })
        ).reactions,
      unreact: async (orgId, messageId, reaction) =>
        (
          await request<{ reactions: ReactionCount[] }>(`${org(orgId)}/messages/${enc(messageId)}/reactions`, {
            method: "DELETE",
            query: { reaction },
          })
        ).reactions,
      correct: async (orgId, messageId, body) => {
        await request<unknown>(`${org(orgId)}/messages/${enc(messageId)}/correction`, { json: { body } });
      },
      summary: (orgId, channelId, threadId) =>
        request<{ text: string; agentId: string | null }>(`${org(orgId)}/channels/${enc(channelId)}/summary`, {
          json: { threadId },
        }),
      answerNow: (orgId, messageId) =>
        request<{ runs: { agentId: string; runId: string }[] }>(`${org(orgId)}/messages/${enc(messageId)}/answer-now`, {
          json: {},
        }),
      followUps: async (orgId, channelId) =>
        (
          (await nullOn(404, () =>
            request<{ followUps: PendingReturn[] }>(`${org(orgId)}/channels/${enc(channelId)}/follow-ups`),
          )) ?? { followUps: [] }
        ).followUps,
      cancelFollowUp: (orgId, messageId) =>
        request<void>(`${org(orgId)}/messages/${enc(messageId)}/cancel-follow-up`, { json: {} }),
      answerGitHub: (orgId, messageId) =>
        request<void>(`${org(orgId)}/messages/${enc(messageId)}/github-answer`, { json: {} }),
      archive: (orgId, channelId) => request<void>(`${org(orgId)}/channels/${enc(channelId)}`, { method: "DELETE" }),
      unarchive: (orgId, channelId) =>
        request<void>(`${org(orgId)}/channels/${enc(channelId)}/unarchive`, { json: {} }),
      duplicate: (orgId, channelId) =>
        request<{ channel: Channel; left: number }>(`${org(orgId)}/channels/${enc(channelId)}/duplicate`, { json: {} }),
      archived: async (orgId) =>
        (await request<{ channels: ArchivedChannel[] }>(`${org(orgId)}/archived-channels`)).channels,
      deleteChannel: (orgId, channelId, name) =>
        request<void>(`${org(orgId)}/channels/${enc(channelId)}/delete`, { json: { name } }),
      roster: async (orgId, channelId) =>
        (await request<{ members: RosterMember[] }>(`${org(orgId)}/channels/${enc(channelId)}/roster`)).members,
      members: async (orgId, channelId) =>
        (await request<{ members: ChannelMember[] }>(`${org(orgId)}/channels/${enc(channelId)}/members`)).members,
      addMember: (orgId, channelId, member) =>
        request<void>(`${org(orgId)}/channels/${enc(channelId)}/members`, { json: member }),
      removeMember: (orgId, channelId, member) =>
        request<void>(
          "agentId" in member
            ? `${org(orgId)}/channels/${enc(channelId)}/members/agents/${enc(member.agentId)}`
            : `${org(orgId)}/channels/${enc(channelId)}/members/people/${enc(member.userId)}`,
          { method: "DELETE" },
        ),
      setAutoReply: (orgId, channelId, agentId, autoReply) =>
        request<void>(`${org(orgId)}/channels/${enc(channelId)}/members/agents/${enc(agentId)}`, {
          method: "PATCH",
          json: { autoReply },
        }),
      permissions: async (orgId, channelId) =>
        (await request<{ overrides: ChannelOverride[] }>(`${org(orgId)}/channels/${enc(channelId)}/permissions`))
          .overrides,
      setPermission: async (orgId, channelId, override) =>
        (await request<ChannelOverride | undefined>(`${org(orgId)}/channels/${enc(channelId)}/permissions`, {
          method: "PUT",
          json: override,
        })) ?? null,
      messages: async (orgId, channelId, options = {}) => {
        const path = `${org(orgId)}/channels/${enc(channelId)}/messages`;
        const { threadId, before, after, around, limit, onCards } = options;
        const query = { threadId, before, after, around, limit, include: onCards ? "cards" : undefined };
        const asked = performance.now();
        const { messages, cards } = await request<{ messages: Message[]; cards?: MessageCards }>(path, { query });
        if (before && !threadId) sampleVital("historyPageMs", performance.now() - asked);
        steerStore.seed(channelId, messages);
        if (cards) onCards?.(cards);
        return messages;
      },
      post: async (orgId, channelId, input) => {
        const message = await request<Message>(`${org(orgId)}/channels/${enc(channelId)}/messages`, { json: input });
        steerStore.seed(channelId, [message]);
        return message;
      },
    },
    approvals: {
      list: async (orgId, filter = {}) =>
        (await request<{ approvals: Approval[] }>(`${org(orgId)}/approvals`, { query: filter })).approvals,
      get: (orgId, id) => request<Approval>(`${org(orgId)}/approvals/${enc(id)}`),
      approve: (orgId, id, reason, always, via, read) =>
        request<Approval>(`${org(orgId)}/approvals/${enc(id)}/approve`, {
          json: {
            ...(reason ? { reason } : {}),
            ...(always === "everyone" ? { everyone: true } : always ? { always: true } : {}),
            ...(via ? { via } : {}),
            ...(read ? { read: true } : {}),
            // A request's title names the files its email carries (`approvalTitle`).
            files: true,
          },
        }),
      refuse: (orgId, id, reason, via) =>
        request<Approval>(`${org(orgId)}/approvals/${enc(id)}/refuse`, {
          json: { ...(reason ? { reason } : {}), ...(via ? { via } : {}) },
        }),
      cancel: (orgId, id) => request<Approval>(`${org(orgId)}/approvals/${enc(id)}/cancel`, { json: {} }),
      runNow: (orgId, id) => request<Approval>(`${org(orgId)}/approvals/${enc(id)}/run-now`, { json: {} }),
      decideMany: (orgId, input) =>
        request<{ approvals: Approval[]; skipped: string[] }>(`${org(orgId)}/approvals/decide`, {
          json: { ...input, files: true },
        }),
      rules: async (orgId, agentId) =>
        (await request<{ rules: ApprovalRule[] }>(`${org(orgId)}/agents/${enc(agentId)}/approval-rules`)).rules,
      addRule: (orgId, agentId, input) =>
        request<void>(`${org(orgId)}/agents/${enc(agentId)}/approval-rules`, { json: input }),
      removeRule: (orgId, agentId, ruleId) =>
        request<void>(`${org(orgId)}/agents/${enc(agentId)}/approval-rules/${enc(ruleId)}`, { method: "DELETE" }),
      covers: (orgId) => request<ApprovalCovers>(`${org(orgId)}/me/approval-cover`),
      setCover: (orgId, input) =>
        request<ApprovalCovers>(`${org(orgId)}/me/approval-cover`, { method: "PUT", json: input }),
      endCover: (orgId, userId) => request<void>(`${org(orgId)}/approval-covers/${enc(userId)}`, { method: "DELETE" }),
      rightHand: (orgId) => request<RightHandApprovals>(`${org(orgId)}/me/right-hand-approvals`),
      setRightHand: (orgId, input) =>
        request<RightHandApprovals>(`${org(orgId)}/me/right-hand-approvals`, { method: "PUT", json: input }),
      undoRightHand: (orgId, decisionId) =>
        request<void>(`${org(orgId)}/right-hand-decisions/${enc(decisionId)}/undo`, { method: "POST", json: {} }),
    },
    connectors: {
      catalog: () => request<ConnectorCatalog>("/api/app/connectors/catalog"),
      toolLabels: async (orgId, locale, keys) =>
        (await request<{ labels: Record<string, string> }>(`${org(orgId)}/tool-labels`, { json: { locale, keys } }))
          .labels,
      list: async (orgId, options) =>
        (await request<{ connections: Connection[] }>(`${org(orgId)}/connectors${othersQuery(options)}`)).connections,
      connectWithKey: (orgId, input) => request<Connection>(`${org(orgId)}/connectors`, { json: input }),
      startOAuth: (orgId, connector, input) =>
        request<OAuthStart>(`${org(orgId)}/connectors/${enc(connector)}/oauth/start`, { json: input }),
      relayReady: (input) => request<void>("/api/app/connectors/oauth/relay-ready", { json: input }),
      relayOpen: (orgId, input) => request<void>(`${org(orgId)}/connectors/oauth/relay-open`, { json: input }),
      relayArm: (orgId, pendingId) =>
        request<void>(`${org(orgId)}/connectors/oauth/relay-arm`, { json: { pendingId } }),
      composioUsage: (orgId) => request<ComposioUsage>(`${org(orgId)}/usage/composio`),
      completeOAuth: (orgId, input) =>
        request<{ connectionId: string; connector: string; outcome?: ConnectOutcome; returnTo?: string }>(
          `${org(orgId)}/connectors/oauth/complete`,
          {
            json: input,
          },
        ),
      rename: (orgId, connectionId, label) =>
        request<Connection>(`${org(orgId)}/connectors/${enc(connectionId)}`, { method: "PATCH", json: { label } }),
      takeOffAgent: (orgId, connectionId, agentId) =>
        request<void>(`${org(orgId)}/connectors/${enc(connectionId)}/agents/${enc(agentId)}`, { method: "DELETE" }),
      moveToTeam: (orgId, connectionId) =>
        request<Connection>(`${org(orgId)}/connectors/${enc(connectionId)}`, {
          method: "PATCH",
          json: { personal: false },
        }),
      disconnect: (orgId, connectionId) =>
        request<void>(`${org(orgId)}/connectors/${enc(connectionId)}`, { method: "DELETE" }),
    },
    githubApp: {
      info: (orgId) => request<GitHubAppInfo>(`${org(orgId)}/github-app`),
      install: async (orgId, returnTo, initialAgentIds) =>
        (
          await request<{ installUrl: string }>(`${org(orgId)}/github-app/install`, {
            json: { returnTo, initialAgentIds },
          })
        ).installUrl,
      complete: (orgId, input) =>
        request<{ installation: GitHubAppInstallation; connectionId?: string | null }>(
          `${org(orgId)}/github-app/complete`,
          { json: input },
        ),
      remove: (orgId, id) =>
        request<{ uninstalled: boolean }>(`${org(orgId)}/github-app/installations/${enc(id)}`, { method: "DELETE" }),
      startManifest: async (returnTo, handover, owner) =>
        (
          await request<{ startUrl: string }>("/api/app/github-app/manifest", {
            json: { returnTo, handover, ...owner },
          })
        ).startUrl,
      startLink: async (returnTo, handover) =>
        (await request<{ startUrl: string }>("/api/app/github-app/link", { json: { returnTo, handover } })).startUrl,
      undoLink: (token) =>
        request<{ unlinked: boolean; login: string }>("/api/app/github-link-undo", { json: { token } }),
      removeSettings: () => request<GitHubAppSetup>("/api/app/github-app/settings", { method: "DELETE" }),
      addCallback: () => request<GitHubAppSetup>("/api/app/github-app/settings/callback", { method: "POST" }),
      repositories: (orgId) => request<GitHubRepositories>(`${org(orgId)}/github/repositories`),
      access: (orgId) => request<GitHubOrgAccess>(`${org(orgId)}/github/access`),
    },
    search: {
      query: async (orgId, input) =>
        (
          await request<{ hits: SearchHit[] }>(`${org(orgId)}/search`, {
            query: { q: input.q, kinds: input.kinds?.join(","), limit: input.limit, ...filterQuery(input.filters) },
          })
        ).hits,
    },
    memory: {
      listAll: async (orgId) => (await request<{ memories: Memory[] }>(`${org(orgId)}/memories`)).memories,
      listTeam: async (orgId) => (await request<{ memories: Memory[] }>(`${org(orgId)}/team-memories`)).memories,
      makeTeam: (orgId, id) => request<Memory>(`${org(orgId)}/memories/${enc(id)}/team`, { json: {} }),
      forgetRightHandLearned: (orgId) =>
        request<{ forgotten: number }>(`${org(orgId)}/right-hand/forget-learned`, { json: {} }),
      list: async (orgId, agentId, filter) =>
        (
          await request<{ memories: Memory[] }>(`${org(orgId)}/agents/${enc(agentId)}/memories`, {
            query: { about: filter?.about },
          })
        ).memories,
      edit: (orgId, id, to) => request<Memory>(`${org(orgId)}/memories/${enc(id)}`, { method: "PATCH", json: to }),
      setPinned: (orgId, id, pinned) =>
        request<Memory>(`${org(orgId)}/memories/${enc(id)}`, { method: "PATCH", json: { pinned } }),
      setArchived: (orgId, id, archived) =>
        request<Memory>(`${org(orgId)}/memories/${enc(id)}`, { method: "PATCH", json: { archived } }),
      confirm: (orgId, id) =>
        request<Memory>(`${org(orgId)}/memories/${enc(id)}`, { method: "PATCH", json: { confirmed: true } }),
      revert: async (orgId, id) => {
        await request<unknown>(`${org(orgId)}/memories/${enc(id)}/revert`, { json: {} });
      },
      notebook: (orgId, agentId) =>
        request<{ shared: NotebookPage | null; mine: NotebookPage }>(`${org(orgId)}/agents/${enc(agentId)}/notebook`),
      saveNotebook: (orgId, agentId, page, content) =>
        request<NotebookPage>(`${org(orgId)}/agents/${enc(agentId)}/notebook`, {
          method: "PUT",
          json: { page, content },
        }),
    },
    dms: {
      list: async (orgId) => (await request<{ dms: DirectMessage[] }>(`${org(orgId)}/dms`)).dms,
      open: (orgId, target) =>
        request<{ channelId: string; dm?: DirectMessage }>(`${org(orgId)}/dms`, { json: target }),
      markRead: (orgId, channelId) => request<void>(`${org(orgId)}/channels/${enc(channelId)}/read`, { json: {} }),
      reads: async (orgId, channelId) =>
        (await request<{ reads: DmRead[] }>(`${org(orgId)}/channels/${enc(channelId)}/reads`)).reads,
    },
    sandbox: {
      computer: (orgId, agentId) => request<AgentComputer>(`${org(orgId)}/agents/${enc(agentId)}/computer`),
      setTarget: (orgId, agentId, machineId) =>
        request<ComputerTarget>(`${org(orgId)}/agents/${enc(agentId)}/computer/target`, {
          method: "PUT",
          json: { machineId },
        }),
      setOwnMcp: (orgId, agentId, change) =>
        request<AgentOwnMcp>(`${org(orgId)}/agents/${enc(agentId)}/computer/own-mcp`, {
          method: "PUT",
          json: typeof change === "boolean" ? { on: change } : change,
        }),
    },
    devices: {
      pairBrowser: (orgId, input = {}) => request<BrowserPairing>(`${org(orgId)}/devices/browsers`, { json: input }),
      updateBrowser: (orgId, id, input) =>
        request<void>(`${org(orgId)}/devices/browsers/${enc(id)}`, { method: "PATCH", json: input }),
      removeBrowser: (orgId, id) => request<void>(`${org(orgId)}/devices/browsers/${enc(id)}`, { method: "DELETE" }),
      list: (orgId) => request<DevicesList>(`${org(orgId)}/devices`),
      updateComputer: (orgId, machineId, input) =>
        request<ComputerDevice>(`${org(orgId)}/devices/computers/${enc(machineId)}`, { method: "PATCH", json: input }),
      setHelp: (orgId, on) => request<{ on: boolean }>(`${org(orgId)}/devices/help`, { method: "PUT", json: { on } }),
      removeComputer: (orgId, machineId) =>
        request<void>(`${org(orgId)}/devices/computers/${enc(machineId)}`, { method: "DELETE" }),
      updatePhone: (orgId, phoneId, input) =>
        request<PhoneDevice>(`${org(orgId)}/devices/phones/${enc(phoneId)}`, { method: "PATCH", json: input }),
      forgetPhone: (orgId, phoneId) =>
        request<void>(`${org(orgId)}/devices/phones/${enc(phoneId)}`, { method: "DELETE" }),
      stopPhone: (orgId, phoneId) => request<void>(`${org(orgId)}/devices/phones/${enc(phoneId)}/stop`, { json: {} }),
      powerPhone: (orgId, phoneId, on) =>
        request<void>(`${org(orgId)}/devices/phones/${enc(phoneId)}/power`, { json: { on } }),
      createLink: (orgId, kind) => request<ConnectLink>(`${org(orgId)}/devices/connect-links`, { json: { kind } }),
      link: (orgId, linkId) => request<ConnectLinkState>(`${org(orgId)}/devices/connect-links/${enc(linkId)}`),
      approveRequest: (orgId, requestId, input) =>
        request<{ machineId: string }>(`${org(orgId)}/devices/requests/${enc(requestId)}/approve`, { json: input }),
      denyRequest: (orgId, requestId) =>
        request<void>(`${org(orgId)}/devices/requests/${enc(requestId)}/deny`, { json: {} }),
      decideAccess: (orgId, requestId, decision) =>
        request<void>(`${org(orgId)}/devices/access-requests/${enc(requestId)}/decide`, { json: { decision } }),
      deviceWait: (orgId, runId, action) =>
        request<void>(`${org(orgId)}/runs/${enc(runId)}/device-wait`, { json: { action } }),
      startWifiPairing: (orgId, machineId, input) =>
        request<WifiPairing>(`${org(orgId)}/devices/computers/${enc(machineId)}/wifi-pairings`, { json: input }),
      wifiPairing: (orgId, machineId, pairingId) =>
        request<WifiPairing>(`${org(orgId)}/devices/computers/${enc(machineId)}/wifi-pairings/${enc(pairingId)}`),
      cancelWifiPairing: (orgId, machineId, pairingId) =>
        request<void>(`${org(orgId)}/devices/computers/${enc(machineId)}/wifi-pairings/${enc(pairingId)}`, {
          method: "DELETE",
        }),
      lookForPhones: (orgId, machineId) =>
        request<void>(`${org(orgId)}/devices/computers/${enc(machineId)}/phone-looks`, { json: {} }),
      wifiIphones: (orgId, machineId) =>
        request<WifiIphones>(`${org(orgId)}/devices/computers/${enc(machineId)}/wifi-iphones`),
      pickIphoneOverWifi: (orgId, machineId, serial) =>
        request<WifiIphones>(`${org(orgId)}/devices/computers/${enc(machineId)}/wifi-iphones/${enc(serial)}`, {
          method: "PUT",
          json: {},
        }),
      startXcodeFix: (orgId, machineId, kind) =>
        request<XcodeFixView>(`${org(orgId)}/devices/computers/${enc(machineId)}/xcode-fix`, { json: { kind } }),
      xcodeFix: (orgId, machineId) =>
        request<XcodeFixView>(`${org(orgId)}/devices/computers/${enc(machineId)}/xcode-fix`),
      cancelXcodeFix: (orgId, machineId) =>
        request<XcodeFixView>(`${org(orgId)}/devices/computers/${enc(machineId)}/xcode-fix`, { method: "DELETE" }),
      openXcode: (orgId, machineId) =>
        request<{ opened: boolean }>(`${org(orgId)}/devices/computers/${enc(machineId)}/xcode-open`, { json: {} }),
      repairIphone: (orgId, phoneId) =>
        request<IphoneRepairView>(`${org(orgId)}/devices/phones/${enc(phoneId)}/repair`, { json: {} }),
    },
    machines: {
      list: async (orgId) => (await request<{ machines: Machine[] }>(`${org(orgId)}/machines`)).machines,
      rename: (orgId, machineId, name) =>
        request<{ id: string; name: string }>(`${org(orgId)}/machines/${enc(machineId)}`, {
          method: "PATCH",
          json: { name },
        }),
      remove: (orgId, machineId) => request<void>(`${org(orgId)}/machines/${enc(machineId)}`, { method: "DELETE" }),
      host: (orgId) => nullOn(404, () => request<HostComputer>(`${org(orgId)}/machines/host`)),
      hostOn: (orgId) => request<HostComputer>(`${org(orgId)}/machines/host`, { json: {} }),
      rightHandPlace: (orgId) => request<RightHandPlace>(`${org(orgId)}/me/right-hand-place`),
      setRightHandPlace: (orgId, machineId) =>
        request<RightHandPlace>(`${org(orgId)}/me/right-hand-place`, { method: "PUT", json: { machineId } }),
      computerSetup: (orgId) => request<ComputerSetup>(`${org(orgId)}/computer-setup`),
      device: (userCode) => request<DeviceRequest>(`/api/app/machines/device/${enc(userCode)}`),
      confirmDevice: (orgId, userCode, input) =>
        request<Machine>(`${org(orgId)}/machines/device/${enc(userCode)}/confirm`, { json: input }),
      denyDevice: (userCode) => request<void>(`/api/app/machines/device/${enc(userCode)}/deny`, { json: {} }),
      reduceAccess: async (orgId, machineId, input) => {
        const out = await request<MachineAccess | { access: MachineAccess }>(
          `${org(orgId)}/machines/${enc(machineId)}/access/reduce`,
          { json: input },
        );
        // The new access, bare or wrapped.
        return "access" in out ? out.access : out;
      },
      allowTool: async (orgId, machineId, tool) =>
        (
          await request<{ access: MachineAccess }>(`${org(orgId)}/machines/${enc(machineId)}/access/allow`, {
            json: { tool },
          })
        ).access,
      askTool: async (orgId, machineId, tool) => {
        await request<unknown>(`${org(orgId)}/machines/${enc(machineId)}/access/ask`, { json: { tool } });
      },
      refuseFolder: (orgId, machineId, requestId) =>
        request<{ status: string }>(
          `${org(orgId)}/machines/${enc(machineId)}/access/requests/${enc(requestId)}/refuse`,
          { json: {} },
        ),
      askFolder: async (orgId, machineId, input) => {
        await request<unknown>(`${org(orgId)}/machines/${enc(machineId)}/access/pick`, { json: input });
      },
      checkClis: async (orgId, machineId) => {
        await request<unknown>(`${org(orgId)}/machines/${enc(machineId)}/clis/check`, { json: {} });
      },
      fetchCli: (orgId, machineId, cli) =>
        request<{ fetch: CliFetch | null }>(`${org(orgId)}/machines/${enc(machineId)}/clis/${enc(cli)}/fetch`, {
          json: {},
        }),
      cliInstall: (orgId, machineId, tool, action) => {
        const path = `${org(orgId)}/machines/${enc(machineId)}/cli-install`;
        if (action === "start") return request<{ install: CliInstall | null }>(path, { json: { tool } });
        return request<{ install: CliInstall | null }>(`${path}?tool=${enc(tool)}`, {
          ...(action === "cancel" ? { method: "DELETE" } : {}),
        });
      },
      askCliInstall: async (orgId, machineId, tool) => {
        await request<unknown>(`${org(orgId)}/machines/${enc(machineId)}/cli-install/ask`, { json: { tool } });
      },
      setPause: async (orgId, machineId, input) =>
        (
          await request<{ paused: MachinePause | null }>(
            `${org(orgId)}/machines/${enc(machineId)}/${input === "resume" ? "resume" : "pause"}`,
            { json: input === "resume" ? {} : input },
          )
        ).paused,
      // A self-hosted server has no builds of its own (no `DESKTOP_RELEASES_TOKEN`): agentes.chat's, then.
      desktopLatest: async (target, arch) =>
        (await nullOn(404, () => request<DesktopRelease>("/api/desktop/latest", { query: { target, arch } }))) ??
        (await nullOn(404, () => cloud<DesktopRelease>("/api/desktop/latest", { query: { target, arch } }))),
      outages: (orgId) => request<MachineOutages>(`${org(orgId)}/machines/outages`),
      queue: (orgId, machineId) => request<ComputerQueue>(`${org(orgId)}/machines/${enc(machineId)}/queue`),
      moveAgents: (orgId, machineId, input) =>
        request<MoveAgentsResult>(`${org(orgId)}/machines/${enc(machineId)}/move-agents`, { json: input }),
      beginAccountLogin: (orgId, machineId, kind, options = {}) =>
        request<AccountLoginStart>(`${org(orgId)}/machines/${enc(machineId)}/account-logins`, {
          json: {
            kind,
            ...(options.accountId ? { accountId: options.accountId } : {}),
            ...(options.email ? { email: options.email } : {}),
            ...(options.provider ? { provider: options.provider } : {}),
          },
        }),
      sendAccountCode: (orgId, machineId, loginId, box) =>
        request<void>(`${org(orgId)}/machines/${enc(machineId)}/account-logins/${enc(loginId)}/code`, {
          json: { box },
        }),
      accountLogin: (orgId, machineId, loginId) =>
        request<AccountLoginStatus>(`${org(orgId)}/machines/${enc(machineId)}/account-logins/${enc(loginId)}`),
      cancelAccountLogin: (orgId, machineId, loginId) =>
        request<void>(`${org(orgId)}/machines/${enc(machineId)}/account-logins/${enc(loginId)}`, {
          method: "DELETE",
        }),
      refreshAccountUsage: (orgId) => request<void>(`${org(orgId)}/ai-accounts/refresh`, { json: {} }),
      aiAccounts: (orgId) => request<AiAccounts>(`${org(orgId)}/ai-accounts`),
      takeBackPlan: (orgId, accountId, agentId) =>
        request<{ agentIds: string[] }>(`${org(orgId)}/ai-accounts/${enc(accountId)}/take-back`, {
          json: agentId ? { agentId } : {},
        }),
      releaseAccountAgents: (orgId, accountId, agentIds, preview) =>
        request<{ results: AccountReleaseResult[] }>(`${org(orgId)}/ai-accounts/${enc(accountId)}/release`, {
          json: { agentIds: [...agentIds], ...(preview ? { preview: true } : {}) },
        }),
      setAccountServes: (orgId, accountId, serves) =>
        request<{ serves: PlanServes; agentIds: string[] }>(`${org(orgId)}/ai-accounts/${enc(accountId)}/serves`, {
          method: "PUT",
          json: { serves },
        }),
      setPlanCredits: (orgId, target, on) =>
        request<{ on: boolean }>(
          "accountId" in target
            ? `${org(orgId)}/ai-accounts/${enc(target.accountId)}/credits`
            : `${org(orgId)}/machines/${enc(target.machineId)}/own-credits`,
          { method: "PUT", json: { on } },
        ),
      accountOrder: (orgId) =>
        request<{ groups: AccountOrderGroup[]; keyFallback?: boolean; canConfigure?: boolean }>(
          `${org(orgId)}/ai-accounts/order`,
        ),
      setAccountPermissions: (orgId, accountId, input) =>
        request<{ permissions: AccountPermissions; agentIds: string[] }>(
          `${org(orgId)}/ai-accounts/${enc(accountId)}/permissions`,
          { method: "PUT", json: input },
        ),
      setKeyFallback: (orgId, on) =>
        request<{ on: boolean }>(`${org(orgId)}/ai-accounts/key-fallback`, { method: "PUT", json: { on } }),
      moveAccountInOrder: (orgId, accountId, index) =>
        request<AccountOrderGroup>(`${org(orgId)}/ai-accounts/${enc(accountId)}/order`, {
          method: "PUT",
          json: { index },
        }),
      renameAccount: (orgId, machineId, accountId, label) =>
        request<MachineAccount>(`${org(orgId)}/machines/${enc(machineId)}/accounts/${enc(accountId)}`, {
          method: "PATCH",
          json: { label },
        }),
      retryAccount: (orgId, machineId, accountId) =>
        request<MachineAccount>(`${org(orgId)}/machines/${enc(machineId)}/accounts/${enc(accountId)}/retry`, {
          json: {},
        }),
      removeAccount: (orgId, machineId, accountId) =>
        request<void>(`${org(orgId)}/machines/${enc(machineId)}/accounts/${enc(accountId)}`, { method: "DELETE" }),
      keepSignedInAccount: (orgId, machineId, accountId, email) =>
        request<MachineAccount>(`${org(orgId)}/machines/${enc(machineId)}/accounts/${enc(accountId)}/use-signed-in`, {
          json: { email },
        }),
    },
    apps: {
      consent: (requestId) => request<AppConsent>(`/api/app/authorize/${enc(requestId)}`),
      decide: (requestId, input) =>
        request<{ redirectTo: string }>(`/api/app/authorize/${enc(requestId)}`, { json: input }),
      list: (orgId, all = false) => request<AppsList>(`${org(orgId)}/apps`, { query: all ? { all: "1" } : {} }),
      disconnect: (orgId, grantId) => request<void>(`${org(orgId)}/apps/${enc(grantId)}`, { method: "DELETE" }),
      createToken: (orgId, input) => request<CreatedPersonalToken>(`${org(orgId)}/tokens`, { json: input }),
      revokeToken: (orgId, grantId) => request<void>(`${org(orgId)}/tokens/${enc(grantId)}`, { method: "DELETE" }),
    },
    integrationApps: {
      list: async (orgId) => (await request<{ apps: IntegrationApp[] }>(`${org(orgId)}/integration-apps`)).apps,
      create: (orgId, input) => request<IntegrationAppSecrets>(`${org(orgId)}/integration-apps`, { json: input }),
      update: (orgId, appId, input) =>
        request<IntegrationAppSecrets>(`${org(orgId)}/integration-apps/${enc(appId)}`, {
          method: "PATCH",
          json: input,
        }),
      newToken: (orgId, appId) =>
        request<IntegrationAppSecrets>(`${org(orgId)}/integration-apps/${enc(appId)}/token`, { json: {} }),
      revokeToken: async (orgId, appId) =>
        (
          await request<{ app: IntegrationApp }>(`${org(orgId)}/integration-apps/${enc(appId)}/token`, {
            method: "DELETE",
          })
        ).app,
      newWebhookSecret: (orgId, appId) =>
        request<IntegrationAppSecrets>(`${org(orgId)}/integration-apps/${enc(appId)}/webhook-secret`, { json: {} }),
      remove: (orgId, appId) => request<void>(`${org(orgId)}/integration-apps/${enc(appId)}`, { method: "DELETE" }),
    },
    skills: {
      list: async (orgId) => (await request<{ skills: Skill[] }>(`${org(orgId)}/skills`)).skills,
      get: (orgId, id) => request<SkillDetail>(`${org(orgId)}/skills/${enc(id)}`),
      create: (orgId, input) => request<SkillDetail>(`${org(orgId)}/skills`, { json: input }),
      import: (orgId, input, upload) =>
        request<SkillDetail | SkillPick>(`${org(orgId)}/skills/import`, {
          json: input,
          signal: upload?.signal,
          onUploadProgress: upload?.onProgress,
        }),
      importPicked: async (orgId, url, paths, forAgentId, personal) =>
        (
          await request<{ skills: SkillDetail[] }>(`${org(orgId)}/skills/import`, {
            json: { url, paths, ...(forAgentId ? { forAgentId } : {}), ...(personal ? { personal } : {}) },
          })
        ).skills,
      importPickedFile: async (orgId, fileId, paths, forAgentId, personal) =>
        (
          await request<{ skills: SkillDetail[] }>(`${org(orgId)}/skills/import`, {
            json: { fileId, paths, ...(forAgentId ? { forAgentId } : {}), ...(personal ? { personal } : {}) },
          })
        ).skills,
      importPickedZip: async (orgId, zipBase64, paths, personal, upload) =>
        (
          await request<{ skills: SkillDetail[] }>(`${org(orgId)}/skills/import`, {
            json: { zipBase64, paths, ...(personal ? { personal } : {}) },
            signal: upload?.signal,
            onUploadProgress: upload?.onProgress,
          })
        ).skills,
      update: (orgId, id, patch) =>
        request<SkillDetail>(`${org(orgId)}/skills/${enc(id)}`, { method: "PATCH", json: patch }),
      reimport: (orgId, id) => request<SkillDetail>(`${org(orgId)}/skills/${enc(id)}/reimport`, { json: {} }),
      remove: (orgId, id) => request<void>(`${org(orgId)}/skills/${enc(id)}`, { method: "DELETE" }),
      forAgent: async (orgId, agentId) =>
        (await request<{ skills: AgentSkill[] }>(`${org(orgId)}/agents/${enc(agentId)}/skills`)).skills,
      setForAgent: async (orgId, agentId, skills) =>
        (
          await request<{ skills: AgentSkill[] }>(`${org(orgId)}/agents/${enc(agentId)}/skills`, {
            method: "PUT",
            json: { skills },
          })
        ).skills,
      learned: async (orgId, agentId) =>
        (await request<{ skills: LearnedSkill[] }>(`${org(orgId)}/agents/${enc(agentId)}/learned-skills`)).skills,
      revert: (orgId, id) => request<SkillDetail>(`${org(orgId)}/skills/${enc(id)}/revert`, { json: {} }),
      restore: (orgId, id) => request<SkillDetail>(`${org(orgId)}/skills/${enc(id)}/restore`, { json: {} }),
      updateFromSource: (orgId, id) =>
        request<SkillSourceUpdate>(`${org(orgId)}/skills/${enc(id)}/update`, { json: {} }),
      approveUpdate: (orgId, id) =>
        request<SkillSourceUpdate>(`${org(orgId)}/skills/${enc(id)}/update/approve`, { json: {} }),
      dismissUpdate: (orgId, id) =>
        request<SkillDetail>(`${org(orgId)}/skills/${enc(id)}/update/dismiss`, { json: {} }),
      reopenUpdate: (orgId, id) => request<SkillDetail>(`${org(orgId)}/skills/${enc(id)}/update/reopen`, { json: {} }),
      undoUpdate: (orgId, id) => request<SkillDetail>(`${org(orgId)}/skills/${enc(id)}/update/undo`, { json: {} }),
      settings: (orgId) => request<SkillSettings>(`${org(orgId)}/skill-settings`),
      saveSettings: (orgId, input) =>
        request<SkillSettings>(`${org(orgId)}/skill-settings`, { method: "PUT", json: input }),
      draft: (orgId, input) => request<SkillDraft>(`${org(orgId)}/skills/draft`, { json: input }),
      saveDraft: (orgId, input) => request<SkillDetail>(`${org(orgId)}/skills/drafted`, { json: input }),
      propose: (orgId, id, words) =>
        request<SkillProposal>(`${org(orgId)}/skills/${enc(id)}/proposal`, { json: { words } }),
      saveText: (orgId, id, input) =>
        request<SkillDetail>(`${org(orgId)}/skills/${enc(id)}/text`, { method: "PUT", json: input }),
      suggestions: async (orgId, agentId) =>
        (await request<{ suggestions: SkillSuggestion[] }>(`${org(orgId)}/agents/${enc(agentId)}/skill-suggestions`))
          .suggestions,
      learns: async (orgId, agentId) =>
        (await request<{ learnsSkills?: boolean }>(`${org(orgId)}/agents/${enc(agentId)}/skills`)).learnsSkills ?? true,
      setLearns: (orgId, agentId, on) =>
        request<void>(`${org(orgId)}/agents/${enc(agentId)}/learns-skills`, { method: "PUT", json: { on } }),
      zipUrl: (orgId, id) => `${base}${org(orgId)}/skills/${enc(id)}/download`,
    },
    access: {
      get: (orgId, agentId, options) =>
        request<AgentAccess>(`${org(orgId)}/agents/${enc(agentId)}/access${othersQuery(options)}`),
      set: (orgId, agentId, input, options) =>
        request<AgentAccess>(`${org(orgId)}/agents/${enc(agentId)}/access${othersQuery(options)}`, {
          method: "PUT",
          json: input,
        }),
    },
    invites: {
      createLink: (orgId, choices) => request<InviteLinkMade>(`${org(orgId)}/invite-links`, { json: choices ?? {} }),
      editLink: (orgId, linkId, choices) =>
        request<InviteLinkChanged>(`${org(orgId)}/invite-links/${enc(linkId)}`, { method: "PATCH", json: choices }),
      links: async (orgId) => (await request<{ links: InviteLink[] }>(`${org(orgId)}/invite-links`)).links,
      turnOff: (orgId, linkId) => request<void>(`${org(orgId)}/invite-links/${enc(linkId)}`, { method: "DELETE" }),
      sendCode: (token, input, humanCheck) =>
        request<CodeSent>(`/api/app/invitations/${enc(token)}/code`, {
          json: input,
          headers: humanCheckHeaders(humanCheck),
        }),
      checkCode: (token, input) =>
        request<{ verified: true }>(`/api/app/invitations/${enc(token)}/code/check`, { json: input }),
      ask: (token, input) => request<AskToJoinResult>(`/api/app/invitations/${enc(token)}/requests`, { json: input }),
      requestNew: (token) => request<void>(`/api/app/invitations/${enc(token)}/request-new`, { json: {} }),
      claim: (token, key) =>
        nullOn(404, () => request<JoinClaim>(`/api/app/invitations/${enc(token)}/requests/claim`, { json: { key } })),
    },
    joinRequests: {
      list: async (orgId) => (await request<{ requests: JoinRequest[] }>(`${org(orgId)}/join-requests`)).requests,
      approve: (orgId, id, roleIds, start) =>
        request<JoinApproval>(`${org(orgId)}/join-requests/${enc(id)}/approve`, {
          json: { roleIds: roleIds ?? [], ...start },
        }),
      deny: (orgId, id, reason) =>
        request<void>(`${org(orgId)}/join-requests/${enc(id)}/deny`, { json: reason ? { reason } : {} }),
      suggest: (orgId, input) => request<{ id: string }>(`${org(orgId)}/join-requests/suggest`, { json: input }),
      mine: async (orgId) =>
        (await request<{ suggestions: MySuggestion[] }>(`${org(orgId)}/join-requests/mine`)).suggestions,
      cancel: (orgId, id) => request<void>(`${org(orgId)}/join-requests/${enc(id)}`, { method: "DELETE" }),
    },
    storage: {
      get: (orgId) => request<StorageConfig>(`${org(orgId)}/storage`),
      test: (orgId, input) => request<StorageTestResult>(`${org(orgId)}/storage/test`, { json: input }),
      save: (orgId, input) => request<StorageConfig>(`${org(orgId)}/storage`, { method: "PUT", json: input }),
      migrate: (orgId) => request<StorageMigration>(`${org(orgId)}/storage/migrate`, { json: {} }),
      migration: (orgId) => request<StorageMigration | null>(`${org(orgId)}/storage/migration`),
    },
    artifacts: {
      list: async (orgId, filters = {}) =>
        (await request<ArtifactPage>(`${org(orgId)}/artifacts`, { query: artifactQuery(filters) })).artifacts,
      page: (orgId, filters = {}, cursor) =>
        request<ArtifactPage>(`${org(orgId)}/artifacts`, { query: { ...artifactQuery(filters), cursor } }),
      get: (orgId, id, version) =>
        request<ArtifactDetail>(`${org(orgId)}/artifacts/${enc(id)}`, { query: { version } }),
      conversation: (orgId, id) =>
        request<FileConversationRef>(`${org(orgId)}/artifacts/${enc(id)}/conversation`, { method: "POST" }),
      keep: (orgId, id) => request<Artifact>(`${org(orgId)}/artifacts/${enc(id)}/keep`, { method: "POST" }),
      reply: (orgId, id, text, clientId) =>
        request<{ id: string }>(`${org(orgId)}/artifacts/${enc(id)}/reply`, {
          json: { text, clientId },
        }),
      setWave: (orgId, id, version, wave) =>
        request<FileWave>(`${org(orgId)}/artifacts/${enc(id)}/wave`, { method: "PUT", query: { version }, json: wave }),
      blockState: (orgId, id, version) =>
        request<BlockState>(`${org(orgId)}/blocks/${enc(id)}/state`, { query: { version } }),
      setBlockState: (orgId, id, version, values) =>
        request<BlockState>(`${org(orgId)}/blocks/${enc(id)}/state`, { method: "PUT", json: { version, values } }),
      drawBlock: (orgId, id, version, name, options) =>
        request<BlockState>(`${org(orgId)}/blocks/${enc(id)}/draw`, { json: { version, name, options } }),
      poll: (orgId, id) => request<Poll>(`${org(orgId)}/polls/${enc(id)}`),
      vote: (orgId, id, options) =>
        request<Poll>(`${org(orgId)}/polls/${enc(id)}/vote`, { method: "PUT", json: { options } }),
      choices: (orgId, id) => request<Choices>(`${org(orgId)}/choices/${enc(id)}`),
      answerChoices: (orgId, id, picks, clientId, others) =>
        request<{ choices: Choices; messageId: string }>(`${org(orgId)}/choices/${enc(id)}/answer`, {
          json: { picks, clientId, ...(others ? { others } : {}) },
        }),
      versions: async (orgId, id) =>
        (await request<{ versions: ArtifactVersion[] }>(`${org(orgId)}/artifacts/${enc(id)}/versions`)).versions,
      download: (orgId, id, version) =>
        request<{ url: string; expiresAt: string }>(`${org(orgId)}/artifacts/${enc(id)}/download`, {
          query: { version },
        }),
      fileUrl: (orgId, id, options = {}) => {
        const params = new URLSearchParams();
        if (options.version) params.set("version", String(options.version));
        if (options.format) params.set("format", options.format);
        const qs = params.toString();
        return `${base}${org(orgId)}/artifacts/${enc(id)}/file${qs ? `?${qs}` : ""}`;
      },
      thumbUrl: (orgId, id, { version, width }) =>
        `${base}${org(orgId)}/artifacts/${enc(id)}/thumb?version=${version}&w=${width}`,
      upload: async (orgId, file, options = {}, upload) => {
        const sent = goesInParts(file) ? await inParts(org(orgId), file, options, upload) : null;
        if (sent) return sent;
        const form = new FormData();
        form.append("file", file, file.name);
        if (options.title) form.append("title", options.title);
        if (options.channelId) form.append("channelId", options.channelId);
        if (options.threadId) form.append("threadId", options.threadId);
        if (options.folderId) form.append("folderId", options.folderId);
        return files.upload<ArtifactDetail>(`${org(orgId)}/artifacts/files`, form, formOptions(file, upload));
      },
      uploadVersion: async (orgId, id, file, options = {}, upload) => {
        const target = { artifactId: id, ...options };
        const sent = goesInParts(file) ? await inParts(org(orgId), file, target, upload) : null;
        if (sent) return sent;
        const form = new FormData();
        form.append("file", file, file.name);
        if (options.note) form.append("note", options.note);
        return files.upload<ArtifactDetail>(
          `${org(orgId)}/artifacts/${enc(id)}/files`,
          form,
          formOptions(file, upload),
        );
      },
      fileBlob: (orgId, id, version) =>
        files.blob(`${org(orgId)}/artifacts/${enc(id)}/file${version ? `?version=${version}` : ""}`),
      create: (orgId, input) => request<ArtifactDetail>(`${org(orgId)}/artifacts`, { json: input }),
      update: (orgId, id, input) =>
        request<ArtifactDetail>(`${org(orgId)}/artifacts/${enc(id)}/versions`, { json: input }),
      setAccess: (orgId, id, access) =>
        request<Artifact>(`${org(orgId)}/artifacts/${enc(id)}/access`, { method: "PUT", json: access }),
      remove: (orgId, id) => request<void>(`${org(orgId)}/artifacts/${enc(id)}`, { method: "DELETE" }),
      rename: (orgId, id, title) =>
        request<Artifact>(`${org(orgId)}/artifacts/${enc(id)}`, { method: "PATCH", json: { title } }),
      move: (orgId, ids, folderId) =>
        request<{ moved: number }>(`${org(orgId)}/artifacts/move`, { json: { ids, folderId } }),
      inspectLink: (orgId, target) =>
        request<DriveLinkInspection>(`${org(orgId)}/drive/public-link`, { query: target }),
      publishLink: (orgId, input) => request<DriveLink>(`${org(orgId)}/drive/public-link`, { json: input }),
      changeLink: (orgId, id, minutes) =>
        request<DriveLink>(`${org(orgId)}/drive/public-link/${enc(id)}`, { method: "PATCH", json: { minutes } }),
      revokeLink: (orgId, id) =>
        request<{ revoked: boolean }>(`${org(orgId)}/drive/public-link/${enc(id)}`, { method: "DELETE" }),
      folders: async (orgId) => (await request<{ folders: DriveFolder[] }>(`${org(orgId)}/drive-folders`)).folders,
      createFolder: (orgId, input) => request<DriveFolder>(`${org(orgId)}/drive-folders`, { json: input }),
      updateFolder: (orgId, id, patch) =>
        request<DriveFolder>(`${org(orgId)}/drive-folders/${enc(id)}`, { method: "PATCH", json: patch }),
      deleteFolder: (orgId, id) =>
        request<{ trashed: number; kept: number }>(`${org(orgId)}/drive-folders/${enc(id)}`, { method: "DELETE" }),
      zip: async (orgId, { files = [], folders = [] }) => {
        // Past this the address is longer than servers take: refused here in the server's own words.
        if (files.length + folders.length > DRIVE_ZIP_IDS) {
          throw new ApiError(400, "drive.zip_too_big", "Too much for one download");
        }
        const query = new URLSearchParams({ files: files.join(","), folders: folders.join(",") });
        const path = `${org(orgId)}/drive-zip?${query}`;
        const zip = await request<{ name: string; files: number; bytes: number }>(`${path}&check=1`);
        return { ...zip, url: `${base}${path}` };
      },
      trash: async (orgId) => {
        // The server answers `{ files }`.
        const res = await request<{ files?: TrashedArtifact[]; artifacts?: TrashedArtifact[] } | TrashedArtifact[]>(
          `${org(orgId)}/artifacts-trash`,
        );
        return Array.isArray(res) ? res : (res.files ?? res.artifacts ?? []);
      },
      restore: (orgId, id) =>
        request<ArtifactDetail | undefined>(`${org(orgId)}/artifacts/${enc(id)}/restore`, { json: {} }),
      purge: (orgId, id) => request<void>(`${org(orgId)}/artifacts-trash/${enc(id)}`, { method: "DELETE" }),
    },
    issues: {
      list: async (orgId, filters = {}) =>
        (
          await request<{ issues: Issue[] }>(`${org(orgId)}/issues`, {
            query: { q: filters.q, projectId: filters.projectId, idle: filters.idle ? "true" : undefined },
          })
        ).issues,
      idleCount: async (orgId, projectId) =>
        (await request<{ count: number }>(`${org(orgId)}/issues/idle`, { query: { projectId } })).count,
      get: (orgId, number) => request<Issue>(`${org(orgId)}/issues/by-number/${number}`),
      create: (orgId, input) => request<Issue>(`${org(orgId)}/issues`, { json: input }),
      update: (orgId, id, patch) => request<Issue>(`${org(orgId)}/issues/${enc(id)}`, { method: "PATCH", json: patch }),
      delete: (orgId, id) => request<void>(`${org(orgId)}/issues/${enc(id)}`, { method: "DELETE" }),
      share: (orgId, id) => request<Issue>(`${org(orgId)}/issues/${enc(id)}/share`, { method: "POST" }),
      setAudience: (orgId, id, audience) =>
        request<Issue>(`${org(orgId)}/issues/${enc(id)}/audience`, { method: "PUT", json: audience }),
      setCriterion: (orgId, id, criterionId, done) =>
        request<Issue>(`${org(orgId)}/issues/${enc(id)}/criteria/${enc(criterionId)}`, {
          method: "PUT",
          json: { done },
        }),
      activity: async (orgId, id) =>
        (await request<{ activity: IssueActivity[] }>(`${org(orgId)}/issues/${enc(id)}/activity`)).activity,
      comment: (orgId, id, text, attachmentIds) =>
        request<IssueActivity>(`${org(orgId)}/issues/${enc(id)}/comments`, {
          json: { text, ...(attachmentIds?.length ? { attachmentIds } : {}) },
        }),
      askAgent: (orgId, id, agentId) =>
        request<Issue>(`${org(orgId)}/issues/${enc(id)}/ask-agent`, { json: { agentId } }),
      conversation: (orgId, id) =>
        request<IssueConversationRef>(`${org(orgId)}/issues/${enc(id)}/conversation`, { method: "POST" }),
      columns: async (orgId) => (await request<{ columns: IssueColumn[] }>(`${org(orgId)}/issue-columns`)).columns,
      addColumn: async (orgId, input) =>
        (await request<{ columns: IssueColumn[] }>(`${org(orgId)}/issue-columns`, { json: input })).columns,
      updateColumn: async (orgId, columnId, patch) =>
        (
          await request<{ columns: IssueColumn[] }>(`${org(orgId)}/issue-columns/${enc(columnId)}`, {
            method: "PATCH",
            json: patch,
          })
        ).columns,
      deleteColumn: async (orgId, columnId, moveTo) =>
        (
          await request<{ columns: IssueColumn[] }>(`${org(orgId)}/issue-columns/${enc(columnId)}`, {
            method: "DELETE",
            query: { moveTo },
          })
        ).columns,
      projects: (orgId) => request<IssueProjects>(`${org(orgId)}/issue-projects`),
      createProject: (orgId, input) => request<IssueProject>(`${org(orgId)}/issue-projects`, { json: input }),
      updateProject: (orgId, projectId, patch) =>
        request<IssueProjectRef>(`${org(orgId)}/issue-projects/${enc(projectId)}`, { method: "PATCH", json: patch }),
      deleteProject: (orgId, projectId) =>
        request<void>(`${org(orgId)}/issue-projects/${enc(projectId)}`, { method: "DELETE" }),
    },
    threads: {
      list: (orgId, filters = {}) => request<ThreadPage>(`${org(orgId)}/threads`, { query: threadQuery(filters) }),
      inChannel: (orgId, channelId, filters = {}) =>
        request<ThreadPage>(`${org(orgId)}/channels/${enc(channelId)}/threads`, { query: threadQuery(filters) }),
      get: (orgId, threadId) => request<ThreadInfo>(`${org(orgId)}/threads/${enc(threadId)}`),
      create: (orgId, input) => request<ThreadInfo>(`${org(orgId)}/threads`, { json: input }),
      update: (orgId, threadId, patch) =>
        request<ThreadInfo>(`${org(orgId)}/threads/${enc(threadId)}`, { method: "PATCH", json: patch }),
      remove: (orgId, threadId) => request<void>(`${org(orgId)}/threads/${enc(threadId)}`, { method: "DELETE" }),
      act: (orgId, threadId, action) =>
        request<ThreadInfo>(`${org(orgId)}/threads/${enc(threadId)}/${action}`, { json: {} }),
    },
    dashboards: createDashboardsApi(request),
    live: createLiveApi(request, { upload: files.upload, base }),
    calls: createCallsApi(request, { base }),
    code: createCodeApi(request),
    missions: ((): HttpApi["missions"] => {
      const one = (orgId: string, missionId: string) => `${org(orgId)}/missions/${enc(missionId)}`;
      return {
        list: (orgId, query = {}) =>
          request<MissionList>(`${org(orgId)}/missions`, {
            query: {
              status: query.status,
              channelId: query.channelId,
              agentId: query.agentId,
              q: query.q || undefined,
              limit: query.limit === undefined ? undefined : String(query.limit),
            },
          }),
        eligibleAgents: async (orgId) =>
          (await request<{ agents: MissionEligibleAgent[] }>(`${org(orgId)}/missions/eligible-agents`)).agents,
        taskOutput: (orgId, taskId, tail) =>
          request<TaskOutput>(`${org(orgId)}/tasks/${enc(taskId)}/output`, {
            query: { tail: tail === undefined ? undefined : String(tail) },
          }),
        joinRequests: async (orgId, missionId) =>
          (await request<{ requests: MissionJoinRequest[] }>(`${one(orgId, missionId)}/join-requests`)).requests,
        requestJoin: (orgId, missionId) =>
          request<MissionJoinRequest>(`${one(orgId, missionId)}/join-requests`, { json: {} }),
        decideJoin: (orgId, missionId, userId, outcome, role) =>
          request<MissionJoinRequest>(`${one(orgId, missionId)}/join-requests/${enc(userId)}/${outcome}`, {
            json: outcome === "accept" ? { role: role ?? "comment" } : {},
          }),
        create: (orgId, input) => request<Mission>(`${org(orgId)}/missions`, { json: input }),
        get: (orgId, missionId) => request<Mission>(one(orgId, missionId)),
        ofThread: (orgId, threadId) => request<Mission>(`${org(orgId)}/threads/${enc(threadId)}/mission`),
        threadTasks: async (orgId, threadId) =>
          (await request<{ tasks: MachineTask[] }>(`${org(orgId)}/threads/${enc(threadId)}/tasks`)).tasks,
        control: (orgId, missionId, action) =>
          request<Mission & { canceledTasks?: number }>(`${one(orgId, missionId)}/${action}`, { json: {} }),
        close: (orgId, missionId, input) => request<Mission>(`${one(orgId, missionId)}/close`, { json: input }),
        retryWorktree: (orgId, missionId) => request<Mission>(`${one(orgId, missionId)}/worktree/retry`, { json: {} }),
        message: (orgId, missionId, text) =>
          request<{ delivered: boolean; taskId?: string }>(`${one(orgId, missionId)}/messages`, { json: { text } }),
        participants: (orgId, missionId) => request<MissionParticipants>(`${one(orgId, missionId)}/participants`),
        setParticipant: (orgId, missionId, userId, role, existing) =>
          existing
            ? request<MissionParticipants>(`${one(orgId, missionId)}/participants/${enc(userId)}`, {
                method: "PATCH",
                json: { role },
              })
            : request<MissionParticipants>(`${one(orgId, missionId)}/participants`, { json: { userId, role } }),
        removeParticipant: (orgId, missionId, userId) =>
          request<void>(`${one(orgId, missionId)}/participants/${enc(userId)}`, { method: "DELETE" }),
        transfer: (orgId, missionId, input) =>
          request<Mission & { code?: string }>(`${one(orgId, missionId)}/transfer`, { json: input }),
        setMachine: (orgId, missionId, machineId, repoDir) =>
          request<Mission>(`${one(orgId, missionId)}/machine`, {
            method: "PUT",
            json: { machineId, ...(repoDir ? { repoDir } : {}) },
          }),
        setExecutor: (orgId, missionId, executor) =>
          request<Mission>(`${one(orgId, missionId)}/executor`, { method: "PUT", json: { executor } }),
        setCommandApproval: (orgId, missionId, commandApproval) =>
          request<{ commandApproval: CommandApproval }>(`${one(orgId, missionId)}/command-approval`, {
            method: "PUT",
            json: { commandApproval },
          }),
        settings: (orgId, missionId) => request<MissionSettings>(`${one(orgId, missionId)}/settings`),
        brain: (orgId, missionId) => request<MissionBrain>(`${one(orgId, missionId)}/brain`),
        setBrain: (orgId, missionId, input) =>
          request<MissionBrain>(`${one(orgId, missionId)}/brain`, { method: "PUT", json: input }),
        removeCommandRule: (orgId, missionId, ruleId) =>
          request<{ rules: MissionCommandRule[] }>(`${one(orgId, missionId)}/command-rules/${enc(ruleId)}`, {
            method: "DELETE",
          }),
        setResumeTasks: (orgId, missionId, resumeTasks) =>
          request<Mission>(one(orgId, missionId), { method: "PATCH", json: { resumeTasks } }),
        setAgentDefault: (orgId, agentId, commandApproval) =>
          request<{ commandApproval: CommandApproval }>(
            `${org(orgId)}/agents/${enc(agentId)}/mission-command-approval`,
            { method: "PUT", json: { commandApproval } },
          ),
        decisions: async (orgId, missionId) =>
          (await request<{ decisions: MissionDecision[] }>(`${one(orgId, missionId)}/decisions`)).decisions,
        commands: (orgId, missionId) =>
          request<{ commands: MissionCommand[]; rules: string[] }>(`${one(orgId, missionId)}/commands`),
        decideCommand: (orgId, missionId, commandId, decision) =>
          request<MissionCommand>(`${one(orgId, missionId)}/commands/${enc(commandId)}/decide`, {
            json: { decision },
          }),
        retryCommand: (orgId, missionId, input) =>
          request<{ rules: string[]; delivered: boolean }>(`${one(orgId, missionId)}/commands/retry`, {
            json: input,
          }),
        deliveries: (orgId, missionId) => request<MissionDelivery[]>(`${one(orgId, missionId)}/deliveries`),
        checkDelivery: (orgId, missionId, deliveryId, itemId, checked) =>
          request<MissionDelivery>(`${one(orgId, missionId)}/deliveries/${enc(deliveryId)}/checks/${enc(itemId)}`, {
            method: "PUT",
            json: { checked },
          }),
        acceptDelivery: (orgId, missionId, deliveryId, input) =>
          request<Mission>(`${one(orgId, missionId)}/deliveries/${enc(deliveryId)}/accept`, { json: input }),
        requestDeliveryChanges: (orgId, missionId, deliveryId, note) =>
          request<Mission>(`${one(orgId, missionId)}/deliveries/${enc(deliveryId)}/changes`, { json: { note } }),
        choose: (orgId, missionId, decisionId, option) =>
          request<MissionDecision>(`${one(orgId, missionId)}/decisions/${enc(decisionId)}/choose`, {
            json: { option },
          }),
        opinion: (orgId, missionId, decisionId, option) =>
          request<MissionDecision>(`${one(orgId, missionId)}/decisions/${enc(decisionId)}/opinion`, {
            json: { option },
          }),
        approveProvisional: async (orgId, missionId) =>
          (
            await request<{ decisions: MissionDecision[] }>(`${one(orgId, missionId)}/decisions/approve-provisional`, {
              json: {},
            })
          ).decisions,
        reviews: async (orgId, missionId) =>
          (await request<{ reviews: MissionReview[] }>(`${one(orgId, missionId)}/reviews`)).reviews,
        review: (orgId, missionId, reviewId, outcome, note) =>
          request<MissionReview>(`${one(orgId, missionId)}/reviews/${enc(reviewId)}/${outcome}`, {
            json: note ? { note } : {},
          }),
        suggestion: (orgId, missionId, messageId, outcome) =>
          request<{ messageId: string; status: "accepted" | "declined" }>(
            `${one(orgId, missionId)}/suggestions/${enc(messageId)}/${outcome}`,
            { json: {} },
          ),
        files: (orgId, missionId) => request<MissionFiles>(`${one(orgId, missionId)}/files`),
        summary: (orgId, missionId) => request<MissionSummary>(`${one(orgId, missionId)}/summary`),
        plan: (orgId, missionId) => request<MissionPlan>(`${one(orgId, missionId)}/plan`),
      };
    })(),
    routines: {
      list: async (orgId) => (await request<{ routines: Routine[] }>(`${org(orgId)}/routines`)).routines,
      create: (orgId, input) => request<Routine>(`${org(orgId)}/routines`, { json: input }),
      setActive: (orgId, id, active) =>
        request<Routine>(`${org(orgId)}/routines/${enc(id)}`, { method: "PATCH", json: { active } }),
      runNow: (orgId, id) => request<Routine>(`${org(orgId)}/routines/${enc(id)}/run`, { json: {} }),
      stop: (orgId, id) => request<Routine>(`${org(orgId)}/routines/${enc(id)}/stop`, { json: {} }),
      takeOver: (orgId, id) => request<Routine>(`${org(orgId)}/routines/${enc(id)}/take-over`, { json: {} }),
      continueUsage: (orgId, id) => request<Routine>(`${org(orgId)}/routines/${enc(id)}/continue`, { json: {} }),
      runs: async (orgId, id) => (await request<{ runs: RoutineRun[] }>(`${org(orgId)}/routines/${enc(id)}/runs`)).runs,
      script: async (orgId, id) =>
        (await request<{ script: RoutineScriptDetail | null }>(`${org(orgId)}/routines/${enc(id)}/script`)).script,
      model: (orgId, id) => request<RoutineModelView>(`${org(orgId)}/routines/${enc(id)}/model`),
      undoScript: (orgId, id) => request<Routine>(`${org(orgId)}/routines/${enc(id)}/script`, { method: "DELETE" }),
      runCalls: async (orgId, id, runId) =>
        (await request<{ calls: RoutineRunCall[] }>(`${org(orgId)}/routines/${enc(id)}/runs/${enc(runId)}/calls`))
          .calls,
      parseRule: (orgId, phrase, timezone) =>
        request<RuleInfo>(`${org(orgId)}/routines/parse-rule`, { json: { phrase, ...(timezone ? { timezone } : {}) } }),
      describeRule: (orgId, rule) => request<RuleInfo>(`${org(orgId)}/routines/describe-rule`, { json: { rule } }),
      update: (orgId, id, patch) =>
        request<Routine>(`${org(orgId)}/routines/${enc(id)}`, { method: "PATCH", json: patch }),
      remove: (orgId, id) => request<void>(`${org(orgId)}/routines/${enc(id)}`, { method: "DELETE" }),
      duplicate: (orgId, id, name) =>
        request<Routine>(`${org(orgId)}/routines/${enc(id)}/duplicate`, { json: name ? { name } : {} }),
      hook: (orgId, id) => request<RoutineHook>(`${org(orgId)}/routines/${enc(id)}/hook`),
      newHookAddress: (orgId, id) =>
        request<RoutineHook>(`${org(orgId)}/routines/${enc(id)}/hook/address`, { json: {} }),
      newHookSecret: (orgId, id, pasted) =>
        request<{ secret: string; hook: RoutineHook }>(`${org(orgId)}/routines/${enc(id)}/hook/secret`, {
          json: pasted === undefined ? {} : { secret: pasted },
        }),
      removeHookSecret: (orgId, id) =>
        request<RoutineHook>(`${org(orgId)}/routines/${enc(id)}/hook/secret`, { method: "DELETE" }),
      testHook: (orgId, id) =>
        request<{ runId: string | null; hook: RoutineHook }>(`${org(orgId)}/routines/${enc(id)}/hook/test`, {
          json: {},
        }),
      webhookSetup: (orgId, provider) => request<WebhookSetup>(`${org(orgId)}/webhooks/${enc(provider)}`),
      ensureWebhook: (orgId, provider) =>
        request<WebhookSetup>(`${org(orgId)}/webhooks/${enc(provider)}`, { method: "PUT", json: {} }),
      setWebhookSecret: (orgId, provider, secret) =>
        request<WebhookSetup>(`${org(orgId)}/webhooks/${enc(provider)}/secret`, { method: "PUT", json: { secret } }),
      addWebhookToRepo: (orgId, repo) =>
        request<WebhookSetup>(`${org(orgId)}/webhooks/github/repository`, { json: { repo } }),
    },
    wiki: {
      tree: async (orgId) => (await request<{ pages: WikiPageSummary[] }>(`${org(orgId)}/wiki/pages`)).pages,
      get: (orgId, slug) => request<WikiPage>(`${org(orgId)}/wiki/pages/${enc(slug)}`),
      search: async (orgId, q) =>
        (await request<{ pages: WikiPageSummary[] }>(`${org(orgId)}/wiki/search`, { query: { q } })).pages,
      create: (orgId, input) => request<WikiPage>(`${org(orgId)}/wiki/pages`, { json: input }),
      update: (orgId, slug, input) =>
        request<WikiPage>(`${org(orgId)}/wiki/pages/${enc(slug)}`, { method: "PUT", json: input }),
      rename: (orgId, slug, title) =>
        request<WikiPage>(`${org(orgId)}/wiki/pages/${enc(slug)}/rename`, { json: { title } }),
      history: async (orgId, slug) =>
        (await request<{ versions: WikiVersion[] }>(`${org(orgId)}/wiki/pages/${enc(slug)}/history`)).versions,
      version: (orgId, slug, version) =>
        request<{ version: number; body: string }>(`${org(orgId)}/wiki/pages/${enc(slug)}/versions/${version}`),
      graph: (orgId) => request<WikiGraph>(`${org(orgId)}/wiki/graph`),
      move: (orgId, slug, folder) =>
        request<WikiPage>(`${org(orgId)}/wiki/pages/${enc(slug)}/move`, { json: { folder } }),
      lock: (orgId, slug, locked) =>
        request<WikiPage>(`${org(orgId)}/wiki/pages/${enc(slug)}/lock`, { json: { locked } }),
      pin: (orgId, slug, pinned) =>
        request<WikiPage>(`${org(orgId)}/wiki/pages/${enc(slug)}/pin`, { json: { pinned } }),
      audience: (orgId, slug, access) =>
        request<WikiPage>(`${org(orgId)}/wiki/pages/${enc(slug)}/audience`, { method: "PUT", json: access }),
      folderAudience: (orgId, folder) => request(`${org(orgId)}/wiki/folder-audience?folder=${enc(folder)}`),
      setFolderAudience: (orgId, folder, access) =>
        request(`${org(orgId)}/wiki/folder-audience`, { method: "PUT", json: { folder, ...access } }),
      remove: async (orgId, slug) => {
        await request<void>(`${org(orgId)}/wiki/pages/${enc(slug)}`, { method: "DELETE" });
      },
      removeMany: (orgId, target) => request(`${org(orgId)}/wiki/bulk/delete`, { json: target }),
      trash: async (orgId) =>
        (await request<{ pages: WikiPageSummary[] }>(`${org(orgId)}/wiki/pages`, { query: { deleted: "true" } })).pages,
      restoreMany: (orgId, ids) => request(`${org(orgId)}/wiki/trash/restore`, { json: { ids } }),
      purge: (orgId, ids) => request(`${org(orgId)}/wiki/trash/purge`, { json: ids ? { ids } : {} }),
      setAgents: (orgId, ids, agentIds) =>
        request(`${org(orgId)}/wiki/bulk/agents`, { method: "PUT", json: { ids, agentIds } }),
      context: (orgId, slug, on) =>
        request<WikiPage>(`${org(orgId)}/wiki/pages/${enc(slug)}/context`, { json: { on } }),
      reads: (orgId) => request<WikiTopRead[]>(`${org(orgId)}/wiki/reads`),
      import: (orgId, input) => request<WikiImportResult>(`${org(orgId)}/wiki/import`, { json: input }),
      githubNotes: (orgId, url) => files.blob(`${org(orgId)}/wiki/import/github?url=${enc(url)}`),
      gitSync: async (orgId) => (await request<{ sync: WikiGitSync | null }>(`${org(orgId)}/wiki/git-sync`)).sync,
      configureGitSync: async (orgId, input: WikiGitSyncInput) =>
        (await request<{ sync: WikiGitSync }>(`${org(orgId)}/wiki/git-sync`, { method: "PUT", json: input })).sync,
      runGitSync: (orgId) => request<WikiGitSyncResult>(`${org(orgId)}/wiki/git-sync/run`, { json: {} }),
      setGitSyncEnabled: async (orgId, enabled) =>
        (
          await request<{ sync: WikiGitSync | null }>(`${org(orgId)}/wiki/git-sync`, {
            method: "PATCH",
            json: { enabled },
          })
        ).sync,
      removeGitSync: async (orgId) => {
        await request<void>(`${org(orgId)}/wiki/git-sync`, { method: "DELETE" });
      },
      gitConflict: (orgId, conflictId) =>
        request<WikiGitConflictDetail>(`${org(orgId)}/wiki/git-sync/conflicts/${enc(conflictId)}`),
      resolveGitConflict: async (orgId, conflictId, resolution) =>
        (
          await request<{ sync: WikiGitSync | null }>(`${org(orgId)}/wiki/git-sync/conflicts/${enc(conflictId)}`, {
            json: resolution,
          })
        ).sync,
      append: (orgId, slug, input) =>
        request<WikiPage>(`${org(orgId)}/wiki/pages/${enc(slug)}/append`, { json: input }),
    },
    notifications: {
      list: (orgId, query = {}) =>
        request<NotificationPage>(`${org(orgId)}/notifications`, {
          query: { filter: query.filter, cursor: query.cursor, limit: query.limit },
        }),
      count: (orgId) => request<NotificationCount>(`${org(orgId)}/notifications/count`),
      waiting: (orgId, channelId) => request<WaitingList>(`${org(orgId)}/waiting`, { query: { channelId } }),
      read: (orgId, id, read) =>
        request<AppNotification>(`${org(orgId)}/notifications/${enc(id)}/read`, { json: { read } }),
      done: (orgId, id, done) =>
        request<AppNotification>(`${org(orgId)}/notifications/${enc(id)}/done`, { json: { done } }),
      snooze: (orgId, id, until) =>
        request<AppNotification>(`${org(orgId)}/notifications/${enc(id)}/snooze`, { json: { until } }),
      readAll: (orgId, filter) =>
        request<{ ids: string[] }>(`${org(orgId)}/notifications/read-all`, { json: filter ? { filter } : {} }),
      doneAll: (orgId, filter) =>
        request<{ ids: string[] }>(`${org(orgId)}/notifications/done-all`, { json: filter ? { filter } : {} }),
      prefs: (orgId) => noticePrefs(orgId),
      setPref: (orgId, category, on) => noticePrefs(orgId, { method: "PUT", json: { category, on } }),
      askAdmins: (orgId, ask) => request<{ sent: number }>(`${org(orgId)}/admin-asks`, { json: ask }),
      talkAsks: (orgId, channelId) => request<{ asks: TalkAsk[] }>(`${org(orgId)}/channels/${channelId}/talk-asks`),
      askToTalk: (orgId, input) => request<TalkAsk>(`${org(orgId)}/talk-asks`, { json: input }),
      decideTalkAsk: (orgId, askId, decision) =>
        request<TalkAsk>(`${org(orgId)}/talk-asks/${askId}/decide`, { json: { decision } }),
    },
    calendar: {
      range: (orgId, from, to) => request<CalendarRange>(`${org(orgId)}/calendar`, { query: { from, to } }),
      external: (orgId, from, to) =>
        request<ExternalCalendar>(`${org(orgId)}/calendar/external`, { query: { from, to } }),
      create: (orgId, input) => request<CalendarEvent>(`${org(orgId)}/calendar/events`, { json: input }),
      confirmProposal: (orgId, id) =>
        request<CalendarEvent>(`${org(orgId)}/calendar/proposals/${enc(id)}/confirm`, { json: {} }),
      dismissProposal: (orgId, id) =>
        request<void>(`${org(orgId)}/calendar/proposals/${enc(id)}/dismiss`, { json: {} }),
      respond: (orgId, id, status) =>
        request<CalendarEvent>(`${org(orgId)}/calendar/events/${enc(id)}/rsvp`, { json: { status } }),
      update: (orgId, id, patch, series) =>
        request<CalendarEvent>(`${org(orgId)}/calendar/events/${enc(id)}`, {
          method: "PATCH",
          json: { ...patch, ...(series ?? {}) },
        }),
      remove: (orgId, id, series) =>
        request<void>(`${org(orgId)}/calendar/events/${enc(id)}`, {
          method: "DELETE",
          ...(series ? { query: series } : {}),
        }),
    },
    customConnectors: {
      readBrainPage: (orgId, input) => request<BrainPageRead>(`${org(orgId)}/brain-pages/read`, { json: input }),
      list: async (orgId, options) =>
        (await request<{ servers: CustomServer[] }>(`${org(orgId)}/connectors/custom${othersQuery(options)}`)).servers,
      connect: (orgId, input) => request<CustomConnectStart>(`${org(orgId)}/connectors/custom`, { json: input }),
      refresh: (orgId, serverId) =>
        request<CustomServer>(`${org(orgId)}/connectors/custom/${enc(serverId)}/refresh`, { json: {} }),
      saveTools: (orgId, serverId, input) =>
        request<CustomServer>(`${org(orgId)}/connectors/custom/${enc(serverId)}/tools`, {
          method: "PUT",
          json: input,
        }),
      disconnect: (orgId, serverId) =>
        request<void>(`${org(orgId)}/connectors/custom/${enc(serverId)}`, { method: "DELETE" }),
      ownClient: (orgId, serverUrl) =>
        request<OwnOAuthClient>(`${org(orgId)}/connector-oauth-clients?serverUrl=${enc(serverUrl)}`),
      setOwnClient: (orgId, input) =>
        request<OwnOAuthClient>(`${org(orgId)}/connector-oauth-clients`, { method: "PUT", json: input }),
      removeOwnClient: (orgId, issuer) =>
        request<void>(`${org(orgId)}/connector-oauth-clients?issuer=${enc(issuer)}`, { method: "DELETE" }),
    },
    questions: {
      answer: (orgId, questionId, input) =>
        request<AgentQuestion>(`${org(orgId)}/questions/${enc(questionId)}/answer`, { json: input }),
      dismiss: (orgId, questionId) =>
        request<AgentQuestion>(`${org(orgId)}/questions/${enc(questionId)}/dismiss`, { json: {} }),
      shareLocation: (orgId, questionId, input) =>
        request<AgentQuestion>(`${org(orgId)}/questions/${enc(questionId)}/location`, { json: input }),
    },
    secrets: {
      get: (orgId, requestId) => request<SecretRequest>(`${org(orgId)}/secret-requests/${enc(requestId)}`),
      deliver: (orgId, requestId, box, username) =>
        request<SecretRequest>(`${org(orgId)}/secret-requests/${enc(requestId)}/deliver`, {
          json: { box, ...(username ? { username } : {}) },
        }),
      saved: async (orgId, requestId) =>
        (await request<{ items: SecretRequestSaved[] }>(`${org(orgId)}/secret-requests/${enc(requestId)}/saved`)).items,
      share: (orgId, requestId, itemId) =>
        request<SecretRequest>(`${org(orgId)}/secret-requests/${enc(requestId)}/share`, { json: { itemId } }),
      decline: (orgId, requestId) =>
        request<SecretRequest>(`${org(orgId)}/secret-requests/${enc(requestId)}/decline`, { json: {} }),
      list: async (orgId, agentId) =>
        (await request<{ secrets: AgentSecret[] }>(`${org(orgId)}/agents/${enc(agentId)}/secrets`)).secrets,
      remove: (orgId, agentId, name, machineId) =>
        request<void>(
          `${org(orgId)}/agents/${enc(agentId)}/secrets/${enc(name)}${machineId ? `?machineId=${enc(machineId)}` : ""}`,
          { method: "DELETE" },
        ),
      saveToVault: (orgId, requestId, input) =>
        request<VaultItem>(`${org(orgId)}/secret-requests/${enc(requestId)}/vault`, { json: input }),
      answerItem: (orgId, requestId, index, input) =>
        request<SecretRequest>(`${org(orgId)}/secret-requests/${enc(requestId)}/items/${index}`, { json: input }),
    },
    proposals: {
      list: async (orgId, filter) =>
        (
          await request<{ proposals: Proposal[] }>(
            `${org(orgId)}/proposals${filter?.ids ? `?ids=${enc(filter.ids.join(","))}` : ""}`,
          )
        ).proposals,
      accept: (orgId, id, text) =>
        request<Proposal>(`${org(orgId)}/proposals/${enc(id)}/accept`, { json: text === undefined ? {} : { text } }),
      refuse: (orgId, id) => request<Proposal>(`${org(orgId)}/proposals/${enc(id)}/refuse`, { json: {} }),
      ask: (orgId, id) => request<Proposal>(`${org(orgId)}/proposals/${enc(id)}/ask`, { json: {} }),
      undo: (orgId, id) => request<Proposal>(`${org(orgId)}/proposals/${enc(id)}/undo`, { json: {} }),
    },
    repositories: {
      get: async (orgId, agentId) =>
        (await request<{ repositories: string[] }>(`${org(orgId)}/agents/${enc(agentId)}/repositories`)).repositories,
      set: async (orgId, agentId, repositories) =>
        (
          await request<{ repositories: string[] }>(`${org(orgId)}/agents/${enc(agentId)}/repositories`, {
            method: "PUT",
            json: { repositories },
          })
        ).repositories,
      merge: async (orgId, agentId) =>
        (await request<{ repositories: string[] }>(`${org(orgId)}/agents/${enc(agentId)}/merge-repositories`))
          .repositories,
      setMerge: async (orgId, agentId, repositories) =>
        (
          await request<{ repositories: string[] }>(`${org(orgId)}/agents/${enc(agentId)}/merge-repositories`, {
            method: "PUT",
            json: { repositories },
          })
        ).repositories,
    },
    scopes: {
      get: async (orgId, agentId) =>
        (await request<{ scopes: ScopeGrant[] }>(`${org(orgId)}/agents/${enc(agentId)}/scopes`)).scopes,
      set: async (orgId, agentId, grants) =>
        (
          await request<{ scopes: ScopeGrant[] }>(`${org(orgId)}/agents/${enc(agentId)}/scopes`, {
            method: "PUT",
            json: { scopes: grants },
          })
        ).scopes,
    },
  };
}
