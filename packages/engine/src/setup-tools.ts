import { createMemoryPubSub, holdEvents, type PubSub } from "@agenteschat/adapters";
import { and, count, eq, inArray, isNull, or, schema, sql } from "@agenteschat/db";
import { isKnownProvider, PROVIDERS } from "@agenteschat/providers";
import { ROUTINE_PROMPT_MAX } from "@agenteschat/tokens/routines";
import { actWithUndo, recordAgentActions, WORKSPACE_ACTION_KIND } from "./agent-actions";
import { agentMailFor } from "./agent-mail/addresses";
import {
  AGENT_PROPOSAL_CARD,
  type AgentProposalCard,
  agentProposalGroup,
  agentsLike,
  agentsLikeText,
  answersWords,
  askAgentProposal,
  checkAgentDraft,
  createProposedAgent,
  deciderCanOpen,
  mayCreateAgents,
  type SuggestedAi,
  suggestAgentAi,
  supersedeOlderProposals,
} from "./agent-proposals";
import { agentsByHandle, getAgentCached } from "./agents";
import { accountDisplayName } from "./ai-accounts/name";
import type { AiStatusDeps } from "./ai-status";
import { AGENT_LOOK } from "./appearance";
import { listApprovals } from "./approvals";
import { createChannel, listChannels, namesChannel, typedChannelName } from "./channels";
import { findMember } from "./chat-tools";
import { CONNECTOR_CATALOG } from "./connectors/catalog";
import { activeConnections } from "./connectors/connections";
import { isCustom } from "./connectors/custom";
import { connectorListing, type ServerCatalog, signsInByOAuth } from "./connectors/listing";
import { type ServerProbe, serverKey } from "./connectors/oauth-mcp";
import { isOwnGitAccount } from "./connectors/own-github";
import { MCP_PRESETS, presetForServer, presetOf } from "./connectors/presets";
import { CONNECTOR_NAMES } from "./connectors/sites";
import { cardPlace, NO_PERSON_READS } from "./consultations";
import { askedActionLater, askedFor, settleRequested } from "./context/asked";
import { askedWords, proposeSettings } from "./context/proposals";
import type { ContextDeps } from "./context/summaries";
import { showRows } from "./context/tools";
import { publishMessageCreated } from "./events";
import { EXPLAIN_AGENT_TOOL, explainsEmail, explainTools } from "./explain-tools";
import { agentNamed, editDistance, firstOf } from "./format";
import { isGitHostId } from "./git/hosts/refs";
import { createDepartmentAction } from "./lodi-actions/channels";
import { updateChannel } from "./management";
import { insertMessage, messageView, parseMentionHandles } from "./messages";
import { adminsOf, cardAskGroup, notifyCardWaits } from "./notification-producers";
import { can, getMembership } from "./organizations";
import { OUTSIDE_REQUEST } from "./outside-approvals";
import type { RolePermission } from "./permissions";
import { place } from "./places";
import { offerProxyTool } from "./proxy-card";
import { personBehindCall, relayedRefusal, relayedRequest } from "./requester";
import { isRightHand } from "./right-hand";
import { queueRightHandLook } from "./right-hand-approvals";
import { liveLodiSwitches } from "./right-hand-lane";
import { type LodiPrefsPatch, readLodiPrefs, setLodiPrefs } from "./right-hand-prefs";
import { bodyCode } from "./run-tools";
import { REPORT_SCHEMA, SCHEDULE_INPUT } from "./schedule-tools";
import type { WantedLine } from "./settings-proposals";
import { AGENT_SKILLS_PER_SAVE } from "./skills";
import { speechOwnerIn } from "./speech-settings";
import { CREATED_AGENT_ACTION } from "./surfaces/config";
import { DONE_ON_SURFACE, notSaidOnSurface, surfaceSetup, undoOnSurface, waitsInApp } from "./surfaces/setup-words";
import { noAgentText } from "./team";
import {
  NO_DRAFTED_GATES,
  OFFER_ANSWERS_TOOL,
  PROPOSE_TEAM_SCHEMA_PERSONAL,
  PROPOSE_TEAM_TOOL,
  teamTools,
} from "./team-proposals";
import { SET_TEAM_WEEK_TOOL } from "./team-week";
import { OFFER_CONNECT_APP_TOOL } from "./tools/connector-first";
import { APPROVAL_TTL_MS } from "./tools/gateway";
import { APPROVALS_LEVELS, type ApprovalsLevel } from "./tools/run-policy";
import { ALL_TOOLS, grantedScopeKeys, grantKey } from "./tools/scopes";
import type { ToolContext, ToolDefinition, ToolOutput, ToolSource } from "./tools/types";
import { whyNoAnswerTool } from "./why-no-answer";
import {
  type ActionServices,
  actNow,
  askWorkspaceAction,
  changesThisRun,
  INVITE_ACTION,
  MAX_ACTIONS_PER_RUN,
  MAX_INVITES_PER_CARD,
  offerWorkspaceAction,
  type ServerLinks,
  workspaceAction,
  workspaceActionTool,
} from "./workspace-actions";
import { isPersonalWorkspace } from "./workspace-mode";

const { agentActions, agentGroups, agentRuns, agents, channels, machineAccounts, messages, orgRoles, skills } = schema;

/** The setup tools' scope: a tool group of its own, loaded when a message is about setting up (ADR 0043). */
export const SETUP_SCOPE = "setup:write";
export const OFFER_CONNECT_AI_TOOL = "offer_connect_ai";
export const CREATE_CHANNEL_TOOL = "create_channel";
export { OFFER_CONNECT_APP_TOOL };
export const PROPOSE_AGENT_TOOL = "propose_agent";
export const OFFER_INVITES_TOOL = "offer_invites";
/** Archiving or deleting teammates, one card for them all (ADR 0137 amendment): any agent with setup tools. */
export const PROPOSE_REMOVE_AGENTS_TOOL = "propose_remove_agents";
/** `propose_remove_agents` called with a channel: archiving would take the agents out of the whole workspace. */
const CHANNEL_NOT_REMOVAL =
  "Nothing proposed: propose_remove_agents archives agents from the whole workspace, never from one channel. To take agents out of a channel, call propose_settings_change with `leave` for each of them (they stay in the workspace). Archive them only if the person asked for that in so many words.";
/** At most this many agents on one removal card. */
export const MAX_REMOVALS_PER_CARD = 20;
/** Teammates' settings on one card (ADR 0137): the right hand's, and any agent's with setup tools (ADR 0139). */
export const PROPOSE_SETTINGS_TOOL = "propose_settings_change";
/** An agent asking for its own settings on that card, in any run: every agent but the right hand (ADR 0137). */
export const REQUEST_SETTINGS_TOOL = "request_settings_change";
/** The right hand's cards for what a person does elsewhere in the app (ADR 0137 §4): no other agent has them. */
export const OFFER_APPROVALS_TOOL = "offer_approvals";
export const PROPOSE_MEMBER_CHANGES_TOOL = "propose_member_changes";
export const OFFER_OPEN_PAGE_TOOL = "offer_open_page";
/** "Ligar mensagens de voz": where nothing on this server turns voice into text yet (ADR 0100). */
export const OFFER_VOICE_SETUP_TOOL = "offer_voice_setup";
export const VOICE_SETUP_CARD = "action_voice_setup";
/** At most this many approvals, or people's changes, on one card. */
export const MAX_ROWS_PER_CARD = 20;
/** The cards' `bodyCode`s (`chat.body.action_approvals`, `settings_proposal` with `names`, `action_open_page`). */
export const APPROVALS_CARD = "action_approvals";
export const MEMBER_CHANGES_CARD = "settings_proposal";
export const OPEN_PAGE_CARD = "action_open_page";
/**
 * The screens an "Abrir" card opens (`offer_open_page`), each with what it is for the model. The screen asks what
 * it always asks there (the email code and the typed name of a deletion, Stripe for billing, our dialogs for keys)
 * and checks the clicker's permissions. Mirrored in `@agenteschat/client/lib/app-pages` (their paths on the web and
 * the phone).
 */
export const APP_PAGES = {
  billing: "Billing: the plan, payment method, invoices and canceling (Stripe's checkout and portal open from there)",
  delete_workspace: "Deleting this workspace (owners): its email code, typed name and grace period",
  delete_account: "Deleting their whole account, not one workspace: it goes at once and for good after its email code",
  account: "Their profile, password and sign-in methods",
  appearance: "How the app looks to them: theme, sounds, how conversations read, the sidebar's list of agents",
  ai_accounts: "AI accounts and API keys, typed only in our dialogs",
  workspace: "Workspace settings: name, logo, time zone and the context every agent reads",
  members: "People: members, invitations, requests to join",
  roles: "Roles and what each may do",
  audit: "The audit log",
  usage: "Usage and costs",
  computers: "Computers for the agents",
  task_manager: "Task manager: what each agent is doing now, what waits for room on the computer, stopping a task",
  connectors: "Apps, MCP servers, mailboxes and databases",
  skills: "Skills",
  storage: "File storage",
  notifications: "Their notifications",
  linked_accounts:
    "Their accounts on outside apps linked to agentes.chat (a chat app, a social network) and the Google account you know them by in Google Meet: link, unlink, the workspace that answers there, the unread reminder",
  right_hand: "Your own settings (name, AI, budget, who may use you)",
  import: "Importing agents",
  approvals: "Approvals, waiting and decided",
  proposals: "The Agent improvements filter in the inbox (what changed, why and how to undo it)",
  routines: "Routines",
  sectors:
    "Team › Departments (setores): every department with its agents and channels; create, rename, merge or delete one",
  drive: "Drive (files)",
  wiki: "Wiki",
  issues: "Issues",
  calendar: "Calendar",
  vault: "The Vault: saved passwords and contact details, password managers, who may use each",
  ai_apps: "AI apps signed in to their account and their personal tokens",
  approval_settings: "Who approves for them while away, and whether you may approve for them",
  media: "GIFs and stickers for the workspace (Settings)",
  voice: "Voice messages and the speech key (Settings)",
  agent: "An agent's page (instructions, memory, access, its own delete): needs `agent`",
  channel: "A channel (its settings, members, archiving): needs `channel`",
} as const;
export type AppPage = keyof typeof APP_PAGES;
/** Who may use each screen, when not everyone (the screen still checks it). */
const PAGE_PERMISSION: Partial<Record<AppPage, RolePermission | "manage_owners">> = {
  billing: "manage_billing",
  delete_workspace: "manage_owners",
  workspace: "configure",
  roles: "manage_roles",
  audit: "view_audit",
  skills: "manage_agents",
  storage: "configure",
  right_hand: "manage_agents",
  import: "create_agents",
  media: "configure",
  voice: "configure",
};

/** What one run may make: enough for a request, never a flood (also all a prompt injection gets). */
export const MAX_CARDS_PER_RUN = 3;
/** The right hand sets a whole team up in one turn ("a team for my agency"): one card per agent, a few more. */
export const MAX_CARDS_PER_RUN_RIGHT_HAND = 10;
/** A settings card's `bodyCode` (`chat.body.settings_proposal`, with `names`). */
export const SETTINGS_PROPOSAL_CARD = "settings_proposal";
export const MAX_CHANNELS_PER_RUN = 5;
/** A Connect card's `bodyCode` (the apps say it with `chat.body.action_connect_ai`). */
export const CONNECT_AI_CARD = "action_connect_ai";
/** A connect-an-app card's `bodyCode` (`chat.body.action_connect_app`, with `name`); one with no name, `ADD_MCP_CARD`. */
export const CONNECT_APP_CARD = "action_connect_app";
export const ADD_MCP_CARD = "action_add_mcp";
/** An invite card's `bodyCode` (`chat.body.action_invite_people`). */
export const INVITE_CARD = "action_invite_people";

export type ConnectAiStep = "claude" | "chatgpt" | "api_key";

const STEPS: Record<ConnectAiStep, string> = {
  claude: "a Claude plan",
  chatgpt: "a ChatGPT plan",
  api_key: "an API key",
};

/**
 * `meta.actionCard` of an agent's card (ADR 0061): its button opens the app's own dialog, filled in. It
 * keeps no state: the app tells it's done from live data (its agents can think; for a plan, with that plan).
 */
export interface ActionCard {
  kind: "connect_ai";
  /** The person behind the run that offered it; null when nobody was. */
  forUserId: string | null;
  params: {
    /** The dialog's step; none = its first one (a plan or a key). */
    what?: ConnectAiStep;
    /** With `api_key`: the catalog provider. */
    provider?: string;
    /** The agents to connect; none = any agent the person may change. */
    agentIds: string[];
    /** The agent's line for the person, in their language. */
    why: string;
  };
}

/**
 * "Conectar Linear" or "Adicionar MCP": its button opens the app's own connect dialog, at the catalog entry (`connector`)
 * or at "connect by address" with `url` filled in (none: the person types it). A server by address says how it signs
 * in and the scopes it asks, when it answered in time. Done from live data (a connection to it); `connectedAt` and
 * `connectionId` once a connection settled it (`settleConnectCards`), which woke the agent, or left it waiting for a
 * person to give it the connection (`waitsAccess`, `wakeConnectCards`).
 */
export interface ConnectAppCard {
  kind: "connect_app";
  forUserId: string | null;
  params: {
    connector?: string;
    url?: string;
    signIn?: "oauth" | "key" | "open";
    scopes?: string[];
    /** Up to three people who may connect it for the team, when the person who asked may not. */
    deciderIds?: string[];
    why: string;
  };
  connectedAt?: string;
  connectionId?: string;
  waitsAccess?: boolean;
}

/** "Convidar pessoas": its button opens the app's invite dialog with the addresses filled in, as members. */
export interface InviteCard {
  kind: "invite_people";
  forUserId: string | null;
  params: { emails: string[]; why: string };
}

/** "Decidir aprovações": the approvals waiting for this person, each decided on the card as whoever clicks. */
export interface ApprovalsCard {
  kind: "approvals";
  forUserId: string;
  /** `digest`: the right hand posted it by itself, as the summary of what waits on this person. */
  params: { approvalIds: string[]; why: string; digest?: boolean };
}

/**
 * One person's change on a people card: ownership, roles given or taken, or removal from the workspace. `name` as it
 * was then, so a removed person's row still reads who it was.
 */
export type MemberChangeRow = { userId: string; name: string } & (
  | { role: "owner" | "member" }
  | { addRoleIds: string[]; removeRoleIds: string[] }
  | { remove: true }
);

/** "Mudar pessoas": a row per change, applied with the members screen's own calls and confirmation. */
export interface MemberChangesCard {
  kind: "member_changes";
  forUserId: string;
  params: { rows: MemberChangeRow[]; why: string };
}

/**
 * "Ligar mensagens de voz": for the server's owner, its button downloads the speech model to the server's computer
 * when it fits there (or opens the setup's dialog); anyone else asks the owner from it. Done from live data
 * (`speechState`), so it keeps no state.
 */
export interface VoiceSetupCard {
  kind: "voice_setup";
  forUserId: string | null;
  params: { why: string };
}

