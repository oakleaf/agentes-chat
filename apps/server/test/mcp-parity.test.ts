import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { connectApp, mcp } from "./ai-apps";
import { browser, createTestServer, seedOrg, signUp, type TestServer } from "./harness";

/**
 * MCP parity (ADR 0119 addendum on parity): every change the web app's API makes is a tool action on `/mcp`, with the
 * person's own permission, or it is on APP_ONLY with the reason it stays in the app. A new write route fails here
 * until it is one or the other.
 *
 * Keys are a route's method and path as Hono lists it, with a workspace's routes written after
 * `/api/app/organizations/:orgId` and every other one in full.
 */

const ORG = "/api/app/organizations/:orgId";
const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Each write route and the tool (and action) that does the same. */
const COVERED: Record<string, string> = {
  // add_memory
  "POST /context-items": "add_memory",
  // agent_access
  "PUT /agents/:agentId/browser-profile": "agent_access.browser_profile",
  "PUT /agents/:agentId/browser": "agent_access.browser_sites",
  "PUT /agents/:agentId/computer/target": "agent_access.computer_target",
  "PUT /agents/:agentId/access": "agent_access.connections",
  "PUT /agents/:agentId/mail/:accountId": "agent_access.mailbox",
  "PUT /agents/:agentId/merge-repositories": "agent_access.merge_repositories",
  "PUT /agents/:agentId/computer/own-mcp": "agent_access.own_mcp",
  "POST /plugins": "agent_access.plugin_install",
  "DELETE /plugins/:pluginId": "agent_access.plugin_remove",
  "DELETE /connectors/:connectionId/agents/:agentId": "agent_access.remove_connection",
  "DELETE /agents/:agentId/secrets/:name": "agent_access.remove_secret",
  "PUT /agents/:agentId/repositories": "agent_access.repositories",
  "PUT /agents/:agentId/scopes": "agent_access.connections",
  // agent_lifecycle
  "DELETE /agents/:agentId": "agent_lifecycle.archive",
  "POST /agents/:agentId/archive": "agent_lifecycle.archive",
  "POST /agents/:agentId/usage-queue/cancel": "agent_lifecycle.cancel_usage_queue",
  "POST /agents/:agentId/usage-queue/retry": "agent_lifecycle.retry_usage_queue",
  "PATCH /agents/:agentId/setup": "agent_lifecycle.close_setup",
  "POST /runs/:runId/continue": "agent_lifecycle.continue_run",
  "POST /agent-setup": "agent_lifecycle.copy_setup",
  "POST /agent-proposals/:messageId/create": "agent_lifecycle.create_from_proposal",
  "POST /team-proposals/:messageId/create": "agent_lifecycle.create_team",
  "POST /agent-proposals/:messageId/deny": "agent_lifecycle.deny_proposal",
  "POST /agent-groups": "agent_lifecycle.department_create",
  "DELETE /agent-groups/:groupId": "agent_lifecycle.department_delete",
  "PATCH /agent-groups/:groupId": "agent_lifecycle.department_rename",
  "POST /agent-groups/:groupId/merge": "agent_lifecycle.department_merge",
  "DELETE /context-items/:itemId": "agent_lifecycle.memory_delete",
  "PATCH /context-items/:itemId": "agent_lifecycle.memory_edit",
  "PATCH /memories/:memoryId": "agent_lifecycle.memory_edit",
  "PUT /agents/:agentId/notebook": "agent_lifecycle.notebook",
  "POST /agents/:agentId/duplicate": "agent_lifecycle.duplicate",
  "PUT /agent-lines": "agent_lifecycle.reports_to",
  "POST /agents/:agentId/setup/:step": "agent_lifecycle.setup_step",
  "POST /runs/:runId/cancel": "agent_lifecycle.stop_run",
  "POST /agents/:agentId/unarchive": "agent_lifecycle.unarchive",
  "POST /team-proposals/:messageId/undo": "agent_lifecycle.undo_team",
  "POST /team-templates/:templateId/use": "agent_lifecycle.use_team_template",
  // approvals
  "POST /action-cards/:messageId/:decision": "approvals.action_card",
  "POST /questions/:questionId/answer": "approvals.answer_question",
  "POST /approvals/:approvalId/approve": "approvals.approve",
  "POST /approvals/decide": "approvals.approve",
  "POST /admin-asks": "approvals.ask_admins",
  "POST /talk-asks": "approvals.ask_to_talk",
  "POST /talk-asks/:askId/decide": "approvals.decide_talk",
  "POST /questions/:questionId/dismiss": "approvals.dismiss_question",
  "DELETE /approval-covers/:userId": "approvals.end_cover",
  "POST /actions/:actionId/redo": "approvals.redo_action",
  "POST /approvals/:approvalId/refuse": "approvals.refuse",
  "DELETE /agents/:agentId/approval-rules/:ruleId": "approvals.remove_rule",
  "PUT /me/right-hand-approvals": "approvals.right_hand",
  "POST /approvals/:approvalId/run-now": "approvals.run_now",
  "PUT /me/approval-cover": "approvals.set_cover",
  "POST /questions/:questionId/location": "approvals.share_location",
  "POST /actions/:actionId/undo": "approvals.undo_action",
  "POST /messages/:messageId/actions/undo": "approvals.undo_message_actions",
  "POST /right-hand-decisions/:decisionId/undo": "approvals.undo_right_hand",
  "POST /approvals/:approvalId/cancel": "approvals.withdraw",
  "PUT /approvals-level": "approvals.workspace_level",
  // channel_members
  "POST /channels/:channelId/members": "channel_members.add",
  "PATCH /channels/:channelId/members/agents/:agentId": "channel_members.auto_reply_on",
  "DELETE /channels/:channelId/members/agents/:agentId": "channel_members.remove",
  "DELETE /channels/:channelId/members/people/:userId": "channel_members.remove",
  // chat_actions
  "POST /choices/:artifactId/answer": "chat_actions.answer",
  "POST /messages/:messageId/correction": "chat_actions.correct",
  "POST /channels/:channelId/join": "chat_actions.join",
  "POST /artifacts/:artifactId/keep": "chat_actions.keep_block",
  "POST /channels/:channelId/leave": "chat_actions.leave",
  "POST /channels/:channelId/read": "chat_actions.mark_read",
  "DELETE /channels/:channelId/read": "chat_actions.mark_unread",
  "PUT /channels/:channelId/mute": "chat_actions.mute",
  "POST /channels/:channelId/pins/:messageId": "chat_actions.pin",
  "POST /messages/:messageId/reactions": "chat_actions.react",
  "POST /artifacts/:artifactId/reply": "chat_actions.reply_block",
  "POST /threads": "chat_actions.thread_create",
  "PUT /threads/:threadId/follow": "chat_actions.thread_follow",
  "POST /threads/:threadId/read": "chat_actions.thread_read",
  "PATCH /threads/:threadId": "chat_actions.thread_rename",
  "DELETE /threads/:threadId": "chat_actions.thread_undo",
  "DELETE /threads/:threadId/follow": "chat_actions.thread_unfollow",
  "DELETE /channels/:channelId/mute": "chat_actions.unmute",
  "DELETE /channels/:channelId/pins/:messageId": "chat_actions.unpin",
  "DELETE /messages/:messageId/reactions": "chat_actions.unreact",
  "PUT /polls/:artifactId/vote": "chat_actions.vote",
  // computers
  "DELETE /machines/:machineId/account-logins/:loginId": "computers.account_cancel",
  "POST /machines/:machineId/accounts/:accountId/use-signed-in": "computers.account_keep",
  "POST /machines/:machineId/account-logins": "computers.account_login",
  "DELETE /machines/:machineId/accounts/:accountId": "computers.account_remove",
  "PATCH /machines/:machineId/accounts/:accountId": "computers.account_rename",
  "POST /machines/:machineId/accounts/:accountId/retry": "computers.account_retry",
  "POST /ai-accounts/refresh": "computers.accounts_refresh",
  "POST /machines/:machineId/access/allow": "computers.allow_tool",
  "POST /devices/requests/:requestId/approve": "computers.approve_join",
  "POST /machines/:machineId/access/pick": "computers.ask_folder",
  "POST /machines/:machineId/cli-install/ask": "computers.ask_install",
  "POST /machines/:machineId/access/ask": "computers.ask_tool",
  "POST /machines/:machineId/clis/check": "computers.check_clis",
  "POST /machines/device/:userCode/confirm": "computers.confirm_code",
  "POST /devices/connect-links": "computers.connect_link",
  "PUT /agents/:agentId/databases/:connectionId": "computers.db_agent",
  "POST /databases": "computers.db_connect",
  "DELETE /databases/:connectionId": "computers.db_disconnect",
  "PATCH /databases/:connectionId": "computers.db_update",
  "POST /devices/access-requests/:requestId/decide": "computers.decide_device_access",
  "POST /api/app/machines/device/:userCode/deny": "computers.deny_code",
  "POST /devices/requests/:requestId/deny": "computers.deny_join",
  "PATCH /devices/computers/:machineId": "computers.device_edit",
  "POST /runs/:runId/device-wait": "computers.device_wait",
  "PUT /devices/help": "computers.devices_help",
  "POST /machines/:machineId/clis/:cli/fetch": "computers.fetch_cli",
  "POST /machines/:machineId/cli-install": "computers.install_cli",
  "POST /machines/:machineId/move-agents": "computers.move_agents",
  "POST /machines/:machineId/pause": "computers.pause",
  "PATCH /devices/phones/:phoneId": "computers.phone_edit",
  "DELETE /devices/phones/:phoneId": "computers.phone_forget",
  "POST /devices/phones/:phoneId/power": "computers.phone_power",
  "POST /devices/phones/:phoneId/stop": "computers.phone_stop",
  "PUT /ai-accounts/:accountId/credits": "computers.plan_credits",
  "PUT /machines/:machineId/own-credits": "computers.plan_credits",
  "PUT /ai-accounts/key-fallback": "computers.plan_key_fallback",
  "PUT /ai-accounts/:accountId/order": "computers.plan_order",
  "PUT /ai-accounts/:accountId/permissions": "computers.plan_permissions",
  "POST /ai-accounts/:accountId/release": "computers.plan_release",
  "PUT /ai-accounts/:accountId/serves": "computers.plan_serves",
  "POST /ai-accounts/:accountId/take-back": "computers.plan_take_back",
  "POST /agent-proxies/from-card": "computers.proxy_from_card",
  "DELETE /agent-proxies": "computers.proxy_remove",
  "PUT /agent-proxies": "computers.proxy_set",
  "POST /agent-proxies/test": "computers.proxy_test",
  "POST /machines/:machineId/access/reduce": "computers.reduce_access",
  "POST /machines/:machineId/access/requests/:requestId/refuse": "computers.refuse_folder",
  "DELETE /devices/computers/:machineId": "computers.remove",
  "DELETE /machines/:machineId": "computers.remove",
  "PATCH /machines/:machineId": "computers.rename",
  "POST /machines/:machineId/resume": "computers.resume",
  "PUT /me/right-hand-place": "computers.right_hand_place",
  "PUT /sandbox-settings": "computers.sandbox_settings",
  "DELETE /agents/:agentId/holds/:holdId": "computers.stop_hold",
  "DELETE /machines/:machineId/cli-install": "computers.stop_install",
  "POST /machines/host": "computers.use_host",
  // connect
  "POST /connectors": "connect.api_key",
  "POST /connectors/custom": "connect.custom_mcp",
  "DELETE /connectors/:connectionId": "connect.disconnect",
  "DELETE /connectors/custom/:serverId": "connect.disconnect",
  "POST /integration-apps": "connect.integration_create",
  "DELETE /integration-apps/:appId": "connect.integration_delete",
  "PATCH /integration-apps/:appId": "connect.integration_edit",
  "DELETE /integration-apps/:appId/token": "connect.integration_revoke_token",
  "POST /integration-apps/:appId/webhook-secret": "connect.integration_secret",
  "POST /integration-apps/:appId/token": "connect.integration_token",
  "DELETE /mail/accounts/:accountId": "connect.mailbox_disconnect",
  "PATCH /mail/accounts/:accountId": "connect.mailbox_edit",
  "POST /mail/accounts/imap": "connect.mailbox_imap",
  "POST /mail/accounts/composio": "connect.mailbox_start",
  "DELETE /connector-oauth-clients": "connect.oauth_client_remove",
  "PUT /connector-oauth-clients": "connect.oauth_client_set",
  "POST /connectors/:connector/oauth/start": "connect.oauth_start",
  "POST /connectors/presets/:presetId/connect": "connect.preset",
  "POST /browser-profiles": "connect.profile_create",
  "DELETE /browser-profiles/:profileId": "connect.profile_delete",
  "PATCH /browser-profiles/:profileId": "connect.profile_edit",
  "POST /agents/:agentId/browser-profile/request": "connect.profile_request",
  "POST /connectors/custom/:serverId/refresh": "connect.refresh",
  "PATCH /connectors/:connectionId": "connect.rename",
  // connector_tools
  "POST /connectors/custom/:serverId/accept-suggestion": "connector_tools.accept_suggestion",
  "PUT /connectors/custom/:serverId/tools": "connector_tools.set",
  // create_agent
  "POST /agents": "create_agent",
  // create_channel
  "POST /channels": "create_channel",
  // create_routine
  "POST /routines": "create_routine",
  // create_skill
  "POST /skills": "create_skill",
  // create_wiki_page
  "POST /wiki/pages": "create_wiki_page",
  // delete_wiki_page
  "DELETE /wiki/pages/:slug": "delete_wiki_page",
  // inbox
  "PUT /me/avatar": "inbox.avatar",
  "DELETE /me/avatar": "inbox.avatar_remove",
  "POST /notifications/:notificationId/done": "inbox.done",
  "POST /notifications/done-all": "inbox.done_all",
  "PATCH /api/app/me": "inbox.locale",
  "PUT /notification-prefs": "inbox.pref",
  "PATCH /me": "inbox.profile",
  "POST /notifications/:notificationId/read": "inbox.read",
  "POST /notifications/read-all": "inbox.read_all",
  "POST /notifications/:notificationId/snooze": "inbox.snooze",
  "PUT /me/status": "inbox.status",
  "PUT /team-week": "inbox.team_week",
  "POST /team-week/:messageId": "inbox.team_week_act",
  // knowledge
  "POST /blocks/:artifactId/draw": "knowledge.block_draw",
  "PUT /blocks/:artifactId/state": "knowledge.block_state",
  "PUT /artifacts/:artifactId/access": "knowledge.file_access",
  "POST /artifacts/:artifactId/conversation": "knowledge.file_conversation",
  "POST /artifacts": "knowledge.file_create",
  "DELETE /artifacts/:artifactId": "knowledge.file_delete",
  "POST /artifacts/move": "knowledge.file_move",
  "DELETE /artifacts-trash/:artifactId": "knowledge.file_purge",
  "PATCH /artifacts/:artifactId": "knowledge.file_rename",
  "POST /artifacts/:artifactId/restore": "knowledge.file_restore",
  "PUT /artifacts/:artifactId/sharing": "knowledge.file_sharing",
  "POST /artifacts/files": "knowledge.file_upload",
  "POST /artifacts/:artifactId/files": "knowledge.file_version",
  "POST /artifacts/:artifactId/versions": "knowledge.file_version",
  "POST /drive-folders": "knowledge.folder_create",
  "DELETE /drive-folders/:folderId": "knowledge.folder_delete",
  "PATCH /drive-folders/:folderId": "knowledge.folder_update",
  "POST /artifacts/:artifactId/live/ask": "knowledge.live_ask_agent",
  "POST /live-files": "knowledge.live_create",
  "POST /artifacts/:artifactId/live/duplicate": "knowledge.live_duplicate",
  "POST /artifacts/:artifactId/open-as": "knowledge.live_from_office",
  "POST /artifacts/:artifactId/live/rename": "knowledge.live_rename",
  "POST /messages/:messageId/resolve": "knowledge.live_resolve_comment",
  "POST /artifacts/:artifactId/live/restore": "knowledge.live_restore_version",
  "POST /artifacts/:artifactId/live/versions": "knowledge.live_save_version",
  "DELETE /skills/:skillId": "knowledge.skill_delete",
  "PATCH /skills/:skillId": "knowledge.skill_edit",
  "POST /skills/import": "knowledge.skill_import",
  "POST /skills/:skillId/restore": "knowledge.skill_restore",
  "POST /skills/:skillId/revert": "knowledge.skill_revert",
  "PUT /skill-settings": "knowledge.skill_settings",
  "POST /skills/:skillId/reimport": "knowledge.skill_source",
  "POST /skills/:skillId/update": "knowledge.skill_source",
  "POST /skills/:skillId/update/approve": "knowledge.skill_source",
  "POST /skills/:skillId/update/dismiss": "knowledge.skill_source",
  "POST /skills/:skillId/update/reopen": "knowledge.skill_source",
  "POST /skills/:skillId/update/undo": "knowledge.skill_source",
  "PUT /wiki/bulk/agents": "knowledge.wiki_agents",
  "POST /wiki/pages/:slug/append": "knowledge.wiki_append_message",
  "PUT /wiki/pages/:slug/audience": "knowledge.wiki_audience",
  "POST /wiki/trash/restore": "knowledge.wiki_bulk_restore",
  "POST /wiki/bulk/delete": "knowledge.wiki_bulk_trash",
  "POST /wiki/pages/:slug/context": "knowledge.wiki_context",
  "PUT /wiki/folder-audience": "knowledge.wiki_folder_audience",
  "POST /wiki/import": "knowledge.wiki_import",
  "POST /wiki/pages/:slug/lock": "knowledge.wiki_lock",
  "POST /wiki/pages/:slug/move": "knowledge.wiki_move",
  "POST /wiki/pages/:slug/pin": "knowledge.wiki_pin",
  "POST /wiki/trash/purge": "knowledge.wiki_purge",
  "POST /wiki/pages/:slug/rename": "knowledge.wiki_rename",
  "POST /wiki/pages/:slug/restore": "knowledge.wiki_restore",
  "POST /wiki/save": "knowledge.wiki_save_message",
  // read_routines
  "POST /routines/describe-rule": "read_routines",
  "POST /routines/parse-rule": "read_routines",
  "POST /routines/parse-schedule": "read_routines",
  // routine_webhook
  "POST /routines/:routineId/hook/address": "routine_webhook.new_address",
  "POST /routines/:routineId/hook/secret": "routine_webhook.new_secret",
  "DELETE /routines/:routineId/hook/secret": "routine_webhook.remove_secret",
  "POST /routines/:routineId/hook/test": "routine_webhook.test",
  // send_message
  "POST /channels/:channelId/messages": "send_message",
  "POST /dms": "send_message",
  // update_agent
  "PATCH /agents/:agentId": "update_agent",
  "PATCH /agents/:agentId/email/settings": "update_agent",
  "PUT /agents/:agentId/brain": "update_agent",
  "PUT /agents/:agentId/channels": "update_agent",
  "PUT /agents/:agentId/group": "update_agent",
  "PUT /agents/:agentId/learns-skills": "update_agent",
  "PUT /agents/:agentId/skills": "update_agent",
  // update_channel
  "DELETE /channels/:channelId": "update_channel.archive",
  "POST /channels/:channelId/delete": "update_channel.delete",
  "POST /channels/:channelId/duplicate": "update_channel.duplicate",
  "PATCH /channels/:channelId": "update_channel.edit",
  "PUT /channels/:channelId/place": "update_channel.place",
  "PUT /channels/:channelId/permissions": "update_channel.set_exception",
  "POST /channels/:channelId/unarchive": "update_channel.unarchive",
  // update_routine
  "POST /routines/:routineId/continue": "update_routine.continue",
  "DELETE /routines/:routineId": "update_routine.delete",
  "POST /routines/:routineId/duplicate": "update_routine.duplicate",
  "PATCH /routines/:routineId": "update_routine.edit",
  "POST /routines/:routineId/run": "update_routine.run_now",
  "POST /routines/:routineId/stop": "update_routine.stop",
  "POST /routines/:routineId/take-over": "update_routine.take_over",
  // update_skill
  "PUT /skills/:skillId/text": "update_skill",
  // update_wiki_page
  "PUT /wiki/pages/:slug": "update_wiki_page",
  // work
  "POST /issues/:issueId/ask-agent": "work.ask_agent",
  "PUT /issues/:issueId/audience": "work.audience",
  "DELETE /reminders/:reminderId": "work.cancel_reminder",
  "PUT /issues/:issueId/criteria/:criterionId": "work.check_criterion",
  "POST /calendar/events": "work.event_create",
  "DELETE /calendar/events/:eventId": "work.event_delete",
  "PATCH /calendar/events/:eventId": "work.event_update",
  "POST /calendar/events/:eventId/rsvp": "work.event_respond",
  "POST /calendar/proposals/:proposalId/confirm": "work.event_confirm",
  "POST /calendar/proposals/:proposalId/dismiss": "work.event_dismiss",
  "POST /issue-columns": "work.column_create",
  "DELETE /issue-columns/:columnId": "work.column_delete",
  "PATCH /issue-columns/:columnId": "work.column_update",
  "POST /issues/:issueId/comments": "work.comment",
  "POST /issues": "work.create",
  "DELETE /issues/:issueId": "work.delete",
  "POST /messages/:messageId/issue": "work.from_message",
  "POST /issues/:issueId/conversation": "work.open_conversation",
  "POST /issue-projects": "work.project_create",
  "DELETE /issue-projects/:projectId": "work.project_delete",
  "PATCH /issue-projects/:projectId": "work.project_update",
  "POST /reminders": "work.remind",
  "POST /issues/:issueId/share": "work.share",
  "PATCH /issues/:issueId": "work.update",
  // workspace_admin
  "PUT /accent": "workspace_admin.accent",
  "POST /email/domain": "workspace_admin.email_domain",
  "POST /email/domain/check": "workspace_admin.email_domain",
  "PATCH /email/domain": "workspace_admin.email_domain",
  "DELETE /email/domain": "workspace_admin.email_domain",
  "POST /billing-link": "workspace_admin.billing_link",
  "DELETE /join-requests/:requestId": "workspace_admin.cancel_suggestion",
  "POST /task-manager/continue": "workspace_admin.continue_paused",
  "POST /credentials": "workspace_admin.credential_add",
  "POST /credentials/:credentialId/check": "workspace_admin.credential_check",
  "POST /credentials/:credentialId/make-default": "workspace_admin.credential_default",
  "DELETE /credentials/:credentialId": "workspace_admin.credential_revoke",
  "POST /credentials/:credentialId/rotate": "workspace_admin.credential_rotate",
  "POST /invitations": "workspace_admin.invite",
  "POST /invitations/batch": "workspace_admin.invite_batch",
  "POST /invitations/:invitationId/resend": "workspace_admin.invite_resend",
  "DELETE /invitations/:invitationId": "workspace_admin.invite_revoke",
  "PATCH /invitations/:invitationId": "workspace_admin.invite_update",
  "POST /join-requests/:requestId/approve": "workspace_admin.join_approve",
  "POST /join-requests/:requestId/deny": "workspace_admin.join_deny",
  "PUT /usage/limits": "workspace_admin.limits",
  "POST /invite-links": "workspace_admin.link_create",
  "DELETE /invite-links/:linkId": "workspace_admin.link_off",
  "POST /invite-links/:linkId/renew": "workspace_admin.link_renew",
  "PATCH /invite-links/:linkId": "workspace_admin.link_update",
  "PUT /logo": "workspace_admin.logo",
  "DELETE /members/:userId": "workspace_admin.member_remove",
  "PATCH /members/:userId": "workspace_admin.member_role",
  "PUT /members/:userId/roles": "workspace_admin.member_roles",
  "PATCH /email": "workspace_admin.email_settings",
  "PATCH /onboarding": "workspace_admin.onboarding",
  "PATCH /": "workspace_admin.organization",
  "POST /members/:userId/password-link": "workspace_admin.password_link",
  "POST /usage/people/:userId/raise": "workspace_admin.raise",
  "POST /api/app/referrals-link": "workspace_admin.referrals_link",
  "POST /usage/people/:userId/refuse": "workspace_admin.refuse",
  "DELETE /logo": "workspace_admin.remove_logo",
  "POST /usage/limits/request": "workspace_admin.request_more",
  "POST /roles": "workspace_admin.role_create",
  "DELETE /roles/:roleId": "workspace_admin.role_delete",
  "PATCH /roles/:roleId": "workspace_admin.role_update",
  "PUT /roles/order": "workspace_admin.roles_order",
  "PUT /permissions/:row": "workspace_admin.row_holders",
  "PATCH /settings": "workspace_admin.settings",
  "POST /storage/migrate": "workspace_admin.storage_migrate",
  "PUT /storage": "workspace_admin.storage_save",
  "POST /storage/test": "workspace_admin.storage_test",
  "POST /join-requests/suggest": "workspace_admin.suggest",
  "PUT /vault/items/bulk/access": "workspace_admin.vault_bulk_access",
  "POST /vault/items/bulk/delete": "workspace_admin.vault_bulk_delete",
  "POST /vault/items": "workspace_admin.vault_create",
  "DELETE /vault/items/:itemId": "workspace_admin.vault_delete",
  "POST /vault/import": "workspace_admin.vault_import",
  "POST /vault/keys": "workspace_admin.vault_keys",
  "POST /vault/items/:itemId/move": "workspace_admin.vault_move",
  "POST /vault/connections": "workspace_admin.vault_source_connect",
  "DELETE /vault/connections/:connectionId": "workspace_admin.vault_source_delete",
  "POST /vault/connections/:connectionId/sync": "workspace_admin.vault_source_sync",
  "PATCH /vault/connections/:connectionId": "workspace_admin.vault_source_update",
  "PATCH /vault/items/:itemId": "workspace_admin.vault_update",
};

