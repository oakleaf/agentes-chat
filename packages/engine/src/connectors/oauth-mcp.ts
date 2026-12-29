import { and, type Database, eq, isNull, schema } from "@agenteschat/db";
import { openSecret, sealSecret } from "../crypto";
import { ValidationError } from "../errors";
import { oneLine } from "../mail/text";
import { assertPublicHttpsUrl, outboundFetch, type ResolveHost } from "../net-guard";
import type { ConnectorDeps } from "./connections";
import { isRelayRedirect } from "./oauth-return";

const { oauthClients, connectorConnections } = schema;

/**
 * MCP-native OAuth (MCP authorization spec): discovery from the server's
 * `401` (`WWW-Authenticate: Bearer resource_metadata=…`) or its
 * `/.well-known/oauth-protected-resource`, the authorization server's
 * metadata (RFC 8414, then OpenID discovery), Dynamic Client Registration
 * (RFC 7591), and PKCE S256 with the `resource` indicator (RFC 8707). Every
 * URL we fetch passes the SSRF guard.
 */
export interface McpOAuthDeps extends ConnectorDeps {
  resolveHost?: ResolveHost;
}

export type ServerProbe =
  /** Answered without credentials: no auth needed. */
  | { kind: "open" }
  /**
   * Needs OAuth, and we know where. `optional`: it also answered without credentials, and its metadata says where it
   * signs in: such servers let some tools in anonymously and refuse the rest in the tool's answer.
   */
  | { kind: "oauth"; resource: string; issuer: string; scopes: string[]; optional?: true }
  /** Needs credentials we can't get by OAuth (or doesn't say): ask for an API key. */
  | { kind: "needs_key" };

export interface AuthServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
  code_challenge_methods_supported?: string[];
  scopes_supported?: string[];
  token_endpoint_auth_methods_supported?: string[];
  /** It takes a client whose `client_id` is the URL of its metadata document (CIMD, ADR 0297). */
  client_id_metadata_document_supported?: boolean;
  /** Its answers name it in `iss` (RFC 9207). */
  authorization_response_iss_parameter_supported?: boolean;
}

export const CONNECTOR_CLIENT_PATH = "/oauth/connector-client";
/**
 * Our client ID metadata document's address (CIMD, ADR 0297), which is also the `client_id` it names: the origin of
 * `PUBLIC_URL`, however it was written, so the two are the same string.
 */
export const connectorClientUrl = (publicUrl: string) => `${new URL(publicUrl).origin}${CONNECTOR_CLIENT_PATH}`;

/**
 * The `iss` a sign-in's answer must carry (RFC 9207): the issuer its metadata was fetched for, or the one that metadata
 * names when it is at the same origin (the RFC 8414 §3.3 mismatches servers make: a trailing slash, the origin's own
 * metadata for an issuer with a path). Never an issuer the metadata names elsewhere: in a mix-up, that is the
 * attacker's own choice.
 */
export function expectedIssuer(issuer: string, meta: Pick<AuthServerMetadata, "issuer">) {
  const named = typeof meta.issuer === "string" && URL.canParse(meta.issuer) ? new URL(meta.issuer) : null;
  return named && named.origin === new URL(issuer).origin ? meta.issuer : issuer;
}

/** The authorization server takes CIMD, but this server's document URL isn't one it could fetch. */
const CIMD_UNREACHABLE = "unreachable";

/**
 * Our document's URL when an authorization server can sign us in with it: it says it takes one, and the URL is https
 * at a public address the server can fetch. A self-host on a private network or plain http is no CIMD client
 * (`CIMD_UNREACHABLE`, logged with why: the address is resolved here, so a split-horizon DNS shows up too).
 */
async function cimdClientId(deps: McpOAuthDeps, meta: AuthServerMetadata) {
  if (meta.client_id_metadata_document_supported !== true) return null;
  const url = connectorClientUrl(deps.publicUrl);
  return assertPublicHttpsUrl(url, deps.resolveHost).then(
    () => url,
    (error: unknown) => {
      deps.log?.warn("CIMD skipped: PUBLIC_URL isn't a public https address", {
        url,
        reason: error instanceof Error ? error.message : String(error),
      });
      return CIMD_UNREACHABLE;
    },
  );
}

