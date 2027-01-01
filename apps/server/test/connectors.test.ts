import { afterEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeComposioClient, createFakeErrorReporter, createFakeMailConnector } from "@agenteschat/adapters";
import { eq, schema } from "@agenteschat/db";
import { desktopBackLink, type McpConnect, mcpPreset } from "@agenteschat/engine";
import { browser, createTestServer, joinByInvitation, ORIGIN, seedOrg, signUp, type TestServer } from "./harness";

let t: TestServer;
afterEach(() => t.close());

test("connectors API: catalog, API-key connection (masked), agent scopes, OAuth start and callback", async () => {
  let challenge = "";
  const http = (async (_url: string, init?: RequestInit) => {
    const form = new URLSearchParams(String(init?.body));
    const ok =
      createHash("sha256")
        .update(form.get("code_verifier") ?? "")
        .digest("base64url") === challenge;
    return ok
      ? Response.json({ access_token: "gho_live", expires_in: 3600 })
      : Response.json({ error: "bad" }, { status: 400 });
  }) as unknown as typeof fetch;
  t = await createTestServer({
    http,
    env: { CONNECTOR_GITHUB_CLIENT_ID: "gh-id", CONNECTOR_GITHUB_CLIENT_SECRET: "gh-secret" },
  });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId, agentId } = await seedOrg(owner);

  const catalog = (await (await owner("/api/app/connectors/catalog")).json()) as {
    connectors: { id: string; oauthConfigured: boolean; scopes: { id: string; sensitive: boolean }[] }[];
    builtinScopes: { id: string }[];
  };
  const github = catalog.connectors.find((c) => c.id === "github");
  expect(github?.oauthConfigured).toBe(true);
  expect(github?.scopes.find((s) => s.id === "github:pr.merge")?.sensitive).toBe(true);
  // No Linear OAuth app here: Linear is the one-click MCP server.
  expect(catalog.connectors.find((c) => c.id === "linear")).toMatchObject({ kind: "remote_mcp" });
  expect(catalog.builtinScopes.map((s) => s.id)).toContain("context:read");

  const created = await owner(`/api/app/organizations/${orgId}/connectors`, {
    json: { connector: "sentry", apiKey: "sntrys_secret_value" },
  });
  expect(created.status).toBe(201);
  const sentry = (await created.json()) as { id: string };
  const listed = await (await owner(`/api/app/organizations/${orgId}/connectors`)).text();
  expect(listed).toContain(sentry.id);
  expect(listed).not.toContain("sntrys_secret_value");
  // Connected with nobody picked: no agent has it.
  const access = (await (await owner(`/api/app/organizations/${orgId}/agents/${agentId}/access`)).json()) as {
    connectors: { connectionId: string; state: string }[];
  };
  expect(access.connectors.find((c) => c.connectionId === sentry.id)?.state).toBe("off");
  // Connected for the agents picked before: none here, and an id that isn't one is refused.
  const linear = (initialAgentIds: string[]) =>
    owner(`/api/app/organizations/${orgId}/connectors`, {
      json: { connector: "linear", apiKey: "example-key", initialAgentIds },
    });
  expect((await linear(["ada"])).status).toBe(400);
  const picked = await linear([]);
  expect(picked.status).toBe(201);
  const { id: linearId } = (await picked.json()) as { id: string };
  const after = (await (await owner(`/api/app/organizations/${orgId}/agents/${agentId}/access`)).json()) as {
    connectors: { connectionId: string; state: string }[];
  };
  expect(after.connectors.find((c) => c.connectionId === linearId)?.state).not.toBe("granted");

  const put = await owner(`/api/app/organizations/${orgId}/agents/${agentId}/scopes`, {
    method: "PUT",
    json: {
      scopes: [
        { connectionId: sentry.id, scope: "sentry:issues.read" },
        { connectionId: null, scope: "context:read" },
      ],
    },
  });
  expect(put.status).toBe(200);
  expect(
    (
      await owner(`/api/app/organizations/${orgId}/agents/${agentId}/scopes`, {
        method: "PUT",
        json: { scopes: [{ connectionId: sentry.id, scope: "github:pr.merge" }] },
      })
    ).status,
  ).toBe(400);

  const start = (await (
    await owner(`/api/app/organizations/${orgId}/connectors/github/oauth/start`, { json: { returnTo: "/settings" } })
  ).json()) as { authorizeUrl: string };
  const url = new URL(start.authorizeUrl);
  challenge = url.searchParams.get("code_challenge") ?? "";
  const back = await owner(`/api/app/connectors/oauth/callback?state=${url.searchParams.get("state")}&code=abc`);
  expect(back.status).toBe(302);
  expect(back.headers.get("location")).toBe("http://localhost:3000/settings?connected=github&outcome=connected");
  const conns = (await (await owner(`/api/app/organizations/${orgId}/connectors`)).json()) as {
    connections: { connector: string; authType: string }[];
  };
  expect(conns.connections.map((c) => [c.connector, c.authType]).sort()).toEqual([
    ["github", "oauth"],
    ["linear", "api_key"],
    ["sentry", "api_key"],
  ]);
  // Replaying the callback (a reload, Back) fails and says why with a code: the state is used, so it lands on the start.
  const replay = await owner(`/api/app/connectors/oauth/callback?state=${url.searchParams.get("state")}&code=abc`);
  expect(replay.headers.get("location")).toBe("http://localhost:3000/?connector_error=used");
});

