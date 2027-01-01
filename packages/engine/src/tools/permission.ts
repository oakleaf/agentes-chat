import type { PubSub } from "@agenteschat/adapters";
import { and, eq, isNull, or, schema } from "@agenteschat/db";
import { browsersForRun } from "../browser/device-link";
import { browserGivable, notifyBrowser, shownName } from "../browser/devices";
import { browserProfilesFor, grantBrowserProfile } from "../browser/profiles";
import { wakeConnectCards } from "../connectors/connect-cards";
import type { ServedAgents } from "../connectors/mcp";
import { getChannelCached } from "../context";
import { ownerApprovers } from "../personal-use";
import { onlyServesText } from "../team";
import { REQUEST_PERMISSION_TOOL } from "./permission-name";
import {
  ALL_TOOLS,
  BUILTIN_SCOPES,
  CONNECTOR_ALL,
  grantedScopeKeys,
  grantKey,
  grantScopes,
  impliedByWrite,
  mailConnectionIds,
  NOT_IN_ALL,
} from "./scopes";
import type { ListedFor, ToolContext, ToolDefinition, ToolSource } from "./types";

export { REQUEST_PERMISSION_TOOL };

export interface MissingPermission {
  /** A built-in scope (`browser:use`) or `connector:<connectionId>`. */
  id: string;
  label: string;
  connectionId: string | null;
  scope: string;
  /** A browser profile of the workspace (ADR 0110): granted on its own, never through "all tools". */
  profileId?: string;
  /** The person's own paired browser (ADR 0303): only they give it, in their own DM with the agent. */
  browser?: { deviceId: string; ownerUserId: string };
}

const PERSONAL_BROWSER_PREFIX = "personal-browser:";

/**
 * The person's own paired browsers this agent may be given and isn't yet, on their own request in their DM with it
 * (`browsersForRun`'s conditions): the switch that is only off.
 */
async function browsersToGive(
  ctx: Pick<ToolContext, "db" | "orgId" | "agentId"> & Partial<Pick<ToolContext, "runId" | "channelId">>,
) {
  if (!ctx.runId || !ctx.channelId) return [];
  // Only in a person's DM with this agent: anywhere else, nothing to read.
  const channel = await getChannelCached(ctx.db, ctx.orgId, ctx.channelId);
  if (channel?.kind !== "dm" || !channel.dmKey?.startsWith(`a:${ctx.agentId}|u:`)) return [];
  const rows = await browsersForRun(
    ctx.db,
    { orgId: ctx.orgId, agentId: ctx.agentId, runId: ctx.runId },
    undefined,
    false,
  );
  const out: MissingPermission[] = [];
  for (const { device } of rows) {
    if (!(await browserGivable(ctx.db, device, ctx.agentId).catch(() => false))) continue;
    out.push({
      id: `${PERSONAL_BROWSER_PREFIX}${device.id}`,
      label: `Your own browser "${await shownName(ctx.db, device)}"`,
      connectionId: null,
      scope: "",
      browser: { deviceId: device.id, ownerUserId: device.ownerUserId },
    });
  }
  return out;
}

/**
 * What the agent could still be given: built-in scopes it doesn't hold (nor
 * through "all tools" or a write scope), and the org's connectors it has no
 * grant on at all (mailboxes and databases have their own screens).
 */
export async function missingPermissions(
  ctx: Pick<ToolContext, "db" | "orgId" | "agentId"> & Partial<Pick<ToolContext, "runId" | "channelId">>,
  run?: ListedFor,
) {
  const granted = await grantedScopeKeys(ctx.db, ctx.orgId, ctx.agentId);
  const all = granted.has(grantKey(null, ALL_TOOLS));
  const out: MissingPermission[] = [];
  for (const [scope, info] of Object.entries(BUILTIN_SCOPES)) {
    if (granted.has(grantKey(null, scope))) continue;
    const write = impliedByWrite(scope);
    if (write && granted.has(grantKey(null, write))) continue;
    if (all && !NOT_IN_ALL.has(scope)) continue;
    out.push({ id: scope, label: info.label, connectionId: null, scope });
  }
  const [connections, { others }, browsers] = await Promise.all([
    all ? [] : connectionsToGive(ctx, granted),
    run?.profiles?.() ?? browserProfilesFor(ctx.db, ctx.orgId, ctx.agentId),
    browsersToGive(ctx).catch(() => []),
  ]);
  for (const c of connections) {
    out.push({ id: `connector:${c.id}`, label: c.label, connectionId: c.id, scope: CONNECTOR_ALL });
  }
  for (const pr of others) {
    out.push({
      id: `browser-profile:${pr.id}`,
      label: `Browser profile "${pr.name}"`,
      connectionId: null,
      scope: "",
      profileId: pr.id,
    });
  }
  out.push(...browsers);
  return out;
}

/** The team's connectors the agent has no grant on at all, mailboxes and databases aside. */
async function connectionsToGive(ctx: Pick<ToolContext, "db" | "orgId" | "agentId">, granted: Set<string>) {
  const held = new Set([...granted].map((k) => k.split("|")[0]));
  const connections = await ctx.db
    .select({ id: schema.connectorConnections.id, label: schema.connectorConnections.label })
    .from(schema.connectorConnections)
    .where(
      and(
        eq(schema.connectorConnections.orgId, ctx.orgId),
        isNull(schema.connectorConnections.revokedAt),
        // A person's own connection reaches an agent only from that person, never through a card.
        isNull(schema.connectorConnections.ownerUserId),
        // Another agent's own connection (ADR 0270) is never this one's.
        or(isNull(schema.connectorConnections.agentId), eq(schema.connectorConnections.agentId, ctx.agentId)),
      ),
    );
  const free = connections.filter((c) => !held.has(c.id));
  const own = await mailConnectionIds(
    ctx.db,
    ctx.orgId,
    free.map((c) => c.id),
  );
  return free.filter((c) => !own.has(c.id));
}

