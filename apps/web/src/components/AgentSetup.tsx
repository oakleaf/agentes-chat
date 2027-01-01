import type { Agent, AgentAudience, AgentSetupStep } from "@agenteschat/client";
import {
  keys,
  useAgentAccess,
  useAgentBrain,
  useAgentDetail,
  useAiStatus,
  useApi,
  useCatalog,
  useChannels,
  useCloseSetup,
  useConfirmSetup,
  useCredentials,
  useDms,
  useModels,
  usePlatformKey,
  useUpdateAgent,
  useWidenAudience,
} from "@agenteschat/client";
import {
  type AccessResource,
  asksAt,
  type Level,
  type LevelState,
  levelOf,
  resourcesOf,
} from "@agenteschat/client/lib/access-levels";
import { channelsAfter, sameAudience } from "@agenteschat/client/lib/agent-edit";
import { ownerPatchOf, ownerValueOf, ownsAgentAs, ownsAgentMe } from "@agenteschat/client/lib/agent-owner";
import { actsAloneLine, approvalsLevelOf, sensitiveAsks } from "@agenteschat/client/lib/approvals-level";
import { audienceOf, audiencePatch, editsAgent, managesAgent } from "@agenteschat/client/lib/audience";
import { setDraftFor } from "@agenteschat/client/lib/drafts";
import { errorText } from "@agenteschat/client/lib/errors";
import { formatTime, joinNames, usdSign } from "@agenteschat/client/lib/format";
import { agentGrammar } from "@agenteschat/client/lib/grammar";
import { aiStateOf } from "@agenteschat/client/lib/no-ai";
import { addsAgentsTo, can } from "@agenteschat/client/lib/permissions";
import { planOf } from "@agenteschat/client/lib/plans";
import { AUTO, modelChoices } from "@agenteschat/client/lib/providers";
import { isRightHand } from "@agenteschat/client/lib/right-hand";
import { connectorName } from "@agenteschat/client/lib/scopes";
import {
  askedLine,
  nextStep,
  setupApps,
  setupDone,
  setupRole,
  setupRow,
  setupSteps,
  setupTaskKeys,
  suggestedChannels,
} from "@agenteschat/client/lib/setup-checklist";
import { isPersonal, modeKey } from "@agenteschat/client/lib/workspace-mode";
import {
  AffixInput,
  Button,
  Checkbox,
  CloseButton,
  Dialog,
  DialogBody,
  DialogFooter,
  Disclosure,
  Field,
  gradientOf,
  Icon,
  type IconName,
  Message,
  MessageText,
  Textarea,
  useMorph,
} from "@agenteschat/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  LevelRow,
  ResourceIcon,
  resourceName,
  toolLabel,
  useConnectedById,
  useSetLevels,
} from "@/components/AccessLevels";
import { AudienceChoice } from "@/components/AgentAudience";
import { AgentAvatar } from "@/components/AgentAvatar";
import { ModelSelect, modelOptions, NO_OWNER, OwnerSelect } from "@/components/AgentFields";
import { PlanReplies } from "@/components/ai/PlanReplies";
import { usePlanHold } from "@/components/ai/plan-hold";
import { appStoreReturn, useOpenAppStore } from "@/components/app-store-context";
import { ConnectFlow, type FlowState } from "@/components/ConnectFlow";
import { ConnectorIcon } from "@/components/ConnectorIcon";
import { useChannelActions } from "@/components/channel-actions";
import { useConnectAi } from "@/components/connect-ai-context";
import { useFirstAgentRestRow } from "@/components/FirstAgentRest";
import { SetupBand } from "@/components/new-agent/SetupBand";
import { PersonalChip } from "@/components/OwnerScope";
import { useOrg } from "@/components/org-context";
import { useWidenAsk } from "@/components/ReachLines";
import { useWhoThinks } from "@/components/who-thinks-context";
import { useDirectory } from "@/hooks/useDirectory";
import { useMyRoleIds } from "@/hooks/useMyRoleIds";
import { usePersonalView } from "@/hooks/usePersonalView";
import { useToast } from "@/lib/toast";
import { useVisibleChannels } from "@/pages/agent/pieces";
import "./agent-setup.css";

/*
 * A new agent's setup checklist (ADR 0155 §2): the top of its chat, drawn by the app and never stored, in its voice.
 * Five steps (think, apps, channels, who talks to it, how it works); each button opens a small dialog with the
 * suggestion marked, nothing changes without confirming. Only who may set the agent up sees it (`setupSteps`): who
 * manages it all the steps, its owner the ones they may change. Its profile shows the same card while one is left.
 */

const STEP_ICON: Record<AgentSetupStep, IconName> = {
  ai: "bolt",
  apps: "plug",
  where: "channel",
  who: "members",
  how: "document",
};

/**
 * The steps this person sees for this agent (none: the checklist isn't theirs, or the agent has none). Alone in a
 * personal workspace there is nobody else to talk to it: "who" waits until someone joins (ADR 0159), read live.
 */
export function useSetupSteps(agent: Agent | undefined): AgentSetupStep[] {
  const { me } = useOrg();
  const { solo } = usePersonalView();
  const steps = agent
    ? setupSteps(agent, { meId: me.user.id, admin: managesAgent(agent), edits: editsAgent(agent) })
    : [];
  // Alone in a personal workspace there are no group conversations in sight either: no "where" (ADR 0164).
  return solo ? steps.filter((s) => s !== "who" && s !== "where") : steps;
}

/**
 * Whether what the checklist reads has come (or failed), read as its agent's DM opens: the DM holds its conversation
 * until then, so the checklist draws once, done or not, instead of turning over above the messages.
 */
