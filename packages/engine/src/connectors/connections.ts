import { createHash } from "node:crypto";
import type { KeyWrapper, PubSub } from "@agenteschat/adapters";
import { AwsRoleRefused, type AwsRoleTokens } from "@agenteschat/adapters/aws-role";
import {
  and,
  asc,
  type Database,
  type Executor,
  eq,
  inArray,
  isNull,
  lt,
  ne,
  notInArray,
  or,
  schema,
  sql,
} from "@agenteschat/db";
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { reachableFromInternet } from "../apps/urls";
import { managesAgent, REACH_COLUMNS } from "../audience";
import { type AuditEntry, recordAudit } from "../audit";
import { caches } from "../cache";
import { openSecret, randomToken, sealSecret, sha256 } from "../crypto";
import { ConflictError, ForbiddenError, MisconfiguredError, NotFoundError, ValidationError } from "../errors";
import { publishPersonEvent } from "../events";
import { forgetInstallationTokens } from "../git/github-app";
import { gitHostOf, tokenOfSecret } from "../git/hosts";
import { assertPublicHttpsUrl, outboundFetch, type ResolveHost } from "../net-guard";
import { can, getMembership, requireChangePermission, requirePermission } from "../organizations";
import { enqueue } from "../outbox";
import { firstIn, productEvent } from "../product-events";
import { ALL_TOOLS, BUILTIN_SCOPES, CONNECTOR_ALL, grantScopes, NOT_IN_ALL } from "../tools/scopes";
import { type AwsRole, awsRoleToken, dropAwsRoleToken } from "./aws-role";
import { CONNECTOR_CATALOG, type ConnectorDefinition } from "./catalog";
import {
  abandonComposioOAuth,
  type ComposioConnectors,
  completeComposioOAuth,
  forgetComposioAccount,
} from "./composio";
import { carryConnectCards } from "./connect-cards";
import { beginMcpOAuth, isCustom, storeCustomConnection } from "./custom";
import { offersCatalog } from "./listing";
import type { McpConnect } from "./mcp";
import { NATIVE_SERVICES } from "./native/services";
import { NativeError } from "./native/types";
import {
  clientAuth,
  clientSecretAuth,
  connectorClientUrl,
  getOAuthClient,
  type McpOAuthDeps,
  probeMcpServer,
} from "./oauth-mcp";
import {
  DESKTOP_OAUTH_RETURN,
  isDesktopReturn,
  isRelayRedirect,
  oauthReturnTo,
  RELAY_REDIRECT_URIS,
} from "./oauth-return";
import { isOwnGitAccount } from "./own-github";
import {
  auditLabel,
  connectionFor,
  connectionsOf,
  othersLabel,
  othersPersonal,
  requireConnect,
  seenBy,
} from "./personal";
import { presetForServer } from "./presets";
import { dropConnection } from "./revoke";
import { activeConnection, activeService } from "./transport";

const { connectorConnections, oauthStates, agentScopes, agents, approvalRules, githubAppInstallations } = schema;

export type ConnectorConnection = typeof connectorConnections.$inferSelect;

/** What connecting did: a new account, a new sign-in for one ("Reconectar"), or the same account again. */
export type ConnectOutcome = "connected" | "reconnected" | "same_account";

/** A label as tool names start with it: `Stripe` → `stripe`, `Ads Brasil!` → `ads_brasil`. */
export const toolPrefixOf = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 24) || "mcp";

/** The service a connection's tools are named after: its prefix without a later account's number (`stripe_2`). */
export const prefixService = (toolPrefix: string) => toolPrefix.replace(/_\d+$/, "");

/**
 * What a connection's tool names start with. A row the previous version stored while this one deployed has none:
 * its tools keep the names that version gave them, a catalog connector's id or a server's label as a slug.
 */
export const toolPrefixOfConnection = (c: Pick<ConnectorConnection, "connector" | "label" | "toolPrefix">) =>
  c.toolPrefix ?? (isCustom(c) ? toolPrefixOf(c.label) : c.connector);

/** The same for a connector of our own: `meta-ads_…` would read as two words to the model, so underscores only. */
export const nativeToolPrefix = (c: Parameters<typeof toolPrefixOfConnection>[0]) =>
  toolPrefixOfConnection(c).replace(/-/g, "_");

/**
 * The first of `base`, `base_2`, `base_3`… that no live connection of the workspace starts its tools with. The id of a
 * catalog connector this server offers is kept for it (`own`: that connector's own connection), so tool names never
 * collide; one it doesn't offer (Linear without its OAuth app) is free for the one-click server standing in for it.
 */
