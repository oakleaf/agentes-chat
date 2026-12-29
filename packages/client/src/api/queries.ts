import type { PackageCard, PackageChoices } from "@agenteschat/tokens/agent-package";
import { DRIVE_LINK_DEFAULT_MINUTES, type DriveLinkMinutes } from "@agenteschat/tokens/files";
import { BoundedMap } from "@agenteschat/ui/bounded-map";
import {
  hashKey,
  type InfiniteData,
  mutationOptions,
  notifyManager,
  type Query,
  type QueryCache,
  type QueryCacheNotifyEvent,
  type QueryClient,
  queryOptions,
  useInfiniteQuery,
  useIsMutating,
  useMutation,
  useMutationState,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { codingPicks, codingPicksOf } from "../code/picks";
import { type AccessBefore, type Level, saveLevelsUndoable, undoLevels } from "../lib/access-levels";
import { moveInGroups } from "../lib/agent-groups";
import {
  type AgentsBulkAction,
  type AgentsBulkResult,
  ownerInput,
  type SetupChange,
  sameSetups,
  setupsOutcome,
} from "../lib/agents-bulk";
import { approvalCardItems } from "../lib/approval-card";
import { alwaysOffAtLevel, PLAN_ANSWER_TOOL } from "../lib/approval-kind";
import { type LevelsBefore, levelsBefore } from "../lib/approvals-level";
import { artifactRefs } from "../lib/artifacts";
import { callChannelOf } from "../lib/audience";
import { planMoveTargets } from "../lib/billing";
import { newerBlockState, stateChanges, stateForPage } from "../lib/blocks";
import type { ChatPrefs } from "../lib/chat-look";
import type { ChoiceAnswer } from "../lib/choices";
import { newerSetup } from "../lib/computer";
import { CONSULT_CONVERSATION_POLL_MS, CONSULT_GROUP_POLL_MS } from "../lib/consult-group";
import { forPeople } from "../lib/consultations";
import {
  answerWithin,
  isGone,
  noAnswer,
  type SendRetryWait,
  sendFailureOf,
  sendRetries,
  sendWaits,
  sessionEnded,
  withServerTries,
} from "../lib/errors";
import { MAX_UPLOAD_BYTES } from "../lib/files";
import type { ForwardPlace } from "../lib/forward";
import { ISSUES_VIEW_DEFAULT, type IssuesViewChange, withIssuesView } from "../lib/issues-view";
import { CLI_INSTALL_POLL_MS, LoginReadError, loginReadPasses } from "../lib/machines";
import { GIF_PAGE, isMediaAfterReply, messageMediaOf, postedMedia } from "../lib/media";
import { lostForward, wordsGone } from "../lib/message-changes";
import {
  allItems,
  matchesFilter,
  type NotificationPages,
  type ReplyTarget,
  removeFromPages,
  upsertInPages,
  withServerCounts,
} from "../lib/notifications";
import { applyEdits, type CacheEdit, edit, editAll, editWhere, optimistic, patchIn, without } from "../lib/optimistic";
import { workspaceUsesApi } from "../lib/plan-usage";
import { learnPlanModels } from "../lib/plans";
import { postedQuotes, withQuotesOf } from "../lib/quotes";
import { setMyReaction } from "../lib/reactions";
import { goneReply, quoteExcerpt, replyOf } from "../lib/reply";
import { firstVisitOf, teamAnswered } from "../lib/right-hand";
import { type LodiPrefs, type LodiPrefsPatch, legacyPatch } from "../lib/right-hand-prefs";
import type { RoutineRunRef } from "../lib/routine-run-line";
import { usagePauseRefetchMs } from "../lib/routine-view";
import { browserTimezone, zoneOf } from "../lib/routines";
import { withRead } from "../lib/seen";
import {
  knownToolOrder,
  sidebarDefaults,
  sidebarItemOrder,
  sidebarSections,
  withSidebarPlace,
} from "../lib/sidebar-items";
import { repinAgent, SIDEBAR_VIEW_DEFAULT, unpinAgents } from "../lib/sidebar-view";
import { playSound } from "../lib/sounds";
import type { TeamWeekAct } from "../lib/team-week";
import { threadStartOf } from "../lib/threads";
import { landedAfter, mergeTimeline, postedAtOf, upsertMessage, withLocalCopies } from "../lib/timeline";
import { MAX_CHANNEL_UNREAD, type UnreadThreads, unreadThreadsOf } from "../lib/unread";
import { listedText } from "../lib/voice";
import type { Wallpaper } from "../lib/wallpaper";
import type { AudienceChoice } from "../lib/who-sees";
import type { WikiAccess } from "../lib/wiki";
import { liveRefOf, type ResolvedMark } from "../live/types";
import { type RealtimeConnection, realtimeOpen } from "../realtime/connection";
import { readList, readUnknownMembers, setOrgDeletion } from "../realtime/machines";
import { withContinued } from "../realtime/steer";
import type { ApiClient } from "./client";
import { type AgentReactionEffect, useAgentReaction, useApi, useCardVia, useDoorSignIn } from "./context";
import { doorYes } from "./door-yes";
import { ApiError, type UploadOptions } from "./http";
import { aiLists, keys, ME_HASH } from "./keys";
import { keepSending, outbox } from "./outbox";
import type {
  AccountOrderGroup,
  Actor,
  AdminAsk,
  Agent,
  AgentAccess,
  AgentAction,
  AgentAudience,
  AgentComputer,
  AgentDetail,
  AgentGroup,
  AgentGroupPatch,
  AgentInput,
  AgentLineChange,
  AgentMailbox,
  AgentMailboxInput,
  AgentOwnMcpChange,
  AgentProposal,
  AgentProposalDecision,
  AgentSetup,
  AgentSkill,
  AgentStyle,
  AgentsPause,
  AiStatus,
  ApiRule,
  AppNotification,
  Approval,
  ApprovalCoverInput,
  ApprovalRule,
  ApprovalsLevel,
  ArchiveChoices,
  ArchivedChannel,
  Artifact,
  ArtifactContent,
  ArtifactDetail,
  ArtifactFilters,
  ArtifactPage,
  AuditPage,
  AuditQuery,
  AuditRow,
  BlockState,
  BrainScope,
  CalendarEvent,
  CalendarEventInput,
  CalendarEventPatch,
  CalendarProposal,
  CalendarRange,
  CaptchaSettings,
  CardDelegate,
  Channel,
  ChannelCard,
  ChannelEvent,
  ChannelInput,
  ChannelOverride,
  ComputerSetup,
  Connection,
  CustomServer,
  DeletionProofInput,
  DirectMessage,
  DmRead,
  DmTarget,
  DriveFolder,
  DriveLinkTarget,
  EndpointModel,
  FileConversation,
  FileConversationRef,
  FirstAgentStartInput,
  FirstAgentsInput,
  ForeignMailbox,
  FormerAgent,
  GifCategory,
  GifKey,
  InstallableCli,
  Invitation,
  InvitationWithStatus,
  InviteBatch,
  InviteLinkChoices,
  Issue,
  IssueActivity,
  IssueActivityEvent,
  IssueColumn,
  IssueInput,
  IssuePatch,
  IssueProjectRef,
  IssueProjects,
  IssueStatus,
  IssuesView,
  JevKey,
  JevKeyInput,
  JoinRequest,
  LinkPreview,
  LocalSpeech,
  Machine,
  MachineAccessReduce,
  MachineOutages,
  MachinePause,
  MachineTool,
  MailAccountUpdate,
  MailImapInput,
  Me,
  Member,
  Memory,
  Message,
  MessageCards,
  MessageDeletedEvent,
  MessagePin,
  ModelTier,
  MoveAgentsInput,
  MySuggestion,
  NotebookPage,
  NoticeCategory,
  NoticePrefs,
  NotificationCount,
  NotificationEvent,
  NotificationFilter,
  OrgRoles,
  OrgSettings,
  OrgSummary,
  PendingReturn,
  Person,
  PersonLimits,
  ProblemReportPreviewInput,
  ProblemReportSendInput,
  Proposal,
  ReactionCount,
  RecentPlace,
  Reminder,
  ReminderInput,
  ReplyRef,
  RightHandApprovals,
  RightHandApprovalsInput,
  Role,
  RoleInput,
  Routine,
  RoutineHook,
  RoutineInput,
  RoutinePatch,
  RowHolders,
  S3Input,
  SearchFilterInput,
  SearchKind,
  SeriesScope,
  SetupStep,
  SidebarItem,
  SidebarItems,
  SidebarPlace,
  SidebarSection,
  SidebarView,
  SignInProvider,
  Skill,
  SkillDraftInput,
  SkillInput,
  SkillPatch,
  SkillSettings,
  SpeechKey,
  SpeechKeyInput,
  StartChoice,
  StatusInput,
  StorageMigration,
  SurfaceNudge,
  TalkAsk,
  TaskManagerView,
  Team,
  TeamProposalCard,
  ThreadAction,
  ThreadAfterReturn,
  ThreadFilters,
  ThreadInfo,
  ThreadPage,
  ThreadPatch,
  ToolDecision,
  UnreadEvent,
  UnreadTask,
  UsageOverviewPeriod,
  WaitingList,
  WebhookProvider,
  WebhookSetup,
  WikiBulkFailed,
  WikiBulkTarget,
  WikiPage,
  WikiPageInput,
  WikiPageSummary,
  WikiUpdateInput,
  WorkspaceActionCard,
  WorkspaceActionCardView,
  WorkspaceBoot,
  WorkspaceBootPart,
  WorkView,
} from "./types";
import { BRAKES_DEFAULTS, WORKSPACE_ACTION_IDS } from "./types";

/**
 * React Query hooks over the `ApiClient`. Reads are cached per organization;
 * writes invalidate what they change. Mutation errors become toasts in
 * `createQueryClient` (src/app/query-client.ts).
 */

// ── Shared query options (also used by route guards) ─────────────────────────

/**
 * The lists of who and where. Back to a tab, what went stale is read at once: the socket may have stayed up while
 * events never reached it (a sleeping tab), so no reconnect would catch it up.
 */
const BACK_TO_TAB = { refetchOnWindowFocus: true } as const;

/** Who I am, as the cache knows it: the author of a change shown before the server answers. */
const meUser = (qc: QueryClient) => qc.getQueryData<Me | null>(keys.me)?.user;

/**
 * A scheduler for TanStack's notifications (`notifyManager.setScheduler`) that delivers them once per frame: every
 * change to the cache in between (a burst of live events while agents work, a list read back) reaches the screens
 * in one go, so each redraws once per frame instead of once per event. In order, as they came. Without frames (a test,
 * a server), at once after the current task; a frame that doesn't come (an app in the background) waits `maxWaitMs`.
 */
export function notifyOncePerFrame(
  frame: ((callback: () => void) => unknown) | undefined = (
    globalThis as { requestAnimationFrame?: (callback: () => void) => unknown }
  ).requestAnimationFrame,
  maxWaitMs = 100,
): (callback: () => void) => void {
  let queue: (() => void)[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const due = queue;
    queue = [];
    for (const callback of due) callback();
  };
  return (callback) => {
    queue.push(callback);
    if (queue.length > 1) return;
    if (frame) frame(flush);
    timer = setTimeout(flush, frame ? maxWaitMs : 0);
  };
}

// ── A workspace's first screen in one read (ADR 0268) ────────────────────────

/**
 * Where each part of the first-screen read goes: the key its own hook reads, and what that hook's read keeps of the
 * route's body (the same unwrapping as `http-client.ts`), so a part seeds its list exactly as asking for it would.
 */
const BOOT_SEEDS: Record<
  WorkspaceBootPart,
  { key: (orgId: string) => readonly unknown[]; of: (body: Record<string, unknown>) => unknown }
> = {
  channels: { key: keys.channels, of: (b) => b.channels },
  dms: { key: keys.dms, of: (b) => b.dms },
  agents: { key: keys.agents, of: (b) => b.agents },
  formerAgents: { key: keys.formerAgents, of: (b) => b.agents },
  members: { key: keys.members, of: (b) => b.members },
  roles: { key: keys.roles, of: (b) => b },
  agentStatus: { key: keys.agentStatus, of: (b) => b.agents },
  working: { key: keys.working, of: (b) => b.runs },
  approvals: { key: keys.approvals, of: (b) => b.approvals },
  notificationCount: { key: keys.notificationCount, of: (b) => b },
  unreadThreads: { key: keys.unreadThreads, of: unreadThreadsOf },
  machineOutages: { key: keys.machineOutages, of: (b) => b },
  sidebarView: { key: keys.sidebarView, of: (b) => b.view },
};
const BOOT_PART_NAMES = Object.keys(BOOT_SEEDS) as WorkspaceBootPart[];
/** How long a landed first-screen read keeps its lists fresh: theirs (30 s), so a quick return reads nothing. */
const BOOT_FRESH_MS = 30_000;

/** How long after the first-screen read left a list with nothing kept still waits for it. */
const BOOT_WAIT_MS = 3_000;

/** First-screen reads on their way, per workspace (whatever the query client: one per app). */
const booting = new Map<string, number>();
/** A first-screen read on its way. */
interface BootRead {
  /** When it left. */
  since: number;
  /** Null when it failed, or is another session's. */
  answer: Promise<WorkspaceBoot | null>;
  /** Its lists are in the cache. */
  landed: Promise<boolean>;
  /** The parts lists wait for in it. */
  awaited: Set<WorkspaceBootPart>;
}
/** Each query client's first-screen read on its way, per workspace. */
const bootReads = new WeakMap<QueryClient, Map<string, BootRead>>();
/** The workspace each query client last opened, and its API: what its catch-up reads (`catchUpWorkspace`). */
const workspaces = new WeakMap<QueryClient, { api: ApiClient; orgId: string }>();

/**
 * `refetchOnMount` for the lists the first-screen read brings: while it is on its way, a screen that mounts with the
 * list kept from before (the saved copy, an earlier visit) waits for it rather than asking for the same list again.
 * A list with nothing kept waits for it in its own read (`bootFirst`).
 */
export const unlessBooting = (query: Pick<Query, "queryKey">) => !booting.get(String(query.queryKey[1]));

/** A part as its list keeps it; undefined when it failed or wasn't sent. */
function bootPart(boot: WorkspaceBoot, name: WorkspaceBootPart): unknown {
  const part = boot.parts[name];
  const body = part?.status === 200 && part.body && typeof part.body === "object" ? part.body : null;
  return body ? BOOT_SEEDS[name].of(body as Record<string, unknown>) : undefined;
}

/**
 * The read of a list the first-screen read brings: with nothing kept and that read on its way, the list is its part of
 * it, and it asks for itself only when that part, or the whole read, failed or is slow (`BOOT_WAIT_MS`). Once it is slow
 * a list asks at once ("Tentar agora" on a server that doesn't answer), and so does a list already kept that is read
 * again (something changed): what is on its way may be older than the change.
 */
const bootFirst =
  <T>(name: WorkspaceBootPart, orgId: string, own: () => Promise<T>) =>
  async ({ client }: { client: QueryClient }): Promise<T> => {
    const going = bootReads.get(client)?.get(orgId);
    const wait = going ? going.since + BOOT_WAIT_MS - Date.now() : 0;
    if (!going || wait <= 0 || client.getQueryData(BOOT_SEEDS[name].key(orgId)) !== undefined) return own();
    going.awaited.add(name);
    const boot = await Promise.race([going.answer, new Promise<null>((resolve) => setTimeout(resolve, wait, null))]);
    const part = boot ? bootPart(boot, name) : undefined;
    return part === undefined ? own() : (part as T);
  };

/** The workspace this query client shows, for its catch-up after the socket was away (`catchUpWorkspace`). */
export function rememberWorkspace(qc: QueryClient, api: ApiClient, orgId: string) {
  const current = workspaces.get(qc);
  if (current?.api !== api || current.orgId !== orgId) workspaces.set(qc, { api, orgId });
}

/**
 * Each part of a first-screen read into the cache its own hook reads, unless that list was read on its own since the
 * read began (`since`). A part that failed, or wasn't sent, is read by its hook (marked, so a mounted one reads now),
 * except one whose list waits for it (`awaited`): that read asks for itself.
 */
export function seedBoot(
  qc: QueryClient,
  orgId: string,
  boot: WorkspaceBoot,
  since = 0,
  awaited: ReadonlySet<WorkspaceBootPart> = new Set(),
) {
  notifyManager.batch(() => {
    for (const name of BOOT_PART_NAMES) {
      const key = BOOT_SEEDS[name].key(orgId);
      const value = bootPart(boot, name);
      if (value === undefined) {
        if (!awaited.has(name)) void qc.invalidateQueries({ queryKey: key, exact: true });
        continue;
      }
      if ((qc.getQueryState(key)?.dataUpdatedAt ?? 0) > since) continue;
      qc.setQueryData(key, value);
    }
    if (Object.keys(boot.parts).length > 0) qc.setQueryData(keys.boot(orgId), Date.now());
  });
}

/**
 * Reads a workspace's first screen in one request (`GET …/boot`) and seeds every list it holds. One read at a time
 * per workspace: a second ask joins the first. `force`: even when the lists are fresh (a catch-up after the socket was
 * away). Resolves false when nothing was read: a fake without it, an older server (404) or a failure; then the lists it
 * would have brought are marked, and each one shown reads on its own.
 */
export function readBoot(qc: QueryClient, api: ApiClient, orgId: string, { force = false } = {}): Promise<boolean> {
  const boot = api.orgs.boot?.bind(api.orgs);
  if (!boot) return Promise.resolve(false);
  const reads = bootReads.get(qc) ?? new Map<string, BootRead>();
  bootReads.set(qc, reads);
  const going = reads.get(orgId);
  if (going) return going.landed;
  const last = qc.getQueryState(keys.boot(orgId))?.dataUpdatedAt ?? 0;
  if (!force && Date.now() - last < BOOT_FRESH_MS) return Promise.resolve(true);
  const since = Date.now();
  // A sign-out or another account while the read is out clears the cache (the signed-in person's `me` goes with it):
  // the answer, made with the session that asked, must never put that person's lists back.
  let cleared = false;
  const stopWatching = qc.getQueryCache().subscribe((event) => {
    if (event.type === "removed" && event.query.queryKey[0] === keys.me[0]) cleared = true;
  });
  booting.set(orgId, (booting.get(orgId) ?? 0) + 1);
  const awaited = new Set<WorkspaceBootPart>();
  // Sent once the page that opens in the same turn asked for its own: a conversation's messages go out before the lists.
  const answer = Promise.resolve()
    .then(() => boot(orgId))
    .then((parts) => (cleared ? null : parts))
    .catch(() => null);
  const landed = answer
    .then((parts) => {
      seedBoot(qc, orgId, parts ?? { parts: {} }, since, awaited);
      return parts !== null;
    })
    .finally(() => {
      stopWatching();
      const left = (booting.get(orgId) ?? 1) - 1;
      if (left > 0) booting.set(orgId, left);
      else booting.delete(orgId);
      reads.delete(orgId);
    });
  reads.set(orgId, { since, answer, landed, awaited });
  return landed;
}

/**
 * A workspace's first screen in one read when it opens (ADR 0268): call it in the signed-in layout, above the
 * screens. It starts while the layout draws, before the screens' own reads would go out on mounting, so the lists they
 * show wait for it, kept from the saved copy (`unlessBooting`) or not (`bootFirst`), instead of each asking. Once per
 * workspace opened; the lists' own routes refresh them from then on.
 */
export function useBoot(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const started = useRef<string | null>(null);
  if (orgId && started.current !== orgId) {
    started.current = orgId;
    rememberWorkspace(qc, api, orgId);
    void readBoot(qc, api, orgId);
  }
}

export const meQuery = (api: ApiClient) =>
  // Kept for good: the device snapshot (`snapshot.ts`) is dropped when `me` leaves the cache.
  queryOptions({
    queryKey: keys.me,
    queryFn: () => api.account.me(),
    staleTime: 30_000,
    gcTime: Number.POSITIVE_INFINITY,
  });
export const authConfigQuery = (api: ApiClient) =>
  queryOptions({ queryKey: keys.authConfig, queryFn: () => api.account.authConfig(), staleTime: 60_000 });
export const instanceQuery = (api: ApiClient) =>
  queryOptions({ queryKey: keys.instance, queryFn: () => api.system.instance(), staleTime: 60_000 });
export const channelsQuery = (api: ApiClient, orgId: string) =>
  queryOptions({
    queryKey: keys.channels(orgId),
    queryFn: bootFirst("channels", orgId, () => api.chat.channels(orgId)),
    staleTime: 30_000,
    refetchOnMount: unlessBooting,
    ...BACK_TO_TAB,
  });

/** The workspace's people (`usePeople`); also for a `select` of one person. */
export const peopleQuery = (api: ApiClient, orgId: string) =>
  queryOptions({ queryKey: keys.people(orgId), queryFn: () => api.orgs.people(orgId), staleTime: 30_000 });

/**
 * How often the agents' statuses are asked again: presence also follows time (busy after 2 minutes on one run, away
 * after 30 idle), which no event says. With the realtime socket open, `agent.status` brings every other change.
 */
export const AGENT_STATUS_POLL_MS = 30_000;
export const AGENT_STATUS_POLL_LIVE_MS = 120_000;

/** The agents' statuses (`useAgentStatuses`); also for a `select` of one agent. */
export const agentStatusQuery = (api: ApiClient, orgId: string) =>
  queryOptions({
    queryKey: keys.agentStatus(orgId),
    queryFn: bootFirst("agentStatus", orgId, () => api.agents.statuses(orgId)),
    staleTime: 15_000,
    refetchOnMount: unlessBooting,
    refetchInterval: () => (realtimeOpen() ? AGENT_STATUS_POLL_LIVE_MS : AGENT_STATUS_POLL_MS),
    enabled: orgId.length > 0,
  });

/** Which agents have an AI (`useAiStatus`); also for a `select` of one agent. */
export const aiStatusQuery = (api: ApiClient, orgId: string) =>
  queryOptions({
    queryKey: keys.aiStatus(orgId),
    queryFn: () => api.agents.aiStatus(orgId),
    staleTime: 30_000,
    enabled: orgId.length > 0,
  });
/**
 * An invitation's preview (its page, and the sign-in that leads to it). One that got no answer is asked twice more:
 * the server may be restarting, and it's no expired link.
 */
export const invitationQuery = (api: ApiClient, token: string) =>
  queryOptions({
    queryKey: keys.invitation(token),
    queryFn: () => api.orgs.previewInvitation(token),
    retry: (count, error) => count < 2 && noAnswer(error),
  });
/** An email invitation that no longer opens: accepted or expired (ADR 0090). */
export const invitationStateQuery = (api: ApiClient, token: string) =>
  queryOptions({
    queryKey: keys.invitationState(token),
    queryFn: () => api.orgs.invitationState(token),
    retry: false,
  });

// ── Account ─────────────────────────────────────────────────────────────────

/**
 * The signed-in person. `qc.clear()` (a sign-in, a sign-out, a session that ended) takes `me` out of the cache without
 * telling who reads it, so a reader renders again whenever the cache's `me` is removed or made anew: `useQuery` reads
 * the one in the cache on that render. Without it, a screen drawn from `me` outlasts its session.
 */
export function useMe() {
  const result = useQuery(meQuery(useApi()));
  const cache = useQueryClient().getQueryCache();
  const current = () => cache.get(ME_HASH);
  useSyncExternalStore(
    useCallback((changed: () => void) => onQueryEvent(cache, ME_HASH, ["added", "removed"], changed), [cache]),
    current,
    current,
  );
  return result;
}

type QueryEventType = QueryCacheNotifyEvent["type"];
type QueryReader = { types: readonly QueryEventType[]; changed: () => void };

/**
 * One cache listener for every reader of one query (`useMe`, `useCachedMessages`): the cache calls each listener on
 * each of its events (every observer a row adds included), and a long conversation has hundreds of readers.
 */
const queryReaders = new WeakMap<QueryCache, { byHash: Map<string, Set<QueryReader>>; stop: () => void }>();
function onQueryEvent(cache: QueryCache, hash: string, types: readonly QueryEventType[], changed: () => void) {
  let entry = queryReaders.get(cache);
  if (!entry) {
    const byHash = new Map<string, Set<QueryReader>>();
    const stop = cache.subscribe((e) => {
      for (const r of byHash.get(e.query.queryHash) ?? []) if (r.types.includes(e.type)) r.changed();
    });
    entry = { byHash, stop };
    queryReaders.set(cache, entry);
  }
  const { byHash, stop } = entry;
  const readers = byHash.get(hash) ?? new Set<QueryReader>();
  byHash.set(hash, readers);
  // After the render in course, never during it: the first reader to render makes the query, which says `added`.
  const reader = { types, changed: notifyManager.batchCalls(changed) };
  readers.add(reader);
  return () => {
    readers.delete(reader);
    if (readers.size > 0) return;
    if (byHash.get(hash) === readers) byHash.delete(hash);
    if (byHash.size > 0) return;
    stop();
    queryReaders.delete(cache);
  };
}
export const useAuthConfig = () => useQuery(authConfigQuery(useApi()));

/** The largest file this server takes, in bytes (ADR 0328); 256 MB until it says, and for one too old to say. */
export const useMaxFileBytes = () => useAuthConfig().data?.maxFileBytes ?? MAX_UPLOAD_BYTES;

/** Whether what a person asked for may go out without a card (`approvalsLevelText`); no until the server says. */
export const useAskedMeansApproved = () => useAuthConfig().data?.askedMeansApproved === true;

/** Who I am to the support chat (`AuthConfig.supportChat`), read once per session: it only changes with who I am. */
export function useSupportChatIdentity() {
  const api = useApi();
  return useQuery({
    queryKey: keys.supportChatIdentity,
    queryFn: () => api.account.supportChatIdentity(),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** When this app started: a `me` from before it is the device's snapshot (`snapshot.ts`), not the server's answer. */
const STARTED_AT = Date.now();

/**
 * Who the apps' trackers run for (ADR 0274), as the server said since this app started: the snapshot's `me` may be from
 * before they turned it off elsewhere, or from a place where nobody asks first. `personId` undefined: not known yet
 * (the server didn't answer); null: nobody is signed in.
 */
export function useAnalyticsPerson() {
  const { data, dataUpdatedAt } = useMe();
  const known = data !== undefined && dataUpdatedAt >= STARTED_AT;
  const user = data?.user;
  return {
    personId: known ? (user?.id ?? null) : undefined,
    allows: user?.productAnalytics !== false,
    unasked: user?.productAnalyticsAsk === true,
  };
}

/**
 * The person's product analytics switch (ADR 0274; the onboarding's line, the account's settings): `shown` only where
 * the server collects, `on` as `me` says it, `ask` while the law wants their yes first and they didn't answer. Turning it
 * off stops at once, before the server answers (a save that fails puts it back); turning it on waits for the server to
 * have their yes.
 */
export function useAnalyticsSwitch() {
  const api = useApi();
  const qc = useQueryClient();
  const shown = Boolean(useAuthConfig().data?.analytics);
  const user = useMe().data?.user;
  const on = user?.productAnalytics !== false;
  const ask = user?.productAnalyticsAsk === true;
  const put = (choice: Pick<Me["user"], "productAnalytics" | "productAnalyticsAsk">) => {
    const now = qc.getQueryData<Me>(keys.me);
    if (now) qc.setQueryData<Me>(keys.me, { ...now, user: { ...now.user, ...choice } });
  };
  const chosen = (value: boolean) => put({ productAnalytics: value, productAnalyticsAsk: false });
  const save = useMutation({
    mutationFn: (value: boolean) => api.account.setProductAnalytics(value),
    onMutate: (value) => {
      if (!value) chosen(false);
      return { productAnalytics: on, productAnalyticsAsk: ask };
    },
    onSuccess: (_r, value) => chosen(value),
    onError: (_e, _value, was) => was && put(was),
  });
  return { shown, on, ask, set: (value: boolean) => save.mutate(value), saving: save.isPending };
}

/**
 * How Lodi knows me in a Google Meet, read only where something shows it (`enabled`). No event tells it changed, so it
 * is read again as the app comes back to the front: from Google's page, or from another device.
 */
export function useMeetingGoogle(enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: keys.meetingGoogle,
    queryFn: () => api.meetingGoogle.get(),
    enabled,
    refetchOnWindowFocus: "always",
  });
}

/**
 * My outside chat surface and links (ADR 0187), asked only where the server bridges one. Live through
 * `surface_link.changed` (`applyUnreadEvent`). `surfaceRowOf` (lib/surface-links) turns it into what the row shows.
 */
export function useSurfaceLinks() {
  const api = useApi();
  const bridged = useAuthConfig().data?.surface === true;
  return useQuery({ queryKey: keys.surfaceLinks, queryFn: () => api.surfaces.list(), enabled: bridged });
}

/**
 * Whether Linked accounts holds anything for me: a surface I may link, or the Google account Lodi knows me by in
 * meetings. Undefined until that is known.
 */
export function useLinksShown(): boolean | undefined {
  const bridged = useAuthConfig().data?.surface === true;
  const surfaces = useSurfaceLinks().data;
  const google = useMeetingGoogle();
  // An older server names its one surface alone. Not read with lib/surface-links: it brings the connectors' code along.
  const offered = surfaces?.surfaces ?? (surfaces?.surface ? [surfaces] : []);
  if (offered.some((s) => s.allowed) || google.data?.available) return true;
  return google.isPending || (bridged && !surfaces) ? undefined : false;
}

/**
 * A code to type on the surface (`surface`, an id; left out, the chat surface), answering in `orgId` once confirmed.
 * Changes no link, so nothing reads again.
 */
export function useMintSurfaceCode() {
  const api = useApi();
  return useMutation({
    mutationFn: (input: { orgId: string; surface?: string }) => api.surfaces.mintCode(input.orgId, input.surface),
    meta: { silent: true },
  });
}

/** A refusal often means the link changed elsewhere, so the list reads again whatever the answer. */
function useSurfaceLinkMutation<T, R>(run: (input: T) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: run,
    meta: { silent: true },
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.surfaceLinks }),
  });
}

/** "This is me": the pending link becomes active. `digits`: the two the surface's chat shows, for a link asked for there. */
export function useConfirmSurfaceLink() {
  const api = useApi();
  return useSurfaceLinkMutation((input: { linkId: string; digits?: string }) =>
    api.surfaces.confirm(input.linkId, input.digits),
  );
}

/** Cancels a pending link or unlinks an active one. */
export function useRemoveSurfaceLink() {
  const api = useApi();
  return useSurfaceLinkMutation((linkId: string) => api.surfaces.remove(linkId));
}

/** Chooses the workspace my link on the surface answers in; the links are read again after. */
export function useSetSurfaceWorkspace() {
  const api = useApi();
  return useSurfaceLinkMutation((input: { linkId: string; orgId: string }) =>
    api.surfaces.setWorkspace(input.linkId, input.orgId),
  );
}

/** Changes my unread nudge on the surface (ADR 0234); the links are read again after. */
export function useSetSurfaceNudge() {
  const api = useApi();
  return useSurfaceLinkMutation((input: { linkId: string } & Partial<SurfaceNudge>) => {
    const { linkId, ...nudge } = input;
    return api.surfaces.setNudge(linkId, nudge);
  });
}

/** The GitHub "linked" email's "This wasn't me", by its token; works signed out. */
export function useUndoGitHubLink() {
  const api = useApi();
  return useMutation({ mutationFn: (token: string) => api.githubApp.undoLink(token), meta: { silent: true } });
}

/** The "linked" email's undo, by its token; works signed out. */
export function useUndoSurfaceLink() {
  const api = useApi();
  return useSurfaceLinkMutation((token: string) => api.surfaces.undo(token));
}
export const useHealth = () => {
  const api = useApi();
  return useQuery({ queryKey: keys.health, queryFn: () => api.system.health(), staleTime: 5 * 60_000 });
};

/** The usage report's switch: `null` for everyone but the installation's owner. */
export const useServerTelemetry = () => {
  const api = useApi();
  return useQuery({ queryKey: keys.telemetry, queryFn: () => api.system.telemetry() });
};

export function useSetServerTelemetry() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => api.system.setTelemetry(enabled),
    onSuccess: (telemetry) => qc.setQueryData(keys.telemetry, telemetry),
  });
}

/** A problem report gathered for the person to read before sending; asked again each time the dialog opens. */
export const useProblemReportPreview = (input: ProblemReportPreviewInput, enabled: boolean) => {
  const api = useApi();
  return useQuery({
    queryKey: ["problem-report", input] as const,
    queryFn: () => api.system.previewProblemReport(input),
    enabled,
    // A changed input keeps the report on screen until the new one comes (`isPlaceholderData`): nothing jumps.
    placeholderData: (prev) => prev,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
};

export function useSendProblemReport() {
  const api = useApi();
  // The dialog says why it failed, with its way out, under its buttons.
  return useMutation({
    mutationFn: (input: ProblemReportSendInput) => api.system.sendProblemReport(input),
    meta: { silent: true },
  });
}

/** The installation's Jev key: `null` for everyone but its owner on a self-hosted server. */
export const useJevKey = () => {
  const api = useApi();
  return useQuery({ queryKey: keys.jev, queryFn: () => api.system.jev() });
};

function useJevChange<T>(change: (api: ApiClient, input: T) => Promise<JevKey>, silent = false) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => change(api, input),
    onSuccess: (jev) => {
      qc.setQueryData(keys.jev, jev);
      // The key is the server's: who picks the agents may change in every workspace.
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[3] === "ai-status" });
    },
    // A refused key is said under its field.
    ...(silent ? { meta: { silent: true } } : {}),
  });
}
export const useSaveJevKey = () => useJevChange((api, input: JevKeyInput) => api.system.saveJev(input), true);
export const useCheckJevKey = () => useJevChange<void>((api) => api.system.checkJev());
export const useRemoveJevKey = () => useJevChange<void>((api) => api.system.removeJev());

/** The installation's GIPHY key (ADR 0091): `null` for everyone but its owner on a self-hosted server. */
export const useGifKey = () => {
  const api = useApi();
  return useQuery({ queryKey: keys.gifKey, queryFn: () => api.system.gifKey() });
};

function useGifKeyChange<T>(change: (api: ApiClient, input: T) => Promise<GifKey>, silent = false) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => change(api, input),
    onSuccess: (gifKey) => {
      qc.setQueryData(keys.gifKey, gifKey);
      // The key is the server's: every workspace's GIFs come and go with it (`gifsAvailable`, the picker's tab).
      void qc.invalidateQueries({
        predicate: (q) => q.queryKey[0] === "org" && (q.queryKey[2] === "settings" || q.queryKey[2] === "gifs"),
      });
    },
    // A refused key is said under its field.
    ...(silent ? { meta: { silent: true } } : {}),
  });
}
export const useSaveGifKey = () => useGifKeyChange((api, apiKey: string) => api.system.saveGifKey(apiKey), true);
export const useRemoveGifKey = () => useGifKeyChange<void>((api) => api.system.removeGifKey());

/** The installation's speech engine (ADR 0100): `null` for everyone but its owner on a self-hosted server. */
export const useSpeechKey = () => {
  const api = useApi();
  return useQuery({ queryKey: keys.speechKey, queryFn: () => api.system.speechKey() });
};

function useSpeechKeyChange<T>(change: (api: ApiClient, input: T) => Promise<SpeechKey>, silent = false) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => change(api, input),
    onSuccess: (speechKey) => {
      qc.setQueryData(keys.speechKey, speechKey);
      // The engine is the server's: every workspace's microphone comes and goes with it (`voiceAvailable`).
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[2] === "settings" });
    },
    // A refused key is said under its field.
    ...(silent ? { meta: { silent: true } } : {}),
  });
}
export const useSaveSpeechKey = () =>
  useSpeechKeyChange((api, input: SpeechKeyInput) => api.system.saveSpeechKey(input), true);
export const useRemoveSpeechKey = () => useSpeechKeyChange<void>((api) => api.system.removeSpeechKey());

/** The speech model on this server's computer (ADR 0100), for its owner; polled while it downloads or starts. */
export const useSpeechLocal = (enabled = true) => {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.speechLocal,
    enabled,
    queryFn: async () => {
      const was = qc.getQueryData<LocalSpeech | null>(keys.speechLocal)?.status.state;
      const view = await api.system.speechLocal();
      // Ready or failed now: `speechState` changed in every workspace.
      if (was && was !== view?.status.state) {
        void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[2] === "settings" });
      }
      return view;
    },
    refetchInterval: (q) => {
      const s = q.state.data?.status.state;
      return s === "downloading" || s === "starting" ? 1000 : false;
    },
  });
};

function useSpeechLocalChange(change: (api: ApiClient) => Promise<LocalSpeech>) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => change(api),
    onSuccess: (view) => {
      qc.setQueryData(keys.speechLocal, view);
      // `speechState` follows it in every workspace.
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[2] === "settings" });
    },
  });
}
export const useInstallSpeechLocal = () => useSpeechLocalChange((api) => api.system.installSpeechLocal());
export const useRemoveSpeechLocal = () => useSpeechLocalChange((api) => api.system.removeSpeechLocal());

/**
 * The server's Web Push key (ADR 0071): `null` when this server has Web Push off. Asked only where this
 * browser could take pushes (`enabled`); the key changes only when the server's does.
 */
export const useWebPushKey = (enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.webPushKey, queryFn: () => api.push.webKey(), enabled, staleTime: 60 * 60_000 });
};

/** How often `useClosingMe` asks `GET /me` again: no event says that a deletion was undone. */
export const CLOSING_POLL_MS = 30_000;

/**
 * `GET /me` while a workspace's line on top, or an account's screen, says it is being deleted: every 30 s and whenever
 * the app comes back to the front, so a restore shows at once and a deletion done drops it from the list.
 */
export const useClosingMe = () =>
  useQuery({ ...meQuery(useApi()), refetchInterval: CLOSING_POLL_MS, refetchOnWindowFocus: "always" });

/**
 * Brings my account back; `GET /me` then opens its workspaces again. Refused for no session (deleting the account
 * ended them all): nobody is signed in, as `GET /me` says with the same answer, so the screen that offered it yields.
 */
export function useRestoreAccount() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.account.restore(),
    onSuccess: () => qc.refetchQueries({ queryKey: keys.me }),
    onError: (error) => {
      if (sessionEnded(error)) qc.setQueryData(keys.me, null);
    },
  });
}

/** What deleting my account would do (`GET /account/deletion`): asked anew each time. */
export const useAccountDeletionPlan = (enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.accountDeletion,
    queryFn: () => api.account.deletionPlan(),
    enabled,
    staleTime: 0,
    gcTime: 0,
  });
};

/**
 * Deletes the workspace (owners), with the proof that it's them (the emailed code, or the password). Its line on top
 * shows here at once, and through `org.deleting` everywhere else. The dialog says its refusals.
 */
export function useDeleteWorkspace(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (proof: DeletionProofInput) => api.orgs.deleteWorkspace(orgId, proof),
    meta: { silent: true },
    onSuccess: ({ dueAt }) => {
      const me = qc.getQueryData<Me | null>(keys.me);
      setOrgDeletion(qc, orgId, {
        dueAt,
        requestedAt: new Date().toISOString(),
        requestedBy: me ? { id: me.user.id, name: me.user.name } : null,
      });
      void qc.invalidateQueries({ queryKey: keys.me });
    },
  });
}

/** Resets a workspace (owners): its apps read everything again when it is done (`org.reset`). */
export function useResetWorkspace(orgId: string) {
  const api = useApi();
  return useMutation({
    mutationFn: (proof: DeletionProofInput) => api.orgs.reset(orgId, proof),
    meta: { silent: true },
  });
}

/** Restores a workspace being deleted (owners): it opens again for everyone. */
export function useRestoreWorkspace(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.orgs.restore(orgId),
    onSuccess: () => {
      setOrgDeletion(qc, orgId, null);
      // An unfinished one resumes its onboarding: `GET /me` says so again.
      void qc.invalidateQueries({ queryKey: keys.me });
    },
  });
}

/**
 * Its payer's move of the workspace's plan to another workspace of theirs (ADR 0079): where it can go
 * (`planMoveTargets`, none for anyone else), `start` for one of them (`onError` where no toast says a refusal by
 * itself), and once asked, the name of the workspace it is on its way to. The billing service moves it within a minute.
 */
export function usePlanMove(orgId: string) {
  const api = useApi();
  const orgs = useMe().data?.organizations ?? [];
  const from = orgs.find((o) => o.id === orgId);
  const targets = from ? planMoveTargets(orgs, from) : [];
  const move = useMutation({ mutationFn: (to: string) => api.orgs.movePlan(orgId, to) });
  const [movedTo, setMovedTo] = useState<string | null>(null);
  const start = (to: Pick<OrgSummary, "id" | "name">, onError?: (error: Error) => void) =>
    move.mutate(to.id, { onSuccess: () => setMovedTo(to.name), onError });
  return { targets, move, movedTo, start };
}
export type PlanMove = ReturnType<typeof usePlanMove>;

// ── Organization ────────────────────────────────────────────────────────────

/** The workspace's accent color (admins, ADR 0193): `GET /me` carries it to every app, this one at once. */
export function useSetOrgAccent(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (accent: string | null) => api.orgs.setAccent(orgId, accent),
    onSuccess: ({ accent }) => {
      qc.setQueryData<Me>(keys.me, (me) =>
        me ? { ...me, organizations: me.organizations.map((o) => (o.id === orgId ? { ...o, accent } : o)) } : me,
      );
      void qc.invalidateQueries({ queryKey: keys.me });
    },
  });
}

export const membersQuery = (api: ApiClient, orgId: string) =>
  queryOptions({
    queryKey: keys.members(orgId),
    queryFn: bootFirst("members", orgId, () => api.orgs.members(orgId)),
    staleTime: 30_000,
    refetchOnMount: unlessBooting,
    ...BACK_TO_TAB,
  });

export const useMembers = (orgId: string) => useQuery(membersQuery(useApi(), orgId));

export function useChangeRole(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const via = useCardVia();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Role }) => api.orgs.changeRole(orgId, userId, role, via),
    // The person's row shows the new role at once; the roles and `me` are read again behind it.
    ...optimistic(qc, ({ userId, role }: { userId: string; role: Role }) => [
      edit<Member[]>(keys.members(orgId), (list) => list.map((m) => (m.userId === userId ? { ...m, role } : m))),
      edit<Person[]>(keys.people(orgId), (list) => list.map((p) => (p.userId === userId ? { ...p, role } : p))),
    ]),
    onSettled: () => void refreshRoles(qc, orgId),
  });
}

/** Roles changed: the roles, the people (their roles) and `me` (what you may do now) are read again. */
export const refreshRoles = (qc: QueryClient, orgId: string) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: keys.roles(orgId) }),
    qc.invalidateQueries({ queryKey: keys.people(orgId) }),
    qc.invalidateQueries({ queryKey: keys.members(orgId) }),
    qc.invalidateQueries({ queryKey: keys.me }),
  ]);

/** The workspace's roles, top first, and the permission areas (ADR 0085). */
export const rolesQuery = (api: ApiClient, orgId: string) =>
  queryOptions({
    queryKey: keys.roles(orgId),
    queryFn: bootFirst("roles", orgId, () => api.roles.list(orgId)),
    staleTime: 30_000,
    refetchOnMount: unlessBooting,
  });

export const useRoles = (orgId: string) => useQuery(rolesQuery(useApi(), orgId));

/** `silent`: the caller shows a failure itself (in its dialog). */
export function useCreateRole(orgId: string, silent = false) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent },
    mutationFn: (input: RoleInput) => api.roles.create(orgId, input),
    onSettled: () => refreshRoles(qc, orgId),
  });
}

/**
 * Changes a role at once on screen (the toggles save by themselves), then reads the truth back. `silent`: the caller
 * shows a failure itself.
 */
export function useUpdateRole(orgId: string, silent = false) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent },
    mutationFn: ({ roleId, patch }: { roleId: string; patch: Partial<RoleInput> }) =>
      api.roles.update(orgId, roleId, patch),
    onMutate: async ({ roleId, patch }) => {
      await qc.cancelQueries({ queryKey: keys.roles(orgId) });
      const before = qc.getQueryData<OrgRoles>(keys.roles(orgId));
      if (before)
        qc.setQueryData<OrgRoles>(keys.roles(orgId), {
          ...before,
          roles: before.roles.map((r) => (r.id === roleId ? { ...r, ...patch } : r)),
        });
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(keys.roles(orgId), ctx.before);
    },
    onSettled: () => void refreshRoles(qc, orgId),
  });
}

/** `silent`: the caller shows a failure itself (in its dialog). */
export function useDeleteRole(orgId: string, silent = false) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent },
    mutationFn: (roleId: string) => api.roles.remove(orgId, roleId),
    onSettled: () => refreshRoles(qc, orgId),
  });
}

export function useReorderRoles(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api.roles.reorder(orgId, ids),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: keys.roles(orgId) });
      const before = qc.getQueryData<OrgRoles>(keys.roles(orgId));
      if (before) {
        const at = new Map(ids.map((id, i) => [id, i]));
        qc.setQueryData<OrgRoles>(keys.roles(orgId), {
          ...before,
          roles: [...before.roles]
            .map((r) => (at.has(r.id) ? { ...r, position: at.get(r.id) ?? r.position } : r))
            .sort(
              (a, b) => (a.kind === "everyone" ? 1 : 0) - (b.kind === "everyone" ? 1 : 0) || a.position - b.position,
            ),
        });
      }
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(keys.roles(orgId), ctx.before);
    },
    onSettled: () => void refreshRoles(qc, orgId),
  });
}

/**
 * "Quem pode…": who holds one row, `everyone` and the roles in one call (`PUT …/permissions/{row}`); the roles it
 * answers with replace the cached ones. `silent`: the caller shows a failure itself.
 */
export function useSetRowHolders(orgId: string, silent = false) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent },
    mutationFn: ({ row, holders }: { row: string; holders: RowHolders }) => api.roles.setRow(orgId, row, holders),
    onSuccess: (roles) => qc.setQueryData(keys.roles(orgId), roles),
    onSettled: () => void refreshRoles(qc, orgId),
  });
}

/**
 * Sets a person's roles (exactly these). `mailLossSeen`: the mailboxes they were told agents lose
 * (`api.roles.mailLoss`); one given since refuses it with `agent.mail_loss_changed`, to ask again.
 */
export function useSetMemberRoles(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const via = useCardVia();
  return useMutation({
    mutationFn: ({ userId, roleIds, mailLossSeen }: { userId: string; roleIds: string[]; mailLossSeen?: string[] }) =>
      api.roles.setFor(orgId, userId, roleIds, via, mailLossSeen),
    onMutate: async ({ userId, roleIds }) => {
      await qc.cancelQueries({ queryKey: keys.people(orgId) });
      const before = qc.getQueryData<Person[]>(keys.people(orgId));
      if (before)
        qc.setQueryData<Person[]>(
          keys.people(orgId),
          before.map((p) => (p.userId === userId ? { ...p, roleIds } : p)),
        );
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(keys.people(orgId), ctx.before);
    },
    onSettled: () => void refreshRoles(qc, orgId),
  });
}

/** What removing this person (or leaving) does, while the confirmation is open. */
export const useRemovalPreview = (orgId: string, userId: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: ["org", orgId, "removal", userId],
    queryFn: () => api.orgs.removal(orgId, userId ?? ""),
    enabled: userId !== null,
    staleTime: 0,
  });
};

/** Removes a member, or leaves: the row goes at once; their agents' new owner and the counts follow. */
export function useRemoveMember(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const via = useCardVia();
  return useMutation({
    mutationFn: (userId: string) => api.orgs.removeMember(orgId, userId, via),
    onMutate: async (userId) => {
      await qc.cancelQueries({ queryKey: keys.people(orgId) });
      const before = qc.getQueryData<Person[]>(keys.people(orgId));
      if (before)
        qc.setQueryData<Person[]>(
          keys.people(orgId),
          before.filter((p) => p.userId !== userId),
        );
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(keys.people(orgId), ctx.before);
    },
    onSettled: () => {
      for (const key of [keys.people(orgId), keys.members(orgId), keys.overview(orgId), keys.agents(orgId), keys.me])
        void qc.invalidateQueries({ queryKey: key });
    },
  });
}

export const useInvitations = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.invitations(orgId), queryFn: () => api.orgs.invitations(orgId), enabled });
};

export function useRevokeInvitation(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.orgs.revokeInvitation(orgId, id),
    // The invitation leaves the pending lists at once.
    ...optimistic(qc, (id: string) => [
      edit<Invitation[]>(keys.invitations(orgId), without<Invitation>(id)),
      edit<InvitationWithStatus[]>(keys.allInvitations(orgId), without<InvitationWithStatus>(id)),
    ]),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.invitations(orgId) }),
  });
}

// ── Agents ──────────────────────────────────────────────────────────────────

/** The agents my lists and pickers name: a private agent (`listed: false`) stays out for whom it is unlisted. */
const listedAgents = (list: Agent[]) => list.filter((a) => a.listed !== false);

/** The team's agents my lists name (`listed`); the directories resolve every agent's name and face (`useAllAgents`). */
export const useAgents = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    ...agentsQuery(api, orgId),
    enabled,
    select: listedAgents,
  });
};

/**
 * Every agent of the team the server sent, unlisted ones too (`listed: false`): only for the directories, which name a
 * message's author and open a link to its public card. A list or picker reads `useAgents`.
 */
export const agentsQuery = (api: ApiClient, orgId: string) =>
  queryOptions({
    queryKey: keys.agents(orgId),
    queryFn: bootFirst("agents", orgId, () => api.agents.list(orgId)),
    staleTime: 30_000,
    refetchOnMount: unlessBooting,
    ...BACK_TO_TAB,
  });

export const useAllAgents = (orgId: string) => useQuery(agentsQuery(useApi(), orgId));

export const formerAgentsQuery = (api: ApiClient, orgId: string) =>
  queryOptions({
    queryKey: keys.formerAgents(orgId),
    queryFn: bootFirst("formerAgents", orgId, () => api.agents.former(orgId)),
    staleTime: 30_000,
    refetchOnMount: unlessBooting,
  });

/** Agents no longer in the team: the directories name their old messages with these (fresh with `useAgents`). */
export const useFormerAgents = (orgId: string) => useQuery(formerAgentsQuery(useApi(), orgId));

/**
 * "Arquivar" from the archive dialog (an agent's page, right click, long press): out of the team's lists at once; a
 * refusal puts it back. `choices`: who takes over what depends on it. The caller's Desfazer is `useUnarchiveAgent`.
 */
export function useArchiveAgent(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, choices }: { agentId: string; choices?: ArchiveChoices }) =>
      api.agents.archive(orgId, agentId, choices),
    ...optimistic(qc, ({ agentId }: { agentId: string }) => [
      edit<Agent[]>(keys.agents(orgId), without<Agent>(agentId)),
    ]),
    onSuccess: () => {
      for (const key of [keys.agents(orgId), keys.formerAgents(orgId), keys.team(orgId)])
        void qc.invalidateQueries({ queryKey: key });
    },
  });
}

/** What depends on an agent, read as its archive dialog opens (fresh each time: it changes as people work). */
export const useArchiveImpact = (orgId: string, agentId: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.archiveImpact(orgId, agentId ?? ""),
    queryFn: () => api.agents.archiveImpact(orgId, agentId as string),
    enabled: agentId !== null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
};

/** Restaurar on an archived agent (Equipe, the phone's Agentes): back in the team and its lists. */
export function useUnarchiveAgent(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (agentId: string) => api.agents.unarchive(orgId, agentId),
    // It leaves the archived list at once; the team's read brings it back there.
    ...optimistic(qc, (agentId: string) => [
      edit<FormerAgent[]>(keys.formerAgents(orgId), without<FormerAgent>(agentId)),
    ]),
    onSuccess: () => {
      for (const key of [keys.agents(orgId), keys.team(orgId)]) void qc.invalidateQueries({ queryKey: key });
    },
  });
}

/** Archived agents back in the team, one after the other (`changeEach`): each one's routines resume with it. */
export function useUnarchiveAgents(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (agentIds: readonly string[]) => changeEach(agentIds, (id) => api.agents.unarchive(orgId, id)),
    onSettled: () =>
      Promise.all(
        [keys.formerAgents(orgId), keys.agents(orgId), keys.team(orgId)].map((queryKey) =>
          qc.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** The team screen: refetched every 30 s and on focus, so new consultations show up. */
export const useTeam = (orgId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.team(orgId),
    queryFn: () => api.agents.team(orgId),
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
};

export const useModels = () => {
  const api = useApi();
  const models = useQuery({ queryKey: keys.models, queryFn: () => api.agents.models(), staleTime: 10 * 60_000 });
  if (models.data?.planModels) learnPlanModels(models.data.planModels);
  return models;
};

/** A catalog model's name ("Claude Haiku 5.5") once the list is in: its id for one the list doesn't have, null before. */
export function useModelLabel() {
  const models = useModels();
  return (id: string) => (models.data ? (models.data.models.find((m) => m.id === id)?.label ?? id) : null);
}

export const useCredentials = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.credentials(orgId), queryFn: () => api.agents.credentials(orgId), enabled });
};

export const usageQuery = (api: ApiClient, orgId: string) =>
  queryOptions({ queryKey: keys.usage(orgId), queryFn: () => api.agents.usage(orgId), staleTime: 30_000 });

/** `data` is null when the person can't see usage (members). */
export const useUsage = (orgId: string) => {
  const api = useApi();
  return useQuery(usageQuery(api, orgId));
};

export function useCreateAgent(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AgentInput) => api.agents.create(orgId, input),
    onSuccess: (_agent, input) => {
      void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
      // The workspace's "N people · N agents" counts it at once (it kept "0 agents" until the next visit).
      void qc.invalidateQueries({ queryKey: keys.overview(orgId) });
      // Made from a card: the card says so (its conversation gets the change live too).
      if (input.proposal) void qc.invalidateQueries({ queryKey: keys.agentProposal(orgId, input.proposal) });
    },
  });
}

/** "Duplicar": the copy joins the list at once, so its page opens on it. */
export function useDuplicateAgent(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, name }: { agentId: string; name: string }) => api.agents.duplicate(orgId, agentId, name),
    onSuccess: ({ agent: copy }) => {
      qc.setQueryData<Agent[]>(keys.agents(orgId), (list) =>
        list?.some((a) => a.id === copy.id) ? list : list && [...list, copy],
      );
      for (const key of [keys.agents(orgId), keys.team(orgId), keys.overview(orgId)])
        void qc.invalidateQueries({ queryKey: key });
    },
  });
}

/** An agent's proposal of a new agent (ADR 0081), by its card's message; `null` id: none. */
export function useAgentProposal(orgId: string, messageId: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: keys.agentProposal(orgId, messageId ?? ""),
    queryFn: () => api.agents.proposal(orgId, messageId ?? ""),
    enabled: Boolean(messageId),
  });
}

/** The right hand's card of a workspace change, whole (its event or a click): in the conversation and its own query. */
export function cacheActionCard(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  where: { channelId: string; messageId: string },
  card: WorkspaceActionCard | PackageCard,
) {
  cacheMessageMeta(qc, orgId, where.channelId, where.messageId, () => ({ actionCard: card }));
  if (card.kind === "agent_package") {
    if (card.state === "installed")
      for (const key of [
        keys.agents(orgId),
        keys.skills(orgId),
        keys.wiki(orgId),
        keys.issues(orgId),
        keys.routines(orgId),
      ])
        void qc.invalidateQueries({ queryKey: key });
    return;
  }
  qc.setQueryData<WorkspaceActionCardView>(keys.actionCard(orgId, where.messageId), (old) =>
    old ? { ...old, card } : old,
  );
}

/** The text of the reviewed package stays off the message and out of offline storage. */
export function usePackageReview(orgId: string, messageId: string, enabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: ["org", orgId, "agent-packages", messageId],
    queryFn: () => part(api, "agentPackages").review(orgId, messageId),
    enabled,
    gcTime: 0,
    retry: false,
  });
}

/** Install (with what the sender chose in the review, `package-choices.ts`) or dismiss a package's card. */
export function useDecidePackage(orgId: string, messageId: string, digest: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ decision, choices }: { decision: "install" | "decline"; choices?: PackageChoices }) =>
      part(api, "agentPackages").decide(orgId, messageId, decision, digest, choices),
    meta: { silent: true },
    onSuccess: ({ channelId, card }) => cacheActionCard(qc, orgId, { channelId, messageId }, card),
  });
}

/** The card where it was sent (the inbox of whoever may): read on its own, since its conversation isn't theirs. */
export function useActionCard(orgId: string, messageId: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: keys.actionCard(orgId, messageId ?? ""),
    queryFn: () => part(api, "actionCards").get(orgId, messageId ?? ""),
    enabled: Boolean(messageId),
  });
}

/**
 * Aplicar, Descartar or Pedir a quem pode on the right hand's card of a workspace change: the card comes back as it is
 * now, and what the change touches (roles, people, channels) is read again.
 */
export function useDecideActionCard(
  orgId: string,
  /** `action`: the card's catalog action. Sent back as `knows` when this build words it, so the server can refuse to
   * apply a change this build would show without saying what it is. */
  where: { channelId: string; messageId: string; action?: string },
) {
  const api = useApi();
  const qc = useQueryClient();
  const knows = (WORKSPACE_ACTION_IDS as readonly string[]).includes(where.action ?? "") ? where.action : undefined;
  return useMutation({
    mutationFn: (decision: "apply" | "dismiss" | "ask") =>
      part(api, "actionCards").decide(orgId, where.messageId, decision, knows),
    // The card says why it was refused, in place (its callers): no toast beside it.
    meta: { silent: true },
    onSuccess: ({ card }) => {
      cacheActionCard(qc, orgId, where, card);
      for (const key of [
        keys.roles(orgId),
        keys.members(orgId),
        keys.channels(orgId),
        keys.invitations(orgId),
        keys.credentials(orgId),
      ])
        void qc.invalidateQueries({ queryKey: key });
    },
    // A refusal may have rewritten the card (what it names moved): read it again before anyone taps a second time.
    // Who reads it from their inbox is not in its conversation, so no event brings them the new card.
    onError: () => void qc.invalidateQueries({ queryKey: keys.actionCard(orgId, where.messageId) }),
  });
}

/**
 * "Criar" on an agent's proposal: the agent as proposed, in one click. The card shows it at once, with what it got;
 * the agents, channels and routines lists take it in.
 */
export function useCreateProposedAgent(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, test, audience }: { messageId: string; test?: boolean; audience?: AgentAudience }) =>
      api.agents.createProposed(
        orgId,
        messageId,
        test || audience ? { ...(test ? { test } : {}), ...(audience ? { audience } : {}) } : undefined,
      ),
    onSuccess: ({ proposal }) => {
      cacheAgentProposal(qc, orgId, proposal, proposal);
      for (const key of [keys.agents(orgId), keys.channels(orgId), keys.routines(orgId)])
        void qc.invalidateQueries({ queryKey: key });
    },
  });
}

/** The right hand's team card as it is now (its mutations and `team.proposal.updated`), in every list of its channel. */
export function cacheTeamCard(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  where: { channelId: string; messageId: string },
  card: TeamProposalCard,
) {
  cacheMessageMeta(qc, orgId, where.channelId, where.messageId, () => ({ actionCard: card }));
}

/** "Criar o time", "Descartar", "Desfazer" and "Ajustar" on the team card: the card comes back as it is now. */
export function useTeamCard(orgId: string, where: { channelId: string; messageId: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const settle = ({ card }: { card: TeamProposalCard }) => {
    cacheTeamCard(qc, orgId, where, card);
    for (const key of [keys.agents(orgId), keys.channels(orgId), keys.routines(orgId)])
      void qc.invalidateQueries({ queryKey: key });
  };
  const { messageId } = where;
  return {
    create: useMutation({
      mutationFn: (audience?: AgentAudience) => api.agents.createTeam(orgId, messageId, audience),
      onSuccess: settle,
    }),
    deny: useMutation({ mutationFn: () => api.agents.denyTeam(orgId, messageId), onSuccess: settle }),
    undo: useMutation({ mutationFn: () => api.agents.undoTeam(orgId, messageId), onSuccess: settle }),
    adjust: useMutation({
      mutationFn: ({
        handle,
        patch,
      }: {
        handle: string;
        patch: Parameters<ApiClient["agents"]["adjustTeamAgent"]>[3];
      }) => api.agents.adjustTeamAgent(orgId, messageId, handle, patch),
      onSuccess: settle,
    }),
  };
}

/** "Ver modelos de time": the six templates in this language. */
export function useTeamTemplates(orgId: string, locale: string, enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: keys.teamTemplates(orgId, locale),
    queryFn: () => api.agents.teamTemplates(orgId, locale),
    enabled,
    staleTime: 60_000,
  });
}

/**
 * "Usar este modelo": its card and the right hand's first question land in the person's DM with it. Made, it stays
 * pending until the team is in the agents' list, its routines and channels read before it: a screen that shows the
 * team (the onboarding's last step, the sidebar) finds them there, and nothing on it changes while it arrives.
 */
export function useApplyTeamTemplate(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ templateId, locale, audience }: { templateId: string; locale?: string; audience?: AgentAudience }) =>
      api.agents.applyTeamTemplate(orgId, templateId, locale, audience),
    onSuccess: async ({ channelId, state }) => {
      void qc.invalidateQueries({ queryKey: keys.messages(orgId, channelId) });
      if (state === "created")
        await Promise.all([
          qc.prefetchQuery({ ...routinesQuery(api, orgId), staleTime: 0 }),
          qc.prefetchQuery({ ...channelsQuery(api, orgId), staleTime: 0 }),
        ]);
      await qc.invalidateQueries({ queryKey: keys.agents(orgId) });
    },
  });
}

/**
 * My newest first-agent proposal (ADR 0264), null while none came. `poll`: read again every that many ms while the
 * onboarding waits for the AI's answer (it has no socket); off by default.
 */
export function useFirstAgents(orgId: string, opts: { poll?: number | false } = {}) {
  const api = useApi();
  return useQuery({
    queryKey: keys.firstAgents(orgId),
    queryFn: () => api.firstAgents.latest(orgId),
    enabled: Boolean(orgId),
    refetchInterval: opts.poll || false,
  });
}

/** "Sem conector? Cole a resposta": the answer pasted from an AI with no connector, kept as my newest proposal. */
export function usePasteFirstAgents(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FirstAgentsInput) => api.firstAgents.paste(orgId, input),
    onSuccess: (proposal) => qc.setQueryData(keys.firstAgents(orgId), proposal),
  });
}

/**
 * "Criar o …": the option at `index` becomes one agent (the same one when picked again). Pending until the agents'
 * list has it, so a screen that shows it next finds it there; the proposal, channels and routines are read again.
 */
export function usePickFirstAgent(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ proposalId, index, replace }: { proposalId: string; index: number; replace?: string | null }) =>
      api.firstAgents.pick(orgId, proposalId, index, replace),
    // The onboarding's pages say what went wrong themselves (a tab that lost the race moves on): no global toast.
    meta: { silent: true },
    onSuccess: async () => {
      for (const key of [keys.firstAgents(orgId), keys.channels(orgId), keys.routines(orgId)])
        void qc.invalidateQueries({ queryKey: key });
      await qc.invalidateQueries({ queryKey: keys.agents(orgId) });
    },
  });
}

/**
 * My first agent from an area of the onboarding (ADR 0264 addendum), its first delivery kept. Pending until the agents'
 * list has it; channels, routines, my first delivery and my DMs are read again.
 */
export function useStartFirstAgent(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FirstAgentStartInput) => api.firstAgents.start(orgId, input),
    // The onboarding's pages say what went wrong themselves (a tab that lost the race moves on): no global toast.
    meta: { silent: true },
    onSuccess: async () => {
      for (const key of [keys.channels(orgId), keys.routines(orgId), keys.firstDelivery(orgId), keys.dms(orgId)])
        void qc.invalidateQueries({ queryKey: key });
      await qc.invalidateQueries({ queryKey: keys.agents(orgId) });
    },
  });
}

/** My first delivery here (ADR 0264 addendum), null when none was kept; `enabled` false skips the read. */
export function useFirstDeliveryRow(orgId: string, enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: keys.firstDelivery(orgId),
    queryFn: () => api.firstAgents.delivery(orgId),
    enabled: Boolean(orgId) && enabled,
  });
}

/** The routine a proposal came with, once its agent is where it reports (the card's "Criar a rotina"). */
export function useCreateProposedRoutine(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => api.agents.proposalRoutine(orgId, messageId),
    onSuccess: (proposal) => {
      cacheAgentProposal(qc, orgId, proposal, proposal);
      void qc.invalidateQueries({ queryKey: keys.routines(orgId) });
    },
  });
}

/** "Pedir a um admin" on an agent's proposal the viewer can't create (ADR 0137): the card says it was sent. */
export function useAskAgentProposal(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => api.agents.askProposal(orgId, messageId),
    // "Sent to …" shows at once; the answer brings who it went to.
    ...optimistic(qc, (messageId: string) =>
      agentProposalEdits(qc, orgId, messageId, { askedAt: new Date().toISOString() }),
    ),
    onSuccess: (proposal) => cacheAgentProposal(qc, orgId, proposal, proposal),
  });
}

/** "Recusar" on an agent's proposal: the card shows it at once. */
export function useDenyAgentProposal(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => api.agents.denyProposal(orgId, messageId),
    ...optimistic(qc, (messageId: string) =>
      agentProposalEdits(qc, orgId, messageId, {
        state: "denied",
        decidedByUserId: meUser(qc)?.id ?? null,
        decidedAt: new Date().toISOString(),
      }),
    ),
    onSuccess: (proposal) => cacheAgentProposal(qc, orgId, proposal, proposal),
  });
}

function agentChanged(qc: QueryClient, orgId: string, agentId: string) {
  void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
  void qc.invalidateQueries({ queryKey: keys.agentDetail(orgId, agentId) });
  void qc.invalidateQueries({ queryKey: keys.overview(orgId) });
  void qc.invalidateQueries({ queryKey: keys.usageReport(orgId) });
}

/**
 * What a save changes on the cached agent, for its pickers and switches (its model, owner, who talks to it and edits
 * it, its look, brakes and approvals). Typed words wait for the answer, so a refusal never takes them from their field:
 * its name and handle (the handle may be taken), role, instructions and budget; and so do a key and a setup.
 */
function agentPatchOf(input: Partial<AgentInput>, agent: Agent): Partial<Agent> {
  const patch: Partial<Agent> = {};
  if (input.model !== undefined) patch.model = input.model;
  if (input.ownerUserId !== undefined) patch.ownerUserId = input.ownerUserId;
  if (input.audience !== undefined) patch.audience = input.audience;
  if (input.editors !== undefined) patch.editors = input.editors;
  if (input.appearance !== undefined) patch.appearance = { ...agent.appearance, ...input.appearance };
  if (input.mediaReplies !== undefined) patch.mediaReplies = input.mediaReplies;
  if (input.voiceId !== undefined) patch.voiceId = input.voiceId;
  if (input.callLook !== undefined) patch.callLook = input.callLook;
  if (input.callPace !== undefined) patch.callPace = input.callPace;
  // Null goes back to the default room: which one that is, the answer says.
  if (input.cameraScene) patch.cameraScene = input.cameraScene;
  if (input.shareOffice !== undefined) patch.shareOffice = input.shareOffice;
  if (input.brakes !== undefined) patch.brakes = { ...BRAKES_DEFAULTS, ...agent.brakes, ...input.brakes };
  // Null follows the workspace's level again: which one that is, the answer says.
  if (input.approvalsLevel) {
    patch.approvalsLevel = input.approvalsLevel;
    patch.approvalsLevelOwn = true;
  }
  return patch;
}

export function useUpdateAgent(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<AgentInput>) => api.agents.update(orgId, agentId, input),
    // A switch or a pick shows at once in the lists and on its page; the answer and the reads below confirm it.
    ...optimistic(qc, (input: Partial<AgentInput>) => [
      edit<Agent[]>(
        keys.agents(orgId),
        patchIn<Agent>(agentId, (a) => ({ ...a, ...agentPatchOf(input, a) })),
      ),
      edit<AgentDetail>(keys.agentDetail(orgId, agentId), (d) => ({
        ...d,
        ...(input.model !== undefined ? { model: input.model } : {}),
        ...(input.ownerUserId !== undefined ? { ownerUserId: input.ownerUserId } : {}),
      })),
    ]),
    onSuccess: (saved) => {
      // The saved agent at once, over what was shown (the lists' own fields stay), before the reads below.
      qc.setQueryData<Agent[]>(keys.agents(orgId), (list) =>
        list?.map((a) => (a.id === saved.id ? { ...a, ...saved } : a)),
      );
      const { name, handle, role, instructions, model, ownerUserId } = saved;
      qc.setQueryData<AgentDetail>(keys.agentDetail(orgId, agentId), (d) =>
        d ? { ...d, name, handle, role, instructions, model, ownerUserId } : d,
      );
      agentChanged(qc, orgId, agentId);
    },
    // What the agent waits on offers "Aprovar sempre" by its level and its owner now (`approveAlwaysOff`).
    onSettled: (_saved, _error, input) => {
      if (input.approvalsLevel !== undefined || input.ownerUserId !== undefined || input.ownerRoleId !== undefined)
        void qc.invalidateQueries({ queryKey: keys.approvals(orgId) });
    },
  });
}

/** Confirms a step of a new agent's setup checklist (ADR 0155 §2); the agent lists show it at once. */
export function useConfirmSetup(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (step: SetupStep) => api.agents.confirmSetup(orgId, agentId, step),
    onSuccess: (saved) => {
      qc.setQueryData<Agent[]>(keys.agents(orgId), (list) =>
        list?.map((a) => (a.id === agentId ? { ...a, setup: saved.setup } : a)),
      );
      agentChanged(qc, orgId, agentId);
    },
  });
}

/** Closes a new agent's checklist on its page (its ×): gone at once; a refusal brings it back as the list is read again. */
export function useCloseSetup(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.agents.closeSetup(orgId, agentId),
    onMutate: () =>
      qc.setQueryData<Agent[]>(keys.agents(orgId), (list) =>
        list?.map((a) => (a.id === agentId && a.setup ? { ...a, setup: { ...a.setup, closed: true as const } } : a)),
      ),
    onSettled: () => agentChanged(qc, orgId, agentId),
  });
}

/**
 * Lets more people talk to the agent. `ask` gets the mailboxes saving `audience` would take from it (only a mailbox's
 * owner gives an agent access to it), maybe none, and nothing is saved without its yes: it asks when they are some or
 * the agent is on someone else's plan (`widenQuestion`). The save sends what was agreed: a mailbox given meanwhile
 * makes the server refuse it, and `ask` gets the new list.
 */
export function useWidenAudience(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: async ({
      audience,
      ask,
    }: {
      audience: AgentAudience;
      ask: (m: ForeignMailbox[]) => Promise<boolean>;
    }) => {
      for (let tries = 1; ; tries++) {
        const mailboxes = await api.agents.mailLoss(orgId, agentId, audience);
        if (!(await ask(mailboxes))) return null;
        const mailLossSeen = mailboxes.map((m) => m.accountId);
        try {
          return await api.agents.update(orgId, agentId, { audience, mailLossSeen });
        } catch (e) {
          if (!(e instanceof ApiError && e.code === "agent.mail_loss_changed") || tries >= 3) throw e;
        }
      }
    },
    onSuccess: (saved) => {
      if (saved) agentChanged(qc, orgId, agentId);
    },
  });
  const widen = (
    audience: AgentAudience,
    ask: (mailboxes: ForeignMailbox[]) => Promise<boolean>,
    onSaved?: () => void,
  ) => save.mutate({ audience, ask }, { onSuccess: (saved) => saved && onSaved?.() });
  /** The same save, awaited: the agent saved, or null when `ask` said no. */
  const saveAsync = (audience: AgentAudience, ask: (mailboxes: ForeignMailbox[]) => Promise<boolean>) =>
    save.mutateAsync({ audience, ask });
  return { widen, saveAsync, busy: save.isPending, done: save.isSuccess && save.data !== null };
}

/** `silent`: the caller shows a failure itself (a refused key, in its dialog with the way to fix it). */
export function useAddCredential(
  orgId: string,
  silent = false,
  /** Where the key is saved instead of the app's own routes (a page opened from the outside chat). */
  agents?: Pick<ApiClient["agents"], "addCredential">,
) {
  const api = useApi();
  const qc = useQueryClient();
  const calls = agents ?? api.agents;
  return useMutation({
    meta: { silent },
    mutationFn: (input: Parameters<ApiClient["agents"]["addCredential"]>[1]) => calls.addCredential(orgId, input),
    onSuccess: () => {
      // An OpenRouter key brings its models into the pickers.
      void qc.invalidateQueries({ queryKey: keys.models });
      return qc.invalidateQueries({ queryKey: keys.credentials(orgId) });
    },
  });
}

/** What an endpoint lists before it is saved (ADR 0146). */
export function useEndpointModels(
  orgId: string,
  /** Where the endpoint is read instead of the app's own routes (a page opened from the outside chat). */
  agents?: Pick<ApiClient["agents"], "endpointModels">,
) {
  const api = useApi();
  const calls = agents ?? api.agents;
  return useMutation({
    mutationFn: (input: Parameters<ApiClient["agents"]["endpointModels"]>[1]) => calls.endpointModels(orgId, input),
  });
}

/** Changes an endpoint's models and prices; its models in the pickers follow. */
export function useSetEndpointModels(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { credentialId: string; models: EndpointModel[] }) =>
      api.agents.setEndpointModels(orgId, input.credentialId, input.models),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.models });
      return qc.invalidateQueries({ queryKey: keys.credentials(orgId) });
    },
  });
}

/** The team map's drag (ADR 0148): the right hand posts a settings card in my DM with it; nothing changes yet. */
export function useProposeChannelMove(orgId: string) {
  const api = useApi();
  return useMutation({
    mutationFn: (input: { agentId: string; fromChannelId: string | null; toChannelId: string; reason: string }) =>
      api.agents.proposeChannelMove(orgId, input),
  });
}

/**
 * Responde a (ADR 0148 addendum): sets who agents report to at once; the team and the agents read again. Resolves with
 * what they were (for Desfazer, the same mutation with it).
 */
export function useSetAgentLines(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (changes: AgentLineChange[]) => api.agents.setLines(orgId, changes),
    // The org chart and the agents' "Responde a" move at once.
    ...optimistic(qc, (changes: AgentLineChange[]) => {
      const to = new Map(changes.map((c) => [c.agentId, c.reportsToAgentId]));
      const moved = <T extends { id: string; reportsToAgentId?: string | null }>(a: T): T =>
        to.has(a.id) ? { ...a, reportsToAgentId: to.get(a.id) ?? null } : a;
      return [
        edit<Agent[]>(keys.agents(orgId), (list) => list.map(moved)),
        edit<Team>(keys.team(orgId), (team) => ({ ...team, agents: team.agents.map(moved) })),
      ];
    }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.team(orgId) });
      void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
      void qc.invalidateQueries({ queryKey: ["org", orgId, "agent"] });
    },
  });
}

// ── Agent groups (ADR 0083) ─────────────────────────────────────────────────

export const agentGroupsQuery = (api: ApiClient, orgId: string) =>
  queryOptions({ queryKey: keys.agentGroups(orgId), queryFn: () => api.agentGroups.list(orgId), staleTime: 30_000 });
export const useAgentGroups = (orgId: string) => useQuery(agentGroupsQuery(useApi(), orgId));

export type AgentGroupAction =
  | { type: "create"; name: string; agentIds?: string[]; channelIds?: string[]; color?: string; icon?: string }
  | ({ type: "update"; groupId: string } & AgentGroupPatch)
  | { type: "remove"; groupId: string }
  | { type: "merge"; groupId: string; into: string }
  | {
      type: "move";
      agentId: string;
      groupId: string | null;
      index?: number;
      /** Desfazer of a move that took the agent's pin off: pinned again at this place. */
      pinAt?: number;
    };

/** The groups as an update or a removal leaves them (a new `index` moves the group there). */
function groupsChanged(
  groups: AgentGroup[],
  action: Extract<AgentGroupAction, { type: "update" | "remove" }>,
): AgentGroup[] {
  if (action.type === "remove") return groups.filter((g) => g.id !== action.groupId);
  const { type: _, groupId, index, ...patch } = action;
  const changed = groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g));
  const group = changed.find((g) => g.id === groupId);
  if (index === undefined || !group) return changed;
  const rest = changed.filter((g) => g.id !== groupId);
  return [...rest.slice(0, index), group, ...rest.slice(index)];
}

/**
 * Every change answers with all the groups. A move shows at once, and goes back if the server refuses it. Agents I put
 * in a group leave my pins (`unpinAgents`), so they land where I put them; `pinnedAt` in a move's result says where one
 * was.
 */
export function useAgentGroupAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const key = keys.agentGroups(orgId);
  const setView = useSetSidebarView(orgId);
  const pinnedAt = (agentId: string) =>
    qc.getQueryData<SidebarView>(keys.sidebarView(orgId))?.pins?.agents.indexOf(agentId) ?? -1;
  const unpin = (ids: readonly string[]) => {
    if (ids.some((id) => pinnedAt(id) >= 0)) setView((now) => unpinAgents(now, ids) ?? now);
  };
  return useMutation({
    mutationFn: (action: AgentGroupAction): Promise<AgentGroup[]> => {
      switch (action.type) {
        case "create":
          return api.agentGroups.create(orgId, {
            name: action.name,
            agentIds: action.agentIds,
            channelIds: action.channelIds,
            color: action.color,
            icon: action.icon,
          });
        case "update": {
          const { type: _, groupId, ...patch } = action;
          return api.agentGroups.update(orgId, groupId, patch);
        }
        case "remove":
          return api.agentGroups.remove(orgId, action.groupId);
        case "merge":
          return api.agentGroups.merge(orgId, action.groupId, action.into);
        case "move":
          return api.agentGroups.move(orgId, action.agentId, { groupId: action.groupId, index: action.index });
      }
    },
    onMutate: async (action) => {
      // A rename, a new look, a new place in the list or a removal shows at once too.
      if (action.type === "update" || action.type === "remove") {
        await qc.cancelQueries({ queryKey: key });
        const before = qc.getQueryData<AgentGroup[]>(key);
        if (before) qc.setQueryData(key, groupsChanged(before, action));
        return { before, pinnedAt: -1 };
      }
      if (action.type !== "move") return undefined;
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<AgentGroup[]>(key);
      if (before) qc.setQueryData(key, moveInGroups(before, action.agentId, action.groupId, action.index));
      const { agentId, pinAt } = action;
      const at = action.groupId ? pinnedAt(agentId) : -1;
      if (pinAt !== undefined) setView((now) => repinAgent(now, agentId, pinAt));
      else if (at >= 0) unpin([agentId]);
      return { before, pinnedAt: at };
    },
    onError: (_error, action, context) => {
      if (context?.before) qc.setQueryData(key, context.before);
      if (action.type === "move" && context && context.pinnedAt >= 0)
        setView((now) => repinAgent(now, action.agentId, context.pinnedAt));
    },
    onSuccess: (groups, action) => {
      qc.setQueryData(key, groups);
      if (action.type === "create") unpin(action.agentIds ?? []);
      // The channels a new sector took, or the ones a deleted or merged sector let go, show in their place (ADR 0240).
      if (action.type === "create" ? action.channelIds?.length : action.type === "remove" || action.type === "merge")
        void qc.invalidateQueries({ queryKey: keys.channels(orgId) });
    },
  });
}

const firstRefusal = (all: readonly PromiseSettledResult<unknown>[]) =>
  all.find((r): r is PromiseRejectedResult => r.status === "rejected")?.reason;

/**
 * Many agents changed at once (Equipe › Lista, Agentes on the phone): who answers for them and their AI's Desfazer in
 * parallel, each its own call; sectors one after the other, as each move reorders the same groups. Agents moved into a
 * sector leave my pins, as a single move does. The result names the agents each change reached and the ones refused.
 */
export function useAgentsBulk(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const setView = useSetSidebarView(orgId);
  const settled = (ids: readonly string[], all: readonly PromiseSettledResult<unknown>[]): AgentsBulkResult => ({
    done: ids.filter((_, i) => all[i]?.status === "fulfilled"),
    failed: ids.filter((_, i) => all[i]?.status !== "fulfilled"),
    error: firstRefusal(all),
  });
  return useMutation({
    mutationFn: async (action: AgentsBulkAction): Promise<AgentsBulkResult> => {
      // Each agent back on its own setup, what new agents start with left as it is.
      const putBack = async (changes: readonly SetupChange[]) => {
        const all = await Promise.allSettled(
          sameSetups(changes).map((b) =>
            api.agents.applySetup(orgId, { setup: b.setup, agentIds: b.agentIds, remember: false }),
          ),
        );
        return { results: all.flatMap((r) => (r.status === "fulfilled" ? r.value : [])), error: firstRefusal(all) };
      };
      if (action.type === "owner") {
        const ids = action.changes.map((c) => c.agentId);
        const all = await Promise.allSettled(
          action.changes.map((c) => api.agents.update(orgId, c.agentId, ownerInput(c))),
        );
        const result = settled(ids, all);
        const saved = all.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
        const aiMoved = saved.flatMap((a) => (a.aiBefore ? [{ agentId: a.id, setup: a.aiBefore }] : []));
        const onApi = aiMoved.flatMap((m) =>
          saved.find((a) => a.id === m.agentId)?.brain?.kind === "model" ? [m.agentId] : [],
        );
        const setups = (action.setups ?? []).filter((s) => result.done.includes(s.agentId));
        if (setups.length === 0) return { ...result, aiMoved, onApi };
        const back = await putBack(setups);
        const ai = setupsOutcome(
          setups.map((s) => s.agentId),
          back.results,
          true,
        );
        return {
          ...result,
          done: result.done.filter((id) => !ai.partial.includes(id)),
          partial: ai.partial,
          error: result.error ?? back.error,
        };
      }
      if (action.type === "setups") {
        const back = await putBack(action.changes);
        return {
          ...setupsOutcome(
            action.changes.map((c) => c.agentId),
            back.results,
            false,
          ),
          error: back.error,
        };
      }
      const done: string[] = [];
      const failed: string[] = [];
      let error: unknown;
      for (const c of action.changes) {
        try {
          qc.setQueryData(
            keys.agentGroups(orgId),
            await api.agentGroups.move(orgId, c.agentId, { groupId: c.groupId, index: c.index }),
          );
          done.push(c.agentId);
        } catch (e) {
          failed.push(c.agentId);
          error ??= e;
        }
      }
      const grouped = action.changes.filter((c) => c.groupId && done.includes(c.agentId)).map((c) => c.agentId);
      if (grouped.length > 0) setView((now) => unpinAgents(now, grouped) ?? now);
      return { done, failed, error };
    },
    onSettled: () => {
      // Each agent's page too (its AI, owner and Autonomia), as a change made there refreshes it.
      for (const key of [...aiLists(orgId), keys.team(orgId), keys.agentGroups(orgId)])
        void qc.invalidateQueries({ queryKey: key });
    },
  });
}

// ── Chat ────────────────────────────────────────────────────────────────────

export const useChannels = (orgId: string) => useQuery(channelsQuery(useApi(), orgId));

/**
 * What a row reads of the channel list (`pick`): it draws again when that changes, never at every unread count or last
 * message the list moves with (a picked object that is equal keeps its identity).
 */
export const useChannelsPick = <T>(orgId: string, pick: (list: Channel[]) => T) =>
  useQuery({ ...channelsQuery(useApi(), orgId), select: pick }).data;

/** One channel's name, for a row that says where something happens (`useChannelsPick`). */
export const useChannelName = (orgId: string, channelId: string | null | undefined) =>
  useChannelsPick(orgId, (list) => (channelId ? list.find((c) => c.id === channelId)?.name : undefined));

/** Whether this channel's exceptions let me call agents in it (ADR 0134); one not in the list (a DM) has none. */
export const useCallsAgentsHere = (orgId: string, channelId: string) =>
  useChannelsPick(orgId, (list) => list.find((c) => c.id === channelId)?.can?.callAgents !== false) ?? true;

/**
 * The channel to call an agent in when my roles don't write to it in a DM (`callChannelOf`). `enabled` false: no
 * request (the agent's channels are only read for the person it concerns).
 */
export function useAgentCallChannel(orgId: string, agentId: string | undefined, enabled = true) {
  const api = useApi();
  const theirs = useQuery({
    queryKey: keys.agentChannels(orgId, agentId ?? ""),
    queryFn: () => api.agents.channels(orgId, agentId ?? ""),
    enabled: enabled && Boolean(agentId),
  });
  return callChannelOf(theirs.data, useChannels(orgId).data);
}

/**
 * `list` with the item `id` taken out and put back, changed by `change`, before the item `beforeId` (at the end when
 * that one isn't there, or with null). A list without the item comes back as it was.
 */
function placedBefore<T extends { id: string }>(
  list: T[],
  id: string,
  beforeId: string | null,
  change: (item: T) => T,
): T[] {
  const item = list.find((x) => x.id === id);
  if (!item) return list;
  const rest = list.filter((x) => x.id !== id);
  const at = beforeId ? rest.findIndex((x) => x.id === beforeId) : -1;
  return at < 0 ? [...rest, change(item)] : [...rest.slice(0, at), change(item), ...rest.slice(at)];
}

/** After any layout change: the channels (their sector and order) and the sectors, which list the ones holding a channel. */
function refreshLayout(qc: QueryClient, orgId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: keys.channels(orgId) }),
    qc.invalidateQueries({ queryKey: keys.agentGroups(orgId) }),
  ]);
}

type ChannelPlace = { channelId: string; groupId: string | null; beforeChannelId?: string | null };

/**
 * Puts a channel in a sector (null: none, ADR 0240), before another channel or at its end. The list moves at once
 * (the channel takes its new sector) and refetches for the exact order.
 */
export function usePlaceChannel(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ChannelPlace) =>
      api.chat.place(orgId, input.channelId, { groupId: input.groupId, beforeChannelId: input.beforeChannelId }),
    // The list is drawn in its order: the channel goes before the other one, or after its new sector's last.
    ...optimistic(qc, ({ channelId, groupId, beforeChannelId }: ChannelPlace) => [
      edit<Channel[]>(keys.channels(orgId), (list) => {
        const moved = (c: Channel) => ({ ...c, groupId });
        if (beforeChannelId) return placedBefore(list, channelId, beforeChannelId, moved);
        // At its sector's end: right before whatever follows the last channel already in it.
        const rest = list.filter((c) => c.id !== channelId);
        const last = rest.findLastIndex((c) => (c.groupId ?? null) === groupId);
        return placedBefore(list, channelId, last >= 0 ? (rest[last + 1]?.id ?? null) : null, moved);
      }),
    ]),
    onSettled: () => void refreshLayout(qc, orgId),
  });
}

export const channelMembersQuery = (api: ApiClient, orgId: string, channelId: string) =>
  queryOptions({
    queryKey: keys.channelMembers(orgId, channelId),
    queryFn: async ({ client }) => {
      const members = await api.chat.members(orgId, channelId);
      readUnknownMembers(client, orgId, members);
      return members;
    },
    staleTime: 30_000,
    ...BACK_TO_TAB,
  });

export const useChannelMembers = (orgId: string, channelId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ ...channelMembersQuery(api, orgId, channelId), enabled });
};

/** Messages per page: the latest page, then older pages on scroll-up. */
export const MESSAGES_PAGE = 100;
/**
 * A conversation's next page loads while this many screens are still left to scroll, web and phone: asked for only at
 * its edge, a quick scroll stopped there and waited for it.
 */
export const PAGE_AHEAD_SCREENS = 3;
/** A thread's root and replies, in one read. */
export const THREAD_PAGE = 200;

/**
 * How far back a read of only what is new reaches before the newest message kept: a message written in a transaction
 * that began earlier lands with that earlier time, after a newer one was read.
 */
export const NEWER_READ_MARGIN_MS = 60_000;

/**
 * The newest message of a kept list the server wrote (not my copies on their way), or null.
 */
function newestKept(list: readonly Message[] | undefined): Message | null {
  let newest: Message | null = null;
  for (const m of list ?? []) if (!m.local && (!newest || m.createdAt > newest.createdAt)) newest = m;
  return newest;
}

/**
 * What a read of only the newer messages (`after`) gives a kept list: its own messages, each one the read brought in
 * the server's copy, in time order. My copies on their way are added back after (`withLocalCopies`).
 */
export function withNewer(kept: readonly Message[], newer: readonly Message[]): Message[] {
  if (newer.length === 0) return kept.filter((m) => !m.local);
  const read = new Set(newer.map((m) => m.id));
  return [...kept.filter((m) => !m.local && !read.has(m.id)), ...newer].sort((a, b) =>
    a.createdAt === b.createdAt ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.createdAt < b.createdAt ? -1 : 1,
  );
}

/**
 * The latest page of a conversation. Cached per channel and fresh for 30 s
 * (real-time events keep it current, and what they missed before the
 * channel's subscription was confirmed is added then), so switching back is
 * instant; then it revalidates in the background. Kept 30 min after leaving
 * it, so going back later still shows it at once. A read (a reconnect's
 * included) keeps my messages still sending or waiting for the connection.
 *
 * A list a screen kept current since its last whole read (open the whole time, its live events applied, nothing
 * marked it out of date: `keptLive`) reads only what came after its newest message, with a margin
 * (`NEWER_READ_MARGIN_MS`), and adds it: the same answer for a fraction of the bytes. Anything else, a saved copy from
 * an earlier run, a list whose conversation closed in between, one marked out of date (a long time away), reads the
 * whole page, as does a newer read that fills a page (more came than a page holds).
 */
export const messagesQuery = (api: ApiClient, orgId: string, channelId: string) =>
  queryOptions({
    queryKey: keys.messages(orgId, channelId),
    queryFn: async ({ client, queryKey }) => {
      const start = client.getQueryData<Message[]>(queryKey);
      const onCards = cardsInto(client, orgId);
      const session = liveSession(client, orgId, channelId);
      const newest = keptLive(client, orgId, channelId) ? newestKept(start) : null;
      if (newest && start) {
        const after = new Date(Date.parse(newest.createdAt) - NEWER_READ_MARGIN_MS).toISOString();
        const newer = await api.chat.messages(orgId, channelId, { after, limit: MESSAGES_PAGE, onCards });
        if (newer.length < MESSAGES_PAGE) {
          const now = client.getQueryData<Message[]>(queryKey);
          return withLocalCopies(withNewer(now ?? start, newer), now, outbox.has, start);
        }
      }
      const read = await api.chat.messages(orgId, channelId, { limit: MESSAGES_PAGE, onCards });
      // Read whole while a screen keeps it current: from now on, until that screen closes, only what is new is read.
      if (session !== null && liveSession(client, orgId, channelId) === session)
        wholeReads(client).set(`${orgId}:${channelId}`, session);
      return withLocalCopies(read, client.getQueryData<Message[]>(queryKey), outbox.has, start);
    },
    staleTime: 30_000,
    gcTime: 30 * 60_000,
  });

/**
 * A page's cards (`include=cards`) into the caches their cards read (`useArtifact`, `usePoll`, `useChoices`,
 * `useSharedBlock`, `useApproval`): they draw whole with the messages, never a placeholder that changes size after,
 * and a conversation's pictures and approval cards cost no request each. A card shown at its head is kept under the
 * head's key too, which is what a ref with no version reads.
 */
export function seedCards(qc: QueryClient, orgId: string, cards: MessageCards) {
  for (const a of cards.artifacts) {
    qc.setQueryData(keys.artifact(orgId, a.id, a.shownVersion), a);
    if (a.shownVersion === a.version) qc.setQueryData(keys.artifact(orgId, a.id), a);
  }
  for (const p of cards.polls) qc.setQueryData(keys.poll(orgId, p.id), p);
  for (const c of cards.choices) qc.setQueryData(keys.choices(orgId, c.id), c);
  for (const b of cards.blocks)
    qc.setQueryData<BlockState>(keys.blockState(orgId, b.id, b.version), (old) => newerBlockState(old, b));
  // An approval card reads its own (`useApproval`): each the page brought is there before its card mounts.
  for (const a of cards.approvals ?? []) qc.setQueryData(keys.approval(orgId, a.id), a);
}

/** `onCards` for a page read: its cards into the caches. */
export const cardsInto = (qc: QueryClient, orgId: string) => (cards: MessageCards) => seedCards(qc, orgId, cards);

export const useMessages = (orgId: string, channelId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ ...messagesQuery(api, orgId, channelId), enabled });
};

const NO_MESSAGES: readonly Message[] = [];

/**
 * These messages as their conversation's cached lists hold them (its channel's latest page and, in a thread, the
 * thread's), for a row that shows a piece of another message. The reader draws again when one of them arrives or
 * changes, never for the rest of the list; with no ids it listens to nothing.
 */
export function useCachedMessages(
  orgId: string,
  channelId: string,
  threadId: string | null | undefined,
  ids: readonly string[],
): readonly Message[] {
  const cache = useQueryClient().getQueryCache();
  const wanted = ids.join(" ");
  const hasRefs = Boolean(wanted);
  const hashes = useMemo(
    () =>
      hasRefs
        ? [
            hashKey(keys.messages(orgId, channelId)),
            ...(threadId ? [hashKey(keys.thread(orgId, channelId, threadId))] : []),
          ]
        : [],
    [orgId, channelId, threadId, hasRefs],
  );
  const subscribe = useCallback(
    (changed: () => void) => {
      if (!wanted) return () => {};
      const stops = hashes.map((h) => onQueryEvent(cache, h, ["added", "updated", "removed"], changed));
      return () => {
        for (const stop of stops) stop();
      };
    },
    [cache, hashes, wanted],
  );
  const last = useRef(NO_MESSAGES);
  const read = () => {
    if (!wanted) return NO_MESSAGES;
    const set = new Set(wanted.split(" "));
    const found = hashes.flatMap((h) => (cache.get<Message[]>(h)?.state.data ?? []).filter((m) => set.has(m.id)));
    const before = last.current;
    if (found.length === before.length && found.every((m, i) => m === before[i])) return before;
    last.current = found;
    return found;
  };
  return useSyncExternalStore(subscribe, read, read);
}

/** Sidebar hover/focus: load a conversation before the click. */
export function usePrefetchMessages(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useCallback(
    (channelId: string) => {
      void qc.prefetchQuery(messagesQuery(api, orgId, channelId));
    },
    [api, qc, orgId],
  );
}

/**
 * A conversation's first screen, loaded ahead of its opening: its latest messages (a thread's, for a thread) and what
 * its rows wait for before they show (the threads' links under their roots, the questions agents asked there). Each
 * only when what is kept isn't fresh, so asking twice costs nothing. Never fails: what didn't come reads as it opens.
 */
export function prefetchConversation(
  qc: QueryClient,
  api: ApiClient,
  orgId: string,
  channelId: string,
  threadId?: string | null,
): Promise<unknown> {
  return Promise.all([
    ...(threadId
      ? [qc.prefetchQuery(threadMessagesQuery(api, orgId, channelId, threadId))]
      : [
          qc.prefetchQuery(messagesQuery(api, orgId, channelId)),
          qc.prefetchQuery(channelThreadsQuery(api, orgId, channelId, "all")),
        ]),
    qc.prefetchQuery(consultationsQuery(api, orgId, channelId)),
  ]);
}

/** `prefetchConversation` for a list's rows: one function that keeps its identity. */
export function usePrefetchConversation(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useCallback(
    (channelId: string, threadId?: string | null) => void prefetchConversation(qc, api, orgId, channelId, threadId),
    [api, qc, orgId],
  );
}

/** Conversations loaded when the workspace opens (none was hovered yet). */
export const RECENT_PREFETCH = 5;

/**
 * Whether a conversation's first screen is already here and current enough to open at once: its latest page holds
 * the newest message its list row names (`lastId`), and, `whole`, what its rows wait for is kept too. A saved copy
 * of the workspace (`snapshot.ts`) or an earlier visit gives that; the conversation reads what changed when it
 * opens, so warming it again on start would only read the same page twice.
 */
export function conversationKept(
  qc: QueryClient,
  orgId: string,
  channelId: string,
  lastId: string | null,
  whole = false,
): boolean {
  const list = qc.getQueryData<Message[]>(keys.messages(orgId, channelId));
  if (!list || (lastId !== null && !list.some((m) => m.id === lastId))) return false;
  if (!whole) return true;
  return (
    qc.getQueryData(keys.channelThreads(orgId, channelId, "all")) !== undefined &&
    qc.getQueryData(keys.consultations(orgId, channelId)) !== undefined
  );
}

/**
 * What came in a conversation no screen has open, read before it is opened: only what is new after the page kept here,
 * added to it, for a fraction of the whole page's bytes. The page stays marked out of date (an edit or a reaction on a
 * message it already had isn't among what is new), so its opening shows it at once and reads it whole behind. With
 * nothing kept, or more news than a page holds, it is read whole, with what its rows wait for.
 */
export async function readNews(qc: QueryClient, api: ApiClient, orgId: string, channelId: string): Promise<void> {
  const queryKey = keys.messages(orgId, channelId);
  const start = qc.getQueryData<Message[]>(queryKey);
  const newest = newestKept(start);
  if (start && newest && conversationKept(qc, orgId, channelId, null, true)) {
    const after = new Date(Date.parse(newest.createdAt) - NEWER_READ_MARGIN_MS).toISOString();
    const newer = await api.chat.messages(orgId, channelId, {
      after,
      limit: MESSAGES_PAGE,
      onCards: cardsInto(qc, orgId),
    });
    // Opened or read meanwhile: what is here now is newer than this answer.
    if (qc.getQueryData(queryKey) !== start) return;
    if (newer.length < MESSAGES_PAGE) {
      patchList<Message[]>(qc, queryKey, () => withLocalCopies(withNewer(start, newer), start, outbox.has, start));
      await qc.invalidateQueries({ queryKey, exact: true, refetchType: "none" });
      return;
    }
  }
  await prefetchConversation(qc, api, orgId, channelId);
  // Whole, but no screen's live events keep it current from here on.
  if (!openConversationIds(qc, orgId).includes(channelId)) await leaveUnattended(qc, orgId, channelId);
}

/**
 * A conversation's message lists and thread lines once nothing keeps them current: marked stale, not read, so the next
 * showing has them at once and reads them again whatever their `staleTime`, within which it would show the
 * conversation as it was. Only these: its members, consultations, follow-ups, pins and archived threads have their own
 * staleTime and events, and reading them all at each return would be six requests more.
 */
function leaveUnattended(qc: QueryClient, orgId: string, channelId: string): Promise<unknown> {
  return Promise.all([
    qc.invalidateQueries({
      queryKey: ["org", orgId, "channel", channelId],
      predicate: (q) => isMessageList(q.queryKey),
      refetchType: "none",
    }),
    qc.invalidateQueries({ queryKey: keys.channelThreads(orgId, channelId, "all"), refetchType: "none" }),
  ]);
}

/** A `#channel` link's card, when it opens (or when the link names a channel the list doesn't have). */
export const useChannelCard = (orgId: string, channelId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.channelCard(orgId, channelId),
    queryFn: () => api.chat.card(orgId, channelId),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
};

/**
 * The server's "not for you" (403) or "no such thing" (404) as an answer, `null`, instead of an error. A query that
 * fails keeps no data, so every refetch (a row coming back on screen, the app coming forward, an invalidation
 * while an agent writes) puts it back in `pending`: a pill fed by it would switch between its loading mark and its
 * words each time, and the message around it would change height.
 */
const orNothing = <T>(ask: Promise<T>): Promise<T | null> =>
  ask.catch((e: unknown) => {
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return null;
    throw e;
  });

/** A pasted message link's pill: where the message is and who wrote it (`null`: one I can't see). */
export const useMessageCard = (orgId: string, messageId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.messageCard(orgId, messageId),
    queryFn: () => orNothing(api.chat.messageCard(orgId, messageId)),
    staleTime: 60_000,
    retry: false,
  });
};

/** What an internal id in a text names (`IdRef`), for its pill; `null` (404) leaves the text as written. */
export const useIdRef = (orgId: string, id: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.idRef(orgId, id),
    queryFn: () => orNothing(api.chat.idRef(orgId, id)),
    staleTime: 5 * 60_000,
    retry: false,
  });
};

export function useJoinChannel(orgId: string, channelId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.chat.join(orgId, channelId),
    // In at once: the join bar gives way to the composer. (`void`: it takes no input, as `mutate()`.)
    ...optimistic<void>(qc, () => [
      edit<Channel[]>(keys.channels(orgId), patchIn<Channel>(channelId, { isMember: true, seenAsAdmin: false })),
      edit<ChannelCard>(keys.channelCard(orgId, channelId), (card) => ({ ...card, isMember: true })),
    ]),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.channels(orgId) });
      void qc.invalidateQueries({ queryKey: ["org", orgId, "channel", channelId] });
    },
  });
}

export function useAddChannelMember(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ channelId, member }: { channelId: string; member: { userId: string } | { agentId: string } }) =>
      api.chat.addMember(orgId, channelId, member),
    onSuccess: (_v, { channelId }) => qc.invalidateQueries({ queryKey: keys.channelMembers(orgId, channelId) }),
  });
}

/**
 * Puts a message in the right cache: the channel list, or its thread. Replaces the optimistic copy (same
 * `clientId`), which always waits in the channel list (a thread may not be loaded yet): a reply's copy is removed
 * from there too, or it would stay "sending…" next to the real one.
 */
export function cacheMessage(qc: ReturnType<typeof useQueryClient>, orgId: string, landed: Message) {
  // A status line can follow a completed task, whose card has already stopped polling.
  const coding = (landed.meta?.codingTask ?? landed.meta?.codingUpdate) as { id?: unknown } | undefined;
  const reply = landed.meta?.codingReply as { id?: unknown } | undefined;
  const codingId = landed.author.type === "agent" ? coding?.id : landed.author.type === "person" ? reply?.id : null;
  if (typeof codingId === "string") {
    void qc.invalidateQueries({ queryKey: keys.codingTask(orgId, codingId) });
    void qc.invalidateQueries({ queryKey: keys.conversationCoding(orgId, landed.channelId) });
  }
  // A run that handed work over before this message of it came: its lines go under it.
  const handed = landed.agentRunId ? handedByRun.get(`${orgId}:${landed.agentRunId}`) : undefined;
  const message = handed && !landed.handedWorks ? { ...landed, handedWorks: handed } : landed;
  const channelKey = keys.messages(orgId, message.channelId);
  const key = message.threadId ? keys.thread(orgId, message.channelId, message.threadId) : channelKey;
  const withoutLocal = (list: Message[] | undefined) =>
    message.clientId ? list?.filter((m) => !(m.local && m.clientId === message.clientId)) : list;
  if (message.threadId && message.clientId) qc.setQueryData<Message[]>(channelKey, withoutLocal);
  // A thread no one read yet stays unread: a list started by one reply would pass for the whole thread, and open
  // without the replies before it. A read on its way may have missed this one, which it keeps (`withLocalCopies`).
  const query = qc.getQueryCache().find({ queryKey: key, exact: true });
  if (message.threadId && query?.state.data === undefined && query?.state.fetchStatus !== "fetching") {
    // Open on a read that failed: this one mustn't be lost with the rest of the thread.
    void qc.refetchQueries({ queryKey: key, exact: true, type: "active" });
    return;
  }
  // While that read is on its way, the root stands in as `useThreadMessages` shows it.
  const root = message.threadId ? cachedTopLevel(qc, orgId, message.threadId, message.channelId) : undefined;
  qc.setQueryData<Message[]>(key, (list) => {
    // One older than a full page (a missed call stands where it was missed, an old message changed): as its first row,
    // the page above would be read from there and what came in between never show. The page above brings it.
    const top = !message.threadId && list && list.length >= MESSAGES_PAGE ? list[0] : undefined;
    if (top && message.createdAt < top.createdAt) return list;
    const next = upsertMessage(withoutLocal(list) ?? (root && [root]), message);
    // The lines move under the run's newest message: one place each.
    return handed && next
      ? next.map((m) =>
          m.id !== message.id && m.agentRunId === message.agentRunId && m.handedWorks
            ? { ...m, handedWorks: undefined }
            : m,
        )
      : next;
  });
}

/**
 * The thread whose count a `message.created` moves. One too big for its event still says it; an agent's sticker or
 * GIF after its reply (ADR 0091) moves none.
 */
export function repliedThread(event: Extract<ChannelEvent, { type: "message.created" }>) {
  const threadId = event.message ? event.message.threadId : event.threadId;
  return threadId && !isMediaAfterReply(event.message?.meta) ? threadId : null;
}

/**
 * A reply landed: the lists behind the thread lines, and that thread's header (count, last reply, who is in it). One
 * under a message that left the screen deleted, with no reply then, brings its place back (`leftPlace`).
 */
export function refreshRepliedThread(qc: ReturnType<typeof useQueryClient>, orgId: string, threadId: string) {
  const place = leftPlace(qc, threadId);
  if (place) {
    placeMessage(qc, orgId, place);
    qc.setQueryData<Message[]>(keys.thread(orgId, place.channelId, threadId), (list) =>
      list && !list.some((m) => m.id === threadId) ? [place, ...list] : list,
    );
  }
  void qc.invalidateQueries({
    queryKey: keys.threads(orgId),
    predicate: (q) => q.queryKey[3] !== "one" || q.queryKey[4] === threadId,
  });
  // A task's conversation: its count and last line on the task's dialog.
  if (qc.getQueryData<ThreadInfo>(keys.threadInfo(orgId, threadId))?.channelKind === "task")
    void qc.invalidateQueries({ queryKey: keys.issues(orgId) });
}

/**
 * A new top-level message may get agent replies in its thread: its thread's list starts now, with the message as
 * its root (what the server lists first), so a thread opened on it before any reply still shows it.
 */
export function startThreadCache(qc: ReturnType<typeof useQueryClient>, orgId: string, message: Message) {
  if (message.threadId) return;
  qc.setQueryData<Message[]>(keys.thread(orgId, message.channelId, message.id), (list) => list ?? [message]);
}

/**
 * A message straight into a DM (Início's "Peça a um agente", ADR 0108, and the profile card's box): the DM (made if
 * new), the message sent there and kept in its cache, so the conversation opens with it (and the agent at work).
 */
export function useSendDm(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ body, untyped, ...target }: DmTarget & { body: string; untyped?: true }) => {
      const { channelId } = await api.dms.open(orgId, target);
      // A failure of the server's own goes again by itself, with the same `clientId`: written once.
      const clientId = newClientId();
      return withServerTries(() => api.chat.post(orgId, channelId, { body, clientId, ...(untyped && UNTYPED) }));
    },
    onSuccess: (message) => {
      cacheMessage(qc, orgId, message);
      void qc.invalidateQueries({ queryKey: keys.dms(orgId) });
    },
  });
}

/**
 * "Encaminhar" (ADR 0337): `message` to each of `to`, with `body` as the person's comment. Each goes on its own, so one
 * refused stops none: `sent` and `failed` say which. `attempt` names this forward: the same one again (a retry of what
 * failed) never writes a message twice.
 */
export function useForwardMessage(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: async (input: { message: Message; to: ForwardPlace[]; body: string; attempt: string }) => {
      const sent: { place: ForwardPlace; message: Message }[] = [];
      const failed: { place: ForwardPlace; error: unknown }[] = [];
      // One after the other: a file copied to each is whole in the server's memory.
      for (const place of input.to) {
        try {
          const target = place.kind === "agent" ? { agentId: place.id } : { userId: place.id };
          const channelId = place.channelId ?? (await api.dms.open(orgId, target)).channelId;
          const clientId = `f-${input.attempt.slice(0, 13)}-${place.id}`;
          const message = await withServerTries(() =>
            api.chat.post(orgId, channelId, { body: input.body, clientId, forward: input.message.id }),
          );
          cacheMessage(qc, orgId, message);
          sent.push({ place, message });
        } catch (error) {
          failed.push({ place, error });
        }
      }
      if (sent.some((s) => !s.place.channelId)) void qc.invalidateQueries({ queryKey: keys.dms(orgId) });
      return { sent, failed };
    },
  });
}

/**
 * Undo on an approval done without asking (`approval.unasked`): a reply in the person's name quoting the agent's
 * message, which wakes that agent to put back what it did. `body`: the words in the person's language.
 */
export function useAskUndo(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ message, body }: { message: Message; body: string }) => {
      const clientId = newClientId();
      return withServerTries(() =>
        api.chat.post(orgId, message.channelId, {
          body,
          clientId,
          threadId: message.threadId,
          replyTo: message.id,
          ...UNTYPED,
        }),
      );
    },
    onSuccess: (message) => cacheMessage(qc, orgId, message),
  });
}

const isMessageList = (key: readonly unknown[]) => key[4] === "messages" || key[4] === "thread";

/** One message changed by `patch` before the server answers, in each loaded list of its conversation and threads. */
function messageEdit(orgId: string, channelId: string, messageId: string, patch: (m: Message) => Message) {
  return editWhere<unknown>(
    ["org", orgId, "channel", channelId],
    (q) => isMessageList(q.queryKey),
    (data) => {
      if (!Array.isArray(data)) return data;
      const list = data as Message[];
      return list.some((m) => m?.id === messageId) ? list.map((m) => (m.id === messageId ? patch(m) : m)) : data;
    },
  );
}

/** Every loaded list of a conversation (its latest page, the older ones kept from a scroll up) and of its threads. */
const editLists = (orgId: string, channelId: string, update: (list: Message[]) => Message[]): CacheEdit[] => [
  editWhere<unknown>(
    ["org", orgId, "channel", channelId],
    (q) => isMessageList(q.queryKey),
    (data) => (Array.isArray(data) ? update(data as Message[]) : data),
  ),
  edit<{ pages: Message[] }>(keys.olderPages(orgId, channelId), (older) => {
    const pages = update(older.pages);
    return pages === older.pages ? older : { ...older, pages };
  }),
];

/**
 * `list` with what its messages say of `messageId`, now `source` (null: gone): the replies to it changed by `patch`, the
 * passages quoted from it by `withQuotesOf`; the same list when it holds neither.
 */
function patchCopies(
  list: Message[],
  messageId: string,
  source: Message | null,
  patch: (ref: ReplyRef) => ReplyRef,
): Message[] {
  let changed = false;
  const next = list.map((m) => {
    const ref = replyOf(m?.meta);
    const quoting = m && withQuotesOf(m, messageId, source);
    const now = ref?.messageId === messageId ? { ...quoting, meta: { ...quoting.meta, replyTo: patch(ref) } } : quoting;
    changed ||= now !== m;
    return now;
  });
  return changed ? next : list;
}

/** `list` without a deleted message: its row (`tombstone` in its place) and its words in the replies to it and in the passages of it. */
export function withoutMessage(list: Message[], e: Pick<MessageDeletedEvent, "messageId" | "tombstone">): Message[] {
  const replies = patchCopies(list, e.messageId, null, goneReply);
  const { tombstone } = e;
  if (!replies.some((m) => m.id === e.messageId)) return replies;
  return tombstone
    ? replies.map((m) => (m.id === e.messageId ? tombstone : m))
    : replies.filter((m) => m.id !== e.messageId);
}

/**
 * `list` with a message its writer changed, where it holds it, and its new words in the replies to it and the
 * passages of it. `back`: it may be
 * one brought back from a delete, which the answer to an edit is not, however late it lands: nor does that answer bring
 * back what the message had passed on.
 */
export function withChanged(list: Message[], message: Message, back = true): Message[] {
  const { id } = message;
  const held = list.find((m) => m.id === id);
  const gone = held?.deleted || (lostForward(held?.meta) && !lostForward(message.meta));
  if ((gone && !back) || (!held?.deleted && (held?.editedAt ?? "") > (message.editedAt ?? ""))) return list;
  // What a list says of it that the message alone doesn't (the works on a thread's root) stays.
  const own = held ? list.map((m) => (m.id === id ? { ...m, deleted: undefined, ...message } : m)) : list;
  if (wordsGone(message)) return patchCopies(own, id, null, goneReply);
  return patchCopies(own, id, message, (ref) =>
    ref.deleted ? ref : { ...ref, excerpt: quoteExcerpt(listedText(message.body, message.meta)) || ref.excerpt },
  );
}

/** What leaves the screen with a deleted message: `withoutMessage` in every list, and its pin. */
const deletedEdits = (orgId: string, e: Omit<MessageDeletedEvent, "type">): CacheEdit[] => [
  ...editLists(orgId, e.channelId, (list) => withoutMessage(list, e)),
  edit<MessagePin[]>(keys.pins(orgId, e.channelId), (pins) => pins.filter((p) => p.messageId !== e.messageId)),
];

/** What else shows a changed message's words reads again: its pin, the threads, a search on screen, its versions. */
function rereadAround(qc: QueryClient, orgId: string, m: { channelId: string; messageId: string }) {
  void qc.invalidateQueries({ queryKey: keys.pins(orgId, m.channelId) });
  void qc.invalidateQueries({ queryKey: keys.threads(orgId) });
  void qc.invalidateQueries({ queryKey: ["org", orgId, "search"] });
  void qc.invalidateQueries({ queryKey: ["org", orgId, "message", m.messageId] });
}

/**
 * `message` where the conversation's loaded lists reach and don't have it: one brought back, or the place a deleted one
 * keeps for its thread. Older than all of them, it comes with its page: as the first row of a list, the page above
 * would be read from there and what came in between never show.
 */
function placeMessage(qc: QueryClient, orgId: string, message: Message) {
  const { id, channelId, threadId, createdAt } = message;
  const key = threadId ? keys.thread(orgId, channelId, threadId) : keys.messages(orgId, channelId);
  const list = qc.getQueryData<Message[]>(key);
  if (!list || list.some((m) => m.id === id)) return;
  const first = threadId ? list[1] : list[0];
  if (!first || first.createdAt < createdAt) {
    cacheMessage(qc, orgId, message);
    return;
  }
  // A short list is the whole conversation, or a full page that lost a row: only the server knows.
  if (list.length < MESSAGES_PAGE) void qc.invalidateQueries({ queryKey: key, exact: true });
  if (threadId) return;
  qc.setQueryData<{ pages: Message[]; done?: boolean }>(keys.olderPages(orgId, channelId), (older) => {
    const oldest = older?.pages[0];
    if (!older || !oldest || older.pages.some((m) => m.id === id)) return older;
    return older.done || oldest.createdAt < createdAt
      ? { ...older, pages: upsertMessage(older.pages, message) }
      : older;
  });
}

/** A deleted message as its row says it, with no words. */
const placeOf = ({ id, channelId, threadId, author, createdAt }: Message): Message => ({
  id,
  channelId,
  threadId,
  author,
  createdAt,
  body: "",
  mentionedAgentIds: [],
  agentRunId: null,
  meta: {},
  deleted: true,
});

/** The places of deleted messages that left the screen, no reply holding them (`rememberPlace`), per query client. */
const leftPlaces = new WeakMap<QueryClient, Map<string, Message>>();

/**
 * Keeps the place of a message about to leave the screen: the server keeps it for a reply that comes after, such as the
 * line of an agent that was at work on it, and no event says so.
 */
export function rememberPlace(qc: QueryClient, m: Message) {
  if (m.threadId) return;
  const places = leftPlaces.get(qc) ?? new Map<string, Message>();
  leftPlaces.set(qc, places.set(m.id, placeOf(m)));
}

/** The place of a deleted message that left the screen, for the lists that lack it once somebody replies to it. */
export const leftPlace = (qc: QueryClient, id: string): Message | undefined => leftPlaces.get(qc)?.get(id);

/** `message.deleted`: the message leaves every cached list. */
export function removeMessage(qc: QueryClient, orgId: string, event: Omit<MessageDeletedEvent, "type">) {
  const held = cachedMessage(qc, orgId, event.channelId, event.messageId);
  if (held) rememberPlace(qc, held);
  applyEdits(qc, deletedEdits(orgId, event));
  // Gone from here already, by who deleted it without knowing that it had replies.
  if (event.tombstone) placeMessage(qc, orgId, event.tombstone);
  rereadAround(qc, orgId, event);
}

/**
 * A message its writer edited or brought back (`changedMessage` of `message.created`): its new words wherever it is cached
 * and in the replies to it. One brought back goes in its place in the lists that reach that far back; an older one
 * comes with its page. `back`: `withChanged`'s.
 */
export function changeMessage(qc: QueryClient, orgId: string, message: Message, back = true) {
  const { id, channelId } = message;
  if (back) leftPlaces.get(qc)?.delete(id);
  applyEdits(
    qc,
    editLists(orgId, channelId, (list) => withChanged(list, message, back)),
  );
  if (back) placeMessage(qc, orgId, message);
  // A reply that said it was gone lost its author's name with it: only the server has it.
  const said = qc.getQueriesData<Message[]>({
    queryKey: ["org", orgId, "channel", channelId],
    predicate: (q) => isMessageList(q.queryKey),
  });
  for (const [queryKey, data] of wordsGone(message) ? [] : said)
    if (Array.isArray(data) && data.some((m) => replyOf(m.meta)?.messageId === id && replyOf(m.meta)?.deleted))
      void qc.invalidateQueries({ queryKey, exact: true });
  rereadAround(qc, orgId, { channelId, messageId: id });
}

/** Changes the words of a message I wrote; the lists show them once the server has. */
export function useEditMessage(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, body }: { messageId: string; body: string }) =>
      api.chat.editMessage(orgId, messageId, body),
    onSuccess: (message) => changeMessage(qc, orgId, message, false),
  });
}

/** A message I delete as its `message.deleted` will say it: it keeps its place when a loaded list shows it has replies. */
export function deletedAs(qc: QueryClient, orgId: string, m: Message): Omit<MessageDeletedEvent, "type"> {
  const { id: messageId, channelId, threadId } = m;
  rememberPlace(qc, m);
  const replied =
    Boolean(cachedThreadInfo(qc, orgId, messageId)?.replyCount) ||
    (qc.getQueryData<Message[]>(keys.thread(orgId, channelId, messageId)) ?? []).some((r) => r.threadId === messageId);
  const tombstone = replied ? placeOf(m) : undefined;
  return { channelId, threadId, messageId, tombstone };
}

/** Deletes a message (`mayDelete`): it leaves the screen at once, and comes back when the server refuses. */
export function useDeleteMessage(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: Message) => api.chat.deleteMessage(orgId, id),
    ...optimistic(qc, (m: Message) => deletedEdits(orgId, deletedAs(qc, orgId, m))),
    onSuccess: (_v, { id, channelId }) => rereadAround(qc, orgId, { channelId, messageId: id }),
  });
}

/** Undo of `useDeleteMessage`. */
export function useRestoreMessage(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => api.chat.restoreMessage(orgId, messageId),
    onSuccess: (message) => changeMessage(qc, orgId, message),
  });
}

/** What a message said before each edit, its words now first (`enabled`: its history is open). */
export function useMessageVersions(orgId: string, messageId: string, enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: keys.messageVersions(orgId, messageId),
    queryFn: () => api.chat.messageVersions(orgId, messageId),
    enabled,
  });
}

/** A message as this client holds it, from any loaded list of its conversation or its threads. */
function cachedMessage(qc: QueryClient, orgId: string, channelId: string, messageId: string): Message | undefined {
  for (const [, data] of qc.getQueriesData<Message[]>({
    queryKey: ["org", orgId, "channel", channelId],
    predicate: (q) => isMessageList(q.queryKey),
  })) {
    const found = Array.isArray(data) ? data.find((m) => m?.id === messageId) : undefined;
    if (found) return found;
  }
  return undefined;
}

/** Every message a channel's lists hold (its latest page and its threads'), as each list says it. */
const listedMessages = (qc: QueryClient, prefix: readonly unknown[]) =>
  qc
    .getQueriesData<Message[]>({ queryKey: prefix, predicate: (q) => isMessageList(q.queryKey) })
    .flatMap(([, data]) => (Array.isArray(data) ? data : []));
/** Their ids. */
const idsInLists = (qc: QueryClient, prefix: readonly unknown[]) =>
  new Set(listedMessages(qc, prefix).map((m) => m.id));

/** What tells one state of a message from another: its last edit, and whether it, or what it passed on, was deleted. */
const saysOf = (m: Message) => `${m.editedAt ?? ""} ${Boolean(m.deleted)} ${lostForward(m.meta)}`;

/**
 * Reads a channel's open lists again once its events reach us (`subscribed`: what happened there before was
 * never sent to us) and adds what they lack, taking nothing away: a message heard live while this read was on
 * its way stays. A read already on its way lands first, so it can't put an older list back over what this one
 * adds. Returns what it read.
 *
 * `recent`: each list reads only its latest `recent` messages first (a page of the conversation was just read; what
 * it may lack is the little said since). That read covers the gap when its oldest message is one the list already
 * held from before the subscription (`heard`: the ids heard live since, which prove nothing about what came before
 * them); otherwise the whole page is read, as without it.
 */
export async function catchUpChannel(
  api: ApiClient,
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  channelId: string,
  { recent, heard }: { recent?: number; heard?: ReadonlySet<string> } = {},
): Promise<Message[]> {
  const prefix = ["org", orgId, "channel", channelId];
  // Remember message lists that already had a fresh network fetch in flight before we awaited them below:
  // on initial subscribe (`recent`), awaiting that in-flight read already brings fresh messages, so firing a
  // second `messages?after=...` call right after it finishes would be redundant.
  const inFlightLists = recent
    ? new Set(
        qc
          .getQueryCache()
          .findAll({ queryKey: prefix, fetchStatus: "fetching" })
          .filter((q) => isMessageList(q.queryKey))
          .map((q) => q.queryHash),
      )
    : null;
  await qc.refetchQueries({ queryKey: prefix, fetchStatus: "fetching" }, { cancelRefetch: false });
  const held = recent ? idsInLists(qc, prefix) : null;
  // The first list that holds one speaks for it, as in `cachedMessage`.
  const before = new Map(
    listedMessages(qc, prefix)
      .reverse()
      .map((m) => [m.id, saysOf(m)]),
  );
  const read = (rootId: string | null, page: number) => {
    const ask = (limit: number) =>
      api.chat.messages(orgId, channelId, {
        ...(rootId ? { threadId: rootId } : {}),
        limit,
        onCards: cardsInto(qc, orgId),
      });
    if (!recent || !held) return ask(page);
    return ask(recent).then((latest) => {
      // A thread's read starts with its root whatever the limit: only its replies tell how far back it reached.
      const said = rootId ? latest.filter((m) => m.id !== rootId) : latest;
      const oldest = said[0];
      const reached = said.length < recent || (oldest !== undefined && held.has(oldest.id) && !heard?.has(oldest.id));
      return reached ? latest : ask(page);
    });
  };
  const reads = qc
    .getQueryCache()
    .findAll({ queryKey: prefix, type: "active" })
    .flatMap((q) => {
      if (inFlightLists?.has(q.queryHash) && q.state.status === "success") return [];
      const [, , , , list, rootId] = q.queryKey;
      return list === "messages"
        ? [read(null, MESSAGES_PAGE)]
        : list === "thread" && typeof rootId === "string"
          ? [read(rootId, THREAD_PAGE)]
          : [];
    });
  const settled = await Promise.allSettled(reads);
  // A read that failed (a deploy, a dropped connection) would leave its list without what it came for until a
  // reload: the lists read again through the query client, which tries again.
  if (settled.some((r) => r.status === "rejected"))
    void qc.invalidateQueries({ queryKey: prefix, predicate: (q) => isMessageList(q.queryKey) });
  const got = settled.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  const known = idsInLists(qc, prefix);
  const added = got.filter((m) => !known.has(m.id));
  for (const m of added) cacheMessage(qc, orgId, m);
  // Edited, deleted or brought back since this client heard of it (its event had no room for the words): what it says
  // now takes its place. Not over what came live while this read was on its way.
  for (const m of got) {
    const now = cachedMessage(qc, orgId, channelId, m.id);
    if (now && saysOf(now) !== saysOf(m) && saysOf(now) === before.get(m.id)) changeMessage(qc, orgId, m);
  }
  // Only what it added: this runs on every channel opened, and a reconnect reads the thread lists on its own.
  for (const threadId of new Set(added.flatMap((m) => m.threadId ?? []))) refreshRepliedThread(qc, orgId, threadId);
  return got;
}

/** The screens open on each conversation (a thread beside its channel is a second one), per query client. */
const openScreens = new WeakMap<QueryClient, Map<string, number>>();
/** Each open conversation's stretch of being open: a number that changes each time its first screen opens. */
const openSessions = new WeakMap<QueryClient, Map<string, number>>();
let nextSession = 1;
/** The stretch of being open in which each conversation's latest page was last read whole (`messagesQuery`). */
const wholeReadSessions = new WeakMap<QueryClient, Map<string, number>>();
const wholeReads = (qc: QueryClient) => {
  const map = wholeReadSessions.get(qc) ?? new Map<string, number>();
  wholeReadSessions.set(qc, map);
  return map;
};
/** The conversation's current stretch of being open, or null while no screen keeps it current. */
const liveSession = (qc: QueryClient, orgId: string, channelId: string) =>
  openSessions.get(qc)?.get(`${orgId}:${channelId}`) ?? null;

/** The conversations of a workspace a screen keeps open now (their live events reach the caches). */
export function openConversationIds(qc: QueryClient, orgId: string): string[] {
  const prefix = `${orgId}:`;
  return [...(openScreens.get(qc)?.keys() ?? [])].flatMap((k) =>
    k.startsWith(prefix) ? [k.slice(prefix.length)] : [],
  );
}

/**
 * What the app reads again when its socket comes back (`RealtimeConnection.onCatchUp`): nothing sent meanwhile
 * reached it, but reading everything cached and mounted again (a phone keeps every screen under the one on top, and
 * every tab it opened) was 20 to 40 requests at each return. So, in order:
 * - everything cached is marked out of date, and reads when it is shown next (`refetchType: "none"`); after a short
 *   gap (`full` false) the open conversations' latest pages keep their mark, being current but for those seconds;
 * - the lists every screen shares read now in one request (`readBoot`), else each one shown on its own;
 * - `me`, the open conversations (their pages, thread lines, questions, members), and the inbox and thread lists a tab
 *   shows read now. An open conversation's page kept current reads only what is new (`messagesQuery`); after a long
 *   gap it reads whole.
 * Without a workspace remembered (`rememberWorkspace`), as before: everything shown reads now, after a long gap the
 * rest when shown.
 */
export function catchUpWorkspace(qc: QueryClient, full: boolean): Promise<unknown> {
  const options = { cancelRefetch: false };
  const shown = workspaces.get(qc);
  if (!shown) return full ? qc.invalidateQueries(undefined, options) : qc.refetchQueries({ type: "active" }, options);
  const { api, orgId } = shown;
  const open = new Set(openConversationIds(qc, orgId));
  const inOrg = (k: readonly unknown[]) => k[0] === "org" && k[1] === orgId;
  const conversation = (k: readonly unknown[]) =>
    inOrg(k) &&
    ((k[2] === "channel" && open.has(k[3] as string)) ||
      (k[2] === "threads" && k[3] === "channel" && open.has(k[4] as string)) ||
      (k[2] === "dmReads" && open.has(k[3] as string)));
  const page = (k: readonly unknown[]) => conversation(k) && k[2] === "channel" && k[4] === "messages";
  const tabs = (k: readonly unknown[]) =>
    inOrg(k) && ((k[2] === "notifications" && k[3] === "list") || (k[2] === "threads" && k[3] === "list"));
  const covered = new Set(BOOT_PART_NAMES.map((n) => hashKey(BOOT_SEEDS[n].key(orgId))));
  void qc.invalidateQueries({ refetchType: "none", predicate: (q) => full || !page(q.queryKey) });
  const lists = readBoot(qc, api, orgId, { force: true }).then((read) =>
    read ? undefined : qc.refetchQueries({ type: "active", predicate: (q) => covered.has(q.queryHash) }, options),
  );
  return Promise.all([
    lists,
    qc.refetchQueries(
      { type: "active", predicate: (q) => q.queryHash === ME_HASH || conversation(q.queryKey) || tabs(q.queryKey) },
      options,
    ),
  ]);
}

/**
 * Whether a conversation's latest page is as current as its live events made it: a screen has kept it open since its
 * last whole read, and nothing marked it out of date since (a long time away, a read that failed).
 */
export function keptLive(qc: QueryClient, orgId: string, channelId: string): boolean {
  const session = liveSession(qc, orgId, channelId);
  if (session === null || wholeReads(qc).get(`${orgId}:${channelId}`) !== session) return false;
  return qc.getQueryState(keys.messages(orgId, channelId))?.isInvalidated === false;
}

/**
 * A screen opened that applies a conversation's live events to its caches; call what this returns when it closes.
 * Once its last one closes, nothing keeps those caches current (`leaveUnattended`).
 */
export function openConversation(qc: QueryClient, orgId: string, channelId: string): () => void {
  const counts = openScreens.get(qc) ?? new Map<string, number>();
  openScreens.set(qc, counts);
  const key = `${orgId}:${channelId}`;
  counts.set(key, (counts.get(key) ?? 0) + 1);
  const sessions = openSessions.get(qc) ?? new Map<string, number>();
  openSessions.set(qc, sessions);
  if (!sessions.has(key)) sessions.set(key, nextSession++);
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    const left = (counts.get(key) ?? 1) - 1;
    if (left > 0) return void counts.set(key, left);
    counts.delete(key);
    sessions.delete(key);
    wholeReads(qc).delete(key);
    // A read still on its way would be joined by the next showing, which would take an answer older than itself.
    void qc.cancelQueries({
      queryKey: ["org", orgId, "channel", channelId],
      predicate: (q) => q.getObserversCount() === 0,
    });
    void leaveUnattended(qc, orgId, channelId);
  };
}

/** A read's receipts on the copies of its messages the channel's lists hold (nothing else of them changes). */
export function cacheReceipts(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  channelId: string,
  read: Message[],
) {
  const receipts = new Map(read.flatMap((m) => (m.receipts ? [[m.id, m.receipts] as const] : [])));
  qc.setQueriesData<Message[]>(
    { queryKey: ["org", orgId, "channel", channelId], predicate: (q) => isMessageList(q.queryKey) },
    (list) =>
      list?.some((m) => receipts.has(m.id) && m.receipts !== receipts.get(m.id))
        ? list.map((m) => {
            const r = receipts.get(m.id);
            return r && m.receipts !== r ? { ...m, receipts: r } : m;
          })
        : list,
  );
}

/**
 * A card's meta changed (`patch` gives the keys that change, from the meta it has): that message in every loaded
 * list of its channel.
 */
export function cacheMessageMeta(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  channelId: string,
  messageId: string,
  patch: (meta: Record<string, unknown>) => Record<string, unknown>,
) {
  qc.setQueriesData({ queryKey: ["org", orgId, "channel", channelId] }, (data: unknown) => {
    if (!Array.isArray(data)) return data;
    const list = data as Message[];
    if (!list.some((m) => m && m.id === messageId)) return data;
    return list.map((m) => (m.id === messageId ? { ...m, meta: { ...(m.meta ?? {}), ...patch(m.meta ?? {}) } } : m));
  });
}

/** Update the original report in every loaded list, whether Continue was pressed here or on another device. */
export function cacheContinued(qc: QueryClient, orgId: string, channelId: string, messageId: string, newRunId: string) {
  cacheMessageMeta(qc, orgId, channelId, messageId, (meta) => withContinued(meta, newRunId));
}

/**
 * A comment on a picture, a video or a PDF was resolved or opened again (ADR 0208, `message.resolved`): its
 * `meta.resolved` in every loaded list of its channel (the file's conversation and its pins read the same thread).
 */
export function cacheResolved(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  channelId: string,
  messageId: string,
  resolved: ResolvedMark | null,
) {
  cacheMessageMeta(qc, orgId, channelId, messageId, () => ({ resolved: resolved ?? undefined }));
}

/** "Resolve" / "Reopen" on a comment with a pin: at once here, then as the server says (`message.resolved`). */
export function useResolveComment(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { channelId: string; messageId: string; resolved: boolean; by: ResolvedMark["by"] }) =>
      api.live.resolveComment(orgId, input.messageId, input.resolved),
    onMutate: (input) => {
      cacheResolved(
        qc,
        orgId,
        input.channelId,
        input.messageId,
        input.resolved ? { by: input.by, at: new Date().toISOString() } : null,
      );
    },
    onSuccess: (res, input) => cacheResolved(qc, orgId, input.channelId, input.messageId, res.resolved),
    onError: (_error, input) =>
      cacheResolved(
        qc,
        orgId,
        input.channelId,
        input.messageId,
        input.resolved ? null : { by: input.by, at: new Date().toISOString() },
      ),
  });
}

/**
 * An agent's proposal of a new agent was decided (ADR 0081): the decision on its card in the chat, which already
 * holds the draft, and its own query again.
 */
export function cacheAgentProposal(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  where: { channelId: string; messageId: string },
  { state, agentId, decidedByUserId, decidedAt, applied, routineId, askedAt }: AgentProposalDecision,
) {
  cacheMessageMeta(qc, orgId, where.channelId, where.messageId, (meta) => ({
    actionCard: {
      ...(meta.actionCard as Record<string, unknown> | undefined),
      state,
      agentId,
      decidedByUserId,
      decidedAt,
      ...(applied ? { applied } : {}),
      ...(routineId ? { routineId } : {}),
      ...(askedAt ? { askedAt } : {}),
    },
  }));
  void qc.invalidateQueries({ queryKey: keys.agentProposal(orgId, where.messageId) });
}

/**
 * An agent's proposal card changed before the answer: on its message, in the conversations whose lists hold it (only
 * those, so no other conversation's read is stopped), and its own read.
 */
function agentProposalEdits(
  qc: QueryClient,
  orgId: string,
  messageId: string,
  patch: Partial<AgentProposalDecision>,
): CacheEdit[] {
  const holding = new Set<string>();
  const lists = qc.getQueriesData<Message[]>({
    queryKey: ["org", orgId, "channel"],
    predicate: (q) => isMessageList(q.queryKey),
  });
  for (const [key, data] of lists)
    if (Array.isArray(data) && data.some((m) => m?.id === messageId)) holding.add(String(key[3]));
  const card = (m: Message): Message => ({
    ...m,
    meta: { ...m.meta, actionCard: { ...(m.meta?.actionCard as Record<string, unknown> | undefined), ...patch } },
  });
  return [
    ...[...holding].map((channelId) => messageEdit(orgId, channelId, messageId, card)),
    edit<AgentProposal>(keys.agentProposal(orgId, messageId), (p) => ({ ...p, ...patch })),
  ];
}

/**
 * A new message's `clientId`: sent again with the same one (its answer was lost), it's written only once. A v4 UUID
 * everywhere, since some routes take only a UUID: on a plain-http page `crypto.randomUUID` is missing but
 * `getRandomValues` isn't, and the phone's JavaScript engine has no `crypto` at all (reading `crypto.randomUUID` there
 * threw on every send and closed the app), so its bytes come from `Math.random`: an id that only has to be unique, not
 * secret.
 */
export const newClientId = (): string => {
  const c = (globalThis as { crypto?: Partial<Crypto> }).crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  if (typeof c?.getRandomValues === "function") c.getRandomValues(b);
  else for (let i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/**
 * What `chat.post` gets for a message of mine: the quoted message, the files by id and a GIF or a sticker by what
 * names it (ADR 0091), from which the server builds the real meta (it checks them).
 */
function postBody({ body, clientId, threadId, meta, steer }: PostInput) {
  const replyTo = replyOf(meta)?.messageId;
  const attachments = artifactRefs(meta).map((r) => r.id);
  const media = messageMediaOf(meta);
  const askOnce = meta?.[ASK_ONCE] as string[] | undefined;
  // The quote bar of a live file's conversation (ADR 0199): the server adds the file's kind and title.
  const about = liveRefOf(meta);
  // "Citar" (several passages): each with its source's id; the server checks them and writes `meta.quotes`.
  const quotes = postedQuotes(meta);
  const codingRefs = codingPicksOf(meta).map(({ handle, connectionId, sessionId }) => ({
    handle,
    connectionId,
    sessionId,
  }));
  return {
    body,
    clientId,
    ...(threadId ? { threadId } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(threadId && meta?.[OPEN_THREAD] === true ? { openThread: true } : {}),
    ...(askOnce?.length ? { askOnce } : {}),
    ...(meta?.untyped === true ? UNTYPED : {}),
    ...(steer ? { steer } : {}),
    ...(media ? { media: postedMedia(media) } : {}),
    ...(quotes.length > 0 ? { quotes } : {}),
    ...(codingRefs.length > 0 ? { codingRefs } : {}),
    ...(about
      ? { liveRef: { artifactId: about.artifactId, ...(about.selection ? { selection: about.selection } : {}) } }
      : {}),
  };
}

/**
 * The server's copy of a message I sent, in place of its local one. `postedIn` is the conversation it was posted to:
 * a first reply under a message of one picture, video, PDF or page lands in that file's comments instead (ADR 0199),
 * so its local copy leaves the conversation it was written in, or it would stay "sending…" there.
 */
function cacheSent(
  qc: QueryClient,
  orgId: string,
  postedIn: string,
  message: Message,
  { clientId, threadId, meta }: PostInput,
) {
  // Written in the thread panel: it stays out of the channel while the thread list catches up
  // (the realtime event may come later, or not at all).
  const opened = Boolean(threadId) && meta?.[OPEN_THREAD] === true;
  const echoed = {
    ...message,
    clientId: message.clientId ?? clientId,
    ...(opened ? { meta: { ...message.meta, [OPEN_THREAD]: true } } : {}),
  };
  cacheMessage(qc, orgId, echoed);
  if (message.channelId !== postedIn) {
    qc.setQueryData<Message[]>(keys.messages(orgId, postedIn), (list) =>
      list?.filter((m) => !(m.local && m.clientId === echoed.clientId)),
    );
  }
  if (opened) {
    void qc.invalidateQueries({ queryKey: keys.threads(orgId), predicate: (q) => q.queryKey[3] !== "one" });
  }
  return echoed;
}

/**
 * My message to the server, as `chat.post` takes it. A POST a dead connection holds would keep it "enviando…" for good:
 * past `SEND_ANSWER_MS` it counts as unanswered (and waits in the outbox). One the server failed on its side (a 5xx of
 * its own, its busy limit) goes again by itself a few times first (`withServerTries`), with the same `clientId`, which
 * the server writes once: a hiccup of a second never turns it "Não enviada".
 */
function postMine(
  api: ApiClient,
  orgId: string,
  channelId: string,
  input: PostInput,
  wait?: SendRetryWait,
): Promise<Message> {
  return withServerTries(() => answerWithin(api.chat.post(orgId, channelId, postBody(input)), SEND_ANSWER_MS), wait);
}

/**
 * Sends a message optimistically: it appears at once (`local: "pending"`),
 * is replaced by the server's copy (matched by `clientId`, from the response
 * or the WebSocket, whichever comes first), or turns `failed` with a retry.
 * One the server failed on its side is tried again by itself first, staying "enviando…" (`postMine`); one with no
 * answer from the server waits in the `outbox` instead.
 *
 * The component that sends draws the copy in the same render as the send: the cache tells the lists that read it on
 * its next tick (on the phone, the next frame), so the field emptied first and the message showed a frame or more
 * later. Drawn again with the send itself, the sender reads the list as the copy left it, and the words leave the field
 * and land in the conversation together.
 */
export function usePostMessage(orgId: string, channelId: string, options: PostMessageOptions) {
  const [, drawn] = useReducer((n: number) => n + 1, 0);
  const { onOptimistic } = options;
  return useMutation(
    postMessageMutation(useApi(), useQueryClient(), orgId, channelId, {
      ...options,
      onOptimistic: (local) => {
        drawn();
        onOptimistic?.(local);
      },
    }),
  );
}

export interface PostMessageOptions {
  me: { id: string };
  /** Agents the text mentions (client-side guess, for the instant "pensando…" row). */
  mentioned?: (body: string) => string[];
  onSent?: (message: Message, local: Message) => void;
  onOptimistic?: (local: Message) => void;
  /**
   * The server refused it, or no answer came (the message turns "failed" either way: with a retry, or waiting in
   * the `outbox` when `waits`). `clientId` is the failed message's (its optimistic copy's).
   */
  onFailed?: (error: unknown, failed: { clientId: string; waits: boolean }) => void;
  /** Between the tries of a send the server failed on its side (`withServerTries`): its own timer unless given. */
  wait?: SendRetryWait;
}

/** `usePostMessage`'s mutation, for a `MutationObserver` outside React (tests). */
export function postMessageMutation(
  api: ApiClient,
  qc: QueryClient,
  orgId: string,
  channelId: string,
  options: PostMessageOptions,
) {
  const key = keys.messages(orgId, channelId);
  // The coding sessions it names go on the message's own copy: the outbox sends it from there.
  const naming = (input: PostInput): PostInput => {
    const picks = codingPicks(orgId, input.body);
    return picks.length ? { ...input, meta: { ...input.meta, codingPicks: picks } } : input;
  };
  return mutationOptions({
    meta: { silent: true },
    // Always tried: paused while the browser says offline, it would stay "enviando…" (and out of the outbox) until an
    // `online` event a sleep or a webview may never fire. Offline it fails at once and waits in the outbox instead.
    networkMode: "always",
    // Unanswered, it waits in the outbox and goes again with the same `clientId` (written once), unless its copy comes
    // over the socket first. Its copy stays "enviando…" through the tries `postMine` makes by itself.
    mutationFn: (input: PostInput) => postMine(api, orgId, channelId, naming(input), options.wait),
    onMutate: (input) => {
      const { body, clientId, threadId, meta } = naming(input);
      const local: Message = {
        id: `local-${clientId}`,
        channelId,
        threadId: threadId ?? null,
        author: { type: "person", id: options.me.id },
        body,
        mentionedAgentIds: options.mentioned?.(body) ?? [],
        agentRunId: null,
        meta: meta ?? {},
        clientId,
        local: "pending",
        createdAt: new Date().toISOString(),
      };
      qc.setQueryData<Message[]>(key, (list) =>
        upsertMessage(
          list?.filter((m) => m.id !== local.id),
          local,
        ),
      );
      options.onOptimistic?.(local);
      playSound("send");
      return { local };
    },
    onSuccess: (message, input, ctx) => {
      outbox.remove(input.clientId);
      const echoed = cacheSent(qc, orgId, channelId, message, input);
      if (ctx?.local) options.onSent?.(echoed, ctx.local);
    },
    onError: (error, { clientId }, ctx) => {
      // No answer from the server (no internet, or it is restarting): it waits, and goes out again from whatever
      // screen is open once the connection is back (`useSendWaiting`).
      const waits = sendWaits(error);
      if (waits && ctx?.local) outbox.add(orgId, ctx.local);
      options.onFailed?.(error, { clientId, waits });
      qc.setQueryData<Message[]>(key, (list) =>
        list?.map((m) =>
          m.local && m.clientId === clientId
            ? { ...m, local: "failed" as const, sendFailure: waits ? undefined : sendFailureOf(error) }
            : m,
        ),
      );
    },
  });
}

/** How long a send waits for the server's answer before it counts as unanswered (`answerWithin`). */
export const SEND_ANSWER_MS = 20_000;

/** Local copies of recordings on their way, to play before the server has them: `clientId` → object URL. */
const voiceLocal = new Map<string, string>();
export const voiceLocalUrl = (clientId: string | null | undefined) => (clientId ? voiceLocal.get(clientId) : undefined);

/** Client-only key on a recording's optimistic meta: it waits for a connection. */
export const VOICE_WAITING = "voiceWaiting";

const VOICE_RETRY_MS = [3_000, 10_000, 30_000];

/** Until the connection seems back, or a little while. */
function voiceRetryWait(attempt: number) {
  const ms = VOICE_RETRY_MS[Math.min(attempt, VOICE_RETRY_MS.length - 1)] ?? 30_000;
  return new Promise<void>((done) => {
    const finish = () => {
      clearTimeout(timer);
      globalThis.removeEventListener?.("online", finish);
      done();
    };
    const timer = setTimeout(finish, ms);
    globalThis.addEventListener?.("online", finish);
  });
}

/** A recording that won't become a message: its bubble goes, and its local copy with it. */
export function dropLocalVoice(qc: QueryClient, orgId: string, channelId: string, clientId: string) {
  const url = voiceLocal.get(clientId);
  if (url) URL.revokeObjectURL(url);
  voiceLocal.delete(clientId);
  voiceAgain.delete(clientId);
  const without = (list: Message[] | undefined) => list?.filter((m) => !(m.local && m.clientId === clientId));
  qc.setQueryData<Message[]>(keys.messages(orgId, channelId), without);
}

/** Recordings that failed to go, kept with their bubble: `clientId` → sending it again (`retryVoice`). */
const voiceAgain = new Map<string, () => Promise<boolean>>();

/** Sends a failed recording again, with the same `clientId`. False when this tab no longer holds it. */
export function retryVoice(clientId: string | null | undefined): boolean {
  const again = clientId ? voiceAgain.get(clientId) : undefined;
  if (!again) return false;
  void again();
  return true;
}

/** Tries a refused recording is sent again by itself when the server failed on its side, before it shows as failed. */
const VOICE_SERVER_TRIES = 2;

/**
 * Sends a recording (ADR 0100): its bubble appears at once and stays until the server's message replaces it (same
 * `clientId`). Without a connection the recording waits in memory and goes when it comes back, with the same
 * `clientId`, so a send whose answer was lost is stored once. A failure on the server's side (a 5xx, a timeout, a busy
 * limit) is tried again by itself a few times. Whatever still fails keeps the recording: its bubble turns "Não
 * enviada" with why and a retry (`retryVoice`), and `onRefused` hears it. Never lost to a failed send.
 * `text` and the files in `meta.artifacts` (as `localMeta` writes them) go in the same message, and stay with it.
 * Resolves whether it went.
 */
export function useSendVoice(
  orgId: string,
  channelId: string,
  options: { me: { id: string }; onRefused?: (error: unknown) => void },
) {
  const api = useApi();
  const qc = useQueryClient();
  const latest = useRef(options);
  latest.current = options;
  return useCallback(
    (input: VoiceSendInput) =>
      sendVoiceMessage(api, qc, orgId, channelId, input, {
        me: latest.current.me,
        onRefused: (error) => latest.current.onRefused?.(error),
      }),
    [api, qc, orgId, channelId],
  );
}

export interface VoiceSendInput {
  blob: Blob;
  durationMs: number;
  peaks: number[];
  threadId: string | null;
  replyTo: string | null;
  language: string | null;
  meta?: Record<string, unknown>;
  text?: string;
  /** What it is about in the file beside the chat (ADR 0199), as text carries it in `meta.liveRef`. */
  liveRef?: { artifactId: string; selection?: unknown } | null;
  /** Sent from the thread panel: the reply makes it a "Responder" thread, as text does (`OPEN_THREAD`). */
  openThread?: boolean;
}

/** `useSendVoice`'s send, outside React (tests). `wait`: between tries (`voiceRetryWait`). */
export async function sendVoiceMessage(
  api: ApiClient,
  qc: QueryClient,
  orgId: string,
  channelId: string,
  input: VoiceSendInput,
  options: { me: { id: string }; onRefused?: (error: unknown) => void; wait?: (attempt: number) => Promise<void> },
): Promise<boolean> {
  const key = keys.messages(orgId, channelId);
  const wait = options.wait ?? voiceRetryWait;
  const { blob, durationMs, peaks, threadId, replyTo, language, meta, liveRef, openThread } = input;
  const text = input.text?.trim() ?? "";
  const attachments = artifactRefs(meta).map((r) => r.id);
  const clientId = newClientId();
  voiceLocal.set(clientId, URL.createObjectURL(blob));
  const local: Message = {
    id: `local-${clientId}`,
    channelId,
    threadId,
    author: { type: "person", id: options.me.id },
    body: text,
    mentionedAgentIds: [],
    agentRunId: null,
    meta: { ...meta, voice: { clipId: "", durationMs, peaks, ...(text ? { text } : {}) } },
    clientId,
    local: "pending",
    createdAt: new Date().toISOString(),
  };
  qc.setQueryData<Message[]>(key, (list) => upsertMessage(list, local));
  playSound("send");
  const mark = (change: Partial<Message> & { waiting: boolean }) =>
    qc.setQueryData<Message[]>(key, (list) =>
      list?.map((m) => {
        if (!(m.local && m.clientId === clientId)) return m;
        const { waiting, ...rest } = change;
        return { ...m, ...rest, meta: { ...m.meta, [VOICE_WAITING]: waiting } };
      }),
    );
  const go = async (): Promise<boolean> => {
    for (let attempt = 0, serverTries = 0; ; attempt++) {
      try {
        await api.voice.send(orgId, channelId, {
          blob,
          durationMs,
          peaks,
          clientId,
          threadId,
          replyTo,
          language,
          ...(text ? { text } : {}),
          ...(attachments.length > 0 ? { attachments } : {}),
          ...(liveRef ? { liveRef } : {}),
          ...(openThread ? { openThread } : {}),
        });
        voiceAgain.delete(clientId);
        mark({ waiting: false });
        return true;
      } catch (error) {
        if (sendWaits(error)) {
          mark({ waiting: true });
          await wait(attempt);
          continue;
        }
        if (sendRetries(error) && serverTries < VOICE_SERVER_TRIES) {
          await wait(serverTries++);
          continue;
        }
        voiceAgain.set(clientId, () => {
          mark({ waiting: false, local: "pending", sendFailure: undefined });
          return go();
        });
        mark({ waiting: false, local: "failed", sendFailure: sendFailureOf(error) });
        options.onRefused?.(error);
        return false;
      }
    }
  };
  return go();
}

/**
 * Client-only key on a reply's optimistic meta: written in the thread panel ("Responder"), so the
 * server marks the thread `openedByReplyAt` (a retry sends it again).
 */
export const OPEN_THREAD = "openThread";

/** Client-only key on a message's optimistic meta: the ids of the agents "Ask once" was pressed for (`chat.post`). */
export const ASK_ONCE = "askOnce";

/** The meta of a message a button sends in words an app or an agent wrote: a ready answer, a request (`chat.post`). */
export const UNTYPED = { untyped: true } as const;

/**
 * A message to post. `meta` is the optimistic copy's (`replyTo`, `artifacts`, `media`): only the quoted
 * message id, the file ids and what names a GIF or a sticker go to the server, which writes the real meta.
 */
interface PostInput {
  body: string;
  clientId: string;
  threadId?: string | null;
  meta?: Record<string, unknown>;
  /** "Parar e mandar": an agent working here stops its current step and reads it now. */
  steer?: "now";
}

/** How a message goes out while an agent works: joins its task (default) or stops it to read now. */
export interface SendOptions {
  steer?: "now";
}

/**
 * `send(body)` for a new message; `retry(local)` for one that failed (same quote and files).
 * `send(body, threadId, { steer: "now" })` ("Parar e mandar"): `steer` may come in the third
 * argument (it never reaches the optimistic copy's meta) or in `options`. A retry joins the task.
 */
export function sendHelpers(mutation: ReturnType<typeof usePostMessage>) {
  return {
    send: (body: string, threadId?: string | null, meta?: Record<string, unknown>, options: SendOptions = {}) => {
      const given: Record<string, unknown> = meta ?? {};
      const { steer: inMeta, ...rest } = given;
      const steer = options.steer ?? (inMeta === "now" ? "now" : undefined);
      mutation.mutate({
        body,
        clientId: newClientId(),
        threadId,
        meta: meta ? rest : undefined,
        ...(steer ? { steer } : {}),
      });
    },
    retry: (local: Message) =>
      mutation.mutate({
        body: local.body,
        clientId: local.clientId ?? newClientId(),
        threadId: local.threadId,
        meta: local.meta,
      }),
  };
}

const flushing = new Map<string, Promise<boolean>>();

/**
 * What a waiting message needs done before it goes, by the app that holds it: the phone uploads the files it kept on
 * the device, then the message goes with them. Answers the message to post (its `meta` as `chat.post` takes it).
 * `keep` saves its progress on the waiting copy, so a file that went up never goes again. Throws as the request it
 * made did: no answer keeps the message waiting, a refusal turns it "Não enviada".
 */
export type ReadyToSend = (
  local: Message,
  how: { api: ApiClient; qc: QueryClient; orgId: string; keep: (next: Message) => void },
) => Promise<Message>;

/** How `flushOutbox` sends: what each message needs before it goes (`ready`), and the wait between server tries. */
export interface FlushOptions {
  ready?: ReadyToSend;
  wait?: SendRetryWait;
}

/**
 * Sends my messages that wait in the organization (`outbox`), whatever screen is open: in the order they were
 * written, and one run at a time, so none goes out twice at once. The server's copy takes the waiting one's place.
 * While the server still doesn't answer, the rest keeps waiting; one it failed on its side is tried again by itself
 * first (`postMine`). One it refuses leaves the outbox and turns "Não enviada" (`onRefused`). True while something
 * still waits.
 */
export function flushOutbox(
  api: ApiClient,
  qc: QueryClient,
  orgId: string,
  onRefused?: (error: unknown) => void,
  { ready, wait }: FlushOptions = {},
): Promise<boolean> {
  const running = flushing.get(orgId);
  if (running) return running;
  const run = (async () => {
    const me = qc.getQueryData<Me | null>(keys.me)?.user.id;
    for (const local of outbox.of(orgId)) {
      if (!me) return true;
      const clientId = local.clientId ?? "";
      // Someone else's, from before a sign-in on this device: never sent as me.
      if (local.author.id !== me) {
        outbox.remove(clientId);
        continue;
      }
      try {
        const going = ready
          ? await ready(local, { api, qc, orgId, keep: (next) => outbox.update(clientId, next) })
          : local;
        const input: PostInput = { body: going.body, clientId, threadId: going.threadId, meta: going.meta };
        const message = await postMine(api, orgId, local.channelId, input, wait);
        outbox.remove(clientId);
        // A conversation the cache let go meanwhile reads it from the server when it opens.
        if (qc.getQueryData(keys.messages(orgId, local.channelId)))
          cacheSent(qc, orgId, local.channelId, message, input);
      } catch (error) {
        if (sendWaits(error)) return true;
        outbox.remove(clientId);
        qc.setQueryData<Message[]>(keys.messages(orgId, local.channelId), (list) =>
          list?.map((m) => (m.local && m.clientId === clientId ? { ...m, sendFailure: sendFailureOf(error) } : m)),
        );
        onRefused?.(error);
      }
    }
    return false;
  })().finally(() => flushing.delete(orgId));
  flushing.set(orgId, run);
  return run;
}

/**
 * What I sent while the connection was down goes out when it's back, whatever screen is open (`flushOutbox`), and
 * again every `OUTBOX_RETRY_MS` while the socket stays open and it still waits. `onRefused`: the server refused one.
 * `ready`: what a message needs before it goes (the phone's files).
 */
export function useSendWaiting(
  orgId: string,
  connection: RealtimeConnection | null,
  onRefused: (error: unknown) => void,
  ready?: ReadyToSend,
) {
  const api = useApi();
  const qc = useQueryClient();
  const refused = useRef(onRefused);
  refused.current = onRefused;
  const readyRef = useRef(ready);
  readyRef.current = ready;
  useEffect(() => {
    if (!connection) return;
    return keepSending(connection, () =>
      flushOutbox(api, qc, orgId, (error) => refused.current(error), { ready: readyRef.current }),
    );
  }, [api, qc, orgId, connection]);
}

// ── Approvals ───────────────────────────────────────────────────────────────

/** Every approval you can see (pending and decided); `canDecide` says if you may act. */
export const useApprovals = (orgId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.approvals(orgId),
    queryFn: bootFirst("approvals", orgId, () => api.approvals.list(orgId)),
    staleTime: 15_000,
    refetchOnMount: unlessBooting,
  });
};

/** One approval (inline card when it isn't in the list yet). */
export const useApproval = (orgId: string, approvalId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.approval(orgId, approvalId),
    queryFn: () => api.approvals.get(orgId, approvalId),
    enabled,
  });
};

/**
 * The message an approval's run answers (`trigger`), read on its own: a card's cached request comes from a page of
 * messages or the list, which never carry it, so it would stay absent while that copy is fresh. Only `GET` of one
 * request has it.
 */
export const useApprovalTrigger = (orgId: string, approvalId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.approvalTrigger(orgId, approvalId),
    queryFn: async () => (await api.approvals.get(orgId, approvalId)).trigger ?? null,
    enabled,
  });
};

/**
 * The requests on one approval card, by its message: for a card older than the org's list reaches. Under the
 * list's key, so whatever refreshes the list refreshes it.
 */
export const useCardApprovals = (orgId: string, messageId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: [...keys.approvals(orgId), "card", messageId],
    queryFn: () => api.approvals.list(orgId, { messageId }),
    enabled,
  });
};

/**
 * A request can leave the recent list while its message is still on screen. Hold only that card's last render
 * during the first read of its older data. Never persist this copy or show it after an error or a change of scope.
 */
function usePreviousApprovalData<T>(orgId: string, id: string, data: T, loading: boolean) {
  const last = useRef<{ orgId: string; id: string; data: T } | null>(null);
  useEffect(() => {
    if (!loading) last.current = { orgId, id, data };
    else if (last.current?.orgId !== orgId || last.current.id !== id) last.current = null;
  }, [orgId, id, data, loading]);
  return loading && last.current?.orgId === orgId && last.current.id === id ? last.current.data : undefined;
}

/**
 * The card and the phone's jump bar observe the same request, including optimistic decisions. `gone`: neither the list
 * nor its own read has it.
 */
export function useChatApproval(orgId: string, id: string) {
  const list = useApprovals(orgId);
  const listed = list.data?.find((a) => a.id === id);
  const one = useApproval(orgId, id, !listed && !list.isPending);
  const current = listed ?? one.data;
  const previous = usePreviousApprovalData(orgId, id, current, !listed && one.isLoading);
  return {
    approval: current ?? previous,
    list: list.data,
    outside: !listed && list.isSuccess,
    gone: !current && one.isError,
  };
}

/** Keep a group together if the request by id arrives before the other rows of its message. */
export function useChatApprovalCard(orgId: string, id: string, messageId: string) {
  const { approval, list, outside } = useChatApproval(orgId, id);
  const card = useCardApprovals(orgId, messageId, outside);
  const rows = useMemo(
    () => approvalCardItems([...(list ?? []), ...(card.data ?? [])], messageId, approval),
    [list, card.data, messageId, approval],
  );
  const previous = usePreviousApprovalData(orgId, `${messageId}:${id}`, rows, outside && card.isLoading);
  // Fresher rows win by id, including a decision that landed while the card was loading.
  const items = previous ? approvalCardItems([...rows, ...previous], messageId, approval) : rows;
  return { approval: items.find((a) => a.id === id), items };
}

/** Puts a fresh approval in the caches (decision responses, WebSocket events). */
export function cacheApproval(qc: ReturnType<typeof useQueryClient>, orgId: string, approval: Approval) {
  qc.setQueryData<Approval[]>(keys.approvals(orgId), (list) => {
    if (!list) return list;
    const previous = list.find((a) => a.id === approval.id);
    const merged = keepOwnRights(previous, approval);
    return previous ? list.map((a) => (a.id === approval.id ? merged : a)) : [merged, ...list];
  });
  qc.setQueryData<Approval>(keys.approval(orgId, approval.id), (prev) => keepOwnRights(prev, approval));
  // One prepared ahead is also on its routine's page (approved, ran, withdrawn).
  if (approval.routineId) void qc.invalidateQueries({ queryKey: keys.routines(orgId) });
  // One in a thread is in the Threads entry's red count: decided elsewhere, nothing is posted there to refresh it.
  if (approval.threadId) void qc.invalidateQueries({ queryKey: keys.unreadThreads(orgId) });
  // An agent's email says what waits for the person: any request may be about one.
  readList(qc, `${orgId}:email`, { queryKey: keys.agentsEmail(orgId) });
}

/**
 * Channel events don't know who is asking: our own `canDecide` stays until it's decided, our own `canCancel`
 * while an action approved ahead may still run, and our own `canRunNow` while it waits its turn.
 */
function keepOwnRights(previous: Approval | undefined, approval: Approval): Approval {
  if (!previous) return approval;
  if (approval.status === "pending") {
    // Why "Aprovar sempre" is off is the reader's own too: only their own event or read says it.
    const off = approval.canDecide ? approval.approveAlwaysOff : previous.approveAlwaysOff;
    return { ...approval, canDecide: previous.canDecide, approveAlwaysOff: off };
  }
  if (approval.status === "approved" && approval.runAt && !approval.executedAt) {
    return { ...approval, canCancel: approval.canCancel || previous.canCancel };
  }
  if (approval.status === "approved" && !approval.executedAt && approval.afterIds?.length) {
    return { ...approval, canRunNow: approval.canRunNow || previous.canRunNow };
  }
  return approval;
}

const decidingKey = (orgId: string) => ["approval-decision", orgId];

/** These approvals changed by `patch` in every read of them (the list, a card's, each one's own) before the answer. */
function approvalEdits(orgId: string, ids: readonly string[], patch: (a: Approval) => Approval): CacheEdit[] {
  const one = (a: Approval) => (ids.includes(a.id) ? patch(a) : a);
  return [
    editAll<Approval[] | Approval>(keys.approvals(orgId), (data) =>
      Array.isArray(data) ? (data.some((a) => ids.includes(a.id)) ? data.map(one) : data) : one(data),
    ),
  ];
}

/** A pending request as a decision leaves it, by me now: its card says so before the server does. */
function decidedBy(qc: QueryClient, decision: "approve" | "refuse", reason?: string) {
  const status = decision === "approve" ? ("approved" as const) : ("refused" as const);
  const by = meUser(qc)?.id ?? null;
  const at = new Date().toISOString();
  return (a: Approval): Approval =>
    a.status === "pending"
      ? { ...a, status, canDecide: false, decidedByUserId: by, decidedAt: at, reason: reason ?? a.reason }
      : a;
}

/** Whether any of these requests is being decided: each of a card's buttons runs its own mutation. */
export function useApprovalsDeciding(orgId: string, ids: readonly string[]) {
  const deciding = useIsMutating({
    mutationKey: decidingKey(orgId),
    predicate: (mutation) => {
      const input = mutation.state.variables as { id?: string; ids?: string[] } | undefined;
      return (input?.ids ?? [input?.id]).some((id) => id !== undefined && ids.includes(id));
    },
  });
  return deciding > 0;
}

type ApprovalDecision = {
  id: string;
  decision: "approve" | "refuse";
  reason?: string;
  /** On a plan ask (`answer_with_plan`), "Always for <person>" or `"everyone"`. */
  always?: boolean | "everyone";
  /** Approved where the whole of it was shown (`Approval.readFirst`). */
  read?: boolean;
};

/** `always` ("Aprovar sempre"): approves this one and the agent's next calls of its kind. */
export function useDecideApproval(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const via = useCardVia();
  // The card takes its decision at once (its buttons go, so it can't be decided twice); a refusal brings it back.
  const shown = optimistic(qc, ({ id, decision, reason }: ApprovalDecision) =>
    approvalEdits(orgId, [id], decidedBy(qc, decision, reason)),
  );
  const signIn = useDoorSignIn();
  return useMutation({
    mutationKey: decidingKey(orgId),
    mutationFn: async ({ id, decision, reason, always, read }: ApprovalDecision) => {
      if (decision !== "approve") return api.approvals.refuse(orgId, id, reason, via);
      const asked = await api.approvals.get(orgId, id);
      const yes = await doorYes(asked, signIn);
      const approved = await api.approvals.approve(orgId, id, reason, always, via, read, !!asked.door);
      await yes(approved.decidedAt);
      return approved;
    },
    onMutate: shown.onMutate,
    onError: (error, vars, context) => {
      shown.onError(error, vars, context);
      // "Aprovar sempre" refused (409): what the request offers changed since the card read it (its agent's level or
      // owner, a cover). Read again, its ⋯ shows the choice faint with why.
      if (vars.always) void qc.invalidateQueries({ queryKey: keys.approvals(orgId) });
    },
    onSuccess: (approval, { decision, always }) => {
      playSound(decision === "approve" ? "approved" : "error");
      cacheApproval(qc, orgId, approval);
      void qc.invalidateQueries({ queryKey: keys.approvals(orgId) });
      // Its run moves on: the chips of the threads it held say so (a hand-off's run posts nothing where they are).
      void qc.invalidateQueries({ queryKey: keys.threads(orgId) });
      if (always) void qc.invalidateQueries({ queryKey: keys.approvalRules(orgId, approval.agentId) });
      if (always && approval.approveAlways?.routineId) void qc.invalidateQueries({ queryKey: keys.routines(orgId) });
      // A plan ask's "Always" or "Everyone" changed whom the plan answers.
      if (always && approval.tool === PLAN_ANSWER_TOOL) {
        void qc.invalidateQueries({ queryKey: keys.aiAccounts(orgId) });
        void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
      }
    },
  });
}

/** Withdraws an action approved ahead before its time (its routine's page, its card). */
export function useCancelApproval(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.approvals.cancel(orgId, id),
    ...optimistic(qc, (id: string) =>
      approvalEdits(orgId, [id], (a) => ({ ...a, status: "canceled", canCancel: false })),
    ),
    onSuccess: (approval) => {
      cacheApproval(qc, orgId, approval);
      void qc.invalidateQueries({ queryKey: keys.approvals(orgId) });
    },
  });
}

/** "Rodar este agora": an approved action waiting for other runs' requests runs at once. */
export function useRunApprovalNow(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationKey: decidingKey(orgId),
    mutationFn: ({ id }: { id: string }) => api.approvals.runNow(orgId, id),
    ...optimistic(qc, ({ id }: { id: string }) =>
      approvalEdits(orgId, [id], (a) => ({ ...a, afterIds: [], canRunNow: false })),
    ),
    onSuccess: (approval) => {
      cacheApproval(qc, orgId, approval);
      void qc.invalidateQueries({ queryKey: keys.approvals(orgId) });
      void qc.invalidateQueries({ queryKey: keys.threads(orgId) });
    },
  });
}

type ApprovalsDecision = { ids: string[]; decision: "approve" | "refuse"; reason?: string; only?: "routine" };

/**
 * A card's "Aprovar tudo" / "Agora não para todos": exactly the ids it listed at the click. `only: "routine"` leaves
 * to the server which of them one tap may decide: the others come back in `skipped`, still pending.
 */
export function useDecideApprovals(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const via = useCardVia();
  return useMutation({
    mutationKey: decidingKey(orgId),
    mutationFn: (input: ApprovalsDecision) => api.approvals.decideMany(orgId, via ? { ...input, via } : input),
    // Only the ones one tap may decide (`only: "routine"`) change at once; the others wait for the answer.
    ...optimistic(qc, ({ ids, decision, reason, only }: ApprovalsDecision) => {
      const decide = decidedBy(qc, decision, reason);
      return approvalEdits(orgId, ids, (a) => (only === "routine" && a.routine !== true ? a : decide(a)));
    }),
    onSuccess: (result, { decision }) => {
      playSound(decision === "approve" ? "approved" : "error");
      for (const approval of result.approvals) cacheApproval(qc, orgId, approval);
      void qc.invalidateQueries({ queryKey: keys.approvals(orgId) });
      void qc.invalidateQueries({ queryKey: keys.threads(orgId) });
    },
  });
}

/** What the agent runs without asking ("Aprovar sempre"), on its page. */
export const useApprovalRules = (orgId: string, agentId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.approvalRules(orgId, agentId),
    queryFn: () => api.approvals.rules(orgId, agentId),
    staleTime: 30_000,
  });
};

/** "Aprovar sempre" from the agent's page; pending until the rules read back have it. */
export function useAddApprovalRule(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { connectionId: string; tool: string }) => api.approvals.addRule(orgId, agentId, input),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.approvalRules(orgId, agentId) }),
  });
}

export function useRemoveApprovalRule(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ruleId: string) => api.approvals.removeRule(orgId, agentId, ruleId),
    ...optimistic(qc, (ruleId: string) => [
      edit<ApprovalRule[]>(keys.approvalRules(orgId, agentId), without<ApprovalRule>(ruleId)),
    ]),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.approvalRules(orgId, agentId) }),
  });
}

/** "Quem aprova por mim" (ADR 0139): who covers me, and whom I cover. */
export const useApprovalCovers = (orgId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.approvalCovers(orgId), queryFn: () => api.approvals.covers(orgId) });
};

/** Chooses who covers me (`input`), or with null ends it. */
export function useSetApprovalCover(orgId: string, meId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ApprovalCoverInput | null) => {
      if (input) return api.approvals.setCover(orgId, input);
      await api.approvals.endCover(orgId, meId);
      return null;
    },
    onSuccess: (covers) =>
      covers
        ? qc.setQueryData(keys.approvalCovers(orgId), covers)
        : qc.invalidateQueries({ queryKey: keys.approvalCovers(orgId) }),
  });
}

/** "Não quero cobrir": I stop covering `userId`. */
export function useDeclineApprovalCover(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api.approvals.endCover(orgId, userId),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.approvalCovers(orgId) }),
  });
}

/** "O Gerente aprova por você" (ADR 0139 §2). */
export const useRightHandApprovals = (orgId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.rightHandApprovals(orgId), queryFn: () => api.approvals.rightHand(orgId) });
};

/** Saves a change at once, shown before the answer (a switch, a box, the budget, the guidance). */
export function useSetRightHandApprovals(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const key = keys.rightHandApprovals(orgId);
  return useMutation({
    mutationFn: (input: RightHandApprovalsInput) => api.approvals.setRightHand(orgId, input),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<RightHandApprovals>(key);
      if (before) qc.setQueryData<RightHandApprovals>(key, { ...before, ...input });
      return { before };
    },
    onError: (_e, _input, ctx) => ctx?.before && qc.setQueryData(key, ctx.before),
    onSuccess: (next) => qc.setQueryData(key, next),
  });
}

/** Desfazer on a card the right hand approved: the card says "Desfeito por …" when its event arrives. */
export function useUndoRightHand(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (decisionId: string) => api.approvals.undoRightHand(orgId, decisionId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
      void qc.invalidateQueries({ queryKey: keys.rightHandApprovals(orgId) });
    },
  });
}

/** `card.delegate`: what the right hand did with a card, on the message in the cache. */
export function cacheCardDelegate(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  where: { channelId: string; messageId: string },
  delegate: CardDelegate | null,
) {
  cacheMessageMeta(qc, orgId, where.channelId, where.messageId, (meta) => ({
    actionCard: { ...(meta.actionCard as Record<string, unknown> | undefined), delegate },
  }));
}

// ── Connectors and agent scopes ─────────────────────────────────────────────

export const useCatalog = () => {
  const api = useApi();
  return useQuery({ queryKey: keys.catalog, queryFn: () => api.connectors.catalog(), staleTime: 10 * 60_000 });
};

/** `others`: also everyone else's personal ones (who manages connectors gets them, as read-only rows). */
export const useConnections = (orgId: string, enabled = true, { others = false } = {}) => {
  const api = useApi();
  return useQuery({
    queryKey: others ? [...keys.connections(orgId), "others"] : keys.connections(orgId),
    queryFn: () => api.connectors.list(orgId, { others }),
    staleTime: 30_000,
    enabled,
  });
};

export function useConnectWithKey(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      connector: string;
      apiKey: string;
      label?: string;
      personal?: boolean;
      serverUrl?: string;
      initialAgentIds?: string[];
    }) => api.connectors.connectWithKey(orgId, input),
    // A new connection is every agent's: their access trees change too, so do the repositories GitHub reaches and what
    // a Telegram routine lacks.
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.connections(orgId) }),
        qc.invalidateQueries({ queryKey: keys.access(orgId) }),
        qc.invalidateQueries({ queryKey: keys.routines(orgId) }),
        qc.invalidateQueries({ queryKey: keys.githubRepos(orgId) }),
      ]),
  });
}

export function useStartOAuth(orgId: string) {
  const api = useApi();
  return useMutation({
    mutationFn: ({
      connector,
      returnTo,
      personal,
      viaComputer,
      initialAgentIds,
    }: {
      connector: string;
      returnTo: string;
      personal?: boolean;
      viaComputer?: boolean;
      initialAgentIds?: string[];
    }) =>
      api.connectors.startOAuth(orgId, connector, {
        returnTo,
        ...(personal ? { personal } : {}),
        ...(viaComputer ? { viaComputer } : {}),
        ...(initialAgentIds ? { initialAgentIds } : {}),
      }),
  });
}

/** A sign-in through the computer told to the person's desktop apps again (one opened since it started, ADR 0299). */
export function useRelayArm(orgId: string) {
  const api = useApi();
  return useMutation({
    mutationFn: (pendingId: string) => api.connectors.relayArm(orgId, pendingId),
    meta: { silent: true },
  });
}

/** "Open on {{device}}": a sign-in through the computer opens on the desktop app that answered (ADR 0299). */
export function useRelayOpen(orgId: string) {
  const api = useApi();
  return useMutation({
    mutationFn: (input: { pendingId: string; authorizeUrl: string; deviceId: string }) =>
      api.connectors.relayOpen(orgId, input),
    meta: { silent: true },
  });
}

/**
 * Renames a connection (any kind). Its lists and every agent's access tree show the name. A 409 (`connector.label_taken`)
 * is the form's to say, not a toast.
 */
export function useRenameConnection(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, label }: { id: string; label: string }) => api.connectors.rename(orgId, id, label),
    // Not before the answer: the server may find the name taken (the form waits to say so). Then it shows in its
    // lists at once, before they read again.
    onSuccess: ({ id, label }) => {
      qc.setQueriesData<Connection[]>(
        { queryKey: keys.connections(orgId) },
        (list) => list && patchIn<Connection>(id, { label })(list),
      );
      qc.setQueriesData<CustomServer[]>(
        { queryKey: keys.customServers(orgId) },
        (list) => list && patchIn<CustomServer>(id, { label })(list),
      );
      void qc.invalidateQueries({ queryKey: keys.connections(orgId) });
      void qc.invalidateQueries({ queryKey: keys.customServers(orgId) });
      void qc.invalidateQueries({ queryKey: keys.access(orgId) });
    },
    meta: { silent: true },
  });
}

/** "Tirar de um agente": the agent loses every grant on the connection; its access tree and the lists change. */
export function useTakeConnectionOffAgent(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ connectionId, agentId }: { connectionId: string; agentId: string }) =>
      api.connectors.takeOffAgent(orgId, connectionId, agentId),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.access(orgId) }),
        qc.invalidateQueries({ queryKey: keys.connections(orgId) }),
        qc.invalidateQueries({ queryKey: keys.customServers(orgId) }),
      ]),
  });
}

/** Moves the person's own connection to the team: it leaves Pessoal for Equipe, and every member sees it. */
export function useMoveConnectionToTeam(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.connectors.moveToTeam(orgId, id),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.connections(orgId) }),
        qc.invalidateQueries({ queryKey: keys.customServers(orgId) }),
        qc.invalidateQueries({ queryKey: keys.access(orgId) }),
      ]),
  });
}

/** Where the phone app's OAuth lands: the callback hands `state` and `code` back to the app. */
export const APP_OAUTH_RETURN = "app:connectors";

/** The phone app (see `APP_OAUTH_RETURN`) or the desktop app's window finishes an authorization it started. */
export function useCompleteOAuth(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { state: string; code: string; iss?: string }) => api.connectors.completeOAuth(orgId, input),
    // Its callers say why it failed in words of their own (oauthReturnText on the web), once.
    meta: { silent: true },
    // It may finish a catalog connection or a server connected by address (their own list), every agent's.
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.connections(orgId) }),
        qc.invalidateQueries({ queryKey: keys.customServers(orgId) }),
        qc.invalidateQueries({ queryKey: keys.access(orgId) }),
        qc.invalidateQueries({ queryKey: keys.githubRepos(orgId) }),
        // The card that offered it is off the screen in the desktop app's window: read before it shows again.
        qc.invalidateQueries({ queryKey: keys.meetingGoogle, refetchType: "all" }),
      ]),
  });
}

export const useGitHubApp = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.githubApp(orgId),
    queryFn: () => api.githubApp.info(orgId),
    enabled,
    staleTime: 30_000,
  });
};

export function useInstallGitHubApp(orgId: string) {
  const api = useApi();
  return useMutation({ mutationFn: (returnTo: string) => api.githubApp.install(orgId, returnTo) });
}

/**
 * What changes with the organization's installations: the app's list, its GitHub connection (the app alone is one),
 * the repositories it reaches, and every agent's grants (a first installation gives them, the last one takes them).
 */
export const githubAppChanged = (qc: QueryClient, orgId: string) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: keys.githubApp(orgId) }),
    qc.invalidateQueries({ queryKey: keys.connections(orgId) }),
    qc.invalidateQueries({ queryKey: keys.githubRepos(orgId) }),
    qc.invalidateQueries({ queryKey: keys.access(orgId) }),
  ]);

/** The phone finishes an install it opened in the browser (`APP_OAUTH_RETURN`). */
export function useCompleteGitHubApp(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { state: string; code: string; installationId: number }) =>
      api.githubApp.complete(orgId, input),
    // Its callers say why it failed in words of their own (oauthReturnText), once.
    meta: { silent: true },
    onSuccess: () => githubAppChanged(qc, orgId),
  });
}

/** The server's owner starts making this server's GitHub App: the page to open, which sends the manifest to GitHub. */
export function useStartGitHubAppManifest() {
  const api = useApi();
  return useMutation({
    mutationFn: (input: { returnTo: string; handover?: boolean; org?: string; name?: string }) =>
      api.githubApp.startManifest(
        input.returnTo,
        input.handover,
        input.org || input.name ? { org: input.org, name: input.name } : undefined,
      ),
  });
}

/** Starts linking my GitHub account through the server's GitHub App: the page to open, which sends me to GitHub. */
/** Starts linking; its callers say why it was refused (`github_app.callback_missing` opens the way to fix it). */
export function useStartGitHubLink() {
  const api = useApi();
  return useMutation({
    mutationFn: (input: { returnTo: string; handover?: boolean }) =>
      api.githubApp.startLink(input.returnTo, input.handover),
    meta: { silent: true },
  });
}

/** The providers I sign in with, and the ones I may link (Sua conta). */
export const useSignIns = () => {
  const api = useApi();
  return useQuery({ queryKey: keys.signIns, queryFn: () => api.account.signIns() });
};

/** Unlinks a provider: the list, and every workspace's GitHub panel (whose comments wake agents), read again. */
export function useUnlinkSignIn() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (provider: SignInProvider) => api.account.unlinkSignIn(provider),
    // Its caller says why it failed (`sign_in.last`), once.
    meta: { silent: true },
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.signIns }),
        qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[2] === "github-app" }),
      ]),
  });
}

/** The server's owner removes the app made from Settings: every workspace's view of it changes. */
/** The server's owner says the new callback URL is on the app on GitHub: every workspace's GitHub panel reads again. */
export function useAddGitHubAppCallback() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.githubApp.addCallback(),
    onSuccess: () =>
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[2] === "github-app" }),
  });
}

export function useRemoveGitHubAppSettings() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.githubApp.removeSettings(),
    onSuccess: () =>
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[2] === "github-app" }),
  });
}

/** The repositories the organization's GitHub reaches (the picker of an agent's repositories). */
export const useGitHubRepos = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.githubRepos(orgId),
    queryFn: () => api.githubApp.repositories(orgId),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
};

/** The organizations GitHub lets us reach. Read again on every return to the tab: they're granted on GitHub's own page. */
export const useGithubAccess = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.githubAccess(orgId),
    queryFn: () => api.githubApp.access(orgId),
    enabled,
    refetchOnWindowFocus: "always",
    retry: false,
  });
};

/** The GitHub repositories an agent may use, in order (empty = every repository). */
export const useAgentRepos = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.agentRepos(orgId, agentId),
    queryFn: () => api.repositories.get(orgId, agentId),
    enabled,
    retry: false,
  });
};

/** Where the agent merges with no approval card ("Pode fazer merge sem perguntar"). */
export const useAgentMergeRepos = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.agentMergeRepos(orgId, agentId),
    queryFn: () => api.repositories.merge(orgId, agentId),
    enabled,
    retry: false,
  });
};

export function useSetAgentMergeRepos(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (repositories: string[]) => api.repositories.setMerge(orgId, agentId, repositories),
    onSuccess: (repositories) => qc.setQueryData(keys.agentMergeRepos(orgId, agentId), repositories),
  });
}

export function useRemoveGitHubApp(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.githubApp.remove(orgId, id),
    onSuccess: () => githubAppChanged(qc, orgId),
  });
}

export function useDisconnect(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (connectionId: string) => api.connectors.disconnect(orgId, connectionId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.connections(orgId) });
      void qc.invalidateQueries({ queryKey: keys.githubRepos(orgId) });
      // GitHub through the app alone goes with its installations.
      void qc.invalidateQueries({ queryKey: keys.githubApp(orgId) });
      void qc.invalidateQueries({ queryKey: keys.routines(orgId) });
      // Agents lose the scopes of that connection.
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[4] === "scopes" });
    },
  });
}

export const useAgentScopes = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.scopes(orgId, agentId), queryFn: () => api.scopes.get(orgId, agentId), enabled });
};

// ── Mailboxes (ADR 0038) ────────────────────────────────────────────────────

/** Which ways in this server offers (Gmail/Outlook, IMAP) and the IMAP presets. */
export const useMailProviders = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.mailProviders(orgId),
    queryFn: () => api.mail.providers(orgId),
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
  });
};

/** The organization's mailboxes (no passwords), with the agents that use each. */
export const useMailAccounts = (orgId: string, enabled = true, { others = false } = {}) => {
  const api = useApi();
  return useQuery({
    queryKey: others ? [...keys.mailAccounts(orgId), "others"] : keys.mailAccounts(orgId),
    queryFn: () => api.mail.accounts(orgId, { others }),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
};

/** A mailbox's folders (the rules' and routines' folder pickers). */
export const useMailFolders = (orgId: string, accountId: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.mailFolders(orgId, accountId ?? ""),
    queryFn: () => api.mail.folders(orgId, accountId ?? ""),
    enabled: Boolean(accountId),
    staleTime: 5 * 60_000,
    retry: false,
  });
};

/** Addresses a mailbox has sent from: what the addresses screen offers. */
export const useMailSuggestedAddresses = (orgId: string, accountId: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.mailSuggested(orgId, accountId ?? ""),
    queryFn: () => api.mail.suggestedAddresses(orgId, accountId ?? ""),
    enabled: Boolean(accountId),
    staleTime: 5 * 60_000,
    retry: false,
  });
};

/** An agent's access and rules per mailbox. */
export const useAgentMail = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.agentMail(orgId, agentId),
    queryFn: () => api.mail.agent(orgId, agentId),
    enabled,
    retry: false,
  });
};

/** Connect, rename or reconnect, and disconnect a mailbox; each refreshes every mailbox read. */
export function useMailAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: keys.mail(orgId) });
  return {
    connectImap: useMutation({
      mutationFn: (input: MailImapInput) => api.mail.connectImap(orgId, input),
      onSuccess: done,
      // The form says why (wrong password, server not found…).
      meta: { silent: true },
    }),
    connectComposio: useMutation({
      mutationFn: (input: Parameters<typeof api.mail.connectComposio>[1]) => api.mail.connectComposio(orgId, input),
    }),
    update: useMutation({
      mutationFn: ({ accountId, ...input }: MailAccountUpdate & { accountId: string }) =>
        api.mail.update(orgId, accountId, input),
      onSuccess: done,
      meta: { silent: true },
    }),
    disconnect: useMutation({
      mutationFn: (accountId: string) => api.mail.disconnect(orgId, accountId),
      onSuccess: () => {
        void done();
        // Routines watching it and agents' rules change with it.
        void qc.invalidateQueries({ queryKey: keys.routines(orgId) });
      },
    }),
  };
}

/** Saves an agent's level and rules for one mailbox. */
export function useSetAgentMail(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, accountId, input }: { agentId: string; accountId: string; input: AgentMailboxInput }) =>
      api.mail.setAgent(orgId, agentId, accountId, input),
    // The rules panel shows the error next to the rules.
    meta: { silent: true },
    onSuccess: (saved, { agentId }) => {
      qc.setQueryData<AgentMailbox[]>(keys.agentMail(orgId, agentId), (list) =>
        list ? list.map((m) => (m.accountId === saved.accountId ? saved : m)) : list,
      );
      void qc.invalidateQueries({ queryKey: keys.mailAccounts(orgId) });
      void qc.invalidateQueries({ queryKey: keys.scopes(orgId, agentId) });
    },
  });
}

// ── Management (phase 4) ────────────────────────────────────────────────────

// A usage read refreshes while its screen is visible, and on return once it is stale. The usage overview and the plan
// usage add up the whole period's calls on every read, so they go five minutes apart; the others, one.
const usageRefresh = (everyMs: number) => ({
  refetchInterval: everyMs,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: true,
});
const USAGE_REFRESH_MS = 60_000;
const HEAVY_USAGE_REFRESH_MS = 5 * 60_000;

export const useOverview = (orgId: string, refresh = false) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.overview(orgId),
    queryFn: () => api.orgs.overview(orgId),
    staleTime: 30_000,
    ...(refresh ? usageRefresh(USAGE_REFRESH_MS) : {}),
  });
};

/**
 * Whether the workspace bills per use (`workspaceUsesApi`): only then a screen shows a budget, the API per agent or
 * what the API cost. False while loading, so a workspace on plans alone never shows a budget that then leaves.
 */
export function useWorkspaceUsesApi(orgId: string, refresh = false) {
  const overview = useOverview(orgId, refresh).data;
  const agents = useAgents(orgId).data ?? [];
  const ai = useAiStatus(orgId).data;
  return workspaceUsesApi(agents, ai, overview?.budgetUsedPercent ?? 0);
}

export const useSettings = (orgId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.settings(orgId), queryFn: () => api.orgs.settings(orgId) });
};

/** The workspace's approvals level (ADR 0173), for lines that say whether sensitive actions ask (`asksLine`). */
export const useWorkspaceApprovalsLevel = (orgId: string) => useSettings(orgId).data?.approvalsLevel;

/** What `orgs.updateSettings` takes: the settings that change, each optional. */
export type OrgSettingsInput = Parameters<ApiClient["orgs"]["updateSettings"]>[1];

/**
 * The workspace's settings with a change shown before the server answers (a model of null is the default's). The
 * context waits for the answer: the first run reads it to know its step, so it moves on only once the context is saved
 * (and a refusal never sends it back a step with the words gone).
 */
export function settingsWith(settings: OrgSettings, input: OrgSettingsInput): OrgSettings {
  const { autoModels, ...rest } = input;
  delete rest.context;
  if (!autoModels) return { ...settings, ...rest };
  const models = { ...settings.autoModels };
  for (const [provider, tiers] of Object.entries(autoModels)) {
    const own = { ...models[provider] };
    for (const [tier, model] of Object.entries(tiers ?? {})) {
      if (model) own[tier as ModelTier] = model;
      else delete own[tier as ModelTier];
    }
    models[provider] = own;
  }
  return { ...settings, ...rest, autoModels: models };
}

/**
 * `useUpdateSettings`'s mutation, for a `MutationObserver` outside React (tests). The change shows in the settings at
 * once (a switch moves as it is tapped, not when the server answers; the context once saved, `settingsWith`), and a
 * refusal puts back what was there. With
 * several in flight, only the last answer is written (an earlier one would flick a later change back meanwhile), and
 * once the last one settles the settings are read again, so answers that crossed on the way leave the server's truth.
 */
export function updateSettingsMutation(api: ApiClient, qc: QueryClient, orgId: string) {
  const key = keys.settings(orgId);
  const mutationKey = ["org", orgId, "settings", "update"] as const;
  // Counted while this one's own callbacks run: it is still pending then.
  const alone = () => qc.isMutating({ mutationKey }) <= 1;
  return mutationOptions({
    mutationKey,
    mutationFn: (input: OrgSettingsInput) => api.orgs.updateSettings(orgId, input),
    onMutate: async (input: OrgSettingsInput) => {
      // A read on its way would land over the change shown.
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<OrgSettings>(key);
      if (before) qc.setQueryData<OrgSettings>(key, settingsWith(before, input));
      return { before };
    },
    onError: (_e, _input, context) => {
      if (context?.before && alone()) qc.setQueryData(key, context.before);
    },
    onSuccess: (settings) => {
      if (alone()) qc.setQueryData(key, settings);
      void qc.invalidateQueries({ queryKey: keys.me });
      void qc.invalidateQueries({ queryKey: keys.overview(orgId) });
      // The default agent budget moves every percentage that follows it.
      void qc.invalidateQueries({ queryKey: keys.usageReport(orgId) });
      void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
      // A new GIF rating (or GIFs back on) changes what every search finds (ADR 0091).
      void qc.invalidateQueries({ queryKey: keys.gifs(orgId) });
      void qc.invalidateQueries({
        predicate: (q) => q.queryKey[0] === "org" && q.queryKey[1] === orgId && q.queryKey[4] === "detail",
      });
    },
    onSettled: () => {
      if (alone()) void qc.invalidateQueries({ queryKey: key });
    },
  });
}

/** The workspace's settings, saved as they change: see `updateSettingsMutation`. */
export function useUpdateSettings(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation(updateSettingsMutation(api, qc, orgId));
}

/** Sets the workspace's approvals level: the settings and every agent's level show it at once. */
export function useSetWorkspaceApprovalsLevel(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { level: ApprovalsLevel; everyAgent?: boolean }) => api.orgs.setApprovalsLevel(orgId, input),
    // The workspace's level and every agent that follows it (all of them, with `everyAgent`) move at once.
    ...optimistic(qc, ({ level, everyAgent }: { level: ApprovalsLevel; everyAgent?: boolean }) => [
      edit<OrgSettings>(keys.settings(orgId), (s) => ({ ...s, approvalsLevel: level })),
      edit<Agent[]>(keys.agents(orgId), (list) =>
        list.map((a) =>
          everyAgent || a.approvalsLevelOwn === false ? { ...a, approvalsLevel: level, approvalsLevelOwn: false } : a,
        ),
      ),
    ]),
    onSuccess: ({ level }) => {
      qc.setQueryData<OrgSettings>(keys.settings(orgId), (s) => (s ? { ...s, approvalsLevel: level } : s));
      levelsChanged(qc, orgId);
    },
  });
}

/** A change of when an agent asks: its own level, or with `everyAgent` the workspace's for every agent. */
export interface WhenAsksChange {
  agentId: string;
  level: ApprovalsLevel;
  everyAgent?: boolean;
}

/**
 * When an agent asks ("Change when it asks" on the web, the request's screen on the phone): one agent's own level, or
 * with `everyAgent` the workspace's for every agent (their own choices cleared). Resolves to the levels before, for
 * "Undo" (`undoWhenAsksMutation`). Saved, the new levels are in the agents' list before it is read again
 * (`showLevels`): between the save and that read, a row showing the level went back to the old one. For a
 * `MutationObserver` outside React (tests); `useChangeWhenAsks` in the apps.
 */
export function changeWhenAsksMutation(api: ApiClient, qc: QueryClient, orgId: string) {
  return mutationOptions({
    mutationFn: async ({ agentId, level, everyAgent }: WhenAsksChange) => {
      const [agents, settings] = await Promise.all([
        qc.ensureQueryData({ queryKey: keys.agents(orgId), queryFn: () => api.agents.list(orgId) }),
        everyAgent
          ? qc.ensureQueryData({ queryKey: keys.settings(orgId), queryFn: () => api.orgs.settings(orgId) })
          : null,
      ]);
      const before = levelsBefore(settings?.approvalsLevel ?? "risky", agents, everyAgent ? undefined : agentId);
      if (everyAgent) await api.orgs.setApprovalsLevel(orgId, { level, everyAgent: true });
      else await api.agents.update(orgId, agentId, { approvalsLevel: level });
      return before;
    },
    onSuccess: (_before: LevelsBefore, { agentId, level, everyAgent }: WhenAsksChange) => {
      // As the server saved it: the agent's own choice, or every agent following the workspace's new level.
      showLevels(
        qc,
        orgId,
        (a) =>
          everyAgent
            ? { approvalsLevel: level, approvalsLevelOwn: false }
            : a.id === agentId
              ? { approvalsLevel: level, approvalsLevelOwn: true }
              : undefined,
        everyAgent ? level : undefined,
      );
      levelsChanged(qc, orgId);
    },
  });
}

export function useChangeWhenAsks(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation(changeWhenAsksMutation(api, qc, orgId));
}

/**
 * "Undo" after a change of when an agent asks: the workspace's level (for every agent) and each agent's choice come
 * back, in the agents' list at once as the server answered each one (`showLevels`), before it is read again.
 */
export function undoWhenAsksMutation(api: ApiClient, qc: QueryClient, orgId: string) {
  return mutationOptions({
    mutationFn: async ({ before, everyAgent }: { before: LevelsBefore; everyAgent?: boolean }) => {
      if (everyAgent) await api.orgs.setApprovalsLevel(orgId, { level: before.workspace });
      const saved: Agent[] = [];
      // ponytail: one request per agent that had its own choice, a batch call if workspaces with many appear.
      for (const a of before.agents) saved.push(await api.agents.update(orgId, a.id, { approvalsLevel: a.level }));
      return saved;
    },
    onSuccess: (saved: Agent[], { before, everyAgent }: { before: LevelsBefore; everyAgent?: boolean }) => {
      const back = new Map(saved.map((a) => [a.id, a]));
      showLevels(
        qc,
        orgId,
        (a) => {
          const own = back.get(a.id);
          if (own) return { approvalsLevel: own.approvalsLevel, approvalsLevelOwn: own.approvalsLevelOwn };
          // For every agent, the ones given no choice of their own back follow the workspace's level, put back too.
          return everyAgent && a.approvalsLevelOwn === false ? { approvalsLevel: before.workspace } : undefined;
        },
        everyAgent ? before.workspace : undefined,
      );
      levelsChanged(qc, orgId);
    },
  });
}

export function useUndoWhenAsks(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation(undoWhenAsksMutation(api, qc, orgId));
}

/**
 * Saved levels in the agents' list (`level`: an agent's level and whether it is its own, undefined to leave it as
 * listed) and the workspace's in its settings, before `levelsChanged` reads them again.
 */
function showLevels(
  qc: QueryClient,
  orgId: string,
  level: (a: Agent) => Pick<Agent, "approvalsLevel" | "approvalsLevelOwn"> | undefined,
  workspace?: ApprovalsLevel,
) {
  const moved = new Map<string, ApprovalsLevel>();
  qc.setQueryData<Agent[]>(keys.agents(orgId), (list) =>
    list?.map((a) => {
      const now = level(a);
      if (now?.approvalsLevel) moved.set(a.id, now.approvalsLevel);
      return now ? { ...a, ...now } : a;
    }),
  );
  if (workspace)
    qc.setQueryData<OrgSettings>(keys.settings(orgId), (s) => (s ? { ...s, approvalsLevel: workspace } : s));
  // What those agents wait on offers "Aprovar sempre" as their level now leaves it (ADR 0273 addendum of
  // 2026-12-16): faint with why on a card already on screen, before `levelsChanged` reads the requests again.
  const one = (a: Approval) => alwaysOffAtLevel(a, moved.get(a.agentId));
  if (moved.size)
    applyEdits(qc, [
      editAll<Approval[] | Approval>(keys.approvals(orgId), (data) => {
        if (!Array.isArray(data)) return one(data);
        const next = data.map(one);
        return next.some((a, i) => a !== data[i]) ? next : data;
      }),
    ]);
}

function levelsChanged(qc: QueryClient, orgId: string) {
  void qc.invalidateQueries({ queryKey: keys.settings(orgId) });
  void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
  // Whether a waiting request offers "Aprovar sempre" follows its agent's level (`approveAlwaysOff`).
  void qc.invalidateQueries({ queryKey: keys.approvals(orgId) });
  void qc.invalidateQueries({
    predicate: (q) => q.queryKey[0] === "org" && q.queryKey[1] === orgId && q.queryKey[4] === "detail",
  });
}

export const usePeople = (orgId: string) => {
  const api = useApi();
  return useQuery(peopleQuery(api, orgId));
};

/**
 * Your availability and line (ADR 0084), shown at once in the people (yours is the only row that changes);
 * the server's answer replaces it, and everyone else's list follows on `member.status`.
 */
export function useSetMyStatus(orgId: string, userId: string | undefined) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: StatusInput) => api.orgs.setStatus(orgId, input),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: keys.people(orgId) });
      const before = qc.getQueryData<Person[]>(keys.people(orgId));
      qc.setQueryData<Person[]>(keys.people(orgId), (people) =>
        people?.map((p) => (p.userId === userId ? withStatus(p, input) : p)),
      );
      return { before };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.before) qc.setQueryData(keys.people(orgId), ctx.before);
    },
    onSuccess: (me) => {
      qc.setQueryData<Person[]>(keys.people(orgId), (people) => people?.map((p) => (p.userId === me.userId ? me : p)));
    },
  });
}

/** What opens when the app starts here (ADR 0108): in `me` at once, back as it was if the server refuses. */
export function useSetStart(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const put = (start: StartChoice) =>
    qc.setQueryData<Me | null>(keys.me, (me) =>
      me ? { ...me, organizations: me.organizations.map((o) => (o.id === orgId ? { ...o, start } : o)) } : me,
    );
  return useMutation({
    mutationFn: (input: StartChoice) => api.orgs.setStart(orgId, input),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: keys.me });
      const before = qc.getQueryData<Me | null>(keys.me);
      put(input);
      return { before };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.before !== undefined) qc.setQueryData(keys.me, ctx.before);
    },
    onSuccess: put,
  });
}

/** Shows or hides what agents did under each reply, for me in this workspace: the switch moves at once. */
export function useSetShowActivity(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const put = (showActivity: boolean) =>
    qc.setQueryData<Me | null>(keys.me, (me) =>
      me ? { ...me, organizations: me.organizations.map((o) => (o.id === orgId ? { ...o, showActivity } : o)) } : me,
    );
  return useMutation({
    mutationFn: (show: boolean) => api.orgs.setShowActivity(orgId, show),
    onMutate: async (show) => {
      await qc.cancelQueries({ queryKey: keys.me });
      const before = qc.getQueryData<Me | null>(keys.me);
      put(show);
      return { before };
    },
    onError: (_e, _show, ctx) => {
      if (ctx?.before !== undefined) qc.setQueryData(keys.me, ctx.before);
    },
    onSuccess: put,
  });
}

/** How agents talk to me in this workspace (ADR 0147): the choice shows at once. */
export function useSetAgentStyle(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const put = (agentStyle: AgentStyle) =>
    qc.setQueryData<Me | null>(keys.me, (me) =>
      me ? { ...me, organizations: me.organizations.map((o) => (o.id === orgId ? { ...o, agentStyle } : o)) } : me,
    );
  return useMutation({
    mutationFn: (style: AgentStyle) => api.orgs.setAgentStyle(orgId, style),
    onMutate: async (style) => {
      await qc.cancelQueries({ queryKey: keys.me });
      const before = qc.getQueryData<Me | null>(keys.me);
      put(style);
      return { before };
    },
    onError: (_e, _style, ctx) => {
      if (ctx?.before !== undefined) qc.setQueryData(keys.me, ctx.before);
    },
    onSuccess: put,
  });
}

/** How conversations look to me in this workspace, on every device: the choice shows at once. */
export function useSetChatPrefs(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const put = (patch: ChatPrefs) =>
    qc.setQueryData<Me | null>(keys.me, (me) =>
      me
        ? {
            ...me,
            organizations: me.organizations.map((o) =>
              o.id === orgId ? { ...o, chatPrefs: { ...o.chatPrefs, ...patch } } : o,
            ),
          }
        : me,
    );
  return useMutation({
    mutationFn: (patch: ChatPrefs) => api.orgs.setChatPrefs(orgId, patch),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: keys.me });
      const before = qc.getQueryData<Me | null>(keys.me);
      put(patch);
      return { before };
    },
    onError: (_e, _patch, ctx) => {
      if (ctx?.before !== undefined) qc.setQueryData(keys.me, ctx.before);
    },
    onSuccess: put,
  });
}

/** My choices here as the server answered them (another device's change, or a conversation's background). */
function putChatPrefs(qc: QueryClient, orgId: string, chatPrefs: ChatPrefs) {
  qc.setQueryData<Me | null>(keys.me, (me) =>
    me ? { ...me, organizations: me.organizations.map((o) => (o.id === orgId ? { ...o, chatPrefs } : o)) } : me,
  );
}

/**
 * A conversation's own background, for me (null: it follows the channels' or DMs' again). Shown at once; on a
 * failure the choice before comes back.
 */
export function useSetConversationWallpaper(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ channelId, wallpaper }: { channelId: string; wallpaper: Wallpaper | null }) =>
      api.orgs.setConversationWallpaper(orgId, channelId, wallpaper),
    onMutate: async ({ channelId, wallpaper }) => {
      await qc.cancelQueries({ queryKey: keys.me });
      const before = qc.getQueryData<Me | null>(keys.me);
      const prefs = before?.organizations.find((o) => o.id === orgId)?.chatPrefs ?? {};
      const { [channelId]: _old, ...rest } = prefs.wallpapers ?? {};
      putChatPrefs(qc, orgId, { ...prefs, wallpapers: wallpaper ? { ...rest, [channelId]: wallpaper } : rest });
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before !== undefined) qc.setQueryData(keys.me, ctx.before);
    },
    onSuccess: (prefs) => putChatPrefs(qc, orgId, prefs),
  });
}

/** Sends a photo for a background (already shrunk); its address goes into a background with one of the two above. */
export function useUploadWallpaperPhoto(orgId: string) {
  const api = useApi();
  return useMutation({
    mutationFn: (input: { imageBase64: string; contentType: string }) => api.orgs.uploadWallpaperPhoto(orgId, input),
  });
}

/** Your own row with a status change applied, as the server will answer it. */
function withStatus(p: Person, input: StatusInput): Person {
  const presence = input.availability === undefined ? p.presence : AVAILABILITY_PRESENCE[input.availability];
  const status =
    input.status === undefined
      ? p.status
      : input.status?.text.trim()
        ? { text: input.status.text.trim(), emoji: input.status.emoji ?? null, until: input.status.until ?? null }
        : null;
  const availability = input.availability ?? p.availability;
  return {
    ...p,
    presence,
    online: presence !== "offline" && presence !== "hidden",
    status,
    ...(availability ? { availability } : {}),
  };
}

/** How you appear for what you picked (to yourself: hidden stays hidden). */
const AVAILABILITY_PRESENCE = { auto: "online", away: "away", busy: "busy", out: "out", hidden: "hidden" } as const;

/**
 * What an agent picks up when its plan or budget is back (ADR 0118). `agent.status` events refetch it (a row joined,
 * started or ended); while anything waits it also refetches every 30 s, so "Respondendo agora" moves down the line.
 */
export const useUsageQueue = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.usageQueue(orgId, agentId),
    queryFn: () => api.agents.usageQueue(orgId, agentId),
    enabled: enabled && orgId.length > 0 && agentId.length > 0,
    retry: false,
    refetchInterval: (q) => ((q.state.data?.rows.length ?? 0) + (q.state.data?.hidden ?? 0) > 0 ? 30_000 : false),
    meta: { quiet: true },
  });
};

/** "Don't run any" on an agent's usage queue: the queue and the statuses follow. */
export function useCancelUsageQueue(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.agents.cancelUsageQueue(orgId, agentId),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.agentStatus(orgId) }),
  });
}

/** "Try now" on a plan limit's note: what the agent has waiting there asks the plan again. */
export function useRetryUsageQueue(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.agents.retryUsageQueue(orgId, agentId),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.agentStatus(orgId) }),
  });
}

/**
 * Each agent's presence and line (ADR 0084). Refetched on `agent.status`, and every 2 minutes while the realtime
 * socket is open (30 s while it isn't): presence also follows time (`agentStatusQuery`).
 */
export const useAgentStatuses = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ ...agentStatusQuery(api, orgId), enabled: enabled && orgId.length > 0 });
};

/**
 * Whether the team answered the person once (`teamAnswered`), from the agents' statuses the sidebar keeps fresh: no
 * poll of its own.
 */
export const useTeamAnswered = (orgId: string, team: readonly Pick<Agent, "id">[]) => {
  const api = useApi();
  const statuses = useQuery({ ...agentStatusQuery(api, orgId), refetchInterval: false }).data;
  return teamAnswered(team, statuses);
};

export const useAllInvitations = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.allInvitations(orgId), queryFn: () => api.orgs.allInvitations(orgId), enabled });
};

export function useInviteMany(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: InviteBatch) => api.orgs.inviteMany(orgId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.invitations(orgId) }),
  });
}

/** What a pending invitation gives (ADR 0090, 0184): its cargos, channels and agents. The same link, nothing is sent. */
export function useUpdateInvitation(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...change }: { id: string; roleIds?: string[]; channelIds?: string[]; agentIds?: string[] }) =>
      api.orgs.updateInvitation(orgId, id, change),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.invitations(orgId) }),
  });
}

/** A member's suggestions that still wait (ADR 0090). */
export const useMySuggestions = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.mySuggestions(orgId), queryFn: () => api.joinRequests.mine(orgId), enabled });
};

/**
 * A member suggests someone to the people who may invite (ADR 0090). Its refusals are about the person suggested
 * (`join.member`: they're in already), so the screen says them in its own words, never the generic toast's.
 */
export function useSuggestPerson(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; note?: string }) => api.joinRequests.suggest(orgId, input),
    meta: { silent: true },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.invitations(orgId) }),
  });
}

export function useCancelSuggestion(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.joinRequests.cancel(orgId, id),
    ...optimistic(qc, (id: string) => [edit<MySuggestion[]>(keys.mySuggestions(orgId), without<MySuggestion>(id))]),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.invitations(orgId) }),
  });
}

export function useResendInvitation(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) => api.orgs.resendInvitation(orgId, invitationId),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.invitations(orgId) }),
  });
}

/** The workspace's invitation links (admins, ADR 0068). */
export const useInviteLinks = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.inviteLinks(orgId), queryFn: () => api.invites.links(orgId), enabled });
};

/** "Make a link": the active one, or a new one; with choices, a link of its own (ADR 0184). */
export function useMakeInviteLink(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (choices?: InviteLinkChoices) => api.invites.createLink(orgId, choices),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.inviteLinks(orgId) }),
  });
}

/** "Editar link" (ADR 0184): what it gives, at the same address. */
export function useEditInviteLink(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...choices }: InviteLinkChoices & { id: string }) => api.invites.editLink(orgId, id, choices),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.inviteLinks(orgId) }),
  });
}

/** Turning a link off closes its requests too: the links, the requests and the pending list refresh. */
export function useTurnOffInviteLink(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (linkId: string) => api.invites.turnOff(orgId, linkId),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.invitations(orgId) }),
  });
}

/**
 * Requests to join waiting for an answer (admins, ADR 0068). Refreshed on focus, after each answer and when a
 * `join_request` notice arrives (`applyNotificationEvent`).
 */
export const useJoinRequests = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.joinRequests(orgId),
    queryFn: () => api.joinRequests.list(orgId),
    enabled,
    refetchOnWindowFocus: true,
  });
};

/**
 * Whoever got in shows in the people and in the workspace's counts (the sidebar's "2 members"); an invitation, in
 * the pending list. Refetched after a refusal too.
 */
function refreshAnswered(qc: QC, orgId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: keys.invitations(orgId) }),
    qc.invalidateQueries({ queryKey: keys.people(orgId) }),
    qc.invalidateQueries({ queryKey: keys.members(orgId) }),
    qc.invalidateQueries({ queryKey: keys.overview(orgId) }),
  ]);
}

type JoinAnswer = { id: string; roleIds?: string[]; channelIds?: string[]; agentIds?: string[] };

export function useApproveJoinRequest(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: JoinAnswer) =>
      input.channelIds || input.agentIds
        ? api.joinRequests.approve(orgId, input.id, input.roleIds, {
            channelIds: input.channelIds,
            agentIds: input.agentIds,
          })
        : api.joinRequests.approve(orgId, input.id, input.roleIds),
    // Answered: the request leaves the waiting list at once (the person shows in the people with the reads below).
    ...optimistic(qc, (input: JoinAnswer) => [
      edit<JoinRequest[]>(keys.joinRequests(orgId), without<JoinRequest>(input.id)),
    ]),
    onSettled: () => void refreshAnswered(qc, orgId),
  });
}

export function useDenyJoinRequest(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; reason?: string }) => api.joinRequests.deny(orgId, input.id, input.reason),
    ...optimistic(qc, (input: { id: string; reason?: string }) => [
      edit<JoinRequest[]>(keys.joinRequests(orgId), without<JoinRequest>(input.id)),
    ]),
    onSettled: () => void refreshAnswered(qc, orgId),
  });
}

export const useUsageReport = (orgId: string, enabled = true, refresh = false) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.usageReport(orgId),
    queryFn: () => api.orgs.usageReport(orgId),
    enabled,
    ...(refresh ? usageRefresh(USAGE_REFRESH_MS) : {}),
  });
};

/** The workspace's Composio calls this month (Uso, and Conectores past 80%). */
export const useComposioUsage = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.composioUsage(orgId),
    queryFn: () => api.connectors.composioUsage(orgId),
    enabled,
    staleTime: 60_000,
  });
};

/** Configurações › Auditoria: pages of 50, newest first (admins). */
export function useAudit(orgId: string, query: AuditQuery, enabled = true) {
  const api = useApi();
  return useInfiniteQuery({
    enabled,
    queryKey: keys.audit(orgId, query),
    queryFn: ({ pageParam }) => api.orgs.audit(orgId, { ...query, ...(pageParam ? { before: pageParam } : {}) }),
    initialPageParam: "",
    getNextPageParam: (page) => page.next ?? undefined,
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });
}

/**
 * One row of the audit log already on screen (the phone's detail screen, pushed over the list): read from the
 * pages loaded for any filter; null when none holds it.
 */
export function useAuditRow(orgId: string, id: string): AuditRow | null {
  const qc = useQueryClient();
  const pages = qc.getQueriesData<InfiniteData<AuditPage>>({ queryKey: ["org", orgId, "audit"] });
  for (const [, data] of pages) {
    const row = data?.pages.flatMap((p) => p.rows).find((r) => r.id === id);
    if (row) return row;
  }
  return null;
}

/** Configurações › Uso: every plan account by computer and the API per agent (ADR 0063). */
export const usePlanUsage = (orgId: string, enabled = true, refresh = false) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.planUsage(orgId),
    queryFn: () => api.orgs.planUsage(orgId),
    enabled,
    ...(refresh ? usageRefresh(HEAVY_USAGE_REFRESH_MS) : {}),
  });
};

/**
 * Configurações › IA e uso › Uso (ADR 0296): will the AI last until it renews, and a period's use; `account` (a
 * `sources` key) narrows it to one account, null is every one.
 */
export const useUsageOverview = (
  orgId: string,
  period: UsageOverviewPeriod = "month",
  account: string | null = null,
  refresh = false,
) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.usageOverview(orgId, period, account),
    queryFn: () => api.orgs.usageOverview(orgId, period, account, browserTimezone()),
    ...(refresh ? usageRefresh(HEAVY_USAGE_REFRESH_MS) : {}),
    // Another period or account keeps the last one's numbers on screen until its own come.
    placeholderData: (previous) => previous,
  });
};

/** Uso › Pessoas (ADR 0141): each person's use; "Agora" stays live while the page is open. */
export const usePeopleUsage = (orgId: string, period: { since?: string; until?: string } = {}, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.peopleUsage(orgId, period),
    queryFn: () => api.orgs.peopleUsage(orgId, period),
    enabled,
    // Another period keeps the last one on screen while it loads.
    placeholderData: (prev) => prev,
    // ponytail: "Agora" polls; the runs' realtime events could refresh it instead.
    refetchInterval: 15_000,
  });
};

/** A person's month (the drawer), or one's own ("Seu uso", in percentages). */
export const usePersonUsage = (orgId: string, userId: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.personUsage(orgId, userId ?? ""),
    queryFn: () => api.orgs.personUsage(orgId, userId as string),
    enabled: !!userId,
  });
};

export const usePersonLimits = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.personLimits(orgId), queryFn: () => api.orgs.personLimits(orgId), enabled });
};

/** Saving limits, raising or refusing moves every meter of Uso › Pessoas. */
const usePeopleUsageMutation = <A extends unknown[], R>(orgId: string, run: (...args: A) => Promise<R>) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: A) => run(...args),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["org", orgId, "people-usage"] }),
  });
};

export const useSetPersonLimits = (orgId: string) => {
  const api = useApi();
  return usePeopleUsageMutation(orgId, (limits: PersonLimits) => api.orgs.setPersonLimits(orgId, limits));
};

export const useRaisePersonLimit = (orgId: string) => {
  const api = useApi();
  return usePeopleUsageMutation(orgId, (userId: string, limitUsd: number) =>
    api.orgs.raisePersonLimit(orgId, userId, limitUsd),
  );
};

export const useRefuseMoreUsage = (orgId: string) => {
  const api = useApi();
  return usePeopleUsageMutation(orgId, (userId: string) => api.orgs.refuseMoreUsage(orgId, userId));
};

/** What Lodi does for me by itself: when its daily and weekly cards come, and its other switches (ADR 0137 §9). */
export const useTeamWeekPrefs = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.teamWeek(orgId), queryFn: () => api.orgs.teamWeek(orgId), enabled });
};

/**
 * Saves some of those choices: a switch, an hour or a day shows at once and goes back if the server refuses it. The
 * saves go one at a time, so the last answer is the last choice, and an earlier answer never undoes a later choice
 * still on its way (`onMutate` still runs at once for one that waits its turn).
 */
export const useSetTeamWeekPrefs = (orgId: string) => {
  const api = useApi();
  const qc = useQueryClient();
  const mutationKey = ["team-week-prefs", orgId];
  return useMutation({
    mutationKey,
    scope: { id: `team-week-prefs:${orgId}` },
    // A server from before the two cards is saved in the words it knows: it would drop these and answer 200.
    mutationFn: (patch: LodiPrefsPatch) =>
      api.orgs.setTeamWeek(
        orgId,
        qc.getQueryData<LodiPrefs>(keys.teamWeek(orgId))?.legacy ? legacyPatch(patch) : patch,
      ),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: keys.teamWeek(orgId) });
      const before = qc.getQueryData<LodiPrefs>(keys.teamWeek(orgId));
      if (before) qc.setQueryData<LodiPrefs>(keys.teamWeek(orgId), { ...before, ...patch });
      return { before };
    },
    onError: (_error, _patch, context) => {
      // A later choice still on its way answers with every choice the server keeps: its answer decides.
      if (qc.isMutating({ mutationKey }) > 1) return;
      if (context?.before) qc.setQueryData(keys.teamWeek(orgId), context.before);
      void qc.invalidateQueries({ queryKey: keys.teamWeek(orgId) });
    },
    onSuccess: (prefs) => {
      if (qc.isMutating({ mutationKey }) <= 1) qc.setQueryData(keys.teamWeek(orgId), prefs);
    },
  });
};

/** A row of my weekly card, or "Agora não": the card comes back changed through its message's event. */
export const useActOnTeamWeek = (orgId: string) => {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, act }: { messageId: string; act: TeamWeekAct }) =>
      api.orgs.actOnTeamWeek(orgId, messageId, act),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.routines(orgId) }),
  });
};

/** The agent's "Uso" tab: its month by account and day, and the account it thinks with now. */
export const useAgentPlanUsage = (orgId: string, agentId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.agentPlanUsage(orgId, agentId),
    queryFn: () => api.agents.planUsage(orgId, agentId),
  });
};

/** The agent's "Desempenho": its last seven days against its usual week. Only its owner and admins may ask. */
export const useAgentPerformance = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.agentPerformance(orgId, agentId),
    queryFn: () => api.agents.performance(orgId, agentId),
    enabled,
  });
};

export const usePlatformKey = (orgId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.platformKey(orgId),
    queryFn: () => api.agents.platformKeyAvailable(orgId),
    staleTime: 10 * 60_000,
  });
};

/**
 * Whether each agent has an AI to think with (the no-AI banner, card and chip). `pollMs` where no socket is open
 * (the onboarding), a time or one picked from the last answer.
 */
export const useAiStatus = (
  orgId: string,
  enabled = true,
  pollMs: number | false | ((status: AiStatus | undefined) => number | false) = false,
) => {
  const api = useApi();
  return useQuery({
    ...aiStatusQuery(api, orgId),
    enabled: enabled && orgId.length > 0,
    refetchInterval: typeof pollMs === "function" ? (query) => pollMs(query.state.data) : pollMs,
  });
};

/**
 * The AI status as read after `waiting` turned true (it is read again then), undefined until it is: one kept from
 * before something started waiting for an AI may still call its agent ready, and a build asked on it is only refused.
 */
export function useAiStatusSince(orgId: string, waiting: boolean): AiStatus | undefined {
  const status = useAiStatus(orgId, waiting);
  const [since, setSince] = useState<number | null>(null);
  const { refetch } = status;
  useEffect(() => {
    if (!waiting) {
      setSince(null);
      return;
    }
    setSince(Date.now());
    void refetch({ cancelRefetch: false });
  }, [waiting, refetch]);
  return since !== null && status.dataUpdatedAt >= since ? status.data : undefined;
}

export function useRotateCredential(orgId: string, silent = false) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent },
    mutationFn: ({ id, apiKey }: { id: string; apiKey: string }) => api.agents.rotateCredential(orgId, id, { apiKey }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.credentials(orgId) }),
  });
}

export function useRemoveCredential(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, purge, release }: { id: string; purge?: boolean; release?: boolean }) =>
      api.agents.removeCredential(orgId, id, purge, release),
    // `aiStatus` lives under `credentials`; the agents that used it have no key of their own now.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
      void qc.invalidateQueries({ queryKey: keys.agentPages(orgId) });
      return qc.invalidateQueries({ queryKey: keys.credentials(orgId) });
    },
  });
}

/** "Remover cópias": the copies' agents now think with the kept key. */
export function useRemoveCredentialCopies(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.agents.removeCredentialCopies(orgId, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
      void qc.invalidateQueries({ queryKey: keys.agentPages(orgId) });
      void qc.invalidateQueries({ queryKey: keys.models });
      return qc.invalidateQueries({ queryKey: keys.credentials(orgId) });
    },
  });
}

export const agentDetailQuery = (api: ApiClient, orgId: string, agentId: string) =>
  queryOptions({
    queryKey: keys.agentDetail(orgId, agentId),
    queryFn: () => api.agents.detail(orgId, agentId),
    staleTime: 15_000,
  });

export const useAgentDetail = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ ...agentDetailQuery(api, orgId, agentId), enabled });
};

/** An agent's runs this month (newest first). */
export const useRuns = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.runs(orgId, agentId),
    queryFn: () => api.agents.runs(orgId, { agentId, limit: 200 }),
    enabled,
  });
};

export const useRun = (orgId: string, runId: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.run(orgId, runId ?? ""),
    queryFn: () => api.agents.run(orgId, runId ?? ""),
    enabled: runId !== null,
  });
};

/**
 * The questions agents asked other agents from a conversation (`GET …/consultations`), for the block inside the
 * reply that asked. The page reloads it on `agent.consulting`, `agent.consulted` and `agent.consultation`; while a
 * question is out it also reloads every `CONSULT_GROUP_POLL_MS`.
 */
export const consultationsQuery = (api: ApiClient, orgId: string, channelId: string) =>
  queryOptions({
    queryKey: keys.consultations(orgId, channelId),
    queryFn: () => api.agents.consultations(orgId, channelId),
    staleTime: 10_000,
    // Kept as long as the conversation's messages (`messagesQuery`): they change its rows, so a conversation shown
    // again at once from memory has them too.
    gcTime: 30 * 60_000,
  });

export const useConsultations = (orgId: string, channelId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    ...consultationsQuery(api, orgId, channelId),
    enabled,
    refetchInterval: (q) => (q.state.data?.some((c) => c.status === "open") ? CONSULT_GROUP_POLL_MS : false),
  });
};

/**
 * One of those questions opened beside the conversation (`GET …/consultations/{id}`). The agents' DM sends this
 * page no events: while the question is out it reloads every `CONSULT_CONVERSATION_POLL_MS`, and with the list
 * (its key sits under the list's) on every consult event.
 */
const consultationQuery = (
  api: ReturnType<typeof useApi>,
  orgId: string,
  channelId: string,
  consultationId: string | null,
  whole = false,
) => ({
  queryKey: [...keys.consultation(orgId, channelId, consultationId ?? ""), ...(whole ? ["whole"] : [])],
  // The relay line the server opens a mention to an agent outside the conversation with is the agent's, not people's.
  queryFn: async () => {
    const talk = await api.agents.consultation(orgId, channelId, consultationId ?? "", whole);
    return talk && { ...talk, ...forPeople(talk) };
  },
  enabled: consultationId !== null,
  refetchInterval: (q: { state: { data?: { consultation: { status: string } } | null } }) =>
    q.state.data?.consultation.status === "open" ? CONSULT_CONVERSATION_POLL_MS : false,
});

export const useConsultationConversation = (orgId: string, channelId: string, consultationId: string | null) => {
  const api = useApi();
  return useQuery(consultationQuery(api, orgId, channelId, consultationId));
};

/**
 * What a talk row opens: its own exchange (`useConsultationConversation`), and, once asked for (`whole`), the two
 * agents' other questions from this conversation around it. `own`: the ids of the exchange's messages among them.
 */
export const useExchangeConversation = (
  orgId: string,
  channelId: string,
  consultationId: string | null,
  whole = false,
) => {
  const api = useApi();
  const exchange = useConsultationConversation(orgId, channelId, consultationId);
  const all = useQuery({
    ...consultationQuery(api, orgId, channelId, consultationId, true),
    enabled: whole && consultationId !== null,
  });
  const own = useMemo(() => new Set(exchange.data?.messages.map((m) => m.id)), [exchange.data]);
  const messages = (whole && all.data?.messages) || exchange.data?.messages;
  return { ...exchange, messages, own, all };
};

export const useRoster = (orgId: string, channelId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.roster(orgId, channelId),
    queryFn: async ({ client }) => {
      const roster = await api.chat.roster(orgId, channelId);
      readUnknownMembers(client, orgId, roster);
      return roster;
    },
    enabled,
    staleTime: 30_000,
    ...BACK_TO_TAB,
  });
};

/** A channel's exceptions (ADR 0134), for who manages it. */
export const useChannelPermissions = (orgId: string, channelId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.channelPermissions(orgId, channelId),
    queryFn: () => api.chat.permissions(orgId, channelId),
    enabled,
  });
};

/**
 * Sets one exception of a channel, at once on screen (the three-state control keeps its focus under the arrow keys),
 * one save at a time in order; then its list and everyone's channel list (`can`) refetch.
 */
export function useSetChannelPermission(orgId: string, channelId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const key = keys.channelPermissions(orgId, channelId);
  return useMutation({
    scope: { id: `channel-permissions:${channelId}` },
    mutationFn: (override: ChannelOverride) => api.chat.setPermission(orgId, channelId, override),
    onMutate: async (override) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<ChannelOverride[]>(key);
      const rest = (before ?? []).filter(
        (o) => o.target.type !== override.target.type || o.target.id !== override.target.id,
      );
      const empty = override.allow.length === 0 && override.deny.length === 0;
      qc.setQueryData<ChannelOverride[]>(key, empty ? rest : [...rest, override]);
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(key, ctx.before);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: keys.channels(orgId) });
    },
  });
}

export function useUpdateChannel(orgId: string, channelId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ChannelInput & { name?: string }) => api.chat.update(orgId, channelId, input),
    // Its topic and who may join show at once in the list, the header and its card. A name waits for the answer: the
    // server may find it taken, and the field says so.
    ...optimistic(qc, (input: ChannelInput & { name?: string }) => {
      const patch = {
        ...(input.topic !== undefined ? { topic: input.topic } : {}),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        ...(input.audienceRoleIds !== undefined ? { audienceRoleIds: input.audienceRoleIds } : {}),
        ...(input.leadAgentId !== undefined ? { leadAgentId: input.leadAgentId } : {}),
      };
      return [
        edit<Channel[]>(keys.channels(orgId), patchIn<Channel>(channelId, patch)),
        edit<ChannelCard>(keys.channelCard(orgId, channelId), (card) => ({ ...card, ...patch })),
      ];
    }),
    onSuccess: ({ name, topic, visibility, audienceRoleIds }) => {
      const saved = { name, topic, visibility, ...(audienceRoleIds ? { audienceRoleIds } : {}) };
      qc.setQueryData<Channel[]>(keys.channels(orgId), (list) => list && patchIn<Channel>(channelId, saved)(list));
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.channels(orgId) }),
  });
}

/** Archives a channel (creator or admin): it leaves the list. */
/**
 * The channels this tab archived, as they were in the list: "Restaurar" puts the same row back before the server
 * answers (the archived list holds only a name and a topic).
 */
const archivedRows = new Map<string, Channel>();

export function useArchiveChannel(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) => api.chat.archive(orgId, channelId),
    // It leaves the channels and joins the archived ones at once ("Canais arquivados" can bring it back right away).
    ...optimistic(qc, (channelId: string) => {
      const row = qc.getQueryData<Channel[]>(keys.channels(orgId))?.find((c) => c.id === channelId);
      if (row) archivedRows.set(channelId, row);
      const archived: ArchivedChannel | null = row
        ? {
            id: row.id,
            name: row.name,
            topic: row.topic,
            visibility: row.visibility,
            archivedAt: new Date().toISOString(),
          }
        : null;
      return [
        edit<Channel[]>(keys.channels(orgId), without<Channel>(channelId)),
        ...(archived
          ? [
              edit<ArchivedChannel[]>(keys.archivedChannels(orgId), (list) =>
                list.some((c) => c.id === channelId) ? list : [archived, ...list],
              ),
            ]
          : []),
      ];
    }),
    // The channel list's prefix holds the archived list too: both are read again.
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.channels(orgId) }),
  });
}

/** The archived channels the viewer may bring back (`enabled`: only where they're offered). */
export const useArchivedChannels = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.archivedChannels(orgId),
    queryFn: () => api.chat.archived(orgId),
    enabled,
    staleTime: 60_000,
  });
};

/** "Restaurar" an archived channel: back in everyone's list as it was. */
export function useUnarchiveChannel(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) => api.chat.unarchive(orgId, channelId),
    // It leaves the archived list and is back in the channels at once: the row it had when this tab archived it, or
    // one made from the archived list's (I restore it, so I'm in it); the read below brings the rest.
    ...optimistic(qc, (channelId: string) => {
      const archived = qc
        .getQueryData<ArchivedChannel[]>(keys.archivedChannels(orgId))
        ?.find((c) => c.id === channelId);
      const row: Channel | undefined =
        archivedRows.get(channelId) ??
        (archived && {
          id: archived.id,
          name: archived.name,
          topic: archived.topic,
          visibility: archived.visibility,
          isMember: true,
          createdAt: archived.archivedAt,
        });
      return [
        edit<ArchivedChannel[]>(keys.archivedChannels(orgId), without<ArchivedChannel>(channelId)),
        edit<ChannelCard>(keys.channelCard(orgId, channelId), (card) => ({ ...card, archived: false })),
        ...(row
          ? [
              edit<Channel[]>(keys.channels(orgId), (list) =>
                list.some((c) => c.id === channelId) ? list : [...list, { ...row, unreadCount: 0, mentionCount: 0 }],
              ),
            ]
          : []),
      ];
    }),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.channels(orgId) }),
  });
}

/** "Duplicar canal": the copy joins the list when the server answers (its name is the server's to choose). */
export function useDuplicateChannel(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) => api.chat.duplicate(orgId, channelId),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.channels(orgId) }),
  });
}

/** "Sair do canal": it leaves my list, or stays in it to join again when it is public. */
export function useLeaveChannel(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) => api.chat.leave(orgId, channelId),
    // A private one leaves the list at once; a public one stays, to join again, with nothing unread.
    ...optimistic(qc, (channelId: string) => [
      edit<Channel[]>(keys.channels(orgId), (list) =>
        list.flatMap((c) => {
          if (c.id !== channelId) return [c];
          if (c.visibility === "private") return [];
          return [{ ...c, isMember: false, unreadCount: 0, mentionCount: 0, lastReadAt: null }];
        }),
      ),
    ]),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.channels(orgId) }),
  });
}

/** "Apagar canal" (owners and admins): `name` as the person typed it. */
export function useDeleteChannel(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ channelId, name }: { channelId: string; name: string }) =>
      api.chat.deleteChannel(orgId, channelId, name),
    // Not before the answer: the server checks the name typed. Then it leaves the list without waiting for its read.
    onSuccess: (_done, { channelId }) => {
      qc.setQueryData<Channel[]>(keys.channels(orgId), (list) => list?.filter((c) => c.id !== channelId));
      void qc.invalidateQueries({ queryKey: keys.channels(orgId) });
    },
  });
}

// ── Direct messages ─────────────────────────────────────────────────────────

export const dmsQuery = (api: ApiClient, orgId: string) =>
  queryOptions({
    queryKey: keys.dms(orgId),
    queryFn: bootFirst("dms", orgId, () => api.dms.list(orgId)),
    staleTime: 30_000,
    refetchOnMount: unlessBooting,
    ...BACK_TO_TAB,
  });

export const useDms = (orgId: string) => useQuery(dmsQuery(useApi(), orgId));

/** What a part of the screen reads of the direct messages (`pick`), as `useChannelsPick` does of the channels. */
export const useDmsPick = <T>(orgId: string, pick: (list: DirectMessage[]) => T) =>
  useQuery({ ...dmsQuery(useApi(), orgId), select: pick }).data;

/** Whether a channel or a direct message is one I can open. Until both lists are here, it is. */
export function useOpensConversation(orgId: string, channelId: string | undefined) {
  const channel = useChannelsPick(orgId, (list) => list.some((c) => c.id === channelId));
  const dm = useDmsPick(orgId, (list) => list.some((d) => d.channelId === channelId));
  return channel !== false || dm !== false;
}

/** "Visto" in a DM between people: where the others stopped reading (live: `channel.read`). */
export function useDmReads(orgId: string, channelId: string, enabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: keys.dmReads(orgId, channelId),
    queryFn: () => api.dms.reads(orgId, channelId),
    enabled,
    staleTime: 60_000,
  });
}

/** `channel.read`: someone in a DM read up to a moment ("Visto" moves). */
export function cacheDmRead(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  event: { channelId: string; userId: string; lastReadAt: string },
) {
  qc.setQueryData<DmRead[]>(keys.dmReads(orgId, event.channelId), (reads) =>
    withRead(reads, { userId: event.userId, lastReadAt: event.lastReadAt }),
  );
}

// ── Knowledge (phase 5) ─────────────────────────────────────────────────────

/** A search; with `filters` (ADR 0123) it runs with no words too, as long as one filter is set. */
export const useSearch = (orgId: string, q: string, kinds: SearchKind[], filters?: SearchFilterInput) => {
  const api = useApi();
  const text = q.trim();
  const filtered = Object.keys(filters ?? {}).some((k) => k !== "sort");
  return useQuery({
    queryKey: [...keys.search(orgId, text, kinds.join(",")), filters ?? null],
    queryFn: () => api.search.query(orgId, { q: text, kinds, limit: filters ? 100 : 50, filters }),
    enabled: text.length > 0 || filtered,
    placeholderData: (previous) => previous,
  });
};

/** Reactions on one message, loaded when its actions are shown or used. */
export const useReactions = (orgId: string, messageId: string, enabled: boolean) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.reactions(orgId, messageId),
    queryFn: () => api.chat.reactions(orgId, messageId),
    enabled,
    staleTime: 30_000,
  });
};

export function useToggleReaction(orgId: string, messageId: string) {
  const api = useApi();
  const onAgentReaction = useAgentReaction();
  const qc = useQueryClient();
  const mutationKey = ["reaction", orgId, messageId];
  const queryKey = keys.reactions(orgId, messageId);
  return useMutation({
    mutationKey,
    mutationFn: ({ reaction, on }: { reaction: string; on: boolean }) =>
      on ? api.chat.react(orgId, messageId, reaction) : api.chat.unreact(orgId, messageId, reaction),
    // The pill shows at once; a refused reaction goes back to what was there.
    onMutate: ({ reaction, on }) => {
      // Only a tap needs the current user. Avoid a subscription to the session for every message.
      const meId = meUser(qc)?.id;
      if (!meId) return undefined;
      void qc.cancelQueries({ queryKey });
      const before = knownReactions(qc, orgId, messageId);
      applyReactions(qc, orgId, messageId, setMyReaction(before, reaction, meId, on), onAgentReaction);
      return { before };
    },
    onError: (_error, _input, context) => {
      if (context) qc.setQueryData(queryKey, context.before);
    },
    // An earlier answer mustn't undo a later tap (👍 then 👎 is two calls): only the last one in flight is the truth.
    onSuccess: (reactions) => {
      if (qc.isMutating({ mutationKey }) <= 1) applyReactions(qc, orgId, messageId, reactions, onAgentReaction);
    },
  });
}

/** A message's reactions as this client knows them: the reactions cache, else the message in a cached list. */
function knownReactions(qc: ReturnType<typeof useQueryClient>, orgId: string, messageId: string) {
  const cached = qc.getQueryData<ReactionCount[]>(keys.reactions(orgId, messageId));
  if (cached) return cached;
  for (const [, data] of qc.getQueriesData({ queryKey: ["org", orgId, "channel"] })) {
    if (!Array.isArray(data)) continue;
    const m = (data as Message[]).find((x) => x && x.id === messageId);
    if (m) return m.reactions ?? [];
  }
  return [];
}

/**
 * New reactions for a message (the reactor's response or `message.reactions`,
 * whichever comes first): the pills, and when a person just gave 👍/👎 the
 * agent who wrote it makes a face for everyone watching (`onAgentReaction`, the
 * web's `playAgentReaction`: only agent messages' avatars carry the message id
 * as their reaction key).
 */
export function applyReactions(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  messageId: string,
  next: ReactionCount[],
  onAgentReaction?: AgentReactionEffect,
) {
  const before = knownReactions(qc, orgId, messageId);
  for (const [reaction, kind] of [
    ["+1", "up"],
    ["-1", "down"],
  ] as const) {
    const had = new Set(before.find((r) => r.reaction === reaction)?.userIds ?? []);
    if (onAgentReaction && next.find((r) => r.reaction === reaction)?.userIds.some((u) => !had.has(u)))
      onAgentReaction(messageId, kind);
  }
  qc.setQueryData(keys.reactions(orgId, messageId), next);
}

/**
 * `message.pinned` / `message.unpinned` (and "Fixar" / "Desafixar" optimistically): the message's pin mark in every
 * cached list of that channel (timeline and threads).
 */
export function cachePinned(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  channelId: string,
  messageId: string,
  pinned: boolean,
) {
  qc.setQueriesData({ queryKey: ["org", orgId, "channel", channelId] }, (data: unknown) => {
    if (!Array.isArray(data)) return data;
    const list = data as Message[];
    if (!list.some((m) => m && m.id === messageId)) return data;
    return list.map((m) => (m.id === messageId ? { ...m, pinned } : m));
  });
}

/**
 * `message.actions` (and undo/redo results): an agent message's receipts, in
 * every cached list of that channel (timeline and threads). Replaces the list.
 */
export function cacheMessageActions(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  channelId: string,
  messageId: string,
  actions: AgentAction[],
) {
  qc.setQueriesData({ queryKey: ["org", orgId, "channel", channelId] }, (data: unknown) => {
    if (!Array.isArray(data)) return data;
    const list = data as Message[];
    if (!list.some((m) => m && m.id === messageId)) return data;
    return list.map((m) => (m.id === messageId ? { ...m, actions } : m));
  });
  // The receipt of a change to an agent's setup: undone or redone there, its card reads it again.
  if (actions.some((a) => a.kind === "agent.settings_changed")) void refreshProposals(qc, orgId);
}

/**
 * Handed works by the run that handed them (`orgId:runId`), for that run's messages still to come (`cacheMessage`): the
 * latest runs' only, as a day-long session hears many.
 */
const handedByRun = new BoundedMap<string, WorkView[]>(500);

/**
 * A handed work in a cached list: where it already is, else under the last message here of the run that handed it.
 * Unchanged when that run has no message here yet.
 */
export function withHandedWork(list: Message[], work: WorkView): Message[] {
  const at = list.findIndex((m) => m?.handedWorks?.some((w) => w.id === work.id));
  if (at >= 0)
    return list.map((m, i) =>
      i === at ? { ...m, handedWorks: m.handedWorks?.map((w) => (w.id === work.id ? work : w)) } : m,
    );
  const last = list.findLastIndex((m) => m && m.agentRunId === work.askerRunId);
  if (last < 0) return list;
  return list.map((m, i) => (i === last ? { ...m, handedWorks: [...(m.handedWorks ?? []), work] } : m));
}

/**
 * A move is already committed. Drop the old rows before saving another local snapshot and retarget
 * the composer's links before opening the new conversation, even on a slow connection. Refetch the
 * destination normally so it never starts with an incomplete thread.
 */
export function cacheMovedMessages(
  qc: QueryClient,
  orgId: string,
  channelId: string,
  root: string,
  inThread: boolean,
  { messageIds: ids, threadAfterReturn: after }: { messageIds?: string[]; threadAfterReturn?: ThreadAfterReturn },
) {
  if (!inThread) {
    // The server can tell an empty work thread from a named one, and a previous discussion
    // from another pending job. Apply its counts once even when both HTTP and the event arrive.
    if (after !== undefined)
      applyEdits(
        qc,
        threadEdits(orgId, root, (t) => {
          if (t.channelId !== channelId) return t;
          if (after === null) return null;
          return {
            ...t,
            replyCount: after.replyCount,
            lastMessage: after.replyCount === t.replyCount ? t.lastMessage : null,
            ...(after.idle ? { working: false, needsYou: false, wait: null, since: null, worker: null } : {}),
          };
        }),
      );
    // A visit can outlive an empty work thread even if the job moved before its first request.
    const recent = keys.recents(orgId);
    if (qc.getQueryData<RecentPlace[]>(recent)?.some((p) => p.channelId === channelId && p.threadId === root))
      void qc.invalidateQueries({ queryKey: recent });
  }
  if (!ids?.length) return;
  const key = inThread ? keys.messages(orgId, channelId) : keys.thread(orgId, channelId, root);
  const moved = new Set(ids);
  if (!inThread && after === undefined) {
    // Older servers: the link under the card comes from a separate read. Don't offer a waiting link
    // beside the very request that just came back. Keep a real discussion and its title intact.
    const rows = qc.getQueryData<Message[]>(key);
    const anchor =
      rows?.find((m) => m.id === root) ??
      qc.getQueryData<Message[]>(keys.messages(orgId, channelId))?.find((m) => m.id === root);
    if (anchor?.longWork && !rows?.some((m) => m.id !== root && !moved.has(m.id))) {
      const index = keys.channelThreads(orgId, channelId, "all");
      qc.setQueryData<ThreadPage>(index, (page) => {
        const entry = page?.threads.find((t) => t.id === root);
        if (!page || !entry || entry.replyCount !== moved.size || entry.context || entry.mission) return;
        const empty = { ...entry, replyCount: 0, lastMessage: null, needsYou: false };
        return { ...page, threads: page.threads.map((t) => (t === entry ? empty : t)) };
      });
    }
  }
  qc.setQueryData<Message[]>(key, (list) =>
    list?.some((m) => moved.has(m.id)) ? list.filter((m) => !moved.has(m.id)) : undefined,
  );
  const to = inThread ? root : null;
  qc.setQueryData<WaitingList>(keys.waiting(orgId), (list) => {
    if (!list) return;
    const items = list.items.map((item) => {
      const { source } = item;
      if (
        (source.channelId ?? source.dmId) !== channelId ||
        !source.messageId ||
        !moved.has(source.messageId) ||
        (source.threadId ?? null) === to
      )
        return item;
      return { ...item, source: { ...source, threadId: to ?? undefined } };
    });
    return items.some((item, i) => item !== list.items[i]) ? { ...list, items } : undefined;
  });
  qc.setQueryData<Approval[]>(keys.approvals(orgId), (list) => {
    if (!list) return;
    const items = list.map((a) =>
      a.status === "pending" && a.channelId === channelId && a.messageId && moved.has(a.messageId) && a.threadId !== to
        ? { ...a, threadId: to }
        : a,
    );
    return items.some((a, i) => a !== list[i]) ? items : undefined;
  });
}

/** Set an explicit destination. An open card moves between two lists and keeps the same message id. */
export function useSetWorkThread(orgId: string, channelId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ runId, inThread }: { runId: string; inThread: boolean }) =>
      api.agents.setWorkThread(orgId, runId, inThread),
    onSuccess: (result, { inThread }) => {
      cacheMovedMessages(qc, orgId, channelId, result.work.anchorMessageId, inThread, result);
      cacheMessageWork(qc, orgId, channelId, result.work);
    },
    onSettled: () => {
      // A stale button can also mean that a different device already moved or finished this job.
      void qc.invalidateQueries({ queryKey: ["org", orgId, "channel", channelId] });
      void qc.invalidateQueries({ queryKey: keys.threads(orgId) });
      void qc.invalidateQueries({ queryKey: keys.notifications(orgId) });
      void qc.invalidateQueries({ queryKey: keys.approvals(orgId) });
    },
    meta: { silent: true },
  });
}

/** A long work changed (`agent.work`, ADR 0121): its anchor's cached message carries the new view. */
export function cacheMessageWork(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  channelId: string,
  work: WorkView,
) {
  if (work.askerRunId) {
    const key = `${orgId}:${work.askerRunId}`;
    handedByRun.set(key, [...(handedByRun.get(key) ?? []).filter((w) => w.id !== work.id), work]);
  }
  qc.setQueriesData({ queryKey: ["org", orgId, "channel", channelId] }, (data: unknown) => {
    if (!Array.isArray(data)) return data;
    const list = data as Message[];
    if (work.askerRunId) return withHandedWork(list, work);
    if (!list.some((m) => m && m.id === work.anchorMessageId)) return data;
    return list.map((m) => (m.id === work.anchorMessageId ? { ...m, longWork: work } : m));
  });
}

/** One receipt changed: put it in its message's cached list (keeps the others). */
function cacheOneAction(qc: ReturnType<typeof useQueryClient>, orgId: string, channelId: string, action: AgentAction) {
  qc.setQueriesData({ queryKey: ["org", orgId, "channel", channelId] }, (data: unknown) => {
    if (!Array.isArray(data)) return data;
    const list = data as Message[];
    if (!list.some((m) => m && m.id === action.messageId)) return data;
    return list.map((m) =>
      m.id === action.messageId
        ? { ...m, actions: (m.actions ?? []).map((a) => (a.id === action.id ? action : a)) }
        : m,
    );
  });
}

/**
 * Desfazer / Refazer / Desfazer tudo on an agent's receipts. The cached
 * message updates from the answer (the `message.actions` event follows for
 * everyone). Errors are `ApiError` with `code` (`action.changed_since`…):
 * silent for the global handler, the screen says them (`actionErrorKey`).
 */
export function useAgentActions(orgId: string, channelId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const one = (result: AgentAction) => cacheOneAction(qc, orgId, channelId, result);
  return {
    undo: useMutation({
      mutationFn: (actionId: string) => part(api, "actions").undo(orgId, actionId),
      onSuccess: one,
      meta: { silent: true },
    }),
    redo: useMutation({
      mutationFn: (actionId: string) => part(api, "actions").redo(orgId, actionId),
      onSuccess: one,
      meta: { silent: true },
    }),
    undoAll: useMutation({
      mutationFn: (messageId: string) => part(api, "actions").undoMessage(orgId, messageId),
      onSuccess: (result, messageId) => cacheMessageActions(qc, orgId, channelId, messageId, result.actions),
      meta: { silent: true },
    }),
  };
}

export function useCorrectMessage(orgId: string) {
  const api = useApi();
  return useMutation({
    mutationFn: ({ messageId, body }: { messageId: string; body: string }) => api.chat.correct(orgId, messageId, body),
  });
}

// ── Invites, custom MCP ─────────────────────────────────────────────────────

/** `others`: also everyone else's personal ones (who manages connectors gets them, as read-only rows). */
export const useCustomServers = (orgId: string, enabled = true, { others = false } = {}) => {
  const api = useApi();
  return useQuery({
    queryKey: others ? [...keys.customServers(orgId), "others"] : keys.customServers(orgId),
    queryFn: () => api.customConnectors.list(orgId, { others }),
    enabled,
  });
};

/**
 * A personal account's agent IDs also live on the connection lists, including the one Lodi's receipt reads, and a
 * Telegram routine says whether its agent reads the bot.
 */
export function refreshConnectionUsers(qc: QueryClient, orgId: string) {
  void qc.invalidateQueries({ queryKey: keys.routines(orgId) });
  void qc.invalidateQueries({ queryKey: keys.connections(orgId) });
  void qc.invalidateQueries({ queryKey: keys.customServers(orgId) });
}

export function useCustomServerAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: keys.customServers(orgId) });
  return {
    connect: useMutation({
      mutationFn: (input: Parameters<typeof api.customConnectors.connect>[1]) =>
        api.customConnectors.connect(orgId, input),
      // A new server changes agents' access trees too.
      onSuccess: () => Promise.all([done(), qc.invalidateQueries({ queryKey: keys.access(orgId) })]),
      // The form says its own failures: a refused header shows on its row.
      meta: { silent: true },
    }),
    refresh: useMutation({ mutationFn: (id: string) => api.customConnectors.refresh(orgId, id), onSuccess: done }),
    save: useMutation({
      mutationFn: ({
        id,
        ...input
      }: {
        id: string;
        label: string;
        tools: { name: string; access: ToolDecision; label: string }[];
        /** Whether agents get the server's own instructions; left as it is when absent. */
        useInstructions?: boolean;
      }) => api.customConnectors.saveTools(orgId, id, input),
      onSuccess: done,
    }),
    disconnect: useMutation({
      mutationFn: (id: string) => api.customConnectors.disconnect(orgId, id),
      onSuccess: done,
    }),
  };
}

/**
 * The workspace's own OAuth client for an MCP server (who manages connectors), read once the form that shows it
 * opens: asking takes a request to the server.
 */
export function useOwnOAuthClient(orgId: string, serverUrl: string, enabled: boolean) {
  const api = useApi();
  const qc = useQueryClient();
  const key = keys.ownOAuthClient(orgId, serverUrl);
  return {
    current: useQuery({
      queryKey: key,
      queryFn: () => api.customConnectors.ownClient(orgId, serverUrl),
      enabled: enabled && serverUrl !== "",
      retry: false,
      staleTime: 60_000,
      meta: { quiet: true },
    }),
    save: useMutation({
      mutationFn: (input: { clientId: string; clientSecret?: string; scopes?: string }) =>
        api.customConnectors.setOwnClient(orgId, { serverUrl, ...input }),
      onSuccess: (saved) => qc.setQueryData(key, saved),
      meta: { silent: true },
    }),
    remove: useMutation({
      mutationFn: (issuer: string) => api.customConnectors.removeOwnClient(orgId, issuer),
      onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    }),
  };
}

// ── Memory and proposals (phase 5) ──────────────────────────────────────────

export const useMemory = (orgId: string, agentId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.memory(orgId, agentId), queryFn: () => api.memory.list(orgId, agentId) });
};

/** What all the agents know (the viewer's share of it), for the map of the workspace's memory. */
export const useOrgMemories = (orgId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.orgMemories(orgId), queryFn: () => api.memory.listAll(orgId) });
};

/** "O que sabe sobre você": the agent's memories that came from the viewer, each with the message. */
export const useMemoryAboutMe = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.memoryAboutMe(orgId, agentId),
    queryFn: () => api.memory.list(orgId, agentId, { about: "me" }),
    enabled,
  });
};

/** "O que fez por você": the agent's receipts, files and approvals that involve the viewer. */
export function useAgentForYou(orgId: string, agentId: string, enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: keys.agentForYou(orgId, agentId),
    queryFn: () => part(api, "agentForYou").get(orgId, agentId),
    enabled: enabled && Boolean(api.agentForYou),
    staleTime: 15_000,
  });
}

type MemoryChange =
  | { type: "edit"; id: string; text: string; title: string }
  | { type: "pin"; id: string; pinned: boolean }
  | { type: "archive"; id: string; archived: boolean }
  | { type: "confirm"; id: string }
  | { type: "team"; id: string };

/** What a memory change does to the memory as listed, or null where only the answer knows (made the team's). */
function memoryPatch(action: MemoryChange): Partial<Memory> | null {
  if (action.type === "edit") return { text: action.text, summary: action.title || null };
  if (action.type === "pin") return { pinned: action.pinned };
  if (action.type === "archive") return { archived: action.archived };
  if (action.type === "confirm") return { verified: true, lowTrust: false };
  return null;
}

type MemoryList = (list: Memory[]) => Memory[];

/** Every list a memory shows in: the agent's (and "about me"), the workspace's map and the team's (`team`). */
const memoryLists = (orgId: string, agentId: string, update: MemoryList, team = update): CacheEdit[] => [
  editAll<Memory[]>(keys.memory(orgId, agentId), update),
  edit<Memory[]>(keys.orgMemories(orgId), update),
  edit<Memory[]>(keys.teamMemories(orgId), team),
];

export function useMemoryAction(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: MemoryChange) => {
      if (action.type === "edit") return api.memory.edit(orgId, action.id, { text: action.text, title: action.title });
      if (action.type === "pin") return api.memory.setPinned(orgId, action.id, action.pinned);
      if (action.type === "confirm") return api.memory.confirm(orgId, action.id);
      if (action.type === "team") return api.memory.makeTeam(orgId, action.id);
      return api.memory.setArchived(orgId, action.id, action.archived);
    },
    // A pin, an archive, an edit or a confirmation shows at once in every list.
    ...optimistic(qc, (action: MemoryChange) => {
      const patch = memoryPatch(action);
      if (!patch) return [];
      const update = patchIn<Memory>(action.id, patch);
      // The team's list holds no archived memory: one archived leaves it.
      const gone = action.type === "archive" && action.archived;
      return memoryLists(orgId, agentId, update, gone ? without<Memory>(action.id) : update);
    }),
    onSuccess: (saved, action) => {
      // The memory as saved, in place, before the lists read again (made the team's, it is another one).
      if (action.type !== "team") {
        const put = (list: Memory[] | undefined) => list?.map((m) => (m.id === saved.id ? { ...m, ...saved } : m));
        qc.setQueriesData<Memory[]>({ queryKey: keys.memory(orgId, agentId) }, put);
        qc.setQueryData<Memory[]>(keys.orgMemories(orgId), put);
        qc.setQueryData<Memory[]>(keys.teamMemories(orgId), put);
      }
      void qc.invalidateQueries({ queryKey: keys.memory(orgId, agentId) });
      void qc.invalidateQueries({ queryKey: keys.orgMemories(orgId) });
      void qc.invalidateQueries({ queryKey: keys.teamMemories(orgId) });
    },
  });
}

/**
 * The same change on many things, `atOnce` together: the ones that changed, the ones that didn't and the first reason.
 * It never throws, so a refusal among them is the caller's to say.
 */
async function changeEach(ids: readonly string[], change: (id: string) => Promise<unknown>, atOnce = 1) {
  const done: string[] = [];
  const failed: string[] = [];
  let error: unknown;
  for (let i = 0; i < ids.length; i += atOnce) {
    const batch = ids.slice(i, i + atOnce);
    const results = await Promise.allSettled(batch.map(change));
    for (const [k, r] of results.entries()) {
      (r.status === "fulfilled" ? done : failed).push(batch[k] as string);
      if (r.status === "rejected") error ??= r.reason;
    }
  }
  return { done, failed, error };
}

/** Archives (or restores) many of an agent's memories, a few at a time (`changeEach`). */
export function useArchiveMemories(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, archived }: { ids: readonly string[]; archived: boolean }) =>
      changeEach(ids, (id) => api.memory.setArchived(orgId, id, archived), 10),
    onSettled: () =>
      Promise.all(
        [keys.memory(orgId, agentId), keys.orgMemories(orgId), keys.teamMemories(orgId)].map((queryKey) =>
          qc.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** "Forget all" on the right hand's Memory tab: its lists read again once the server forgot. */
export function useForgetRightHandLearned(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.memory.forgetRightHandLearned(orgId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.memory(orgId, agentId) });
      void qc.invalidateQueries({ queryKey: keys.orgMemories(orgId) });
    },
  });
}

/** The agent's notebook in its Memória tab (ADR 0167, addendum of 2026-12-02). */
export const useNotebook = (orgId: string, agentId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.notebook(orgId, agentId), queryFn: () => api.memory.notebook(orgId, agentId) });
};

/** Saves a page of it; the page shows as saved at once. */
export function useSaveNotebook(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ page, content }: { page: "shared" | "mine"; content: string }) =>
      api.memory.saveNotebook(orgId, agentId, page, content),
    onSuccess: (saved, { page }) => {
      qc.setQueryData<{ shared: NotebookPage | null; mine: NotebookPage }>(keys.notebook(orgId, agentId), (old) =>
        old ? { ...old, [page]: saved } : old,
      );
    },
  });
}

/** Memória do time (ADR 0167). */
export const useTeamMemories = (orgId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.teamMemories(orgId), queryFn: () => api.memory.listTeam(orgId) });
};

export const useProposals = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.proposals(orgId), queryFn: () => api.proposals.list(orgId), enabled });
};

/**
 * A proposal card's rows, in the card's order, read by id: the list only holds the newest, and a card stays whole
 * however many came after it. (A server without `ids` sends the list: the card's rows are picked from it.)
 */
export function useCardProposals(orgId: string, ids: string[]) {
  return useCardProposalRows(orgId, ids).rows;
}

/**
 * The same rows, and whether the server answered (`settled`): an id missing from `rows` then is one the viewer may not
 * read (another agent's settings, the workspace's context), not one still on its way.
 */
export function useCardProposalRows(orgId: string, ids: string[]) {
  const api = useApi();
  const query = useQuery({
    queryKey: keys.cardProposals(orgId, ids),
    queryFn: () => api.proposals.list(orgId, { ids }),
    enabled: ids.length > 0,
  });
  const rows = (query.data ?? [])
    .filter((p) => ids.includes(p.id))
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return { rows, settled: ids.length === 0 || query.isSuccess || query.isError };
}

/**
 * What accepted proposals changed on their agents' pages, wherever they were accepted: the instructions and role
 * (profile card, hero, team), and the apps (the Access tab and the matrix).
 */
function refreshAccepted(qc: QueryClient, orgId: string, decided: Proposal[]) {
  // Applied or put back (ADR 0219): either way what it changed on the agent's page moved.
  const accepted = decided.filter(
    (p) => (p.status === "accepted" || p.status === "undone") && p.target.type !== "org_context",
  );
  if (accepted.length === 0) return;
  void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
  void qc.invalidateQueries({ queryKey: keys.team(orgId) });
  for (const p of accepted) {
    void qc.invalidateQueries({ queryKey: keys.agentDetail(orgId, p.agentId) });
    if (p.target.type === "agent_access") void qc.invalidateQueries({ queryKey: keys.scopes(orgId, p.agentId) });
  }
  if (accepted.some((p) => p.target.type === "agent_access"))
    void qc.invalidateQueries({ queryKey: keys.access(orgId) });
  // A settings card may seat an agent in a channel or take it out.
  if (accepted.some((p) => p.target.type === "agent_settings"))
    void qc.invalidateQueries({ queryKey: keys.channels(orgId) });
}

/** The proposals and the overview: after an undo here, or a `proposal.*` event from elsewhere. */
export function refreshProposals(qc: QueryClient, orgId: string) {
  void qc.invalidateQueries({ queryKey: keys.overview(orgId) });
  return qc.invalidateQueries({ queryKey: keys.proposals(orgId) });
}

/** Every list of proposals (the inbox's and each card's) through `update`, now. */
function editProposals(qc: QueryClient, orgId: string, update: (list: Proposal[]) => Proposal[]) {
  qc.setQueriesData<Proposal[]>({ queryKey: keys.proposals(orgId) }, (list) => (list ? update(list) : list));
}

/** Undo on a change an agent applied (ADR 0219): the row comes back `undone`, and what it changed is read again. */
export function useUndoProposal(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.proposals.undo(orgId, id),
    onSuccess: (row) => {
      editProposals(qc, orgId, patchIn<Proposal>(row.id, row));
      refreshAccepted(qc, orgId, [row]);
    },
    onSettled: () => void refreshProposals(qc, orgId),
  });
}

/** "Make the change" on one not made yet: applied as the viewer, the row then reads applied by them. */
export function useApplyProposal(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.proposals.accept(orgId, id),
    onSuccess: (row) => {
      editProposals(qc, orgId, patchIn<Proposal>(row.id, row));
      refreshAccepted(qc, orgId, [row]);
      if (row.target.type === "skill") void qc.invalidateQueries({ queryKey: keys.skills(orgId) });
    },
    onSettled: () => void refreshProposals(qc, orgId),
  });
}

/**
 * A choice on the right hand's rule card (`RuleChoiceCard`): its rows applied and the card's others refused, as the
 * viewer, or `undo` putting back what it applied. Rows are decided one by one: one that fails stops there and the card
 * reads the rest as they are.
 */
export function useDecideProposals(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (d: { accept?: string[]; refuse?: string[]; undo?: string[] }) => {
      const rows: Proposal[] = [];
      for (const id of d.accept ?? []) rows.push(await api.proposals.accept(orgId, id));
      for (const id of d.refuse ?? []) rows.push(await api.proposals.refuse(orgId, id));
      for (const id of d.undo ?? []) rows.push(await api.proposals.undo(orgId, id));
      return rows;
    },
    onSuccess: (rows) => {
      for (const row of rows) editProposals(qc, orgId, patchIn<Proposal>(row.id, row));
      refreshAccepted(qc, orgId, rows);
    },
    onSettled: () => void refreshProposals(qc, orgId),
  });
}

/** People, files and today's uploads against the workspace's limits (ADR 0079): any member. */
export const useWorkspaceLimits = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.limits(orgId), queryFn: () => api.orgs.limits(orgId), enabled });
};

export const useCaptcha = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.captcha(orgId), queryFn: () => api.captcha.get(orgId), enabled });
};

export function useSaveCaptcha(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<ApiClient["captcha"]["save"]>[1]) => api.captcha.save(orgId, input),
    onSuccess: (policy) => {
      qc.setQueryData<CaptchaSettings>(keys.captcha(orgId), (current) => (current ? { ...current, policy } : current));
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.captcha(orgId) }),
  });
}

export function useCancelCaptcha(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (attemptId: string) => api.captcha.cancel(orgId, attemptId),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.captcha(orgId) }),
  });
}

export const useStorage = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.storage(orgId), queryFn: () => api.storage.get(orgId), enabled });
};

export function useTestStorage(orgId: string) {
  const api = useApi();
  return useMutation({ mutationFn: (input: S3Input) => api.storage.test(orgId, input) });
}

export function useSaveStorage(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { kind: "agentes" } | { kind: "s3"; s3: S3Input }) => api.storage.save(orgId, input),
    onSuccess: (config) => {
      qc.setQueryData(keys.storage(orgId), config);
      qc.removeQueries({ queryKey: keys.storageMigration(orgId) });
      void qc.invalidateQueries({ queryKey: keys.limits(orgId) });
    },
  });
}

/** Copy status; polls while the copy runs. */
export const useStorageMigration = (orgId: string, enabled: boolean) => {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.storageMigration(orgId),
    queryFn: async () => {
      const was = qc.getQueryData<StorageMigration | null>(keys.storageMigration(orgId))?.status;
      const m = await api.storage.migration(orgId);
      // A copy that stops has moved files from one storage to the other: what each holds (`usage`, and what the
      // storage limit counts) is stale.
      if (was === "running" && m?.status !== "running") {
        void qc.invalidateQueries({ queryKey: keys.storage(orgId), exact: true });
        void qc.invalidateQueries({ queryKey: keys.limits(orgId) });
      }
      return m;
    },
    enabled,
    refetchInterval: (q) => (q.state.data?.status === "running" ? 1500 : false),
    refetchIntervalInBackground: true,
  });
};

export function useStartMigration(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.storage.migrate(orgId),
    onSuccess: (m) => qc.setQueryData(keys.storageMigration(orgId), m),
  });
}

/**
 * The Drive's files for `filters`, a page of 100 at a time (`fetchNextPage` while `hasNextPage`): `artifacts` is what
 * loaded so far, `counts` how many each kind has for these filters (kinds left out), from the first page.
 */
export function useArtifacts(orgId: string, filters: ArtifactFilters) {
  const api = useApi();
  const query = useInfiniteQuery({
    queryKey: keys.artifactList(orgId, filters),
    queryFn: ({ pageParam }) => api.artifacts.page(orgId, filters, pageParam || undefined),
    initialPageParam: "",
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: (prev) => prev,
  });
  const pages = query.data?.pages;
  // A file that moved to another page while the next one loaded comes once, where it came first.
  const artifacts = useMemo(
    () => [...new Map((pages ?? []).flatMap((p) => p.artifacts).map((a) => [a.id, a])).values()],
    [pages],
  );
  return { ...query, artifacts: query.data ? artifacts : undefined, counts: pages?.[0]?.counts ?? null };
}

/** Every Drive folder of the workspace (the apps build the tree from `parentId`). */
export const useDriveFolders = (orgId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.driveFolders(orgId), queryFn: () => api.artifacts.folders(orgId) });
};

/**
 * Arranging the Drive: folders made, renamed, moved and deleted, files moved and renamed. Each refreshes the Drive's
 * lists and folders.
 */
export function useDriveArrange(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const options = { onSettled: () => void qc.invalidateQueries({ queryKey: keys.artifacts(orgId) }) };
  const folders = keys.driveFolders(orgId);
  return {
    // A new folder needs its id: it shows with the answer, before the lists read again.
    createFolder: useMutation({
      mutationFn: (input: { name: string; parentId?: string | null }) => api.artifacts.createFolder(orgId, input),
      onSuccess: (folder) =>
        qc.setQueryData<DriveFolder[]>(folders, (list) =>
          list && !list.some((f) => f.id === folder.id) ? [...list, folder] : list,
        ),
      ...options,
    }),
    // Renamed or moved at once; a move into itself is refused and goes back.
    updateFolder: useMutation({
      mutationFn: (input: { id: string; name?: string; parentId?: string | null }) =>
        api.artifacts.updateFolder(orgId, input.id, { name: input.name, parentId: input.parentId }),
      ...optimistic(qc, ({ id, name, parentId }: { id: string; name?: string; parentId?: string | null }) => [
        edit<DriveFolder[]>(
          folders,
          patchIn<DriveFolder>(id, {
            ...(name !== undefined ? { name } : {}),
            ...(parentId !== undefined ? { parentId } : {}),
          }),
        ),
      ]),
      ...options,
    }),
    // The folder and the ones inside it go at once.
    deleteFolder: useMutation({
      mutationFn: (id: string) => api.artifacts.deleteFolder(orgId, id),
      ...optimistic(qc, (id: string) => [
        edit<DriveFolder[]>(folders, (list) => {
          const gone = new Set([id]);
          for (let grew = true; grew; ) {
            grew = false;
            for (const f of list)
              if (f.parentId && gone.has(f.parentId) && !gone.has(f.id)) {
                gone.add(f.id);
                grew = true;
              }
          }
          return list.filter((f) => !gone.has(f.id));
        }),
      ]),
      ...options,
    }),
    // A list of one folder loses the files that leave it; the others show them in their new place.
    move: useMutation({
      mutationFn: (input: { ids: string[]; folderId: string | null }) =>
        api.artifacts.move(orgId, input.ids, input.folderId),
      ...optimistic(qc, ({ ids, folderId }: { ids: string[]; folderId: string | null }) =>
        driveListEdits(qc, orgId, (list, filters) =>
          list.flatMap((a) => {
            if (!ids.includes(a.id)) return [a];
            if (filters.folderId !== undefined && filters.folderId !== folderId) return [];
            return [{ ...a, folderId }];
          }),
        ),
      ),
      ...options,
    }),
    rename: useMutation({
      mutationFn: (input: { id: string; title: string }) => api.artifacts.rename(orgId, input.id, input.title),
      ...optimistic(qc, ({ id, title }: { id: string; title: string }) => [
        ...driveListEdits(qc, orgId, (list) => list.map((a) => (a.id === id ? { ...a, title } : a))),
        // The file's own reads (each version), not its conversation's.
        editWhere<ArtifactDetail>(
          [...keys.artifacts(orgId), "one", id],
          (q) => q.queryKey.length === 6,
          (detail) => ({ ...detail, title }),
        ),
      ]),
      ...options,
    }),
  };
}

/** Every loaded list of the Drive (each with its filters), its pages through `update`. */
function driveListEdits(
  qc: QueryClient,
  orgId: string,
  update: (artifacts: Artifact[], filters: ArtifactFilters) => Artifact[],
): CacheEdit[] {
  return qc
    .getQueriesData<InfiniteData<ArtifactPage>>({ queryKey: [...keys.artifacts(orgId), "list"] })
    .map(([key]) => {
      const filters = (key[4] ?? {}) as ArtifactFilters;
      return edit<InfiniteData<ArtifactPage>>(key, (data) => ({
        ...data,
        pages: data.pages.map((page) => ({ ...page, artifacts: update(page.artifacts, filters) })),
      }));
    });
}

/** One artifact at a version (latest when omitted). */
/** `GET …/artifacts-trash`: deleted files (30 days). */
export const useArtifactTrash = (orgId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: [...keys.artifacts(orgId), "trash"] as const,
    queryFn: () => api.artifacts.trash(orgId),
  });
};

/**
 * Where a live file's conversation lives (ADR 0199): the one the file already carries, or, once `open`, the one the
 * server makes on first use. Null until then. `useTaskConversation` for a file.
 */
export function useFileConversation(
  orgId: string,
  artifact: Pick<Artifact, "id" | "conversation">,
  open: boolean,
): FileConversationRef | null {
  const api = useApi();
  const made = useQuery({
    queryKey: [...keys.artifact(orgId, artifact.id), "conversation"],
    queryFn: () => api.artifacts.conversation(orgId, artifact.id),
    enabled: open && !artifact.conversation,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const known: FileConversation | null | undefined = artifact.conversation;
  return known ?? made.data ?? null;
}

export const useArtifact = (orgId: string, id: string | null, version?: number) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.artifact(orgId, id ?? "", version),
    queryFn: () => api.artifacts.get(orgId, id ?? "", version),
    enabled: Boolean(id),
    // Every chat row can show a file. Rows without one have no updates to watch on the shared empty key.
    subscribed: Boolean(id),
    // Old versions never change; head artifacts are seeded by `messages?include=cards` and invalidated by realtime.
    staleTime: version ? Number.POSITIVE_INFINITY : 30_000,
  });
};

/** A vote: the answers come in over the socket (`poll.updated`). */
export const usePoll = (orgId: string, id: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.poll(orgId, id ?? ""),
    queryFn: () => api.artifacts.poll(orgId, id ?? ""),
    enabled: Boolean(id),
  });
};

export const useVote = (orgId: string, id: string) => {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (options: number[]) => api.artifacts.vote(orgId, id, options),
    onSuccess: (poll) => qc.setQueryData(keys.poll(orgId, id), poll),
  });
};

/** A choice card's answer (ADR 0124): it comes in over the socket too (`choices.updated`). */
export const useChoices = (orgId: string, id: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.choices(orgId, id ?? ""),
    queryFn: () => api.artifacts.choices(orgId, id ?? ""),
    enabled: Boolean(id),
  });
};

export const useAnswerChoices = (orgId: string, id: string) => {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ picks, others }: ChoiceAnswer) =>
      api.artifacts.answerChoices(orgId, id, picks, newClientId(), others),
    onSuccess: (out) => qc.setQueryData(keys.choices(orgId, id), out.choices),
    // The card says it itself, and says nothing when someone answered first.
    meta: { silent: true },
  });
};

export const useKeepBlock = (orgId: string, id: string) => {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.artifacts.keep(orgId, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.artifacts(orgId) }),
  });
};

export const useBlockReply = (orgId: string, id: string) => {
  const api = useApi();
  return useMutation({
    mutationFn: ({ text, clientId }: { text: string; clientId: string }) =>
      api.artifacts.reply(orgId, id, text, clientId),
  });
};

/** How long a block's changes gather before they go: a dragged slider sends a few values, not one per step. */
const BLOCK_SEND_MS = 250;

/**
 * A live block's state, one for everyone in the conversation (ADR 0113): what the person changes in the page goes
 * to the server, what others change arrives over the socket (`block.state`), and a random pick is the server's
 * (`draw`). `forPage` is what the running page should show, leaving out the values the person is still changing.
 */
export function useSharedBlock(orgId: string, id: string, version: number) {
  const api = useApi();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: keys.blockState(orgId, id, version),
    queryFn: () => api.artifacts.blockState(orgId, id, version),
  });
  /** Changed in the page and not sent yet, and sent with no answer yet. */
  const queued = useRef<Record<string, unknown>>({});
  const sending = useRef<Record<string, unknown>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const keep = useCallback(
    (next: BlockState) =>
      qc.setQueryData<BlockState>(keys.blockState(orgId, id, version), (old) => newerBlockState(old, next)),
    [qc, orgId, id, version],
  );

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const values = queued.current;
    if (Object.keys(values).length === 0) return;
    queued.current = {};
    Object.assign(sending.current, values);
    const done = () => {
      for (const key of Object.keys(values)) if (sending.current[key] === values[key]) delete sending.current[key];
    };
    api.artifacts.setBlockState(orgId, id, version, values).then(
      (next) => {
        done();
        keep(next);
      },
      () => {
        done();
        // Not kept: the page goes back to what everyone sees.
        void qc.invalidateQueries({ queryKey: keys.blockState(orgId, id, version) });
      },
    );
  }, [api, qc, keep, orgId, id, version]);

  useEffect(() => () => flush(), [flush]);

  /** What the page holds now; only what the person changed (`used`) is shared. */
  const fromPage = useCallback(
    (local: Record<string, unknown>, used: boolean) => {
      const shared = qc.getQueryData<BlockState>(keys.blockState(orgId, id, version));
      if (!used || !shared) return;
      const changes = stateChanges(local, { ...shared.state, ...sending.current, ...queued.current });
      if (!changes) return;
      Object.assign(queued.current, changes);
      timer.current ??= setTimeout(flush, BLOCK_SEND_MS);
    },
    [qc, flush, orgId, id, version],
  );

  const draw = useCallback(
    (name: string, options: string[]) =>
      api.artifacts.drawBlock(orgId, id, version, name, options).then(keep, () => {}),
    [api, keep, orgId, id, version],
  );

  const block = query.data;
  const changing = new Set([...Object.keys(queued.current), ...Object.keys(sending.current)]);
  return {
    block,
    /** The state came, or can't: a page waits for it, so it never starts from its own defaults over everyone's. */
    loaded: query.isSuccess || query.isError,
    forPage: block ? stateForPage(block, changing) : null,
    /** Values this person changed that the server hasn't taken yet. */
    changing,
    fromPage,
    draw,
  };
}

/**
 * A block drawn by the app itself (ADR 0113): everyone's state, with what this person just changed shown at once
 * while it goes to the server. `set` is a person's own act (a drag, a tap), so it is always shared.
 */
export function useBlockValues(orgId: string, id: string, version: number) {
  const shared = useSharedBlock(orgId, id, version);
  const [mine, setMine] = useState<Record<string, unknown>>({});
  const { fromPage, block, changing } = shared;
  const set = useCallback(
    (values: Record<string, unknown>) => {
      setMine((old) => ({ ...old, ...values }));
      fromPage(values, true);
    },
    [fromPage],
  );
  const base = block?.state;
  const state: Record<string, unknown> = { ...(base ?? {}) };
  for (const [key, value] of Object.entries(mine)) if (changing.has(key)) state[key] = value;
  return {
    state,
    changes: block?.changes ?? {},
    rev: block?.rev ?? 0,
    loaded: shared.loaded,
    set,
    draw: shared.draw,
  };
}

export const useArtifactVersions = (orgId: string, id: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.artifactVersions(orgId, id ?? ""),
    queryFn: () => api.artifacts.versions(orgId, id ?? ""),
    enabled: Boolean(id),
  });
};

/** A file as the server answered, in the Drive's lists and in its reads (each version's, not its conversation's). */
function putArtifact(qc: QueryClient, orgId: string, saved: Artifact) {
  qc.setQueriesData<InfiniteData<ArtifactPage>>({ queryKey: [...keys.artifacts(orgId), "list"] }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            artifacts: p.artifacts.map((a) => (a.id === saved.id ? { ...a, ...saved } : a)),
          })),
        }
      : data,
  );
  qc.setQueriesData<ArtifactDetail>(
    { queryKey: [...keys.artifacts(orgId), "one", saved.id], predicate: (q) => q.queryKey.length === 6 },
    (detail) => (detail ? { ...detail, ...saved } : detail),
  );
}

export function useSaveArtifact(orgId: string, id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { content: ArtifactContent; note?: string | null; baseVersion: number }) =>
      api.artifacts.update(orgId, id, input),
    // The viewer explains a stale version (409) itself.
    meta: { silent: true },
    // The new version where the file is read, with the answer; the Drive reads again behind it.
    onSuccess: (saved) => qc.setQueryData(keys.artifact(orgId, id), saved),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.artifacts(orgId) }),
  });
}

/** Compartilhar with levels (ADR 0202): who sees and who edits a file. The dialog says a failure itself. */
export function useSetArtifactAccess(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; access: Parameters<typeof api.artifacts.setAccess>[2] }) =>
      api.artifacts.setAccess(orgId, input.id, input.access),
    meta: { silent: true },
    onSuccess: (saved) => putArtifact(qc, orgId, saved),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.artifacts(orgId) }),
  });
}

/** The link is a credential. Only keep it while the sharing control is open, never in the offline snapshot. */
export function useDriveLink(
  orgId: string,
  target: DriveLinkTarget,
  callbacks: { onSuccess: (event: "created" | "changed" | "revoked") => void; onError: (error: unknown) => void },
) {
  const api = useApi();
  const qc = useQueryClient();
  const [draftNeverExpires, setDraftNeverExpires] = useState(false);
  const queryKey = [...keys.artifacts(orgId), "public-link", target] as const;
  const inspection = useQuery({
    queryKey,
    queryFn: () => api.artifacts.inspectLink(orgId, target),
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchInterval: ({ state }) => {
      const link = state.data?.link;
      if (!link) return false;
      return link.expiresAt ? Math.max(1000, Math.min(60_000, Date.parse(link.expiresAt) - Date.now())) : 60_000;
    },
  });
  const change = useMutation({
    mutationFn: (
      action:
        | { kind: "publish"; minutes: DriveLinkMinutes; snapshot: string }
        | { kind: "change"; id: string; minutes: DriveLinkMinutes }
        | { kind: "revoke"; id: string },
    ) => {
      switch (action.kind) {
        case "publish":
          return api.artifacts.publishLink(orgId, { ...target, minutes: action.minutes, snapshot: action.snapshot });
        case "change":
          return api.artifacts.changeLink(orgId, action.id, action.minutes);
        case "revoke":
          return api.artifacts.revokeLink(orgId, action.id).then(() => null);
      }
    },
    gcTime: 0,
    meta: { silent: true },
    onSuccess: (_, action) => {
      setDraftNeverExpires(false);
      callbacks.onSuccess(action.kind === "publish" ? "created" : action.kind === "change" ? "changed" : "revoked");
    },
    onError: callbacks.onError,
    onSettled: () => qc.invalidateQueries({ queryKey }),
  });
  const link = inspection.data?.link;
  const neverExpires = link ? link.expiresAt === null : draftNeverExpires;
  // Before creation the switch only edits a draft. After publication it keeps the address and its saved version.
  const setNeverExpires = (value: boolean) => {
    if (!link) setDraftNeverExpires(value);
    else change.mutate({ kind: "change", id: link.id, minutes: value ? "never" : DRIVE_LINK_DEFAULT_MINUTES });
  };
  const publish = () => {
    if (inspection.data && !link)
      change.mutate({
        kind: "publish",
        minutes: neverExpires ? "never" : DRIVE_LINK_DEFAULT_MINUTES,
        snapshot: inspection.data.snapshot,
      });
  };
  return {
    inspection,
    publicUrl: link?.viewUrl ?? link?.url ?? "",
    pending: change.isPending ? change.variables.kind : null,
    neverExpires,
    setNeverExpires,
    publish,
    renew: () => setNeverExpires(false),
    revoke: () => {
      if (link) change.mutate({ kind: "revoke", id: link.id });
    },
  };
}

/** Uploads a file to the Drive, or a new version of `artifactId`. Errors are shown by the caller. */
export function useUploadFile(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      file: File;
      title?: string;
      channelId?: string | null;
      folderId?: string | null;
      artifactId?: string;
      note?: string;
      upload?: UploadOptions;
    }): Promise<ArtifactDetail> =>
      input.artifactId
        ? api.artifacts.uploadVersion(orgId, input.artifactId, input.file, { note: input.note }, input.upload)
        : api.artifacts.upload(
            orgId,
            input.file,
            { title: input.title, channelId: input.channelId, folderId: input.folderId },
            input.upload,
          ),
    meta: { silent: true },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.artifacts(orgId) }),
  });
}

/** The bytes of a file version as an object URL (previews); never refetched (versions don't change). */
export const useArtifactBlob = (orgId: string, id: string, version: number, enabled: boolean) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.artifactBlob(orgId, id, version),
    queryFn: () => api.artifacts.fileBlob(orgId, id, version),
    enabled,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 60_000,
    retry: false,
    meta: { quiet: true },
  });
};

// ── Issues ───────────────────────────────────────────────────────────────────

/**
 * The tasks I can see (`q` and `project` filter them: `project` is a project's id, or `none` for the ones with no
 * project; `idle`: only the ones nobody touched for a month). `poll: false` for a screen that only counts them (a tab's badge):
 * the 10 s look while an agent works is for the screens that show its steps, and the list's events keep counts current.
 */
export const useIssues = (
  orgId: string,
  q = "",
  project = "",
  { poll = true, idle = false }: { poll?: boolean; idle?: boolean } = {},
) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.issueList(orgId, q, project, idle),
    queryFn: () =>
      api.issues.list(orgId, {
        ...(q ? { q } : {}),
        ...(project ? { projectId: project } : {}),
        ...(idle ? { idle } : {}),
      }),
    placeholderData: (prev) => prev,
    // While an agent works on an issue its steps change without an event: look again every 10 s.
    refetchInterval: (query) =>
      poll && query.state.data?.some((i) => i.work && i.work.state !== "stalled") ? 10_000 : false,
  });
};

/** How many tasks I can see nobody touched for a month (`project` as `useIssues`'s): a count, so it asks quietly. */
export const useIdleTaskCount = (orgId: string, project = "") => {
  const api = useApi();
  return useQuery({
    queryKey: keys.idleTasks(orgId, project),
    queryFn: () => api.issues.idleCount(orgId, project || undefined),
    meta: { quiet: true },
  });
};

export const useIssue = (orgId: string, number: number, enabled = true) => {
  const api = useApi();
  return useQuery({
    enabled,
    queryKey: keys.issue(orgId, number),
    queryFn: () => api.issues.get(orgId, number),
    refetchInterval: (query) =>
      query.state.data?.work && query.state.data.work.state !== "stalled"
        ? 10_000
        : query.state.data?.downstream?.length
          ? 30_000
          : false,
  });
};

/**
 * Where a task's conversation lives (ADR 0145): the one the task already carries, or, once `open`, the one the
 * server makes on first use. Null until then.
 */
export function useTaskConversation(orgId: string, issue: Pick<Issue, "id" | "conversation">, open: boolean) {
  const api = useApi();
  const made = useQuery({
    queryKey: [...keys.issueActivity(orgId, issue.id), "conversation"],
    queryFn: () => api.issues.conversation(orgId, issue.id),
    enabled: open && !issue.conversation,
    staleTime: Number.POSITIVE_INFINITY,
  });
  return issue.conversation ?? made.data ?? null;
}

export const useIssueActivity = (orgId: string, id: string | undefined) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.issueActivity(orgId, id ?? ""),
    queryFn: () => api.issues.activity(orgId, id ?? ""),
    enabled: Boolean(id),
  });
};

/**
 * A live event while a task is open: a comment or an event on it (`issue.comment`) goes into its activity once, and
 * an event also refreshes the task itself (status, assignee, a linked PR). `false`: not about this task.
 */
export function applyIssueActivityEvent(
  qc: ReturnType<typeof useQueryClient>,
  orgId: string,
  issueId: string,
  event: { type: string },
): boolean {
  if (event.type !== "issue.comment" || !("issueId" in event) || !("activity" in event)) return false;
  const { issueId: id, activity } = event as IssueActivityEvent;
  if (id !== issueId) return false;
  qc.setQueryData<IssueActivity[]>(keys.issueActivity(orgId, issueId), (list) =>
    !list || list.some((a) => a.id === activity.id) ? list : [...list, activity],
  );
  if (activity.kind === "event") void qc.invalidateQueries({ queryKey: [...keys.issues(orgId), "one"] });
  return true;
}

/**
 * A task's activity live while it is open: comments and events come on the task's channel, or as org broadcasts
 * for a task with none. What was missed while the connection was down comes back on reconnect.
 */
export function useIssueLive(
  orgId: string,
  connection: RealtimeConnection | null,
  issue: { id: string; channelId: string | null } | undefined,
) {
  const qc = useQueryClient();
  const issueId = issue?.id;
  const channelId = issue?.channelId ?? null;
  useEffect(() => {
    if (!connection || !issueId) return;
    const take = (event: { type: string }) => {
      applyIssueEvent(qc, orgId, event);
      applyIssueActivityEvent(qc, orgId, issueId, event);
    };
    const offOrg = connection.onUserEvent(take);
    const offChannel = channelId ? connection.subscribe(channelId, take) : undefined;
    const offReconnect = connection.onReconnect(() => {
      void qc.invalidateQueries({ queryKey: keys.issueActivity(orgId, issueId) });
    });
    return () => {
      offOrg();
      offChannel?.();
      offReconnect();
    };
  }, [connection, orgId, qc, issueId, channelId]);
}

type IssueChange =
  | { type: "create"; input: IssueInput }
  | { type: "update"; id: string; patch: IssuePatch }
  | { type: "delete"; id: string }
  | { type: "criterion"; id: string; criterionId: string; done: boolean }
  | { type: "comment"; id: string; text: string; attachmentIds?: string[] }
  | { type: "ask"; id: string; agentId: string }
  | { type: "audience"; id: string; audience: AudienceChoice };

/** A task changed by `patch` in every list and in its own read, before the answer. */
function issueEdits(orgId: string, id: string, patch: (issue: Issue) => Issue | null): CacheEdit[] {
  return [
    editWhere<Issue[]>(
      keys.issues(orgId),
      (q) => q.queryKey[3] === "list",
      (list) =>
        list.some((i) => i.id === id)
          ? list.flatMap((i) => {
              if (i.id !== id) return [i];
              const next = patch(i);
              return next ? [next] : [];
            })
          : list,
    ),
    editWhere<Issue>(
      keys.issues(orgId),
      (q) => q.queryKey[3] === "one",
      (issue) => (issue.id === id ? (patch(issue) ?? issue) : issue),
    ),
  ];
}

/**
 * A task as a patch leaves it, from what the cache knows: a column gives its stage, a stage alone its first column, a
 * project its name and colour. New criteria wait for the answer (their ids are the server's).
 */
function issuePatched(qc: QueryClient, orgId: string, patch: IssuePatch) {
  const { criteria: _criteria, columnId, projectId, removeFiles, afterIssueId, ...same } = patch;
  const columns = qc.getQueryData<IssueColumn[]>(keys.issueColumns(orgId)) ?? [];
  const projects = qc.getQueryData<IssueProjects>(keys.issueProjects(orgId))?.projects ?? [];
  return (issue: Issue): Issue => {
    const next: Issue = { ...issue, ...same };
    const column = columnId !== undefined ? columns.find((c) => c.id === columnId) : undefined;
    if (columnId !== undefined) next.columnId = columnId;
    if (column) next.status = column.stage;
    else if (same.status !== undefined && same.status !== issue.status && columnId === undefined) {
      const first = columns.filter((c) => c.stage === same.status).sort((a, b) => a.position - b.position)[0];
      if (first) next.columnId = first.id;
    }
    if (projectId === null) next.project = null;
    else if (projectId !== undefined) next.project = projects.find((p) => p.id === projectId) ?? issue.project;
    if (removeFiles?.length) next.artifacts = issue.artifacts.filter((f) => !removeFiles.includes(f.id));
    // Taking the order off shows at once; a new one waits for the server, which names the task it waits on.
    if (afterIssueId === null) next.after = null;
    return next;
  };
}

export function useIssueAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: IssueChange): Promise<unknown> => {
      switch (action.type) {
        case "create":
          return api.issues.create(orgId, action.input);
        case "update":
          return api.issues.update(orgId, action.id, action.patch);
        case "delete":
          return api.issues.delete(orgId, action.id);
        case "criterion":
          return api.issues.setCriterion(orgId, action.id, action.criterionId, action.done);
        case "comment":
          return api.issues.comment(orgId, action.id, action.text, action.attachmentIds);
        case "ask":
          return api.issues.askAgent(orgId, action.id, action.agentId);
        case "audience":
          return api.issues.setAudience(orgId, action.id, action.audience);
      }
    },
    // A status, an assignee, a date, a check or a deletion shows at once on the board and in the task.
    ...optimistic(qc, (action: IssueChange) => {
      if (action.type === "update") return issueEdits(orgId, action.id, issuePatched(qc, orgId, action.patch));
      if (action.type === "delete") return issueEdits(orgId, action.id, () => null);
      if (action.type !== "criterion") return [];
      const { criterionId, done } = action;
      const by = meUser(qc);
      const doneBy = done && by ? { type: "person" as const, id: by.id } : null;
      return issueEdits(orgId, action.id, (issue) => ({
        ...issue,
        criteria: issue.criteria.map((c) => (c.id === criterionId ? { ...c, done, doneBy } : c)),
      }));
    }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.issues(orgId) });
      void qc.invalidateQueries({ queryKey: keys.calendar(orgId) });
    },
  });
}

/**
 * An agent picked for a task starts on it ("Pedir"). When it can't, the agent stays the task's, as the person picked
 * it (first among `assignees`, the ones the task has), and the call rejects with why: the caller says it with the
 * task's own words and offers to ask again, so it's silent here (no second toast).
 */
export function useStartAgentOnTask(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: async ({
      issueId,
      agentId,
      assignees = [],
    }: {
      issueId: string;
      agentId: string;
      assignees?: Actor[];
    }) => {
      try {
        return await api.issues.askAgent(orgId, issueId, agentId);
      } catch (error) {
        const others = assignees.filter((a) => !(a.type === "agent" && a.id === agentId));
        await api.issues
          .update(orgId, issueId, { assignees: [{ type: "agent", id: agentId }, ...others] })
          .catch(() => {});
        throw error;
      }
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.issues(orgId) });
      void qc.invalidateQueries({ queryKey: keys.calendar(orgId) });
    },
  });
}

/** The board's columns; they live under the issues key, so any issue change refreshes them too. */
export const useIssueColumns = (orgId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.issueColumns(orgId), queryFn: () => api.issues.columns(orgId) });
};

type IssueColumnChange =
  | { type: "add"; name: string; stage: IssueStatus; afterId?: string | null }
  | { type: "update"; columnId: string; name?: string; index?: number }
  | { type: "delete"; columnId: string; moveTo: string };

export function useIssueColumnAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: IssueColumnChange): Promise<IssueColumn[]> => {
      switch (action.type) {
        case "add":
          return api.issues.addColumn(orgId, { name: action.name, stage: action.stage, afterId: action.afterId });
        case "update":
          return api.issues.updateColumn(orgId, action.columnId, { name: action.name, index: action.index });
        case "delete":
          return api.issues.deleteColumn(orgId, action.columnId, action.moveTo);
      }
    },
    // A rename or a deletion shows at once (a deleted column's tasks go to `moveTo`); a new one waits for its id.
    ...optimistic(qc, (action: IssueColumnChange) => {
      if (action.type === "update" && action.name !== undefined && action.index === undefined) {
        const renamed = patchIn<IssueColumn>(action.columnId, { name: action.name });
        return [edit<IssueColumn[]>(keys.issueColumns(orgId), renamed)];
      }
      if (action.type !== "delete") return [];
      const { columnId, moveTo } = action;
      return [
        edit<IssueColumn[]>(keys.issueColumns(orgId), without<IssueColumn>(columnId)),
        editWhere<Issue[]>(
          keys.issues(orgId),
          (q) => q.queryKey[3] === "list",
          (list) => list.map((i) => (i.columnId === columnId ? { ...i, columnId: moveTo } : i)),
        ),
      ];
    }),
    onSuccess: (columns) => qc.setQueryData(keys.issueColumns(orgId), columns),
    // Deleting a column moves its tasks.
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.issues(orgId) }),
  });
}

/** The tasks' projects; they live under the issues key, so their counts follow every task change. */
export const useIssueProjects = (orgId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.issueProjects(orgId), queryFn: () => api.issues.projects(orgId) });
};

type IssueProjectChange =
  | { type: "create"; name: string; color: string }
  | { type: "update"; projectId: string; name?: string; color?: string; archived?: boolean }
  | { type: "delete"; projectId: string };

export function useIssueProjectAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: IssueProjectChange): Promise<IssueProjectRef | undefined> => {
      switch (action.type) {
        case "create":
          return api.issues.createProject(orgId, { name: action.name, color: action.color });
        case "update": {
          const { type: _type, projectId, ...patch } = action;
          return api.issues.updateProject(orgId, projectId, patch);
        }
        case "delete":
          return api.issues.deleteProject(orgId, action.projectId).then(() => undefined);
      }
    },
    // A rename, a colour, archiving or deleting shows at once in the menu and on the tasks that carry it.
    ...optimistic(qc, (action: IssueProjectChange) => {
      if (action.type === "create") return [];
      const { projectId } = action;
      const patch =
        action.type === "update"
          ? {
              ...(action.name !== undefined ? { name: action.name } : {}),
              ...(action.color !== undefined ? { color: action.color } : {}),
              ...(action.archived !== undefined ? { archived: action.archived } : {}),
            }
          : null;
      return [
        edit<IssueProjects>(keys.issueProjects(orgId), (all) => ({
          ...all,
          projects: patch
            ? all.projects.map((p) => (p.id === projectId ? { ...p, ...patch } : p))
            : all.projects.filter((p) => p.id !== projectId),
        })),
        editWhere<Issue[]>(
          keys.issues(orgId),
          (q) => q.queryKey[3] === "list",
          (list) =>
            list.map((i) => {
              if (i.project?.id !== projectId) return i;
              return { ...i, project: patch && i.project ? { ...i.project, ...patch } : null };
            }),
        ),
      ];
    }),
    // The tasks carry their project's name and colour: they read again too.
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.issues(orgId) }),
  });
}

// ── Routines ─────────────────────────────────────────────────────────────────

export const routinesQuery = (api: ApiClient, orgId: string) =>
  queryOptions({ queryKey: keys.routines(orgId), queryFn: () => api.routines.list(orgId) });

export const useRoutines = (orgId: string) => {
  const api = useApi();
  return useQuery({ ...routinesQuery(api, orgId), refetchInterval: (q) => usagePauseRefetchMs(q.state.data) });
};

/**
 * The zone the routine `id` runs in, so a time of one of its runs shown elsewhere (an action approved ahead) reads as
 * on its page. "" (the device's clock) with no id, or when this person's list of routines doesn't have it.
 */
export const useRoutineZone = (orgId: string, id: string | null | undefined) => {
  const api = useApi();
  const { data } = useQuery({ ...routinesQuery(api, orgId), enabled: Boolean(id) });
  return id ? zoneOf(data?.find((r) => r.id === id)) : "";
};

export const useRoutineRuns = (orgId: string, id: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.routineRuns(orgId, id ?? ""),
    queryFn: () => api.routines.runs(orgId, id ?? ""),
    enabled: Boolean(id),
  });
};

/**
 * A run an agent started from a conversation (`meta.routineRuns`), for its card under that reply, with its routine (its
 * name, whether I may stop it). Live as the routines' list is (`routine.runs` reloads it): that list carries each
 * routine's last runs, and only an older run reads the routine's whole history. Null while either is out of this
 * person's reach (a routine they don't see).
 */
export const useRoutineRun = (orgId: string, ref: RoutineRunRef) => {
  const routines = useRoutines(orgId);
  const routine = routines.data?.find((r) => r.id === ref.routineId) ?? null;
  const recent = routine?.recentRuns.find((r) => r.id === ref.runId) ?? null;
  const history = useRoutineRuns(orgId, routine && !recent ? ref.routineId : null);
  const run = recent ?? history.data?.find((r) => r.id === ref.runId) ?? null;
  return { routine, run };
};

/** The calls one webhook routine run carried, as kept: read when its line on the Runs tab is opened. */
export const useRoutineRunCalls = (orgId: string, id: string, runId: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.routineRunCalls(orgId, id, runId ?? ""),
    queryFn: () => api.routines.runCalls(orgId, id, runId ?? ""),
    enabled: Boolean(runId),
    // What a run carried never changes.
    staleTime: Number.POSITIVE_INFINITY,
  });
};

/** A webhook routine's address and latest calls (ADR 0106), for who manages it. */
export const useRoutineHook = (orgId: string, id: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.routineHook(orgId, id ?? ""),
    queryFn: () => api.routines.hook(orgId, id ?? ""),
    enabled: Boolean(id),
  });
};

/**
 * A new address, a new signing secret (its `secret` shown once) or none, and Testar ("Ligar e testar" on a routine
 * turned off, since a test needs it on).
 */
export function useRoutineHookAction(orgId: string, id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      action: "address" | "secret" | "unsign" | "test" | "onAndTest" | { paste: string },
    ): Promise<{ hook: RoutineHook; secret?: string; runId?: string | null }> => {
      // The service's own secret: the person has it, so nothing is shown back.
      if (typeof action === "object") return { hook: (await api.routines.newHookSecret(orgId, id, action.paste)).hook };
      if (action === "address") return { hook: await api.routines.newHookAddress(orgId, id) };
      if (action === "secret") return api.routines.newHookSecret(orgId, id);
      if (action === "unsign") return { hook: await api.routines.removeHookSecret(orgId, id) };
      if (action === "onAndTest") await api.routines.setActive(orgId, id, true);
      return api.routines.testHook(orgId, id);
    },
    onSuccess: ({ hook }) => qc.setQueryData(keys.routineHook(orgId, id), hook),
    // The list carries the address too, and a test starts a run (both under the routines' key).
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.routines(orgId) }),
  });
}

/**
 * Whether GitHub's or Sentry's webhook works here (`null`: not asked). `waiting`: asked again every few seconds, while
 * Testar waits for its first call.
 */
export const useWebhookSetup = (orgId: string, provider: WebhookProvider | null, waiting = false) => {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.webhookSetup(orgId, provider ?? ""),
    queryFn: async () => {
      const before = qc.getQueryData<WebhookSetup>(keys.webhookSetup(orgId, provider ?? ""));
      const setup = await api.routines.webhookSetup(orgId, provider ?? "github");
      // Its first good call moves the routines waiting on it out of "needs webhook" on the same screen.
      if (before && !before.receivedAt && setup.receivedAt) {
        void qc.invalidateQueries({ queryKey: keys.routines(orgId), exact: true });
      }
      return setup;
    },
    enabled: provider !== null,
    refetchInterval: waiting ? 3000 : false,
    // The person is likely on GitHub's or Sentry's tab saving the webhook while Testar waits.
    refetchIntervalInBackground: waiting,
  });
};

/** Makes the webhook, pastes the service's secret or adds it to a GitHub repository; the routines' states follow. */
export function useWebhookSetupAction(orgId: string, provider: WebhookProvider) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      action: { type: "ensure" } | { type: "secret"; secret: string } | { type: "repo"; repo: string },
    ): Promise<WebhookSetup> =>
      action.type === "ensure"
        ? api.routines.ensureWebhook(orgId, provider)
        : action.type === "secret"
          ? api.routines.setWebhookSecret(orgId, provider, action.secret)
          : api.routines.addWebhookToRepo(orgId, action.repo),
    onSuccess: (setup) => {
      qc.setQueryData(keys.webhookSetup(orgId, provider), setup);
      if (setup.receivedAt) void qc.invalidateQueries({ queryKey: keys.routines(orgId), exact: true });
    },
  });
}

/** A routine's script with its code (ADR 0317), read when its page shows it; null without one. */
export const useRoutineScript = (orgId: string, id: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.routineScript(orgId, id),
    queryFn: () => api.routines.script(orgId, id),
    enabled,
  });
};

/** What a routine may think with (ADR 0331), for who may change it. */
export const useRoutineModel = (orgId: string, id: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.routineModel(orgId, id),
    queryFn: () => api.routines.model(orgId, id),
    enabled,
  });
};

/** `POST …/routines/parse-rule`: a phrase → rule (fills the picker). */
export const useRuleParse = (orgId: string, phrase: string, enabled: boolean, timezone?: string) => {
  const api = useApi();
  return useQuery({
    queryKey: ["org", orgId, "routines", "parse-rule", phrase, timezone ?? ""] as const,
    queryFn: () => api.routines.parseRule(orgId, phrase, timezone),
    enabled,
    staleTime: Number.POSITIVE_INFINITY,
    // Each keystroke's phrase keeps the last rule shown until its own comes.
    placeholderData: (prev) => prev,
  });
};

/** `POST …/routines/describe-rule`: the picker's sentence and next runs. */
export const useRuleDescribe = (orgId: string, rule: ApiRule | null) => {
  const api = useApi();
  const key = rule ? JSON.stringify(rule) : "";
  return useQuery({
    queryKey: ["org", orgId, "routines", "describe-rule", key] as const,
    queryFn: () => api.routines.describeRule(orgId, rule as ApiRule),
    enabled: Boolean(rule),
    placeholderData: (prev) => prev,
    staleTime: Number.POSITIVE_INFINITY,
  });
};

type RoutineChange =
  | { type: "create"; input: RoutineInput }
  | { type: "active"; id: string; active: boolean }
  | { type: "run"; id: string }
  | { type: "stop"; id: string }
  /** Continuar agora on a run paused near its plan's or budget's limit. */
  | { type: "continueUsage"; id: string }
  | { type: "update"; id: string; patch: RoutinePatch }
  | { type: "delete"; id: string }
  | { type: "duplicate"; id: string; name?: string }
  /** "Assumir rotina": I become its creator, and it runs again. */
  | { type: "takeOver"; id: string }
  /** "Voltar ao agente" (ADR 0317): its script retires, and its agent does every run again. */
  | { type: "undoScript"; id: string }
  /** "Adicionar agente ao canal": the agent joins the channel it delivers to, and it runs again. */
  | { type: "addAgent"; id: string; agentId: string; channelId: string };

/** A routine's state once switched on or off: only resting ones change (a run in course keeps its own). */
const onOff = (state: Routine["state"], active: boolean): Routine["state"] =>
  active && state === "paused" ? "active" : !active && state === "active" ? "paused" : state;

export function useRoutineAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (action: RoutineChange): Promise<unknown> => {
      if (action.type === "create") return api.routines.create(orgId, action.input);
      if (action.type === "update") return api.routines.update(orgId, action.id, action.patch);
      if (action.type === "delete") return api.routines.remove(orgId, action.id);
      if (action.type === "duplicate") return api.routines.duplicate(orgId, action.id, action.name);
      if (action.type === "active") return api.routines.setActive(orgId, action.id, action.active);
      if (action.type === "stop") return api.routines.stop(orgId, action.id);
      if (action.type === "continueUsage") return api.routines.continueUsage(orgId, action.id);
      if (action.type === "undoScript") return api.routines.undoScript(orgId, action.id);
      if (action.type === "takeOver") {
        await api.routines.takeOver(orgId, action.id);
        return api.routines.setActive(orgId, action.id, true);
      }
      if (action.type === "addAgent") {
        await api.chat.addMember(orgId, action.channelId, { agentId: action.agentId });
        return api.routines.setActive(orgId, action.id, true);
      }
      return api.routines.runNow(orgId, action.id);
    },
    // Its switch, its name and words, or its leaving show at once; the answer then replaces it whole.
    ...optimistic(qc, (action: RoutineChange) => {
      const key = keys.routines(orgId);
      if (action.type === "delete") return [edit<Routine[]>(key, without<Routine>(action.id))];
      if (action.type === "active") {
        const { active } = action;
        const switched = patchIn<Routine>(action.id, (r) => ({ ...r, active, state: onOff(r.state, active) }));
        return [edit<Routine[]>(key, switched)];
      }
      if (action.type !== "update") return [];
      const { name, prompt, active, ownActions, scriptsAllowed } = action.patch;
      const patch = {
        ...(name !== undefined ? { name } : {}),
        ...(prompt !== undefined ? { prompt } : {}),
        ...(active !== undefined ? { active } : {}),
        ...(ownActions !== undefined ? { ownActions } : {}),
        // "Pode virar hábito" (ADR 0317): off hides its habit at once, as the server retires it.
        ...(scriptsAllowed !== undefined ? { scriptsAllowed } : {}),
      };
      return [edit<Routine[]>(key, patchIn<Routine>(action.id, patch))];
    }),
    // A routine just made or changed is in the list at once, before it comes back: its page reads it from there.
    onSuccess: (saved, action) => {
      if (!["create", "update", "duplicate", "active", "takeOver", "addAgent", "undoScript"].includes(action.type))
        return;
      const routine = saved as Routine;
      qc.setQueryData<Routine[]>(keys.routines(orgId), (list) =>
        list?.some((r) => r.id === routine.id)
          ? list.map((r) => (r.id === routine.id ? routine : r))
          : list && [...list, routine],
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.routines(orgId) });
      void qc.invalidateQueries({ queryKey: keys.calendar(orgId) });
    },
  });
}

/** Many routines paused, resumed or deleted, one after the other (`changeEach`). */
export function useRoutinesBulk(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, to }: { ids: readonly string[]; to: "paused" | "resumed" | "deleted" }) =>
      changeEach(ids, (id) =>
        to === "deleted" ? api.routines.remove(orgId, id) : api.routines.setActive(orgId, id, to === "resumed"),
      ),
    onSettled: () =>
      Promise.all([keys.routines(orgId), keys.calendar(orgId)].map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}

// ── Calendar ─────────────────────────────────────────────────────────────────

export const useCalendar = (orgId: string, from: string, to: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.calendarRange(orgId, from, to),
    enabled,
    queryFn: () => api.calendar.range(orgId, from, to),
    placeholderData: (prev) => prev,
  });
};

/**
 * The viewer's own Google Calendar, read after the calendar so it never waits; any failure shows as none. Asked again
 * whenever the calendar opens, as an account disconnected or signed in to since shows only there: the server keeps the
 * events themselves, so asking is no call to Google.
 */
export const useExternalCalendar = (orgId: string, from: string, to: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.externalCalendar(orgId, from, to),
    queryFn: () => api.calendar.external(orgId, from, to),
    placeholderData: (prev) => prev,
    staleTime: 0,
    retry: false,
  });
};

type CalendarChange =
  | { type: "create"; input: CalendarEventInput }
  | { type: "confirm" | "dismiss"; id: string }
  | {
      type: "update";
      id: string;
      patch: CalendarEventPatch;
      series?: { scope: SeriesScope; occurrenceStart: string };
    }
  | { type: "remove"; id: string; series?: { scope: SeriesScope; occurrenceStart: string } }
  | { type: "respond"; id: string; status: "accepted" | "declined" };

type RangeEdit = (range: CalendarRange) => CalendarRange;

/** What a calendar change does to a loaded range before the answer; null where only the answer knows. */
function calendarEdit(action: CalendarChange, meId: string | undefined): RangeEdit | null {
  if (action.type === "confirm" || action.type === "dismiss") {
    const { id } = action;
    return (range) => ({ ...range, proposals: range.proposals.filter((p) => p.id !== id) });
  }
  if (action.type === "remove" && !action.series) {
    const { id } = action;
    return (range) => ({ ...range, events: range.events.filter((e) => e.id !== id) });
  }
  if (action.type !== "respond") return null;
  const { id, status } = action;
  const answered = (e: CalendarEvent): CalendarEvent => ({
    ...e,
    rsvp: e.rsvp.map((r) => (r.type === "person" && r.id === meId ? { ...r, status } : r)),
  });
  return (range) => ({ ...range, events: range.events.map((e) => (e.id === id ? answered(e) : e)) });
}

export function useCalendarAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: CalendarChange): Promise<unknown> => {
      if (action.type === "create") return api.calendar.create(orgId, action.input);
      if (action.type === "respond") return api.calendar.respond(orgId, action.id, action.status);
      if (action.type === "update") return api.calendar.update(orgId, action.id, action.patch, action.series);
      if (action.type === "remove") return api.calendar.remove(orgId, action.id, action.series);
      if (action.type === "confirm") return api.calendar.confirmProposal(orgId, action.id);
      return api.calendar.dismissProposal(orgId, action.id);
    },
    // Answering, dismissing or confirming a proposal and removing a single event show at once; a series waits.
    ...optimistic(qc, (action: CalendarChange) => {
      const change = calendarEdit(action, meUser(qc)?.id);
      if (!change) return [];
      // Only a range's read (its events) under the calendar's key.
      const loaded = (range: CalendarRange) => (Array.isArray(range?.events) ? change(range) : range);
      return [editAll<CalendarRange>(keys.calendar(orgId), loaded)];
    }),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.calendar(orgId) }),
  });
}

const decidedProposal = (proposal: CalendarProposal, decision: "confirm" | "dismiss"): CalendarProposal => ({
  ...proposal,
  status: decision === "confirm" ? "confirmed" : "dismissed",
});

/**
 * An event proposal's card in its conversation: Confirmar creates the event, Dispensar drops it, and the card says so
 * at once (others see it through `calendar.proposal.updated`).
 */
export function useCalendarProposal(orgId: string, where: { channelId: string; messageId: string }) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ proposal, decision }: { proposal: CalendarProposal; decision: "confirm" | "dismiss" }) => {
      if (decision === "confirm") await api.calendar.confirmProposal(orgId, proposal.id);
      else await api.calendar.dismissProposal(orgId, proposal.id);
      return decidedProposal(proposal, decision);
    },
    // The card says it at once; a refusal brings its buttons back.
    ...optimistic(qc, ({ proposal, decision }: { proposal: CalendarProposal; decision: "confirm" | "dismiss" }) => [
      messageEdit(orgId, where.channelId, where.messageId, (m) => ({
        ...m,
        meta: { ...m.meta, calendarProposal: decidedProposal(proposal, decision) },
      })),
    ]),
    onSuccess: (proposal) => {
      cacheMessageMeta(qc, orgId, where.channelId, where.messageId, () => ({ calendarProposal: proposal }));
      void qc.invalidateQueries({ queryKey: keys.calendar(orgId) });
    },
  });
}

/**
 * A report about the app an agent offered under its reply (`meta.feedbackOffer`): Send queues it in my name, Not now
 * puts it away, and the row says so at once (my other devices see it through `feedback_offer.updated`).
 */
export function useFeedbackOffer(
  orgId: string,
  where: { channelId: string; threadId?: string | null; messageId: string },
) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (decision: "send" | "dismiss") => api.system.decideFeedbackOffer(orgId, where.messageId, decision),
    onSuccess: (offer) => {
      cacheMessageMeta(qc, orgId, where.channelId, where.messageId, () => ({ feedbackOffer: offer }));
      if (where.threadId) void qc.invalidateQueries({ queryKey: keys.thread(orgId, where.channelId, where.threadId) });
    },
  });
}

// ── Agent access (tool tree) ─────────────────────────────────────────────────

/** The agent's tool tree. `retry: false`: a 404 means the backend doesn't have it yet. */
/** `others`: someone else's personal connection the agent holds comes too, with no scopes (it can only go off). */
export const useAgentAccess = (orgId: string, agentId: string, enabled = true, { others = false } = {}) => {
  const api = useApi();
  return useQuery({
    queryKey: others ? [...keys.agentAccess(orgId, agentId), "others"] : keys.agentAccess(orgId, agentId),
    queryFn: () => api.access.get(orgId, agentId, { others }),
    enabled,
    retry: false,
  });
};

/**
 * Levels saved at once, outside a page's save bar (the web's built-in tools, Settings › Agents and access, the phone
 * profile's rows): `set` saves the changes and resolves to what its "Undo" needs, which `undo` puts
 * back (the toast's "Undo"), tools picked one by one included. Both show the saved tree at once and read again who
 * uses each connection. One agent's saves go one after another, each over the grants the last one left, so a level
 * picked while another saves is never lost: `asked` holds every level still on its way.
 */
export function useQuickLevels(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const mutationKey = ["agent-levels", orgId, agentId];
  const scope = { id: mutationKey.join(":") };
  const shown = (saved: AgentAccess) => {
    qc.setQueryData(keys.agentAccess(orgId, agentId), saved);
    void qc.invalidateQueries({ queryKey: keys.scopes(orgId, agentId) });
    refreshConnectionUsers(qc, orgId);
  };
  const set = useMutation({
    mutationKey,
    scope,
    mutationFn: (changes: Record<string, Level>) => saveLevelsUndoable(api, orgId, agentId, changes),
    onSuccess: ({ saved }) => shown(saved),
  });
  const undo = useMutation({
    scope,
    mutationFn: (before: AccessBefore) => undoLevels(api, orgId, agentId, before),
    onSuccess: shown,
  });
  const asked = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: (m) => m.state.variables as Record<string, Level>,
  });
  return {
    set,
    undo,
    asked: Object.assign({}, ...asked) as Record<string, Level>,
    busy: set.isPending || undo.isPending,
  };
}

// ── Skills ───────────────────────────────────────────────────────────────────

/** The org library. `retry: false`: a 404 means the server doesn't have skills. */
export const useSkills = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.skills(orgId), queryFn: () => api.skills.list(orgId), enabled, retry: false });
};

/** "Agentes melhoram as skills sozinhos" for the workspace; on when the server doesn't say (older servers). */
export const useSkillSettings = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.skillSettings(orgId),
    queryFn: () => api.skills.settings?.(orgId) ?? Promise.resolve({ agentsImprove: true }),
    enabled,
    retry: false,
  });
};

export const useSkill = (orgId: string, id: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.skill(orgId, id ?? ""),
    queryFn: () => api.skills.get(orgId, id ?? ""),
    enabled: Boolean(id),
  });
};

export const useAgentSkills = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.agentSkills(orgId, agentId),
    queryFn: () => api.skills.forAgent(orgId, agentId),
    enabled,
    retry: false,
  });
};

/** Skills the agent made from its own how-tos ("Aprendizados"); empty on a server without them. */
export const useLearnedSkills = (orgId: string, agentId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.learnedSkills(orgId, agentId),
    queryFn: () => api.skills.learned?.(orgId, agentId) ?? Promise.resolve([]),
    retry: false,
  });
};

/** The library's skills that would help an agent, from its last week (none on older servers). */
export const useSkillSuggestions = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.skillSuggestions(orgId, agentId),
    queryFn: () => api.skills.suggestions?.(orgId, agentId) ?? Promise.resolve([]),
    enabled,
    retry: false,
    staleTime: 10 * 60_000,
  });
};

/** "Learns on its own" for an agent (on where the server doesn't say). */
export const useAgentLearnsSkills = (orgId: string, agentId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.agentLearnsSkills(orgId, agentId),
    queryFn: () => api.skills.learns?.(orgId, agentId) ?? Promise.resolve(true),
    retry: false,
  });
};

export function useSetAgentLearnsSkills(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => api.skills.setLearns?.(orgId, agentId, on) ?? Promise.resolve(),
    ...optimistic(qc, (on: boolean) => [edit<boolean>(keys.agentLearnsSkills(orgId, agentId), () => on)]),
  });
}

/** "Teach something new": the skill written from the person's words, or the draft with a change. */
export function useDraftSkill(orgId: string) {
  const api = useApi();
  return useMutation({
    meta: { silent: true },
    mutationFn: (input: SkillDraftInput) => {
      if (!api.skills.draft) throw new Error("not supported");
      return api.skills.draft(orgId, input);
    },
  });
}

/** Saves a written skill, on for the agents chosen. */
export function useSaveDraftedSkill(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<NonNullable<ApiClient["skills"]["saveDraft"]>>[1]) => {
      if (!api.skills.saveDraft) throw new Error("not supported");
      return api.skills.saveDraft(orgId, input);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.skills(orgId) }),
  });
}

/** "Pedir ao Lodi": the change written as the person asks, nothing saved until they apply it (`useSaveSkillText`). */
export function useProposeSkillChange(orgId: string, id: string) {
  const api = useApi();
  return useMutation({
    meta: { silent: true },
    mutationFn: (words: string) => {
      if (!api.skills.propose) throw new Error("not supported");
      return api.skills.propose(orgId, id, words);
    },
  });
}

/** A skill's new text (typed, or Lodi's proposal applied) as a new version with undo. */
export function useSaveSkillText(orgId: string, id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (input: { description: string; body: string; version: number; words?: string }) => {
      if (!api.skills.saveText) throw new Error("not supported");
      return api.skills.saveText(orgId, id, input);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.skills(orgId) }),
  });
}

/** Which agents use each skill (the API lists skills per agent): skillId → agents. */
export function useSkillUsage(orgId: string, enabled: boolean) {
  const api = useApi();
  const agents = useAgents(orgId);
  const list = enabled ? (agents.data ?? []) : [];
  const per = useQueries({
    queries: list.map((a) => ({
      queryKey: keys.agentSkills(orgId, a.id),
      queryFn: () => api.skills.forAgent(orgId, a.id),
      retry: false,
    })),
  });
  const usage = new Map<string, { id: string; name: string }[]>();
  per.forEach((q, i) => {
    const agent = list[i];
    if (!agent) return;
    for (const s of q.data ?? []) {
      if (!s.enabled) continue;
      usage.set(s.id, [...(usage.get(s.id) ?? []), { id: agent.id, name: agent.name }]);
    }
  });
  return usage;
}

type SkillChange =
  | {
      type: "import";
      input: (
        | { url: string; list?: boolean; forAgentId?: string }
        | { zipBase64: string }
        | { fileId: string; list?: boolean; forAgentId?: string }
      ) & {
        personal?: boolean;
      };
      upload?: UploadOptions;
    }
  | { type: "importPicked"; url: string; paths: string[]; forAgentId?: string; personal?: boolean }
  | { type: "importPickedFile"; fileId: string; paths: string[]; forAgentId?: string; personal?: boolean }
  | { type: "importPickedZip"; zipBase64: string; paths: string[]; personal?: boolean; upload?: UploadOptions }
  | { type: "create"; input: SkillInput }
  | { type: "update"; id: string; patch: SkillPatch }
  | { type: "reimport"; id: string }
  | { type: "remove"; id: string }
  | { type: "revert"; id: string }
  | { type: "restore"; id: string }
  | { type: "updateFromSource" | "approveUpdate" | "dismissUpdate" | "reopenUpdate" | "undoUpdate"; id: string }
  | { type: "settings"; settings: SkillSettings }
  | { type: "assign"; agentId: string; skills: { skillId: string; enabled: boolean }[] };

/** `silent`: the screen says every refusal itself (Instalar skill), so the app's own error toast stays out. */
export function useSkillAction(orgId: string, { silent = false } = {}) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    ...(silent ? { meta: { silent: true } } : {}),
    mutationFn: (action: SkillChange): Promise<unknown> => {
      switch (action.type) {
        case "import":
          return api.skills.import(orgId, action.input, action.upload);
        case "importPicked":
          return api.skills.importPicked(orgId, action.url, action.paths, action.forAgentId, action.personal);
        case "importPickedFile":
          return api.skills.importPickedFile(orgId, action.fileId, action.paths, action.forAgentId, action.personal);
        case "importPickedZip":
          return api.skills.importPickedZip(orgId, action.zipBase64, action.paths, action.personal, action.upload);
        case "create":
          return api.skills.create(orgId, action.input);
        case "update":
          return api.skills.update(orgId, action.id, action.patch);
        case "reimport":
          return api.skills.reimport(orgId, action.id);
        case "remove":
          return api.skills.remove(orgId, action.id);
        case "assign":
          return api.skills.setForAgent(orgId, action.agentId, action.skills);
        case "revert":
          return api.skills.revert?.(orgId, action.id) ?? Promise.resolve();
        case "restore":
          return api.skills.restore?.(orgId, action.id) ?? Promise.resolve();
        case "updateFromSource":
        case "approveUpdate":
        case "dismissUpdate":
        case "reopenUpdate":
        case "undoUpdate":
          return api.skills[action.type]?.(orgId, action.id) ?? Promise.resolve();
        case "settings":
          return api.skills.saveSettings?.(orgId, action.settings) ?? Promise.resolve();
      }
    },
    // A skill's switches, one switched on or off for an agent, the workspace's switch and a removal show at once.
    ...optimistic(qc, (action: SkillChange) => {
      if (action.type === "update") {
        const { id, patch } = action;
        const one = <T extends { id: string }>(x: T): T => (x.id === id ? { ...x, ...patch } : x);
        // The library, its one read and every agent's lists; not the workspace's settings.
        return [
          editWhere<unknown>(
            keys.skills(orgId),
            (q) => q.queryKey[3] !== "settings",
            (data) => {
              if (Array.isArray(data)) return data.some((x) => x?.id === id) ? data.map(one) : data;
              return (data as { id?: string } | null)?.id === id ? one(data as { id: string }) : data;
            },
          ),
        ];
      }
      if (action.type === "settings") {
        const { settings } = action;
        return [edit<SkillSettings>(keys.skillSettings(orgId), () => settings)];
      }
      if (action.type === "remove") return [edit<Skill[]>(keys.skills(orgId), without<Skill>(action.id))];
      if (action.type !== "assign") return [];
      const on = new Map(action.skills.map((x) => [x.skillId, x.enabled]));
      return [
        edit<AgentSkill[]>(keys.agentSkills(orgId, action.agentId), (list) =>
          list.map((x) => (on.has(x.id) ? { ...x, enabled: on.get(x.id) ?? x.enabled } : x)),
        ),
      ];
    }),
    onSuccess: (result, action) => {
      if (action.type === "assign") qc.setQueryData(keys.agentSkills(orgId, action.agentId), result as AgentSkill[]);
    },
    // The library and every agent's lists (`keys.skills` is their prefix). A change already shown doesn't wait for it.
    onSettled: (_r, _e, action) => {
      const read = qc.invalidateQueries({ queryKey: keys.skills(orgId) });
      return ["assign", "settings", "remove", "update"].includes(action.type) ? undefined : read;
    },
  });
}

/**
 * "Quem pensa" (its owner or an admin; members don't load it). `pollMs`: asked again this often where no event
 * keeps it current (the onboarding opens no socket).
 */
export const useAgentBrain = (
  orgId: string,
  agentId: string,
  enabled = true,
  pollMs: number | false = false,
  /** The team's right hand's workspace AI (admins), under the same key so every invalidation reaches it. */
  scope?: BrainScope,
) => {
  const api = useApi();
  return useQuery({
    queryKey: scope ? [...keys.agentBrain(orgId, agentId), scope] : keys.agentBrain(orgId, agentId),
    queryFn: () => api.agents.brain(orgId, agentId, scope),
    enabled,
    retry: false,
    refetchInterval: pollMs,
  });
};

/** "Quem pensa" for an agent still being created ("Criar agente"): the workspace's computers and what each offers. */
export const useBrainMachines = (orgId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.brainMachines(orgId),
    queryFn: () => api.agents.brainMachines(orgId),
    retry: false,
  });
};

/** "Criar agente": what a new agent starts thinking with (ADR 0094), for whoever creates agents. */
export const useNewAgentSetup = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.newAgentSetup(orgId),
    queryFn: () => api.agents.newAgentSetup(orgId),
    enabled,
    retry: false,
  });
};

/** "Usar em outros agentes": what the setup would do to each agent, nothing kept; asked again when either changes. */
export const useSetupPreview = (orgId: string, setup: AgentSetup | null, agentIds: readonly string[]) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.setupPreview(orgId, JSON.stringify([setup, agentIds])),
    queryFn: () => api.agents.applySetup(orgId, { setup: setup as AgentSetup, agentIds: [...agentIds], preview: true }),
    enabled: setup !== null && agentIds.length > 0,
    retry: false,
    // Another model or account keeps the last preview on screen until the new one comes (`isPlaceholderData`, shown
    // dimmed): the list never unmounts and the dialog never shrinks under the pointer.
    placeholderData: (prev) => prev,
    // Each run walks every agent through its rules: once per opening is enough.
    refetchOnWindowFocus: false,
  });
};

/** "Contas de IA": the viewer's AI accounts on every computer, and where they can add one. */
export const useAiAccounts = (orgId: string, enabled = true, pollMs: number | false = false) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.aiAccounts(orgId),
    queryFn: () => api.machines.aiAccounts(orgId),
    enabled,
    refetchInterval: pollMs,
  });
};

/** "Ordem de uso" (ADR 0041 §6): every computer's Claude and ChatGPT accounts in their order, by computer and kind. */
export const useAccountOrder = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.accountOrder(orgId),
    queryFn: () => api.machines.accountOrder(orgId),
    enabled,
  });
};

/**
 * Moves an account in its order ("Subir", "Descer", a drag): the group the server answers replaces the old one at once.
 * Every agent's "Quem pensa" lists the accounts with their place, so those refetch too.
 */
export function useMoveAccountInOrder(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, index }: { accountId: string; index: number }) =>
      api.machines.moveAccountInOrder(orgId, accountId, index),
    onSuccess: (group) => {
      qc.setQueryData<{ groups: AccountOrderGroup[] }>(keys.accountOrder(orgId), (old) =>
        old
          ? {
              ...old,
              groups: old.groups.map((g) => (g.machineId === group.machineId && g.kind === group.kind ? group : g)),
            }
          : old,
      );
      void qc.invalidateQueries({ queryKey: keys.agentPages(orgId) });
      // "Contas de IA" (`hub.order`) shows the same order.
      void qc.invalidateQueries({ queryKey: keys.aiAccounts(orgId) });
    },
  });
}

/**
 * ADR 0041 §2: a sign-in on the computer, asked every 2 s until it ends (done, failed or expired), through failed
 * reads too (`loginRead` says how long they may last).
 */
export const useAccountLogin = (
  orgId: string,
  machineId: string,
  loginId: string | null,
  /** Where the sign-in is read instead of the app's own routes (a page opened from the outside chat). */
  machines?: Pick<ApiClient["machines"], "accountLogin">,
) => {
  const api = useApi();
  const calls = machines ?? api.machines;
  return useQuery({
    queryKey: keys.accountLogin(orgId, machineId, loginId ?? ""),
    queryFn: async ({ client, queryKey }) => {
      try {
        return await calls.accountLogin(orgId, machineId, loginId ?? "");
      } catch (error) {
        if (!loginReadPasses(error)) throw error;
        // The read before this one failed too: the run goes on from its first.
        const before = client.getQueryState(queryKey)?.error;
        throw new LoginReadError(error, before instanceof LoginReadError ? before.since : Date.now());
      }
    },
    enabled: loginId !== null,
    // Waiting from its start. With data, a read keeps the last error until an answer clears it, so a run of failed
    // reads adds up, and the block never drops back to loading meanwhile.
    initialData: loginId === null ? undefined : { state: "waiting" },
    retry: false,
    refetchInterval: (q) => (q.state.data && q.state.data.state !== "waiting" ? false : 2000),
    // The person is on Claude's page in another tab meanwhile.
    refetchIntervalInBackground: true,
  });
};

export const useComputer = (orgId: string, agentId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.computer(orgId, agentId),
    queryFn: () => api.sandbox.computer(orgId, agentId),
    enabled,
    retry: false,
    meta: { quiet: true },
  });
};

/** A connected machine for the agent, or none; the computer view follows the answer. */
export function useSetComputerTarget(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, machineId }: { agentId: string; machineId: string | null }) =>
      api.sandbox.setTarget(orgId, agentId, machineId),
    meta: { silent: true },
    onSuccess: (target, { agentId }) => {
      qc.setQueryData<AgentComputer>(keys.computer(orgId, agentId), (old) => (old ? { ...old, target } : old));
      void qc.invalidateQueries({ queryKey: keys.computer(orgId, agentId) });
      void qc.invalidateQueries({ queryKey: keys.machines(orgId) });
    },
  });
}

/** "Use this computer's own MCP servers": all or none, or these servers; the computer view follows the answer. */
export function useSetAgentOwnMcp(orgId: string, agentId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (change: AgentOwnMcpChange | boolean) => api.sandbox.setOwnMcp(orgId, agentId, change),
    meta: { silent: true },
    onSuccess: (ownMcp) =>
      qc.setQueryData<AgentComputer>(keys.computer(orgId, agentId), (old) => (old ? { ...old, ownMcp } : old)),
  });
}

// ── Connected computers ─────────────────────────────────────────────────────

/** Where the viewer's own right hand works and where it may move (ADR 0175). */
export const useRightHandPlace = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.rightHandPlace(orgId),
    queryFn: () => api.machines.rightHandPlace(orgId),
    enabled,
    retry: false,
    meta: { quiet: true },
  });
};

/** Moves the viewer's own right hand: the computer view and the computers' lists follow. */
export function useSetRightHandPlace(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (machineId: string | null) => api.machines.setRightHandPlace(orgId, machineId),
    meta: { silent: true },
    onSuccess: (place) => {
      qc.setQueryData(keys.rightHandPlace(orgId), place);
      void qc.invalidateQueries({ queryKey: keys.machines(orgId) });
      void qc.invalidateQueries({ queryKey: keys.agentDesktops(orgId) });
    },
  });
}

/** `pollMs`: also refetch this often (while waiting for a new machine to pair); events keep it live otherwise. */
export const useMachines = (orgId: string, enabled = true, pollMs: number | false = false) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.machines(orgId),
    queryFn: () => api.machines.list(orgId),
    enabled,
    retry: false,
    refetchInterval: pollMs,
    meta: { quiet: true },
  });
};

/**
 * Offline computers that agents wait for, and where they could move. While any is shown it refetches
 * every 30 s (and on focus); `machine.status` / `machine.agents_moved` events refresh it too.
 */
export const useMachineOutages = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.machineOutages(orgId),
    queryFn: bootFirst<MachineOutages>("machineOutages", orgId, () => api.machines.outages(orgId)),
    enabled,
    retry: false,
    refetchOnMount: unlessBooting,
    refetchInterval: (q) => ((q.state.data?.outages.length ?? 0) > 0 ? 30_000 : false),
    refetchOnWindowFocus: true,
    meta: { quiet: true },
  });
};

/**
 * A computer's line (who works on it, who waits, estimates). `computer.queue` events refetch it; while anything
 * waits it also refetches every 30 s, so the estimates keep counting down.
 */
export const useMachineQueue = (orgId: string, machineId: string | null | undefined, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.machineQueue(orgId, machineId ?? ""),
    queryFn: () => api.machines.queue(orgId, machineId ?? ""),
    enabled: enabled && Boolean(machineId),
    retry: false,
    refetchInterval: (q) => ((q.state.data?.waiting.length ?? 0) > 0 ? 30_000 : false),
    meta: { quiet: true },
  });
};

/** "Trocar computador": moves waiting agents off an offline computer; outages, agents, computers and chats follow. */
export function useMoveAgents(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ machineId, ...input }: MoveAgentsInput & { machineId: string }) =>
      api.machines.moveAgents(orgId, machineId, input),
    meta: { silent: true },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.machines(orgId) });
      void qc.invalidateQueries({ queryKey: keys.agents(orgId) });
      void qc.invalidateQueries({ queryKey: keys.computers(orgId) });
      // Every conversation's messages (the waiting cards change).
      void qc.invalidateQueries({
        predicate: (q) =>
          q.queryKey[0] === "org" &&
          q.queryKey[1] === orgId &&
          q.queryKey[2] === "channel" &&
          q.queryKey[4] === "messages",
      });
    },
  });
}

/** `/conectar?code=`: the computer that made this code (ADR 0036 §5). */
export const useMachineDevice = (userCode: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.machineDevice(userCode),
    queryFn: () => api.machines.device(userCode),
    enabled: enabled && userCode.length > 0,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    meta: { quiet: true },
  });
};

/** "Conectar": the computer joins `orgId`; the list refreshes. */
export function useConfirmDevice() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { orgId: string; userCode: string; name?: string }) =>
      api.machines.confirmDevice(input.orgId, input.userCode, input.name ? { name: input.name } : {}),
    meta: { silent: true },
    onSuccess: (_m, input) => void qc.invalidateQueries({ queryKey: keys.machines(input.orgId) }),
  });
}

/** "Não fui eu". */
export function useDenyDevice() {
  const api = useApi();
  return useMutation({
    mutationFn: (userCode: string) => api.machines.denyDevice(userCode),
    meta: { silent: true },
  });
}

/** The newest desktop app build (`null`: none published, or the server can't read releases). */
export const useDesktopLatest = (target: string, arch: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.desktopLatest(target, arch),
    queryFn: () => api.machines.desktopLatest(target, arch),
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
    meta: { quiet: true },
  });
};

/** Pauses a computer from the apps (`until` null: until resumed) or resumes it; the list follows at once. */
export function useMachinePause(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ machineId, input }: { machineId: string; input: { until: string | null } | "resume" }) =>
      api.machines.setPause(orgId, machineId, input),
    meta: { silent: true },
    // Paused or resumed at once on its row; a refusal puts it back (the screen says why).
    ...optimistic(qc, ({ machineId, input }: { machineId: string; input: { until: string | null } | "resume" }) => {
      const me = meUser(qc);
      const paused: MachinePause =
        input === "resume"
          ? { paused: false }
          : { paused: true, until: input.until, by: me ? { id: me.id, name: me.name } : null };
      return [edit<Machine[]>(keys.machines(orgId), patchIn<Machine>(machineId, { paused }))];
    }),
    onSuccess: (paused, { machineId }) => {
      qc.setQueryData<Machine[]>(keys.machines(orgId), (list) =>
        list?.map((m) => (m.id === machineId ? { ...m, paused: paused ?? { paused: false } } : m)),
      );
      void qc.invalidateQueries({ queryKey: keys.devices(orgId) });
    },
  });
}

/** A computer's tool switch set in the machines list (a computer that reports none keeps none). */
function machineToolSet(machineId: string, tool: MachineTool, on: boolean) {
  return patchIn<Machine>(machineId, (m) =>
    m.access ? { ...m, access: { ...m.access, tools: { ...m.access.tools, [tool]: on } } } : m,
  );
}

/** Removes a folder (for everyone or one agent) or turns a tool off; the machine follows. */
export function useReduceMachineAccess(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ machineId, ...input }: MachineAccessReduce & { machineId: string }) =>
      api.machines.reduceAccess(orgId, machineId, input),
    meta: { silent: true },
    // A tool turned off shows at once; a folder waits for the answer.
    ...optimistic(qc, ({ machineId, disableTool }: MachineAccessReduce & { machineId: string }) =>
      disableTool ? [edit<Machine[]>(keys.machines(orgId), machineToolSet(machineId, disableTool, false))] : [],
    ),
    onSuccess: (access, { machineId }) => {
      qc.setQueryData<Machine[]>(keys.machines(orgId), (list) =>
        list?.map((m) => (m.id === machineId ? { ...m, access } : m)),
      );
    },
  });
}

/** No to a folder an agent waits for on a computer (`device.folder_request`): the inbox row it waited in is done. */
export function useRefuseFolderRequest(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ machineId, requestId }: { machineId: string; requestId: string }) =>
      api.machines.refuseFolder(orgId, machineId, requestId),
    meta: { silent: true },
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.notifications(orgId) }),
  });
}

/** "Liberar uma pasta": the agentes.chat app on the computer asks the person there to pick one (`askFolder`). */
export function useAskMachineFolder(orgId: string) {
  const api = useApi();
  return useMutation({
    mutationFn: ({ machineId, ...input }: { machineId: string; agentId?: string; requestId?: string }) =>
      api.machines.askFolder(orgId, machineId, input),
    meta: { silent: true },
  });
}

/**
 * One click where a tool is off on a computer: its owner turns it on (`allow`), anyone else asks them (`ask`). The
 * machines and devices lists refetch so every screen that waited on it moves on.
 */
export function useAllowMachineTool(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ machineId, tool, ask }: { machineId: string; tool: MachineTool; ask?: boolean }) => {
      if (!ask) return api.machines.allowTool(orgId, machineId, tool);
      await api.machines.askTool(orgId, machineId, tool);
      return null;
    },
    meta: { silent: true },
    // Its owner's switch is on at once; asking someone else changes nothing yet.
    ...optimistic(qc, ({ machineId, tool, ask }: { machineId: string; tool: MachineTool; ask?: boolean }) =>
      ask ? [] : [edit<Machine[]>(keys.machines(orgId), machineToolSet(machineId, tool, true))],
    ),
    onSuccess: (access, { machineId }) => {
      if (access)
        qc.setQueryData<Machine[]>(keys.machines(orgId), (list) =>
          list?.map((m) => (m.id === machineId ? { ...m, access } : m)),
        );
      void qc.invalidateQueries({ queryKey: keys.machines(orgId) });
      void qc.invalidateQueries({ queryKey: keys.devices(orgId) });
    },
  });
}

/** What a computer's coding CLIs decide: its row, every agent's "Quem pensa" and the plans' panels. */
function invalidateClis(qc: ReturnType<typeof useQueryClient>, orgId: string) {
  void qc.invalidateQueries({ queryKey: keys.machines(orgId) });
  void qc.invalidateQueries({ queryKey: keys.agentPages(orgId) });
  void qc.invalidateQueries({ queryKey: keys.aiAccounts(orgId) });
}

/** "Já instalei, verificar de novo": the computer reads its PATH again and looks for its coding CLIs now. */
export function useCheckMachineClis(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (machineId: string) => api.machines.checkClis(orgId, machineId),
    meta: { silent: true },
    onSettled: () => invalidateClis(qc, orgId),
  });
}

/**
 * "Try again" on a coding CLI the computer fetches by itself (ADR 0228 §6): its runner fetches the pinned build now;
 * where it stands comes back and then live (`machine.updated` with `cliFetch`).
 */
export function useRetryCliFetch(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ machineId, cli }: { machineId: string; cli: string }) =>
      api.machines.fetchCli(orgId, machineId, cli),
    onSuccess: (r, { machineId, cli }) => {
      if (!r.fetch) return;
      const fetch = r.fetch;
      qc.setQueryData<Machine[]>(keys.machines(orgId), (old) =>
        old?.map((m) => (m.id === machineId ? { ...m, cliFetch: { ...m.cliFetch, [cli]: fetch } } : m)),
      );
    },
  });
}

/**
 * Installing a coding CLI on a computer, for the person who paired it (`on`): where it stands, asked every 1.5 s while
 * it runs; once it ends, what thinks for the agents is asked again (the computer has already looked again).
 */
export function useCliInstall(orgId: string, machineId: string | null, tool: InstallableCli, on: boolean) {
  const api = useApi();
  const qc = useQueryClient();
  const key = keys.cliInstall(orgId, machineId ?? "", tool);
  const state = useQuery({
    queryKey: key,
    queryFn: () => api.machines.cliInstall(orgId, machineId ?? "", tool, "status"),
    enabled: on && machineId !== null,
    retry: false,
    refetchInterval: (q) => (q.state.data?.install?.state === "running" ? CLI_INSTALL_POLL_MS : false),
    meta: { quiet: true },
  });
  const ended = state.data?.install && state.data.install.state !== "running" ? state.data.install.state : null;
  useEffect(() => {
    if (ended) invalidateClis(qc, orgId);
  }, [ended, qc, orgId]);
  const start = useMutation({
    mutationFn: () => api.machines.cliInstall(orgId, machineId ?? "", tool, "start"),
    meta: { silent: true },
    onSuccess: (data) => qc.setQueryData(key, data),
  });
  const cancel = useMutation({
    mutationFn: () => api.machines.cliInstall(orgId, machineId ?? "", tool, "cancel"),
    meta: { silent: true },
    onSuccess: (data) => qc.setQueryData(key, data),
  });
  const ask = useMutation({
    mutationFn: () => api.machines.askCliInstall(orgId, machineId ?? "", tool),
    meta: { silent: true },
  });
  return { install: on ? (state.data?.install ?? null) : null, start, cancel, ask };
}

export function useMachineAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      input: { machineId: string; action: "rename"; name: string } | { machineId: string; action: "remove" },
    ) =>
      input.action === "rename"
        ? api.machines.rename(orgId, input.machineId, input.name).then(() => undefined)
        : api.machines.remove(orgId, input.machineId),
    meta: { silent: true },
    onSuccess: (_r, input) => {
      qc.setQueryData<Machine[]>(keys.machines(orgId), (list) =>
        input.action === "remove"
          ? list?.filter((m) => m.id !== input.machineId)
          : list?.map((m) => (m.id === input.machineId ? { ...m, name: input.name } : m)),
      );
      void qc.invalidateQueries({ queryKey: keys.machines(orgId) });
      // Agents on a removed machine are left with no computer; a renamed one shows its new name.
      void qc.invalidateQueries({ queryKey: keys.computers(orgId) });
    },
  });
}

/** The server's own computer in this organization; null when the server has none or doesn't serve it. */
export const useHostComputer = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.hostComputer(orgId),
    queryFn: () => api.machines.host(orgId),
    enabled,
    retry: false,
    meta: { quiet: true },
  });
};

/**
 * The workspace's own computer on its way (ADR 0056 §10): `machine.provisioning` events keep it live in the
 * org shell; `pollMs` where no socket is open (the onboarding), a time or one picked from the last answer.
 */
export const useComputerSetup = (
  orgId: string,
  enabled = true,
  pollMs: number | false | ((setup: ComputerSetup | undefined) => number | false) = false,
) => {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.computerSetup(orgId),
    queryFn: async () =>
      newerSetup(qc.getQueryData(keys.computerSetup(orgId)), await api.machines.computerSetup(orgId)),
    enabled: enabled && orgId.length > 0,
    retry: false,
    refetchInterval: typeof pollMs === "function" ? (query) => pollMs(query.state.data) : pollMs,
    // Events keep it current; a reconnect asks again (what came while offline is gone).
    staleTime: 5 * 60_000,
    meta: { quiet: true },
  });
};

/** "Usar o computador deste servidor": it comes back in the list and connects at its next sync. */
export function useHostComputerOn(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.machines.hostOn(orgId),
    meta: { silent: true },
    onSuccess: (state) => {
      qc.setQueryData(keys.hostComputer(orgId), state);
      void qc.invalidateQueries({ queryKey: keys.machines(orgId) });
    },
  });
}

// ── Wiki ─────────────────────────────────────────────────────────────────────

/** Every page (titles, folders, tags): the tree, `[[link]]` resolution, ⌘K. */
export const useWikiTree = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.wikiTree(orgId),
    queryFn: () => api.wiki.tree(orgId),
    enabled,
    staleTime: 30_000,
  });
};

export const useWikiPage = (orgId: string, slug: string | null) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.wikiPage(orgId, slug ?? ""),
    queryFn: () => api.wiki.get(orgId, slug ?? ""),
    enabled: slug !== null && slug !== "",
    retry: false,
  });
};

export const useWikiHistory = (orgId: string, slug: string, enabled: boolean) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.wikiHistory(orgId, slug),
    queryFn: () => api.wiki.history(orgId, slug),
    enabled,
  });
};

/** `live`: read again every half minute while shown, for what agents opened (an edit already reads it again at once). */
export const useWikiGraph = (orgId: string, enabled: boolean, live = false) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.wikiGraph(orgId),
    queryFn: () => api.wiki.graph(orgId),
    enabled,
    refetchInterval: live ? 30_000 : false,
  });
};

/** What the agents read most in the last 7 days (the wiki's home). */
export const useWikiReads = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.wikiReads(orgId),
    queryFn: () => api.wiki.reads(orgId),
    enabled,
    staleTime: 60_000,
  });
};

type WikiChange =
  | { type: "create"; input: WikiPageInput }
  | { type: "update"; slug: string; input: WikiUpdateInput }
  | { type: "rename"; slug: string; title: string }
  | { type: "move"; slug: string; folder: string }
  | { type: "lock"; slug: string; locked: boolean }
  | { type: "pin"; slug: string; pinned: boolean }
  | { type: "context"; slug: string; on: boolean }
  | { type: "audience"; slug: string; access: WikiAccess }
  | { type: "who"; slug: string; audience: WikiAccess["audience"] }
  | {
      type: "append";
      slug: string;
      text: string;
      source: { kind: "message"; channelId: string; messageId: string };
    };

/** What a wiki change does to the page as listed, before the answer; null where only the answer knows. */
function wikiPatch(action: WikiChange): Partial<WikiPageSummary> | null {
  if (action.type === "rename") return { title: action.title };
  if (action.type === "move") return { folder: action.folder };
  if (action.type === "lock") return { locked: action.locked };
  if (action.type === "pin") return { pinned: action.pinned };
  if (action.type === "context") return { agentContext: action.on };
  return null;
}

export function useWikiAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (action: WikiChange): Promise<WikiPage> => {
      switch (action.type) {
        case "create":
          return api.wiki.create(orgId, action.input);
        case "update":
          return api.wiki.update(orgId, action.slug, action.input);
        case "rename":
          return api.wiki.rename(orgId, action.slug, action.title);
        case "move":
          return api.wiki.move(orgId, action.slug, action.folder);
        case "lock":
          return api.wiki.lock(orgId, action.slug, action.locked);
        case "pin":
          return api.wiki.pin(orgId, action.slug, action.pinned);
        case "context":
          return api.wiki.context(orgId, action.slug, action.on);
        case "audience":
          return api.wiki.audience(orgId, action.slug, action.access);
        case "who":
          return api.wiki.audience(orgId, action.slug, { audience: action.audience });
        case "append":
          return api.wiki.append(orgId, action.slug, { text: action.text, source: action.source });
      }
    },
    // A lock, a pin, the agents' switch, a new title or folder show at once on the page and in the tree.
    ...optimistic(qc, (action: WikiChange) => {
      const patch = wikiPatch(action);
      if (!patch || action.type === "create") return [];
      const { slug } = action;
      return [
        edit<WikiPage>(keys.wikiPage(orgId, slug), (page) => ({ ...page, ...patch })),
        edit<WikiPageSummary[]>(keys.wikiTree(orgId), (list) =>
          list.map((p) => (p.slug === slug ? { ...p, ...patch } : p)),
        ),
      ];
    }),
    onSuccess: (page) => {
      qc.setQueryData(keys.wikiPage(orgId, page.slug), page);
      void qc.invalidateQueries({ queryKey: keys.wiki(orgId) });
    },
  });
}

/** The wiki's Lixeira: pages deleted in the last 30 days. */
export const useWikiTrash = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({ queryKey: keys.wikiTrash(orgId), queryFn: () => api.wiki.trash(orgId), enabled });
};

/** Delete, restore or purge many pages, or set their agents: the whole wiki is read again after. */
export function useWikiBulk(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: async (
      action:
        | { type: "delete"; target: WikiBulkTarget }
        | { type: "restore"; ids: string[] }
        | { type: "purge"; ids?: string[] }
        | { type: "agents"; ids: string[]; agentIds: string[] | null },
    ) => {
      // One shape for every action: how many changed, how many this person couldn't reach, and which failed.
      const none: WikiBulkFailed = [];
      switch (action.type) {
        case "delete": {
          const r = await api.wiki.removeMany(orgId, action.target);
          return { count: r.deleted, kept: r.kept, failed: none };
        }
        case "restore": {
          const r = await api.wiki.restoreMany(orgId, action.ids);
          return { count: r.restored, kept: r.kept, failed: r.failed };
        }
        case "purge": {
          const r = await api.wiki.purge(orgId, action.ids);
          return { count: r.purged, kept: r.kept, failed: none };
        }
        case "agents": {
          const r = await api.wiki.setAgents(orgId, action.ids, action.agentIds);
          return { count: r.changed, kept: 0, failed: r.failed };
        }
      }
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.wiki(orgId) });
    },
  });
}

/** A wiki folder's audience and the closest limited folder above it. */
export function useWikiFolderAudience(orgId: string, folder: string, enabled = true) {
  const api = useApi();
  return useQuery({
    enabled,
    queryKey: [...keys.wiki(orgId), "folder-audience", folder],
    queryFn: () => api.wiki.folderAudience(orgId, folder),
  });
}

/** Saves a folder's audience: it reaches its pages, so everything in the wiki is read again. */
export function useSetWikiFolderAudience(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { folder: string; access: WikiAccess }) =>
      api.wiki.setFolderAudience(orgId, input.folder, input.access),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.wiki(orgId) });
    },
  });
}

// ── Threads (ADR 0029) ──────────────────────────────────────────────────────

/** The Threads page: one page per cursor, most recent activity first. */
export function useThreadList(orgId: string, filters: ThreadFilters, enabled = true) {
  const api = useApi();
  return useInfiniteQuery({
    enabled,
    queryKey: keys.threadList(orgId, filters),
    queryFn: ({ pageParam }) => api.threads.list(orgId, { ...filters, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: "",
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });
}

/** A channel's threads (its "Threads (N)", closed lines and context marks). One page of 100. */
export const channelThreadsQuery = (api: ApiClient, orgId: string, channelId: string, tab: "all" | "archived") =>
  queryOptions({
    queryKey: keys.channelThreads(orgId, channelId, tab),
    queryFn: () => api.threads.inChannel(orgId, channelId, { tab, limit: 100 }),
    staleTime: 30_000,
    // As long as the conversation's messages (`messagesQuery`): its links are rows of that conversation.
    gcTime: 30 * 60_000,
  });

export function useChannelThreads(orgId: string, channelId: string, tab: "all" | "archived", enabled = true) {
  const api = useApi();
  return useQuery({ ...channelThreadsQuery(api, orgId, channelId, tab), enabled });
}

/** A top-level message some channel's cache already holds (its first page or the older ones). */
function cachedTopLevel(qc: QueryClient, orgId: string, id: string, channelId?: string): Message | undefined {
  const lists = qc.getQueriesData<Message[] | { pages: Message[] }>({
    queryKey: ["org", orgId],
    predicate: (q) =>
      (q.queryKey[2] === "channel" && q.queryKey[4] === "messages" && (!channelId || q.queryKey[3] === channelId)) ||
      (q.queryKey[2] === "older-pages" && (!channelId || q.queryKey[3] === channelId)),
  });
  for (const [, data] of lists) {
    const found = (Array.isArray(data) ? data : data?.pages)?.find((m) => m.id === id && !m.threadId && !m.local);
    if (found) return found;
  }
  return undefined;
}

/**
 * A thread as the caches already know it, shown while its own read is on its way: its row in a channel's thread
 * list or, not a thread yet, its root message as the server makes one from it. None for a range's root (its context
 * comes from the server) or a conversation not in the lists.
 */
export function cachedThreadInfo(qc: QueryClient, orgId: string, threadId: string): ThreadInfo | undefined {
  for (const [, page] of qc.getQueriesData<ThreadPage>({ queryKey: ["org", orgId, "threads", "channel"] })) {
    const found = page?.threads.find((x) => x.id === threadId);
    if (found) return found;
  }
  const root = cachedTopLevel(qc, orgId, threadId);
  if (!root || threadStartOf(root.meta)) return undefined;
  const channel = qc.getQueryData<Channel[]>(keys.channels(orgId))?.find((c) => c.id === root.channelId);
  const dm = channel
    ? undefined
    : qc.getQueryData<DirectMessage[]>(keys.dms(orgId))?.find((d) => d.channelId === root.channelId);
  if (!channel && !dm) return undefined;
  const author = { type: root.author.type, id: root.author.id ?? null } as ThreadInfo["rootAuthor"];
  return {
    id: root.id,
    channelId: root.channelId,
    channelName: channel?.name ?? "",
    channelKind: channel ? "channel" : "dm",
    title: null,
    rootText: listedText(root.body, root.meta).replace(/\s+/g, " ").trim(),
    ...(wordsGone(root) ? { rootDeleted: true as const } : {}),
    rootAuthor: author,
    state: "open",
    createdBy: null,
    closedBy: null,
    closedAt: null,
    archivedBy: null,
    archivedAt: null,
    context: null,
    replyCount: 0,
    lastActivityAt: root.createdAt,
    lastMessage: null,
    participants: [author],
    working: false,
    needsYou: false,
    openedByReplyAt: null,
    suggestedResolved: false,
    canManage: false,
    unread: 0,
    mission: null,
    createdAt: root.createdAt,
  };
}

export function useThreadInfo(orgId: string, threadId: string | null | undefined) {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.threadInfo(orgId, threadId ?? ""),
    queryFn: () => api.threads.get(orgId, threadId ?? ""),
    enabled: Boolean(threadId),
    staleTime: 15_000,
    // Every opening reads it, as its replies: the open thread clears its unread in this cache before this query
    // mounts, which would pass for a fresh read, and its count and people kept what they were when it last read.
    refetchOnMount: "always",
    placeholderData: () => (threadId ? cachedThreadInfo(qc, orgId, threadId) : undefined),
  });
}

/**
 * A thread's root and replies (the same cache the channel uses for agent replies). Until they are read, the root
 * the channel already holds stands in (`isPlaceholderData`): only the replies are still unknown.
 */
export const threadMessagesQuery = (api: ApiClient, orgId: string, channelId: string, rootId: string) =>
  queryOptions({
    queryKey: keys.thread(orgId, channelId, rootId),
    queryFn: async ({ client, queryKey }) => {
      const start = client.getQueryData<Message[]>(queryKey);
      const read = await api.chat.messages(orgId, channelId, {
        threadId: rootId,
        limit: THREAD_PAGE,
        onCards: cardsInto(client, orgId),
      });
      const whole = withRepliesAbove(read, start, rootId);
      return withLocalCopies(whole, client.getQueryData<Message[]>(queryKey), outbox.has, start);
    },
    staleTime: 30_000,
  });

const repliesOf = (list: readonly Message[] | undefined, rootId: string) =>
  (list ?? []).filter((m) => !m.local && m.id !== rootId);

/** A thread's newest page read again keeps the replies read above it (`readThreadBackTo`), while the two still meet. */
function withRepliesAbove(read: Message[], start: Message[] | undefined, rootId: string): Message[] {
  const replies = repliesOf(read, rootId);
  const first = replies[0];
  if (!first || replies.length < THREAD_PAGE || !start?.some((m) => m.id === first.id)) return read;
  const above = repliesOf(start, rootId).filter((m) => m.createdAt < first.createdAt);
  return above.length === 0 ? read : mergeTimeline([...above, ...read], []);
}

/** Resolves once the screens have what the cache holds now: they are told of a change a moment after it. */
const screensTold = () => new Promise<void>((done) => notifyManager.schedule(done));

/**
 * Reads a thread's replies above the ones kept, page by page, until `replyId`: the thread then shows all of them. False
 * when the thread, kept whole or read to its start, doesn't hold it.
 */
export async function readThreadBackTo(
  qc: QueryClient,
  api: ApiClient,
  orgId: string,
  channelId: string,
  rootId: string,
  replyId: string,
): Promise<boolean> {
  const key = keys.thread(orgId, channelId, rootId);
  const kept = repliesOf(qc.getQueryData<Message[]>(key), rootId);
  let before = kept.length < THREAD_PAGE ? undefined : kept[0]?.createdAt;
  const above: Message[] = [];
  while (before) {
    const read = await api.chat.messages(orgId, channelId, {
      threadId: rootId,
      before,
      limit: THREAD_PAGE,
      onCards: cardsInto(qc, orgId),
    });
    const page = repliesOf(read, rootId);
    above.unshift(...page);
    if (page.some((m) => m.id === replyId)) {
      qc.setQueryData<Message[]>(key, (now) => mergeTimeline([...above, ...(now ?? [])], []));
      await screensTold();
      return true;
    }
    before = page.length < THREAD_PAGE ? undefined : page[0]?.createdAt;
  }
  return false;
}

/**
 * The page read around a message holds it where the kept latest page has a hole or ends short of it: that page is read
 * whole again, or joining the two would leave the message out.
 */
export async function catchUpLatestTo(
  qc: QueryClient,
  orgId: string,
  channelId: string,
  target: Message | undefined,
): Promise<void> {
  const key = keys.messages(orgId, channelId);
  const kept = (qc.getQueryData<Message[]>(key) ?? []).filter((m) => !m.local);
  if (!target || !kept[0] || target.createdAt < kept[0].createdAt || kept.some((m) => m.id === target.id)) return;
  await qc.invalidateQueries({ queryKey: key, exact: true });
  await screensTold();
}

export function useThreadMessages(orgId: string, channelId: string | undefined, rootId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery({
    ...threadMessagesQuery(api, orgId, channelId ?? "", rootId),
    placeholderData: () => {
      const root = channelId ? cachedTopLevel(qc, orgId, rootId, channelId) : undefined;
      return root ? [root] : undefined;
    },
    enabled: Boolean(channelId),
    // Every opening reads it: a reply heard live keeps the list looking fresh while it may lack what was said when
    // this channel wasn't listened to.
    refetchOnMount: "always",
  });
}

/** How far back the context block looks for the start of a range (pages of 200). */
const RANGE_PAGES = 5;

/**
 * The messages of a thread's context range, oldest first. Not moved: the
 * context channel's top-level messages from the first to the last, minus the
 * excluded ones. Moved: they are replies of the root now, written before it
 * (real replies always come after the root, which is made after the range).
 */
export async function loadThreadRange(api: ApiClient, orgId: string, thread: ThreadInfo): Promise<Message[]> {
  const ctx = thread.context;
  if (!ctx) return [];
  if (ctx.moved) {
    // Only those before the root: a thread's read holds its latest replies, and these are its oldest.
    const all = await api.chat.messages(orgId, thread.channelId, {
      threadId: thread.id,
      before: thread.createdAt,
      limit: 200,
    });
    return all.filter((m) => m.id !== thread.id && m.createdAt < thread.createdAt);
  }
  let list = await api.chat.messages(orgId, ctx.channelId, { limit: 200 });
  for (let page = 1; page < RANGE_PAGES && !list.some((m) => m.id === ctx.firstMessageId); page++) {
    const oldest = list[0];
    if (!oldest) break;
    const older = await api.chat.messages(orgId, ctx.channelId, { before: oldest.createdAt, limit: 200 });
    if (older.length === 0) break;
    list = [...older, ...list];
  }
  const from = list.findIndex((m) => m.id === ctx.firstMessageId);
  const to = list.findIndex((m) => m.id === ctx.lastMessageId);
  if (from < 0 || to < from) return [];
  const excluded = new Set(ctx.excludedMessageIds);
  return list.slice(from, to + 1).filter((m) => !excluded.has(m.id) && m.id !== thread.id && !m.meta?.threadStart);
}

export function useThreadRange(orgId: string, thread: ThreadInfo | undefined, enabled = true) {
  const api = useApi();
  const ctx = thread?.context;
  return useQuery({
    queryKey: [
      ...keys.threadRange(orgId, thread?.id ?? ""),
      ctx?.firstMessageId,
      ctx?.lastMessageId,
      ctx?.excludedMessageIds.length,
      ctx?.moved,
    ],
    queryFn: () => (thread ? loadThreadRange(api, orgId, thread) : Promise.resolve([])),
    enabled: Boolean(enabled && thread?.context),
    staleTime: 30_000,
  });
}

/**
 * After a change: lists, the thread, both conversations (markers, moved messages) and the task manager, which lists
 * the work in it (closing may have stopped it).
 */
function refreshThread(qc: ReturnType<typeof useQueryClient>, orgId: string, thread: ThreadInfo, gone = false) {
  void qc.invalidateQueries({ queryKey: keys.conversationCoding(orgId, thread.channelId) });
  if (gone) qc.removeQueries({ queryKey: keys.threadInfo(orgId, thread.id) });
  else qc.setQueryData(keys.threadInfo(orgId, thread.id), thread);
  void qc.invalidateQueries({ queryKey: keys.threads(orgId), predicate: (q) => q.queryKey[3] !== "one" });
  readList(qc, `${orgId}:task-manager`, { queryKey: keys.taskManager(orgId) });
  for (const channelId of new Set([thread.channelId, thread.context?.channelId].filter(Boolean) as string[])) {
    void qc.invalidateQueries({ queryKey: ["org", orgId, "channel", channelId] });
  }
}

type ThreadMutation =
  | { type: "update"; thread: ThreadInfo; patch: ThreadPatch }
  | { type: "action"; thread: ThreadInfo; action: ThreadAction }
  | { type: "delete"; thread: ThreadInfo };

/** A thread changed by `patch` (null: gone) in its own read and in every list of threads, before the answer. */
function threadEdits(orgId: string, threadId: string, patch: (t: ThreadInfo) => ThreadInfo | null): CacheEdit[] {
  const inPage = (page: ThreadPage): ThreadPage =>
    page.threads.some((t) => t.id === threadId)
      ? {
          ...page,
          threads: page.threads.flatMap((t) => {
            if (t.id !== threadId) return [t];
            const next = patch(t);
            return next ? [next] : [];
          }),
        }
      : page;
  return [
    edit<ThreadInfo>(keys.threadInfo(orgId, threadId), (t) => patch(t) ?? t),
    editAll<ThreadPage>([...keys.threads(orgId), "channel"], inPage),
    editAll<InfiniteData<ThreadPage>>([...keys.threads(orgId), "list"], (data) => ({
      ...data,
      pages: data.pages.map(inPage),
    })),
  ];
}

/** What a change does to a thread's view before the answer; null where only the answer knows (a move, a return). */
function threadPatch(qc: QueryClient, change: ThreadMutation): ((t: ThreadInfo) => ThreadInfo | null) | null {
  if (change.type === "delete") return () => null;
  if (change.type === "update") {
    const { title } = change.patch;
    return title === undefined ? null : (t) => ({ ...t, title: title || null });
  }
  const now = new Date().toISOString();
  const me = meUser(qc)?.id ?? null;
  // Closing or archiving reads it for whoever does it (the server's `thread.read` refreshes the other counts).
  if (change.action === "close") return (t) => ({ ...t, state: "closed", closedAt: now, closedBy: me, unread: 0 });
  if (change.action === "reopen") return (t) => ({ ...t, state: "open", closedAt: null, closedBy: null });
  if (change.action === "archive")
    return (t) => ({ ...t, state: "archived", archivedAt: now, archivedBy: me, unread: 0 });
  return null;
}

/**
 * Every change to one thread: rename or adjust (`update`), the actions
 * (move, return, close, reopen, archive, unarchive) and undoing a new one
 * (`delete`). Errors are the caller's to say (translated by code).
 */
export function useThreadMutation(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: async (change: ThreadMutation): Promise<ThreadInfo | null> => {
      if (change.type === "update") return api.threads.update(orgId, change.thread.id, change.patch);
      if (change.type === "action") return api.threads.act(orgId, change.thread.id, change.action);
      await api.threads.remove(orgId, change.thread.id);
      return null;
    },
    // A new title, closing, reopening, archiving or undoing a new one shows at once in the thread and its lists.
    ...optimistic(qc, (change: ThreadMutation) => {
      const patch = threadPatch(qc, change);
      return patch ? threadEdits(orgId, change.thread.id, patch) : [];
    }),
    // The view a change came back with (its `canManage` is ours); a deleted thread leaves the cache.
    onSuccess: (thread, change) => refreshThread(qc, orgId, thread ?? change.thread, change.type === "delete"),
  });
}

// ── Notifications ────────────────────────────────────────────────────────────

type QC = ReturnType<typeof useQueryClient>;

/** One filter's list (pages of 50), with the counts of every filter on the first page. */
export function useNotifications(orgId: string, filter: NotificationFilter) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: keys.notificationList(orgId, filter),
    queryFn: ({ pageParam }) =>
      api.notifications.list(orgId, { filter, limit: 50, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: "",
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  });
}

/** The badge on the bell: unread (and how many wait on me). Live via `notification.counts`. */
export const useNotificationCount = (orgId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.notificationCount(orgId),
    queryFn: bootFirst("notificationCount", orgId, () => api.notifications.count(orgId)),
    staleTime: 60_000,
    refetchOnMount: unlessBooting,
    meta: { quiet: true },
  });
};

/**
 * "Esperando você" (ADR 0172): what waits on me in this workspace, oldest first. Live through the inbox's own events
 * (`applyNotificationEvent`).
 */
export const useWaitingOnMe = (orgId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.waiting(orgId),
    queryFn: () => api.notifications.waiting(orgId),
    staleTime: 60_000,
    meta: { quiet: true },
  });
};

/** What reaches my devices as a notification in this workspace (ADR 0071 §8). */
export const useNoticePrefs = (orgId: string) => {
  const api = useApi();
  return useQuery({ queryKey: keys.noticePrefs(orgId), queryFn: () => api.notifications.prefs(orgId) });
};

/** One category on or off: the switch moves at once, and goes back if the server refuses. */
export function useSetNoticePref(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ category, on }: { category: NoticeCategory; on: boolean }) =>
      api.notifications.setPref(orgId, category, on),
    onMutate: async ({ category, on }) => {
      await qc.cancelQueries({ queryKey: keys.noticePrefs(orgId) });
      const before = qc.getQueryData<NoticePrefs>(keys.noticePrefs(orgId));
      qc.setQueryData<NoticePrefs>(keys.noticePrefs(orgId), (prefs) =>
        prefs ? { ...prefs, categories: prefs.categories.map((c) => (c.id === category ? { ...c, on } : c)) } : prefs,
      );
      return { before };
    },
    onError: (_error, _input, context) => qc.setQueryData(keys.noticePrefs(orgId), context?.before),
    onSuccess: (prefs) => qc.setQueryData(keys.noticePrefs(orgId), prefs),
  });
}

/** "Pedir a um admin" (`admin_ask`): sent to whoever may do it. */
export function useAskAdmins(orgId: string) {
  const api = useApi();
  return useMutation({ mutationFn: (ask: AdminAsk) => api.notifications.askAdmins(orgId, ask) });
}

/** "Pedir para falar" in a conversation (`TalkAsk`): my own asks and the waiting ones I may decide. */
export function useTalkAsks(orgId: string, channelId: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: keys.talkAsks(orgId, channelId ?? ""),
    queryFn: () => api.notifications.talkAsks(orgId, channelId ?? "").then((r) => r.asks),
    enabled: Boolean(channelId),
    staleTime: 60_000,
  });
}

/** "Pedir para falar" from my message that named the agent: the ask goes to whoever looks after it. */
export function useAskToTalk(orgId: string, channelId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { messageId: string; agentId: string }) => api.notifications.askToTalk(orgId, input),
    onSuccess: (ask) => putTalkAsk(qc, orgId, channelId, ask),
  });
}

/** Decides an ask: answer this once, always (once added to who talks to the agent), or not now. */
export function useDecideTalkAsk(orgId: string, channelId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ askId, decision }: { askId: string; decision: "once" | "always" | "denied" }) =>
      api.notifications.decideTalkAsk(orgId, askId, decision),
    onSuccess: (ask) => {
      putTalkAsk(qc, orgId, channelId, ask);
      void qc.invalidateQueries({ queryKey: keys.notifications(orgId) });
    },
  });
}

/** An ask as the server returned it, in its conversation's list (a decided one I don't own leaves it). */
function putTalkAsk(qc: QC, orgId: string, channelId: string, ask: TalkAsk) {
  qc.setQueryData<TalkAsk[]>(keys.talkAsks(orgId, channelId), (list) => {
    const rest = (list ?? []).filter((a) => a.id !== ask.id);
    return ask.status === "pending" || ask.sentTo.length > 0 ? [...rest, ask] : rest;
  });
  void qc.invalidateQueries({ queryKey: keys.talkAsks(orgId, channelId) });
}

/** `talk_ask.changed` (my own topic): a conversation's asks changed, so its list is read again. */
export function applyTalkAskEvent(qc: QC, orgId: string, event: { type: string; channelId?: unknown }) {
  if (event.type === "talk_ask.changed" && typeof event.channelId === "string")
    void qc.invalidateQueries({ queryKey: keys.talkAsks(orgId, event.channelId) });
}

/** Where I put the tools at the top of my sidebar in this workspace (only the ones I moved). */
export const sidebarItemsQuery = (api: ApiClient, orgId: string) =>
  queryOptions({
    queryKey: keys.sidebarItems(orgId),
    queryFn: () => api.orgs.sidebarItems(orgId),
    staleTime: 60_000,
  });

export const useSidebarItems = (orgId: string) => useQuery(sidebarItemsQuery(useApi(), orgId));

/**
 * Moves one tool, or with `null` puts every tool back on its default: the sidebar changes at once and goes back if the
 * server refuses. The server keeps my other choices as it has them, so one made on another device stays, and answers
 * with every choice it keeps. The requests go one at a time, so the last answer is what stays (`onMutate` still runs
 * at once for one that waits its turn). A tool put where the workspace's mode has it by default (`personal`, ADR
 * 0158) is no choice: it is dropped, and follows the mode from then on.
 */
export function useSetSidebarItem(orgId: string, personal = false) {
  const api = useApi();
  const qc = useQueryClient();
  const mutationKey = ["sidebar-items", orgId];
  return useMutation({
    mutationKey,
    scope: { id: `sidebar-items:${orgId}` },
    mutationFn: (move: { item: SidebarItem; place: SidebarPlace } | null) =>
      move
        ? api.orgs.setSidebarItem(
            orgId,
            move.item,
            move.place === sidebarDefaults(personal)[move.item] ? null : move.place,
          )
        : api.orgs.setSidebarItems(orgId, {}),
    onMutate: async (move) => {
      await qc.cancelQueries({ queryKey: keys.sidebarItems(orgId) });
      const before = qc.getQueryData<SidebarItems>(keys.sidebarItems(orgId));
      qc.setQueryData<SidebarItems>(keys.sidebarItems(orgId), (items) =>
        move ? withSidebarPlace(items, move.item, move.place, personal) : {},
      );
      return { before };
    },
    onError: (_error, _move, context) => {
      // A later choice still on its way answers with every choice the server keeps: its answer decides.
      if (qc.isMutating({ mutationKey }) > 1) return;
      qc.setQueryData(keys.sidebarItems(orgId), context?.before);
      // `before` can hold an earlier choice the server refused as well: it says what stays.
      void qc.invalidateQueries({ queryKey: keys.sidebarItems(orgId) });
    },
    // A later choice still on its way keeps the screen until its own answer.
    onSuccess: (items) => {
      if (qc.isMutating({ mutationKey }) <= 1) qc.setQueryData(keys.sidebarItems(orgId), items);
    },
  });
}

/**
 * A sidebar order's cache, per mode: the server answers an order never saved with the default of the workspace's mode
 * (ADR 0159), so a workspace that changes mode reads it again at once.
 */
const sidebarOrderKey = (orgId: string, personal: boolean) =>
  [...keys.sidebarOrder(orgId), personal ? "personal" : "team"] as const;
const sidebarToolOrderKey = (orgId: string, personal: boolean) =>
  [...keys.sidebarToolOrder(orgId), personal ? "personal" : "team"] as const;

/** The sidebar's sections in my order in this workspace (the default of its mode until it loads). */
export const useSidebarOrder = (orgId: string, personal = false): SidebarSection[] => {
  const api = useApi();
  return (
    useQuery({
      queryKey: sidebarOrderKey(orgId, personal),
      queryFn: () => api.orgs.sidebarOrder(orgId),
      staleTime: 60_000,
    }).data ?? [...sidebarSections(personal)]
  );
};

/** Saves my section order (`null`: the default): the sidebar changes at once and goes back if the server refuses. */
export function useSetSidebarOrder(orgId: string, personal = false) {
  const api = useApi();
  const qc = useQueryClient();
  const key = sidebarOrderKey(orgId, personal);
  return useMutation({
    scope: { id: `sidebar-order:${orgId}` },
    mutationFn: (order: SidebarSection[] | null) => api.orgs.setSidebarOrder(orgId, order),
    onMutate: async (order) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<SidebarSection[]>(key);
      qc.setQueryData<SidebarSection[]>(key, order ?? [...sidebarSections(personal)]);
      return { before };
    },
    onError: (_error, _order, context) => qc.setQueryData(key, context?.before),
    onSuccess: (order) => qc.setQueryData(key, order),
  });
}

/**
 * How my sidebar shows the agents, and what I pinned, in this workspace. `enabled` false:
 * only what is already read, nothing asked (a list of options that has no row for it).
 */
export const useSidebarViewQuery = (orgId: string, enabled = true) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.sidebarView(orgId),
    queryFn: bootFirst("sidebarView", orgId, () => api.orgs.sidebarView(orgId)),
    staleTime: 60_000,
    refetchOnMount: unlessBooting,
    enabled,
  });
};

export const useSidebarView = (orgId: string, enabled = true): SidebarView =>
  useSidebarViewQuery(orgId, enabled).data ?? SIDEBAR_VIEW_DEFAULT;

/**
 * Changes my sidebar view: the sidebar changes at once and what changed goes to the server, one request at a time, so
 * the last change is what stays. Each change starts from the latest view on screen, so two quick ones never undo each
 * other; a refusal brings back what the server keeps. The parts I didn't touch aren't sent: this window's copy of them
 * may be older than what I changed on another device.
 */
export function useSetSidebarView(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const key = keys.sidebarView(orgId);
  const mutationKey = ["sidebar-view", orgId];
  const save = useMutation({
    mutationKey,
    scope: { id: `sidebar-view:${orgId}` },
    mutationFn: (view: SidebarView) => api.orgs.setSidebarView(orgId, view),
    onError: () => {
      if (qc.isMutating({ mutationKey }) > 1) return;
      void qc.invalidateQueries({ queryKey: key });
    },
    onSuccess: (view) => {
      if (qc.isMutating({ mutationKey }) <= 1) qc.setQueryData(key, view);
    },
  });
  return (change: (now: SidebarView) => SidebarView) => {
    void qc.cancelQueries({ queryKey: key });
    const now = qc.getQueryData<SidebarView>(key) ?? SIDEBAR_VIEW_DEFAULT;
    const next = change(now);
    qc.setQueryData(key, next);
    const changed = Object.entries(next).filter(([part, value]) => value !== now[part as keyof SidebarView]);
    // Servers of before the other parts ask for these two in every save.
    save.mutate({ agentSort: next.agentSort, pins: next.pins, ...Object.fromEntries(changed) });
  };
}

/** How I look at Tarefas in this workspace (the default until it loads, or when it can't). */
export const useIssuesView = (orgId: string) => {
  const api = useApi();
  return useQuery({
    queryKey: keys.issuesView(orgId),
    // Whole even from a server of before a part of it.
    queryFn: async () => withIssuesView(await api.orgs.issuesView(orgId), {}),
    staleTime: 60_000,
  });
};

/**
 * Changes how I look at Tarefas (`null`: back to the default): the screen changes at once and the whole view goes to
 * the server, one request at a time, so the last change is what stays. Each change starts from the screen's latest
 * view, so two quick ones never undo each other; a refusal brings back what the server keeps.
 */
export function useSetIssuesView(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const key = keys.issuesView(orgId);
  const mutationKey = ["issues-view", orgId];
  const save = useMutation({
    mutationKey,
    scope: { id: `issues-view:${orgId}` },
    mutationFn: (view: IssuesView) => api.orgs.setIssuesView(orgId, view),
    onError: () => {
      if (qc.isMutating({ mutationKey }) > 1) return;
      void qc.invalidateQueries({ queryKey: key });
    },
    // A later change still on its way keeps the screen until its own answer.
    onSuccess: (view) => {
      if (qc.isMutating({ mutationKey }) <= 1) qc.setQueryData(key, view);
    },
  });
  return (change: IssuesViewChange | null) => {
    void qc.cancelQueries({ queryKey: key });
    const now = qc.getQueryData<IssuesView>(key) ?? ISSUES_VIEW_DEFAULT;
    const next = withIssuesView(change ? now : ISSUES_VIEW_DEFAULT, change ?? {});
    qc.setQueryData(key, next);
    save.mutate(next);
  };
}

/**
 * The sidebar's tools in my order in this workspace (the default of its mode until it loads); a tool the app gained
 * since the order was saved goes at its end, as the server's `sidebarToolOrderOf` does.
 */
export const useSidebarToolOrder = (orgId: string, personal = false): SidebarItem[] => {
  const api = useApi();
  const saved = useQuery({
    queryKey: sidebarToolOrderKey(orgId, personal),
    queryFn: () => api.orgs.sidebarToolOrder(orgId),
    staleTime: 60_000,
  }).data;
  return knownToolOrder(saved ?? [], personal);
};

/** Saves my order of the tools (`null`: the default): the sidebar changes at once and goes back if the server refuses. */
export function useSetSidebarToolOrder(orgId: string, personal = false) {
  const api = useApi();
  const qc = useQueryClient();
  const key = sidebarToolOrderKey(orgId, personal);
  return useMutation({
    scope: { id: `sidebar-tool-order:${orgId}` },
    mutationFn: (order: SidebarItem[] | null) => api.orgs.setSidebarToolOrder(orgId, order),
    onMutate: async (order) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<SidebarItem[]>(key);
      qc.setQueryData<SidebarItem[]>(key, order ?? [...sidebarItemOrder(personal)]);
      return { before };
    },
    onError: (_error, _order, context) => qc.setQueryData(key, context?.before),
    onSuccess: (order) => qc.setQueryData(key, order),
  });
}

const listCaches = (qc: QC, orgId: string) =>
  qc.getQueriesData<NotificationPages>({ queryKey: [...keys.notifications(orgId), "list"] });

const knownNotification = (qc: QC, orgId: string, id: string) => {
  for (const [, data] of listCaches(qc, orgId)) {
    const hit = allItems(data).find((n) => n.id === id);
    if (hit) return hit;
  }
  return undefined;
};

/** The badge follows one item's change (read, done, snoozed, new) until the server's numbers arrive. */
function moveCount(qc: QC, orgId: string, before: AppNotification | undefined, after: AppNotification | undefined) {
  const delta = (f: "unread" | "waiting") =>
    (after && matchesFilter(after, f) ? 1 : 0) - (before && matchesFilter(before, f) ? 1 : 0);
  qc.setQueryData<NotificationCount>(keys.notificationCount(orgId), (c) =>
    c ? { unread: Math.max(0, c.unread + delta("unread")), waiting: Math.max(0, c.waiting + delta("waiting")) } : c,
  );
}

/** A fresh notification (event, server answer or my optimistic change) in every loaded list and the badge. */
export function cacheNotification(qc: QC, orgId: string, item: AppNotification) {
  const before = knownNotification(qc, orgId, item.id);
  for (const [key, data] of listCaches(qc, orgId)) {
    if (!data) continue;
    const filter = key[4] as NotificationFilter;
    qc.setQueryData<NotificationPages>(key, upsertInPages(data, filter, item, before));
  }
  moveCount(qc, orgId, before, item);
}

/** Resolved on its own (question answered, approval decided, turn passed): out of every list. */
/**
 * Takes a notification out of every list. `keepDone`: the `notification.removed` event says only that it left the
 * inbox, so "Concluídas" keeps it; a drop the page asks for (answered, passed) takes it from there too.
 */
export function dropNotification(qc: QC, orgId: string, id: string, keepDone = false) {
  const before = knownNotification(qc, orgId, id);
  for (const [key, data] of listCaches(qc, orgId)) {
    if (data && !(keepDone && key[4] === "done"))
      qc.setQueryData<NotificationPages>(key, removeFromPages(data, id, before));
  }
  moveCount(qc, orgId, before, undefined);
}

/** `notification.upserted` / `removed` / `counts` (user scope). */
export function applyNotificationEvent(qc: QC, orgId: string, event: NotificationEvent) {
  if (event.type === "notification.upserted" && event.notification.kind === "join_request")
    void qc.invalidateQueries({ queryKey: keys.joinRequests(orgId) });
  const threadsBadge = keys.unreadThreads(orgId);
  if (
    event.type === "notification.upserted" &&
    event.notification.kind === "agent_question" &&
    event.notification.source.threadId
  )
    void qc.invalidateQueries({ queryKey: threadsBadge });
  // A removal carries only an id. If the badge has a waiting thread or is loading, read it after the burst.
  if (
    event.type === "notification.removed" &&
    ((qc.getQueryData<UnreadThreads>(threadsBadge)?.waiting ?? 0) > 0 || qc.isFetching({ queryKey: threadsBadge }) > 0)
  )
    readOncePerBurst(`${orgId}:threads-badge`, () => void qc.invalidateQueries({ queryKey: threadsBadge }));
  // What waits on me changes with a waiting row coming or any row leaving (a count alone says nothing new).
  // `cancelRefetch: false`: "Concluir todas" sends one event per row, all after its single update, so the fetch already
  // under way serves the whole burst.
  if (event.type === "notification.removed" || (event.type === "notification.upserted" && event.notification.waiting))
    void qc.invalidateQueries({ queryKey: keys.waiting(orgId) }, { cancelRefetch: false });
  if (event.type === "notification.upserted") cacheNotification(qc, orgId, event.notification);
  else if (event.type === "notification.removed") {
    dropNotification(qc, orgId, event.id, true);
    // Marked done on another device: "Concluídas" gains it (one auto-resolved changes nothing there).
    void qc.invalidateQueries({ queryKey: keys.notificationList(orgId, "done") }, { cancelRefetch: false });
  } else {
    const count = { unread: event.unread, waiting: event.waiting };
    qc.setQueryData<NotificationCount>(keys.notificationCount(orgId), count);
    for (const [key, data] of listCaches(qc, orgId))
      if (data) qc.setQueryData<NotificationPages>(key, withServerCounts(data, count.unread, count.waiting));
  }
}

export const isNotificationEvent = (e: { type: string }): e is NotificationEvent =>
  e.type === "notification.upserted" || e.type === "notification.removed" || e.type === "notification.counts";

export type NotificationAction =
  | { type: "read"; item: AppNotification; read: boolean }
  | { type: "done"; item: AppNotification; done: boolean }
  /** `until: null` undoes a snooze ("Desfazer"). */
  | { type: "snooze"; item: AppNotification; until: string | null }
  | { type: "readAll"; filter: NotificationFilter }
  /** Undo of "Marcar tudo como lido": the ids it changed. */
  | { type: "unreadMany"; ids: string[] }
  /** "Concluir todas" in a filter: what waits on me stays. */
  | { type: "doneAll"; filter: NotificationFilter }
  /** Undo of "Concluir todas": the ids it changed, back in the inbox. */
  | { type: "undoneMany"; ids: string[] };

/** The changed items as the server sent them, and the ids "Marcar tudo como lido" touched. */
export interface NotificationActionResult {
  items: AppNotification[];
  ids: string[];
}

/** What an action does to the items we have, for the optimistic copy. */
function notificationsAfter(qc: QC, orgId: string, action: NotificationAction, now: string): AppNotification[] {
  switch (action.type) {
    case "read":
      return [{ ...action.item, readAt: action.read ? (action.item.readAt ?? now) : null }];
    case "done":
      return [{ ...action.item, doneAt: action.done ? now : null }];
    case "snooze":
      return [{ ...action.item, snoozedUntil: action.until }];
    case "readAll": {
      const loaded = allItems(qc.getQueryData<NotificationPages>(keys.notificationList(orgId, action.filter)));
      return loaded.filter((n) => n.readAt === null).map((n) => ({ ...n, readAt: now }));
    }
    case "unreadMany":
      return action.ids.flatMap((id) => {
        const known = knownNotification(qc, orgId, id);
        return known ? [{ ...known, readAt: null }] : [];
      });
    case "doneAll": {
      const loaded = allItems(qc.getQueryData<NotificationPages>(keys.notificationList(orgId, action.filter)));
      return loaded.filter((n) => !n.waiting && n.doneAt === null).map((n) => ({ ...n, doneAt: now }));
    }
    case "undoneMany":
      return action.ids.flatMap((id) => {
        const known = knownNotification(qc, orgId, id);
        return known ? [{ ...known, doneAt: null }] : [];
      });
  }
}

const notificationActionKey = (orgId: string) => ["notificationAction", orgId] as const;

const isBulk = (action: NotificationAction | undefined) => action?.type === "doneAll" || action?.type === "undoneMany";

/**
 * "Concluir todas" or its undo under way, from any screen or row: the inbox's own actions wait for it (each row runs
 * its own mutation on the phone).
 */
export function useNotificationBulkPending(orgId: string) {
  const pending = useIsMutating({
    mutationKey: notificationActionKey(orgId),
    predicate: (mutation) => isBulk(mutation.state.variables as NotificationAction | undefined),
  });
  return pending > 0;
}

/**
 * Read, Feito, Lembrar depois, Marcar tudo como lido (and their undo): the
 * lists and the badge change at once; a refusal puts them back.
 */
export function useNotificationAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationKey: notificationActionKey(orgId),
    mutationFn: async (action: NotificationAction): Promise<NotificationActionResult> => {
      switch (action.type) {
        case "read":
          return { items: [await api.notifications.read(orgId, action.item.id, action.read)], ids: [action.item.id] };
        case "done":
          return { items: [await api.notifications.done(orgId, action.item.id, action.done)], ids: [action.item.id] };
        case "snooze":
          return {
            items: [await api.notifications.snooze(orgId, action.item.id, action.until)],
            ids: [action.item.id],
          };
        case "readAll":
          return { items: [], ids: (await api.notifications.readAll(orgId, action.filter)).ids };
        case "unreadMany":
          return {
            items: await Promise.all(action.ids.map((id) => api.notifications.read(orgId, id, false))),
            ids: action.ids,
          };
        case "doneAll":
          return { items: [], ids: (await api.notifications.doneAll(orgId, action.filter)).ids };
        case "undoneMany": {
          // One failure doesn't undo the rest: a row deleted meanwhile (its task or channel gone) is just gone, and
          // only when nothing came back does the undo fail.
          const settled = await Promise.allSettled(action.ids.map((id) => api.notifications.done(orgId, id, false)));
          const items = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
          const failed = settled.find((r) => r.status === "rejected" && !isGone(r.reason));
          if (!items.length && failed?.status === "rejected") throw failed.reason;
          return { items, ids: items.map((n) => n.id) };
        }
      }
    },
    onMutate: async (action) => {
      await qc.cancelQueries({ queryKey: keys.notifications(orgId) });
      const lists = listCaches(qc, orgId);
      const count = qc.getQueryData<NotificationCount>(keys.notificationCount(orgId));
      for (const item of notificationsAfter(qc, orgId, action, new Date().toISOString()))
        cacheNotification(qc, orgId, item);
      return { lists, count };
    },
    onError: (_error, _action, ctx) => {
      if (!ctx) return;
      for (const [key, data] of ctx.lists) qc.setQueryData(key, data);
      qc.setQueryData(keys.notificationCount(orgId), ctx.count);
    },
    onSuccess: (result) => {
      for (const item of result.items) cacheNotification(qc, orgId, item);
    },
    onSettled: (_r, _e, action) => {
      void qc.invalidateQueries({ queryKey: keys.notificationCount(orgId) });
      // A bulk action touches items beyond the loaded pages (and "Concluídas").
      if (action.type === "readAll" || action.type === "unreadMany" || isBulk(action))
        void qc.invalidateQueries({ queryKey: [...keys.notifications(orgId), "list"] });
    },
  });
}

/**
 * "Responder" in the inbox, through the endpoints that already exist: a
 * message (channel, thread or DM), an issue comment, or an answer to an agent's
 * question.
 */
export function useNotificationReply(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ target, text, choice }: { target: ReplyTarget; text: string; choice?: boolean }) => {
      switch (target.kind) {
        case "message": {
          // A failure of the server's own goes again by itself, with the same `clientId`: written once.
          const clientId = newClientId();
          const message = await withServerTries(() =>
            api.chat.post(orgId, target.channelId, {
              body: text,
              clientId,
              ...(target.threadId ? { threadId: target.threadId } : {}),
            }),
          );
          cacheMessage(qc, orgId, message);
          return { kind: "message" as const, message };
        }
        case "issue":
          await api.issues.comment(orgId, target.issueId, text);
          void qc.invalidateQueries({ queryKey: keys.issueActivity(orgId, target.issueId) });
          void qc.invalidateQueries({ queryKey: keys.issues(orgId) });
          return { kind: "issue" as const };
        case "question":
          return {
            kind: "question" as const,
            question: await api.questions.answer(orgId, target.questionId, choice ? { choice: text } : { text }),
          };
      }
    },
  });
}

// ── Phone app: read state, pins, following, working now, reminders ─────────────

/** The optional parts of the client (`ApiClient.pins`…): throws when this client lacks one. */
function part<
  K extends
    | "pins"
    | "threadFollows"
    | "reads"
    | "working"
    | "reminders"
    | "actions"
    | "agentPackages"
    | "actionCards"
    | "agentForYou"
    | "gifs"
    | "links",
>(api: ApiClient, name: K): NonNullable<ApiClient[K]> {
  const value = api[name];
  if (!value) throw new Error(`This API client has no ${name}`);
  return value as NonNullable<ApiClient[K]>;
}

/**
 * A read that didn't reach the server (the network dropped, the server restarting) goes again: nothing else would
 * send it until the conversation's next message, and its mark would stay meanwhile. A refusal is final.
 */
const retryRead = (count: number, error: unknown) => !(error instanceof ApiError && error.status < 500) && count < 3;

/** Replies heard in each conversation's threads since this app started, per query client (`useThreadActivity`). */
const threadActivity = new WeakMap<QueryClient, { counts: Map<string, number>; heard: Set<() => void> }>();

function threadActivityOf(qc: QueryClient) {
  const found = threadActivity.get(qc);
  if (found) return found;
  const made = { counts: new Map<string, number>(), heard: new Set<() => void>() };
  threadActivity.set(qc, made);
  return made;
}

/**
 * Changes each time a thread of this conversation gets a reply that counts as unread for me (the server tells only
 * a thread's followers and the people it mentions). Such a reply counts in the conversation's own mark too, and is
 * no new message of its timeline: the screen showing the conversation reads it again on this.
 */
export function useThreadActivity(orgId: string, channelId: string): number {
  const store = threadActivityOf(useQueryClient());
  const subscribe = useCallback(
    (heard: () => void) => {
      store.heard.add(heard);
      return () => void store.heard.delete(heard);
    },
    [store],
  );
  const read = () => store.counts.get(`${orgId}:${channelId}`) ?? 0;
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * Marks a channel or DM read now; the channel and DM lists show it with no unread at once, and the read's
 * `channel.read` on my own topic sets where it starts (`applyUnreadEvent`). Only a failed mark reads them again. The
 * threads' unread stays: reading a channel never reads its threads (`countUnreadThreads`).
 */
export function useMarkChannelRead(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    retry: retryRead,
    mutationFn: (channelId: string) => api.dms.markRead(orgId, channelId),
    onMutate: (channelId) => clearUnread(qc, orgId, channelId),
    onError: () => {
      void qc.invalidateQueries({ queryKey: keys.channels(orgId) });
      void qc.invalidateQueries({ queryKey: keys.dms(orgId) });
    },
  });
}

/**
 * "Marcar como não lida": the row looks unread at once (at least its newest message counts), then the lists read again
 * for the server's own count. A failure says why (the app's error toast).
 */
export function useMarkChannelUnread(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (channelId: string) => part(api, "reads").markUnread?.(orgId, channelId),
    onMutate: (channelId) => {
      patchList<Channel[]>(qc, keys.channels(orgId), (list) =>
        list?.map((c) => (c.id === channelId ? { ...c, unreadCount: Math.max(1, c.unreadCount ?? 0) } : c)),
      );
      patchList<DirectMessage[]>(qc, keys.dms(orgId), (list) =>
        list?.map((d) => (d.channelId === channelId ? { ...d, unread: Math.max(1, d.unread) } : d)),
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.channels(orgId) });
      void qc.invalidateQueries({ queryKey: keys.dms(orgId) });
    },
  });
}

/**
 * The right hand waves under its greeting on the person's first visit to its DM (ADR 0137 §6): decided once, as the
 * DM opens, and kept for the visit. That visit marks the DM read, even with nothing in it yet, so the next one, on
 * any device, has no wave.
 */
export function useRightHandWave(orgId: string, agentId: string): boolean {
  // Only its own DM's row: a message anywhere reads the DM list again, and the screen asking redrew with each.
  const pick = useCallback(
    (list: DirectMessage[]) => ({
      first: firstVisitOf(list, agentId),
      channelId: list.find((d) => d.with.type === "agent" && d.with.id === agentId)?.channelId,
    }),
    [agentId],
  );
  const dms = useQuery({ ...dmsQuery(useApi(), orgId), select: pick });
  const markRead = useMarkChannelRead(orgId).mutate;
  const first = dms.data?.first;
  const [wave, setWave] = useState(first);
  const channelId = dms.data?.channelId;
  useEffect(() => {
    if (first === undefined) return;
    setWave((w) => w ?? first);
    if (first && channelId) markRead(channelId);
  }, [first, channelId, markRead]);
  return wave === true;
}

/**
 * A DM just opened, from `dms.open`'s answer, in the cached DM list: its header and the search find it without the
 * list being read again. A list not loaded yet loads whole by itself.
 */
export function addDm(qc: QueryClient, orgId: string, dm: DirectMessage) {
  const key = keys.dms(orgId);
  const add = () =>
    qc.setQueryData<DirectMessage[]>(key, (list) =>
      list && !list.some((d) => d.channelId === dm.channelId) ? [...list, dm] : list,
    );
  add();
  // A read of the list already on its way (the sidebar's, started with the page) may have left before this DM
  // existed, and its answer would replace the list: once it lands, the DM goes in again, with no read of its own.
  void qc.refetchQueries({ queryKey: key, exact: true, fetchStatus: "fetching" }, { cancelRefetch: false }).then(add);
}

/**
 * A conversation shows nothing unread in the cached lists (read here or on another device), read up to `lastReadAt`
 * when the server said (`channel.read`). True when its last line came after that read: something there may be unread
 * still (a read moved back, "Marcar como não lida"), so its row keeps its count until the list reads again.
 */
function clearUnread(qc: QueryClient, orgId: string, channelId: string, lastReadAt?: string): boolean {
  let after = false;
  const past = (line: { id: string; createdAt: string } | null | undefined) =>
    Boolean(lastReadAt && line && landedAfter(line, Date.parse(lastReadAt)));
  patchList<Channel[]>(qc, keys.channels(orgId), (list) => {
    if (!list) return list;
    let changed = false;
    const next = list.map((c) => {
      if (c.id !== channelId) return c;
      const nextRead = lastReadAt ?? c.lastReadAt;
      if (past(c.lastMessage)) {
        after = true;
        if (nextRead === c.lastReadAt) return c;
        changed = true;
        return { ...c, lastReadAt: nextRead };
      }
      if ((c.unreadCount ?? 0) === 0 && (c.mentionCount ?? 0) === 0 && nextRead === c.lastReadAt) return c;
      changed = true;
      return { ...c, unreadCount: 0, mentionCount: 0, ...(lastReadAt ? { lastReadAt } : {}) };
    });
    return changed ? next : list;
  });
  patchList<DirectMessage[]>(qc, keys.dms(orgId), (list) => {
    if (!list) return list;
    let changed = false;
    const next = list.map((d) => {
      if (d.channelId !== channelId) return d;
      const nextRead = lastReadAt ?? d.lastReadAt;
      const nextEver = lastReadAt ? true : d.everRead;
      if (past(d.lastMessage)) {
        after = true;
        if (nextRead === d.lastReadAt && nextEver === d.everRead) return d;
        changed = true;
        return { ...d, ...(lastReadAt ? { lastReadAt, everRead: true } : {}) };
      }
      if ((d.unread ?? 0) === 0 && nextRead === d.lastReadAt && nextEver === d.everRead) return d;
      changed = true;
      return { ...d, unread: 0, ...(lastReadAt ? { lastReadAt, everRead: true } : {}) };
    });
    return changed ? next : list;
  });
  return after;
}

/**
 * A cached list changed from what an event said, keeping the age of its last read: what the event didn't carry (a
 * channel made, a name changed) still reads again on its schedule (`staleTime`, a tab shown again).
 */
function patchList<T>(qc: QueryClient, queryKey: readonly unknown[], update: (list: T | undefined) => T | undefined) {
  qc.setQueryData<T>(queryKey, update, { updatedAt: qc.getQueryState(queryKey)?.dataUpdatedAt });
}

/** The messages `patchConversationRow` put in a list, so a notice about one reads nothing again. */
const patchedLines = new BoundedMap<string, true>(500);

/** How long after a list's read a message heard may already be counted in it, when its line can't tell. */
const LIST_READ_OVERLAP_MS = 5000;

/**
 * A new message's line (`channel.activity`'s `message`) into the cached list, so the list isn't read again for it:
 * the row's last line and its unread (and mention) count. False when the list reads again instead: an older server
 * sent no line, the conversation isn't in the list, or a read of the list on its way, or one just in, may hold the
 * message already.
 */
function patchConversationRow(
  qc: QueryClient,
  orgId: string,
  e: Extract<UnreadEvent, { type: "channel.activity" }>,
): boolean {
  const line = e.message;
  if (!line) return false;
  const queryKey = e.dm ? keys.dms(orgId) : keys.channels(orgId);
  // A read on its way may have left before the message.
  if (qc.isFetching({ queryKey }) > 0) return false;
  const state = qc.getQueryState(queryKey);
  // Not loaded: it loads whole when shown.
  if (state?.data === undefined) return true;
  // A channel's last line is a top-level message; a DM's, any.
  const last = e.dm || e.threadId === null ? line.last : undefined;
  const fresh = Date.now() - state.dataUpdatedAt < LIST_READ_OVERLAP_MS;
  const result = { patched: null as boolean | null };
  /** The row with the message in it: as it is when its read already holds it, unless that can't be told. */
  const apply = <R extends { lastMessage?: { id: string; createdAt: string } | null; lastReadAt?: string | null }>(
    row: R,
    patch: (unread: boolean, top: boolean) => R,
  ): R => {
    const shown = row.lastMessage;
    // Read after the message was posted: it holds it. Ids are UUIDv7 in post order, whatever the place: an agent's
    // reply keeps a place before what was posted while it was written (`PLACE_KEPT_MS`), so places can't tell.
    if (shown && (shown.id === line.id || postedAtOf(shown.id) > postedAtOf(line.id))) {
      result.patched = true;
      return row;
    }
    // Its line goes on top: the read didn't hold it, or it would show it.
    const top = last !== undefined && !(shown && shown.createdAt > line.createdAt);
    // A read that just came in may count it or not, and no line tells: the list reads again.
    if (!top && fresh) {
      result.patched = false;
      return row;
    }
    result.patched = true;
    // Already read past it (its `channel.read` heard first): nothing unread, as the server counts (`landedAfterSql`).
    return patch(line.counts && !(row.lastReadAt && !landedAfter(line, Date.parse(row.lastReadAt))), top);
  };
  if (e.dm) {
    patchList<DirectMessage[]>(qc, queryKey, (list) =>
      list?.map((d) =>
        d.channelId !== e.channelId
          ? d
          : apply(d, (unread, top) => ({
              ...d,
              unread: d.unread + (unread ? 1 : 0),
              ...(last && top
                ? {
                    lastMessage: {
                      id: line.id,
                      ...(e.threadId && { threadId: e.threadId }),
                      body: last.body,
                      meta: last.meta,
                      mediaKind: last.mediaKind,
                      createdAt: line.createdAt,
                      authorType: last.authorType,
                      // Whether it is mine is the reader's to tell (`mine` comes from the server's read).
                      authorId: last.authorId,
                    },
                  }
                : {}),
            })),
      ),
    );
  } else {
    const cap = (n: number) => Math.min(n, MAX_CHANNEL_UNREAD);
    patchList<Channel[]>(qc, queryKey, (list) =>
      list?.map((c) =>
        c.id !== e.channelId || !c.isMember
          ? c
          : apply(c, (unread, top) => ({
              ...c,
              unreadCount: cap((c.unreadCount ?? 0) + (unread ? 1 : 0)),
              // A reply reaches me only in a thread I follow or one that names me (`activityAudience`): it's for me.
              mentionCount: cap((c.mentionCount ?? 0) + (unread && (e.mentioned || e.threadId !== null) ? 1 : 0)),
              ...(last && top
                ? {
                    lastMessage: {
                      id: line.id,
                      authorType: last.authorType,
                      authorId: last.authorId,
                      // The rows name the author from the directory.
                      authorName: null,
                      preview: last.preview,
                      meta: last.meta,
                      mediaKind: last.mediaKind,
                      createdAt: line.createdAt,
                    },
                  }
                : {}),
            })),
      ),
    );
  }
  if (result.patched) patchedLines.set(line.id, true);
  return result.patched === true;
}

/** Mutes or unmutes a channel for me: it never looks unread while muted (a mention of me still counts). */
export function useMuteChannel(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ channelId, muted }: { channelId: string; muted: boolean }) =>
      part(api, "reads").mute(orgId, channelId, muted),
    onMutate: ({ channelId, muted }) => setMuted(qc, orgId, channelId, muted),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.channels(orgId) }),
  });
}

function setMuted(qc: QueryClient, orgId: string, channelId: string, muted: boolean) {
  qc.setQueryData<Channel[]>(keys.channels(orgId), (list) =>
    list?.map((c) => (c.id === channelId ? { ...c, muted } : c)),
  );
}

/** Marks a thread's replies read now (the thread open at its end); its unread and the Threads mark follow. */
export function useMarkThreadRead(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    retry: retryRead,
    // A client without reads (a test's fake) has nothing to mark.
    mutationFn: async (threadId: string) => api.reads?.markThreadRead(orgId, threadId),
    onMutate: (threadId) => clearThreadUnread(qc, orgId, threadId),
    onSettled: () => refreshThreadUnread(qc, orgId),
  });
}

/**
 * "Marcar tudo como lido" on Threads: every row's unread, the Threads mark and the Tasks one clear at once, then
 * everything that
 * counts a thread's replies reads again. A failure says why (the app's error toast) and the reads bring the counts back.
 */
export function useMarkAllThreadsRead(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => part(api, "reads").markAllThreadsRead?.(orgId) ?? 0,
    onMutate: () => {
      // Reading every thread answers nothing that waits on me: only the dot goes.
      qc.setQueryData<UnreadThreads>(keys.unreadThreads(orgId), (n) => (n === undefined ? n : { ...n, count: 0 }));
      qc.setQueryData<UnreadTask[]>(keys.unreadTasks(orgId), (list) => (list ? [] : list));
      qc.setQueriesData<InfiniteData<ThreadPage>>({ queryKey: [...keys.threads(orgId), "list"] }, (data) =>
        data
          ? { ...data, pages: data.pages.map((p) => ({ ...p, threads: p.threads.map((t) => ({ ...t, unread: 0 })) })) }
          : data,
      );
    },
    onSettled: () => refreshThreadUnread(qc, orgId),
  });
}

function clearThreadUnread(qc: QueryClient, orgId: string, threadId: string) {
  qc.setQueryData<ThreadInfo>(keys.threadInfo(orgId, threadId), (t) => (t ? { ...t, unread: 0 } : t));
}

/** Longer than the server's `thread.read` takes to come back to the app that marked the thread read. */
export const THREAD_READ_REFRESH_MS = 150;

/**
 * The thread lists, the Threads mark, the channels and DMs (a thread's replies count there too) and the tasks read
 * again. Asked for twice by one reading of a thread, by its answer and by its `thread.read` on my own topic: one round
 * serves both.
 */
function refreshThreadUnread(qc: QueryClient, orgId: string) {
  readOncePerBurst(
    `${orgId}:thread-read`,
    () => {
      void qc.invalidateQueries({ queryKey: keys.threads(orgId), predicate: (q) => q.queryKey[3] !== "one" });
      void qc.invalidateQueries({ queryKey: keys.channels(orgId), exact: true });
      void qc.invalidateQueries({ queryKey: keys.dms(orgId) });
      void qc.invalidateQueries({ queryKey: keys.unreadTasks(orgId) });
      void qc.invalidateQueries({ queryKey: keys.unreadFiles(orgId) });
    },
    THREAD_READ_REFRESH_MS,
  );
}

/**
 * The Threads entry's marks: how many threads I follow have a reply I haven't read, and how many wait on me; read again
 * with the thread lists (`keys.threads`).
 */
export function useUnreadThreads(orgId: string) {
  const api = useApi();
  return useQuery({
    queryKey: keys.unreadThreads(orgId),
    queryFn: bootFirst("unreadThreads", orgId, () => part(api, "reads").unreadThreads(orgId)),
    enabled: Boolean(api.reads),
    staleTime: 30_000,
    refetchOnMount: unlessBooting,
  });
}

/**
 * The tasks whose conversation has a reply I haven't read (ADR 0145), with the ones that mention me. Under the tasks'
 * key, so whatever reads the boards again reads it too; a notice about a task and my reads refresh it as well.
 */
export function useUnreadTasks(orgId: string) {
  const api = useApi();
  return useQuery({
    queryKey: keys.unreadTasks(orgId),
    queryFn: () => api.reads?.unreadTasks?.(orgId) ?? Promise.resolve([]),
    enabled: Boolean(api.reads?.unreadTasks),
    staleTime: 30_000,
  });
}

/** One task's unread replies and mentions of me in its conversation; none: zeros. */
export function useTaskUnread(orgId: string, issueId: string) {
  const found = useUnreadTasks(orgId).data?.find((u) => u.issueId === issueId);
  return { unread: found?.unread ?? 0, mentions: found?.mentions ?? 0 };
}

/**
 * Where I was, on any device, newest first (`GET …/recents`): read again whenever the app comes back to the front, the
 * moment someone who moved between devices looks for it. `enabled`: only while something shows it (⌘K open).
 */
export function useRecents(orgId: string, enabled = true) {
  const api = useApi();
  return useQuery({
    ...recentsQuery(api, orgId),
    enabled: enabled && Boolean(api.recents),
    refetchOnWindowFocus: true,
  });
}

/** `useRecents`'s query, also for where the web opens a workspace (`ensureQueryData`). Live by `place.visited`. */
export const recentsQuery = (api: ApiClient, orgId: string) =>
  queryOptions({
    queryKey: keys.recents(orgId),
    queryFn: () => api.recents?.list(orgId) ?? Promise.resolve([]),
    staleTime: 15_000,
  });

/**
 * The live files whose conversation has a reply I haven't read (ADR 0199), with the ones that mention me. Under the
 * Drive's key, so whatever reads the Drive again reads it too; a notice about a file and my reads refresh it as well.
 */
export function useUnreadFiles(orgId: string) {
  const api = useApi();
  return useQuery({
    queryKey: keys.unreadFiles(orgId),
    queryFn: () => api.reads?.unreadFiles?.(orgId) ?? Promise.resolve([]),
    enabled: Boolean(api.reads?.unreadFiles),
    staleTime: 30_000,
  });
}

/** One live file's unread replies and mentions of me in its conversation (its "Conversation" toggle); none: zeros. */
export function useFileUnread(orgId: string, artifactId: string) {
  const found = useUnreadFiles(orgId).data?.find((u) => u.artifactId === artifactId);
  return { unread: found?.unread ?? 0, mentions: found?.mentions ?? 0 };
}

/**
 * The Tarefas entry's marks, as a channel's: how many tasks have a reply I haven't read in their conversation (it goes
 * bold) and every mention of me there not read yet (its red number).
 */
export function useTasksUnread(orgId: string) {
  const list = useUnreadTasks(orgId).data ?? [];
  return {
    unread: list.filter((u) => u.unread > 0).length,
    mentions: list.reduce((n, u) => n + u.mentions, 0),
  };
}

/**
 * How long `channel.activity` waits for more before a list reads again: a burst of messages (an agent's steps) is one
 * read per client, however many members hear it.
 */
export const UNREAD_REFRESH_MS = 2000;
/** And up to this much more, at random: every member hears the same message, and their reads must not land at once. */
export const UNREAD_SPREAD_MS = 3000;
const activityTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** Runs `read` once, `wait` after the first call for `key`; calls meanwhile join it. */
function readOncePerBurst(key: string, read: () => void, wait = UNREAD_REFRESH_MS + Math.random() * UNREAD_SPREAD_MS) {
  if (activityTimers.has(key)) return;
  activityTimers.set(
    key,
    setTimeout(() => {
      activityTimers.delete(key);
      read();
    }, wait),
  );
}

/**
 * The conversation lists (their last lines and unread counts) read again once per burst, joined with the reads my own
 * topic's `channel.activity` asks for (`applyUnreadEvent`): an open conversation read both lists at once for each of
 * its messages, and everything drawn from them (the tab bar, the home, every conversation open) drew again each time.
 */
export function readConversationListsOncePerBurst(qc: QueryClient, orgId: string) {
  readOncePerBurst(`${orgId}:dms`, () => void qc.invalidateQueries({ queryKey: keys.dms(orgId) }));
  readOncePerBurst(
    `${orgId}:channels`,
    () => void qc.invalidateQueries({ queryKey: keys.channels(orgId), exact: true }),
  );
}

/**
 * The conversation lists read now (news of a DM or a mention shows at once; a read under way serves it). A read that
 * starts here comes after every `channel.activity` heard so far, so the burst read those asked for is dropped; with a
 * read already under way (it may predate them) the burst read stays.
 */
export function readConversationListsNow(qc: QueryClient, orgId: string, messageId?: string) {
  // Its message's line is in the lists already (its `channel.activity` came first).
  if (messageId && patchedLines.has(messageId)) return;
  for (const [list, queryKey] of [
    ["dms", keys.dms(orgId)],
    ["channels", keys.channels(orgId)],
  ] as const) {
    const underWay = qc.isFetching({ queryKey }) > 0;
    void qc.invalidateQueries({ queryKey, exact: true }, { cancelRefetch: false });
    const timer = activityTimers.get(`${orgId}:${list}`);
    if (underWay || timer === undefined) continue;
    clearTimeout(timer);
    activityTimers.delete(`${orgId}:${list}`);
  }
}

/**
 * A task changed, a reply in its conversation too (ADR 0145): the boards on screen read again, once per burst. A
 * notice about a live file's conversation (ADR 0199) refreshes the file's unread marks and its page's conversation.
 */
export function applyIssueEvent(qc: QueryClient, orgId: string, event: { type: string }) {
  if (
    event.type === "issue.created" ||
    event.type === "issue.updated" ||
    event.type === "issue.deleted" ||
    event.type === "issue.audience"
  )
    readOncePerBurst(`${orgId}:issues`, () => void qc.invalidateQueries({ queryKey: keys.issues(orgId) }));
  // A task's conversation has no members to hear `channel.activity`: a notice about the task is my news of it.
  else if (event.type === "notification.upserted" && taskNoticeOf(event))
    readOncePerBurst(`${orgId}:unread-tasks`, () => void qc.invalidateQueries({ queryKey: keys.unreadTasks(orgId) }));
  // So has a live file's (ADR 0199): a notice about the file refreshes its unread marks and its conversation's line.
  else if (event.type === "notification.upserted") {
    const fileId = fileNoticeOf(event);
    if (!fileId) return;
    readOncePerBurst(`${orgId}:unread-files`, () => void qc.invalidateQueries({ queryKey: keys.unreadFiles(orgId) }));
    readOncePerBurst(
      `${orgId}:file:${fileId}`,
      () => void qc.invalidateQueries({ queryKey: keys.artifact(orgId, fileId), exact: true }),
    );
  }
}

const taskNoticeOf = (event: { type: string }) =>
  Boolean((event as { notification?: { source?: { issueId?: unknown } } }).notification?.source?.issueId);

const fileNoticeOf = (event: { type: string }) => {
  const id = (event as { notification?: { source?: { artifactId?: unknown } } }).notification?.source?.artifactId;
  return typeof id === "string" ? id : null;
};

/**
 * My own topic's unread marks, on the web and the phone: a message in a conversation I'm in has its list read again
 * (the DMs or the channels; a thread's reply, which the server sends only to its followers, the threads too), once
 * per burst; a read or a mute from any of my devices shows at once.
 */
export function applyUnreadEvent(qc: QueryClient, orgId: string, event: { type: string }) {
  const e = event as UnreadEvent;
  if (e.type === "channel.activity") {
    // Said where no screen of this app listens (a list loaded ahead, on hover or at start, counts as fresh): that
    // conversation reads again when it is shown.
    if (!openScreens.get(qc)?.has(`${orgId}:${e.channelId}`))
      void qc.invalidateQueries({ queryKey: ["org", orgId, "channel", e.channelId], refetchType: "none" });
    // Its line goes into the list's row; without one (or when the list can't tell), the list reads once per burst.
    if (!patchConversationRow(qc, orgId, e)) {
      if (e.dm) readOncePerBurst(`${orgId}:dms`, () => void qc.invalidateQueries({ queryKey: keys.dms(orgId) }));
      else
        readOncePerBurst(
          `${orgId}:channels`,
          () => void qc.invalidateQueries({ queryKey: keys.channels(orgId), exact: true }),
        );
    }
    if (e.threadId) {
      const store = threadActivityOf(qc);
      const key = `${orgId}:${e.channelId}`;
      store.counts.set(key, (store.counts.get(key) ?? 0) + 1);
      for (const heard of store.heard) heard();
      readOncePerBurst(
        `${orgId}:threads`,
        () => void qc.invalidateQueries({ queryKey: keys.threads(orgId), predicate: (q) => q.queryKey[3] !== "one" }),
      );
    }
  } else if (e.type === "channel.read") {
    // The rows show it at once, read up to the server's moment (each message of a conversation open here marks it
    // read, and that read comes back here too): the lists read again only when that can't be the whole truth, with a
    // read of them on its way that may predate this one, or a last line that came after the read.
    const after = clearUnread(qc, orgId, e.channelId, e.lastReadAt);
    for (const queryKey of [keys.channels(orgId), keys.dms(orgId)])
      if (after || qc.isFetching({ queryKey, exact: true }) > 0) void qc.invalidateQueries({ queryKey, exact: true });
  } else if (e.type === "channel.muted") setMuted(qc, orgId, e.channelId, e.muted);
  else if (e.type === "chat.prefs") putChatPrefs(qc, orgId, e.chatPrefs);
  else if (e.type === "thread.read") {
    clearThreadUnread(qc, orgId, e.threadId);
    refreshThreadUnread(qc, orgId);
  } else if (e.type === "surface_link.changed") void qc.invalidateQueries({ queryKey: keys.surfaceLinks });
  else if (e.type === "place.visited")
    readOncePerBurst(`${orgId}:recents`, () => void qc.invalidateQueries({ queryKey: keys.recents(orgId) }));
}

/**
 * The returns agents set in a conversation, still to come, the soonest first (ADR 0037): the bar above the composer
 * holds them. Live: a `follow_up` line's `message.created` refreshes it (`isReturnLine`).
 */
export const followUpsQuery = (api: ApiClient, orgId: string, channelId: string) =>
  queryOptions({
    queryKey: keys.followUps(orgId, channelId),
    queryFn: () => api.chat.followUps(orgId, channelId),
    staleTime: 30_000,
  });

export function useFollowUps(orgId: string, channelId: string, enabled = true) {
  const api = useApi();
  return useQuery({ ...followUpsQuery(api, orgId, channelId), enabled });
}

/**
 * Cancels a return: it leaves the conversation's list at once (also when it had already come or gone: there is nothing
 * left to cancel), then the lists read again.
 */
export function useCancelFollowUp(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const drop = (channelId: string, messageId: string) =>
    qc.setQueryData<PendingReturn[]>(keys.followUps(orgId, channelId), (old) =>
      old?.filter((r) => r.messageId !== messageId),
    );
  return useMutation({
    mutationFn: async ({ messageId }: { channelId: string; messageId: string }) => {
      try {
        await api.chat.cancelFollowUp(orgId, messageId);
      } catch (error) {
        if (!(error instanceof ApiError && (error.status === 404 || error.status === 409))) throw error;
      }
    },
    // Gone at once; a refusal other than "already gone" brings it back.
    ...optimistic(qc, ({ channelId, messageId }: { channelId: string; messageId: string }) => [
      edit<PendingReturn[]>(keys.followUps(orgId, channelId), (old) => old.filter((r) => r.messageId !== messageId)),
    ]),
    // A read that landed meanwhile may hold it again.
    onSuccess: (_done, { channelId, messageId }) => drop(channelId, messageId),
    onSettled: (_done, _error, { channelId }) => {
      void qc.invalidateQueries({ queryKey: keys.followUps(orgId, channelId) });
      readList(qc, `${orgId}:task-manager`, { queryKey: keys.taskManager(orgId) });
      void qc.invalidateQueries({ queryKey: keys.agentStatus(orgId) });
    },
  });
}

export const pinsQuery = (api: ApiClient, orgId: string, channelId: string) =>
  queryOptions({
    queryKey: keys.pins(orgId, channelId),
    queryFn: () => part(api, "pins").list(orgId, channelId),
    staleTime: 30_000,
  });

/** A channel's pinned messages, newest pin first (live: `message.pinned` / `message.unpinned`). */
export function usePins(orgId: string, channelId: string, enabled = true) {
  const api = useApi();
  return useQuery({
    ...pinsQuery(api, orgId, channelId),
    enabled: enabled && Boolean(api.pins),
  });
}

/** Pin or unpin a message; refreshes the pins and the conversation (its `pinned` marks). */
export function usePinMessage(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ channelId, messageId, pinned }: { channelId: string; messageId: string; pinned: boolean }) => {
      const pins = part(api, "pins");
      if (pinned) await pins.pin(orgId, channelId, messageId);
      else await pins.unpin(orgId, channelId, messageId);
    },
    // The message's pin mark and the pins bar at once: an unpinned one leaves the pins, a new one goes on top of them
    // (newest first, as the server lists them), built from the message as cached here.
    ...optimistic(qc, ({ channelId, messageId, pinned }: { channelId: string; messageId: string; pinned: boolean }) => {
      const message = cachedMessage(qc, orgId, channelId, messageId);
      return [
        messageEdit(orgId, channelId, messageId, (m) => ({ ...m, pinned })),
        edit<MessagePin[]>(keys.pins(orgId, channelId), (list) => {
          const others = list.filter((p) => p.messageId !== messageId);
          if (!pinned || !message) return others.length === list.length ? list : others;
          const pin: MessagePin = {
            messageId,
            channelId,
            threadId: message.threadId,
            pinnedByUserId: meUser(qc)?.id ?? null,
            pinnedAt: new Date().toISOString(),
            message: { ...message, pinned: true },
          };
          return [pin, ...others];
        }),
      ];
    }),
    onSuccess: (_v, { channelId }) => {
      void qc.invalidateQueries({ queryKey: keys.pins(orgId, channelId) });
      void qc.invalidateQueries({ queryKey: keys.messages(orgId, channelId) });
      void qc.invalidateQueries({ queryKey: ["org", orgId, "channel", channelId, "thread"] });
    },
  });
}

/** Follow or unfollow a thread; the thread views and the channel list (unread) follow. */
export function useFollowThread(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, following }: { threadId: string; following: boolean }) => {
      const follows = part(api, "threadFollows");
      return following ? follows.follow(orgId, threadId) : follows.unfollow(orgId, threadId);
    },
    ...optimistic(qc, ({ threadId, following }: { threadId: string; following: boolean }) =>
      threadEdits(orgId, threadId, (t) => ({ ...t, following })),
    ),
    onSuccess: (result) => {
      qc.setQueryData<ThreadInfo>(keys.threadInfo(orgId, result.threadId), (t) =>
        t ? { ...t, following: result.following } : t,
      );
      void qc.invalidateQueries({ queryKey: keys.threads(orgId), predicate: (q) => q.queryKey[3] !== "one" });
      void qc.invalidateQueries({ queryKey: keys.channels(orgId) });
    },
  });
}

/**
 * "Trabalhando agora": agent runs in progress where you are (refetch on `agent.run` / `run.finished`). `pollMs`: asked
 * again this often where no channel's events reach (Início).
 */
export function useWorkingRuns(orgId: string, enabled = true, pollMs: number | false = false) {
  const api = useApi();
  return useQuery({
    queryKey: keys.working(orgId),
    queryFn: bootFirst("working", orgId, () => part(api, "working").list(orgId)),
    enabled: enabled && Boolean(api.working),
    staleTime: 10_000,
    refetchOnMount: unlessBooting,
    refetchInterval: pollMs,
  });
}

/** How often the task manager asks again while it's open (ADR 0128): it follows every conversation at once. */
export const TASK_MANAGER_POLL_MS = 3_000;

/**
 * The task manager (ADR 0128): what the agents are doing now, what each one uses, each agent's last hour and what
 * ended since `since` (default: the last 24 h). Asked again every `pollMs` while shown. `doneToday` also asks the
 * count of tasks done since `since`, for the screen that shows it.
 */
export function useTaskManager(
  orgId: string,
  options: { since?: string; enabled?: boolean; pollMs?: number | false; doneToday?: boolean; staleTime?: number } = {},
) {
  const api = useApi();
  const qc = useQueryClient();
  const since = options.since ?? null;
  const counted = options.doneToday ?? false;
  return useQuery({
    queryKey: [...keys.taskManager(orgId), since, counted],
    queryFn: () => {
      const working = part(api, "working");
      if (!working.taskManager) throw new Error("This server has no task manager yet");
      return working.taskManager(orgId, options.since, counted);
    },
    // The counted answer holds everything the other one does, so a screen opened from the task manager shows it at once.
    placeholderData: counted
      ? undefined
      : () => qc.getQueryData<TaskManagerView>([...keys.taskManager(orgId), since, true]),
    enabled: (options.enabled ?? true) && Boolean(api.working?.taskManager),
    staleTime: options.staleTime ?? 1_000,
    refetchInterval: options.pollMs ?? TASK_MANAGER_POLL_MS,
  });
}

/**
 * A task's steps for "Ver passos" (ADR 0128), to whoever sees it in the task manager: `workFromSteps(data.steps,
 * data.run)` draws them like the chat's work block. `pollMs` while it still works.
 */
export function useTaskSteps(orgId: string, runId: string | null, pollMs: number | false = false) {
  const api = useApi();
  return useQuery({
    queryKey: keys.taskSteps(orgId, runId ?? ""),
    queryFn: () => {
      const working = part(api, "working");
      if (!working.taskSteps) throw new Error("This server can't show a task's steps yet");
      return working.taskSteps(orgId, runId ?? "");
    },
    enabled: runId !== null && Boolean(api.working?.taskSteps),
    refetchInterval: pollMs,
  });
}

/**
 * "Parar" from the task manager or the chat's strip (ADR 0128): stops each task (with the reason the agent reads)
 * and refreshes the lists. Stopping several (an agent's "Parar todas") stops them one by one; one refused doesn't
 * keep the others running. `chain`: what each asked of other agents stops with it.
 */
export function useStopTasks(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { runIds: string[]; reason?: string; chain?: boolean }) => {
      const results = await Promise.allSettled(
        input.runIds.map((id) => api.agents.cancelRun(orgId, id, input.reason, input.chain)),
      );
      const failed = results.filter((r) => r.status === "rejected").length;
      if (failed === results.length && failed > 0) throw (results[0] as PromiseRejectedResult).reason;
      return { stopped: results.length - failed, failed };
    },
    onSettled: () => {
      readList(qc, `${orgId}:task-manager`, { queryKey: keys.taskManager(orgId) });
      void qc.invalidateQueries({ queryKey: keys.working(orgId) });
      // A thread's work is these tasks (`ThreadInfo.working`): its chip and the Threads tabs follow at once.
      void qc.invalidateQueries({ queryKey: keys.threads(orgId) });
    },
  });
}

/** Continues runs paused near a limit (the task manager's line over them) or stopped for lack of credit. */
export function useContinueTasks(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (runIds: string[]) => {
      if (!api.working?.continueTasks) throw new Error("This server can't continue tasks yet");
      return api.working.continueTasks(orgId, runIds);
    },
    onSettled: () => {
      readList(qc, `${orgId}:task-manager`, { queryKey: keys.taskManager(orgId) });
      void qc.invalidateQueries({ queryKey: keys.working(orgId) });
    },
  });
}

/** Pauses every agent and routine of the workspace, or lets them go on (administrators, ADR 0340). */
export function usePauseAgents(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pause: boolean): Promise<AgentsPause | null> => {
      const working = api.working;
      if (!working?.pauseAgents || !working.resumeAgents) throw new Error("This server can't pause the agents yet");
      if (pause) return (await working.pauseAgents(orgId)).paused;
      await working.resumeAgents(orgId);
      return null;
    },
    onSuccess: (paused) => {
      qc.setQueriesData<TaskManagerView>({ queryKey: keys.taskManager(orgId) }, (view) => view && { ...view, paused });
    },
    onSettled: () => {
      readList(qc, `${orgId}:task-manager`, { queryKey: keys.taskManager(orgId) });
      void qc.invalidateQueries({ queryKey: keys.working(orgId) });
    },
  });
}

type ReminderChange = { type: "create"; input: ReminderInput } | { type: "cancel"; id: string };

/** "Lembrar" (create) and cancel. Errors are the caller's to say (translated by code). */
export function useReminderAction(orgId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (action: ReminderChange) => {
      const reminders = part(api, "reminders");
      return action.type === "create" ? reminders.create(orgId, action.input) : reminders.cancel(orgId, action.id);
    },
    // A cancelled one leaves the lists and the calendar at once; a new one waits for its id.
    ...optimistic(qc, (action: ReminderChange) => {
      if (action.type !== "cancel") return [];
      const { id } = action;
      return [
        edit<Reminder[]>(keys.reminders(orgId), without<Reminder>(id)),
        editAll<CalendarRange>(keys.calendar(orgId), (range) => {
          const reminders = range?.reminders;
          return Array.isArray(reminders) ? { ...range, reminders: reminders.filter((r) => r.id !== id) } : range;
        }),
      ];
    }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.reminders(orgId) });
      void qc.invalidateQueries({ queryKey: keys.routines(orgId) });
      void qc.invalidateQueries({ queryKey: keys.calendar(orgId) });
    },
  });
}

// ── GIFs (ADR 0091) ─────────────────────────────────────────────────────────

/** What a search box holds, once it has been still for `ms` (at once when it is emptied). */
export function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (value === settled) return;
    const timer = setTimeout(() => setSettled(value), value.trim() ? ms : 0);
    return () => clearTimeout(timer);
  }, [value, settled, ms]);
  return settled;
}

/**
 * The picker's GIF search, a page at a time (`fetchNextPage` while `hasNextPage`): free text, a category, or
 * neither (what is trending), in the person's language (`lang`, two letters). Off while `enabled` is false or this
 * client has no GIF search. A search is kept a few minutes: going back to a chip shows it at once.
 */
export function useGifSearch(
  orgId: string,
  search: { q: string; category: GifCategory | null; lang: string },
  enabled = true,
) {
  const api = useApi();
  const q = search.q.trim();
  // Free text wins: a chip only searches with an empty box.
  const category = q ? null : search.category;
  return useInfiniteQuery({
    queryKey: keys.gifSearch(orgId, q, category, search.lang),
    queryFn: ({ pageParam }) =>
      part(api, "gifs").search(orgId, {
        ...(q ? { q } : {}),
        ...(category ? { category } : {}),
        offset: pageParam,
        limit: GIF_PAGE,
        lang: search.lang,
      }),
    initialPageParam: 0,
    getNextPageParam: (page) => page.next ?? undefined,
    enabled: enabled && Boolean(api.gifs),
    staleTime: 5 * 60_000,
    // The words already on screen stay while the next search loads (no flash of the empty state).
    placeholderData: (prev) => prev,
  });
}

/** How long a link's card is kept by the app: the server keeps it a day, and a page's words rarely change. */
const LINK_PREVIEW_KEPT_MS = 60 * 60_000;
/** A card refused for asking too fast (429) is asked once more, past the server's minute (`LINK_PREVIEWS_PER_PERSON`). */
const LINK_PREVIEW_RETRY_MS = 60_000;

/**
 * The card of an address in a message (ADR 0278), read through our server; null while it comes, when there is nothing
 * to show, and where this server has no previews. Asked once an hour at most per address and message; a refusal for
 * asking too fast once more a minute later, any other never again.
 */
export function useLinkPreview(orgId: string | null | undefined, url: string, messageId: string): LinkPreview | null {
  const api = useApi();
  const { data } = useQuery({
    queryKey: keys.linkPreview(orgId ?? "", url, messageId),
    queryFn: () => part(api, "links").preview(orgId ?? "", url, messageId),
    enabled: Boolean(orgId && api.links),
    staleTime: LINK_PREVIEW_KEPT_MS,
    gcTime: LINK_PREVIEW_KEPT_MS,
    retry: (failures, error) => failures < 1 && error instanceof ApiError && error.status === 429,
    retryDelay: LINK_PREVIEW_RETRY_MS,
    // Not each time the card mounts again either: a conversation the pool shows again mounts its effects again, and a
    // card refused for asking too fast was asked again with every other card in it, to be refused again.
    retryOnMount: false,
    refetchOnWindowFocus: false,
    // A card that doesn't come is no error the person needs to see.
    meta: { quiet: true },
  });
  return data?.preview ?? null;
}
