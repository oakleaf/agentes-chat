import type { TrackerSend } from "@agenteschat/analytics";
import type { AppLocale } from "@agenteschat/i18n/locale";
import type { PlanModel } from "@agenteschat/providers/plans";
import type { PackageCard, PackageChoices, PackageDetails } from "@agenteschat/tokens/agent-package";
import type { DriveLinkMinutes } from "@agenteschat/tokens/files";
import type { CallsApi } from "../calls/api";
import type { CodeApi } from "../code/api";
import type { DashboardsApi } from "../dashboards/api";
import type { ChatPrefs } from "../lib/chat-look";
import type { OnboardingStepId } from "../lib/onboarding";
import type { LegacyPrefsPatch, LodiPrefs, LodiPrefsPatch } from "../lib/right-hand-prefs";
import type { Seat } from "../lib/seat";
import type { ServerRelease } from "../lib/server-release";
import type {
  SurfaceView,
  ViewApproval,
  ViewBoard,
  ViewConnect,
  ViewConnectAi,
  ViewConnectReturn,
  ViewHaveUse,
  ViewKey,
  ViewPlan,
  ViewScreen,
  ViewSecret,
  ViewSecretValue,
  ViewSignIn,
  ViewSignInStatus,
  ViewTask,
} from "../lib/surface-view";
import type { TeamWeekAct } from "../lib/team-week";
import type { UnreadThreads } from "../lib/unread";
import type { Wallpaper } from "../lib/wallpaper";
import type { AudienceChoice } from "../lib/who-sees";
import type { WikiAccess } from "../lib/wiki";
import type { WorkAreaAnswer } from "../lib/work-area";
import type { LiveApi } from "../live/api";
import type { LiveRefInput } from "../live/types";
import type { PluginCatalog, PluginInstall, PluginInstallInput } from "../plugins/types";
import type {
  SecretRequestSaved,
  SecretToVaultInput,
  VaultAccess,
  VaultConnectInput,
  VaultConnection,
  VaultConnectionPatch,
  VaultImportInput,
  VaultImportResult,
  VaultItem,
  VaultItemDetail,
  VaultItemInput,
  VaultItemPatch,
  VaultKeysImportInput,
  VaultKeysImportResult,
  VaultOverview,
  VaultScope,
} from "../vault/types";
import type { UploadOptions } from "./http";
import type {
  AccessInput,
  AccountDeletionPlan,
  AccountLoginStart,
  AccountLoginStatus,
  AccountOrderGroup,
  AccountPermissions,
  AccountReleaseResult,
  ActiveRun,
  AdminAsk,
  Agent,
  AgentAccess,
  AgentAction,
  AgentAudience,
  AgentBrain,
  AgentBrainInput,
  AgentBrowserSettings,
  AgentChannel,
  AgentComputer,
  AgentCopy,
  AgentDatabase,
  AgentDatabaseInput,
  AgentDetail,
  AgentEmailConversation,
  AgentEmailFilter,
  AgentEmailInput,
  AgentEmailPage,
  AgentEmailSettings,
  AgentForYou,
  AgentGroup,
  AgentGroupPatch,
  AgentHolds,
  AgentInput,
  AgentLineChange,
  AgentMailbox,
  AgentMailboxInput,
  AgentOwnMcp,
  AgentOwnMcpChange,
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
  ApiRule,
  AppConsent,
  AppConsentDecision,
  AppNotification,
  Approval,
  ApprovalCoverInput,
  ApprovalCovers,
  ApprovalRule,
  ApprovalsLevel,
  AppsList,
  ArchiveChoices,
  ArchivedChannel,
  ArchiveHandover,
  ArchiveImpact,
  Artifact,
  ArtifactAccess,
  ArtifactContent,
  ArtifactDetail,
  ArtifactFilters,
  ArtifactPage,
  ArtifactVersion,
  AskToJoinResult,
  AuditPage,
  AuditQuery,
  AuthConfig,
  BatchInviteResult,
  BillingFrom,
  BlockState,
  BrainKind,
  BrainMachine,
  BrainScope,
  BrowserHandoff,
  BrowserPairing,
  BrowserPairingInput,
  BrowserProfile,
  CalendarEvent,
  CalendarEventInput,
  CalendarEventPatch,
  CalendarRange,
  CaptchaCancellation,
  CaptchaPolicy,
  CaptchaPolicyPatch,
  CaptchaSettings,
  Channel,
  ChannelCard,
  ChannelInput,
  ChannelMember,
  ChannelOverride,
  Choices,
  ClientVitalsReport,
  CliFetch,
  CliInstall,
  CodeSent,
  CommandApproval,
  ComposioUsage,
  ComputerDevice,
  ComputerDeviceInput,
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
  DatabaseActionName,
  DatabaseConnection,
  DatabaseConnectionInput,
  DatabaseTable,
  DeletionProofInput,
  DesktopPictureView,
  DesktopRelease,
  DesktopStatus,
  DeviceAccount,
  DeviceAudience,
  DeviceRequest,
  DevicesList,
  DirectMessage,
  DmRead,
  DmTarget,
  DriveFolder,
  DriveLink,
  DriveLinkInspection,
  DriveLinkTarget,
  EmailChange,
  EmailDomain,
  EndpointCheck,
  EndpointModel,
  EndpointStyle,
  ExternalCalendar,
  FeedbackFile,
  FeedbackInput,
  FeedbackOffer,
  FileConversationRef,
  FileWave,
  FirstAgentAdoptInput,
  FirstAgentPicked,
  FirstAgentRest,
  FirstAgentStartInput,
  FirstAgents,
  FirstAgentsInput,
  FirstDeliveryRow,
  ForeignMailbox,
  FormerAgent,
  GifKey,
  GifPage,
  GifQuery,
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
  ImportFileInput,
  ImportInput,
  ImportPlan,
  InstallableCli,
  Instance,
  IntegrationApp,
  IntegrationAppInput,
  IntegrationAppSecrets,
  Invitation,
  InvitationPreview,
  InvitationState,
  InvitationWithStatus,
  InviteBatch,
  InviteLink,
  InviteLinkChanged,
  InviteLinkChoices,
  InviteLinkMade,
  IphoneRepairView,
  Issue,
  IssueActivity,
  IssueColumn,
  IssueConversationRef,
  IssueInput,
  IssuePatch,
  IssueProject,
  IssueProjectRef,
  IssueProjects,
  IssueStatus,
  IssuesView,
  JevKey,
  JevKeyInput,
  JoinApproval,
  JoinClaim,
  JoinRequest,
  LearnedSkill,
  LinkPreview,
  LiveActivityInput,
  LocalSpeech,
  Machine,
  MachineAccess,
  MachineAccessReduce,
  MachineAccount,
  MachineAccountKind,
  MachineOutages,
  MachinePause,
  MachineTask,
  MachineTool,
  MailAccount,
  MailAccountUpdate,
  MailFolder,
  MailImapInput,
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
  MissionCommandDecision,
  MissionCommandRule,
  MissionControl,
  MissionCreateInput,
  MissionDecision,
  MissionDelivery,
  MissionEligibleAgent,
  MissionExecutor,
  MissionFiles,
  MissionJoinRequest,
  MissionList,
  MissionListQuery,
  MissionParticipantRole,
  MissionParticipants,
  MissionPlan,
  MissionReview,
  MissionSettings,
  MissionSummary,
  Model,
  ModelTier,
  MoveAgentsInput,
  MoveAgentsResult,
  MySuggestion,
  NewAgentSetup,
  NotebookPage,
  NoticeCategory,
  NoticePrefs,
  NotificationCount,
  NotificationFilter,
  NotificationPage,
  OAuthStart,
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
  PersonalTokenInput,
  PersonLimits,
  PersonUsage,
  PhoneDevice,
  PhoneDeviceInput,
  PhoneSignIn,
  PlanServes,
  Poll,
  PostMedia,
  ProblemReportPreview,
  ProblemReportPreviewInput,
  ProblemReportSendInput,
  Proposal,
  PushDeviceInput,
  ReactionCount,
  ReadOnlyOrgSettings,
  RecentPlace,
  Reminder,
  ReminderInput,
  RemovalPreview,
  RequestHeader,
  RightHandApprovals,
  RightHandApprovalsInput,
  RightHandPlace,
  Role,
  RoleInput,
  RoleMailLoss,
  RosterMember,
  Routine,
  RoutineHook,
  RoutineInput,
  RoutineModelView,
  RoutinePatch,
  RoutineRun,
  RoutineRunCall,
  RoutineScriptDetail,
  RowHolders,
  RuleInfo,
  Run,
  RunConsultation,
  RunStep,
  S3Input,
  ScopeGrant,
  ScreenKind,
  SearchFilterInput,
  SearchHit,
  SearchKind,
  SecretBox,
  SecretRequest,
  SeriesScope,
  ServerTelemetry,
  SetupStep,
  SharedLocationInput,
  SidebarItem,
  SidebarItems,
  SidebarPlace,
  SidebarSection,
  SidebarView,
  SignInMethod,
  SignInOptions,
  SignInProvider,
  Skill,
  SkillDetail,
  SkillDraft,
  SkillDraftInput,
  SkillInput,
  SkillPatch,
  SkillPick,
  SkillProposal,
  SkillSettings,
  SkillSourceUpdate,
  SkillSuggestion,
  SpeechKey,
  SpeechKeyInput,
  StartChoice,
  StartPage,
  StatusInput,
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
  TeamAgentDraft,
  TeamProposalCard,
  TeamTemplate,
  ThreadAction,
  ThreadCreateInput,
  ThreadFilters,
  ThreadFollow,
  ThreadInfo,
  ThreadPage,
  ThreadPatch,
  ToolDecision,
  TrashedArtifact,
  UndoAllResult,
  UnreadFile,
  UnreadTask,
  UsageOverview,
  UsageOverviewPeriod,
  UsageQueue,
  UsageReport,
  WaitingList,
  WebhookProvider,
  WebhookSetup,
  WifiIphones,
  WifiPairing,
  WikiBulkFailed,
  WikiBulkTarget,
  WikiFolderAudience,
  WikiGitConflictDetail,
  WikiGitResolution,
  WikiGitSync,
  WikiGitSyncInput,
  WikiGitSyncResult,
  WikiGraph,
  WikiImportInput,
  WikiImportResult,
  WikiPage,
  WikiPageInput,
  WikiPageSummary,
  WikiTopRead,
  WikiUpdateInput,
  WikiVersion,
  WorkingRun,
  WorkspaceActionCard,
  WorkspaceActionCardView,
  WorkspaceBoot,
  WorkspaceBootPart,
  WorkspaceEmail,
  WorkspaceEmailInput,
  WorkspaceLimits,
  WorkspaceMode,
  WorkThreadResult,
  XcodeFixView,
} from "./types";

/**
 * Everything the web app asks the backend. `createApiClient` (./index.ts)
 * wires the HTTP implementation (./http-client.ts); tests pass a fake
 * (test/fake-api.ts). Components never call `fetch` directly.
 */
/** Where a workspace whose onboarding just ended opens (its right hand's DM) and `/me` as it is now. */
export interface OpenedWorkspace {
  rightHandId?: string | null;
  me?: Me;
}

export type BrainPageRead =
  | { found: true; title: string; text: string; revision: string | null; connection: { id: string; label: string } }
  | { found: false; reason: "no_connection" | "not_readable" };

