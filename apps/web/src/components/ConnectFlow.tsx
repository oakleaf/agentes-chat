import type {
  Agent,
  CodingProvider,
  ConnectOutcome,
  ConnectorDef,
  CustomConnectStart,
  OAuthStart,
  RequestHeader,
} from "@agenteschat/client";
import {
  codingApps,
  useAgents,
  useCatalog,
  useConnections,
  useConnectWithKey,
  useCustomServerAction,
  useCustomServers,
  useGitHubApp,
  useGithubAccess,
  useInstallGitHubApp,
  useOwnOAuthClient,
  useStartOAuth,
} from "@agenteschat/client";
import { managesAgent } from "@agenteschat/client/lib/audience";
import { brandLook } from "@agenteschat/client/lib/brand-look";
import { codingStoreBrand } from "@agenteschat/client/lib/coding-store";
import { composioConnectText } from "@agenteschat/client/lib/composio";
import {
  accountUnchecked,
  type ConnectedItem,
  connectedItems,
  connectedSummary,
  connectionActs,
  connectionReplaced,
  fromConnection,
  fromServer,
  itemName,
  orgAccessChange,
  outcomeText,
  personalAllowed,
  replacesText,
} from "@agenteschat/client/lib/connected";
import { MCP_ICON, MCP_MARK, signInUnreachable, whoCanUseText } from "@agenteschat/client/lib/connector-use";
import {
  isGitHostAddress,
  isServerUrl,
  KEY_GUIDES,
  type KeyGuideId,
  keyGuideOf,
  keyPageOf,
  ownServerUrl,
  sameServer,
} from "@agenteschat/client/lib/custom-tools";
import { errorCode, errorText } from "@agenteschat/client/lib/errors";
import { useHeldWhile } from "@agenteschat/client/lib/hold";
import { ownerScopeOf } from "@agenteschat/client/lib/owner-split";
import { can } from "@agenteschat/client/lib/permissions";
import {
  BLANK_HEADER,
  connectsWithoutKey,
  HEADER_NAME_EXAMPLE,
  type HeaderRefused,
  type HeaderRow,
  headerRefused,
  headersToSend,
  MAX_HEADER_NAME,
  MAX_REQUEST_HEADERS,
  savedHeadersLine,
  savedHeadersUnreadable,
} from "@agenteschat/client/lib/request-headers";
import { connectorBrand, connectorDescription, connectorName } from "@agenteschat/client/lib/scopes";
import { siteHost } from "@agenteschat/client/lib/secret-requests";
import { modeKey } from "@agenteschat/client/lib/workspace-mode";
import {
  Alert,
  Button,
  Chip,
  CloseButton,
  codeAndBold,
  Dialog,
  DialogBody,
  DialogFooter,
  Disclosure,
  Field,
  HintLine,
  Icon,
  Input,
  Locked,
  OptionList,
  Segmented,
  Skeleton,
} from "@agenteschat/ui";
import { useRouterState } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { brandCover } from "@/components/BrandArt";
import { asksWho, ConnectedWho, ConnectorDialog, connectionLook, HeaderNames } from "@/components/ConnectorDialog";
import { ConnectorIcon } from "@/components/ConnectorIcon";
import { offerTaken, useRoutineOffer, useStartRoutine } from "@/components/ConnectRoutine";
import { useConnectHere } from "@/components/connect-here";
import { FlowTitle } from "@/components/FlowTitle";
import { ErrorState, useStepText } from "@/components/Loading";
import { CommandBlock } from "@/components/machine-bits";
import { useOrg } from "@/components/org-context";
import { KindTag } from "@/components/plugins/plugin-store";
import { ViaComputer } from "@/components/ViaComputer";
import { useDirectory } from "@/hooks/useDirectory";
import { Trans } from "@/i18n/Trans";
import { inDesktopApp, oauthReturnPath } from "@/lib/desktop";
import { forgetGithubOrgs, keepGithubOrgs, readGithubOrgs } from "@/lib/github-orgs";
import { inlineWords } from "@/lib/markdown";
import { navigateAway } from "@/lib/navigate";
import { keepGiveTo, rememberSignIn, takeGiveTo, takeUnfinishedSignIn } from "@/lib/relay-retry";
import { useToast } from "@/lib/toast";
import "./connectors.css";

/** A workspace-only MCP integration can supply its name and directions for finding the server URL. */
type TeamServer = { name: string; help: string; mark: CodingProvider };

/** A coding connection is shared with the team whether opened from the store or an agent. */
export function codingConnectFlow(t: TFunction, provider: CodingProvider): FlowState {
  const app = codingApps[provider];
  if (app.target !== "mcp") throw new Error("This coding app uses a paired computer");
  return {
    step: 0,
    def: null,
    teamServer: {
      mark: provider,
      name: app.label,
      help: [t(app.setup), t(app.access)].join(" "),
    },
  };
}

/**
 * Connecting a service asks nothing (ADR 0016 addendum of 2026-12-10): the app takes the common case and goes straight
 * to the service's page. The team's when the person manages connectors, else their own; signed in on the service's
 * page; the agents picked before use it (`giveTo`), sensitive actions ask; the app's routine on. Back
 * from there, a team connection nobody picked agents for asks who uses it, none checked; then one notice says it connected and who uses it, with "Ajustar", which opens the
 * connection's dialog, where each of those is changed.
 */
export type FlowState =
  /**
   * Connecting: a catalog entry, or `null` for any MCP server by address. `add`: another account of `item`'s server
   * (an MCP server takes several); `reconnect`: a new sign-in for `item`, whose name, tools and agents stay. `url`: the
   * address already typed in (an agent's card). `account`: GitHub's sign-in alone, without the agentes.chat app first.
   * `personal`: a connection of the person's own (who may not add the team's always connects their own). `dialog`: the
   * form, not straight to the service's page (the store's "Configurações avançadas"; GitHub's organizations after a
   * new sign-in). `viaComputer`: its sign-in comes back through the desktop app (ADR 0299), asked after the server
   * refused our return address.
   */
  | {
      step: 0;
      def: ConnectorDef | null;
      mode?: "add" | "reconnect";
      item?: ConnectedItem;
      url?: string;
      account?: boolean;
      personal?: boolean;
      teamServer?: TeamServer;
      /** The agents picked before connecting; with none picked, its last step asks. */
      giveTo?: string[];
      /** A package requires a separate personal sign-in for the agents named on its card. */
      initialAgentIds?: string[];
      dialog?: boolean;
      viaComputer?: boolean;
    }
  /** Connected: who uses it (a team connection), then a notice says it (with "Ajustar") and the app's routine starts. */
  | { step: "done"; item: ConnectedItem; giveTo?: string[] }
  /** A connection's dialog (`page`: who uses it, or what they can do). */
  | { step: "open"; item: ConnectedItem; page?: "who" | "tools" };

/** Back from OAuth the app lands here; the server adds `?connected=…`. In the desktop app, through its window. */
const returnPath = (orgId: string) => oauthReturnPath(`/org/${orgId}/settings/connectors`);

