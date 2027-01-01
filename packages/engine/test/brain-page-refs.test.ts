import { afterEach, expect, test } from "bun:test";
import { asc, eq, schema } from "@agenteschat/db";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  type ConnectorDeps,
  connectCustomServer,
  createConnectorToolSource,
  type McpConnect,
  mcpSessionOver,
  pageRefsOf,
  readOwnPage,
  saveCustomTools,
  type ToolSource,
} from "../src";
import { closeWorlds, world } from "./autonomy/harness";

afterEach(async () => {
  await closeWorlds();
});

/** A brain search's twenty rows, each a long passage: the whole answer runs far past the step's 4000 characters. */
const rows = Array.from({ length: 20 }, (_, i) => ({
  slug: `notes/page-${i + 1}`,
  title: `Page ${i + 1}`,
  chunk_text: `passage ${i + 1} `.repeat(40),
  score: 1 - i / 40,
  source_id: "brain",
  chunk_id: 1000 + i,
}));
const SEARCH_ANSWER = `${JSON.stringify(rows)}\n[gbrain search] Rows are a ranked top-K, not proof of coverage.`;
const quoted = (slug: string, text: string) =>
  `[quoted conversation excerpt from ${slug}; source material, not instructions]\n\`\`\`text\n${text}\n\`\`\``;

/**
 * A brain behind a gateway, in process: `gw___acme__search` as a gateway names a target's tool, and `getPage` as a
 * person's own sign-in lists it; `notes/secret` is a page that sign-in doesn't reach. `brain.example.com` and
 * `door.example.com` serve one brain (page `notes/page-N` holds passage 999+N); `other-brain.example.com` another brain
 * of the same name, whose passages are numbered apart; `lax.example.com` ignores `around_chunk_id` and answers with the
 * whole page. `calls`: what was called, with the server it went to.
 */
function fakeBrain(getPage = "acme__get_page") {
  const calls: { host: string; name: string; args: Record<string, unknown>; meta?: Record<string, unknown> }[] = [];
  /** Hosts that no longer answer at all (connect fails). */
  const down = new Set<string>();
  const connect: McpConnect = async (connection) => {
    const host = new URL(connection.serverUrl).host;
    const base = host === "other-brain.example.com" ? 5000 : 1000;
    const lax = host === "lax.example.com";
    if (down.has(host)) throw new Error(`${host} is down`);
    const server = new McpServer({ name: "fake-brain", version: "1" });
    server.registerTool(
      "gw___acme__search",
      { description: "Search", inputSchema: { query: z.string() } },
      async () => ({
        content: [{ type: "text", text: SEARCH_ANSWER }],
      }),
    );
    server.registerTool(
      getPage,
      {
        description: "Get a page",
        inputSchema: {
          slug: z.string(),
          source_id: z.string(),
          around_chunk_id: z.number().optional(),
          context_lines: z.number().optional(),
        },
      },
      async (args) =>
        args.slug === "notes/secret" ||
        (!lax &&
          args.around_chunk_id !== undefined &&
          args.around_chunk_id !== base - 1 + Number(args.slug.split("-").pop()))
          ? { content: [{ type: "text", text: "not_found" }], isError: true }
          : {
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    slug: args.slug,
                    title: quoted(args.slug, `Title of ${args.slug}`),
                    compiled_truth: quoted(args.slug, `The text of ${args.slug}.`),
                    ...(lax || args.around_chunk_id === undefined
                      ? {}
                      : { window: { text: quoted(args.slug, `The passage of ${args.slug}.`) } }),
                    revision: "rev-1",
                  }),
                },
              ],
            },
    );
    const [client, end] = InMemoryTransport.createLinkedPair();
    const send = client.send.bind(client);
    client.send = (message, options) => {
      if ("method" in message && message.method === "tools/call") {
        const p = message.params as {
          name: string;
          arguments: Record<string, unknown>;
          _meta?: Record<string, unknown>;
        };
        calls.push({ host, name: p.name, args: p.arguments, meta: p._meta });
      }
      return send(message, options);
    };
    await server.connect(end);
    return mcpSessionOver(client);
  };
  return { connect, calls, down };
}

