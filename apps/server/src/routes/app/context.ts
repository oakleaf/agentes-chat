import type { Adapters } from "@agenteschat/adapters";
import { type Config, connectorOAuthApps } from "@agenteschat/config";
import type { Database } from "@agenteschat/db";
import {
  type ActionServices,
  type AiStatusDeps,
  attachmentDisposition,
  baseUrlFor,
  type ConnectorTriggerDeps,
  closedRefusal,
  composioConnectorsOf,
  connectOverHttp,
  ForbiddenError,
  getMembership,
  hostOrigin,
  MisconfiguredError,
  OrgDeletingError,
  type OutsideChannel,
  orgStanding,
  phoneJoinsCalls,
  type RoutineDeps,
  type RoutineHookConfig,
  type RoutineHookDeps,
  requireAgentDetails,
  withComposio,
} from "@agenteschat/engine";
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { createMiddleware } from "hono/factory";
import { type Auth, type SessionUser, sessionOf, sessionUser, signInPageUrl } from "../../auth";
import { apiError, errorResponse, validationHook } from "../../http/errors";
import { trustedLoopbackOrigin } from "../../http/native-hosts";
import type { Logger } from "../../logger";
import type { AppExtras } from "./extras";

export interface AppDeps {
  db: Database;
  auth: Auth;
  config: Config;
  adapters: Adapters;
  /** Wakes the in-process workers after something was enqueued (lower latency than the poll interval). */
  wakeWorkers?: () => void;
  /** Backend services (see `extras.ts`). */
  extras?: AppExtras;
  /** Other systems' approval channels (`APPROVAL_CHANNELS`, ADR 0273). */
  outsideChannels?: OutsideChannel[];
  log?: Logger;
}

export type AppEnv = { Variables: { user: SessionUser } };

/** Where webhook routines' addresses point and the secret their tokens derive from (ADR 0106). */
export const hookConfig = (config: Config): RoutineHookConfig => ({
  publicUrl: config.PUBLIC_URL,
  secret: config.AGENTES_SECRET,
});

/** What a webhook routine's address needs: the keys that seal its signing secret and the rate limiter too. */
export const routineHookDeps = (deps: AppDeps): RoutineHookDeps => ({
  db: deps.db,
  hooks: hookConfig(deps.config),
  keyWrappers: [deps.adapters.keyWrapper],
  rateLimiter: deps.adapters.rateLimiter,
  pubsub: deps.adapters.pubsub,
});

/** How routines reach a connection's service to register their connector events (ADR 0130), as connectors do. */
export const routineConnectorDeps = (deps: AppDeps): ConnectorTriggerDeps => {
  const composio = composioConnectorsOf(deps.adapters.mail);
  return {
    db: deps.db,
    keyWrappers: [deps.adapters.keyWrapper],
    oauthApps: connectorOAuthApps(deps.config),
    publicUrl: deps.config.PUBLIC_URL,
    http: deps.extras?.http,
    resolveHost: deps.extras?.resolveHost,
    connect: withComposio(deps.extras?.mcpConnect ?? connectOverHttp, composio),
    composio,
  };
};

/** What a routine's changes need from the server, as its page's route passes them. */
export const routineDepsOf = (deps: AppDeps): RoutineDeps => ({
  db: deps.db,
  pubsub: deps.adapters.pubsub,
  context: deps.extras?.context,
  mail: deps.adapters.mail,
  hooks: hookConfig(deps.config),
  connectors: routineConnectorDeps(deps),
});

/** What the right hand's catalog actions need from the server, as each screen's route passes it (`ActionServices`). */
export const actionServices = (deps: AppDeps): ActionServices => {
  const connectors = routineConnectorDeps(deps);
  return {
    hooks: routineHookDeps(deps),
    routines: { context: deps.extras?.context, mail: deps.adapters.mail, hooks: hookConfig(deps.config), connectors },
    connectors,
    mail: {
      keyWrappers: connectors.keyWrappers,
      mail: deps.adapters.mail,
      publicUrl: deps.config.PUBLIC_URL,
      resolveHost: deps.extras?.resolveHost,
    },
    ...(deps.extras?.artifacts ? { artifacts: deps.extras.artifacts } : {}),
    hub: deps.extras?.sandbox?.machines?.hub ?? null,
    calls: deps.extras?.calls,
  };
};

