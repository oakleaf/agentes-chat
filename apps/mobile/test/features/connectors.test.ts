import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ApiError,
  type ComputerDevice,
  type Connection,
  type ConnectorDef,
  type CustomServer,
  type GitHubAppInfo,
  type GitHubAppInstallation,
} from "@agenteschat/client";
import { brandLook } from "@agenteschat/client/lib/brand-look";
import { connectedItems } from "@agenteschat/client/lib/connected";
import { isServerUrl, ownServerUrl } from "@agenteschat/client/lib/custom-tools";
import { knownErrorText, oauthReturnText } from "@agenteschat/client/lib/errors";
import {
  appAccountsText,
  githubAppName,
  githubAppPanel,
  githubDisconnectNote,
  githubMeText,
  installationReach,
  isGitHubLogin,
  missingEventsText,
  removedText,
  removeInstallationText,
  serverAppNeedText,
  serverAppSteps,
  serverAppToSetUp,
} from "@agenteschat/client/lib/github-app";
import type { TFunction } from "i18next";
import {
  accountActions,
  authAnswerOf,
  brandOf,
  capabilityLines,
  catalogShelves,
  codingTiles,
  connectHow,
  connectionBrand,
  connectionOf,
  doneFinishing,
  galleryTiles,
  iconUri,
  installationIdOf,
  isFinishing,
  isHttpsUrl,
  markFinishing,
  needsKeyText,
  ownMarkUri,
  packageHandoffLink,
  searchStore,
  serviceFacts,
  shelfColumns,
  shownMailboxes,
  stateOf,
  storeDetails,
  suggestionsOf,
  tileConnected,
} from "../../src/features/connectors/logic";
import { connectorsHref } from "../../src/features/connectors/nav";
import { translator } from "./fixtures";

const def = (id: string, over: Partial<ConnectorDef> = {}): ConnectorDef => ({
  id,
  label: id.charAt(0).toUpperCase() + id.slice(1),
  description: `${id} for Acme`,
  kind: "catalog",
  category: "dev",
  auth: ["oauth", "api_key"],
  oauthConfigured: true,
  available: true,
  serverUrl: `https://mcp.${id}.example/mcp`,
  iconUrl: `/connectors/${id}.svg`,
  brandColor: "#181717",
  scopes: [],
  tools: [],
  ...over,
});

/** The store's search rows (a service each), and their ids, best first. */
const rows = (list: ConnectorDef[]) => list.map((d) => ({ def: d }));
const ids = (list: { def: ConnectorDef }[]) => list.map((r) => r.def.id);
/** Whether the language has a key, as `i18n.exists` says on the phone. */
const existsIn = (t: TFunction) => (key: string) => (t as unknown as (k: string) => string)(key) !== key;

const conn = (connector: string, over: Partial<Connection> = {}): Connection => ({
  id: `c-${connector}`,
  connector,
  label: connector,
  serverUrl: "https://mcp.example.com",
  authType: "oauth",
  accountLabel: null,
  tokenExpiresAt: null,
  createdAt: "2026-10-23T12:00:00.000Z",
  revokedAt: null,
  ...over,
});

const server = (serverUrl: string): CustomServer => ({
  id: "s-1",
  serverUrl,
  label: "Sentry",
  authType: "oauth",
  tools: [],
  reviewedAt: "2026-10-23T12:00:00.000Z",
  createdAt: "2026-10-23T12:00:00.000Z",
});

