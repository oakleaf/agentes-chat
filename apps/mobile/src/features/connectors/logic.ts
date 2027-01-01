import type {
  ApprovalsLevel,
  ConnectorCategory,
  ConnectorDef,
  CustomConnectStart,
  PluginRecipe,
} from "@agenteschat/client";
import type { Level, LevelState } from "@agenteschat/client/lib/access-levels";
import { askingCapability, sensitiveAsks } from "@agenteschat/client/lib/approvals-level";
import {
  codingStoreBrand,
  codingStoreDetails,
  codingStoreSearch,
  isT3Server,
} from "@agenteschat/client/lib/coding-store";
import { hiddenWithoutComposio } from "@agenteschat/client/lib/composio";
import {
  CONNECTOR_MARK,
  type ConnectedItem,
  connectedSummary,
  isGitHostConnector,
  OWN_MARK,
  personalAllowed,
  SERVER_ICON,
} from "@agenteschat/client/lib/connected";
import { checkedLevel, namesAndMore, whoMode } from "@agenteschat/client/lib/connector-use";
import { heldWhole, joinNames } from "@agenteschat/client/lib/format";
import { plainInline } from "@agenteschat/client/lib/markdown";
import { messagePath, parseMessageLink } from "@agenteschat/client/lib/message-links";
import { connectorName, scopeText } from "@agenteschat/client/lib/scopes";
import { connectorSearchDoc, pluginSearchDoc, rankStore } from "@agenteschat/client/lib/store-search";
import { matchesWords } from "@agenteschat/ui/search";
import type { TFunction } from "i18next";
import { type CodingTile, isPluginTile, type StoreDef } from "./plugins";

export { codingTiles } from "@agenteschat/client/lib/coding-store";
export { type ConnectionTab, connectionTabs } from "@agenteschat/client/lib/connected";
/** Shared with the web's connect flow. */
export { connectChoices, MCP_MARK } from "@agenteschat/client/lib/connector-use";

/**
 * The connectors gallery on the phone: pure pieces the screen and
 * the tests share. No React Native imports.
 */

/**
 * Suggestions, in order (the web's list, its mailboxes and database aside): the tools a team reaches for every day, the
 * first ready here and not connected yet featured, the rest standing in for those that aren't. `plugin:<id>` is a
 * plugin (ADR 0280), offered to who manages connectors.
 */
export const SUGGESTED = [
  "plugin:x-api",
  "instagram",
  "sentry",
  "notion",
  "linear",
  "github",
  "figma",
  "canva",
  "slack",
  "hubspot",
  "drive",
  "stripe",
];

/** A category of the store: the catalog's, and the plugins' own (ADR 0280). */
export type StoreCategory = ConnectorCategory | PluginRecipe["category"];

/** Categories in the order their shelves stand; the plugins' own (messaging, app stores) last. */
export const CATEGORIES: StoreCategory[] = [
  "dev",
  "product",
  "docs",
  "data",
  "payments",
  "sales",
  "support",
  "marketing",
  "automation",
  "social",
  "messaging",
  "appStores",
];

/**
 * The organization's live connection to a catalog service, counted as the web counts it (`connectedItems`:
 * our connector's connection, or a vendor's server connected by its address, like Sentry's or Linear's).
 */
export function connectionOf(def: ConnectorDef, items: ConnectedItem[]): ConnectedItem | undefined {
  return items.find((i) => i.def?.id === def.id);
}

/** The account and its store page share a mark, including servers renamed after setup. */
export function connectionBrand(item: ConnectedItem) {
  return item.server && isT3Server(item.server) ? codingStoreBrand("t3") : item.def;
}

/** The shelf includes installed apps too, so it can lead straight to their access settings. */
export const tileConnected = (d: StoreDef) => ("provider" in d ? d.connected : isPluginTile(d) && d.on.size > 0);

