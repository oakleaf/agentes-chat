import { type PubSub, redactCommon } from "@agenteschat/adapters";
import { and, type Database, eq, inArray, isNotNull, isNull, or, schema, sql } from "@agenteschat/db";
import {
  type CodingAppId,
  codingApps,
  isCodingApp,
  isDirectCodingApp,
  isPairedCodingApp,
  reportsSteps,
} from "@agenteschat/providers/coding";
import { getAgent, requireAgentManager } from "../agents";
import { recordAudit } from "../audit";
import { CONFIDENTIAL_META_KEY } from "../confidential";
import { connectorKeyOf } from "../connector-usage";
import { type ConnectorDeps, toolPrefixOfConnection, withConnectionHeaders } from "../connectors/connections";
import { customScope, isCustom, type ToolAccess } from "../connectors/custom";
import { connectOverHttp, exposedToolName } from "../connectors/mcp";
import { signedInBySql } from "../connectors/signed-in-by";
import { activeConnection, activeService } from "../connectors/transport";
import { ForbiddenError, ValidationError } from "../errors";
import type { GitHubAppAccess } from "../git/github-call";
import type { MachineCaller } from "../machine-hub";
import { ownBody, ownTyped } from "../message-origin";
import { getMessage } from "../messages";
import { codeRunning } from "../sandbox";
import { assertCanWork } from "../standing";
import { freshGrantedKeys, isAllowed, toolAccess } from "../tools/scopes";
import type { ToolContext } from "../tools/types";
import { codingComputers, installedCodingComputers, requireCodingComputer } from "./computers";
import { declaredSource, readDeclaration, readingTools } from "./declared";
import { requestedApp } from "./project-request";
import { projectOptions } from "./projects";
import type { CodingMcpCall, CodingProvider, McpCodingAdapter, ProjectImport } from "./provider";
import { bindCodingMcp, codingAdapters, codingLaunchTools, directCodingApps, pairedCodingApps } from "./registry";
import type { SessionSource } from "./source";

const { codingDestinations, connectorConnections, customTools } = schema;

export interface CodingDeps {
  db: Database;
  pubsub: PubSub;
  connectors: ConnectorDeps;
  hub?: MachineCaller | null;
  github?: GitHubAppAccess;
}

export type Destination = typeof codingDestinations.$inferSelect;
export type CodingTask = typeof schema.codingTasks.$inferSelect;
export type DestinationInput = {
  provider: Destination["provider"] | null;
  connectionId?: string | null;
  projectId?: string | null;
};

const forAgent = (orgId: string, agentId: string) =>
  and(eq(codingDestinations.orgId, orgId), eq(codingDestinations.agentId, agentId));

export async function destination(db: Database, orgId: string, agentId: string) {
  const [row] = await db.select().from(codingDestinations).where(forAgent(orgId, agentId));
  return row && isCodingApp(row.provider) ? row : undefined;
}

async function mcpConnections(db: Database, orgId: string) {
  const advertised = await db
    .select({ id: connectorConnections.id, label: connectorConnections.label, tool: customTools.name })
    .from(connectorConnections)
    .innerJoin(customTools, and(eq(customTools.connectionId, connectorConnections.id), eq(customTools.orgId, orgId)))
    .where(
      and(
        activeService(orgId),
        isNull(connectorConnections.ownerUserId),
        // An agent's own connection (ADR 0270) signs in as that agent alone.
        isNull(connectorConnections.agentId),
        eq(connectorConnections.status, "active"),
        inArray(
          customTools.name,
          codingLaunchTools.map((tool) => tool.name),
        ),
        isNull(customTools.removedAt),
      ),
    )
    .orderBy(connectorConnections.label);
  const byConnection = new Map<string, { id: string; label: string; providers: CodingAppId[] }>();
  for (const { id, label, tool } of advertised) {
    const row = byConnection.get(id) ?? { id, label, providers: [] as CodingAppId[] };
    for (const { name, provider } of codingLaunchTools)
      if (name === tool && !row.providers.includes(provider)) row.providers.push(provider);
    byConnection.set(id, row);
  }
  return [...byConnection.values()];
}

