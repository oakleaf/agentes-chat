import { and, desc, eq, isNull, like, or, schema, sql } from "@agenteschat/db";
import { ValidationError } from "../errors";
import { cutText } from "../format";
import { requirePermission } from "../organizations";
import { type ConnectorConnection, connectionHeaders, noteRefusedSignIn } from "./connections";
import { CUSTOM_PREFIX, type CustomDeps } from "./custom";
import { serverKey } from "./oauth-mcp";

const { connectorConnections, customTools } = schema;

/** What a page shows here: its text past this is cut (the brain keeps it all). */
const PAGE_CHARS = 20_000;
const BRAIN = /^[a-z0-9][a-z0-9-]{0,62}$/;

export type OwnPage =
  | { found: true; title: string; text: string; revision: string | null; connection: { id: string; label: string } }
  /** No connection of the person's own lists the brain's `get_page`: they connect the brain as themselves first. */
  | { found: false; reason: "no_connection" }
  /** Their own sign-in doesn't reach the page (it isn't theirs to read, or it is gone), or no brain of theirs by that
   * name holds the passage the search matched. */
  | { found: false; reason: "not_readable" };

/**
 * A brain page a run's search returned (`page-refs.ts`), read with the person's own sign-in (ADR 0272): only a
 * personal connection of theirs (ADR 0099 addendum) is used, never the agent's nor the team's, so the page shows only
 * if they may read it themselves. One read tool, the brain's `get_page` (`<brain>__get_page`, or behind a gateway's
 * target `<target>___<brain>__get_page`), on a working connection that lists it, the newest first.
 *
 * Their own connection to the server the search went to (`serverId`, by `serverKey`) answers for the brain: the
 * passage the search matched (`around_chunk_id`), or the page itself when it changed since and one target is meant.
 * Another server is asked only when this workspace's own connections reach the brain there (`doorsOf`), and its brain
 * of the same name counts only when it answers with that passage (a `window`): a brain without that passage on that
 * page refuses, and one that ignores the argument proves nothing (every person's own brain is called `brain`).
 * Without a passage only the same server is asked. A connection that fails is passed over for the next.
 */
export async function readOwnPage(
  deps: CustomDeps,
  actorId: string,
  orgId: string,
  input: { serverId: string; brain: string; sourceId: string; slug: string; chunkId: number | null },
): Promise<OwnPage> {
  await requirePermission(deps.db, actorId, orgId, "read");
  if (!BRAIN.test(input.brain)) throw new ValidationError("Not a brain's name", "page.brain");
  if (!deps.connect) throw new Error("no MCP connect configured");
  const connect = deps.connect;
  const tool = `${input.brain}__get_page`;
  const behindGateway = `___${tool}`;
  const [searched] = await deps.db
    .select({ serverUrl: connectorConnections.serverUrl })
    .from(connectorConnections)
    .where(and(eq(connectorConnections.id, input.serverId), eq(connectorConnections.orgId, orgId)));
  const key = searched?.serverUrl ? serverKey(searched.serverUrl) : null;
  const rows = await deps.db
    .select({ connection: connectorConnections, tool: customTools.name })
    .from(connectorConnections)
    .innerJoin(customTools, eq(customTools.connectionId, connectorConnections.id))
    .where(
      and(
        eq(connectorConnections.orgId, orgId),
        eq(connectorConnections.ownerUserId, actorId),
        isNull(connectorConnections.agentId),
        isNull(connectorConnections.revokedAt),
        like(connectorConnections.connector, `${CUSTOM_PREFIX}%`),
        eq(connectorConnections.status, "active"),
        or(eq(customTools.name, tool), sql`right(${customTools.name}, ${behindGateway.length}) = ${behindGateway}`),
        isNull(customTools.removedAt),
      ),
    )
    .orderBy(desc(connectorConnections.createdAt));
  const page = { slug: input.slug, source_id: input.sourceId };
  const around = input.chunkId === null ? null : { ...page, around_chunk_id: input.chunkId, context_lines: 20 };
  const call = async (row: (typeof rows)[number], args: Record<string, unknown>) => {
    const c: ConnectorConnection = row.connection;
    let sent: Record<string, string> | undefined;
    try {
      sent = await connectionHeaders(deps, c);
      const session = await connect(c, sent);
      try {
        return await session.callTool(row.tool, args);
      } finally {
        await session.close().catch(() => {});
      }
    } catch (error) {
      await noteRefusedSignIn(deps, c, error, sent);
      throw error;
    }
  };
  /** The passage read around the search's match, or null: refused, failed, or a whole page (no proof it holds it). */
  const passage = async (row: (typeof rows)[number]) => {
    if (!around) return null;
    const answer = await call(row, around).catch(() => null);
    return answer && !answer.isError && hasWindow(answer.content) ? answer : null;
  };
  const same = rows.filter((r) => key !== null && serverKey(r.connection.serverUrl) === key);
  if (same.length > 0) {
    for (const row of same) {
      const answer = await passage(row);
      if (answer) return shown(answer.content, input.slug, row.connection);
    }
    // A page edited since the search no longer has the passage: the page itself, where only one target can be meant.
    const [only] = same;
    if (same.length > 1 || !only) return { found: false, reason: "not_readable" };
    const answer = await call(only, page);
    return answer.isError
      ? { found: false, reason: "not_readable" }
      : shown(answer.content, input.slug, only.connection);
  }
  // Another server only when this workspace itself reaches the brain there (its door), never any server of the
  // person's: the page's name goes only where the brain may be.
  const doors = await doorsOf(deps, orgId, input.brain);
  for (const row of rows.filter((r) => doors.has(serverKey(r.connection.serverUrl)))) {
    const answer = await passage(row);
    if (answer) return shown(answer.content, input.slug, row.connection);
  }
  return { found: false, reason: "no_connection" };
}