/**
 * What an admin does with a connected account on its screen: rename it and sign it in again; an MCP server also
 * takes another account (a catalog connector has one). GitHub through the agentes.chat app alone has no sign-in to
 * renew: its accounts are the app's installations.
 */
export function accountActions(
  item: Pick<ConnectedItem, "custom" | "viaGithubApp">,
): ("rename" | "reconnect" | "add")[] {
  if (item.viaGithubApp) return ["rename"];
  return item.custom ? ["rename", "reconnect", "add"] : ["rename", "reconnect"];
}

/** A shelf of the catalog: one category's services (and plugins). */
export interface Shelf<T extends { category: string } = ConnectorDef> {
  key: StoreCategory;
  defs: T[];
}

/**
 * The catalog as shelves (Conectores): each category in `CATEGORIES`' order with the services offered in it; a
 * category with none has no shelf. The suggested services are the featured cards above (`FeaturedCards`), and are on
 * their category's shelf too: each shelf is the whole of what it names.
 */
export function catalogShelves<T extends { category: string }>(offered: readonly T[]): Shelf<T>[] {
  const shelves: Shelf<T>[] = [];
  for (const key of CATEGORIES) {
    const defs = offered.filter((d) => d.category === key);
    if (defs.length > 0) shelves.push({ key, defs });
  }
  return shelves;
}

/** Rows in a shelf's column: the columns slide sideways, three services each. */
export const SHELF_ROWS = 3;

/** A shelf's columns, `rows` services each, in order. */
export function shelfColumns<T>(items: readonly T[], rows = SHELF_ROWS): T[][] {
  const columns: T[][] = [];
  for (let i = 0; i < items.length; i += rows) columns.push(items.slice(i, i + rows));
  return columns;
}

/**
 * The suggestions that can be connected here and aren't yet, in `SUGGESTED`'s order (three by default); a plugin
 * among them (`plugins`, who manages connectors gets them) while no agent has it yet.
 */
export function suggestionsOf<P extends { id: string; on: ReadonlySet<string> }>(
  catalog: ConnectorDef[],
  items: ConnectedItem[],
  count = 3,
  plugins: readonly P[] = [],
): (ConnectorDef | P)[] {
  const out: (ConnectorDef | P)[] = [];
  for (const id of SUGGESTED) {
    const plugin = plugins.find((p) => p.id === id);
    const def = catalog.find((d) => d.id === id);
    if (plugin && plugin.on.size === 0) out.push(plugin);
    else if (def?.available && !connectionOf(def, items)) out.push(def);
    if (out.length === count) break;
  }
  return out;
}

/**
 * The app store's search, the web's (ADR 0016 addendum of 2026-12-17): the services and plugins that match, best first
 * (`rankStore`: accents, case, the words' order, a plural or a slip of the keys don't matter; the name weighs most, then
 * what else it is called, its category, what it does and what agents could do with it).
 */
export function searchStore<T extends { def: StoreDef }>(
  t: TFunction,
  exists: (key: string) => boolean,
  rows: readonly T[],
  query: string,
): T[] {
  const docOf = ({ def }: T) =>
    "provider" in def
      ? codingStoreSearch(t, def)
      : isPluginTile(def)
        ? pluginSearchDoc(t, exists, def.recipe)
        : connectorSearchDoc(t, def);
  return rankStore(rows, query, docOf).map((hit) => hit.item);
}

/** The connected row's mailboxes: a sign-in still pending (or left unfinished) has no name or address to show. */
export const shownMailboxes = <T extends { status: string }>(accounts: T[]) =>
  accounts.filter((a) => a.status !== "pending");

/**
 * The gallery's tiles: the ones that open first, "Em breve" last (as on the web). A connected one opens its
 * connection, even one connected by its address whose vendor hasn't approved agentes.chat yet (`soon`); a `soon`
 * one not connected gets a lock and opens nothing. One that connects only through Composio, on a server without it,
 * isn't shown unless connected.
 */
