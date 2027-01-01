import { afterEach, describe, expect, test } from "bun:test";
import type { PubSub } from "@agenteschat/adapters";
import { type Database, eq, schema } from "@agenteschat/db";
import type { ModelRequest } from "@agenteschat/providers";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  acceptCustomSuggestion,
  allowWidgetTools,
  type CustomDeps,
  connectCustomServer,
  createConnectorToolSource,
  createDashboard,
  createDashboardToolSource,
  type DashboardAudience,
  type DashboardDeps,
  drainOutbox,
  getWidget,
  insertWidget,
  type McpConnect,
  mcpSessionOver,
  refreshWidgetNow,
  setAgentAccess,
  updateAgent,
} from "../src";
import { addMember, type Fixture, setup } from "./fixtures";

/** "Permitir" on a widget its update couldn't redo for want of people's word (ADR 0135, addendum of 2026-12-23). */

let f: Fixture;
afterEach(async () => {
  await f?.close();
  f = undefined as unknown as Fixture;
});

/** A database's server: a report no hint marks as a read, SQL on Postgres, and a tool sensitive by its name. */
function dbServer() {
  const calls: { tool: string; args: Record<string, unknown> }[] = [];
  const connect: McpConnect = async () => {
    const server = new McpServer({ name: "db", version: "1" });
    const tool = (name: string, description: string, inputSchema: Record<string, z.ZodString>) =>
      server.registerTool(name, { description, inputSchema }, async (args: Record<string, unknown>) => {
        calls.push({ tool: name, args });
        return { content: [{ type: "text" as const, text: "[42]" }] };
      });
    tool("run_report", "Runs a saved report", { report: z.string() });
    tool("execute_sql", "Runs SQL on a Postgres project", { project_id: z.string(), query: z.string() });
    tool("delete_row", "Deletes a row", { id: z.string() });
    const [client, transport] = InMemoryTransport.createLinkedPair();
    await server.connect(transport);
    return mcpSessionOver(client);
  };
  return { connect, calls };
}

type Call = { name: string; input: Record<string, unknown> };
const REPORT: Call = { name: "banco_run_report", input: { report: "orders" } };
const sqlCall = (query: string, project_id = "proj-a"): Call => ({
  name: "banco_execute_sql",
  input: { project_id, query },
});
const FAILED = "Não consegui ler o relatório.";

/** A workspace whose agent redoes widgets with `calls()`, then says what came of it through `update_widget`. */
async function world(calls: () => Call[], audience: DashboardAudience = "workspace") {
  const mcp = dbServer();
  const requests: ModelRequest[] = [];
  const dash = { db: undefined as unknown as Database, pubsub: undefined as unknown as PubSub } as DashboardDeps;
  const custom: CustomDeps = {
    db: undefined as unknown as Database,
    keyWrappers: [] as CustomDeps["keyWrappers"],
    publicUrl: "https://chat.example.com",
    resolveHost: async () => ["93.184.216.34"],
    connect: mcp.connect,
  };
  f = await setup({
    toolSources: [createDashboardToolSource(dash), createConnectorToolSource(custom)],
    reply: (req) => {
      if (!(req.tools ?? []).some((t) => t.name === "update_widget")) return { chunks: ["Ok."] };
      requests.push(req);
      const last = JSON.stringify(req.messages.at(-1)?.content);
      if (last.includes("tool_result") || last.includes("toolUseId")) {
        if (last.includes("Updated:") || last.includes("couldn't update")) return { chunks: ["Feito."] };
        if (last.includes("[42]"))
          return {
            chunks: [],
            toolUses: [{ name: "update_widget", input: { data: { kind: "kpi", value: 42 }, summary: "42" } }],
          };
        return { chunks: [], toolUses: [{ name: "update_widget", input: { failed: FAILED } }] };
      }
      return { chunks: [], toolUses: calls() };
    },
  });
  dash.db = f.db;
  dash.pubsub = f.pubsub;
  custom.db = f.db;
  custom.keyWrappers = [f.keyWrapper];
  const started = await connectCustomServer(custom, f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    serverUrl: "https://db.example.com/mcp",
    apiKey: "example-value",
    label: "Banco",
  });
  if (started.status !== "connected") throw new Error(`expected connected, got ${started.status}`);
  await acceptCustomSuggestion(custom, f.owner.id, f.org.id, started.server.id);
  const board = await createDashboard(dash, f.owner.id, f.org.id, {
    title: "Vendas",
    audience,
    editPolicy: "viewers",
  });
  const widget = await insertWidget(dash, {
    orgId: f.org.id,
    dashboardId: board.id,
    agentId: f.agent.id,
    title: "Pedidos",
    prompt: "Pedidos de hoje.",
    format: "kpi",
    schedule: "manual",
    spec: { kind: "kpi", value: 100 },
    createdByUserId: f.owner.id,
  });
  const refresh = async () => {
    await refreshWidgetNow(dash, f.owner.id, f.org.id, widget.id);
    await drainOutbox(f.db, f.handlers);
  };
  const failureFor = async (userId: string) => (await getWidget(dash, userId, f.org.id, widget.id)).failure;
  const allow = (userId: string, keys: string[]) => allowWidgetTools(dash, userId, f.org.id, widget.id, keys);
  return { mcp, requests, serverId: started.server.id, refresh, failureFor, allow, widget };
}

const rules = () => f.db.select().from(schema.approvalRules);

