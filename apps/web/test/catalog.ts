import { act, fireEvent, within } from "@testing-library/react";
import { screen, settle } from "./render";

/** Settings › Apps (what is connected), or a connection's page there: the region on screen. */
const appsRoot = () => document.querySelector(".store") as HTMLElement;

/**
 * "Open the app store" in Settings › Apps (the band over the list, or the empty state's button): the app store, a
 * dialog (ADR 0016, addendum of 2026-12-13). Returns its root, so `within(store)` reaches its search, sections and
 * lines.
 */
export async function openStore() {
  const browse = screen().getAllByRole("button", { name: "Abrir a loja de apps" })[0] as HTMLElement;
  await act(async () => fireEvent.click(browse));
  await settle(6);
  const store = document.querySelector(".app-store") as HTMLElement | null;
  if (!store) throw new Error("the app store did not open");
  return store;
}

/**
 * Searches the store: types into its search, which suggests as it is typed, and presses Enter, so the page shows every
 * service that matches, best first (ADR 0016 addendum of 2026-12-17). An empty query takes the search away.
 */
export async function searchStore(store: HTMLElement, query: string) {
  const box = storeSearch(store);
  await act(async () => fireEvent.change(box, { target: { value: query } }));
  if (query.trim()) await act(async () => fireEvent.keyDown(box, { key: "Enter" }));
  await settle(2);
}

/** The store's search field, on top of its categories. */
export const storeSearch = (store: HTMLElement) =>
  within(store).getByRole("combobox", { name: "Buscar apps" }) as HTMLInputElement;

/** A service's dialog in the store (its line or feature pressed), named by its title. */
export const service = (name: string) => {
  const box = document.querySelector(".store-dialog") as HTMLElement | null;
  // The title's words, after its mark (a monogram is letters too), without what it is beside them ("MCP", "Plugin").
  const title = box?.querySelector(".ac-dialog__title .cflow__title > :last-child");
  const words = title?.querySelector(".store-namerow > :first-child") ?? title;
  if (!box || words?.textContent !== name) throw new Error(`no dialog for ${name} on screen`);
  return box;
};

/** Opens a service's dialog from the store: searched for, then its line pressed. */
export async function openService(store: HTMLElement, name: string) {
  await searchStore(store, name);
  const line = [...store.querySelectorAll(".store-item__open")].find(
    (el) => el.querySelector(".store-item__text b")?.textContent === name,
  ) as HTMLElement | undefined;
  if (!line) throw new Error(`no line for ${name} in the store`);
  await act(async () => fireEvent.click(line));
  await settle(4);
  return service(name);
}

/**
 * Picks a service in the store (searched for, so any service is in reach): its line opens its dialog, whose Connect
 * closes it and starts the connect flow.
 */
export async function pick(store: HTMLElement, name: string) {
  const box = await openService(store, name);
  await act(async () => fireEvent.click(within(box).getByRole("button", { name: `Conectar ${name}` })));
  await settle(4);
}

/** The connections listed in Settings › Apps, by their names (what needs a person comes first). */
export const connectedNames = () =>
  [...document.querySelectorAll(".store-list .store-item--link .store-item__text b")].map((b) => b.textContent);

/** A connection's line in Settings › Apps (the first whose name is `name`). */
export const connectionLine = (name: string) => {
  const line = [...document.querySelectorAll(".store-item--link")].find(
    (li) => li.querySelector(".store-item__text b")?.textContent === name,
  ) as HTMLElement | undefined;
  if (!line) throw new Error(`no connection named ${name} listed`);
  return line;
};

/**
 * A service connection's dialog (who uses it, what they can do, its routine, its ⋯), on any of its pages: the newest
 * when one opened over another (Ajustar on a new account, over the dialog it was added from).
 */
export const connectorDialog = () => [...document.querySelectorAll<HTMLElement>(".conn-dialog")].at(-1) ?? null;

/**
 * Opens a connection from its line in Settings › Apps. A service's opens its dialog over the list (who uses it,
 * what they can do, its routine, its ⋯), which is returned; a mailbox's, a database's or this server's GitHub app's
 * opens its page, returned instead.
 */
