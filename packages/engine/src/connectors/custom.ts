import { createHash } from "node:crypto";
import type { BlobStore, PubSub } from "@agenteschat/adapters";
import { AwsRoleRefused, AwsRoleUnavailable } from "@agenteschat/adapters/aws-role";
import { and, asc, type Database, type Executor, eq, inArray, isNull, like, ne, schema, sql } from "@agenteschat/db";
import { getAgent, requireAgentManager } from "../agents";
import { cancelApprovalsOn, publishApproval, releaseUnasked } from "../approvals";
import { recordAudit } from "../audit";
import { caches } from "../cache";
import { readDeclaration, SESSIONS_META_KEY } from "../coding/declared";
import { type ConnectorEventId, connectorEventsOf } from "../connector-triggers";
import { randomToken, SealedValueError, sealSecret, sha256 } from "../crypto";
import { ConflictError, isUniqueViolation, NotFoundError, ValidationError } from "../errors";
import { publishPersonEvent } from "../events";
import { cutText, pgSafeText, valueAtPath } from "../format";
import type { Judge } from "../judge";
import { oneLine } from "../mail/text";
import { assertPublicHttpsUrl } from "../net-guard";
import { can, requirePermission } from "../organizations";
import { firstIn, productEvent } from "../product-events";
import { isAgentesCloud } from "../telemetry";
import { neutralizeUntrusted } from "../untrusted";
import { awsRoleToken, checkAwsRole } from "./aws-role";
import {
  classifyByRules,
  classifyTools,
  describeToolName,
  POSTING_ACTIONS,
  type ReasonCode,
  type SuggestionSource,
  sharedPrefix,
  type ToolClass,
  type ToolNameParts,
  type ToolToClassify,
  UNKNOWN_CLASS,
} from "./classify";
import { beginComposioConnect, composioServiceOf, forgetComposioAccount } from "./composio";
import {
  AWS_ROLE,
  CLIENT_CREDENTIALS,
  type ConnectionSecret,
  type ConnectOutcome,
  type ConnectorConnection,
  checkLabel,
  clientRefused,
  freeLabel,
  freeToolPrefix,
  grantInitialAccess,
  OAUTH_STATE_TTL_MS,
  oauthRedirectUri,
  oauthRedirectUris,
  openConnectionSecret,
  prefixService,
  type SoftwareClient,
  secretHeaders,
  signsInAsAgent,
  softwareToken,
  TokenRefused,
  toolPrefixOf,
  toolPrefixOfConnection,
  withConnectionHeaders,
} from "./connections";
import type { McpCallResult, McpConnect, McpSession } from "./mcp";
import {
  authServerMetadata,
  canonicalResource,
  discoveryFailed,
  ensureOAuthClient,
  expectedIssuer,
  type McpOAuthDeps,
  oauthScope,
  probeMcpServer,
  serverKey,
  tokenEndpointMetadata,
} from "./oauth-mcp";
import { isRelayRedirect, oauthReturnTo, RELAY_TAB_RETURN, relayRedirectUri } from "./oauth-return";
import { CLIENT_ID } from "./own-client";
import {
  auditLabel,
  connectionFor,
  connectionsOf,
  othersLabel,
  othersPersonal,
  personalAgents,
  requireConnect,
  seenBy,
} from "./personal";
import { seedToolPins } from "./pins";
import {
  closedToGateways,
  composioToolkitOf,
  composioToolkitTyped,
  composioToolName,
  computerReturn,
  type McpPreset,
  presetForServer,
  presetOf,
  serverUrlShown,
} from "./presets";
import { checkRequestHeaders, type RequestHeader } from "./request-headers";
import { refreshServerIcon } from "./server-icon";

const { connectorConnections, customTools, oauthStates, agentScopes, agents, approvalRules } = schema;

export const CUSTOM_PREFIX = "custom:";
export const isCustom = (c: Pick<ConnectorConnection, "connector">) => c.connector.startsWith(CUSTOM_PREFIX);
export type ToolAccess = "read" | "write" | "approval";
const ACCESS: readonly ToolAccess[] = ["read", "write", "approval"];
/** An admin's decision on a tool: how it may be used, or `off` (never offered to agents, not asked again). */
export type ToolDecision = ToolAccess | "off";
const DECISIONS: readonly ToolDecision[] = [...ACCESS, "off"];

/** The scope a classified tool needs: reading, or writing (also for tools that always ask approval). */
export const customScope = (connectionId: string, access: ToolAccess) =>
  `custom:${connectionId}:${access === "read" ? "read" : "write"}`;

/**
 * Our suggestion by the rules alone (annotations, then the verb in the name;
 * see `classify.ts`). Ambiguous names, which the judge answers when listing,
 * get approval here.
 */
export function suggestAccess(tool: ToolToClassify): ToolAccess {
  return (classifyByRules(tool) ?? UNKNOWN_CLASS).level;
}

/** Our suggestion, except tools the server itself keeps read-only (a preset's `readTools`). */
export function suggestFor(tool: ToolToClassify, readTools: readonly string[] = []): ToolAccess {
  return (classifyByRules(tool, readTools) ?? UNKNOWN_CLASS).level;
}

/**
 * Composio's meta tools (docs.composio.dev/reference/meta-tools). The executor runs other Composio actions by
 * slug. The workbench and bash run code in Composio's sandbox, which can call any action, and the proxy sends any
 * HTTP request to a connected app's API (`PUT …/pulls/12/merge` too): they always ask a person whatever their
 * annotations or stored level say.
 */
export const COMPOSIO_EXECUTOR = "COMPOSIO_MULTI_EXECUTE_TOOL";
export const COMPOSIO_ANY_ACTION: ReadonlySet<string> = new Set([
  "COMPOSIO_REMOTE_WORKBENCH",
  "COMPOSIO_REMOTE_BASH_TOOL",
  "COMPOSIO_PROXY_EXECUTE",
]);

const COMPOSIO_META: ReadonlySet<string> = new Set([COMPOSIO_EXECUTOR, ...COMPOSIO_ANY_ACTION]);

const COMPOSIO_SLUG = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/;
const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
/** The executor's documented input besides `tools`, with each value's type. */
const EXECUTOR_FIELDS: Readonly<Record<string, "string" | "boolean">> = {
  thought: "string",
  sync_response_to_workbench: "boolean",
  current_step: "string",
  current_step_metric: "string",
  session_id: "string",
};

/** A Composio action's slug (`INSTAGRAM_CREATE_POST`), never one of its meta tools: run only through the executor. */
export const isComposioSlug = (name: string) =>
  name.length <= 128 && COMPOSIO_SLUG.test(name) && !name.startsWith("COMPOSIO_");

/**
 * The action slugs one call of Composio's executor runs (each once), or null when its input isn't the
 * documented shape: then nothing is guessed, and the call asks a person like any other. A slug of another
 * meta tool (`COMPOSIO_…`, the workbench above all) never counts as one of its actions. An item's `account`
 * picks which of the person's accounts in that app runs it (Composio's multi-account mode, by an id or an alias):
 * it changes who acts, never what, and stays in the exact call a person approves.
 */
export function composioActions(input: Record<string, unknown>): string[] | null {
  for (const [key, value] of Object.entries(input)) {
    if (key === "tools") continue;
    const type = EXECUTOR_FIELDS[key];
    if (!type || typeof value !== type) return null;
  }
  const tools = input.tools;
  if (!Array.isArray(tools) || tools.length === 0 || tools.length > 50) return null;
  const slugs: string[] = [];
  for (const item of tools) {
    if (!isPlainObject(item)) return null;
    const { tool_slug: slug, arguments: args, account, ...rest } = item;
    if (Object.keys(rest).length > 0 || (args !== undefined && !isPlainObject(args))) return null;
    if (account !== undefined && (typeof account !== "string" || account.length === 0 || account.length > 128))
      return null;
    if (typeof slug !== "string" || !isComposioSlug(slug)) return null;
    slugs.push(slug);
  }
  return [...new Set(slugs)];
}

export interface CustomToolView {
  name: string;
  description: string;
  readOnlyHint: boolean | null;
  /** What the classifier said (annotations, the verb, the judge). */
  suggestedAccess: ToolAccess | null;
  /**
   * The level agents get it at. A tool comes in with one (`arrivalAccess`, ADR 0016 addendum of 2026-12-09); null only
   * on a row stored before that and not listed since (agents don't get it until then).
   */
  access: ToolDecision | null;
  /** What the tool does now: the decision, else the suggestion. */
  level: ToolDecision;
  /** Where the suggestion came from (annotations, the verb, the judge…). */
  suggestionSource: SuggestionSource | null;
  /** Why we suggest it, as a code the web translates (`spends_money`, `unknown`…). */
  suggestionReason: ReasonCode | null;
  /** Deletes, sends, pays…: may only ask for approval or be off. */
  sensitive: boolean;
  /**
   * The name couldn't decide it and no one set its level yet: it came in asking for approval, and the apps mark it
   * "Nova" until a person picks a level (ADR 0016 addendum of 2026-12-09).
   */
  pending: boolean;
  /** Off: never offered to agents. */
  off: boolean;
  /** The readable name's parts (the web says them in the person's language). */
  nameParts: ToolNameParts;
  /** The resource it is about (`campaign`, `ticket`), from the name: tools are grouped by it. */
  subject: string;
  label: string;
  firstSeenAt: string;
}