describe("Permitir on a widget", () => {
  test("a tool refused only for want of people's word is offered to who decides, and runs once allowed", async () => {
    const w = await world(() => [REPORT]);
    const bia = await addMember(f.db, f.org.id, "member", "bia");
    await w.refresh();
    expect(w.mcp.calls).toEqual([]);
    // The run knew the tool, and that people must allow it.
    const listed = w.requests[0]?.tools?.find((t) => t.name === REPORT.name);
    expect(listed?.description).toContain("only once people allow it");
    expect(w.requests[0]?.tools?.some((t) => t.name === "banco_delete_row")).toBe(false);

    const failure = await w.failureFor(f.owner.id);
    const key = `${w.serverId}|run_report`;
    expect(failure).toEqual({
      code: "agent_reported",
      detail: FAILED,
      allow: [{ key, app: "Banco", tool: "Run report", reads: false, target: null }],
    });
    // Bia may edit the board, not decide what the agent does without asking: no button, and no way around it.
    expect(await w.failureFor(bia.id)).toEqual({ code: "agent_reported", detail: FAILED });
    await expect(w.allow(bia.id, [key])).rejects.toMatchObject({ code: "widget.allow_changed" });
    // Something the person wasn't shown refuses the whole press.
    await expect(w.allow(f.owner.id, [key, `${w.serverId}|delete_row`])).rejects.toMatchObject({
      code: "widget.allow_changed",
    });
    await expect(w.allow(f.owner.id, [])).rejects.toMatchObject({ code: "widget.allow_changed" });
    expect(await rules()).toEqual([]);

    const allowed = await w.allow(f.owner.id, [key]);
    expect(allowed.status).toBe("updating");
    expect((await rules()).map((r) => [r.agentId, r.connectionId, r.tool, r.action, r.createdByUserId])).toEqual([
      [f.agent.id, w.serverId, "run_report", "", f.owner.id],
    ]);
    const audited = await f.db
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.action, "agent.approval_rule_added"));
    expect(audited.map((a) => [a.targetId, a.details.tool, a.details.widgetId])).toEqual([
      [f.agent.id, "run_report", w.widget.id],
    ]);
    await drainOutbox(f.db, f.handlers);
    expect(w.mcp.calls).toEqual([{ tool: "run_report", args: { report: "orders" } }]);
    expect(await w.failureFor(f.owner.id)).toBeNull();
  });

  test("SQL proven read-only offers that project's reads alone; anything else in SQL offers nothing", async () => {
    let query = "select count(*) from orders";
    let project = "proj-a";
    const w = await world(() => [sqlCall(query, project)]);
    await w.refresh();
    const offers = (await w.failureFor(f.owner.id))?.allow;
    expect(offers).toEqual([
      {
        key: `${w.serverId}|execute_sql|sql-read:project_id=proj-a`,
        app: "Banco",
        tool: "Execute sql",
        reads: true,
        target: "project_id=proj-a",
      },
    ]);
    await w.allow(f.owner.id, [offers?.[0]?.key ?? ""]);
    await drainOutbox(f.db, f.handlers);
    expect(await w.failureFor(f.owner.id)).toBeNull();
    // Another read of that project runs too.
    query = "select max(total) from orders";
    await w.refresh();
    expect(w.mcp.calls.map((c) => c.args)).toEqual([
      { project_id: "proj-a", query: "select count(*) from orders" },
      { project_id: "proj-a", query: "select max(total) from orders" },
    ]);
    // A write never does, whatever was allowed, and the widget offers no way to it.
    query = "with d as (delete from orders returning id) select count(*) from d";
    await w.refresh();
    expect(await w.failureFor(f.owner.id)).toEqual({ code: "agent_reported", detail: FAILED });
    // Another project's reads are another question.
    query = "select 1";
    project = "proj-b";
    await w.refresh();
    expect((await w.failureFor(f.owner.id))?.allow?.map((a) => a.target)).toEqual(["project_id=proj-b"]);
    expect(w.mcp.calls).toHaveLength(2);
  });

  test("nothing is offered where a rule isn't kept: a sensitive tool, an agent that always asks, no access", async () => {
    let call: Call = { name: "banco_delete_row", input: { id: "1" } };
    const w = await world(() => [call]);
    await w.refresh();
    expect(await w.failureFor(f.owner.id)).toEqual({ code: "agent_reported", detail: FAILED });

    call = REPORT;
    await w.refresh();
    expect((await w.failureFor(f.owner.id))?.allow).toHaveLength(1);
    // Moved to "Sempre perguntar" since: the offer goes with it, and the next refresh leaves none.
    await updateAgent(f.db, f.owner.id, f.org.id, f.agent.id, { approvalsLevel: "always" });
    expect((await w.failureFor(f.owner.id))?.allow).toBeUndefined();
    await w.refresh();
    await updateAgent(f.db, f.owner.id, f.org.id, f.agent.id, { approvalsLevel: "risky" });
    expect((await w.failureFor(f.owner.id))?.allow).toBeUndefined();

    // Without the connection, allowing the tool would change nothing: its access comes first.
    const none = { all: false, connectors: {}, scopes: [], tools: { allow: [], deny: [] } };
    await setAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id, none);
    await w.refresh();
    expect((await w.failureFor(f.owner.id))?.allow).toBeUndefined();
    expect(w.mcp.calls).toEqual([]);
  });

  test("a person's own connection is offered to them alone", async () => {
    const w = await world(() => [REPORT]);
    await w.refresh();
    expect((await w.failureFor(f.owner.id))?.allow).toHaveLength(1);
    const bia = await addMember(f.db, f.org.id, "member", "bia");
    await f.db
      .update(schema.connectorConnections)
      .set({ ownerUserId: bia.id })
      .where(eq(schema.connectorConnections.id, w.serverId));
    expect((await w.failureFor(f.owner.id))?.allow).toBeUndefined();
  });
});
