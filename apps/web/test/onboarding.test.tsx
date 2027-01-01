import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { setupDom } from "@agenteschat/ui/testing/dom";

setupDom();

import type {
  ApiClient,
  Connection,
  DirectMessage,
  FirstAgentAdoptInput,
  FirstAgentOption,
  FirstAgents,
  MailAccount,
} from "@agenteschat/client";
import { ApiError, keys } from "@agenteschat/client";
import { CUSTOM_LOOK, FIRST_AREAS, type FirstArea } from "@agenteschat/client/lib/first-areas";
import { cardName } from "@agenteschat/client/lib/import/flow";
import type { OnboardingStepId } from "@agenteschat/client/lib/onboarding";
import { isRightHand } from "@agenteschat/client/lib/right-hand";
import { browserTimezone } from "@agenteschat/client/lib/routines";
import { PHONE_QUERY } from "@agenteschat/ui";
import { focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, within } from "@testing-library/react";
import { fileSaver } from "@/components/artifacts/fileSaver";
import { CARD_MARK } from "@/lib/import-marks";
import { setNavigateAway } from "@/lib/navigate";
import { teamPhoto } from "@/pages/onboarding/team-photo";
import { toasts } from "./catalog";
import {
  ATLAS_ID,
  createFakeApi,
  type FakeState,
  fakeMailOf,
  GENERAL_ID,
  LODI_ID,
  ORG_ID,
  seedState,
  withRightHand,
} from "./fake-api";
import { MAIL_PROVIDERS } from "./fakes/mail";
import { renderApp, screen, settle, showIn } from "./render";

/*
 * The onboarding (ADR 0162, amended by ADR 0264's addendum of 2026-11-27): what the workspace is for first (ADR 0159);
 * "For me" makes it at once, "For my team" names it first (the work e-mail's name to start with, a logo, the zone) and
 * Continue there makes it. Then one box at a time on the page's sky, each step read from the workspace's own data: the
 * work its first agent does (flat rows, one tap), meeting that agent and connecting the apps it works in (each bringing
 * its routine, ADR 0242), the plan where the workspace waits for its first one (ADR 0079), the AI the person already
 * pays for (shown once, even where the agents already think), and the team's photo with the first delivery on its way,
 * whose button opens the person's DM with the agent on the welcome wizard alone (ADR 0160). "Not now" on the plan asks
 * first, then skips the AI step: the photo with the plan still to sign, into the right hand's DM.
 */

const realFetch = globalThis.fetch;
const realDraw = teamPhoto.draw;
const realSave = fileSaver.save;
const realObjectUrl = URL.createObjectURL;
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  globalThis.fetch = realFetch;
  teamPhoto.draw = realDraw;
  fileSaver.save = realSave;
  URL.createObjectURL = realObjectUrl;
  focusManager.setFocused(undefined);
});

const button = (name: string | RegExp) => screen().getByRole("button", { name });
const answer = (name: RegExp) => screen().getByRole("radio", { name });
/** An answer's title and its line, as the row beside its radio shows them. */
const answerText = (name: RegExp) => answer(name).closest(".onb-pick__item")?.textContent ?? "";
const click = async (el: Element, rounds = 10) => {
  await act(async () => fireEvent.click(el));
  await settle(rounds);
};
const type = async (label: string, value: string) => {
  await act(async () => fireEvent.change(screen().getByLabelText(label), { target: { value } }));
};
const calls = (state: FakeState, method: string) => state.calls.filter((c) => c.method === method);
const heading = () => document.querySelector(".onbx__title")?.textContent;
const eyebrow = () => document.querySelector(".onbx__eyebrow")?.textContent;
const lead = () => document.querySelector(".onbx__lead")?.textContent;
const box = () => document.querySelector(".onbx") as HTMLElement;
/** The box's footer: its quiet note (or the way back), and its buttons. */
const footNote = () => box().querySelector(".ac-dialog__foot-note")?.textContent;
const footActs = () =>
  [...(box().querySelector(".ac-dialog__foot-acts")?.querySelectorAll("button") ?? [])].map((b) => b.textContent);
/** The geometry capture, where CI runs one (`check:geometry`). */
const snapshot = () => (globalThis as { geometrySnapshot?: () => void }).geometrySnapshot?.();

const PURPOSE = "Para que você vai usar o agentes.chat?";
const NAME = "Como se chama o seu workspace?";
const AREAS = "O que o seu primeiro agente vai fazer?";
const AI = "Agora, a IA que você já assina";
const OTHER = "Crie o seu agente";
const TEAM_PHOTO = "Boas-vindas ao time da Acme";
const GREETING = "Oi, eu sou o Lodi. Monto o time com você.";

/** The work step's rows: each one's title and its line. */
const areaRows = () =>
  [...document.querySelectorAll(".onb-areas__list > .ac-optrow")].map((row) => ({
    title: row.querySelector(".ac-optrow__title")?.textContent,
    line: row.querySelector(".ac-optrow__desc")?.textContent,
  }));
const area = (title: string) =>
  within(document.querySelector(".onb-areas__list") as HTMLElement).getByRole("button", { name: title });
/** The agent step's app rows: the app, and what ends its row (Connect, or Connected with its account and time). */
const appRows = () =>
  [...box().querySelectorAll(".onb-rows > .onb-row")].map((row) => ({
    name: row.querySelector(".onb-row__name")?.textContent,
    end: row.querySelector(".onb-ok")?.textContent ?? row.querySelector("button")?.textContent,
    sub: row.querySelector(".onb-row__sub")?.textContent ?? null,
  }));
const continueOff = () => (button(/^Continuar/) as HTMLButtonElement).disabled;
/** The agent step's "Search apps", past the apps listed: the app's picker over the catalog. */
const findApps = () => button(/^Buscar apps/) as HTMLButtonElement;
/** How many app marks lead "Search apps". */
const findMarks = () => findApps().querySelectorAll(".onb-marks__plate").length;
/** Which apps' marks lead "Search apps", by their catalog mark's file (read under a dialog too). */
const findMarkApps = () =>
  [...box().querySelectorAll(".onb-find .onb-marks__plate")].map(
    (p) => p.innerHTML.match(/connectors\/([a-z-]+)\.svg/)?.[1],
  );
/** The photo's list: each row's words, done or not, and whether it shows the working sign. */
const photoRows = () =>
  [...box().querySelectorAll(".onb-next__row")].map((li) => ({
    text: li.textContent,
    done: li.hasAttribute("data-done"),
    working: li.querySelector(".ac-pixspin") !== null,
  }));

/** A new workspace's zone and the person's own in it: this browser's, sent with the workspace. */
const zones = () => {
  const zone = browserTimezone();
  return { timezone: zone ?? "UTC", ...(zone ? { memberTimezone: zone } : {}) };
};

/** One agent the person's AI proposed, as the server keeps it (ADR 0264). */
const option = (name: string, role: string, color: string): FirstAgentOption => ({
  name,
  handle: name.toLowerCase(),
  role,
  why: `${name} tira de você o que mais se repete.`,
  tasks: [`${role}: toda segunda, 8:00, lista o que atrasou`, "Rascunha as mensagens para o seu ok"],
  apps: [{ key: "gmail", label: "Gmail" }],
  routine: null,
  today: ["Lista quem está atrasado"],
  instructions: `Você é ${name}.`,
  appearance: { color, eyes: "happy", accessory: "none" },
});
/** What the person's AI sent: up to three agents, the task that repeats the most first. */
const proposal = (): FirstAgents => ({
  id: "fa-1",
  about: "A Acme vende assinaturas para clínicas e cobra todo mês.",
  source: "mcp",
  options: [option("Caio", "Cobrança", "amber"), option("Nina", "Agenda", "teal")],
  picked: null,
  agentId: null,
  createdAt: new Date().toISOString(),
});

/** The roles the works' agents are made with, in Portuguese (`onboarding.areas.list.<area>.role`). */
const ROLE: Partial<Record<FirstArea, string>> = {
  support: "Atendimento",
  finance: "Financeiro",
  marketing: "Marketing",
  tech: "Tecnologia",
  life: "Vida em ordem",
  freelance: "Trabalho",
};
const agentIdOf = (a: FirstArea) => `agent-${a}`;

/** The agent the work step made for `a` (as `firstAgents.start` does), its first delivery kept, not armed yet. */
const madeFor = (state: FakeState, a: FirstArea) => {
  const def = FIRST_AREAS[a];
  state.agents.push({
    id: agentIdOf(a),
    name: def.name,
    handle: def.name.toLowerCase(),
    role: ROLE[a] ?? "",
    instructions: "",
    model: "auto",
    ownerUserId: "u-walter",
    hasCredential: false,
    monthlyBudgetUsd: null,
    createdAt: new Date().toISOString(),
    appearance: def.look,
  });
  state.firstDelivery = {
    agentId: agentIdOf(a),
    area: a,
    task: "",
    armedAt: null,
    firedAt: null,
    runId: null,
    rest: null,
  };
  return state;
};

/** Someone signed up with no workspace yet; `cloud`: the server bills, and a new workspace waits for its plan. */
const newcomer = (cloud: boolean, user: { email?: string; name?: string } = {}) => {
  const state = seedState({ agents: [] });
  if (state.me) {
    state.me.organizations = [];
    state.me.user = { ...state.me.user, ...user };
  }
  if (cloud) {
    state.authConfig = { billingUrl: "https://billing.example.com" };
    state.newWorkspaceStanding = { state: "hold", reason: "payment" };
  }
  return state;
};
/**
 * Acme being set up already, at whatever its data says; `step`: the furthest one the server keeps; `held`: on
 * agentes.chat Cloud, waiting for its first plan; `billing`: on agentes.chat Cloud, its plan paid; `area`: its first
 * agent made for that work.
 */
const settingUp = (
  opts: { held?: boolean; billing?: boolean; step?: OnboardingStepId; personal?: boolean; area?: FirstArea } = {},
) => {
  // A new workspace: its right hand alone, no app connected yet.
  const state = withRightHand(seedState({ agents: [], connections: [] }));
  if (state.me)
    state.me.organizations = [
      {
        id: ORG_ID,
        name: opts.personal ? "Walter" : "Acme",
        role: "owner",
        ...(opts.personal ? { mode: "personal" as const } : {}),
        onboarding: { step: opts.step ?? "context", generalChannelId: GENERAL_ID },
        ...(opts.held ? { standing: { state: "hold" as const, reason: "payment" } } : {}),
      },
    ];
  if (opts.held || opts.billing) state.authConfig = { billingUrl: "https://billing.example.com" };
  if (opts.area) madeFor(state, opts.area);
  return state;
};
/**
 * The billing service: its public plan list (`null`: it can't be read), and what it takes off for the workspace
 * (`offer`, at `/offer.json`, answered with `offerStatus`). Returns what the browser asked it, and with which cookies.
 */
const plans = (list: unknown | null, offer: unknown = null, offerStatus = 200, choice?: unknown) => {
  const asked: { url: string; credentials: RequestCredentials | undefined }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    asked.push({ url, credentials: init?.credentials });
    const asksOffer = url.includes("/offer.json");
    const body = asksOffer ? { offer, ...(choice ? { choice } : {}) } : list;
    return body === null
      ? new Response("", { status: 404 })
      : new Response(JSON.stringify(body), {
          status: asksOffer ? offerStatus : 200,
          headers: { "content-type": "application/json" },
        });
  }) as unknown as typeof fetch;
  return asked;
};
const PLANS = {
  recommended: "team",
  recommendedAlone: "personal",
  plans: [
    { key: "personal", name: "Pessoal", price: "$29", period: "month" },
    { key: "team", name: "Equipe", price: "$49", period: "month", people: 10 },
  ],
};

/**
 * No agent has an AI yet, whoever is made later (the fake's own answer is every agent ready): the AI step asks for
 * one.
 */
const noAiYet = (state: FakeState) => {
  Object.defineProperty(state, "aiStatus", {
    configurable: true,
    get: () => ({ any: false, agents: state.agents.map((a) => ({ agentId: a.id, state: "no_ai" as const })) }),
  });
  return state;
};
/** One app connected in the workspace, as Settings lists it. */
const connection = (connector: string, account: string): Connection =>
  ({
    id: `conn-${connector}`,
    connector,
    label: connector,
    serverUrl: `https://mcp.${connector}.example/`,
    authType: "oauth",
    accountLabel: account,
    tokenExpiresAt: null,
    createdAt: new Date().toISOString(),
    revokedAt: null,
  }) as Connection;

type Rendered = Awaited<ReturnType<typeof renderApp>>;
/** Where the onboarding sends the person, with the arrival it asks for (the workspace drops it from the address). */
const landings = (router: Rendered["router"]) => {
  const seen: { path: string; arrival: string | undefined }[] = [];
  router.subscribe("onBeforeNavigate", (e) => {
    // Against the last path seen, not `pathChanged`: the router's resolved location can lag behind a navigation that
    // only drops the arrival from the address.
    if (e.toLocation.pathname === (seen.at(-1)?.path ?? e.fromLocation?.pathname)) return;
    const arrival = (e.toLocation.search as Record<string, unknown>).arrival;
    seen.push({ path: e.toLocation.pathname, arrival: arrival === undefined ? undefined : String(arrival) });
  });
  return seen;
};
const open = async (state: FakeState, path = "/onboarding", rounds = 14) => {
  const r = await renderApp(path, { api: createFakeApi(state) });
  const landed = landings(r.router);
  await settle(rounds);
  return { ...r, landed };
};
/** The tab comes back: `/me` and the step's reads are asked again. */
const refocus = async () => {
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  await settle(16);
};

