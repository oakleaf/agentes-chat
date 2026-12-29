import { describe, expect, test } from "bun:test";
import { resources, serverTranslator } from "@agenteschat/i18n";
import { LOCALE_CODES } from "@agenteschat/i18n/locale";
import { QueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import i18next from "i18next";
import { ApiError, type Approval, type ApprovalEmail, type ApproveAlwaysOff, cacheApproval, keys } from "../src/index";
import { approvalPhase } from "../src/lib/approval-card";
import {
  aheadPhase,
  alwaysOffAtLevel,
  approvalEndedAt,
  approvalRisk,
  approvalTraits,
  approveAlwaysOffered,
  emailTitleWords,
  PLAN_ANSWER_TOOL,
  planAskOf,
} from "../src/lib/approval-kind";
import { approvalOriginShort } from "../src/lib/approval-origin";
import { approvalDetail, approvalText } from "../src/lib/approval-review";
import {
  actionName,
  aheadEndLine,
  alwaysRoutineName,
  approvalAsked,
  approvalAskLine,
  approvalDoing,
  approvalGroupWaitsFor,
  approvalLetter,
  approvalLetterTo,
  approvalPostFiles,
  approvalReadsOnly,
  approvalRuleServer,
  approvalRuleWords,
  approvalTitle,
  approvalValues,
  approvalWaitsFor,
  approveAlwaysHint,
  approveAlwaysLabel,
  approveAlwaysOffWhy,
  approveAlwaysSeveralHint,
  approveAlwaysWords,
  askKindWords,
  decisionOutcome,
  ownActionName,
  requesterDecidesLine,
} from "../src/lib/approval-words";
import { knownErrorText } from "../src/lib/errors";

const email = (over: Partial<ApprovalEmail> = {}): ApprovalEmail => ({
  verb: "draft",
  mailbox: "support@acme.com",
  provider: "iCloud",
  from: "support@acme.com",
  to: ["ana@acme.com"],
  cc: [],
  bcc: [],
  subject: "Re: Question",
  body: "Thanks!",
  original: { subject: "Question", from: "ana@acme.com" },
  ...over,
});

describe("a mail approval in words", () => {
  test("a reply draft, a draft, a draft to nobody yet", () => {
    expect(emailTitleWords(email())).toEqual({
      key: "approval.email.title.draftReply",
      values: { to: "ana@acme.com", more: 0 },
    });
    expect(emailTitleWords(email({ original: null })).key).toBe("approval.email.title.draft");
    expect(emailTitleWords(email({ to: [] })).key).toBe("approval.email.title.draftNoTo");
  });

  test("sends count everyone it goes to", () => {
    expect(
      emailTitleWords(email({ verb: "send", original: null, cc: ["bia@acme.com"], bcc: ["boss@acme.com"] })),
    ).toEqual({ key: "approval.email.title.sendMore", values: { to: "ana@acme.com", more: 2 } });
    expect(emailTitleWords(email({ verb: "reply" })).key).toBe("approval.email.title.reply");
  });

  test("its title names every file that leaves, in any language", () => {
    const files = ["salaries.xlsx", "plan.pdf"].map((name, i) => ({ id: `f-${i}`, version: 1, name, size: 5 }));
    const send = { tool: "mail_own_send", title: "Send email", params: {} };
    for (const lng of LOCALE_CODES) {
      const title = approvalTitle(serverTranslator(lng) as unknown as TFunction, {
        ...send,
        email: email({ verb: "send", files }),
      });
      expect([lng, title]).toEqual([lng, expect.stringMatching(/ana@acme\.com.*salaries\.xlsx, plan\.pdf$/)]);
    }
  });

  test("one recipient never reads 'and 0 more', in any language", () => {
    for (const lng of LOCALE_CODES) {
      const instance = i18next.createInstance();
      void instance.init({ lng, fallbackLng: "en", resources, initAsync: false });
      for (const verb of ["send", "reply", "forward"] as const) {
        const one = emailTitleWords(email({ verb }));
        const two = emailTitleWords(email({ verb, cc: ["bia@acme.com"] }));
        const say = (w: typeof one) => String(instance.t(w.key, w.values as never));
        expect({ lng, verb, one: /\d/.test(say(one)) }).toEqual({ lng, verb, one: false });
        expect({ lng, verb, two: say(two).includes("1") }).toEqual({ lng, verb, two: true });
      }
    }
  });

  test("where it came from, short", () => {
    expect(approvalOriginShort({ origin: { kind: "routine", routineId: "r", routineName: "Vigiar e-mails" } })).toEqual(
      {
        key: "approval.originShort.routine",
        values: { name: "Vigiar e-mails" },
      },
    );
    expect(approvalOriginShort({ origin: { kind: "unattended" } })?.key).toBe("approval.originShort.unattended");
    expect(approvalOriginShort({ origin: null })).toBeNull();
  });
});

describe("Aprovar sempre in words", () => {
  /** No translations: each word falls back to the default the code gives, else its key. */
  const t = ((key: string, o?: { defaultValue?: string }) =>
    o && "defaultValue" in o ? o.defaultValue : key) as unknown as TFunction;

  test("an action's slug without its articles, its app after it; the tool itself when it wraps none", () => {
    expect(actionName(t, "GITHUB_CREATE_AN_ISSUE_COMMENT")).toBe("Create issue comment (GitHub)");
    // A slug leads with its verb, even when its last word could be one too.
    expect(actionName(t, "LINKEDIN_PUBLISH_POST")).toBe("Publish post (LinkedIn)");
    expect(approveAlwaysWords(t, { approveAlways: { tool: "X", actions: ["GITHUB_ADD_A_LABEL", "SLACK_X"] } })).toBe(
      "Add label (GitHub), X (Slack)",
    );
    expect(approveAlwaysWords(t, { approveAlways: { tool: "close_ticket", actions: [] } })).toBe("Close ticket");
    expect(approveAlwaysWords(t, { approveAlways: null })).toBe("");
    expect(ownActionName(t, "GITHUB_CREATE_AN_ISSUE_COMMENT")).toBe("Create issue comment (GitHub)");
    expect(ownActionName(t, "close_ticket")).toBe("Close ticket");
    expect(approvalRuleWords(t, { tool: "close_ticket", action: "", toolLabel: "Fechar chamado" })).toBe(
      "Fechar chamado",
    );
  });

  test("a command kept for the agent says the command; its rule is the agent's computer's", () => {
    const say = ((key: string, o?: Record<string, unknown>) =>
      `${key} ${JSON.stringify(o ?? {})}`) as unknown as TFunction;
    const approval = { approveAlways: { tool: "command", actions: ["gh issue create"] } };
    expect(approveAlwaysWords(say, approval)).toBe("gh issue create");
    expect(approveAlwaysHint(say, approval, "Ada")).toBe(
      'approval.always.noteCommand {"name":"Ada","context":"female","actions":"gh issue create","target":""}',
    );
    const rule = { tool: "command", action: "gh issue create", toolLabel: "command", connectionId: null, server: null };
    expect(approvalRuleWords(say, rule)).toBe("gh issue create");
    expect(approvalRuleServer(say, rule)).toBe("approval.always.computer {}");
  });

  test("a remembered push says its branch and repository, never a slug made of them", () => {
    const say = ((key: string, o?: Record<string, unknown>) => `${key} ${JSON.stringify(o)}`) as unknown as TFunction;
    const words = 'approval.always.pushTo {"repo":"acme/app","branch":"ana/fix"}';
    expect(
      approveAlwaysWords(say, { approveAlways: { tool: "request_branch_push", actions: ["acme/app:ana/fix"] } }),
    ).toBe(words);
    expect(approvalRuleWords(say, { tool: "request_branch_push", action: "acme/app:ana/fix", toolLabel: "x" })).toBe(
      words,
    );
  });

  test("where it isn't offered, the refusal in the person's words", () => {
    const refusal = new ApiError(409, "approval.always_unavailable", "This request can't be approved for good");
    expect(knownErrorText(t, refusal)).toBe("errors.approval.alwaysUnavailable");
  });
});

describe("an approval's values", () => {
  test("labeled in words, numbers in the locale's format, the first ones only where a list asks for a few", () => {
    const goal = (month: string) => ({
      params: { role: "seller", month, revenue_goal: 97000.5, year: 2026 },
      connector: "panel",
      email: null,
    });
    expect(approvalValues(goal("2026-10"), { locale: "pt-BR" })).toEqual([
      ["Role", "seller"],
      ["Month", "2026-10"],
      ["Revenue goal", "97.000,5"],
      ["Year", "2026"],
    ]);
    expect(approvalValues(goal("2026-11"), { locale: "en" })[2]).toEqual(["Revenue goal", "97,000.5"]);
    expect(approvalValues({ params: { a: 1, b: 2, c: 3, d: 4, e: 5 }, connector: "x" }, { max: 4 })).toEqual([
      ["A", "1"],
      ["B", "2"],
      ["C", "3"],
      ["D", "4"],
    ]);
  });

  test("on an engine whose Intl takes useGrouping as a boolean (Hermes), a year still reads as is", () => {
    const Real = Intl.NumberFormat;
    function hermes(locale?: string | string[], options?: Intl.NumberFormatOptions) {
      return new Real(locale, options && { ...options, useGrouping: Boolean(options.useGrouping ?? true) });
    }
    Intl.NumberFormat = hermes as unknown as typeof Intl.NumberFormat;
    try {
      expect(approvalValues({ params: { year: 2026, revenue: 97000 }, connector: "x" }, { locale: "pt-BR" })).toEqual([
        ["Year", "2026"],
        ["Revenue", "97.000"],
      ]);
    } finally {
      Intl.NumberFormat = Real;
    }
  });

  test("a list of names is one value: whole in the details, cut on a card, never left out", () => {
    const branches = ["feat/login-google", "fix/old-header", "chore/bump-deps", "spike/x", "feat/y", "old-1", "old-2"];
    const a = { params: { repo: "acme/app", branches }, connector: "github", email: null };
    expect(approvalValues(a, { long: true })).toEqual([
      ["Repo", "acme/app"],
      ["Branches", branches.join(", ")],
    ]);
    const [, card] = approvalValues(a);
    expect(card?.[0]).toBe("Branches");
    expect(card?.[1]).toHaveLength(60);
    expect(card?.[1].startsWith("feat/login-google, fix/old-header, chore/bump-deps")).toBe(true);
    expect(card?.[1].endsWith("…")).toBe(true);
    expect(approvalValues({ params: { repo: "acme/app", branches: ["a", "b"] }, connector: "github" })).toEqual([
      ["Repo", "acme/app"],
      ["Branches", "a, b"],
    ]);
    // A list of objects says nothing on a card; the details show it as it is sent.
    const listed = { params: { tools: [{ slug: "X" }] }, connector: "x" };
    expect(approvalValues(listed)).toEqual([]);
    expect(approvalValues(listed, { long: true })).toEqual([["Tools", '[{"slug":"X"}]']]);
  });

  test("a card leaves out a bare id, a Drive file's with the format it goes as too; the details keep it", () => {
    const id = "0199c0de-1111-7222-8333-444455556666";
    for (const file of [id, `${id}.pdf`, `file ${id}.docx`, [`${id}.png`, id]]) {
      const a = { params: { chat_id: "5150", file }, connector: "telegram" };
      expect(approvalValues(a)).toEqual([["Chat id", "5150"]]);
      expect(approvalValues(a, { long: true })).toHaveLength(2);
    }
    expect(approvalValues({ params: { file: "plan.pdf" }, connector: "telegram" })).toEqual([["File", "plan.pdf"]]);
  });

  test("the details leave nothing out: empty values, what is inside an object, direction characters", () => {
    const params = {
      name: "list_records",
      body: "",
      milestone: null,
      labels: [],
      to: "a",
      filter: { to: "b", range: { from: 1 } },
      file: "x\u202egpj.exe",
    };
    expect(approvalValues({ tool: "crm_update_record", params, connector: "crm" }, { long: true })).toEqual([
      ["Name", "list_records"],
      ["Body", ""],
      ["Milestone", ""],
      ["Labels", ""],
      ["To", "a"],
      ["Filter › To", "b"],
      ["Filter › Range", '{"from":1}'],
      ["File", "x\\u{202e}gpj.exe"],
    ]);
  });
});

describe("an approval's title", () => {
  const lang = (lng: string) => {
    const instance = i18next.createInstance();
    void instance.init({ lng, fallbackLng: "en", resources, initAsync: false, interpolation: { escapeValue: false } });
    return instance.t;
  };
  const pt = lang("pt-BR");
  const en = lang("en");
  const comment = { tool: "add_issue_comment", params: {}, email: null, connector: "github" };

  test("a plan ask names whom it would answer and whose plan, in the reader's language", () => {
    const ask = {
      tool: PLAN_ANSWER_TOOL,
      title: "Answer Bia Example with Nora Example's plan",
      email: null,
      params: { accountId: "a1", personId: "u1", personName: "Bia Example", ownerName: "Nora Example", plan: "Claude" },
    };
    expect(planAskOf(ask)).toEqual({
      personId: "u1",
      personName: "Bia Example",
      ownerName: "Nora Example",
      plan: "Claude",
    });
    expect(planAskOf(comment as never)).toBeNull();
    expect(approvalTitle(en, ask)).toBe("Answer Bia Example with Nora Example's plan");
    expect(approvalTitle(pt, ask)).toBe("Responder Bia Example com o plano de Nora Example");
    // A routine's run asks for its creator, and its title names the routine.
    const routine = { ...ask, origin: { kind: "routine" as const, routineId: "r1", routineName: "Weekly digest" } };
    expect(approvalTitle(en, routine)).toBe("Run the routine “Weekly digest” for Bia Example with Nora Example's plan");
    expect(approvalTitle(pt, routine)).toBe(
      "Rodar a rotina «Weekly digest» para Bia Example com o plano de Nora Example",
    );
  });

  test("a server title that is only the tool's name reads as the tool in words, bare or after the connector", () => {
    // A tool the catalog knows, by its words (`tool-labels.ts`).
    expect(approvalTitle(pt, { ...comment, title: "GitHub: add_issue_comment" })).toBe("Comentar numa issue");
    expect(approvalTitle(pt, { ...comment, title: "add_issue_comment" })).toBe("Comentar numa issue");
    expect(approvalTitle(en, { ...comment, title: "GitHub: add_issue_comment" })).toBe("Comment on an issue");
    // One it doesn't, built from its verb and nouns.
    const other = { ...comment, tool: "add_issue_tags", title: "GitHub: add_issue_tags" };
    expect(approvalTitle(pt, other)).toBe("Adicionar etiquetas da issue");
  });

  test("a catalog action says what it touches in the person's words", () => {
    const merge = { tool: "github_merge_pull_request", connector: "github", email: null };
    const params = { pullNumber: 42, owner: "acme", repo: "app" };
    // The repository is said where it acts, under the title (ADR 0273).
    expect(approvalTitle(pt, { ...merge, title: "Merge PR #42 in acme/app", params })).toBe("Fazer merge do PR #42");
    expect(
      approvalTitle(pt, {
        tool: "github_actions_run_trigger",
        connector: "github",
        email: null,
        title: "Run deploy in acme/app",
        params: { method: "deploy", owner: "acme", repo: "app" },
      }),
    ).toBe("Rodar deploy em acme/app");
    const edit = { tool: "github_update_pull_request", title: "GitHub: update_pull_request" };
    const body = { owner: "acme", repo: "app", pull_number: 128, body: "What changes" };
    expect(approvalTitle(pt, { ...merge, ...edit, params: body })).toBe("Atualizar a descrição do PR #128");
    const code = { tool: "run_code", connector: null, title: "Run python code", params: { language: "python" } };
    expect(approvalTitle(pt, { ...merge, ...code })).toBe("Executar um comando");
    const signs = { ...code, title: "Use the certificate ACME_SIGNING", params: { keys: ["ACME_SIGNING"] } };
    expect(approvalTitle(pt, { ...merge, ...signs })).toBe("Usar o certificado ACME_SIGNING");
  });

  test("after a lead, our own words go on in lower case; the agent's and the server's stay as written", () => {
    const merge = { tool: "github_merge_pull_request", connector: "github", email: null };
    const params = { pullNumber: 42, owner: "acme", repo: "app" };
    const asked = { ...merge, title: "Merge PR #42 in acme/app", params };
    expect(approvalAsked(pt, asked, "pt-BR")).toBe("fazer merge do PR #42");
    expect(approvalAsked(en, asked, "en")).toBe("merge PR #42");
    // A mission's request, in our words around its target.
    const own = { tool: "request_approval", email: null, connector: null };
    const deploy = { ...own, title: "Deploy the shop", params: { action: "deploy", target: "the shop" } };
    expect(approvalAsked(en, deploy, "en")).toBe("deploy the shop");
    // The agent's own summary leads with a name.
    const summary = "Bia Example gets the refund she asked for";
    expect(approvalAsked(en, { ...own, title: summary, params: { summary } }, "en")).toBe(summary);
    // A title only the server knows.
    const server = { tool: "atlas_weekly", title: "Atlas weekly digest", params: {}, email: null, connector: null };
    expect(approvalAsked(en, server, "en")).toBe(approvalTitle(en, server));
  });

  test("what the server named in English reads in the person's words", () => {
    const title = (tool: string, title: string, params = {}, connector: string | null = null) =>
      approvalTitle(pt, { tool, title, params, email: null, connector });
    expect(title("request_approval", "Roll back prod", { action: "rollback", target: "prod" })).toBe("Reverter prod");
    expect(title("vault_make_password", "Make a password")).toBe("Criar uma senha");
    expect(title("pg_analytics_query", "Query Analytics · prod")).toBe("Consultar Analytics · prod");
    expect(title("slack_send_message", "Slack: Send message", {}, "custom")).toBe("Enviar uma mensagem para fora");
    // The app's own message to a person of the workspace leaves nothing: never "para fora", nor a risky send.
    expect(title("send_dm", "Message bea", { person: "bea", text: "oi" })).toBe("Enviar mensagem direta");
    expect(approvalRisk({ tool: "send_dm", scope: "" })).toBe("normal");
    expect(approvalRisk({ tool: "slack_send_dm", scope: "" })).toBe("high");
    // A connection named for sending makes none of its tools a send: only the tool's own name counts.
    const broadcast = { tool: "millionsend_create_broadcast", scope: "custom:c1:write", params: {} };
    expect(approvalRisk({ ...broadcast, connector: "millionsend" })).toBe("normal");
    expect(approvalTraits({ ...broadcast, connector: "millionsend" })).toEqual([]);
    expect(approvalRisk({ ...broadcast, connector: "custom", title: "MillionSend: Create broadcast" })).toBe("normal");
    expect(approvalRisk({ ...broadcast, tool: "millionsend_send_broadcast", connector: "millionsend" })).toBe("high");
    // A connector id is matched as itself, never as a pattern.
    expect(approvalRisk({ ...broadcast, tool: "mail.x_send_it", connector: "mail.x" })).toBe("high");
    expect(approvalRisk({ ...broadcast, tool: "c++_create_it", connector: "c++" })).toBe("normal");
    expect(title("slack_2_list_channels", "Slack (Acme): List channels", {}, "custom")).toBe("Listar canais");
    expect(
      title("crm_COMPOSIO_MULTI_EXECUTE_TOOL", "CRM: GITHUB_CREATE_AN_ISSUE, SLACK_LIST_CHANNELS", {}, "custom"),
    ).toBe("Criar issue (GitHub), Listar canais (Slack)");
  });

  test("a deletion names what goes when the call carries it, and stays general when it doesn't", () => {
    const title = (params: Record<string, unknown>) =>
      approvalTitle(pt, { tool: "secrets_delete", title: "Secrets: Delete", params, email: null, connector: "custom" });
    expect(title({ key: "OLD_KEY" })).toBe("Apagar OLD_KEY");
    expect(title({ path: "docs/old.md" })).toBe("Apagar docs/old.md");
    expect(title({ title: "Plano do trimestre" })).toBe("Apagar Plano do trimestre");
    // A value called `name` may be another tool's: never the target, even next to one.
    expect(title({ name: "get_report", key: "OLD_KEY" })).toBe("Apagar OLD_KEY");
    expect(title({ id: "0192f0a0" })).toBe("Apagar dados");
    expect(title({ path: "docs/\n  old.md" })).toBe("Apagar docs/ old.md");
  });

  test("a move to the Drive's trash says what goes, by count or folder, can be undone and needs no hold", () => {
    const ids = ["0c7d9f4e-1111-4a5b-9c3d-000000000001", "0c7d9f4e-1111-4a5b-9c3d-000000000002"];
    const trash = (params: Record<string, unknown>, over: Record<string, unknown> = {}) => ({
      tool: "delete_files",
      scope: "drive:write",
      title: "Move 2 files to the Drive's trash",
      detail: "Plano Q1, Logo antigo",
      params,
      email: null,
      connector: null,
      ...over,
    });
    expect(approvalTitle(pt, trash({ artifact_ids: ids }))).toBe("Mover 2 arquivos para a lixeira do Drive");
    expect(approvalTitle(en, trash({ artifact_ids: ids.slice(0, 1) }))).toBe("Move 1 file to the Drive's trash");
    expect(approvalTitle(pt, trash({ folders: ["Rascunhos"] }))).toBe(
      "Mover a pasta Rascunhos para a lixeira do Drive",
    );
    expect(approvalTitle(pt, trash({ artifact_ids: ids, folders: ["Rascunhos"] }))).toBe(
      "Mover 3 itens para a lixeira do Drive",
    );
    expect(approvalTitle(pt, trash({ artifact_ids: ids }, { tool: "restore_files" }))).toBe(
      "Restaurar 2 arquivos da lixeira do Drive",
    );
    // A file in the trash comes back for 30 days: no "can't be undone", one click to approve.
    expect(approvalRisk(trash({ artifact_ids: ids }))).toBe("normal");
    expect(approvalTraits(trash({ artifact_ids: ids }))).toEqual(["reversible"]);
    expect(approvalTraits(trash({ artifact_ids: ids }, { tool: "restore_files" }))).toEqual([]);
    // The files by their titles, never their ids; the folders as the call names them.
    expect(approvalValues(trash({ artifact_ids: ids, folders: ["Rascunhos"] }), { long: true })).toEqual([
      ["Files", "Plano Q1, Logo antigo"],
      ["Folders", "Rascunhos"],
    ]);
    // A connected server's own tool of the same name deletes for good.
    const theirs = trash({ artifact_ids: ids }, { connector: "custom", scope: "custom:abc:write" });
    expect(approvalRisk(theirs)).toBe("high");
    expect(approvalTraits(theirs)).toEqual(["irreversible"]);
  });

  test("a Google Drive replace or trash names its file, or its folder, as the server read it", () => {
    const own = (tool: string, first = "", over: Record<string, unknown> = {}) => ({
      tool: `google_drive_${tool}`,
      scope: "custom:abc:approval",
      title: `Google Drive: ${tool.replaceAll("_", " ")}`,
      detail: `${first}${tool} · file_id=1AbC · fields=a\nb`,
      params: { file_id: "1AbC" },
      email: null,
      connector: "custom",
      ...over,
    });
    expect(approvalTitle(pt, own("trash_file", "Lista · v2.xlsx\n"))).toBe("Mover Lista · v2.xlsx para a lixeira");
    // A name that starts with a word of the tool's own is still the file's.
    expect(approvalTitle(en, own("trash_file", "file · v2.xlsx\n"))).toBe("Move file · v2.xlsx to the trash");
    expect(approvalTitle(en, own("trash_file", "Drafts/\n"))).toBe("Move the folder Drafts to the trash");
    expect(approvalTitle(en, own("untrash_file", "Drafts/\n"))).toBe("Restore Drafts from the trash");
    // No name read: what the call does, never a line of its values as a name, nor a file where it may be a folder.
    expect(approvalTitle(en, own("upload_update_file"))).toBe("Replace file");
    expect(approvalTitle(en, own("trash_file"))).toBe("Move to trash");
    expect(approvalTitle(en, own("untrash_file"))).toBe("Restore from the trash");
    // A name the title cuts is whole in the details, beside the id that runs.
    const long = `${"Price list ".repeat(10)}v2.xlsx`;
    expect(approvalValues(own("trash_file", `${long}\n`), { long: true })).toEqual([
      ["File", long],
      ["File id", "1AbC"],
    ]);
  });

  test("a post waiting for its yes says so, with its files by name and never their ids", () => {
    const FILE = "01a2ac23-0854-4c5e-9d1b-6f0c5b7a1e42";
    const post = {
      tool: "instagram_post_ig_user_media",
      scope: "custom:abc:approval",
      title: "Instagram: Post ig user media",
      detail: `bread.mp4, cover.jpg\npost_ig_user_media · caption=Open\nlate · video_url=${FILE} · cover_url=${FILE}`,
      params: { caption: "Open\nlate", video_url: FILE, cover_url: FILE },
      email: null,
      connector: "custom",
    };
    expect(approvalTitle(en, post)).toBe("Post to Instagram");
    expect(approvalValues(post, { long: true })).toEqual([
      ["Files", "bread.mp4, cover.jpg"],
      ["Caption", "Open\nlate"],
    ]);
    expect(approvalPostFiles(post)).toBe("bread.mp4, cover.jpg");
    // What says nothing to who decides stays in the technical details; a story is no post in the feed.
    const reel = { ig_user_id: "1784", media_type: "REELS", share_to_feed: true, thumb_offset: 0 };
    const labels = (params: Record<string, unknown>) =>
      approvalValues({ ...post, params: { ...post.params, ...params } }, { long: true, files: "Arquivos" });
    expect(labels(reel).map(([label]) => label)).toEqual(["Arquivos", "Caption"]);
    expect(labels({ media_type: "STORIES" }).at(-1)).toEqual(["Media type", "STORIES"]);
    // From a server that takes no files by their id, it is a tool's call like any other.
    const plain = { ...post, detail: post.detail.split("\n").slice(1).join("\n") };
    expect(approvalTitle(en, plain)).not.toBe("Post to Instagram");
    expect(approvalValues({ ...plain, params: { ...plain.params, ...reel } }, { long: true })).toHaveLength(7);
    expect([approvalText(plain), approvalText(post)?.text]).toEqual([null, "Open\nlate"]);
  });

  test("a Google Drive replace names both files, each by itself where only one could be read", () => {
    const FILE = "01a2ac23-0854-4c5e-9d1b-6f0c5b7a1e42";
    const replace = (names: string, file = `file ${FILE}`) => ({
      tool: "google_drive_upload_update_file",
      scope: "custom:abc:approval",
      title: "Google Drive: Upload update file",
      detail: `${names}upload_update_file · fileId=1AbC · file_to_upload=${file}`,
      params: { fileId: "1AbC", file_to_upload: file },
      email: null,
      connector: "custom",
    });
    const both = replace("Price list.xlsx\nprices-october.xlsx\n");
    expect(approvalTitle(en, both)).toBe("Replace Price list.xlsx with prices-october.xlsx");
    expect(approvalTitle(pt, both)).toBe("Substituir Price list.xlsx por prices-october.xlsx");
    expect(approvalTitle(en, replace("Price list.xlsx\n\n"))).toBe("Replace Price list.xlsx");
    expect(approvalTitle(en, replace("\nprices-october.xlsx\n"))).toBe("Replace a file with prices-october.xlsx");
    expect(approvalTitle(en, replace(""))).toBe("Replace file");
    for (const code of LOCALE_CODES) {
      const title = approvalTitle(serverTranslator(code) as unknown as TFunction, both);
      expect([code, title.includes("Price list.xlsx"), title.includes("prices-october.xlsx")]).toEqual([
        code,
        true,
        true,
      ]);
    }

    // The details say each name whole; a card leaves to its title the file that goes in, whose id says nothing.
    const long = (n: number) => `${"Price list ".repeat(10)}v${n}.xlsx`;
    const cut = replace(`${long(1)}\n${long(2)}\n`, FILE);
    expect(approvalTitle(en, cut).length).toBeLessThanOrEqual(120);
    expect(approvalValues(cut, { long: true })).toEqual([
      ["File", long(1)],
      ["File id", "1AbC"],
      ["File to upload", long(2)],
    ]);
    expect(approvalValues(both)).toEqual([["File id", "1AbC"]]);
    // Not read: its id, as the call has it.
    expect(approvalValues(replace("Price list.xlsx\n\n"), { long: true })).toContainEqual([
      "File to upload",
      `file ${FILE}`,
    ]);
  });

  test("the server words a title as the apps do, in every language (a push, a line on an outside chat)", () => {
    const requests = [
      { tool: "send_dm", title: "Message bea", params: { person: "bea" }, email: null, connector: null },
      {
        tool: "post_message",
        title: "Post in #general",
        params: { channel: "#general" },
        email: null,
        connector: null,
      },
      {
        tool: "github_merge_pull_request",
        title: "Merge PR #42 in acme/app",
        connector: "github",
        email: null,
        params: { pullNumber: 42, owner: "acme", repo: "app" },
      },
      {
        tool: "delete_branches",
        title: "Delete 2 branches",
        params: { repo: "acme/app", branches: ["a", "b"] },
        email: null,
        connector: null,
      },
      {
        tool: "request_approval",
        title: "Approve",
        params: { action: "deploy", target: "prod" },
        email: null,
        connector: null,
      },
      { tool: "add_issue_tags", title: "GitHub: add_issue_tags", params: {}, email: null, connector: "github" },
      {
        tool: "crm_COMPOSIO_MULTI_EXECUTE_TOOL",
        title: "CRM: GITHUB_CREATE_AN_ISSUE, SLACK_LIST_CHANNELS",
        params: {},
        email: null,
        connector: "custom",
      },
      {
        tool: "mail_send",
        scope: "mail:send",
        title: "Send",
        params: {},
        connector: null,
        email: email({ verb: "send", original: null, cc: ["bia@acme.com"] }),
      },
      {
        tool: "quirky",
        title: "Acme: Quirky thing",
        params: {},
        email: null,
        connector: "custom",
        why: "The invoice is ready. Send it.",
      },
    ];
    for (const lng of LOCALE_CODES) {
      const server = serverTranslator(lng) as unknown as TFunction;
      for (const request of requests) {
        expect([lng, request.tool, approvalTitle(server, request)]).toEqual([
          lng,
          request.tool,
          approvalTitle(lang(lng), request),
        ]);
      }
    }
  });

  test("a read that names an action reads as the read, never as doing it", () => {
    const title = (tool: string, label: string) =>
      approvalTitle(pt, { tool, title: label, params: {}, email: null, connector: "custom" });
    expect(title("gitlab_list_merge_requests", "GitLab: List merge requests")).not.toBe("Fazer um merge");
    expect(title("gitlab_list_merge_requests", "GitLab: List merge requests")).toStartWith("Listar");
    expect(title("hubspot_get_email_stats", "HubSpot: Get email stats")).toStartWith("Ver");
    expect(title("gitlab_merge_request_merge", "GitLab: Merge")).toBe("Fazer um merge");
  });

  test("a tool with no verb in its name keeps the one name it has, off the sentence", () => {
    const quirky = {
      tool: "acme_widgets",
      title: "Acme: Widgets",
      params: {},
      email: null,
      connector: "custom",
      scope: "x",
    };
    expect(approvalTitle(pt, quirky)).toBe("Acme: Widgets");
    expect(approvalDoing(pt, quirky as never, "pt-BR")).toBe("acme widgets");
  });

  test("never a bare verb: the agent's own request is titled by its summary, not by an empty 'Approve {{target}}'", () => {
    // `request_approval` (ADR 0126): the summary is what to approve, in the approvers' language, and the server's title.
    const summary = "Dar 15% de desconto na renovação anual da Loja Exemplo";
    const asked = {
      tool: "request_approval",
      scope: "",
      title: summary,
      params: { summary, details: "Aplicar um cupom de 15% na fatura." },
      email: null,
      connector: null,
    };
    for (const t of [pt, en]) expect(approvalTitle(t, asked)).toBe(summary);
    expect(approvalDoing(pt, asked, "pt-BR")).toBe("dar 15% de desconto na renovação anual da Loja Exemplo");
    // A mission's names its action and target, in the person's words, as before.
    const merge = { ...asked, title: "Merge PR #42", params: { action: "merge", target: "PR #42" } };
    expect(approvalTitle(pt, merge)).toBe("Fazer merge de PR #42");
  });

  test("a title that says only the asking takes what the request carries: its details, the tool's words, its why", () => {
    const bare = { tool: "request_approval", scope: "", params: {}, email: null, connector: null };
    // Its details' first sentence, short: what will happen once approved.
    const details = "Aplicar um cupom de 15% na fatura da renovação anual: de R$ 4.800 para R$ 4.080.";
    expect(approvalTitle(pt, { ...bare, title: "Aprovar", params: { summary: "Aprovar", details } })).toBe(
      "Aplicar um cupom de 15% na fatura da renovação anual",
    );
    // A mission's request with nothing to approve named: its detail, else the agent's why; never "Approve" alone.
    expect(approvalTitle(en, { ...bare, title: "Approve ", params: { action: "x", detail: "Ship the fix." } })).toBe(
      "Ship the fix",
    );
    const why = "The client asked for it twice. It renews tomorrow.";
    for (const title of ["Aprovar", "Approve ", "aprovar.", ""])
      expect([title, approvalTitle(pt, { ...bare, title, why })]).toEqual([title, "The client asked for it twice"]);
    // A long one is cut on a word, on one line.
    const long = "Trocar a página de preços do site pela versão revisada ontem pelo time de marketing e avisar";
    const cut = approvalTitle(pt, { ...bare, title: "", params: { details: long } });
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(80);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
    // "Publish" alone names no thing: the tool's own words do. A reason never follows "wants to".
    const publish = { tool: "blog_publish_post", scope: "blog:write", title: "Blog: publish_post", params: {} };
    expect(approvalTitle(pt, { ...publish, email: null, connector: "custom" })).not.toBe("Publicar");
    expect(approvalDoing(pt, { ...bare, title: "Aprovar", why } as never, "pt-BR")).not.toContain("client");
  });

  test("another tool's own `details` is one of its inputs: what it does stays its name, never that text", () => {
    // A connector's tool with no verb in its name, whose input is called `detail`: its name in words, as ever.
    const ticket = {
      tool: "acme_ticket",
      scope: "acme:write",
      title: "Acme: ticket",
      params: { detail: "O cliente não consegue entrar. Passos: abrir o app." },
      email: null,
      connector: "custom",
    };
    expect(approvalDoing(pt, ticket, "pt-BR")).toBe("acme ticket");
    expect(approvalTitle(pt, ticket)).toBe("Acme: ticket");
    // A custom server's tool someone named on its review: the name its server says, and what it does by its own name.
    const named = {
      tool: "crm_widget_sync",
      scope: "crm:write",
      title: "CRM: Atualizar a base de clientes",
      params: { details: "Linha 3 com erro de formato." },
      email: null,
      connector: "custom:0f8fad5b-d9cb-469f-a165-70867728950e",
    };
    expect(approvalDoing(pt, named, "pt-BR")).toBe("sincronizar crm widget");
    expect(approvalTitle(pt, named)).toBe("CRM: Atualizar a base de clientes");
    // Only an agent's own request reads its details where its title says just the asking.
    const details = "Corrigir a linha 3 da planilha de clientes. Depois, avisar o time.";
    const asked = {
      ...named,
      tool: "request_approval",
      scope: "",
      connector: null,
      title: "Aprovar",
      params: { details },
    };
    expect(approvalTitle(pt, asked)).toBe("Corrigir a linha 3 da planilha de clientes");
    expect(approvalDoing(pt, asked, "pt-BR")).toBe("corrigir a linha 3 da planilha de clientes");
  });
});

describe("an action prepared ahead", () => {
  test("asks, waits for its time once approved, then ran, or how it ended; nothing for one that runs once approved", () => {
    const runAt = "2026-11-03T13:00:00.000Z";
    const decidedAt = "2026-11-02T18:00:00.000Z";
    const at = (status: Approval["status"], over: Partial<Approval> = {}) =>
      aheadPhase({ runAt, status, executedAt: null, decidedAt: null, ...over });
    expect(at("pending")).toBe("asking");
    expect(at("approved", { decidedAt })).toBe("scheduled");
    expect(at("approved", { decidedAt, executedAt: "2026-11-03T13:00:04.000Z" })).toBe("ran");
    // Approved but its run didn't do it in time, nobody approved it by then, withdrawn: each says so.
    expect(at("expired", { decidedAt })).toBe("lapsed");
    expect(at("expired")).toBe("unapproved");
    expect(at("canceled", { decidedAt })).toBe("canceled");
    const say = ((key: string) => key) as unknown as TFunction;
    expect(aheadEndLine(say, { runAt, status: "expired", executedAt: null, decidedAt })).toBe("approval.ahead.lapsed");
    expect(aheadEndLine(say, { runAt, status: "approved", executedAt: null, decidedAt })).toBeNull();
    expect(at("refused", { decidedAt })).toBeNull();
    expect(aheadPhase({ runAt: null, status: "approved", executedAt: null, decidedAt })).toBeNull();
    expect(aheadPhase({ status: "pending", executedAt: null, decidedAt: null })).toBeNull();
  });

  test("a decided request is dated when it ended: its decision, else (expiring records none) its deadline or its time", () => {
    const expiresAt = "2026-11-03T09:30:00.000Z";
    const decidedAt = "2026-11-02T18:00:00.000Z";
    const runAt = "2026-11-03T13:00:00.000Z";
    const ended = (status: Approval["status"], over: Partial<Approval> = {}) =>
      approvalEndedAt({ status, expiresAt, decidedAt: null, runAt: null, executedAt: null, ...over });
    expect(ended("pending")).toBeNull();
    for (const status of ["approved", "refused", "canceled"] as const)
      expect([status, ended(status, { decidedAt })]).toEqual([status, decidedAt]);
    // Nobody decided it before its deadline: the deadline, never no time at all.
    expect(ended("expired")).toBe(expiresAt);
    // Approved ahead, and its run never did it: when it was due, not when it was approved.
    expect(ended("expired", { decidedAt, runAt })).toBe(runAt);
    expect(ended("expired", { runAt })).toBe(expiresAt);
  });

  test("news about one (it ran, it was withdrawn) makes its routine's page read again", () => {
    const qc = new QueryClient();
    qc.setQueryData(keys.routines("o1"), []);
    const ran = { id: "a1", status: "approved", executedAt: "2026-11-03T13:00:04.000Z" } as Approval;
    cacheApproval(qc, "o1", { ...ran, routineId: null });
    expect(qc.getQueryState(keys.routines("o1"))?.isInvalidated).toBe(false);
    cacheApproval(qc, "o1", { ...ran, routineId: "r1", runAt: "2026-11-03T13:00:00.000Z" });
    expect(qc.getQueryState(keys.routines("o1"))?.isInvalidated).toBe(true);
  });
});

describe("approvals an agent asked of named people (ADR 0126)", () => {
  const t = ((key: string) => key) as unknown as TFunction;
  const asked = { label: "Diretoria", requestedByUserId: "bia", requesterDecides: true };

  test("waits for the people asked, else the agent's owner", () => {
    expect(approvalWaitsFor({ approvers: asked }, "Ana")).toBe("Diretoria");
    expect(approvalWaitsFor({ approvers: null }, "Ana")).toBe("Ana");
  });

  test("a shared card names everyone its waiting requests wait for", () => {
    const pending = "pending" as const;
    expect(
      approvalGroupWaitsFor(
        [
          { approvers: asked, status: pending },
          { approvers: null, status: pending },
        ],
        "Ana",
      ),
    ).toBe("Diretoria, Ana");
    expect(
      approvalGroupWaitsFor(
        [
          { approvers: asked, status: pending },
          { approvers: asked, status: pending },
        ],
        "Ana",
      ),
    ).toBe("Diretoria");
    expect(
      approvalGroupWaitsFor(
        [
          { approvers: asked, status: "approved" },
          { approvers: null, status: pending },
        ],
        "Ana",
      ),
    ).toBe("Ana");
  });

  test("says the requester decides only while it waits or once they decided it", () => {
    const line = (over: Partial<Pick<Approval, "status" | "decidedByUserId" | "approvers">>) =>
      requesterDecidesLine(t, { status: "pending", decidedByUserId: null, approvers: asked, ...over });
    expect(line({})).toBe("approval.requesterDecides");
    expect(line({ status: "approved", decidedByUserId: "bia" })).toBe("approval.requesterDecides");
    expect(line({ status: "approved", decidedByUserId: "carla" })).toBeNull();
    expect(line({ approvers: { ...asked, requesterDecides: false } })).toBeNull();
  });
});

describe('"Sempre nesta rotina" on a routine\'s card', () => {
  const routine = async (code: "pt-BR" | "en") => {
    const i18n = i18next.createInstance();
    await i18n.init({ lng: code, resources, interpolation: { escapeValue: false } });
    return i18n.t.bind(i18n) as unknown as TFunction;
  };
  const kind = { tool: "composio_exec", actions: ["GMAIL_SEND_EMAIL"], routineId: "r1" };
  const card = {
    status: "pending",
    canDecide: true,
    approveAlways: kind,
    tool: "composio_exec",
    scope: "gmail:send",
    origin: { kind: "routine", routineId: "r1", routineName: "Resumo da semana" },
  } as Pick<Approval, "status" | "canDecide" | "approveAlways" | "tool" | "scope" | "origin">;

  test("its button, and what it covers, in the person's language", async () => {
    const pt = await routine("pt-BR");
    expect(approveAlwaysLabel(pt, card)).toBe("Sempre nesta rotina");
    expect(approveAlwaysHint(pt, card, "Ada")).toBe(
      "Resumo da semana faz Enviar e-mail (Gmail) sozinha de agora em diante, com qualquer valor. Fora desta rotina continua pedindo.",
    );
    const en = await routine("en");
    expect(approveAlwaysLabel(en, card)).toBe("Always in this routine");
    expect(approveAlwaysHint(en, card, "Ada")).toContain("Outside this routine it still asks.");
  });

  test("a routine's name that isn't known reads as this routine; any other card has none", async () => {
    const pt = await routine("pt-BR");
    expect(alwaysRoutineName(pt, { ...card, origin: null })).toBe("Esta rotina");
    expect(alwaysRoutineName(pt, card)).toBe("Resumo da semana");
    expect(alwaysRoutineName(pt, { ...card, approveAlways: { tool: "t", actions: [] } })).toBeNull();
  });

  test("a send counts: it is a routine's job, and the server already left out what never is", () => {
    expect(approveAlwaysOffered(card)).toBe(true);
    expect(approveAlwaysOffered({ ...card, canDecide: false })).toBe(false);
    expect(approveAlwaysOffered({ ...card, tool: PLAN_ANSWER_TOOL })).toBe(false);
    expect(approveAlwaysOffered({ ...card, status: "approved" })).toBe(false);
    // Plain "Aprovar sempre" shows wherever the server offers it, on a send too.
    expect(approveAlwaysOffered({ ...card, approveAlways: { tool: "t", actions: [] } })).toBe(true);
    expect(approveAlwaysOffered({ ...card, approveAlways: null })).toBe(false);
  });
});

describe("why Aprovar sempre is off for this person (ADR 0273, addendum of 2026-12-16)", () => {
  const words = async (code: "pt-BR" | "en") => {
    const i18n = i18next.createInstance();
    await i18n.init({ lng: code, resources, interpolation: { escapeValue: false } });
    return i18n.t.bind(i18n) as unknown as TFunction;
  };
  const kind = { tool: "notes_create_page", actions: [] };
  const card = (approveAlwaysOff: ApproveAlwaysOff | null) =>
    ({ status: "pending", canDecide: true, approveAlways: kind, approveAlwaysOff }) as const;

  test("offered: no reason, and the choice shows", async () => {
    const pt = await words("pt-BR");
    expect(approveAlwaysOffered(card(null))).toBe(true);
    expect(approveAlwaysOffWhy(pt, card(null), "Theo")).toBeNull();
  });

  test("off for this person: faint, with the server's reason in their words", async () => {
    const [pt, en] = await Promise.all([words("pt-BR"), words("en")]);
    // The server offered a kind, yet it would refuse this person: the choice must not show as offered.
    expect(approveAlwaysOffered(card("cover"))).toBe(false);
    expect(approveAlwaysOffWhy(pt, card("level"), "Theo")).toBe("Theo está em Sempre perguntar.");
    expect(approveAlwaysOffWhy(en, card("level"), "Theo")).toBe("Theo is set to Always ask.");
    expect(approveAlwaysOffWhy(pt, card("cover"), "Theo")).toBe("Cobrindo alguém, você aprova só desta vez.");
    expect(approveAlwaysOffWhy(pt, card("owner"), "Theo")).toBe("Theo mudou de dono depois de pedir.");
    expect(approveAlwaysOffWhy(pt, { ...card("once"), tool: "request_permission" }, "Theo")).toBe(
      "O acesso fica ativo até ser revogado.",
    );
    const reasons: ApproveAlwaysOff[] = ["level", "mail", "outside", "asked", "once", "cover", "owner"];
    for (const t of [pt, en]) {
      for (const off of reasons) expect(approveAlwaysOffWhy(t, card(off), "Theo")).not.toMatch(/approval\.|\{\{/);
    }
  });

  test("a card that names who decides says who; without their names, this time only", async () => {
    const pt = await words("pt-BR");
    const approvers = { label: "Diretoria", requestedByUserId: "bia", requesterDecides: false };
    expect(approveAlwaysOffWhy(pt, { ...card("named"), approvers }, "Theo")).toBe(
      "Aprovar sempre é só para Diretoria.",
    );
    expect(approveAlwaysOffWhy(pt, card("named"), "Theo")).toBe("Este pedido vale só desta vez.");
  });

  test("a server from before the reason: not offered reads as this time only, offered reads as offered", async () => {
    const pt = await words("pt-BR");
    expect(approveAlwaysOffWhy(pt, { approveAlways: null }, "Theo")).toBe("Este pedido vale só desta vez.");
    expect(approveAlwaysOffWhy(pt, { approveAlways: kind }, "Theo")).toBeNull();
    expect(approveAlwaysOffered({ status: "pending", canDecide: true, approveAlways: kind })).toBe(true);
  });

  test("on a card of several, a kind says how many it approves now; a narrower one says exactly what", async () => {
    const pt = await words("pt-BR");
    expect(approveAlwaysSeveralHint(pt, { approveAlways: kind }, 0, "Theo")).toBe(
      "Aprova este e os próximos, com qualquer valor.",
    );
    expect(approveAlwaysSeveralHint(pt, { approveAlways: kind }, 1, "Theo")).toBe(
      "Aprova os 2 e os próximos, com qualquer valor.",
    );
    const narrower = [
      { approveAlways: { tool: "command", actions: ["gh issue create"] } },
      { approveAlways: { tool: "request_branch_push", actions: ["acme/app:ana/fix"] } },
      { approveAlways: { ...kind, routineId: "r1" } },
    ];
    for (const one of narrower) {
      expect(approveAlwaysSeveralHint(pt, one, 1, "Theo")).toBe(
        `${approveAlwaysHint(pt, one, "Theo")} Também aprova os pedidos que cobre e já esperam.`,
      );
    }
  });

  test("its agent's new level: always asking turns it off with why, asking less turns it on again", () => {
    // Always asking: off with `level`, a reason the server says first stays.
    expect(alwaysOffAtLevel(card(null), "always").approveAlwaysOff).toBe("level");
    expect(alwaysOffAtLevel(card("cover"), "always").approveAlwaysOff).toBe("cover");
    // Asking less: on again, unless it is off for another reason.
    expect(alwaysOffAtLevel(card("level"), "risky").approveAlwaysOff).toBeNull();
    expect(alwaysOffAtLevel(card("owner"), "never").approveAlwaysOff).toBe("owner");
    // One asked with no kind keeps the reason it was given; a decided one, another person's and an unmoved agent stay.
    const asked = { ...card("level"), approveAlways: null };
    expect(alwaysOffAtLevel(asked, "risky")).toBe(asked);
    const decided = { ...card(null), status: "approved" as const };
    const notMine = { ...card(null), canDecide: false };
    const unmoved = card(null);
    expect(alwaysOffAtLevel(decided, "always")).toBe(decided);
    expect(alwaysOffAtLevel(notMine, "always")).toBe(notMine);
    expect(alwaysOffAtLevel(unmoved, undefined)).toBe(unmoved);
  });

  test("a channel's event keeps the reader's own reason; their own event or read replaces it", () => {
    const qc = new QueryClient();
    const mine = {
      id: "a1",
      status: "pending",
      canDecide: true,
      approveAlways: kind,
      approveAlwaysOff: "cover",
    } as unknown as Approval;
    qc.setQueryData(keys.approvals("o1"), [mine]);
    // The channel's copy knows nobody: it says nothing of who decides.
    cacheApproval(qc, "o1", { ...mine, canDecide: false, approveAlwaysOff: null });
    expect(qc.getQueryData<Approval[]>(keys.approvals("o1"))?.[0]).toMatchObject({
      canDecide: true,
      approveAlwaysOff: "cover",
    });
    cacheApproval(qc, "o1", { ...mine, approveAlwaysOff: null });
    expect(qc.getQueryData<Approval[]>(keys.approvals("o1"))?.[0]?.approveAlwaysOff).toBeNull();
  });
});

describe("a request as someone it isn't waiting on reads it", () => {
  const instance = i18next.createInstance();
  void instance.init({ lng: "pt-BR", fallbackLng: "en", resources, initAsync: false });
  const t = instance.t;

  test("its kind and lead have no 'you'; a kind with no 'you' in it keeps its words", () => {
    expect(askKindWords(t, "approval", true)).toBe("Pede sua aprovação");
    expect(askKindWords(t, "approval", false)).toBe("Pede aprovação");
    expect(askKindWords(t, "browser", false)).toBe("Precisa de alguém no navegador");
    expect(askKindWords(t, "secret", false)).toBe("Pede um segredo");
    expect(approvalAskLine(t, true)).toBe("Preciso do seu ok para seguir:");
    expect(approvalAskLine(t, false)).toBe("Preciso de um ok para seguir:");
    expect(approvalAskLine(t, false, 3)).toBe("Preciso de um ok para seguir com estes 3:");
  });
});

describe("a request the agent asked for again, and a connector's message", () => {
  const instance = i18next.createInstance();
  void instance.init({ lng: "pt-BR", fallbackLng: "en", resources, initAsync: false });
  const pt = instance.t;
  const id = "3f2a9c1e-5b7d-4e8f-a1c2-d3e4f5a6b7c8";
  const reply = {
    tool: "reply_to_received_email",
    connector: "mailservice",
    email: null,
    params: {
      email_id: id,
      inbox_id: id,
      subject: "Re: Feedback",
      text: `Oi, Rita.\n\n${"Obrigado pelo retorno. ".repeat(6)}`,
    },
  };

  test("replaced: one line that says so, never 'Cancelado'", () => {
    const replaced = { status: "canceled" as const, decidedByUserId: null, decidedForUserId: null };
    expect(decisionOutcome(pt, { ...replaced, supersededById: "ap-2" }, null, () => undefined)).toBe(
      "Substituída pela versão abaixo",
    );
    expect(decisionOutcome(pt, replaced, null, () => undefined)).toBe("Cancelado");
  });

  test("a send or a reply reads as its message: subject, to whom, its text; its ids only in the details", () => {
    const letter = approvalLetter(reply);
    expect(letter).toMatchObject({ subject: "Re: Feedback", to: "", reply: true });
    expect(letter?.body.startsWith("Oi, Rita.\n\nObrigado")).toBe(true);
    expect(approvalLetterTo(pt, letter as NonNullable<typeof letter>)).toBe("Para quem enviou a mensagem");
    // The card's line: no ids, no subject, no text (the message shows them).
    expect(approvalValues(reply)).toEqual([]);
    expect(approvalValues(reply, { long: true }).map(([label]) => label)).toEqual([
      "Email id",
      "Inbox id",
      "Subject",
      "Text",
    ]);
    const send = {
      ...reply,
      tool: "send_email",
      params: { to: ["ana@example.com"], subject: "Oi", html: "<p>Oi <b>Ana</b></p>" },
    };
    expect(approvalLetter(send)).toMatchObject({ to: "ana@example.com", body: "Oi Ana", reply: false });
    // Its recipients are on the message, not again on the line.
    expect(approvalValues(send)).toEqual([]);
    // Through a tool that runs another by name.
    const wrapped = {
      ...reply,
      tool: "sentry_execute_sentry_tool",
      params: { name: "send_update", arguments: { to: "bo@example.com", body: "Oi" } },
    };
    expect(approvalLetter(wrapped)).toMatchObject({ to: "bo@example.com", body: "Oi" });
    // Any other tool sends its own values, whatever it carries beside them.
    const beside = { to: "ana@example.com", body: "Oi", arguments: { to: "bo@example.com", body: "Tchau" } };
    expect(approvalLetter({ ...send, params: beside })).toMatchObject({ to: "ana@example.com", body: "Oi" });
    expect(approvalLetter({ ...wrapped, tool: "crm_update_record" })).toBeNull();
  });

  test("anything else is no message: a comment, a call with no text, a built-in mailbox's", () => {
    expect(approvalLetter({ ...reply, tool: "add_issue_comment", params: { body: "Pode revisar?" } })).toBeNull();
    expect(approvalLetter({ ...reply, params: { email_id: id } })).toBeNull();
    expect(approvalLetter({ ...reply, connector: null })).toBeNull();
    // A lone id on any card's line says nothing either.
    expect(approvalValues({ params: { issue_id: id, title: "Bug" }, connector: "linear", email: null })).toEqual([
      ["Title", "Bug"],
    ]);
  });
});

describe("a request reads as the tool that will run", () => {
  const instance = i18next.createInstance();
  void instance.init({ lng: "en", resources, initAsync: false, interpolation: { escapeValue: false } });
  const en = instance.t;
  const call = {
    tool: "crm_delete_record",
    scope: "custom:c1:write",
    title: "Crm: Delete record",
    connector: "custom:c1",
    email: null,
    params: { name: "get_report", id: "r1" },
  };

  test("a value called name never titles it, words it as a read or hides", () => {
    expect(approvalTitle(en, call)).toBe("Delete data");
    expect(approvalDoing(en, call, "en")).toBe("delete data");
    expect(approvalReadsOnly(call)).toBe(false);
    expect(approvalRisk(call)).toBe("high");
    expect(approvalValues(call)).toContainEqual(["Name", "get_report"]);
    // Nor on a tool that runs others, when it isn't one we know.
    expect(approvalTitle(en, { ...call, tool: "crm_run_tool", title: "Crm: Run tool" })).toBe("Run tool");
  });

  test("a known run-by-name tool reads as the tool it runs, its risk too, and the details name it", () => {
    const run = (name: string) => ({
      ...call,
      tool: "sentry_execute_sentry_tool",
      title: "Sentry: Execute sentry tool",
      params: { name, arguments: { id: "r1" }, extra: "x" },
    });
    expect(approvalTitle(en, run("get_report"))).toBe("Get report");
    expect(approvalReadsOnly(run("get_report"))).toBe(true);
    expect(approvalRisk(run("get_report"))).toBe("normal");
    expect(approvalRisk(run("delete_project"))).toBe("high");
    expect(approvalValues(run("get_report"), { long: true })).toEqual([
      ["Name", "get_report"],
      ["Id", "r1"],
      ["Extra", "x"],
    ]);
  });

  test("a name that ends in a word that reads does what its first verb says", () => {
    const list = { ...call, tool: "crm_delete_list", title: "Crm: Delete list", params: {} };
    expect(approvalTitle(en, list)).toBe("Delete data");
    expect(approvalReadsOnly(list)).toBe(false);
    const view = { ...call, tool: "crm_update_view", title: "Crm: Update view", params: {} };
    expect(approvalTitle(en, view)).toBe("Update view");
    expect(approvalReadsOnly(view)).toBe(false);
    const reads = { ...call, tool: "crm_list_merge_requests", title: "Crm: List merge requests", params: {} };
    expect(approvalReadsOnly(reads)).toBe(true);
  });

  test("a word that may be the thing it changes never makes it a read", () => {
    const of = (own: string, scope = call.scope) => {
      const a = { ...call, tool: `crm_${own}`, scope, title: `Crm: ${own.replaceAll("_", " ")}`, params: {} };
      return [approvalTitle(en, a), approvalReadsOnly(a)];
    };
    expect(of("mark_as_read")).toEqual(["Mark as read", false]);
    expect(of("wipe_list")).toEqual(["Wipe list", false]);
    expect(of("wipe_list_items")).toEqual(["Wipe list items", false]);
    expect(of("batch_update_view")).toEqual(["Update batch view", false]);
    expect(of("bulk_delete_list")).toEqual(["Delete data", false]);
    expect(of("list_delete")).toEqual(["Delete data", false]);
    expect(of("find_or_create_contact")).toEqual(["Find or create contact", false]);
    expect(of("widgets_get")).toEqual(["Get widgets", true]);
    expect(of("widgets_list", "custom:c1:read")).toEqual(["List widgets", true]);
  });

  test("its connection's name says nothing about what it does", () => {
    const of = (label: string, tool: string) => {
      const a = { ...call, tool, title: `${label}: Any`, params: {}, connector: "custom:c1" };
      return [approvalTitle(en, { ...a, connector: label.toLowerCase() }), approvalReadsOnly(a)];
    };
    expect(of("Dropbox", "dropbox_create_folder")).toEqual(["Create folder", false]);
    expect(of("Resend", "resend_create_segment")).toEqual(["Create segment", false]);
    expect(approvalReadsOnly({ ...call, tool: "search_console_submit_sitemap", title: "Search Console: X" })).toBe(
      false,
    );
    // Renamed since: the old name still starts its tools.
    expect(approvalReadsOnly({ ...call, tool: "search_console_submit_sitemap", title: "Google: X" })).toBe(false);
    // A server called PG is not one of the workspace's databases.
    expect(approvalTitle(en, { ...call, tool: "pg_delete_query", title: "PG: Delete query" })).toBe("Delete data");
  });

  test("a merge request is a thing; accepting one merges", () => {
    const of = (own: string) => {
      const a = { ...call, tool: `gitlab_${own}`, title: `GitLab: ${own.replaceAll("_", " ")}`, params: {} };
      return [approvalTitle(en, a), approvalRisk(a)];
    };
    expect(of("create_merge_request")).toEqual(["Open merge request", "normal"]);
    expect(of("delete_merge_request")).toEqual(["Delete data", "high"]);
    expect(of("accept_merge_request")).toEqual(["Merge", "normal"]);
  });

  test("Composio's executor is as risky as the riskiest action it runs", () => {
    const run = (...slugs: string[]) =>
      approvalRisk({
        ...call,
        tool: "composio_COMPOSIO_MULTI_EXECUTE_TOOL",
        params: { tools: slugs.map((tool_slug) => ({ tool_slug })) },
      });
    expect(run("GITHUB_CREATE_AN_ISSUE")).toBe("normal");
    expect(run("GITHUB_MERGE_A_PULL_REQUEST", "NOTION_DELETE_BLOCK")).toBe("high");
  });

  test("an issue's title carries the number its tool takes; a title stays on one line", () => {
    const close = {
      ...call,
      connector: "github",
      tool: "github_update_issue",
      title: "GitHub: Update issue",
      params: { issue_number: 5, pullNumber: 7, state: "closed" },
    };
    expect(approvalTitle(en, close)).toBe("Close issue #5");
    const create = { ...close, tool: "github_create_issue", params: { title: "A\nB \u202eC" } };
    expect(approvalTitle(en, create)).toBe("Create the issue “A B \\u{202e}C”");
  });
});

describe("another system's request (ADR 0273)", () => {
  const asked = {
    tool: "outside_ask",
    scope: "outside:ask",
    title: "Clerk asks to change the company acme",
    detail: "Adds: lease: true\nTakes effect: for everyone in acme, once built",
    params: {},
    email: null,
    connector: null,
  };

  test("its card says that system's words as they are, in every language", () => {
    for (const lng of LOCALE_CODES) {
      const instance = i18next.createInstance();
      void instance.init({ lng, fallbackLng: "en", resources, initAsync: false });
      expect({ lng, title: approvalTitle(instance.t, asked) }).toEqual({ lng, title: asked.title });
      expect(approvalDetail(asked, { t: instance.t, title: asked.title })).toBe(asked.detail);
    }
  });

  test("approved an hour ago with no word since, it still runs: only that system says it is done", () => {
    const a = { ...asked, status: "approved", decidedAt: "2026-12-15T12:00:00Z", result: null } as unknown as Approval;
    expect(approvalPhase(a, Date.parse("2026-12-15T13:00:00Z"))).toBe("running");
  });

  test("one tap approves it: it takes no hold", () => {
    expect(approvalRisk(asked)).toBe("normal");
  });
});
