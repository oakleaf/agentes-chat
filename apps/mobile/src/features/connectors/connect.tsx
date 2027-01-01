import {
  type Agent,
  APP_OAUTH_RETURN,
  type CodingProvider,
  type Connection,
  type ConnectOutcome,
  type ConnectorDef,
  type CustomConnectStart,
  type CustomServer,
  keys,
  type OAuthStart,
  type RequestHeader,
  routinesQuery,
  useApi,
  useCatalog,
  useCompleteOAuth,
  useConnectWithKey,
  useCustomServerAction,
  useStartMeetingGoogle,
  useStartOAuth,
} from "@agenteschat/client";
import {
  connectRoutineAgents,
  connectRoutineInput,
  connectRoutineMade,
  connectRoutineOf,
  connectRoutineRules,
  suggestedAgent,
  todayYmd,
} from "@agenteschat/client/lib/connect-routines";
import {
  type ConnectedItem,
  connectedItems,
  connectionActs,
  itemName,
  orgAccessChange,
  outcomeText,
} from "@agenteschat/client/lib/connected";
import { whoCanUseText } from "@agenteschat/client/lib/connector-use";
import { sameServer } from "@agenteschat/client/lib/custom-tools";
import { cancelledReturn, knownErrorText, oauthReturnText } from "@agenteschat/client/lib/errors";
import { can } from "@agenteschat/client/lib/permissions";
import { headerRefusal } from "@agenteschat/client/lib/request-headers";
import { connectorName } from "@agenteschat/client/lib/scopes";
import { useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useOrg } from "@/providers/org";
import { useToast } from "@/ui";
import { router } from "@/ui/navigation";
import { useMyZone } from "../routines/hooks";
import { useDirectory, useMeId, useOrgId } from "../shared/hooks";
import { errorHaptic, successHaptic } from "../shared/parts";
import { openComputerHandoff } from "./ComputerHandoff";
import { useConnectHere } from "./connect-here";
import { useInstallGitHubAppHere } from "./GitHubApp";
import {
  APP_RETURN_URL,
  authAnswerOf,
  type ConnectTarget,
  connectedDetail,
  connectsAsOwn,
  connectsByAddress,
  connectWay,
  doneFinishing,
  markFinishing,
  stateOf,
} from "./logic";
import { connectorsHref } from "./nav";

/**
 * Connecting on the phone asks nothing it can assume (ADR 0016 addendum of 2026-12-10): who it is for (the team for
 * who manages connectors, else the person's own), what is sensitive asking first (the server's
 * defaults), its name the service's, and the app's routine (ADR 0242) on with its suggested agent and time. "Conectar"
 * goes straight to the service's page (or the agentes.chat GitHub app, ADR 0156); a screen comes first only for what
 * must be typed (a key, an address) or said (X's consent). Back from it, one notice says it connected, with "Ajustar"
 * to the connection's screen, where each default changes.
 */

/** A connection's own screen (from its row, its notice's "Ajustar", its service's page). */
export const openConnection = (id: string) => router.push(connectorsHref(`/${encodeURIComponent(id)}`) as never);

/** "Quem usa" of a connection, pushed over its screen. */
export const openWho = (id: string) => router.push(connectorsHref("/who", { id }) as never);

/** "Pick agents" of a connection, pushed over its "Who uses it"; `fresh`: connecting's last step. */
export const openWhoPick = (id: string, fresh = false) =>
  router.push(connectorsHref("/who-pick", { id, fresh: fresh ? "1" : undefined }) as never);

/** "Conectar pelo endereço": `url`, an address already typed (the search's, a card's). */
export const openAddress = (opts: { url?: string | undefined; personal?: boolean; codingApp?: CodingProvider } = {}) =>
  router.push(
    connectorsHref("/address", {
      url: opts.url || undefined,
      personal: opts.personal ? "1" : undefined,
      codingApp: opts.codingApp,
    }) as never,
  );