test("connectors API: the phone app's OAuth hands the code back to the app, which finishes with its session", async () => {
  let challenge = "";
  const http = (async (_url: string, init?: RequestInit) => {
    const form = new URLSearchParams(String(init?.body));
    const ok =
      createHash("sha256")
        .update(form.get("code_verifier") ?? "")
        .digest("base64url") === challenge;
    return ok
      ? Response.json({ access_token: "gho_live", expires_in: 3600 })
      : Response.json({ error: "bad" }, { status: 400 });
  }) as unknown as typeof fetch;
  t = await createTestServer({
    http,
    // A second person (the stranger below) signs up too.
    env: { ALLOW_SIGNUP: "true", CONNECTOR_GITHUB_CLIENT_ID: "gh-id", CONNECTOR_GITHUB_CLIENT_SECRET: "gh-secret" },
  });
  // The phone app: our cookie, no Origin, the app's header.
  const app = browser(t);
  await signUp(app, "owner@example.com");
  const { orgId } = await seedOrg(app);
  const mobile = { origin: null, headers: { "x-agentes-client": "mobile" } };
  const start = async (returnTo: string) => {
    const res = await app(`/api/app/organizations/${orgId}/connectors/github/oauth/start`, {
      ...mobile,
      json: { returnTo },
    });
    expect(res.status).toBe(200);
    const url = new URL(((await res.json()) as { authorizeUrl: string }).authorizeUrl);
    challenge = url.searchParams.get("code_challenge") ?? "";
    return url.searchParams.get("state") ?? "";
  };

  // The system browser comes back without our session: the callback only hands state and code to the app.
  const state = await start("app:connectors");
  const systemBrowser = browser(t);
  const back = await systemBrowser(`/api/app/connectors/oauth/callback?state=${state}&code=abc`, { origin: null });
  expect(back.status).toBe(302);
  const deepLink = new URL(back.headers.get("location") ?? "");
  expect(`${deepLink.protocol}//${deepLink.host}${deepLink.pathname}`).toBe("agenteschat://connectors/oauth");
  expect(deepLink.searchParams.get("state")).toBe(state);
  expect(deepLink.searchParams.get("code")).toBe("abc");
  const none = (await (await app(`/api/app/organizations/${orgId}/connectors`, mobile)).json()) as {
    connections: unknown[];
  };
  expect(none.connections).toHaveLength(0);

  // Someone else can't finish it (the state stays bound to who started it, and stays usable).
  const stranger = browser(t);
  await signUp(stranger, "stranger@example.com");
  const stolen = await stranger(`/api/app/organizations/${orgId}/connectors/oauth/complete`, {
    ...mobile,
    json: { state, code: "abc" },
  });
  expect([403, 404]).toContain(stolen.status);

  // The app finishes with its own session.
  const done = await app(`/api/app/organizations/${orgId}/connectors/oauth/complete`, {
    ...mobile,
    json: { state, code: "abc" },
  });
  expect(done.status).toBe(200);
  expect(((await done.json()) as { connector: string }).connector).toBe("github");
  const conns = (await (await app(`/api/app/organizations/${orgId}/connectors`, mobile)).json()) as {
    connections: { connector: string; authType: string }[];
  };
  expect(conns.connections.map((c) => [c.connector, c.authType])).toEqual([["github", "oauth"]]);
  // Once only.
  const replay = await app(`/api/app/organizations/${orgId}/connectors/oauth/complete`, {
    ...mobile,
    json: { state, code: "abc" },
  });
  expect(replay.status).toBe(404);

  // A web authorization can't be finished through the app's route.
  const webState = await start("/settings");
  const crossed = await app(`/api/app/organizations/${orgId}/connectors/oauth/complete`, {
    ...mobile,
    json: { state: webState, code: "abc" },
  });
  expect(crossed.status).toBe(404);

  // Refused at the provider: the app hears why, and of which sign-in.
  const refused = await start("app:connectors");
  const no = await systemBrowser(`/api/app/connectors/oauth/callback?state=${refused}&error=access_denied`, {
    origin: null,
  });
  expect(no.headers.get("location")).toBe(`agenteschat://connectors/oauth?error=access_denied&state=${refused}`);

  // Started in the desktop app's window: the browser hands it back to the app, with the organization, and the
  // window finishes with its own session, landing where it started.
  const desktop = await start("desktop:/org/x/settings/connectors");
  const toDesktop = await systemBrowser(`/api/app/connectors/oauth/callback?state=${desktop}&code=abc`, {
    origin: null,
  });
  // Through the browser's page that says where the person went (the tab no longer stands on the provider's page).
  const toPage = new URL(toDesktop.headers.get("location") ?? "");
  expect(toPage.pathname).toBe("/desktop/back");
  expect(toPage.search).toBe("");
  const desktopLink = new URL(desktopBackLink(toPage.href));
  expect(`${desktopLink.protocol}//${desktopLink.host}${desktopLink.pathname}`).toBe(
    "agenteschat://desktop/connectors/oauth",
  );
  expect(desktopLink.searchParams.get("org")).toBe(orgId);
  expect(desktopLink.searchParams.get("state")).toBe(desktop);
  const stolenDesktop = await stranger(`/api/app/organizations/${orgId}/connectors/oauth/complete`, {
    ...mobile,
    json: { state: desktop, code: "abc" },
  });
  expect([403, 404]).toContain(stolenDesktop.status);
  const fromWindow = await app(`/api/app/organizations/${orgId}/connectors/oauth/complete`, {
    ...mobile,
    json: { state: desktop, code: "abc" },
  });
  expect(fromWindow.status).toBe(200);
  expect(await fromWindow.json()).toMatchObject({ connector: "github", returnTo: "/org/x/settings/connectors" });
  const refusedDesktop = await start("desktop:/org/x/settings/connectors");
  const noDesktop = await systemBrowser(
    `/api/app/connectors/oauth/callback?state=${refusedDesktop}&error=access_denied`,
    { origin: null },
  );
  expect(desktopBackLink(noDesktop.headers.get("location") ?? "")).toBe(
    `agenteschat://desktop/connectors/oauth?org=${orgId}&error=access_denied`,
  );

  // A web callback without our session: the sign-in page first, which comes back to it to finish.
  const webAgain = await start("/settings");
  const signedOut = await systemBrowser(`/api/app/connectors/oauth/callback?state=${webAgain}&code=abc`, {
    origin: null,
  });
  // A path: the sign-in page at the origin the browser asked.
  const signedOutAt = signedOut.headers.get("location") ?? "";
  expect(signedOutAt).toStartWith("/login?");
  const signIn = new URL(signedOutAt, "http://localhost:3000");
  expect(signIn.searchParams.get("redirect")).toBe(`/api/app/connectors/oauth/callback?state=${webAgain}&code=abc`);
  const finished = await app(signIn.searchParams.get("redirect") ?? "", { origin: null });
  expect(finished.headers.get("location")).toBe("http://localhost:3000/settings?connected=github&outcome=reconnected");
});

test("a connector's return that didn't connect lands where it started, with why as a code, never words", async () => {
  t = await createTestServer({
    http: (async () => Response.json({ error: "bad" }, { status: 400 })) as unknown as typeof fetch,
    env: { ALLOW_SIGNUP: "true", CONNECTOR_GITHUB_CLIENT_ID: "gh-id", CONNECTOR_GITHUB_CLIENT_SECRET: "gh-secret" },
  });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId } = await seedOrg(owner);
  const start = async () => {
    const res = await owner(`/api/app/organizations/${orgId}/connectors/github/oauth/start`, {
      json: { returnTo: `/org/${orgId}/settings/connectors` },
    });
    return new URL(((await res.json()) as { authorizeUrl: string }).authorizeUrl).searchParams.get("state") ?? "";
  };
  const landing = `http://localhost:3000/org/${orgId}/settings/connectors?connector_error=`;
  const back = async (who: typeof owner, query: string) =>
    (await who(`/api/app/connectors/oauth/callback?${query}`)).headers.get("location") ?? "";

  // The provider said no: cancelled, nothing changed.
  expect(await back(owner, `state=${await start()}&error=access_denied&error_description=The+user+denied`)).toBe(
    `${landing}cancelled`,
  );
  // Neither a code nor a reason.
  expect(await back(owner, `state=${await start()}`)).toBe(`${landing}failed`);
  // Another account in this browser: finish with the one that started it.
  const other = browser(t);
  await signUp(other, "other@example.com");
  expect(await back(other, `state=${await start()}&code=abc`)).toBe(`${landing}other_account`);
  // The provider refused the code (its token endpoint): it failed, and the server logs why.
  expect(await back(owner, `state=${await start()}&code=abc`)).toBe(`${landing}failed`);
  // A state nobody can read any more lands on the start.
  expect(await back(owner, "state=forged&code=abc")).toBe("http://localhost:3000/?connector_error=expired");
});

