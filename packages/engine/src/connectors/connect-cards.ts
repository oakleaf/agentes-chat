import type { PubSub } from "@agenteschat/adapters";
import { and, type Database, type Executor, eq, gte, inArray, isNull, type SQL, schema, sql } from "@agenteschat/db";
import { adminAskKey } from "../admin-asks";
import { publishDelivery } from "../delivery";
import { publishMessageCreated } from "../events";
import { messageView } from "../messages";
import type { Notice } from "../notices";
import { CARD_WAITS_MS, cardAskGroup } from "../notification-producers";
import { resolveNotifications } from "../notifications";
import { deliverNoticeToRun } from "../run-resume";
import type { ConnectAppCard } from "../setup-tools";
import { ALL_TOOLS } from "../tools/scopes";
import { serverKey } from "./oauth-mcp";
import { isOwnGitAccount } from "./own-github";
import { presetOf } from "./presets";

const { agentRuns, agents, agentScopes, channels, connectorConnections, customTools, messages, users } = schema;

/**
 * A connection's tools are usable now, however it was made (the card's own dialog, Settings, after an admin was asked):
 * every Connect card (`offer_connect_app`) still open for it turns connected, and the agent that posted each hears it
 * as a notice in that conversation, which wakes it to go on with what the person asked. A server's tools come in
 * working (ADR 0016 addendum of 2026-12-09); one with a tool stored with no level, from before that, settles nothing
 * until its next listing or save gives it one. A personal connection settles only its person's cards: other people's
 * agents don't get it; an agent's own connection (ADR 0270) settles only that agent's. A person's own git account has
 * no tools and settles none. An agent the connection isn't on yet hears nothing until a person gives it
 * (`wakeConnectCards`), as connecting's last step does; one that can't get it (a personal connection of someone it
 * doesn't belong to) hears that. Never throws: connecting already succeeded.
 */
export async function settleConnectCards(
  deps: { db: Database; pubsub?: PubSub },
  connection: {
    id: string;
    orgId: string;
    connector: string;
    serverUrl: string;
    label: string;
    ownerUserId: string | null;
    createdByUserId: string | null;
    agentId: string | null;
  },
): Promise<number> {
  try {
    if (isOwnGitAccount(connection)) return 0;
    const custom = connection.connector.startsWith("custom:");
    if (custom) {
      const [pending] = await deps.db
        .select({ id: customTools.id })
        .from(customTools)
        .where(
          and(eq(customTools.connectionId, connection.id), isNull(customTools.access), isNull(customTools.removedAt)),
        )
        .limit(1);
      if (pending) return 0;
    }
    const key = serverKey(connection.serverUrl);
    // A one-click server's card names its preset, not its address.
    const ids = custom ? [presetOf(connection)?.id].filter((x): x is string => !!x) : [connection.connector];
    const card = sql`${messages.meta}->'actionCard'`;
    const matches = sql`(${card}->'params'->>'connector' in (${sql.join(
      (ids.length ? ids : [""]).map((id) => sql`${id}`),
      sql`, `,
    )})${custom ? sql` or rtrim(lower(${card}->'params'->>'url'), '/') = ${key}` : sql``})`;
    const mayGet = connection.ownerUserId
      ? sql`exists (select 1 from ${agents} a where a.id = ${messages.authorAgentId}
          and a.owner_user_id = ${connection.ownerUserId})`
      : sql`true`;
    const settled = await deps.db
      .update(messages)
      .set({
        meta: sql`jsonb_set(${messages.meta}, '{actionCard}', ${card} || ${JSON.stringify({
          connectedAt: new Date().toISOString(),
          connectionId: connection.id,
        })}::jsonb || jsonb_build_object('waitsAccess', not ${holds(
          connection.orgId,
          sql`${connection.id}::uuid`,
        )} and ${mayGet}))`,
      })
      .where(
        and(
          ...recentCards(deps.db, connection.orgId),
          sql`not (${card} ? 'connectedAt')`,
          matches,
          connection.ownerUserId ? sql`${card}->>'forUserId' = ${connection.ownerUserId}` : sql`true`,
          connection.agentId ? eq(messages.authorAgentId, connection.agentId) : undefined,
        ),
      )
      .returning();
    if (settled.length === 0) return 0;
    for (const message of settled) {
      if (deps.pubsub) await publishMessageCreated(deps.pubsub, messageView(message)).catch(() => {});
      // Whoever was asked to connect it from this card is answered.
      await resolveNotifications(deps, connection.orgId, {
        groupKey: adminAskKey(connection.orgId, { what: "connector", messageId: message.id }, ""),
        kind: "admin_ask",
      }).catch(() => 0);
      await resolveNotifications(deps, connection.orgId, { groupKey: cardAskGroup(message.id) }).catch(() => 0);
      if (!(message.meta.actionCard as ConnectAppCard).waitsAccess) await tellAsker(deps, message, connection);
    }
    return settled.length;
  } catch {
    return 0;
  }
}