describe("what the workspace is for, first (ADR 0159)", () => {
  test("where the law asks first, product analytics is a question, and its answer is kept", async () => {
    const state = newcomer(false);
    state.authConfig = {
      ...state.authConfig,
      analytics: { cookiePrefix: "pa_", cookieDomain: null, asks: true },
      privacyUrl: "https://example.com/privacy",
    };
    if (state.me) Object.assign(state.me.user, { productAnalytics: false, productAnalyticsAsk: true });
    await open(state, "/onboarding", 10);
    const note = () => document.querySelector(".onb-usage")?.textContent;
    expect(note()).toBe(
      "Para melhorar o app, podemos registrar como você o usa, junto com o seu e-\u2060mail? Política de privacidadePermitirNão permitir",
    );
    await click(button("Não permitir"));
    expect(note()).toBe("Registro de uso desativado. · Ativar");
    await click(button("Ativar"));
    expect(note()).toContain("registramos como você o usa");
    expect(calls(state, "account.setProductAnalytics").map((c) => c.args[0])).toEqual([false, true]);
  });

  test("two answers that say what each view is, a note that it can change, step 1 of 5 on agentes.chat Cloud (of 4 for me)", async () => {
    await open(newcomer(true), "/onboarding", 10);
    expect(heading()).toBe(PURPOSE);
    // A team is the answer to start with: its name step counts.
    expect(eyebrow()).toBe("Passo 1 de 5");
    expect(answerText(/^Para mim(?!ha)/)).toContain("Uma visão mais simples, com todos os recursos.");
    expect(answerText(/Para meu time/)).toContain("A visão completa, com canais e pessoas.");
    // No reassurance beside Continue.
    expect(footNote()).toBe("");
    // The right hand stands on the box, quiet: it speaks in its own conversation, later.
    expect(document.querySelector(".onbw__say")).toBeNull();
    // Nobody to go back to: no way out in the top bar.
    expect(document.querySelector(".onbw__top a")).toBeNull();
    // "For me" has no name step.
    await click(answer(/^Para mim(?!ha)/), 4);
    expect(eyebrow()).toBe("Passo 1 de 4");
  });

  test("self-hosted, with no plan: four steps for a team, three for me", async () => {
    await open(newcomer(false), "/onboarding", 10);
    expect(eyebrow()).toBe("Passo 1 de 4");
    await click(button(/^Continuar/), 8);
    expect(heading()).toBe(NAME);
    expect(eyebrow()).toBe("Passo 2 de 4");
    await click(button(/^Continuar/), 16);
    expect(heading()).toBe(AREAS);
    expect(eyebrow()).toBe("Passo 3 de 4");
    cleanup();

    await open(newcomer(false), "/onboarding", 10);
    await click(answer(/^Para mim(?!ha)/), 4);
    expect(eyebrow()).toBe("Passo 1 de 3");
    await click(button(/^Continuar/), 16);
    expect(heading()).toBe(AREAS);
    expect(eyebrow()).toBe("Passo 2 de 3");
  });

  test("Enter on an answer presses the step's button, and the focus goes to the new step's title", async () => {
    const state = newcomer(false);
    await open(state, "/onboarding", 10);
    const team = answer(/Para meu time/);
    team.focus();
    await act(async () => fireEvent.keyDown(team, { key: "Enter" }));
    await settle(8);
    expect(heading()).toBe(NAME);
    expect(document.activeElement?.classList.contains("onbx__title")).toBe(true);
    expect(document.activeElement?.textContent).toBe(NAME);
    // Enter in the name presses Continue, which makes the workspace.
    const name = screen().getByLabelText("Nome");
    name.focus();
    await act(async () => fireEvent.keyDown(name, { key: "Enter" }));
    await settle(16);
    expect(calls(state, "orgs.create")).toHaveLength(1);
    expect(heading()).toBe(AREAS);
    expect(document.activeElement?.classList.contains("onbx__title")).toBe(true);
    expect(document.activeElement?.textContent).toBe(AREAS);
  });
});

describe("a team's workspace named before it exists (ADR 0162)", () => {
  const nameField = () => screen().getByLabelText("Nome") as HTMLInputElement;

  test("For my team: its name from the work e-mail, the zone, step 2 of 5; Back to the question, nothing made", async () => {
    const state = newcomer(true);
    await open(state, "/onboarding", 10);
    await click(answer(/Para meu time/), 4);
    await click(button(/^Continuar/), 8);
    expect(heading()).toBe(NAME);
    expect(eyebrow()).toBe("Passo 2 de 5");
    expect(lead()).toBeUndefined();
    expect(nameField().value).toBe("Acme");
    expect(nameField().getAttribute("spellcheck")).toBe("false");
    // No logo yet: the name's letter, and the way to pick one.
    expect(button("Escolher o logo").textContent).toBe("A");
    expect(document.querySelector(".onb__zone")?.textContent).toMatch(/^Fuso horário: .+ · Trocar$/);
    expect(calls(state, "orgs.create")).toEqual([]);
    // An empty name makes nothing.
    await type("Nome", "  ");
    expect(continueOff()).toBe(true);
    await type("Nome", "Acme Clínicas");
    expect(continueOff()).toBe(false);

    // Back: the question again, the name typed kept for the way forward.
    await click(button("Voltar"), 4);
    expect(heading()).toBe(PURPOSE);
    expect(eyebrow()).toBe("Passo 1 de 5");
    await click(button(/^Continuar/), 8);
    expect(nameField().value).toBe("Acme Clínicas");
    expect(calls(state, "orgs.create")).toEqual([]);
  });

  test("Continue makes it with the name typed, the zone picked and both zones; the logo picked goes up once it exists", async () => {
    const state = newcomer(true);
    await open(state, "/onboarding", 10);
    await click(answer(/Para meu time/), 4);
    await click(button(/^Continuar/), 8);
    await type("Nome", "Acme Clínicas");

    // Another zone: "change" opens the selector in place.
    await click(button("Trocar"), 4);
    const zoneBox = screen().getByRole("combobox", { name: "Fuso horário" });
    await click(zoneBox, 2);
    const search = screen().getByRole("combobox", { name: "Buscar fuso" });
    await act(async () => fireEvent.change(search, { target: { value: "lisboa" } }));
    await act(async () => fireEvent.keyDown(search, { key: "Enter" }));
    await settle(2);
    expect(screen().getByRole("combobox", { name: "Fuso horário" }).textContent).toContain("Lisboa");

    // The logo: cropped in its dialog, kept here until the workspace exists.
    await click(button("Escolher o logo"), 4);
    const dialog = screen().getByRole("dialog", { name: "Logo do workspace" });
    await act(async () =>
      fireEvent.change(within(dialog).getByLabelText("Escolher imagem"), {
        target: { files: [new File(["png-bytes"], "logo.png", { type: "image/png" })] },
      }),
    );
    await settle(3);
    await click(within(dialog).getByRole("button", { name: "Salvar" }), 8);
    expect(screen().queryByRole("dialog")).toBeNull();
    expect(button("Trocar o logo").querySelector("img")?.getAttribute("src")).toStartWith("data:image/png;base64,");
    expect(calls(state, "orgs.setLogo")).toEqual([]);

    await click(button(/^Continuar/), 20);
    const zone = browserTimezone();
    expect(calls(state, "orgs.create").map((c) => c.args[0])).toEqual([
      { name: "Acme Clínicas", timezone: "Europe/Lisbon", ...(zone ? { memberTimezone: zone } : {}) },
    ]);
    const made = state.me?.organizations.find((o) => o.name === "Acme Clínicas")?.id;
    expect(calls(state, "orgs.setLogo").map((c) => c.args)).toEqual([[made, { contentType: "image/png" }]]);
    expect(state.calls.map((c) => c.method).filter((m) => m === "orgs.create" || m === "orgs.setLogo")).toEqual([
      "orgs.create",
      "orgs.setLogo",
    ]);
    expect(heading()).toBe(AREAS);
    expect(eyebrow()).toBe("Passo 3 de 5");
    // Nothing is finished.
    expect(calls(state, "orgs.saveOnboarding")).toEqual([]);
  });

  test("the e-mail's own name, untouched: the workspace made with it and both zones, no logo sent", async () => {
    const state = newcomer(true);
    await open(state, "/onboarding", 10);
    await click(answer(/Para meu time/), 4);
    await click(button(/^Continuar/), 8);
    await click(button(/^Continuar/), 16);
    expect(calls(state, "orgs.create").map((c) => c.args[0])).toEqual([{ name: "Acme", ...zones() }]);
    expect(calls(state, "orgs.setLogo")).toEqual([]);
    expect(heading()).toBe(AREAS);
  });

  test("a webmail address names a team's workspace after the person; For me always does, with no name step", async () => {
    const webmail = newcomer(false, { email: "ana.souza@gmail.com", name: "Ana Souza" });
    await open(webmail, "/onboarding", 10);
    await click(answer(/Para meu time/), 4);
    await click(button(/^Continuar/), 8);
    expect(nameField().value).toBe("Ana");
    await click(button(/^Continuar/), 16);
    expect(calls(webmail, "orgs.create")[0]?.args[0]).toMatchObject({ name: "Ana" });
    cleanup();

    const mine = newcomer(false);
    await open(mine, "/onboarding", 10);
    // "For me", not "For my team", whose words start the same in Portuguese.
    await click(answer(/^Para mim(?!ha)/), 4);
    await click(button(/^Continuar/), 16);
    expect(calls(mine, "orgs.create")[0]?.args[0]).toEqual({ name: "Walter", mode: "personal", ...zones() });
    expect(heading()).toBe(AREAS);
  });
});