export function useSetupSettled(agent: Agent | undefined): boolean {
  const { org } = useOrg();
  const dir = useDirectory(org.id);
  const steps = useSetupSteps(agent);
  const on = agent !== undefined && steps.length > 0;
  const status = useAiStatus(org.id, on);
  const detail = useAgentDetail(org.id, agent?.id ?? "", on);
  const channels = useChannels(org.id);
  const dms = useDms(org.id);
  const apps = on && agent !== undefined && managesAgent(agent) && steps.includes("apps");
  const access = useAgentAccess(org.id, agent?.id ?? "", apps);
  if (!on) return true;
  const read = [status, detail, channels, dms, ...(apps ? [access] : [])];
  return !dir.loading && read.every((q) => !q.isPending);
}

/**
 * What its checklist reads for this person (ADR 0155 §2): their steps, the ones done (confirmed, or done as its data
 * says), and whether everything it reads has loaded.
 */
function useSetupProgress(agent: Agent) {
  const { org } = useOrg();
  const dir = useDirectory(org.id);
  const admin = managesAgent(agent);
  const steps = useSetupSteps(agent);
  const status = useAiStatus(org.id);
  const access = useAgentAccess(org.id, agent.id, admin && steps.includes("apps"));
  const detail = useAgentDetail(org.id, agent.id);
  const visible = useVisibleChannels();
  const connectors = access.data ? resourcesOf(access.data).filter((r) => r.kind === "connector") : [];
  const granted = connectors.filter((r) => levelOf(r) !== "none");
  const visibleIds = new Set(visible.list.map((c) => c.id));
  const inChannels = (detail.data?.channels ?? []).filter((c) => visibleIds.has(c.id));
  const aiState = aiStateOf(status.data, agent.id);
  // On a billing hold nothing thinks, a saved key included: the AI row leads to the plan.
  const held = usePlanHold() !== null;
  // "Agora não" to apps on the right hand's card is for the team: its agents don't ask again.
  const appsLater = dir.agents.find(isRightHand)?.setup?.done.includes("apps") ?? false;
  const done = agent.setup
    ? setupDone(agent.setup, {
        ai: !held && (aiState === "ready" || aiState === "waiting"),
        apps: granted.length > 0 || appsLater,
        where: inChannels.length > 0,
      })
    : new Set<AgentSetupStep>();
  const doneHere = steps.filter((s) => done.has(s));
  return {
    steps,
    done,
    doneHere,
    all: doneHere.length === steps.length,
    // Everything it reads has loaded: a step that turns done after this was done now (its line and the burst).
    ready: status.isSuccess && detail.isSuccess && visible.ready && (!steps.includes("apps") || !access.isPending),
    held,
    connectors,
    granted,
    inChannels,
    visible,
  };
}

/**
 * The top of a new agent's DM: its greeting and the checklist, as its first message. The greeting asks for help only
 * when something is left as the conversation first shows its checklist loaded; done meanwhile, the ask stays as asked.
 */
export function AgentSetupIntro({ agent }: { agent: Agent }) {
  const { t, i18n } = useTranslation();
  const { me } = useOrg();
  const progress = useSetupProgress(agent);
  const [asks, setAsks] = useState<boolean | null>(null);
  if (asks === null && progress.ready) setAsks(!progress.all);
  const g = agentGrammar(agent.name);
  const role = setupRole(agent.setup);
  const person = me.user.name.split(/\s+/)[0] ?? me.user.name;
  // A ready-made role's name, else the role it was given (a template's "Atendimento"); only an agent with neither
  // says back what it was asked.
  const own = agent.role.trim();
  // Made from its card (ADR 0164): it says what it said there, in its own voice.
  const hello = agent.setup?.hello?.trim() || null;
  const asked = hello || role || own ? null : askedLine(agent.instructions);
  const roleName = role
    ? roleWord(t(`newAgent.roles.${role}.name`), i18n.language)
    : own
      ? roleWord(own, i18n.language)
      : null;
  return (
    <Message
      agent
      className="dm-intro"
      avatar={<AgentAvatar agentId={agent.id} name={agent.name} />}
      author={agent.name}
      time={<time dateTime={agent.createdAt}>{formatTime(i18n.language, agent.createdAt)}</time>}
    >
      <MessageText>
        {/* A typed message's Markdown wrapper (MessageBody): without it, a paragraph keeps the browser's margins. */}
        <div className="md md--message">
          <p>
            {roleName
              ? t("agentSetup.greetingRole", { ...g, person, role: roleName })
              : t("agentSetup.greeting", { ...g, person })}
            {hello && ` ${/[.!?…]$/.test(hello) ? hello : `${hello}.`}`}
            {asked && ` ${t("agentSetup.asked", { what: asked })}`}
            {asks && ` ${t("agentSetup.lead")}`}
          </p>
        </div>
      </MessageText>
      <AgentSetupCard agent={agent} place="dm" />
    </Message>
  );
}

/** "Atendimento" → "atendimento" in a sentence; an acronym ("QA") stays as it is. */
const roleWord = (name: string, locale: string) =>
  name.length <= 3 && name === name.toUpperCase() ? name : name.toLocaleLowerCase(locale);

/**
 * The checklist card. `dm`: under the agent's greeting, in its voice ("Pra eu começar"); `profile`: on its page
 * ("Para o Leo começar"), gone once everything is done or closed with its ×.
 */
