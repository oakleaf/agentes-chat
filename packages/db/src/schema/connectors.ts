import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { users } from "./auth";
import { channels } from "./chat";
import { machines } from "./machines";
import { organizations } from "./tenancy";

/**
 * A connection to a service or to an app paired through a computer (ADR 0323).
 * Service connections have tool grants. A pairing inherits the computer's access rules.
 * `connector` is a catalog key, a `custom:` server ID or a `machine:` app ID.
 * Server-side credentials are envelope-encrypted and bound to (org_id, id).
 * Catalog services allow one active connection per owner in the organization.
 * An MCP server by address may have several, one per account (ADR 0099).
 * A service through Composio (ADR 0107)
 * is a server by address too, at its toolkit's address, with Composio's
 * connected account and no secret: Composio holds the tokens.
 */
export const connectorConnections = pgTable(
  "connector_connections",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    connector: text().notNull(),
    label: text().notNull(),
    /** Set only for machine-backed connections. Their address and credentials stay on the runner. */
    machineId: uuid(),
    /** Empty for machine pairings. Only service connections have an endpoint on the server. */
    serverUrl: text().notNull(),
    /**
     * `oauth`, `api_key` or `none`; `github_app`: GitHub through the workspace's installations of the GitHub App
     * alone (ADR 0156), with no secret and the installations' accounts as `account_label`; `client_credentials`: a
     * server by address an agent signs in to as itself (ADR 0270), its client sealed in the secret; `aws_role`: the
     * same by the agent's own AWS role (ADR 0271), the role and its audience sealed in the secret. `machine` uses the
     * runner.
     */
    authType: text().notNull(),
    secretCiphertext: text(),
    wrappedDataKey: text(),
    kekId: text(),
    /** When the OAuth access token expires (refreshed before calls). */
    tokenExpiresAt: timestamp({ withTimezone: true }),
    /** Account on the other side, as the provider names it ("Acme"), for display. */
    accountLabel: text(),
    /** The provider's id of that account (`acct_…`): the same account connected again is that row. */
    accountId: text(),
    /**
     * What this connection's tool names start with (`stripe` → `stripe_list_customers`), set once: renaming
     * never changes a tool's name, so per-tool grants and denials keep applying. A catalog connector's is its id.
     * Machine pairings reserve an opaque prefix and expose no tools through this field.
     * A row the previous version inserts while this one deploys (or after a rollback) gets one from a trigger
     * (migration 0157), named as that version named its tools.
     */
    toolPrefix: text().notNull(),
    /** Custom servers: when an admin last saved the tool classification (null = nothing exposed yet). */
    reviewedAt: timestamp({ withTimezone: true }),
    /** MCP-native OAuth: the client registered with the server's authorization server (`oauth_clients`). */
    oauthClientId: uuid(),
    /** MCP-native OAuth: the protected resource it was authorized for (RFC 8707), sent again with every refresh. */
    resource: text(),
    /**
     * While in the future, one call is refreshing the OAuth tokens and the others wait for them: one refresh at a time
     * across processes, with no transaction open while the provider answers.
     */
    refreshingUntil: timestamp({ withTimezone: true }),
    /** Custom servers: the server's own icon, kept by us (`/api/app/connector-icons/…`); null = a monogram. */
    icon: text(),
    /**
     * A one-click server connected at an address of one's own (`McpPreset.address`): that preset's id, so its tool
     * classes and sign-in follow it there (`presetOf`). Null: found by its address (`presetForServer`), if at all.
     */
    preset: text(),
    /** A service through Composio: its connected account (`ca_…`). */
    composioAccountId: text(),
    /**
     * A server by address: the names of the request headers a person typed for it (ADR 0186), in their order. Their
     * values are in the sealed secret only; the names are here so a screen says what is sent without opening it.
     */
    headerNames: text().array(),
    /**
     * A catalog connector's OAuth sign-in: the scopes it granted, space-separated. Fewer than the catalog asks for
     * now: Reconectar adds the rest. Null: a key, a server's own sign-in or Composio.
     */
    oauthScopes: text(),
    /**
     * A server by address: what it said in `initialize` on how to use it (MCP's `instructions`) at its last listing,
     * trimmed and kept up to a bound; null when it said nothing (ADR 0016 addendum of 2026-11-22).
     */
    instructions: text(),
    /** A server by address: agents granted its tools get `instructions` (who may change the connection turns it off). */
    useInstructions: boolean().notNull().default(true),
    /** `active`, or `needs_reconnect` (a Composio account that stopped working: no tools until Reconectar). */
    status: text().notNull().default("active"),
    /** Why it needs reconnecting. */
    lastError: text(),
    createdByUserId: text().references(() => users.id, { onDelete: "set null" }),
    /**
     * A custom server or a service through Composio: who last signed in to it, so whose account it now is
     * (`created_by_user_id` stays who added it). Null on a row from before this column: `signedInBySql` asks the log.
     */
    signedInByUserId: text().references(() => users.id, { onDelete: "set null" }),
    /**
     * A personal connection's person (the Vault's split, ADR 0144; ADR 0099 addendum): only they see its details and
     * give it to agents, and its tools serve only runs they are behind. Null: the team's. It leaves with them.
     */
    ownerUserId: text().references(() => users.id, { onDelete: "cascade" }),
    /**
     * An agent's own connection (ADR 0270, 0271): it signs in as that agent (`client_credentials`, `aws_role`), only
     * that agent is ever granted it or uses its tools, and it leaves with the agent. Null: whoever the grants say.
     */
    agentId: uuid().references(() => agents.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    // Keep service reconnection scoped to the owner. Pairing a second computer never replaces the first.
    uniqueIndex("connector_connections_active_service")
      .on(t.orgId, t.connector, sql`coalesce(${t.ownerUserId}, '')`)
      .where(sql`${t.revokedAt} is null and ${t.machineId} is null`),
    uniqueIndex("connector_connections_active_machine")
      .on(t.orgId, t.connector, t.machineId)
      .where(sql`${t.revokedAt} is null and ${t.machineId} is not null`),
    foreignKey({ columns: [t.orgId, t.machineId], foreignColumns: [machines.orgId, machines.id] }).onDelete("cascade"),
    check(
      "connector_connections_transport",
      sql`(${t.machineId} is null and ${t.authType} <> 'machine' and ${t.connector} not like 'machine:%')
          or (${t.machineId} is not null and ${t.authType} = 'machine' and ${t.ownerUserId} is not null
            and ${t.connector} like 'machine:%' and ${t.serverUrl} = ''
            and ${t.secretCiphertext} is null and ${t.wrappedDataKey} is null and ${t.kekId} is null
            and ${t.oauthClientId} is null and ${t.composioAccountId} is null)`,
    ),
    uniqueIndex("connector_connections_tool_prefix").on(t.orgId, t.toolPrefix).where(sql`${t.revokedAt} is null`),
    index().on(t.orgId),
    index().on(t.composioAccountId),
    // An agent deleted for good takes its own connections (ADR 0270): found without reading every workspace's.
    index().on(t.agentId).where(sql`${t.agentId} is not null`),
  ],
);