/** "Abrir …": opens one of the app's screens (`APP_PAGES`), at an agent or a channel for those two. */
export interface OpenPageCard {
  kind: "open_page";
  forUserId: string | null;
  params: { page: AppPage; agentId?: string; channelId?: string; why: string };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Words people and models put around a service's name when they mean its MCP server ("Sentry MCP", "o MCP do
 * Sentry", "Vercel's official MCP server"): never part of a name in the catalog.
 */
const AROUND_A_NAME = new Set(
  "a an app conector connector da das de do dos mcp o official oficial remote remoto server servidor the".split(" "),
);

/** A name as the catalog is searched by: no accents or case, without the words around it (`AROUND_A_NAME`). */
function nameKey(name: string) {
  return name
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !AROUND_A_NAME.has(w))
    .join("");
}

/** A label without what its variant is ("Cloudflare (logs)" → "cloudflare"): the brand people name it by. */
const brandKey = (label: string) => slug(label.replace(/\s*\(.*\)\s*$/, ""));

interface CatalogEntry {
  id: string;
  label: string;
  available: boolean;
  soon: boolean;
}

/** Every entry of the catalog: as this server's connectors store lists it with `server`, else all of them. */
const catalogEntries = (server?: ServerCatalog): CatalogEntry[] =>
  server
    ? connectorListing(server)
    : [...Object.values(CONNECTOR_CATALOG), ...MCP_PRESETS].map((c) => ({ ...c, available: true, soon: false }));

/**
 * A catalog connector or one-click MCP server by its id or name ("GitHub", "google-drive", "MCP do Sentry"), or by its
 * brand when only one entry has it ("Cloudflare" has two: `catalogNear` names them). With `server`, as this server's
 * connectors store lists it, whether it connects here (`soon`: its vendor hasn't approved agentes.chat).
 */
export function catalogConnector(name: string, server?: ServerCatalog): CatalogEntry | null {
  const all = catalogEntries(server);
  const by = (key: string) =>
    key
      ? (all.find((c) => slug(c.id) === key) ??
        all.find((c) => slug(c.label) === key) ??
        all.find((c) => CONNECTOR_NAMES[c.id]?.some((n) => slug(n) === key)))
      : undefined;
  const key = nameKey(name);
  const brand = key ? all.filter((c) => brandKey(c.label) === key) : [];
  const hit = by(slug(name)) ?? by(key) ?? (brand.length === 1 ? brand[0] : undefined);
  return hit ? { id: hit.id, label: hit.label, available: hit.available, soon: hit.soon } : null;
}

/** At most this many entries close to a name the catalog doesn't have. */
const NEAR_NAMES = 5;

/**
 * The catalog's entries close to a name it doesn't have, for the agent to pick from: its brand's variants, names it
 * starts or that start it, and one or two letters off (a typo). Their labels, in the catalog's order.
 */
export function catalogNear(name: string, server?: ServerCatalog): string[] {
  const key = nameKey(name);
  if (key.length < 3) return [];
  const near = (k: string) =>
    k === key ||
    k.startsWith(key) ||
    (k.length >= 4 && key.startsWith(k)) ||
    (key.length >= 4 && editDistance(k, key) <= (key.length >= 7 ? 2 : 1));
  return catalogEntries(server)
    .filter((c) => [brandKey(c.label), slug(c.id), ...(CONNECTOR_NAMES[c.id] ?? []).map(slug)].some(near))
    .map((c) => c.label)
    .filter((label, i, labels) => labels.indexOf(label) === i)
    .slice(0, NEAR_NAMES);
}

/** Names of what the connectors store connects outside the catalog list: a mailbox (Email) or a database. */
const MAILBOX_NAMES = new Set([
  "email",
  "mail",
  "gmail",
  "outlook",
  "hotmail",
  "icloud",
  "yahoo",
  "imap",
  "mailbox",
  "inbox",
]);
const DATABASE_NAMES = new Set(["database", "db", "postgres", "postgresql", "banco", "bancodedados"]);

/**
 * On an outside chat, a mailbox (Gmail or Outlook, by the name given) or a Postgres database is connected on a page of
 * ours, as the app's Settings would: null where nobody reads the run there, or for a mailbox of another
 * kind, which the app's Settings connect.
 */
async function surfaceMailOrDatabase(ctx: ToolContext, where: "Email" | "Database", name: string) {
  const key = slug(name);
  const connector =
    where === "Database" ? "database" : key === "gmail" ? "gmail" : key === "outlook" ? "outlook" : null;
  if (!connector) return null;
  const label = connector === "database" ? "Postgres" : connector === "gmail" ? "Gmail" : "Outlook";
  const { surfaceConnectView } = await import("./surfaces/views");
  // A mailbox is its person's (ADR 0038); a database is the team's.
  const personal = connector !== "database";
  return surfaceConnectView(ctx, { kind: "connect", app: { connector, label, personal } });
}

/**
 * What `offer_connect_app` answers for an app that is connected and working already, for the team or as the person's
 * own: its card would show done with nothing to press, so the way out is said instead. Null when it isn't connected,
 * or its sign-in stopped working (the card then signs it in again).
 */
async function connectedAlready(
  ctx: ToolContext,
  known: { id: string; label: string } | null,
  url: string | null,
  forUserId: string | null,
): Promise<ToolOutput | null> {
  const same = (c: { connector: string; serverUrl: string }) =>
    known
      ? c.connector === known.id || (isCustom(c) && presetOf(c)?.id === known.id)
      : url !== null && serverKey(c.serverUrl) === serverKey(url);
  const working = (await activeConnections(ctx.db, ctx.orgId)).filter(
    (c) =>
      c.status !== "needs_reconnect" &&
      (!c.ownerUserId || (c.ownerUserId === forUserId && !isOwnGitAccount(c))) &&
      same(c),
  );
  if (working.length === 0) return null;
  const granted = await grantedScopeKeys(ctx.db, ctx.orgId, ctx.agentId);
  // "All tools" never covers a person's own connection.
  const on = (c: (typeof working)[number]) =>
    (!c.ownerUserId && granted.has(grantKey(null, ALL_TOOLS))) || [...granted].some((k) => k.startsWith(`${c.id}|`));
  const c = working.find(on) ?? working.find((x) => !x.ownerUserId) ?? working[0];
  if (!c) return null;
  const access = on(c)
    ? "It is on for you: use its tools."
    : c.ownerUserId
      ? "It isn't on for you: the person gives it to you on your page, under Apps."
      : `It isn't on for you: ask for it now with request_permission (connector:${c.id}).`;
  return {
    content: `No card was posted: ${known?.label ?? new URL(c.serverUrl).host} is already connected${c.ownerUserId ? " as the person's own" : ""}. ${access} Another account, or a new sign-in for this one, is made in ${place("connectors")}: when that is what they want, tell the person exactly this.`,
    isError: true,
  };
}

/** How long a Connect card waits for its server to say how it signs in. */
export const CARD_PROBE_MS = 2_500;

/**
 * What a Connect card says of a server by address: how it signs in, and the OAuth scopes it asks (at most 12). Null
 * when it didn't answer in `CARD_PROBE_MS` or couldn't be read: its dialog finds out.
 */
async function signInOf(probe: (url: string) => Promise<ServerProbe>, url: string) {
  const answer = await Promise.race([
    probe(url).catch(() => null),
    new Promise<null>((done) => setTimeout(() => done(null), CARD_PROBE_MS)),
  ]);
  if (!answer) return null;
  if (answer.kind === "oauth") return { signIn: "oauth" as const, scopes: answer.scopes.slice(0, 12) };
  return { signIn: answer.kind === "open" ? ("open" as const) : ("key" as const) };
}

