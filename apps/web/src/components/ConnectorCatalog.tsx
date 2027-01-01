import {
  type ApprovalsLevel,
  type CodingProvider,
  type ConnectorCategory,
  type ConnectorDef,
  type PluginId,
  type PluginRecipe,
  useAgents,
  useWorkspaceApprovalsLevel,
} from "@agenteschat/client";
import { askingCapability, sensitiveAsks } from "@agenteschat/client/lib/approvals-level";
import { managesAgent } from "@agenteschat/client/lib/audience";
import { type BrandLook, brandLook } from "@agenteschat/client/lib/brand-look";
import { codingStoreApps, codingStoreDetails, codingStoreSearch } from "@agenteschat/client/lib/coding-store";
import { composioOffText, hiddenWithoutComposio } from "@agenteschat/client/lib/composio";
import { POSTGRES_MARK } from "@agenteschat/client/lib/databases";
import { agentGrammar } from "@agenteschat/client/lib/grammar";
import { MAIL_BRANDS, type MailChoice } from "@agenteschat/client/lib/mail";
import { can } from "@agenteschat/client/lib/permissions";
import { PLUGIN_OTHER, pluginCapabilities } from "@agenteschat/client/lib/plugins";
import { isRightHand } from "@agenteschat/client/lib/right-hand";
import { connectorDescription, connectorName, scopeText } from "@agenteschat/client/lib/scopes";
import {
  connectorSearchDoc,
  pluginSearchDoc,
  rankStore,
  type StoreHit,
  type StoreSearchDoc,
  storeAliases,
} from "@agenteschat/client/lib/store-search";
import {
  AgentSearching,
  Button,
  codeAndBold,
  Dialog,
  DialogBody,
  DialogFooter,
  EmptyState,
  Icon,
  Select,
  Skeleton,
  SkeletonGroup,
} from "@agenteschat/ui";
import type { TFunction } from "i18next";
import { type ButtonHTMLAttributes, type ReactNode, useState } from "react";
import { ConnectorIcon } from "./ConnectorIcon";

export { ConnectorIcon };

import { useTranslation } from "react-i18next";
import { AgentAvatar } from "@/components/AgentAvatar";
import { BrandArt, brandCover } from "@/components/BrandArt";
import { AgentFaces, WhoChoice, whoToBe, whoUsesText } from "@/components/ConnectorDialog";
import { DatabaseIcon } from "@/components/DatabaseConnect";
import { FlowTitle } from "@/components/FlowTitle";
import { ErrorState, LoadingLine } from "@/components/Loading";
import { MailIcon, mailAuthKind, mailChoiceName } from "@/components/MailConnect";
import { useOrg } from "@/components/org-context";
import {
  KindTag,
  PluginMark,
  PluginNotice,
  pluginMark,
  pluginName,
  pluginWords,
  type StoreKind,
} from "@/components/plugins/plugin-store";
import { useDirectory } from "@/hooks/useDirectory";

export const CATEGORIES: ConnectorCategory[] = [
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
];

/** The store's categories: the connectors' and the plugins' own (ADR 0280), by what they're about. */
export type StoreCategory = ConnectorCategory | "email" | PluginRecipe["category"];

const PLUGIN_CATEGORIES = ["messaging", "appStores"] as const;

/**
 * The catalog's search, the store's (`rankStore`): the services that match `query`, the closest first; every one of
 * them, in order, with nothing typed.
 */
export function searchCatalog(t: TFunction, list: ConnectorDef[], query: string) {
  if (!query.trim()) return list;
  return rankStore(list, query, (d) => connectorSearchDoc(t, d)).map((hit) => hit.item);
}

/**
 * How it connects, for the card: one click (OAuth), OAuth or a key, or a key only. A service behind Composio is one
 * click to the person: the connect flow says whose page opens when it opens (ADR 0107 §4).
 */
export function authKind(d: ConnectorDef): "oneClick" | "oauthOrKey" | "key" {
  if (d.via === "composio" || d.kind === "remote_mcp") return "oneClick";
  if (!d.auth.includes("api_key")) return "oneClick";
  return d.oauthConfigured && d.auth.includes("oauth") ? "oauthOrKey" : "key";
}

/** A plugin in the store (ADR 0280): its recipe, the agents that have it, and installing it on one. */
export interface PluginEntry {
  recipe: PluginRecipe;
  /** The agents it is on already (whatever its state): another one is offered first. */
  on: Set<string>;
  /** The store's other way to the same service (the official one, or one with its use included), by its key. */
  other: string | null;
  install: (agentId: string) => void;
}

