import { afterEach, expect, spyOn, test } from "bun:test";
import { setupDom } from "@agenteschat/ui/testing/dom";

setupDom();

import type { Run, RunStep } from "@agenteschat/client";
import { cleanup, fireEvent } from "@testing-library/react";
import { RunMap, RunMapButton } from "@/components/RunMap";
import { ADA_ID, createFakeApi, GENERAL_ID, seedState } from "./fake-api";
import { renderPage, settle } from "./render";

afterEach(() => cleanup());

const RUN_ID = "00000000-0000-4000-8000-00000000f001";
const SERVER_ID = "00000000-0000-4000-8000-00000000f002";
const refs = Array.from({ length: 20 }, (_, i) => ({
  rank: i + 1,
  sourceId: "brain",
  slug: `notes/page-${i + 1}`,
  chunkId: 1000 + i,
  at: 1 + i * 530,
}));

/** A finished run that loaded a skill, then searched a brain whose answer named twenty pages. */
function seeded() {
  const state = seedState();
  const run: Run = {
    id: RUN_ID,
    agentId: ADA_ID,
    channelId: GENERAL_ID,
    threadId: "",
    trigger: "mention",
    status: "done",
    error: null,
    what: "what do we know about acme?",
    turns: 2,
    inputTokens: 0,
    outputTokens: 0,
    createdAt: "2026-10-14T13:40:00.000Z",
    finishedAt: "2026-10-14T13:41:00.000Z",
  };
  const at = "2026-10-14T13:40:10.000Z";
  const steps: RunStep[] = [
    {
      seq: 1,
      kind: "tool_call",
      createdAt: at,
      data: { toolUseId: "t1", name: "load_skill", input: { name: "brain-research" } },
    },
    {
      seq: 2,
      kind: "tool_result",
      createdAt: at,
      data: {
        toolUseId: "t1",
        name: "load_skill",
        isError: false,
        content: "Skill loaded.",
        data: { skill: { id: "s1", name: "brain-research", version: 3 } },
      },
    },
    {
      seq: 3,
      kind: "tool_call",
      createdAt: at,
      data: { toolUseId: "t2", name: "brain_gw___acme__search", connector: "Brain", input: { query: "acme" } },
    },
    {
      seq: 4,
      kind: "tool_result",
      createdAt: at,
      data: {
        toolUseId: "t2",
        name: "brain_gw___acme__search",
        isError: false,
        content: "[…]",
        data: { connector: "custom", serverId: SERVER_ID, pages: { brain: "acme", refs } },
        trace: { traceId: RUN_ID.replaceAll("-", ""), spanId: "5fa11eaeaec0eb53" },
      },
    },
  ];
  state.runs.push(run);
  state.runSteps = { ...state.runSteps, [RUN_ID]: steps };
  return state;
}

test("the map shows the skill it loaded, the search, and every page the whole answer named; a page opens with the viewer's own sign-in", async () => {
  const api = createFakeApi(seeded());
  const read = spyOn(api.customConnectors, "readBrainPage");
  await renderPage(<RunMap runId={RUN_ID} onClose={() => {}} />, { api, org: true });
  await settle(5);
  // Drawn over the page, outside the message row whose box would clip it.
  const container = document.body;
  const calls = [...container.querySelectorAll(".run-map__call")];
  expect(calls.map((c) => c.getAttribute("data-kind"))).toEqual(["skill", "tool"]);
  expect(calls[0]?.textContent).toContain("brain-research");
  expect(calls[1]?.textContent).toContain("search");
  const pages = [...container.querySelectorAll(".run-map__page")];
  expect(pages).toHaveLength(20);
  // The rows past the step's 4000 characters are drawn apart: the step's text never showed them.
  expect(pages.filter((p) => p.hasAttribute("data-past"))).toHaveLength(12);
  expect(container.querySelector(".run-map__note")?.textContent).toContain("5fa11eaeaec0eb53");
  const last = pages.at(-1);
  if (!last) throw new Error("no page");
  fireEvent.click(last);
  await settle(5);
  expect(read).toHaveBeenCalledWith(expect.any(String), {
    serverId: SERVER_ID,
    brain: "acme",
    sourceId: "brain",
    slug: "notes/page-20",
    chunkId: 1019,
  });
  // The fake has no connection of the viewer's own: it says how to read it, and shows nothing of the page.
  expect(container.textContent).toContain("Conecte este cérebro como você mesmo");
});

test("a map stays open when its reply is drawn anew, as when its run ends", async () => {
  const api = createFakeApi(seeded());
  const first = await renderPage(<RunMapButton runId={RUN_ID} />, { api, org: true });
  const button = first.container.querySelector("button");
  if (!button) throw new Error("no button");
  fireEvent.click(button);
  await settle(5);
  expect(document.body.querySelector(".run-map")).not.toBeNull();
  first.unmount();
  expect(document.body.querySelector(".run-map")).toBeNull();
  const again = await renderPage(<RunMapButton runId={RUN_ID} />, { api, org: true });
  await settle(5);
  expect(again.container.querySelector("button")?.getAttribute("aria-expanded")).toBe("true");
  expect(document.body.querySelectorAll(".run-map__page")).toHaveLength(20);
});