test("the provider refusing this server's OAuth app: `misconfigured` with the connector, reported as an error", async () => {
  const errors = createFakeErrorReporter();
  t = await createTestServer({
    http: (async () => Response.json({ error: "invalid_client" }, { status: 401 })) as unknown as typeof fetch,
    env: { CONNECTOR_GITHUB_CLIENT_ID: "gh-id", CONNECTOR_GITHUB_CLIENT_SECRET: "not-the-real-secret" },
    errors,
  });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId } = await seedOrg(owner);
  const start = async (returnTo: string) => {
    const res = await owner(`/api/app/organizations/${orgId}/connectors/github/oauth/start`, { json: { returnTo } });
    return new URL(((await res.json()) as { authorizeUrl: string }).authorizeUrl).searchParams.get("state") ?? "";
  };
  const logged = () => errors.reports.map((r) => r.tags.log);

  const page = `/org/${orgId}/settings/connectors`;
  const back = await owner(`/api/app/connectors/oauth/callback?state=${await start(page)}&code=abc`);
  expect(back.headers.get("location")).toBe(
    `http://localhost:3000${page}?connector_error=misconfigured&connector=github`,
  );
  expect(logged()).toEqual(["connector oauth failed"]);
  expect(String(errors.reports[0]?.error)).toContain("invalid_client");
  // The phone's (or the desktop window's) finish: its code and the provider's name, reported too.
  const phone = await owner(`/api/app/organizations/${orgId}/connectors/oauth/complete`, {
    json: { state: await start("app:connectors"), code: "abc" },
  });
  expect(phone.status).toBe(500);
  expect(((await phone.json()) as { error: unknown }).error).toMatchObject({
    code: "connector.misconfigured",
    params: { provider: "GitHub" },
  });
  expect(logged()).toEqual(["connector oauth failed", "unhandled error"]);
});

type Listed = {
  id: string;
  kind: string;
  category: string;
  serverUrl: string;
  available: boolean;
  soon: boolean;
  via?: string;
  iconUrl: string | null;
  brandColor: string | null;
};

test("catalog: one list of our connectors and the one-click MCP servers, one entry per service, brand icons", async () => {
  t = await createTestServer();
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { connectors } = (await (await owner("/api/app/connectors/catalog")).json()) as { connectors: Listed[] };
  const ids = connectors.map((c) => c.id);
  expect(new Set(ids).size).toBe(ids.length);
  const byId = (id: string) => connectors.find((c) => c.id === id);
  expect(byId("notion")).toMatchObject({
    kind: "remote_mcp",
    category: "docs",
    serverUrl: "https://mcp.notion.com/mcp",
    available: true,
    iconUrl: "/connectors/notion.svg",
    brandColor: null,
  });
  expect(byId("zapier")).toMatchObject({ category: "automation", brandColor: "#FF4F00" });
  expect(byId("stripe")?.category).toBe("payments");
  // Linear and Sentry are in both lists: without an OAuth app here, the one-click server wins.
  expect(byId("linear")).toMatchObject({ kind: "remote_mcp", serverUrl: "https://mcp.linear.app/mcp" });
  expect(byId("sentry")?.kind).toBe("remote_mcp");
  // Ours: GitHub (API key at least). Google Drive goes through Composio, which this server doesn't have: no address
  // to type, listed as unavailable (the apps hide it).
  expect(byId("github")).toMatchObject({ kind: "catalog", category: "dev", available: true });
  expect(byId("drive")).toMatchObject({
    kind: "remote_mcp",
    via: "composio",
    available: false,
    serverUrl: "https://backend.composio.dev/api/v3.1/toolkits/googledrive",
    iconUrl: "/connectors/googledrive.svg",
  });
  expect(connectors.some((c) => "needsServerUrl" in c)).toBe(false);
  // A one-color mark (Square's black) and two in their makers' colors.
  expect(byId("square")).toMatchObject({ iconUrl: "/connectors/square.svg", brandColor: null });
  expect(byId("paypal")).toMatchObject({ iconUrl: "/brands/paypal.svg", brandColor: null });
  expect(byId("canva")).toMatchObject({ iconUrl: "/brands/canva.svg", brandColor: null });
  // Every connector in the catalog has its mark, a file in the web app: none is left a monogram.
  const publicDir = new URL("../../web/public", import.meta.url).pathname;
  for (const c of connectors) {
    expect([c.id, c.iconUrl !== null && existsSync(`${publicDir}${c.iconUrl}`)]).toEqual([c.id, true]);
  }
});

test("catalog on the Cloud: no API key for Intercom's servers (US and EU), whose terms forbid asking for one; the others keep it", async () => {
  t = await createTestServer({ env: { PUBLIC_URL: "https://app.agentes.chat" } });
  const owner = browser(t);
  const signedUp = await owner("/api/auth/sign-up/email", {
    json: { email: "owner@example.com", password: "correct horse battery", name: "owner" },
    origin: "https://app.agentes.chat",
  });
  expect(signedUp.status).toBe(200);
  const { connectors } = (await (await owner("/api/app/connectors/catalog")).json()) as {
    connectors: { id: string; auth: string[] }[];
  };
  const auth = (id: string) => connectors.find((c) => c.id === id)?.auth;
  expect(["intercom", "intercom-eu", "linear"].map(auth)).toEqual([["oauth"], ["oauth"], ["oauth", "api_key"]]);
});