interface CodingListing {
  connected: boolean;
  names?: string[];
  loading?: boolean;
  retry?: () => void;
  manage?: () => void;
  connect?: () => void;
}

/** One service in the store, including plugins and coding apps. */
export interface CatalogEntry {
  key: string;
  kind: StoreKind;
  name: string;
  description: string;
  category: StoreCategory;
  connected: boolean;
  available: boolean;
  /** Not connected, and the vendor hasn't approved agentes.chat yet: greyed out with a lock, its row opens nothing. */
  soon: boolean;
  icon: (size: "sm" | "md" | "lg") => ReactNode;
  brandColor: string | null;
  /** Its mark and its brand's colors, for its art in the store. */
  look: BrandLook;
  /** How it connects; a plugin says it in its own words (`plugins.<id>.how`). */
  how: string | null;
  /** Who gets it once connected; null for one connected already, whose own page says who uses it. */
  who: string | null;
  /** What agents could do there; `asks` = it always asks a person first. */
  can: { text: string; asks: boolean }[];
  /**
   * What connecting changes beyond the strip's "Who uses it": why this server can't connect it yet, or what another
   * sign-in keeps. Null when the strip already says it all.
   */
  after: string | null;
  afterTitle?: string;
  account?: string;
  loading?: boolean;
  retry?: () => void;
  /** Connected already, the button adds another account (mailboxes, databases, MCP servers) or signs in again. */
  again: "add" | "reconnect";
  /** The person may pick which agents use it before connecting. */
  picksWho?: boolean;
  /** Starts this service's connect flow. `giveTo`: the agents it is for, when picked before. */
  pick: (giveTo?: string[]) => void;
  /** A connected app can open management instead of starting another sign-in. */
  primaryLabel?: string;
  secondary?: { label: string; icon: "settings" | "plus"; run: (giveTo?: string[]) => void };
  plugin?: PluginEntry;
  /** What the store's search reads of it (`findEntries`): its words in the person's language and the brand's own. */
  search: StoreSearchDoc;
}

/** A category tab of the store, or its fixed one. */
export type StoreTab = StoreCategory | "featured";

/** i18n key of an id (`cloudflare-bindings` → `cloudflare_bindings`). */
const safeId = (id: string) => id.replace(/[^a-zA-Z0-9]/g, "_");

/**
 * The capability lines of a service: our plain-language lines (`connectors.can.<id>`: "1", "2", "3",
 * and "ask" for what asks approval), or else its scopes; what asks, at the workspace's level.
 */
function capabilities(
  t: TFunction,
  exists: (key: string) => boolean,
  level: ApprovalsLevel | undefined,
  id: string,
  def?: ConnectorDef,
) {
  const tt = t as unknown as (key: string) => string;
  const base = `connectors.can.${safeId(id)}`;
  if (exists(`${base}.1`)) {
    const lines = (["1", "2", "3"] as const)
      .filter((n) => exists(`${base}.${n}`))
      .map((n) => ({ text: tt(`${base}.${n}`), asks: false }));
    if (exists(`${base}.ask`)) lines.push(askingCapability(t, tt(`${base}.ask`), level));
    return lines;
  }
  return (def?.scopes ?? []).map((s) => ({ text: scopeText(t, s).label, asks: s.sensitive && sensitiveAsks(level) }));
}

/**
 * Suggestions, in order: the tools a team reaches for every day (social, errors, docs, product, code, design, mail).
 * The store features the first six not connected yet and ready on this server; the rest stand in for those that aren't.
 */
const SUGGESTED = [
  "plugin:x-api",
  "instagram",
  "sentry",
  "notion",
  "linear",
  "github",
  "figma",
  "canva",
  "mail-gmail",
  "mail-outlook",
  "slack",
  "hubspot",
  "drive",
  "stripe",
  "database",
];

/** A category's row under the features shows these alone, in this order ("See all" opens the whole category). */
const FEATURED_ROWS: Partial<Record<StoreCategory, string[]>> = {
  data: ["amplitude", "mixpanel", "posthog"],
};

/** How many suggestions the store's front features: one large, two beside it, three under them. */
const FEATURED = 6;

/** How many services a category shows under Featured before "See all". */
const ROW = 4;

/**
 * Every service the store offers, ready to connect first: the mailboxes this server connects (ADR 0038), the Postgres
 * database (ADR 0039), the plugins (ADR 0280) and the catalog's connectors. Without Composio here, the services that
 * connect only through it are left out (who manages connectors reads why: `composioOff`).
 */