const AUTH_METHODS: readonly string[] = ["none", "client_secret_post", "client_secret_basic"];

/** A custom MCP server and the sign-in it names may be on the operator's listed network, over http:// there. */
const LOCAL_MCP = { localMcp: true } as const;
/** Every address here is one a server's own answers named: checked and pinned as each request connects. */
const http = (deps: McpOAuthDeps) => deps.http ?? outboundFetch({ resolveHost: deps.resolveHost, ...LOCAL_MCP });
/** The pinned fetch has no time limit of its own: a server that never answers ends the discovery here. */
const waitMs = () => AbortSignal.timeout(15_000);

async function getJson(deps: McpOAuthDeps, url: string): Promise<Record<string, unknown> | null> {
  await assertPublicHttpsUrl(url, deps.resolveHost, LOCAL_MCP);
  try {
    const res = await http(deps)(url, {
      headers: { accept: "application/json" },
      redirect: "error",
      signal: waitMs(),
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** The scopes a metadata document lists (`scopes_supported`; servers send anything). */
const scopesOf = (meta: { scopes_supported?: unknown } | null) => {
  const listed = meta?.scopes_supported;
  return Array.isArray(listed) ? listed.filter((x): x is string => typeof x === "string") : [];
};

/** The canonical resource URI of an MCP server (RFC 8707): no fragment, no trailing slash. */
export function canonicalResource(serverUrl: string) {
  const u = new URL(serverUrl);
  u.hash = "";
  return u.toString().replace(/\/$/, "");
}

/**
 * One MCP address however it was typed: no trailing slash, any case (mirrors the apps' `sameServer`). Read from the
 * end, not by a pattern: a person types the address, and a pattern backtracks on a long run of slashes that does not
 * end it.
 */
export const serverKey = (serverUrl: string) => {
  let end = serverUrl.length;
  while (end > 0 && serverUrl[end - 1] === "/") end--;
  return serverUrl.slice(0, end).toLowerCase();
};

/**
 * Asks the server who it is without credentials and reads where its OAuth lives. `headers`: what a person typed for
 * this server (ADR 0186), sent with this one request to it and never with the metadata reads that follow.
 */
export async function probeMcpServer(
  deps: McpOAuthDeps,
  serverUrl: string,
  headers: Record<string, string> = {},
): Promise<ServerProbe> {
  await assertPublicHttpsUrl(serverUrl, deps.resolveHost, LOCAL_MCP);
  let res: Response;
  try {
    res = await http(deps)(serverUrl, {
      method: "POST",
      redirect: "error",
      signal: waitMs(),
      headers: { ...headers, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "agentes.chat", version: "1" } },
      }),
    });
  } catch {
    throw new ValidationError("Couldn't connect to the MCP server", "connector.mcp_unreachable");
  }
  const base = new URL(serverUrl);
  const path = base.pathname.replace(/\/$/, "");
  const root = `${base.origin}/.well-known/oauth-protected-resource`;
  if (res.status !== 401 && res.status !== 403) {
    if (!res.ok) {
      throw new ValidationError(`The MCP server answered ${res.status}`, "connector.mcp_status", {
        status: res.status,
      });
    }
    // Headers a person typed are how it signs in: they got in.
    if (Object.keys(headers).length > 0) return { kind: "open" };
    const signIn = await protectedResource(deps, serverUrl, [`${root}${path}`, root], root, []);
    return signIn ? { ...signIn, optional: true } : { kind: "open" };
  }
  const header = res.headers.get("www-authenticate") ?? "";
  const fromHeader = /resource_metadata="([^"]+)"/.exec(header)?.[1];
  // The scopes this request needs (MCP authorization spec): asked for ahead of the metadata's `scopes_supported`.
  const hinted = (/\bscope="([^"]*)"/.exec(header)?.[1] ?? "").split(/\s+/).filter(Boolean);
  const candidates = [...(fromHeader ? [fromHeader] : []), `${root}${path}`, root];
  const signIn = await protectedResource(deps, serverUrl, candidates, root, hinted);
  if (signIn) return signIn;
  // No protected-resource metadata (older servers, e.g. Atlassian or Zapier): the MCP spec's fallback
  // is an authorization server at the server's own origin.
  if (/^bearer\b/i.test(header)) {
    const meta = await authServerMetadata(deps, base.origin).catch(() => null);
    if (meta?.registration_endpoint) {
      return { kind: "oauth", resource: canonicalResource(serverUrl), issuer: base.origin, scopes: hinted };
    }
  }
  // It named where its OAuth is described, and none of it could be read: discovery failed, not "no OAuth".
  if (fromHeader) throw discoveryFailed(fromHeader);
  return { kind: "needs_key" };
}

