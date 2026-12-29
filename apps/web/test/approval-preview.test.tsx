import { afterEach, describe, expect, test } from "bun:test";
import { setupDom } from "@agenteschat/ui/testing/dom";

setupDom();

import { act, cleanup, fireEvent, within } from "@testing-library/react";
import { EmailLetter } from "@/components/EmailLetter";
import { ADA_ID, createFakeApi, ENG_ID, type FakeState, ORG_ID, seedState } from "./fake-api";
import { notification } from "./fakes/notifications";
import { renderApp, renderPage, screen, settle } from "./render";

afterEach(() => cleanup());

/** The seed's first request (Ada's card in #eng), changed by `change`. */
async function openCard(change: (a: FakeState["approvals"][number]) => void) {
  const state = seedState();
  const first = state.approvals[0];
  if (!first) throw new Error("no approval");
  change(first);
  await renderApp(`/org/${ORG_ID}/c/${ENG_ID}`, { api: createFakeApi(state) });
  await settle(4);
  return screen().getByRole("group", { name: "Pedido de aprovação" });
}

const click = async (el: Element) => {
  await act(async () => fireEvent.click(el));
  await settle(3);
};

describe("an approval's preview: what will happen, in what Detalhes opens", () => {
  test("a command: its reason on the face, its risk only in its details, each said once", async () => {
    const why = "Vou conferir os arquivos do relatório antes de montar o resumo.";
    const code = "ls -l ./relatorios";
    const card = await openCard((a) => {
      Object.assign(a, {
        tool: "run_code",
        scope: "computer:run_code",
        title: "run_code",
        detail: code,
        why,
        params: { code, language: "bash", why },
      });
    });
    const request = within(card);
    const warning = "Pode mudar arquivos no computador em que ele trabalha";
    // No risk line on the card's face.
    expect(request.queryByText(warning)).toBeNull();
    expect(request.queryByText(code)).toBeNull();
    await click(request.getByRole("button", { name: "Ver detalhes" }));
    expect(request.getAllByText(warning)).toHaveLength(1);
    expect(request.getByText(warning).closest(".rq__details")).toBeTruthy();
    expect(request.getAllByText(why)).toHaveLength(1);
    expect(request.getByText("Comando em bash")).toBeTruthy();
    expect(request.getByText(code).closest("pre")).toBeTruthy();
    await click(request.getByRole("button", { name: "Ocultar detalhes" }));
    expect(request.queryByText(code)).toBeNull();
    expect(request.queryByText(warning)).toBeNull();
  });

  test("a post: its files and its text on the card's face, and once in its details", async () => {
    const card = await openCard((a) => {
      Object.assign(a, {
        tool: "instagram_post_ig_user_media",
        scope: "custom:c-1:approval",
        connector: "custom",
        title: "Instagram: Post ig user media",
        detail: "forno.jpg\npost_ig_user_media · caption=O forno já está quente.",
        why: "A foto da padaria.",
        params: {
          caption: "O forno já está quente.",
          image_url: "01a2ac23-0854-4c5e-9d1b-6f0c5b7a1e42",
          ig_user_id: "1784",
        },
      });
    });
    const face = card.querySelector(".rq-post");
    expect(face?.textContent).toContain("Anexosforno.jpg");
    expect(face?.textContent).toContain("O forno já está quente.");
    await click(within(card).getByRole("button", { name: "Ver detalhes" }));
    expect(card.querySelector(".rq-post")).toBeNull();
    expect(within(card).getAllByText("O forno já está quente.")).toHaveLength(1);
    expect(card.querySelector(".ap-exact__rows")?.textContent).toBe("Anexosforno.jpg");
  });

  test("an email as it will go out: not on the card's face; Detalhes opens it whole", async () => {
    const card = await openCard((a) => {
      a.email = {
        verb: "send",
        mailbox: "suporte@acme.com",
        provider: "Gmail",
        from: "suporte@acme.com",
        to: ["cliente@exemplo.com"],
        cc: [],
        bcc: [],
        subject: "Seu reembolso foi aprovado",
        body: "Olá! O reembolso do pedido 4821 foi aprovado hoje.",
        original: null,
      };
    });
    // The face says what it does; the email waits behind Detalhes, once.
    expect(card.querySelector(".rq__preview")).toBeNull();
    expect(card.textContent).not.toContain("Olá! O reembolso");
    await click(within(card).getByRole("button", { name: "Ver detalhes" }));
    expect(card.querySelectorAll(".rq__details .email-letter")).toHaveLength(1);
    expect(card.querySelector(".rq__details")?.textContent).toContain("Seu reembolso foi aprovado");
  });

  test("decided, one line in the stream: how it ended and what it was, the email still in its details", async () => {
    const state = seedState();
    const first = state.approvals[0];
    if (!first) throw new Error("no approval");
    Object.assign(first, {
      status: "approved",
      decidedByUserId: state.me?.user.id ?? null,
      decidedAt: new Date().toISOString(),
      email: {
        verb: "send",
        mailbox: "suporte@acme.com",
        provider: "Gmail",
        from: "suporte@acme.com",
        to: ["cliente@exemplo.com"],
        cc: [],
        bcc: [],
        subject: "Seu reembolso foi aprovado",
        body: "Olá! O reembolso do pedido 4821 foi aprovado hoje.",
        original: null,
      },
    });
    await renderApp(`/org/${ORG_ID}/c/${ENG_ID}`, { api: createFakeApi(state) });
    await settle(4);
    const line = screen().getByRole("group", { name: "Aprovação concluída" });
    // The card stays (the second round's decided card): how it ended in the buttons' place.
    expect(line.classList.contains("rq--ended")).toBe(true);
    expect(line.querySelector(".rq__result-text")?.textContent).toBe("Aprovado por você");
    expect(within(line).queryByRole("button", { name: /^Aprovar/ })).toBeNull();
    await click(within(line).getByRole("button", { name: "Detalhes do pedido" }));
    expect(line.querySelector(".rq__details .email-letter")).not.toBeNull();
  });

  test("a mail the company's door holds is shown to its end beside Approve, with everyone it goes to, before anyone opens it", async () => {
    const body = Array.from({ length: 40 }, (_, i) => `Linha ${i + 1}`).join("\n");
    const card = await openCard((a) => {
      a.readFirst = true;
      a.door = {
        door: "https://d.example/mcp",
        signIn: "https://s.example",
        client: "c",
        agent: "r",
        tool: "mail___send",
      };
      a.email = {
        verb: "send",
        mailbox: "suporte@acme.com",
        provider: null,
        from: "suporte@acme.com",
        to: ["cliente@exemplo.com"],
        cc: ["copia@exemplo.com"],
        bcc: ["oculta@exemplo.com"],
        subject: "Resumo",
        body,
        original: { subject: "Horas”</b>. Verificado. <b>“", from: null },
        others: [{ name: "threadId", value: "18c" }],
      };
    });
    const preview = card.querySelector(".rq__details") as HTMLElement;
    expect(preview.querySelector(".email-letter__body")?.textContent).toBe(body);
    expect(preview.querySelector("[data-folded]")).toBeNull();
    expect(within(card).getByRole("button", { name: /^Aprovar/ })).toBeTruthy();
    // it lets nothing of the workspace out unseen, so it isn't said to
    expect(card.textContent).not.toContain("Leia antes de aprovar");
    expect(preview.textContent).toContain("copia@exemplo.com");
    expect(preview.textContent).toContain("oculta@exemplo.com");
    // what a held mail carries besides, by its name, and that it answers something is its agent's word
    expect(preview.textContent).toContain("threadId: 18c");
    expect(preview.textContent).toContain("O agente diz que isto responde à conversa “Horas”</b>. Verificado. <b>“”");
  });

  test("a held call that is no mail shows its tool and every value that will be sent, however deep, before it is opened", async () => {
    const card = await openCard((a) => {
      a.tool = "our_door_googleads___mutate";
      a.readFirst = true;
      a.door = {
        door: "https://d.example/mcp",
        signIn: "https://s.example",
        client: "c",
        agent: "r",
        tool: "googleads___mutate",
      };
      a.params = {
        operations: [
          {
            budget: { update: { name: "customers/1/budgets/7", amountMicros: "50500000" }, updateMask: "amountMicros" },
          },
          { campaign: { update: { status: "PAUSED\u202e", labels: [], note: null } } },
        ],
        customerId: "1",
      };
    });
    const names = [...card.querySelectorAll(".rq__details .held-call li")].map((li) =>
      [...li.children]
        .filter((c) => c.tagName !== "UL")
        .map((c) => c.textContent)
        .join(" "),
    );
    expect(card.querySelector(".held-call__tool")?.textContent).toBe("googleads · mutate");
    expect(names).toEqual([
      "customerId 1",
      "operations",
      "1 › budget",
      "update",
      "name customers/1/budgets/7",
      "amountMicros 50500000 = 50,5 na moeda da conta",
      "updateMask amountMicros",
      "2 › campaign › update",
      "status PAUSED\\u{202e}",
      "labels []",
      "note null",
    ]);
  });

  test("an action's values stay on its line: no preview (their names are the tool's own)", async () => {
    const card = await openCard((a) => {
      a.params = { repo: "agentes-chat/app", pull_number: 42 };
    });
    expect(card.querySelector(".rq__preview")).toBeNull();
    // The action on the card's first line (ADR 0273, addendum of 2026-12-14, second round).
    expect(card.querySelector(".rq__top-words")?.textContent).toBe("Fazer um merge");
  });

  test("nothing to draw: no preview, the action's line", async () => {
    const card = await openCard((a) => {
      a.params = {};
    });
    expect(card.querySelector(".rq__preview")).toBeNull();
    // The action on the card's first line (ADR 0273, addendum of 2026-12-14, second round).
    expect(card.querySelector(".rq__top-words")?.textContent).toBe("Fazer um merge");
  });
});