export function useCatalogEntries({
  connectors,
  connected,
  replaces,
  onPick,
  onAdvanced,
  hasChoices,
  picksWho,
  mail,
  database,
  coding,
  plugins,
}: {
  connectors: ConnectorDef[];
  /** Catalog ids already connected. */
  connected: Set<string>;
  /** What connecting a catalog connector again replaces, in words; null where it adds an account. */
  replaces?: (id: string) => string | null;
  /** Starts a service's connect flow; none where the list only shows the store's services (Settings' band). */
  onPick?: (def: ConnectorDef, giveTo?: string[]) => void;
  /** Its connect form instead, where `hasChoices` says there is something to choose. */
  onAdvanced?: (def: ConnectorDef, giveTo?: string[]) => void;
  hasChoices?: (def: ConnectorDef) => boolean;
  /** Whether the person may pick the agents a first connection is for. */
  picksWho?: (def: ConnectorDef) => boolean;
  mail?: { choices: MailChoice[]; connected: Set<MailChoice>; onPick?: (choice: MailChoice) => void };
  /** It can be connected more than once. */
  database?: { connected: boolean; onPick?: () => void };
  coding?: Partial<Record<CodingProvider, CodingListing>>;
  /** Who manages connectors installs them; `on`: the agents each one is on. */
  plugins?: {
    recipes: PluginRecipe[];
    on: Map<PluginId, Set<string>>;
    onInstall?: (recipe: PluginRecipe, agentId: string) => void;
  };
}) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const level = useWorkspaceApprovalsLevel(org.id);
  const exists = (key: string) => i18n.exists(key);
  const categoryName = (c: StoreCategory) => t(`connectors.category.${c}`);
  // The search's words of a service the catalog doesn't list (a mailbox, the database, a plugin).
  const doc = (key: string, name: string, description: string, c: StoreCategory, can: { text: string }[]) => ({
    name,
    aliases: [key, ...storeAliases(key)],
    category: categoryName(c),
    description,
    words: can.map((line) => line.text),
  });
  const entries: CatalogEntry[] = [
    ...codingStoreApps.flatMap((app): CatalogEntry[] => {
      const listing = coding?.[app.provider];
      if (!listing) return [];
      const facts = codingStoreDetails(t, app);
      const computer = app.target === "computer";
      const manageLabel = t(computer && !app.paired ? "coding.storeDevices" : "coding.storeManage");
      const configured = Boolean(listing.names?.length);
      const expired = configured && !listing.connected;
      const addLabel = t(computer ? "devices.connectComputer" : "connectors.detail.addAccount");
      const secondary = configured ? listing.connect : listing.manage;
      return [
        {
          key: app.id,
          kind: app.target,
          name: app.label,
          description: t(app.description),
          category: app.category,
          connected: listing.connected,
          available: true,
          soon: false,
          icon: (size) => <ConnectorIcon def={app} label={app.label} size={size} />,
          brandColor: app.brandColor,
          look: brandLook(app.iconUrl, app.brandColor),
          ...facts,
          account: listing.connected && listing.names?.length === 1 ? listing.names[0] : undefined,
          loading: listing.loading,
          retry: listing.retry,
          afterTitle: expired ? t("connectors.composio.needsReconnect") : configured ? t("coding.askHint") : undefined,
          after: expired
            ? (listing.names?.join(" · ") ?? null)
            : configured
              ? t("coding.askExample", { app: app.label })
              : facts.after,
          again: "add",
          primaryLabel: configured ? manageLabel : undefined,
          pick: () => (configured ? listing.manage : listing.connect)?.(),
          secondary: secondary && {
            label: configured ? addLabel : manageLabel,
            icon: configured ? "plus" : "settings",
            run: secondary,
          },
          search: codingStoreSearch(t, app),
        },
      ];
    }),
    ...(mail?.choices ?? []).map(
      (c): CatalogEntry => ({
        key: `mail-${c}`,
        kind: "mcp",
        name: mailChoiceName(t, c),
        description: t(`mail.choice.${c}.text`),
        category: "email",
        connected: mail?.connected.has(c) ?? false,
        available: true,
        soon: false,
        icon: (size) => <MailIcon choice={c} size={size} />,
        brandColor: c === "gmail" ? "#EA4335" : c === "icloud" ? "#3693F3" : null,
        look: brandLook(MAIL_BRANDS[c]?.iconUrl, MAIL_BRANDS[c]?.brandColor),
        how: t(`connectors.howShort.${mailAuthKind(c)}`),
        can: capabilities(t, exists, level, `mail-${c}`),
        after: null,
        who: t("connectors.store.whoChoose"),
        again: "add",
        pick: () => mail?.onPick?.(c),
        search: doc(
          `mail-${c}`,
          mailChoiceName(t, c),
          t(`mail.choice.${c}.text`),
          "email",
          capabilities(t, exists, level, `mail-${c}`),
        ),
      }),
    ),
    ...(database
      ? [
          {
            key: "database",
            kind: "mcp",
            name: t("database.name"),
            description: t("database.cardText"),
            category: "dev",
            connected: database.connected,
            available: true,
            soon: false,
            icon: (size: "sm" | "md" | "lg") => <DatabaseIcon size={size} />,
            brandColor: null,
            look: brandLook(POSTGRES_MARK, null),
            how: t("connectors.howShort.addressPassword"),
            can: capabilities(t, exists, level, "database"),
            after: null,
            who: t("connectors.store.whoChoose"),
            again: "add",
            pick: () => database.onPick?.(),
            search: doc(
              "database",
              t("database.name"),
              t("database.cardText"),
              "dev",
              capabilities(t, exists, level, "database"),
            ),
          } satisfies CatalogEntry,
        ]
      : []),
    ...connectors
      .filter((d) => !hiddenWithoutComposio(d) || connected.has(d.id))
      .map(
        (d): CatalogEntry => ({
          key: d.id,
          kind: "mcp",
          name: connectorName(t, d),
          description: connectorDescription(t, d),
          category: d.category,
          connected: connected.has(d.id),
          // One connected by its address (with a key) is a connection like any other: it opens, to connect again.
          available: d.available || (d.soon === true && connected.has(d.id)),
          soon: d.soon === true && !connected.has(d.id),
          icon: (size) => <ConnectorIcon def={d} label={d.label} size={size} />,
          brandColor: d.brandColor,
          look: brandLook(d.iconUrl, d.brandColor),
          how: t(`connectors.howShort.${authKind(d)}`),
          can: capabilities(t, exists, level, d.id, d),
          // As the server does: a first connection is for the agents picked; then an MCP server takes
          // another account (no agent yet) and a catalog connector a new sign-in (who uses it stays).
          after:
            d.needsApp && !connected.has(d.id)
              ? t("connectors.needsApp", { name: connectorName(t, d) })
              : !connected.has(d.id)
                ? null
                : d.kind === "remote_mcp"
                  ? t("connectors.detail.accountsText")
                  : (replaces?.(d.id) ?? null),
          who: connected.has(d.id) ? null : t("connectors.store.whoChoose"),
          again: d.kind === "remote_mcp" ? "add" : "reconnect",
          picksWho: !connected.has(d.id) && !d.needsApp && picksWho?.(d),
          pick: (giveTo) => onPick?.(d, giveTo),
          secondary:
            onAdvanced && !connected.has(d.id) && hasChoices?.(d)
              ? { label: t("connectorUse.advanced"), icon: "settings", run: (giveTo) => onAdvanced(d, giveTo) }
              : undefined,
          search: { ...connectorSearchDoc(t, d), soon: d.soon === true && !connected.has(d.id) },
        }),
      ),
    ...(plugins?.recipes ?? []).map((recipe): CatalogEntry => {
      const on = plugins?.on.get(recipe.id) ?? new Set<string>();
      const other = PLUGIN_OTHER[recipe.id];
      return {
        key: `plugin:${recipe.id}`,
        kind: "plugin",
        name: pluginName(t, recipe.id),
        description: t(`plugins.${pluginWords(recipe.id)}.text`),
        category: recipe.category,
        connected: on.size > 0,
        available: true,
        soon: false,
        icon: (size) => <PluginMark recipe={recipe} size={size} />,
        brandColor: recipe.brandColor,
        look: brandLook(pluginMark(recipe).iconUrl, recipe.brandColor),
        how: null,
        can: pluginCapabilities(t, exists, recipe.id, level),
        after: null,
        who: t("connectors.store.whoChoose"),
        again: "add",
        pick: () => undefined,
        plugin: {
          recipe,
          on,
          other: other && connectors.some((d) => d.id === other && d.available) ? other : null,
          install: (agentId) => plugins?.onInstall?.(recipe, agentId),
        },
        search: pluginSearchDoc(t, exists, recipe),
      };
    }),
  ];
  // Ready to connect first; "Em breve" last.
  entries.sort((a, b) => Number(b.available) - Number(a.available));
  const present = [
    ...((mail?.choices.length ?? 0) > 0 ? (["email"] as const) : []),
    ...[...CATEGORIES, ...PLUGIN_CATEGORIES].filter((c) => entries.some((e) => e.category === c)),
  ].sort((a, b) => t(`connectors.category.${a}`).localeCompare(t(`connectors.category.${b}`), i18n.language));
  const composioOff = can(org, "manage_connectors") ? composioOffText(t, connectors, SUGGESTED) : null;
  return { entries, categories: present, composioOff };
}