describe("the work its first agent does (ADR 0264)", () => {
  test("Ask your AI first, one button led by five marks; then a team's six works as flat rows, each with its line and its apps' marks; Other last", async () => {
    await open(settingUp());
    expect(heading()).toBe(AREAS);
    expect(lead()).toBe("Escolha um trabalho. Depois, você cria outros agentes.");
    expect(document.querySelector(".onb-areas__list.ac-optlinks--flat")).not.toBeNull();
    // The marks are the apps this catalog lists (here: the mailbox, Stripe, GitHub, Sentry, Linear, Notion, Drive).
    expect(areaRows()).toEqual([
      { title: "Atendimento", line: "Responde e-mails e chamados de clientes" },
      { title: "Vendas", line: "Segue contatos novos e negócios parados" },
      { title: "Financeiro", line: "Avisa de pagamentos com problema" },
      { title: "Marketing", line: "Acha o que falam da empresa e ideias de conteúdo" },
      { title: "O meu dia", line: "E-mails, reuniões e tarefas de hoje" },
      { title: "Tecnologia", line: "Acha PRs esperando revisão e erros novos" },
      { title: "Outro", line: "Crie o seu agente e escolha os apps" },
    ]);
    // Each row's bare icon in its own column, no tile around it.
    expect(document.querySelectorAll(".onb-areas__list .ac-optrow__lead")).toHaveLength(7);
    // Over the list, the first thing in the answer: one button, its title and line, the chevron at its end.
    const ask = button("Pedir à sua IA");
    expect(box().querySelector(".onb-areas")?.firstElementChild).toBe(ask);
    expect(ask.querySelector(".onb-start__line")?.textContent).toBe(
      "A sua IA sugere o primeiro agente. Ou traga agentes de outro app.",
    );
    expect(document.getElementById(ask.getAttribute("aria-describedby") ?? "")).toBe(
      ask.querySelector(".onb-start__line"),
    );
    expect(ask.lastElementChild?.matches(".onb-start__go")).toBe(true);
    // Led by five marks on their plates: the three AI makers, then two agent apps the import brings from.
    const plates = [...ask.querySelectorAll(".onb-start__marks > .onb-start__plate")];
    expect(
      plates.map(
        (p) => p.querySelector(".ac-brand")?.getAttribute("data-mark") ?? p.querySelector("img")?.getAttribute("src"),
      ),
    ).toEqual(["claude", "openai", "gemini", CARD_MARK["grok-bot"].icon, CARD_MARK.openbotrun.icon]);
    // The marks on a line of their own, over the words; then the sign-in's "or" before the works.
    expect(ask.firstElementChild?.matches(".onb-start__marks")).toBe(true);
    const or = ask.nextElementSibling as HTMLElement;
    expect(or.matches(".auth__or.onb-or")).toBe(true);
    expect(or.textContent).toBe("ou");
    expect(or.nextElementSibling?.matches(".onb-areas__list")).toBe(true);
    // Nothing else on the step points to the other ways in: no second button, nothing pinned under the list.
    expect(screen().queryByRole("button", { name: /Trazer de outro app/ })).toBeNull();
    expect(box().querySelector(".onb-other, .onbx__pinned")).toBeNull();
    // The faces on the cover are the works' agents, never the right hand; each tile knows how far what its face wears
    // rises over it, so a tall hat clears the box's edge.
    expect(box().querySelector(".onb-wall [data-accessory='headset']")).toBeNull();
    const faceTiles = [...box().querySelectorAll<HTMLElement>(".onb-wall__tile--agent")];
    expect(faceTiles.length).toBeGreaterThan(0);
    expect(faceTiles.every((tile) => tile.style.getPropertyValue("--reach") !== "")).toBe(true);
    // A catalog with fewer marks than a row holds fills one row: never a face alone on a row under it.
    const wallRows = [...box().querySelectorAll(".onb-wall__row")];
    expect(wallRows.every((row) => row.querySelector(".onb-wall__tile:not(.onb-wall__tile--agent)"))).toBe(true);
    // One tap goes on: no button of the step's own.
    expect(footActs()).toEqual([]);
  });

  test("a personal workspace's own works, its footer with the person's name", async () => {
    await open(settingUp({ personal: true }));
    expect(areaRows().map((r) => r.title)).toEqual([
      "Vida em ordem",
      "Trabalho por conta própria",
      "Estudos e ideias",
      "Viagens",
      "Casa",
      "Saúde",
      "Outro",
    ]);
  });

  test("one tap makes the work's agent and goes on to it; back, another work takes its place; the same one makes none", async () => {
    const state = settingUp();
    await open(state);
    await click(area("Atendimento"), 20);
    expect(calls(state, "firstAgents.start").map((c) => c.args)).toEqual([
      [
        ORG_ID,
        {
          area: "support",
          name: "Iara",
          role: "Atendimento",
          instructions: expect.stringContaining("Você cuida do atendimento"),
          appearance: FIRST_AREAS.support.look,
          task: expect.stringContaining("Leia os e-mails dos últimos 7 dias"),
          apps: ["zendesk", "intercom"],
          replace: null,
        },
      ],
    ]);
    expect(heading()).toBe("Iara, do atendimento");
    const iara = state.agents.find((a) => a.name === "Iara")?.id;

    // Back: the work again, and another one takes Iara's place, her first delivery not gone yet.
    await click(button("Voltar"), 8);
    expect(heading()).toBe(AREAS);
    await click(area("Financeiro"), 20);
    expect(calls(state, "firstAgents.start")[1]?.args[1]).toMatchObject({
      area: "finance",
      name: "Caio",
      replace: iara,
    });
    expect(state.agents.some((a) => a.name === "Iara")).toBe(false);
    expect(heading()).toBe("Caio, do financeiro");

    // The same work again: the agent made for it stays.
    await click(button("Voltar"), 8);
    await click(area("Financeiro"), 12);
    expect(calls(state, "firstAgents.start")).toHaveLength(2);
    expect(heading()).toBe("Caio, do financeiro");
  });

  test("Ask your AI opens one dialog: your AI and the agents of another app, each a group of flat rows", async () => {
    await open(settingUp());
    await click(button("Pedir à sua IA"), 8);
    const dialog = screen().getByRole("dialog", { name: "Comece pelo que você já usa" });
    expect(heading()).toBe(AREAS);
    const rows = (group: string) =>
      [...within(dialog).getByRole("region", { name: group }).querySelectorAll(".ac-optlinks--flat > .ac-optrow")].map(
        (r) => ({
          title: r.querySelector(".ac-optrow__title")?.textContent,
          line: r.querySelector(".ac-optrow__desc")?.textContent,
        }),
      );
    // The assistants people use most, by their own names alone (the button that opened the dialog said what they do);
    // every other one is "Another AI", the names it stands for under it.
    expect(rows("A sua IA")).toEqual([
      { title: "Claude", line: undefined },
      { title: "ChatGPT", line: undefined },
      { title: "Gemini", line: undefined },
      { title: "Outra IA", line: "Grok, Perplexity, Cursor e mais" },
    ]);
    // The agent apps by the import's own names, each led by its mark; every other one is "Another app".
    expect(rows("Agentes de outro app")).toEqual([
      ...(["grok-bot", "openbotrun", "openmausbot"] as const).map((c) => ({
        title: cardName(((k: string) => k) as never, c),
        line: undefined,
      })),
      { title: "Outro app", line: "Hermes Agent, OpenClaw, Paperclip e mais" },
    ]);
    const apps = within(dialog).getByRole("region", { name: "Agentes de outro app" });
    expect(apps.querySelector(".ac-optrow__lead img")?.getAttribute("src")).toBe(CARD_MARK["grok-bot"].icon);
  });

  test("an AI picked there: the ask flow on it in the same dialog, Back to the list; the proposal makes its first option", async () => {
    const state = settingUp();
    const r = await open(state);
    await click(button("Pedir à sua IA"), 8);
    const dialog = screen().getByRole("dialog", { name: "Comece pelo que você já usa" });
    await click(within(dialog).getByRole("button", { name: "Gemini" }), 8);
    // The same dialog, now asking that AI: it is the one picked in the flow's row.
    expect(screen().getByRole("dialog", { name: "Peça o seu primeiro agente à sua IA" })).toBe(dialog);
    expect(dialog.querySelector(".onb-ask")).not.toBeNull();
    const pressed = () => dialog.querySelector(".onb-ask__ai[aria-pressed='true']")?.textContent;
    expect(pressed()).toBe("Gemini");
    // Its row: the most used first, one per maker (a maker's coding tool would ask the same AI again).
    const row = [...dialog.querySelectorAll(".onb-ask__ai")].map((b) => b.textContent);
    expect(row.slice(0, 7)).toEqual(["Claude", "ChatGPT", "Gemini", "Grok", "Perplexity", "GitHub Copilot", "Cursor"]);
    for (const twin of ["Claude Code", "Codex", "Gemini CLI", "Copilot CLI"]) expect(row).not.toContain(twin);
    expect(dialog.textContent).toContain("Cole este pedido numa conversa nova");
    await click(within(dialog).getByRole("button", { name: "Voltar" }), 6);
    expect(screen().getByRole("dialog", { name: "Comece pelo que você já usa" })).toBe(dialog);
    await click(within(dialog).getByRole("button", { name: "Claude" }), 8);
    expect(pressed()).toBe("Claude");
    expect(heading()).toBe(AREAS);
    // The person's AI sends its proposal: the page reads it on its next poll.
    state.firstAgents = proposal();
    await act(() => r.services.queryClient.invalidateQueries({ queryKey: keys.firstAgents(ORG_ID) }));
    await settle(20);
    // The top option, the task it found repeated most.
    expect(calls(state, "firstAgents.pick").map((c) => c.args)).toEqual([[ORG_ID, "fa-1", 0]]);
    expect(screen().queryByRole("dialog")).toBeNull();
    expect(heading()).toBe("Caio");
    expect(eyebrow()).toBe("Passo 4 de 4 · O seu primeiro agente");
    expect(lead()).toBe("Cobrança: toda segunda, 8:00, lista o que atrasou");
    // Asked of the AI: nothing has to be connected first.
    expect(continueOff()).toBe(false);
    // The apps its AI named come first, the catalog through Search apps.
    expect(appRows()).toEqual([{ name: "Gmail", end: "Conectar", sub: null }]);
    expect(findApps().disabled).toBe(false);
  });

  test("one first agent: one asked of the AI takes the place of the work's agent, and asked again, that one's", async () => {
    const state = settingUp({ area: "support" });
    const r = await open(state);
    expect(heading()).toBe("Iara, do atendimento");
    /** The person's own agents, the right hand aside. */
    const firsts = () => state.agents.filter((a) => a.builtin !== "right_hand").map((a) => a.name);
    expect(firsts()).toEqual(["Iara"]);
    /** Back on the work step, Ask your AI, an AI picked, and its proposal `id` arriving. */
    const askAgain = async (id: string) => {
      await click(button("Voltar"), 8);
      await click(button("Pedir à sua IA"), 8);
      await click(within(screen().getByRole("dialog")).getByRole("button", { name: "Claude" }), 8);
      state.firstAgents = { ...proposal(), id };
      await act(() => r.services.queryClient.invalidateQueries({ queryKey: keys.firstAgents(ORG_ID) }));
      await settle(20);
    };
    await askAgain("fa-1");
    expect(calls(state, "firstAgents.pick").map((c) => c.args)).toEqual([[ORG_ID, "fa-1", 0, agentIdOf("support")]]);
    expect(firsts()).toEqual(["Caio"]);
    expect(heading()).toBe("Caio");
    const caio = state.agents.find((a) => a.name === "Caio")?.id;
    await askAgain("fa-2");
    expect(calls(state, "firstAgents.pick").at(-1)?.args).toEqual([ORG_ID, "fa-2", 0, caio]);
    expect(firsts()).toEqual(["Caio"]);
    expect(state.agents.some((a) => a.id === caio)).toBe(false);
    expect(heading()).toBe("Caio");
  });

  test("an app picked there: the import over the step, open on that app; Another app, on the import's own list", async () => {
    await open(settingUp());
    await click(button("Pedir à sua IA"), 8);
    await click(within(screen().getByRole("dialog")).getByRole("button", { name: "OpenMausBot" }), 16);
    expect(screen().queryByRole("dialog", { name: "Comece pelo que você já usa" })).toBeNull();
    // That app's own steps over the import, as if picked there.
    expect(screen().getByRole("dialog", { name: /^Trazer o time d[oa] OpenMausBot$/ })).toBeTruthy();
    const sources = () => document.querySelector(".imp-sources") as HTMLElement;
    expect(sources().querySelector(".imp-source[aria-pressed='true']")?.textContent).toContain("OpenMausBot");
    expect(heading()).toBe(AREAS);
    cleanup();

    await open(settingUp());
    await click(button("Pedir à sua IA"), 8);
    await click(within(screen().getByRole("dialog")).getByRole("button", { name: "Outro app" }), 16);
    // Every app of the import to pick from, none picked yet.
    expect(screen().getByRole("dialog", { name: "Trazer agentes de outro app" })).toBeTruthy();
    expect(sources().querySelector(".imp-source[aria-pressed='true']")).toBeNull();
    expect(sources().querySelectorAll(".imp-source").length).toBeGreaterThan(4);
  });
});

