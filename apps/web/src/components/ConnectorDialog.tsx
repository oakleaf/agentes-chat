import type { Agent, CustomServer, Routine, ToolDecision } from "@agenteschat/client";
import {
  keys,
  refreshConnectionUsers,
  useAgents,
  useCatalog,
  useConnections,
  useCustomServerAction,
  useCustomServers,
  useDisconnect,
  useGitHubApp,
  useMoveConnectionToTeam,
  useRenameConnection,
  useRoutines,
} from "@agenteschat/client";
import {
  catalogToolClass,
  type Level,
  type LevelState,
  levelIn,
  resourcesOf,
  saveLevels,
  sharedLevel,
} from "@agenteschat/client/lib/access-levels";
import { canEditAudience, managesAgent } from "@agenteschat/client/lib/audience";
import { brandLook } from "@agenteschat/client/lib/brand-look";
import { connectRoutineFound, connectRoutineName, connectRoutineOf } from "@agenteschat/client/lib/connect-routines";
import {
  type ConnectedItem,
  connectedItems,
  connectionActs,
  itemName,
  reconnectAddsText,
} from "@agenteschat/client/lib/connected";
import {
  checkedLevel,
  connectChosen,
  levelChoices,
  levelOfUse,
  MCP_MARK,
  namesAndMore,
  type ToolUse,
  toolGroups,
  toolUseOf,
  topLevel,
  usesOf,
  whoMode,
} from "@agenteschat/client/lib/connector-use";
import { humanize, instructionsSave, instructionsView } from "@agenteschat/client/lib/custom-tools";
import { errorText } from "@agenteschat/client/lib/errors";
import { newName, toYmd } from "@agenteschat/client/lib/format";
import { appAccountsText, githubDisconnectNote } from "@agenteschat/client/lib/github-app";
import { ownerScopeOf } from "@agenteschat/client/lib/owner-split";
import { can } from "@agenteschat/client/lib/permissions";
import { connectorBrand } from "@agenteschat/client/lib/scopes";
import {
  matchTool,
  partsOf,
  type ReviewTool,
  reviewDecisions,
  reviewToolsOf,
  toolName,
} from "@agenteschat/client/lib/tool-review";
import {
  Alert,
  AvatarStack,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogSearchList,
  Field,
  Icon,
  Input,
  Locked,
  Menu,
  MenuItem,
  MenuRadioGroup,
  MoreMenu,
  OptionList,
  SettingRow,
  SettingRows,
  Switch,
  ToolLevelSwatch,
} from "@agenteschat/ui";
import { useQueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useApi } from "@/api/context";
import { FoldedBody } from "@/chat/FoldedBody";
import { AgentAvatar } from "@/components/AgentAvatar";
import { brandCover } from "@/components/BrandArt";
import { ConnectorIcon, connectionMark } from "@/components/ConnectorIcon";
import { useRoutineOffer, useStartRoutine } from "@/components/ConnectRoutine";
import { FlowTitle } from "@/components/FlowTitle";
import { LoadingList } from "@/components/Loading";
import { useOrg } from "@/components/org-context";
import { KindTag } from "@/components/plugins/plugin-store";
import { useAgentsAccess } from "@/hooks/useAgentsAccess";
import { useMyRoleIds } from "@/hooks/useMyRoleIds";
import { Trans } from "@/i18n/Trans";
import { fromApiRule, ruleSentence } from "@/lib/recurrence";
import { useToast } from "@/lib/toast";
import { useRoutineControls } from "@/pages/RoutinesPage";
import { ToolSearch } from "./ToolReview";
import "./connectors.css";

/**
 * Header names as a person says a list ("X-API-Key e X-Tenant"), each one as code: a name is one word of up to 64
 * characters, which breaks wherever its line ends.
 */
export function HeaderNames({ names }: { names: string[] }) {
  const { i18n } = useTranslation();
  return new Intl.ListFormat(i18n.language).formatToParts(names).map((part, i) =>
    part.type === "element" ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the list never changes while it shows
      <code key={i}>{part.value}</code>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: separators have no identity of their own
      <Fragment key={i}>{part.value}</Fragment>
    ),
  );
}

/** A connection's art: its service's mark and colors, or the plug of a server by address. */
export function connectionLook(item: Pick<ConnectedItem, "def" | "server">) {
  const def = connectionMark(item.def, item.server);
  return brandLook(def?.iconUrl ?? MCP_MARK, def?.brandColor ?? null);
}

/** Who uses a connection, in words: everyone, a few by name, or how many of the team. */
export function whoUsesText(t: TFunction, language: string, list: readonly Agent[], total: number) {
  if (list.length === 0) return t("connectors.usedByNone");
  if (list.length === total) return t("connectors.store.whoEvery", { count: list.length });
  if (list.length <= 3)
    return t("connectors.store.whoSome", {
      names: new Intl.ListFormat(language, { type: "conjunction" }).format(list.map((a) => a.name)),
      count: total - list.length,
    });
  return t("connectors.usedBy", { count: list.length, total });
}

/** A few of the agents' faces. */
export function AgentFaces({ list, size = "xs" }: { list: readonly Agent[]; size?: "xs" | "sm" }) {
  if (list.length === 0) return null;
  return (
    <AvatarStack>
      {list.slice(0, 3).map((a) => (
        <AgentAvatar key={a.id} agentId={a.id} name={a.name} size={size} />
      ))}
    </AvatarStack>
  );
}

/** The agents that have a connection now, from their access trees (`others`: the agents its row lists). */
export function useConnectionUsers(item: ConnectedItem | null) {
  const { org, me } = useOrg();
  const agents = useAgents(org.id);
  const list = agents.data ?? [];
  const access = useAgentsAccess(list, item !== null);
  if (!item) return { using: [] as Agent[], total: list.length, loading: true };
  const theirs = ownerScopeOf(item, me.user.id) === "others";
  const using = theirs
    ? list.filter((a) => item.agentIds.includes(a.id))
    : list.filter((a) => levelIn(access.byAgent.get(a.id), `connector:${item.id}`) !== "none");
  return { using, total: list.length, loading: agents.isPending || access.loading };
}