/**
 * Where a link for the person acting through this request points (ADR 0194): its registered host, else `PUBLIC_URL`.
 * Without a trailing slash.
 */
export const requestBaseUrl = (deps: Pick<AppDeps, "db" | "config">, headers: Headers) =>
  baseUrlFor(deps.db, deps.config.PUBLIC_URL, headers.get("host"));

/**
 * The server's own loopback origin when this request came to it while people use `PUBLIC_URL` (a native server,
 * ADR 0265 §5), else null: what must come back to the origin it started at (an MCP server's sign-in and the callback's
 * landing) goes there. Grants nothing: the Host only picks which of the server's own origins answers.
 */
export function requestLoopback(config: Config, headers: Headers): string | null {
  const origin = trustedLoopbackOrigin(config);
  return origin && headers.get("host")?.toLowerCase() === new URL(origin).host ? origin : null;
}

/** Allowed browser origins for state-changing requests and WebSocket upgrades. */
export function allowedOrigins(config: Config): Set<string> {
  return new Set([
    new URL(config.PUBLIC_URL).origin,
    ...(config.EXTRA_TRUSTED_ORIGINS ?? []),
    ...(config.NODE_ENV === "development" ? ["http://localhost:5173"] : []),
  ]);
}

/**
 * Header the phone app sends instead of an `Origin` (ADR 0035). A browser
 * can't send it cross-site without a CORS preflight, and no CORS rule allows it
 * (the waiting list's allows `content-type` and the bot check; the AI apps'
 * endpoints, `/mcp`, `/api/oauth/*` and their discovery, allow the MCP and
 * OAuth headers with no credentials), so it can't be forged by a web page.
 */
export const APP_CLIENT_HEADER = "x-agentes-client";
export const MOBILE_CLIENT = "mobile";
/** The phone app asked (`X-Agentes-Client: mobile`, which no web page can send). */
export const fromApp = (c: { req: { header: (name: string) => string | undefined } }) =>
  c.req.header(APP_CLIENT_HEADER) === MOBILE_CLIENT;
/** The phone app's version, on each of its requests (`appVersionOf`). */
export const APP_VERSION_HEADER = "x-agentes-app-version";

/** The phone app's version from its header, or null when absent or not shaped like one (`0.1.30`, `1.2.0-rc.1`). */
export function appVersionOf(headers: Headers): string | null {
  const version = headers.get(APP_VERSION_HEADER);
  return version && /^[0-9A-Za-z.+-]{1,32}$/.test(version) ? version : null;
}

/** This request's app can join calls: anything but a phone app too old to (`phoneJoinsCalls`). */
export const joinsCalls = (headers: Headers) =>
  headers.get(APP_CLIENT_HEADER) !== MOBILE_CLIENT || phoneJoinsCalls(appVersionOf(headers));

/**
 * Each phone session's last request, by session token: whether its app joins calls. The app's socket sends no
 * version, so a ring on it reads its session's here (`sessionJoinsCalls`).
 * ponytail: per process and capped, so a session with no request here yet (another replica's, one since a restart,
 * one past the cap) reads as one that joins; keep it on the session row if that ever matters.
 */
const phoneSessions = new Map<string, boolean>();
const PHONE_SESSIONS_KEPT = 20_000;

function notePhoneSession(token: string, headers: Headers) {
  if (headers.get(APP_CLIENT_HEADER) !== MOBILE_CLIENT) return;
  phoneSessions.delete(token);
  phoneSessions.set(token, joinsCalls(headers));
  if (phoneSessions.size > PHONE_SESSIONS_KEPT) phoneSessions.delete(phoneSessions.keys().next().value as string);
}