describe("one first agent, whatever way in (ADR 0264 addendum)", () => {
  const bundleAgent = (key: string, name: string, role: string, skills: string[] = []) => ({
    key,
    name,
    handle: key,
    role,
    instructions: `${role}.`,
    model: null,
    appearance: {},
    skills,
  });
  /** Four agents from another app, each with things of its own (ADR 0264 addendum of 2026-11-29). */
  const TEAM = {
    source: { app: "claude", ref: "time-teste", name: "Time de teste", files: [] },
    agents: [
      bundleAgent("teo", "Téo", "Pesquisa de mercado", ["fontes"]),
      bundleAgent("ana", "Ana", "Atendimento", ["respostas"]),
      bundleAgent("bia", "Bia", "Financeiro"),
      bundleAgent("caio", "Caio", "Vendas"),
    ],
    skills: [
      { key: "fontes", markdown: "---\nname: fontes\ndescription: Onde procurar\n---\n\nBlogs e redes." },
      { key: "respostas", markdown: "---\nname: respostas\ndescription: Respostas prontas\n---\n\nPrazos e trocas." },
    ],
    routines: [
      {
        key: "resumo",
        name: "Resumo dos concorrentes",
        agent: "teo",
        prompt: "Resuma a semana.",
        channel: null,
        trigger: { cron: "0 9 * * 1", timezone: "America/Sao_Paulo" },
      },
      {
        key: "atrasos",
        name: "Pagamentos atrasados",
        agent: "bia",
        prompt: "Liste os atrasados.",
        channel: null,
        trigger: { cron: "0 8 * * *", timezone: "America/Sao_Paulo" },
      },
    ],
    notes: [{ key: "n1", agent: "ana", kind: "preference", content: "Respostas curtas." }],
  };
  /** From the work step: Ask your AI › Another app › a file or link, the export pasted there. */
  const pasteAnswer = async (team: Record<string, unknown>) => {
    await click(button("Voltar"), 8);
    await click(button("Pedir à sua IA"), 8);
    await click(within(screen().getByRole("dialog")).getByRole("button", { name: "Outro app" }), 16);
    await click(button("Tenho um arquivo ou link"), 4);
    const field = screen().getByLabelText("Ou cole um link do GitHub ou a resposta do outro app");
    const reply = {
      format: "agenteschat.bundle",
      version: 1,
      skills: [],
      channels: [],
      routines: [],
      notes: [],
      todo: [],
      leftOut: [],
      ...team,
    };
    const pasted = `Aqui está:\n\`\`\`json\n${JSON.stringify(reply, null, 2)}\n\`\`\``;
    await act(async () => fireEvent.paste(field, { clipboardData: { getData: () => pasted } }));
    await settle(10);
  };
  const sheet = () => document.querySelector(".imp-choice")?.closest("[role='dialog']") as HTMLElement;

  test("an app's agents brought over the work step: the one it brought becomes the first agent, in the work's agent's place", async () => {
    const state = settingUp({ area: "support" });
    await open(state);
    expect(heading()).toBe("Iara, do atendimento");
    await click(button("Voltar"), 8);
    await click(button("Pedir à sua IA"), 8);
    await click(within(screen().getByRole("dialog")).getByRole("button", { name: "OpenMausBot" }), 16);
    // The import brings one agent of the person's.
    state.agents.push({
      id: "agent-bruno",
      name: "Bruno",
      handle: "bruno",
      role: "Pesquisa",
      instructions: "",
      model: "auto",
      ownerUserId: state.me?.user.id ?? null,
      hasCredential: false,
      monthlyBudgetUsd: null,
      createdAt: new Date(Date.now() + 1000).toISOString(),
      appearance: { color: "teal", eyes: "happy", accessory: "none" },
    });
    const dialog = screen().getByRole("dialog", { name: /^Trazer o time d[oa] OpenMausBot$/ });
    // The sheet's × goes back to the list of apps; that dialog's × closes the import.
    await click(within(dialog).getAllByRole("button", { name: "Fechar" })[0] as HTMLElement, 4);
    await click(within(screen().getByRole("dialog")).getAllByRole("button", { name: "Fechar" })[0] as HTMLElement, 4);
    await settle(24);
    expect(calls(state, "firstAgents.adopt").map((c) => c.args)).toEqual([
      [ORG_ID, { agentId: "agent-bruno", replace: agentIdOf("support"), rest: null }],
    ]);
    expect(state.agents.filter((a) => a.builtin !== "right_hand").map((a) => a.name)).toEqual(["Bruno"]);
    expect(heading()).toBe("Bruno");
  });

  test("an import that brought no agent leaves the first agent as it was, on the work step it was opened from", async () => {
    const state = settingUp({ area: "support" });
    await open(state);
    await click(button("Voltar"), 8);
    await click(button("Pedir à sua IA"), 8);
    await click(within(screen().getByRole("dialog")).getByRole("button", { name: "OpenMausBot" }), 16);
    const dialog = screen().getByRole("dialog", { name: /^Trazer o time d[oa] OpenMausBot$/ });
    // The sheet's × goes back to the list of apps; that dialog's × closes the import.
    await click(within(dialog).getAllByRole("button", { name: "Fechar" })[0] as HTMLElement, 4);
    await click(within(screen().getByRole("dialog")).getAllByRole("button", { name: "Fechar" })[0] as HTMLElement, 4);
    await settle(16);
    expect(calls(state, "firstAgents.adopt")).toEqual([]);
    expect(heading()).toBe(AREAS);
    expect(state.agents.some((a) => a.id === agentIdOf("support"))).toBe(true);
  });

  test("a pasted answer with one agent: it comes from the sheet, the import closes, and it is the first agent", async () => {
    const state = settingUp({ area: "support" });
    await open(state);
    await pasteAnswer({
      source: { app: "openclaw", ref: "my-bots", name: "Meus bots", files: [] },
      agents: [bundleAgent("news", "Newsy", "Notícias do dia")],
    });
    // One agent: its row with its line, no choice to make, and its own button.
    expect(within(sheet()).queryAllByRole("radio")).toHaveLength(0);
    expect(sheet().querySelector(".imp-row__line")?.textContent).toBe("Notícias do dia");
    expect(sheet().querySelector(".imp-sheet__text")).toBeNull();
    await click(within(sheet()).getByRole("button", { name: /^Trazer [oa] Newsy$/ }), 12);
    const applied = calls(state, "imports.apply").filter((c) => !(c.args[1] as { dryRun: boolean }).dryRun);
    expect(applied).toHaveLength(1);
    await settle(24);
    // The import closes by itself; its agent is the first agent, in Iara's place, with nothing left for later.
    const newsy = state.agents.find((a) => a.name === "Newsy")?.id;
    expect(calls(state, "firstAgents.adopt").map((c) => c.args)).toEqual([
      [ORG_ID, { agentId: newsy, replace: agentIdOf("support"), rest: null }],
    ]);
    expect(screen().queryByRole("dialog")).toBeNull();
    expect(heading()).toBe("Newsy");
  });

  test("an export with several agents brings one: who starts is picked, the others wait for its checklist", async () => {
    const state = settingUp({ area: "support" });
    await open(state);
    await pasteAnswer(TEAM);
    expect(sheet().querySelector(".hosting-sheet__title")?.textContent).toBe("Quem começa?");
    // A round choice per agent, the first picked, each with what is its own on its line.
    expect(
      within(sheet())
        .getAllByRole("radio")
        .map((r) => r.getAttribute("aria-checked")),
    ).toEqual(["true", "false", "false", "false"]);
    expect([...sheet().querySelectorAll(".imp-row__line")].map((l) => l.textContent)).toEqual([
      "Pesquisa de mercado · 1 rotina · 1 skill",
      "Atendimento · 1 skill · 1 memória",
      "Financeiro · 1 rotina",
      "Vendas",
    ]);
    expect(sheet().querySelector(".imp-sheet__text")?.textContent).toBe(
      "Ana, Bia e Caio ficam para depois. Você traz quando quiser.",
    );
    // Another pick changes the button; back to Téo, only Téo and what is his come.
    await click(within(sheet()).getAllByRole("radio")[1] as HTMLElement, 4);
    expect(within(sheet()).getByRole("button", { name: "Trazer a Ana" })).toBeTruthy();
    await click(within(sheet()).getAllByRole("radio")[0] as HTMLElement, 4);
    await click(within(sheet()).getByRole("button", { name: "Trazer o Téo" }), 12);
    const applied = calls(state, "imports.apply").filter((c) => !(c.args[1] as { dryRun: boolean }).dryRun);
    // His skill, himself and his routine (its key as the import names it); not Bia's routine nor Ana's memory.
    expect(applied.flatMap((c) => (c.args[1] as { pick: string[] }).pick)).toEqual([
      "skill:fontes",
      "agent:teo",
      expect.stringMatching(/^routine:teo\//),
    ]);
    await settle(24);
    const teo = state.agents.find((a) => a.name === "Téo")?.id;
    const adopted = calls(state, "firstAgents.adopt")[0]?.args[1] as FirstAgentAdoptInput;
    expect(adopted).toMatchObject({
      agentId: teo,
      replace: agentIdOf("support"),
      rest: { app: "Time de teste", names: ["Ana", "Bia", "Caio"] },
    });
    expect(adopted.rest?.bundle.agents.map((a) => a.key)).toEqual(["teo", "ana", "bia", "caio"]);
    expect(state.agents.filter((a) => a.builtin !== "right_hand").map((a) => a.name)).toEqual(["Téo"]);
    expect(heading()).toBe("Téo");
  });

  test("the sheet closed once the export is read leaves the import: nothing comes, the first agent stays", async () => {
    const state = settingUp({ area: "support" });
    await open(state);
    await pasteAnswer(TEAM);
    await click(within(sheet()).getAllByRole("button", { name: "Fechar" })[0] as HTMLElement, 12);
    expect(screen().queryByRole("dialog")).toBeNull();
    expect(calls(state, "imports.apply").filter((c) => !(c.args[1] as { dryRun: boolean }).dryRun)).toEqual([]);
    expect(calls(state, "firstAgents.adopt")).toEqual([]);
    expect(heading()).toBe(AREAS);
  });

  test("the tab that loses the race to another: on to the first agent the other made, with no error", async () => {
    const state = settingUp();
    const api = createFakeApi(state);
    // Another tab made the finance agent a moment ago: this tab's start is refused for it.
    api.firstAgents.start = async () => {
      madeFor(state, "finance");
      throw new ApiError(409, "first_agents.kept", "Your first agent is already made");
    };
    await renderApp("/onboarding", { api });
    await settle(14);
    await click(area("Atendimento"), 24);
    expect(heading()).toBe("Caio, do financeiro");
    expect(document.querySelector(".ac-toasts")?.textContent ?? "").toBe("");
  });

  test("its first delivery armed (a Continue whose save didn't land): past its step, with no way back to the work", async () => {
    const state = settingUp({ area: "support" });
    if (state.firstDelivery) state.firstDelivery.armedAt = new Date().toISOString();
    await open(state);
    expect(heading()).toBe(AI);
    expect(screen().queryByRole("button", { name: "Voltar" })).toBeNull();
    expect(calls(state, "firstAgents.start")).toEqual([]);
  });
});

describe("meeting the first agent and connecting its apps (ADR 0264, ADR 0242)", () => {
  test("its title and line by its work, where it works, each app with Connect; Continue goes on with none connected", async () => {
    plans(PLANS);
    const state = settingUp({ held: true, area: "support" });
    await open(state);
    expect(heading()).toBe("Iara, do atendimento");
    expect(eyebrow()).toBe("Passo 4 de 5 · O seu primeiro agente");
    expect(lead()).toBe("Responde e-mails e chamados de clientes, com um rascunho pronto em cada um.");
    expect(box().querySelector(".onb-apps__label")?.textContent).toBe("Conecte onde os clientes escrevem");
    // The apps this catalog can connect: the mailbox (Zendesk and Intercom aren't in it); then Search apps, led by
    // three apps' marks.
    expect(appRows()).toEqual([{ name: "Gmail", end: "Conectar", sub: null }]);
    expect(findMarks()).toBe(3);
    // The apps can come later: Continue never waits for one.
    expect(continueOff()).toBe(false);
    // The portrait: the agent among faint faces, none of them the right hand's, centred with its bow (a quarter of its
    // face over it).
    expect(box().querySelector(".onb-meet .onb-meet__agent")).not.toBeNull();
    expect(box().querySelector<HTMLElement>(".onb-meet")?.style.getPropertyValue("--reach")).toBe("0.25");
    expect(box().querySelector(".onb-meet [data-accessory='headset']")).toBeNull();
    // Continue with nothing connected: on to the plan.
    await click(button(/^Continuar/), 20);
    expect(calls(state, "orgs.saveOnboarding")[0]?.args).toEqual([ORG_ID, { step: "agents" }]);
    expect(heading()).toBe("O time da Acme começa com a Iara");
  });

  test("work that starts with no app: Continue at once", async () => {
    await open(settingUp({ area: "marketing" }));
    expect(heading()).toBe("Gabi, do marketing");
    expect(lead()).toBe("Acha o que falam da Acme na internet e traz o que pede resposta.");
    expect(box().querySelector(".onb-apps__label")?.textContent).toBe("Conecte onde você posta");
    expect(continueOff()).toBe(false);
  });

  test("back from an app's sign-in: connecting makes the routine for this agent, its first run left for later", async () => {
    const state = settingUp({ area: "finance" });
    state.connections = [connection("stripe", "acme")];
    const api = createFakeApi(state);
    // The sign-in gave it to this agent alone.
    await api.access.set(ORG_ID, agentIdOf("finance"), {
      all: false,
      connectors: { [state.connections[0]?.id ?? ""]: true },
      scopes: [],
      tools: { allow: [], deny: [] },
    });
    const ran: string[] = [];
    const runNow = api.routines.runNow;
    api.routines.runNow = async (orgId, id) => {
      ran.push(id);
      return runNow(orgId, id);
    };
    await renderApp("/onboarding?connected=stripe&outcome=connected", { api });
    await settle(20);
    expect(heading()).toBe("Caio, do financeiro");
    // Nothing to answer: the routine the app brings is made for this agent, and one notice says it connected.
    expect(screen().queryAllByRole("dialog")).toEqual([]);
    const made = (await api.routines.list(ORG_ID)).filter((x) => x.name === "Pagamentos com problema");
    expect(made.map((x) => x.agentId)).toEqual([agentIdOf("finance")]);
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]).toStartWith("stripe conectado.");
    // Its first run is the first delivery: the notice says it was made, not that it started, and nothing runs now.
    expect(toasts()[0]).toContain("Rotina criada: Pagamentos com problema");
    expect(toasts()[0]).not.toContain("começou");
    expect(ran).toEqual([]);
    // The row: the account and when its routine runs, and Connected as plain words.
    const [stripe] = appRows();
    expect(stripe?.name).toBe("Stripe");
    expect(stripe?.end).toBe("Conectado");
    expect(stripe?.sub).toMatch(/^acme · \S/);
    expect(stripe?.sub).toContain("10:00");
    expect(continueOff()).toBe(false);
  });

  test("an app signed in through its own MCP server (a server row, `custom:<id>`): Connected, and back from it its notice", async () => {
    const state = settingUp({ area: "finance" });
    const api = createFakeApi(state);
    // Stripe's own server by its address: a server row, the catalog's app by that address.
    const made = await api.customConnectors.connect(ORG_ID, {
      serverUrl: "https://mcp.stripe.com",
      apiKey: "made-up-key",
      label: "Stripe",
      returnTo: "/onboarding",
      initialAgentIds: [agentIdOf("finance")],
    });
    if (made.status !== "connected") throw new Error("the fake server didn't connect");
    await renderApp(`/onboarding?connected=custom:${made.server.id}&outcome=connected`, { api });
    await settle(20);
    expect(heading()).toBe("Caio, do financeiro");
    // That server's notice; its tools came in working, so nothing is left to answer.
    expect(screen().queryAllByRole("dialog")).toEqual([]);
    expect(toasts().some((t) => t.startsWith("Stripe conectado."))).toBe(true);
    // Its row says Connected, as for a catalog connection.
    expect(appRows()[0]).toMatchObject({ name: "Stripe", end: "Conectado" });
    expect(continueOff()).toBe(false);
  });

  test("Gmail's one-click sign-in comes back to the onboarding, where this agent may write in it from the start", async () => {
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    const state = settingUp({ area: "support" });
    const api = createFakeApi(state);
    const mail = fakeMailOf.get(api);
    if (!mail) throw new Error("no mail fake");
    mail.providers = structuredClone(MAIL_PROVIDERS);
    await renderApp("/onboarding", { api });
    await settle(14);
    await click(within(box()).getByRole("button", { name: "Conectar" }), 8);
    const flow = () => screen().getAllByRole("dialog").at(-1) as HTMLElement;
    await click(within(flow()).getByRole("button", { name: "Conectar com Google" }), 6);
    expect(calls(state, "mail.connectComposio").map((c) => c.args[1])).toEqual([
      { provider: "gmail", desktop: false, back: "onboarding" },
    ]);
    expect(left).toEqual(["https://composio.example/connect/gmail"]);
    cleanup();

    // Back from Google: the flow reopens on what the mailbox does, then who may use it, Iara writing.
    mail.accounts = [
      {
        id: "mail-1",
        provider: "gmail",
        via: "composio",
        address: "atende@acme.com.br",
        offActions: [],
        askActions: [],
        aliases: [],
        defaultFrom: null,
        label: "atende@acme.com.br",
        status: "active",
        lastError: null,
        preset: null,
        createdAt: new Date().toISOString(),
        ownerUserId: state.me?.user.id ?? null,
        agents: [],
      } as MailAccount,
    ];
    await renderApp("/onboarding?mail=connected&account=mail-1", { api });
    await settle(20);
    expect(screen().getByRole("dialog", { name: "O que atende@acme.com.br faz" })).toBeTruthy();
    await click(within(flow()).getByRole("button", { name: "Continuar" }), 8);
    const iara = within(flow()).getByRole("radiogroup", { name: "Nível de Iara" });
    expect(within(iara).getByRole("radio", { checked: true }).textContent).toBe("Ler e escrever");
    const lodi = within(flow()).getByRole("radiogroup", { name: "Nível de Lodi" });
    expect(within(lodi).getByRole("radio", { checked: true }).textContent).toBe("Sem acesso");
  });

  test("Continue arms the first delivery, then keeps the step; on to the plan, its step marked as shown", async () => {
    plans(PLANS);
    const state = settingUp({ held: true });
    const api = createFakeApi(state);
    await renderApp("/onboarding", { api });
    await settle(14);
    await click(area("Marketing"), 20);
    const gabi = state.agents.find((a) => a.name === "Gabi")?.id ?? "";
    // Work that needs no app starts with its routine, in the person's DM with her.
    const routines = (await api.routines.list(ORG_ID)).filter((x) => x.name === "Menções à empresa");
    expect(routines.map((x) => ({ agent: x.agentId, target: x.target, trigger: x.trigger.type }))).toEqual([
      { agent: gabi, target: { type: "dm" }, trigger: "schedule" },
    ]);
    expect(state.firstDelivery?.armedAt).toBeNull();
    await click(button(/^Continuar/), 20);
    const order = state.calls
      .map((c) => c.method)
      .filter((m) => m === "firstAgents.keepDelivery" || m === "orgs.saveOnboarding");
    expect(order.slice(0, 2)).toEqual(["firstAgents.keepDelivery", "orgs.saveOnboarding"]);
    expect(calls(state, "firstAgents.keepDelivery").map((c) => c.args)).toEqual([[ORG_ID, gabi]]);
    expect(calls(state, "orgs.saveOnboarding").map((c) => c.args)).toEqual([
      [ORG_ID, { step: "agents" }],
      [ORG_ID, { step: "computer" }],
    ]);
    expect(state.firstDelivery?.armedAt).toBeTruthy();
    expect(heading()).toBe("O time da Acme começa com a Gabi");
  });

  test("Other: its name, what it does and Search apps alone; Continue makes the agent, then goes on", async () => {
    const state = settingUp();
    await open(state);
    await click(area("Outro"), 10);
    expect(heading()).toBe(OTHER);
    expect(eyebrow()).toBe("Passo 4 de 4 · O seu primeiro agente");
    expect(continueOff()).toBe(true);
    // Under "Apps it uses": no list to scroll past, only Search apps, led by a few apps' marks. It waits for the agent's
    // name and work.
    const apps = box().querySelector(".onb-form .onb-apps") as HTMLElement;
    expect(apps.closest(".ac-field")?.textContent).toContain("Apps que ele usa");
    expect(appRows()).toEqual([]);
    expect(box().querySelector(".onb-rows")).toBeNull();
    expect(apps.contains(findApps())).toBe(true);
    expect(findMarks()).toBe(3);
    expect(findApps().disabled).toBe(true);
    await type("Nome", "Léo");
    expect(findApps().disabled).toBe(true);
    await type("O que ele faz?", "Responde às dúvidas dos alunos no fim do dia");
    expect(findApps().disabled).toBe(false);
    expect(continueOff()).toBe(false);
    await click(button(/^Continuar/), 24);
    expect(calls(state, "firstAgents.start").map((c) => c.args[1])).toEqual([
      {
        area: "custom",
        name: "Léo",
        instructions: "Responde às dúvidas dos alunos no fim do dia",
        appearance: CUSTOM_LOOK,
        task: "Responde às dúvidas dos alunos no fim do dia",
        replace: null,
      },
    ]);
    const leo = state.agents.find((a) => a.name === "Léo")?.id;
    expect(calls(state, "firstAgents.keepDelivery").map((c) => c.args)).toEqual([[ORG_ID, leo]]);
    expect(calls(state, "orgs.saveOnboarding")[0]?.args).toEqual([ORG_ID, { step: "agents" }]);
    // Self-hosted, its AI already there: the AI step all the same, answered with Continue.
    expect(heading()).toBe(AI);
    expect(footActs()).toEqual([expect.stringMatching(/^Continuar/)]);
  });
});

