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
  /** Their own sign-in doesn't reach the page (it isn't theirs to read, or it is gone). */
  | { found: false; reason: "not_readable" };

/**
 * A brain page a run's search returned (`page-refs.ts`), read with the person's own sign-in (ADR 0272): only a
 * personal connection of theirs (ADR 0099 addendum) to the same server the search went to (`serverId`, by
 * `serverKey`) is used, never the agent's nor the team's, so the page shows only if they may read
 * it themselves. One read tool, the brain's `get_page` (`<brain>__get_page`, or behind a gateway's target
 * `<target>___<brain>__get_page`), and only on a working connection that lists it, the newest first.
 */
export async function readOwnPage(
  deps: CustomDeps,
  actorId: string,
  orgId: string,
  input: { serverId: string; brain: string; sourceId: string; slug: string },
): Promise<OwnPage> {
  await requirePermission(deps.db, actorId, orgId, "read");
  if (!BRAIN.test(input.brain)) throw new ValidationError("Not a brain's name", "page.brain");
  if (!deps.connect) throw new Error("no MCP connect configured");
  const tool = `${input.brain}__get_page`;
  const behindGateway = `___${tool}`;
  // The server the search went to: a brain's name is only that server's (another door may have one by that name).
  const [searched] = await deps.db
    .select({ serverUrl: connectorConnections.serverUrl })
    .from(connectorConnections)
    .where(and(eq(connectorConnections.id, input.serverId), eq(connectorConnections.orgId, orgId)));
  if (!searched?.serverUrl) return { found: false, reason: "no_connection" };
  const key = serverKey(searched.serverUrl);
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
  const row = rows.find((r) => r.connection.serverUrl !== null && serverKey(r.connection.serverUrl) === key);
  if (!row) return { found: false, reason: "no_connection" };
  const c: ConnectorConnection = row.connection;
  let sent: Record<string, string> | undefined;
  let answer: { content: string; isError: boolean };
  try {
    sent = await connectionHeaders(deps, c);
    const session = await deps.connect(c, sent);
    try {
      answer = await session.callTool(row.tool, { slug: input.slug, source_id: input.sourceId });
    } finally {
      await session.close().catch(() => {});
    }
  } catch (error) {
    await noteRefusedSignIn(deps, c, error, sent);
    throw error;
  }
  if (answer.isError) return { found: false, reason: "not_readable" };
  const page = parsed(answer.content);
  return {
    found: true,
    title: unquoted(page?.title) || input.slug,
    text: cutText(unquoted(page?.compiled_truth) || answer.content, PAGE_CHARS),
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
