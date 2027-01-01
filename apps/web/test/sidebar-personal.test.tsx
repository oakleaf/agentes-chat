import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { setupDom } from "@agenteschat/ui/testing/dom";

setupDom();

import { act, cleanup, fireEvent, within } from "@testing-library/react";
import { groupFaces } from "../stories/chat/group-faces";
import { ADA_ID, createFakeApi, ENG_ID, ORG_ID, seedState, withRightHand } from "./fake-api";
import { renderApp, screen, settle } from "./render";

/* A personal workspace's sidebar (ADR 0159): the person on top, the agents with no header and Create agent under them,
   group conversations (a row to create the first while there is none), people only when there are some, one More at the end with Início, Go to and every tool.
   The inbox is the one tool always in sight (ADR 0218). */

/** A narrow screen (the new agent's steps in one column, NEW_AGENT_STEPS_QUERY): only that query matches. */
let media: { mockRestore: () => void } | null = null;
const narrowScreen = () => {
  media = spyOn(window, "matchMedia").mockImplementation(
    (q: string) =>
      ({
        matches: q === "(max-width: 959px)",
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
};

afterEach(() => {
  media?.mockRestore();
  media = null;
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

type State = ReturnType<typeof seedState>;
/** Acme as a personal workspace, nothing waiting for me; `alone`: João isn't a member. */
const personal = ({ alone = false }: { alone?: boolean } = {}) => {
  const state = seedState();
  const org = state.me?.organizations[0];
  if (org) org.mode = "personal";
  for (const a of state.approvals) a.status = "approved";
  for (const p of state.proposals) p.status = "accepted";
  if (alone) state.members = state.members.filter((m) => m.userId === state.me?.user.id);
  return state;
};
const go = async (state: State, path = `c/${ENG_ID}`) => {
  await renderApp(`/org/${ORG_ID}/${path}`, { api: createFakeApi(state) });
  await settle(8);
  return state;
};
const click = async (el: Element) => {
  await act(async () => fireEvent.click(el));
  await settle(3);
};
const nav = () => document.getElementById("app-nav") as HTMLElement;
const top = () => nav().querySelector(".sidebar__top") as HTMLElement;
const blocks = () => [...nav().querySelectorAll<HTMLElement>(".sidebar__block")].map((b) => b.dataset.section);
const channelRows = () =>
  [...nav().querySelectorAll('.sidebar__item[data-kind="channel"] .sidebar__item-label')].map((l) => l.textContent);
/** The new agent's dialog (ADR 0164), and the step it says it is on ("Passo 2 de 3 · IA e apps"). */
const newAgent = () => screen().getByRole("dialog", { name: "Criar agente" });
const stepOf = (dialog: HTMLElement) => dialog.querySelector(".ac-dialog__sub")?.textContent;
/** Create agent, the last row under the agents. */
const openNewAgent = async () => {
  const agents = nav().querySelector('.sidebar__block[data-section="agents"]') as HTMLElement;
  await click([...agents.querySelectorAll(".sidebar__item")].at(-1) as HTMLElement);
  return newAgent();
};
const continueIn = (dialog: HTMLElement) => click(within(dialog).getByRole("button", { name: /^Continuar/ }));
/** How it works on the card: a fold under the other fields, closed until its head is clicked; its field. */
const openHow = async (dialog: HTMLElement, label: string) => {
  const fold = [...dialog.querySelectorAll<HTMLDetailsElement>("details.nac__fold")];
  expect(fold.map((d) => [d.querySelector("summary")?.textContent, d.open])).toEqual([[label, false]]);
  await click(fold[0]?.querySelector("summary") as HTMLElement);
  expect(fold[0]?.open).toBe(true);
  return within(fold[0] as HTMLElement).getByRole("textbox", { name: label }) as HTMLTextAreaElement;
};

describe("a personal workspace's sidebar", () => {
  test("me on top, no bell beside me (the inbox is a row, ADR 0218), and no foot", async () => {
    await go(personal());
    const me = within(top()).getByRole("button", { name: /^Conta: / });
    expect(me.textContent).toContain("Walter");
    // My row, not the workspace's: my name on one line beside my face, said whole in its tip when cut.
    expect(me.classList.contains("sidebar__org-button--me")).toBe(true);
    expect(me.querySelector(".sidebar__org-name")?.hasAttribute("data-tip-whole")).toBe(true);
    expect(within(top()).queryAllByRole("link")).toHaveLength(0);
    expect(within(nav()).getByRole("link", { name: "Caixa de entrada" }).getAttribute("href")).toBe(
      `/org/${ORG_ID}/notifications`,
    );
    expect(within(top()).queryByRole("button", { name: /Menu do workspace/ })).toBeNull();
    expect(nav().querySelector(".sidebar__foot")).toBeNull();
    expect(nav().querySelector(".sidebar__bell")).toBeNull();
  });

  test("my menu opens down over my row with my account, settings and Add workspace, my name just once", async () => {
    await go(personal());
    const me = within(top()).getByRole("button", { name: /^Conta: / });
    me.focus();
    await act(async () => {
      fireEvent.keyDown(me, { key: "Enter" });
      fireEvent.keyUp(me, { key: "Enter" });
    });
    await settle(3);
    const menu = screen().getAllByRole("menu")[0] as HTMLElement;
    // My row's look first, laid on it as a team's workspace menu is on its header: my face and my name, for the eyes.
    const head = menu.firstElementChild as HTMLElement;
    expect(head.matches("[data-menu-head]")).toBe(true);
    expect(head.getAttribute("aria-hidden")).toBe("true");
    expect(head.querySelector(".sidebar__org-name")?.textContent).toBe("Walter");
    expect(head.querySelector(".ac-avatar .ac-presence")).toBeTruthy();
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((el) => el.getAttribute("aria-label") ?? el.textContent),
    ).toEqual([
      "Definir status",
      "Editar perfil",
      "Sua conta",
      "Configurações",
      "Abrir em outro dispositivo",
      // Its ways in a menu beside it: create one, another account (ADR 0183).
      "Adicionar workspace",
      "Sair",
    ]);
    expect(within(menu).queryByRole("group", { name: "Seus workspaces" })).toBeNull();
  });

  test("a personal workspace someone shares with me keeps its own name under my account", async () => {
    const state = personal();
    const org = state.me?.organizations[0];
    if (!org) throw new Error("signed in");
    org.role = "member";
    await go(state);
    const me = within(top()).getByRole("button", { name: /^Conta: Walter/ });
    me.focus();
    await act(async () => fireEvent.keyDown(me, { key: "Enter" }));
    await settle(3);
    const group = screen().getByRole("group", { name: "Seus workspaces" });
    expect(within(group).getByRole("menuitem", { name: "Acme" }).getAttribute("aria-current")).toBe("true");
  });

  test("the inbox and the app store in sight; one More at the end with Início, Go to and every other tool", async () => {
    await go(personal());
    const inSight = [...nav().querySelectorAll(".sidebar__tools .sidebar__item-label")].map((l) => l.textContent);
    // The app store's row right under the inbox (ADR 0016, addendum of 2026-12-13).
    expect(inSight).toEqual(["Caixa de entrada", "Loja de apps"]);
    expect(nav().querySelector(".sidebar__jump")).toBeNull();
    const more = nav().querySelector(".sidebar__end .sidebar__more") as HTMLElement;
    expect(more).not.toBeNull();
    await click(more);
    const menu = screen().getByRole("dialog", { name: "Mais" });
    const names = within(menu)
      .getAllByRole("link")
      .map((l) => l.querySelector(".ac-menu__label")?.firstChild?.textContent);
    expect(names).toEqual([
      "Início",
      "Drive",
      "Calendário",
      "Tarefas",
      "Threads",
      "Equipe",
      "Skills",
      "Wiki",
      "Painéis",
      "Gerenciador de tarefas",
    ]);
    expect(within(menu).getByRole("button", { name: /Ir para/ })).toBeTruthy();
    // One line a tool, its name alone: every row of More one height, none wrapping a line under its name.
    expect(menu.querySelector(".ac-menu__desc")).toBeNull();
  });

  test("a tool set to show when there's something comes into sight beside the inbox while something waits", async () => {
    const rows = () => [...nav().querySelectorAll(".sidebar__tools .sidebar__item-label")].map((l) => l.textContent);
    await go({ ...personal(), sidebarItems: { threads: "auto" } });
    expect(rows()).toEqual(["Caixa de entrada", "Loja de apps"]);
    cleanup();
    // A thread I follow has a reply I haven't read: Threads has something, the app store still last.
    await go({ ...personal(), sidebarItems: { threads: "auto" }, unreadThreads: 1 });
    expect(rows()).toEqual(["Caixa de entrada", "Threads", "Loja de apps"]);
  });

  test("the agents have no header; Create agent sits right under them and opens Criar agente, in three steps (ADR 0164)", async () => {
    const state = withRightHand(personal());
    await go(state);
    const agents = nav().querySelector('.sidebar__block[data-section="agents"]') as HTMLElement;
    expect(agents.querySelector(".sidebar__section-toggle")).toBeNull();
    const rows = [...agents.querySelectorAll(".sidebar__item")];
    const last = rows.at(-1) as HTMLElement;
    expect(last.classList.contains("sidebar__new-agent")).toBe(true);
    expect(last.textContent).toBe("Criar agente");
    await click(last);
    const dialog = newAgent();
    // How it starts: a new agent of one's own first, the whole width and picked, then the personal starters.
    expect(stepOf(dialog)).toBe("Passo 1 de 3 · Como começar");
    const options = within(dialog).getAllByRole("option");
    expect(options[0]?.textContent).toContain("Novo agente");
    expect(options[0]?.classList.contains("nac__item--hero")).toBe(true);
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");
    // Each row's face stands beside its two lines, the name's capitals at its top (never centred on both).
    for (const option of options) {
      expect(option.classList.contains("ac-faceline")).toBe(true);
      expect(option.querySelector(".tp-gallery__text > b.ac-captop")).toBeTruthy();
    }
    // Nothing of the card yet; the import at the footer's start, always in sight there.
    expect(within(dialog).queryByRole("textbox", { name: "Nome" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: /Trazer agentes de outro app/ })).toBeTruthy();
    // Beside the list, a stage, a picture only: while nothing is chosen the workspace's right hand there with a tip on
    // making an agent (its badge who it is, nothing it works with), a starting point pointed at in its place.
    const stage = dialog.querySelector(".nac-stage") as HTMLElement;
    expect(stage.querySelector(".nac-stage__scene")?.getAttribute("aria-hidden")).toBe("true");
    expect(stage.querySelector(".nac-stage__name")?.textContent).toBe("Lodi");
    expect(stage.querySelector(".nac-stage__hi")?.textContent).toBe("Uma dica");
    expect(stage.querySelector(".nac-stage__said")?.textContent).toBe(
      "Comece pelo que ele vai fazer. O nome pode vir depois.",
    );
    expect(stage.querySelector(".nac-stage__role")?.textContent).toBe("Seu braço direito · @lodi");
    expect(stage.querySelector(".nac-stage__kit")).toBeNull();
    await act(async () => fireEvent.pointerEnter(within(dialog).getByRole("option", { name: /Clara/ })));
    expect(stage.querySelector(".nac-stage__name")?.textContent).toBe("Clara");
    expect(stage.querySelector(".nac-stage__kit")).toBeTruthy();
    await act(async () => fireEvent.pointerLeave(within(dialog).getByRole("listbox")));
    expect(stage.querySelector(".nac-stage__name")?.textContent).toBe("Lodi");
    // The right hand back in her place: one bubble and one badge, nothing she said left behind on the stage.
    expect(stage.querySelectorAll(".nac-stage__bubble")).toHaveLength(1);
    expect(stage.querySelectorAll(".nac-stage__plate")).toHaveLength(1);
    // A starting point picked goes on to its AI and apps, beside Clara on her stage, introducing herself in words.
    await click(within(dialog).getByRole("option", { name: /Clara/ }));
    expect(stepOf(dialog)).toBe("Passo 2 de 3 · IA e apps");
    const said = dialog.querySelector(".nac-stage__bubble")?.textContent ?? "";
    expect(said).toContain("Oi, eu sou a");
    expect(said).toContain("Clara");
    expect(within(dialog).queryByRole("textbox", { name: "Nome" })).toBeNull();
    // "Vai usar" starts empty: GitHub is connected here, and hers only once picked; her starter's apps wait for the chat.
    const uses = within(dialog).getByRole("region", { name: "Vai usar" });
    expect(uses.textContent).toContain("Nada por enquanto.");
    expect(uses.textContent).not.toContain("Todoist");
    // Then her card: her name, her role and how she works, each changed in place.
    await continueIn(dialog);
    expect(stepOf(dialog)).toBe("Passo 3 de 3 · Personalizar");
    expect((within(dialog).getByRole("textbox", { name: "Nome" }) as HTMLTextAreaElement).value).toBe("Clara");
    const role = within(dialog).getByRole("textbox", { name: "Função" }) as HTMLTextAreaElement;
    expect(role.value).toBe("Agenda e lembretes");
    // One line that wraps: a line break typed is a space.
    await act(async () => fireEvent.change(role, { target: { value: "Secretária\nda casa" } }));
    expect(role.value).toBe("Secretária da casa");
    // Her @ under her name; her badge on the stage says her role and her @ back.
    expect(dialog.querySelector(".nac__handle")?.textContent).toBe("No chat: @clara");
    expect(dialog.querySelector(".nac-stage__role")?.textContent).toBe("Secretária da casa · @clara");
    // How she works: her own instructions in a fold, closed (what she does says the job), editable in place once
    // opened; the first tasks stay in the chat.
    const how = await openHow(dialog, "Como a Clara trabalha");
    expect(how.value).toContain("Confere a agenda toda manhã");
    expect(dialog.textContent).not.toContain("Para começar, peça");
    await click(within(dialog).getByRole("button", { name: /Criar Clara/ }));
    const made = state.calls.find((c) => c.method === "agents.create");
    expect(made).toBeTruthy();
    const input = made?.args[1] as {
      name: string;
      role: string;
      instructions: string;
      setup: { starter?: string; hello?: string; apps?: object };
      audience: object;
    };
    expect(input.name).toBe("Clara");
    expect(input.role).toBe("Secretária da casa");
    expect(input.instructions).toContain("Confere a agenda toda manhã");
    expect(input.setup.starter).toBe("clara");
    // Alone there is nobody to share it with: nothing asks, and it is private all the same.
    expect(within(dialog).queryByRole("combobox", { name: "Quem pode falar" })).toBeNull();
    expect(input.audience).toMatchObject({ mode: "owner", consultable: false });
    expect(input.setup.hello).toContain("agenda");
    // The checklist suggests her starter's apps not connected yet, and keeps the card's (ADR 0164).
    expect(input.setup.apps).toMatchObject({ "google-calendar": "write", todoist: "write" });
    expect(input.setup.apps).not.toHaveProperty("github");
  });

  test("the agent being made never reads as taken: its @ stays the one shown, though the list has it before Criar is answered", async () => {
    const state = withRightHand(personal());
    const api = createFakeApi(state);
    const make = api.agents.create;
    let answer = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    api.agents.create = async (...args) => {
      const made = await make(...args);
      await answered;
      return made;
    };
    const { sockets } = await renderApp(`/org/${ORG_ID}/c/${ENG_ID}`, { api });
    await settle(8);
    await act(async () => sockets.last().open());
    await settle(2);
    const agents = nav().querySelector('.sidebar__block[data-section="agents"]') as HTMLElement;
    const dialog = await openNewAgent();
    await click(within(dialog).getByRole("option", { name: /Clara/ }));
    await continueIn(dialog);
    const handle = () => dialog.querySelector(".nac__handle")?.textContent;
    const shown = handle();
    expect(shown).toContain("No chat: @clara");
    await click(within(dialog).getByRole("button", { name: /Criar Clara/ }));
    // Made on the server, which says so on the socket before it answers.
    await act(async () => sockets.last().push({ type: "event", scope: "org", event: { type: "agents.changed" } }));
    await settle(6);
    expect(agents.textContent).toContain("Clara");
    expect(handle()).toBe(shown);
    await act(async () => answer());
    await settle(6);
  });

  test("how it works is edited on the card; its helpers add a line and the cursor goes after it (ADR 0164)", async () => {
    const state = withRightHand(personal());
    await go(state);
    const dialog = await openNewAgent();
    await click(within(dialog).getByRole("option", { name: /Clara/ }));
    await continueIn(dialog);
    const how = await openHow(dialog, "Como a Clara trabalha");
    await act(async () => fireEvent.change(how, { target: { value: "Só lembra, nunca marca." } }));
    await click(within(dialog).getByRole("button", { name: "O que evitar" }));
    expect(how.value).toBe("Só lembra, nunca marca.\nEvite: ");
    expect(how.selectionStart).toBe(how.value.length);
    // Enter in it is a new line, not Create.
    await act(async () => fireEvent.keyDown(how, { key: "Enter" }));
    expect(state.calls.some((c) => c.method === "agents.create")).toBe(false);
    await click(within(dialog).getByRole("button", { name: /Criar Clara/ }));
    const input = state.calls.find((c) => c.method === "agents.create")?.args[1] as { instructions: string };
    expect(input.instructions).toBe("Só lembra, nunca marca.\nEvite:");
  });

  test("Outro app: the catalog in a dialog, the starter's apps on top; Usar puts a connected one on the card", async () => {
    const state = withRightHand(personal());
    await go(state);
    const dialog = await openNewAgent();
    await click(within(dialog).getByRole("option", { name: /Gabi/ }));
    const uses = within(dialog).getByRole("region", { name: "Vai usar" });
    expect(uses.textContent).toContain("Nada por enquanto.");
    await click(within(uses).getByRole("button", { name: "Escolher apps" }));
    const picker = screen().getByRole("dialog", { name: /Apps d[ao] Gabi/ });
    const suggested = within(picker).getByRole("region", { name: /Sugeridos para/ });
    expect(suggested.textContent).toContain("Notion");
    expect(within(suggested).getByRole("button", { name: "Conectar" })).toBeTruthy();
    const connected = within(picker).getByRole("region", { name: "Conectados" });
    await click(within(connected).getByRole("button", { name: "Usar" }));
    expect(within(connected).queryByRole("button", { name: "Usar" })).toBeNull();
    expect(connected.textContent).toContain("No cartão");
    // On the card under the picker (hidden from the accessibility tree while the picker is open).
    expect(uses.textContent).toContain("GitHub");
    // An app not connected yet runs the usual flow from here, and the card waits for the provider's way back.
    await click(within(suggested).getByRole("button", { name: "Conectar" }));
    expect(screen().getByRole("dialog", { name: /Notion/ })).toBeTruthy();
    const saved = JSON.parse(sessionStorage.getItem("agentes:new-agent") ?? "null") as { sel: string; pending: string };
    expect(saved).toMatchObject({ sel: "gabi", pending: "notion" });
  });

  test("on a narrow screen, the same three steps in one column; Back keeps every edit (ADR 0164)", async () => {
    narrowScreen();
    const state = withRightHand(personal());
    await go(state);
    const dialog = await openNewAgent();
    // How it starts: the list alone, no card and no Create; the import stays at the footer's start.
    expect(within(dialog).getAllByRole("option")[0]?.textContent).toContain("Novo agente");
    expect(within(dialog).queryByRole("textbox", { name: "Nome" })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /Criar/ })).toBeNull();
    expect(within(dialog).getByRole("button", { name: /Trazer agentes de outro app/ })).toBeTruthy();
    // It opens the import over the dialog, which stays as it was: nothing goes to Settings.
    const here = window.location.pathname;
    await click(within(dialog).getByRole("button", { name: /Trazer agentes de outro app/ }));
    const bring = await screen().findByRole("dialog", { name: "Trazer agentes de outro app" });
    expect(within(bring).getByRole("group", { name: "De onde vêm os agentes" })).toBeTruthy();
    expect(window.location.pathname).toBe(here);
    await click(within(bring).getByRole("button", { name: "Fechar" }));
    // A row leads to its AI and apps, then to its card.
    await click(within(newAgent()).getByRole("option", { name: /Gabi/ }));
    expect(within(dialog).queryAllByRole("option")).toHaveLength(0);
    expect(within(dialog).getByRole("region", { name: "Vai usar" })).toBeTruthy();
    await continueIn(dialog);
    const nameField = within(dialog).getByRole("textbox", { name: "Nome" }) as HTMLTextAreaElement;
    expect(nameField.value).toBe("Gabi");
    await act(async () => fireEvent.change(nameField, { target: { value: "Gabriela" } }));
    const how = within(dialog).getByRole("textbox", { name: /^Como .+ trabalha$/ }) as HTMLTextAreaElement;
    await act(async () => fireEvent.change(how, { target: { value: "Só perguntas." } }));
    // Back twice: the list, with the pick and the edits kept.
    await click(within(dialog).getByRole("button", { name: "Voltar" }));
    expect(stepOf(dialog)).toBe("Passo 2 de 3 · IA e apps");
    await click(within(dialog).getByRole("button", { name: "Voltar" }));
    const row = within(dialog).getByRole("option", { name: /Gabriela/ });
    expect(row.getAttribute("aria-selected")).toBe("true");
    await click(row);
    await continueIn(dialog);
    expect((within(dialog).getByRole("textbox", { name: /^Como .+ trabalha$/ }) as HTMLTextAreaElement).value).toBe(
      "Só perguntas.",
    );
    // Create beside Back, without the ↵ a phone has no key for.
    const create = within(dialog).getByRole("button", { name: /Criar Gabriela/ });
    expect(create.querySelector(".ac-btn__kbd")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Cancelar" })).toBeNull();
    await click(create);
    const input = state.calls.find((c) => c.method === "agents.create")?.args[1] as {
      name: string;
      instructions: string;
    };
    expect(input).toMatchObject({ name: "Gabriela", instructions: "Só perguntas." });
  });

  test("back from connecting an app on the provider's page, its AI and apps open as they were, the app on it", async () => {
    const state = withRightHand(personal());
    const draft = {
      name: "Gabi",
      what: "Monto o seu plano de estudos.",
      look: { color: "sky", eyes: "round", accessory: "none" },
      apps: {},
      skills: null,
      instructions: "Só perguntas, nunca respostas.",
    };
    sessionStorage.setItem(
      "agentes:new-agent",
      JSON.stringify({
        org: ORG_ID,
        at: Date.now(),
        channelId: null,
        sel: "gabi",
        drafts: { gabi: draft },
        pending: "notion",
      }),
    );
    window.history.replaceState(
      null,
      "",
      `/org/${ORG_ID}/c/${ENG_ID}?newAgent=resume&connected=notion&outcome=connected`,
    );
    await go(state);
    const dialog = newAgent();
    // The step it was connected from.
    expect(stepOf(dialog)).toBe("Passo 2 de 3 · IA e apps");
    const uses = within(dialog).getByRole("region", { name: "Vai usar" });
    expect(within(uses).getByRole("button", { name: /Notion/ }).textContent).toContain("Lê e escreve");
    // Its parameters leave the address, and nothing waits any more.
    expect(window.location.search).toBe("");
    expect(sessionStorage.getItem("agentes:new-agent")).toBeNull();
    await continueIn(dialog);
    expect((within(dialog).getByRole("textbox", { name: /^Como .+ trabalha$/ }) as HTMLTextAreaElement).value).toBe(
      "Só perguntas, nunca respostas.",
    );
    await click(within(dialog).getByRole("button", { name: "Voltar" }));
    await click(within(dialog).getByRole("button", { name: "Voltar" }));
    expect(within(dialog).getByRole("option", { name: /Gabi/ }).getAttribute("aria-selected")).toBe("true");
  });

  test("from scratch, the card asks what it will do and offers names that fit it (ADR 0164)", async () => {
    const state = withRightHand(personal());
    await go(state);
    const dialog = await openNewAgent();
    await click(within(dialog).getByRole("option", { name: /Novo agente/ }));
    // Beside its AI and apps it says who it is before it has a name.
    expect(dialog.querySelector(".nac-stage__bubble")?.textContent).toBe("Oi, sou o seu novo agente.");
    await continueIn(dialog);
    const create = within(dialog).getByRole("button", { name: /Criar agente/ }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    // Its words come first, the first field and the cursor there.
    const what = within(dialog).getByRole("textbox", { name: "O que faz" });
    expect(document.activeElement).toBe(what);
    expect(within(dialog).getAllByRole("textbox")[0]).toBe(what);
    await act(async () => fireEvent.change(what, { target: { value: "Cuidar da agenda do consultório" } }));
    await settle(2);
    // An agenda's names; one of them picked becomes its name.
    const idea = within(dialog).getByRole("button", { name: "Lia" });
    await click(idea);
    expect((within(dialog).getByRole("textbox", { name: "Nome" }) as HTMLInputElement).value).toBe("Lia");
    // No role of its starting point: one may be written, or none.
    expect((within(dialog).getByRole("textbox", { name: "Função" }) as HTMLTextAreaElement).value).toBe("");
    // What it does is the one text asked: how it works is a fold left closed, and what it does stands for it.
    const fold = dialog.querySelector("details.nac__fold") as HTMLDetailsElement;
    expect([fold.querySelector("summary")?.textContent, fold.open]).toEqual(["Como a Lia trabalha", false]);
    expect(dialog.querySelector(".nac__form")?.lastElementChild).toBe(fold);
    await click(within(dialog).getByRole("button", { name: /Criar Lia/ }));
    const input = state.calls.find((c) => c.method === "agents.create")?.args[1] as {
      role: string;
      instructions: string;
      setup: { role: null; hello?: string };
    };
    expect(input.role).toBe("");
    expect(input.instructions).toBe("Cuidar da agenda do consultório");
    expect(input.setup).toMatchObject({ role: null, hello: "Cuidar da agenda do consultório" });
  });

  test("from scratch, typing the name first does not lose focus to the description field (#362)", async () => {
    const state = withRightHand(personal());
    await go(state);
    const dialog = await openNewAgent();
    await click(within(dialog).getByRole("option", { name: /Novo agente/ }));
    await continueIn(dialog);
    const nameInput = within(dialog).getByRole("textbox", { name: "Nome" });
    nameInput.focus();
    expect(document.activeElement).toBe(nameInput);
    await act(async () => fireEvent.change(nameInput, { target: { value: "A" } }));
    await settle(2);
    expect(document.activeElement).toBe(nameInput);
  });

  test("the agents come first, under the inbox; channels are Conversas em grupo; with someone else in, people and #general show", async () => {
    await go(personal());
    expect(blocks()).toEqual(["tools", "agents", "channels", "people"]);
    const toggles = [...nav().querySelectorAll(".sidebar__section-toggle")].map((b) => b.textContent);
    expect(toggles).toContain("Conversas em grupo");
    expect(toggles).toContain("Mensagens diretas");
    expect(channelRows()).toContain("general");
  });

  test("alone: no people and no #general; the channels show while there is another one", async () => {
    await go(personal({ alone: true }));
    expect(blocks()).toEqual(["tools", "agents", "channels"]);
    expect(channelRows()).toEqual(["eng"]);
  });

  test("alone with only #general: Conversas em grupo holds one row, which creates the first", async () => {
    const state = personal({ alone: true });
    state.channels = state.channels.filter((c) => c.name === "general");
    await go(state, `dm/agent/${ADA_ID}`);
    expect(blocks()).toEqual(["tools", "agents", "channels"]);
    expect(channelRows()).toEqual([]);
    // The header's + carries the same name; it opens a menu, the row the dialog.
    const row = within(nav())
      .getAllByRole("button", { name: "Nova conversa em grupo" })
      .find((b) => b.classList.contains("sidebar__new-channel"));
    await click(row as Element);
    expect(screen().getByRole("dialog", { name: "Nova conversa em grupo" })).toBeTruthy();
  });

  test("with a group conversation in the list the row is gone: the header's + creates the next", async () => {
    await go(personal({ alone: true }));
    expect(channelRows()).toEqual(["eng"]);
    expect(nav().querySelector(".sidebar__new-channel")).toBeNull();
  });

  test("a group conversation's row is its agents' faces and its name, with no # (ADR 0159)", async () => {
    await go(personal({ alone: true }));
    const row = nav().querySelector('.sidebar__item[data-kind="channel"]') as HTMLElement;
    expect(row.classList.contains("sidebar__group-row")).toBe(true);
    expect(row.querySelector(".sidebar__channel-icon")).toBeNull();
    // #eng's two agents, Ada and Atlas, together in one portrait.
    expect(row.querySelector(".group-face")?.getAttribute("data-count")).toBe("2");
    expect(row.querySelectorAll(".group-face__cell .ac-avatar")).toHaveLength(2);
    // Its name, with no #, is what its tip says when cut.
    expect(row.querySelector(".sidebar__item-label")?.getAttribute("data-tip-whole")).toBe("eng");
  });

  test("the sidebar, header and cover keep all four faces when a fifth joins", async () => {
    await go(groupFaces(personal({ alone: true }), true));
    const row = (name: string) =>
      [...nav().querySelectorAll(".sidebar__group-row")].find(
        (item) => item.querySelector(".sidebar__item-label")?.textContent === name,
      );
    for (const [name, count] of [
      ["product", 2],
      ["design", 3],
      ["studio", 4],
    ] as const) {
      expect(row(name)?.querySelectorAll(".group-face__cell")).toHaveLength(count);
      expect(row(name)?.querySelector(".group-face__more")).toBeNull();
    }
    for (const where of [
      row("eng"),
      document.querySelector(".channel__header"),
      document.querySelector(".group-cover"),
    ]) {
      expect(where?.querySelectorAll(".group-face__cell")).toHaveLength(4);
      expect(where?.querySelector(".group-face__more")?.textContent).toBe("+1");
    }
  });

  test("its header is its face, its name and who is in it; a cover opens the conversation", async () => {
    await go(personal());
    const header = document.querySelector(".channel__header") as HTMLElement;
    expect(header.querySelector(".channel__title-hash")).toBeNull();
    expect(header.querySelectorAll(".dm-who .group-face__cell")).toHaveLength(2);
    expect(header.querySelector("h1")?.textContent).toBe("eng");
    expect(header.querySelector(".channel__topic--line")?.textContent).toBe("Você, João, Ada e Atlas");
    const cover = document.querySelector(".group-cover") as HTMLElement;
    expect(cover.querySelector(".group-cover__title")?.textContent).toBe("eng");
    expect(cover.querySelectorAll(".group-face__cell")).toHaveLength(2);
    // It has messages: no word on how to start.
    expect(cover.querySelector(".group-cover__hint")).toBeNull();
    expect(screen().getByRole("combobox", { name: "Mensagem para eng" })).toBeTruthy();
  });

  test("Nova conversa em grupo takes the name as written, its face beside it, made of who is picked", async () => {
    const state = personal({ alone: true });
    state.channels = state.channels.filter((c) => c.name === "general");
    await go(state, `dm/agent/${ADA_ID}`);
    const row = within(nav())
      .getAllByRole("button", { name: "Nova conversa em grupo" })
      .find((b) => b.classList.contains("sidebar__new-channel"));
    await click(row as Element);
    const dialog = screen().getByRole("dialog", { name: "Nova conversa em grupo" });
    const input = within(dialog).getByLabelText("Nome") as HTMLInputElement;
    await act(async () => fireEvent.change(input, { target: { value: "Viagem   pra Lisboa" } }));
    await settle(2);
    expect(input.value).toBe("Viagem pra Lisboa");
    expect(dialog.textContent).not.toContain("Letras minúsculas");
    // No one picked yet: an empty face; Ada picked, hers.
    expect(dialog.querySelector(".group-namerow .group-face--empty")).not.toBeNull();
    await click(within(dialog).getByRole("checkbox", { name: /Ada/ }));
    expect(dialog.querySelectorAll(".group-namerow .group-face__cell")).toHaveLength(1);
    await click(within(dialog).getByRole("button", { name: "Criar conversa" }));
    await settle(6);
    const made = state.calls.filter((c) => c.method === "chat.createChannel").map((c) => c.args[1]);
    expect(made).toEqual([{ name: "Viagem pra Lisboa", visibility: "public", members: [{ agentId: ADA_ID }] }]);
  });

  test("an empty group conversation's cover says how to start, in place of the empty state", async () => {
    const state = personal({ alone: true });
    state.messages = state.messages.filter((m) => m.channelId !== ENG_ID);
    await go(state);
    const cover = document.querySelector(".group-cover") as HTMLElement;
    expect(cover.querySelector(".group-cover__hint")?.textContent).toBe(
      "Mencione um agente com @ e ele entra na conversa.",
    );
    expect(document.querySelector(".channel__empty")).toBeNull();
  });

  test("a team's sidebar is its own (ADR 0260): the tool column, the workspace on top of the list, me at the column's foot", async () => {
    await go(seedState());
    expect(nav().querySelector(".sidebar__end")).toBeNull();
    expect(nav().querySelector(".sidebar__col")).not.toBeNull();
    expect(nav().querySelector(".sidebar__col > .sidebar__me-tile:last-child")).not.toBeNull();
    expect(nav().querySelector(".sidebar__bell")).toBeNull();
    expect(blocks()).toEqual(["tools", "channels", "people"]);
    cleanup();
    // A personal workspace keeps its own: no column.
    await go(personal());
    expect(nav().querySelector(".sidebar__col")).toBeNull();
  });
});