/**
 * In-flight OAuth authorizations (state + PKCE). Only the SHA-256 of `state`
 * is stored; the PKCE verifier is sealed. Single use, 10-minute lifetime, and
 * bound to the person who started it. A Composio sign-in has no verifier: it
 * keeps the connected account its Connect Link made instead.
 */
export const oauthStates = pgTable(
  "oauth_states",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    connector: text().notNull(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stateHash: text().notNull().unique(),
    verifierCiphertext: text(),
    wrappedDataKey: text(),
    kekId: text(),
    /** MCP endpoint to store on the connection (connectors without a default URL). */
    serverUrl: text(),
    /** Where the web app wants to land afterwards (a path on our origin). */
    returnTo: text().notNull().default("/"),
    /** MCP-native OAuth: the registered client, the protected resource (RFC 8707) and the label to give the connection. */
    oauthClientId: uuid(),
    resource: text(),
    label: text(),
    /** "Reconectar": the connection whose sign-in this authorization replaces (null: a new account). */
    connectionId: uuid(),
    /** A one-click server at an address of one's own: the preset the connection it makes keeps (`preset` there). */
    preset: text(),
    /** A Composio sign-in: the connected account its Connect Link made, the only one the return may complete. */
    composioAccountId: text(),
    /** The connection it makes is its person's own (`user_id`), not the team's. */
    personal: boolean().notNull().default(false),
    /** The agents a new connection is for, carried across sign-in; null: every agent. */
    initialAgentIds: uuid().array(),
    /**
     * Where the provider sends the person back, when not `PUBLIC_URL`'s callback: the server's own loopback callback
     * for an MCP sign-in started at its loopback origin (RFC 8252, ADR 0265 §5). The code is traded with the same one.
     */
    redirectUri: text(),
    /**
     * An MCP sign-in's authorization server (RFC 9207): a return whose `iss` names another is refused before the code
     * goes anywhere, whatever that server's metadata says (in a mix-up, the attacker's server doesn't say).
     */
    issuer: text(),
    /** Its metadata says it always sends `iss` (RFC 9207 §3): a return without one is refused too. */
    issuerRequired: boolean().notNull().default(false),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    usedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.orgId)],
);