export function ConnectFlow({
  flow,
  onChange,
  onClose,
  returnTo,
}: {
  flow: FlowState | null;
  onChange: (flow: FlowState) => void;
  onClose: () => void;
  /** Where signing in elsewhere comes back to (a path on the site); Conectores by default. */
  returnTo?: string;
}) {
  // Each flow its own: picking the same service again (the desktop app stays while its browser signs in) starts anew.
  const seq = useRef({ flow, n: 0 });
  if (seq.current.flow !== flow) seq.current = { flow, n: seq.current.n + 1 };
  useSignInLeftOffer(onChange);
  if (!flow) return null;
  if (flow.step === "done")
    return (
      <Finish
        key={flow.item.id}
        item={flow.item}
        giveTo={flow.giveTo}
        onAdjust={() => onChange({ step: "open", item: flow.item })}
        onClose={onClose}
      />
    );
  if (flow.step === "open")
    return (
      <ConnectorDialog
        key={flow.item.id}
        item={flow.item}
        page={flow.page}
        onClose={onClose}
        onReconnect={(item) => onChange({ step: 0, def: item.def, mode: "reconnect", item })}
        onAddAccount={(item) => onChange({ step: 0, def: item.def, mode: "add", item })}
      />
    );
  return (
    <ConnectStep
      key={seq.current.n}
      def={flow.def}
      returnTo={returnTo}
      mode={flow.mode}
      item={flow.item}
      initialUrl={flow.url}
      teamServer={flow.teamServer}
      initialAgentIds={flow.initialAgentIds}
      giveTo={flow.giveTo}
      accountOnly={flow.account === true}
      startPersonal={flow.personal}
      form={flow.dialog === true}
      viaComputer={flow.viaComputer === true}
      onConnected={(item) => (flow.initialAgentIds ? onClose() : onChange({ step: "done", item, giveTo: flow.giveTo }))}
      onClose={onClose}
    />
  );
}

/**
 * How connecting ends: a connection the person may give agents asks who uses it first (`ConnectedWho`), none checked;
 * then the notice. The onboarding's agent step connects for its one agent and asks nothing, and neither does an app
 * whose agents were picked before connecting (`giveTo`).
 */
function Finish({
  item,
  giveTo,
  onAdjust,
  onClose,
}: {
  item: ConnectedItem;
  giveTo?: string[];
  onAdjust: () => void;
  onClose: () => void;
}) {
  const { org, me } = useOrg();
  const agents = useAgents(org.id);
  const here = useConnectHere();
  const [chosen, setChosen] = useState<{ agents: Agent[]; total: number } | null | undefined>(
    here.firstRunLater || !asksWho(item, me.user.id, can(org, "manage_connectors")) ? null : undefined,
  );
  const picked = giveTo ?? (here.agentId ? [here.agentId] : null);
  if (picked) {
    if (agents.isPending) return null;
    // A connection of the person's own goes on for their own agents alone.
    // The team's for the ones they manage: the server gives it to no other.
    const list = (agents.data ?? []).filter((a) =>
      item.ownerUserId ? a.ownerUserId === item.ownerUserId : managesAgent(a),
    );
    const given = { agents: list.filter((a) => picked.includes(a.id)), total: list.length };
    return <Connected item={item} chosen={given} onAdjust={onAdjust} onClose={onClose} />;
  }
  if (chosen === undefined) return <ConnectedWho item={item} onDone={setChosen} />;
  return <Connected item={item} chosen={chosen} onAdjust={onAdjust} onClose={onClose} />;
}

/**
 * How connecting ends, with no dialog: the app's routine (ADR 0242) starts with its suggested agent and time, then one
 * notice says it connected, who can use it (or who started the routine) and "Ajustar". It waits only for the routine's
 * line to load: before that it couldn't tell whether there is one.
 */