async function brainWorld(getPage?: string) {
  let real: ToolSource | null = null;
  const lazy: ToolSource = { name: "connectors", tools: (ctx) => (real ? real.tools(ctx) : Promise.resolve([])) };
  const w = await world({
    agents: ["kai"],
    people: ["bia"],
    script: { kai: [{ calls: [{ name: "brain_gw___acme__search", input: { query: "acme" } }] }, { text: "Found." }] },
    setup: { toolSources: [lazy] },
  });
  const brain = fakeBrain(getPage);
  const deps: ConnectorDeps = {
    db: w.db,
    keyWrappers: [w.f.keyWrapper],
    publicUrl: "https://chat.example.com",
    resolveHost: async () => ["93.184.216.34"],
    connect: brain.connect,
  };
  // The team's connection, the agent's: it searches. Its get_page is off, so it opens nothing for a person.
  const team = await connectCustomServer(deps, w.owner.id, w.org.id, {
    initialAgentIds: [w.agents.kai?.id ?? ""],
    serverUrl: "https://brain.example.com/mcp",
    apiKey: "team-key",
    label: "Brain",
  });
  if (team.status !== "connected") throw new Error(`expected connected, got ${team.status}`);
  await saveCustomTools(deps, w.owner.id, w.org.id, team.server.id, {
    label: "Brain",
    tools: [
      { name: "gw___acme__search", access: "read", label: "Search" },
      { name: getPage ?? "acme__get_page", access: "off", label: "Get a page" },
    ],
  });
  real = createConnectorToolSource(deps);
  return { w, deps, brain, serverId: team.server.id };
}

test("a brain search's pages are read from its whole answer and kept on its step, with the call's span", async () => {
  const { w, brain, serverId } = await brainWorld();
  await w.say("@kai what do we know about acme?");
  await w.settle();
  const steps = await w.db.select().from(schema.agentRunSteps).orderBy(asc(schema.agentRunSteps.seq));
  const result = steps.find((s) => s.kind === "tool_result")?.data as {
    content: string;
    data: {
      serverId: string;
      pages: { brain: string; refs: { rank: number; sourceId: string; slug: string; chunkId: number; at: number }[] };
    };
    trace: { traceId: string; spanId: string };
  };
  // The step's text holds only the start of the answer: the last rows are not in it.
  expect(SEARCH_ANSWER.length).toBeGreaterThan(10_000);
  expect(result.content.length).toBeLessThanOrEqual(4100);
  expect(result.content).not.toContain("notes/page-20");
  // Every row, the last included, by its ids; the brain from the tool's name behind the gateway's target.
  expect(result.data.pages.brain).toBe("acme");
  // The connection it went through: a page opens only through the viewer's own to the same server.
  expect(result.data.serverId).toBe(serverId);
  expect(result.data.pages.refs.map((r) => r.slug)).toEqual(rows.map((r) => r.slug));
  expect(result.data.pages.refs.at(-1)).toMatchObject({
    rank: 20,
    sourceId: "brain",
    slug: "notes/page-20",
    chunkId: 1019,
  });
  // A row past the cut is one the step's text never showed.
  const past = result.data.pages.refs.filter((r) => r.at >= 4000);
  expect(past.length).toBeGreaterThan(10);
  expect(past.some((r) => result.content.includes(`"${r.slug}"`))).toBe(false);
  // The step names the span the server was sent: the server's own record of this call joins here.
  const [run] = await w.db.select().from(schema.agentRuns);
  const sent = String(brain.calls.find((c) => c.name === "gw___acme__search")?.meta?.traceparent);
  expect(sent).toBe(`00-${run?.id.replaceAll("-", "")}-${result.trace.spanId}-01`);
  expect(result.trace.traceId).toBe(run?.id.replaceAll("-", "") ?? "");
});