/**
 * The store's search (`rankStore`, shared with the phone): the services that match `query`, the closest first, each
 * with where its name holds what was typed. Nothing typed finds nothing: the store shows its shelves then.
 */
export const findEntries = (entries: CatalogEntry[], query: string): StoreHit<CatalogEntry>[] =>
  rankStore(entries, query, (e) => e.search);

/**
 * A suggestion beside or under the large one: its mark on its brand's pixel sky, its name and what it does, and an
 * arrow (the tab says they are featured: no eyebrow on each). The whole card opens the service's dialog (its name is
 * the control).
 */
function FeatureCard({ entry, onOpen }: { entry: CatalogEntry; onOpen: (entry: CatalogEntry) => void }) {
  return (
    <article className="store-role">
      <BrandArt look={entry.look} template="glow" surface="--card-well" />
      <span className="store-role__mark">{entry.icon("lg")}</span>
      <span className="store-role__text">
        <span className="store-namerow">
          <button type="button" className="store-open store-role__name" onClick={() => onOpen(entry)}>
            {entry.name}
          </button>
          <KindTag kind={entry.kind} />
        </span>
        <span className="store-role__sub">{entry.description}</span>
      </span>
      <Icon name="chevronRight" size={18} className="store-role__chev" />
    </article>
  );
}