export async function freeToolPrefix(tx: Executor, orgId: string, base: string, oauthApps?: OAuthApps, own?: string) {
  const rows = await tx
    .select({
      connector: connectorConnections.connector,
      label: connectorConnections.label,
      toolPrefix: connectorConnections.toolPrefix,
    })
    .from(connectorConnections)
    // The prefix index covers every active connection, including a paired app's reserved prefix.
    .where(activeConnection(orgId));
  const kept = Object.keys(CONNECTOR_CATALOG).filter((id) => id !== own && offersCatalog(id, oauthApps));
  const taken = new Set([...rows.map(toolPrefixOfConnection), ...kept]);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

/** The names in use beside a connection of `owner`: the team's, and that person's own (never another person's). */
async function labelsTaken(tx: Executor, orgId: string, owner: string | null, exceptId?: string) {
  const rows = await tx
    .select({ id: connectorConnections.id, label: connectorConnections.label })
    .from(connectorConnections)
    .where(and(activeService(orgId), owner ? seenBy(owner) : connectionsOf(null)));
  return new Set(rows.filter((r) => r.id !== exceptId).map((r) => r.label.toLowerCase()));
}

/** `base`, else `base 2`, `base 3`…: a name no other connection `owner` sees has (`labelsTaken`). */
export async function freeLabel(tx: Executor, orgId: string, base: string, owner: string | null) {
  const taken = await labelsTaken(tx, orgId, owner);
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

/** A connection's name: 1 to 80 characters, and no other connection its owner sees has it (409). */
export async function checkLabel(
  tx: Executor,
  orgId: string,
  label: string,
  connection: Pick<ConnectorConnection, "id" | "ownerUserId">,
) {
  const name = label.trim();
  if (name.length < 1 || name.length > 80) {
    throw new ValidationError("The name must have 1 to 80 characters", "connector.label_invalid");
  }
  if ((await labelsTaken(tx, orgId, connection.ownerUserId, connection.id)).has(name.toLowerCase())) {
    throw new ConflictError("Another connector already has this name", "connector.label_taken");
  }
  return name;
}

/**
 * What a stored secret sends to its own server, and nowhere else (ADR 0186): the headers a person typed, then the
 * key's or the sign-in's `authorization` on top. Names go in lower case, as HTTP reads them, so a typed
 * `Authorization` never travels beside ours.
 */
export function secretHeaders(secret: ConnectionSecret, serverUrl: string): Record<string, string> {
  const sent = new Map<string, string>();
  for (const [name, value] of Object.entries(secret.headers ?? {})) sent.set(name.toLowerCase(), value);
  const scheme = presetForServer(serverUrl)?.keyScheme ?? "Bearer";
  if (secret.apiKey) sent.set("authorization", `${scheme} ${secret.apiKey}`);
  else if (secret.accessToken) sent.set("authorization", `Bearer ${secret.accessToken}`);
  return Object.fromEntries(sent);
}

/**
 * A new connection is no agent's until a person gives it to one: it goes at "Ler e escrever" (`connector:*`) to the
 * `initialAgentIds` whoever connects names, and to nobody when none are named. An agent's own connection (ADR 0270) is
 * that agent's alone. Sensitive tools still ask a person on every call, whatever the grant. Whoever connects for the
 * team gives it only to agents they manage, as `setAgentAccess` holds; each agent's grant is an `agent.access_changed`
 * audit row. Always intersect the selection with the live org and ownership check. Runs in the caller's transaction,
 * which clears the org's scope cache once it commits.
 */
export async function grantInitialAccess(
  tx: Executor,
  orgId: string,
  actorId: string,
  connection: Pick<ConnectorConnection, "id" | "label"> &
    Partial<Pick<ConnectorConnection, "ownerUserId" | "accountLabel" | "agentId">>,
  initialAgentIds?: string[] | null,
) {
  const owner = connection.ownerUserId ?? null;
  const only = connection.agentId ?? null;
  const picked = only ? [only] : (initialAgentIds ?? []);
  const found = await tx
    .select({ id: agents.id, ...REACH_COLUMNS })
    .from(agents)
    .where(
      and(
        eq(agents.orgId, orgId),
        isNull(agents.archivedAt),
        owner ? and(eq(agents.ownerUserId, owner), isNull(agents.deletedAt)) : undefined,
        inArray(agents.id, picked),
      ),
    );
  const membership = owner || only ? null : await getMembership(tx, actorId, orgId);
  const recipients = owner || only ? found : found.filter((a) => managesAgent(a, actorId, membership));
  if (!owner && !only)
    await spellOutAllTools(
      tx,
      orgId,
      actorId,
      connection,
      recipients.map((a) => a.id),
    );
  if (recipients.length === 0) return;
  await tx.insert(agentScopes).values(
    recipients.map((a) => ({
      orgId,
      agentId: a.id,
      connectionId: connection.id,
      scope: CONNECTOR_ALL,
      grantedByUserId: actorId,
    })),
  );
  for (const a of recipients) {
    await recordAudit(tx, {
      orgId,
      actor: { type: "person", id: actorId },
      action: "agent.access_changed",
      target: { type: "agent", id: a.id },
      details: {
        connectionId: connection.id,
        label: auditLabel({ ownerUserId: null, accountLabel: null, ...connection }),
        level: "write",
        ...(owner ? { personal: true } : {}),
      },
    });
  }
}

/**
 * "Every tool" (`*`) reaches the team's later connections too, so an agent left out of a new one would have it anyway:
 * what `*` gave it is granted by name instead, as `setConnectionLevel` does when it lowers one connection.
 */
async function spellOutAllTools(
  tx: Executor,
  orgId: string,
  actorId: string,
  connection: Pick<ConnectorConnection, "id" | "label"> & Partial<Pick<ConnectorConnection, "accountLabel">>,
  picked: string[],
) {
  const leftOut = await tx
    .delete(agentScopes)
    .where(
      and(
        eq(agentScopes.orgId, orgId),
        isNull(agentScopes.connectionId),
        eq(agentScopes.scope, ALL_TOOLS),
        notInArray(agentScopes.agentId, picked),
      ),
    )
    .returning({ agentId: agentScopes.agentId, grantedByUserId: agentScopes.grantedByUserId });
  if (leftOut.length === 0) return;
  const others = await tx
    .select({ id: connectorConnections.id, agentId: connectorConnections.agentId })
    .from(connectorConnections)
    .where(
      and(activeService(orgId), isNull(connectorConnections.ownerUserId), ne(connectorConnections.id, connection.id)),
    );
  const builtins = Object.keys(BUILTIN_SCOPES)
    .filter((scope) => !NOT_IN_ALL.has(scope))
    .map((scope) => ({ connectionId: null, scope }));
  for (const a of leftOut) {
    // An agent's own connection (ADR 0270) is that agent's and never another's.
    const covered = others.filter((c) => !c.agentId || c.agentId === a.agentId);
    await grantScopes(
      tx,
      orgId,
      a.agentId,
      [...builtins, ...covered.map((c) => ({ connectionId: c.id, scope: CONNECTOR_ALL }))],
      a.grantedByUserId,
    );
    await recordAudit(tx, {
      orgId,
      actor: { type: "person", id: actorId },
      action: "agent.access_changed",
      target: { type: "agent", id: a.agentId },
      details: {
        connectionId: connection.id,
        label: auditLabel({ ownerUserId: null, accountLabel: null, ...connection }),
        level: "none",
      },
    });
  }
}

/** OAuth app credentials per connector (from env; real apps are configured per deployment). */
export type OAuthApps = Record<
  string,
  | {
      clientId: string;
      clientSecret: string;
      /** Meta's Login for Business configuration: the authorize URL names it instead of scopes. */
      configId?: string;
    }
  | undefined
>;

/** What's stored (encrypted) for a connection. Never returned by any API. */
export interface ConnectionSecret {
  accessToken?: string;
  refreshToken?: string;
  apiKey?: string;
  /** A server by address: the request headers a person typed for it, names as typed (ADR 0186). */
  headers?: Record<string, string>;
  /** Telegram: what its webhook calls carry in `X-Telegram-Bot-Api-Secret-Token`. */
  webhookSecret?: string;
  /**
   * An agent's own sign-in (OAuth client credentials, RFC 6749 §4.4; ADR 0270): the client it signs in as, and the
   * token endpoint the server's metadata named. `accessToken` is the token it got last, fetched again before it ends.
   */
  client?: SoftwareClient;
  /**
   * An agent's own sign-in by an AWS role (ADR 0271): the role this server becomes for it and the audience its token is
   * for. Its token is never sealed here: this process holds it in memory (`awsRoleToken`, addendum of 2026-12-03).
   */
  awsRole?: AwsRole;
}

/** The client an agent signs in as. Only ever sealed in its connection's secret. */
export interface SoftwareClient {
  id: string;
  secret: string;
  tokenEndpoint: string;
  /** How the token endpoint takes the client (RFC 6749 §2.3.1), as its metadata lists. */
  auth: "client_secret_basic" | "client_secret_post";
  /** The scopes asked for, space separated; absent: the server's default for the client. */
  scope?: string;
}

export interface ConnectorDeps {
  db: Database;
  /** STS for an agent's AWS role (ADR 0271); absent: this process's, set at boot (`setAwsRoleTokens`). */
  awsRole?: AwsRoleTokens;
  /** Current wrapper first (seals), then legacy ones (open only). */
  keyWrappers: KeyWrapper[];
  oauthApps?: OAuthApps;
  /** Public base URL, for the OAuth redirect URI. */
  publicUrl: string;
  /**
   * The server's own loopback origin, beside `publicUrl` (a native server, ADR 0265 §5): the clients it registers
   * with MCP servers can also return there (RFC 8252). Null or absent: none.
   */
  loopbackUrl?: string | null;
  /**
   * The sign-in being started was asked at `loopbackUrl` (the window on the computer that runs the server, whose own
   * browser may not reach `publicUrl`): an MCP server's client registered with it returns there. Env-configured apps
   * (`oauthApps`) and Composio always return to `publicUrl`.
   */
  atLoopback?: boolean;
  /** Injected in tests; real network otherwise. */
  http?: typeof fetch;
  /** DNS for the SSRF guard (tests: fake). */
  resolveHost?: ResolveHost;
  now?: () => Date;
  log?: { warn(message: string, data?: Record<string, unknown>): void };
  /** Where a sign-in through the computer is announced to the person's desktop apps (ADR 0299); none in most tests. */
  pubsub?: PubSub;
  /** How to open MCP sessions (tests: in-process servers): the account a sign-in reached is asked with it. */
  connect?: McpConnect;
  /** Services through Composio (ADR 0107): null without `COMPOSIO_API_KEY`. */
  composio?: ComposioConnectors | null;
  /** Between reads of a Composio account still finishing its sign-in (tests: 0). */
  composioPollMs?: number;
  /**
   * A connection's tools are usable now (a catalog one stored, a server's tools read or reviewed): the server settles
   * the Connect cards waiting for it (`settleConnectCards`). Never awaited.
   */
  onConnected?: (connection: ConnectorConnection) => void;
  /** Catalog connectors listed as coming soon here (`connectorsInReview`): no sign-in starts for them. */
  inReview?: readonly string[];
}

const aadFor = (orgId: string, id: string) => `connector-connection|${orgId}|${id}`;
const stateAad = (orgId: string, id: string) => `oauth-state|${orgId}|${id}`;
export const OAUTH_STATE_TTL_MS = 10 * 60_000;
export const oauthRedirectUri = (publicUrl: string) =>
  `${publicUrl.replace(/\/$/, "")}/api/app/connectors/oauth/callback`;

/**
 * The document at `connectorClientUrl` (`GET /oauth/connector-client`, ADR 0297): a public client whose only return is
 * `PUBLIC_URL`'s https callback.
 */
export const connectorClientDocument = (publicUrl: string) => ({
  client_id: connectorClientUrl(publicUrl),
  client_name: "agentes.chat",
  client_uri: new URL(publicUrl).origin,
  redirect_uris: [oauthRedirectUri(publicUrl)],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
});

/**
 * The return addresses a client registered with an MCP server's authorization server lists: `publicUrl`'s callback
 * first, then the loopback one where the server has it (ADR 0265 §5), then the desktop app's (ADR 0299), so a
 * sign-in through the computer never needs a client registered again.
 */
export const oauthRedirectUris = (deps: Pick<ConnectorDeps, "publicUrl" | "loopbackUrl">) => [
  oauthRedirectUri(deps.publicUrl),
  ...(deps.loopbackUrl ? [oauthRedirectUri(deps.loopbackUrl)] : []),
  ...RELAY_REDIRECT_URIS,
];

export function connectorDefinition(id: string): ConnectorDefinition {
  const def = CONNECTOR_CATALOG[id];
  if (!def) throw new ValidationError(`Unknown connector ${id}`);
  return def;
}

/**
 * The OAuth scopes a catalog connection's sign-in lacks that the catalog asks for now (GitHub's `project`): Reconectar
 * adds them. None for a key, a server's own sign-in or a sign-in we don't know the scopes of.
 */
export function missingOAuthScopes(c: Pick<ConnectorConnection, "connector" | "authType" | "oauthScopes">): string[] {
  const wanted = CONNECTOR_CATALOG[c.connector]?.oauth?.scopes;
  if (!wanted || c.authType !== "oauth" || c.oauthScopes === null) return [];
  const have = new Set(c.oauthScopes.split(/[\s,]+/));
  return wanted.filter((scope) => !have.has(scope));
}

/** Public view: no secrets. */
export const connectionView = (c: ConnectorConnection) => ({
  id: c.id,
  ownerUserId: c.ownerUserId,
  connector: c.connector,
  label: c.label,
  serverUrl: c.serverUrl,
  authType: c.authType,
  accountLabel: c.accountLabel,
  tokenExpiresAt: c.tokenExpiresAt ? c.tokenExpiresAt.toISOString() : null,
  createdAt: c.createdAt.toISOString(),
  revokedAt: c.revokedAt ? c.revokedAt.toISOString() : null,
  reconnectAdds: missingOAuthScopes(c),
  status: c.status === "needs_reconnect" ? ("needs_reconnect" as const) : ("active" as const),
  // An agent's own connection (ADR 0270): the one agent it is on. Its client never leaves the sealed secret.
  ...(c.agentId ? { agentIds: [c.agentId] } : {}),
});

/**
 * A connection as `actorId` may see it: someone else's personal connection shows its service, name and person only,
 * never its address, account or sign-in.
 */
export function connectionViewFor(c: ConnectorConnection, actorId: string, agents?: Map<string, string[]>) {
  const v = { ...connectionView(c), ...(c.ownerUserId ? { agentIds: agents?.get(c.id) ?? [] } : {}) };
  if (!othersPersonal(c, actorId)) return v;
  return {
    ...v,
    label: othersLabel(v.label, c.accountLabel),
    serverUrl: "",
    accountLabel: null,
    tokenExpiresAt: null,
    reconnectAdds: [],
  };
}

function checkServerUrl(url: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ValidationError("serverUrl must be a URL");
  }
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && parsed.hostname === "localhost")) {
    throw new ValidationError("serverUrl must use https");
  }
  return parsed.toString();
}