export function galleryTiles(list: ConnectorDef[], items: ConnectedItem[]) {
  return list
    .filter((def) => !hiddenWithoutComposio(def) || connectionOf(def, items))
    .map((def) => {
      const connected = Boolean(connectionOf(def, items));
      return {
        def,
        connected,
        opens: (def.available && !def.soon) || connected,
        locked: def.soon === true && !connected,
      };
    })
    .sort((a, b) => Number(b.opens) - Number(a.opens));
}

/**
 * Why the sheet asks for a key: the server only lets in apps it approved (`not_approved`, with its own words on the
 * next line when it gave any), it said no to the request headers sent alone (`sentHeaders`), or it has no sign-in.
 */
export function needsKeyText(
  t: TFunction,
  start: Extract<CustomConnectStart, { status: "needs_key" }>,
  name: string,
  sentHeaders = false,
  /** Who may give the workspace its own OAuth app is pointed there instead of to a key. */
  ownClient = false,
) {
  if (start.reason !== "not_approved") {
    return t(sentHeaders ? "connectFlow.headers.refused" : "mobile.connectors.needsKey");
  }
  // The phone draws this line as plain text: the shared copy's `PUBLIC_URL` loses its code marks.
  const text = start.cimdUnreachable
    ? plainInline(t("connectFlow.needsPublicUrl", { name }))
    : t(ownClient ? "connectFlow.ownClient.notApproved" : "connectFlow.notApproved", { name });
  return start.detail ? `${text}\n${t("connectFlow.serverSaid", { detail: start.detail })}` : text;
}

/**
 * A shared line about request headers with its `<names/>` said as a list ("X-API-Key e X-Tenant"): the web draws each
 * name as code there, the phone as words. A name never breaks at its hyphens. The names go in through a function:
 * `$&` and `$'` in a name are its own characters, not patterns of the replacement.
 */
export const headerNamesText = (
  t: TFunction,
  key: "connectors.sendsToo" | "connectFlow.headers.saved" | "connectFlow.headers.dropping",
  names: readonly string[],
) => t(key, { count: names.length }).replace("<names/>", () => joinNames(names.map(heldWhole), t));

/** How a service connects on the phone: signing in in the browser, a key, or either. */
export type ConnectHow = "signIn" | "key" | "either";

export function connectHow(def: ConnectorDef): ConnectHow {
  // A vendor's official server: its own sign-in (or a key when it asks for one).
  if (def.kind === "remote_mcp") return "signIn";
  const signIn = def.oauthConfigured && def.auth.includes("oauth");
  const key = def.auth.includes("api_key");
  return signIn && key ? "either" : signIn ? "signIn" : "key";
}

/**
 * What a connect starts from: a catalog service (`def`), or an account it signs in again (`mode` "reconnect") or
 * joins (`mode` "add", a server by address); `account`: GitHub's own sign-in rather than the agentes.chat app;
 * `personal`: asked from Pessoal, so a new one starts as the person's own.
 */
export interface ConnectTarget {
  def: ConnectorDef | null;
  /** A personal MCP from an installed package. The server also checks org and ownership at sign-in. */
  initialAgentIds?: string[] | undefined;
  packagePath?: string | undefined;
  mcpUrl?: string | undefined;
  item?: ConnectedItem | undefined;
  mode?: "add" | "reconnect" | undefined;
  account?: boolean | undefined;
  personal?: boolean | undefined;
}

/** A package's computer fallback reopens the receipt and its consent prompt. Never send credentials or agent ids. */
export function packageHandoffLink(server: string, orgId: string, path?: string): string | null {
  const link = path && parseMessageLink(path);
  if (!link || link.orgId !== orgId) return null;
  const receipt = messagePath(orgId, {
    id: link.messageId,
    channelId: link.channelId ?? "",
    threadId: link.threadId,
  });
  return receipt === path ? server.replace(/\/$/, "") + receipt : null;
}

