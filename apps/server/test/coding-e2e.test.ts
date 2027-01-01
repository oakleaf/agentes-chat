import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { and, eq, schema } from "@agenteschat/db";
import {
  type AgentQuestion,
  CODING_POLL,
  connectOverHttpWith,
  type McpConnect,
  type MessageView,
  markThreadConfidential,
} from "@agenteschat/engine";
import { serverText } from "@agenteschat/i18n";
import { callTool, connectApp } from "./ai-apps";
import { browser, createTestServer, joinByInvitation, pairComputer, seedOrg, signUp, type TestServer } from "./harness";

setDefaultTimeout(45_000);
let server: TestServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const mcpUrl = "https://coding.example.com/mcp";
const auth = "https://login.example.com";
const threadId = "mcp:launch:demo";
const secondId = "mcp:launch:second";
const ownId = "ana:own-session";
const prUrl = "https://github.com/demo/shop/pull/12";
const couponQuestion = "Why does the coupon matter?";
const explanation = "T3 Code needs a specific discount to reproduce the checkout issue.";
const acknowledgement = "Vou conferir o total do carrinho e testar o ajuste.";
const extraReply = "O desconto vale só para compras acima de R$ 50.";
const supportReply = "Use o botão abaixo para falar com a equipe de suporte.";
const brief = "Fix checkout for coupons and open a PR.";
// The external server's contract is independent of the adapter's chosen tool names.
const T3_ACTIONS = {
  projects: "t3_project_list",
  start: "t3_thread_launch",
  read: "t3_thread_read",
  send: "t3_thread_send",
  stop: "t3_thread_interrupt",
} as const;
const reads = new Set<string>([T3_ACTIONS.projects, T3_ACTIONS.read, "t3_thread_list", "orchestrator_capabilities"]);
const credential = "test-t3-account-token";

/** Real app, login, OAuth client, chat, approval, Tool Gateway, jobs and Postgres. Only the services across the wire are scripted. */
function services(enabled: string[]) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const remote = {
    projects: [
      { id: "store", title: "Shop", repositoryIdentity: { canonicalKey: "github.com/demo/shop" } },
      { id: "admin", title: "Admin" },
    ],
    state: "running",
    settled: false,
    merged: false,
    check: null as string | null,
    down: false,
    listingUnavailable: false,
    failedLaunch: null as "lost" | "rejected" | "missingModel" | null,
    githubDown: false,
    incompleteChecks: false,
    echoToken: false,
    result: "Fixed coupon handling. All tests passed.",
    duringRead: undefined as (() => Promise<void>) | undefined,
    /** What `view: "activity"` answers with, as T3 stores it. */
    activity: [] as Record<string, unknown>[],
    /** The same, of the session the person started in T3 Code by themselves. */
    own: [] as Record<string, unknown>[],
    pullFiles: [] as Record<string, unknown>[],
    merges: [] as unknown[],
    head: "a".repeat(40),
    /** A push that lands right after the checks were read: the branch's next head. */
    pushed: null as string | null,
  };
  const http = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === mcpUrl)
      return new Response(null, {
        status: 401,
        headers: {
          "www-authenticate":
            'Bearer resource_metadata="https://coding.example.com/.well-known/oauth-protected-resource/mcp"',
        },
      });
    if (url.includes("/.well-known/oauth-protected-resource"))
      return Response.json({ resource: mcpUrl, authorization_servers: [auth] });
    if (url === `${auth}/.well-known/oauth-authorization-server`)
      return Response.json({
        issuer: auth,
        authorization_endpoint: `${auth}/authorize`,
        token_endpoint: `${auth}/token`,
        registration_endpoint: `${auth}/register`,
        code_challenge_methods_supported: ["S256"],
      });
    if (url === `${auth}/register`) return Response.json({ client_id: "test-mcp-client" }, { status: 201 });
    if (url === `${auth}/token`) return Response.json({ access_token: credential, expires_in: 3600 });
    if (`${url}/`.startsWith("https://api.github.com/repos/demo/shop/")) {
      if (new Headers(init?.headers).get("authorization") !== "Bearer ghp_test_for_checks")
        return new Response(null, { status: 401 });
      if (remote.githubDown) return new Response(null, { status: 503 });
      if (url.endsWith("/repos/demo/shop"))
        return Response.json({ allow_merge_commit: false, allow_squash_merge: true });
      if (url.includes("/pulls/12/files")) return Response.json(remote.pullFiles);
      if (url.endsWith("/pulls/12/merge")) {
        const body = JSON.parse(String(init?.body));
        // As GitHub does: the merge names a commit, and the branch has to be there still.
        if (body.sha !== remote.head)
          return Response.json(
            { message: "Head branch was modified. Review and try the merge again." },
            { status: 409 },
          );
        remote.merges.push([init?.method, body]);
        remote.merged = true;
        return Response.json({ merged: true });
      }
      if (url.endsWith("/pulls/12"))
        return Response.json({
          state: remote.merged ? "closed" : "open",
          merged: remote.merged,
          head: { sha: remote.head, ref: "fix/coupon" },
          additions: 42,
          deletions: 0,
        });
      if (url.includes("/check-runs"))
        return Response.json({
          total_count: remote.incompleteChecks ? 2 : 1,
          check_runs: [{ conclusion: remote.check }],
        });
      if (url.endsWith("/status")) {
        remote.head = remote.pushed ?? remote.head;
        return Response.json({ total_count: 0, state: "pending" });
      }
    }
    return new Response(null, { status: 404 });
  }) as unknown as typeof fetch;
  const callTool = async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    const ok = (structuredContent: unknown) => ({
      structuredContent,
      content: [{ type: "text", text: "display summary" }],
    });
    if (name === "orchestrator_capabilities") {
      return ok({
        providers: [
          {
            providerInstanceId: "codex",
            driverKind: "codex",
            canRunChildTask: true,
            models: [{ id: "alpha" }, { id: "beta", favorite: true }],
          },
          { providerInstanceId: "other", driverKind: "other", canRunChildTask: false, models: [{ id: "offline" }] },
        ],
      });
    }
    if (name === T3_ACTIONS.projects) {
      if (remote.listingUnavailable) throw new Error("Cannot list /private/checkouts");
      return ok({ projects: remote.projects });
    }
    if (name === "t3_project_clone") return ok({ cwd: args.destinationPath, remoteUrl: args.remoteUrl });
    if (name === "t3_project_create") {
      const project = {
        id: "new-catalog",
        title: String(args.title),
        workspaceRoot: args.workspaceRoot,
        repositoryIdentity: { canonicalKey: "github.com/example/catalog" },
      };
      remote.projects.push(project);
      return ok(project);
    }
    if (name === T3_ACTIONS.start) {
      if (remote.failedLaunch === "lost") throw new Error("Uncertain launch");
      if (remote.failedLaunch === "missingModel" && !args.modelSelection)
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: JSON.stringify({
                _tag: "OrchestratorMcpFailure",
                code: "invalid_request",
                message: "Pass modelSelection: the project has no default model. /private/checkout",
              }),
            },
          ],
        };
      if (remote.failedLaunch === "rejected")
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: 'Invalid parameters for tool \'t3_thread_launch\': Missing key at ["workspaceStrategy"]["baseRef"] /private/checkout',
            },
          ],
        };
      const other = calls.filter((c) => c.name === T3_ACTIONS.start).length > 1;
      return ok({
        threadId: other ? secondId : threadId,
        projectId: args.projectId,
        runId: "run1",
        link: other ? "https://coding.example.com/threads/two" : "https://coding.example.com/threads/one",
      });
    }
    if (args.threadId === secondId) {
      if (name === T3_ACTIONS.read)
        return ok({ thread: { threadId: secondId, status: "running", latestRunId: "run1" }, items: [] });
      if (name === T3_ACTIONS.send) return ok({ threadId: secondId, runId: "run2" });
      throw new Error("Unexpected call on the second task");
    }
    if (name === "t3_thread_list")
      return ok({
        threads: [
          { threadId, projectId: "store", title: "Fix checkout", status: "running", updatedAt: "2026-05-07T09:00:00Z" },
          {
            threadId: ownId,
            projectId: "store",
            title: "Refatorar o login do app",
            status: "completed",
            updatedAt: "2026-05-07T10:00:00Z",
          },
        ].filter((s) => !args.titleContains || s.title.includes(String(args.titleContains))),
      });
    if (args.threadId === ownId && !remote.down) {
      if (name === T3_ACTIONS.send) return ok({ threadId: ownId, runId: "run2" });
      if (args.view === "activity") {
        const items = remote.own.filter((i) => Number(i.position) > Number(args.afterPosition));
        return ok({
          thread: { threadId: ownId, status: "completed", worktreePath: "/home/ana/shop" },
          items,
          nextPosition: items.at(-1)?.position ?? null,
          hasMore: false,
        });
      }
      return ok({
        thread: { threadId: ownId, status: "completed", branch: "login", latestRunId: "run1" },
        items: [{ position: 9, type: "assistant_message", runId: "run1", text: "The login is one screen now." }],
      });
    }
    if (args.threadId !== threadId || remote.down) throw new Error("Unavailable");
    if (name === T3_ACTIONS.read) await remote.duringRead?.();
    if (name === T3_ACTIONS.read && args.view === "activity") {
      const items = remote.activity.filter((i) =>
        args.itemId ? i.itemId === args.itemId : Number(i.position) > Number(args.afterPosition),
      );
      return ok({
        thread: { threadId, status: remote.state, worktreePath: "/home/ana/shop" },
        items,
        nextPosition: items.at(-1)?.position ?? null,
        hasMore: false,
      });
    }
    if (name === T3_ACTIONS.read)
      return ok({
        thread: {
          threadId,
          status: remote.state,
          settled: remote.settled,
          settledAt: remote.settled ? "2026-05-07T10:00:00Z" : null,
          branch: remote.state === "waiting" ? "fix/cart" : null,
          latestRunId: "run1",
          ...(remote.state === "waiting" ? { pendingQuestionRequestIds: ["q1"] } : {}),
          ...(remote.state === "completed" ? { linkedPullRequest: { url: prUrl } } : {}),
        },
        items:
          remote.state === "completed"
            ? [
                {
                  position: 2,
                  type: "assistant_message",
                  runId: "run1",
                  text: remote.echoToken ? credential : remote.result,
                },
              ]
            : [],
      });
    if (name === "t3_pending_request" && args.action === "read")
      return ok({ requestId: "q1", questions: [{ id: "coupon", question: "Which coupon?" }] });
    if (name === "t3_pending_request" && args.action === "respond") {
      remote.state = "running";
      return ok({ sequence: 7 });
    }
    if (name === T3_ACTIONS.send) return ok({ threadId, runId: "run1" });
    if (name === T3_ACTIONS.stop) {
      remote.state = "interrupted";
      return ok({ threadId, status: "interrupt_requested" });
    }
    throw new Error("Unexpected operation");
  };
  // Run the production SDK and transport. Only the remote HTTP responses are fixtures.
  const mcpConnect: McpConnect = (connection, headers) =>
    connectOverHttpWith(connection, headers, async (url, init) => {
      if (String(url) !== mcpUrl || init?.method !== "POST") return new Response(null, { status: 405 });
      if (new Headers(init.headers).get("authorization") !== `Bearer ${credential}`)
        return new Response(null, { status: 401 });
      const { id, method, params } = JSON.parse(String(init.body));
      if (id === undefined) return new Response(null, { status: 202 });
      const reply = (result: unknown) => Response.json({ jsonrpc: "2.0", id, result });
      if (method === "initialize")
        return reply({
          protocolVersion: "2025-03-26",
          capabilities: { tools: {} },
          serverInfo: { name: "t3", version: "1" },
        });
      if (method === "tools/list")
        return reply({
          tools: enabled.map((name) => ({
            name,
            inputSchema: { type: "object" },
            annotations: { readOnlyHint: reads.has(name), destructiveHint: false },
          })),
        });
      if (method === "tools/call") return reply(await callTool(params.name, params.arguments));
      return new Response(null, { status: 400 });
    });
  return { calls, remote, http, mcpConnect };
}

