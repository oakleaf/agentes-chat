// Not compiled by React Compiler: views here read the live store and refs while rendering (the rows'
// memoization is written by hand).
"use no memo";

import type {
  Agent,
  ArtifactRef,
  Channel,
  CodingRoot,
  DirectMessage,
  HeldPlace,
  LiveSelection,
  Member,
  MemoryUpdate,
  MessageMedia,
  Message as MessageType,
  ReplyRef,
  RunConsultation,
  ScreenKind,
  SecretRequest,
  ThreadInfo,
} from "@agenteschat/client";
import {
  ApiError,
  ASK_ONCE,
  agentStateOfRun,
  browserCardAt,
  browserHandoffOf,
  browserShownAt,
  browserTrailOf,
  cardsInto,
  catchUpLatestTo,
  changeMessage,
  codeSessionNoticeOf,
  codeSuggestionOf,
  codingAcknowledged,
  codingMentionIn,
  codingMentionsOf,
  codingRoot,
  codingTaskId,
  codingUpdateLabel,
  consultsIn,
  deletedAs,
  desktopTrailOf,
  dropLocalVoice,
  failureSaidUnder,
  fileConversationOf,
  heldRowsIn,
  inMainTimeline,
  isScreenTool,
  keys,
  type LiveRun,
  leftPlace,
  liveDrawsBrowser,
  MESSAGES_PAGE,
  messageLiveRef,
  newestCodeSessionNotices,
  OPEN_THREAD,
  PAGE_AHEAD_SCREENS,
  readThreadBackTo,
  rememberPlace,
  repliedThread,
  retryVoice,
  runsInChannel,
  type StreamsState,
  sendHelpers,
  TYPING_LINGER_MS,
  typingIn,
  UNTYPED,
  useAddChannelMember,
  useAgentGroups,
  useAgentSkills,
  useAiStatus,
  useArtifact,
  useCachedMessages,
  useCaptchaPlaces,
  useChannelMembers,
  useChannels,
  useChannelsPick,
  useChannelThreads,
  useChatApprovalCard,
  useConsultations,
  useCreateMission,
  useDeleteMessage,
  useDmReads,
  useDms,
  useFollowUps,
  useHeldPlaces,
  useJoinChannel,
  useMarkChannelRead,
  useMarkThreadRead,
  useMessages,
  useMissionControl,
  useModels,
  usePlaceChannel,
  usePostMessage,
  useRestoreMessage,
  useRoster,
  useSendVoice,
  useSettings,
  usesBrowser,
  useTaskManager,
  useThreadActivity,
  useThreadInfo,
  useThreadMessages,
  useThreadMission,
  useThreadRange,
  useUpdateChannel,
  useWaiting,
  useWikiTree,
  type WaitingItem,
  withChanged,
  withoutMessage,
} from "@agenteschat/client";
import { actionCardOf } from "@agenteschat/client/lib/action-cards";
import {
  barConsultTime,
  barEntries,
  barFaces,
  bothAtIt,
  consultDetails,
  lineStep,
  runElapsed,
  someoneTypes,
  waitsForWords,
} from "@agenteschat/client/lib/activity";
import type { AgentTab } from "@agenteschat/client/lib/agent-edit";
import { isQuestion } from "@agenteschat/client/lib/agent-questions";
import { foldTalk, TALK_LINE_CHARS, talksToAgent } from "@agenteschat/client/lib/agent-talk";
import { returnsHere } from "@agenteschat/client/lib/agent-work";
import { wentOnOf } from "@agenteschat/client/lib/ai-accounts";
import { type FoundKey, looksLikeApiKey, withoutApiKeys } from "@agenteschat/client/lib/api-key-text";
import { asOfNow, cardDeadline } from "@agenteschat/client/lib/approval-card";
import { artifactRefs, talkFileOf } from "@agenteschat/client/lib/artifacts";
import { canEditAudience, canTalk, planKeepsOut, unavailableNotice } from "@agenteschat/client/lib/audience";
import { agentMissedOf, callRecapOf, callRecordingOf } from "@agenteschat/client/lib/call-card";
import { accessInput, accessOf, accessValid, type ChannelAccess } from "@agenteschat/client/lib/channel-access";
import { channelRefsOf } from "@agenteschat/client/lib/channel-refs";
import {
  entersWithMotion,
  greetingSuggestions,
  isScrollUpKey,
  leapsToEnd,
  messageUsage,
  nearBottom,
  type RunPosition,
  runPosition,
  screenAboveEnd,
  usageLine,
} from "@agenteschat/client/lib/chat";
import {
  chatWidthOf,
  dockRequestsOf,
  firstUnreadId,
  opensAtLastRead,
  unreadThreadRootId,
} from "@agenteschat/client/lib/chat-look";
import { choiceReplyLine, choiceReplyRows } from "@agenteschat/client/lib/choices";
import { draftKeyOf } from "@agenteschat/client/lib/composer-drafts";
import { type ConsultPairItem, consultsForLine } from "@agenteschat/client/lib/consult-group";
import { consultationsOf } from "@agenteschat/client/lib/consultations";
import { useConversationWaits } from "@agenteschat/client/lib/conversation-waits";
import { deviceWaitOf, spilledText } from "@agenteschat/client/lib/devices";
import { clearDraft, peekDraft } from "@agenteschat/client/lib/drafts";
import { ErrorBoundary } from "@agenteschat/client/lib/error-boundary";
import {
  errorCode,
  errorText,
  filesTextOnlyOf,
  restrictionLine,
  runErrorText,
  runErrorWords,
  runFailureLine,
  sendFailureText,
  sendNeedsEdit,
} from "@agenteschat/client/lib/errors";
import { everyoneWord, isEveryoneMention, mentionsReader, offersEveryone } from "@agenteschat/client/lib/everyone";
import { contactOfferFor, feedbackOfferFor } from "@agenteschat/client/lib/feedback-offer";
import { dayLabel, formatFullDate, formatTime } from "@agenteschat/client/lib/format";
import { forwardedOf } from "@agenteschat/client/lib/forward";
import { agentGrammar } from "@agenteschat/client/lib/grammar";
import { useHeldWhile } from "@agenteschat/client/lib/hold";
import { issueTakenOf, issueWorkOf, taskConversationOf } from "@agenteschat/client/lib/issues";
import {
  failedContinuable,
  handedReportsShown,
  inWorkThread,
  questionWorkTitle,
  replyToWorkHere,
  visibleRequestIds,
  withoutMovedRequests,
  workAnchorBody,
  workFailuresShown,
  workIsOver,
  worksBelow,
} from "@agenteschat/client/lib/long-work";
import { messageToolOff, supersededBrainNotices } from "@agenteschat/client/lib/machine-outages";
import { hasWideBlock, mentionsHandle } from "@agenteschat/client/lib/markdown";
import { isMediaAfterReply, isMediaAlone, messageMediaOf } from "@agenteschat/client/lib/media";
import { serverBody } from "@agenteschat/client/lib/message-body";
import { answerIds, joinDrafts, tooLongToSend } from "@agenteschat/client/lib/message-length";
import {
  isOpenMission,
  missionCommandOf,
  missionLinkOf,
  missionPlanChangeOf,
  missionPlanOf,
  missionReportOf,
  missionSetupOf,
  missionSuggestionOf,
  parseMissionCommand,
  taskNoticeOf,
} from "@agenteschat/client/lib/missions";
import { noAiCardOf } from "@agenteschat/client/lib/no-ai";
import {
  isSystemLine,
  isTalkerReply,
  noticeOf,
  routineReportText,
  talkerWaited,
} from "@agenteschat/client/lib/notices";
import { brainUnavailableOf, isOfflineNotice } from "@agenteschat/client/lib/outages";
import {
  addsAgentsTo,
  can,
  leavesChannel,
  makesAgents,
  managesChannel,
  setsAutoReply,
} from "@agenteschat/client/lib/permissions";
import { modelStandInText } from "@agenteschat/client/lib/plan-usage";
import {
  type DraftQuote,
  draftQuotes,
  forgetQuotes,
  insertQuote,
  MAX_QUOTES,
  passageOf,
  rememberQuote,
} from "@agenteschat/client/lib/quotes";
import { reachOf } from "@agenteschat/client/lib/reach";
import { localMeta, outsideQuotesOf, replyOf } from "@agenteschat/client/lib/reply";
import { isRightHand } from "@agenteschat/client/lib/right-hand";
import {
  isReminderMessage,
  leadingMention,
  reminderBody,
  reminderOf,
  reminderWords,
  routineReplyOf,
} from "@agenteschat/client/lib/routines";
import { leadTakesRoom, picksForMe, replyAloneKey } from "@agenteschat/client/lib/routing";
import { ConversationSeat } from "@agenteschat/client/lib/seat-context";
import { seenMessageId } from "@agenteschat/client/lib/seen";
import { sameSet } from "@agenteschat/client/lib/sets";
import { shownReceipts } from "@agenteschat/client/lib/shown-receipts";
import { skillsInRun } from "@agenteschat/client/lib/skills";
import { type TalkNotice, talkFolds, talkSides } from "@agenteschat/client/lib/talk-line";
import { hiddenCount, tasksOf, todayStart } from "@agenteschat/client/lib/task-manager";
import { closedByItself, hiddenByThreads, rangeCandidates, threadStartOf } from "@agenteschat/client/lib/threads";
import {
  buildTimeline,
  lastPostedId,
  mergeTimeline,
  type TimelineItem,
  upsertMessage,
} from "@agenteschat/client/lib/timeline";
import { usageWaitOf } from "@agenteschat/client/lib/usage-pause";
import { appAuthor, appVia, askedBy, surfaceVia } from "@agenteschat/client/lib/via";
import { micShown, ownText, voiceOf } from "@agenteschat/client/lib/voice";
import { type ConversationWait, waitingOpen } from "@agenteschat/client/lib/waiting";
import { barApp, barStep, makingImage, splitCanceled, type ToolLine } from "@agenteschat/client/lib/work";
import { CodeConversation, useShowsWork } from "@agenteschat/client/lib/work-context";
import { isPersonal, modeKey } from "@agenteschat/client/lib/workspace-mode";
import {
  AffixInput,
  AppMark,
  Avatar,
  AvatarStack,
  Button,
  CloseButton,
  Composer,
  type ComposerCommand,
  type ComposerFormatLabels,
  type ComposerProps,
  type ComposerVoice,
  cx,
  DayDivider,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogSearchList,
  EmptyState,
  EventPillAction,
  Field,
  FORMAT_KINDS,
  type FormatKind,
  focusAtEnd,
  Icon,
  Input,
  isIdHandle,
  Locked,
  Mention,
  MenuCheckboxItem,
  MenuItem,
  MenuRadioGroup,
  MenuSeparator,
  Message,
  MessageBubbleEnd,
  MessageLookContext,
  MessageText,
  MessageTimeUnder,
  MoreMenu,
  mayTakeFocus,
  OPEN_LAYER,
  PixelSpinner,
  pastedFiles,
  SavedNote,
  Segmented,
  SettingRow,
  SettingRows,
  Skeleton,
  SkeletonConversationRows,
  SkeletonGroup,
  Spinner,
  skeletonOnScreen,
  type VoiceNotice,
} from "@agenteschat/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate, useRouter } from "@tanstack/react-router";
import {
  Children,
  createContext,
  Fragment,
  memo,
  type ReactElement,
  type ReactNode,
  Suspense,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { useApi } from "@/api/context";
import { useInCall } from "@/calls/CallProvider";
import { ConversationCall } from "@/calls/ConversationCall";
import { AgentMissedCall } from "@/calls/MissedCall";
import { RecapCard } from "@/calls/RecapCard";
import { RecordingCard } from "@/calls/RecordingCard";
import {
  anchorOnScreen,
  anchorShift,
  anchorsScroll,
  centerChatItem,
  landChatItem,
  listMover,
  markDrawn,
  markNewest,
  type RowResize,
  topInList,
} from "@/chat/anchor";
import { tokenizeBody } from "@/chat/body";
import { ChatMedia } from "@/chat/ChatMedia";
import { ChatVoice, voicePlays } from "@/chat/ChatVoice";
import { ClippedBody } from "@/chat/ClippedBody";
import { ForwardedBlock, ForwardedFrom } from "@/chat/Forwarded";
import { LinkPreviews } from "@/chat/LinkPreviews";
import { LongDraftNotice } from "@/chat/LongDraftNotice";
import { useConversationLook, useConversationWallpaper } from "@/chat/look";
import { MessageBody } from "@/chat/MessageBody";
import { AnsweredLine, PassageCard, ReplyCard } from "@/chat/OriginalCard";
import { firstTimelineRow, READING_TOP_PAD, readingLanding } from "@/chat/reading";
import {
  blockRowByRun,
  nextSlots,
  type RunSlot,
  rowShows,
  SLOT_HOLD_MS,
  sameSlots,
  waitingLast,
} from "@/chat/run-slots";
import { dividerIsFar, earlierKey, firstNewKey, landedKey, pillParts, unseenOf } from "@/chat/unseen";
import { ActionCard } from "@/components/ActionCard";
import { AskAdminButton } from "@/components/AdminAsk";
import { AgentActionReceipts } from "@/components/AgentActions";
import { ActorAvatar, AgentAvatar, PersonAvatar } from "@/components/AgentAvatar";
import { AgentPanel } from "@/components/AgentPanel";
import { ApprovalAsk, ApprovalGroupAsk } from "@/components/ApprovalAsk";
import { AgentPanelContext, AgentPanelShownContext, useOpenAgentPanel } from "@/components/agent-panel-context";
import { AgentSidebar } from "@/components/agents/AgentSidebar";
import { ModelStandInLine } from "@/components/ai/ModelPicker";
import { hasMediaCaption } from "@/components/artifacts/album";
import { ImageMaking } from "@/components/artifacts/ImageMaking";
import { MessageFileCards } from "@/components/artifacts/MessageFileCards";
import { useMaybeArtifactViewer } from "@/components/artifacts/viewer-context";
import { HandedWorkLines, MessageWorkLine, RoutineRunLines } from "@/components/BackgroundWork";
import { usePlanToast } from "@/components/BillingLinkButton";
import { HeldBrowserCard, RunBrowserCard, useHeldCaptcha, useHeldTakeover } from "@/components/browser/BrowserCard";
import { BrowserHandoffCard } from "@/components/browser/BrowserHandoffCard";
import { BrowserTrailCard } from "@/components/browser/BrowserTrailCard";
import { requestBrowserCard } from "@/components/browser/open";
import { ScreenPanelContext } from "@/components/browser/screen-panel";
import { ChannelHeader } from "@/components/ChannelHeader";
import { ChannelPermissions } from "@/components/ChannelPermissions";
import { ChannelPinnedBar } from "@/components/ChannelPins";
import { InlineProposal, MemoryChangeCard, QuestionCard, SecretCard } from "@/components/ChatCards";
import {
  AppAuthorTags,
  AppViaMark,
  AskedByTag,
  NoticeLine,
  ReminderVia,
  RoutineReport,
  RoutineVia,
  SpeedFallbackLine,
  SpilledLine,
  StopPill,
  StopsProvider,
  SurfaceViaMark,
  SystemLine,
  stopsOf,
  UnshownLine,
  useStopMovedOn,
  useStopNotice,
  WentOnLine,
} from "@/components/ChatNotices";
import { ChatWallpaper } from "@/components/ChatWallpaper";
import { QueueWaitTurns, useAgentsMachineId } from "@/components/ComputerQueue";
import { ConsultationDialog } from "@/components/ConsultationDialog";
import {
  ConsultAnswerLine,
  type ConsultGroups,
  ConsultGroupsProvider,
  ConsultHelpingTag,
  ConsultPairRow,
  useConsultGroups,
  useEarlierTalks,
  useHandedWorks,
  useReplyConsults,
} from "@/components/ConsultGroup";
import { CorrectionAsk } from "@/components/CorrectionAsk";
import { type ChannelActions, ChannelActionsContext, useChannelActions } from "@/components/channel-actions";
import { CodeSessionLinkCard } from "@/components/code/CodeSessionLinkCard";
import { CodeSuggestionCard } from "@/components/code/CodeSuggestionCard";
import { CodingRef } from "@/components/code/CodingRef";
import { CodingTaskCard } from "@/components/code/CodingTaskCard";
import {
  CodingDetailsButton,
  CodingNextAction,
  CodingOrigin,
  CodingSessionIdentity,
} from "@/components/code/CodingThread";
import {
  isPhoneCapture,
  PhoneMediaLine,
  RunPhoneLine,
  SavedPhoneLines,
  showsPhoneLine,
} from "@/components/code/PhoneScreenLine";
import { DatePill, type DatePillHandle } from "@/components/DatePill";
import { DeleteChannelDialog } from "@/components/DeleteChannelDialog";
import { MenuEntries } from "@/components/DesktopMenus";
import { DeviceWaitCard } from "@/components/devices/DeviceWaitCard";
import { WaitToolOffAction } from "@/components/devices/ToolOneClick";
import { useArchiveChannelWithUndo } from "@/components/entity-menus";
import { ContactOfferRow, FeedbackOfferRow } from "@/components/FeedbackOffer";
import { GroupCover, groupWho } from "@/components/GroupCover";
import { InPlaceProvider } from "@/components/InPlace";
import { HandedTaskLines, IssueTakenLine, IssueWorkCard, ViewChips } from "@/components/IssueWork";
import { ArrivalCard, useArrival } from "@/components/invite/Arrival";
import { InviteOfferRow, useInviteDialog, useInviteOffer } from "@/components/invite/InviteDialog";
import { useLeaveChannelWithUndo } from "@/components/LeaveChannelDialog";
import { CodePanel, lastCodeCall } from "@/components/LiveCode";
import { ErrorState, LoadingConversation, LoadingList } from "@/components/Loading";
import { LivePresenceScope } from "@/components/live/LiveCover";
import { ResolveButton, ResolvedLine } from "@/components/live/media/ResolveBits";
import { FilePanelContext } from "@/components/live/open";
import { LiveQuoteBar, LiveRefLine } from "@/components/live/TalkBits";
import { useFileTalk } from "@/components/live/talk";
import { AwayPill, WaitingCard } from "@/components/MachineOutages";
import { useMediaTabs } from "@/components/MediaPicker";
import { MemberPickerRows, memberOf, type PickKey, RightHandPickRow, useMemberRows } from "@/components/MemberPicker";
import { MessageFeedback } from "@/components/MessageFeedback";
import { MessageMoreMenu, PersonMessageActions, ReplyButton, useMessageMenu } from "@/components/MessageMore";
import { MessageReceipts, SeenMark } from "@/components/MessageReceipts";
import { MembersColumn, MembersSheet } from "@/components/members/MembersColumn";
import { MissionPanelProvider } from "@/components/missions/MissionBits";
import {
  AutoApprovedLine,
  groupAutoApproved,
  MissionDecisionCard,
  MissionDeliveryCard,
  MissionEphemeral,
  MissionLinkCard,
  MissionPlanCard,
  MissionPlanChangeLine,
  MissionReportExtras,
  MissionReviewCard,
  MissionSetupCard,
  MissionStartLink,
  MissionSuggestionBar,
  TaskNoticeLine,
} from "@/components/missions/MissionCards";
import { MissionCommandCard } from "@/components/missions/MissionCommandCard";
import { NewMissionDialog } from "@/components/missions/MissionDialogs";
import { NavToggle } from "@/components/NavDrawer";
import { ChannelAccessChoice, channelNameError, typedName } from "@/components/NewChannelDialog";
import { FailedRunFix, KeyGuardDialog, NoAiBanner, NoAiCard, useNoAiAutoOpen } from "@/components/NoAi";
import { NoInternetFoot } from "@/components/NoInternet";
import { JUMP_TO_MESSAGE, useNotificationOpener } from "@/components/NotificationOpen";
import { useNewAgent } from "@/components/new-agent/new-agent-context";
import { OpensAgent } from "@/components/OpensAgent";
import { useOrg } from "@/components/org-context";
import { AuthorStatus } from "@/components/Presence";
import { ProfileTrigger } from "@/components/ProfileCard";
import { QuoteSelection } from "@/components/QuoteSelection";
import { ReachLines } from "@/components/ReachLines";
import { ConversationEmojiLabels, MessageReactions, useEmojiLabels, useMessageReactions } from "@/components/Reactions";
import { ReportProblem } from "@/components/ReportProblem";
import {
  type AskRegistry,
  AskRegistryProvider,
  askOf,
  createAskRegistry,
  type PendingAsk,
  RequestAloneContext,
  sameAsk,
  showRequest,
  useExpired,
  usePendingAsks,
  WaitMark,
} from "@/components/RequestCard";
import { createRequestDock, type RequestDock, RequestDockHost, RequestDockProvider } from "@/components/RequestDock";
import { ReturnLine } from "@/components/ReturnLine";
import { RunMapButton } from "@/components/RunMap";
import { SecretItemsCard } from "@/components/SecretItemsCard";
import { SectorSelect } from "@/components/SectorSelect";
import { SideSheet } from "@/components/SideColumn";
import { SidePanel } from "@/components/SidePanel";
import { ChannelWelcome, colorOf } from "@/components/Sky";
import { isStoppable, StopButton, useContinueRun, useStopRun, useWasContinued } from "@/components/StopRun";
import { SearchResultsPanel } from "@/components/search/SearchResultsPanel";
import { skillLine, skillTitle } from "@/components/skills/common";
import {
  NobodyAnswersHint,
  nobodyAnswers,
  TalkAskLines,
  TalkComposerHint,
  useLockedMentions,
} from "@/components/TalkAsks";
import { TeamChecks } from "@/components/TeamChecks";
import { ReplyChips } from "@/components/TeamPlan";
import { TeamStalledBanner } from "@/components/TeamStalled";
import { ToLatest } from "@/components/ToLatest";
import { LiveSubagents, LiveTools, SavedTools, useCallLogo } from "@/components/ToolCalls";
import { AgentTasksPanel } from "@/components/tasks/AgentTasksPanel";
import { AgentTasksContext } from "@/components/tasks/agent-tasks-context";
import { RangeBar, RangeRows, useRangeAdjust } from "@/components/threads/RangeSelect";
import {
  ArchivedThreadsNote,
  ChannelThreadsContext,
  type ChannelThreadsView,
  ClosedThreadLine,
  OpenThreadContext,
  ThreadReplyingLine,
  ThreadReplyLine,
  ThreadStartLine,
  useChannelThread,
  useChannelThreadsView,
} from "@/components/threads/ThreadLines";
import type { ThreadSession } from "@/components/threads/ThreadView";
import { UsageWaitCancel, UsageWaitClosed } from "@/components/UsagePauseCard";
import { useVoiceSetup } from "@/components/VoiceSetupDialog";
import { ApprovalSource, WaitingLine } from "@/components/WaitingLine";
import { PushAskContext, PushAskInline, usePushAsk } from "@/components/WebPush";
import { WebSites } from "@/components/WebSites";
import { renderWikiLink } from "@/components/WikiLinks";
import { BarPhrase, BarStep, ConsultClock, TypingMark } from "@/components/WorkingLine";
import { ReplyWidgets } from "@/components/widgets/ReplyWidgets";
import { useChannelSearch } from "@/hooks/useChannelSearch";
import { type DraftStore, useComposerDraft, useDraftText } from "@/hooks/useComposerDraft";
import { MAX_ATTACHMENTS, useComposerFiles } from "@/hooks/useComposerFiles";
import { useDirectory } from "@/hooks/useDirectory";
import { useEscAgain } from "@/hooks/useEscAgain";
import { useFileDrop } from "@/hooks/useFileDrop";
import { useDmSidebar, useMembersColumn } from "@/hooks/useMembersColumn";
import { useMentionSearch } from "@/hooks/useMentionSearch";
import { useMessageEdit } from "@/hooks/useMessageEdit";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useAgentLines } from "@/hooks/usePresence";
import { useRightHandLook } from "@/hooks/useRightHandLook";
import { useSessionSearch } from "@/hooks/useSessionSearch";
import { useSearchCarry } from "@/hooks/useWorkspaceSearch";
import { TYPED_VALUES } from "@/i18n";
import { Trans } from "@/i18n/Trans";
import { queryVisible } from "@/lib/activity-dom";
import { onAgentPanel, takeAgentPanel } from "@/lib/agent-panel-ask";
import { holdReload } from "@/lib/app-version";
import { onChannelDetails, takeChannelDetails } from "@/lib/channel-details";
import type { PendingFile } from "@/lib/composer-files";
import { inTextField, selectingIn } from "@/lib/context-menu";
import { desktopPlatform, thisMac } from "@/lib/desktop";
import { reportError } from "@/lib/error-reports";
import { holdOnScreen } from "@/lib/island";
import { composes, typingInField } from "@/lib/keys";
import { lazyDialog } from "@/lib/lazy-dialog";
import { lookOf } from "@/lib/look";
import {
  type AgentPanelPlace,
  agentPanelSearch,
  filePanelSearch,
  threadSearch,
  useAgentPanel,
  useFilePanel,
  useThreadPanel,
} from "@/lib/open-param";
import { usePageTitle } from "@/lib/page-title";
import { reportPainted } from "@/lib/perf";
import { hydrateSavedChat } from "@/lib/snapshot-store";
import { nobodyAnswersSeen } from "@/lib/storage";
import { useToast } from "@/lib/toast";
import { onInView } from "@/lib/unseen";
import { useValueStore, type ValueStore } from "@/lib/value-store";
import {
  useChannelEvents,
  useChannelRealtime,
  useDismissRun,
  useIntentSender,
  useLive,
  useLiveStore,
  useOpenedConversation,
  useStreams,
  useTypingSender,
} from "@/realtime/context";
import { ThreadPage } from "./ThreadPage";

/** A live file beside the conversation: its editors come when one first opens (or in the background before). */
const FilePanel = lazyDialog(() => import("@/components/live/FilePanel").then((m) => m.FilePanel));
const MessageHistoryDialog = lazyDialog(() =>
  import("@/chat/MessageHistoryDialog").then((m) => m.MessageHistoryDialog),
);

/** A conversation's threads, and where a live file clicked in it opens (`FilePanelContext`). */
function ThreadsAndFiles({
  threads,
  openFile,
  children,
}: {
  threads: ValueStore<ChannelThreadsView | null>;
  openFile: ((fileId: string, version?: number) => void) | null;
  children: ReactNode;
}) {
  return (
    <ChannelThreadsContext.Provider value={threads}>
      <FilePanelContext.Provider value={openFile}>{children}</FilePanelContext.Provider>
    </ChannelThreadsContext.Provider>
  );
}

/** One clock for every "· 12 s" on screen: the block and the card above the box never differ by a second. */
const secondClock = (() => {
  let now = Date.now();
  let timer: ReturnType<typeof setInterval> | null = null;
  const subs = new Set<() => void>();
  return {
    subscribe(fn: () => void) {
      subs.add(fn);
      if (!timer) {
        now = Date.now();
        timer = setInterval(() => {
          now = Date.now();
          for (const f of subs) f();
        }, 1000);
      }
      return () => {
        subs.delete(fn);
        if (subs.size === 0 && timer) {
          clearInterval(timer);
          timer = null;
        }
      };
    },
    get: () => now,
  };
})();
const still = () => () => {};
/** The shared clock while `active` (else it holds still). */
const useSecond = (active: boolean) => useSyncExternalStore(active ? secondClock.subscribe : still, secondClock.get);

/** Live statuses of a run still at work on its conversation (a new message steers into it). */
const WORKING: ReadonlySet<string> = new Set(["thinking", "queued", "running", "waiting_approval"]);

/** The sidebar of a DM with an agent, as its header's toggle reads it. */
export interface DmSideControl {
  open: boolean;
  /** It sits beside the chat (not over it, not given up to a thread or the agent's page). */
  docked: boolean;
  toggle: () => void;
}

/** Header and empty state of a channel, or of a DM (same layout). */
export interface ChannelChrome {
  /** A panel can reveal the original chat without opening a second copy of it. */
  onSeeInChannel?: (messageId: string, channelId: string) => boolean;
  /** A page's own header; a function gets the header search's way into its results and the sidebar (a DM's). */
  header?:
    | ReactNode
    | ((h: {
        onSearch: () => void;
        side: DmSideControl | null;
        searching: boolean;
        session?: ThreadSession | undefined;
      }) => ReactNode);
  emptyText?: ReactNode;
  /** Composer label/placeholder target, e.g. "Ada" instead of "#eng". */
  composerTarget?: string;
  /** A DM with this agent: it answers every message (optimistic "pensando…" is allowed). */
  dmAgentId?: string;
  /** A DM with this person: their face on my latest message once they read it. */
  dmPersonId?: string;
  /** The agent won't answer me: the composer is off and says why ("O Theo só responde a Walter."). */
  locked?: string;
  /** Beside `locked`: a way in (who manages agents lets themselves talk to it). */
  lockedAction?: ReactNode;
  /** Empty conversation: "Diga oi para o Theo". */
  emptyTitle?: string;
  /** Empty conversation: first messages to pick (they go to the composer). */
  suggestions?: string[];
  /** Above the messages (a thread's origin and context block). */
  top?: ReactNode;
  /**
   * At the conversation's top, above its first message once that is loaded, in place of its empty state and of the
   * no-AI banner (the right hand's greeting and first cards, ADR 0137, which say it themselves).
   */
  intro?: ReactNode;
  /** What the intro draws from (or who it is) is still loading: the conversation waits as its skeleton, then shows whole. */
  introPending?: boolean;
  /** The composer's label and placeholder ("Responder na thread"). */
  composerLabel?: string;
  /** In place of the composer (an archived thread's read-only note). */
  composerReplacement?: ReactNode;
  /** Under the composer (a mission someone only reads: "para pedir algo, peça para participar"). */
  composerNote?: ReactNode;
  /** Behind the composer and what sits on it, from the conversation's floor (a code session's light sky). */
  composerSky?: ReactNode;
  /** A thread in the panel beside its channel: a section, not the page's main. */
  panel?: boolean;
  /** A thread view where a person's reply makes it a "Responder" thread (`openThread` on the post). */
  openThread?: boolean;
  /**
   * A task's conversation (ADR 0145): "@" offers the whole workspace as one list (an agent that sees the task joins
   * it when mentioned), and the root, which stands for the task, isn't drawn.
   */
  task?: boolean;
  /**
   * Mounted but not on screen (a code session's other conversation, behind its tab, ADR 0215 §16): it marks nothing
   * read and still lets its notices show on the island.
   */
  away?: boolean;
}

const sameRuns = (a: LiveRun[], b: LiveRun[]) => a.length === b.length && a.every((r, i) => r === b[i]);
const sameList = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((r, i) => r === b[i]);

/** Going to a message: the page read around it (the server's largest), and how long it stays lit. */
const FOCUS_PAGE = 200;
const HIGHLIGHT_MS = 2400;
/** A scroll within this long after a wheel/touch/key/pointer counts as the person's. */
const GESTURE_MS = 1500;
/**
 * Scrolled up but idle this long (no wheel/touch/key/pointer on the list), or away from the window:
 * a new message brings the list to it instead of waiting behind the pill.
 */
const IDLE_CATCH_UP_MS = 20_000;
/** Older messages per scroll-up page. */
const OLDER_PAGE = 50;
/** Rows drawn above the ones on screen each time the person nears them (`revealAbove`). */
const REVEAL_ROWS = 25;
/** Messages a conversation pinned to its end keeps (`trimNow`): older ones come back as pages on scrolling up. */
export const MESSAGES_KEPT = 300;
/** Trimmed once this many more came, not at each one: every trim draws the conversation again. */
const TRIM_SLACK = 50;
/** Pinned this long, it lets go of what is far above. Returns how to call the wait off; a test ends it by hand. */
export const trimming = {
  wait(run: () => void): () => void {
    const timer = setTimeout(run, 10_000);
    return () => clearTimeout(timer);
  },
};
/** Older pages a channel already loaded, whether there are no more, and the message they lead into (`joins`). */
type OlderPages = { pages: MessageType[]; done: boolean; joins?: string };
/** Scrolls to a message on screen and gives it the soft highlight; false when it isn't there. */
function highlightMessage(scroller: HTMLElement | null, messageId: string) {
  const el = scroller?.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`);
  if (!scroller || !el) return false;
  centerChatItem(scroller, el);
  // A soft plate that fades (CSS; static with reduced motion), one at a time: a thread's root the conversation opened
  // at loses it when the thread sends the person on to a message of the conversation.
  // The unread divider can regroup a row after it lands. React replaces its class list then, so the
  // temporary highlight lives on a separate attribute, independent of the layout.
  for (const lit of scroller?.querySelectorAll("[data-message-focus]") ?? []) lit.removeAttribute("data-message-focus");
  el.setAttribute("data-message-focus", "");
  // Its time counts from the first frame that draws it, where its fade starts: counted from here, it also took what runs
  // before that frame (a page of rows just landed), and a tab in the background lost it before it was ever seen.
  requestAnimationFrame(() => setTimeout(() => el.removeAttribute("data-message-focus"), HIGHLIGHT_MS));
  return true;
}

/**
 * The composer with its text (`DraftStore`): a key typed draws this box and what depends on the text (the hint to
 * finish a handed task, the too-long notice, the send button's hold), never the conversation around it.
 */
function DraftComposer({
  draft,
  handed,
  uploading,
  finishingHint,
  longNotice,
  onTyped,
  silent,
  header,
  offer,
  escAgain,
  edit,
  channels,
  onSend,
  ...props
}: Omit<ComposerProps, "value" | "onChange" | "sendBlocked" | "notice"> & {
  draft: DraftStore;
  /** Text handed here to finish ("…para este cliente:"): `finishingHint` shows until the first key. */
  handed: string | undefined;
  uploading: boolean;
  finishingHint: ReactNode;
  longNotice: (text: string) => ReactNode;
  onTyped: (text: string) => void;
  /** Where no agent answers me (`nobodyAnswers`): said the first time I write there, by this key. */
  silent: string | undefined;
  /** What to do about an agent picked from outside the channel, while the text names it. */
  offer: { handle: string; line: ReactNode } | null;
  /** Esc was pressed once: what the second press does, over everything else while the box is empty. */
  escAgain: ReactNode;
  /** The box holds a message being edited: only its words change, so nothing else goes in and no agent is reached. */
  edit: Partial<ComposerProps> | null;
}) {
  const text = useDraftText(draft);
  const untold = nobodyAnswersSeen.useFresh(silent ?? "") && silent !== undefined;
  const finishing = handed !== undefined && /:\s*$/.test(handed) && text === handed;
  const tooLong = tooLongToSend(text);
  const locked = useLockedMentions(text);
  const sessions = useSessionSearch(text);
  const offered = offer && mentionsHandle(text, offer.handle) ? offer.line : null;
  const saysSilent = !header && !offered && !finishing && locked.length === 0 && untold && text.trim() !== "";
  return (
    <Composer
      {...props}
      channels={channels && { ...channels, search: (q) => [...channels.search(q), ...sessions(q)] }}
      header={
        (!text.trim() && escAgain) ||
        (header || offered ? (
          <>
            {header}
            {offered}
          </>
        ) : finishing ? (
          finishingHint
        ) : locked.length > 0 ? (
          <TalkComposerHint agents={locked} />
        ) : saysSilent ? (
          <NobodyAnswersHint />
        ) : undefined)
      }
      onSend={(...sent) => {
        if (saysSilent) nobodyAnswersSeen.mark(silent);
        onSend(...sent);
      }}
      value={text}
      onChange={(v) => {
        draft.set(v);
        if (!edit) onTyped(v);
      }}
      sendBlocked={uploading || tooLong}
      notice={tooLong ? longNotice(text) : undefined}
      {...edit}
    />
  );
}

/**
 * On top of the composer, what is in it: the message it answers, or a message of mine being edited (`reply` absent);
 * its × or Esc drops it. Marked so Esc goes here before the panel.
 */
function QuoteBar({ reply, onCancel }: { reply?: ReplyRef; onCancel: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="composer-quote ac-iconline" data-esc-layer="">
      {reply ? (
        <AnsweredLine reply={reply} />
      ) : (
        <>
          <Icon name="edit" size={16} />
          <span className="composer-quote__who">{t("channel.editing")}</span>
        </>
      )}
      <button
        type="button"
        className="composer-reply__close"
        aria-label={t(reply ? "channel.cancelReply" : "common.cancel")}
        onClick={onCancel}
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

/** A channel with real-time messages, streaming agent replies and inline approvals. */
export function ChannelPage({
  channelId,
  chrome,
  fallback,
  focusMessageId,
  adjustThreadId,
  thread,
}: {
  channelId: string;
  chrome?: ChannelChrome;
  /** "Ajustar trecho": the selection of this thread's range, in place of the timeline. */
  adjustThreadId?: string;
  /** Thread view: this thread's conversation (root and replies), with replies going to it. */
  thread?: ThreadInfo;
  /** Open at this message (a copied link): load around it, scroll to it and highlight it. */
  focusMessageId?: string;
  /** DMs may not be in the channel list: the page still works with this. */
  fallback?: Channel;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const router = useRouter();
  const channels = useChannels(org.id);
  const channel = channels.data?.find((c) => c.id === channelId) ?? fallback;
  // A DM's link (a message link copied there) names its channel: the DM's own page opens it, at the message.
  const dms = useDms(org.id);
  const dm = channel ? undefined : dms.data?.find((d) => d.channelId === channelId);
  // "#loja · Acme": the tab's title, the window's name in the app (Window menu, Mission Control). A personal
  // workspace's group conversation goes by its name as written (ADR 0159). A DM's and a thread's pages name their own.
  usePageTitle(channel && !fallback && !thread ? [`${isPersonal(org) ? "" : "#"}${channel.name}`] : null);

  if (channels.isPending && !fallback) return <ChannelSkeleton />;
  if (dm) {
    const search = {
      ...threadSearch(router.state.location.search as Record<string, unknown>),
      ...agentPanelSearch(router.state.location.search as Record<string, unknown>),
      ...filePanelSearch(router.state.location.search as Record<string, unknown>),
      ...(focusMessageId ? { m: focusMessageId } : {}),
    };
    return dm.with.type === "agent" ? (
      <Navigate
        to="/org/$orgId/dm/agent/$agentId"
        params={{ orgId: org.id, agentId: dm.with.id }}
        search={search}
        replace
      />
    ) : (
      <Navigate
        to="/org/$orgId/dm/person/$userId"
        params={{ orgId: org.id, userId: dm.with.id }}
        search={search}
        replace
      />
    );
  }
  if (!channel && dms.isPending) return <ChannelSkeleton />;
  if (!channel) {
    return (
      <main className="shell__main">
        <div className="page page--mid">
          <EmptyState
            icon="channel"
            size="page"
            title={t("channel.notFoundTitle")}
            actions={
              <Button asChild>
                <Link to="/">{t("empty.goHome")}</Link>
              </Button>
            }
          >
            {t("channel.notFound")}
          </EmptyState>
        </div>
      </main>
    );
  }
  return (
    // "Arquivos", "Ver plano", "Ver no arquivo": any mission card here opens the same files panel.
    <MissionPanelProvider>
      {/* A routine or a task an agent names here opens in its dialog over the conversation; leaving it closes it. */}
      <InPlaceProvider key={`${channel.id}:${thread?.id ?? ""}:${adjustThreadId ?? ""}`}>
        <ChannelView
          channel={channel}
          chrome={chrome}
          focusMessageId={focusMessageId}
          adjustThreadId={adjustThreadId}
          thread={thread}
        />
      </InPlaceProvider>
    </MissionPanelProvider>
  );
}

/**
 * The whole conversation loading (header, messages, composer) with the real layout, so nothing jumps when it
 * arrives: the header (a thread's two rows, as a page or in the panel), the same message rows the conversation shows
 * while its messages load, and the composer's box at its resting height (its text line and its toolbar, no bar in
 * it).
 */
export function ChannelSkeleton({
  thread,
  panel,
  dm,
}: {
  thread?: boolean;
  panel?: boolean;
  /** A DM's header: the face (an agent's square, a person's circle), the name and its line, the computer. */
  dm?: "agent" | "person";
} = {}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const Tag = panel ? "section" : "main";
  return (
    <Tag
      className={cx("shell__main shell__main--chat", panel && "thread-panel__chat")}
      data-width={panel ? undefined : chatWidthOf(org.chatPrefs)}
    >
      <SkeletonGroup label={t("common.loadingMessages")} className="channel__skeleton">
        {dm ? (
          <header className="channel__header">
            <NavToggle />
            <Skeleton shape={dm === "agent" ? "square" : "circle"} width={36} height={36} />
            <div className="thread-head__text">
              <span className="channel__skeleton-title ac-captop">
                <Skeleton width={140} height={14} />
              </span>
              <span className="channel__skeleton-meta">
                <Skeleton width={220} height={10} />
              </span>
            </div>
            {dm === "agent" && <Skeleton shape="block" width={88} height={28} />}
          </header>
        ) : thread ? (
          // `ThreadHeader`'s two rows: the bar (back to the channel as a page, who, where, ⋯ and, in the panel, full
          // screen and close), then the title.
          <header className={cx("channel__header thread-head thread-head--rows", panel && "thread-head--panel")}>
            <div className="thread-head__bar">
              {!panel && (
                <>
                  <NavToggle />
                  <Skeleton shape="block" width={28} height={28} />
                </>
              )}
              <span className="thread-head__who">
                <Skeleton shape="square" width={24} height={24} />
              </span>
              <span className="thread-head__place">
                <Skeleton width={72} height={10} />
              </span>
              {(panel ? [0, 1, 2] : [0]).map((i) => (
                <Skeleton key={i} shape="block" width={28} height={28} />
              ))}
            </div>
            <span className="channel__skeleton-title thread-head__skeleton-title">
              <Skeleton width={220} height={12} />
            </span>
          </header>
        ) : (
          // `ChannelHeader`'s rows: the # and the name on its line, the glyphs after them.
          <header className="channel__header">
            <NavToggle />
            <div className="ac-actline channel__line">
              <div className="channel__head-text">
                <span className="channel__title">
                  <span className="channel__skeleton-title">
                    <Skeleton shape="block" width={20} height={20} />
                  </span>
                  <span className="channel__skeleton-title">
                    <Skeleton width={140} height={14} />
                  </span>
                </span>
              </div>
              <div className="channel__acts">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} shape="block" width={20} height={20} />
                ))}
              </div>
            </div>
          </header>
        )}
        <div className="channel__messages">
          <div className="channel__spacer" aria-hidden="true" />
          <SkeletonConversationRows />
        </div>
        <div className="channel__composer">
          <div className="ac-composer channel__composer-skeleton" aria-hidden="true">
            <span className="channel__composer-skeleton-line" />
            <div className="ac-composer__tools">
              <Skeleton shape="block" className="channel__composer-skeleton-send" />
            </div>
          </div>
        </div>
      </SkeletonGroup>
    </Tag>
  );
}

function ChannelView({
  channel,
  chrome,
  focusMessageId,
  adjustThreadId,
  thread,
}: {
  channel: Channel;
  chrome?: ChannelChrome;
  focusMessageId?: string;
  adjustThreadId?: string;
  thread?: ThreadInfo;
}) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const dir = useDirectory(org.id);
  const rightHandLook = useRightHandLook();
  const rightHandId = useMemo(() => dir.agents.find(isRightHand)?.id, [dir.agents]);
  const isMember = channel.isMember;
  // An administrator reads every channel without joining it (ADR 0151): only what needs being in it waits for Entrar.
  const readable = isMember || (!chrome && can(org, "administrator"));
  // Only channels are in the channels list: a DM, a task, a file or a code session never is.
  const listed = useChannelsPick(org.id, (list) => list.some((c) => c.id === channel.id));
  const kind = thread?.channelKind ?? (listed ? "channel" : "dm");
  // Hydrate tier-2 per-chat snapshot synchronously (<1ms from Rust RAM / IndexedDB mirror) before query hooks mount.
  if (readable) hydrateSavedChat(org.id, channel.id);
  const members = useChannelMembers(org.id, channel.id, readable);
  const channelMessages = useMessages(org.id, channel.id, readable);
  // A DM with a person: their face on my latest message once they read it (live: `channel.read`).
  const reads = useDmReads(org.id, channel.id, Boolean(chrome?.dmPersonId) && isMember);
  const seenId = useMemo(
    () => (reads.data ? seenMessageId(channelMessages.data ?? [], me.user.id, reads.data) : null),
    [reads.data, channelMessages.data, me.user.id],
  );
  // Thread view: the thread's root and replies (the channel's page still holds my unsent replies).
  const threadMessages = useThreadMessages(org.id, thread && readable ? channel.id : undefined, thread?.id ?? "");
  const messages = thread ? threadMessages : channelMessages;
  // A coding task enriches its own thread in the normal panel. A task posted as a reply
  // in an existing discussion must leave that discussion's header and root alone.
  const session = useMemo(
    () =>
      thread && chrome?.openThread && readable ? codingRoot(threadMessages.data ?? [], channel.id, thread.id) : null,
    [thread, chrome?.openThread, readable, threadMessages.data, channel.id],
  );
  // Our notifications ask, under the message it follows in the channel's own list (never a thread's, never read only).
  const topLevel = useMemo(() => channelMessages.data?.filter((m) => !m.threadId), [channelMessages.data]);
  const pushAsk = usePushAsk(thread || !isMember ? undefined : topLevel);
  // Read from the server (a thread's root the channel held stands in until then: its replies are still unknown).
  const serverRead = messages.isSuccess && !messages.isPlaceholderData;
  // A thread whose replies are still loading: only their skeleton shows, never the root the channel holds above it,
  // which the replies would push out of view. It opens on them, at its end, in one paint.
  const repliesPending = Boolean(thread && messages.isPlaceholderData && thread.replyCount > 0);
  // An agent's DM whose setup checklist still reads its data, or whose first page is still loading: the intro shows with
  // the messages, never alone over their skeleton (the rows would then land under it and push it out of view).
  const introPending = Boolean(!thread && (chrome?.introPending || (chrome?.intro && messages.isLoading)));
  // The channel's threads: closed lines, context marks, markers (not in a thread view or while adjusting).
  const listsThreads = readable && !thread;
  const openThreads = useChannelThreads(org.id, channel.id, "all", listsThreads);
  const archivedThreads = useChannelThreads(org.id, channel.id, "archived", listsThreads);
  const threadList = useMemo(
    () => [...(openThreads.data?.threads ?? []), ...(archivedThreads.data?.threads ?? [])],
    [openThreads.data, archivedThreads.data],
  );
  // Live runs shown here: a thread view shows its own; the channel, those answering in the channel
  // (asked there). A thread's runs are in its panel; the channel shows its line. A "pensando…"
  // the app guessed hangs off the message sent: shown here when that message is in the channel.
  const topLevelIds = useMemo(
    () => new Set((channelMessages.data ?? []).flatMap((m) => (m.threadId ? [] : [m.id]))),
    [channelMessages.data],
  );
  const runVisible = useRef<(r: { threadId: string | null; provisional?: boolean }) => boolean>(() => true);
  runVisible.current = thread ? (r) => r.threadId === thread.id : (r) => inMainTimeline(r, topLevelIds);
  const scopedRuns = (s: StreamsState) => runsInChannel(s, channel.id).filter((r) => runVisible.current(r));
  const live = useLiveStore();
  const join = useJoinChannel(org.id, channel.id);
  // A newcomer's first #general greets them (ADR 0090), in the place of the day's greeting.
  const arrival = useArrival(channel);
  const arriving = arrival.show && !thread;
  const sendTyping = useTypingSender(channel.id, thread?.id);
  useOpenedConversation(channel.id, thread?.id);
  const sendIntent = useIntentSender(channel.id, thread?.id);
  // ⌘K "Pedir a um agente" leaves the text for this DM's composer.
  const draftKey = chrome?.dmAgentId ? `agent:${chrome.dmAgentId}` : null;
  // What I typed and didn't send stays in this browser: switching conversations or reloading keeps it. Only the box
  // reads it as it changes (`DraftComposer`): a key typed never draws this view.
  const draft = useComposerDraft(
    me.user.id,
    draftKeyOf(channel.id, thread?.id),
    draftKey ? peekDraft(draftKey) : undefined,
  );
  const setDraft = draft.set;
  const quoteKey = draftKeyOf(channel.id, thread?.id);
  // A first task handed with a blank at its end ("…para este cliente:"): a hint to finish it, gone at the first key.
  const [handed, setHanded] = useState(() => (draftKey ? peekDraft(draftKey) : undefined));
  // Stopping is immediate, nothing asked (what it did stays, "Continuar" picks it up): the composer's
  // button when the box is empty, or Esc twice anywhere on the page (composer empty, nothing open).
  const { canStop: mayStop, stop: stopRun } = useStopRun();
  const stoppableKey = useStreams((s) =>
    scopedRuns(s)
      .filter((r) => isStoppable(r) && !r.stopping)
      .map((r) => r.runId)
      .join(" "),
  );
  /** The most recent run at work here (anyone writing chooses "Juntar" or "Parar e mandar" for it). */
  const busyTarget = stoppableKey
    ? scopedRuns(live.get().streams)
        .filter((r) => isStoppable(r) && !r.stopping)
        .at(-1)
    : undefined;
  /** The most recent run here that I may stop. */
  const stopTarget = stoppableKey
    ? scopedRuns(live.get().streams)
        .filter((r) => isStoppable(r) && !r.stopping && mayStop(r))
        .at(-1)
    : undefined;
  const escAgain = useEscAgain(stopTarget?.runId);
  const escStopRef = useRef({ stopTarget, stopRun, escAgain, panel: Boolean(chrome?.panel) });
  escStopRef.current = { stopTarget, stopRun, escAgain, panel: Boolean(chrome?.panel) };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || draft.get().trim()) return;
      if (document.querySelector(OPEN_LAYER)) return;
      // An Esc in another field (the search, a card's answer) is that field's: the composer stops agents on its own.
      if (typingInField(e.target)) return;
      // An Esc from a panel is that panel's, and one from the conversation beside a thread isn't the thread's.
      const inPanel = e.target instanceof Element && Boolean(e.target.closest(".thread-panel"));
      const { stopTarget: target, stopRun: stop, escAgain: again, panel: isPanel } = escStopRef.current;
      if (!target || inPanel !== isPanel) return;
      e.preventDefault();
      if (!e.repeat && again.press()) stop(target);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draft]);
  // "Ir para" from another conversation's results: they stay open here.
  const carry = useSearchCarry();
  const [carried] = useState(() => {
    const search = carry?.current;
    return search?.channelId === channel.id && !thread ? search : null;
  });
  // The thread open in the panel beside the channel ("Responder", a thread's line); `reply`: to its composer.
  const [panel, setPanel] = useThreadPanel(!thread);
  // "Responder" in a thread view: the next message from here answers this one (`meta.replyTo`).
  const [quote, setQuote] = useState<MessageType | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const edit = useMessageEdit(org.id, composer);
  // What the box shows: the message being edited, else what I was writing.
  const box = edit.draft ?? draft;
  const cancelEdit = useRef(edit.cancel);
  cancelEdit.current = edit.cancel;
  const editing = edit.message !== null;
  // Before the panel's Esc, whose close the bar holds back (`data-esc-layer`), and before the composer's, which stops
  // an agent: spent here, they see it taken.
  useEffect(() => {
    if (!quote && !editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || composes(e)) return;
      if (document.querySelector(OPEN_LAYER)) return;
      // From the buttons over the selected words, Esc goes back to the words.
      if (e.target instanceof Element && e.target.closest(".ac-formatbar")) return;
      // The composer's Esc lets go of the reply first; another field's (the search, a card's answer) is that field's.
      if (typingInField(e.target) && !(e.target as Element).closest('[id^="composer-"]')) return;
      e.preventDefault();
      if (editing) cancelEdit.current();
      else setQuote(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [quote, editing]);
  // The header search's results, in the same panel (one panel at a time; a thread a hit opened goes over them).
  const [searchOpen, setSearchOpen] = useState(Boolean(carried));
  // The thread a hit opened: it goes over the results, where any other thread takes their place.
  const hitThread = useRef(carried?.thread);
  // Sync carried search results when a pooled `<Activity>` conversation re-activates (or clear stale ones on return).
  useEffect(() => {
    if (thread || !carry) return;
    const next = carry.current;
    if (next?.channelId === channel.id) {
      hitThread.current = next.thread;
      setSearchOpen(true);
    } else {
      hitThread.current = undefined;
      setSearchOpen(false);
    }
  }, [carry, channel.id, thread]);
  useEffect(() => {
    if (!searchOpen || !carry) return;
    return () => {
      if (carry.current?.channelId === channel.id) carry.current = null;
    };
  }, [searchOpen, carry, channel.id]);
  // "Ver perfil" (a DM's header, the profile card): the agent's page in the same place, at a tab when a card asks
  // (its memory, at the item it names); one panel at a time. The agent and its tab are the URL's, so Back, Forward and
  // a reload keep it; the item and the opener asking again to close it (`close`, counted, so unsaved edits ask first)
  // are this page's.
  const [agentPlace, setAgentPlace] = useAgentPanel(!chrome?.panel);
  const [profileAsk, setProfileAsk] = useState<{ agentId: string; item?: string; close?: number } | null>(null);
  const profile = useMemo<(AgentPanelPlace & { item?: string; close?: number }) | null>(
    () =>
      agentPlace && {
        ...agentPlace,
        ...(profileAsk?.agentId === agentPlace.agentId ? { item: profileAsk.item, close: profileAsk.close } : {}),
      },
    [agentPlace, profileAsk],
  );
  const profileNow = useRef(profile);
  profileNow.current = profile;
  // Closed by the URL (Back, a thread taking its place): a close asked before would close it again on Forward.
  const profileShown = agentPlace?.agentId;
  useEffect(() => {
    if (!profileShown) setProfileAsk(null);
  }, [profileShown]);
  const askProfileClose = useCallback(() => {
    const agentId = profileNow.current?.agentId;
    if (!agentId) return;
    setProfileAsk((ask) =>
      ask?.agentId === agentId ? { ...ask, close: (ask.close ?? 0) + 1 } : { agentId, close: 1 },
    );
  }, []);
  // What had the focus when the profile opened: it gets it back when the panel closes.
  const profileOpener = useRef<HTMLElement | null>(null);
  const closeProfile = useCallback(() => {
    setAgentPlace(null);
    setProfileAsk(null);
    const opener = profileOpener.current;
    profileOpener.current = null;
    // After the frame: a closing "Descartar e sair" dialog hands focus back when it unmounts, to a page that's gone.
    requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus();
    });
  }, [setAgentPlace]);
  // The conversation stays in use beside the page: what would take the panel's place asks first over unsaved edits.
  const profileKeeps = useCallback(() => {
    if (!queryVisible(".thread-panel [data-dirty]")) return false;
    askProfileClose();
    return true;
  }, [askProfileClose]);
  // A thread the URL brings back (Back, Forward) takes the search's place like one opened from here (the URL holds one
  // panel: a thread or an agent's page).
  const panelId = panel?.id;
  useEffect(() => {
    if (panelId && panelId !== hitThread.current) setSearchOpen(false);
  }, [panelId]);
  // A question an agent asked another from here, opened from its line in the reply ("Theo ⇄ Iris"): a dialog over
  // the conversation, whatever pane is open beside it.
  const [consult, setConsult] = useState<{ id: string; group?: readonly ConsultPairItem[] } | null>(null);
  const consultId = consult?.id ?? null;
  // A DM with an agent: its tasks (ADR 0128), from the pill in the header; one panel too, any other one closes it.
  const [tasksOpen, setTasksOpen] = useState(false);
  // A live file opened from a preview here (a thread's over it too): docked beside the conversation, one panel too.
  const [filePlace, setFilePlace] = useFilePanel(!thread);
  const outerFile = useContext(FilePanelContext);
  const openFilePanel = useCallback(
    (fileId: string, version?: number) => {
      if (profileKeeps()) return;
      setSearchOpen(false);
      setFilePlace({ fileId, ...(version ? { version } : {}) });
    },
    [profileKeeps, setFilePlace],
  );
  const closeFilePanel = useCallback(() => setFilePlace(null), [setFilePlace]);
  useEffect(() => {
    if (panel || profile || searchOpen || filePlace) setTasksOpen(false);
  }, [panel, profile, searchOpen, filePlace]);
  const toggleTasks = useCallback(() => {
    if (profileKeeps()) return;
    setPanel(null);
    setAgentPlace(null);
    setFilePlace(null);
    setSearchOpen(false);
    setTasksOpen((open) => !open);
  }, [profileKeeps, setPanel, setAgentPlace, setFilePlace]);
  const outerPanel = useOpenAgentPanel();
  const openAgentPanel = useCallback(
    (agentId: string, tab?: AgentTab, item?: string) => {
      if (profileKeeps()) return;
      setSearchOpen(false);
      const open = profileNow.current;
      // Its opener again (no tab, or the tab it is on) closes it.
      if (open?.agentId === agentId && (!tab || tab === (open.tab ?? "overview")) && open.item === item)
        return askProfileClose();
      profileOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setProfileAsk({ agentId, item });
      setAgentPlace({ agentId, tab });
    },
    [profileKeeps, askProfileClose, setAgentPlace],
  );
  // A sidebar row's settings button, an agent's picture: its page beside this conversation, or beside its own once it
  // shows.
  const shownAgent = profile?.agentId;
  useEffect(() => {
    if (chrome?.panel) return;
    const open = () => {
      const ask = takeAgentPanel();
      if (ask && !(ask.keep && ask.agentId === shownAgent)) openAgentPanel(ask.agentId, ask.tab);
    };
    open();
    return onAgentPanel(open);
  }, [chrome?.panel, openAgentPanel, shownAgent]);
  // "Mudar algo" on a mission's plan: the next message goes to its executor ("Respondendo: Plano").
  const [missionReply, setMissionReply] = useState<{ missionId: string; label: string } | null>(null);
  // `/summary` and `/plan`: a card only I see, under the conversation.
  const [ephemeral, setEphemeral] = useState<{ kind: "summary" | "plan"; missionId: string } | null>(null);
  // `/mission` with several agents and none named: "Nova missão" with the goal filled in.
  const [missionDraft, setMissionDraft] = useState<string | null>(null);
  // Once per conversation (and whenever a pooled `<Activity>` conversation re-activates, or a newly created agent's
  // directory entry arrives): apply any pending handed draft (`setDraftFor`) and place the cursor at the end.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on opening / re-activation; a thread takes focus
  useEffect(() => {
    const box = composer.current;
    const nextHanded = draftKey ? peekDraft(draftKey) : undefined;
    if (nextHanded) {
      // Text handed here is for the person to finish, whatever else holds the focus.
      setDraft(nextHanded);
      setHanded(nextHanded);
      if (box) focusAtEnd(box);
    } else if (box && !panel && mayTakeFocus()) {
      focusAtEnd(box);
    }
    if (draftKey) clearDraft(draftKey);
  }, [draftKey]);
  // A printable key typed on the conversation, outside any field, goes into its box. Space, Enter, the arrows and the
  // page keys stay the list's, and a key with ⌘, Ctrl or Alt is a shortcut.
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const box = composer.current;
      if (!box || box.disabled || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || composes(e)) return;
      if (!/^\S$/u.test(e.key) || typingInField(e.target) || box.closest("[data-voice]")) return;
      // The innermost conversation the key landed in (a thread's panel sits inside its channel); none: the page's. Its
      // own row in the sidebar, clicked again, holds the focus and does nothing with a letter.
      const on = e.target instanceof Element ? e.target : null;
      const at = on?.closest(".shell__main--chat");
      if (at ? at !== root.current : chrome?.panel || (on !== document.body && !on?.matches('a[aria-current="page"]')))
        return;
      // A side panel over it (an agent's page, the search's results, its tasks) is not the conversation.
      const side = at && (e.target as Element).closest(".thread-panel");
      if (side && at.contains(side)) return;
      if (mayTakeFocus()) focusAtEnd(box);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chrome?.panel]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const membersColumn = useMembersColumn();
  const dmSidebar = useDmSidebar();
  // The conversation's page: the docked right column stands beside it, a sheet of its own on the work's (`SideSheet`).
  const [page, setPage] = useState<HTMLElement | null>(null);
  // When the person last opened or closed the column by hand.
  const columnMoved = useRef(0);
  const pageRef = useCallback((el: HTMLElement | null) => {
    root.current = el;
    // Activity detaches refs while hidden, including the docked portal's. Keep its host so revealing
    // a conversation restores both sheets in one commit, with the details still scrolled into place.
    if (el) setPage(el);
  }, []);
  // Opened from a sidebar row's "Adicionar pessoas ou agentes": straight to adding, and closing that closes it all.
  const [addFirst, setAddFirst] = useState(false);
  // The members column's "Adicionar pessoa ou agente": the details' add flow alone, as from a sidebar row.
  const addsMembers = isMember && managesChannel(channel, me.user.id, org);
  const addMembers = () => {
    setAddFirst(true);
    setDetailsOpen(true);
  };
  // "Editar canal" from the sidebar's right click: the details open once this channel shows.
  useEffect(() => {
    if (chrome?.header) return;
    const open = () => {
      const ask = takeChannelDetails(channel.id);
      if (!ask) return;
      setAddFirst(ask === "add");
      setDetailsOpen(true);
    };
    open();
    return onChannelDetails(open);
  }, [channel.id, chrome?.header]);
  // An agent mentioned from outside the channel: offer to ask it once or to add it. The ones the message asks once.
  const [offer, setOffer] = useState<string | null>(null);
  const [askOnce, setAskOnce] = useState<string[]>([]);
  // Whom the next message answers or asks lives in this view alone: a reload would send it as an ordinary one.
  const aimed = quote !== null || missionReply !== null || askOnce.length > 0;
  useEffect(() => (aimed ? holdReload() : undefined), [aimed]);
  const dropAsk = (id: string) => setAskOnce((ids) => ids.filter((x) => x !== id));
  const dmRead = useDms(org.id).data?.find((d) => d.channelId === channel.id);
  // A DM, its threads and the chat beside its call.
  const isDm = Boolean(chrome?.dmAgentId || chrome?.dmPersonId || thread?.channelKind === "dm" || dmRead);
  // A thread of a DM tells whose it is by who is in it.
  const peopleOnly = Boolean(chrome?.dmPersonId) || (isDm && members.data?.some((m) => m.type === "agent") === false);
  const mentionSearch = useMentionSearch(
    chrome?.task ? undefined : members.data,
    peopleOnly ? "people" : isDm ? "dm" : "channel",
    offersEveryone(org, isDm),
  );
  const channelSearch = useChannelSearch();
  // The live file beside its own conversation (ADR 0199): what is selected there rides on the next message, and its
  // buttons ("Pedir ao Atlas") put their words in this composer.
  const fileTalk = useFileTalk();
  const fileHere = fileTalk && thread && fileTalk.rootId === thread.id ? fileTalk : null;
  const prefill = fileHere?.prefill ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per request (its key); the draft is read as it is then
  useEffect(() => {
    if (!prefill || !fileHere) return;
    const words = prefill.text;
    // What was typed stays after the agent's @; the same request twice doesn't write it twice.
    setDraft((now) => (now.trim() ? (now.startsWith(words.trim()) ? now : `${words}${now}`) : words));
    fileHere.tookPrefill();
    requestAnimationFrame(() => {
      const box = composer.current;
      if (!box) return;
      box.focus({ preventScroll: true });
      box.setSelectionRange(box.value.length, box.value.length);
    });
  }, [prefill?.key]);
  // "Citar" in the file (a document's words): a quote of it in this composer, once per request (its key).
  const fileQuote = fileHere?.quoted ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per request (its key)
  useEffect(() => {
    if (!fileQuote || !fileHere) return;
    fileHere.tookQuote?.();
    latestActions.current.quote(fileQuote.text, { kind: "file", artifactId: fileHere.artifactId });
  }, [fileQuote?.key]);
  // "Sobre C2:D6 em Custos" over the composer, as "Respondendo a" shows; × drops it.
  const aboutBar = fileHere?.about ? (
    <LiveQuoteBar
      kind={fileHere.kind}
      selection={fileHere.about}
      thumb={fileHere.aboutThumb}
      onDrop={() => {
        fileHere.dropAbout();
        composer.current?.focus();
      }}
    />
  ) : null;
  const emojiPicker = useEmojiLabels();
  const emojiLabels = useMemo(() => ({ ...emojiPicker, button: t("channel.emoji") }), [emojiPicker, t]);
  const formatLabels: ComposerFormatLabels = useMemo(
    () => ({
      ...(Object.fromEntries(FORMAT_KINDS.map((k) => [k, t(`composer.format.${k}`)])) as Record<FormatKind, string>),
      toolbar: t("composer.format.toolbar"),
      linkText: t("composer.format.linkText"),
    }),
    [t],
  );
  useChannelRealtime(org.id, channel.id, readable);
  useNoAiAutoOpen(channel.id, isMember);

  const channelAgents = useMemo(
    () =>
      (members.data ?? [])
        .filter((m) => m.type === "agent")
        .map((m) => dir.agentById.get(m.id))
        .filter((a): a is Agent => Boolean(a)),
    [members.data, dir.agentById],
  );
  const silence = can(org, "talk_to_agents") && nobodyAnswers(channelAgents);
  // What the channel suggests or picks for me goes to an agent that answers me (`canTalk`: who manages agents can't
  // talk to a locked one either), one people can read: a handle that is an id only when every agent's is.
  const queueMachine = useAgentsMachineId(useMemo(() => channelAgents.map((a) => a.id), [channelAgents]));
  const talkable = channelAgents.filter(canTalk);
  const suggestedAgent = talkable.find((a) => !isIdHandle(a.handle)) ?? talkable[0];
  const channelPeople = useMemo(
    () =>
      (members.data ?? [])
        .filter((m) => m.type === "person")
        .map((m) => dir.memberById.get(m.id))
        .filter((p): p is Member => Boolean(p)),
    [members.data, dir.memberById],
  );
  // A personal workspace's group conversation (ADR 0159, amendment of 2026-11-26): a cover at its start, its name as
  // written where a channel says "#nome".
  const groupConversation = isPersonal(org) && !chrome;
  const composerTarget = chrome?.composerTarget ?? (groupConversation ? channel.name : undefined);

  /** Agents of this channel the text mentions (instant "pensando…" before the server answers). */
  const mentioned = (body: string) =>
    tokenizeBody(body)
      .flatMap((tok) => (tok.type === "mention" ? [dir.agentByHandle.get(tok.handle.toLowerCase())] : []))
      .filter((a): a is Agent => Boolean(a && canTalk(a) && channelAgents.some((c) => c.id === a.id)))
      .map((a) => a.id);

  const toast = useToast();
  const planToast = usePlanToast();
  const qc = useQueryClient();
  const viewer = useMaybeArtifactViewer();
  const post = usePostMessage(org.id, channel.id, {
    me: { id: me.user.id },
    mentioned,
    // Optimistic "pensando…" only for an explicit @mention or an agent DM. Anything else is the
    // router's call: wait for `message.routed` / `agent.thinking` from the server.
    onOptimistic: (local) => {
      const agents = local.mentionedAgentIds.length
        ? local.mentionedAgentIds
        : chrome?.dmAgentId && !chrome.locked
          ? [chrome.dmAgentId]
          : [];
      // An agent already at work here takes the message into that work ("lê na próxima pausa"): the
      // server starts no second run, so no second "pensando…" (a DM: any of its runs here; a thread: there).
      const atWork = (agentId: string) =>
        Object.values(live.get().streams.runs).some(
          (r) =>
            !r.provisional &&
            r.agentId === agentId &&
            r.channelId === channel.id &&
            WORKING.has(r.status) &&
            (chrome?.dmAgentId ? true : Boolean(local.threadId) && r.threadId === local.threadId),
        );
      const fresh = agents.filter((id) => !atWork(id));
      if (fresh.length > 0) live.expect(channel.id, local.id, fresh, local.threadId ?? undefined);
      // No one guessed in a channel with agents: the router picks, and its `message.routed` always follows. The
      // clock at once, as its own `message.routing` says; a GIF or a sticker alone routes to nobody, so no clock.
      else if (agents.length === 0 && !chrome?.dmAgentId && channelAgents.length > 0 && !isMediaAlone(local))
        live.apply({ type: "message.routing", channelId: channel.id, messageId: local.id, step: "plan" });
    },
    onSent: (message, local) => live.retarget(local.id, message.id),
    // A thread archived meanwhile (`thread.archived`), GIFs or stickers turned off or a GIF gone (`message.media_*`):
    // say so in the person's language. Without a connection (or with the server restarting) it waits instead, "sai
    // quando a conexão voltar" (`useSendWaiting`).
    onFailed: (error) => {
      const code = errorCode(error);
      if (code?.startsWith("thread.") || code?.startsWith("message.media_") || code === "message.reply_not_found")
        toast.show(errorText(t, error), "error");
    },
  });
  const { send, retry } = sendHelpers(post);
  const sendVoice = useSendVoice(org.id, channel.id, {
    me: { id: me.user.id },
    // The recording stays on its "Não enviada" row, which says why and sends it again: only the plan's way out shows
    // here. A failure on our side goes to the error reports (the server's own report has the request).
    onRefused: (error) => {
      if (errorCode(error) === "voice.plan") planToast(t("voice.plan"));
      if (error instanceof ApiError && error.status >= 500) reportError(error);
    },
  });

  const api = useApi();
  // Reading the channel marks it read: the sidebar's badges (channel and DM) clear at once. Only while the tab is
  // in view: an answer arriving in a tab left in the background is unread, and its notification pushes (ADR 0071).
  const markChannelRead = useMarkChannelRead(org.id).mutate;
  // Behind another of its session's conversations (ADR 0215 §16): not on screen, so it is neither read nor held.
  const away = Boolean(chrome?.away);
  // On screen, this conversation raises no notice on the island (ADR 0071 §9): its messages already show here.
  const screenThread = thread?.id ?? null;
  useEffect(
    () => (away ? undefined : holdOnScreen({ channelId: channel.id, threadId: screenThread })),
    [channel.id, screenThread, away],
  );
  const lastId = lastPostedId(channelMessages.data);
  // A reply in one of its threads counts in the channel's mark and is no message of this timeline: read again on it.
  const threadReplies = useThreadActivity(org.id, channel.id);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a thread's reply marks the channel read again
  useEffect(() => {
    if (away || !isMember || !lastId) return;
    return onInView(() => markChannelRead(channel.id));
  }, [markChannelRead, channel.id, isMember, lastId, threadReplies, away]);
  // A thread open in view: its replies are read (its unread and the Threads mark clear, on every device).
  const markThreadRead = useMarkThreadRead(org.id).mutate;
  const threadId = thread?.id;
  const lastReplyId = threadId && !threadMessages.isPlaceholderData ? lastPostedId(threadMessages.data) : undefined;
  useEffect(() => {
    if (away || !threadId || !isMember || !lastReplyId) return;
    return onInView(() => markThreadRead(threadId));
  }, [markThreadRead, threadId, isMember, lastReplyId, away]);

  // Person messages loaded over HTTP start their receipts.
  useEffect(() => {
    if (messages.data) live.seed(messages.data);
  }, [messages.data, live]);

  // Older pages, loaded on scroll-up. Kept in the query cache, so they belong to this session: signing
  // out clears them, and they never show to whoever signs in next in the same tab.
  const olderKey = keys.olderPages(org.id, channel.id);
  const [older, setOlder] = useState<MessageType[]>(() => qc.getQueryData<OlderPages>(olderKey)?.pages ?? []);
  const [olderState, setOlderState] = useState<"idle" | "loading" | "done">(() =>
    qc.getQueryData<OlderPages>(olderKey)?.done ? "done" : "idle",
  );
  // The time of the latest page's first message when the older pages were read against it: they hold every message
  // before it, back to their own first. A latest page read whole since can start past it.
  const [joins, setJoins] = useState(() => qc.getQueryData<OlderPages>(olderKey)?.joins);
  // Counts the times the pages above were replaced (the round button, a trim, the page around a message): a page asked
  // for before then is dropped as it lands, as nothing there joins it.
  const olderEpoch = useRef(0);
  // A page asked for, until it answers: a wheel and the scroll it brings, in one frame, both read the state still idle.
  const olderAsked = useRef(false);
  // Going to a message shows the page around it (`older`, with the newer pages read below it): joined to the latest
  // page where they meet, else on its own (`gap`), newer pages coming as the person scrolls down until they reach it.
  // Decided against the latest page as it is now: a saved copy that showed first gives way to the server's page, which
  // can start before the page around the message or after its end.
  const [aroundPage, setAroundPage] = useState(false);
  const latestStart = channelMessages.data?.find((m) => !m.local)?.createdAt;
  const aroundEnd = aroundPage ? older.at(-1)?.createdAt : undefined;
  const gap = aroundEnd !== undefined && latestStart !== undefined && aroundEnd < latestStart;
  // What stands above the latest page: older pages, or the page around a message up to where the latest page starts.
  const above = useMemo(
    () => (gap || latestStart === undefined ? older : older.filter((m) => m.createdAt < latestStart)),
    [gap, older, latestStart],
  );
  const [newerLoading, setNewerLoading] = useState(false);
  const anchor = useRef<{ row: HTMLElement; top: number } | null>(null);
  /** Keeps what's on screen where it is as older rows land: the list moves down by what lands above its first row. */
  const keepPlace = () => {
    const el = scroller.current;
    const row = el?.querySelector<HTMLElement>(".ac-msg");
    if (el && row) anchor.current = { row, top: topInList(el, row) };
  };
  // An older page's rows on their way (`loadOlder`'s transition): a commit before theirs keeps the anchor for them.
  const olderComing = useRef(false);
  // Opening at its end, a conversation draws its last rows, and those above as the person scrolls up to them
  // (`revealAbove`). Every row at once: going to a message among those not drawn yet (`jumpTo`), older pages, or a list
  // with no layout to read.
  const [drawAll, setDrawAll] = useState(false);
  // The first row drawn, by its key, once the person scrolled up or rows above came: new messages below move nothing
  // above what they read. Until then, the last rows (`firstTimelineRow`), which move down as new messages come.
  const [drawnTop, setDrawnTop] = useState<string | null>(null);
  // Rows above on their way (`revealAbove`'s transition), by the key they start at: a commit before theirs keeps the
  // anchor for them.
  const revealTo = useRef<string | null>(null);
  // Full once, the latest page is still a page when a row of it is deleted: only reading above it tells what is there.
  const [wasFull, setWasFull] = useState(false);
  if (!wasFull && (messages.data?.length ?? 0) >= MESSAGES_PAGE) setWasFull(true);
  const shortPage = !wasFull && messages.data !== undefined && messages.data.length < MESSAGES_PAGE;
  const loadOlder = (limit = OLDER_PAGE) => {
    // A thread view loads its whole conversation at once.
    if (thread || olderState !== "idle" || olderAsked.current || !messages.data) return;
    const oldest = above[0] ?? messages.data[0];
    // A latest page shorter than a page starts the conversation (`startLoaded`), or is a saved copy's newest messages:
    // nothing to read above it either way, and the server's full page, once in, reads on.
    if (!oldest || (above.length === 0 && shortPage)) return;
    const epoch = olderEpoch.current;
    const joined = older.length === 0 ? oldest.createdAt : joins;
    if (opensAtEnd && !drawAll) setDrawAll(true);
    olderAsked.current = true;
    setOlderState("loading");
    api.chat
      .messages(org.id, channel.id, { before: oldest.createdAt, limit, onCards: cardsInto(qc, org.id) })
      .finally(() => {
        if (epoch === olderEpoch.current) olderAsked.current = false;
      })
      .then((page) => {
        if (epoch !== olderEpoch.current) return;
        keepPlace();
        olderComing.current = true;
        // Drawn in slices: fifty rows in one task would hold the page still while the person scrolls on.
        startTransition(() => {
          setOlder((prev) => {
            const known = new Set(prev.map((m) => m.id));
            const next = [...page.filter((m) => !known.has(m.id)), ...prev];
            if (!aroundPage)
              qc.setQueryData<OlderPages>(olderKey, { pages: next, done: page.length < limit, joins: joined });
            return next;
          });
          setJoins(joined);
          setOlderState(page.length < limit ? "done" : "idle");
        });
      })
      .catch(() => {
        if (epoch === olderEpoch.current) setOlderState("idle");
      });
  };
  /** The pages above leave (back to the latest page, a trim): a page on its way for them is dropped (`olderEpoch`). */
  const dropOlder = () => {
    olderEpoch.current += 1;
    olderAsked.current = false;
    setOlder([]);
    setJoins(undefined);
    setAroundPage(false);
    setOlderState("idle");
    qc.removeQueries({ queryKey: olderKey, exact: true });
  };
  /**
   * Shows the page around a message (`aroundPage`). Kept out of the older pages' cache: where it meets the latest page
   * can still change.
   */
  const showAround = (page: MessageType[]) => {
    // Asked before the latest page landed, it can land after that page brought the message on screen: above it.
    keepPlace();
    dropOlder();
    setOlder(page);
    setAroundPage(true);
  };
  const deleteMessage = useDeleteMessage(org.id);
  const restoreMessage = useRestoreMessage(org.id);
  /**
   * What a message above the latest page says now; one back from a delete, or the place it keeps, goes where it was
   * (`back`: `withChanged`'s).
   */
  const changeOlder = (message: MessageType, back = true) =>
    setOlder((list) => {
      const next = withChanged(list, message, back);
      if (!back) return next;
      const [first, last] = [next[0], next.at(-1)];
      if (message.threadId || !first || !last || next.some((m) => m.id === message.id)) return next;
      const reached = olderState === "done" || first.createdAt < message.createdAt;
      return reached && (!gap || message.createdAt < last.createdAt) ? upsertMessage(next, message) : next;
    });
  const leaveOlder = (gone: Parameters<typeof withoutMessage>[1]) => {
    const held = older.find((m) => m.id === gone.messageId);
    if (held) rememberPlace(qc, held);
    setOlder((list) => withoutMessage(list, gone));
    if (gone.tombstone) return changeOlder(gone.tombstone);
    // The latest page's first message: the pages above lead into the next one now.
    const [first, next] = (channelMessages.data ?? []).filter((m) => !m.local);
    if (first?.id === gone.messageId && next)
      setJoins((at) => (at !== undefined && at >= first.createdAt && at < next.createdAt ? next.createdAt : at));
  };
  /** The message being answered was deleted: the bar and what is sent say so, and hold none of its words. */
  const answeredGone = (id: string) =>
    setQuote((q) => (q?.id === id ? { ...q, body: "", meta: {}, deleted: true } : q));
  useChannelEvents(channel.id, readable && (older.length > 0 || editing || quote !== null), (event) => {
    if (event.type === "message.created") {
      if (event.changedMessage) changeOlder(event.changedMessage);
      // Too long for its event: read alone, as only the latest page is read again for it.
      else if (event.changed && !event.message && !event.threadId && older.length > 0)
        void api.chat
          .messages(org.id, channel.id, { around: event.messageId, limit: 1 })
          .then((page) => {
            const now = page.find((m) => m.id === event.messageId);
            if (!now) return;
            changeMessage(qc, org.id, now);
            changeOlder(now);
          })
          .catch(() => undefined);
      const threadId = repliedThread(event);
      const place = threadId ? leftPlace(qc, threadId) : undefined;
      if (place && !older.some((m) => m.id === place.id)) changeOlder(place);
      return;
    }
    if (event.type !== "message.deleted") return;
    if (edit.message?.id === event.messageId) edit.stop();
    answeredGone(event.messageId);
    leaveOlder(event);
  });
  const loadNewer = () => {
    const newest = older.at(-1);
    if (!gap || newerLoading || !newest) return;
    const epoch = olderEpoch.current;
    setNewerLoading(true);
    api.chat
      .messages(org.id, channel.id, { after: newest.createdAt, limit: OLDER_PAGE, onCards: cardsInto(qc, org.id) })
      .then((page) => {
        if (epoch !== olderEpoch.current) return;
        setOlder((prev) => {
          const known = new Set(prev.map((m) => m.id));
          return [...prev, ...page.filter((m) => !known.has(m.id))];
        });
        // The conversation's end reached: one list with the latest page, whatever that page holds.
        if (page.length < OLDER_PAGE) setAroundPage(false);
      })
      .catch(() => undefined)
      .finally(() => setNewerLoading(false));
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when older rows were prepended, or more rows drawn above
  useLayoutEffect(() => {
    const el = scroller.current;
    const a = anchor.current;
    // `loadOlder`'s transition ends the loading as its rows land, and `revealAbove`'s as its rows do.
    if (olderState !== "loading") olderComing.current = false;
    if (revealTo.current === drawnTop) revealTo.current = null;
    // Rows that came above a list pinned to its end: it stays there (Safari doesn't anchor).
    if (stick.current && !a) {
      if (el && drawnTop !== null) followRef.current();
      return;
    }
    if (!el || !a) return;
    anchor.current = null;
    // Other rows drawn first (every row at once): theirs are held from the row's place now.
    if ((olderComing.current || revealTo.current !== null) && a.row.isConnected)
      anchor.current = { row: a.row, top: topInList(el, a.row) };
    // Scroll anchoring already moved a list that isn't at its very top (Chromium, measured: also when only read here),
    // where a row on screen let it: rows drawn above right as the list reached them have none (`anchorOnScreen`).
    if (anchorsScroll() && el.scrollTop > 0 && anchorOnScreen(el)) return;
    // By what came above, not back to where the list was: the person may have scrolled on since the page was asked for.
    if (a.row.isConnected) listMover(el).by(topInList(el, a.row) - a.top);
  }, [older, drawAll, drawnTop]);
  // Older pages reached the conversation's first message (or it has no older ones): what stands above that message, a
  // group's cover or a DM's intro, shows only then. Shown sooner, older messages would land under it, and the list,
  // holding it in place, would push what the person reads down by a page.
  const startLoaded = olderState === "done" || (shortPage && above.length === 0 && !gap);

  // Every thread with replies is one line under its root; its replies live in the panel.
  const threadLines = useMemo(() => {
    const lines = new Map<string, { thread: ThreadInfo; count: number }>();
    for (const x of threadList) {
      // A range thread has its marker, a mission its card, a closed thread its own line (under its root when it
      // closed by itself).
      if ((x.state !== "open" && !closedByItself(x)) || x.context || x.mission || x.replyCount === 0) continue;
      lines.set(x.id, { thread: x, count: x.replyCount });
    }
    return lines;
  }, [threadList]);
  // The channel's messages: only what was said in the channel (agents asked there answer there).
  const channelList = useMemo(() => {
    if (thread) return null;
    const top = withoutMovedRequests(gap ? older : mergeTimeline([...above, ...(channelMessages.data ?? [])], []));
    const hidden = hiddenByThreads(threadList, top);
    // My replies from the panel wait in the channel's page until sent: they belong to the thread.
    const visible = top.filter((m) => !m.threadId && !hidden(m));
    return { visible, lines: threadLines };
  }, [thread, older, above, gap, channelMessages.data, threadList, threadLines]);
  // The channel's threads as the timeline draws them (none in a thread view). Every row reads this context, so it
  // must not change with the messages: a new message or an older page would draw every row again.
  const threadsView = useMemo<ChannelThreadsView | null>(() => {
    if (thread) return null;
    return {
      byId: new Map(threadList.filter((x) => x.state !== "archived").map((x) => [x.id, x])),
      lines: threadLines,
    };
  }, [thread, threadList, threadLines]);
  const threadsStore = useValueStore(threadsView);
  const timeline = useMemo(() => {
    if (thread) {
      // The thread's conversation. One made from a range: not its root (the channel's marker) nor the
      // moved messages (written before the root; the context block lists them).
      const mine = (channelMessages.data ?? []).filter((m) => m.local && m.threadId === thread.id);
      // A task's conversation: not its root, which stands for the task beside it (ADR 0145); a live file's and a code
      // session's the same (ADR 0199, 0215).
      const list = mergeTimeline(threadMessages.data ?? [], [mine]).filter(
        (m) =>
          !taskConversationOf(m.meta) &&
          !fileConversationOf(m.meta) &&
          // A code session's root stands for the session, whose page is around it (ADR 0215).
          !(m.meta && "codeSession" in m.meta) &&
          // A code session's range only points at where it came from (ADR 0215 §11): nothing was moved in.
          (!thread.context ||
            thread.channelKind === "code" ||
            m.local ||
            (m.id !== thread.id && m.createdAt > thread.createdAt)),
      );
      const passed = supersededBrainNotices(list);
      const told = handedReportsShown(list);
      return buildTimeline(
        list.filter((m) => !passed.has(m.id) && !told.has(m.id)),
        [],
        [],
      );
    }
    const visible = channelList?.visible ?? [];
    const passed = supersededBrainNotices(visible);
    const told = handedReportsShown(visible);
    const items = buildTimeline(
      visible.filter((m) => !passed.has(m.id) && !told.has(m.id)),
      [],
      [],
    );
    // A marker, a closed line or a thread's line is not a message: nothing groups under it.
    const special = (m: MessageType) =>
      Boolean(threadStartOf(m.meta)) ||
      threadsView?.byId.get(m.id)?.state === "closed" ||
      Boolean(channelList?.lines.has(m.id));
    return ungroupAfter(items, special);
  }, [thread, channelList, channelMessages.data, threadMessages.data, threadsView]);
  const loaded = (id: string) =>
    timeline.flatMap((i) => (i.kind === "message" && i.message.id === id ? [i.message] : []))[0];
  // The message being answered, with what it says now.
  const answered = quote && (loaded(quote.id) ?? quote);
  const answerMeta = (files: ArtifactRef[]) =>
    localMeta(answered, answered ? dir.authorName(answered.author, answered.meta) : "", files);
  const answering = replyOf(answerMeta([]));
  /** A passage's source with its author, as the server will write it: the card is whole before the server answers. */
  const withAuthor = (q: DraftQuote) => {
    const from = q.source.kind === "message" ? loaded(q.source.messageId) : undefined;
    if (!from) return q;
    const { author, threadId } = from;
    return { ...q, source: { ...q.source, threadId, author, authorName: dir.authorName(author, from.meta) } };
  };

  const liveFileIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of timeline) {
      if (item.kind !== "message") continue;
      for (const ref of artifactRefs(item.message.meta)) {
        if (!ref.deleted) ids.add(ref.id);
      }
    }
    return [...ids];
  }, [timeline]);

  // The agents' blocks (one per run, from "pensando" to its final message: `chat/run-slots.ts`), at the end. They
  // change when runs start or end, never on another of a run's events.
  const liveRunsKey = useStreams((s) =>
    scopedRuns(s)
      .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0))
      .map((r) => `${r.runId}\t${r.agentId}\t${r.provisional ? 1 : 0}`)
      .join("\n"),
  );
  const landedRuns = useMemo(
    () =>
      new Set(timeline.flatMap((i) => (i.kind === "message" && i.message.agentRunId ? [i.message.agentRunId] : []))),
    [timeline],
  );
  const slotsRef = useRef<RunSlot[]>([]);
  // Every block's key by run (the final message is drawn under it), kept for this view.
  const runKeys = useRef(new Map<string, string>());
  const [holdTick, setHoldTick] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `holdTick` re-checks blocks waiting for their message
  const slots = useMemo(() => {
    const onScreen = liveRunsKey
      ? liveRunsKey.split("\n").map((line) => {
          const [runId = "", agentId = "", provisional] = line.split("\t");
          return { runId, agentId, provisional: provisional === "1" };
        })
      : [];
    // Its message is in a cache already (it lands in the timeline on the next render), or came without its body and
    // is being read: hold the block.
    const expected = (runId: string) =>
      Boolean(live.get().streams.landing?.[runId]) ||
      qc
        .getQueriesData<MessageType[]>({ queryKey: ["org", org.id, "channel", channel.id] })
        .some(([, list]) => Array.isArray(list) && list.some((m) => m?.agentRunId === runId));
    const next = nextSlots(slotsRef.current, onScreen, {
      landed: (runId) => landedRuns.has(runId),
      expected,
      now: Date.now(),
    });
    for (const slot of next) runKeys.current.set(slot.runId, slot.key);
    const kept = sameSlots(slotsRef.current, next) ? slotsRef.current : next;
    slotsRef.current = kept;
    return kept;
  }, [liveRunsKey, landedRuns, holdTick, qc, org.id, channel.id, live]);
  // A block waiting for its message: look again once the wait is over (it goes if nothing came).
  useEffect(() => {
    if (!slots.some((x) => x.goneAt !== null)) return;
    const timer = setTimeout(() => setHoldTick((n) => n + 1), SLOT_HOLD_MS + 50);
    return () => clearTimeout(timer);
  }, [slots]);
  const slotsKey = slots.map((x) => x.key).join(" ");
  // Questions the agents asked other agents from here, drawn inside the replies that asked them: how their answers'
  // notices draw, and which ones the working line leaves to a reply near the end (a run at work draws none yet).
  const consultRows = useMemo(() => timeline.flatMap((i) => (i.kind === "message" ? [i.message] : [])), [timeline]);
  const liveRuns = useMemo(() => new Set(slots.map((slot) => slot.runId)), [slots]);
  const consultGroups = useConsultGroups(channel.id, consultRows, liveRuns, consultId);

  // Newest at the bottom: follow new messages and streaming text while the person is at the
  // bottom; if they scrolled up, the round button at the top right leads back instead of jumping.
  const scroller = useRef<HTMLElement>(null);
  // Before measuring a scroll destination, including the first reveal of a pooled list.
  useLayoutEffect(() => {
    if (scroller.current) markNewest(scroller.current);
  });
  // More than a screen above the end: the round button shows even with nothing new below. Never while pinned to
  // the end, so it stays gone while its own click glides down.
  const [far, setFar] = useState(false);
  // Once a frame, however many scroll events or changes ask: reading the list's heights lays it out. Pinned as of
  // the last ask, as a scroll handler sees it before it unpins.
  const farFrame = useRef(0);
  const farPinned = useRef(false);
  const measureFar = (el: HTMLElement) => {
    farPinned.current = stick.current;
    if (farFrame.current) return;
    farFrame.current = requestAnimationFrame(() => {
      farFrame.current = 0;
      setFar(!farPinned.current && screenAboveEnd(el.scrollHeight - el.scrollTop - el.clientHeight, el.clientHeight));
    });
  };
  useLayoutEffect(
    () => () => {
      cancelAnimationFrame(farFrame.current);
      farFrame.current = 0;
    },
    [],
  );
  const datePill = useRef<DatePillHandle>(null);
  // "Última mensagem lida" with something unread: it opens at the "Novas" line, kept as it was on opening because
  // reading moves it. Threads open at their end. Re-evaluated when a pooled `<Activity>` conversation re-activates.
  const computeReadFrom = () => {
    if (thread || focusMessageId || adjustThreadId) return null;
    // Activity reconnects layout effects before a sleeping query observer catches up. Use the latest
    // unread boundary from the sidebar's cache before this visit marks the conversation read.
    const current = qc.getQueryData<Channel[]>(keys.channels(org.id))?.find((c) => c.id === channel.id) ?? channel;
    const dm = qc.getQueryData<DirectMessage[]>(keys.dms(org.id))?.find((d) => d.channelId === channel.id) ?? dmRead;
    const unread = current.unreadCount ?? dm?.unread ?? 0;
    return opensAtLastRead(org.chatPrefs, unread) ? { at: current.lastReadAt ?? dm?.lastReadAt } : null;
  };
  const [readFrom, setReadFrom] = useState(computeReadFrom);
  const computeReadFromRef = useRef(computeReadFrom);
  computeReadFromRef.current = computeReadFrom;
  // Otherwise every conversation opens at its last message (coming back to one included).
  // Opened at a message: not pinned to the bottom until the person scrolls down.
  const [opensAtEnd] = useState(() => !focusMessageId && !readFrom);
  const stick = useRef(opensAtEnd);
  // The person moved the list away from its end themselves since it last reached there (a wheel, a finger, the
  // scrollbar, a key; up, or down through what they had not read yet).
  const movedByPerson = useRef(false);
  const lastScrollTop = useRef<number | null>(null);
  // A smooth scroll in progress: its intermediate positions don't mean "the person scrolled up".
  const autoScrollUntil = useRef(0);
  // Where the last glide down was headed (its end then): the end moving past it is what the glide missed.
  const glideEnd = useRef(0);
  // Until when the list lands at its end instead of gliding there (`toBottom`, sent from far up).
  const landUntil = useRef(0);
  // The last wheel/touch/key/pointer on the list: scroll events without one are layout, not the person.
  const lastGesture = useRef(0);
  const markGesture = () => {
    lastGesture.current = Date.now();
  };
  // The last gesture that can move the list up (wheel up, an up key, a finger, the scrollbar). Only a scroll up
  // right after one of these lets go of the bottom: content at the end shrinking clamps scrollTop lower too, and
  // right after a wheel down or a click on a row (a tools block folding) that read as "the person scrolled up".
  const lastUpGesture = useRef(0);
  const markUpGesture = () => {
    lastGesture.current = Date.now();
    lastUpGesture.current = lastGesture.current;
  };
  // The last wheel or finger: a window without focus is still being read while these come (a click doesn't count).
  const lastScrollGesture = useRef(0);
  const markScrollGesture = () => {
    lastScrollGesture.current = Date.now();
  };
  // Pinned to the end a while, the conversation keeps only its newest messages: the pages loaded above leave and the
  // latest list keeps `MESSAGES_KEPT`, so a long session on a busy channel stops growing (rows, memory, the work of
  // every new message). Scrolling up loads them again, as pages.
  // A trim on its way: how to call it off.
  const trimPending = useRef<(() => void) | null>(null);
  const trimNow = useRef(() => {});
  trimNow.current = () => {
    const el = scroller.current;
    // Off its end, the browser scrolled the list for the person before the page heard of it. Hidden, nobody scrolls,
    // and a glide down waits for frames: a pinned list stays short of its end there.
    if (thread || gap || olderState === "loading" || !stick.current || (el && !document.hidden && !nearBottom(el)))
      return;
    // The rows drawn above go too: the last ones are drawn again, the others as the person scrolls up to them.
    revealTo.current = null;
    anchor.current = null;
    setDrawnTop(null);
    if (older.length > 0) dropOlder();
    qc.setQueryData<MessageType[]>(keys.messages(org.id, channel.id), (list) =>
      list && list.length > MESSAGES_KEPT ? list.slice(-MESSAGES_KEPT) : list,
    );
  };
  const trimSoon = () => {
    if (trimPending.current) return;
    let frame = 0;
    const run = () => {
      trimPending.current = null;
      trimNow.current();
    };
    const stopWait = trimming.wait(() => {
      // A browser scrolls on its own while the page is busy, and tells the page at the start of its next frame: there
      // the trim sees where the person scrolled before it decides. Hidden, nobody scrolls, and frames don't come.
      if (document.hidden) run();
      else frame = requestAnimationFrame(run);
    });
    trimPending.current = () => {
      stopWait();
      cancelAnimationFrame(frame);
      trimPending.current = null;
    };
  };
  useEffect(() => () => trimPending.current?.(), []);
  // A conversation pinned to its end that holds more than it keeps (pages from before, a busy channel's new messages).
  const holdsMore = older.length > 0 || (channelMessages.data?.length ?? 0) > MESSAGES_KEPT + TRIM_SLACK;
  // biome-ignore lint/correctness/useExhaustiveDependencies: checked again as the lists change
  useEffect(() => {
    if (holdsMore && stick.current) trimSoon();
  }, [holdsMore, older.length, channelMessages.data]);
  // Scrolling up always lets go at once: no waiting to leave the "near bottom" band or for a glide to end.
  const letGo = () => {
    stick.current = false;
    movedByPerson.current = true;
    autoScrollUntil.current = 0;
    trimPending.current?.();
    // The rows drawn stay while the person reads up there: new messages below take none away above.
    const top = lazyRows ? timeline[firstRow]?.key : undefined;
    if (top !== undefined && drawnTop === null) setDrawnTop((now) => now ?? top);
  };
  // Long answers open at their start: rows by someone else (`data-read-id`; an agent's is the run's
  // id, shared by the live row and its final message) that already landed, and whether one is held
  // with its first line at the top ("Fim da resposta" shows until the person reaches the end).
  const landed = useRef(new Set<string>());
  // When the first page arrived (rows before that, and right after, are the conversation opening).
  const readyAt = useRef(0);
  if (serverRead && !readyAt.current) readyAt.current = Date.now();
  const [holding, setHolding] = useState(false);
  const holdingRef = useRef(false);
  const setHold = (on: boolean) => {
    holdingRef.current = on;
    setHolding(on);
  };
  /** The newest row, when it is an agent's answer (walked from the end: no query over every row). */
  const newestAnswer = () => {
    let el = scroller.current?.lastElementChild ?? null;
    while (el && !el.classList.contains("ac-msg")) el = el.previousElementSibling;
    return el instanceof HTMLElement && el.dataset.readId ? el : null;
  };
  /** The person saw the end of the conversation: its newest answer never jumps back to its start. */
  const markRead = () => {
    const id = newestAnswer()?.dataset.readId;
    if (id) landed.current.add(id);
  };
  const reducedMotion = usePrefersReducedMotion();
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  // Scrolled up while things arrive: the first unseen row ("Novas" goes before it), an agent that
  // started meanwhile, and the divider (it fades ~3.5 s after the person gets there).
  const [unseenFrom, setUnseenFrom] = useState<string | null>(null);
  const [unseenRun, setUnseenRun] = useState(false);
  const [divider, setDivider] = useState<{ key: string; fading: boolean } | null>(null);
  const dividerTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const dropDividerTimers = () => {
    for (const timer of dividerTimers.current) clearTimeout(timer);
    dividerTimers.current = [];
  };
  useEffect(
    () => () => {
      for (const timer of dividerTimers.current) clearTimeout(timer);
    },
    [],
  );
  const unseenFromRef = useRef<string | null>(null);
  const dividerOn = useRef(false);
  /**
   * Something arrived out of view: the divider before `key` (the first one since the person left). `up`: it landed
   * above the divider already drawn (a message placed before its post, `PLACE_KEPT_MS`), which moves there.
   */
  const markUnseen = (key: string, up = false) => {
    if (unseenFromRef.current !== null && !up) return;
    unseenFromRef.current = key;
    dropDividerTimers();
    dividerOn.current = true;
    setUnseenFrom(key);
    setDivider({ key, fading: false });
  };
  /** The person reached what was new: the pill goes, the divider fades a little later. */
  const clearUnseen = () => {
    if (unseenFromRef.current !== null) {
      unseenFromRef.current = null;
      setUnseenFrom(null);
    }
    setUnseenRun(false);
    if (!dividerOn.current || dividerTimers.current.length > 0) return;
    dividerTimers.current = [
      setTimeout(() => setDivider((d) => (d ? { ...d, fading: true } : d)), 3500),
      setTimeout(() => {
        dividerTimers.current = [];
        dividerOn.current = false;
        setDivider(null);
      }, 4100),
    ];
  };
  const openedAt = useRef(Date.now());
  // A new message came while the person was scrolled up and idle: go to it once the divider is drawn.
  const catchUp = useRef(false);
  /** Scrolled up but not reading: no gesture on the list for a while, or the window elsewhere; never mid-selection. */
  const idleAway = () => {
    if (selectingIn(scroller.current)) return false;
    if (document.hidden) return true;
    // A wheel still scrolls a window without focus: whoever does that is reading, not away.
    if (typeof document.hasFocus === "function" && !document.hasFocus())
      return Date.now() - lastScrollGesture.current > IDLE_CATCH_UP_MS;
    // Right after opening, the same grace as a fresh scroll.
    return Date.now() - Math.max(lastGesture.current, openedAt.current) > IDLE_CATCH_UP_MS;
  };
  /**
   * At the bottom: follow it, unless the newest row is an agent's answer taller than the list. That
   * one lands once with its first line at the top (and a brief highlight); then nothing pulls the list.
   */
  const follow = (smooth = false) => {
    const el = scroller.current;
    if (!el) return;
    const row = newestAnswer();
    const id = row?.dataset.readId;
    // Rows there while the conversation opens were already read: it opens at the end.
    const opening = !readyAt.current || Date.now() - readyAt.current < 1500;
    if (row && id && opening) landed.current.add(id);
    // Short replies always land at the end. Only a tall one needs its position in the list. Include
    // the boundary since offsetHeight rounds a fractional line height to the nearest pixel.
    else if (row && id && !landed.current.has(id) && row.offsetHeight + READING_TOP_PAD >= el.clientHeight) {
      const box = el.getBoundingClientRect();
      const rect = row.getBoundingClientRect();
      const land = readingLanding({
        scrollTop: el.scrollTop,
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
        rowTop: rect.top - box.top + el.scrollTop,
        rowHeight: rect.height,
      });
      if (land.held) {
        landed.current.add(id);
        stick.current = false;
        setHold(true);
        clearUnseen();
        if (smooth && !reducedMotionRef.current && typeof el.scrollTo === "function") {
          autoScrollUntil.current = Date.now() + 600;
          el.scrollTo({ top: land.top, behavior: "smooth" });
        } else el.scrollTop = land.top;
        return;
      }
    }
    const lands = Date.now() < landUntil.current;
    if (smooth && !lands && !reducedMotionRef.current && typeof el.scrollTo === "function") {
      autoScrollUntil.current = Date.now() + 600;
      glideEnd.current = el.scrollHeight - el.clientHeight;
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else el.scrollTop = el.scrollHeight;
    clearUnseen();
  };
  const followRef = useRef(follow);
  followRef.current = follow;
  /** The newest line of this conversation the client knows of, the sidebar's included (it hears every message). */
  const newestLine = () =>
    (
      qc.getQueryData<Channel[]>(keys.channels(org.id))?.find((c) => c.id === channel.id) ??
      qc.getQueryData<DirectMessage[]>(keys.dms(org.id))?.find((d) => d.channelId === channel.id)
    )?.lastMessage?.id ?? qc.getQueryData<MessageType[]>(keys.messages(org.id, channel.id))?.at(-1)?.id;
  // Back in a conversation the pool kept (`<Activity>`, whose `display: none` resets `scrollTop` to 0): where the
  // person left it only when they scrolled there themselves (or a long answer is held at its start) and nothing came
  // since. A place a landing chose (the "Novas" line, a thread's root) was read, and all above it: back at the end
  // then, or at the new "Novas" line. `null` on mounting. Kept a microtask after the cleanup: StrictMode's second run
  // of a mount comes in the same task, and isn't a return.
  const savedActivityScroll = useRef<{ top: number; newest: string | undefined } | "end" | null>(null);
  const toBottomRef = useRef<() => void>(() => {});
  // biome-ignore lint/correctness/useExhaustiveDependencies: on mounting and on every reveal, with what refs hold then
  useLayoutEffect(() => {
    const el = scroller.current;
    const saved = savedActivityScroll.current;
    savedActivityScroll.current = null;
    // The rows' layout effect below pins the end on every reveal of a list pinned to it.
    if (el && saved && !stick.current) {
      if (saved !== "end" && saved.newest === newestLine()) el.scrollTop = saved.top;
      else {
        movedByPerson.current = false;
        toBottomRef.current();
      }
    }
    return () => {
      const left =
        el && (movedByPerson.current || holdingRef.current) && !stick.current
          ? { top: el.scrollTop, newest: newestLine() }
          : "end";
      autoScrollUntil.current = 0;
      queueMicrotask(() => {
        savedActivityScroll.current = left;
      });
    };
  }, []);
  // Listening before the first paint: it draws the rows then on screen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list only exists for members; re-attach when it appears
  useLayoutEffect(() => (scroller.current && anchorsScroll() ? markDrawn(scroller.current) : undefined), [isMember]);
  // Pinned to the bottom: anything that grows (an agent's words, images, cards, the skeleton turning
  // into messages, fonts, or `content-visibility: auto` rows expanding on first layout) keeps the latest
  // message in view before the first paint (`useLayoutEffect`, not passive `useEffect`).
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list only exists for members; re-attach when it appears
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const move = listMover(el);
    // What grew during a glide down (the activity bar opening as the message goes out, the first words) is
    // followed once the glide ends: the glide stops at the end it was given. It glides on to the new end, never
    // jumps there; what grows during that second glide (words streaming in) is caught up at once after it.
    // Only when the end did move: new rows report their first size during every glide, and a second glide for
    // nothing would hold what grows in its 600ms (the first words of a reply) for one jump at its end.
    let later: ReturnType<typeof setTimeout> | undefined;
    // When the glide this observer started itself ends.
    let ownGlide = 0;
    const pin = (afterGlide = false) => {
      if (!stick.current) return;
      const wait = autoScrollUntil.current - Date.now();
      clearTimeout(later);
      if (wait > 0) later = setTimeout(() => pin(true), wait);
      else if (
        afterGlide &&
        autoScrollUntil.current !== ownGlide &&
        el.scrollHeight - el.clientHeight > glideEnd.current + 1
      ) {
        followRef.current(true);
        ownGlide = autoScrollUntil.current;
      } else followRef.current();
    };
    // Reading further up in a browser with no scroll anchoring: rows drawn late above the top edge would push what
    // is on screen down, so the list moves by as much (`anchorShift`). Pinned to the end, `pin` already follows.
    const heights = anchorsScroll() ? null : new WeakMap<Element, number>();
    const hold = (entries: ResizeObserverEntry[]) => {
      if (!heights) return;
      const holding = !stick.current && Date.now() >= autoScrollUntil.current;
      const scrollTop = holding ? el.scrollTop : 0;
      const listTop = holding ? el.getBoundingClientRect().top - scrollTop : 0;
      const resized: RowResize[] = [];
      const first: HTMLElement[] = [];
      for (const entry of entries) {
        const { target } = entry;
        if (!(target instanceof HTMLElement) || target === el) continue;
        const before = heights.get(target);
        // Prefer the ResizeObserver's own measured block size to avoid forcing a synchronous offsetHeight layout pass
        // across every mounted row on WebKit; fall back to offsetHeight in minimal DOMs without borderBoxSize.
        const boxSize = entry.borderBoxSize?.[0]?.blockSize;
        const after = typeof boxSize === "number" && boxSize > 0 ? Math.round(boxSize) : target.offsetHeight;
        heights.set(target, after);
        if (before === undefined) first.push(target);
        else if (holding && before !== after)
          resized.push({ top: target.getBoundingClientRect().top - listTop, before, after });
      }
      // Marking a row enables content-visibility on WebKit. Finish measuring the batch before any style changes.
      for (const row of first) if (row.dataset.sized === undefined) row.dataset.sized = "";
      if (resized.length) move.by(anchorShift(resized, scrollTop));
    };
    // What stands above the list folding away (the day's greeting, a bar) moves its top edge up: read further up, the
    // words on screen stay where they are. Only up: what appears above it as the conversation opens is where the
    // opening lands it. Pinned to the end, `pin` keeps the newest message in place.
    // In the page's own terms: the window moving (Safari pushing the page up for the keyboard) folds nothing.
    let top: number | undefined;
    const keep = () => {
      const now = el.getBoundingClientRect().top + window.scrollY;
      if (top !== undefined && now < top && !stick.current && Date.now() >= autoScrollUntil.current) move.by(now - top);
      top = now;
    };
    const ro = new ResizeObserver((entries) => {
      // The first delivery includes the list. A message growing inside it does not move its top edge.
      if (!entries.length || entries.some((entry) => entry.target === el)) keep();
      hold(entries);
      pin();
    });
    for (const child of Array.from(el.children)) ro.observe(child);
    ro.observe(el);
    // Only rows that came in are watched (observing every row again on each change cost a pass per delta).
    const mo =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver((records) => {
            // A live block can draw a row without rendering the page.
            markNewest(el);
            for (const r of records) {
              for (const n of Array.from(r.addedNodes)) if (n instanceof Element) ro.observe(n);
              for (const n of Array.from(r.removedNodes)) if (n instanceof Element) ro.unobserve(n);
            }
          });
    mo?.observe(el, { childList: true });
    return () => {
      clearTimeout(later);
      ro.disconnect();
      mo?.disconnect();
    };
  }, [isMember]);
  // Keep `lastKey` undefined while rows are held (`NO_ROWS`) so `useLayoutEffect` scrolls to the end synchronously
  // in the exact commit they first mount (e.g., when `messages` arrives before `chrome.introPending` clears).
  const lastKey = repliesPending || introPending ? undefined : timeline.at(-1)?.key;
  const previousLastKey = useRef(lastKey);
  // A glide down from far up, asked for (`toBottom`): it starts once the list is back to its latest page.
  const [leapAsked, setLeapAsked] = useState(0);
  /**
   * The person asked for the end (the round button, "Fim da resposta", a correction sent). From far up, what they just
   * sent (`sent`) is there at once: a glide would keep it under the fold for about a second.
   */
  const toBottom = (smooth = false, sent = false) => {
    const el = scroller.current;
    const glide = smooth && !reducedMotion && typeof el?.scrollTo === "function";
    // Far from the end, or away from the latest page, a glide would run through every row in the way, each drawn and
    // measured as it passes: it froze and went on, again and again. Back to the latest page with its last rows drawn
    // (as `trimNow`) instead, landed a screen above its end, and only that screen glides (`leapAsked`).
    const leap =
      glide && el !== null && (gap || leapsToEnd(el.scrollHeight - el.scrollTop - el.clientHeight, el.clientHeight));
    // Away from the latest page: back to it.
    if (gap || (leap && older.length > 0)) dropOlder();
    markRead();
    setFar(false);
    if (leap) {
      landUntil.current = sent ? Date.now() + 600 : 0;
      revealTo.current = null;
      anchor.current = null;
      setDrawnTop(null);
      // Nothing follows the end on its own before the glide starts.
      autoScrollUntil.current = Date.now() + 600;
      setLeapAsked((n) => n + 1);
    } else if (el) {
      if (glide) {
        autoScrollUntil.current = Date.now() + 600;
        glideEnd.current = el.scrollHeight - el.clientHeight;
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      } else el.scrollTop = el.scrollHeight;
    }
    stick.current = true;
    movedByPerson.current = false;
    setHold(false);
    clearUnseen();
  };
  toBottomRef.current = toBottom;
  const previousSlots = useRef(slotsKey);
  const previousKeys = useRef<ReadonlySet<string>>(new Set());
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever rows or agents' blocks come
  useLayoutEffect(() => {
    // A new row glides down (streaming text is followed by the ResizeObserver above).
    // Not while the channel is still loading (first page, thread replies): that lands at once.
    const before = previousLastKey.current;
    const newRow = before !== lastKey;
    const settled = before !== undefined && Date.now() - openedAt.current > 1500;
    previousLastKey.current = lastKey;
    const keysBefore = previousKeys.current;
    previousKeys.current = new Set(timeline.map((i) => i.key));
    const blocks = previousSlots.current.split(" ");
    const shown = slotsKey.split(" ");
    const newBlock = shown.some((k) => k && !blocks.includes(k));
    // Runs whose block just went: each one's message can sit above rows that came after it (`PLACE_KEPT_MS`).
    const gone = new Set(
      [...runKeys.current].flatMap(([runId, key]) => (blocks.includes(key) && !shown.includes(key) ? [runId] : [])),
    );
    previousSlots.current = slotsKey;
    if (scroller.current) measureFar(scroller.current);
    if (stick.current) {
      if ((newRow || newBlock) && settled) follow(true);
      // A cache refresh or a page arriving also needs to pin, but only once per commit, and never mid-glide.
      else if (Date.now() >= autoScrollUntil.current) follow();
    }
    // Holding a long answer at its start: "Fim da resposta" already leads to what comes after it.
    else if (!holdingRef.current) {
      const landed = gone.size > 0 ? landedKey(timeline, blockRowByRun(timeline, new Set()), gone, keysBefore) : null;
      const first = earlierKey(timeline, newRow ? firstNewKey(timeline, before) : null, landed);
      if (first) {
        const drawn = unseenFromRef.current !== null;
        markUnseen(
          first,
          drawn && first !== unseenFromRef.current && earlierKey(timeline, unseenFromRef.current, first) === first,
        );
        // Nobody reading up there: go to what is new (as the pill would), once its divider is drawn.
        if (settled && idleAway()) {
          if (drawn) openUnseen();
          else catchUp.current = true;
        }
      }
      if (newBlock) setUnseenRun(true);
    }
  }, [lastKey, slotsKey, messages.dataUpdatedAt, timeline.length]);
  // After the rows' effect above: a glide it starts for a new last row is this one. Once per ask: `<Activity>` runs
  // layout effects again on every reveal, where the person's own place is put back.
  const leapDone = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per ask, with what the list holds then
  useLayoutEffect(() => {
    const el = scroller.current;
    if (leapAsked === leapDone.current || !el) return;
    leapDone.current = leapAsked;
    // Back from the page around a message, `toBottom` read the newest answer off that page's rows, and the rows' effect
    // may have held the latest page's at its start: the end was asked for, as `toBottom` does from the latest page.
    markRead();
    stick.current = true;
    setHold(false);
    if (Date.now() < landUntil.current) {
      autoScrollUntil.current = 0;
      el.scrollTop = el.scrollHeight;
      return;
    }
    el.scrollTop = el.scrollHeight - 2 * el.clientHeight;
    autoScrollUntil.current = Date.now() + 600;
    glideEnd.current = el.scrollHeight - el.clientHeight;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [leapAsked]);

  // A block's row draws only once it has something to show (`RunBlock`, `rowShows`): then what is on screen is measured
  // again.
  const [rowsDrawn, setRowsDrawn] = useState(0);
  const rowDrawn = useCallback(() => setRowsDrawn((n) => n + 1), []);
  // Hand-offs whose line under the reply that handed them is on screen (`HandedWorkLine`): the bar leaves those out.
  const handoffsKey = [...consultGroups.works].flatMap(([id, works]) => works.map((w) => `${id}:${w.id}`)).join(" ");
  const handoffsInView = useBlocksInView(scroller, `${handoffsKey} ${rowsDrawn}`, "data-handoff");
  // Requests waiting for you that scrolled out of view: the same line says so first (waiting beats working).
  // Their cards register with this view's scroller (`RowsProvider` around it, not around the panels).
  const [askRegistry] = useState(createAskRegistry);
  // The requests waiting for the viewer here, docked over the composer (`RequestDock`).
  const [requestDock] = useState(createRequestDock);
  const dockOn = dockRequestsOf(org.chatPrefs);
  const asksOut = useAsksOutOfView(scroller, askRegistry, isMember);
  const waitingTitle = useMemo(
    () => questionWorkTitle(consultRows, asksOut[0], thread?.id),
    [consultRows, asksOut, thread?.id],
  );
  // …and all of them, in view or not: the bar says a hand-off waits on me from them.
  const pendingAsks = usePendingAsks(askRegistry);
  // "See" on the bar: the view stops following the end first (as `jumpTo` does), or the next row that grows while an
  // agent writes pins it back down before it ever reaches the card.
  const seeAsk = (id: string) => {
    letGo();
    showRequest(scroller.current, id, !reducedMotion);
  };
  const openNotification = useNotificationOpener();
  const seeWaiting = (item: WaitingItem) => {
    const { messageId, threadId, channelId } = item.source;
    if (messageId && channelId === channel.id && threadId === thread?.id) jumpTo(messageId);
    // In one of this conversation's threads: that thread beside it, at the request, as a reply's "Ver" opens it.
    else if (messageId && threadId && !thread && channelId === channel.id) {
      setSearchOpen(false);
      setPanel({ id: threadId, reply: false, focus: messageId });
    } else openNotification(waitingOpen(item), org.id);
  };
  // A DM with an agent: its tasks (ADR 0128), a pill in the header while it has any, opening them in the side panel.
  const tasksAgentId = chrome?.dmAgentId && !thread ? chrome.dmAgentId : null;
  // Run events here update the pill live. Poll every 15 s for changes elsewhere: each read covers the
  // workspace's tasks, and an agent's DM is the screen most often left open.
  const taskView = useTaskManager(org.id, {
    since: todayStart(),
    enabled: Boolean(tasksAgentId) && isMember,
    pollMs: 15_000,
    staleTime: 15_000,
  });
  const agentTasks = useMemo(
    () => (tasksAgentId ? tasksOf(taskView.data?.tasks ?? [], tasksAgentId) : []),
    [taskView.data, tasksAgentId],
  );

  // Dev only: "click → first paint of messages".
  const fromCache = useRef(messages.data !== undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reports once the rows (or an empty channel) are on screen
  useEffect(() => {
    if (timeline.length > 0 || serverRead) reportPainted(channel.id, channel.name, fromCache.current);
  }, [timeline.length > 0, serverRead, channel.id, channel.name]);

  // `[[` in the composer links wiki pages.
  const wikiPages = useWikiTree(org.id);
  const dmAgent = chrome?.dmAgentId ? dir.agentById.get(chrome.dmAgentId) : undefined;
  const conversationLook = useConversationLook(
    Boolean(chrome?.dmAgentId || chrome?.dmPersonId || thread?.channelKind === "dm"),
    dmAgent ? colorOf(dmAgent) : undefined,
  );
  const namedLook = useMemo(() => ({ ...conversationLook, names: true, faces: true }), [conversationLook]);
  const look = session ? namedLook : conversationLook;
  // A search hit is a card of its own, never a bubble inside one: "Ir para" ends its name's line.
  const searchLook = useMemo(
    () => (namedLook.style === "bubbles" ? { ...namedLook, style: "left" as const } : namedLook),
    [namedLook],
  );
  // The background behind the column (none in the side panel): "auto" takes the color of the agent a DM is with,
  // in a thread of that DM too.
  const dmWithAgent = dmAgent ?? (dmRead?.with.type === "agent" ? dir.agentById.get(dmRead.with.id) : undefined);
  const wallpaper = useConversationWallpaper(
    Boolean(chrome?.dmAgentId || chrome?.dmPersonId || thread?.channelKind === "dm"),
    chrome?.panel ? null : channel.id,
    dmWithAgent ? colorOf(dmWithAgent) : undefined,
  );
  // The composer's one pill: the mission this message answers, which can be called off.
  const composerPills = missionReply ? (
    <span className="ac-composer__pill composer-reply">
      <Icon name="message" size={14} />
      <span className="ac-composer__pill-text">{t("missions.reply.pill", { label: missionReply.label })}</span>
      <button
        type="button"
        className="composer-reply__close"
        aria-label={t("missions.reply.cancel")}
        onClick={() => setMissionReply(null)}
      >
        <Icon name="close" size={14} />
      </button>
    </span>
  ) : undefined;
  // "/" commands, for the DM agent or the channel's suggested agent.
  const commandAgent = dmAgent ?? suggestedAgent;
  const navigateTo = useNavigate();
  const commandPrefix = dmAgent || !commandAgent ? "" : `@${commandAgent.handle} `;
  const cg = agentGrammar(commandAgent?.name ?? "");
  const commands: ComposerCommand[] = commandAgent
    ? [
        {
          key: "report",
          label: t("composer.report"),
          description: t("composer.reportText", cg),
          leading: <Icon name="document" size={16} />,
          insert: `${commandPrefix}${t("composer.reportInsert")}`,
        },
        {
          key: "routine",
          label: t("composer.routine"),
          description: t("composer.routineText"),
          leading: <Icon name="routines" size={16} />,
          insert: "",
          onPick: () => void navigateTo({ to: "/org/$orgId/routines", params: { orgId: org.id } }),
        },
        {
          key: "pc",
          label: t("composer.pc"),
          description: t("composer.pcText", cg),
          leading: <Icon name="code" size={16} />,
          insert: `${commandPrefix}${t("composer.pcInsert")}`,
        },
      ]
    : [];
  // Mission commands (English, like the server's): `/mission` anywhere with an agent; the rest in a mission's thread.
  const threadMission = useThreadMission(org.id, thread?.id);
  const homeMission = threadMission.data && isOpenMission(threadMission.data) ? threadMission.data : null;
  if (commandAgent && !homeMission) {
    commands.push({
      key: "mission",
      label: "/mission",
      description: t("missions.commands.mission"),
      leading: <Icon name="flag" size={16} />,
      insert: "/mission ",
    });
  }
  if (homeMission) {
    const run = (text: string) => () => void runCommand(text);
    const can = homeMission.canAct;
    commands.push(
      ...[
        { key: "summary" as const, icon: "layers" as const, show: true },
        { key: "plan" as const, icon: "document" as const, show: true },
        { key: "pause" as const, icon: "pause" as const, show: can && homeMission.status === "active" },
        { key: "resume" as const, icon: "play" as const, show: can && homeMission.status === "paused" },
        { key: "stop" as const, icon: "stop" as const, show: can && homeMission.status !== "proposed" },
      ]
        .filter((c) => c.show)
        .map((c) => ({
          key: c.key,
          label: `/${c.key}`,
          description: t(`missions.commands.${c.key}`),
          leading: <Icon name={c.icon} size={16} />,
          ...(c.key === "stop" ? { insert: "/stop" } : { insert: "", onPick: run(`/${c.key}`) }),
        })),
    );
  }
  // The skills on for the one agent spoken to here, read once a "/" starts the box.
  const spokenTo = dmAgent ?? (talkable.length === 1 ? talkable[0] : undefined);
  const typesCommand = useSyncExternalStore(draft.subscribe, () => draft.get().startsWith("/"));
  const spokenSkills = useAgentSkills(org.id, spokenTo?.id ?? "", Boolean(spokenTo) && typesCommand);
  if (spokenTo)
    commands.push(
      ...skillsInRun(spokenSkills.data ?? [], me.user.id).map((s) => ({
        key: `skill:${s.id}`,
        label: `/${s.name}`,
        description: skillLine(s),
        leading: <Icon name="bolt" size={16} />,
        insert: `${commandPrefix}${t("composer.skillInsert", { name: skillTitle(s) })}`,
      })),
    );
  const createMission = useCreateMission(org.id);
  const missionControl = useMissionControl(org.id);
  /** `/mission`, `/stop`, `/pause`, `/resume`, `/summary`, `/plan`: nothing is posted. True when handled. */
  async function runCommand(text: string): Promise<boolean> {
    const cmd = parseMissionCommand(text);
    if (!cmd) return false;
    setDraft("");
    if (cmd.command === "mission") {
      const named = mentioned(cmd.arg)[0];
      const agentId = named ?? dmAgent?.id ?? (talkable.length === 1 ? talkable[0]?.id : undefined);
      if (!agentId) {
        setMissionDraft(cmd.arg);
        return true;
      }
      createMission.mutate(
        { agentId, goal: cmd.arg, ...(thread ? { threadId: thread.id } : { channelId: channel.id }) },
        {
          onSuccess: (mission) => {
            toast.show(t("missions.new.created", { name: dir.agentById.get(agentId)?.name ?? "" }));
            if (mission.threadId !== thread?.id) {
              void navigateTo({
                to: "/org/$orgId/threads/$threadId",
                params: { orgId: org.id, threadId: mission.threadId },
              });
            }
          },
          onError: (error) => toast.show(errorText(t, error), "error"),
        },
      );
      return true;
    }
    const mission = threadMission.data;
    if (!mission) {
      toast.show(t("missions.commands.noMission"), "error");
      return true;
    }
    if (cmd.command === "summary" || cmd.command === "plan") {
      setEphemeral({ kind: cmd.command, missionId: mission.id });
      return true;
    }
    const action = cmd.command;
    missionControl.mutate(
      { missionId: mission.id, action },
      {
        onSuccess: (out) =>
          toast.show(
            action === "stop"
              ? t("missions.toast.stopped", { count: out.canceledTasks ?? 0 })
              : t(`missions.toast.${action}`),
          ),
        onError: (error) => toast.show(errorText(t, error), "error"),
      },
    );
    return true;
  }

  // `?m=` (or a quote clicked): the message on screen, or the page around it read from the server at any distance;
  // scrolled to and lit once.
  const [focusTarget, setFocusTarget] = useState(focusMessageId);
  const [focusDone, setFocusDone] = useState(!focusMessageId);
  // The target whose page was asked for, and whether it came.
  const [around, setAround] = useState<{ id: string; done: boolean } | null>(null);
  // The message last gone to, and whether it came: a page asked for on the way to another one lands, or fails, with
  // nothing.
  const goingTo = useRef({ id: focusMessageId, landed: false });
  const jumping = useRef(false);
  // A jump the app made on its own (to an unread thread's root): its target may be a row the conversation never draws
  // (an agent-only notice is a thread's root), so not finding it is no news to the person.
  const quietJump = useRef(false);
  const found = focusTarget ? timeline.some((i) => i.kind === "message" && i.message.id === focusTarget) : false;
  // Opened at a message the rows don't hold yet (a saved copy's newest 50, a latest page short of it): they wait as the
  // skeleton, then show landed at it, never first somewhere else to jump from. A jump from here keeps them.
  const seeking = serverRead && !focusDone && !found && !jumping.current;
  const rowsReady = serverRead && !repliesPending && !introPending && !seeking;
  // Requests without a loaded card, here or from an agent in this conversation (ADR 0172).
  const loadedIds = useMemo(
    () => new Set(timeline.flatMap((i) => (i.kind === "message" ? visibleRequestIds(i.message, !!thread) : []))),
    [timeline, thread],
  );
  const { waitingHere, waitingOnMe, approvalsAway } = useConversationWaits(org.id, {
    channelId: channel.id,
    threadId: thread?.id ?? null,
    thread,
    members: members.data,
    dmAgentId: chrome?.dmAgentId ?? (dmRead?.with.type === "agent" ? dmRead.with.id : undefined),
    loaded: loadedIds,
    loading: !rowsReady && !messages.isError,
  });
  // A conversation opening at its end draws its last rows (`firstTimelineRow`), and those above only as the person
  // scrolls up to them, `REVEAL_ROWS` at a time (`revealAbove`): a hundred rows drawn at once held the page still, and a
  // conversation kept in the background (`ConversationOutlet`) runs the effects of every row it drew each time it shows
  // again. A request waiting on the viewer stays drawn, with every row below it: its card is what the bar over the
  // composer and the dock read.
  const lazyRows = opensAtEnd && !drawAll && older.length === 0;
  const waitingRow = useMemo(() => {
    const ids = new Set(
      (waitingOnMe ?? []).flatMap((w) =>
        w.source.channelId === channel.id && w.source.messageId ? [w.source.messageId] : [],
      ),
    );
    const at = ids.size === 0 ? -1 : timeline.findIndex((i) => i.kind === "message" && ids.has(i.message.id));
    return at === -1 ? timeline.length : at;
  }, [waitingOnMe, channel.id, timeline]);
  // The first row drawn gone (deleted, or trimmed away): every row left.
  const drawnAt = drawnTop === null ? firstTimelineRow(timeline) : timeline.findIndex((i) => i.key === drawnTop);
  const firstRow = lazyRows ? Math.min(Math.max(drawnAt, 0), waitingRow) : 0;
  /**
   * `REVEAL_ROWS` more rows above the drawn ones, drawn in the background and held in place as they land (`hold`; a list
   * pinned to its end stays there instead). False when every row is drawn: the page before is next.
   */
  const revealAbove = (hold = true) => {
    if (firstRow === 0) return false;
    if (revealTo.current !== null) return true;
    const top = timeline[Math.max(0, firstRow - REVEAL_ROWS)]?.key;
    if (top === undefined) return false;
    if (hold) keepPlace();
    revealTo.current = top;
    startTransition(() => setDrawnTop(top));
    return true;
  };
  // Rows too short to fill the screen above the newest get more at once: nothing would scroll to bring them, and the
  // conversation would look as if it began there. A list with no layout to read (a test's page) gets every row.
  const rowsAbove = firstRow > 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: checked as the rows drawn change, and once there are rows above them
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !rowsReady || !rowsAbove) return;
    if (el.clientHeight === 0) setDrawAll(true);
    else if (stick.current && el.scrollHeight - el.clientHeight < el.clientHeight) revealAbove(false);
  }, [rowsReady, drawnTop, rowsAbove]);
  // Before paint: the rows show at the message in the frame they first draw.
  // biome-ignore lint/correctness/useExhaustiveDependencies: steps while the timeline grows
  useLayoutEffect(() => {
    // Lands once the rows are drawn (a new agent's DM holds them under its intro until its checklist's data is in).
    if (focusDone || !focusTarget || !serverRead || introPending) return;
    if (found) {
      goingTo.current.landed = true;
      setFocusDone(true);
      // A search hit's Ir para: the message is there, so the panel over it goes (the header's field keeps the words).
      if (jumping.current && !panel) setSearchOpen(false);
      jumping.current = false;
      stick.current = false;
      highlightMessage(scroller.current, focusTarget);
      // Found in a saved copy that the server's page is on its way to replace: its rows stay as the page around the
      // message, or the message would leave with them when that page starts after it.
      if (!thread && channelMessages.isFetching && !older.some((m) => m.id === focusTarget)) {
        setOlder(mergeTimeline([...older, ...(channelMessages.data ?? []).filter((m) => !m.local)], []));
        setAroundPage(true);
      }
      return;
    }
    const left = () => goingTo.current.id !== focusTarget;
    const missing = (error?: unknown) => {
      if (left() || goingTo.current.landed) return;
      setFocusDone(true);
      const text =
        error === undefined || (error instanceof ApiError && error.status === 404)
          ? t("channel.jumpMissing")
          : errorText(t, error);
      const pressed = jumping.current && !quietJump.current;
      const quiet = jumping.current && quietJump.current;
      jumping.current = false;
      quietJump.current = false;
      // The person is in another conversation by now: its screen says nothing of this one.
      if (!scroller.current) return;
      // Pressed from here: the person stays where they were.
      if (pressed) {
        toast.show(text, "error");
        return;
      }
      // Opened at it, or the app's own landing: back at the end, out of the page read around it.
      stick.current = true;
      toBottom();
      if (!quiet) toast.show(text, "error");
    };
    // A page read around it that still doesn't show it: deleted or not visible.
    if (around?.id === focusTarget && around.done) {
      // A cached page refreshing may still bring it.
      if (!messages.isFetching) missing();
      return;
    }
    if (around?.id === focusTarget) return;
    // A thread view holds all of its thread: a message of the conversation outside it (a long work's report, posted
    // where it was asked) opens in the conversation, at it, and only one there is nowhere says it is gone.
    if (thread) {
      if (messages.isFetching) return;
      setAround({ id: focusTarget, done: false });
      readThreadBackTo(qc, api, org.id, channel.id, thread.id, focusTarget)
        .then((read) => (read ? null : api.chat.messages(org.id, channel.id, { around: focusTarget, limit: 1 })))
        .then((page) => {
          if (left()) return;
          setAround({ id: focusTarget, done: true });
          // Older in this thread than what it opened with: here now, and lit above.
          if (!page) return;
          if (!page.some((m) => m.id === focusTarget)) return missing();
          setFocusDone(true);
          // From a link (`?tm=` in the panel): Back would open the thread at it again and come right back here.
          const replace = !jumping.current;
          jumping.current = false;
          void navigateTo({
            to: "/org/$orgId/c/$channelId",
            params: { orgId: org.id, channelId: channel.id },
            search: { m: focusTarget },
            replace,
          });
        })
        .catch(missing);
      return;
    }
    setAround({ id: focusTarget, done: false });
    api.chat
      .messages(org.id, channel.id, { around: focusTarget, limit: FOCUS_PAGE, onCards: cardsInto(qc, org.id) })
      .then(async (page) => {
        await catchUpLatestTo(
          qc,
          org.id,
          channel.id,
          page.find((m) => m.id === focusTarget),
        );
        if (left()) return;
        showAround(page);
        setAround({ id: focusTarget, done: true });
      })
      .catch(missing);
  }, [found, focusDone, focusTarget, serverRead, introPending, around, messages.isFetching]);
  /** A quote was clicked: the original on screen, or paged in like `?m=`. */
  const jumpTo = (messageId: string, quiet = false) => {
    quietJump.current = quiet;
    if (highlightMessage(scroller.current, messageId)) {
      goingTo.current = { id: messageId, landed: true };
      jumping.current = false;
      setFocusDone(true);
      stick.current = false;
      if (!panel) setSearchOpen(false);
      return;
    }
    goingTo.current = { id: messageId, landed: false };
    jumping.current = true;
    setAround(null);
    setFocusTarget(messageId);
    setFocusDone(false);
    // One of the rows above the ones drawn (`revealAbove`): all of them, and the focus below lights it once they are.
    setDrawAll(true);
  };
  // Opened with something unread that isn't at its end: a reply in a thread, one line under its root in the latest
  // page. That root comes into view, highlighted, instead of an end with nothing new. Once, with what was unread
  // on opening (reading moves it).
  const [openedUnread] = useState(() => ({
    count: thread || focusMessageId || adjustThreadId ? 0 : (channel.unreadCount ?? dmRead?.unread ?? 0),
    at: channel.lastReadAt ?? dmRead?.lastReadAt,
  }));
  const threadLanded = useRef(openedUnread.count === 0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the messages and the threads are in
  useEffect(() => {
    // The threads as the server has them now: a list kept from an earlier visit knows nothing of the new reply.
    if (threadLanded.current || !serverRead || !openThreads.isSuccess || openThreads.isFetching || !channelList) return;
    threadLanded.current = true;
    // A thread made from a range has no root in the conversation (its marker stands there).
    const threads = (openThreads.data?.threads ?? []).filter((x) => !x.context);
    // The latest page alone: older pages kept from an earlier visit would let a long-read root qualify.
    const latest =
      latestStart === undefined ? channelList.visible : channelList.visible.filter((m) => m.createdAt >= latestStart);
    const root = unreadThreadRootId(latest, threads, openedUnread.at, me.user.id);
    if (root) jumpTo(root, true);
  }, [serverRead, openThreads.isSuccess, openThreads.isFetching, channelList]);
  // A message link to this same conversation (a pill) changes only `?m=`: the page stays, so jump to it.
  const linked = useRef(focusMessageId);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new `?m=`
  useEffect(() => {
    if (!focusMessageId || focusMessageId === linked.current) return;
    linked.current = focusMessageId;
    jumpTo(focusMessageId);
  }, [focusMessageId]);
  // A notification of this conversation opened while it is on screen (`JUMP_TO_MESSAGE`): to its message.
  const jumpLatest = useRef(jumpTo);
  jumpLatest.current = jumpTo;
  const inPanel = Boolean(chrome?.panel);
  useEffect(() => {
    if (inPanel) return;
    const jump = (e: Event) => {
      const id = (e as CustomEvent<unknown>).detail;
      if (typeof id === "string") jumpLatest.current(id);
    };
    window.addEventListener(JUMP_TO_MESSAGE, jump);
    return () => window.removeEventListener(JUMP_TO_MESSAGE, jump);
  }, [inPanel]);

  // Files for the next message: uploaded to the Drive (this channel) right away; sending waits for them. Unsent, they
  // wait here as the text does while another conversation is open, and come back with it after a reload.
  const composerFiles = useComposerFiles(channel.id, () => composer.current?.focus(), {
    userId: me.user.id,
    key: draftKeyOf(channel.id, thread?.id),
  });
  const files = composerFiles.items;
  const addFiles = composerFiles.onFiles;
  const dropFiles = composerFiles.drop;
  // The box's files a voice take carried, by their uploaded ids: "Apagar gravação" puts them back.
  const sentWithVoice = useRef(new Map<string, PendingFile>());
  const canAttach =
    isMember &&
    !adjustThreadId &&
    !org.deletion &&
    !chrome?.composerReplacement &&
    !chrome?.locked &&
    channel.can?.post !== false;
  const takesFiles = canAttach && !editing;
  const fileDrop = useFileDrop(addFiles, takesFiles);
  // The composer's "+": its tip names what its menu holds here ("Anexar, emoji, agente ou comando").
  const addTip = useMemo(() => {
    const words = [
      takesFiles && t("composer.add.tipAttach"),
      t("composer.add.tipEmoji"),
      !editing && t("composer.add.tipAgent"),
      !editing && commands.length > 0 && t("composer.add.tipCommand"),
    ].filter((w): w is string => Boolean(w));
    const list = new Intl.ListFormat(i18n.language, { type: "disjunction" }).format(words);
    return list.charAt(0).toLocaleUpperCase(i18n.language) + list.slice(1);
  }, [takesFiles, editing, commands.length, t, i18n.language]);
  const column = useRef<HTMLDivElement>(null);
  const addFilesNow = useRef(addFiles);
  addFilesNow.current = addFiles;
  // A picture pasted after a click in the history (focus on the page, not the box) still joins the draft. The
  // composer's own paste runs first and takes its files.
  useEffect(() => {
    if (!takesFiles) return;
    const paste = (e: globalThis.ClipboardEvent) => {
      const target = e.target;
      if (e.defaultPrevented || !(target instanceof Element) || inTextField(target)) return;
      if (target !== document.body && !column.current?.contains(target)) return;
      const pasted = pastedFiles(e.clipboardData);
      if (pasted.length === 0) return;
      e.preventDefault();
      addFilesNow.current(pasted);
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, [takesFiles]);
  // A draft past the length limit goes as a text file instead, which agents open like any other.
  const draftAsFile = () => {
    addFiles([new File([draft.get()], t("channel.tooLong.fileName"), { type: "text/plain" })]);
    setDraft("");
  };
  const { attached, uploading } = composerFiles;

  // A key pasted in the message: nothing goes out until the person chooses (`KeyGuardDialog`).
  const [keyAsk, setKeyAsk] = useState<{
    text: string;
    found: FoundKey;
    interrupt?: boolean;
    /** The message being edited: its words are neither sent nor put in the draft once that edit ends. */
    editOf?: string;
  } | null>(null);
  if (keyAsk && keyAsk.editOf !== edit.message?.id) setKeyAsk(null);
  const onSend = (text: string, opts?: { interrupt?: boolean; keyChecked?: boolean }) => {
    if (!editing && (uploading || (!text && attached.length === 0))) return;
    const found = opts?.keyChecked ? null : looksLikeApiKey(text);
    if (found) {
      setKeyAsk({ text, found, interrupt: opts?.interrupt, editOf: edit.message?.id });
      return;
    }
    if (editing) {
      edit.save(text, (message) => changeOlder(message, false));
      return;
    }
    if (attached.length === 0 && parseMissionCommand(text)) {
      void runCommand(text);
      return;
    }
    if (missionReply && text) {
      const target = missionReply;
      setDraft("");
      setMissionReply(null);
      api.missions
        .message(org.id, target.missionId, text)
        .then((out) => toast.show(out.delivered ? t("missions.reply.sent") : t("missions.reply.queued")))
        .catch((error) => {
          setDraft(text);
          toast.show(errorText(t, error), "error");
        });
      return;
    }
    toBottom(true, true);
    setDraft("");
    const meta = answerMeta(attached);
    setQuote(null);
    // "Citar": the passages still quoted in the words, each with where it came from.
    const quotes = draftQuotes(quoteKey, text);
    if (quotes.length > 0) meta.quotes = quotes.map(withAuthor);
    forgetQuotes(quoteKey);
    if (askOnce.length > 0) meta[ASK_ONCE] = askOnce;
    setAskOnce([]);
    setOffer(null);
    withAbout((liveRef) => {
      if (liveRef) meta.liveRef = liveRef;
      // From the thread panel or page: the reply makes it a "Responder" thread (out of the channel's timeline).
      if (thread && chrome?.openThread) meta[OPEN_THREAD] = true;
      // "Parar e mandar" (⌘↵): the agent drops the step it is on and reads this now.
      send(text, thread ? thread.id : null, meta, opts?.interrupt ? { steer: "now" } : undefined);
    });
    // One that failed didn't go with it: it stays with its "Try again", as beside a recording.
    dropFiles((f) => f.status === "failed");
  };
  // About what is selected in the file beside it (ADR 0199): whatever is sent next carries it (text, a recording, a
  // GIF), then the chip goes. A comment on a picture, a video or a PDF uploads its pictures of the place first
  // (ADR 0208), so only a sent one keeps them.
  const withAbout = (
    go: (liveRef: { artifactId: string; kind: string; title: string; selection: LiveSelection } | null) => void,
  ) => {
    const file = fileHere?.about ? fileHere : null;
    const about = file?.about ?? null;
    const prepared = about && file?.prepareAbout ? file.prepareAbout(about) : null;
    file?.dropAbout();
    const carry = (selection: LiveSelection | null) =>
      go(file && selection ? { artifactId: file.artifactId, kind: file.kind, title: file.title, selection } : null);
    if (prepared) void prepared.then(carry, () => carry(about));
    else carry(about);
  };
  // A GIF or a sticker from the picker (ADR 0091): one click sends it here, as a message of its own (no text), shown
  // at once like any message I send. The tabs read the latest handler, so they stay the same across keystrokes.
  const sendMediaNow = useRef<(media: MessageMedia) => void>(() => {});
  sendMediaNow.current = (media) => {
    toBottom(true, true);
    const meta: Record<string, unknown> = {
      ...answerMeta([]),
      media,
    };
    setQuote(null);
    if (thread && chrome?.openThread) meta[OPEN_THREAD] = true;
    withAbout((liveRef) => {
      if (liveRef) meta.liveRef = liveRef;
      send("", thread ? thread.id : null, meta);
    });
  };
  const sendMedia = useCallback((media: MessageMedia) => sendMediaNow.current(media), []);
  const mediaTabs = useMediaTabs(sendMedia);
  // Voice messages (ADR 0100), where this person can write and the workspace has them; a reply to a mission goes in
  // text, to the mission. The recording goes in the box's thread with what was typed and the finished files, in one
  // message. A key pasted in the text stays in the box for the person to choose (`KeyGuardDialog`).
  // The microphone follows the workspace's switch; where voice doesn't become text yet, the first press asks first
  // (`useVoiceSetup`). A server older than `speechState` shows it only with an engine.
  const voiceSettings = useSettings(org.id);
  const voiceOn = micShown(voiceSettings.data);
  const voiceSetup = useVoiceSetup(voiceSettings.data);
  // One owner of the microphone: no voice notes while this tab is in a call.
  const inCall = useInCall();
  const voice: ComposerVoice | undefined =
    // A recording carries no "Ask once".
    voiceOn && !chrome?.locked && !missionReply && !inCall && askOnce.length === 0
      ? {
          scope: `${channel.id}:${thread?.id ?? ""}`,
          allowed: async () => {
            const asked = await voiceSetup.ask();
            if (!asked) return false;
            const { allowed, reason } = await api.voice
              .allowed(org.id)
              .catch(() => ({ allowed: true, reason: undefined }));
            if (reason === "plan") planToast(t("voice.plan"));
            else if (!allowed) toast.show(t("voice.limit"));
            return allowed;
          },
          // "gravando áudio…" for the others while it records and while it uploads (then the server keeps it until the
          // message comes); the throttle makes it one frame every 3 s, and holds the upload's while they write.
          onRecording: () => sendTyping(undefined, "voice"),
          onTake: ({ blob, durationMs, peaks }) => {
            const typed = draft.get().trim();
            const found = looksLikeApiKey(typed);
            const text = found ? "" : typed;
            toBottom(true, true);
            setQuote(null);
            if (found) setKeyAsk({ text: typed, found, editOf: edit.message?.id });
            else if (text) setDraft("");
            const sentFiles = files.filter((f) => f.status === "done" && f.ref);
            const uploading = setInterval(() => sendTyping(undefined, "voice", true), 1000);
            const meta = answerMeta(attached);
            const openThread = Boolean(thread && chrome?.openThread);
            // A failed send keeps the recording, with what was typed and attached, on its own "Não enviada" row.
            withAbout((liveRef) => {
              if (liveRef) meta.liveRef = liveRef;
              void sendVoice({
                blob,
                durationMs,
                peaks,
                threadId: thread ? thread.id : null,
                replyTo: quote?.id ?? null,
                language: i18n.language.split("-")[0] ?? null,
                text,
                meta,
                liveRef: liveRef ? { artifactId: liveRef.artifactId, selection: liveRef.selection } : null,
                openThread,
              }).finally(() => clearInterval(uploading));
            });
            for (const f of sentFiles) if (f.ref) sentWithVoice.current.set(f.ref.id, f);
            if (sentFiles.length > 0) dropFiles((f) => !sentFiles.includes(f));
          },
          onNotice: (notice: VoiceNotice) => {
            if (notice === "blocked") {
              // In the Mac app the way out opens right there: System Settings on the microphone's list.
              if (desktopPlatform() === "mac")
                toast.show(t("voice.blockedMac"), "error", {
                  label: t("voice.openMacSettings"),
                  run: () => void thisMac.openMicrophoneSettings().catch(() => {}),
                });
              else toast.show(t("voice.blockedWeb"), "error");
            } else if (notice === "asking") {
              toast.show(t("voice.asking"));
            } else {
              toast.show(t(`voice.${notice}`), "error");
            }
          },
          labels: {
            record: t("voice.record"),
            recording: t("voice.recording"),
            pause: t("voice.pause"),
            resume: t("voice.resume"),
            discard: t("voice.discard"),
            send: t("voice.send"),
            listen: t("voice.listen"),
            stopListening: t("voice.stopListening"),
            keys: t("voice.keys"),
            keysHold: t("voice.keysHold"),
            keysPaused: t("voice.keysPaused"),
            left: (seconds) => t("voice.left", { seconds }),
            askDiscard: t("voice.askDiscard"),
            askDelete: t("voice.askDelete"),
            askKeep: t("voice.askKeep"),
          },
        }
      : undefined;
  // While an agent works here: the send button turns into stop (box empty); a message sent with ↵ joins what it does,
  // with ⌘↵ stops it to be read now (anyone who writes, the stop button only for who may stop it).
  const stopName = stopTarget ? (dir.agentById.get(stopTarget.agentId)?.name ?? t("channel.unknownAgent")) : "";
  const stopGrammar = agentGrammar(stopName);
  const working = stopTarget
    ? {
        stopLabel: t("run.stopAgent", stopGrammar),
        stopText: `${t("run.stopAgent", stopGrammar)} · Esc`,
        onStop: () => stopRun(stopTarget),
        confirmEsc: escAgain.press,
      }
    : null;
  // What stands where the message box would has no header for the line over the field: it goes right above it.
  const boxless = Boolean(
    adjustThreadId || org.deletion || chrome?.composerReplacement || !isMember || channel.can?.post === false,
  );
  const escLine = escAgain.armed && stopTarget && (
    <div className={cx("composer-hint ac-iconline", boxless && "channel__notice")} role="status">
      <AgentAvatar agentId={stopTarget.agentId} name={stopName} size="xs" />
      <span>{t("run.escAgain", stopGrammar)}</span>
    </div>
  );
  // The round button's count (red for a mention of me), and its label: how many, who spoke, who is writing now.
  const myHandle = dir.memberById.get(me.user.id)?.handle?.toLowerCase();
  const unseenSummary = useMemo(
    () => unseenOf(timeline, unseenFrom, me.user.id, myHandle),
    [timeline, unseenFrom, me.user.id, myHandle],
  );
  const writingAgents = useStreams((s) =>
    scopedRuns(s)
      .filter((r) => r.status === "running")
      .map((r) => r.agentId)
      .filter((id, i, all) => all.indexOf(id) === i)
      .join(" "),
  );
  const pillOn = unseenFrom !== null || unseenRun;
  const pillWriting = pillOn && writingAgents ? writingAgents.split(" ") : [];
  const pillAuthors = unseenSummary.authors.filter((a) => !(a.type === "agent" && pillWriting.includes(a.id ?? "")));
  const pillText = pillParts(
    t,
    unseenSummary.count,
    pillAuthors.map((a) => dir.authorName(a)),
    pillWriting.map((id) => dir.agentById.get(id)?.name ?? t("channel.unknownAgent")),
    unseenSummary.mentionsMe,
  );
  /** A catch-up while away: to the "Novas" divider when it is far up, else to the end. On opening: no glide. */
  const openUnseen = (glide = true) => {
    const el = scroller.current;
    const line = el?.querySelector<HTMLElement>(".channel__unread");
    // Without layout (no size) there is nothing to measure: the end.
    if (el && line && line.offsetHeight > 0) {
      const top = line.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      if (dividerIsFar(top, el.scrollHeight, el.clientHeight)) {
        if (!glide) {
          landChatItem(el, line, "start");
          return;
        }
        autoScrollUntil.current = Date.now() + 600;
        if (!reducedMotion && typeof el.scrollTo === "function") el.scrollTo({ top: top - 12, behavior: "smooth" });
        else el.scrollTop = top - 12;
        clearUnseen();
        return;
      }
    }
    toBottom(glide);
  };
  const landingAtRead = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once the divider a catch-up asked for is drawn
  useLayoutEffect(() => {
    if (!catchUp.current || unseenFrom === null) return;
    catchUp.current = false;
    openUnseen(!landingAtRead.current);
    landingAtRead.current = false;
  }, [unseenFrom]);
  // Opening at the last read message: the line goes before the first unread one, once the messages are in.
  const atReadDone = useRef(!readFrom);
  const activityWasHidden = useRef(false);
  useLayoutEffect(() => {
    if (activityWasHidden.current) {
      activityWasHidden.current = false;
      const next = computeReadFromRef.current();
      atReadDone.current = !next;
      setReadFrom(next);
    }
    return () => {
      activityWasHidden.current = true;
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page with them arrives
  useLayoutEffect(() => {
    if (atReadDone.current || !readFrom || !serverRead) return;
    const items = timeline.flatMap((i) => (i.kind === "message" ? [i] : []));
    const id = firstUnreadId(
      items.map((i) => i.message),
      readFrom?.at,
      me.user.id,
    );
    const key = items.find((i) => i.message.id === id)?.key;
    if (!key) {
      // A page kept from an earlier visit has none of them: the end, until the fresh one lands.
      atReadDone.current = !messages.isFetching;
      stick.current = true;
      followRef.current();
      return;
    }
    atReadDone.current = true;
    stick.current = false;
    landingAtRead.current = true;
    catchUp.current = true;
    markUnseen(key);
  }, [serverRead, messages.isFetching, readFrom]);
  // The latest page read whole (back in the conversation, a while away, a change to its threads) can start past the
  // message the older pages lead into: what came between them shows in neither. Read up there, they stay, apart, as
  // the page around a message does (the round button, newer pages as the person scrolls down); else they leave, as in
  // a trim, the person kept where they read. After the landings above: a message gone to is where the person reads.
  // Never in a thread view: it holds the conversation's older pages without showing them.
  // biome-ignore lint/correctness/useExhaustiveDependencies: when the latest page or what the older pages reach moves
  useLayoutEffect(() => {
    const end = older.at(-1)?.createdAt;
    const reach = joins !== undefined && (end === undefined || joins > end) ? joins : end;
    if (thread || aroundPage || reach === undefined || latestStart === undefined || latestStart <= reach) return;
    const el = scroller.current;
    const kept = new Set(older.map((m) => m.id));
    const first = [...(el?.querySelectorAll<HTMLElement>(".ac-msg[data-message-id]") ?? [])].find(
      (row) => !kept.has(row.dataset.messageId ?? ""),
    );
    if (el && first && older.length > 0 && !stick.current && topInList(el, first) > el.scrollTop + listMover(el).held) {
      setAroundPage(true);
      setJoins(undefined);
      qc.removeQueries({ queryKey: olderKey, exact: true });
      return;
    }
    if (el && first) anchor.current = { row: first, top: topInList(el, first) };
    dropOlder();
  }, [latestStart, joins]);
  const emptySuggestions = useMemo(() => {
    if (chrome?.suggestions) return chrome.suggestions.map((text) => ({ label: text, text }));
    const a = suggestedAgent;
    // The chip names the agent as a sent message shows its mention; the text keeps the handle.
    return a
      ? greetingSuggestions(t, a.role).map((s) => ({ label: `@${a.name} ${s}`, text: `@${a.handle} ${s}` }))
      : [];
  }, [chrome?.suggestions, suggestedAgent, t]);

  // "Ajustar trecho": the channel's messages that can be in the range (and the moved ones, back in
  // their place), with the selection band in place of the timeline and its bar in place of the composer.
  const adjustInfo = useThreadInfo(org.id, adjustThreadId);
  const adjusting = adjustInfo.data;
  const movedMessages = useThreadRange(org.id, adjusting, Boolean(adjusting?.context?.moved));
  const adjustList = useMemo(() => {
    if (!adjusting) return [];
    const moved = adjusting.context?.moved ? (movedMessages.data ?? []) : [];
    return rangeCandidates(
      mergeTimeline([...older, ...(channelMessages.data ?? [])], [moved.map((m) => ({ ...m, threadId: null }))]),
    );
  }, [adjusting, movedMessages.data, older, channelMessages.data]);
  const adjust = useRangeAdjust({
    thread: adjusting,
    list: adjustList,
    channelName: channel.name,
    onDone: () => {},
  });
  // The range starts further back than what is loaded: page back to it (like `?m=`).
  const adjustFirst = adjusting?.context?.firstMessageId;
  const adjustFound = adjustList.some((m) => m.id === adjustFirst);
  // biome-ignore lint/correctness/useExhaustiveDependencies: steps while older pages arrive
  useEffect(() => {
    if (!adjustFirst || adjustFound || !serverRead || olderState !== "idle") return;
    loadOlder();
  }, [adjustFirst, adjustFound, serverRead, olderState, older.length]);
  // Esc leaves the selection (back to the thread).
  const adjustCancelRef = useRef(adjust.cancel);
  adjustCancelRef.current = adjust.cancel;
  useEffect(() => {
    if (!adjusting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(OPEN_LAYER)) return;
      adjustCancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [adjusting]);

  // The rows read these through context: the value stays the same object across renders (a keystroke
  // in the composer must not redraw every message); each call reaches this render's handlers.
  const latestActions = useRef<Required<ChannelActions>>(null as never);
  latestActions.current = {
    kind,
    canMoveWork: canAttach,
    insertMention: (handle) => {
      box.set((d) => `${d.trim() ? `${d.trim()} ` : ""}@${handle} `);
      composer.current?.focus();
    },
    quote: (passage, source) => {
      const field = composer.current;
      if (!field) return;
      const now = box.get();
      if (draftQuotes(quoteKey, now).length >= MAX_QUOTES) {
        toast.show(t("channel.quoteFull", { max: MAX_QUOTES }), "error");
        return;
      }
      // At the caret the box kept; a box never typed in (its caret at 0 with words) takes it at the end.
      const caret = field.selectionEnd === 0 && now ? now.length : field.selectionEnd;
      const next = insertQuote(now, caret, passage);
      rememberQuote(quoteKey, passage, source);
      box.set(next.text);
      requestAnimationFrame(() => {
        field.focus({ preventScroll: true });
        field.setSelectionRange(next.caret, next.caret);
      });
    },
    retry: (local) => {
      stick.current = true;
      // A recording goes again from this tab's copy of it, never as text.
      if (voiceOf(local.meta)) {
        if (!retryVoice(local.clientId)) dropLocalVoice(qc, org.id, channel.id, local.clientId ?? "");
        return;
      }
      retry(local);
    },
    editUnsent: (local) => {
      if (voiceOf(local.meta)) {
        dropLocalVoice(qc, org.id, channel.id, local.clientId ?? "");
        // What was attached to the take comes back to the box too.
        composerFiles.putBack(
          artifactRefs(local.meta).flatMap((ref) => {
            const f = sentWithVoice.current.get(ref.id);
            sentWithVoice.current.delete(ref.id);
            return f ? [f] : [];
          }),
        );
      }
      qc.setQueryData<MessageType[]>(keys.messages(org.id, channel.id), (list) =>
        list?.filter((m) => m.id !== local.id),
      );
      edit.stop();
      setDraft((now) => joinDrafts(local.body, now));
      composer.current?.focus();
    },
    resend: (body) => send(body, null, UNTYPED),
    focusComposer: () => composer.current?.focus(),
    fillComposer: (text) => {
      edit.stop();
      setDraft(text);
      composer.current?.focus();
    },
    followBottom: () => {
      if (stick.current && Date.now() >= autoScrollUntil.current) follow();
    },
    letGo,
    followAgain: () => {
      if (scroller.current && !gap && !holdingRef.current && nearBottom(scroller.current, 2)) {
        stick.current = true;
        movedByPerson.current = false;
      }
    },
    channelAgents,
    channelName: channel.name,
    // Reply in place inside a thread and on a work card or report. Opening a separate thread is explicit.
    reply: (message, mode) => {
      if (thread || (mode !== "thread" && replyToWorkHere(message))) {
        setMissionReply(null);
        edit.stop();
        setQuote(message);
        composer.current?.focus();
        return;
      }
      if (profileKeeps()) return;
      setSearchOpen(false);
      const file = message.threadId
        ? null
        : talkFileOf(artifactRefs(message.meta), (id) => qc.getQueryData(keys.artifact(org.id, id)));
      if (file && viewer) viewer.open(file, undefined, undefined, {});
      else setPanel({ id: message.threadId ?? message.id, reply: true });
    },
    openThread: (id, focus) => {
      if (profileKeeps()) return;
      setSearchOpen(false);
      setPanel({ id, reply: false, focus });
    },
    openMain: (messageId) => {
      if (chrome?.onSeeInChannel?.(messageId, channel.id)) return;
      void navigateTo({
        to: "/org/$orgId/c/$channelId",
        params: { orgId: org.id, channelId: channel.id },
        search: { m: messageId },
      });
    },
    openConsultation: (id, group) => setConsult({ id, group }),
    seeRequest: (id) => seeAsk(id),
    requestCorrection: (message, text) => {
      const handle = message.author.type === "agent" ? dir.agentById.get(message.author.id ?? "")?.handle : undefined;
      toBottom(true, true);
      send(
        handle ? `@${handle} ${text}` : text,
        thread ? thread.id : (message.threadId ?? null),
        localMeta(message, dir.authorName(message.author, message.meta), []),
      );
    },
    jumpTo,
    edit: (message) => edit.start(message),
    remove: (message) => {
      if (edit.message?.id === message.id) edit.stop();
      answeredGone(message.id);
      const epoch = olderEpoch.current;
      leaveOlder(deletedAs(qc, org.id, message));
      // Undo only once it is deleted: asked before, the delete would land after it.
      void deleteMessage.mutateAsync(message).then(
        () =>
          toast.show(t("channel.deleted"), "info", {
            label: t("channelCategories.undo"),
            run: () => restoreMessage.mutate(message.id, { onSuccess: (back) => changeOlder(back) }),
            keeps: true,
          }),
        // Refused: the pages above as they were, with what was read since.
        () => epoch === olderEpoch.current && setOlder((list) => mergeTimeline(list, [older])),
      );
    },
    replyToMission: (missionId, label) => {
      edit.stop();
      setQuote(null);
      setMissionReply({ missionId, label });
      composer.current?.focus();
    },
  };
  const inThread = Boolean(thread);
  const canEdit = canAttach && can(org, "post");
  const canRemove = (isMember || can(org, "administrator")) && !org.deletion && thread?.state !== "archived";
  // A thread with no composer (archived, read only here) has nothing for "Responder" to do.
  const replies =
    !thread || !(chrome?.composerReplacement || chrome?.locked || channel.can?.post === false || org.deletion);
  const actions = useMemo<ChannelActions>(() => {
    const now = () => latestActions.current;
    return {
      insertMention: (handle) => now().insertMention(handle),
      quote: canAttach ? (text, source) => now().quote(text, source) : undefined,
      retry: (local) => now().retry(local),
      editUnsent: (local) => now().editUnsent(local),
      resend: (body) => now().resend(body),
      focusComposer: () => now().focusComposer(),
      fillComposer: (text) => now().fillComposer(text),
      followBottom: () => now().followBottom(),
      letGo: () => now().letGo(),
      followAgain: () => now().followAgain?.(),
      channelAgents,
      channelName: channel.name,
      reply: replies ? (message, mode) => now().reply(message, mode) : undefined,
      // A thread view has no panel: its links go to the thread's page.
      openThread: inThread ? undefined : (id, focus) => now().openThread(id, focus),
      canMoveWork: now().canMoveWork,
      openMain: inThread ? (id) => now().openMain(id) : undefined,
      openConsultation: (id, group) => now().openConsultation(id, group),
      seeRequest: (id) => now().seeRequest(id),
      requestCorrection: (message, text) => now().requestCorrection(message, text),
      jumpTo: (messageId) => now().jumpTo(messageId),
      replyToMission: (missionId, label) => now().replyToMission(missionId, label),
      edit: canEdit ? (message) => now().edit(message) : undefined,
      remove: canRemove ? (message) => now().remove(message) : undefined,
      kind,
    };
  }, [channelAgents, channel.name, inThread, replies, canAttach, canEdit, canRemove, kind]);

  // A DM with an agent (not one of its threads): its side column.
  const agentDm = Boolean(chrome?.dmAgentId) && !thread;
  const tasksControl = useMemo(
    () => (tasksAgentId ? { tasks: agentTasks, open: tasksOpen, toggle: toggleTasks } : null),
    [tasksAgentId, agentTasks, tasksOpen, toggleTasks],
  );
  const Tag = chrome?.panel ? "section" : "main";
  // Enter in the header search: its results in the panel, in place of any other.
  const openSearch = () => {
    if (profileKeeps()) return;
    setPanel(null);
    setAgentPlace(null);
    setFilePlace(null);
    setSearchOpen(true);
  };
  // Anything open in the column's place: its toggle closes that and shows the column.
  const paneOpen = Boolean(panel || profile || searchOpen || tasksOpen || filePlace);
  const toggleColumn = (column: { open: boolean; toggle: () => void }) => {
    // The column opens or closes by hand: it glides in or out (`SideSheet`), never on a page's first paint.
    columnMoved.current = performance.now();
    if (!paneOpen) return column.toggle();
    if (profileKeeps()) return;
    setPanel(null);
    setAgentPlace(null);
    setFilePlace(null);
    setSearchOpen(false);
    setTasksOpen(false);
    if (!column.open) column.toggle();
  };
  const side: DmSideControl | null =
    agentDm && dmAgent
      ? {
          open: !paneOpen && dmSidebar.open,
          // A side panel floats over the conversation: the column stays under it, so nothing moves behind the scrim.
          docked: dmSidebar.column,
          toggle: () => toggleColumn(dmSidebar),
        }
      : null;
  // It takes over from the conversation's skeleton (`ChannelSkeleton`): no second entrance of the whole view.
  const [continues] = useState(skeletonOnScreen);
  // Beside the conversation: a DM's details, else a channel's members, unless a file docked there takes the room.
  const dmDocked = Boolean(side && dmAgent && side.docked && !dmSidebar.sheet);
  const membersDocked = !chrome && membersColumn.column;
  const columnDocked = !filePlace && (dmDocked || membersDocked);
  const codeReadOnly = Boolean(chrome?.composerReplacement || !isMember || channel.can?.post === false || org.deletion);
  // Attach the next action to the update that prompted it. With no update yet, keep it available below the history.
  const codingAction = useMemo(() => {
    if (!session || repliesPending) return null;
    const messages = threadMessages.data;
    const last = messages?.at(-1);
    const attached =
      last?.author.type === "agent" && (last.meta?.codingUpdate as { id?: unknown } | undefined)?.id === session.id;
    return {
      messageId: attached ? last.id : null,
      content: <CodingNextAction reference={session} messages={messages} readOnly={codeReadOnly} />,
    };
  }, [session, repliesPending, threadMessages.data, codeReadOnly]);
  // The work's sheet the page stands on, where the docked column goes beside it.
  const pages = page?.parentElement?.classList.contains("shell__pages") ? page.parentElement : null;
  // The column needs `page`, so it comes one commit after the mount: re-pin in the commit that narrows the list, not a
  // resize later.
  const columnShown = columnDocked && Boolean(page);
  const lastColumnShown = useRef(columnShown);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-pins only when the column beside the list changes
  useLayoutEffect(() => {
    if (lastColumnShown.current === columnShown) return;
    lastColumnShown.current = columnShown;
    if (stick.current && Date.now() >= autoScrollUntil.current) follow();
  }, [columnShown]);
  const sideColumn =
    dmDocked && dmAgent ? (
      <AgentSidebar agent={dmAgent} channelId={channel.id} onClose={side?.toggle} />
    ) : (
      <MembersColumn
        channel={channel}
        isMember={readable}
        people={channelPeople}
        agents={channelAgents}
        pending={!members.data || dir.loading}
        onClose={() => toggleColumn(membersColumn)}
        {...(addsMembers ? { onAdd: addMembers } : {})}
      />
    );

  return (
    <PushAskContext.Provider value={pushAsk}>
      {/* A thread inside the panel opens profiles in its channel's panel, not inside itself. */}
      <AgentPanelContext.Provider value={chrome?.panel ? outerPanel : openAgentPanel}>
        <MessageLookContext.Provider value={look}>
          <ChannelActionsContext.Provider value={actions}>
            {/* A thread's previews open their file beside its conversation, not inside the thread. */}
            <ThreadsAndFiles threads={threadsStore} openFile={thread ? outerFile : openFilePanel}>
              {/* A DM with an agent reads as one centered column; channels, threads and DMs between people
            are a left-aligned team chat. */}
              <Tag
                ref={pageRef}
                className={cx("shell__main shell__main--chat", chrome?.panel && "thread-panel__chat")}
                data-continues={continues || undefined}
              >
                {/* A page's own header (a DM's) gets the agent's tasks for its pill (`AgentTasksPill`). */}
                {chrome?.header ? (
                  <AgentTasksContext.Provider value={tasksControl}>
                    <AgentPanelShownContext.Provider value={profile?.agentId ?? null}>
                      {typeof chrome.header === "function"
                        ? chrome.header({
                            onSearch: openSearch,
                            side,
                            searching: searchOpen,
                            session: session
                              ? {
                                  identity: <CodingSessionIdentity reference={session} readOnly={codeReadOnly} />,
                                  details: <CodingDetailsButton reference={session} readOnly={codeReadOnly} />,
                                }
                              : undefined,
                          })
                        : chrome.header}
                    </AgentPanelShownContext.Provider>
                  </AgentTasksContext.Provider>
                ) : (
                  <ChannelHeader
                    channel={channel}
                    isMember={readable}
                    queueMachine={queueMachine}
                    people={channelPeople}
                    agents={channelAgents}
                    columnOpen={!paneOpen && membersColumn.open}
                    onColumn={() => toggleColumn(membersColumn)}
                    onSearch={openSearch}
                    searching={searchOpen}
                  />
                )}
                {/* Under the header: the conversation. */}
                <div className="channel__body">
                  <div
                    ref={column}
                    className="channel__col"
                    data-width={session ? undefined : chatWidthOf(org.chatPrefs)}
                    data-wallpaper={wallpaper?.wallpaper.kind}
                    style={wallpaper?.vars}
                    {...fileDrop.props}
                  >
                    {fileDrop.over && (
                      <div className="channel__file-drop" role="status">
                        <div className="channel__file-drop-card">
                          <span className="channel__file-drop-icon" aria-hidden="true">
                            <Icon name="upload" size={20} />
                          </span>
                          <strong>{t("channel.dropFileTitle")}</strong>
                          <span>{t("channel.dropFileNote")}</span>
                        </div>
                      </div>
                    )}
                    {wallpaper && <ChatWallpaper wallpaper={wallpaper.wallpaper} strength={wallpaper.strength} />}
                    {isMember && !chrome?.panel && <ConversationCall channelId={channel.id} />}
                    {isMember && (
                      <ChannelPinnedBar
                        channelId={channel.id}
                        channelName={chrome ? undefined : channel.name}
                        threadId={thread?.id}
                      />
                    )}
                    {!chrome && isMember && arriving && (
                      <ArrivalCard
                        channel={channel}
                        onSayHi={() => composer.current?.focus()}
                        onClose={arrival.close}
                      />
                    )}

                    {!readable ? (
                      <div className="channel__empty">
                        <EmptyState
                          icon="channel"
                          title={t("channel.notMemberTitle")}
                          actions={
                            <Button
                              variant="primary"
                              onClick={() => join.mutate()}
                              disabled={join.isPending}
                              loading={join.isPending}
                            >
                              {t("channel.join", { channel: channel.name })}
                            </Button>
                          }
                        >
                          {t("channel.notMemberText")}
                        </EmptyState>
                      </div>
                    ) : (
                      <>
                        {olderState === "loading" && (
                          <div className="channel__older" role="status">
                            <span className="channel__older-pill">
                              <Spinner size={14} />
                              {t("channel.loadingOlder")}
                            </span>
                          </div>
                        )}
                        {olderState !== "loading" && <DatePill scroller={scroller} ref={datePill} />}
                        <RowsProvider
                          asks={askRegistry}
                          emoji={emojiPicker}
                          dock={dockOn ? requestDock : null}
                          stop={stopTarget?.runId}
                          drawn={rowDrawn}
                          seat={{
                            orgId: org.id,
                            channelId: channel.id,
                            rightHandId,
                            dm: Boolean(chrome?.dmAgentId || chrome?.dmPersonId || thread?.channelKind === "dm"),
                          }}
                          code={thread?.channelKind === "code"}
                        >
                          <section
                            ref={scroller}
                            className="channel__messages"
                            data-look={look.style}
                            data-faces={look.faces ? undefined : "false"}
                            data-wallpaper={wallpaper?.wallpaper.kind}
                            data-manual-anchor={
                              anchorsScroll() ? undefined : timeline.length <= MESSAGES_PAGE + OLDER_PAGE ? "page" : ""
                            }
                            aria-label={t("channel.messages")}
                            aria-live="polite"
                            aria-relevant="additions"
                            onWheel={(e) => {
                              markScrollGesture();
                              if (e.deltaY < 0) {
                                markUpGesture();
                                letGo();
                                // A list that can't scroll further up sends no scroll: too short to scroll, or already
                                // where the wheel takes it when the rows above land without moving it. The wheel brings
                                // the rows above itself, and once every row is drawn, the page before.
                                const el = e.currentTarget;
                                if (el.scrollTop <= el.clientHeight * PAGE_AHEAD_SCREENS && !revealAbove()) loadOlder();
                              } else markGesture();
                            }}
                            onTouchMove={() => {
                              markScrollGesture();
                              markUpGesture();
                            }}
                            // On the list itself, not on a row: its scrollbar.
                            onPointerDown={(e) => (e.target === e.currentTarget ? markUpGesture() : markGesture())}
                            onKeyDown={(e) => (isScrollUpKey(e) ? markUpGesture() : markGesture())}
                            onScroll={(e) => {
                              const previousTop = lastScrollTop.current;
                              lastScrollTop.current = e.currentTarget.scrollTop;
                              measureFar(e.currentTarget);
                              // Only the person scrolling unpins (or loads older pages); layout changes never do.
                              const byPerson = Date.now() - lastGesture.current < GESTURE_MS;
                              // A drag selecting text past the top edge scrolls up too: the person is reading.
                              const upByPerson =
                                Date.now() - lastUpGesture.current < GESTURE_MS ||
                                (byPerson && selectingIn(e.currentTarget));
                              if (byPerson) datePill.current?.poke();
                              const ahead = e.currentTarget.clientHeight * PAGE_AHEAD_SCREENS;
                              // Where the person reads, a shift held during a fling included: else each page landing asks for the next.
                              const readTop = e.currentTarget.scrollTop + listMover(e.currentTarget).held;
                              if (byPerson && readTop <= ahead && !revealAbove()) loadOlder();
                              if (upByPerson && previousTop !== null && e.currentTarget.scrollTop < previousTop) {
                                letGo();
                                return;
                              }
                              // Away from the latest page, its end is not the conversation's: newer pages, never pinned.
                              if (gap) {
                                const below = e.currentTarget.scrollHeight - e.currentTarget.scrollTop;
                                if (byPerson && below - e.currentTarget.clientHeight <= ahead) loadNewer();
                                return;
                              }
                              const near = nearBottom(e.currentTarget);
                              if (!near && (!byPerson || Date.now() < autoScrollUntil.current)) return;
                              // Pinned again only when the person comes back down, not by layout.
                              const movedDown = previousTop !== null && e.currentTarget.scrollTop > previousTop;
                              if (near && !stick.current && !(byPerson && movedDown)) return;
                              stick.current = near;
                              if (near) {
                                movedByPerson.current = false;
                                clearUnseen();
                              } else movedByPerson.current = true;
                              // The person reached the end by themselves: the answer was read, the hold is over.
                              if (near && byPerson) {
                                markRead();
                                if (holdingRef.current) setHold(false);
                                trimSoon();
                              }
                            }}
                          >
                            {/* A personal workspace's group conversation opens with its cover (ADR 0159), above its
                                first message: shown once the conversation's start is loaded. */}
                            {groupConversation && readable && !thread && startLoaded && (
                              <GroupCover
                                name={channel.name}
                                agentIds={channelAgents.map((a) => a.id)}
                                who={groupWho(t, me.user.id, channelPeople, channelAgents)}
                                hint={
                                  serverRead && timeline.length === 0 && channel.can?.post !== false
                                    ? t("chat.sayHiText")
                                    : undefined
                                }
                              />
                            )}
                            {/* Pushes short channels down, next to the composer. */}
                            <div className="channel__spacer" aria-hidden="true" />
                            {chrome?.top}
                            {!introPending && startLoaded && chrome?.intro}
                            {(messages.isLoading || introPending || seeking) && <LoadingConversation />}
                            {messages.isError && !messages.data && (
                              <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />
                            )}
                            {serverRead &&
                              timeline.length === 0 &&
                              slots.length === 0 &&
                              !thread &&
                              !adjusting &&
                              !chrome?.intro &&
                              !groupConversation && (
                                <div className="channel__empty">
                                  <EmptyState
                                    size="panel"
                                    icon="message"
                                    agent={lookOf(dir.agentById.get(chrome?.dmAgentId ?? "")) ?? rightHandLook}
                                    title={
                                      channel.can?.post === false
                                        ? t("chat.readOnlyEmpty")
                                        : (chrome?.emptyTitle ?? t("chat.sayHiChannel", { channel: channel.name }))
                                    }
                                    actions={
                                      emptySuggestions.length > 0 && channel.can?.post !== false ? (
                                        <fieldset className="channel__suggestions">
                                          <legend className="ac-visually-hidden">{t("chat.suggestions")}</legend>
                                          {emptySuggestions.map((s) => (
                                            <Button
                                              key={s.text}
                                              size="sm"
                                              onClick={() => {
                                                setDraft(s.text);
                                                composer.current?.focus();
                                              }}
                                            >
                                              {s.label}
                                            </Button>
                                          ))}
                                        </fieldset>
                                      ) : undefined
                                    }
                                  >
                                    {channel.can?.post === false
                                      ? undefined
                                      : (chrome?.emptyText ?? (chrome?.dmPersonId ? undefined : t("chat.sayHiText")))}
                                  </EmptyState>
                                </div>
                              )}
                            {adjustThreadId ? (
                              <RangeRows
                                adjust={adjust}
                                scroller={scroller}
                                renderMessage={(m) => (
                                  <ErrorBoundary resetKey={m} fallback={unshownLine}>
                                    <TimelineMessage
                                      message={m}
                                      grouped={false}
                                      entering={false}
                                      modelLabels={NO_LABELS}
                                    />
                                  </ErrorBoundary>
                                )}
                              />
                            ) : (
                              <LivePresenceScope ids={liveFileIds}>
                                <Timeline
                                  items={repliesPending || introPending || seeking ? NO_ROWS : timeline}
                                  // Held rows aren't its first load: counted then, they would all enter as new ones.
                                  ready={serverRead && !repliesPending && !introPending && !seeking}
                                  slots={gap ? NO_SLOTS : slots}
                                  runKeys={runKeys.current}
                                  divider={divider}
                                  channelId={channel.id}
                                  runVisible={runVisible}
                                  dmPersonId={thread ? undefined : chrome?.dmPersonId}
                                  consultGroups={consultGroups}
                                  seenId={thread ? null : seenId}
                                  from={repliesPending || introPending || seeking ? 0 : firstRow}
                                  codingRoot={session}
                                  codingAction={codingAction}
                                  openThreadId={panel?.id ?? null}
                                />
                                {codingAction && !codingAction.messageId && codingAction.content}
                                {repliesPending && (
                                  <LoadingConversation count={Math.min((thread?.replyCount ?? 0) + 1, 6)} />
                                )}
                                {!thread && (
                                  <ArchivedThreadsNote
                                    channelId={channel.id}
                                    count={archivedThreads.data?.threads.length ?? 0}
                                  />
                                )}
                              </LivePresenceScope>
                            )}
                            {ephemeral && (
                              <MissionEphemeral
                                kind={ephemeral.kind}
                                missionId={ephemeral.missionId}
                                onClose={() => setEphemeral(null)}
                              />
                            )}
                            <LiveMemoryCards channelId={channel.id} />
                            <LiveNotices channelId={channel.id} />
                            {!adjustThreadId && (
                              <WorkingTail
                                channelId={channel.id}
                                threadId={thread?.id ?? null}
                                visible={runVisible}
                                pendingAsks={pendingAsks}
                                onSeeAsk={seeAsk}
                                consultBlocks={consultGroups.nearEnd}
                                handoffsInView={handoffsInView}
                                messages={consultRows}
                              />
                            )}
                          </section>
                        </RowsProvider>
                        <div className="channel__composer">
                          {/* Over its top edge, stacked up from there and taking no room in the conversation: the
                              day's greeting stands on it, the ways down to the latest messages float over that. */}
                          <div className="channel__floor">
                            <ToLatest
                              shown={!adjustThreadId && (far || pillOn || gap)}
                              count={unseenSummary.count}
                              mentionsMe={unseenSummary.mentionsMe}
                              label={
                                pillText.length > 0
                                  ? t("channel.newPill.label", { text: pillText.join(" · ") })
                                  : t("channel.toLatest")
                              }
                              onClick={() => toBottom(true)}
                            />
                            {holding && (
                              <div className="channel__pill">
                                <Button size="sm" className="ac-new-messages" onClick={() => toBottom(true)}>
                                  <Icon name="chevronDown" size={16} />
                                  {t("channel.endOfReply")}
                                </Button>
                              </div>
                            )}
                            {!chrome && isMember && !arriving && (
                              <ChannelWelcome channelId={channel.id} messages={messages.data} onRead={jumpTo} />
                            )}
                          </div>
                          {chrome?.composerSky}
                          {!chrome?.intro && !org.deletion && (
                            <NoAiBanner agentIds={channelAgents.map((a) => a.id)} dmAgentId={chrome?.dmAgentId} />
                          )}
                          {channel.name === "general" && !thread && !chrome?.dmAgentId && !org.deletion && (
                            <TeamStalledBanner />
                          )}
                          <ActivityBar
                            channelId={channel.id}
                            threadId={thread?.id ?? null}
                            visible={runVisible}
                            asks={asksOut}
                            waitingTitle={waitingTitle}
                            pendingAsks={pendingAsks}
                            onSeeAsk={seeAsk}
                            waiting={waitingHere}
                            onSeeWaiting={seeWaiting}
                            consultBlocks={consultGroups.nearEnd}
                            handoffsInView={handoffsInView}
                            messages={consultRows}
                            member={isMember}
                          />
                          {/* Requests from elsewhere have no row to leave a stub in. They share the local dock. */}
                          <RequestDockProvider value={requestDock}>
                            {isMember &&
                              approvalsAway.map((item) => (
                                <ApprovalAsk
                                  key={item.review.id}
                                  approval={item.review}
                                  agent={dir.anyAgent(item.review.agentId)}
                                  members={dir.memberById}
                                  neutral={item.neutral}
                                  origin={<ApprovalSource item={item} onSee={seeWaiting} />}
                                />
                              ))}
                          </RequestDockProvider>
                          {dockOn || (isMember && approvalsAway.length > 0) ? (
                            <RequestDockHost dock={requestDock} />
                          ) : null}
                          {boxless && escLine}
                          {adjustThreadId ? (
                            <RangeBar adjust={adjust} />
                          ) : org.deletion ? (
                            // Being deleted, it reads as ever and takes no message (ADR 0088 §7).
                            <p className="channel__notice channel__readonly ac-iconline" role="status">
                              <Icon name="lock" size={16} />
                              <span>{t("deleting.composer")}</span>
                            </p>
                          ) : chrome?.composerReplacement ? (
                            chrome.composerReplacement
                          ) : !isMember ? (
                            <div className="channel__notice channel__readonly channel__admin-read" role="status">
                              <span className="ac-iconline">
                                <Icon name="eye" size={16} />
                                <span>{t("channel.adminReading")}</span>
                              </span>
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => join.mutate()}
                                disabled={join.isPending}
                                loading={join.isPending}
                              >
                                {t("channel.join", { channel: channel.name })}
                              </Button>
                            </div>
                          ) : channel.can?.post === false ? (
                            // The channel's exceptions keep me from sending here (ADR 0134): reading stays open.
                            <p className="channel__notice channel__readonly ac-iconline" role="status">
                              <Icon name="lock" size={16} />
                              <span>{t("channel.perms.readOnlyComposer")}</span>
                            </p>
                          ) : (
                            <>
                              {actions.quote && (
                                <QuoteSelection
                                  scope={scroller}
                                  onQuote={(text, source) => actions.quote?.(text, source)}
                                />
                              )}
                              <div data-docked-field="">
                                <DraftComposer
                                  key={edit.message?.id ?? ""}
                                  draft={box}
                                  edit={
                                    editing
                                      ? {
                                          header: <QuoteBar onCancel={edit.cancel} />,
                                          label: t("channel.editing"),
                                          canSendEmpty:
                                            artifactRefs(edit.message?.meta).length > 0 ||
                                            forwardedOf(edit.message?.meta) !== null,
                                          disabled: edit.saving,
                                          sendLabel: t("common.save"),
                                          sendText: t("common.save"),
                                          attachments: undefined,
                                          onFiles: undefined,
                                          commands: undefined,
                                          emoji: emojiLabels,
                                          pickerTabs: undefined,
                                          voice: undefined,
                                          working: null,
                                          agentBusy: false,
                                        }
                                      : null
                                  }
                                  handed={handed}
                                  uploading={uploading && !editing}
                                  finishingHint={
                                    <div className="composer-quote ac-iconline" role="note">
                                      <Icon name="edit" size={16} />
                                      <span className="composer-quote__who">{t("teamPlan.firstTask.finish")}</span>
                                    </div>
                                  }
                                  longNotice={(text) => (
                                    <LongDraftNotice
                                      length={text.trim().length}
                                      onAsFile={
                                        chrome?.locked || editing || files.length >= MAX_ATTACHMENTS
                                          ? undefined
                                          : draftAsFile
                                      }
                                    />
                                  )}
                                  onTyped={(v) => {
                                    if (v.trim()) sendTyping(v);
                                    for (const id of askOnce)
                                      if (!mentionsHandle(v, dir.agentById.get(id)?.handle ?? "")) dropAsk(id);
                                  }}
                                  offer={
                                    offer
                                      ? {
                                          handle: dir.agentById.get(offer)?.handle ?? "",
                                          line: (
                                            <OutsideAgentOffer
                                              key={offer}
                                              channel={channel}
                                              agentId={offer}
                                              once={askOnce.includes(offer)}
                                              onOnce={(once) => {
                                                if (once) setAskOnce((ids) => [...ids, offer]);
                                                else dropAsk(offer);
                                                composer.current?.focus();
                                              }}
                                              onDone={() => {
                                                setOffer(null);
                                                composer.current?.focus();
                                              }}
                                            />
                                          ),
                                        }
                                      : null
                                  }
                                  silent={!chrome && !thread && silence ? `${me.user.id}.${channel.id}` : undefined}
                                  onFocus={() => sendIntent("focus")}
                                  escAgain={escLine}
                                  header={
                                    answering ? (
                                      <>
                                        <QuoteBar
                                          reply={answering}
                                          onCancel={() => {
                                            setQuote(null);
                                            composer.current?.focus();
                                          }}
                                        />
                                        {aboutBar}
                                      </>
                                    ) : (
                                      aboutBar
                                    )
                                  }
                                  attachments={composerFiles.attachments}
                                  onFiles={canAttach ? addFiles : undefined}
                                  canSendEmpty={attached.length > 0}
                                  format={formatLabels}
                                  emoji={mediaTabs ? { ...emojiLabels, button: mediaTabs.button } : emojiLabels}
                                  pickerTabs={mediaTabs?.tabs}
                                  pickerLabels={mediaTabs?.labels}
                                  id={`composer-${thread?.id ?? channel.id}`}
                                  textareaRef={composer}
                                  keepsEsc={Boolean(stopTarget) && !chrome?.panel}
                                  onSend={onSend}
                                  working={chrome?.locked ? null : working}
                                  agentBusy={Boolean(busyTarget)}
                                  voice={voice}
                                  disabled={Boolean(chrome?.locked)}
                                  label={
                                    chrome?.composerLabel ??
                                    (composerTarget
                                      ? t("channel.composerDm", { name: composerTarget })
                                      : t("channel.composerLabel", { channel: channel.name }))
                                  }
                                  placeholder={
                                    // Who or where, alone: the @ menu teaches itself when the person types @.
                                    chrome?.composerLabel ??
                                    (composerTarget
                                      ? t("channel.composerDm", { name: composerTarget })
                                      : t("channel.composerLabel", { channel: channel.name }))
                                  }
                                  sendLabel={t("channel.send")}
                                  sendText={t("channel.send")}
                                  attachLabel={t("channel.attach")}
                                  add={{
                                    button: t("composer.add.button"),
                                    tip: addTip,
                                    // An edit calls nobody.
                                    mention: editing ? undefined : t("composer.add.mention"),
                                  }}
                                  pills={composerPills}
                                  links={{
                                    listLabel: t("wiki.editor.suggest"),
                                    search: (q) =>
                                      (wikiPages.data ?? [])
                                        .filter((p) => p.title.toLowerCase().includes(q.trim().toLowerCase()))
                                        .slice(0, 8)
                                        .map((p) => ({
                                          key: `wiki:${p.slug}`,
                                          insert: p.title,
                                          label: p.title,
                                          description: p.folder || undefined,
                                          leading: <Icon name="book" size={16} />,
                                        })),
                                  }}
                                  commands={
                                    commands.length > 0
                                      ? { listLabel: t("composer.commands"), list: commands }
                                      : undefined
                                  }
                                  channels={{ search: channelSearch, listLabel: t("channelRefs.list") }}
                                  mentions={{
                                    search: mentionSearch,
                                    listLabel: t("mentions.list"),
                                    onPick: (item) => {
                                      if (editing) return;
                                      if (item.key.startsWith("agent:")) sendIntent("mention", item.key.slice(6));
                                      // Only a channel's list carries the note (a DM takes no new member).
                                      if (item.note && item.key.startsWith("agent:")) setOffer(item.key.slice(6));
                                    },
                                  }}
                                />
                              </div>
                              {voiceSetup.dialog}
                              <KeyGuardDialog
                                ask={keyAsk}
                                onClose={() => setKeyAsk(null)}
                                onAnyway={() => {
                                  setKeyAsk(null);
                                  if (keyAsk) onSend(keyAsk.text, { interrupt: keyAsk.interrupt, keyChecked: true });
                                }}
                                onRemove={() => {
                                  setKeyAsk(null);
                                  if (keyAsk) box.set(withoutApiKeys(keyAsk.text));
                                  composer.current?.focus();
                                }}
                              />
                              {chrome?.composerNote && !chrome.locked && (
                                <p className="ac-composer__hint">{chrome.composerNote}</p>
                              )}
                              {chrome?.locked && (
                                <p className="ac-composer__hint">
                                  {chrome.locked} {chrome.lockedAction}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    )}

                    {!chrome?.header && (
                      <ChannelDetails
                        open={detailsOpen}
                        onOpenChange={(open) => {
                          setDetailsOpen(open);
                          if (!open) setAddFirst(false);
                        }}
                        channel={channel}
                        startAdding={addFirst}
                      />
                    )}
                    {missionDraft !== null && (
                      <NewMissionDialog
                        open
                        onOpenChange={(o) => !o && setMissionDraft(null)}
                        initialGoal={missionDraft}
                        initialChannelId={chrome?.dmAgentId ? undefined : channel.id}
                        initialAgentId={suggestedAgent?.id}
                      />
                    )}
                  </div>
                  {/* A thread, the search's results or an agent's page floats over the conversation (`SidePanel`), one
                  at a time; the members column stays under it. */}
                  {profile ? (
                    <AgentPanel
                      key={`${profile.agentId}:${profile.item ?? ""}`}
                      agentId={profile.agentId}
                      tab={profile.tab}
                      item={profile.item}
                      closeRequest={profile.close}
                      onTab={(tab) => setAgentPlace({ agentId: profile.agentId, tab }, { replace: true })}
                      onClose={closeProfile}
                    />
                  ) : tasksOpen && tasksAgentId ? (
                    <AgentTasksPanel
                      agentId={tasksAgentId}
                      channelId={channel.id}
                      tasks={agentTasks}
                      hidden={hiddenCount(taskView.data?.hidden, tasksAgentId)}
                      onClose={() => setTasksOpen(false)}
                    />
                  ) : panel || searchOpen ? (
                    <SidePanel
                      resizable
                      inAddress={Boolean(panel)}
                      label={t(panel ? "threads.side.label" : "searchPage.panel.label")}
                      onClose={() => {
                        setPanel(null);
                        setSearchOpen(false);
                      }}
                    >
                      {searchOpen && (
                        <MessageLookContext.Provider value={searchLook}>
                          <SearchResultsPanel
                            channelId={channel.id}
                            hidden={Boolean(panel)}
                            jumping={focusDone ? undefined : focusTarget}
                            onClose={() => setSearchOpen(false)}
                            onOpenThread={(id, focus) => {
                              hitThread.current = id;
                              setPanel({ id, reply: false, focus });
                            }}
                          />
                        </MessageLookContext.Provider>
                      )}
                      {panel && (
                        <ThreadPage
                          key={`${panel.id}:${panel.focus ?? ""}`}
                          threadId={panel.id}
                          reply={panel.reply}
                          focusMessageId={panel.focus}
                          onClose={() => {
                            setPanel(null);
                            setSearchOpen(false);
                          }}
                          {...(searchOpen ? { onBack: () => setPanel(null) } : {})}
                          onGone={() => {
                            setPanel(null, { replace: true });
                            toast.show(t("threads.view.notFoundTitle"));
                          }}
                          onSeeInChannel={(messageId, channelId) => {
                            if (channelId !== channel.id) return false;
                            setPanel(null);
                            // The panel covers the conversation: the results close too (the header's field keeps the
                            // words, one click brings them back).
                            setSearchOpen(false);
                            jumpTo(messageId);
                            return true;
                          }}
                        />
                      )}
                    </SidePanel>
                  ) : (
                    side &&
                    dmAgent &&
                    dmSidebar.sheet && (
                      <AgentSidebar agent={dmAgent} channelId={channel.id} floating onClose={dmSidebar.closeSheet} />
                    )
                  )}
                  {/* A file docked beside the conversation takes the column's room. Docked, the column is a sheet
                  beside the page's (`SideSheet`); where the page has no sheet around it, it stays in the body. */}
                  {columnDocked && page && !pages && sideColumn}
                </div>
              </Tag>
              {columnDocked && pages && (
                <SideSheet pages={pages} moved={columnMoved}>
                  {sideColumn}
                </SideSheet>
              )}
              {consultId && (
                /* Rows from more than the two people of a DM: they keep their names there too. */
                <MessageLookContext.Provider value={namedLook}>
                  <ConsultationDialog
                    key={consultId}
                    channelId={channel.id}
                    // The same header from a DM and from a thread of it.
                    channelName={
                      chrome?.composerTarget || (thread?.channelKind ?? "channel") !== "channel" ? null : channel.name
                    }
                    consultationId={consultId}
                    dmAgentId={chrome?.dmAgentId}
                    group={consult?.group}
                    onClose={() => setConsult(null)}
                    // The composer takes the focus once the dialog is gone: its trap would hold it while open.
                    onTalk={(handle) => {
                      setConsult(null);
                      actions.insertMention(handle);
                      requestAnimationFrame(() => actions.focusComposer());
                    }}
                    onAnswer={() => {
                      setConsult(null);
                      requestAnimationFrame(() => actions.focusComposer());
                    }}
                    renderMessage={(m, grouped) => (
                      <ErrorBoundary resetKey={m} fallback={unshownLine}>
                        <TimelineMessage
                          message={m}
                          grouped={grouped}
                          entering={false}
                          modelLabels={NO_LABELS}
                          readOnly
                        />
                      </ErrorBoundary>
                    )}
                  />
                </MessageLookContext.Provider>
              )}
              {!chrome && !profile && membersColumn.sheet && (
                <MembersSheet
                  channel={channel}
                  isMember={readable}
                  people={channelPeople}
                  agents={channelAgents}
                  {...(addsMembers
                    ? {
                        onAdd: () => {
                          membersColumn.closeSheet();
                          addMembers();
                        },
                      }
                    : {})}
                  onClose={membersColumn.closeSheet}
                />
              )}
              {filePlace && (
                <Suspense fallback={null}>
                  <FilePanel key={filePlace.fileId} place={filePlace} onClose={closeFilePanel} />
                </Suspense>
              )}
            </ThreadsAndFiles>
          </ChannelActionsContext.Provider>
        </MessageLookContext.Provider>
      </AgentPanelContext.Provider>
    </PushAskContext.Provider>
  );
}

/** Rows right after a thread marker or a closed thread's line keep their own header. */
function ungroupAfter(items: TimelineItem[], special: (m: MessageType) => boolean): TimelineItem[] {
  let after = false;
  return items.map((item) => {
    if (item.kind !== "message") {
      after = false;
      return item;
    }
    const out = after && item.grouped ? { ...item, grouped: false } : item;
    after = special(item.message);
    return out;
  });
}

const unshownLine = () => <UnshownLine />;
const unshownPart = () => <UnshownLine part />;

/**
 * Each part of a message (its text, a card, its receipts) in its own boundary: one that fails to draw is a quiet line
 * and the text and the other parts stay. The row's boundary still holds the rest (the header).
 */
function Parts({ resetKey, children }: { resetKey: unknown; children: ReactNode }) {
  return Children.map(children, (part) => {
    if (part == null) return null;
    return (
      <ErrorBoundary resetKey={resetKey} fallback={unshownPart}>
        {part}
      </ErrorBoundary>
    );
  });
}

/**
 * Persisted rows, then the agents' live blocks at the end (their replies are posted there, after what people sent
 * meanwhile), except a block showing its browser card: it stays where the card showed (`browserCardAt`). One flat
 * keyed list: an answer seen live is drawn under its block's key, so the final message takes a drawn block's place
 * without a remount. Memoized: a run's events don't re-render it.
 */
const Timeline = memo(function Timeline({
  items,
  ready,
  slots,
  runKeys,
  divider,
  channelId,
  runVisible,
  dmPersonId,
  consultGroups,
  seenId = null,
  from = 0,
  codingRoot,
  codingAction,
  openThreadId = null,
}: {
  items: ReturnType<typeof buildTimeline>;
  /** The first page loaded: rows from then on slide in. */
  ready: boolean;
  /** The agents' blocks at work (`chat/run-slots.ts`). */
  slots: RunSlot[];
  /** Each block's key by run id: its final message is drawn under it. */
  runKeys: Map<string, string>;
  /** "Novas": before this row, fading once the person got there. */
  divider: { key: string; fading: boolean } | null;
  /** This conversation's channel, and which runs' threads it shows (a held browser card's place). */
  channelId: string;
  runVisible: { current: (r: { threadId: string | null; provisional?: boolean }) => boolean };
  /** A DM with this person: my turns' time lines keep the slot of their face (`SeenMark`). */
  dmPersonId?: string;
  /** The agents' questions to other agents: inside the replies that asked, and how their answers draw. */
  consultGroups: ConsultGroups;
  /** My message they read last: their face is its receipt. */
  seenId?: string | null;
  /** The first row drawn: a conversation opening at its end draws the rows above its last ones as the person nears them. */
  from?: number;
  codingRoot?: CodingRoot | null;
  codingAction?: { messageId: string | null; content: ReactNode } | null;
  /** The thread open in the panel beside the channel: only its line reads it (`OpenThreadContext`). */
  openThreadId?: string | null;
}) {
  const { t, i18n } = useTranslation();
  const models = useModels();
  const modelLabels = useMemo(
    () => new Map((models.data?.models ?? []).map((m) => [m.id, m.label] as const)),
    [models.data],
  );
  const [mountedAt] = useState(() => Date.now());
  // Rows that failed to draw: the row after one keeps its own header, or under the quiet line it would read as more of
  // whoever's header is above. ponytail: never cleared, so a row that draws again leaves the next one its header until
  // the conversation is reopened.
  const [unshown, setUnshown] = useState<ReadonlySet<string>>(() => new Set());
  const markUnshown = (key: string | null) => key !== null && setUnshown((s) => (s.has(key) ? s : new Set(s).add(key)));
  // Keys of the first load (idempotent, so a double render in StrictMode agrees).
  const initialKeys = useRef<Set<string> | null>(null);
  if (ready && initialKeys.current === null) initialKeys.current = new Set(items.map((i) => i.key));
  const initial = initialKeys.current;
  // A block slides in once, when it first shows (not the ones already working when the page opened).
  const blockEnters = useRef(new Map<string, boolean>());
  const threadsView = useChannelThreadsView();
  // Threads a mission link card already points to (the agent's reply): their start marker stays out.
  const linked = useMemo(
    () =>
      new Set(
        items.flatMap((i) => {
          const link = i.kind === "message" ? missionLinkOf(i.message.meta) : null;
          return link ? [link.threadId] : [];
        }),
      ),
    [items],
  );
  const rowMessages = useMemo(() => items.flatMap((i) => (i.kind === "message" ? [i.message] : [])), [items]);
  const reported = useMemo(() => workFailuresShown(rowMessages), [rowMessages]);
  // Commands allowed without a card, a minute apart: one line for the run of them.
  const autoApproved = useMemo(() => groupAutoApproved(rowMessages), [rowMessages]);
  // The milestones the code sessions opened from here told it (ADR 0215 §8, §11): each session's newest is its card,
  // the older ones stay lines.
  const sessionCards = useMemo(() => newestCodeSessionNotices(rowMessages), [rowMessages]);
  /** A closed thread is one line; the root of a thread made from a range is its marker (or stub). */
  const threadRow = (key: string, m: MessageType) => {
    // A code session's newest milestone told here: the session's card.
    const sessionNotice = sessionCards.has(m.id) ? codeSessionNoticeOf(m.meta) : null;
    if (sessionNotice) {
      return <CodeSessionLinkCard key={key} message={m} notice={{ ...sessionNotice, messageId: m.id }} />;
    }
    // What reached an agent's conversation (a routine's report nobody answered yet, another agent's
    // answer): quiet lines, never a person's or the agent's own voice.
    if (noticeOf(m.meta)) {
      // An answer the reply that asked already shows (`ConsultGroup`): not drawn twice when that reply is close,
      // one line leading to it when it is farther up.
      const fold = consultGroups.folds.get(m.id);
      if (fold?.fold === "hide") return <Fragment key={key} />;
      if (fold?.fold === "line") return <ConsultAnswerLine key={key} message={m} consultation={fold.consultation} />;
      return <NoticeLine key={key} message={m} />;
    }
    // What the workspace posts itself (a call's recap, the voice time used up): no sender, whoever it is stored as.
    if (isSystemLine(m.meta)) return <SystemLine key={key} message={m} />;
    // A mission's automatic lines (the plan changed, the computer went offline, a task ended): not a voice.
    if (missionPlanChangeOf(m.meta)) return <MissionPlanChangeLine key={key} message={m} />;
    if (taskNoticeOf(m.meta)) return <TaskNoticeLine key={key} message={m} />;
    // An agent took an issue made from this conversation: its line, live here until it ends.
    if (issueTakenOf(m.meta)) return <IssueTakenLine key={key} message={m} />;
    if (autoApproved.hidden.has(m.id)) return <Fragment key={key} />;
    const autoGroup = autoApproved.groups.get(m.id);
    if (autoGroup) return <AutoApprovedLine key={key} messages={autoGroup} />;
    if (!threadsView) return null;
    const info = threadsView.byId.get(m.id);
    if (info?.state === "closed" && !closedByItself(info)) return <ClosedThreadLine key={key} thread={info} />;
    const start = threadStartOf(m.meta);
    if (start && !start.moved && linked.has(m.id)) return <Fragment key={key} />;
    // A thread that has a mission (also ones proposed before the link card existed): the same mission card.
    if (start && info?.mission) {
      return (
        <div key={key} className="mi-linkrow" data-message-id={m.id}>
          <MissionLinkCard link={{ missionId: info.mission.id, threadId: m.id }} />
        </div>
      );
    }
    return start ? <ThreadStartLine key={key} message={m} start={start} thread={info} /> : null;
  };
  // A run can post more than one message (text before a card, the card, the final reply): only its
  // last one is drawn under the block's key, the others under their own (keys stay unique).
  const blockRows = useMemo(() => blockRowByRun(items, new Set(slots.map((s) => s.runId))), [items, slots]);
  // Each run's last message here carries its browser card while a take over holds it (`HeldBrowserCard`).
  // The sticker or GIF an agent adds after its reply (ADR 0091) is never its run's last message: the reply is.
  const lastByRun = useMemo(() => {
    const out = new Map<string, string>();
    for (const i of items)
      if (i.kind === "message" && i.message.agentRunId && !isMediaAfterReply(i.message.meta))
        out.set(i.message.agentRunId, i.key);
    return out;
  }, [items]);
  // Every agent at work has its block; the ones still waiting for their first words stay last.
  const waitingKey = useStreams((s) =>
    slots
      .filter((x) => {
        const r = s.runs[x.runId];
        return r && waitsForWords(r);
      })
      .map((x) => x.runId)
      .join(" "),
  );
  const drawn = useMemo(() => {
    const waiting = new Set(waitingKey.split(" "));
    return waitingLast(slots, (runId) => waiting.has(runId));
  }, [slots, waitingKey]);
  // A block showing its browser card stays where the card showed: what people send while it browses goes under it.
  const cardShown = useStreams((s) =>
    slots
      .flatMap((x) => {
        const r = s.runs[x.runId];
        const at = r ? browserShownAt(r.work) : undefined;
        return at === undefined ? [] : [`${x.runId}\t${at}\t${r?.triggerMessageId ?? ""}`];
      })
      .join("\n"),
  );
  const blocksBefore = useMemo(() => {
    const out = new Map<number, RunSlot[]>();
    const shown = new Map(
      cardShown
        ? cardShown.split("\n").map((line) => {
            const [runId = "", at = "", trigger = ""] = line.split("\t");
            return [runId, { shownAt: Number(at), triggerMessageId: trigger || null }] as const;
          })
        : [],
    );
    const messageOf = (i: (typeof items)[number]) => (i.kind === "message" ? i.message : null);
    for (const slot of drawn) {
      const run = shown.get(slot.runId);
      const at = run ? browserCardAt(items, run, messageOf) : items.length;
      if (at === items.length) continue;
      const row = Math.max(at, from);
      out.set(row, [...(out.get(row) ?? []), slot]);
    }
    return out;
  }, [cardShown, drawn, items, from]);
  // A take over whose run has no live block and no message here: its card at the end (`HeldBrowserRow`).
  const heldPlaces = useHeldPlaces();
  // An automatic verification holds its run's card the same way while the run waits on it.
  const captchaPlaces = useCaptchaPlaces();
  // Live runs whose block draws no browser card for their solving attempt: its held row stays meanwhile.
  const bare = useStreams((s) =>
    captchaPlaces
      .filter((c) => {
        const r = s.runs[c.runId];
        return r && !liveDrawsBrowser(r.work, c);
      })
      .map((c) => c.runId)
      .join(" "),
  );
  const held = useMemo(() => {
    const undrawn = new Set(bare.split(" "));
    const captchas = captchaPlaces.filter((c) => !heldPlaces.some((h) => h.runId === c.runId));
    const view = {
      channelId,
      visible: (threadId: string | null) => runVisible.current({ threadId: threadId ?? null }),
      live: new Set(slots.map((x) => x.runId)),
      landed: new Set(lastByRun.keys()),
    };
    return [
      ...heldRowsIn(heldPlaces, view),
      ...heldRowsIn(captchas, { ...view, live: new Set([...view.live].filter((id) => !undrawn.has(id))) }),
    ];
  }, [heldPlaces, captchaPlaces, channelId, runVisible, slots, lastByRun, bare]);
  const shownMessages = useMemo(() => items.flatMap((i) => (i.kind === "message" ? [i.message] : [])), [items]);
  const myId = useOrg().me.user.id;
  const answers = useMemo(
    () => answerIds(shownMessages.map((m) => ({ id: m.id, mine: m.author.type === "person" && m.author.id === myId }))),
    [shownMessages, myId],
  );
  // One stop, one pill: a stopped task's notice goes into its reply's pill while that reply (or its block) is here.
  const stops = useMemo(() => stopsOf(shownMessages, slots), [shownMessages, slots]);
  // Agents asking one another, row after row with an agent in common: one line ("Theo and Iris ⇄ Atlas"). A day
  // between them, or a row that draws, breaks the run; rows that draw nothing don't.
  const talks = useMemo(
    () =>
      talkFolds(
        items.flatMap((i) =>
          i.kind === "day"
            ? [{ id: i.key }]
            : i.kind !== "message" ||
                consultGroups.relayed.has(i.message.id) ||
                consultGroups.folds.get(i.message.id)?.fold === "hide"
              ? []
              : [i.message],
        ),
      ),
    [items, consultGroups.relayed, consultGroups.folds],
  );
  const rows: ReactElement<{ message?: MessageType }>[] = [];
  const afterUnshown = () => unshown.has(rows.at(-1)?.key ?? "");
  const blockRow = (slot: RunSlot) => {
    if (!blockEnters.current.has(slot.key)) blockEnters.current.set(slot.key, ready && Date.now() - mountedAt > 1500);
    return (
      <RunBlock
        key={slot.key}
        runId={slot.runId}
        grouped={false}
        entering={blockEnters.current.get(slot.key) ?? false}
        modelLabels={modelLabels}
      />
    );
  };
  // A row after a consulted agent's words folded into its asker's quote doesn't group under them.
  let afterRelayed = false;
  for (const [at, item] of items.entries()) {
    if (at < from) continue;
    const blocks = blocksBefore.get(at);
    for (const slot of blocks ?? []) rows.push(blockRow(slot));
    // A consulted agent's words: the quote at the top of its asker's message right below, else its question's pair
    // row in their place (agents' talk never takes a row of its own here).
    if (item.kind === "message" && consultGroups.relayed.has(item.message.id)) {
      const standIn = consultGroups.standIns.get(item.message.id);
      if (standIn) rows.push(<ConsultAnswerLine key={item.key} message={item.message} consultation={standIn} />);
      afterRelayed = true;
      continue;
    }
    // A relay uses the agent's identity but has its own byline. Never join it to the agent's words.
    const relayed = item.kind === "message" && codingUpdateLabel(item.message) !== null;
    const grouped =
      item.kind === "message" &&
      !relayed &&
      item.grouped &&
      divider?.key !== item.key &&
      !afterUnshown() &&
      !afterRelayed &&
      !blocks;
    afterRelayed = relayed;
    const after = items[at + 1];
    // A divider, a live block or a quoted reply in place of a message ends both halves of a join.
    const run = runPosition(
      grouped,
      !relayed &&
        after?.kind === "message" &&
        after.grouped &&
        codingUpdateLabel(after.message) === null &&
        divider?.key !== after.key &&
        !consultGroups.relayed.has(after.message.id) &&
        !unshown.has(item.key) &&
        !blocksBefore.has(at + 1),
    );
    if (divider?.key === item.key) {
      rows.push(
        <div key="unread-divider" className="channel__unread" data-fade={divider.fading || undefined}>
          {t("channel.unreadDivider")}
        </div>,
      );
    }
    if (item.kind === "day") {
      rows.push(
        <DayDivider key={item.key} day={item.iso}>
          {dayLabel(t, i18n.language, item.iso)}
        </DayDivider>,
      );
      continue;
    }
    if (item.kind !== "message") continue;
    const m = item.message;
    if (talks.folded.has(m.id)) continue;
    const talk = talks.groups.get(m.id);
    if (talk) {
      const first = talk[0] as TalkNotice;
      rows.push(
        <ConsultPairRow
          key={item.key}
          askerId={first.askerId}
          askers={talkSides(talk).askers}
          items={talk.map((x) => x.item)}
          handed={first.handed}
          messageId={m.id}
        />,
      );
      continue;
    }
    // Keep the agent's acknowledgement in the conversation. Legacy roots only restate the header.
    if (m.id === codingRoot?.threadId) {
      rows.push(<CodingOrigin key={`request-${item.key}`} root={m} requestId={codingRoot.requestId} />);
      afterRelayed = true;
      if (!codingAcknowledged(m)) continue;
    }
    const special = threadRow(item.key, m);
    if (special) {
      rows.push(special);
      continue;
    }
    const entering = initial !== null && entersWithMotion(item.key, m.createdAt, initial, mountedAt);
    const blockKey = m.agentRunId && blockRows.get(m.agentRunId) === item.key ? runKeys.get(m.agentRunId) : undefined;
    rows.push(
      blockKey && m.agentRunId ? (
        // Seen live: the same block, grouped as it was while it worked.
        <RunBlock
          key={blockKey}
          runId={m.agentRunId}
          message={m}
          grouped={grouped}
          entering={false}
          modelLabels={modelLabels}
          replyContext={item.context}
          answeredChoiceId={item.answeredChoiceId}
          lastOfRun={lastByRun.get(m.agentRunId) === item.key}
          run={run}
          answer={answers.has(m.id)}
        />
      ) : (
        <TimelineMessage
          key={item.key}
          message={m}
          grouped={grouped}
          entering={entering}
          modelLabels={modelLabels}
          replyContext={item.context}
          answeredChoiceId={item.answeredChoiceId}
          reportedFailures={m.author.type === "person" ? reported : undefined}
          lastOfRun={Boolean(m.agentRunId && lastByRun.get(m.agentRunId) === item.key)}
          dmPersonId={dmPersonId}
          seen={m.id === seenId}
          codingAction={codingAction?.messageId === m.id ? codingAction.content : null}
          helping={m.agentRunId && !isMediaAfterReply(m.meta) ? consultGroups.helping.get(m.agentRunId) : undefined}
          run={run}
          answer={answers.has(m.id)}
        />
      ),
    );
  }
  rows.push(<QueueWaitTurns key="queue-waits" channelId={channelId} messages={shownMessages} />);
  const placed = new Set([...blocksBefore.values()].flat());
  for (const slot of drawn) if (!placed.has(slot)) rows.push(blockRow(slot));
  for (const place of held) rows.push(<HeldBrowserRow key={`held-${place.runId}`} place={place} />);
  // A row that fails to draw (data this build doesn't expect) is one quiet line: the rest of the conversation, the
  // sidebar and the composer keep working. Its message changing draws it again: a live block that broke has none,
  // so streaming never retries it, and its final message landing does.
  return (
    <OpenThreadContext.Provider value={openThreadId}>
      <ConsultGroupsProvider value={consultGroups}>
        <StopsProvider value={stops}>
          {rows.map((row) => (
            <ErrorBoundary
              key={row.key}
              resetKey={row.props.message}
              onError={() => markUnshown(row.key)}
              fallback={unshownLine}
            >
              {row}
            </ErrorBoundary>
          ))}
        </StopsProvider>
      </ConsultGroupsProvider>
    </OpenThreadContext.Provider>
  );
});

/**
 * A person holds the agent's browser (Assumir), or an automatic verification runs in it, for a run that has no live
 * block and posted nothing here (it paused without a word, or ended): the card stays at the end of its conversation,
 * as the agent's row, until the browser is handed back or the verification has ended.
 */
function HeldBrowserRow({ place }: { place: HeldPlace }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const dir = useDirectory(org.id);
  const held = useHeldTakeover(place.agentId, place.runId);
  const captcha = useHeldCaptcha(place.agentId, place.runId);
  if (!held && !captcha) return null;
  const name = dir.agentById.get(place.agentId)?.name ?? t("channel.unknownAgent");
  return (
    <Message
      agent
      stacked
      bare
      avatar={<AgentAvatar agentId={place.agentId} name={name} state="idle" />}
      author={name}
      time={t("common.now")}
    >
      <HeldBrowserCard agentId={place.agentId} runId={place.runId} name={name} />
    </Message>
  );
}

/** A run's last message asks whether a take over still holds its browser only this recently (older: events only). */
const HELD_RECENT_MS = 12 * 60 * 60_000;

/** Model names for the rows of "Ajustar trecho" (no usage line is shown there). */
const NO_LABELS = new Map<string, string>();
const NO_SLOTS: RunSlot[] = [];
const NO_ROWS: ReturnType<typeof buildTimeline> = [];

/** The live run as a message, while it has none (the block's header comes from the run): from when it started. */
function liveMessageOf(r: LiveRun): MessageType {
  return {
    id: `live:${r.runId}`,
    channelId: r.channelId,
    threadId: r.threadId,
    author: { type: "agent", id: r.agentId },
    body: "",
    mentionedAgentIds: [],
    agentRunId: r.runId,
    meta: {},
    createdAt: new Date(r.startedAt ?? Date.now()).toISOString(),
  } as MessageType;
}

/**
 * One agent's answer, from "pensando" to its final message: the live run while it works (drawn only for what it has
 * to show meanwhile, its browser card; its words show whole once posted), then the message, in the same component (same
 * element: nothing remounts or flashes). A message whose live row was drawn takes that row's place; one whose row never
 * drew slides in like any new row. Subscribed by run id, so a run's events re-render only this block.
 */
function RunBlock({
  runId,
  message,
  grouped,
  ...rest
}: {
  runId: string;
  message?: MessageType;
  grouped: boolean;
  entering: boolean;
  modelLabels: Map<string, string>;
  replyContext?: ReplyRef;
  answeredChoiceId?: string;
  lastOfRun?: boolean;
  run?: RunPosition;
  answer?: boolean;
}) {
  const run = useStreams((s) => (message ? undefined : s.runs[runId]));
  const last = useRef<LiveRun | undefined>(undefined);
  if (run) last.current = run;
  const live = message ? undefined : (run ?? last.current);
  const liveId = live?.runId;
  const liveAgent = live?.agentId;
  const liveChannel = live?.channelId;
  const liveThread = live?.threadId;
  const liveStart = live?.startedAt;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the placeholder only depends on who and when
  const placeholder = useMemo(
    () => (live ? liveMessageOf(live) : null),
    [liveId, liveAgent, liveChannel, liveThread, liveStart],
  );
  // At work the bar above the composer speaks for it, and the block draws only for something to show (`rowShows`): in
  // a code session also its phone's line, which leads to that phone on the session's Screen (ADR 0215 §18).
  const screenPanel = useContext(ScreenPanelContext);
  const phoneLine = Boolean(live && screenPanel && showsPhoneLine(live));
  // Failed while answering a person's message: the line under that message says it (`failureSaidUnder`), so the row
  // stays only for the work it got to.
  const failureSaid = useLive((s) =>
    live?.status === "failed" && !message ? failureSaidUnder(s.receipts, live) : false,
  );
  const nothingElse = failureSaid && (live?.work ?? []).length === 0;
  const hidden = Boolean(live && !message && !phoneLine && (!rowShows(live) || nothingElse));
  const shown = message ?? placeholder;
  // Its live row on the page: the view measures which blocks are in view again (the bar speaks for those out of it).
  const rowDrawn = useContext(RowDrawnContext);
  const drawnRun = live && !message && !hidden ? live.runId : null;
  useLayoutEffect(() => {
    if (drawnRun) rowDrawn?.();
  }, [drawnRun, rowDrawn]);
  const wasDrawn = useRef(false);
  if (drawnRun) wasDrawn.current = true;
  if (!shown || hidden) return null;
  // At work it never groups under the agent's own message: it starts as the waiting row with its face, and taking the
  // face away when the words arrive would move the row. Its saved message groups as any other.
  const together = message ? grouped : false;
  return (
    <TimelineMessage
      message={shown}
      live={live ?? null}
      failureSaid={failureSaid}
      seenLive={message ? last.current : undefined}
      grouped={together}
      {...rest}
      entering={rest.entering || Boolean(message && !wasDrawn.current)}
    />
  );
}

/**
 * "O Theo só responde a Walter.": only I see it (`agent.unavailable`, never
 * stored), right after my message that mentioned the agent.
 */
function LiveNotices({ channelId }: { channelId: string }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const dir = useDirectory(org.id);
  const notices = useLive((s) => s.notices[channelId]);
  // Its plan's: the line under my message says it, with the way out (`TalkAskLines`).
  const shown = notices?.filter(
    (n) => n.code !== "audience.plan_owner_only" || !planKeepsOut(dir.agentById.get(n.agentId)),
  );
  if (!shown?.length) return null;
  return (
    <>
      {shown.map((n) => (
        <p key={n.key} className="channel__notice ac-iconline" role="status">
          <Icon name="lock" size={16} />
          <span>
            {unavailableNotice(t, n, dir.agentById.get(n.agentId), (id) => dir.memberById.get(id)?.name, dir.roleName)}
          </span>
        </p>
      ))}
    </>
  );
}

/** `memory.updated` cards (live, they aren't in the message list). */
function LiveMemoryCards({ channelId }: { channelId: string }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const dir = useDirectory(org.id);
  const cards = useLive((s) => s.memory[channelId]);
  return (
    <>
      {(cards ?? []).map((c) => {
        const name = dir.agentById.get(c.agentId)?.name ?? t("channel.unknownAgent");
        return (
          <Message
            key={c.key}
            agent
            stacked
            bare
            avatar={<AgentAvatar agentId={c.agentId} name={name} state="idle" />}
            author={name}
            time={t("common.now")}
          >
            <MemoryChangeCard update={c.update} agentId={c.agentId} />
          </Message>
        );
      })}
    </>
  );
}

/**
 * The block's header: the time it started, as any message. What it is doing and for how long is the
 * bar's above the composer (saying it twice was noise).
 */
function RunClock({ run }: { run: LiveRun }) {
  const { i18n } = useTranslation();
  const [at] = useState(() => new Date(run.startedAt ?? Date.now()).toISOString());
  return <time dateTime={at}>{formatTime(i18n.language, at)}</time>;
}

/** The run whose live row offers its stop: the bar's rule, the latest run here the viewer may stop. */
const RowStopContext = createContext<string | undefined>(undefined);
/** Told when a run's live row is drawn, so the view measures which blocks are in view again. */
const RowDrawnContext = createContext<(() => void) | undefined>(undefined);

/**
 * Rows share the request registry and dock, emoji labels, the run they can stop and a callback to report a draw.
 * The seat tells the right hand's cards where it works in this conversation. In code sessions, the agents' work
 * always shows (ADR 0215).
 */
function RowsProvider({
  asks,
  emoji,
  dock,
  stop,
  drawn,
  seat,
  code,
  children,
}: {
  asks: AskRegistry;
  emoji: ReturnType<typeof useEmojiLabels>;
  /** Null: the person keeps requests in their messages (`chatPrefs.dockRequests`). */
  dock: RequestDock | null;
  stop: string | undefined;
  drawn: () => void;
  seat: Omit<Parameters<typeof ConversationSeat>[0], "children">;
  code: boolean;
  children: ReactNode;
}) {
  return (
    <ConversationSeat {...seat}>
      <CodeConversation.Provider value={code}>
        <AskRegistryProvider value={asks}>
          <RequestDockProvider value={dock}>
            <RowDrawnContext.Provider value={drawn}>
              <RowStopContext.Provider value={stop}>
                <ConversationEmojiLabels.Provider value={emoji}>{children}</ConversationEmojiLabels.Provider>
              </RowStopContext.Provider>
            </RowDrawnContext.Provider>
          </RequestDockProvider>
        </AskRegistryProvider>
      </CodeConversation.Provider>
    </ConversationSeat>
  );
}

/**
 * The end of an agent's live row: "· 2 min" (the bar's clock, from a minute on) and its stop. The bar says neither
 * while the row is on screen, so they sit where the eye already is. `canStop` false: the clock alone (the working row,
 * which only says what the agent does; the composer's stop is there).
 */
function RunTail({ run, canStop = true }: { run: LiveRun; canStop?: boolean }) {
  const { t } = useTranslation();
  const atWork = run.status === "thinking" || run.status === "queued" || run.status === "running";
  const now = useSecond(atWork);
  const rowStop = useContext(RowStopContext);
  const stoppable = canStop && rowStop === run.runId;
  const { stop } = useStopRun();
  if (!atWork && !stoppable) return null;
  return (
    <span className="run-tail">
      {atWork && <span className="run-tail__clock ac-num">{runElapsed(t, run, now)}</span>}
      {stoppable && <StopButton run={run} onStop={stop} place="row" />}
    </span>
  );
}

/**
 * The person's picks on a choice card (ADR 0124), sent as their message: the check on the first line, then a line per
 * question, the question quiet and the answer standing out. A reply that doesn't carry them apart is one line.
 */
function ChoiceReply({ body, meta }: { body: string; meta: Record<string, unknown> | undefined }) {
  const rows = choiceReplyRows(body, meta);
  return (
    <div className="choice-reply ac-iconline">
      <Icon name="check" size={14} />
      {rows ? (
        <span className="choice-reply__rows">
          {rows.map((r, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the card's questions in their order, never reordered
            <span key={i} className="choice-reply__row">
              <span className="choice-reply__asked">{r.question}</span> <b>{r.answer}</b>
            </span>
          ))}
        </span>
      ) : (
        <b>{choiceReplyLine(body)}</b>
      )}
    </div>
  );
}

/**
 * Under a stopped answer: "Parado por você · Continuar", or just Continuar under the end of a long work its AI
 * provider failed. Continuar starts a new run of the same agent from where it stopped; it goes away for everyone once
 * someone pressed it.
 */
function StoppedLine({
  runId,
  byUserId,
  byAgentId,
  code,
  limit,
  owner,
  message,
}: {
  runId: string | null | undefined;
  byUserId: string | null | undefined;
  /** The agent that stopped it at that person's word (the right hand). */
  byAgentId?: string | null;
  /** Nobody stopped it: why (`run.agent_archived`…), said in the person's language. */
  code?: string | null;
  /** Its long work failed on its AI provider (`meta.workEnd`, whose text already says so): nobody stopped it. */
  limit?: "failed";
  /** Who may continue: the same people who may stop it. */
  owner: { agentId: string; channelId: string; threadId: string; triggerMessageId?: string | null } | null;
  /** The stopped reply, once it is saved (its meta says when it was continued). */
  message?: MessageType;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const dir = useDirectory(org.id);
  const { canStop } = useStopRun();
  const cont = useContinueRun(message);
  const continued = useWasContinued(runId, message);
  const stop = useStopNotice(runId);
  // The agent works here again, or wrote after the stop: it went on, so the stop is over and offers nothing.
  const movedOn = useStopMovedOn(runId);
  // Its words when no person stopped it: its cause (an archived agent, a closed workspace); long work its provider cut
  // off says it in its text.
  const fallback = limit ? null : !byUserId && !stop ? (runErrorText(t, code) ?? t("run.stopped")) : null;
  const said = Boolean(stop || byUserId || fallback);
  // Only a run a person stopped, or long work its provider cut off, picks up again.
  const can = Boolean(
    runId && (byUserId || stop || limit) && owner && !continued && !movedOn && canStop(owner, message),
  );
  if (!said && (continued || !runId || limit !== "failed")) return null;
  // The report owns the recovery controls, including a key or model change when one is needed.
  if (!said && runId)
    return (
      <p className="ac-msg__activity run-canceled">
        {can && (
          <Button size="sm" icon="play" loading={cont.isPending} onClick={() => cont.mutate(runId)}>
            {t("run.continueRun")}
          </Button>
        )}
        {owner && (
          <FailedRunFix
            code={failedContinuable(message?.meta)?.code}
            params={failedContinuable(message?.meta)?.params}
            agentId={owner.agentId}
            className="ac-receipt__action"
          />
        )}
        <ReportProblem place="run" context={{ runId }} className="ac-receipt__action" />
      </p>
    );
  const go =
    can && runId ? (
      <EventPillAction
        lead={<Icon name="play" size={14} />}
        disabled={cont.isPending}
        onClick={() => cont.mutate(runId)}
      >
        {t("run.continueRun")}
      </EventPillAction>
    ) : undefined;
  const agent = owner ? (dir.anyAgent(owner.agentId)?.name ?? t("channel.unknownAgent")) : t("channel.unknownAgent");
  return (
    <StopPill
      agent={agent}
      who={{ notice: stop?.notice, at: stop?.at, byUserId, byAgentId }}
      fallback={fallback}
      cont={go}
      className="run-canceled"
    />
  );
}

function useAfter(ms: number, on: boolean) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) {
      setLate(false);
      return;
    }
    const timer = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(timer);
  }, [ms, on]);
  return on && late;
}

/**
 * The live blocks (`data-run-id`, or another `data-*` attribute's values) at least partly inside the scroller: measured
 * once when they come (no frame of the line above the composer for a block in plain sight), then by an
 * IntersectionObserver.
 */
function useBlocksInView(scroller: { current: HTMLElement | null }, key: string, attr = "data-run-id") {
  const [inView, setInView] = useState<Set<string>>(() => new Set());
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` changes when blocks come or go
  useLayoutEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const rows = Array.from(root.querySelectorAll<HTMLElement>(`[${attr}]`));
    if (rows.length === 0) {
      setInView((prev) => (prev.size === 0 ? prev : new Set()));
      return;
    }
    const box = root.getBoundingClientRect();
    const now = new Set<string>();
    for (const row of rows) {
      const r = row.getBoundingClientRect();
      if (r.height > 0 && r.bottom > box.top && r.top < box.bottom) now.add(row.getAttribute(attr) ?? "");
    }
    setInView((prev) => (sameSet(prev, now) ? prev : now));
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) =>
        setInView((prev) => {
          const next = new Set(prev);
          for (const e of entries) {
            const id = (e.target as HTMLElement).getAttribute(attr) ?? "";
            if (e.isIntersecting) next.add(id);
            else next.delete(id);
          }
          return sameSet(prev, next) ? prev : next;
        }),
      { root, threshold: 0 },
    );
    for (const row of rows) io.observe(row);
    return () => io.disconnect();
  }, [key]);
  return inView;
}

const sameAsks = (a: PendingAsk[], b: PendingAsk[]) => a.length === b.length && a.every((x, i) => sameAsk(x, b[i]));

/** Earlier in the conversation first. */
const byPlace = (a: HTMLElement, b: HTMLElement) =>
  a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;

/**
 * The requests waiting for the viewer whose cards are out of the scroller's view, in the conversation's order.
 * A card counts as on screen once 40px of it show at the top or 60px at the bottom (the composer's fade).
 * The cards register themselves (`AskRegistry`) and one IntersectionObserver watches them, so nothing scans the
 * rows while an agent writes; the list is published only when it changes.
 */
function useAsksOutOfView(scroller: { current: HTMLElement | null }, registry: AskRegistry, on: boolean) {
  const [out, setOut] = useState<PendingAsk[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list only exists for members; re-attach when it appears
  useEffect(() => {
    const root = scroller.current;
    setOut((prev) => (prev.length === 0 ? prev : []));
    if (!root || typeof IntersectionObserver === "undefined") return;
    // Each card: on screen (true), off (false), or not measured yet (null: not said, so no flash in the bar).
    const seen = new Map<HTMLElement, boolean | null>();
    const publish = () => {
      const next = [...registry.cards]
        .filter(([el]) => seen.get(el) === false)
        .sort(([a], [b]) => byPlace(a, b))
        .map(([, ask]) => ask);
      setOut((prev) => (sameAsks(prev, next) ? prev : next));
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const el = e.target as HTMLElement;
          if (seen.has(el)) seen.set(el, e.isIntersecting);
        }
        publish();
      },
      { root, rootMargin: "-40px 0px -60px 0px", threshold: 0 },
    );
    // A card came, changed or left: watch the new ones, let go of the gone, say what changed.
    const sync = () => {
      for (const el of [...seen.keys()]) {
        if (registry.cards.has(el)) continue;
        io.unobserve(el);
        seen.delete(el);
      }
      for (const el of registry.cards.keys()) {
        // Only cards inside this scroller: anywhere else they would never read as in view.
        if (seen.has(el) || !root.contains(el)) continue;
        seen.set(el, null);
        io.observe(el);
      }
      publish();
    };
    const unsubscribe = registry.subscribe(sync);
    sync();
    return () => {
      unsubscribe();
      io.disconnect();
    };
  }, [registry, on]);
  return out;
}

/** Where the people and agents at work here are read from: the conversation's view, for the tail and the bar alike. */
interface WorkHere {
  channelId: string;
  /** A thread view: who types there (null: who types in the conversation itself). */
  threadId: string | null;
  /** Which runs belong here (a thread view shows only its own). */
  visible?: { current: (r: { threadId: string | null; provisional?: boolean }) => boolean };
  /** Every request waiting for the viewer here, in view or not: a hand-off whose agent asks them says so. */
  pendingAsks: readonly PendingAsk[];
  /** Runs whose questions a block near the end shows (`ConsultGroup`): the line doesn't say them again. */
  consultBlocks: ReadonlySet<string>;
  /** Hand-offs whose line under the reply that handed them is on screen: it says them, with its own Ver. */
  handoffsInView: ReadonlySet<string>;
  /** The conversation's messages: the long works among them whose card is further up (`worksBelow`). */
  messages: readonly MessageType[];
}

/**
 * Who is at work here: the agents, in the order the working row says them (`barEntries`: agents asking another one,
 * then agents at work), and apart from them the people typing or recording, for the line above the composer. A person
 * stays there `TYPING_LINGER_MS` past their last frame. Ticks each second while someone is.
 */
function useWorkHere({ channelId, threadId, visible, pendingAsks, consultBlocks, handoffsInView, messages }: WorkHere) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const dir = useDirectory(org.id);
  const all = useStreams((s) => runsInChannel(s, channelId).filter((r) => visible?.current(r) ?? true), sameRuns);
  const runs = all.filter((r) => r.status !== "failed");
  // Long work whose card what came after pushed up (ADR 0121): the last row speaks for it too.
  const aside = useStreams((s) => s.aside);
  const works = useMemo(
    () => worksBelow(t, messages, threadId, all, (id) => aside?.[id]),
    [t, messages, threadId, all, aside],
  );
  const typing = useLive((s) => s.typing[channelId]);
  // Ticks while someone is on it (a question out counts: seen on the last render).
  const asking = useRef(false);
  const now = useSecond(runs.length > 0 || works.length > 0 || Boolean(typing) || asking.current);
  // An agent asking another one: "Dev está perguntando ao Infra… 0:12" (its run pauses meanwhile).
  const heard = useLive(
    (s) => consultsIn(s.consults, channelId, now).filter((c) => visible?.current(c) ?? true),
    sameList,
  );
  // A reply near the end shows its questions with where each is and its clock: the asker's own work stays here. Work
  // handed off (ADR 0095 addendum) stays for as long as it is out, wherever its divider is. Neither shows here while
  // its work's line under the reply that handed it is on screen: that line says the same with its own Ver. One whose card waits on the reader
  // stays, since its Ver goes to that card.
  const consultList = useConsultations(org.id, channelId).data;
  const agentLines = useAgentLines();
  const consults = [
    ...consultsForLine(
      heard.filter((c) => c.kind !== "note"),
      consultBlocks,
    ),
    ...heard.filter((c) => c.kind === "note"),
  ]
    .map((c) => ({
      ...c,
      ...consultDetails(
        c,
        consultList ?? [],
        (id, run) => askOf(pendingAsks, id, run)?.on ?? null,
        (id) => lineStep(t, agentLines.get(id)),
      ),
    }))
    .filter((c) => c.yours || !c.id || !handoffsInView.has(c.id));
  asking.current = consults.length > 0;
  const ids = typingIn({ [channelId]: typing ?? {} }, channelId, now - TYPING_LINGER_MS, me.user.id, threadId);
  const agentName = (id: string) => dir.agentById.get(id)?.name ?? t("channel.unknownAgent");
  const personName = (id: string) => dir.memberById.get(id)?.name;
  const entries = barEntries([...works, ...runs], [], agentName, personName, consults);
  const people = barEntries([], ids, agentName, personName);
  return { runs, works, entries, people, now };
}

/**
 * The bar right above the composer: what waits on the reader (a request out of view, what waits on them here with no
 * card loaded) and, while nobody works, the soonest return (ADR 0037 addendum). Who works and what they do is the
 * conversation's last row (`WorkingTail`), as a reply on its way, with the code it runs.
 */
function ActivityBar({
  asks,
  waitingTitle,
  onSeeAsk,
  waiting,
  onSeeWaiting,
  member,
  ...here
}: WorkHere & {
  /** Requests waiting for the viewer out of view: the bar says the first one. */
  asks: PendingAsk[];
  waitingTitle: string | null;
  /** "Ver" on a request: scrolls to it and lights it up. */
  onSeeAsk: (id: string) => void;
  /** Requests whose card is outside the loaded messages. */
  waiting: ConversationWait[];
  /** Open the selected card in its own conversation. */
  onSeeWaiting: (item: WaitingItem) => void;
  /** The reader is in this conversation (may answer here). */
  member: boolean;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const dir = useDirectory(org.id);
  const { channelId, threadId } = here;
  // The returns agents set here (a thread's own, else the main timeline's): the bar holds them while nobody works.
  const returns = returnsHere(useFollowUps(org.id, channelId).data, threadId);
  const { entries, people } = useWorkHere(here);
  // A request waiting for you, out of view: the bar says that instead (waiting beats working).
  const ask = asks[0];
  const askName = ask ? (dir.anyAgent(ask.agentId)?.name ?? t("channel.unknownAgent")) : "";
  if (member && !ask && waiting.length) return <WaitingLine items={waiting} onSee={onSeeWaiting} />;
  // People typing or recording: their words and marks, no faces (the agents' working row is the agents' own).
  const typing = !ask && people.length > 0;
  // Nobody at work and nothing waiting on the reader: the soonest return rests in the same box (ADR 0037 addendum).
  const rest = !ask && !typing && entries.length === 0 && returns.length > 0;
  return (
    <div
      className="ac-typing"
      aria-live="polite"
      data-active={Boolean(ask)}
      data-typing={typing || undefined}
      data-rest={rest || undefined}
      data-ask={ask ? true : undefined}
    >
      {ask && (
        <>
          <span className="ac-typing__avatars" aria-hidden="true">
            <span className="ac-typing__tok">
              <AgentAvatar agentId={ask.agentId} size="xs" name={askName} state="waiting" />
            </span>
          </span>
          <WaitMark />
          <span className="ac-typing__text">
            {waitingTitle ? (
              <>
                <b>{askName}</b> · {waitingTitle}
              </>
            ) : (
              <Trans
                i18nKey={`ask.bar.${ask.kind}` as const}
                values={{ name: askName, what: ask.what }}
                components={{ b: <b /> }}
                {...TYPED_VALUES}
              />
            )}
          </span>
          {asks.length + waiting.length > 1 && (
            <span className="ac-typing__more">{t("ask.bar.more", { count: asks.length + waiting.length - 1 })}</span>
          )}
          <span className="ac-typing__sep" aria-hidden="true" />
          <Button variant="bare" className="ac-typing__see" onClick={() => onSeeAsk(ask.id)}>
            {waitingTitle ? t("work.viewQuestion") : t("ask.bar.see")}
          </Button>
        </>
      )}
      {typing && (
        <>
          {someoneTypes(people) && !bothAtIt(people) && <TypingMark />}
          <span className="ac-typing__text">
            <BarPhrase entries={people} />
          </span>
        </>
      )}
      {rest && <ReturnLine returns={returns} channelId={channelId} canAnswer={member} />}
    </div>
  );
}

/**
 * The conversation's last row while an agent works here, as a reply on its way (the phone's working line is the same):
 * the agent at work in its face's column, in its aura, with the app it is in now as a mark on the face's corner
 * (`barApp`), then one line that says only what it does now ("Nina consultando o Email · 12 s"), a light running
 * across its words. No stop (the composer's is there) and no trail of what it did: its reply's block shows that once
 * it posts. The sites it reads stand under the line (`WebSites`). With several at work the line says them all and their faces stand as one group in that column, each a
 * little over the one before it in its own aura. Only
 * agents: people typing are the line above the composer (`ActivityBar`). A question or hand-off out keeps its own
 * phrase, time and "Ver". Long work whose card is further up has its "Ver" too, to that card (`worksBelow`).
 */
function WorkingTail({ onSeeAsk, ...here }: WorkHere & { onSeeAsk: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const look = useContext(MessageLookContext);
  const { runs, works, entries, now } = useWorkHere(here);
  const agents = entries.filter((e) => e.type === "agent");
  const lead = agents[0];
  // The time, the step and the app are one agent's: with several, the line can't say whose.
  const work = agents.length === 1 && lead ? works.find((r) => r.agentId === lead.id) : undefined;
  const solo = work ?? (agents.length === 1 && lead ? runs.find((r) => r.agentId === lead.id) : undefined);
  const step = solo && lead && !lead.consult ? barStep(t, solo, i18n.language, now) : null;
  const app = solo && step !== null ? barApp(solo, now) : null;
  // One agent's question or hand-off still out (ADR 0095 addendum): the consulted agent's state, its time, and "Ver",
  // which opens their talk (or, when its card waits on me, goes to the card). No stop: that is theirs.
  const consult = agents.length === 1 && lead?.consult?.status === "asking" ? lead.consult : undefined;
  const consultAsk = consult?.yours ? askOf(here.pendingAsks, consult.to, consult.toRun) : null;
  const consultTime = barConsultTime(i18n.language, consult, now);
  const actions = useChannelActions();
  const openTalk = actions?.openConsultation;
  const seeConsult = consultAsk
    ? () => onSeeAsk(consultAsk.ask.id)
    : consult?.id && openTalk
      ? () => openTalk(consult.id as string)
      : undefined;
  // Long work: its card up there, with its task, its latest steps and its Stop.
  const seeWork = work && step !== null && actions?.jumpTo ? () => actions.jumpTo?.(work.anchorId) : undefined;
  const see = seeConsult ?? seeWork;
  const consultTip =
    consult?.kind === "note" && lead
      ? t("chat.consult.handedOff", { to: consult.toName, from: lead.name, context: agentGrammar(lead.name).context })
      : undefined;
  // An agent working in its browser: the row says so, and a click opens its browser card in the conversation.
  const browsing = runs.find((r) => usesBrowser(r) && waitsForWords(r));
  const openBrowser = browsing ? () => requestBrowserCard({ agentId: browsing.agentId }) : undefined;
  // Its last code and that code's output, from its first command until its reply: "See code" stays between two
  // commands (and the code stays open, showing the last one), or the row would change under the pointer each time.
  const code = solo && !work && step !== null ? lastCodeCall(solo) : undefined;
  const [codeOpenFor, setCodeOpenFor] = useState<string | null>(null);
  const codeOpen = Boolean(code) && codeOpenFor === solo?.runId;
  if (entries.length === 0) return null;
  // The face's column holds whoever does the work, in its aura while it works: the agent at work, or the one a
  // question or hand-off went to (its own wait holds it still). The line names both and never repeats a face: the
  // others in its group are the others at it.
  const worker = consult ? { id: consult.to, name: consult.toName } : lead;
  const atWork = consult ? !consult.yours && !consult.wait : Boolean(lead);
  const faces = barFaces(entries).filter((e) => e !== lead);
  // Compacta's rows have small faces (18): its faces take that size, on the rows' columns (`chat/looks.css`).
  const size = look?.style === "compact" ? "xs" : undefined;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the globe button inside is the keyboard way; the row is a bigger target
    // biome-ignore lint/a11y/useKeyWithClickEvents: same
    <div
      className="working-tail"
      data-browser={openBrowser ? true : undefined}
      data-several={faces.length > 0 ? true : undefined}
      onClick={
        openBrowser
          ? (e) => {
              // Its own buttons keep their job.
              if ((e.target as HTMLElement).closest("button, [role=dialog]")) return;
              openBrowser();
            }
          : undefined
      }
    >
      <div className="working-tail__face" aria-hidden="true">
        {worker && (
          <span className="working-tail__who">
            <AvatarStack framed>
              <AgentAvatar
                key={worker.id}
                agentId={worker.id}
                name={worker.name}
                size={size}
                state={atWork ? (consult ? "thinking" : "writing") : consult?.yours ? "waiting" : "idle"}
              />
              {faces.map((e) => (
                <AgentAvatar key={e.id} agentId={e.id} name={e.name} size={size} state="writing" />
              ))}
            </AvatarStack>
            {app && <WorkingApp key={app.service ?? app.app} app={app} />}
          </span>
        )}
      </div>
      <div className="working-tail__body">
        <div
          className="ac-typing working-tail__line"
          aria-live="polite"
          data-active="true"
          data-consult={consult ? (consult.yours ? "you" : consult.wait ? "wait" : "work") : undefined}
        >
          {/* What it says, wrapping whole pieces when short of room; its globe and "Ver" end the line, never wrapped
              away alone. */}
          <span className="working-tail__words">
            {/* The phrase turns: the old one leaves upward, the new one comes from below. Names in ink. */}
            <span className="ac-typing__text" title={consultTip}>
              {step !== null && lead ? <BarStep name={lead.name} step={step} /> : <BarPhrase entries={entries} />}
            </span>
            {/* Its time right after its words. */}
            {solo && step !== null && <RunTail run={solo} canStop={false} />}
            {solo && code && (
              <>
                <span className="ac-typing__sep" aria-hidden="true" />
                <button
                  type="button"
                  className="ac-typing__see"
                  aria-expanded={codeOpen}
                  onClick={() => setCodeOpenFor(codeOpen ? null : solo.runId)}
                >
                  {t(codeOpen ? "code.hide" : "code.see")}
                </button>
              </>
            )}
            <ConsultClock entries={entries} now={now} />
            {consultTime && <span className="ac-typing__elapsed ac-num">{consultTime}</span>}
          </span>
          {openBrowser && (
            <Button
              size="sm"
              variant="ghost"
              icon="globe"
              iconOnly
              className="ac-typing__browser"
              aria-label={t("browser.watch.title")}
              title={t("browser.watch.open")}
              onClick={openBrowser}
            />
          )}
          {see && (
            <>
              <span className="ac-typing__sep" aria-hidden="true" />
              <Button variant="bare" className="ac-typing__see" onClick={see}>
                {t("run.strip.see")}
              </Button>
            </>
          )}
        </div>
        {solo && step !== null && <WebSites run={solo} />}
        {code && codeOpen && (
          <div className="working-tail__code">
            <CodePanel code={code.code} output={code.output} live={code.running} header={code.code.language} />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The app an agent is in now (`barApp`), as a mark on its face's corner: the app's logo on a small tile, popping in
 * when the app changes and staying through a burst of calls. Its name is in the line beside it.
 */
function WorkingApp({ app }: { app: ToolLine }) {
  const logoOf = useCallLogo();
  return (
    <span className="working-tail__app" title={app.app}>
      {logoOf(app)}
    </span>
  );
}

/**
 * One row; agent replies get feedback actions, people's messages get receipts. With `live`, the agent's
 * answer while it works (its steps, its words arriving, how to stop it): the same component, so the
 * final message takes over in place (`RunBlock`).
 */
export const TimelineMessage = memo(function TimelineMessage({
  message: m,
  grouped,
  entering,
  modelLabels,
  replyContext,
  answeredChoiceId,
  reportedFailures,
  live = null,
  failureSaid = false,
  seenLive,
  lastOfRun = false,
  dmPersonId,
  seen = false,
  codingAction,
  helping,
  readOnly = false,
  run = "solo",
  answer = false,
}: {
  message: MessageType;
  grouped: boolean;
  entering: boolean;
  modelLabels: Map<string, string>;
  /** Shown away from the message it answers: that message, quoted above (`buildTimeline`). */
  replyContext?: ReplyRef;
  answeredChoiceId?: string;
  reportedFailures?: ReadonlySet<string> | undefined;
  /** The run still at work (the row is its live block; `message` is a placeholder). */
  live?: LiveRun | null;
  /** Its run failed and the line under the message it answers says so (`failureSaidUnder`): the row doesn't. */
  failureSaid?: boolean;
  /** This answer was watched live here: its last live state (the steps fold into "3 passos"). */
  seenLive?: LiveRun;
  /** The last message of its run here: it carries the run's browser card while a take over holds it. */
  lastOfRun?: boolean;
  /** A DM with this person: my turn's time line keeps the slot of their face (`SeenMark`). */
  dmPersonId?: string;
  /** My latest message, which they read: their face in that slot. */
  seen?: boolean;
  codingAction?: ReactNode;
  /** Posted by a run answering another agent's question from here: "ajudando o Theo · Ver conversa". */
  helping?: RunConsultation;
  /** Shown where the person can't act on it (a question opened in the panel): no feedback, reactions or menu. */
  readOnly?: boolean;
  /** Its place in its author’s run (`runPosition`), for the corners on the speaker’s side. */
  run?: RunPosition;
  /** The newest message, or one after my latest (`answerIds`): it shows whole however long. */
  answer?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const dismissRun = useDismissRun();
  const liveFailed = live?.status === "failed";
  const failedWhy = liveFailed ? runErrorText(t, live?.errorCode, live?.errorParams) : null;
  // Refused by the workspace's standing: its own words, not the server's English.
  const refusal = liveFailed ? restrictionLine(t, live?.errorCode, live?.errorParams) : null;
  const liveWaiting = live?.status === "waiting_approval";
  // At work: its words show whole once posted. Meanwhile its face and what it has to show (its browser card, a quiet
  // run's notice), no name or time; the bar above the composer says what it does, for how long, and stops it.
  const waiting = Boolean(live && waitsForWords(live));
  // A sent message that waits for the connection: not "Não enviada", it goes out on its own.
  const queued = useWaiting(m.local === "failed" ? m.clientId : undefined);
  const local = m.local === "failed" && queued ? "pending" : m.local;
  const slowSend = useAfter(500, local === "pending");
  const dir = useDirectory(org.id);
  const actions = useChannelActions();
  const pushAsk = useContext(PushAskContext);
  // Its own thread only: a reply landing in another thread doesn't draw this row again.
  const threadLine = useChannelThread((view) => view?.lines.get(m.id));
  const inChannel = useChannelThread((view) => view !== null);
  const ownThread = useChannelThread((view) => view?.byId.get(m.id));
  const [active, setActive] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const agent = m.author.type === "agent" ? dir.agentById.get(m.author.id ?? "") : undefined;
  const person = m.author.type === "person" ? dir.memberById.get(m.author.id ?? "") : undefined;
  // An agent's message that mentions agents has one too: whom it handed work to, and who it only mentioned (ADR 0089).
  const receipted = (m.author.type === "person" || m.mentionedAgentIds.length > 0) && !m.local && !m.deleted;
  // Mine in a DM between people: the slot of their face, from the moment it is sent, so it never rewraps a line.
  const own = m.author.type === "person" && m.author.id === me.user.id;
  const seenSlot = dmPersonId !== undefined && own;
  const name = dir.authorName(m.author, m.meta);
  // An integration app's message (ADR 0251): its mark and an "App" tag, never a person's or an agent's card.
  const app = m.author.type === "app" ? appAuthor(m.meta) : null;
  // What a routine found, told by its agent (`meta.routine`): a tag that opens the routine, and the report
  // it answers on demand (that report's own line folds into this message).
  const routine = routineReplyOf(m);
  const [reportOpen, setReportOpen] = useState(false);
  // The other message it shows a piece of: its routine's report.
  const shownIds = useMemo(() => (routine?.noticeId ? [routine.noticeId] : []), [routine?.noticeId]);
  const shown = useCachedMessages(org.id, m.channelId, m.threadId, shownIds);
  const report = routine?.noticeId ? routineReportText(shown, routine.noticeId) : null;
  // A short reply it gave while its task kept working (the talker): its message, "enquanto trabalha".
  const talker = m.author.type === "agent" && isTalkerReply(m.meta);
  // A stopped run's message (`meta.canceled`): the text so far, and "Interrompido por Walter" as a note.
  // A text the server wrote (`meta.bodyCode`, a deploy's notice) is shown in the person's language.
  const stopped = useMemo(
    () => splitCanceled(serverBody(t, m.body, m.meta, i18n.language), m.meta),
    [t, m.body, m.meta, i18n.language],
  );
  // A voice message's own text is what was typed beside its recording: its words are in the player.
  const said = m.deleted ? t("channel.deleted") : reminderBody(ownText(stopped.body, m.meta), m.meta);
  // A long work's anchor once it's over: no promise left, and dimmed (its line says how it ended).
  const body = m.longWork ? workAnchorBody(said, m.longWork) : said;
  const workOver = Boolean(m.longWork && workIsOver(m.longWork));
  // The person's pick on a choice card (ADR 0124): one compact line.
  const choiceReply = Boolean(m.meta?.choiceReply);
  // My own message with a code block or a table: the bubble takes the row's whole width.
  const wide = useMemo(() => own && hasWideBlock(body), [own, body]);
  // A long message from one agent to another (ADR 0034): its first paragraph and "Ver mais", which opens the rest in
  // place. In a thread view (no panel), where it is already read, it stays whole.
  const foldsTalk = !live && !m.local && !readOnly && Boolean(actions?.openThread);
  const talk = useMemo(
    () =>
      foldsTalk && talksToAgent(m, (handle) => dir.agentByHandle.get(handle)?.id)
        ? foldTalk(body, TALK_LINE_CHARS.web)
        : null,
    [foldsTalk, m, body, dir.agentByHandle],
  );
  // A long work's end after its AI provider failed, or an answer cut off midway: Continuar under it as well.
  const providerCut = m.author.type === "agent" && Boolean(failedContinuable(m.meta));

  // From the conversation: a row that read the channels list would draw again at every unread count that moves.
  const channelName = actions?.channelName;
  // A plain reminder: the agent's own message, "Reminder" and whom it is for on its name's line (`ReminderVia`).
  const reminder = isReminderMessage(m.meta);
  const via = m.author.type === "person" ? appVia(m.meta) : null;
  const viaSurface = m.author.type === "person" ? surfaceVia(m.meta) : null;
  const askerId = m.author.type === "agent" ? askedBy(m.meta) : null;
  const asker = askerId ? dir.memberById.get(askerId)?.name : undefined;
  const myHandle = dir.memberById.get(me.user.id)?.handle?.toLowerCase();
  const mentionsMe =
    !(m.author.type === "person" && m.author.id === me.user.id) && mentionsReader({ body, meta: m.meta }, myHandle);
  const renderMention = (handle: string, key: string) => {
    // The mention of everyone: the reader's own word, marked as a mention of them.
    if (isEveryoneMention(m.meta, handle))
      return (
        <Mention key={key} className="ac-mention--me">
          @{everyoneWord(i18n.language)}
        </Mention>
      );
    const a = dir.agentByHandle.get(handle.toLowerCase());
    const p = a ? undefined : dir.memberByHandle.get(handle.toLowerCase());
    if (!a && !p) return `@${handle}`;
    const isMe = !!p && p.userId === me.user.id;
    const actor = a ? { type: "agent" as const, id: a.id } : { type: "person" as const, id: p?.userId ?? "" };
    const shown = a?.name ?? p?.name ?? handle;
    return (
      <ProfileTrigger
        key={key}
        actor={actor}
        label={t("profile.of", { name: shown })}
        className="profile-trigger--mention"
      >
        <Mention tone={dir.mentionTone(handle)} className={isMe ? "ac-mention--me" : undefined}>
          @{shown}
        </Mention>
      </ProfileTrigger>
    );
  };
  // A session of someone's coding app, by the name it had when the message was written.
  const sessionsHere = codingMentionsOf(m.meta);
  const renderRef = (name: string, text: string, key: string) => {
    const session = codingMentionIn(sessionsHere, name, channelRefsOf(m.meta));
    return (
      session && (
        <Fragment key={key}>
          <CodingRef mention={session.mention} readOnly={readOnly} />
          {text.slice(1 + session.name.length)}
        </Fragment>
      )
    );
  };
  const meta = m.meta ?? {};
  const standIn = modelStandInText(t, meta);
  const spilled = m.author.type === "agent" ? spilledText(t, meta, org) : null;
  const wentOn = m.author.type === "agent" ? wentOnOf(meta) : null;
  const approvalId = typeof meta.approvalId === "string" ? meta.approvalId : null;
  const proposalId = typeof meta.proposalId === "string" ? meta.proposalId : null;
  const memoryUpdates = Array.isArray(meta.memoryUpdates)
    ? (meta.memoryUpdates as MemoryUpdate[]).filter(isMemoryUpdate)
    : [];
  const question = isQuestion(meta.question) ? meta.question : null;
  const secretRequest = isSecretRequest(meta.secretRequest) ? meta.secretRequest : null;
  // The agent needs a person in its browser (ADR 0040): the request card.
  const browserHandoff = m.author.type === "agent" ? browserHandoffOf(meta) : null;
  // Where it browsed (`meta.browser`) and what it did on its desktop (`meta.desktop`): each card stays
  // after the run, and its steps leave the work list.
  // Step summaries, no picture: activity, so the person's setting hides them like the tool block.
  // A code session's screen line (ADR 0215) is its way to the panel's screen: shown whatever that setting says.
  const screenPanel = useContext(ScreenPanelContext);
  const shows = useShowsWork(org);
  const trailsShown = m.author.type === "agent" && (shows || screenPanel !== null);
  const browserTrail = useMemo(() => (trailsShown ? browserTrailOf(m.meta) : []), [trailsShown, m.meta]);
  const desktopTrail = useMemo(() => (trailsShown ? desktopTrailOf(m.meta) : []), [trailsShown, m.meta]);
  const onCards = useMemo(
    (): ScreenKind[] => [
      ...(browserTrail.length > 0 ? (["browser"] as const) : []),
      ...(desktopTrail.length > 0 ? (["desktop"] as const) : []),
    ],
    [browserTrail, desktopTrail],
  );
  // Files an agent made, or a person attached.
  const refs = artifactRefs(meta);
  const artifacts = answeredChoiceId ? refs.filter((r) => r.id !== answeredChoiceId) : refs;
  // In a code session a phone's recording or screenshot is a line that opens its tab (ADR 0215 §18), not a card.
  const captures = screenPanel ? artifacts.filter(isPhoneCapture) : [];
  const fileCards = captures.length > 0 ? artifacts.filter((r) => !isPhoneCapture(r)) : artifacts;
  // One picture, video, PDF or page: its comments are the message's talk, the only line under it.
  const one = fileCards.length === 1 && !fileCards[0]?.deleted ? fileCards[0] : undefined;
  const oneFile = useArtifact(org.id, one?.id ?? null).data;
  const talkFile = talkFileOf(fileCards, () => oneFile);
  // A GIF or a sticker (ADR 0091); with no words, the message is the picture alone.
  const media = useMemo(() => messageMediaOf(m.meta), [m.meta]);
  // A voice message is its recording: the player, under the text typed beside it if any (ADR 0100).
  const voice = useMemo(() => voiceOf(m.meta), [m.meta]);
  const callRecap = useMemo(() => callRecapOf(m.meta), [m.meta]);
  const callRecording = useMemo(() => callRecordingOf(m.meta), [m.meta]);
  // The one an agent adds after its own reply: a message of its own, not a reply (no feedback, no run's cards).
  const mediaAfter = isMediaAfterReply(m.meta);
  // The run this message answers for (its steps, its browser, the questions it asked): none for that one.
  const replyRun = mediaAfter || m.deleted ? null : m.agentRunId;
  // "Responder": the message this one quotes.
  const quoted = useMemo(() => replyOf(m.meta) ?? replyContext ?? null, [m.meta, replyContext]);
  const outside = useMemo(() => outsideQuotesOf(m.meta), [m.meta]);
  // A message passed on from elsewhere (ADR 0337): its words in a block of its own under the sender's, and with none
  // (a picture alone) only whose it was, where a quote goes. Deleted since, the block says so (ADR 0336).
  const passedOn = useMemo(() => forwardedOf(m.meta), [m.meta]);
  const passedCard = passedOn?.deleted || passedOn?.body.trim() ? passedOn : null;
  // About part of a live file (ADR 0199): its line in the same place, opening that part in the file.
  const liveRef = useMemo(() => messageLiveRef(m), [m]);
  // A mission's cards (ADR 0029): the plan, a decision, a review; a report says where it ran.
  const missionPlan = m.author.type === "agent" ? missionPlanOf(meta) : null;
  const missionDecision = m.author.type === "agent" && meta.missionDecision ? m : null;
  const missionReview = m.author.type === "agent" && meta.missionReview ? m : null;
  // The mission's end: what was delivered, what to check, Concluir missão / Pedir ajustes.
  const missionDelivery = m.author.type === "agent" && meta.missionDelivery ? m : null;
  // The executor asks to run a command off its allow list: the command card (Aprovar / Recusar / Aprovar sempre).
  const missionCommand = m.author.type === "agent" ? missionCommandOf(meta) : null;
  const missionReport = m.author.type === "agent" ? missionReportOf(meta) : null;
  const missionSuggestion = m.author.type === "person" ? missionSuggestionOf(meta) : null;
  // A mission proposed from here whose thread lives elsewhere: its link card under the reply.
  const missionLink = m.author.type === "agent" ? missionLinkOf(meta) : null;
  // New tasks run in a connected app. Old session suggestions still show their history.
  const forwarded = codingUpdateLabel(m);
  const coding = m.author.type === "agent" && !m.local ? codingTaskId(meta) : null;
  const acknowledgement = codingAcknowledged(m);
  const codingCard = coding && !acknowledgement;
  const codingEntry = coding && (
    <CodingTaskCard key={coding} id={coding} message={m} fallback={body} readOnly={readOnly} />
  );
  // Never between an agent's "I'll look into it" and the session it opened.
  const pushOffer = pushAsk?.messageId === m.id && !readOnly && <PushAskInline agent={agent} onClose={pushAsk.close} />;
  const codeSuggestion = m.author.type === "agent" && !m.local ? codeSuggestionOf(meta) : null;
  // Preparing the mission's copy of the project failed (ADR 0044): the card with "Tentar de novo".
  const missionSetup = missionSetupOf(meta);
  const missionCard = Boolean(
    missionPlan || missionDecision || missionReview || missionDelivery || missionCommand || missionSetup,
  );
  // The root of a mission in the channel: its work lives in its thread.
  const missionStart = !m.threadId && Boolean(meta.missionStart) && actions?.openThread !== undefined;
  // It asked other agents before answering: one row right before the reply, its run's questions (on the run's last
  // message here; a run at work shows them on none until its reply comes, the working line says them) and the ones
  // its `meta.consulted` names.
  const consulted = useMemo(() => (m.author.type === "agent" ? consultationsOf(m.meta) : []), [m.author.type, m.meta]);
  // One that ended badly has no reply to come: its block shows them.
  const showsAsked = live ? live.status === "failed" : lastOfRun;
  const consults = useReplyConsults(
    m.author.type !== "agent" || m.local || !showsAsked ? null : live ? m.agentRunId : replyRun,
    consulted,
    !live,
  );
  // Work it handed over that reports here: its line under this reply says what the pair row would.
  const handedWorks = useHandedWorks(m.id);
  const earlierTalks = useEarlierTalks(handedWorks[0]?.id);
  const pair =
    m.author.type === "agent" && m.author.id && consults.length > 0 ? (
      <ConsultPairRow askerId={m.author.id} items={consults} />
    ) : null;
  // What it called to say, when nobody answered: how that call ended, on a line of its own over the message.
  const missedCall = agentMissedOf(m);
  // A line of its own over the message: its name and time show again under it.
  const over = pair !== null || missedCall !== null;
  // My words that asked for that call, over its own.
  const askedWords = missedCall?.to?.id === me.user.id ? missedCall.words : undefined;
  // Another agent's message in an agent's DM (it helps that agent): its name on its first line, the DM names only one.
  const look = useContext(MessageLookContext);
  const helpingLook = useMemo(
    () => ((helping || forwarded !== null) && look && !look.names ? { ...look, names: true } : null),
    [helping, forwarded, look],
  );
  // Nobody called it: it joined the conversation on its own (`meta.joined`).
  const joined = m.author.type === "agent" && meta.joined === true;
  const joinedTip = joined ? t("chat.joined.tip", agentGrammar(name)) : null;
  // The root of an issue's work thread (the person asked the agent to implement it): the issue card, no text.
  const issueWork = issueWorkOf(meta);
  // Mount the actions and their channel, account and machine queries only on replies that carry them.
  const savedAgent = m.author.type === "agent" && !m.local;
  const changes = savedAgent && !live && m.actions?.length ? shownReceipts(m, me.user.id) : [];
  // The face follows the last bubble, above files and reactions. A request comes after the changes. A task's line is no
  // bubble: the face stays on the words above it.
  const laterBubble = Boolean(!live && (approvalId || question || secretRequest || codingCard));
  const reach = savedAgent ? reachOf(meta) : [];
  const offer = savedAgent ? feedbackOfferFor(meta, me.user.id) : null;
  const contact = savedAgent && contactOfferFor(meta, me.user.id);
  const toolOff = m.author.type === "agent" ? messageToolOff(meta) : null;
  // "O Claude Code não está disponível agora": its computer is offline; one card that waits, then says it's back.
  const brainNotice = m.author.type === "agent" ? brainUnavailableOf(meta) : null;
  const waitNotice = brainNotice && isOfflineNotice(brainNotice) ? brainNotice : null;
  // An agent's run parked until a device it named is back: one card that waits, then says it's back.
  const deviceWait = m.author.type === "agent" ? deviceWaitOf(meta) : null;
  // "Ada não vai responder porque não tem uma IA conectada": one card with Connect, in place of its text.
  const noAi = m.author.type === "agent" && noAiCardOf(meta) !== null;
  // An agent's card whose button opens the app's own dialog, filled in ("Conectar uma IA para Ada").
  const actionCard = m.author.type === "agent" && actionCardOf(meta) !== null;
  // "I'll answer when the plan resets": "Don't run it" while that run still waits.
  const usageWait = m.author.type === "agent" ? usageWaitOf(meta) : null;
  // A picture or PDF it opened reached its AI as text only: "Trocar modelo" under the reply that says so.
  const filesFix = m.author.type === "agent" ? filesTextOnlyOf(meta) : null;
  const card =
    approvalId ||
    waitNotice ||
    deviceWait ||
    noAi ||
    actionCard ||
    proposalId ||
    memoryUpdates.length > 0 ||
    question ||
    secretRequest ||
    codingCard ||
    missionCard ||
    issueWork;
  const feedback =
    forwarded === null &&
    !readOnly &&
    m.author.type === "agent" &&
    !card &&
    !m.local &&
    !m.deleted &&
    !live &&
    !mediaAfter;
  const reactions = useMessageReactions(m.id, m.reactions, { feedback, load: feedback && active });
  const menu = useMessageMenu(m, channelName ?? "", {
    reactions,
    replyInThread: !readOnly && inChannel && !talkFile && replyToWorkHere(m),
    feedback,
    readOnly,
    agentName: agent?.name ?? t("channel.unknownAgent"),
  });
  // A row with a bar has the same actions in a menu a long press opens on touch (an agent's sticker gets a person's).
  const personBar = (m.author.type === "person" || mediaAfter) && !m.local && !m.deleted;
  const clockWords = formatTime(i18n.language, m.createdAt);
  const barred = !readOnly && (feedback || personBar);
  // Watched live here: the steps it took stay in the block, folded ("3 passos"), instead of the summary.
  const keptAll = seenLive?.work?.length ? seenLive.work : null;
  const keptSteps =
    keptAll && onCards.length > 0
      ? keptAll.filter((w) => !(w.kind === "call" && onCards.some((s) => isScreenTool(w.tool, s))))
      : keptAll;
  // A bubble needs words. A reply in progress shows them all at once when it lands.
  const bodyShown = live
    ? false
    : !missionCard &&
      // A request says its action itself ("Pedido de aprovação: …" would repeat it).
      !approvalId &&
      // A call's recap card is titled with the call: "Call recap: Standup" above it would say it twice.
      !callRecap &&
      !callRecording &&
      // A secret request's card names the key itself: its fallback text ("Theo asked for a key") is for pushes.
      !secretRequest &&
      !codingCard &&
      !issueWork &&
      !waitNotice &&
      !noAi &&
      !actionCard &&
      // A question's card already says it: its own text isn't repeated above.
      !(question && body.trim() === question.text.trim()) &&
      !(voice && !body.trim()) &&
      !choiceReply &&
      Boolean(body.trim() || (!card && !stopped.canceled && artifacts.length === 0 && !media && !passedOn));
  // A routine's or a reminder's message says so on its name's line, in every look (ADR 0273, addendum of 2026-12-14,
  // second round): its words stay the message's alone.
  const reminding = reminder ? reminderOf(m.meta) : null;
  const headLook = (helpingLook ?? look)?.style;
  // A voice in a bubble (every one in Bolhas, mine in Confortável, where my row is a bubble): its player and its words
  // are the bubble's own, under the words typed beside it, never a card inside it (ADR 0100, addendum of 2026-12-14).
  const ownBubble = own && headLook !== "compact" && headLook !== "left";
  const voiceInBubble = voice !== null && voicePlays(m) && (headLook === "bubbles" || ownBubble);
  // Whom a reminder is for: me, or someone the workspace names (else the handle its words opened with). Its words lose
  // the mentions they open with: its name's line says it.
  const remindsMe = reminding?.forUserId ? reminding.forUserId === me.user.id : mentionsMe;
  const reminds = reminding?.forUserId ? dir.memberById.get(reminding.forUserId)?.name : undefined;
  const shownBody = reminding ? reminderWords(body) : body;
  // People see name, time and text; the date, model and tokens wait behind the time. An agent's sticker after its
  // reply carries the reply's run: its model and tokens are the reply's, never said twice.
  const usage = m.author.type === "agent" && !mediaAfter ? messageUsage(m) : null;
  const details = [
    formatFullDate(i18n.language, m.createdAt),
    usage ? usageLine(t, i18n.language, usage, { modelLabel: modelLabels.get(usage.model) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const authorNode =
    m.author.type === "app" ? (
      <AppAuthorTags name={name} sender={app?.sender ?? null} />
    ) : m.author.id ? (
      <>
        <ProfileTrigger
          actor={{ type: m.author.type, id: m.author.id }}
          label={t("profile.of", { name })}
          className="profile-trigger--name ac-msg__name"
        >
          {name}
        </ProfileTrigger>
        {/* The author's written status: its emoji, its words on hover (ADR 0084). */}
        {m.author.type === "person" && <AuthorStatus userId={m.author.id} />}
      </>
    ) : (
      name
    );
  const authorTags =
    m.author.type !== "app" && m.author.id && (reminding || routine || asker || talker || helping) ? (
      <>
        {reminding && (
          <ReminderVia
            routineId={reminding.routineId}
            forName={remindsMe ? null : reminds || leadingMention(body) || t("channel.unknownPerson")}
          />
        )}
        {routine && (
          <RoutineVia routine={routine} report={report} open={reportOpen} onToggle={() => setReportOpen((o) => !o)} />
        )}
        {asker && <AskedByTag person={asker} agent={name} mine={askerId === me.user.id} />}
        {talker && (
          <span
            className="msg-reminder msg-talker"
            title={t(talkerWaited(m.meta) ? "chat.notice.talkerWaitingTip" : "chat.notice.talkerTip")}
          >
            {t(talkerWaited(m.meta) ? "chat.notice.talkerWaiting" : "chat.notice.talker")}
          </span>
        )}
        {helping && <ConsultHelpingTag consultation={helping} />}
      </>
    ) : null;
  // A message that is only a request (an approval, a question, a secret) says one time at most, never two (ADR 0273,
  // addendum of 2026-12-03): its name line keeps the asked time until the card ends with its own (request-card.css).
  // In bubbles it is a bubble of its own, named over it as any. A grouped row and Compact keep their own times.
  const rowLook = helpingLook ?? look;
  const captioned =
    headLook === "bubbles" &&
    bodyShown &&
    !passedOn &&
    !quoted &&
    !media &&
    !voice &&
    !choiceReply &&
    hasMediaCaption(fileCards);
  const caption = captioned ? (own ? "end" : "start") : undefined;
  const attachments = fileCards.length > 0 && <MessageFileCards refs={fileCards} caption={caption} />;
  // Sent with no words, a picture or a file holds the time a bubble would.
  const timeUnder =
    !live &&
    !bodyShown &&
    !passedCard &&
    !voice &&
    !laterBubble &&
    changes.length === 0 &&
    Boolean(media || attachments);
  // A run of rows shares its app (`sameByline`): its "via" line stands once, where the run's time is seen. Under the
  // last bubble, or my last row in Confortável, else on the first row's head.
  const footsRun = rowLook?.style === "bubbles" || (own && (rowLook?.style ?? "comfortable") === "comfortable");
  const viaHere = footsRun ? run !== "start" && run !== "mid" : !(grouped && !waiting && !over);
  const askOnly =
    !live &&
    !own &&
    !(grouped && !waiting && !over) &&
    rowLook?.style !== "compact" &&
    !bodyShown &&
    !media &&
    !voice &&
    [approvalId, question, secretRequest].filter(Boolean).length === 1;
  // What it did to get there (with the workspace's "show the agents' work"): before its words, as the work that led to
  // them, the same place live, kept and saved, never between its words and what it asks after them, where it would
  // break the reading. Compact keeps its words on the name's line: there it comes after them and their cards.
  const workFirst = rowLook?.style !== "compact";
  const keptWork =
    keptSteps?.length && seenLive ? (
      <LiveTools work={keptSteps} agentName={name} color={colorOf(agent)} done stopped={stopped.canceled} />
    ) : null;
  // A question to another agent (in their DM) carries the asking run: its work shows on that run's reply. A work's
  // updates are steps of one work: the trace stays on its report.
  const savedWork =
    m.author.type === "agent" &&
    replyRun &&
    !card &&
    !m.local &&
    !keptAll &&
    !m.meta?.consultation &&
    !m.meta?.workUpdate ? (
      <SavedTools
        runId={replyRun}
        messageId={m.id}
        meta={m.meta}
        agentName={agent?.name ?? name}
        color={colorOf(agent)}
        skipScreens={onCards}
      />
    ) : null;
  // Only where it quotes: a new function at each render would draw every other message's words again.
  const renderQuote = m.meta?.quotes
    ? (words: string) => {
        const passage = passageOf(m.meta, words);
        return passage && <PassageCard passage={passage} own={ownBubble} />;
      }
    : undefined;
  const bare = waiting || (!bodyShown && !passedCard && !voiceInBubble);
  const row = (
    <>
      {pair}
      {missedCall && <AgentMissedCall message={m} line={missedCall} />}
      <Message
        agent={m.author.type === "agent"}
        data-message-id={live ? undefined : m.id}
        data-run-id={live?.runId}
        data-live={live?.status}
        // What someone else wrote (an agent's answer, a teammate's message): lands at its start when long, read
        // from the top (an answer shares its live block's id, so only once). Never your own message.
        data-read-id={
          m.local
            ? undefined
            : m.author.type === "agent"
              ? (replyRun ?? m.id)
              : m.author.type === "person" && m.author.id !== me.user.id
                ? m.id
                : undefined
        }
        grouped={grouped && !waiting && !over}
        own={own}
        run={run}
        bare={bare}
        timeUnder={timeUnder}
        bubbleTail={changes.length > 0 || laterBubble}
        quote={
          quoted || liveRef || askedWords || outside.length > 0 ? (
            <>
              {askedWords && (
                <span className="msg-quote msg-quote--asked">{t("call.missed.asked", { words: askedWords })}</span>
              )}
              {quoted && <ReplyCard reply={quoted} own={ownBubble && !bare} />}
              {outside.map((post, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the posts are fixed with the message, in order
                <ReplyCard key={i} reply={post} own={ownBubble && !bare} />
              ))}
              {liveRef && <LiveRefLine liveRef={liveRef} />}
            </>
          ) : undefined
        }
        nameColor={dir.nameColorOf(m.author)}
        waiting={waiting}
        entering={entering}
        streaming={Boolean(live) && !liveFailed && !liveWaiting}
        className={cx(
          local && `ac-msg--local ac-msg--${local}`,
          // The mention's tint: never on a reminder, whose name's line ("For you") already says it.
          mentionsMe && !reminder && "ac-msg--mentions-me",
          wide && "ac-msg--wide",
        )}
        onMouseEnter={feedback ? () => setActive(true) : undefined}
        onFocus={feedback ? () => setActive(true) : undefined}
        onContextMenu={live || readOnly ? undefined : menu.onContextMenu}
        avatar={
          m.author.type === "app" ? (
            <AppMark color={app?.color ?? "graphite"} name={name} />
          ) : m.author.id ? (
            <ProfileTrigger
              actor={{ type: m.author.type, id: m.author.id }}
              label={t("profile.of", { name })}
              decorative
            >
              {m.author.type === "agent" ? (
                // At work: thinking, then writing; a saved message: the agent at rest (one no longer in the team too).
                // A person's 👍/👎 on this message plays a face on it (`applyReactions`).
                // Both wear their presence badge (ADR 0084).
                <AgentAvatar
                  agentId={m.author.id}
                  name={name}
                  state={live ? agentStateOfRun(live) : "idle"}
                  reactionKey={live ? undefined : m.id}
                  presence
                />
              ) : person ? (
                <PersonAvatar id={person.userId} name={name} presence />
              ) : (
                <Avatar kind="person" name={name} />
              )}
            </ProfileTrigger>
          ) : m.author.type === "agent" ? (
            <AgentAvatar name={name} />
          ) : (
            <Avatar kind="person" name={name} imageUrl={person?.image} />
          )
        }
        author={authorNode}
        authorLabel={name}
        tags={authorTags}
        time={live ? <RunClock run={live} /> : <time dateTime={m.createdAt}>{clockWords}</time>}
        timeText={live ? undefined : clockWords}
        meta={m.local || live ? undefined : details}
        note={joinedTip ? { label: t("chat.joined.label"), tip: joinedTip } : undefined}
        mark={
          via && viaHere ? (
            <AppViaMark via={via} person={name} />
          ) : viaSurface ? (
            <SurfaceViaMark via={viaSurface} person={name} />
          ) : undefined
        }
        // Its words arriving: its time and its stop after the time it started (the bar no longer says them).
        status={
          liveWaiting
            ? { icon: "waiting", label: t("channel.waitingApproval") }
            : local === "pending"
              ? {
                  // "enviando" only past half a second (most sends never show it); offline it says when it goes.
                  mark: slowSend ? <PixelSpinner size={14} /> : undefined,
                  label: (
                    <span className={slowSend ? undefined : "ac-visually-hidden"}>
                      {queued ? t("channel.sendingOffline") : t("channel.sending")}
                    </span>
                  ),
                }
              : waitNotice
                ? { label: <AwayPill notice={waitNotice} agentId={m.author.id ?? null} /> }
                : live && !waiting
                  ? { label: <RunTail run={live} /> }
                  : undefined
        }
        aside={
          receipted || seenSlot ? (
            <>
              {receipted && <MessageReceipts message={m} part="check" reportedFailures={reportedFailures} />}
              {seenSlot && <SeenMark personId={seen ? dmPersonId : undefined} />}
            </>
          ) : undefined
        }
        edited={
          // A routine's post of the day is added to by its run: nobody rewrote it.
          m.author.type === "person" && m.editedAt && !m.deleted
            ? { label: t("channel.edited"), onOpen: () => setHistoryOpen(true) }
            : undefined
        }
        foot={
          receipted ? (
            <>
              <MessageReceipts message={m} part="line" reportedFailures={reportedFailures} />
              {m.author.type === "person" && m.mentionedAgentIds.length > 0 && <TalkAskLines message={m} />}
            </>
          ) : undefined
        }
        menu={
          barred && menu.touch
            ? { label: t("channel.actions", { name }), items: <MenuEntries entries={menu.touch} /> }
            : undefined
        }
        stacked={Boolean(card)}
      >
        {live && waiting ? (
          <Parts resetKey={m}>
            {makingImage(live) && <ImageMaking color={colorOf(agent)} />}
            {/* Its subagents and workflows at work, in a code session (ADR 0215). */}
            <LiveSubagents work={live.work ?? []} agentName={name} color={colorOf(agent)} />
            <RunBrowserCard run={live} name={name} />
            {/* In a code session, the phone it works on (ADR 0215 §18). */}
            <RunPhoneLine run={live} />
            {/* Not before the run has its id: a provisional row only stands for it. */}
            {shows && !live.provisional && <RunMapButton runId={live.runId} />}
            <span className="ac-visually-hidden">{t("channel.writing")}</span>
          </Parts>
        ) : live ? (
          // Ended badly while at work: what went wrong, how to fix it, and its tools as far as they got.
          <Parts resetKey={m}>
            {liveFailed && !failureSaid && (
              <div className="ac-msg__error-row" role="alert">
                <p className="ac-msg__error ac-iconline">
                  <Icon name="alert" size={16} />
                  {/* A known code is said in words; the stored error (a computer's code) only on hover, unless the
                      words already say what it said. */}
                  <span title={!refusal && failedWhy && !live.errorParams?.detail ? live.error : undefined}>
                    {runFailureLine(t, name, { code: live.errorCode, params: live.errorParams }, i18n.language) ??
                      (runErrorWords(live.error)
                        ? t("channel.runFailed", { agent: name, reason: live.error })
                        : t("channel.runFailedNoReason", { agent: name }))}
                  </span>
                </p>
                {live.agentId && (
                  <FailedRunFix code={live.errorCode} params={live.errorParams} agentId={live.agentId} />
                )}
                <CloseButton onClick={() => dismissRun(live.runId)} />
              </div>
            )}
            <LiveTools work={live.work ?? []} agentName={name} color={colorOf(agent)} stopped />
            {/* Last, after its tools: for the person still in control of its browser (they hand back from it). */}
            <RunBrowserCard run={live} name={name} />
            <RunPhoneLine run={live} />
          </Parts>
        ) : (
          <RequestAloneContext.Provider value={askOnly}>
            <Parts resetKey={m}>
              {workFirst && keptWork}
              {workFirst && savedWork}
              {routine && report && reportOpen && <RoutineReport text={report} />}
              {captioned && attachments}
              {(bodyShown || passedCard || voiceInBubble) && (
                <MessageText
                  key="body"
                  data-quiet={workOver || undefined}
                  style={{
                    borderStartStartRadius: caption === "start" ? "var(--bubble-r-joined)" : undefined,
                    borderStartEndRadius: caption === "end" ? "var(--bubble-r-joined)" : undefined,
                  }}
                >
                  {forwarded !== null && (
                    <span className="coding-forwarded">
                      <Icon name="redo" size={14} />
                      {forwarded ? t("coding.relayed", { app: forwarded }) : t("coding.update")}
                    </span>
                  )}
                  {bodyShown && (
                    <ClippedBody id={m.id} addressed={answer || mentionsMe} lead={talk?.lead}>
                      {(clip, lead) => (
                        <MessageBody
                          className={cx(clip, m.deleted && "msg-gone")}
                          body={lead ?? shownBody}
                          resolveMention={dir.mentionName}
                          mentionTone={dir.mentionTone}
                          renderMention={renderMention}
                          renderRef={renderRef}
                          wikiLink={renderWikiLink}
                          channelRefs={channelRefsOf(m.meta)}
                          quote={renderQuote}
                          accent={colorOf(agent)}
                          pinFrom={
                            m.author.type === "agent" && m.author.id && !m.local && !readOnly
                              ? { messageId: m.id, agentId: m.author.id }
                              : null
                          }
                        />
                      )}
                    </ClippedBody>
                  )}
                  {passedCard && <ForwardedBlock id={m.id} forwarded={passedCard} own={ownBubble} />}
                  {codingAction}
                  {voiceInBubble && <ChatVoice message={m} voice={voice} bubble />}
                </MessageText>
              )}
              {/* A picture or a file passed on: whose it was, right over it, under who sent it here. */}
              {passedOn && !passedCard && (
                <ForwardedFrom
                  forwarded={passedOn}
                  className={cx("fwd__head fwd__over", bodyShown && "fwd__over--under")}
                />
              )}
              {choiceReply && <ChoiceReply body={body} meta={m.meta} />}
              {media && <ChatMedia media={media} />}
              {bodyShown && !m.local && <LinkPreviews body={shownBody} messageId={m.id} />}
              {voice && !voiceInBubble && <ChatVoice message={m} voice={voice} />}
              {callRecap && <RecapCard message={m} card={callRecap} />}
              {callRecording && <RecordingCard message={m} card={callRecording} />}
              {m.author.type === "agent" && meta.speedFallback === true && <SpeedFallbackLine agent={agent} />}
              {m.author.type === "agent" && standIn && <ModelStandInLine text={standIn} agent={agent} meta={meta} />}
              {spilled && <SpilledLine text={spilled} />}
              {wentOn && <WentOnLine account={wentOn} />}
              {(stopped.canceled || providerCut) && (
                <StoppedLine
                  runId={m.agentRunId}
                  byUserId={stopped.byUserId}
                  byAgentId={stopped.byAgentId}
                  code={stopped.code}
                  limit={providerCut ? "failed" : undefined}
                  owner={
                    m.author.type === "agent" && m.author.id
                      ? { agentId: m.author.id, channelId: m.channelId, threadId: m.threadId ?? m.id }
                      : null
                  }
                  message={m}
                />
              )}
              {local === "failed" && (
                // Why it didn't go, then the one way out: the same text again, or back in the field when only a change
                // to it can make it go.
                <div className="ac-msg__unsent" role="alert">
                  <p className="ac-msg__error ac-iconline">
                    <Icon name="alert" size={16} />
                    <span>{sendFailureText(t, m.sendFailure, i18n.language)}</span>
                  </p>
                  <button
                    type="button"
                    className="ac-link"
                    onClick={() => (sendNeedsEdit(m.sendFailure) ? actions?.editUnsent(m) : actions?.retry(m))}
                  >
                    {t(sendNeedsEdit(m.sendFailure) ? "channel.editSend" : "channel.retrySend")}
                  </button>
                  {/* A recording that didn't go stays until it goes or the person lets it go. */}
                  {voice && !sendNeedsEdit(m.sendFailure) && (
                    <button type="button" className="ac-link" onClick={() => actions?.editUnsent(m)}>
                      {t("voice.discard")}
                    </button>
                  )}
                </div>
              )}
              {changes.length > 0 && <AgentActionReceipts message={m} list={changes} />}
              {changes.length > 0 && !laterBubble && <MessageBubbleEnd />}
              {m.author.type === "agent" && !m.local && <HandedTaskLines message={m} />}
              {m.author.type === "agent" && !m.local && <ViewChips message={m} />}
              {m.author.type === "agent" && !m.local && <TeamChecks message={m} />}
              {reach.length > 0 && <ReachLines message={m} list={reach} />}
              {offer && <FeedbackOfferRow message={m} offer={offer} />}
              {contact && <ContactOfferRow />}
              {agent &&
                memoryUpdates
                  .filter((u) => u.action !== "proposed")
                  .map((u) => <MemoryChangeCard key={`${u.action}-${u.itemId}`} update={u} agentId={agent.id} />)}
              {browserTrail.length > 0 && m.author.id && !m.local && (
                <BrowserTrailCard
                  agentId={m.author.id}
                  runId={m.agentRunId ?? null}
                  name={name}
                  steps={browserTrail}
                  stopped={stopped.canceled ? stopped : null}
                  recent={Date.now() - Date.parse(m.createdAt) < HELD_RECENT_MS}
                />
              )}
              {desktopTrail.length > 0 && m.author.id && !m.local && (
                <BrowserTrailCard
                  agentId={m.author.id}
                  runId={m.agentRunId ?? null}
                  name={name}
                  steps={desktopTrail}
                  stopped={stopped.canceled ? stopped : null}
                  screen="desktop"
                />
              )}
              {/* In a code session, the phones its run used and what it recorded on them (ADR 0215 §18). */}
              {m.author.type === "agent" && !m.local && <SavedPhoneLines meta={m.meta} />}
              {captures.length > 0 && <PhoneMediaLine refs={captures} />}
              {lastOfRun && m.author.type === "agent" && m.author.id && replyRun && !m.local && (
                <HeldBrowserCard
                  agentId={m.author.id}
                  runId={replyRun}
                  name={name}
                  enabled={Date.now() - Date.parse(m.createdAt) < HELD_RECENT_MS}
                />
              )}
              {missionPlan && <MissionPlanCard plan={missionPlan} />}
              {missionReview && <MissionReviewCard message={missionReview} />}
              {missionSetup && <MissionSetupCard setup={missionSetup} threadId={m.threadId ?? null} />}
              {missionReport && <MissionReportExtras report={missionReport} message={m} />}
              {missionStart && <MissionStartLink message={m} />}
              {missionLink && <MissionLinkCard link={missionLink} />}
              {!acknowledgement && codingEntry}
              {codeSuggestion && <CodeSuggestionCard message={m} suggestion={codeSuggestion} />}
              {issueWork && (
                <IssueWorkCard work={issueWork} authorId={m.author.type === "person" ? (m.author.id ?? null) : null} />
              )}
              {m.author.type === "agent" && !m.local && <ReplyWidgets meta={m.meta} />}
              {!captioned && attachments}
              {timeUnder && <MessageTimeUnder />}
              {bodyShown && lastOfRun && m.author.type === "agent" && replyRun && !m.local && (
                <RunMapButton runId={replyRun} />
              )}
              {/* What waits for a person's click comes last, after the words. */}
              {approvalId && (
                <MessageApproval messageId={m.id} approvalId={approvalId} agent={agent} members={dir.memberById} />
              )}
              {proposalId && <InlineProposal proposalId={proposalId} />}
              {agent &&
                memoryUpdates
                  .filter((u) => u.action === "proposed")
                  .map((u) => <MemoryChangeCard key={`${u.action}-${u.itemId}`} update={u} agentId={agent.id} />)}
              {waitNotice && <WaitingCard notice={waitNotice} agentId={m.author.id ?? null} />}
              {m.author.type === "agent" && meta.bodyCode === "no_internet" && <NoInternetFoot meta={meta} />}
              {toolOff && <WaitToolOffAction {...toolOff} />}
              {deviceWait && <DeviceWaitCard wait={deviceWait} message={m} />}
              {noAi && <NoAiCard message={m} />}
              {actionCard && <ActionCard message={m} />}
              {filesFix && m.author.id && <FailedRunFix code={filesFix} agentId={m.author.id} />}
              {m.author.type === "agent" && !m.local && m.meta?.replyChips ? <ReplyChips message={m} /> : null}
              {!(acknowledgement && inChannel) && pushOffer}
              {usageWait?.closed ? (
                <UsageWaitClosed message={m} wait={{ ...usageWait, closed: usageWait.closed }} />
              ) : (
                usageWait && !usageWait.canceled && !usageWait.ended && <UsageWaitCancel message={m} wait={usageWait} />
              )}
              {question && (
                <QuestionCard
                  question={question}
                  asker={helping ? name : undefined}
                  why={typeof meta.why === "string" ? meta.why : undefined}
                />
              )}
              {secretRequest &&
                (secretRequest.items ? (
                  <SecretItemsCard request={secretRequest} runId={m.agentRunId} />
                ) : (
                  <SecretCard request={secretRequest} runId={m.agentRunId} />
                ))}
              {browserHandoff && <BrowserHandoffCard handoff={browserHandoff} />}
              {missionDecision && <MissionDecisionCard message={missionDecision} />}
              {missionDelivery && <MissionDeliveryCard message={missionDelivery} />}
              {missionCommand && <MissionCommandCard command={missionCommand} />}
              {missionSuggestion && <MissionSuggestionBar message={m} suggestion={missionSuggestion} />}
              {!workFirst && keptWork}
              {!workFirst && savedWork}
              {/* Long work (ADR 0121): how it stands, under the agent's "Vou cuidar disso". */}
              {m.longWork && !m.local && (
                <MessageWorkLine
                  message={m}
                  threaded={Boolean(threadLine)}
                  readOnly={readOnly}
                  inThread={!inChannel && (m.threadId ?? m.id) === m.longWork.threadId}
                />
              )}
              {/* A routine the agent started from here (`meta.routineRuns`): it works in its own room, its card here. */}
              {m.author.type === "agent" && !m.local && m.meta?.routineRuns ? <RoutineRunLines message={m} /> : null}
              {laterBubble && <MessageBubbleEnd />}
              {/* Everyone's reactions (👍/👎 on an agent's reply are its feedback, in the same pills). */}
              {!m.local && !m.deleted && !readOnly && <MessageReactions reactions={reactions} />}
              {/* A "Responder" thread went on from here: its line (opens the panel). */}
              {acknowledgement && inChannel && (
                <>
                  {codingEntry}
                  {pushOffer}
                </>
              )}
              {threadLine && !talkFile && !coding && (!inWorkThread(m.longWork) || workOver) && (
                <ThreadReplyLine thread={threadLine.thread} count={threadLine.count} />
              )}
              {/* Its agents answer in its thread (ADR 0214) and no reply is there yet: who is replying. */}
              {inChannel && !coding && !threadLine && !talkFile && !m.threadId && !m.local && !ownThread && (
                <ThreadReplyingLine messageId={m.id} channelId={m.channelId} />
              )}
              {/* A comment on a picture, a video or a PDF that was resolved (ADR 0208): by whom, when. */}
              {liveRef && <ResolvedLine message={m} />}
              {feedback && (
                <MessageFeedback
                  messageId={m.id}
                  agentName={agent?.name ?? t("channel.unknownAgent")}
                  reactions={reactions}
                  quick={
                    <>
                      <ReplyButton message={m} />
                      <ResolveButton message={m} />
                    </>
                  }
                  more={<MessageMoreMenu entries={menu.more} />}
                />
              )}
              {feedback && <CorrectionAsk message={m} agentName={agent?.name ?? t("channel.unknownAgent")} />}
              {personBar && !(mediaAfter && readOnly) && (
                <PersonMessageActions message={m} authorName={name} reactions={reactions} more={menu.more} />
              )}
              {menu.dialog}
              {historyOpen && (
                <Suspense fallback={null}>
                  <MessageHistoryDialog message={m} onClose={() => setHistoryOpen(false)} />
                </Suspense>
              )}
            </Parts>
          </RequestAloneContext.Provider>
        )}
      </Message>
      {/* Work this run handed over, reporting here: its talk lines right under the reply that handed it, across the
          conversation as the line before a reply is (a message's own column is only as wide as what it holds). */}
      {handedWorks.length > 0 && m.author.id && (
        <HandedWorkLines works={handedWorks} askerId={m.author.id} before={earlierTalks} />
      )}
    </>
  );
  return helpingLook ? <MessageLookContext.Provider value={helpingLook}>{row}</MessageLookContext.Provider> : row;
});

function isSecretRequest(v: unknown): v is SecretRequest {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return typeof o.id === "string" && typeof o.name === "string" && typeof o.requestedForUserId === "string";
}

function isMemoryUpdate(v: unknown): v is MemoryUpdate {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return typeof o.action === "string" && typeof o.itemId === "string" && typeof o.text === "string";
}

/**
 * The request of a message with `meta.approvalId`: from the approvals list, or fetched by id. Requests the agent
 * asked later in this conversation join the same card (`messageId`): then one card lists them all.
 */
function MessageApproval({
  messageId,
  approvalId,
  agent,
  members,
}: {
  messageId: string;
  approvalId: string;
  agent: Agent | undefined;
  members: Map<string, Member>;
}) {
  const { org } = useOrg();
  const { approval, items } = useChatApprovalCard(org.id, approvalId, messageId);
  const current = items.map((item) => asOfNow(item));
  useExpired(cardDeadline(current));
  if (!approval) return null;
  if (current.length > 1) return <ApprovalGroupAsk items={current} agent={agent} members={members} />;
  return <ApprovalAsk approval={asOfNow(approval)} agent={agent} members={members} />;
}

/** Above this many members the channel details list gets a search field. */
const DETAILS_SEARCH_FROM = 8;

const ACCESS_LABEL = {
  public: "channel.visibilityPublic",
  private: "channel.visibilityPrivate",
  roles: "newChannel.roles",
} as const;

/** The pages a channel's settings open to from their rows (ADR 0134), each with a way back: its title's words. */
type SettingsPage = "main" | "permissions" | "members";

/** Faces before the members' count on their row. */
const SETTINGS_FACES = 3;

/**
 * A channel's settings, for who manages it: one page, its name (not #general's, which never changes) and its
 * description edited in place (saved on blur, Enter or close), then the app's settings rows: where agents answer, its
 * department, and its permissions and members, each a row that opens its own page in the dialog with a way back.
 * Members are grouped as agents and people, one "⋯" per row with how an agent replies and "Tirar do canal". Who
 * doesn't manage it sees its members alone.
 */
function ChannelDetails({
  open,
  onOpenChange,
  channel,
  startAdding = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  channel: Channel;
  /** Open on adding members (who manages the channel), with no details under it. */
  startAdding?: boolean;
}) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const api = useApi();
  const qc = useQueryClient();
  const dir = useDirectory(org.id);
  const roster = useRoster(org.id, channel.id, open && channel.isMember);
  // What "on its own" means for my messages: who reads the ones that mention nobody.
  const routing = useAiStatus(org.id, open).data?.routing;
  const update = useUpdateChannel(org.id, channel.id);
  const editable = managesChannel(channel, me.user.id, org);
  // A personal workspace's group conversation (ADR 0159): its name as written, with no #.
  const groupName = isPersonal(org);
  const toast = useToast();
  const sectors = useAgentGroups(org.id).data ?? [];
  const place = usePlaceChannel(org.id);
  const archive = useArchiveChannelWithUndo();
  const leaving = useLeaveChannelWithUndo();
  // Name: saved on blur or Enter, like the description.
  const [name, setName] = useState(channel.name);
  const [nameError, setNameError] = useState<string | undefined>();
  const sectorName = sectors.find((g) => g.id === channel.groupId)?.name;
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState(channel.topic);
  const [saved, setSaved] = useState(false);
  const [addingHere, setAdding] = useState(false);
  const adding = addingHere || (startAdding && editable);
  const [page, setPage] = useState<SettingsPage>("main");
  // Each opening starts on the main page.
  useEffect(() => {
    if (open) setPage("main");
  }, [open]);
  // Who can join (ADR 0125): saved on each change once it means something (a role picked under "Departamentos").
  const [access, setAccess] = useState<ChannelAccess>(() => accessOf(channel));
  const accessKey = `${channel.visibility}:${(channel.audienceRoleIds ?? []).join(",")}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `accessKey` stands for the channel's access
  useEffect(() => {
    if (open) setAccess(accessOf(channel));
  }, [open, accessKey]);
  const saveAccess = (next: ChannelAccess) => {
    setAccess(next);
    if (!accessValid(next)) return;
    update.mutate(accessInput(next), {
      onSuccess: () => setSaved(true),
      onError: (e) => toast.show(errorText(t, e), "error"),
    });
  };
  // Going public opens the whole history to the workspace: asked first, like a removal.
  const [goingPublic, setGoingPublic] = useState(false);
  const changeAccess = (next: ChannelAccess) => {
    if (next.mode === "public" && channel.visibility !== "public") setGoingPublic(true);
    else saveAccess(next);
  };
  // Who is about to be removed: asked first, in a dialog of its own.
  const [removing, setRemoving] = useState<{ kind: "person" | "agent"; id: string; name: string } | null>(null);
  // The last description sent: blur and close both save, and closing with the X does both.
  const sentTopic = useRef<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setName(channel.name);
    setNameError(undefined);
  }, [open, channel.name]);
  useEffect(() => {
    if (!open) return;
    setTopic(channel.topic);
    sentTopic.current = null;
  }, [open, channel.topic]);
  useEffect(() => {
    if (!saved) return;
    const id = setTimeout(() => setSaved(false), 1800);
    return () => clearTimeout(id);
  }, [saved]);
  const saveTopic = () => {
    const next = topic.trim();
    if (!editable || next === channel.topic || next === sentTopic.current) return;
    sentTopic.current = next;
    update.mutate(
      { topic: next },
      {
        onSuccess: () => setSaved(true),
        onError: () => {
          sentTopic.current = null;
        },
      },
    );
  };
  const saveName = () => {
    // A personal workspace's group conversation keeps its name as written (ADR 0159); a team's channel, lower case.
    const next = groupName ? name.trim() : name;
    if (!editable || next === channel.name) return;
    if (!next) {
      setName(channel.name);
      return;
    }
    if (channelNameError(next, new Set(), groupName) === "invalid") {
      setNameError(t(modeKey(org, "newChannel.nameInvalid")));
      return;
    }
    update.mutate(
      { name: next },
      {
        onSuccess: () => {
          setNameError(undefined);
          setSaved(true);
        },
        onError: (e) =>
          setNameError(
            e instanceof ApiError && e.status === 409
              ? t(modeKey(org, "channel.nameTaken"), { name: next })
              : errorText(t, e),
          ),
      },
    );
  };
  // Inviting someone from Adicionar hands over to the invite dialog (ADR 0090): the details close as well, or they
  // would open again over it.
  const inviteInstead = () => {
    saveTopic();
    saveName();
    setAdding(false);
    onOpenChange(false);
  };
  const moveTo = (groupId: string | null) =>
    place.mutate(
      { channelId: channel.id, groupId },
      {
        onSuccess: () => setSaved(true),
        onError: (e) => toast.show(errorText(t, e), "error"),
      },
    );
  const archiveIt = () => archive.run(channel, () => onOpenChange(false));
  // While one of them runs, none of them can be pressed.
  const busy = leaving.pending || archive.pending;
  // Deleting is for owners and admins, never #general; archiving is also for whoever made the channel.
  const deletable = can(org, "manage_channels") && channel.name !== "general";
  const [deleting, setDeleting] = useState(false);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.roster(org.id, channel.id) });
    void qc.invalidateQueries({ queryKey: keys.channelMembers(org.id, channel.id) });
  };
  const remove = useMutation({
    mutationFn: (r: { kind: "person" | "agent"; id: string }) =>
      api.chat.removeMember(org.id, channel.id, r.kind === "agent" ? { agentId: r.id } : { userId: r.id }),
    onSuccess: () => {
      refresh();
      setRemoving(null);
    },
  });
  const autoReply = useMutation({
    mutationFn: ({ agentId, on }: { agentId: string; on: boolean }) =>
      api.chat.setAutoReply(org.id, channel.id, agentId, on),
    onSuccess: refresh,
  });
  const leave = () => {
    saveTopic();
    saveName();
    onOpenChange(false);
  };
  const needle = q.trim().toLowerCase();
  const all = (roster.data ?? []).map((m) => ({
    key: `${m.type}-${m.id}`,
    kind: m.type,
    id: m.id,
    name: m.name,
    handle: m.handle ?? "",
    email: m.type === "person" ? (dir.memberById.get(m.id)?.email ?? "") : "",
    autoReply: Boolean(m.autoReply),
    setsReply:
      m.type === "agent" && setsAutoReply(channel, dir.agentById.get(m.id), me.user.id, org, dir.rolesOf(me.user.id)),
  }));
  const shown = all.filter((r) => !needle || `${r.name} ${r.handle} ${r.email}`.toLowerCase().includes(needle));
  const agents = shown.filter((r) => r.kind === "agent");
  const people = shown.filter((r) => r.kind === "person");
  const agentCount = all.filter((r) => r.kind === "agent").length;
  const inChannel = new Set((roster.data ?? []).map((m) => `${m.type}:${m.id}` as PickKey));
  const group = (label: string, count: number) => (
    <p className="member-group">
      <span className="ac-eyebrow">{label}</span>
      <span className="member-group__count">{count}</span>
    </p>
  );
  // How an agent answers my messages; the responsible agent's line says that first, alone when it answers on its own
  // and something picks for me.
  const agentLine = (r: (typeof all)[number]) => {
    const line = !r.autoReply
      ? t("channelMembers.mentionLine", { handle: r.handle })
      : !picksForMe(routing)
        ? t(replyAloneKey(routing), agentGrammar(r.name))
        : t("channelMembers.aloneLine", agentGrammar(r.name));
    if (r.id !== channel.leadAgentId) return line;
    const lead = t("channelMembers.lead");
    return r.autoReply && leadTakesRoom(routing) ? lead : [lead, line].join(" · ");
  };
  const membersList = (
    <DialogSearchList
      query={q}
      onQueryChange={setQ}
      search={all.length > DETAILS_SEARCH_FROM}
      searchLabel={t("channel.detailsSearch")}
      searchPlaceholder={t("channel.detailsSearch")}
      isEmpty={roster.isSuccess && shown.length === 0 && Boolean(needle)}
      emptyText={t("common.noMatch", { q })}
    >
      {roster.isLoading && <LoadingList count={3} />}
      {roster.isError && !roster.data && <ErrorState error={roster.error} onRetry={() => void roster.refetch()} />}
      <p className="member-caption">
        {t(channel.visibility === "public" ? "channelMembers.captionOpen" : "channelMembers.caption")}
      </p>
      {agents.length > 0 && group(t("channelMembers.agents"), agentCount)}
      {agents.map((r) => (
        <div key={r.key} className="member-row">
          <span className="member-row__face">
            <OpensAgent agentId={r.id} onOpen={leave}>
              <ActorAvatar actor={{ type: "agent", id: r.id }} size="fill" name={r.name} />
            </OpensAgent>
          </span>
          <span className="list-col">
            <span className="ac-captop" style={{ fontWeight: 600 }}>
              {r.name}
            </span>
            <span className="small muted">{agentLine(r)}</span>
          </span>
          {r.setsReply && (
            <MoreMenu
              label={t("channelMembers.actions", { name: r.name })}
              disabled={autoReply.isPending && autoReply.variables?.agentId === r.id}
            >
              <MenuRadioGroup
                label={t("channelMembers.replyHeading", agentGrammar(r.name))}
                value={r.autoReply ? "alone" : "mention"}
                onValueChange={(v) => autoReply.mutate({ agentId: r.id, on: v === "alone" })}
                options={[
                  {
                    value: "alone",
                    label: (
                      <>
                        {t("channelMembers.replyAlone", agentGrammar(r.name))}
                        <span className="ac-menu__desc">{t(replyAloneKey(routing), agentGrammar(r.name))}</span>
                      </>
                    ),
                  },
                  {
                    value: "mention",
                    label: (
                      <>
                        {t("channelMembers.replyMention")}
                        <span className="ac-menu__desc">
                          {t("channelMembers.replyMentionHelp", { handle: r.handle })}
                        </span>
                      </>
                    ),
                  },
                ]}
              />
              {editable && (
                <>
                  <MenuSeparator />
                  <MenuCheckboxItem
                    checked={r.id === channel.leadAgentId}
                    disabled={update.isPending}
                    description={t("channelMembers.leadHelp")}
                    onCheckedChange={(on) =>
                      update.mutate(
                        { leadAgentId: on ? r.id : null },
                        { onError: (e) => toast.show(errorText(t, e), "error") },
                      )
                    }
                  >
                    {t("channelMembers.lead")}
                  </MenuCheckboxItem>
                  <MenuSeparator />
                  <MenuItem icon="close" danger onSelect={() => setRemoving({ kind: "agent", id: r.id, name: r.name })}>
                    {t("channelMembers.remove")}
                  </MenuItem>
                </>
              )}
            </MoreMenu>
          )}
        </div>
      ))}
      {people.length > 0 && group(t("channelMembers.people"), all.length - agentCount)}
      {people.map((r) => (
        <div key={r.key} className="member-row">
          <span className="member-row__face">
            <ActorAvatar actor={{ type: "person", id: r.id }} size="fill" name={r.name} />
          </span>
          <span className="list-col">
            <span className="ac-captop" style={{ fontWeight: 600 }}>
              {r.name}
              {r.id === me.user.id && <span className="member-row__you">{t("common.you")}</span>}
            </span>
            <span className="small muted">{r.email}</span>
          </span>
          {/* Not on my own row: removing myself from my own list reads as a mistake. */}
          {editable && r.id !== me.user.id && (
            <MoreMenu label={t("channelMembers.actions", { name: r.name })}>
              <MenuItem icon="close" danger onSelect={() => setRemoving({ kind: "person", id: r.id, name: r.name })}>
                {t("channelMembers.remove")}
              </MenuItem>
            </MoreMenu>
          )}
        </div>
      ))}
      {editable && !needle && (
        <button type="button" className="member-row member-row--add" onClick={() => setAdding(true)}>
          <span className="member-row__plus" aria-hidden="true">
            <Icon name="plus" />
          </span>
          {t("channelMembers.addRow")}
        </button>
      )}
    </DialogSearchList>
  );
  return (
    <>
      <Dialog
        open={open && !adding && !removing && !goingPublic && !deleting}
        onOpenChange={(o) => (o ? onOpenChange(o) : leave())}
        // A page opened from a row: its title, the channel under it, the way back before them; Esc goes back too.
        leading={
          editable && page !== "main" ? (
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              icon="chevronLeft"
              aria-label={t("common.back")}
              onClick={() => setPage("main")}
            />
          ) : undefined
        }
        onEscapeKeyDown={(e) => {
          if (!editable || page === "main") return;
          e.preventDefault();
          setPage("main");
        }}
        subtitle={
          editable
            ? // The rows on its first page already say who may see it and how many are in it.
              page === "main"
              ? undefined
              : t(modeKey(org, "channel.detailsTitle"), { channel: channel.name })
            : // Its department only when it has one, and how many are in it once that is known.
              [
                sectorName,
                t(ACCESS_LABEL[accessOf(channel).mode]),
                roster.isSuccess ? t("channel.memberCount", { count: all.length }) : null,
              ]
                .filter(Boolean)
                .join(" · ")
        }
        title={
          <>
            {editable && page !== "main"
              ? t(`channel.settingsNav.${page}`)
              : t(modeKey(org, "channel.detailsTitle"), { channel: channel.name })}
            {editable && <SavedNote shown={saved} label={t("common.saved")} className="channel-topic__saved" />}
          </>
        }
        description={editable ? undefined : channel.topic || t("channel.noTopic")}
        closeLabel={t("common.close")}
        actions={
          // Leave, archive and delete in one ⋯ by the close: only deleting is red, archiving is undone any time.
          editable && page === "main" && channel.name !== "general" ? (
            <MoreMenu disabled={busy} loading={leaving.pending || archive.pending}>
              {channel.isMember && (
                <MenuItem icon="arrowRight" onSelect={() => leaving.run(channel, () => onOpenChange(false))}>
                  {t("channel.leave")}
                </MenuItem>
              )}
              <MenuItem icon="archive" onSelect={archiveIt}>
                {t("channel.archive")}
              </MenuItem>
              {deletable && (
                <MenuItem
                  icon="trash"
                  danger
                  onSelect={() => {
                    saveTopic();
                    saveName();
                    setDeleting(true);
                  }}
                >
                  {t("channel.delete")}
                </MenuItem>
              )}
            </MoreMenu>
          ) : undefined
        }
      >
        {editable ? (
          page === "main" ? (
            <DialogBody>
              {/* #general keeps its name: the title says which channel this is. */}
              {channel.name !== "general" && (
                <Field label={t("channel.nameLabel")} id="channel-edit-name" error={nameError}>
                  <AffixInput
                    prefix={groupName ? undefined : "#"}
                    value={name}
                    maxLength={groupName ? 80 : undefined}
                    onChange={(e) => {
                      setName(typedName(e.target.value, e.nativeEvent, groupName));
                      setNameError(undefined);
                    }}
                    onCompositionEnd={(e) => setName(typedName(e.currentTarget.value, null, groupName))}
                    onBlur={saveName}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
                    }}
                    autoComplete="off"
                  />
                </Field>
              )}
              <Field label={t("newChannel.topic")} id="channel-edit-topic">
                <Input
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  onBlur={saveTopic}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  placeholder={t("channel.topicPlaceholder")}
                  maxLength={250}
                />
              </Field>
              {/* The rows after the fields, from edge to edge of the dialog, the last on its bottom edge. */}
              <SettingRows dialog>
                {/* Both choices on screen, what the second does behind the title's ⓘ. */}
                <SettingRow
                  className="channel-settings__row"
                  title={t("channel.agentsReply")}
                  hint={t("channel.agentsReplySub")}
                >
                  <Segmented
                    size="sm"
                    label={t("channel.agentsReply")}
                    value={channel.replyInThreads ? "thread" : "channel"}
                    options={[
                      { value: "channel", label: t("channel.replyWhere.channel") },
                      { value: "thread", label: t("channel.replyWhere.thread") },
                    ]}
                    onValueChange={(where) =>
                      update.mutate(
                        { replyInThreads: where === "thread" },
                        {
                          onSuccess: () => setSaved(true),
                          onError: (e) => toast.show(errorText(t, e), "error"),
                        },
                      )
                    }
                    disabled={update.isPending}
                  />
                </SettingRow>
                {sectors.length > 0 && (
                  <SettingRow
                    className="channel-settings__row"
                    title={t("agentGroups.group")}
                    htmlFor="channel-edit-sector"
                  >
                    <SectorSelect id="channel-edit-sector" value={channel.groupId ?? null} onChange={moveTo} />
                  </SettingRow>
                )}
                <SettingRow
                  className="channel-settings__row"
                  title={t("channel.settingsNav.permissions")}
                  value={t(ACCESS_LABEL[accessOf(channel).mode])}
                  onOpen={() => setPage("permissions")}
                />
                <SettingRow
                  className="channel-settings__row"
                  title={t("channel.settingsNav.members")}
                  value={
                    roster.isSuccess && all.length > 0 ? (
                      <>
                        <AvatarStack>
                          {[...all.filter((r) => r.kind === "agent"), ...all.filter((r) => r.kind === "person")]
                            .slice(0, SETTINGS_FACES)
                            .map((r) => (
                              <ActorAvatar key={r.key} actor={{ type: r.kind, id: r.id }} size="xs" name={r.name} />
                            ))}
                        </AvatarStack>
                        {all.length}
                      </>
                    ) : undefined
                  }
                  onOpen={() => setPage("members")}
                />
              </SettingRows>
            </DialogBody>
          ) : page === "permissions" ? (
            <DialogBody className="channel-category__fields">
              {channel.name !== "general" && (
                <ChannelAccessChoice value={access} onChange={changeAccess} idPrefix="channel-edit" showError />
              )}
              <ChannelPermissions channelId={channel.id} />
            </DialogBody>
          ) : (
            membersList
          )
        ) : (
          <>
            {membersList}
            <DialogFooter note={t("channelMembers.readOnly")}>
              {leavesChannel(channel) && (
                <Button
                  variant="ghost"
                  icon="arrowRight"
                  loading={leaving.pending}
                  onClick={() => leaving.run(channel, () => onOpenChange(false))}
                >
                  {t("channel.leave")}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </Dialog>
      <DeleteChannelDialog
        channel={open && deleting ? channel : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => onOpenChange(false)}
      />
      <Dialog
        open={open && Boolean(removing)}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t(modeKey(org, "channelMembers.removeTitle"), { name: removing?.name ?? "", channel: channel.name })}
        description={t(
          removing?.kind === "agent" ? "channelMembers.removeAgentBody" : "channelMembers.removePersonBody",
          agentGrammar(removing?.name ?? ""),
        )}
        closeLabel={t("common.close")}
        size="sm"
      >
        <DialogFooter>
          <Button onClick={() => setRemoving(null)}>{t("common.cancel")}</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => removing && remove.mutate(removing)}>
            {t("channelMembers.removeConfirm")}
          </Button>
        </DialogFooter>
      </Dialog>
      <Dialog
        open={open && goingPublic}
        onOpenChange={(o) => !o && setGoingPublic(false)}
        title={t("newChannel.publicTitle", { channel: channel.name })}
        description={t("newChannel.publicBody")}
        closeLabel={t("common.close")}
        size="sm"
      >
        <DialogFooter>
          <Button onClick={() => setGoingPublic(false)}>{t("common.cancel")}</Button>
          <Button
            variant="danger"
            onClick={() => {
              setGoingPublic(false);
              saveAccess({ mode: "public", roleIds: [] });
            }}
          >
            {t("newChannel.publicConfirm")}
          </Button>
        </DialogFooter>
      </Dialog>
      <AddMembersDialog
        open={open && adding}
        onClose={() => {
          setAdding(false);
          if (startAdding) onOpenChange(false);
        }}
        onInvite={inviteInstead}
        channel={channel}
        exclude={inChannel}
        onAdded={refresh}
      />
    </>
  );
}

/** Adds people and agents to a channel (searchable, our checkboxes). */
function AddMembersDialog({
  open,
  onClose,
  onInvite,
  channel,
  exclude,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  /** The invite dialog or a new agent's page takes over: this closes with what opened it. */
  onInvite: () => void;
  channel: Channel;
  exclude: Set<PickKey>;
  onAdded: () => void;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const api = useApi();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<PickKey>>(new Set());
  useEffect(() => {
    if (open) {
      setQ("");
      setSelected(new Set());
    }
  }, [open]);
  const add = useMutation({
    mutationFn: async () => {
      for (const key of selected) await api.chat.addMember(org.id, channel.id, memberOf(key));
    },
    onSuccess: () => {
      onAdded();
      onClose();
    },
  });
  // Who was in before Adicionar, also while it closes: the ones being added keep their rows.
  const rows = useMemberRows(q, useHeldWhile(exclude, add.isPending || !open), undefined, { channel: true });
  // An address nobody here has: invite them to the workspace and this channel (ADR 0090).
  const invite = useInviteOffer(q);
  const inviteDialog = useInviteDialog();
  const newAgent = useNewAgent();
  const navigate = useNavigate();
  const creates = makesAgents(org);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={t(modeKey(org, "channelMembers.addTitle"), { channel: channel.name })}
      closeLabel={t("common.close")}
    >
      <Locked when={add.isPending}>
        <DialogSearchList
          query={q}
          onQueryChange={setQ}
          searchLabel={t("channelMembers.addSearch")}
          searchPlaceholder={t("channelMembers.addSearch")}
          isEmpty={false}
          emptyText=""
        >
          {rows.length === 0 && !invite && (
            <p className="ac-dialog__empty">
              {q.trim()
                ? t("channelMembers.addEmpty", { q: q.trim() })
                : t("channelMembers.addEveryone", { org: org.name, channel: channel.name })}
            </p>
          )}
          <RightHandPickRow query={q} />
          <MemberPickerRows
            rows={rows}
            selected={selected}
            onToggle={(key, on) =>
              setSelected((prev) => {
                const next = new Set(prev);
                if (on) next.add(key);
                else next.delete(key);
                return next;
              })
            }
          />
          {invite && <InviteOfferRow email={invite} channel={channel} onPick={onInvite} />}
          {!invite && inviteDialog && can(org, "invite_people") && (
            <button
              type="button"
              className="member-row member-row--add"
              onClick={() => {
                onInvite();
                inviteDialog.open({ channelId: channel.id });
              }}
            >
              <span className="member-row__plus" aria-hidden="true">
                <Icon name="mail" />
              </span>
              {t("shell.invite")}
            </button>
          )}
          {creates && (
            <button
              type="button"
              className="member-row member-row--add"
              onClick={() => {
                onInvite();
                // The new agent's dialog, starting it in this channel too (ADR 0164).
                if (newAgent) newAgent.open({ channelId: channel.id });
                else
                  void navigate({
                    to: "/org/$orgId/agents/new",
                    params: { orgId: org.id },
                    search: { channel: channel.id },
                  });
              }}
            >
              <span className="member-row__plus" aria-hidden="true">
                <Icon name="plus" />
              </span>
              {t("shell.createAgent")}
            </button>
          )}
        </DialogSearchList>
      </Locked>
      <DialogFooter bar>
        <Button onClick={onClose}>{t("common.cancel")}</Button>
        <Button
          variant="primary"
          disabled={selected.size === 0 || add.isPending}
          loading={add.isPending}
          onClick={() => add.mutate()}
        >
          {t("channelMembers.addConfirm", { count: selected.size })}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/**
 * Over the composer after "@" picks an agent that isn't in the channel: ask it this once, add it, or, for who may do
 * neither, ask an admin. `once`: it answers the message being written, and the way back.
 */
function OutsideAgentOffer({
  channel,
  agentId,
  once,
  onOnce,
  onDone,
}: {
  channel: Channel;
  agentId: string;
  once: boolean;
  onOnce: (once: boolean) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const dir = useDirectory(org.id);
  const add = useAddChannelMember(org.id);
  const agent = dir.agentById.get(agentId);
  const name = agent?.name ?? t("channel.unknownAgent");
  const places =
    agent !== undefined &&
    addsAgentsTo(channel, me.user.id, org) &&
    canEditAudience(org, agent, me.user.id, dir.rolesOf(me.user.id));
  return (
    <div className="composer-hint mention-offer ac-actline ac-actline--middle" role="status">
      <span className="ac-iconline">
        <AgentAvatar agentId={agentId} name={name} size="xs" />
        <span>{t(once ? "mentions.askOnceOn" : "mentions.offer", { name })}</span>
      </span>
      <span className="ac-acts mention-offer__acts">
        {once ? (
          <Button size="sm" variant="ghost" onClick={() => onOnce(false)}>
            {t("common.cancel")}
          </Button>
        ) : (
          <>
            {places ? (
              <>
                <Button size="sm" disabled={add.isPending} onClick={() => onOnce(true)}>
                  {t("mentions.askOnce")}
                </Button>
                <Button
                  size="sm"
                  disabled={add.isPending}
                  loading={add.isPending}
                  onClick={() =>
                    add.mutate(
                      { channelId: channel.id, member: { agentId } },
                      // No toast: the conversation's own line says who joined, for everyone.
                      { onSuccess: onDone },
                    )
                  }
                >
                  {t("mentions.add")}
                </Button>
              </>
            ) : (
              <AskAdminButton ask={{ what: "channel_agent", channelId: channel.id, agentId }} />
            )}
            <Button size="sm" variant="ghost" onClick={onDone}>
              {t("mentions.dismiss")}
            </Button>
          </>
        )}
      </span>
    </div>
  );
}