function Connected({
  item,
  chosen,
  onAdjust,
  onClose,
}: {
  item: ConnectedItem;
  /** Who uses it, picked on connecting's last step; `null` when it asked nothing. */
  chosen: { agents: Agent[]; total: number } | null;
  onAdjust: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const agents = useAgents(org.id);
  // The routine goes to an agent that can use what it reads.
  const offer = useRoutineOffer(item.def?.id, chosen?.agents ?? agents.data, agents.isPending);
  const start = useStartRoutine();
  // The onboarding's agent step makes it without a run: its first delivery is its first run (ADR 0264).
  const later = useConnectHere().firstRunLater === true;
  const said = useRef(false);
  const end = useRef(() => {});
  end.current = () => {
    const name = itemName(t, item);
    // Who uses it, as its last step left it, leads the line.
    const who = chosen ? whoCanUseText(t, { names: chosen.agents.map((a) => a.name), total: chosen.total }) : null;
    const plain = item.toolsError
      ? t("connectors.noToolsNow")
      : item.ownerUserId
        ? // Their own agents alone may get it: with none of them picked, nobody has it.
          t(chosen?.agents.length === 0 ? "connectFlow.done.nobody" : "connectors.personal.done")
        : connectedSummary(t, item, who ?? undefined);
    const say = (detail: string) =>
      toast.show(
        t("connectors.connectedToast", { name }),
        "success",
        { label: t("connectorUse.adjust"), run: onAdjust },
        detail,
      );
    const agent = offer.agent;
    if (offerTaken(offer) && agent)
      void start(offer, undefined, true).then((made) => {
        if (!made) return say(plain);
        const started = later
          ? t("connectFlow.routine.created", { name: made.name })
          : t("connectorUse.routineStarted", { agent: agent.name, name: made.name });
        say(who ? t("common.joinSentences", { a: who, b: started }) : started);
      });
    else say(plain);
    onClose();
  };
  useEffect(() => {
    if (said.current || offer.loading) return;
    said.current = true;
    end.current();
  }, [offer.loading]);
  return null;
}

/**
 * Back from a server's own page without connecting (Back from its error page): it may have refused our return address,
 * so one notice offers to connect through the desktop app instead (ADR 0299). Once per sign-in left, also when the
 * browser shows the page again from its cache.
 */
function useSignInLeftOffer(onChange: (flow: FlowState) => void) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const toast = useToast();
  const catalog = useCatalog();
  const offer = useRef(() => {});
  offer.current = () => {
    const left = takeUnfinishedSignIn(window.location.search);
    if (!left) return;
    const access = left.packageAccess;
    if (access && (access.orgId !== org.id || access.userId !== me.user.id)) return;
    const def = catalog.data?.connectors.find((c) => c.id === left.defId) ?? null;
    toast.show(t("connectFlow.computer.retry", { name: left.name }), "neutral", {
      label: t("connectFlow.computer.retryAction"),
      run: () =>
        onChange({
          step: 0,
          def,
          url: access || !def || def.address ? left.serverUrl : undefined,
          viaComputer: true,
          ...(access ? { personal: true, initialAgentIds: access.agentIds } : {}),
          giveTo: left.giveTo,
        }),
    });
  };
  useEffect(() => {
    offer.current();
    const shown = (e: PageTransitionEvent) => {
      if (e.persisted) offer.current();
    };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);
}

type Way = "auto" | "key" | "own";

/**
 * Connecting one service. It goes straight to the service's page (OAuth, Composio's, the agentes.chat app on GitHub,
 * ADR 0156) with a notice that it is opening, unless something must be asked first: an address (a server by address),
 * a key (a service with no sign-in page, an account that signed in with one, or a server that answers it needs one),
 * X's consent, or the form was asked for (`form`). The form is then a dialog with the service's art: what has to be
 * filled in sight, the rest under "Configurações avançadas": the name, for whom (who manages connectors), how to sign
 * in (the page, a key, the workspace's own OAuth app) and the request headers a server by address takes (ADR 0186).
 * A new account goes on to `onConnected`; a new sign-in for an account, or the same account again, ends with a notice
 * saying which.
 */
function ConnectStep({
  def,
  returnTo,
  mode,
  item,
  initialUrl,
  teamServer,
  initialAgentIds,
  giveTo,
  accountOnly,
  startPersonal,
  form,
  viaComputer,
  onConnected,
  onClose,
}: {
  def: ConnectorDef | null;
  returnTo?: string;
  mode?: "add" | "reconnect";
  item?: ConnectedItem;
  initialUrl?: string;
  teamServer?: TeamServer;
  initialAgentIds?: string[];
  giveTo?: string[];
  accountOnly?: boolean;
  startPersonal?: boolean;
  form: boolean;
  viaComputer: boolean;
  onConnected: (item: ConnectedItem) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const toast = useToast();
  const admin = can(org, "manage_connectors");
  const directory = useDirectory(org.id);
  const members = directory.members.length;
  const [scope, setScope] = useState<"personal" | "team">((startPersonal ?? !admin) ? "personal" : "team");
  const catalog = useCatalog();
  // The lists Conectores reads (others' rows for who manages connectors): already in hand, and `sameOwner` skips them.
  const connections = useConnections(org.id, true, { others: admin });
  const servers = useCustomServers(org.id, true, { others: admin });
  const { connect } = useCustomServerAction(org.id);
  const withKey = useConnectWithKey(org.id);
  const oauth = useStartOAuth(org.id);
  const githubApp = useGitHubApp(org.id);
  const installApp = useInstallGitHubApp(org.id);
  const [how, setHow] = useState<"app" | "account">("app");
  const [url, setUrl] = useState(initialUrl ?? "");
  const [label, setLabel] = useState(teamServer?.name ?? "");
  const [apiKey, setApiKey] = useState("");
  /** An address of one's own: a git host's, asked for with the key, or a one-click server's (`ownAddressOffered`). */
  const [address, setAddress] = useState((def && initialUrl) || "");
  // An account that signed in with a key signs in with one again.
  const [way, setWay] = useState<Way>(mode && item?.withKey ? "key" : "auto");
  const [advanced, setAdvanced] = useState(form);
  // Straight to the service's page until it answers with something to ask.
  const [shown, setShown] = useState(false);
  const [needsKey, setNeedsKey] = useState<Extract<CustomConnectStart, { status: "needs_key" }> | null>(null);
  const [touched, setTouched] = useState<"oauth" | "key" | null>(null);
  /**
   * Its vendor keeps services like agentes.chat out (`connector.closed_to_gateways`), or it signs in only and can't
   * reach this server (`signInUnreachable`): said here, nothing to try.
   */
  const [closed, setClosed] = useState<string | null>(null);
  /** Signing in through the desktop app (ADR 0299): asked for, or the sign-in that came back that way. */
  const [computer, setComputer] = useState(viaComputer);
  const [relay, setRelay] = useState<{ authorizeUrl: string; pendingId: string } | null>(null);
  /** The account a sign-in through the computer ended on, until the lists that have it are read. */
  const [landed, setLanded] = useState<{ id: string; outcome: ConnectOutcome } | null>(null);
  // Reconectar: the headers the account has, by name. They stay unless new ones are typed or "Remover" drops them.
  const savedHeaders = (mode === "reconnect" && item?.server?.headerNames) || [];
  const [headerRows, setHeaderRows] = useState<HeaderRow[]>(savedHeaders.length > 0 ? [] : [BLANK_HEADER]);
  const [dropSaved, setDropSaved] = useState(false);
  const [refused, setRefused] = useState<HeaderRefused | null>(null);
  // The saved headers couldn't be read: kept until the form closes, so nothing brings "they stay" back.
  const [unreadable, setUnreadable] = useState<HeaderRefused | null>(null);

  // An account of a server by address: its own address, whatever the catalog says.
  const fixed = item?.server?.serverUrl ?? (initialAgentIds ? initialUrl : undefined) ?? null;
  // A server by address (any, or a vendor's official one) or our catalog connector.
  const byAddress = fixed !== null || def === null || def.kind === "remote_mcp";
  const askUrl = fixed === null && def === null;
  const viaComposio = item ? item.viaComposio : def?.via === "composio";
  const canOAuth = byAddress || Boolean(def?.oauthConfigured && def.auth.includes("oauth"));
  // A one-click server the catalog lists without a key (Intercom on the Cloud) offers none, unless it answers that it
  // needs one; a service through Composio signs in there.
  // An account by address follows its catalog entry's rule too, so Reconectar doesn't bring the key back.
  const listed =
    fixed === null
      ? def
      : (catalog.data?.connectors.find((c) => c.kind === "remote_mcp" && sameServer(c.serverUrl, fixed)) ?? null);
  const canKey = !viaComposio && (listed === null || listed.auth.includes("api_key") || needsKey !== null);
  const canHeaders = byAddress && !viaComposio && (listed === null || savedHeaders.length > 0);
  // The workspace's own OAuth app, for a server that lets in only apps it approved: who manages connectors sets it.
  const ownOffered = admin && byAddress && !viaComposio;
  const headers = canHeaders ? headersToSend(headerRows, dropSaved) : undefined;
  const sendsHeaders = canHeaders && (headers ? headers.length > 0 : savedHeaders.length > 0);
  // The key is the way in: its field shows.
  const keyWay = canKey && (way === "key" || !canOAuth);
  // Headers alone connect, and an account's saved ones are removed with no key: with none typed, the button connects
  // with the headers (the key's would only ask for one).
  const keyed = keyWay && !(canHeaders && connectsWithoutKey(headers, savedHeaders) && apiKey.trim() === "");
  // A one-click server that also runs at an address of one's own (a self-hosted copy): typed under advanced settings.
  const ownAddressOffered = fixed === null && def?.kind === "remote_mcp" && def.address !== undefined && !viaComposio;
  const ownAddress = ownAddressOffered ? address.trim() : "";
  const ownUrl = ownAddress && def ? ownServerUrl(def.serverUrl, ownAddress) : null;
  const serverUrl = fixed ?? (def?.kind === "remote_mcp" ? (ownUrl ?? def.serverUrl) : url.trim());
  // The connection keeps the one-click server it is, so its tools are classed as that server's there too.
  const kept = ownUrl ? def?.id : item?.server?.preset;
  const ownPreset = kept ? { preset: kept } : {};
  const teamOnly = !!teamServer || !personalAllowed(def?.id ?? item?.def?.id);
  const personal =
    !!initialAgentIds || (mode ? Boolean(item?.ownerUserId) : !teamOnly && (scope === "personal" || !admin));
  // Only who may add the team's has a choice: anyone else's is their own.
  const forWhom = !initialAgentIds && !mode && !teamOnly && admin && members > 1;
  const here = useConnectHere().agentId;
  // A new sign-in keeps who has the connection.
  const agentsFor = initialAgentIds ?? giveTo ?? (here && !mode ? [here] : undefined);
  const mine = { ...(personal ? { personal: true } : {}), ...(agentsFor ? { initialAgentIds: agentsFor } : {}) };
  // The accounts this one joins or replaces: the person's own for a personal one, else the team's.
  const sameOwner = (owner: string | null | undefined) => (personal ? owner === me.user.id : !owner);
  // The app is the workspace's GitHub: a person's own account is always a sign-in.
  const appOffered =
    def?.id === "github" && !viaComposio && !mode && !accountOnly && !personal && githubApp.data?.installable === true;
  const viaApp = appOffered && how === "app";
  // Offered before an address is typed, so an admin sees the way exists. Read once its fields show with an https
  // address: asking takes a request to the server, about that address.
  const ownReady = !askUrl || isServerUrl(url);
  const own = useOwnOAuthClient(org.id, serverUrl, ownOffered && way === "own" && ownReady);
  // Its fields in sight, the dialog's main button saves the app and goes on to the sign-in.
  const ownForm = ownOffered && way === "own" && own.current.isSuccess;
  const busy = connect.isPending || withKey.isPending || oauth.isPending || installApp.isPending || own.save.isPending;
  const sent = busy || withKey.isSuccess || connect.data?.status === "connected";
  // As the server does: a server by address takes another account, a catalog connector a new sign-in.
  const accounts = useHeldWhile(
    (servers.data ?? []).filter((s) => sameServer(s.serverUrl, serverUrl) && sameOwner(s.ownerUserId)),
    sent,
  );
  const current = useHeldWhile(connectionReplaced(connections.data, def?.id, personal ? me.user.id : null), sent);
  const again = byAddress ? accounts.length > 0 : current !== null;
  const replacing = mode === "reconnect" || (!byAddress && again);
  const connectionId = mode === "reconnect" && item?.custom ? item.id : undefined;
  const unchecked = byAddress && accountUnchecked(accounts);
  const steps = useStepText(connect.isPending, [
    t("connectFlow.reaching"),
    t("connectFlow.listing"),
    t("connectFlow.almost"),
  ]);
  const githubOrgs = mode === "reconnect" && def?.id === "github" && !viaComposio && !item?.viaGithubApp;
  const access = useGithubAccess(org.id, githubOrgs);

  // What has to be asked before leaving for the service's page; anything else goes straight there.
  const asks =
    !!initialAgentIds || form || askUrl || def?.id === "x" || (!canOAuth && !appOffered) || (way === "key" && canKey);
  // What going straight needs read first: the catalog (its rules), the GitHub app (offered first), the organizations
  // GitHub reaches now (said again on the way back), the accounts by address (their names).
  const ready =
    !catalog.isPending &&
    (def?.id !== "github" || !githubApp.isPending) &&
    (!githubOrgs || !access.isPending) &&
    (!byAddress || !servers.isPending);
  const open = shown || (ready && asks);
  const straight = ready && !asks && !shown;
  // Once in sight it stays: changing how to sign in there doesn't send the person away.
  useEffect(() => {
    if (ready && asks) setShown(true);
  }, [ready, asks]);

  const urlError = touched && askUrl && !isServerUrl(url) ? t("connectors.serverUrlInvalid") : undefined;
  const ownAddressError = touched && ownAddress && !ownUrl ? t("connectors.serverUrlInvalid") : undefined;
  const keyError = touched === "key" && apiKey.trim().length < 8 ? t("connectors.apiKeyInvalid") : undefined;

  const done = (next: ConnectedItem, outcome: ConnectOutcome) => {
    // A new account ends in its notice with Ajustar; any other ending is a plain one.
    if (outcome === "connected") return onConnected(next);
    toast.show(outcomeText(t, outcome, next));
    onClose();
  };
  // Straight there, a notice says where the person is going (the desktop app stays while its browser opens). Not
  // closed after: a caller forgets where to come back to when its flow closes.
  const leave = (to: string) => {
    if (!open) toast.show(t("connectorUse.opening", { name: brand }), "neutral");
    keepGiveTo(def?.id, giveTo);
    navigateAway(to);
  };
  const landing = useRef(() => {});
  landing.current = () => {
    const next = connectedItems(connections.data ?? [], servers.data ?? [], catalog.data?.connectors ?? []).find(
      (i) => i.id === landed?.id,
    );
    if (next && landed && !initialAgentIds) return done(next, landed.outcome);
    toast.show(t("connectors.connectedToast", { name: brand || host }), "success");
    onClose();
  };
  const reading = connections.isFetching || servers.isFetching;
  useEffect(() => {
    if (landed && !reading) landing.current();
  }, [landed, reading]);
  /** The service's page: here, or through the desktop app, whose dialog then stays (`ViaComputer`). */
  const signIn = (start: OAuthStart, left?: { serverUrl: string; defId?: string }) => {
    if (start.via === "computer" && start.pendingId) {
      // Through the computer already, whoever chose it: "It didn't work" then ends at the other ways, not this one.
      setComputer(true);
      setRelay({ authorizeUrl: start.authorizeUrl, pendingId: start.pendingId });
      setShown(true);
      return;
    }
    // A server whose own page may refuse our return address: coming back unfinished offers the computer's way. Not
    // through Composio, whose own app signs in; nor in the desktop app's window, which stays where it is while the
    // browser signs in, so nothing comes back to it to offer.
    if (left && def?.via !== "composio" && !inDesktopApp())
      rememberSignIn({
        ...left,
        name: brand || host,
        ...(initialAgentIds ? { packageAccess: { orgId: org.id, userId: me.user.id, agentIds: initialAgentIds } } : {}),
        giveTo,
      });
    leave(start.authorizeUrl);
  };
  const byAddressResult = (result: Awaited<ReturnType<typeof connect.mutateAsync>>) => {
    if (result.status === "oauth") signIn(result, { serverUrl, ...(def ? { defId: def.id } : {}) });
    else if (result.status === "needs_key") {
      setShown(true);
      if (signInUnreachable(result, listed)) {
        setClosed(t("connectFlow.needsPublicUrl", { name: name ?? brand }));
        return;
      }
      setNeedsKey(result);
      // Refused for want of approval, an admin's own app is the way in; anyone else gets the key.
      if (result.reason === "not_approved" && ownOffered) {
        setWay("own");
        setAdvanced(true);
      } else setWay("key");
      // "Check their values": the headers it sent are in sight.
      if (sendsHeaders) setAdvanced(true);
      setTouched(null);
    } else done(fromServer(result.server, catalog.data?.connectors ?? []), result.outcome ?? "connected");
  };
  const failed = (error: unknown) => {
    const refusal = headerRefused(headerRows, headers, error);
    if (!refusal) {
      // In the open dialog it stays said where the ways to sign in were: none of them can work there.
      if (open && errorCode(error) === "connector.closed_to_gateways") {
        setClosed(errorText(t, error, i18n.language));
        return;
      }
      toast.show(errorText(t, error, i18n.language), "error");
      if (!open) onClose();
      return;
    }
    setShown(true);
    setAdvanced(true);
    // Its words stand where the saved names were said to stay. Nothing is removed for the person: connecting again
    // is refused again until they type the headers or choose Remover.
    // With no saved names in this form (its list is older than the account's headers) they have no line to stand in:
    // they show under the rows, as any refusal does.
    if (savedHeadersUnreadable(error) && savedHeaders.length > 0) setUnreadable(refusal);
    else setRefused(refusal);
  };
  // Straight there, a refusal (the global notice says it) leaves nothing open.
  const closeIfStraight = () => {
    if (!open) onClose();
  };
  // The service's name: the server names another account after it ("Stripe 2"). A catalog entry's goes in English,
  // so each viewer reads a name nobody changed in their own language.
  const name = (def ? def.label : fixed ? (accounts[0]?.label ?? item?.label) : label.trim()) || undefined;
  const back = returnTo ? oauthReturnPath(returnTo) : returnPath(org.id);
  const brand = def ? connectorBrand(def) : item ? itemName(t, item) : (name ?? "");
  const host = URL.canParse(serverUrl) ? new URL(serverUrl).hostname : serverUrl;

  const begin = (viaPc: boolean) => {
    setTouched("oauth");
    if ((askUrl && !isServerUrl(url)) || (ownAddress && !ownUrl)) return;
    if (githubOrgs && access.data?.orgs) keepGithubOrgs(access.data.orgs);
    const via = viaPc ? { viaComputer: true } : {};
    if (byAddress) {
      setRefused(null);
      connect.mutate(
        { serverUrl, label: name, returnTo: back, connectionId, headers, ...mine, ...via, ...ownPreset },
        { onSuccess: byAddressResult, onError: failed },
      );
    } else if (def) {
      oauth.mutate(
        { connector: def.id, returnTo: back, ...mine, ...via },
        { onSuccess: (start) => signIn(start), onError: closeIfStraight },
      );
    }
  };
  const startOAuth = () => begin(computer);
  /** Through the desktop app, asked for: the server refused our return address. */
  const throughComputer = () => {
    setComputer(true);
    setRelay(null);
    setNeedsKey(null);
    begin(true);
  };
  const startApp = () =>
    installApp.mutate(
      { returnTo: back, ...(agentsFor ? { initialAgentIds: agentsFor } : {}) },
      { onSuccess: leave, onError: closeIfStraight },
    );
  // Straight to the service's page, once.
  const went = useRef(false);
  const go = useRef(() => {});
  go.current = () => {
    if (viaApp) startApp();
    else startOAuth();
  };
  useEffect(() => {
    if (!straight || went.current) return;
    went.current = true;
    go.current();
  }, [straight]);

  // A git host's address goes with its key; a one-click server's own address is its `serverUrl`.
  const gitAddress = def?.kind === "catalog" ? def.address : undefined;
  const typedAddress = gitAddress ? address.trim() : "";
  const addressError =
    gitAddress && (typedAddress ? !isGitHostAddress(typedAddress) : gitAddress === "required")
      ? t("connectFlow.git.addressInvalid")
      : undefined;
  const submitKey = () => {
    setTouched("key");
    if ((askUrl && !isServerUrl(url)) || (ownAddress && !ownUrl) || apiKey.trim().length < 8 || addressError) return;
    if (byAddress) {
      setRefused(null);
      connect.mutate(
        { serverUrl, label: name, apiKey: apiKey.trim(), returnTo: back, connectionId, headers, ...mine, ...ownPreset },
        { onSuccess: byAddressResult, onError: failed },
      );
    } else if (def) {
      withKey.mutate(
        { connector: def.id, apiKey: apiKey.trim(), ...(typedAddress ? { serverUrl: typedAddress } : {}), ...mine },
        {
          onSuccess: (c) =>
            done(fromConnection(c, catalog.data?.connectors ?? []), again ? "reconnected" : "connected"),
        },
      );
    }
  };

  const service = teamServer ? codingStoreBrand(teamServer.mark) : def;
  const look = item ? connectionLook(item) : brandLook(service?.iconUrl ?? MCP_MARK, service?.brandColor ?? null);
  if (relay) {
    return (
      <ViaComputer
        key={relay.pendingId}
        name={brand || host}
        look={look}
        start={relay}
        onRestart={throughComputer}
        onNeither={() => {
          // Neither our return address nor the computer's: the ways an admin has left (their own app), or why none.
          setRelay(null);
          byAddressResult({ status: "needs_key", reason: "not_approved" });
        }}
        onConnected={(id, outcome) => setLanded({ id, outcome })}
        onClose={onClose}
      />
    );
  }
  if (!open) return null;

  // A Telegram bot connects with the token @BotFather gives, a Clarity project with its Data Export token: not an API
  // key, and each says where to get its own.
  const ownToken = def?.id === "telegram" || def?.id === "clarity" ? def.id : null;
  // A git host (GitLab, Bitbucket, a git server) connects with an access token, and may run at its own address.
  const gitHost = def?.id === "gitlab" || def?.id === "bitbucket" || def?.id === "git" ? def.id : null;
  const keyLabel = ownToken
    ? t(`connectFlow.${ownToken}.token`)
    : gitHost
      ? t("connectFlow.git.token")
      : t("connectors.apiKey");
  const keyHelp = ownToken
    ? t(`connectFlow.${ownToken}.steps`)
    : gitHost
      ? t(`connectFlow.git.tokenHelp.${gitHost}`)
      : null;
  const notApproved = needsKey?.reason === "not_approved";
  // The server asked for a key: the dialog says so in its own words, under its name.
  const asked = needsKey !== null && !notApproved;
  const needsKeyAlert = needsKey && (notApproved || sendsHeaders) && (
    <Alert tone="neutral">
      {notApproved ? (
        <>
          {inlineWords(
            t(
              needsKey.cimdUnreachable
                ? "connectFlow.needsPublicUrl"
                : ownOffered
                  ? "connectFlow.ownClient.notApproved"
                  : "connectFlow.notApproved",
              { name: name ?? host },
            ),
          )}
          {!ownOffered && <span className="cflow__said">{t("connectFlow.ownClient.askAdmin")}</span>}
          {needsKey.detail && (
            <span className="cflow__said small muted">{t("connectFlow.serverSaid", { detail: needsKey.detail })}</span>
          )}
          {/* It may let in apps on the person's computer (ADR 0299): asked once, it says so if not. */}
          {byAddress && !computer && !needsKey.cimdUnreachable && (
            <span className="cflow__said">
              <Button variant="ghost" size="sm" onClick={throughComputer}>
                {t("connectFlow.computer.retryAction")}
              </Button>
            </span>
          )}
        </>
      ) : (
        t("connectFlow.headers.refused")
      )}
    </Alert>
  );
  // A one-click server whose vendor's steps we know (Meta Ads, where this server has no Meta app of its own).
  const preset = catalog.data?.connectors.find((c) => c.kind === "remote_mcp" && sameServer(c.serverUrl, serverUrl));
  const guide = preset?.id === "meta-ads" ? t("connectFlow.ownClient.guide.metaAds") : null;
  const keyGuide = keyGuideOf(preset?.id);
  const keyPage = keyPageOf(def?.id ?? preset?.id, typedAddress);
  const keyForm = (
    <form
      className="cflow__key"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (keyed) submitKey();
        else startOAuth();
      }}
    >
      {!(notApproved && ownOffered) && needsKeyAlert}
      {keyGuide && preset && <KeyGuide id={keyGuide} name={preset.label} />}
      {def?.address && gitHost && (
        <Field
          label={t("connectFlow.git.address")}
          id="cflow-address"
          hint={{
            name: t("common.about", { label: t("connectFlow.git.address") }),
            text: t(`connectFlow.git.addressHelp.${gitHost === "git" ? "git" : "gitlab"}`),
          }}
          error={touched === "key" ? addressError : undefined}
        >
          <Input
            type="url"
            autoComplete="off"
            placeholder={def.address === "optional" ? "https://gitlab.com" : "https://"}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </Field>
      )}
      <Field
        label={keyLabel}
        id="cflow-key"
        {...(keyHelp ? { hint: { name: t("common.about", { label: keyLabel }), text: keyHelp } } : {})}
        error={keyError}
      >
        <Input
          type="password"
          autoComplete="off"
          autoFocus={asked}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
      </Field>
      {keyPage && (
        <a className="ac-link small mail-howto__link" href={keyPage} target="_blank" rel="noreferrer noopener">
          <Icon name="external" size={14} />
          {t("secret.items.help", { host: siteHost(keyPage) })}
        </a>
      )}
    </form>
  );
  const ownFields =
    ownOffered && way === "own" ? (
      ownReady ? (
        <OwnClient
          own={own}
          guide={guide}
          alert={notApproved ? needsKeyAlert : null}
          disabled={busy}
          onSaved={startOAuth}
        />
      ) : (
        <div className="cflow__key">
          <p className="small muted">{t("connectFlow.ownClient.addressFirst")}</p>
        </div>
      )
    ) : null;
  // How to sign in, when there is more than one way: the service's page, a key, the workspace's own OAuth app.
  const ways: Way[] = [
    ...(canOAuth ? (["auto"] as const) : []),
    ...(canKey && canOAuth ? (["key"] as const) : []),
    ...(ownOffered ? (["own"] as const) : []),
  ];
  const nameField = def === null && fixed === null;
  // Asked for a key, only the headers it was sent stay in reach ("check their values"), with the key on top.
  const hasAdvanced =
    !closed &&
    !viaApp &&
    (asked ? sendsHeaders : nameField || forWhom || ways.length > 1 || canHeaders || ownAddressOffered);
  // The chosen way's fields: under "Como entrar" while the advanced settings show, else in sight on their own.
  const wayFields = keyWay ? keyForm : ownFields;
  // Asked for a key, its field stays on top; "Como entrar" has nothing left to choose.
  const wayInAdvanced = hasAdvanced && advanced && ways.length > 1 && !asked;
  const brandName = def ? connectorName(t, def) : item ? itemName(t, item) : null;
  const tile = (
    <ConnectorIcon
      def={service ?? item?.def ?? (initialAgentIds ? MCP_ICON : null)}
      server={item?.server}
      image={item?.image ?? null}
      label={brandName ?? host}
      size="lg"
    />
  );
  const title = asked ? (
    <FlowTitle tile={tile}>{name ?? brandName ?? host}</FlowTitle>
  ) : askUrl ? (
    <FlowTitle
      tile={
        teamServer ? (
          tile
        ) : (
          <span className="connector-icon connector-icon--lg connector-icon--mono" aria-hidden="true">
            <Icon name="plug" />
          </span>
        )
      }
    >
      <span className="store-namerow">
        <span>
          {teamServer ? t("connectFlow.connectTitle", { name: teamServer.name }) : t("connectorUse.byAddress.title")}
        </span>
        <KindTag kind="mcp" />
      </span>
    </FlowTitle>
  ) : (
    <FlowTitle tile={tile}>
      {mode === "reconnect" && item
        ? t("connectFlow.reconnectTitle", { name: itemName(t, item) })
        : t(mode === "add" ? "connectFlow.addTitle" : "connectFlow.connectTitle", { name: brandName ?? name ?? host })}
    </FlowTitle>
  );
  const description = asked
    ? t("connectorUse.asksKey", { host })
    : askUrl
      ? teamServer?.help
      : def && viaComposio
        ? `${connectorDescription(t, def)} ${composioConnectText(t, def)}`
        : def
          ? `${connectorDescription(t, def)}${canOAuth && !appOffered ? ` ${t("connectFlow.oauthHelp", { name: connectorBrand(def) })}` : ""}`
          : fixed;
  const replaceNote = replacing
    ? unchecked
      ? t("connectFlow.replaceUnchecked")
      : replacesText(t, (item?.server ?? current)?.accountLabel)
    : again && unchecked
      ? t("connectFlow.newAccountUnchecked")
      : null;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={description || undefined}
      closeLabel={t("common.close")}
      className="store-dialog cflow"
      cover={brandCover(look)}
    >
      <Locked when={busy}>
        <DialogBody className="cflow__body">
          {initialAgentIds && (
            <p className="cflow__said small">
              {t("agentPackage.grant", {
                agents: initialAgentIds
                  .map((id) => (directory.anyAgent(id) ? `@${directory.anyAgent(id)?.handle}` : t("common.gone")))
                  .join(" · "),
              })}
            </p>
          )}
          {/* X wants the account owner's express consent before agents post for them: connecting after this is it. */}
          {def?.id === "x" && <p className="cflow__said small">{t("connectFlow.x.consent")}</p>}
          {askUrl && (
            <Field label={t("connectors.serverUrl")} id="cflow-url" error={urlError}>
              <Input
                value={url}
                autoFocus
                onChange={(e) => {
                  setUrl(e.target.value);
                  setNeedsKey(null);
                  setClosed(null);
                }}
                placeholder="https://"
                inputMode="url"
              />
            </Field>
          )}
          {githubOrgs && <GithubOrgs />}
          {appOffered && (
            <OptionList
              aria-label={t("connectFlow.github.how")}
              value={how}
              onValueChange={setHow}
              options={[
                {
                  value: "app",
                  title: t("connectFlow.github.app"),
                  tag: t("connectFlow.github.recommended"),
                  description: t("connectFlow.github.appText"),
                },
                {
                  value: "account",
                  title: t("connectFlow.github.account"),
                  description: t("connectFlow.github.accountText"),
                },
              ]}
            />
          )}
          {closed ? <Alert tone="neutral">{inlineWords(closed)}</Alert> : !viaApp && !wayInAdvanced && wayFields}
          {replaceNote && <p className="small muted">{replaceNote}</p>}
          {hasAdvanced && (
            <Disclosure
              summary={t("connectorUse.advanced")}
              className="cflow__more"
              open={advanced}
              onOpenChange={setAdvanced}
            >
              {/* Closed, the chosen way's fields stand on their own over it (`wayInAdvanced`): never drawn twice. */}
              {advanced && (
                <div className="cflow-adv">
                  {!asked && (nameField || forWhom) && (
                    <div className="cflow-adv__pair">
                      {nameField && (
                        <Field
                          label={t("connectFlow.name")}
                          id="cflow-name"
                          hint={{
                            name: t("common.about", { label: t("connectFlow.name") }),
                            text: t("connectorUse.nameFromServer"),
                          }}
                        >
                          <Input
                            value={label}
                            onChange={(e) => setLabel(e.target.value)}
                            placeholder={t("connectFlow.namePlaceholder")}
                          />
                        </Field>
                      )}
                      {forWhom && (
                        <Field label={t("connectors.personal.forWhom")} group>
                          <Segmented<"personal" | "team">
                            block
                            label={t("connectors.personal.forWhom")}
                            value={personal ? "personal" : "team"}
                            onValueChange={setScope}
                            options={[
                              { value: "team", label: t(modeKey(org, "vault.tab.team")) },
                              { value: "personal", label: t("vault.tab.personal") },
                            ]}
                          />
                        </Field>
                      )}
                    </div>
                  )}
                  {ways.length > 1 && !asked && (
                    <Field label={t("connectorUse.howIn")} group>
                      <Segmented<Way>
                        block
                        label={t("connectorUse.howIn")}
                        value={canKey && way === "key" ? "key" : way === "own" ? "own" : "auto"}
                        onValueChange={(next) => {
                          setWay(next);
                          if (next === "own" && !ownReady) document.getElementById("cflow-url")?.focus();
                        }}
                        options={ways.map((w) => ({ value: w, label: t(`connectorUse.how.${w}`) }))}
                      />
                    </Field>
                  )}
                  {ownAddressOffered && !asked && (
                    <Field
                      label={t("connectFlow.ownAddress.label")}
                      id="cflow-own-address"
                      hint={{
                        name: t("common.about", { label: t("connectFlow.ownAddress.label") }),
                        text: t("connectFlow.ownAddress.help", { name: brandName ?? host }),
                      }}
                      error={ownAddressError}
                    >
                      <Input
                        type="url"
                        inputMode="url"
                        autoComplete="off"
                        placeholder={def?.serverUrl}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                      />
                    </Field>
                  )}
                  {wayInAdvanced && wayFields}
                  {canHeaders && (
                    <Field
                      label={t("connectFlow.headers.title")}
                      hint={{
                        name: t("common.about", { label: t("connectFlow.headers.title") }),
                        text: t("connectFlow.headers.help"),
                      }}
                      group
                    >
                      <HeaderRows
                        rows={headerRows}
                        saved={savedHeaders}
                        dropSaved={dropSaved}
                        refused={refused}
                        unreadable={unreadable}
                        onChange={(rows, drop) => {
                          setHeaderRows(rows);
                          setDropSaved(drop);
                          setRefused(null);
                        }}
                      />
                    </Field>
                  )}
                </div>
              )}
            </Disclosure>
          )}
        </DialogBody>
      </Locked>
      <DialogFooter
        bar
        busyNote={connect.isPending ? steps : undefined}
        note={viaApp ? t("connectFlow.github.appNote") : undefined}
      >
        {!closed && <Button onClick={onClose}>{t("common.cancel")}</Button>}
        {closed ? (
          <Button onClick={onClose}>{t("common.close")}</Button>
        ) : viaApp ? (
          <Button variant="primary" disabled={busy} loading={installApp.isPending} onClick={startApp}>
            {t("githubApp.install")}
          </Button>
        ) : ownForm ? (
          <Button
            variant="primary"
            type="submit"
            form="cflow-own"
            disabled={busy}
            loading={own.save.isPending || (connect.isPending && touched === "oauth")}
          >
            {t("connectFlow.ownClient.save")}
          </Button>
        ) : keyed ? (
          <Button
            variant="primary"
            disabled={busy}
            loading={(withKey.isPending || connect.isPending) && touched === "key"}
            onClick={submitKey}
          >
            {t("connectors.connect")}
          </Button>
        ) : (
          canOAuth && (
            <Button
              variant="primary"
              disabled={busy}
              loading={(connect.isPending || oauth.isPending) && touched === "oauth"}
              onClick={startOAuth}
            >
              {viaComposio
                ? t("connectFlow.continueInComposio")
                : def && !byAddress
                  ? t("connectFlow.continueIn", { name: connectorBrand(def) })
                  : t("connectors.connect")}
            </Button>
          )
        )}
      </DialogFooter>
    </Dialog>
  );
}

