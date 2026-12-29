import { codingToolBaseName } from "@agenteschat/providers/coding";
import { DRIVE_LINK_DEFAULT_MINUTES } from "@agenteschat/tokens/files";
import type { TFunction } from "i18next";
import type { Approval, RunStep } from "../api/types";
import { approvalAction, approvalTraits, isOutsideRequest } from "./approval-kind";
import { approvalLetter, approvalReadsOnly, postOf } from "./approval-words";
import { sentLine } from "./text";
import { toolKey } from "./tool-labels";

/**
 * A request as the review on the Approvals page reads it: where it acts, the text it will publish, what it does
 * to the outside and whether it can be undone, and the run's steps before and after the decision.
 */

/** Values that hold the text the action writes (a comment, a review, a message, a page): the longest one wins. */
const TEXT_KEYS = ["body", "text", "content", "comment", "message", "markdown", "description", "note"];

/** The text the action will publish, when one of its values is it (an email shows as the email instead). */
export function approvalText(
  a: Pick<Approval, "params" | "email"> & Parameters<typeof postOf>[0],
): { key: string; text: string } | null {
  if (a.email) return null;
  const keys = postOf(a) ? [...TEXT_KEYS, "caption"] : TEXT_KEYS;
  let best: { key: string; text: string } | null = null;
  for (const [key, value] of Object.entries(a.params ?? {})) {
    if (!keys.includes(key.toLowerCase()) || typeof value !== "string") continue;
    const text = value.trim();
    if (text && (!best || text.length > best.text.length)) best = { key, text };
  }
  return best;
}

const str = (v: unknown) => (typeof v === "string" && sentLine(v)) || null;
const num = (v: unknown) =>
  typeof v === "number" ? String(v) : typeof v === "string" && /^\d+$/.test(v.trim()) ? v.trim() : null;

/**
 * Where the action lands, short: "acme/loja #45" (a repository and its issue or pull request), "acme/loja",
 * "#infra", a path; null when its values don't say.
 */
export function approvalTarget(a: Pick<Approval, "params">): string | null {
  const p = a.params ?? {};
  const owner = str(p.owner) ?? str(p.org);
  const repo = str(p.repo) ?? str(p.repository);
  const number =
    num(p.issue_number) ?? num(p.issueNumber) ?? num(p.pull_number) ?? num(p.pullNumber) ?? num(p.number) ?? num(p.pr);
  const full = repo ? (owner && !repo.includes("/") ? `${owner}/${repo}` : repo) : null;
  if (full) return number ? `${full} #${number}` : full;
  const channel = str(p.channel);
  if (channel) return channel.startsWith("#") ? channel : `#${channel}`;
  return str(p.path) ?? str(p.project) ?? null;
}

/** What the action does to the outside: leaves the company, goes to production, sends nothing, only reads. */
export type ApprovalEffect = "external" | "production" | "unsent" | "readsOnly";
/** Whether it can be undone. */
export type ApprovalUndo = "irreversible" | "reversible" | "deletable";

export function approvalEffects(
  a: Pick<Approval, "tool" | "scope" | "params" | "connector"> & Partial<Pick<Approval, "title">>,
): {
  effect: ApprovalEffect | null;
  undo: ApprovalUndo | null;
} {
  const traits = approvalTraits(a);
  const effect: ApprovalEffect | null = traits.includes("production")
    ? "production"
    : traits.includes("external")
      ? "external"
      : traits.includes("unsent")
        ? "unsent"
        : approvalReadsOnly(a)
          ? "readsOnly"
          : // A connector's write lands in a service outside the app.
            a.connector && approvalAction(a) === "other"
            ? "external"
            : null;
  const undo: ApprovalUndo | null = traits.includes("irreversible")
    ? "irreversible"
    : traits.includes("deletable")
      ? "deletable"
      : traits.includes("reversible")
        ? "reversible"
        : null;
  return { effect, undo };
}

/**
 * The run's steps split at the request: what the agent did before it asked, and after the decision (the approved
 * action and what followed). A run that asked several times splits at this request's own time.
 */
export function stepsAround(
  steps: RunStep[],
  a: Pick<Approval, "createdAt" | "decidedAt" | "status">,
): { before: RunStep[]; after: RunStep[] } {
  const asked = new Date(a.createdAt).getTime();
  const decided = a.decidedAt ? new Date(a.decidedAt).getTime() : null;
  const at = (s: RunStep) => new Date(s.createdAt).getTime();
  const later = a.status === "approved" && decided !== null ? steps.filter((s) => at(s) >= decided) : [];
  // The approved call was made before the ask and answered after the decision: it reads after, with its result.
  const answered = new Set(later.flatMap((s) => (s.kind === "tool_result" ? [s.data.toolUseId] : [])));
  const held = (s: RunStep) => s.kind === "tool_call" && answered.has(s.data.toolUseId);
  return {
    before: steps.filter((s) => at(s) <= asked && !held(s)),
    after: [...steps.filter((s) => at(s) < (decided ?? 0) && held(s)), ...later],
  };
}