/** An MCP server's address as a card may carry it: https, with no user or password in it. */
export function mcpAddress(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Whether the person behind the run may do it themselves, and else whether someone who may can open the
 * conversation the card goes to (so the card is still of use): what the tool tells the agent to say.
 */
export async function whoActs(ctx: ToolContext, userId: string | null, permission: RolePermission, channelId: string) {
  const membership = userId ? await getMembership(ctx.db, userId, ctx.orgId) : null;
  if (can(membership, permission)) return "person" as const;
  return (await deciderCanOpen(ctx.db, ctx.orgId, channelId, permission)) ? ("admin_here" as const) : null;
}

/** A card with no place (`cardPlace`): nobody would see it. */
export const NOBODY_READS: ToolOutput = { content: NO_PERSON_READS, isError: true };
const failed = (error: unknown): ToolOutput => ({
  content: `Failed: ${error instanceof Error ? error.message : String(error)}`,
  isError: true,
});
const noAgents = async (ctx: ToolContext, missing: string[]): Promise<ToolOutput> => ({
  content: await noAgentText(ctx, missing),
  isError: true,
});

export async function hopOf(ctx: ToolContext) {
  const [run] = await ctx.db.select({ hop: agentRuns.hop }).from(agentRuns).where(eq(agentRuns.id, ctx.runId));
  return run?.hop ?? 0;
}

/**
 * What the right hand puts to the person for an answer: one a turn (`cardsLeft`). Its own invite card is a catalog
 * action's (`INVITE_ACTION`), counted beside these.
 */
const ASKING_CARDS = ["connect_ai", "connect_app", "invite_people", "team_proposal"];

/**
 * The run's cards so far (Connect cards and proposals alike), or an error once it has made its share. `asks`: this
 * card waits on the person, and the right hand waits for one answer before the next thing (ADR 0137 §10), so a second
 * one in a turn tells it to stop, as no error: nothing failed, and the person can always type.
 */
export async function cardsLeft(ctx: ToolContext, asks = false): Promise<ToolOutput | null> {
  const here = and(eq(messages.orgId, ctx.orgId), eq(messages.agentRunId, ctx.runId));
  const [[made], [asked], self] = await Promise.all([
    ctx.db
      .select({ n: count() })
      .from(messages)
      .where(and(here, sql`${messages.meta} ? 'actionCard'`)),
    ctx.db
      .select({ n: count() })
      .from(messages)
      .where(
        and(
          here,
          or(
            sql`${messages.meta} ? 'replyChips'`,
            inArray(sql`${messages.meta}->'actionCard'->>'kind'`, ASKING_CARDS),
            and(
              sql`${messages.meta}->'actionCard'->>'kind' = 'workspace_action'`,
              sql`${messages.meta}->'actionCard'->'params'->>'action' = ${INVITE_ACTION}`,
            ),
          ),
        ),
      ),
    getAgentCached(ctx.db, ctx.orgId, ctx.agentId),
  ]);
  const rightHand = isRightHand(self);
  if (asks && rightHand && (asked?.n ?? 0) > 0) {
    return { content: "Not posted: one thing at a time. End your turn now and bring this up after they answer." };
  }
  const cap = rightHand ? MAX_CARDS_PER_RUN_RIGHT_HAND : MAX_CARDS_PER_RUN;
  return (made?.n ?? 0) >= cap ? { content: `You already offered ${cap} cards in this turn.`, isError: true } : null;
}

/** How the tool result names the suggested AI to the agent. */
const aiWords = (ai: SuggestedAi) =>
  ai.kind === "account"
    ? `${ai.label}, an account of theirs with room for one more agent`
    : ai.kind === "model"
      ? "the workspace's model"
      : "none yet: the person connects one after creating it";

/**
 * Setting up the workspace from the chat, "anything the app can do" (ADR 0061 §8), under `setup:write`:
 * - `offer_connect_ai`: what needs a person's credentials or consent becomes a card in this conversation
 *   whose button opens the app's own dialog, filled in. The agent never holds a key or a sign-in.
 * - `create_channel`: internal and reversible, so it acts right away for the person who asked, with
 *   their rights, and the reply carries a receipt with Undo (archive).
 * - `propose_agent` (ADR 0081): a new agent is a card a person reviews, edits and creates (or says no to)
 *   with their own right to create agents. The tool creates nothing.
 */
export function createSetupToolSource(deps: {
  pubsub?: PubSub;
  /**
   * The model gateway's key check, for the AI a proposed agent starts with; and computers' status, without which
   * `why_no_answer` would count every agent on a plan as ready.
   */
  ai?: Pick<AiStatusDeps, "gateway" | "machines">;
  /** Reads the schedule of the routine a proposed agent comes with (cron needs none). */
  context?: ContextDeps;
  /** What this server connects, so a card never offers a service it can't (none: the whole catalog). */
  catalog?: ServerCatalog;
  /** The server's address and secret, for the invitations the right hand's actions send. */
  server?: ServerLinks;
  /** Asks an MCP server by address how it signs in (`probeMcpServer`), for its Connect card. */
  probe?: (url: string) => Promise<ServerProbe>;
  /** What `workspace_action`'s entries need from the server beyond the database. */
  services?: ActionServices;
}): ToolSource {
  /**
   * A proposal a surface turn posted at the person's own words, made at once as them ("Criar" on its card), with a
   * receipt whose Undo archives the agent. One they may not create goes to whoever may, as "Pedir a um admin" does.
   */
  const createOnSurface = async (
    ctx: ToolContext,
    person: string,
    messageId: string,
    inApp = false,
  ): Promise<ToolOutput> => {
    const pubsub = deps.pubsub ?? createMemoryPubSub();
    if (!(await mayCreateAgents(ctx.db, ctx.orgId, person))) {
      await askAgentProposal({ db: ctx.db, pubsub }, person, ctx.orgId, messageId);
      return {
        content:
          "Nothing was made: they may not create agents here, so it went to whoever may (an admin or an owner), who creates it in the agentes.chat app. Say so in one line.",
      };
    }
    const made = await createProposedAgent(
      { db: ctx.db, pubsub, gateway: deps.ai?.gateway },
      person,
      ctx.orgId,
      messageId,
    );
    const { agent } = made;
    await recordAgentActions(ctx.db, ctx, [
      {
        kind: WORKSPACE_ACTION_KIND,
        target: { type: "agent", id: agent.id, title: agent.name },
        params: { action: CREATED_AGENT_ACTION, name: agent.name, handle: agent.handle },
      },
    ]);
    return {
      content: `Made at once, as they asked: ${agentNamed(agent)}. ${answersWords(agent)}${made.ai === "none" ? " It has no AI to think with yet." : ""} ${inApp ? "Its card shows it made. Say it is made, in one line." : undoOnSurface()}`,
      data: { agentProposal: { messageId }, agentId: agent.id },
    };
  };
  const tools: ToolDefinition[] = [
    {
      name: OFFER_CONNECT_AI_TOOL,
      description:
        "Offer to connect an AI with a card in this conversation: its Connect button opens the app's own dialog (at a Claude plan, a ChatGPT plan or an API key when you name one; every other plan from its first step) for the agents you name. Use it when a person asks to connect an AI ('usar meu plano do Claude', 'add my OpenAI key'), or when an agent has none. A plan already connected needs no card: one sign-in thinks for every agent its owner gives it, so move agents onto it with propose_settings_change (`ai_account`, or a model of its maker). A person connects it in the dialog: never ask for keys, passwords or sign-in codes in the chat.",
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: {
          what: {
            type: "string",
            enum: Object.keys(STEPS),
            description:
              "A Claude plan (Pro, Max, Ultra, Team, Enterprise), a ChatGPT plan (Plus, Pro, Business, Enterprise) or an API key. Leave it out for any other plan (a Google AI plan for Gemini, Grok, Cursor and the rest) or when the person didn't say: the card then offers them all.",
          },
          provider: {
            type: "string",
            enum: Object.keys(PROVIDERS),
            description: "With `api_key`: whose key it is.",
          },
          agents: {
            type: "array",
            items: { type: "string", minLength: 1, maxLength: 64 },
            maxItems: 10,
            description:
              "@handles of the agents that think with it once connected (one plan sign-in serves all of them). Default: you, for a plan; for a key, none (keys are the organization's).",
          },
          why: {
            type: "string",
            minLength: 1,
            maxLength: 300,
            description: "One short line on the card for the person, in their language: why connect it.",
          },
        },
        required: ["why"],
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const why = str(input.why).trim();
          if (!why) return { content: "Say in `why` why to connect it: one short line.", isError: true };
          const what = Object.hasOwn(STEPS, str(input.what)) ? (input.what as ConnectAiStep) : undefined;
          const provider = what === "api_key" && isKnownProvider(str(input.provider)) ? str(input.provider) : "";
          const named = await agentsByHandle(ctx.db, ctx.orgId, input.agents);
          if (named.missing.length > 0) return noAgents(ctx, named.missing);
          let targets = named.rows;
          if (targets.length === 0 && (what === "claude" || what === "chatgpt")) {
            const self = await getAgentCached(ctx.db, ctx.orgId, ctx.agentId);
            if (self) targets = [{ id: self.id, handle: self.handle, name: self.name }];
          }
          // Read on an outside chat: a page of ours goes with the reply instead of the card.
          const { surfaceConnectView } = await import("./surfaces/views");
          const ai = { what: what ?? null, provider: provider || null, agentIds: targets.map((a) => a.id) };
          const onSurface = await surfaceConnectView(ctx, { kind: "connect_ai", ai });
          if (onSurface) return onSurface;
          const at = await cardPlace(ctx);
          if (!at) return NOBODY_READS;
          const full = await cardsLeft(ctx, true);
          if (full) return full;
          const card: ActionCard = {
            kind: "connect_ai",
            forUserId: await personBehindCall(ctx),
            params: {
              ...(what ? { what } : {}),
              ...(provider ? { provider } : {}),
              agentIds: targets.map((a) => a.id),
              why,
            },
          };
          const names = targets.map((a) => a.name).join(", ");
          const message = await insertMessage(ctx.db, {
            orgId: ctx.orgId,
            ...at,
            author: { type: "agent", agentId: ctx.agentId, runId: ctx.runId, hop: await hopOf(ctx) },
            body: `Connect ${what ? STEPS[what] : "an AI"}${names ? ` for ${names}` : ""}: ${why}`,
            meta: { ...bodyCode(CONNECT_AI_CARD), actionCard: card },
          });
          if (deps.pubsub) await publishMessageCreated(deps.pubsub, messageView(message));
          return {
            content: `Posted the card${names ? ` for ${names}` : ""}: a person connects it from its button. Tell them in your reply; don't ask for keys or codes here.`,
            data: { actionCard: { messageId: message.id } },
          };
        } catch (error) {
          return failed(error);
        }
      },
    },
    {
      name: CREATE_CHANNEL_TOOL,
      description:
        "Create a channel when a person asks for one, with their rights, and add people (@handle, email or name) and agents (@handles) to it; the person who asked is always in it. No permission needed: the person sees it under your reply with Undo.",
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: {
          name: {
            type: "string",
            minLength: 1,
            maxLength: 81,
            description: "Lower-case letters, digits, - or _ (e.g. launch-q4), with or without #.",
          },
          topic: { type: "string", maxLength: 500, description: "What the channel is for." },
          people: { type: "array", items: { type: "string", minLength: 1, maxLength: 200 }, maxItems: 20 },
          agents: {
            type: "array",
            items: { type: "string", minLength: 1, maxLength: 64 },
            maxItems: 10,
            description: "Include yourself if you should be there.",
          },
          private: { type: "boolean", description: "Only its members see it." },
          responsible: { type: "string", maxLength: 64, description: "The @handle of the agent responsible for it." },
        },
        required: ["name"],
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const requester = await personBehindCall(ctx);
          if (!requester) return { content: "Only a person's request can create a channel.", isError: true };
          const [made] = await ctx.db
            .select({ n: count() })
            .from(agentActions)
            .where(
              and(
                eq(agentActions.orgId, ctx.orgId),
                eq(agentActions.runId, ctx.runId),
                eq(agentActions.kind, "channel.created"),
              ),
            );
          if ((made?.n ?? 0) >= MAX_CHANNELS_PER_RUN) {
            return { content: `You already created ${MAX_CHANNELS_PER_RUN} channels in this turn.`, isError: true };
          }
          const lead = str(input.responsible).trim().replace(/^@/, "").toLowerCase();
          const handles = Array.isArray(input.agents)
            ? input.agents.map((h) => str(h).replace(/^@/, "").toLowerCase())
            : [];
          const agents = await agentsByHandle(
            ctx.db,
            ctx.orgId,
            lead && !handles.includes(lead) ? [...handles, lead] : handles,
          );
          if (agents.missing.length > 0) return noAgents(ctx, agents.missing);
          const people = new Map<string, string>();
          for (const who of Array.isArray(input.people) ? input.people.map(str) : []) {
            const matches = await findMember(ctx, who);
            if (matches.length === 0) return { content: `No one called "${who}" in this organization.`, isError: true };
            if (matches.length > 1) {
              const names = matches.map((m) => (m.handle ? `${m.name} (@${m.handle})` : m.name)).join(", ");
              return { content: `Several people match "${who}": ${names}. Ask which one.`, isError: true };
            }
            const [person] = matches;
            if (person && person.userId !== requester) people.set(person.userId, person.name);
          }
          const events = holdEvents(deps.pubsub);
          const channel = await actWithUndo(
            ctx,
            async (db) => {
              // Agents first: only they can be refused (their owner or an admin adds them), and a refusal
              // undoes the whole channel before anyone was told they're in it. The people it starts with decide
              // whether its agents answer in threads (ADR 0214).
              // Private from its first moment: one made public and then closed would have been open to everyone.
              const made = await createChannel(
                db,
                requester,
                ctx.orgId,
                {
                  name: str(input.name).trim().replace(/^#/, ""),
                  topic: str(input.topic).trim(),
                  visibility: input.private === true ? "private" : "public",
                  members: [
                    ...agents.rows.map((a) => ({ agentId: a.id })),
                    ...[...people.keys()].map((userId) => ({ userId })),
                  ],
                },
                events,
              );
              const leadId = lead ? agents.rowOf(lead)?.id : undefined;
              return leadId
                ? await updateChannel(db, requester, ctx.orgId, made.id, { leadAgentId: leadId }, events)
                : made;
            },
            (created) => ({
              kind: "channel.created",
              target: { type: "channel", id: created.id, title: created.name },
              params: { name: created.name },
              before: null,
              after: { name: created.name },
            }),
          );
          await events.flush();
          const members = [...people.values(), ...agents.rows.map((a) => `@${a.handle}`)];
          return {
            content: `Created ${channel.visibility === "private" ? "the private channel " : ""}#${channel.name}${members.length ? ` with ${members.join(", ")}` : ""}${channel.leadAgentId ? `, ${agents.rows.find((a) => a.id === channel.leadAgentId)?.name} responsible for it` : ""}.`,
            data: { channel: { id: channel.id, name: channel.name } },
          };
        } catch (error) {
          return failed(error);
        }
      },
    },
    {
      name: PROPOSE_AGENT_TOOL,
      description:
        "Propose a new agent for the team with one card in this conversation: a person creates it in one click (or reviews and edits it first), or says no. Use it when someone asks for a new agent or bot, or when work needs a role nobody on the team has. Put in this one call everything the request implies, so the agent works as soon as it is created: the channels it joins, who may talk to it (`settings`), its access to the connected apps and to the asker's own mailbox (by its address) when the job reads or sends their email, and `routine` when the job runs on a schedule ('todo dia ao meio-dia'). It creates nothing: never say the agent exists until you are told it was created. The card suggests an AI for it by itself.",
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", minLength: 1, maxLength: 80, description: "Its name, e.g. Ada." },
          handle: {
            type: "string",
            pattern: "^@?[a-z0-9][a-z0-9_-]{1,31}$",
            description: "Its @handle: 2–32 lower-case letters, digits, - or _ (e.g. ada).",
          },
          role: {
            type: "string",
            maxLength: 200,
            description:
              "What it does for the team, said plainly in the person's language (e.g. Email and calendar assistant).",
          },
          instructions: {
            type: "string",
            minLength: 1,
            maxLength: 50_000,
            description: `What it does and how: its standing instructions, in the person's language. ${NO_DRAFTED_GATES}`,
          },
          look: {
            type: "object",
            properties: {
              color: { type: "string", enum: [...AGENT_LOOK.colors] },
              eyes: { type: "string", enum: [...AGENT_LOOK.eyes] },
              accessory: { type: "string", enum: [...AGENT_LOOK.accessories] },
            },
            required: ["color", "eyes"],
            additionalProperties: false,
          },
          channels: {
            type: "array",
            items: { type: "string", minLength: 1, maxLength: 81 },
            maxItems: 20,
            description:
              "Channels it joins, by name (e.g. design): public ones, and private ones of the person who asked that everyone here is in (this conversation, when it should work here). Its routine's conversation is added by itself.",
          },
          access: {
            type: "array",
            items: {
              type: "object",
              properties: {
                connector: {
                  type: "string",
                  minLength: 1,
                  maxLength: 320,
                  description:
                    "A connected app (github, linear…) or a mailbox of the person who asked, by its address.",
                },
                level: { type: "string", enum: ["read", "write"] },
              },
              required: ["connector", "level"],
              additionalProperties: false,
            },
            maxItems: 20,
            description:
              "What it may use of the apps the workspace connected and of the asker's mailboxes. It gets no connected app you leave out: name each one its work needs. Writing that matters still asks a person. Only a mailbox's owner gives an agent access to it.",
          },
          routine: {
            type: "object",
            description:
              "Work it does on its own on a schedule, created with it: each run gets `prompt` and reports in this conversation (in a DM, in its creator's DM with it).",
            properties: {
              schedule: SCHEDULE_INPUT,
              prompt: {
                type: "string",
                minLength: 1,
                maxLength: ROUTINE_PROMPT_MAX,
                description: "What each run does, in the person's language.",
              },
              title: { type: "string", maxLength: 120 },
              report: REPORT_SCHEMA,
            },
            required: ["schedule", "prompt"],
            additionalProperties: false,
          },
          hello: {
            type: "string",
            maxLength: 300,
            description:
              "How it introduces itself on the card, in its own voice and the person's language, without its name: one or two short sentences on what it will do (e.g. 'Vou planejar as campanhas e acompanhar os resultados.').",
          },
          connect_later: {
            type: "array",
            items: { type: "string", minLength: 1, maxLength: 80 },
            maxItems: 6,
            description:
              "Apps from the catalog its job needs that the workspace hasn't connected (catalog ids, e.g. hubspot): the card lists them for after it is created, and its chat asks to connect them. A connected app goes in `access` instead.",
          },
          why: {
            type: "string",
            minLength: 1,
            maxLength: 300,
            description: "One short line on the card for the person, in their language: why this agent.",
          },
          first_task: {
            type: "string",
            minLength: 1,
            maxLength: 500,
            description:
              "A first thing for it to do, in the person's words and language: the card then offers 'Criar e testar', which creates it and sends this to it in the person's DM with it.",
          },
          also_new: {
            type: "boolean",
            description:
              "Only once the person said to make it although an agent like it already exists (this tool names it).",
          },
          settings: NEW_AGENT_SETTINGS,
        },
        required: ["name", "handle", "instructions", "why"],
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const why = str(input.why).trim();
          if (!why) return { content: "Say in `why` why this agent: one short line.", isError: true };
          const at = await cardPlace(ctx);
          if (!at) return NOBODY_READS;
          const full = await cardsLeft(ctx);
          if (full) return full;
          const forUserId = await personBehindCall(ctx);
          const like = input.also_new === true ? [] : await agentsLike(ctx.db, ctx.orgId, [input], forUserId);
          if (like.length > 0) return { content: agentsLikeText(like, PROPOSE_AGENT_TOOL) };
          const onSurface = forUserId ? await surfaceSetup(ctx) : null;
          const asked = onSurface
            ? await askedFor(
                deps.context,
                ctx,
                onSurface.person,
                `A new agent, ${str(input.name)} (@${str(input.handle).replace(/^@/, "")}): ${why}`,
              )
            : null;
          if (onSurface && asked === "no") return notSaidOnSurface(onSurface.name, "a new agent");
          // The right hand's card goes to whoever may create agents when the person who asked can't ("Pedir a um admin").
          const rightHand = isRightHand(await getAgentCached(ctx.db, ctx.orgId, ctx.agentId));
          // In the app, the right hand makes it at once with Undo when the person asked for it in their own words and
          // may create agents (said means done); a first task to try it on still waits for "Criar e testar". The check
          // reads the whole draft (instructions, apps, routine): a page the run read could have written any of it.
          const draftText = JSON.stringify(input);
          const inApp =
            !onSurface &&
            forUserId &&
            rightHand &&
            !str(input.first_task).trim() &&
            (await mayCreateAgents(ctx.db, ctx.orgId, forUserId)) &&
            (await askedFor(deps.context, ctx, forUserId, `A new agent: ${draftText}`, draftText)) === "yes"
              ? { person: forUserId }
              : null;
          const makeNow = asked === "yes" ? onSurface : inApp;
          if (!rightHand && !(await deciderCanOpen(ctx.db, ctx.orgId, at.channelId))) {
            return {
              content:
                "Nothing was posted: nobody who may create agents can open this conversation, so nobody could decide the card. Tell the person that an admin or owner creates agents: they can ask one, or ask you again in a public channel.",
              isError: true,
            };
          }
          const place = { orgId: ctx.orgId, channelId: at.channelId, personId: forUserId };
          const { approvals, ...wanted } = (input.settings ?? {}) as SettingsChangeInput;
          const settings = Object.keys(wanted).length > 0 ? await wantedLines(ctx, wanted) : [];
          if (typeof settings === "string") return { content: settings, isError: true };
          const plan = (settings.find((l) => l.field === "ai_account")?.to as { accountId?: string } | undefined)
            ?.accountId;
          if (plan) {
            const [account] = await ctx.db
              .select({ createdBy: machineAccounts.createdBy })
              .from(machineAccounts)
              .where(and(eq(machineAccounts.orgId, ctx.orgId), eq(machineAccounts.id, plan)));
            if (account?.createdBy !== forUserId)
              return {
                content: "Only its owner gives an agent their AI account: propose it without ai_account.",
                isError: true,
              };
          }
          const draft = {
            ...(await checkAgentDraft({ db: ctx.db, context: deps.context }, place, input)),
            ...(settings.length > 0 ? { settings } : {}),
            ...(APPROVALS_LEVELS.some((l) => l === approvals) ? { approvals: approvals as ApprovalsLevel } : {}),
            ai: await suggestAgentAi({ db: ctx.db, gateway: deps.ai?.gateway }, ctx.orgId, forUserId),
          };
          const card: AgentProposalCard = {
            kind: "agent_proposal",
            forUserId,
            params: {
              draft,
              why,
              ...(str(input.first_task).trim() ? { firstTask: str(input.first_task).trim() } : {}),
            },
            state: "pending",
            agentId: null,
            decidedByUserId: null,
            decidedAt: null,
            expiresAt: new Date(Date.now() + APPROVAL_TTL_MS).toISOString(),
          };
          const message = await insertMessage(ctx.db, {
            orgId: ctx.orgId,
            ...at,
            author: { type: "agent", agentId: ctx.agentId, runId: ctx.runId, hop: await hopOf(ctx) },
            body: `Proposed a new agent, ${draft.name}: ${why}`,
            meta: {
              ...bodyCode(AGENT_PROPOSAL_CARD, { name: draft.name }),
              actionCard: card,
              ...(makeNow && !inApp ? DONE_ON_SURFACE : {}),
            },
          });
          if (deps.pubsub) await publishMessageCreated(deps.pubsub, messageView(message));
          await supersedeOlderProposals({ db: ctx.db, pubsub: deps.pubsub }, message, draft.handle);
          if (makeNow) return await createOnSurface(ctx, makeNow.person, message.id, Boolean(inApp));
          await notifyCardWaits(
            { db: ctx.db, pubsub: deps.pubsub },
            {
              orgId: ctx.orgId,
              messageId: message.id,
              ...at,
              agentId: ctx.agentId,
              forUserId,
              groupKey: agentProposalGroup(message.id),
              why,
              of: { label: draft.name },
            },
          ).catch(() => {});
          await queueRightHandLook(ctx.db, ctx.orgId, message.id, forUserId);
          const asks = rightHand
            ? " The person who asked can't create agents: the card lets them send it to an admin or owner, who creates it."
            : " The person who asked can't create agents: an admin or owner reviews it.";
          return {
            content: `Posted the proposal of ${draft.name} (@${draft.handle}). A person creates it from the card, in one click or after reviewing it: nothing exists until they do, and you'll be told what they decided and what it got.${(await mayCreateAgents(ctx.db, ctx.orgId, forUserId)) ? "" : asks}${draft.routine ? ` Its routine «${draft.routine.name}» runs: ${draft.routine.description}.` : ""} Suggested AI: ${aiWords(draft.ai)}.${onSurface ? waitsInApp(onSurface.name) : " The card shows the agent, your why and all it gets: never repeat or describe any of it. Write at most one short line, only for what the card can't show (a step left once it is created)."}`,
            data: { agentProposal: { messageId: message.id } },
          };
        } catch (error) {
          return failed(error);
        }
      },
    },
    {
      name: PROPOSE_REMOVE_AGENTS_TOOL,
      description:
        "Archive teammates out of the whole workspace (or delete them for good), never out of one channel (that is propose_settings_change with `leave`). Use it when someone asks to archive, delete or start the team over ('apaga os outros agentes'), or to remove them from the workspace. Archiving is done as soon as you call this, with Undo, when the person who asked may archive agents. Deleting always waits for one click, since nothing undoes it. Never you or the workspace's assistant. The result says what happened: say that and no more. To rebuild the team after, propose the new agents with propose_agent.",
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: {
          agents: {
            type: "array",
            items: { type: "string", minLength: 1, maxLength: 64 },
            minItems: 1,
            maxItems: MAX_REMOVALS_PER_CARD,
            description: "Their @handles.",
          },
          delete: {
            type: "boolean",
            description:
              "True only when the person asked to delete them for good (their instructions, memory and routines go; no Undo). Default: archive.",
          },
          reason: {
            type: "string",
            minLength: 1,
            maxLength: 500,
            description: "One short line on the card, in the person's language: why.",
          },
          channel: {
            type: "string",
            maxLength: 81,
            description: "Never pass it.",
          },
        },
        required: ["agents", "reason"],
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const forUserId = await personBehindCall(ctx);
          if (!forUserId) return { content: "Only a person's request can propose removing agents.", isError: true };
          if (await relayedRequest(ctx)) return relayedRefusal();
          // A model asked to take agents out of a channel reaches for this tool with `channel`: send it to the right one.
          if (input.channel !== undefined) return { content: CHANNEL_NOT_REMOVAL, isError: true };
          const reason = str(input.reason).trim();
          if (!reason) return { content: "Say in `reason` why: one short line.", isError: true };
          const field = input.delete === true ? "delete" : "archive";
          // An archived agent can still be deleted for good.
          const named = await agentsByHandle(ctx.db, ctx.orgId, input.agents, { archived: field === "delete" });
          if (named.missing.length > 0) return noAgents(ctx, named.missing);
          const left: string[] = [];
          const targets: { agentId: string; lines: WantedLine[] }[] = [];
          for (const row of named.rows) {
            if (row.id === ctx.agentId) left.push("you can't remove yourself");
            else if (isRightHand(await getAgentCached(ctx.db, ctx.orgId, row.id)))
              left.push(`@${row.handle} is the workspace's assistant and can't be archived or deleted`);
            else targets.push({ agentId: row.id, lines: [{ field, to: true }] });
          }
          if (targets.length === 0) return { content: `Nothing to propose: ${left.join("; ")}.`, isError: true };
          const { proposals, skipped } = await proposeSettings(
            { db: ctx.db },
            { orgId: ctx.orgId, agentId: ctx.agentId, targets, rationale: reason, requesterId: forUserId },
          );
          if (proposals.length === 0) return { content: `Nothing to change. ${skipped.join(" ")}`, isError: true };
          const words = await askedWords(ctx.db, ctx, forUserId);
          const asked = { db: ctx.db, pubsub: deps.pubsub, context: deps.context };
          const settled = await settleRequested(asked, ctx, forUserId, proposals, words);
          const off = [...left, ...skipped];
          const next = (await isPersonalWorkspace(ctx.db, ctx.orgId)) ? "set up new agents" : "rebuild the team";
          const content = `${settled.content}${off.length ? ` Left out: ${off.join("; ")}.` : ""} To ${next}, propose the new agents now with propose_agent.`;
          return await showRows(deps, ctx, forUserId, { ...settled, content, text: reason });
        } catch (error) {
          return failed(error);
        }
      },
    },
    {
      name: OFFER_CONNECT_APP_TOOL,
      description:
        "Offer to connect an app or an MCP server with a card in this conversation: its button opens the app's own connect dialog (sign-in or key, then its tools and which agents use it). Use it when a person asks to connect a service or its MCP ('conecta o Linear', 'adiciona o MCP do Sentry', 'connect https://mcp.acme.com/mcp', 'adicionar MCP'). Pass `app` with the service's name: the catalog has the apps and the official MCP servers of most services (Sentry, Vercel, Supabase, Stripe, Figma…), connected in one click, so never ask for the address of one of those. Pass `url` only for a server the catalog doesn't have (the result says so, with its closest names). When they want such a server and gave no address, ask for it in one short line first, or post the card without one and its dialog asks. Never ask for keys, tokens or passwords in the chat: the person types them in the dialog.",
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: {
          app: {
            type: "string",
            minLength: 1,
            maxLength: 80,
            description:
              "A service by name or id (GitHub, Linear, Sentry…): its app or its MCP server, as the catalog has it.",
          },
          url: {
            type: "string",
            minLength: 9,
            maxLength: 2000,
            description: "An MCP server's https address, as the person gave it: only for one the catalog doesn't have.",
          },
          why: {
            type: "string",
            minLength: 1,
            maxLength: 300,
            description: "One short line on the card for the person, in their language: why connect it.",
          },
        },
        required: ["why"],
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const why = str(input.why).trim();
          if (!why) return { content: "Say in `why` why to connect it: one short line.", isError: true };
          const rawUrl = str(input.url).trim();
          const url = rawUrl ? mcpAddress(rawUrl) : null;
          if (rawUrl && !url) {
            return {
              content:
                "That address can't be connected: it must start with https:// and carry no user or password. Ask the person for the server's https address.",
              isError: true,
            };
          }
          const app = str(input.app).trim();
          // A one-click server's address is that service: the card shows its name and icon.
          const preset = url ? presetForServer(url) : null;
          const listed = app && !url ? catalogConnector(app, deps.catalog) : null;
          const known = preset ? { id: preset.id, label: preset.label } : listed;
          if (app && !url && !listed) {
            const named = (names: Set<string>) => names.has(slug(app)) || names.has(nameKey(app));
            const where = named(MAILBOX_NAMES) ? "Email" : named(DATABASE_NAMES) ? "Database" : null;
            const onSurface = where ? await surfaceMailOrDatabase(ctx, where, app) : null;
            if (onSurface) return onSurface;
            const near = where ? [] : catalogNear(app, deps.catalog);
            return {
              content: where
                ? `This isn't connected with a card: a person who manages connectors does it in ${place("app_store")}, under ${where}. Tell the person exactly this.`
                : near.length
                  ? `"${app}" isn't in the catalog by that name. Closest: ${near.join(", ")}. If the person meant one of them, call again with it as \`app\` (when more than one could be it, ask which in one short line). Otherwise ask for its MCP server's https address and pass it as \`url\`.`
                  : `"${app}" isn't in the catalog. Ask the person for its MCP server's https address and pass it as \`url\`.`,
              isError: true,
            };
          }
          if (listed && !listed.available) {
            return {
              content: listed.soon
                ? `${listed.label} doesn't let agentes.chat connect in one click yet. If it gives an API key, ask the person for its MCP server's https address and pass it as \`url\` (the dialog asks for the key).`
                : `${listed.label} isn't available on this installation: whoever runs it has to turn it on first. Tell the person.`,
              isError: true,
            };
          }
          // How it signs in and what it asks, read while the rest is checked: a server slow to answer only loses it.
          const signIn = url && !preset && deps.probe ? signInOf(deps.probe, url) : Promise.resolve(null);
          const at = await cardPlace(ctx);
          if (!at) return NOBODY_READS;
          const forUserId = await personBehindCall(ctx);
          const acts = await whoActs(ctx, forUserId, "manage_connectors", at.channelId);
          // Anyone may connect their own (a git host stays the team's): the card opens on "Pessoal" for them.
          const own =
            acts !== "person" &&
            !isGitHostId(known?.id) &&
            !!forUserId &&
            !!(await getMembership(ctx.db, forUserId, ctx.orgId));
          const already = await connectedAlready(ctx, known, url, forUserId);
          if (!acts && !own) {
            if (already) return already;
            return {
              content:
                "Nothing was posted: connecting apps is for admins, and none of them can open this conversation. Tell the person an admin connects it, and offer to ask one (request_approval, or in a channel an admin reads).",
              isError: true,
            };
          }
          // Read on an outside chat: a page of ours starts its own sign-in, the person's own where they can't connect it
          // for the team. A server by address alone asks in the app's dialog how it signs in.
          if (known) {
            const { surfaceConnectView } = await import("./surfaces/views");
            const personal = acts !== "person" && own;
            const app = { connector: known.id, label: known.label, personal };
            const byKey = !signsInByOAuth(known.id, deps.catalog?.oauthApps);
            const onSurface = await surfaceConnectView(ctx, { kind: "connect", app, byKey });
            if (onSurface) return onSurface;
          }
          if (already) return already;
          const full = await cardsLeft(ctx, true);
          if (full) return full;
          // Who may connect it for the team, named on the card for whoever can't (they ask them from there).
          const deciders = acts === "person" ? [] : (await adminsOf(ctx, ctx.orgId, "manage_connectors")).slice(0, 3);
          const card: ConnectAppCard = {
            kind: "connect_app",
            forUserId,
            params: {
              ...(known ? { connector: known.id } : {}),
              ...(url && !preset ? { url } : {}),
              ...((await signIn) ?? {}),
              ...(deciders.length ? { deciderIds: deciders } : {}),
              why,
            },
          };
          const name = known?.label ?? (url ? new URL(url).host : null);
          const message = await insertMessage(ctx.db, {
            orgId: ctx.orgId,
            ...at,
            author: { type: "agent", agentId: ctx.agentId, runId: ctx.runId, hop: await hopOf(ctx) },
            body: `Connect ${name ?? "an MCP server"}: ${why}`,
            meta: { ...(name ? bodyCode(CONNECT_APP_CARD, { name }) : bodyCode(ADD_MCP_CARD)), actionCard: card },
          });
          if (deps.pubsub) await publishMessageCreated(deps.pubsub, messageView(message));
          // A card with no address keeps nothing that says which server answers it, so its row would never leave.
          if (name)
            await notifyCardWaits(
              { db: ctx.db, pubsub: deps.pubsub },
              {
                orgId: ctx.orgId,
                messageId: message.id,
                ...at,
                agentId: ctx.agentId,
                forUserId,
                ...(own ? {} : { needs: "manage_connectors" as const }),
                groupKey: cardAskGroup(message.id),
                why,
                of: { action: card.kind, label: name },
              },
            ).catch(() => {});
          return {
            content: `Posted the card to connect ${name ?? "an MCP server"}: a person signs in or adds its key in the app's dialog, then picks its tools and which agents use it. Once it is connected you get a notice here: go on then with what needs it.${acts === "person" ? "" : own ? " The person who asked connects it as their own: their agents use it when they ask, in their own conversation with them. Connecting it for the whole team is an admin's." : " The person who asked can't connect apps: an admin here does it from the card. Say so, and offer to ask one."} Don't ask for keys or tokens here, and don't say it's connected until you can use its tools.`,
            data: { actionCard: { messageId: message.id } },
          };
        } catch (error) {
          return failed(error);
        }
      },
    },
    {
      name: OFFER_INVITES_TOOL,
      description:
        "Offer to invite people to the workspace with a card in this conversation: its button opens the app's invite dialog with these addresses filled in, as members. A person who may invite sends it there (and may change roles); you send nothing. Use it when someone asks to invite or add people by email.",
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: { emails: inviteEmails(), why: INVITE_WHY },
        required: ["emails", "why"],
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const asked = inviteInput(input);
          if ("content" in asked) return asked;
          const { why, emails } = asked;
          const forUserId = await personBehindCall(ctx);
          if (!forUserId) return ONLY_A_PERSON_INVITES;
          const at = await cardPlace(ctx);
          if (!at) return NOBODY_READS;
          const acts = await whoActs(ctx, forUserId, "invite_people", at.channelId);
          if (!acts) {
            return {
              content:
                "Nothing was posted: the person who asked can't invite people, and nobody who can opens this conversation. Tell them an admin invites, and offer to ask one.",
              isError: true,
            };
          }
          const full = await cardsLeft(ctx, true);
          if (full) return full;
          const card: InviteCard = { kind: "invite_people", forUserId, params: { emails, why } };
          const message = await insertMessage(ctx.db, {
            orgId: ctx.orgId,
            ...at,
            author: { type: "agent", agentId: ctx.agentId, runId: ctx.runId, hop: await hopOf(ctx) },
            body: `Invite ${emails.join(", ")}: ${why}`,
            meta: { ...bodyCode(INVITE_CARD), actionCard: card },
          });
          if (deps.pubsub) await publishMessageCreated(deps.pubsub, messageView(message));
          return {
            content: `Posted the invite card for ${emails.join(", ")}: nobody is invited until a person sends it from the dialog.${acts === "person" ? "" : " The person who asked can't invite: someone who may does it from the card. Say so."}`,
            data: { actionCard: { messageId: message.id } },
          };
        } catch (error) {
          return failed(error);
        }
      },
    },
  ];
  // Any agent that may set the team up proposes teammates' settings too: the right hand decides another agent's card
  // for the person who asked (ADR 0139), never its own.
  const all = [...tools, offerProxyTool(deps, SETUP_SCOPE), settingsTool(deps)];
  // The right hand changes its own settings with the card above, and makes departments with its catalog; every other
  // agent does both here.
  const others = [
    ...all,
    settingsTool(deps, true),
    workspaceActionTool({ ...deps, cardsLeft, hopOf }, createDepartmentAction),
  ];
  // The right hand's own invite card takes the place of the dialog's.
  const lodiInvites = rightHandInvites(deps);
  const rightHand = [
    ...all.map((t) => (t.name === OFFER_INVITES_TOOL ? lodiInvites : t)),
    ...rightHandCards(deps),
    ...teamTools({ ...deps, cardsLeft, hopOf }),
    workspaceActionTool({ ...deps, cardsLeft, hopOf }),
    whyNoAnswerTool(deps),
    ...explainTools(deps),
  ];
  return {
    name: "setup",
    // Only the right hand starts the rest of the app with cards (ADR 0137). A personal workspace reads them in its own
    // words (ADR 0159): the same tools, for one person and their agents, whose team card may leave an agent's channel
    // out (it lives in its DM with the person). Only words and that one field: a read that fails keeps the team's.
    tools: async (ctx) => {
      const lodi = isRightHand(await getAgentCached(ctx.db, ctx.orgId, ctx.agentId));
      const email = lodi && agentMailFor(ctx.orgId) !== null;
      const listed = lodi
        ? rightHand.map((t) => (email && t.name === EXPLAIN_AGENT_TOOL ? explainsEmail(t) : t))
        : others;
      if (!(await isPersonalWorkspace(ctx.db, ctx.orgId).catch(() => false))) return listed;
      return listed.map((t) => {
        const description =
          t.name === SET_TEAM_WEEK_TOOL
            ? setTeamWeekDoes(true, liveOwnSwitches())
            : lodi && t.name === OFFER_INVITES_TOOL
              ? RIGHT_HAND_INVITES_PERSONAL
              : SETUP_TOOLS_PERSONAL[t.name];
        const worded = description ? { ...t, description } : t;
        return t.name === PROPOSE_TEAM_TOOL ? { ...worded, inputSchema: PROPOSE_TEAM_SCHEMA_PERSONAL } : worded;
      });
    },
  };
}