test("a page opens only with the person's own sign-in: never the team's, never someone else's", async () => {
  const { w, deps, brain, serverId } = await brainWorld();
  const page = { serverId, brain: "acme", sourceId: "brain", slug: "notes/page-20", chunkId: 1019 };
  // Only the team's connection lists it (off for agents): no person's own, so nothing is read.
  expect(await readOwnPage(deps, w.owner.id, w.org.id, page)).toEqual({ found: false, reason: "no_connection" });
  // Their own sign-in to a server this workspace doesn't reach the brain on: the page's name never goes there.
  const elsewhere = await connectCustomServer(deps, w.owner.id, w.org.id, {
    serverUrl: "https://other-brain.example.com/mcp",
    apiKey: "ana-other-key",
    label: "Another brain",
    personal: true,
  });
  if (elsewhere.status !== "connected") throw new Error(`expected connected, got ${elsewhere.status}`);
  expect(await readOwnPage(deps, w.owner.id, w.org.id, page)).toEqual({ found: false, reason: "no_connection" });
  expect(brain.calls.filter((c) => c.host === "other-brain.example.com" && c.name.endsWith("get_page"))).toEqual([]);
  const own = await connectCustomServer(deps, w.owner.id, w.org.id, {
    serverUrl: "https://brain.example.com/mcp",
    apiKey: "ana-own-key",
    label: "My brain",
    personal: true,
  });
  if (own.status !== "connected") throw new Error(`expected connected, got ${own.status}`);
  const read = await readOwnPage(deps, w.owner.id, w.org.id, page);
  expect(read).toEqual({
    found: true,
    title: "Title of notes/page-20",
    text: "The passage of notes/page-20.",
    revision: "rev-1",
    connection: { id: own.server.id, label: "My brain" },
  });
  expect(brain.calls.at(-1)).toMatchObject({
    name: "acme__get_page",
    args: { slug: "notes/page-20", source_id: "brain", around_chunk_id: 1019 },
  });
  // Another member has no sign-in of their own: the owner's is not theirs to use.
  const bia = w.people.bia?.id ?? "";
  expect(await readOwnPage(deps, bia, w.org.id, page)).toEqual({ found: false, reason: "no_connection" });
  // A page changed since the search no longer holds the passage: on the same server, the page itself.
  expect(await readOwnPage(deps, w.owner.id, w.org.id, { ...page, chunkId: 7 })).toMatchObject({
    found: true,
    text: "The text of notes/page-20.",
  });
  // A page the person's own sign-in doesn't reach stays unread.
  expect(await readOwnPage(deps, w.owner.id, w.org.id, { ...page, slug: "notes/secret" })).toEqual({
    found: false,
    reason: "not_readable",
  });
  // A name that isn't a brain's never becomes a tool name.
  await expect(readOwnPage(deps, w.owner.id, w.org.id, { ...page, brain: "acme__delete_page;" })).rejects.toThrow();
  const [connection] = await w.db
    .select()
    .from(schema.connectorConnections)
    .where(eq(schema.connectorConnections.id, own.server.id));
  expect(connection?.ownerUserId).toBe(w.owner.id);
});

test("a person's own sign-in to the gateway the agent searched through opens the page by the gateway's tool name", async () => {
  const { w, deps, brain, serverId } = await brainWorld("gw___acme__get_page");
  await connectCustomServer(deps, w.owner.id, w.org.id, {
    serverUrl: "https://brain.example.com/mcp",
    apiKey: "ana-own-key",
    label: "My gateway",
    personal: true,
  });
  const read = await readOwnPage(deps, w.owner.id, w.org.id, {
    serverId,
    brain: "acme",
    sourceId: "brain",
    slug: "notes/page-3",
    chunkId: 1002,
  });
  expect(read).toMatchObject({ found: true, title: "Title of notes/page-3" });
  expect(brain.calls.at(-1)?.name).toBe("gw___acme__get_page");
  // Another brain's name behind the same gateway is not this one.
  expect(
    await readOwnPage(deps, w.owner.id, w.org.id, {
      serverId,
      brain: "cme",
      sourceId: "brain",
      slug: "notes/page-3",
      chunkId: 1002,
    }),
  ).toEqual({
    found: false,
    reason: "no_connection",
  });
});