/**
 * Where a request acts, for the line under its title: the repository ("acme/loja"), the channel ("#infra") or the
 * path, without the number the title already says; null when its values don't say.
 */
export function approvalPlace(a: Pick<Approval, "params" | "tool" | "detail">): string | null {
  // The server names the repository and destination folder without showing the computer's full path.
  if (codingToolBaseName(a.tool) === "import_coding_project") return str(a.detail);
  const p = a.params ?? {};
  const owner = str(p.owner) ?? str(p.org);
  const repo = str(p.repo) ?? str(p.repository);
  if (repo) return owner && !repo.includes("/") ? `${owner}/${repo}` : repo;
  const channel = str(p.channel);
  if (channel) return channel.startsWith("#") ? channel : `#${channel}`;
  return str(p.path) ?? str(p.project) ?? null;
}

/**
 * Where a request acts, as its card says it under the title (ADR 0273): only for a connector, and only what the title
 * doesn't already say. The place it acts ("acme/loja"), else the connector's own name. A connector shows once: its
 * mark before the words (`marked`) when it has one of its own (`logo`), else its name in them ("acme/loja · Acme"),
 * never a monogram on a tile, and never the values it runs with ("Owner: acme · Repo: loja"). The app's own tools and a
 * mailbox go through nothing else to name: no line ("agentes.chat tool" said nothing; the request's screen keeps the
 * mailbox).
 */
export function whereOnCard(
  place: string | null,
  title: string,
  source: { kind: "mail" | "builtin" | "connector"; name: string; logo?: boolean },
): { card: string | null; marked: boolean } {
  if (source.kind !== "connector") return { card: null, marked: false };
  const untold = place && !title.includes(place) ? place : null;
  if (source.logo) return { card: untold ?? source.name, marked: true };
  return { card: untold ? `${untold} · ${source.name}` : source.name, marked: false };
}

/** A tool's code name, as a call's own line starts with it: snake case or dotted, no spaces (`panel.goal_upsert`). */
const CODE_NAME = /^[\w-]*[._][\w.-]*$/;
/** The values a call's own line carries after that name (`owner=acme`, engine `connectors/mcp.ts`). */
const CALL_VALUE = /^[\w.-]+=/;

/**
 * A request's line under its title wherever it is listed with others (a card of several, a digest, a task's screen),
 * the same on the web and the phone. A connector's says where it acts in words, by the card's own rule (`whereOnCard`):
 * the place its title doesn't already say ("acme/loja"), else its service's name when the caller gives it (`service`).
 * Never the values it runs with ("Owner: acme · Repo: loja · Pull number: 131"): only the request's details show them,
 * whole (`approvalValues` with `long`). An email: to whom and its subject. Any other's own detail, but not a call's own
 * line (`github.merge_pull_request · owner=acme · …`, a call kept after its connection went): where it acted instead,
 * else the rest of the line when it is words, never its `key=value` values.
 */
export function approvalDetail(
  approval: Pick<Approval, "detail" | "tool" | "params" | "connector" | "email">,
  { title = "", service = "", t }: { title?: string; service?: string; t?: TFunction } = {},
): string {
  if (isOutsideRequest(approval)) return approval.detail;
  if (t && approval.tool === "request_permission") {
    const permission = approval.params?.permission;
    if (typeof permission === "string" && permission.startsWith("personal-browser:"))
      return t("approval.personalBrowserLasts");
    return typeof permission === "string" && permission.startsWith("connector:")
      ? t("approval.connectorPermission")
      : t("approval.permissionLasts");
  }
  if (t && approval.tool === "request_public_link") {
    const s = approval.params?.snapshot as Record<string, unknown> | undefined;
    const name = s?.name ?? s?.title;
    if (typeof name === "string" && typeof s?.count === "number") {
      // Older pending requests had no lifetime in their snapshot and defaulted to 60 minutes.
      const minutes = s.minutes ?? approval.params.minutes ?? 60;
      // One file: its name already says what is included.
      const one = s.count === 1;
      const words =
        minutes === "never" || minutes === DRIVE_LINK_DEFAULT_MINUTES
          ? t(one ? "publicLink.permissionPeriodOne" : "publicLink.permissionPeriod", {
              name,
              total: s.count,
              duration: t(minutes === "never" ? "publicLink.never" : "publicLink.day"),
            })
          : t(one ? "publicLink.permissionOne" : "publicLink.permission", {
              name,
              total: s.count,
              minutes: Number(minutes),
            });
      return s.replaces ? `${words}. ${t("publicLink.replace")}` : words;
    }
  }
  const email = approval.email;
  if (email) return [email.to.join(", "), email.subject].filter(Boolean).join(" · ");
  const where = (name: string) =>
    whereOnCard(approvalPlace(approval), title, { kind: "connector", name, logo: true }).card ?? "";
  if (approval.connector) return where(service);
  const [first = "", ...rest] = approval.detail.split(" · ");
  if (rest.length === 0) return approval.detail;
  const named = toolKey(first).key === toolKey(approval.tool).key;
  if ((named || CODE_NAME.test(first)) && CALL_VALUE.test(rest[0] ?? "")) return where("");
  return named ? where("") || rest.join(" · ") : approval.detail;
}