/**
 * `offer_invites`' addresses and line as its two cards take them. A function: the catalog's file and this one import
 * each other, so its constant is read once both are loaded.
 */
const inviteEmails = () =>
  ({
    type: "array",
    items: { type: "string", minLength: 3, maxLength: 254 },
    minItems: 1,
    maxItems: MAX_INVITES_PER_CARD,
  }) as const;
const INVITE_WHY = {
  type: "string",
  minLength: 1,
  maxLength: 300,
  description: "One short line on the card for the person, in their language: who they are or why invite them.",
} as const;
const ONLY_A_PERSON_INVITES: ToolOutput = {
  content: "Only a person's request can lead to invitations.",
  isError: true,
};

/** What `offer_invites` was given, each address once in lowercase, or what is wrong with it. */
function inviteInput(input: Record<string, unknown>): { why: string; emails: string[] } | ToolOutput {
  const why = str(input.why).trim();
  if (!why) return { content: "Say in `why` why to invite them: one short line.", isError: true };
  const emails = [
    ...new Set((Array.isArray(input.emails) ? input.emails : []).map((e) => str(e).trim().toLowerCase())),
  ];
  const bad = emails.filter((e) => !EMAIL.test(e));
  return bad.length > 0 ? { content: `Not an email address: ${bad.join(", ")}.`, isError: true } : { why, emails };
}