/** A server connected by its address (any, or a vendor's official one), not our catalog connector. */
export const connectsByAddress = ({ def, item }: Pick<ConnectTarget, "def" | "item">) =>
  Boolean(item?.server) || def === null || def.kind === "remote_mcp";

/** Through Composio (ADR 0107): its page signs in, never a key of ours. */
export const connectsViaComposio = ({ def, item }: Pick<ConnectTarget, "def" | "item">) =>
  item ? item.viaComposio : def?.via === "composio";

/**
 * Whether the connection is the person's own (ADR 0099 addendum): another account or a new sign-in keeps its owner;
 * a new one is the team's for who manages connectors unless asked from Pessoal, anyone else's their own. A service
 * only the team connects (`personalAllowed`) is always the team's.
 */
export function connectsAsOwn(target: ConnectTarget, admin: boolean): boolean {
  if (target.mode && target.item) return Boolean(target.item.ownerUserId);
  if (!personalAllowed(target.def?.id ?? target.item?.def?.id)) return false;
  return Boolean(target.personal) || !admin;
}

/**
 * How a connect goes, asking nothing it can assume (ADR 0016 addendum of 2026-12-10): `app`, the agentes.chat GitHub
 * app (ADR 0156) where the team's GitHub can install it; `signIn`, straight to the service's own page; `form`, a
 * screen first, only for what must be typed or said: an address, a key (a service with no sign-in page here, or an
 * account that signed in with one), or X's consent.
 */
export type ConnectWay = "app" | "signIn" | "form";

export function connectWay(target: ConnectTarget, admin: boolean, appInstallable: boolean): ConnectWay {
  const { def, item, mode } = target;
  const composio = connectsViaComposio(target);
  const app = def?.id === "github" && !composio && !mode && !target.account && !connectsAsOwn(target, admin);
  if (app && appInstallable) return "app";
  if (!composio && mode && item?.withKey) return "form";
  if (def?.id === "x") return "form";
  if (def === null && !item?.server) return "form";
  if (!connectsByAddress(target) && def && connectHow(def) === "key") return "form";
  return "signIn";
}

/**
 * Who uses a connection, as its row's value: nobody yet, every agent, one or two by name, or how many of the team.
 * `names`: the agents that have it; `total`: the team's.
 */
export function whoUsesValue(t: TFunction, names: readonly string[], total: number): string {
  if (names.length === 0) return t("connectors.usedByNone");
  if (names.length === total) return t("connectorUse.everyone");
  if (names.length <= 2) return joinNames(names, t);
  return t("connectors.usedBy", { count: names.length, total });
}

/**
 * What disconnecting takes away, in one sentence over the agents' faces: who loses it at once, by name (the first few
 * and how many more), or that no agent has it now.
 */
export function losesText(t: TFunction, names: readonly string[]): string {
  if (names.length === 0) return t("connectors.disconnectTextNone");
  const said = namesAndMore(names);
  return said.more > 0
    ? t("connectorUse.losesMore", { names: said.names.join(", "), count: said.more })
    : t("connectorUse.loses", { names: joinNames(said.names, t), count: said.names.length });
}

/**
 * What "Who uses it" shows with two agents or more, read off their levels (ADR 0016 addendum of 2026-12-10): the
 * choice checked (`whoMode`: "All agents" while each has the connection's top level, else "Specific agents") and the
 * agents listed under "Specific agents", every one that has it at any level, each with its own level.
 */
export function whoShown<A extends { id: string }>(
  agents: readonly A[],
  levelOf: (id: string) => LevelState,
  levels: readonly Level[],
) {
  const mode = whoMode(
    agents.map((a) => levelOf(a.id)),
    levels,
  );
  return { mode, using: agents.filter((a) => levelOf(a.id) !== "none") };
}