/** The first protected-resource metadata (RFC 9728) at `candidates` that names an authorization server. */
async function protectedResource(
  deps: McpOAuthDeps,
  serverUrl: string,
  candidates: string[],
  root: string,
  hinted: string[],
): Promise<Extract<ServerProbe, { kind: "oauth" }> | null> {
  for (const url of new Set(candidates)) {
    const meta = await getJson(deps, url).catch(() => null);
    const servers = meta?.authorization_servers;
    if (Array.isArray(servers) && typeof servers[0] === "string") {
      let scopes = hinted.length > 0 ? hinted : scopesOf(meta);
      // Square lists its scopes only at the root, and refuses an authorization that asks for none.
      if (scopes.length === 0 && url !== root) {
        const top = await getJson(deps, root).catch(() => null);
        if (Array.isArray(top?.authorization_servers) && top.authorization_servers[0] === servers[0]) {
          scopes = scopesOf(top);
        }
      }
      const resource = typeof meta?.resource === "string" ? meta.resource : canonicalResource(serverUrl);
      return { kind: "oauth", resource, issuer: servers[0], scopes };
    }
  }
  return null;
}

/** The server signs in with OAuth, but where that sign-in is described couldn't be read (`url`: the first such place). */
export const discoveryFailed = (url: string) =>
  new ValidationError(`Couldn't read the OAuth details at ${url}`, "connector.oauth_discovery", {
    host: new URL(url).host,
  });

/**
 * Authorization server metadata, in the MCP authorization spec's order: RFC 8414 and OpenID discovery with the
 * issuer's path inserted after `/.well-known/…`, OpenID discovery appended to the issuer, then the origin's own.
 */
export async function authServerMetadata(deps: McpOAuthDeps, issuer: string): Promise<AuthServerMetadata | null> {
  const meta = await readAuthMetadata(
    deps,
    issuer,
    (m) => typeof m.authorization_endpoint === "string" && typeof m.token_endpoint === "string",
  );
  if (!meta) return null;
  await assertPublicHttpsUrl(String(meta.authorization_endpoint), deps.resolveHost, LOCAL_MCP);
  await assertPublicHttpsUrl(String(meta.token_endpoint), deps.resolveHost, LOCAL_MCP);
  return meta as unknown as AuthServerMetadata;
}

/** What software signing in needs of an authorization server's metadata (RFC 8414): no authorization endpoint. */
export interface TokenEndpointMetadata {
  token_endpoint: string;
  grant_types_supported?: string[];
  token_endpoint_auth_methods_supported?: string[];
}

/**
 * The token endpoint an authorization server's metadata names, for an agent's own sign-in (ADR 0270): a server that
 * serves only software may list no authorization endpoint (RFC 8414 §2).
 */
