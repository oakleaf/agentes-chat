import {
  type Agent,
  keys,
  refreshConnectionUsers,
  useApi,
  useCatalog,
  useConnections,
  useCustomServerAction,
  useCustomServers,
  useDisconnect,
  useGitHubApp,
} from "@agenteschat/client";
import { type Level, type LevelState, levelIn, resourcesOf, saveLevels } from "@agenteschat/client/lib/access-levels";
import { canEditAudience, managesAgent } from "@agenteschat/client/lib/audience";
import { type ConnectedItem, connectedItems, itemName } from "@agenteschat/client/lib/connected";
import { connectChosen, levelChoices, topLevel } from "@agenteschat/client/lib/connector-use";
import { githubDisconnectNote } from "@agenteschat/client/lib/github-app";
import { connectorBrand } from "@agenteschat/client/lib/scopes";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, View } from "react-native";
import { useOrg } from "@/providers/org";
import {
  Button,
  EmptyState,
  FacePile,
  GroupedFooter,
  GroupedList,
  GroupedRow,
  rowFace,
  SearchField,
  SkeletonList,
  Text,
  useToast,
} from "@/ui";
import { useAgentsAccess } from "../settings/hooks";
import { Gap, SettingsPage } from "../settings/parts";
import { AgentFace } from "../shared/Face";
import { LoadFailed } from "../shared/FirstUse";
import { useColors, useDirectory, useMeId, useMyRoleIds, useOrgId } from "../shared/hooks";
import { SheetTitle } from "../shared/PromptForm";
import { errorHaptic, goBack, successHaptic } from "../shared/parts";
import { useSheet } from "../shared/SheetHost";
import { ConnectionCover } from "./ConnectionCover";
import { openWhoPick, useSayConnected } from "./connect";
import {
  agentsMatching,
  agentUseLine,
  levelChanges,
  levelChangesTo,
  losesText,
  pickedText,
  searchesAgents,
  whoShown,
} from "./logic";
import { pickLevel } from "./pick-level";

/** A face in the rows' 36 pt leading column, as the other pickers'. */
const FACE = rowFace(36);

/** The agents that have a connection now, read from their access trees, and how many the team has. */
export function useConnectionUsers(item: ConnectedItem | undefined) {
  const dir = useDirectory();
  const access = useAgentsAccess(dir.agents, Boolean(item));
  const using = item
    ? dir.agents.filter((a) => levelIn(access.byAgent.get(a.id), `connector:${item.id}`) !== "none")
    : [];
  return { using, total: dir.agents.length, loading: dir.loading || access.loading };
}

/** A few agents' faces, each over the one before it, cut out of it by a ring of what is under them. */
export function AgentFaces({
  agents,
  size = 22,
  ground,
  max = 3,
}: {
  agents: readonly Pick<Agent, "id">[];
  size?: number;
  /** The color under the faces: their rings. */
  ground: string;
  max?: number;
}) {
  if (agents.length === 0) return null;
  return (
    <FacePile size={size} ground={ground}>
      {agents.slice(0, max).map((a) => (
        <AgentFace key={a.id} agentId={a.id} size={size} live={false} />
      ))}
    </FacePile>
  );
}

/** The connection a screen pushed over it reads, live: a rename or a new sign-in shows as it lands. */
export function useConnectionItem(connectionId: string) {
  const orgId = useOrgId();
  const catalog = useCatalog();
  const connections = useConnections(orgId);
  const servers = useCustomServers(orgId);
  const item = connectedItems(connections.data ?? [], servers.data ?? [], catalog.data?.connectors ?? []).find(
    (i) => i.id === connectionId,
  );
  const loading = !item && (catalog.isPending || connections.isPending || servers.isPending);
  const failed = !item && !loading && (catalog.isError || connections.isError || servers.isError);
  const retry = () => void Promise.all([catalog.refetch(), connections.refetch(), servers.refetch()]);
  return { item, loading, failed, retry };
}

