import {
  ASK_AGAIN,
  commandKind,
  heldCommandKind,
  heldForPerson as heldMessage,
  type MergeDone,
  PERMISSION_TOOL,
  type PubSub,
} from "@agenteschat/adapters";
import { startInFlight } from "@agenteschat/adapters/in-flight";
import { and, desc, type Executor, eq, gt, inArray, isNull, ne, schema, sql } from "@agenteschat/db";
import {
  auditsCall,
  callSubject,
  callTitle,
  recordToolCall,
  repeatedFailureNote,
  type ToolCallSubject,
} from "../agent-audit";
import { CUT_REFUSAL, isCut } from "../agent-mail/cut";
import { holdsInside } from "../agent-mail/inside";
import { lockWorkspaceMail } from "../agent-mail/limits";
import { getAgentCached } from "../agents";
import { doorOf } from "../approval-doors";
import {
  type AlwaysOffAtAsk,
  COMMAND_RULE_TOOL,
  coveringRules,
  decidesAgentApprovals,
  MAX_OWN_ACTIONS,
  OWN_ACTION_NAME,
  type RememberedKind,
  rememberedKindOf,
  rulesApprover,
  SQL_READS,
  sqlReadsTarget,
} from "../approval-rules";
import { certificatesNamed, certificateTitle } from "../approvals";
import { type AgentOwnerFields, NO_OWNER, OWNER_COLUMNS } from "../audience";
import {
  authorityOfRun,
  fedByRoutine,
  fedByWebhook,
  fromApp,
  MAX_AUTHORITY_CHAIN,
  mailFed,
  type RunAuthority,
  runAuthorityById,
  steeredByOf,
  strangerMail,
  transcriptKeys,
  UUID,
} from "../authority";
import { type CostKind, costlyGate, costlyKind, LONG_STEPS, unrequested } from "../brakes";
import { browserProfilesFor } from "../browser/profiles";
import { runBrowserMachine } from "../browser/status";
import { SEND_DM_TOOL } from "../chat-tools";
import { CODE_SESSION_HIDDEN_TOOLS } from "../code-session-tools";
import {
  CONFIDENTIAL_STUB,
  markThreadConfidential,
  noteConfidentialRun,
  type RunConfidentiality,
  runConfidentiality,
  thinksAsThread,
} from "../confidential";
import { countToolCall, sharedConnectorKey } from "../connector-usage";
import { actionLevel, namesAChange, nameWords, openEnded } from "../connectors/classify";
import { COMPOSIO_EXECUTOR, isComposioSlug } from "../connectors/custom";
import { missingConnectors, type ServerCatalog } from "../connectors/listing";
import { newSpanId, runTraceId } from "../connectors/trace-context";
import { answersAgentsOnly, cardOrigin, consultationOrigin } from "../consultations";
import { type AskedMeasureDeps, measureAsked } from "../context/asked-measure";
import { recordOutcome } from "../context/outcomes";
import { sha256 } from "../crypto";
import { provenReadOnly } from "../databases/guard";
import { plainLines, stripInvisible } from "../email/inert";
import { errorNumber, failureWords, isForeignKeyViolation, isUnexpectedError, ToolOffError } from "../errors";
import { fitModelPictures } from "../file-reader";
import { CANCEL_FOLLOW_UP_TOOL, FOLLOW_UP_TOOL } from "../follow-through";
import { cutMarked, cutText, inertJson, inertLinks, pgSafeJson, pgSafeText } from "../format";
import { gitVerbOf } from "../git/hosts/refs";
import { mergeReposOfCall, recordMergeDone, reposOfGithubCall } from "../git/repos";
import { appAuthorOf } from "../integrations/author";
import { MAIL_SCOPES } from "../mail/accounts";
import { fileIdsOf } from "../mail/files";
import { ownTyped } from "../message-origin";
import { missionOfRun } from "../mission-context";
import { WITHDRAW_REQUEST_TOOL } from "../open-requests";
import { recordRead } from "../outbound";
import { askedFromOutside } from "../outsider";
import { ownerOnlyPerson, personalLostNote } from "../personal-use";
import { localizePlaces, namesPlace, place } from "../places";
import { connectorToolUsed, productEventsOn } from "../product-events";
import { lineLocale, relayedRefusal, routineCreatorOf } from "../requester";
import { isRightHand, RIGHT_HAND_NOT_OFFERED } from "../right-hand";
import { toolMachineId } from "../right-hand-seats";
import { type RoutineBrief, routineBriefOf } from "../routine-brief";
import { keysOfCall, RUN_CODE_TOOL, routineKeysAllowed, routineKeysKind, routineKeysLent } from "../routine-keys";
import type { RunRow } from "../run-state";
import { addRunStep } from "../runs";
import { getSandboxSettings } from "../sandbox";
import { describeWhen } from "../schedule";
import { REQUEST_SECRET_TOOL } from "../secrets";
import { surfaceRefusal } from "../surfaces/turn";
import {
  callTargets,
  carriesAddress,
  checkTeamAction,
  commandAction,
  forgetPendingCommand,
  isOutsideTool,
  recordTeamAction,
  summarizeCall,
  type TeamCheck,
} from "../team-actions";
import {
  carriesCredential,
  promptAnswer,
  promptRefused,
  redactCredentials,
  shownInput,
  toolCommand,
  toolDetail,
} from "../tool-detail";
import { quotedUntrusted, untrustedBlock, withoutNewMessage } from "../untrusted";
import { certificatesAsked } from "../vault";
import { isPersonalWorkspace } from "../workspace-mode";
import { checkToolCall } from "./checks";
import {
  asksOutside,
  CARD_WORDS,
  CONFIDENTIAL_REFUSAL,
  confidentialLockAllows,
  confidentialRefusal,
} from "./confidential-lock";
import { BROWSER_CONNECTOR_FIRST, browserFirst, browserOpens, connectorFirst } from "./connector-first";
import { type BlockedTool, compactSchema, presentTools, resolveCall, WHOLE_SCHEMA_CHARS } from "./directory";
import { canonicalJson, validateJson } from "./json-schema";
import { missingPermissions } from "./permission";
import { REQUEST_PERMISSION_TOOL } from "./permission-name";
import {
  type ApprovalsLevel,
  approvalOrigin,
  approvalsLevelOf,
  comesBackLater,
  DEFAULT_APPROVALS_LEVEL,
  isOwnMail,
  OUTSIDE_REFUSAL,
  opensPullRequest,
  opensPullRequestName,
  outsideFed,
  outsideRefusal,
  outsideWrite,
  type PolicyDecision,
  type PolicyTool,
  PUBLIC_READS,
  REFUSALS,
  saysNothingInside,
  scriptAnswerAllows,
  takeWhy,
  toolKind,
  toolPolicy,
  WHY_REFUSAL,
  widgetRefreshCantUse,
  withWhy,
} from "./run-policy";
import {
  accessWithNeeds,
  BUILTIN_SCOPES,
  freshGrantedKeys,
  grantedScopeKeys,
  holdsConnection,
  isAllowed,
  NOT_IN_ALL,
  toolAccess,
} from "./scopes";
import {
  type AheadOutcome,
  type AheadRequest,
  type AskedAlready,
  type LeftCommand,
  type ListedFor,
  SCRIPT_RESULT_CHARS,
  type ToolContext,
  type ToolDefinition,
  type ToolOutput,
  type ToolSource,
} from "./types";

const { approvals, approvalRules, agents, agentConsultations, agentRuns, agentRunSteps, messages, routines } = schema;
type AuditOutcome = schema.AuditOutcome;

/** Merge, deploy and rollback need a person whatever a connector says, unless the agent never asks (ADR 0173). */
export const ALWAYS_SENSITIVE = /(^|[^a-z])(merge|deploy|rollback|revert_deploy|promote)([^a-z]|$)/i;

/**
 * Sensitive by a word of its name or scope. Not a tool that opens a pull request (`create_merge_request`): the word
 * names what it opens, and merging it is another tool.
 */
const sensitiveByName = (name: string, scope = "") =>
  !opensPullRequestName(name) && (ALWAYS_SENSITIVE.test(name) || ALWAYS_SENSITIVE.test(scope));

export const isSensitive = (
  tool: Pick<ToolDefinition, "name" | "scope" | "sensitive" | "unasked" | "alwaysApproved">,
) => !tool.unasked && !tool.alwaysApproved && (tool.sensitive === true || sensitiveByName(tool.name, tool.scope));

/**
 * Pin a widget's read to the tool the gateway actually resolved. The name alone can move to another connection.
 * Only unconditional reads qualify, even for agents whose approval rules would allow more (ADR 0308).
 */
function widgetReadOf(tool: ToolDefinition) {
  if (toolKind(tool).kind !== "read" || isSensitive(tool) || tool.ownerUserId || tool.actions || tool.sqlReads)
    return null;
  const { name, connectionId, scope, connector, inputSchema } = tool;
  const kind =
    !connectionId && name === "web_fetch" && scope === ""
      ? "web"
      : connectionId && connector?.via === "native" && connector.key === "postgres" && connector.tool === "query"
        ? "postgres"
        : connectionId && connector?.via === "mcp"
          ? "mcp"
          : null;
  if (!kind) return null;
  return { kind, key: sha256(canonicalJson({ name, connectionId, scope, connector, inputSchema })) };
}

/**
 * Also as a noun or under another name: a deployment, a build, a dispatch or a release (they start workflows), a
 * branch's reference, an alias or a rolling release (production traffic), a re-run, a restore.
 */
const NEVER_FOR_GOOD =
  /^(merge|deploy|redeploy|rollback|revert|restore|promote|workflow|build|dispatch|reference|release|alias|rolling|rerun|rerequest)/;
/**
 * Verbs right after the app that start what then runs on its own (`RAILWAY_COMMIT_ENVIRONMENT_CHANGES` deploys) or
 * run whatever their arguments say (`VERCEL_EXECUTE_SANDBOX_COMMAND`).
 */
const NEVER_LEADS = new Set(["commit", "trigger", "run", "execute", "invoke"]);
/**
 * An action slug (`VERCEL_CREATE_NEW_DEPLOYMENT`) or tool name that is never approved ahead, never a routine's own
 * action, and high risk.
 */
export const alwaysAsks = (name: string) => {
  if (opensPullRequestName(name)) return false;
  const words = nameWords(name);
  return (
    ALWAYS_SENSITIVE.test(name) ||
    openEnded(name) ||
    NEVER_LEADS.has(words[1] ?? "") ||
    words.some((w) => NEVER_FOR_GOOD.test(w))
  );
};

/** What a mailbox's scopes say is not high risk: a draft stays in the mailbox, reading and filing change nothing. */
const MAIL_QUIET = new Set(["mail:draft", "mail:read", "mail:organize"]);
/** Production, can't be undone, or leaves the company; mirrors the client's `approvalRisk` (`approval-kind.ts`). */
const RISKY_WORDS =
  /deploy|rollback|workflow|actions\.run|delete|remove|destroy|drop|purge|send|email|mail\b|sms|share|publish/i;
/**
 * The Drive's own trash (`artifact-tools.ts`): a file there comes back for 30 days, with Undo. Mirrors the client's
 * `DRIVE_TRASH` (`approval-kind.ts`).
 */
const DRIVE_TRASH = new Set(["delete_files", "restore_files"]);
/**
 * Merge, deploy, rollback, sends, deletes and whatever else `alwaysAsks` names: a person covering someone decides
 * these only when that person turned it on (`approval_covers.risky`). Not the app's own message to a person of the
 * workspace, which leaves nothing, nor a move to the Drive's trash or out of it: a connected app's tool carries a
 * prefix and a scope, so it is never taken for them. The risky words are read in the tool's `own` name (`ownToolName`):
 * a connection named for sending (MillionSend, Resend) does not make its `create_broadcast` a send.
 */
export const highRisk = (tool: string, scope: string, own = tool) =>
  !MAIL_QUIET.has(scope) &&
  !(tool === SEND_DM_TOOL && scope === "") &&
  !(DRIVE_TRASH.has(tool) && scope === "drive:write") &&
  (alwaysAsks(tool) || ALWAYS_SENSITIVE.test(scope) || RISKY_WORDS.test(`${own} ${scope}`));

/** The server's own name of a connected app's tool (`create_broadcast`), without its connection's prefix. */
export const ownToolName = (tool: Pick<ToolDefinition, "name" | "connector">) => tool.connector?.tool ?? tool.name;

/**
 * The kinds "Aprovar sempre" keeps for this call (`approval_rules`), the narrowest first: a saved rule of any of them
 * lets the call run without asking, and the first is what its card offers. Every call that asks has one (ADR 0173,
 * amended 2026-11-12), on every run a person, the agent, a routine or a routine's reading is behind: a merge, a
 * deploy and a tool that runs whatever its input says too. Only at the level that asks for some things: an agent that
 * always asks keeps no rule, and one that never asks needs none.
 *
 * - A mailbox's tools are never kept: a rule belongs to a connector's connection and theirs is the mail account, and
 *   whether a send asks is the mailbox's own setting, with its owner the one who decides.
 * - A tool that names one exact target per call (`rememberTarget`) is kept by that target alone.
 * - Our tools whose job is asking (`asksByChoice`) are never kept: the agent chose to ask.
 * - A tool that runs one shell command on the agent's computer (`rememberCommand`) is kept by the command's kind
 *   (`commandKind`: `gh pr merge`), for that agent alone. Only a command with no kind (a script, a pipeline) is kept
 *   by the tool itself, and that rule covers no command that has a kind.
 * - A tool that runs SQL (`sqlReads`) is kept by the reads of its project when the Postgres guard proves the call
 *   read-only, then by the tool itself.
 * - Any other is kept by its name and, when it runs other actions, by each action (none: the tool itself).
 *
 * Nothing kept: `alwaysOffAt` says why.
 */
export async function rememberKinds(
  tool: ToolDefinition,
  input: Record<string, unknown>,
  authority: RunAuthority | null,
  level: ApprovalsLevel,
): Promise<RememberedKind[]> {
  if (alwaysOffAt(tool, input, authority, level)) return [];
  if (tool.rememberTarget && tool.connectionId) {
    const target = tool.rememberTarget(input);
    return target ? [{ tool: tool.name, actions: [target] }] : [];
  }
  const kinds: RememberedKind[] = [];
  if (tool.rememberCommand && !tool.connectionId) {
    const command = tool.rememberCommand(input);
    const kind = command ? (commandKind(command) ?? commandKind(command, true)) : null;
    // A command with a kind of its own is kept by that kind alone: the whole-tool rule someone kept on a script's
    // card must not also cover a merge or a deploy the computer holds.
    if (kind) return [{ tool: COMMAND_RULE_TOOL, actions: [kind] }];
  }
  if (tool.sqlReads && tool.connectionId) {
    const sql = input[tool.sqlReads.arg];
    if (typeof sql === "string" && (await provenReadOnly(sql))) {
      kinds.push({ tool: tool.sqlReads.tool, actions: [`${SQL_READS}${sqlReadsTarget(input, tool.sqlReads.arg)}`] });
    }
  }
  kinds.push({ tool: tool.rememberAs ?? tool.name, actions: tool.actions?.(input) ?? [] });
  return kinds;
}

/**
 * `rememberKinds` for a call a saved rule may cover. None where it would publish a file that is neither the agent's nor
 * of who the run works for (`ToolDefinition.ownFiles`): someone said yes to the action, never to anyone's files.
 */
async function coverableKinds(
  tool: ToolDefinition,
  input: Record<string, unknown>,
  authority: RunAuthority | null,
  level: ApprovalsLevel,
): Promise<RememberedKind[]> {
  const person = authority ? (authority.personId ?? routineCreatorOf(authority)) : null;
  if (tool.ownFiles && !(await tool.ownFiles(input, person ?? ""))) return [];
  return rememberKinds(tool, input, authority, level);
}

/**
 * What a saved rule must name to cover a call whose command the computer held (a merge, a deploy, a delete), and what
 * its card offers: that command's kind alone. The whole-tool rule kept on a script's card never covers it, however the
 * command is wrapped (ADR 0173 §11). A tool that runs no command (`browser_solve`) keeps its own kind.
 */
async function heldKinds(
  tool: ToolDefinition,
  input: Record<string, unknown>,
  authority: RunAuthority | null,
  level: ApprovalsLevel,
): Promise<RememberedKind[]> {
  if (!tool.rememberCommand) return rememberKinds(tool, input, authority, level);
  if (alwaysOffAt(tool, input, authority, level)) return [];
  const command = tool.rememberCommand(input);
  const kind = command ? heldCommandKind(command) : null;
  return kind ? [{ tool: COMMAND_RULE_TOOL, actions: [kind] }] : [];
}

/**
 * Why `rememberKinds` keeps nothing for this call, which its card says beside the faint "Aprovar sempre" (ADR 0273,
 * addendum of 2026-12-16); null when it keeps a kind. What a person can change or should know comes first: the agent
 * always asks (`level`), any call of a run an email started, or a write of one a webhook or an integration app fed
 * (`outside`), a mailbox's tool its settings make ask (`mail`), a tool whose job is asking (`asked`); `once` for the
 * rest (no run behind it, an agent that never asks, a push with no one branch to keep, an email no setting lets go).
 */
export function alwaysOffAt(
  tool: ToolDefinition,
  input: Record<string, unknown>,
  authority: RunAuthority | null,
  level: ApprovalsLevel,
): AlwaysOffAtAsk | null {
  if (level === "always") return "level";
  if (mailFed(authority)) return "outside";
  if (isOwnMail(tool)) return "once";
  if (authority && outsideWrite(authority, tool)) return "outside";
  if (tool.scope.startsWith("mail:")) return mailboxDecides(tool, authority) ? "mail" : "once";
  const keeps = authority !== null && level === "risky";
  if (keeps && tool.rememberTarget && tool.connectionId) return tool.rememberTarget(input) ? null : "once";
  if (asksByChoice(tool)) return "asked";
  return keeps ? null : "once";
}

/**
 * Whether a mailbox's own settings decide that this call asks, so its owner can stop it there. A deletion always asks,
 * and so does what a routine's reading feeds, whatever the mailbox says (ADR 0038).
 */
const mailboxDecides = (tool: Pick<ToolDefinition, "scope">, authority: RunAuthority | null): boolean =>
  tool.scope.startsWith("mail:") && tool.scope !== MAIL_SCOPES.delete && !fedByRoutine(authority);

/**
 * What a card a call posted offers, as the agent is told when it waits on it: it never sees the card, and a button it
 * names that isn't there sends the person looking for it. `kept`: what its "Aprovar sempre" keeps (`rememberKinds`), or
 * its "Sempre nesta rotina" (a routine id); null when it has neither, and the line says why.
 */
