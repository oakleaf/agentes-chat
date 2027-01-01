import { afterEach, describe, expect, test } from "bun:test";
import { setupDom } from "@agenteschat/ui/testing/dom";

setupDom();

import { type AccessInput, ApiError, type ConnectorDef, keys } from "@agenteschat/client";
import { connectedSummary } from "@agenteschat/client/lib/connected";
import { icons } from "@agenteschat/ui";
import { act, cleanup, fireEvent, within } from "@testing-library/react";
import type { TFunction } from "i18next";
import { authKind, searchCatalog } from "@/components/ConnectorCatalog";
import { createI18n } from "@/i18n";
import { setNavigateAway } from "@/lib/navigate";
import {
  backToList,
  backToRows,
  connectedNames,
  connectedWho,
  connectionLine,
  connectorDialog,
  finishWho,
  finishWithEveryone,
  levelShown,
  openConnection,
  openDialogs,
  openMenu,
  openPick,
  openRow,
  openService,
  openStore,
  pick,
  pickDialog,
  pickDone,
  rowMenu,
  searchStore,
  service,
  setLevel,
  setUse,
  shownToolGroups,
  storeSearch,
  toastAction,
  toasts,
  toolMenu,
  whoCheck,
  whoChoice,
  whoChoices,
  whoChosen,
} from "./catalog";
import {
  ADA_ID,
  ATLAS_ID,
  CATALOG,
  createFakeApi,
  type FakeState,
  fakeMachinesOf,
  ORG_ID,
  seedState,
} from "./fake-api";
import { acmeDevices, acmeState, MAC } from "./fixtures/devices";
import { renderApp, screen, settle } from "./render";

afterEach(() => {
  cleanup();
  setNavigateAway(() => {});
});

const click = (el: Element) => act(async () => fireEvent.click(el));
const type = (el: Element, value: string) => act(async () => fireEvent.change(el, { target: { value } }));
/** Settings › Apps, then "Open the app store": the store, a dialog over it (ADR 0016, addendum of 2026-12-13). */
const open = async (state = seedState({ connections: [] }), api = createFakeApi(state)) => {
  const { router, services } = await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
  await settle(8);
  const store = await openStore();
  return { state, store, router, services };
};
/** The app store's dialog while it is open (the features, the sections and the lines), else Settings › Apps' list. */
const storeRoot = () => (document.querySelector(".app-store") ?? document.querySelector(".store")) as HTMLElement;
/** The services' lines on the store page, by name (the features on top aren't lines). */
const names = (store: HTMLElement) =>
  [...store.querySelectorAll(".store-rows .store-item__text b")].map((el) => el.textContent);
/** A service's line on the store page. */
const line = (store: HTMLElement, name: string) =>
  [...store.querySelectorAll<HTMLElement>(".store-rows .store-item")].find(
    (li) => li.querySelector(".store-item__text b")?.textContent === name,
  ) as HTMLElement;
/** The store's categories, the dialog's sections. */
const tabs = (store: HTMLElement) => within(store).getByRole("navigation", { name: "Categorias" });
const tabNames = (store: HTMLElement) => [...tabs(store).querySelectorAll("button")].map((b) => b.textContent);
const tab = (store: HTMLElement, name: string) => within(tabs(store)).getByRole("button", { name });
/** "Connect by address" under the store or the list: it opens the connect dialog itself. */
const byAddress = async () => {
  await click(within(storeRoot()).getByRole("button", { name: "Conectar pelo endereço" }));
  await settle(2);
};
/** "Manage apps" in the store: the store closes onto Settings › Apps. */
const toSettings = async () => {
  await click(within(storeRoot()).getByRole("link", { name: "Gerenciar aplicativos" }));
  await settle(8);
};
/** Whether a category is the one shown. */
const shown = (el: HTMLElement) => el.getAttribute("aria-current") === "page";
const pressEsc = (el: Element) => act(async () => fireEvent.keyDown(el, { key: "Escape" }));
const key = (el: Element, name: string) => act(async () => fireEvent.keyDown(el, { key: name }));
/** The store's suggestions while something is typed: each row's name and the words at its end. */
const suggested = () =>
  [...(screen().queryByRole("listbox", { name: "Sugestões" })?.querySelectorAll('[role="option"]') ?? [])].map((o) => [
    o.querySelector(".ac-searchsuggest__name")?.textContent,
    o.querySelector(".ac-searchsuggest__side")?.textContent ?? null,
  ]);
/** Whether an icon is drawn as `name` (its shape's first path). */
const drawnAs = (svg: Element | null | undefined, name: keyof typeof icons) =>
  svg?.querySelector("path")?.getAttribute("d") === icons[name].find(([tag]) => tag === "path")?.[1].d;
/** A backend whose catalog also lists Asana as the server does today: its vendor hasn't approved agentes.chat yet. */
const withSoonAsana = (state: FakeState) => {
  const api = createFakeApi(state);
  const asana: ConnectorDef = {
    ...(CATALOG.connectors.find((d) => d.id === "linear") as ConnectorDef),
    id: "asana",
    label: "Asana",
    description: "Asana tasks, projects and teams.",
    serverUrl: "https://mcp.asana.com/mcp",
    iconUrl: "/connectors/asana.svg",
    brandColor: "#F06A6A",
    available: false,
    soon: true,
  };
  api.connectors.catalog = async () => ({ ...CATALOG, connectors: [asana, ...CATALOG.connectors] });
  return api;
};
/** As the server leaves a first connection: every agent's, whole. */
const everyAgent = (api: ReturnType<typeof createFakeApi>, connectionId: string) =>
  (api.access as typeof api.access & { connected: (id: string, agents: string[]) => void }).connected(connectionId, [
    ADA_ID,
    ATLAS_ID,
  ]);
/** The dialog on top: the connect form (an address, a key, the advanced settings) or a connection's. */
const flow = () => screen().getAllByRole("dialog").at(-1) as HTMLElement;
/** The connect form, when one is open (none while connecting goes straight to the service's page). */
const connectForm = () => document.querySelector<HTMLElement>(".cflow");
/** A connection's dialog, on whichever of its pages it is. */
const conn = () => connectorDialog() as HTMLElement;
/** "Configurações avançadas" under the connect form: what connecting assumes, to change. */
const advanced = async () => {
  await click(within(flow()).getByText("Configurações avançadas"));
  await settle(2);
};
/** A way to sign in under "Como entrar" in the advanced settings. */
const howIn = async (way: string) => {
  await click(
    within(within(flow()).getByRole("radiogroup", { name: "Como entrar" })).getByRole("radio", { name: way }),
  );
  await settle(2);
};
/** Whether an agent's check in "Escolher agentes" is on. */
const checked = (id: string) => whoCheck(id).getAttribute("aria-checked");
/** What `access.set` saved for an agent, the last time. */
const putOf = (state: FakeState, agentId: string) =>
  state.calls.filter((c) => c.method === "access.set" && c.args[1] === agentId).at(-1)?.args[2] as
    | AccessInput
    | undefined;
/** The tools each save of a server's tools sent, by name: their access. */
const savedTools = (state: FakeState) =>
  state.calls
    .filter((c) => c.method === "customConnectors.saveTools")
    .map((c) =>
      Object.fromEntries(
        (c.args[2] as { tools: { name: string; access: string }[] }).tools.map((x) => [x.name, x.access]),
      ),
    );

/** ElevenLabs as the server lists it: a one-click server that signs in only. */
const withElevenLabs = (api: ReturnType<typeof createFakeApi>) => {
  const elevenlabs: ConnectorDef = {
    ...(CATALOG.connectors.find((d) => d.id === "linear") as ConnectorDef),
    id: "elevenlabs",
    label: "ElevenLabs",
    category: "marketing",
    description: "ElevenLabs voices, speech and voice agents.",
    serverUrl: "https://api.elevenlabs.io/v1/mcp",
    iconUrl: "/connectors/elevenlabs.svg",
    brandColor: null,
    auth: ["oauth"],
  };
  api.connectors.catalog = async () => ({ ...CATALOG, connectors: [...CATALOG.connectors, elevenlabs] });
};

describe("coding apps in the store", () => {
  function expectConnector(detail: HTMLElement, method: string, capability: string) {
    expect(detail.querySelector(".brand-art canvas")).toBeTruthy();
    expect(detail.querySelector(".connector-icon__mark")).toBeTruthy();
    expect([...detail.querySelectorAll(".store-strip > div")].map((row) => row.textContent)).toEqual([
      `Como conecta${method}`,
      "Quem usaAgentes autorizados",
    ]);
    expect([...detail.querySelectorAll(".store-caps li")].map((l) => l.textContent)).toEqual([
      capability,
      "Pedir alterações no código e executar testes",
      "Acompanhar o progresso e enviar instruções",
    ]);
    expect(within(detail).getByText("Depois de conectar")).toBeTruthy();
  }

  test("Development lists all coding logos and T3 Code starts a team connection that returns to the store", async () => {
    const { store, state } = await open();
    await click(tab(store, "Desenvolvimento"));
    expect(line(store, "T3 Code").querySelector(".connector-icon__mark")).toBeTruthy();
    expect(line(store, "Orca").querySelector(".connector-icon__mark")).toBeTruthy();
    expect(line(store, "Maestri").querySelector("img")?.getAttribute("src")).toBe("/brands/maestri.png");
    await searchStore(store, "t3code");
    expect(names(store)).toContain("T3 Code");
    const detail = await openService(store, "T3 Code");
    expectConnector(detail, "Endereço MCP", "Listar projetos do T3 Code");
    expect(detail.querySelector(".store-kind__text")?.textContent).toBe("MCP");
    expect(detail.textContent).not.toContain("Sharing & access");
    await click(within(detail).getByRole("button", { name: "Conectar T3 Code" }));
    await settle(4);
    expect(flow().textContent).toContain("Sharing & access");
    expect(flow().querySelector(".brand-art canvas")).toBeTruthy();
    await type(within(flow()).getByLabelText("Endereço do servidor MCP"), "https://t3.example.com/mcp");
    await advanced();
    expect(within(flow()).queryByRole("radio", { name: /Para mim/ })).toBeNull();
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(6);
    const input = state.calls.find((c) => c.method === "customConnectors.connect")?.args[1];
    expect(input).toMatchObject({
      serverUrl: "https://t3.example.com/mcp",
      label: "T3 Code",
      returnTo: `/org/${ORG_ID}/settings/connectors?apps=back`,
    });
    expect(input).not.toHaveProperty("personal");
    expect(input).not.toHaveProperty("initialAgentIds");
  });

  test("Orca explains the required CLI and opens computer pairing", async () => {
    const { store } = await open();
    const detail = await openService(store, "Orca");
    expectConnector(detail, "Computador pareado", "Listar repositórios abertos no Orca");
    expect(detail.querySelector(".store-kind__text")?.textContent).toBe("Computador");
    expect(detail.textContent).not.toContain("Orchestration");
    expect(detail.textContent).not.toContain("MCP");
    await click(within(detail).getByRole("button", { name: "Conectar Orca" }));
    await settle(8);
    expect(within(flow()).getByText("Conectar um computador")).toBeTruthy();
    expect(flow().textContent).toContain("Orchestration");
    expect(flow().querySelector("#dv-ch-computers")).toBeTruthy();
    expect(flow().querySelector("#dv-ch-phones")).toBeNull();
  });

  test("connecting Orca on a Mac already connected: allow commands, get Orca, and it ends on its own", async () => {
    const state = acmeState();
    const api = createFakeApi(state);
    const list = acmeDevices();
    const mac = list.devices.find((d) => d.id === MAC);
    if (!mac) throw new Error("Mac missing from fixture");
    mac.commandsAllowed = false;
    api.devices.list = async () => structuredClone(list);
    fakeMachinesOf.get(api)?.pair({
      id: MAC,
      name: mac.name,
      os: "darwin",
      accessAllow: true,
      pairedBy: { id: mac.ownerUserId ?? "", name: "Sam Rivera" },
      access: { folders: [], tools: { claude: true, codex: true, commands: false } },
    });
    const { store, services } = await open(state, api);
    await click(within(await openService(store, "Orca")).getByRole("button", { name: "Conectar Orca" }));
    await settle(8);
    const row = () => within(flow()).getByText(mac.name).closest(".dv-need") as HTMLElement;
    expect(row().textContent).toContain("os agentes rodam comandos neste computador");
    // The server says so once the computer took it.
    mac.commandsAllowed = true;
    await click(within(row()).getByRole("button", { name: "Permitir e conectar" }));
    await settle(8);
    expect(state.calls.find((c) => c.method === "machines.allowTool")?.args).toEqual([ORG_ID, MAC, "commands"]);
    expect(row().textContent).toContain("O Orca não foi encontrado");
    expect(within(row()).getByRole("link", { name: "Baixar o Orca" })).toBeTruthy();
    mac.toolchains.orca = "present";
    await act(async () => services.queryClient.invalidateQueries({ queryKey: keys.devices(ORG_ID) }));
    await settle(8);
    const done = screen().getByRole("dialog", { name: "O Orca está conectado" });
    await click(within(done).getByRole("button", { name: "Pronto" }));
    await settle(4);
    expect(screen().queryByRole("dialog", { name: "O Orca está conectado" })).toBeNull();
  });

  test("Maestri opens computer pairing when the person has no eligible computer", async () => {
    const { store } = await open();
    const detail = await openService(store, "Maestri");
    expect(detail.textContent).toContain("Listar espaços de trabalho do Maestri");
    await click(within(detail).getByRole("button", { name: "Conectar Maestri" }));
    await settle(8);
    expect(flow().querySelector("#dv-ch-computers")).toBeTruthy();
    expect(flow().textContent).toContain("execução de comandos");
  });

  test("Maestri pairs by Wire on the chosen computer, then disconnects the link without unpairing the computer", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const computers = [{ id: MAC, label: "Studio" }];
    const link = { id: "wire", machineId: MAC, label: "Studio" };
    const writes: unknown[] = [];
    let connected = false;
    api.code.maestri = async () => ({ computers, links: connected ? [link] : [] });
    api.code.pairMaestri = async (_org, data) => {
      writes.push(data);
      connected = true;
    };
    api.code.forgetMaestri = async (_org, id) => {
      writes.push(id);
      connected = false;
    };
    const { store } = await open(state, api);
    const detail = await openService(store, "Maestri");
    await click(within(detail).getByRole("button", { name: "Conectar Maestri" }));
    await settle(5);
    expect(flow().textContent).toContain("Studio");
    expect(flow().textContent).toContain("Settings → Wire");
    const code = within(flow()).getByRole("group", { name: "Código de pareamento" });
    const connect = () => within(flow()).getByRole("button", { name: "Conectar" });
    expect(connect().hasAttribute("disabled")).toBe(true);
    await type(within(code).getByRole("textbox", { name: "Dígito 1 de 6" }), "010203");
    await click(connect());
    await settle(6);
    expect(writes).toEqual([{ machineId: MAC, code: "010203", port: 7434 }]);
    const linked = await openService(store, "Maestri");
    expect(linked.textContent).toContain("Studio");
    expect(linked.textContent).toContain("Use o Maestri");
    await click(within(linked).getByRole("button", { name: "Gerenciar conexão" }));
    await settle(4);
    expect(flow().textContent).toContain("Desconectar o Maestri em Studio?");
    await click(within(flow()).getByRole("button", { name: "Cancelar" }));
    await settle(5);
    await toSettings();
    await click(within(connectionLine("Maestri")).getByRole("button"));
    await settle(5);
    await click(within(flow()).getByRole("button", { name: "Desconectar" }));
    await settle(6);
    expect(writes[1]).toBe(link.id);
    expect(connectedNames()).not.toContain("Maestri");
  });

  test("Maestri requires the Tailscale key and never echoes a rejected pairing code", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const writes: unknown[] = [];
    api.code.maestri = async () => ({ computers: [{ id: MAC, label: "Studio" }], links: [] });
    api.code.pairMaestri = async (_org, data) => {
      writes.push(data);
      throw new ApiError(400, "maestri.invalid_code", "Private Wire response");
    };
    const { store } = await open(state, api);
    const detail = await openService(store, "Maestri");
    await click(within(detail).getByRole("button", { name: "Conectar Maestri" }));
    await settle(5);
    const form = within(flow());
    const connect = () => form.getByRole("button", { name: "Conectar" });
    const firstDigit = () => form.getByRole("textbox", { name: "Dígito 1 de 6" }) as HTMLInputElement;
    await type(firstDigit(), "010203");
    await click(form.getByText("Configurações avançadas"));
    await settle(2);
    await type(form.getByLabelText("Endereço IPv4 do Tailscale (opcional)"), "100.65.0.42");
    await type(form.getByLabelText("Porta"), "8456");
    await click(connect());
    expect(writes).toHaveLength(0);
    expect(flow().textContent).toContain("Confira o IP do Tailscale");
    const securityKey = Array(32).fill("AB").join(":");
    const keyField = form.getByLabelText("Chave de segurança");
    expect(keyField.getAttribute("type")).toBe("password");
    expect(keyField.getAttribute("data-1p-ignore")).not.toBeNull();
    await type(keyField, securityKey);
    await click(connect());
    await settle(5);
    expect(writes).toEqual([{ machineId: MAC, code: "010203", port: 8456, host: "100.65.0.42", securityKey }]);
    expect(flow().textContent).toContain("Confira os seis números");
    expect(flow().textContent).not.toContain("Private Wire response");
    expect(firstDigit().value).toBe("");
  });

  test("a renamed T3 Code account opens in place and an expired one has no connected check", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.t3.example.com/mcp",
      label: "Projetos Acme",
      returnTo: "/",
    });
    const list = api.customConnectors.list;
    api.customConnectors.list = async (orgId) =>
      (await list(orgId)).map((s) => ({
        ...s,
        status: "needs_reconnect",
        tools: [
          {
            name: "t3_thread_launch",
            label: "Launch",
            description: "",
            access: null,
            readOnlyHint: false,
            firstSeenAt: "2026-01-01T12:00:00.000Z",
          },
        ],
      }));
    const { store } = await open(state, api);
    const detail = await openService(store, "T3 Code");
    expect(line(store, "T3 Code").querySelector(".store-state")).toBeNull();
    expect(detail.textContent).toContain("Precisa reconectar");
    expect(detail.textContent).not.toContain("Sharing & access");
    await click(within(detail).getByRole("button", { name: "Gerenciar conexão" }));
    await settle(4);
    expect(conn().textContent).toContain("Projetos Acme");
    expect(state.calls.filter((c) => c.method === "customConnectors.connect")).toHaveLength(1);
  });

  test("the Orca computer is listed by name in Apps and can be managed from the store", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const devices = acmeDevices();
    const mac = devices.devices.find((d) => d.id === MAC);
    if (!mac) throw new Error("Mac missing from fixture");
    mac.toolchains.orca = "1.0";
    mac.commandsAllowed = true;
    mac.mayUse = true;
    api.devices.list = async () => devices;
    const { store, router } = await open(state, api);
    const detail = await openService(store, "Orca");
    expect(line(store, "Orca").querySelector(".store-state")?.textContent).toBe("Conectado");
    expect(detail.textContent).toContain(mac.name);
    expect(detail.textContent).toContain("Use o Orca");
    expect(detail.textContent).not.toContain("Orchestration");
    expect(within(detail).getByRole("button", { name: "Gerenciar computadores" })).toBeTruthy();
    await backToList();
    await toSettings();
    expect(connectionLine("Orca").textContent).toContain(mac.name);
    expect(connectionLine("Orca").querySelector(".connector-icon__mark")).toBeTruthy();
    const fromStore = await openService(await openStore(), "Orca");
    await click(within(fromStore).getByRole("button", { name: "Gerenciar computadores" }));
    await settle(10);
    expect(router.state.location.pathname).toBe(`/org/${ORG_ID}/settings/devices/${MAC}`);
  });

  test("a paired computer without the Orca CLI can be managed without pairing again", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    api.devices.list = async () => acmeDevices();
    const { store, router } = await open(state, api);
    const detail = await openService(store, "Orca");
    expect(line(store, "Orca").querySelector(".store-state")).toBeNull();
    expect(within(detail).getByRole("button", { name: "Conectar Orca" })).toBeTruthy();
    await click(within(detail).getByRole("button", { name: "Gerenciar computadores" }));
    await settle(10);
    expect(router.state.location.pathname).toBe(`/org/${ORG_ID}/settings/devices`);
  });

  test("a member without team connector rights cannot start a T3 Code connection from the store", async () => {
    const state = seedState({ connections: [] });
    const org = state.me?.organizations[0];
    if (org) org.role = "member";
    const { store } = await open(state);
    await searchStore(store, "t3code");
    expect(names(store)).not.toContain("T3 Code");
  });
});

