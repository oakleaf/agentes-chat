import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  AwsRoleRefused,
  type AwsRoleTokenRequest,
  type AwsRoleTokens,
  AwsRoleUnavailable,
} from "@agenteschat/adapters/aws-role";
import { eq, schema } from "@agenteschat/db";
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  acceptCustomSuggestion,
  accessMatrix,
  type ConnectorConnection,
  type ConnectorDeps,
  type CustomDeps,
  clientRefused,
  completeOAuth,
  connectCustomServer,
  connectionHeaders,
  connectionView,
  connectorGrantValidator,
  createAgent,
  createApiKeyConnection,
  createConnectorToolSource,
  createOrganization,
  createRole,
  createToolGateway,
  decideApproval,
  deleteAgent,
  drainOutbox,
  dropRefusedToken,
  ForbiddenError,
  fillTitle,
  getAgentAccess,
  isAllowed,
  keepInstructions,
  listApprovals,
  listConnections,
  listCustomServers,
  listMessages,
  type McpConnect,
  MisconfiguredError,
  mcpSessionOver,
  missingPermissions,
  moveConnectionToTeam,
  openConnectionSecret,
  pendingConnectors,
  postPersonMessage,
  resolveApps,
  revokeConnection,
  saveCustomTools,
  setAgentAccess,
  setAgentScopes,
  setMemberRoles,
  startOAuth,
  syncCustomTools,
  TokenRefused,
  type ToolDefinition,
  ValidationError,
  wrapExternal,
} from "../src";
import { fakeGithubMcp } from "./fake-mcp";
import { addMember, type Fixture, setup } from "./fixtures";

const DOOR_META = { "chat.agentes/door": { door: "https://people.example.com/mcp", agent: "role/cfo" } };
let f: Fixture;
afterEach(() => f?.close());

const depsOf = (fx: Fixture, extra: Partial<ConnectorDeps> = {}): ConnectorDeps => ({
  db: fx.db,
  keyWrappers: [fx.keyWrapper],
  publicUrl: "https://chat.example.com",
  oauthApps: { github: { clientId: "gh-client", clientSecret: "gh-secret" } },
  ...extra,
});

test("fillTitle fills approval templates", () => {
  expect(fillTitle("Merge PR #{pullNumber} in {owner}/{repo}", { pullNumber: 42, owner: "acme", repo: "app" })).toBe(
    "Merge PR #42 in acme/app",
  );
  expect(fillTitle("{missing}", {})).toBe("?");
});

describe("connections", () => {
  test("API-key connection: sealed at rest, admins only, one active per connector", async () => {
    f = await setup();
    const member = await addMember(f.db, f.org.id, "member");
    await expect(
      createApiKeyConnection(depsOf(f), member.id, f.org.id, { connector: "github", apiKey: "ghp_secret_123456" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, { connector: "jira", apiKey: "x".repeat(10) }),
    ).rejects.toBeInstanceOf(ValidationError);
    const first = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_secret_123456",
    });
    const raw = JSON.stringify(await f.db.select().from(schema.connectorConnections));
    expect(raw).not.toContain("ghp_secret_123456");
    expect(await connectionHeaders(depsOf(f), first)).toEqual({ authorization: "Bearer ghp_secret_123456" });

    // Grants survive reconnecting.
    await setAgentScopes(
      f.db,
      f.owner.id,
      f.org.id,
      f.agent.id,
      [{ connectionId: first.id, scope: "github:pr.read" }],
      connectorGrantValidator,
    );
    const second = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_rotated_654321",
    });
    const scopes = await f.db.select().from(schema.agentScopes).where(eq(schema.agentScopes.agentId, f.agent.id));
    expect(scopes.find((s) => s.scope === "github:pr.read")?.connectionId).toBe(second.id);
    const active = (await f.db.select().from(schema.connectorConnections)).filter((c) => !c.revokedAt);
    expect(active.map((c) => c.id)).toEqual([second.id]);
  });

  test("a new connection is no agent's but the ones picked, each in the audit log; reconnecting keeps what people chose", async () => {
    f = await setup();
    const [ops, gone] = await f.db
      .insert(schema.agents)
      .values([
        { orgId: f.org.id, name: "Ops", handle: "ops", model: "claude-sonnet-5-5" },
        { orgId: f.org.id, name: "Old", handle: "old", model: "claude-sonnet-5-5", archivedAt: new Date() },
      ])
      .returning();
    const who = (agentId: string | null) => (agentId === f.agent.id ? "dev" : agentId === ops?.id ? "ops" : "old");
    const grantsOn = async (connectionId: string) =>
      (await f.db.select().from(schema.agentScopes).where(eq(schema.agentScopes.connectionId, connectionId)))
        .map((g) => [who(g.agentId), g.scope, g.grantedByUserId])
        .sort();
    const audited = async () =>
      (await f.db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "agent.access_changed")))
        .map((a) => [who(a.targetId), a.actorId, a.details])
        .sort();

    const nobodys = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "linear",
      apiKey: "lin_secret_123456",
    });
    expect(await grantsOn(nobodys.id)).toEqual([]);
    expect(await audited()).toEqual([]);

    const first = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_secret_123456",
      initialAgentIds: [f.agent.id, ops?.id ?? "", gone?.id ?? ""],
    });
    // The whole connection (`connector:*`), sensitive tools included: they still ask a person on every call.
    expect(await grantsOn(first.id)).toEqual([
      ["dev", "connector:*", f.owner.id],
      ["ops", "connector:*", f.owner.id],
    ]);
    expect(gone?.archivedAt).not.toBeNull();
    const details = { connectionId: first.id, label: "GitHub", level: "write" };
    expect(await audited()).toEqual([
      ["dev", f.owner.id, details],
      ["ops", f.owner.id, details],
    ]);

    // Someone narrows Dev to reading pull requests; a new key for the same connector keeps that and grants nothing.
    await setAgentScopes(
      f.db,
      f.owner.id,
      f.org.id,
      f.agent.id,
      [{ connectionId: first.id, scope: "github:pr.read" }],
      connectorGrantValidator,
    );
    await f.db
      .insert(schema.approvalRules)
      .values({ orgId: f.org.id, agentId: f.agent.id, connectionId: first.id, tool: "issue_write" });
    const second = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_rotated_654321",
    });
    expect((await f.db.select().from(schema.approvalRules)).map((r) => r.connectionId)).toEqual([second.id]);
    expect(await grantsOn(second.id)).toEqual([
      ["dev", "github:pr.read", f.owner.id],
      ["ops", "connector:*", f.owner.id],
    ]);
    expect(await audited()).toHaveLength(2);
  });

  test("an agent nobody picked can't use a connection: with every tool, made later, connected again or moved to the team", async () => {
    f = await setup();
    const mcp = fakeGithubMcp();
    const source = createConnectorToolSource({ ...depsOf(f), connect: mcp.connect });
    const gateway = createToolGateway({ sources: [source] });
    const reaches = async (agentId: string) => {
      const msg = await postPersonMessage({ db: f.db, pubsub: f.pubsub }, f.owner.id, f.org.id, f.general.id, {
        body: "x",
      });
      const at = { orgId: f.org.id, agentId, channelId: f.general.id, threadRootId: msg.id, triggerMessageId: msg.id };
      const [run] = await f.db
        .insert(schema.agentRuns)
        .values({ ...at, trigger: "mention", hop: 1 })
        .returning();
      const ctx = { ...at, db: f.db, runId: run?.id ?? "" };
      if ((await gateway.list(ctx)).some((t) => t.name.startsWith("github_"))) return true;
      const called = await gateway.invoke(ctx, {
        toolUseId: crypto.randomUUID(),
        name: "github_pull_request_read",
        input: { owner: "acme", repo: "app", pullNumber: 42 },
      });
      return !(called.type === "result" && called.output.isError);
    };
    const everyTool = (agentId = f.agent.id, scopes: { connectionId: string; scope: string }[] = []) =>
      setAgentAccess(f.db, f.owner.id, f.org.id, agentId, {
        all: true,
        connectors: {},
        scopes,
        tools: { allow: [], deny: [] },
      });
    const connect = (initialAgentIds?: string[]) =>
      createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
        connector: "github",
        apiKey: "ghp_secret_123456",
        initialAgentIds,
      });

    // Someone who connects for the team but manages no agent picks one in vain, as giving it afterwards is refused.
    const role = await createRole(f.db, f.owner.id, f.org.id, { name: "Wiring", permissions: ["manage_connectors"] });
    const wiring = await addMember(f.db, f.org.id, "member", "wiring");
    await setMemberRoles(f.db, f.owner.id, f.org.id, wiring.id, [role.id]);
    await everyTool();
    const wired = await createApiKeyConnection(depsOf(f), wiring.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_secret_123456",
      initialAgentIds: [f.agent.id],
    });
    expect(await reaches(f.agent.id)).toBe(false);
    await revokeConnection(f.db, f.owner.id, f.org.id, wired.id);

    const model = { model: "claude-sonnet-5-5" };
    // Another agent's own connection (ADR 0270) is never what "every tool" spelled out.
    const legal = await createAgent(f.db, f.owner.id, f.org.id, { name: "Legal", handle: "legal" }, model);
    const [legals] = await f.db
      .insert(schema.connectorConnections)
      .values({
        orgId: f.org.id,
        connector: `custom:${crypto.randomUUID()}`,
        label: "Gateway",
        toolPrefix: "gateway",
        serverUrl: "https://gateway.example.com/mcp",
        authType: "client_credentials",
        createdByUserId: f.owner.id,
        agentId: legal.id,
      })
      .returning();
    await everyTool();
    await everyTool(legal.id);
    const first = await connect();
    expect(await reaches(f.agent.id)).toBe(false);
    // Legal had its own through every tool, and keeps it.
    const atLegal = await getAgentAccess(f.db, f.owner.id, f.org.id, legal.id);
    expect(atLegal.connectors.find((c) => c.connectionId === legals?.id)?.state).toBe("granted");
    const later = await createAgent(f.db, f.owner.id, f.org.id, { name: "Later", handle: "later" }, model);
    expect(await reaches(later.id)).toBe(false);
    // Replaced by a new sign-in, and connected again after it was removed.
    await connect();
    expect([await reaches(f.agent.id), await reaches(later.id)]).toEqual([false, false]);
    const [current] = (await f.db.select().from(schema.connectorConnections)).filter(
      (c) => c.connector === "github" && !c.revokedAt,
    );
    expect(current?.id).not.toBe(first.id);
    await revokeConnection(f.db, f.owner.id, f.org.id, current?.id ?? "");
    await everyTool();
    const again = await connect([later.id]);
    expect([await reaches(f.agent.id), await reaches(later.id)]).toEqual([false, true]);
    await revokeConnection(f.db, f.owner.id, f.org.id, again.id);

    await everyTool();
    const own = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "linear",
      apiKey: "lin_secret_123456",
      personal: true,
    });
    // An agent with a part of it keeps that part, whatever "every tool" says.
    const part = { connectionId: own.id, scope: "linear:issues.read" };
    await everyTool(legal.id, [part]);
    await moveConnectionToTeam(f.db, f.owner.id, f.org.id, own.id);
    const access = await getAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id);
    expect(access.connectors.find((c) => c.connectionId === own.id)?.state).toBe("off");
    const held = (await f.db.select().from(schema.agentScopes)).filter((s) => s.agentId === legal.id);
    expect(held.filter((s) => s.connectionId === own.id).map((s) => s.scope)).toEqual([part.scope]);
    expect(held.some((s) => s.scope === "*")).toBe(false);
  });

  test("grants must name a scope of the connection's catalog, in this org", async () => {
    f = await setup();
    const c = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_secret_123456",
    });
    const set = (grants: { connectionId: string | null; scope: string }[]) =>
      setAgentScopes(f.db, f.owner.id, f.org.id, f.agent.id, grants, connectorGrantValidator);
    await expect(set([{ connectionId: c.id, scope: "github:admin" }])).rejects.toThrow("Unknown scope");
    await expect(set([{ connectionId: c.id, scope: "sentry:issues.read" }])).rejects.toThrow("Unknown scope");
    await expect(set([{ connectionId: null, scope: "root" }])).rejects.toThrow("Unknown scope");
    await expect(set([{ connectionId: crypto.randomUUID(), scope: "github:pr.read" }])).rejects.toThrow(
      "not an active",
    );
    await set([
      { connectionId: c.id, scope: "github:pr.read" },
      { connectionId: null, scope: "context:read" },
    ]);
  });
});

