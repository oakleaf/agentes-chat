import type { TFunction } from "i18next";
import type { ConnectorDef, ToolDecision } from "../api/types";
import type { Level, LevelState } from "./access-levels";
import { personalAllowed } from "./connected";
import { joinNames } from "./format";
import { SENSITIVE_LEVELS } from "./tool-review";

/**
 * A connector's dialog (web) and screen (phone), after connecting asked nothing: who uses it is a check per agent,
 * and what they can do is each tool's use in three words, the tools grouped by the level they work at.
 */

/** A tool's use, in the three words a person picks from: it works by itself, it asks first, or it is off. */
export type ToolUse = "auto" | "ask" | "off";

export const TOOL_USES: readonly ToolUse[] = ["auto", "ask", "off"];

/** The use a level is. */
export const toolUseOf = (level: ToolDecision): ToolUse =>
  level === "approval" ? "ask" : level === "off" ? "off" : "auto";

/**
 * The level a picked use saves. "By itself" keeps a tool that reads or writes as it is; one that asked or was off
 * goes back to what the classifier said it does, and a tool it couldn't tell (it suggested asking) changes things.
 */
export function levelOfUse(tool: { level: ToolDecision; suggested: ToolDecision }, use: ToolUse): ToolDecision {
  if (use === "ask") return "approval";
  if (use === "off") return "off";
  if (tool.level === "read" || tool.level === "write") return tool.level;
  return tool.suggested === "read" ? "read" : "write";
}

/** The uses a tool may take: a sensitive one (delete, send, pay) only asks or is off. */
export function usesOf(tool: { sensitive: boolean; levels?: readonly ToolDecision[] }): ToolUse[] {
  const levels = tool.levels ?? (tool.sensitive ? SENSITIVE_LEVELS : null);
  if (!levels) return [...TOOL_USES];
  return TOOL_USES.filter((u) => levels.some((l) => toolUseOf(l) === u));
}

/** The groups the tools page shows, in this order: what asks a person first, what is off last. */
export const TOOL_GROUPS: readonly ToolDecision[] = ["approval", "write", "read", "off"];

/** The tools by the level they work at, in `TOOL_GROUPS` order, empty groups left out. */
export function toolGroups<T extends { level: ToolDecision }>(tools: readonly T[]) {
  return TOOL_GROUPS.map((level) => ({ level, tools: tools.filter((x) => x.level === level) })).filter(
    (g) => g.tools.length > 0,
  );
}

/**
 * The level a check on "Quem usa" gives an agent: the connection's top one. An agent already on it at another level
 * (only reading, or tool by tool) keeps it while checked.
 */
export function checkedLevel(levels: readonly Level[], current: LevelState): LevelState {
  if (current !== "none") return current;
  return levels.includes("write") ? "write" : (levels[levels.length - 1] ?? "write");
}

/** The level "Todos os agentes" gives each agent: the connection's top one. */
export const topLevel = (levels: readonly Level[]): Level => checkedLevel(levels, "none") as Level;

/**
 * "Quem usa"'s choice, read from every agent's level now: `all` while each has the connection's whole level, else
 * `some`. An agent without it, or with only part of it (reading, tool by tool), is a pick of its own, listed with it.
 */
export function whoMode(now: readonly LevelState[], levels: readonly Level[]): "all" | "some" {
  const top = topLevel(levels);
  return now.length > 0 && now.every((l) => l === top) ? "all" : "some";
}

/**
 * What a person picks between for an agent that has the connection ("Ler", "Ler e escrever"), lowest first: nothing
 * when the connection has one level only (it only reads).
 */
export function levelChoices(levels: readonly Level[]): Level[] {
  const on = levels.filter((l) => l !== "none");
  return on.length > 1 ? on : [];
}

/** How many agents' names a sentence says before "and N more". */
export const NAMES_SAID = 4;