type Page = "main" | "who" | "tools";

/**
 * A connection's dialog (ADR 0016 addendum of 2026-12-10): connecting asked nothing, so this is where its defaults
 * are changed. Its service's art and mark on top, the account it signed in as, then a row each: who uses it (a check
 * per agent), what they can do (each tool's use) and the routine the app brought, with its switch. Everything else
 * (sign in again, rename, another account, to the team, disconnect) is in its ⋯; signing in again is a button only
 * while the connection needs it. Each change saves at once. Viewers see the rows without changing them.
 */
export function ConnectorDialog({
  item: given,
  page: startPage = "main",
  onClose,
  onReconnect,
  onAddAccount,
}: {
  item: ConnectedItem;
  page?: Page;
  onClose: () => void;
  /** Signs in again (straight to the service's page, or the key when it was connected with one). */
  onReconnect: (item: ConnectedItem) => void;
  /** Another account of a server by address. */
  onAddAccount: (item: ConnectedItem) => void;
}) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const admin = can(org, "manage_connectors");
  const catalog = useCatalog();
  const others = { others: admin };
  const connections = useConnections(org.id, true, others);
  const servers = useCustomServers(org.id, true, others);
  // The rows read fresh: a rename, a new sign-in or new tools show here as they land.
  const item =
    connectedItems(connections.data ?? [], servers.data ?? [], catalog.data?.connectors ?? []).find(
      (i) => i.id === given.id,
    ) ?? given;
  const [page, setPage] = useState<Page>(startPage);
  const [renaming, setRenaming] = useState(false);
  const [moving, setMoving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { using, total } = useConnectionUsers(item);
  const acts = connectionActs(item, me.user.id, admin);
  const name = itemName(t, item);
  const main = page === "main";
  const back = () => setPage("main");
  const adds = item.needsReconnect ? null : reconnectAddsText(t, item);
  const need = item.needsReconnect ? t("connectors.composio.needsReconnect") : adds;
  // A sign-in that ended names its account alone: "Connected as" beside "Needs reconnecting" said both.
  const account =
    item.viaGithubApp && item.account
      ? appAccountsText(t, item.account)
      : item.account
        ? item.needsReconnect
          ? item.account
          : t("connectors.connectedAs", { account: item.account })
        : null;
  const sent = item.server?.headerNames ?? [];
  const routine = connectRoutineOf(item.def?.id);
  const mayReconnect = acts.change && !item.viaGithubApp;
  const description = (
    <>
      {need && (
        <span className="store-state" data-s="wait">
          {need}
        </span>
      )}
      {need && account && " · "}
      {account}
      {/* The request headers a server by address is also sent, by name: their values are never shown. */}
      {sent.length > 0 && (
        <>
          {" · "}
          <Trans i18nKey="connectors.sendsToo" components={{ names: <HeaderNames names={sent} /> }} />
        </>
      )}
    </>
  );
  const more = mayReconnect || acts.rename || acts.remove || acts.moveToTeam;
  const pageTitle = page === "who" ? t("connectors.who") : page === "tools" ? t("connectorUse.tools") : null;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      // Every page keeps the service's art and mark: a page names what it shows, the connection's name under it.
      title={
        <FlowTitle
          tile={<ConnectorIcon def={item.def} image={item.image} server={item.server} label={name} size="lg" />}
        >
          <span className="store-namerow">
            <span>{pageTitle ?? name}</span>
            {main && <KindTag kind="mcp" />}
          </span>
        </FlowTitle>
      }
      subtitle={
        page === "tools" ? `${name} · ${t("connectors.toolsCount", { count: item.tools })}` : main ? undefined : name
      }
      description={main && (need || account || sent.length > 0) ? description : undefined}
      leading={
        main ? undefined : (
          <Button variant="ghost" size="sm" iconOnly icon="chevronLeft" aria-label={t("common.back")} onClick={back} />
        )
      }
      // A page opened from a row: Esc goes back to the rows first.
      onEscapeKeyDown={(e) => {
        if (main) return;
        e.preventDefault();
        back();
      }}
      actions={
        main && more ? (
          <MoreMenu label={t("connectors.actionsName", { name })} plain>
            {mayReconnect && !need && (
              <MenuItem icon="refresh" onSelect={() => onReconnect(item)}>
                {t("connectors.detail.reconnect")}
              </MenuItem>
            )}
            {acts.rename && (
              <MenuItem icon="edit" onSelect={() => setRenaming(true)}>
                {t("connectors.rename")}
              </MenuItem>
            )}
            {item.custom && acts.change && (
              <MenuItem icon="plus" onSelect={() => onAddAccount(item)}>
                {t("connectorUse.addAccountOf", { name: item.def ? connectorBrand(item.def) : name })}
              </MenuItem>
            )}
            {acts.moveToTeam && (
              <MenuItem icon="members" onSelect={() => setMoving(true)}>
                {t("connectors.personal.moveToTeam")}
              </MenuItem>
            )}
            {acts.remove && (
              <MenuItem icon="plug" danger onSelect={() => setRemoving(true)}>
                {t("connectors.disconnect")}
              </MenuItem>
            )}
          </MoreMenu>
        ) : page === "tools" && item.server && acts.change ? (
          <RefreshTools server={item.server} />
        ) : undefined
      }
      closeLabel={t("common.close")}
      className={main ? "store-dialog conn-dialog" : "store-dialog conn-dialog conn-dialog--page"}
      cover={brandCover(connectionLook(item))}
    >
      {page === "who" ? (
        <WhoPage item={item} />
      ) : page === "tools" ? (
        <ToolsPage item={item} editable={acts.change} />
      ) : (
        <>
          <DialogBody className="store-dialog__body conn-dialog__body">
            <SettingRows dialog>
              <SettingRow
                title={t("connectors.who")}
                value={
                  <>
                    <AgentFaces list={using} />
                    {whoUsesText(t, i18n.language, using, total)}
                  </>
                }
                {...(acts.giveToAgents ? { onOpen: () => setPage("who") } : {})}
              />
              <SettingRow
                title={t("connectorUse.tools")}
                value={t("connectors.toolsCount", { count: item.tools })}
                onOpen={() => setPage("tools")}
              />
              {routine && acts.change && <RoutineRow app={item.def?.id ?? null} />}
            </SettingRows>
            {item.toolsError && <Alert>{t("toolReview.unreadable", { reason: item.toolsError })}</Alert>}
          </DialogBody>
          {need && mayReconnect && (
            <DialogFooter bar>
              <Button
                variant="primary"
                aria-label={t("connectors.reconnectName", { name })}
                onClick={() => onReconnect(item)}
              >
                {t("connectors.detail.reconnect")}
              </Button>
            </DialogFooter>
          )}
        </>
      )}
      <RenameDialog item={renaming ? item : null} onClose={() => setRenaming(false)} />
      <MoveToTeamDialog item={moving ? item : null} onClose={() => setMoving(false)} />
      <DisconnectDialog
        item={removing ? item : null}
        using={using}
        onClose={() => setRemoving(false)}
        onDone={onClose}
      />
    </Dialog>
  );
}