const AGENT_PACKAGES = "only the sender can decide on the package in Lodi's preview (ADR 0301)";
const ANALYTICS = "the person's consent to the app's own analytics, given in the app";
const APPS_AND_TOKENS = "an app could mint itself more access or outlive its revocation";
const APPROVED_AHEAD =
  "an app approves for good what an agent asked for; before anything was asked, that is the person's own press in the app";
const AT_THE_DEVICE = "needs the person at the screen or the device";
const WORK_DESTINATION = "the requester chooses where work continues on the progress card in chat (ADR 0121)";
const WORKSPACE_SWITCH = "the workspace's own CAPTCHA switch and cancellation controls, not a general agent action";
const AGENTS_PAUSE =
  "an admin's own switch over every agent, pressed in the task manager: no program or agent stops or starts them all (ADR 0340)";
const BILLING = "payment and plan changes stay on the billing pages; workspace_admin billing_link opens them";
const CODING =
  "a connected coding app can read a task, but choosing a destination and directly steering its sessions stay in chat (ADR 0320)";
const EDITOR_HELP =
  "the editor's own help while typing: agentes.chat's model drafts, or links are checked as they are typed; an app writes the text itself and saves it with the same tools";
const EMAIL_CODE = "needs a code sent by email to the person";
const AGENT_MAILBOX =
  "what a person has read of an agent's email, and Spam: an email held there is looked at and let out by a person in the app, never by a program (ADR 0333)";
