import { connectorOAuthApps } from "@agenteschat/config";
import {
  acceptCustomSuggestion,
  CONNECTOR_EVENTS,
  type ConnectorConnection,
  type CustomDeps,
  composioConnectorsOf,
  connectCustomServer,
  connectOverHttp,
  connectorIconFile,
  connectorListing,
  connectorsInReview,
  isAgentesCloud,
  isCustom,
  listCustomServers,
  MCP_PRESETS,
  mcpPreset,
  NotFoundError,
  ownOAuthClient,
  presetOf,
  readOwnPage,
  refreshCustomServer,
  removeOwnOAuthClient,
  requirePermission,
  revokeConnection,
  saveCustomTools,
  setOwnOAuthClient,
  settleConnectCards,
  syncCustomTools,
  ValidationError,
  withComposio,
} from "@agenteschat/engine";
import { createRoute, z } from "@hono/zod-openapi";
import { imageFile } from "../../http/image-file";
import { trustedLoopbackOrigin } from "../../http/native-hosts";
import {
  type AppDeps,
  body,
  createAppRouter,
  errors,
  json,
  noContent,
  OrgParams,
  requestLoopback,
  requireSession,
  security,
} from "./context";

const tags = ["Connectors"];
const Access = z.enum(["read", "write", "approval"]);
/** An admin's decision: how the tool may be used, or `off` (never offered, not asked again). */
const Decision = z.enum(["read", "write", "approval", "off"]);
/** What connecting did: a new account, a new sign-in for one, or the same account again (nothing new). */
export const Outcome = z.enum(["connected", "reconnected", "same_account"]);

/** The person's own connection, which any member adds, instead of the team's (who manages connectors). */
export const Personal = z.boolean().optional().openapi({
  description:
    "The person's own connection, which any member adds (who manages connectors adds the team's): only they see its details, and agents use it for them. GitHub connects for the team only.",
});

/**
 * `others=1`: also everyone else's personal connections (who manages connectors only), as read-only rows. A client
 * that doesn't send it (an older app) never gets one, so it can't show someone's as the team's.
 */
export const OthersQuery = z.object({
  others: z
    .enum(["0", "1"])
    .optional()
    .openapi({ description: "`1`: also everyone else's personal ones, for who manages connectors." }),
});