/** "Ler de novo": the server's tools, listed again (or tried again when they couldn't be read). */
function RefreshTools({ server }: { server: CustomServer }) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const { refresh } = useCustomServerAction(org.id);
  const label = server.toolsError ? t("common.retry") : t("toolReview.refresh");
  return (
    <Button
      variant="ghost"
      size="sm"
      icon="repeat"
      disabled={refresh.isPending}
      loading={refresh.isPending}
      onClick={() => refresh.mutate(server.id, { onError: (e) => toast.show(errorText(t, e, i18n.language), "error") })}
    >
      {label}
    </Button>
  );
}

/** Past this many agents the pick list gets a search field, as the agent picker's does. */
const PICK_SEARCH_FROM = 7;

/**
 * Who may get a connection from this person, each one's level now and what a change saves, at once: "Quem usa", its
 * "Escolher agentes" and connecting's last step share it. A personal connection goes on for the agents its person may
 * change, a team one for the agents the person manages (ADR 0085 addendum of 2026-11-17): the server refuses the rest.
 */
function useWho(item: ConnectedItem) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const myRoleIds = useMyRoleIds();
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const agents = useAgents(org.id);
  const list = (agents.data ?? []).filter((a) =>
    item.ownerUserId ? canEditAudience(org, a, me.user.id, myRoleIds) : managesAgent(a),
  );
  const access = useAgentsAccess(list);
  const resourceId = `connector:${item.id}`;
  // What was picked while it saves, so the check or the level moves at once.
  const [picked, setPicked] = useState<Record<string, LevelState>>({});
  const [busy, setBusy] = useState(false);
  const level = (agentId: string) => picked[agentId] ?? levelIn(access.byAgent.get(agentId), resourceId);
  const tree = list.map((a) => access.byAgent.get(a.id)).find((x) => x !== undefined);
  const resource = tree && resourcesOf(tree).find((r) => r.id === resourceId);
  const levels = resource?.levels ?? ["none", "read", "write"];
  const choices = levelChoices(levels);
  const save = async (wanted: { id: string; to: Level }[]) => {
    const changes = wanted.filter((c) => c.to !== level(c.id));
    if (changes.length === 0) return;
    setPicked((p) => ({ ...p, ...Object.fromEntries(changes.map((c) => [c.id, c.to])) }));
    setBusy(true);
    try {
      for (const c of changes) {
        const saved = await saveLevels(api, org.id, c.id, { [resourceId]: c.to });
        qc.setQueryData(keys.agentAccess(org.id, c.id), saved);
      }
    } catch (e) {
      toast.show(errorText(t, e, i18n.language), "error");
    } finally {
      setBusy(false);
      setPicked({});
      void qc.invalidateQueries({ queryKey: keys.access(org.id) });
      refreshConnectionUsers(qc, org.id);
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[4] === "scopes" });
    }
  };
  // A check on gives the connection's top level (an agent already on part of it keeps that); off takes it away.
  const check = (ids: readonly string[], on: boolean): void =>
    void save(
      ids
        .map((id) => ({ id, to: on ? checkedLevel(levels, level(id)) : "none" }))
        .filter((c): c is { id: string; to: Level } => c.to !== "custom"),
    );
  // The level at the end of an agent's row, where there is one to pick.
  const tail = (a: Agent) =>
    choices.length > 0 && level(a.id) !== "none" ? (
      <LevelMenu
        label={t("connectorUse.who.levelOf", { name: a.name })}
        value={level(a.id)}
        choices={choices}
        busy={busy}
        onChange={(to) => void save([{ id: a.id, to }])}
      />
    ) : null;
  // The level at the end of the row over several agents: one for every one of them that has the connection.
  const allTail = (agents: readonly Agent[]) => {
    const ids = agents.filter((a) => level(a.id) !== "none").map((a) => a.id);
    return choices.length > 0 && ids.length > 0 ? (
      <LevelMenu
        label={t("connectorUse.who.allLevel")}
        value={sharedLevel(ids.map(level))}
        choices={choices}
        busy={busy}
        onChange={(to) => void save(ids.map((id) => ({ id, to })))}
      />
    ) : null;
  };
  // Under its name, its role; with no level to pick, the part it has, when it has only part.
  const line = (a: Agent) => {
    const l = level(a.id);
    return choices.length === 0 && (l === "read" || l === "custom") ? t(`connectorUse.partly.${l}`) : a.role || null;
  };
  const loaded = agents.isSuccess && !access.loading;
  // An agent's access doesn't list the connection yet (no tools read from it): no check would say what it gives.
  const known = resource !== undefined;
  const all = agents.data ?? [];
  return {
    list,
    all,
    loaded,
    fetching: access.fetching,
    known,
    level,
    levels,
    busy,
    save,
    check,
    tail,
    allTail,
    line,
  };
}