describe("the app store: a dialog", () => {
  test("six suggestions as features; a line per service with no tags; tabs by category and search", async () => {
    const { store } = await open();
    // Suggested first (not connected yet, in a fixed order); they leave the lines below.
    expect([...store.querySelectorAll(".store-feats .store-open")].map((b) => b.textContent)).toEqual([
      "Sentry",
      "Notion",
      "Linear",
      "GitHub",
      "Canva",
      "Google Drive",
    ]);
    expect(names(store)).not.toContain("GitHub");
    // A feature's mark in its brand's color (Linear's), on the brand's art.
    const linear = [...store.querySelectorAll(".store-role")].find((r) => r.textContent?.includes("Linear"));
    expect(linear?.querySelector(".connector-icon__mark")?.getAttribute("style")?.toLowerCase()).toContain("#5e6ad2");
    expect(linear?.querySelector(".brand-art canvas")).not.toBeNull();
    // A search lists every service as a line, the featured ones too.
    await searchStore(store, "notion");
    const notion = line(store, "Notion");
    expect(notion.textContent).toContain("Páginas e bancos de dados.");
    // No tags on a line: no category, no "One click".
    expect(notion.querySelectorAll(".ac-chip")).toHaveLength(0);
    expect(notion.textContent).not.toContain("Um clique");
    // No Connect of its own: the whole line opens the service's dialog, an arrow at its end.
    expect(within(notion).queryByRole("button", { name: "Conectar Notion" })).toBeNull();
    expect(within(notion).getByRole("button", { name: "Notion" })).toBeTruthy();
    expect(notion.querySelector(".store-item__chev")).not.toBeNull();
    // The brand icon is a mask of our own file; Notion takes the ink.
    expect(notion.querySelector(".connector-icon__mark")?.getAttribute("style")).toContain("/connectors/notion.svg");
    // Canva's mark keeps its colors: drawn as it is, not as a mask. No icon (Slack here): a plug, never initials.
    await searchStore(store, "canva");
    expect(line(store, "Canva").querySelector("img")?.getAttribute("src")).toBe("/brands/canva.svg");
    await searchStore(store, "slack");
    const slack = line(store, "Slack");
    const plain = slack.querySelector(".connector-icon--mono");
    expect([plain?.textContent, Boolean(plain?.querySelector(".ac-icon"))]).toEqual(["", true]);
    // Not configured on this server: "Coming soon" with a lock, and its dialog can't connect.
    expect([slack.hasAttribute("data-soon"), slack.querySelector(".store-state")?.textContent]).toEqual([
      true,
      "Em breve",
    ]);
    expect(within(slack).queryByRole("button", { name: "Conectar Slack" })).toBeNull();
    const page = await openService(store, "Slack");
    expect(within(page).getByRole("button", { name: "Em breve" }).hasAttribute("disabled")).toBe(true);
    // What it is shows once, beside its name (ADR 0280); the page says nothing else about MCP.
    expect(page.querySelector(".store-kind")?.textContent).toBe("MCP");
    expect(page.textContent?.replace("MCP", "")).not.toMatch(/MCP/);
    await backToList();
    await searchStore(storeRoot(), "");

    // "Featured", then the categories by name.
    expect(tabNames(storeRoot())).toEqual([
      "Destaques",
      "Automação",
      "Desenvolvimento",
      "Docs",
      "Marketing",
      "Pagamentos",
      "Produto",
      "Suporte",
    ]);
    expect(shown(tab(storeRoot(), "Destaques"))).toBe(true);
    await click(tab(storeRoot(), "Docs"));
    expect(shown(tab(storeRoot(), "Docs"))).toBe(true);
    expect(names(storeRoot())).toEqual(["Google Drive", "Notion"]);
    await searchStore(storeRoot(), "notion");
    expect(names(storeRoot())).toEqual(["Notion"]);
  });

  test("social networks: a category of their own, each line in its brand's mark and color", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const whatsapp: ConnectorDef = {
      ...(CATALOG.connectors.find((d) => d.id === "drive") as ConnectorDef),
      id: "whatsapp",
      label: "WhatsApp",
      category: "social",
      description: "WhatsApp Business messages and templates.",
      serverUrl: "https://backend.composio.dev/api/v3.1/toolkits/whatsapp",
      iconUrl: "/connectors/whatsapp.svg",
      brandColor: "#25D366",
    };
    api.connectors.catalog = async () => ({ ...CATALOG, connectors: [...CATALOG.connectors, whatsapp] });
    const { store } = await open(state, api);
    expect(tabNames(store).slice(-2)).toEqual(["Redes sociais", "Suporte"]);
    await click(tab(store, "Redes sociais"));
    expect(names(store)).toEqual(["WhatsApp"]);
    const whats = line(store, "WhatsApp");
    expect(whats.textContent).toContain("Mensagens e modelos do WhatsApp Business.");
    const mark = whats.querySelector(".connector-icon__mark")?.getAttribute("style")?.toLowerCase();
    expect([mark?.includes("/connectors/whatsapp.svg"), mark?.includes("#25d366")]).toEqual([true, true]);
  });

  test("ElevenLabs: found by what it does in the person's language, in its mark, signing in only", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    withElevenLabs(api);
    const { store } = await open(state, api);
    await searchStore(store, "agentes de voz");
    expect(names(store)).toEqual(["ElevenLabs"]);
    const mark = line(store, "ElevenLabs").querySelector(".connector-icon__mark")?.getAttribute("style");
    expect(mark).toContain("/connectors/elevenlabs.svg");
    const dialog = await openService(store, "ElevenLabs");
    expect(dialog.textContent).toContain("Ver agentes de voz e suas conversas");
    expect(dialog.textContent).toContain("Gerar fala e criar agentes de voz");
    expect([...dialog.querySelectorAll(".store-strip > div")].map((d) => d.textContent)[0]).toBe(
      "Como conectaUm clique",
    );
    await click(within(dialog).getByRole("button", { name: "Configurações avançadas" }));
    await settle(4);
    expect(within(flow()).queryByLabelText("Chave de API")).toBeNull();
  });

  test("Executor: one click at its hosted server, or the address of one's own under advanced settings", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const executor: ConnectorDef = {
      ...(CATALOG.connectors.find((d) => d.id === "linear") as ConnectorDef),
      id: "executor",
      label: "Executor",
      category: "dev",
      description: "Your MCP servers and APIs in Executor, through one connection.",
      serverUrl: "https://mcp.executor.sh/mcp",
      iconUrl: "/brands/executor.png",
      brandColor: null,
      auth: ["oauth", "api_key"],
      address: "optional",
    };
    api.connectors.catalog = async () => ({ ...CATALOG, connectors: [...CATALOG.connectors, executor] });
    const { store } = await open(state, api);
    await searchStore(store, "gateway");
    expect(names(store)).toEqual(["Executor"]);
    const dialog = await openService(store, "Executor");
    expect(dialog.textContent).toContain("Seus servidores MCP e APIs, numa conexão só.");
    expect(dialog.textContent).toContain("Por padrão, rodar ferramentas e código pede sua aprovação");
    await click(within(dialog).getByRole("button", { name: "Configurações avançadas" }));
    await settle(4);
    const own = within(flow()).getByLabelText("Seu próprio endereço");
    expect(own.getAttribute("placeholder")).toBe("https://mcp.executor.sh/mcp");
    // Not an address: said under the field, nothing sent.
    await type(own, "executor.example.com");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    expect(flow().textContent).toContain("Use um endereço que comece com https://.");
    expect(state.calls.filter((c) => c.method === "customConnectors.connect")).toHaveLength(0);
    // Its host alone: the hosted server's path goes after it.
    await type(own, "https://executor.example.com");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(6);
    expect(state.calls.find((c) => c.method === "customConnectors.connect")?.args[1]).toMatchObject({
      serverUrl: "https://executor.example.com/mcp",
      label: "Executor",
      preset: "executor",
    });
  });

  test("under the features, the Data row shows Amplitude, Mixpanel and PostHog alone; See all opens the category", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const base = CATALOG.connectors.find((d) => d.id === "linear") as ConnectorDef;
    const data = (id: string, label: string): ConnectorDef => ({
      ...base,
      id,
      label,
      category: "data",
      description: `${label} data.`,
      iconUrl: `/connectors/${id}.svg`,
      brandColor: null,
    });
    const extra = [
      data("himetrica", "Himetrica"),
      data("posthog", "PostHog"),
      data("mixpanel", "Mixpanel"),
      data("amplitude", "Amplitude"),
    ];
    api.connectors.catalog = async () => ({ ...CATALOG, connectors: [...CATALOG.connectors, ...extra] });
    const { store } = await open(state, api);
    const row = within(store).getByRole("region", { name: "Dados" });
    expect(names(row)).toEqual(["Amplitude", "Mixpanel", "PostHog"]);
    await click(within(row).getByRole("button", { name: "Ver todos" }));
    expect(shown(tab(storeRoot(), "Dados"))).toBe(true);
    expect(names(storeRoot())).toEqual(["Himetrica", "PostHog", "Mixpanel", "Amplitude"]);
  });

  test("Runway and Ramp: found by what they do in the person's language, in their marks, one click; what asks is said", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const base = CATALOG.connectors.find((d) => d.id === "linear") as ConnectorDef;
    const tile = (id: string, label: string, category: ConnectorDef["category"], description: string) => ({
      ...base,
      id,
      label,
      category,
      description,
      serverUrl: `https://mcp.${id}.example.com/mcp`,
      iconUrl: `/connectors/${id}.svg`,
      brandColor: null,
      auth: ["oauth", "api_key"] as ConnectorDef["auth"],
    });
    const extra = [
      tile("runway", "Runway", "marketing", "Runway video, image and audio generation."),
      tile("ramp", "Ramp", "payments", "Ramp spend, cards, receipts, bills and reimbursements, read only."),
    ];
    api.connectors.catalog = async () => ({ ...CATALOG, connectors: [...CATALOG.connectors, ...extra] });
    const { store } = await open(state, api);
    await searchStore(store, "geração de vídeo");
    expect(names(store)).toEqual(["Runway"]);
    expect(line(store, "Runway").querySelector(".connector-icon__mark")?.getAttribute("style")).toContain(
      "/connectors/runway.svg",
    );
    const runway = await openService(store, "Runway");
    expect(runway.textContent).toContain("Gerar e editar vídeos e imagens");
    expect(runway.querySelector("[data-asks]")?.textContent).toBe("Cada geração pede sua aprovação");
    expect([...runway.querySelectorAll(".store-strip > div")].map((d) => d.textContent)[0]).toBe(
      "Como conectaUm clique",
    );
    await backToList();
    await searchStore(storeRoot(), "contas a pagar");
    expect(names(storeRoot())).toEqual(["Ramp"]);
    const ramp = await openService(storeRoot(), "Ramp");
    expect(ramp.textContent).toContain("Ver gastos, recibos e contas a pagar");
    expect(ramp.querySelector("[data-asks]")).toBeNull();
  });

  test("nothing found: one of our agents searching, with the way in by address", async () => {
    const { store } = await open();
    const empty = () => store.querySelector<HTMLElement>(".catalog__empty");
    await searchStore(store, " zzz ");
    // No lines behind it: the empty state carries the way in.
    expect(names(store)).toEqual([]);
    const box = empty() as HTMLElement;
    expect(box.querySelector(".ac-empty__art[aria-hidden='true'] canvas.ac-searchpx")).not.toBeNull();
    expect(box.querySelector(".ac-empty__title")?.textContent).toBe("Nada encontrado com “zzz”.");
    expect(box.querySelector(".ac-empty__text")?.textContent).toBe(
      "Você pode conectar qualquer serviço pelo endereço dele.",
    );
    // Its button opens the connect dialog by address, right there.
    await click(within(box).getByRole("button", { name: "Conectar pelo endereço" }));
    await settle(2);
    expect(screen().getByRole("dialog", { name: /^Conectar pelo endereço/ })).toBeTruthy();
    await pressEsc(screen().getByRole("dialog", { name: /^Conectar pelo endereço/ }));
    await settle(2);
    // Clearing the search brings the store back, empty state gone.
    await searchStore(store, "");
    expect(empty()).toBeNull();
    expect(names(store).length).toBeGreaterThan(0);
  });

  test("the search suggests as it is typed, the typed part heavier; Down and Enter open a service", async () => {
    const { store } = await open();
    const box = storeSearch(store);
    // On top of the categories, nothing suggested before a word.
    expect(box.closest(".ac-dialog__navsearch")).not.toBeNull();
    expect(screen().queryByRole("listbox")).toBeNull();
    await type(box, "noti");
    await settle(2);
    expect(box.getAttribute("aria-expanded")).toBe("true");
    expect(suggested()).toEqual([
      ["Notion", "Docs"],
      ["Ver 1 resultado", null],
    ]);
    const notion = screen().getAllByRole("option")[0] as HTMLElement;
    expect(notion.querySelector(".ac-searchsuggest__name b")?.textContent).toBe("Noti");
    // Typing alone leaves the page as it was.
    expect(shown(tab(store, "Destaques"))).toBe(true);
    await key(box, "ArrowDown");
    expect([box.getAttribute("aria-activedescendant"), notion.getAttribute("aria-selected")]).toEqual([
      notion.id,
      "true",
    ]);
    await key(box, "Enter");
    await settle(4);
    expect(service("Notion")).toBeTruthy();
    expect(screen().queryByRole("listbox")).toBeNull();
  });

  test("Enter shows every result as the page, best first; a category suggested opens it and leaves the search", async () => {
    const { store } = await open();
    const box = storeSearch(store);
    await type(box, "docs");
    await settle(2);
    await key(box, "Enter");
    await settle(2);
    expect(screen().queryByRole("listbox")).toBeNull();
    expect(store.querySelector(".store-sec__head h3")?.textContent).toBe("2 resultados para “docs”");
    expect(names(store)).toEqual(["Google Drive", "Notion"]);
    // No category is the page while results are.
    expect(tabNames(store).some((name) => shown(tab(store, name ?? "")))).toBe(false);
    // Services and categories both: each under its heading.
    await type(box, "pag");
    await settle(2);
    const list = screen().getByRole("listbox", { name: "Sugestões" });
    const groups = within(list).getAllByRole("group");
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual(["Apps", "Categorias"]);
    expect(suggested().map(([name]) => name)).toContain("Pagamentos");
    await click(within(groups[1] as HTMLElement).getAllByRole("option")[0] as HTMLElement);
    await settle(2);
    expect([shown(tab(store, "Pagamentos")), storeSearch(store).value, names(store)]).toEqual([true, "", ["Stripe"]]);
  });

  test("Esc closes the suggestions, then leaves the search, then the store", async () => {
    const { store } = await open();
    const box = storeSearch(store);
    await type(box, "noti");
    await settle(2);
    await pressEsc(box);
    await settle(2);
    expect([screen().queryByRole("listbox"), box.value, openDialogs()]).toEqual([null, "noti", ["store"]]);
    await key(box, "Enter");
    await settle(2);
    expect(names(store)).toEqual(["Notion"]);
    await pressEsc(box);
    await settle(2);
    expect([box.value, shown(tab(store, "Destaques")), openDialogs()]).toEqual(["", true, ["store"]]);
    await pressEsc(box);
    await settle(4);
    expect(openDialogs()).toEqual([]);
  });

  test("an address typed connects by it, nothing found offers that too, and a service coming soon is shown, never taken", async () => {
    const state = seedState({ connections: [] });
    const { store } = await open(state, withSoonAsana(state));
    const box = storeSearch(store);
    await type(box, "asana");
    await settle(2);
    const asana = screen().getAllByRole("option")[0] as HTMLElement;
    expect([asana.textContent, asana.getAttribute("aria-disabled")]).toEqual(["AsanaEm breve", "true"]);
    await click(asana);
    await settle(2);
    expect(openDialogs()).toEqual(["store"]);
    await type(box, "zzz");
    await settle(2);
    expect(screen().getByRole("listbox", { name: "Sugestões" }).textContent).toContain("Nada encontrado com “zzz”.");
    expect(suggested()).toEqual([["Conectar pelo endereço", null]]);
    const address = "https://mcp.example.com/mcp";
    await type(box, address);
    await settle(2);
    expect(screen().getAllByRole("option")[0]?.textContent).toBe(`Conectar pelo endereço${address}`);
    await key(box, "ArrowDown");
    await key(box, "Enter");
    await settle(4);
    const dialog = screen().getByRole("dialog", { name: /^Conectar pelo endereço/ });
    expect((within(dialog).getByLabelText("Endereço do servidor MCP") as HTMLInputElement).value).toBe(address);
  });

  test("a vendor that hasn't approved agentes.chat yet: greyed, a lock and 'Coming soon', last, and its line opens nothing", async () => {
    const state = seedState({ connections: [] });
    const { store } = await open(state, withSoonAsana(state));
    await click(tab(store, "Produto"));
    // With what can't connect here, last in its category.
    expect(names(store)).toEqual(["Linear", "Asana"]);
    const asana = line(store, "Asana");
    const opens = within(asana).getByRole("button", { name: "Asana, em breve" }) as HTMLButtonElement;
    expect([asana.hasAttribute("data-soon"), opens.disabled]).toEqual([true, true]);
    const state_ = asana.querySelector(".store-state");
    expect(state_?.textContent).toBe("Em breve");
    expect(drawnAs(state_?.querySelector("svg"), "lock")).toBe(true);
    expect(within(asana).queryByRole("button", { name: "Conectar Asana" })).toBeNull();
    await click(opens);
    expect(document.querySelector(".store-dialog")).toBeNull();
    // The store alone: no service's dialog over it.
    expect(
      screen()
        .queryAllByRole("dialog")
        .map((d) => d.className),
    ).toEqual(["ac-dialog ac-dialog--xl app-store"]);
    const starts = ["customConnectors.connect", "connectors.startOAuth", "connectors.connectWithKey"];
    expect(state.calls.filter((c) => starts.includes(c.method))).toEqual([]);
  });

  test("a 'soon' one connected by its address (with a key) is a connection like any other: Connected, no lock, it opens", async () => {
    const state = seedState({ connections: [] });
    const api = withSoonAsana(state);
    await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://mcp.asana.com/mcp",
      label: "Asana",
      apiKey: "asana_key_123456",
      returnTo: "/",
    });
    const { store } = await open(state, api);
    await click(tab(store, "Produto"));
    const asana = line(store, "Asana");
    const opens = within(asana).getByRole("button", { name: "Asana, conectado" }) as HTMLButtonElement;
    expect([opens.disabled, asana.hasAttribute("data-soon")]).toEqual([false, false]);
    expect(asana.querySelector(".store-state")?.textContent).toBe("Conectado");
    // Not sent last with what can't connect: in the catalog's order with the others.
    expect(names(store)).toEqual(["Asana", "Linear"]);
    await click(opens);
    await settle(4);
    expect(
      within(service("Asana")).getByRole("button", { name: "Adicionar outra conta do Asana" }).hasAttribute("disabled"),
    ).toBe(false);
  });

  test("a line opens its service's dialog: what agents could do, what asks, how it connects; its × closes it", async () => {
    const { store } = await open();
    const notion = await openService(store, "Notion");
    expect(notion.textContent).toContain("O que os agentes poderão fazer");
    expect(notion.textContent).toContain("Buscar e ler páginas");
    // The strip: how it connects, who uses it.
    const strip = [...notion.querySelectorAll(".store-strip > div")].map((d) => d.textContent);
    expect(strip).toEqual(["Como conectaUm clique", "Quem usaVocê escolhe depoisAlterar"]);
    // The strip already says who uses it: nothing under it says it again.
    expect(within(notion).queryByRole("heading", { level: 4, name: "Depois de conectar" })).toBeNull();
    // Who manages connectors may change what connecting assumes: the foot offers it beside Connect.
    const foot = notion.querySelector(".ac-dialog__foot") as HTMLElement;
    expect([...foot.querySelectorAll("button")].map((b) => b.textContent)).toEqual([
      "Configurações avançadas",
      "Conectar Notion",
    ]);
    // Its × closes it, the store under it; another line opens its own.
    await backToList();
    expect(document.querySelector(".store-dialog")).toBeNull();
    const github = await openService(storeRoot(), "GitHub");
    // What always asks for approval is marked in what agents could do, and said there alone: the strip doesn't repeat it.
    expect(github.querySelector("[data-asks]")?.textContent).toBe("Por padrão, merge e deploy pedem sua aprovação");
    expect([...github.querySelectorAll(".store-strip > div")].map((d) => d.textContent)).toEqual([
      "Como conectaUm clique ou chave de API",
      "Quem usaVocê escolhe depoisAlterar",
    ]);
  });

  test("a service with no mark of its own has no art band: its dialog's head starts at the dialog's top", async () => {
    const { store } = await open();
    expect((await openService(store, "Notion")).querySelector(".ac-dialog__cover canvas")).not.toBeNull();
    await backToList();
    const slack = await openService(storeRoot(), "Slack");
    expect(slack.querySelector(".ac-dialog__cover")).toBeNull();
    expect(slack.querySelector(".ac-dialog__title")?.textContent).toContain("Slack");
  });

  test("with nothing to choose (a member, a key-only service), the foot holds Connect alone: the strip says how", async () => {
    const state = seedState({ connections: [] });
    const org = state.me?.organizations[0];
    if (org) org.role = "member";
    const { store } = await open(state);
    const sentry = await openService(store, "Sentry");
    expect(within(sentry).queryByRole("button", { name: "Configurações avançadas" })).toBeNull();
    expect(sentry.querySelector(".ac-dialog__foot-note")).toBeNull();
    expect([...sentry.querySelectorAll(".store-strip > div")].map((d) => d.textContent)[0]).toBe(
      "Como conectaChave de API",
    );
  });

  /** The strip's "Quem usa" in a service's dialog, and its "Alterar" (none where there is nothing to choose). */
  const whoUses = (dialog: HTMLElement) => {
    const words = dialog.querySelector(".store-strip > div:last-child dd > :first-child");
    return (words?.querySelector(":scope > span:last-child") ?? words)?.textContent ?? null;
  };
  const change = (dialog: HTMLElement) => within(dialog).queryByRole("button", { name: "Alterar: Quem usa" });
  /** Picks agents before connecting, and goes back to the service. */
  const pickBefore = async (dialog: HTMLElement, ...ids: string[]) => {
    await click(change(dialog) as HTMLElement);
    expect(whoChoice("Todos os agentes").getAttribute("aria-checked")).toBe("false");
    await openPick();
    for (const id of ids) await click(whoCheck(id));
    await pickDone();
    await click(screen().getByRole("button", { name: "Voltar" }));
  };

  test("who uses it, picked before connecting: only they get it, and its return says so without asking", async () => {
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    const { state, store } = await open();
    const github = await openService(store, "GitHub");
    await pickBefore(github, ADA_ID);
    expect(whoUses(github)).toBe("Ada. O outro agente não usa.");
    // Closed without connecting, the next opening starts with none again.
    await backToList();
    expect(whoUses(await openService(storeRoot(), "GitHub"))).toBe("Você escolhe depois");
    await pickBefore(service("GitHub"), ADA_ID);
    await click(within(service("GitHub")).getByRole("button", { name: "Conectar GitHub" }));
    await settle(4);
    expect(left).toHaveLength(1);
    expect(state.calls.find((c) => c.method === "connectors.startOAuth")?.args[2]).toMatchObject({
      initialAgentIds: [ADA_ID],
    });
    // Nothing is saved on an agent before the app is connected.
    expect(state.calls.filter((c) => c.method === "access.set")).toEqual([]);

    cleanup();
    const back = seedState();
    await renderApp(`/org/${ORG_ID}/notifications?apps=back&connected=github`, { api: createFakeApi(back) });
    await settle(10);
    expect(connectedWho()).toBeNull();
    expect(toasts()).toEqual(["GitHub conectado.Ada pode usar. Ada já começou a rotina PRs esperando revisão.Ajustar"]);
  });

  test("picked before connecting with a key: kept through Configurações avançadas", async () => {
    const { state, store } = await open();
    const github = await openService(store, "GitHub");
    await pickBefore(github, ADA_ID);
    await click(within(github).getByRole("button", { name: "Configurações avançadas" }));
    await settle(4);
    await howIn("Chave de API");
    await type(within(flow()).getByLabelText("Chave de API"), "ghp_abcdef123456");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    expect(state.calls.find((c) => c.method === "connectors.connectWithKey")?.args[1]).toMatchObject({
      initialAgentIds: [ADA_ID],
    });
    expect(connectedWho()).toBeNull();
    expect(toasts().at(-1)).toStartWith("GitHub conectado.Ada pode usar.");
  });

  test("nobody picked, then connected as the person's own: the notice says nobody has it, not that their agents do", async () => {
    const { store } = await open();
    const github = await openService(store, "GitHub");
    await click(within(github).getByRole("button", { name: "Configurações avançadas" }));
    await settle(4);
    await click(
      within(within(flow()).getByRole("radiogroup", { name: "Para quem" })).getByRole("radio", { name: "Pessoal" }),
    );
    await settle(2);
    await howIn("Chave de API");
    await type(within(flow()).getByLabelText("Chave de API"), "ghp_abcdef123456");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    if (connectedWho()) await finishWho();
    expect(toasts().at(-1)).toStartWith("GitHub conectado.Nenhum agente pode usar");
  });

  test("the service connected by someone else while its dialog was open: the pick goes with the other account", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const { store, services } = await open(state, api);
    const notion = await openService(store, "Notion");
    await pickBefore(notion, ADA_ID);
    await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://mcp.notion.com/mcp",
      label: "Notion",
      apiKey: "example-key",
      returnTo: "/",
    });
    state.calls.length = 0;
    await act(async () => services.queryClient.invalidateQueries({ queryKey: keys.customServers(ORG_ID) }));
    await settle(4);
    await click(notion.querySelector(".ac-dialog__foot .ac-btn--primary") as HTMLElement);
    await settle(6);
    await type(within(flow()).getByLabelText("Chave de API"), "example-key");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(6);
    expect(state.calls.find((c) => c.method === "customConnectors.connect")?.args[1]).toMatchObject({
      initialAgentIds: [ADA_ID],
    });
  });

  test("no Alterar where there is no pick to carry: GitHub's own app, a member's own connection, one connected", async () => {
    const withApp = seedState({ connections: [] });
    withApp.githubApp = { installable: true, installations: [] };
    const { store } = await open(withApp);
    expect(change(await openService(store, "GitHub"))).toBeNull();
    await backToList();
    expect(change(await openService(storeRoot(), "Notion"))).not.toBeNull();
    cleanup();
    const member = seedState({ connections: [] });
    const org = member.me?.organizations[0];
    if (org) org.role = "member";
    expect(change(await openService((await open(member)).store, "Notion"))).toBeNull();
    cleanup();
    expect(change(await openService((await open(seedState())).store, "GitHub"))).toBeNull();
  });

  test("a service's dialog closed, the store is as it was: the search and its lines", async () => {
    const { store } = await open();
    await click(tab(store, "Docs"));
    await openService(store, "Notion");
    await backToList();
    expect(storeSearch(storeRoot()).value).toBe("Notion");
    expect(names(storeRoot())).toEqual(["Notion"]);
    await searchStore(storeRoot(), "");
    expect(shown(tab(storeRoot(), "Docs"))).toBe(true);
    expect(names(storeRoot())).toEqual(["Google Drive", "Notion"]);
  });

  test("the dialog's Connect closes it and goes straight to the service's page, saying so; a feature opens its dialog, wherever it is pressed", async () => {
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    const { state, store } = await open();
    await pick(store, "GitHub");
    // No form in between: the service's dialog closes over the store, a notice says where the person is going, and
    // off they go, to come back to the page the store was over (marked, so the store's return reads it).
    expect(openDialogs()).toEqual(["store"]);
    expect(toasts()).toEqual(["Abrindo a página do GitHub…"]);
    expect(state.calls.find((c) => c.method === "connectors.startOAuth")?.args).toEqual([
      ORG_ID,
      "github",
      { returnTo: `/org/${ORG_ID}/settings/connectors?apps=back`, serverUrl: undefined },
    ]);
    expect(left).toHaveLength(1);
    expect(left[0]).toStartWith("https://github.com/login/oauth/authorize");
    await searchStore(storeRoot(), "");
    // The large feature's See more, and a smaller one by its name (the whole card is that button).
    const hero = storeRoot().querySelector(".store-hero") as HTMLElement;
    const heroName = hero.querySelector(".store-open")?.textContent ?? "";
    await click(within(hero).getByRole("button", { name: `Ver mais sobre ${heroName}` }));
    await settle(4);
    expect(service(heroName).querySelector(".ac-dialog__cover canvas")).not.toBeNull();
    await backToList();
    const card = storeRoot().querySelector(".store-role") as HTMLElement;
    const cardName = card.querySelector(".store-open")?.textContent ?? "";
    await click(card.querySelector(".store-open") as HTMLElement);
    await settle(4);
    expect(service(cardName)).toBeTruthy();
  });

  test("back from the service's page in the store: one notice says it connected, and Ajustar opens its dialog there", async () => {
    const state = seedState();
    const api = createFakeApi(state);
    everyAgent(api, "conn-gh");
    // The page the store was over (the inbox here), marked as the store's return.
    const { router } = await renderApp(`/org/${ORG_ID}/notifications?apps=back&connected=github`, { api });
    await settle(10);
    await finishWho();
    // The page as it was, no dialog: the notice says it, with the routine GitHub brings already started (ADR 0242),
    // and the address keeps none of it.
    expect(openDialogs()).toEqual([]);
    expect([router.state.location.pathname, router.state.location.search]).toEqual([
      `/org/${ORG_ID}/notifications`,
      {},
    ]);
    expect(toasts()).toEqual([
      "GitHub conectado.Todos os agentes podem usar. Ada já começou a rotina PRs esperando revisão.Ajustar",
    ]);
    await toastAction("Ajustar");
    expect(conn().querySelector(".ac-dialog__title")?.textContent).toBe("GitHubMCP");
    expect(conn().textContent).toContain("Conectado como acme");
    expect(within(conn()).getByRole("button", { name: /^Quem usa/ }).textContent).toContain("Todos os 2 agentes usam.");
  });

  test("what's connected says Connected; then an MCP server adds an account, a catalog connector signs in again", async () => {
    const state = seedState();
    const api = createFakeApi(state);
    await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.zapier.example/mcp/",
      label: "Zapier",
      returnTo: "/",
    });
    const { store } = await open(state, api);
    // Connected ones aren't suggested.
    expect([...store.querySelectorAll(".store-feats .store-open")].map((b) => b.textContent)).toEqual([
      "Sentry",
      "Notion",
      "Linear",
      "Canva",
      "Google Drive",
      "Stripe",
    ]);
    expect(line(store, "Zapier").querySelector(".store-state")?.textContent).toBe("Conectado");
    // A growing Development shelf only shows four apps on the front page.
    await click(tab(store, "Desenvolvimento"));
    const github = line(store, "GitHub");
    expect(within(github).getByRole("button", { name: "GitHub, conectado" })).toBeTruthy();
    expect(github.querySelector(".store-state")?.textContent).toBe("Conectado");
    const detail = await openService(store, "GitHub");
    expect(detail.querySelector(".ac-dialog__desc .store-state")?.textContent).toBe("Conectado");
    // A catalog connector has one account: connected, it signs in again.
    expect(within(detail).getByRole("button", { name: "Reconectar GitHub" }).textContent).toBe("Reconectar");
    await backToList();
    // A server by address takes another account (a preset counts by its address).
    const zapier = await openService(storeRoot(), "Zapier");
    expect(within(zapier).getByRole("button", { name: "Adicionar outra conta do Zapier" }).textContent).toBe(
      "Adicionar outra conta",
    );
    // What is connected is listed in Settings › Connectors.
    await backToList();
    await toSettings();
    expect([...connectedNames()].sort()).toEqual(["GitHub", "Zapier"]);
  });

  test("what connecting does to who uses it: a new service is everyone's, a new sign-in keeps who uses it, another account is everyone's too", async () => {
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    const state = seedState();
    const api = createFakeApi(state);
    await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.zapier.example/mcp/",
      label: "Zapier",
      returnTo: "/",
    });
    await open(state, api);
    const detail = async (name: string) => {
      const text = (await openService(storeRoot(), name)).textContent;
      await backToList();
      return text;
    };
    const after = "Depois de conectar";
    expect(await detail("Notion")).not.toContain(after);
    // By the account it replaces, as the provider names it.
    expect(await detail("GitHub")).toContain("Substitui o login de \u2068acme\u2069. Quem usa continua igual.");
    expect(await detail("Zapier")).toContain("Cada conta tem quem usa e níveis próprios.");
    const database = await detail("Banco de dados");
    expect(database).toContain("Você escolhe depois");
    expect(database).not.toContain(after);

    // A new sign-in for the catalog connector goes straight to its page too: nothing to ask, who uses it stays.
    await click(within(await openService(storeRoot(), "GitHub")).getByRole("button", { name: "Reconectar GitHub" }));
    await settle(4);
    expect(connectForm()).toBeNull();
    expect(state.calls.find((c) => c.method === "connectors.startOAuth")?.args.slice(0, 2)).toEqual([ORG_ID, "github"]);
    expect(left[0]).toStartWith("https://github.com/login/oauth/authorize");

    // By address: the note follows the address typed (a server already connected takes another account).
    await searchStore(storeRoot(), "");
    await byAddress();
    expect(flow().textContent).not.toContain("conta que ainda não está conectada");
    await type(within(flow()).getByLabelText("Endereço do servidor MCP"), "https://oauth.zapier.example/mcp");
    // No account here was named by its provider, so it can't tell accounts apart and asks for one not yet here.
    expect(flow().textContent).toContain(
      "Entre numa conta que ainda não está conectada, a gente não consegue conferir.",
    );
    expect(flow().textContent).not.toContain("sem agentes");
  });

  test("rules: how it connects, search", () => {
    const byId = (id: string) => CATALOG.connectors.find((d) => d.id === id);
    const kind = (id: string) => {
      const d = byId(id);
      return d ? authKind(d) : null;
    };
    expect([kind("linear"), kind("github"), kind("sentry")]).toEqual(["oneClick", "oauthOrKey", "key"]);
    const t = createI18n("pt-BR").t as TFunction;
    expect(searchCatalog(t, CATALOG.connectors, "ciclos").map((d) => d.id)).toEqual(["linear"]);
  });
});