const CustomServer = z
  .object({
    id: z.uuid(),
    serverUrl: z.string(),
    label: z.string().openapi({ description: 'The account\'s name here ("Stripe (Acme)", "Stripe 2").' }),
    accountLabel: z.string().nullable().openapi({
      description: "The account as the provider names it, when it says (refreshed when tools are listed).",
    }),
    authType: z.enum(["oauth", "api_key", "client_credentials", "aws_role"]).openapi({
      description:
        "How it signs in: a person's sign-in (`oauth`), a key or request headers (`api_key`), or one agent signing in as itself (`client_credentials`, ADR 0270; `aws_role`, ADR 0271), whose client or role is never returned.",
    }),
    headerNames: z.array(z.string()).openapi({
      description:
        "The request headers typed for it (ADR 0186), by name: their values are never returned. Empty when it has none, and for a reader who doesn't manage connectors.",
    }),
    iconUrl: z
      .string()
      .nullable()
      .openapi({ description: "The server's own icon (`/api/app/connector-icons/…`); null = a monogram." }),
    via: z.literal("composio").optional().openapi({
      description: "A service through Composio (ADR 0107): its address means nothing to people, so the apps hide it.",
    }),
    preset: z.string().optional().openapi({
      description: "The one-click server it is at an address of one's own (`address` in the catalog): its id.",
    }),
    status: z.enum(["active", "needs_reconnect"]).openapi({
      description:
        "`needs_reconnect`: its Composio account stopped working, and agents get no tool of it until Reconectar.",
    }),
    events: z.array(z.enum(CONNECTOR_EVENTS)).openapi({
      description: "What routines can wait on from it (ADR 0130): `millionsend.email.received`.",
    }),
    toolsError: z.string().nullable().openapi({
      description:
        "Why its tools couldn't be read the last time they were listed (short); null when they were. The apps say it with Tentar de novo (`…/refresh`).",
    }),
    tools: z.array(
      z.object({
        name: z.string(),
        description: z.string(),
        readOnlyHint: z.boolean().nullable(),
        suggestedAccess: Access.nullable().openapi({ description: "What the classifier says." }),
        access: Decision.nullable().openapi({
          description:
            "The level agents get it at; a tool comes in with one. Null only on a tool stored before that and not listed since: hidden from agents.",
        }),
        level: Decision.openapi({ description: "The decision, else the suggestion." }),
        suggestionSource: z.enum(["annotation", "verb", "preset", "judge", "judge_failed"]).nullable().openapi({
          description: "Where the suggestion came from: the server's hints, the name's verb, or the judge.",
        }),
        suggestionReason: z
          .string()
          .nullable()
          .openapi({ description: "Why, as a code the web translates (`spends_money`, `unknown`…)." }),
        sensitive: z.boolean().openapi({ description: "May only ask for approval or be off." }),
        pending: z
          .boolean()
          .openapi({ description: "Its level was a guess (it came in asking for approval) and no one set it yet." }),
        off: z.boolean(),
        nameParts: z
          .object({ verb: z.string().nullable(), words: z.array(z.string()) })
          .openapi({ description: "The readable name's parts (verb and words, English); the web localizes them." }),
        subject: z.string().openapi({ description: "The resource it is about (from the name): tools group by it." }),
        label: z.string(),
        firstSeenAt: z.string(),
      }),
    ),
    instructions: z
      .object({
        text: z.string(),
        cut: z.boolean().openapi({ description: "The server said more than agents read: `text` ends at `maxChars`." }),
        maxChars: z.number().int(),
      })
      .nullable()
      .openapi({
        description:
          "What the server said in `initialize` on how to use it (MCP's `instructions`), as agents read it. Null when it said nothing, and for a reader who doesn't manage connectors.",
      }),
    useInstructions: z.boolean().openapi({
      description: "Agents granted its tools get `instructions`, after their own (on unless turned off).",
    }),
    reviewedAt: z.string().nullable(),
    createdAt: z.string(),
    ownerUserId: z.string().nullable().openapi({
      description:
        "A personal connection's person (ADR 0099 addendum): only they see its details and give it to agents, and its tools serve runs that person is behind. Someone else's comes with its name, service and person only, to who manages connectors. Null: the team's.",
    }),
    agentIds: z.array(z.uuid()).optional().openapi({
      description:
        "A personal connection's agents (a grant of their own on it), in the list only; an agent's own connection's one agent (ADR 0270), always.",
    }),
  })
  .openapi("CustomServer");

const ServerParams = OrgParams.extend({ serverId: z.uuid() });

const ConnectStart = z.union([
  z.object({ status: z.literal("connected"), server: CustomServer, outcome: Outcome }),
  z.object({
    status: z.literal("oauth"),
    authorizeUrl: z.string(),
    via: z.literal("computer").optional().openapi({
      description:
        "The vendor sends the sign-in back only to an app on the person's computer: it returns through the desktop app (ADR 0299), which the person's open apps were told of (`connector.relay.arm`). Open `authorizeUrl` on that computer, or send it there with `oauth/relay-open`.",
    }),
    pendingId: z
      .uuid()
      .optional()
      .openapi({ description: "With `via`: the sign-in, for `oauth/relay-open` and the `connector.relay.*` events." }),
  }),
  z.object({
    status: z.literal("needs_key"),
    reason: z.literal("not_approved").optional().openapi({
      description: "It has OAuth but only lets in apps it approved, and agentes.chat isn't one yet.",
    }),
    detail: z.string().optional().openapi({
      description:
        "With `not_approved`: how the server refused our registration, in its own words (`error: error_description`, at most 200 characters).",
    }),
    cimdUnreachable: z.literal(true).optional().openapi({
      description:
        "With `not_approved`: the server would let in this server's client ID metadata document (ADR 0297), but `PUBLIC_URL` isn't a public https address it can fetch.",
    }),
  }),
]);
/** Shared with `POST …/connectors/{connector}/oauth/start`. */
export const ViaComputer = z.boolean().optional().openapi({
  description:
    "Sign in through the person's desktop app (ADR 0299): the server refused our return address. A vendor known to need it gets it anyway.",
});
/** The agents a first connection is for. A workspace has no limit of agents, and taking one off names all the rest. */
export const InitialAgentIds = z.array(z.uuid()).max(10_000).optional().openapi({
  description:
    "The agents a new connection is for, whole (`connector:*`): every agent when absent, none with an empty list. Ids that aren't this organization's agents (your own, for a personal connection) give nothing. Connecting again what is already connected keeps its access.",
});
const ReconnectId = z.uuid().optional().openapi({
  description:
    "Reconectar: the account whose sign-in or key this replaces (same address; its name, tools and grants stay). Without it a new account comes in.",
});