/** Whether the app behind this session joins calls, as its last request here said; any session not seen does. */
export const sessionJoinsCalls = (token: string) => phoneSessions.get(token) ?? true;

/**
 * CSRF rule for state-changing requests and WebSocket upgrades: with an
 * `Origin`, it must be one of ours (`origins`, or this request's registered host's, `hostOrigin`); without one, only
 * the phone app (`X-Agentes-Client: mobile`) gets through. Either way the session still comes from the cookie.
 */
export async function requestOriginAllowed(db: Database, origins: Set<string>, headers: Headers): Promise<boolean> {
  const origin = headers.get("origin");
  if (origin) return origins.has(origin) || origin === (await hostOrigin(db, headers));
  return headers.get(APP_CLIENT_HEADER) === MOBILE_CLIENT;
}

/**
 * The app API (`/api/app/*`) is private to our own web and phone apps:
 * cookie session, CSRF protection, free to change between versions.
 * Documented in the OpenAPI document so the apps can generate a typed client.
 */
/**
 * POSTs to these paths may also be `multipart/form-data` (file uploads); the origin check still applies.
 * One list for every app router: each router's middleware runs for every `/api/app/*` request.
 */
export const MULTIPART_PATHS = [
  /\/organizations\/[^/]+\/artifacts(\/[^/]+)?\/files$/,
  // A picture dropped on a live file (ADR 0196 §8).
  /\/organizations\/[^/]+\/artifacts\/[^/]+\/assets$/,
  // The app's picture of the place a comment points at in a picture, a video or a PDF (ADR 0208).
  /\/organizations\/[^/]+\/artifacts\/[^/]+\/marks$/,
  /\/organizations\/[^/]+\/imports\/files$/,
  /\/organizations\/[^/]+\/channels\/[^/]+\/voice$/,
  /\/feedback\/files$/,
];
/** One part of a file uploaded in parts (ADR 0328): its bytes as they are, which no page of another site can send. */
export const FILE_PART_PATH = /\/organizations\/[^/]+\/uploads\/[^/]+\/parts\/\d+$/;
/** Multipart overhead allowed on top of an uploaded file itself. */
export const MULTIPART_SLACK_BYTES = 64 * 1024;

export function createAppRouter(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook<AppEnv>() });
  const origins = allowedOrigins(deps.config);

  // CSRF: cookies ride along on cross-site requests, so every state-changing
  // request must come from our own origin (or the phone app, see
  // `requestOriginAllowed`) and be JSON (a plain HTML form can't send it).
  app.use("*", async (c, next) => {
    if (c.req.method === "GET" || c.req.method === "HEAD") return next();
    if (!(await requestOriginAllowed(deps.db, origins, c.req.raw.headers))) {
      return apiError(c, 403, "bad_origin", "Cross-origin request refused");
    }
    const type = c.req.header("content-type") ?? "";
    const upload =
      c.req.method === "POST" &&
      type.startsWith("multipart/form-data") &&
      MULTIPART_PATHS.some((p) => p.test(c.req.path));
    const part = c.req.method === "PUT" && type === "application/octet-stream" && FILE_PART_PATH.test(c.req.path);
    if (c.req.method !== "DELETE" && !type.startsWith("application/json") && !upload && !part) {
      return apiError(c, 415, "unsupported_media_type", "Send JSON");
    }
    return next();
  });
  return app;
}

/** Requires a signed-in person; exposes it as `c.get("user")`. */
export function requireSession(auth: Auth) {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (c.get("user")) return next();
    const session = await sessionOf(auth, c.req.raw.headers);
    if (!session) return apiError(c, 401, "unauthorized", "Sign in to continue");
    notePhoneSession(session.session.token, c.req.raw.headers);
    c.set("user", session.user as SessionUser);
    await next();
  });
}