async function storeConnection(
  deps: ConnectorDeps,
  input: {
    orgId: string;
    actorId: string;
    connector: string;
    authType: "oauth" | "api_key" | "none";
    serverUrl: string;
    label?: string;
    secret: ConnectionSecret | null;
    tokenExpiresAt?: Date | null;
    accountLabel?: string | null;
    accountId?: string | null;
    oauthClientId?: string | null;
    resource?: string | null;
    oauthScopes?: string | null;
    /** A personal connection's person; null or absent: the team's. */
    owner?: string | null;
    /** The agents a first connection is for; none when absent. One that replaces another keeps its grants. */
    initialAgentIds?: string[] | null;
  },
): Promise<{ connection: ConnectorConnection; outcome: ConnectOutcome }> {
  const def = connectorDefinition(input.connector);
  const owner = input.owner ?? null;
  const wrapper = deps.keyWrappers[0];
  if (!wrapper) throw new Error("no key wrapper");
  const id = crypto.randomUUID();
  const sealed = input.secret ? await sealSecret(wrapper, JSON.stringify(input.secret), aadFor(input.orgId, id)) : null;
  const stored = await deps.db.transaction(async (tx) => {
    // One active connection per connector for the team and one for each person: a new one replaces that owner's old
    // one (grants move over); a first one is the agents' it was connected for.
    const [previous] = await tx
      .update(connectorConnections)
      .set({ revokedAt: deps.now?.() ?? new Date() })
      .where(
        and(
          eq(connectorConnections.orgId, input.orgId),
          eq(connectorConnections.connector, input.connector),
          isNull(connectorConnections.revokedAt),
          connectionsOf(owner),
        ),
      )
      .returning();
    const [row] = await tx
      .insert(connectorConnections)
      .values({
        id,
        orgId: input.orgId,
        connector: input.connector,
        label: previous?.label ?? (await freeLabel(tx, input.orgId, input.label?.trim() || def.label, owner)),
        toolPrefix: previous
          ? toolPrefixOfConnection(previous)
          : await freeToolPrefix(tx, input.orgId, def.id, deps.oauthApps, def.id),
        serverUrl: input.serverUrl,
        authType: input.authType,
        secretCiphertext: sealed?.ciphertext ?? null,
        wrappedDataKey: sealed?.wrappedDataKey ?? null,
        kekId: sealed?.kekId ?? null,
        tokenExpiresAt: input.tokenExpiresAt ?? null,
        accountLabel: input.accountLabel ?? null,
        accountId: input.accountId ?? null,
        oauthClientId: input.oauthClientId ?? null,
        resource: input.resource ?? null,
        oauthScopes: input.oauthScopes ?? null,
        createdByUserId: input.actorId,
        ownerUserId: owner,
      })
      .returning();
    if (!row) throw new Error("connection insert returned nothing");
    if (previous) {
      await tx.update(agentScopes).set({ connectionId: row.id }).where(eq(agentScopes.connectionId, previous.id));
      // "Aprovar sempre" (and the git proxy's grants through it) moves with them: Reconectar never asks again.
      await tx.update(approvalRules).set({ connectionId: row.id }).where(eq(approvalRules.connectionId, previous.id));
      await carryConnectCards(tx, input.orgId, previous.id, row.id);
      // A team credential refresh keeps file history. Never redirect an existing sync to a different server.
      if (!owner && previous.serverUrl === row.serverUrl) {
        const { wikiGitSyncs } = schema;
        await tx
          .update(wikiGitSyncs)
          .set({ connectionId: row.id })
          .where(
            and(
              eq(wikiGitSyncs.orgId, input.orgId),
              eq(wikiGitSyncs.host, input.connector),
              eq(wikiGitSyncs.connectionId, previous.id),
            ),
          );
      }
    }
    // A custom server writes its own rows (`connector.custom_connected`, custom.ts).
    if (!input.connector.startsWith("custom:")) {
      await recordAudit(tx, {
        orgId: input.orgId,
        actor: { type: "person", id: input.actorId },
        action: previous ? "connector.reconnected" : "connector.connected",
        target: { type: "connector", id: row.id },
        details: {
          connector: input.connector,
          label: auditLabel(row),
          auth: input.authType,
          ...(owner ? { personal: true, personalOf: owner } : {}),
        },
      });
    }
    // A person's own git account goes on no agent: it has no tools (`isOwnGitAccount`).
    if (!previous && !isOwnGitAccount(row))
      await grantInitialAccess(tx, input.orgId, input.actorId, row, input.initialAgentIds);
    caches.connections.delete(`${input.orgId}:active`);
    caches.scopes.deletePrefix(`${input.orgId}:`);
    // Over GitHub through the app alone, an account is a first connection to people: never a "Reconectar".
    return {
      connection: row,
      outcome: (previous && previous.authType !== GITHUB_APP_AUTH ? "reconnected" : "connected") as ConnectOutcome,
    };
  });
  if (!input.connector.startsWith("custom:")) deps.onConnected?.(stored.connection);
  // Product analytics: a new app, not the same one again.
  if (stored.outcome === "connected")
    await productEvent(deps.db, {
      orgId: input.orgId,
      userId: input.actorId,
      event: "connector_connected",
      props: { app: input.connector, auth: input.authType, personal: owner !== null },
      first: { event: "first_connector_connected", is: firstIn.connector(input.orgId) },
    });
  return stored;
}

/**
 * Connects with an API key (or a server that needs no auth): the team's (who manages connectors), or with `personal`
 * the actor's own, which any member adds.
 */
export async function createApiKeyConnection(
  deps: ConnectorDeps,
  actorId: string,
  orgId: string,
  input: {
    connector: string;
    apiKey?: string;
    label?: string;
    personal?: boolean;
    serverUrl?: string;
    initialAgentIds?: string[];
  },
) {
  await requireConnect(deps.db, actorId, orgId, input.personal === true);
  const def = connectorDefinition(input.connector);
  const serverUrl = await gitServerUrl(deps, def, input.serverUrl);
  const apiKey = input.apiKey?.trim();
  if (apiKey !== undefined && apiKey.length < 8) throw new ValidationError("apiKey looks too short");
  const secret = apiKey ? { apiKey } : null;
  const account = secret
    ? ((await nativeAccount(deps, input.connector, secret)) ??
      (await gitAccount(deps, input.connector, serverUrl, secret, input.personal === true)))
    : null;
  const { connection } = await storeConnection(deps, {
    orgId,
    actorId,
    connector: input.connector,
    authType: apiKey ? "api_key" : "none",
    serverUrl,
    label: input.label,
    secret,
    ...(account ? { accountLabel: account.label, accountId: account.id } : {}),
    owner: input.personal ? actorId : null,
    initialAgentIds: input.initialAgentIds,
  });
  return secret ? nativeConnected(deps, connection, secret) : connection;
}

const nativeHttp = (deps: Pick<ConnectorDeps, "http">) => deps.http ?? fetch;

/**
 * A connector of our own checks the key or sign-in before it is stored and names its account (`@acme_bot`); a key the
 * vendor refuses is the person's to fix, so it fails the connect. Null for any other connector.
 */
async function nativeAccount(deps: ConnectorDeps, connector: string, secret: ConnectionSecret) {
  const service = nativeServiceOf(connector);
  if (!service?.account) return null;
  try {
    return await service.account(secret, nativeHttp(deps));
  } catch (error) {
    if (error instanceof NativeError) {
      throw new ValidationError(
        error.message,
        error.code === "connector.failed" ? "connector.busy" : "connector.key_refused",
      );
    }
    throw error;
  }
}

/**
 * The account a token is of on its git host (ADR 0227), kept on the connection: for a person's own connection it is
 * who their code sessions' commits are authored as (ADR 0215 §13). A token the host doesn't answer for is theirs to
 * fix, so it fails the connect. Null where nothing is asked: the workspace's GitHub (its app or its sign-in name it),
 * and a host with no such question.
 */
async function gitAccount(
  deps: ConnectorDeps,
  connector: string,
  serverUrl: string,
  secret: ConnectionSecret,
  personal: boolean,
) {
  const host = gitHostOf(connector);
  const token = tokenOfSecret(secret);
  if (!host?.account || !token || (host.id === "github" && !personal)) return null;
  let failed = false;
  const typed = Boolean(CONNECTOR_CATALOG[connector]?.address);
  const network = deps.http ?? (typed ? outboundFetch({ resolveHost: deps.resolveHost }) : fetch);
  const http = (async (...args: Parameters<typeof fetch>) => {
    const res = await network(...args);
    if (!res.ok && res.status !== 401 && res.status !== 403) failed = true;
    return res;
  }) as typeof fetch;
  const account = await host.account(host.at(serverUrl, http), token).catch(() => {
    failed = true;
    return null;
  });
  if (account) return { label: account.login, id: account.id };
  // Bitbucket's access tokens belong to a workspace or a repository, never an account: the team's connects without one.
  if (host.id === "bitbucket" && !personal && !failed) return null;
  throw new ValidationError(
    `${host.label} didn't say which account this is`,
    failed ? "connector.busy" : "connector.key_refused",
  );
}

