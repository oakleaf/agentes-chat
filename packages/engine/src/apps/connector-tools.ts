import { z } from "zod";
import { giveConnection } from "../access";
import {
  createBrowserProfile,
  deleteBrowserProfile,
  listBrowserProfiles,
  renameBrowserProfile,
  requestBrowserProfile,
  setBrowserProfileAgents,
} from "../browser/profiles";
import { composioUsageOf } from "../connectors/composio";
import { wakeConnectCards } from "../connectors/connect-cards";
import {
  connectionViewFor,
  createApiKeyConnection,
  listConnections,
  moveConnectionToTeam,
  renameConnection,
  startOAuth,
} from "../connectors/connections";
import {
  acceptCustomSuggestion,
  connectCustomServer,
  listCustomServers,
  refreshCustomServer,
  saveCustomTools,
  type ToolDecisionInput,
} from "../connectors/custom";
import { connectorListing } from "../connectors/listing";
import { ownOAuthClient, removeOwnOAuthClient, setOwnOAuthClient } from "../connectors/own-client";
import { connectionAgents, personalAgents } from "../connectors/personal";
import { MCP_PRESETS, mcpPreset } from "../connectors/presets";
import { listCredentials } from "../credentials";
import { NotFoundError, ValidationError } from "../errors";
import {
  createIntegrationApp,
  deleteIntegrationApp,
  listIntegrationApps,
  revokeIntegrationToken,
  rotateIntegrationToken,
  rotateWebhookSecret,
  updateIntegrationApp,
} from "../integrations/apps";
import {
  createImapAccount,
  listMailAccounts,
  revokeMailAccount,
  startComposioConnect,
  updateMailAccount,
} from "../mail/accounts";
import { requirePermission } from "../organizations";
import { listPlugins } from "../plugins/installs";
import { listAgentSecrets } from "../secrets";
import { getVaultItem, listVault } from "../vault/items";
import type { AppPrincipal } from "./grants";
import { type AppsToolDeps, cleanUntrusted, type RegisterTool } from "./tools";
import { appsUrls } from "./urls";
import { AGENT_REF, appWrites, type Done, ID, int, KEY, list, need, services, text } from "./writes";

/**
 * Connectors, MCP servers, mailboxes, browser profiles, integration apps and the Vault's names on `/mcp` (ADR 0119
 * addendum of 2026-12-08), each through its route's engine call. A key, header, password or client secret sent in is
 * never echoed, audited or put in an error; a token or secret made here is shown once (`shown_once`) and a repeat of
 * the same key answers `secret: null`.
 */

export const APP_CONNECTOR_TOOLS = {
  read_connectors: "read",
  connect: "manage",
  connector_tools: "manage",
  read_vault: "read",
} as const;

const CONNECT = [
  "api_key",
  "custom_mcp",
  "preset",
  "oauth_start",
  "refresh",
  "rename",
  "move_to_team",
  "disconnect",
  "oauth_client_set",
  "oauth_client_remove",
  "mailbox_imap",
  "mailbox_start",
  "mailbox_edit",
  "mailbox_disconnect",
  "profile_create",
  "profile_edit",
  "profile_delete",
  "profile_request",
  "integration_create",
  "integration_edit",
  "integration_token",
  "integration_revoke_token",
  "integration_secret",
  "integration_delete",
] as const;
/** Actions that make something new each time: a retry without the same key would make it twice. */
const KEYED = new Set<string>([
  "api_key",
  "custom_mcp",
  "preset",
  "mailbox_imap",
  "profile_create",
  "integration_create",
  "integration_token",
  "integration_secret",
]);
/** Actions the app asks to confirm in a dialog. */
const CONFIRMED = new Set<string>([
  "disconnect",
  "mailbox_disconnect",
  "profile_delete",
  "integration_token",
  "integration_secret",
  "integration_revoke_token",
  "integration_delete",
]);
const MAIL_ACTIONS = z.enum(["search", "read", "folders", "draft", "organize", "send", "reply", "forward", "delete"]);

/** What a connection tool did, as `once` keeps it: its id is the audit's target and comes back in the answer. */
type Ran = { id?: string | null; out: Record<string, unknown>; unkept?: Record<string, unknown>; secret?: string };
const done = ({ id, out, ...rest }: Ran): Done => ({
  target: { type: "connection", id: id ?? null },
  result: id ? { id, ...out } : out,
  ...rest,
});