const FIRST_AGENTS =
  "the person picks the first agents their AI proposed in the app (ADR 0264); propose_first_agents sends the options";
const IDENTITY = "proves who the person is: an app acting as them proves nothing";
const INSTALL_LEVEL = "install-level settings of a self-hosted server, outside any workspace grant";
const MEASUREMENT = "a measurement the app makes of a file it shows";
const NOT_MEMBER = "before membership there is no grant to act with";
const NO_OP = "no-op or system route";
const OTHER_WORKSPACE = "makes another workspace, outside the grant's one";
const PHONE_ONLY = "phone-only";
const PREVIEW = "the dialog's own preview before saving; the save refuses with the same words";
const PROVIDER_CONSENT = "the provider's own consent page; the MCP returns the start link";
const PUBLIC_LINK = "a person must confirm and manage public Drive access in the app (ADR 0300)";
const SCREENS = "state of the app's own screens";
const SEALED = "the secret is sealed in the person's browser";
const OWN_SUMMARY = "an AI app reads the conversation (read_conversation) and sums it up itself";
const WIKI_GIT_SYNC =
  "a manager controls publication to the repository and reviews competing versions in the app (ADR 0319)";
const GAP_AGENT_STEPS = "not in the MCP yet: these agent proposal, memory and run steps";
const GAP_BROWSER = "not in the MCP yet: starting, restarting or stopping an agent's browser";
const GAP_CODE_SESSIONS = "not in the MCP yet: code sessions";
const GAP_DASHBOARDS = "not in the MCP yet: dashboards and their widgets";
const GAP_ENDPOINTS = "not in the MCP yet: a custom endpoint's model list and its copies";
const GAP_FEEDBACK = "not in the MCP yet: feedback to agentes.chat";
const GAP_IMPORTS = "not in the MCP yet: imports from other tools";
const GAP_MESSAGE_STEPS =
  "not in the MCP yet: edit, delete and restore, answer-now, follow-up cancel and GitHub answers on a message";