/** A git host's own address, where its connector takes one: https, public, no sign-in, query or fragment in it. */
async function gitServerUrl(deps: ConnectorDeps, def: ConnectorDefinition, given: string | undefined) {
  const typed = given?.trim();
  if (!def.address || !typed) {
    if (def.address === "required") throw new ValidationError("serverUrl is required");
    return checkServerUrl(def.serverUrl);
  }
  // A typed address is checked as every other one (`assertPublicHttpsUrl`): never a private network's, unless allowed.
  // A bare host gets https:// put before it; any other scheme is left for the check to refuse.
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  const url = await assertPublicHttpsUrl(withScheme, deps.resolveHost);
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

/** What a connector of our own sets up once stored (Telegram's webhook), its secret sealed again when it changed. */
async function nativeConnected(deps: ConnectorDeps, connection: ConnectorConnection, secret: ConnectionSecret) {
  const service = nativeServiceOf(connection.connector);
  if (!service?.connected) return connection;
  const base = (await reachableFromInternet(deps.publicUrl, deps.resolveHost).catch(() => false))
    ? deps.publicUrl
    : null;
  const next = await service.connected(secret, connection, nativeHttp(deps), base).catch(() => undefined);
  if (!next) return connection;
  const wrapper = deps.keyWrappers[0];
  if (!wrapper) throw new Error("no key wrapper");
  const sealed = await sealSecret(wrapper, JSON.stringify(next), aadFor(connection.orgId, connection.id));
  const [row] = await deps.db
    .update(connectorConnections)
    .set({ secretCiphertext: sealed.ciphertext, wrappedDataKey: sealed.wrappedDataKey, kekId: sealed.kekId })
    .where(eq(connectorConnections.id, connection.id))
    .returning();
  caches.connections.delete(`${connection.orgId}:active`);
  return row ?? connection;
}

/**
 * The team's connections and the actor's own personal ones. `others`: also everyone else's personal connections, for
 * who manages connectors, to be shown as `connectionViewFor` says.
 */
export async function listConnections(
  db: Database,
  actorId: string,
  orgId: string,
  options: { others?: boolean } = {},
) {
  const membership = await requirePermission(db, actorId, orgId, "read");
  const others = options.others === true && can(membership, "manage_connectors");
  return db
    .select()
    .from(connectorConnections)
    .where(
      and(
        activeService(orgId),
        // Custom servers have their own endpoints (`…/connectors/custom`).
        sql`${connectorConnections.connector} not like 'custom:%'`,
        others ? undefined : seenBy(actorId),
      ),
    )
    .orderBy(asc(connectorConnections.createdAt));
}

/**
 * Renames a connection, any kind (the team's by who manages connectors, a personal one by its person): it's how people
 * and agents tell two accounts of a service apart. Its tools keep their names (`tool_prefix`), so grants and denials
 * of single tools keep applying.
 */
export async function renameConnection(db: Database, actorId: string, orgId: string, id: string, label: string) {
  await connectionFor(db, actorId, orgId, id, "change");
  const row = await db.transaction(async (tx) => {
    const [c] = await tx
      .select()
      .from(connectorConnections)
      .where(and(eq(connectorConnections.id, id), activeService(orgId)));
    if (!c) throw new NotFoundError("Connection not found");
    if (label.trim() === c.label) return c;
    const name = await checkLabel(tx, orgId, label, c);
    const [row] = await tx
      .update(connectorConnections)
      .set({ label: name, updatedAt: new Date() })
      .where(eq(connectorConnections.id, c.id))
      .returning();
    if (!row) throw new Error("connection update returned nothing");
    await recordAudit(tx, {
      orgId,
      actor: { type: "person", id: actorId },
      action: "connector.renamed",
      target: { type: "connector_connection", id: c.id },
      details: {
        from: auditLabel(c),
        to: auditLabel(row),
        label: auditLabel(row),
        ...(c.ownerUserId ? { personalOf: c.ownerUserId } : {}),
      },
    });
    return row;
  });
  caches.connections.delete(`${orgId}:active`);
  return row;
}

/**
 * Moves a person's own connection to the team (its person, when they also manage connectors): its grants and rules
 * stay, and it becomes every member's to see. A catalog connector the team already has stays personal (409).
 */
export async function moveConnectionToTeam(db: Database, actorId: string, orgId: string, id: string) {
  const c = await connectionFor(db, actorId, orgId, id, "move");
  if (!c.ownerUserId) return c;
  // A one-click account was made under its person's own user at the hosted adapter, which refuses it under any other.
  if (c.composioAccountId) {
    throw new ConflictError(
      "A one-click connection can't move to the team. Connect it again for the team.",
      "connector.move_one_click",
    );
  }
  const row = await db.transaction(async (tx) => {
    if (!isCustom(c)) {
      const [team] = await tx
        .select({ id: connectorConnections.id })
        .from(connectorConnections)
        .where(and(activeService(orgId), eq(connectorConnections.connector, c.connector), connectionsOf(null)));
      if (team) throw new ConflictError("The team already has this connector. Remove it first.");
    }
    // Its name may be one the team already uses: it takes the next free one there.
    const label = await freeLabel(tx, orgId, c.label, null);
    const [row] = await tx
      .update(connectorConnections)
      .set({ ownerUserId: null, label, updatedAt: new Date() })
      .where(eq(connectorConnections.id, c.id))
      .returning();
    if (!row) throw new Error("connection update returned nothing");
    // "Every tool" never covered it while it was personal, and doesn't start to because it moved: an agent with a part
    // of it keeps that part.
    const held = await tx
      .select({ id: agentScopes.agentId })
      .from(agentScopes)
      .where(
        and(eq(agentScopes.orgId, orgId), eq(agentScopes.connectionId, c.id), eq(agentScopes.scope, CONNECTOR_ALL)),
      );
    await spellOutAllTools(tx, orgId, actorId, row, [...new Set(held.map((a) => a.id))]);
    await recordAudit(tx, {
      orgId,
      actor: { type: "person", id: actorId },
      action: "connector.moved",
      target: { type: "connector_connection", id: c.id },
      details: { label: c.label, to: "team" },
    });
    return row;
  });
  caches.connections.delete(`${orgId}:active`);
  caches.scopes.deletePrefix(`${orgId}:`);
  return row;
}

/**
 * Best effort: tells the provider to drop this connection's token too (GitHub OAuth apps:
 * `DELETE /applications/{client_id}/token`). Never the whole grant: that would also revoke the tokens the same
 * GitHub account gave this server's app in its other workspaces. Never blocks disconnecting.
 */
export async function revokeAtProvider(deps: ConnectorDeps, orgId: string, connectionId: string) {
  const [c] = await deps.db
    .select()
    .from(connectorConnections)
    .where(and(eq(connectorConnections.id, connectionId), activeService(orgId)));
  const service = c ? nativeServiceOf(c.connector) : undefined;
  if (c && service?.revoke) {
    const secret = await openConnectionSecret(deps.keyWrappers, c).catch(() => null);
    if (!secret) return false;
    return service
      .revoke(secret, nativeHttp(deps), deps.oauthApps?.[c.connector])
      .then(() => true)
      .catch(() => false);
  }
  if (c?.connector !== "github" || c.authType !== "oauth") return false;
  const app = deps.oauthApps?.github;
  const secret = await openConnectionSecret(deps.keyWrappers, c).catch(() => null);
  if (!app || !secret?.accessToken) return false;
  const res = await (deps.http ?? fetch)(
    `https://api.github.com/applications/${encodeURIComponent(app.clientId)}/token`,
    {
      method: "DELETE",
      headers: {
        authorization: `Basic ${Buffer.from(`${app.clientId}:${app.clientSecret}`).toString("base64")}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
      },
      body: JSON.stringify({ access_token: secret.accessToken }),
    },
  ).catch(() => null);
  return Boolean(res && (res.status === 204 || res.status === 404));
}

/**
 * Disconnects: the secret stays sealed but unused; agents lose the connection's scopes and its "Aprovar sempre" rules.
 * A service through Composio: Composio then drops the account (`composio`), best effort, never revoking it there.
 * GitHub (ADR 0156): an account's connection in a workspace with GitHub App installations becomes GitHub through the
 * app alone (same row, its secret cleared, grants and rules kept); GitHub through the app alone unbinds them all.
 */
export async function revokeConnection(
  db: Database,
  actorId: string,
  orgId: string,
  connectionId: string,
  composio?: Pick<ComposioConnectors, "client"> | null,
) {
  await connectionFor(db, actorId, orgId, connectionId, "remove");
  const actor = { type: "person" as const, id: actorId };
  const { gone, unbound } = await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(connectorConnections)
      .where(and(eq(connectorConnections.id, connectionId), activeService(orgId)))
      .for("update");
    if (!current) throw new NotFoundError("Connection not found");
    // The team's GitHub over the app stays as the app alone; a person's own account just goes.
    const accounts =
      current.connector === "github" && !current.ownerUserId ? await installationAccounts(tx, orgId) : [];
    if (accounts.length > 0 && current.authType !== GITHUB_APP_AUTH) {
      await tx
        .update(connectorConnections)
        .set({ ...APP_ALONE, accountLabel: accounts.join(", "), updatedAt: new Date() })
        .where(eq(connectorConnections.id, current.id));
      await recordAudit(tx, {
        orgId,
        actor,
        action: "connector.disconnected",
        target: { type: "connector", id: connectionId },
        details: { connector: current.connector, label: current.label, kept: GITHUB_APP_AUTH },
      });
      return { gone: null, unbound: [] };
    }
    const unbound =
      current.authType === GITHUB_APP_AUTH
        ? await tx
            .delete(githubAppInstallations)
            .where(eq(githubAppInstallations.orgId, orgId))
            .returning({ id: githubAppInstallations.id, installationId: githubAppInstallations.installationId })
        : [];
    for (const i of unbound) {
      await recordAudit(tx, {
        orgId,
        actor,
        action: "github_app.removed",
        target: { type: "github_app_installation", id: i.id },
        details: { installationId: i.installationId },
      });
    }
    return { gone: await dropConnection(tx, orgId, current, actor), unbound };
  });
  for (const i of unbound) forgetInstallationTokens(i.installationId);
  caches.connections.delete(`${orgId}:active`);
  caches.scopes.deletePrefix(`${orgId}:`);
  if (gone?.composioAccountId && composio) await forgetComposioAccount(composio.client, gone.composioAccountId);
}

/** Job: the hosted adapter forgets one-click accounts whose connections went with a transaction (`accountIds`). */
export const CONNECTOR_FORGET_JOB = "connector.forget_accounts";

/**
 * `userId` left the workspace or deleted their account: their personal connections go with them (the Vault's rule,
 * ADR 0144 §2), in the caller's transaction. Agents lose their scopes and rules; nothing of the team's changes. Their
 * one-click accounts are forgotten at the hosted adapter once it commits (`CONNECTOR_FORGET_JOB`). The caller clears
 * the connection caches after the commit, so a reload in between can't keep the old rows.
 */
export async function dropPersonalConnections(tx: Executor, orgId: string, userId: string, actorId: string) {
  const theirs = await tx
    .select()
    .from(connectorConnections)
    .where(and(activeConnection(orgId), eq(connectorConnections.ownerUserId, userId)));
  for (const row of theirs) await dropConnection(tx, orgId, row, { type: "person", id: actorId });
  const accountIds = theirs.flatMap((r) => (r.composioAccountId ? [r.composioAccountId] : []));
  if (accountIds.length > 0) await enqueue(tx, { orgId, kind: CONNECTOR_FORGET_JOB, payload: { accountIds } });
  return theirs;
}

/**
 * Revokes an agent's own connections (ADR 0270) in the caller's transaction, when the agent is deleted for good, and
 * erases their sealed clients: nothing could use them again. The caller clears the caches after the commit.
 */
export async function dropAgentConnections(tx: Executor, orgId: string, agentId: string, actorId: string) {
  const theirs = await tx
    .select()
    .from(connectorConnections)
    .where(and(activeConnection(orgId), eq(connectorConnections.agentId, agentId)));
  for (const row of theirs) {
    await dropConnection(tx, orgId, row, { type: "person", id: actorId });
    await tx
      .update(connectorConnections)
      .set({ secretCiphertext: null, wrappedDataKey: null, kekId: null })
      .where(eq(connectorConnections.id, row.id));
  }
  return theirs;
}

/** Clears what a process keeps of a workspace's connections and grants (after the commit that changed them). */
export function forgetConnectionCaches(orgId: string) {
  caches.connections.delete(`${orgId}:active`);
  caches.scopes.deletePrefix(`${orgId}:`);
}

/** `auth_type` of GitHub through the workspace's GitHub App installations alone (ADR 0156): no secret of its own. */
export const GITHUB_APP_AUTH = "github_app";

/** `auth_type` of an agent's own sign-in to a server by address (OAuth client credentials, ADR 0270). */
export const CLIENT_CREDENTIALS = "client_credentials";

/** `auth_type` of an agent's own sign-in by its AWS role, an STS web identity token (ADR 0271). */
export const AWS_ROLE = "aws_role";

/**
 * A connection one agent signs in to as itself (ADR 0270, 0271): it holds a token it fetches again on its own, which a
 * 401 only drops.
 */
export const signsInAsAgent = (c: Pick<ConnectorConnection, "authType">) =>
  c.authType === CLIENT_CREDENTIALS || c.authType === AWS_ROLE;

/** What a GitHub connection keeps of an account once only the app is left. */
const APP_ALONE = {
  authType: GITHUB_APP_AUTH,
  secretCiphertext: null,
  wrappedDataKey: null,
  kekId: null,
  tokenExpiresAt: null,
  accountId: null,
  oauthClientId: null,
  resource: null,
  oauthScopes: null,
  refreshingUntil: null,
};

/** The GitHub accounts of the workspace's GitHub App installations, in the order they were bound. */
async function installationAccounts(tx: Executor, orgId: string) {
  const rows = await tx
    .select({ login: githubAppInstallations.accountLogin })
    .from(githubAppInstallations)
    .where(eq(githubAppInstallations.orgId, orgId))
    .orderBy(asc(githubAppInstallations.createdAt));
  return rows.map((r) => r.login);
}

/**
 * Keeps the workspace's GitHub connection in step with its GitHub App installations (ADR 0156), in the caller's
 * transaction: with installations and no GitHub connection, the app alone is one, made by the person binding it
 * (no agent's until picked, like any first connection: grants, rules and the git proxy work as with an account's); a
 * row of the app alone names their accounts, and ends with the last one, as disconnecting does. An account's own
 * connection is left as it is: the app's tokens are used where it is installed anyway. Answers with the connection it
 * made, null when it made none.
 */
export async function syncGitHubAppConnection(
  tx: Executor,
  orgId: string,
  actor: AuditEntry["actor"],
  oauthApps?: OAuthApps,
  initialAgentIds?: string[] | null,
): Promise<ConnectorConnection | null> {
  let made: ConnectorConnection | null = null;
  const accounts = await installationAccounts(tx, orgId);
  const [current] = await tx
    .select()
    .from(connectorConnections)
    .where(and(activeService(orgId), eq(connectorConnections.connector, "github"), connectionsOf(null)))
    .for("update");
  const label = accounts.join(", ");
  if (current && current.authType !== GITHUB_APP_AUTH) return null;
  if (current && accounts.length === 0) await dropConnection(tx, orgId, current, actor);
  else if (current && current.accountLabel !== label) {
    await tx
      .update(connectorConnections)
      .set({ accountLabel: label, updatedAt: new Date() })
      .where(eq(connectorConnections.id, current.id));
  } else if (!current && accounts.length > 0 && actor.type === "person" && actor.id) {
    const def = connectorDefinition("github");
    const [row] = await tx
      .insert(connectorConnections)
      .values({
        orgId,
        connector: def.id,
        label: await freeLabel(tx, orgId, def.label, null),
        toolPrefix: await freeToolPrefix(tx, orgId, def.id, oauthApps, def.id),
        serverUrl: def.serverUrl,
        authType: GITHUB_APP_AUTH,
        accountLabel: label,
        createdByUserId: actor.id,
      })
      .returning();
    if (!row) throw new Error("connection insert returned nothing");
    await recordAudit(tx, {
      orgId,
      actor,
      action: "connector.connected",
      target: { type: "connector", id: row.id },
      details: { connector: def.id, label: row.label, auth: GITHUB_APP_AUTH },
    });
    await grantInitialAccess(tx, orgId, actor.id, row, initialAgentIds);
    made = row;
    // Product analytics, in the install's transaction: the team's GitHub through the app.
    await productEvent(tx, {
      orgId,
      userId: actor.id,
      event: "connector_connected",
      props: { app: def.id, auth: GITHUB_APP_AUTH, personal: false },
      first: { event: "first_connector_connected", is: firstIn.connector(orgId) },
    });
  } else return null;
  caches.connections.delete(`${orgId}:active`);
  caches.scopes.deletePrefix(`${orgId}:`);
  return made;
}

export async function activeConnections(db: Database, orgId: string) {
  return caches.connections.getOrLoad(`${orgId}:active`, () => loadActiveConnections(db, orgId)) as Promise<
    ConnectorConnection[]
  >;
}

async function loadActiveConnections(db: Database, orgId: string) {
  return db.select().from(connectorConnections).where(activeService(orgId));
}

/** Decrypts a connection's secret. Backend only (the MCP client is its only caller). */
export async function openConnectionSecret(
  keyWrappers: KeyWrapper[],
  c: ConnectorConnection,
): Promise<ConnectionSecret | null> {
  if (!c.secretCiphertext || !c.wrappedDataKey || !c.kekId) return null;
  const json = await openSecret(
    keyWrappers,
    { ciphertext: c.secretCiphertext, wrappedDataKey: c.wrappedDataKey, kekId: c.kekId },
    aadFor(c.orgId, c.id),
  );
  return JSON.parse(json) as ConnectionSecret;
}

// ── OAuth (authorization code + state + PKCE S256) ───────────────────────────

const base64url = (buf: Buffer) => buf.toString("base64url");

/**
 * Starts connecting a connector over OAuth. Returns the provider's authorize
 * URL. State is random and single use (only its hash is stored); the PKCE
 * verifier is sealed. Admins only.
 */
export async function startOAuth(
  deps: ConnectorDeps,
  actorId: string,
  orgId: string,
  connector: string,
  /** `viaComputer`: an MCP-native sign-in comes back through the person's desktop app (ADR 0299). */
  options: { returnTo?: string; personal?: boolean; viaComputer?: boolean; initialAgentIds?: string[] } = {},
): Promise<{ authorizeUrl: string; state: string; via?: "computer"; pendingId?: string }> {
  const personal = options.personal === true;
  await requireConnect(deps.db, actorId, orgId, personal);
  const def = connectorDefinition(connector);
  if (deps.inReview?.includes(connector))
    throw new ValidationError(`${def.label} is coming soon on this server`, "connector.unavailable");
  const app = deps.oauthApps?.[connector];
  const serverUrl = checkServerUrl(def.serverUrl);
  if (!def.oauth || !app) {
    // A catalog entry without a fixed OAuth app uses the server's own MCP OAuth (discovery + registration).
    const native =
      def.auth.includes("oauth") && !def.oauth
        ? await nativeAuthorizeUrl(deps, actorId, orgId, connector, serverUrl, {
            returnTo: options.returnTo,
            personal,
            viaComputer: options.viaComputer,
            initialAgentIds: options.initialAgentIds,
          })
        : null;
    if (native) return { ...native, state: "" };
    throw new ValidationError(`OAuth for ${def.label} is not configured on this server`);
  }
  const returnTo = oauthReturnTo(options.returnTo);
  const state = randomToken(32);
  const verifier = randomToken(48);
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  const wrapper = deps.keyWrappers[0];
  if (!wrapper) throw new Error("no key wrapper");
  const id = crypto.randomUUID();
  const sealed = await sealSecret(wrapper, verifier, stateAad(orgId, id));
  await deps.db.insert(oauthStates).values({
    id,
    orgId,
    connector,
    userId: actorId,
    stateHash: sha256(state),
    verifierCiphertext: sealed.ciphertext,
    wrappedDataKey: sealed.wrappedDataKey,
    kekId: sealed.kekId,
    serverUrl,
    returnTo,
    personal,
    initialAgentIds: options.initialAgentIds,
    expiresAt: new Date((deps.now?.() ?? new Date()).getTime() + OAUTH_STATE_TTL_MS),
  });
  const url = new URL(def.oauth.authorizeUrl);
  url.searchParams.set(def.oauth.clientIdParam ?? "client_id", app.clientId);
  url.searchParams.set("redirect_uri", oauthRedirectUri(deps.publicUrl));
  url.searchParams.set("response_type", "code");
  if (app.configId) {
    url.searchParams.set("config_id", app.configId);
    url.searchParams.set("override_default_response_type", "true");
  } else if (def.oauth.scopes.length > 0) {
    // A vendor whose app carries its own scopes (Bitbucket) is sent none.
    url.searchParams.set("scope", def.oauth.scopes.join(def.oauth.scopeSeparator ?? " "));
  }
  url.searchParams.set("state", state);
  if (def.oauth.pkce !== false) {
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
  }
  return { authorizeUrl: url.toString(), state };
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  /** What the provider granted (GitHub: comma-separated). */
  scope?: string;
  error?: string;
  error_description?: string;
}

/**
 * A token endpoint's `error` that refuses the client itself (its id or secret), never the person's sign-in: OAuth's
 * `invalid_client` (RFC 6749 §5.2) and GitHub's `incorrect_client_credentials`.
 */
export const clientRefused = (error: unknown) => error === "invalid_client" || error === "incorrect_client_credentials";

/**
 * The fetch for a token endpoint an authorization server's metadata named (MCP OAuth), where a built-in connector's
 * fixed one goes straight: checked and pinned at every exchange and refresh, and a redirect is never followed, so
 * the form (the code, the refresh token, the client's secret) only goes to a public address, or to one on the
 * operator's lists (`localMcp`, as the MCP server it signs in to).
 */
const namedTokenFetch = (deps: ConnectorDeps) =>
  deps.http ?? outboundFetch({ resolveHost: deps.resolveHost, localMcp: true });

/** `ownApp`: the connector, when the client is this server's own OAuth app for it (`oauthApps`). */
async function tokenRequest(
  deps: ConnectorDeps,
  url: string,
  form: Record<string, string | undefined>,
  headers: Record<string, string> = {},
  ownApp?: ConnectorDefinition,
  http: typeof fetch = deps.http ?? fetch,
): Promise<TokenResponse> {
  const res = await http(url, {
    method: "POST",
    // The form carries the code, the refresh token and the client's secret: they go to the address asked, never on.
    redirect: "error",
    // Well inside a refresh's 30 s lease (`refreshOnce`), which the other calls for that connection wait on.
    signal: AbortSignal.timeout(15_000),
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json", ...headers },
    body: new URLSearchParams(
      Object.entries(form).filter((e): e is [string, string] => typeof e[1] === "string"),
    ).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || body.error || !body.access_token) {
    const said = `The provider refused the authorization: ${body.error_description ?? body.error ?? res.status}`;
    if (ownApp && clientRefused(body.error)) {
      throw new MisconfiguredError(
        `${ownApp.label} refused this server's OAuth app for the ${ownApp.id} connector (a wrong client id or secret): ${body.error_description ?? body.error}`,
        "connector.misconfigured",
        { provider: ownApp.label },
      );
    }
    // Its own answer (some say `error` with a 200): a 5xx or a 429 is the provider busy, not the sign-in gone.
    throw res.status < 500 && res.status !== 429
      ? new TokenRefused(said, typeof body.error === "string" ? body.error : undefined)
      : new ValidationError(said);
  }
  return body;
}

/**
 * A token for an agent's own client (OAuth client credentials, RFC 6749 §4.4; ADR 0270), for the protected resource
 * it signs in to (RFC 8707). Through the pinned fetch: the client's secret only goes to a public address. A refusal
 * is `TokenRefused` with the server's `error` (`invalid_client`: a wrong or revoked client).
 */
export async function softwareToken(
  deps: ConnectorDeps,
  client: SoftwareClient,
  resource: string | null,
): Promise<{ accessToken: string; expiresIn: number | null }> {
  const auth = clientSecretAuth(client.id, client.secret, client.auth);
  const token = await tokenRequest(
    deps,
    client.tokenEndpoint,
    { grant_type: "client_credentials", scope: client.scope, resource: resource ?? undefined, ...auth.form },
    auth.headers,
    undefined,
    namedTokenFetch(deps),
  ).catch((error) => {
    // Only a refusal of the client itself ends the sign-in; any other no (a proxy's 403, a 404 while the server
    // deploys) is tried again with the same client on the next call.
    if (error instanceof TokenRefused && !CLIENT_ENDS.has(error.oauthError ?? "")) {
      throw new ValidationError(error.message);
    }
    throw error;
  });
  // Some token endpoints send the number as a string.
  const life = Number(token.expires_in);
  return { accessToken: token.access_token as string, expiresIn: Number.isFinite(life) && life > 0 ? life : null };
}

/** A token endpoint's answers that end an agent's own sign-in: its client is wrong, revoked or no longer allowed. */
const CLIENT_ENDS: ReadonlySet<string> = new Set([
  "invalid_client",
  "incorrect_client_credentials",
  "unauthorized_client",
  "invalid_scope",
]);

/**
 * How this server's own OAuth app shows itself at a vendor's token endpoint: in the form (`client_id`, or the vendor's
 * name for it, and `client_secret`), or in HTTP Basic where the vendor takes it only there (X).
 */
function ownClient(
  def: ConnectorDefinition,
  app: { clientId: string; clientSecret: string },
): { form: Record<string, string>; headers: Record<string, string> } {
  if (def.oauth?.clientAuth === "basic") {
    const basic = Buffer.from(`${encodeURIComponent(app.clientId)}:${encodeURIComponent(app.clientSecret)}`);
    return { form: {}, headers: { authorization: `Basic ${basic.toString("base64")}` } };
  }
  return {
    form: { [def.oauth?.clientIdParam ?? "client_id"]: app.clientId, client_secret: app.clientSecret },
    headers: {},
  };
}

/** The provider answered a token request with no: the sign-in it was made with no longer works. */
export class TokenRefused extends ValidationError {
  /** The token endpoint's own `error` (RFC 6749 §5.2), when it sent one. */
  readonly oauthError?: string;
  constructor(message: string, oauthError?: string) {
    super(message);
    this.oauthError = oauthError;
  }
}

/**
 * A connection whose sign-in stopped working (a refresh refused, a server answering 401, a Composio account gone): no
 * tools until Reconectar, which makes a sign-in anew. Its row and the agents' listings say so. `connection` is the row
 * as the failed call read it: a Reconnect since then put another account at Composio in it, which that failure says
 * nothing about, so it isn't marked. `refused`: the sealed key or tokens the call was refused with (null: it had
 * none), for the same reason.
 */
export async function markToReconnect(
  db: Database,
  connection: Pick<ConnectorConnection, "id" | "orgId" | "composioAccountId">,
  reason: string,
  refused?: string | null,
) {
  await db
    .update(connectorConnections)
    .set({ status: "needs_reconnect", lastError: reason.slice(0, 300), updatedAt: new Date() })
    // A mark repeated on a connection that already waits moves nothing: its row's last change is when it broke.
    .where(
      and(
        eq(connectorConnections.id, connection.id),
        isNull(connectorConnections.revokedAt),
        ne(connectorConnections.status, "needs_reconnect"),
        connection.composioAccountId
          ? eq(connectorConnections.composioAccountId, connection.composioAccountId)
          : isNull(connectorConnections.composioAccountId),
        refused ? eq(connectorConnections.secretCiphertext, refused) : undefined,
        refused === null ? isNull(connectorConnections.secretCiphertext) : undefined,
      ),
    );
  caches.connections.delete(`${connection.orgId}:active`);
}

/** The server refused the credentials a request carried (HTTP 401): the request itself did nothing. */
export const refusedSignIn = (error: unknown): error is StreamableHTTPError =>
  error instanceof StreamableHTTPError && error.code === 401;

/**
 * A server that refused the connection's credentials (HTTP 401) marks it to reconnect, never through Composio: its
 * refusals say whose they are (`composioFailure`).
 */
async function noteRefusedSignIn(db: Database, connection: ConnectorConnection, sealed: string | null, error: unknown) {
  if (!refusedSignIn(error) || connection.composioAccountId) return;
  await markToReconnect(db, connection, error.message, sealed);
}

/**
 * Lets go of the token an agent's own sign-in (ADR 0270, 0271) was refused with, so the next call gets a new one, and
 * gives the row as it stands now, which a caller reads a move to another address from (ADR 0271 §5).
 */
export async function dropRefusedToken(
  deps: Pick<ConnectorDeps, "db" | "keyWrappers" | "awsRole">,
  connection: ConnectorConnection,
  sent: Record<string, string>,
): Promise<ConnectorConnection> {
  const [now] = await deps.db.select().from(connectorConnections).where(eq(connectorConnections.id, connection.id));
  // A role's token is only in this process's memory (ADR 0271, addendum of 2026-12-03): the one refused is let go there.
  if (connection.authType === AWS_ROLE) {
    const secret = await openConnectionSecret(deps.keyWrappers, connection).catch(() => null);
    const refused = sent.authorization?.replace(/^Bearer /, "");
    if (secret?.awsRole && refused) dropAwsRoleToken(deps, secret.awsRole, connection.orgId, refused);
    return now ?? connection;
  }
  // Only the token that was refused, as the row holds it now (the call may have fetched it itself, after
  // `connection` was read): one another process fetched meanwhile stays.
  if (!now?.secretCiphertext) return now ?? connection;
  const held = await openConnectionSecret(deps.keyWrappers, now).then(
    (secret) => (secret ? secretHeaders(secret, now.serverUrl).authorization === sent.authorization : false),
    () => false,
  );
  if (!held) return now;
  await deps.db
    .update(connectorConnections)
    .set({ tokenExpiresAt: new Date(0) })
    .where(and(eq(connectorConnections.id, now.id), eq(connectorConnections.secretCiphertext, now.secretCiphertext)));
  caches.connections.delete(`${connection.orgId}:active`);
  return { ...now, tokenExpiresAt: new Date(0) };
}

/**
 * What a state stands for, without using it up: who started it, in which organization, for which connector, and where
 * it lands. Null when it is unknown, used or expired. The callback reads it to know whether the phone app started
 * the authorization (the app then finishes it with its own session).
 */
export async function peekOAuthState(
  deps: Pick<ConnectorDeps, "db" | "now">,
  state: string,
): Promise<{
  id: string;
  orgId: string;
  userId: string;
  connector: string;
  returnTo: string;
  issuer: string | null;
  issuerRequired: boolean;
  /** Not `PUBLIC_URL`'s callback: the server's loopback one (ADR 0265 §5) or the desktop app's (ADR 0299). */
  redirectUri: string | null;
} | null> {
  const at = deps.now?.() ?? new Date();
  const [row] = await deps.db
    .select({
      id: oauthStates.id,
      orgId: oauthStates.orgId,
      userId: oauthStates.userId,
      connector: oauthStates.connector,
      returnTo: oauthStates.returnTo,
      issuer: oauthStates.issuer,
      issuerRequired: oauthStates.issuerRequired,
      redirectUri: oauthStates.redirectUri,
      usedAt: oauthStates.usedAt,
      expiresAt: oauthStates.expiresAt,
    })
    .from(oauthStates)
    .where(eq(oauthStates.stateHash, sha256(state)));
  if (!row || row.usedAt || row.expiresAt <= at) return null;
  const { usedAt: _, expiresAt: __, ...started } = row;
  return started;
}

/**
 * Why a return carrying a code is refused before it is traded (RFC 9207 §2.4), for an MCP sign-in (`issuer` set):
 * `iss` names another issuer (whether or not that server said it sends one: in a mix-up, the attacker's server
 * doesn't), or it's missing from a server that said it always sends it. Simple string comparison, as the RFC asks.
 */
export function issuerRefusal(
  started: { issuer: string | null; issuerRequired: boolean } | null,
  iss: string | undefined,
): "connector.wrong_issuer" | "connector.missing_issuer" | null {
  if (started?.issuer == null) return null;
  if (iss === undefined) return started.issuerRequired ? "connector.missing_issuer" : null;
  return iss === started.issuer ? null : "connector.wrong_issuer";
}

/**
 * A sign-in through the computer of this person's that still waits (ADR 0299): unused, not expired. Anyone else's, or
 * one that isn't through the computer, reads as gone, saying nothing of whose it is.
 */
export async function pendingRelay(deps: Pick<ConnectorDeps, "db" | "now">, userId: string, pendingId: string) {
  const at = deps.now?.() ?? new Date();
  const [row] = await deps.db.select().from(oauthStates).where(eq(oauthStates.id, pendingId));
  if (!row || row.userId !== userId || row.usedAt || row.expiresAt <= at || !isRelayRedirect(row.redirectUri)) {
    throw new NotFoundError("This sign-in isn't waiting anymore", "connector.relay_gone");
  }
  return row;
}

/** What a desktop app said when told of a sign-in: listening for it on `device`, or its port taken there (`busy`). */
export interface RelayReady {
  pendingId: string;
  device: string;
  deviceId: string;
  busy?: true;
}

/** A desktop app of the person's answered the sign-in's announcement: their other screens hear which, and where. */
export async function relayReady(
  deps: Pick<ConnectorDeps, "db" | "now" | "pubsub">,
  userId: string,
  ready: RelayReady,
) {
  await pendingRelay(deps, userId, ready.pendingId);
  await publishPersonEvent(deps.pubsub, userId, { type: "connector.relay.ready", ...ready });
}

/**
 * The sign-in's announcement again (`connector.relay.arm`), for a desktop app opened or installed after it started:
 * the screen that waits asks when the person comes back to it.
 */
export async function relayArmAgain(
  deps: Pick<ConnectorDeps, "db" | "now" | "pubsub">,
  userId: string,
  orgId: string,
  pendingId: string,
) {
  const row = await pendingRelay(deps, userId, pendingId);
  if (row.orgId !== orgId) throw new NotFoundError("This sign-in isn't waiting anymore", "connector.relay_gone");
  await publishPersonEvent(deps.pubsub, userId, {
    type: "connector.relay.arm",
    pendingId: row.id,
    stateHash: row.stateHash,
    expiresAt: row.expiresAt.toISOString(),
    name: row.label ?? row.connector,
  });
}

/**
 * "Open on my computer" (ADR 0299): the sign-in's page opens in the browser of the computer whose app answered
 * `deviceId`. The address must be this sign-in's own (its state, at its client's authorization endpoint), so nothing
 * else can be sent to open there. That browser has no session of ours: the sign-in now finishes in the app's window
 * (a `desktop:` return), whichever screen started it.
 */
export async function openOnComputer(
  deps: Pick<ConnectorDeps, "db" | "now" | "pubsub">,
  userId: string,
  orgId: string,
  input: { pendingId: string; authorizeUrl: string; deviceId: string },
) {
  const row = await pendingRelay(deps, userId, input.pendingId);
  if (row.orgId !== orgId) throw new NotFoundError("This sign-in isn't waiting anymore", "connector.relay_gone");
  const client = row.oauthClientId ? await getOAuthClient(deps.db, row.oauthClientId) : null;
  const url = URL.canParse(input.authorizeUrl) ? new URL(input.authorizeUrl) : null;
  const endpoint = client && URL.canParse(client.authorizationEndpoint) ? new URL(client.authorizationEndpoint) : null;
  const state = url?.searchParams.get("state");
  if (
    !url ||
    !endpoint ||
    url.origin !== endpoint.origin ||
    url.pathname !== endpoint.pathname ||
    !state ||
    sha256(state) !== row.stateHash
  ) {
    throw new ValidationError("That isn't this sign-in's address", "connector.relay_url");
  }
  if (!isDesktopReturn(row.returnTo)) {
    await deps.db
      .update(oauthStates)
      .set({ returnTo: `${DESKTOP_OAUTH_RETURN}/org/${row.orgId}/connectors` })
      .where(and(eq(oauthStates.id, row.id), isNull(oauthStates.usedAt)));
  }
  await publishPersonEvent(deps.pubsub, userId, {
    type: "connector.relay.open",
    pendingId: row.id,
    deviceId: input.deviceId,
    stateHash: row.stateHash,
    authorizeUrl: url.toString(),
  });
}

/** How a sign-in through the computer ended, for the screens that wait for it (the dialog, the phone). */
export const relayDone = (
  deps: Pick<ConnectorDeps, "pubsub">,
  userId: string,
  pendingId: string,
  end: { connectionId: string; outcome: ConnectOutcome } | { error: string },
) => publishPersonEvent(deps.pubsub, userId, { type: "connector.relay.done", pendingId, ...end });

/** The one use of an authorization's state, by who started it and before it runs out. */
export async function claimOAuthState(deps: Pick<ConnectorDeps, "db" | "now">, user: { id: string }, state: string) {
  const at = deps.now?.() ?? new Date();
  const [row] = await deps.db
    .select()
    .from(oauthStates)
    .where(eq(oauthStates.stateHash, sha256(state)));
  if (row?.usedAt) throw new ConflictError("This authorization link was already used", "oauth.link_used");
  if (!row || row.expiresAt <= at)
    throw new ConflictError("This authorization link is invalid or expired", "oauth.link_expired");
  if (row.userId !== user.id)
    throw new ForbiddenError("Start connecting again with the account that started it", "oauth.other_account");
  const claimed = await deps.db
    .update(oauthStates)
    .set({ usedAt: at })
    .where(and(eq(oauthStates.id, row.id), isNull(oauthStates.usedAt)))
    .returning({ id: oauthStates.id });
  if (claimed.length === 0) throw new ConflictError("This authorization link was already used", "oauth.link_used");
  return row;
}

/**
 * OAuth callback: checks state (exists, unused, not expired, same person),
 * exchanges the code with the PKCE verifier, and stores the tokens sealed.
 */
export async function completeOAuth(
  deps: ConnectorDeps,
  user: { id: string },
  input: { state: string; code: string },
): Promise<{ connection: ConnectorConnection; returnTo: string; outcome: ConnectOutcome }> {
  const at = deps.now?.() ?? new Date();
  const row = await claimOAuthState(deps, user, input.state).catch(async (error: unknown) => {
    // Another person came back from Composio's page: that sign-in is over, for who started it too.
    if (error instanceof ForbiddenError) await abandonComposioOAuth(deps, input.state);
    throw error;
  });
  // Still an admin (a member, for their own connection), in a workspace not being deleted? Both can change during the
  // round trip.
  await requireChangePermission(deps.db, user.id, row.orgId, row.personal ? "read" : "manage_connectors");

  if (row.composioAccountId) return completeComposioOAuth(deps, user, row, input.code);
  if (row.oauthClientId) return completeMcpOAuth(deps, user, row, input.code, at);
  const def = connectorDefinition(row.connector);
  const app = deps.oauthApps?.[row.connector];
  if (!def.oauth || !app) throw new ValidationError(`OAuth for ${def.label} is not configured on this server`);
  const verifier = await stateVerifier(deps, row);
  const client = ownClient(def, app);
  const token = await tokenRequest(
    deps,
    def.oauth.tokenUrl,
    {
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: oauthRedirectUri(deps.publicUrl),
      ...client.form,
      ...(def.oauth.pkce === false ? {} : { code_verifier: verifier }),
    },
    client.headers,
    def,
  );
  const service = nativeServiceOf(row.connector);
  if (service?.exchange && token.access_token) {
    const long = await service.exchange(
      { accessToken: token.access_token, ...(token.expires_in ? { expiresIn: token.expires_in } : {}) },
      app,
      nativeHttp(deps),
    );
    token.access_token = long.accessToken;
    token.expires_in = long.expiresIn;
  }
  const signedIn: ConnectionSecret = { accessToken: token.access_token, refreshToken: token.refresh_token };
  const account =
    (await nativeAccount(deps, row.connector, signedIn)) ??
    (await gitAccount(deps, row.connector, row.serverUrl ?? def.serverUrl, signedIn, row.personal));
  const stored = await storeConnection(deps, {
    orgId: row.orgId,
    actorId: user.id,
    connector: row.connector,
    authType: "oauth",
    serverUrl: checkServerUrl(row.serverUrl ?? def.serverUrl),
    secret: signedIn,
    ...(account ? { accountLabel: account.label, accountId: account.id } : {}),
    tokenExpiresAt: token.expires_in ? new Date(at.getTime() + token.expires_in * 1000) : null,
    // An empty `scope` (a GitHub App's client, which has no scopes) is unknown, never "none granted".
    oauthScopes:
      (typeof token.scope === "string" ? token.scope.split(/[\s,]+/) : def.oauth.scopes).filter(Boolean).join(" ") ||
      null,
    owner: row.personal ? user.id : null,
    initialAgentIds: row.initialAgentIds,
  });
  return { ...stored, returnTo: row.returnTo };
}

/**
 * A connection's secret and the sealed form of it in the row, which tells it from what a Reconnect puts there; the
 * address is the one it is for.
 */
interface SignIn {
  secret: ConnectionSecret | null;
  sealed: string | null;
  serverUrl: string | null;
}

/** This process's refreshes in flight, by connection id: calls that need the same one share it. */
const refreshing = new Map<string, Promise<SignIn>>();

/**
 * Credentials to call a connection's MCP server, refreshing an OAuth token
 * that expires within a minute. Returns the HTTP headers to send.
 */
export async function connectionHeaders(deps: ConnectorDeps, c: ConnectorConnection): Promise<Record<string, string>> {
  return (await headersAndSignIn(deps, c)).headers;
}

async function headersAndSignIn(deps: ConnectorDeps, c: ConnectorConnection) {
  if (c.machineId) throw new ForbiddenError("Computer apps are only available through the runner");
  const { secret, sealed } = await connectionSignIn(deps, c);
  return { headers: secret ? secretHeaders(secret, c.serverUrl) : {}, sealed };
}

/**
 * Runs `call` with the headers of the connection's own sign-in (`connectionHeaders`). A server that refuses them marks
 * the connection to reconnect, unless it was reconnected while the call ran: the refusal is of the sign-in before.
 * An agent's own sign-in (ADR 0270, 0271) first runs `call` once more with a new token (a 401 did nothing): only a new
 * token refused too marks it, as the agent the server no longer takes.
 */
export async function withConnectionHeaders<T>(
  deps: ConnectorDeps,
  c: ConnectorConnection,
  call: (headers: Record<string, string>) => Promise<T>,
): Promise<T> {
  const { headers, sealed } = await headersAndSignIn(deps, c);
  try {
    return await call(headers);
  } catch (error) {
    if (!signsInAsAgent(c) || !refusedSignIn(error)) {
      await noteRefusedSignIn(deps.db, c, sealed, error);
      throw error;
    }
  }
  const now = await dropRefusedToken(deps, c, headers);
  if (now.serverUrl !== c.serverUrl) throw addressChanged();
  const renewed = await headersAndSignIn(deps, { ...now, tokenExpiresAt: new Date(0) });
  try {
    return await call(renewed.headers);
  } catch (error) {
    if (refusedSignIn(error)) {
      await markToReconnect(deps.db, c, "The server refused the tokens this agent's sign-in gets", renewed.sealed);
    }
    throw error;
  }
}

/** The connection was moved to another server while a call was on its way to the old one (ADR 0271 §5). */
const addressChanged = () =>
  new ValidationError("This connection moved to another address: try again", "connector.address_changed");

/** A connection's secret, its OAuth token refreshed first when it expires within a minute. Backend only. */
export const connectionSecret = async (deps: ConnectorDeps, c: ConnectorConnection): Promise<ConnectionSecret | null> =>
  (await connectionSignIn(deps, c)).secret;

async function connectionSignIn(deps: ConnectorDeps, c: ConnectorConnection): Promise<SignIn> {
  const secret = await openConnectionSecret(deps.keyWrappers, c);
  const read = { secret, sealed: c.secretCiphertext, serverUrl: c.serverUrl };
  if (!secret) return read;
  const at = deps.now?.() ?? new Date();
  if (secret.awsRole) {
    return { ...read, secret: { ...secret, accessToken: await roleToken(deps, c, secret.awsRole, at) } };
  }
  if (!expiring(c, secret, at)) return read;
  let pending = refreshing.get(c.id);
  if (!pending) {
    pending = refreshOnce(deps, c.id, at).finally(() => refreshing.delete(c.id));
    refreshing.set(c.id, pending);
  }
  const fresh = await pending;
  caches.connections.delete(`${c.orgId}:active`);
  // The row moved to another address (ADR 0271 §5) after `c` was read: its new token is for that server, never `c`'s.
  if (fresh.secret && fresh.serverUrl !== c.serverUrl) throw addressChanged();
  // It took an AWS role in place meanwhile, at the same address: the role's token, which no row holds.
  if (fresh.secret?.awsRole) {
    return { ...fresh, secret: { ...fresh.secret, accessToken: await roleToken(deps, c, fresh.secret.awsRole, at) } };
  }
  return fresh;
}

/**
 * An AWS role's token for a call (ADR 0271, addendum of 2026-12-03): held in this process's memory for its workspace,
 * role and audience, asked of STS again in its last two minutes, never written to the connection. AWS refusing the role
 * is the agent removed or stopped, and a server that no longer signs agents in by a role (`AWS_ROLE_STS_REGION` unset)
 * can't either: both mark the connection to reconnect. Anything else (STS throttled or unreachable) fails this call.
 */
async function roleToken(deps: ConnectorDeps, c: ConnectorConnection, role: AwsRole, at: Date): Promise<string> {
  try {
    return (await awsRoleToken(deps, role, c.orgId, at)).accessToken;
  } catch (error) {
    if (
      error instanceof AwsRoleRefused ||
      (error instanceof ValidationError && error.code === "connector.aws_role_off")
    ) {
      // Only while the row still signs in as this role: a call holding it as it was before a Reconectar (another
      // role, or a client) never marks the sign-in that replaced it.
      const [now] = await deps.db.select().from(connectorConnections).where(eq(connectorConnections.id, c.id));
      const held = now ? await openConnectionSecret(deps.keyWrappers, now).catch(() => null) : null;
      if (held?.awsRole?.roleArn === role.roleArn && held.awsRole.audience === role.audience) {
        await markToReconnect(deps.db, c, error.message);
      }
      throw new TokenRefused(error.message);
    }
    throw error;
  }
}

/** A connector of our own (ADR 0170), by its catalog id. */
const nativeServiceOf = (connector: string) =>
  CONNECTOR_CATALOG[connector]?.native ? NATIVE_SERVICES[connector] : undefined;

function expiring(c: ConnectorConnection, secret: ConnectionSecret, at: Date) {
  const left = c.tokenExpiresAt ? c.tokenExpiresAt.getTime() - at.getTime() : null;
  // An agent's own sign-in holds a token until a minute before it ends; one with no end is kept until a 401.
  if (secret.client) return !secret.accessToken || (left !== null && left < 60_000);
  if (left === null) return false;
  const service = nativeServiceOf(c.connector);
  if (service?.refresh) return Boolean(secret.accessToken) && left < (service.refreshBefore ?? 60_000);
  return Boolean(secret.refreshToken) && left < 60_000;
}

/**
 * One refresh at a time per connection, across processes: many servers rotate the refresh token, so a second
 * refresh with the one just spent fails and breaks the connection. The call that takes the row's lease
 * (`refreshing_until`) asks the provider, with no transaction open while it answers (native mode's PGlite would hold
 * every other query until then); the others read the row until its tokens change, or the lease ends and one of them
 * takes it. No secret when the row has no tokens.
 */
async function refreshOnce(deps: ConnectorDeps, id: string, at: Date): Promise<SignIn> {
  const read = async () =>
    (await deps.db.select().from(connectorConnections).where(eq(connectorConnections.id, id)))[0];
  const row = await read();
  const stored = row ? await openConnectionSecret(deps.keyWrappers, row) : null;
  if (!row?.secretCiphertext || !stored) return { secret: null, sealed: null, serverUrl: row?.serverUrl ?? null };
  const old = row.secretCiphertext;
  if (!expiring(row, stored, at)) return { secret: stored, sealed: old, serverUrl: row.serverUrl };
  for (;;) {
    const [leased] = await deps.db
      .update(connectorConnections)
      .set({ refreshingUntil: sql`now() + interval '30 seconds'` })
      .where(
        and(
          eq(connectorConnections.id, id),
          eq(connectorConnections.secretCiphertext, old),
          or(isNull(connectorConnections.refreshingUntil), lt(connectorConnections.refreshingUntil, sql`now()`)),
        ),
      )
      .returning({ id: connectorConnections.id });
    if (leased) {
      try {
        return (
          (await refreshTokens(deps, row, stored, at)) ?? { secret: stored, sealed: old, serverUrl: row.serverUrl }
        );
      } catch (error) {
        if (error instanceof TokenRefused) await markToReconnect(deps.db, row, error.message, old);
        throw error;
      } finally {
        // Left alone (the process died), the lease ends by itself.
        await deps.db
          .update(connectorConnections)
          .set({ refreshingUntil: null })
          .where(eq(connectorConnections.id, id))
          .catch(() => {});
      }
    }
    const latest = await read();
    if (!latest?.secretCiphertext) return { secret: null, sealed: null, serverUrl: latest?.serverUrl ?? null };
    if (latest.secretCiphertext !== old) {
      return {
        secret: await openConnectionSecret(deps.keyWrappers, latest),
        sealed: latest.secretCiphertext,
        serverUrl: latest.serverUrl,
      };
    }
    await Bun.sleep(200);
  }
}

/**
 * New tokens from the connection's registered client (MCP OAuth, for the resource it was authorized for) or our OAuth
 * app, sealed in its row unless it got other tokens meanwhile (a reconnect). Null when neither can refresh it.
 */
async function refreshTokens(
  deps: ConnectorDeps,
  c: ConnectorConnection,
  secret: ConnectionSecret,
  at: Date,
): Promise<SignIn | null> {
  const refresh = { grant_type: "refresh_token", refresh_token: secret.refreshToken };
  const client = c.oauthClientId ? await getOAuthClient(deps.db, c.oauthClientId) : null;
  let token: TokenResponse;
  if (secret.client) {
    // An agent's own sign-in has no refresh token: its client asks for a new one (ADR 0270).
    const fresh = await softwareToken(deps, secret.client, c.resource);
    token = { access_token: fresh.accessToken, ...(fresh.expiresIn ? { expires_in: fresh.expiresIn } : {}) };
  } else if (client) {
    const auth = await clientAuth(deps.keyWrappers, client);
    token = await tokenRequest(
      deps,
      client.tokenEndpoint,
      { ...refresh, resource: c.resource ?? undefined, ...auth.form },
      auth.headers,
      undefined,
      namedTokenFetch(deps),
    );
  } else if (nativeServiceOf(c.connector)?.refresh) {
    try {
      const fresh = await nativeServiceOf(c.connector)?.refresh?.(
        secret,
        deps.oauthApps?.[c.connector],
        nativeHttp(deps),
      );
      if (!fresh) return null;
      token = { access_token: fresh.accessToken, ...(fresh.expiresIn ? { expires_in: fresh.expiresIn } : {}) };
    } catch (error) {
      if (error instanceof NativeError && error.code === "connector.needs_reconnect")
        throw new TokenRefused(error.message);
      throw error;
    }
  } else {
    const def = c.connector.startsWith("custom:") ? null : connectorDefinition(c.connector);
    const app = deps.oauthApps?.[c.connector];
    if (!def?.oauth || !app) return null;
    const own = ownClient(def, app);
    token = await tokenRequest(deps, def.oauth.tokenUrl, { ...refresh, ...own.form }, own.headers);
  }
  const next: ConnectionSecret = {
    ...secret,
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? secret.refreshToken,
  };
  const wrapper = deps.keyWrappers[0];
  if (!wrapper) throw new Error("no key wrapper");
  const sealed = await sealSecret(wrapper, JSON.stringify(next), aadFor(c.orgId, c.id));
  // No `updatedAt`: a new token for the same sign-in lists the same tools, and the tool listing cache is keyed on it.
  await deps.db
    .update(connectorConnections)
    .set({
      secretCiphertext: sealed.ciphertext,
      wrappedDataKey: sealed.wrappedDataKey,
      kekId: sealed.kekId,
      tokenExpiresAt: token.expires_in ? new Date(at.getTime() + token.expires_in * 1000) : null,
    })
    .where(and(eq(connectorConnections.id, c.id), eq(connectorConnections.secretCiphertext, c.secretCiphertext ?? "")));
  return { secret: next, sealed: sealed.ciphertext, serverUrl: c.serverUrl };
}

/** Validates a connector grant: the connection is active in the org and the scope is in its catalog. */
export const connectorGrantValidator = async (
  db: Database,
  orgId: string,
  grant: { connectionId: string | null; scope: string },
): Promise<string | null> => {
  if (!grant.connectionId) return null;
  const [c] = await db
    .select()
    .from(connectorConnections)
    .where(and(eq(connectorConnections.id, grant.connectionId), activeService(orgId)));
  if (!c) return "connectionId is not an active connection of this organization";
  if (c.connector.startsWith("custom:")) {
    return grant.scope === `custom:${c.id}:read` || grant.scope === `custom:${c.id}:write`
      ? null
      : `Unknown scope ${grant.scope} for this server`;
  }
  const def = CONNECTOR_CATALOG[c.connector];
  const [prefix, scope] = grant.scope.split(":");
  if (!def || prefix !== c.connector || !scope || !Object.hasOwn(def.scopes, scope)) {
    return `Unknown scope ${grant.scope} for ${c.connector}`;
  }
  return null;
};

/** The PKCE verifier an authorization was started with (a Composio sign-in has none). */
async function stateVerifier(deps: ConnectorDeps, row: typeof oauthStates.$inferSelect) {
  if (!row.verifierCiphertext || !row.wrappedDataKey || !row.kekId) {
    throw new ConflictError("This authorization link is invalid or expired");
  }
  return openSecret(
    deps.keyWrappers,
    { ciphertext: row.verifierCiphertext, wrappedDataKey: row.wrappedDataKey, kekId: row.kekId },
    stateAad(row.orgId, row.id),
  );
}

/** Catalog connector without a registered app: the server's own MCP OAuth, if it has one. */
async function nativeAuthorizeUrl(
  deps: ConnectorDeps & McpOAuthDeps,
  actorId: string,
  orgId: string,
  connector: string,
  serverUrl: string,
  options: { returnTo?: string; personal?: boolean; viaComputer?: boolean; initialAgentIds?: string[] },
) {
  // Its failures say their own cause (unreachable, an error status, unreadable OAuth details), not "no OAuth".
  const probe = await probeMcpServer(deps, serverUrl);
  if (probe.kind !== "oauth") return null;
  const started = await beginMcpOAuth(deps, actorId, orgId, {
    connector,
    serverUrl,
    resource: probe.resource,
    issuer: probe.issuer,
    scopes: probe.scopes,
    returnTo: options.returnTo,
    personal: options.personal,
    viaComputer: options.viaComputer,
    initialAgentIds: options.initialAgentIds,
  }).catch((error) => {
    // A server that also lets in without a sign-in: one it can't start is no OAuth, as before it was read.
    if (probe.optional && error instanceof ValidationError) return null;
    throw error;
  });
  if (started?.status !== "oauth") return null;
  const { status: _, ...start } = started;
  return start;
}

/** Callback of an MCP-native authorization: token with PKCE and `resource`, then the connection. */
async function completeMcpOAuth(
  deps: ConnectorDeps,
  user: { id: string },
  row: typeof oauthStates.$inferSelect,
  code: string,
  at: Date,
): Promise<{ connection: ConnectorConnection; returnTo: string; outcome: ConnectOutcome }> {
  const client = row.oauthClientId ? await getOAuthClient(deps.db, row.oauthClientId) : null;
  if (!client) throw new ValidationError("The authorization server registration is missing");
  const verifier = await stateVerifier(deps, row);
  const auth = await clientAuth(deps.keyWrappers, client);
  const token = await tokenRequest(
    deps,
    client.tokenEndpoint,
    {
      grant_type: "authorization_code",
      code,
      // The one the authorization was asked with (RFC 6749 §4.1.3).
      redirect_uri: row.redirectUri ?? oauthRedirectUri(deps.publicUrl),
      code_verifier: verifier,
      ...(row.resource ? { resource: row.resource } : {}),
      ...auth.form,
    },
    auth.headers,
    undefined,
    namedTokenFetch(deps),
  );
  const secret = { accessToken: token.access_token, refreshToken: token.refresh_token };
  const tokenExpiresAt = token.expires_in ? new Date(at.getTime() + token.expires_in * 1000) : null;
  const serverUrl = row.serverUrl ?? "";
  if (row.connector === "custom") {
    const stored = await storeCustomConnection(deps, {
      orgId: row.orgId,
      actorId: user.id,
      serverUrl,
      label: row.label ?? new URL(serverUrl).hostname,
      authType: "oauth",
      secret,
      tokenExpiresAt,
      oauthClientId: client.id,
      resource: row.resource,
      connectionId: row.connectionId,
      initialAgentIds: row.initialAgentIds,
      owner: row.personal ? user.id : null,
      preset: row.preset,
    });
    return { ...stored, returnTo: row.returnTo };
  }
  const stored = await storeConnection(deps, {
    orgId: row.orgId,
    actorId: user.id,
    connector: row.connector,
    authType: "oauth",
    serverUrl: checkServerUrl(serverUrl),
    secret,
    tokenExpiresAt,
    oauthClientId: client.id,
    resource: row.resource,
    owner: row.personal ? user.id : null,
    initialAgentIds: row.initialAgentIds,
  });
  return { ...stored, returnTo: row.returnTo };
}

/**
 * Tokens of our own connectors that renew by a call of their own (Threads' 60 days) and no call renewed in time: each
 * renewed now, on the worker loop (`connectorTokens`). A refusal marks the connection to reconnect.
 */
export async function refreshNativeTokens(deps: ConnectorDeps, at = new Date()): Promise<number> {
  const due = Object.entries(NATIVE_SERVICES).filter(([, s]) => s.refresh);
  let renewed = 0;
  for (const [connector, service] of due) {
    const rows = await deps.db
      .select()
      .from(connectorConnections)
      .where(
        and(
          eq(connectorConnections.connector, connector),
          isNull(connectorConnections.revokedAt),
          eq(connectorConnections.status, "active"),
          lt(connectorConnections.tokenExpiresAt, new Date(at.getTime() + (service.refreshBefore ?? 60_000))),
        ),
      );
    for (const row of rows) {
      if (await connectionSecret({ ...deps, now: () => at }, row).catch(() => null)) renewed++;
    }
  }
  return renewed;
}

/**
 * A vendor says an account removed this server's app on its side (Meta's deauthorize and data deletion callbacks):
 * every live connection of those connectors to that account goes, with its grants and rules, as Desconectar does.
 */
export async function dropVendorAccount(db: Database, connectors: string[], accountId: string) {
  const gone = await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(connectorConnections)
      .where(
        and(
          inArray(connectorConnections.connector, connectors),
          eq(connectorConnections.accountId, accountId),
          isNull(connectorConnections.revokedAt),
        ),
      )
      .for("update");
    for (const row of rows) await dropConnection(tx, row.orgId, row, { type: "system", id: null });
    return rows;
  });
  for (const row of gone) {
    caches.connections.delete(`${row.orgId}:active`);
    caches.scopes.deletePrefix(`${row.orgId}:`);
  }
  return gone.length;
}