describe("coding apps in the store", () => {
  const base = { team: true, pair: true, servers: [], devices: [] };
  const computer = (toolchains: Record<string, string>) =>
    ({ id: "mac-1", name: "Studio", os: "darwin", toolchains, mayUse: true, commandsAllowed: true }) as ComputerDevice;
  const t3: CustomServer = {
    ...server("https://mcp.example.com/t3"),
    label: "Studio projects",
    tools: [
      {
        name: "t3_thread_launch",
        label: "Launch",
        description: "",
        access: null,
        readOnlyHint: false,
        firstSeenAt: "2026-10-23T12:00:00.000Z",
      },
    ],
  };

  test("coding apps live in Development and each is searchable by name or command", async () => {
    const apps = codingTiles(base);
    expect(catalogShelves(apps).map(({ key, defs }) => [key, defs.map((d) => d.label)])).toEqual([
      ["dev", ["T3 Code", "Orca", "Maestri"]],
    ]);
    expect(apps.some(tileConnected)).toBe(false);
    const t = await translator("pt-BR");
    const search = (query: string) =>
      searchStore(
        t,
        existsIn(t),
        apps.map((def) => ({ def })),
        query,
      )[0]?.def.id;
    expect(search("T3 Code")).toBe("coding:t3");
    expect(search("t3code")).toBe("coding:t3");
    expect(search("Orca")).toBe("coding:orca");
    expect(search("orca-ide")).toBe("coding:orca");
    expect(search("Maestri Wire")).toBe("coding:maestri");
  });

  test("native service details and account artwork use the same catalog marks and facts", async () => {
    const t = await translator("pt-BR");
    const apps = codingTiles(base);
    for (const app of apps) {
      expect(brandLook(app.iconUrl, app.brandColor).mark).toBe(
        app.provider === "maestri" ? "/brands/maestri.png" : `/connectors/${app.provider}.svg`,
      );
      const facts = storeDetails(t, existsIn(t), app, false, false, "risky");
      expect(facts.how).toBe(t(app.provider === "t3" ? "coding.storeViaMcp" : "coding.storeViaComputer"));
      expect(facts.who).toBe(t("coding.storeWho"));
      expect(facts.can.map((c) => c.text)).toEqual([
        t(
          app.provider === "t3"
            ? "coding.storeCanT3"
            : app.provider === "maestri"
              ? "coding.storeCanMaestri"
              : "coding.storeCanOrca",
        ),
        t("coding.storeCanCode"),
        t("coding.storeCanFollow"),
      ]);
      expect(facts.after).toBe(t("coding.storeAfter"));
      expect(facts.host).toBeNull();
    }
    const [account] = connectedItems([], [t3], []);
    if (!account) throw new Error("Missing account");
    expect(connectionBrand(account)?.iconUrl).toBe(apps.find((app) => app.provider === "t3")?.iconUrl);
  });

  test("ordinary services retain their own access and address on the shared page", async () => {
    const t = await translator("en");
    const item = def("linear", { kind: "remote_mcp", serverUrl: "https://mcp.example.com/tools" });
    const details = (personal: boolean, connected: boolean) =>
      storeDetails(t, existsIn(t), item, personal, connected, "risky");
    expect(details(false, false)).toMatchObject({
      how: t("connectors.howShort.oneClick"),
      who: t("connectors.store.whoChoose"),
      host: "mcp.example.com",
    });
    expect(details(true, false).who).toBe(t("connectors.personal.note"));
    expect(details(false, true).who).toBeNull();
    // Its tools come once connected: whether the sensitive ones ask is the workspace's level.
    const plain = def("northwind", { kind: "remote_mcp" });
    const asks = (level: "risky" | "never") => storeDetails(t, existsIn(t), plain, false, false, level).can.at(-1);
    expect(asks("risky")).toEqual({ text: t("connectors.otherSteps.ask"), asks: true, said: true });
    expect(asks("never")).toEqual({ text: t("approvalsLevel.actsAlone"), asks: false, said: true });
  });

  test("only a usable connection offers a chat example, an expired account needs reconnecting first", async () => {
    const t = await translator("pt-BR");
    const details = (account: CustomServer) => {
      const [app] = codingTiles({ ...base, pair: false, servers: [account] });
      if (!app) throw new Error("Missing T3 Code");
      return storeDetails(t, existsIn(t), app, false, app.connected, "risky");
    };
    expect(details(t3)).toMatchObject({
      afterTitle: t("coding.askHint"),
      after: t("coding.askExample", { app: "T3 Code" }),
    });
    expect(details({ ...t3, status: "needs_reconnect" }).after).toBeNull();
  });

  test("the T3 form belongs only to the team, with existing and reconnecting accounts available for management", () => {
    const personal = { ...t3, id: "mine", ownerUserId: "me" };
    const servers = [personal, { ...t3, status: "needs_reconnect" as const }];
    expect(codingTiles({ ...base, servers, team: false, pair: false })).toEqual([]);
    const [app] = codingTiles({ ...base, servers, pair: false });
    expect(app?.targets).toEqual([{ id: t3.id, name: t3.label, reconnect: true }]);
    expect(app?.connected).toBe(false);
    expect(
      codingTiles({ ...base, servers: [personal, t3] })
        .filter(tileConnected)
        .map((d) => d.id),
    ).toEqual(["coding:t3"]);
  });

  test("pairing without an available Orca CLI doesn't count, existing usable computers stay manageable", () => {
    const orca = computer({ orca: "1" });
    const devices = [
      computer({}),
      { ...orca, os: "linux" },
      { ...orca, commandsAllowed: false },
      { ...orca, mayUse: false },
    ];
    expect(codingTiles({ ...base, team: false, devices })[0]?.connected).toBe(false);
    const existing = codingTiles({ ...base, team: false, pair: false, devices: [...devices, orca] });
    expect(existing.filter(tileConnected).map((d) => d.targets)).toEqual([[{ id: orca.id, name: orca.name }]]);
  });

  test("a Wire pairing is separate from Orca, and a pairing ID never opens the computer's settings", () => {
    const data = {
      ...base,
      devices: [computer({ orca: "1" })],
      pairings: { maestri: [{ id: "link", label: "My laptop" }] },
    };
    const listed = codingTiles(data).filter(tileConnected);
    expect(listed.map((app) => [app.provider, app.targets[0]?.id])).toEqual([
      ["orca", "mac-1"],
      ["maestri", "link"],
    ]);
    expect(codingTiles({ ...data, pair: false }).map((app) => app.provider)).not.toContain("maestri");
  });
});

