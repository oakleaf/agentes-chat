import { expect, test } from "bun:test";
import { doorOf, heldMail } from "../src";
import { DOOR_META_KEY, saidDoor } from "../src/approval-doors";

const signIn = { signIn: "https://sign-in.example", client: "client" };
const said = { door: "https://one.example/mcp", agent: "role/ada" };

test("a request's door is what the door said when the agent asked, and its sign-in this server's own setting alone", () => {
  const door = saidDoor("mail___send", {
    [DOOR_META_KEY]: { ...said, signIn: "https://elsewhere.example", client: "x" },
  });
  expect(door).toEqual({ ...said, tool: "mail___send" });
  expect(doorOf({ origin: { door } }, signIn)).toEqual({ ...said, tool: "mail___send", ...signIn });
  expect(doorOf({ origin: { door } }, null)).toMatchObject(said);
  expect(doorOf({ origin: { kind: "unattended" } }, signIn)).toBeNull();
  expect(doorOf({ origin: null }, signIn)).toBeNull();
  for (const meta of [undefined, {}, { [DOOR_META_KEY]: "https://one.example/mcp" }])
    expect(saidDoor("mail___send", meta)).toBeUndefined();
  expect(saidDoor("mail___send", { [DOOR_META_KEY]: { ...said, door: "http://one.example/mcp" } })).toBeUndefined();
  expect(saidDoor("mail___send", { [DOOR_META_KEY]: { door: said.door } })).toBeUndefined();
});

test("a held mail leaves no value out: what the mail has no place for comes by its name", () => {
  const params = {
    to: "ada@example.com",
    cc: "",
    subject: "Re: Hours",
    body: "Hello",
    in_reply_to: "<1@example.com>",
    threadId: "18c",
    later: { on: 1 },
    note: null,
    label: "",
  };
  expect(heldMail({ params }, { tool: "googleads___mutate" })).toBeNull();
  expect(heldMail({ params }, { tool: "mail___send" })).toMatchObject({
    to: [],
    subject: "Re: Hours",
    body: "Hello",
    original: { subject: "Hours" },
    others: [
      { name: "to", value: "ada@example.com" },
      { name: "in_reply_to", value: "<1@example.com>" },
      { name: "threadId", value: "18c" },
      { name: "later", value: '{"on":1}' },
      { name: "note", value: "null" },
      { name: "label", value: '""' },
    ],
  });
  const design = heldMail({ params: { ...params, html: "<p>Hello</p>" } }, { tool: "mail___send" });
  expect(design?.html).toBe("<p>Hello</p>");
  expect(design?.others?.map(({ name }) => name)).not.toContain("html");
  // not a text: still named, never dropped
  expect(heldMail({ params: { ...params, html: 1 } }, { tool: "mail___send" })?.others).toContainEqual({
    name: "html",
    value: "1",
  });
});
