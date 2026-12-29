import { expect, test } from "bun:test";
import { resources } from "@agenteschat/i18n";
import i18next, { type TFunction } from "i18next";
import type { Approval } from "../src/index";
import {
  approvalPhase,
  approveAllByAgent,
  approveAllScope,
  approveAlwaysAlso,
  approveAlwaysKinds,
  approvedAlone,
  decidedRuns,
  digestCounts,
  digestGroups,
  digestRows,
} from "../src/lib/approval-card";
import { digestLine } from "../src/lib/approval-words";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-11-06T12:00:00Z");

const ask = (id: string, over: Partial<Approval> = {}): Approval => ({
  id,
  runId: `run-${id}`,
  agentId: "agent-ada",
  channelId: "c-eng",
  threadId: null,
  messageId: null,
  tool: "notes_create_page",
  scope: "custom:notes:write",
  title: `Create page ${id}`,
  detail: "",
  params: {},
  status: "pending",
  expiresAt: new Date(NOW + HOUR).toISOString(),
  createdAt: new Date(NOW - HOUR).toISOString(),
  decidedByUserId: null,
  decidedAt: null,
  reason: null,
  canDecide: true,
  routine: true,
  ...over,
});

const ids = (list: readonly Approval[]) => list.map((a) => a.id);

test("the routine group is what the server calls routine, still waits and is this person's to decide", () => {
  const items = [
    ask("a"),
    // A harmless name is not enough: only the server's word counts.
    ask("b", { routine: false }),
    ask("c", { routine: undefined }),
    // High risk by every word the app knows, and still the server's word alone decides.
    ask("d", { tool: "merge_pull_request", scope: "github:pr.merge" }),
    ask("e", { canDecide: false }),
    ask("f", { status: "approved" }),
    ask("g", { expiresAt: new Date(NOW - 1).toISOString() }),
    ask("h"),
  ];
  const groups = digestGroups(items, NOW);
  expect(ids(groups.routine)).toEqual(["a", "d", "h"]);
});

test("fewer than two routine ones are no group: each keeps its own card", () => {
  expect(digestGroups([ask("a"), ask("b", { routine: false }), ask("c", { routine: false })], NOW)).toEqual({
    routine: [],
  });
  expect(digestGroups([], NOW)).toEqual({ routine: [] });
});

test("a server that does not tell routine apart gives no group", () => {
  const old = ["a", "b", "c"].map((id) => ask(id, { routine: undefined }));
  expect(digestGroups(old, NOW).routine).toEqual([]);
});

test("the summary's first line counts what waits, and how it splits into routine and the rest", () => {
  const t = i18next.createInstance();
  void t.init({ lng: "pt-BR", fallbackLng: "en", resources, initAsync: false });
  const line = (items: Approval[]) => digestLine(t.t.bind(t) as unknown as TFunction, digestCounts(items, NOW));
  const risky = (id: string) => ask(id, { routine: false });
  expect(digestCounts([ask("a"), ask("b"), ask("c"), risky("d"), risky("e")], NOW)).toEqual({
    waiting: 5,
    routine: 3,
    careful: 2,
  });
  expect(line([ask("a"), ask("b"), ask("c"), risky("d"), risky("e")])).toBe(
    "5 aprovações esperando. 3 de rotina, 2 para olhar com calma.",
  );
  expect(line([ask("a"), ask("b")])).toBe("2 aprovações esperando. Todas de rotina.");
  // One routine request is no group: nothing splits.
  expect(line([ask("a"), risky("b")])).toBe("2 aprovações esperando.");
  expect(line([risky("a")])).toBe("1 aprovação esperando.");
  // Decided or past its deadline, a request no longer waits. With none left, the line goes.
  expect(line([ask("a", { status: "approved" }), ask("b", { expiresAt: new Date(NOW - 1).toISOString() })])).toBe("");
});