export function AgentSetupCard({ agent, place }: { agent: Agent; place: "dm" | "profile" }) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const navigate = useNavigate();
  const actions = useChannelActions();
  const connect = useConnectAi();
  const thinks = useWhoThinks();
  const dir = useDirectory(org.id);
  const { steps, done, doneHere, all, ready, held, connectors, granted, inChannels, visible } = useSetupProgress(agent);
  const catalog = useCatalog();
  const items = useConnectedById();
  const [open, setOpen] = useState<AgentSetupStep | null>(null);
  const burstRef = useRef<HTMLCanvasElement>(null);
  const g = agentGrammar(agent.name);
  const role = setupRole(agent.setup);
  const next = nextStep(steps, done);
  const said = useDoneSay(ready, doneHere, steps.length, agent.appearance?.color, burstRef, (step) =>
    t(`agentSetup.say.${step}`, agentGrammar(agent.name)),
  );
  const close = useCloseSetup(org.id, agent.id);
  // The person's first agent: the other agents its onboarding import left for later (ADR 0264 addendum).
  const rest = useFirstAgentRestRow(agent);

  if (steps.length === 0 || (place === "profile" && (all || agent.setup?.closed))) return null;

  const names = (list: AccessResource[]) =>
    joinNames(
      list.map((r) => resourceName(t, r, items)),
      t,
    );
  // The apps its card chose (ADR 0164), else its role's: the connected ones by name, else the catalog's names.
  const cardApps = setupApps(agent.setup);
  const suggestedApps = connectors.filter((r) => r.connector && cardApps[r.connector]);
  const unconnected = Object.keys(cardApps).filter((id) => !connectors.some((r) => r.connector === id));
  const catalogNames = unconnected.flatMap((id) => {
    const def = catalog.data?.connectors.find((d) => d.id === id);
    return def ? [connectorName(t, def)] : [];
  });
  const placeable = visible.list.filter((c) => addsAgentsTo(c, me.user.id, org));
  const firstChannel = placeable.find((c) => suggestedChannels(role, placeable).includes(c.id));
  const audience = audienceOf(agent);
  const onPlan = Boolean(agent.brain && agent.brain.kind !== "model");
  const owner = agent.ownerUserId ? dir.memberById.get(agent.ownerUserId) : undefined;
  const ownerIsMe = ownsAgentMe(agent, me.user.id);
  // A role that answers for it is named by its name (ADR 0085, addendum of 2026-11-21).
  const ownerRole = agent.ownerRoleId ? dir.roleName(agent.ownerRoleId) : undefined;

  const rowOf = (step: AgentSetupStep) =>
    setupRow(t, step, done.has(step), {
      org: org.name,
      role,
      granted: granted.length ? names(granted) : null,
      suggested: suggestedApps.length ? names(suggestedApps) : catalogNames.length ? joinNames(catalogNames, t) : null,
      channels: inChannels.length
        ? joinNames(
            inChannels.map((c) => `#${c.name}`),
            t,
          )
        : null,
      firstChannel: firstChannel ? `#${firstChannel.name}` : null,
      audience: audience.mode,
      otherOwner: ownerRole ?? (!ownerIsMe && owner ? (owner.name.split(" ")[0] ?? owner.name) : null),
      onPlan,
      personal: isPersonal(org),
    });

  const act = (step: AgentSetupStep) => {
    if (step !== "ai") setOpen(step);
    else if (done.has("ai")) thinks?.open(agent.id, { list: true });
    else connect?.open({ agentId: agent.id, chat: true });
  };
  const confirmed = () => setOpen(null);

  // Its role's first tasks (a blank agent's own two); a key a language lacks is left out.
  const anyKey = t as unknown as (key: string) => string;
  const tasks = setupTaskKeys(role, agent.setup?.starter)
    .filter((key) => i18n.exists(key))
    .map((key) => anyKey(key));
  const ask = (text: string) => {
    if (place === "dm" && actions?.fillComposer) {
      actions.fillComposer(text);
      return;
    }
    setDraftFor(`agent:${agent.id}`, text);
    void navigate({ to: "/org/$orgId/dm/agent/$agentId", params: { orgId: org.id, agentId: agent.id } });
  };

  // In its chat (ADR 0164) "how it works" starts done and stays on its page; who it talks to only informs there, not
  // counted: a plan that makes it answer only its owner says so.
  const inChat = place === "dm";
  const shown = inChat ? steps.filter((s) => s !== "how") : steps;
  const counted = inChat ? shown.filter((s) => s !== "who") : shown;
  const allHere = counted.every((s) => done.has(s)) && !rest.row;
  const title =
    place === "dm" ? (allHere ? t("agentSetup.ready", g) : t("agentSetup.title")) : t("agentSetup.titleProfile", g);
  const planOnly = onPlan && audience.mode === "owner" && ownerIsMe;
  return (
    <SetupCardView
      title={title}
      done={counted.filter((s) => done.has(s)).length}
      total={counted.length + (rest.row ? 1 : 0)}
      place={place}
      // On its page it may go before everything is done; in its chat it is the first message and stays.
      {...(place === "profile" ? { onClose: () => close.mutate() } : {})}
      burstRef={burstRef}
      band={
        inChat && (
          <SetupBand
            agent={agent}
            ready={ready}
            thinks={done.has("ai")}
            needsAi={steps.includes("ai")}
            apps={Object.keys(cardApps)
              .slice(0, 4)
              .map((id) => ({ id, granted: granted.some((r) => r.connector === id) }))}
          />
        )
      }
      rows={withRest(shown, rest.row).map((s) => {
        if (typeof s !== "string") return s;
        const row = rowOf(s);
        const isDone = done.has(s);
        if (inChat && s === "who")
          return {
            key: s,
            icon: STEP_ICON[s],
            done: true,
            info: true,
            title: row.title,
            desc: planOnly ? t("agentSetup.who.todoPlanDesc") : undefined,
            action: { label: row.action, onClick: () => act(s) },
          };
        // On a hold it waits for the plan, whose one button is the hold's banner.
        if (s === "ai" && held && !isDone) {
          return {
            key: s,
            icon: STEP_ICON[s],
            done: false,
            title: row.title,
            desc: t("agentSetup.firstRun.afterPlan"),
            dim: true,
          };
        }
        const connectFirst = s === "apps" && !isDone && suggestedApps.length === 0 && catalogNames.length > 0;
        return {
          key: s,
          icon: STEP_ICON[s],
          done: isDone,
          title: row.title,
          desc: row.desc,
          saying: said?.step === s ? said.text : null,
          action: {
            label: connectFirst ? t("agentSetup.firstRun.apps.connect") : row.action,
            primary: s === next,
            onClick: () => act(s),
          },
        };
      })}
      foot={
        done.has("ai") &&
        tasks.length > 0 && (
          <SetupAsks
            lead={(inChat ? allHere : all) ? t("agentSetup.tasksAllDone") : t("agentSetup.tasksLead")}
            asks={tasks.map((task) => ({ label: task, onClick: () => ask(task) }))}
          />
        )
      }
    >
      {open === "apps" && (
        <AppsDialog agent={agent} connectors={connectors} onClose={() => setOpen(null)} onSaved={confirmed} />
      )}
      {open === "where" && <WhereDialog agent={agent} onClose={() => setOpen(null)} onSaved={confirmed} />}
      {open === "who" && <WhoDialog agent={agent} onClose={() => setOpen(null)} onSaved={confirmed} />}
      {open === "how" && <HowDialog agent={agent} onClose={() => setOpen(null)} onSaved={confirmed} />}
      {rest.dialog}
    </SetupCardView>
  );
}