export interface CustomServerView {
  id: string;
  serverUrl: string;
  /** The account's name here ("Stripe (Acme)", "Stripe 2"): admins rename it. */
  label: string;
  /** The account as the provider names it ("Acme"), when it says; null otherwise. */
  accountLabel: string | null;
  /**
   * `client_credentials` (ADR 0270) or `aws_role` (ADR 0271): an agent's own sign-in, on that agent alone (`agentIds`).
   */
  authType: "oauth" | "api_key" | typeof CLIENT_CREDENTIALS | typeof AWS_ROLE;
  /**
   * The request headers a person typed for it, by name and never by value (ADR 0186); empty when it has none, and
   * for a reader who doesn't manage connectors.
   */
  headerNames: string[];
  /** The server's own icon, served by us (`/api/app/connector-icons/…`); null = a monogram. */
  iconUrl: string | null;
  /** A service through Composio (ADR 0107): its page signs in, and its address means nothing to people. */
  via?: "composio";
  /** The one-click server it is at an address of one's own (`McpPreset.address`): its preset's id. */
  preset?: string;
  /** `needs_reconnect`: its sign-in stopped working (a Composio account too), and it has no tools until Reconectar. */
  status: "active" | "needs_reconnect";
  /** Why its tools couldn't be read the last time we asked (short, the server's or the SDK's words); null when read. */
  toolsError: string | null;
  tools: CustomToolView[];
  /** What routines can wait on from it (ADR 0130): MillionSend's received email. */
  events: ConnectorEventId[];
  /**
   * What the server said in `initialize` on how to use it, as agents read it (`serverInstructionsPrompt`): neutralised
   * and cut at `maxChars` (`cut`: it said more). Null when it said nothing, and for a reader who doesn't manage
   * connectors.
   */
  instructions: { text: string; cut: boolean; maxChars: number } | null;
  /** Agents granted its tools get `instructions`: on unless who may change the connection turned it off. */
  useInstructions: boolean;
  reviewedAt: string | null;
  createdAt: string;
  /**
   * A personal connection's person (ADR 0099 addendum); null: the team's. Someone else's comes with its name, service
   * and person only: no address, account, headers or tools.
   */
  ownerUserId: string | null;
  /** A personal connection's agents (a grant of their own on it), in the list only; an agent's own connection's one. */
  agentIds?: string[];
}

export type CustomConnectStart =
  | { status: "connected"; server: CustomServerView; outcome: ConnectOutcome }
  /**
   * `via: "computer"`: the vendor sends the sign-in back only to an app on the person's computer, so it returns
   * through the desktop app (ADR 0299); `pendingId` names it for `relay-ready`, `relay-open` and the
   * `connector.relay.*` events.
   */
  | { status: "oauth"; authorizeUrl: string; via?: "computer"; pendingId?: string }
  /**
   * `not_approved`: it has OAuth but only lets in apps it approved, and agentes.chat isn't one yet. `detail`: how it
   * refused our registration, in its own words (`error: error_description`, short). `cimdUnreachable`: it would let in
   * our client ID metadata document, but this server's `PUBLIC_URL` isn't a public https address it can fetch.
   */
  | { status: "needs_key"; reason?: "not_approved"; detail?: string; cimdUnreachable?: true };

export interface CustomDeps extends McpOAuthDeps {
  /** Suggests a level for tools whose name doesn't say (none: they suggest approval). */
  judge?: Judge;
  /** Where servers' icons are kept (the platform store); none: no icons. */
  blobs?: BlobStore;
  log?: { warn(message: string, data?: Record<string, unknown>): void };
  /** Tells the apps when a classification frees requests still waiting (`releaseUnasked`). */
  pubsub?: PubSub;
}

const aadFor = (orgId: string, id: string) => `connector-connection|${orgId}|${id}`;
const stateAad = (orgId: string, id: string) => `oauth-state|${orgId}|${id}`;