test("a routine group's rows: one agent's requests that read the same are one row, the first three show", () => {
  const titleOf = (a: Approval) => a.title;
  const detailOf = (a: Approval) => a.detail;
  const page = (id: string, over: Partial<Approval> = {}) =>
    ask(id, { title: "Create page", detail: `Note ${id}`, ...over });
  // Ten of one kind by one agent: one row with how many. What ten hold is too much to say under it.
  const ten = Array.from({ length: 10 }, (_, i) => page(String(i)));
  expect(digestRows(ten, titleOf, detailOf)).toEqual({
    rows: [{ id: "0", title: "Create page", agentId: "agent-ada", count: 10, detail: "", why: null }],
    hidden: 0,
    folds: false,
  });
  // Up to three are said whole.
  expect(digestRows(ten.slice(0, 3), titleOf, detailOf).rows[0]?.detail).toBe("Note 0, Note 1, Note 2");
  const reasons = [
    page("a", { why: "For the team" }),
    page("b", { why: "For the client" }),
    page("c", { why: "For  the team" }),
  ];
  expect(digestRows(reasons, titleOf, detailOf).rows.map((r) => [r.why, r.count])).toEqual([
    ["For the team", 2],
    ["For the client", 1],
  ]);
  // Another agent's, or another title, keeps its own row.
  const mixed = [page("a"), page("b", { agentId: "agent-theo" }), page("c", { title: "Update page" }), page("d")];
  expect(digestRows(mixed, titleOf, detailOf).rows.map((r) => [r.id, r.count, r.detail])).toEqual([
    ["a", 2, "Note a, Note d"],
    ["b", 1, "Note b"],
    ["c", 1, "Note c"],
  ]);
  // The same thing held twice is said once.
  expect(digestRows([page("a", { detail: "X" }), page("b", { detail: "X" })], titleOf, detailOf).rows[0]?.detail).toBe(
    "X",
  );

  const each = (n: number) => Array.from({ length: n }, (_, i) => page(String(i), { title: `Create page ${i}` }));
  // Four rows all show: a button would hide a single one.
  expect(digestRows(each(4), titleOf, detailOf)).toMatchObject({ hidden: 0, rows: { length: 4 } });
  // Past that, three show and the button counts the requests it holds back. Asked for, they all show.
  const long = [...each(9), page("x", { title: "Create page 8" })];
  const cut = digestRows(long, titleOf, detailOf);
  expect(cut.rows.map((r) => r.title)).toEqual(["Create page 0", "Create page 1", "Create page 2"]);
  expect(cut.hidden).toBe(7);
  // Shown whole it still folds, so it can close again.
  expect(cut.folds).toBe(true);
  expect(digestRows(long, titleOf, detailOf, true)).toMatchObject({ hidden: 0, rows: { length: 9 }, folds: true });
});

test("'Aprovar todos' per agent: each agent with two or more requests this person may decide, in the order asked", () => {
  const list = [
    ask("b2", { agentId: "agent-bia", createdAt: new Date(NOW - 10 * 60_000).toISOString() }),
    ask("a1", { createdAt: new Date(NOW - 30 * 60_000).toISOString() }),
    ask("a2", { createdAt: new Date(NOW - 20 * 60_000).toISOString() }),
    ask("a3", { canDecide: false }),
    ask("a4", { status: "approved" }),
    ask("b1", { agentId: "agent-bia", canDecide: false }),
  ];
  expect(approveAllByAgent(list, NOW).map((g) => [g.agentId, g.ids])).toEqual([["agent-ada", ["a1", "a2"]]]);
  // One its company's door holds is approved by itself, one press each.
  const door = {
    door: "https://door.example/mcp",
    signIn: "https://sign-in.example",
    client: "client",
    agent: "role",
    tool: "mail___send",
  };
  expect(
    approveAllByAgent([ask("a1"), ask("a2"), ask("mail", { door, readFirst: true })], NOW).map((g) => g.ids),
  ).toEqual([["a1", "a2"]]);
  // Past its deadline it is no longer waiting.
  expect(approveAllByAgent([ask("a1"), ask("a2", { expiresAt: new Date(NOW - 1).toISOString() })], NOW)).toEqual([]);
});

test("the line of all an agent's requests leaves out an email with files, which it doesn't name", () => {
  const letter = {
    ...{ verb: "send" as const, mailbox: "Ana", provider: null, original: null },
    ...{ from: "ana@example.com", to: ["bia@example.com"], cc: [], bcc: [], subject: "Hello", body: "" },
  };
  const files = [{ id: null, version: null, name: "salaries.txt", size: 3 }];
  const list = [ask("a", { email: letter }), ask("b"), ask("c", { email: { ...letter, files } })];
  expect(approveAllByAgent(list, NOW).map((g) => [g.items.map((a) => a.id), g.ids])).toEqual([
    [
      ["a", "b"],
      ["a", "b"],
    ],
  ]);
});

test("a command that takes a certificate is approved by itself, never with others", () => {
  const signs = ask("b", { tool: "run_code", title: "Use the certificate ACME_SIGNING" });
  const runs = ask("c", { tool: "run_code", title: "Run bash code with ACME_API_KEY" });
  expect(approveAllScope([ask("a"), signs, runs], NOW)).toEqual({ ids: ["a", "c"], waiting: 3, blocked: 0 });
  expect([signs, runs].map(approvedAlone)).toEqual([true, false]);
});

