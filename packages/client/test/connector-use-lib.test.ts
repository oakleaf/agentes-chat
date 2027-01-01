import { describe, expect, test } from "bun:test";
import type { ConnectorDef, ToolDecision } from "../src/api/types";
import { sharedLevel } from "../src/lib/access-levels";
import {
  checkedLevel,
  connectChoices,
  connectChosen,
  levelChoices,
  levelOfUse,
  NAMES_SAID,
  namesAndMore,
  signInUnreachable,
  TOOL_GROUPS,
  TOOL_USES,
  toolGroups,
  toolUseOf,
  topLevel,
  usesOf,
  whoMode,
} from "../src/lib/connector-use";

const def = (over: Partial<ConnectorDef>): ConnectorDef => ({
  id: "service",
  label: "Service",
  description: "",
  kind: "remote_mcp",
  category: "dev",
  auth: ["oauth", "api_key"],
  oauthConfigured: true,
  available: true,
  serverUrl: "https://mcp.service.example/mcp",
  iconUrl: null,
  brandColor: null,
  scopes: [],
  tools: [],
  ...over,
});

describe("a tool's use, in three words", () => {
  test("each level reads as the use it is: asking first, off, or by itself", () => {
    const levels: ToolDecision[] = ["read", "write", "approval", "off"];
    expect(levels.map(toolUseOf)).toEqual(["auto", "auto", "ask", "off"]);
    expect(TOOL_USES).toEqual(["auto", "ask", "off"]);
  });

  test("asking and off save as themselves, whatever the tool was", () => {
    for (const level of ["read", "write", "approval", "off"] as const) {
      expect(levelOfUse({ level, suggested: "read" }, "ask")).toBe("approval");
      expect(levelOfUse({ level, suggested: "read" }, "off")).toBe("off");
    }
  });

  test("by itself keeps a tool that reads or writes as it is", () => {
    expect(levelOfUse({ level: "read", suggested: "write" }, "auto")).toBe("read");
    expect(levelOfUse({ level: "write", suggested: "read" }, "auto")).toBe("write");
  });

  test("by itself, a tool that asked or was off goes back to what the classifier said it does", () => {
    expect(levelOfUse({ level: "approval", suggested: "read" }, "auto")).toBe("read");
    expect(levelOfUse({ level: "off", suggested: "read" }, "auto")).toBe("read");
    expect(levelOfUse({ level: "off", suggested: "write" }, "auto")).toBe("write");
    // One it couldn't tell (it suggested asking) changes things.
    expect(levelOfUse({ level: "approval", suggested: "approval" }, "auto")).toBe("write");
    expect(levelOfUse({ level: "off", suggested: "off" }, "auto")).toBe("write");
  });

  test("a sensitive tool only asks or is off; the levels a tool lists decide its uses", () => {
    expect(usesOf({ sensitive: false })).toEqual(["auto", "ask", "off"]);
    expect(usesOf({ sensitive: true })).toEqual(["ask", "off"]);
    expect(usesOf({ sensitive: false, levels: ["read", "off"] })).toEqual(["auto", "off"]);
    // Its own list wins over the sensitive default.
    expect(usesOf({ sensitive: true, levels: ["approval"] })).toEqual(["ask"]);
  });
});

describe("the tools page's groups", () => {
  test("what asks a person first, what is off last; empty groups left out; each group keeps the tools' order", () => {
    expect(TOOL_GROUPS).toEqual(["approval", "write", "read", "off"]);
    const tools = [
      { name: "list", level: "read" as const },
      { name: "delete", level: "off" as const },
      { name: "close", level: "approval" as const },
      { name: "get", level: "read" as const },
      { name: "pay", level: "approval" as const },
    ];
    expect(toolGroups(tools).map((g) => [g.level, g.tools.map((x) => x.name)])).toEqual([
      ["approval", ["close", "pay"]],
      ["read", ["list", "get"]],
      ["off", ["delete"]],
    ]);
    expect(toolGroups([])).toEqual([]);
  });
});

describe("a check on Quem usa", () => {
  test("gives an agent without it the connection's top level", () => {
    expect(checkedLevel(["none", "read", "write"], "none")).toBe("write");
    // A connection that only reads gives reading.
    expect(checkedLevel(["none", "read"], "none")).toBe("read");
    expect(checkedLevel([], "none")).toBe("write");
  });

  test("leaves an agent already on it at another level as it is", () => {
    expect(checkedLevel(["none", "read", "write"], "read")).toBe("read");
    expect(checkedLevel(["none", "read", "write"], "custom")).toBe("custom");
    expect(checkedLevel(["none", "read", "write"], "write")).toBe("write");
  });
});