export function cardOffers(
  level: ApprovalsLevel,
  tool: Pick<ToolDefinition, "name" | "scope" | "connectionId">,
  authority: RunAuthority | null,
  kept: RememberedKind | null,
): string {
  const card = "Its card has an approve button and a refuse button";
  if (kept?.routineId) return `${card}; its ⋯ menu also has "Sempre nesta rotina", for this routine's next runs.`;
  if (kept)
    return `${card}; its ⋯ menu (not the card itself) also has "Aprovar sempre", for your next calls of this kind.`;
  const why = asksByChoice(tool)
    ? "this tool's job is asking"
    : mailFed(authority)
      ? "an email to your address started this run, so only a person's yes for this one call lets it run"
      : mailboxDecides(tool, authority)
        ? "whether a mailbox's sends ask is that mailbox's own setting, which its owner changes"
        : outsideWrite(authority, tool)
          ? `text from outside the team (${fedByWebhook(authority) ? "a call to a routine's webhook" : "an app's message"}) started this run, so only a person's yes for this one call lets it run${fedByWebhook(authority) ? `. If only the team's own systems call that webhook (an alert, a deploy), the routine's creator can turn on "Vem de um sistema nosso" in its webhook's settings, and its runs then work like any routine's` : ""}`
          : level === "always"
            ? `your approvals level is "Sempre perguntar", which keeps nothing for good. To stop asking, a person who decides your approvals moves you to "Só o arriscado" ("Mudar quando perguntar" in the card's ⋯ menu, or request_settings_change)`
            : null;
  return `${card}, and no "Aprovar sempre"${why ? `: ${why}` : ""}.`;
}

/** Our own tools whose job is asking a person: the agent chose to ask, so one that never asks still does. */
const ASKING_TOOLS = new Set(["request_approval", REQUEST_PERMISSION_TOOL, "send_feedback", "request_public_link"]);
export const asksByChoice = (tool: Pick<ToolDefinition, "name" | "connectionId">) =>
  !tool.connectionId && ASKING_TOOLS.has(tool.name);

/**
 * "Nunca perguntar" (`agents.approvals_level` = `never`, ADR 0173 as amended 2026-11-12): whether a call of this tool
 * runs without any card, on every run that has one (a person's, the agent's own, a routine's, one a routine's reading
 * feeds). Everything the agent may already use: merge, deploy, rollback, a tool that runs whatever its arguments say,
 * someone's mailbox, a push to someone else's branch, a command the computer holds, a workspace where every command
 * asks. Only our tools whose job is asking keep their card (a public link they already asked for opens none:
 * `askedForLink`). It is the one place that says so: the call, the listing, a held command and the autonomy brakes all
 * read it. A stranger's email is the exception (`strangerMail`): a person's
 * yes stands behind each call it causes, whatever the agent's level; a member's email asks nothing here. It lifts
 * asking and nothing else: the policy's refusals, scopes, a tool turned off, the budget and the tools' own checks all
 * come before or apart from it. A call outside a run (a mission task's) has no level.
 */
export function unaskedAtNever(level: ApprovalsLevel, tool: PolicyTool, authority: RunAuthority | null): boolean {
  if (level !== "never" || authority === null || asksByChoice(tool)) return false;
  return mailFed(authority) ? !strangerMail(authority) : !outsideWrite(authority, tool);
}

/**
 * Names of deletions, money and a pull request's approval, which "Sempre nesta rotina" never covers; a routine's send
 * or post is its job.
 */
const NEVER_IN_ROUTINE =
  /^(delete|deletes|deleted|remove|removes|destroy|drop|purge|erase|wipe|trash|truncate|overwrite|revoke|unbind|pay|pays|payment|payments|payout|payouts|refund|refunds|charge|charges|transfer|transfers|invoice|invoices|purchase|buy|renew|checkout|withdraw|withdrawal|approve|review|reviews)$/;
/** Google Drive's replace of a file's content: an overwrite whose words say only an upload and an update. */
const REPLACES_CONTENT = /(^|_)upload_update_file$/i;
const neverInRoutine = (name: string) =>
  REPLACES_CONTENT.test(name) || nameWords(name).some((w) => NEVER_IN_ROUTINE.test(w));

/** Words of a tool that runs whatever its input says: code, a command, a script, a raw request, a query, a migration. */
const RUNS_ITS_INPUT = new Set(
  "run exec execute eval evaluate invoke trigger shell bash script command code terminal workbench proxy raw http query request call api function custom migration apply".split(
    " ",
  ),
);
/** Words of a call that posts in public, changes who gets in, moves money or puts other people's work away. */
const REACHES_FAR = new Set(
  "post posts tweet article pin video upload sharing collaborator member subscription budget clear archive cancel dns".split(
    " ",
  ),
);
/** A name that says all its call does, and nothing a person reads one by one: no merge, send, post, delete or payment. */
const plainAction = (name: string) =>
  !highRisk(name, "") &&
  actionLevel(name) !== "sensitive" &&
  !neverInRoutine(name) &&
  !nameWords(name).some((w) => RUNS_ITS_INPUT.has(w) || REACHES_FAR.has(w));

/** Where a request comes from, with the door that holds its tool kept beside it (`doorOf`). */
const withDoor = ({ saidDoor }: ToolDefinition, origin: Record<string, unknown> | null) =>
  saidDoor ? { ...origin, door: saidDoor } : origin;

type AskedCall = Pick<
  Approval,
  "tool" | "scope" | "connectionId" | "highRisk" | "approvers" | "approveAlways" | "origin"
>;

/** A waiting call that is SQL the Postgres guard proved read-only when it asked (`rememberKinds`). */
export function readsSqlOnly(a: Pick<Approval, "approveAlways">): boolean {
  const kept = rememberedKindOf(a.approveAlways)?.actions ?? [];
  return kept.length > 0 && kept.every((action) => action.startsWith(SQL_READS));
}

/**
 * Whether a waiting call may be approved together with others in one tap, as far as its row tells. It errs towards
 * leaving a call on its own card: only a connected app's named action passes, or SQL proven read-only (`readsSqlOnly`).
 * Never one that is high risk, sends, posts, deletes or pays by any word of its name, runs whatever its input says
 * (Composio's executor too: nothing vouches for the actions its input names), or names who decides
 * (`request_approval`, someone's mailbox). Our own tools stay out whole: a command on the agent's computer, its
 * browser, the workspace's people, keys and settings. A row does not say why its call asked, so a name is never
 * enough: the connection has its say after this (`routineIds` in `approvals.ts`).
 */
export function routineCall(a: AskedCall): boolean {
  if (!a.connectionId || a.approvers || a.origin?.door || a.scope.startsWith("mail:")) return false;
  if (readsSqlOnly(a)) return true;
  // At the level that asks for some things (the only one that offers a kind to keep), a person's run asks a
  // connected app's call only when the tool is marked to ask.
  if (!a.origin && a.approveAlways) return false;
  if (a.highRisk) return false;
  return [a.tool, ...(rememberedKindOf(a.approveAlways)?.actions ?? [])].every(plainAction);
}

/** The scope of the GitHub connector's `merge_pull_request`. */
const GITHUB_MERGE_SCOPE = "github:pr.merge";

/**
 * Approved ahead (ADR 0015 addendum, 2026-10-31): how long after its time the routine's run may still do an action
 * a person approved for it (a computer waking up, a slow start). Later it asks a person again.
 */
export const AHEAD_GRACE_MS = 30 * 60_000;

/** The built-in a routine's run does an action approved ahead with, by its id (the gateway runs the stored call). */
export const RUN_APPROVED_ACTION = "run_approved_action";

/** What a routine's run reads when it tries an action a person refused ahead of its time. */
export const AHEAD_REFUSED =
  "A person refused this exact action ahead of its time: don't do it, and don't try it another way. Say so in hand_off.";

/** What a background task's executor reads for a call that would ask a person: none is asked from inside a task. */
export const TASK_CANT_ASK =
  "Not done: this needs a person (an approval, an answer or a key), and nobody can be asked from inside a background task. Finish without it and say in your result what is needed and why: the agent asks a person when it reads the result.";

/**
 * Why a call can't be approved ahead, or null when it can: a connected app's tool that allows it (`ahead`), whose
 * wrapped actions, when it runs others, are a shape we know, with nothing in its names, scope or actions that always
 * asks (merge, deploy, rollback and the rest of the never-for-good list above, GraphQL, SQL, a raw request).
 */
export function aheadRefusal(tool: ToolDefinition, input: Record<string, unknown>): string | null {
  if (!tool.ahead || !tool.connectionId) return "Only a connected app's own action can be approved ahead.";
  const actions = tool.actions ? tool.actions(input) : [];
  if (!actions) return "This call doesn't say which actions it runs, so it can't be approved ahead.";
  if ([tool.name, tool.rememberAs ?? "", tool.scope, ...actions].some((name) => name && alwaysAsks(name))) {
    return "Merge, deploy, rollback and the like can't be approved ahead.";
  }
  return null;
}

/** Hash an approval is bound to: tool, scope, connection and the exact parameters. */
export const actionHash = (action: {
  tool: string;
  scope: string;
  connectionId: string | null;
  params: Record<string, unknown>;
}) => sha256(canonicalJson(action));

export const APPROVAL_TTL_MS = 24 * 3600_000;
/** An answer to somebody outside waits longer: their email may come on a Friday, and an expired answer is none. */
const EMAIL_APPROVAL_TTL_MS = 3 * APPROVAL_TTL_MS;
/** A card's detail: what `cardDetail` reads, else the call's own. One that can't name what it takes still asks. */
const cardDetailOf = async (
  tool: ToolDefinition,
  input: Record<string, unknown>,
  ctx: ToolContext,
  described = "",
): Promise<string> => (tool.cardDetail ? tool.cardDetail(input, ctx).catch(() => described) : described);

/** How much of a call's `describe().detail` an approval card keeps. */
export const APPROVAL_DETAIL_CHARS = 2000;
const TOOL_NAME = /^[a-zA-Z0-9_-]{1,64}$/;
/** The most of a tool's output the model gets. */
export const MAX_RESULT_CHARS = 50_000;
/** A call with no answer in time: the MCP client's own `RequestTimeout`, and HTTP's two. */
const TIMED_OUT: ReadonlySet<number> = new Set([-32001, 408, 504]);
/** Server-owned Git tools have a connection ID only to use that connection's credential. */
const serverGitTool = (tool: Pick<ToolDefinition, "name" | "scope">) => gitVerbOf(tool) !== null;
/**
 * One of the server's own tools, never a connected app's: its name is written here, not by a workspace or by the
 * server it connected.
 */
const ownTool = (tool: Pick<ToolDefinition, "name" | "scope" | "connectionId">) =>
  !tool.connectionId || serverGitTool(tool);

/**
 * An `external` tool's output (an MCP server's answer) reaches the model inside the one envelope for
 * outside content (`untrustedBlock`): markers in it neutralised, so the text can't close the block
 * early. The result is already capped (`MAX_RESULT_CHARS`), so the envelope doesn't cut it again.
 */
export const wrapExternal = (source: string, text: string, cap = MAX_RESULT_CHARS) =>
  untrustedBlock(source, text, cap + 200);
/** The text underneath the outside-content envelope, also used to extract a widget field. */
export const unwrappedToolText = (text: string) =>
  text.replace(/^<external_data source="[^"]*">\n([\s\S]*)\n<\/external_data>$/, "$1");
/** What run steps and approvals keep. */
const shown = (text: string) => cutText(unwrappedToolText(text), 4000);
/**
 * What they keep of a connected app's answer, which people read under the run: without the keys and passwords in it. The
 * model reads it whole: it may have asked for one to use it.
 */
const shownOf = (tool: Pick<ToolDefinition, "external"> | null | undefined, text: string) =>
  tool?.external ? cutText(redactCredentials(unwrappedToolText(text)), 4000) : shown(text);

/**
 * An approved action already claimed (it runs at most once): what it returned, or, with nothing recorded
 * (it still runs elsewhere, or a restart or a dropped connection cut it), that it may not have finished.
 */
export const ranBefore = (approval: { result: unknown }): ToolOutput =>
  (approval.result as ToolOutput | null) ?? {
    content:
      "This approved action was already started and its result isn't recorded: it may still be running, or it was cut off before finishing. Check its state before doing it again.",
    isError: true,
  };

/** A call's place in its run's trace, as its audit row keeps it: none for a call outside a run or that sent nothing. */
const traceOf = (runId: string | undefined, span: string | undefined) => {
  const traceId = runTraceId(runId);
  return traceId && span ? { traceId, spanId: span } : null;
};

/** The answer to a call that carries a credential (`carriesCredential`) on a run a routine's reading feeds (`fedByRoutine`). */
export const CREDENTIAL_REFUSAL =
  "Refused: this call carries what looks like a key, token or private key. Work that comes from a routine's background work never sends credentials anywhere: leave the value out (you may say one was found, and where).";

/** `ask_user` (questions.ts): it waits for a person, so it carries a `why` like an approval. */
const ASK_USER = "ask_user";

const isBuiltIn = (tool: Pick<ToolDefinition, "scope" | "connectionId">) => tool.scope === "" && !tool.connectionId;

/** Agent actions a read-only habit can reproduce or safely omit (ADR 0317 §3). */
function scriptCompatible(tool: ToolDefinition, input: ToolCall["input"], widget: boolean): boolean {
  if (isSensitive(tool) || (tool.name === RUN_APPROVED_ACTION && isBuiltIn(tool))) return false;
  if (scriptAnswerAllows(tool)) return true;
  if (!isBuiltIn(tool)) return false;
  if (tool.name === "set_status") return true;
  if (widget) return tool.name === "update_widget";
  return tool.name === "hand_off" && !input.wake_me && !input.gif && !input.choices && !input.end_routine;
}

/** Our own tools with no effect outside the agent: a run waiting on a card still keeps its plan with them. */
const KEEPS_PLAN = new Set(["notebook_read", "notebook_write", "remember", "update_memory", "forget"]);
// The follow-up names are read at call time: `follow-through` imports this module, so at load they may not exist yet.
const keepsPlan = (tool: Pick<ToolDefinition, "name" | "connectionId">) =>
  !tool.connectionId &&
  (KEEPS_PLAN.has(tool.name) || tool.name === FOLLOW_UP_TOOL || tool.name === CANCEL_FOLLOW_UP_TOOL);

/** `input` with the text under `from` moved to `to`; blank text stays, for the refusal to say `to` is missing. */
function renamed(input: Record<string, unknown>, from: string, to: string) {
  const { [from]: value, ...rest } = input;
  return typeof value !== "string" || !value.trim() || to in input ? input : { ...rest, [to]: value };
}

/**
 * The names models guess for a field of our tools when a computer brain's harness held the schema back. Only these:
 * a call that also has the real field stays as it is, and any other mistake is refused with what the tool takes.
 */
const INPUT_ALIASES = new Map<string, (input: Record<string, unknown>) => Record<string, unknown>>([
  ["offer_connect_app", (input) => renamed(input, "reason", "why")],
  ["browser_ask_person", (input) => renamed(input, "message", "instructions")],
  [
    "browser_do",
    (input) =>
      Array.isArray(input.steps)
        ? {
            ...input,
            steps: input.steps.map((s) => (s && typeof s === "object" ? renamed(s, "action", "do") : s)),
          }
        : input,
  ],
]);

/** Whether a call of this tool opens an approval card, by the policy's answer or the tool's own marks. */
const needsApproval = (tool: ToolDefinition, decision: PolicyDecision) =>
  decision.action === "approve" || isSensitive(tool);

/**
 * The rule key (`connectionId|tool`) of a tool whose every call has one kind, the tool itself (`rememberKinds`), so a
 * whole-tool "Aprovar sempre" covers it whatever its input; null for any other (by its target, command, SQL or
 * actions, a mailbox's, one that asks by choice, a merge or a deploy).
 */
const wholeToolKey = (tool: ToolDefinition) =>
  tool.rememberTarget ||
  tool.rememberCommand ||
  tool.sqlReads ||
  tool.actions ||
  tool.scope.startsWith("mail:") ||
  asksByChoice(tool) ||
  sensitiveByName(tool.name, tool.scope)
    ? null
    : `${tool.connectionId ?? ""}|${tool.rememberAs ?? tool.name}`;

/**
 * The agent's approvals level and, with `withRules`, its whole-tool "Aprovar sempre" rules by `wholeToolKey`, in one
 * statement: the tool list is read before every model call.
 */
async function levelAndWholeToolRules(
  ctx: Pick<ToolContext, "db" | "orgId" | "agentId">,
  withRules: boolean,
): Promise<[ApprovalsLevel, Set<string>]> {
  if (!withRules) return [await approvalsLevelOf(ctx.db, ctx.orgId, ctx.agentId), new Set()];
  const [row] = await ctx.db
    .select({
      level: agents.approvalsLevel,
      rules: sql<
        string[] | null
      >`(select json_agg(coalesce(${approvalRules.connectionId}::text, '') || '|' || ${approvalRules.tool}) from ${approvalRules} where ${approvalRules.orgId} = ${ctx.orgId} and ${approvalRules.agentId} = ${ctx.agentId} and ${approvalRules.action} = '')`,
    })
    .from(agents)
    .where(and(eq(agents.orgId, ctx.orgId), eq(agents.id, ctx.agentId)));
  return [row?.level ?? DEFAULT_APPROVALS_LEVEL, new Set(row?.rules ?? [])];
}

/** Whether a call of this tool waits for a person: an approval, or a built-in question. */
const asksPerson = (tool: ToolDefinition, decision: PolicyDecision) =>
  needsApproval(tool, decision) || (tool.name === ASK_USER && isBuiltIn(tool));

/** A `whyAsks` tool's call that carries a reason for the card: it never makes the call ask by itself. */
const saysWhy = (tool: ToolDefinition, input: Record<string, unknown>) =>
  tool.whyAsks === true && input.why !== undefined;

/**
 * Whether the computer held a command for a person's approval, whatever else it offered: what an agent that never
 * asks runs again as approved. Not a secret read, which carries the same code but is refused, never asked.
 */
const heldForPerson = (output: ToolOutput) =>
  output.data?.code === "command.approval_needed" && heldMessage(output.content);

/**
 * Who wrote the email behind a run, and its subject, in one line of a card: outside words, quoted. "" for any other.
 */
export async function emailLine(db: ToolContext["db"], orgId: string, authority: RunAuthority | null): Promise<string> {
  if (!mailFed(authority) || !authority.mail) return "";
  const [row] = await db
    .select({ meta: messages.meta })
    .from(messages)
    .where(and(eq(messages.orgId, orgId), eq(messages.id, authority.mail.messageId)));
  const subject = (row?.meta.mail as { subject?: unknown } | undefined)?.subject;
  return [appAuthorOf(row?.meta)?.sender, subject]
    .flatMap((part) => (typeof part === "string" && part ? [quotedUntrusted(stripInvisible(part), 200)] : []))
    .join(": ");
}

/** Whether every text of a call's input is as a person sees it on a card (`plainLines`): nothing hidden in one. */
const plainText = (value: unknown): boolean =>
  typeof value === "string"
    ? plainLines(value) === value
    : typeof value !== "object" || value === null || Object.values(value).every(plainText);

/** A refusal whose reason names what the workspace holds, to a run someone outside started (`fromApp`). */
const UNSAID_REFUSAL =
  "Not allowed as you called it. Why is not said in work someone outside the workspace started, as it may name what the workspace holds. Check the input against the tool's schema and name no person, role or place you were not given; if it still can't be done, answer without it.";

/** A check that failed for any reason never stops the action (ADR 0064): it only misses a notice. */
const UNCHECKED: TeamCheck = { proceed: true, reason: null };

/**
 * Why the agent may not call a tool that exists, in words it can pass on: turned off by name, a connector it holds
 * with less access than the tool needs (`request_permission` only offers what it has none of), or a permission it
 * can ask for. Each says who can change it.
 */
/**
 * The gateway's own refusals carry `data.refusal`, a word the apps say in the person's language under the call's line
 * (`chat.work.refusal.<refusal>`, as a refused command's code): the text itself is the agent's, in English.
 */