test("one to read first is left out of approving several, and nobody else is named for it", () => {
  const items = [ask("a"), ask("b", { readFirst: true }), ask("c", { canDecide: false })];
  expect(approveAllScope(items, NOW)).toEqual({ ids: ["a"], waiting: 3, blocked: 1 });
  expect(approveAllScope(items.slice(0, 2), NOW)).toEqual({ ids: ["a"], waiting: 2, blocked: 0 });
});

test("the foot's ⋯ on a card of several: each kind offered once, with the others it approves too", () => {
  const notes = { tool: "notes_create_page", actions: [] };
  const issue = { tool: "COMPOSIO_MULTI_EXECUTE_TOOL", actions: ["GITHUB_CREATE_AN_ISSUE_COMMENT"] };
  const items = [
    ask("a", { approveAlways: notes, title: "Create page" }),
    ask("b", { approveAlways: notes, title: "Create page" }),
    ask("c", { approveAlways: issue, tool: "composio_exec", title: "Comment" }),
    // Not offered to this person: it stays out of the entries, and so does what they can't decide.
    ask("d", { approveAlways: notes, approveAlwaysOff: "cover", title: "Other" }),
    ask("e", { approveAlways: notes, canDecide: false, title: "Other" }),
  ];
  const { kinds, faint } = approveAlwaysKinds(items, NOW);
  expect(kinds.map((k) => [k.approval.id, k.also])).toEqual([
    ["a", ["b"]],
    ["c", []],
  ]);
  expect(faint).toBeNull();
});

test("none offered: the faint choice says why on the first request this person may still decide", () => {
  const notes = { tool: "notes_create_page", actions: [] };
  const items = [
    ask("old", { approveAlways: null, expiresAt: new Date(NOW - HOUR).toISOString() }),
    ask("theirs", { approveAlways: null, canDecide: false }),
    ask("mine", { approveAlways: notes, approveAlwaysOff: "named" }),
    ask("later", { approveAlways: null, approveAlwaysOff: "mail" }),
  ];
  const { kinds, faint } = approveAlwaysKinds(items, NOW);
  expect(kinds).toEqual([]);
  expect(faint?.id).toBe("mine");
  expect(approveAlwaysKinds([ask("x", { canDecide: false })], NOW).faint).toBeNull();
});

test("decided requests of one kind, decision and decider in one minute read as one run; the rest stand alone", () => {
  const at = "2026-11-06T12:48:10.000Z";
  const done = (id: string, over: Partial<Approval> = {}) =>
    ask(id, { title: "Dismiss alert", status: "approved", decidedByUserId: "u-ana", decidedAt: at, ...over });
  const runs = decidedRuns(
    [
      done("a"),
      done("b", { decidedViaApp: null }),
      done("c", { decidedAt: "2026-11-06T12:48:59.000Z" }),
      // Another minute, another decider, a refusal, a reason: each breaks the run.
      done("d", { decidedAt: "2026-11-06T12:49:01.000Z" }),
      done("e", { decidedAt: "2026-11-06T12:49:02.000Z", decidedByUserId: "u-bia" }),
      done("f", { status: "refused", decidedAt: "2026-11-06T12:49:02.000Z", decidedByUserId: "u-bia" }),
      done("g", { status: "refused", decidedAt: "2026-11-06T12:49:02.000Z", decidedByUserId: "u-bia", reason: "No" }),
      done("h", { title: "Update branch" }),
      done("i", { title: "Update branch" }),
      done("j", { title: "Update branch", supersededById: "x" }),
      done("k", { title: "Update branch" }),
      ask("l"),
    ],
    (a) => a.title,
    (a) => a.id === "k",
  );
  expect(runs.map(ids)).toEqual([["a", "b", "c"], ["d"], ["e"], ["f"], ["g"], ["h", "i"], ["j"], ["k"], ["l"]]);
});

test("one to read first is approved with no other: not by Always approve on its kind, nor with the routine ones", () => {
  const notes = { tool: "notes_create_page", actions: [] };
  const items = ["a", "b", "c"].map((id) =>
    ask(id, { approveAlways: notes, title: "Create page", readFirst: id === "c" }),
  );
  const [first] = items;
  if (!first) throw new Error("no request");
  expect(approveAlwaysAlso(items, first)).toEqual(["b"]);
  expect(ids(digestGroups(items, NOW).routine)).toEqual(["a", "b"]);
});

test("approved while every agent is paused, a request waits its turn: neither running nor, later, done", () => {
  const approved = ask("a", { status: "approved", decidedAt: new Date(NOW).toISOString() });
  expect(approvalPhase(approved, NOW)).toBe("running");
  const held = { ...approved, agentsPaused: true as const };
  expect([NOW, NOW + 60 * 60_000].map((at) => approvalPhase(held, at))).toEqual(["queued", "queued"]);
});