/**
 * OAuth clients agentes.chat registered with an MCP server's authorization
 * server (Dynamic Client Registration, RFC 7591), one per org and issuer, or
 * one an admin pasted (`provided_by_person`) for a server that takes only
 * clients it approved. A client secret is sealed like other secrets. Beside
 * that one, retired clients (`retired_at`) serve only the accounts that
 * still renew with them.
 */
export const oauthClients = pgTable(
  "oauth_clients",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    issuer: text().notNull(),
    authorizationEndpoint: text().notNull(),
    tokenEndpoint: text().notNull(),
    clientId: text().notNull(),
    secretCiphertext: text(),
    wrappedDataKey: text(),
    kekId: text(),
    /** The scope it was registered with, space separated (each authorization asks for the scope of its day). */
    scope: text(),
    /**
     * How we authenticate at its token endpoint: `none`, `client_secret_post` or `client_secret_basic`. Null:
     * registered before we chose, as `none`, and a secret it gave anyway goes in the form.
     */
    tokenAuthMethod: text(),
    /**
     * An admin's own client (their app at the provider): never replaced by a registration of ours, kept with no
     * connection using it, and its `scope`, when set, is the one every authorization asks for.
     */
    providedByPerson: boolean().notNull().default(false),
    /**
     * The return addresses it was registered with. Null: `PUBLIC_URL`'s callback alone (registered before the
     * loopback one existed, or an admin's own client), as `PUBLIC_URL` was then. A native server registers its
     * loopback callback too (ADR 0265 §5), so a sign-in started there comes back there.
     */
    redirectUris: text().array(),
    /**
     * When a client registered for this server's address now took its place: this one lists none of it (its
     * `PUBLIC_URL` changed while accounts signed in with it). It stays for the accounts that renew with it (their
     * refresh tokens are its own) and never starts a sign-in again (ADR 0297 addendum of 2026-12-16).
     */
    retiredAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("oauth_clients_org_issuer").on(t.orgId, t.issuer).where(sql`${t.retiredAt} is null`)],
);

/**
 * Tools of a custom MCP server and the level agents get each at: `read`,
 * `write`, `approval` (write that always asks a person) or `off`. A tool comes
 * in with one (ADR 0016 addendum of 2026-12-09); null only on a row stored
 * before that and not listed since: never shown to agents.
 */
export const customTools = pgTable(
  "custom_tools",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid().notNull(),
    connectionId: uuid()
      .notNull()
      .references(() => connectorConnections.id, { onDelete: "cascade" }),
    name: text().notNull(),
    description: text().notNull().default(""),
    readOnlyHint: boolean(),
    /** The server's `destructiveHint` annotation, when it sends one. */
    destructiveHint: boolean(),
    /** What the classifier says: `read`, `write` or `approval`. */
    suggestedAccess: text(),
    access: text(),
    /** Shown to people (approval cards, permissions), in pt-BR. */
    label: text().notNull().default(""),
    firstSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** The server stopped listing it. */
    removedAt: timestamp({ withTimezone: true }),
    /**
     * Where the suggestion came from: `annotation` (the server's hints), `verb`
     * (the tool's name), `preset` (a one-click server's read-only list),
     * `judge` (the name was ambiguous; the judge's answer, kept as a cache) or
     * `judge_failed` (asked again on the next listing).
     */
    suggestionSource: text(),
    /** A short reason code for the suggestion (the web says it in the person's language). */
    suggestionReason: text(),
    /** Deletes, sends, pays, publishes…: may only ask for approval or be off. */
    sensitive: boolean().notNull().default(false),
    /** A person set the level of an ambiguous tool (until then the apps mark it new). */
    confirmedAt: timestamp({ withTimezone: true }),
    /** What the server says of its own sessions on the tool that lists them, to name one with `#` (ADR 0320). */
    sessions: jsonb().$type<unknown>(),
  },
  (t) => [unique().on(t.connectionId, t.name), index().on(t.orgId)],
);