describe("connectors gallery", () => {
  test("connected as the web counts it: our connector's connection, or a vendor's server by its address", () => {
    const github = def("github");
    const sentry = def("sentry", { kind: "remote_mcp", serverUrl: "https://mcp.sentry.dev/mcp" });
    const catalog = [github, sentry];
    expect(connectionOf(github, connectedItems([conn("github")], [], catalog))?.id).toBe("c-github");
    // Sentry connected on the web lives in the servers' list (its address may differ by a slash or case).
    const items = connectedItems([], [server("https://MCP.sentry.dev/mcp/")], catalog);
    expect(connectionOf(sentry, items)?.id).toBe("s-1");
    expect(connectionOf(github, items)).toBeUndefined();
    const revoked = conn("github", { revokedAt: "2026-10-23T13:00:00.000Z" });
    expect(connectionOf(github, connectedItems([revoked], [], catalog))).toBeUndefined();
  });

  test("suggestions: the first ready here and not connected, in our order (the web's)", () => {
    const catalog = ["github", "linear", "notion", "drive", "sentry", "figma", "posthog"].map((id) => def(id));
    catalog[2] = def("notion", { available: false });
    const items = connectedItems([conn("github")], [], catalog);
    expect(suggestionsOf(catalog, items).map((d) => d.id)).toEqual(["sentry", "linear", "figma"]);
    expect(suggestionsOf(catalog, items, 6).map((d) => d.id)).toEqual(["sentry", "linear", "figma", "drive"]);
  });

  test("the catalog in shelves: each category in order, none empty", () => {
    const linear = def("linear", { category: "product" });
    const stripe = def("stripe", { category: "payments" });
    const github = def("github");
    const offered = [stripe, linear, github];
    expect(catalogShelves(offered).map((s) => [s.key, s.defs.map((d) => d.id)])).toEqual([
      ["dev", ["github"]],
      ["product", ["linear"]],
      ["payments", ["stripe"]],
    ]);
    expect(catalogShelves([])).toEqual([]);
    // Columns of three, sliding sideways.
    expect(shelfColumns([1, 2, 3, 4, 5, 6, 7])).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
    expect(shelfColumns([])).toEqual([]);
  });

  test("'Em breve': a vendor that hasn't approved agentes.chat yet is last, greyed with a lock, and opens nothing", () => {
    const asana = def("asana", { kind: "remote_mcp", available: false, soon: true });
    const slack = def("slack", { available: false });
    expect(
      galleryTiles([asana, def("github"), slack, def("linear")], []).map((x) => [x.def.id, x.opens, x.locked]),
    ).toEqual([
      ["github", true, false],
      ["linear", true, false],
      ["asana", false, true],
      ["slack", false, false],
    ]);
  });

  test("a 'soon' one connected by its address (with a key) is a connection like any other: a check, no lock, it opens", () => {
    const asana = def("asana", {
      kind: "remote_mcp",
      serverUrl: "https://mcp.asana.com/mcp",
      available: false,
      soon: true,
    });
    const list = [def("slack", { available: false }), asana, def("github")];
    const items = connectedItems([], [server("https://mcp.asana.com/mcp")], list);
    // With the ones that open, before what can't connect here.
    expect(galleryTiles(list, items).map((x) => [x.def.id, x.connected, x.opens, x.locked])).toEqual([
      ["asana", true, true, false],
      ["github", false, true, false],
      ["slack", false, false, false],
    ]);
  });

  test("through Composio on a server without it: hidden, unless already connected (ADR 0107)", () => {
    const url = "https://backend.composio.dev/api/v3.1/toolkits/googledrive";
    const drive = def("drive", { kind: "remote_mcp", via: "composio", available: false, serverUrl: url });
    expect(galleryTiles([drive, def("github")], []).map((x) => x.def.id)).toEqual(["github"]);
    const items = connectedItems([], [{ ...server(url), via: "composio" }], [drive]);
    expect(galleryTiles([drive], items).map((x) => [x.def.id, x.connected, x.opens])).toEqual([["drive", true, true]]);
    // Its account shows no address: Composio's means nothing to people.
    expect(items[0]?.account).toBeNull();
  });

  test("a vendor that keeps services like agentes.chat out, and a sign-in back from another server: said plainly, in the phone's words", async () => {
    const closed = new ApiError(400, "connector.closed_to_gateways", "HeyGen doesn't let gateways sign in", {
      name: "HeyGen",
    });
    const pt = await translator("pt-BR");
    expect(knownErrorText(pt, closed)).toBe(
      "HeyGen ainda não deixa serviços como o agentes.chat entrarem, então não dá para conectar aqui.",
    );
    const en = await translator("en");
    expect(knownErrorText(en, closed)).toBe(
      "HeyGen doesn't let services like agentes.chat sign in yet, so it can't be connected here.",
    );
    expect(oauthReturnText(en, "connector.wrong_issuer")).toBe(
      "That sign-in came back from a different server than the one it started at, so it was stopped. Connect again.",
    );
    expect(oauthReturnText(en, "connector.missing_issuer")).toBe(
      "The sign-in came back without the server's name, which that server says it always sends, so it was stopped. Ask whoever runs the server to fix its sign-in.",
    );
    // A vendor that would let this server in by its CIMD document, out of reach of a private or http PUBLIC_URL.
    expect(needsKeyText(en, { status: "needs_key", reason: "not_approved", cimdUnreachable: true }, "Example")).toBe(
      "Example lets in apps it can look up online, but this server's address isn't public https. Whoever runs this server can set PUBLIC_URL to a public https address.",
    );
    // The shared copy marks PUBLIC_URL as code for the web; the phone's plain line shows it without the backticks.
    expect(needsKeyText(pt, { status: "needs_key", reason: "not_approved", cimdUnreachable: true }, "Example")).toBe(
      "Example deixa entrar apps que consegue consultar na internet, mas o endereço deste servidor não é https público. Quem cuida deste servidor pode definir o PUBLIC_URL com um endereço https público.",
    );
  });

  test("a server whose OAuth only lets in apps it approved says so; one with no sign-in just asks for a key", async () => {
    const pt = await translator("pt-BR");
    expect(needsKeyText(pt, { status: "needs_key", reason: "not_approved" }, "Asana")).toBe(
      "Asana só deixa entrar apps que aprovou, e o agentes.chat ainda não foi aprovado. Se ele te der uma chave de API, dá para conectar com ela.",
    );
    expect(needsKeyText(pt, { status: "needs_key" }, "Asana")).toBe("Esse servidor pede uma chave.");
    const en = await translator("en");
    expect(needsKeyText(en, { status: "needs_key", reason: "not_approved" }, "Asana")).toBe(
      "Asana only lets apps it approved sign in, and agentes.chat isn't approved yet. If it gives you an API key, you can connect with that.",
    );
    // The server's own words under ours: which one refused and why.
    const said = { status: "needs_key", reason: "not_approved", detail: "invalid_redirect_uri: not allowed" } as const;
    expect(needsKeyText(pt, said, "Asana")).toBe(
      "Asana só deixa entrar apps que aprovou, e o agentes.chat ainda não foi aprovado. Se ele te der uma chave de API, dá para conectar com ela.\nO servidor respondeu: invalid_redirect_uri: not allowed",
    );
    expect(needsKeyText(en, said, "Asana").split("\n")[1]).toBe(
      "The server answered: invalid_redirect_uri: not allowed",
    );
    // Who may give the workspace its own OAuth app is pointed there, the server's words still under ours.
    expect(needsKeyText(en, said, "Meta Ads", false, true)).toBe(
      "Meta Ads only lets in apps it approved, and agentes.chat isn't one yet. You can connect it with your own app there.\nThe server answered: invalid_redirect_uri: not allowed",
    );
  });

  test("search: the web's ranking over the name, what it does in the phone's language and its words, best first", async () => {
    const pt = await translator("pt-BR");
    const list = rows([def("github"), def("stripe", { description: "Payments", category: "payments" })]);
    // Its description in English, its words in Portuguese (one of many, no accent), its name with a slip of the keys.
    expect(ids(searchStore(pt, existsIn(pt), list, "pay"))).toEqual(["stripe"]);
    expect(ids(searchStore(pt, existsIn(pt), list, "assinatura"))).toEqual(["stripe"]);
    expect(ids(searchStore(pt, existsIn(pt), list, "gihtub"))).toEqual(["github"]);
    expect(searchStore(pt, existsIn(pt), list, "  ")).toEqual([]);
  });

  test("how it connects on the phone", () => {
    expect(connectHow(def("github"))).toBe("either");
    expect(connectHow(def("sentry", { oauthConfigured: false }))).toBe("key");
    expect(connectHow(def("drive", { auth: ["oauth"] }))).toBe("signIn");
    expect(connectHow(def("linear", { kind: "remote_mcp" }))).toBe("signIn");
  });

  test("Executor on the phone: found as a gateway, its plain lines, one click or an address of one's own", async () => {
    const pt = await translator("pt-BR");
    const executor = def("executor", {
      label: "Executor",
      kind: "remote_mcp",
      category: "dev",
      description: "Your MCP servers and APIs in Executor, through one connection.",
      serverUrl: "https://mcp.executor.sh/mcp",
      auth: ["oauth", "api_key"],
      address: "optional",
    });
    expect(ids(searchStore(pt, existsIn(pt), rows([def("github"), executor]), "gateway"))).toEqual(["executor"]);
    const tr = pt as unknown as (k: string) => string;
    const exists = (k: string) => tr(k) !== k;
    expect(capabilityLines(tr, exists, executor, () => "", "risky")).toEqual([
      { text: "Achar e ler as ferramentas dos seus apps lá", asks: false },
      { text: "Chamar essas ferramentas e rodar código com elas", asks: false },
      { text: "Por padrão, rodar ferramentas e código pede sua aprovação", asks: true, said: true },
    ]);
    expect(connectHow(executor)).toBe("signIn");
    expect(ownServerUrl(executor.serverUrl, "https://executor.example.com")).toBe("https://executor.example.com/mcp");
    expect(tr("connectFlow.ownAddress.label")).toBe("Seu próprio endereço");
  });

  test("what agents could do: our plain lines when we have them (ask last), else the scopes", () => {
    const words: Record<string, string> = {
      "connectors.can.github.1": "Ler código",
      "connectors.can.github.2": "Abrir PRs",
      "connectors.can.github.ask": "Fazer merge",
    };
    const tr = (k: string) => words[k] ?? k;
    const exists = (k: string) => k in words;
    expect(capabilityLines(tr, exists, def("github"), () => "", "risky")).toEqual([
      { text: "Ler código", asks: false },
      { text: "Abrir PRs", asks: false },
      { text: "Fazer merge", asks: true, said: true },
    ]);
    const sentry = def("sentry", {
      scopes: [
        { id: "sentry:issues.read", label: "Read issues", description: "", sensitive: false },
        { id: "sentry:issues.resolve", label: "Resolve issues", description: "", sensitive: true },
      ],
    });
    expect(capabilityLines(tr, exists, sentry, (s) => s.label, "risky")).toEqual([
      { text: "Read issues", asks: false },
      { text: "Resolve issues", asks: true },
    ]);
    expect(capabilityLines(tr, exists, sentry, (s) => s.label, "never").map((l) => l.asks)).toEqual([false, false]);
  });

  test("Mailchimp and Ramp on the phone: found by what they do in the phone's language, their plain lines, what asks last", async () => {
    const pt = await translator("pt-BR");
    const tile = (id: string, label: string, description: string) =>
      def(id, { label, kind: "remote_mcp", category: "marketing", description, auth: ["oauth", "api_key"] });
    const mailchimp = tile("mailchimp", "Mailchimp", "Mailchimp audiences, campaigns and reports.");
    const ramp = tile("ramp", "Ramp", "Ramp spend, cards, receipts, bills and reimbursements, read only.");
    const list = [def("github"), mailchimp, ramp];
    expect(ids(searchStore(pt, existsIn(pt), rows(list), "públicos"))).toEqual(["mailchimp"]);
    expect(ids(searchStore(pt, existsIn(pt), rows(list), "reembolsos"))).toEqual(["ramp"]);
    const tr = pt as unknown as (k: string) => string;
    const exists = (k: string) => tr(k) !== k;
    expect(capabilityLines(tr, exists, mailchimp, () => "", "risky")).toEqual([
      { text: "Ver públicos, campanhas e resultados", asks: false },
      { text: "Criar segmentos e rascunhos de campanha", asks: false },
      { text: "E-mails de teste e agendamentos pedem sua aprovação", asks: true, said: true },
    ]);
    expect(capabilityLines(tr, exists, ramp, () => "", "risky").map((l) => l.text)).toEqual([
      "Ver gastos, recibos e contas a pagar",
    ]);
    // At "never" nothing asks: the line that promised it says agents act alone and where that changes.
    expect(capabilityLines(tr, exists, mailchimp, () => "", "never").at(-1)).toEqual({
      text: "Os agentes agem sem pedir sua aprovação. Mude isso em Configurações\u00a0›\u00a0Geral.",
      asks: false,
      said: true,
    });
    expect(connectHow(mailchimp)).toBe("signIn");
  });

  test("the connected row leaves out sign-ins still pending", () => {
    const boxes = [
      { id: "m1", status: "active", label: "Suporte" },
      { id: "m2", status: "pending", label: "" },
      { id: "m3", status: "needs_reconnect", label: "Vendas" },
    ];
    expect(shownMailboxes(boxes).map((a) => a.id)).toEqual(["m1", "m3"]);
  });
});