const GAP_MISSIONS = "not in the MCP yet: missions";
const GAP_PROPOSALS = "not in the MCP yet: memory and autonomy proposals";
const GAP_STEP = "not in the MCP yet: this step";
const GAP_THREADS = "not in the MCP yet: thread archive, close, move, reopen and return";
const GAP_WEBHOOKS = "not in the MCP yet: incoming webhooks (GitHub, Sentry)";

/** Write routes that stay in the app, with why. The `GAP_` ones are owed: the next tool actions to add. */
const APP_ONLY: Record<string, string> = {
  // Read with the person's own sign-in, on the map they look at: never an agent's or an AI app's to ask for.
  "POST /brain-pages/read": "a brain page the person opens on a run's map",
  // A large file in parts (ADR 0328): bytes on their way from a device. An AI app sends its files with upload_file.
  "POST /uploads": "bytes from a device, in parts",
  "POST /uploads/:uploadId/links": "bytes from a device, in parts",
  "PUT /uploads/:uploadId/parts/:number": "bytes from a device, in parts",
  "POST /uploads/:uploadId/finish": "bytes from a device, in parts",
  "DELETE /uploads/:uploadId": "bytes from a device, in parts",
  "POST /runs/:runId/work-thread": WORK_DESTINATION,
  "POST /agents-pause": AGENTS_PAUSE,
  "DELETE /agents-pause": AGENTS_PAUSE,
  "POST /channels/:channelId/summary": OWN_SUMMARY,
  "PUT /captcha": WORKSPACE_SWITCH,
  "POST /captcha/:attemptId/cancel": WORKSPACE_SWITCH,
  // AGENT_PACKAGES
  "POST /agent-packages/:messageId": AGENT_PACKAGES,
  // AGENT_MAILBOX
  "POST /agents/:agentId/email/read": AGENT_MAILBOX,
  "POST /agents/:agentId/email/threads/:threadId/read": AGENT_MAILBOX,
  "DELETE /agents/:agentId/email/threads/:threadId/read": AGENT_MAILBOX,
  "POST /agents/:agentId/email/threads/:threadId/spam": AGENT_MAILBOX,
  "DELETE /agents/:agentId/email/threads/:threadId/spam": AGENT_MAILBOX,
  "POST /agents/:agentId/email/threads/:threadId/items/:itemId/release": AGENT_MAILBOX,
  // ANALYTICS
  "POST /api/app/client-vitals": ANALYTICS,
  "PUT /api/app/me/product-analytics": ANALYTICS,
  "POST /api/app/t/b": ANALYTICS,
  "POST /api/app/t/ce": ANALYTICS,
  "POST /api/app/t/e": ANALYTICS,
  "POST /api/app/t/h": ANALYTICS,
  "POST /api/app/t/i": ANALYTICS,
  // APPS_AND_TOKENS
  "POST /api/app/authorize/:req": APPS_AND_TOKENS,
  "DELETE /apps/:grantId": APPS_AND_TOKENS,
  "POST /tokens": APPS_AND_TOKENS,
  "DELETE /tokens/:grantId": APPS_AND_TOKENS,
  // CODING
  "POST /agents/:agentId/approval-rules": APPROVED_AHEAD,
  "PUT /agents/:agentId/coding": CODING,
  "POST /agents/:agentId/coding/projects": CODING,
  "POST /coding-tasks/:id": CODING,
  "POST /coding-tasks/:id/merge": CODING,
  // AT_THE_DEVICE
  // The computer's owner enters the Wire code and controls disconnection in the app (ADR 0323).
  "POST /maestri": AT_THE_DEVICE,
  "DELETE /maestri/:id": AT_THE_DEVICE,
  "POST /agents/:agentId/browser/takeover": AT_THE_DEVICE,
  "POST /agents/:agentId/desktop/takeover": AT_THE_DEVICE,
  "POST /api/app/view/approval/decide": AT_THE_DEVICE,
  "POST /api/app/view/connect-ai/key": AT_THE_DEVICE,
  "POST /api/app/view/connect-ai/endpoint-models": AT_THE_DEVICE,
  "POST /api/app/view/connect-ai/use": AT_THE_DEVICE,
  "POST /api/app/view/connect-ai/sign-in": AT_THE_DEVICE,
  "DELETE /api/app/view/connect-ai/sign-in": AT_THE_DEVICE,
  "POST /api/app/view/connect/database": AT_THE_DEVICE,
  "POST /api/app/view/open": AT_THE_DEVICE,
  "POST /api/app/view/screen/done": AT_THE_DEVICE,
  "POST /api/app/view/screen/takeover": AT_THE_DEVICE,
  "POST /api/app/view/secret/decline": AT_THE_DEVICE,
  "POST /api/app/view/secret/vault": AT_THE_DEVICE,
  "POST /artifacts/:artifactId/assets": AT_THE_DEVICE,
  "POST /artifacts/:artifactId/assets/copy": AT_THE_DEVICE,
  "POST /artifacts/:artifactId/images/:requestId/retry": AT_THE_DEVICE,
  "POST /artifacts/:artifactId/marks": AT_THE_DEVICE,
  "POST /browser-profiles/:profileId/handback": AT_THE_DEVICE,
  "POST /browser-profiles/:profileId/open": AT_THE_DEVICE,
  "POST /browser-profiles/:profileId/takeover": AT_THE_DEVICE,
  "POST /browser/handoffs/:handoffId/cancel": AT_THE_DEVICE,
  "POST /browser/handoffs/:handoffId/control": AT_THE_DEVICE,
  "POST /browser/handoffs/:handoffId/done": AT_THE_DEVICE,
  "POST /browser/handoffs/:handoffId/failed": AT_THE_DEVICE,
  "POST /devices/browsers": AT_THE_DEVICE,
  "PATCH /devices/browsers/:browserId": AT_THE_DEVICE,
  "DELETE /devices/browsers/:browserId": AT_THE_DEVICE,
  "POST /devices/computers/:machineId/phone-looks": AT_THE_DEVICE,
  "PUT /devices/computers/:machineId/wifi-iphones/:serial": AT_THE_DEVICE,
  "POST /devices/computers/:machineId/wifi-pairings": AT_THE_DEVICE,
  "DELETE /devices/computers/:machineId/wifi-pairings/:pairingId": AT_THE_DEVICE,
  "DELETE /devices/computers/:machineId/xcode-fix": AT_THE_DEVICE,
  "POST /devices/computers/:machineId/xcode-fix": AT_THE_DEVICE,
  "POST /devices/computers/:machineId/xcode-open": AT_THE_DEVICE,
  "POST /devices/phones/:phoneId/repair": AT_THE_DEVICE,
  // BILLING
  "POST /api/app/view/billing-link": BILLING,
  "POST /plan-move": BILLING,
  // EDITOR_HELP
  "POST /skills/:skillId/proposal": EDITOR_HELP,
  "POST /skills/:skillId/rewrite": EDITOR_HELP,
  "POST /skills/draft": EDITOR_HELP,
  "POST /skills/drafted": EDITOR_HELP,
  "POST /wiki/resolve": EDITOR_HELP,
  // EMAIL_CODE
  "DELETE /deletion": EMAIL_CODE,
  "POST /deletion": EMAIL_CODE,
  "POST /deletion/code": EMAIL_CODE,
  "POST /reset": EMAIL_CODE,
  "POST /reset/code": EMAIL_CODE,
  // FIRST_AGENTS
  "POST /first-agents": FIRST_AGENTS,
  "POST /first-agents/:id/pick": FIRST_AGENTS,
  "POST /first-agents/adopt": FIRST_AGENTS,
  "DELETE /first-agents/rest": FIRST_AGENTS,
  "POST /first-agents/start": FIRST_AGENTS,
  // IDENTITY
  "DELETE /api/app/account": IDENTITY,
  "DELETE /api/app/account/deletion": IDENTITY,
  "POST /api/app/account/deletion/code": IDENTITY,
  "POST /api/app/account/email": IDENTITY,
  "POST /api/app/device-accounts/sign-out": IDENTITY,
  "POST /api/app/device-accounts/switch": IDENTITY,
  "POST /api/app/email-undo": IDENTITY,
  "POST /api/app/github-link-undo": IDENTITY,
  "POST /api/app/me/meeting-google": IDENTITY,
  "DELETE /api/app/me/meeting-google": IDENTITY,
  "POST /api/app/me/meeting-google/skip": IDENTITY,
  "POST /api/app/me/password": IDENTITY,
  "DELETE /api/app/me/sign-ins/:provider": IDENTITY,
  "DELETE /api/app/me/surface-links/:id": IDENTITY,
  "POST /api/app/me/surface-links/:id/confirm": IDENTITY,
  "PATCH /api/app/me/surface-links/:id/nudge": IDENTITY,
  "PUT /api/app/me/surface-links/:id/workspace": IDENTITY,
  "POST /api/app/phone-sign-in": IDENTITY,
  "POST /api/app/sign-in-options": IDENTITY,
  "POST /api/app/surface-undo": IDENTITY,
  // INSTALL_LEVEL
  "DELETE /api/app/gif-key": INSTALL_LEVEL,
  "PUT /api/app/gif-key": INSTALL_LEVEL,
  "POST /api/app/github-app/link": INSTALL_LEVEL,
  "POST /api/app/github-app/manifest": INSTALL_LEVEL,
  "DELETE /api/app/github-app/settings": INSTALL_LEVEL,
  "POST /api/app/github-app/settings/callback": INSTALL_LEVEL,
  "DELETE /api/app/jev": INSTALL_LEVEL,
  "PUT /api/app/jev": INSTALL_LEVEL,
  "POST /api/app/jev/check": INSTALL_LEVEL,
  "DELETE /api/app/speech-key": INSTALL_LEVEL,
  "PUT /api/app/speech-key": INSTALL_LEVEL,
  "DELETE /api/app/speech-local": INSTALL_LEVEL,
  "PUT /api/app/speech-local": INSTALL_LEVEL,
  "PUT /api/app/telemetry": INSTALL_LEVEL,
  // MEASUREMENT
  "PUT /artifacts/:artifactId/wave": MEASUREMENT,
  // NOT_MEMBER
  "POST /api/app/invitations/:token/accept": NOT_MEMBER,
  "POST /api/app/invitations/:token/code": NOT_MEMBER,
  "POST /api/app/invitations/:token/code/check": NOT_MEMBER,
  "POST /api/app/invitations/:token/request-new": NOT_MEMBER,
  "POST /api/app/invitations/:token/requests": NOT_MEMBER,
  "POST /api/app/invitations/:token/requests/claim": NOT_MEMBER,
  // NO_OP
  "POST /connectors/:connectionId/tool-changes/accept": NO_OP,
  "POST /connectors/:connectionId/tools/:toolName/accept-change": NO_OP,
  "POST /search/reindex": NO_OP,
  "POST /tool-labels": NO_OP,
  // OTHER_WORKSPACE
  "POST /api/app/organizations": OTHER_WORKSPACE,
  // PHONE_ONLY
  "POST /api/app/push/devices": PHONE_ONLY,
  "DELETE /api/app/push/devices/:token": PHONE_ONLY,
  "POST /api/app/push/devices/forget": PHONE_ONLY,
  "DELETE /api/app/push/live-activity": PHONE_ONLY,
  "POST /api/app/push/live-activity": PHONE_ONLY,
  "POST /api/app/push/stale": PHONE_ONLY,
  // PREVIEW
  "POST /agents/:agentId/audience/mail-loss": PREVIEW,
  "POST /roles/:roleId/members/preview": PREVIEW,
  // PROVIDER_CONSENT
  "POST /api/app/view/connect/complete": PROVIDER_CONSENT,
  "POST /api/app/view/connect/start": PROVIDER_CONSENT,
  "POST /plugins/x-api/return": PROVIDER_CONSENT,
  "POST /connectors/oauth/complete": PROVIDER_CONSENT,
  // A sign-in through the computer (ADR 0299): the desktop app's window and the screen that hands it there.
  "POST /api/app/connectors/oauth/relay-ready": PROVIDER_CONSENT,
  "POST /connectors/oauth/relay-open": PROVIDER_CONSENT,
  "POST /connectors/oauth/relay-arm": PROVIDER_CONSENT,
  "POST /github-app/complete": PROVIDER_CONSENT,
  "POST /github-app/install": PROVIDER_CONSENT,
  "DELETE /github-app/installations/:installationId": PROVIDER_CONSENT,
  // PUBLIC_LINK
  "POST /drive/public-link": PUBLIC_LINK,
  "PATCH /drive/public-link/:id": PUBLIC_LINK,
  "DELETE /drive/public-link/:id": PUBLIC_LINK,
  // SCREENS
  "DELETE /channels/:channelId/wallpaper": SCREENS,
  "PUT /channels/:channelId/wallpaper": SCREENS,
  "PUT /me/activity": SCREENS,
  "PUT /me/agent-style": SCREENS,
  "PUT /me/chat": SCREENS,
  "PUT /me/issues-view": SCREENS,
  "PATCH /me/sidebar": SCREENS,
  "PUT /me/sidebar": SCREENS,
  "PUT /me/sidebar/order": SCREENS,
  "PUT /me/sidebar/tools": SCREENS,
  "PUT /me/sidebar/view": SCREENS,
  "PUT /me/start": SCREENS,
  "PUT /me/wallpaper-photo": SCREENS,
  // SEALED
  "POST /api/app/view/connect-ai/sign-in/code": SEALED,
  "POST /api/app/view/secret/answer": SEALED,
  "POST /machines/:machineId/account-logins/:loginId/code": SEALED,
  "POST /secret-requests/:requestId/deliver": SEALED,
  // WIKI_GIT_SYNC
  "PUT /wiki/git-sync": WIKI_GIT_SYNC,
  "PATCH /wiki/git-sync": WIKI_GIT_SYNC,
  "DELETE /wiki/git-sync": WIKI_GIT_SYNC,
  "POST /wiki/git-sync/run": WIKI_GIT_SYNC,
  "POST /wiki/git-sync/conflicts/:conflictId": WIKI_GIT_SYNC,
  // GAP_AGENT_STEPS
  "POST /agent-proposals/:messageId/ask": GAP_AGENT_STEPS,
  "POST /agent-proposals/:messageId/routine": GAP_AGENT_STEPS,
  "POST /memories/:memoryId/revert": GAP_AGENT_STEPS,
  "POST /memories/:memoryId/team": GAP_AGENT_STEPS,
  "PATCH /team-proposals/:messageId/agents/:handle": GAP_AGENT_STEPS,
  "POST /team-proposals/:messageId/deny": GAP_AGENT_STEPS,
  // GAP_BROWSER
  "POST /agents/:agentId/browser/open": GAP_BROWSER,
  "POST /agents/:agentId/browser/restart": GAP_BROWSER,
  "POST /agents/:agentId/browser/stop": GAP_BROWSER,
  // GAP_CODE_SESSIONS
  "POST /code-sessions": GAP_CODE_SESSIONS,
  "DELETE /code-sessions/:sessionId": GAP_CODE_SESSIONS,
  "PATCH /code-sessions/:sessionId": GAP_CODE_SESSIONS,
  "POST /code-sessions/:sessionId/conversations": GAP_CODE_SESSIONS,
  "PATCH /code-sessions/:sessionId/conversations/:rootId": GAP_CODE_SESSIONS,
  "POST /code-sessions/:sessionId/conversations/:rootId/close": GAP_CODE_SESSIONS,
  "POST /code-sessions/:sessionId/conversations/:rootId/open": GAP_CODE_SESSIONS,
  "POST /code-sessions/:sessionId/devices": GAP_CODE_SESSIONS,
  "DELETE /code-sessions/:sessionId/devices/:phoneId": GAP_CODE_SESSIONS,
  "PUT /code-sessions/:sessionId/file": GAP_CODE_SESSIONS,
  "POST /code-sessions/:sessionId/retry": GAP_CODE_SESSIONS,
  "DELETE /code-sessions/:sessionId/terminals/:terminalId": GAP_CODE_SESSIONS,
  "POST /code-sessions/suggestions/:messageId/here": GAP_CODE_SESSIONS,
  "POST /code-sessions/suggestions/:messageId/open": GAP_CODE_SESSIONS,
  // GAP_DASHBOARDS
  "POST /dashboards": GAP_DASHBOARDS,
  "DELETE /dashboards/:dashboardId": GAP_DASHBOARDS,
  "PATCH /dashboards/:dashboardId": GAP_DASHBOARDS,
  "PUT /dashboards/:dashboardId/layout": GAP_DASHBOARDS,
  "POST /dashboards/:dashboardId/proposal": GAP_DASHBOARDS,
  "PUT /dashboards/:dashboardId/share": GAP_DASHBOARDS,
  "POST /dashboards/:dashboardId/widgets": GAP_DASHBOARDS,
  "POST /dashboards/:dashboardId/widgets/pin": GAP_DASHBOARDS,
  "POST /dashboards/:dashboardId/widgets/test": GAP_DASHBOARDS,
  "PUT /dashboards/default": GAP_DASHBOARDS,
  "PUT /dashboards/home-choice": GAP_DASHBOARDS,
  "DELETE /widgets/:widgetId": GAP_DASHBOARDS,
  "PATCH /widgets/:widgetId": GAP_DASHBOARDS,
  "POST /widgets/:widgetId/change": GAP_DASHBOARDS,
  "POST /widgets/:widgetId/confirm": GAP_DASHBOARDS,
  "POST /widgets/:widgetId/press": GAP_DASHBOARDS,
  "POST /widgets/:widgetId/refresh": GAP_DASHBOARDS,
  "POST /widgets/:widgetId/allow": GAP_DASHBOARDS,
  // GAP_ENDPOINTS
  "PUT /credentials/:credentialId/models": GAP_ENDPOINTS,
  "POST /credentials/:credentialId/remove-copies": GAP_ENDPOINTS,
  "POST /credentials/endpoint-models": GAP_ENDPOINTS,
  // GAP_FEEDBACK
  "POST /api/app/feedback": GAP_FEEDBACK,
  "POST /api/app/feedback/files": GAP_FEEDBACK,
  "DELETE /api/app/feedback/files/:fileId": GAP_FEEDBACK,
  "POST /api/app/feedback/offers/:messageId": GAP_FEEDBACK,
  "POST /api/app/problem-reports/preview": GAP_FEEDBACK,
  "POST /api/app/problem-reports/send": GAP_FEEDBACK,
  // GAP_IMPORTS
  "POST /agent-imports/github": GAP_IMPORTS,
  "POST /imports": GAP_IMPORTS,
  "POST /imports/files": GAP_IMPORTS,
  // GAP_MESSAGE_STEPS
  "PATCH /messages/:messageId": GAP_MESSAGE_STEPS,
  "DELETE /messages/:messageId": GAP_MESSAGE_STEPS,
  "POST /messages/:messageId/restore": GAP_MESSAGE_STEPS,
  "POST /messages/:messageId/answer-now": GAP_MESSAGE_STEPS,
  "POST /messages/:messageId/cancel-follow-up": GAP_MESSAGE_STEPS,
  "POST /messages/:messageId/github-answer": GAP_MESSAGE_STEPS,
  // GAP_MISSIONS
  "PUT /agents/:agentId/mission-command-approval": GAP_MISSIONS,
  "POST /missions": GAP_MISSIONS,
  "PATCH /missions/:missionId": GAP_MISSIONS,
  "PUT /missions/:missionId/brain": GAP_MISSIONS,
  "POST /missions/:missionId/close": GAP_MISSIONS,
  "PUT /missions/:missionId/command-approval": GAP_MISSIONS,
  "DELETE /missions/:missionId/command-rules/:ruleId": GAP_MISSIONS,
  "POST /missions/:missionId/commands/:commandId/decide": GAP_MISSIONS,
  "POST /missions/:missionId/commands/retry": GAP_MISSIONS,
  "POST /missions/:missionId/decisions/:decisionId/choose": GAP_MISSIONS,
  "POST /missions/:missionId/decisions/:decisionId/opinion": GAP_MISSIONS,
  "POST /missions/:missionId/decisions/approve-provisional": GAP_MISSIONS,
  "POST /missions/:missionId/deliveries/:deliveryId/accept": GAP_MISSIONS,
  "POST /missions/:missionId/deliveries/:deliveryId/changes": GAP_MISSIONS,
  "PUT /missions/:missionId/deliveries/:deliveryId/checks/:itemId": GAP_MISSIONS,
  "PUT /missions/:missionId/executor": GAP_MISSIONS,
  "POST /missions/:missionId/join-requests": GAP_MISSIONS,
  "POST /missions/:missionId/join-requests/:userId/accept": GAP_MISSIONS,
  "POST /missions/:missionId/join-requests/:userId/decline": GAP_MISSIONS,
  "PUT /missions/:missionId/machine": GAP_MISSIONS,
  "POST /missions/:missionId/messages": GAP_MISSIONS,
  "POST /missions/:missionId/participants": GAP_MISSIONS,
  "DELETE /missions/:missionId/participants/:userId": GAP_MISSIONS,
  "PATCH /missions/:missionId/participants/:userId": GAP_MISSIONS,
  "POST /missions/:missionId/pause": GAP_MISSIONS,
  "POST /missions/:missionId/resume": GAP_MISSIONS,
  "POST /missions/:missionId/reviews/:reviewId/approve": GAP_MISSIONS,
  "POST /missions/:missionId/reviews/:reviewId/changes": GAP_MISSIONS,
  "POST /missions/:missionId/start": GAP_MISSIONS,
  "POST /missions/:missionId/stop": GAP_MISSIONS,
  "POST /missions/:missionId/suggestions/:messageId/accept": GAP_MISSIONS,
  "POST /missions/:missionId/suggestions/:messageId/decline": GAP_MISSIONS,
  "POST /missions/:missionId/transfer": GAP_MISSIONS,
  "POST /missions/:missionId/worktree/retry": GAP_MISSIONS,
  // GAP_PROPOSALS
  "POST /autonomy-proposals/:signalId": GAP_PROPOSALS,
  "POST /proposals/:proposalId/accept": GAP_PROPOSALS,
  "POST /proposals/:proposalId/ask": GAP_PROPOSALS,
  "POST /proposals/:proposalId/refuse": GAP_PROPOSALS,
  "POST /proposals/:proposalId/undo": GAP_PROPOSALS,
  // GAP_STEP
  "PUT /api/app/me/work-area": GAP_STEP,
  "POST /channels/:channelId/voice": GAP_STEP,
  "POST /channels/:channelId/call": AT_THE_DEVICE,
  "POST /calls/:callId/token": AT_THE_DEVICE,
  "POST /calls/:callId/media/steps": AT_THE_DEVICE,
  "POST /calls/:callId/leave": AT_THE_DEVICE,
  "POST /calls/:callId/decline": AT_THE_DEVICE,
  "POST /calls/:callId/activity": AT_THE_DEVICE,
  "POST /calls/:callId/media": AT_THE_DEVICE,
  "POST /calls/:callId/agents": AT_THE_DEVICE,
  "POST /calls/:callId/people": AT_THE_DEVICE,
  "DELETE /calls/:callId/agents/:agentId": AT_THE_DEVICE,
  "POST /calls/:callId/agents/:agentId/quiet": AT_THE_DEVICE,
  "DELETE /calls/:callId/agents/:agentId/screen": AT_THE_DEVICE,
  "DELETE /calls/:callId/people/:userId": AT_THE_DEVICE,
  "POST /calls/:callId/people/:userId/mute": AT_THE_DEVICE,
  "POST /calls/:callId/recordings": AT_THE_DEVICE,
  "DELETE /calls/:callId/recordings/:recordingId": AT_THE_DEVICE,
  "POST /channels/:channelId/meetings": AT_THE_DEVICE,
  "POST /meetings/:meetingId/leave": AT_THE_DEVICE,
  "POST /meetings/:meetingId/again": AT_THE_DEVICE,
  "PUT /meetings/:meetingId/file": AT_THE_DEVICE,
  "POST /meeting-invites/:inviteId": AT_THE_DEVICE,
  "POST /calls/:callId/recap/tasks": GAP_STEP,
  "PUT /calls/:callId/agent-call": GAP_STEP,
  "PUT /first-delivery": GAP_STEP,
  "POST /plugins/:pluginId/restart": GAP_STEP,
  "POST /right-hand/forget-learned": GAP_STEP,
  "DELETE /routines/:routineId/script": GAP_STEP,
  "POST /secret-requests/:requestId/decline": GAP_STEP,
  "POST /secret-requests/:requestId/share": GAP_STEP,
  "POST /secret-requests/:requestId/vault": GAP_STEP,
  "POST /secret-requests/:requestId/items/:index": GAP_STEP,
  "POST /surface-link/code": GAP_STEP,
  "POST /team/channel-move": GAP_STEP,
  "POST /unread-threads/read": GAP_STEP,
  // GAP_THREADS
  "POST /threads/:threadId/archive": GAP_THREADS,
  "POST /threads/:threadId/close": GAP_THREADS,
  "POST /threads/:threadId/move": GAP_THREADS,
  "POST /threads/:threadId/reopen": GAP_THREADS,
  "POST /threads/:threadId/return": GAP_THREADS,
  "POST /threads/:threadId/unarchive": GAP_THREADS,
  // GAP_WEBHOOKS
  "POST /webhooks": GAP_WEBHOOKS,
  "PUT /webhooks/:provider": GAP_WEBHOOKS,
  "PUT /webhooks/:provider/secret": GAP_WEBHOOKS,
  "POST /webhooks/github/repository": GAP_WEBHOOKS,
};