describe("Search apps on the agent step: the app's picker over the catalog", () => {
  /** The picker's row for an app, by its name. */
  const pickerRow = (picker: HTMLElement, name: string) =>
    [...picker.querySelectorAll<HTMLElement>(".nac-pick__row")].find(
      (r) => r.querySelector("b")?.textContent === name,
    ) as HTMLElement;

  test("Connect on an app there: the picker closes, the app lands on the list and its connect flow opens", async () => {
    const state = settingUp({ area: "support" });
    await open(state);
    expect(heading()).toBe("Iara, do atendimento");
    expect(findMarkApps()).toEqual(["notion", "github", "stripe"]);
    await click(findApps(), 6);
    const picker = screen().getByRole("dialog", { name: "Apps da Iara" });
    // No line explaining the buttons: each row's own says what it does.
    expect(picker.querySelector(".ac-dialog__desc")).toBeNull();
    // A list's footer on its line: the catalog scrolls under it, so a row cut there reads as more to come.
    expect(picker.querySelector(".ac-dialog__foot")?.classList.contains("ac-dialog__foot--bar")).toBe(true);
    await click(within(pickerRow(picker, "Notion")).getByRole("button", { name: "Conectar" }), 10);
    expect(screen().queryByRole("dialog", { name: "Apps da Iara" })).toBeNull();
    // Its connect flow goes straight on: this server answers that it wants a key, so its dialog asks for that alone.
    expect(calls(state, "customConnectors.connect")[0]?.args[1]).toMatchObject({
      serverUrl: "https://mcp.notion.com/mcp",
    });
    expect(screen().getByRole("dialog", { name: "Notion" })).toBeTruthy();
    expect(appRows().map((a) => a.name)).toEqual(["Gmail", "Notion"]);
    // Listed now: no longer among the marks on Search apps, another app's in its place.
    expect(findMarkApps()).toEqual(["github", "stripe", "linear"]);
  });

  test("Use on an app connected here: on the list at once, as connected", async () => {
    const state = settingUp({ area: "support" });
    state.connections = [connection("github", "acme")];
    await open(state);
    await click(findApps(), 6);
    const picker = screen().getByRole("dialog", { name: "Apps da Iara" });
    const connected = within(picker).getByRole("region", { name: "Conectados" });
    await click(within(pickerRow(connected, "GitHub")).getByRole("button", { name: "Usar" }), 6);
    // Said in the picker, which stays open for more.
    expect(pickerRow(picker, "GitHub").textContent).toContain("Na lista");
    await click(within(picker).getByRole("button", { name: "Pronto" }), 6);
    expect(screen().queryByRole("dialog")).toBeNull();
    expect(appRows()).toEqual([
      { name: "Gmail", end: "Conectar", sub: null },
      { name: "GitHub", end: "Conectado", sub: "acme" },
    ]);
    // Given to this agent, and nothing connected again for it.
    expect(calls(state, "access.set").map((c) => c.args[1])).toEqual([agentIdOf("support")]);
    expect(calls(state, "connectors.startOAuth")).toEqual([]);
  });

  test("Other: Use on an app connected here makes the agent first, then gives it the app", async () => {
    const state = settingUp();
    state.connections = [connection("github", "acme")];
    await open(state);
    await click(area("Outro"), 10);
    await type("Nome", "Léo");
    await type("O que ele faz?", "Responde às dúvidas dos alunos no fim do dia");
    await click(findApps(), 6);
    const picker = screen().getByRole("dialog", { name: "Apps do Léo" });
    await click(within(pickerRow(picker, "GitHub")).getByRole("button", { name: "Usar" }), 24);
    const leo = state.agents.find((a) => a.name === "Léo");
    expect(calls(state, "firstAgents.start")).toHaveLength(1);
    expect(calls(state, "access.set").map((c) => c.args[1])).toEqual([leo?.id]);
    expect(appRows()).toEqual([{ name: "GitHub", end: "Conectado", sub: "acme" }]);
  });

  test("Other: Connect in the picker makes the agent first, then opens its connect flow, the app on the list", async () => {
    const state = settingUp();
    await open(state);
    await click(area("Outro"), 10);
    await type("Nome", "Léo");
    await type("O que ele faz?", "Responde às dúvidas dos alunos no fim do dia");
    await click(findApps(), 6);
    const picker = screen().getByRole("dialog", { name: "Apps do Léo" });
    // Looking makes nothing.
    expect(calls(state, "firstAgents.start")).toEqual([]);
    await click(within(pickerRow(picker, "Linear")).getByRole("button", { name: "Conectar" }), 24);
    expect(calls(state, "firstAgents.start").map((c) => (c.args[1] as { name: string }).name)).toEqual(["Léo"]);
    expect(calls(state, "customConnectors.connect")[0]?.args[1]).toMatchObject({
      serverUrl: "https://mcp.linear.app/mcp",
    });
    expect(screen().getByRole("dialog", { name: "Linear" })).toBeTruthy();
    expect(heading()).toBe("Léo");
    expect(appRows().map((a) => a.name)).toEqual(["Linear"]);
  });
});