describe("the connect flow: straight to the service, one notice with Ajustar, the connection's dialog", () => {
  test("a one-click server that answers it needs a key: only the key is asked; the tools page saves each pick at once", async () => {
    const { state, store } = await open();
    await pick(store, "Linear");
    // Straight there: the server answered that it wants a key, so a dialog under its name asks for that alone.
    expect(state.calls.find((c) => c.method === "customConnectors.connect")?.args[1]).toMatchObject({
      serverUrl: "https://mcp.linear.app/mcp",
      label: "Linear",
      returnTo: `/org/${ORG_ID}/settings/connectors?apps=back`,
    });
    expect(screen().getByRole("dialog", { name: "Linear" })).toBe(flow());
    expect(flow().querySelector(".ac-dialog__desc")?.textContent).toBe("mcp.linear.app pede uma chave de API.");
    expect(within(flow()).queryByText("Configurações avançadas")).toBeNull();
    expect(within(flow()).getByRole("button", { name: "Cancelar" })).toBeTruthy();
    // Nothing opened another page, so no notice said one was opening.
    expect(toasts()).toEqual([]);
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    expect(flow().textContent).toContain("Cole a chave de API (pelo menos 8 caracteres).");
    await type(within(flow()).getByLabelText("Chave de API"), "lin_api_123456");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    await finishWithEveryone();
    expect(state.calls.filter((c) => c.method === "customConnectors.connect").at(-1)?.args[1]).toMatchObject({
      apiKey: "[redacted]",
    });

    // Connected: back on the store, one notice with the routine Linear brings already started, and Ajustar.
    expect(openDialogs()).toEqual(["store"]);
    expect(toasts()).toEqual([
      "Linear conectado.Todos os agentes podem usar. Ada já começou a rotina Tarefas atrasadas.Ajustar",
    ]);
    await toastAction("Ajustar");
    expect(conn().textContent).toContain("Conectado como mcp.linear.app");
    expect(within(conn()).getByRole("button", { name: /^Quem usa/ }).textContent).toContain("Todos os 2 agentes usam.");
    expect(within(conn()).getByRole("button", { name: /^O que podem fazer/ }).textContent).toContain("5 ferramentas");
    expect(within(conn()).getByRole("switch", { name: "Tarefas atrasadas" }).getAttribute("aria-checked")).toBe("true");

    // What they can do: the tools by the level they came in at (ADR 0016 addendum of 2026-12-09), what asks first.
    await openRow("O que podem fazer");
    expect(conn().querySelector(".ac-dialog__sub")?.textContent).toBe("Linear · 5 ferramentas");
    expect(shownToolGroups()).toEqual([
      { level: "Pedem sua aprovação", count: 2, tools: ["Fechar chamado", "Apagar cliente"] },
      { level: "Mudam coisas sem perguntar", count: 1, tools: ["Criar chamado"] },
      { level: "Só consultam", count: 2, tools: ["Listar chamados", "Ver chamado"] },
    ]);
    // The one the classifier couldn't decide says "Nova" until a person picks its use.
    const close = () => conn().querySelector('[data-tool="close_ticket"]') as HTMLElement;
    expect(close().querySelector(".tr-new")?.textContent).toBe("Nova");
    // Each tool's use in three words, the one it has checked; a sensitive one only asks or is off.
    const uses = (menu: HTMLElement) =>
      within(menu)
        .getAllByRole("menuitemradio")
        .map((r) => [r.textContent, r.getAttribute("aria-checked")]);
    let menu = await toolMenu("create_ticket");
    expect(menu.getAttribute("aria-label")).toBe("Uso de Criar chamado");
    expect(uses(menu)).toEqual([
      ["Usa sozinho", "true"],
      ["Pede aprovação", "false"],
      ["Desligada", "false"],
    ]);
    await pressEsc(menu);
    await settle(2);
    menu = await toolMenu("delete_customer");
    expect(uses(menu)).toEqual([
      ["Pede aprovação", "true"],
      ["Desligada", "false"],
    ]);
    await pressEsc(menu);
    await settle(2);

    // A pick saves at once, the whole list as it now is.
    await setUse("delete_customer", "Desligada");
    expect(savedTools(state)).toEqual([
      {
        list_tickets: "read",
        get_ticket: "read",
        create_ticket: "write",
        close_ticket: "approval",
        delete_customer: "off",
      },
    ]);
    // "Usa sozinho" on the undecided one: the level the classifier suggested, and it is no longer new.
    await setUse("close_ticket", "Usa sozinho");
    expect(savedTools(state).at(-1)).toMatchObject({ close_ticket: "write", delete_customer: "off" });
    const sent = state.calls.filter((c) => c.method === "customConnectors.saveTools").at(-1)?.args[2] as {
      tools: { name: string; confirmed: boolean }[];
    };
    expect(sent.tools.find((x) => x.name === "close_ticket")?.confirmed).toBe(true);
    expect(close().querySelector(".tr-new")).toBeNull();
    expect(shownToolGroups()).toEqual([
      { level: "Mudam coisas sem perguntar", count: 2, tools: ["Criar chamado", "Fechar chamado"] },
      { level: "Só consultam", count: 2, tools: ["Listar chamados", "Ver chamado"] },
      { level: "Desligadas", count: 1, tools: ["Apagar cliente"] },
    ]);
    // Nothing left to confirm: no Continuar, no Liberar.
    expect(conn().querySelector(".ac-dialog__foot")).toBeNull();

    // Back on its rows, the count is what agents get now; Settings › Connectors lists it.
    await backToRows();
    expect(within(conn()).getByRole("button", { name: /^O que podem fazer/ }).textContent).toContain("4 ferramentas");
    await click(within(conn()).getByRole("button", { name: "Fechar" }));
    await settle(2);
    expect(line(store, "Linear").querySelector(".store-state")?.textContent).toBe("Conectado");
    await toSettings();
    const linear = connectionLine("Linear");
    expect(linear.textContent).toContain("mcp.linear.app");
    expect(linear.textContent).toContain("4 ferramentas");
    expect(linear.querySelector(".store-state")).toBeNull();
  });

  test("a server whose OAuth only lets in apps it approved says so, with its own words, not 'no OAuth', and the key stays the way in", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const connect = api.customConnectors.connect;
    api.customConnectors.connect = async (orgId, input) =>
      input.apiKey
        ? connect(orgId, input)
        : { status: "needs_key", reason: "not_approved", detail: "invalid_redirect_uri: redirect_uri not allowed" };
    const { store } = await open(state, api);
    await pick(store, "Linear");
    // An admin: their own app is the way in, its fields in sight under the advanced settings, the refusal on top.
    expect(screen().getByRole("dialog", { name: "Conectar Linear" })).toBe(flow());
    const how = within(flow()).getByRole("radiogroup", { name: "Como entrar" });
    expect(within(how).getByRole("radio", { name: "App OAuth próprio" }).getAttribute("aria-checked")).toBe("true");
    expect(flow().textContent).toContain(
      "Linear só deixa entrar apps que aprovou, e o agentes.chat ainda não foi aprovado. Dá para conectar com um app seu lá.",
    );
    // Under our words, the server's: which one refused and why.
    expect(flow().querySelector(".cflow__said")?.textContent).toBe(
      "O servidor respondeu: invalid_redirect_uri: redirect_uri not allowed",
    );
    expect(flow().textContent).not.toContain("não aceita OAuth");
    await howIn("Chave de API");
    await type(within(flow()).getByLabelText("Chave de API"), "lin_api_123456");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    await finishWho();
    expect(connectForm()).toBeNull();
    expect(toasts().at(-1)).toStartWith("Linear conectado.");
  });

  test("a server whose vendor keeps services like agentes.chat out says so before its page opens, with no key or app to try", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    api.customConnectors.connect = async () => {
      throw new ApiError(400, "connector.closed_to_gateways", "HeyGen doesn't let gateways sign in", {
        name: "HeyGen",
      });
    };
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    const { store } = await open(state, api);
    await pick(store, "Linear");
    await settle(4);
    expect(left).toEqual([]);
    expect(toasts().at(-1)).toBe(
      "HeyGen ainda não deixa serviços como o agentes.chat entrarem, então não dá para conectar aqui.",
    );
    expect(document.body.textContent).not.toContain("Chave de API");
    expect(document.body.textContent).not.toContain("App OAuth próprio");
  });

  test("by address, a server whose vendor keeps services like agentes.chat out says so in the dialog: no way to sign in left, only Fechar, until another address", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    api.customConnectors.connect = async () => {
      throw new ApiError(400, "connector.closed_to_gateways", "HeyGen doesn't let gateways sign in", {
        name: "HeyGen",
      });
    };
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    await open(state, api);
    await byAddress();
    const form = screen().getByRole("dialog", { name: /^Conectar pelo endereço/ });
    const address = within(form).getByLabelText("Endereço do servidor MCP");
    await type(address, "https://mcp.heygen.com/mcp/v1/");
    await click(within(form).getByRole("button", { name: "Conectar" }));
    await settle(4);
    const said = "HeyGen ainda não deixa serviços como o agentes.chat entrarem, então não dá para conectar aqui.";
    expect(left).toEqual([]);
    expect(form.textContent).toContain(said);
    expect(toasts()).not.toContain(said);
    expect(within(form).queryByRole("button", { name: "Conectar" })).toBeNull();
    expect(within(form).queryByText("Configurações avançadas")).toBeNull();
    expect(form.textContent).not.toContain("Chave de API");
    expect(form.textContent).not.toContain("App OAuth próprio");
    expect(within(form).getAllByRole("button", { name: "Fechar" }).length).toBeGreaterThan(0);
    // Another address is another server.
    await type(address, "https://mcp.outro.example.com/mcp");
    await settle(2);
    expect(form.textContent).not.toContain(said);
    expect(within(form).getByRole("button", { name: "Conectar" })).toBeTruthy();
  });

  test("a sign-in-only server this server can't reach (no public https address) says why, with no key or app to try", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    withElevenLabs(api);
    api.customConnectors.connect = async () => ({ status: "needs_key", reason: "not_approved", cimdUnreachable: true });
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    const { store } = await open(state, api);
    await pick(store, "ElevenLabs");
    await settle(4);
    expect(left).toEqual([]);
    const dialog = screen().getByRole("dialog", { name: "Conectar ElevenLabs" });
    expect(dialog.textContent).toContain("ElevenLabs deixa entrar apps que consegue consultar na internet");
    expect(dialog.querySelector("code")?.textContent).toBe("PUBLIC_URL");
    expect(dialog.textContent).not.toContain("Chave de API");
    expect(dialog.textContent).not.toContain("App OAuth próprio");
    expect(within(dialog).queryByRole("button", { name: "Conectar" })).toBeNull();
    expect(within(dialog).getAllByRole("button", { name: "Fechar" }).length).toBeGreaterThan(0);
  });

  test("an admin connects a server that lets in only apps it approved with the workspace's own OAuth app", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const connect = api.customConnectors.connect;
    let own = false;
    api.customConnectors.connect = async (orgId, input) =>
      own
        ? { status: "oauth", authorizeUrl: "https://auth.example.com/authorize?client_id=1234567890" }
        : input.apiKey
          ? connect(orgId, input)
          : { status: "needs_key", reason: "not_approved" };
    const setOwn = api.customConnectors.setOwnClient;
    api.customConnectors.setOwnClient = async (orgId, input) => {
      own = true;
      return setOwn(orgId, input);
    };
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    const { store } = await open(state, api);
    await pick(store, "Linear");
    await settle(4);
    const form = screen().getByRole("dialog", { name: "Conectar Linear" });
    expect(form.querySelector(".machine-command__code")?.textContent).toBe(
      "https://chat.example.com/api/app/connectors/oauth/callback",
    );
    await click(within(form).getByRole("button", { name: "Salvar e continuar" }));
    await settle(2);
    expect(form.textContent).toContain("Cole o ID do cliente do app.");
    await type(within(form).getByLabelText("ID do cliente"), " 1234567890 ");
    await type(within(form).getByLabelText("Chave secreta do cliente"), "fake-app-secret");
    await click(within(form).getByRole("button", { name: "Salvar e continuar" }));
    await settle(6);
    expect(state.calls.filter((c) => c.method === "customConnectors.setOwnClient").map((c) => c.args[1])).toEqual([
      { serverUrl: "https://mcp.linear.app/mcp", clientId: "1234567890", clientSecret: "[redacted]", scopes: "" },
    ]);
    expect(left).toEqual(["https://auth.example.com/authorize?client_id=1234567890"]);
    // Sent from the form the person filled in, not straight: no "opening" notice over it.
    expect(toasts()).toEqual([]);
    expect(await api.customConnectors.ownClient(ORG_ID, "https://mcp.linear.app/mcp")).toMatchObject({
      client: { clientId: "1234567890", hasSecret: true },
    });
  });

  test("the workspace's own OAuth app: Remove asks first, and only then its ID goes", async () => {
    const api = createFakeApi(seedState({ connections: [] }));
    api.customConnectors.connect = async () => ({ status: "needs_key", reason: "not_approved" });
    await api.customConnectors.setOwnClient(ORG_ID, {
      serverUrl: "https://mcp.linear.app/mcp",
      clientId: "1234567890",
      scopes: "",
    });
    const saved = async () => (await api.customConnectors.ownClient(ORG_ID, "https://mcp.linear.app/mcp")).client;
    const { store } = await open(seedState({ connections: [] }), api);
    await pick(store, "Linear");
    await settle(4);
    const form = screen().getByRole("dialog", { name: "Conectar Linear" });
    await click(within(form).getByRole("button", { name: "Remover" }));
    expect(await saved()).not.toBeNull();
    const ask = screen().getByRole("dialog", { name: "Remover o seu app OAuth?" });
    await click(within(ask).getByRole("button", { name: "Remover" }));
    await settle(4);
    expect(await saved()).toBeNull();
  });

  test("by address, an admin finds 'App OAuth próprio' under the advanced settings before typing the address; it asks for an https one, then reads that one", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const read = api.customConnectors.ownClient;
    const reads: string[] = [];
    api.customConnectors.ownClient = async (orgId, serverUrl) => {
      reads.push(serverUrl);
      return read(orgId, serverUrl);
    };
    await open(state, api);
    await byAddress();
    const form = screen().getByRole("dialog", { name: /^Conectar pelo endereço/ });
    expect(form.querySelector(".ac-dialog__desc")).toBeNull();
    const address = within(form).getByLabelText("Endereço do servidor MCP");
    // Folded until asked for: the name, for whom, how to sign in and the headers.
    expect(form.querySelector(".cflow-adv")).toBeNull();
    await advanced();
    const section = form.querySelector("details[open] .cflow-adv") as HTMLElement;
    expect(
      within(within(section).getByRole("radiogroup", { name: "Como entrar" }))
        .getAllByRole("radio")
        .map((r) => r.textContent),
    ).toEqual(["Automático", "Chave de API", "App OAuth próprio"]);
    expect(within(section).getByLabelText("Nome")).toBeTruthy();
    expect(section.textContent).toContain("Cabeçalhos da requisição");
    await howIn("App OAuth próprio");
    expect(form.textContent).toContain("Primeiro, informe o endereço https do servidor.");
    expect(document.activeElement).toBe(address);
    await type(address, "ftp://inseguro");
    await settle(2);
    expect(reads).toEqual([]);
    await type(address, "https://oauth.suporte.example.com");
    await settle(4);
    expect(form.textContent).not.toContain("Primeiro, informe o endereço https do servidor.");
    expect(within(form).getByLabelText("ID do cliente")).toBeTruthy();
    await type(address, "https://mcp.outro.example.com/mcp");
    await settle(4);
    expect(reads).toEqual(["https://oauth.suporte.example.com", "https://mcp.outro.example.com/mcp"]);
  });

  test("a one-click server the catalog lists without a key (Intercom on the Cloud) offers no API key, even in its advanced settings", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const intercom: ConnectorDef = {
      ...(CATALOG.connectors.find((d) => d.id === "linear") as ConnectorDef),
      id: "intercom",
      label: "Intercom",
      category: "support",
      description: "Intercom conversations and contacts.",
      serverUrl: "https://oauth.intercom.example/mcp",
      iconUrl: "/connectors/intercom.svg",
      brandColor: null,
      auth: ["oauth"],
    };
    api.connectors.catalog = async () => ({ ...CATALOG, connectors: [intercom, ...CATALOG.connectors] });
    const { store } = await open(state, api);
    await click(within(await openService(store, "Intercom")).getByRole("button", { name: "Configurações avançadas" }));
    await settle(4);
    expect(screen().getByRole("dialog", { name: "Conectar Intercom" })).toBe(flow());
    expect(
      within(within(flow()).getByRole("radiogroup", { name: "Como entrar" }))
        .getAllByRole("radio")
        .map((r) => r.textContent),
    ).toEqual(["Automático", "App OAuth próprio"]);
    expect(within(flow()).queryByLabelText("Chave de API")).toBeNull();
  });

  test("Quem usa: every agent or the ones picked; 'Todos os agentes' gives it to each, a pick saves at once", async () => {
    const state = seedState();
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api: createFakeApi(state) });
    await settle(8);
    await openConnection("GitHub");
    // Connected before, and nobody uses it yet.
    expect(within(conn()).getByRole("button", { name: /^Quem usa/ }).textContent).toContain("Nenhum agente ainda");
    await openRow("Quem usa");
    // The page names itself under the service's art and mark, the connection's name under it.
    expect(conn().querySelector(".ac-dialog__cover")).not.toBeNull();
    expect(conn().querySelector(".ac-dialog__title")?.textContent).toBe("Quem usa");
    expect(conn().querySelector(".ac-dialog__sub")?.textContent).toBe("GitHub");
    expect(whoChoices()).toEqual([
      ["Todos os agentes", "false"],
      ["Agentes específicos", "true"],
    ]);
    expect(conn().querySelector(".conn-who__chosen")?.textContent).toBe("Nenhum agente usa ainda.Escolher agentes");

    await click(whoChoice("Todos os agentes"));
    await settle(8);
    expect(whoChoices()).toEqual([
      ["Todos os agentes", "true"],
      ["Agentes específicos", "false"],
    ]);
    expect(whoChoice("Todos os agentes").textContent).toBe("Todos os agentesOs 2 agentes podem usar.");
    // The whole connection, at once (sensitive tools still ask).
    expect(putOf(state, ADA_ID)?.connectors["conn-gh"]).toBe(true);
    expect(putOf(state, ATLAS_ID)?.connectors["conn-gh"]).toBe(true);

    // "Agentes específicos" opens the list with every agent checked: nothing changes until a check does.
    const list = await openPick();
    expect(list.querySelector(".ac-dialog__title")?.textContent).toBe("Escolher agentes");
    expect(list.querySelector(".ac-dialog__sub")?.textContent).toBe("GitHub");
    expect([checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["true", "true"]);
    // Beside each agent's name, its role; two agents need no search.
    expect(whoCheck(ADA_ID).closest(".conn-who__row")?.querySelector(".conn-who__pick")?.textContent).toBe("AdaDev");
    expect(within(list).queryByRole("searchbox")).toBeNull();
    expect(list.textContent).toContain("2 agentes escolhidos");
    await click(whoCheck(ATLAS_ID));
    await settle(8);
    expect([checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["true", "false"]);
    expect(putOf(state, ATLAS_ID)?.connectors["conn-gh"]).toBeUndefined();
    expect(putOf(state, ATLAS_ID)?.scopes.some((s) => s.connectionId === "conn-gh")).toBe(false);
    expect(state.calls.filter((c) => c.method === "access.set")).toHaveLength(3);
    expect(list.textContent).toContain("1 agente escolhido");
    await pickDone();
    expect(pickDialog()).toBeNull();
    // Under the choice, who has it.
    expect(whoChoices()).toEqual([
      ["Todos os agentes", "false"],
      ["Agentes específicos", "true"],
    ]);
    expect(whoChosen()).toEqual(["AdaDev"]);
    // Its level at the end of its row: picked there, saved at once.
    expect(levelShown("Ada", conn())).toBe("Ler e escrever");
    await setLevel("Ada", "Ler", conn());
    expect(
      putOf(state, ADA_ID)
        ?.scopes.filter((s) => s.connectionId === "conn-gh")
        .map((s) => s.scope),
    ).toEqual(["github:repo.read"]);
    expect(putOf(state, ADA_ID)?.connectors["conn-gh"]).toBeUndefined();
    expect(levelShown("Ada", conn())).toBe("Ler");
    // Back on its rows, the row says it.
    await backToRows();
    expect(within(conn()).getByRole("button", { name: /^Quem usa/ }).textContent).toContain("Ada");
  });

  test("Escolher agentes: 'Selecionar todos' takes every agent off at once, and gives it back to each", async () => {
    const state = seedState();
    const api = createFakeApi(state);
    everyAgent(api, "conn-gh");
    state.calls.length = 0;
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    await openConnection("GitHub");
    await openRow("Quem usa");
    const list = await openPick();
    expect(list.querySelector(".conn-who__row .conn-who__pick")?.textContent).toBe("Selecionar todos");
    expect(checked("all")).toBe("true");
    await click(whoCheck("all"));
    await settle(8);
    expect([checked("all"), checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["false", "false", "false"]);
    expect(putOf(state, ADA_ID)?.connectors["conn-gh"]).toBeUndefined();
    expect(putOf(state, ATLAS_ID)?.connectors["conn-gh"]).toBeUndefined();
    // One on: the check over them is half.
    await click(whoCheck(ADA_ID));
    await settle(8);
    expect(checked("all")).toBe("mixed");
    await click(whoCheck("all"));
    await settle(8);
    expect([checked("all"), checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["true", "true", "true"]);
    expect(putOf(state, ATLAS_ID)?.connectors["conn-gh"]).toBe(true);
  });

  test("one level for every agent picked: over them on Quem usa, and on Escolher agentes' Selecionar todos row", async () => {
    const state = seedState();
    const api = createFakeApi(state);
    everyAgent(api, "conn-gh");
    // Atlas only reads.
    await api.access.set(ORG_ID, ATLAS_ID, {
      all: false,
      connectors: {},
      scopes: [{ connectionId: "conn-gh", scope: "github:repo.read" }],
      tools: { allow: [], deny: [] },
    });
    state.calls.length = 0;
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    await openConnection("GitHub");
    await openRow("Quem usa");
    const saved = () => state.calls.filter((c) => c.method === "access.set").map((c) => c.args[1]);
    // Their levels differ, and the row says so.
    expect(levelShown("todos os escolhidos", conn())).toBe("Vários");
    await setLevel("todos os escolhidos", "Ler", conn());
    // Only Ada moved: Atlas already read.
    expect(saved()).toEqual([ADA_ID]);
    expect(["todos os escolhidos", "Ada", "Atlas"].map((who) => levelShown(who, conn()))).toEqual([
      "Ler",
      "Ler",
      "Ler",
    ]);
    // In the pick list it covers the agents that are on: Atlas is taken off, and only Ada changes.
    const list = await openPick();
    await click(whoCheck(ATLAS_ID));
    await settle(4);
    state.calls.length = 0;
    await setLevel("todos os escolhidos", "Ler e escrever", list);
    expect(saved()).toEqual([ADA_ID]);
    expect([checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["true", "false"]);
    // Nobody left: no level to pick.
    await click(whoCheck(ADA_ID));
    await settle(4);
    expect(levelShown("todos os escolhidos", list)).toBeNull();
  });

  test("Escolher agentes: closed with nobody taken off, it is every agent again; a long list gets a search", async () => {
    const state = seedState();
    const more = ["Bia", "Caio", "Duda", "Enzo", "Fê"].map((name, i) => ({
      ...structuredClone(state.agents[0] as (typeof state.agents)[number]),
      id: `00000000-0000-4000-8000-0000000000b${i}`,
      name,
      handle: name.toLowerCase(),
      role: "Suporte",
    }));
    state.agents.push(...more);
    const api = createFakeApi(state);
    (api.access as typeof api.access & { connected: (id: string, agents: string[]) => void }).connected("conn-gh", [
      ADA_ID,
      ATLAS_ID,
      ...more.map((a) => a.id),
    ]);
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    await openConnection("GitHub");
    await openRow("Quem usa");
    expect(whoChoice("Todos os agentes").textContent).toBe("Todos os agentesOs 7 agentes podem usar.");
    const list = await openPick();
    // Seven agents: a search, as the agent picker has.
    const search = within(list).getByRole("searchbox", { name: "Buscar agente" });
    await type(search, "cai");
    expect([...list.querySelectorAll(".conn-who__pick")].map((r) => r.textContent)).toEqual(["CaioSuporte"]);
    await type(search, "zzz");
    expect(list.textContent).toContain("zzz");
    await pickDone();
    expect(state.calls.filter((c) => c.method === "access.set")).toEqual([]);
    expect(whoChoices()).toEqual([
      ["Todos os agentes", "true"],
      ["Agentes específicos", "false"],
    ]);
  });

  test("an agent with only part of it: every agent listed with its level; 'Todos os agentes' gives each all of it", async () => {
    const state = seedState();
    const api = createFakeApi(state);
    everyAgent(api, "conn-gh");
    // Atlas only reads code (a level picked on its own page).
    await api.access.set(ORG_ID, ATLAS_ID, {
      all: false,
      connectors: {},
      scopes: [{ connectionId: "conn-gh", scope: "github:repo.read" }],
      tools: { allow: [], deny: [] },
    });
    state.calls.length = 0;
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    await openConnection("GitHub");
    await openRow("Quem usa");
    // Not all of it for everyone: the ones picked, each with its level.
    expect(whoChoices()).toEqual([
      ["Todos os agentes", "false"],
      ["Agentes específicos", "true"],
    ]);
    expect(whoChosen()).toEqual(["AdaDev", "AtlasOps"]);
    // Both listed is still this choice: its line counts the picked, never "every agent".
    expect(whoChoice("Agentes específicos").textContent).toContain("2 agentes escolhidos");
    expect([levelShown("Ada", conn()), levelShown("Atlas", conn())]).toEqual(["Ler e escrever", "Ler"]);
    // In the list too, after each checked agent.
    const list = await openPick();
    expect([checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["true", "true"]);
    expect(levelShown("Atlas", list)).toBe("Ler");
    // Off and on again: Atlas keeps nothing of before, it gets the whole connection.
    await click(whoCheck(ATLAS_ID));
    await settle(8);
    expect(levelShown("Atlas", list)).toBeNull();
    await pickDone();
    expect(whoChosen()).toEqual(["AdaDev"]);
    // "Todos os agentes": all of it for each.
    await click(whoChoice("Todos os agentes"));
    await settle(8);
    expect(putOf(state, ATLAS_ID)?.connectors["conn-gh"]).toBe(true);
    expect(whoChoices()).toEqual([
      ["Todos os agentes", "true"],
      ["Agentes específicos", "false"],
    ]);
  });

  test("a new connection given to every agent on its last step: their access, read fresh, says so", async () => {
    // GitHub is connected: the page already read every agent's access, from before the new server.
    await open(seedState());
    await byAddress();
    await type(within(flow()).getByLabelText("Endereço do servidor MCP"), "https://oauth.suporte.example.com");
    await advanced();
    await type(within(flow()).getByLabelText("Nome"), "Suporte");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    await finishWithEveryone();
    // Sensitive actions and the judge's guesses ask (ADR 0016 addendum of 2026-12-09), and the notice says so.
    expect(toasts()).toEqual([
      "Suporte conectado.Todos os agentes podem usar. 2 ações pedem aprovação no chat.Ajustar",
    ]);
    await toastAction("Ajustar");
    expect(within(conn()).getByRole("button", { name: /^Quem usa/ }).textContent).toContain("Todos os 2 agentes usam.");
    await openRow("Quem usa");
    expect(whoChoice("Todos os agentes").getAttribute("aria-checked")).toBe("true");
  });

  test("ours with an OAuth app, from its advanced settings: a key is the other way in; Continuar no GitHub leaves for GitHub", async () => {
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    const { state, store } = await open();
    await click(within(await openService(store, "GitHub")).getByRole("button", { name: "Configurações avançadas" }));
    await settle(4);
    const form = screen().getByRole("dialog", { name: "Conectar GitHub" });
    expect(form.querySelector(".ac-dialog__cover canvas")).not.toBeNull();
    expect(form.querySelector(".ac-dialog__desc")?.textContent).toContain("Você autoriza na página do GitHub");
    // Who manages connectors and the workspace has more than one person: for whom, the team's first.
    const forWhom = within(form).getByRole("radiogroup", { name: "Para quem" });
    expect(
      within(forWhom)
        .getAllByRole("radio")
        .map((r) => [r.textContent, r.getAttribute("aria-checked")]),
    ).toEqual([
      ["Equipe", "true"],
      ["Pessoal", "false"],
    ]);
    const how = within(form).getByRole("radiogroup", { name: "Como entrar" });
    expect(
      within(how)
        .getAllByRole("radio")
        .map((r) => r.textContent),
    ).toEqual(["Automático", "Chave de API"]);
    expect(within(form).queryByLabelText("Chave de API")).toBeNull();
    expect([...form.querySelectorAll(".ac-dialog__foot button")].map((b) => b.textContent)).toEqual([
      "Cancelar",
      "Continuar no GitHub",
    ]);
    await click(within(form).getByRole("button", { name: "Continuar no GitHub" }));
    await settle(4);
    expect(state.calls.find((c) => c.method === "connectors.startOAuth")?.args).toEqual([
      ORG_ID,
      "github",
      { returnTo: `/org/${ORG_ID}/settings/connectors?apps=back`, serverUrl: undefined },
    ]);
    expect(left[0]).toStartWith("https://github.com/login/oauth/authorize");
  });

  test("ours by API key, from its advanced settings: one notice, then its dialog; its tools as its scopes class them", async () => {
    const { state, store } = await open();
    await click(within(await openService(store, "GitHub")).getByRole("button", { name: "Configurações avançadas" }));
    await settle(4);
    await howIn("Chave de API");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    expect(flow().textContent).toContain("Cole a chave de API (pelo menos 8 caracteres).");
    await type(within(flow()).getByLabelText("Chave de API"), "ghp_abcdef123456");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    await finishWithEveryone();
    expect(state.calls.find((c) => c.method === "connectors.connectWithKey")?.args[1]).toEqual({
      connector: "github",
      apiKey: "[redacted]",
    });
    expect(connectForm()).toBeNull();
    expect(toasts()).toEqual([
      "GitHub conectado.Todos os agentes podem usar. Ada já começou a rotina PRs esperando revisão.Ajustar",
    ]);
    await toastAction("Ajustar");
    await openRow("O que podem fazer");
    // A catalog connector's tools: as its scopes class them, nothing to pick.
    expect(conn().textContent).not.toContain("As ferramentas do GitHub que os agentes podem receber.");
    expect(shownToolGroups().map((g) => g.level)).toEqual([
      "Pedem sua aprovação",
      "Mudam coisas sem perguntar",
      "Só consultam",
    ]);
    expect(conn().querySelectorAll("button.conn-tool")).toHaveLength(0);
    const merge = conn().querySelector(".conn-tool--still[title*='merge_pull_request']") as HTMLElement;
    expect(merge.closest(".conn-tools__group")?.querySelector(".conn-tools__head")?.textContent).toContain(
      "Pedem sua aprovação",
    );
    await backToRows();
    // Every agent, as the last step left it; a check off saves for that agent alone.
    await openRow("Quem usa");
    await openPick();
    expect([checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["true", "true"]);
    state.calls.length = 0;
    await click(whoCheck(ATLAS_ID));
    await settle(8);
    const id = state.connections.find((c) => c.connector === "github")?.id ?? "";
    expect(state.calls.filter((c) => c.method === "access.set").map((c) => c.args[1])).toEqual([ATLAS_ID]);
    expect(putOf(state, ATLAS_ID)?.connectors[id]).toBeUndefined();
  });

  test("the connection being made never reads as replacing one, though the list has it before the key is answered", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const send = api.connectors.connectWithKey;
    let answer = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    api.connectors.connectWithKey = async (...args) => {
      const made = await send(...args);
      await answered;
      return made;
    };
    const { services } = await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    await click(
      within(await openService(await openStore(), "GitHub")).getByRole("button", { name: "Configurações avançadas" }),
    );
    await settle(4);
    await howIn("Chave de API");
    await type(within(flow()).getByLabelText("Chave de API"), "ghp_abcdef123456");
    const replacing = "Substitui o login";
    expect(flow().textContent).not.toContain(replacing);
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    // The list is read again while the key is still being answered.
    await act(async () => services.queryClient.invalidateQueries({ queryKey: keys.connections(ORG_ID) }));
    await settle(4);
    expect(services.queryClient.getQueryData<unknown[]>(keys.connections(ORG_ID))).toHaveLength(1);
    expect(flow().textContent).not.toContain(replacing);
    await act(async () => answer());
    await settle(8);
    await finishWho();
    // A new connection, not "reconnected".
    expect(toasts().at(-1)).toStartWith("GitHub conectado.");
  });

  test("back from OAuth (`?connected=github`): one notice; Ajustar opens its dialog, where a check off saves at once", async () => {
    const state = seedState();
    const api = createFakeApi(state);
    everyAgent(api, "conn-gh");
    await renderApp(`/org/${ORG_ID}/settings/connectors?connected=github`, { api });
    await settle(10);
    await finishWho();
    expect(openDialogs()).toEqual([]);
    expect(toasts()).toEqual([
      "GitHub conectado.Todos os agentes podem usar. Ada já começou a rotina PRs esperando revisão.Ajustar",
    ]);
    await toastAction("Ajustar");
    await openRow("Quem usa");
    expect(whoChoice("Todos os agentes").getAttribute("aria-checked")).toBe("true");
    await openPick();
    expect([checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["true", "true"]);
    await click(whoCheck(ADA_ID));
    await settle(8);
    const puts = state.calls.filter((c) => c.method === "access.set");
    expect(puts.map((c) => c.args[1])).toEqual([ADA_ID]);
    const input = puts[0]?.args[2] as AccessInput;
    expect(input.connectors["conn-gh"]).toBeUndefined();
    expect(input.scopes.some((s) => s.connectionId === "conn-gh")).toBe(false);
  });

  test("back from OAuth in the desktop app's window, Aplicativos already loaded: the notice, then its dialog", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    // As the server finishes it.
    api.connectors.completeOAuth = async (orgId, input) => {
      state.calls.push({ method: "connectors.completeOAuth", args: [orgId, input] });
      state.connections.push({
        id: "conn-new",
        connector: "github",
        label: "GitHub",
        serverUrl: "https://api.githubcopilot.com/mcp/",
        authType: "oauth",
        accountLabel: "acme",
        tokenExpiresAt: null,
        createdAt: new Date().toISOString(),
        revokedAt: null,
      });
      everyAgent(api, "conn-new");
      return { connectionId: "conn-new", connector: "github", returnTo: `/org/${ORG_ID}/settings/connectors` };
    };
    const { router } = await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    expect(document.querySelector(".settings__body")?.textContent).toContain("Conecte os apps do seu time");
    // The window moves in the page (no reload): the lists read before the sign-in are still cached.
    await act(async () => router.history.push(`/desktop/connector?org=${ORG_ID}&state=s1&code=c1`));
    await settle(12);
    await finishWho();
    expect(state.calls.find((c) => c.method === "connectors.completeOAuth")?.args[1]).toEqual({
      state: "s1",
      code: "c1",
    });
    expect(toasts().at(-1)).toStartWith("GitHub conectado.");
    await toastAction("Ajustar");
    expect(conn().textContent).toContain("Conectado como acme");
    await openRow("Quem usa");
    await openPick();
    expect([checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["true", "true"]);
    await click(whoCheck(ATLAS_ID));
    await settle(8);
    const puts = state.calls.filter((c) => c.method === "access.set");
    expect(puts.map((c) => c.args[1])).toEqual([ATLAS_ID]);
    const input = puts[0]?.args[2] as AccessInput | undefined;
    expect(input?.connectors["conn-new"]).toBeUndefined();
  });

  test("any MCP server by address; back from its OAuth (`?connected=custom:{id}`) Ajustar opens its dialog", async () => {
    const { state } = await open();
    await byAddress();
    await type(within(flow()).getByLabelText("Endereço do servidor MCP"), "ftp://inseguro");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    expect(flow().textContent).toContain("Use um endereço que comece com https://.");
    expect(state.calls.some((c) => c.method === "customConnectors.connect")).toBe(false);
    await type(within(flow()).getByLabelText("Endereço do servidor MCP"), "https://oauth.suporte.example.com");
    await advanced();
    await type(within(flow()).getByLabelText("Nome"), "Suporte");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    await finishWho();
    expect(state.calls.find((c) => c.method === "customConnectors.connect")?.args[1]).toMatchObject({
      serverUrl: "https://oauth.suporte.example.com",
      label: "Suporte",
    });
    expect(connectForm()).toBeNull();
    await toastAction("Ajustar");
    await openRow("O que podem fazer");
    expect(conn().querySelector(".ac-dialog__sub")?.textContent).toBe("Suporte · 5 ferramentas");
    cleanup();

    const api = createFakeApi(seedState());
    const res = await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.himetrica.com",
      label: "himetrica",
      returnTo: "/",
    });
    if (res.status !== "connected") throw new Error("expected connected");
    await renderApp(`/org/${ORG_ID}/settings?connected=custom:${res.server.id}`, { api });
    await settle(10);
    await finishWithEveryone();
    expect(toasts().at(-1)).toStartWith("himetrica conectado.");
    await toastAction("Ajustar");
    await openRow("Quem usa");
    expect(whoChoice("Todos os agentes").getAttribute("aria-checked")).toBe("true");
  });

  test("new tools on a server come in working: its line asks nothing; disconnecting always asks first, naming who loses it", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const res = await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.suporte.example.com",
      label: "Suporte",
      returnTo: "/",
      initialAgentIds: state.agents.map((a) => a.id),
    });
    if (res.status !== "connected") throw new Error("expected connected");
    await api.customConnectors.saveTools(ORG_ID, res.server.id, {
      label: "Suporte",
      tools: res.server.tools.map((x) => ({ name: x.name, access: x.sensitive ? "off" : "read", label: x.name })),
    });
    await api.customConnectors.refresh(ORG_ID, res.server.id);
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    // A server the catalog doesn't list is a line of the same list. Its new tool already works at its level (ADR 0016
    // addendum of 2026-12-09): nothing waits for the person.
    const suporte = connectionLine("Suporte");
    expect(suporte.querySelector(".store-state[data-s='wait']")).toBeNull();
    expect(within(suporte).queryByRole("button", { name: "Revisar Suporte" })).toBeNull();
    await openConnection("Suporte");
    await openRow("O que podem fazer");
    // The new tool comes in at its level (the server says it only reads), never "Nova".
    const fresh = conn().querySelector('[data-tool="export_tickets"]') as HTMLElement;
    expect(fresh.textContent).toBe("Exportar chamados");
    expect(fresh.closest(".conn-tools__group")?.querySelector(".conn-tools__head")?.textContent).toContain(
      "Só consultam",
    );
    await backToRows();

    // Disconnect is in its ⋯, and asks: the faces of who loses it over the sentence that names them.
    await click(within(await openMenu("Mais ações de Suporte")).getByRole("menuitem", { name: "Desconectar" }));
    await settle(2);
    const confirm = screen().getByRole("dialog", { name: "Desconectar Suporte?" });
    const body = confirm.querySelector(".conn-lose") as HTMLElement;
    expect(body.firstElementChild?.querySelectorAll(".ac-avatar")).toHaveLength(2);
    expect(body.querySelector("p")?.textContent).toBe("Ada e Atlas perdem o acesso na hora.");
    await click(within(confirm).getByRole("button", { name: "Desconectar" }));
    await settle(6);
    expect(state.calls.find((c) => c.method === "customConnectors.disconnect")?.args).toEqual([ORG_ID, res.server.id]);
    // Its dialog is gone with it: back on the list, which has nothing left.
    expect(openDialogs()).toEqual([]);
    expect(toasts()).toContain("Suporte desconectado.");
    expect(connectedNames()).toEqual([]);
    expect(document.querySelector(".settings__body")?.textContent).toContain("Conecte os apps do seu time");
  });

  test("disconnecting what many agents use: their faces, four names and how many more", async () => {
    const state = seedState({ connections: [] });
    const ada = state.agents.find((a) => a.id === ADA_ID);
    if (!ada) throw new Error("no agent");
    for (let n = 3; n <= 6; n++) state.agents.push({ ...ada, id: `agent-${n}`, name: `Agente ${n}`, handle: `a${n}` });
    const api = createFakeApi(state);
    await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.suporte.example.com",
      label: "Suporte",
      returnTo: "/",
      initialAgentIds: state.agents.map((a) => a.id),
    });
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    await click(within(await rowMenu("Suporte")).getByRole("menuitem", { name: "Desconectar" }));
    await settle(2);
    const body = screen()
      .getByRole("dialog", { name: "Desconectar Suporte?" })
      .querySelector(".conn-lose") as HTMLElement;
    expect(body.firstElementChild?.querySelectorAll(".ac-avatar").length).toBeGreaterThan(0);
    expect(body.querySelector("p")?.textContent).toBe(
      "Ada, Atlas, Agente 3, Agente 4 e mais 2 perdem o acesso na hora.",
    );
  });

  test("a server by address: Connect by address under the list opens connecting; it joins the same list", async () => {
    const state = seedState();
    const api = createFakeApi(state);
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    expect(document.querySelector(".settings__body .ac-pagehead h2")?.textContent).toBe("Aplicativos");
    // No section of its own: one list, and the way in by address under it.
    expect(screen().queryByRole("region", { name: "MCPs" })).toBeNull();
    expect(document.querySelector(".store-foot")?.textContent).toBe(
      "Tem um app que não está na loja? Conectar pelo endereço",
    );
    await byAddress();
    await type(within(flow()).getByLabelText("Endereço do servidor MCP"), "https://oauth.suporte.example.com");
    await advanced();
    await type(within(flow()).getByLabelText("Nome"), "Suporte");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    await finishWho();
    expect(openDialogs()).toEqual([]);
    expect([...connectedNames()].sort()).toEqual(["GitHub", "Suporte"]);
  });

  test("X asks for its owner's consent before connecting, in its form", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const x: ConnectorDef = {
      ...(CATALOG.connectors.find((d) => d.id === "github") as ConnectorDef),
      id: "x",
      label: "X",
      category: "social",
      description: "Posts and replies.",
      serverUrl: "https://api.x.example/mcp",
      iconUrl: "/connectors/x.svg",
      scopes: [],
      tools: [],
    };
    api.connectors.catalog = async () => ({ ...CATALOG, connectors: [x, ...CATALOG.connectors] });
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    const { store } = await open(state, api);
    await pick(store, "X");
    expect(screen().getByRole("dialog", { name: "Conectar X" })).toBe(flow());
    expect(flow().querySelector(".cflow__said")?.textContent).toBe(
      "Os agentes com acesso ao X postam nesta conta por conta própria. Apagar um post pede antes, e a página de cada agente limita o que ele pode fazer. Uma conta do X funciona em um workspace por vez.",
    );
    expect(left).toEqual([]);
    await click(within(flow()).getByRole("button", { name: "Continuar no X" }));
    await settle(4);
    expect(left).toHaveLength(1);
  });

  test("a service with no sign-in page asks for its key at once; an account that signed in with a key signs in with one again", async () => {
    const state = seedState({ connections: [] });
    const { store } = await open(state);
    await pick(store, "Sentry");
    expect(screen().getByRole("dialog", { name: "Conectar Sentry" })).toBe(flow());
    expect(within(flow()).getByLabelText("Chave de API")).toBeTruthy();
    expect(within(flow()).queryByRole("button", { name: /^Continuar no/ })).toBeNull();
    await type(within(flow()).getByLabelText("Chave de API"), "sntrys_abcdef123");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    expect(state.calls.find((c) => c.method === "connectors.connectWithKey")?.args[1]).toEqual({
      connector: "sentry",
      apiKey: "[redacted]",
    });
    expect(toasts().at(-1)).toStartWith("Sentry conectado.");
    cleanup();

    // GitHub, connected with a key: Reconectar asks for one again instead of opening GitHub's page.
    const keyed = seedState();
    const github = keyed.connections[0];
    if (github) github.authType = "api_key";
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api: createFakeApi(keyed) });
    await settle(8);
    await click(within(await rowMenu("GitHub")).getByRole("menuitem", { name: "Reconectar" }));
    await settle(6);
    expect(screen().getByRole("dialog", { name: "Reconectar GitHub" })).toBe(flow());
    expect(within(flow()).getByLabelText("Chave de API")).toBeTruthy();
    expect(flow().textContent).toContain("Substitui o login de \u2068acme\u2069. Quem usa continua igual.");
    expect(keyed.calls.some((c) => c.method === "connectors.startOAuth")).toBe(false);
  });

  test("a sign-in that died: the dialog says so, with Reconectar as its one button", async () => {
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    const state = seedState();
    const github = state.connections[0];
    if (github) github.status = "needs_reconnect";
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api: createFakeApi(state) });
    await settle(8);
    await openConnection("GitHub");
    expect(conn().querySelector(".ac-dialog__desc .store-state")?.textContent).toBe("Precisa reconectar");
    // Not in the ⋯ too: the foot holds it.
    const menu = await openMenu("Mais ações de GitHub");
    expect(within(menu).queryByRole("menuitem", { name: "Reconectar" })).toBeNull();
    await pressEsc(menu);
    await settle(2);
    const foot = [...conn().querySelectorAll(".ac-dialog__foot button")];
    expect(foot.map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Reconectar GitHub"]);
    await click(foot[0] as Element);
    await settle(6);
    expect(state.calls.find((c) => c.method === "connectors.startOAuth")?.args.slice(0, 2)).toEqual([ORG_ID, "github"]);
    expect(left).toHaveLength(1);
  });
});