describe("GitHub and the GitHub App's installations (ADR 0156)", () => {
  test("disconnecting an account while installations remain keeps GitHub through the app; disconnecting that ends both", async () => {
    f = await setup();
    const c = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_secret_123456",
    });
    await setAgentScopes(
      f.db,
      f.owner.id,
      f.org.id,
      f.agent.id,
      [{ connectionId: c.id, scope: "github:pr.read" }],
      connectorGrantValidator,
    );
    await f.db
      .insert(schema.githubAppInstallations)
      .values({ orgId: f.org.id, installationId: 1, accountLogin: "acme", accountType: "Organization" });
    const row = async () =>
      (await f.db.select().from(schema.connectorConnections).where(eq(schema.connectorConnections.id, c.id)))[0];
    const scopes = () => f.db.select().from(schema.agentScopes).where(eq(schema.agentScopes.connectionId, c.id));

    await revokeConnection(f.db, f.owner.id, f.org.id, c.id);
    expect(await row()).toMatchObject({
      revokedAt: null,
      authType: "github_app",
      accountLabel: "acme",
      secretCiphertext: null,
      wrappedDataKey: null,
    });
    expect((await scopes()).map((s) => s.scope)).toEqual(["github:pr.read"]);
    expect(await connectionHeaders(depsOf(f), (await row()) as NonNullable<Awaited<ReturnType<typeof row>>>)).toEqual(
      {},
    );

    await revokeConnection(f.db, f.owner.id, f.org.id, c.id);
    expect((await row())?.revokedAt).not.toBeNull();
    expect(await scopes()).toEqual([]);
    expect(await f.db.select().from(schema.githubAppInstallations)).toEqual([]);
  });

  test("without installations, disconnecting GitHub revokes it as before", async () => {
    f = await setup();
    const c = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_secret_123456",
    });
    await revokeConnection(f.db, f.owner.id, f.org.id, c.id);
    const [row] = await f.db.select().from(schema.connectorConnections).where(eq(schema.connectorConnections.id, c.id));
    expect(row).toMatchObject({ authType: "api_key" });
    expect(row?.revokedAt).not.toBeNull();
  });
});

describe("MCP tools through the Tool Gateway", () => {
  test("only catalog tools the agent was granted are exposed; calls go over MCP with the org's key", async () => {
    f = await setup();
    const mcp = fakeGithubMcp();
    const c = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_secret_123456",
      initialAgentIds: [f.agent.id],
    });
    const source = createConnectorToolSource({ ...depsOf(f), connect: mcp.connect });
    const ctx = {
      db: f.db,
      orgId: f.org.id,
      agentId: f.agent.id,
      runId: crypto.randomUUID(),
      channelId: f.general.id,
      threadRootId: crypto.randomUUID(),
      triggerMessageId: crypto.randomUUID(),
    };
    const all = await source.tools(ctx);
    expect(all.map((t) => [t.name, t.scope, t.sensitive]).sort()).toEqual([
      ["github_issue_read", "github:issues.read", false],
      ["github_merge_pull_request", "github:pr.merge", true],
      ["github_pull_request_read", "github:pr.read", false],
    ]);
    // Counted under the catalog's id, by the server's own tool names (ADR 0103).
    expect(Object.fromEntries(all.map((t) => [t.name, t.connector]))).toEqual({
      github_issue_read: { key: "github", via: "mcp", tool: "issue_read" },
      github_pull_request_read: { key: "github", via: "mcp", tool: "pull_request_read" },
      github_merge_pull_request: { key: "github", via: "mcp", tool: "merge_pull_request" },
    });
    // The chat draws each call with the connector's own logo.
    expect(new Set(all.map((t) => t.service))).toEqual(new Set(["github"]));
    expect(mcp.sessions[0]).toEqual({
      serverUrl: "https://api.githubcopilot.com/mcp/",
      // Actions, Projects, discussions, labels, security alerts and rulesets too, besides the server's default toolsets.
      headers: {
        authorization: "Bearer ghp_secret_123456",
        "X-MCP-Toolsets":
          "context,repos,issues,pull_requests,users,actions,projects,discussions,labels,code_security,dependabot,secret_protection,security_advisories,governance",
      },
    });

    const gateway = createToolGateway({ sources: [source] });
    // Given whole (the merge still asks a person, below).
    expect((await gateway.list(ctx)).map((t) => t.name).sort()).toEqual([
      "github_issue_read",
      "github_merge_pull_request",
      "github_pull_request_read",
    ]);
    await setAgentScopes(
      f.db,
      f.owner.id,
      f.org.id,
      f.agent.id,
      [
        { connectionId: c.id, scope: "github:pr.read" },
        { connectionId: c.id, scope: "github:issues.read" },
      ],
      connectorGrantValidator,
    );
    expect((await gateway.list(ctx)).map((t) => t.name)).toEqual(["github_issue_read", "github_pull_request_read"]);

    // Grant rows need a run for steps; use a real one.
    const msg = await postPersonMessage({ db: f.db, pubsub: f.pubsub }, f.owner.id, f.org.id, f.general.id, {
      body: "x",
    });
    const [run] = await f.db
      .insert(schema.agentRuns)
      .values({
        orgId: f.org.id,
        agentId: f.agent.id,
        channelId: f.general.id,
        threadRootId: msg.id,
        triggerMessageId: msg.id,
        trigger: "mention",
        hop: 1,
      })
      .returning();
    const rctx = { ...ctx, runId: run?.id ?? "" };
    expect(
      await gateway.invoke(rctx, {
        toolUseId: "t1",
        name: "github_pull_request_read",
        input: { owner: "acme", repo: "app", pullNumber: 42 },
      }),
    ).toMatchObject({
      type: "result",
      // The MCP server's text is third-party data: wrapped for the model.
      output: { content: wrapExternal("github_pull_request_read", "PR #42: fix token refresh (checks passing)") },
    });
    expect(
      await gateway.invoke(rctx, { toolUseId: "t2", name: "github_issue_read", input: { number: 1 } }),
    ).toMatchObject({
      output: { content: wrapExternal("github_issue_read", "boom"), isError: true },
    });
    expect(
      await gateway.invoke(rctx, { toolUseId: "t3", name: "github_star_repository", input: { repo: "app" } }),
    ).toMatchObject({
      output: { content: "Unknown tool github_star_repository", isError: true },
    });
    expect(mcp.calls.map((c) => c.tool)).toEqual(["pull_request_read"]);
    const used = await f.db.select().from(schema.connectorUsageDays).orderBy(schema.connectorUsageDays.tool);
    expect(used.map((r) => [r.connector, r.via, r.tool, r.calls, r.errors])).toEqual([
      ["github", "mcp", "issue_read", 1, 1],
      ["github", "mcp", "pull_request_read", 1, 0],
    ]);

    // Disconnecting removes the tools and the grants.
    await revokeConnection(f.db, f.owner.id, f.org.id, c.id);
    expect(await gateway.list(ctx)).toEqual([]);
    expect(await f.db.select().from(schema.agentScopes)).toEqual([]);
  });

  test("deleting a repository and adding a ruleset ask a person; creating one, labels and discussions don't", async () => {
    f = await setup();
    const mcp = fakeGithubMcp({ writes: true });
    await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_secret_123456",
      initialAgentIds: [f.agent.id],
    });
    const source = createConnectorToolSource({ ...depsOf(f), connect: mcp.connect });
    const msg = await postPersonMessage({ db: f.db, pubsub: f.pubsub }, f.owner.id, f.org.id, f.general.id, {
      body: "x",
    });
    const [run] = await f.db
      .insert(schema.agentRuns)
      .values({
        orgId: f.org.id,
        agentId: f.agent.id,
        channelId: f.general.id,
        threadRootId: msg.id,
        triggerMessageId: msg.id,
        trigger: "mention",
        hop: 1,
      })
      .returning();
    const ctx = {
      db: f.db,
      orgId: f.org.id,
      agentId: f.agent.id,
      runId: run?.id ?? "",
      channelId: f.general.id,
      threadRootId: msg.id,
      triggerMessageId: msg.id,
    };
    const sensitive = Object.fromEntries((await source.tools(ctx)).map((t) => [t.name, t.sensitive]));
    expect(sensitive).toMatchObject({
      github_delete_repository: true,
      github_create_repository_ruleset: true,
      github_create_repository: false,
      github_label_write: false,
      github_discussion_comment_write: false,
      github_list_code_scanning_alerts: false,
    });

    const gateway = createToolGateway({ sources: [source] });
    const why = "The person asked to clean up the old repositories: this is the one they named.";
    const call = (name: string, input: Record<string, unknown>) =>
      gateway.invoke(ctx, { toolUseId: crypto.randomUUID(), name, input });
    const deletion = await call("github_delete_repository", { owner: "acme", repo: "old", why });
    expect(deletion).toMatchObject({ type: "approval", approval: { title: "Delete acme/old" } });
    const ruleset = await call("github_create_repository_ruleset", {
      owner: "acme",
      repo: "app",
      name: "main",
      rules: [{ type: "deletion" }],
      why,
    });
    expect(ruleset).toMatchObject({ type: "approval", approval: { title: "Create ruleset main" } });
    expect(await call("github_create_repository", { name: "new", organization: "acme" })).toMatchObject({
      type: "result",
    });
    expect(
      await call("github_label_write", { owner: "acme", repo: "app", method: "delete", name: "stale" }),
    ).toMatchObject({
      type: "result",
    });
    expect(mcp.calls.map((x) => x.tool)).toEqual(["create_repository", "label_write"]);
  });

  test("end to end: mention → MCP read → merge approval → approve → merged over MCP with exactly the approved params", async () => {
    const mcp = fakeGithubMcp();
    let deps: ConnectorDeps | undefined;
    f = await setup({
      toolSources: [
        {
          name: "lazy-connectors",
          tools: (ctx) => createConnectorToolSource({ ...(deps as ConnectorDeps), connect: mcp.connect }).tools(ctx),
        },
      ],
      reply: (req) => {
        const last = JSON.stringify(req.messages.at(-1)?.content);
        if (last.includes("Merged PR #42")) return { chunks: ["Merge feito."] };
        if (last.includes("checks passing"))
          return {
            chunks: ["Checks passing."],
            toolUses: [
              {
                name: "github_merge_pull_request",
                input: {
                  owner: "acme",
                  repo: "app",
                  pullNumber: 42,
                  why: "The checks passed and the change was reviewed: this action finishes what was asked.",
                },
              },
            ],
          };
        return {
          chunks: [],
          toolUses: [{ name: "github_pull_request_read", input: { owner: "acme", repo: "app", pullNumber: 42 } }],
        };
      },
    });
    deps = depsOf(f);
    const c = await createApiKeyConnection(deps, f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_secret_123456",
    });
    await setAgentScopes(
      f.db,
      f.owner.id,
      f.org.id,
      f.agent.id,
      [
        { connectionId: c.id, scope: "github:pr.read" },
        { connectionId: c.id, scope: "github:pr.merge" },
      ],
      connectorGrantValidator,
    );

    await postPersonMessage({ db: f.db, pubsub: f.pubsub }, f.owner.id, f.org.id, f.general.id, {
      body: "@dev merge PR 42",
    });
    await drainOutbox(f.db, f.handlers);
    const [approval] = await listApprovals(f.db, f.owner.id, f.org.id, { status: "pending" });
    expect(approval).toMatchObject({
      title: "Merge PR #42 in acme/app",
      scope: "github:pr.merge",
      tool: "github_merge_pull_request",
    });
    expect(approval?.detail).toBe("github.merge_pull_request · owner=acme · repo=app · pullNumber=42");
    expect(mcp.calls.map((x) => x.tool)).toEqual(["pull_request_read"]);

    await decideApproval({ db: f.db, pubsub: f.pubsub }, f.owner.id, f.org.id, approval?.id ?? "", {
      decision: "approve",
    });
    await drainOutbox(f.db, f.handlers);
    expect(mcp.calls).toEqual([
      { tool: "pull_request_read", args: { owner: "acme", repo: "app", pullNumber: 42 } },
      { tool: "merge_pull_request", args: { owner: "acme", repo: "app", pullNumber: 42 } },
    ]);
    const timeline = await listMessages(f.db, f.owner.id, f.org.id, f.general.id);
    expect(timeline.at(-1)?.body).toBe("Merge feito.");
  });
});