/** What an agent's page reads about how it works, under `/organizations/{orgId}/agents/{agentId}/{part}`. */
const AGENT_DETAIL_READS = new Set([
  "access",
  "approval-rules",
  "browser",
  "databases",
  "learned-skills",
  "mail",
  "memories",
  "merge-repositories",
  "repositories",
  "scopes",
  "skills",
  "usage",
]);

/**
 * Before the routes that read how an agent works: only who sees its details (`requireAgentDetails`) gets them,
 * whichever route answers. `memories?about=me` stays open: what it learned from the viewer is theirs to see.
 */
export function agentDetailsGate(deps: Pick<AppDeps, "auth" | "db">) {
  const session = requireSession(deps.auth);
  return createMiddleware<AppEnv>(async (c, next) => {
    const orgId = c.req.param("orgId");
    const agentId = c.req.param("agentId");
    const part = c.req.param("part");
    if (
      c.req.method !== "GET" ||
      !orgId ||
      !part ||
      !AGENT_DETAIL_READS.has(part) ||
      !z.uuid().safeParse(agentId).success ||
      (part === "memories" && c.req.query("about") === "me")
    ) {
      return next();
    }
    return session(c, async () => {
      await requireAgentDetails(deps.db, c.get("user").id, orgId, agentId as string);
      await next();
    });
  });
}

/**
 * What a workspace being deleted still takes (ADR 0088 §7): restoring or deleting it, the person's own settings there,
 * their inbox and what they read, opening a DM it already has (`openDm` starts none then), the payer's way to its
 * invoices and card (`billing-link`) and their move of its plan to another workspace (`plan-move`).
 */
const OPEN_WHILE_DELETING =
  /\/organizations\/[^/]+\/(?:deletion(?:\/code)?|me(?:\/.*)?|notification-prefs|notifications\/.+|(?:channels|threads)\/[^/]+\/read|dms|billing-link|plan-move)$/;

/**
 * Before every route under a workspace: one being deleted reads as ever but changes nothing, so any write but leaving it
 * and those `OPEN_WHILE_DELETING` names answers `org.deleting`. Only its members hear why: anyone else gets what the
 * route says to them. A suspended one is left to the routes, which refuse it everything.
 */
export function readOnlyWhileDeleting(deps: Pick<AppDeps, "auth" | "db">) {
  const session = requireSession(deps.auth);
  return createMiddleware<AppEnv>(async (c, next) => {
    const orgId = c.req.param("orgId");
    if (c.req.method === "GET" || c.req.method === "HEAD" || !orgId || !z.uuid().safeParse(orgId).success)
      return next();
    const refusal = closedRefusal(await orgStanding(deps.db, orgId));
    if (!(refusal instanceof OrgDeletingError) || OPEN_WHILE_DELETING.test(c.req.path)) return next();
    return session(c, async () => {
      const me = c.get("user").id;
      const leaving = c.req.method === "DELETE" && c.req.path.endsWith(`/members/${me}`);
      if (leaving || !(await getMembership(deps.db, me, orgId))) return next();
      throw refusal;
    });
  });
}

/** The sign-in page, coming back to this request's path once signed in (on the origin the browser asked). */
export function signInPage(requestUrl: string) {
  const { pathname, search } = new URL(requestUrl, "http://localhost");
  return signInPageUrl({ redirect: pathname + search });
}

/**
 * Before `requireSession` on a browser navigation that needs a session (a provider's return from installing or
 * connecting): with none in this browser, the sign-in page first, and the return finishes once signed in. Never the
 * API's JSON 401 on screen.
 */
export function signInFirst(auth: Auth) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get("user") ?? (await sessionUser(auth, c.req.raw.headers));
    if (!user) return c.redirect(signInPage(c.req.url), 302);
    c.set("user", user);
    await next();
  });
}

