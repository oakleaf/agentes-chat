import { afterEach, describe, expect, test } from "bun:test";
import { setupDom } from "@agenteschat/ui/testing/dom";

setupDom();

import type { CustomServer, Message } from "@agenteschat/client";
import { act, cleanup, fireEvent, within } from "@testing-library/react";
import { connectionLine, finishWho, openStore, pick, rowMenu, toasts } from "./catalog";
import { ADA_ID, ATLAS_ID, createFakeApi, ENG_ID, fakeMailOf, NOW, ORG_ID, seedState } from "./fake-api";
import { MAIL_PROVIDERS } from "./fakes/mail";
import { agentAppRow, openAgentApp, renderApp, screen, settle } from "./render";

afterEach(() => cleanup());

type State = ReturnType<typeof seedState>;
type Api = ReturnType<typeof createFakeApi>;

const click = async (el: Element, rounds = 4) => {
  await act(async () => fireEvent.click(el));
  await settle(rounds);
};
const type = (el: Element, value: string) => act(async () => fireEvent.change(el, { target: { value } }));
/** Settings › Apps: the split, the band, what is connected and the way in by address. */
const section = () => document.querySelector(".store") as HTMLElement;
/** "Connected": one line per connection of the side shown. */
const connectedList = () => screen().queryByRole("region", { name: "Conectados" });
/** The lines of a list's rows that open in place (a `Disclosure` row's summary), by their words. */
const rowLines = (list: HTMLElement, words: RegExp) =>
  [...list.querySelectorAll<HTMLElement>(".ac-foldrow__head")].filter((line) => words.test(line.textContent ?? ""));
/** "Team | Personal": over the band and the list. */
const ownerTabs = () => screen().getByRole("radiogroup", { name: "Aplicativos" });
/** "Connect by address", under the list: any MCP server, in the connect dialog. */
const byAddress = () => within(section()).getByRole("button", { name: "Conectar pelo endereço" });
const flow = () => screen().getAllByRole("dialog").at(-1) as HTMLElement;
const asMember = (state: State) => {
  const org = state.me?.organizations[0];
  if (org) org.role = "member";
};

/** A server by address connected by `owner` as their own, as the backend keeps it (the fake reads who asks). */
async function personalServer(state: State, api: Api, owner: string, serverUrl: string, label: string) {
  const me = state.me?.user;
  if (!me) throw new Error("no me");
  const was = me.id;
  me.id = owner;
  try {
    const r = await api.customConnectors.connect(ORG_ID, {
      serverUrl,
      label,
      apiKey: "fake-key-0000",
      returnTo: "/",
      personal: true,
      initialAgentIds: state.agents.map((a) => a.id),
    });
    if (r.status !== "connected") throw new Error("not connected");
    return r.server as CustomServer;
  } finally {
    me.id = was;
  }
}
const teamServer = async (api: Api, serverUrl: string, label: string) => {
  const r = await api.customConnectors.connect(ORG_ID, { serverUrl, label, apiKey: "fake-key-0000", returnTo: "/" });
  if (r.status !== "connected") throw new Error("not connected");
  return r.server as CustomServer;
};

const openConnectors = async (api: Api) => {
  await renderApp(`/org/${ORG_ID}/settings/connectors`, { api });
  await settle(8);
};