/** What a server answered when it needs a key: why (`not_approved`: only apps it approved), in its own words. */
export type NeedsKey = Extract<CustomConnectStart, { status: "needs_key" }>;

/**
 * The screen that asks what connecting can't assume (`ConnectFormScreen`): a key, X's consent, the workspace's own
 * OAuth app. `needs`: a server that answered it needs a key; `problem`: what went wrong on the way, said on top;
 * `advanced`: opened on what is otherwise assumed (for whom, how to sign in), from the service's page.
 */
export function openConnectForm(target: ConnectTarget, extra: FormExtra = {}) {
  router.push(connectorsHref("/connect", connectFormParams(target, extra)) as never);
}

type FormExtra = { needs?: NeedsKey | undefined; problem?: string | undefined; advanced?: boolean };

/** What the connect form's screen reads from its address (`ConnectFormParams`). */
export function connectFormParams(target: ConnectTarget, extra: FormExtra = {}): Record<string, string | undefined> {
  return {
    def: target.def?.id,
    initialAgentIds: target.initialAgentIds?.join(","),
    packagePath: target.packagePath,
    mcpUrl: target.mcpUrl,
    id: target.item?.id,
    mode: target.mode,
    account: target.account ? "1" : undefined,
    personal: target.personal ? "1" : undefined,
    why: extra.needs ? (extra.needs.reason ?? "key") : undefined,
    detail: extra.needs?.detail,
    cimd: extra.needs?.cimdUnreachable ? "unreachable" : undefined,
    problem: extra.problem,
    advanced: extra.advanced ? "1" : undefined,
  };
}

/** How a connect a screen asked for ended, so that screen says what went wrong, or what it still needs, in place. */
export type ConnectEnd =
  | { kind: "done" }
  /** The page was closed, or GitHub's owner was asked to install (its notice said so): nothing to say. */
  | { kind: "closed" }
  | { kind: "needsKey"; needs: NeedsKey }
  | { kind: "failed"; error: unknown; text: string };

/** Where a connect lands: a new sign-in for `item` that came back as another connection replaces its screen. */
interface Landing {
  /** A package defines its own routines. The Lodi card shows progress as each app connects. */
  fromPackage?: boolean;
  packagePath?: string | undefined;
  item?: ConnectedItem | undefined;
  /** The screen to follow it to; the connection's own screen replaces itself by default. */
  onMoved?: ((id: string) => void) | undefined;
  /** GitHub's organizations we reached before a new sign-in: the notice says what changed. */
  orgsBefore?: readonly string[] | null | undefined;
}

/**
 * The app's routine for a connection just made (ADR 0242), with what connecting assumes: its suggested agent and its
 * template's first time, on, its first run at once. Not again when one of mine has its name already. Null when it
 * brings none, nobody may run it, or making it failed (connecting still worked: its notice says that).
 */
export function useStartConnectRoutine() {
  const { t } = useTranslation();
  const api = useApi();
  const qc = useQueryClient();
  const orgId = useOrgId();
  const timezone = useMyZone();
  const dir = useDirectory();
  // In the first run (ADR 0264): made for its agent, its first run left for the first delivery.
  const here = useConnectHere();
  // Read when the sign-in comes back, seconds after the press: the agents as they are by then.
  const agents = useRef(dir.agents);
  agents.current = dir.agents;
  return async (
    item: ConnectedItem,
    /** The agents that use it, picked on connecting's last step: the routine goes to one of them. */
    using?: readonly string[],
  ): Promise<{ agent: string; agentId: string; name: string; later: boolean } | null> => {
    const routine = connectRoutineOf(item.def?.id);
    if (!routine) return null;
    try {
      const mine = await qc.fetchQuery(routinesQuery(api, orgId));
      if (connectRoutineMade(t, routine, mine)) return null;
      const may = connectRoutineAgents(using ? agents.current.filter((a) => using.includes(a.id)) : agents.current);
      const agent = may.find((a) => a.id === here.agentId) ?? suggestedAgent(may);
      const later = here.firstRunLater === true;
      const rule = connectRoutineRules(routine)[0];
      if (!agent || !rule) return null;
      const made = await api.routines.create(
        orgId,
        connectRoutineInput(t, routine, { agentId: agent.id, rule, timezone, today: todayYmd() }),
      );
      // Its first run now: the person sees the agent work on what they just connected.
      if (!later) await api.routines.runNow(orgId, made.id).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: keys.routines(orgId) });
      return { agent: agent.name, agentId: agent.id, name: made.name, later };
    } catch {
      return null;
    }
  };
}