/**
 * Who may get a connection from this person, each one's level now and what a tap changes, saved at once (no Save):
 * "Who uses it" and its "Pick agents" share it. A personal connection goes on for the agents its person may change, a
 * team one for the agents the person manages (ADR 0085 addendum of 2026-11-17): the server refuses the rest, so they
 * aren't listed. A check gives the connection's whole level (an agent that has only part of it keeps that,
 * `levelChanges`); "All agents" puts every one at it, and an agent's own level is picked in its row (`levelChangesTo`).
 */
export function useWhoAccess(item: ConnectedItem) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const orgId = useOrgId();
  const dir = useDirectory();
  const me = useMeId() ?? "";
  // Mine to change: its owner's, or held through the role that answers for it (ADR 0085, addendum of 2026-11-21).
  const myRoleIds = useMyRoleIds();
  const list = dir.agents.filter((a) =>
    item.ownerUserId ? canEditAudience(org ?? undefined, a, me, myRoleIds) : managesAgent(a),
  );
  const access = useAgentsAccess(list);
  const resourceId = `connector:${item.id}`;
  // What was picked while it saves, so the check (or the level) moves at once.
  const [picked, setPicked] = useState<Record<string, LevelState>>({});
  const [busy, setBusy] = useState(false);
  const level = (agentId: string): LevelState => picked[agentId] ?? levelIn(access.byAgent.get(agentId), resourceId);
  const tree = list.map((a) => access.byAgent.get(a.id)).find((x) => x !== undefined);
  const levels: Level[] = (tree && resourcesOf(tree).find((r) => r.id === resourceId)?.levels) ?? [
    "none",
    "read",
    "write",
  ];
  /** Saves these agents' new levels, one agent after another, each shown at once while it saves. */
  const save = async (changes: readonly { id: string; to: Level }[]) => {
    if (changes.length === 0) return;
    setPicked((now) => ({ ...now, ...Object.fromEntries(changes.map((x) => [x.id, x.to])) }));
    setBusy(true);
    try {
      for (const x of changes) {
        const saved = await saveLevels(api, orgId, x.id, { [resourceId]: x.to });
        qc.setQueryData(keys.agentAccess(orgId, x.id), saved);
      }
      successHaptic();
    } catch {
      errorHaptic();
      const one = changes.length === 1 ? dir.agentById.get(changes[0]?.id ?? "") : undefined;
      toast({
        title: one ? t("mobile.connectors.levelFailed", { name: one.name }) : t("mobile.connectors.everyoneFailed"),
        icon: "x",
      });
    } finally {
      setBusy(false);
      setPicked({});
      void qc.invalidateQueries({ queryKey: keys.access(orgId) });
      refreshConnectionUsers(qc, orgId);
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[4] === "scopes" });
    }
  };
  /** Turns the connection on (or off) for these agents: a check. */
  const set = (ids: string[], on: boolean) => save(levelChanges(ids, on, level, levels));
  /** One agent's own level, picked in its row. */
  const setLevel = (agentId: string, to: Level) => save(levelChangesTo([agentId], level, to));
  /** "All agents": every agent listed at the connection's top level, one that reads or has a few tools too. */
  const all = () =>
    save(
      levelChangesTo(
        list.map((a) => a.id),
        level,
        topLevel(levels),
      ),
    );
  // An agent's access doesn't list the connection yet (no tools read from it): no check would say what it gives.
  const known = tree !== undefined && resourcesOf(tree).some((r) => r.id === resourceId);
  return {
    list,
    agents: dir.agents,
    level,
    levels,
    set,
    setLevel,
    all,
    busy,
    known,
    loading: dir.loading || access.loading,
    fetching: access.fetching,
  };
}