type Who = ReturnType<typeof useWho>;

/**
 * Who a connection will be for, before it exists: what `useWho` answers, with nothing saved. `list`: the agents this
 * person could change once it is there. `picked`: the ones it is for.
 */
export function whoToBe(list: Agent[], picked: readonly string[], setPicked: (picked: string[]) => void) {
  const level = (id: string): LevelState => (picked.includes(id) ? "write" : "none");
  const check = (ids: readonly string[], on: boolean) =>
    setPicked(on ? [...new Set([...picked, ...ids])] : picked.filter((id) => !ids.includes(id)));
  return {
    list,
    loaded: true,
    level,
    levels: ["none", "write"],
    busy: false,
    save: async (wanted) => {
      for (const on of [true, false]) {
        const ids = wanted.filter((c) => (c.to !== "none") === on).map((c) => c.id);
        if (ids.length > 0) check(ids, on);
      }
    },
    check,
    tail: () => null,
    allTail: () => null,
    line: (a) => a.role || null,
  } satisfies WhoShown;
}

/** What the choice and the checks read. */
type WhoShown = Pick<
  Who,
  "list" | "loaded" | "level" | "levels" | "busy" | "save" | "check" | "tail" | "allTail" | "line"
>;

/** "Quem usa" of a connection, each change saved at once. */
function WhoPage({ item }: { item: ConnectedItem }) {
  const { t } = useTranslation();
  return <WhoChoice who={useWho(item)} name={itemName(t, item)} />;
}

/**
 * "Quem usa": every agent with the whole connection, or the ones picked. "Todos os agentes" gives
 * each the connection's top level at once; "Agentes específicos" opens a list with a check per agent (a search once it is
 * long), each check saved at once, and lists the ones picked under it. Which is chosen comes from who has what now: an
 * agent without it, or with only part of it, makes it "Agentes específicos" (`whoMode`). Where the connection has more
 * than one level, an agent that has it says its level at the end of its row, and the level opens a menu ("Ler", "Ler e
 * escrever"; "Personalizado" only as what it is now, picked tool by tool on its own page).
 */
export function WhoChoice({ who, name }: { who: WhoShown; name: string }) {
  const { t } = useTranslation();
  const { list, level, levels, busy, save, check, tail, allTail, line } = who;
  // "Agentes específicos" chosen while every agent still has it: the list opens, and nothing changes until a check does.
  const [choosing, setChoosing] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  if (!who.loaded)
    return (
      <DialogBody className="conn-page">
        <LoadingList count={3} />
      </DialogBody>
    );
  if (list.length === 0)
    return (
      <DialogBody className="conn-page">
        <p className="muted">{t("connectors.usedByNone")}</p>
      </DialogBody>
    );
  // One agent to change: its check alone, with nothing to choose between.
  if (list.length === 1)
    return (
      <Locked when={busy}>
        <DialogBody className="conn-page">
          <div className="conn-who">
            {list.map((a) => (
              <AgentCheck
                key={a.id}
                agent={a}
                line={line(a)}
                checked={level(a.id) !== "none"}
                busy={busy}
                onChange={(on) => check([a.id], on)}
                tail={tail(a)}
              />
            ))}
          </div>
        </DialogBody>
      </Locked>
    );
  const chosen = list.filter((a) => level(a.id) !== "none");
  const every = chosen.length > 1 ? allTail(chosen) : null;
  const mode = choosing
    ? "some"
    : whoMode(
        list.map((a) => level(a.id)),
        levels,
      );
  // How many are picked, as the pick list's foot says (they are listed right under it); before anyone is, what the
  // choice does. Never "every agent": all of them listed, each at its own level, is still this choice.
  const someText =
    mode === "some" && chosen.length > 0
      ? t("connectorUse.who.picked", { count: chosen.length })
      : t("connectorUse.who.someText");
  return (
    <Locked when={busy}>
      <DialogBody className="conn-page">
        <OptionList<"all" | "some">
          aria-label={t("connectors.who")}
          attached
          value={mode}
          onValueChange={(next) => {
            if (next === "all") {
              setChoosing(false);
              void save(list.map((a) => ({ id: a.id, to: topLevel(levels) })));
              return;
            }
            setChoosing(true);
            setPickOpen(true);
          }}
          options={[
            {
              value: "all",
              leading: (
                <span className="audience-card__icon">
                  <Icon name="audienceEveryone" size={20} />
                </span>
              ),
              title: t("connectorUse.everyone"),
              description: t("connectorUse.who.allText", { count: list.length }),
            },
            {
              value: "some",
              leading: (
                <span className="audience-card__icon">
                  <Icon name="audiencePeople" size={20} />
                </span>
              ),
              title: t("connectorUse.who.some"),
              description: someText,
              children: (
                <div className="conn-who__chosen">
                  {chosen.length === 0 ? (
                    <p className="small muted">{t("connectorUse.who.none")}</p>
                  ) : (
                    <ul className="conn-who__list" aria-label={t("connectorUse.who.picked", { count: chosen.length })}>
                      {every && (
                        <li className="conn-who__row ac-mediarow ac-mediarow--row ac-mediarow--control">
                          <span className="ac-mediarow__face">
                            <Icon name="members" size={20} className="conn-who__every" />
                          </span>
                          <span className="ac-mediarow__head">
                            <b>{t("connectorUse.who.every")}</b>
                          </span>
                          {every}
                        </li>
                      )}
                      {chosen.map((a) => (
                        <li key={a.id} className="conn-who__row ac-mediarow ac-mediarow--row ac-mediarow--control">
                          <AgentLine agent={a} line={line(a)} />
                          {tail(a)}
                        </li>
                      ))}
                    </ul>
                  )}
                  <Button size="sm" icon="members" onClick={() => setPickOpen(true)}>
                    {t("connectorUse.who.pick")}
                  </Button>
                </div>
              ),
            },
          ]}
        />
      </DialogBody>
      <AgentsPickDialog
        open={pickOpen}
        subtitle={name}
        who={who}
        onClose={() => {
          setPickOpen(false);
          // Nobody changed: every agent still has all of it, so it is "Todos os agentes" again.
          setChoosing(false);
        }}
      />
    </Locked>
  );
}