/** The connection just made, as the lists read again on the way back have it: the account's own name, its tools. */
function useJustConnected() {
  const qc = useQueryClient();
  const orgId = useOrgId();
  const catalog = useCatalog();
  return (id: string) =>
    connectedItems(
      qc.getQueryData<Connection[]>(keys.connections(orgId)) ?? [],
      qc.getQueryData<CustomServer[]>(keys.customServers(orgId)) ?? [],
      catalog.data?.connectors ?? [],
    ).find((i) => i.id === id);
}

/** Who uses a connection, as connecting's last step left it: the agents that have it, of how many could. */
export interface Chosen {
  agents: readonly Pick<Agent, "id" | "name">[];
  total: number;
}

/**
 * A new account's notice: the app's routine starts (with one of the agents that use it, when connecting asked), then
 * it says it connected and who uses it, with "Ajustar" to its screen.
 */
export function useSayConnected() {
  const { t } = useTranslation();
  const toast = useToast();
  const startRoutine = useStartConnectRoutine();
  const justConnected = useJustConnected();
  // The first run stays where it is: no "Ajustar" away from it.
  const stays = useConnectHere().firstRunLater === true;
  return async (id: string, landing: Landing = {}, chosen: Chosen | null = null) => {
    const now = justConnected(id);
    const routine =
      now && !landing.fromPackage
        ? await startRoutine(
            now,
            chosen?.agents.map((a) => a.id),
          )
        : null;
    const who = chosen ? whoCanUseText(t, { names: chosen.agents.map((a) => a.name), total: chosen.total }) : undefined;
    toast({
      title: t("mobile.connectors.connectedTitle", { name: now ? itemName(t, now) : "" }),
      ...(now ? { subtitle: connectedDetail(t, now, routine, who, chosen?.agents.length === 0) } : {}),
      ...(routine ? { agentId: routine.agentId } : {}),
      ...(stays ? {} : { action: { label: t("connectorUse.adjust"), onPress: () => openConnection(id) } }),
    });
  };
}

/**
 * The end of a connect, said once. A new account the person may give agents asks who uses it first (`fresh` on "Pick
 * agents", none checked), whose leaving says the rest; any other new account starts
 * the app's routine, then its notice says it connected and what that means, with "Ajustar" to its screen. A new
 * sign-in, or the same account again, says which (and, for GitHub, what changed in the organizations it reaches); one
 * that came back as another connection takes its screen.
 */
