import { afterEach, describe, expect, test } from "bun:test";
import { setupDom } from "@agenteschat/ui/testing/dom";

setupDom();

import { act, cleanup, fireEvent, within } from "@testing-library/react";
import { EmailLetter } from "@/components/EmailLetter";
import { createFakeApi, ENG_ID, type FakeState, ORG_ID, seedState } from "./fake-api";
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

describe("an approval's preview: what will happen, drawn as an attachment's cover", () => {
  test("an email as it will go out: the subject, to whom, its words; its line doesn't say them again", async () => {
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
    const preview = card.querySelector(".rq__preview") as HTMLElement;
    expect(preview.querySelector(".rq-mail__subject")?.textContent).toBe("Seu reembolso foi aprovado");
    expect(preview.querySelector(".rq-mail__to")?.textContent).toBe("cliente@exemplo.com");
    expect(preview.querySelector(".rq-mail__body")?.textContent).toBe(
      "Olá! O reembolso do pedido 4821 foi aprovado hoje.",
    );
    // No label beside a value, and the action's line under it says only what it is.
    expect(preview.querySelector("dt")).toBeNull();
    expect(card.querySelector(".rq__well small")).toBeNull();
    // "Ver o e-mail" shows it whole in the preview's place.
    await click(within(card).getByRole("button", { name: "Ver o e-mail" }));
    expect(card.querySelector(".rq__preview")).toBeNull();
    expect(card.querySelector(".rq__details .email-letter")).not.toBeNull();
  });

  test("an email is shown to its end, with everyone it goes to, without opening its details", async () => {
    const body = Array.from({ length: 40 }, (_, i) => `Linha ${i + 1}`).join("\n");
    const card = await openCard((a) => {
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
    const preview = card.querySelector(".rq__preview") as HTMLElement;
    expect(preview.classList.contains("rq__preview--whole")).toBe(true);
    expect(preview.querySelector(".rq-mail__body")?.textContent).toBe(body);
    expect(preview.textContent).toContain("copia@exemplo.com");
    expect(preview.textContent).toContain("oculta@exemplo.com");
    // what a held mail carries besides, by its name, and that it answers something is its agent's word
    expect(preview.textContent).toContain("threadId: 18c");
    expect(preview.textContent).toContain("O agente diz que isto responde à conversa “Horas”</b>. Verificado. <b>“”");
  });

  test("a held call that is no mail shows its tool and every value that will be sent, however deep, before it is opened", async () => {
    const card = await openCard((a) => {
      a.tool = "our_door_googleads___mutate";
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
    const names = [...card.querySelectorAll(".rq__preview--whole .held-call li")].map((li) =>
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
    expect(card.querySelector(".rq__well")).not.toBeNull();
  });

  test("nothing to draw: no preview, the action's line", async () => {
    const card = await openCard((a) => {
      a.params = {};
    });
    expect(card.querySelector(".rq__preview")).toBeNull();
    expect(card.querySelector(".rq__well")).not.toBeNull();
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
