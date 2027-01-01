import { afterEach, expect, test } from "bun:test";
import { eq, schema } from "@agenteschat/db";
import {
  type ConnectorDeps,
  createApiKeyConnection,
  createNativeConnectorToolSource,
  openConnectionSecret,
  type ToolContext,
} from "../src";
import { type Fixture, setup } from "./fixtures";
import { runContext } from "./mail-fixtures";

let f: Fixture;
afterEach(async () => {
  await f?.close();
  f = undefined as unknown as Fixture;
});

const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
/** A token shaped like Clarity's (a JWT); its signature is made up, as only Clarity checks it. */
const jwt = (claims: Record<string, unknown>) => `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}.c2lnbmF0dXJl`;
const TOKEN = jwt({ sub: "fixture", exp: Math.floor(Date.now() / 1000) + 86_400 });

const TRAFFIC = [
  {
    metricName: "Traffic",
    information: [{ totalSessionCount: "120", totalBotSessionCount: "4", distantUserCount: "98", OS: "Android" }],
  },
];

/** Clarity's Data Export API, in memory: every call it got and the answer it gives. */
function fakeClarity(answer: (url: URL) => Response = () => Response.json(TRAFFIC)) {
  const calls: { url: URL; auth: string | null }[] = [];
  const http = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    calls.push({ url: u, auth: new Headers(init?.headers).get("authorization") });
    return answer(u);
  }) as typeof fetch;
  return { http, calls };
}

function deps(http: typeof fetch): ConnectorDeps {
  return {
    db: f.db,
    keyWrappers: [f.keyWrapper],
    publicUrl: "https://chat.example.com",
    http,
    resolveHost: async () => ["93.184.216.34"],
  };
}

async function world(http: typeof fetch) {
  f = await setup({
    toolSources: [{ name: "native", tools: (ctx) => createNativeConnectorToolSource(deps(http)).tools(ctx) }],
  });
  return runContext(f);
}

/** A read's JSON, inside the block that marks it as outside data. */
const dataOf = (content: string) => JSON.parse(content.replace(/^<external_data[^>]*>\n|\n<\/external_data>$/g, ""));

async function call(ctx: ToolContext, name: string, input: Record<string, unknown>) {
  const r = await f.tools?.invoke(ctx, { toolUseId: `tu_${Math.random()}`, name, input });
  if (r?.type !== "result") throw new Error(`expected a result, got ${r?.type}`);
  return r.output;
}

test("a Data Export token connects without spending one of the project's 10 calls, sealed, and a wrong shape is refused", async () => {
  const clarity = fakeClarity();
  await world(clarity.http);
  const row = await createApiKeyConnection(deps(clarity.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "clarity",
    apiKey: ` ${TOKEN} `,
  });
  expect(clarity.calls).toHaveLength(0);
  expect(row).toMatchObject({ connector: "clarity", authType: "api_key", accountLabel: null });
  expect((await openConnectionSecret([f.keyWrapper], row))?.apiKey).toBe(TOKEN);
  const [stored] = await f.db
    .select({ ciphertext: schema.connectorConnections.secretCiphertext })
    .from(schema.connectorConnections)
    .where(eq(schema.connectorConnections.id, row.id));
  expect(Buffer.from(stored?.ciphertext ?? "").toString("latin1")).not.toContain(TOKEN.slice(0, 20));

  await expect(
    createApiKeyConnection(deps(clarity.http), f.owner.id, f.org.id, {
      initialAgentIds: [f.agent.id],
      connector: "clarity",
      apiKey: "not-a-token-at-all",
    }),
  ).rejects.toThrow("That isn't a Clarity token");
  const expired = jwt({ exp: Math.floor(Date.now() / 1000) - 60 });
  await expect(
    createApiKeyConnection(deps(clarity.http), f.owner.id, f.org.id, {
      initialAgentIds: [f.agent.id],
      connector: "clarity",
      apiKey: expired,
    }),
  ).rejects.toThrow("expired");
  expect(clarity.calls).toHaveLength(0);
});

test("live_insights asks for the days and dimensions with the token, and the same question within the hour costs nothing", async () => {
  const clarity = fakeClarity();
  const ctx = await world(clarity.http);
  await createApiKeyConnection(deps(clarity.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "clarity",
    apiKey: TOKEN,
  });

  const first = await call(ctx, "clarity_live_insights", { days: 2, dimensions: ["OS", "URL", "OS"] });
  expect(first.isError).toBeFalsy();
  const read = dataOf(first.content);
  expect(read).toMatchObject({ days: 2, dimensions: ["OS", "URL"], metrics: TRAFFIC });
  expect(read.reused).toBeUndefined();
  expect(clarity.calls).toHaveLength(1);
  const [sent] = clarity.calls;
  expect(`${sent?.url.origin}${sent?.url.pathname}`).toBe(
    "https://www.clarity.ms/export-data/api/v1/project-live-insights",
  );
  expect(Object.fromEntries(sent?.url.searchParams ?? [])).toEqual({
    numOfDays: "2",
    dimension1: "OS",
    dimension2: "URL",
  });
  expect(sent?.auth).toBe(`Bearer ${TOKEN}`);

  const again = dataOf((await call(ctx, "clarity_live_insights", { days: 2, dimensions: ["OS", "URL"] })).content);
  expect(again).toMatchObject({ reused: true, metrics: TRAFFIC });
  expect(clarity.calls).toHaveLength(1);
  // Another question is another call; no days is the last day.
  await call(ctx, "clarity_live_insights", {});
  expect(clarity.calls).toHaveLength(2);
  expect(Object.fromEntries(clarity.calls[1]?.url.searchParams ?? [])).toEqual({ numOfDays: "1" });

  // A dimension Clarity doesn't have, or a fourth, is refused before any call.
  const wrong = await call(ctx, "clarity_live_insights", { dimensions: ["Weather"] });
  expect(wrong.isError).toBe(true);
  expect(wrong.content).toContain("Country/Region");
  const four = await call(ctx, "clarity_live_insights", { dimensions: ["OS", "URL", "Device", "Browser"] });
  expect(four.isError).toBe(true);
  expect(clarity.calls).toHaveLength(2);
});

test("Clarity's limits and refusals in words: the day's calls used up, a removed token to reconnect", async () => {
  const limited = fakeClarity(() => new Response("Exceeded daily limit", { status: 429 }));
  const ctx = await world(limited.http);
  await createApiKeyConnection(deps(limited.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "clarity",
    apiKey: TOKEN,
  });
  const used = await call(ctx, "clarity_live_insights", { dimensions: ["Device"] });
  expect(used).toMatchObject({ isError: true, data: { code: "connector.rate_limited" } });
  expect(used.content).toContain("10 calls for today are used up");
  await f.close();

  const removed = fakeClarity(() => new Response("Unauthorized", { status: 401 }));
  const ctx2 = await world(removed.http);
  const row = await createApiKeyConnection(deps(removed.http), f.owner.id, f.org.id, {
    initialAgentIds: [f.agent.id],
    connector: "clarity",
    apiKey: TOKEN,
  });
  const out = await call(ctx2, "clarity_live_insights", { dimensions: ["Browser"] });
  expect(out).toMatchObject({ isError: true, data: { code: "connector.needs_reconnect" } });
  const [marked] = await f.db
    .select({ status: schema.connectorConnections.status })
    .from(schema.connectorConnections)
    .where(eq(schema.connectorConnections.id, row.id));
  expect(marked?.status).toBe("needs_reconnect");
});