/** What connecting a server, or any connector, takes on this server: the same for every route and MCP tool that connects one. */
export function customDepsOf(deps: AppDeps): CustomDeps {
  const { db, config, adapters } = deps;
  const composio = composioConnectorsOf(adapters.mail);
  return {
    db,
    keyWrappers: [adapters.keyWrapper],
    oauthApps: connectorOAuthApps(config),
    inReview: connectorsInReview(
      connectorOAuthApps(config),
      isAgentesCloud(config.PUBLIC_URL),
      config.CONNECTOR_META_ADS_APPROVED,
    ),
    publicUrl: config.PUBLIC_URL,
    loopbackUrl: trustedLoopbackOrigin(config),
    http: deps.extras?.http,
    resolveHost: deps.extras?.resolveHost,
    connect: withComposio(deps.extras?.mcpConnect ?? connectOverHttp, composio),
    composio,
    judge: deps.extras?.context?.judge,
    blobs: adapters.platformBlobs,
    log: deps.log,
    pubsub: adapters.pubsub,
    onConnected: (connection) => void settleConnectCards({ db, pubsub: adapters.pubsub }, connection),
  };
}

/**
 * After an OAuth return: a server by address lists its tools, and a one-click one takes our suggested classification.
 * A catalog connector needs neither.
 */
export async function afterOAuthConnected(custom: CustomDeps, connection: ConnectorConnection, userId: string) {
  if (!isCustom(connection)) return;
  await syncCustomTools(custom, connection).catch(() => {});
  if (presetOf(connection)) {
    await acceptCustomSuggestion(custom, userId, connection.orgId, connection.id).catch(() => {});
  }
}

/**
 * Custom MCP servers by URL (admins): MCP-native OAuth (discovery + dynamic
 * client registration + PKCE + resource) or an API key; tools come in working
 * at the classifier's level (approval when sensitive or a guess) and an admin
 * changes any of them. Agents get `custom:{serverId}:read` / `:write` scopes.
 */