export async function tokenEndpointMetadata(deps: McpOAuthDeps, issuer: string): Promise<TokenEndpointMetadata | null> {
  const meta = await readAuthMetadata(deps, issuer, (m) => typeof m.token_endpoint === "string");
  if (!meta) return null;
  await assertPublicHttpsUrl(String(meta.token_endpoint), deps.resolveHost, LOCAL_MCP);
  return meta as unknown as TokenEndpointMetadata;
}

/** The first metadata document, in the MCP authorization spec's order, that `accept` takes. */
async function readAuthMetadata(
  deps: McpOAuthDeps,
  issuer: string,
  accept: (meta: Record<string, unknown>) => boolean,
): Promise<Record<string, unknown> | null> {
  const u = new URL(issuer);
  const path = u.pathname.replace(/\/$/, "");
  const candidates = new Set([
    `${u.origin}/.well-known/oauth-authorization-server${path}`,
    `${u.origin}/.well-known/openid-configuration${path}`,
    `${u.origin}${path}/.well-known/openid-configuration`,
    `${u.origin}/.well-known/oauth-authorization-server`,
    `${u.origin}/.well-known/openid-configuration`,
  ]);
  for (const url of candidates) {
    const meta = await getJson(deps, url).catch(() => null);
    if (meta && accept(meta)) return meta;
  }
  return null;
}

export const clientAad = (orgId: string, id: string) => `oauth-client|${orgId}|${id}`;

/**
 * It has OAuth but only takes clients it approved; `detail`: how it refused our registration, in its words;
 * `cimdUnreachable`: it would take our CIMD document, but this server's `PUBLIC_URL` isn't public https.
 */
export interface NotApproved {
  notApproved: true;
  detail?: string;
  cimdUnreachable?: true;
}

/**
 * A refused registration's own words for the admin (RFC 7591 §3.2.2): its `error` and `error_description`, on one
 * line and short. Only those two fields: anything else it sends back stays out.
 */
function refusalDetail(text: string): Pick<NotApproved, "detail"> {
  let body: { error?: unknown; error_description?: unknown } | null;
  try {
    body = JSON.parse(text);
  } catch {
    return {};
  }
  const detail = oneLine(
    [body?.error, body?.error_description]
      .map((x) => (typeof x === "string" ? x.replace(/\p{Cc}/gu, " ").trim() : ""))
      .filter(Boolean)
      .join(": "),
  );
  return detail ? { detail } : {};
}

/**
 * The scope to ask for: the protected resource's, with offline_access when the authorization server lists it
 * (Vercel gives a refresh token only for it). Never offline_access alone: no scope gets the server's defaults, and
 * offline_access alone would replace them.
 */
export function oauthScope(meta: AuthServerMetadata, scopes: string[]): string | null {
  const offline = scopes.length > 0 && scopesOf(meta).includes("offline_access");
  return (offline ? [...new Set([...scopes, "offline_access"])] : scopes).join(" ") || null;
}

/**
 * The client agentes.chat registered with this issuer for this org, or a new
 * one. A registration is reused only while an active connection uses it: once
 * every connection to that server is gone, the server may have dropped the
 * client (Supabase answered "Unrecognized client_id"), so we register again and
 * replace the row. A new one is Dynamic Client Registration, or our client ID
 * metadata document (CIMD, ADR 0297) where the server takes one and DCR doesn't
 * let us in (no registration, or a refused one), or first where the vendor's
 * preset asks for it (`preferCimd`). Null when the server doesn't offer PKCE
 * S256 or the registration fails; `NotApproved` when it has OAuth but only
 * takes clients it approved and CIMD can't stand in. An admin's own client
 * (`provided_by_person`) is always the one, used or not.
 *
 * One in use that lists none of the returns this sign-in may come back to
 * (`takesSignIn`: it was registered for another address of this server, whose
 * `PUBLIC_URL` changed since) is never sent an address it wasn't registered
 * with, which its server refuses on its own page: a client registered for the
 * address now takes its place, and it stays, retired, for the accounts that
 * renew with it. Should its server register nobody now, the sign-in goes on
 * with it, as before.
 */