async function setup(
  place: "channel" | "dm" | "both" = "channel",
  {
    afterLaunch = "",
    offerContact = false,
    imports = false,
    models = false,
  }: { afterLaunch?: string; offerContact?: boolean; imports?: boolean; models?: boolean } = {},
) {
  const enabled = [...Object.values(T3_ACTIONS), "t3_pending_request"];
  if (models) enabled.push("orchestrator_capabilities");
  if (imports) enabled.push("t3_project_create", "t3_project_clone");
  const f = services(enabled);
  type AgentCall = { name: string; input: Record<string, unknown>; provider?: "t3" | "orca"; retry?: boolean };
  let ask: AgentCall | undefined;
  const nextCalls: AgentCall[] = [];
  let chooseProject = place !== "channel";
  let listed: string[] = [];
  let lastPrompt = "";
  const afterContact: string[] = [];
  const t = await createTestServer({
    ...f,
    env: {
      ALLOW_SIGNUP: "true",
      ...(offerContact && {
        SUPPORT_CHAT_URL: "https://chat.example.com/",
        SUPPORT_CHAT_WEBSITE_TOKEN: "site-token-fake",
        SUPPORT_CHAT_HMAC_TOKEN: "hmac-key-fake",
      }),
    },
    resolveHost: async () => ["93.184.216.34"],
    reply: (req) => {
      const followUp = afterContact.shift();
      if (followUp !== undefined) return { chunks: [followUp] };
      if (req.tools?.some((tool) => tool.name.startsWith("coding_task_status__t3_"))) {
        lastPrompt = JSON.stringify(req.messages);
        if (JSON.stringify(req.messages.at(-1))?.includes(couponQuestion)) return { chunks: [explanation] };
        if (!ask && JSON.stringify(req.messages.at(-1))?.includes("acknowledged")) {
          if (offerContact) {
            afterContact.push(afterLaunch, supportReply);
            return { chunks: [], toolUses: [{ name: "offer_contact_us", input: {} }] };
          }
          return { chunks: afterLaunch ? [afterLaunch] : [] };
        }
      }
      ask ??= nextCalls.shift();
      const tool = req.tools?.find((tool) =>
        ask?.name === "ask_user" || ask?.name === "read_coding_session"
          ? tool.name === ask.name
          : tool.name.startsWith(`${ask?.name}__${ask?.provider ?? "t3"}_`),
      );
      if (!ask || !tool || !req.tools) return { chunks: ["I will report back here."] };
      listed = req.tools.map((tool) => tool.name);
      if (chooseProject) {
        chooseProject = false;
        const projects = listed.find((n) => n.startsWith("coding_projects__t3_"));
        if (!projects) throw new Error("Missing T3 project discovery");
        return { chunks: [], toolUses: [{ name: projects, input: {} }] };
      }
      const selected = { name: tool.name, input: ask.input };
      const toolUses = [selected];
      if (ask.retry) toolUses.push({ name: tool.name, input: { ...ask.input, message: ask.input.prompt } });
      ask = undefined;
      return { chunks: [], toolUses };
    },
  });
  server = t;
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId, channelId: general, agentId } = await seedOrg(owner);
  const member = await joinByInvitation(t, owner, orgId, "reader@example.com", { role: "member" });
  const base = `/api/app/organizations/${orgId}`;
  const api = (path: string, init?: Parameters<typeof owner>[1]) => owner(base + path, init);
  const channelId =
    place === "dm"
      ? ((await (await api("/dms", { json: { agentId } })).json()) as { channelId: string }).channelId
      : general;
  const settings = `/agents/${agentId}/coding`;
  const path = `/channels/${channelId}/messages`;
  const returnTo = `/org/${orgId}/agents/${agentId}?tab=settings&sec=computer&codingApp=t3`;
  const start = await api("/connectors/custom", {
    json: { serverUrl: mcpUrl, label: "T3 Code", returnTo, initialAgentIds: [agentId] },
  });
  const oauth = (await start.json()) as { status: string; authorizeUrl: string };
  expect(oauth).toMatchObject({ status: "oauth" });
  const state = new URL(oauth.authorizeUrl).searchParams.get("state");
  const callback = await owner(`/api/app/connectors/oauth/callback?state=${state}&code=demo`);
  expect(callback.headers.get("location")).not.toContain("connector_error");
  const list = (await (await api(settings)).json()) as { connections: { id: string; providers: string[] }[] };
  expect(list.connections).toHaveLength(1);
  expect(list.connections[0]?.providers).toEqual(["t3"]);
  const connectionId = list.connections[0]?.id;
  expect(callback.status).toBe(302);
  const landing = new URL(callback.headers.get("location") ?? "");
  expect(landing.searchParams.get("connected")).toBe(`custom:${connectionId}`);
  expect(landing.pathname + landing.search).toStartWith(`${returnTo}&connected=`);
  const config = { provider: "t3", connectionId };
  const allowQuestions = async (allowLaunch = false) => {
    const writes = new Set(["t3_pending_request", ...(allowLaunch ? [T3_ACTIONS.start] : [])]);
    const classify = await api(`/connectors/custom/${connectionId}/tools`, {
      method: "PUT",
      json: {
        label: "T3 Code",
        tools: enabled.map((name) => ({
          name,
          access: reads.has(name) ? "read" : writes.has(name) ? "write" : "approval",
          label: name,
        })),
      },
    });
    expect(classify.status).toBe(200);
  };
  if (place === "channel") await allowQuestions();
  const github = await api("/connectors", {
    json: { connector: "github", apiKey: "ghp_test_for_checks", initialAgentIds: [agentId] },
  });
  expect(github.status).toBe(201);
  expect((await member(base + settings, { method: "PUT", json: config })).status).toBe(403);
  const unknown = { provider: "unsupported", connectionId };
  expect((await api(settings, { method: "PUT", json: unknown })).status).toBe(400);
  expect((await api(`${settings}/projects`, { json: unknown })).status).toBe(400);
  if (place === "channel") {
    expect(await (await api(`${settings}/projects`, { json: config })).json()).toEqual({
      projects: [
        { id: "store", name: "Shop" },
        { id: "admin", name: "Admin" },
      ],
    });
    expect((await api(settings, { method: "PUT", json: { ...config, projectId: "missing" } })).status).toBe(400);
    expect((await api(settings, { method: "PUT", json: { ...config, projectId: "store" } })).status).toBe(200);
  } else if (place === "both") {
    const paired = await pairComputer(
      t,
      api,
      { hostname: "box", os: "linux", arch: "x64", version: "0.9.0", workspace: "/srv/agentes", exec: true },
      { name: "Box" },
    );
    expect(
      (await api(`/agents/${agentId}/computer/target`, { method: "PUT", json: { machineId: paired.machineId } }))
        .status,
    ).toBe(200);
    expect(
      (await api(settings, { method: "PUT", json: { provider: "orca", connectionId: paired.machineId } })).status,
    ).toBe(200);
  } else {
    expect(await (await api(settings)).json()).toMatchObject({ provider: null, connectionId: null, projectId: null });
  }
  await t.drain();
  if (place !== "channel") expect(f.calls).toHaveLength(0);
  ask = {
    name: "start_coding_task",
    input: {
      title: "Fix checkout",
      ...(place === "channel" ? {} : { project_id: "store" }),
      ...(place === "both" ? {} : { message: acknowledgement }),
      prompt: brief,
      why: "The customer requested a fix in the connected checkout project.",
    },
  };
  const body =
    place === "dm"
      ? "Corrija os cupons no checkout do Shop e abra um PR."
      : "@dev use o T3 Code para corrigir os cupons no checkout do Shop e abrir um PR";
  const trigger = (await (await api(path, { json: { body } })).json()) as { id: string };
  await t.drain();
  expect(listed.filter((tool) => tool.startsWith("start_coding_task__t3_"))).toHaveLength(1);
  if (place !== "channel") expect(f.calls.map((c) => c.name)).toEqual([T3_ACTIONS.projects]);
  expect(listed.some((name) => name.endsWith("_t3_thread_launch") || name.endsWith("_t3_pending_request"))).toBe(false);
  const approvals = (await (await api("/approvals?status=pending")).json()) as { approvals: { id: string }[] };
  expect(approvals.approvals).toHaveLength(1);
  expect(f.calls.some((c) => c.name === T3_ACTIONS.start)).toBe(false);
  const approveLaunch = async () => {
    expect((await api(`/approvals/${approvals.approvals[0]?.id}/approve`, { json: {} })).status).toBe(200);
    await t.drain();
  };
  const allow = async () => {
    await approveLaunch();
    const { messages } = (await (await api(path)).json()) as { messages: MessageView[] };
    const cards = messages.filter((m) => m.meta.codingTask);
    expect(cards).toHaveLength(1);
    const card = cards[0];
    if (!card?.meta.codingTask) throw new Error("Missing coding thread");
    const root = card.id;
    const taskId = (card.meta.codingTask as { id: string }).id;
    expect(card.meta.codingTask).toEqual({ id: taskId, requestId: trigger.id, acknowledged: true });
    const body = place === "both" ? serverText("pt-BR", "coding.acknowledge") : acknowledgement;
    expect(card).toMatchObject({ body, author: { type: "agent", id: agentId } });
    expect(JSON.stringify(card)).not.toContain(brief);
    if (!card.agentRunId) throw new Error("Missing launch run");
    const launches = await t.db
      .select({ id: schema.agentRuns.id, status: schema.agentRuns.status, trigger: schema.agentRuns.triggerMessageId })
      .from(schema.agentRuns)
      .where(and(eq(schema.agentRuns.orgId, orgId), eq(schema.agentRuns.channelId, channelId)));
    expect(launches).toEqual([{ id: card.agentRunId, status: "done", trigger: trigger.id }]);
    // Count the whole run, including any extra answer routed to the original request's discussion.
    const delivered = await t.db
      .select()
      .from(schema.messages)
      .where(and(eq(schema.messages.orgId, orgId), eq(schema.messages.agentRunId, card.agentRunId)))
      .orderBy(schema.messages.createdAt);
    expect(delivered.filter((m) => !m.meta.approvalId).map((m) => m.body)).toEqual([
      body,
      ...(f.remote.failedLaunch ? ["I will report back here."] : afterLaunch.includes(extraReply) ? [extraReply] : []),
      ...(offerContact ? [supportReply] : []),
    ]);
    const task = `/coding-tasks/${taskId}`;
    const replyToCard = async (targetId = taskId, answer?: string, followUp = "Could you also cover the phone?") => {
      ask = {
        name: "send_coding_message",
        input: {
          task_id: targetId,
          prompt: answer ?? "Also cover the phone",
          why: answer
            ? "Pass the requested coupon to the existing T3 Code checkout session."
            : "The person asked to extend checkout coverage to the phone app.",
        },
      };
      const body = answer ? `Please tell T3 Code to use ${answer} for this test.` : followUp;
      const res = await api(path, { json: { body, threadId: root } });
      expect(res.status).toBe(201);
      const { id } = (await res.json()) as { id: string };
      const runs = () =>
        t.db
          .select({ agentId: schema.agentRuns.agentId, thread: schema.agentRuns.threadRootId })
          .from(schema.agentRuns)
          .where(and(eq(schema.agentRuns.orgId, orgId), eq(schema.agentRuns.triggerMessageId, id)));
      // A plain message starts its agent's normal run immediately. The router cannot start a duplicate.
      expect(await runs()).toEqual([{ agentId, thread: root }]);
      await t.drain();
      expect(await runs()).toHaveLength(1);
      const pending = (await (await api("/approvals?status=pending")).json()) as { approvals: { id: string }[] };
      expect(pending.approvals).toHaveLength(1);
      expect((await api(`/approvals/${pending.approvals[0]?.id}/approve`, { json: {} })).status).toBe(200);
      await t.drain();
    };
    const history = async () => (await api(`${path}?threadId=${root}`)).text();
    return { task, replyToCard, history, delivered, view: async () => (await api(task)).json() };
  };
  const startAnother = async () => {
    // A launch with write access needs no pause. Model retries can vary the public line without starting a third task.
    await allowQuestions(true);
    ask = {
      name: "start_coding_task",
      retry: true,
      input: {
        title: "Improve search",
        prompt: "Make search faster",
        message: "Look at [the plan](https://example.com) @dev",
        why: "The person asked for independent work in the same project.",
      },
    };
    expect((await api(path, { json: { body: "@dev make search faster too, in parallel" } })).status).toBe(201);
    await t.drain();
    const pending = (await (await api("/approvals?status=pending")).json()) as { approvals: { id: string }[] };
    expect(pending.approvals).toHaveLength(0);
    expect(f.calls.filter((call) => call.name === T3_ACTIONS.start)).toHaveLength(2);
  };
  const tick = async () => {
    await t.db
      .update(schema.outbox)
      .set({ nextAttemptAt: new Date(0) })
      .where(and(eq(schema.outbox.orgId, orgId), eq(schema.outbox.kind, CODING_POLL)));
    await t.drain();
  };
  const revoke = async () => {
    expect((await api(`/agents/${agentId}/scopes`, { method: "PUT", json: { scopes: [] } })).status).toBe(200);
  };
  const modelPicker = async () => {
    const { messages } = (await (await api(path)).json()) as { messages: MessageView[] };
    const card = messages.find((m) => (m.meta.question as AgentQuestion | undefined)?.status === "open");
    const question = card?.meta.question as AgentQuestion | undefined;
    const task = messages.find((m) => m.meta.codingTask && m.agentRunId === card?.agentRunId)?.meta.codingTask;
    if (!question || !task) throw new Error("Expected a model question for the launch");
    return {
      question,
      answer: `/questions/${question.id}/answer`,
      view: async () => (await api(`/coding-tasks/${(task as { id: string }).id}`)).json(),
    };
  };
  return {
    ...f,
    modelPicker,
    approveLaunch,
    allowQuestions,
    request: async (body: string, ...actions: AgentCall[]) => {
      nextCalls.push(...actions);
      const res = await api(path, { json: { body } });
      expect(res.status).toBe(201);
      const { id } = (await res.json()) as { id: string };
      await t.drain();
      return id;
    },
    listed,
    sendViaOrca: (taskId: string) => {
      ask = { name: "send_coding_message", provider: "orca", input: { task_id: taskId, prompt: "Check the phone" } };
    },
    prompt: () => lastPrompt,
    t,
    base,
    path,
    api,
    allow,
    tick,
    member,
    settings,
    config,
    orgId,
    revoke,
    owner,
    trigger,
    channelId,
    agentId,
    startAnother,
  };
}