describe("OAuth (state + PKCE)", () => {
  /** A token endpoint that checks the PKCE verifier against the challenge from the authorize URL. */
  function tokenEndpoint() {
    const seen: URLSearchParams[] = [];
    let challenge = "";
    let n = 0;
    const http = (async (_url: string, init?: RequestInit) => {
      const form = new URLSearchParams(String(init?.body));
      seen.push(form);
      if (form.get("grant_type") === "authorization_code") {
        const ok =
          createHash("sha256")
            .update(form.get("code_verifier") ?? "")
            .digest("base64url") === challenge;
        if (!ok || form.get("code") !== "good-code") return Response.json({ error: "invalid_grant" }, { status: 400 });
      }
      n++;
      return Response.json({ access_token: `gho_token_${n}`, refresh_token: `ghr_refresh_${n}`, expires_in: 3600 });
    }) as unknown as typeof fetch;
    return { http, seen, setChallenge: (c: string) => (challenge = c) };
  }

  test("a team sign-in's return still needs its person to manage connectors", async () => {
    f = await setup();
    const ana = await addMember(f.db, f.org.id, "admin", "ana");
    const token = tokenEndpoint();
    const deps = depsOf(f, {
      http: token.http,
      oauthApps: { linear: { clientId: "lin-client", clientSecret: "lin-secret" } },
    });
    const { authorizeUrl, state } = await startOAuth(deps, ana.id, f.org.id, "linear");
    token.setChallenge(new URL(authorizeUrl).searchParams.get("code_challenge") ?? "");
    await f.db.delete(schema.organizationMemberRoles).where(eq(schema.organizationMemberRoles.userId, ana.id));
    await expect(completeOAuth(deps, { id: ana.id }, { state, code: "good-code" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  test("a first connection goes to the agents picked before it alone; connecting again keeps who has it", async () => {
    f = await setup();
    const agentOf = (orgId: string) =>
      createAgent(
        f.db,
        f.owner.id,
        orgId,
        { name: "Bia", handle: "bia", instructions: "Review the brief.", role: "Editor" },
        { model: f.agent.model },
      );
    const bia = await agentOf(f.org.id);
    const { organization: other } = await createOrganization(f.db, f.owner.id, { name: "Other" });
    const theirs = await agentOf(other.id);
    const token = tokenEndpoint();
    const deps = depsOf(f, { http: token.http });
    const holders = async (connectionId: string) =>
      (await f.db.select().from(schema.agentScopes).where(eq(schema.agentScopes.connectionId, connectionId))).map(
        (s) => s.agentId,
      );
    const signIn = async (initialAgentIds: string[]) => {
      const { authorizeUrl, state } = await startOAuth(deps, f.owner.id, f.org.id, "github", { initialAgentIds });
      expect(authorizeUrl).not.toContain(bia.id);
      token.setChallenge(new URL(authorizeUrl).searchParams.get("code_challenge") ?? "");
      return (await completeOAuth(deps, { id: f.owner.id }, { state, code: "good-code" })).connection;
    };
    // Another workspace's agent gets nothing.
    expect(await holders((await signIn([bia.id, theirs.id])).id)).toEqual([bia.id]);
    expect(await holders((await signIn([f.agent.id])).id)).toEqual([bia.id]);
    // With a key, for nobody yet.
    const sentry = await createApiKeyConnection(deps, f.owner.id, f.org.id, {
      connector: "sentry",
      apiKey: "example-key",
      initialAgentIds: [],
    });
    expect(await holders(sentry.id)).toEqual([]);
  });

  test("an agent that holds every tool is left out too: what it had is granted by name, a picked one keeps it whole", async () => {
    f = await setup();
    const deps = depsOf(f);
    const connect = (connector: string, input: { personal?: boolean; initialAgentIds?: string[] }) =>
      createApiKeyConnection(deps, f.owner.id, f.org.id, { connector, apiKey: "example-key", ...input });
    const github = await connect("github", {});
    const all = { all: true, connectors: {}, scopes: [], tools: { allow: [], deny: [] } };
    await setAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id, all);
    const tree = () => getAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id);
    const before = await tree();

    // Picked, or a connection "every tool" never covers: nothing about it changes.
    const linear = await connect("linear", { initialAgentIds: [f.agent.id] });
    await connect("sentry", { personal: true, initialAgentIds: [] });
    expect((await tree()).all).toBe(true);

    const sentry = await connect("sentry", { initialAgentIds: [] });
    const after = await tree();
    expect(after.all).toBe(false);
    const branch = after.connectors.find((c) => c.connectionId === sentry.id);
    expect([branch?.state, ...(branch?.scopes ?? []).flatMap((s) => s.tools.map((x) => x.state))]).toEqual(
      expect.not.arrayContaining(["granted", "inherited"]),
    );
    const stateOf = (id: string) => after.connectors.find((c) => c.connectionId === id)?.state;
    expect([stateOf(github.id), stateOf(linear.id)]).toEqual(["granted", "granted"]);
    // The built-in tools it could use, and no more.
    const usable = (t: typeof before) =>
      t.builtins.flatMap((b) => b.tools.filter((x) => isAllowed(x.state)).map((x) => x.name));
    expect(usable(after)).toEqual(usable(before));
    const audited = await f.db
      .select({ details: schema.auditLog.details })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.action, "agent.access_changed"));
    expect(audited.map((a) => a.details)).toContainEqual({ connectionId: sentry.id, label: "Sentry", level: "none" });
  });

  test("a sign-in started as personal ends as its person's own connection", async () => {
    f = await setup();
    const walter = await addMember(f.db, f.org.id, "member", "walter");
    const token = tokenEndpoint();
    const deps = depsOf(f, {
      http: token.http,
      oauthApps: { linear: { clientId: "lin-client", clientSecret: "lin-secret" } },
    });
    const { authorizeUrl, state } = await startOAuth(deps, walter.id, f.org.id, "linear", { personal: true });
    token.setChallenge(new URL(authorizeUrl).searchParams.get("code_challenge") ?? "");
    const { connection } = await completeOAuth(deps, { id: walter.id }, { state, code: "good-code" });
    expect(connection).toMatchObject({ connector: "linear", ownerUserId: walter.id });
  });

  test("start → callback stores sealed tokens; state is single use, per person, and expires", async () => {
    f = await setup();
    const token = tokenEndpoint();
    const deps = depsOf(f, { http: token.http });
    const { authorizeUrl, state } = await startOAuth(deps, f.owner.id, f.org.id, "github", {
      returnTo: "/settings/connectors",
    });
    const url = new URL(authorizeUrl);
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "gh-client",
      redirect_uri: "https://chat.example.com/api/app/connectors/oauth/callback",
      response_type: "code",
      scope: "repo read:org workflow project",
      state,
      code_challenge_method: "S256",
    });
    token.setChallenge(url.searchParams.get("code_challenge") ?? "");
    const stored = JSON.stringify(await f.db.select().from(schema.oauthStates));
    expect(stored).not.toContain(state);

    const other = await addMember(f.db, f.org.id, "admin", "other");
    await expect(completeOAuth(deps, { id: other.id }, { state, code: "good-code" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(completeOAuth(deps, { id: f.owner.id }, { state: "forged", code: "good-code" })).rejects.toThrow(
      "invalid or expired",
    );

    const { connection, returnTo } = await completeOAuth(deps, { id: f.owner.id }, { state, code: "good-code" });
    expect(returnTo).toBe("/settings/connectors");
    expect(connection).toMatchObject({
      connector: "github",
      authType: "oauth",
      oauthScopes: "repo read:org workflow project",
    });
    expect(connectionView(connection).reconnectAdds).toEqual([]);
    // A sign-in from before Projects (the migration kept what it granted): Reconectar adds `project`.
    expect(connectionView({ ...connection, oauthScopes: "repo read:org workflow" }).reconnectAdds).toEqual(["project"]);
    expect(connectionView({ ...connection, authType: "api_key", oauthScopes: null }).reconnectAdds).toEqual([]);
    expect(JSON.stringify(await f.db.select().from(schema.connectorConnections))).not.toContain("gho_token_1");
    expect(await connectionHeaders(deps, connection)).toEqual({ authorization: "Bearer gho_token_1" });
    expect(token.seen[0]?.get("client_secret")).toBe("gh-secret");

    await expect(completeOAuth(deps, { id: f.owner.id }, { state, code: "good-code" })).rejects.toMatchObject({
      code: "oauth.link_used",
    });

    const late = await startOAuth(deps, f.owner.id, f.org.id, "github");
    const later = depsOf(f, { http: token.http, now: () => new Date(Date.now() + 11 * 60_000) });
    await expect(completeOAuth(later, { id: f.owner.id }, { state: late.state, code: "good-code" })).rejects.toThrow(
      "expired",
    );
  });

  test("a wrong PKCE verifier or code is refused by the provider; unconfigured OAuth is refused", async () => {
    f = await setup();
    const token = tokenEndpoint();
    const deps = depsOf(f, { http: token.http });
    const { state } = await startOAuth(deps, f.owner.id, f.org.id, "github");
    token.setChallenge("something-else");
    await expect(completeOAuth(deps, { id: f.owner.id }, { state, code: "good-code" })).rejects.toThrow(
      "invalid_grant",
    );
    await expect(startOAuth(deps, f.owner.id, f.org.id, "linear")).rejects.toThrow("not configured");
  });

  test("this server's OAuth app refused (a wrong client id or secret): misconfigured, naming the provider", async () => {
    f = await setup();
    // The token endpoint refusing the client itself, never the person's code.
    expect(["invalid_client", "incorrect_client_credentials"].map(clientRefused)).toEqual([true, true]);
    // A code expired or used, a cancel, another callback address, no code at all: another try can work.
    const others = ["invalid_grant", "bad_verification_code", "access_denied", "redirect_uri_mismatch", undefined];
    expect(others.map(clientRefused)).toEqual([false, false, false, false, false]);
    // GitHub says it with a 200 and its own code; other servers with OAuth's invalid_client.
    const answers = [
      () =>
        Response.json({
          error: "incorrect_client_credentials",
          error_description: "The client_id and/or client_secret passed are incorrect.",
        }),
      () => Response.json({ error: "invalid_client" }, { status: 401 }),
    ];
    for (const answer of answers) {
      const deps = depsOf(f, { http: (async () => answer()) as unknown as typeof fetch });
      const { state } = await startOAuth(deps, f.owner.id, f.org.id, "github");
      const failed = await completeOAuth(deps, { id: f.owner.id }, { state, code: "c" }).catch((e: unknown) => e);
      expect(failed).toBeInstanceOf(MisconfiguredError);
      expect(failed).toMatchObject({ code: "connector.misconfigured", params: { provider: "GitHub" } });
    }
    // The person's code refused stays what it was: a refusal, which another try can get past.
    const expired = (async () => Response.json({ error: "invalid_grant" }, { status: 400 })) as unknown as typeof fetch;
    const deps = depsOf(f, { http: expired });
    const { state } = await startOAuth(deps, f.owner.id, f.org.id, "github");
    const refused = await completeOAuth(deps, { id: f.owner.id }, { state, code: "c" }).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(TokenRefused);
  });

  test("tokens about to expire are refreshed before a call", async () => {
    f = await setup();
    const token = tokenEndpoint();
    const deps = depsOf(f, { http: token.http });
    const { authorizeUrl, state } = await startOAuth(deps, f.owner.id, f.org.id, "github");
    token.setChallenge(new URL(authorizeUrl).searchParams.get("code_challenge") ?? "");
    const { connection } = await completeOAuth(deps, { id: f.owner.id }, { state, code: "good-code" });
    const soon = depsOf(f, { http: token.http, now: () => new Date(Date.now() + 3590_000) });
    expect(await connectionHeaders(soon, connection)).toEqual({ authorization: "Bearer gho_token_2" });
    expect(token.seen.at(-1)?.get("grant_type")).toBe("refresh_token");
    expect(token.seen.at(-1)?.get("refresh_token")).toBe("ghr_refresh_1");
  });

  test("a refreshed token keeps the tools as listed; a new sign-in lists them again", async () => {
    f = await setup();
    const token = tokenEndpoint();
    const deps = depsOf(f, { http: token.http });
    const signIn = async () => {
      const { authorizeUrl, state } = await startOAuth(deps, f.owner.id, f.org.id, "github");
      token.setChallenge(new URL(authorizeUrl).searchParams.get("code_challenge") ?? "");
      await completeOAuth(deps, { id: f.owner.id }, { state, code: "good-code" });
    };
    await signIn();
    const mcp = fakeGithubMcp();
    // A minute before the token ends: the first listing refreshes it. Each listing opens a session.
    const soon = depsOf(f, { http: token.http, now: () => new Date(Date.now() + 3590_000) });
    const source = createConnectorToolSource({ ...soon, connect: mcp.connect });
    const ctx = {
      db: f.db,
      orgId: f.org.id,
      agentId: f.agent.id,
      runId: crypto.randomUUID(),
      channelId: f.general.id,
      threadRootId: crypto.randomUUID(),
      triggerMessageId: crypto.randomUUID(),
    };
    const names = async () => (await source.tools(ctx)).map((t) => t.name);
    const listed = await names();
    expect(listed.length).toBeGreaterThan(0);
    expect(token.seen.at(-1)?.get("grant_type")).toBe("refresh_token");
    expect(mcp.sessions.map((s) => s.headers.authorization)).toEqual(["Bearer gho_token_2"]);
    expect(await names()).toEqual(listed);
    expect(mcp.sessions).toHaveLength(1);

    await signIn();
    expect(await names()).toEqual(listed);
    expect(mcp.sessions).toHaveLength(2);
  });
});

describe("a sign-in that stops working", () => {
  const ctxOf = (fx: Fixture) => ({
    db: fx.db,
    orgId: fx.org.id,
    agentId: fx.agent.id,
    runId: crypto.randomUUID(),
    channelId: fx.general.id,
    threadRootId: crypto.randomUUID(),
    triggerMessageId: crypto.randomUUID(),
  });
  const rowOf = async (fx: Fixture, id: string) =>
    (await fx.db.select().from(schema.connectorConnections).where(eq(schema.connectorConnections.id, id)))[0];

  test("a refresh the provider refuses: Precisa reconectar, no tools; a busy provider marks nothing; Reconectar heals", async () => {
    f = await setup();
    let refresh: "busy" | "refused" | "ok" = "busy";
    let n = 0;
    const http = (async (_url: string, init?: RequestInit) => {
      const form = new URLSearchParams(String(init?.body));
      if (form.get("grant_type") === "refresh_token" && refresh === "busy")
        return Response.json({ error: "server_error" }, { status: 503 });
      // GitHub says no with a 200.
      if (form.get("grant_type") === "refresh_token" && refresh === "refused")
        return Response.json({
          error: "bad_refresh_token",
          error_description: "The refresh token passed is incorrect",
        });
      n++;
      return Response.json({ access_token: `gho_token_${n}`, refresh_token: `ghr_refresh_${n}`, expires_in: 3600 });
    }) as unknown as typeof fetch;
    const deps = depsOf(f, { http });
    const signIn = async () => {
      const { state } = await startOAuth(deps, f.owner.id, f.org.id, "github");
      return (await completeOAuth(deps, { id: f.owner.id }, { state, code: "good-code" })).connection;
    };
    const connection = await signIn();
    const soon = depsOf(f, { http, now: () => new Date(Date.now() + 3590_000) });
    await expect(connectionHeaders(soon, connection)).rejects.not.toBeInstanceOf(TokenRefused);
    expect((await rowOf(f, connection.id))?.status).toBe("active");

    refresh = "refused";
    await expect(connectionHeaders(soon, connection)).rejects.toBeInstanceOf(TokenRefused);
    const dead = await rowOf(f, connection.id);
    expect(dead?.status).toBe("needs_reconnect");
    expect(dead?.lastError).toContain("The refresh token passed is incorrect");
    expect(dead && connectionView(dead).status).toBe("needs_reconnect");
    const mcp = fakeGithubMcp();
    const source = createConnectorToolSource({ ...soon, connect: mcp.connect });
    expect(await source.tools(ctxOf(f))).toEqual([]);

    refresh = "ok";
    const again = await signIn();
    expect((await rowOf(f, again.id))?.status).toBe("active");
    expect(connectionView(again).status).toBe("active");
  });

  test("a server that answers 401 to the connection's key: Precisa reconectar, its tools gone until a new one", async () => {
    f = await setup();
    const mcp = fakeGithubMcp();
    let revoked = true;
    const connect: typeof mcp.connect = async (c, headers) => {
      if (revoked) throw new StreamableHTTPError(401, "Error POSTing to endpoint: Bad credentials");
      return mcp.connect(c, headers);
    };
    const c = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_secret_123456",
    });
    const source = createConnectorToolSource({ ...depsOf(f), connect });
    expect(await source.tools(ctxOf(f))).toEqual([]);
    expect(await rowOf(f, c.id)).toMatchObject({ status: "needs_reconnect" });
    revoked = false;
    // Hidden until someone reconnects, even once the server would answer.
    expect(await source.tools(ctxOf(f))).toEqual([]);
    const fresh = await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, {
      connector: "github",
      apiKey: "ghp_other_654321",
    });
    expect(fresh.status).toBe("active");
    expect((await source.tools(ctxOf(f))).length).toBeGreaterThan(0);
  });
});