/**
 * The store's front: six suggestions as features (the first one large, each on its brand's pixel sky), then a row of
 * services per category with "See all". A feature or a line opens the service's dialog, where it connects.
 */
export function StoreFeatured({
  entries,
  categories,
  onOpen,
  onCategory,
}: {
  entries: CatalogEntry[];
  categories: StoreCategory[];
  onOpen: (entry: CatalogEntry) => void;
  onCategory: (category: StoreCategory) => void;
}) {
  const { t } = useTranslation();
  const suggested = SUGGESTED.map((k) => entries.find((e) => e.key === k))
    .filter((e): e is CatalogEntry => !!e && !e.connected && e.available)
    .slice(0, FEATURED);
  const [hero, ...rest] = suggested;
  const side = rest.slice(0, 2);
  const under = rest.slice(2);
  return (
    <>
      {hero && (
        <div className="store-feats">
          <div className="store-feat" data-side={side.length || undefined}>
            <article className="store-hero">
              <BrandArt look={hero.look} template="glow" surface="--card-well" />
              <span className="store-hero__mark">{hero.icon("lg")}</span>
              <h3 className="store-hero__name store-namerow">
                <button type="button" className="store-open" onClick={() => onOpen(hero)}>
                  {hero.name}
                </button>
                <KindTag kind={hero.kind} />
              </h3>
              <p className="store-hero__text">{hero.description}</p>
              <Button
                variant="primary"
                className="store-hero__more"
                aria-label={t("connectors.store.moreName", { name: hero.name })}
                onClick={() => onOpen(hero)}
              >
                {t("connectors.store.more")}
                <Icon name="chevronRight" size={16} />
              </Button>
            </article>
            {side.length > 0 && (
              <div className="store-side">
                {side.map((e) => (
                  <FeatureCard key={e.key} entry={e} onOpen={onOpen} />
                ))}
              </div>
            )}
          </div>
          {under.length > 0 && (
            <div className="store-trio">
              {under.map((e) => (
                <FeatureCard key={e.key} entry={e} onOpen={onOpen} />
              ))}
            </div>
          )}
        </div>
      )}
      {categories.map((c) => {
        const all = entries.filter((e) => e.category === c && !suggested.includes(e));
        const picked = FEATURED_ROWS[c];
        const list = picked
          ? picked.map((k) => all.find((e) => e.key === k)).filter((e): e is CatalogEntry => !!e)
          : all;
        if (list.length === 0) return null;
        return (
          <section key={c} className="store-sec" aria-labelledby={`store-cat-${c}`}>
            <div className="store-sec__head">
              <h3 id={`store-cat-${c}`}>{t(`connectors.category.${c}`)}</h3>
              {(list.length > ROW || all.length > list.length) && (
                <Button size="sm" variant="ghost" onClick={() => onCategory(c)}>
                  {t("connectors.store.seeAll")}
                </Button>
              )}
            </div>
            <StoreRows entries={list.slice(0, ROW)} onOpen={onOpen} />
          </section>
        );
      })}
    </>
  );
}