/** "list_open_issues" → "List open issues" (a starting label people can change). */
const humanize = (name: string) => {
  const words = name.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

async function toolRows(db: Database, connectionIds: string[]) {
  if (connectionIds.length === 0) return [];
  return db
    .select()
    .from(customTools)
    .where(and(inArray(customTools.connectionId, connectionIds), isNull(customTools.removedAt)))
    .orderBy(asc(customTools.name));
}

type ToolRow = typeof customTools.$inferSelect;
const AMBIGUOUS: readonly string[] = ["judge", "judge_failed"];
const isPending = (t: ToolRow) => AMBIGUOUS.includes(t.suggestionSource ?? "") && t.confirmedAt === null;

/**
 * The level a tool works at when it comes in, and that a row stored before levels came on arrival takes on its next
 * listing (ADR 0016 addendum of 2026-12-09): nothing waits hidden for a person. The classifier's level, but approval
 * when the tool is sensitive or the level is a guess (the judge's, or none when it couldn't answer): the agent asks in
 * the chat, and "Aprovar sempre" there frees it. A person changes it on the tools' screen whenever they want.
 */
function arrivalAccess(cls: ToolClass, sensitive: boolean): ToolAccess {
  return sensitive || AMBIGUOUS.includes(cls.source) ? "approval" : cls.level;
}

function toolView(t: ToolRow, prefix: string | null): CustomToolView {
  const suggestedAccess = ACCESS.includes(t.suggestedAccess as ToolAccess) ? (t.suggestedAccess as ToolAccess) : null;
  const access = DECISIONS.includes(t.access as ToolDecision) ? (t.access as ToolDecision) : null;
  const { subject, ...nameParts } = describeToolName(t.name, prefix);
  return {
    name: t.name,
    description: t.description,
    readOnlyHint: t.readOnlyHint,
    suggestedAccess,
    access,
    level: access ?? suggestedAccess ?? suggestAccess(t),
    suggestionSource: (t.suggestionSource as SuggestionSource | null) ?? null,
    suggestionReason: (t.suggestionReason as ReasonCode | null) ?? null,
    sensitive: t.sensitive,
    pending: isPending(t),
    off: access === "off",
    nameParts,
    subject,
    label: t.label,
    firstSeenAt: t.firstSeenAt.toISOString(),
  };
}

/** The most of one server's instructions a run reads; past it the text is cut, with a note saying how much. */
export const SERVER_INSTRUCTIONS_MAX_CHARS = 4000;
/** The most of a server's instructions kept: enough to say how much a run leaves out, never a whole book. */
const INSTRUCTIONS_KEPT_CHARS = 65_536;

/** What a session's server said in `initialize` on how to use it, trimmed and bounded; null when it said nothing. */
export const instructionsOf = (session: Pick<McpSession, "instructions">): string | null =>
  cutText(pgSafeText(session.instructions?.() ?? "").trim(), INSTRUCTIONS_KEPT_CHARS) || null;

/**
 * Keeps what a listing found in a server's `instructions` when it changed, so its screen shows what agents read. The
 * row's `updated_at` stays: it keys the tool source's listing, which already holds the new text.
 */
export async function keepInstructions(
  db: Database,
  c: Pick<ConnectorConnection, "id" | "orgId" | "instructions" | "serverUrl">,
  said: string | null,
) {
  if (c.instructions === said) return;
  // Only at the address it was listed from: a connection moved since keeps none of the old server's (ADR 0271 §5).
  await db
    .update(connectorConnections)
    .set({ instructions: said })
    .where(
      and(
        eq(connectorConnections.id, c.id),
        eq(connectorConnections.orgId, c.orgId),
        eq(connectorConnections.serverUrl, c.serverUrl),
      ),
    );
  caches.connections.delete(`${c.orgId}:active`);
}

/** Kept instructions as a run's prompt holds them: neutralised, then cut. */
function instructionsShown(said: string | null): CustomServerView["instructions"] {
  if (!said) return null;
  const clean = neutralizeUntrusted(said);
  const max = SERVER_INSTRUCTIONS_MAX_CHARS;
  return { text: cutText(clean, max), cut: clean.length > max, maxChars: max };
}

/**
 * `whole`: the reader manages connectors (or it is their own), so sees the address as it was typed and the names of
 * its headers. `actorId`: someone else's personal connection shows its name, service and person only.
 */
function view(c: ConnectorConnection, tools: ToolRow[], whole = true, actorId?: string): CustomServerView {
  if (actorId && othersPersonal(c, actorId)) {
    return {
      id: c.id,
      serverUrl: "",
      label: othersLabel(c.label, c.accountLabel),
      accountLabel: null,
      authType: shownAuth(c),
      headerNames: [],
      iconUrl: c.icon,
      ...(composioToolkitOf(c.serverUrl) ? { via: "composio" as const } : {}),
      status: c.status === "needs_reconnect" ? "needs_reconnect" : "active",
      toolsError: null,
      tools: [],
      events: [],
      instructions: null,
      useInstructions: c.useInstructions,
      reviewedAt: null,
      createdAt: c.createdAt.toISOString(),
      ownerUserId: c.ownerUserId,
    };
  }
  const mine = tools.filter((t) => t.connectionId === c.id);
  const prefix = sharedPrefix(mine.map((t) => t.name));
  return {
    id: c.id,
    serverUrl: whole ? c.serverUrl : serverUrlShown(c.serverUrl),
    label: c.label,
    accountLabel: c.accountLabel,
    authType: shownAuth(c),
    headerNames: whole ? (c.headerNames ?? []) : [],
    iconUrl: c.icon,
    ...(composioToolkitOf(c.serverUrl) ? { via: "composio" as const } : {}),
    ...(c.preset ? { preset: c.preset } : {}),
    status: c.status === "needs_reconnect" ? "needs_reconnect" : "active",
    toolsError: c.status === "needs_reconnect" ? null : c.lastError,
    tools: mine.map((t) => toolView(t, prefix)),
    events: connectorEventsOf(c.serverUrl),
    instructions: whole ? instructionsShown(c.instructions) : null,
    useInstructions: c.useInstructions,
    reviewedAt: c.reviewedAt ? c.reviewedAt.toISOString() : null,
    createdAt: c.createdAt.toISOString(),
    ownerUserId: c.ownerUserId,
    ...(c.agentId ? { agentIds: [c.agentId] } : {}),
  };
}

/** How the apps name a server's sign-in: a person's (`oauth`), an agent's own (ADR 0270, 0271), or a key (or none). */
const shownAuth = (c: Pick<ConnectorConnection, "authType">): CustomServerView["authType"] =>
  c.authType === "oauth" || c.authType === CLIENT_CREDENTIALS || c.authType === AWS_ROLE ? c.authType : "api_key";

async function loadCustom(db: Database, orgId: string, id: string) {
  const [c] = await db
    .select()
    .from(connectorConnections)
    .where(
      and(
        eq(connectorConnections.id, id),
        eq(connectorConnections.orgId, orgId),
        like(connectorConnections.connector, `${CUSTOM_PREFIX}%`),
        isNull(connectorConnections.revokedAt),
      ),
    );
  if (!c) throw new NotFoundError("Server not found");
  return c;
}

/**
 * The team's servers and the actor's own personal ones; with `others`, for who manages connectors, also everyone
 * else's personal ones, as `view` shows them (name, service and person only).
 */
export async function listCustomServers(
  db: Database,
  actorId: string,
  orgId: string,
  options: { others?: boolean } = {},
): Promise<CustomServerView[]> {
  const whole = can(await requirePermission(db, actorId, orgId, "read"), "manage_connectors");
  const others = whole && options.others === true;
  const rows = await db
    .select()
    .from(connectorConnections)
    .where(
      and(
        eq(connectorConnections.orgId, orgId),
        like(connectorConnections.connector, `${CUSTOM_PREFIX}%`),
        isNull(connectorConnections.revokedAt),
        others ? undefined : seenBy(actorId),
      ),
    )
    .orderBy(asc(connectorConnections.createdAt));
  const tools = await toolRows(
    db,
    rows.filter((r) => !othersPersonal(r, actorId)).map((r) => r.id),
  );
  const agents = await personalAgents(db, orgId, rows);
  return rows.map((r) => ({
    ...view(r, tools, whole || r.ownerUserId === actorId, actorId),
    ...(r.ownerUserId ? { agentIds: agents.get(r.id) ?? [] } : {}),
  }));
}

type AccountSpec = NonNullable<McpPreset["account"]>;
export interface ProviderAccount {
  id: string;
  name: string | null;
}

/**
 * What a preset's account tool answers (JSON), as one account: the ids of all it lists, sorted and joined, and their
 * names in that order on one line; without `list`, the one account it answers (Composio's answer may hold it in
 * `response_data`). Null when it doesn't say, or doesn't say it of every account it lists.
 */
export function accountFrom(spec: AccountSpec, result: McpCallResult): ProviderAccount | null {
  if (result.isError) return null;
  let data: unknown;
  try {
    data = JSON.parse(result.content);
  } catch {
    return null;
  }
  const list = spec.list ? valueAtPath(data, spec.list) : [valueAtPath(data, "response_data") ?? data];
  if (!Array.isArray(list) || list.length === 0) return null;
  const accounts = new Map<string, string>();
  for (const entry of list) {
    const parts = spec.id.map((path) => valueAtPath(entry, path));
    if (typeof parts[0] !== "string" || !parts[0].trim() || parts.some((v) => v === undefined || v === null)) {
      return null;
    }
    const name = valueAtPath(entry, spec.name);
    accounts.set(parts.map((v) => String(v).trim()).join(":"), typeof name === "string" ? name.trim() : "");
  }
  const ids = [...accounts.keys()].sort();
  const names = [...new Set(ids.map((id) => accounts.get(id)).filter((n): n is string => Boolean(n)))];
  return { id: ids.join(","), name: names.length > 0 ? oneLine(names.join(", "), 80) : null };
}

/** Asks the account behind a session (a preset with an account tool); null when it can't tell. */
async function askAccount(session: McpSession, spec: AccountSpec | undefined) {
  if (!spec) return null;
  return accountFrom(spec, await session.callTool(spec.tool, spec.args ?? {}));
}

/** The account a fresh sign-in, key or Composio account reached, asked before anything is stored. */
async function providerAccount(
  deps: CustomDeps,
  spec: AccountSpec | undefined,
  connection: Parameters<McpConnect>[0],
  headers: Record<string, string>,
) {
  if (!spec || !deps.connect) return null;
  try {
    const session = await deps.connect(connection, headers);
    try {
      return await askAccount(session, spec);
    } finally {
      await session.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

/** "Stripe (Acme)": the service and the account, within the 80 characters of a name. */
const accountName = (service: string, account: string) =>
  `${service} (${oneLine(account, Math.max(8, 77 - service.length))})`;

/**
 * "Reconectar": the live connection of this workspace it names, at the same address (400 otherwise), and of the same
 * owner (`owner`: the person reconnecting their own; null: the team's), so nobody signs in over another's account.
 * An agent's own connection (ADR 0270) takes only a new client for that same agent (`agentId`), and a person's
 * sign-in never goes over it (409 `connector.other_agent`).
 */
export async function reconnectTarget(
  db: Database,
  orgId: string,
  connectionId: string,
  serverUrl: string,
  owner: string | null = null,
  agentId: string | null = null,
  /** The sign-in it takes: an agent's own of the other kind may move it to another address (`movesTo`). */
  authType?: string,
) {
  const c = await loadCustom(db, orgId, connectionId).catch(() => null);
  if (!c || c.ownerUserId !== owner) throw new NotFoundError("This account is no longer connected", "connector.gone");
  if (!movesTo(c, authType) && serverKey(c.serverUrl) !== serverKey(serverUrl)) {
    throw new ValidationError("Reconnect the account at its own address", "connector.other_server");
  }
  if (c.agentId !== agentId) {
    throw new ConflictError("This connection signs in as another agent, or as no agent", "connector.other_agent");
  }
  return c;
}

/**
 * An agent's own connection that changes how it signs in, a client for a role or back (ADR 0271 §5), may change its
 * address with it: the same agent's door at the same company, its tools' decisions kept. Nothing else ever moves.
 */
const movesTo = (c: Pick<ConnectorConnection, "authType" | "agentId">, authType: string | undefined) =>
  Boolean(c.agentId) &&
  signsInAsAgent(c) &&
  authType !== undefined &&
  authType !== c.authType &&
  signsInAsAgent({ authType });

/**
 * Stores a custom server's connection: one row per account, several per server (ADR 0099). `connectionId`
 * ("Reconectar") gives that account a new sign-in in place, so its name, tools and grants stay; signing in to
 * another account there is refused (`connector.other_account`), the grants were given for that one. Without it a
 * new account comes in, except when the provider says it is one already connected (its sign-in is refreshed,
 * `same_account`) or the server has no sign-in at all (the one connection it has). Every new account
 * gets the initial grants (`grantInitialAccess`). Addresses match as the apps match them
 * (`serverKey`). A service through Composio (ADR 0107) keeps Composio's account and no secret; the account it
 * replaces goes away at Composio.
 */
export async function storeCustomConnection(
  deps: CustomDeps,
  input: {
    orgId: string;
    actorId: string;
    serverUrl: string;
    /** The service's name ("Stripe", what the person typed): its first account's name, the others' base. */
    label: string;
    authType: "oauth" | "api_key" | "none" | typeof CLIENT_CREDENTIALS | typeof AWS_ROLE;
    secret: ConnectionSecret | null;
    /** What signs the account check when the kept secret holds no token (an AWS role's, held in memory alone). */
    signInHeaders?: Record<string, string>;
    tokenExpiresAt?: Date | null;
    oauthClientId?: string | null;
    resource?: string | null;
    connectionId?: string | null;
    /** An agent's own connection (ADR 0270): the one agent it signs in as, is granted to and serves. */
    agentId?: string | null;
    /** That agent's name, for the connection's: "Gateway (CFO)". */
    agentName?: string;
    /** Through Composio: its connected account, and the name Composio keeps for it when the entry can't ask. */
    composio?: { accountId: string; name: string | null };
    /** A personal connection's person; null or absent: the team's. Accounts are told apart within each owner's. */
    owner?: string | null;
    initialAgentIds?: string[] | null;
    /** A one-click server at an address of one's own: its preset's id, kept on a new connection (`presetOf`). */
    preset?: string | null;
  },
): Promise<{ connection: ConnectorConnection; outcome: ConnectOutcome }> {
  const owner = input.owner ?? null;
  const wrapper = deps.keyWrappers[0];
  if (!wrapper) throw new Error("no key wrapper");
  const preset = presetOf(input);
  const reached = {
    serverUrl: input.serverUrl,
    orgId: input.orgId,
    composioAccountId: input.composio?.accountId,
    ownerUserId: owner,
  };
  const account =
    input.secret || input.composio
      ? await providerAccount(
          deps,
          preset?.account,
          reached,
          input.signInHeaders ?? (input.secret ? secretHeaders(input.secret, input.serverUrl) : {}),
        )
      : null;
  // Composio's name for the account when the entry's account action didn't say: a name, never an identity.
  const named = account?.name ?? input.composio?.name ?? null;
  const key = serverKey(input.serverUrl);
  const agentId = input.agentId ?? null;
  // An agent's own connection is told apart from the others' (and a person's from any agent's): the same provider
  // account reached by another agent's client is still that agent's connection, never this one's.
  const same = (await liveAccounts(deps.db, input.orgId, key, owner)).filter((c) => c.agentId === agentId);
  if (account) {
    // Accounts connected before their provider was asked: asked now, so the same account is recognized.
    for (const c of same.filter((c) => !c.accountId)) c.accountId = (await fillAccount(deps, c))?.id ?? null;
  }
  let target: ConnectorConnection | undefined;
  if (input.connectionId) {
    target = await reconnectTarget(
      deps.db,
      input.orgId,
      input.connectionId,
      input.serverUrl,
      owner,
      agentId,
      input.authType,
    );
  }
  // An agent's own connection that changes its kind of sign-in may go to another address (`movesTo`): the account
  // reached at the old one says nothing of the new.
  const moving =
    !!target && movesTo(target, input.authType) && serverKey(target.serverUrl) !== serverKey(input.serverUrl);
  if (target) {
    // Its grants were given for the account it is: a sign-in that can't say which one it reached doesn't replace it.
    if (!moving && preset?.account && target.accountId && !account) {
      throw new ConflictError("Couldn't check which account you signed in to", "connector.account_unknown");
    }
    if (!moving && account && target.accountId && target.accountId !== account.id) {
      throw new ConflictError("You signed in to another account", "connector.other_account");
    }
  } else if (account) {
    target = same.find((c) => c.accountId === account.id);
  } else if (input.authType === "none") {
    // Nothing to sign in to: connecting again is the one connection it has.
    if (same[0]) return { connection: same[0], outcome: "same_account" };
  }
  const outcome: ConnectOutcome = input.connectionId ? "reconnected" : target ? "same_account" : "connected";
  const id = target?.id ?? crypto.randomUUID();
  const sealed = input.secret ? await sealSecret(wrapper, JSON.stringify(input.secret), aadFor(input.orgId, id)) : null;
  const credentials = {
    authType: input.authType,
    secretCiphertext: sealed?.ciphertext ?? null,
    wrappedDataKey: sealed?.wrappedDataKey ?? null,
    kekId: sealed?.kekId ?? null,
    tokenExpiresAt: input.tokenExpiresAt ?? null,
    oauthClientId: input.oauthClientId ?? null,
    resource: input.resource ?? null,
    headerNames: input.secret?.headers ? Object.keys(input.secret.headers) : null,
    ...(account ? { accountId: account.id, accountLabel: named } : named ? { accountLabel: named } : {}),
    // New credentials: whatever stopped working before is behind it.
    status: "active",
    lastError: null,
    signedInByUserId: input.actorId,
    ...(input.composio ? { composioAccountId: input.composio.accountId } : {}),
  };
  if (target) {
    // An agent's own connection that changed its kind of sign-in goes to the address it was given (`moving`): what was
    // given or kept for the old server alone goes: its account, its "Aprovar sempre" rules, the requests still waiting
    // on its tools and its instructions. Its grants and its tools' levels stay, and so do their pins: a tool the new
    // server describes otherwise is classified again and its change audited, as when a server changes it (ADR 0117,
    // ADR 0271 §5).
    const into = target.id;
    const { row, canceled } = await deps.db.transaction(async (tx) => {
      await claimRole(deps, tx, input.orgId, agentId, input.secret);
      const [updated] = await tx
        .update(connectorConnections)
        .set({
          ...(moving ? { accountId: null, accountLabel: null, instructions: null } : {}),
          ...credentials,
          ...(moving ? { serverUrl: input.serverUrl } : {}),
          updatedAt: new Date(),
        })
        .where(eq(connectorConnections.id, into))
        .returning();
      if (!moving) return { row: updated, canceled: [] };
      await tx.delete(approvalRules).where(eq(approvalRules.connectionId, into));
      return { row: updated, canceled: await cancelApprovalsOn(tx, input.orgId, [into], input.actorId) };
    });
    if (!row) throw new Error("connection update returned nothing");
    // Out of the chat and the approvers' inboxes, as any canceled request (the apps hear it where pubsub is set).
    for (const a of canceled) {
      await publishApproval({ db: deps.db, pubsub: deps.pubsub }, a, "approval.decided").catch(() => {});
    }
    caches.connections.delete(`${input.orgId}:active`);
    caches.scopes.deletePrefix(`${input.orgId}:`);
    const replaced = target.composioAccountId;
    if (replaced && deps.composio && replaced !== input.composio?.accountId) {
      await forgetComposioAccount(deps.composio.client, replaced);
    }
    await recordAudit(deps.db, {
      orgId: input.orgId,
      actor: { type: "person", id: input.actorId },
      action: "connector.custom_reconnected",
      target: { type: "connector_connection", id: row.id },
      details: {
        serverUrl: serverUrlShown(input.serverUrl),
        ...(moving ? { from: serverUrlShown(target.serverUrl) } : {}),
        authType: input.authType,
        label: row.label,
        account: row.accountLabel,
        sameAccount: outcome === "same_account",
        ...(row.ownerUserId ? { personal: true } : {}),
      },
    });
    return { connection: row, outcome };
  }
  const service = input.label.trim().slice(0, 80) || new URL(input.serverUrl).hostname;
  for (let attempt = 0; ; attempt++) {
    try {
      const done = await deps.db.transaction(async (tx) => {
        // Two connects of one server at once: read under the lock, so only one of them is its first account, and
        // one that reached the same account as the other is that connection, not a second one.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`connector-accounts:${input.orgId}:${key}`}))`);
        await claimRole(deps, tx, input.orgId, agentId, input.secret);
        const live = await liveAccounts(tx, input.orgId, key, owner);
        const mine = live.filter((c) => c.agentId === agentId);
        const twin = account
          ? mine.find((c) => c.accountId === account.id)
          : input.authType === "none"
            ? mine[0]
            : null;
        if (twin) return { twin, row: null };
        // The service's name, not the account's: `stripe`, then `stripe_2`; a later account goes by the server's
        // oldest one, whatever it is called now.
        const base = live[0] ? prefixService(toolPrefixOfConnection(live[0])) : toolPrefixOf(service);
        // An agent's own connection goes by the agent, whatever account the server says it reached.
        const who = input.agentName ?? named ?? null;
        const label = await freeLabel(tx, input.orgId, who ? accountName(service, who) : service, owner);
        const toolPrefix = await freeToolPrefix(tx, input.orgId, base, deps.oauthApps);
        const [row] = await tx
          .insert(connectorConnections)
          .values({
            id,
            orgId: input.orgId,
            connector: `${CUSTOM_PREFIX}${id}`,
            label,
            toolPrefix,
            serverUrl: input.serverUrl,
            preset: preset?.address ? preset.id : null,
            ...credentials,
            createdByUserId: input.actorId,
            ownerUserId: owner,
            agentId,
          })
          .returning();
        if (!row) throw new Error("connection insert returned nothing");
        await recordAudit(tx, {
          orgId: input.orgId,
          actor: { type: "person", id: input.actorId },
          action: "connector.custom_connected",
          target: { type: "connector_connection", id: row.id },
          details: {
            serverUrl: serverUrlShown(input.serverUrl),
            authType: input.authType,
            label,
            account: named,
            everyAgent: !owner && !agentId && !input.initialAgentIds,
            ...(owner ? { personal: true } : {}),
            ...(agentId ? { agentId } : {}),
          },
        });
        await grantInitialAccess(tx, input.orgId, input.actorId, row, input.initialAgentIds);
        return { twin: null, row };
      });
      if (!done.row) {
        // Connected again from the start, it finds that connection and refreshes its sign-in.
        return account
          ? storeCustomConnection(deps, input)
          : { connection: done.twin, outcome: "same_account" as const };
      }
      caches.connections.delete(`${input.orgId}:active`);
      caches.scopes.deletePrefix(`${input.orgId}:`);
      // Product analytics: the app by its preset or Composio's service, never the address someone typed.
      await productEvent(deps.db, {
        orgId: input.orgId,
        userId: input.actorId,
        event: "connector_connected",
        props: {
          app: preset?.id ?? composioToolkitOf(input.serverUrl) ?? "custom",
          auth: input.composio ? "composio" : input.authType,
          personal: owner !== null,
        },
        first: { event: "first_connector_connected", is: firstIn.connector(input.orgId) },
      });
      return { connection: done.row, outcome };
    } catch (error) {
      // Another connect took the same tool prefix a moment ago: the next number is free.
      if (attempt < 2 && isUniqueViolation(error)) continue;
      throw error;
    }
  }
}

/**
 * An AWS role belongs to one agent in a workspace (ADR 0271): a 409 while another agent's live connection signs in by
 * it. The words name no agent. A sealed role this server can never open signs nobody in, so it holds none; one that
 * can't be read just now fails the connect, since whose role it is isn't known.
 */
async function requireFreeRole(deps: CustomDeps, db: Executor, orgId: string, agentId: string, roleArn: string) {
  const others = await db
    .select()
    .from(connectorConnections)
    .where(
      and(
        eq(connectorConnections.orgId, orgId),
        eq(connectorConnections.authType, AWS_ROLE),
        ne(connectorConnections.agentId, agentId),
        isNull(connectorConnections.revokedAt),
      ),
    );
  for (const c of others) {
    const secret = await openConnectionSecret(deps.keyWrappers, c).catch((error) => {
      if (error instanceof SealedValueError) return null;
      const why = error instanceof Error ? error.message : String(error);
      throw new Error(`Can't read which AWS role connection ${c.id} holds: ${why}`, { cause: error });
    });
    if (secret?.awsRole?.roleArn !== roleArn) continue;
    throw new ConflictError(
      "This AWS role is another agent's: give this agent its own, or disconnect it from the other agent first",
      "connector.role_other_agent",
    );
  }
}

/** `requireFreeRole` as the connection is stored, one connect of a role at a time, so two at once can't both take it. */
async function claimRole(
  deps: CustomDeps,
  tx: Executor,
  orgId: string,
  agentId: string | null,
  secret: ConnectionSecret | null,
) {
  if (!agentId || !secret?.awsRole) return;
  const { roleArn } = secret.awsRole;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`connector-role:${orgId}:${roleArn}`}))`);
  await requireFreeRole(deps, tx, orgId, agentId, roleArn);
}

/** One owner's live accounts of one server (`serverKey`) in a workspace, oldest first: the team's, or a person's. */
async function liveAccounts(db: Executor, orgId: string, key: string, owner: string | null) {
  const rows = await db
    .select()
    .from(connectorConnections)
    .where(
      and(
        eq(connectorConnections.orgId, orgId),
        like(connectorConnections.connector, `${CUSTOM_PREFIX}%`),
        isNull(connectorConnections.revokedAt),
        connectionsOf(owner),
      ),
    )
    .orderBy(asc(connectorConnections.createdAt));
  return rows.filter((c) => serverKey(c.serverUrl) === key);
}

/** Asks the provider which account a stored connection is (its own credentials) and keeps the answer. */
async function fillAccount(deps: CustomDeps, c: ConnectorConnection) {
  const spec = presetOf(c)?.account;
  const { connect } = deps;
  if (!spec || !connect) return null;
  return withConnectionHeaders(deps, c, async (headers) => {
    const session = await connect(c, headers);
    try {
      const account = await askAccount(session, spec);
      if (account) await keepAccount(deps.db, c, account);
      return account;
    } finally {
      await session.close().catch(() => {});
    }
  }).catch(() => null);
}

/** The provider's name for the account, refreshed; its id only when none was known (a sign-in never changes it). */
async function keepAccount(db: Database, c: ConnectorConnection, account: ProviderAccount) {
  // The connection is another account than the one its sign-in reaches now: that one's name isn't its name.
  if (c.accountId && c.accountId !== account.id) return;
  await db
    .update(connectorConnections)
    .set({ accountLabel: account.name, ...(c.accountId ? {} : { accountId: account.id }) })
    .where(eq(connectorConnections.id, c.id));
  caches.connections.delete(`${c.orgId}:active`);
}

/** What a server says of itself: its tools, name and instructions, and the account its sign-in reaches. */
async function readServer(deps: CustomDeps, c: ConnectorConnection) {
  const { connect } = deps;
  if (!connect) throw new Error("no MCP connect configured");
  const spec = presetOf(c)?.account;
  return withConnectionHeaders(deps, c, async (headers) => {
    const session = await connect(c, headers);
    try {
      const listed = await session.listTools();
      return {
        listed,
        info: session.serverInfo?.() ?? null,
        instructions: instructionsOf(session),
        account: listed.some((t) => t.name === spec?.tool) ? await askAccount(session, spec).catch(() => null) : null,
      };
    } finally {
      await session.close().catch(() => {});
    }
  });
}

/** The server couldn't be reached or its tools couldn't be listed; the reason is kept as the server's `toolsError`. */
export class ToolsUnreadable extends Error {}

/**
 * Lists the server's tools again: new ones come in working at their level
 * (`arrivalAccess`: approval when sensitive or a guess, ADR 0016 addendum of
 * 2026-12-09), gone ones are marked removed. Each gets a suggestion
 * (annotations, the verb, else the judge: its answers are kept per tool name and
 * asked again only when its description changed). A row stored with no level
 * (before levels came on arrival) takes one the same way. A tool that turns out
 * sensitive can't stay free: its read/write decision becomes approval. A level
 * nobody set by hand follows a stricter suggestion (a read that became a write);
 * no level ever gets looser here.
 */
export async function syncCustomTools(deps: CustomDeps, c: ConnectorConnection) {
  const preset = presetOf(c);
  const { listed, info, instructions, account } = await readServer(deps, c).catch(async (error: unknown) => {
    const reason = oneLine(error instanceof Error ? error.message : String(error), 200) || "failed";
    deps.log?.warn("custom connector tools unreadable", { orgId: c.orgId, connectionId: c.id, reason });
    // A connection marked to reconnect keeps its own reason, and one signed in again meanwhile has none: a Reconnect
    // changes `updatedAt`, a token refresh doesn't. In milliseconds, as `c` has it: the column keeps microseconds.
    await deps.db
      .update(connectorConnections)
      .set({ lastError: reason })
      .where(
        and(
          eq(connectorConnections.id, c.id),
          eq(connectorConnections.status, "active"),
          sql`date_trunc('milliseconds', ${connectorConnections.updatedAt}) = ${c.updatedAt.toISOString()}::timestamptz`,
        ),
      );
    throw new ToolsUnreadable(reason, { cause: error });
  });
  // A listing begun before the connection moved to another address (ADR 0271 §5) writes nothing of the old server.
  if (!(await stillAt(deps.db, c))) {
    throw new ValidationError("The connection moved to another address", "connector.address_changed");
  }
  if (account) await keepAccount(deps.db, c, account);
  const composio = composioServiceOf(c.serverUrl);
  if (!composio) await seedToolPins(deps.db, c, listed);
  const writeTools = composio
    ? composio.way.actions.filter((a) => POSTING_ACTIONS.has(a)).map((a) => composioToolName(composio.way, a))
    : [];
  const existing = await deps.db.select().from(customTools).where(eq(customTools.connectionId, c.id));
  const byName = new Map(existing.map((t) => [t.name, t]));
  const cached = new Map<string, ToolClass>();
  const said = new Map(listed.map((t) => [t.name, (t.description ?? "").slice(0, 2000)]));
  for (const t of existing) {
    // The judge read the description: its answer holds only for that text.
    if (said.get(t.name) !== t.description) continue;
    if (t.suggestionSource === "judge" && ACCESS.includes(t.suggestedAccess as ToolAccess)) {
      cached.set(t.name, {
        level: t.suggestedAccess as ToolAccess,
        source: "judge",
        reason: (t.suggestionReason as ReasonCode | null) ?? "unknown",
        sensitive: false,
      });
    }
  }
  const classes = await classifyTools(listed, {
    orgId: c.orgId,
    server: c.label,
    judge: deps.judge,
    readTools: preset?.readTools,
    writeTools,
    askTools: preset?.askTools,
    cached,
  });
  const seen = new Set<string>();
  for (const tool of listed) {
    seen.add(tool.name);
    const old = byName.get(tool.name);
    const description = (tool.description ?? "").slice(0, 2000);
    const cls =
      classes.get(tool.name) ?? classifyByRules(tool, preset?.readTools, writeTools, preset?.askTools) ?? UNKNOWN_CLASS;
    // Kept as sent, once it reads: whether its tools may be called so is asked on every use.
    const said = tool.meta?.[SESSIONS_META_KEY];
    const sessions = readDeclaration(said) ? said : null;
    const suggestion = {
      suggestedAccess: cls.level,
      suggestionSource: cls.source,
      suggestionReason: cls.reason,
      // A Composio action's hint is our own rule for it (its words, its entry's `ask`), which the tool source
      // enforces on every call, and Composio's meta tools run any action their input names: both stay locked.
      sensitive:
        cls.sensitive || (tool.destructiveHint === true && (composio !== null || COMPOSIO_META.has(tool.name))),
    };
    if (old) {
      const free = old.access === "read" || old.access === "write" ? old.access : null;
      const stricter = free && old.confirmedAt === null && ACCESS.indexOf(cls.level) > ACCESS.indexOf(free);
      // A warning the server did not send when the level was chosen asks again, unlocked: the admin may set it back.
      const warnedNow = tool.destructiveHint === true && old.destructiveHint !== true;
      // Stored before levels came on arrival and never saved: it takes one now, as a new tool would.
      const unset = !DECISIONS.includes(old.access as ToolDecision);
      await deps.db
        .update(customTools)
        .set({
          description,
          sessions,
          readOnlyHint: tool.readOnlyHint ?? null,
          destructiveHint: tool.destructiveHint ?? null,
          ...suggestion,
          ...(unset
            ? { access: arrivalAccess(cls, suggestion.sensitive) }
            : free && (suggestion.sensitive || warnedNow)
              ? { access: "approval" }
              : stricter
                ? { access: cls.level }
                : {}),
          removedAt: null,
        })
        .where(eq(customTools.id, old.id));
    } else {
      await deps.db.insert(customTools).values({
        orgId: c.orgId,
        connectionId: c.id,
        name: tool.name,
        description,
        sessions,
        readOnlyHint: tool.readOnlyHint ?? null,
        destructiveHint: tool.destructiveHint ?? null,
        ...suggestion,
        access: arrivalAccess(cls, suggestion.sensitive),
        label: humanize(tool.name).slice(0, 120),
      });
    }
  }
  const gone = existing.filter((t) => !seen.has(t.name) && !t.removedAt).map((t) => t.id);
  if (gone.length > 0) {
    await deps.db.update(customTools).set({ removedAt: new Date() }).where(inArray(customTools.id, gone));
  }
  await deps.db
    .update(connectorConnections)
    .set({
      updatedAt: new Date(),
      instructions,
      ...(c.status === "needs_reconnect" ? {} : { lastError: null }),
    })
    .where(eq(connectorConnections.id, c.id));
  caches.connections.delete(`${c.orgId}:active`);
  caches.connections.delete(toolsKey(c));
  await refreshServerIcon(deps, c, info).catch(() => {});
  deps.onConnected?.(c);
}

/** Whether the connection is still at the address `c` was read with (an agent's own may move: ADR 0271 §5). */
async function stillAt(db: Database, c: Pick<ConnectorConnection, "id" | "serverUrl">) {
  const [now] = await db
    .select({ serverUrl: connectorConnections.serverUrl })
    .from(connectorConnections)
    .where(eq(connectorConnections.id, c.id));
  return now?.serverUrl === c.serverUrl;
}

/** The server as stored now (a listing may have just changed its icon). */
async function serverView(db: Database, orgId: string, id: string) {
  return view(await loadCustom(db, orgId, id), await toolRows(db, [id]));
}

/**
 * The request headers an account's row names, read from its secret. A secret that can't be opened, or that holds none,
 * is refused in words a person can act on: going on without them would drop them unsaid.
 */
async function savedHeaders(deps: CustomDeps, c: ConnectorConnection) {
  const headers = (await openConnectionSecret(deps.keyWrappers, c).catch(() => null))?.headers;
  if (!headers) {
    throw new ValidationError(
      "The saved request headers couldn't be read: type them again, or remove them",
      "connector.headers_unreadable",
    );
  }
  return headers;
}

/**
 * Connects an https MCP server by URL (admins): a new account, or with `connectionId` a new sign-in for that one
 * ("Reconectar", same address only). With an API key: stored and connected. Without: if it answers openly,
 * connected; if it speaks MCP OAuth with dynamic registration, the authorize URL comes back; otherwise `needs_key`.
 * `headers` (ADR 0186) go with every request to the server, the key's `Authorization` on top; without a key the
 * server is asked with them, and one that answers is connected by them alone. Reconectar keeps the ones the account
 * has unless `headers` says otherwise (`[]` removes them), and is refused when it can't read them
 * (`connector.headers_unreadable`). They never go with a sign-in, here or at Composio.
 */
export async function connectCustomServer(
  deps: CustomDeps,
  actorId: string,
  orgId: string,
  input: {
    serverUrl: string;
    apiKey?: string;
    label?: string;
    returnTo?: string;
    connectionId?: string;
    headers?: RequestHeader[];
    /** The actor's own connection, which any member adds, instead of the team's (who manages connectors). */
    personal?: boolean;
    /** The agents a new account is for (every one when absent). Existing grants never change on a sign-in. */
    initialAgentIds?: string[];
    /** Its sign-in comes back through the person's desktop app (ADR 0299). */
    viaComputer?: boolean;
    /** The one-click server typed at an address of one's own (`McpPreset.address`): its preset's id. */
    preset?: string;
    /** An agent's own sign-in (OAuth client credentials, ADR 0270): the team's connection, on that agent alone. */
    client?: AgentClient;
    /** An agent's own sign-in by its AWS role (ADR 0271): the team's connection, on that agent alone. */
    awsRole?: AgentAwsRole;
  },
): Promise<CustomConnectStart> {
  const personal = input.personal === true;
  await requireConnect(deps.db, actorId, orgId, personal);
  if (input.initialAgentIds && input.connectionId) {
    throw new ValidationError("Select agents only for a new connection");
  }
  // Reconectar on an agent's own connection with nothing new typed: what it signed in with signs in again (ADR 0270).
  let again: AgentSignIn | null = null;
  if (input.connectionId && !input.client && !input.awsRole && !input.apiKey && !input.headers && !personal) {
    again = await storedSignIn(deps, orgId, input.connectionId);
  }
  const client = input.client ?? (again && "client" in again ? again.client : null);
  const awsRole = input.awsRole ?? (again && "awsRole" in again ? again.awsRole : null);
  if ((client || awsRole) && (personal || input.apiKey || input.headers?.length || (client && awsRole))) {
    throw new ValidationError(
      "An agent's own sign-in is the team's, with no key or request headers beside it",
      "connector.client_alone",
    );
  }
  // Checked before anything else is asked: neither the server nor AWS hears of a role that is no role (ADR 0271).
  const role = awsRole ? { agentId: awsRole.agentId, ...checkAwsRole(awsRole) } : null;
  const owner = personal ? actorId : null;
  const signInOnly = (serverUrl: string) =>
    new ValidationError("This service connects by signing in", "connector.oauth_only", {
      name: presetForServer(serverUrl)?.label ?? new URL(serverUrl).hostname,
    });
  const noSoftware = () =>
    new ValidationError("This server doesn't let software sign in", "connector.no_client_credentials");
  // Composio signs in as a person on its page: an agent can't sign in there as itself.
  if ((client || role) && composioToolkitOf(input.serverUrl.trim())) throw noSoftware();
  // A service through Composio signs in on Composio's page: its address is never fetched.
  if (composioToolkitOf(input.serverUrl.trim())) {
    if (input.headers?.length) throw signInOnly(input.serverUrl.trim());
    return beginComposioConnect(deps, actorId, orgId, { ...input, personal });
  }
  const url = await assertPublicHttpsUrl(input.serverUrl.trim(), deps.resolveHost, { localMcp: true });
  // Composio's address spelled another way is still Composio's: nothing is sent or kept there.
  if (composioToolkitTyped(url)) throw client || role ? noSoftware() : signInOnly(url.toString());
  const kind = role ? AWS_ROLE : client ? CLIENT_CREDENTIALS : undefined;
  // Checked before anyone signs in for nothing.
  const target = input.connectionId
    ? await reconnectTarget(
        deps.db,
        orgId,
        input.connectionId,
        url.toString(),
        owner,
        client?.agentId ?? role?.agentId ?? null,
        kind,
      )
    : null;
  // Reconectar asks at the account's own address, however it was typed again: what it keeps goes nowhere else. An
  // agent's own connection that changes its kind of sign-in goes to the address given with it (`movesTo`).
  const serverUrl = target && !movesTo(target, kind) ? target.serverUrl : url.toString();
  // Reconectar keeps the account's own preset; a one-click server typed at an address of one's own brings its own.
  const from = presetOf({ serverUrl, preset: target ? target.preset : input.preset });
  const kept = from?.address ? from.id : null;
  const label = input.label?.trim() || from?.label || url.hostname;
  if (role) {
    return connectAsRole(deps, actorId, orgId, { serverUrl, label, connectionId: input.connectionId, role });
  }
  if (client) {
    return connectAsAgent(deps, actorId, orgId, { serverUrl, label, connectionId: input.connectionId, client });
  }
  const apiKey = input.apiKey?.trim();
  // The account's own secret is opened only to carry its headers over; a list in the request replaces them unread.
  const saved = !input.headers && target?.headerNames?.length ? await savedHeaders(deps, target) : {};
  const typed = input.headers ?? Object.entries(saved).map(([name, value]) => ({ name, value }));
  const checked = checkRequestHeaders(typed, Boolean(apiKey));
  const headers = Object.keys(checked).length > 0 ? checked : undefined;
  const stored = async (authType: "api_key" | "none", secret: ConnectionSecret | null) => {
    const { connection, outcome } = await storeCustomConnection(deps, {
      orgId,
      actorId,
      serverUrl,
      label,
      authType,
      secret,
      connectionId: input.connectionId,
      initialAgentIds: input.initialAgentIds,
      owner,
      preset: kept,
    });
    await syncCustomTools(deps, connection).catch(() => {});
    return {
      status: "connected" as const,
      server: await serverView(deps.db, connection.orgId, connection.id),
      outcome,
    };
  };
  if (apiKey && apiKey.length < 8) throw new ValidationError("The key looks too short", "connector.key_too_short");
  // Its server takes no key, or the vendor's terms forbid asking for one: on the Cloud it signs in only (ADR 0107).
  const preset = (apiKey || headers) && from;
  if (preset && (preset.oauthOnly || (preset.cloudOAuthOnly && isAgentesCloud(deps.publicUrl)))) {
    throw signInOnly(serverUrl);
  }
  if (apiKey) return stored("api_key", { apiKey, ...(headers ? { headers } : {}) });
  const probe = await probeMcpServer(deps, serverUrl, secretHeaders({ headers }, serverUrl));
  // Headers a person typed are a secret of theirs, as a key is.
  if (probe.kind === "open") return headers ? stored("api_key", { headers }) : stored("none", null);
  if (probe.kind === "needs_key") return { status: "needs_key" };
  if (headers) {
    // A sign-in's token would replace them without a word.
    throw new ValidationError(
      "This server asks for a sign-in, which can't carry request headers",
      "connector.headers_with_sign_in",
    );
  }
  const started = beginMcpOAuth(deps, actorId, orgId, {
    connector: "custom",
    serverUrl,
    preset: kept,
    label,
    resource: probe.resource,
    issuer: probe.issuer,
    scopes: probe.scopes,
    returnTo: input.returnTo,
    connectionId: input.connectionId,
    initialAgentIds: input.initialAgentIds,
    viaComputer: input.viaComputer,
    personal,
  });
  if (!probe.optional) return started;
  // It also lets in without a sign-in: one it can't start connects it as it answered.
  const signIn = await started.catch((error) => {
    if (error instanceof ValidationError) return null;
    throw error;
  });
  return signIn?.status === "oauth" ? signIn : stored("none", null);
}

/** What an agent's own connection signs in with, as given for it then; null for any other connection. */
async function storedSignIn(deps: CustomDeps, orgId: string, connectionId: string): Promise<AgentSignIn | null> {
  const c = await loadCustom(deps.db, orgId, connectionId).catch(() => null);
  if (!c?.agentId || !signsInAsAgent(c) || c.ownerUserId) return null;
  const secret = await openConnectionSecret(deps.keyWrappers, c).catch(() => null);
  if (c.authType === AWS_ROLE) {
    if (secret?.awsRole) return { awsRole: { agentId: c.agentId, ...secret.awsRole } };
    // Its sealed sign-in can't be opened (a key no longer configured): typed again, never read as no agent's.
    throw new ValidationError("Type the agent's role again", "connector.role_again");
  }
  const client = secret?.client;
  if (!client) throw new ValidationError("Type the client's secret again", "connector.client_secret");
  return {
    client: {
      agentId: c.agentId,
      clientId: client.id,
      clientSecret: client.secret,
      ...(client.scope ? { scopes: client.scope } : {}),
    },
  };
}

/**
 * The agent an own connection is made for: one the actor manages, since the connection is granted to it whole (as
 * `setAgentScopes` asks: ADR 0085 addendum of 2026-11-17).
 */
async function ownAgent(db: Database, actorId: string, orgId: string, agentId: string) {
  const agent = await getAgent(db, orgId, agentId);
  if (!agent || agent.archivedAt) throw new NotFoundError("Agent not found", "agent.not_found");
  await requireAgentManager(db, actorId, orgId, agent.id);
  return agent;
}

/** An agent's own sign-in kept on its connection: a client (ADR 0270) or a role (ADR 0271). */
type AgentSignIn = { client: AgentClient } | { awsRole: AgentAwsRole };

/** What an admin sends for an agent's sign-in by its AWS role (ADR 0271): the agent, its role, its token's audience. */
export interface AgentAwsRole {
  agentId: string;
  roleArn: string;
  audience: string;
}

/**
 * Connects a server by address as one agent by its AWS role (ADR 0271): this server becomes the role, naming it, and
 * STS signs a short token for the one audience; a first token is fetched before anything is kept, so a role that
 * refuses this server is a 400 `connector.role_refused` and nothing is stored. The role is sealed in the connection's
 * secret and never returned, its token held in this process's memory alone (addendum of 2026-12-03); the connection is granted to that agent alone. With `connectionId`,
 * that agent's connection takes the role in place, also one that signed in with a client (its client is erased).
 */
async function connectAsRole(
  deps: CustomDeps,
  actorId: string,
  orgId: string,
  input: {
    serverUrl: string;
    label: string;
    connectionId?: string;
    role: AgentAwsRole;
  },
): Promise<CustomConnectStart> {
  const agent = await ownAgent(deps.db, actorId, orgId, input.role.agentId);
  const role = { roleArn: input.role.roleArn, audience: input.role.audience };
  // Before AWS is asked: the role's token would go to the address given here.
  await requireFreeRole(deps, deps.db, orgId, agent.id, role.roleArn);
  const token = await awsRoleToken(deps, role, orgId, new Date(), true).catch((error) => {
    if (error instanceof AwsRoleRefused) {
      throw new ValidationError("AWS refused this server the agent's role", "connector.role_refused");
    }
    if (error instanceof AwsRoleUnavailable) throw new ValidationError(error.message, "connector.role_unavailable");
    throw error;
  });
  // The server at the address takes the token before anything is kept or moved: a wrong address or audience is said
  // now, never found after a move took away what was given for the old server.
  const signInHeaders = secretHeaders({ accessToken: token.accessToken }, input.serverUrl);
  const probe = await probeMcpServer(deps, input.serverUrl, signInHeaders).catch((error) => {
    if (error instanceof ValidationError && error.code === "connector.oauth_discovery") return null;
    throw error;
  });
  if (probe?.kind !== "open") {
    throw new ValidationError(
      "The server didn't take the role's token: check its address and audience",
      "connector.role_not_taken",
    );
  }
  const { connection, outcome } = await storeCustomConnection(deps, {
    orgId,
    actorId,
    serverUrl: input.serverUrl,
    // The service and the agent: "Gateway (CFO)", as an agent's own client's connection is named.
    label: input.label,
    agentName: agent.name,
    authType: AWS_ROLE,
    secret: { awsRole: role },
    signInHeaders,
    tokenExpiresAt: null,
    resource: null,
    connectionId: input.connectionId,
    agentId: agent.id,
  });
  await syncCustomTools(deps, connection).catch(() => {});
  return { status: "connected", server: await serverView(deps.db, connection.orgId, connection.id), outcome };
}

/** What an admin types for an agent's own sign-in: the client it signs in as, and the agent. */
export interface AgentClient {
  agentId: string;
  clientId: string;
  clientSecret: string;
  /** Scopes to ask for, separated by spaces; none: the server's default for the client. */
  scopes?: string;
}

/**
 * Connects a server by address as one agent (ADR 0270): the server's OAuth metadata names the token endpoint, which
 * must offer client credentials (RFC 6749 §4.4); a first token is fetched before anything is kept, so a wrong client
 * is a 400 `connector.client_refused` and nothing is stored. The client is sealed in the connection's secret and never
 * returned; the connection is granted to that agent alone. With `connectionId`, that agent's connection takes the new
 * client in place.
 */
async function connectAsAgent(
  deps: CustomDeps,
  actorId: string,
  orgId: string,
  input: { serverUrl: string; label: string; connectionId?: string; client: AgentClient },
): Promise<CustomConnectStart> {
  const agent = await ownAgent(deps.db, actorId, orgId, input.client.agentId);
  const clientId = input.client.clientId.trim();
  if (!CLIENT_ID.test(clientId)) throw new ValidationError("Check the client ID", "connector.oauth_client_id");
  const clientSecret = input.client.clientSecret.trim();
  if (!clientSecret) throw new ValidationError("Type the client secret", "connector.client_secret");
  // Separated by spaces, as OAuth lists scopes (RFC 6749 §3.3): a comma may be part of one.
  const scope = input.client.scopes?.split(/\s+/).filter(Boolean).join(" ") || undefined;
  const noSoftware = () =>
    new ValidationError("This server doesn't let software sign in", "connector.no_client_credentials");
  const probe = await probeMcpServer(deps, input.serverUrl);
  // A server that names no authorization server may still keep its metadata at its own origin (the MCP spec's
  // fallback); one that answers with no sign-in at all has nothing an agent could sign in to.
  if (probe.kind === "open") throw noSoftware();
  const issuer = probe.kind === "oauth" ? probe.issuer : new URL(input.serverUrl).origin;
  const meta = await tokenEndpointMetadata(deps, issuer);
  if (!meta) {
    if (probe.kind === "oauth") throw discoveryFailed(probe.issuer);
    throw noSoftware();
  }
  const resource = probe.kind === "oauth" ? probe.resource : canonicalResource(input.serverUrl);
  const grants = meta.grant_types_supported;
  if (Array.isArray(grants) && !grants.includes("client_credentials")) throw noSoftware();
  // HTTP Basic, which every token endpoint takes (RFC 6749 §2.3.1), unless its metadata lists only the form; one that
  // lists neither (a signed assertion, `private_key_jwt`) takes no secret.
  const listed = meta.token_endpoint_auth_methods_supported;
  if (
    Array.isArray(listed) &&
    listed.length > 0 &&
    !listed.includes("client_secret_basic") &&
    !listed.includes("client_secret_post")
  ) {
    throw noSoftware();
  }
  const auth =
    Array.isArray(listed) && listed.includes("client_secret_post") && !listed.includes("client_secret_basic")
      ? "client_secret_post"
      : "client_secret_basic";
  const client: SoftwareClient = {
    id: clientId,
    secret: clientSecret,
    tokenEndpoint: meta.token_endpoint,
    auth,
    ...(scope ? { scope } : {}),
  };
  const at = deps.now?.() ?? new Date();
  const token = await softwareToken(deps, client, resource).catch((error) => {
    if (error instanceof TokenRefused && clientRefused(error.oauthError)) {
      throw new ValidationError("The server refused this client: check its ID and secret", "connector.client_refused");
    }
    if (error instanceof TokenRefused && error.oauthError === "unauthorized_client") throw noSoftware();
    if (error instanceof TokenRefused && error.oauthError === "invalid_scope") {
      throw new ValidationError("The server refused the scopes asked for", "connector.client_scope");
    }
    throw error;
  });
  const { connection, outcome } = await storeCustomConnection(deps, {
    orgId,
    actorId,
    serverUrl: input.serverUrl,
    // The service and the agent: "Gateway (CFO)"; its tools go by the service's name, as a second account's do.
    label: input.label,
    agentName: agent.name,
    authType: CLIENT_CREDENTIALS,
    secret: { accessToken: token.accessToken, client },
    tokenExpiresAt: token.expiresIn ? new Date(at.getTime() + token.expiresIn * 1000) : null,
    resource,
    connectionId: input.connectionId,
    agentId: agent.id,
  });
  await syncCustomTools(deps, connection).catch(() => {});
  return { status: "connected", server: await serverView(deps.db, connection.orgId, connection.id), outcome };
}

/**
 * Starts an MCP-native OAuth authorization: authorization server metadata, a client (DCR or our CIMD document,
 * ADR 0297), state + PKCE S256 + `resource`. `needs_key` when the server can't do it, with `not_approved` when it only
 * registers clients it approved; `connector.oauth_discovery` when its metadata can't be read. A vendor that sends
 * sign-ins back only to apps on a person's computer (`computerReturn`), or a sign-in the person asked to take that way,
 * returns through the desktop app (ADR 0299): `via: "computer"`, announced to their desktop apps; such a vendor that
 * takes neither our https callback nor the desktop app's address is `connector.closed_to_gateways`, and so is a vendor
 * that lists the AI apps it lets in (`closedToGateways`), unless the person asked to try the computer.
 */
export async function beginMcpOAuth(
  deps: McpOAuthDeps,
  actorId: string,
  orgId: string,
  input: {
    connector: string;
    serverUrl: string;
    label?: string;
    resource: string;
    issuer: string;
    scopes: string[];
    returnTo?: string;
    /** "Reconectar": the connection whose sign-in this replaces. */
    connectionId?: string;
    /** The connection it makes is the actor's own. */
    personal?: boolean;
    initialAgentIds?: string[];
    /** The person asked to sign in through the computer (the server refused our return address, they said). */
    viaComputer?: boolean;
    /** A one-click server at an address of one's own: the preset the connection keeps. */
    preset?: string | null;
  },
): Promise<Exclude<CustomConnectStart, { status: "connected" }>> {
  const from = presetOf(input);
  // A vendor that lets in only the apps it listed and apps on a person's computer: through the desktop app.
  const listed = closedToGateways(input.serverUrl, input.issuer);
  if (listed && input.viaComputer !== true) {
    // Said here, before the person lands on the vendor's own error page.
    throw new ValidationError(`${listed.label} lets in only the AI apps it lists`, "connector.closed_to_gateways", {
      name: listed.label,
    });
  }
  const computer =
    computerReturn(input.serverUrl, input.issuer) ??
    (listed ? { label: listed.label, loopback: "127.0.0.1" as const } : null);
  const wantsRelay = input.viaComputer === true || computer !== null;
  const meta = await authServerMetadata(deps, input.issuer);
  if (!meta) throw discoveryFailed(input.issuer);
  // Worked out again each time: a client still in use keeps the scope it was registered with, maybe without
  // offline_access.
  const asked = oauthScope(meta, [...(from?.scopes ?? input.scopes)]);
  const https = oauthRedirectUri(deps.publicUrl);
  // Started at the server's loopback origin (ADR 0265 §5): back there when its client was registered with it, since
  // this computer's own browser may not reach `PUBLIC_URL`; else `PUBLIC_URL`'s, as everywhere else.
  const loopback = deps.atLoopback && deps.loopbackUrl ? oauthRedirectUri(deps.loopbackUrl) : null;
  // Where this sign-in may come back to this server: a client that lists none of them was registered for another
  // address of it (`PUBLIC_URL` changed) and is never sent one it doesn't know.
  const returns = loopback ? [loopback, https] : [https];
  const client = await ensureOAuthClient(deps, orgId, input.issuer, meta, {
    redirectUris: oauthRedirectUris(deps),
    returns,
    scope: asked,
    preferCimd: !wantsRelay && from?.prefersCimd === true,
    relay: wantsRelay,
  });
  const name = computer?.label ?? input.label ?? new URL(input.serverUrl).hostname;
  // Said here, before the person lands on the vendor's own error page: neither way in works for that vendor yet.
  const closed = () =>
    new ValidationError(`${name} lets in neither this server nor the desktop app`, "connector.closed_to_gateways", {
      name,
    });
  if (client && "notApproved" in client) {
    if (computer) throw closed();
    return {
      status: "needs_key",
      reason: "not_approved",
      ...(client.detail ? { detail: client.detail } : {}),
      ...(client.cimdUnreachable ? { cimdUnreachable: true } : {}),
    };
  }
  if (!client) return { status: "needs_key" };
  const registered = client.redirectUris ?? [];
  // An admin's own app returns where they registered it. A client that lists none of this sign-in's returns (its
  // server refused our https callback, or it was registered for this server's old address and nobody registers
  // anew now) returns only through the desktop app, whoever asks.
  const relay =
    !client.providedByPerson &&
    (wantsRelay || (registered.length > 0 && !returns.some((uri) => registered.includes(uri))));
  // The spelling of this computer's address the vendor takes, else the other one it was registered with.
  const preferred = relayRedirectUri(computer?.loopback);
  const relayUri = relay ? (registered.includes(preferred) ? preferred : registered.find(isRelayRedirect)) : undefined;
  if (relay && !relayUri) {
    // A client in use from before it listed the desktop app's addresses: never registered again (refresh tokens).
    if (computer) throw closed();
    return { status: "needs_key", reason: "not_approved" };
  }
  const redirectUri =
    relayUri ?? (!client.providedByPerson && loopback && registered.includes(loopback) ? loopback : https);
  // An admin's own app asks for the scopes they typed, when they typed any.
  const scope = (client.providedByPerson && client.scope) || asked;
  const state = randomToken(32);
  const verifier = randomToken(48);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const wrapper = deps.keyWrappers[0];
  if (!wrapper) throw new Error("no key wrapper");
  const id = crypto.randomUUID();
  const sealed = await sealSecret(wrapper, verifier, stateAad(orgId, id));
  const expiresAt = new Date((deps.now?.() ?? new Date()).getTime() + OAUTH_STATE_TTL_MS);
  const wanted = oauthReturnTo(input.returnTo);
  // A web page's sign-in through the computer opens in a tab of its own, which lands on a page that only says how it
  // ended: the page that started it stays and hears it (`connector.relay.done`).
  const returnTo = relayUri && wanted.startsWith("/") ? RELAY_TAB_RETURN : wanted;
  await deps.db.insert(oauthStates).values({
    id,
    orgId,
    connector: input.connector,
    userId: actorId,
    stateHash: sha256(state),
    verifierCiphertext: sealed.ciphertext,
    wrappedDataKey: sealed.wrappedDataKey,
    kekId: sealed.kekId,
    serverUrl: input.serverUrl,
    returnTo,
    oauthClientId: client.id,
    resource: input.resource,
    label: input.label ?? null,
    connectionId: input.connectionId ?? null,
    preset: input.preset ?? null,
    personal: input.personal === true,
    initialAgentIds: input.initialAgentIds,
    redirectUri: redirectUri === https ? null : redirectUri,
    issuer: expectedIssuer(input.issuer, meta),
    issuerRequired: meta.authorization_response_iss_parameter_supported === true,
    expiresAt,
  });
  const url = new URL(client.authorizationEndpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", client.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("resource", input.resource);
  if (scope) url.searchParams.set("scope", scope);
  if (!relayUri) return { status: "oauth", authorizeUrl: url.toString() };
  // The person's desktop apps listen for this state's return (only its hash: the app forwards nothing else).
  await publishPersonEvent(deps.pubsub, actorId, {
    type: "connector.relay.arm",
    pendingId: id,
    stateHash: sha256(state),
    expiresAt: expiresAt.toISOString(),
    name,
  });
  return { status: "oauth", authorizeUrl: url.toString(), via: "computer", pendingId: id };
}

/** Lists the tools again (admins). */
export async function refreshCustomServer(deps: CustomDeps, actorId: string, orgId: string, id: string) {
  await connectionFor(deps.db, actorId, orgId, id, "change");
  const c = await loadCustom(deps.db, orgId, id);
  // A server that can't be read comes back with `toolsError`, for the apps to say why and offer to try again.
  await syncCustomTools(deps, c).catch((error) => {
    if (!(error instanceof ToolsUnreadable)) throw error;
  });
  return serverView(deps.db, c.orgId, c.id);
}

/** A person's decision on one tool. `confirmed: false` = the suggestion applies, but it still waits for a decision. */
export interface ToolDecisionInput {
  name: string;
  access: ToolDecision;
  label: string;
  confirmed?: boolean;
}

/**
 * Saves the label and each tool's level (admins): one tool or all of them (the
 * phone saves each change at once). `approval` tools always ask a person; `off`
 * tools are never offered. Sensitive tools may only ask for approval or be off. `useInstructions`, when given: whether
 * agents get the server's own instructions (left as it is otherwise).
 */
export async function saveCustomTools(
  deps: CustomDeps,
  actorId: string,
  orgId: string,
  id: string,
  input: { label: string; tools: ToolDecisionInput[]; useInstructions?: boolean },
) {
  await connectionFor(deps.db, actorId, orgId, id, "change");
  const c = await loadCustom(deps.db, orgId, id);
  const known = new Map((await toolRows(deps.db, [c.id])).map((t) => [t.name, t]));
  for (const t of input.tools) {
    if (!DECISIONS.includes(t.access)) throw new ValidationError(`Invalid access for ${t.name}`);
    const row = known.get(t.name);
    if (!row) throw new ValidationError(`Unknown tool ${t.name}`);
    if (row.sensitive && (t.access === "read" || t.access === "write")) {
      throw new ValidationError(
        `${t.name} is sensitive: it can only ask for approval or be off`,
        "connector.sensitive_tool",
        { tool: t.name },
      );
    }
  }
  const now = new Date();
  // Only when the request says: a save that leaves it out never writes back what this one read.
  const switched = input.useInstructions === undefined ? {} : { useInstructions: input.useInstructions };
  await deps.db.transaction(async (tx) => {
    const asked = input.label.trim();
    const label = asked && asked !== c.label ? await checkLabel(tx, orgId, asked, c) : c.label;
    for (const t of input.tools) {
      const row = known.get(t.name);
      if (!row) continue;
      await tx
        .update(customTools)
        .set({
          access: t.access,
          label: t.label.trim().slice(0, 120) || row.label,
          ...(t.confirmed === false ? {} : { confirmedAt: row.confirmedAt ?? now }),
        })
        .where(eq(customTools.id, row.id));
    }
    await tx
      .update(connectorConnections)
      .set({ label, ...switched, reviewedAt: now, updatedAt: now })
      .where(eq(connectorConnections.id, c.id));
    await recordAudit(tx, {
      orgId,
      actor: { type: "person", id: actorId },
      action: "connector.custom_tools_classified",
      target: { type: "connector_connection", id: c.id },
      details: {
        tools: input.tools.map((t) => ({ name: t.name, access: t.access })),
        ...(input.useInstructions !== undefined && input.useInstructions !== c.useInstructions ? switched : {}),
        ...(c.ownerUserId ? { label: auditLabel({ ...c, label }), personalOf: c.ownerUserId } : {}),
      },
    });
  });
  caches.connections.delete(`${orgId}:active`);
  caches.connections.delete(toolsKey(c));
  caches.scopes.deletePrefix(`${orgId}:`);
  // A tool that no longer asks frees the requests of it still waiting: their runs call it again (`releaseUnasked`).
  const freed = input.tools
    .filter((t) => known.get(t.name)?.access === "approval" && (t.access === "read" || t.access === "write"))
    .map((t) => t.name);
  // The names the agent called them by: the prefix as it was before this rename.
  await releaseUnasked(deps, actorId, orgId, { connectionId: c.id, prefix: toolPrefixOfConnection(c), tools: freed });
  deps.onConnected?.(c);
  return serverView(deps.db, orgId, id);
}

/**
 * Classified, still-listed tools of a custom connection (the tool source exposes only these), read for every run's
 * tool list: kept as `caches.connections`' `orgId:tools:id`, forgotten by a listing that stores new tools
 * (`syncCustomTools`) and by an admin's classification (`saveCustomTools`).
 */
export async function classifiedTools(db: Database, connection: { id: string; orgId: string }) {
  const rows = (await caches.connections.getOrLoad(toolsKey(connection), () =>
    toolRows(db, [connection.id]),
  )) as ToolRow[];
  return rows.filter((t) => ACCESS.includes(t.access as ToolAccess));
}

const toolsKey = (c: { id: string; orgId: string }) => `${c.orgId}:tools:${c.id}`;

/**
 * Applies our suggestion to every tool with no level yet (admins), in one call:
 * since tools come in with a level (ADR 0016 addendum of 2026-12-09) only rows
 * stored before that and not listed since. Returns the server and the agents that
 * don't have access to it yet, so the app can offer to grant it.
 */
export async function acceptCustomSuggestion(deps: CustomDeps, actorId: string, orgId: string, id: string) {
  await connectionFor(deps.db, actorId, orgId, id, "change");
  const c = await loadCustom(deps.db, orgId, id);
  const rows = await toolRows(deps.db, [c.id]);
  const tools = rows.map((t): ToolDecisionInput => {
    let access = (
      DECISIONS.includes(t.access as ToolDecision)
        ? t.access
        : ACCESS.includes(t.suggestedAccess as ToolAccess)
          ? t.suggestedAccess
          : suggestAccess(t)
    ) as ToolDecision;
    if (t.sensitive && (access === "read" || access === "write")) access = "approval";
    // Accepting applies the suggestion; a guessed tool stays marked new until a person picks its level.
    return { name: t.name, access, label: t.label, confirmed: false };
  });
  const server = await saveCustomTools(deps, actorId, orgId, id, { label: c.label, tools });
  const grants = await deps.db
    .select({ agentId: agentScopes.agentId, scope: agentScopes.scope, connectionId: agentScopes.connectionId })
    .from(agentScopes)
    .where(eq(agentScopes.orgId, orgId));
  const withAccess = new Set(
    grants
      // "All tools" never covers someone's personal connection, nor an agent's own (ADR 0270).
      .filter(
        (g) =>
          (g.scope === "*" && !c.ownerUserId && !c.agentId) ||
          (g.connectionId === c.id && g.scope !== "" && !g.scope.startsWith("deny:")),
      )
      .map((g) => g.agentId),
  );
  const agentRows = await deps.db
    .select({ id: agents.id, name: agents.name, handle: agents.handle })
    .from(agents)
    .where(
      and(
        eq(agents.orgId, orgId),
        isNull(agents.archivedAt),
        // A personal connection goes on for its person's own agents; an agent's own, on that agent alone.
        c.ownerUserId ? eq(agents.ownerUserId, c.ownerUserId) : undefined,
        c.agentId ? eq(agents.id, c.agentId) : undefined,
      ),
    );
  return {
    server,
    agentsWithoutAccess: agentRows.filter((a) => !withAccess.has(a.id)),
    /** Body for `PUT …/agents/{id}/access` that adds this server whole (merge with the agent's current access). */
    suggestedGrant: { connectors: { [c.id]: true } },
  };
}