/**
 * A level at the end of a row (an agent's, or one for every agent under it): the level in words and a menu of the ones
 * to pick. "Personalizado" (tools picked one by one on the agent's page) is only shown as what it is now: picking a
 * level replaces it. `null`: the agents differ, so no level is marked.
 */
function LevelMenu({
  label,
  value,
  choices,
  busy,
  onChange,
}: {
  label: string;
  value: LevelState | null;
  choices: Level[];
  busy: boolean;
  onChange: (level: Level) => void;
}) {
  const { t } = useTranslation();
  const options = [
    ...choices.map((l) => ({ value: l as LevelState, label: t(`access.level.${l}`) })),
    ...(value === "custom" ? [{ value: "custom" as LevelState, label: t("access.level.custom") }] : []),
  ];
  const words = value ? t(`access.level.${value}`) : t("connectorUse.who.mixed");
  return (
    <span className="ac-mediarow__end">
      <Menu
        label={label}
        align="end"
        trigger={
          <Button variant="ghost" size="sm" className="conn-level" disabled={busy} aria-label={`${label}: ${words}`}>
            {words}
            <Icon name="chevronDown" size={14} className="conn-level__more" />
          </Button>
        }
      >
        <MenuRadioGroup
          label={label}
          value={value ?? ""}
          onValueChange={(l) => l !== "custom" && onChange(l as Level)}
          options={options}
        />
      </Menu>
    </span>
  );
}

/**
 * An agent on "Quem usa" and "Escolher agentes": its face, then its name and its line (its role, or the part it has) on
 * one line, the kit's list row (`ac-mediarow`). As a label it toggles the check before it.
 */
function AgentLine({ agent, line, htmlFor }: { agent: Agent; line: string | null; htmlFor?: string }) {
  const parts = (
    <>
      <span className="ac-mediarow__face">
        <AgentAvatar agentId={agent.id} name={agent.name} size="sm" />
      </span>
      <span className="ac-mediarow__head conn-who__agent">
        <b>{agent.name}</b>
        {line && <span className="ac-mediarow__meta">{line}</span>}
      </span>
    </>
  );
  return htmlFor ? (
    <label htmlFor={htmlFor} className="conn-who__pick ac-mediarow ac-mediarow--row ac-mediarow--control">
      {parts}
    </label>
  ) : (
    parts
  );
}

/** One agent's check, then its face, name and line (a label for the check), and its level at the end. */
function AgentCheck({
  agent,
  line,
  checked,
  busy,
  onChange,
  tail,
}: {
  agent: Agent;
  line: string | null;
  checked: boolean;
  busy: boolean;
  onChange: (on: boolean) => void;
  tail?: ReactNode;
}) {
  const id = `conn-who-${agent.id}`;
  return (
    <div className="scope-row conn-who__row conn-who__row--check">
      <span className="conn-who__check">
        <Checkbox id={id} checked={checked} disabled={busy} onCheckedChange={onChange} />
      </span>
      <AgentLine agent={agent} line={line} htmlFor={id} />
      {tail}
    </div>
  );
}

/**
 * A check per agent the person may give the connection to, a search once the list is long, each check saved at once,
 * and a "Selecionar todos" row over them that turns every agent shown (the search's, while one is typed) on or off at
 * once and puts the ones that are on at one level. "Escolher agentes" and connecting's last step show it.
 */
function WhoChecks({ who }: { who: WhoShown }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const q = query.trim().toLocaleLowerCase();
  const { list, level, busy } = who;
  const shown = q ? list.filter((a) => `${a.name} ${a.role}`.toLocaleLowerCase().includes(q)) : list;
  const on = shown.filter((a) => level(a.id) !== "none").length;
  return (
    <DialogSearchList
      search={list.length >= PICK_SEARCH_FROM}
      query={query}
      onQueryChange={setQuery}
      searchLabel={t("agentPicker.search")}
      searchPlaceholder={t("agentPicker.search")}
      listLabel={t("agentPicker.list")}
      isEmpty={shown.length === 0}
      emptyText={t("common.noMatch", { q: query.trim() })}
    >
      <div className="conn-who">
        {shown.length > 1 ? (
          <div className="scope-row conn-who__row conn-who__row--check">
            <span className="conn-who__check">
              <Checkbox
                id="conn-who-all"
                checked={on === shown.length ? true : on > 0 ? "indeterminate" : false}
                disabled={busy}
                onCheckedChange={(all) =>
                  who.check(
                    shown.map((a) => a.id),
                    all,
                  )
                }
              />
            </span>
            {/* Its words as far from its check as each agent's face is from theirs. */}
            <label htmlFor="conn-who-all" className="conn-who__pick conn-who__all">
              {t("connectorUse.who.all")}
            </label>
            {who.allTail(shown)}
          </div>
        ) : null}
        {shown.map((a) => (
          <AgentCheck
            key={a.id}
            agent={a}
            line={who.line(a)}
            checked={level(a.id) !== "none"}
            busy={busy}
            onChange={(checked) => who.check([a.id], checked)}
            tail={who.tail(a)}
          />
        ))}
      </div>
    </DialogSearchList>
  );
}