/** Only expose the connection ID to the editor. The underlying computer can have several different apps. */
async function codingPairings(db: Database, orgId: string, userId: string) {
  const groups = await Promise.all(pairedCodingApps.map((id) => codingAdapters[id].pairing.targets(db, orgId, userId)));
  return groups.flat().map(({ provider, id, label }) => ({ provider, id, label }));
}

export async function codingSettings(db: Database, actorId: string, orgId: string, agentId: string) {
  await requireAgentManager(db, actorId, orgId, agentId);
  const [agent, saved, computers, connections, pairings] = await Promise.all([
    getAgent(db, orgId, agentId),
    destination(db, orgId, agentId),
    codingComputers(db, orgId, actorId, agentId),
    mcpConnections(db, orgId),
    codingPairings(db, orgId, actorId),
  ]);
  const defaultComputerId = computers.find((computer) => computer.id === agent?.machineId)?.id ?? null;
  return {
    provider: saved?.provider ?? null,
    connectionId: saved?.targetId ?? null,
    projectId: saved?.projectId ?? null,
    connections,
    computers,
    ...(pairings.length && { pairings }),
    defaultComputerId,
    hasComputer: !!defaultComputerId,
  };
}

/** Only the requester with controls sees the current display name. Recheck sharing
 * at read time so neither a removed machine nor a new connection can supply it. */
export async function codingTargetLabel(db: Database, actorId: string, task: CodingTask) {
  const { orgId, agentId, targetId } = task;
  let label: string | undefined;
  if (!isCodingApp(task.provider)) return null;
  if (isPairedCodingApp(task.provider)) {
    label = (await codingAdapters[task.provider].pairing.targets(db, orgId, actorId, targetId))[0]?.label;
  } else if (isDirectCodingApp(task.provider)) {
    const computers = await codingComputers(db, orgId, actorId, agentId);
    label = computers.find((computer) => computer.id === targetId)?.label;
  } else {
    const [connection] = await db
      .select({ label: connectorConnections.label })
      .from(connectorConnections)
      .where(
        and(
          activeService(orgId),
          eq(connectorConnections.id, targetId),
          eq(connectorConnections.status, "active"),
          isNull(connectorConnections.ownerUserId),
          // An agent's own connection (ADR 0270) signs in as that agent alone.
          isNull(connectorConnections.agentId),
        ),
      );
    label = connection?.label ?? undefined;
  }
  return targetLabel(label);
}

function targetLabel(label: string | undefined) {
  const name = label?.trim();
  if (!name || name.length > 160 || /[\p{Cc}\p{Cf}\\/]/u.test(name) || redactCommon(name) !== name) return null;
  return name;
}

/** A preference is a hint for a new task. It neither grants access nor removes
 * another authorized destination. Discovery is entirely local to the database. */