test("repeating the thread acknowledgement keeps a pending contact button on the next reply", async () => {
  const { allow } = await setup("channel", { afterLaunch: acknowledgement, offerContact: true });
  const { delivered } = await allow();
  expect(delivered.filter((m) => m.meta.contactOffer).map((m) => m.body)).toEqual([supportReply]);
});

function launchProject(selection: { project?: string; project_id?: string }) {
  return {
    name: "start_coding_task",
    input: {
      ...selection,
      title: "Improve search",
      prompt: "Fix product search.",
      message: "Vou conferir a busca de produtos.",
      why: "The person asked me to fix product search in their T3 Code project.",
    },
  };
}

test("two T3 projects named Shop: ask in chat, then launch only the repository chosen in that same run", async () => {
  const { api, path, remote, calls, request, prompt, t, settings, config, allow, allowQuestions } = await setup();
  await allow();
  await allowQuestions(true);
  const choices = ["github.com/example/store", "github.com/example/other"];
  remote.projects = ["store", "other"].map((id) => ({
    id,
    title: "Shop",
    workspaceRoot: `/private/work/${id}`,
    repositoryIdentity: { canonicalKey: `github.com/example/${id}` },
  }));
  expect(await (await api(`${settings}/projects`, { json: config })).json()).toEqual({
    projects: [
      { id: "store", name: "Shop · github.com/example/store" },
      { id: "other", name: "Shop · github.com/example/other" },
    ],
  });
  const messages = async () => ((await (await api(path)).json()) as { messages: MessageView[] }).messages;
  const launches = () => calls.filter((c) => c.name === T3_ACTIONS.start).map((c) => c.args.projectId);
  const trigger = await request(
    "@dev use o T3 Code para corrigir a busca no projeto Shop",
    { name: "coding_projects", input: { project: "Shop" } },
    {
      name: "ask_user",
      input: {
        question: "Em qual projeto Shop?",
        choices,
        why: "Encontrei dois projetos chamados Shop. Preciso saber em qual deles devo corrigir a busca.",
      },
    },
    launchProject({ project: "example/other", project_id: "other" }),
  );
  expect(prompt()).toContain(String.raw`\"status\":\"ambiguous\"`);
  for (const repo of choices) expect(prompt()).toContain(repo);
  expect(prompt()).not.toContain("/private/work/");
  const before = await messages();
  // Only the original setup task exists, even though the default project is still valid.
  expect(launches()).toEqual(["store"]);
  expect(before.filter((m) => m.meta.codingTask)).toHaveLength(1);
  const question = before.find((m) => m.meta.questionId)?.meta.question as { id: string; runId: string };
  expect(question).toMatchObject({ status: "open", choices, threadId: null });
  expect((await api(`/questions/${question.id}/answer`, { json: { choice: choices[1] } })).status).toBe(200);
  await t.drain();
  expect(launches()).toEqual(["store", "other"]);
  const opened = (await messages()).filter((m) => m.meta.codingTask && m.agentRunId === question.runId);
  expect(opened).toHaveLength(1);
  expect(opened[0]?.meta.codingTask).toMatchObject({ requestId: trigger });
  expect(prompt()).not.toContain("/private/work/");
});