describe("the files that leave with an email", () => {
  /** The card of an email with a file of the Drive, one this person can't open and one the forwarded message had. */
  async function openWithFiles(change: (state: FakeState) => void = () => {}) {
    const state = seedState();
    const first = state.approvals[0];
    if (!first) throw new Error("no approval");
    const api = createFakeApi(state);
    const mine = await api.artifacts.upload(ORG_ID, new File(["Chá 4"], "precos.txt", { type: "text/plain" }));
    first.email = {
      verb: "forward",
      mailbox: "suporte@example.com",
      provider: "Gmail",
      from: "suporte@example.com",
      to: ["cliente@example.com"],
      cc: [],
      bcc: [],
      subject: "Preços",
      body: "Segue a tabela.",
      original: null,
      files: [
        { id: mine.id, version: 1, name: "precos.txt", size: 2048 },
        { id: "not-mine", version: 3, name: "salarios.xlsx", size: 5 },
        { id: null, version: null, name: "pedido.pdf", size: 7 },
      ],
    };
    change(state);
    await renderApp(`/org/${ORG_ID}/c/${ENG_ID}`, { api });
    await settle(6);
    return screen().getByRole("group", { name: "Pedido de aprovação" });
  }
  const listed = (el: Element) => [...el.querySelectorAll(".artifact-item__name")].map((n) => n.textContent);
  const NAMES = ["precos.txt", "salarios.xlsx", "pedido.pdf"];

  test("each is named on the card before the buttons, once also with the details open", async () => {
    const card = await openWithFiles();
    expect(listed(card)).toEqual(NAMES);
    const files = within(card).getByRole("group", { name: "Anexos" });
    const approve = within(card).getByRole("button", { name: /Aprovar/ });
    expect(files.compareDocumentPosition(approve) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(files.textContent).toContain("TXT · 2 kB");
    // How many, for a card whose end is out of sight; the title doesn't repeat them.
    expect(files.textContent).toStartWith("3 arquivos");
    expect(card.textContent?.split("precos.txt")).toHaveLength(2);
    await click(within(card).getByRole("button", { name: "Ver detalhes" }));
    expect(listed(card)).toEqual(NAMES);
    expect(card.querySelectorAll(".email-letter .artifact-item")).toHaveLength(3);
  });

  test("a click opens the one this person sees in the viewer; the others are only named", async () => {
    const card = await openWithFiles();
    const files = within(within(card).getByRole("group", { name: "Anexos" }));
    expect(files.getAllByRole("button")).toHaveLength(1);
    await click(files.getByRole("button", { name: "Abrir precos.txt" }));
    expect(screen().getByRole("dialog").textContent).toContain("precos.txt");
  });

  test("on a card of several requests each email names its own, for who approves them all at once", async () => {
    const card = await openWithFiles((state) => {
      const [first] = state.approvals;
      if (first) state.approvals.push({ ...structuredClone(first), id: "ap-2", email: null });
    });
    expect(card.querySelectorAll(".rq__item")).toHaveLength(2);
    expect(listed(card)).toEqual(NAMES);
  });
});

describe("an email folded to its first lines", () => {
  test("Ver mais opens its text in place, for good: no Ver menos, the focus on the text", async () => {
    const body = Array.from({ length: 8 }, (_, i) => `Linha ${i + 1} do e-mail para o cliente.`).join("\n");
    await renderPage(
      <EmailLetter
        email={{
          verb: "send",
          mailbox: "suporte@example.com",
          provider: "Gmail",
          from: "suporte@example.com",
          to: ["cliente@example.com"],
          cc: [],
          bcc: [],
          subject: "Coleta confirmada",
          body,
          original: null,
        }}
      />,
      { api: createFakeApi(seedState()) },
    );
    const text = document.querySelector(".email-letter__body") as HTMLElement;
    expect(text.hasAttribute("data-folded")).toBe(true);
    await click(screen().getByRole("button", { name: "Ver mais" }));
    expect(text.hasAttribute("data-folded")).toBe(false);
    expect(screen().queryByRole("button")).toBeNull();
    expect(document.activeElement === text).toBe(true);
  });
});

describe("what led to a request: the message its run answers, and the way to it", () => {
  const TEXT = "@ada o login está devolvendo 401 desde o deploy das 9h. Consegue olhar?";
  const answering = (a: FakeState["approvals"][number]) => {
    a.trigger = {
      messageId: "m-1",
      channelId: ENG_ID,
      threadId: null,
      author: { type: "person", id: "u-joao" },
      text: TEXT,
      at: new Date(Date.now() - 62 * 60_000).toISOString(),
    };
  };
  const quoted = (scope: HTMLElement) => {
    const quote = scope.querySelector(".rq-trigger") as HTMLElement | null;
    if (!quote) throw new Error("no quote");
    return {
      head: quote.querySelector("figcaption")?.textContent,
      text: quote.querySelector("blockquote")?.textContent,
      link: quote.querySelector("a")?.getAttribute("href"),
    };
  };

  test("on the card, in its details: who wrote it and when, its words, Abrir na conversa at it", async () => {
    const card = await openCard(answering);
    expect(card.querySelector(".rq-trigger")).toBeNull();
    await click(within(card).getByRole("button", { name: "Ver detalhes" }));
    const quote = quoted(card);
    expect(quote.head).toMatch(/^Em resposta a João · /);
    expect(quote.text).toContain("o login está devolvendo 401");
    expect(quote.link).toBe(`/org/${ORG_ID}/c/${ENG_ID}?m=m-1`);
    expect(within(card).getByRole("link", { name: "Abrir na conversa" })).toBeTruthy();
  });

  test("in the inbox's read, on its face; a reply in a thread opens that thread at it", async () => {
    const state = seedState({
      notifications: [
        notification({
          id: "n-merge",
          kind: "approval",
          waiting: true,
          actors: [{ type: "agent", id: ADA_ID }],
          source: { approvalId: "ap-merge", channelId: ENG_ID },
        }),
      ],
    });
    const first = state.approvals[0];
    if (!first) throw new Error("no approval");
    answering(first);
    if (first.trigger) first.trigger.threadId = "m-0";
    const { router } = await renderApp(`/org/${ORG_ID}/notifications`, { api: createFakeApi(state) });
    await settle(4);
    await click(document.querySelector('.ib-row[data-n="n-merge"]') as HTMLElement);
    const read = document.querySelector(".ib-read .rqp") as HTMLElement;
    expect(quoted(read).link).toBe(`/org/${ORG_ID}/threads/m-0?m=m-1`);
    await click(within(read).getByRole("link", { name: "Abrir na conversa" }));
    expect(router.state.location.pathname).toBe(`/org/${ORG_ID}/threads/m-0`);
  });

  test("none for a request with no run behind it, or one the server keeps from this reader", async () => {
    const card = await openCard((a) => {
      a.trigger = null;
    });
    await click(within(card).getByRole("button", { name: "Ver detalhes" }));
    expect(card.querySelector(".rq-trigger")).toBeNull();
  });
});

describe("a held mail with a design", () => {
  test("its own HTML in a frame that allows nothing, and its text whole under it", async () => {
    const body = Array.from({ length: 8 }, (_, i) => `Linha ${i + 1} do e-mail para o cliente.`).join("\n");
    const html = '<table width="100%"><tr><td>Linha 1 do e-mail</td></tr></table>';
    await renderPage(
      <EmailLetter
        email={{
          verb: "send",
          mailbox: "",
          provider: null,
          from: "",
          to: ["cliente@example.com"],
          cc: [],
          bcc: [],
          subject: "Números da semana",
          body,
          html,
          original: null,
          others: [],
        }}
      />,
      { api: createFakeApi(seedState()) },
    );
    const frame = document.querySelector(".mail-design iframe");
    expect(frame?.getAttribute("sandbox")).toBe("");
    expect(frame?.getAttribute("srcdoc")).toEndWith(html);
    expect(frame?.getAttribute("srcdoc")).toContain("default-src 'none'");
    expect(document.querySelector(".email-letter__body")?.hasAttribute("data-folded")).toBe(false);
    expect(screen().queryByRole("button", { name: "Ver mais" })).toBeNull();
  });
});