describe("the plan (agentes.chat Cloud, ADR 0079)", () => {
  test("the agent asleep among the next places, one line of what it delivers today, the plan from the billing list, its Checkout", async () => {
    plans(PLANS);
    const state = settingUp({ held: true, step: "agents", area: "support" });
    await open(state);
    expect(heading()).toBe("O time da Acme começa com a Iara");
    expect(eyebrow()).toBe("Passo 5 de 5");
    // The title says who; no line restates it.
    expect(lead()).toBeUndefined();
    // On the band: four empty places around the agent; no words on the sky.
    expect(box().querySelectorAll(".onb-pass .onb-place")).toHaveLength(4);
    expect(box().querySelector(".onb-pass")?.textContent).toBe("");
    // The plan from the billing service's list: its name and price on one line, what it includes, every plan.
    expect(box().querySelector(".onb-offer__name")?.textContent).toContain("Plano Equipe");
    expect(box().querySelector(".onb-offer__price")?.textContent).toBe("$49por mês");
    expect(box().querySelector(".onb-offer__fine")?.textContent).toBe(
      "Agentes sem limite e até 10 pessoas. Cancele em um clique.",
    );
    // The plan is not the AI: said under it, before the AI step.
    expect([...box().querySelectorAll(".onb-offer__fine")].at(-1)?.textContent).toBe(
      "O plano é o computador dos agentes. A IA é sua: Claude, ChatGPT ou uma chave de API, logo depois.",
    );
    expect(button("Ver todos os planos")).toBeTruthy();
    expect(footNote()).toBe("Agora não");
    expect(footActs()).toEqual([expect.stringMatching(/^Assinar o plano Equipe/)]);
    // Shown once: kept as such, so it stays on the rail, answered, after paying.
    expect(calls(state, "orgs.saveOnboarding").map((c) => c.args)).toEqual([[ORG_ID, { step: "computer" }]]);
    // The plan is subscribed to, never "hired".
    expect(box().textContent).not.toMatch(/[Cc]ontrat/);
    await click(button(/^Assinar o plano Equipe/), 6);
    expect(calls(state, "orgs.billingLink").map((c) => c.args)).toEqual([[ORG_ID, "onboarding", "team"]]);
  });

  test("on a phone, Not now goes under the step's button, never over it", async () => {
    plans(PLANS);
    const real = window.matchMedia.bind(window);
    const media = spyOn(window, "matchMedia").mockImplementation((query: string) =>
      query === PHONE_QUERY
        ? ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList)
        : real(query),
    );
    try {
      await open(settingUp({ held: true, step: "agents", area: "support" }));
      expect(footNote() ?? "").toBe("");
      expect(footActs()).toEqual([expect.stringMatching(/^Assinar o plano Equipe/), "Agora não"]);
    } finally {
      media.mockRestore();
    }
  });

  test("a personal workspace's: its agents begin with the one made, the plan for one person", async () => {
    plans(PLANS);
    await open(settingUp({ held: true, step: "agents", personal: true, area: "life" }));
    expect(heading()).toBe("Os seus agentes começam com a Nina");
    expect(box().querySelector(".onb-offer__name")?.textContent).toContain("Plano Pessoal");
    expect(box().querySelector(".onb-offer__fine")?.textContent).toBe(
      "Agentes sem limite, só para você. Cancele em um clique.",
    );
    expect(footActs()).toEqual([expect.stringMatching(/^Assinar o plano Pessoal/)]);
  });

  test("what the billing service takes off for this workspace: the plan's own price struck before the lowered one, a green chip says how much and for how long, the fine line that Checkout applies it", async () => {
    const asked = plans(PLANS, { discount_percent: 10, months: 12, prices: { personal: "$26.10", team: "$44.10" } });
    const state = settingUp({ held: true, step: "agents", area: "support" });
    await open(state);
    expect(box().querySelector(".onb-offer__price")?.textContent).toBe("antes $49$44.10por mês");
    expect(box().querySelector(".onb-offer__price s")?.textContent).toBe("antes $49");
    expect(box().querySelector(".onb-offer__name .ac-chip--saving")?.textContent).toBe("−10% por 12 meses");
    expect(box().querySelector(".onb-offer__fine")?.textContent).toBe(
      "Agentes sem limite e até 10 pessoas. Cancele em um clique. O\u00a0desconto é aplicado no pagamento.",
    );
    // At the address this server seals for the workspace, with the browser's cookies: the link the person came by is
    // the billing service's to know. The plan list stays a public read.
    expect(calls(state, "orgs.billingOffer").map((c) => c.args)).toEqual([[ORG_ID]]);
    expect(asked.filter((a) => a.url.includes("/offer.json"))).toEqual([
      { url: `https://billing.example.com/offer.json?t=sealed-${ORG_ID}&locale=pt-BR`, credentials: "include" },
    ]);
    expect(asked.find((a) => a.url.includes("/plans.json"))?.credentials).toBeUndefined();
    // The same Checkout as without it: the billing service applies the discount there.
    expect(footActs()).toEqual([expect.stringMatching(/^Assinar o plano Equipe/)]);
    await click(button(/^Assinar o plano Equipe/), 6);
    expect(calls(state, "orgs.billingLink").map((c) => c.args)).toEqual([[ORG_ID, "onboarding", "team"]]);
  });

  test("the plan picked before signing up: the step opens on it and its period, nothing sent until its button, every plan still a click away", async () => {
    const yearly = { plan: "personal", period: "year", price: "$20", billed: "$240 por ano" };
    const left: string[] = [];
    setNavigateAway((url) => left.push(url));
    plans(PLANS, { discount_percent: 10, months: 12, prices: { personal: "$18" } }, 200, yearly);
    const state = settingUp({ held: true, step: "agents", area: "support" });
    await open(state);
    expect(box().querySelector(".onb-offer__name b")?.textContent).toBe("Pessoal, anual");
    expect(box().querySelector(".onb-offer__price")?.textContent).toBe("antes $20$18por mês");
    expect(box().querySelector(".onb-offer__fine")?.textContent).toBe("$240 por ano");
    expect(calls(state, "orgs.billingLink")).toEqual([]);
    expect(left).toEqual([]);
    await click(button(/^Assinar o plano Pessoal/), 6);
    await click(button("Ver todos os planos"), 6);
    expect(calls(state, "orgs.billingLink").map((c) => c.args)).toEqual([
      [ORG_ID, "onboarding", "personal"],
      [ORG_ID, "onboarding"],
    ]);
    // The period rides beside the token, like the theme; the way to every plan names none.
    expect(left.map((url) => new URL(url).searchParams.get("period"))).toEqual(["year", null]);
    cleanup();

    plans(PLANS, null, 200, { plan: "team", period: "month", price: "$49" });
    await open(settingUp({ held: true, step: "agents", area: "support" }));
    expect(box().querySelector(".onb-offer__name b")?.textContent).toBe("Equipe, mensal");
    expect(box().querySelector(".onb-offer__price")?.textContent).toBe("$49por mês");
  });

  test("a pick that doesn't read, or that the list doesn't have: the recommended plan, as with none", async () => {
    for (const choice of [
      { plan: "gone", period: "year", price: "$20" },
      { plan: "personal", period: "week", price: "$20" },
      "personal:year",
    ]) {
      const left: string[] = [];
      setNavigateAway((url) => left.push(url));
      plans(PLANS, null, 200, choice);
      await open(settingUp({ held: true, step: "agents", area: "support" }));
      expect(box().querySelector(".onb-offer__name")?.textContent).toContain("Plano Equipe");
      expect(box().querySelector(".onb-offer__price")?.textContent).toBe("$49por mês");
      await click(button(/^Assinar o plano Equipe/), 6);
      expect(left.map((url) => new URL(url).searchParams.has("period"))).toEqual([false]);
      cleanup();
    }
  });

  test("nothing taken off (none offered, 0%, no price for this plan, or a failed answer): the plan's own price, no chip, no word of it", async () => {
    for (const [offer, status] of [
      [null, 200],
      [{ discount_percent: 0, months: 12, prices: { team: "$49" } }, 200],
      [{ discount_percent: 10, months: 12, prices: { personal: "$26.10" } }, 200],
      [{ discount_percent: 10, months: 12, prices: { team: "$44.10" } }, 500],
    ] as const) {
      plans(PLANS, offer, status);
      await open(settingUp({ held: true, step: "agents", area: "support" }));
      expect(box().querySelector(".onb-offer__price")?.textContent).toBe("$49por mês");
      expect(box().querySelector(".onb-offer .ac-chip")).toBeNull();
      expect(box().querySelector(".onb-offer__fine")?.textContent).toBe(
        "Agentes sem limite e até 10 pessoas. Cancele em um clique.",
      );
      cleanup();
    }
  });

  test("with no plan data, the plan named generically; an agent of no work delivers in general words", async () => {
    plans(null);
    const state = settingUp({ held: true, step: "agents", area: "support" });
    // An agent brought from another app: its first delivery has no work of the list.
    if (state.firstDelivery) state.firstDelivery.area = null;
    await open(state);
    expect(heading()).toBe("O time da Acme começa com a Iara");
    expect(lead()).toBeUndefined();
    expect(box().querySelector(".onb-offer__name")?.textContent).toContain("Um plano do agentes.chat");
    expect(box().querySelector(".onb-offer__fine")?.textContent).toBe("Agentes sem limite. Cancele em um clique.");
    expect(footActs()).toEqual([expect.stringMatching(/^Assinar o plano/)]);
    expect(screen().queryByRole("button", { name: "Ver todos os planos" })).toBeNull();
  });

  test("Not now asks first; its Subscribe opens the same Checkout as the step's, and closing it keeps the plan step", async () => {
    plans(PLANS);
    const state = settingUp({ held: true, step: "agents", area: "support" });
    await open(state);
    await click(button("Agora não"), 6);
    const ask = screen().getByRole("dialog", { name: "Continuar sem um plano?" });
    expect(ask.textContent).toContain(
      "Sem um plano, a Iara não começa a trabalhar e a primeira entrega fica esperando. Dá para assinar depois, no workspace.",
    );
    expect(within(ask).getByRole("button", { name: "Continuar sem plano" })).toBeTruthy();
    // Closed: the plan step as it was, nothing left for later.
    await act(async () => fireEvent.keyDown(ask, { key: "Escape" }));
    await settle(4);
    expect(screen().queryByRole("dialog")).toBeNull();
    expect(heading()).toBe("O time da Acme começa com a Iara");
    expect(calls(state, "orgs.saveOnboarding").map((c) => c.args)).toEqual([[ORG_ID, { step: "computer" }]]);
    // Asked again, its primary is the step's own Subscribe: the plan's Checkout.
    await click(button("Agora não"), 6);
    await click(
      within(screen().getByRole("dialog", { name: "Continuar sem um plano?" })).getByRole("button", {
        name: /^Assinar o plano Equipe/,
      }),
      6,
    );
    expect(calls(state, "orgs.billingLink").map((c) => c.args)).toEqual([[ORG_ID, "onboarding", "team"]]);
    expect(heading()).toBe("O time da Acme começa com a Iara");
  });

  test("Continue without a plan: the photo, its plan still to sign and the first delivery waiting; its button opens the right hand's DM on the welcome wizard alone", async () => {
    plans(PLANS);
    const state = settingUp({ held: true, step: "agents", area: "support" });
    const { router, landed } = await open(state);
    await click(button("Agora não"), 6);
    await click(
      within(screen().getByRole("dialog", { name: "Continuar sem um plano?" })).getByRole("button", {
        name: "Continuar sem plano",
      }),
      20,
    );
    expect(router.state.location.pathname).toBe("/onboarding");
    // No AI step without a plan: the photo, the plan still waiting.
    expect(heading()).toBe(TEAM_PHOTO);
    expect(lead()).toBe("Você e a Iara, a primeira do time. A partir de hoje, trabalhando juntos.");
    expect(photoRows()).toEqual([
      { text: "1Assinar o plano Equipe", done: false, working: false },
      { text: "IA conectada (concluído)", done: true, working: false },
      { text: "3A primeira entrega da Iara", done: false, working: false },
    ]);
    // Waiting for the plan even though the agents think.
    expect(box().querySelector(".onb-next__delivery")?.hasAttribute("data-waiting")).toBe(true);
    // Kept as past the plan and the AI steps, which a workspace waiting for its plan skips.
    expect(calls(state, "orgs.saveOnboarding").map((c) => c.args)).toEqual([
      [ORG_ID, { step: "computer" }],
      [ORG_ID, { step: "ai" }],
    ]);
    await click(button(/^Conhecer o workspace/), 20);
    expect(calls(state, "orgs.saveOnboarding").map((c) => c.args)).toEqual([
      [ORG_ID, { step: "computer" }],
      [ORG_ID, { step: "ai" }],
      [ORG_ID, { finished: true }],
    ]);
    // Into the right hand's DM, whose card leads with the plan.
    expect(router.state.location.pathname).toBe(`/org/${ORG_ID}/dm/agent/${LODI_ID}`);
    expect(landed.at(-1)?.arrival).toBe("beta");
  });
});

describe("the plan left for later, after a reload", () => {
  test("Not now, then a reload: the photo again, its plan still to sign, never the plan step", async () => {
    plans(PLANS);
    const state = settingUp({ held: true, step: "agents", area: "support" });
    await open(state);
    await click(button("Agora não"), 6);
    await click(
      within(screen().getByRole("dialog", { name: "Continuar sem um plano?" })).getByRole("button", {
        name: "Continuar sem plano",
      }),
      20,
    );
    expect(heading()).toBe(TEAM_PHOTO);
    cleanup();
    const { router } = await open(state);
    expect(heading()).toBe(TEAM_PHOTO);
    expect(photoRows()[0]).toEqual({ text: "1Assinar o plano Equipe", done: false, working: false });
    // Its button still opens the right hand's DM, the plan waiting there.
    await click(button(/^Conhecer o workspace/), 20);
    expect(router.state.location.pathname).toBe(`/org/${ORG_ID}/dm/agent/${LODI_ID}`);
  });
});

describe("back from Checkout: the AI the person already pays for", () => {
  /** Acme with Iara, its plan step shown before Checkout ("computer"), back with `?paid=1`. */
  const paidReturn = async (opts: { lifted: boolean }) => {
    const state = noAiYet(
      settingUp({ held: !opts.lifted, billing: true, step: opts.lifted ? "computer" : "agents", area: "support" }),
    );
    plans(PLANS);
    const r = await open(state, `/org/${ORG_ID}/onboarding?paid=1&plan=team&period=year`, 16);
    return { ...r, state };
  };

  test("the payment received until the hold lifts, then the AI step with the plan named over it", async () => {
    const { state, router } = await paidReturn({ lifted: false });
    expect(router.state.location.pathname).toBe("/onboarding");
    expect(heading()).toBe("O time da Acme começa com a Iara");
    // The billing service lifts the hold on its next pass: until then, the payment as received, no button.
    expect(box().querySelector(".ac-dialog__foot-note [role='status']")?.textContent).toContain("Pagamento recebido");
    expect(screen().queryByRole("button", { name: /^Assinar o plano/ })).toBeNull();
    const org = state.me?.organizations[0];
    if (org) delete org.standing;
    await refocus();
    expect(heading()).toBe(AI);
    expect(eyebrow()).toBe("Plano Equipe ativo");
    expect(lead()).toBeUndefined();
    // The choices as flat rows.
    const choices = box().querySelector(".arrival-opts.ac-optlinks--flat") as HTMLElement;
    expect([...choices.querySelectorAll(".ac-optrow__title")].map((t) => t.textContent)).toEqual([
      "Claude",
      "ChatGPT",
      "Outro plano",
      "Chave de API",
      "Começar grátis com o OpenCode",
    ]);
    // What waits without an AI is said by Not now's question, not under the choices too.
    expect(footNote()).toBe("Agora não");
    expect(footActs()).toEqual([]);
  });

  test("Not now asks first; Connect now stays; Continue without an AI goes on to the photo", async () => {
    const { state } = await paidReturn({ lifted: true });
    expect(heading()).toBe(AI);
    await click(button("Agora não"), 6);
    const ask = screen().getByRole("dialog", { name: "Continuar sem uma IA?" });
    expect(ask.textContent).toContain("Sem uma IA, a Iara não responde nem faz a primeira entrega.");
    await click(within(ask).getByRole("button", { name: "Conectar agora" }), 6);
    expect(screen().queryByRole("dialog")).toBeNull();
    expect(heading()).toBe(AI);
    expect(calls(state, "orgs.saveOnboarding")).toEqual([]);
    await click(button("Agora não"), 6);
    await click(within(screen().getByRole("dialog")).getByRole("button", { name: "Continuar sem IA" }), 16);
    expect(calls(state, "orgs.saveOnboarding").map((c) => c.args)).toEqual([[ORG_ID, { step: "ai" }]]);
    expect(heading()).toBe(TEAM_PHOTO);
  });
});

