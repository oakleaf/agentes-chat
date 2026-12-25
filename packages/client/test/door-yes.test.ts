import { afterEach, beforeEach, expect, test } from "bun:test";
import { doorYes } from "../src/api/door-yes";

const realFetch = globalThis.fetch;
const DOOR = {
  signIn: "https://sign-in.example",
  client: "client",
  door: "https://door.example/mcp",
  agent: "arn:aws:iam::1:role/ada",
  tool: "mail___send",
};
const OTHER = { ...DOOR, door: "https://other-door.example/mcp", agent: "arn:aws:iam::1:role/bo" };
let sent: { url: string; bearer: string | null; body: string }[] = [];
let refusal: string | null = null;
let signedIn: string[] = [];
const signIn = async ({ door }: { door: string }) => {
  signedIn.push(door);
  return `token for ${door}`;
};

beforeEach(() => {
  sent = [];
  refusal = null;
  signedIn = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({
      url: String(url),
      bearer: new Headers(init?.headers).get("authorization"),
      body: String(init?.body),
    });
    return Response.json({
      jsonrpc: "2.0",
      id: 1,
      result: { isError: refusal !== null, content: [{ type: "text", text: refusal ?? "ok" }] },
    });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const asked = (id: string, door: typeof DOOR | null = DOOR) => ({
  id,
  params: { subject: id },
  door,
});
const toDoor = (door = DOOR.door) => sent.filter((one) => one.url === door).map((one) => JSON.parse(one.body).params);

const AT = "2026-12-24T20:00:00.001Z";

test("a held call's yes names the approval, its agent, the committed decision and the call", async () => {
  const give = await doorYes(asked("one"), signIn);
  expect(toDoor()).toEqual([]);
  await give(AT);
  expect(toDoor()).toEqual([
    {
      name: "approvals___decide",
      arguments: {
        approval: "one",
        agent: DOOR.agent,
        decision: "approve",
        decided: AT,
        call: { name: "mail___send", arguments: { subject: "one" } },
      },
    },
  ]);
  // one this app did not decide gets no yes
  await (await doorYes(asked("two"), signIn))(null);
  expect(toDoor()).toHaveLength(1);
});

test("requests of two companies: each yes goes to its own company's door, with a sign-in of its own", async () => {
  await (await doorYes(asked("one"), signIn))(AT);
  await (await doorYes(asked("theirs", OTHER), signIn))(AT);
  const said = (door: string) => toDoor(door).map((one) => [one.arguments.approval, one.arguments.agent]);
  expect(said(DOOR.door)).toEqual([["one", DOOR.agent]]);
  expect(said(OTHER.door)).toEqual([["theirs", OTHER.agent]]);
  expect(signedIn).toEqual([DOOR.door, OTHER.door]);
  expect(sent.every(({ url, bearer }) => bearer === `Bearer token for ${url}`)).toBe(true);
});

test("the door's own words reach the person when it does not take the yes", async () => {
  refusal = "You are not on this tool's list.";
  await expect((await doorYes(asked("one"), signIn))(AT)).rejects.toThrow(refusal);
});

test("an app with no sign-in at the door takes no approval that needs one, and any other", async () => {
  await expect(doorYes(asked("one"), undefined)).rejects.toThrow("web app");
  await (await doorYes(asked("free", null), undefined))(AT);
  expect(sent).toEqual([]);
});