export async function ensureOAuthClient(
  deps: McpOAuthDeps,
  orgId: string,
  issuer: string,
  meta: AuthServerMetadata,
  /**
   * `redirectUris`: the return addresses to register, `PUBLIC_URL`'s callback first (`oauthRedirectUris`). One a
   * server refuses beside the first (an http loopback address, ADR 0265 §5) is left out of a second try. `returns`:
   * where this sign-in may come back to this server, `PUBLIC_URL`'s callback (the first of `redirectUris`) unless said.
   * `relay`: the sign-in comes back through the desktop app (ADR 0299): no CIMD (its document lists no loopback
   * address), and a server that refuses `PUBLIC_URL`'s callback is asked once more with the desktop app's addresses
   * alone.
   */
  input: { redirectUris: string[]; returns?: string[]; scope: string | null; preferCimd?: boolean; relay?: boolean },
): Promise<OAuthClientRow | NotApproved | null> {
  const [existing] = await deps.db
    .select()
    .from(oauthClients)
    .where(and(eq(oauthClients.orgId, orgId), eq(oauthClients.issuer, issuer), isNull(oauthClients.retiredAt)));
  if (existing?.providedByPerson) return existing;
  const inUse = existing ? await clientInUse(deps.db, existing.id) : false;
  const returns = input.returns ?? input.redirectUris.slice(0, 1);
  if (existing && inUse && takesSignIn(existing, returns, input.relay === true)) return existing;
  const stale = existing && inUse ? existing : null;
  const fresh = await registerClient(deps, orgId, issuer, meta, input, existing ?? null, stale).catch(
    (error: unknown) => {
      if (!stale) throw error;
      deps.log?.warn("OAuth client not registered for this server's address: the one in use goes on", {
        issuer,
        reason: error instanceof Error ? error.message : String(error),
      });
      return null;
    },
  );
  return stale && (!fresh || "notApproved" in fresh) ? stale : fresh;
}

/** An active connection signs in with the client (its refresh tokens are the client's own). */
async function clientInUse(db: McpOAuthDeps["db"], id: string) {
  const [used] = await db
    .select({ id: connectorConnections.id })
    .from(connectorConnections)
    .where(and(eq(connectorConnections.oauthClientId, id), isNull(connectorConnections.revokedAt)))
    .limit(1);
  return Boolean(used);
}

/**
 * Whether a client can take a sign-in that may come back at `returns`: it lists one of them, or it returns only
 * through the desktop app, as its server left it (ADR 0299) or as the sign-in asks (`relay`). One from before its
 * return addresses were kept (none listed) was registered with `PUBLIC_URL`'s callback as it was then: it can't say.
 */
function takesSignIn(client: OAuthClientRow, returns: string[], relay: boolean) {
  const listed = client.redirectUris ?? [];
  if (listed.length === 0) return false;
  if (returns.some((uri) => listed.includes(uri))) return true;
  const relays = listed.filter(isRelayRedirect);
  return relays.length === listed.length || (relay && relays.length > 0);
}

/**
 * A new client for `ensureOAuthClient`: DCR or CIMD, stored over `existing` while no account uses it, else beside
 * `stale`, the one in use, which retires as it lands.
 */