/** A connection's line while the list loads: the mark, its name and what's under it, who uses it. */
function SkeletonLine({ seed }: { seed: number }) {
  return (
    <li className="store-item">
      <Skeleton shape="block" width={36} height={36} className="store-skeleton__mark" />
      <span className="store-item__text">
        <Skeleton width={[140, 180, 120][seed % 3]} height={14} />
        <Skeleton width={[260, 200, 300][seed % 3]} height={10} />
      </span>
      <Skeleton width={72} height={12} />
    </li>
  );
}

/** Settings › Connectors loading: the list's heading and three lines, sized as they come. */
export function ConnectedSkeleton() {
  const { t } = useTranslation();
  return (
    <SkeletonGroup label={t("common.loadingList")} className="store-skeleton">
      <Skeleton width={120} height={20} />
      <ul className="store-list">
        {[0, 1, 2].map((i) => (
          <SkeletonLine key={i} seed={i} />
        ))}
      </ul>
    </SkeletonGroup>
  );
}

/** The store loading: the features' blocks and a category's lines in two columns. */
export function StoreSkeleton() {
  const { t } = useTranslation();
  return (
    <SkeletonGroup label={t("common.loadingList")} className="store-skeleton">
      <div className="store-feat" data-side>
        <Skeleton shape="block" height={272} className="store-skeleton__hero" />
        <div className="store-side">
          <Skeleton shape="block" height={128} className="store-skeleton__hero" />
          <Skeleton shape="block" height={128} className="store-skeleton__hero" />
        </div>
      </div>
      <Skeleton width={160} height={20} />
      <ul className="store-rows">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonLine key={i} seed={i} />
        ))}
      </ul>
    </SkeletonGroup>
  );
}

/**
 * Services in two columns of lines (one on narrow screens): the mark, the name, what it does, its state and an arrow.
 * A line opens the service's dialog wherever it is clicked; one coming soon opens nothing.
 */
export function StoreRows({ entries, onOpen }: { entries: CatalogEntry[]; onOpen: (entry: CatalogEntry) => void }) {
  const { t } = useTranslation();
  return (
    <ul className="store-rows">
      {entries.map((e) => (
        <li
          key={e.key}
          className={e.soon ? "store-item" : "store-item store-item--link"}
          data-soon={!e.available || undefined}
        >
          <StoreItemOpen
            disabled={e.soon}
            aria-label={
              e.connected
                ? t("connectors.tileConnected", { name: e.name })
                : e.soon
                  ? t("connectors.tileSoon", { name: e.name })
                  : e.name
            }
            onClick={() => onOpen(e)}
          >
            {e.icon("md")}
            <span className="store-item__text">
              <span className="ac-captop store-namerow">
                <b>{e.name}</b>
                <KindTag kind={e.kind} />
              </span>
              <small>{e.description}</small>
            </span>
          </StoreItemOpen>
          {e.connected ? (
            <span className="store-state" data-s="ok">
              {t("connectors.store.connected")}
            </span>
          ) : (
            !e.available && (
              <span className="store-state" data-s="soon">
                <Icon name="lock" size={14} />
                {t("common.soon")}
              </span>
            )
          )}
          {!e.soon && <Icon name="chevronRight" size={16} className="store-item__chev" />}
        </li>
      ))}
    </ul>
  );
}

/** A search with no match, or an empty category: an agent searching, with the way in by address. */
export function StoreEmpty({ query, onOther }: { query: string; onOther: () => void }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      className="catalog__empty"
      art={<AgentSearching />}
      title={query ? t("common.noMatch", { q: query }) : t("connectors.emptyCategory")}
      actions={
        <Button icon="link" onClick={onOther}>
          {t("connectors.otherConnect")}
        </Button>
      }
    >
      {t("connectors.emptyText")}
    </EmptyState>
  );
}

/** Under the store: the way in for a service it doesn't list, and why some are missing on this server. */
export function StoreFoot({ onOther, composioOff }: { onOther: () => void; composioOff?: string | null }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="store-foot">
        {t("connectors.store.notListed")}{" "}
        <Button variant="link" onClick={onOther}>
          {t("connectors.otherConnect")}
        </Button>
      </p>
      {composioOff && <p className="small muted">{codeAndBold(composioOff)}</p>}
    </>
  );
}

/** A store row's own button (its picture and words, opening its page): the store's rows and Settings › Connectors'. */
export function StoreItemOpen(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className="store-item__open" />;
}