/**
 * An MCP tool's description and input schema as last listed (ADR 0117): a listing that differs is a change, which
 * applies itself, moves the pin and goes to the audit log. Composio's tools and the ones we serve are never pinned.
 */
export const connectorToolPins = pgTable(
  "connector_tool_pins",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid().notNull(),
    connectionId: uuid()
      .notNull()
      .references(() => connectorConnections.id, { onDelete: "cascade" }),
    toolName: text().notNull(),
    /** sha256 of the canonical JSON of `{description, inputSchema}`. */
    fingerprint: text().notNull(),
    description: text().notNull().default(""),
    inputSchema: jsonb().$type<Record<string, unknown>>().notNull(),
    pinnedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.orgId, t.connectionId, t.toolName), index().on(t.connectionId)],
);

/**
 * Composio tool calls per workspace and calendar month (UTC, `2026-11`), counted before each call (ADR 0107 §7):
 * every workspace shares this server's Composio project and its bill. `capped_at`: when it reached
 * `COMPOSIO_CALLS_PER_MONTH` (its admins were told).
 */
export const composioUsage = pgTable(
  "composio_usage",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    month: text().notNull(),
    calls: integer().notNull().default(0),
    cappedAt: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex("composio_usage_org_month").on(t.orgId, t.month)],
);

/**
 * Installations of our GitHub App (git and pull requests), each bound to the
 * one organization that installed it from the app. The app is public, so a
 * repository's installation only yields tokens for the org it belongs to;
 * an installation made outside our install flow binds to nobody.
 */
export const githubAppInstallations = pgTable(
  "github_app_installations",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** GitHub's installation id: one installation belongs to one organization. */
    installationId: bigint({ mode: "number" }).notNull().unique(),
    /** The GitHub account it's installed on (user or organization), for display. */
    accountLogin: text().notNull(),
    /** `User` or `Organization`. */
    accountType: text().notNull(),
    /** `all` or `selected`. */
    repositorySelection: text().notNull().default("selected"),
    /** Suspended on GitHub: no tokens until it's unsuspended. */
    suspendedAt: timestamp({ withTimezone: true }),
    createdByUserId: text().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.orgId)],
);

/**
 * The GitHub items agents opened or wrote on (pull requests, issues, discussions, their reviews and comments), with the
 * conversation each came from: what happens on one later wakes that agent there. Issues, pull requests and
 * discussions share a repository's numbers, so `repo` and `number` name one item. The agent that opened an item keeps
 * it; one it only wrote on goes to whichever agent wrote on it last.
 */
export const githubItems = pgTable(
  "github_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** `owner/name`, lowercased: GitHub's names don't tell case apart. */
    repo: text().notNull(),
    number: integer().notNull(),
    agentId: uuid().notNull(),
    /** The agent opened it: its being merged or closed tells the agent. */
    authored: boolean().notNull().default(false),
    channelId: uuid()
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    /** Where the run's replies went: a thread's root, or null for the conversation's main timeline. */
    threadId: uuid(),
    /** The last run on a task that wrote on it, else the last that did: its task is what a merge or a close changes. */
    runId: uuid(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.agentId], foreignColumns: [agents.orgId, agents.id] }).onDelete("cascade"),
    unique().on(t.orgId, t.repo, t.number),
  ],
);

/**
 * Where the GitHub poller left off on one repository's stream (ADR 0156 addendum of 2026-12-02), on a server GitHub's
 * webhook doesn't reach. `since` is GitHub's own time of the last item read, asked again inclusively, so an unchanged
 * answer comes back as a 304 to `etag`, which GitHub doesn't count against the rate limit. Streams: `issue_comments`,
 * `review_comments`, `issues`, `reviews:<number>`.
 */
export const githubPollCursors = pgTable(
  "github_poll_cursors",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** `owner/name`, lowercased. */
    repo: text().notNull(),
    stream: text().notNull(),
    since: timestamp({ withTimezone: true }).notNull(),
    /** The ETag of the answer to `since` as it is now; `not_pull` for a `reviews:` stream whose number is an issue. */
    etag: text(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.orgId, t.repo, t.stream)],
);

