import { connectorOAuthApps } from "@agenteschat/config";
import {
  abandonComposioOAuth,
  agentScopesFor,
  appOAuthRedirect,
  BUILTIN_SCOPES,
  type ConnectorDeps,
  completeOAuth,
  composioConnectorsOf,
  composioUsageOf,
  connectionFor,
  connectionViewFor,
  connectOverHttp,
  connectorGrantValidator,
  connectorListing,
  connectorsInReview,
  createApiKeyConnection,
  desktopBackPage,
  desktopOAuthRedirect,
  desktopReturnPath,
  finishMeetingGoogle,
  GITHUB_APP_AUTH,
  isAgentesCloud,
  isAppReturn,
  isDesktopReturn,
  isRelayRedirect,
  issuerRefusal,
  isViewReturn,
  listConnections,
  listGitHubAppInstallations,
  MEETING_GOOGLE_STATE,
  moveConnectionToTeam,
  NotFoundError,
  openOnComputer,
  peekOAuthState,
  personalAgents,
  relayArmAgain,
  relayDone,
  relayReady,
  renameConnection,
  revokeAtProvider,
  revokeConnection,
  setAgentScopes,
  settleConnectCards,
  startOAuth,
  takeConnectionOffAgent,
  uninstallInstallation,
  ValidationError,
  viewOAuthRedirect,
  wakeConnectCards,
  withComposio,
} from "@agenteschat/engine";
import { createRoute, z } from "@hono/zod-openapi";
import { sessionUser } from "../../auth";
import { isExpectedError } from "../../http/errors";
import { trustedLoopbackOrigin } from "../../http/native-hosts";
import { githubAccess } from "../github-app";
import {
  afterOAuthConnected,
  customDepsOf,
  InitialAgentIds,
  OthersQuery,
  Outcome,
  Personal,
  ViaComputer,
} from "./connectors-custom";
import {
  type AppDeps,
  body,
  createAppRouter,
  errors,
  json,
  noContent,
  OrgParams,
  oauthFailedUrl,
  oauthFailure,
  requestLoopback,
  requireSession,
  security,
  signInPage,
} from "./context";
import { meetingGoogleDeps } from "./meeting-google";

const tags = ["Connectors"];
/** Refusals of one account's sign-in that the callback hands back as their code (`connector_error=other_account`). */
const ACCOUNT_REFUSALS = [
  "connector.other_account",
  "connector.account_unknown",
  "connector.gone",
  "connector.unfinished",
  "connector.unavailable",
  "meeting_google.taken",
];
/** Errors of our own the callback sets before anything is traded, handed back as they are (not as a cancel). */
const OWN_RETURN_ERRORS = new Set(["connector.unfinished", "connector.wrong_issuer", "connector.missing_issuer"]);

const Connection = z
  .object({
    id: z.uuid(),
    connector: z.string(),
    label: z.string(),
    serverUrl: z.string(),
    authType: z.string().openapi({
      description:
        "`oauth`, `api_key`, `none`, `github_app`: GitHub through the workspace's GitHub App installations alone (ADR 0156), whose accounts are `accountLabel`; it has no Reconectar. `client_credentials`: a server by address one agent signs in to as itself (ADR 0270), on that agent alone (`agentIds`); `aws_role`: the same, by the agent's own AWS role (ADR 0271).",
    }),
    accountLabel: z.string().nullable(),
    tokenExpiresAt: z.string().nullable(),
    createdAt: z.string(),
    revokedAt: z.string().nullable(),
    reconnectAdds: z.array(z.string()).openapi({
      description:
        "OAuth scopes this sign-in lacks that the connector asks for now (GitHub's `project`): reconnecting adds them.",
    }),
    status: z.enum(["active", "needs_reconnect"]).openapi({
      description:
        "`needs_reconnect`: its sign-in stopped working (a refresh refused, a 401): no tools until reconnected.",
    }),
    ownerUserId: z.string().nullable().openapi({
      description:
        "A personal connection's person (ADR 0099 addendum): only they see its details and give it to agents, and its tools serve runs that person is behind. Someone else's comes with its service, name and person only (no address, account or sign-in), to who manages connectors. Null: the team's.",
    }),
    agentIds: z.array(z.uuid()).optional().openapi({
      description:
        "A personal connection's agents (a grant of their own on it), in the list only; an agent's own connection's one agent (ADR 0270).",
    }),
  })
  .openapi("ConnectorConnection");