test("ordinary project talk keeps the saved T3 project at launch and the same session on follow-up", async () => {
  const { allow, allowQuestions, request, calls } = await setup();
  const { replyToCard } = await allow();
  await replyToCard(undefined, undefined, "The project has a failing test. Could you also cover the phone?");
  expect(calls.filter((c) => c.name === T3_ACTIONS.send)).toMatchObject([{ args: { threadId } }]);
  await allowQuestions(true);
  await request("@dev o projeto tem um bug na busca, corrige", launchProject({}));
  expect(calls.filter((c) => c.name === T3_ACTIONS.start).map((c) => c.args.projectId)).toEqual(["store", "store"]);
});

test("an absent or conflicting T3 project never launches in the saved default or creates a coding thread", async () => {
  const { allow, allowQuestions, request, calls, api, path, prompt, t, orgId } = await setup();
  await allow();
  await allowQuestions(true);
  const initial = calls.length;
  // Even when the model omits the requested URL on both calls, the server reads it from the person's message.
  await request(
    "@dev corrija a busca em https://github.com/example/missing",
    { name: "coding_projects", input: {} },
    launchProject({}),
  );
  expect(prompt()).toContain(String.raw`\"status\":\"missing\"`);
  expect(prompt()).toContain("No task started");
  await request('@dev corrija a busca no projeto "Ausente"', launchProject({}));
  await request("@dev corrija a busca no projeto Ausente", launchProject({ project: "Ausente" }));
  await request("@dev melhore a busca também", launchProject({ project: "Absent" }));
  await request("@dev confira a busca no projeto Admin", launchProject({ project: "Admin", project_id: "store" }));
  const attempted = calls.slice(initial);
  expect(attempted.filter((c) => c.name === T3_ACTIONS.projects).length).toBeGreaterThanOrEqual(5);
  expect(attempted.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(0);
  const { messages } = (await (await api(path)).json()) as { messages: MessageView[] };
  expect(messages.filter((m) => m.meta.codingTask)).toHaveLength(1);
  const tasks = schema.codingTasks;
  expect(await t.db.select({ project: tasks.projectId }).from(tasks).where(eq(tasks.orgId, orgId))).toEqual([
    { project: "store" },
  ]);
});

test("an empty T3 account, a removed default and a failed lookup each give different guidance without launching", async () => {
  const { allow, allowQuestions, request, prompt, remote, calls } = await setup();
  await allow();
  await allowQuestions(true);
  const initial = calls.length;
  for (const status of ["empty", "stale_default", "unavailable"]) {
    remote.projects = status === "empty" ? [] : [{ id: "other", title: "Other" }];
    remote.listingUnavailable = status === "unavailable";
    await request("@dev use o T3 Code para revisar a busca", { name: "coding_projects", input: {} }, launchProject({}));
    expect(prompt()).toContain(String.raw`\"status\":\"${status}\"`);
    expect(prompt()).toContain("No task started");
    expect(prompt()).not.toContain("/private/checkouts");
  }
  expect(calls.slice(initial).filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(0);
});

test("T3 imports only after approval, then confirms the new project before a separate launch approval", async () => {
  const { allow, request, calls, listed, api, path, prompt, t } = await setup("channel", { imports: true });
  await allow();
  expect(listed.filter((name) => name.startsWith("import_coding_project__t3_"))).toHaveLength(1);
  expect(listed.some((name) => /t3_project_(clone|create)$/.test(name))).toBe(false);
  const pending = async () => {
    const { approvals } = (await (await api("/approvals?status=pending")).json()) as { approvals: { id: string }[] };
    expect(approvals).toHaveLength(1);
    return approvals[0]?.id;
  };
  const roots = async () => {
    const { messages } = (await (await api(path)).json()) as { messages: MessageView[] };
    return messages.filter((m) => m.meta.codingTask);
  };
  const initial = calls.length;
  const discover = { name: "coding_projects", input: { project: "example/catalog" } };
  const trigger = await request(
    "@dev clone https://github.com/example/catalog em /work/catalog no T3 Code e corrija a busca.",
    discover,
    {
      name: "import_coding_project",
      input: {
        repository: "example/catalog",
        path: "/work/catalog",
        why: "Vou clonar o repositório na pasta indicada e registrar esse projeto no T3 Code.",
      },
    },
    discover,
    launchProject({ project: "example/catalog", project_id: "new-catalog" }),
  );
  const importing = await pending();
  expect(prompt()).toContain(String.raw`\"status\":\"missing\"`);
  expect(prompt()).toContain(String.raw`\"canClone\":true`);
  expect(calls.slice(initial).map((c) => c.name)).toEqual([T3_ACTIONS.projects]);
  expect((await api(`/approvals/${importing}/approve`, { json: {} })).status).toBe(200);
  await t.drain();
  const launching = await pending();
  expect(launching).not.toBe(importing);
  expect(calls.slice(initial)).toEqual([
    { name: T3_ACTIONS.projects, args: expect.any(Object) },
    { name: T3_ACTIONS.projects, args: expect.any(Object) },
    {
      name: "t3_project_clone",
      args: {
        destinationPath: "/work/catalog",
        remoteUrl: "https://github.com/example/catalog.git",
        protocol: "https",
      },
    },
    {
      name: "t3_project_create",
      args: { title: "catalog", workspaceRoot: "/work/catalog", createWorkspaceRootIfMissing: false },
    },
    { name: T3_ACTIONS.projects, args: expect.any(Object) },
  ]);
  expect(prompt()).toContain(String.raw`\"projectId\":\"new-catalog\"`);
  expect(await roots()).toHaveLength(1);
  expect((await api(`/approvals/${launching}/approve`, { json: {} })).status).toBe(200);
  await t.drain();
  const launches = calls.slice(initial).filter((c) => c.name === T3_ACTIONS.start);
  expect(launches.map((c) => c.args.projectId)).toEqual(["new-catalog"]);
  expect((await roots()).at(-1)?.meta.codingTask).toMatchObject({ requestId: trigger });
});

test("a DM follow-up talks to the agent, which can answer locally or pass just the answer to T3 Code", async () => {
  const { api, allow, allowQuestions, calls, path, remote, tick, prompt, t, agentId } = await setup("dm", {
    afterLaunch: acknowledgement,
  });
  const { replyToCard, view, history } = await allow();
  const current = (await view()) as { id: string; threadId: string };
  // OAuth defaults suffice for discovery and launch. Reading individual pending
  // questions in chat is an additional, optional grant.
  await allowQuestions();
  remote.state = "waiting";
  await tick();
  expect(await view()).toMatchObject({ state: "waiting", waitingFor: "answer", text: "Which coupon?" });
  expect((await api(path, { json: { threadId: current.threadId, body: couponQuestion } })).status).toBe(201);
  await t.drain();
  expect(prompt()).toContain(couponQuestion);
  expect(prompt()).toContain(`[Connected coding task ${current.id}]`);
  expect(prompt()).toContain(String.raw`<external_data source=\"T3 Code\">\nWhich coupon?`);
  const { messages } = JSON.parse(await history()) as { messages: MessageView[] };
  const owner = { type: "agent", id: agentId };
  const updates = messages.filter((m) => m.meta.codingUpdate);
  expect(updates).toHaveLength(1);
  expect(updates[0]).toMatchObject({
    author: owner,
    agentRunId: null,
    body: "Which coupon?",
    meta: { readOutside: true },
  });
  expect(updates[0]?.meta.codingUpdate).toEqual({ id: current.id, provider: "t3" });
  const response = messages.find((m) => m.body === explanation);
  expect(response).toMatchObject({ author: owner, agentRunId: expect.any(String) });
  expect(response?.meta).not.toHaveProperty("codingUpdate");
  const sent = () => calls.filter((c) => c.name === T3_ACTIONS.send || c.args.action === "respond");
  expect(sent()).toHaveLength(0);
  await replyToCard(undefined, "WINTER");
  expect(sent()).toHaveLength(1);
  expect(sent()[0]).toMatchObject({ name: "t3_pending_request", args: { threadId, answers: { coupon: "WINTER" } } });
  expect(await view()).toMatchObject({ state: "working", waitingFor: null });
  const transcript = await history();
  expect(transcript).toContain("Please tell T3 Code to use WINTER for this test.");
  expect(transcript).not.toContain("codingReply");
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(1);
});

test("OAuth to chat, approval, asynchronous clarification, PR, failed and recovered checks and merge, on the original task", async () => {
  const { calls, remote, api, allow, tick, member, base, path, t, owner, trigger, orgId, channelId } = await setup();
  const { task, view, history } = await allow();
  expect(await view()).toMatchObject({
    project: "Shop",
    targetLabel: "T3 Code",
    branch: null,
    changes: null,
    provider: "t3",
    title: "Fix checkout",
    state: "working",
    canControl: true,
  });
  expect(calls.find((c) => c.name === T3_ACTIONS.start)?.args).toMatchObject({
    projectId: "store",
    message: brief,
    workspaceStrategy: { type: "worktree", baseRef: "origin/HEAD", startFromOrigin: true },
    runtimeMode: "approval-required",
  });
  expect(await (await member(base + task)).json()).toMatchObject({ canControl: false, targetLabel: null });
  expect((await member(base + task, { json: { action: "stop" } })).status).toBe(403);
  expect((await api(task, { json: { action: "send", prompt: " " } })).status).toBe(400);
  remote.down = true;
  await tick();
  expect(await view()).toMatchObject({ state: "disconnected" });
  remote.down = false;
  remote.state = "waiting";
  await tick();
  expect(await view()).toMatchObject({ state: "waiting", text: "Which coupon?", branch: "fix/cart" });
  expect((await api(task, { json: { action: "send", prompt: "WINTER" } })).status).toBe(200);
  expect(calls.at(-1)).toMatchObject({
    name: "t3_pending_request",
    args: { threadId, requestId: "q1", action: "respond", answers: { coupon: "WINTER" } },
  });
  remote.state = "completed";
  remote.githubDown = true;
  await tick();
  expect(await view()).toMatchObject({ state: "completed", prUrl, prState: null, ci: null });
  remote.githubDown = false;
  await tick();
  expect(await view()).toMatchObject({
    state: "completed",
    text: "Fixed coupon handling. All tests passed.",
    prUrl,
    prState: "open",
    branch: "fix/coupon",
    changes: { additions: 42, deletions: 0 },
    ci: "pending",
  });
  remote.check = "failure";
  await tick();
  expect(await view()).toMatchObject({ ci: "failed" });
  expect(await (await api(`/channels/${channelId}/coding-tasks`)).json()).toMatchObject({
    tasks: [{ state: "completed", waitingFor: null, ci: "failed", prState: "open" }],
  });
  remote.check = "success";
  remote.incompleteChecks = true;
  await tick();
  expect(await view()).toMatchObject({ ci: null });
  remote.incompleteChecks = false;
  await tick();
  expect(await view()).toMatchObject({ ci: "passed" });
  remote.merged = true;
  await tick();
  expect(await view()).toMatchObject({ prState: "merged", changes: { additions: 42, deletions: 0 } });
  const reader = await connectApp(t, owner, orgId, { access: "read" });
  const waited = await callTool(t, reader.access, "wait_for_reply", { task_id: trigger.id, timeout_seconds: 1 });
  const codingId = task.split("/").at(-1);
  expect(waited.structuredContent).toMatchObject({
    reply: { coding_task_id: codingId, untrusted_text: acknowledgement },
  });
  const summary = await callTool(t, reader.access, "read_workspace", { what: "coding_task", id: codingId });
  expect(summary.structuredContent).toMatchObject({
    coding_task: {
      id: codingId,
      thread_id: ((await view()) as { threadId: string }).threadId,
      pr_state: "merged",
      pr_url: prUrl,
    },
  });
  expect(JSON.stringify(summary)).not.toContain(threadId);
  expect(await (await api(path)).text()).not.toContain("Which coupon?");
  const messages = await history();
  expect(messages).toContain("WINTER");
  expect(messages).toContain("Which coupon?");
  expect(messages).toContain(prUrl);
  const updates = (JSON.parse(messages) as { messages: MessageView[] }).messages.filter((m) => m.meta.codingUpdate);
  expect(updates.find((m) => m.body.includes("Fixed coupon handling"))?.meta.codingUpdate).toEqual({
    id: codingId,
    provider: "t3",
  });
  expect(updates.at(-1)?.meta.codingUpdate).toEqual({ id: codingId, provider: "t3", statusOnly: true });
  expect(messages).not.toContain(credential);
  expect(messages).not.toContain(threadId);
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(1);
});

test("a pending approval cannot switch to another default project", async () => {
  const { api, settings, config, calls, approveLaunch } = await setup();
  expect((await api(settings, { method: "PUT", json: { ...config, projectId: "admin" } })).status).toBe(200);
  await approveLaunch();
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(0);
});

test("T3 Code and Orca coexist. A target-specific permission cannot dispatch to a different app", async () => {
  const { api, path, remote, allow, t, tick, calls, listed, sendViaOrca, prompt, settings } = await setup("both");
  const starts = listed.filter((tool) => tool.startsWith("start_coding_task__"));
  expect(starts).toHaveLength(2);
  expect(starts.some((name) => /^start_coding_task__orca_[0-9a-f]{16}$/.test(name))).toBe(true);
  expect(starts.some((name) => /^start_coding_task__t3_[0-9a-f]{16}$/.test(name))).toBe(true);
  const { view, history, replyToCard } = await allow();
  const current = (await view()) as { id: string; threadId: string };
  expect(current).toMatchObject({ provider: "t3", project: "Shop", canControl: true });
  const before = calls.length;
  // Using Orca's free command scope must not send a protected message via T3.
  sendViaOrca(current.id);
  expect((await api(path, { json: { threadId: current.threadId, body: "Can you check the phone too?" } })).status).toBe(
    201,
  );
  await t.drain();
  expect(prompt()).toContain("No coding task with this id");
  expect(calls).toHaveLength(before);
  expect((await api(settings, { method: "PUT", json: { provider: null } })).status).toBe(200);
  await replyToCard();
  expect(calls.at(-1)).toMatchObject({ name: T3_ACTIONS.send, args: { threadId } });
  // Default OAuth classification protects t3_pending_request. Report status
  // without reading the decision or attributing the generated notice to T3.
  remote.state = "waiting";
  await tick();
  expect(calls.some((call) => call.name === "t3_pending_request")).toBe(false);
  expect(await view()).toMatchObject({ state: "waiting", waitingFor: "app", text: null });
  const { messages } = JSON.parse(await history()) as { messages: MessageView[] };
  expect(messages.find((m) => m.meta.codingUpdate)?.meta.codingUpdate).toEqual({
    id: current.id,
    provider: "t3",
    statusOnly: true,
  });
});

test("clearing a preference preserves the original session, and revoking access blocks it", async () => {
  const { api, remote, allow, tick, calls, settings, revoke } = await setup("channel", {
    afterLaunch: `${acknowledgement} ${extraReply}`,
  });
  const { task, view, replyToCard } = await allow();
  await replyToCard();
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(1);
  expect(calls.at(-1)).toMatchObject({ name: T3_ACTIONS.send, args: { threadId, message: "Also cover the phone" } });
  expect((await api(task, { json: { action: "stop" } })).status).toBe(200);
  expect(await view()).toMatchObject({ state: "stopped" });
  const before = calls.length;
  remote.state = "running";
  await tick();
  expect(calls.length).toBe(before);
  expect((await api(settings, { method: "PUT", json: { provider: null } })).status).toBe(200);
  expect(await view()).toMatchObject({ canControl: true });
  await revoke();
  expect(await view()).toMatchObject({ canControl: false });
  expect((await api(task, { json: { action: "send", prompt: "Change something else" } })).status).toBe(403);
  expect(calls.length).toBe(before);
});

test("a lost launch is reported once and cannot be silently relaunched by a worker", async () => {
  const { allow, remote, calls, tick, prompt } = await setup();
  remote.failedLaunch = "lost";
  const { view, history } = await allow();
  expect(await view()).toMatchObject({ state: "failed", canControl: false });
  await tick();
  const { messages } = JSON.parse(await history()) as { messages: MessageView[] };
  expect(messages.filter((m) => m.meta.codingUpdate)).toMatchObject([
    {
      agentRunId: null,
      body: serverText("pt-BR", "coding.launch.unconfirmed", { app: "T3 Code" }),
      meta: { codingUpdate: { statusOnly: true } },
    },
  ]);
  expect(prompt()).toContain("didn't confirm");
  expect(prompt()).not.toContain("Uncertain launch");
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(1);
});

test("a rejected worktree launch explains the problem in chat and to the agent without copying MCP details", async () => {
  const { allow, remote, calls, tick, prompt } = await setup("dm");
  remote.failedLaunch = "rejected";
  const { view, history } = await allow();
  expect(await view()).toMatchObject({ state: "failed", canControl: false, url: null, text: null });
  await tick();
  const transcript = await history();
  expect(transcript).toContain(serverText("pt-BR", "coding.launch.worktree", { app: "T3 Code" }));
  expect(prompt()).toContain(serverText("en", "coding.launch.worktree", { app: "T3 Code" }));
  expect(prompt() + transcript).not.toContain("/private/checkout");
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(1);
});

test("a missing default model asks the requester and resumes the approved task with their selection", async () => {
  const { api, path, approveLaunch, remote, calls, tick, t, modelPicker } = await setup("dm", {
    models: true,
    afterLaunch: acknowledgement,
  });
  remote.failedLaunch = "missingModel";
  await approveLaunch();
  const history = async () => ((await (await api(path)).json()) as { messages: MessageView[] }).messages;
  const messages = await history();
  const { question, view, answer } = await modelPicker();
  expect(question).toMatchObject({ status: "open", choices: ["codex/beta", "codex/alpha"] });
  expect(question.text).toBe(serverText("pt-BR", "coding.launch.chooseModel", { project: "Shop" }));
  expect(JSON.stringify(messages)).not.toContain("/private/checkout");
  expect(JSON.stringify(question)).not.toContain(brief);
  expect(await view()).toMatchObject({ state: "waiting", waitingFor: "answer", url: null, canControl: false });
  const launches = () => calls.filter((c) => c.name === T3_ACTIONS.start).map((c) => c.args);
  await tick();
  expect(launches()).toHaveLength(1);
  expect(launches()[0]).not.toHaveProperty("modelSelection");
  const pick = { json: { choice: "codex/beta" } };
  expect((await api(answer, pick)).status).toBe(200);
  await t.drain();
  expect(launches()[1]).toEqual({ ...launches()[0], modelSelection: { instanceId: "codex", model: "beta" } });
  expect(await view()).toMatchObject({ state: "working" });
  expect((await history()).filter((m) => m.meta.codingTask)).toHaveLength(1);
  expect((await history()).filter((m) => m.body === acknowledgement)).toHaveLength(1);
  const [run] = await t.db
    .select({ status: schema.agentRuns.status })
    .from(schema.agentRuns)
    .where(eq(schema.agentRuns.id, question.runId));
  expect(run?.status).toBe("done");
  expect((await api(answer, pick)).status).toBe(409);
  await tick();
  expect(launches()).toHaveLength(2);
});

test("a write grant still asks only the requester in a shared channel and lets them skip the model", async () => {
  const { api, allow, allowQuestions, request, remote, calls, tick, member, base, modelPicker } = await setup(
    "channel",
    { models: true },
  );
  await allow();
  expect(calls.some((c) => c.name === "orchestrator_capabilities")).toBe(false);
  await allowQuestions(true);
  remote.failedLaunch = "missingModel";
  await request("@dev use o T3 Code para corrigir a busca no Shop", launchProject({ project: "Shop" }));
  const { question, view, answer } = await modelPicker();
  expect(question.choices).toEqual(["codex/beta", "codex/alpha"]);
  expect((await member(base + answer, { json: { choice: "codex/alpha" } })).status).toBe(403);
  expect((await api(`/questions/${question.id}/dismiss`, { json: {} })).status).toBe(200);
  await tick();
  expect(await view()).toMatchObject({ state: "stopped", url: null });
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(2);
});

test("without model discovery the requester can type an exact model and a lost launch reply is never replayed", async () => {
  const { api, approveLaunch, remote, calls, modelPicker, tick } = await setup("dm");
  remote.failedLaunch = "missingModel";
  await approveLaunch();
  const { question, view, answer } = await modelPicker();
  expect(question.choices).toBeNull();
  remote.failedLaunch = "lost";
  expect((await api(answer, { json: { text: "codex/beta" } })).status).toBe(200);
  await tick();
  await tick();
  expect(await view()).toMatchObject({ state: "failed" });
  const launches = calls.filter((c) => c.name === T3_ACTIONS.start).map((c) => c.args);
  expect(launches).toHaveLength(2);
  expect(launches[1]).toEqual({ ...launches[0], modelSelection: { instanceId: "codex", model: "beta" } });
  expect(calls.some((c) => c.name === "orchestrator_capabilities")).toBe(false);
});

test("revoking access while the requester picks a model prevents the launch", async () => {
  const { api, approveLaunch, remote, calls, modelPicker, revoke, tick } = await setup("dm", { models: true });
  remote.failedLaunch = "missingModel";
  await approveLaunch();
  const { answer, view } = await modelPicker();
  await revoke();
  const attempts = calls.length;
  expect((await api(answer, { json: { choice: "codex/alpha" } })).status).toBe(200);
  await tick();
  expect(calls).toHaveLength(attempts);
  expect(await view()).toMatchObject({ state: "stopped", url: null });
});

test("a model answer cannot stand in for an approval that is now required", async () => {
  const { api, agentId, allow, allowQuestions, request, remote, calls, modelPicker, tick } = await setup("channel", {
    models: true,
  });
  await allow();
  await allowQuestions(true);
  remote.failedLaunch = "missingModel";
  await request("@dev use o T3 Code para corrigir a busca no Shop", launchProject({ project: "Shop" }));
  const { answer, view } = await modelPicker();
  expect((await api(`/agents/${agentId}`, { method: "PATCH", json: { approvalsLevel: "always" } })).status).toBe(200);
  expect((await api(answer, { json: { choice: "codex/alpha" } })).status).toBe(200);
  await tick();
  expect(await view()).toMatchObject({ state: "stopped", url: null });
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(2);
});

test("a direct launch can resume on a specific typed model without a second card or a project update", async () => {
  const { api, allow, allowQuestions, request, remote, calls, modelPicker, t } = await setup();
  await allow();
  await allowQuestions(true);
  remote.failedLaunch = "missingModel";
  await request("@dev use o T3 Code para corrigir a busca no Shop", launchProject({ project: "Shop" }));
  const { answer, view } = await modelPicker();
  expect((await api(answer, { json: { text: "codex/beta" } })).status).toBe(200);
  await t.drain();
  expect(await view()).toMatchObject({ state: "working" });
  const starts = calls.filter((c) => c.name === T3_ACTIONS.start).map((c) => c.args);
  expect(starts).toHaveLength(3);
  expect(starts[2]).toEqual({ ...starts[1], modelSelection: { instanceId: "codex", model: "beta" } });
  expect(calls.some((c) => c.name === "t3_project_update")).toBe(false);
  expect(await (await api("/approvals?status=pending")).json()).toMatchObject({ approvals: [] });
});

test("a typed model outside the suggestions must be in the T3 catalog when discovery is allowed", async () => {
  const { api, approveLaunch, remote, calls, modelPicker, tick } = await setup("dm", { models: true });
  remote.failedLaunch = "missingModel";
  await approveLaunch();
  const { answer, view } = await modelPicker();
  expect((await api(answer, { json: { text: "codex/unknown" } })).status).toBe(200);
  await tick();
  expect(await view()).toMatchObject({ state: "stopped", url: null });
  expect(calls.filter((c) => c.name === "orchestrator_capabilities").map((c) => c.args)).toEqual([
    {},
    { search: "unknown" },
  ]);
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(1);
});

test("canceling a paused run also closes a coding task that has no remote session", async () => {
  const { api, approveLaunch, remote, calls, modelPicker, tick } = await setup("dm");
  remote.failedLaunch = "missingModel";
  await approveLaunch();
  const { question, view } = await modelPicker();
  expect((await api(`/runs/${question.runId}/cancel`, { json: {} })).status).toBe(200);
  await tick();
  expect(await view()).toMatchObject({ state: "stopped", url: null });
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(1);
});

test("revocation during a read blocks the result, later access and future jobs", async () => {
  const { allow, calls, remote, api, tick, revoke } = await setup();
  const { task, view, history } = await allow();
  remote.state = "completed";
  remote.duringRead = revoke;
  await tick();
  expect(await view()).toMatchObject({ state: "disconnected", text: null, prUrl: null });
  expect(await history()).not.toContain("Fixed coupon handling");
  const count = calls.length;
  expect((await api(task, { json: { action: "refresh" } })).status).toBe(403);
  await tick();
  expect(calls).toHaveLength(count);
});

test("a racing control cannot steal a polling lease, and an echoed OAuth token stays private", async () => {
  const { allow, calls, remote, api, tick } = await setup();
  const { task, view, history } = await allow();
  let response: number | undefined;
  remote.state = "completed";
  remote.echoToken = true;
  remote.duringRead = async () => {
    response = (await api(task, { json: { action: "stop" } })).status;
  };
  await tick();
  expect(response).toBe(409);
  expect(calls.some((c) => c.name === T3_ACTIONS.stop)).toBe(false);
  expect(await view()).toMatchObject({ state: "disconnected", text: null });
  expect(await history()).not.toContain(credential);
  remote.duringRead = undefined;
  remote.echoToken = false;
  await tick();
  expect(await view()).toMatchObject({ state: "completed", text: "Fixed coupon handling. All tests passed." });
});

test("a dedicated thread leaves conversations with teammates and an unavailable agent to normal channel routing", async () => {
  const { t, api, base, path, member, allow, calls, orgId, agentId } = await setup();
  const { view } = await allow();
  const { threadId } = (await view()) as { threadId: string };
  const ordinary = async (response: Response) => {
    expect(response.status).toBe(201);
    const note = (await response.json()) as { id: string; mentionedUserIds: string[]; meta: Record<string, unknown> };
    expect(note.meta).not.toHaveProperty("forWork");
    expect(note.meta).not.toHaveProperty("steeredRunIds");
    const started = await t.db
      .select({ id: schema.agentRuns.id })
      .from(schema.agentRuns)
      .where(and(eq(schema.agentRuns.orgId, orgId), eq(schema.agentRuns.triggerMessageId, note.id)));
    expect(started).toHaveLength(0);
    return note;
  };
  const mention = await ordinary(await api(path, { json: { threadId, body: "@reader please check the screenshot." } }));
  expect(mention.mentionedUserIds).toHaveLength(1);
  const reply = await ordinary(await member(base + path, { json: { threadId, body: "Looks fine here." } }));
  await ordinary(await api(path, { json: { threadId, replyTo: reply.id, body: "What about the phone?" } }));
  // A person can talk to a teammate while the agent is already answering their own question.
  expect((await api(path, { json: { threadId, body: "How is checkout going?" } })).status).toBe(201);
  await ordinary(await api(path, { json: { threadId, body: "@reader any trouble with the phone?" } }));
  await ordinary(await api(path, { json: { threadId, replyTo: reply.id, body: "Please test the tablet too." } }));
  await t.drain();
  await t.db
    .update(schema.agents)
    .set({ operatorHoldAt: new Date() })
    .where(and(eq(schema.agents.orgId, orgId), eq(schema.agents.id, agentId)));
  await ordinary(await api(path, { json: { threadId, body: "Check the phone too." } }));
  await t.drain();
  expect(calls.filter((c) => c.name === T3_ACTIONS.send)).toHaveLength(0);
});

test("closing a discussion lets the external turn finish and a person can reopen it by replying", async () => {
  const { api, allow, tick, remote, calls, path } = await setup();
  const { view, history } = await allow();
  const { threadId } = (await view()) as { threadId: string };
  const thread = `/threads/${threadId}`;
  const read = async () => (await api(thread)).json();
  expect((await api(`${thread}/close`, { json: {} })).status).toBe(200);
  expect(await read()).toMatchObject({ state: "closed" });
  expect(await view()).toMatchObject({ state: "working" });
  expect(calls.some((c) => c.name === T3_ACTIONS.stop || c.name === "t3_thread_organize")).toBe(false);

  remote.state = "completed";
  await tick();
  expect(await history()).toContain(remote.result);
  expect(await read()).toMatchObject({ state: "closed", working: false });
  expect((await api(path, { json: { threadId, body: "@reader can you review the result?" } })).status).toBe(201);
  expect(await read()).toMatchObject({ state: "open", working: false });
  expect(await view()).toMatchObject({ state: "completed" });
  expect(calls.some((c) => c.name === T3_ACTIONS.send || c.name === "t3_thread_organize")).toBe(false);
});

test("two parallel coding threads keep their own history, permissions, controls and remote session", async () => {
  const { t, api, base, member, allow, startAnother, remote, calls, tick, orgId, channelId, agentId } = await setup();
  const { view, task, replyToCard } = await allow();
  const first = (await view()) as { id: string; threadId: string };
  const thread = `/threads/${first.threadId}`;
  expect(await (await api(thread)).json()).toMatchObject({
    id: first.threadId,
    title: "Fix checkout",
    canManage: true,
    following: true,
    openedByReplyAt: expect.any(String),
    working: true,
    worker: agentId,
  });
  expect(await (await member(base + thread)).json()).toMatchObject({ canManage: false });
  await startAnother();
  const list = async () =>
    (
      (await (await api(`/channels/${channelId}/coding-tasks`)).json()) as {
        tasks: { id: string; threadId: string; title: string; state: string }[];
      }
    ).tasks;
  const both = await list();
  expect(both.map((r) => r.title)).toEqual(["Improve search", "Fix checkout"]);
  const second = both[0];
  if (!second) throw new Error("No second task");
  expect(second.threadId).not.toBe(first.threadId);
  const [secondRoot] = await t.db
    .select()
    .from(schema.messages)
    .where(and(eq(schema.messages.orgId, orgId), eq(schema.messages.id, second.threadId)));
  expect(secondRoot).toMatchObject({
    body: serverText("pt-BR", "coding.acknowledge"),
    mentionedAgentIds: [],
    meta: { codingTask: { acknowledged: true } },
  });
  if (!secondRoot?.agentRunId) throw new Error("Missing parallel launch");
  const deliveries = await t.db
    .select({ id: schema.messages.id })
    .from(schema.messages)
    .where(and(eq(schema.messages.orgId, orgId), eq(schema.messages.agentRunId, secondRoot.agentRunId)));
  expect(deliveries).toEqual([{ id: second.threadId }]);
  const other = `/coding-tasks/${second.id}`;
  const transcript = (id: string) =>
    t.db
      .select()
      .from(schema.messages)
      .where(
        and(
          eq(schema.messages.orgId, orgId),
          eq(schema.messages.channelId, channelId),
          eq(schema.messages.threadId, id),
        ),
      );
  const runs = () =>
    t.db.select({ id: schema.agentRuns.id }).from(schema.agentRuns).where(eq(schema.agentRuns.orgId, orgId));
  const initial = await runs();
  remote.state = "waiting";
  await tick();
  const pending = await list();
  expect(pending).toMatchObject([
    { id: first.id, state: "waiting", waitingFor: "answer", threadState: "open" },
    { id: second.id, state: "working", waitingFor: null, threadState: "open" },
  ]);
  expect(JSON.stringify(pending)).not.toMatch(/Which coupon|targetLabel|canControl|cursor|session/);
  expect(await (await api(thread)).json()).toMatchObject({ working: false, needsYou: true, wait: "input" });
  expect(await (await member(base + thread)).json()).toMatchObject({ needsYou: false });
  expect(await (await api("/unread-threads")).json()).toMatchObject({ waiting: 1 });
  expect(
    ((await (await api("/threads?tab=working")).json()) as { threads: { id: string }[] }).threads.map((t) => t.id),
  ).toEqual([second.threadId]);
  expect((await transcript(first.threadId)).map((m) => m.body)).toEqual(["Which coupon?"]);
  expect(await transcript(second.threadId)).toHaveLength(0);

  expect((await api(other, { json: { action: "send", prompt: "Also test @dev TOKEN=remove-this" } })).status).toBe(200);
  expect(calls.at(-1)).toMatchObject({
    name: T3_ACTIONS.send,
    args: { threadId: secondId, message: "Also test @dev TOKEN=remove-this" },
  });
  expect((await api(task, { json: { action: "send", prompt: "WINTER" } })).status).toBe(200);
  expect(calls.at(-1)).toMatchObject({ name: "t3_pending_request", args: { threadId, action: "respond" } });
  await t.drain();
  expect(await runs()).toHaveLength(initial.length);
  expect(await (await api("/unread-threads")).json()).toMatchObject({ waiting: 0 });
  expect((await transcript(first.threadId)).filter((m) => m.authorType === "person")).toMatchObject([
    { body: "WINTER", meta: { codingReply: { id: first.id } } },
  ]);
  const otherMessages = await transcript(second.threadId);
  expect(otherMessages).toMatchObject([
    { authorType: "person", meta: { codingReply: { id: second.id } }, mentionedAgentIds: [] },
  ]);
  expect(otherMessages[0]?.body).toContain("Also test");
  expect(JSON.stringify(otherMessages)).not.toMatch(/remove-this|WINTER/);

  // Even an approved tool call in the first thread cannot target a task from the second.
  const sends = () => calls.filter((c) => c.name === T3_ACTIONS.send);
  await replyToCard(second.id);
  expect(sends()).toHaveLength(1);
  await replyToCard();
  expect(sends()).toHaveLength(2);
  expect(sends().at(-1)?.args.threadId).toBe(threadId);
  expect((await transcript(first.threadId)).filter((m) => m.meta.codingReply)).toHaveLength(1);
  expect(calls.filter((c) => c.name === T3_ACTIONS.start)).toHaveLength(2);

  remote.state = "completed";
  remote.settled = true;
  remote.result = `${"Changes applied. ".repeat(180)}All tests passed.`;
  await tick();
  // T3's own inbox organization has no authority over this shared discussion.
  expect((await list()).find((r) => r.id === first.id)).toMatchObject({ state: "completed", threadState: "open" });
  expect((await transcript(first.threadId)).some((m) => m.body.startsWith(remote.result))).toBe(true);
  expect((await transcript(second.threadId)).some((m) => m.body.includes("All tests passed."))).toBe(false);
  expect((await api(thread, { method: "PATCH", json: { title: "Coupons on mobile" } })).status).toBe(200);
  expect((await list()).find((r) => r.id === first.id)?.title).toBe("Coupons on mobile");
  expect((await api(`${thread}/close`, { json: {} })).status).toBe(200);
  expect((await list()).find((r) => r.id === first.id)).toMatchObject({ threadState: "closed" });
  expect((await api(`${thread}/reopen`, { json: {} })).status).toBe(200);
  expect((await list()).find((r) => r.id === first.id)).toMatchObject({ threadState: "open" });
  expect((await api(`${thread}/archive`, { json: {} })).status).toBe(200);
  expect((await list()).map((r) => r.id)).toEqual([second.id]);
  expect(await view()).toMatchObject({ canControl: false });
  expect((await api(task, { json: { action: "send", prompt: "Should be refused" } })).status).toBe(403);
  expect(sends()).toHaveLength(2);
  expect((await api(`${thread}/unarchive`, { json: {} })).status).toBe(200);
  expect(await view()).toMatchObject({ canControl: true });
  await t.db.transaction((tx) => markThreadConfidential(tx, { orgId, channelId, rootId: first.threadId }));
  expect((await api(task)).status).toBe(404);
  expect((await list()).map((r) => r.id)).toEqual([second.id]);
  expect((await api(other)).status).toBe(200);
});

const step = (position: number, type: string, text: string, extra = {}) => ({
  position,
  itemId: `item-${position}`,
  visibility: "local",
  sourceThreadId: threadId,
  type,
  status: "completed",
  title: null,
  text,
  textTruncated: false,
  updatedAt: new Date(Date.now() + position * 1000).toISOString(),
  ...extra,
});

test("a person watches the session step by step, opens a file, answers, and merges its pull request", async () => {
  const { calls, remote, api, allow, tick, member, base, t, orgId } = await setup();
  const { task, view } = await allow();
  const activity = async (after = -1) => {
    await t.db.update(schema.codingTasks).set({ stepsAt: null });
    return (await api(`${task}/activity?after=${after}`)).json();
  };
  const reads = () => calls.filter((c) => c.name === T3_ACTIONS.read && c.args.view === "activity");
  remote.activity = [
    step(0, "user_message", brief, { creationSource: "mcp" }),
    step(1, "command_execution", "$ cat src/cart/total.ts\nconst PRIVATE_OUTPUT = 1"),
    step(2, "file_change", "/home/ana/shop/src/cart/total.ts\n+2 -1\n@@ -1,1 +1,2 @@\n-old\n+new\n+line"),
    step(3, "command_execution", "$ bun test cart", { status: "running" }),
  ];
  const first = await activity();
  expect(first).toMatchObject({
    steps: [
      { position: 1, kind: "read", label: "src/cart/total.ts" },
      { position: 2, kind: "edit", label: "src/cart/total.ts", additions: 2, deletions: 1 },
      { position: 3, kind: "run", label: "bun test cart", status: "running" },
    ],
    after: 2,
    behind: false,
    state: "working",
  });
  for (const secret of [brief, "PRIVATE_OUTPUT", "/home/ana", threadId, "item-1"])
    expect(JSON.stringify(first)).not.toContain(secret);

  // Everyone in the channel watches the same read.
  const asked = reads().length;
  await Promise.all([api(`${task}/activity`), member(`${base}${task}/activity`), api(`${task}/activity`)]);
  expect(reads()).toHaveLength(asked);

  // The step that was running ends where it stands, and only what is new comes along.
  remote.activity = remote.activity.map((i) => (i.position === 3 ? { ...i, status: "failed" } : i));
  remote.activity.push(step(4, "assistant_message", "The guest cart has the same bug."));
  expect(await activity(2)).toMatchObject({
    steps: [
      { position: 3, status: "failed" },
      { position: 4, kind: "say", body: "The guest cart has the same bug." },
    ],
    after: 4,
  });
  expect(reads().at(-1)?.args).toMatchObject({ afterPosition: 2 });

  expect(await (await api(`${task}/files`)).json()).toEqual({
    files: [{ path: "src/cart/total.ts", change: "edit", additions: 2, deletions: 1 }],
    total: 1,
    from: "edits",
  });
  const file = `${task}/diff?path=${encodeURIComponent("src/cart/total.ts")}`;
  expect(await (await api(file)).json()).toEqual({
    path: "src/cart/total.ts",
    patch: "@@ -1,1 +1,2 @@\n-old\n+new\n+line",
    partial: false,
  });
  expect((await api(`${task}/diff?path=/etc/passwd`)).status).toBe(404);

  // The steps saw the question before the next poll would: the card asks at once.
  remote.state = "waiting";
  await activity(4);
  expect(await view()).toMatchObject({ state: "waiting", text: "Which coupon?" });
  expect((await api(task, { json: { action: "send", prompt: "WINTER" } })).status).toBe(200);
  expect(await activity(4)).toMatchObject({ words: [{ text: "WINTER" }] });

  remote.state = "completed";
  remote.pullFiles = [
    { filename: "src/a.ts", status: "added", additions: 1, deletions: 0, patch: "@@ -0,0 +1 @@\n+a" },
    { filename: "src/cart/total.ts", status: "modified", additions: 40, deletions: 0 },
  ];
  await tick();
  expect(await view()).toMatchObject({ prState: "open", ci: "pending" });
  // Whoever waits in the session for its checks sees them pass before the next poll.
  remote.check = "success";
  await activity(4);
  expect(await view()).toMatchObject({ prState: "open", ci: "passed", canMerge: true, kind: "task" });
  expect(await (await api(`${task}/files`)).json()).toMatchObject({
    files: [{ path: "src/cart/total.ts" }, { path: "src/a.ts", change: "create" }],
    from: "pull",
  });
  // GitHub leaves a very large patch out: say so instead of showing nothing changed.
  expect(await (await api(file)).json()).toMatchObject({ patch: "", partial: true });

  expect((await member(`${base}${task}/merge`, { json: {} })).status).toBe(403);
  remote.check = "failure";
  expect((await api(`${task}/merge`, { json: {} })).status).toBe(409);
  expect(remote.merges).toEqual([]);
  remote.check = "success";
  // Someone pushes between the reading of the checks and the merge: what nobody checked doesn't go in.
  remote.pushed = "b".repeat(40);
  expect((await api(`${task}/merge`, { json: {} })).status).toBe(409);
  expect(remote.merges).toEqual([]);
  const merged = await api(`${task}/merge`, { json: {} });
  expect(await merged.json()).toMatchObject({ prState: "merged", canMerge: false, queued: false });
  expect(remote.merges).toEqual([["PUT", { sha: "b".repeat(40), merge_method: "squash" }]]);
  const audited = await t.db.select().from(schema.auditLog).where(eq(schema.auditLog.orgId, orgId));
  expect(audited.filter((row) => row.action === "coding.merged")).toHaveLength(1);
});

test("someone who can't see the conversation can't read its session's steps, files or code", async () => {
  const { api, allow, t, base, orgId, owner, remote } = await setup("dm");
  const { task } = await allow();
  remote.activity = [step(1, "file_change", "src/a.ts\n+1 -0\n@@ -0,0 +1 @@\n+a")];
  expect((await api(`${task}/activity`)).status).toBe(200);
  const outsider = await joinByInvitation(t, owner, orgId, "outsider@example.com", { role: "member" });
  for (const path of ["/activity", "/files", "/diff?path=src%2Fa.ts"])
    expect([403, 404]).toContain((await outsider(base + task + path)).status);
});

test("a person names a session of their own: the conversation watches it, an agent reads it, only they steer it", async () => {
  const { calls, remote, api, allow, member, base, path, request, prompt, t } = await setup();
  const { task } = await allow();
  remote.own = [
    step(0, "user_message", "Make the login one screen"),
    step(1, "file_change", "/home/ana/shop/src/login.tsx\n+8 -3\n@@ -1,1 +1,2 @@\n-old\n+new"),
    step(2, "assistant_message", "The login is one screen now."),
  ].map((item) => ({ ...item, sourceThreadId: ownId }));
  const mine = (await (await api("/coding-sessions?q=")).json()) as {
    connected: boolean;
    sessions: { connectionId: string; id: string; handle: string }[];
  };
  expect(mine).toMatchObject({
    connected: true,
    sessions: [
      { id: threadId, handle: "fix-checkout", project: "demo/shop", state: "working" },
      { id: ownId, handle: "refatorar-o-login-do-app", state: "completed" },
    ],
  });
  // Someone who connected nothing has nothing to offer, not the team's list.
  expect(await (await member(`${base}/coding-sessions`)).json()).toEqual({ connected: false, sessions: [] });

  const [started, own] = mine.sessions.map(({ connectionId, id: sessionId, handle }) => ({
    connectionId,
    sessionId,
    handle,
  }));
  if (!started || !own) throw new Error("Missing sessions");
  const post = async (send: typeof api, body: string, codingRefs: unknown[]) => {
    const res = await send(path, { json: { body, codingRefs } });
    expect(res.status).toBe(201);
    return ((await res.json()) as MessageView).meta.codingRefs as
      | Record<string, { id: string; title: string }>
      | undefined;
  };
  const refs = await post(api, "look at #refatorar-o-login-do-app and #fix-checkout", [started, own]);
  // The one an agent started here is the task people already see.
  expect(refs?.["fix-checkout"]?.id).toBe(task.split("/").at(-1));
  // Its name goes with the message, to be read before the session itself is.
  expect(refs?.["refatorar-o-login-do-app"]?.title).toBe("Refatorar o login do app");
  const id = refs?.["refatorar-o-login-do-app"]?.id;
  const link = `/coding-tasks/${id}`;

  expect(await (await api(link)).json()).toMatchObject({
    kind: "link",
    title: "Refatorar o login do app",
    project: "demo/shop",
    branch: "login",
    state: "completed",
    canControl: true,
  });
  expect(await (await member(base + link)).json()).toMatchObject({ canControl: false, canMerge: false });
  expect(await (await member(`${base}${link}/activity`)).json()).toMatchObject({
    steps: [
      { kind: "me", body: "Make the login one screen" },
      { kind: "edit", label: "src/login.tsx" },
      { kind: "say", body: "The login is one screen now." },
    ],
  });
  expect((await member(base + link, { json: { action: "send", prompt: "Undo it" } })).status).toBe(403);
  expect((await api(link, { json: { action: "send", prompt: "Now the tests" } })).status).toBe(200);
  expect(calls.at(-1)).toMatchObject({ name: T3_ACTIONS.send, args: { threadId: ownId } });

  // Nobody shows a session that isn't theirs, nor one under the name of a channel.
  expect(await post((p, init) => member(base + p, init), "see #refatorar-o-login-do-app", [own])).toBeUndefined();
  expect((await api("/channels", { json: { name: "login" } })).status).toBe(201);
  expect(await post(api, "see #login", [{ ...own, handle: "login" }])).toBeUndefined();
  await t.drain();

  await request("@dev what is left in that login session?", { name: "read_coding_session", input: { session_id: id } });
  expect(prompt()).toContain(`#refatorar-o-login-do-app (session ${id})`);
  expect(prompt()).toContain("src/login.tsx +8 -3");
  expect(prompt()).not.toContain("/home/ana");
});