async function registerClient(
  deps: McpOAuthDeps,
  orgId: string,
  issuer: string,
  meta: AuthServerMetadata,
  input: { redirectUris: string[]; scope: string | null; preferCimd?: boolean; relay?: boolean },
  existing: OAuthClientRow | null,
  stale: OAuthClientRow | null,
): Promise<OAuthClientRow | NotApproved | null> {
  const methods = meta.code_challenge_methods_supported;
  if (methods && !methods.includes("S256")) return null;
  const { scope } = input;
  // A new client replaces one no account uses in place (same row id: old states and connections stay valid
  // references). Beside one in use, it gets a row of its own and the old one retires in the same transaction.
  const replaced = stale ? null : existing;
  const store = async (client: {
    clientId: string;
    secret?: string;
    tokenAuthMethod: string;
    redirectUris: string[];
  }): Promise<OAuthClientRow | null> => {
    const id = replaced?.id ?? crypto.randomUUID();
    const wrapper = deps.keyWrappers[0];
    if (!wrapper) throw new Error("no key wrapper");
    const sealed = client.secret ? await sealSecret(wrapper, client.secret, clientAad(orgId, id)) : null;
    const values = {
      authorizationEndpoint: meta.authorization_endpoint,
      tokenEndpoint: meta.token_endpoint,
      clientId: client.clientId,
      secretCiphertext: sealed?.ciphertext ?? null,
      wrappedDataKey: sealed?.wrappedDataKey ?? null,
      kekId: sealed?.kekId ?? null,
      scope,
      tokenAuthMethod: client.tokenAuthMethod,
      redirectUris: client.redirectUris,
    };
    if (replaced) {
      const [updated] = await deps.db
        .update(oauthClients)
        .set(values)
        .where(eq(oauthClients.id, replaced.id))
        .returning();
      return updated ?? null;
    }
    const row = await deps.db.transaction(async (tx) => {
      if (stale) {
        await tx
          .update(oauthClients)
          .set({ retiredAt: deps.now?.() ?? new Date() })
          .where(and(eq(oauthClients.id, stale.id), isNull(oauthClients.retiredAt)));
      }
      const [inserted] = await tx
        .insert(oauthClients)
        .values({ id, orgId, issuer, ...values })
        .onConflictDoNothing()
        .returning();
      return inserted ?? null;
    });
    if (row) return row;
    // Another sign-in's client landed first: that one is the workspace's for this issuer now.
    const [raced] = await deps.db
      .select()
      .from(oauthClients)
      .where(and(eq(oauthClients.orgId, orgId), eq(oauthClients.issuer, issuer), isNull(oauthClients.retiredAt)));
    return raced ?? null;
  };
  // CIMD: a public client with PKCE whose only return is the https callback, the one its document lists.
  let cimdId: Promise<string | null> | undefined;
  const cimd = async (): Promise<OAuthClientRow | NotApproved | null> => {
    if (input.relay) return null;
    cimdId ??= cimdClientId(deps, meta);
    const clientId = await cimdId;
    if (clientId === CIMD_UNREACHABLE) return { notApproved: true, cimdUnreachable: true };
    return clientId ? store({ clientId, tokenAuthMethod: "none", redirectUris: input.redirectUris.slice(0, 1) }) : null;
  };
  if (input.preferCimd && !input.relay) {
    const row = await cimd();
    if (row && !("notApproved" in row)) return row;
  }
  const endpoint = meta.registration_endpoint;
  if (!endpoint) return (await cimd()) ?? { notApproved: true };
  await assertPublicHttpsUrl(endpoint, deps.resolveHost, LOCAL_MCP);
  // A public client with PKCE where it takes one (or doesn't say), else one with the secret it gives us.
  const supported = meta.token_endpoint_auth_methods_supported;
  const method =
    !Array.isArray(supported) || supported.length === 0 || supported.includes("none")
      ? "none"
      : supported.includes("client_secret_post")
        ? "client_secret_post"
        : "client_secret_basic";
  let redirectUris = input.redirectUris;
  const register = async (clientName: string) => {
    const res = await http(deps)(endpoint, {
      method: "POST",
      redirect: "error",
      signal: waitMs(),
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        client_name: clientName,
        redirect_uris: redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: method,
        ...(scope ? { scope } : {}),
      }),
    }).catch(() => null);
    return { res, refusal: res && !res.ok ? await res.text().catch(() => "") : "" };
  };
  let name = "agentes.chat";
  let { res, refusal } = await register(name);
  // Calendly takes only letters, digits, hyphens and spaces in a client's name. The others keep the brand's,
  // the name people see on the consent screen.
  if (res?.status === 400 && /\b(client_)?name\b/i.test(refusal)) {
    name = "agentes chat";
    ({ res, refusal } = await register(name));
  }
  // A server that takes https return addresses only: registered with `PUBLIC_URL`'s alone, as before the loopback and
  // desktop app's ones. Any 4xx, not only RFC 7591's 400: some answer an address they won't take with 401, 403 or 422.
  const refused = (r: Response | null) => r !== null && r.status >= 400 && r.status < 500;
  if (refused(res) && redirectUris.length > 1) {
    redirectUris = redirectUris.slice(0, 1);
    ({ res, refusal } = await register(name));
  }
  // A server that lets in only the apps it listed and apps on a person's computer (Intercom, Square, Vercel: "not in
  // the allowlist" for our https callback): a client that returns only through the desktop app.
  const relayOnly = input.redirectUris.filter(isRelayRedirect);
  if (refused(res) && input.relay && relayOnly.length > 0) {
    redirectUris = relayOnly;
    ({ res, refusal } = await register(name));
  }
  // RFC 7591: 400 for a redirect URI or metadata it won't take, 401 or 403 for a registration closed to us.
  if (res && [400, 401, 403].includes(res.status)) {
    const viaCimd = await cimd();
    return viaCimd && !("notApproved" in viaCimd)
      ? viaCimd
      : { ...viaCimd, notApproved: true, ...refusalDetail(refusal) };
  }
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => ({}))) as {
    client_id?: string;
    client_secret?: string;
    token_endpoint_auth_method?: string;
  };
  if (!body.client_id) return null;
  // It may register another method than the one asked for (RFC 7591 §3.2.1): its answer is the one it checks. A
  // secret it gives for `none` without naming a method still goes, in the form, as for a client with no method stored.
  const answered = AUTH_METHODS.find((m) => m === body.token_endpoint_auth_method);
  const tokenAuthMethod = answered ?? (method === "none" && body.client_secret ? "client_secret_post" : method);
  return store({ clientId: body.client_id, secret: body.client_secret, tokenAuthMethod, redirectUris });
}