/** What the text a request writes is, for its label (`approval.change.*`). */
export type ApprovalChangeKind = "description" | "comment" | "message" | "text";

/**
 * The text a request will write, shown before anyone decides (ADR 0273): a pull request's or an issue's new
 * description, a comment, a message; an email and a letter show as themselves instead. Null when it writes no text.
 */
export function approvalChange(
  a: Pick<Approval, "tool" | "params" | "email"> & Partial<Pick<Approval, "title" | "connector" | "detail">>,
): { kind: ApprovalChangeKind; key: string; text: string } | null {
  if (a.email || approvalLetter(a)) return null;
  const found = approvalText(a);
  if (!found) return null;
  const tool = a.tool.toLowerCase();
  const key = found.key.toLowerCase();
  const kind: ApprovalChangeKind = /comment|review/.test(tool)
    ? "comment"
    : /pull_request|issue/.test(tool) && (key === "body" || key === "description")
      ? "description"
      : /message|post|send|chat/.test(tool)
        ? "message"
        : "text";
  return { kind, key: found.key, text: found.text };
}

/** The one warning a request carries, when it has one worth saying: production, leaving the company, no way back. */
export type ApprovalWarning = "production" | "leaves" | "noUndo" | "revert" | "unsent" | "computer";

/**
 * The app's tools that run code on the computer the agent works on: its own, or a person's paired one (the approval
 * doesn't say which, so its words never claim whose).
 */
const ON_COMPUTER = new Set(["run_code", "run_skill_script"]);

/**
 * Its warning line (ADR 0273): what approving does that can't be taken back or reaches outside, from what the request
 * says (`approvalTraits`), never guessed. A merge says it can be reverted, code says it can change files on the
 * computer it runs on; a request with nothing to warn of says nothing. `tone`: "warn" for what can't be taken back or
 * goes to production.
 */
export function approvalWarning(
  a: Pick<Approval, "tool" | "scope" | "params" | "connector">,
): { warning: ApprovalWarning; tone: "warn" | "quiet" } | null {
  const traits = approvalTraits(a);
  const action = approvalAction(a);
  if (traits.includes("production")) return { warning: "production", tone: "warn" };
  if (traits.includes("external")) return { warning: "leaves", tone: "warn" };
  if (traits.includes("irreversible")) return { warning: "noUndo", tone: "warn" };
  if (action === "merge") return { warning: "revert", tone: "quiet" };
  if (traits.includes("unsent")) return { warning: "unsent", tone: "quiet" };
  if (!a.connector && ON_COMPUTER.has(a.tool)) return { warning: "computer", tone: "quiet" };
  return null;
}

/**
 * The command a `run_code` request runs, for its details to show as one block of code under its language, and the
 * values that block already says (left out of the rows: the timeout too, which only the technical details keep).
 */
export function approvalCommand(
  a: Pick<Approval, "tool" | "params"> & Partial<Pick<Approval, "connector">>,
): { code: string; language: string; keys: string[] } | null {
  if (a.connector || a.tool !== "run_code") return null;
  const code = typeof a.params?.code === "string" ? a.params.code.trim() : "";
  if (!code) return null;
  const language = typeof a.params?.language === "string" ? a.params.language : "";
  return { code, language, keys: ["code", "language", "timeout_seconds"] };
}

/** Values a request's details already say in words above its rows: the agent's why, when it gave one. */
export const approvalSaidKeys = (a: Pick<Approval, "why" | "params">): string[] =>
  a.why && typeof a.params?.why === "string" ? ["why"] : [];