/** An agent's check (on "Pick agents", or alone): its face, its name, and the part it has or its role under them. */
function AgentRow({
  agent,
  level,
  ...row
}: {
  agent: Agent;
  level: LevelState;
  checked?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const line = agentUseLine(t, level, agent.role);
  return (
    <GroupedRow
      leading={<AgentFace agentId={agent.id} size={FACE} live={false} />}
      label={agent.name}
      {...(line ? { sub: line } : {})}
      many
      {...row}
    />
  );
}

/**
 * An agent on "Who uses it" with its level: its face, its name, its role under them, and its level at the row's end,
 * changed in its row through the app's picker and saved at once, as a mailbox's agents (`MailboxSheet`). One at a
 * level set tool by tool says so, and a pick replaces it. With no `choices` (a connection that only reads) the row
 * alone: there is nothing to pick.
 */
function AgentLevelRow({
  agent,
  level,
  choices,
  disabled,
  onPick,
}: {
  agent: Agent;
  level: LevelState;
  choices: readonly Level[];
  disabled: boolean;
  onPick: (level: Level) => void;
}) {
  const { t } = useTranslation();
  const open = () =>
    void pickLevel(t, t("connectorUse.who.levelOf", { name: agent.name }), level, choices).then((picked) => {
      if (picked && picked !== level) onPick(picked);
    });
  return (
    <GroupedRow
      leading={<AgentFace agentId={agent.id} size={FACE} live={false} />}
      label={agent.name}
      {...(agent.role ? { sub: agent.role } : {})}
      {...(choices.length > 0
        ? // The value changes in its row, through the app's picker: its mark, not a chevron to a screen.
          { value: t(`access.level.${level}`), menu: true, disabled, onPress: open }
        : {})}
    />
  );
}

/**
 * "Who uses it", pushed over a connection's screen (ADR 0016 addendum of 2026-12-10), under the connection's own
 * cover: "All agents", which gives every agent listed the connection's whole level, or "Specific agents", which opens
 * "Pick agents"; the one checked is what the agents have now (`whoShown`: all only while each has the whole level).
 * Under "Specific agents" every agent that has it, each with its level ("Read", "Read and write") picked in its row,
 * then the way to pick again. Each change is saved as it is made (no Save). With one agent to give it to, there is no
 * "all" to choose: that agent's row alone, its level picked there as a mailbox's agent's (no access too), or its check
 * when the connection has one level only.
 */
export function WhoScreen({ connectionId }: { connectionId: string }) {
  const { t } = useTranslation();
  const { item, loading, failed, retry } = useConnectionItem(connectionId);
  return (
    <ConnectionCover
      item={item}
      title={t("connectors.who")}
      head={
        item ? (
          <Text variant="small" tone="muted" numberOfLines={2} style={styles.center}>
            {itemName(t, item)}
          </Text>
        ) : null
      }
    >
      {item ? (
        <WhoChoices item={item} />
      ) : loading ? (
        <SkeletonList rows={2} />
      ) : failed ? (
        <LoadFailed onRetry={retry} />
      ) : (
        <EmptyState size="inline" title={t("common.gone")} />
      )}
    </ConnectionCover>
  );
}

function WhoChoices({ item }: { item: ConnectedItem }) {
  const { t } = useTranslation();
  const who = useWhoAccess(item);
  if (who.loading) return <SkeletonList rows={2} />;
  if (who.list.length === 0) return <EmptyState size="inline" title={t("connectors.usedByNone")} />;
  const choices = levelChoices(who.levels);
  const [only] = who.list;
  if (who.list.length === 1 && only) {
    const l = who.level(only.id);
    return (
      <GroupedList>
        {choices.length > 0 ? (
          <AgentLevelRow
            agent={only}
            level={l}
            choices={who.levels}
            disabled={who.busy}
            onPick={(to) => void who.setLevel(only.id, to)}
          />
        ) : (
          <AgentRow
            agent={only}
            level={l}
            checked={l !== "none"}
            disabled={who.busy}
            onPress={() => void who.set([only.id], l === "none")}
          />
        )}
      </GroupedList>
    );
  }
  const { mode, using } = whoShown(who.list, who.level, who.levels);
  const all = mode === "all";
  const pick = () => openWhoPick(item.id);
  return (
    <>
      <GroupedList>
        <GroupedRow
          label={t("connectorUse.everyone")}
          sub={t("connectorUse.who.allText", { count: who.list.length })}
          checked={all}
          disabled={who.busy}
          onPress={() => void who.all()}
        />
        <GroupedRow
          label={t("connectorUse.who.some")}
          sub={pickedText(t, all ? [] : using.map((a) => a.name))}
          checked={!all}
          onPress={pick}
        />
      </GroupedList>
      {all ? null : (
        <GroupedList>
          {using.map((a) => (
            <AgentLevelRow
              key={a.id}
              agent={a}
              level={who.level(a.id)}
              choices={choices}
              disabled={who.busy}
              onPick={(to) => void who.setLevel(a.id, to)}
            />
          ))}
          <GroupedRow
            icon="plus"
            label={t("connectorUse.who.pick")}
            {...(using.length === 0 ? { sub: t("mobile.connectors.nonePicked") } : {})}
            chevron
            onPress={pick}
          />
        </GroupedList>
      )}
    </>
  );
}

/**
 * "Pick agents", pushed from "Who uses it" (ADR 0135: screens, never sheets), drawn as the other pickers: a search
 * once the list is long, then every agent this person may give the connection to, a check on each that has it. A tap
 * gives it (the connection's whole level) or takes it away and is saved at once, as on "Who uses it"; the bar's "Done"
 * (or back) goes back to it: on Android back alone, its arrow (Material 3 has no word that only goes back). Checks
 * only, as every picker of the app: a row has one tap, so an agent's level is picked on "Who uses it", in its row
 * there, and only an agent with part of it says so here.
 */
export function WhoPickScreen({ connectionId, fresh = false }: { connectionId: string; fresh?: boolean }) {
  const { t } = useTranslation();
  const { item, loading, failed, retry } = useConnectionItem(connectionId);
  // Connecting's last step says it connected; its screen's line, who uses it.
  const title = fresh && item ? t("connectFlow.done.title", { name: itemName(t, item) }) : t("connectorUse.who.pick");
  const subtitle = fresh ? t("connectors.who") : item ? itemName(t, item) : undefined;
  return (
    <SettingsPage
      title={title}
      {...(subtitle ? { subtitle } : {})}
      {...(Platform.OS === "android"
        ? {}
        : { action: { label: t("mobile.common.done"), onPress: () => goBack("/connectors") } })}
    >
      {item ? (
        <WhoPickList item={item} fresh={fresh} />
      ) : loading ? (
        <SkeletonList rows={3} />
      ) : failed ? (
        <LoadFailed onRetry={retry} />
      ) : (
        <EmptyState size="inline" title={t("common.gone")} />
      )}
    </SettingsPage>
  );
}

/**
 * The checks. As connecting's last step (`fresh`) the agents' access is read again first (trees cached from before
 * don't list the new connection), and leaving, by "Done" or back, says it connected and who uses it
 * (`useSayConnected`); with nobody to choose, or a connection their access doesn't list yet, it leaves at once.
 */
function WhoPickList({ item, fresh }: { item: ConnectedItem; fresh: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useOrgId();
  const who = useWhoAccess(item);
  const say = useSayConnected();
  const [query, setQuery] = useState("");
  // Only the first read is waited for: each check reads the agents' access again too, and the list stays up meanwhile.
  const [read, setRead] = useState(!fresh);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (fresh) void qc.invalidateQueries({ queryKey: keys.access(orgId) }).finally(() => setRead(true));
  }, [fresh, qc, orgId]);
  if (!ready && read && !who.loading && !(fresh && who.fetching)) setReady(true);
  const leave = useRef(() => {});
  leave.current = () =>
    void say(
      item.id,
      {},
      connectChosen(who.agents, who.list, (id) => ready && who.level(id) !== "none"),
    );
  const navigation = useNavigation();
  // Once the screen is gone (Done, back, a swipe): its unsubscribing waits a microtask, as `removed` comes after cleanup.
  useEffect(() => {
    if (!fresh) return;
    const off = navigation.addListener("removed", () => leave.current());
    return () => queueMicrotask(off);
  }, [fresh, navigation]);
  const nothing = ready && (who.list.length === 0 || (fresh && !who.known));
  useEffect(() => {
    if (fresh && nothing) goBack("/connectors");
  }, [fresh, nothing]);
  if (!ready || nothing)
    return who.list.length === 0 && ready ? (
      <EmptyState size="inline" title={t("connectors.usedByNone")} />
    ) : (
      <SkeletonList rows={3} />
    );
  const q = query.trim();
  const shown = agentsMatching(who.list, q);
  const allOn = shown.every((a) => who.level(a.id) !== "none");
  return (
    <>
      {searchesAgents(who.list.length) ? (
        <View style={styles.search}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={t("agentPicker.search")}
            accessibilityLabel={t("agentPicker.search")}
          />
        </View>
      ) : (
        <Gap />
      )}
      {shown.length > 0 ? (
        <GroupedList>
          {/* Every agent shown (the search's, while one is typed) on, or all of them off once they all are. */}
          {shown.length > 1 ? (
            <GroupedRow
              label={t("connectorUse.who.all")}
              checked={allOn}
              many
              disabled={who.busy}
              onPress={() =>
                void who.set(
                  shown.map((a) => a.id),
                  !allOn,
                )
              }
            />
          ) : null}
          {shown.map((a) => {
            const l = who.level(a.id);
            return (
              <AgentRow
                key={a.id}
                agent={a}
                level={l}
                checked={l !== "none"}
                disabled={who.busy}
                onPress={() => void who.set([a.id], l === "none")}
              />
            );
          })}
        </GroupedList>
      ) : (
        <GroupedFooter>{t("common.noMatch", { q })}</GroupedFooter>
      )}
    </>
  );
}