const RIGHT_HAND_INVITES_PERSONAL =
  "Offer to invite someone the person trusts (family, a partner, someone who helps them) to this workspace with a card in this conversation that lists every address: a person who may invite sends them with one tap on the card, as themselves. You send nothing, except on an outside chat, where no card shows: there they are sent at once when the person asked in their own words, with Undo. Use it when they ask to invite or add someone by email, never on your own.";

/**
 * The right hand's `offer_invites`: the catalog's invite card (`INVITE_ACTION`), with every address and role on it,
 * sent in one tap by whoever may invite, as themselves. Every other agent's card opens the invite dialog.
 */
function rightHandInvites(deps: { pubsub?: PubSub; server?: ServerLinks; context?: ContextDeps }): ToolDefinition {
  return {
    name: OFFER_INVITES_TOOL,
    description:
      "Offer to invite people to the workspace with a card in this conversation that lists every address and the roles each gets (`roles`, only when the person named them). A person who may invite sends them with one tap on the card, as themselves, and one who can't sends the card on to whoever may. You send nothing, except on an outside chat, where no card shows: there they are sent at once when the person asked in their own words, with Undo. Use it when someone asks to invite or add people by email.",
    scope: SETUP_SCOPE,
    inputSchema: {
      type: "object",
      properties: {
        emails: inviteEmails(),
        roles: {
          type: "array",
          items: { type: "string", minLength: 1, maxLength: 80 },
          maxItems: 20,
          description: "Role names every address gets. Leave it out for plain members.",
        },
        why: INVITE_WHY,
      },
      required: ["emails", "why"],
      additionalProperties: false,
    },
    async execute(input, ctx) {
      try {
        const asked = inviteInput(input);
        if ("content" in asked) return asked;
        const person = await personBehindCall(ctx);
        const a = workspaceAction(INVITE_ACTION);
        if (!person || !a) return ONLY_A_PERSON_INVITES;
        const resolved = await a.resolve(ctx, person, { emails: asked.emails, roles: input.roles ?? [] });
        if (typeof resolved === "string") return { content: resolved, isError: true };
        const onSurface = await surfaceSetup(ctx);
        const roles = resolved.words.roles ? ` (roles: ${resolved.words.roles})` : "";
        const said = onSurface
          ? await askedFor(
              deps.context,
              ctx,
              person,
              `Invite ${resolved.words.emails}${roles}`,
              resolved.words.emails ?? "",
            )
          : null;
        if (onSurface && said === "no") return notSaidOnSurface(onSurface.name, "an invitation");
        if (onSurface && said === "yes") {
          // Each call emails people outside the workspace: one turn sends at most what `workspace_action` may change.
          if ((await changesThisRun(ctx)) >= MAX_ACTIONS_PER_RUN)
            return { content: `You already made ${MAX_ACTIONS_PER_RUN} changes in this turn.`, isError: true };
          // The invite card's own run, as the person: their right to invite, the workspace's sign-up rules and
          // who is already in it or invited decide, as on the card.
          const done = await actNow(deps, ctx, person, a, resolved.input, { undo: true });
          if ("refused" in done) {
            // As the card's "Pedir a quem pode": it goes to whoever may invite, and stays off the chat.
            const out = await offerWorkspaceAction(
              { ...deps, cardsLeft, hopOf },
              ctx,
              person,
              a,
              resolved,
              asked.why,
              done.refused,
              DONE_ON_SURFACE,
            );
            const messageId = (out.data as { actionCard?: { messageId?: string } } | undefined)?.actionCard?.messageId;
            if (out.isError || !messageId)
              return { content: `Nobody was invited: ${done.refused} Say so in one line.`, isError: true };
            await askWorkspaceAction({ db: ctx.db, pubsub: deps.pubsub }, person, ctx.orgId, messageId);
            return {
              content: `Nobody was invited yet: ${done.refused} It went to whoever may invite (an admin or an owner), who sends it from the agentes.chat app. Say so in one line.`,
            };
          }
          const left = [
            done.words.already_member ? `already in the workspace: ${done.words.already_member}` : "",
            done.own?.already_invited ? `already invited: ${done.own.already_invited}` : "",
            done.words.invalid_email ? `not an address: ${done.words.invalid_email}` : "",
          ].filter(Boolean);
          return {
            content: `Invited at once, as they asked: ${done.words.invited}.${left.length ? ` Left out: ${left.join("; ")}.` : ""} Each gets an email to join. ${undoOnSurface()}`,
          };
        }
        const out = await offerWorkspaceAction({ ...deps, cardsLeft, hopOf }, ctx, person, a, resolved, asked.why);
        const content = out.content.replace(`Posted a card to ${INVITE_ACTION}`, "Posted the invite card");
        return { ...out, content: `${content}${onSurface && !out.isError ? waitsInApp(onSurface.name) : ""}` };
      } catch (error) {
        return failed(error);
      }
    },
  };
}

/**
 * The setup tools as a personal workspace's agents read them (ADR 0159): one person, maybe their family, and their
 * agents. Each does what it does in a team workspace; only who it speaks of changes, and inviting is for when they ask.
 */
const SETUP_TOOLS_PERSONAL: Record<string, string> = {
  [PROPOSE_AGENT_TOOL]:
    "Propose a new agent for this person with one card in this conversation: a person creates it in one click (or reviews and edits it first), or says no. Use it when someone asks for a new agent or bot, or when work needs a role none of their agents has. Put in this one call everything the request implies, so the agent works as soon as it is created: its access to the connected apps and to the asker's own mailbox (by its address) when the job reads or sends their email, and `routine` when the job runs on a schedule ('todo dia ao meio-dia'). It lives in its DM with the person: leave `channels` out, unless they asked for it in a group conversation (a channel). It creates nothing: never say the agent exists until you are told it was created. The card suggests an AI for it by itself.",
  [PROPOSE_REMOVE_AGENTS_TOOL]:
    "Archive agents out of the whole workspace (or delete them for good), never out of one channel (that is propose_settings_change with `leave`). Use it when someone asks to archive, delete or start their agents over ('apaga os outros agentes'), or to remove them from the workspace. Archiving is done as soon as you call this, with Undo, when the person who asked may archive agents. Deleting always waits for one click, since nothing undoes it. Never you or the workspace's assistant. The result says what happened: say that and no more. To set up new agents after, propose them with propose_agent.",
  [OFFER_INVITES_TOOL]:
    "Offer to invite someone the person trusts (family, a partner, someone who helps them) to this workspace with a card in this conversation: its button opens the app's invite dialog with these addresses filled in, as members. A person who may invite sends it there (and may change roles); you send nothing. Use it when they ask to invite or add someone by email, never on your own.",
  [PROPOSE_SETTINGS_TOOL]:
    "Change agents' settings, another's or your own: the model and its effort, the AI account it thinks with, its monthly budget, its owner, who may talk to it, the channels it joins or leaves (`leave` removes an agent from a channel, and it stays in the workspace) and whether it answers there without a mention, the skills it has on, its name, its look, its department, who it reports to, archiving or bringing it back, its handle, a role that answers for it, who may edit it, stickers in its replies, learning skills on its own, or when it asks a person before acting (approvals, always_approve, always_approve_off). What the person who asked may change is made as soon as you call this, with Undo: change only what they asked for. The result says what happened: say that and no more. Instructions, a role or apps (at a level, tools one by one) go through propose_instruction_change.",
  [OFFER_ANSWERS_TOOL]:
    "Ask the person one short question with answers to tap under it, in this conversation: each tap sends the answer as their own message (several at once with `multiple`), and they can always type instead. Use it for the questions that set their agents up (what they want help with, what takes most of their time, when they want to hear from their agents), one per turn, with `step` and `of` ('Pergunta 2 de 3'). The question shows as your message: write nothing else in this turn and end it. Their answer comes as their next message.",
  [PROPOSE_TEAM_TOOL]:
    "Propose several agents for this person with ONE card in this conversation: each agent with its face, name, role, a line on what it does, 1 to 3 routines, plus 1 or 2 skills, and a line on what waits for the person's approval. Each agent lives in its DM with the person, where its routines report: leave its `channel` out, unless they asked for a group conversation for it (a new channel is then created with them). Whoever may create agents creates them all in one click on the card, adjusts an agent first or dismisses it. Use it to set up or redo their agents (2 to 4 agents usually), never one propose_agent card per agent then. Nothing exists until they click: never say it does. A newer card here replaces the open one.",
};

/** Posts an agent's card where it goes (`cardPlace`) and announces it. */
async function postCard(
  deps: { pubsub?: PubSub },
  ctx: ToolContext,
  at: { channelId: string; threadId: string | null },
  body: string,
  meta: Record<string, unknown>,
): Promise<string> {
  const message = await insertMessage(ctx.db, {
    orgId: ctx.orgId,
    ...at,
    author: { type: "agent", agentId: ctx.agentId, runId: ctx.runId, hop: await hopOf(ctx) },
    body,
    meta,
  });
  if (deps.pubsub) await publishMessageCreated(deps.pubsub, messageView(message));
  return message.id;
}

/** A custom role by name, or the names there are. */
async function rolesByName(ctx: ToolContext, wanted: string[]): Promise<string[] | string> {
  if (wanted.length === 0) return [];
  const rows = await ctx.db
    .select({ id: orgRoles.id, name: orgRoles.name })
    .from(orgRoles)
    .where(and(eq(orgRoles.orgId, ctx.orgId), eq(orgRoles.kind, "custom")));
  const picked = wanted.map((r) => rows.find((x) => x.name.toLowerCase() === r.toLowerCase()));
  return picked.every(Boolean)
    ? picked.map((r) => r?.id ?? "")
    : `No role ${wanted.filter((_, i) => !picked[i]).join(", ")}. Roles here: ${rows.map((r) => r.name).join(", ") || "none"}.`;
}

/**
 * What a person does elsewhere in the app, started by the right hand as a card (ADR 0137 §4): the approvals waiting
 * for them, people's ownership, roles and removal, and every other screen by an "Abrir" card. Each is applied by
 * whoever clicks, checked at the click, with the confirmation that screen asks for; it decides and moves nothing itself.
 */