export function registerConnectorTools(deps: AppsToolDeps, p: AppPrincipal, tool: RegisterTool) {
  const base = `${appsUrls(deps.publicUrl).issuer}/org/${p.orgId}`;
  const w = appWrites(deps, p);
  const fenced = (text: string | null | undefined, max: number) =>
    text ? { untrusted_text: cleanUntrusted(text, max).text } : null;

  tool(
    "read_connectors",
    {
      scope: "read",
      title: "Read connectors",
      description:
        "What is connected, as Settings shows it to this person, with no key, header value or secret. oauth_clients needs server_url; others adds other people's personal ones.",
      input: z
        .object({
          what: z.enum([
            "catalog",
            "connections",
            "custom_servers",
            "presets",
            "oauth_clients",
            "mailboxes",
            "browser_profiles",
            "integration_apps",
            "plugins",
            "composio_usage",
          ]),
          others: z.boolean().optional(),
          server_url: text(500).optional(),
        })
        .strict(),
      readOnly: true,
      destructive: false,
      idempotent: true,
      openWorld: false,
    },
    async (args) => {
      const others = args.others === true;
      switch (args.what) {
        case "catalog":
          await requirePermission(deps.db, p.userId, p.orgId, "read");
          return {
            connectors: connectorListing(services(deps).catalog).map((c) => ({
              id: c.id,
              label: c.label,
              kind: c.kind,
              auth: c.auth,
              available: c.available,
              soon: c.soon,
              scopes: c.scopes.map((s) => s.id),
            })),
          };
        case "connections": {
          const rows = await listConnections(deps.db, p.userId, p.orgId, { others });
          const agents = await personalAgents(deps.db, p.orgId, rows);
          return {
            connections: rows.map((r) => connectionViewFor(r, p.userId, agents)),
            url: `${base}/settings/connectors`,
          };
        }
        case "custom_servers":
          return {
            servers: (await listCustomServers(deps.db, p.userId, p.orgId, { others })).map((s) => ({
              id: s.id,
              server_url: s.serverUrl,
              label: s.label,
              auth: s.authType,
              header_names: s.headerNames,
              status: s.status,
              tools: s.tools.map((t) => ({ name: t.name, class: t.access, suggested: t.suggestedAccess })),
              instructions: fenced(s.instructions?.text, 4_000),
            })),
          };
        case "presets":
          await requirePermission(deps.db, p.userId, p.orgId, "read");
          return {
            presets: MCP_PRESETS.map((x) => ({
              id: x.id,
              label: x.label,
              server_url: x.serverUrl,
              soon: x.soon === true,
            })),
          };
        case "oauth_clients":
          return {
            oauth_client: await ownOAuthClient(
              services(deps).custom,
              p.userId,
              p.orgId,
              need("oauth_clients", "server_url", args.server_url),
            ),
          };
        case "mailboxes":
          return { mailboxes: await listMailAccounts(deps.db, p.userId, p.orgId, { others }) };
        case "browser_profiles":
          return { profiles: await listBrowserProfiles(deps.db, p.userId, p.orgId) };
        case "integration_apps":
          return { apps: await listIntegrationApps(deps.db, p.userId, p.orgId) };
        case "plugins":
          return { plugins: await listPlugins({ db: deps.db }, p.userId, p.orgId) };
        case "composio_usage":
          return composioUsageOf(deps.db, p.userId, p.orgId, services(deps).composioCallsPerMonth);
      }
    },
  );

  tool(
    "connect",
    {
      scope: "manage",
      title: "Connect apps and MCP servers",
      description:
        "Connections as Settings makes them. api_key: connector, api_key; custom_mcp: url; preset: preset; oauth_start: connector; mailbox_start: provider (these three give open_url for the person; with via: computer, open it on a computer where the agentes.chat desktop app runs); refresh: server_id; rename, move_to_team, disconnect: connection_id; oauth_client_set: url, client_id; oauth_client_remove: issuer; mailbox_imap: preset, address, password; mailbox_*: account_id; profile_create: machine_id, name; profile_*: profile_id; profile_request: agent; integration_create: name; integration_*: app_id. agents: who gets a new connection, else nobody. Secrets sent are write-only; a token made here is shown once. disconnect, mailbox_disconnect, integration_token, integration_secret, integration_revoke_token and *_delete need confirm: true.",
      input: z
        .object({
          action: z.enum(CONNECT),
          connector: text(80).optional(),
          url: text(500).optional(),
          api_key: text(2_000).optional(),
          headers: z
            .array(z.object({ name: text(200), value: text(4_000) }))
            .max(20)
            .optional(),
          name: text(80).optional(),
          personal: z.boolean().optional(),
          agents: list(AGENT_REF, 200).optional(),
          preset: text(60).optional(),
          server_id: ID.optional(),
          connection_id: ID.optional(),
          client_id: text(500).optional(),
          client_secret: text(2_000).optional(),
          scopes: text(1_000).optional(),
          issuer: text(500).optional(),
          address: text(320).optional(),
          password: text(500).optional(),
          username: text(320).optional(),
          imap_host: text(253).optional(),
          imap_port: int(1, 65535).optional(),
          smtp_host: text(253).optional(),
          smtp_port: int(1, 65535).optional(),
          provider: z.enum(["gmail", "outlook"]).optional(),
          account_id: ID.optional(),
          off_actions: list(MAIL_ACTIONS, 9).optional(),
          ask_actions: list(z.enum(["draft", "organize"]), 2).optional(),
          aliases: list(text(320), 20).optional(),
          default_from: text(320).nullable().optional(),
          machine_id: ID.optional(),
          profile_id: ID.optional(),
          agent: AGENT_REF.optional(),
          app_id: ID.optional(),
          color: text(20).optional(),
          channels: list(z.object({ channel_id: ID, can_post: z.boolean() }), 50).optional(),
          webhook_url: text(500).nullable().optional(),
          confirm: z.boolean().optional(),
          idempotency_key: KEY,
        })
        .strict(),
      readOnly: false,
      destructive: true,
      idempotent: false,
      openWorld: true,
    },
    async (args) => {
      const a = args.action;
      if (KEYED.has(a) && !args.idempotency_key) throw new ValidationError(`${a} needs idempotency_key.`);
      if (CONFIRMED.has(a) && args.confirm !== true)
        throw new ValidationError(`${a} needs confirm: true. What uses it now stops working.`);
      const x = services(deps);
      const custom = { ...x.custom, atLoopback: false };
      /** A server's words with what was sent in taken out: they may quote a header back. */
      const sent = [args.api_key, args.password, args.client_secret, ...(args.headers ?? []).map((h) => h.value)];
      const hidden = (words: string) =>
        sent.reduce<string>(
          (out, value) => (value && value.length >= 4 ? out.split(value).join("[hidden]") : out),
          words,
        );
      const agentIds = async () => Promise.all((args.agents ?? []).map(async (r) => (await w.agentByRef(r)).id));
      /** The connect dialog's last step: the new connection for the agents named. */
      const grant = async (connectionId: string, ids: string[]) => {
        for (const id of ids) {
          await giveConnection(deps.db, p.userId, p.orgId, id, connectionId);
          await wakeConnectCards(deps, p.orgId, id);
        }
        return ids;
      };
      /** How many agents have it, whoever was named. */
      const withAccess = async (id: string) => (await connectionAgents(deps.db, p.orgId, [id])).get(id)?.length ?? 0;
      /** A sign-in ends later, in the browser: a new connection goes to the agents named then. */
      const signInFirst = (r: { authorizeUrl: string; via?: "computer" }, ids: string[]) => ({
        open_url: r.authorizeUrl,
        ...(r.via ? { via: r.via } : {}),
        agents: ids,
        note: ids.length
          ? "A new account goes to those of these agents the person may give it to; one connected before keeps its agents."
          : "No agent can use it once signed in, until agent_access gives it.",
      });
      /** A custom server's start: connected (then the agents get it), or a sign-in to open. */
      const started = async (s: Awaited<ReturnType<typeof connectCustomServer>>, ids: string[]) => {
        // `via: "computer"` (ADR 0299): open it on a computer where the agentes.chat desktop app runs, which catches it.
        if (s.status === "oauth") {
          return { id: null, out: { status: "oauth", ...signInFirst(s, ids) } };
        }
        if (s.status !== "connected")
          return { id: null, out: { status: s.status, reason: s.reason ? hidden(s.reason) : null } };
        return {
          id: s.server.id,
          out: {
            status: "connected",
            outcome: s.outcome,
            server: {
              id: s.server.id,
              label: s.server.label,
              tools: s.server.tools.map((t) => ({ name: t.name, class: t.level })),
              tools_error: s.server.toolsError ? hidden(s.server.toolsError) : null,
            },
            agents: await grant(s.server.id, ids),
            agents_with_access: await withAccess(s.server.id),
            url: `${base}/settings/connectors`,
          },
        };
      };
      // An error goes back to the app and may be logged: what was sent in comes out of its words first.
      return w
        .once(`connection.${a}`, args.idempotency_key, async () => {
          await w.allow();
          return done(await run());
        })
        .catch((error: unknown) => {
          if (error instanceof Error) error.message = hidden(error.message);
          throw error;
        });
      async function run(): Promise<Ran> {
        switch (a) {
          case "api_key": {
            const ids = await agentIds();
            const row = await createApiKeyConnection(custom, p.userId, p.orgId, {
              connector: need(a, "connector", args.connector),
              apiKey: args.api_key,
              label: args.name,
              personal: args.personal,
              serverUrl: args.url,
            });
            return {
              id: row.id,
              out: {
                connection: connectionViewFor(row, p.userId),
                agents: await grant(row.id, ids),
                agents_with_access: await withAccess(row.id),
              },
            };
          }
          case "custom_mcp": {
            const ids = await agentIds();
            const s = await connectCustomServer(custom, p.userId, p.orgId, {
              serverUrl: need(a, "url", args.url),
              apiKey: args.api_key,
              label: args.name,
              headers: args.headers,
              personal: args.personal,
              initialAgentIds: ids,
            });
            return started(s, ids);
          }
          case "preset": {
            const ids = await agentIds();
            const preset = mcpPreset(need(a, "preset", args.preset));
            if (!preset) throw new NotFoundError("Unknown connector");
            const way = connectorListing(x.catalog).find((e) => e.id === preset.id);
            if (way?.soon)
              throw new ValidationError(`${preset.label} hasn't approved agentes.chat yet`, "connector.not_approved");
            const s = await connectCustomServer(custom, p.userId, p.orgId, {
              serverUrl: way?.serverUrl ?? preset.serverUrl,
              label: preset.label,
              personal: args.personal,
              initialAgentIds: ids,
            });
            return started(s, ids);
          }
          case "oauth_start": {
            const ids = await agentIds();
            const r = await startOAuth(custom, p.userId, p.orgId, need(a, "connector", args.connector), {
              personal: args.personal,
              initialAgentIds: ids,
            });
            return { id: null, out: signInFirst(r, ids) };
          }
          case "refresh": {
            const s = await refreshCustomServer(custom, p.userId, p.orgId, need(a, "server_id", args.server_id));
            return {
              id: s.id,
              out: { id: s.id, status: s.status, tools: s.tools.map((t) => ({ name: t.name, class: t.level })) },
            };
          }
          case "rename":
          case "move_to_team": {
            const id = need(a, "connection_id", args.connection_id);
            const row =
              a === "rename"
                ? await renameConnection(deps.db, p.userId, p.orgId, id, need(a, "name", args.name))
                : await moveConnectionToTeam(deps.db, p.userId, p.orgId, id);
            return { id, out: { connection: connectionViewFor(row, p.userId) } };
          }
          case "disconnect": {
            const id = need(a, "connection_id", args.connection_id);
            await x.disconnect(p.userId, p.orgId, id);
            return { id, out: { disconnected: id } };
          }
          case "oauth_client_set": {
            const r = await setOwnOAuthClient(x.custom, p.userId, p.orgId, {
              serverUrl: need(a, "url", args.url),
              clientId: need(a, "client_id", args.client_id),
              clientSecret: args.client_secret,
              scopes: args.scopes,
            });
            return { id: null, out: { oauth_client: r } };
          }
          case "oauth_client_remove":
            await removeOwnOAuthClient(x.custom, p.userId, p.orgId, need(a, "issuer", args.issuer));
            return { id: null, out: { removed: args.issuer } };
          case "mailbox_imap": {
            const r = await createImapAccount(x.mail, p.userId, p.orgId, {
              preset: need(a, "preset", args.preset),
              address: need(a, "address", args.address),
              password: need(a, "password", args.password),
              label: args.name,
              username: args.username,
              imapHost: args.imap_host,
              imapPort: args.imap_port,
              smtpHost: args.smtp_host,
              smtpPort: args.smtp_port,
            });
            if (!r.ok) throw new ValidationError(`The mailbox didn't connect: ${r.error}.`);
            return { id: r.account.id, out: { mailbox: r.account } };
          }
          case "mailbox_start": {
            const r = await startComposioConnect(x.mail, p.userId, p.orgId, {
              provider: need(a, "provider", args.provider),
              label: args.name,
              accountId: args.account_id,
            });
            return { id: r.accountId, out: { account_id: r.accountId, open_url: r.redirectUrl } };
          }
          case "mailbox_edit": {
            const id = need(a, "account_id", args.account_id);
            const r = await updateMailAccount(x.mail, p.userId, p.orgId, id, {
              label: args.name,
              password: args.password,
              offActions: args.off_actions,
              askActions: args.ask_actions,
              aliases: args.aliases,
              defaultFrom: args.default_from,
            });
            if (!r.ok) throw new ValidationError(`The mailbox didn't take the change: ${r.error}.`);
            return { id, out: { mailbox: r.account } };
          }
          case "mailbox_disconnect": {
            const id = need(a, "account_id", args.account_id);
            await revokeMailAccount(x.mail, p.userId, p.orgId, id);
            return { id, out: { disconnected: id } };
          }
          case "profile_create": {
            const view = await createBrowserProfile({ db: deps.db, hub: x.cards.hub ?? undefined }, p.userId, p.orgId, {
              machineId: need(a, "machine_id", args.machine_id),
              name: need(a, "name", args.name),
              agentIds: await agentIds(),
            });
            return { id: view.id, out: { profile: view } };
          }
          case "profile_edit": {
            const id = need(a, "profile_id", args.profile_id);
            if (args.name === undefined && !args.agents)
              throw new ValidationError("profile_edit needs name or agents.");
            let view =
              args.name !== undefined ? await renameBrowserProfile(deps.db, p.userId, p.orgId, id, args.name) : null;
            if (args.agents) view = await setBrowserProfileAgents(deps.db, p.userId, p.orgId, id, await agentIds());
            return { id, out: { profile: view } };
          }
          case "profile_delete": {
            const id = need(a, "profile_id", args.profile_id);
            await deleteBrowserProfile({ db: deps.db, hub: x.cards.hub ?? undefined }, p.userId, p.orgId, id);
            return { id, out: { deleted: id } };
          }
          case "profile_request": {
            const agent = await w.agentByRef(need(a, "agent", args.agent));
            await requestBrowserProfile({ db: deps.db, pubsub: deps.pubsub }, p.userId, p.orgId, agent.id);
            return { id: agent.id, out: { asked: true } };
          }
          case "integration_create":
          case "integration_edit": {
            const fields = {
              ...(args.name !== undefined ? { name: args.name } : {}),
              ...(args.color !== undefined ? { color: args.color } : {}),
              ...(args.channels
                ? { channels: args.channels.map((c) => ({ channelId: c.channel_id, canPost: c.can_post })) }
                : {}),
              ...(args.webhook_url !== undefined ? { webhookUrl: args.webhook_url } : {}),
            };
            const r =
              a === "integration_create"
                ? await createIntegrationApp(x.integrations, p.userId, p.orgId, {
                    ...fields,
                    name: need(a, "name", args.name),
                    channels: fields.channels ?? [],
                  })
                : await updateIntegrationApp(x.integrations, p.userId, p.orgId, need(a, "app_id", args.app_id), fields);
            const token = "token" in r ? r.token : null;
            return {
              id: r.app.id,
              out: { app: r.app },
              unkept: { token, webhook_secret: r.webhookSecret ?? null, shown_once: Boolean(token || r.webhookSecret) },
            };
          }
          case "integration_token": {
            const r = await rotateIntegrationToken(x.integrations, p.userId, p.orgId, need(a, "app_id", args.app_id));
            return { id: r.app.id, out: { app: r.app }, secret: r.token };
          }
          case "integration_secret": {
            const r = await rotateWebhookSecret(x.integrations, p.userId, p.orgId, need(a, "app_id", args.app_id));
            return { id: r.app.id, out: { app: r.app }, secret: r.webhookSecret };
          }
          case "integration_revoke_token": {
            const id = need(a, "app_id", args.app_id);
            return { id, out: { app: await revokeIntegrationToken(x.integrations, p.userId, p.orgId, id) } };
          }
          case "integration_delete": {
            const id = need(a, "app_id", args.app_id);
            await deleteIntegrationApp(x.integrations, p.userId, p.orgId, id);
            return { id, out: { deleted: id } };
          }
        }
      }
    },
  );

  tool(
    "connector_tools",
    {
      scope: "manage",
      title: "Classify an MCP server's tools",
      description:
        "Classes for the tools of a server connected by address: set (tools by name and class; the rest keep theirs) or accept_suggestion. Tools come in working at the suggested class (approval when sensitive or a guess).",
      input: z
        .object({
          server_id: ID,
          action: z.enum(["set", "accept_suggestion"]),
          name: text(80).optional(),
          tools: z
            .array(
              z.object({
                name: text(200),
                class: z.enum(["read", "write", "approval", "off"]),
                label: text(120).optional(),
              }),
            )
            .max(1_000)
            .optional(),
          use_server_instructions: z.boolean().optional(),
          idempotency_key: KEY,
        })
        .strict(),
      readOnly: false,
      destructive: false,
      idempotent: true,
      openWorld: false,
    },
    async (args) => {
      const x = services(deps);
      return w.once(`connection.tools_${args.action}`, args.idempotency_key, async () => {
        await w.allow();
        if (args.action === "accept_suggestion") {
          const r = await acceptCustomSuggestion(x.custom, p.userId, p.orgId, args.server_id);
          return done({
            id: args.server_id,
            out: {
              tools: r.server.tools.map((t) => ({ name: t.name, class: t.level })),
              agents_without_access: r.agentsWithoutAccess,
            },
          });
        }
        const [server] = (await listCustomServers(deps.db, p.userId, p.orgId, { others: true })).filter(
          (s) => s.id === args.server_id,
        );
        if (!server) throw new NotFoundError("No server connected by address with this id");
        const given = new Map((args.tools ?? []).map((t) => [t.name, t]));
        for (const name of given.keys())
          if (!server.tools.some((t) => t.name === name)) throw new ValidationError(`The server has no tool ${name}.`);
        const saved = await saveCustomTools(x.custom, p.userId, p.orgId, args.server_id, {
          label: args.name ?? server.label,
          useInstructions: args.use_server_instructions,
          tools: server.tools.flatMap((t): ToolDecisionInput[] => {
            const g = given.get(t.name);
            if (g) return [{ name: t.name, access: g.class, label: g.label ?? t.label, confirmed: true }];
            // The rest stay as they are: their names, and a guessed level nobody set stays marked new.
            return t.access ? [{ name: t.name, access: t.access, label: t.label, confirmed: false }] : [];
          }),
        });
        return done({
          id: args.server_id,
          out: { tools: saved.tools.map((t) => ({ name: t.name, class: t.access })) },
        });
      });
    },
  );

  tool(
    "read_vault",
    {
      scope: "read",
      title: "Read the Vault's names",
      description:
        "Vault items, AI keys and agent secrets by name and access, with no value. item needs item_id, agent_secrets agent.",
      input: z
        .object({
          what: z.enum(["items", "item", "credentials", "agent_secrets"]),
          item_id: ID.optional(),
          agent: AGENT_REF.optional(),
        })
        .strict(),
      readOnly: true,
      destructive: false,
      idempotent: true,
      openWorld: false,
    },
    async (args) => {
      switch (args.what) {
        case "items": {
          const v = await listVault(services(deps).vault, p.userId, p.orgId);
          return {
            items: v.items.map(({ contact: _c, ...i }) => i),
            connections: v.connections,
            url: `${base}/settings/vault`,
          };
        }
        case "item": {
          const { contact: _c, ...item } = await getVaultItem(
            services(deps).vault,
            p.userId,
            p.orgId,
            need("item", "item_id", args.item_id),
          );
          return { item };
        }
        case "credentials":
          return {
            credentials: (await listCredentials(deps.db, p.userId, p.orgId, services(deps).keyWrappers)).map((c) => ({
              id: c.id,
              provider: c.provider,
              label: c.label,
              key_hint: c.keyHint,
              default: c.isDefault === true,
              used_by: c.usedBy ?? [],
            })),
          };
        case "agent_secrets": {
          const agent = await w.agentByRef(need("agent_secrets", "agent", args.agent));
          return {
            secrets: (await listAgentSecrets(deps.db, p.userId, p.orgId, agent.id)).map((s) => ({ name: s.name })),
          };
        }
      }
    },
  );
}