/**
 * The line under "Specific agents": the picked agents by name while a sentence can say them all, else how many are
 * picked; with none picked (or every agent chosen), what the choice is.
 */
export function pickedText(t: TFunction, names: readonly string[]): string {
  if (names.length === 0) return t("connectorUse.who.someText");
  const said = namesAndMore(names);
  return said.more > 0 ? t("connectorUse.who.picked", { count: names.length }) : joinNames(said.names, t);
}

/**
 * The line under an agent where its level isn't shown (its check on "Pick agents", or alone with nothing to pick): the
 * part of the connection it has when it has only part, else its role.
 */
export function agentUseLine(t: TFunction, level: LevelState, role: string | null | undefined): string | undefined {
  return level === "read" || level === "custom" ? t(`connectorUse.partly.${level}`) : role || undefined;
}

/** From this many agents the agents' pick screen has a search over them, as the other pickers do. */
export const WHO_SEARCH_FROM = 8;

/** Whether the agents' pick screen has a search: from `WHO_SEARCH_FROM` agents. */
export const searchesAgents = (count: number) => count >= WHO_SEARCH_FROM;

/** The agents a search keeps: every word of it in the agent's name or role, in their order. */
export function agentsMatching<A extends { name: string; role?: string | null }>(
  agents: readonly A[],
  query: string,
): A[] {
  const q = query.trim();
  return q ? agents.filter((a) => matchesWords(`${a.name} ${a.role ?? ""}`, q)) : [...agents];
}

/**
 * What a check on "Pick agents" saves for each agent it touches: on, the connection's top level for an agent without
 * it (one that has part of it keeps that part, `checkedLevel`); off, none. Only real changes, and never a level set
 * tool by tool, which only the tools' screen writes.
 */
export function levelChanges(
  ids: readonly string[],
  on: boolean,
  levelOf: (id: string) => LevelState,
  levels: readonly Level[],
): { id: string; from: LevelState; to: Level }[] {
  const out: { id: string; from: LevelState; to: Level }[] = [];
  for (const id of ids) {
    const from = levelOf(id);
    const to = on ? checkedLevel(levels, from) : "none";
    if (to !== from && to !== "custom") out.push({ id, from, to });
  }
  return out;
}

/**
 * What putting these agents at one level saves: each agent not at it already. "All agents" puts every agent at the
 * connection's top level (one that only reads, or has it tool by tool, moves to it); an agent's own pick in its row
 * puts it at the level picked, which replaces a level set tool by tool.
 */
export function levelChangesTo(
  ids: readonly string[],
  levelOf: (id: string) => LevelState,
  to: Level,
): { id: string; from: LevelState; to: Level }[] {
  return ids.map((id) => ({ id, from: levelOf(id), to })).filter((x) => x.from !== to);
}

/**
 * The line under "<name> conectado": the routine the app brought starting, when it did (ADR 0242); else that its
 * tools couldn't be read, that a personal one works when its person asks (a git host's in their own name), or who
 * can use it and how many actions ask.
 */
export function connectedDetail(
  t: TFunction,
  item: Pick<ConnectedItem, "def" | "server" | "toolsError" | "ownerUserId">,
  routine: { agent: string; name: string; later?: boolean } | null,
  /** Who can use it, when connecting asked (`whoCanUseText`). */
  who?: string,
  /** Asked, and nobody was picked. */
  nobody = false,
): string {
  // In the first run its first delivery is its first run: it was made, nothing started.
  if (routine?.later) return t("connectFlow.routine.created", { name: routine.name });
  if (routine) {
    const started = t("connectorUse.routineStarted", routine);
    return who ? t("common.joinSentences", { a: who, b: started }) : started;
  }
  if (item.toolsError) return t("connectors.noToolsNow");
  if (item.ownerUserId && !(nobody && who)) {
    return t(isGitHostConnector(item.def?.id) ? "connectors.personal.githubDone" : "connectors.personal.done");
  }
  return connectedSummary(t, item, who);
}