describe("the AI step, shown once even where the agents already think", () => {
  test("a server's own AI: Continue in place of Not now, no note; kept as answered, then the photo", async () => {
    const state = settingUp({ step: "agents", area: "support" });
    await open(state, "/onboarding", 18);
    expect(heading()).toBe(AI);
    expect(footActs()).toEqual([expect.stringMatching(/^Continuar/)]);
    expect(box().textContent).not.toContain("Sem uma IA, os agentes não respondem.");
    expect(screen().queryByRole("button", { name: "Agora não" })).toBeNull();
    // Nothing is kept while it shows.
    expect(calls(state, "orgs.saveOnboarding")).toEqual([]);
    await click(button(/^Continuar/), 16);
    expect(calls(state, "orgs.saveOnboarding").map((c) => c.args)).toEqual([[ORG_ID, { step: "ai" }]]);
    expect(heading()).toBe(TEAM_PHOTO);
    expect(photoRows()[0]?.text).toBe("IA conectada (concluído)");
    // No billing service: the server is never asked what a referral takes off.
    expect(calls(state, "orgs.billingOffer")).toEqual([]);
  });
});

describe("the AI step once the first agent thinks and the right hand still can't", () => {
  test("Continue, never the question that says the agent doesn't answer; the photo shows its AI as connected", async () => {
    const state = settingUp({ step: "agents", area: "support" });
    // A computer's own sign-in: the first agent thinks with it, the right hand can't.
    Object.defineProperty(state, "aiStatus", {
      configurable: true,
      get: () => ({
        any: true,
        agents: state.agents.map((a) => ({ agentId: a.id, state: isRightHand(a) ? "no_ai" : "ready" })),
      }),
    });
    await open(state, "/onboarding", 18);
    expect(heading()).toBe(AI);
    expect(footActs()).toEqual([expect.stringMatching(/^Continuar/)]);
    expect(screen().queryAllByRole("button", { name: "Agora não" })).toHaveLength(0);
    await click(button(/^Continuar/), 16);
    expect(heading()).toBe(TEAM_PHOTO);
    expect(photoRows()[0]?.text).toBe("IA conectada (concluído)");
  });
});

describe("Jev's key, for the server's owner with none (ADR 0073 §10)", () => {
  const JEV = "Ajude os agentes a trabalhar em equipe";
  const noKey = { source: null, via: null, hint: null, state: "off", month: { decisions: 0, costUsd: 0 } } as const;
  const atAi = async (jev: FakeState["jev"]) => {
    const state = settingUp({ step: "agents", area: "support" });
    state.jev = jev;
    await open(state, "/onboarding", 18);
    expect(heading()).toBe(AI);
    await click(button(/^Continuar/), 12);
    return state;
  };

  test("after the AI, its own step: the team with Jev's mark, why, its steps; Not now goes on with no key", async () => {
    const state = await atAi({ ...noKey });
    expect(heading()).toBe(JEV);
    expect(lead()).toBe(
      "O agentes.chat funciona melhor com o Jev, um modelo rápido da TypeSafe que toma as pequenas decisões do time.",
    );
    // On the box: the team, and Jev's mark at the end of their trail.
    expect(document.querySelector(".onbw__cast [data-mark='typesafe']")).toBeTruthy();
    expect(box().querySelector(".jev-why")).toBeTruthy();
    expect(box().querySelector(".onbx__help")?.textContent).toBe(
      "Sem ele os agentes continuam trabalhando, e você chama cada um com @. Prefiro o OpenRouter",
    );
    expect(footNote()).toBe("Agora não");
    expect(footActs()).toEqual([expect.stringMatching(/^Ligar o Jev/)]);
    // Nothing to turn on yet: no key typed.
    expect((button(/^Ligar o Jev/) as HTMLButtonElement).disabled).toBe(true);
    // Nothing is kept while it shows: the AI step is answered once Jev's is.
    expect(calls(state, "orgs.saveOnboarding")).toEqual([]);
    await click(button("Agora não"), 16);
    expect(calls(state, "system.saveJev")).toEqual([]);
    expect(calls(state, "orgs.saveOnboarding").map((c) => c.args)).toEqual([[ORG_ID, { step: "ai" }]]);
    expect(heading()).toBe(TEAM_PHOTO);
  });

  test("a key typed is turned on first; refused, it says so and stays; a good one goes on", async () => {
    const state = await atAi({ ...noKey });
    state.jevVerdicts = { "ts-recusada-123": "invalid" };
    await type("Cole aqui", "ts-recusada-123");
    await click(button(/^Ligar o Jev/), 12);
    expect(heading()).toBe(JEV);
    expect(box().textContent).toContain("A TypeSafe não aceitou");
    expect(calls(state, "orgs.saveOnboarding")).toEqual([]);
    await type("Cole aqui", "ts-boa-4567");
    await click(button(/^Ligar o Jev/), 16);
    expect(calls(state, "system.saveJev").map((c) => c.args)).toEqual([["ts-recusada-123"], ["ts-boa-4567"]]);
    expect(calls(state, "orgs.saveOnboarding").map((c) => c.args)).toEqual([[ORG_ID, { step: "ai" }]]);
    expect(heading()).toBe(TEAM_PHOTO);
  });

  test("paid through OpenRouter instead: its steps, and a key that isn't OpenRouter's is said before it is sent", async () => {
    const state = await atAi({ ...noKey });
    await click(button("Prefiro o OpenRouter"), 4);
    expect(box().textContent).toContain("Crie uma chave no OpenRouter");
    expect(box().querySelector(".onbx__help button")?.textContent).toBe("Prefiro a TypeSafe");
    await type("Cole aqui", "ts-nao-e-openrouter");
    await click(button(/^Ligar o Jev/), 8);
    expect(box().textContent).toContain("As chaves do OpenRouter começam com sk-or-v1-.");
    expect(calls(state, "system.saveJev")).toEqual([]);
    // A made-up key in OpenRouter's shape, built here so it never reads as a real one.
    await type("Cole aqui", `sk-or-v1-${"x".repeat(40)}`);
    await click(button(/^Ligar o Jev/), 16);
    expect(calls(state, "system.saveJev")).toHaveLength(1);
    expect(heading()).toBe(TEAM_PHOTO);
  });

  test("with a key already (the setup's), or for anyone but the server's owner and on the Cloud (none to read): no step", async () => {
    await atAi({ ...noKey, source: "env", via: "typesafe", hint: "abcd", state: "ok" });
    expect(heading()).toBe(TEAM_PHOTO);
    cleanup();
    await atAi(undefined);
    expect(heading()).toBe(TEAM_PHOTO);
  });
});

describe("the team's photo, the onboarding's end", () => {
  test("the plan, the AI and the first delivery on its way; Conhecer o workspace opens the DM with the agent", async () => {
    plans(PLANS);
    const state = settingUp({ billing: true, step: "ai", area: "support" });
    const { router, landed } = await open(state, "/onboarding", 18);
    expect(heading()).toBe(TEAM_PHOTO);
    expect(eyebrow()).toBeUndefined();
    expect(lead()).toBe("Você e a Iara, a primeira do time. A partir de hoje, trabalhando juntos, de dia e de noite.");
    expect(box().querySelector(".onb-photo__say")?.textContent).toBe("Oi, Walter. A gente começa hoje.");
    // Only the person and the agent on the photo: never the right hand.
    expect(box().querySelectorAll(".onb-photo .team-scene__agent")).toHaveLength(2);
    expect(box().querySelector(".onb-photo [data-accessory='headset']")).toBeNull();
    expect(photoRows()).toEqual([
      { text: "Plano Equipe ativo (concluído)", done: true, working: false },
      { text: "IA conectada (concluído)", done: true, working: false },
      {
        text: "A Iara está lendo os seus e-mailsA primeira entrega chega em alguns minutos.",
        done: false,
        working: true,
      },
    ]);
    expect(footNote()).toBe("Baixar a foto do time");
    await click(button(/^Conhecer o workspace/), 20);
    expect(calls(state, "orgs.saveOnboarding").at(-1)?.args).toEqual([ORG_ID, { finished: true }]);
    expect(router.state.location.pathname).toBe(`/org/${ORG_ID}/dm/agent/${agentIdOf("support")}`);
    expect(landed.at(-1)?.arrival).toBe("beta");
  });

  test("the AI left for later: Connect an AI to do, the first delivery waiting, muted, with no working sign", async () => {
    plans(PLANS);
    await open(noAiYet(settingUp({ billing: true, step: "ai", area: "support" })), "/onboarding", 18);
    expect(heading()).toBe(TEAM_PHOTO);
    expect(photoRows()).toEqual([
      { text: "Plano Equipe ativo (concluído)", done: true, working: false },
      { text: "2Conectar uma IA", done: false, working: false },
      { text: "3A primeira entrega da Iara", done: false, working: false },
    ]);
    expect(box().querySelector(".onb-next__delivery")?.hasAttribute("data-waiting")).toBe(true);
  });

  test("self-hosted: no plan to list; a personal workspace's own words", async () => {
    await open(settingUp({ step: "ai", area: "support" }), "/onboarding", 18);
    expect(photoRows().map((r) => r.text)).toEqual([
      "IA conectada (concluído)",
      "A Iara está lendo os seus e-mailsA primeira entrega chega em alguns minutos.",
    ]);
    cleanup();
    await open(settingUp({ step: "ai", personal: true, area: "life" }), "/onboarding", 18);
    expect(heading()).toBe("Boas-vindas ao seu time");
    expect(eyebrow()).toBeUndefined();
    expect(lead()).toBe("Você e a Nina, a primeira dos seus agentes. A partir de hoje, cuidando dos seus dias juntas.");
    expect(photoRows().at(-1)?.text).toBe("A Nina está montando o seu diaA primeira entrega chega em alguns minutos.");
    expect(footNote()).toBe("Baixar a foto do seu time");
  });

  test("the photo downloads through the app's saver, named after the workspace", async () => {
    const saved: [string, string][] = [];
    teamPhoto.draw = async () => new Blob(["png"], { type: "image/png" });
    URL.createObjectURL = () => "blob:team-photo";
    fileSaver.save = (url, name) => saved.push([url, name]);
    await open(settingUp({ step: "ai", area: "support" }), "/onboarding", 18);
    await click(button("Baixar a foto do time"), 6);
    expect(saved).toEqual([["blob:team-photo", "time-acme.png"]]);
  });

  test("Change your photo, under the list: the avatar builder, the photo upload a step from it; /me read again on closing", async () => {
    const state = settingUp({ step: "ai", area: "support" });
    const { api, log } = recorded(createFakeApi(state));
    await renderApp("/onboarding", { api });
    await settle(18);
    expect(heading()).toBe(TEAM_PHOTO);
    // Under the checklist, quiet.
    const change = button("Trocar a sua foto");
    expect(change.closest(".onb-face")?.previousElementSibling?.matches("ol")).toBe(true);
    await click(change, 6);
    const builder = screen().getByRole("dialog", { name: "Seu avatar" });
    log.length = 0;
    await click(within(builder).getByRole("button", { name: "Enviar foto" }), 6);
    const upload = screen().getByRole("dialog", { name: "Foto do perfil" });
    expect(screen().queryByRole("dialog", { name: "Seu avatar" })).toBeNull();
    await act(async () => fireEvent.keyDown(upload, { key: "Escape" }));
    await settle(8);
    expect(screen().queryByRole("dialog")).toBeNull();
    // The face on the photo is the account's: read again once the dialog closes.
    expect(log).toContain("account.me");
    expect(heading()).toBe(TEAM_PHOTO);
  });
});