export async function openConnection(name: string) {
  const open = connectionLine(name).querySelector(".store-item__open") as HTMLElement;
  await act(async () => fireEvent.click(open));
  await settle(4);
  return connectorDialog() ?? (appsRoot().querySelector(".store-page") as HTMLElement);
}

/**
 * Back to the list: a service's dialog (in the store, or a connection's) closes with its ×; "Apps" over a
 * connection's page goes back.
 */
export async function backToList() {
  const box = connectorDialog() ?? (document.querySelector(".store-dialog") as HTMLElement | null);
  const back = box
    ? within(box).getAllByRole("button", { name: "Fechar" }).at(-1)
    : within(appsRoot()).getByRole("button", { name: "Aplicativos" });
  await act(async () => fireEvent.click(back as HTMLElement));
  await settle(4);
}

/**
 * The dialogs open now, by title ("store" for the app store itself): words, so a failed comparison prints names, never
 * the page's nodes.
 */
export const openDialogs = () =>
  screen()
    .queryAllByRole("dialog")
    .map((d) =>
      d.classList.contains("app-store") ? "store" : (d.querySelector(".ac-dialog__title")?.textContent ?? "dialog"),
    );

/** Opens the menu of a ⋯, given by its name or itself, from the keyboard, as Radix menus open in a test. */
export async function openMenu(of: string | HTMLElement, root: HTMLElement = document.body) {
  const button = typeof of === "string" ? within(root).getByRole("button", { name: of }) : of;
  button.focus();
  await act(async () => {
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.keyUp(button, { key: "Enter" });
  });
  await settle(2);
  return screen().getByRole("menu");
}

/** A connection's ⋯ in its dialog: its menu (Reconnect, Rename, another account, Disconnect…). */
export async function rowMenu(name: string) {
  await openConnection(name);
  return openMenu(`Mais ações de ${name}`);
}

/** The toasts on screen, newest last, by their words (title and detail run together). */
export const toasts = () => [...document.querySelectorAll(".ac-toast")].map((el) => el.textContent ?? "");

/** Presses an action ("Ajustar", "Desfazer") on the newest toast that has it. */
export async function toastAction(label: string) {
  const button = [...document.querySelectorAll<HTMLElement>(".ac-toast .ac-toast__acts button")]
    .reverse()
    .find((b) => b.textContent === label);
  if (!button) throw new Error(`no toast with ${label}`);
  await act(async () => fireEvent.click(button));
  await settle(6);
}

/** Opens a row of a connection's dialog by its title ("Quem usa", "O que podem fazer"): the page it leads to. */
export async function openRow(title: string) {
  const dialog = connectorDialog();
  const row = [...(dialog?.querySelectorAll<HTMLElement>("button.ac-setrow") ?? [])].find(
    (b) => b.querySelector(".ac-setrow__title")?.textContent === title,
  );
  if (!row) throw new Error(`no row ${title} in the connection's dialog`);
  await act(async () => fireEvent.click(row));
  await settle(6);
  return connectorDialog() as HTMLElement;
}

/** Back from a page of a connection's dialog to its rows. */
export async function backToRows() {
  await act(async () =>
    fireEvent.click(within(connectorDialog() as HTMLElement).getByRole("button", { name: "Voltar" })),
  );
  await settle(4);
}

/** The groups the tools page shows, in order: each level's words, how many, and its tools by name. */
export const shownToolGroups = () =>
  [...(connectorDialog()?.querySelectorAll(".conn-tools__group") ?? [])].map((group) => {
    const head = group.querySelector(".conn-tools__head") as HTMLElement;
    const count = head.querySelector(".conn-tools__n")?.textContent ?? "";
    return {
      level: (head.textContent ?? "").slice(0, -count.length || undefined),
      count: Number(count),
      tools: [...group.querySelectorAll(".conn-tool__name")].map((n) => n.textContent),
    };
  });

/** A tool's menu on the tools page (its name pressed, as a keyboard opens it): its uses, one checked. */
export async function toolMenu(tool: string) {
  const button = connectorDialog()?.querySelector<HTMLElement>(`button[data-tool="${tool}"]`);
  if (!button) throw new Error(`no menu for ${tool}`);
  button.focus();
  await act(async () => {
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.keyUp(button, { key: "Enter" });
  });
  await settle(2);
  return screen().getByRole("menu");
}