/**
 * Why a provider's return (`?connector_error=`, `?github_app_error=`) failed, as a code the app says
 * (`oauthReturnText`): never the error's own message. `refusals`: codes that go back as they are. "misconfigured":
 * the provider refused this server's own OAuth app, which no retry fixes. "failed" is anything else.
 */
export function oauthFailure(error: unknown, refusals: readonly string[] = []): string {
  if (error instanceof MisconfiguredError) return "misconfigured";
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && refusals.includes(code)) return code;
  if (code === "oauth.link_expired") return "expired";
  if (code === "oauth.link_used") return "used";
  if (code === "oauth.other_account") return "other_account";
  if (code === "github_app.not_visible") return "not_visible";
  if (code === "github_app.other_workspace") return "other_workspace";
  if (code === "github_app.installed_outside") return "installed_outside";
  if (code === "github_app.owner_required") return "owner_required";
  if (code === "github_app.owner_unknown") return "owner_unknown";
  return error instanceof ForbiddenError ? "not_allowed" : "failed";
}

/** Back to `landing` on our site (`base`, the OAuth state's `returnTo` else "/") with why the return failed. */
export const oauthFailedUrl = (base: string, landing: string, param: string, reason: string) =>
  `${base}${landing}${landing.includes("?") ? "&" : "?"}${param}=${encodeURIComponent(reason)}`;

// ── Shared OpenAPI pieces ─────────────────────────────────────────────────────

export const security = [{ session: [] }];
export const errors = {
  400: errorResponse("Invalid request"),
  401: errorResponse("Not signed in"),
  403: errorResponse("Not allowed"),
  404: errorResponse("Not found"),
  409: errorResponse("Conflict"),
};
export const json = <T extends z.ZodType>(schema: T, description = "OK") => ({
  description,
  content: { "application/json": { schema } },
});
export const body = <T extends z.ZodType>(schema: T) => ({
  required: true,
  content: { "application/json": { schema } },
});
export const OrgParams = z.object({ orgId: z.uuid().openapi({ param: { name: "orgId", in: "path" } }) });
export const noContent = { 204: { description: "Done" } };

/** A download's headers: always an attachment, never sniffed as another type, never run as a page. */
export const attachmentHeaders = (file: { contentType: string; filename: string }) => ({
  "content-type": file.contentType,
  "content-disposition": attachmentDisposition(file.filename),
  "x-content-type-options": "nosniff",
  "content-security-policy": "sandbox",
});

/** A zip's headers, for one made as it is sent: kept nowhere, its bytes left as they are. */
export const zipHeaders = (filename: string) => ({
  ...attachmentHeaders({ contentType: "application/zip", filename }),
  "cache-control": "private, no-store, no-transform",
});

export const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** A person's key tests per hour: more than any real setup, too few to sort a list of stolen keys into live and dead. */
const KEY_TESTS = { limit: 30, windowMs: 60 * 60_000 };

/** The gateway that tests a key for this person now; none past `KEY_TESTS`, and the key then saves unchecked. */
export async function keyTester(deps: AppDeps, userId: string) {
  const gateway = deps.extras?.context?.gateway;
  if (!gateway) return undefined;
  return (await deps.adapters.rateLimiter.consume(`key-test:${userId}`, KEY_TESTS)).allowed ? gateway : undefined;
}

/** What the AI status reads (`ai-status.ts`) besides the database; undefined while no gateway is configured. */
export function aiCheckOf(deps: AppDeps): Omit<AiStatusDeps, "db"> | undefined {
  const gateway = deps.extras?.context?.gateway;
  return gateway ? { gateway, machines: deps.extras?.sandbox?.machines?.hub ?? null } : undefined;
}

/** What the AI status reads (`ai-status.ts`): the gateway's key check and the computers' status. */
export function aiStatusDeps(deps: AppDeps): AiStatusDeps {
  const ai = aiCheckOf(deps);
  if (!ai) throw new Error("The model gateway isn't configured on this server");
  return { db: deps.db, ...ai };
}