export async function codingOptions(deps: CodingDeps, ctx: ToolContext, userId: string) {
  const { db } = deps;
  const { orgId, agentId } = ctx;
  const [saved, connections, request, pairings] = await Promise.all([
    destination(db, orgId, agentId),
    mcpConnections(db, orgId),
    deps.hub && ctx.triggerMessageId ? getMessage(db, orgId, ctx.triggerMessageId) : null,
    deps.hub ? codingPairings(db, orgId, userId) : [],
  ]);
  const explicit =
    request &&
    request.channelId === ctx.channelId &&
    request.authorUserId === userId &&
    !request.deletedAt &&
    ownTyped(request)
      ? requestedApp([ownBody(request)])
      : undefined;
  const candidates = connections.flatMap(({ id, label, providers }) =>
    providers.map((provider) => ({ provider, targetId: id, label })),
  );
  if (deps.hub) {
    for (const provider of directCodingApps) {
      const computers = await installedCodingComputers(
        db,
        orgId,
        userId,
        agentId,
        provider,
        explicit === provider,
        saved?.provider === provider ? saved.targetId : undefined,
      ).catch((error) => {
        if (error instanceof ForbiddenError) return [];
        throw error;
      });
      for (const { id, label } of computers) candidates.push({ provider, targetId: id, label });
    }
  }
  for (const { provider, id, label } of pairings) candidates.push({ provider, targetId: id, label });
  const options = await Promise.all(
    candidates.map(async ({ provider, targetId, label }) => {
      const preferred = saved?.targetId === targetId && saved.provider === provider;
      const dest = { orgId, agentId, provider, targetId, projectId: preferred ? saved.projectId : null };
      const access = await resolveCoding(deps, dest, userId).catch(() => null);
      return access && { dest, access, preferred, target: targetLabel(label) };
    }),
  );
  return options.filter((option) => option !== null);
}

export interface CodingAccess {
  provider: CodingProvider;
  projectImport?: ProjectImport;
  /** Optional read grant. Only used after a definite refusal for lack of a default. */
  listModels?: (search?: string) => Promise<string[]>;
  mcp?: { prefix: string; key: string; adapter: McpCodingAdapter };
  /** A write that goes through the gateway must carry the same approval as the underlying action. */
  asks: (op: "start" | "send" | "stop") => boolean;
}

/** Resolve from the stored target every time, including polls. A different computer/account never inherits a task. */
export async function resolveCoding(deps: CodingDeps, dest: Destination, userId: string): Promise<CodingAccess> {
  const { db } = deps;
  const { orgId, agentId, targetId } = dest;
  if (!isCodingApp(dest.provider)) throw new ForbiddenError("Unknown coding app");
  const adapter = codingAdapters[dest.provider];
  const { label } = codingApps[dest.provider];
  await assertCanWork(db, orgId, agentId);
  const [agent, keys] = await Promise.all([getAgent(db, orgId, agentId), freshGrantedKeys(db, orgId, agentId)]);
  if (!agent || agent.archivedAt) throw new ForbiddenError();
  if (adapter.target === "computer") {
    const grant = await codeRunning(db, orgId, agentId, keys);
    if (grant.refused || !deps.hub) throw new ForbiddenError(`${label} needs code access on the agent's computer`);
    const scope = { id: agent.id, handle: agent.handle, name: agent.name };
    const asks = () => grant.approvals;
    if ("pairing" in adapter) {
      const { pairing } = adapter;
      const [link] = await pairing.targets(db, orgId, userId, targetId);
      if (!link) throw new ForbiddenError(`Choose a connected ${label} computer`);
      return {
        provider: adapter.create(deps.hub, link.machineId, scope, {
          id: link.id,
          revoked: () => pairing.revoke(deps, orgId, link.id, link.machineId),
        }),
        asks,
      };
    }
    await requireCodingComputer(db, orgId, userId, agentId, targetId);
    return { provider: adapter.create(deps.hub, targetId, scope), asks };
  }

  const [connection] = await db
    .select()
    .from(connectorConnections)
    .where(
      and(
        activeService(orgId),
        eq(connectorConnections.id, targetId),
        isNull(connectorConnections.ownerUserId),
        // An agent's own connection (ADR 0270) signs in as that agent alone.
        isNull(connectorConnections.agentId),
        eq(connectorConnections.status, "active"),
      ),
    );
  if (!connection || !isCustom(connection)) throw new ForbiddenError(`Connect ${label} for the workspace first`);
  const rows = await db
    .select()
    .from(customTools)
    .where(and(eq(customTools.orgId, orgId), eq(customTools.connectionId, targetId), isNull(customTools.removedAt)));
  const prefix = toolPrefixOfConnection(connection);
  const allowed = (name: string) => {
    const row = rows.find((t) => t.name === name);
    if (!row || !["read", "write", "approval"].includes(row.access ?? "")) return null;
    const access = row.access as ToolAccess;
    const tool = { name: exposedToolName(prefix, name), connectionId: targetId, scope: customScope(targetId, access) };
    if (!isAllowed(toolAccess(keys, tool))) return null;
    return { access, asks: row.sensitive || access === "approval" };
  };
  return {
    mcp: { prefix, key: connectorKeyOf(connection), adapter },
    ...bindCodingMcp(adapter, label, allowed, codingMcpCall(deps, connection)),
  };
}