/** i18n key of an id (`cloudflare-bindings` → `cloudflare_bindings`). */
const safeId = (id: string) => id.replace(/[^a-zA-Z0-9]/g, "_");

/**
 * What agents could do there, in plain words: our lines (`connectors.can.<id>`: "1", "2", "3", and "ask"
 * for what asks approval, the same as the web), or else the service's scopes; what asks, at the workspace's level.
 */
export function capabilityLines(
  tr: (key: string) => string,
  exists: (key: string) => boolean,
  def: Pick<ConnectorDef, "id" | "scopes">,
  scopeLabel: (scope: ConnectorDef["scopes"][number]) => string,
  level: ApprovalsLevel | undefined,
): { text: string; asks: boolean; said?: boolean }[] {
  const base = `connectors.can.${safeId(def.id)}`;
  if (exists(`${base}.1`)) {
    const lines: { text: string; asks: boolean; said?: boolean }[] = (["1", "2", "3"] as const)
      .filter((n) => exists(`${base}.${n}`))
      .map((n) => ({ text: tr(`${base}.${n}`), asks: false }));
    // Our own line for what asks already says whether it asks ("… pedem sua aprovação"): `said`, nothing to add.
    if (exists(`${base}.ask`)) {
      lines.push({ ...askingCapability(tr as unknown as TFunction, tr(`${base}.ask`), level), said: true });
    }
    return lines;
  }
  return def.scopes.map((s) => ({ text: scopeLabel(s), asks: s.sensitive && sensitiveAsks(level) }));
}

/** The service page describes each connection the same way, independently of how it opens. */
export function storeDetails(
  t: TFunction,
  exists: (key: string) => boolean,
  def: ConnectorDef | CodingTile,
  personal: boolean,
  connected: boolean,
  level: ApprovalsLevel | undefined,
): {
  how: string;
  who: string | null;
  can: ReturnType<typeof capabilityLines>;
  afterTitle?: string;
  after: string | null;
  host: string | null;
} {
  if ("provider" in def) {
    const facts = { ...codingStoreDetails(t, def), host: null };
    if (!def.targets.length) return facts;
    // The reconnect prompt and affected names are already shown by the management buttons.
    if (!def.connected) return { ...facts, after: null };
    return { ...facts, afterTitle: t("coding.askHint"), after: t("coding.askExample", { app: def.label }) };
  }
  const facts = serviceFacts(def);
  const how =
    def.via === "composio" || facts.how === "signIn" ? "oneClick" : facts.how === "either" ? "oauthOrKey" : "key";
  const caps = capabilityLines(
    t as unknown as (key: string) => string,
    exists,
    def,
    (s) => scopeText(t, s).label,
    level,
  );
  return {
    how: t(`connectors.howShort.${how}`),
    // A connected account shows its actual agents by the button.
    who: connected ? null : personal ? t("connectors.personal.note") : t("connectors.store.whoChoose"),
    // A vendor's server announces its tools only after connecting.
    can: caps.length
      ? caps
      : [
          { text: t("connectors.otherSteps.2"), asks: false, said: true },
          { ...askingCapability(t, t("connectors.otherSteps.ask"), level), said: true },
        ],
    after: !connected && def.needsApp ? t("connectors.needsApp", { name: connectorName(t, def) }) : null,
    host: facts.host,
  };
}

/** The state an authorize URL carries (to recognize the answer the browser brings back). */
export function stateOf(authorizeUrl: string): string | null {
  try {
    return new URL(authorizeUrl).searchParams.get("state");
  } catch {
    return null;
  }
}

/** Where the browser brings the answer back (APP_OAUTH_REDIRECT on the server). */
export const APP_RETURN_URL = "agenteschat://connectors/oauth";