/**
 * "Desconectar X?", in the app's sheet over the connection's screen: the faces of who loses it on top, the sentence
 * under them (who, by name, loses it at once), what else goes with it (an account through Composio, the agentes.chat
 * GitHub app), then Desconectar in red and Cancelar.
 */
export function DisconnectSheet({
  item,
  using,
  onDone,
}: {
  item: ConnectedItem;
  using: readonly Agent[];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const sheet = useSheet();
  const qc = useQueryClient();
  const toast = useToast();
  const orgId = useOrgId();
  const disconnect = useDisconnect(orgId);
  const { disconnect: disconnectServer } = useCustomServerAction(orgId);
  const pending = disconnect.isPending || disconnectServer.isPending;
  const name = itemName(t, item);
  // GitHub and the agentes.chat app: the app alone is uninstalled with it, an account goes and the app stays.
  const installations = useGitHubApp(orgId, item.def?.id === "github").data?.installations ?? [];
  const githubNote = githubDisconnectNote(t, item, installations);
  const run = () => {
    const done = {
      onSuccess: () => {
        successHaptic();
        // Agents lose the connection's grants.
        void qc.invalidateQueries({ queryKey: keys.access(orgId) });
        sheet.close();
        onDone();
        toast({
          title:
            githubNote && !item.viaGithubApp ? t("githubApp.keptApp") : t("mobile.connectors.disconnected", { name }),
        });
      },
      onError: () => {
        errorHaptic();
        toast({ title: t("mobile.connectors.disconnectFailed", { name }), icon: "x" });
      },
    };
    // A server connected by address is removed through its own endpoint (as on the web).
    if (item.custom) disconnectServer.mutate(item.id, done);
    else disconnect.mutate(item.id, done);
  };
  return (
    <View style={styles.sheet}>
      <SheetTitle title={t("connectors.disconnectTitle", { name })} />
      {using.length > 0 ? <AgentFaces agents={using} size={36} ground={c.grouped} max={5} /> : null}
      <Text variant="body">
        {losesText(
          t,
          using.map((a) => a.name),
        )}
      </Text>
      {item.viaComposio ? (
        <Text variant="small" tone="muted">
          {t("connectors.composio.disconnectNote", { name: item.def ? connectorBrand(item.def) : name })}
        </Text>
      ) : null}
      {githubNote ? (
        <Text variant="small" tone="muted">
          {githubNote}
        </Text>
      ) : null}
      <Button variant="secondary" danger wide label={t("connectors.disconnect")} loading={pending} onPress={run} />
      <Button variant="text" wide label={t("common.cancel")} disabled={pending} onPress={sheet.close} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: "center" },
  search: { paddingTop: 4, paddingBottom: 4 },
  sheet: { gap: 12 },
});