/**
 * `request_permission`: an agent that lacks something a request needs asks
 * for it instead of failing. Always an approval (the existing card, "Esperando
 * você", push); approving turns it on for the agent (a connector: all its
 * tools, sensitive ones still ask every time). Only those who give it access on the agent's page decide
 * (`decidingKeys` in approvals.ts), and the grant is theirs. Always listed (an
 * approved card still finds it once nothing is missing), with what is. A connection whose key serves other agents
 * (`servedAgents`) is refused before any card: approved, its tools would only fail.
 */
export function createPermissionToolSource(deps: { pubsub?: PubSub; servedAgents?: ServedAgents } = {}): ToolSource {
  return {
    name: "permissions",
    async tools(ctx, run) {
      const missing = await missingPermissions(ctx, run).catch(() => []);
      const labels = new Map(missing.map((m) => [m.id, m.label]));
      const tool: ToolDefinition = {
        name: REQUEST_PERMISSION_TOOL,
        description: `Ask an admin for needed access until revoked. Explain your first action, its target and purpose. Wait for their decision. ${
          missing.length
            ? `Not yet on for you: ${missing.map((m) => `${m.id} (${m.label})`).join("; ")}.`
            : "Everything you can be given is already on."
        }${labels.has("issues:write") ? " A task goes on our board: ask for issues:write, never make it in another tool the person didn't name." : ""}`,
        scope: "",
        sensitive: true,
        inputSchema: {
          type: "object",
          properties: {
            permission: missing.length
              ? { type: "string", enum: missing.map((m) => m.id) }
              : { type: "string", maxLength: 200 },
          },
          required: ["permission"],
          additionalProperties: false,
        },
        describe(input) {
          const id = String(input.permission ?? "");
          return { title: `Turn on: ${labels.get(id) ?? id}` };
        },
        async checkCall(input, c) {
          const id = String(input.permission ?? "");
          if (!deps.servedAgents || !id.startsWith("connector:")) return { ok: true };
          const serves = await deps.servedAgents(c, id.slice("connector:".length));
          if (!serves || serves.includes(c.agentId)) return { ok: true };
          return { ok: false, message: `Not turned on: ${await onlyServesText(c, labels.get(id) ?? id, serves)}` };
        },
        // The person's own browser is theirs alone to give: only they decide its card, admins included.
        async approvers(input, c, requestedBy) {
          const id = String(input.permission ?? "");
          if (!id.startsWith(PERSONAL_BROWSER_PREFIX)) return { ok: true, approvers: null };
          const wanted = (await browsersToGive(c)).find((m) => m.id === id);
          if (!wanted?.browser) return { ok: false, message: `${id} can't be offered in this conversation.` };
          return ownerApprovers(c.db, c.orgId, wanted.browser.ownerUserId, requestedBy, true);
        },
        async execute(input, c) {
          const id = String(input.permission ?? "");
          // Read again: it may have been turned on (or the connector removed) while the card waited.
          const wanted = (await missingPermissions(c)).find((m) => m.id === id);
          if (!wanted)
            return {
              content: `Nothing to turn on: ${labels.get(id) ?? id} is already on for you, or no longer exists.`,
            };
          // The person who approved the card gave it, as on the agent's page.
          const [approval] = await c.db
            .select({ by: schema.approvals.decidedByUserId })
            .from(schema.approvals)
            .where(and(eq(schema.approvals.runId, c.runId), eq(schema.approvals.toolUseId, c.toolUseId ?? "")));
          const by = approval?.by ?? null;
          if (wanted.browser) {
            if (by !== wanted.browser.ownerUserId)
              return { content: `Only the browser's owner can give it: ${wanted.label} stays off.`, isError: true };
            await c.db
              .insert(schema.browserDeviceGrants)
              .values({ orgId: c.orgId, deviceId: wanted.browser.deviceId, agentId: c.agentId })
              .onConflictDoNothing();
            if (deps.pubsub)
              await notifyBrowser(
                { db: c.db, pubsub: deps.pubsub },
                { id: wanted.browser.deviceId, orgId: c.orgId, ownerUserId: wanted.browser.ownerUserId },
              );
            return {
              content: `Turned on: ${wanted.label}. Use it with personal_browser from your next step; carry on with the request.`,
            };
          }
          if (wanted.profileId) {
            await grantBrowserProfile(
              c.db,
              c.orgId,
              wanted.profileId,
              c.agentId,
              by ? { type: "person", id: by } : { type: "agent", id: c.agentId },
            );
            return {
              content: `Turned on: ${wanted.label}. Switch to it with browser_profile; carry on with the request.`,
            };
          }
          await grantScopes(c.db, c.orgId, c.agentId, [{ connectionId: wanted.connectionId, scope: wanted.scope }], by);
          if (wanted.connectionId) await wakeConnectCards({ db: c.db }, c.orgId, c.agentId, { atWorkIn: c.channelId });
          return {
            content: `Turned on: ${wanted.label}. Its tools are yours from your next step; carry on with the request.`,
          };
        },
      };
      return [tool];
    },
  };
}