describe("several accounts of one service", () => {
  const sentry = def("sentry", { kind: "remote_mcp", serverUrl: "https://mcp.sentry.dev/mcp" });
  const items = connectedItems(
    [conn("github", { label: "Github" })],
    [
      server("https://mcp.sentry.dev/mcp"),
      { ...server("https://mcp.sentry.dev/mcp"), id: "s-2", label: "Sentry 2", createdAt: "2026-10-24T12:00:00.000Z" },
    ],
    [def("github"), sentry],
  );

  test("a connected account's screen: rename and sign in again; an MCP server also takes another account", () => {
    expect(items.map((i) => accountActions(i))).toEqual([
      ["rename", "reconnect"],
      ["rename", "reconnect", "add"],
      ["rename", "reconnect", "add"],
    ]);
  });
});

describe("the browser round trip", () => {
  test("the state in the authorize URL, and the answer the browser brings back", () => {
    expect(stateOf("https://github.com/login/oauth/authorize?state=abc&client_id=x")).toBe("abc");
    expect(stateOf("not a url")).toBeNull();
    expect(authAnswerOf("agenteschat://connectors/oauth?state=abc&code=123")).toEqual({
      kind: "code",
      state: "abc",
      code: "123",
    });
    expect(authAnswerOf("agenteschat://connectors/oauth?error=access_denied")).toEqual({
      kind: "error",
      error: "access_denied",
    });
    expect(authAnswerOf("agenteschat://connectors/oauth?state=abc")).toBeNull();
  });

  test("the agentes.chat GitHub app's install comes back with its installation, finished with the app's session", () => {
    expect(authAnswerOf("agenteschat://connectors/oauth?state=abc&code=123&installation_id=42")).toEqual({
      kind: "code",
      state: "abc",
      code: "123",
      installationId: 42,
    });
    // Asked of the account's owner: no installation yet, said as news.
    expect(authAnswerOf("agenteschat://connectors/oauth?error=requested")).toEqual({
      kind: "error",
      error: "requested",
    });
    // Only a whole positive number is an installation.
    for (const bad of ["", "0", "-3", "4.5", "abc", "9007199254740993"]) {
      expect(installationIdOf(bad)).toBeUndefined();
      expect(authAnswerOf(`agenteschat://connectors/oauth?state=s&code=c&installation_id=${bad}`)).toEqual({
        kind: "code",
        state: "s",
        code: "c",
      });
    }
    expect(installationIdOf(undefined)).toBeUndefined();
    expect(installationIdOf("7")).toBe(7);
  });

  test("an authorization the sheet is finishing is left alone by the link route", () => {
    markFinishing("s1");
    expect(isFinishing("s1")).toBe(true);
    doneFinishing("s1");
    expect(isFinishing("s1")).toBe(false);
  });
});