const ScopeInfo = z.object({ id: z.string(), label: z.string(), description: z.string(), sensitive: z.boolean() });

const CatalogEntry = z
  .object({
    id: z.string(),
    label: z.string(),
    description: z.string(),
    kind: z.enum(["catalog", "remote_mcp"]).openapi({
      description:
        "`catalog`: our connector with its own scopes; `remote_mcp`: a server connected by its address in one click, the vendor's MCP server or the service through Composio (`via`).",
    }),
    category: z.enum([
      "dev",
      "product",
      "docs",
      "data",
      "payments",
      "sales",
      "support",
      "marketing",
      "automation",
      "social",
    ]),
    auth: z.array(z.enum(["oauth", "api_key"])),
    oauthConfigured: z
      .boolean()
      .openapi({ description: "Signs in with OAuth here: our OAuth app, the vendor's MCP OAuth, or Composio's." }),
    available: z.boolean().openapi({ description: "Can be connected on this server." }),
    soon: z.boolean().openapi({
      description: "A connector whose vendor hasn't approved agentes.chat yet: listed, not connectable.",
    }),
    needsApp: z.boolean().optional().openapi({
      description:
        "A connector of ours that signs in only through a developer app this self-hosted server hasn't registered (its `CONNECTOR_*` variables).",
    }),
    address: z.enum(["optional", "required"]).optional().openapi({
      description: "A git host at an address of one's own: the connect form asks for it or offers it",
    }),
    via: z.literal("composio").optional().openapi({
      description:
        "Connects through Composio (ADR 0107): its page signs in. Unavailable when this server has no `COMPOSIO_API_KEY`.",
    }),
    serverUrl: z.string().openapi({
      description:
        "Where it connects, by the way this server picked: a `remote_mcp` entry's address goes to `POST …/connectors/custom`.",
    }),
    iconUrl: z.string().nullable().openapi({
      description:
        "Brand icon served by the web app, null for a monogram: `/connectors/…` has one color, drawn in `brandColor`, and `/brands/…` keeps its maker's colors.",
    }),
    brandColor: z.string().nullable().openapi({ description: "Tint of the icon; null = the ink." }),
    scopes: z.array(ScopeInfo),
    tools: z.array(z.object({ name: z.string(), scope: z.string(), sensitive: z.boolean() })),
  })
  .openapi("Connector");

const Grant = z.object({ connectionId: z.uuid().nullable(), scope: z.string() }).openapi("ScopeGrant");

/**
 * Removes a connection (`DELETE …/connectors/{id}`, and the MCP's `connect` disconnect): who may remove it is checked
 * before anything is undone at GitHub, then its token is revoked at the provider where it can be.
 */
export async function disconnectConnection(
  deps: AppDeps,
  connectorDeps: ConnectorDeps,
  userId: string,
  orgId: string,
  connectionId: string,
) {
  const { db } = deps;
  await connectionFor(db, userId, orgId, connectionId, "remove");
  const rows = await listConnections(db, userId, orgId, { others: true });
  const github = githubAccess(deps);
  const githubApp = github.app;
  if (githubApp && rows.find((r) => r.id === connectionId)?.authType === GITHUB_APP_AUTH) {
    for (const i of await listGitHubAppInstallations(db, userId, orgId)) {
      await uninstallInstallation(githubApp, github.http, i.installationId);
    }
  }
  await revokeAtProvider(connectorDeps, orgId, connectionId).catch(() => false);
  await revokeConnection(db, userId, orgId, connectionId, connectorDeps.composio);
}

/**
 * Connectors in two layers (ADR 0016): the organization connects an MCP server once
 * (OAuth or API key, stored encrypted); each agent gets a subset of its
 * scopes. Also lists the built-in scopes.
 */
