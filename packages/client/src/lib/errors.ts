import type { TFunction } from "i18next";
import { ApiError, NetworkError } from "../api/http";
import type { AuthConfig, OrgStanding } from "../api/types";
import { widgetWaitOf, widgetWaitText } from "../dashboards/lib";
import { refusalText } from "./audience";
import { billingHoldOf } from "./billing";
import { formatBytes, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "./files";
import { joinNames, lowerFirst } from "./format";
import { agentGrammar } from "./grammar";
import { limitRefusalText } from "./limits";
import { providerOf } from "./providers";
import { endSentence } from "./text";

/** No sign-in in the last 10 minutes, which adding a password takes. */
export const REAUTH_SIGN_IN = "reauth.sign_in";
/** No password, or a wrong one, where it proves it's the person (deleting on a server that sends no email). */
export const REAUTH_PASSWORD = "reauth.password";

// Scheduled wiki runs store only the code. Use the same words as the API without needing request parameters.
const WIKI_GIT_ERRORS = {
  "wiki.git_auth_required": "wiki.gitSync.noConnection",
  "wiki.git_conflict_changed": "wiki.gitSync.changed",
  "wiki.git_conflict_missing": "errors.said.gone",
  "wiki.git_connection_unavailable": "wiki.gitSync.noConnection",
  "wiki.git_file_too_large": "wiki.gitSync.sizeError",
  "wiki.git_folder_limited": "errors.wiki.audienceWiderThanFolder",
  "wiki.git_invalid_branch": "wiki.gitSync.branchError",
  "wiki.git_invalid_directory": "wiki.gitSync.folderError",
  "wiki.git_invalid_interval": "errors.said.input",
  "wiki.git_invalid_markdown": "wiki.gitSync.invalidMarkdown",
  "wiki.git_invalid_path": "wiki.gitSync.folderError",
  "wiki.git_invalid_repository": "wiki.gitSync.invalidRepository",
  "wiki.git_operation_failed": "wiki.gitSync.syncFailed",
  "wiki.git_page_changed": "wiki.gitSync.changed",
  "wiki.git_push_failed": "wiki.gitSync.pushError",
  "wiki.git_sync_failed": "wiki.gitSync.syncFailed",
  "wiki.git_sync_missing": "errors.said.gone",
  "wiki.git_sync_reconfigure": "errors.said.changed",
  "wiki.git_sync_running": "wiki.gitSync.running",
  "wiki.git_too_large": "wiki.gitSync.sizeError",
} as const;

export function wikiGitError(t: TFunction, code: string) {
  return Object.hasOwn(WIKI_GIT_ERRORS, code)
    ? t(WIKI_GIT_ERRORS[code as keyof typeof WIKI_GIT_ERRORS])
    : t("wiki.gitSync.syncFailed");
}

/**
 * Server error codes the app says in the person's language (the server's own message is English). Anything else
 * takes `untranslatedText`; a guard test (`error-words.test.ts`) fails on a new code that isn't here or on its list.
 */
const KNOWN = {
  // A saved provider key this server can't open: saved under another AGENTES_SECRET.
  credential_unreadable: "agentPage.activity.errors.credential_unreadable",
  // Moving a plan to another workspace (ADR 0079).
  "plan_move.not_payer": "errors.planMove.notPayer",
  "plan_move.same": "errors.planMove.same",
  "plan_move.target_has_plan": "errors.planMove.targetHasPlan",
  "plan_move.target_deleting": "errors.planMove.targetDeleting",
  // Calls with agents (ADR 0298).
  "call.ended": "errors.call.ended",
  "call.unavailable": "errors.call.unavailable",
  // A phone app too old to join calls (its version, `joinsCalls` on the server).
  "app.update_required": "errors.call.updateApp",
  "call.agent_not_here": "errors.call.agentNotHere",
  "call.agent_not_member": "errors.call.agentNotMember",
  "call.agent_not_in_call": "errors.said.gone",
  "call.remove_forbidden": "errors.call.removeForbidden",
  "call.remove_self": "errors.call.removeSelf",
  "call.mute_forbidden": "errors.call.muteForbidden",
  "call.person_not_here": "errors.call.personNotHere",
  "call.person_not_member": "errors.call.personNotMember",
  "call.person_self": "errors.call.personSelf",
  "call.person_may_not": "errors.call.personMayNot",
  "call.guest_invite": "errors.call.guestInvite",
  "call.not_found": "errors.said.gone",
  "call.voice_not_found": "errors.said.gone",
  "call.no_recap": "errors.said.gone",
  "call.retry": "errors.said.changed",
  "call.not_in": "errors.call.notIn",
  // Recording a call: who may, and what the server or the workspace's storage can't take.
  "recording.forbidden": "errors.call.recording.forbidden",
  "recording.busy": "errors.call.recording.busy",
  "recording.storage_unsupported": "errors.call.recording.storageUnsupported",
  "recording.storage_full": "errors.call.recording.storageFull",
  "recording.off": "errors.call.recording.off",
  "recording.guest": "errors.call.recording.guest",
  // Sending Lodi to an outside meeting, again from its card; `meeting.ended`: someone else stopped it meanwhile.
  "meeting.forbidden": "errors.meeting.forbidden",
  "meeting.off": "errors.meeting.off",
  "meeting.platform_off": "errors.meeting.platformOff",
  "meeting.already_there": "errors.meeting.alreadyThere",
  "meeting.other_workspace": "errors.meeting.otherWorkspace",
  "meeting.not_from_here": "errors.meeting.notFromHere",
  "meeting.busy": "errors.meeting.busy",
  "meeting.workspace_full": "errors.meeting.workspaceFull",
  "meeting.call_live": "errors.meeting.callLive",
  "meeting.daily_limit": "errors.meeting.dailyLimit",
  "meeting.voice_capped": "errors.meeting.voiceCapped",
  "meeting.link_gone": "errors.meeting.linkGone",
  "meeting.not_sender": "errors.meeting.notSender",
  "meeting.not_found": "errors.said.gone",
  "meeting.ended": "errors.said.changed",
  "meeting.invite_changed": "errors.said.changed",
  // A plan's sign-in on a page opened from the outside chat, with no computer to sign in on.
  "view.no_computer": "aiAccounts.connect.noComputer",
  // Linking an outside chat surface (ADR 0187). The lines name no surface: the server's errors carry no name.
  "surface.off": "errors.surface.off",
  "surface.not_allowed": "errors.surface.notAllowed",
  "surface.no_assistant": "errors.surface.noAssistant",
  "surface.no_workspace": "errors.surface.noWorkspace",
  "surface.link_gone": "errors.surface.linkGone",
  "surface.accounts_full": "errors.surface.accountsFull",
  "surface.undo_gone": "errors.surface.undoGone",
  "surface.code_gone": "errors.surface.codeGone",
  "surface.digits_wrong": "errors.surface.digitsWrong",
  "surface.digits_needed": "errors.surface.digitsNeeded",
  "surface.digits_shared": "errors.surface.digitsShared",
  // A new-password link an owner can't make (ADR 0158).
  "password_link.email": "errors.passwordLink.email",
  "password_link.server_owner": "errors.passwordLink.serverOwner",
  "password_link.other_workspace": "errors.passwordLink.otherWorkspace",
  "wallpaper.photo_not_yours": "errors.wallpaper.notYours",
  "wallpaper.invalid": "errors.wallpaper.invalid",
  "wallpaper.too_large": "errors.wallpaper.tooLarge",
  "wallpaper.type": "errors.wallpaper.type",
  "wallpaper.empty": "errors.wallpaper.type",
  "wallpaper.not_base64": "errors.wallpaper.type",
  "webhook.github_no_access": "errors.webhook.githubNoAccess",
  "webhook.github_failed": "errors.webhook.githubFailed",
  "webhook.invalid_secret": "errors.webhook.invalidSecret",
  "webhook.invalid_repo": "errors.webhook.invalidRepo",
  "github_event.answered": "errors.githubEvent.answered",
  "github_event.not_found": "errors.said.gone",
  "github_event.agent_not_here": "errors.routine.agentNotInChannel",
  "channel.post_denied": "channel.perms.readOnlyComposer",
  "channel.permission_forbidden": "channel.perms.forbidden",
  "agent.handle_taken": "newAgent.errors.handleTaken",
  "agent.right_hand_permanent": "errors.rightHand.permanent",
  "agent.right_hand_computer": "errors.rightHand.computer",
  "agent.right_hand_name": "errors.rightHand.name",
  "agent.not_owner": "errors.agent.ownerOrAdmin",
  "usage_queue.cancel_forbidden": "errors.agent.ownerOrAdmin",
  "agent.details_hidden": "errors.agent.detailsHidden",
  // Who answers for an agent (ADR 0085, addendum of 2026-11-21): a person or a role, never both.
  "agent.owner_both": "errors.agent.ownerBoth",
  "agent.owner_role_unknown": "errors.agent.ownerRoleUnknown",
  "agent.archive_successor": "errors.agent.archiveSuccessor",
  "action.not_allowed": "errors.agent.undoForbidden",
  "action.skills_admins": "errors.agent.undoSkillsAdmins",
  "account.not_owner": "errors.account.notOwner",
  "account.order_forbidden": "errors.account.orderForbidden",
  "account.permission_forbidden": "errors.account.permissionForbidden",
  "channel.members_forbidden": "errors.channel.membersForbidden",
  "agent_proposal.not_requester": "errors.agentProposal.notRequester",
  "proposal.not_requester": "errors.agentProposal.notRequester",
  "agent_proposal.decided": "errors.agentProposal.decided",
  "approval.always_unavailable": "errors.approval.alwaysUnavailable",
  "agent_proposal.expired": "errors.agentProposal.expired",
  "team_proposal.decided": "errors.agentProposal.decided",
  "team_proposal.expired": "errors.agentProposal.expired",
  "team_proposal.undo_expired": "errors.teamProposal.undoExpired",
  // The first agents a person's own AI proposed (ADR 0264).
  create_agents_required: "errors.firstAgents.needsAdmin",
  "first_agents.invalid": "errors.firstAgents.invalid",
  "first_agents.picking": "errors.firstAgents.picking",
  "first_agents.rate_limited": "errors.firstAgents.rateLimited",
  // One first agent: another is kept and the request didn't take its place (ADR 0264 addendum).
  "first_agents.kept": "errors.firstAgents.kept",
  "first_agents.failed": "errors.firstAgents.failed",
  "agent_proposal.routine_made": "errors.agentProposal.routineMade",
  "agent_proposal.no_routine": "errors.agentProposal.noRoutine",
  "mail.account_not_found": "errors.mail.accountNotFound",
  "mail.from_not_mailbox": "errors.mail.fromNotMailbox",
  "mail.owner_only": "errors.mail.ownerOnly",
  send_without_recipients: "mail.agent.saveError.send_without_recipients",
  "artifact.file_too_large": "errors.artifact.fileTooLarge",
  "artifact.not_versioned": "errors.artifact.notVersioned",
  "artifact.file_required": "errors.artifact.fileRequired",
  "artifact.file_name_required": "errors.artifact.fileNameRequired",
  "artifact.not_found": "errors.artifact.notFound",
  "artifact.delete_forbidden": "errors.artifact.deleteForbidden",
  "artifact.restore_forbidden": "errors.artifact.restoreForbidden",
  "artifact.version_not_found": "errors.artifact.versionNotFound",
  "artifact.format_unavailable": "errors.artifact.formatUnavailable",
  "artifact.sharing_open": "errors.artifact.sharingOpen",
  "artifact.sharing_forbidden": "errors.artifact.sharingForbidden",
  "artifact.sharing_empty": "errors.artifact.sharingEmpty",
  "artifact.sharing_too_many": "errors.artifact.sharingTooMany",
  "artifact.not_in_drive": "errors.artifact.notInDrive",
  "drive.folder_into_itself": "errors.drive.folderIntoItself",
  "drive.zip_too_big": "errors.drive.zipTooBig",
  "drive.link_changed": "publicLink.review",
  "drive.link_unavailable": "publicLink.unavailable",
  "agent_package.changed": "agentPackage.changed",
  "agent_package.closed": "agentPackage.closed",
  "agent_package.column": "agentPackage.conflict",
  "agent_package.skill": "agentPackage.conflict",
  // Who edits (ADR 0202): a change from someone whose access lets them only view the file, an access that doesn't read.
  "artifact.view_only": "errors.artifact.viewOnly",
  "artifact.access_invalid": "errors.artifact.accessInvalid",
  // Live files (ADR 0196): a change to a file that is read-only now (in the trash, its workspace closing), a picture
  // over the size a file takes or that is no picture, a file past what it may hold, a whole new content sent for one
  // (it changes only in place).
  "live.read_only": "errors.live.readOnly",
  "live.too_large": "errors.live.tooLarge",
  "live.asset_too_large": "errors.live.assetTooLarge",
  "live.asset_type": "errors.live.assetType",
  "live.font_invalid": "errors.live.fontInvalid",
  "artifact.live_only": "errors.live.liveOnly",
  // Uploaded Office files (ADR 0198): damaged, past what the server reads, of a kind only downloaded, locked with a
  // password, or past what a live file holds.
  "office.unreadable": "errors.office.unreadable",
  "office.too_large": "errors.office.tooLarge",
  "office.unsupported": "errors.office.unsupported",
  "office.encrypted": "errors.office.encrypted",
  "office.too_large_to_edit": "errors.office.tooLargeToEdit",
  // Images made on a canvas (ADR 0197).
  "images.no_model": "errors.images.noModel",
  "images.model_unavailable": "errors.images.modelUnavailable",
  "images.reference": "errors.images.reference",
  "images.not_canvas": "errors.images.notCanvas",
  "images.rate": "errors.images.rate",
  person_limit: "errors.images.personLimit",
  provider_error: "errors.images.provider",
  "machine.forbidden": "errors.machine.forbidden",
  "device.forbidden": "errors.machine.forbidden",
  "device.link_not_found": "errors.machine.pairingInvalid",
  "device.not_link_maker": "errors.device.notLinkMaker",
  "device.widen_forbidden": "errors.device.widenForbidden",
  "device.spill_owner_only": "errors.device.spillOwnerOnly",
  "device.share_owner_only": "errors.device.shareOwnerOnly",
  "device.share_connected_only": "errors.device.shareConnectedOnly",
  "device.share_off": "errors.device.shareOff",
  "device.tasks_owner_only": "errors.device.tasksOwnerOnly",
  "device.tasks_cloud": "errors.device.tasksCloud",
  "device.not_home": "errors.device.notHome",
  "machine.not_found": "errors.machine.notFound",
  "machine.name_required": "errors.machine.nameRequired",
  "account.method_unsupported": "errors.machine.accountMethodUnsupported",
  "account.claude_login_starting": "agentPage.work.brain.add.notReady",
  "account.claude_login_off": "agentPage.work.brain.add.loginOff",
  "account.cli_missing": "errors.machine.signInCliMissing",
  "account.cli_no_link": "errors.machine.signInNoLink",
  "account.cli_offline": "connectAi.cliFetch.failed.offline",
  "account.cli_hash_mismatch": "connectAi.cliFetch.failed.hash_mismatch",
  "account.cli_no_build": "connectAi.cliFetch.failed.no_build",
  "account.cli_disk_full": "connectAi.cliFetch.failed.disk_full",
  "account.cli_not_fetched": "connectAi.cliFetch.failed.failed",
  "account.windows_one_gemini": "errors.machine.windowsOneGemini",
  "account.signed_in_as_gone": "errors.machine.signedInAsGone",
  "brain.unavailable": "errors.machine.brainUnavailable",
  "brain.invalid_model": "errors.brain.invalidModel",
  "brain.invalid_effort": "errors.brain.invalidEffort",
  "brain.invalid": "errors.brain.invalid",
  "brain.workspace_no_ai": "errors.brain.workspaceNoAi",
  "machine.pairing_invalid": "errors.machine.pairingInvalid",
  "machine.pairing_off": "errors.machine.pairingOff",
  "machine.target_offline": "errors.machine.targetOffline",
  "machine.target_not_found": "errors.machine.targetNotFound",
  "machine.target_same": "errors.machine.targetSame",
  "machine.target_paused": "errors.machine.targetPaused",
  "machine.pause_past": "errors.machine.pausePast",
  "machine.not_owner": "errors.machine.notOwner",
  // "Usar seus servidores MCP": the computer or the Vault changed since the page showed its rows.
  "machine.own_mcp_unknown": "errors.machine.ownMcpUnknown",
  "machine.own_mcp_vault_key": "errors.machine.ownMcpVaultKey",
  "machine.ask_self": "errors.machine.askSelf",
  "admin_ask.self": "errors.machine.adminAskSelf",
  "talk_ask.decided": "talkAsk.errors.decided",
  "talk_ask.not_decider": "talkAsk.errors.notDecider",
  "talk_ask.nobody": "talkAsk.errors.nobody",
  "talk_ask.not_audience": "talkAsk.errors.notAudience",
  "talk_ask.kept_out": "talkAsk.errors.keptOut",
  "talk_ask.talks": "talkAsk.errors.talks",
  "talk_ask.not_added": "talkAsk.errors.notAdded",
  "talk_ask.not_here": "talkAsk.errors.notHere",
  "proxy.invalid": "errors.machine.proxyInvalid",
  "proxy.forbidden": "errors.machine.proxyForbidden",
  "proxy.card_source_gone": "errors.machine.proxySourceGone",
  // A computer that can't take the request now (`MachineOfflineError`, `MachinePausedError`: `name`), or its own
  // refusal (`MachineRequestError`, as `machine.<code>`).
  "machine.offline": "errors.machine.offline",
  "machine.paused": "errors.machine.paused",
  "machine.timeout": "errors.machine.timeout",
  "machine.exec_disabled": "errors.mission.execDisabled",
  budget_exceeded: "agentPage.activity.errors.budget_exceeded",
  captcha_budget_mismatch: "agentPage.activity.errors.captcha_budget_mismatch",
  captcha_cancellation_unsupported: "agentPage.activity.errors.captcha_cancellation_unsupported",
  captcha_fallback_not_allowed: "agentPage.activity.errors.captcha_fallback_not_allowed",
  captcha_no_fallback: "agentPage.activity.errors.captcha_no_fallback",
  captcha_provider_unavailable: "agentPage.activity.errors.captcha_provider_unavailable",
  captcha_reconciliation_required: "agentPage.activity.errors.captcha_reconciliation_required",
  captcha_submission_in_flight: "agentPage.activity.errors.captcha_submission_in_flight",
  invalid_captcha_charge: "agentPage.activity.errors.invalid_captcha_charge",
  "agent_group.not_found": "errors.agentGroup.notFound",
  "agent_group.ambiguous": "errors.agentGroup.ambiguous",
  "agent_group.too_many": "errors.agentGroup.tooMany",
  "agent_group.name_taken": "errors.agentGroup.nameTaken",
  "agent_group.merge_self": "errors.agentGroup.mergeSelf",
  "thread.context_not_visible": "errors.thread.contextNotVisible",
  "thread.archived": "errors.thread.archived",
  "thread.has_replies": "errors.thread.hasReplies",
  "thread.range_has_replies": "errors.thread.rangeHasReplies",
  "thread.move_other_channel": "errors.thread.moveOtherChannel",
  "thread.not_allowed": "errors.thread.notAllowed",
  "follow_up.not_yours": "errors.followUp.notYours",
  "thread.range_invalid": "errors.thread.rangeInvalid",
  "thread.range_empty": "errors.thread.rangeEmpty",
  "thread.range_too_long": "errors.thread.rangeTooLong",
  "thread.title_too_long": "errors.thread.titleTooLong",
  "thread.no_context": "errors.thread.noContext",
  "thread.not_undoable": "errors.thread.notUndoable",
  "mission.not_found": "errors.mission.notFound",
  "mission.not_owner": "errors.mission.notOwner",
  "mission.not_allowed": "errors.mission.notAllowed",
  "mission.not_participant": "errors.mission.notParticipant",
  "mission.agent_unavailable": "errors.mission.agentUnavailable",
  "mission.no_computer": "errors.mission.noComputer",
  "mission.computer_offline": "errors.mission.computerOffline",
  // A code session (ADR 0215): starting one, and what its panel reads on the agent's computer.
  "code_session.too_long": "errors.said.tooLong",
  "code_session.bad_repo": "errors.webhook.invalidRepo",
  "code_session.offline": "errors.mission.computerOffline",
  "code_session.no_computer": "errors.codeSession.noComputer",
  "code_session.cannot_code": "errors.codeSession.cannotCode",
  "code_session.repo_not_allowed": "errors.codeSession.repoNotAllowed",
  "code_session.not_yours": "errors.codeSession.notYours",
  "code_session.not_ready": "errors.codeSession.notReady",
  "code_session.file_changed": "errors.codeSession.fileChanged",
  "code_session.file_locked": "errors.codeSession.fileLocked",
  "code_session.suggestion_gone": "errors.codeSession.suggestionGone",
  "code_session.suggestion_not_yours": "errors.codeSession.suggestionNotYours",
  // The session's phones (ADR 0215 §18): its cap comes as `max`.
  "code_session.devices_full": "errors.codeSession.devicesFull",
  "code_session.device_not_allowed": "errors.codeSession.deviceNotAllowed",
  "code_session.device_gone": "errors.codeSession.deviceGone",
  // Closing one of its terminals from its list (ADR 0215 §4).
  "code_session.terminal_not_yours": "errors.codeSession.terminalNotYours",
  "code_session.terminal_gone": "errors.codeSession.terminalGone",
  // One more conversation in a session that has as many as it takes (ADR 0215 §16).
  "code_session.too_many_conversations": "errors.codeSession.tooManyConversations",
  // Closing one of its conversations: the main one closes with the session; one at work, only stopped first.
  "code_session.main_conversation": "errors.codeSession.mainConversation",
  "code_session.conversation_working": "errors.codeSession.conversationWorking",
  "mission.exec_disabled": "errors.mission.execDisabled",
  "mission.runner_outdated": "errors.mission.runnerOutdated",
  "mission.codex_windows": "errors.mission.codexWindows",
  "mission.exists": "errors.mission.exists",
  "mission.closed": "errors.mission.closed",
  "mission.wrong_status": "errors.mission.wrongStatus",
  "mission.paused": "errors.mission.paused",
  // Apps can't connect to a workspace on hold (`apps/grants.ts`, `apps/oauth.ts`).
  workspace_paused: "errors.org.paused",
  "mission.invalid": "errors.mission.invalid",
  "mission.bad_folder": "errors.mission.badFolder",
  "mission.bad_option": "errors.mission.badOption",
  "mission.decision_taken": "errors.mission.decisionTaken",
  "mission.decision_not_found": "errors.mission.decisionNotFound",
  "mission.review_not_found": "errors.mission.reviewNotFound",
  "mission.review_note_required": "errors.mission.reviewNoteRequired",
  "mission.suggestion_not_found": "errors.mission.suggestionNotFound",
  "mission.is_owner": "errors.mission.isOwner",
  "mission.participant_cannot_see": "errors.mission.cannotSee",
  "mission.not_your_computer": "errors.mission.notYourComputer",
  "mission.needs_computer": "errors.mission.needsComputer",
  "mission.unavailable": "errors.mission.unavailable",
  "mission.machine_changed": "errors.mission.machineChanged",
  "run.not_continuable": "errors.run.notContinuable",
  "work.cannot_move": "work.moveFailed",
  "run.agent_busy": "errors.run.agentBusy",
  "run.continue_forbidden": "errors.run.continueForbidden",
  "run.cancel_forbidden": "errors.run.cancelForbidden",
  "run.answer_forbidden": "errors.run.answerForbidden",
  "run.retry_may_charge": "errors.run.retryMayCharge",
  "run.not_restartable": "errors.run.notRestartable",
  "run.not_restartable_voice": "errors.run.notRestartableVoice",
  "routine.too_frequent": "errors.routine.tooFrequent",
  "routine.too_many": "errors.routine.tooMany",
  "routine.creator_cannot_post": "errors.routine.creatorCannotPost",
  "routine.take_over_no_access": "errors.routine.takeOverNoAccess",
  "routine.act_take_over": "errors.routine.actTakeOver",
  "routine.trust_creator_only": "errors.routine.trustCreatorOnly",
  "routine.actions_need_approver": "errors.routine.actionsNeedApprover",
  "routine.editor_only": "errors.routine.editorOnly",
  "routine.widget_fixed": "errors.routine.widgetFixed",
  "routine.agent_not_in_channel": "errors.routine.agentNotInChannel",
  "routine.github_repo_invalid": "errors.routine.githubRepoInvalid",
  "routine.github_author_invalid": "errors.routine.githubAuthorInvalid",
  "routine.github_repo_not_allowed": "errors.routine.githubRepoNotAllowed",
  "routine.github_path_invalid": "errors.said.tooLong",
  "routine.github_filter_too_many": "errors.said.tooMany",
  "routine.github_commenter_not_member": "errors.said.notInWorkspace",
  "routine.webhook_paused": "errors.routine.webhookPaused",
  "routine.group_by_invalid": "errors.routine.groupByInvalid",
  "routine.continue_extra_off": "errors.routine.continueExtraOff",
  "run.continue_extra_off": "errors.routine.continueExtraOff",
  "routine.continue_extra_used_up": "errors.routine.continueExtraUsedUp",
  "run.continue_extra_used_up": "errors.routine.continueExtraUsedUp",
  "wiki.no_access": "errors.wiki.noAccess",
  "wiki.audience_forbidden": "errors.wiki.audienceForbidden",
  "wiki.audience_excludes_you": "errors.wiki.audienceExcludesYou",
  "wiki.audience_wider_than_folder": "errors.wiki.audienceWiderThanFolder",
  "wiki.edit_limited": "errors.wiki.editLimited",
  "wiki.locked": "wiki.lockedHint",
  "wiki.lock_admins_only": "errors.wiki.lockAdminsOnly",
  "wiki.editors_exclude_you": "errors.wiki.editorsExcludeYou",
  "wiki.context_full": "errors.wiki.contextFull",
  "wiki.restore_slug_taken": "errors.wiki.restoreSlugTaken",
  "role.name_required": "errors.role.nameRequired",
  "role.name_long": "errors.role.nameLong",
  "role.too_many": "errors.role.tooMany",
  "member.outside_owner": "errors.role.outsideOwner",
  "role.grant_forbidden": "errors.role.grantForbidden",
  "role.above_you": "errors.role.aboveYou",
  "role.base": "errors.role.base",
  "role.unknown": "errors.role.unknown",
  "role.order_incomplete": "errors.role.orderIncomplete",
  "connector.label_taken": "errors.connector.labelTaken",
  "connector.label_invalid": "errors.connector.labelInvalid",
  "connector.other_account": "errors.connector.otherAccount",
  "connector.account_unknown": "errors.connector.accountUnknown",
  "connector.other_server": "errors.connector.otherServer",
  "connector.gone": "errors.connector.gone",
  "connector.unfinished": "errors.connector.unfinished",
  "connector.unavailable": "errors.connector.unavailable",
  "connector.misconfigured": "errors.connector.misconfigured",
  "connector.header_name": "errors.connector.headerName",
  "connector.header_value": "errors.connector.headerValue",
  "connector.header_reserved": "errors.connector.headerReserved",
  "connector.header_twice": "errors.connector.headerTwice",
  "connector.header_and_key": "errors.connector.headerAndKey",
  "connector.headers_too_many": "errors.connector.headersTooMany",
  "connector.headers_with_sign_in": "errors.connector.headersWithSignIn",
  "connector.headers_unreadable": "errors.connector.headersUnreadable",
  "connector.no_oauth": "errors.connector.noOAuth",
  "connector.oauth_discovery": "errors.connector.oauthDiscovery",
  "connector.oauth_client_in_use": "errors.connector.ownClientInUse",
  "connector.oauth_client_id": "errors.connector.ownClientId",
  "connector.closed_to_gateways": "errors.connector.closedToGateways",
  "connector.wrong_issuer": "errors.connector.wrongIssuer",
  "connector.missing_issuer": "errors.connector.missingIssuer",
  "connector.relay_gone": "errors.connector.relayGone",
  "connector.relay_url": "errors.connector.relayUrl",

  "connector.oauth_only": "errors.connector.oauthOnly",
  // An agent's own sign-in (ADR 0270).
  "connector.client_refused": "errors.connector.clientRefused",
  "connector.client_secret": "errors.connector.clientSecret",
  "connector.client_scope": "errors.connector.clientScope",
  "connector.no_client_credentials": "errors.connector.noClientCredentials",
  "connector.client_alone": "errors.connector.clientAlone",
  "connector.other_agent": "errors.connector.otherAgent",
  // An agent's own sign-in by its AWS role (ADR 0271).
  "connector.role_arn": "errors.connector.roleArn",
  "connector.role_audience": "errors.connector.roleAudience",
  "connector.aws_role_off": "errors.connector.awsRoleOff",
  "connector.role_other_agent": "errors.connector.roleOtherAgent",
  "connector.role_refused": "errors.connector.roleRefused",
  "connector.role_unavailable": "errors.connector.roleUnavailable",
  "connector.address_changed": "errors.connector.addressChanged",
  "connector.role_again": "errors.connector.roleAgain",
  "connector.role_not_taken": "errors.connector.roleNotTaken",
  // Facts only (the phone shows this one): the web's onboarding says `standing.createUnpaid` beside the way to pay.
  "org.create_unpaid": "standing.createInactive",
  "credentials.plan_hold": "connectAi.key.closed",
  "machine.managed": "computerSetup.managedNotRemovable",
  "machine.managed_access": "computerSetup.managedAccess",
  "join.link_closed": "errors.join.linkClosed",
  "join.link_full": "errors.join.linkFull",
  "join.link_full_approval": "errors.join.linkFullApproval",
  "join.full": "errors.join.full",
  "join.rate_limited": "errors.join.rateLimited",
  "join.link_busy": "errors.join.linkBusy",
  "join.member": "errors.join.member",
  "join.denied": "errors.join.denied",
  "join.answered": "errors.join.answered",
  "join.expired": "errors.join.expired",
  "outside_access.account_closed": "errors.join.outsideClosed",
  "join.code_wrong": "errors.code.wrong",
  "join.code_expired": "errors.code.expired",
  "join.code_tries": "errors.code.tries",
  "join.code_limit": "errors.code.limit",
  "join.code_wait": "errors.code.wait",
  "join.code_needed": "errors.join.codeNeeded",
  "reauth.code": "errors.reauth.code",
  "reauth.code_wrong": "errors.code.wrong",
  "reauth.code_expired": "errors.code.expired",
  "reauth.code_tries": "errors.code.tries",
  "reauth.code_limit": "errors.code.limit",
  "reauth.code_wait": "errors.code.wait",
  // A new address for the account (apps/server auth.ts `changeAccountEmail`) and its "This wasn't me".
  "email.same": "shell.email.same",
  "email.held": "shell.email.held",
  "email.no_mail": "shell.email.noMail",
  "email.taken": "shell.email.taken",
  "email.undo_gone": "emailUndo.goneLead",
  "email.undo_taken": "emailUndo.takenLead",
  "invitation.ask_to_join": "errors.invitation.askToJoin",
  "org.create_invite_only": "errors.org.createInviteOnly",
  "org.create_unconfirmed": "errors.org.createUnconfirmed",
  "org.not_restorable": "errors.org.notRestorable",
  "org.resetting": "resetOrg.resetting",
  "account.not_restorable": "errors.account.notRestorable",
  "issue.assignee_outside": "errors.issue.assigneeOutside",
  "issue_column.stage_full": "errors.issue.stageFull",
  "issue_project.name_taken": "errors.issue.projectNameTaken",
  "issue_project.archived": "errors.issue.projectArchived",
  "issue_project.too_many": "errors.issue.projectsFull",
  "issue.delete_forbidden": "errors.issue.deleteForbidden",
  "issue.audience_empty": "errors.issue.audienceEmpty",
  [REAUTH_PASSWORD]: "errors.reauth.password",
  [REAUTH_SIGN_IN]: "errors.reauth.signIn",
  EARLY_ACCESS_OTHER_EMAIL: "auth.earlyAccess.otherEmail",
  EARLY_ACCESS_EMAIL_UNVERIFIED: "auth.earlyAccess.unverified",
  // A provider's sign-up on a closed server comes back to /login with this code.
  SIGNUP_CLOSED: "auth.flow.closedLead",
  // A sign-up whose name is its password (apps/server auth.ts `NAME_IS_PASSWORD`).
  NAME_IS_PASSWORD: "auth.flow.nameIsPassword",
  // A sign-up with an address an account just left, held for its "This wasn't me" (apps/server auth.ts `EMAIL_HELD`).
  EMAIL_HELD: "auth.flow.emailHeld",
  // Better Auth's own refusals on sign-up or a password change (an expired reset link is the reset page's own state).
  USER_ALREADY_EXISTS: "auth.refused.linked",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "auth.refused.linked",
  INVALID_EMAIL: "errors.said.validEmail",
  PASSWORD_TOO_SHORT: "auth.passwordHelp",
  PASSWORD_TOO_LONG: "auth.passwordTooLong",
  INVALID_PASSWORD: "errors.reauth.password",
  account_not_linked: "auth.unconfirmed",
  // A provider that hasn't confirmed its own address, to a confirmed account here (apps/server auth.ts `authHandler`).
  provider_email_unverified: "auth.providerUnverified",
  human_check: "errors.humanCheck",
  human_check_blocked: "errors.humanCheckBlocked",
  // TypeSafe refused the key pasted for Jev: said under its field, nothing kept.
  jev_key_invalid: "jev.steps.invalid",
  // GIPHY refused the key pasted for GIFs (ADR 0091): said under its field, nothing kept.
  gif_key_invalid: "settings.media.giphy.invalid",
  // A key's test call on save: nothing kept (`keyRefusal` adds the provider's words and where to fix it).
  provider_key_invalid: "settings.keyRefused",
  provider_key_no_credit: "settings.keyNoCredit",
  provider_key_denied: "settings.keyDenied",
  provider_key_management: "settings.keyManagement",
  "credential.in_use": "settings.keyInUse",
  "credential.default": "settings.removeDefaultBlocked",
  "github.repo_missing": "errors.github.repoMissing",
  "github.ref_missing": "errors.github.refMissing",
  // `count`: minutes until GitHub stops limiting the server.
  "github.limited": "errors.github.limited",
  "github.unreachable": "errors.github.unreachable",
  "wiki.github_no_notes": "errors.wiki.githubNoNotes",
  "wiki.github_too_large": "errors.wiki.githubTooLarge",
  ...WIKI_GIT_ERRORS,
  "skill.no_skill_md": "errors.skill.noSkillMd",
  "skill.too_many_skills": "errors.skill.tooManySkills",
  "skill.zip_too_many_skills": "errors.skill.zipTooManySkills",
  "skill.zip_too_big": "errors.skill.zipTooBig",
  "skill.invalid_name": "errors.skill.invalidName",
  "skill.invalid_description": "errors.skill.invalidDescription",
  "skill.too_large": "errors.skill.tooLarge",
  "skill.too_many_files": "errors.skill.tooManyFiles",
  "skill.repo_too_large": "errors.skill.repoTooLarge",
  "skill.link_too_large": "errors.skill.linkTooLarge",
  "skill.no_frontmatter": "errors.skill.noFrontmatter",
  "skill.body_too_long": "errors.skill.bodyTooLong",
  "skill.no_skill_md_zip": "errors.skill.noSkillMdZip",
  "skill.not_github_link": "errors.skill.notGithubLink",
  "skill.bad_zip": "errors.skill.badZip",
  "skill.connection_gone": "errors.skill.connectionGone",
  "skill.link_holds_several": "errors.skill.linkHoldsSeveral",
  "skill.link_renamed": "errors.skill.linkRenamed",
  "skill.no_link": "errors.skill.noLink",
  "skill.no_pending_update": "errors.skill.noPendingUpdate",
  "skill.picked_twice": "errors.skill.pickedTwice",
  "skill.draft_unavailable": "errors.skill.draftUnavailable",
  "skill.draft_no_ai": "errors.skill.draftNoAi",
  "skill.draft_plan_failed": "errors.skill.draftPlanFailed",
  "skill.draft_failed": "errors.skill.draftFailed",
  "skill.draft_empty": "errors.skill.draftEmpty",
  "skill.change_empty": "errors.skill.changeEmpty",
  "skill.changed_meanwhile": "errors.skill.changedMeanwhile",
  "skill.secret": "errors.skill.secret",
  "skill.permissions": "errors.skill.permissions",
  "handle.invalid": "errors.handle.invalid",
  "handle.taken": "errors.handle.taken",
  "handle.taken_by_agent": "errors.handle.takenByAgent",
  slug_taken: "errors.wiki.titleTaken",
  "wiki.title_characters": "errors.wiki.titleCharacters",
  "wiki.title_empty_slug": "errors.wiki.titleNoLetters",
  // With its sizes, `limitRefusalText` says it first: this line is for a refusal that names none.
  "message.too_long": "channel.tooLong.fix",
  // GIFs and stickers (ADR 0091): off in the workspace (or no GIF search on this server), a GIF gone, or the GIF
  // search not answering.
  "message.reply_not_found": "errors.replyGone",
  // Editing, deleting and bringing back a message (ADR 0336).
  "message.not_editable": "errors.said.messageFixed",
  "message.not_deletable": "errors.said.messageFixed",
  "message.waiting": "errors.said.messageWaiting",
  "message.erased": "errors.said.tooLateUndo",
  "message.forward_not_found": "errors.forwardGone",
  "message.forward_confidential": "errors.forwardConfidential",
  "message.forward_nothing": "errors.forwardNothing",
  "message.media_off": "errors.media.off",
  "message.media_not_found": "errors.media.notFound",
  "gifs.off": "errors.media.gifsOff",
  "gifs.unavailable": "errors.media.gifsUnavailable",
  // Boards and widgets (ADR 0135).
  "dashboard.not_found": "dashboards.errors.notFound",
  "dashboard.forbidden": "dashboards.errors.forbidden",
  "dashboard.home_fixed": "dashboards.errors.homeFixed",
  "dashboard.roles_required": "dashboards.errors.rolesRequired",
  "dashboard.role_unknown": "dashboards.errors.roleUnknown",
  "dashboard.title_required": "dashboards.errors.titleRequired",
  "dashboard.too_many": "dashboards.errors.tooMany",
  "dashboard.publish_forbidden": "dashboards.errors.publishForbidden",
  "dashboard.proposal_none": "dashboards.errors.proposalNone",
  "dashboard.proposal_not_yours": "dashboards.errors.proposalNotYours",
  "widget.not_found": "dashboards.errors.widgetNotFound",
  "widget.too_many": "dashboards.errors.widgetTooMany",
  "widget.scheduled_cap": "dashboards.errors.scheduledCap",
  "widget.agent_unreachable": "dashboards.errors.agentUnreachable",
  "widget.agent_archived": "dashboards.errors.agentArchived",
  "widget.block_not_found": "dashboards.errors.blockNotFound",
  "widget.not_agent_message": "dashboards.errors.notAgentMessage",
  "widget.prompt_required": "dashboards.errors.promptRequired",
  "widget.not_tested": "dashboards.errors.notTested",
  "widget.needs_ai": "dashboards.errors.needsAi",
  // Looks and a custom widget's presses (ADR 0324).
  "widget.invalid_look": "dashboards.errors.invalidLook",
  "widget.press_invalid": "dashboards.errors.pressInvalid",
  "widget.press_not_ready": "dashboards.errors.pressNotReady",
  // Worded with its wait by `knownErrorText` (`widgetWaitText`); this line only names its family.
  "widget.waiting": "widgets.wait.planUnknown",
  "widget.allow_changed": "dashboards.errors.allowChanged",
  // The Vault (ADR 0144): what a person typed, who may see or use an item, an import, a card's "Save to the Vault".
  "vault.invalid": "errors.vault.invalid",
  "vault.not_found": "errors.vault.notFound",
  "vault.title_required": "errors.vault.titleRequired",
  // `max`: the limit the field passed (characters, or bytes for a value).
  "vault.too_long": "errors.vault.tooLong",
  "vault.not_https": "errors.vault.notHttps",
  "vault.key_name_invalid": "errors.vault.keyNameInvalid",
  "vault.key_name_reserved": "errors.vault.keyNameReserved",
  "vault.key_name_taken": "errors.vault.keyNameTaken",
  "vault.certificate_password_name": "errors.vault.certificatePasswordName",
  "vault.certificate_type": "errors.vault.certificateType",
  "vault.certificate_too_large": "errors.vault.certificateTooLarge",
  "vault.contact_empty": "errors.vault.contactEmpty",
  "vault.team_needs_permission": "errors.vault.teamNeedsPermission",
  "vault.external_read_only": "errors.vault.externalReadOnly",
  "vault.changed_meanwhile": "errors.vault.changedMeanwhile",
  "vault.no_value": "errors.vault.noValue",
  "vault.missing": "errors.vault.missing",
  "vault.not_allowed": "errors.vault.notAllowed",
  "vault.too_many_items": "errors.vault.tooManyItems",
  "vault.audience_invalid": "errors.vault.audienceInvalid",
  "vault.agents_invalid": "errors.vault.agentsInvalid",
  "vault.too_many_agents": "errors.vault.tooManyAgents",
  "vault.too_many_roles": "errors.vault.tooManyRoles",
  "vault.too_many_people": "errors.vault.tooManyPeople",
  "vault.unknown_agent": "errors.vault.agentsInvalid",
  "vault.unknown_role": "errors.vault.audienceInvalid",
  "vault.csv_too_large": "errors.vault.csvTooLarge",
  "vault.csv_too_many_rows": "errors.vault.csvTooManyRows",
  "vault.csv_unrecognized": "errors.vault.csvUnrecognized",
  "vault.unreadable": "errors.vault.unreadable",
  "vault.too_many_keys": "vault.env.tooMany",
  "vault.request_not_delivered": "errors.vault.requestNotDelivered",
  "vault.request_not_savable": "errors.vault.requestNotSavable",
  "vault.source_unknown": "errors.vault.sourceUnknown",
  "vault.source_error": "errors.vault.sourceError",
  // A password manager's refusal (`VaultSourceError`), as `vault.source.<code>`.
  "vault.source.auth_failed": "errors.vault.source.authFailed",
  "vault.source.locked": "errors.vault.source.locked",
  "vault.source.many_vaults": "errors.vault.source.manyVaults",
  "vault.source.no_vault": "errors.vault.source.noVault",
  "vault.source.folder_missing": "errors.vault.source.folderMissing",
  "vault.source.not_found": "errors.vault.source.notFound",
  "vault.source.rate_limited": "errors.vault.source.rateLimited",
  "vault.source.unreachable": "errors.vault.source.unreachable",
  "vault.source.unsupported": "errors.vault.source.unsupported",
  "vault.source.invalid_input": "errors.vault.source.invalidInput",
  "account.login_not_found": "errors.said.gone",
  "device.not_found": "errors.said.gone",
  "account.not_found": "errors.said.gone",
  "account.invalid": "errors.said.gone",
  "action.not_found": "errors.said.gone",
  "action.target_gone": "errors.said.gone",
  "action_card.not_found": "errors.said.gone",
  "agent_proposal.not_found": "errors.said.gone",
  "approval_cover.not_found": "errors.said.gone",
  "database.not_found": "errors.said.gone",
  "first_agents.no_option": "errors.said.gone",
  "first_agents.not_found": "errors.said.gone",
  "first_delivery.no_agent": "errors.said.gone",
  "follow_up.not_found": "errors.said.gone",
  "message.not_found": "errors.said.gone",
  "mission.command_not_found": "errors.said.gone",
  "mission.delivery_item_not_found": "errors.said.gone",
  "mission.delivery_not_found": "errors.said.gone",
  "mission.join_not_found": "errors.said.gone",
  "mission.rule_not_found": "errors.said.gone",
  "pull.not_found": "errors.said.gone",
  "right_hand.not_found": "errors.said.gone",
  "routine.no_webhook": "errors.said.gone",
  "routine.run_not_found": "errors.said.gone",
  "routine.webhook_secret_invalid": "errors.said.input",
  "task.not_found": "errors.said.gone",
  "team_proposal.no_agent": "errors.said.gone",
  "team_proposal.not_found": "errors.said.gone",
  "upload.not_found": "errors.said.gone",
  "wiki.page_not_found": "errors.said.gone",
  "wiki.version_not_found": "errors.said.gone",
  "action.already_undone": "errors.said.alreadyDone",
  "device.request_not_found": "errors.said.alreadyDone",
  "action.not_undone": "errors.said.alreadyDone",
  "action_card.asked": "errors.said.alreadyDone",
  "action_card.decided": "errors.said.alreadyDone",
  // A card that names all it does (an invite's addresses, a key) is applied only by an app that words it.
  "action_card.update_app": "errors.rightHand.updateApp",
  "action_card.nobody_new": "errors.rightHand.nobodyNew",
  "agent_proposal.asked": "errors.said.alreadyDone",
  "approval.not_ahead": "errors.said.alreadyDone",
  "approval.not_cancelable": "errors.said.alreadyDone",
  "approval.not_waiting": "errors.said.alreadyDone",
  "browser.handoff_over": "errors.said.alreadyDone",
  "choices.answered": "errors.said.alreadyDone",
  "follow_up.not_pending": "errors.said.alreadyDone",
  "join.verified": "errors.said.alreadyDone",
  "message.already_sent": "errors.said.alreadyDone",
  "mission.already_participant": "errors.said.alreadyDone",
  "mission.delivery_decided": "errors.said.alreadyDone",
  "mission.join_decided": "errors.said.alreadyDone",
  "mission.review_decided": "errors.said.alreadyDone",
  "poll.closed": "errors.said.alreadyDone",
  "proposal.asked": "errors.said.alreadyDone",
  "proposal.decided": "errors.said.alreadyDone",
  "proposal.undone": "errors.said.alreadyDone",
  "proposal.changed": "errors.proposal.changed",
  "proposal.not_applied": "errors.proposal.notApplied",
  "proposal.not_undoable": "errors.proposal.notUndoable",
  "proposal.not_allowed": "errors.proposal.notAllowed",
  "right_hand.undone": "errors.said.alreadyDone",
  run_finished: "errors.said.alreadyDone",
  "secret.closed": "errors.said.alreadyDone",
  "team_week.done": "errors.said.alreadyDone",
  "upload.not_pending": "errors.said.alreadyDone",
  // What an invite card names (a role) moved since: the server rewrote the card, so a refresh shows it as it is.
  "action_card.changed": "errors.said.changed",
  "agent.mail_loss_changed": "errors.said.changed",
  // A card for several items, sent as one by an app that predates them.
  "secret.several": "errors.said.changed",
  "mission.plan_conflict": "errors.said.changed",
  "run.state_changed": "errors.said.changed",
  "action.changed_since": "errors.said.tooLateUndo",
  "action.expired": "errors.said.tooLateUndo",
  "action.not_undoable": "errors.said.tooLateUndo",
  "right_hand.changed_since": "errors.said.tooLateUndo",
  "right_hand.undo_expired": "errors.said.tooLateUndo",
  "approval_cover.ends_past": "errors.said.futureTime",
  "notifications.snooze_in_past": "errors.said.futureTime",
  "schedule.in_the_past": "errors.said.futureTime",
  "when.past": "errors.said.futureTime",
  "notifications.snooze_too_far": "errors.said.tooFar",
  "when.too_far": "errors.said.tooFar",
  "calendar.invalid_date": "errors.said.checkDate",
  "calendar.not_invited": "errors.said.notInvited",
  "notifications.bad_snooze": "errors.said.checkDate",
  "schedule.invalid_datetime": "errors.said.checkDate",
  "schedule.invalid_time": "errors.said.checkDate",
  "schedule.invalid_start": "errors.said.checkDate",
  "schedule.invalid_until": "errors.said.checkDate",
  "schedule.until_before_start": "errors.said.checkDate",
  "agent_group.not_member": "errors.said.notInWorkspace",
  "approval_cover.not_member": "errors.said.notInWorkspace",
  "account.invalid_email": "errors.said.validEmail",
  invalid_email: "errors.said.validEmail",
  "join.invalid_email": "errors.said.validEmail",
  "mail.invalid_address": "errors.said.validEmail",
  "mail.invalid_alias": "errors.said.validEmail",
  "mail.invalid_from": "errors.said.validEmail",
  "mail.invalid_rule": "errors.said.validEmail",
  // Agents' own email (ADR 0333): its settings opened after the server turned it off, and an entry of "who may write".
  "agent_mail.off": "errors.said.offHere",
  "agent_mail.rule": "errors.said.validEmail",
  "agent_mail.thread_not_found": "chat.consultPanel.missing",
  "agent_mail.still_held": "errors.agentEmail.stillHeld",
  "agent_mail.release_off": "errors.agentEmail.releaseOff",
  "agent_mail.held_gone": "errors.agentEmail.heldGone",
  "agent_mail.file_gone": "errors.agentEmail.fileGone",
  "agent_mail.file_held": "errors.agentEmail.fileHeld",
  "agent_mail.file_virus": "errors.agentEmail.fileVirus",
  "agent_mail.file_too_large": "errors.agentEmail.fileTooLarge",
  "agent_mail.service_down": "errors.agentEmail.serviceDown",
  // The workspace's own domain for its agents' email (ADR 0333).
  "agent_mail.no_domain": "errors.said.gone",
  "agent_mail.domain_invalid": "errors.emailDomain.invalid",
  "agent_mail.domain_taken": "errors.emailDomain.taken",
  "agent_mail.domain_has_email": "errors.emailDomain.hasEmail",
  "agent_mail.domain_exists": "errors.emailDomain.exists",
  "agent_mail.domain_not_ready": "errors.emailDomain.notReady",
  "agent_mail.domain_limit": "errors.emailDomain.limit",
  "database.too_many": "errors.said.tooMany",
  // Integration apps (ADR 0251): Settings › Integrations.
  "integration.too_many": "errors.said.tooMany",
  "integration.too_many_channels": "errors.said.tooMany",
  "integration.name_required": "errors.said.fillIn",
  "integration.not_found": "errors.said.gone",
  "integration.channel": "errors.said.gone",
  "endpoint.too_many_models": "errors.said.tooMany",
  "mail.too_many_addresses": "errors.said.tooMany",
  "mail.too_many_aliases": "errors.said.tooMany",
  "mail.too_many_folders": "errors.said.tooMany",
  "message.too_many_attachments": "errors.said.tooMany",
  "pins.limit": "errors.said.tooMany",
  "routine.too_many_actions": "errors.said.tooMany",
  token_limit: "errors.said.tooMany",
  "voice.limit": "voice.limit",
  // The voice route answers the engine's `voice.limit` as `voice_limit`.
  voice_limit: "voice.limit",
  "voice.plan": "voice.plan",
  "wiki.folder_depth": "errors.said.tooMany",
  "wiki.import_too_many": "errors.said.tooMany",
  "database.host_required": "errors.said.fillIn",
  "device.name_required": "errors.said.fillIn",
  "device.power_gone": "devices.power.gone",
  "device.power_busy": "devices.power.busy",
  "device.power_start_failed": "devices.power.startFailed",
  "device.power_stop_failed": "devices.power.stopFailed",
  "device.not_simulator": "devices.power.notSimulator",
  "database.password_required": "errors.said.fillIn",
  "database.user_required": "errors.said.fillIn",
  "endpoint.no_models": "errors.said.fillIn",
  "mail.hosts_required": "errors.said.fillIn",
  "mail.password_required": "errors.said.fillIn",
  "mission.delivery_note_required": "errors.said.fillIn",
  "reminder.text_required": "errors.said.fillIn",
  "routine.connector_inbox_invalid": "errors.said.fillIn",
  "routine.connector_not_found": "errors.said.fillIn",
  "routine.mail_account_not_found": "errors.said.fillIn",
  "routine.name_required": "errors.said.fillIn",
  "routine.once_needs_time": "errors.said.fillIn",
  "routine.prompt_required": "errors.said.fillIn",
  "routine.schedule_required": "errors.said.fillIn",
  "storage.credentials_required": "errors.said.fillIn",
  "wiki.folder_required": "errors.said.fillIn",
  "wiki.title_required": "errors.said.fillIn",
  "browser.bad_address": "errors.said.checkAddress",
  "database.port": "errors.said.checkAddress",
  "database.url": "errors.said.checkAddress",
  "url.credentials": "errors.said.checkAddress",
  "url.http_not_listed": "errors.said.httpNotListed",
  "url.https_required": "errors.said.checkAddress",
  "url.internal": "errors.said.privateNetwork",
  "url.invalid": "errors.said.checkAddress",
  "maestri.invalid_code": "coding.maestriInvalidCode",
  "maestri.untrusted": "coding.maestriUntrusted",
  "maestri.read_only": "coding.maestriReadOnly",
  "maestri.unsupported": "coding.maestriUnsupported",
  "maestri.unavailable": "coding.maestriUnavailable",
  "maestri.failed": "coding.maestriFailed",
  "url.not_found": "errors.said.hostNotFound",
  "database.too_long": "errors.said.tooLong",
  "device.description_too_long": "errors.said.tooLong",
  "right_hand_approvals.guidance": "errors.said.tooLong",
  "status.too_long": "errors.said.tooLong",
  "wiki.body_too_long": "errors.said.tooLong",
  "account.runner_old": "errors.said.updateComputerApp",
  "account.system": "brain.reasons.system",
  "machine.access_outdated": "errors.said.updateComputerApp",
  "machine.no_app": "machines.access.noApp",
  "machine.request_done": "machines.access.requestDone",
  "machine.request_not_found": "machines.access.requestDone",
  "agent.not_found": "errors.said.gone",
  "machine.cli_outdated": "errors.said.updateComputerApp",
  "machine.cli_not_fetched": "errors.said.cliNotFetched",
  "machine.outdated": "errors.said.updateComputerApp",
  "machine.updates_itself": "errors.said.computerUpdatesItself",
  "database.disabled": "errors.said.offHere",
  "mail.composio_disabled": "errors.said.offHere",
  "mail.imap_disabled": "errors.said.offHere",
  "secret.computer_changed": "errors.said.offHere",
  "voice.unavailable": "errors.said.offHere",
  "storage.unavailable": "errors.said.storageDown",
  "reminder.agent_not_here": "errors.said.notInConversation",
  "reminder.person_not_here": "errors.said.notInConversation",
  "account.begin_failed": "errors.said.accountStart",
  "account.in_use": "errors.said.accountInUse",
  "ai.still_missing": "errors.said.noAiYet",
  "summary.no_model": "errors.said.noSummaryAi",
  "summary.nothing": "errors.said.nothingToSumUp",
  "artifact.purged": "errors.said.filePurged",
  "block.secret": "errors.said.looksSecret",
  "block.spec": "errors.said.blockSpec",
  "browser.not_in_control": "errors.said.takeControl",
  "browser_profile.busy": "errors.said.profileBusy",
  "browser_profile.name_taken": "errors.said.nameTaken",
  "browser_profile.tool_off": "browser.profiles.toolOff",
  "browser_profile.unavailable": "browser.profiles.notOpened",
  "channel.delete_name": "errors.said.deleteName",
  "channel.dm_fixed": "errors.said.dmFixed",
  "channel.general": "errors.said.generalKept",
  "channel.general_rename": "errors.said.generalRename",
  "channel.general_stays": "errors.said.generalStays",
  "channel.lead_channel_only": "errors.said.leadChannelOnly",
  "channel.lead_not_member": "errors.said.leadNotMember",
  "channel.name_invalid": "errors.said.groupNameInvalid",
  "channel.overrides_max": "errors.said.overridesMax",
  "channel.permission_both": "errors.said.permissionBoth",
  "channel.person_unknown": "errors.said.personUnknown",
  "channel.roles_max": "errors.said.rolesMax",
  "channel.roles_private": "errors.said.rolesPrivate",
  "channel.roles_unknown": "errors.said.rolesUnknown",
  "connector.mcp_status": "errors.said.mcpUnreachable",
  "connector.mcp_unreachable": "errors.said.mcpUnreachable",
  "connector.not_approved": "errors.said.notApproved",
  "join.invited": "errors.said.alreadyInvited",
  "join.waiting": "errors.said.alreadyAsked",
  "mail.already_connected": "errors.said.mailboxConnected",
  "mail.send_without_asking_needs_recipients": "errors.said.sendNeedsRecipients",
  "mission.executor_unavailable": "errors.mission.executorUnavailable",
  "mission.tasks_live": "errors.said.missionLive",
  "org.create_refused": "errors.said.createRefused",
  "reminder.no_agent": "errors.said.noAgentToRemind",
  "routine.connector_agent_cannot_read": "errors.said.agentCantRead",
  "routine.connector_not_yours": "errors.said.connectionNotYours",
  "routine.mail_agent_cannot_read": "errors.said.agentCantRead",
  "schedule.never": "errors.said.neverHappens",
  sole_owner: "errors.said.soleOwner",
  "storage.test_first": "errors.said.testFirst",
  "voice.bad_duration": "errors.said.voiceLength",
  "voice.too_large": "errors.said.voiceLength",
  "upload.expired": "errors.said.sendAgain",
  // The feedback form (ADR 0160): a file that went before the feedback was sent, or too many waiting to be sent.
  "feedback.files_gone": "errors.feedback.filesGone",
  "feedback.files_pending": "errors.feedback.filesPending",
  "upload.sha_mismatch": "errors.said.sendAgain",
  "upload.closed": "errors.said.sendAgain",
  "upload.finishing": "errors.said.sendAgain",
  "upload.incomplete": "errors.said.sendAgain",
  "upload.no_such_part": "errors.said.sendAgain",
  "upload.part_size": "errors.said.sendAgain",
  "upload.too_many": "errors.said.tooManyUploads",
  gif_key_env: "errors.said.serverKey",
  jev_key_env: "errors.said.serverKey",
  "oauth.link_expired": "oauthReturn.expired",
  "oauth.link_used": "oauthReturn.used",
  "oauth.other_account": "oauthReturn.otherAccount",
  "github_app.not_visible": "githubApp.notVisible",
  "github_app.other_workspace": "githubApp.otherWorkspace",
  "github_app.installed_outside": "githubApp.installedOutside",
  "github_app.owner_required": "githubApp.requested",
  "github_app.owner_unknown": "githubApp.ownerUnknown",
  "github_app.misconfigured": "githubApp.misconfigured",
  "github_link.other_user": "githubApp.linkOtherUser",
  "github_link.undo_gone": "githubApp.undo.goneLead",
  "meeting_google.taken": "meetingGoogle.taken",
  "github_app.callback_missing": "githubApp.callback.missing",
  "sign_in.last": "signIns.last",
  github_app_env: "githubApp.server.line.env",
  // Installing a plugin on an agent (ADR 0280).
  "plugin.not_found": "plugins.error.not_found",
  "plugin.unknown": "plugins.error.not_found",
  "plugin.field_missing": "plugins.error.field_missing",
  "plugin.field_wrong": "plugins.error.field_wrong",
  "plugin.file_wrong": "plugins.error.file_wrong",
  "plugin.file_too_large": "plugins.error.file_too_large",
  "plugin.phone_wrong": "plugins.error.phone_wrong",
  "plugin.right_hand": "plugins.error.right_hand",
  "plugin.installed": "plugins.error.installed",
  "plugin.no_computers": "plugins.error.no_computers",
  "plugin.no_computer": "plugins.error.no_computer",
  "plugin.computer_offline": "plugins.error.computer_offline",
  "plugin.unsupported_os": "plugins.error.unsupported_os",
  "plugin.commands_off": "plugins.error.commands_off",
  "plugin.computer_update": "plugins.error.computer_update",
  "plugin.computer_taken": "plugins.error.computer_taken",
  "plugin.no_vault": "plugins.error.no_vault",
  "plugin.no_connectors": "plugins.error.no_connectors",
  "plugin.no_key_name": "plugins.error.failed",
  "plugin.telegram_taken": "plugins.error.telegram_taken",
  "plugin.token_refused": "plugins.error.token_refused",
  "plugin.configure_refused": "plugins.error.configure_refused",
  "plugin.keys_gone": "plugins.error.keys_gone",
  "plugin.not_waiting": "plugins.error.not_waiting",
} as const;

/** Better Auth's code when a blocked account tries to sign in (the server's `session.create.before` hook). */
export const ACCOUNT_BLOCKED = "ACCOUNT_BLOCKED";

/** Better Auth's code when an early-access link signs up another address than the one it was sent to. */
export const EARLY_ACCESS_OTHER_EMAIL = "EARLY_ACCESS_OTHER_EMAIL";

/**
 * Better Auth's refusal of a provider sign-in to an address whose password account isn't confirmed yet: it links none,
 * since whoever made that account may not own the address (mirrors apps/server auth.ts).
 */
export const ACCOUNT_NOT_LINKED = "account_not_linked";

/** Where a restriction on agentes.chat Cloud is contested. */
export const LEGAL_EMAIL = "legal@agentes.chat";

/** The reason agentes.chat Cloud's automatic hold is set with: it reads as the review line, never "on hold: review". */
const REVIEW_REASON = "review";

/**
 * Mirror of what agentes.chat Cloud's automatic hold names, as `review.<category>`: the review line says it. Any other
 * category reads as plain `review`.
 */
const REVIEW_FLAGGED = ["phishing_impersonation", "account_takeover", "fraud", "illegal_content"] as const;

/** The category a `review.<category>` reason names when the apps know it (`standing.cloud.reviewWhat`), else undefined. */
export const reviewFlaggedOf = (reason: string) =>
  REVIEW_FLAGGED.find((category) => reason === `${REVIEW_REASON}.${category}`);

/**
 * Reasons agentes.chat Cloud sets that rest on no Terms section, so nothing to contest: the automatic hold has a line
 * of its own, and `ended` holds a workspace whose plan ended, a billing matter.
 */
const UNCONTESTED: ReadonlySet<string> = new Set([REVIEW_REASON, "ended"]);

/**
 * What the server says of a restriction besides its code: the reason the workspace is told, and on agentes.chat
 * Cloud `cloud` (`"true"` in a run's values, which are text) with a held agent's or a blocked account's kind.
 */
export interface RestrictionFacts {
  reason?: unknown;
  kind?: unknown;
  cloud?: unknown;
}

/**
 * A restriction in the person's words, the one place the apps pick it: a workspace on hold, suspended or being
 * deleted, all its agents paused by an admin and a held agent (the API's `org.paused`, `org.suspended`, `org.deleting`,
 * `org.agents_paused` and `agent.paused`, or a run's `run.org_paused`…), a refused workspace (`org.create_refused`), a
 * blocked account (`ACCOUNT_BLOCKED`) and a file's ended public link (`drive.link_ended`). On agentes.chat Cloud the line
 * of its kind, with the Terms section and how to contest it. Elsewhere the words it always had. Null for any other code.
 */
export function restrictionLine(
  t: TFunction,
  code: string | null | undefined,
  facts?: RestrictionFacts | null,
): string | null {
  const cloud = facts?.cloud === true || facts?.cloud === "true";
  const reason = typeof facts?.reason === "string" ? facts.reason.trim() : "";
  const kind = facts?.kind;
  const email = { email: LEGAL_EMAIL };
  const contested = (line: string) =>
    cloud && !UNCONTESTED.has(reason) ? `${endSentence(line)} ${t("standing.cloud.contest", email)}` : line;
  switch (code?.startsWith("run.") ? code.slice(4).replace("_", ".") : code) {
    case "org.paused": {
      // A billing hold (ADR 0079) is said in words of its own, never as the reason.
      const billing = billingHoldOf({ state: "hold", reason });
      if (billing) return t(`standing.billing.${billing}`);
      const flagged = reviewFlaggedOf(reason);
      if (cloud && flagged)
        return t("standing.cloud.reviewFor", { ...email, what: t(`standing.cloud.reviewWhat.${flagged}`) });
      if (cloud && (reason === REVIEW_REASON || reason.startsWith(`${REVIEW_REASON}.`)))
        return t("standing.cloud.review", email);
      return reason ? contested(t("standing.onHold", { reason })) : t("standing.paused");
    }
    // The workspace's own switch, never the operator's: nothing to contest.
    case "org.agents_paused":
      return t("standing.agentsPaused");
    case "org.suspended":
      return reason ? contested(t("standing.suspendedFor", { reason })) : t("standing.suspended");
    case "org.deleting":
      return t("errors.org.deleting");
    case "agent.paused":
      if (cloud && kind === "network") return t("standing.cloud.agentNetwork", email);
      if (cloud && kind === "operator") return t("standing.cloud.agentOperator", email);
      return t("standing.agentPaused");
    case "drive.link_ended":
      return reason ? contested(t("publicLink.ended", { reason })) : t("publicLink.unavailable");
    case "org.create_refused":
      return cloud ? t("standing.cloud.createRefused", email) : t("standing.createRefused");
    case ACCOUNT_BLOCKED:
      if (cloud && kind === "abuse") return t("standing.cloud.blockedAbuse", email);
      if (cloud && kind === "legal") return t("standing.cloud.blockedLegal", email);
      return contested(t("auth.accountBlocked"));
    default:
      return null;
  }
}

/** The hold banner's line: the reason when the workspace is told one, else what a refused run says. Null unless on hold. */
export function holdText(t: TFunction, standing: OrgStanding | null | undefined): string | null {
  if (standing?.state !== "hold") return null;
  return restrictionLine(t, "org.paused", standing);
}

/** The suspended screen's line: why, when the workspace is told, else that it is closed for now. */
export function suspendedText(t: TFunction, standing: Pick<OrgStanding, "reason" | "cloud"> | null | undefined) {
  const told = standing?.reason ? restrictionLine(t, "org.suspended", standing) : null;
  return told ?? t("standing.screen.text");
}

/**
 * Where a workspace on hold or suspended asks for help: the server's address (`SUPPORT_EMAIL`), else "ask the
 * people who run this server" (`support.ask`). On the Cloud nobody else runs it, so without an address, nothing.
 * Nothing either until `auth-config` answers.
 */
export function supportLineOf(
  config: Pick<AuthConfig, "supportEmail" | "workspaceComputer"> | undefined,
): { email: string } | "ask" | null {
  if (!config) return null;
  if (config.supportEmail) return { email: config.supportEmail };
  return config.workspaceComputer ? null : "ask";
}

/** "Continuar" refused: these say why (anything else is a plain "couldn't continue"). */
export const CONTINUE_ERRORS: ReadonlySet<string> = new Set([
  "run.not_continuable",
  "run.agent_busy",
  "run.continue_forbidden",
]);

/** A thrown thing's own words, for an error screen's details: an Error's message, anything else as text. */
export const errorWords = (error: unknown) => (error instanceof Error ? error.message : String(error ?? ""));

export const errorCode = (error: unknown) => (error instanceof ApiError ? error.code : undefined);

/**
 * Where Sua conta › E-mail says why a new address was refused, web and phone: under the address (`email.same`,
 * `email.held`, `email.taken`), under the code (`reauth.code_*`), else on its own. A code that went out a moment ago
 * (`reauth.code_wait`) is no refusal: the code's countdown says it.
 */
export function emailChangeRefusal(error: unknown): "address" | "code" | "wait" | "other" | null {
  const code = errorCode(error);
  if (!error) return null;
  if (code === "reauth.code_wait") return "wait";
  if (code === "email.same" || code === "email.held" || code === "email.taken") return "address";
  return code?.startsWith("reauth.code") ? "code" : "other";
}

/**
 * What the proxy in front answers while the server restarts, is down or too slow: Caddy's 502, 503 and 504, and
 * Cloudflare's 520 to 527 and 530 (as apps/web/public/unavailable.html reads them). The server's own errors carry a
 * code of theirs (its 503 for a computer's error does).
 */
const UNREACHABLE = new Set([502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530]);

/** No answer from the server itself, only from the proxy in front of it: it may be back in a moment. */
export const serverUnreachable = (error: unknown) =>
  error instanceof ApiError && UNREACHABLE.has(error.status) && error.code === `http_${error.status}`;

/** Why the server refused a message of mine, kept on its failed row (`Message.sendFailure`). */
export interface SendFailure {
  status: number;
  code: string;
  message: string;
  params?: Record<string, unknown>;
}

/** What to keep of a failed send, to say why on its row later: the server's refusal, or nothing for any other failure. */
export const sendFailureOf = (error: unknown): SendFailure | undefined =>
  error instanceof ApiError
    ? {
        status: error.status,
        code: error.code,
        message: error.message,
        ...(error.params ? { params: error.params } : {}),
      }
    : undefined;

/** A failed message's line: "Não enviada." and the refusal kept on it in the person's words, else that something went wrong. */
export const sendFailureText = (t: TFunction, failure: SendFailure | undefined, locale?: string): string =>
  t("channel.notSentWhy", {
    why: failure
      ? errorText(t, new ApiError(failure.status, failure.code, failure.message, failure.params), locale)
      : t("channel.notSentUnknown"),
  });

/** Sending the same text again can't work: it has to change first. */
export const sendNeedsEdit = (failure: SendFailure | undefined) => failure?.code === "message.too_long";

/**
 * A message that failed to go out with no answer at all (`fetch` throws a `TypeError`: no network), or only the
 * proxy's while the server restarts: it waits for the connection instead of failing. The server refusing it, or a
 * bug, fails it.
 */
export const sendWaits = (error: unknown) => error instanceof TypeError || serverUnreachable(error);

/**
 * A message, a recording or a file the server failed to take on its side (a 5xx of its own, a timeout, too many at
 * once): worth sending again by itself in a moment, with the same `clientId`, which the server writes once. A limit or
 * a refusal (`voice_limit`, `voice.plan`, a 4xx) isn't, nor the proxy's answer while the server restarts: that one
 * waits for the connection (`sendWaits`). The phone's voice upload reads statuses the same way (`uploadVerdict` in
 * apps/mobile/src/features/voice/logic.ts).
 */
export const sendRetries = (error: unknown) =>
  error instanceof ApiError &&
  !serverUnreachable(error) &&
  (error.status === 408 || error.status >= 500 || error.code === "rate_limited");

/** Tries a send the server failed on its side gets by itself after the first (`withServerTries`). */
export const SEND_SERVER_TRIES = 3;

/** The wait before each of those tries: a moment, then longer, as the server may need a few seconds to come back. */
const SEND_RETRY_MS = [1_000, 3_000, 8_000];

/** The longest a send waits for its next try, whatever `Retry-After` asked: past it the person decides. */
const SEND_RETRY_MAX_MS = 15_000;

/** How long before try `attempt` (from 0) of a send the server failed: the wait it asked for (`Retry-After`), or ours. */
export const sendRetryDelay = (attempt: number, error: unknown) =>
  Math.min(
    (error instanceof ApiError ? error.retryAfterMs : undefined) ??
      SEND_RETRY_MS[Math.min(attempt, SEND_RETRY_MS.length - 1)] ??
      SEND_RETRY_MAX_MS,
    SEND_RETRY_MAX_MS,
  );

/** Between tries of a send: `attempt` from 0, and the failure that asked for it. */
export type SendRetryWait = (attempt: number, error: unknown) => Promise<void>;

const sendRetryWait: SendRetryWait = (attempt, error) =>
  new Promise((done) => setTimeout(done, sendRetryDelay(attempt, error)));

/**
 * `send`, tried again by itself when the server failed on its side (`sendRetries`): up to `SEND_SERVER_TRIES` more
 * times, each after `wait` (`sendRetryDelay` unless given). Anything else, and the last of those failures, is thrown as
 * it came: no answer at all waits for the connection instead (`sendWaits`), a refusal is the person's to see.
 */
export async function withServerTries<T>(send: () => Promise<T>, wait: SendRetryWait = sendRetryWait): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      if (attempt >= SEND_SERVER_TRIES || !sendRetries(error)) throw error;
      await wait(attempt, error);
    }
  }
}