test("icons only from our own path; brand colors only as #rrggbb; https addresses", () => {
  expect(iconUri("https://app.agentes.chat", "/connectors/github.svg")).toBe(
    "https://app.agentes.chat/connectors/github.svg",
  );
  expect(iconUri("https://app.agentes.chat", "https://evil.example/x.svg")).toBeNull();
  expect(iconUri("https://app.agentes.chat", null)).toBeNull();
  // A mark in its maker's colors (PayPal's, Canva's) is drawn as it is, never tinted, and only a file of ours.
  expect(ownMarkUri("https://app.agentes.chat", "/brands/paypal.svg")).toBe(
    "https://app.agentes.chat/brands/paypal.svg",
  );
  expect(iconUri("https://app.agentes.chat", "/brands/paypal.svg")).toBeNull();
  expect(ownMarkUri("https://app.agentes.chat", "/brands/maestri.png")).toBe(
    "https://app.agentes.chat/brands/maestri.png",
  );
  expect(ownMarkUri("https://app.agentes.chat", "/brands/other.png")).toBeNull();
  expect(ownMarkUri("https://app.agentes.chat", "/connectors/github.svg")).toBeNull();
  expect(ownMarkUri("https://app.agentes.chat", "/brands/../x.svg")).toBeNull();
  expect(ownMarkUri("https://app.agentes.chat", "https://evil.example/brands/x.svg")).toBeNull();
  expect(brandOf("#1a2b3c")).toBe("#1a2b3c");
  expect(brandOf("red")).toBeNull();
  expect(isHttpsUrl("https://mcp.acme.dev/sse")).toBe(true);
  expect(isHttpsUrl("http://mcp.acme.dev")).toBe(false);
  // A custom server's address may be http:// too: a self-hosted server reaches one on a host its operator listed.
  expect(isServerUrl("http://192.168.1.20:8080/mcp")).toBe(true);
  expect(isServerUrl("HTTPS://mcp.acme.dev")).toBe(true);
  expect(isServerUrl("ftp://mcp.acme.dev")).toBe(false);
  expect(isServerUrl("mcp.acme.dev")).toBe(false);
});