describe("several accounts of one service", () => {
  /** Aplicativos with Zapier connected twice (the second account "Zapier 2"), and who uses each. */
  const twoAccounts = async (oauthOnly = false) => {
    const state = seedState();
    const api = createFakeApi(state);
    if (oauthOnly) {
      // The catalog lists this server without a key, as it lists Intercom on the Cloud.
      const zapier: ConnectorDef = {
        ...(CATALOG.connectors.find((d) => d.id === "linear") as ConnectorDef),
        id: "zapier",
        label: "Zapier",
        serverUrl: "https://oauth.zapier.example/mcp",
        auth: ["oauth"],
      };
      api.connectors.catalog = async () => ({ ...CATALOG, connectors: [zapier, ...CATALOG.connectors] });
    }
    const connect = async () => {
      const res = await api.customConnectors.connect(ORG_ID, {
        serverUrl: "https://oauth.zapier.example/mcp",
        label: "Zapier",
        returnTo: "/",
      });
      if (res.status !== "connected") throw new Error("expected connected");
      return res.server;
    };
    const first = await connect();
    const second = await connect();
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    return { state, api, first, second };
  };
  const connects = (state: FakeState) =>
    state.calls.filter((c) => c.method === "customConnectors.connect").map((c) => c.args[1] as Record<string, unknown>);

  test("each account is a line with its own name; its dialog's ⋯ signs in again, renames, adds another account, disconnects", async () => {
    await twoAccounts();
    expect([...connectedNames()].sort()).toEqual(["GitHub", "Zapier", "Zapier 2"]);
    const zapier = await rowMenu("Zapier 2");
    expect(
      within(zapier)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Reconectar", "Renomear", "Adicionar outra conta do Zapier", "Desconectar"]);
    await pressEsc(zapier);
    await settle(2);
    // Nothing needs the person: no button at its foot.
    expect(conn().querySelector(".ac-dialog__foot")).toBeNull();
    await backToList();
    // A catalog connector has one account.
    const github = await rowMenu("GitHub");
    expect(
      within(github)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Reconectar", "Renomear", "Desconectar"]);
  });

  test("Reconectar signs that account in again: its id goes along, a notice says it, nothing else to do", async () => {
    const { state, second } = await twoAccounts();
    await click(within(await rowMenu("Zapier 2")).getByRole("menuitem", { name: "Reconectar" }));
    await settle(6);
    expect(connects(state).at(-1)).toMatchObject({
      serverUrl: "https://oauth.zapier.example/mcp",
      connectionId: second.id,
    });
    expect(connectForm()).toBeNull();
    expect(toasts().at(-1)).toBe("Zapier 2 reconectado.");
  });

  test("an account of a server the catalog lists without a key: neither Reconectar nor another account asks for one", async () => {
    const { state } = await twoAccounts(true);
    await click(within(await rowMenu("Zapier 2")).getByRole("menuitem", { name: "Reconectar" }));
    await settle(6);
    expect(connectForm()).toBeNull();
    await click(
      within(await openMenu("Mais ações de Zapier 2")).getByRole("menuitem", { name: /^Adicionar outra conta/ }),
    );
    await settle(6);
    expect(connectForm()).toBeNull();
    expect(connects(state).map((c) => c.apiKey)).toEqual([undefined, undefined, undefined, undefined]);
  });

  test("another account asks who uses it too; Ajustar opens its own dialog over the first one's", async () => {
    const { state } = await twoAccounts();
    await click(within(await rowMenu("Zapier")).getByRole("menuitem", { name: "Adicionar outra conta do Zapier" }));
    await settle(8);
    await finishWithEveryone();
    const sent = connects(state).at(-1) as { connectionId?: string; label?: string };
    expect([sent.connectionId, sent.label]).toEqual([undefined, "Zapier"]);
    expect(toasts().at(-1)).toStartWith("Zapier 3 conectado.");
    await toastAction("Ajustar");
    expect(document.querySelectorAll(".conn-dialog")).toHaveLength(2);
    expect(conn().querySelector(".ac-dialog__title")?.textContent).toContain("Zapier 3");
    expect(within(conn()).getByRole("button", { name: /^Quem usa/ }).textContent).toContain("Todos os 2 agentes usam.");
  });

  test("Quem usa is per account, and no account starts with an agent", async () => {
    await twoAccounts();
    const who = async (name: string) => {
      await openConnection(name);
      await openRow("Quem usa");
      const shown = whoChoices();
      await backToList();
      return shown;
    };
    const nobody = [
      ["Todos os agentes", "false"],
      ["Agentes específicos", "true"],
    ];
    expect(await who("Zapier")).toEqual(nobody);
    expect(await who("Zapier 2")).toEqual(nobody);
  });

  test("Renomear: the new name everywhere, a name another connector has is refused in place", async () => {
    const { state, second } = await twoAccounts();
    await click(within(await rowMenu("Zapier 2")).getByRole("menuitem", { name: "Renomear" }));
    const dialog = screen().getByRole("dialog", { name: "Renomear Zapier 2" });
    const name = within(dialog).getByLabelText("Nome") as HTMLInputElement;
    expect(name.value).toBe("Zapier 2");
    const save = () => within(dialog).getByRole("button", { name: "Salvar" }) as HTMLButtonElement;
    // Nothing to save until the name is another one.
    expect(save().disabled).toBe(true);
    await type(name, "  Zapier 2 ");
    expect(save().disabled).toBe(true);
    await type(name, "GitHub");
    expect(save().disabled).toBe(false);
    await click(within(dialog).getByRole("button", { name: "Salvar" }));
    await settle(4);
    expect(dialog.textContent).toContain("Já existe um app com esse nome.");
    await type(name, "Zapier Loja");
    await click(within(dialog).getByRole("button", { name: "Salvar" }));
    await settle(6);
    expect(state.calls.filter((c) => c.method === "connectors.rename").at(-1)?.args).toEqual([
      ORG_ID,
      second.id,
      "Zapier Loja",
    ]);
    expect(document.body.textContent).not.toContain("Agora se chama Zapier Loja.");
    // Its dialog takes the new name.
    expect(conn().querySelector(".ac-dialog__title")?.textContent).toContain("Zapier Loja");
    expect(within(conn()).getByRole("button", { name: "Mais ações de Zapier Loja" })).toBeTruthy();
  });

  test("back from OAuth, the outcome says what happened: only a new account gets the notice with Ajustar", async () => {
    const state = seedState();
    const api = createFakeApi(state);
    const res = await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.zapier.example/mcp",
      label: "Zapier",
      returnTo: "/",
    });
    if (res.status !== "connected") throw new Error("expected connected");
    await renderApp(`/org/${ORG_ID}/settings/connectors?connected=custom:${res.server.id}&outcome=reconnected`, {
      api,
    });
    await settle(8);
    expect(toasts()).toEqual(["Zapier reconectado."]);
    expect(screen().queryByRole("dialog")).toBeNull();
  });
});