/**
 * A person changed what an agent may use: its Connect cards that were connected while it wasn't on the connection
 * (`waitsAccess`) are heard now that it is, and it goes on with what the person asked. `atWorkIn`: the conversation it
 * got it in while at work, where it knows. Never throws: the access is saved.
 */
export async function wakeConnectCards(
  deps: { db: Database; pubsub?: PubSub },
  orgId: string,
  agentId: string,
  options: { atWorkIn?: string } = {},
): Promise<void> {
  try {
    const card = sql`${messages.meta}->'actionCard'`;
    const woken = await deps.db
      .update(messages)
      .set({ meta: sql`${messages.meta} #- '{actionCard,waitsAccess}'` })
      .where(
        and(
          ...recentCards(deps.db, orgId),
          eq(messages.authorAgentId, agentId),
          sql`(${card}->>'waitsAccess')::boolean`,
          holds(orgId, sql`(${card}->>'connectionId')::uuid`),
        ),
      )
      .returning();
    for (const message of woken) {
      if (message.channelId === options.atWorkIn) continue;
      const id = (message.meta.actionCard as ConnectAppCard).connectionId ?? "";
      const [connection] = await deps.db
        .select()
        .from(connectorConnections)
        .where(and(eq(connectorConnections.orgId, orgId), eq(connectorConnections.id, id)));
      if (connection) await tellAsker(deps, message, connection);
    }
  } catch {}
}

/** A connector signed in again is a new connection: the cards that wait for the old one wait for it. */
export async function carryConnectCards(tx: Executor, orgId: string, from: string, to: string): Promise<void> {
  await tx
    .update(messages)
    .set({ meta: sql`jsonb_set(${messages.meta}, '{actionCard,connectionId}', to_jsonb(${to}::text))` })
    .where(
      and(
        ...recentCards(tx, orgId),
        sql`(${messages.meta}->'actionCard'->>'waitsAccess')::boolean`,
        sql`${messages.meta}->'actionCard'->>'connectionId' = ${from}`,
      ),
    );
}

/** Whether a card's agent is on the connection: a grant on it, or every tool (`*`) for one of the team's. */
const holds = (orgId: string, connectionId: SQL): SQL => sql`exists (
  select 1 from ${agentScopes} g join ${connectorConnections} held on held.id = ${connectionId}
  where g.org_id = ${orgId}::uuid and g.agent_id = ${messages.authorAgentId}
    and ((g.connection_id = held.id and g.scope not like 'deny:%')
      or (g.connection_id is null and g.scope = ${ALL_TOOLS} and held.owner_user_id is null and held.agent_id is null)))`;

/** An organization's recent Connect cards (`offer_connect_app`), to read or settle. */
const recentCards = (db: Executor, orgId: string): SQL[] => [
  eq(messages.orgId, orgId),
  // By (channel_id, created_at): no index of messages starts with the workspace, so without its conversations
  // this read every workspace's week.
  inArray(messages.channelId, db.select({ id: channels.id }).from(channels).where(eq(channels.orgId, orgId))),
  // The messages' partitions: only the recent ones are read.
  gte(messages.createdAt, new Date(Date.now() - CARD_WAITS_MS)),
  eq(messages.authorType, "agent"),
  sql`${messages.meta}->'actionCard'->>'kind' = 'connect_app'`,
];

/** The agent that posted a card hears in that conversation that it is connected, and whether it may use it. */
async function tellAsker(
  deps: { db: Database; pubsub?: PubSub },
  message: typeof messages.$inferSelect,
  connection: { id: string; orgId: string; label: string; ownerUserId: string | null; createdByUserId: string | null },
) {
  if (!message.agentRunId) return;
  const [run] = await deps.db
    .select()
    .from(agentRuns)
    .where(and(eq(agentRuns.orgId, connection.orgId), eq(agentRuns.id, message.agentRunId)));
  if (!run) return;
  const [person] = connection.createdByUserId
    ? await deps.db.select({ name: users.name }).from(users).where(eq(users.id, connection.createdByUserId))
    : [];
  const [granted] = await deps.db
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.id, message.id), holds(connection.orgId, sql`${connection.id}::uuid`)));
  const who = `${person?.name ?? "A person"} connected it${connection.ownerUserId ? " as their own" : " for the team"}.`;
  const notice: Notice = {
    kind: "proposal_result",
    from: `Your card to connect ${connection.label}`,
    text: granted
      ? `${who} Its tools are yours now, at the levels people chose. Go on with what the person asked, using them.`
      : `${who} It isn't on you, so you can't use its tools yet: whoever manages you gives it to you on your page (Connectors). Tell the person this in one short line.`,
    refs: { messageId: message.id, runId: run.id, connectionId: connection.id },
  };
  const delivered = await deps.db.transaction((tx) => deliverNoticeToRun(tx, run, notice));
  await publishDelivery(deps.pubsub, delivered).catch(() => {});
}