/**
 * The workspace's own OAuth app for a server that lets in only apps it approved (who manages connectors): the redirect
 * URI to register there, its client ID, secret and scopes. Saved, every sign-in to that server here uses it. The
 * dialog's main button ("Salvar e continuar") submits it and goes on to the sign-in at once.
 */
function OwnClient({
  own,
  guide,
  alert,
  disabled,
  onSaved,
}: {
  own: ReturnType<typeof useOwnOAuthClient>;
  /** The vendor's own steps, when we know them. */
  guide: string | null;
  /** Why the sign-in was refused, when it was. */
  alert: ReactNode;
  disabled: boolean;
  onSaved: () => void;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const saved = own.current.data?.client ?? null;
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [scopes, setScopes] = useState("");
  const [touched, setTouched] = useState(false);
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    if (!saved) return;
    setClientId(saved.clientId);
    setScopes(saved.scopes ?? "");
  }, [saved]);
  if (own.current.isPending || own.current.error) {
    return (
      <div className="cflow__key">
        {alert}
        {own.current.error ? (
          <ErrorState error={own.current.error} onRetry={() => void own.current.refetch()} />
        ) : (
          <Skeleton height={120} />
        )}
      </div>
    );
  }
  const redirectUri = own.current.data?.redirectUri ?? "";
  const idError = touched && clientId.trim() === "" ? t("connectFlow.ownClient.clientIdMissing") : undefined;
  const save = () => {
    setTouched(true);
    if (clientId.trim() === "") return;
    own.save.mutate(
      { clientId: clientId.trim(), ...(secret.trim() ? { clientSecret: secret.trim() } : {}), scopes: scopes.trim() },
      {
        onSuccess: () => {
          setSecret("");
          onSaved();
        },
        onError: (error) => toast.show(errorText(t, error, i18n.language), "error"),
      },
    );
  };
  const issuer = own.current.data?.issuer ?? "";
  return (
    <form
      id="cflow-own"
      className="cflow__key"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {alert}
      <p className="small muted">{guide ?? t("connectFlow.ownClient.help")}</p>
      {/* A value to copy, not a field to fill: labelled like one, as tall as its words. A long address wraps whole. */}
      <div className="cflow__hgroup">
        <span className="ac-field__label">{t("connectFlow.ownClient.redirectUri")}</span>
        <CommandBlock command={redirectUri} labelled />
      </div>
      <Field label={t("connectFlow.ownClient.clientId")} id="cflow-client-id" error={idError}>
        <Input
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
        />
      </Field>
      <Field
        label={t("connectFlow.ownClient.clientSecret")}
        id="cflow-client-secret"
        hint={{
          name: t("common.about", { label: t("connectFlow.ownClient.clientSecret") }),
          text: t("connectFlow.ownClient.clientSecretHelp"),
        }}
        example={saved?.hasSecret && saved.clientId === clientId.trim() ? t("connectFlow.ownClient.secretSaved") : null}
      >
        <Input
          type="password"
          autoComplete="off"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          disabled={disabled}
        />
      </Field>
      <Field
        label={t("connectFlow.ownClient.scopes")}
        id="cflow-client-scopes"
        hint={{
          name: t("common.about", { label: t("connectFlow.ownClient.scopes") }),
          text: t("connectFlow.ownClient.scopesHelp"),
        }}
      >
        <Input
          value={scopes}
          onChange={(e) => setScopes(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
        />
      </Field>
      {saved && (
        <div className="ac-acts">
          <Button variant="ghost" disabled={disabled || own.remove.isPending} onClick={() => setRemoving(true)}>
            {t("connectFlow.ownClient.remove")}
          </Button>
        </div>
      )}
      <Dialog
        open={removing}
        onOpenChange={setRemoving}
        title={t("connectFlow.ownClient.removeAsk.title")}
        description={t("connectFlow.ownClient.removeAsk.text")}
        size="sm"
      >
        <DialogFooter>
          <Button onClick={() => setRemoving(false)}>{t("common.cancel")}</Button>
          <Button
            variant="danger"
            loading={own.remove.isPending}
            onClick={() =>
              own.remove.mutate(issuer, {
                onSuccess: () => {
                  setClientId("");
                  setScopes("");
                  toast.show(t("connectFlow.ownClient.removed"));
                },
                onError: (error) => toast.show(errorText(t, error, i18n.language), "error"),
                onSettled: () => setRemoving(false),
              })
            }
          >
            {t("connectFlow.ownClient.remove")}
          </Button>
        </DialogFooter>
      </Dialog>
    </form>
  );
}

/**
 * The request headers of a server by address: a name and a value per row, the value typed as a secret. On Reconectar
 * the saved ones come first, by name: "Remover" sends none of them any more, and typing a row replaces them all, which
 * their line then says. Saved ones that couldn't be read (`unreadable`) are no longer said to stay: that refusal takes
 * the line, with "Remover" at its end.
 */
function HeaderRows({
  rows,
  saved,
  dropSaved,
  refused,
  unreadable,
  onChange,
}: {
  rows: HeaderRow[];
  saved: string[];
  dropSaved: boolean;
  refused: HeaderRefused | null;
  unreadable: HeaderRefused | null;
  onChange: (rows: HeaderRow[], dropSaved: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const nextId = useRef(1);
  const addButton = useRef<HTMLButtonElement>(null);
  const removed = useRef(false);
  // A removed row takes the focus with it: it goes to the button that adds one, once that button is on again.
  useEffect(() => {
    if (!removed.current) return;
    removed.current = false;
    addButton.current?.focus();
  });
  const box = useRef<HTMLDivElement>(null);
  // With many rows a refusal lands below what the dialog shows.
  useEffect(() => {
    if (refused || unreadable) box.current?.querySelector('[role="alert"]')?.scrollIntoView?.({ block: "nearest" });
  }, [refused, unreadable]);
  const full = rows.length >= MAX_REQUEST_HEADERS;
  const line = savedHeadersLine(rows, dropSaved, unreadable !== null);
  const set = (id: number, patch: Partial<RequestHeader>) =>
    onChange(
      rows.map((row) => (row.id === id ? { ...row, ...patch } : row)),
      dropSaved,
    );
  return (
    <div ref={box} className="cflow__headers">
      {saved.length > 0 && (
        <p className="small">
          {line.says === "unreadable" && unreadable ? (
            // The alert is the refusal alone: the link ends its line, outside what a screen reader announces.
            <span className="ac-field__error" role="alert">
              {errorText(t, unreadable.error, i18n.language)}
            </span>
          ) : (
            <Trans
              i18nKey={line.says === "saved" ? "connectFlow.headers.saved" : "connectFlow.headers.dropping"}
              count={saved.length}
              components={{ names: <HeaderNames names={saved} /> }}
            />
          )}
          {line.action && (
            <>
              {" "}
              <Button variant="link" onClick={() => onChange(rows, line.action === "drop")}>
                {t(line.action === "drop" ? "connectFlow.headers.drop" : "connectFlow.headers.undo")}
              </Button>
            </>
          )}
        </p>
      )}
      {rows.length > 0 && (
        <div className="cflow__hgroup">
          <div className="cflow__hrow" aria-hidden="true">
            <span className="ac-field__label">{t("connectFlow.name")}</span>
            <span className="ac-field__label">{t("connectFlow.headers.value")}</span>
          </div>
          <ul className="cflow__hrows">
            {rows.map((row, i) => {
              const wrong = refused?.row === row.id ? refused : null;
              const errorId = `cflow-header-${row.id}-error`;
              return (
                <li key={row.id} className="cflow__hrow">
                  <Input
                    value={row.name}
                    placeholder={HEADER_NAME_EXAMPLE}
                    maxLength={MAX_HEADER_NAME}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-label={t("connectFlow.headers.nameOf", { n: i + 1 })}
                    aria-describedby={wrong ? errorId : undefined}
                    invalid={wrong?.field === "name"}
                    onChange={(e) => set(row.id, { name: e.target.value })}
                  />
                  <Input
                    type="password"
                    value={row.value}
                    autoComplete="off"
                    aria-label={t("connectFlow.headers.valueOf", { n: i + 1 })}
                    aria-describedby={wrong ? errorId : undefined}
                    invalid={wrong?.field === "value"}
                    onChange={(e) => set(row.id, { value: e.target.value })}
                  />
                  <CloseButton
                    label={t("connectFlow.headers.remove", { n: i + 1 })}
                    onClick={() => {
                      removed.current = true;
                      onChange(
                        rows.filter((other) => other.id !== row.id),
                        dropSaved,
                      );
                    }}
                  />
                  {wrong && (
                    <span id={errorId} className="ac-field__error" role="alert">
                      {errorText(t, wrong.error, i18n.language)}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {refused && refused.row === null && (
        <span className="ac-field__error" role="alert">
          {errorText(t, refused.error, i18n.language)}
        </span>
      )}
      <div className="cflow__hadd">
        <Button
          ref={addButton}
          size="sm"
          icon="plus"
          disabled={full}
          aria-describedby={full ? "cflow-headers-full" : undefined}
          onClick={() => onChange([...rows, { id: nextId.current++, name: "", value: "" }], dropSaved)}
        >
          {t("connectFlow.headers.add")}
        </Button>
        {full && (
          <span id="cflow-headers-full" className="small muted">
            {t("errors.connector.headersTooMany", { max: MAX_REQUEST_HEADERS })}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * The organizations GitHub lets us reach, on Reconectar: GitHub's sign-in asks about them only the first time, so it
 * comes straight back and more of them are granted on its own page. Coming back from either, this says what changed.
 */
function GithubOrgs() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const access = useGithubAccess(org.id);
  const [kept] = useState(readGithubOrgs);
  useEffect(forgetGithubOrgs, []);
  const orgs = access.data?.orgs ?? null;
  const manageUrl = access.data?.manageUrl;
  const [opened, setOpened] = useState<readonly string[] | null>(null);
  const before = kept ?? opened;
  const change = before && orgs && !access.isFetching ? orgAccessChange(t, before, orgs) : null;
  return (
    <section className="cflow__orgs" aria-label={t("connectFlow.githubOrgs.title")}>
      <h3 className="cflow__orgs-title">{t("connectFlow.githubOrgs.title")}</h3>
      {access.isPending ? (
        <Skeleton height={24} />
      ) : orgs === null ? (
        <>
          <p className="small muted">{t("connectFlow.githubOrgs.failed")}</p>
          <Button size="sm" loading={access.isFetching} onClick={() => void access.refetch()}>
            {t("common.retry")}
          </Button>
        </>
      ) : orgs.length > 0 ? (
        <ul className="cflow__orgs-list">
          {orgs.map((o) => (
            <li key={o}>
              <Chip>{o}</Chip>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small muted">{t("connectFlow.githubOrgs.none")}</p>
      )}
      {change && (
        <p className="small" aria-live="polite">
          {change}
        </p>
      )}
      {manageUrl && (
        <>
          <p className="small muted">
            <HintLine
              name={t("common.about", { label: t("connectFlow.githubOrgs.title") })}
              hint={t("connectFlow.githubOrgs.lead")}
            >
              {t("connectFlow.githubOrgs.short")}
            </HintLine>
          </p>
          <Button
            asChild
            size="sm"
            // In a dialog, the desktop app's link routing (lib/desktop.ts) takes the click before React's `onClick`.
            onClickCapture={() => {
              if (orgs) setOpened(orgs);
            }}
          >
            <a href={manageUrl} target="_blank" rel="noreferrer">
              {t("connectFlow.githubOrgs.open")}
            </a>
          </Button>
        </>
      )}
    </section>
  );
}

/**
 * How connecting anything ends, inside its dialog: one sentence on who can use it, then "Ajustar" (the detail) and
 * "Pronto", or `primary` in its place.
 */
export function ConnectedDone({
  text,
  children,
  busy,
  primary,
  onAdjust,
  onClose,
}: {
  text: string;
  children?: ReactNode;
  busy?: boolean;
  primary?: ReactNode;
  onAdjust: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <DialogBody className="cflow__body">
        <p className="cflow__text">{text}</p>
        {children}
      </DialogBody>
      <DialogFooter bar>
        <Button disabled={busy} onClick={onAdjust}>
          {t("connectFlow.done.adjust")}
        </Button>
        {primary || (
          <Button variant="primary" onClick={onClose}>
            {t("connectFlow.done.ok")}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

/** How to make the key at the vendor, step by step, and a link to where the steps start. */
function KeyGuide({ id, name }: { id: KeyGuideId; name: string }) {
  const { t } = useTranslation();
  return (
    <div className="mail-howto">
      <b>{t("connectFlow.keyGuide.title")}</b>
      <ol className="mail-howto__steps small">
        {(["1", "2", "3", "4"] as const).map((n) => (
          <li key={n}>{codeAndBold(t(`connectFlow.keyGuide.${id}.${n}`))}</li>
        ))}
      </ol>
      <a className="ac-link small mail-howto__link" href={KEY_GUIDES[id]} target="_blank" rel="noreferrer noopener">
        <Icon name="external" size={14} />
        {t("connectFlow.keyGuide.open", { name })}
      </a>
    </div>
  );
}

/**
 * Back from a service's page (`?connected=github` or `custom:{id}`, `?outcome`, `?review=1` from older returns), on
 * Settings › Apps or over the page the app store was on: a new account the person may change ends as connecting does
 * (`{ step: "done" }`: the app's routine and one notice with Ajustar); any other ending is a notice. GitHub signed in
 * again by who manages apps reopens its form, which says the organizations it reaches now. `onPersonal`: the connection
 * is the person's own. A connect the store started comes back marked (`?apps=back`): only the store's own return reads
 * it (`store`), Settings › Apps under it never does.
 */
export function useConnectorReturn({
  connected,
  outcome,
  review,
  onFlow,
  onPersonal,
  store = false,
}: {
  connected?: string;
  outcome?: string;
  review?: boolean;
  onFlow: (flow: FlowState) => void;
  onPersonal?: () => void;
  store?: boolean;
}) {
  const { t } = useTranslation();
  const theStores = useRouterState({ select: (s) => (s.location.search as Record<string, unknown>).apps === "back" });
  const { org, me } = useOrg();
  const admin = can(org, "manage_connectors");
  const toast = useToast();
  const catalog = useCatalog();
  const others = { others: admin };
  const connections = useConnections(org.id, true, others);
  const servers = useCustomServers(org.id, true, others);
  const returned = useRef(false);
  // The desktop app's window comes back without a reload: the lists cached from before the sign-in don't have the new
  // connection until they are read again.
  const fetching = connections.isFetching || servers.isFetching;
  const settle = useRef(() => {});
  settle.current = () => {
    if (!connections.data || !servers.data || !catalog.data) return;
    returned.current = true;
    const all = connectedItems(connections.data, servers.data, catalog.data.connectors).filter(
      (i) => ownerScopeOf(i, me.user.id) !== "others",
    );
    const latest = (list: ConnectedItem[]) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const item = connected?.startsWith("custom:")
      ? all.find((i) => i.custom && i.id === connected.slice("custom:".length))
      : connected
        ? latest(all.filter((i) => !i.custom && i.def?.id === connected))
        : latest(all.filter((i) => i.custom));
    const done = outcome === "reconnected" || outcome === "same_account" ? outcome : "connected";
    const mayChange = Boolean(item && connectionActs(item, me.user.id, admin).change);
    if (item?.ownerUserId) onPersonal?.();
    const giveTo = takeGiveTo(item?.def?.id);
    if (item && mayChange && done === "connected") onFlow({ step: "done", item, giveTo });
    else if (item && connected) toast.show(outcomeText(t, done, item));
    if (item?.def?.id === "github" && admin && done === "reconnected")
      onFlow({ step: 0, def: item.def, mode: "reconnect", item, dialog: true });
    // Only the return's own marks leave the address: the page's own stay.
    const url = new URL(window.location.href);
    for (const mark of ["connected", "outcome", "review"]) url.searchParams.delete(mark);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  };
  const ready = Boolean(connections.data && servers.data && catalog.data) && !fetching;
  const mine = store || !theStores;
  useEffect(() => {
    if (returned.current || (!connected && !review) || !ready || !mine) return;
    settle.current();
  }, [connected, review, ready, mine]);
}