describe("the notice that ends connecting", () => {
  const connection = (connector: string, label: string) => ({
    id: `conn-${connector}`,
    connector,
    label,
    serverUrl: "https://mcp.example.com/mcp",
    authType: "api_key" as const,
    accountLabel: null,
    tokenExpiresAt: null,
    createdAt: new Date().toISOString(),
    revokedAt: null,
  });

  test("ours: the routine GitHub brings starts with it, no tool is saved, and its dialog is one click away", async () => {
    const { state, store } = await open();
    await click(within(await openService(store, "GitHub")).getByRole("button", { name: "Configurações avançadas" }));
    await settle(4);
    await howIn("Chave de API");
    await type(within(flow()).getByLabelText("Chave de API"), "ghp_abcdef123456");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    await finishWithEveryone();
    // Back on the store, to connect another app; the notice says this one is in.
    expect(openDialogs()).toEqual(["store"]);
    expect(toasts()).toEqual([
      "GitHub conectado.Todos os agentes podem usar. Ada já começou a rotina PRs esperando revisão.Ajustar",
    ]);
    expect(state.calls.filter((c) => c.method === "customConnectors.saveTools")).toEqual([]);
    // Its dialog stays one click away: its line in Settings › Apps opens it.
    await toSettings();
    expect(within(await openConnection("GitHub")).getByRole("button", { name: /^Quem usa/ })).toBeTruthy();
  });

  test("an app with no routine: the notice says who can use it, never '0 ações'", async () => {
    const state = seedState({ connections: [connection("notion", "Notion")] });
    await renderApp(`/org/${ORG_ID}/settings/connectors?connected=notion`, { api: createFakeApi(state) });
    await settle(8);
    // No tools read from it yet, so no agent's access lists it: nothing to check, the notice alone.
    expect(connectedWho()).toBeNull();
    expect(toasts()).toEqual(["Notion conectado.Nenhum agente pode usar ainda.Ajustar"]);
  });

  test("connecting ends on who uses it: no agent checked, a Selecionar todos row, the notice says who", async () => {
    const api = createFakeApi(seedState());
    const res = await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.suporte.example.com",
      label: "Suporte",
      returnTo: "/",
    });
    if (res.status !== "connected") throw new Error("expected connected");
    await renderApp(`/org/${ORG_ID}/settings/connectors?connected=custom:${res.server.id}`, { api });
    await settle(8);
    // Nothing is said before the person ends the step: its title says it connected.
    const step = connectedWho() as HTMLElement;
    expect(step.querySelector(".ac-dialog__title")?.textContent).toContain("Suporte conectado");
    expect(toasts()).toEqual([]);
    expect([checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["false", "false"]);
    const all = () => within(step).getByRole("checkbox", { name: "Selecionar todos" });
    expect(all().getAttribute("aria-checked")).toBe("false");

    await click(all());
    await settle(4);
    expect([checked(ADA_ID), checked(ATLAS_ID)]).toEqual(["true", "true"]);

    await click(whoCheck(ATLAS_ID));
    await settle(4);
    expect(all().getAttribute("aria-checked")).toBe("mixed");
    // The step stayed up through each save: the same dialog, never drawn again.
    expect(connectedWho()).toBe(step);
    await finishWho();
    expect(connectedWho()).toBeNull();
    expect(toasts().at(-1)).toStartWith("Suporte conectado.Ada pode usar.");
  });

  test("a server just connected: its tools already work at their levels; none is saved", async () => {
    const { state } = await open();
    await byAddress();
    await type(within(flow()).getByLabelText("Endereço do servidor MCP"), "https://oauth.suporte.example.com");
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    await finishWithEveryone();
    // Named by its address, the server gave none. The sensitive tool and the one its name couldn't decide came in
    // asking (ADR 0016 addendum of 2026-12-09).
    expect(toasts()).toEqual([
      "oauth.suporte.example.com conectado.Todos os agentes podem usar. 2 ações pedem aprovação no chat.Ajustar",
    ]);
    expect(state.calls.filter((c) => c.method === "customConnectors.saveTools")).toEqual([]);
  });

  test("a server whose tools already have their levels: what asks counted from them", async () => {
    const api = createFakeApi(seedState());
    const res = await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.suporte.example.com",
      label: "Suporte",
      returnTo: "/",
    });
    if (res.status !== "connected") throw new Error("expected connected");
    await api.customConnectors.saveTools(ORG_ID, res.server.id, {
      label: "Suporte",
      tools: res.server.tools.map((x) => ({
        name: x.name,
        access: x.readOnlyHint ? "read" : "approval",
        label: x.name,
      })),
    });
    await renderApp(`/org/${ORG_ID}/settings/connectors?connected=custom:${res.server.id}`, { api });
    await settle(8);
    await finishWithEveryone();
    expect(toasts()).toEqual([
      "Suporte conectado.Todos os agentes podem usar. 3 ações pedem aprovação no chat.Ajustar",
    ]);
  });

  test("a name longer than a connection can take: whole in the notice and in its dialog's title", async () => {
    const long = "Atendimento e Suporte ao Cliente da Loja de Departamentos Internacional Example (Produção 2)";
    expect(long.length).toBeGreaterThan(80);
    await open();
    await byAddress();
    await type(within(flow()).getByLabelText("Endereço do servidor MCP"), "https://oauth.suporte.example.com");
    await advanced();
    await type(within(flow()).getByLabelText("Nome"), long);
    await click(within(flow()).getByRole("button", { name: "Conectar" }));
    await settle(8);
    await finishWho();
    expect(toasts().at(-1)).toStartWith(`${long} conectado.`);
    await toastAction("Ajustar");
    expect(conn().querySelector(".ac-dialog__title")?.textContent).toContain(long);
  });
  test("the sentence in both languages: one action, many, none", () => {
    const of = (lng: "pt-BR" | "en", sensitive: number) =>
      connectedSummary(createI18n(lng).t as TFunction, {
        server: null,
        def: {
          ...(CATALOG.connectors.find((d) => d.id === "github") as ConnectorDef),
          tools: Array.from({ length: 3 }, (_, i) => ({
            name: `tool_${i}`,
            scope: "github:x",
            sensitive: i < sensitive,
          })),
        },
      });
    expect([0, 1, 2].map((n) => of("pt-BR", n))).toEqual([
      "",
      "1 ação pede aprovação no chat.",
      "2 ações pedem aprovação no chat.",
    ]);
    expect([0, 1, 2].map((n) => of("en", n))).toEqual([
      "",
      "1 action asks for approval in the chat.",
      "2 actions ask for approval in the chat.",
    ]);
  });
});