describe("GitHub through the agentes.chat app (ADR 0156), as the web shows it", () => {
  const install = (login: string, over: Partial<GitHubAppInstallation> = {}): GitHubAppInstallation => ({
    id: `i-${login}`,
    installationId: login.length,
    accountLogin: login,
    accountType: "Organization",
    repositorySelection: "all",
    suspended: false,
    manageUrl: `https://github.com/organizations/${login}/settings/installations/${login.length}`,
    createdAt: "2026-11-01T12:00:00.000Z",
    ...over,
  });
  const info = (over: Partial<GitHubAppInfo> = {}): GitHubAppInfo => ({
    installable: true,
    installations: [],
    setup: null,
    ownerCreates: false,
    ...over,
  });
  const account = conn("github", { accountLabel: "acme" });
  const appAlone = conn("github", { authType: "github_app", accountLabel: "acme" });

  test("the group: install first or on another account, who agents are today, an account for the app alone", () => {
    expect(githubAppPanel(undefined, true, account)).toBeNull();
    // No app here and nothing installed: nothing to show, but an admin whose server owner can make one is told.
    expect(githubAppPanel(info({ installable: false }), true, account)).toBeNull();
    expect(githubAppPanel(info({ installable: false, ownerCreates: true }), false, account)).toBeNull();
    expect(githubAppPanel(info({ installable: false, ownerCreates: true }), true, account)).toMatchObject({
      ownerHint: true,
      install: null,
    });
    // The owner gets the server's app instead of the hint.
    const owner = info({
      installable: false,
      ownerCreates: true,
      setup: { source: null, slug: null, htmlUrl: null, state: "off", canCreate: true },
    });
    expect(githubAppPanel(owner, true, account)).toBeNull();
    expect(githubAppPanel(info(), true, account)).toEqual({
      installations: [],
      install: "first",
      usingAccount: "acme",
      connectAccount: false,
      ownerHint: false,
      polled: false,
    });
    const two = [install("acme"), install("octo-labs")];
    expect(githubAppPanel(info({ installations: two }), true, appAlone)).toEqual({
      installations: two,
      install: "more",
      usingAccount: null,
      connectAccount: true,
      ownerHint: false,
      polled: false,
    });
    // GitHub's webhook doesn't reach the server: said once something is installed.
    expect(githubAppPanel(info({ installations: two, polled: true }), false, appAlone)?.polled).toBe(true);
    expect(githubAppPanel(info({ polled: true }), true, account)?.polled).toBe(false);
    // Someone who can't manage connectors sees the accounts, never the buttons.
    expect(githubAppPanel(info({ installations: two }), false, appAlone)).toMatchObject({
      install: null,
      connectAccount: false,
    });
  });

  test("once GitHub says who owns the app: its logo, moving a person's app to its organization, and This is me", async () => {
    const en = await translator("en");
    const setup = {
      source: "settings" as const,
      slug: "acme-agents",
      htmlUrl: "https://github.com/apps/acme-agents",
      state: "ok" as const,
      canCreate: false,
      owner: { login: "ana-gh", type: "User" },
      settingsUrl: "https://github.com/settings/apps/acme-agents",
    };
    // GitHub didn't answer: nothing to ask.
    expect(serverAppSteps(info({ setup: { ...setup, owner: undefined } }))).toBeNull();
    expect(
      serverAppSteps(info({ setup, installations: [install("acme")], me: { linked: false, login: null } })),
    ).toEqual({
      owner: "ana-gh",
      settingsUrl: setup.settingsUrl,
      transfer: { org: "acme", url: "https://github.com/settings/apps/acme-agents/advanced" },
      isYou: true,
    });
    // An organization's app, read by someone linked: only its logo.
    const orgs = { ...setup, owner: { login: "acme", type: "Organization" } };
    expect(
      serverAppSteps(info({ setup: orgs, installations: [install("acme")], me: { linked: true, login: "x" } })),
    ).toMatchObject({ transfer: null, isYou: false });
    expect(githubMeText(en, { linked: true, login: "ana-gh" })).toBe("Your GitHub account: linked as @ana-gh.");
    expect(githubMeText(en, { linked: false, login: null })).toContain("don't wake agents");
    expect(githubMeText(en, undefined)).toBeNull();
    // GitHub's 34 characters, the workspace's name shortened to fit.
    expect(githubAppName(en, "Acme")).toBe("Acme agents");
    expect(githubAppName(en, "A workspace with a very long name indeed").length).toBe(34);
    expect(["acme", "acme-labs", "a1"].every(isGitHubLogin)).toBe(true);
    expect(["", "-acme", "acme-", "ac--me", "not an org!", "x".repeat(40)].some(isGitHubLogin)).toBe(false);
  });

  test("this server's app is a step to set up for its owner until it exists and is installed here, as on the web", async () => {
    const en = await translator("en");
    const setup = (over: Partial<NonNullable<GitHubAppInfo["setup"]>> = {}) => ({
      source: "settings" as const,
      slug: "acme-agents",
      htmlUrl: "https://github.com/apps/acme-agents",
      state: "ok" as const,
      canCreate: false,
      ...over,
    });
    const step = (i: GitHubAppInfo) => [serverAppToSetUp(i), serverAppNeedText(en, i)];
    // Not the owner (or agentes.chat): nothing.
    expect(step(info())).toEqual([false, null]);
    expect(
      step(info({ setup: setup({ source: null, slug: null, htmlUrl: null, state: "off", canCreate: true }) })),
    ).toEqual([true, "Not created yet"]);
    expect(step(info({ setup: setup({ state: "invalid" }) }))).toEqual([true, "Invalid"]);
    const events = { missing: ["issue_comment"], url: "https://github.com/settings/apps/acme-agents/permissions" };
    expect(step(info({ setup: setup({ events }) }))).toEqual([true, "The app is missing events"]);
    expect(step(info({ setup: setup() }))).toEqual([true, "No GitHub account yet."]);
    // Made and installed here: a connection, its missing events still said.
    expect(step(info({ setup: setup(), installations: [install("acme")] }))).toEqual([false, null]);
    expect(step(info({ setup: setup({ events }), installations: [install("acme")] }))).toEqual([
      false,
      "The app is missing events",
    ]);
    // The server's address moved and GitHub lacks its new callback URL: a step again, even installed.
    const callback = { url: "https://agentes-mini.tail1234.ts.net/api/app/github-app/callback", reachable: false };
    expect(step(info({ setup: setup({ callback }), installations: [install("acme")] }))).toEqual([
      true,
      "Add its new callback URL",
    ]);
  });

  test("GitHub through the app alone has no sign-in to renew: only its name", () => {
    const [github] = connectedItems([appAlone], [], [def("github")]);
    expect(github?.viaGithubApp).toBe(true);
    expect(accountActions(github as NonNullable<typeof github>)).toEqual(["rename"]);
  });

  test("an app made without the events agents hear says which to tick, by GitHub's own names", async () => {
    const pt = await translator("pt-BR");
    const events = {
      missing: ["issue_comment", "pull_request_review"],
      url: "https://github.com/settings/apps/x/permissions",
    };
    expect(missingEventsText(pt, { events })).toBe(
      "Para os agentes ouvirem o que acontece no GitHub, marque estes eventos no app: Issue comment e Pull request review.",
    );
    expect(missingEventsText(pt, { events: { ...events, missing: [] } })).toBeNull();
    expect(missingEventsText(pt, null)).toBeNull();
  });

  test("its words in both languages: the state, the removal and what Desconectar does to the app", async () => {
    for (const lng of ["pt-BR", "en"] as const) {
      const tr = await translator(lng);
      const said = {
        reach: [
          installationReach(tr, install("a")),
          installationReach(tr, install("a", { repositorySelection: "selected" })),
          installationReach(tr, install("a", { suspended: true })),
        ],
        remove: removeInstallationText(tr, "acme", false),
        last: removeInstallationText(tr, "acme", true),
        removed: [removedText(tr, "acme", true), removedText(tr, "acme", false)],
        row: [
          appAccountsText(tr, "acme"),
          appAccountsText(tr, Array.from({ length: 12 }, (_, n) => `org-${n}`).join(", ")),
        ],
        appAlone: githubDisconnectNote(tr, { def: def("github"), viaGithubApp: true }, [install("acme")]),
        account: githubDisconnectNote(tr, { def: def("github") }, [install("acme"), install("octo-labs")]),
        none: githubDisconnectNote(tr, { def: def("github") }, []),
        other: githubDisconnectNote(tr, { def: def("linear") }, [install("acme")]),
      };
      expect(said).toEqual(
        lng === "pt-BR"
          ? {
              reach: ["Todos os repositórios", "Repositórios escolhidos", "Suspenso no GitHub"],
              remove:
                "O app agentes.chat é desinstalado de acme no GitHub, e os agentes deixam de usar os repositórios dessa conta por ele.",
              last: "O app agentes.chat é desinstalado de acme no GitHub, e os agentes deixam de usar os repositórios dessa conta por ele. É a última, então os agentes ficam sem GitHub até alguém instalar o app ou conectar uma conta.",
              removed: [
                "App removido de acme e desinstalado no GitHub.",
                "App removido daqui, mas o GitHub não confirmou a desinstalação de acme. Desinstale lá.",
              ],
              row: ["Pelo app agentes.chat em acme", "Pelo app agentes.chat em org-0, org-1 e mais 10"],
              appAlone: "O app agentes.chat também é desinstalado de acme no GitHub.",
              account: "Os agentes continuam no GitHub pelo app agentes.chat em acme e octo-labs.",
              none: null,
              other: null,
            }
          : {
              reach: ["All repositories", "Selected repositories", "Suspended on GitHub"],
              remove:
                "The agentes.chat app is uninstalled from acme on GitHub, and agents stop using that account's repositories through it.",
              last: "The agentes.chat app is uninstalled from acme on GitHub, and agents stop using that account's repositories through it. It's the last one, so agents lose GitHub until someone installs the app or connects an account.",
              removed: [
                "App removed from acme and uninstalled on GitHub.",
                "App removed here, but GitHub didn't confirm the uninstall from acme. Uninstall it there.",
              ],
              row: [
                "Through the agentes.chat app on acme",
                "Through the agentes.chat app on org-0, org-1, and 10 more",
              ],
              appAlone: "The agentes.chat app is also uninstalled from acme on GitHub.",
              account: "Agents stay on GitHub through the agentes.chat app on acme and octo-labs.",
              none: null,
              other: null,
            },
      );
    }
  });
});