export function useAnnounceConnected() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const api = useApi();
  const toast = useToast();
  const qc = useQueryClient();
  const orgId = useOrgId();
  const me = useMeId() ?? "";
  const here = useConnectHere();
  const justConnected = useJustConnected();
  const say = useSayConnected();
  return async (id: string, outcome: ConnectOutcome, landing: Landing = {}) => {
    successHaptic();
    const now = justConnected(id);
    if (outcome === "connected") {
      const asks =
        now &&
        !landing.fromPackage &&
        !here.firstRunLater &&
        !here.agentId &&
        connectionActs(now, me, can(org, "manage_connectors")).giveToAgents;
      // Pushed once the screen that connected has gone back (it does so as this returns): over where it lands.
      if (asks) setTimeout(() => openWhoPick(id, true), 0);
      else await say(id, landing);
      return;
    }
    const said = now ? outcomeText(t, outcome, now) : t("mobile.connectors.connectedDone");
    const before = landing.orgsBefore;
    const orgsNow = before
      ? await qc
          .fetchQuery({ queryKey: keys.githubAccess(orgId), queryFn: () => api.githubApp.access(orgId), staleTime: 0 })
          .then((access) => access.orgs ?? null)
          .catch(() => null)
      : null;
    toast({
      title: before && orgsNow ? t("common.joinSentences", { a: said, b: orgAccessChange(t, before, orgsNow) }) : said,
    });
    // A catalog connector's new sign-in is a new connection: the screen that showed the old one follows it.
    if (landing.item && id !== landing.item.id) {
      if (landing.onMoved) landing.onMoved(id);
      else router.replace(connectorsHref(`/${encodeURIComponent(id)}`) as never);
    }
  };
}

/**
 * The ways in, each ending in the notice (`useAnnounceConnected`) or in what the screen that asked has to say: the
 * service's page in the browser (back to the app with what it sent, finished with the app's session), a key, a server
 * by its address (its page, a key, or its request headers, ADR 0186), the agentes.chat GitHub app.
 */