/**
 * `promise`, or a `NetworkError` once `ms` pass with no answer: a request a dead connection holds (after a sleep, a
 * proxy that went quiet) never settles on its own, and what waits on it would wait forever.
 */
export function answerWithin<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NetworkError(new Error(`no answer in ${ms} ms`))), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** No answer from the server: none at all (`NetworkError`), or only the proxy's while it restarts or is down. */
export const noAnswer = (error: unknown) => error instanceof NetworkError || serverUnreachable(error);

/**
 * A throw that is the network's: `fetch` reached no server (`NetworkError`, React Native's "Network request failed").
 * The phone's global `fetch` is Expo's, which throws a plain `Error` "fetch failed: …" for any native request failure
 * (offline, unreachable, TLS, cancelled), not a `TypeError`.
 */
export const networkThrow = (error: unknown) =>
  error instanceof NetworkError ||
  (error instanceof TypeError && /network|fetch/i.test(error.message)) ||
  (error instanceof Error && error.message.startsWith("fetch failed: "));

/**
 * A failure of the device's own, worth its error report: not an answer of the server's (it reports its own failures),
 * not the network's, and not a request stopped on purpose or by its timer.
 */
export const deviceFailure = (error: unknown) =>
  !(error instanceof ApiError) &&
  !networkThrow(error) &&
  !(error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError"));

/**
 * A known server code in the person's language, and any other limit (a 429, or `rate_limited`) as "too many tries",
 * since the server says those in English. Null for anything else (the caller keeps its own words). `locale`
 * writes the sizes a limit's refusal names.
 */
export function knownErrorText(t: TFunction, error: unknown, locale = "en"): string | null {
  if (!(error instanceof ApiError)) return null;
  const restriction = restrictionLine(t, error.code, error.params);
  if (restriction) return restriction;
  const limit = limitRefusalText(t, locale, error.code, error.params);
  if (limit) return limit;
  const refused = refusalText(t, error.code, error.params);
  if (refused) return refused;
  // An agent that doesn't answer this person (`audienceError`): whom it answers, by name.
  if (
    (error.code === "audience.only" || error.code === "audience.nobody") &&
    typeof error.params?.agentName === "string"
  ) {
    const g = agentGrammar(error.params.agentName);
    const names = Array.isArray(error.params.names)
      ? error.params.names.filter((n): n is string => typeof n === "string")
      : [];
    return names.length > 0
      ? t("audience.notice.only", { ...g, names: joinNames(names, t) })
      : t("audience.notice.nobody", g);
  }
  // The person who connected the mailbox is gone or unnamed: no blank name in the sentence.
  if (error.code === "mail.owner_only" && !error.params?.ownerName)
    return t("errors.mail.ownerOnlyUnknown", error.params);
  // Everyone else in the workspaces that keep the account is an outside collaborator, who can't own one (ADR 0191).
  if (error.code === "sole_owner" && error.params?.onlyOutside === true) return t("errors.said.soleOwnerOutside");
  if (error.code === "device.power_tool_missing")
    return t(error.params?.platform === "ios" ? "devices.power.toolMissingIos" : "devices.power.toolMissingAndroid", {
      computer: error.params?.computer ?? "",
    });
  if (error.code === "browser_profile.unavailable")
    return t("browser.profiles.notOpened", { machine: error.params?.machineName ?? "" });
  // `provider`: the provider whose key is missing, when the server could name it.
  if (error.code === "missing_credential" && typeof error.params?.provider === "string")
    return t("agentPage.activity.errors.missing_credential", error.params);
  // A widget's run waits (Update now, Resolve): what for, and when it picks up, on the reader's clock.
  if (error.code === "widget.waiting") {
    const wait = widgetWaitOf(error.params);
    const name = typeof error.params?.agentName === "string" ? error.params.agentName : "";
    return wait ? widgetWaitText(t, locale, wait, name) : t("widgets.wait.planUnknown", { name });
  }
  // The server's limit, in the unit it reads best in ("10 GB").
  if (error.code === "artifact.file_too_large") {
    const maxMb = error.params?.maxMb;
    const max = typeof maxMb === "number" ? maxMb * 1024 * 1024 : MAX_UPLOAD_BYTES;
    return t("errors.artifact.fileTooLarge", { max: formatBytes(locale, max) });
  }
  // Own keys only: a code from an address (`/login?error=toString`) names no line of Object's.
  const key = Object.hasOwn(KNOWN, error.code) ? KNOWN[error.code as keyof typeof KNOWN] : undefined;
  if (key) return t(key, { max: MAX_UPLOAD_MB, ...error.params });
  if (error.code.startsWith("wiki.git_")) return t("wiki.gitSync.syncFailed");
  // The server's validator refused a field: its English is for developers, never shown in any language.
  const issue = error.code === "invalid_request" ? error.params?.issue : undefined;
  if (typeof issue === "string")
    return t(
      Object.hasOwn(FIELD_ISSUES, issue) ? FIELD_ISSUES[issue as keyof typeof FIELD_ISSUES] : "errors.said.input",
    );
  return error.status === 429 || error.code === "rate_limited" ? t("common.tooMany") : null;
}

/**
 * A new sign-in for another device refused for the hourly cap (Open on another device, the phone's Sign in on a
 * computer): when one can be made again, in whole minutes from `Retry-After`. Null for any other failure.
 */
export function deviceSignInLimitText(t: TFunction, error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== 429) return null;
  return t("openOnPhone.tooMany", { count: Math.max(1, Math.ceil((error.retryAfterMs ?? 3600_000) / 60_000)) });
}