/** "Escolher agentes", over the connection's dialog: its checks (`WhoChecks`); "Pronto" closes it. */
function AgentsPickDialog({
  open,
  subtitle,
  who,
  onClose,
}: {
  open: boolean;
  subtitle: string;
  who: WhoShown;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const count = who.list.filter((a) => who.level(a.id) !== "none").length;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={t("connectorUse.who.pick")}
      subtitle={subtitle}
      closeLabel={t("common.close")}
      className="conn-pick"
    >
      <WhoChecks who={who} />
      <DialogFooter bar note={t("connectorUse.who.picked", { count })}>
        <Button variant="primary" onClick={onClose}>
          {t("connectorUse.who.done")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/** Whether connecting ends on who uses it: a connection, the team's or their own, the person may give agents. */
export function asksWho(item: ConnectedItem, me: string, admin: boolean) {
  return connectionActs(item, me, admin).giveToAgents;
}

/**
 * Connecting's last step, under the service's art: who uses it, as "Escolher agentes" shows it. Connecting gave it to
 * no agent, so none starts checked; a check saves at once. It opens at once, loading while the agents' access is read.
 * "Pronto", the × or Esc end it with the agents that have it (`connectChosen`); it ends with none by itself when there
 * is nobody to choose, or the agents' access doesn't list it yet.
 */
export function ConnectedWho({
  item,
  onDone,
}: {
  item: ConnectedItem;
  onDone: (chosen: { agents: Agent[]; total: number }) => void;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const qc = useQueryClient();
  const who = useWho(item);
  // The agents' access, read again: trees cached from before connecting don't list the new connection. Only the first
  // read is waited for: each check reads them again too, and the list stays up meanwhile.
  const [fresh, setFresh] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: keys.access(org.id) }).finally(() => setFresh(true));
  }, [qc, org.id]);
  if (!ready && fresh && who.loaded && !who.fetching) setReady(true);
  const none = ready && (who.list.length === 0 || !who.known);
  const finish = useRef(onDone);
  finish.current = onDone;
  useEffect(() => {
    if (none) finish.current({ agents: [], total: 0 });
  }, [none]);
  if (none) return null;
  const count = who.list.filter((a) => who.level(a.id) !== "none").length;
  const end = () => !who.busy && onDone(connectChosen(who.all, who.list, (id) => ready && who.level(id) !== "none"));
  const name = itemName(t, item);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && end()}
      title={
        <FlowTitle
          tile={<ConnectorIcon def={item.def} image={item.image} server={item.server} label={name} size="lg" />}
        >
          {t("connectFlow.done.title", { name })}
        </FlowTitle>
      }
      subtitle={t("connectors.who")}
      closeLabel={t("common.close")}
      className="store-dialog conn-pick conn-connected"
      cover={brandCover(connectionLook(item))}
    >
      {ready ? (
        <WhoChecks who={who} />
      ) : (
        <DialogBody>
          <LoadingList count={3} />
        </DialogBody>
      )}
      <DialogFooter bar note={ready ? t("connectorUse.who.picked", { count }) : undefined}>
        <Button variant="primary" disabled={who.busy} onClick={end}>
          {t("connectFlow.done.ok")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/** A catalog connector's tools, as its scopes class them (read-only: it has no levels of its own to pick). */
function catalogReviewTools(t: TFunction, item: ConnectedItem): ReviewTool[] {
  const prefix = item.def ? item.def.id : null;
  return (item.def?.tools ?? []).map((tool) => {
    const parts = partsOf(tool.name, prefix);
    const level = catalogToolClass(tool);
    return {
      name: tool.name,
      label: toolName(t, parts, tool.name),
      description: "",
      subject: parts.subject,
      level,
      suggested: level,
      reason: null,
      sensitive: tool.sensitive,
      pending: false,
      savedLabel: humanize(tool.name),
    };
  });
}

/** Past this many tools the page searches them. */
const SEARCH_FROM = 24;

/**
 * "O que podem fazer": the tools by the level they work at (what asks first, what is off last), their names in two
 * columns. A server's tool opens a menu of its three uses (Usa sozinho · Pede aprovação · Desligada; a sensitive one
 * only the last two), and the pick saves at once. A tool whose level was a guess says "Nova" until a person picks
 * one (ADR 0016 addendum of 2026-12-09). A catalog connector's are as its scopes class them. The server's own
 * instructions close the page, with their switch.
 */
function ToolsPage({ item, editable }: { item: ConnectedItem; editable: boolean }) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const { save } = useCustomServerAction(org.id);
  const server = item.server;
  const base = server ? reviewToolsOf(t, server) : catalogReviewTools(t, item);
  // Picks made here, kept over the list until it is read again.
  const [levels, setLevels] = useState<Record<string, ToolDecision>>({});
  const [decided, setDecided] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  // A fresh list says what was saved: the picks step aside.
  const [seen, setSeen] = useState(server);
  if (seen !== server) {
    setSeen(server);
    setLevels({});
  }
  const tools = base.map((x) => (levels[x.name] ? { ...x, level: levels[x.name] as ToolDecision, pending: false } : x));
  const shown = query.trim() ? tools.filter((x) => matchTool(x, query).ok) : tools;
  const pick = (tool: ReviewTool, use: ToolUse) => {
    if (!server) return;
    const next = levelOfUse(tool, use);
    if (next === tool.level && !tool.pending) return;
    const nextLevels = { ...levels, [tool.name]: next };
    const nextDecided = new Set(decided).add(tool.name);
    setLevels(nextLevels);
    setDecided(nextDecided);
    save.mutate(
      { id: server.id, label: server.label, tools: reviewDecisions(base, nextLevels, nextDecided) },
      {
        onError: (e) => {
          setLevels(levels);
          toast.show(errorText(t, e, i18n.language), "error");
        },
      },
    );
  };
  const editing = editable && server !== null;
  return (
    <DialogBody className="conn-page conn-tools">
      {server?.toolsError && <Alert>{t("toolReview.unreadable", { reason: server.toolsError })}</Alert>}
      {tools.length > SEARCH_FROM && <ToolSearch value={query} onChange={setQuery} />}
      {tools.length === 0 && !server?.toolsError && <p className="muted">{t("toolReview.noTools")}</p>}
      {toolGroups(shown).map((g) => (
        <section key={g.level} className="conn-tools__group" aria-labelledby={`conn-tools-${g.level}`}>
          <h4 id={`conn-tools-${g.level}`} className="conn-tools__head">
            <ToolLevelSwatch level={g.level} />
            <span>{t(`connectorUse.group.${g.level}`)}</span>
            <span className="conn-tools__n tabular">{g.tools.length}</span>
          </h4>
          <ul className="conn-tools__grid">
            {g.tools.map((x) => {
              const words = (
                <>
                  <span className="conn-tool__name">{x.label}</span>
                  {x.pending && (
                    <span
                      className="tr-new"
                      title={t(`toolReview.reason.${x.reason ?? "unknown"}`, {
                        defaultValue: t("toolReview.reason.unknown"),
                      })}
                    >
                      {t("toolReview.new")}
                    </span>
                  )}
                </>
              );
              const title = [x.description, x.name, x.sensitive ? t("toolReview.sensitive") : ""]
                .filter(Boolean)
                .join("\n");
              return (
                <li key={x.name}>
                  {editing ? (
                    <Menu
                      label={t("connectorUse.useOf", { name: x.label })}
                      trigger={
                        <Button variant="ghost" size="sm" className="conn-tool" data-tool={x.name} title={title}>
                          {words}
                          <Icon name="chevronDown" size={14} className="conn-tool__more" />
                        </Button>
                      }
                    >
                      <MenuRadioGroup
                        label={x.label}
                        value={toolUseOf(x.level)}
                        onValueChange={(u) => pick(x, u as ToolUse)}
                        options={usesOf(x).map((u) => ({ value: u, label: t(`connectorUse.use.${u}`) }))}
                      />
                    </Menu>
                  ) : (
                    <span className="conn-tool conn-tool--still" title={title}>
                      {words}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {server && editing && <ServerInstructions server={server} />}
    </DialogBody>
  );
}

/**
 * A server by address's own instructions (MCP's `instructions`, ADR 0016 addendum of 2026-11-22): a setting whose
 * switch says whether agents get them, saved at once, then the text as agents read it, as written, folded as a long
 * text on a page is (`FoldedBody`). A server that sends none says so, with no switch.
 */
export function ServerInstructions({ server }: { server: CustomServer }) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const { save } = useCustomServerAction(org.id);
  const saved = server.useInstructions ?? true;
  const [on, setOn] = useState(saved);
  useEffect(() => setOn(saved), [saved]);
  const view = instructionsView(t, i18n.language, server, on);
  if (view.kind === "hidden") return null;
  if (view.kind === "none") return <SettingRow title={view.title} status={view.status} />;
  const change = (next: boolean) => {
    setOn(next);
    save.mutate(
      {
        id: server.id,
        label: server.label,
        tools: reviewDecisions(reviewToolsOf(t, server), {}, new Set()),
        ...instructionsSave(server, next, saved),
      },
      {
        onError: (e) => {
          setOn(saved);
          toast.show(errorText(t, e, i18n.language), "error");
        },
      },
    );
  };
  return (
    <section className="cflow-notes" aria-label={view.title} data-off={view.faded ? true : undefined}>
      <SettingRow
        title={view.title}
        hint={{ name: t("common.about", { label: view.title }), text: view.hint }}
        status={view.status}
        htmlFor="conn-notes-use"
      >
        <Switch id="conn-notes-use" checked={on} disabled={save.isPending} onCheckedChange={change} />
      </SettingRow>
      <FoldedBody body={view.text} plain />
    </section>
  );
}

/**
 * The routine the app brought (ADR 0242), as a row: who runs it and when, with its switch. Made when connecting, the
 * switch pauses and resumes it; removed since (or never made), switching it on makes it again with its first agent
 * and time, as connecting does.
 */
function RoutineRow({ app }: { app: string | null }) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const routines = useRoutines(org.id);
  const agents = useAgents(org.id);
  const offer = useRoutineOffer(app, agents.data, agents.isPending);
  const start = useStartRoutine();
  const found = connectRoutineOf(app);
  if (!found || !routines.data || agents.isPending) return null;
  const name = connectRoutineName(t, found);
  const made = connectRoutineFound(t, found, routines.data);
  const agentName = (id: string) => agents.data?.find((a) => a.id === id)?.name ?? "";
  const when =
    made?.trigger.type === "schedule" && made.trigger.rule
      ? ruleSentence(t, i18n.language, fromApiRule(made.trigger.rule, toYmd(new Date())), new Date(), false)
      : null;
  const line = made
    ? when
      ? t("connectorUse.routineWhen", {
          agent: agentName(made.agentId),
          when,
        })
      : agentName(made.agentId)
    : offer.agent
      ? t(`connectFlow.routine.${found.template}`, { name: offer.agent.name })
      : t("connectFlow.routine.noAgent");
  return (
    <SettingRow title={name} sub={line} htmlFor="conn-routine">
      {made ? (
        <MadeRoutineSwitch routine={made} />
      ) : (
        <Switch
          id="conn-routine"
          checked={false}
          disabled={!offer.agent}
          onCheckedChange={(next) => next && start(offer)}
        />
      )}
    </SettingRow>
  );
}

function MadeRoutineSwitch({ routine: r }: { routine: Routine }) {
  const controls = useRoutineControls(r);
  return (
    <>
      <Switch
        id="conn-routine"
        checked={r.active}
        disabled={!r.canManage || controls.action.isPending}
        onCheckedChange={(on) => controls.setActive(on)}
      />
      {controls.pauseDialog}
    </>
  );
}

/** "Renomear": the account's name, which people and agents tell it apart by (its tools keep their names). */
export function RenameDialog({ item, onClose }: { item: ConnectedItem | null; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const rename = useRenameConnection(org.id);
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const name = item ? itemName(t, item) : "";
  useEffect(() => {
    setLabel(item?.label ?? "");
    setError(null);
  }, [item?.label]);
  const wanted = newName(label, item?.label);
  const submit = () => {
    if (!item || !wanted) return;
    rename.mutate(
      { id: item.id, label: wanted },
      {
        onSuccess: onClose,
        onError: (failed) => setError(errorText(t, failed, i18n.language)),
      },
    );
  };
  return (
    <Dialog
      open={item !== null}
      onOpenChange={(o) => !o && onClose()}
      title={t("connectors.renameTitle", { name })}
      closeLabel={t("common.close")}
      size="sm"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Locked when={rename.isPending}>
          <DialogBody>
            <Field
              label={t("connectFlow.name")}
              id="connector-rename"
              hint={{ name: t("common.about", { label: t("connectFlow.name") }), text: t("connectors.renameHelp") }}
              error={error ?? undefined}
            >
              <Input
                value={label}
                maxLength={80}
                autoFocus
                onChange={(e) => {
                  setLabel(e.target.value);
                  setError(null);
                }}
              />
            </Field>
          </DialogBody>
        </Locked>
        <DialogFooter>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={!wanted || rename.isPending} loading={rename.isPending}>
            {t("common.save")}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

/**
 * "Desconectar Linear?": always confirmed, whatever the kind. The faces of who loses it on top, the sentence under
 * them. Someone else's personal connection reads "Remover", as its row does.
 */
export function DisconnectDialog({
  item,
  using,
  onClose,
  onDone,
}: {
  item: ConnectedItem | null;
  using: readonly Agent[];
  onClose: () => void;
  /** After it went (its dialog, if one is open, closes too). */
  onDone?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const toast = useToast();
  const qc = useQueryClient();
  const theirs = item ? ownerScopeOf(item, me.user.id) === "others" : false;
  const catalogDisconnect = useDisconnect(org.id);
  const { disconnect: customDisconnect } = useCustomServerAction(org.id);
  const pending = catalogDisconnect.isPending || customDisconnect.isPending;
  const name = item ? itemName(t, item) : "";
  // GitHub and the agentes.chat app: the app alone is uninstalled with it, an account goes and the app stays.
  const installations = useGitHubApp(org.id, item?.def?.id === "github").data?.installations ?? [];
  const githubNote = item ? githubDisconnectNote(t, item, installations) : null;
  const said = namesAndMore(using.map((a) => a.name));
  const names = new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(said.names);
  const loses =
    using.length === 0
      ? t("connectors.disconnectTextNone")
      : said.more > 0
        ? t("connectorUse.losesMore", { names: said.names.join(", "), count: said.more })
        : t("connectorUse.loses", { names, count: said.names.length });
  return (
    <Dialog
      open={item !== null}
      onOpenChange={(o) => !o && onClose()}
      title={t(theirs ? "connectors.personal.removeTitle" : "connectors.disconnectTitle", { name })}
      closeLabel={t("common.close")}
      size="sm"
    >
      <DialogBody className="conn-lose">
        <AgentFaces list={using} size="sm" />
        <p>{loses}</p>
        {item?.viaComposio && (
          <p className="small muted">
            {t("connectors.composio.disconnectNote", { name: item.def ? connectorBrand(item.def) : name })}
          </p>
        )}
        {githubNote && <p className="small muted">{githubNote}</p>}
      </DialogBody>
      <DialogFooter>
        <Button onClick={onClose}>{t("common.cancel")}</Button>
        <Button
          variant="danger"
          disabled={pending}
          loading={pending}
          onClick={() => {
            if (!item) return;
            const done = {
              onSuccess: () => {
                // Agents lose the connection's grants.
                void qc.invalidateQueries({ queryKey: keys.access(org.id) });
                toast.show(
                  githubNote && !item.viaGithubApp ? t("githubApp.keptApp") : t("connectors.disconnected", { name }),
                );
                onClose();
                onDone?.();
              },
            };
            if (item.custom) customDisconnect.mutate(item.id, done);
            else catalogDisconnect.mutate(item.id, done);
          }}
        >
          {t(theirs ? "connectors.personal.remove" : "connectors.disconnect")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/** "Passar para a equipe": the person's own connection becomes the team's, which every member sees. */
export function MoveToTeamDialog({ item, onClose }: { item: ConnectedItem | null; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const move = useMoveConnectionToTeam(org.id);
  const name = item ? itemName(t, item) : "";
  return (
    <Dialog
      open={item !== null}
      onOpenChange={(o) => !o && onClose()}
      title={t("connectors.personal.moveTitle", { name })}
      description={t("connectors.personal.moveText")}
      closeLabel={t("common.close")}
      size="sm"
    >
      <DialogFooter>
        <Button disabled={move.isPending} onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="primary"
          disabled={move.isPending}
          loading={move.isPending}
          onClick={() =>
            item &&
            move.mutate(item.id, {
              onSuccess: () => {
                toast.show(t("connectors.personal.moved", { name }));
                onClose();
              },
              onError: (e) => toast.show(errorText(t, e, i18n.language), "error"),
            })
          }
        >
          {t("connectors.personal.moveToTeam")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