describe("names in a sentence", () => {
  const agents = (n: number) => Array.from({ length: n }, (_, i) => `Agente ${i + 1}`);

  test("all of them while one more would only say 'and 1 more'", () => {
    expect(namesAndMore([])).toEqual({ names: [], more: 0 });
    expect(namesAndMore(agents(NAMES_SAID + 1))).toEqual({ names: agents(NAMES_SAID + 1), more: 0 });
  });

  test("past that, the first four and how many more", () => {
    expect(namesAndMore(agents(6))).toEqual({ names: agents(4), more: 2 });
    expect(namesAndMore(agents(40))).toEqual({ names: agents(4), more: 36 });
    expect(namesAndMore(agents(3), 1)).toEqual({ names: ["Agente 1"], more: 2 });
  });
});

describe("a sign-in this server can't reach", () => {
  test("only a server listed without a key that would take our document at a public address", () => {
    const unreachable = { cimdUnreachable: true as const };
    expect(signInUnreachable(unreachable, def({ auth: ["oauth"] }))).toBe(true);
    expect(signInUnreachable(unreachable, def({}))).toBe(false);
    expect(signInUnreachable(unreachable, null)).toBe(false);
    expect(signInUnreachable({}, def({ auth: ["oauth"] }))).toBe(false);
    expect(signInUnreachable(null, def({ auth: ["oauth"] }))).toBe(false);
  });
});

describe("what Advanced settings has to offer before connecting", () => {
  test("a one-click server with a key besides its page has a choice for anyone", () => {
    expect(connectChoices(def({}), false, false)).toBe(true);
  });

  test("a server that only signs in on its page: only who manages connectors has its own OAuth app to set", () => {
    const oauthOnly = def({ auth: ["oauth"] });
    expect(connectChoices(oauthOnly, false, true)).toBe(false);
    expect(connectChoices(oauthOnly, true, false)).toBe(true);
  });

  test("for whom is a choice only for who manages connectors, with more than one person", () => {
    const composio = def({ via: "composio", auth: ["oauth"] });
    expect(connectChoices(composio, true, true)).toBe(true);
    expect(connectChoices(composio, true, false)).toBe(false);
    expect(connectChoices(composio, false, true)).toBe(false);
  });

  test("our connectors: a key besides the sign-in page, GitHub's app or an account, a key-only one nothing", () => {
    const github = def({ id: "github", kind: "catalog" });
    expect(connectChoices(github, false, false)).toBe(true);
    expect(connectChoices({ ...github, auth: ["oauth"] }, true, false)).toBe(true);
    expect(connectChoices({ ...github, auth: ["oauth"] }, false, false)).toBe(false);
    // No OAuth app on this server: the key is the only way, nothing to choose.
    const sentry = def({ id: "sentry", kind: "catalog", auth: ["oauth", "api_key"], oauthConfigured: false });
    expect(connectChoices(sentry, false, false)).toBe(false);
    expect(connectChoices(sentry, true, true)).toBe(true);
  });
});

describe("who uses it: every agent at the top level, or the ones picked", () => {
  test("the top level is what every agent gets", () => {
    expect(topLevel(["none", "read", "write"])).toBe("write");
    expect(topLevel(["none", "read"])).toBe("read");
  });
  test("all only while each agent has the whole connection", () => {
    expect(whoMode(["write", "write"], ["none", "read", "write"])).toBe("all");
    expect(whoMode(["write", "read"], ["none", "read", "write"])).toBe("some");
    expect(whoMode(["write", "custom"], ["none", "read", "write"])).toBe("some");
    expect(whoMode(["write", "none"], ["none", "read", "write"])).toBe("some");
    expect(whoMode(["read", "read"], ["none", "read"])).toBe("all");
    expect(whoMode([], ["none", "read", "write"])).toBe("some");
  });
  test("a level to pick only where there are two", () => {
    expect(levelChoices(["none", "read", "write"])).toEqual(["read", "write"]);
    expect(levelChoices(["none", "read"])).toEqual([]);
  });
});

describe("connectChosen", () => {
  const all = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const mine = all.slice(0, 2);
  test("the agents checked have it, of every agent there is; one the person can't change has nothing", () => {
    expect(connectChosen(all, mine, () => true)).toEqual({ agents: mine, total: 3 });
    expect(connectChosen(all, mine, (id) => id === "a")).toEqual({ agents: [{ id: "a" }], total: 3 });
    expect(connectChosen(all, mine, () => false)).toEqual({ agents: [], total: 3 });
  });
});

test("one level for several agents: the one they share, none while they differ or there is nobody", () => {
  expect(sharedLevel(["write", "write"])).toBe("write");
  expect(sharedLevel(["custom", "custom"])).toBe("custom");
  expect(sharedLevel(["read", "custom", "read"])).toBeNull();
  expect(sharedLevel([])).toBeNull();
});