/** The kind of field a validation failure names (`params.issue`, apps/server http/errors.ts), by its words. */
const FIELD_ISSUES = {
  too_long: "errors.said.tooLong",
  too_many: "errors.said.tooMany",
  missing: "errors.said.fillIn",
} as const;

/** The app has its own line for this server code. */
export const hasWordsFor = (code: string) => Object.hasOwn(KNOWN, code);

/** The server knows no session for this request (401): only signing in again helps. */
export const sessionEnded = (error: unknown) => error instanceof ApiError && error.status === 401;

/** What the request named isn't there anymore (deleted, archived, or never this person's to see): trying again won't help. */
export const isGone = (error: unknown) => error instanceof ApiError && (error.status === 404 || error.status === 410);

/**
 * `knownErrorText` for the person an invitation is for: a full workspace says whom to tell, never its numbers,
 * which are for its admins.
 */
export const invitedErrorText = (t: TFunction, error: unknown, locale?: string): string | null =>
  errorCode(error) === "org.members_full" ? t("errors.org.membersFull") : knownErrorText(t, error, locale);

/**
 * An AI account's sign-in its computer couldn't start: the server's reason when the app has words for it, the
 * computer's own refusal (`machine.<code>`) by its kind, anything else that the computer didn't answer.
 */
export const loginStartErrorText = (t: TFunction, error: unknown, computer: string): string =>
  knownErrorText(t, error) ??
  (errorCode(error)?.startsWith("machine.")
    ? errorText(t, error)
    : t("agentPage.work.brain.add.startFailed", { computer }));