describe("Aplicativos: Equipe | Pessoal", () => {
  test("a member opens on Pessoal and adds a server as their own: nothing asks for whom, and how it ends", async () => {
    const state = seedState({ connections: [] });
    asMember(state);
    const api = createFakeApi(state);
    await openConnectors(api);
    const tabs = ownerTabs();
    expect(
      within(tabs)
        .getByRole("radio", { name: /Pessoal/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(section().textContent).toContain("Conecte suas próprias contas");
    // Every member adds on Personal; the team's side has no way in for them.
    expect(screen().getByRole("button", { name: "Abrir a loja de apps" })).toBeTruthy();
    await click(byAddress());
    // Only who manages connectors adds the team's: a member's is their own, with nothing to choose.
    await click(within(flow()).getByText("Configurações avançadas"), 2);
    expect(within(flow()).queryByRole("radiogroup", { name: "Para quem" })).toBeNull();
    await type(within(flow()).getByLabelText("Endereço do servidor MCP"), "https://mcp.example.com/mcp");
    await click(within(flow()).getByRole("button", { name: "Conectar" }), 6);
    // The server wants a key: asked for, under its name.
    expect(flow().querySelector(".ac-dialog__desc")?.textContent).toBe("mcp.example.com pede uma chave de API.");
    await type(within(flow()).getByLabelText("Chave de API"), "fake-key-1234");
    await click(within(flow()).getByRole("button", { name: "Conectar" }), 8);
    const sent = state.calls.filter((c) => c.method === "customConnectors.connect").map((c) => c.args[1]);
    expect(sent).toEqual([
      expect.objectContaining({ serverUrl: "https://mcp.example.com/mcp", personal: true }),
      expect.objectContaining({ serverUrl: "https://mcp.example.com/mcp", personal: true, apiKey: "[redacted]" }),
    ]);
    // Its tools already work at the levels they came in with (ADR 0016 addendum of 2026-12-09): one notice ends it.
    expect(screen().queryAllByRole("dialog")).toEqual([]);
    expect(toasts()).toEqual(["mcp.example.com conectado.Nenhum agente pode usar ainda.Ajustar"]);
    expect(within(tabs).getByRole("radio", { name: /Pessoal/ }).textContent).toContain("1");
    expect(within(connectedList() as HTMLElement).getByRole("button", { name: /mcp\.example\.com/ })).toBeTruthy();
    await click(within(tabs).getByRole("radio", { name: /Equipe/ }));
    expect(within(section()).queryByRole("button", { name: "Abrir a loja de apps" })).toBeNull();
    expect(within(section()).queryByRole("button", { name: "Conectar pelo endereço" })).toBeNull();
  });

  test("who manages connectors opens on Equipe, connects for the team as before, and may choose Pessoal in the advanced settings", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    await openConnectors(api);
    expect(
      within(ownerTabs())
        .getByRole("radio", { name: /Equipe/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    const connect = async (forWhom?: string) => {
      await click(byAddress());
      await click(within(flow()).getByText("Configurações avançadas"), 2);
      const choice = within(flow()).getByRole("radiogroup", { name: "Para quem" });
      expect(within(choice).getByRole("radio", { name: "Equipe" }).getAttribute("aria-checked")).toBe("true");
      if (forWhom) await click(within(choice).getByRole("radio", { name: forWhom }), 2);
      await type(within(flow()).getByLabelText("Endereço do servidor MCP"), "https://mcp.example.com/mcp");
      await click(
        within(within(flow()).getByRole("radiogroup", { name: "Como entrar" })).getByRole("radio", {
          name: "Chave de API",
        }),
        2,
      );
      await type(within(flow()).getByLabelText("Chave de API"), "fake-key-1234");
      await click(within(flow()).getByRole("button", { name: "Conectar" }), 8);
      return state.calls.filter((c) => c.method === "customConnectors.connect").at(-1)?.args[1] as Record<
        string,
        unknown
      >;
    };
    // The team's: nothing more is sent than before; it ends on who uses it.
    expect("personal" in (await connect())).toBe(false);
    await finishWho();
    expect(await connect("Pessoal")).toMatchObject({ personal: true });
  });

  test("others' personal connections: a quiet group for who manages connectors, with only Tirar de um agente and Remover", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    await teamServer(api, "https://team.example.com/mcp", "Equipe MCP");
    const theirs = await personalServer(state, api, "u-joao", "https://crm.example.com/mcp", "CRM do João");
    await openConnectors(api);
    const others = within(section()).getByRole("region", { name: /Pessoais de outras pessoas/ });
    expect(others.textContent).toContain("CRM do João");
    expect(others.textContent).toContain("Pessoal de João");
    // No address, tools or settings of theirs.
    expect(others.textContent).not.toContain("crm.example.com");
    expect(within(others).queryByRole("button", { name: /Ferramentas/ })).toBeNull();
    expect(within(others).queryByRole("button", { name: /Quem usa/ })).toBeNull();
    expect(within(others).queryByRole("button", { name: /Mais ações/ })).toBeNull();
    // Nor in the team's list, nor on Personal.
    expect(connectionLine("Equipe MCP")).toBeTruthy();
    expect(within(connectedList() as HTMLElement).queryByRole("button", { name: /CRM do João/ })).toBeNull();

    await click(rowLines(others, /CRM do João/)[0] as HTMLElement);
    await click(within(others).getByRole("button", { name: "Tirar de um agente" }));
    const takeOff = screen().getByRole("dialog", { name: "Tirar CRM do João de um agente" });
    await click(within(takeOff).getByRole("button", { name: "Tirar CRM do João de Ada" }), 6);
    expect(state.calls.find((c) => c.method === "connectors.takeOffAgent")?.args).toEqual([ORG_ID, theirs.id, ADA_ID]);
    if (screen().queryByRole("dialog", { name: "Tirar CRM do João de um agente" }))
      await click(
        within(screen().getByRole("dialog", { name: "Tirar CRM do João de um agente" })).getAllByRole("button", {
          name: "Fechar",
        })[0] as HTMLElement,
      );

    await click(within(others).getByRole("button", { name: "Remover CRM do João" }));
    const remove = screen().getByRole("dialog", { name: "Remover CRM do João?" });
    await click(within(remove).getByRole("button", { name: "Remover" }), 6);
    expect(state.calls.find((c) => c.method === "customConnectors.disconnect")?.args).toEqual([ORG_ID, theirs.id]);
  });

  test("a member never sees someone else's personal connection, and gets no others' rows from the server", async () => {
    const state = seedState({ connections: [] });
    asMember(state);
    const api = createFakeApi(state);
    await personalServer(state, api, "u-joao", "https://crm.example.com/mcp", "CRM do João");
    await openConnectors(api);
    expect(screen().queryByRole("region", { name: /Pessoais de outras pessoas/ })).toBeNull();
    expect(document.body.textContent).not.toContain("CRM do João");
  });

  test("the person's own connection moves to the team when they manage connectors", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    state.connections.push({
      id: "conn-sentry-mine",
      connector: "sentry",
      label: "Sentry",
      serverUrl: "https://mcp.sentry.dev/mcp",
      authType: "api_key",
      accountLabel: null,
      tokenExpiresAt: null,
      createdAt: NOW.toISOString(),
      revokedAt: null,
      ownerUserId: "u-walter",
    });
    await openConnectors(api);
    await click(within(ownerTabs()).getByRole("radio", { name: /Pessoal/ }));
    expect(screen().getByText(/^Só você abre estas conexões\./)).toBeTruthy();
    // Its page's ⋯ holds Move to team.
    await click(within(await rowMenu("Sentry")).getByRole("menuitem", { name: "Passar para a equipe" }));
    await click(
      within(screen().getByRole("dialog", { name: "Passar Sentry para a equipe?" })).getByRole("button", {
        name: "Passar para a equipe",
      }),
      6,
    );
    expect(state.calls.find((c) => c.method === "connectors.moveToTeam")?.args).toEqual([ORG_ID, "conn-sentry-mine"]);
  });

  test("a mailbox is always its person's: one line says so, with nothing to choose", async () => {
    const state = seedState({ connections: [] });
    asMember(state);
    const api = createFakeApi(state);
    const mail = fakeMailOf.get(api);
    if (!mail) throw new Error("no mail fake");
    mail.providers = structuredClone(MAIL_PROVIDERS);
    await openConnectors(api);
    const store = await openStore();
    await pick(store, "iCloud");
    expect(within(flow()).queryByRole("radiogroup", { name: "Para quem" })).toBeNull();
    expect(flow().textContent).toContain("Uma caixa de e-mail é sempre de quem a conecta.");
  });
});

describe("Aplicativos: the split covers the band and the list", () => {
  test("Pessoal with only a server by address: its note shows, no empty state says there is nothing", async () => {
    const state = seedState({ connections: [] });
    asMember(state);
    const api = createFakeApi(state);
    await personalServer(state, api, "u-walter", "https://notes.example.com/mcp", "Minhas notas");
    await openConnectors(api);
    expect(within(ownerTabs()).getByRole("radio", { name: /Pessoal/ }).textContent).toContain("1");
    expect(screen().getByText(/^Só você abre estas conexões\./)).toBeTruthy();
    expect(section().textContent).not.toContain("Conecte suas próprias contas");
    // The tabs sit over the list they split.
    expect(
      ownerTabs().compareDocumentPosition(connectedList() as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  test("others' personal connections stay a short group: five rows, the rest behind Ver todas", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    for (let i = 1; i <= 7; i++)
      await personalServer(state, api, "u-joao", `https://crm${i}.example.com/mcp`, `CRM ${i} do João`);
    await openConnectors(api);
    const others = screen().getByRole("region", { name: /Pessoais de outras pessoas/ });
    expect(others.textContent).toContain("Pessoais de outras pessoas · 7");
    expect(rowLines(others, /CRM \d do João/)).toHaveLength(5);
    await click(within(others).getByRole("button", { name: "Ver todas as 7" }));
    expect(rowLines(others, /CRM \d do João/)).toHaveLength(7);
    // And folds back the way it opened.
    await click(within(others).getByRole("button", { name: "Mostrar menos" }));
    expect(rowLines(others, /CRM \d do João/)).toHaveLength(5);
  });

  test("Pessoal: one's mailboxes are a group of their own with their own rule; the note is over the connections", async () => {
    const state = seedState({ connections: [] });
    asMember(state);
    const api = createFakeApi(state);
    const mail = fakeMailOf.get(api);
    if (!mail) throw new Error("no mail fake");
    mail.accounts = [
      {
        id: "mail-1",
        provider: "imap",
        via: "imap",
        address: "walter@example.com",
        offActions: [],
        askActions: [],
        aliases: [],
        defaultFrom: null,
        label: "Trabalho",
        status: "active",
        lastError: null,
        preset: "icloud",
        createdAt: NOW.toISOString(),
        ownerUserId: state.me?.user.id ?? null,
        agents: [],
      },
    ];
    await openConnectors(api);
    const box = screen().getByRole("region", { name: "Suas caixas de e-mail" });
    expect(box.textContent).toContain("Quando outra pessoa pede algo que precisa de aprovação, quem aprova é você.");
    expect(box.textContent).toContain("walter@example.com");
    // Not in the connections' list: nothing but a mailbox, so there's none.
    expect(connectedList()).toBeNull();
    // Nothing but a mailbox: the connections' note has nothing under it, so it isn't there.
    const note = () => screen().queryByText(/^Só você abre estas conexões\./);
    expect(note()).toBeNull();
    cleanup();
    await personalServer(state, api, state.me?.user.id ?? "", "https://notes.example.com/mcp", "Minhas notas");
    await openConnectors(api);
    // The note is one line under the switch, over the list.
    expect(note()).toBeTruthy();
  });
});

describe("an agent's page: the team's connections, then the viewer's own, and others' only to turn off", () => {
  test("own personal one with its badge and ⓘ; another person's with Desligar alone", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    const team = await teamServer(api, "https://team.example.com/mcp", "Equipe MCP");
    const mine = await personalServer(state, api, "u-walter", "https://notes.example.com/mcp", "Minhas notas");
    const { connected } = api.access as unknown as { connected: (id: string, agents: string[]) => void };
    for (const { id } of [team, mine]) connected(id, [ADA_ID]);
    const theirs = await personalServer(state, api, "u-joao", "https://crm.example.com/mcp", "CRM do João");
    await renderApp(`/org/${ORG_ID}/agents/${ADA_ID}?tab=access`, { api });
    await settle(8);
    const names = [...document.querySelectorAll(".ac-setrow--mark .ac-setrow__title")].map((el) => el.textContent);
    expect(names.slice(0, 3)).toEqual(["Equipe MCP", "Minhas notas", "CRM do João"]);
    expect(agentAppRow("CRM do João")?.textContent).toBe("CRM do JoãoPessoal de João");
    const own = await openAgentApp("Minhas notas");
    expect(own.textContent).toContain("Só funciona quando você pede.");
    await click(within(own).getByRole("button", { name: "Pronto" }));
    const other = await openAgentApp("CRM do João");
    expect(within(other).queryByRole("radiogroup")).toBeNull();
    await click(within(other).getByRole("button", { name: "Desligar CRM do João neste agente" }), 6);
    expect(state.calls.find((c) => c.method === "connectors.takeOffAgent")?.args).toEqual([ORG_ID, theirs.id, ADA_ID]);
    expect(screen().queryByRole("dialog")).toBeNull();
    expect(agentAppRow("CRM do João")).toBeNull();
  });

  test("another person's connection shows with no team connection at all", async () => {
    const state = seedState({ connections: [] });
    const api = createFakeApi(state);
    await personalServer(state, api, "u-joao", "https://crm.example.com/mcp", "CRM do João");
    await renderApp(`/org/${ORG_ID}/agents/${ADA_ID}?tab=access`, { api });
    await settle(8);
    expect(agentAppRow("CRM do João")).toBeTruthy();
  });

  test("a member who doesn't own the agent sees no one else's personal connection on it", async () => {
    const state = seedState({ connections: [] });
    asMember(state);
    const api = createFakeApi(state);
    await teamServer(api, "https://team.example.com/mcp", "Equipe MCP");
    await personalServer(state, api, "u-joao", "https://crm.example.com/mcp", "CRM do João");
    await renderApp(`/org/${ORG_ID}/agents/${ATLAS_ID}?tab=access`, { api });
    await settle(8);
    expect(document.body.textContent).not.toContain("CRM do João");
    expect(state.calls.some((c) => c.method === "connectors.takeOffAgent")).toBe(false);
  });
});

describe("an agent's card to connect an app", () => {
  test("a member connects it as their own; GitHub stays with who manages connectors", async () => {
    const state = seedState({ connections: [] });
    asMember(state);
    const offer = (id: string, params: Record<string, unknown>, minute: number): Message => ({
      id,
      channelId: ENG_ID,
      threadId: null,
      author: { type: "agent", id: ATLAS_ID },
      body: "server text",
      mentionedAgentIds: [],
      agentRunId: `r-${id}`,
      meta: { bodyCode: "action_connect_app", actionCard: { kind: "connect_app", forUserId: "u-walter", params } },
      createdAt: new Date(NOW.getTime() + minute * 60_000).toISOString(),
    });
    state.messages.push(
      offer("c-mcp", { url: "https://mcp.example.com/mcp", why: "Para ler o CRM." }, 0),
      offer("c-gh", { connector: "github", why: "Para ler o código." }, 1),
    );
    await renderApp(`/org/${ORG_ID}/c/${ENG_ID}`, { api: createFakeApi(state) });
    await settle(5);
    const rowOf = (title: string) =>
      screen()
        .getAllByRole("article")
        .find((a) => a.querySelector(".rq-open, .rq-done")?.textContent?.includes(title)) as HTMLElement;
    expect(within(rowOf("Conectar GitHub")).queryByRole("button", { name: "Conectar" })).toBeNull();
    expect(rowOf("Conectar GitHub").textContent).toContain("Um admin conecta");
    await click(within(rowOf("Conectar mcp.example.com")).getByRole("button", { name: "Conectar" }), 6);
    // The address comes from the card; a member's is their own, with nothing to choose.
    expect((within(flow()).getByLabelText("Endereço do servidor MCP") as HTMLInputElement).value).toBe(
      "https://mcp.example.com/mcp",
    );
    expect(within(flow()).queryByRole("radiogroup", { name: "Para quem" })).toBeNull();
    await click(within(flow()).getByRole("button", { name: "Conectar" }), 6);
    expect(state.calls.find((c) => c.method === "customConnectors.connect")?.args[1]).toMatchObject({
      serverUrl: "https://mcp.example.com/mcp",
      personal: true,
    });
  });
});