export function useConnectActions() {
  const { t } = useTranslation();
  const orgId = useOrgId();
  const start = useStartOAuth(orgId);
  const startMeetingGoogle = useStartMeetingGoogle();
  const complete = useCompleteOAuth(orgId);
  const withKey = useConnectWithKey(orgId);
  const { connect } = useCustomServerAction(orgId);
  const installer = useInstallGitHubAppHere();
  const announce = useAnnounceConnected();
  // The first run connects for its one agent, which nothing asks about later.
  const { agentId } = useConnectHere();
  const forHere = agentId ? { initialAgentIds: [agentId] } : {};
  const failed = (error: unknown): ConnectEnd => ({
    kind: "failed",
    error,
    text: knownErrorText(t, error) ?? t("mobile.connectors.failed"),
  });

  /** The browser round trip: open, wait for the answer, finish with the app's session. */
  const signInWith = async (authorizeUrl: string, name: string, landing: Landing): Promise<ConnectEnd> => {
    const state = stateOf(authorizeUrl);
    if (state) markFinishing(state);
    try {
      const result = await WebBrowser.openAuthSessionAsync(authorizeUrl, APP_RETURN_URL);
      if (result.type !== "success") return { kind: "closed" };
      const answer = authAnswerOf(result.url);
      if (!answer) return failed(null);
      if (answer.kind === "error") {
        // Cancelled at the provider: as if the browser sheet were closed.
        if (cancelledReturn(answer.error)) return { kind: "closed" };
        // A connector's own refusal (Composio's unfinished sign-in) comes as its full code.
        const own = answer.error.startsWith("connector.") ? oauthReturnText(t, answer.error) : null;
        return { kind: "failed", error: null, text: own ?? t("mobile.connectors.refused", { name }) };
      }
      const done = await complete.mutateAsync({ state: answer.state, code: answer.code });
      if (done.connectionId) await announce(done.connectionId, done.outcome ?? "connected", landing);
      return { kind: "done" };
    } catch (error) {
      return failed(error);
    } finally {
      if (state) doneFinishing(state);
    }
  };

  /**
   * A sign-in through the computer (ADR 0299): no app on the phone can catch its return, so a screen hands it to one
   * of the person's computers.
   */
  const handOff = (
    begun: OAuthStart,
    name: string,
    to: { service?: string | undefined; address?: string | undefined; packagePath?: string | undefined },
    restart: () => Promise<ConnectEnd>,
  ): ConnectEnd | null => {
    if (begun.via !== "computer" || !begun.pendingId) return null;
    openComputerHandoff({
      authorizeUrl: begun.authorizeUrl,
      pendingId: begun.pendingId,
      name,
      ...(to.service ? { service: to.service } : {}),
      ...(to.address ? { address: to.address } : {}),
      ...(to.packagePath ? { packagePath: to.packagePath } : {}),
      restart,
    });
    return { kind: "closed" };
  };

  /** Google's page for the account Lodi knows them by in meetings (ADR 0298): no connection comes of it. */
  const meetingGoogle = async (): Promise<ConnectEnd> => {
    try {
      const { authorizeUrl } = await startMeetingGoogle.mutateAsync({ orgId, returnTo: APP_OAUTH_RETURN });
      return await signInWith(authorizeUrl, "Google", {});
    } catch (error) {
      return failed(error);
    }
  };

  /** A catalog service's own sign-in page (ours, the vendor's or Composio's). */
  const signIn = async (def: ConnectorDef, own: boolean, landing: Landing = {}): Promise<ConnectEnd> => {
    try {
      const begun = await start.mutateAsync({
        connector: def.id,
        returnTo: APP_OAUTH_RETURN,
        ...(own ? { personal: true } : {}),
        ...forHere,
      });
      const name = connectorName(t, def);
      const again = () => signIn(def, own, landing);
      return handOff(begun, name, { service: def.id }, again) ?? (await signInWith(begun.authorizeUrl, name, landing));
    } catch (error) {
      return failed(error);
    }
  };

  /** A catalog service with a key (a git host's at its own address too). One account each: again is a new sign-in. */
  const signInWithKey = async (
    input: { def: ConnectorDef; apiKey: string; serverUrl?: string | undefined; own: boolean; again: boolean },
    landing: Landing = {},
  ): Promise<ConnectEnd> => {
    try {
      const conn = await withKey.mutateAsync({
        connector: input.def.id,
        apiKey: input.apiKey,
        ...(input.serverUrl ? { serverUrl: input.serverUrl } : {}),
        ...(input.own ? { personal: true } : {}),
        ...forHere,
      });
      await announce(conn.id, input.again ? "reconnected" : "connected", landing);
      return { kind: "done" };
    } catch (error) {
      return failed(error);
    }
  };

  /**
   * A server by its address: its page when it has one, else the key or the headers sent with it; a server that needs
   * a key it wasn't given says so (`needsKey`). `name`: what a refusal calls it.
   */
  const byAddress = async (
    input: {
      serverUrl: string;
      name: string;
      label?: string | undefined;
      apiKey?: string | undefined;
      connectionId?: string | undefined;
      headers?: RequestHeader[] | undefined;
      initialAgentIds?: string[] | undefined;
      own: boolean;
      /** The catalog entry it is, for the link that opens it on a computer. */
      service?: string | undefined;
      /** A one-click server typed at an address of one's own: its catalog id, kept on the connection. */
      preset?: string | undefined;
    },
    landing: Landing = {},
  ): Promise<ConnectEnd> => {
    try {
      const res = await connect.mutateAsync({
        serverUrl: input.serverUrl,
        returnTo: APP_OAUTH_RETURN,
        ...(input.apiKey ? { apiKey: input.apiKey } : {}),
        ...(input.label ? { label: input.label } : {}),
        ...(input.connectionId ? { connectionId: input.connectionId } : {}),
        ...(input.headers ? { headers: input.headers } : {}),
        ...(input.initialAgentIds ? { initialAgentIds: input.initialAgentIds } : input.connectionId ? {} : forHere),
        ...(input.own ? { personal: true } : {}),
        ...(input.preset ? { preset: input.preset } : {}),
      });
      if (res.status === "oauth") {
        const to = input.initialAgentIds
          ? { packagePath: landing.packagePath }
          : { service: input.service, address: input.serverUrl };
        const again = () => byAddress(input, landing);
        return handOff(res, input.name, to, again) ?? (await signInWith(res.authorizeUrl, input.name, landing));
      }
      if (res.status === "needs_key") return { kind: "needsKey", needs: res };
      await announce(res.server.id, res.outcome ?? "connected", landing);
      return { kind: "done" };
    } catch (error) {
      return failed(error);
    }
  };

  /** The agentes.chat GitHub app, installed on GitHub's page (its notice is the installer's own). */
  const installApp = async (): Promise<ConnectEnd> => {
    const done = await installer.run(forHere.initialAgentIds);
    if (done.connectionId) await announce(done.connectionId, "connected");
    if (done.installed) return { kind: "done" };
    return done.error ? { kind: "failed", error: null, text: done.error } : { kind: "closed" };
  };

  const busy = start.isPending || complete.isPending || withKey.isPending || connect.isPending || installer.busy;
  return { busy, signIn, signInWithKey, byAddress, installApp, meetingGoogle };
}