export function connectorRoutes(deps: AppDeps) {
  const { db, config, adapters } = deps;
  const app = createAppRouter(deps);
  app.use("/organizations/*", requireSession(deps.auth));
  // The OAuth callback is a browser navigation: from the web app it carries our session; from the phone app
  // (the system browser) it doesn't, and it only hands the code back to the app (see the callback).
  const session = requireSession(deps.auth);
  app.use("/connectors/*", (c, next) =>
    c.req.path.endsWith("/connectors/oauth/callback") ? next() : session(c, next),
  );
  const oauthApps = connectorOAuthApps(config);
  const inReview = connectorsInReview(oauthApps, isAgentesCloud(config.PUBLIC_URL), config.CONNECTOR_META_ADS_APPROVED);
  const composio = composioConnectorsOf(adapters.mail);
  const connectorDeps: ConnectorDeps = {
    db,
    inReview,
    keyWrappers: [adapters.keyWrapper],
    oauthApps,
    publicUrl: config.PUBLIC_URL,
    loopbackUrl: trustedLoopbackOrigin(config),
    http: deps.extras?.http,
    resolveHost: deps.extras?.resolveHost,
    log: deps.log,
    pubsub: adapters.pubsub,
    // A sign-in's account is asked of the server before it's stored (two accounts are told apart by it).
    connect: withComposio(deps.extras?.mcpConnect ?? connectOverHttp, composio),
    composio,
    onConnected: (connection) => void settleConnectCards({ db, pubsub: adapters.pubsub }, connection),
  };

  app.openapi(
    createRoute({
      method: "get",
      path: "/connectors/catalog",
      tags,
      security,
      summary:
        "Connectors agentes.chat knows (ours and one-click MCP servers), their scopes and tools; plus built-in scopes",
      responses: {
        200: json(z.object({ connectors: z.array(CatalogEntry), builtinScopes: z.array(ScopeInfo) })),
        401: errors[401],
      },
    }),
    (c) =>
      c.json(
        {
          connectors: connectorListing({
            oauthApps,
            mail: adapters.mail,
            composio,
            cloud: isAgentesCloud(config.PUBLIC_URL),
            inReview,
          }),
          builtinScopes: Object.entries(BUILTIN_SCOPES).map(([id, s]) => ({
            id,
            label: s.label,
            description: s.description,
            sensitive: s.sensitive === true,
          })),
        },
        200,
      ),
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/organizations/{orgId}/connectors",
      tags,
      security,
      summary: "Connected MCP servers (no secrets)",
      description:
        "The team's connections and the person's own personal ones. With `others=1`, for who manages connectors, also everyone else's personal ones, with only their service, name and person.",
      request: { params: OrgParams, query: OthersQuery },
      responses: { 200: json(z.object({ connections: z.array(Connection) })), ...errors },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { orgId } = c.req.valid("param");
      const others = c.req.valid("query").others === "1";
      const rows = await listConnections(db, userId, orgId, { others });
      const agents = await personalAgents(db, orgId, rows);
      return c.json({ connections: rows.map((r) => connectionViewFor(r, userId, agents)) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors",
      tags,
      security,
      summary: "Connect with an API key (the team's by admins, a personal one by any member)",
      description:
        "Replaces an existing connection of the same connector and owner (the team, or the person with `personal`); agents keep their grants. A first connection is no agent's but `initialAgentIds`', whole (`connector:*`); sensitive tools still ask for approval.",
      request: {
        params: OrgParams,
        body: body(
          z.object({
            connector: z.string(),
            apiKey: z.string().min(8).max(2000).optional(),
            label: z.string().max(80).optional(),
            personal: Personal,
            initialAgentIds: InitialAgentIds,
            serverUrl: z
              .string()
              .max(300)
              .optional()
              .openapi({ description: "A git host of one's own (GitLab, a git server): its address" }),
          }),
        ),
      },
      responses: { 201: json(Connection, "Created"), ...errors },
    }),
    async (c) => {
      const row = await createApiKeyConnection(
        connectorDeps,
        c.get("user").id,
        c.req.valid("param").orgId,
        c.req.valid("json"),
      );
      return c.json(connectionViewFor(row, c.get("user").id), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "patch",
      path: "/organizations/{orgId}/connectors/{connectionId}",
      tags,
      security,
      summary: "Rename a connection, any kind, or move a personal one to the team",
      description:
        "`label`: 1 to 80 characters, and no other live connection of the workspace has it (409 `connector.label_taken`). Its tools keep their names, so grants and denials of single tools keep applying. The team's by who manages connectors, a personal one by its person. `personal: false` moves the person's own connection to the team, when they also manage connectors (409 when the team already has that catalog connector).",
      request: {
        params: OrgParams.extend({ connectionId: z.uuid() }),
        body: body(z.object({ label: z.string().max(200).optional(), personal: z.literal(false).optional() })),
      },
      responses: { 200: json(Connection), ...errors },
    }),
    async (c) => {
      const { orgId, connectionId } = c.req.valid("param");
      const userId = c.get("user").id;
      const { label, personal } = c.req.valid("json");
      let row = label === undefined ? null : await renameConnection(db, userId, orgId, connectionId, label);
      if (personal === false) row = await moveConnectionToTeam(db, userId, orgId, connectionId);
      if (!row) throw new ValidationError("Nothing to change: send a label, or personal: false");
      return c.json(connectionViewFor(row, userId), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "delete",
      path: "/organizations/{orgId}/connectors/{connectionId}",
      tags,
      security,
      summary: "Disconnect (agents lose its scopes)",
      description:
        "The team's by who manages connectors; a personal one by its person, or by who manages connectors. GitHub (ADR 0156): an account's connection in a workspace with GitHub App installations stays as GitHub through the app alone (`authType: github_app`, the same id, grants kept); disconnecting that removes the installations too, and uninstalls the app from their GitHub accounts.",
      request: { params: OrgParams.extend({ connectionId: z.uuid() }) },
      responses: { 204: noContent[204], ...errors },
    }),
    async (c) => {
      const { orgId, connectionId } = c.req.valid("param");
      await disconnectConnection(deps, connectorDeps, c.get("user").id, orgId, connectionId);
      return c.body(null, 204);
    },
  );

  app.openapi(
    createRoute({
      method: "delete",
      path: "/organizations/{orgId}/connectors/{connectionId}/agents/{agentId}",
      tags,
      security,
      summary: "Take a connection off one agent",
      description:
        "Its person, who manages connectors or agents, or the agent's owner. Every grant the agent has on it goes; the connection stays. Someone else's personal connection reads as not found to anyone else.",
      request: { params: OrgParams.extend({ connectionId: z.uuid(), agentId: z.uuid() }) },
      responses: { 204: noContent[204], ...errors },
    }),
    async (c) => {
      const { orgId, connectionId, agentId } = c.req.valid("param");
      await takeConnectionOffAgent(db, c.get("user").id, orgId, connectionId, agentId);
      return c.body(null, 204);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors/{connector}/oauth/start",
      tags,
      security,
      summary:
        "Start connecting over OAuth (the team's by admins, a personal one by any member); open the returned URL",
      request: {
        params: OrgParams.extend({ connector: z.string() }),
        body: body(
          z.object({
            personal: Personal,
            initialAgentIds: InitialAgentIds,
            returnTo: z.string().max(500).optional().openapi({
              description:
                'Path to land on afterwards; "app:connectors" from the phone app, "desktop:" + the path from the desktop app\'s window (the callback hands the code back to the app, which finishes with `oauth/complete`).',
            }),
            viaComputer: ViaComputer,
          }),
        ),
      },
      responses: {
        200: json(
          z.object({
            authorizeUrl: z.string(),
            via: z.literal("computer").optional().openapi({
              description:
                "An MCP-native sign-in that returns through the person's desktop app (ADR 0299), as `POST …/connectors/custom` says.",
            }),
            pendingId: z.uuid().optional(),
          }),
        ),
        ...errors,
      },
    }),
    async (c) => {
      const { orgId, connector } = c.req.valid("param");
      // Asked at the server's loopback origin: an MCP server's sign-in comes back there (ADR 0265 §5).
      const atLoopback = requestLoopback(config, c.req.raw.headers) !== null;
      const { authorizeUrl, via, pendingId } = await startOAuth(
        { ...connectorDeps, atLoopback },
        c.get("user").id,
        orgId,
        connector,
        c.req.valid("json"),
      );
      return c.json({ authorizeUrl, ...(via ? { via, pendingId } : {}) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/connectors/oauth/relay-ready",
      tags,
      security,
      summary: "The desktop app listens for a sign-in through the computer (its window says it, ADR 0299)",
      description:
        "Sent by the desktop app's window when told of a sign-in (`connector.relay.arm`), whichever workspace it shows: `device` is this computer's name and `deviceId` the app's for this run; `busy` when its port is taken by another program. Said to the person's open screens as `connector.relay.ready`. The sign-in must be the caller's own and still waiting, else a 404 (`connector.relay_gone`).",
      request: {
        body: body(
          z.object({
            pendingId: z.uuid(),
            device: z.string().trim().min(1).max(64),
            deviceId: z.string().regex(/^[a-f0-9]{16,64}$/),
            busy: z.literal(true).optional(),
          }),
        ),
      },
      responses: { 204: noContent[204], ...errors },
    }),
    async (c) => {
      await relayReady(connectorDeps, c.get("user").id, c.req.valid("json"));
      return c.body(null, 204);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors/oauth/relay-open",
      tags,
      security,
      summary: "Open a sign-in through the computer on one of the person's computers (ADR 0299)",
      description:
        "From another screen (the phone, another computer's browser): the desktop app that answered `deviceId` opens `authorizeUrl` in its computer's browser and catches the return there; the window finishes it with its session. `authorizeUrl` must be this sign-in's own (its state, at its authorization endpoint): a 400 `connector.relay_url` otherwise. The sign-in must be the caller's and still waiting, else a 404 (`connector.relay_gone`).",
      request: {
        params: OrgParams,
        body: body(
          z.object({
            pendingId: z.uuid(),
            authorizeUrl: z.string().max(8192),
            deviceId: z.string().regex(/^[a-f0-9]{16,64}$/),
          }),
        ),
      },
      responses: { 204: noContent[204], ...errors },
    }),
    async (c) => {
      await openOnComputer(connectorDeps, c.get("user").id, c.req.valid("param").orgId, c.req.valid("json"));
      return c.body(null, 204);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors/oauth/relay-arm",
      tags,
      security,
      summary: "Tell the person's desktop apps of a sign-in through the computer again (ADR 0299)",
      description:
        "The screen that waits asks when the person comes back to it, or presses Check again: a desktop app opened or installed after the sign-in started hears `connector.relay.arm` now and answers with `relay-ready`. The sign-in must be the caller's, in this workspace and still waiting, else a 404 (`connector.relay_gone`).",
      request: { params: OrgParams, body: body(z.object({ pendingId: z.uuid() })) },
      responses: { 204: noContent[204], ...errors },
    }),
    async (c) => {
      const { orgId } = c.req.valid("param");
      await relayArmAgain(connectorDeps, c.get("user").id, orgId, c.req.valid("json").pendingId);
      return c.body(null, 204);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/connectors/oauth/callback",
      tags,
      security,
      summary: "OAuth redirect target (browser navigation)",
      description:
        "Validates state and PKCE, stores the tokens encrypted, then redirects to the web app with `connected` and `outcome` (`connected`, `reconnected`, `same_account`). It lands back on the page that started it; a Reconectar that signed in to another account comes back with `connector_error=connector.other_account`, one whose account couldn't be checked with `connector.account_unknown` (try again), one for an account disconnected meanwhile with `connector.gone`. An MCP sign-in's code whose `iss` (RFC 9207) names another authorization server comes back with `connector_error=connector.wrong_issuer`, and one with no `iss` from a server that says it always sends it with `connector.missing_issuer`; nothing is traded. When the provider refuses this server's own OAuth app (its client id or secret is wrong, which is logged as an error), it comes back with `connector_error=misconfigured` and `connector`, the connector's id. Composio's return (ADR 0107) adds `status` and `connected_account_id`, which stands for the code: it must be the account the link made, and `status=failed` comes back as `connector.unfinished`. Started in the desktop app's window: to the browser page `/desktop/back`, whose fragment carries the app's link `agenteschat://desktop/connectors/oauth` with `org` and `state` and `code` (or `error`).",
      request: {
        query: z.object({
          state: z.string().optional(),
          code: z.string().optional(),
          error: z.string().optional(),
          status: z.string().optional(),
          connected_account_id: z.string().max(200).optional(),
          iss: z.string().max(2000).optional(),
        }),
      },
      responses: { 302: { description: "Back to the web app" }, ...errors },
    }),
    async (c) => {
      const query = c.req.valid("query");
      const started = query.state ? await peekOAuthState(connectorDeps, query.state) : null;
      // Composio's return: its account stands for the code, and a sign-in that failed there is an error. A code whose
      // `iss` isn't its sign-in's issuer (RFC 9207, a mix-up) goes no further, whichever app finishes it; a return
      // with no code (a cancel) trades nothing, so its `iss` isn't checked.
      const issuerError = query.code ? issuerRefusal(started, query.iss) : null;
      // A sign-in through the computer (ADR 0299): the screen that started it waits to hear how it ended.
      const relayed = started && isRelayRedirect(started.redirectUri) ? started : null;
      const told = (end: Parameters<typeof relayDone>[3]) =>
        relayed ? relayDone(connectorDeps, relayed.userId, relayed.id, end) : Promise.resolve();
      const q = {
        ...query,
        code: query.code ?? query.connected_account_id,
        error: issuerError ?? query.error ?? (query.status === "failed" ? "connector.unfinished" : undefined),
      };
      // Back to the origin the provider returned to: `PUBLIC_URL`, or the server's loopback origin for a sign-in
      // started there (ADR 0265 §5).
      const base = (requestLoopback(config, c.req.raw.headers) ?? config.PUBLIC_URL).replace(/\/$/, "");
      // Started by the phone app: the system browser has no session of ours. Hand what the provider sent back
      // to the app, which finishes with its own session (the state stays bound to the person who started it).
      if (query.status === "failed" && q.state) {
        await abandonComposioOAuth(connectorDeps, q.state);
      }
      if (started && isAppReturn(started.returnTo)) {
        if (q.error || !q.code)
          return c.redirect(appOAuthRedirect({ state: q.state, error: q.error ?? "missing_code" }), 302);
        return c.redirect(appOAuthRedirect({ state: q.state, code: q.code }), 302);
      }
      // Started in the desktop app's window: the browser the provider opened in isn't signed in either. The app
      // opens what the provider sent back in its window, which finishes with the window's session.
      if (started && isDesktopReturn(started.returnTo)) {
        const org = started.orgId;
        if (q.error || !q.code) await told({ error: q.error ?? "missing_code" });
        const link =
          q.error || !q.code
            ? // The window lands by it where the account is connected: it is no app's.
              desktopOAuthRedirect({
                org,
                state: started.connector === MEETING_GOOGLE_STATE ? MEETING_GOOGLE_STATE : undefined,
                error: q.error ?? "missing_code",
              })
            : desktopOAuthRedirect({ org, state: q.state, code: q.code, iss: query.iss });
        return c.redirect(desktopBackPage(base, link), 302);
      }
      // Started on a connect page of the outside chat: that page's tab finishes with its own session.
      if (started && isViewReturn(started.returnTo)) {
        const back =
          q.error || !q.code ? { error: q.error ?? "missing_code" } : { state: q.state, code: q.code, iss: query.iss };
        return c.redirect(viewOAuthRedirect(base, back), 302);
      }
      // The web app's: back where it started (its state's page) while the state can still be read, else the start.
      // A misconfigured one names which connector's app it is, for the app to say.
      const fail = async (reason: string) => {
        await told({ error: reason });
        const url = oauthFailedUrl(base, started?.returnTo ?? "/", "connector_error", reason);
        const connector = reason === "misconfigured" ? started?.connector : undefined;
        return c.redirect(connector ? `${url}&connector=${encodeURIComponent(connector)}` : url, 302);
      };
      // Composio's failed sign-in and a refused issuer say so; any other refusal at the provider is a cancel.
      if (q.error) return fail(OWN_RETURN_ERRORS.has(q.error) ? q.error : "cancelled");
      if (!q.state || !q.code) return fail("failed");
      const user = c.get("user") ?? (await sessionUser(deps.auth, c.req.raw.headers));
      // No session in this browser: the sign-in page first, and the return finishes once signed in.
      if (!user) return c.redirect(signInPage(c.req.url), 302);
      try {
        const google = started?.connector === MEETING_GOOGLE_STATE ? meetingGoogleDeps(deps) : null;
        if (google) {
          const { returnTo } = await finishMeetingGoogle(google, user, { state: q.state, code: q.code });
          const sep = returnTo.includes("?") ? "&" : "?";
          return c.redirect(`${base}${returnTo}${sep}connected=${MEETING_GOOGLE_STATE}&outcome=connected`, 302);
        }
        const { connection, returnTo, outcome } = await completeOAuth(connectorDeps, user, {
          state: q.state,
          code: q.code,
        });
        await afterConnected(connection, user.id);
        await told({ connectionId: connection.id, outcome });
        const sep = returnTo.includes("?") ? "&" : "?";
        const landing = `connected=${encodeURIComponent(connection.connector)}&outcome=${outcome}`;
        return c.redirect(`${base}${returnTo}${sep}${landing}`, 302);
      } catch (error) {
        // An account's own refusals go back as their code: the app says them in the person's language.
        const reason = oauthFailure(error, ACCOUNT_REFUSALS);
        if (reason === "failed" || reason === "misconfigured") {
          const log = isExpectedError(error) ? deps.log?.warn : deps.log?.error;
          log?.("connector oauth failed", { error });
        }
        return fail(reason);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors/oauth/complete",
      tags,
      security,
      summary: "Finish an OAuth connection the phone app, the desktop app or a pasted address brought back (admins)",
      description:
        "The phone app opened the authorize URL in the system browser (`returnTo: \"app:connectors\"`), or the desktop app's window did (`returnTo: \"desktop:\"` + a path); the callback handed `state` and `code` back to the app, which sends them here with its own session. Or a sign-in through the computer (ADR 0299) ended on this computer's address with no app to catch it, and the person pasted that address: its `state`, `code` and `iss` come here. The state must be this person's and this organization's, unused and not expired. `iss` is checked as at the callback (RFC 9207: `connector.wrong_issuer`, `connector.missing_issuer`). `returnTo`: the path a desktop authorization lands on. `connector.misconfigured` (500, with `provider`): the provider refused this server's own OAuth app, reported as an error.",
      request: {
        params: OrgParams,
        body: body(
          z.object({
            state: z.string().min(1).max(200),
            code: z.string().min(1).max(2000),
            iss: z.string().max(2000).optional(),
          }),
        ),
      },
      responses: {
        200: json(
          z.object({
            connectionId: z.uuid().optional().openapi({
              description: "Absent for `meeting-google`, the account I'm known by in meetings: it makes no connection.",
            }),
            connector: z.string(),
            outcome: Outcome,
            returnTo: z.string().optional(),
          }),
        ),
        ...errors,
      },
    }),
    async (c) => {
      const { orgId } = c.req.valid("param");
      const input = c.req.valid("json");
      const user = c.get("user");
      const started = await peekOAuthState(connectorDeps, input.state);
      // A sign-in through the computer finishes here for its own person only: pasted elsewhere it reads as gone.
      const relayed = started && isRelayRedirect(started.redirectUri) && started.userId === user.id ? started : null;
      // Another organization's (or an unknown) state reads as not found: nothing about it leaks.
      if (
        !started ||
        started.orgId !== orgId ||
        !(isAppReturn(started.returnTo) || isDesktopReturn(started.returnTo) || relayed)
      ) {
        // Another person's app brought it, open on a workspace of theirs: over, as when they share one (`completeOAuth`).
        if (started && started.userId !== user.id) await abandonComposioOAuth(connectorDeps, input.state);
        throw new NotFoundError("This authorization link is invalid or expired");
      }
      // The callback checked what it handed back to an app. A sign-in through the computer is checked here whichever
      // way it came (the callback passes its `iss` on, as an app that catches it does; a pasted address brings its
      // own), so leaving `iss` out of a paste can't skip it.
      const handedBack = isAppReturn(started.returnTo) || isDesktopReturn(started.returnTo);
      const issuerError = relayed || input.iss !== undefined || !handedBack ? issuerRefusal(started, input.iss) : null;
      if (issuerError) throw new ValidationError("The sign-in came back from another server", issuerError);
      const told = (end: Parameters<typeof relayDone>[3]) =>
        relayed ? relayDone(connectorDeps, user.id, relayed.id, end) : Promise.resolve();
      const google = started.connector === MEETING_GOOGLE_STATE ? meetingGoogleDeps(deps) : null;
      if (google) {
        const { returnTo } = await finishMeetingGoogle(google, user, input);
        const landing = isDesktopReturn(returnTo) ? { returnTo: desktopReturnPath(returnTo) } : {};
        return c.json({ connector: MEETING_GOOGLE_STATE, outcome: "connected" as const, ...landing }, 200);
      }
      const { connection, returnTo, outcome } = await completeOAuth(connectorDeps, user, {
        state: input.state,
        code: input.code,
      }).catch(async (error: unknown) => {
        await told({ error: oauthFailure(error, ACCOUNT_REFUSALS) });
        throw error;
      });
      await afterConnected(connection, user.id);
      await told({ connectionId: connection.id, outcome });
      const landing = isDesktopReturn(returnTo) ? { returnTo: desktopReturnPath(returnTo) } : {};
      return c.json({ connectionId: connection.id, connector: connection.connector, outcome, ...landing }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/organizations/{orgId}/usage/composio",
      tags,
      security,
      summary: "The workspace's Composio calls this month (UTC) and its cap (any member: calls, not money)",
      description:
        "Every Composio tool call counts before it is made (connectors and mailboxes, ADR 0107 §7). `limit` is `COMPOSIO_CALLS_PER_MONTH`, null with none; `month` is `YYYY-MM`.",
      request: { params: OrgParams },
      responses: {
        200: json(z.object({ calls: z.number().int(), limit: z.number().int().nullable(), month: z.string() })),
        ...errors,
      },
    }),
    async (c) => {
      const usage = await composioUsageOf(
        db,
        c.get("user").id,
        c.req.valid("param").orgId,
        config.COMPOSIO_CALLS_PER_MONTH,
      );
      return c.json(usage, 200);
    },
  );

  /** A server connected by address: its tools are read; a one-click one gets our classification right away. */
  async function afterConnected(connection: Awaited<ReturnType<typeof completeOAuth>>["connection"], userId: string) {
    await afterOAuthConnected(customDepsOf(deps), connection, userId);
  }

  // ── Agent permissions (layer 2) ───────────────────────────────────────────
  const AgentParams = OrgParams.extend({ agentId: z.uuid() });
  app.openapi(
    createRoute({
      method: "get",
      path: "/organizations/{orgId}/agents/{agentId}/scopes",
      tags,
      security,
      summary: "What an agent may do",
      request: { params: AgentParams },
      responses: { 200: json(z.object({ scopes: z.array(Grant) })), ...errors },
    }),
    async (c) => {
      const { orgId, agentId } = c.req.valid("param");
      return c.json({ scopes: await agentScopesFor(db, c.get("user").id, orgId, agentId) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "put",
      path: "/organizations/{orgId}/agents/{agentId}/scopes",
      tags,
      security,
      summary: "Replace an agent's scopes (admins)",
      description: "Only scopes from the built-in list or the connected connectors' catalogs can be granted.",
      request: { params: AgentParams, body: body(z.object({ scopes: z.array(Grant).max(200) })) },
      responses: { 200: json(z.object({ scopes: z.array(Grant) })), ...errors },
    }),
    async (c) => {
      const { orgId, agentId } = c.req.valid("param");
      await setAgentScopes(db, c.get("user").id, orgId, agentId, c.req.valid("json").scopes, connectorGrantValidator);
      await wakeConnectCards({ db, pubsub: deps.adapters.pubsub }, orgId, agentId);
      return c.json({ scopes: await agentScopesFor(db, c.get("user").id, orgId, agentId) }, 200);
    },
  );

  return app;
}