describe("a server whose tools can't be read", () => {
  test("Connectors says so on the line: a dead sign-in 'Needs reconnecting' with Reconnect; tools unread, 'No tools right now'", async () => {
    const state = seedState();
    const github = state.connections[0];
    if (github) github.status = "needs_reconnect";
    const api = createFakeApi(state);
    // A long name: the chip beside it still fits the row at any width.
    const label = "Suporte ao cliente das lojas da região sul e do centro-oeste";
    const res = await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.suporte.example.com",
      label,
      returnTo: "/",
    });
    if (res.status !== "connected") throw new Error("expected connected");
    const list = api.customConnectors.list;
    api.customConnectors.list = async (orgId) =>
      (await list(orgId)).map((s) => ({ ...s, toolsError: "Streamable HTTP error: upstream timed out" }));
    await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
    await settle(8);
    const stateOf = (name: string) => connectionLine(name).querySelector(".store-item__text .store-state")?.textContent;
    // What needs the person comes first, its state in its color under the name.
    expect(connectedNames()).toEqual(["GitHub", label]);
    expect(stateOf("GitHub")).toBe("Precisa reconectar");
    expect(within(connectionLine("GitHub")).getByRole("button", { name: "Reconectar GitHub" }).textContent).toBe(
      "Reconectar",
    );
    // Tools unread: said, with nothing the person could press for it.
    expect(stateOf(label)).toBe("Sem ferramentas agora");
    expect(within(connectionLine(label)).queryByRole("button", { name: /Reconectar|Revisar/ })).toBeNull();
  });

  test("its dialog says why with Tentar de novo, not '0 ferramentas'; a working retry lists them", async () => {
    const api = createFakeApi(seedState({ connections: [] }));
    const res = await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://oauth.suporte.example.com",
      label: "Suporte",
      returnTo: "/",
    });
    if (res.status !== "connected") throw new Error("expected connected");
    const reason = "Streamable HTTP error: Error POSTing to endpoint: upstream timed out";
    const list = api.customConnectors.list;
    let broken = true;
    api.customConnectors.list = async (orgId) =>
      (await list(orgId)).map((s) => (broken ? { ...s, tools: [], toolsError: reason } : s));
    const refresh = api.customConnectors.refresh;
    api.customConnectors.refresh = async (orgId, id) => {
      broken = false;
      return refresh(orgId, id);
    };
    await renderApp(`/org/${ORG_ID}/settings?connected=custom:${res.server.id}`, { api });
    await settle(8);
    await finishWho();
    // The notice says it, in place of who can use it.
    expect(toasts()).toEqual(["Suporte conectado.Sem ferramentas agoraAjustar"]);
    await toastAction("Ajustar");
    expect(within(conn()).getByRole("alert").textContent).toBe(`Não deu para ler as ferramentas do app: ${reason}`);
    await openRow("O que podem fazer");
    expect(within(conn()).getByRole("alert").textContent).toBe(`Não deu para ler as ferramentas do app: ${reason}`);
    expect(conn().textContent).not.toContain("O servidor não ofereceu nenhuma ferramenta.");
    await click(within(conn()).getByRole("button", { name: "Tentar de novo" }));
    await settle(6);
    expect(within(conn()).queryByRole("alert")).toBeNull();
    // The fake finds one tool more on a refresh.
    expect(conn().querySelector(".ac-dialog__sub")?.textContent).toBe("Suporte · 6 ferramentas");
  });
});