/**
 * "Conectar" and "Reconectar" where nothing is typed: straight to the service's page (or the GitHub app), or to the
 * screen that asks what must be typed (`openConnectForm`) when the service or the server needs it. A failure is said
 * in a notice; one about the request headers opens that screen, where they are.
 */
export function useConnectNow() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const orgId = useOrgId();
  const actions = useConnectActions();
  const admin = can(org, "manage_connectors");
  const here = useConnectHere();
  const openForm = (target: ConnectTarget, extra: FormExtra = {}) =>
    here.openForm ? here.openForm(connectFormParams(target, extra)) : openConnectForm(target, extra);
  const say = (text: string) => {
    errorHaptic();
    toast({ title: text, icon: "x" });
  };
  const run = async (target: ConnectTarget, onMoved?: (id: string) => void) => {
    const { def, item, mode } = target;
    // Whether this server can install the app for the team: read before choosing, once.
    const appInstallable =
      def?.id === "github"
        ? await qc
            .fetchQuery({ queryKey: keys.githubApp(orgId), queryFn: () => api.githubApp.info(orgId) })
            .then((info) => info.installable === true)
            .catch(() => false)
        : false;
    const way = connectWay(target, admin, appInstallable);
    if (way === "form") return openForm(target);
    const own = connectsAsOwn(target, admin);
    // A new sign-in for GitHub's account: the organizations it reaches now, to say what changed once it is back.
    const githubOrgs = mode === "reconnect" && def?.id === "github" && !item?.viaComposio && !item?.viaGithubApp;
    const orgsBefore = githubOrgs
      ? await qc
          .fetchQuery({ queryKey: keys.githubAccess(orgId), queryFn: () => api.githubApp.access(orgId) })
          .then((access) => access.orgs ?? null)
          .catch(() => null)
      : null;
    const landing: Landing = { item, onMoved, orgsBefore };
    let end: ConnectEnd;
    if (way === "app") end = await actions.installApp();
    else if (connectsByAddress(target)) {
      const serverUrl = item?.server?.serverUrl ?? def?.serverUrl ?? "";
      // The service's name: the server names another account after it ("Stripe 2"). A catalog entry's goes in
      // English, so each viewer reads a name nobody changed in their own language.
      const accounts = qc.getQueryData<CustomServer[]>(keys.customServers(orgId)) ?? [];
      const first = item?.server ? accounts.find((s) => sameServer(s.serverUrl, serverUrl)) : undefined;
      end = await actions.byAddress(
        {
          serverUrl,
          name: def ? connectorName(t, def) : item ? itemName(t, item) : serverUrl,
          label: def ? def.label : first?.label || item?.label,
          connectionId: mode === "reconnect" && item?.custom ? item.id : undefined,
          own,
          service: def?.id,
          preset: item?.server?.preset,
        },
        landing,
      );
    } else if (def) end = await actions.signIn(def, own, landing);
    else return;
    if (end.kind === "needsKey") return openForm(target, { needs: end.needs });
    if (end.kind !== "failed") return;
    // The headers it sends were refused: the screen where they are, saying why.
    if (headerRefusal(end.error)) return openForm(target, { problem: end.text });
    say(end.text);
  };
  return { run, busy: actions.busy };
}