describe("a workspace being set up resumes from its data", () => {
  test("at the work, at its agent, at the plan, at the AI until it's answered, then the photo; never a second workspace", async () => {
    for (const [opts, title, saved] of [
      [{}, AREAS, []],
      [{ area: "support" }, "Iara, do atendimento", []],
      [
        { held: true, step: "agents", area: "support" },
        "O time da Acme começa com a Iara",
        [[ORG_ID, { step: "computer" }]],
      ],
      // Its agents already think: the AI step all the same, until it's kept as answered ("ai").
      [{ step: "agents", area: "support" }, AI, []],
      [{ step: "ai", area: "support" }, TEAM_PHOTO, []],
    ] as const) {
      const state = settingUp(opts);
      plans(PLANS);
      await open(state);
      expect({ opts, title: heading() }).toEqual({ opts, title });
      expect(calls(state, "orgs.create")).toEqual([]);
      expect(calls(state, "orgs.saveOnboarding").map((c) => c.args)).toEqual<typeof saved>(saved);
      cleanup();
    }
  });

  test("its agent made in another tab meanwhile: this one moves on to it when it comes back, making none", async () => {
    const state = settingUp();
    await open(state);
    expect(heading()).toBe(AREAS);
    madeFor(state, "tech");
    await refocus();
    expect(heading()).toBe("Ada, da tecnologia");
    expect(calls(state, "firstAgents.start")).toEqual([]);
  });

  test("a read that fails, or a workspace that won't open, says so with a way on, never a sky that waits", async () => {
    const broke = () => new ApiError(500, "internal", "Something broke");
    const state = settingUp();
    const api = createFakeApi(state);
    const read = api.orgs.settings;
    let fails = 1;
    api.orgs.settings = async (orgId) => {
      if (fails-- > 0) throw broke();
      return read(orgId);
    };
    await renderApp("/onboarding", { api });
    await settle(14);
    await click(button("Tentar de novo"), 14);
    expect(heading()).toBe(AREAS);
    cleanup();

    const ready = settingUp({ step: "ai", area: "support" });
    const opening = createFakeApi(ready);
    const finish = opening.orgs.saveOnboarding;
    let refusals = 1;
    opening.orgs.saveOnboarding = async (orgId, input) => {
      if ("finished" in input && refusals-- > 0) throw broke();
      return finish(orgId, input);
    };
    const { router } = await renderApp("/onboarding", { api: opening });
    await settle(18);
    await click(button(/^Conhecer o workspace/), 16);
    expect(router.state.location.pathname).toBe("/onboarding");
    expect(heading()).toBe(TEAM_PHOTO);
    await click(button(/^Conhecer o workspace/), 20);
    expect(router.state.location.pathname).toBe(`/org/${ORG_ID}/dm/agent/${agentIdOf("support")}`);
  });

  test("asked to delete the workspace being set up: its dialog, and nothing is finished", async () => {
    const state = settingUp();
    await open(state, "/onboarding?delete=1", 10);
    expect(screen().getByRole("dialog")).toBeTruthy();
    expect(calls(state, "orgs.saveOnboarding")).toEqual([]);
  });
});

describe("the first question's other cases (ADR 0162)", () => {
  test("someone with another workspace leaves at any step, back to it; the one being made stays", async () => {
    const state = seedState({ agents: [] });
    const { router } = await open(state, "/onboarding", 10);
    const leave = () => document.querySelector<HTMLAnchorElement>(".onbw__top a");
    expect(leave()?.getAttribute("aria-label")).toBe("Voltar para Acme e terminar depois");
    expect(leave()?.getAttribute("href")).toBe(`/org/${ORG_ID}`);
    // On the name step nothing exists yet, and the way out is there; past it the workspace exists, the way out still.
    await click(answer(/Para meu time/), 4);
    await click(button(/^Continuar/), 8);
    expect(heading()).toBe(NAME);
    expect(leave()).not.toBeNull();
    await click(button(/^Continuar/), 16);
    expect(calls(state, "orgs.create")).toHaveLength(1);
    expect(heading()).toBe(AREAS);
    expect(leave()).not.toBeNull();
    await click(leave() as HTMLAnchorElement, 10);
    expect(router.state.location.pathname.startsWith(`/org/${ORG_ID}`)).toBe(true);
    expect(calls(state, "orgs.deleteWorkspace")).toEqual([]);
  });

  test("waiting for its plan elsewhere: said in place, with the way to that plan", async () => {
    const state = newcomer(true);
    const api = createFakeApi(state);
    api.orgs.create = async () => {
      throw new ApiError(403, "org.create_unpaid", "Waiting", { orgId: ORG_ID });
    };
    await renderApp("/onboarding", { api });
    await settle(10);
    // A team's: its name step, whose Continue is refused there.
    await click(button(/^Continuar/), 8);
    await click(button(/^Continuar/), 10);
    expect(heading()).toBe(NAME);
    expect(document.querySelector(".onb__status")?.textContent).toBeTruthy();
    expect(document.querySelector(".onb__answer .row button")).not.toBeNull();
  });

  test("invite-only: the step says so and Continuar stays off", async () => {
    const state = newcomer(false);
    if (state.me) state.me.user = { ...state.me.user, canCreateWorkspace: false };
    await open(state, "/onboarding", 10);
    await click(answer(/Para meu time/), 4);
    expect(continueOff()).toBe(true);
    expect(document.querySelector(".onb__note")?.textContent).toBeTruthy();
  });
});

/** Every call the app makes, reads too, in order, as "orgs.create". */
function recorded(api: ApiClient) {
  const log: string[] = [];
  const wrap = <T extends object>(target: T, path: string): T =>
    new Proxy(target, {
      get(obj, key, receiver) {
        const value = Reflect.get(obj, key, receiver);
        const name = path ? `${path}.${String(key)}` : String(key);
        if (typeof value === "function")
          return (...args: unknown[]) => {
            log.push(name);
            return value.apply(obj, args);
          };
        return value && typeof value === "object" ? wrap(value, name) : value;
      },
    });
  return { api: wrap(api, ""), log };
}

/**
 * How long "Abrindo seu workspace" waits is its calls one after another: each is a round trip to the server (#1).
 */
describe("opening a new workspace, in round trips", () => {
  test("one call makes it with both zones and its name; nobody is asked again for it", async () => {
    const state = newcomer(false);
    const { api, log } = recorded(createFakeApi(state));
    await renderApp("/onboarding", { api });
    await settle(10);
    await click(answer(/^Para mim(?!ha)/), 4);
    log.length = 0;
    await click(button(/^Continuar/), 16);
    expect(heading()).toBe(AREAS);
    expect(log[0]).toBe("orgs.create");
    // Its zones went with it and the answers said who the person is: none of them is asked on its own.
    expect(log.filter((c) => ["account.me", "orgs.updateSettings", "orgs.updateMe"].includes(c))).toEqual([]);
  });

  test("a conversation opened for the first time shows from its own answer, no list read again for it", async () => {
    const state = seedState();
    const { api, log } = recorded(createFakeApi(state));
    const { services } = await renderApp(`/org/${ORG_ID}/dm/agent/${ATLAS_ID}`, { api });
    await settle(10);
    expect(screen().getByRole("heading", { level: 1, name: /Atlas/ })).toBeTruthy();
    expect(log.filter((c) => c === "dms.open")).toHaveLength(1);
    expect(log.filter((c) => c === "dms.list")).toHaveLength(1);
    expect(log.filter((c) => c === "chat.channels")).toHaveLength(1);
    // In the DM list all the same, where the header's search finds it.
    const dms = services.queryClient.getQueryData<DirectMessage[]>(keys.dms(ORG_ID)) ?? [];
    expect(dms.some((d) => d.with.id === ATLAS_ID)).toBe(true);
  });
});

describe("the worst case, measured by CI's geometry in German and Russian too", () => {
  const LONG = "Cerâmicas Pneumoultramicroscopicossilicovulcanoconióticas Artesanais Ltda";
  const PERSON = "Maximiliana Bartolomeu Constantinopla de Albuquerque";
  const long = (state: FakeState) => {
    const org = state.me?.organizations[0];
    if (org) org.name = LONG;
    if (state.me) state.me.user = { ...state.me.user, name: PERSON };
    return state;
  };
  const languages = async (services: Rendered["services"]) => {
    for (const lang of ["de", "ru"] as const) await showIn(services, lang);
    await showIn(services, "pt-BR");
  };
  const closeDialog = async () => {
    await act(async () => fireEvent.keyDown(screen().getAllByRole("dialog").at(-1) as HTMLElement, { key: "Escape" }));
    await settle(4);
  };

  test("the first question, a team's name, the work, its agent and Other, with the longest names", async () => {
    const first = await open(newcomer(true, { name: PERSON }), "/onboarding", 10);
    expect(heading()).toBe(PURPOSE);
    await languages(first.services);
    // The name step with the longest name, its zone's selector open.
    await click(button(/^Continuar/), 8);
    expect(heading()).toBe(NAME);
    await type("Nome", LONG);
    await click(button("Trocar"), 4);
    await languages(first.services);
    cleanup();

    const state = long(settingUp({ held: true }));
    state.connections = [connection("github", "maximiliana-bartolomeu-constantinopla-de-albuquerque")];
    plans(PLANS);
    const r = await open(state);
    expect(heading()).toBe(AREAS);
    await languages(r.services);
    // Ask your AI's dialog: its two groups, then the ask flow on an AI picked there.
    await click(button("Pedir à sua IA"), 12);
    await languages(r.services);
    await click(within(screen().getByRole("dialog")).getByRole("button", { name: "Claude" }), 8);
    await languages(r.services);
    await closeDialog();
    await click(area("Tecnologia"), 20);
    expect(heading()).toBe("Ada, da tecnologia");
    await languages(r.services);
    // The app's picker over the step.
    await click(findApps(), 6);
    expect(screen().getByRole("dialog", { name: "Apps da Ada" })).toBeTruthy();
    await languages(r.services);
    await closeDialog();
    await click(button("Voltar"), 8);
    await click(area("Outro"), 10);
    expect(heading()).toBe(OTHER);
    await type("Nome", "Maximiliana Bartholomew-Fitz");
    await type("O que ele faz?", "Responde às dúvidas dos alunos no fim do dia, com um resumo do que ficou pendente");
    await languages(r.services);
  });

  test("the plan, the AI step and the photo, with the same long names and a long plan", async () => {
    const state = noAiYet(long(settingUp({ held: true, billing: true, step: "agents", area: "support" })));
    plans({
      recommended: "team",
      plans: [{ key: "team", name: "Equipe Profissional Ilimitada Plus", price: "US$ 49,00 + impostos", people: 1284 }],
    });
    const r = await open(state, `/org/${ORG_ID}/onboarding?paid=1&plan=team`, 16);
    expect(heading()).toBe(`O time da ${LONG} começa com a Iara`);
    await languages(r.services);
    const org = state.me?.organizations[0];
    if (org) delete org.standing;
    await refocus();
    expect(heading()).toBe(AI);
    await languages(r.services);
    await click(button("Agora não"), 6);
    await click(within(screen().getByRole("dialog")).getByRole("button", { name: "Continuar sem IA" }), 16);
    expect(heading()).toBe(`Boas-vindas ao time da ${LONG}`);
    await languages(r.services);
  });

  test("a personal workspace's plan for its one agent", async () => {
    const state = long(settingUp({ held: true, step: "agents", personal: true, area: "freelance" }));
    plans(PLANS);
    const r = await open(state);
    expect(heading()).toBe("Os seus agentes começam com o Rui");
    await languages(r.services);
  });

  test("the plan with a discount, with the long names and a long plan", async () => {
    const state = long(settingUp({ held: true, step: "agents", area: "support" }));
    plans(
      {
        recommended: "team",
        plans: [{ key: "team", name: "Equipe Profissional Ilimitada Plus", price: "US$ 12.490,00", people: 1284 }],
      },
      { discount_percent: 30, months: 12, prices: { team: "US$ 8.743,00" } },
    );
    const r = await open(state);
    expect(box().querySelector(".onb-offer__name .ac-chip")?.textContent).toBe("−30% por 12 meses");
    await languages(r.services);
  });

  test("Not now's question and the photo with the plan still to sign, with the long names and a long plan", async () => {
    const state = long(settingUp({ held: true, step: "agents", area: "support" }));
    plans({
      recommended: "team",
      plans: [{ key: "team", name: "Equipe Profissional Ilimitada Plus", price: "US$ 49,00 + impostos", people: 1284 }],
    });
    const r = await open(state);
    // The plan step reads its plans again in each language: the question is asked in each one.
    for (const lang of ["de", "ru", "pt-BR"] as const) {
      await showIn(r.services, lang);
      await settle(8);
      await click(box().querySelector(".onbx__back--text") as HTMLElement, 6);
      snapshot();
      if (lang !== "pt-BR") await closeDialog();
    }
    expect(screen().getByRole("dialog", { name: "Continuar sem um plano?" })).toBeTruthy();
    await click(within(screen().getByRole("dialog")).getByRole("button", { name: "Continuar sem plano" }), 20);
    expect(heading()).toBe(`Boas-vindas ao time da ${LONG}`);
    await languages(r.services);
  });
});

describe("the top of Lodi's DM without its checklist", () => {
  test("with a team and an AI: the greeting and the way to build the team again, no card", async () => {
    const state = withRightHand(seedState());
    await renderApp(`/org/${ORG_ID}/dm/agent/${LODI_ID}`, { api: createFakeApi(state) });
    await settle(10);
    expect(document.body.textContent).toContain(GREETING);
    expect(document.querySelector(".setup-cl")).toBeNull();
    expect(button("Montar o time")).toBeTruthy();
  });
});