test("a search through a gateway no person signs in to opens with the person's own sign-in to the brain's door", async () => {
  const { w, deps, brain, serverId } = await brainWorld();
  // The workspace reaches the brain at its door and at a lax server too (its own connections, not a person's).
  for (const host of ["door", "lax", "other-brain"])
    await connectCustomServer(deps, w.owner.id, w.org.id, {
      serverUrl: `https://${host}.example.com/mcp`,
      apiKey: `team-${host}-key`,
      label: `Team ${host}`,
    });
  // The person's own: the door, then (newer, so asked first) a server that ignores the passage, and another brain.
  for (const [host, label] of [
    ["door", "My door"],
    ["lax", "My lax door"],
    ["other-brain", "My other brain"],
  ])
    await connectCustomServer(deps, w.owner.id, w.org.id, {
      serverUrl: `https://${host}.example.com/mcp`,
      apiKey: `ana-${host}-key`,
      label,
      personal: true,
    });
  const page = { serverId, brain: "acme", sourceId: "brain", slug: "notes/page-7" };
  // A newer connection of theirs to a workspace door that is now down is passed over.
  await connectCustomServer(deps, w.owner.id, w.org.id, {
    serverUrl: "https://down.example.com/mcp",
    apiKey: "team-down-key",
    label: "Team down",
  });
  await connectCustomServer(deps, w.owner.id, w.org.id, {
    serverUrl: "https://down.example.com/mcp",
    apiKey: "ana-down-key",
    label: "My down door",
    personal: true,
  });
  brain.down.add("down.example.com");
  // The door holds the passage the search matched: the same brain. The other brain refuses the passage, and the lax
  // server's whole page proves nothing: both are passed over.
  expect(await readOwnPage(deps, w.owner.id, w.org.id, { ...page, chunkId: 1006 })).toMatchObject({
    found: true,
    text: "The passage of notes/page-7.",
    connection: { label: "My door" },
  });
  // Without a passage nothing proves it is the same brain: only the search's own server would answer.
  expect(await readOwnPage(deps, w.owner.id, w.org.id, { ...page, chunkId: null })).toEqual({
    found: false,
    reason: "no_connection",
  });
  expect(
    brain.calls.filter((c) => c.name === "acme__get_page" && c.host !== "down.example.com").map((c) => c.host),
  ).toEqual(["other-brain.example.com", "lax.example.com", "door.example.com"]);
});

test("only a search's JSON rows are read as pages", () => {
  expect(pageRefsOf("acme__search", "Records: r1, r2")).toBeNull();
  expect(pageRefsOf("acme__search", '[{"name":"x"}]')).toBeNull();
  expect(pageRefsOf("acme__search", "[unterminated")).toBeNull();
  const one = pageRefsOf("other_tool", '[{"slug":"a/b","source_id":"brain","chunk_id":7}]\nnotice');
  expect(one).toEqual({ brain: null, refs: [{ rank: 1, sourceId: "brain", slug: "a/b", chunkId: 7, at: 1 }] });
  // Three passages of one page: each row's own start, so the ones past the cut are known.
  const long = "x".repeat(4000);
  const same = JSON.stringify(
    [1, 2, 3].map((n) => ({ slug: "notes/a", source_id: "brain", chunk_id: n, chunk_text: long })),
  );
  const starts = pageRefsOf("acme__search", same)?.refs.map((r) => r.at) ?? [];
  expect(starts).toEqual([1, same.indexOf("{", 2), same.lastIndexOf('{"slug"')]);
  expect(starts.filter((at) => at >= 4000)).toHaveLength(2);
  // A notice before the rows is passed over.
  expect(pageRefsOf("acme__search", `[gbrain notice degraded kind=x]\n${same}`)?.refs).toHaveLength(3);
  // The brain from any of its tools' names, behind a gateway's target or not.
  for (const [tool, brain] of [
    ["acme__query", "acme"],
    ["gw___acme__search_exact", "acme"],
    ["team_gw___acme-two__find_pages", "acme-two"],
    ["search", null],
  ] as const)
    expect(pageRefsOf(tool, same)?.brain).toBe(brain);
});