export interface ApiClient {
  system: {
    health(): Promise<Health>;
    instance(): Promise<Instance>;
    /** The newest server release on GitHub, asked from this device, never the server (Settings › About). */
    serverRelease(): Promise<ServerRelease | null>;
    /** `null` unless I am the installation's owner (and not on agentes.chat itself). */
    telemetry(): Promise<ServerTelemetry | null>;
    setTelemetry(enabled: boolean): Promise<ServerTelemetry>;
    /** How fast this app ran (`ClientVitalsReport`); absent from fakes that don't take it. */
    reportVitals?(report: ClientVitalsReport): Promise<void>;
    /** A problem report to show in full before it's sent (self-hosted servers; 404 on agentes.chat itself). */
    previewProblemReport(input: ProblemReportPreviewInput): Promise<ProblemReportPreview>;
    /** Sends the previewed report, with the person's note and reply address: answers its code (`R-7K3QXM`). */
    sendProblemReport(input: ProblemReportSendInput): Promise<{ id: string }>;
    /** By email to whoever runs the server; only where it takes feedback (`AuthConfig.feedback`). */
    sendFeedback(input: FeedbackInput): Promise<void>;
    /** A picture or a video for the feedback being written: kept an hour unless it is sent. */
    uploadFeedbackFile(file: File): Promise<FeedbackFile>;
    dropFeedbackFile(id: string): Promise<void>;
    /**
     * A report an agent offered under its reply (`meta.feedbackOffer`): I send it or put it away, once. Answers with
     * the offer as it stands.
     */
    decideFeedbackOffer(orgId: string, messageId: string, decision: "send" | "dismiss"): Promise<FeedbackOffer>;
    /** `null` unless I am the installation's owner on a self-hosted server. */
    jev(): Promise<JevKey | null>;
    /**
     * A pasted key (TypeSafe's, or OpenRouter's), or the workspace's own OpenRouter key. Checked first:
     * `jev_key_invalid` (422) when it is refused, `jev_key_env` (409) with an env key.
     */
    saveJev(input: JevKeyInput): Promise<JevKey>;
    checkJev(): Promise<JevKey>;
    removeJev(): Promise<JevKey>;
    /** The GIPHY key (ADR 0091): `null` unless I am the installation's owner on a self-hosted server. */
    gifKey(): Promise<GifKey | null>;
    /** Checked with GIPHY first: `gif_key_invalid` (422) when it refuses, `gif_key_env` (409) with an env key. */
    saveGifKey(apiKey: string): Promise<GifKey>;
    removeGifKey(): Promise<GifKey>;
    /** The speech engine (ADR 0100): `null` unless I am the installation's owner on a self-hosted server. */
    speechKey(): Promise<SpeechKey | null>;
    /** Tried with the provider first: `speech_key_invalid` (422) when it refuses. */
    saveSpeechKey(input: SpeechKeyInput): Promise<SpeechKey>;
    removeSpeechKey(): Promise<SpeechKey>;
    /** The speech model on this server's computer: `null` unless I am its owner on a self-hosted server. */
    speechLocal(): Promise<LocalSpeech | null>;
    /** Starts (or goes on with) its download; answers at once. */
    installSpeechLocal(): Promise<LocalSpeech>;
    /** Stops it and removes its files. */
    removeSpeechLocal(): Promise<LocalSpeech>;
  };
  /** Voice messages (ADR 0100). */
  voice: {
    /** Whether I may record now: fair use, on agentes.chat's own servers. */
    /** `reason: "plan"`: the workspace has no plan in force, and voice comes with one. */
    allowed(orgId: string): Promise<{ allowed: boolean; reason?: "plan" }>;
    /** Stores a recording; its message arrives over the socket with this `clientId`. */
    send(
      orgId: string,
      channelId: string,
      input: {
        blob: Blob;
        durationMs: number;
        peaks: number[];
        clientId: string;
        threadId?: string | null;
        replyTo?: string | null;
        language?: string | null;
        /** Typed beside the take: one message carries both. */
        text?: string | null;
        /** Files (artifact ids) sent with the take. */
        attachments?: string[];
        /** What it is about in the file beside the chat (ADR 0199): the message's `meta.liveRef`, as for text. */
        liveRef?: { artifactId: string; selection?: unknown };
        /** Sent from the thread panel ("Responder"): the server marks the thread opened by the reply, as for text. */
        openThread?: boolean;
      },
    ): Promise<{ clipId: string }>;
  };
  account: {
    authConfig(): Promise<AuthConfig>;
    /**
     * A signed link that opens the referral service as me (ADR 0192). Navigate to it at once and keep it nowhere else:
     * it lasts 5 minutes and opens once. `referrals.off` 404 on a server without one. `returnTo`: the page it was
     * opened from, where the service sends me back.
     */
    referralsLink(returnTo?: string): Promise<{ url: string; expiresAt: string }>;
    /** Who I am to the support chat (`AuthConfig.supportChat`); `support_chat.off` 404 on a server without one. */
    supportChatIdentity(): Promise<SupportChatIdentity>;
    /**
     * Whether the e-mail has an account and how it signs in (rate limited: `rate_limited` 429). `access`: the
     * early-access link's token, when the page has one. `humanCheck`: the bot check's token, when the server has one
     * (`human_check` 403 without it).
     */
    signInOptions(input: { email: string; access?: string }, humanCheck?: string): Promise<SignInOptions>;
    /** `null` when signed out. */
    me(): Promise<Me | null>;
    /** Unread and waiting in each workspace, in one call (`GET /me/unread`, ADR 0154); null signed out. */
    unread(): Promise<{ organizations: { orgId: string; unread: number; waiting: number }[] } | null>;
    /**
     * The accounts signed in on this browser, the current one first (`GET /device-accounts`, ADR 0183); empty on a
     * server from before it and with nobody signed in.
     */
    deviceAccounts(): Promise<DeviceAccount[]>;
    /** Moves this browser to another account signed in on it; every account stays signed in. */
    switchDeviceAccount(userId: string): Promise<void>;
    /**
     * Signs one account out of this browser, the current one without `userId`; the others stay. `signedIn`: the
     * browser still has an account, the next one when the current one left.
     */
    signOutDeviceAccount(userId?: string): Promise<{ signedIn: boolean }>;
    /** My app language (emails and pushes are written in it). */
    updateMe(input: { locale: AppLocale; auto?: boolean }): Promise<void>;
    /** My own area, asked once during the onboarding, or `skipped` (`PUT /me/work-area`). */
    setWorkArea(area: WorkAreaAnswer): Promise<void>;
    /** Whether the server sends product analytics about me (`PUT /me/product-analytics`), on every device. */
    setProductAnalytics(on: boolean): Promise<void>;
    /**
     * One call of product analytics' tracker (`POST /t/{call}`, ADR 0274, `@agenteschat/analytics`): sent even as the
     * page closes. The answer's JSON (`i` reads it), or nothing.
     */
    track: TrackerSend;
    /** A one-time sign-in for the phone app, shown as a QR code. */
    phoneSignIn(): Promise<PhoneSignIn>;
    /**
     * A password for an account that has none, or a new one in place of its own (ADR 0158: every other session ends).
     * `reauth.sign_in` (403) without a sign-in in the last 10 minutes.
     */
    addPassword(password: string): Promise<void>;
    /** The providers I sign in with, and the ones I may link. */
    signIns(): Promise<{ providers: SignInMethod[] }>;
    /** Unlinks one; `sign_in.last` (409) when nothing else would sign me in. */
    unlinkSignIn(provider: SignInProvider): Promise<void>;
    /** What deleting my account would close, leave and remove. */
    deletionPlan(): Promise<AccountDeletionPlan>;
    /**
     * Emails me the code that deleting my account takes (`reauth.code_wait` 429 with `retryIn` right after another,
     * `reauth.no_email` 409 on a server that sends none). `sole_owner` (409) while a workspace needs me.
     */
    deletionCode(): Promise<CodeSent>;
    /**
     * Deletes my account in 7 days, with the emailed `code`, or `password` on a server that sends none (ADR 0088 §10):
     * every session ends now. `sole_owner` (409) while a workspace needs me.
     */
    delete(input?: DeletionProofInput): Promise<void>;
    /** Brings it back before its date. `account.not_restorable` (409) after. */
    restore(): Promise<void>;
    /**
     * My account under `newEmail` (ADR 0088 §2, addendum 2026-11-13): with the `code` emailed to my current address, or
     * a sign-in in the last 10 minutes, a link goes to it; without either, the code goes first (`code`), or for an
     * address I never confirmed `reauth.sign_in` (403). On a server that sends no email it changes at once.
     * `email.same` (400), `email.held` (409), `reauth.code_*` as deleting's.
     */
    changeEmail(input: { newEmail: string; code?: string }): Promise<EmailChange>;
    /**
     * "This wasn't me", from the page the notice to my old address links to: that address comes back and every
     * session ends. `email.undo_gone` (404), `email.undo_taken` (409).
     */
    undoEmailChange(token: string): Promise<{ email: string }>;
  };
  /**
   * A page opened from a link in an outside chat (ADR 0187 §12). No sign-in: `open` trades the link's token, again
   * while it lasts, for the `session` every other call carries. `view.gone` (404) once the link or the page ran out,
   * or its person lost what it shows; `view.done` (409) once a page of the link did what it is for;
   * `view.not_allowed` (403) for another view's read.
   */
  views: {
    open(token: string): Promise<{ session: string; view: SurfaceView }>;
    me(session: string): Promise<SurfaceView>;
    board(session: string): Promise<ViewBoard>;
    /** A task's page reads its own task; a board's page any task its person sees. */
    task(session: string, taskId: string): Promise<ViewTask>;
    screen(session: string): Promise<ViewScreen>;
    /** Takes control of the screen, by the app's rule of who may: the page then closes sooner (`view`). */
    takeover(session: string): Promise<{ handoff: BrowserHandoff; view: SurfaceView }>;
    /** Hands the screen back; `handoff` null when the person held none. */
    done(session: string): Promise<{ handoff: BrowserHandoff | null }>;
    plan(session: string): Promise<ViewPlan>;
    /**
     * A plan view's link to the billing service, which sends the person back to `/v` (the page goes on to `/v/plan`). `billing.off` (404) with no
     * billing service, `billing.not_held` (409) once the workspace has its plan.
     */
    billingLink(session: string): Promise<{ url: string }>;
    secret(session: string): Promise<ViewSecret>;
    /** Saves what was typed in the Vault, and ends the page. */
    saveSecret(session: string, input: ViewSecretValue): Promise<{ title: string; keyHint: string | null }>;
    /** Sends the sealed value to the agent's computer, with `keep` also to the Vault, and ends the page. */
    answerSecret(session: string, input: { box: SecretBox; keep?: ViewSecretValue }): Promise<{ saved: boolean }>;
    /** Not now: an agent's request goes on without it. Ends the page. */
    declineSecret(session: string): Promise<void>;
    connectAi(session: string): Promise<ViewConnectAi>;
    /**
     * Adds the workspace's API key or its own endpoint, checked first, puts it where the app's connect flow would, and
     * ends the page.
     */
    saveKey(session: string, input: ViewKey): Promise<Credential & { checks?: EndpointCheck[] }>;
    /** What a workspace's own endpoint lists, before it is saved. */
    endpointModels(
      session: string,
      input: { style: EndpointStyle; baseURL: string; apiKey?: string },
    ): Promise<{ baseURL: string; models: { id: string; label?: string; images?: boolean }[]; error?: string }>;
    /** Uses a row of what the person already has (`ViewConnectAi.have`), and ends the page. */
    pickHave(session: string, input: ViewHaveUse): Promise<{ label: string }>;
    /** Begins a plan's sign-in on the workspace's computer. `view.no_computer` (409) where there is none. */
    beginSignIn(session: string, input: ViewSignIn): Promise<AccountLoginStart>;
    /** Gives up on one of the page's sign-ins (by the id `beginSignIn` gave): the computer stops it. */
    cancelSignIn(session: string, loginId: string): Promise<void>;
    sendSignInCode(session: string, loginId: string, box: SecretBox): Promise<void>;
    /** Once `done`, the agents offered think with it and the page ends. */
    signInStatus(session: string, loginId: string): Promise<ViewSignInStatus>;
    connect(session: string): Promise<ViewConnect>;
    /** The app's own sign-in to open in this tab; `connected` when it needed none (the page ends). */
    startConnect(session: string): Promise<{ url: string | null; connected: boolean; via?: "computer" }>;
    /** Back from the provider: finishes connecting, and ends the page. */
    completeConnect(session: string, input: ViewConnectReturn): Promise<{ connected: boolean }>;
    /** Connects a database by its connection string; a failed test is a 422 with why. Ends the page. */
    connectDatabase(session: string, url: string): Promise<{ label: string }>;
    approval(session: string): Promise<ViewApproval>;
    /** Approves or refuses the page's request, and ends the page. */
    decide(session: string, input: { decision: "approve" | "refuse"; reason?: string }): Promise<{ status: string }>;
  };
  /** The Google account Lodi knows me by in a Google Meet (ADR 0298). Per person, for all my workspaces. */
  meetingGoogle: {
    get(): Promise<MeetingGoogle>;
    /**
     * Google's page to open. Back as a connector's sign-in: `connected=meeting-google` on `returnTo`, or
     * `connector_error=meeting_google.taken`; the phone app and the desktop app's window finish it with
     * `connectors.completeOAuth(orgId)`. `meeting_google.off` (404).
     */
    start(orgId: string, returnTo?: string): Promise<{ authorizeUrl: string }>;
    unlink(): Promise<void>;
    /** Which card of a Google Meet offers it to me, by the meeting's call. */
    offer(orgId: string, callId: string): Promise<{ on: "meeting" | "recap" | null }>;
    /** Not now, beside that call's meeting: `offer` ends with the second. */
    skip(orgId: string, callId: string): Promise<void>;
  };
  /** Linking an outside chat surface to my account (ADR 0187). Per person, not per organization. */
  surfaces: {
    /** The surfaces, whether I may link each, and my links; the "off" shape when the server bridges none. */
    list(): Promise<SurfaceLinks>;
    /**
     * A code for `surface` (an id of `list().surfaces`; left out, the chat surface), answering in `orgId` once
     * confirmed. `surface.off` (404), `surface.not_allowed` or `forbidden` (403), `surface.no_assistant` (409),
     * `rate_limited` (429).
     */
    mintCode(orgId: string, surface?: string): Promise<SurfaceLinkCode>;
    /**
     * The pending link's sender is me. An `asked` link takes `digits`, the two the surface's chat shows, checked
     * against all my waiting requests: the answer is the one they confirm, which may be another than `linkId`. Digits
     * of none end them all (`surface.digits_wrong`, 403), and so do digits two of them share (`surface.digits_shared`,
     * 409). `surface.link_gone` (404), `surface.accounts_full` (the sender is linked to as many accounts as it can
     * be), `surface.digits_needed` and the workspace's refusals (409).
     */
    confirm(linkId: string, digits?: string): Promise<SurfaceLink>;
    /** Cancels a pending link or unlinks an active one, mine only. `surface.link_gone` (404). */
    remove(linkId: string): Promise<void>;
    /**
     * The workspace my active link answers in: one of mine whose assistant may talk to me. The link stays as it is.
     * `surface.link_gone` (404), `surface.not_allowed` (403), `surface.no_workspace` or `surface.no_assistant` (409).
     */
    setWorkspace(linkId: string, orgId: string): Promise<SurfaceLink>;
    /** My unread nudge on an active link. `surface.link_gone` (404). */
    setNudge(linkId: string, input: Partial<SurfaceNudge>): Promise<SurfaceNudge>;
    /** "Not you? Unlink it" from the "linked" email: no session needed. `surface.undo_gone` (404), `rate_limited` (429). */
    undo(token: string): Promise<{ unlinked: boolean; surface: string; display: string | null }>;
  };
  /** Where my pushes go: phones (ADR 0035) and browsers (ADR 0071). Per person, not per organization. */
  push: {
    /** The server's Web Push public key (base64url); `null` when this server has Web Push off (`web_push_off` 404). */
    webKey(): Promise<string | null>;
    /** Registers (or refreshes, or moves to me) a phone's token or a browser's subscription. Rate limited (429). */
    register(input: PushDeviceInput): Promise<void>;
    /**
     * Stops pushes to a phone's token or a browser's endpoint (only my own; anything else is a no-op). In the
     * body, not the path: an endpoint's encoded slashes don't survive every proxy.
     */
    unregister(token: string): Promise<void>;
    /** Registers where the agents' Live Activity goes on this iPhone (ADR 0210); refreshed as tokens change. */
    liveActivity(input: LiveActivityInput): Promise<void>;
    /** Stops the agents' Live Activity on this install (its switch turned off, or signing out). */
    liveActivityOff(installId: string): Promise<void>;
    /**
     * Of these notification ids (at most 100), the ones no longer open and unread for me (read, done, snoozed or
     * gone): a browser closes the notifications it still shows for them (clear on read, ADR 0071).
     */
    stale(ids: string[]): Promise<string[]>;
  };
  orgs: {
    /**
     * `timezone`: the workspace's; `memberTimezone`: the owner's own in it; `finished`: its onboarding over at once.
     * The answer says where it opens (`rightHandId`) and carries `/me` as it is now; neither from an older server.
     */
    create(input: {
      name: string;
      context?: string;
      timezone?: string;
      memberTimezone?: string;
      finished?: true;
      /** Who it is for (ADR 0159); a team's when left out. */
      mode?: WorkspaceMode;
    }): Promise<{ organization: Organization; generalChannelId: string } & OpenedWorkspace>;
    /**
     * Its owner's progress in setting it up: the furthest step reached (it only moves forward), or `finished`, whose
     * answer says where it opens and carries `/me`. Null from a server that doesn't keep it.
     */
    saveOnboarding(
      orgId: string,
      input: { step: OnboardingStepId } | { finished: true },
    ): Promise<({ step: OnboardingStepId; finished: boolean } & OpenedWorkspace) | null>;
    /** Owners: emails me the code that deleting this workspace takes (as `account.deletionCode`). */
    deletionCode(orgId: string): Promise<CodeSent>;
    /**
     * Owners: closes the workspace for everyone now and deletes it for good 7 days later (`dueAt`); already being
     * deleted, its date. Proof as `account.delete`'s; 429 after 3 deletions of it in a day.
     */
    deleteWorkspace(orgId: string, input?: DeletionProofInput): Promise<{ dueAt: string }>;
    /** Owners, before its date: it opens again. `org.not_restorable` (409) once the date passed. */
    restore(orgId: string): Promise<void>;
    /** Owners: emails me the code that resetting this workspace takes (a deletion's code doesn't). */
    resetCode(orgId: string): Promise<CodeSent>;
    /**
     * Owners: erases everything made in the workspace and starts it over, keeping its people, plan, AI accounts and
     * computers; its apps hear `org.reset` once done. Proof as `deleteWorkspace`'s; 429 after 3 resets of it in a day.
     */
    reset(orgId: string, input?: DeletionProofInput): Promise<{ startedAt: string }>;
    /** My handle and time zone in this organization (`timezone: null` = the organization's). */
    updateMe(orgId: string, input: { handle?: string; timezone?: string | null }): Promise<Person>;
    /** Your availability (auto, busy, hidden) and what you are doing (ADR 0084). */
    setStatus(orgId: string, input: StatusInput): Promise<Person>;
    /** What opens when the app starts here, on every device (ADR 0108; `start.channel_unknown`). */
    setStart(orgId: string, input: { page: StartPage; channelId?: string | null }): Promise<StartChoice>;
    /** Whether I see what agents did under each reply here, on every device. */
    setShowActivity(orgId: string, show: boolean): Promise<boolean>;
    /** How agents talk to me here (ADR 0147), for every agent. */
    setAgentStyle(orgId: string, style: AgentStyle): Promise<AgentStyle>;
    setChatPrefs(orgId: string, patch: ChatPrefs): Promise<ChatPrefs>;
    /** A conversation's own background, for me (null: back to the channels' or DMs'); answers with all my choices. */
    setConversationWallpaper(orgId: string, channelId: string, wallpaper: Wallpaper | null): Promise<ChatPrefs>;
    /** A photo for a background, only mine (JSON only: base64), already shrunk; its address goes into a background. */
    uploadWallpaperPhoto(orgId: string, input: { imageBase64: string; contentType: string }): Promise<{ url: string }>;
    /** Where I put the tools at the top of my sidebar here (only the ones I moved). */
    sidebarItems(orgId: string): Promise<SidebarItems>;
    /** Moves one tool (`null`: back on its default), my others as the server has them. Answers with every choice. */
    setSidebarItem(orgId: string, item: SidebarItem, place: SidebarPlace | null): Promise<SidebarItems>;
    /** Replaces my choices (`{}`: every tool back on its default). */
    setSidebarItems(orgId: string, items: SidebarItems): Promise<SidebarItems>;
    /** The sidebar's sections in my order here. */
    sidebarOrder(orgId: string): Promise<SidebarSection[]>;
    /** Saves my section order here (`null`: the default). */
    setSidebarOrder(orgId: string, order: SidebarSection[] | null): Promise<SidebarSection[]>;
    /** How I look at Tarefas here, on every device (the default until I change it). */
    issuesView(orgId: string): Promise<IssuesView>;
    /** Keeps how I look at Tarefas here; answers with what the server kept. */
    setIssuesView(orgId: string, view: IssuesView): Promise<IssuesView>;
    /** The sidebar's tools in my order here (every tool; its place says list or More). */
    sidebarToolOrder(orgId: string): Promise<SidebarItem[]>;
    /** Saves my order of the tools here (`null`: the default). */
    setSidebarToolOrder(orgId: string, order: SidebarItem[] | null): Promise<SidebarItem[]>;
    /** How my sidebar shows the agents, and what I pinned, here. */
    sidebarView(orgId: string): Promise<SidebarView>;
    /**
     * The workspace's first screen in one read (`GET …/boot`, ADR 0268): each part exactly what its own route answers.
     * Absent from fakes; an older server answers 404 and each list is read on its own.
     */
    boot?(orgId: string, parts?: readonly WorkspaceBootPart[]): Promise<WorkspaceBoot>;
    /** Changes the parts given of my sidebar view here, a part left out stays; answers with what the server kept. */
    setSidebarView(orgId: string, view: SidebarView): Promise<SidebarView>;
    /** My profile photo: a square image (JSON only: base64), already cropped. */
    /** `portrait`: the recipe of a portrait drawn in the app; it comes back on the address as a `#px=` fragment. */
    setAvatar(
      orgId: string,
      input: { imageBase64: string; contentType: string; portrait?: string },
    ): Promise<{ avatarUrl: string }>;
    removeAvatar(orgId: string): Promise<void>;
    /** The workspace logo (admins): a square image (JSON only: base64), already cropped. */
    setLogo(orgId: string, input: { imageBase64: string; contentType: string }): Promise<{ logo: string }>;
    removeLogo(orgId: string): Promise<void>;
    /** The workspace's accent color (admins, ADR 0193): a "#rrggbb", or null for the default. */
    setAccent(orgId: string, accent: string | null): Promise<{ accent: string | null }>;
    /**
     * A signed link that opens the workspace's plan and billing on the billing service (owners and admins; ADR
     * 0079). Navigate to it at once and keep it nowhere else: it lasts 5 minutes and opens once. `billing.off` 404
     * on a server without billing. `returnTo`: the page it was opened from, where the billing service sends the
     * person back. `plan`: the plan picked in the app (the billing service's key), whose Checkout it opens.
     */
    billingLink(
      orgId: string,
      from: BillingFrom,
      returnTo?: string,
      plan?: string,
    ): Promise<{ url: string; expiresAt: string }>;
    /**
     * The sealed address of what the billing service takes off the workspace's plans for you (owners and admins; ADR
     * 0079): the browser reads it with its own cookies, adding `locale`, within 5 minutes. `billing.off` 404 on a
     * server without billing.
     */
    billingOffer(orgId: string): Promise<{ url: string; expiresAt: string }>;
    /**
     * Its payer moves the workspace's plan to `to`, another workspace where they manage billing that has no plan in
     * force (ADR 0079): the billing service moves it within a minute. `billing.off` 404 on a server without billing.
     */
    movePlan(orgId: string, to: string): Promise<void>;
    /** People, files and today's uploads against the workspace's limits (any member; ADR 0079). */
    limits(orgId: string): Promise<WorkspaceLimits>;
    members(orgId: string): Promise<Member[]>;
    /** Makes a member an owner or not (owners only). What anyone may do is their roles (`roles.setFor`). */
    /** `via`: the right hand's people card it came from (the audit's "via", ADR 0137 §4). */
    changeRole(orgId: string, userId: string, role: Role, via?: string): Promise<void>;
    /** What removing them (or leaving) does; refused as the removal would be. */
    removal(orgId: string, userId: string): Promise<RemovalPreview>;
    removeMember(orgId: string, userId: string, via?: string): Promise<void>;
    /**
     * A one-time new-password link for a member, on a server that sends no email (owners only, ADR 0158): it works
     * once, for an hour, and ends the earlier one. Refused (403) for oneself, the server's owner and someone in a
     * workspace the caller doesn't own; 409 `password_link.email` where the server emails the person their own.
     */
    passwordLink(orgId: string, userId: string): Promise<{ url: string; expiresAt: string }>;
    invitations(orgId: string): Promise<Invitation[]>;
    revokeInvitation(orgId: string, invitationId: string): Promise<void>;
    /** `null` when invalid or expired. */
    previewInvitation(token: string): Promise<InvitationPreview | null>;
    /** An email invitation that no longer opens: accepted or expired (ADR 0090); null for any other token. */
    invitationState(token: string): Promise<InvitationState | null>;
    /** `mail`: the proof on its own email's link (ADR 0090); accepted with it, the address counts as confirmed. */
    acceptInvitation(token: string, mail?: string): Promise<{ orgId: string }>;
    settings(orgId: string): Promise<OrgSettings>;
    updateSettings(
      orgId: string,
      input: Partial<Omit<OrgSettings, "name" | "autoModels" | ReadOnlyOrgSettings>> & {
        name?: string;
        /** Per provider and tier, one of its models; null puts the tier back on its default. */
        autoModels?: Partial<Record<string, Partial<Record<ModelTier, string | null>>>>;
      },
    ): Promise<OrgSettings>;
    /** The workspace's approvals level; `everyAgent` also clears every agent's own choice. */
    setApprovalsLevel(
      orgId: string,
      input: { level: ApprovalsLevel; everyAgent?: boolean },
    ): Promise<{ level: ApprovalsLevel; ownAgents: number }>;
    overview(orgId: string): Promise<OrgOverview>;
    /** Members with presence. */
    people(orgId: string): Promise<Person[]>;
    /** Invitations not accepted yet, pending or expired. */
    allInvitations(orgId: string): Promise<InvitationWithStatus[]>;
    inviteMany(orgId: string, input: InviteBatch): Promise<BatchInviteResult[]>;
    /** The same link (ADR 0090; a new one for an invitation sent before that), 7 more days. */
    resendInvitation(orgId: string, invitationId: string): Promise<{ url: string; expiresAt: string }>;
    /**
     * What a pending invitation gives (ADR 0090, 0184): its cargos, channels and agents, an omitted one kept. The same
     * link, nothing is sent.
     */
    updateInvitation(
      orgId: string,
      invitationId: string,
      change: { roleIds?: string[]; channelIds?: string[]; agentIds?: string[] },
    ): Promise<{ roleIds: string[]; channelIds: string[]; agentIds: string[] }>;
    usageReport(orgId: string, since?: string): Promise<UsageReport>;
    /** Every plan account by computer and the API per agent, this month (ADR 0063). */
    planUsage(orgId: string): Promise<OrgPlanUsage>;
    /**
     * Configurações › IA e uso › Uso (ADR 0296): will the AI last until it renews, and a period's use; `account` (a
     * `sources` key) narrows it to one account, null or absent is every one.
     */
    /** `zone`: the reader's time zone, for the hours of each part. */
    usageOverview(
      orgId: string,
      period?: UsageOverviewPeriod,
      account?: string | null,
      zone?: string | null,
    ): Promise<UsageOverview>;
    /** Uso › Pessoas (ADR 0141): each person's use, their limit and what they do now (`view_usage`). */
    peopleUsage(orgId: string, period?: { since?: string; until?: string }): Promise<PeopleUsage>;
    /** Where the CSV of `peopleUsage` downloads from, one row per person per day. */
    peopleUsageCsvUrl(orgId: string, period?: { since?: string; until?: string }): string;
    /** A person's month; one's own in percentages. */
    personUsage(orgId: string, userId: string, period?: { since?: string; until?: string }): Promise<PersonUsage>;
    personLimits(orgId: string): Promise<PersonLimits>;
    setPersonLimits(orgId: string, limits: PersonLimits): Promise<PersonLimits>;
    /** "Pedir mais": the caller asks who decides for more this month. */
    requestMoreUsage(orgId: string): Promise<{ requestedAt: string }>;
    raisePersonLimit(orgId: string, userId: string, limitUsd: number): Promise<void>;
    refuseMoreUsage(orgId: string, userId: string): Promise<void>;
    /** Lodi's weekly card (ADR 0137 §9): when mine comes, or that it is off. */
    teamWeek(orgId: string): Promise<LodiPrefs>;
    setTeamWeek(orgId: string, patch: LodiPrefsPatch | LegacyPrefsPatch): Promise<LodiPrefs>;
    /** A row of my weekly card applied as me (a routine, a message), or "Agora não". */
    actOnTeamWeek(orgId: string, messageId: string, act: TeamWeekAct): Promise<void>;
    /** The audit log, newest first (admins): agents' tool calls and people's changes. `before`: `next`. */
    audit(orgId: string, query?: AuditQuery & { before?: string; limit?: number }): Promise<AuditPage>;
  };
  /** A workspace's roles (ADR 0085): every member reads them; who may manage roles changes those below theirs. */
  roles: {
    list(orgId: string): Promise<OrgRoles>;
    create(orgId: string, input: RoleInput): Promise<{ id: string }>;
    update(orgId: string, roleId: string, patch: Partial<RoleInput>): Promise<void>;
    remove(orgId: string, roleId: string): Promise<void>;
    /** Every role but `everyone`, top first. */
    reorder(orgId: string, ids: string[]): Promise<void>;
    /**
     * A person's roles, exactly these. `mailLossSeen`: the mailboxes they were told agents lose (`mailLoss`); one
     * given since refuses it (409 `agent.mail_loss_changed`).
     */
    setFor(
      orgId: string,
      userId: string,
      roleIds: string[],
      via?: string,
      mailLossSeen?: string[],
    ): Promise<{ roleIds: string[] }>;
    /** "Quem pode…": who holds one row (a key, or `computers`), `everyone` and the roles at once; the roles after it. */
    setRow(orgId: string, row: string, holders: RowHolders): Promise<OrgRoles>;
    /** The mailboxes agents would lose if `userIds` got the role, taking nothing. */
    mailLoss(orgId: string, roleId: string, userIds: string[]): Promise<RoleMailLoss[]>;
  };
  /** Groups of agents (ADR 0083): everyone reads them, owners and admins change them; each change answers with all. */
  agentGroups: {
    list(orgId: string): Promise<AgentGroup[]>;
    /** After the other groups, with `agentIds` in it in that order (out of any group they were in), and `channelIds`. */
    create(
      orgId: string,
      input: { name: string; agentIds?: string[]; channelIds?: string[]; color?: string; icon?: string },
    ): Promise<AgentGroup[]>;
    /** Renames it, or moves it among the groups (`index`). */
    update(orgId: string, groupId: string, patch: AgentGroupPatch): Promise<AgentGroup[]>;
    /** Its agents go back to no group. */
    remove(orgId: string, groupId: string): Promise<AgentGroup[]>;
    /** Its agents and channels move to the end of `into`'s, and it is deleted. */
    merge(orgId: string, groupId: string, into: string): Promise<AgentGroup[]>;
    /** Into a group at `index` among its agents (the end without one), or out of any (`groupId` null). */
    move(orgId: string, agentId: string, input: { groupId: string | null; index?: number }): Promise<AgentGroup[]>;
  };
  agents: {
    list(orgId: string): Promise<Agent[]>;
    /** Its month by account and day, and the account it thinks with now (ADR 0063). */
    planUsage(orgId: string, agentId: string): Promise<AgentPlanUsage>;
    /** Its last seven days against its usual week (its owner or an admin). */
    performance(orgId: string, agentId: string): Promise<AgentPerformance>;
    /** The agents as a team: grouped by person, with who consulted whom in the last day. */
    team(orgId: string): Promise<Team>;
    /**
     * Responde a (ADR 0148 addendum): who each agent reports to, in order, all or none. Answers what they reported to
     * before: the same call with it is Desfazer.
     */
    setLines(orgId: string, changes: AgentLineChange[]): Promise<{ previous: AgentLineChange[] }>;
    /** The team map's drag (ADR 0148): the right hand's settings card in my DM with it; nothing changes yet. */
    proposeChannelMove(
      orgId: string,
      input: { agentId: string; fromChannelId: string | null; toChannelId: string; reason: string },
    ): Promise<{ channelId: string; messageId: string; rightHandId: string }>;
    create(orgId: string, input: AgentInput): Promise<Agent>;
    /**
     * A new agent with its settings, skills and apps, never its memories, chats, channels, routines or files
     * (`duplicatesAgent`). `left`: what the source has and the person may not give, kept out of the copy.
     */
    duplicate(orgId: string, agentId: string, name: string): Promise<AgentCopy>;
    /** An agent's proposal of a new agent, by its card's message (ADR 0081). */
    proposal(orgId: string, messageId: string): Promise<AgentProposal>;
    /**
     * "Criar" on the card: the agent as proposed, with each line the person may give it. With `test` ("Criar e
     * testar", ADR 0137) the clicker's DM with it opens (`testChannelId`), its `firstTask` in the composer, unsent.
     * `audience`: who talks to it, as chosen on the card; without it, who the draft says, else only me.
     */
    createProposed(
      orgId: string,
      messageId: string,
      options?: { test?: boolean; audience?: AgentAudience },
    ): Promise<{ agent: Agent; proposal: AgentProposal; ai: SuggestedAi["kind"]; testChannelId?: string | null }>;
    /** "Pedir a um admin" on a card the person it is for can't create (ADR 0137): to whoever may, once. */
    askProposal(orgId: string, messageId: string): Promise<AgentProposal>;
    /** The routine it came with, for the agent created from the review (once it is where it reports). */
    proposalRoutine(orgId: string, messageId: string): Promise<AgentProposal>;
    /** Says no to it (who may create agents): the card stays, marked denied. */
    denyProposal(orgId: string, messageId: string): Promise<AgentProposal>;
    /**
     * "Criar o time" on the right hand's team card: everything at once, or nothing and the card's `error`. `audience`:
     * who talks to its agents, as chosen on the card; without it, who the card says, else only me.
     */
    createTeam(
      orgId: string,
      messageId: string,
      audience?: AgentAudience,
    ): Promise<{ card: TeamProposalCard; noAi?: string[] }>;
    denyTeam(orgId: string, messageId: string): Promise<{ card: TeamProposalCard }>;
    /** "Desfazer" on the team's receipt, within a day. */
    undoTeam(orgId: string, messageId: string): Promise<{ card: TeamProposalCard }>;
    /** "Ajustar": one agent's draft on the open card. */
    adjustTeamAgent(
      orgId: string,
      messageId: string,
      handle: string,
      patch: Partial<Pick<TeamAgentDraft, "name" | "role" | "line" | "instructions" | "channel">> & {
        firstTask?: string;
      },
    ): Promise<{ card: TeamProposalCard }>;
    /** "Ver modelos de time": the templates in `locale`. */
    teamTemplates(orgId: string, locale?: string): Promise<TeamTemplate[]>;
    /** "Criar o time": the template's team, made at once; its card in the person's DM with the right hand. */
    applyTeamTemplate(
      orgId: string,
      templateId: string,
      locale?: string,
      /** Who talks to its agents; without it, only me. */
      audience?: AgentAudience,
    ): Promise<{
      channelId: string;
      messageId: string;
      state: TeamProposalCard["state"];
      error: TeamProposalCard["error"] | null;
    }>;
    /** Decides an agent's proposal of costly work nobody asked for (ADR 0131): its card's `signalId`. */
    decideCostly(orgId: string, signalId: string, decision: CostlyDecision): Promise<{ state: CostlyDecision }>;
    /** `aiBefore`: a new owner moved its AI (a plan thinks only for its owner's agents), the setup that puts it back. */
    update(orgId: string, agentId: string, input: Partial<AgentInput>): Promise<Agent & { aiBefore?: AgentSetup }>;
    /** Confirms a step of a new agent's setup checklist (ADR 0155 §2): its owner or whoever manages agents. */
    confirmSetup(orgId: string, agentId: string, step: SetupStep): Promise<Agent>;
    /** Closes its setup checklist on its page (its ×), whatever is left; its chat keeps its own. */
    closeSetup(orgId: string, agentId: string): Promise<Agent>;
    /** The mailboxes saving `audience` would take from it (others gave them), taking nothing: ask before widening. */
    mailLoss(orgId: string, agentId: string, audience: AgentAudience): Promise<ForeignMailbox[]>;
    /** With `choices` (the archive dialog), other agents take over what depends on it; without, an older server's way. */
    archive(orgId: string, agentId: string, choices?: ArchiveChoices): Promise<ArchiveHandover | null>;
    /** What depends on it, for the archive dialog (who manages it). */
    archiveImpact(orgId: string, agentId: string): Promise<ArchiveImpact>;
    /** An archived agent back in the team (who manages agents); never a deleted one. */
    unarchive(orgId: string, agentId: string): Promise<void>;
    /** Deletes it for good (ADR 0082): owners and admins, archived or not. */
    purge(orgId: string, agentId: string): Promise<void>;
    /** Agents no longer in the team (archived or deleted), for the names and faces of what they left. */
    former(orgId: string): Promise<FormerAgent[]>;
    models(): Promise<{
      models: Model[];
      defaultModel: string;
      /** Absent on an older server. */
      planModels?: Partial<Record<string, readonly PlanModel[]>>;
    }>;
    credentials(orgId: string): Promise<Credential[]>;
    addCredential(
      orgId: string,
      input: {
        provider: string;
        label: string;
        apiKey: string;
        /** Anthropic: workspace id for keys not scoped to one. */
        workspaceId?: string | null;
        /** OpenAI: organization and project (expected; the backend is adding OpenAI). */
        organizationId?: string | null;
        projectId?: string | null;
        /** `custom` only: the endpoint's address, API and models (ADR 0146). */
        endpoint?: { style: EndpointStyle; baseURL: string; models: EndpointModel[] };
      },
    ): Promise<Credential & { checks?: EndpointCheck[] }>;
    /** What an endpoint lists before it is saved (admins): its address as stored, its models, or why none. */
    endpointModels(
      orgId: string,
      input: { style: EndpointStyle; baseURL: string; apiKey?: string },
    ): Promise<{ baseURL: string; models: { id: string; label?: string; images?: boolean }[]; error?: string }>;
    /** Changes an endpoint's models and prices, then tests each again. */
    setEndpointModels(
      orgId: string,
      credentialId: string,
      models: EndpointModel[],
    ): Promise<{ models: EndpointModel[]; checks: EndpointCheck[] }>;
    /** Replaces the key, keeping the id (agents keep using it). */
    rotateCredential(
      orgId: string,
      credentialId: string,
      input: { apiKey: string; label?: string },
    ): Promise<Credential>;
    /**
     * Revokes, or deletes for good with `purge`: refused while it's a default or an agent uses it, unless `release`
     * says the person read what happens to them.
     */
    removeCredential(orgId: string, credentialId: string, purge?: boolean, release?: boolean): Promise<void>;
    /** The key becomes the workspace's default and its provider's: agents without an AI of their own think with it. */
    makeDefaultCredential(orgId: string, credentialId: string): Promise<Credential>;
    /** The other saved copies of this key fold into it: their agents, defaults and spend move to it, then they go. */
    removeCredentialCopies(orgId: string, credentialId: string): Promise<{ removed: number }>;
    /** One cheap real call with a stored key, before an agent is pointed at it. A refusal comes as on saving one. */
    checkCredential(orgId: string, credentialId: string): Promise<{ check: "ok" | "unchecked" }>;
    /** Whether this server offers the platform key (Cloud). */
    platformKeyAvailable(orgId: string): Promise<boolean>;
    /** Whether each agent has an AI to think with, and whether the organization has any (ADR 0061). */
    aiStatus(orgId: string): Promise<AiStatus>;
    /** Each agent's presence and what it says it is doing (ADR 0084). */
    statuses(orgId: string): Promise<AgentStatus[]>;
    /** What the agent picks up when its plan or budget is back, in order (ADR 0118). */
    usageQueue(orgId: string, agentId: string): Promise<UsageQueue>;
    /** "Don't run any": nothing waiting on its plan or budget runs (the agent's owner and admins). */
    cancelUsageQueue(orgId: string, agentId: string): Promise<{ canceled: number; skipped: number }>;
    /** "Try now": what waits at its plan's limit asks the plan again; still there, it waits as before (`mayContinueUsage`). */
    retryUsageQueue(orgId: string, agentId: string): Promise<{ resumed: number }>;
    /** The team file / agent definitions behind a GitHub link, read by the backend (onboarding import; nothing saved). */
    importFromGithub(
      orgId: string,
      url: string,
    ): Promise<{
      files: { path: string; text: string }[];
      /** Files the link has that fit the import but not the limits (200 files, 8 MB): not read. */
      skipped?: string[];
    }>;
    detail(orgId: string, agentId: string): Promise<AgentDetail>;
    channels(orgId: string, agentId: string): Promise<AgentChannel[]>;
    setChannels(
      orgId: string,
      agentId: string,
      channels: { channelId: string; autoReply?: boolean }[],
    ): Promise<AgentChannel[]>;
    /** "Quem pensa": the API, Claude Code or Codex on its computer (its owner or an admin). */
    brain(orgId: string, agentId: string, scope?: BrainScope): Promise<AgentBrain>;
    setBrain(orgId: string, agentId: string, input: AgentBrainInput): Promise<AgentBrain>;
    /** "Quem pensa" for an agent still being created: the workspace's computers and what each offers (admins). */
    brainMachines(orgId: string): Promise<BrainMachine[]>;
    /**
     * "Usar em outros agentes": the setup on each agent, by its own rules, one result each in the order asked; with
     * `preview`, what each would do and nothing kept.
     */
    applySetup(
      orgId: string,
      /** `remember: false`: what new agents start with stays (an undo). */
      input: { setup: AgentSetup; agentIds: string[]; preview?: boolean; remember?: boolean },
    ): Promise<AgentSetupResult[]>;
    /** What a new agent starts thinking with (whoever creates agents); null: "Automático" on the API. */
    newAgentSetup(orgId: string): Promise<NewAgentSetup | null>;
    runs(
      orgId: string,
      filter?: { agentId?: string; status?: string; before?: string; since?: string; limit?: number },
    ): Promise<Run[]>;
    run(orgId: string, runId: string): Promise<{ run: Run; steps: RunStep[] }>;
    /**
     * "Parar": stops a run (the person who started it, the agent's owner, admins). The agent is told, with `reason`
     * when given (ADR 0128). `chain`: what it asked of other agents stops with it, all the way down.
     */
    cancelRun(orgId: string, runId: string, reason?: string, chain?: boolean): Promise<void>;
    /**
     * "Continuar" under a reply a person stopped (same people as `cancelRun`): a new run picks up
     * where it stopped. 409 `run.not_continuable` (already continued, not stopped by a person) or
     * `run.agent_busy` (the agent already works in that conversation).
     */
    continueRun(orgId: string, runId: string): Promise<{ runId: string }>;
    /** Set the destination of a live job and its pending cards. */
    setWorkThread(orgId: string, runId: string, inThread: boolean): Promise<WorkThreadResult>;
    /** Runs still active in a channel (reconciles the live rows); `null` while the server lacks the endpoint. */
    activeRuns(orgId: string, channelId: string): Promise<ActiveRun[] | null>;
    /** The questions agents asked other agents from a conversation, latest first; `[]` while the server lacks it. */
    consultations(orgId: string, channelId: string): Promise<RunConsultation[]>;
    /** One of those questions opened: what the two agents said for it (read only); `null` once it's gone. */
    /** `whole`: with the other questions between the two agents asked from this conversation. */
    consultation(
      orgId: string,
      channelId: string,
      consultationId: string,
      whole?: boolean,
    ): Promise<ConsultationConversation | null>;
    /** This month's usage per agent; `null` without the `view_usage` permission. */
    usage(orgId: string): Promise<AgentUsage[] | null>;
  };
  /** Bringing agents and what's around them from another app or another agentes.chat (ADR 0055); admins. */
  imports: {
    /** The plan of a bundle (`dryRun`), or the picked items applied: either way every item with its action. */
    apply(orgId: string, input: ImportInput): Promise<ImportPlan>;
    /** What this workspace brought from other apps, by source package (admins). */
    sources(orgId: string): Promise<ImportedSource[]>;
    /**
     * One of an imported agent's files into its folder in the Drive (multipart, ≤ 256 MB). A name already in the
     * folder is never overwritten (`exists`); a credential store is refused (`import.secret_file`).
     */
    copyFile(orgId: string, input: ImportFileInput): Promise<ImportedFile>;
    /**
     * This workspace as a zip (its bundle, the wiki and the Drive): asks whether it can be downloaded (429
     * `rate_limited`) and gives the address that does.
     */
    exportZip(orgId: string): Promise<{ url: string; name: string }>;
    /** Same-origin URL that downloads this workspace as a bundle (`.json`), with no wiki and no files. */
    exportUrl(orgId: string): string;
  };
  /**
   * The first agents my own AI proposed (ADR 0264): sent through `propose_first_agents` or pasted, one picked into an
   * agent. All of it works while the workspace waits for its first plan.
   */
  firstAgents: {
    /** My newest proposal here, or null. */
    latest(orgId: string): Promise<FirstAgents | null>;
    /** An AI's answer pasted ("Sem conector? Cole a resposta"): 400 `first_agents.invalid` says what is wrong. */
    paste(orgId: string, input: FirstAgentsInput): Promise<FirstAgents>;
    /**
     * "Criar o …": the option at `index` becomes one agent; again, the same one. `replace`: the onboarding's first agent
     * made a moment ago, archived. 403 `create_agents_required`.
     */
    pick(orgId: string, proposalId: string, index: number, replace?: string | null): Promise<FirstAgentPicked>;
    /** My first agent from an area of the onboarding, its first delivery kept. 403 `create_agents_required`. */
    start(orgId: string, input: FirstAgentStartInput): Promise<FirstAgentPicked>;
    /**
     * An agent my import on the onboarding brought becomes my first agent, in the place of `replace`. 409
     * `first_agents.kept` while another first agent of mine is kept and `replace` doesn't name it.
     */
    adopt(orgId: string, input: FirstAgentAdoptInput): Promise<FirstAgentPicked>;
    /** The other agents my import on the onboarding left for later, with the export as read, or null. */
    rest(orgId: string): Promise<FirstAgentRest | null>;
    /** Lets them go: brought by my first agent's checklist, or turned down. */
    dropRest(orgId: string): Promise<void>;
    /** My first delivery here, or null. */
    delivery(orgId: string): Promise<FirstDeliveryRow | null>;
    /**
     * Arms my first delivery as I leave the agent's step ("Continuar"): that agent's keeps its area and task; another
     * agent of this workspace (one brought from another app) takes its place.
     */
    keepDelivery(orgId: string, agentId: string): Promise<FirstDeliveryRow>;
  };
  chat: {
    channels(orgId: string): Promise<Channel[]>;
    /** `members` join right after you; another person among them has its agents answer in threads (ADR 0214). */
    createChannel(
      orgId: string,
      input: ChannelInput & {
        name: string;
        groupId?: string | null;
        members?: ({ userId: string } | { agentId: string })[];
        /** A voice channel (ADR 0297). */
        voice?: boolean;
      },
    ): Promise<Channel>;
    /** Into sector `groupId` (null: none, ADR 0240), before `beforeChannelId` or at the end. */
    place(
      orgId: string,
      channelId: string,
      input: { groupId: string | null; beforeChannelId?: string | null },
    ): Promise<void>;
    join(orgId: string, channelId: string): Promise<void>;
    /** Out of a channel I'm in. The last person out of a private channel archives it. Never #general. */
    leave(orgId: string, channelId: string): Promise<void>;
    /** A `#channel` link's card; 404 for a channel I can't see (private and not mine). Archived ones too. */
    card(orgId: string, channelId: string): Promise<ChannelCard>;
    /** A pasted message link's pill; 404 for a message I can't see (a private channel's, a DM I'm not in). */
    messageCard(orgId: string, messageId: string): Promise<MessageCard>;
    /** What an internal id in a text names, as its pill; 404 for anything I can't see or that isn't ours. */
    idRef(orgId: string, id: string): Promise<IdRef>;
    update(orgId: string, channelId: string, input: ChannelInput & { name?: string }): Promise<Channel>;
    /** Creator or admin: the channel leaves everyone's list (its messages are kept). */
    archive(orgId: string, channelId: string): Promise<void>;
    /** An archived channel back as it was (its creator or who manages channels). */
    unarchive(orgId: string, channelId: string): Promise<void>;
    /**
     * "Duplicar canal" (who manages it): a new channel with its settings, people and agents, never its messages.
     * `left`: members or exceptions the viewer may not place, kept out of the copy.
     */
    duplicate(orgId: string, channelId: string): Promise<{ channel: Channel; left: number }>;
    /** The archived channels the viewer may bring back, the latest first. */
    archived(orgId: string): Promise<ArchivedChannel[]>;
    /** Owners and admins, never #general: the channel and what it held go for good. `name`: typed to confirm. */
    deleteChannel(orgId: string, channelId: string, name: string): Promise<void>;
    /** Members with names; agents carry `autoReply`. */
    roster(orgId: string, channelId: string): Promise<RosterMember[]>;
    members(orgId: string, channelId: string): Promise<ChannelMember[]>;
    addMember(orgId: string, channelId: string, member: { userId: string } | { agentId: string }): Promise<void>;
    removeMember(orgId: string, channelId: string, member: { userId: string } | { agentId: string }): Promise<void>;
    /** "Quando responde" for an agent in this channel (its creator, an admin or the agent's owner). */
    setAutoReply(orgId: string, channelId: string, agentId: string, autoReply: boolean): Promise<void>;
    /** The channel's exceptions (ADR 0134), for who manages it. */
    permissions(orgId: string, channelId: string): Promise<ChannelOverride[]>;
    /** Sets one exception; empty `allow` and `deny` remove it (null). */
    setPermission(orgId: string, channelId: string, override: ChannelOverride): Promise<ChannelOverride | null>;
    messages(
      orgId: string,
      channelId: string,
      options?: {
        threadId?: string;
        before?: string;
        after?: string;
        around?: string;
        limit?: number;
        /** Also what the page's cards show (`include=cards`), handed here before the messages return. */
        onCards?: (cards: MessageCards) => void;
      },
    ): Promise<Message[]>;
    post(
      orgId: string,
      channelId: string,
      input: {
        body: string;
        threadId?: string | null;
        clientId?: string;
        /** Quote reply: the message this one answers (the server stores `meta.replyTo`). */
        replyTo?: string;
        /** Uploaded files (artifact ids): the server stores `meta.artifacts`. */
        attachments?: string[];
        /** Sent from the thread panel ("Responder"), with `threadId`: the thread gets `openedByReplyAt`. */
        openThread?: boolean;
        /** Agents `body` names that aren't in the channel, to answer this one message without joining it. */
        askOnce?: string[];
        /** "Parar e mandar": an agent working here stops its current step and reads this now. */
        steer?: "now";
        /**
         * A GIF or a sticker (ADR 0091): `body` may then be empty. The server stores `meta.media`. 422
         * `message.media_off` (GIFs or stickers off here) or `message.media_not_found`.
         */
        media?: PostMedia;
        /**
         * In a live file's conversation (ADR 0199): what the person had selected in the file (the composer's quote
         * bar). The server adds the file's kind and title and stores `meta.liveRef`; 400 `message.live_ref` for
         * another file or another conversation.
         */
        liveRef?: LiveRefInput;
        /** "Citar": the passages quoted in `body`, in order, each with its message or file. Stored as `meta.quotes`. */
        quotes?: { text: string; messageId?: string; artifactId?: string }[];
        /**
         * "Encaminhar" (ADR 0337): a message I can read, passed on here with `body` as my comment (may be empty). The
         * server stores `meta.forwarded` and brings its files. 404 `message.forward_not_found`, 403
         * `message.forward_confidential`, 400 `message.forward_nothing`.
         */
        forward?: string;
        /** Coding sessions of mine `body` names as `#handle`. The server stores the ones it links in `meta.codingRefs`. */
        codingRefs?: { handle: string; connectionId: string; sessionId: string }[];
        /** An app or an agent worded `body`, even in part, and I sent it with a button (`UNTYPED`). */
        untyped?: true;
      },
    ): Promise<Message>;
    /** Changes the words of a message I wrote. 409 `message.not_editable`: a voice message, a card's answer… */
    editMessage(orgId: string, messageId: string, body: string): Promise<Message>;
    /** Deletes a message I wrote; `restoreMessage` brings it back for 30 days. */
    deleteMessage(orgId: string, messageId: string): Promise<void>;
    /** Undo of `deleteMessage`. 404 `message.erased` once its words were erased. */
    restoreMessage(orgId: string, messageId: string): Promise<Message>;
    /** What a message said: its words now first, then each earlier one, newest first. */
    messageVersions(orgId: string, messageId: string): Promise<MessageVersion[]>;
    reactions(orgId: string, messageId: string): Promise<ReactionCount[]>;
    react(orgId: string, messageId: string, reaction: string): Promise<ReactionCount[]>;
    unreact(orgId: string, messageId: string, reaction: string): Promise<ReactionCount[]>;
    /** Corrects an agent's reply: it becomes a lesson for that agent. */
    correct(orgId: string, messageId: string, body: string): Promise<void>;
    /**
     * The conversation, or one thread of it, summed up for me alone: nothing is posted or stored. `text` is Markdown;
     * `agentId` is the agent to show it from (null: none here I may talk to). 409 `summary.no_model` (its
     * `params.agentId` is that agent, to ask them instead) or `summary.nothing`; 5 a minute.
     */
    summary(orgId: string, channelId: string, threadId?: string): Promise<{ text: string; agentId: string | null }>;
    /**
     * "Responder agora" once an AI is connected: the agent answers what it couldn't. `messageId` is its
     * no-AI card or the person's message. 409 `ai.still_missing` while there's still no AI.
     */
    answerNow(orgId: string, messageId: string): Promise<{ runs: { agentId: string; runId: string }[] }>;
    /** The returns agents set in a conversation, still to come, the soonest first (`[]` while the server lacks it). */
    followUps(orgId: string, channelId: string): Promise<PendingReturn[]>;
    /**
     * Cancels a return (`messageId`, its line): the person it is for, the agent's owner or an admin (403
     * `follow_up.not_yours` otherwise); 409 `follow_up.not_pending` once it came.
     */
    cancelFollowUp(orgId: string, messageId: string): Promise<void>;
    /**
     * "Pedir resposta" on a GitHub notice of someone the agent doesn't answer (`messageId`): the agent answers them
     * there, with this person behind it. 409 `github_event.answered` once someone asked.
     */
    answerGitHub(orgId: string, messageId: string): Promise<void>;
  };