/** Calls the connection's server with its own sign-in. Whoever may call what is decided before this. */
function codingMcpCall(
  { connectors }: CodingDeps,
  connection: typeof connectorConnections.$inferSelect,
): CodingMcpCall {
  return (name, args) =>
    withConnectionHeaders(connectors, connection, async (headers) => {
      const session = await (connectors.connect ?? connectOverHttp)(connection, headers);
      try {
        const result = await session.callTool(name, args);
        if (result.meta?.[CONFIDENTIAL_META_KEY] === true) throw new ForbiddenError();
        // A server can echo an opaque bearer token even in a successful structured reply.
        const output = JSON.stringify(result.structuredContent ?? result.content);
        for (const value of Object.values(headers)) {
          const secret = value.replace(/^Bearer /i, "");
          if (secret.length >= 8 && output.includes(JSON.stringify(secret).slice(1, -1))) throw new ForbiddenError();
        }
        return result;
      } finally {
        await session.close().catch(() => {});
      }
    });
}

const sessionAdapters = codingLaunchTools.flatMap(({ provider, name }) => {
  const adapter = codingAdapters[provider];
  return adapter.target === "mcp" && adapter.sessions
    ? [{ provider, launch: name, adapter, sessions: adapter.sessions }]
    : [];
});

/**
 * Where this person's own sessions come from (ADR 0320): the connections they signed in to themselves, whose app we
 * adapt or whose server declares its sessions. Never someone else's: an account's sessions belong to whoever
 * connected it.
 */
export async function ownSessionSources(
  deps: CodingDeps,
  userId: string,
  orgId: string,
  connectionId?: string,
): Promise<{ id: string; source: SessionSource }[]> {
  const rows = await deps.db
    .select({ connection: connectorConnections, tool: customTools.name, declared: customTools.sessions })
    .from(connectorConnections)
    .innerJoin(customTools, and(eq(customTools.connectionId, connectorConnections.id), eq(customTools.orgId, orgId)))
    .where(
      and(
        activeService(orgId),
        eq(sql`coalesce(${signedInBySql}, ${connectorConnections.createdByUserId})`, userId),
        // Theirs alone, or the team's that they signed in to.
        or(isNull(connectorConnections.ownerUserId), eq(connectorConnections.ownerUserId, userId)),
        eq(connectorConnections.status, "active"),
        or(
          // A key an administrator pasted may be the team's. Signing in is each person's own.
          and(
            eq(connectorConnections.authType, "oauth"),
            inArray(
              customTools.name,
              sessionAdapters.map(({ launch }) => launch),
            ),
          ),
          isNotNull(customTools.sessions),
        ),
        isNull(customTools.removedAt),
        connectionId ? eq(connectorConnections.id, connectionId) : undefined,
      ),
    );
  const found = new Map<string, SessionSource>();
  for (const { connection, tool } of rows) {
    const known = sessionAdapters.find(({ launch }) => launch === tool);
    if (!known || !isCustom(connection)) continue;
    const call = codingMcpCall(deps, connection);
    found.set(connection.id, {
      app: { id: known.provider, name: codingApps[known.provider].label, icon: null },
      can: reportsSteps(known.provider) ? ["send", "stop", "steps"] : ["send", "stop"],
      list: known.sessions(call, connection.id),
      open: () => known.adapter.create(call),
    });
  }
  for (const { connection, tool, declared: raw } of rows) {
    const declared = readDeclaration(raw);
    if (!declared || !isCustom(connection) || found.has(connection.id)) continue;
    if (!(await onlyRead(deps.db, connection.id, readingTools(declared, tool)))) continue;
    const { label, icon } = connection;
    found.set(connection.id, declaredSource(declared, tool, { name: label, icon }, codingMcpCall(deps, connection)));
  }
  return [...found].map(([id, source]) => ({ id, source }));
}