let t: TestServer;
beforeEach(async () => {
  t = await createTestServer();
});
afterEach(() => t.close());

const keyOf = (method: string, path: string) =>
  `${method} ${path.startsWith(ORG) ? path.slice(ORG.length) || "/" : path}`;

function writeRoutes() {
  const routes = (t.app as unknown as { routes: { method: string; path: string }[] }).routes;
  return [
    ...new Set(
      routes.filter((r) => WRITES.has(r.method) && r.path.startsWith("/api/app/")).map((r) => keyOf(r.method, r.path)),
    ),
  ];
}

async function listedTools() {
  const b = browser(t);
  await signUp(b, "owner@example.com");
  const { orgId } = await seedOrg(b);
  const app = await connectApp(t, b, orgId, { access: "manage", scope: "read write manage" });
  const res = await mcp(t, app.access, { jsonrpc: "2.0", id: 1, method: "tools/list" });
  const tools = (
    (await res.json()) as {
      result: { tools: { name: string; inputSchema: { properties?: Record<string, { enum?: string[] }> } }[] };
    }
  ).result.tools;
  return new Map(tools.map((x) => [x.name, x.inputSchema.properties?.action?.enum ?? null]));
}

describe("MCP parity", () => {
  test("every write route of the app is a tool action or on APP_ONLY, and each map names live routes only", () => {
    const routes = writeRoutes();
    expect(routes.length).toBeGreaterThan(400);
    const unlisted = routes.filter((r) => !(r in COVERED) && !(r in APP_ONLY));
    expect(unlisted, "add an MCP tool action, or put it on APP_ONLY with a reason").toEqual([]);
    expect(
      Object.keys(COVERED).filter((r) => r in APP_ONLY),
      "a route in both maps",
    ).toEqual([]);
    const live = new Set(routes);
    const stale = [...Object.keys(COVERED), ...Object.keys(APP_ONLY)].filter((r) => !live.has(r));
    expect(stale, "a map names a route that no longer exists").toEqual([]);
  });

  test("every covering tool is in tools/list with every scope, with its action in its action enum", async () => {
    const listed = await listedTools();
    const wrong: string[] = [];
    for (const [route, target] of Object.entries(COVERED)) {
      const [name, action] = target.split(".") as [string, string | undefined];
      if (!listed.has(name)) {
        wrong.push(`${route}: ${name} isn't in tools/list`);
        continue;
      }
      const actions = listed.get(name);
      if (action && !actions?.includes(action)) wrong.push(`${route}: ${name} has no action ${action}`);
    }
    expect(wrong).toEqual([]);
  });
});