/**
 * The device says it has no network: a browser's `navigator.onLine`. React Native has none, so the phone says the
 * server is out of reach instead.
 */
const deviceOffline = () => (globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine === false;

/** No answer at all, in the person's words: offline, or the server out of reach. */
const noAnswerText = (t: TFunction) => t(deviceOffline() ? "common.offline" : "common.unreachable");

/**
 * The words of a refusal the app has no line for: in English, the server's own (written for people) for a 4xx and for
 * a computer's own refusal (its 503 `machine.<code>`); in any other language a plain line by what kind of refusal it
 * is, never English mid-screen. Something gone reads the plain line in every language: the server's "Agent not found"
 * says neither why nor what to do. Any other 5xx (a runner's `machine.internal` too) is for the log, and the person
 * reads that it failed on our side.
 */
function untranslatedText(t: TFunction, error: ApiError): string {
  const told = error.status < 500 || (error.code.startsWith("machine.") && error.code !== "machine.internal");
  if (!told || !error.message) return t("common.ourSide");
  if (isGone(error)) return t("errors.said.gone");
  if (readsEnglish(t)) return error.message;
  // An agent's card (`cardRefusal`): the person filled nothing in there.
  if (error.code === "card.not_applicable") return t("errors.said.card");
  if (error.status >= 500) return t("errors.said.computer");
  return t(error.status === 409 ? "errors.said.conflict" : "errors.said.input");
}

/** The language the person's words come from is English: a plain `t` with no details is one a test made. */
function readsEnglish(t: TFunction) {
  const line = (t as unknown as (key: string, o: object) => string | { usedLng?: string })("common.close", {
    returnDetails: true,
  });
  return typeof line === "string" || !line.usedLng || line.usedLng.startsWith("en");
}

/**
 * A 403 in the person's words: a code the app knows, else that they can't do this, never the server's sentence (a
 * code with a why worth saying gets a line in `KNOWN`). Never "ask an admin": the person may be one, and the refusal
 * may not be about their role.
 */
export const forbiddenText = (t: TFunction, error: ApiError, locale?: string): string =>
  knownErrorText(t, error, locale) ?? t("common.notAllowed");

/** A password sign-in past its account's tries (apps/server auth.ts `TOO_MANY_PASSWORD_TRIES`). */
export const TOO_MANY_PASSWORD_TRIES = "TOO_MANY_PASSWORD_TRIES";

/**
 * Too many password tries on this account: when to try again, in whole minutes from the refusal's `retryIn` (its
 * `Retry-After`, in seconds). Null for any other refusal.
 */
export function passwordTriesText(t: TFunction, refusal: { code?: string | null; retryIn?: number }): string | null {
  if (refusal.code !== TOO_MANY_PASSWORD_TRIES) return null;
  return t("auth.passwordTries", { count: Math.max(1, Math.ceil((refusal.retryIn ?? 15 * 60) / 60)) });
}

/** A typed sign-in code past its tries (apps/server auth.ts `TOO_MANY_CODE_TRIES`). */
export const TOO_MANY_CODE_TRIES = "TOO_MANY_CODE_TRIES";
/** A sign-in code that expired, was used or never existed (apps/server auth.ts `SIGN_IN_CODE_INVALID`). */
export const SIGN_IN_CODE_INVALID = "SIGN_IN_CODE_INVALID";

/** A typed sign-in code refused ("Have a code?"): what happened and the one way on. */
export function signInCodeErrorText(
  t: TFunction,
  refusal: { status: number; code?: string; message: string; retryIn?: number } & RestrictionFacts,
): string {
  if (refusal.code === TOO_MANY_CODE_TRIES)
    return t("auth.code.tries", { count: Math.max(1, Math.ceil((refusal.retryIn ?? 15 * 60) / 60)) });
  if (refusal.code === SIGN_IN_CODE_INVALID || refusal.status === 401) return t("auth.code.invalid");
  return authErrorText(t, refusal);
}

/**
 * A code emailed for signing in refused (apps/server auth.ts `emailCodeSignIn`): a wrong, expired or spent code, or too
 * many codes, in their own words rather than the general "too many tries". Null for any other refusal.
 */
export function emailCodeRefusalText(t: TFunction, refusal: { status: number; code?: string | null }): string | null {
  if (!refusal.code?.startsWith("reauth.code")) return null;
  return knownErrorText(t, new ApiError(refusal.status, refusal.code, ""));
}

/**
 * A sign-in, sign-up or reset Better Auth refused (`{ status, code, message }`, a block's kind on agentes.chat Cloud)
 * in the person's words: too many tries, a blocked account and the bot check by their codes, no answer (status 0, or
 * only the proxy's), else `untranslatedText`.
 */
export function authErrorText(
  t: TFunction,
  refusal: { status: number; code?: string; message: string; retryIn?: number } & RestrictionFacts,
): string {
  const tries = passwordTriesText(t, refusal);
  if (tries) return tries;
  if (refusal.status === 429) return t("auth.tooManyTries");
  if (refusal.status === 0) return noAnswerText(t);
  const { kind, cloud } = refusal;
  const error = new ApiError(refusal.status, refusal.code ?? `http_${refusal.status}`, refusal.message, {
    kind,
    cloud,
  });
  return knownErrorText(t, error) ?? (noAnswer(error) ? noAnswerText(t) : untranslatedText(t, error));
}

type ProviderRefusal = "cancelled" | "linked" | "noEmail" | "expired" | "server" | "other";

/** Better Auth's codes for a provider sign-in that didn't finish (`/login?error=`), by what the person can do. */
const PROVIDER_REFUSALS: Record<string, ProviderRefusal> = {
  access_denied: "cancelled",
  account_not_linked: "linked",
  unable_to_link_account: "linked",
  account_already_linked_to_different_user: "linked",
  email_does_not_match: "linked",
  email_not_found: "noEmail",
  email_not_verified: "noEmail",
  state_mismatch: "expired",
  state_not_found: "expired",
  invalid_code: "expired",
  no_code: "expired",
  please_restart_the_process: "expired",
  invalid_callback_request: "expired",
  nonce_binding_missing: "expired",
  issuer_mismatch: "expired",
  issuer_missing: "expired",
  server_error: "server",
  internal_server_error: "server",
  unable_to_get_user_info: "server",
  oauth_provider_not_found: "server",
  no_callback_url: "server",
};

/**
 * A provider sign-in the server refused (its code on `/login?error=`), in the person's words, or null for a code the
 * apps don't know. `emails`: the server sends email, so an unconfirmed account can be confirmed (else only its password
 * signs in).
 */
export function providerRefusalText(t: TFunction, code: string, emails: boolean): string | null {
  if (code === ACCOUNT_NOT_LINKED && !emails) return t("auth.unconfirmedNoEmail");
  return knownErrorText(t, new ApiError(403, code, ""));
}

/** A provider sign-in that didn't finish: a code the apps know, else Better Auth's by what the person can do. */
export function signInRefusalText(t: TFunction, code: string, emails: boolean): string {
  const known = providerRefusalText(t, code, emails);
  if (known) return known;
  const refusal: ProviderRefusal = (Object.hasOwn(PROVIDER_REFUSALS, code) && PROVIDER_REFUSALS[code]) || "other";
  return t(`auth.refused.${refusal}`);
}

/**
 * Why a provider's return didn't connect: the code the server's callback sends back (`?connector_error=`,
 * `?github_app_error=`), or the API's own code when the app finished it (the desktop app's window).
 */
const OAUTH_RETURNS = {
  cancelled: "oauthReturn.cancelled",
  // The provider's own word for it (OAuth's `error=access_denied`), as Better Auth and the phone's answer carry it.
  access_denied: "oauthReturn.cancelled",
  expired: "oauthReturn.expired",
  "oauth.link_expired": "oauthReturn.expired",
  used: "oauthReturn.used",
  "oauth.link_used": "oauthReturn.used",
  other_account: "oauthReturn.otherAccount",
  "oauth.other_account": "oauthReturn.otherAccount",
  not_allowed: "common.notAllowed",
  forbidden: "common.notAllowed",
  not_visible: "githubApp.notVisible",
  "github_app.not_visible": "githubApp.notVisible",
  other_workspace: "githubApp.otherWorkspace",
  "github_app.other_workspace": "githubApp.otherWorkspace",
  installed_outside: "githubApp.installedOutside",
  "github_app.installed_outside": "githubApp.installedOutside",
  owner_required: "githubApp.requested",
  "github_app.owner_required": "githubApp.requested",
  owner_unknown: "githubApp.ownerUnknown",
  "github_app.owner_unknown": "githubApp.ownerUnknown",
  "github_app.misconfigured": "githubApp.misconfigured",
  requested: "githubApp.requested",
  other_user: "githubApp.linkOtherUser",
  "github_link.other_user": "githubApp.linkOtherUser",
  "meeting_google.taken": "meetingGoogle.taken",
  callback: "githubApp.callback.missing",
  // Better Auth's own codes, back from linking a provider in Sua conta.
  account_already_linked_to_different_user: "githubApp.linkOtherUser",
  email_does_not_match: "signIns.emailMismatch",
} as const;

/**
 * A provider's return called off at the provider, by the person or by the provider with nothing changed: our callbacks'
 * `cancelled`, OAuth's own `access_denied`. News, never an error: the page or sheet comes back as it was.
 */
export const cancelledReturn = (code: string | null | undefined) => code === "cancelled" || code === "access_denied";

/**
 * A provider's return that didn't connect, by its code, in the person's words (any other code: it failed). `params`:
 * what the code names (`connector.misconfigured`, its `provider`).
 */
export const oauthReturnText = (t: TFunction, code: string, params?: Record<string, unknown>): string => {
  if (Object.hasOwn(OAUTH_RETURNS, code)) return t(OAUTH_RETURNS[code as keyof typeof OAUTH_RETURNS]);
  // A connector account's own refusal comes as its full code (`connector.other_account`).
  if (code.startsWith("connector.") && Object.hasOwn(KNOWN, code)) return t(KNOWN[code as keyof typeof KNOWN], params);
  return t("oauthReturn.failed");
};

/**
 * A key the provider refused on its test call, as a dialog says it: why, the provider's words where ours don't name the
 * cause, and the page that fixes it.
 */
export function keyRefusal(t: TFunction, error: unknown): { text: string; href: string; site: string } | null {
  if (!(error instanceof ApiError) || !KEY_REFUSALS.has(error.code ?? "")) return null;
  const { provider = "", said = "" } = (error.params ?? {}) as { provider?: string; said?: string };
  const maker = providerOf(provider);
  const site = (error.code === "provider_key_no_credit" ? maker?.credit : undefined) ?? maker?.site;
  const why = errorText(t, error);
  return {
    text:
      said && error.code !== "provider_key_no_credit"
        ? `${endSentence(why)} ${t("settings.keySaid", { provider, said })}`
        : why,
    href: site ? `https://${site}` : "",
    site: site?.split("/")[0] ?? "",
  };
}

const KEY_REFUSALS = new Set(["provider_key_invalid", "provider_key_no_credit", "provider_key_denied"]);

/**
 * A password manager's refusal to connect (`vault.source.<code>`, ADR 0144) in that source's own words when the app
 * has them (`vault.source.<kind>.error.<code>`: 1Password's token, its one vault), else as `errorText` says it.
 */
export function vaultConnectRefusal(t: TFunction, kind: string, error: unknown, locale?: string): string {
  const code = errorCode(error)?.match(/^vault\.source\.(\w+)$/)?.[1];
  const say = t as unknown as (key: string, options: Record<string, unknown>) => string;
  return (code && say(`vault.source.${kind}.error.${code}`, { defaultValue: "" })) || errorText(t, error, locale);
}

/**
 * A failed request in the person's words: a code the app knows, a request too big, a refusal, no answer (offline or
 * the server out of reach), else `untranslatedText`. Never a raw error's own words ("Failed to fetch", "Bad Gateway").
 * `maxMb`: the most the caller's request may carry, said when the server or a proxy before it refuses its size.
 */
export function errorText(t: TFunction, error: unknown, locale?: string, { maxMb }: { maxMb?: number } = {}): string {
  if (error instanceof ApiError) {
    const known = knownErrorText(t, error, locale);
    if (known) return known;
    if (error.status === 413) return maxMb ? t("errors.tooLargeMax", { max: maxMb }) : t("errors.tooLarge");
    if (error.status === 403) return forbiddenText(t, error, locale);
  }
  if (noAnswer(error)) return noAnswerText(t);
  return error instanceof ApiError ? untranslatedText(t, error) : t("common.unknownError");
}

/** A failed save: the server's reason when it answered, else "couldn't save, try again" (never "unknown error"). */
export const saveErrorText = (t: TFunction, error: unknown): string =>
  error instanceof ApiError ? errorText(t, error) : t("agentPage.work.failed");

const KEY_FAILURES = new Set([
  "run.missing_credential",
  "run.credential_revoked",
  "run.credential_unreadable",
  "run.credential_wrong_provider",
  "run.provider_account",
  "run.provider_no_credit",
  "run.provider_invalid_key",
  "run.provider_no_access",
]);

/**
 * A reply whose agent opened a picture or PDF its AI reads as text only through its connection (`meta.filesTextOnly`):
 * its fix is another AI, like a failed run's.
 */
export const FILES_TEXT_ONLY = "run.files_text_only";

export const filesTextOnlyOf = (meta: Record<string, unknown> | null | undefined) =>
  meta?.filesTextOnly === true ? FILES_TEXT_ONLY : null;

/** Failures another model fixes: one gone, a text-only connection, and a model that wrote no words when asked. */
const CHANGE_MODEL_FAILURES = new Set([
  "run.model_unlisted",
  "run.provider_model_unavailable",
  FILES_TEXT_ONLY,
  "run.empty_reply",
  "run.empty_reply_limit",
]);

/**
 * A plan sign-in its provider refused (a Gemini, ChatGPT or Claude plan on a computer): the provider's own page and
 * another account fix it, never an API key.
 */
export const PLAN_NO_ACCESS = "run.provider_plan_no_access";

/** The provider's page a refused plan sign-in names (`params.link`, only the provider's own sites), else null. */
export const planLinkOf = (failure: { code?: string | null; params?: Record<string, unknown> } | undefined) => {
  const link = failure?.code === PLAN_NO_ACCESS ? failure.params?.link : undefined;
  return typeof link === "string" && link.startsWith("https://") ? link : null;
};

/**
 * The one thing to do about a failed run, by its code, for someone who can: another key (`keys`: who manages them),
 * another model, another account or fewer tools (the agent's owner or who manages agents). Null when nothing fixes it
 * or it's someone else's to do.
 */
export function failedRunFix(
  code: string | null | undefined,
  who: { keys: boolean; admin: boolean; owner: boolean },
  params?: Record<string, unknown>,
): "useKey" | "changeModel" | "changeAccount" | "chooseTools" | null {
  if (CHANGE_MODEL_FAILURES.has(code ?? "") || params?.why === "small_context")
    return who.admin || who.owner ? "changeModel" : null;
  // Its AI refused even the tools left after the rest moved behind tool search: fewer connectors or tools fix it.
  if (code === "run.provider_too_many_tools") return who.admin || who.owner ? "chooseTools" : null;
  if (code === "run.account_missing" || code === "run.plan_not_shared" || code === PLAN_NO_ACCESS)
    return who.admin || who.owner ? "changeAccount" : null;
  return code && KEY_FAILURES.has(code) && who.keys ? "useKey" : null;
}

/** The screen of "Quem pensa" a model or account fix opens on. */
export const FIX_BRAIN_SCREEN = { changeModel: "model", changeAccount: "switch" } as const;

/**
 * A failed run's reason in the reader's words, from the server's code (`run.stuck`, `run.computer_failed`): null for
 * an unknown code or a plain `run.failed`, whose own text is all there is.
 */
export function runErrorText(t: TFunction, code: string | null | undefined, params?: Record<string, unknown>) {
  const key = code?.replace(/^run\./, "");
  if (!key || key === "failed") return null;
  const say = t as unknown as (key: string, options: Record<string, unknown>) => string;
  // `no_ai` with why it had nothing to think with, where that has a line of its own (a guard's stop is no missing AI);
  // `provider_said` with the cause its words name.
  const why = typeof params?.why === "string" ? params.why : "";
  const own = why ? say(`agentPage.activity.errors.${key}_${why}`, { ...params, defaultValue: "" }) : "";
  return own || say(`agentPage.activity.errors.${key}`, { ...params, defaultValue: "" }) || null;
}

/**
 * A failed run's stored text when it can stand as its reason: never a bare code (`unsupported`, `not_allowed`), which
 * says nothing to a person; null then, and the line says only that it couldn't answer.
 */
export const runErrorWords = (error: string | null | undefined): string | null =>
  error && !/^[a-z][a-z0-9]*(?:[_.][a-z0-9]+)*$/.test(error.trim()) ? error : null;

/**
 * A failed run as one line for the conversation: a restriction in its words, a computer that stayed busy, else
 * "couldn't answer" with the reason going on as part of the sentence. Null when no reason has words.
 */
export function runFailureLine(
  t: TFunction,
  agent: string,
  failure: { code?: string | null; params?: Record<string, unknown> },
  locale?: string,
): string | null {
  const refusal = restrictionLine(t, failure.code, failure.params);
  if (refusal) return t("channel.runRefused", { agent, reason: refusal });
  if (failure.code === "run.computer_busy") return t("channel.runBusy", { agent });
  // A refused plan's words carry the provider's link, which goes on its own button: the line says the short reason.
  const say = t as unknown as (key: string, options: Record<string, unknown>) => string;
  const short =
    failure.code === PLAN_NO_ACCESS
      ? say("receipts.why.provider_plan_no_access", { ...failure.params, defaultValue: "" })
      : "";
  const why = short || runErrorText(t, failure.code, failure.params);
  return why ? t("channel.runFailed", { agent, reason: lowerFirst(why.replace(/\.$/, ""), locale) }) : null;
}

/**
 * A failed run on the line under the message it answers, in two parts: who couldn't answer (the line says it in the
 * failure's color) and why, in a few words. The line's actions are the fix ("Change model", "Try again"), so `why`
 * takes the short reason (`receipts.why`) where there is one, never the long one's "choose another model". `why` is
 * null when no reason has words.
 */
export function runFailureParts(
  t: TFunction,
  agent: string,
  failure: { code?: string | null; params?: Record<string, unknown> } | undefined,
  locale?: string,
): { lead: string; why: string | null } {
  const refusal = failure ? restrictionLine(t, failure.code, failure.params) : null;
  const key = failure?.code?.replace(/^run\./, "");
  const say = t as unknown as (key: string, options: Record<string, unknown>) => string;
  const short = key ? say(`receipts.why.${key}`, { ...failure?.params, defaultValue: "" }) : "";
  const why = refusal ?? (short || (failure ? runErrorText(t, failure.code, failure.params) : null));
  if (!why) return { lead: t("receipts.failedWho", { agent }), why: null };
  return {
    lead: t(refusal ? "receipts.refusedWhy" : "receipts.failedWhy", { agent }),
    why: lowerFirst(why.replace(/\.$/, ""), locale),
  };
}