/** "Connectors" over a connection's page in Settings › Connectors: back to the list. */
export function StoreBack({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="store-back" onClick={onBack}>
      <Icon name="chevronLeft" size={16} />
      {t("connectors.title")}
    </button>
  );
}

/**
 * A service's dialog in the store: its brand's art on top, its mark on the art's edge, its name with what it is and
 * what it does; a strip saying how it connects and who uses it; what agents could do (what asks a person marked) and
 * what connecting changes; its one button, beside Advanced settings for whoever may change them. Each fact once. Who
 * uses it opens the choice a connection's own dialog has, none picked, for whoever may give the app to agents.
 * Connecting closes it and opens the connect flow. A plugin's (ADR 0280) opens with what to know first, says what it
 * needs, and installs on the agent its footer picks.
 */
export function ServiceDialog({
  entry,
  open,
  onClose,
  onOpenKey,
}: {
  entry: CatalogEntry | null;
  open: boolean;
  onClose: () => void;
  /** Opens another entry's dialog: a plugin's notice offers the store's other way to its service. */
  onOpenKey?: (key: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const agents = useAgents(org.id).data ?? [];
  const [choosing, setChoosing] = useState(false);
  // The agents picked before connecting. Each opening starts with none.
  const [on, setOn] = useState<string[]>([]);
  const opened = open ? (entry?.key ?? null) : null;
  const [seen, setSeen] = useState(opened);
  if (seen !== opened) {
    setSeen(opened);
    if (opened) {
      setChoosing(false);
      setOn([]);
    }
  }
  if (!entry) return null;
  if (entry.plugin) {
    return <PluginDialog entry={entry} plugin={entry.plugin} open={open} onClose={onClose} onOpenKey={onOpenKey} />;
  }
  const label =
    entry.primaryLabel ??
    t(
      !entry.connected
        ? "connectors.connectName"
        : entry.again === "add"
          ? "connectors.addAccountName"
          : "connectors.reconnectName",
      { name: entry.name },
    );
  const mine = entry.picksWho ? agents.filter(managesAgent) : [];
  const using = agents.filter((a) => on.includes(a.id));
  const giveTo = using.length > 0 ? using.map((a) => a.id) : undefined;
  const back = () => setChoosing(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={
        choosing ? <FlowTitle tile={entry.icon("lg")}>{t("connectors.who")}</FlowTitle> : <EntryTitle entry={entry} />
      }
      subtitle={choosing ? entry.name : undefined}
      description={choosing ? undefined : <EntryDescription entry={entry} />}
      leading={
        choosing ? (
          <Button variant="ghost" size="sm" iconOnly icon="chevronLeft" aria-label={t("common.back")} onClick={back} />
        ) : undefined
      }
      // Esc goes back to the service first.
      onEscapeKeyDown={(e) => {
        if (!choosing) return;
        e.preventDefault();
        back();
      }}
      closeLabel={t("common.close")}
      className={choosing ? "store-dialog conn-dialog" : "store-dialog"}
      cover={brandCover(entry.look)}
    >
      {choosing ? (
        <WhoChoice who={whoToBe(mine, on, setOn)} name={entry.name} />
      ) : entry.loading ? (
        <DialogBody>
          <LoadingLine />
        </DialogBody>
      ) : entry.retry ? (
        <DialogBody>
          <ErrorState onRetry={entry.retry} />
        </DialogBody>
      ) : (
        <>
          <DialogBody className="store-dialog__body">
            <dl className="store-strip">
              <div>
                <dt>{t("connectors.store.howLabel")}</dt>
                <dd>{entry.how}</dd>
              </div>
              {entry.who && (
                <div>
                  <dt>{t("connectors.who")}</dt>
                  <dd className="ac-actline">
                    {giveTo ? (
                      <span className="ac-iconline">
                        <AgentFaces list={using} />
                        <span>{whoUsesText(t, i18n.language, using, agents.length)}</span>
                      </span>
                    ) : (
                      <span>{entry.who}</span>
                    )}
                    {mine.length > 0 && (
                      <Button
                        variant="link"
                        aria-label={`${t("connectors.store.change")}: ${t("connectors.who")}`}
                        onClick={() => setChoosing(true)}
                      >
                        {t("connectors.store.change")}
                      </Button>
                    )}
                  </dd>
                </div>
              )}
            </dl>
            <EntryCan entry={entry} title={t("connectors.detail.can")} />
            {entry.after && (
              <section>
                <h4>{entry.afterTitle ?? t("connectors.store.afterTitle")}</h4>
                <p className="store-after">{entry.after}</p>
              </section>
            )}
          </DialogBody>
          <DialogFooter
            note={
              entry.secondary &&
              entry.available && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={entry.secondary.icon}
                  onClick={() => {
                    onClose();
                    entry.secondary?.run(giveTo);
                  }}
                >
                  {entry.secondary.label}
                </Button>
              )
            }
          >
            {entry.available ? (
              <Button
                variant="primary"
                aria-label={label}
                onClick={() => {
                  onClose();
                  entry.pick(giveTo);
                }}
              >
                {entry.primaryLabel || !entry.connected
                  ? label
                  : entry.again === "add"
                    ? t("connectors.detail.addAccount")
                    : t("connectors.detail.reconnect")}
              </Button>
            ) : (
              <Button variant="primary" disabled>
                {t("common.soon")}
              </Button>
            )}
          </DialogFooter>
        </>
      )}
    </Dialog>
  );
}

/** A dialog's title: the mark, the name and what it is beside it. */
function EntryTitle({ entry }: { entry: CatalogEntry }) {
  return (
    <FlowTitle tile={entry.icon("lg")}>
      <span className="store-namerow">
        <span>{entry.name}</span>
        <KindTag kind={entry.kind} />
      </span>
    </FlowTitle>
  );
}

function EntryDescription({ entry }: { entry: CatalogEntry }) {
  const { t } = useTranslation();
  return (
    <>
      {entry.connected && !entry.plugin && (
        <>
          <span className="store-state" data-s="ok">
            {t("connectors.store.connected")}
          </span>
          {" · "}
        </>
      )}
      {entry.account ?? entry.description}
    </>
  );
}

/** What agents could do there, what always asks a person marked with a shield. */
function EntryCan({ entry, title }: { entry: CatalogEntry; title: string }) {
  if (entry.can.length === 0) return null;
  return (
    <section>
      <h4>{title}</h4>
      <ul className="store-caps">
        {entry.can.map((c) => (
          <li key={c.text} className="ac-iconline" data-asks={c.asks || undefined}>
            <Icon name={c.asks ? "shield" : "check"} size={14} />
            <span>{c.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A plugin's page in the store: what to know first, how it connects (to one agent), what that agent could do, what it
 * needs; and in the footer the agent it goes on, one without it first, beside "Install on <agent>".
 */
function PluginDialog({
  entry,
  plugin,
  open,
  onClose,
  onOpenKey,
}: {
  entry: CatalogEntry;
  plugin: PluginEntry;
  open: boolean;
  onClose: () => void;
  onOpenKey?: (key: string) => void;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const dir = useDirectory(org.id);
  const [picked, setPicked] = useState<string | null>(null);
  const words = pluginWords(plugin.recipe.id);
  // The team's agents its installer manages; a right hand is someone's own.
  const agents = dir.agents.filter((a) => a.canManage && !isRightHand(a));
  const agent = agents.find((a) => a.id === picked) ?? agents.find((a) => !plugin.on.has(a.id)) ?? agents[0] ?? null;
  const g = agent ? agentGrammar(agent.name) : null;
  const other = plugin.other;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={<EntryTitle entry={entry} />}
      description={<EntryDescription entry={entry} />}
      closeLabel={t("common.close")}
      className="store-dialog"
      cover={brandCover(entry.look)}
    >
      <DialogBody className="store-dialog__body">
        <PluginNotice recipe={plugin.recipe} onOther={other && onOpenKey ? () => onOpenKey(other) : undefined} />
        <EntryCan entry={entry} title={g ? t("plugins.canTitle", g) : t("connectors.detail.can")} />
        <section>
          <h4>{t("plugins.needsTitle")}</h4>
          <p className="store-after">{t(`plugins.${words}.needs`)}</p>
        </section>
      </DialogBody>
      <DialogFooter
        note={
          agent ? (
            <span className="plugin-foot-agent">
              <span>{t("plugins.on")}</span>
              <Select
                size="sm"
                aria-label={t("plugins.agentLabel")}
                value={agent.id}
                onValueChange={setPicked}
                options={agents.map((a) => ({
                  value: a.id,
                  label: a.name,
                  leading: <AgentAvatar agentId={a.id} name={a.name} size="xs" />,
                }))}
              />
            </span>
          ) : (
            t("plugins.noAgents")
          )
        }
      >
        <Button
          variant="primary"
          disabled={!agent}
          onClick={() => {
            if (!agent) return;
            onClose();
            plugin.install(agent.id);
          }}
        >
          {g ? t("plugins.install", g) : t("connectors.connectName", { name: entry.name })}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