/** Picks a tool's use in its menu ("Usa sozinho", "Pede aprovação", "Desligada"): it saves at once. */
export async function setUse(tool: string, use: string) {
  const menu = await toolMenu(tool);
  await act(async () => fireEvent.click(within(menu).getByRole("menuitemradio", { name: use })));
  await settle(6);
}

/** An agent's check by its id: in "Escolher agentes", or on "Quem usa" when one agent is all there is. */
export const whoCheck = (id: string) => document.getElementById(`conn-who-${id}`) as HTMLElement;

/** The choices on "Quem usa" ("Todos os agentes", "Agentes específicos"), each with whether it is on. */
const whoGroup = () =>
  within([...document.querySelectorAll<HTMLElement>(".conn-dialog")].at(-1) as HTMLElement).getByRole("radiogroup", {
    name: "Quem usa",
  });
export const whoChoices = () =>
  within(whoGroup())
    .getAllByRole("radio")
    .map((r) => [r.querySelector(".ac-optrow__title")?.textContent, r.getAttribute("aria-checked")]);
/** One choice on "Quem usa", by its title. */
export const whoChoice = (title: string) =>
  within(whoGroup())
    .getAllByRole("radio")
    .find((r) => r.querySelector(".ac-optrow__title")?.textContent === title) as HTMLElement;
/** The agents listed under "Agentes específicos": name and line (the level at the row's end apart). */
export const whoChosen = () =>
  [...document.querySelectorAll(".conn-dialog .conn-who__agent")].map((row) => row.textContent);
/** Connecting's last step, who uses it, while it shows. */
export const connectedWho = () => document.querySelector<HTMLElement>(".conn-connected");
/** "Pronto" on connecting's last step: who uses it stays as it is shown. */
export async function finishWho() {
  const step = connectedWho();
  if (!step) throw new Error("connecting didn't ask who uses it");
  await act(async () => fireEvent.click(within(step).getByRole("button", { name: "Pronto" })));
  await settle(4);
}
/** Connecting's last step with every agent checked, then "Pronto". */
export async function finishWithEveryone() {
  const step = connectedWho();
  if (!step) throw new Error("connecting didn't ask who uses it");
  await act(async () => fireEvent.click(within(step).getByRole("checkbox", { name: "Selecionar todos" })));
  await settle(4);
  await finishWho();
}
/** "Escolher agentes", over the connection's dialog, when it is open. */
export const pickDialog = () => document.querySelector<HTMLElement>(".conn-pick");
/** Opens "Escolher agentes": its button under "Agentes específicos", or that choice when every agent has it. */
export async function openPick() {
  const dialog = [...document.querySelectorAll<HTMLElement>(".conn-dialog")].at(-1) as HTMLElement;
  const button = within(dialog).queryByRole("button", { name: "Escolher agentes" });
  await act(async () => fireEvent.click(button ?? whoChoice("Agentes específicos")));
  await settle(4);
  return pickDialog() as HTMLElement;
}
/** Picks an agent's level ("Ler", "Ler e escrever") in the menu at the end of its row: it saves at once. */
export async function setLevel(agent: string, level: string, where: HTMLElement) {
  const button = within(where).getByRole("button", { name: new RegExp(`^Acesso de ${agent}: `) });
  button.focus();
  await act(async () => {
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.keyUp(button, { key: "Enter" });
  });
  await settle(2);
  await act(async () =>
    fireEvent.click(within(screen().getByRole("menu")).getByRole("menuitemradio", { name: level })),
  );
  await settle(6);
}
/** An agent's level at the end of its row, in words. */
export const levelShown = (agent: string, where: HTMLElement) =>
  within(where).queryByRole("button", { name: new RegExp(`^Acesso de ${agent}: `) })?.textContent ?? null;
/** "Pronto" in "Escolher agentes". */
export async function pickDone() {
  await act(async () => fireEvent.click(within(pickDialog() as HTMLElement).getByRole("button", { name: "Pronto" })));
  await settle(4);
}