export function customConnectorRoutes(deps: AppDeps) {
  const { db, config, adapters } = deps;
  const app = createAppRouter(deps);
  app.use("/organizations/*", requireSession(deps.auth));
  app.use("/connector-icons/*", requireSession(deps.auth));
  const composio = composioConnectorsOf(adapters.mail);
  const custom = customDepsOf(deps);

  // A server's icon, for the org's members.
  app.get("/connector-icons/:orgId/:connectionId/:file", async (c) =>
    imageFile(
      await connectorIconFile(
        { db, blobs: adapters.platformBlobs },
        c.get("user").id,
        c.req.param("orgId"),
        c.req.param("connectionId"),
        c.req.param("file"),
      ),
    ),
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/organizations/{orgId}/connectors/custom",
      tags,
      security,
      summary: "Custom MCP servers and their tools",
      request: { params: OrgParams, query: OthersQuery },
      responses: { 200: json(z.object({ servers: z.array(CustomServer) })), ...errors },
    }),
    async (c) =>
      c.json(
        {
          servers: await listCustomServers(db, c.get("user").id, c.req.valid("param").orgId, {
            others: c.req.valid("query").others === "1",
          }),
        },
        200,
      ),
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors/custom",
      tags,
      security,
      summary: "Connect an https MCP server: connected, OAuth to finish, or an API key is needed",
      description:
        "A server's account is every agent's, whole (`connector:*`), or only `initialAgentIds`': its tools reach them once classified, and sensitive ones still ask for approval. The same address again is another account (\"Stripe 2\"), every agent's too; the same account again (the provider says) refreshes its sign-in (`outcome: same_account`). With `connectionId`, that account gets the new sign-in in place (`reconnected`); signing in to another account there is a 409 `connector.other_account`, and a sign-in whose account can't be checked a 409 `connector.account_unknown` (try again). `headers` (ADR 0186) are sent with every request to the server, the key's `Authorization` on top; without a key, a server that answers with them is connected by them alone, and one that asks for a sign-in is a 400 `connector.headers_with_sign_in`. A header that isn't taken is a 400 whose `params` name it (`header`, and `index`, its place in the list): `connector.header_name`, `connector.header_value`, `connector.header_reserved`, `connector.header_twice`, `connector.header_and_key` (`Authorization` beside a key), or `connector.headers_too_many`. With `connectionId` and no `headers`, saved ones that can no longer be read are a 400 `connector.headers_unreadable`: send them again, or `[]`. With `client` (ADR 0270) it connects as that agent, on it alone: a client the token endpoint refuses is a 400 `connector.client_refused`, a server whose sign-in isn't OAuth a 400 `connector.no_oauth`, one that doesn't offer client credentials a 400 `connector.no_client_credentials`, `client` beside `personal`, `apiKey` or `headers` a 400 `connector.client_alone`, and `connectionId` naming a connection of another agent (or of none) a 409 `connector.other_agent`. With `awsRole` (ADR 0271) it connects as that agent by its AWS role, the same way: a `roleArn` that isn't an IAM role's ARN is a 400 `connector.role_arn`, an `audience` that isn't one audience a 400 `connector.role_audience`, a server that doesn't sign agents in by a role (no `AWS_ROLE_STS_REGION`) a 400 `connector.aws_role_off`, a role another agent of the workspace is connected by a 409 `connector.role_other_agent`, AWS refusing this server the role or its token a 400 `connector.role_refused`, and AWS not answering a 400 `connector.role_unavailable`; `awsRole` beside `client`, `personal`, `apiKey` or `headers` is a 400 `connector.client_alone`. Reconectar of an agent's own connection with the other kind of sign-in (a role for a client, or a client for a role) changes it in place, at the address sent with it.",
      request: {
        params: OrgParams,
        body: body(
          z.object({
            serverUrl: z.string().min(1).max(500),
            apiKey: z.string().max(2000).optional(),
            label: z.string().max(80).optional(),
            returnTo: z.string().max(500).optional(),
            connectionId: ReconnectId,
            personal: Personal,
            initialAgentIds: InitialAgentIds,
            viaComputer: ViaComputer,
            preset: z.string().max(80).optional().openapi({
              description:
                "A one-click server typed at an address of one's own (`address` in the catalog): its id. The connection keeps it, so its tools are classed as that server's.",
            }),
            client: z
              .object({
                agentId: z.uuid(),
                clientId: z.string().min(1).max(500),
                clientSecret: z.string().min(1).max(2000),
                scopes: z.string().max(1000).optional(),
              })
              .optional()
              .openapi({
                description:
                  "An agent's own sign-in (OAuth client credentials, RFC 6749 §4.4; ADR 0270): the team's connection, on that agent alone. The server's OAuth metadata names the token endpoint; a first token is fetched before anything is kept. The secret is sealed and never returned. `scopes`: separated by spaces (RFC 6749 §3.3); none asks for the server's default.",
              }),
            awsRole: z
              .object({
                agentId: z.uuid(),
                roleArn: z.string().min(1).max(2048),
                audience: z.string().min(1).max(255),
              })
              .optional()
              .openapi({
                description:
                  "An agent's own sign-in by its AWS role (ADR 0271): the team's connection, on that agent alone. This server's own AWS identity becomes `roleArn` (an IAM role's ARN, nothing else), naming the role as its source identity, and asks STS for a 5-minute web identity token for the one `audience`, sent as a bearer token and fetched again before it ends. A first token is fetched before anything is kept. Neither field is ever returned.",
              }),
            headers: z
              .array(z.object({ name: z.string(), value: z.string() }))
              .optional()
              .openapi({
                description:
                  "Request headers for a server by address: at most 10, each an HTTP token for a name (64 characters) and a one-line value of printable ASCII (2,000). With `connectionId`: absent keeps the ones the account has, an empty list removes them, a list replaces them.",
              }),
          }),
        ),
      },
      responses: { 200: json(ConnectStart), ...errors },
    }),
    async (c) => {
      const started = await connectCustomServer(
        // Asked at the server's loopback origin: the sign-in comes back there (ADR 0265 §5).
        { ...custom, atLoopback: requestLoopback(config, c.req.raw.headers) !== null },
        c.get("user").id,
        c.req.valid("param").orgId,
        c.req.valid("json"),
      );
      return c.json(started, 200);
    },
  );

  const Preset = z
    .object({
      id: z.string(),
      label: z.string(),
      description: z.string(),
      icon: z.string(),
      serverUrl: z.string(),
      soon: z.boolean().openapi({ description: "The vendor hasn't approved agentes.chat yet: it can't be connected." }),
      viaComputer: z.boolean().openapi({
        description: "It signs in through the person's desktop app (ADR 0299): the phone hands it to a computer.",
      }),
    })
    .openapi("McpPreset");
  app.openapi(
    createRoute({
      method: "get",
      path: "/organizations/{orgId}/connectors/presets",
      tags,
      security,
      summary: "One-click connectors: official MCP servers with OAuth and dynamic registration",
      request: { params: OrgParams },
      responses: { 200: json(z.object({ presets: z.array(Preset) })), ...errors },
    }),
    async (c) => {
      await requirePermission(db, c.get("user").id, c.req.valid("param").orgId, "read");
      const presets = MCP_PRESETS.map((p) => ({
        id: p.id,
        label: p.label,
        description: p.description,
        icon: p.icon,
        serverUrl: p.serverUrl,
        soon: p.soon === true,
        viaComputer: Boolean(p.returnsToComputer),
      }));
      return c.json({ presets }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors/presets/{presetId}/connect",
      tags,
      security,
      summary:
        "Connect a one-click connector (the team's by admins, a personal one by any member): returns the OAuth URL to open",
      description:
        "After the OAuth, our suggested classification is applied to its tools (admins can change it). No app registration needed. Accounts and `connectionId` as in `POST …/connectors/custom`. It connects by the way the catalog lists for it (the vendor's server, or Composio, ADR 0107). A `soon` one Composio doesn't serve here is refused (400 `connector.not_approved`): its vendor hasn't approved agentes.chat yet.",
      request: {
        params: OrgParams.extend({ presetId: z.string().max(60) }),
        body: body(
          z.object({
            returnTo: z.string().max(500).optional(),
            connectionId: ReconnectId,
            personal: Personal,
            initialAgentIds: InitialAgentIds,
            viaComputer: ViaComputer,
          }),
        ),
      },
      responses: { 200: json(ConnectStart), ...errors },
    }),
    async (c) => {
      const { orgId, presetId } = c.req.valid("param");
      const preset = mcpPreset(presetId);
      if (!preset) throw new NotFoundError("Unknown connector");
      const way = connectorListing({ oauthApps: custom.oauthApps ?? {}, composio }).find((e) => e.id === preset.id);
      if (way?.soon) {
        throw new ValidationError(`${preset.label} hasn't approved agentes.chat yet`, "connector.not_approved", {
          connector: preset.id,
        });
      }
      const { returnTo, connectionId, personal, initialAgentIds, viaComputer } = c.req.valid("json");
      const atLoopback = requestLoopback(config, c.req.raw.headers) !== null;
      const started = await connectCustomServer({ ...custom, atLoopback }, c.get("user").id, orgId, {
        serverUrl: way?.serverUrl ?? preset.serverUrl,
        label: preset.label,
        returnTo,
        connectionId,
        personal,
        initialAgentIds,
        viaComputer,
      });
      return c.json(started, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors/custom/{serverId}/refresh",
      tags,
      security,
      summary: "List the server's tools again (new ones come in at the classifier's level)",
      request: { params: ServerParams },
      responses: { 200: json(CustomServer), ...errors },
    }),
    async (c) => {
      const { orgId, serverId } = c.req.valid("param");
      return c.json(await refreshCustomServer(custom, c.get("user").id, orgId, serverId), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/brain-pages/read",
      tags,
      security,
      summary: "Read a brain page a run's search returned, with the caller's own sign-in",
      description:
        "Only a personal connection of the caller's that lists `<brain>__get_page` is used, never an agent's or the team's: the page shows only if the caller may read it themselves. Their connection to the server the search went to (`serverId`, the search step's `data.serverId`) first; another server only where the workspace's own connections reach the brain, and only when it answers with the search's passage (`chunkId`). `found: false` with `no_connection` (no connection of yours reaches this brain: connect it as yourself) or `not_readable` (your sign-in to it doesn't reach the page).",
      request: {
        params: OrgParams,
        body: body(
          z.object({
            serverId: z.uuid(),
            brain: z.string().min(1).max(63),
            sourceId: z.string().min(1).max(200),
            slug: z.string().min(1).max(500),
            // A brain numbers its passages from 1; a map from before passages sends none: the same server only.
            chunkId: z.number().int().positive().nullable().default(null),
          }),
        ),
      },
      responses: {
        200: json(
          z.union([
            z.object({
              found: z.literal(true),
              title: z.string(),
              text: z.string(),
              revision: z.string().nullable(),
              connection: z.object({ id: z.string(), label: z.string() }),
            }),
            z.object({ found: z.literal(false), reason: z.enum(["no_connection", "not_readable"]) }),
          ]),
        ),
        ...errors,
      },
    }),
    async (c) =>
      c.json(await readOwnPage(custom, c.get("user").id, c.req.valid("param").orgId, c.req.valid("json")), 200),
  );

  app.openapi(
    createRoute({
      method: "put",
      path: "/organizations/{orgId}/connectors/custom/{serverId}/tools",
      tags,
      security,
      summary: "Save the label and the classification of each tool",
      description:
        "Sensitive tools may only be `approval` or `off` (400 otherwise). Only the tools given change. `confirmed: false` applies a level but leaves a guessed tool marked new. `useInstructions`, when given, turns the server's own instructions on or off for agents.",
      request: {
        params: ServerParams,
        body: body(
          z.object({
            label: z.string().max(80),
            useInstructions: z.boolean().optional(),
            tools: z
              .array(
                z.object({
                  name: z.string(),
                  access: Decision,
                  label: z.string().max(120),
                  confirmed: z.boolean().optional(),
                }),
              )
              .max(1000),
          }),
        ),
      },
      responses: { 200: json(CustomServer), ...errors },
    }),
    async (c) => {
      const { orgId, serverId } = c.req.valid("param");
      return c.json(await saveCustomTools(custom, c.get("user").id, orgId, serverId, c.req.valid("json")), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors/custom/{serverId}/accept-suggestion",
      tags,
      security,
      summary: "Apply the suggestion to every tool with no level yet, in one call; lists agents that could get access",
      request: { params: ServerParams },
      responses: {
        200: json(
          z.object({
            server: CustomServer,
            agentsWithoutAccess: z.array(z.object({ id: z.uuid(), name: z.string(), handle: z.string() })),
            suggestedGrant: z.object({ connectors: z.record(z.string(), z.boolean()) }),
          }),
        ),
        ...errors,
      },
    }),
    async (c) => {
      const { orgId, serverId } = c.req.valid("param");
      return c.json(await acceptCustomSuggestion(custom, c.get("user").id, orgId, serverId), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "delete",
      path: "/organizations/{orgId}/connectors/custom/{serverId}",
      tags,
      security,
      summary: "Disconnect a custom server (agents lose its scopes)",
      request: { params: ServerParams },
      responses: { 204: noContent[204], ...errors },
    }),
    async (c) => {
      const { orgId, serverId } = c.req.valid("param");
      await revokeConnection(db, c.get("user").id, orgId, serverId, composio);
      return c.body(null, 204);
    },
  );

  const OwnClient = z
    .object({
      redirectUri: z.string().openapi({ description: "The redirect URI to register in the app: our OAuth callback." }),
      issuer: z.string().openapi({ description: "The authorization server the MCP server named." }),
      client: z
        .object({
          clientId: z.string(),
          hasSecret: z.boolean().openapi({ description: "A secret is saved (sealed: it is never returned)." }),
          scopes: z
            .string()
            .nullable()
            .openapi({ description: "What every sign-in asks for; null: what the server lists." }),
        })
        .nullable()
        .openapi({
          description:
            "The workspace's own client for that issuer; null: none (a registration of ours, or nothing yet).",
        }),
    })
    .openapi("OwnOAuthClient");
  const ownClientDoc =
    "A workspace's own OAuth client (ADR 0016 addendum 2026-11-21), for an MCP server that takes only clients it approved (`needs_key` with `not_approved`): one per authorization server, used by every sign-in there and never replaced by a registration of ours. Who manages connectors only. The server is asked (without credentials) which authorization server it uses; one that doesn't sign in with OAuth is a 400 `connector.no_oauth`, one whose OAuth details can't be read a 400 `connector.oauth_discovery`.";

  app.openapi(
    createRoute({
      method: "get",
      path: "/organizations/{orgId}/connector-oauth-clients",
      tags,
      security,
      summary: "The workspace's own OAuth client for an MCP server, and the redirect URI to register",
      description: ownClientDoc,
      request: { params: OrgParams, query: z.object({ serverUrl: z.string().min(1).max(500) }) },
      responses: { 200: json(OwnClient), ...errors },
    }),
    async (c) =>
      c.json(
        await ownOAuthClient(custom, c.get("user").id, c.req.valid("param").orgId, c.req.valid("query").serverUrl),
        200,
      ),
  );

  app.openapi(
    createRoute({
      method: "put",
      path: "/organizations/{orgId}/connector-oauth-clients",
      tags,
      security,
      summary: "Save the workspace's own OAuth client for an MCP server",
      description: `${ownClientDoc} The same \`clientId\` again keeps the saved secret unless one is sent. Another \`clientId\` while accounts sign in with the saved one is a 409 \`connector.oauth_client_in_use\` (their tokens belong to it); a client id that isn't printable ASCII is a 400 \`connector.oauth_client_id\`.`,
      request: {
        params: OrgParams,
        body: body(
          z.object({
            serverUrl: z.string().min(1).max(500),
            clientId: z.string().min(1).max(500),
            clientSecret: z.string().max(2000).optional(),
            scopes: z
              .string()
              .max(1000)
              .optional()
              .openapi({ description: "Space- or comma-separated; absent: what the server lists." }),
          }),
        ),
      },
      responses: { 200: json(OwnClient), ...errors },
    }),
    async (c) =>
      c.json(await setOwnOAuthClient(custom, c.get("user").id, c.req.valid("param").orgId, c.req.valid("json")), 200),
  );

  app.openapi(
    createRoute({
      method: "delete",
      path: "/organizations/{orgId}/connector-oauth-clients",
      tags,
      security,
      summary: "Remove the workspace's own OAuth client for an authorization server",
      description:
        "Refused with a 409 `connector.oauth_client_in_use` while accounts sign in with it: disconnect them first.",
      request: { params: OrgParams, query: z.object({ issuer: z.string().min(1).max(500) }) },
      responses: { 204: noContent[204], ...errors },
    }),
    async (c) => {
      await removeOwnOAuthClient(custom, c.get("user").id, c.req.valid("param").orgId, c.req.valid("query").issuer);
      return c.body(null, 204);
    },
  );

  // A changed tool applies itself (ADR 0117, addendum), so nothing ever waits here. The three routes stay for
  // installed apps that still ask: the list is empty and accepting succeeds without doing anything.
  const changes = { tags, security, deprecated: true, description: "Nothing waits: a changed tool applies itself." };
  app.openapi(
    createRoute({
      method: "get",
      path: "/organizations/{orgId}/connectors/tool-changes",
      ...changes,
      summary: "MCP tools waiting for a review of their change: always none",
      request: { params: OrgParams },
      responses: { 200: json(z.object({ changes: z.array(z.unknown()) })), ...errors },
    }),
    async (c) => {
      await requirePermission(db, c.get("user").id, c.req.valid("param").orgId, "manage_connectors");
      return c.json({ changes: [] }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors/{connectionId}/tools/{toolName}/accept-change",
      ...changes,
      summary: "Accept a tool's change: does nothing",
      request: { params: OrgParams.extend({ connectionId: z.uuid(), toolName: z.string().min(1).max(200) }) },
      responses: { 204: noContent[204], ...errors },
    }),
    async (c) => {
      await requirePermission(db, c.get("user").id, c.req.valid("param").orgId, "manage_connectors");
      return c.body(null, 204);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/organizations/{orgId}/connectors/{connectionId}/tool-changes/accept",
      ...changes,
      summary: "Accept every change on a connection: does nothing",
      request: { params: OrgParams.extend({ connectionId: z.uuid() }) },
      responses: { 200: json(z.object({ accepted: z.number().int() })), ...errors },
    }),
    async (c) => {
      await requirePermission(db, c.get("user").id, c.req.valid("param").orgId, "manage_connectors");
      return c.json({ accepted: 0 }, 200);
    },
  );

  return app;
}