/** How a connector's tools reach it: our own code, an MCP server, or this server's Composio project. */
export type ConnectorVia = "native" | "mcp" | "composio";

/**
 * How much agents use each connector, per UTC day (ADR 0103): one row per connector key (`github`, a preset's id, a
 * custom server's hostname, `gmail`…), way (`native`, `mcp`, `composio`), workspace, agent and tool, whose counters
 * one upsert per call adds to. Counts and keys only: never a label, a URL's path, a tool's input or its answer.
 * `agent_id` has no foreign key: the counts outlive a deleted agent. Day first, so reads across workspaces are
 * range scans.
 * ponytail: kept for good, about 5K rows a day at a few hundred active workspaces. Fold days older than a year into
 * months once the table passes about 10M rows.
 */
export const connectorUsageDays = pgTable(
  "connector_usage_days",
  {
    day: date({ mode: "string" }).notNull(),
    connector: text().notNull(),
    via: text().$type<ConnectorVia>().notNull(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    agentId: uuid().notNull(),
    /**
     * The server's own tool name or our verb (`search`, `git_clone`), never the name the model sees. `other` for a
     * custom server's tools without a preset: their owner names them.
     */
    tool: text().notNull(),
    calls: integer().notNull().default(0),
    /** Results with `isError`, and tools that threw. */
    errors: integer().notNull().default(0),
    /** Approval requests the gateway created. */
    approvalsAsked: integer().notNull().default(0),
    /** Approved actions that ran. */
    approvalsGiven: integer().notNull().default(0),
    /** What the vendor bills this server for the calls, as estimated from its price list (X), in nano-US$. */
    costNanoUsd: bigint({ mode: "number" }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.connector, t.via, t.orgId, t.agentId, t.tool] }), index().on(t.orgId)],
);

/**
 * What this server asked of its own Composio project, per UTC day (ADR 0103): tool executions, trigger events
 * (webhook deliveries) and connected accounts, which Composio bills, by toolkit (the connector key) and action (the
 * action's or trigger's slug, `connection` for connected accounts). Composio has no usage API, so this is the only
 * count. Same ceiling as `connector_usage_days`.
 */
export const composioUsageDays = pgTable(
  "composio_usage_days",
  {
    day: date({ mode: "string" }).notNull(),
    toolkit: text().notNull(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    action: text().notNull(),
    executions: integer().notNull().default(0),
    /** Executions Composio answered as failed. */
    failures: integer().notNull().default(0),
    events: integer().notNull().default(0),
    /** Connected accounts made, a reconnect's too: Composio bills each once past the free ones. */
    connections: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.toolkit, t.orgId, t.action] }), index().on(t.orgId)],
);

/**
 * What a Telegram bot connection heard (ADR 0170 §5): Telegram keeps a bot's updates for a day and has no history
 * method, so its chats and their recent messages are only these rows (30 days). One row per update (`update_id`, by
 * webhook or `getUpdates`), plus the bot's own sends (no `update_id`), so a chat reads as a conversation.
 */
export const telegramUpdates = pgTable(
  "telegram_updates",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    connectionId: uuid()
      .notNull()
      .references(() => connectorConnections.id, { onDelete: "cascade" }),
    updateId: bigint({ mode: "number" }),
    chatId: text().notNull(),
    chatType: text().notNull(),
    chatTitle: text(),
    senderName: text(),
    senderId: text(),
    messageId: bigint({ mode: "number" }),
    text: text(),
    /** `message`, `edited`, `sent` (the bot's own) or `member` (the bot added, removed or made admin: `status`). */
    kind: text().notNull(),
    status: text(),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.connectionId, t.updateId),
    index().on(t.connectionId, t.chatId, t.receivedAt),
    index().on(t.receivedAt),
  ],
);

/**
 * A connector tool's name in a person's language, as the conversation's work lines show it (`list_available_accounts`
 * → "Listar contas disponíveis"): written once per workspace and language by its cheap model when a person first sees
 * the tool at work in a language other than English (`tool-label-words.ts` in the engine); until then, and for good
 * when no model answers, the line shows the name's own English words. `key` is the name as the app's catalog keys it
 * (`toolKey`). Tools with words in the app's own catalog are never asked for.
 */
export const toolLabelWords = pgTable(
  "tool_label_words",
  {
    orgId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    locale: text().notNull(),
    key: text().notNull(),
    words: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.locale, t.key] })],
);