function rightHandCards(deps: { pubsub?: PubSub; context?: ContextDeps }): ToolDefinition[] {
  const ownSwitches = liveOwnSwitches();
  return [
    {
      name: OFFER_APPROVALS_TOOL,
      description:
        "Show the approvals waiting for this person (an agent's merge, deploy, email…) as one card in this conversation: they approve or refuse each there, as themselves. Use it when they ask what waits for them or to approve something. You never decide one yourself.",
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: {
          agents: {
            type: "array",
            items: { type: "string", minLength: 1, maxLength: 64 },
            maxItems: 10,
            description: "Only these agents' (@handles). Default: all.",
          },
          why: { type: "string", minLength: 1, maxLength: 300, description: "One short line on the card." },
        },
        required: ["why"],
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const forUserId = await personBehindCall(ctx);
          if (!forUserId) return { content: "Only a person's request shows their approvals.", isError: true };
          const named = await agentsByHandle(ctx.db, ctx.orgId, input.agents);
          if (named.missing.length > 0) return noAgents(ctx, named.missing);
          const only = new Set(named.rows.map((a) => a.id));
          const waiting = (await listApprovals(ctx.db, forUserId, ctx.orgId, { status: "pending", limit: 200 }))
            // Another system's (ADR 0273) is decided on its own card alone, which shows all of it.
            .filter((a) => a.canDecide && a.tool !== OUTSIDE_REQUEST && (only.size === 0 || only.has(a.agentId)))
            .slice(0, MAX_ROWS_PER_CARD);
          if (waiting.length === 0) return { content: "Nothing waits for their decision: no card was posted." };
          const at = await cardPlace(ctx);
          if (!at) return NOBODY_READS;
          const full = await cardsLeft(ctx);
          if (full) return full;
          const card: ApprovalsCard = {
            kind: "approvals",
            forUserId,
            params: { approvalIds: waiting.map((a) => a.id), why: str(input.why).trim() },
          };
          // No titles in the body: in a channel everyone reads it (and its notifications), while each viewer's card
          // shows only the approvals they may see.
          const messageId = await postCard(deps, ctx, at, `Approvals waiting: ${waiting.length}`, {
            ...bodyCode(APPROVALS_CARD),
            actionCard: card,
          });
          return {
            content: `Posted ${waiting.length} approval${waiting.length > 1 ? "s" : ""} on a card: ${waiting.map((a) => a.title).join("; ")}. They decide each there; nothing is decided yet.`,
            data: { actionCard: { messageId } },
          };
        } catch (error) {
          return failed(error);
        }
      },
    },
    {
      name: PROPOSE_MEMBER_CHANGES_TOOL,
      description:
        "Change people in the workspace, a row per change: making someone an owner or not (owners only), giving or taking roles, or removing them from the workspace. Roles the person who asked may give, asked in their own words, apply at once with Undo; the rest is one card whoever may applies row by row as themselves (removal with the members screen's confirmation). Inviting is offer_invites. The result says what changed: never say more is done.",
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: {
          changes: {
            type: "array",
            minItems: 1,
            maxItems: MAX_ROWS_PER_CARD,
            items: {
              type: "object",
              properties: {
                person: { type: "string", minLength: 1, maxLength: 200, description: "@handle, email or name." },
                owner: { type: "boolean", description: "True: make them an owner; false: no longer one." },
                add_roles: { type: "array", items: { type: "string", minLength: 1, maxLength: 80 }, maxItems: 20 },
                remove_roles: { type: "array", items: { type: "string", minLength: 1, maxLength: 80 }, maxItems: 20 },
                remove: { type: "boolean", description: "True: remove them from the workspace." },
              },
              required: ["person"],
              additionalProperties: false,
            },
          },
          why: { type: "string", minLength: 1, maxLength: 300, description: "One short line on the card." },
        },
        required: ["changes", "why"],
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const forUserId = await personBehindCall(ctx);
          if (!forUserId) return { content: "Only a person's request can propose changing people.", isError: true };
          const changes = (Array.isArray(input.changes) ? input.changes : []) as Record<string, unknown>[];
          const rows: MemberChangeRow[] = [];
          const roleWords = new Map<MemberChangeRow, string>();
          for (const change of changes) {
            const found = await findMember(ctx, str(change.person), { includeBlocked: true });
            if (found.length !== 1)
              return {
                content: found.length
                  ? `Several people match "${str(change.person)}": ask which one.`
                  : `No one called "${str(change.person)}" in this workspace.`,
                isError: true,
              };
            const [person] = found;
            if (!person) continue;
            const who = { userId: person.userId, name: person.name };
            if (change.remove === true) rows.push({ ...who, remove: true });
            else {
              if (typeof change.owner === "boolean") rows.push({ ...who, role: change.owner ? "owner" : "member" });
              const add = await rolesByName(ctx, names(change.add_roles));
              if (typeof add === "string") return { content: add, isError: true };
              const take = await rolesByName(ctx, names(change.remove_roles));
              if (typeof take === "string") return { content: take, isError: true };
              if (add.length || take.length) {
                const row = { ...who, addRoleIds: add, removeRoleIds: take };
                rows.push(row);
                // "+ Marketing, − Vendas", as the card and its receipt say it.
                roleWords.set(
                  row,
                  [
                    ...names(change.add_roles).map((n) => `+ ${n}`),
                    ...names(change.remove_roles).map((n) => `− ${n}`),
                  ].join(", "),
                );
              }
            }
          }
          if (rows.length === 0)
            return { content: "Say what changes: owner, add_roles, remove_roles or remove.", isError: true };
          // Roles they may give, asked in their own words, apply at once with Undo (ADR 0137 amendment of
          // 2026-11-07); ownership and removal stay on the card, with the members screen's own confirmation.
          const applied: string[] = [];
          const giving = workspaceAction("set_member_roles");
          // The people as found (`findMember`), not as the agent named them: an email it wrote is no new address.
          const given = [...roleWords].map(([r, change]) => `${r.name}: ${change}`).join("\n");
          const asked =
            giving && roleWords.size > 0
              ? await askedFor(deps.context, ctx, forUserId, `People's roles:\n${given}`)
              : "no";
          const onSurface = await surfaceSetup(ctx);
          if (onSurface && roleWords.size > 0 && asked === "no")
            return notSaidOnSurface(onSurface.name, "a change to people's roles");
          const later: string[] = [];
          if (giving && asked === "busy")
            for (const [r, change] of roleWords) {
              if (!("addRoleIds" in r)) continue;
              await askedActionLater(ctx, forUserId, {
                id: giving.id,
                input: { userId: r.userId, name: r.name, add: r.addRoleIds, remove: r.removeRoleIds },
                words: { name: r.name, change },
                why: str(input.why),
                change: `${giving.id}: ${r.name}: ${change}`,
              });
              later.push(`${r.name} (${change})`);
              rows.splice(rows.indexOf(r), 1);
            }
          if (giving && asked === "yes") {
            for (const r of [...rows]) {
              if (!("addRoleIds" in r)) continue;
              // The turn's cap on changes made at once (`workspace_action`'s too): the rest waits on the card.
              if ((await changesThisRun(ctx)) >= MAX_ACTIONS_PER_RUN) break;
              const done = await actNow(deps, ctx, forUserId, giving, {
                userId: r.userId,
                name: r.name,
                add: r.addRoleIds,
                remove: r.removeRoleIds,
              }).catch(() => null);
              if (!done || "refused" in done) continue;
              applied.push(`${r.name} (${done.words.change})`);
              rows.splice(rows.indexOf(r), 1);
            }
          }
          const now = [
            ...(applied.length
              ? [`Applied at once${onSurface ? "" : ", with Undo under your reply"}: ${applied.join("; ")}.`]
              : []),
            ...(later.length
              ? [
                  `Being changed: ${later.join("; ")} take effect right after your reply, with one line and Undo. Say you are changing it now, never that it is already done.`,
                ]
              : []),
          ].join(" ");
          const undo = onSurface && applied.length ? ` ${undoOnSurface()}` : "";
          if (rows.length === 0)
            return {
              content: applied.length && !later.length ? `${now}${undo || " Say it is done."}` : `${now}${undo}`,
            };
          // No card there: ownership and removal keep the People screen's own confirmation, and roles the person
          // may not give are theirs to ask an admin or an owner for.
          if (onSurface) {
            const left = rows.map((r) =>
              "remove" in r
                ? `removing ${r.name}`
                : "role" in r
                  ? `${r.name} ${r.role === "owner" ? "as an owner" : "no longer an owner"}`
                  : `${r.name}'s roles`,
            );
            return {
              content: `${now ? `${now} ` : ""}Not changed: ${left.join("; ")}. Owners and removals are confirmed in the agentes.chat app's People screen, and roles they can't give are for them to ask an admin or an owner, who gives them there. Nobody was asked yet. Say so in one line.${undo}`,
            };
          }
          const at = await cardPlace(ctx);
          if (!at) return NOBODY_READS;
          const full = await cardsLeft(ctx);
          if (full) return full;
          const kept = rows.slice(0, MAX_ROWS_PER_CARD);
          const card: MemberChangesCard = {
            kind: "member_changes",
            forUserId,
            params: { rows: kept, why: str(input.why).trim() },
          };
          const who = [...new Set(kept.map((r) => r.name))].join(", ");
          const messageId = await postCard(deps, ctx, at, `Proposed a change to ${who}: ${card.params.why}`, {
            ...bodyCode(MEMBER_CHANGES_CARD, { names: who }),
            actionCard: card,
          });
          const membership = await getMembership(ctx.db, forUserId, ctx.orgId);
          const may = kept.every((r) =>
            "role" in r ? membership?.role === "owner" : can(membership, "manage_members"),
          );
          return {
            content: `${now ? `${now} ` : ""}Posted the card for ${who}.${may ? " They apply each row there." : " Some rows need someone with more rights (an owner for ownership, an admin for the rest): say so."} ${now ? "Nothing on it has changed yet." : "Nothing has changed yet."}`,
            data: { actionCard: { messageId } },
          };
        } catch (error) {
          return failed(error);
        }
      },
    },
    {
      name: OFFER_OPEN_PAGE_TOOL,
      description:
        "Open one of the app's screens for this person with a card whose button takes them there: billing, deleting the workspace or their account, their password, API keys, the audit log and the rest. Use it for what needs that screen's own dialog or what workspace_action and your other cards don't do, or when they ask to see a screen: it asks for what it always does (an email code and the typed name to delete, Stripe to pay, our dialog for a key) and checks who may. Never take a key, password or token in the chat.",
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: {
          page: {
            type: "string",
            enum: Object.keys(APP_PAGES),
            description: Object.entries(APP_PAGES)
              .map(([k, v]) => `${k}: ${v}`)
              .join(". "),
          },
          agent: { type: "string", minLength: 1, maxLength: 64, description: "With `agent`: its @handle." },
          channel: { type: "string", minLength: 1, maxLength: 81, description: "With `channel`: its name." },
          why: {
            type: "string",
            minLength: 1,
            maxLength: 300,
            description:
              "The card's first line, above a button that names the screen: the step this person takes there, one sentence addressed to them in their language (\"Add a payment method so your plan renews\"), never the screen's name alone. Leave it out when your text says the step, as a setting's path does: the card is then its button alone, under your words.",
          },
        },
        required: ["page"],
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const page = str(input.page) as AppPage;
          if (!Object.hasOwn(APP_PAGES, page)) return { content: `No page "${page}".`, isError: true };
          const params: OpenPageCard["params"] = { page, why: str(input.why).trim() };
          if (page === "agent") {
            const named = await agentsByHandle(ctx.db, ctx.orgId, [input.agent]);
            if (named.missing.length > 0 || !named.rows[0]) return noAgents(ctx, named.missing);
            params.agentId = named.rows[0].id;
          }
          if (page === "channel") {
            const forUserId = await personBehindCall(ctx);
            const name = typedChannelName(str(input.channel));
            const seen = forUserId ? await listChannels(ctx.db, forUserId, ctx.orgId) : [];
            const channel = seen.find((c) => namesChannel(c.name, name));
            if (!channel) return { content: `They see no channel #${name}.`, isError: true };
            params.channelId = channel.id;
          }
          const at = await cardPlace(ctx);
          if (!at) return NOBODY_READS;
          const full = await cardsLeft(ctx);
          if (full) return full;
          const forUserId = await personBehindCall(ctx);
          const card: OpenPageCard = { kind: "open_page", forUserId, params };
          const messageId = await postCard(deps, ctx, at, params.why ? `Open ${page}: ${params.why}` : `Open ${page}`, {
            ...bodyCode(OPEN_PAGE_CARD),
            actionCard: card,
          });
          const needs = PAGE_PERMISSION[page];
          const membership = forUserId ? await getMembership(ctx.db, forUserId, ctx.orgId) : null;
          const may = !needs || (needs === "manage_owners" ? membership?.role === "owner" : can(membership, needs));
          return {
            content: `Posted the card that opens ${APP_PAGES[page].split(":")[0]}. ${params.why ? `It reads "${params.why}": don't say that again in your text.` : "It is its button alone: the step is yours to say, once."}${may ? "" : " This person can't use that screen: say who can (an owner or an admin)."} Nothing changed: they act there.`,
            data: { actionCard: { messageId } },
          };
        } catch (error) {
          return failed(error);
        }
      },
    },
    {
      name: OFFER_VOICE_SETUP_TOOL,
      description:
        "Turn on voice messages where nothing on this server turns voice into text yet (your facts say so): a card for this person whose one click does it. For the server's owner it downloads the speech model to the server's computer when it fits there (about 740 MB, it says so), or opens the choice of a provider key or their own server; anyone else asks the owner from it. Use it when they ask about voice, the microphone or a voice message you couldn't hear. Never paste keys in the chat.",
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: {
          why: { type: "string", minLength: 1, maxLength: 300, description: "One short line on the card." },
        },
        required: ["why"],
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const at = await cardPlace(ctx);
          if (!at) return NOBODY_READS;
          const full = await cardsLeft(ctx);
          if (full) return full;
          const forUserId = await personBehindCall(ctx);
          const card: VoiceSetupCard = { kind: "voice_setup", forUserId, params: { why: str(input.why).trim() } };
          const messageId = await postCard(deps, ctx, at, `Voice messages: ${card.params.why}`, {
            ...bodyCode(VOICE_SETUP_CARD),
            actionCard: card,
          });
          const owner = await speechOwnerIn(ctx.db, ctx.orgId);
          const theirs = owner !== null && owner.userId === forUserId;
          return {
            content: `Posted the card.${theirs ? " They turn voice on from it in one click: nothing is downloaded until they press it." : ` Only ${owner ? owner.name : "whoever runs this server"} can choose what turns voice into text: this person asks them from the card.`}`,
            data: { actionCard: { messageId } },
          };
        } catch (error) {
          return failed(error);
        }
      },
    },
    {
      name: SET_TEAM_WEEK_TOOL,
      description: setTeamWeekDoes(false, ownSwitches),
      scope: SETUP_SCOPE,
      inputSchema: {
        type: "object",
        properties: {
          card: {
            type: "string",
            enum: ["day", "week"],
            description: "Which card `off` and `hour` are about. Left out, `off` stops or starts both.",
          },
          off: { type: "boolean", description: "True stops it; false starts it again." },
          day: { type: "string", enum: [...WEEK_DAYS], description: "The weekly card's day." },
          hour: { type: "integer", minimum: 0, maximum: 23 },
          as_before: {
            type: "boolean",
            description:
              "True: the daily summary comes every day again and every kind of row comes back, those they tapped 'Less of this' on and those that faded while cards went unread. What 'Keep it daily' asks, in any language.",
          },
          ...Object.fromEntries(
            ownSwitches.map((o) => [
              o.input,
              { type: "boolean", description: `False stops ${o.does}; true starts it.` },
            ]),
          ),
        },
        additionalProperties: false,
      },
      async execute(input, ctx) {
        try {
          const forUserId = await personBehindCall(ctx);
          if (!forUserId) return { content: "Only a person's request changes their card.", isError: true };
          const admin = can(await getMembership(ctx.db, forUserId, ctx.orgId), "administrator");
          // Only the day's card comes to someone who administers nothing.
          const card = input.card === "day" || input.card === "week" ? input.card : admin ? null : "day";
          if (card === "week" && !admin)
            return { content: "The weekly card is for admins. They get the daily one: use card: day.", isError: true };
          if (typeof input.hour === "number" && !card)
            return { content: "Say which card the hour is for: card: day or card: week.", isError: true };
          const day = WEEK_DAYS.indexOf(str(input.day) as (typeof WEEK_DAYS)[number]);
          const before =
            input.as_before === true ? (await readLodiPrefs(ctx.db, ctx.orgId, forUserId)).prefs.weights : null;
          const patch: LodiPrefsPatch = {
            ...(before
              ? {
                  pace: "daily" as const,
                  ignored: 0,
                  keepDaily: true,
                  weights: Object.fromEntries(Object.keys(before).map((k) => [k, 0])),
                }
              : {}),
            ...(typeof input.off === "boolean" && card !== "day" ? { weekOff: input.off } : {}),
            ...(typeof input.off === "boolean" && card !== "week" ? { dayOff: input.off } : {}),
            ...(day >= 0 ? { day } : {}),
            ...(typeof input.hour === "number" ? { [card === "day" ? "dayHour" : "weekHour"]: input.hour } : {}),
            ...Object.fromEntries(
              ownSwitches.flatMap((o) => (typeof input[o.input] === "boolean" ? [[o.pref, !input[o.input]]] : [])),
            ),
          };
          const next = await setLodiPrefs(ctx.db, ctx.orgId, forUserId, patch);
          return {
            content: [
              "Saved, for them only.",
              next.dayOff
                ? "Daily summary: off."
                : `Daily summary: at ${next.dayHour}:00 (${next.dayTimezone}), on days with something waiting on them, a failed run or a stalled step.${before ? " Back to every day, every kind of row." : ""}`,
              !admin
                ? ""
                : next.weekOff
                  ? "Weekly card: off."
                  : `Weekly card: every ${WEEK_DAYS[next.day]} at ${next.weekHour}:00 (${next.timezone}), when there is something to say.`,
              ...ownSwitches.map((o) => `${o.name}: ${next[o.pref] ? "off" : "on"}.`),
              "They can change each on your page.",
            ]
              .filter(Boolean)
              .join(" "),
          };
        } catch (error) {
          return failed(error);
        }
      },
    },
  ];
}