test("one-click servers that haven't approved agentes.chat: `soon`, refused by id; by address, they say why", async () => {
  const asked: string[] = [];
  // Asana's MCP OAuth, as it answered on 2026-10-31: its registration refuses our redirect URI.
  const http = (async (input: string | URL) => {
    const url = String(input);
    asked.push(url);
    if (url === "https://mcp.asana.com/mcp") {
      return new Response("", {
        status: 401,
        headers: {
          "www-authenticate": 'Bearer resource_metadata="https://mcp.asana.com/.well-known/oauth-protected-resource"',
        },
      });
    }
    if (url === "https://mcp.asana.com/.well-known/oauth-protected-resource") {
      return Response.json({ resource: "https://mcp.asana.com/mcp", authorization_servers: ["https://mcp.asana.com"] });
    }
    if (url === "https://mcp.asana.com/.well-known/oauth-authorization-server") {
      return Response.json({
        issuer: "https://mcp.asana.com",
        authorization_endpoint: "https://mcp.asana.com/authorize",
        token_endpoint: "https://mcp.asana.com/token",
        registration_endpoint: "https://mcp.asana.com/register",
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (url === "https://mcp.asana.com/register") {
      return Response.json(
        { error: "invalid_redirect_uri", error_description: "One or more redirect URIs are not allowed" },
        { status: 400 },
      );
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
  t = await createTestServer({ http, resolveHost: async () => ["93.184.216.34"] });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId } = await seedOrg(owner);
  const { presets } = (await (await owner(`/api/app/organizations/${orgId}/connectors/presets`)).json()) as {
    presets: { id: string; soon: boolean }[];
  };
  const soon = (id: string) => presets.find((p) => p.id === id)?.soon;
  expect(["asana", "vercel", "figma", "linear", "calendly"].map(soon)).toEqual([true, true, true, false, false]);
  // Vercel takes an app on the person's computer (ADR 0299), and stays `soon` until a real sign-in proves it.
  expect(presets.find((p) => p.id === "vercel")).toMatchObject({ soon: true, viaComputer: true });
  const { connectors } = (await (await owner("/api/app/connectors/catalog")).json()) as { connectors: Listed[] };
  expect(connectors.find((c) => c.id === "asana")).toMatchObject({ available: false, soon: true });
  expect(connectors.find((c) => c.id === "notion")).toMatchObject({ available: true, soon: false });

  // By its id: refused before anything reaches the vendor (an older client still showing it as one click).
  const byId = await owner(`/api/app/organizations/${orgId}/connectors/presets/asana/connect`, { json: {} });
  expect(byId.status).toBe(400);
  expect(((await byId.json()) as { error: { code: string } }).error.code).toBe("connector.not_approved");
  expect(asked).toEqual([]);

  // By its address: the usual path, and the answer says the vendor only lets in apps it approved.
  const byAddress = await owner(`/api/app/organizations/${orgId}/connectors/custom`, {
    json: { serverUrl: "https://mcp.asana.com/mcp", label: "Asana" },
  });
  expect(await byAddress.json()).toEqual({
    status: "needs_key",
    reason: "not_approved",
    detail: "invalid_redirect_uri: One or more redirect URIs are not allowed",
  });
  expect(asked).toContain("https://mcp.asana.com/register");
});

test("Meta Ads without this server's Meta app: one click, refused registration, then the admin's own app (its secret never returned)", async () => {
  const ADS = "https://mcp.facebook.com/ads";
  const http = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === ADS && init?.method === "POST") {
      return new Response("", {
        status: 401,
        headers: {
          "www-authenticate":
            'Bearer resource_metadata="https://mcp.facebook.com/.well-known/oauth-protected-resource/ads"',
        },
      });
    }
    if (url === "https://mcp.facebook.com/.well-known/oauth-protected-resource/ads") {
      return Response.json({
        resource: ADS,
        authorization_servers: ["https://www.facebook.com/ads"],
        scopes_supported: ["ads_read"],
      });
    }
    if (url === "https://www.facebook.com/.well-known/oauth-authorization-server/ads") {
      return Response.json({
        issuer: "https://www.facebook.com/ads",
        authorization_endpoint: "https://www.facebook.com/v27.0/dialog/oauth",
        token_endpoint: "https://graph.facebook.com/v27.0/oauth/access_token",
        registration_endpoint: "https://mcp.facebook.com/.well-known/register/ads",
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
    }
    if (url === "https://mcp.facebook.com/.well-known/register/ads") {
      return Response.json({ error: "invalid_client_metadata" }, { status: 400 });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
  t = await createTestServer({ http, resolveHost: async () => ["93.184.216.34"] });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId } = await seedOrg(owner);
  const { connectors } = (await (await owner("/api/app/connectors/catalog")).json()) as { connectors: Listed[] };
  expect(connectors.find((c) => c.id === "meta-ads")).toMatchObject({
    kind: "remote_mcp",
    available: true,
    soon: false,
  });
  const connect = () => owner(`/api/app/organizations/${orgId}/connectors/presets/meta-ads/connect`, { json: {} });
  expect(await (await connect()).json()).toEqual({
    status: "needs_key",
    reason: "not_approved",
    detail: "invalid_client_metadata",
  });

  const path = `/api/app/organizations/${orgId}/connector-oauth-clients`;
  const member = await joinByInvitation(t, owner, orgId, "ada@example.com", { role: "member" });
  const refused = await member(path, { method: "PUT", json: { serverUrl: ADS, clientId: "1234567890" } });
  expect(refused.status).toBe(403);
  expect((await member(`${path}?serverUrl=${encodeURIComponent(ADS)}`)).status).toBe(403);

  const saved = await owner(path, {
    method: "PUT",
    json: { serverUrl: ADS, clientId: "1234567890", clientSecret: "fake-app-secret" },
  });
  expect(saved.status).toBe(200);
  const body = await saved.text();
  expect(body).not.toContain("fake-app-secret");
  expect(JSON.parse(body)).toEqual({
    redirectUri: `${t.config.PUBLIC_URL.replace(/\/$/, "")}/api/app/connectors/oauth/callback`,
    issuer: "https://www.facebook.com/ads",
    client: { clientId: "1234567890", hasSecret: true, scopes: null },
  });
  expect(await (await owner(`${path}?serverUrl=${encodeURIComponent(ADS)}`)).text()).not.toContain("fake-app-secret");
  const started = (await (await connect()).json()) as { status: string; authorizeUrl: string };
  expect(started.status).toBe("oauth");
  expect(new URL(started.authorizeUrl).searchParams.get("client_id")).toBe("1234567890");

  const removed = await owner(`${path}?issuer=${encodeURIComponent("https://www.facebook.com/ads")}`, {
    method: "DELETE",
  });
  expect(removed.status).toBe(204);
  expect(await (await connect()).json()).toMatchObject({ status: "needs_key", reason: "not_approved" });
});

test("catalog: with its OAuth app configured, our Linear connector replaces the one-click server", async () => {
  t = await createTestServer({
    env: { CONNECTOR_LINEAR_CLIENT_ID: "lin-id", CONNECTOR_LINEAR_CLIENT_SECRET: "lin-secret" },
  });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { connectors } = (await (await owner("/api/app/connectors/catalog")).json()) as { connectors: Listed[] };
  const linear = connectors.filter((c) => c.id === "linear");
  expect(linear).toHaveLength(1);
  expect(linear[0]).toMatchObject({ kind: "catalog", category: "product", iconUrl: "/connectors/linear.svg" });
});

test("connector tools API: classified on listing (judge for ambiguous names), sensitive ones can't be freed", async () => {
  const tools = [
    { name: "campaign_list", inputSchema: { type: "object" } },
    { name: "campaign_delete", inputSchema: { type: "object" } },
    { name: "pixel_track", description: "Send a web event to a pixel.", inputSchema: { type: "object" } },
  ];
  const mcpConnect: McpConnect = async () => ({
    listTools: async () => tools,
    callTool: async () => ({ content: "ok", isError: false }),
    close: async () => {},
  });
  t = await createTestServer({
    mcpConnect,
    resolveHost: async () => ["93.184.216.34"],
    judge: (kind, id) =>
      kind === "connector_tool_level" ? (id.startsWith("level_") ? "write" : "changes_undoable") : undefined,
  });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId } = await seedOrg(owner);
  const res = await owner(`/api/app/organizations/${orgId}/connectors/custom`, {
    json: { serverUrl: "https://ads.example.com/mcp", apiKey: "ads_secret_12345", label: "Ads" },
  });
  expect(res.status).toBe(200);
  const started = (await res.json()) as {
    status: string;
    server: {
      id: string;
      tools: {
        name: string;
        level: string;
        sensitive: boolean;
        pending: boolean;
        suggestionReason: string | null;
        subject: string;
        nameParts: { verb: string | null; words: string[] };
      }[];
    };
  };
  expect(started.status).toBe("connected");
  const by = Object.fromEntries(started.server.tools.map((x) => [x.name, x]));
  expect(by.campaign_list).toMatchObject({ level: "read", sensitive: false, pending: false, subject: "campaign" });
  expect(by.campaign_delete).toMatchObject({ level: "approval", sensitive: true, pending: false });
  // The judge's "write" is a guess: it comes in asking for approval, marked new (ADR 0016 addendum of 2026-12-09).
  expect(by.pixel_track).toMatchObject({
    level: "approval",
    pending: true,
    suggestionReason: "changes_undoable",
    nameParts: { verb: "track", words: ["pixel"] },
  });

  const save = (access: string, name = "campaign_delete") =>
    owner(`/api/app/organizations/${orgId}/connectors/custom/${started.server.id}/tools`, {
      method: "PUT",
      json: { label: "Ads", tools: [{ name, access, label: name }] },
    });
  expect((await save("read")).status).toBe(400);
  expect((await save("write")).status).toBe(400);
  expect((await save("off")).status).toBe(200);
  const ok = (await (await save("approval", "pixel_track")).json()) as { tools: { name: string; pending: boolean }[] };
  expect(ok.tools.find((x) => x.name === "pixel_track")?.pending).toBe(false);

  // A changed tool applies itself (ADR 0117): nothing waits, and an installed app that still accepts gets a success.
  const changes = await owner(`/api/app/organizations/${orgId}/connectors/tool-changes`);
  expect(await changes.json()).toEqual({ changes: [] });
  const one = await owner(
    `/api/app/organizations/${orgId}/connectors/${started.server.id}/tools/campaign_list/accept-change`,
    { json: {} },
  );
  expect(one.status).toBe(204);
  const all = await owner(`/api/app/organizations/${orgId}/connectors/${started.server.id}/tool-changes/accept`, {
    json: {},
  });
  expect([all.status, await all.json()]).toEqual([200, { accepted: 0 }]);
});

test("a server's own instructions: shown as agents read them to who may change it, turned off with the tools' save", async () => {
  const said = "Call preview_change before apply_change.\n\nAsk the person before apply_change.";
  const mcpConnect: McpConnect = async () => ({
    listTools: async () => [{ name: "preview_change", inputSchema: { type: "object" }, readOnlyHint: true }],
    callTool: async () => ({ content: "ok", isError: false }),
    instructions: () => `  ${said}\n`,
    close: async () => {},
  });
  t = await createTestServer({ mcpConnect, resolveHost: async () => ["93.184.216.34"] });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId } = await seedOrg(owner);
  const custom = `/api/app/organizations/${orgId}/connectors/custom`;
  const started = (await (
    await owner(custom, { json: { serverUrl: "https://changes.example.com/mcp", apiKey: "chg_secret_12345" } })
  ).json()) as { server: { id: string; instructions: unknown; useInstructions: boolean } };
  // Trimmed, whole (under the limit), and on.
  expect(started.server).toMatchObject({
    instructions: { text: said, cut: false, maxChars: 4000 },
    useInstructions: true,
  });

  const save = (as: typeof owner, body: Record<string, unknown>) =>
    as(`${custom}/${started.server.id}/tools`, {
      method: "PUT",
      json: { label: "Changes", tools: [{ name: "preview_change", access: "read", label: "Preview" }], ...body },
    });
  // Who may only read the workspace's connectors neither changes it nor reads the text.
  const member = await joinByInvitation(t, owner, orgId, "ada@example.com", { role: "member" });
  expect((await save(member, { useInstructions: false })).status).toBe(403);
  const theirs = (await (await member(custom)).json()) as { servers: { instructions: unknown }[] };
  expect(theirs.servers.map((s) => s.instructions)).toEqual([null]);

  const off = await save(owner, { useInstructions: false });
  expect(off.status).toBe(200);
  expect(await off.json()).toMatchObject({ useInstructions: false, instructions: { text: said } });
  // Left out, the switch stays as it was.
  expect(await (await save(owner, {})).json()).toMatchObject({ useInstructions: false });
  const listed = (await (await owner(custom)).json()) as { servers: { useInstructions: boolean }[] };
  expect(listed.servers.map((s) => s.useInstructions)).toEqual([false]);
  // The change is in the audit log once, on the save that made it.
  const audits = await t.db
    .select({ details: schema.auditLog.details })
    .from(schema.auditLog)
    .where(eq(schema.auditLog.action, "connector.custom_tools_classified"));
  expect(audits.map((a) => (a.details as { useInstructions?: boolean }).useInstructions)).toEqual([false, undefined]);
});

/**
 * Stripe's servers as far as accounts go: its MCP OAuth (discovery, registration, a token per code) and an MCP
 * server whose account tool answers with the token's account (`rk_<account>_…`).
 */
function stripeServers() {
  const http = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.toString() === "https://mcp.stripe.com/" && init?.method === "POST") {
      return new Response("unauthorized", {
        status: 401,
        headers: {
          "www-authenticate": 'Bearer resource_metadata="https://mcp.stripe.com/.well-known/oauth-protected-resource"',
        },
      });
    }
    if (url.toString() === "https://mcp.stripe.com/.well-known/oauth-protected-resource") {
      return Response.json({
        resource: "https://mcp.stripe.com/",
        authorization_servers: ["https://access.stripe.com"],
        scopes_supported: ["mcp"],
      });
    }
    if (url.toString() === "https://access.stripe.com/.well-known/oauth-authorization-server") {
      return Response.json({
        issuer: "https://access.stripe.com",
        authorization_endpoint: "https://access.stripe.com/authorize",
        token_endpoint: "https://access.stripe.com/token",
        registration_endpoint: "https://access.stripe.com/register",
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (url.toString() === "https://access.stripe.com/register")
      return Response.json({ client_id: "dcr-1" }, { status: 201 });
    if (url.toString() === "https://access.stripe.com/token") {
      const code = new URLSearchParams(String(init?.body)).get("code");
      return Response.json({ access_token: `rk_${code}_token`, expires_in: 3600 });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
  const names: Record<string, string> = { acme: "Acme", loja: "Loja B" };
  const mcpConnect: McpConnect = async (_connection, headers) => {
    const who = (headers.authorization ?? "").split("_")[1] ?? "";
    return {
      listTools: async () => [
        { name: "list_available_accounts_or_orgs", inputSchema: { type: "object" }, readOnlyHint: true },
        { name: "list_customers", inputSchema: { type: "object" }, readOnlyHint: true },
      ],
      callTool: async (name) =>
        name !== "list_available_accounts_or_orgs"
          ? { content: "[]", isError: false }
          : who === "down"
            ? { content: "Service unavailable", isError: true }
            : {
                content: JSON.stringify({
                  accounts: [{ stripe_context: `acct_${who}`, livemode: true, name: names[who] }],
                }),
                isError: false,
              },
      close: async () => {},
    };
  };
  return { http, mcpConnect };
}

test("connector accounts: another Stripe account, the outcome back from OAuth, Reconectar into another account, renaming", async () => {
  t = await createTestServer({ ...stripeServers(), resolveHost: async () => ["93.184.216.34"] });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId, agentId } = await seedOrg(owner);
  const start = async (connectionId?: string) => {
    const res = await owner(`/api/app/organizations/${orgId}/connectors/presets/stripe/connect`, {
      json: { returnTo: "/settings/connectors", ...(connectionId ? { connectionId } : {}) },
    });
    expect(res.status).toBe(200);
    const started = (await res.json()) as { status: string; authorizeUrl: string };
    expect(started.status).toBe("oauth");
    return new URL(started.authorizeUrl).searchParams.get("state") ?? "";
  };
  const signIn = async (state: string, code: string) =>
    (await owner(`/api/app/connectors/oauth/callback?state=${state}&code=${code}`)).headers.get("location") ?? "";
  const servers = async () =>
    (
      (await (await owner(`/api/app/organizations/${orgId}/connectors/custom`)).json()) as {
        servers: { id: string; label: string; accountLabel: string | null }[];
      }
    ).servers;
  const levels = async () =>
    (
      (await (await owner(`/api/app/organizations/${orgId}/agents/${agentId}/access`)).json()) as {
        connectors: { label: string; state: string }[];
      }
    ).connectors.map((c) => [c.label, c.state]);

  const first = await signIn(await start(), "acme");
  const [acme] = await servers();
  if (!acme) throw new Error("Acme didn't connect");
  expect(acme).toMatchObject({ label: "Stripe (Acme)", accountLabel: "Acme" });
  expect(first).toBe(
    `http://localhost:3000/settings/connectors?connected=${encodeURIComponent(`custom:${acme.id}`)}&outcome=connected`,
  );
  // Another account: a row of its own, no agent's until picked, as the first.
  expect(await signIn(await start(), "loja")).toContain("&outcome=connected");
  expect((await servers()).map((s) => s.label)).toEqual(["Stripe (Acme)", "Stripe (Loja B)"]);
  expect(await levels()).toEqual([
    ["Stripe (Acme)", "off"],
    ["Stripe (Loja B)", "off"],
  ]);
  // The same account again: nothing new.
  expect(await signIn(await start(), "acme")).toContain("&outcome=same_account");
  expect(await servers()).toHaveLength(2);
  // Reconectar signing in to the other account: refused, and the app says why.
  expect(await signIn(await start(acme.id), "loja")).toBe(
    "http://localhost:3000/settings/connectors?connector_error=connector.other_account",
  );
  // Stripe couldn't say which account: refused too, to try again.
  expect(await signIn(await start(acme.id), "down")).toBe(
    "http://localhost:3000/settings/connectors?connector_error=connector.account_unknown",
  );
  expect(await signIn(await start(acme.id), "acme")).toContain("&outcome=reconnected");
  // With a key: the outcome in the answer.
  const keyed = await owner(`/api/app/organizations/${orgId}/connectors/custom`, {
    json: { serverUrl: "https://mcp.stripe.com", apiKey: "rk_loja_secretkey", label: "Stripe" },
  });
  expect(await keyed.json()).toMatchObject({ status: "connected", outcome: "same_account" });

  const rename = (label: string) =>
    owner(`/api/app/organizations/${orgId}/connectors/${acme.id}`, { method: "PATCH", json: { label } });
  const renamed = await rename("Loja Acme");
  expect(renamed.status).toBe(200);
  expect(await renamed.json()).toMatchObject({ id: acme.id, label: "Loja Acme" });
  const taken = await rename("stripe (loja b)");
  expect(taken.status).toBe(409);
  expect(((await taken.json()) as { error: { code: string } }).error.code).toBe("connector.label_taken");
});

test("the agents picked before connecting: a sign-in, a server by address and a one-click one reach only them", async () => {
  const stripe = stripeServers();
  const http = (async (input: string | URL, init?: RequestInit) =>
    String(input) === "https://github.com/login/oauth/access_token"
      ? Response.json({ access_token: "gho_example" })
      : stripe.http(input, init)) as unknown as typeof fetch;
  t = await createTestServer({
    http,
    mcpConnect: stripe.mcpConnect,
    resolveHost: async () => ["93.184.216.34"],
    env: { CONNECTOR_GITHUB_CLIENT_ID: "gh-id", CONNECTOR_GITHUB_CLIENT_SECRET: "gh-secret" },
  });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId, agentId } = await seedOrg(owner);
  const post = async (path: string, json: Record<string, unknown>) => {
    const res = await owner(`/api/app/organizations/${orgId}/connectors${path}`, { json });
    expect(res.status).toBe(200);
    return (await res.json()) as { authorizeUrl: string; server: { id: string } };
  };
  const signIn = async (started: { authorizeUrl: string }, code: string) => {
    const state = new URL(started.authorizeUrl).searchParams.get("state");
    const back = await owner(`/api/app/connectors/oauth/callback?state=${state}&code=${code}`);
    expect(back.headers.get("location")).toContain("outcome=connected");
  };
  const holders = async () =>
    (
      await t.db
        .select({ agentId: schema.agentScopes.agentId, connector: schema.connectorConnections.connector })
        .from(schema.agentScopes)
        .innerJoin(schema.connectorConnections, eq(schema.connectorConnections.id, schema.agentScopes.connectionId))
    ).map((g) => [g.agentId, g.connector]);

  await signIn(await post("/github/oauth/start", { initialAgentIds: [] }), "example-code");
  await signIn(await post("/presets/stripe/connect", { initialAgentIds: [] }), "acme");
  await post("/custom", { serverUrl: "https://mcp.stripe.com", apiKey: "rk_loja_example", initialAgentIds: [] });
  expect(await t.db.select().from(schema.connectorConnections)).toHaveLength(3);
  expect(await holders()).toEqual([]);

  // Taking one agent off names every other one, however many the workspace has.
  const many = [agentId, ...Array.from({ length: 501 }, () => crypto.randomUUID())];
  const { server } = await post("/custom", {
    serverUrl: "https://tools.example.com/mcp",
    apiKey: "example-key",
    initialAgentIds: many,
  });
  expect(await holders()).toEqual([[agentId, `custom:${server.id}`]]);
});

test("through Composio (ADR 0107): Drive from the catalog, Composio's page with our state, back with its account", async () => {
  const composio = createFakeComposioClient();
  const version = mcpPreset("drive")?.composio?.version ?? "";
  composio.addTools("googledrive", version, [
    {
      slug: "GOOGLEDRIVE_FIND_FILE",
      description: "Find files",
      inputSchema: { type: "object" },
      tags: ["readOnlyHint"],
    },
    { slug: "GOOGLEDRIVE_CREATE_PERMISSION", description: "Share", inputSchema: { type: "object" }, tags: [] },
  ]);
  composio.answer("GOOGLEDRIVE_GET_ABOUT", { user: { emailAddress: "ana@acme.com" } });
  t = await createTestServer({
    mail: { composio: { client: composio.client, connector: createFakeMailConnector().connector }, imap: null },
    env: { ALLOW_SIGNUP: "true", COMPOSIO_CALLS_PER_MONTH: "5000" },
  });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId } = await seedOrg(owner);
  const { connectors } = (await (await owner("/api/app/connectors/catalog")).json()) as { connectors: Listed[] };
  const drive = connectors.find((c) => c.id === "drive");
  expect(drive).toMatchObject({
    kind: "remote_mcp",
    via: "composio",
    available: true,
    serverUrl: "https://backend.composio.dev/api/v3.1/toolkits/googledrive",
  });
  // A vendor that refuses our registration connects through Composio here.
  expect(connectors.find((c) => c.id === "asana")).toMatchObject({ available: true, soon: false, via: "composio" });

  const start = async (returnTo = "/settings/connectors") => {
    const res = await owner(`/api/app/organizations/${orgId}/connectors/presets/drive/connect`, { json: { returnTo } });
    expect(res.status).toBe(200);
    const started = (await res.json()) as { status: string; authorizeUrl: string };
    expect(started.status).toBe("oauth");
    expect(started.authorizeUrl.startsWith("https://composio.example/connect/")).toBe(true);
    return new URL(started.authorizeUrl).searchParams.get("state") ?? "";
  };
  const state = await start();
  const account = composio.state.links.at(-1)?.connectedAccountId ?? "";
  composio.activate(account, "", null);
  const back = await owner(
    `/api/app/connectors/oauth/callback?state=${state}&status=success&connected_account_id=${account}`,
  );
  const servers = (
    (await (await owner(`/api/app/organizations/${orgId}/connectors/custom`)).json()) as {
      servers: { id: string; label: string; via?: string; status: string; tools: { name: string; access: string }[] }[];
    }
  ).servers;
  const [server] = servers;
  if (!server) throw new Error("Drive didn't connect");
  expect(back.headers.get("location")).toBe(
    `http://localhost:3000/settings/connectors?connected=${encodeURIComponent(`custom:${server.id}`)}&outcome=connected`,
  );
  expect(server).toMatchObject({ label: "Google Drive (ana@acme.com)", via: "composio", status: "active" });
  expect(server.tools.map((x) => [x.name, x.access])).toEqual([
    ["create_permission", "approval"],
    ["find_file", "read"],
  ]);

  // Composio says the sign-in failed: the app says so in the person's language, and its pending account goes away.
  const failed = await start();
  const pending = composio.state.links.at(-1)?.connectedAccountId ?? "";
  const no = await owner(`/api/app/connectors/oauth/callback?state=${failed}&status=failed`);
  expect(no.headers.get("location")).toBe(
    "http://localhost:3000/settings/connectors?connector_error=connector.unfinished",
  );
  expect(composio.state.deletedAccounts).toContain(pending);
  // The phone and the desktop app get the same full code.
  const phoneFailed = await browser(t)(
    `/api/app/connectors/oauth/callback?state=${await start("app:connectors")}&status=failed`,
    { origin: null },
  );
  expect(new URL(phoneFailed.headers.get("location") ?? "").searchParams.get("error")).toBe("connector.unfinished");

  // The phone: the system browser hands Composio's account back to the app as the code.
  const phone = await start("app:connectors");
  const other = composio.state.links.at(-1)?.connectedAccountId ?? "";
  const handed = await browser(t)(
    `/api/app/connectors/oauth/callback?state=${phone}&status=success&connected_account_id=${other}`,
    { origin: null },
  );
  expect(new URL(handed.headers.get("location") ?? "").searchParams.get("code")).toBe(other);

  // Another person's app brings it back, open on a workspace of theirs: not found, and over for who started it too.
  const bia = browser(t);
  await signUp(bia, "bia@example.com");
  const theirs = (await seedOrg(bia)).orgId;
  const complete = (as: typeof owner, org: string) =>
    as(`/api/app/organizations/${org}/connectors/oauth/complete`, { json: { state: phone, code: other } });
  expect((await complete(bia, theirs)).status).toBe(404);
  expect(composio.state.grantsKept).toContain(other);
  expect((await complete(owner, orgId)).status).toBe(404);
  // In their browser: refused by name, the account gone too.
  const web = await start();
  const opened = composio.state.links.at(-1)?.connectedAccountId ?? "";
  const refused = await bia(
    `/api/app/connectors/oauth/callback?state=${web}&status=success&connected_account_id=${opened}`,
  );
  expect(new URL(refused.headers.get("location") ?? "").searchParams.get("connector_error")).toBe("other_account");
  expect(composio.state.grantsKept).toContain(opened);

  const usage = await owner(`/api/app/organizations/${orgId}/usage/composio`);
  expect(await usage.json()).toMatchObject({ calls: 0, limit: 5000 });

  // Disconnecting drops the account at Composio, without revoking its grant there.
  expect(
    (await owner(`/api/app/organizations/${orgId}/connectors/custom/${server.id}`, { method: "DELETE" })).status,
  ).toBe(204);
  expect(composio.state.grantsKept).toContain(account);
  expect(composio.state.revokedAccounts).toEqual([]);
});

test("request headers for a server by address (ADR 0186): taken by the route, named in every answer, their values in none", async () => {
  const value = "fake-gate-pass";
  const sessions: Record<string, string>[] = [];
  const mcpConnect: McpConnect = async (_connection, headers) => {
    sessions.push(headers);
    return {
      listTools: async () => [],
      callTool: async () => ({ content: "ok", isError: false }),
      close: async () => {},
    };
  };
  t = await createTestServer({
    mcpConnect,
    resolveHost: async () => ["93.184.216.34"],
    // The server answers whoever asks with the headers.
    http: (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch,
  });
  const owner = browser(t);
  await signUp(owner, "owner@example.com");
  const { orgId } = await seedOrg(owner);
  const custom = `/api/app/organizations/${orgId}/connectors/custom`;
  const connect = (json: Record<string, unknown>) =>
    owner(custom, { json: { serverUrl: "https://tools.example.com/mcp", label: "Tools", ...json } });

  // A refusal says which row, by name and place, and nothing of what was typed in it.
  const refused = await connect({
    headers: [
      { name: "X-API-Key", value },
      { name: "Host", value },
    ],
  });
  expect(refused.status).toBe(400);
  const refusal = await refused.text();
  expect(JSON.parse(refusal).error).toMatchObject({
    code: "connector.header_reserved",
    params: { header: "Host", index: 1 },
  });

  const res = await connect({ headers: [{ name: "X-API-Key", value }] });
  expect(res.status).toBe(200);
  const started = await res.text();
  const { server } = JSON.parse(started) as { server: { id: string; authType: string; headerNames: string[] } };
  expect(server).toMatchObject({ authType: "api_key", headerNames: ["X-API-Key"] });
  expect(sessions.at(-1)).toEqual({ "x-api-key": value });

  // Reconectar with a new key and no list: the header stays.
  const again = await connect({ apiKey: "test-key", connectionId: server.id });
  const reconnected = await again.text();
  expect(JSON.parse(reconnected)).toMatchObject({ outcome: "reconnected", server: { headerNames: ["X-API-Key"] } });
  expect(sessions.at(-1)).toEqual({ "x-api-key": value, authorization: "Bearer test-key" });

  const listed = await (await owner(custom)).text();
  expect(listed).toContain('"headerNames":["X-API-Key"]');
  const audit = await (await owner(`/api/app/organizations/${orgId}/audit`)).text();
  expect(audit).toContain("connector.custom_reconnected");
  expect(refusal + started + reconnected + listed + audit).not.toContain(value);

  // Saved headers that can't be read any more (sealed under a key this server no longer has): a refusal that says
  // so, never a failure of ours, and a list in the request still goes through.
  await t.db
    .update(schema.connectorConnections)
    .set({ kekId: "gone" })
    .where(eq(schema.connectorConnections.id, server.id));
  const unreadable = await connect({ apiKey: "test-key", connectionId: server.id });
  expect(unreadable.status).toBe(400);
  expect(JSON.parse(await unreadable.text()).error).toMatchObject({ code: "connector.headers_unreadable" });
  const removed = await connect({ apiKey: "test-key", connectionId: server.id, headers: [] });
  expect(await removed.json()).toMatchObject({ outcome: "reconnected", server: { headerNames: [] } });

  const doc = (await (await owner("/api/openapi.json")).json()) as {
    components: { schemas: { CustomServer: { properties: Record<string, unknown>; required: string[] } } };
  };
  expect(doc.components.schemas.CustomServer.required).toContain("headerNames");
});

test("our client ID metadata document (ADR 0297): served at its own URL, which is its client_id, with no redirect", async () => {
  const web = mkdtempSync(join(tmpdir(), "agentes-web-"));
  writeFileSync(join(web, "index.html"), "<!doctype html><title>app</title>");
  t = await createTestServer({ webDir: web });
  try {
    const res = await t.app.request("/oauth/connector-client", { headers: { origin: "https://auth.example.com" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({
      client_id: `${ORIGIN}/oauth/connector-client`,
      client_name: "agentes.chat",
      client_uri: ORIGIN,
      redirect_uris: [`${ORIGIN}/api/app/connectors/oauth/callback`],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    });
  } finally {
    rmSync(web, { recursive: true, force: true });
  }
});

for (const promised of [true, false]) {
  test(`RFC 9207: a code whose \`iss\` isn't its sign-in's issuer is refused before it is traded (${promised ? "a server that says it sends one" : "one that doesn't say, as an attacker's"})`, async () => {
    const SERVER = "https://mcp.example.com/mcp";
    let traded = 0;
    const http = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === SERVER && init?.method === "POST") {
        return new Response("", {
          status: 401,
          headers: {
            "www-authenticate":
              'Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp"',
          },
        });
      }
      if (url === "https://mcp.example.com/.well-known/oauth-protected-resource/mcp") {
        return Response.json({ resource: SERVER, authorization_servers: ["https://auth.example.com"] });
      }
      if (url === "https://auth.example.com/.well-known/oauth-authorization-server") {
        return Response.json({
          issuer: "https://auth.example.com",
          authorization_endpoint: "https://auth.example.com/authorize",
          token_endpoint: "https://auth.example.com/token",
          registration_endpoint: "https://auth.example.com/register",
          code_challenge_methods_supported: ["S256"],
          ...(promised ? { authorization_response_iss_parameter_supported: true } : {}),
        });
      }
      if (url === "https://auth.example.com/register")
        return Response.json({ client_id: "fake-client" }, { status: 201 });
      if (url === "https://auth.example.com/token") {
        traded++;
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;
    t = await createTestServer({ http, resolveHost: async () => ["93.184.216.34"] });
    const owner = browser(t);
    await signUp(owner, "owner@example.com");
    const { orgId } = await seedOrg(owner);
    const start = async () => {
      const res = await owner(`/api/app/organizations/${orgId}/connectors/custom`, {
        json: { serverUrl: SERVER, returnTo: "/settings/connectors" },
      });
      const started = (await res.json()) as { status: string; authorizeUrl: string };
      expect(started.status).toBe("oauth");
      return new URL(started.authorizeUrl).searchParams.get("state") ?? "";
    };
    const back = async (state: string, query: string) =>
      (await owner(`/api/app/connectors/oauth/callback?state=${state}&${query}`)).headers.get("location") ?? "";
    const said = (code: string) => `${ORIGIN}/settings/connectors?connector_error=${code}`;
    const other = `iss=${encodeURIComponent("https://other.example.com")}`;
    expect(await back(await start(), `code=abc&${other}`)).toBe(said("connector.wrong_issuer"));
    // A cancel at the vendor trades nothing: said as one, whatever its `iss`.
    expect(await back(await start(), "error=access_denied")).toBe(said("cancelled"));
    expect(await back(await start(), `error=access_denied&${other}`)).toBe(said("cancelled"));
    if (promised) {
      expect(await back(await start(), "code=abc")).toBe(said("connector.missing_issuer"));
      expect(traded).toBe(0);
    } else {
      // Not promised: a code with no `iss` goes on, as before RFC 9207.
      expect(traded).toBe(0);
      expect(await back(await start(), "code=abc")).not.toContain("issuer");
      expect(traded).toBe(1);
    }
    // Its own issuer: on to the trade.
    const before = traded;
    expect(await back(await start(), `code=abc&iss=${encodeURIComponent("https://auth.example.com")}`)).not.toContain(
      "issuer",
    );
    expect(traded).toBe(before + 1);
  });
}