/** The steps with the row for the agents left for later after the apps (the first thing it reads, else last). */
function withRest(steps: AgentSetupStep[], rest: SetupCardRow | null): (AgentSetupStep | SetupCardRow)[] {
  if (!rest) return steps;
  const at = steps.indexOf("apps");
  return at < 0 ? [...steps, rest] : [...steps.slice(0, at + 1), rest, ...steps.slice(at + 1)];
}

/** One row of a checklist card, as drawn: its button, a second one ("Agora não"), or a link once done. */
export interface SetupCardRow {
  key: string;
  /** Only informs (who it talks to, in its chat, ADR 0164): drawn done with its line, not counted in the meter. */
  info?: boolean;
  icon: IconName;
  done: boolean;
  title: string;
  desc?: string | undefined;
  /** Its line just after it was done, in the agent's voice. */
  saying?: string | null;
  /** Its button (a link once done); none: nothing to press for this person, or the row waits (`dim`). */
  action?: { label: string; primary?: boolean; onClick: () => void };
  /** In place of its button: a link elsewhere (the plan's page). */
  actionNode?: ReactNode;
  skip?: { label: string; onClick: () => void; busy?: boolean };
  /** It waits for something else (the plan): drawn quieter, with no button. */
  dim?: boolean;
  /** What the row asks for in place (an address to invite), at its full width under its text. */
  form?: ReactNode;
}

/**
 * A checklist card's drawing, the one for a new agent (ADR 0155 §2) and the right hand's first run (§6): the head and
 * its count, the segmented bar, the rows, a foot of asks. The data and dialogs are its users'.
 */