/** Typing `#` calls these with nobody pressing anything, so each must be one the workspace lists as only reading. */
async function onlyRead(db: Database, connectionId: string, names: string[]) {
  const wanted = new Set(names);
  const rows = await db
    .select({ name: customTools.name })
    .from(customTools)
    .where(
      and(
        eq(customTools.connectionId, connectionId),
        inArray(customTools.name, [...wanted]),
        eq(customTools.access, "read"),
        eq(customTools.sensitive, false),
        isNull(customTools.removedAt),
      ),
    );
  return rows.length === wanted.size;
}

async function selected(deps: CodingDeps, actorId: string, orgId: string, agentId: string, input: DestinationInput) {
  await requireAgentManager(deps.db, actorId, orgId, agentId);
  if (!isCodingApp(input.provider)) throw new ValidationError("Choose a connected coding app");
  const targetId =
    input.connectionId ??
    (isDirectCodingApp(input.provider) ? (await getAgent(deps.db, orgId, agentId))?.machineId : null);
  if (!targetId) throw new ValidationError("Choose a connected coding app");
  const dest = { orgId, agentId, provider: input.provider, targetId, projectId: input.projectId ?? null };
  const access = await resolveCoding(deps, dest, actorId);
  return { dest, access };
}

export async function codingProjects(
  deps: CodingDeps,
  actorId: string,
  orgId: string,
  agentId: string,
  input: DestinationInput,
) {
  const { access } = await selected(deps, actorId, orgId, agentId, input);
  try {
    return { projects: projectOptions(await access.provider.projects()) };
  } catch {
    throw new ValidationError("The coding app couldn't list its projects");
  }
}

export async function setCodingDestination(
  deps: CodingDeps,
  actorId: string,
  orgId: string,
  agentId: string,
  input: DestinationInput,
) {
  await requireAgentManager(deps.db, actorId, orgId, agentId);
  const choice = input.provider === null ? null : await selected(deps, actorId, orgId, agentId, input);
  if (choice?.dest.projectId) {
    const projects = await choice.access.provider.projects().catch(() => null);
    if (!projects) throw new ValidationError("The coding app couldn't list its projects");
    if (!projects.some((project) => project.id === choice.dest.projectId))
      throw new ValidationError("Choose an available project");
  }
  await deps.db.transaction(async (tx) => {
    if (choice) {
      // Project discovery can finish after a disconnect. Serialize this save with revocation of the same pairing.
      if (isPairedCodingApp(choice.dest.provider)) {
        const [live] = await tx
          .select({ id: connectorConnections.id })
          .from(connectorConnections)
          .where(and(activeConnection(orgId), eq(connectorConnections.id, choice.dest.targetId)))
          .for("share");
        if (!live) throw new ForbiddenError("Choose a connected computer");
      }
      await tx
        .insert(codingDestinations)
        .values(choice.dest)
        .onConflictDoUpdate({
          target: [codingDestinations.orgId, codingDestinations.agentId],
          set: choice.dest,
        });
    } else await tx.delete(codingDestinations).where(forAgent(orgId, agentId));
    await recordAudit(tx, {
      orgId,
      actor: { type: "person", id: actorId },
      action: "coding.destination_changed",
      target: { type: "agent", id: agentId },
      details: { provider: input.provider, targetId: choice?.dest.targetId ?? null },
    });
  });
  return codingSettings(deps.db, actorId, orgId, agentId);
}