export type OAuthClientRow = typeof oauthClients.$inferSelect;

/**
 * How the token endpoint knows us, by the client's method (RFC 6749 §2.3.1): the form fields and headers to add.
 * Its id alone (`none`), with the secret in the form (`client_secret_post`), or the two by HTTP Basic.
 */
export async function clientAuth(
  keyWrappers: ConnectorDeps["keyWrappers"],
  c: OAuthClientRow,
): Promise<{ form: Record<string, string>; headers: Record<string, string> }> {
  const secret =
    c.secretCiphertext && c.wrappedDataKey && c.kekId && c.tokenAuthMethod !== "none"
      ? await openSecret(
          keyWrappers,
          { ciphertext: c.secretCiphertext, wrappedDataKey: c.wrappedDataKey, kekId: c.kekId },
          clientAad(c.orgId, c.id),
        )
      : null;
  if (secret && c.tokenAuthMethod === "client_secret_basic") {
    return clientSecretAuth(c.clientId, secret, "client_secret_basic");
  }
  return { form: { client_id: c.clientId, ...(secret ? { client_secret: secret } : {}) }, headers: {} };
}

/** A client with a secret at a token endpoint (RFC 6749 §2.3.1): by HTTP Basic, or in the form. */
export function clientSecretAuth(
  id: string,
  secret: string,
  method: "client_secret_basic" | "client_secret_post",
): { form: Record<string, string>; headers: Record<string, string> } {
  if (method === "client_secret_post") return { form: { client_id: id, client_secret: secret }, headers: {} };
  // Each part form-encoded first (RFC 6749 §2.3.1): a server that decodes them would refuse a raw `+`, `%` or `:`.
  const [user, pass] = [id, secret].map((v) => encodeURIComponent(v).replace(/%20/g, "+"));
  return { form: {}, headers: { authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}` } };
}

export async function getOAuthClient(db: Database, id: string) {
  const [row] = await db.select().from(oauthClients).where(eq(oauthClients.id, id));
  return row ?? null;
}