describe("a service's own page", () => {
  test("its facts: our connector's tools and how many ask, a vendor's server's only once connected, its host", () => {
    const ours = def("github", {
      tools: [
        { name: "read", scope: "repo:read", sensitive: false },
        { name: "merge", scope: "repo:write", sensitive: true },
        { name: "deploy", scope: "deploy", sensitive: true },
      ],
    });
    expect(serviceFacts(ours)).toEqual({ tools: 3, asks: 2, how: "either", host: null });
    const vendor = def("notion", { kind: "remote_mcp", serverUrl: "https://mcp.notion.example/mcp" });
    expect(serviceFacts(vendor)).toEqual({ tools: null, asks: 0, how: "signIn", host: "mcp.notion.example" });
    expect(serviceFacts(def("keyonly", { auth: ["api_key"], oauthConfigured: false })).how).toBe("key");
  });

  test("its address with what it was given, encoded, and nothing left empty", () => {
    expect(connectorsHref("")).toBe("/connectors");
    expect(connectorsHref("/category", { c: "dev", personal: undefined })).toBe("/connectors/category?c=dev");
    expect(connectorsHref("/tools", { id: "c 1" })).toBe("/connectors/tools?id=c%201");
  });
});

describe("connectors' words at a large text size, and their fields' hints", () => {
  const read = (file: string) => readFileSync(join(import.meta.dir, "../../src/features/connectors", file), "utf8");

  test("every field of ours with a hint colors it with a token, never the platform's theme (Android's hint color)", () => {
    const dir = join(import.meta.dir, "../../src/features/connectors");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".tsx"))) {
      for (const field of read(file).match(/<TextInput\b[\s\S]*?\/>/g) ?? []) {
        if (!field.includes("placeholder=")) continue;
        expect({ file, colored: field.includes("placeholderTextColor=") }).toEqual({ file, colored: true });
      }
    }
  });
});

describe("a sign-in through the computer on the phone (ADR 0299)", () => {
  test("a package's fallback reopens the receipt in this workspace with no account or agent parameters", () => {
    const server = "https://app.example.com";
    const org = crypto.randomUUID();
    const id = crypto.randomUUID();
    for (const place of ["c", "threads"]) {
      const path = `/org/${org}/${place}/${crypto.randomUUID()}?m=${id}`;
      expect(packageHandoffLink(`${server}/`, org, path)).toBe(`${server}${path}`);
      expect(packageHandoffLink(server, crypto.randomUUID(), path)).toBeNull();
      expect(packageHandoffLink(server, org, `https://other.example.com${path}`)).toBeNull();
      expect(packageHandoffLink(server, org, `${path}&personal=false`)).toBeNull();
    }
    expect(packageHandoffLink(server, org)).toBeNull();
  });
});