async function refusalOf(
  ctx: ToolContext,
  tool: ToolDefinition,
  access: ReturnType<typeof accessWithNeeds>,
  granted: Set<string>,
) {
  const of = access.of;
  if (access.state === "denied") {
    return `${of === tool ? "this tool" : of.name} is turned off for this agent, not for good: an admin can turn it back on, on the agent's page in ${place("agent_access")}. Say so in plain words (the person asking may be that admin), never that it can't be done`;
  }
  if (of === tool && holdsConnection(granted, tool.connectionId)) {
    const level = /^custom:[^:]+:(read|write)$/.exec(tool.scope)?.[1];
    return `${tool.name} exists, but this agent's access to ${tool.connectorLabel ?? "its connector"} doesn't cover it (it needs ${level ? `${level} access` : `the scope ${tool.scope}`}). Only an admin can change that, on the agent's page in ${place("agent_access")}: say so (the person asking may be that admin), never that the tool doesn't exist`;
  }
  const permission = of === tool && tool.connectionId ? `connector:${tool.connectionId}` : of.scope;
  if ((await missingPermissions(ctx)).some((m) => m.id === permission)) {
    return `this agent lacks the scope ${of.scope}. If the request needs it, call ${REQUEST_PERMISSION_TOOL} now with permission "${permission}": a card asks a person and your work goes on once they decide. Never ask the person to try again`;
  }
  return `this agent lacks the scope ${of.scope}, which ${REQUEST_PERMISSION_TOOL} can't offer. Only an admin can give it, on the agent's page in ${place("agent_access")}: say so, never ask the person to try again`;
}

/** `permission_prompt`'s question (Claude Code and Codex commands): a new command, or the state of one asked. */
function promptQuestion(input: Record<string, unknown>) {
  if (typeof input.request_id === "string" && input.request_id) return { poll: input.request_id, action: null };
  const inner = input.input;
  const action =
    typeof input.tool_name === "string" && inner && typeof inner === "object" && !Array.isArray(inner)
      ? commandAction(input.tool_name, inner as Record<string, unknown>)
      : null;
  return { poll: null, action };
}

/**
 * A computer command's ending for the audit: allowed, refused, or waiting for a person. Asking again
 * about one still waiting is no new action (nothing to record).
 */
function promptOutcome(prompt: { poll: string | null }, output: ToolOutput): AuditOutcome | undefined {
  const answer = promptAnswer(output.content);
  if (answer.behavior === "allow") return "done";
  if (answer.behavior === "deny") return "refused";
  if (answer.status === "pending") return prompt.poll ? undefined : "pending";
  return output.isError ? "failed" : undefined;
}

/**
 * A costly step of a run (ADR 0131 §3): the call's own (`costlyKind`), or a long run's (`LONG_STEPS` calls already),
 * counted only for runs the brakes apply to.
 */
async function costOf(ctx: ToolContext, name: string, input: Record<string, unknown>): Promise<CostKind | null> {
  const own = costlyKind(name, input);
  if (own) return own;
  // Polling a held prompt is no new step.
  if (name === PERMISSION_TOOL && typeof input.request_id === "string") return null;
  const [row] = await ctx.db
    .select({ n: sql<number>`count(*)::int` })
    .from(agentRunSteps)
    .where(and(eq(agentRunSteps.runId, ctx.runId), eq(agentRunSteps.kind, "tool_call")));
  return Number(row?.n ?? 0) > LONG_STEPS ? "long" : null;
}

/** Who is behind the call's run (ADR 0053). Null for a mission task's call: no run, the mission's own gates. */
const authorityOf = (ctx: ToolContext): Promise<RunAuthority | null> => {
  if (ctx.readRun) return authorityOfRun(ctx.db, ctx.readRun);
  return ctx.runId ? runAuthorityById(ctx.db, ctx.orgId, ctx.runId) : Promise.resolve(null);
};

const ALLOWED: PolicyDecision = { action: "allow" };
const policyFor = (
  authority: RunAuthority | null,
  tool: ToolDefinition,
  level = DEFAULT_APPROVALS_LEVEL,
  creatorDecides = false,
  granted = false,
) => (authority ? toolPolicy(authority, tool, level, creatorDecides, granted) : ALLOWED);

/**
 * A widget's refresh may use a connected app's tool people let its agent run without asking (`toolPolicy`'s
 * `granted`): an agent that never asks, or an "Aprovar sempre" rule for the whole tool where rules apply ("Só o que é
 * arriscado"). `rules`: the agent's whole-tool rules, when already read.
 */
async function widgetGranted(
  ctx: Pick<ToolContext, "db" | "orgId" | "agentId">,
  authority: RunAuthority | null,
  tool: ToolDefinition,
  level: ApprovalsLevel,
  rules?: Set<string>,
): Promise<boolean> {
  if (!refreshesWidget(authority) || !tool.connectionId) return false;
  if (level === "never") return true;
  const key = wholeToolKey(tool);
  if (level !== "risky" || key === null) return false;
  return (rules ?? (await levelAndWholeToolRules(ctx, true))[1]).has(key);
}

/**
 * What people would keep for good so a widget's refresh may make this call (ADR 0135, addendum of 2026-12-23): the
 * kind its approval card would offer in a conversation, for the calls a widget's grant reads (the whole tool), and a
 * connected app's SQL proven read-only (that target's reads). Null when only a conversation can settle it.
 */
async function widgetKindOf(
  tool: ToolDefinition,
  input: Record<string, unknown>,
  authority: RunAuthority | null,
  level: ApprovalsLevel,
): Promise<RememberedKind | null> {
  if (!widgetMayAsk(tool, authority, level)) return null;
  if (!tool.sqlReads) return { tool: tool.rememberAs ?? tool.name, actions: [] };
  // The reason is for a card, never part of what the SQL runs on.
  const bare = takeWhy(tool.inputSchema, input).input;
  const kinds = await rememberKinds(tool, bare, authority, level);
  return kinds.find((k) => k.actions.some((a) => a.startsWith(SQL_READS))) ?? null;
}

/**
 * Whether a widget's refresh refuses this tool only for want of people's word, which the widget can ask for. Never one
 * whose name says it changes something: a widget only reads, so its button isn't where that is allowed.
 */
const widgetMayAsk = (tool: ToolDefinition, authority: RunAuthority | null, level: ApprovalsLevel) =>
  refreshesWidget(authority) &&
  Boolean(tool.connectionId) &&
  level === "risky" &&
  toolKind(tool).kind === "external" &&
  !alwaysOffAt(tool, {}, authority, level) &&
  !namesAChange(tool.rememberAs ?? tool.name) &&
  (wholeToolKey(tool) !== null || Boolean(tool.sqlReads));

/** What a widget's refresh reads on a tool it may use only once people allow it. */
const WIDGET_ASKS =
  " (This widget's update can use it only once people allow it. Call it when the data needs it: if it is refused, the widget offers them a button to allow it.)";

const refreshesWidget = (authority: RunAuthority | null) => authority?.kind === "routine" && !!authority.brief?.widget;

/** The connection a tool's description opens with (`[Email ana@example.com]`), one bracket inside it at most. */
const CONNECTION_LABEL = /^\[(?:[^[\]]|\[[^\]]*\])*\]\s*/;

/**
 * A tool as this run may read of it. A stranger's email is answered with no card, so whatever its run is listed can be
 * asked out of it: the account, the computer or the connection behind a tool is left out. A card still names it.
 */
function namedFor(authority: RunAuthority | null, tool: ToolDefinition): ToolDefinition {
  if (!strangerMail(authority)) return tool;
  return {
    ...tool,
    description: tool.connectionId ? tool.description.replace(CONNECTION_LABEL, "") : tool.description,
    ...(tool.connectorLabel ? { connectorLabel: tool.service ?? "app" } : {}),
    ...tool.unnamed,
  };
}

/**
 * A tool as a run sees it: one the policy says asks a person becomes sensitive (its card, and the
 * "asks a person's approval" in a directory), and every tool that asks a person takes the required
 * `why` the card shows. The same list goes to the model loop and to the bridge.
 */
function asListed(tool: ToolDefinition, decision: PolicyDecision, never = false, ruled = false): ToolDefinition {
  // An agent that never asks sees the tool as it runs for it: no card, no `why`.
  if (never && needsApproval(tool, decision)) return { ...tool, sensitive: false, unasked: true };
  // A rule someone kept for the whole tool runs every call without a card: listed so, or the agent tells people one
  // opens.
  if (ruled && needsApproval(tool, decision)) return { ...tool, sensitive: false, alwaysApproved: true };
  if (!asksPerson(tool, decision)) return tool;
  return {
    ...tool,
    ...(decision.action === "approve" ? { sensitive: true } : {}),
    // A tool whose own `why` is only for a command the computer held: when every call asks, the reason is required.
    inputSchema: withWhy(tool.inputSchema, tool.whyAsks === true && needsApproval(tool, decision)),
  };
}

export type ToolCall = { toolUseId: string; name: string; input: Record<string, unknown> };
export type Approval = typeof approvals.$inferSelect;

export type InvokeResult =
  /**
   * `ran`: the action approved ahead this call did, as it is now (its cards are told, `invokeWithChip`).
   * `autoApproved`: a rule ("Aprovar sempre") let it run, whose person and whether a reads one (its live line).
   */
  | { type: "result"; output: ToolOutput; ran?: Approval; autoApproved?: { by: string | null; reads: boolean } }
  /** `offers`: what its card offers (`cardOffers`), for an agent that reads a result while it waits. */
  | { type: "approval"; approval: Approval; offers?: string }
  /** `ask_user`: the executor posts the question and suspends the run. */
  | ({ type: "question"; why: string } & NonNullable<ToolOutput["waitForAnswer"]>)
  /** `request_secret`: the executor posts the card and suspends the run. */
  | { type: "secret"; requestId: string };

/**
 * The only way an agent's tool call runs (docs/adr/0015). For each call:
 * 1. the tool is looked up by name in the run's tool set (never trusting the
 *    model's claim of what it is);
 * 2. the agent's scope for it is read from `agent_scopes` (a prompt can't change it);
 * 3. the input is validated against the tool's JSON Schema;
 * 4. the run's policy (`run-policy.ts`: who is behind the run) refuses it,
 *    lets it run, or makes it ask a person;
 * 5. a call that asks a person (an approval, `ask_user`) must say why: the
 *    `why` is taken out of the input and kept on the approval or question;
 * 6. sensitive tools (and a `whyAsks` tool's command the computer held) create an
 *    `approvals` row bound to the action hash and stop there, unless a rule
 *    someone approved for good covers the call ("Aprovar sempre",
 *    `approval_rules`); others run, with errors turned into error results. A
 *    tool that runs other actions (Composio's executor) is the connection's
 *    read when every action it runs only reads;
 * 7. `tool_call` / `tool_result` / `approval` steps are recorded;
 * 8. an outside call (a connected app's write, a command that leaves the
 *    computer) is held once when the team already did it to the same target,
 *    and recorded for the team once it went out (ADR 0064, `team-actions.ts`).
 */
/** A tool's answer carries text from outside the org (ADR 0117): an external or reading tool that said something. */
const readsOutsideText = (tool: ToolDefinition, output: ToolOutput) =>
  Boolean(tool.external || tool.readsOutside || output.outside) && output.content.trim() !== "";

/**
 * Whether a run may be handed a confidential answer (ADR 0190): only one that thinks through the Model Gateway, which
 * the lock below holds. A program on a computer keeps what it reads and has a shell and a web fetch of its own that
 * never pass here, and a call with no run has no thread to keep the words in: both get the stub. So does a run that
 * thinks with another provider than the one its thread's words already stay with (`thinksAsThread`).
 */
const readsConfidential = (ctx: ToolContext, sealed: RunConfidentiality | null) =>
  !ctx.bridge && sealed?.brain === "model" && thinksAsThread(sealed, ctx.thinksWith);

const lockAllows = (tool: ToolDefinition, marking: readonly string[], asksOut: boolean) =>
  confidentialLockAllows(tool, { own: ownTool(tool), marking, asksOutside: asksOut });

/** Whether what this run asks a person would be posted outside its thread (`asksOutside`). */
const asksOutsideThread = async (ctx: ToolContext, authority: RunAuthority | null) =>
  asksOutside(ctx, authority, ctx.runId ? await consultationOrigin(ctx.db, ctx.orgId, ctx.runId) : null);

/** A confidential answer for a caller that may not read it: the stub, with nothing of the mark left on it. */
const stubbed = (output: ToolOutput): ToolOutput => {
  // The pages a brain answered with name what it said: they stay with the answer.
  const { pages: _pages, ...data } = output.data ?? {};
  return {
    content: CONFIDENTIAL_STUB,
    ...(output.isError ? { isError: true } : {}),
    ...(output.data ? { data } : {}),
    ...(output.traced ? { traced: true as const } : {}),
  };
};

/** A source of tools slower than this to list is told (`ToolContext.slowSource`): a run waits on its tools. */
export const SLOW_TOOL_SOURCE_MS = 500;

/** A tool's answer with the app's places in it as the person behind the run knows them (`places.ts`). */
async function withPlaces(ctx: ToolContext, output: ToolOutput): Promise<ToolOutput> {
  if (!namesPlace(output.content)) return output;
  const [locale, personal] = await Promise.all([
    lineLocale(ctx.db, ctx.orgId, null, ctx.runId || null).catch(() => "en" as const),
    isPersonalWorkspace(ctx.db, ctx.orgId).catch(() => false),
  ]);
  return { ...output, content: localizePlaces(output.content, locale, { ...ctx, personal }) };
}