/** The servers this workspace's own connections (a team's or an agent's, not a person's) reach the brain on. */
async function doorsOf(deps: CustomDeps, orgId: string, brain: string): Promise<Set<string>> {
  const names = [`${brain}__get_page`, `${brain}__search`];
  const rows = await deps.db
    .select({ serverUrl: connectorConnections.serverUrl })
    .from(connectorConnections)
    .innerJoin(customTools, eq(customTools.connectionId, connectorConnections.id))
    .where(
      and(
        eq(connectorConnections.orgId, orgId),
        isNull(connectorConnections.ownerUserId),
        isNull(connectorConnections.revokedAt),
        like(connectorConnections.connector, `${CUSTOM_PREFIX}%`),
        isNull(customTools.removedAt),
        or(
          ...names.flatMap((name) => [
            eq(customTools.name, name),
            sql`right(${customTools.name}, ${name.length + 3}) = ${`___${name}`}`,
          ]),
        ),
      ),
    );
  return new Set(rows.map((r) => serverKey(r.serverUrl)));
}

/** A read around a passage that the brain found on the page: a whole page carries no `window`. */
function hasWindow(content: string): boolean {
  const window = parsed(content)?.window as { text?: unknown } | undefined;
  return typeof window?.text === "string";
}

/** What a read answered, as the page shows it: the passage read around, or else the page's whole text. */
function shown(content: string, slug: string, c: ConnectorConnection): OwnPage {
  const page = parsed(content);
  const window = page?.window as { text?: unknown } | undefined;
  return {
    found: true,
    title: unquoted(page?.title) || slug,
    text: cutText(unquoted(window?.text) || unquoted(page?.compiled_truth) || content, PAGE_CHARS),
    revision: typeof page?.revision === "string" ? page.revision : null,
    connection: { id: c.id, label: c.label },
  };
}

function parsed(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A brain hands an agent's reads back fenced as quoted source material: the page's own words are inside the fence. */
function unquoted(value: unknown): string {
  if (typeof value !== "string") return "";
  return /^\[quoted [^\]\n]*\]\n```text\n([\s\S]*)\n```$/.exec(value)?.[1] ?? value;
}