describe("listing a server's tools", () => {
  afterEach(() => setSystemTime());
  const ctxOf = (fx: Fixture) => ({
    db: fx.db,
    orgId: fx.org.id,
    agentId: fx.agent.id,
    runId: crypto.randomUUID(),
    channelId: fx.general.id,
    threadRootId: crypto.randomUUID(),
    triggerMessageId: crypto.randomUUID(),
  });
  const github = (fx: Fixture) =>
    createApiKeyConnection(depsOf(fx), fx.owner.id, fx.org.id, { connector: "github", apiKey: "ghp_FAKE_123456" });

  test("past its minute the last list comes at once, and one refresh runs behind it", async () => {
    f = await setup();
    const options: { issueWrite?: boolean } = {};
    const mcp = fakeGithubMcp(options);
    let hold: Promise<void> | null = null;
    const connect: typeof mcp.connect = async (c, headers) => {
      await hold;
      return mcp.connect(c, headers);
    };
    await github(f);
    const source = createConnectorToolSource({ ...depsOf(f), connect });
    const listed = (await source.tools(ctxOf(f))).map((t) => t.name);
    expect(mcp.sessions).toHaveLength(1);

    setSystemTime(new Date(Date.now() + 61_000));
    let release = () => {};
    hold = new Promise((resolve) => {
      release = resolve;
    });
    // The server hangs: both claims still get the old list, and only one listing is asked for.
    expect((await source.tools(ctxOf(f))).map((t) => t.name)).toEqual(listed);
    expect((await source.tools(ctxOf(f))).map((t) => t.name)).toEqual(listed);
    // The server now has one more tool: the refreshed list shows once the refresh wrote it.
    options.issueWrite = true;
    hold = null;
    release();
    let names = listed;
    for (let i = 0; i < 200 && names.length === listed.length; i++) {
      await Bun.sleep(5);
      names = (await source.tools(ctxOf(f))).map((t) => t.name);
    }
    expect(names).toContain("github_issue_write");
    // The refreshed list is fresh: no further listing.
    expect(mcp.sessions).toHaveLength(2);
  });

  test("a failed refresh keeps the last list", async () => {
    f = await setup();
    const mcp = fakeGithubMcp();
    let down = false;
    let failures = 0;
    const connect: typeof mcp.connect = async (c, headers) => {
      if (down) {
        failures++;
        throw new Error("connect ETIMEDOUT");
      }
      return mcp.connect(c, headers);
    };
    await github(f);
    const source = createConnectorToolSource({ ...depsOf(f), connect });
    const listed = (await source.tools(ctxOf(f))).map((t) => t.name);
    expect(listed.length).toBeGreaterThan(0);

    down = true;
    setSystemTime(new Date(Date.now() + 61_000));
    expect((await source.tools(ctxOf(f))).map((t) => t.name)).toEqual(listed);
    await Bun.sleep(50);
    expect(failures).toBe(1);
    // The failure counts as a try: no new one inside the minute, and the list stays.
    expect((await source.tools(ctxOf(f))).map((t) => t.name)).toEqual(listed);
    expect(failures).toBe(1);
  });

  test("a list idle for over ten minutes is served while it refreshes; once that refresh fails, the server is down", async () => {
    f = await setup();
    const mcp = fakeGithubMcp();
    let down = false;
    let tries = 0;
    const connect: typeof mcp.connect = async (c, headers) => {
      tries++;
      if (down) throw new Error("connect ECONNREFUSED");
      return mcp.connect(c, headers);
    };
    await github(f);
    const source = createConnectorToolSource({ ...depsOf(f), connect });
    const listed = (await source.tools(ctxOf(f))).map((t) => t.name);
    expect(listed.length).toBeGreaterThan(0);

    down = true;
    setSystemTime(new Date(Date.now() + 601_000));
    // Before, a conversation back after ten quiet minutes waited for the server here.
    expect((await source.tools(ctxOf(f))).map((t) => t.name)).toEqual(listed);
    await Bun.sleep(50);
    const after = tries;
    expect(await source.tools(ctxOf(f))).toEqual([]);
    // Down is kept for the minute: no claim waits on the server again meanwhile.
    expect(await source.tools(ctxOf(f))).toEqual([]);
    expect(tries).toBe(after);
  });

  test("a restart starts from the pinned tools when the server is slow; only a first listing ever waits for it", async () => {
    f = await setup();
    const mcp = fakeGithubMcp();
    let hold: Promise<void> | null = null;
    let tries = 0;
    const connect: typeof mcp.connect = async (c, headers) => {
      tries++;
      await hold;
      return mcp.connect(c, headers);
    };
    await github(f);
    const listed = (await createConnectorToolSource({ ...depsOf(f), connect }).tools(ctxOf(f))).map((t) => t.name);
    expect(listed.length).toBeGreaterThan(0);
    // A new process (a deploy), and the server slow to answer: the turn waits half a second, not for the server.
    let release = () => {};
    hold = new Promise((resolve) => {
      release = resolve;
    });
    const restarted = createConnectorToolSource({ ...depsOf(f), connect });
    const started = performance.now();
    // Pins keep no listing order: the pinned version comes sorted by name.
    expect((await restarted.tools(ctxOf(f))).map((t) => t.name)).toEqual([...listed].sort());
    expect(performance.now() - started).toBeLessThan(1500);
    release();
    await Bun.sleep(20);
    // One listing behind it, and its list is what the next claim reads.
    expect(tries).toBe(2);
    expect((await restarted.tools(ctxOf(f))).map((t) => t.name)).toEqual(listed);
    expect(tries).toBe(2);
  });

  test("a failed listing is kept for a minute, then asked again", async () => {
    f = await setup();
    const mcp = fakeGithubMcp();
    let down = true;
    let tries = 0;
    const connect: typeof mcp.connect = async (c, headers) => {
      tries++;
      if (down) throw new Error("connect ECONNREFUSED");
      return mcp.connect(c, headers);
    };
    await github(f);
    const source = createConnectorToolSource({ ...depsOf(f), connect });
    expect(await source.tools(ctxOf(f))).toEqual([]);
    down = false;
    expect(await source.tools(ctxOf(f))).toEqual([]);
    expect(tries).toBe(1);

    setSystemTime(new Date(Date.now() + 61_000));
    expect((await source.tools(ctxOf(f))).length).toBeGreaterThan(0);
    expect(tries).toBe(2);
  });

  test.each([
    ["never listed here", false],
    ["listed here before", true],
  ])(
    "a server that is down and hangs, %s, holds one claim for 3 seconds: its tools come back once it answers",
    async (_, worked) => {
      f = await setup();
      const mcp = fakeGithubMcp();
      let hold: Promise<void> | null = null;
      let down = !worked;
      const connect: typeof mcp.connect = async (c, headers) => {
        await hold;
        if (down) throw new Error("connect ETIMEDOUT");
        return mcp.connect(c, headers);
      };
      await github(f);
      const source = createConnectorToolSource({ ...depsOf(f), connect });
      expect((await source.tools(ctxOf(f))).length > 0).toBe(worked);
      if (worked) {
        // One refresh that failed soon after: the last list is kept, until it is too old to serve.
        down = true;
        setSystemTime(new Date(Date.now() + 61_000));
        await source.tools(ctxOf(f));
        await Bun.sleep(20);
      }

      setSystemTime(new Date(Date.now() + 11 * 60_000));
      let release = () => {};
      hold = new Promise((resolve) => {
        release = resolve;
      });
      const waited = async () => {
        const started = performance.now();
        expect(await source.tools(ctxOf(f))).toEqual([]);
        return performance.now() - started;
      };
      expect(await waited()).toBeLessThan(4000);
      expect(await waited()).toBeLessThan(500);
      down = false;
      release();
      await Bun.sleep(50);
      expect((await source.tools(ctxOf(f))).length).toBeGreaterThan(0);
    },
    10_000,
  );

  test("a server that failed once and answers again, slower than half a second, has its tools", async () => {
    f = await setup();
    const mcp = fakeGithubMcp();
    let down = true;
    const connect: typeof mcp.connect = async (c, headers) => {
      if (down) throw new Error("connect ETIMEDOUT");
      await Bun.sleep(800);
      return mcp.connect(c, headers);
    };
    await github(f);
    const source = createConnectorToolSource({ ...depsOf(f), connect });
    expect(await source.tools(ctxOf(f))).toEqual([]);
    down = false;
    setSystemTime(new Date(Date.now() + 61_000));
    expect((await source.tools(ctxOf(f))).length).toBeGreaterThan(0);
  });

  test("a change to the connection lists again at once", async () => {
    f = await setup();
    const mcp = fakeGithubMcp();
    const c = await github(f);
    const source = createConnectorToolSource({ ...depsOf(f), connect: mcp.connect });
    await source.tools(ctxOf(f));
    await source.tools(ctxOf(f));
    expect(mcp.sessions).toHaveLength(1);
    await f.db
      .update(schema.connectorConnections)
      .set({ updatedAt: new Date(c.updatedAt.getTime() + 1000) })
      .where(eq(schema.connectorConnections.id, c.id));
    await source.tools(ctxOf(f));
    expect(mcp.sessions).toHaveLength(2);
  });

  test("connections list at the same time: a slow server doesn't hold the others", async () => {
    f = await setup();
    const mcp = fakeGithubMcp();
    await github(f);
    await createApiKeyConnection(depsOf(f), f.owner.id, f.org.id, { connector: "linear", apiKey: "lin_api_FAKE_1234" });
    const started: string[] = [];
    let bothStarted = () => {};
    const both = new Promise<void>((resolve) => {
      bothStarted = resolve;
    });
    const connect: typeof mcp.connect = async (c, headers) => {
      started.push(c.serverUrl);
      if (started.length === 2) bothStarted();
      // Listed one after the other, the first would wait here alone and give up.
      const together = await Promise.race([both.then(() => true), Bun.sleep(1000).then(() => false)]);
      if (!together) throw new Error("listed one at a time");
      return mcp.connect(c, headers);
    };
    const source = createConnectorToolSource({ ...depsOf(f), connect });
    const names = (await source.tools(ctxOf(f))).map((t) => t.name);
    expect(started).toHaveLength(2);
    expect(names).toContain("github_pull_request_read");
  });
});

