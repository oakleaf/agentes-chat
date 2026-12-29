import { expect, test } from "bun:test";
import { doorOf, heldMail } from "../src";

const at = (name: string) => ({ door: `https://${name}/mcp`, signIn: "https://sign-in.example", client: "client" });
const doors: NonNullable<Parameters<typeof doorOf>[1]> = [
  { ...at("one.example"), tools: ["mail___send"], agents: { ada: "role/ada" } },
  { ...at("two.example"), tools: ["mail___send"], agents: { bo: "role/bo" } },
];

// an agent's name for a server's tool starts with its connection's (`exposedToolName`), and is cut at 64 characters
test("a held tool has its own agent's company's door, by the door's own name for it; another tool, or an agent no company names, has none", () => {
  const send = { tool: "mail___send" };
  expect(doorOf({ tool: "our_door_mail___send", agentId: "ada" }, doors)).toEqual({
    ...at("one.example"),
    ...send,
    agent: "role/ada",
  });
  expect(doorOf({ tool: "our_door_mail___send", agentId: "bo" }, doors)).toEqual({
    ...at("two.example"),
    ...send,
    agent: "role/bo",
  });
  expect(doorOf({ tool: `${"a".repeat(56)}_mail___`, agentId: "ada" }, doors)?.tool).toBe("mail___send");
  expect(doorOf({ tool: "our_door_mail___send_later", agentId: "ada" }, doors)).toBeNull();
  expect(doorOf({ tool: "our_door_mail___read", agentId: "ada" }, doors)).toBeNull();
  expect(doorOf({ tool: "our_door_mail___send", agentId: "cy" }, doors)).toBeNull();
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