  approvals: {
    list(
      orgId: string,
      filter?: { status?: "pending" | "decided"; agentId?: string; messageId?: string },
    ): Promise<Approval[]>;
    get(orgId: string, approvalId: string): Promise<Approval>;
    /** `always`: also approve this kind for good (409 `approval.always_unavailable` where it isn't offered). */
    /** `via`: the right hand's approvals card it was decided from (the audit's "via", ADR 0137 §4). */
    /** `always`: "Aprovar sempre"; `"everyone"`, on a plan ask (`answer_with_plan`): its plan answers everyone. */
    approve(
      orgId: string,
      approvalId: string,
      reason?: string,
      always?: boolean | "everyone",
      via?: string,
      /** The person was shown the whole of it: a request that is `readFirst` takes it (else 409 `approval.read_first`). */
      read?: boolean,
    ): Promise<Approval>;
    refuse(orgId: string, approvalId: string, reason?: string, via?: string): Promise<Approval>;
    /** Withdraws an action approved ahead before its time: its routine's run won't do it. */
    cancel(orgId: string, approvalId: string): Promise<Approval>;
    /** "Rodar este agora": an approved action waiting for other runs' requests runs at once. */
    runNow(orgId: string, approvalId: string): Promise<Approval>;
    /**
     * A card's "Aprovar tudo" / "Agora não para todos": exactly these ids; `skipped` the ones not decided. With
     * `only: "routine"` the server decides the ones it calls routine (`Approval.routine`) and skips the rest.
     */
    decideMany(
      orgId: string,
      input: { ids: string[]; decision: "approve" | "refuse"; reason?: string; via?: string; only?: "routine" },
    ): Promise<{ approvals: Approval[]; skipped: string[] }>;
    /** What the agent runs without asking ("Aprovar sempre"), oldest first. */
    rules(orgId: string, agentId: string): Promise<ApprovalRule[]>;
    /** Approves a connected app's tool for good before it asks (`AccessTool.rule`); what already waits stays. */
    addRule(orgId: string, agentId: string, input: { connectionId: string; tool: string }): Promise<void>;
    /** The agent asks again for that kind (admins, the agent's owner, a personal connection's person). */
    removeRule(orgId: string, agentId: string, ruleId: string): Promise<void>;
    /** Who approves for me, and whom I approve for (ADR 0139). */
    covers(orgId: string): Promise<ApprovalCovers>;
    setCover(orgId: string, input: ApprovalCoverInput): Promise<ApprovalCovers>;
    /** Ends `userId`'s cover: mine, the one I give them ("Não quero cobrir"), or any as an admin. */
    endCover(orgId: string, userId: string): Promise<void>;
    /** What the right hand may approve for me (ADR 0139 §2). */
    rightHand(orgId: string): Promise<RightHandApprovals>;
    setRightHand(orgId: string, input: RightHandApprovalsInput): Promise<RightHandApprovals>;
    /** Desfazer, for 24 hours: a new agent is archived, settings go back. */
    undoRightHand(orgId: string, decisionId: string): Promise<void>;
  };
  connectors: {
    /** Connectors agentes.chat knows, with their scopes, plus the built-in scopes. */
    catalog(): Promise<ConnectorCatalog>;
    /** Connector tools' names in `locale` by their catalog keys (`toolKey`); a key left out keeps its English words. */
    toolLabels(orgId: string, locale: string, keys: string[]): Promise<Record<string, string>>;
    /** The team's connections and the person's own (no secrets). `others`: also everyone else's personal ones (who manages connectors gets them, as read-only rows). */
    list(orgId: string, options?: { others?: boolean }): Promise<Connection[]>;
    /**
     * `personal`: the person's own connection, which any member adds. `serverUrl`: a git host at an address of one's
     * own (a company's GitLab, a git server). `initialAgentIds`: the agents a first connection is for, none when
     * absent.
     */
    connectWithKey(
      orgId: string,
      input: {
        connector: string;
        apiKey: string;
        label?: string;
        personal?: boolean;
        serverUrl?: string;
        initialAgentIds?: string[];
      },
    ): Promise<Connection>;
    /**
     * Returns the provider URL to open; the server redirects back to `returnTo`. `personal`: the person's own.
     * `viaComputer`: an MCP sign-in returns through the person's desktop app (ADR 0299); the answer says when it does.
     * `initialAgentIds`: as in `connectWithKey`.
     */
    startOAuth(
      orgId: string,
      connector: string,
      input: { returnTo: string; personal?: boolean; viaComputer?: boolean; initialAgentIds?: string[] },
    ): Promise<OAuthStart>;
    /**
     * The desktop app's window listens for a sign-in through the computer (`connector.relay.arm`) on `device`, or its
     * port is taken there (`busy`). 404 `connector.relay_gone`: it isn't the person's, or it ended.
     */
    relayReady(input: { pendingId: string; device: string; deviceId: string; busy?: true }): Promise<void>;
    /** "Open on {{device}}": the desktop app that answered `deviceId` opens this sign-in's page in its browser. */
    relayOpen(orgId: string, input: { pendingId: string; authorizeUrl: string; deviceId: string }): Promise<void>;
    /** The person's desktop apps are told of the sign-in again: one opened or installed since it started answers. */
    relayArm(orgId: string, pendingId: string): Promise<void>;
    /** The workspace's Composio calls this month and its cap (any member). */
    composioUsage(orgId: string): Promise<ComposioUsage>;
    /**
     * The phone app (`returnTo: APP_OAUTH_RETURN`) or the desktop app's window (`desktop:` + a path) finishes an
     * authorization it started with the `state` and `code` the callback handed back to it. `returnTo`: the path
     * a desktop authorization lands on. Also a sign-in through the computer whose address the person pasted
     * (`parseRelayReturn`), with its `iss`.
     */
    completeOAuth(
      orgId: string,
      input: { state: string; code: string; iss?: string },
    ): Promise<{
      /** Absent for `meeting-google` (`meetingGoogle`), which makes no connection. */
      connectionId?: string;
      connector: string;
      /** Absent from an older server. */
      outcome?: ConnectOutcome;
      returnTo?: string;
    }>;
    /**
     * Renames a connection, any kind (the team's by admins, a personal one by its person); its tools keep their names.
     * 409 `connector.label_taken`.
     */
    rename(orgId: string, connectionId: string, label: string): Promise<Connection>;
    /** Moves the person's own connection to the team (they must manage connectors). 409: the team already has it. */
    moveToTeam(orgId: string, connectionId: string): Promise<Connection>;
    /**
     * "Tirar de um agente": every grant the agent has on the connection goes (its person, who manages connectors or
     * agents, or the agent's owner). Any kind of connection, a mailbox aside.
     */
    takeOffAgent(orgId: string, connectionId: string, agentId: string): Promise<void>;
    disconnect(orgId: string, connectionId: string): Promise<void>;
  };
  githubApp: {
    /** Whether this server can install the GitHub App, the organization's installations, and the server's app. */
    info(orgId: string): Promise<GitHubAppInfo>;
    /**
     * Returns GitHub's install URL; GitHub sends the person back to `returnTo` (`APP_OAUTH_RETURN` from the phone).
     * `initialAgentIds`: as in `connectWithKey`.
     */
    install(orgId: string, returnTo: string, initialAgentIds?: string[]): Promise<string>;
    /**
     * Finishes an install the phone started, with what GitHub handed back to the app. `connectionId`: the GitHub
     * connection it made, whose agents are still to be picked; null (or absent, an older server) when it made none.
     */
    complete(
      orgId: string,
      input: { state: string; code: string; installationId: number },
    ): Promise<{ installation: GitHubAppInstallation; connectionId?: string | null }>;
    /** Unbinds an installation and uninstalls the app from that GitHub account; `uninstalled` false: GitHub didn't. */
    remove(orgId: string, id: string): Promise<{ uninstalled: boolean }>;
    /**
     * The server's owner: this server's page that sends the manifest to GitHub, to open. `handover`: it opens in a
     * browser without this session (the desktop app, the phone), so it carries a one-time sign-in.
     */
    startManifest(returnTo: string, handover?: boolean, owner?: { org?: string; name?: string }): Promise<string>;
    /** This server's page that sends the person to GitHub to link their GitHub account through the app. */
    startLink(returnTo: string, handover?: boolean): Promise<string>;
    /** "This wasn't me" from the "linked" email, by its token; works signed out. */
    undoLink(token: string): Promise<{ unlinked: boolean; login: string }>;
    /** The server's owner: removes the app made from Settings. */
    removeSettings(): Promise<GitHubAppSetup>;
    /** The server's owner: this server's callback URL was added in the app's settings on GitHub. */
    addCallback(): Promise<GitHubAppSetup>;
    /** Repositories the organization's GitHub reaches, by account. */
    repositories(orgId: string): Promise<GitHubRepositories>;
    /** The organizations the GitHub connection reaches now, and GitHub's page to grant more (admins). */
    access(orgId: string): Promise<GitHubOrgAccess>;
  };
  search: {
    query(
      orgId: string,
      input: { q: string; kinds?: SearchKind[]; limit?: number; filters?: SearchFilterInput },
    ): Promise<SearchHit[]>;
  };
  sandbox: {
    /** Which computer the agent uses. */
    computer(orgId: string, agentId: string): Promise<AgentComputer>;
    /** Which computer the agent uses: a connected machine, or `null` for none. */
    setTarget(orgId: string, agentId: string, machineId: string | null): Promise<ComputerTarget>;
    /** Adding takes whoever connected the agent's computer; removing, anyone who manages the agent. */
    setOwnMcp(orgId: string, agentId: string, change: AgentOwnMcpChange | boolean): Promise<AgentOwnMcp>;
  };
  /** Bring your own devices: computers people connect and the phones they reach, as agents' targets. */
  devices: {
    list(orgId: string): Promise<DevicesList>;
    /** A server older than `input` ignores it: the browser then joins with no agent. */
    pairBrowser(orgId: string, input?: BrowserPairingInput): Promise<BrowserPairing>;
    updateBrowser(
      orgId: string,
      id: string,
      input: { name?: string; agentIds?: string[]; machineId?: string | null },
    ): Promise<void>;
    removeBrowser(orgId: string, id: string): Promise<void>;
    updateComputer(orgId: string, machineId: string, input: ComputerDeviceInput): Promise<ComputerDevice>;
    /** Admins: people's computers may help when the workspace's is full or away, or none may. */
    setHelp(orgId: string, on: boolean): Promise<{ on: boolean }>;
    removeComputer(orgId: string, machineId: string): Promise<void>;
    updatePhone(orgId: string, phoneId: string, input: PhoneDeviceInput): Promise<PhoneDevice>;
    /** Forgets it; it comes back if its host sees it again. */
    forgetPhone(orgId: string, phoneId: string): Promise<void>;
    /** Takes the phone back from the agent using it. */
    stopPhone(orgId: string, phoneId: string): Promise<void>;
    /** Starts (`on`) or shuts down a simulator or an emulator on its computer. */
    powerPhone(orgId: string, phoneId: string, on: boolean): Promise<void>;
    createLink(orgId: string, kind: "server" | "computer"): Promise<ConnectLink>;
    link(orgId: string, linkId: string): Promise<ConnectLinkState>;
    approveRequest(
      orgId: string,
      requestId: string,
      input: { name?: string; audience?: DeviceAudience },
    ): Promise<{ machineId: string }>;
    denyRequest(orgId: string, requestId: string): Promise<void>;
    decideAccess(orgId: string, requestId: string, decision: "once" | "always" | "no"): Promise<void>;
    deviceWait(orgId: string, runId: string, action: "retry" | "stop"): Promise<void>;
    /** Pairs an Android phone with the computer over Wi-Fi: the QR way, or the six-digit `code` and its `address`. */
    startWifiPairing(
      orgId: string,
      machineId: string,
      input: { address?: string; code?: string },
    ): Promise<WifiPairing>;
    wifiPairing(orgId: string, machineId: string, pairingId: string): Promise<WifiPairing>;
    cancelWifiPairing(orgId: string, machineId: string, pairingId: string): Promise<void>;
    /**
     * Asks the computer to also look for a plugged phone it has no driver for, which adb never lists (Windows), or a
     * Mac to read its iPhones again now (answered once the new list is in).
     */
    lookForPhones(orgId: string, machineId: string): Promise<void>;
    /** The iPhones on this Mac's Wi-Fi that trust it and aren't used yet (its owner or an admin). */
    wifiIphones(orgId: string, machineId: string): Promise<WifiIphones>;
    /** Uses that iPhone over Wi-Fi from now on; forgetting the phone stops it. */
    pickIphoneOverWifi(orgId: string, machineId: string, serial: string): Promise<WifiIphones>;
    /** Fixes the Mac's Xcode (its owner or an admin); `select` asks for the Mac's password on the Mac. */
    startXcodeFix(orgId: string, machineId: string, kind: "select" | "update"): Promise<XcodeFixView>;
    xcodeFix(orgId: string, machineId: string): Promise<XcodeFixView>;
    cancelXcodeFix(orgId: string, machineId: string): Promise<XcodeFixView>;
    /** Opens Xcode on the Mac (its owner or an admin): it shows Developer Mode on a plugged iPhone. */
    openXcode(orgId: string, machineId: string): Promise<{ opened: boolean }>;
    /** Repairs a real iPhone's test helper on its Mac (the Mac's owner or an admin): stopped, rebuilt and checked. */
    repairIphone(orgId: string, phoneId: string): Promise<IphoneRepairView>;
  };
  /** Connected computers (ADR 0025): machines running `agentes-runner`. */
  machines: {
    list(orgId: string): Promise<Machine[]>;
    rename(orgId: string, machineId: string, name: string): Promise<{ id: string; name: string }>;
    /** Revokes its token and disconnects the runner at once; agents on it are left with no computer. */
    remove(orgId: string, machineId: string): Promise<void>;
    /** The server's own computer in this organization; null when the server has none or doesn't serve it. */
    host(orgId: string): Promise<HostComputer | null>;
    /** Uses the server's computer again (admins); `remove` is how it stops. */
    hostOn(orgId: string): Promise<HostComputer>;
    /** ADR 0056 §10: whether the workspace gets its own computer, and how far it is (every member). */
    computerSetup(orgId: string): Promise<ComputerSetup>;
    /** Where the viewer's own right hand works, and the computers of theirs it may move to (ADR 0175). */
    rightHandPlace(orgId: string): Promise<RightHandPlace>;
    /** Puts the viewer's own right hand on a computer they connected, or with null on the workspace's. */
    setRightHandPlace(orgId: string, machineId: string | null): Promise<RightHandPlace>;
    /**
     * ADR 0036 §5, the device flow: the computer made the code; the person sees it here
     * (`machine.device_not_found` once expired, used or unknown).
     */
    device(userCode: string): Promise<DeviceRequest>;
    /** Connects it to the organization (201, the new machine). */
    confirmDevice(orgId: string, userCode: string, input: { name?: string }): Promise<Machine>;
    /** "Não fui eu": the computer gets `access_denied`. */
    denyDevice(userCode: string): Promise<void>;
    /** ADR 0036 §8: the site only takes away (a folder, for everyone or one agent; a tool). The new access. */
    reduceAccess(orgId: string, machineId: string, input: MachineAccessReduce): Promise<MachineAccess>;
    /** Only the person who paired it: turns `tool` on there (the computer says so, with Undo). The new access. */
    allowTool(orgId: string, machineId: string, tool: MachineTool): Promise<MachineAccess>;
    /** Anyone else: asks whoever paired it to turn `tool` on (an inbox row with the same button). */
    askTool(orgId: string, machineId: string, tool: MachineTool): Promise<void>;
    /** Admins or whoever paired it: no to a folder an agent waits for there (never a yes). The request's outcome. */
    refuseFolder(orgId: string, machineId: string, requestId: string): Promise<{ status: string }>;
    /**
     * Admins or whoever paired it: asks the agentes.chat app there for a folder, picked by the person at the computer,
     * for one agent or all (`agentId` absent); with `requestId`, an agent's pending request is shown there again.
     */
    askFolder(orgId: string, machineId: string, input: { agentId?: string; requestId?: string }): Promise<void>;
    /** Its PATH read again and its coding CLIs looked for now ("Já instalei, verificar de novo"). */
    checkClis(orgId: string, machineId: string): Promise<void>;
    /** ADR 0228 §6: "Try again" on a CLI's fetch; where it stands now. */
    fetchCli(orgId: string, machineId: string, cli: string): Promise<{ fetch: CliFetch | null }>;
    /** Only the person who paired it: installs `tool` there, or where that install stands, or stops it. */
    cliInstall(
      orgId: string,
      machineId: string,
      tool: InstallableCli,
      action: "start" | "status" | "cancel",
    ): Promise<{ install: CliInstall | null }>;
    /** Anyone else: asks whoever paired it to install `tool` (an inbox row with the install button). */
    askCliInstall(orgId: string, machineId: string, tool: InstallableCli): Promise<void>;
    /** Pauses it (`until` null: until resumed) or resumes it (`resume`); the pause as it stands then. */
    setPause(
      orgId: string,
      machineId: string,
      input: { until: string | null } | "resume",
    ): Promise<MachinePause | null>;
    /** ADR 0036 §9: the newest desktop app build; `null` when there is none (404). */
    desktopLatest(target: string, arch: string): Promise<DesktopRelease | null>;
    /** Offline computers that agents wait for, and where they could move. */
    outages(orgId: string): Promise<MachineOutages>;
    /** A computer's line: the turns working on it and the runs waiting for room, in order. */
    queue(orgId: string, machineId: string): Promise<ComputerQueue>;
    /** Moves waiting agents off an offline computer (their waiting runs follow where they can). */
    moveAgents(orgId: string, machineId: string, input: MoveAgentsInput): Promise<MoveAgentsResult>;
    /**
     * ADR 0041 §2: the computer starts the provider's own sign-in. `accountId`: sign in again to that account
     * of the viewer's; `email` (Claude): which account, as the CLI's hint; `provider`: a coding plan's key.
     */
    beginAccountLogin(
      orgId: string,
      machineId: string,
      kind: MachineAccountKind,
      options?: { accountId?: string; email?: string; provider?: string },
    ): Promise<AccountLoginStart>;
    /** Claude Code: the code Claude showed (or a plan's key), sealed in the browser to the computer's key (`sealSecret`). */
    sendAccountCode(orgId: string, machineId: string, loginId: string, box: SecretBox): Promise<void>;
    accountLogin(orgId: string, machineId: string, loginId: string): Promise<AccountLoginStatus>;
    /** Gives up on a sign-in (Voltar, the dialog closed): the computer stops it. */
    cancelAccountLogin(orgId: string, machineId: string, loginId: string): Promise<void>;
    /** An accounts screen opened: the viewer's plans look their usage up again (it arrives as `machine.updated`). */
    refreshAccountUsage(orgId: string): Promise<void>;
    /** "Contas de IA": the viewer's accounts on every computer, and where they can add one. */
    aiAccounts(orgId: string): Promise<AiAccounts>;
    /**
     * "Tirar de volta" (ADR 0059 §3): the viewer's plan leaves an agent someone else gave it to (`agentId`), or every
     * such agent.
     */
    takeBackPlan(orgId: string, accountId: string, agentId?: string): Promise<{ agentIds: string[] }>;
    /**
     * An account's "Agentes": takes these agents off it, each where it would go were the account removed (`preview`:
     * where, nothing changed).
     */
    releaseAccountAgents(
      orgId: string,
      accountId: string,
      agentIds: readonly string[],
      preview?: boolean,
    ): Promise<{ results: AccountReleaseResult[] }>;
    /** Who the viewer's plan thinks for (ADR 0059 §3): everyone in the workspace, or only them. */
    setAccountServes(
      orgId: string,
      accountId: string,
      serves: PlanServes,
    ): Promise<{ serves: PlanServes; agentIds: string[] }>;
    /**
     * A ChatGPT plan's agents go on into its credits once its windows are full (its owner only), off by default:
     * `accountId` an AI account, `machineId` a computer's own sign-in.
     */
    setPlanCredits(
      orgId: string,
      target: { accountId: string } | { machineId: string },
      on: boolean,
    ): Promise<{ on: boolean }>;
    /**
     * "Ordem de uso" (ADR 0041 §6): every computer's Claude and ChatGPT accounts in their order, by computer and kind,
     * and the API-key switch under it (absent: an older server).
     */
    accountOrder(
      orgId: string,
    ): Promise<{ groups: AccountOrderGroup[]; keyFallback?: boolean; canConfigure?: boolean }>;
    /**
     * An account's Gerenciar, Usar em agentes and Atender todos (only those given change): `manage` its owner, `use`
     * whoever manages it, `reply` its owner or an admin (`account.permission_forbidden`). `agentIds`: agents moved off it.
     */
    setAccountPermissions(
      orgId: string,
      accountId: string,
      input: Partial<AccountPermissions>,
    ): Promise<{ permissions: AccountPermissions; agentIds: string[] }>;
    /** "Continuar com a chave de API quando todos os planos estiverem no limite" (admins). */
    setKeyFallback(orgId: string, on: boolean): Promise<{ on: boolean }>;
    /** Moves the account to `index` (0 first) in its order: its owner or an admin (`account.order_forbidden`). */
    moveAccountInOrder(orgId: string, accountId: string, index: number): Promise<AccountOrderGroup>;
    /** Its owner names it (1 to 40 characters). */
    renameAccount(orgId: string, machineId: string, accountId: string, label: string): Promise<MachineAccount>;
    /** Whoever manages it lifts its provider's hold (`MachineAccount.hold`): the next turn tries it again. */
    retryAccount(orgId: string, machineId: string, accountId: string): Promise<MachineAccount>;
    /** Its owner (or whoever connected the computer) disconnects it; the computer signs it out and deletes it. */
    removeAccount(orgId: string, machineId: string, accountId: string): Promise<void>;
    /**
     * Its owner keeps the other account a sign-in again came back as (`signedInAs`) for its agents; refused with
     * `account.signed_in_as_gone` when the computer no longer has it signed in.
     */
    keepSignedInAccount(orgId: string, machineId: string, accountId: string, email: string): Promise<MachineAccount>;
  };
  skills: {
    /** The org library. */
    list(orgId: string): Promise<Skill[]>;
    get(orgId: string, id: string): Promise<SkillDetail>;
    /** "Escrever". */
    create(orgId: string, input: SkillInput): Promise<SkillDetail>;
    /**
     * A GitHub link (a skill's folder or a file in it) or the folder as a zip in base64 (writes are JSON only). A link
     * or a zip holding several skills (a link: or any, with `list`) installs nothing and answers with them to pick from
     * (`importPicked`, `importPickedZip`), those that can't be installed apart. A private repository is read through the workspace's
     * GitHub, on the server. `forAgentId`: the agent whose card opened the install, which gets what installs turned on
     * when the installer may change its skills. `personal`: the person's own skill, which any member installs (from a
     * public repository unless they manage agents). `upload`: a zip's Cancel and how much of it has been sent.
     */
    import(
      orgId: string,
      input: (
        | { url: string; list?: boolean; forAgentId?: string }
        | { zipBase64: string }
        | { fileId: string; list?: boolean; forAgentId?: string }
      ) & { personal?: boolean },
      upload?: UploadOptions,
    ): Promise<SkillDetail | SkillPick>;
    /** Installs the skills picked among a link's choices (their `path`), on for `forAgentId` as `import` does. */
    importPicked(
      orgId: string,
      url: string,
      paths: string[],
      forAgentId?: string,
      personal?: boolean,
    ): Promise<SkillDetail[]>;
    /**
     * Installs the skills picked among the choices of a .zip sent in a conversation (`fileId`, a Drive file the card
     * of `offer_install_skill` names), on for `forAgentId` as `import` does.
     */
    importPickedFile(
      orgId: string,
      fileId: string,
      paths: string[],
      forAgentId?: string,
      personal?: boolean,
    ): Promise<SkillDetail[]>;
    /** Installs the skills picked among a .zip's choices (their `path`): the .zip is sent again, as `import` sent it. */
    importPickedZip(
      orgId: string,
      zipBase64: string,
      paths: string[],
      personal?: boolean,
      upload?: UploadOptions,
    ): Promise<SkillDetail[]>;
    update(orgId: string, id: string, patch: SkillPatch): Promise<SkillDetail>;
    /** Fetch the link again (`url` skills). */
    reimport(orgId: string, id: string): Promise<SkillDetail>;
    remove(orgId: string, id: string): Promise<void>;
    /** Every library skill with `enabled` for this agent. */
    forAgent(orgId: string, agentId: string): Promise<AgentSkill[]>;
    setForAgent(orgId: string, agentId: string, skills: { skillId: string; enabled: boolean }[]): Promise<AgentSkill[]>;
    /** Skills the agent made from its own how-tos, archived ones too (older servers: absent). */
    learned?(orgId: string, agentId: string): Promise<LearnedSkill[]>;
    /** Undo the agent's last change to its own skill. */
    revert?(orgId: string, id: string): Promise<SkillDetail>;
    /** Update it from its link: new text applies (undoable), files that run wait (older servers: absent). */
    updateFromSource?(orgId: string, id: string): Promise<SkillSourceUpdate>;
    /** Apply the waiting update as it was shown; if its link changed since, it waits again. */
    approveUpdate?(orgId: string, id: string): Promise<SkillSourceUpdate>;
    /** Refuse the waiting update. */
    dismissUpdate?(orgId: string, id: string): Promise<SkillDetail>;
    /** Undo `dismissUpdate`: the update it kept out waits again. */
    reopenUpdate?(orgId: string, id: string): Promise<SkillDetail>;
    /** Back to the version before its last update from its link. */
    undoUpdate?(orgId: string, id: string): Promise<SkillDetail>;
    /** Bring back a skill archived for disuse. */
    restore?(orgId: string, id: string): Promise<SkillDetail>;
    /** The workspace's skill settings (older servers: absent). */
    settings?(orgId: string): Promise<SkillSettings>;
    saveSettings?(orgId: string, input: SkillSettings): Promise<SkillSettings>;
    /** A skill written from a person's words (nothing saved), or that draft with a change. */
    draft?(orgId: string, input: SkillDraftInput): Promise<SkillDraft>;
    /** Saves a written skill and turns it on for the agents chosen. */
    saveDraft?(
      orgId: string,
      input: Omit<SkillDraft, "apps"> & { agentIds: string[]; personal?: boolean; defaultForNewAgents?: boolean },
    ): Promise<SkillDetail>;
    /** A change asked in words, written by Lodi and nothing saved: what to show as a diff before applying it. */
    propose?(orgId: string, id: string, words: string): Promise<SkillProposal>;
    /** New text as a new version, with undo; refused (`skill.changed_meanwhile`) when the skill moved past `version`. */
    saveText?(
      orgId: string,
      id: string,
      input: { description: string; body: string; version: number; words?: string },
    ): Promise<SkillDetail>;
    /** The library's skills that would help an agent, from its last week. */
    suggestions?(orgId: string, agentId: string): Promise<SkillSuggestion[]>;
    /** Whether the agent learns skills on its own. */
    learns?(orgId: string, agentId: string): Promise<boolean>;
    setLearns?(orgId: string, agentId: string, on: boolean): Promise<void>;
    /** Where the browser downloads the skill's folder as a .zip. */
    zipUrl?(orgId: string, id: string): string;
  };
  access: {
    /**
     * The agent's tool tree with each node's state. 404 while the backend doesn't have it. `others`: someone else's
     * personal connection the agent holds comes too, with no scopes (it can only be taken off).
     */
    get(orgId: string, agentId: string, options?: { others?: boolean }): Promise<AgentAccess>;
    /** Someone else's personal connection keeps what the agent holds unless `connectors[id]` is `false`. */
    set(orgId: string, agentId: string, input: AccessInput, options?: { others?: boolean }): Promise<AgentAccess>;
  };
  /** The GitHub repositories an agent may use, in order (`owner/name` or `owner/*`); empty = every repository. */
  repositories: {
    get(orgId: string, agentId: string): Promise<string[]>;
    set(orgId: string, agentId: string, repositories: string[]): Promise<string[]>;
    /** Where it merges with no approval card (`owner/name`). */
    merge(orgId: string, agentId: string): Promise<string[]>;
    setMerge(orgId: string, agentId: string, repositories: string[]): Promise<string[]>;
  };
  scopes: {
    get(orgId: string, agentId: string): Promise<ScopeGrant[]>;
    set(orgId: string, agentId: string, grants: ScopeGrant[]): Promise<ScopeGrant[]>;
  };