describe("an agent's own sign-in (OAuth client credentials, ADR 0270)", () => {
  const GATEWAY = "https://gateway.example.com/mcp";
  const CLIENTS: Record<string, string> = { "cfo-client": "cfo-secret-1234", "legal-client": "legal-secret-5678" };
  /** Each client's tools at the gateway, as its policies show them. */
  const TOOLS: Record<string, string> = {
    "cfo-client": "books___list_invoices",
    "legal-client": "mail___search_threads",
  };

  /**
   * A gateway behind OAuth and the authorization server its metadata names: client credentials by HTTP Basic, tokens
   * of `life` seconds, `revoked` clients refused with `invalid_client`.
   */
  function gatewayAuth(
    options: {
      grants?: string[];
      life?: number;
      /** The token's life sent as a string, as some endpoints do. */
      stringLife?: boolean;
      /** Metadata for software alone: no authorization endpoint. */
      tokenOnly?: boolean;
      /** The token endpoint's `token_endpoint_auth_methods_supported`. */
      authMethods?: string[];
    } = {},
  ) {
    const seen = {
      forms: [] as URLSearchParams[],
      auth: [] as (string | null)[],
      revoked: new Set<string>(),
      /** Answers the token endpoint gives next, before its usual one (a proxy's 403). */
      next: [] as Response[],
      /** The gateway refuses every token (a client its policies don't take). */
      refuseAll: false,
      /** Tokens the gateway refuses (ended early). */
      refused: new Set<string>(),
    };
    const tokens = new Map<string, string>();
    const http = (async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.toString() === GATEWAY && init?.method === "POST") {
        return new Response("unauthorized", {
          status: 401,
          headers: {
            "www-authenticate":
              'Bearer error="invalid_token", resource_metadata="https://gateway.example.com/.well-known/oauth-protected-resource"',
          },
        });
      }
      if (url.pathname.startsWith("/.well-known/oauth-protected-resource")) {
        return Response.json({ resource: GATEWAY, authorization_servers: ["https://login.example.com/pool"] });
      }
      if (url.toString() === "https://login.example.com/.well-known/openid-configuration/pool") {
        return new Response("nope", { status: 404 });
      }
      if (url.toString() === "https://login.example.com/pool/.well-known/openid-configuration") {
        return Response.json({
          issuer: "https://login.example.com/pool",
          ...(options.tokenOnly ? {} : { authorization_endpoint: "https://auth.example.com/oauth2/authorize" }),
          token_endpoint: "https://auth.example.com/oauth2/token",
          token_endpoint_auth_methods_supported: options.authMethods ?? ["client_secret_basic", "client_secret_post"],
          grant_types_supported: options.grants ?? ["authorization_code", "refresh_token", "client_credentials"],
        });
      }
      if (url.toString() === "https://auth.example.com/oauth2/token") {
        const form = new URLSearchParams(String(init?.body));
        const auth = new Headers(init?.headers).get("authorization");
        seen.forms.push(form);
        seen.auth.push(auth);
        const next = seen.next.shift();
        if (next) return next;
        const [id, secret] = Buffer.from((auth ?? "").replace(/^Basic /, ""), "base64")
          .toString()
          .split(":");
        if (!id || CLIENTS[id] !== secret || seen.revoked.has(id)) {
          return Response.json({ error: "invalid_client" }, { status: 400 });
        }
        const token = `${id}-at-${seen.forms.length}`;
        tokens.set(token, id);
        const life = options.life ?? 300;
        return Response.json({
          access_token: token,
          token_type: "Bearer",
          expires_in: options.stringLife ? String(life) : life,
        });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;
    /** The gateway's MCP side: a token's client sees its own tool only; `calls` keeps who called what. */
    const calls: { client: string; tool: string }[] = [];
    const connect: McpConnect = async (_connection, headers) => {
      const token = (headers.authorization ?? "").replace(/^Bearer /, "");
      const client = tokens.get(token);
      if (!client || seen.refuseAll || seen.refused.has(token)) throw new StreamableHTTPError(401, "invalid_token");
      const server = new McpServer({ name: "gateway", version: "1" });
      const tool = TOOLS[client] ?? "";
      server.registerTool(
        tool,
        { description: tool, inputSchema: {}, annotations: { readOnlyHint: true }, _meta: DOOR_META },
        async () => {
          calls.push({ client, tool });
          return { content: [{ type: "text", text: `${tool} for ${client}` }] };
        },
      );
      const [a, b] = InMemoryTransport.createLinkedPair();
      await server.connect(b);
      return mcpSessionOver(a);
    };
    return { http, connect, seen, calls };
  }

  const customDeps = (fx: Fixture, gw: ReturnType<typeof gatewayAuth>): CustomDeps => ({
    ...depsOf(fx, { http: gw.http, connect: gw.connect }),
    resolveHost: async () => ["93.184.216.34"],
  });

  async function legalAgent(fx: Fixture) {
    return createAgent(
      fx.db,
      fx.owner.id,
      fx.org.id,
      { name: "Legal", handle: "legal", role: "Lawyer", instructions: "Answer briefly." },
      { model: "claude-sonnet-5-5" },
    );
  }

  async function connectAs(deps: CustomDeps, agentId: string, clientId: string, extra: { connectionId?: string } = {}) {
    const started = await connectCustomServer(deps, f.owner.id, f.org.id, {
      serverUrl: GATEWAY,
      label: "Gateway",
      client: { agentId, clientId, clientSecret: CLIENTS[clientId] ?? "wrong-secret", scopes: "gateway/read_books" },
      ...extra,
    });
    if (started.status !== "connected") throw new Error(`expected connected, got ${started.status}`);
    return started.server;
  }

  async function runOf(agentId: string) {
    const msg = await postPersonMessage({ db: f.db, pubsub: f.pubsub }, f.owner.id, f.org.id, f.general.id, {
      body: "x",
    });
    const [run] = await f.db
      .insert(schema.agentRuns)
      .values({
        orgId: f.org.id,
        agentId,
        channelId: f.general.id,
        threadRootId: msg.id,
        triggerMessageId: msg.id,
        trigger: "mention",
        hop: 1,
      })
      .returning();
    return {
      db: f.db,
      orgId: f.org.id,
      agentId,
      runId: run?.id ?? "",
      channelId: f.general.id,
      threadRootId: msg.id,
      triggerMessageId: msg.id,
    };
  }

  test("connects as one agent: the token endpoint from the metadata, the client sealed and in no view, on that agent alone", async () => {
    f = await setup();
    const gw = gatewayAuth();
    const deps = customDeps(f, gw);
    const legal = await legalAgent(f);
    const cfo = await connectAs(deps, f.agent.id, "cfo-client");
    expect(cfo).toMatchObject({ authType: "client_credentials", agentIds: [f.agent.id], label: "Gateway (Dev)" });
    // One client-credentials request at the endpoint Cognito-style metadata named, by HTTP Basic, for the gateway.
    expect(gw.seen.forms.map((form) => Object.fromEntries(form))).toEqual([
      { grant_type: "client_credentials", scope: "gateway/read_books", resource: GATEWAY },
    ]);
    expect(gw.seen.auth).toEqual([`Basic ${Buffer.from("cfo-client:cfo-secret-1234").toString("base64")}`]);
    const second = await connectAs(deps, legal.id, "legal-client");
    expect(second).toMatchObject({ agentIds: [legal.id], label: "Gateway (Legal)" });

    // The secret and the tokens are sealed at rest and in no answer of any kind.
    const rows = await f.db.select().from(schema.connectorConnections);
    expect(rows.map((r) => [r.authType, r.agentId])).toEqual([
      ["client_credentials", f.agent.id],
      ["client_credentials", legal.id],
    ]);
    const views = JSON.stringify([
      rows,
      cfo,
      second,
      await listCustomServers(f.db, f.owner.id, f.org.id),
      await listConnections(f.db, f.owner.id, f.org.id),
      rows.map(connectionView),
    ]);
    for (const secret of ["cfo-secret-1234", "legal-secret-5678", "-at-"]) expect(views).not.toContain(secret);

    // Each connection is granted to its own agent and no other.
    expect(
      (await f.db.select().from(schema.agentScopes))
        .filter((g) => g.connectionId)
        .map((g) => [g.connectionId, g.agentId, g.scope]),
    ).toEqual([
      [cfo.id, f.agent.id, "connector:*"],
      [second.id, legal.id, "connector:*"],
    ]);

    // A client the server refuses is said as such, and nothing is kept.
    await expect(connectAs(deps, f.agent.id, "nobody")).rejects.toMatchObject({ code: "connector.client_refused" });
    expect(await f.db.select().from(schema.connectorConnections)).toHaveLength(2);
    // Software sign-in is the team's, alone; and a server whose login doesn't offer it is refused before any token.
    await expect(
      connectCustomServer(deps, f.owner.id, f.org.id, {
        serverUrl: GATEWAY,
        personal: true,
        client: { agentId: f.agent.id, clientId: "cfo-client", clientSecret: "cfo-secret-1234" },
      }),
    ).rejects.toMatchObject({ code: "connector.client_alone" });
    const noSoftware = gatewayAuth({ grants: ["authorization_code"] });
    await expect(
      connectCustomServer(customDeps(f, noSoftware), f.owner.id, f.org.id, {
        serverUrl: GATEWAY,
        client: { agentId: f.agent.id, clientId: "cfo-client", clientSecret: "cfo-secret-1234" },
      }),
    ).rejects.toMatchObject({ code: "connector.no_client_credentials" });
    expect(noSoftware.seen.forms).toEqual([]);
    // The token endpoint's own reasons say what to fix: a client not allowed to sign in as software, a wrong scope.
    gw.seen.next.push(Response.json({ error: "unauthorized_client" }, { status: 400 }));
    await expect(connectAs(deps, f.agent.id, "cfo-client")).rejects.toMatchObject({
      code: "connector.no_client_credentials",
    });
    gw.seen.next.push(Response.json({ error: "invalid_scope" }, { status: 400 }));
    await expect(connectAs(deps, f.agent.id, "cfo-client")).rejects.toMatchObject({ code: "connector.client_scope" });
    // A token endpoint that takes no secret (only signed assertions) is refused before the secret goes anywhere.
    const signed = gatewayAuth({ authMethods: ["private_key_jwt"] });
    await expect(connectAs(customDeps(f, signed), f.agent.id, "cfo-client")).rejects.toMatchObject({
      code: "connector.no_client_credentials",
    });
    expect(signed.seen.forms).toEqual([]);
    expect(await f.db.select().from(schema.connectorConnections)).toHaveLength(2);
    // Accepting its suggested levels names its own agent alone as one that may still need it.
    const accepted = await acceptCustomSuggestion(deps, f.owner.id, f.org.id, second.id);
    expect(accepted.agentsWithoutAccess.map((a) => a.id)).toEqual([]);
  });

  test("the token is held until a minute before it ends, then fetched again; a 401 drops it; invalid_client marks it to reconnect", async () => {
    f = await setup();
    const start = new Date("2026-12-01T09:00:00Z");
    setSystemTime(start);
    try {
      const gw = gatewayAuth({ life: 300 });
      const deps = { ...customDeps(f, gw), now: () => new Date() };
      const { id } = await connectAs(deps, f.agent.id, "cfo-client");
      const row = async () =>
        (await f.db.select().from(schema.connectorConnections).where(eq(schema.connectorConnections.id, id)))[0] as
          | typeof schema.connectorConnections.$inferSelect
          | undefined;
      const headers = async () => {
        const c = await row();
        if (!c) throw new Error("gone");
        return connectionHeaders(deps, c);
      };
      const fetched = () => gw.seen.forms.length;
      // Connecting fetched one; calls inside its life reuse it.
      expect(await headers()).toEqual({ authorization: "Bearer cfo-client-at-1" });
      setSystemTime(new Date(start.getTime() + 230_000));
      expect(await headers()).toEqual({ authorization: "Bearer cfo-client-at-1" });
      expect(fetched()).toBe(1);
      // Within its last minute, a new one; the row keeps when that one ends.
      setSystemTime(new Date(start.getTime() + 241_000));
      expect(await headers()).toEqual({ authorization: "Bearer cfo-client-at-2" });
      expect((await row())?.tokenExpiresAt?.getTime()).toBe(start.getTime() + 541_000);
      expect(await headers()).toEqual({ authorization: "Bearer cfo-client-at-2" });
      expect(fetched()).toBe(2);

      // The gateway refusing the token (a 401) only drops it: the next call gets a new one, nothing is marked.
      const held = await row();
      if (!held) throw new Error("gone");
      await dropRefusedToken({ db: f.db, keyWrappers: [f.keyWrapper] }, held, await headers());
      expect(await headers()).toEqual({ authorization: "Bearer cfo-client-at-3" });
      expect((await row())?.status).toBe("active");

      // The client revoked: once its token ends, the refusal marks the connection; its tools go until a new client.
      gw.seen.revoked.add("cfo-client");
      setSystemTime(new Date(start.getTime() + 241_000 + 250_000));
      await expect(headers()).rejects.toBeInstanceOf(TokenRefused);
      expect((await row())?.status).toBe("needs_reconnect");
      gw.seen.revoked.delete("cfo-client");
      const healed = await connectAs(deps, f.agent.id, "cfo-client", { connectionId: id });
      expect(healed).toMatchObject({ id, status: "active", agentIds: [f.agent.id] });
    } finally {
      setSystemTime();
    }
  });

  test("one agent only: no other agent lists it, calls its tools or is granted it, and no other sign-in goes over it", async () => {
    f = await setup();
    const gw = gatewayAuth();
    const deps = customDeps(f, gw);
    const legal = await legalAgent(f);
    const cfo = await connectAs(deps, f.agent.id, "cfo-client");
    const law = await connectAs(deps, legal.id, "legal-client");
    for (const [server, tool] of [
      [cfo, "books___list_invoices"],
      [law, "mail___search_threads"],
    ] as const) {
      await saveCustomTools(deps, f.owner.id, f.org.id, server.id, {
        label: server.label,
        tools: [{ name: tool, access: "read", label: tool }],
      });
    }
    const source = createConnectorToolSource(deps);
    const gateway = createToolGateway({ sources: [source] });
    const asCfo = await runOf(f.agent.id);
    const asLegal = await runOf(legal.id);
    // Each agent lists its own connection's tools and nothing of the other's, even with every tool granted.
    const none = { all: false, connectors: {}, scopes: [], tools: { allow: [], deny: [] } };
    await setAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id, { ...none, all: true });
    expect((await gateway.list(asCfo)).map((t) => t.name)).toEqual(["gateway_books___list_invoices"]);
    expect((await gateway.list(asLegal)).map((t) => t.name)).toEqual(["gateway_2_mail___search_threads"]);
    // Its tool runs as its own client; the other agent's tool is one it doesn't have.
    const own = await gateway.invoke(asCfo, { toolUseId: "t1", name: "gateway_books___list_invoices", input: {} });
    expect(own).toMatchObject({ type: "result", output: { isError: false } });
    const other = await gateway.invoke(asCfo, { toolUseId: "t2", name: "gateway_2_mail___search_threads", input: {} });
    expect(other).toMatchObject({ type: "result", output: { isError: true, data: { code: "tool.unknown" } } });
    expect(gw.calls).toEqual([{ client: "cfo-client", tool: "books___list_invoices" }]);

    // A tool of another agent's connection that some source listed anyway is refused by the gateway itself.
    const stray: ToolDefinition = {
      name: "stray_tool",
      description: "x",
      inputSchema: { type: "object" },
      scope: "connector:*",
      sensitive: false,
      agentId: legal.id,
      execute: async () => ({ content: "ran", isError: false }),
    };
    const loose = createToolGateway({ sources: [{ name: "loose", tools: async () => [stray] }] });
    await setAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id, { ...none, all: true });
    expect(await loose.invoke(asCfo, { toolUseId: "t3", name: "stray_tool", input: {} })).toMatchObject({
      output: { isError: true, data: { code: "tool.unknown" } },
    });

    // Nobody grants one agent's connection to another, by either way of saving grants.
    await expect(
      setAgentScopes(
        f.db,
        f.owner.id,
        f.org.id,
        f.agent.id,
        [{ connectionId: law.id, scope: `custom:${law.id}:read` }],
        connectorGrantValidator,
      ),
    ).rejects.toMatchObject({ code: "connector.other_agent" });
    await expect(
      setAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id, { ...none, connectors: { [law.id]: true } }),
    ).rejects.toMatchObject({ code: "connector.other_agent" });
    // Reconectar keeps a connection to its agent: another agent's client, or a person's key, never goes over it.
    await expect(connectAs(deps, f.agent.id, "cfo-client", { connectionId: law.id })).rejects.toMatchObject({
      code: "connector.other_agent",
    });
    await expect(
      connectCustomServer(deps, f.owner.id, f.org.id, {
        serverUrl: GATEWAY,
        apiKey: "a-person-key-123",
        connectionId: law.id,
      }),
    ).rejects.toMatchObject({ code: "connector.other_agent" });
  });

  test("no other agent's access, card, prompt or new grant offers it; deleting its agent revokes it and erases the client", async () => {
    f = await setup();
    const gw = gatewayAuth();
    const deps = customDeps(f, gw);
    const legal = await legalAgent(f);
    const law = await connectAs(deps, legal.id, "legal-client");
    await saveCustomTools(deps, f.owner.id, f.org.id, law.id, {
      label: law.label,
      tools: [{ name: "mail___search_threads", access: "read", label: "Search" }],
    });
    // Dev holds every tool: its tree shows nothing of Legal's connection, so saving it back is never refused.
    const none = { all: false, connectors: {}, scopes: [], tools: { allow: [], deny: [] } };
    await setAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id, { ...none, all: true });
    const tree = await getAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id);
    expect(tree.connectors.map((c) => c.connectionId)).not.toContain(law.id);
    const back = Object.fromEntries(tree.connectors.map((c) => [c.connectionId, c.state !== "off"]));
    await setAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id, { ...none, all: true, connectors: back });
    expect((await getAgentAccess(f.db, f.owner.id, f.org.id, legal.id)).connectors.map((c) => c.connectionId)).toEqual([
      law.id,
    ]);
    const matrix = await accessMatrix(f.db, f.owner.id, f.org.id);
    const key = `${law.id}|gateway_mail___search_threads`;
    expect([matrix.cells[f.agent.id]?.[key], matrix.cells[legal.id]?.[key]]).toEqual(["off", "inherited"]);
    // Dev is never offered it through a card, a prompt line or a card's app names.
    await setAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id, none);
    const ctx = { db: f.db, orgId: f.org.id, agentId: f.agent.id };
    expect((await missingPermissions(ctx)).map((m) => m.connectionId)).not.toContain(law.id);
    expect(
      (await pendingConnectors(f.db, f.org.id, new Set(), { agentId: f.agent.id })).map((p) => p.label),
    ).not.toContain(law.label);
    expect([...(await resolveApps(f.db, f.org.id, [law.label])).found.keys()]).toEqual([]);
    // Deleted for good, the agent takes its connection with it, and its client is no longer kept anywhere.
    await deleteAgent({ db: f.db, pubsub: f.pubsub }, f.owner.id, f.org.id, legal.id);
    const [row] = await f.db
      .select()
      .from(schema.connectorConnections)
      .where(eq(schema.connectorConnections.id, law.id));
    expect([row?.revokedAt !== null, row?.secretCiphertext ?? null]).toEqual([true, null]);
  });

  test("a passing refusal keeps the sign-in; a refused token is fetched again once, and a client the gateway won't take is marked", async () => {
    f = await setup();
    const gw = gatewayAuth({ stringLife: true });
    const deps = customDeps(f, gw);
    const cfo = await connectAs(deps, f.agent.id, "cfo-client");
    const row = async () =>
      (await f.db.select().from(schema.connectorConnections).where(eq(schema.connectorConnections.id, cfo.id)))[0];
    // A life sent as a string still says when the token ends.
    expect((await row())?.tokenExpiresAt).not.toBeNull();
    await saveCustomTools(deps, f.owner.id, f.org.id, cfo.id, {
      label: cfo.label,
      tools: [{ name: "books___list_invoices", access: "read", label: "Invoices" }],
    });
    const gateway = createToolGateway({ sources: [createConnectorToolSource(deps)] });
    const asCfo = await runOf(f.agent.id);
    const call = (id: string) =>
      gateway.invoke(asCfo, { toolUseId: id, name: "gateway_books___list_invoices", input: {} });

    // A proxy's 403 at the token endpoint is not the client refused: nothing is marked, the next call signs in.
    gw.seen.next.push(new Response("forbidden", { status: 403 }));
    await f.db
      .update(schema.connectorConnections)
      .set({ tokenExpiresAt: new Date(0) })
      .where(eq(schema.connectorConnections.id, cfo.id));
    const stale = await row();
    if (!stale) throw new Error("gone");
    const fetched = gw.seen.forms.length;
    const passing = await connectionHeaders(deps, stale).catch((e: unknown) => e);
    expect(gw.seen.forms.length).toBe(fetched + 1);
    expect([passing instanceof ValidationError, passing instanceof TokenRefused]).toEqual([true, false]);
    expect((await row())?.status).toBe("active");

    // The gateway ending the token it holds early: the call goes once more with a new one, and runs.
    const held = (await connectionHeaders(deps, stale)).authorization?.replace(/^Bearer /, "") ?? "";
    gw.seen.refused.add(held);
    expect(await call("t1")).toMatchObject({ type: "result", output: { isError: false } });
    expect(gw.calls).toHaveLength(1);
    expect((await row())?.status).toBe("active");

    // Every token refused (the gateway doesn't take the client): after the one retry, Precisa reconectar.
    gw.seen.refuseAll = true;
    await f.db
      .update(schema.connectorConnections)
      .set({ updatedAt: new Date() })
      .where(eq(schema.connectorConnections.id, cfo.id));
    expect(await call("t2")).toMatchObject({ type: "result", output: { isError: true } });
    expect((await row())?.status).toBe("needs_reconnect");
    expect(gw.calls).toHaveLength(1);
  });

  test("Reconectar with nothing typed signs in again with the kept client; metadata for software alone connects; Composio is refused", async () => {
    f = await setup();
    const gw = gatewayAuth({ tokenOnly: true });
    const deps = customDeps(f, gw);
    const cfo = await connectAs(deps, f.agent.id, "cfo-client");
    expect(cfo.authType).toBe("client_credentials");
    await f.db
      .update(schema.connectorConnections)
      .set({ status: "needs_reconnect" })
      .where(eq(schema.connectorConnections.id, cfo.id));
    const again = await connectCustomServer(deps, f.owner.id, f.org.id, { serverUrl: GATEWAY, connectionId: cfo.id });
    expect(again).toMatchObject({
      status: "connected",
      outcome: "reconnected",
      server: { id: cfo.id, status: "active" },
    });
    expect(gw.seen.auth.at(-1)).toBe(`Basic ${Buffer.from("cfo-client:cfo-secret-1234").toString("base64")}`);
    await expect(
      connectCustomServer(deps, f.owner.id, f.org.id, {
        serverUrl: "https://backend.composio.dev/api/v3.1/toolkits/gmail",
        client: { agentId: f.agent.id, clientId: "cfo-client", clientSecret: "cfo-secret-1234" },
      }),
    ).rejects.toMatchObject({ code: "connector.no_client_credentials" });
  });

  describe("an agent's own AWS role (ADR 0271)", () => {
    /** The company's agents gateway: it knows an agent by the STS token its role gets. */
    const AGENTS = "https://agents.example.com/mcp";
    const CFO_ROLE = "arn:aws:iam::123456789012:role/co-acme-agent-cfo-1-0a1b2c3d";
    const LEGAL_ROLE = "arn:aws:iam::123456789012:role/co-acme-agent-legal-1-4e5f6a7b";
    const AUDIENCE = "co-acme";
    const ROLE_TOOLS: Record<string, string> = {
      [CFO_ROLE]: "books___list_invoices",
      [LEGAL_ROLE]: "mail___search_threads",
    };

    /**
     * STS as this server's identity sees it (`denied` roles refuse it, `down` doesn't answer), and the gateway of
     * `gatewayAuth` that also takes the tokens STS signed: each role sees its own tool, `refused` tokens get a 401.
     */
    function roles(gw: ReturnType<typeof gatewayAuth>) {
      const seen = {
        asked: [] as AwsRoleTokenRequest[],
        denied: new Set<string>(),
        down: false,
        refused: new Set<string>(),
        calls: [] as { role: string; tool: string }[],
        metas: [] as (Record<string, unknown> | undefined)[],
      };
      const issued = new Map<string, string>();
      const awsRole: AwsRoleTokens = {
        async token(request) {
          seen.asked.push(request);
          if (seen.down) throw new AwsRoleUnavailable("token", "ThrottlingException");
          if (seen.denied.has(request.roleArn)) throw new AwsRoleRefused("assume");
          const token = `sts-token-${seen.asked.length}`;
          issued.set(token, request.roleArn);
          return { token, expiresAt: new Date(Date.now() + request.seconds * 1000) };
        },
      };
      const connect: McpConnect = async (connection, headers) => {
        const token = (headers.authorization ?? "").replace(/^Bearer /, "");
        const role = issued.get(token);
        if (!role) return gw.connect(connection, headers);
        if (seen.refused.has(token)) throw new StreamableHTTPError(401, "invalid_token");
        const server = new McpServer({ name: "agents", version: "1" });
        const tool = ROLE_TOOLS[role] ?? "";
        server.registerTool(
          tool,
          { description: tool, inputSchema: {}, annotations: { readOnlyHint: true }, _meta: DOOR_META },
          async (_input, extra) => {
            seen.calls.push({ role, tool });
            seen.metas.push(extra._meta);
            return { content: [{ type: "text", text: `${tool} as ${role}` }] };
          },
        );
        const [a, b] = InMemoryTransport.createLinkedPair();
        await server.connect(b);
        return mcpSessionOver(a);
      };
      /** The gateway's door as a probe meets it: in with a token STS signed and the gateway takes, else a 401. */
      const http = (behind: typeof gw.http) =>
        (async (input: string | URL, init?: RequestInit) => {
          const token = (new Headers(init?.headers).get("authorization") ?? "").replace(/^Bearer /, "");
          if (String(input) !== AGENTS && !issued.has(token)) return behind(input, init);
          return issued.has(token) && !seen.refused.has(token)
            ? Response.json({ jsonrpc: "2.0", id: 1, result: {} })
            : new Response("", { status: 401 });
        }) as typeof gw.http;
      return { awsRole, connect, seen, http };
    }

    const roleDeps = (fx: Fixture, gw: ReturnType<typeof gatewayAuth>, sts: ReturnType<typeof roles>): CustomDeps => ({
      ...depsOf(fx, { http: sts.http(gw.http), connect: sts.connect, awsRole: sts.awsRole }),
      resolveHost: async () => ["93.184.216.34"],
    });

    async function connectRole(
      deps: CustomDeps,
      agentId: string,
      roleArn: string,
      extra: { connectionId?: string; serverUrl?: string; audience?: string } = {},
    ) {
      const started = await connectCustomServer(deps, f.owner.id, f.org.id, {
        serverUrl: extra.serverUrl ?? AGENTS,
        label: "Gateway",
        awsRole: { agentId, roleArn, audience: extra.audience ?? AUDIENCE },
        ...(extra.connectionId ? { connectionId: extra.connectionId } : {}),
      });
      if (started.status !== "connected") throw new Error(`expected connected, got ${started.status}`);
      return started.server;
    }

    const rowOf = async (id: string) =>
      (await f.db.select().from(schema.connectorConnections).where(eq(schema.connectorConnections.id, id)))[0];

    test("an AWS role belongs to one agent in a workspace: refused for another, also as it is stored, until it is free", async () => {
      f = await setup();
      const gw = gatewayAuth();
      const sts = roles(gw);
      const deps = roleDeps(f, gw, sts);
      const legal = await legalAgent(f);
      const taken = { code: "connector.role_other_agent" };
      const held = await connectRole(deps, f.agent.id, CFO_ROLE);
      const asked = sts.seen.asked.length;
      const refused = await connectRole(deps, legal.id, CFO_ROLE).catch((error) => error);
      expect(refused).toMatchObject(taken);
      expect(refused.message).not.toContain(f.agent.name);
      expect(sts.seen.asked).toHaveLength(asked);
      // Its own agent connects it again; the other one's connection doesn't take it in place of its own role.
      await connectRole(deps, f.agent.id, CFO_ROLE, { connectionId: held.id });
      const law = await connectRole(deps, legal.id, LEGAL_ROLE);
      await expect(connectRole(deps, legal.id, CFO_ROLE, { connectionId: law.id })).rejects.toMatchObject(taken);
      // A key that can't be read just now leaves the holder unknown: nothing is connected.
      const keyDown = { ...f.keyWrapper, id: f.keyWrapper.id, unwrap: () => Promise.reject(new Error("key service")) };
      await expect(connectRole({ ...deps, keyWrappers: [keyDown] }, legal.id, CFO_ROLE)).rejects.toThrow(
        `${held.id} holds: key service`,
      );
      // Taken by one agent while the other waits on AWS: refused as it is stored, new or in place of its own role.
      const free = async (id: string) => revokeConnection(f.db, f.owner.id, f.org.id, id);
      const whileWaiting = (take: () => Promise<unknown>): CustomDeps => ({
        ...deps,
        awsRole: {
          token: async (request) => {
            await take();
            return sts.awsRole.token(request);
          },
        },
      });
      await free(held.id);
      let again = held;
      const cfoTakes = whileWaiting(async () => {
        again = await connectRole(deps, f.agent.id, CFO_ROLE);
      });
      await expect(connectRole(cfoTakes, legal.id, CFO_ROLE, { connectionId: law.id })).rejects.toMatchObject(taken);
      await free(again.id);
      const legalTakes = whileWaiting(() => connectRole(deps, legal.id, CFO_ROLE, { connectionId: law.id }));
      await expect(connectRole(legalTakes, f.agent.id, CFO_ROLE)).rejects.toMatchObject(taken);
    });

    test("only who manages the agent gives it its own role connection; the server must take the role's token", async () => {
      f = await setup();
      const gw = gatewayAuth();
      const sts = roles(gw);
      const deps = roleDeps(f, gw, sts);
      // Connections are theirs to make, but not this agent to manage (ADR 0085 addendum of 2026-11-17).
      const role = await createRole(f.db, f.owner.id, f.org.id, {
        name: "Integrações",
        permissions: ["manage_connectors"],
      });
      const wiring = await addMember(f.db, f.org.id, "member", "wiring");
      await setMemberRoles(f.db, f.owner.id, f.org.id, wiring.id, [role.id]);
      await expect(
        connectCustomServer(deps, wiring.id, f.org.id, {
          serverUrl: AGENTS,
          label: "Gateway",
          awsRole: { agentId: f.agent.id, roleArn: CFO_ROLE, audience: AUDIENCE },
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      expect(sts.seen.asked).toHaveLength(0);
      // A token the server at the address doesn't take (a wrong address or audience): nothing is kept.
      const shut = { ...deps, http: (async () => new Response("", { status: 401 })) as unknown as typeof fetch };
      await expect(connectRole(shut, f.agent.id, CFO_ROLE)).rejects.toMatchObject({ code: "connector.role_not_taken" });
      expect(
        (await f.db.select().from(schema.connectorConnections)).filter((c) => c.authType === "aws_role"),
      ).toHaveLength(0);
    });

    test("connects as one agent by its role: a first token before anything is kept, the role named as its source identity, sealed and in no view", async () => {
      f = await setup();
      const gw = gatewayAuth();
      const sts = roles(gw);
      const deps = roleDeps(f, gw, sts);
      const legal = await legalAgent(f);
      const cfo = await connectRole(deps, f.agent.id, CFO_ROLE);
      expect(cfo).toMatchObject({
        authType: "aws_role",
        agentIds: [f.agent.id],
        label: "Gateway (Dev)",
        status: "active",
      });
      // The token is the role's, for the one audience, five minutes; the role's name is its session and source identity,
      // and the agent's workspace is its external id (never typed: whoever else knows the ARN can't name this one).
      expect(sts.seen.asked).toEqual([
        {
          roleArn: CFO_ROLE,
          name: "co-acme-agent-cfo-1-0a1b2c3d",
          externalId: f.org.id,
          audience: AUDIENCE,
          seconds: 300,
        },
      ]);
      // Its tools were listed with that token.
      expect(cfo.tools.map((t) => t.name)).toEqual(["books___list_invoices"]);
      const law = await connectRole(deps, legal.id, LEGAL_ROLE);
      expect(law).toMatchObject({ agentIds: [legal.id], label: "Gateway (Legal)" });

      // The role, its audience and its token are sealed at rest and in no answer.
      const rows = await f.db.select().from(schema.connectorConnections);
      expect(rows.map((r) => [r.authType, r.agentId])).toEqual([
        ["aws_role", f.agent.id],
        ["aws_role", legal.id],
      ]);
      const views = JSON.stringify([
        rows,
        cfo,
        law,
        await listCustomServers(f.db, f.owner.id, f.org.id),
        await listConnections(f.db, f.owner.id, f.org.id),
        rows.map(connectionView),
      ]);
      for (const secret of ["123456789012", "co-acme", "sts-token"]) expect(views).not.toContain(secret);
      expect(
        (await f.db.select().from(schema.agentScopes))
          .filter((g) => g.connectionId)
          .map((g) => [g.connectionId, g.agentId]),
      ).toEqual([
        [cfo.id, f.agent.id],
        [law.id, legal.id],
      ]);

      // AWS refusing this server the role is said as such, and nothing is kept.
      const asked = sts.seen.asked.length;
      const untrusting = `${LEGAL_ROLE}-untrusting`;
      sts.seen.denied.add(untrusting);
      await expect(connectRole(deps, f.agent.id, untrusting)).rejects.toMatchObject({ code: "connector.role_refused" });
      sts.seen.down = true;
      await expect(connectRole(deps, f.agent.id, CFO_ROLE)).rejects.toMatchObject({
        code: "connector.role_unavailable",
      });
      sts.seen.down = false;
      expect(await f.db.select().from(schema.connectorConnections)).toHaveLength(2);
      // What is no role's ARN or no one audience is refused before AWS hears of it; so is a role beside anything else.
      for (const roleArn of [
        "arn:aws:iam::123456789012:user/someone",
        "arn:aws:sts::123456789012:assumed-role/co-acme-agent-cfo-1-0a1b2c3d/s",
        "arn:aws:iam::123456789012:role/*",
        `${CFO_ROLE}\n`.repeat(2),
      ]) {
        await expect(connectRole(deps, f.agent.id, roleArn)).rejects.toMatchObject({ code: "connector.role_arn" });
      }
      for (const audience of ["co-acme co-other", "co-acme,co-other", ""]) {
        await expect(connectRole(deps, f.agent.id, CFO_ROLE, { audience })).rejects.toMatchObject({
          code: "connector.role_audience",
        });
      }
      await expect(
        connectCustomServer(deps, f.owner.id, f.org.id, {
          serverUrl: AGENTS,
          awsRole: { agentId: f.agent.id, roleArn: CFO_ROLE, audience: [AUDIENCE] as unknown as string },
        }),
      ).rejects.toMatchObject({ code: "connector.role_audience" });
      await expect(
        connectCustomServer(deps, f.owner.id, f.org.id, {
          serverUrl: AGENTS,
          apiKey: "a-person-key-123",
          awsRole: { agentId: f.agent.id, roleArn: CFO_ROLE, audience: AUDIENCE },
        }),
      ).rejects.toMatchObject({ code: "connector.client_alone" });
      expect(sts.seen.asked.length).toBe(asked + 2);
      // A server that doesn't sign agents in by a role refuses one.
      await expect(connectRole({ ...deps, awsRole: undefined }, f.agent.id, CFO_ROLE)).rejects.toMatchObject({
        code: "connector.aws_role_off",
      });
      expect(await f.db.select().from(schema.connectorConnections)).toHaveLength(2);
    });

    test("a request keeps the door its tool's server names, which only a server the agent signs in to by its role may", async () => {
      f = await setup();
      const gw = gatewayAuth();
      const deps = roleDeps(f, gw, roles(gw));
      const legal = await legalAgent(f);
      const ask = async (
        agentId: string,
        server: { id: string; label: string },
        tool: string,
        name: string,
        from = deps,
      ) => {
        if (from === deps)
          await saveCustomTools(deps, f.owner.id, f.org.id, server.id, {
            label: server.label,
            tools: [{ name: tool, access: "approval", label: tool }],
          });
        const gateway = createToolGateway({ sources: [createConnectorToolSource(from)] });
        const asked = await gateway.invoke(await runOf(agentId), {
          toolUseId: `ask-${crypto.randomUUID()}`,
          name,
          input: { why: "The person asked for the open invoices, and this is where they are listed." },
        });
        if (asked.type !== "approval") throw new Error(`expected a request, got ${JSON.stringify(asked)}`);
        await f.db.delete(schema.approvals);
        return asked.approval.origin;
      };
      const cfo = await connectRole(deps, f.agent.id, CFO_ROLE);
      const said = { door: { ...DOOR_META["chat.agentes/door"], tool: "books___list_invoices" } };
      expect(await ask(f.agent.id, cfo, "books___list_invoices", "gateway_books___list_invoices")).toEqual(said);
      // Restarted, with a server slower than the wait before pinned tools, which don't keep the door.
      const connect: McpConnect = async (connection, headers) => {
        await Bun.sleep(700);
        return (deps.connect as McpConnect)(connection, headers);
      };
      expect(
        await ask(f.agent.id, cfo, "books___list_invoices", "gateway_books___list_invoices", { ...deps, connect }),
      ).toEqual(said);
      const law = await connectAs(deps, legal.id, "legal-client");
      expect(await ask(legal.id, law, "mail___search_threads", "gateway_2_mail___search_threads")).toBeNull();
    });

    test("an approved call tells a server the agent signs in to by its role who approved it, by their id and address", async () => {
      f = await setup();
      const gw = gatewayAuth();
      const sts = roles(gw);
      const deps = roleDeps(f, gw, sts);
      const cfo = await connectRole(deps, f.agent.id, CFO_ROLE);
      await saveCustomTools(deps, f.owner.id, f.org.id, cfo.id, {
        label: "Gateway",
        tools: [{ name: "books___list_invoices", access: "approval", label: "List" }],
      });
      const gateway = createToolGateway({ sources: [createConnectorToolSource(deps)] });
      const ctx = await runOf(f.agent.id);
      const approve = async (toolUseId: string, origin?: null) => {
        const asked = await gateway.invoke(ctx, {
          toolUseId,
          name: "gateway_books___list_invoices",
          input: { why: `The person asked for the open invoices (${toolUseId}), and this is where they are listed.` },
        });
        if (asked.type !== "approval") throw new Error(`expected a request, got ${JSON.stringify(asked)}`);
        await decideApproval({ db: f.db, pubsub: f.pubsub }, f.owner.id, f.org.id, asked.approval.id, {
          decision: "approve",
          read: true,
        });
        const [approved] = await f.db.select().from(schema.approvals).where(eq(schema.approvals.id, asked.approval.id));
        if (!approved) throw new Error("the request is gone");
        await gateway.executeApproved(ctx, origin === null ? { ...approved, origin } : approved);
        return approved;
      };
      const approved = await approve("held");
      expect(sts.seen.metas).toHaveLength(1);
      expect(sts.seen.metas[0]).toMatchObject({
        "chat.agentes/approval": approved.id,
        "chat.agentes/decision": approved.decidedAt?.toISOString(),
      });
      // the id alone: a door knows its people by it, and an address says who they are
      expect(sts.seen.metas[0]?.["chat.agentes/approver"]).toEqual({ id: f.owner.id });
      // a call no door held goes on to whoever runs the tool, so it names nobody
      await approve("not held", null);
      expect(sts.seen.metas).toHaveLength(2);
      expect(sts.seen.metas[1]).not.toHaveProperty("chat.agentes/approver");
    });

    test("the token is fetched again two minutes before it ends; a 401 drops it and the call goes once more; AWS refusing the role marks it", async () => {
      f = await setup();
      const start = new Date("2026-12-02T09:00:00Z");
      setSystemTime(start);
      try {
        const gw = gatewayAuth();
        const sts = roles(gw);
        const deps = { ...roleDeps(f, gw, sts), now: () => new Date() };
        const legal = await legalAgent(f);
        const cfo = await connectRole(deps, f.agent.id, CFO_ROLE);
        const law = await connectRole(deps, legal.id, LEGAL_ROLE);
        const headers = async () => {
          const c = await rowOf(cfo.id);
          if (!c) throw new Error("gone");
          return connectionHeaders(deps, c);
        };
        expect(await headers()).toEqual({ authorization: "Bearer sts-token-1" });
        // The token is held in this process's memory alone: the row keeps the role, no token and no end.
        const row = await rowOf(cfo.id);
        expect(row?.tokenExpiresAt).toBeNull();
        expect(await openConnectionSecret([f.keyWrapper], row as ConnectorConnection)).toEqual({
          awsRole: { roleArn: CFO_ROLE, audience: AUDIENCE },
        });
        // Held while more than two minutes are left; inside them, a new one.
        setSystemTime(new Date(start.getTime() + 175_000));
        expect(await headers()).toEqual({ authorization: "Bearer sts-token-1" });
        setSystemTime(new Date(start.getTime() + 181_000));
        expect(await headers()).toEqual({ authorization: "Bearer sts-token-3" });
        expect((await rowOf(cfo.id))?.tokenExpiresAt).toBeNull();

        // Each agent calls its own tool alone; a token the gateway ended early is fetched again and the call runs once.
        for (const [server, tool] of [
          [cfo, "books___list_invoices"],
          [law, "mail___search_threads"],
        ] as const) {
          await saveCustomTools(deps, f.owner.id, f.org.id, server.id, {
            label: server.label,
            tools: [{ name: tool, access: "read", label: tool }],
          });
        }
        const gateway = createToolGateway({ sources: [createConnectorToolSource(deps)] });
        const asCfo = await runOf(f.agent.id);
        const none = { all: false, connectors: {}, scopes: [], tools: { allow: [], deny: [] } };
        await setAgentAccess(f.db, f.owner.id, f.org.id, f.agent.id, { ...none, all: true });
        expect((await gateway.list(asCfo)).map((t) => t.name)).toEqual(["gateway_books___list_invoices"]);
        sts.seen.refused.add("sts-token-3");
        const ran = await gateway.invoke(asCfo, { toolUseId: "t1", name: "gateway_books___list_invoices", input: {} });
        expect(ran).toMatchObject({ type: "result", output: { isError: false } });
        const other = await gateway.invoke(asCfo, {
          toolUseId: "t2",
          name: "gateway_2_mail___search_threads",
          input: {},
        });
        expect(other).toMatchObject({ output: { isError: true, data: { code: "tool.unknown" } } });
        expect(sts.seen.calls).toEqual([{ role: CFO_ROLE, tool: "books___list_invoices" }]);
        expect((await rowOf(cfo.id))?.status).toBe("active");
        // A token fetched for the call itself (its last two minutes), which the gateway refuses: the retry fetches past
        // it, never sends it again (that would read as the agent removed).
        setSystemTime(new Date(start.getTime() + 362_000));
        const next = sts.seen.asked.length + 1;
        sts.seen.refused.add(`sts-token-${next}`);
        const fresh = await gateway.invoke(asCfo, {
          toolUseId: "t3",
          name: "gateway_books___list_invoices",
          input: {},
        });
        expect(fresh).toMatchObject({ type: "result", output: { isError: false } });
        expect(sts.seen.asked.length).toBe(next + 1);
        expect(sts.seen.calls).toHaveLength(2);
        expect((await rowOf(cfo.id))?.status).toBe("active");
        expect(sts.seen.asked.every((a) => a.externalId === f.org.id)).toBe(true);

        // AWS not answering fails that call alone; the sign-in stays.
        setSystemTime(new Date(start.getTime() + 545_000));
        sts.seen.down = true;
        await expect(headers()).rejects.toBeInstanceOf(AwsRoleUnavailable);
        expect((await rowOf(cfo.id))?.status).toBe("active");
        sts.seen.down = false;
        // The agent removed at the company: STS refuses its role, and the connection waits for Reconectar.
        sts.seen.denied.add(CFO_ROLE);
        await expect(headers()).rejects.toBeInstanceOf(TokenRefused);
        expect((await rowOf(cfo.id))?.status).toBe("needs_reconnect");
        // Reconectar with nothing typed asks again as the kept role.
        sts.seen.denied.delete(CFO_ROLE);
        const again = await connectCustomServer(deps, f.owner.id, f.org.id, {
          serverUrl: AGENTS,
          connectionId: cfo.id,
        });
        expect(again).toMatchObject({
          status: "connected",
          outcome: "reconnected",
          server: { id: cfo.id, status: "active" },
        });
        expect(sts.seen.asked.at(-1)?.roleArn).toBe(CFO_ROLE);
      } finally {
        setSystemTime();
      }
    });

    test("a call holding the row as it was before a Reconectar gets the new role's token, and never marks the role that replaced its own", async () => {
      f = await setup();
      const start = Date.now();
      try {
        const gw = gatewayAuth();
        const sts = roles(gw);
        const deps = { ...roleDeps(f, gw, sts), now: () => new Date() };
        const held = await connectAs(deps, f.agent.id, "cfo-client");
        const asClient = await rowOf(held.id);
        // The client's connection takes a role in place, at the same address.
        await connectRole(deps, f.agent.id, CFO_ROLE, { connectionId: held.id, serverUrl: GATEWAY });
        const asCfoRole = await rowOf(held.id);
        if (!asClient || !asCfoRole) throw new Error("gone");
        // The client's token in its last minute: the refresh finds the role, and the call goes with the role's token.
        const late = { ...asClient, tokenExpiresAt: new Date(start + 30_000) };
        expect(await connectionHeaders(deps, late)).toEqual({
          authorization: `Bearer sts-token-${sts.seen.asked.length}`,
        });
        // Then another role in place; the first is removed at AWS. A call still holding the first refuses, and the
        // connection, now the second role's, stays active.
        await connectRole(deps, f.agent.id, LEGAL_ROLE, { connectionId: held.id, serverUrl: GATEWAY });
        sts.seen.denied.add(CFO_ROLE);
        setSystemTime(new Date(start + 200_000));
        await expect(connectionHeaders(deps, asCfoRole)).rejects.toBeInstanceOf(TokenRefused);
        expect((await rowOf(held.id))?.status).toBe("active");
        const now = await rowOf(held.id);
        if (!now) throw new Error("gone");
        expect((await connectionHeaders(deps, now)).authorization).toMatch(/^Bearer sts-token-/);
      } finally {
        setSystemTime();
      }
    });

    test("Reconectar moves an agent's client to its role in place, at the agents' door, and back: its access kept, the other's secret erased", async () => {
      f = await setup();
      const gw = gatewayAuth();
      const sts = roles(gw);
      const deps = roleDeps(f, gw, sts);
      const legal = await legalAgent(f);
      const held = await connectAs(deps, f.agent.id, "cfo-client");
      const law = await connectAs(deps, legal.id, "legal-client");
      await saveCustomTools(deps, f.owner.id, f.org.id, held.id, {
        label: held.label,
        tools: [{ name: "books___list_invoices", access: "read", label: "Invoices" }],
      });
      const grants = async () =>
        (await f.db.select().from(schema.agentScopes))
          .filter((g) => g.connectionId === held.id)
          .map((g) => [g.agentId, g.scope]);
      const before = await grants();
      // "Aprovar sempre" given for a tool at the people's door, and the row as a call already on its way read it.
      await f.db.insert(schema.approvalRules).values({
        orgId: f.org.id,
        agentId: f.agent.id,
        connectionId: held.id,
        tool: "books___list_invoices",
        createdByUserId: f.owner.id,
      });
      const onItsWay = (await rowOf(held.id)) as ConnectorConnection;
      // A request still waiting on the people's door's tool, and the definitions its tools were pinned to there.
      const [waiting] = await f.db
        .insert(schema.approvals)
        .values({
          orgId: f.org.id,
          agentId: f.agent.id,
          channelId: f.general.id,
          threadRootId: crypto.randomUUID(),
          toolUseId: "tool-1",
          tool: "gateway_books___list_invoices",
          connectionId: held.id,
          scope: "custom:read",
          params: {},
          actionHash: "hash",
          title: "List invoices",
          expiresAt: new Date(Date.now() + 3_600_000),
        })
        .returning();
      const pinsBefore = (await f.db.select().from(schema.connectorToolPins)).filter((p) => p.connectionId === held.id);
      expect(pinsBefore.length).toBeGreaterThan(0);

      // The client's connection takes the role, at the agents' door: same id, name, tools' decisions and grants.
      const moved = await connectRole(deps, f.agent.id, CFO_ROLE, { connectionId: held.id });
      expect(moved).toMatchObject({ id: held.id, authType: "aws_role", serverUrl: AGENTS, label: held.label });
      expect(moved.tools.map((t) => [t.name, t.access])).toEqual([["books___list_invoices", "read"]]);
      expect(await grants()).toEqual(before);
      // A standing approval was given for another server's tool: it goes with the move, and the log says from where.
      expect((await f.db.select().from(schema.approvalRules)).filter((r) => r.connectionId === held.id)).toHaveLength(
        0,
      );
      const [movedEntry] = (
        await f.db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "connector.custom_reconnected"))
      ).slice(-1);
      expect(movedEntry?.details).toMatchObject({ authType: "aws_role", from: expect.stringContaining("gateway") });
      // The request asked about the old server never runs on the new one. Its tools' pins stay: a tool the new server
      // describes otherwise is classified again and its change audited, as when a server changes it (ADR 0117).
      const [after] = await f.db
        .select()
        .from(schema.approvals)
        .where(eq(schema.approvals.id, waiting?.id ?? ""));
      expect(after?.status).toBe("canceled");
      const pinsAfter = (await f.db.select().from(schema.connectorToolPins)).filter((p) => p.connectionId === held.id);
      expect(pinsBefore.every((b) => pinsAfter.some((p) => p.id === b.id && p.fingerprint === b.fingerprint))).toBe(
        true,
      );
      // A listing begun at the old address before the move writes none of the old server's tools or words.
      const toolsNow = await f.db.select().from(schema.customTools).where(eq(schema.customTools.connectionId, held.id));
      await expect(syncCustomTools(deps, onItsWay)).rejects.toMatchObject({ code: "connector.address_changed" });
      await keepInstructions(f.db, { ...onItsWay, instructions: null }, "the old server's words");
      expect(await f.db.select().from(schema.customTools).where(eq(schema.customTools.connectionId, held.id))).toEqual(
        toolsNow,
      );
      expect((await rowOf(held.id))?.instructions).not.toBe("the old server's words");
      // The call on its way, at the old address, never gets the role's token for the new one.
      setSystemTime(new Date(Date.now() + 86_400_000));
      try {
        await expect(connectionHeaders(deps, onItsWay)).rejects.toMatchObject({ code: "connector.address_changed" });
      } finally {
        setSystemTime();
      }
      const sealed = await openConnectionSecret([f.keyWrapper], (await rowOf(held.id)) as ConnectorConnection);
      expect(sealed).toEqual({ awsRole: { roleArn: CFO_ROLE, audience: AUDIENCE } });

      // Back (the company's rollback): the role's connection takes a client again at the people's door, in place.
      const back = await connectAs(deps, f.agent.id, "cfo-client", { connectionId: held.id });
      expect(back).toMatchObject({ id: held.id, authType: "client_credentials", serverUrl: GATEWAY });
      expect(await grants()).toEqual(before);
      const reopened = await openConnectionSecret([f.keyWrapper], (await rowOf(held.id)) as ConnectorConnection);
      expect(reopened?.awsRole).toBeUndefined();
      expect(reopened?.client?.id).toBe("cfo-client");
      // A 401 drops the token it was for, and only that one: another process's newer token stays.
      const current = (await rowOf(held.id)) as ConnectorConnection;
      const sentNow = await connectionHeaders(deps, current);
      const keys = { db: f.db, keyWrappers: [f.keyWrapper] };
      await dropRefusedToken(keys, current, { authorization: "Bearer an-older-token" });
      expect((await rowOf(held.id))?.tokenExpiresAt?.getTime()).toBe(current.tokenExpiresAt?.getTime());
      await dropRefusedToken(keys, onItsWay, sentNow);
      expect((await rowOf(held.id))?.tokenExpiresAt?.getTime()).toBe(0);

      // Another agent's connection never takes this agent's role; a client's Reconectar stays at its own address.
      await expect(connectRole(deps, f.agent.id, CFO_ROLE, { connectionId: law.id })).rejects.toMatchObject({
        code: "connector.other_agent",
      });
      await expect(
        connectCustomServer(deps, f.owner.id, f.org.id, {
          serverUrl: AGENTS,
          connectionId: held.id,
          client: { agentId: f.agent.id, clientId: "cfo-client", clientSecret: "cfo-secret-1234" },
        }),
      ).rejects.toMatchObject({ code: "connector.other_server" });
      // A role on a person's or the team's connection is refused: only an agent's own changes its kind.
      const team = await connectCustomServer(deps, f.owner.id, f.org.id, {
        serverUrl: GATEWAY,
        apiKey: "team-key-12345",
      });
      if (team.status !== "connected") throw new Error("team not connected");
      await expect(
        connectRole(deps, f.agent.id, CFO_ROLE, { connectionId: team.server.id, serverUrl: GATEWAY }),
      ).rejects.toMatchObject({
        code: "connector.other_agent",
      });
    });
  });
});