/** The names a sentence says, and how many more there are beyond them. */
export function namesAndMore(names: readonly string[], said = NAMES_SAID) {
  if (names.length <= said + 1) return { names: [...names], more: 0 };
  return { names: names.slice(0, said), more: names.length - said };
}

/** How many apps an agent's line names before "and N more". */
export const APPS_SAID = 2;

/** An app's name that fits any line keeps to one ("Google Drive"); a longer one may wrap at its spaces. */
const unbroken = (name: string) => (name.length <= 24 ? name.replaceAll(" ", "\u00a0") : name);

/**
 * What an agent's line in Settings › Agents and access says of the workspace's `total` apps: the ones it uses by name,
 * those past the line's room counted, or that it uses every one (only when they are more than the line names).
 */
export function appsInUseText(t: TFunction, used: readonly string[], total: number) {
  if (used.length === 0) return t("access.uses.none");
  const said =
    used.length > APPS_SAID
      ? { names: used.slice(0, APPS_SAID), more: used.length - APPS_SAID }
      : { names: used, more: 0 };
  if (said.more > 0 && used.length >= total) return t("access.uses.all", { count: total });
  const names = said.names.map(unbroken).join(", ");
  return said.more > 0 ? t("access.uses.more", { names, count: said.more }) : names;
}

/**
 * Who can use a connection, as its connect's last step left it: every agent, a few by name, or none ("Ana e Bia
 * podem usar."). `names`: the agents that have it; `total`: how many the person could give it to.
 */
export function whoCanUseText(t: TFunction, chosen: { names: readonly string[]; total: number }) {
  if (chosen.names.length === 0) return t("connectFlow.done.nobody");
  if (chosen.names.length >= chosen.total) return t("connectFlow.done.everyone");
  const said = namesAndMore(chosen.names);
  return said.more > 0
    ? t("connectFlow.done.someMore", { names: said.names.join(", "), count: said.more })
    : t("connectFlow.done.some", { names: joinNames(said.names, t), count: said.names.length });
}

/**
 * Who has a new connection after its connect's last step: the agents checked there and nobody else, as connecting gives
 * it to no agent. `total`: every agent it could be given to.
 */
export function connectChosen<A extends { id: string }>(
  all: readonly A[],
  mine: readonly A[],
  has: (id: string) => boolean,
): { agents: A[]; total: number } {
  return { agents: mine.filter((a) => has(a.id)), total: all.length };
}

/** The mark a server by address shows in its art: it has no brand of its own (a plug, the web's public `connectors/`). */
export const MCP_MARK = "/connectors/mcp.svg";
export const MCP_ICON = { iconUrl: MCP_MARK, brandColor: null };

/**
 * A server that would take our client ID metadata document but this server's address isn't public https
 * (`cimdUnreachable`), listed with no key: nothing can connect it here, so only the line saying why shows.
 */
export const signInUnreachable = (
  needs: { cimdUnreachable?: true } | null | undefined,
  listed: Pick<ConnectorDef, "auth"> | null | undefined,
) => Boolean(needs?.cimdUnreachable && listed && !listed.auth.includes("api_key"));

/**
 * Whether connecting `def` has anything to choose beyond the common case, which "Configurações avançadas" opens: for
 * whom (who manages connectors, where personal ones exist), a key besides the sign-in page, the workspace's own OAuth
 * app (a server by address), or GitHub's app or an account.
 */
export function connectChoices(def: ConnectorDef, admin: boolean, severalPeople: boolean) {
  const forWhom = admin && severalPeople && personalAllowed(def.id);
  if (def.via === "composio") return forWhom;
  const oauth = def.kind === "remote_mcp" || Boolean(def.oauthConfigured && def.auth.includes("oauth"));
  return (
    forWhom ||
    (oauth && def.auth.includes("api_key")) ||
    (admin && def.kind === "remote_mcp") ||
    (admin && def.id === "github")
  );
}