  memory: {
    /** `about: "me"`: only what came from the viewer, each with `from` (the message). */
    list(orgId: string, agentId: string, filter?: { about?: "me" }): Promise<Memory[]>;
    listAll(orgId: string): Promise<Memory[]>;
    /** Memória do time (ADR 0167): what people asked every agent to keep. */
    listTeam(orgId: string): Promise<Memory[]>;
    /** Tornar do time (ADR 0167): an agent's memory becomes the team's; its copies are archived. */
    makeTeam(orgId: string, memoryId: string): Promise<Memory>;
    /** "Forget all" on the right hand's Memory tab: what it learned from me on its own, for me alone. */
    forgetRightHandLearned(orgId: string): Promise<{ forgotten: number }>;
    /** Its text and its title (`summary`) together: a new text sent alone clears the title. */
    edit(orgId: string, memoryId: string, to: { text: string; title: string }): Promise<Memory>;
    setPinned(orgId: string, memoryId: string, pinned: boolean): Promise<Memory>;
    setArchived(orgId: string, memoryId: string, archived: boolean): Promise<Memory>;
    /** Confirmar (ADR 0167): trusted and verified, by who may edit it or the person who said it. */
    confirm(orgId: string, memoryId: string): Promise<Memory>;
    /** Undoes a change the agent made from the chat (`update.undo.path`). */
    revert(orgId: string, memoryId: string): Promise<void>;
    /** The agent's notebook: `shared` null for who doesn't edit the agent, `mine` what it noted in the viewer's DM. */
    notebook(orgId: string, agentId: string): Promise<{ shared: NotebookPage | null; mine: NotebookPage }>;
    saveNotebook(orgId: string, agentId: string, page: "shared" | "mine", content: string): Promise<NotebookPage>;
  };
  proposals: {
    /** The newest 200, pending ones first; with `ids`, only those (a chat card's rows). */
    list(orgId: string, filter?: { ids?: string[] }): Promise<Proposal[]>;
    accept(orgId: string, proposalId: string, finalText?: string): Promise<Proposal>;
    refuse(orgId: string, proposalId: string): Promise<Proposal>;
    /** "Pedir a um admin" (ADR 0137): the person who asked sends a row they can't decide to whoever may, once. */
    ask(orgId: string, proposalId: string): Promise<Proposal>;
    /** Undo on a change an agent applied (ADR 0219): 409 `proposal.changed` when it changed since. */
    undo(orgId: string, proposalId: string): Promise<Proposal>;
  };
  customConnectors: {
    /**
     * A brain page a run's search returned, read with the caller's own sign-in (a personal connection that lists
     * `<brain>__get_page`, on the search's server or on another holding its passage `chunkId`): `found: false` with
     * `no_connection` (none of theirs reaches the brain) or `not_readable` (theirs doesn't reach the page) otherwise.
     */
    readBrainPage(
      orgId: string,
      input: { serverId: string; brain: string; sourceId: string; slug: string; chunkId: number | null },
    ): Promise<BrainPageRead>;
    /** The team's servers and the person's own. `others`: also everyone else's personal ones (who manages connectors gets them, as read-only rows). */
    list(orgId: string, options?: { others?: boolean }): Promise<CustomServer[]>;
    /**
     * Connects to an https MCP server: a new account, or with `connectionId` a new sign-in for that one
     * ("Reconectar"). Without `apiKey` the server tries OAuth (discovery + dynamic client registration); if the
     * MCP server doesn't support it, answers `needs_key` (`reason: "not_approved"` when it only registers apps it
     * approved, with its refusal in `detail`). `headers` go with every request to the server (at most 10; a refused
     * one is a 400 `connector.header_*` whose params name it, `header` and `index`). Without a key, a server that
     * answers with them is connected by them alone; one that asks for a sign-in is refused
     * (`connector.headers_with_sign_in`). With `connectionId`: absent keeps the account's (a 400
     * `connector.headers_unreadable` when they can no longer be read), `[]` removes them, a list replaces them.
     */
    connect(
      orgId: string,
      input: {
        serverUrl: string;
        apiKey?: string;
        label?: string;
        returnTo: string;
        connectionId?: string;
        headers?: RequestHeader[];
        /** The person's own connection, which any member adds. */
        personal?: boolean;
        /** The agents a new account is for (none with an empty list); every one when absent. */
        initialAgentIds?: string[];
        /** Its sign-in returns through the person's desktop app (ADR 0299). */
        viaComputer?: boolean;
        /** A one-click server typed at an address of one's own: its catalog id, kept on the connection. */
        preset?: string;
      },
    ): Promise<CustomConnectStart>;
    /** Lists the server's tools again; new ones come in at the classifier's level. */
    refresh(orgId: string, serverId: string): Promise<CustomServer>;
    /**
     * Saves the label and the level of the tools given (one or all). `useInstructions`, when given: whether agents get
     * the server's own instructions.
     */
    saveTools(
      orgId: string,
      serverId: string,
      input: {
        label: string;
        tools: { name: string; access: ToolDecision; label: string; confirmed?: boolean }[];
        useInstructions?: boolean;
      },
    ): Promise<CustomServer>;
    disconnect(orgId: string, serverId: string): Promise<void>;
    /**
     * The workspace's own OAuth client for the server at this address, and the redirect URI to register (who manages
     * connectors). A 400 `connector.no_oauth` when the server doesn't sign in with OAuth, `connector.oauth_discovery`
     * when its OAuth details can't be read.
     */
    ownClient(orgId: string, serverUrl: string): Promise<OwnOAuthClient>;
    /**
     * Saves it: every sign-in at that authorization server uses it. The same `clientId` keeps the saved secret unless
     * one is sent; another one while accounts sign in with it is a 409 `connector.oauth_client_in_use`.
     */
    setOwnClient(
      orgId: string,
      input: { serverUrl: string; clientId: string; clientSecret?: string; scopes?: string },
    ): Promise<OwnOAuthClient>;
    /** Removes it; a 409 `connector.oauth_client_in_use` while accounts sign in with it. */
    removeOwnClient(orgId: string, issuer: string): Promise<void>;
  };
  dms: {
    /** My direct conversations, with unread counts. */
    list(orgId: string): Promise<DirectMessage[]>;
    /**
     * The DM channel with a person or an agent, created on first use; `dm`: it as the list has it (none from an older
     * server, or while it isn't in the list yet).
     */
    open(orgId: string, target: DmTarget): Promise<{ channelId: string; dm?: DirectMessage }>;
    /** Marks a channel or DM read up to now. */
    markRead(orgId: string, channelId: string): Promise<void>;
    /** Where the other people of a DM stopped reading ("Visto"); empty for any other channel. */
    reads(orgId: string, channelId: string): Promise<DmRead[]>;
  };
  questions: {
    /** Answers an agent's question with a choice or free text. */
    answer(orgId: string, questionId: string, input: { choice?: string; text?: string }): Promise<AgentQuestion>;
    /** Skips it: the agent goes on without an answer. */
    dismiss(orgId: string, questionId: string): Promise<AgentQuestion>;
    /** Shares the person's location once, for a location question (`kind: "location"`): the agent continues. */
    shareLocation(orgId: string, questionId: string, input: SharedLocationInput): Promise<AgentQuestion>;
  };
  /** Secrets agents ask for (ADR 0027): only the person asked answers; the value goes sealed. */
  secrets: {
    /** The request as it stands now (only the person asked): what a refused answer reads to end its card. */
    get(orgId: string, requestId: string): Promise<SecretRequest>;
    /** `username`: the account typed beside a site's password the agent named none for. */
    deliver(orgId: string, requestId: string, box: SecretBox, username?: string): Promise<SecretRequest>;
    /** What the person already keeps in the Vault that answers it. Optional so older fakes type-check. */
    saved?(orgId: string, requestId: string): Promise<SecretRequestSaved[]>;
    /** Shares one of `saved` with the agent that asked, which goes on with it. */
    share?(orgId: string, requestId: string, itemId: string): Promise<SecretRequest>;
    decline(orgId: string, requestId: string): Promise<SecretRequest>;
    /** Names on the agent's computers (its owner or an admin). */
    list(orgId: string, agentId: string): Promise<AgentSecret[]>;
    remove(orgId: string, agentId: string, name: string, machineId: string | null): Promise<void>;
    /**
     * "Save to the Vault" on the card (ADR 0144), after `deliver`: a site's password as a login, a variable as a
     * key. Only the person asked; 409 `vault.request_not_delivered`, 400 `vault.request_not_savable` (a file or a
     * code), 403 `vault.team_needs_permission`. Optional so older fakes type-check.
     */
    saveToVault?(orgId: string, requestId: string, input: SecretToVaultInput): Promise<VaultItem>;
    /** One of a request's `items`: kept in the Vault as the person's own, for the agent that asked, or skipped. */
    answerItem?(
      orgId: string,
      requestId: string,
      index: number,
      input: { value: string; username?: string } | { skip: true },
    ): Promise<SecretRequest>;
  };
  issues: {
    /** `projectId`: only that project's tasks, or `none` for the ones with no project. `idle`: only the idle ones. */
    list(orgId: string, filters?: { q?: string; projectId?: string; idle?: boolean }): Promise<Issue[]>;
    /** How many tasks nobody touched for a month, those past the list's cap too. */
    idleCount(orgId: string, projectId?: string): Promise<number>;
    get(orgId: string, number: number): Promise<Issue>;
    create(orgId: string, input: IssueInput): Promise<Issue>;
    update(orgId: string, id: string, patch: IssuePatch): Promise<Issue>;
    /** For good, with its steps and its conversation; what an agent is doing on it stops (`canDeleteIssue`). */
    delete(orgId: string, id: string): Promise<void>;
    setCriterion(orgId: string, id: string, criterionId: string, done: boolean): Promise<Issue>;
    /** "Mostrar para todos" (ADR 0121): a card from a conversation, shared with the whole workspace. */
    share(orgId: string, id: string): Promise<Issue>;
    /** Who sees it (ADR 0151): anyone who can edit it changes it. */
    setAudience(orgId: string, id: string, audience: AudienceChoice): Promise<Issue>;
    activity(orgId: string, id: string): Promise<IssueActivity[]>;
    comment(orgId: string, id: string, text: string, attachmentIds?: string[]): Promise<IssueActivity>;
    /** "Pedir à Ada para implementar": assigns the agent and starts its work in the task's conversation. */
    askAgent(orgId: string, id: string, agentId: string): Promise<Issue>;
    /** The task's conversation (made on first use): the thread the chat's routes read and post to (ADR 0145). */
    conversation(orgId: string, id: string): Promise<IssueConversationRef>;
    /** The board's columns, board order: by stage, then position. */
    columns(orgId: string): Promise<IssueColumn[]>;
    /** Adds a column to a stage (after `afterId` when it is in the same stage, else at the stage's end). */
    addColumn(
      orgId: string,
      input: { name: string; stage: IssueStatus; afterId?: string | null },
    ): Promise<IssueColumn[]>;
    /** Renames a column, or moves it inside its stage (`index`). */
    updateColumn(orgId: string, columnId: string, patch: { name?: string; index?: number }): Promise<IssueColumn[]>;
    /** Deletes a column; its tasks go to `moveTo`. A stage keeps at least one column. */
    deleteColumn(orgId: string, columnId: string, moveTo: string): Promise<IssueColumn[]>;
    projects(orgId: string): Promise<IssueProjects>;
    createProject(orgId: string, input: { name: string; color?: string }): Promise<IssueProject>;
    /** Rename, recolour, archive or bring back. */
    updateProject(
      orgId: string,
      projectId: string,
      patch: { name?: string; color?: string; archived?: boolean },
    ): Promise<IssueProjectRef>;
    /** Its tasks stay, with no project. */
    deleteProject(orgId: string, projectId: string): Promise<void>;
  };
  /** Threads (ADR 0029): the Threads page, a thread from a range, moving it, closing and archiving. */
  threads: {
    /** Threads you can see, most recent activity first (archived only with `tab: "archived"`). */
    list(orgId: string, filters?: ThreadFilters): Promise<ThreadPage>;
    /** A channel's threads (its "Threads (N)"). */
    inChannel(orgId: string, channelId: string, filters?: Omit<ThreadFilters, "channelId">): Promise<ThreadPage>;
    get(orgId: string, threadId: string): Promise<ThreadInfo>;
    /** "Criar thread a partir daqui": the range is its context; nothing moves. */
    create(orgId: string, input: ThreadCreateInput): Promise<ThreadInfo>;
    /** Rename, or change the range ("Ajustar trecho"). */
    update(orgId: string, threadId: string, patch: ThreadPatch): Promise<ThreadInfo>;
    /** Undo a thread made from a range, while nobody replied (`thread.has_replies`). */
    remove(orgId: string, threadId: string): Promise<void>;
    /** Tirar do canal / Devolver ao canal / Fechar / Reabrir / Arquivar / Desarquivar. */
    act(orgId: string, threadId: string, action: ThreadAction): Promise<ThreadInfo>;
  };
  /** Boards and widgets (ADR 0135). */
  dashboards: DashboardsApi;
  /** Spreadsheets, presentations and canvases edited together (ADR 0196), their pictures and Office previews. */
  live: LiveApi;
  /** Calls with agents (ADR 0297): voice channels, DM calls, the recap and the agents' voices. */
  calls: CallsApi;
  /** Code sessions (ADR 0215): a request in its own worktree on an agent's computer, with its conversation. */
  code: CodeApi;
  /** Missions (ADR 0029): long work by the agent's executor on a connected computer, in one thread. */
  missions: {
    /** Missions you can see (the Missões tab), most recently changed first, with the counts for the tabs. */
    list(orgId: string, query?: MissionListQuery): Promise<MissionList>;
    /** "Nova missão": agents that can run a mission for you. */
    eligibleAgents(orgId: string): Promise<MissionEligibleAgent[]>;
    /** "Ver saída": the last lines of a background task. */
    taskOutput(orgId: string, taskId: string, tail?: number): Promise<TaskOutput>;
    /** Pending requests to join (all for whoever answers them; else your own). */
    joinRequests(orgId: string, missionId: string): Promise<MissionJoinRequest[]>;
    /** "Pedir para participar". */
    requestJoin(orgId: string, missionId: string): Promise<MissionJoinRequest>;
    /** Aceitar (with a role) or Recusar. */
    decideJoin(
      orgId: string,
      missionId: string,
      userId: string,
      outcome: "accept" | "decline",
      role?: MissionParticipantRole,
    ): Promise<MissionJoinRequest>;
    /** `/mission <goal>` and "Nova missão": the executor plans it; a plan card follows. */
    create(orgId: string, input: MissionCreateInput): Promise<Mission>;
    get(orgId: string, missionId: string): Promise<Mission>;
    /** The mission of a thread (`mission.not_found` when it has none). */
    ofThread(orgId: string, threadId: string): Promise<Mission>;
    /** The background tasks of a thread, newest first (`machine.task` keeps them live). */
    threadTasks(orgId: string, threadId: string): Promise<MachineTask[]>;
    /** Começar (owner only), `/pause`, resume, `/stop` (cancels its running tasks and pauses). */
    control(orgId: string, missionId: string, action: MissionControl): Promise<Mission & { canceledTasks?: number }>;
    close(
      orgId: string,
      missionId: string,
      input: { outcome: "done" | "canceled"; saveToWiki?: boolean; note?: string; deleteBranch?: boolean },
    ): Promise<Mission>;
    /** "Tentar de novo" after preparing the mission's copy of the project failed. */
    retryWorktree(orgId: string, missionId: string): Promise<Mission>;
    /** "Mudar algo": to the executor's main session (queued when it can't hear now). */
    message(orgId: string, missionId: string, text: string): Promise<{ delivered: boolean; taskId?: string }>;
    participants(orgId: string, missionId: string): Promise<MissionParticipants>;
    setParticipant(
      orgId: string,
      missionId: string,
      userId: string,
      role: MissionParticipantRole,
      existing?: boolean,
    ): Promise<MissionParticipants>;
    removeParticipant(orgId: string, missionId: string, userId: string): Promise<void>;
    /** Hand it over; the computer doesn't move (`code: mission.needs_computer` when it pauses). */
    transfer(
      orgId: string,
      missionId: string,
      input: { userId: string; lendMachine?: boolean },
    ): Promise<Mission & { code?: string }>;
    /** Its owner points it at a computer they paired (new sessions start from the mission files). */
    setMachine(orgId: string, missionId: string, machineId: string, repoDir?: string): Promise<Mission>;
    /** Before Start, its owner switches who programs (the planning starts again). */
    setExecutor(orgId: string, missionId: string, executor: MissionExecutor): Promise<Mission>;
    /** Autonomia (owner or deciders; Revogar sets always). */
    setCommandApproval(
      orgId: string,
      missionId: string,
      commandApproval: CommandApproval,
    ): Promise<{ commandApproval: CommandApproval }>;
    /** "Configurações da missão": the allowed rules, the command stats, the agent's default. */
    settings(orgId: string, missionId: string): Promise<MissionSettings>;
    /** "Quem faz o trabalho": the brain and its model (the brain before Start, the model any time). */
    brain(orgId: string, missionId: string): Promise<MissionBrain>;
    setBrain(
      orgId: string,
      missionId: string,
      input: { brain?: BrainKind | null; model?: string | null },
    ): Promise<MissionBrain>;
    /** The × in "O que já foi liberado" (owner or deciders). */
    removeCommandRule(orgId: string, missionId: string, ruleId: string): Promise<{ rules: MissionCommandRule[] }>;
    /** "Retomar sozinho quando ele voltar" (owner or deciders). */
    setResumeTasks(orgId: string, missionId: string, resumeTasks: boolean): Promise<Mission>;
    /** "Usar como padrão": the autonomy the agent's next missions start with (its owner or an admin). */
    setAgentDefault(
      orgId: string,
      agentId: string,
      commandApproval: CommandApproval,
    ): Promise<{ commandApproval: CommandApproval }>;
    decisions(orgId: string, missionId: string): Promise<MissionDecision[]>;
    /** Commands the executor asked to run (its permission prompts), and the ones allowed for the whole mission. */
    commands(orgId: string, missionId: string): Promise<{ commands: MissionCommand[]; rules: string[] }>;
    /** Aprovar / Recusar / Aprovar sempre nesta missão. */
    decideCommand(
      orgId: string,
      missionId: string,
      commandId: string,
      decision: MissionCommandDecision,
    ): Promise<MissionCommand>;
    /** "Liberar e continuar": allow the commands a task was refused (one or several) and resume it once. */
    retryCommand(
      orgId: string,
      missionId: string,
      input: { taskId: string; command?: string; commands?: string[] },
    ): Promise<{ rules: string[]; delivered: boolean }>;
    /** Delivery cards, newest first. */
    deliveries(orgId: string, missionId: string): Promise<MissionDelivery[]>;
    /** "O que conferir": my own check of one item. */
    checkDelivery(
      orgId: string,
      missionId: string,
      deliveryId: string,
      itemId: string,
      checked: boolean,
    ): Promise<MissionDelivery>;
    /** "Concluir missão" (closes it as done; optionally the wiki page of decisions and lessons). */
    acceptDelivery(
      orgId: string,
      missionId: string,
      deliveryId: string,
      input: { saveToWiki?: boolean },
    ): Promise<Mission>;
    /** "Pedir ajustes": the note goes to the mission's main session; the mission is active again. */
    requestDeliveryChanges(orgId: string, missionId: string, deliveryId: string, note: string): Promise<Mission>;
    choose(orgId: string, missionId: string, decisionId: string, option: string): Promise<MissionDecision>;
    opinion(orgId: string, missionId: string, decisionId: string, option: string): Promise<MissionDecision>;
    approveProvisional(orgId: string, missionId: string): Promise<MissionDecision[]>;
    reviews(orgId: string, missionId: string): Promise<MissionReview[]>;
    review(
      orgId: string,
      missionId: string,
      reviewId: string,
      outcome: "approve" | "changes",
      note?: string,
    ): Promise<MissionReview>;
    suggestion(
      orgId: string,
      missionId: string,
      messageId: string,
      outcome: "accept" | "decline",
    ): Promise<{ messageId: string; status: "accepted" | "declined" }>;
    files(orgId: string, missionId: string): Promise<MissionFiles>;
    summary(orgId: string, missionId: string): Promise<MissionSummary>;
    plan(orgId: string, missionId: string): Promise<MissionPlan>;
  };
  routines: {
    list(orgId: string): Promise<Routine[]>;
    create(orgId: string, input: RoutineInput): Promise<Routine>;
    setActive(orgId: string, id: string, active: boolean): Promise<Routine>;
    runNow(orgId: string, id: string): Promise<Routine>;
    /** Stops the run in progress quietly (it ends `canceled`, `stopped` by me). */
    stop(orgId: string, id: string): Promise<Routine>;
    /** An admin or the agent's owner becomes its creator (a routine paused because its creator left). */
    takeOver(orgId: string, id: string): Promise<Routine>;
    /** Continuar agora on a run paused near its plan's or budget's limit (`usagePause`): it goes on now. */
    continueUsage(orgId: string, id: string): Promise<Routine>;
    runs(orgId: string, id: string): Promise<RoutineRun[]>;
    /** Its script with its code (ADR 0317), for who reads its prompt; null without one. */
    script(orgId: string, id: string): Promise<RoutineScriptDetail | null>;
    /** What it may think with (ADR 0331), for who may change it; picked with `update`. */
    model(orgId: string, id: string): Promise<RoutineModelView>;
    /** "Voltar ao agente": retires its script, and its agent does every run again. */
    undoScript(orgId: string, id: string): Promise<Routine>;
    /** The calls a webhook routine's run carried, as kept (who manages it). */
    runCalls(orgId: string, id: string, runId: string): Promise<RoutineRunCall[]>;
    /** A phrase → rule, its description, cron and next 5 runs. */
    parseRule(orgId: string, phrase: string, timezone?: string): Promise<RuleInfo>;
    /** A rule → its description, cron and next 5 runs (the picker's sentence). */
    describeRule(orgId: string, rule: ApiRule): Promise<RuleInfo>;
    /** Only the changed fields; the answer has the new `nextRunAt`. */
    update(orgId: string, id: string, patch: RoutinePatch): Promise<Routine>;
    /** Soft delete: it stops running and leaves the list. */
    remove(orgId: string, id: string): Promise<void>;
    /** `name`: the copy's name in the UI language. */
    duplicate(orgId: string, id: string, name?: string): Promise<Routine>;
    /** A webhook routine's address and latest calls (who may manage it). */
    hook(orgId: string, id: string): Promise<RoutineHook>;
    /** A new address: the old one stops at once. */
    newHookAddress(orgId: string, id: string): Promise<RoutineHook>;
    /** A new signing secret, shown this once; `pasted`: the service's own (Linear's) instead. */
    newHookSecret(orgId: string, id: string, pasted?: string): Promise<{ secret: string; hook: RoutineHook }>;
    removeHookSecret(orgId: string, id: string): Promise<RoutineHook>;
    /** "Testar": a sample call; the agent is told it is a test. */
    testHook(orgId: string, id: string): Promise<{ runId: string | null; hook: RoutineHook }>;
    /** Whether GitHub's or Sentry's webhook works here, and where and with what to set it up. */
    webhookSetup(orgId: string, provider: WebhookProvider): Promise<WebhookSetup>;
    /** Makes the service's webhook when the workspace has none (who sets webhooks up). */
    ensureWebhook(orgId: string, provider: WebhookProvider): Promise<WebhookSetup>;
    /** The secret the service signs with, pasted from it (Sentry's Client Secret). */
    setWebhookSecret(orgId: string, provider: WebhookProvider, secret: string): Promise<WebhookSetup>;
    /** Adds the GitHub webhook to a repository (`owner/name`) with the workspace's GitHub access. */
    addWebhookToRepo(orgId: string, repo: string): Promise<WebhookSetup>;
  };
  /** The org wiki: pages in folders, `[[links]]`, backlinks, history and the graph. */
  wiki: {
    /** Every page (no bodies), for the tree, tags and recents. */
    tree(orgId: string): Promise<WikiPageSummary[]>;
    get(orgId: string, slug: string): Promise<WikiPage>;
    /** Title prefix search (the `[[` autocomplete, ⌘K). */
    search(orgId: string, q: string): Promise<WikiPageSummary[]>;
    create(orgId: string, input: WikiPageInput): Promise<WikiPage>;
    update(orgId: string, slug: string, input: WikiUpdateInput): Promise<WikiPage>;
    /** New title (and slug); links to it follow. */
    rename(orgId: string, slug: string, title: string): Promise<WikiPage>;
    history(orgId: string, slug: string): Promise<WikiVersion[]>;
    version(orgId: string, slug: string, version: number): Promise<{ version: number; body: string }>;
    graph(orgId: string): Promise<WikiGraph>;
    /** Moves a page to another folder ("" = the root). */
    move(orgId: string, slug: string, folder: string): Promise<WikiPage>;
    /** Admins: only admins edit a locked page. */
    lock(orgId: string, slug: string, locked: boolean): Promise<WikiPage>;
    /** "Fixadas": at the top of the wiki for everyone. */
    pin(orgId: string, slug: string, pinned: boolean): Promise<WikiPage>;
    /** Who sees it (null = every member); for people who edit the wiki and manage roles. */
    /** `audience` alone is for anyone who edits the page; the rest takes managing roles. */
    audience(
      orgId: string,
      slug: string,
      access: Partial<WikiAccess> & Pick<WikiAccess, "audience">,
    ): Promise<WikiPage>;
    /** A folder's audience, the closest limited folder above it and the agent that wrote most of its pages. */
    folderAudience(
      orgId: string,
      folder: string,
    ): Promise<{ own: WikiFolderAudience | null; above: WikiFolderAudience | null; writerAgentId?: string | null }>;
    /** Reaches the pages in it and its subfolders, and the pages that land in it later. */
    setFolderAudience(orgId: string, folder: string, access: WikiAccess): Promise<{ folder: string; pages: number }>;
    /** To the trash (restored from the Lixeira for 30 days). */
    remove(orgId: string, slug: string): Promise<void>;
    /** Many pages to the trash: `kept` counts the ones this person may not delete. */
    removeMany(orgId: string, target: WikiBulkTarget): Promise<{ deleted: number; kept: number }>;
    /** The Lixeira: pages deleted in the last 30 days, most recent first. */
    trash(orgId: string): Promise<WikiPageSummary[]>;
    restoreMany(orgId: string, ids: string[]): Promise<{ restored: number; kept: number; failed: WikiBulkFailed }>;
    /** Deletes pages of the trash for good; no `ids` empties it. */
    purge(orgId: string, ids?: string[]): Promise<{ purged: number; kept: number }>;
    /** Which agents read many pages at once (null = every agent); who sees them stays. */
    setAgents(
      orgId: string,
      ids: string[],
      agentIds: string[] | null,
    ): Promise<{ changed: number; failed: WikiBulkFailed }>;
    /** "Sempre no contexto dos agentes" (at most 3 pages per workspace). */
    context(orgId: string, slug: string, on: boolean): Promise<WikiPage>;
    /** What the agents read most in the last 7 days. */
    reads(orgId: string): Promise<WikiTopRead[]>;
    /** Notes read by the app from a vault, a GitHub link or files (≤ 500 per call; the app batches). */
    import(orgId: string, input: WikiImportInput): Promise<WikiImportResult>;
    /** The Markdown notes behind a GitHub link and the files they may embed, as a zip (nothing is saved). */
    githubNotes(orgId: string, url: string): Promise<Blob>;
    gitSync(orgId: string): Promise<WikiGitSync | null>;
    configureGitSync(orgId: string, input: WikiGitSyncInput): Promise<WikiGitSync>;
    runGitSync(orgId: string): Promise<WikiGitSyncResult>;
    setGitSyncEnabled(orgId: string, enabled: boolean): Promise<WikiGitSync | null>;
    removeGitSync(orgId: string): Promise<void>;
    gitConflict(orgId: string, conflictId: string): Promise<WikiGitConflictDetail>;
    resolveGitConflict(orgId: string, conflictId: string, resolution: WikiGitResolution): Promise<WikiGitSync | null>;
    /** Appends a block (e.g. a chat message) with a link back to where it came from. */
    append(
      orgId: string,
      slug: string,
      input: {
        text: string;
        source: { kind: "message"; channelId: string; messageId: string };
      },
    ): Promise<WikiPage>;
  };
  /** My inbox in this organization: mentions, replies, what waits on me. */
  notifications: {
    /** Visible ones (not done, not snoozed), waiting first, then the newest; counts for every filter. */
    list(
      orgId: string,
      query?: { filter?: NotificationFilter; cursor?: string; limit?: number },
    ): Promise<NotificationPage>;
    /** The sidebar badge. */
    count(orgId: string): Promise<NotificationCount>;
    /** "Esperando você": what waits on me, oldest first; `channelId` for one conversation's. */
    waiting(orgId: string, channelId?: string): Promise<WaitingList>;
    read(orgId: string, id: string, read: boolean): Promise<AppNotification>;
    /** "Feito" (`false` undoes it). */
    done(orgId: string, id: string, done: boolean): Promise<AppNotification>;
    /** "Lembrar depois": hidden until `until` (ISO). */
    /** `until: null` ends a snooze early (undo). */
    snooze(orgId: string, id: string, until: string | null): Promise<AppNotification>;
    /** "Marcar tudo como lido": the ids it changed (undo marks them unread again). */
    readAll(orgId: string, filter?: NotificationFilter): Promise<{ ids: string[] }>;
    /** "Concluir todas" but what waits on me: the ids it changed (undo brings each back with `done(…, false)`). */
    doneAll(orgId: string, filter?: NotificationFilter): Promise<{ ids: string[] }>;
    /** What reaches my devices as a notification in this workspace (ADR 0071 §8). */
    prefs(orgId: string): Promise<NoticePrefs>;
    setPref(orgId: string, category: NoticeCategory, on: boolean): Promise<NoticePrefs>;
    /** "Pedir a um admin": an inbox row for whoever may do it (`admin_ask`); how many it reached. */
    askAdmins(orgId: string, ask: AdminAsk): Promise<{ sent: number }>;
    /** "Pedir para falar" in a conversation: my own asks and the waiting ones I may decide. */
    talkAsks(orgId: string, channelId: string): Promise<{ asks: TalkAsk[] }>;
    askToTalk(orgId: string, input: { messageId: string; agentId: string }): Promise<TalkAsk>;
    decideTalkAsk(orgId: string, askId: string, decision: "once" | "always" | "denied"): Promise<TalkAsk>;
  };
  calendar: {
    /** Events, routine runs, reminders, issue deadlines and proposals between `from` and `to` (ISO). */
    range(orgId: string, from: string, to: string): Promise<CalendarRange>;
    /** The viewer's own Google Calendar between `from` and `to` (ISO, at most two months). */
    external(orgId: string, from: string, to: string): Promise<ExternalCalendar>;
    create(orgId: string, input: CalendarEventInput): Promise<CalendarEvent>;
    /** Confirms an agent's proposal: creates the event and invites the people. */
    confirmProposal(orgId: string, id: string): Promise<CalendarEvent>;
    dismissProposal(orgId: string, id: string): Promise<void>;
    /** Accepts or declines an invitation (the viewer's own answer). */
    respond(orgId: string, id: string, status: "accepted" | "declined"): Promise<CalendarEvent>;
    /** A recurring event: `scope` and the occurrence's original start say which occurrences change. */
    update(
      orgId: string,
      id: string,
      patch: CalendarEventPatch,
      series?: { scope: SeriesScope; occurrenceStart: string },
    ): Promise<CalendarEvent>;
    remove(orgId: string, id: string, series?: { scope: SeriesScope; occurrenceStart: string }): Promise<void>;
  };
  artifacts: {
    /** Everything the viewer can see, newest update first: the first page. */
    list(orgId: string, filters?: ArtifactFilters): Promise<Artifact[]>;
    /** One page of what the viewer can see (`cursor`: the page before's `nextCursor`), the first with counts. */
    page(orgId: string, filters?: ArtifactFilters, cursor?: string): Promise<ArtifactPage>;
    /** One artifact at `version` (default: latest), with content. */
    get(orgId: string, id: string, version?: number): Promise<ArtifactDetail>;
    /**
     * A live file's conversation (ADR 0199), made on first use: its channel and thread root, for the chat's routes.
     * 404 for a file the person doesn't read, 400 `artifact.no_conversation` for a kind without one.
     */
    conversation(orgId: string, id: string): Promise<FileConversationRef>;
    /** Keeps a block in the Drive (ADR 0113). */
    keep(orgId: string, id: string): Promise<Artifact>;
    /** Sends what a person picked in a block to the agent that made it, as their own message. */
    reply(orgId: string, id: string, text: string, clientId: string): Promise<{ id: string }>;
    /** Keeps an audio file's wave and length, measured here; the server keeps the first one measured (and returns it). */
    setWave(orgId: string, id: string, version: number, wave: FileWave): Promise<FileWave>;
    /** A block's state, the same for everyone (ADR 0113). */
    blockState(orgId: string, id: string, version: number): Promise<BlockState>;
    /** Sets values in a block for everyone. */
    setBlockState(orgId: string, id: string, version: number, values: Record<string, unknown>): Promise<BlockState>;
    /** A random pick the server makes once, for everyone. */
    drawBlock(orgId: string, id: string, version: number, name: string, options: string[]): Promise<BlockState>;
    poll(orgId: string, id: string): Promise<Poll>;
    /** Replaces the viewer's marks in a vote; empty takes them back. */
    vote(orgId: string, id: string, options: number[]): Promise<Poll>;
    /** A choice card's answer (ADR 0124). */
    choices(orgId: string, id: string): Promise<Choices>;
    /**
     * Answers a choice card: one option per question, or a written answer (the pick past its last option, the text
     * in `others` at its place), sent to its agent as the person's own message.
     */
    answerChoices(
      orgId: string,
      id: string,
      picks: number[],
      clientId: string,
      others?: (string | null)[],
    ): Promise<{ choices: Choices; messageId: string }>;
    versions(orgId: string, id: string): Promise<ArtifactVersion[]>;
    /** Short-lived signed URL for the stored file. */
    download(orgId: string, id: string, version?: number): Promise<{ url: string; expiresAt: string }>;
    /**
     * Same-origin URL of the file as an attachment, optionally converted (CSV, .patch, PDF, Word; a live file as Excel
     * or PowerPoint, ADR 0198; a document as Markdown, ADR 0200).
     */
    fileUrl(
      orgId: string,
      id: string,
      options?: { version?: number; format?: "csv" | "patch" | "pdf" | "docx" | "xlsx" | "pptx" | "md" },
    ): string;
    /** A picture made small (`THUMB_WIDTHS` on the server), as WebP, at a version: the browser keeps it for good. */
    thumbUrl(orgId: string, id: string, options: { version: number; width: 96 | 480 | 960 }): string;
    create(
      orgId: string,
      input: { title: string; channelId?: string | null; folderId?: string | null; content: ArtifactContent },
    ): Promise<ArtifactDetail>;
    /**
     * Uploads a file as is to the Drive or to a channel, up to the server's limit (`AuthConfig.maxFileBytes`): in parts
     * past 8 MB (ADR 0328), where the same `File` sent again goes on from what arrived. `upload` reports the share sent.
     */
    upload(
      orgId: string,
      file: File,
      options?: { title?: string; channelId?: string | null; threadId?: string | null; folderId?: string | null },
      upload?: UploadOptions,
    ): Promise<ArtifactDetail>;
    /** A new version of an uploaded file, sent as `upload` sends one. */
    uploadVersion(
      orgId: string,
      id: string,
      file: File,
      options?: { note?: string },
      upload?: UploadOptions,
    ): Promise<ArtifactDetail>;
    /** The bytes of a file version (inline previews of images and PDFs). */
    fileBlob(orgId: string, id: string, version?: number): Promise<Blob>;
    /** Always a new version. `baseVersion` stale → 409. */
    update(
      orgId: string,
      id: string,
      input: { content: ArtifactContent; note?: string | null; baseVersion: number; title?: string },
    ): Promise<ArtifactDetail>;
    /**
     * Who sees and who edits it, people, roles and agents (ADR 0202); 403 `artifact.sharing_forbidden` for who may not
     * change it.
     */
    setAccess(orgId: string, id: string, access: Omit<ArtifactAccess, "limited">): Promise<Artifact>;
    /** To the trash for 30 days (403 `artifact.delete_forbidden`). */
    remove(orgId: string, id: string): Promise<void>;
    /** A Drive file's new name (no new version). */
    rename(orgId: string, id: string, title: string): Promise<Artifact>;
    /** Puts Drive files in a folder (null: the top level). Who sees them doesn't change. */
    move(orgId: string, ids: string[], folderId: string | null): Promise<{ moved: number }>;
    /** Every Drive folder of the workspace. */
    inspectLink(orgId: string, target: DriveLinkTarget): Promise<DriveLinkInspection>;
    publishLink(
      orgId: string,
      input: DriveLinkTarget & { snapshot: string; minutes: DriveLinkMinutes },
    ): Promise<DriveLink>;
    changeLink(orgId: string, id: string, minutes: DriveLinkMinutes): Promise<DriveLink>;
    revokeLink(orgId: string, id: string): Promise<{ revoked: boolean }>;
    folders(orgId: string): Promise<DriveFolder[]>;
    createFolder(orgId: string, input: { name: string; parentId?: string | null }): Promise<DriveFolder>;
    /** Rename, or move (`parentId`, null: the top level); 400 `drive.folder_into_itself`. */
    updateFolder(orgId: string, id: string, patch: { name?: string; parentId?: string | null }): Promise<DriveFolder>;
    /** The folder and its folders go; my files in them to the trash, the rest move up (`kept`). */
    deleteFolder(orgId: string, id: string): Promise<{ trashed: number; kept: number }>;
    /**
     * Folders, with all inside them, and files as one zip: asks whether it can be downloaded (400 `drive.zip_too_big`)
     * and gives the address that does, at most `DRIVE_ZIP_IDS` ids in all.
     */
    zip(
      orgId: string,
      picked: { files?: string[]; folders?: string[] },
    ): Promise<{ url: string; name: string; files: number; bytes: number }>;
    trash(orgId: string): Promise<TrashedArtifact[]>;
    /** Back from the trash (409 `artifact.purged` after 30 days). */
    restore(orgId: string, id: string): Promise<ArtifactDetail | undefined>;
    /** Out of the trash for good, now. */
    purge(orgId: string, id: string): Promise<void>;
  };
  captcha: {
    get(orgId: string): Promise<CaptchaSettings>;
    save(orgId: string, input: CaptchaPolicyPatch): Promise<CaptchaPolicy>;
    cancel(orgId: string, attemptId: string): Promise<CaptchaCancellation>;
  };
  storage: {
    get(orgId: string): Promise<StorageConfig>;
    /** Checks a bucket: write, read, list and delete a test object. */
    test(orgId: string, input: S3Input): Promise<StorageTestResult>;
    /** Switches storage. `s3` requires a passing test of the same settings. */
    save(orgId: string, input: { kind: "agentes" } | { kind: "s3"; s3: S3Input }): Promise<StorageConfig>;
    /** Starts (or resumes) copying existing files to the bucket. */
    migrate(orgId: string): Promise<StorageMigration>;
    migration(orgId: string): Promise<StorageMigration | null>;
  };
  invites: {
    /**
     * The workspace's invitation link (admins, ADR 0068): the active one, else a new one for 30 days. With `choices`
     * (ADR 0184), a link of its own that starts an approval on them; at the defaults, the workspace's link renewed to
     * 30 days. Whoever opens any of them can only ask to join.
     */
    createLink(orgId: string, choices?: InviteLinkChoices): Promise<InviteLinkMade>;
    /** Changes what a link gives (ADR 0184): the same address. `expiresIn` counts from now. */
    editLink(orgId: string, linkId: string, choices: InviteLinkChoices): Promise<InviteLinkChanged>;
    /** The links people can still ask with, earlier ones (no `url`) included. */
    links(orgId: string): Promise<InviteLink[]>;
    /** Nobody new can ask with it; the requests made through it close without emails. */
    turnOff(orgId: string, linkId: string): Promise<void>;
    /**
     * Emails a code that proves the address (ADR 0072): signed out the one typed, signed in the account's own.
     * `join.code_wait` (429) with `retryIn` seconds right after another. `humanCheck`: the bot check's token.
     */
    sendCode(token: string, input: { email?: string }, humanCheck?: string): Promise<CodeSent>;
    /** Checks the code from the email: right, the address can ask for 30 minutes. */
    checkCode(token: string, input: { email?: string; code: string }): Promise<{ verified: true }>;
    /**
     * Asks to join through a link: signed out with a name and an email, signed in as the account. On a server that
     * sends email, `code` proves an address that isn't a confirmed account's.
     */
    ask(
      token: string,
      input: { name?: string; email?: string; note?: string; code?: string; password?: string },
    ): Promise<AskToJoinResult>;
    /** Where the request this page made stands, by its `key` (ADR 0090); null when the key matches nothing. */
    claim(token: string, key: string): Promise<JoinClaim | null>;
    /** Expired email invitation: ask the inviter for a new one. */
    requestNew(token: string): Promise<void>;
  };
  /** Requests to join through the invitation link, for admins (ADR 0068). */
  joinRequests: {
    /** Waiting ones, oldest first. */
    list(orgId: string): Promise<JoinRequest[]>;
    /**
     * `join.answered` / `join.expired` (409) when someone answered first or it ran out. `start`: the channels and
     * agents they start with (ADR 0184); absent, the link's, as far as the approver may give them.
     */
    approve(
      orgId: string,
      requestId: string,
      roleIds?: string[],
      start?: { channelIds?: string[]; agentIds?: string[] },
    ): Promise<JoinApproval>;
    /** `reason` is told to the person by email. */
    deny(orgId: string, requestId: string, reason?: string): Promise<void>;
    /** A member suggests someone to the people who may invite (ADR 0090). */
    suggest(orgId: string, input: { email: string; note?: string }): Promise<{ id: string }>;
    /** This member's suggestions that still wait. */
    mine(orgId: string): Promise<MySuggestion[]>;
    /** Takes back one of this member's suggestions. */
    cancel(orgId: string, requestId: string): Promise<void>;
  };
  /**
   * Phone app additions. Optional so older fakes and clients still type-check;
   * `createHttpApi` has them all (hooks throw when a client lacks one).
   */
  /** Pinned messages of a channel or DM (anyone who can post there pins). */
  pins?: {
    /** Newest pin first. */
    list(orgId: string, channelId: string): Promise<MessagePin[]>;
    /** Pinning again keeps the first pin. `pins.limit` past 100. */
    pin(orgId: string, channelId: string, messageId: string): Promise<MessagePin>;
    unpin(orgId: string, channelId: string, messageId: string): Promise<void>;
  };
  /**
   * Act with undo (ADR 0037 round 2): receipts under an agent's reply. 409 codes:
   * `action.changed_since`, `action.expired`, `action.already_undone`, `action.not_undone`;
   * 403 `action.not_allowed`. The channel also hears `message.actions`.
   */
  actions?: {
    /** Desfazer. */
    undo(orgId: string, actionId: string): Promise<AgentAction>;
    /** Refazer (after an undo, while `undoableUntil` has not passed). */
    redo(orgId: string, actionId: string): Promise<AgentAction>;
    /** Desfazer tudo: every receipt of the message still undoable, newest first. */
    undoMessage(orgId: string, messageId: string): Promise<UndoAllResult>;
  };
  /**
   * The right hand's cards of a workspace change (`workspace_action`): read where it is (its conversation, or the inbox
   * of whom it was sent to), applied as whoever clicks, dismissed, or sent to whoever may. 409 `action_card.decided`.
   */
  actionCards?: {
    get(orgId: string, messageId: string): Promise<WorkspaceActionCardView>;
    decide(
      orgId: string,
      messageId: string,
      decision: "apply" | "dismiss" | "ask",
      /** The card's action id, when this build words it. */
      knows?: string,
    ): Promise<{ card: WorkspaceActionCard }>;
  };
  agentPackages?: {
    review(orgId: string, messageId: string): Promise<PackageDetails>;
    decide(
      orgId: string,
      messageId: string,
      decision: "install" | "decline",
      digest: string,
      /** What the sender left out and changed in the review (ADR 0301, addendum of 2026-12-17). */
      choices?: PackageChoices,
    ): Promise<{ channelId: string; card: PackageCard }>;
  };
  /** "O que fez por você": what an agent did that involves the viewer (agent profile). */
  agentForYou?: {
    get(orgId: string, agentId: string, limit?: number): Promise<AgentForYou>;
  };
  /** Follow or mute a thread (replies notify and count as unread only while you follow). */
  threadFollows?: {
    follow(orgId: string, threadId: string): Promise<ThreadFollow>;
    unfollow(orgId: string, threadId: string): Promise<ThreadFollow>;
  };
  /** Unread marks: muting a conversation, reading a thread, the threads with unread replies. */
  reads?: {
    mute(orgId: string, channelId: string, muted: boolean): Promise<void>;
    /** "Marcar como não lida": unread again from its newest message someone else wrote (nothing such: no change). */
    markUnread?(orgId: string, channelId: string): Promise<void>;
    markThreadRead(orgId: string, threadId: string): Promise<void>;
    /** How many threads I follow have a reply I haven't read, and how many wait on me (at most 100 each). */
    unreadThreads(orgId: string): Promise<UnreadThreads>;
    /** "Marcar tudo como lido" on Threads: every thread that count counts, read now; how many it read. */
    markAllThreadsRead?(orgId: string): Promise<number>;
    /** The tasks whose conversation has a reply I haven't read, with the ones that mention me (ADR 0145). */
    unreadTasks?(orgId: string): Promise<UnreadTask[]>;
    /** The live files whose conversation has a reply I haven't read, with the ones that mention me (ADR 0199). */
    unreadFiles?(orgId: string): Promise<UnreadFile[]>;
  };
  /** Where I was, on any device (`GET …/recents`): "Continuar de onde parou" and ⌘K's first rows. */
  recents?: {
    list(orgId: string, limit?: number): Promise<RecentPlace[]>;
  };
  /** "Trabalhando agora": agent runs in progress in the conversations you are in (any member). */
  working?: {
    list(orgId: string): Promise<WorkingRun[]>;
    /** The task manager (ADR 0128): tasks now, what each uses, each agent's last hour, what ended since `since`. */
    taskManager?(orgId: string, since?: string, doneToday?: boolean): Promise<TaskManagerView>;
    /** A task's steps for "Ver passos", to whoever sees it in the task manager (no inputs, no outputs). */
    taskSteps?(orgId: string, runId: string): Promise<TaskSteps>;
    /** Continues runs paused near a limit (`wait.canContinue`) or stopped for lack of credit (`canContinue`). */
    continueTasks?(orgId: string, runIds: string[]): Promise<{ continued: number }>;
    /** Pauses every agent and routine of the workspace (administrators, ADR 0340). */
    pauseAgents?(orgId: string): Promise<{ paused: AgentsPause | null }>;
    /** Lets them go on: only what that pause stopped. */
    resumeAgents?(orgId: string): Promise<{ resumed: number }>;
  };
  /** People's mailboxes for agents (ADR 0038): Gmail/Outlook through Composio, the rest by IMAP/SMTP. */
  mail: {
    /** Which ways in this server offers, and the IMAP presets. */
    providers(orgId: string): Promise<MailProviders>;
    /** The person's own mailboxes and any left with no person. `others`: everyone else's too (who manages connectors). */
    accounts(orgId: string, options?: { others?: boolean }): Promise<MailAccount[]>;
    /** Tests the login and both servers first; a `422` carries `MailConnectError` as its code. */
    connectImap(orgId: string, input: MailImapInput): Promise<MailAccount>;
    /**
     * Gmail/Outlook: the page to open; the server sends the person back with `?mail=connected|failed`.
     * `desktop`: started in the desktop app's window, which opens the page in the browser and gets the return back.
     * `accountId` reconnects that mailbox (one that needs it) instead of adding one.
     */
    /**
     * `back`: started on the onboarding or a member's welcome page, which the sign-in returns to (ADR 0264 addendum);
     * `app`, the phone app's first run, through its deep link.
     */
    connectComposio(
      orgId: string,
      input: {
        provider: "gmail" | "outlook";
        label?: string;
        accountId?: string;
        desktop?: boolean;
        back?: "onboarding" | "welcome" | "app";
      },
    ): Promise<{ accountId: string; redirectUrl: string }>;
    /** A new name, actions, other addresses and the default From, or a new app password (reconnects an IMAP mailbox). */
    update(orgId: string, accountId: string, input: MailAccountUpdate): Promise<MailAccount>;
    /** Addresses the mailbox has sent from (its sent folder), offered as its other addresses. */
    suggestedAddresses(orgId: string, accountId: string): Promise<string[]>;
    disconnect(orgId: string, accountId: string): Promise<void>;
    folders(orgId: string, accountId: string): Promise<MailFolder[]>;
    /** An agent's access and rules per mailbox. */
    agent(orgId: string, agentId: string): Promise<AgentMailbox[]>;
    setAgent(orgId: string, agentId: string, accountId: string, input: AgentMailboxInput): Promise<AgentMailbox>;
  };
  /** People's Postgres databases for agents (ADR 0039): read-only queries. */
  databases: {
    list(orgId: string): Promise<DatabaseConnection[]>;
    /** Tested first; a `422` carries `DatabaseConnectError` as its code. */
    connect(orgId: string, input: DatabaseConnectionInput): Promise<DatabaseConnection>;
    /** A new name, tools on or off, or a new address or password (tested first). */
    update(
      orgId: string,
      connectionId: string,
      input: DatabaseConnectionInput & { offActions?: DatabaseActionName[] },
    ): Promise<DatabaseConnection>;
    disconnect(orgId: string, connectionId: string): Promise<void>;
    /** On a whole server, of `database` (default: the sample). */
    tables(orgId: string, connectionId: string, database?: string): Promise<DatabaseTable[]>;
    /** A whole-server connection's databases; `refresh` reads the list again. */
    serverDatabases(orgId: string, connectionId: string, refresh?: boolean): Promise<string[]>;
    /** An agent's access and rules per database. */
    agent(orgId: string, agentId: string): Promise<AgentDatabase[]>;
    setAgent(orgId: string, agentId: string, connectionId: string, input: AgentDatabaseInput): Promise<AgentDatabase>;
  };
  /** The agent browser on connected computers (ADR 0040). The live view itself is on the realtime socket. */
  browser: {
    /** Whether its computer serves the browser, and the sites it may open. */
    settings(orgId: string, agentId: string): Promise<AgentBrowserSettings>;
    /** The sites (owner or admins); null or empty = any site. */
    setDomains(orgId: string, agentId: string, allowedDomains: string[] | null): Promise<AgentBrowserSettings>;
    /** The agent's open request or take over on that screen (the browser by default), if any. */
    agentHandoff(orgId: string, agentId: string, screen?: ScreenKind, seat?: Seat): Promise<BrowserHandoff | null>;
    /** Whether this person may drive that screen (take over, open a page, type); watching needs less (ADR 0040). */
    agentControl(orgId: string, agentId: string, screen?: ScreenKind, seat?: Seat): Promise<boolean>;
    handoff(orgId: string, handoffId: string): Promise<BrowserHandoff>;
    /** Take control of a request (one person at a time; 409 when someone else has it). */
    takeControl(orgId: string, handoffId: string): Promise<BrowserHandoff>;
    /**
     * "Pronto", or "Devolver" for a take over: the agent reads the page again and goes on, told who
     * had it, for how long, the pages, and `note` as the person's own words.
     */
    done(orgId: string, handoffId: string, note?: string): Promise<BrowserHandoff>;
    /** "Não consegui", with an optional reason the agent reads. */
    failed(orgId: string, handoffId: string, note?: string): Promise<BrowserHandoff>;
    cancel(orgId: string, handoffId: string): Promise<BrowserHandoff>;
    /**
     * Take over while watching; the agent waits until handed back. `runId`: the run whose card it
     * was taken from (the take over is bound to it, so its card stays in that conversation). `callId`: a desktop taken
     * from that live call, for its people to go on watching; only the answer's `callId` says it is shared. `from`: who
     * has control of it in that call now, taken over from them (409 once it is someone else's).
     */
    takeover(
      orgId: string,
      agentId: string,
      runId?: string,
      screen?: ScreenKind,
      seat?: Seat,
      callId?: string,
      from?: string,
    ): Promise<BrowserHandoff>;
    /**
     * The person in control opens a site (a bare host gets https://), or goes back, forward or reloads; a closed
     * browser opens. 409 `browser.not_in_control`, 403 `browser.not_allowed` (outside the agent's sites), 400
     * `browser.bad_address` or `browser.open_failed`.
     */
    open(orgId: string, agentId: string, to: PageTarget): Promise<void>;
    /** "Parar": closes the agent's browser now (its logins stay). Its screen has no stop: it stays on. */
    stop(orgId: string, agentId: string, seat?: Seat): Promise<void>;
    /**
     * "Tentar de novo" on a page that never came: the browser closes and opens again where it was (its logins
     * stay), and every live view gets it again. Resolves once it closed. Only who may drive it (403 otherwise).
     */
    restart(orgId: string, agentId: string): Promise<void>;
  };
  /**
   * The agents' own email addresses (ADR 0333), where the workspace has them (`OrgSummary.agentMail`); 404
   * `agent_mail.off` elsewhere. Only who edits an agent (`Agent.canEdit`) reads and sets its email (403 otherwise).
   * Optional so older fakes type-check (`createHttpApi` has it).
   */
  agentEmail?: {
    list(
      orgId: string,
      agentId: string,
      query?: { filter?: AgentEmailFilter; q?: string; cursor?: string },
    ): Promise<AgentEmailPage>;
    /** 404 `agent_mail.thread_not_found`. Reading it doesn't mark it read. */
    thread(orgId: string, agentId: string, threadId: string): Promise<AgentEmailConversation>;
    /** Read or unread, for me alone. `asOf`: of the answer it was read in; what came after stays unread. */
    markRead(orgId: string, agentId: string, threadId: string, read: boolean, asOf?: string): Promise<void>;
    /** The whole inbox, for me alone. */
    markAllRead(orgId: string, agentId: string, asOf?: string): Promise<void>;
    /**
     * `true`: what came in it goes to Spam, and so does later email from who wrote it. `false` undoes that, and leaves
     * alone what was held for another reason.
     */
    setSpam(orgId: string, agentId: string, threadId: string, spam: boolean): Promise<AgentEmailConversation>;
    /** The text of an email held as spam, asked for by a person. 410 `agent_mail.held_gone`. */
    heldText(orgId: string, agentId: string, threadId: string, itemId: string): Promise<{ text: string }>;
    /**
     * A file of an email that came in, `n` as the conversation says it. 400 `agent_mail.file_too_large`, 409
     * `agent_mail.file_held` and `agent_mail.file_virus`, 410 `agent_mail.file_gone`, 503 `agent_mail.service_down`.
     */
    file(orgId: string, agentId: string, threadId: string, itemId: string, n: number): Promise<Uint8Array<ArrayBuffer>>;
    /**
     * "Not spam": out of Spam, for the agent to read and answer. One that is out already answers the same. 409 `agent_mail.still_held` (the mail service holds it
     * all the same), `agent_mail.release_off` (the agent takes no email now); 410 `agent_mail.held_gone`.
     */
    release(orgId: string, agentId: string, threadId: string, itemId: string): Promise<AgentEmailConversation>;
    settings(orgId: string, agentId: string): Promise<AgentEmailSettings>;
    /** 422 `agent_mail.rule` (`params.entry`: the one that is neither an address nor a domain); nothing is saved. */
    update(orgId: string, agentId: string, input: AgentEmailInput): Promise<AgentEmailSettings>;
    /** The workspace's, for who may `configure`. */
    workspace(orgId: string): Promise<WorkspaceEmail>;
    updateWorkspace(orgId: string, input: WorkspaceEmailInput): Promise<WorkspaceEmail>;
  };
  /**
   * Proxies for agents (ADR 0262): the workspace's and each computer's own, never with their user or password. A
   * computer's own wins there; either comes before a person's lent internet and the usual way.
   */
  agentProxies?: {
    list(orgId: string): Promise<AgentProxies>;
    /** 400 `proxy.invalid`, `url.internal`; 403 `proxy.forbidden`. */
    set(orgId: string, input: { machineId: string | null; url: string }): Promise<AgentProxyView>;
    remove(orgId: string, machineId: string | null): Promise<void>;
    /** The typed `url`, or the saved one. 429 past 30 an hour. */
    test(orgId: string, input: { machineId: string | null; url?: string }): Promise<AgentProxyTest>;
    /** Saves the proxy an agent's card offers, then tests it. */
    fromCard(orgId: string, messageId: string): Promise<{ proxy: AgentProxyView; test: AgentProxyTest }>;
  };
  /**
   * The workspace's own domain for its agents' email (ADR 0333), for who may configure it. 404 `agent_mail.off` where
   * agents have no email; each call answers how the domain is now, null without one.
   */
  emailDomain?: {
    get(orgId: string): Promise<EmailDomain | null>;
    /**
     * Also starts an expired one again. 400 `agent_mail.domain_invalid`; 409 `agent_mail.domain_taken`,
     * `agent_mail.domain_exists`, `agent_mail.domain_has_email` (`params.suggestion`: a name to use instead); 429
     * `agent_mail.domain_limit`.
     */
    add(orgId: string, domain: string): Promise<EmailDomain | null>;
    /** Looks for its records now. */
    check(orgId: string): Promise<EmailDomain | null>;
    /** Puts the agents' addresses on it, or back. 409 `agent_mail.domain_not_ready`. */
    use(orgId: string, inUse: boolean): Promise<EmailDomain | null>;
    remove(orgId: string): Promise<EmailDomain | null>;
  };
  /**
   * Browser profiles (ADR 0110): named, shared logins on one computer. Everyone sees the list; creating, choosing
   * who may use one and deleting take "apps e computadores" (403 otherwise); logging in also takes driving
   * computers. The live view is `browser.watch` with `agentId: "profile:<id>"`.
   */
  browserProfiles?: {
    list(orgId: string, machineId?: string): Promise<BrowserProfile[]>;
    /** 409 `browser_profile.name_taken`; 400 `browser_profile.machine` (outdated runner); 400 `browser_profile.system_mode` (never offered there). */
    create(orgId: string, input: { machineId: string; name: string; agentIds: string[] }): Promise<BrowserProfile>;
    update(orgId: string, profileId: string, input: { name?: string; agentIds?: string[] }): Promise<BrowserProfile>;
    remove(orgId: string, profileId: string): Promise<void>;
    /** "Fazer login": this person takes control (agents wait); 409 `browser_profile.busy` while another has it. */
    takeover(orgId: string, profileId: string): Promise<BrowserProfile>;
    /** "Devolver". */
    handback(orgId: string, profileId: string): Promise<BrowserProfile>;
    /** The person in control opens a site, or goes back, forward or reloads. */
    open(orgId: string, profileId: string, to: PageTarget): Promise<void>;
    /** The agent's default browser: a profile it may use, or null for its own. */
    setDefault(orgId: string, agentId: string, profileId: string | null): Promise<void>;
    /** "Pedir mais um perfil": the people who grant profiles hear of it. */
    request(orgId: string, agentId: string): Promise<void>;
  };
  /**
   * Plugins (ADR 0280): programs set up on one agent's computer from the connector store. Installing and removing take
   * managing the agent and the connectors. Optional so older fakes type-check (`createHttpApi` has it).
   */
  plugins?: {
    catalog(orgId: string): Promise<PluginCatalog>;
    /** Every agent's. */
    list(orgId: string): Promise<PluginInstall[]>;
    /** One install, as its flow polls it. */
    get(orgId: string, id: string): Promise<PluginInstall>;
    /** 409 `plugin.*` and 400 `plugin.field_*`/`plugin.file_*` are the flow's to say. */
    install(orgId: string, input: PluginInstallInput): Promise<PluginInstall>;
    restart(orgId: string, id: string, input?: { phone?: string }): Promise<PluginInstall>;
    remove(orgId: string, id: string): Promise<void>;
    /**
     * The phone app finishes an X sign-in it opened: `search` is the query X's return brought to the app's link, as it
     * came (`?state=…&code=…`). 409 `plugin.not_waiting` when none waits on it.
     */
    finishXSignIn(orgId: string, search: string): Promise<PluginInstall>;
  };
  /**
   * The Vault (ADR 0144): logins, keys, certificates and contacts agents use without seeing a password or a key. No
   * answer carries a value: once saved, it never comes back to an app (§2). Personal items are their owner's alone;
   * team items take `manage_credentials` to create and edit. Optional so older fakes type-check (`createHttpApi` has it).
   */
  vault?: {
    overview(orgId: string): Promise<VaultOverview>;
    /** 404 for an item this person can't see. */
    item(orgId: string, itemId: string): Promise<VaultItemDetail>;
    create(orgId: string, input: VaultItemInput): Promise<VaultItem>;
    update(orgId: string, itemId: string, patch: VaultItemPatch): Promise<VaultItem>;
    remove(orgId: string, itemId: string): Promise<void>;
    /** Many items at once: what this person may not change is left and counted in `kept`. */
    setAccessMany(orgId: string, ids: string[], access: VaultAccess): Promise<{ changed: number; kept: number }>;
    /** A password manager's items still in it are left too. */
    removeMany(orgId: string, ids: string[]): Promise<{ deleted: number; kept: number }>;
    /**
     * A passwords file's text; `dryRun` only counts. `access` is the new logins' (absent: the scope's default). 413
     * `vault.csv_too_large` past 2 MB.
     */
    importCsv(orgId: string, input: VaultImportInput): Promise<VaultImportResult>;
    /** Several keys in one save (an imported .env). 403 `vault.team_needs_permission` for the team's without it. */
    importKeys(orgId: string, input: VaultKeysImportInput): Promise<VaultKeysImportResult>;
    /**
     * Moves an item kept here between Personal and Team. Either way takes `manage_credentials`; to Personal it
     * becomes the mover's. 409 `vault.key_name_taken` when a key of that name is already there.
     */
    move(orgId: string, itemId: string, scope: VaultScope): Promise<VaultItem>;
    /** Checked with the password manager first: 400 `vault.source.<code>` when it refuses. */
    connect(orgId: string, input: VaultConnectInput): Promise<VaultConnection>;
    updateConnection(orgId: string, connectionId: string, patch: VaultConnectionPatch): Promise<VaultConnection>;
    syncConnection(orgId: string, connectionId: string): Promise<VaultConnection>;
    removeConnection(orgId: string, connectionId: string): Promise<void>;
  };
  /**
   * The agent's screen (ADR 0058): its state. The screen itself is a WebSocket (`desktopSocketUrl`), which
   * starts it when it isn't running; control and "Devolver" are the browser's screen routes with `desktop`.
   */
  desktop: {
    /** `peek`: for a card, a header or a profile, which never wake a computer in standby. */
    status(orgId: string, agentId: string, seat?: Seat, peek?: boolean): Promise<DesktopStatus>;
    /**
     * A recent picture of the agent's screen, else the last kept of its browser; never starts or wakes anything. 403
     * for who may not watch it.
     */
    picture(orgId: string, agentId: string, seat?: Seat): Promise<DesktopPictureView>;
    /** What the agent keeps running there (ADR 0176); 403 for who may not watch its computer. */
    holds(orgId: string, agentId: string): Promise<AgentHolds>;
    /** Stop: the hold ends, and its program stops or its browser closes. 403 for who may not (`canStop`). */
    stopHold(orgId: string, agentId: string, holdId: string): Promise<void>;
  };
  /**
   * GIF search (ADR 0091), through our server: the browser and the phone never talk to the provider. Every member;
   * rate limited per person (429). 404 `gifs.off` when this server has no GIF search or the workspace turned GIFs
   * off. A GIF's file is `gifMediaUrl` (`lib/media.ts`).
   */
  gifs?: {
    /** Free text (`q`), a category, or neither (what is trending), at the workspace's rating. */
    search(orgId: string, query: GifQuery): Promise<GifPage>;
  };
  /**
   * Link previews (ADR 0278): what a page says about itself, read by our server for the card under an address in a
   * message (`messageId`). Every member; rate limited per person (429). `preview` null: nothing to show, or an address
   * an agent made up.
   */
  links?: {
    preview(orgId: string, url: string, messageId: string): Promise<{ preview: LinkPreview | null }>;
  };
  /**
   * AI apps (ADR 0119): the consent page an app's sign-in opens (`/autorizar?req=`), and Settings → AI apps. A
   * consent answers once (409 `request_used`); 410 `request_expired` past its 30 minutes.
   */
  apps: {
    consent(requestId: string): Promise<AppConsent>;
    /** Where the browser goes next, back in the app (with `error=access_denied` on deny): go there once. */
    decide(requestId: string, input: AppConsentDecision): Promise<{ redirectTo: string }>;
    /** Yours here; `all`: everyone's, with `person` (needs `manage_members`). */
    list(orgId: string, all?: boolean): Promise<AppsList>;
    disconnect(orgId: string, grantId: string): Promise<void>;
    /** 409 `token_limit` past 10 live tokens per person here. */
    createToken(orgId: string, input: PersonalTokenInput): Promise<CreatedPersonalToken>;
    revokeToken(orgId: string, grantId: string): Promise<void>;
  };
  /**
   * Integration apps (ADR 0251), for who may manage connectors: programs that post in chosen channels as themselves.
   * A token (`agi_…`) and a webhook's signing secret show once, in the answer that made them.
   */
  integrationApps: {
    list(orgId: string): Promise<IntegrationApp[]>;
    create(orgId: string, input: IntegrationAppInput): Promise<IntegrationAppSecrets>;
    update(orgId: string, appId: string, input: Partial<IntegrationAppInput>): Promise<IntegrationAppSecrets>;
    newToken(orgId: string, appId: string): Promise<IntegrationAppSecrets>;
    revokeToken(orgId: string, appId: string): Promise<IntegrationApp>;
    newWebhookSecret(orgId: string, appId: string): Promise<IntegrationAppSecrets>;
    remove(orgId: string, appId: string): Promise<void>;
  };
  /** "Lembrar": one-off reminders in conversations (also routines in Rotinas). */
  reminders?: {
    create(orgId: string, input: ReminderInput): Promise<Reminder>;
    cancel(orgId: string, reminderId: string): Promise<Reminder>;
  };
}

/** Everything is served by the HTTP backend (apps/server/src/routes/app). */
export type HttpApi = ApiClient;