/**
 * What the browser brought back to the app (`agenteschat://connectors/oauth?state=…&code=…` or `?error=…`); the
 * agentes.chat GitHub app's install adds the installation (`installation_id`), finished with `…/github-app/complete`.
 */
export type AuthAnswer =
  | { kind: "code"; state: string; code: string; installationId?: number }
  | { kind: "error"; error: string };

export function authAnswerOf(url: string): AuthAnswer | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const error = parsed.searchParams.get("error");
  if (error) return { kind: "error", error };
  const state = parsed.searchParams.get("state");
  const code = parsed.searchParams.get("code");
  const installationId = installationIdOf(parsed.searchParams.get("installation_id"));
  if (!state || !code) return null;
  return installationId ? { kind: "code", state, code, installationId } : { kind: "code", state, code };
}

/** The agentes.chat GitHub app's installation an answer carries (`installation_id`), when it is one. */
export function installationIdOf(value: string | null | undefined): number | undefined {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

/**
 * Authorizations the open sheet is finishing itself: the deep link route (Android also opens the app with
 * the answer) leaves those alone, so the same code is never sent twice.
 */
const finishing = new Set<string>();
export const markFinishing = (state: string) => finishing.add(state);
export const isFinishing = (state: string) => finishing.has(state);
export const doneFinishing = (state: string) => finishing.delete(state);

/** A one-color brand icon's address on the server (`/connectors/{name}.svg`, tinted), or null. */
export function iconUri(base: string, iconUrl: string | null): string | null {
  return iconUrl && CONNECTOR_MARK.test(iconUrl) ? `${base}${iconUrl}` : null;
}

/** A mark's address on the server when it keeps its maker's colors (/brands/, never tinted), or null. */
export function ownMarkUri(base: string, iconUrl: string | null): string | null {
  return iconUrl && OWN_MARK.test(iconUrl) ? `${base}${iconUrl}` : null;
}

/** A server's own icon's address on the server (`/api/app/connector-icons/…`), or null. */
export function serverIconUri(base: string, image: string | null | undefined): string | null {
  return image && SERVER_ICON.test(image) ? `${base}${image}` : null;
}

/**
 * Whether a service has a mark of its own to draw (`ConnectorIcon`): the catalog's icon, its maker's, or the icon a
 * server connected by address gave. Without one (a server with no icon, the catalog still loading) it is a plug on
 * a neutral tile, which a line of words never carries: there the service goes by its name.
 */
export function hasOwnMark(def: Pick<ConnectorDef, "iconUrl"> | null, image?: string | null): boolean {
  const icon = def?.iconUrl ?? "";
  return CONNECTOR_MARK.test(icon) || OWN_MARK.test(icon) || Boolean(image && SERVER_ICON.test(image));
}

/** A brand color we can trust ("#rrggbb"), else null. */
export const brandOf = (color: string | null) => (color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null);

/** A plausible MCP server address (https only, like the server). */
export function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value.trim()).protocol === "https:";
  } catch {
    return false;
  }
}

// ── A service's own page ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * What a service's page says of it before it is connected: how many tools it brings and how many always ask for
 * approval (only our own connectors list them; a vendor's server shows its tools once connected: null), how it signs
 * in, and the host it connects to (a vendor's server; ours connect through this server: null).
 */
export function serviceFacts(def: Pick<ConnectorDef, "kind" | "tools" | "auth" | "oauthConfigured" | "serverUrl">): {
  tools: number | null;
  asks: number;
  how: ConnectHow;
  host: string | null;
} {
  const known = def.kind === "catalog" && def.tools.length > 0;
  let host: string | null = null;
  if (def.kind === "remote_mcp" && def.serverUrl) {
    try {
      host = new URL(def.serverUrl).host || null;
    } catch {
      host = null;
    }
  }
  return {
    tools: known ? def.tools.length : null,
    asks: known ? def.tools.filter((x) => x.sensitive).length : 0,
    how: connectHow(def as ConnectorDef),
    host,
  };
}