export function SetupCardView({
  title,
  done,
  total,
  place,
  rows,
  foot,
  band,
  onClose,
  burstRef,
  children,
}: {
  title: string;
  done: number;
  total: number;
  place: "dm" | "profile";
  rows: SetupCardRow[];
  foot?: ReactNode;
  /** Its × after the count: the card goes, whatever is left. */
  onClose?: () => void;
  /** On top of the card: a new agent's sky in its chat (`SetupBand`, ADR 0164). */
  band?: ReactNode;
  burstRef?: RefObject<HTMLCanvasElement | null>;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  // A row checked or a step added: the card glides to its new height.
  const box = useRef<HTMLElement>(null);
  useMorph(box);
  return (
    <section ref={box} className="setup-cl ac-msgcard" aria-label={title} data-place={place}>
      <canvas ref={burstRef} className="setup-cl__burst" aria-hidden="true" tabIndex={-1} />
      {band}
      <div className="setup-cl__head">
        <b>{title}</b>
        <small>{t("agentSetup.count", { done, total })}</small>
        {onClose && (
          <span className="setup-cl__close ac-acts">
            <CloseButton onClick={onClose} />
          </span>
        )}
      </div>
      <div className="setup-cl__meter" aria-hidden="true">
        {rows
          .filter((r) => !r.info)
          .map((r, i) => (
            <i key={r.key} data-on={i < done || undefined} />
          ))}
      </div>
      <ul className="setup-cl__rows" aria-live="polite">
        {rows.map((r) => (
          <li
            key={r.key}
            className="setup-row ac-mediarow ac-mediarow--row"
            data-done={r.done || undefined}
            data-new={r.saying ? true : undefined}
            data-dim={r.dim || undefined}
          >
            <span className="ac-mediarow__face">
              {r.done ? (
                <span className="setup-row__check">
                  <Icon name="check" size={14} />
                </span>
              ) : (
                <Icon name={r.icon} size={20} />
              )}
            </span>
            <span className="ac-mediarow__head">
              <b className="setup-row__title">{r.title}</b>
              {r.done && r.action && (
                <button type="button" className="setup-row__link" onClick={r.action.onClick}>
                  {r.action.label}
                </button>
              )}
            </span>
            {(r.saying || ((!r.done || r.info) && r.desc)) && (
              <span className="ac-mediarow__body setup-row__text">
                {r.saying ? <span className="setup-row__say">{r.saying}</span> : <span>{r.desc}</span>}
              </span>
            )}
            {!r.done && r.form && <span className="ac-mediarow__body setup-row__form">{r.form}</span>}
            {!r.done && (r.action || r.actionNode || r.skip) && (
              <span className="ac-mediarow__end ac-mediarow__end--wrap setup-row__act">
                {r.skip && (
                  <Button size="sm" variant="ghost" disabled={r.skip.busy} onClick={r.skip.onClick}>
                    {r.skip.label}
                  </Button>
                )}
                {r.actionNode ??
                  (r.action && (
                    <Button
                      size="sm"
                      variant={r.action.primary ? "primary" : undefined}
                      disabled={r.skip?.busy}
                      onClick={r.action.onClick}
                    >
                      {r.action.label}
                    </Button>
                  ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      {foot}
      {children}
    </section>
  );
}

/** The card's foot: a lead, then asks to press (each fills the composer, or sends). */
export function SetupAsks({ lead, asks }: { lead: string; asks: { label: string; onClick: () => void }[] }) {
  return (
    <div className="setup-cl__foot">
      <b>{lead}</b>
      <div className="setup-cl__tasks">
        {asks.map((a) => (
          <button key={a.label} type="button" className="setup-task ac-iconline" onClick={a.onClick}>
            <Icon name="message" size={16} />
            <span>{a.label}</span>
            <Icon name="arrowRight" size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * A step done while the card is in view (after everything it reads has loaded): its line for a moment, and a burst of
 * pixels in the agent's colors, a bigger one when it was the last. `celebrates`: whether its line comes with the burst
 * (an invitation only sent says so, quietly).
 */
export function useDoneSay<S extends string>(
  ready: boolean,
  doneNow: readonly S[],
  total: number,
  color: string | undefined,
  burstRef: RefObject<HTMLCanvasElement | null>,
  sayOf: (step: S) => string,
  celebrates: (step: S) => boolean = () => true,
) {
  const [said, setSaid] = useState<{ step: S; text: string } | null>(null);
  const seen = useRef<Set<S> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const say = useRef(sayOf);
  say.current = sayOf;
  const party = useRef(celebrates);
  party.current = celebrates;
  const doneKey = doneNow.join();
  useEffect(() => {
    if (!ready) return;
    const now = new Set(doneKey ? (doneKey.split(",") as S[]) : []);
    const before = seen.current;
    seen.current = now;
    if (!before) return;
    const fresh = [...now].find((s) => !before.has(s));
    const text = fresh ? say.current(fresh) : "";
    if (!fresh || !text) return;
    setSaid({ step: fresh, text });
    if (party.current(fresh)) burst(burstRef.current, color, now.size === total);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), 2600);
  }, [ready, doneKey, total, color, burstRef]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return said;
}

/** A few pixels in the agent's colors burst from the card when a step is done (none with reduced motion). */
function burst(cv: HTMLCanvasElement | null, color: string | undefined, big: boolean) {
  if (!cv || typeof matchMedia === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = cv.getBoundingClientRect();
  const W = Math.round(r.width / 3);
  const H = Math.round(r.height / 3);
  const g = cv.getContext("2d");
  if (!W || !H || !g) return;
  cv.width = W;
  cv.height = H;
  const [top, bottom] = gradientOf(color);
  const tones = [top, bottom, "#ffffff", "#ffd36b"];
  const ps = Array.from({ length: big ? 90 : 34 }, () => ({
    x: W / 2,
    y: H * 0.62,
    vx: (Math.random() - 0.5) * (big ? 3.2 : 2.2),
    vy: -Math.random() * (big ? 3.4 : 2.4) - 0.6,
    c: tones[Math.floor(Math.random() * tones.length)] ?? top,
    s: Math.random() < 0.3 ? 2 : 1,
  }));
  let frame = 0;
  const step = () => {
    if (!cv.isConnected) return;
    g.clearRect(0, 0, W, H);
    frame++;
    for (const p of ps) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.09;
      g.fillStyle = p.c;
      g.globalAlpha = Math.max(0, 1 - frame / 70);
      g.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s);
    }
    if (frame < 70) requestAnimationFrame(step);
    else g.clearRect(0, 0, W, H);
  };
  requestAnimationFrame(step);
}

/* ---------- The small dialogs behind the buttons: one step each, the suggestion marked ---------- */

export function StepDialog({
  title,
  description,
  wide,
  ok,
  okDisabled,
  busy,
  onOk,
  onClose,
  note,
  cancel = true,
  children,
}: {
  title: string;
  description?: string;
  wide?: boolean;
  ok: string;
  okDisabled?: boolean;
  busy: boolean;
  onOk: () => void;
  onClose: () => void;
  note?: ReactNode;
  /** False when its one button already closes it (nothing to save): no Cancelar beside it. */
  cancel?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={title}
      description={description}
      closeLabel={t("common.close")}
      size={wide ? "md" : "sm"}
      className="setup-dlg"
    >
      <DialogBody className="setup-dlg__body">{children}</DialogBody>
      <DialogFooter note={note}>
        {cancel && (
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
        )}
        <Button variant="primary" onClick={onOk} disabled={okDisabled} loading={busy}>
          {ok}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/** Saves a step's choice, then confirms the step; a failure says why and keeps the dialog. */
export function useStepSave(agent: Agent, step: AgentSetupStep, onSaved: () => void) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const confirm = useConfirmSetup(org.id, agent.id);
  const [busy, setBusy] = useState(false);
  const run = async (save: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await save();
      await confirm.mutateAsync(step);
      onSaved();
    } catch (e) {
      toast.show(errorText(t, e), "error");
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** "O que o Leo pode usar": the workspace's apps, its role's marked; reading never changes anything. */
function AppsDialog({
  agent,
  connectors,
  onClose,
  onSaved,
}: {
  agent: Agent;
  connectors: AccessResource[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const items = useConnectedById();
  const setLevels = useSetLevels();
  const g = agentGrammar(agent.name);
  const suggested = setupApps(agent.setup);
  const suggestionOf = (r: AccessResource) => (r.connector ? suggested[r.connector] : undefined);
  // The role's apps first, each at its suggestion while it has none yet; the rest as they are.
  const ordered = [...connectors.filter(suggestionOf), ...connectors.filter((r) => !suggestionOf(r))];
  const [levels, setLevelsDraft] = useState<Record<string, LevelState>>(() =>
    Object.fromEntries(
      connectors.map((r) => {
        const now = levelOf(r);
        const wish = suggestionOf(r);
        return [r.id, now === "none" && wish && r.levels.includes(wish) ? wish : now];
      }),
    ),
  );
  const { busy, run } = useStepSave(agent, "apps", onSaved);
  const level = (r: AccessResource) => levels[r.id] ?? "none";
  const count = connectors.filter((r) => level(r) !== "none").length;
  const save = () =>
    run(async () => {
      const changes: Record<string, Level> = {};
      for (const r of connectors) {
        const l = level(r);
        if (l !== "custom" && l !== levelOf(r)) changes[r.id] = l;
      }
      if (Object.keys(changes).length > 0) await setLevels.mutateAsync({ agentId: agent.id, changes });
    });
  // Every other app: the app store, over this dialog.
  const toConnectors = useOpenAppStore();
  // The card's apps not connected here yet (ADR 0164): each connects right here, then shows above at its level.
  const catalog = useCatalog();
  const [flow, setFlow] = useState<FlowState | null>(null);
  const toConnect = Object.keys(suggested)
    .filter((id) => !connectors.some((r) => r.connector === id))
    .flatMap((id) => {
      const def = catalog.data?.connectors.find((d) => d.id === id && d.available && !d.soon);
      return def ? [def] : [];
    });
  return (
    <>
      <StepDialog
        title={t("agentSetup.apps.title", g)}
        description={
          sensitiveAsks(approvalsLevelOf(agent))
            ? t("agentSetup.apps.desc")
            : t("common.joinSentences", { a: t("agentSetup.firstRun.apps.read"), b: actsAloneLine(t, agent) })
        }
        wide
        ok={count ? t("agentSetup.apps.ok", { count }) : t("agentSetup.apps.okNone")}
        busy={busy}
        onOk={() => void save()}
        onClose={onClose}
      >
        {toConnect.length > 0 && (
          <ul className="setup-apps" aria-label={t("agentSetup.suggested")}>
            {toConnect.map((def) => (
              <li key={def.id} className="setup-apps__row">
                <ConnectorIcon def={def} label={connectorName(t, def)} />
                <b>{connectorName(t, def)}</b>
                <small>{t("agentSetup.suggested")}</small>
                <Button size="sm" onClick={() => setFlow({ step: 0, def })}>
                  {t("agentSetup.firstRun.apps.connect")}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {ordered.length === 0 ? (
          toConnect.length === 0 && (
            <p className="small muted">{t(modeKey(org, "agentSetup.apps.empty"), { org: org.name })}</p>
          )
        ) : (
          <ul className="level-list setup-dlg__apps" aria-label={t("access.kind.connectors")}>
            {ordered.map((r) => {
              const name = resourceName(t, r, items);
              const personal = Boolean(r.connectionId && items.get(r.connectionId)?.ownerUserId);
              return (
                <LevelRow
                  key={r.id}
                  icon={<ResourceIcon resource={r} items={items} name={name} />}
                  name={name}
                  {...(personal ? { hint: t("connectors.personal.worksWhenAsked") } : {})}
                  asks={asksAt(r, level(r), agent.approvalsLevel).map((x) => toolLabel(t, r, x))}
                  levels={r.levels}
                  value={level(r)}
                  onChange={(l) => setLevelsDraft((d) => ({ ...d, [r.id]: l }))}
                  tag={
                    personal ? (
                      <PersonalChip />
                    ) : suggestionOf(r) ? (
                      <span className="setup-tag">{t("agentSetup.suggested")}</span>
                    ) : undefined
                  }
                />
              );
            })}
          </ul>
        )}
        <Button variant="ghost" size="sm" icon="plus" className="setup-dlg__add" onClick={() => toConnectors()}>
          {t("connectors.add")}
        </Button>
      </StepDialog>
      {/* Signing in elsewhere comes back to this conversation. */}
      <ConnectFlow
        flow={flow}
        onChange={setFlow}
        onClose={() => setFlow(null)}
        returnTo={typeof window === "undefined" ? undefined : appStoreReturn(window.location.pathname)}
      />
    </>
  );
}

/** "Onde o Leo trabalha": the channels this person may put it in, its role's marked; its DM always counts. */
function WhereDialog({ agent, onClose, onSaved }: { agent: Agent; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const api = useApi();
  const qc = useQueryClient();
  const detail = useAgentDetail(org.id, agent.id);
  const visible = useVisibleChannels();
  const g = agentGrammar(agent.name);
  const role = setupRole(agent.setup);
  const placeable = visible.list.filter((c) => addsAgentsTo(c, me.user.id, org));
  const placeableIds = new Set(placeable.map((c) => c.id));
  const current = (detail.data?.channels ?? []).filter((c) => placeableIds.has(c.id)).map((c) => c.id);
  const suggested = new Set(suggestedChannels(role, placeable));
  const [picked, setPicked] = useState<Set<string>>(() => new Set(current.length ? current : suggested));
  const { busy, run } = useStepSave(agent, "where", onSaved);
  const save = () =>
    run(async () => {
      const wanted = [...picked];
      if (wanted.length === current.length && wanted.every((id) => current.includes(id))) return;
      // The PUT replaces the list: start from what the server has now (its DMs, channels this person can't see).
      const now = await api.agents.channels(org.id, agent.id);
      await api.agents.setChannels(org.id, agent.id, channelsAfter(now, current, wanted));
      await qc.invalidateQueries({ queryKey: keys.agentDetail(org.id, agent.id) });
    });
  const only = placeable.find((c) => picked.has(c.id));
  const ok =
    picked.size === 0
      ? t("agentSetup.where.okNone")
      : picked.size === 1 && only
        ? t("agentSetup.where.okOne", { channel: `#${only.name}` })
        : t("agentSetup.where.ok", { count: picked.size });
  const order = [...placeable.filter((c) => suggested.has(c.id)), ...placeable.filter((c) => !suggested.has(c.id))];
  return (
    <StepDialog
      title={t("agentSetup.where.title", g)}
      description={t("agentSetup.where.desc")}
      ok={ok}
      busy={busy}
      okDisabled={!detail.isSuccess}
      onOk={() => void save()}
      onClose={onClose}
    >
      {order.length === 0 ? (
        <p className="small muted">{t("newAgent.noChannels")}</p>
      ) : (
        // biome-ignore lint/a11y/useSemanticElements: checkboxes that read their group's name, not a fieldset
        <div className="setup-dlg__list" role="group" aria-label={t("newAgent.channels")}>
          {order.map((c) => {
            const id = `setup-ch-${c.id}`;
            return (
              <label key={c.id} htmlFor={id} className="setup-check">
                <Checkbox
                  id={id}
                  checked={picked.has(c.id)}
                  onCheckedChange={(on) =>
                    setPicked((p) => {
                      const next = new Set(p);
                      if (on) next.add(c.id);
                      else next.delete(c.id);
                      return next;
                    })
                  }
                />
                <span className="setup-check__text">
                  <b>
                    {`#${c.name}`}
                    {suggested.has(c.id) && <span className="setup-tag">{t("agentSetup.suggested")}</span>}
                  </b>
                  {c.topic && <span>{c.topic}</span>}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </StepDialog>
  );
}

/** "Quem fala com o Leo": who may talk to it, the people and roles picked, its owner (admins). */
function WhoDialog({ agent, onClose, onSaved }: { agent: Agent; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const dir = useDirectory(org.id);
  const update = useUpdateAgent(org.id, agent.id);
  const widen = useWidenAudience(org.id, agent.id);
  const asks = useWidenAsk(agent);
  const confirm = useConfirmSetup(org.id, agent.id);
  const admin = managesAgent(agent);
  const g = agentGrammar(agent.name);
  const planKind = agent.brain && agent.brain.kind !== "model" ? agent.brain.kind : null;
  const brain = useAgentBrain(org.id, agent.id, planKind !== null).data;
  const saved = audienceOf(agent);
  const [audience, setAudience] = useState<AgentAudience>(saved);
  // A person's id, a role's `role:<id>` or `NO_OWNER` (ADR 0085, addendum of 2026-11-21).
  const [ownerId, setOwnerId] = useState(ownerValueOf(agent, NO_OWNER));
  const [share, setShare] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const { ownerUserId: owner, ownerRoleId } = ownerPatchOf(ownerId, NO_OWNER);
  const ownerRole = ownerRoleId ? dir.roleName(ownerRoleId) : undefined;
  const owned = Boolean(owner || ownerRoleId);
  const valid =
    audience.mode === "everyone" ||
    owned ||
    (audience.mode === "people" && audience.userIds.length + (audience.roleIds ?? []).length > 0);
  const shareOn = share ?? (brain ? !brain.onlyOwner : false);
  const problem = valid
    ? undefined
    : audience.mode === "owner"
      ? t("audience.modeText.noOwner")
      : t("audience.pickSomeone");
  const planOwner = dir.memberById.get(agent.ownerUserId ?? "")?.name.split(" ")[0];
  const save = async () => {
    setBusy(true);
    try {
      // A person or a role (ADR 0085, addendum of 2026-11-21): the server clears the other one.
      if (owner !== (agent.ownerUserId ?? null) || ownerRoleId !== (agent.ownerRoleId ?? null))
        await update.mutateAsync(ownerRoleId ? { ownerRoleId } : { ownerUserId: owner });
      if (!sameAudience(audience, saved)) {
        // The one save that asks first when it takes mailboxes away or opens someone else's plan (`useWidenAsk`).
        const next = audiencePatch(audience);
        if (!(await widen.saveAsync(next, asks.ask(next)))) return;
      }
      if (planKind && brain && share !== null && share === brain.onlyOwner) {
        await api.agents.setBrain(org.id, agent.id, { onlyOwner: !share });
        await qc.invalidateQueries({ queryKey: keys.agentBrain(org.id, agent.id) });
      }
      await confirm.mutateAsync("who");
      onSaved();
    } catch (e) {
      toast.show(errorText(t, e), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <StepDialog
      title={t("audience.title", g)}
      ok={t("common.save")}
      busy={busy}
      okDisabled={!valid}
      onOk={() => void save()}
      onClose={onClose}
    >
      <AudienceChoice
        value={audience}
        onChange={setAudience}
        ownerUserId={owner}
        ownerRoleId={ownerRoleId}
        agentName={agent.name}
        idPrefix="setup-audience"
        onPlan={planKind !== null}
      />
      {problem && (
        <span className="newag__err" role="alert">
          <Icon name="info" size={14} />
          {problem}
        </span>
      )}
      {planKind && brain && audience.mode !== "owner" && (
        <PlanReplies
          agent={agent.name}
          owner={brain.canUsePlans ? undefined : planOwner}
          on={shareOn}
          onChange={setShare}
          disabled={!brain.canEdit}
          brain={planKind}
          coding={planOf(agent.brain?.provider)}
        />
      )}
      {asks.dialog}
      {admin && (
        <Field
          label={t("newAgent.owner")}
          hint={{
            name: t("common.about", { label: t("newAgent.owner") }),
            text: ownerRole ? t("newAgent.ownerRoleHelp", { ...g, role: ownerRole }) : t("agentSetup.who.ownerHelp", g),
          }}
        >
          <OwnerSelect value={ownerId} onChange={setOwnerId} members={dir.members} meId={me.user.id} />
        </Field>
      )}
    </StepDialog>
  );
}

/** "Como o Leo trabalha": its instructions, its monthly limit when it pays per use, its model under "Mais opções". */
function HowDialog({ agent, onClose, onSaved }: { agent: Agent; onClose: () => void; onSaved: () => void }) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const myRoleIds = useMyRoleIds();
  const update = useUpdateAgent(org.id, agent.id);
  const models = useModels();
  const credentials = useCredentials(org.id, can(org, "manage_credentials"));
  const platform = usePlatformKey(org.id);
  const detail = useAgentDetail(org.id, agent.id);
  const g = agentGrammar(agent.name);
  const onApi = !agent.brain || agent.brain.kind === "model";
  // Whoever edits it saves its instructions; its budget and model as the server's `updateAgent` takes them (ADR 0085
  // addendum of 2026-11-17): money only from who manages it (its own limit, else the workspace's), its API model also
  // from its owner. A save with a field the person may not change would be refused whole.
  const manages = managesAgent(agent);
  const seesBudget = onApi && manages && agent.monthlyBudgetUsd !== undefined;
  const picksModel = onApi && (manages || ownsAgentAs(agent, me.user.id, myRoleIds));
  const [instructions, setInstructions] = useState(agent.instructions);
  const [budget, setBudget] = useState(agent.monthlyBudgetUsd == null ? "" : String(agent.monthlyBudgetUsd));
  const [model, setModel] = useState(agent.model);
  const { busy, run } = useStepSave(agent, "how", onSaved);
  const typed = budget.trim().replace(",", ".");
  const amount = typed === "" ? null : Number(typed);
  const budgetOk = amount === null || (Number.isFinite(amount) && amount >= 0);
  const list = modelOptions(
    t,
    i18n.language,
    modelChoices(models.data?.models ?? [], credentials.data ?? [], platform.data ?? false),
  );
  const save = () =>
    run(async () => {
      const patch: Parameters<typeof update.mutateAsync>[0] = {};
      if (instructions !== agent.instructions) patch.instructions = instructions;
      if (seesBudget && amount !== (agent.monthlyBudgetUsd ?? null)) patch.monthlyBudgetUsd = amount;
      if (picksModel && model !== agent.model) patch.model = model;
      if (Object.keys(patch).length > 0) await update.mutateAsync(patch);
    });
  const fallback = detail.data?.defaultBudgetUsd;
  return (
    <StepDialog
      title={t("agentSetup.how.title", g)}
      description={t(modeKey(org, "agentSetup.how.desc"))}
      ok={t("common.save")}
      busy={busy}
      okDisabled={!budgetOk}
      onOk={() => void save()}
      onClose={onClose}
    >
      <Field label={t("agentSetup.how.instructions")}>
        <Textarea
          className="setup-dlg__instr"
          rows={6}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
        />
      </Field>
      {seesBudget && (
        <Field
          label={t("agentSetup.how.budget")}
          hint={{
            name: t("common.about", { label: t("agentSetup.how.budget") }),
            text: t("agentSetup.how.budgetHelp", g),
          }}
          error={budgetOk ? undefined : t("agent.budgetInvalid")}
        >
          <AffixInput
            prefix={usdSign(i18n.language)}
            inputMode="decimal"
            className="setup-dlg__budget"
            value={budget}
            placeholder={fallback !== undefined ? String(fallback) : undefined}
            onChange={(e) => setBudget(e.target.value)}
          />
        </Field>
      )}
      {picksModel && (
        <Disclosure summary={t("agentSetup.how.more")} className="setup-dlg__more">
          <Field
            label={t("agentSetup.how.model")}
            hint={{ name: t("common.about", { label: t("agentSetup.how.model") }), text: t("brain.auto.hint") }}
          >
            <ModelSelect
              aria-label={t("agentSetup.how.model")}
              value={model}
              onChange={setModel}
              options={[
                { value: AUTO, label: t("brain.auto.label"), description: t("brain.auto.hint") },
                ...(model === AUTO || list.some((o) => o.value === model) ? [] : [{ value: model, label: model }]),
                ...list,
              ]}
            />
          </Field>
        </Disclosure>
      )}
    </StepDialog>
  );
}