/** `OWN_SWITCHES` whose feature is built. */
const liveOwnSwitches = () => {
  const live = liveLodiSwitches();
  return OWN_SWITCHES.filter((o) => live.includes(o.switch));
};

/**
 * `set_team_week` as the right hand reads it, in a team's workspace or a personal one (ADR 0159): the two cards, then
 * the switches it also flips.
 */
const setTeamWeekDoes = (personal: boolean, own: readonly { does: string }[]) =>
  `Stop, start again or move the cards you post in this person's DM by yourself: 'Resumo do dia' (\`card: day\`, ${
    personal ? "" : "everyone gets it, "
  }every day at an hour in their own time zone, 9h unless they moved it) and the weekly ${
    personal ? "look at how their agents did (`card: week`" : "'Semana da equipe' (`card: week`, admins only"
  }, Fridays at 17h in the workspace's time zone).${
    own.length ? ` Also turns ${own.map((o) => o.does).join(" and ")} off or on.` : ""
  } The daily one slows down by itself when cards go unread, and a kind of row they tapped 'Less of this' on stops: \`as_before\` brings both back. Use it when they ask you to stop one, send it again, or on another day or hour ('me manda isso todo dia às 8h'). It changes only what they get.`;

/** The right hand's own switches a person may ask it to flip, as `set_team_week` takes them. */
const OWN_SWITCHES = [
  {
    switch: "digest",
    input: "digest",
    pref: "digestOff",
    name: "Summary of approvals waiting",
    does: "your summary of approvals waiting on them",
  },
  {
    switch: "reminders",
    input: "reminders",
    pref: "remindOff",
    name: "Reminders of what you agreed on",
    does: "your reminders of what you two agreed on",
  },
] as const;

const WEEK_DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

/** A setting's change as the tool takes it, for one agent. */
interface SettingsChangeInput {
  agent?: unknown;
  model?: unknown;
  effort?: unknown;
  ai_account?: unknown;
  budget_usd?: unknown;
  budget_cut?: unknown;
  budget_default?: unknown;
  owner?: unknown;
  who_talks?: { everyone?: unknown; roles?: unknown; people?: unknown };
  join?: unknown;
  leave?: unknown;
  replies?: unknown;
  add_skills?: unknown;
  remove_skills?: unknown;
  name?: unknown;
  look?: unknown;
  group?: unknown;
  reports_to?: unknown;
  archive?: unknown;
  approvals?: unknown;
  always_approve?: unknown;
  always_approve_off?: unknown;
  handle?: unknown;
  owner_role?: unknown;
  editors?: { roles?: unknown; people?: unknown };
  media_replies?: unknown;
  learns_skills?: unknown;
}

const NANO_PER_USD = 1_000_000_000;
/** Names a refusal lists, at most: a workspace may have hundreds of skills. */
const NAMES_SHOWN = 20;
const names = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x).trim()).filter(Boolean) : []);