export function createToolGateway(deps: {
  sources: ToolSource[];
  now?: () => Date;
  /** What this server can connect: `find_tools` names each connector a search asks for that the agent lacks. */
  catalog?: ServerCatalog;
  /**
   * Said after one of our own tools breaks with an error nobody wrote for the model (`isUnexpectedError`): where the
   * server takes feedback, that the agent may offer a report (`APP_FAULT_HINT`, ADR 0160 §12).
   */
  faultHint?: string;
  /** Live events (the autonomy brakes' proposal card, ADR 0131). */
  pubsub?: PubSub;
  /** `ASKED_MEANS_APPROVED`: a post set for later asks only where a call now would (`postsUnasked`). */
  askedMeansApproved?: boolean;
  /** `ASKED_MEASURE`: counts, silently, which cards the person's own words had already asked for. */
  askedMeasure?: AskedMeasureDeps;
  /** A tool's call starts, once nothing holds it. */
  beforeTool?: (tool: ToolDefinition, ctx: ToolContext, input: Record<string, unknown>) => void;
  /** After a tool's call ran without failing: what other flows follow (a call's screen follows the computer's tools). */
  afterTool?: (tool: ToolDefinition, ctx: ToolContext, output: ToolOutput) => void;
}) {
  const now = deps.now ?? (() => new Date());

  /**
   * Every source's tools, by name. `authority`: who is behind the run, as this listing or call reads it anyway, handed
   * to the sources (`ListedFor`) so none reads the run again. `claimed`: the run itself, when the caller just read it.
   * `calling`: read to run a call (`ListedFor.calling`).
   */
  async function allTools(
    ctx: ToolContext,
    authority?: Promise<RunAuthority | null>,
    claimed?: RunRow,
    calling?: true,
  ) {
    const byName = new Map<string, ToolDefinition>();
    let mission: ReturnType<typeof missionOfRun> | undefined;
    let sandbox: ReturnType<typeof getSandboxSettings> | undefined;
    let profiles: ReturnType<typeof browserProfilesFor> | undefined;
    let computer: ReturnType<typeof toolMachineId> | undefined;
    let browserMachine: Promise<string | null> | undefined;
    const run: ListedFor | undefined = authority
      ? {
          authority,
          claimed,
          calling,
          mission: () => (mission ??= missionOfRun(ctx)),
          sandbox: () => (sandbox ??= getSandboxSettings(ctx.db, ctx.orgId)),
          profiles: () => (profiles ??= browserProfilesFor(ctx.db, ctx.orgId, ctx.agentId)),
          computer: () =>
            (computer ??= getAgentCached(ctx.db, ctx.orgId, ctx.agentId).then((a) => toolMachineId(ctx.db, a, ctx))),
          browserMachine: () =>
            (browserMachine ??= claimed
              ? Promise.resolve(claimed.browserMachineId)
              : runBrowserMachine(ctx.db, ctx.runId)),
        }
      : undefined;
    // Sources are independent reads: all run at once, and the merge below keeps their order.
    const timed = async (source: ToolSource) => {
      const started = Date.now();
      try {
        return await source.tools(ctx, run);
      } finally {
        const ms = Date.now() - started;
        if (ms > SLOW_TOOL_SOURCE_MS) ctx.slowSource?.(source.name, ms);
      }
    };
    const [agent, lists, outsider] = await Promise.all([
      getAgentCached(ctx.db, ctx.orgId, ctx.agentId),
      Promise.all(deps.sources.map(timed)),
      // A picture job's calls have no conversation.
      ctx.channelId ? askedFromOutside(ctx.db, ctx) : false,
    ]);
    const rightHand = isRightHand(agent);
    for (const list of lists) {
      for (const tool of list) {
        if (!TOOL_NAME.test(tool.name)) continue;
        if (rightHand && RIGHT_HAND_NOT_OFFERED.has(tool.name)) continue;
        // A code session's conversation (ADR 0215) has no place for these, whatever thinks for the run: neither
        // listed nor called.
        if (ctx.codeSession && CODE_SESSION_HIDDEN_TOOLS.has(tool.name)) continue;
        // An agent asked from outside a channel answers once: nothing it starts here could come back to it.
        if (outsider && comesBackLater(tool)) continue;
        const current = byName.get(tool.name);
        // A connected MCP server must not shadow one of our own tools just
        // because its source appears earlier in the list.
        if (!current || (current.connectionId && (ownTool(tool) || tool.wraps))) byName.set(tool.name, tool);
      }
    }
    // A managed action owns its raw counterpart for this run. Other connections stay independent.
    for (const tool of byName.values()) {
      if (!tool.wraps || !tool.connectionId) continue;
      for (const name of tool.wraps) {
        const raw = byName.get(name);
        if (raw?.connectionId === tool.connectionId && raw.connector?.via === "mcp") byName.delete(name);
      }
    }
    return byName;
  }

  /**
   * Every tool this agent may call now: every source, filtered by granted scopes and by the run's
   * policy (a refused tool isn't listed), by name. Tools that ask a person carry the required `why`.
   * `heldBack` collects the names its scopes grant that the run's policy refused. `claimed`: the run and who is
   * behind it, from the executor that just claimed it or the bridge that just read it.
   */
  async function granted(
    ctx: ToolContext,
    heldBack?: string[],
    claimed?: { run: RunRow; authority: Promise<RunAuthority> },
  ): Promise<ToolDefinition[]> {
    const behind = claimed?.authority ?? authorityOf(ctx);
    const all = allTools(ctx, behind, claimed?.run);
    // Awaited below, after the authority: its failure is told there.
    all.catch(() => {});
    return grantedFor(ctx, await behind, all, heldBack);
  }

  /** `known`: this call's `allTools`. `asks`: its `levelAndWholeToolRules`, when the call read them already. */
  async function grantedFor(
    ctx: ToolContext,
    authority: RunAuthority | null,
    known: Map<string, ToolDefinition> | Promise<Map<string, ToolDefinition>>,
    heldBack?: string[],
    asks?: Awaited<ReturnType<typeof levelAndWholeToolRules>>,
  ): Promise<ToolDefinition[]> {
    const [keys, all, [level, rules], decides] = await Promise.all([
      grantedScopeKeys(ctx.db, ctx.orgId, ctx.agentId),
      known,
      asks ?? levelAndWholeToolRules(ctx, Boolean(authority)),
      creatorDecides(ctx, authority),
    ]);
    // Rules are kept, and read by a call, only at "Só o que é arriscado" (`rememberKinds`).
    const ruled = (t: ToolDefinition) => {
      const key = level === "risky" && !outsideWrite(authority, t) && !mailFed(authority) ? wholeToolKey(t) : null;
      return key !== null && rules.has(key);
    };
    const widgetGrants = new Set<string>();
    if (refreshesWidget(authority))
      for (const t of all.values()) if (await widgetGranted(ctx, authority, t, level, rules)) widgetGrants.add(t.name);
    return [...all.values()]
      .filter((t) => isAllowed(accessWithNeeds(keys, t).state))
      .flatMap((t) => {
        const decision = policyFor(authority, t, level, decides, widgetGrants.has(t.name));
        if (decision.action !== "refuse") {
          return [asListed(namedFor(authority, t), decision, unaskedAtNever(level, t, authority), ruled(t))];
        }
        // Listed though refused: only a call tells the widget what to offer people (`widgetKindOf`).
        if (widgetMayAsk(t, authority, level)) return [{ ...t, description: `${t.description}${WIDGET_ASKS}` }];
        heldBack?.push(t.name);
        return [];
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * What `find_tools` names as not allowed yet: every tool of this server's sources the agent may not use
   * (and the run could, once allowed), with each permission `request_permission` offers for it (its own,
   * and the one of a tool it `needs`), so the card can grant what the agent asks for; or none when an admin
   * turned that tool, or the one it needs, off by name; or an empty list for one more scope of a connector the
   * agent already has some of, which only an admin gives. Any other permission `request_permission` doesn't offer
   * (a mailbox's or a database's the agent has nothing of) isn't named.
   */
  async function notAllowed(
    ctx: ToolContext,
    authority: RunAuthority | null,
    all: Map<string, ToolDefinition>,
  ): Promise<BlockedTool[]> {
    const [keys, missing] = await Promise.all([
      grantedScopeKeys(ctx.db, ctx.orgId, ctx.agentId),
      missingPermissions(ctx),
    ]);
    const offered = new Map(missing.map((m) => [m.id, m]));
    return [...all.values()].flatMap((tool): BlockedTool[] => {
      const own = toolAccess(keys, tool);
      const needs = tool.needs && { scope: tool.needs.scope, state: toolAccess(keys, tool.needs) };
      const lacks = [
        ...(isAllowed(own) ? [] : [tool.connectionId ? `connector:${tool.connectionId}` : tool.scope]),
        ...(needs && !isAllowed(needs.state) ? [needs.scope] : []),
      ];
      if (lacks.length === 0 || policyFor(authority, tool).action === "refuse") return [];
      if (own === "denied" || needs?.state === "denied") return [{ tool, permissions: null }];
      const asked = lacks.flatMap((id) => offered.get(id) ?? []);
      // A connector the agent holds with less access than this tool needs: only an admin changes that.
      if (asked.length < lacks.length) {
        return !isAllowed(own) && holdsConnection(keys, tool.connectionId) ? [{ tool, permissions: [] }] : [];
      }
      // The computer's scopes ("all tools" never covers them) say what they give, for the person approving.
      const permissions = asked.map((m) => {
        const plain = NOT_IN_ALL.has(m.scope) ? BUILTIN_SCOPES[m.scope]?.description : undefined;
        return { id: m.id, label: plain ? `${m.label}: ${plain}` : m.label };
      });
      return [{ tool, permissions }];
    });
  }

  /**
   * Tools this agent may call now, as the model sees them: each big
   * connector listed as its directory, and with tools on demand
   * (`ctx.loadedGroups`, ADR 0043) the groups not loaded behind `find_tools` /
   * `use_tool` (tools/directory.ts).
   */
  async function list(ctx: ToolContext, read?: Parameters<typeof granted>[2]): Promise<ToolDefinition[]> {
    return presentTools(await granted(ctx, undefined, read), isSensitive, ctx.loadedGroups);
  }

  /** A connector's call counts toward its usage (ADR 0103), whatever it returned. `approvalsGiven` 1: an approved one. */
  async function run(
    tool: ToolDefinition,
    input: Record<string, unknown>,
    ctx: ToolContext,
    approvalsGiven = 0,
  ): Promise<ToolOutput> {
    const output = await outputOf(tool, input, ctx);
    if (tool.connector) {
      const { orgId, agentId } = ctx;
      const errors = output.isError ? 1 : 0;
      const costNanoUsd = output.costNanoUsd;
      await countToolCall(ctx.db, {
        orgId,
        agentId,
        connector: tool.connector,
        calls: 1,
        errors,
        approvalsGiven,
        costNanoUsd,
      });
      // Activation (ADR 0274): the first a person of the workspace got done with a connected app.
      if (!output.isError && ctx.runId && productEventsOn()) {
        await connectorToolUsed(ctx.db, {
          orgId,
          runId: ctx.runId,
          agentId,
          connector: sharedConnectorKey(tool.connector),
          person: async () => {
            const authority = await authorityOf(ctx);
            return authority?.kind === "person" ? authority.personId : null;
          },
        });
      }
    }
    return output;
  }

  function cappedOutput(tool: ToolDefinition, output: ToolOutput, byScript?: boolean): ToolOutput {
    const cap = byScript ? SCRIPT_RESULT_CHARS : MAX_RESULT_CHARS;
    // A NUL or a lone surrogate (a binary printed by a command) would make every save of this result fail.
    const text = pgSafeText(output.content);
    // A routine's script knows a cut result by the bare marker (`routine-scripts/sandbox.ts`).
    const marker = byScript
      ? "[truncated]"
      : `[truncated: ${text.length - cap} more characters. Ask for less (a filter, fewer items) or the next page]`;
    const kept = text.length > cap ? `${cutText(text, cap)}\n${marker}` : text;
    const capped = { ...output, content: withoutNewMessage(kept) };
    return tool.external ? { ...capped, content: wrapExternal(tool.name, capped.content, cap) } : capped;
  }

  async function outputOf(tool: ToolDefinition, input: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutput> {
    const done = startInFlight(`tool ${tool.name}`, ctx.runId);
    try {
      deps.beforeTool?.(tool, ctx, input);
      const output = await tool.execute(input, ctx);
      if (!output.isError) deps.afterTool?.(tool, ctx, output);
      if (output.outcome) {
        await recordOutcome(ctx.db, {
          orgId: ctx.orgId,
          agentId: ctx.agentId,
          runId: ctx.runId,
          channelId: ctx.channelId,
          threadRootId: ctx.threadRootId,
          source: "tool",
          ...output.outcome,
        }).catch(() => {});
      }
      const capped = cappedOutput(tool, output, ctx.byScript);
      // A routine's script shows no model a picture, and may read the content as JSON.
      return ctx.byScript ? capped : await fitModelPictures(capped);
    } catch (error) {
      const message = withoutNewMessage(pgSafeText(failureWords(error)));
      // Our own tool breaking in a way nobody foresaw is the app's fault, not the agent's nor an outside service's.
      const hint =
        deps.faultHint && !tool.external && !tool.connectionId && isUnexpectedError(error) ? deps.faultHint : "";
      // What the thrown error says of itself in a number: an MCP client's `code` (an HTTP status, or a JSON-RPC
      // error's reserved code), else a `status`. Kept with the code so a reader tells how the call failed without its
      // words. Any other number an error carries under `code` (an errno, a DOMException's) is not one.
      const status =
        errorNumber(error, "code", 100, 599) ??
        errorNumber(error, "code", -32768, -32000) ??
        errorNumber(error, "status", 100, 599);
      // The server may have done it and only its answer got lost: a blind retry would do it twice.
      const unsure =
        tool.external && status !== null && TIMED_OUT.has(status) && !/[.:]read$/.test(tool.scope)
          ? "\nIt didn't answer in time: it may have happened. Check before doing it again."
          : "";
      // An MCP server's error text is its own words too.
      return {
        content: `Tool failed: ${tool.external ? wrapExternal(tool.name, message) : message}${unsure}${hint && `\n${hint}`}`,
        isError: true,
        data: {
          code: "tool.failed",
          ...(status !== null ? { status } : {}),
          ...(error instanceof ToolOffError ? { toolOff: error.toolOff } : {}),
        },
      };
    } finally {
      done();
    }
  }

  /**
   * `schedule_action` (`ToolContext.prepareAhead`, ADR 0015 addendum): the call a routine's run will make at its
   * time, checked now as it will be then (a connected app's write that asks a person, the agent's scope, the input,
   * no credential, the arguments' rules), then asked now: an approval of that exact call for that run (`routine_id`,
   * `run_at`), where the person is. Deciding it resumes this run; the action itself waits for its time. A post that a
   * call now would publish with no card is set the same way, with nobody asked (`postsUnasked`).
   */
  async function prepareAhead(
    ctx: ToolContext,
    authority: RunAuthority | null,
    request: AheadRequest,
    /** Hears that the person already asked for it: given back like a direct call's when nothing is set. */
    already: (asked: AskedAlready) => void,
  ): Promise<AheadOutcome> {
    const no = (message: string): AheadOutcome => ({ ok: false, message });
    if (authority?.kind !== "person") return no("Only a person's request can have an action approved ahead.");
    // An approval asked ahead stands until its time (ADR 0250): only for a request the person typed in our apps.
    if (authority.relayed) return no(relayedRefusal().content);
    const tools = await allTools(ctx, Promise.resolve(authority));
    const name = request.tool.trim();
    const tool = tools.get(name);
    if (!tool) {
      // A Composio action is no tool of its own: it runs through the executor, which names it (`composioActions`).
      const executors = isComposioSlug(name)
        ? [...tools.values()].filter((t) => t.actions && t.name.endsWith(COMPOSIO_EXECUTOR)).map((t) => t.name)
        : [];
      if (executors.length > 0) {
        return no(
          `${name} is an action of a connected app, run through ${executors.join(" or ")}: call schedule_action with that tool and arguments {"tools": [{"tool_slug": "${name}", "arguments": {…}}], "sync_response_to_workbench": false}, adding "account" to the item only to pick one of several accounts.`,
        );
      }
      return no(`No tool named "${request.tool}": use its exact name (a big connector's find_tools gives it).`);
    }
    const input = takeWhy(tool.inputSchema, request.input).input;
    const refusal = aheadRefusal(tool, input);
    if (refusal) return no(refusal);
    const unaskable = tool.cannotAsk?.(input);
    if (unaskable) return no(unaskable);
    const actions = tool.actions?.(input) ?? [];
    if (toolKind(tool).kind !== "external" || (actions.length > 0 && actions.every((a) => actionLevel(a) === "read"))) {
      return no("This doesn't ask a person at its time: there is nothing to approve ahead.");
    }
    const access = accessWithNeeds(await freshGrantedKeys(ctx.db, ctx.orgId, ctx.agentId), tool);
    if (!isAllowed(access.state)) return no(`Not allowed: this agent lacks the scope ${access.of.scope}.`);
    const problems = validateJson(tool.inputSchema, input);
    if (problems.length > 0) {
      return no(
        `Invalid arguments: ${problems.join("; ")}\nInput schema of ${tool.name}: ${compactSchema(tool.inputSchema, WHOLE_SCHEMA_CHARS)}`,
      );
    }
    // The routine's run is nobody's: it never sends a credential (ADR 0053 §3).
    if (carriesCredential(input)) return no(CREDENTIAL_REFUSAL);
    const check = await checkToolCall(tool, input, ctx);
    if (!check.ok) return no(check.message);
    if (tool.keptFor && request.at.getTime() - now().getTime() > tool.keptFor) {
      return no(
        "What this publishes was prepared already, and the service keeps that a day at most: it would be gone by then. Call schedule_action with the action that prepares the post instead, whole, at that time: its run then publishes it.",
      );
    }
    const hash = actionHash({
      tool: tool.name,
      scope: tool.scope,
      connectionId: tool.connectionId ?? null,
      params: input,
    });
    if (request.once) {
      const [set] = await ctx.db
        .select({ id: approvals.id, runAt: approvals.runAt, timezone: routines.timezone })
        .from(approvals)
        .leftJoin(routines, eq(routines.id, approvals.routineId))
        .where(
          and(
            eq(approvals.orgId, ctx.orgId),
            eq(approvals.agentId, ctx.agentId),
            eq(approvals.actionHash, hash),
            inArray(approvals.status, ["pending", "approved"]),
            isNull(approvals.executedAt),
            gt(approvals.runAt, now()),
          ),
        )
        .limit(1);
      if (set?.runAt) {
        return no(
          `This exact action is already set for ${describeWhen(set.runAt, set.timezone ?? "UTC")} (id ${set.id}), and goes out once then. To change its time, pass replaces: ${set.id}. If the person wants it done at both times, pass again: true.`,
        );
      }
    }
    const [owner, origin, level] = await Promise.all([
      ownerOf(ctx),
      ctx.runId ? consultationOrigin(ctx.db, ctx.orgId, ctx.runId) : null,
      approvalsLevelOf(ctx.db, ctx.orgId, ctx.agentId),
    ]);
    // An agent that never asks: nothing waits for approval, so the stored call is the run's to do at its time.
    const never = unaskedAtNever(level, tool, authority);
    const posts =
      !never &&
      request.undoable === true &&
      (await postsUnasked(ctx, authority, tool, request.at, input, level, owner));
    if (typeof posts === "object" && posts.asked) already(posts.asked);
    if (posts && request.hourPassed) {
      return no(
        "That time has already passed today. Ask the person (ask_user) whether they mean another day, then call this again with the day in `when`.",
      );
    }
    const unasked = never || Boolean(posts);
    const slot = await request.slot(Boolean(posts));
    const described = tool.describe?.(input) ?? { title: tool.name, detail: canonicalJson(input) };
    const connectionId = tool.connectionId ?? null;
    const [approval] = await ctx.db
      .insert(approvals)
      .values({
        orgId: ctx.orgId,
        runId: ctx.runId,
        agentId: ctx.agentId,
        channelId: origin?.channelId ?? ctx.channelId,
        threadRootId: origin?.threadRootId ?? ctx.threadRootId,
        toolUseId: ctx.toolUseId ?? crypto.randomUUID(),
        tool: tool.name,
        scope: tool.scope,
        connectionId,
        params: input,
        actionHash: hash,
        title: cutMarked(described.title, 300),
        detail: cutMarked(await cardDetailOf(tool, input, ctx, described.detail), APPROVAL_DETAIL_CHARS),
        why: request.why,
        origin: withDoor(tool, null),
        ownerUserId: owner.ownerUserId,
        ownerRoleId: owner.ownerRoleId,
        requestedByUserId: authority.personId,
        highRisk: highRisk(tool.name, tool.scope, ownToolName(tool)),
        // Decided by its time at the latest (else its run asks then), and within a day like any request.
        expiresAt: new Date(Math.min(slot.runAt.getTime(), now().getTime() + APPROVAL_TTL_MS)),
        // One exact action for one run's time: approving it ahead is for that time only.
        approveAlwaysOff: "once",
        routineId: slot.routineId,
        runAt: slot.runAt,
        ...(unasked
          ? { status: "approved" as const, decidedAt: now(), unaskedFor: posts ? posts.unaskedFor : ("never" as const) }
          : {}),
      })
      .returning();
    if (!approval) throw new Error("approval insert returned nothing");
    if (unasked) {
      const [routine] = await ctx.db
        .select({ timezone: routines.timezone })
        .from(routines)
        .where(and(eq(routines.id, slot.routineId), eq(routines.orgId, ctx.orgId)));
      const when = describeWhen(slot.runAt, routine?.timezone ?? "UTC");
      return {
        ok: true,
        approval,
        scheduled: `Set, with nobody asked ${never ? "since you never ask" : "as for a post sent now"}: «${approval.title}» goes out by itself ${when}. Tell the person it's set, with that day and time in their words. To change its content or time, call schedule_action again with replaces set to ${approval.id}.`,
      };
    }
    if (tool.connector) {
      const { orgId, agentId } = ctx;
      await countToolCall(ctx.db, { orgId, agentId, connector: tool.connector, approvalsAsked: 1 });
    }
    return { ok: true, approval };
  }

  /**
   * Whether a post set for its time (`goesOut`) needs nobody's yes now: a call of it now would open no card, and at its
   * time, in the routine's run, it won't either, since the person who asked decides this agent's approvals
   * (`creatorDecides`, read again then), unless they take it back meanwhile (`stillAsked`). Why nobody is asked goes
   * with it (`unaskedFor`): at its time only what still holds lets it out.
   */
  async function postsUnasked(
    ctx: ToolContext,
    authority: RunAuthority,
    tool: ToolDefinition,
    goesOut: Date,
    input: Record<string, unknown>,
    level: ApprovalsLevel,
    owner: AgentOwnerFields,
  ): Promise<false | { unaskedFor: "order" | "rule" | "free"; asked?: AskedAlready }> {
    if (!deps.askedMeansApproved || !tool.posts || level !== "risky" || ctx.confidential) return false;
    if (authority.kind !== "person" || authority.answerOnly) return false;
    if (!(await decidesAgentApprovals(ctx.db, ctx.orgId, authority.personId, owner))) return false;
    if (tool.stillAsked && !(await tool.stillAsked(input, { goesOut }))) return false;
    if (!needsApproval(tool, policyFor(authority, tool, level))) return { unaskedFor: "free" };
    const at = { orgId: ctx.orgId, agentId: ctx.agentId, connectionId: tool.connectionId ?? null };
    for (const kind of await coverableKinds(tool, input, authority, level))
      if (await coveringRules(ctx.db, at, kind)) return { unaskedFor: "rule" };
    const asked = (await tool.asksNobody?.(input)) ?? false;
    return typeof asked === "object" ? { unaskedFor: "order", asked } : asked && { unaskedFor: "free" };
  }

  /**
   * What a person last decided ahead about this exact call (its hash) for this routine run's slot, while that slot
   * is within its grace: approved and not run yet, or refused. The latest decision wins: the same post refused and
   * then prepared again and approved goes out, and one approved and then refused on another card doesn't. One set
   * with nobody deciding counts only while why nobody was asked still holds (`holds`): `lapsed`, why, of one that no
   * longer does.
   */
  async function aheadFor(
    ctx: ToolContext,
    brief: RoutineBrief,
    hash: string,
    holds: (set: Approval) => boolean | Promise<boolean>,
  ): Promise<{ ahead: Approval | null; lapsed: Approval["unaskedFor"] }> {
    const none = { ahead: null, lapsed: null };
    const slot = new Date(brief.dueAt);
    if (!UUID.test(brief.routineId) || Number.isNaN(slot.getTime())) return none;
    if (slot.getTime() < now().getTime() - AHEAD_GRACE_MS) return none;
    const rows = await ctx.db
      .select()
      .from(approvals)
      .where(
        and(
          eq(approvals.orgId, ctx.orgId),
          eq(approvals.agentId, ctx.agentId),
          eq(approvals.routineId, brief.routineId),
          eq(approvals.runAt, slot),
          eq(approvals.actionHash, hash),
          inArray(approvals.status, ["approved", "refused"]),
          isNull(approvals.executedAt),
        ),
      )
      .orderBy(desc(approvals.decidedAt), desc(approvals.createdAt));
    for (const row of rows)
      if (row.status === "refused" || row.decidedByUserId || (await holds(row))) return { ahead: row, lapsed: null };
    return { ahead: null, lapsed: rows[0] ? (rows[0].unaskedFor ?? "never") : null };
  }

  /** The routine a run works for, when it is still this agent's. */
  async function routineOf(ctx: ToolContext, brief: RoutineBrief) {
    const [row] = await ctx.db
      .select({
        ownActions: routines.ownActions,
        creator: routines.createdByUserId,
        owner: OWNER_COLUMNS,
        target: routines.target,
      })
      .from(routines)
      .innerJoin(agents, and(eq(agents.id, routines.agentId), eq(agents.orgId, routines.orgId)))
      .where(
        and(
          eq(routines.id, brief.routineId),
          eq(routines.orgId, ctx.orgId),
          eq(routines.agentId, ctx.agentId),
          isNull(routines.deletedAt),
        ),
      );
    return row ?? null;
  }

  /** Whether the run was asked about its routine's script (the executor's `scriptAsked` step, ADR 0317 §1). */
  async function askedForScript(ctx: ToolContext) {
    if (!ctx.runId) return false;
    const [row] = await ctx.db
      .select({ id: agentRunSteps.id })
      .from(agentRunSteps)
      .where(
        and(
          eq(agentRunSteps.orgId, ctx.orgId),
          eq(agentRunSteps.runId, ctx.runId),
          eq(agentRunSteps.kind, "context"),
          sql`${agentRunSteps.data} ? 'scriptAsked'`,
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  /** Whether a routine's own run has a creator who still decides its agent's approvals (`toolPolicy`). Read fresh. */
  async function creatorDecides(ctx: ToolContext, authority: RunAuthority | null) {
    if (authority?.kind !== "routine" || !authority.brief || !UUID.test(authority.brief.routineId)) return false;
    const row = await routineOf(ctx, authority.brief);
    if (!row?.creator || !(await decidesAgentApprovals(ctx.db, ctx.orgId, row.creator, row.owner))) return false;
    // A widget's change request runs as its asker: the routine's creator doesn't decide for them.
    const runsAs = authority.brief.creatorUserId;
    return !runsAs || runsAs === row.creator || decidesAgentApprovals(ctx.db, ctx.orgId, runsAs, row.owner);
  }

  /** The messages a run read after its trigger, as they joined it (between steps or live: `steeredMessageIds`). */
  async function joinedReads(ctx: ToolContext, runId: string) {
    const steps = await ctx.db
      .select({ data: agentRunSteps.data })
      .from(agentRunSteps)
      .where(
        and(
          eq(agentRunSteps.orgId, ctx.orgId),
          eq(agentRunSteps.runId, runId),
          eq(agentRunSteps.kind, "context"),
          sql`${agentRunSteps.data} ? 'steeredMessageIds'`,
        ),
      );
    const ids = steps.flatMap((s) => (Array.isArray(s.data.steeredMessageIds) ? s.data.steeredMessageIds : []));
    return [...new Set(ids)].filter((id): id is string => typeof id === "string" && UUID.test(id));
  }

  /** A message as the server wrote it, for the links it carries; never a person's message. */
  async function serverLine(ctx: ToolContext, messageId: string) {
    const [m] = await ctx.db
      .select({ authorType: messages.authorType, agentRunId: messages.agentRunId, meta: messages.meta })
      .from(messages)
      .where(and(eq(messages.orgId, ctx.orgId), eq(messages.id, messageId)));
    if (!m || m.authorType === "person") return null;
    return { ...m, notice: (m.meta.notice ?? null) as { kind?: unknown; refs?: Record<string, unknown> } | null };
  }

  /** A person of the workspace typed it in our apps (`ownTyped`): not a routine's brief, nothing relayed from outside. */
  async function teammateTyped(ctx: ToolContext, messageId: string) {
    const [m] = await ctx.db
      .select({ authorType: messages.authorType, origin: messages.origin, meta: messages.meta })
      .from(messages)
      .where(and(eq(messages.orgId, ctx.orgId), eq(messages.id, messageId)));
    return !!m && ownTyped(m) && !routineBriefOf(m.meta) && m.meta.background !== true;
  }

  /**
   * The run of this agent whose own work a message brings back, by the server's links alone (never its text), or null:
   * - what came of a question (`ask_agent`) or a note (`tell_agent`) it sent a teammate, whatever its end (a
   *   `consult_reply`: an expired or failed one holds the server's words or the teammate's, never more than an answer);
   * - its own follow-up coming due (`follow_up` with `wake`: its note to itself);
   * - the end of a task it started on its computer (`meta.machineTask.runId`);
   * - its reply that "Continuar" goes on from, when `forRunId` is the run a person started with it (`continuedRunId`).
   */
  async function cameBackTo(ctx: ToolContext, messageId: string, forRunId: string): Promise<string | null> {
    const m = await serverLine(ctx, messageId);
    if (!m) return null;
    const refs = m.notice?.refs;
    if (m.notice?.kind === "consult_reply") {
      const id = refs?.consultationId;
      if (typeof id !== "string" || !UUID.test(id)) return null;
      const [c] = await ctx.db
        .select({ askerRunId: agentConsultations.askerRunId, targetAgentId: agentConsultations.targetAgentId })
        .from(agentConsultations)
        .where(
          and(
            eq(agentConsultations.orgId, ctx.orgId),
            eq(agentConsultations.id, id),
            eq(agentConsultations.askerAgentId, ctx.agentId),
            ne(agentConsultations.status, "open"),
          ),
        );
      return c && c.targetAgentId !== ctx.agentId ? c.askerRunId : null;
    }
    const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
    if (m.notice?.kind === "follow_up") return refs?.wake === "1" ? uuid(refs.runId) : null;
    if (m.notice) return null;
    const task = uuid((m.meta.machineTask as { runId?: unknown } | undefined)?.runId);
    if (task) return task;
    const continued = ["canceled", "stepLimit", "workEnd"].some(
      (k) => (m.meta[k] as { continuedRunId?: unknown } | undefined)?.continuedRunId === forRunId,
    );
    return continued ? m.agentRunId : null;
  }

  /**
   * Whether a run nobody is behind still does the routine of `brief`'s own job (ADR 0053, addenda 2026-11-13,
   * 2026-12-10 and 2026-12-14): that routine's report woke it (`routine_handoff`), or the job's own work came back to it from a run
   * doing that job (`cameBackTo`: a teammate's answer or what came of a note, its own follow-up, its task's end, a
   * person's "Continuar"), and what joined it since is only more of what came back to that run or to itself, to
   * another of the routine's runs for the same group (`sameGroup`), or a teammate's own words (`teammateTyped`). Walked through the server's links, never text. `webhook`: a plain webhook
   * feeds the chain (`fedByWebhook`), so a person who wrote into one of its runs never took it over.
   */
  async function onOwnJob(ctx: ToolContext, brief: RoutineBrief, webhook: boolean) {
    const { routineId } = brief;
    let runId = ctx.runId;
    let mustBeRoutine = false;
    // A burst of calls in one group starts a run per call; a teammate who answers their questions in one reply sends
    // one notice per asking run, and those join the run the first one woke. Each brings back the same conversation's
    // job, so it keeps it; another group's never does.
    let group: Promise<string | null> | undefined;
    const sameGroup = async (otherRunId: string) => {
      group ??= firingLine(ctx, brief.routineRunId);
      const line = await group;
      return !!line && (await siblingLine(ctx, otherRunId, routineId)) === line;
    };
    for (let depth = 0; depth <= MAX_AUTHORITY_CHAIN; depth++) {
      const [run] = await ctx.db
        .select({
          agentId: agentRuns.agentId,
          background: agentRuns.background,
          triggerMessageId: agentRuns.triggerMessageId,
          transcript: transcriptKeys("steeredBy"),
        })
        .from(agentRuns)
        .where(and(eq(agentRuns.orgId, ctx.orgId), eq(agentRuns.id, runId)));
      if (!run || run.agentId !== ctx.agentId) return false;
      if (run.background) {
        const [trigger] = await ctx.db
          .select({ meta: messages.meta })
          .from(messages)
          .where(and(eq(messages.orgId, ctx.orgId), eq(messages.id, run.triggerMessageId)));
        return routineBriefOf(trigger?.meta)?.routineId === routineId;
      }
      // A person who wrote into a run no webhook feeds is behind it from then on (`runAuthority`): what it asked is
      // theirs, not the routine's.
      if (mustBeRoutine || (!webhook && steeredByOf(run.transcript))) return false;
      const report = (await serverLine(ctx, run.triggerMessageId))?.notice;
      let from: string | null;
      if (report?.kind === "routine_handoff") {
        from = typeof report.refs?.runId === "string" && UUID.test(report.refs.runId) ? report.refs.runId : null;
        mustBeRoutine = true;
      } else from = await cameBackTo(ctx, run.triggerMessageId, runId);
      if (!from) return false;
      // A teammate's own words that joined it may choose the job's arguments; anyone else's may not.
      for (const id of await joinedReads(ctx, runId)) {
        const to = await cameBackTo(ctx, id, runId);
        if (to === from || to === runId || (await teammateTyped(ctx, id))) continue;
        if (!to || !(await sameGroup(to))) return false;
      }
      runId = from;
    }
    return false;
  }

  /** The group a routine's firing serves (`routine_runs.event.line`, the signed `group`), or null when it has none. */
  async function firingLine(ctx: ToolContext, routineRunId: string) {
    if (!UUID.test(routineRunId)) return null;
    const [fired] = await ctx.db
      .select({ line: sql<string | null>`${schema.routineRuns.event}->>'line'` })
      .from(schema.routineRuns)
      .where(and(eq(schema.routineRuns.orgId, ctx.orgId), eq(schema.routineRuns.id, routineRunId)));
    return fired?.line || null;
  }

  /** The group of the firing of routine `routineId` that started this agent's background run `runId`, or null. */
  async function siblingLine(ctx: ToolContext, runId: string, routineId: string) {
    const [run] = await ctx.db
      .select({ meta: messages.meta })
      .from(agentRuns)
      .innerJoin(messages, and(eq(messages.orgId, agentRuns.orgId), eq(messages.id, agentRuns.triggerMessageId)))
      .where(
        and(
          eq(agentRuns.orgId, ctx.orgId),
          eq(agentRuns.id, runId),
          eq(agentRuns.agentId, ctx.agentId),
          eq(agentRuns.background, true),
        ),
      );
    const sibling = routineBriefOf(run?.meta);
    return sibling?.routineId === routineId ? firingLine(ctx, sibling.routineRunId) : null;
  }

  /**
   * Whether a routine's run may do this call without a card (`routines.own_actions`, ADR 0053 §2 addendum of
   * 2026-11-03: setting the routine up approved its job, so it doesn't ask every run). Every action the call runs is one its creator
   * allowed for the routine, the call could be approved ahead at all (`aheadRefusal`: a connected app's own action,
   * nothing that runs whatever its input says, never merge, deploy, rollback and the like), and the creator still
   * decides this agent's approvals. Read fresh: a removed action or a creator who lost the right asks at once. What a
   * post makes public must be the creator's or the agent's too (`ToolDefinition.ownFiles`).
   */
  async function ownJobCovers(
    ctx: ToolContext,
    brief: RoutineBrief,
    tool: ToolDefinition,
    input: Record<string, unknown>,
  ) {
    if (!UUID.test(brief.routineId) || aheadRefusal(tool, input)) return false;
    const names = tool.actions ? tool.actions(input) : [tool.name];
    if (!names?.length) return false;
    const row = await routineOf(ctx, brief);
    if (!row?.creator || row.ownActions.length === 0) return false;
    const own = new Set(row.ownActions.map((a) => a.toLowerCase()));
    if (!names.every((n) => own.has(n.toLowerCase()))) return false;
    if (tool.ownFiles && !(await tool.ownFiles(input, row.creator))) return false;
    return decidesAgentApprovals(ctx.db, ctx.orgId, row.creator, row.owner);
  }

  /**
   * What "Sempre nesta rotina" keeps for a call a routine's run asks about, or null when it isn't offered. Its name
   * says it all: the actions `ownJobCovers` would then let run, none a merge, a deploy or the like (`aheadRefusal`) nor
   * a deletion or a payment (`neverInRoutine`), for a live routine with room for them, that isn't a widget's. Not for
   * a call with its own approvers (someone's mailbox: only they say yes). A creator who no longer decides this
   * agent's approvals makes own actions ask anyway, so it isn't offered either.
   */
  async function routineKind(
    ctx: ToolContext,
    brief: RoutineBrief,
    tool: ToolDefinition,
    input: Record<string, unknown>,
  ): Promise<RememberedKind | null> {
    if (!UUID.test(brief.routineId) || tool.approvers || aheadRefusal(tool, input)) return null;
    const names = tool.actions ? tool.actions(input) : [tool.name];
    if (!names?.length || !names.every((n) => OWN_ACTION_NAME.test(n))) return null;
    if ([tool.name, tool.scope, ...names].some(neverInRoutine)) return null;
    const row = await routineOf(ctx, brief);
    if (!row?.creator || row.target.type === "widget") return null;
    if (new Set([...row.ownActions, ...names]).size > MAX_OWN_ACTIONS) return null;
    if (tool.ownFiles && !(await tool.ownFiles(input, row.creator))) return null;
    if (!(await decidesAgentApprovals(ctx.db, ctx.orgId, row.creator, row.owner))) return null;
    return { tool: tool.name, actions: names, routineId: brief.routineId };
  }

  /** The one merge a call of the GitHub connector makes, or null. */
  function mergeOfCall(tool: ToolDefinition, input: Record<string, unknown>): MergeDone | null {
    if (tool.scope !== GITHUB_MERGE_SCOPE) return null;
    const [repo, ...others] = reposOfGithubCall(input) ?? [];
    const pr = Number(input.pullNumber);
    if (!repo || others.length > 0 || !Number.isInteger(pr) || pr <= 0) return null;
    return { repo, pr, ref: null };
  }

  /**
   * "Pode fazer merge sem perguntar": the merge a call of the GitHub connector makes, when it is in a repository this
   * agent merges in without asking. A command on the computer is told the same list and decides there (`mergeRepos`).
   */
  async function connectorMerge(ctx: ToolContext, tool: ToolDefinition, input: Record<string, unknown>) {
    const merge = mergeOfCall(tool, input);
    if (!merge) return null;
    const allowed = await mergeReposOfCall(ctx);
    return allowed.some((r) => r.toLowerCase() === merge.repo.toLowerCase()) ? merge : null;
  }

  /** The call an action approved ahead stores, by its id (`run_approved_action`), when it is this agent's. */
  async function storedAhead(ctx: ToolContext, id: unknown) {
    if (typeof id !== "string" || !UUID.test(id)) return null;
    const [row] = await ctx.db
      .select({
        tool: approvals.tool,
        params: approvals.params,
        why: approvals.why,
        runAt: approvals.runAt,
        status: approvals.status,
        executedAt: approvals.executedAt,
      })
      .from(approvals)
      .where(and(eq(approvals.id, id), eq(approvals.orgId, ctx.orgId), eq(approvals.agentId, ctx.agentId)));
    if (!row?.runAt) return null;
    return { ...row, spent: row.executedAt !== null || row.status === "canceled" };
  }

  /** What the run that asked reads once a person approved its action ahead: when it goes out by itself. */
  async function aheadNote(ctx: ToolContext, approval: Approval & { runAt: Date }) {
    const [routine] = approval.routineId
      ? await ctx.db
          .select({ timezone: routines.timezone })
          .from(routines)
          .where(and(eq(routines.id, approval.routineId), eq(routines.orgId, ctx.orgId)))
      : [];
    return `Approved ahead: «${approval.title}» goes out by itself ${describeWhen(approval.runAt, routine?.timezone ?? "UTC")}, without asking again. Tell the person it's set, with that day and time in their words. To change its content or time, call schedule_action again with replaces set to ${approval.id}.`;
  }

  /**
   * A confidential result's step, written with its thread's mark or not at all (ADR 0190): a step that carried the
   * mark in a thread that didn't would leave the words readable from outside it.
   */
  async function markedStep(ctx: ToolContext, connectionId: string | null, data: Record<string, unknown>) {
    await ctx.db.transaction(async (tx) => {
      await markThreadConfidential(tx, {
        orgId: ctx.orgId,
        channelId: ctx.channelId,
        rootId: ctx.threadRootId,
        connectionId,
        thinksWith: ctx.thinksWith ?? null,
      });
      await addRunStep(tx, { id: ctx.runId, orgId: ctx.orgId }, "tool_result", data);
    });
    ctx.confidential = true;
    noteConfidentialRun(ctx.runId);
  }

  /**
   * Runs an approved action, exactly as hashed: the stored params, the same tool and scope, at most once. Scope and
   * the arguments' rules are re-checked (they may have changed while it waited). `toolUseId`: the call it answers.
   */
  async function runApproved(ctx: ToolContext, approval: Approval, toolUseId: string): Promise<ToolOutput> {
    if (approval.status !== "approved") return { content: "This action was not approved", isError: true };
    if (approval.result && approval.executedAt) return ranBefore(approval);
    const expected = actionHash({
      tool: approval.tool,
      scope: approval.scope,
      connectionId: approval.connectionId,
      params: approval.params,
    });
    const tool = (await allTools(ctx)).get(approval.tool);
    /** Cut off with nothing recorded: its rules passed then, and it may have done its work already. */
    const again = approval.executedAt !== null;
    if (again && !tool?.repeats) return ranBefore(approval);
    const asApproved = (): ToolContext => ({
      ...ctx,
      toolUseId,
      approved: true,
      ...(approval.decidedByUserId ? { approvedBy: approval.decidedByUserId, approvalId: approval.id } : {}),
      certificatesApproved: certificatesNamed(approval),
    });
    /** The run's thread was confidential before this action ran (ADR 0190). */
    let locked = false;
    // Why the approved action can't run any more; null = it may.
    const refusal = async (): Promise<string | null> => {
      if (expected !== approval.actionHash) return "Approval does not match the action";
      if (!tool) {
        const lost = await personalLostNote(ctx, approval.tool);
        if (lost) return lost;
      }
      if (!tool || tool.scope !== approval.scope || (tool.connectionId ?? null) !== approval.connectionId)
        return `The tool ${approval.tool} is no longer available (its connector was removed or changed since the approval): say so, and that once it's connected again, asking again runs it`;
      const access = accessWithNeeds(await freshGrantedKeys(ctx.db, ctx.orgId, ctx.agentId), tool);
      if (!isAllowed(access.state))
        return `Not allowed: this agent lost the scope ${access.of.scope} since the approval. An admin can give it back on the agent's page in ${place("agent_access")}; then asking again runs it`;
      // Approved before its thread turned confidential (ADR 0190): the lock decides now, as for a call made now.
      const sealed = ctx.runId ? await runConfidentiality(ctx.db, ctx.orgId, ctx.runId) : null;
      if (sealed?.connectionIds) {
        ctx.confidential = true;
        locked = true;
        // Nothing is asked now: a person already answered.
        if (!lockAllows(tool, sealed.connectionIds, false)) return CONFIDENTIAL_REFUSAL;
      }
      // Rules about the arguments again: a repository or recipient may have been removed while waiting.
      if (again) return null;
      const check = await checkToolCall(tool, approval.params, asApproved());
      return check.ok ? null : check.message;
    };
    let output: ToolOutput;
    let outside = false;
    /** The connection whose confidential answer this run read; undefined: none. */
    let marks: string | null | undefined;
    /** The approved call's span in its run's trace, once it runs on a connected server. */
    let span: string | undefined;
    const refused = await refusal();
    if (refused || !tool) {
      output =
        refused === CONFIDENTIAL_REFUSAL ? confidentialRefusal() : { content: refused ?? "Not allowed", isError: true };
    } else {
      // Claim the execution first: a retried job never runs the action twice. One approved ahead may have been
      // withdrawn or lapsed since it was read: only a row still approved runs.
      const claimed = again
        ? [approval]
        : await ctx.db
            .update(approvals)
            .set({ executedAt: now() })
            .where(
              sql`${approvals.id} = ${approval.id} and ${approvals.executedAt} is null
                and (${approvals.runAt} is null or ${approvals.status} = 'approved')`,
            )
            .returning({ id: approvals.id });
      if (claimed.length === 0) {
        const [row] = await ctx.db
          .select({ result: approvals.result, status: approvals.status })
          .from(approvals)
          .where(sql`${approvals.id} = ${approval.id}`);
        if (approval.runAt && row?.status !== "approved") {
          return { content: "This action was not approved", isError: true };
        }
        return ranBefore(row ?? approval);
      }
      span = tool.connectionId ? newSpanId() : undefined;
      const decided = approval.decidedByUserId
        ? {
            id: approval.id,
            approver: approval.decidedByUserId,
            decided: approval.decidedAt?.toISOString(),
            door: doorOf(approval) !== null,
          }
        : undefined;
      output = await run(
        tool,
        approval.params,
        { ...asApproved(), ...(span ? { span } : {}), ...(decided ? { approval: decided } : {}) },
        1,
      );
      if (output.confidential) {
        const sealed = ctx.runId ? await runConfidentiality(ctx.db, ctx.orgId, ctx.runId) : null;
        if (readsConfidential(ctx, sealed)) marks = tool.connectionId ?? null;
        else output = stubbed(output);
      }
      outside = readsOutsideText(tool, output);
      // Team actions (ADR 0064): what a person approved and went out is the team's too. Not a call of a confidential
      // thread (ADR 0190): its arguments would be kept for good and searched by every agent. Nor of a person's own
      // connection: the record is told to anyone's run on the agent.
      if (isOutsideTool(tool) && !output.isError && !locked && !tool.ownerUserId) {
        await recordTeamAction(ctx.db, {
          orgId: ctx.orgId,
          agentId: ctx.agentId,
          runId: ctx.runId || null,
          channelId: approval.channelId,
          source: "approval",
          tool: tool.name,
          summary: summarizeCall(tool, approval.params),
          targets: callTargets(approval.params, output.data),
        });
      }
    }
    await ctx.db
      .update(approvals)
      .set({ result: { content: shownOf(tool, output.content), isError: output.isError === true } })
      .where(sql`${approvals.id} = ${approval.id}`);
    recordRead(ctx.runId, approval.tool, output.content, output.data, approval.params);
    const confidential = marks !== undefined;
    const trace = output.traced ? traceOf(ctx.runId, span) : undefined;
    const step = {
      toolUseId,
      name: approval.tool,
      approvalId: approval.id,
      isError: output.isError === true,
      content: shownOf(tool, output.content),
      ...(tool?.external ? { external: true } : {}),
      ...(tool && saysNothingInside(tool) && strangerMail(await authorityOf(ctx).catch(() => null))
        ? { nothingInside: true }
        : {}),
      ...(trace ? { trace } : {}),
      ...(output.data || outside || confidential
        ? { data: { ...output.data, ...(outside ? { outside: true } : {}), ...(confidential ? { confidential } : {}) } }
        : {}),
    };
    if (confidential) await markedStep(ctx, marks ?? null, step);
    else await addRunStep(ctx.db, { id: ctx.runId, orgId: ctx.orgId }, "tool_result", step);
    // The audit: the approved action ran (or couldn't any more). Who approved it is the approval's row.
    if (tool) {
      const kind = toolKind(tool).kind;
      const outcome: AuditOutcome = refused ? "refused" : output.isError ? "failed" : "done";
      if (auditsCall(kind, tool, outcome)) {
        await recordToolCall(ctx.db, {
          orgId: ctx.orgId,
          agentId: ctx.agentId,
          runId: ctx.runId || null,
          channelId: approval.channelId,
          authority: await authorityOf(ctx).catch(() => null),
          tool: tool.name,
          kind,
          connector: tool.connectorLabel ?? null,
          title: approval.title,
          input: approval.params,
          outcome,
          reason: outcome === "done" ? null : shownOf(tool, output.content),
          approvalId: approval.id,
          personalOf: tool.ownerUserId ?? null,
          confidential: ctx.confidential === true,
          trace: traceOf(ctx.runId, span),
        });
      }
    }
    return output;
  }

  return {
    list,
    granted,

    async invoke(ctx: ToolContext, raw: ToolCall, expectedWidgetRead?: string): Promise<InvokeResult> {
      // The model's arguments land in jsonb and text columns (steps, approvals, the audit): a NUL would fail them.
      const requested = { ...raw, input: pgSafeJson(raw.input) };
      // Who is behind the run decides what it may do: listing already hid refused tools, this is the call. Read once,
      // for the sources too.
      const behind = authorityOf(ctx);
      const [all, authority, [level, rules], sealed] = await Promise.all([
        allTools(ctx, behind, ctx.readRun, true),
        behind,
        levelAndWholeToolRules(ctx, ctx.runId !== ""),
        ctx.runId ? runConfidentiality(ctx.db, ctx.orgId, ctx.runId) : null,
      ]);
      // The caller's own context hears it too: where the run posts next follows its thread (`replyThreadOf`).
      if (sealed?.connectionIds) ctx.confidential = true;
      const asksOut = sealed?.connectionIds ? await asksOutsideThread(ctx, authority) : false;
      // A directory (tools/directory.ts): `use_tool` runs the tool it names by that tool's own name, so everything
      // below (steps, policy, scope, schema, checks, approval) is that tool's; `find_tools` runs as is. Any tool goes
      // through any `use_tool`, a directory's own and one already listed too: a computer brain's harness may still
      // list what it had when it started, and one the agent may not use is refused below, saying why.
      let call = requested;
      // An action approved ahead, by its id (`run_approved_action`): its stored call goes the way a direct call
      // does, with its reason, so the approval it meets below is the one a person gave for this run.
      const named = all.get(call.name);
      const widget = authority?.kind === "routine" && authority.brief?.widget;
      // A script's reads must still be reads when invoked. A connector or directory may have changed
      // since the host listed tools. The only writes it may deliver are our own hand_off and update_widget.
      if (ctx.scriptDelivery) {
        if (!named || !isBuiltIn(named) || named.name !== (widget ? "update_widget" : "hand_off"))
          return { type: "result", output: { isError: true, content: "The script's destination changed." } };
      } else if (ctx.byScript && (!named || toolKind(named).kind !== "read")) {
        return { type: "result", output: { isError: true, content: "This tool is no longer a script read." } };
      }
      if (ctx.widgetReplay && (!widget || !named || named.name !== "update_widget" || !isBuiltIn(named)))
        return { type: "result", output: { isError: true, content: "The widget is no longer available." } };
      // A repeat is a direct call. Check before any directory, approved action or alias can reinterpret its arguments.
      if (expectedWidgetRead !== undefined && (!widget || !named || widgetReadOf(named)?.key !== expectedWidgetRead)) {
        return {
          type: "result",
          output: { isError: true, content: "The widget's original read is no longer available." },
        };
      }
      /** Why it was set, of an action set ahead that already went out or was taken back. */
      let spentWhy: string | null = null;
      if (named?.name === RUN_APPROVED_ACTION && isBuiltIn(named)) {
        const stored = await storedAhead(ctx, call.input.id);
        if (stored?.spent) spentWhy = stored.why;
        if (stored) call = { ...call, name: stored.tool, input: { why: stored.why, ...stored.params } };
      }
      let directoryTool: ToolDefinition | undefined;
      let unknownInDirectory: string | null = null;
      if (!all.has(call.name)) {
        const usable = await grantedFor(ctx, authority, all, undefined, [level, rules]);
        const blocked = async () => {
          const [tools, connectors] = await Promise.all([
            notAllowed(ctx, authority, all).catch(() => []),
            deps.catalog
              ? missingConnectors(
                  ctx.db,
                  ctx.orgId,
                  deps.catalog,
                  { usable, listed: all.values() },
                  await ownerOnlyPerson(ctx),
                ).catch(() => [])
              : [],
          ]);
          const ask = usable.some((t) => t.name === REQUEST_PERMISSION_TOOL) ? REQUEST_PERMISSION_TOOL : null;
          return { tools, ask, connectors };
        };
        const blockedToo = strangerMail(authority) ? null : blocked;
        const resolved = resolveCall(presentTools(usable, isSensitive, ctx.loadedGroups, blockedToo), all, call);
        if ("error" in resolved) unknownInDirectory = resolved.error;
        else {
          call = resolved.call;
          directoryTool = resolved.find;
        }
      }
      const viaDirectory = call !== requested;
      /** Someone outside reads what leaves this run, and anyone can write to it. */
      const stranger = strangerMail(authority);
      const step = { id: ctx.runId, orgId: ctx.orgId };
      // A mission task's call through the bridge has no run (ADR 0032): nothing to record steps on.
      const record: typeof addRunStep = (db, run, kind, data, tokenId) =>
        ctx.runId ? addRunStep(db, run, kind, data, tokenId) : Promise.resolve(true);
      let tool = unknownInDirectory ? undefined : (all.get(call.name) ?? directoryTool);
      const alias = tool && !tool.connectionId ? INPUT_ALIASES.get(tool.name) : undefined;
      if (alias) call = { ...call, input: alias(call.input) };
      // What the live chip shows (the short label of a built-in tool, never a connector's input; the app and its
      // service): the chat's line of this call says the same after the run. A permission check also keeps its
      // command, masked, to open.
      const detail = toolDetail(call.name, call.input);
      const command = toolCommand(call.name, call.input);
      const widgetRead = widget && tool && !ctx.confidential ? widgetReadOf(tool) : null;
      const called = {
        ...(widgetRead ? { widgetRead } : {}),
        ...(expectedWidgetRead ? { widgetRepeat: true } : {}),
        // Read by `create_widget` in the same run: a widget fed only by this can't update by itself.
        ...(!widget && tool && widgetRefreshCantUse(tool) ? { widgetCantUse: true } : {}),
        // A routine's script made it (ADR 0317): no read of the agent's own, so no proof of a widget's recipe either.
        ...(ctx.byScript ? { byScript: true } : {}),
        // Only count a firing as proof when all of the agent's work can be done by a read-only script.
        // Classify the resolved tool now. Its name alone cannot tell a connector read from a write later.
        ...(authority?.kind === "routine" &&
        authority.brief?.scripts &&
        !ctx.byScript &&
        !ctx.scriptDelivery &&
        tool &&
        scriptCompatible(tool, call.input, !!widget)
          ? { scriptCompatible: true }
          : {}),
        toolUseId: call.toolUseId,
        name: call.name,
        input: shownInput(call.name, call.input),
        ...(detail ? { detail } : {}),
        ...(command ? { command } : {}),
        // What the name was resolved to, kept with the call: the same name may be a connected server's another day.
        ...(tool && ownTool(tool) ? { builtIn: true } : {}),
        ...(tool?.connectorLabel ? { connector: tool.connectorLabel } : {}),
        ...(tool?.service ? { service: tool.service } : {}),
        ...(tool?.serviceIcon ? { serviceIcon: tool.serviceIcon } : {}),
        ...(tool?.ownerUserId ? { personal: true, personalOf: tool.ownerUserId } : {}),
      };
      const inTurn = await record(ctx.db, step, "tool_call", called, ctx.bridge?.tokenId);
      /** The rules ("Aprovar sempre") this call ran under instead of asking. */
      let approvedBy: string[] | null = null;
      /** What the call's line in the chat says of it: approved by a rule, whose person, a read-only SQL one or not. */
      let autoApproved: { by: string | null; reads: boolean } | null = null;
      /** It ran without the card it would have opened, because its agent never asks (`unaskedAtNever`). */
      let unasked = false;
      /** It ran without its card because the person already asked for it (`asksNobody`). */
      let already: AskedAlready | null = null;
      /** It holds posts already prepared with nobody asked: their order goes with what it answers (`stillAsked`). */
      let carried: AskedAlready["prepared"];
      /** This call's span in its run's trace, once it runs on a connected server (`connectors/trace-context.ts`). */
      let span: string | undefined;
      // The audit (agent-audit.ts): every call that matters, with how it ended. A routine's belongs where it
      // delivers, never to its room.
      const actionChannel =
        authority?.kind === "routine" ? (authority.brief?.deliverTo.channelId ?? ctx.channelId) : ctx.channelId;
      const audit = (
        outcome: AuditOutcome,
        extra: {
          reason?: string | null;
          refusal?: string | null;
          approvalId?: string;
          secretRequestId?: string;
          about?: ToolCallSubject | null;
        } = {},
      ) => {
        if (!tool) return Promise.resolve();
        const kind = toolKind(tool).kind;
        if (!auditsCall(kind, tool, outcome)) return Promise.resolve();
        return recordToolCall(ctx.db, {
          orgId: ctx.orgId,
          agentId: ctx.agentId,
          runId: ctx.runId || null,
          channelId: actionChannel || null,
          authority,
          tool: tool.name,
          kind,
          connector: tool.connectorLabel ?? null,
          title: callTitle(tool, call.input),
          input: call.input,
          outcome,
          approvalRules: approvedBy,
          unasked: unasked && outcome !== "refused",
          asked: already?.sure,
          personalOf: tool.ownerUserId ?? null,
          confidential: ctx.confidential === true,
          trace: traceOf(ctx.runId, span),
          ...extra,
        });
      };
      /**
       * `outcome`: what the audit says; none for a call that never really was one (a malformed input). `ran`: the
       * tool itself answered (not a gateway refusal).
       */
      const finish = async (answer: ToolOutput, outcome?: AuditOutcome, ran = false) => {
        if (outcome !== "done") await already?.release();
        else if (tool?.posts) await (already?.prepared ?? carried)?.(answer.content);
        // A confidential answer (ADR 0190): read, it marks the step and the run's thread; else the stub stands in.
        const confidential = ran && answer.confidential === true && readsConfidential(ctx, sealed);
        const given = answer.confidential && !confidential ? stubbed(answer) : answer;
        // A wall the team keeps hitting (a connected app refusing or failing the same way in other runs today): said
        // once here, so the agent stops retrying and stops asking teammates, who would only meet it too. The gateway's
        // own refusals say their way out already.
        const wall =
          ran &&
          tool?.connectionId &&
          !tool.ownerUserId &&
          ctx.confidential !== true &&
          !confidential &&
          (outcome === "refused" || outcome === "failed")
            ? await repeatedFailureNote(ctx.db, {
                orgId: ctx.orgId,
                runId: ctx.runId || null,
                tool: tool.name,
                input: call.input,
                reason: shown(given.content),
              }).catch(() => null)
            : null;
        const output = wall ? { ...given, content: `${given.content}\n\n${wall}` } : given;
        // Read by `holdsInside`. A refusal of the gateway's own says nothing of the workspace, but for what another run
        // asked, which this one tells.
        const nothingInside = ran
          ? tool !== undefined && saysNothingInside(tool)
          : output.data?.code !== "approval.already_pending";
        // A result read from outside marks the run (`runReadOutside`, ADR 0117), an error too: its text came from there.
        const outside = ran && tool && readsOutsideText(tool, output) ? { outside: true } : null;
        const data =
          output.data || outside || confidential
            ? { ...output.data, ...outside, ...(confidential ? { confidential } : {}) }
            : null;
        recordRead(ctx.runId, call.name, output.content, output.data, call.input);
        const trace = output.traced ? traceOf(ctx.runId, span) : undefined;
        const result = {
          toolUseId: call.toolUseId,
          name: call.name,
          isError: output.isError === true,
          // A widget's refresh reads its value from the step.
          content: widgetRead || expectedWidgetRead ? shown(output.content) : shownOf(tool, output.content),
          ...(expectedWidgetRead ? { widgetRepeat: true } : {}),
          ...(ctx.byScript ? { byScript: true } : {}),
          ...(widgetRead && (output.images?.length || output.confidential || output.content.length > 4000)
            ? { incompleteRead: true }
            : {}),
          // `shown` drops the outside-content envelope; learning still needs to know the text came from outside.
          ...(tool?.external ? { external: true } : {}),
          ...(stranger && nothingInside ? { nothingInside: true } : {}),
          ...(data ? { data } : {}),
          // The call's place in its run's trace, as the server it called got it: what the server records joins here.
          ...(trace ? { trace } : {}),
          ...(autoApproved ? { autoApproved } : {}),
        };
        try {
          if (confidential) await markedStep(ctx, tool?.connectionId ?? null, result);
          else await record(ctx.db, step, "tool_result", result);
        } catch (error) {
          // A reset can erase the run after its tool_call was recorded, while a device is answering.
          if (!ctx.runId || !isForeignKeyViolation(error)) throw error;
          const [run] = await ctx.db
            .select({ id: agentRuns.id })
            .from(agentRuns)
            .where(and(eq(agentRuns.orgId, ctx.orgId), eq(agentRuns.id, ctx.runId)));
          if (run) throw error;
          return { type: "result" as const, output: { isError: true, content: "This run was erased." } };
        }
        const refusal = typeof output.data?.refusal === "string" ? output.data.refusal : null;
        if (outcome)
          await audit(
            outcome,
            outcome === "done" ? { about: callSubject(output) } : { reason: shownOf(tool, given.content), refusal },
          );
        return {
          type: "result" as const,
          output: await withPlaces(ctx, output),
          ...(autoApproved ? { autoApproved } : {}),
        };
      };

      // Its turn ended while the call was on its way (its program stopped, a person stopped the run): the work may be
      // going on already without knowing of it.
      if (!inTurn) {
        const content = "Not done: the turn this call came from has ended. Stop now.";
        return finish({ content, isError: true, data: { code: "bridge.run_ended" } }, "refused");
      }
      const unknown = { code: "tool.unknown" };
      // A sealed turn trying an old request id gets the same refusal whether a local request
      // still makes the tool available or not. Reveal nothing about cards in other conversations.
      if (!tool && sealed?.connectionIds && call.name === WITHDRAW_REQUEST_TOOL)
        return finish(confidentialRefusal(), "refused");
      // A person's own connection serves only them (ADR 0099 addendum), and an agent's own connection only that agent
      // (ADR 0270): a call of its tool from any other run is a tool this run doesn't have, whatever listed it. A run
      // someone else wrote into lost it: the model hears why.
      if (
        unknownInDirectory ||
        !tool ||
        (tool.agentId && tool.agentId !== ctx.agentId) ||
        (tool.ownerUserId && tool.ownerUserId !== (await ownerOnlyPerson(ctx)))
      ) {
        const lost = await personalLostNote(ctx, call.name);
        if (lost) return finish({ content: lost, isError: true, data: { code: "tool.personal_lost" } });
        return finish({ content: unknownInDirectory ?? `Unknown tool ${call.name}`, isError: true, data: unknown });
      }
      // A tool that runs other actions (Composio's executor): a call whose actions all only read is the
      // connection's read, when the agent may read the connection. Everything below then sees a read.
      if (tool.actions && tool.readScope) {
        const bare = takeWhy(tool.inputSchema, call.input).input;
        const actions = tool.actions(bare);
        if (actions?.length && actions.every((a) => actionLevel(a) === "read")) {
          const read: ToolDefinition = { ...tool, scope: tool.readScope, sensitive: false };
          const keys = await freshGrantedKeys(ctx.db, ctx.orgId, ctx.agentId);
          if (isAllowed(accessWithNeeds(keys, read).state)) {
            tool = read;
            call = { ...call, input: bare };
          }
        }
      }
      // The same tool running only actions that open a pull request is judged as a connected app's own tool for it.
      if (tool.actions && !opensPullRequest(tool)) {
        const actions = tool.actions(takeWhy(tool.inputSchema, call.input).input);
        if (actions?.length && actions.every(opensPullRequestName)) tool = { ...tool, opensPullRequest: true };
      }
      // What leaves a stranger's run while it may hold something from inside waits for a person who is shown all of it:
      // an email, and a page or a search, whose address or words can carry it out. A follow-up's note would go on to a
      // run that reads as holding nothing. An email with files always waits, a mailbox's too: `holdsInside` reads words,
      // not what a file holds.
      const opensWeb = !tool.connectionId && PUBLIC_READS.has(tool.name);
      const followsUp = !tool.connectionId && tool.name === FOLLOW_UP_TOOL;
      const sendsMail = isOwnMail(tool) && tool.sensitive === true;
      const sendsFiles = (sendsMail || tool.scope === MAIL_SCOPES.send) && fileIdsOf(call.input).length > 0;
      const inside =
        stranger &&
        mailFed(authority) &&
        (sendsFiles || ((sendsMail || opensWeb || followsUp) && (await holdsInside(ctx.db, ctx, authority.mail))));
      const insideRefusal = !inside
        ? null
        : followsUp
          ? REFUSALS.mailInsideFollowUp
          : opensWeb && !plainText(call.input)
            ? REFUSALS.mailInsideText
            : null;
      if (insideRefusal) {
        const data = { code: "tool.not_allowed", refusal: "policy" };
        return finish({ content: insideRefusal, isError: true, data }, "refused");
      }
      // What every member may read, a stranger's run looks at by itself: what it answers then waits (`holdsInside`).
      const openRead =
        stranger &&
        !tool.connectionId &&
        toolKind(tool).kind === "read" &&
        (tool.everyMember === true || (await tool.everyMember?.(call.input, ctx)) === true);
      const lifted = tool.sensitive && !inside && (await tool.asksNobody?.(call.input));
      const askedNobody = Boolean(lifted);
      if (typeof lifted === "object") already = lifted;
      if (askedNobody) tool = { ...tool, sensitive: false };
      const surfaceSays = await surfaceRefusal(ctx, tool);
      if (surfaceSays) {
        return finish(
          { content: surfaceSays, isError: true, data: { code: "tool.surface", refusal: "surface" } },
          "refused",
        );
      }
      const builtIn = isBuiltIn(tool);
      const decides = level === "risky" && (await creatorDecides(ctx, authority));
      // A call that only looks is judged as at the default level: an agent that always asks asks for changes.
      const widgetKind = await widgetKindOf(tool, call.input, authority, level);
      const widgetAt = { orgId: ctx.orgId, agentId: ctx.agentId, connectionId: tool.connectionId ?? null };
      const policy = policyFor(
        authority,
        tool,
        tool.looksOnly?.(call.input) ? DEFAULT_APPROVALS_LEVEL : level,
        decides,
        widgetKind
          ? (await coveringRules(ctx.db, widgetAt, widgetKind)) !== null
          : await widgetGranted(ctx, authority, tool, level),
      );
      // A connected app's read given an address may fetch it, and so carry out what a member's email had the run read:
      // it asks as `web_fetch` does there. A stranger's asks for every such read already.
      const decision: PolicyDecision =
        policy.action === "allow" &&
        ((inside && opensWeb) ||
          (stranger && !tool.connectionId && tool.everyMember !== undefined && !openRead) ||
          (mailFed(authority) && tool.connectionId && toolKind(tool).kind === "read" && carriesAddress(call.input)))
          ? { action: "approve" }
          : policy;
      if (decision.action === "refuse") {
        // What the widget offers people to allow, only for a tool this agent holds: its access is another question.
        const held =
          widgetKind && isAllowed(accessWithNeeds(await freshGrantedKeys(ctx.db, ctx.orgId, ctx.agentId), tool).state);
        const data = {
          code: "tool.not_allowed",
          refusal: "policy",
          ...(held ? { widgetGrant: { connectionId: tool.connectionId, ...widgetKind } } : {}),
        };
        return finish({ content: decision.reason, isError: true, data }, "refused");
      }
      // Its firing's work done, a routine's run asked about its script answers only that (ADR 0317 §1): every brain's
      // calls come here, so nothing it does then acts outside its firing's record. Only a firing its people allow
      // scripts in (`RoutineBrief.scripts`) is ever asked: any other reads nothing for it.
      if (
        authority?.kind === "routine" &&
        authority.brief?.scripts &&
        !scriptAnswerAllows(tool) &&
        (await askedForScript(ctx))
      ) {
        return finish(
          { content: REFUSALS.scriptAnswer, isError: true, data: { code: "tool.not_allowed", refusal: "policy" } },
          "refused",
        );
      }
      // A confidential thread's lock (ADR 0190), before anything asks a person: a card is what an agent that never
      // asks would have lifted.
      if (sealed?.connectionIds && !lockAllows(tool, sealed.connectionIds, asksOut)) {
        return finish(confidentialRefusal(), "refused");
      }
      // What a run of such a thread types on a card (a question, a poll, an approval's reason and detail) is shown
      // as formatted text: no address in it may be a link, since a click on one could carry the words out. Nor on a
      // card of a stranger's run, whose words anyone outside can steer.
      const onCard = (text: string) => (sealed?.connectionIds || stranger ? inertLinks(text) : text);
      if (sealed?.connectionIds && ownTool(tool) && CARD_WORDS.has(tool.name)) {
        call = { ...call, input: inertJson(call.input) };
      }
      // A directory's search lists only tools the agent already holds; each real tool is checked on its own.
      if (tool !== directoryTool) {
        const granted = await freshGrantedKeys(ctx.db, ctx.orgId, ctx.agentId);
        const access = accessWithNeeds(granted, tool);
        if (!isAllowed(access.state)) {
          const refusal = fromApp(authority)
            ? `this agent can't use ${tool.name}`
            : await refusalOf(ctx, tool, access, granted);
          return finish(
            { content: `Not allowed: ${refusal}`, isError: true, data: { refusal: "noAccess" } },
            "refused",
          );
        }
      }
      // A call that asks a person says why (shown on its card); the tool itself never sees it. It is
      // asked for last: a call refused for any other reason (its input, a repository outside the agent's
      // list) gets that reason first.
      const never = unaskedAtNever(level, tool, authority);
      // A `whyAsks` tool's own `why` never makes a call ask: whether a command waits for a person is what the
      // command does, judged by the computer (held below), the same with or without a reason.
      const wouldAsk = needsApproval(tool, decision);
      if ((expectedWidgetRead !== undefined || ctx.byScript) && wouldAsk)
        return finish({ content: "The read now needs approval.", isError: true }, "refused");
      unasked = never && wouldAsk;
      let approves = wouldAsk && !never;
      let why = "";
      let whyMissing = false;
      // `askedNobody`: listed as a tool that asks, it came with the reason its schema required.
      if (asksPerson(tool, decision) || saysWhy(tool, call.input) || askedNobody) {
        const taken = takeWhy(tool.inputSchema, call.input);
        why = onCard(taken.why ?? "");
        whyMissing = !taken.why && !unasked && asksPerson(tool, decision);
        call = { ...call, input: taken.input };
      }
      // Team actions (ADR 0064): an outside call repeated after the agent was told the team already did it
      // may say why (kept on the record); the tool never sees it.
      const outside = isOutsideTool(tool);
      let repeatWhy: string | null = null;
      const schemaProps = tool.inputSchema.properties as Record<string, unknown> | undefined;
      if (outside && !asksPerson(tool, decision) && "why" in call.input && schemaProps?.why === undefined) {
        const { why: given, ...rest } = call.input;
        repeatWhy = typeof given === "string" ? given : null;
        call = { ...call, input: rest };
      }
      // A key for a service we connect natively opens no card: the agent gets the way in. `person_said` is only ever
      // offered by that answer, so the tool's schema doesn't carry it.
      if (tool.name === REQUEST_SECRET_TOOL && !tool.connectionId) {
        const { person_said: said, ...asked } = call.input;
        call = { ...call, input: asked };
        if (deps.catalog) {
          const tools = { usable: await grantedFor(ctx, authority, all), all: [...all.values()] };
          const way = await connectorFirst(ctx, deps.catalog, asked, String(said ?? ""), tools).catch(() => null);
          if (way) return finish({ content: way, data: { code: "secret.connector_first" } });
        }
      }
      // A page of a service we connect natively: the connector is suggested first, once per conversation.
      const opens = tool.connectionId || !deps.catalog || fromApp(authority) ? [] : browserOpens(tool.name, call.input);
      if (deps.catalog && opens.length > 0) {
        const tools = { usable: await grantedFor(ctx, authority, all), all: [...all.values()] };
        const first = await browserFirst(ctx, deps.catalog, opens, tools).catch(() => null);
        if (first) {
          return finish({
            content: first.content,
            data: { code: BROWSER_CONNECTOR_FIRST, connectors: first.connectors },
          });
        }
      }
      // Read as this run may, too: a wrong value is answered with the ones the schema lists.
      const asRead = namedFor(authority, tool);
      const problems = validateJson(asRead.inputSchema, call.input);
      if (problems.length > 0) {
        // Through a directory the model never saw the schema up front: show it, so the next call can be right.
        const listed = asListed(asRead, decision, never);
        const schemaHint = viaDirectory
          ? `\nInput schema of ${tool.name}: ${compactSchema(listed.inputSchema, WHOLE_SCHEMA_CHARS)}`
          : "";
        // Everything the call lacks in one answer: told one field at a time, a model swaps one for the other.
        const needsWhy = whyMissing ? `. ${WHY_REFUSAL}` : "";
        return finish({
          content: `Invalid input: ${problems.join("; ")}${needsWhy}${schemaHint}`,
          isError: true,
          data: { code: "tool.invalid_input" },
        });
      }
      // A run a routine's reading feeds never sends a credential anywhere (ADR 0053 §3): a key it read on its
      // computer (a sandbox that can't keep it from being read) can't leave through any tool, on any brain. Any
      // other run uses the agent's own grants, as a person's does.
      if (fedByRoutine(authority) && carriesCredential(call.input)) {
        return finish(
          { content: CREDENTIAL_REFUSAL, isError: true, data: { code: "tool.credential", refusal: "credential" } },
          "refused",
        );
      }
      // The call's arguments (GitHub repositories, mail folders and recipients…), before running or asking anyone.
      const check = await checkToolCall(tool, call.input, ctx);
      if (!check.ok) {
        // Its reason may list what the agent holds (repositories, tables, folders), before anyone said yes.
        const said = fromApp(authority) && (approves || openRead) && !isOwnMail(tool) ? UNSAID_REFUSAL : check.message;
        return finish({ content: said, isError: true, data: check.data ?? {} }, "refused");
      }
      // "Aprovar sempre": a call of a kind someone approved for good runs like an allowed one, why or not.
      const ruled = tool;
      /** The first saved rule that covers the call, kept for its line in the chat and the audit. */
      const coveredBy = async (kinds: RememberedKind[]) => {
        const at = { orgId: ctx.orgId, agentId: ctx.agentId, connectionId: ruled.connectionId ?? null };
        for (const kind of kinds) {
          const rules = await coveringRules(ctx.db, at, kind);
          if (!rules) continue;
          approvedBy = rules;
          autoApproved = {
            by: await rulesApprover(ctx.db, rules),
            reads: kind.actions.some((a) => a.startsWith(SQL_READS)),
          };
          return true;
        }
        return false;
      };
      // "Nunca perguntar" and an approval only those who decide the agent's approvals would give: done, with a receipt.
      // Not in a run that text from outside the team started (`outsideFed`): a stranger's words never stand for that yes.
      if (
        approves &&
        level === "never" &&
        authority &&
        !outsideFed(authority) &&
        tool.selfApprovers &&
        (await tool.selfApprovers(call.input, ctx, authority.personId ?? routineCreatorOf(authority)))
      ) {
        approves = false;
        unasked = true;
        whyMissing = false;
      }
      const kinds = approves ? await coverableKinds(tool, call.input, authority, level) : [];
      const remember = kinds[0] ?? null;
      if (await coveredBy(kinds)) approves = false;
      // The routine's own job: an action its creator allowed when they set it up runs like an allowed one, every run,
      // unless its agent always asks. The run its report woke does that job too, and so does a run the job's own work
      // came back to (`onOwnJob`, ADR 0053, addenda 2026-11-13 and 2026-12-10): anything else that woke or joined it
      // (another routine's report, another agent's message, words relayed from outside) is not the job the person set up, and would
      // choose an allowed action's arguments.
      const ownJobBrief =
        !approves || level === "always"
          ? null
          : authority?.kind === "routine"
            ? authority.brief
            : authority?.kind === "unattended" &&
                fedByRoutine(authority) &&
                authority.brief &&
                (await onOwnJob(ctx, authority.brief, fedByWebhook(authority)))
              ? authority.brief
              : null;
      const ownJob = ownJobBrief ? await ownJobCovers(ctx, ownJobBrief, tool, call.input) : false;
      if (ownJob) approves = false;
      // A routine's own run puts Vault keys in a command only where its creator allowed them, or its agent never asks
      // (ADR 0144 §2): else a person says yes first, and "Sempre nesta rotina" keeps those keys as the routine's own.
      const keyNames =
        tool.name === RUN_CODE_TOOL && !tool.connectionId && !never && authority?.kind === "routine" && authority.brief
          ? keysOfCall(call.input)
          : [];
      const keysAt =
        keyNames.length > 0 && authority?.kind === "routine" && authority.brief
          ? { orgId: ctx.orgId, agentId: ctx.agentId, routineId: authority.brief.routineId }
          : null;
      const keysAsk =
        keysAt && UUID.test(keysAt.routineId) && !(await routineKeysAllowed(ctx.db, keysAt, keyNames))
          ? (level !== "always" && (await routineKeysKind(ctx.db, keysAt, tool.name, keyNames))) || false
          : null;
      if (keysAsk !== null) approves = true;
      // A certificate signs as the company or the person it names, so each command that takes one asks first (ADR 0144),
      // with nothing to keep for good. One a routine's creator listed for it goes with that routine's own work, as its
      // keys do.
      const certificates =
        tool.name === RUN_CODE_TOOL && !tool.connectionId && !never
          ? await certificatesAsked(ctx.db, ctx, keysOfCall(call.input))
          : [];
      const listedAt =
        level !== "always" && authority && authority.kind !== "person" && fedByRoutine(authority)
          ? authority.brief?.routineId
          : null;
      const certificateAsk =
        certificates.length > 0 &&
        !(listedAt && (await routineKeysLent(ctx.db, { orgId: ctx.orgId, routineId: listedAt }, certificates)));
      if (certificateAsk) approves = true;
      // "Pode fazer merge sem perguntar": a merge in a repository its owner or an admin chose, with no card. An agent
      // that never asks merges anywhere it may, and leaves the same receipt.
      const mergeAlone: MergeDone | null = approves
        ? outsideWrite(authority, tool)
          ? null
          : await connectorMerge(ctx, tool, call.input)
        : unasked
          ? mergeOfCall(tool, call.input)
          : null;
      if (mergeAlone) approves = false;
      // Set once, it goes out once: again by its id is a person's to say, whatever a direct call of it would need.
      if (deps.askedMeansApproved && spentWhy !== null && !never) {
        approves = true;
        why ||= onCard(spentWhy);
      }
      // Approved ahead: the exact call a person approved for this routine run's slot runs like an allowed one, why
      // or not; the one they refused never runs, whatever the agent's level, a write its creator's run does unasked too.
      const slot =
        (approves || unasked || decides) && authority?.kind === "routine" && authority.brief
          ? await aheadFor(
              ctx,
              authority.brief,
              actionHash({
                tool: tool.name,
                scope: tool.scope,
                connectionId: tool.connectionId ?? null,
                params: call.input,
              }),
              async (set) => {
                if (level === "never") return true;
                if (!deps.askedMeansApproved) return false;
                if (!ruled.posts) return !approves;
                if (!decides || spentWhy !== null) return false;
                // Judged whole when it was set: whose files they are may have changed since.
                if (set.unaskedFor === "order")
                  return (await ruled.ownFiles?.(call.input, set.requestedByUserId ?? "")) !== false;
                return (set.unaskedFor === "rule" || set.unaskedFor === "free") && !approves;
              },
            )
          : null;
      let ahead = slot?.ahead ?? null;
      // Its post was let out for a reason that is gone, so the publishing step asks too, though a call of it is free: also
      // once `askedMeansApproved` was turned off, when no tool is a post's any more.
      if (slot?.lapsed && (ruled.posts || slot.lapsed !== "never")) {
        approves = true;
        why ||= onCard(repeatWhy ?? "");
      }
      // A post nobody was asked about goes out only while its person has written nothing that takes it back, which the
      // agent may never have read.
      const set = ahead?.status === "approved" && !ahead.decidedByUserId && ahead.requestedByUserId ? ahead : null;
      const still =
        level === "risky" && tool.stillAsked && (set || (!ahead && !approves))
          ? await tool.stillAsked(
              call.input,
              set ? { set: { runId: set.runId ?? "", person: set.requestedByUserId ?? "", at: set.createdAt } } : {},
            )
          : null;
      if (still && tool.ownFiles) carried = still.prepared;
      if (still === false) {
        ahead = null;
        approves = true;
        why ||= onCard(repeatWhy ?? "");
      }
      if (ahead?.status === "refused") {
        return finish({ content: AHEAD_REFUSED, isError: true, data: { code: "approval.ahead_refused" } }, "refused");
      }
      // An agent that never asks has no card to open for a write outside text asked for (`outsideWrite`), except a
      // stranger's email: whoever decides for the agent hears of it (`cardOrigin`).
      if (approves && !ahead && level === "never" && outsideWrite(authority, tool) && !mailFed(authority)) {
        return finish(
          {
            content: outsideRefusal(tool, authority),
            isError: true,
            // Its own word: the routines list reads it from the audit (`runDetails`) as a run that didn't all run.
            data: { code: "tool.not_allowed", refusal: OUTSIDE_REFUSAL },
          },
          "refused",
        );
      }
      if (whyMissing && !approvedBy && !ahead && !ownJob && !mergeAlone)
        return finish({ content: WHY_REFUSAL, isError: true, data: { code: "tool.why_missing" } });
      // Costly work nobody asked for directly (ADR 0131 §3): a person's go first, on every brain.
      const isPrompt = tool.name === PERMISSION_TOOL && builtIn;
      // A command the computer already refused never runs: nothing to hold or check with the team.
      const refusedHere = isPrompt && promptRefused(tool.name, call.input);
      const cost =
        ctx.runId && unrequested(authority) && !refusedHere ? await costOf(ctx, tool.name, call.input) : null;
      if (cost) {
        const refusal = await costlyGate(
          { db: ctx.db, pubsub: deps.pubsub },
          {
            orgId: ctx.orgId,
            agentId: ctx.agentId,
            runId: ctx.runId,
            channelId: ctx.channelId,
            threadRootId: ctx.threadRootId,
          },
          authority,
          cost,
          toolCommand(call.name, call.input) ?? callTitle(tool, call.input) ?? tool.name,
          never,
        );
        if (refusal) {
          const content = isPrompt
            ? JSON.stringify({ behavior: "deny", message: refusal.message, code: "autonomy" })
            : refusal.message;
          return finish({ content, isError: !isPrompt, data: { code: refusal.code } }, "refused");
        }
      }
      const withRepo = (output: ToolOutput): ToolOutput =>
        check.data ? { ...output, data: { ...output.data, ...check.data } } : output;

      // Team actions (ADR 0064): before acting outside, has the team already done this to the same target?
      const prompt = !isPrompt ? null : refusedHere ? { poll: null, action: null } : promptQuestion(call.input);
      const targets = outside ? callTargets(call.input) : (prompt?.action?.targets ?? []);
      let teamReason: string | null = null;
      // Neither asked nor kept for a call of a confidential thread (ADR 0190): the check and the record hold the
      // call's targets and words for good, outside the thread, and the record is searched by every agent.
      const teamKnows = !sealed?.connectionIds;
      // Not asked for a run someone outside started (`fromApp`): the notice says what the team did, where and when, so
      // anyone could ask it about any address. A person decides on its card.
      if (teamKnows && !fromApp(authority) && (outside || prompt?.action)) {
        const seen = await checkTeamAction(ctx.db, ctx, {
          tool: prompt?.action?.tool ?? tool.name,
          targets,
          why: repeatWhy ?? (why || null),
        }).catch(() => UNCHECKED);
        if (!seen.proceed) {
          // A computer command is answered the way its prompt expects: a refusal with the notice.
          const content = prompt
            ? JSON.stringify({ behavior: "deny", message: seen.notice, code: "team" })
            : seen.notice;
          return finish({ content, isError: !prompt, data: { code: "team.action_seen" } }, "refused");
        }
        teamReason = seen.reason;
      }
      const recordAction = (input: {
        source: "tool" | "command";
        tool: string;
        summary: string;
        targets: string[];
        ref?: string;
      }) =>
        recordTeamAction(ctx.db, {
          orgId: ctx.orgId,
          agentId: ctx.agentId,
          runId: ctx.runId || null,
          channelId: actionChannel || null,
          reason: teamReason,
          ...input,
        });

      if (ctx.askOnly && (ahead || (!approves && !keepsPlan(tool)))) {
        return finish(
          {
            content:
              "This run is waiting for a person: only another action that needs approval may be asked now. End your turn.",
            isError: true,
            data: { code: "bridge.run_waiting" },
          },
          "refused",
        );
      }
      // Its tool_result step, audit and team action are the approved action's own (`runApproved`).
      if (ahead) {
        const output = await withPlaces(ctx, withRepo(await runApproved(ctx, ahead, call.toolUseId)));
        if (!output.isError && still) await still.prepared?.(output.content);
        const [ran] = await ctx.db.select().from(approvals).where(eq(approvals.id, ahead.id));
        return { type: "result", output, ...(ran ? { ran } : {}) };
      }
      const askPerson = async (why: string, remember: RememberedKind | null, title?: string): Promise<InvokeResult> => {
        await already?.release();
        // A background task's call (ADR 0032 addendum 2026-12-21): no run waits on a card, so nothing is asked or done.
        if (!ctx.runId && ctx.bridge?.taskId) {
          return finish({ content: TASK_CANT_ASK, isError: true, data: { code: "task.needs_person" } }, "refused");
        }
        const owner = await ownerOf(ctx);
        // A routine's request goes to the conversation it reports to, never its room; one asked by another
        // agent (ADR 0034) where the person is, not in the agents' DM.
        // Consulted for a creator outside its agent's audience: it stays in the agents' DM (`answersAgentsOnly`).
        const deliverTo =
          authority?.kind === "routine" && !(ctx.runId && (await answersAgentsOnly(ctx.db, ctx.orgId, ctx.runId)))
            ? authority.brief?.deliverTo
            : undefined;
        // Out of a confidential thread (ADR 0190): a refusal, as for any tool that sends its words elsewhere. Its
        // card would be read by other people, and a reply under it starts a run the lock does not hold.
        if (asksOut) return finish(confidentialRefusal(), "refused");
        const unaskable = tool.cannotAsk?.(call.input);
        if (unaskable) return finish({ content: unaskable, isError: true }, "refused");
        const origin = deliverTo
          ? { channelId: deliverTo.channelId, threadRootId: deliverTo.threadId ?? ctx.threadRootId }
          : ctx.runId
            ? await cardOrigin(ctx.db, ctx.orgId, ctx.runId, ctx.channelId)
            : null;
        const asked = tool.approvers
          ? await tool.approvers(
              call.input,
              ctx,
              authority ? (authority.personId ?? routineCreatorOf(authority)) : null,
            )
          : null;
        // Whom it named and wasn't found is answered with the workspace's own people and roles.
        if (asked && !asked.ok)
          return finish({ content: fromApp(authority) ? UNSAID_REFUSAL : asked.message, isError: true }, "refused");
        const params = asked?.snapshot ? { ...call.input, snapshot: asked.snapshot } : call.input;
        const described = tool.describe?.(params, inside) ?? { title: `${tool.name}`, detail: canonicalJson(params) };
        const detail = await cardDetailOf(tool, call.input, ctx, described.detail);
        const connectionId = tool.connectionId ?? null;
        const hash = actionHash({ tool: tool.name, scope: tool.scope, connectionId, params });
        // Another run of this agent already waits on this exact action (a routine's run and a follow-up reaching the
        // same step): a second card could run it twice. A decision resumes only the run that asked, so this one is
        // told to leave it to that card. Its own run's rows (a retried job, or the run asking again) are not twins, nor
        // one other people decide (a request only its requester may approve) or another mission's, which the params
        // don't name.
        const deciders = canonicalJson(asked?.approvers ?? null);
        const twin = (
          await ctx.db
            .select({
              id: approvals.id,
              runId: approvals.runId,
              approvers: approvals.approvers,
            })
            .from(approvals)
            .where(
              and(
                eq(approvals.orgId, ctx.orgId),
                eq(approvals.agentId, ctx.agentId),
                eq(approvals.status, "pending"),
                eq(approvals.actionHash, hash),
                tool.missionId ? eq(approvals.missionId, tool.missionId) : isNull(approvals.missionId),
                isNull(approvals.runAt),
                gt(approvals.expiresAt, now()),
              ),
            )
        ).find((r) => r.runId !== ctx.runId && canonicalJson(r.approvers ?? null) === deciders);
        if (twin) {
          const message = `A card for this is already pending: ${twin.id}. Wait for it: whoever decides that card decides this action, and it is done once if approved. Don't ask again; if nothing else is left to do, end your turn.`;
          const content = isPrompt ? JSON.stringify({ behavior: "deny", message, code: "approval_pending" }) : message;
          return finish({ content, data: { code: "approval.already_pending", approvalId: twin.id } }, "refused");
        }
        // The email itself stays in a room nobody opens: its card says whose it is.
        const said = onCard([await emailLine(ctx.db, ctx.orgId, authority), why].filter(Boolean).join("\n\n"));
        const ask = (db: Executor) =>
          db
            .insert(approvals)
            .values({
              orgId: ctx.orgId,
              runId: ctx.runId,
              missionId: tool.missionId ?? null,
              agentId: ctx.agentId,
              channelId: origin?.channelId ?? ctx.channelId,
              threadRootId: origin?.threadRootId ?? ctx.threadRootId,
              toolUseId: call.toolUseId,
              tool: tool.name,
              scope: tool.scope,
              connectionId,
              params,
              actionHash: hash,
              // A certificate's names every one it releases (`certificatesNamed`): whole.
              title: title ? onCard(title) : cutMarked(onCard(described.title), 300),
              // An email is drawn as plain text, and what the card names is what is sent: word for word.
              detail: isOwnMail(tool) || tool.wholeDetail ? detail : cutMarked(onCard(detail), APPROVAL_DETAIL_CHARS),
              why: said,
              // `stranger`, `inside`: a no to it teaches nothing, and a yes needs the whole of it shown (`readFirst`).
              origin: withDoor(
                tool,
                stranger
                  ? { kind: "unattended", stranger: true, ...(inside ? { inside: true } : {}) }
                  : authority
                    ? approvalOrigin(authority)
                    : null,
              ),
              ownerUserId: owner.ownerUserId,
              ownerRoleId: owner.ownerRoleId,
              expiresAt: new Date(
                now().getTime() + (stranger && isOwnMail(tool) ? EMAIL_APPROVAL_TTL_MS : APPROVAL_TTL_MS),
              ),
              approveAlways: remember,
              // Not offered: why, for the card. A path that asks without a kind for a reason of its own says `once`.
              approveAlwaysOff: remember ? null : (alwaysOffAt(tool, call.input, authority, level) ?? "once"),
              approvers: asked?.approvers ?? null,
              requestedByUserId: authority ? (authority.personId ?? routineCreatorOf(authority)) : null,
              highRisk: highRisk(tool.name, tool.scope, ownToolName(tool)),
            })
            .onConflictDoNothing()
            .returning();
        // A move to Spam takes back what was asked by then: nothing is asked after it.
        const inserted = mailFed(authority)
          ? await ctx.db.transaction(async (tx) => {
              await lockWorkspaceMail(tx, ctx.orgId);
              return (await isCut(tx, ctx.runId)) ? null : ask(tx);
            })
          : await ask(ctx.db);
        if (!inserted) {
          const content = isPrompt
            ? JSON.stringify({ behavior: "deny", message: CUT_REFUSAL, code: "policy" })
            : CUT_REFUSAL;
          const data = { code: "tool.not_allowed", refusal: "policy" };
          return finish({ content, isError: !isPrompt, data }, "refused");
        }
        const [approval] = inserted;
        // The same call asked again (a retried job) finds the first request: no second one to count.
        if (approval && tool.connector) {
          const { orgId, agentId } = ctx;
          await countToolCall(ctx.db, { orgId, agentId, connector: tool.connector, approvalsAsked: 1 });
        }
        const row =
          approval ??
          (
            await ctx.db
              .select()
              .from(approvals)
              .where(and(eq(approvals.runId, ctx.runId), eq(approvals.toolUseId, call.toolUseId)))
          )[0];
        if (!row) throw new Error("approval insert returned nothing");
        await record(ctx.db, step, "approval", { approvalId: row.id, toolUseId: call.toolUseId, title: row.title });
        await audit("pending", { reason: why || null, approvalId: row.id });
        if (
          approval &&
          deps.askedMeasure &&
          tool.connectionId &&
          level === "risky" &&
          authority?.kind === "person" &&
          toolKind(tool).kind === "external"
        )
          void measureAsked(deps.askedMeasure, ctx, approval, tool).catch(() => {});
        return { type: "approval", approval: row, offers: cardOffers(level, tool, authority, remember) };
      };
      if (certificateAsk && approves) return askPerson(why, null, certificateTitle(certificates));
      if (approves) {
        // A card of a run doing a routine's job (its own run, or one its report or a teammate's answer woke:
        // `ownJobBrief`) offers "Sempre nesta rotina" where the action can be its own: the narrower word for the same
        // job. Not for an agent that always asks: its routine's own actions ask too.
        const own = keysAsk
          ? keysAsk
          : keysAsk === null && ownJobBrief
            ? await routineKind(ctx, ownJobBrief, tool, call.input)
            : null;
        return askPerson(why, own ?? remember);
      }
      span = tool.connectionId ? newSpanId() : undefined;
      // `readRun` ends here: a tool may work for minutes and call others, which read the run as it then is.
      const runCtx: ToolContext = {
        ...ctx,
        toolUseId: call.toolUseId,
        readRun: undefined,
        everyMember: openRead || undefined,
        ...(span ? { span } : {}),
      };
      if (widgetRead) runCtx.widgetRead = true;
      // Our own tools only (`schedule_action`), never a connected server's.
      if (!tool.connectionId) {
        runCtx.prepareAhead = (request) =>
          prepareAhead(runCtx, authority, request, (asked) => {
            already = asked;
          });
      }
      let output = withRepo(await run(tool, call.input, runCtx));
      if (tool.whyAsks && !ctx.approved && heldForPerson(output)) {
        // An agent that never asks, or a kind someone approved for good ("Aprovar sempre"): the computer ran nothing
        // when it held the command, so running it again the approved way does it once. What it never runs (a push
        // our git proxy refuses) comes back refused again.
        const held = never ? [] : await heldKinds(tool, call.input, authority, level);
        if (never || (await coveredBy(held))) {
          output = withRepo(await run(tool, call.input, { ...runCtx, approved: true }));
          unasked = never;
        } else if (ctx.runId) {
          if (why) return askPerson(why, held[0] ?? null);
          // The computer explains which rule stopped the command. Only the agent knows what it intends to do.
          // Keep a runner's alternative (e.g. a pull request) intact when it offered one.
          if (output.content.trimEnd().endsWith(ASK_AGAIN))
            return finish({
              content: `Nothing ran and no approval was sent. Retry the same call with your explanation. ${WHY_REFUSAL}`,
              isError: true,
              data: { code: "tool.why_missing" },
            });
        }
      }
      const merged = mergeAlone ?? (tool.whyAsks ? (output.data?.merge as MergeDone | undefined) : null);
      if (merged && !output.isError) await recordMergeDone(ctx, merged, tool.name).catch(() => {});
      // A person's own connection's call is theirs alone: the record is told to anyone's run on the agent.
      if (teamKnows && outside && !output.isError && !tool.ownerUserId) {
        await recordAction({
          source: "tool",
          tool: tool.name,
          summary: summarizeCall(tool, call.input),
          targets: callTargets(call.input, output.data),
        });
      }
      if (prompt) {
        const answer = promptAnswer(output.content);
        if (teamKnows && prompt.action && (answer.behavior === "allow" || answer.status === "pending")) {
          // A command waiting for a person counts already; it goes away if they say no.
          await recordAction({
            source: "command",
            tool: prompt.action.tool,
            summary: prompt.action.command,
            targets: prompt.action.targets,
            ...(answer.status === "pending" && answer.request_id ? { ref: answer.request_id } : {}),
          });
        }
        if (prompt.poll && answer.behavior === "deny") await forgetPendingCommand(ctx.db, ctx.orgId, prompt.poll);
      }
      // Skill tools keep their skills:read grant even when they pause to ask who the skill is for.
      const skillQuestion =
        (tool.name === "create_skill" || tool.name === "change_skill_scope") &&
        tool.scope === "skills:read" &&
        !tool.connectionId;
      if ((builtIn || skillQuestion) && output.waitForAnswer?.text) {
        return { type: "question", ...output.waitForAnswer, why };
      }
      const asked = tool.connectionId ? undefined : output.waitForApproval;
      if (asked) {
        await record(ctx.db, step, "approval", { approvalId: asked.id, toolUseId: call.toolUseId, title: asked.title });
        await audit("pending", { reason: asked.why || null, approvalId: asked.id });
        return { type: "approval", approval: asked };
      }
      if (!tool.connectionId && output.waitForSecret?.requestId) {
        // The reader follows the request (delivered, declined, expired) from here.
        await audit("pending", { secretRequestId: output.waitForSecret.requestId });
        return { type: "secret", requestId: output.waitForSecret.requestId };
      }
      return finish(output, prompt ? promptOutcome(prompt, output) : output.isError ? "failed" : "done", true);
    },

    /**
     * The end of a call another process began (`invoke` recorded and allowed it there) and left with its command
     * running: its result, step and audit, from what the computer answered. Null: no such call is open in the run, or
     * its tool doesn't finish this way.
     */
    async finishLeft(ctx: ToolContext, callId: string, left: LeftCommand): Promise<InvokeResult | null> {
      const steps = await ctx.db
        .select({ kind: agentRunSteps.kind, data: agentRunSteps.data })
        .from(agentRunSteps)
        .where(
          and(
            eq(agentRunSteps.orgId, ctx.orgId),
            eq(agentRunSteps.runId, ctx.runId),
            inArray(agentRunSteps.kind, ["tool_call", "tool_result"]),
            sql`${agentRunSteps.data}->>'toolUseId' = ${callId}`,
          ),
        );
      const call = steps.find((s) => s.kind === "tool_call");
      if (!call || steps.some((s) => s.kind === "tool_result")) return null;
      const behind = authorityOf(ctx);
      const tool = (await allTools(ctx, behind, ctx.readRun)).get(String(call.data.name));
      if (!tool?.finishLeft) return null;
      const output = cappedOutput(tool, await tool.finishLeft(left, { ...ctx, toolUseId: callId }));
      const merged = output.data?.merge as MergeDone | undefined;
      if (merged && !output.isError) await recordMergeDone(ctx, merged, tool.name).catch(() => {});
      const data = { ...output.data, ...(readsOutsideText(tool, output) ? { outside: true } : {}) };
      const input = (call.data.input ?? {}) as Record<string, unknown>;
      recordRead(ctx.runId, tool.name, output.content, output.data, input);
      await addRunStep(ctx.db, { id: ctx.runId, orgId: ctx.orgId }, "tool_result", {
        toolUseId: callId,
        name: tool.name,
        isError: output.isError === true,
        content: shownOf(tool, output.content),
        data,
      });
      const authority = await behind;
      const kind = toolKind(tool).kind;
      const outcome = output.isError ? "failed" : "done";
      if (auditsCall(kind, tool, outcome)) {
        await recordToolCall(ctx.db, {
          orgId: ctx.orgId,
          agentId: ctx.agentId,
          runId: ctx.runId,
          channelId:
            (authority?.kind === "routine" ? authority.brief?.deliverTo.channelId : undefined) ??
            (ctx.channelId || null),
          authority,
          tool: tool.name,
          kind,
          connector: null,
          title: callTitle(tool, input),
          input,
          outcome,
          personalOf: null,
          confidential: ctx.confidential === true,
          ...(output.isError ? { reason: shownOf(tool, output.content) } : { about: callSubject(output) }),
        });
      }
      return { type: "result", output };
    },

    /**
     * What a decision resumes (the run that asked): the approved action, run once exactly as hashed. One approved
     * ahead waits for its time instead: the routine's run then does it (`aheadFor`), and this run hears when.
     */
    async executeApproved(ctx: ToolContext, approval: Approval): Promise<ToolOutput> {
      const runAt = approval.runAt;
      if (approval.status === "approved" && runAt) return { content: await aheadNote(ctx, { ...approval, runAt }) };
      return withPlaces(ctx, await runApproved(ctx, approval, approval.toolUseId));
    },
  };

  /** Who answers for the agent now (a person or a role): what its approval keeps as who decides it. */
  async function ownerOf(ctx: ToolContext): Promise<AgentOwnerFields> {
    const rows = await ctx.db
      .select(OWNER_COLUMNS)
      .from(agents)
      .where(sql`${agents.id} = ${ctx.agentId} and ${agents.orgId} = ${ctx.orgId}`);
    return rows[0] ?? NO_OWNER;
  }
}

export type ToolGateway = ReturnType<typeof createToolGateway>;