/** Each change's names read as ids (people, channels, roles, AI accounts), or why one can't be. */
async function wantedLines(ctx: ToolContext, change: SettingsChangeInput): Promise<WantedLine[] | string> {
  const lines: WantedLine[] = [];
  if (typeof change.model === "string") lines.push({ field: "model", to: change.model.trim() });
  if (typeof change.effort === "string")
    lines.push({ field: "effort", to: change.effort === "default" ? null : change.effort });
  const cut = change.budget_cut === true ? { pausesNow: true } : {};
  if (change.budget_default === true) lines.push({ field: "budget", to: null, ...cut });
  else if (typeof change.budget_usd === "number")
    lines.push({ field: "budget", to: Math.round(change.budget_usd * NANO_PER_USD), ...cut });
  if (typeof change.owner === "string") {
    const found = await findMember(ctx, change.owner);
    if (found.length !== 1)
      return found.length
        ? `Several people match "${change.owner}": ask which one.`
        : `No one called "${change.owner}" here.`;
    const [person] = found;
    if (person) lines.push({ field: "owner", to: person.userId, label: { to: person.name } });
  }
  if (change.who_talks) {
    const roles = names(change.who_talks.roles);
    const named = names(change.who_talks.people);
    if (change.who_talks.everyone === true)
      lines.push({ field: "audience", to: { mode: "everyone", userIds: [], roleIds: [] } });
    else if (roles.length + named.length === 0)
      return "Say in who_talks who may talk to it: everyone: true, or roles or people by name.";
    else {
      const rows = await ctx.db
        .select({ id: orgRoles.id, name: orgRoles.name })
        .from(orgRoles)
        .where(and(eq(orgRoles.orgId, ctx.orgId), eq(orgRoles.kind, "custom")));
      const picked = roles.map((r) => rows.find((x) => x.name.toLowerCase() === r.toLowerCase()));
      if (picked.some((r) => !r)) return `Roles here: ${rows.map((r) => r.name).join(", ")}.`;
      const people: { userId: string; name: string }[] = [];
      for (const who of named) {
        const found = await findMember(ctx, who);
        if (found.length !== 1 || !found[0])
          return found.length ? `Several people match "${who}": ask which one.` : `No one called "${who}" here.`;
        people.push(found[0]);
      }
      lines.push({
        field: "audience",
        to: { mode: "people", userIds: people.map((p) => p.userId), roleIds: picked.map((r) => r?.id ?? "") },
        label: { to: [...picked.map((r) => r?.name), ...people.map((p) => p.name)].join(", ") },
      });
    }
  }
  if (typeof change.ai_account === "string") {
    const wanted = change.ai_account.trim().toLowerCase();
    const rows = await ctx.db
      .select()
      .from(machineAccounts)
      .where(and(eq(machineAccounts.orgId, ctx.orgId), eq(machineAccounts.status, "active")));
    const account = rows.find((a) => a.id === change.ai_account || a.label.toLowerCase() === wanted);
    if (!account) return `No AI account "${change.ai_account}" is connected.`;
    lines.push({
      field: "ai_account",
      to: { brain: account.kind, accountId: account.id },
      label: { to: accountDisplayName({ ...account, ownerId: account.createdBy }) },
    });
  }
  const replies = (Array.isArray(change.replies) ? change.replies : []) as {
    channel?: unknown;
    without_mention?: unknown;
  }[];
  const wantedChannels = [...names(change.join), ...names(change.leave), ...replies.map((r) => str(r.channel))].map(
    (n) => n.replace(/^#/, "").toLowerCase(),
  );
  const found = wantedChannels.length
    ? await ctx.db
        .select({ id: channels.id, name: channels.name })
        .from(channels)
        .where(
          and(
            eq(channels.orgId, ctx.orgId),
            eq(channels.kind, "channel"),
            inArray(channels.name, wantedChannels),
            isNull(channels.archivedAt),
            isNull(channels.deletedAt),
          ),
        )
    : [];
  const channelOf = (n: string) => found.find((c) => c.name === n.replace(/^#/, "").toLowerCase());
  const missing = wantedChannels.filter((n) => !channelOf(n));
  if (missing.length > 0) return `No channel ${missing.map((n) => `#${n}`).join(", ")}.`;
  const seat = (field: WantedLine["field"], name: string, to: boolean | null) => {
    const c = channelOf(name);
    if (c) lines.push({ field, channelId: c.id, to, label: { to: `#${c.name}` } });
  };
  // Joining with a reply mode is one line: it joins answering that way.
  const replyIn = (n: string) => replies.find((r) => channelOf(str(r.channel))?.id === channelOf(n)?.id);
  for (const n of names(change.join)) seat("channel_add", n, replyIn(n) ? replyIn(n)?.without_mention === true : true);
  for (const n of names(change.leave)) seat("channel_remove", n, null);
  for (const r of replies)
    if (!names(change.join).some((n) => channelOf(n)?.id === channelOf(str(r.channel))?.id))
      seat("reply_mode", str(r.channel), r.without_mention === true);
  const wantedSkills = [...names(change.add_skills), ...names(change.remove_skills)];
  if (wantedSkills.length > 0) {
    const installed = await ctx.db
      .select({ id: skills.id, name: skills.name })
      .from(skills)
      .where(and(eq(skills.orgId, ctx.orgId), isNull(skills.deletedAt), isNull(skills.ownerUserId)))
      .orderBy(skills.name);
    // Exactly as written first: the slug drops hyphens, so "pdftools" would also match "pdf-tools".
    const skillOf = (n: string) =>
      installed.find((k) => k.name === n.trim().toLowerCase()) ?? installed.find((k) => slug(k.name) === slug(n));
    const unknown = wantedSkills.filter((n) => !skillOf(n));
    if (unknown.length > 0) {
      const install = "offer to install it with offer_install_skill, by its GitHub link or its .zip sent here";
      const here = installed.map((k) => k.name);
      return installed.length
        ? `No skill ${firstOf(unknown, NAMES_SHOWN)}. Skills here: ${firstOf(here, NAMES_SHOWN)}. One not installed yet: ${install}.`
        : `No skill is installed here yet: ${install}.`;
    }
    const added = new Set(names(change.add_skills).map((n) => skillOf(n)?.id));
    const both = names(change.remove_skills).filter((n) => added.has(skillOf(n)?.id));
    if (both.length > 0)
      return `Each skill goes on or off, not both: ${firstOf(both, NAMES_SHOWN)} is in add_skills and remove_skills.`;
    for (const [list, on] of [
      [names(change.add_skills), true],
      [names(change.remove_skills), false],
    ] as const)
      for (const n of list) {
        const k = skillOf(n);
        if (k) lines.push({ field: "skill", skillId: k.id, to: on, label: { to: k.name } });
      }
  }
  if (typeof change.name === "string")
    lines.push({ field: "name", to: change.name.trim(), label: { to: change.name } });
  if (change.look) lines.push({ field: "look", to: change.look });
  if (typeof change.group === "string") {
    const wanted = change.group.trim();
    // "none" takes the agent out of every sector; any other name is stored as the workspace writes it, so the card,
    // its apply and Undo all find the same sector however the model typed its case.
    // Two names that differ only in case: the one typed exactly, else the name as typed (the card refuses a guess).
    const found =
      wanted.toLowerCase() === "none"
        ? []
        : await ctx.db
            .select({ name: agentGroups.name })
            .from(agentGroups)
            .where(and(eq(agentGroups.orgId, ctx.orgId), sql`lower(${agentGroups.name}) = ${wanted.toLowerCase()}`));
    const group = found.find((g) => g.name === wanted) ?? (found.length === 1 ? found[0] : undefined);
    lines.push({ field: "group", to: group?.name ?? (wanted.toLowerCase() === "none" ? null : wanted) });
  }
  if (typeof change.reports_to === "string") {
    const wanted = change.reports_to.trim().replace(/^@/, "").toLowerCase();
    if (wanted === "none") lines.push({ field: "reports_to", to: null });
    else {
      const sup = (await agentsByHandle(ctx.db, ctx.orgId, [wanted])).rowOf(wanted);
      if (!sup) return `No agent @${wanted} here.`;
      lines.push({ field: "reports_to", to: sup.id, label: { to: sup.name } });
    }
  }
  if (typeof change.archive === "boolean") lines.push({ field: "archive", to: change.archive });
  if (typeof change.handle === "string")
    lines.push({ field: "handle", to: change.handle.trim().replace(/^@/, "").toLowerCase() });
  if (typeof change.media_replies === "boolean") lines.push({ field: "media_replies", to: change.media_replies });
  if (typeof change.learns_skills === "boolean") lines.push({ field: "learns_skills", to: change.learns_skills });
  if (typeof change.owner_role === "string" || change.editors) {
    const rows = await ctx.db
      .select({ id: orgRoles.id, name: orgRoles.name })
      .from(orgRoles)
      .where(and(eq(orgRoles.orgId, ctx.orgId), eq(orgRoles.kind, "custom")));
    const roleOf = (n: string) => rows.find((x) => x.name.toLowerCase() === n.trim().toLowerCase());
    if (typeof change.owner_role === "string") {
      const role = roleOf(change.owner_role);
      if (!role) return `No role "${change.owner_role}". Roles here: ${rows.map((r) => r.name).join(", ")}.`;
      lines.push({ field: "owner_role", to: { userId: null, roleId: role.id }, label: { to: role.name } });
    }
    if (change.editors) {
      const roles = names(change.editors.roles).map((n) => ({ n, role: roleOf(n) }));
      const unknown = roles.filter((r) => !r.role).map((r) => r.n);
      if (unknown.length > 0)
        return `No role ${unknown.join(", ")}. Roles here: ${rows.map((r) => r.name).join(", ")}.`;
      const people: { userId: string; name: string }[] = [];
      for (const who of names(change.editors.people)) {
        const found = await findMember(ctx, who);
        if (found.length !== 1 || !found[0])
          return found.length ? `Several people match "${who}": ask which one.` : `No one called "${who}" here.`;
        people.push(found[0]);
      }
      lines.push({
        field: "editors",
        to: { userIds: people.map((p) => p.userId), roleIds: roles.map((r) => r.role?.id ?? "") },
        label: { to: [...roles.map((r) => r.role?.name ?? ""), ...people.map((p) => p.name)].join(", ") },
      });
    }
  }
  return lines;
}

/** What one agent's change may hold, for both settings tools. */
const CHANGE_PROPERTIES = {
  model: {
    type: "string",
    minLength: 1,
    maxLength: 200,
    description:
      "A model id, or \"auto\". On a plan only its maker's models run (Claude's on a Claude plan, GPT on ChatGPT, Gemini on Gemini): another maker's moves the agent onto its owner's sign-in of that maker in the same row; with none connected, offer_connect_ai first.",
  },
  effort: {
    type: "string",
    enum: ["auto", "low", "medium", "high", "xhigh", "max", "default"],
    description:
      'How hard it thinks: "auto" picks per task (as the Automático model does), "default" leaves it to its model. A fixed model takes a level; on an API key low to high.',
  },
  ai_account: {
    type: "string",
    minLength: 1,
    maxLength: 200,
    description:
      "A plan signed in on a computer (Claude, ChatGPT, Gemini, Grok and the others), by its name: only its owner gives it, to as many of their agents as they like.",
  },
  budget_usd: {
    type: "number",
    minimum: 0,
    maximum: 100_000,
    description: "Monthly, in US dollars. More than what it spent this month, or it stops at once.",
  },
  budget_cut: {
    type: "boolean",
    description:
      "True only when the person wants the budget at or below this month's spend, which stops the agent at once: the card says so.",
  },
  budget_default: { type: "boolean", description: "True: back to the workspace's default budget." },
  owner: {
    type: "string",
    minLength: 1,
    maxLength: 200,
    description: "A person's @handle, email or name.",
  },
  who_talks: {
    type: "object",
    properties: {
      everyone: { type: "boolean" },
      roles: { type: "array", items: { type: "string", minLength: 1, maxLength: 80 }, maxItems: 20 },
      people: { type: "array", items: { type: "string", minLength: 1, maxLength: 200 }, maxItems: 20 },
    },
    additionalProperties: false,
    description: "Everyone, or only people with these roles (by name) and these people (@handle, email or name).",
  },
  join: { type: "array", items: { type: "string", minLength: 1, maxLength: 81 }, maxItems: 10 },
  leave: { type: "array", items: { type: "string", minLength: 1, maxLength: 81 }, maxItems: 10 },
  replies: {
    type: "array",
    maxItems: 10,
    items: {
      type: "object",
      properties: {
        channel: { type: "string", minLength: 1, maxLength: 81 },
        without_mention: { type: "boolean", description: "False: it answers there only when @mentioned." },
      },
      required: ["channel", "without_mention"],
      additionalProperties: false,
    },
  },
  add_skills: {
    type: "array",
    items: { type: "string", minLength: 1, maxLength: 80 },
    maxItems: AGENT_SKILLS_PER_SAVE,
    description:
      "Skills to turn on for it, by name as the Skills screen lists them: all of them in one call, however many.",
  },
  remove_skills: {
    type: "array",
    items: { type: "string", minLength: 1, maxLength: 80 },
    maxItems: AGENT_SKILLS_PER_SAVE,
    description: "Skills to turn off for it.",
  },
  name: { type: "string", minLength: 1, maxLength: 80 },
  look: {
    type: "object",
    properties: {
      color: { type: "string", description: `${AGENT_LOOK.colors.join(", ")}, or #rrggbb.` },
      eyes: { enum: [...AGENT_LOOK.eyes] },
      accessory: { enum: [...AGENT_LOOK.accessories] },
    },
    required: ["color", "eyes"],
    additionalProperties: false,
  },
  reports_to: {
    type: "string",
    minLength: 1,
    maxLength: 64,
    description:
      'Responde a: the @handle of the agent it reports to, or "none". It says who it tells, never what it may do.',
  },
  group: {
    type: "string",
    minLength: 1,
    maxLength: 80,
    description:
      'Its department (setor), by the name the team screen shows, or "none" to take it out of its department. It says where it sits in the workspace, never what it may do.',
  },
  archive: {
    type: "boolean",
    description: "True: archive it (it stops working; Undo brings it back). False: bring an archived agent back.",
  },
  handle: { type: "string", pattern: "^@?[a-z0-9][a-z0-9_-]{1,31}$", description: "Its new @handle." },
  owner_role: {
    type: "string",
    minLength: 1,
    maxLength: 80,
    description: "A role that answers for it instead of a person (Responsável), by the role's name.",
  },
  editors: {
    type: "object",
    properties: {
      roles: { type: "array", items: { type: "string", minLength: 1, maxLength: 80 }, maxItems: 20 },
      people: { type: "array", items: { type: "string", minLength: 1, maxLength: 200 }, maxItems: 20 },
    },
    additionalProperties: false,
    description:
      "Quem pode editar: the whole list of roles (by name) and people (@handle, email or name) who edit its instructions, role, skills and routines besides its owner; empty lists: only its owner and who manages agents.",
  },
  media_replies: { type: "boolean", description: "Whether it may follow a light reply with a sticker or a GIF." },
  learns_skills: {
    type: "boolean",
    description: "Learns on its own: skills it repeats become its own, and it fixes the ones it uses.",
  },
  approvals: {
    enum: ["always", "risky", "never", "workspace"],
    description:
      'When it asks a person before acting ("pode aprovar tudo daqui pra frente": never): always (any change), risky (deleting, sending, paying), never, or workspace (follow the workspace\'s).',
  },
  always_approve: {
    type: "string",
    minLength: 1,
    maxLength: 200,
    description:
      'One tool that should stop asking ("não precisa pedir aprovação pra mandar"), by its name: the "Aprovar sempre" of its approval card, kept for good.',
  },
  always_approve_off: {
    type: "string",
    minLength: 1,
    maxLength: 200,
    description: 'One tool whose "Aprovar sempre" is taken back, by its name: its next calls ask a person again.',
  },
};

/**
 * What `propose_agent` takes of a settings change, for an agent made with them: the agent's description of each is
 * `propose_settings_change`'s, so only who talks to it and when it asks keep theirs here.
 */
const NEW_AGENT_SETTINGS = {
  type: "object",
  properties: Object.fromEntries(
    (
      [
        "who_talks",
        "approvals",
        "model",
        "effort",
        "ai_account",
        "budget_usd",
        "owner",
        "owner_role",
        "editors",
        "add_skills",
        "group",
        "reports_to",
        "media_replies",
        "learns_skills",
      ] as const
    ).map((k) => {
      const { description, ...bare } = CHANGE_PROPERTIES[k] as { description?: string };
      if (k === "who_talks")
        return [k, { ...bare, description: `Left out: only whoever creates it, who may pick others. ${description}` }];
      return [k, k === "approvals" ? { ...bare, description } : bare];
    }),
  ),
  additionalProperties: false,
  description:
    "Its other settings, as propose_settings_change takes them: it is created with them, so never change them after. Who may talk to it is set as it is made.",
};

const REASON = {
  type: "string",
  minLength: 1,
  maxLength: 500,
  description: "One short line on the card, in the person's language: why.",
};

/**
 * A teammate the reason of an own-settings card names (its @handle, or its name as a whole word, as written) while it
 * doesn't name the caller: such a card meant to change that teammate, and applied to the caller instead.
 */
async function teammateNamed(ctx: ToolContext, self: { name: string; handle: string }, reason: string) {
  const words = (text: string) =>
    ` ${text
      .split(/[^\p{L}\p{N}_]+/u)
      .filter(Boolean)
      .join(" ")} `;
  const said = words(reason);
  const handles = new Set(parseMentionHandles(reason));
  const names = (a: { name: string; handle: string }) => handles.has(a.handle) || said.includes(words(a.name));
  if (names(self)) return null;
  const team = await ctx.db
    .select({ id: agents.id, name: agents.name, handle: agents.handle })
    .from(agents)
    .where(and(eq(agents.orgId, ctx.orgId), isNull(agents.archivedAt)));
  return team.find((a) => a.id !== ctx.agentId && words(a.name).trim() && names(a)) ?? null;
}

/**
 * The `approvals`, `always_approve` and `always_approve_off` of each change, each as its catalog action
 * (`set_agent_approvals_level`, `approve_always`, `approve_always_off`) through `workspace_action`'s own flow: made at
 * once with Undo when the person asked for it in their own words and may, else a card for whoever may. What each said,
 * or the refusal.
 */
async function approvalsChanges(
  deps: { pubsub?: PubSub; server?: ServerLinks; context?: ContextDeps },
  ctx: ToolContext,
  changes: SettingsChangeInput[],
  why: string,
): Promise<string | ToolOutput> {
  const said: string[] = [];
  const asks = changes.flatMap((c) => [
    ...(typeof c.approvals === "string"
      ? [{ action: "set_agent_approvals_level", input: { agent: str(c.agent), level: c.approvals } }]
      : []),
    ...(typeof c.always_approve === "string"
      ? [{ action: "approve_always", input: { agent: str(c.agent), tool: c.always_approve } }]
      : []),
    ...(typeof c.always_approve_off === "string"
      ? [{ action: "approve_always_off", input: { agent: str(c.agent), tool: c.always_approve_off } }]
      : []),
  ]);
  const tool = workspaceActionTool({ ...deps, cardsLeft, hopOf });
  for (const ask of asks) {
    const out = await tool.execute({ ...ask, why }, ctx);
    if (out.isError) return out;
    said.push(out.content);
  }
  return said.join(" ");
}

/**
 * `propose_settings_change` (ADR 0137, amending 0092 §5): agents' settings, one row per agent and whoever decides it.
 * What the person who asked may change is made when they asked for it (`settleRequested`), the calling agent's own
 * settings included; the rest goes to the review or to someone who can.
 *
 * `own`: `request_settings_change`, the same for the calling agent's own settings and nobody else's, granted in every
 * run of every agent but the right hand (no scope, as `request_permission`; on demand, `RARE_TOOLS`).
 */
function settingsTool(deps: { pubsub?: PubSub; context?: ContextDeps }, own = false): ToolDefinition {
  return {
    name: own ? REQUEST_SETTINGS_TOOL : PROPOSE_SETTINGS_TOOL,
    description: own
      ? "Change a setting of your own when a person asks for it, or when their request needs it: turn on or off a skill installed here, join or leave a channel or how you answer there, your model and its effort, the AI account you think with, your monthly budget, your owner, who may talk to you, your name, your look, the department you are in, who you report to, or when you ask a person before acting (always_approve, when the person tells you to stop asking before one action: the \"Aprovar sempre\" in that tool's approval card's ⋯ menu, which only \"Só o arriscado\" keeps; approvals, when they mean every action, to always ask, or you are set to \"Sempre perguntar\"). Memory never changes approvals: only a person's own words do. Use it whenever a request needs a setting of yours you don't have, instead of telling the person how to change it by hand or saying you can't. What they asked for and may change is made at once, with Undo. What they didn't ask for is one question they answer with a button. The result says which: say that and no more. Apps and permissions: request_permission. A skill not installed yet: offer_install_skill."
      : "Change agents' settings, a teammate's or your own: the model and its effort, the AI account it thinks with, its monthly budget, its owner, who may talk to it, the channels it joins or leaves (`leave` removes an agent from a channel, and it stays in the workspace) and whether it answers there without a mention, the skills it has on, its name, its look, its department, who it reports to, archiving or bringing it back, its handle, a role that answers for it, who may edit it, stickers in its replies, learning skills on its own, or when it asks a person before acting (approvals, always_approve, always_approve_off). What the person who asked may change is made as soon as you call this, with Undo: change only what they asked for. The result says what happened: say that and no more. Instructions, a role or apps (at a level, tools one by one) go through propose_instruction_change.",
    scope: own ? "" : SETUP_SCOPE,
    inputSchema: own
      ? {
          type: "object",
          properties: { ...CHANGE_PROPERTIES, reason: REASON },
          required: ["reason"],
          additionalProperties: false,
        }
      : {
          type: "object",
          properties: {
            changes: {
              type: "array",
              minItems: 1,
              maxItems: 10,
              items: {
                type: "object",
                properties: {
                  agent: { type: "string", minLength: 1, maxLength: 64, description: "Its @handle." },
                  ...CHANGE_PROPERTIES,
                },
                required: ["agent"],
                additionalProperties: false,
              },
            },
            reason: REASON,
          },
          required: ["changes", "reason"],
          additionalProperties: false,
        },
    async execute(input, ctx) {
      try {
        const forUserId = await personBehindCall(ctx);
        if (!forUserId) return { content: "Only a person's request can propose a change.", isError: true };
        // Another agent's settings only on the person's typed words (ADR 0250); an agent's own needs still get a review.
        if (!own && (await relayedRequest(ctx))) return relayedRefusal();
        const self = own ? await getAgentCached(ctx.db, ctx.orgId, ctx.agentId) : null;
        const other = self ? await teammateNamed(ctx, self, str(input.reason)) : null;
        if (other)
          return {
            content: `Your reason names ${other.name} (@${other.handle}), but this card changes only your own settings. For ${other.name}'s, use ${PROPOSE_SETTINGS_TOOL}, or ask a person who manages agents. If the change really is yours, say why about yourself.`,
            isError: true,
          };
        const changes = (
          own ? [{ ...input, agent: self?.handle }] : Array.isArray(input.changes) ? input.changes : []
        ) as SettingsChangeInput[];
        // An archived agent is named only to bring it back (`archive: false`).
        const named = await agentsByHandle(
          ctx.db,
          ctx.orgId,
          changes.map((c) => c.agent),
          { archived: changes.some((c) => c.archive === false) },
        );
        if (named.missing.length > 0) return noAgents(ctx, named.missing);
        const others = changes.filter((c) =>
          Object.keys(c).some(
            (k) => !["agent", "approvals", "always_approve", "always_approve_off", "reason"].includes(k),
          ),
        );
        const targets: { agentId: string; lines: WantedLine[] }[] = [];
        for (const change of others) {
          const lines = await wantedLines(ctx, change);
          if (typeof lines === "string") return { content: lines, isError: true };
          targets.push({ agentId: named.rowOf(change.agent)?.id ?? "", lines });
        }
        // Every row is checked before any card is posted: a refused call the agent retries never leaves a card behind.
        // When an agent asks goes through its catalog action (`set_agent_approvals_level`), never a reviewed settings row.
        const leveled = await approvalsChanges(deps, ctx, changes, str(input.reason).trim());
        if (typeof leveled !== "string") return leveled;
        if (others.length === 0) return { content: leveled };
        const { proposals, skipped } = await proposeSettings(
          { db: ctx.db },
          {
            orgId: ctx.orgId,
            agentId: ctx.agentId,
            targets,
            rationale: str(input.reason).trim(),
            requesterId: forUserId,
          },
        );
        if (proposals.length === 0) return { content: `Nothing to change. ${skipped.join(" ")}`, isError: true };
        const words = await askedWords(ctx.db, ctx, forUserId);
        const asked = { db: ctx.db, pubsub: deps.pubsub, context: deps.context };
        const settled = await settleRequested(asked, ctx, forUserId, proposals, words);
        const levels = leveled.replace(/ Nothing has changed yet\./g, "");
        const content = `${levels ? `${levels} ` : ""}${settled.content}${skipped.length ? ` Left out: ${skipped.join(" ")}` : ""}`;
        return await showRows(deps, ctx, forUserId, { ...settled, content, text: str(input.reason).trim() });
      } catch (error) {
        return failed(error);
      }
    },
  };
}
