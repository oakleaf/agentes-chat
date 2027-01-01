import type { AgentAudience, ConnectorDef } from "@agenteschat/client";
import {
  keys,
  useAgentGroupAction,
  useAgentGroups,
  useAgentProposal,
  useAiChoice,
  useAllAgents,
  useCatalog,
  useChannels,
  useCreateAgent,
  useDenyAgentProposal,
  useDms,
  useMailAccounts,
  useMembers,
  useSkill,
  useSkills,
} from "@agenteschat/client";
import { type Level, saveLevels } from "@agenteschat/client/lib/access-levels";
import { proposedAudience } from "@agenteschat/client/lib/action-cards";
import type { AiChoice } from "@agenteschat/client/lib/ai-choice";
import { audiencePatch, PRIVATE_AUDIENCE, startingAudience } from "@agenteschat/client/lib/audience";
import { personalServesAgents } from "@agenteschat/client/lib/connected";
import { setDraftFor } from "@agenteschat/client/lib/drafts";
import { errorText as failureText } from "@agenteschat/client/lib/errors";
import { FIELD_LIMITS } from "@agenteschat/client/lib/field-limits";
import { agentGrammar } from "@agenteschat/client/lib/grammar";
import { useHeldWhile } from "@agenteschat/client/lib/hold";
import { choiceOf, defaultPolicy, toMailLevel } from "@agenteschat/client/lib/mail";
import { addsAgentsTo, can } from "@agenteschat/client/lib/permissions";
import { rightHandOf } from "@agenteschat/client/lib/right-hand";
import { connectorName, scopeText } from "@agenteschat/client/lib/scopes";
import { skillsToGive } from "@agenteschat/client/lib/skills";
import { isPersonal } from "@agenteschat/client/lib/workspace-mode";
import {
  type AgentAppearance,
  type AgentColor,
  agentTones,
  Button,
  ChipButton,
  codeAndBold,
  cx,
  Dialog,
  DialogBody,
  DialogFooter,
  Disclosure,
  Field,
  Icon,
  LimitLine,
  limitShown,
  mailLocalPart,
  OptionList,
  overLimit,
  PixelSky,
  pixelBurst,
  playAgentReaction,
  prefersReducedMotion,
  randomAppearance,
  SettingRow,
  Switch,
  setGaze,
  spriteTone,
  Textarea,
  useAutoGrow,
  useScrollEdges,
} from "@agenteschat/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  type KeyboardEvent,
  lazy,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useApi } from "@/api/context";
import { useConnectedById } from "@/components/AccessLevels";
import { AUDIENCE_ICON, NewAudience } from "@/components/AgentAudience";
import { AgentAvatar } from "@/components/AgentAvatar";
import { LookPicker } from "@/components/AgentFields";
import { AiChoicePicker, rowMark, rowOfChoice } from "@/components/ai/AiChoice";
import { ConnectFlow, type FlowState } from "@/components/ConnectFlow";
import { ConnectorIcon } from "@/components/ConnectorIcon";
import { useConnectAi } from "@/components/connect-ai-context";
import { MailIcon } from "@/components/MailConnect";
import { useMediaQuery } from "@/components/NavDrawer";
import { useOrg } from "@/components/org-context";
import { SectorSelect } from "@/components/SectorSelect";
import { agentCoverGround, agentCoverOptions, facePool } from "@/components/Sky";
import { useTextLimit } from "@/hooks/useTextLimit";
import { fullLook, lookOf } from "@/lib/look";
import {
  BLANK_LOOK,
  type CardLevel,
  cardLevelFor,
  freeHandle,
  handleForName,
  NAMED_CREATE,
  PERSONAL_STARTERS,
  type PersonalStarter,
  presetChannels,
  ROLE_DEFAULTS,
  ROLE_GROUPS,
  type RoleGroupId,
  type RoleId,
  savePart,
  starterApps,
  startLevelFor,
  takenHandles,
} from "@/lib/new-agent";
import { proposedRoutineWhen } from "@/lib/recurrence";
import { softBreaks } from "@/lib/soft-breaks";
import { useToast } from "@/lib/toast";
import { AgentStage } from "./AgentStage";
import { AppsPickerDialog } from "./AppsPicker";
import { ChannelDialog, type ProposalChange, type ProposalLater, ProposalSide, RoutineDialog } from "./ProposalReview";
import { useStageTip } from "./stage-tips";
import { useNewAgentBrain } from "./useNewAgentBrain";

/** The one picker's target here: nothing is saved before the agent exists. */
const NEW_AGENT = { kind: "newAgent" } as const;

import "../team-plan.css";
import "./new-agent-card.css";
import { type Flight, forgetReturn, type NewAgentRequest, RESUME_PARAM, saveForReturn } from "./new-agent-context";

export { NEW_AGENT_EVENT } from "./events";
export {
  CreateAgentButton,
  CreateAgentLink,
  type Flight,
  NewAgentProvider,
  type NewAgentRequest,
  useNewAgent,
} from "./new-agent-context";

/** "Trazer agentes de outro app", loaded when it opens: every app's reader stays out of the app's first load. */
const ImportAgentsDialog = lazy(() => import("./ImportAgentsDialog").then((m) => ({ default: m.ImportAgentsDialog })));

/*
 * A new agent (ADR 0164): one dialog for every way in, in three steps (its addendum of 2026-12-13), each beside the
 * agent on its stage (`AgentStage`): the agent in the middle of its sky, introducing itself in a bubble over it, its
 * badge under it with its AI and apps. First how it starts: a new agent of one's own, the first choice, or a
 * ready-made starting point (a personal workspace's starters, a team's roles by area), each shown on the stage as it is
 * pointed at. Then its AI and the apps it will use. Last the agent itself, in plain fields beside it: its name and role,
 * what it does in its own voice (its bubble), how it works (its instructions), and its look, tried on by pointing.
 * Creating it flies it to its row in the sidebar and opens its chat, whose checklist asks only for what is missing
 * (first tasks and the apps still to connect included). An agent's proposal, reviewed with "Edit first", is one card
 * beside the proposal, edited in place on it.
 */

/** The new agent's steps: how it starts, its AI and apps, the agent itself. */
type Stage = "start" | "setup" | "card";
const STAGES: readonly Stage[] = ["start", "setup", "card"];

type Look = Required<AgentAppearance>;
type LookPatch = Partial<Look>;
type TeamRole = Exclude<RoleId, "custom">;
/** A starting point: from scratch, a personal starter or a team's ready-made role; or an agent's proposal, reviewed. */
export type Pick = "zero" | "proposal" | PersonalStarter["id"] | TeamRole;

export interface Draft {
  name: string;
  /** Its role (the cargo under its name); unset, its starting point's. */
  role?: string;
  /** Its department (`agent_groups`); unset, none. */
  groupId?: string | null;
  /** What it does, in its own voice: its bubble on the card, its first message, its setup's `hello`. */
  what: string;
  look: Look;
  /** The connected apps it gets at once, at their levels (catalog ids). */
  apps: Record<string, CardLevel>;
  /** The skills it opens when needed (library ids); null: its starting point's suggestions, as they load. */
  skills: string[] | null;
  /** How it works: its instructions, edited on the card. */
  instructions: string;
  /** Whether it gets an email address that is on; unset, as the workspace has it for new agents. */
  email?: boolean;
  /** Who talks to it; unset, only its creator. */
  audience?: AgentAudience;
  /** A proposal's own lines: the channels it joins (ids), the asker's mailboxes at their levels, its routine kept. */
  channels?: string[];
  mail?: Record<string, CardLevel>;
  routine?: boolean;
}

/** The ready-made words of a starting point: a personal starter's (`teamTemplates.agents`) or a role's. */
const isStarter = (pick: Pick): pick is PersonalStarter["id"] => PERSONAL_STARTERS.some((s) => s.id === pick);
const starterOf = (pick: Pick) => PERSONAL_STARTERS.find((s) => s.id === pick);
const roleOf = (pick: Pick): RoleId | null => (pick === "zero" || pick === "proposal" || isStarter(pick) ? null : pick);
const GROUP_ICON: Record<RoleGroupId, "code" | "members" | "layers"> = {
  tech: "code",
  customers: "members",
  operations: "layers",
};
/**
 * The skills each starting point opens when needed, as the team templates name them (`teamTemplates.skills.{key}`),
 * matched in the workspace's library by name, best effort.
 */
const SKILL_SUGGESTIONS: Partial<Record<Pick, readonly string[]>> = {
  clara: ["schedule"],
  rui: ["proposal", "dunning"],
  dev: ["review"],
  qa: ["review"],
  support: ["voice", "answers"],
  sales: ["proposal", "voice"],
  marketing: ["voice"],
  content: ["voice"],
  finance: ["dunning"],
  assistant: ["schedule"],
};
/**
 * Where two columns don't fit side by side (ADR 0164, narrow screens), one at a time: the agent over its step's
 * fields, a proposal under its card. The dialog is the viewport less 32px (a sheet from 640 down), and side by side
 * needs about 440 and 420 with the gap, inside the dialog's 20px insets.
 */
export const NEW_AGENT_STEPS_QUERY = "(max-width: 959px)";
/** The old form's helpers for instructions, reused on the card (`newAgent.tips.{tip}`). */
const TIPS = ["do", "avoid", "help"] as const;
/** The apps a proposal says its agent needs and the workspace hasn't connected, for its chat's checklist (read). */
const laterApps = (draft: { later?: string[] }): Record<string, CardLevel> =>
  Object.fromEntries((draft.later ?? []).map((id) => [id, "read" as const]));
/** The server keeps at most this many apps in a new agent's setup (`SETUP_APPS_MAX`, ADR 0164). */
const SETUP_APPS_MAX = 12;
/** Name ideas for an agent from scratch, by what it will do (`newAgentCard.names.{theme}` and its `…Words`). */
const NAME_THEMES = ["agenda", "money", "travel", "training", "study", "clients"] as const;
/** A name or a title as a comparable slug ("Tom de voz" → "tom-de-voz"). */
const norm = (text: string) =>
  text
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
/** The words a text shares with another, by their first five letters (a rough "parecido"). */
const stems = (text: string) =>
  new Set(
    text
      .toLocaleLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4)
      .map((w) => w.slice(0, 5)),
  );

export function NewAgentDialog({
  request,
  onClose,
  onCreated,
}: {
  request: NewAgentRequest;
  onClose: () => void;
  onCreated: (flight: Flight | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const tt = t as unknown as (key: string, o?: Record<string, unknown>) => string;
  const { org, me } = useOrg();
  const api = useApi();
  const toast = useToast();
  const navigate = useNavigate();
  const personal = isPersonal(org);
  const managesAgents = can(org, "manage_agents");
  // Every agent, unlisted ones too: a new one takes neither their names nor their handles.
  const agents = useAllAgents(org.id);
  const members = useMembers(org.id);
  const catalog = useCatalog();
  const connected = useConnectedById();
  const channels = useChannels(org.id);
  const dms = useDms(org.id);
  const library = useSkills(org.id);
  const create = useCreateAgent(org.id);
  const sectors = useAgentGroups(org.id).data ?? [];
  const groupAction = useAgentGroupAction(org.id);
  // "Edit first" on an agent's proposal: the list's place holds the proposal; it starts on the AI it suggests.
  const review = request.proposal ?? null;
  const proposed = review?.card.params.draft;
  const live = useAgentProposal(org.id, review?.messageId ?? null);
  const deny = useDenyAgentProposal(org.id);
  const mailboxes = useMailAccounts(org.id);
  const [aiPick, setAiPick] = useState<AiChoice | null>(null);
  const brain = useNewAgentBrain(
    request.accountId ?? (proposed?.ai.kind === "account" ? proposed.ai.accountId : undefined),
    aiPick,
  );
  const connectAi = useConnectAi();
  // Over this form: what is added there thinks for the agent being made.
  const addAi = () => connectAi?.open({ forNewAgent: true, onAdded: setAiPick });
  // The rows "Quem pensa" shows, for its choice's mark on the stage.
  const aiChoice = useAiChoice(org.id, NEW_AGENT);
  const qc = useQueryClient();

  const picks: Pick[] = useMemo(
    () =>
      review
        ? ["proposal"]
        : ["zero", ...(personal ? PERSONAL_STARTERS.map((s) => s.id) : ROLE_GROUPS.flatMap((g) => [...g.roles]))],
    [personal, review],
  );
  const back = request.resume && picks.includes(request.resume.sel) ? request.resume : null;
  // A new agent of one's own is the first choice, picked as the dialog opens.
  const [sel, setSel] = useState<Pick>(back?.sel ?? (review ? "proposal" : "zero"));
  const [drafts, setDrafts] = useState<Partial<Record<Pick, Draft>>>(() => {
    // Back from connecting an app: the cards as they were, that app on the one being made.
    if (!back) return {};
    const all = Object.fromEntries(
      Object.entries(back.drafts).map(([k, d]) => [k, { ...d, instructions: d?.instructions ?? "" }]),
    ) as Partial<Record<Pick, Draft>>;
    const d = all[back.sel];
    const level = back.connected ? (cardLevelFor(personal, roleOf(back.sel), back.connected) ?? "read") : null;
    if (d && back.connected && level) all[back.sel] = { ...d, apps: { ...d.apps, [back.connected]: level } };
    return all;
  });
  const [lookOpen, setLookOpen] = useState(false);
  // Which way the person last went (a step, the look's fitting room and back): the column that comes in slides from
  // that side. None as the dialog opens, which comes in by itself.
  const [enter, setEnter] = useState<"forward" | "back" | null>(null);
  // One column where two don't fit side by side.
  const steps = useMediaQuery(NEW_AGENT_STEPS_QUERY);
  // A new agent's step (a proposal is one card); back from a provider's page, the apps' step it was connected from.
  // Going back and forth keeps the pick and every card's edits.
  const staged = review === null;
  const [stage, setStage] = useState<Stage>(back ? "setup" : "start");
  const onCard = !staged || stage === "card";
  const [preview, setPreview] = useState<LookPatch | null>(null);
  const [picking, setPicking] = useState(false);
  // An app being connected from the picker: it lands on the card once it shows as connected.
  const [flow, setFlow] = useState<FlowState | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [appOpen, setAppOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [addingSkills, setAddingSkills] = useState(false);
  const [skillOpen, setSkillOpen] = useState<string | null>(null);
  // A proposal's: its first task (what "Create and try it" puts in its chat), its channels, mailboxes and routine opened.
  const [task, setTask] = useState(review?.firstTask ?? "");
  const [addingChannels, setAddingChannels] = useState(false);
  const [channelOpen, setChannelOpen] = useState<string | null>(null);
  const [mailOpen, setMailOpen] = useState<string | null>(null);
  const [routineOpen, setRoutineOpen] = useState(false);
  // Name ideas for an agent from scratch: which three show, and the one pointed at (tried on in the bubble).
  const [nameRoll, setNameRoll] = useState(0);
  const [tryName, setTryName] = useState<string | null>(null);
  // How it starts: the row pointed at, shown on the stage until the pointer leaves the list.
  const [peek, setPeek] = useState<Pick | null>(null);
  const cover = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const nameInput = useRef<HTMLTextAreaElement>(null);
  const whatInput = useRef<HTMLTextAreaElement>(null);
  const howInput = useRef<HTMLTextAreaElement>(null);
  const roleInput = useRef<HTMLTextAreaElement>(null);
  const body = useRef<HTMLDivElement>(null);

  // The catalog's apps by id, and the ones connected here (what a new agent may use at once).
  const defs = useMemo(() => new Map((catalog.data?.connectors ?? []).map((d) => [d.id, d])), [catalog.data]);
  const items = useMemo(() => [...connected.values()], [connected]);
  const connectedApps = useMemo(() => {
    const out = new Map<string, string>();
    for (const item of items) if (item.def && !item.custom && !out.has(item.def.id)) out.set(item.def.id, item.id);
    return out;
  }, [items]);

  /**
   * A starting point's card as it opens: its name, its voice, its look, its instructions and the apps it gets at once:
   * only the ones connected here, each at its level (who doesn't manage agents gives none). Its starting point's other
   * apps are suggested by its chat's checklist.
   */
  const fresh = (pick: Pick): Draft => {
    // A proposal as it came: its words, look and instructions, the apps it named at their levels, its channels, the
    // asker's mailboxes when they are mine (only a mailbox's owner gives an agent access to it), its routine.
    if (pick === "proposal" && proposed) {
      const given: Record<string, CardLevel> = {};
      if (managesAgents)
        for (const line of proposed.access) {
          const item = connected.get(line.connectionId);
          if (item?.def && !item.custom && !given[item.def.id]) given[item.def.id] = line.level;
        }
      return {
        name: proposed.name,
        // A card from before proposals said how the agent introduces itself: its role.
        what: proposed.hello ?? proposed.role,
        look: { ...BLANK_LOOK, ...(proposed.appearance ?? {}) } as Look,
        apps: given,
        skills: null,
        instructions: proposed.instructions,
        channels: [...proposed.channelIds],
        mail: Object.fromEntries(
          (proposed.mail ?? []).filter((m) => m.ownerUserId === me.user.id).map((m) => [m.accountId, m.level]),
        ),
        routine: Boolean(proposed.routine),
        audience:
          review?.audience ??
          startingAudience(review?.card ?? { forUserId: null }, me.user.id, proposedAudience(proposed)),
      };
    }
    const role = roleOf(pick);
    const starter = starterOf(pick);
    const apps: Record<string, CardLevel> = {};
    if (managesAgents)
      for (const appId of connectedApps.keys()) {
        const level = startLevelFor(role, appId);
        if (level) apps[appId] = level;
      }
    if (pick === "zero") return { name: "", what: "", look: { ...BLANK_LOOK }, apps, skills: null, instructions: "" };
    if (starter)
      return {
        name: starter.name,
        what: tt(`newAgent.hello.${starter.id}`),
        look: { ...starter.look },
        apps,
        skills: null,
        instructions: tt(`newAgent.starters.${starter.id}.instructions`),
      };
    const id = pick as TeamRole;
    return {
      name: tt(`newAgent.roles.${id}.agent`),
      what: tt(`newAgent.hello.${id}`),
      look: { ...ROLE_DEFAULTS[id].look } as Look,
      apps,
      skills: null,
      instructions: tt(`newAgent.roles.${id}.instructions`),
    };
  };
  const draft = drafts[sel] ?? fresh(sel);
  const audience = draft.audience ?? PRIVATE_AUDIENCE;
  // One deleted meanwhile is none.
  const sector = sectors.find((g) => g.id === draft.groupId);
  const groupId = sector?.id ?? null;
  const update = (patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [sel]: { ...draft, ...patch } }));
  const look: Look = preview ? { ...draft.look, ...preview } : draft.look;
  const name = draft.name.trim();
  const g = agentGrammar(name);
  const role = roleOf(sel);
  const starter = starterOf(sel);
  const reviewing = sel === "proposal" && proposed !== undefined;
  /** A starting point's role, as its card starts. */
  const roleNameOf = (pick: Pick) => {
    const r = roleOf(pick);
    const s = starterOf(pick);
    return r ? tt(`newAgent.roles.${r}.name`) : s ? tt(`teamTemplates.agents.${s.id}.role`) : "";
  };
  const roleName = reviewing ? proposed.role : roleNameOf(sel);
  // Its role as the card says it: its starting point's until it is changed there.
  const roleText = draft.role ?? roleName;
  const roleShown = roleText.trim();

  // Its skills: what its starting point suggests that the library has, and the ones on for new agents; hidden where
  // the library is empty or this server has none.
  const lib = skillsToGive(library.data ?? [], me.user.id);
  const skillsShown = library.isSuccess && lib.length > 0;
  const suggestedSkills = (pick: Pick) => {
    const titles = (SKILL_SUGGESTIONS[pick] ?? []).flatMap((k) => [k, norm(tt(`teamTemplates.skills.${k}.name`))]);
    return lib
      .filter((s) => s.defaultForNewAgents || titles.some((x) => x && (norm(s.name) === x || norm(s.name).includes(x))))
      .map((s) => s.id);
  };
  const chosenSkills = (draft.skills ?? suggestedSkills(sel)).filter((id) => lib.some((s) => s.id === id));
  const skillName = (id: string) => lib.find((s) => s.id === id)?.name ?? "";

  // Name ideas while an agent from scratch has none: a pool that fits what it will do, else the usual one.
  const takenNames = useMemo(
    () => new Set((agents.data ?? []).map((a) => a.name.trim().toLocaleLowerCase())),
    [agents.data],
  );
  const ideas = useMemo(() => {
    if (sel !== "zero" || draft.name.trim()) return [];
    const list = (key: string) =>
      tt(key)
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean);
    const words = draft.what.toLocaleLowerCase().split(/[^\p{L}0-9]+/u);
    const theme = NAME_THEMES.find((th) =>
      list(`newAgentCard.names.${th}Words`).some((k) => words.some((w) => w.startsWith(k.toLocaleLowerCase()))),
    );
    const pool = list(theme ? `newAgentCard.names.${theme}` : "newAgentCard.names.any").filter(
      (n) => !takenNames.has(n.toLocaleLowerCase()),
    );
    if (pool.length === 0) return [];
    const at = (nameRoll * 3) % pool.length;
    return [0, 1, 2].map((i) => pool[(at + i) % pool.length] ?? "").filter((n, i, all) => n && all.indexOf(n) === i);
  }, [sel, draft.name, draft.what, nameRoll, takenNames, tt]);

  // Its @: from the name; a taken one gets the next free one, and the card says so.
  const handles = useMemo(() => takenHandles(agents.data ?? [], members.data ?? []), [agents.data, members.data]);
  const taken = useHeldWhile(handles, busy);
  // A proposal keeps the @ it named while its name stays.
  const base = reviewing && name === proposed.name.trim() ? proposed.handle : handleForName(name);
  const isTaken = base !== "" && taken.has(base);
  const handle = isTaken ? freeHandle(base, taken) : base;

  // Where it works (a team's): its role's channels among mine, and the channel it was made from.
  const dmIds = useMemo(() => new Set((dms.data ?? []).map((d) => d.channelId)), [dms.data]);
  const mine = useMemo(
    () => (channels.data ?? []).filter((c) => c.isMember && !dmIds.has(c.id) && addsAgentsTo(c, me.user.id, org)),
    [channels.data, dmIds, me.user.id, org],
  );
  const joins = useMemo(() => {
    const ids = new Set<string>(role ? presetChannels(role, mine) : []);
    if (request.channelId) ids.add(request.channelId);
    return mine.filter((c) => ids.has(c.id));
  }, [role, mine, request.channelId]);

  // A starting point already made that sounds like what was written from scratch.
  const similar = useMemo(() => {
    if (sel !== "zero") return null;
    const words = stems(draft.what);
    if (words.size === 0) return null;
    let best: { pick: Pick; score: number } | null = null;
    for (const pick of picks.slice(1)) {
      const s = starterOf(pick);
      const text = s
        ? `${tt(`teamTemplates.agents.${s.id}.role`)} ${tt(`teamTemplates.agents.${s.id}.line`)}`
        : `${tt(`newAgent.roles.${pick}.name`)} ${tt(`newAgent.roles.${pick}.desc`)}`;
      const score = [...stems(text)].filter((w) => words.has(w)).length;
      if (score > 0 && (!best || score > best.score)) best = { pick, score };
    }
    return best?.pick ?? null;
  }, [sel, draft.what, picks, tt]);

  const nameOf = (pick: Pick) => {
    const d = drafts[pick];
    if (d?.name.trim()) return d.name.trim();
    const s = starterOf(pick);
    return s ? s.name : pick === "zero" ? "" : tt(`newAgent.roles.${pick}.agent`);
  };
  // A proposal's card: how it works grows with what's written, up to about eight lines (its CSS), then scrolls; its
  // role is one line that wraps when it is long, never cut. The boxes are there only with its look closed: measured
  // again each time they come back. The steps' fields are the kit's, which grow by themselves.
  useAutoGrow(howInput, draft.instructions, !staged && !lookOpen);
  useAutoGrow(roleInput, roleText, !staged && !lookOpen);
  /** One of the old form's helpers ("O que fazer"…): its line at the end, the cursor after it. */
  const addTip = (tip: (typeof TIPS)[number]) => {
    const line = t(`newAgent.tips.${tip}.text`, { name: me.user.name.split(/\s+/)[0] ?? me.user.name });
    const text = draft.instructions;
    update({ instructions: (text.trim() ? `${text.replace(/\s+$/, "")}\n` : "") + line });
    setTimeout(() => {
      const ta = howInput.current;
      ta?.focus();
      ta?.setSelectionRange?.(ta.value.length, ta.value.length);
    });
  };
  // The list and the card's body fade at an edge only while there is more to scroll that way.
  useScrollEdges(list, [picks.length, stage, steps]);
  useScrollEdges(body, [sel, lookOpen, draft, stage, steps]);

  const instructionsLimit = useTextLimit(FIELD_LIMITS.instructions);
  const tooLong = overLimit(draft.instructions, instructionsLimit);
  // How it works, a fold on the steps' card: closed on every starting point's card, open while its words are too long,
  // so what holds Create back is in sight.
  const [howOpen, setHowOpen] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new starting point's card starts with it closed
  useEffect(() => setHowOpen(false), [sel]);
  useEffect(() => {
    if (tooLong) setHowOpen(true);
  }, [tooLong]);
  const ready =
    name !== "" && handle !== "" && (sel !== "zero" || draft.what.trim() !== "") && !tooLong && roleShown.length <= 200;
  const react = () => playAgentReaction(REACTION, "up");
  const hopFrom = useRef<DOMRect | null>(null);
  // While words are typed into its bubble it looks at them.
  const gazeAt = (el: HTMLElement | null) => {
    const r = el?.getBoundingClientRect();
    if (r) setGaze({ x: r.left + r.width * 0.4, y: r.top + r.height / 2 });
  };
  const pick = (next: Pick, from?: HTMLElement | null) => {
    if (next === sel) return;
    setSel(next);
    setLookOpen(false);
    setPreview(null);
    // Picked with the pointer, it hops from its row into its own sky.
    if (from && !prefersReducedMotion()) hopFrom.current = from.getBoundingClientRect();
  };
  // Each step starts where the other left off: the list on the row it had, in sight; the next steps on their fields
  // (no keyboard pops up on a phone, unless from scratch its words come first). Never as the dialog opens: the dialog
  // itself has the focus then.
  const shown = useRef(stage);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on each step change
  useLayoutEffect(() => {
    if (!staged || shown.current === stage) return;
    shown.current = stage;
    if (stage === "start") {
      const row = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      row?.scrollIntoView?.({ block: "nearest" });
      row?.focus();
      return;
    }
    body.current?.scrollTo?.({ top: 0 });
    if (!(stage === "card" && sel === "zero" && !drafts.zero?.what)) body.current?.focus({ preventScroll: true });
  }, [stage]);
  /** The next step, or the one before. */
  const goTo = (to: Stage) => {
    setLookOpen(false);
    setPreview(null);
    // The list it was pointed on is gone: the stage shows the one picked.
    setPeek(null);
    if (to !== stage) setEnter(STAGES.indexOf(to) > STAGES.indexOf(stage) ? "forward" : "back");
    setStage(to);
  };
  /** The look's fitting room, in the fields' place: in from the right, the fields back from the left. */
  const showLook = (open: boolean) => {
    if (open !== lookOpen) setEnter(open ? "forward" : "back");
    setLookOpen(open);
    setPreview(null);
  };
  const stageAt = STAGES.indexOf(stage);
  const forward = () => goTo(STAGES[Math.min(STAGES.length - 1, stageAt + 1)] ?? "card");
  const backward = () => goTo(STAGES[Math.max(0, stageAt - 1)] ?? "start");
  /** A row chosen (a tap, a click, Enter on it): picked, and its AI and apps come next. */
  const choose = (next: Pick, from?: HTMLElement | null) => {
    pick(next, from);
    if (staged) goTo("setup");
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: after each pick
  useLayoutEffect(() => {
    const from = hopFrom.current;
    hopFrom.current = null;
    const to = hero.current;
    if (!from || !to) return;
    const r = to.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (r.left + r.width / 2);
    const dy = from.top + from.height / 2 - (r.top + r.height / 2);
    const k = from.width / (r.width || 1);
    to.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${k})` },
        { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 26}px) scale(${(1 + k) / 2})`, offset: 0.5 },
        { transform: "none" },
      ],
      { duration: 440, easing: "cubic-bezier(.3,.7,.2,1)" },
    ).finished.then(react, () => {});
  }, [sel, stage]);
  // From scratch, the words come first, once its card is shown.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when entering or selecting the card, not while editing
  useEffect(() => {
    if (onCard && sel === "zero" && !drafts.zero?.what && document.activeElement !== nameInput.current) {
      whatInput.current?.focus();
    }
  }, [sel, stage]);

  const setLook = (patch: LookPatch) => {
    update({ look: { ...draft.look, ...patch } });
    setPreview(null);
    react();
  };
  // The names' dice: a few names flash in the bubble like a slot machine, then three new ideas, and a hop.
  const rollNames = async () => {
    if (!prefersReducedMotion()) {
      for (let i = 0; i < 6; i++) {
        setTryName(ideas[i % Math.max(1, ideas.length)] ?? null);
        setNameRoll((r) => r + 1);
        await new Promise((r) => setTimeout(r, 55 + i * 16));
      }
    }
    setTryName(null);
    setNameRoll((r) => r + 1);
    react();
  };
  // Sortear: a few quick looks, then the one it keeps, with a hop and a burst.
  const shuffle = async () => {
    const spins = prefersReducedMotion() ? 1 : 7;
    let next = draft.look;
    for (let i = 0; i < spins; i++) {
      next = randomAppearance(next) as Look;
      setPreview(next);
      await new Promise((r) => setTimeout(r, 60 + i * 18));
    }
    setPreview(null);
    update({ look: next });
    react();
    burst(hero.current, next.color);
  };

  const submit = async () => {
    if (!ready || busy) {
      if (!name) nameInput.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const what = draft.what.trim();
      // How it works, as written on the card; from scratch with nothing there, what it does.
      const instructions = draft.instructions.trim() || what;
      // Its checklist suggests its starting point's apps its card couldn't start with (not connected yet, say) (a proposal's: the ones it said it needs),
      // then the card's (ADR 0164).
      const later = Object.entries(
        reviewing ? laterApps(proposed) : starterApps({ role, starter: starter?.id ?? null }),
      ).filter(([id]) => !draft.apps[id] && !(connectedApps.has(id) && (reviewing || startLevelFor(role, id))));
      const setupApps = Object.fromEntries([...later, ...Object.entries(draft.apps)].slice(0, SETUP_APPS_MAX));
      const agent = await create.mutateAsync({
        name,
        handle,
        role: roleShown,
        instructions,
        ...brain.input,
        // Its checklist suggests what its card said (ADR 0164).
        setup: {
          role,
          ...(starter ? { starter: starter.id } : {}),
          ...(what ? { hello: what } : {}),
          apps: setupApps,
        },
        ownerUserId: me.user.id,
        audience: audiencePatch(audience),
        appearance: draft.look,
        ...(org.agentMail && draft.email !== undefined ? { email: draft.email } : {}),
        // Made from a proposal: its card is marked created (ADR 0081).
        ...(reviewing && review ? { proposal: review.messageId, audienceChosen: true } : {}),
      });
      // The rest one part at a time: what fails is said, and it still ends on the new agent.
      const failures: unknown[] = [];
      await savePart(failures, () => brain.apply(agent.id));
      if (groupId)
        await savePart(failures, () => groupAction.mutateAsync({ type: "move", agentId: agent.id, groupId }));
      // A proposal's channels as the card shows them (only where I may put an agent), and the one its routine reports in
      // while the routine stays.
      const joinIds = reviewing
        ? [
            ...new Set([
              ...inChannels.map((c) => c.id),
              ...(draft.routine && proposed.routine?.reportsIn ? [proposed.routine.reportsIn] : []),
            ]),
          ]
        : joins.map((c) => c.id);
      if (joinIds.length > 0)
        await savePart(failures, () =>
          api.agents.setChannels(
            org.id,
            agent.id,
            joinIds.map((channelId) => ({ channelId })),
          ),
        );
      // The connected apps at the card's levels; one taken off the card goes to none.
      if (managesAgents) {
        const chosen: Record<string, Level> = {};
        for (const item of items) {
          // A custom server isn't on the card: it keeps the level its proposal gave it, else `createAgent`'s write.
          if (!item.def || item.custom) {
            const line = reviewing ? proposed?.access.find((a) => a.connectionId === item.id) : undefined;
            if (line) chosen[`connector:${item.id}`] = line.level;
            continue;
          }
          chosen[`connector:${item.id}`] = draft.apps[item.def.id] ?? "none";
        }
        if (Object.keys(chosen).length > 0) await savePart(failures, () => saveLevels(api, org.id, agent.id, chosen));
      }
      // A proposal's mailboxes of mine at the card's levels, with the default rules (every send asks).
      for (const [accountId, level] of Object.entries(draft.mail ?? {}))
        await savePart(failures, () =>
          api.mail.setAgent(org.id, agent.id, accountId, {
            level: toMailLevel(level),
            canDelete: false,
            policy: defaultPolicy(),
          }),
        );
      const skills = library.data ?? [];
      if (skills.length > 0)
        await savePart(failures, () =>
          api.skills.setForAgent(
            org.id,
            agent.id,
            skills.map((s) => ({ skillId: s.id, enabled: chosenSkills.includes(s.id) })),
          ),
        );
      // Its AI was set after it was made: what the workspace knew of who can think is from before it existed.
      void qc.invalidateQueries({ queryKey: keys.aiStatus(org.id) });
      if (failures.length > 0)
        toast.show(t("newAgent.partly", { ...agentGrammar(name), reason: failureText(t, failures[0]) }), "error");
      if (reviewing && review) {
        // The routine it came with, now that the agent is where it reports; the card says when it is made.
        if (draft.routine && proposed.routine)
          void api.agents
            .proposalRoutine(org.id, review.messageId)
            .catch((error) => toast.show(t("newAgent.routineNotMade", { reason: failureText(t, error) }), "error"));
        // "Create and try it": its first task waits in the composer of the chat that opens, unsent.
        if (task.trim()) setDraftFor(`agent:${agent.id}`, task.trim());
      }
      const from = hero.current?.getBoundingClientRect();
      onCreated(from && !prefersReducedMotion() ? { agentId: agent.id, look: draft.look, from } : null);
      void navigate({ to: "/org/$orgId/dm/agent/$agentId", params: { orgId: org.id, agentId: agent.id } });
    } catch (error) {
      toast.show(t("newAgentCard.failed", { reason: failureText(t, error) }), "error");
      setBusy(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    const target = e.target as HTMLElement;
    const typing = target.matches("input, textarea");
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !typing && list.current?.contains(target)) {
      e.preventDefault();
      const i = picks.indexOf(sel);
      const next = picks[Math.max(0, Math.min(picks.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))] ?? sel;
      pick(next);
      list.current?.querySelector<HTMLElement>(`[data-pick="${next}"]`)?.focus();
    } else if (e.key === "Enter" && !e.shiftKey && !target.matches("button, summary")) {
      // A button's Enter is its own, and a fold's head opens it.
      // In its instructions Enter is a new line; ⌘ or Ctrl with it still creates.
      if (target === howInput.current && !e.metaKey && !e.ctrlKey) return;
      // A list of the AI's own (its search) keeps its Enter.
      if (target.closest('[role="listbox"], [role="combobox"]') && !list.current?.contains(target)) return;
      e.preventDefault();
      if (!onCard) forward();
      else if (target === whatInput.current && !name) nameInput.current?.focus();
      else void submit();
    }
  };

  const appIds = Object.keys(draft.apps);
  const levelFor = (appId: string): CardLevel => cardLevelFor(personal, role, appId) ?? "read";
  const takeApp = (appId: string) => {
    update({ apps: { ...draft.apps, [appId]: levelFor(appId) } });
    react();
  };
  // Connecting from the picker: kept for the way back if the provider's page reloads the app.
  const connectApp = (def: ConnectorDef) => {
    saveForReturn({
      org: org.id,
      channelId: request.channelId ?? null,
      sel,
      drafts: { ...drafts, [sel]: draft },
      pending: def.id,
      proposal: review,
    });
    setPending(def.id);
    setFlow({ step: 0, def });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the app being connected shows as connected
  useEffect(() => {
    if (!pending || !connectedApps.has(pending)) return;
    if (managesAgents) takeApp(pending);
    setPending(null);
    forgetReturn();
  }, [pending, connectedApps]);
  const skillsLeft = lib.filter((s) => !chosenSkills.includes(s.id));
  const appName = (id: string) => {
    const def = defs.get(id);
    return def ? connectorName(t, def) : id;
  };
  const appIcon = (id: string) => <ConnectorIcon def={defs.get(id) ?? null} label={appName(id)} />;

  const howLabel = name ? t("newAgentCard.how", g) : t("newAgentCard.howBlank");
  const [importing, setImporting] = useState(false);

  // A proposal's channels: the ones it names (public ones I'm not in too) and mine, where I may put an agent.
  const offered = useMemo(
    () =>
      (channels.data ?? []).filter(
        (c) =>
          !dmIds.has(c.id) && (c.isMember || proposed?.channelIds.includes(c.id)) && addsAgentsTo(c, me.user.id, org),
      ),
    [channels.data, dmIds, proposed, me.user.id, org],
  );
  const inChannels = offered.filter((c) => draft.channels?.includes(c.id));
  const channelsLeft = offered.filter((c) => !draft.channels?.includes(c.id));
  const mailIds = Object.keys(draft.mail ?? {});
  const mailName = (id: string) =>
    mailboxes.data?.find((m) => m.id === id)?.address ?? proposed?.mail?.find((m) => m.accountId === id)?.address ?? "";
  const mailIcon = (id: string) => {
    const box = mailboxes.data?.find((m) => m.id === id);
    return box ? <MailIcon choice={choiceOf(box)} /> : <Icon name="mail" size={14} />;
  };
  const channelName = (id: string) => (channels.data ?? []).find((c) => c.id === id)?.name ?? "";

  // What the person changed from the proposal, each with its way back; and what waits for after it is created.
  const changes: ProposalChange[] = [];
  const afterRows: ProposalLater[] = [];
  if (reviewing) {
    const was = fresh("proposal");
    const level = (l: CardLevel | undefined) => (l ? tt(`newAgentCard.level.${l}`) : "");
    const changed = tt("newAgentCard.proposal.changes.changed");
    const added = tt("newAgentCard.proposal.changes.added");
    const removed = tt("newAgentCard.proposal.changes.removed");
    const lines = (now: Record<string, CardLevel>, before: Record<string, CardLevel>) =>
      [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((id) => now[id] !== before[id]);
    const toggled = (now: string[], before: string[]) =>
      [...new Set([...before, ...now])].filter((id) => now.includes(id) !== before.includes(id));
    const change = (key: string, icon: ReactNode, label: string, text: string, undo: Partial<Draft>) =>
      changes.push({ key, icon, label, change: text, undo: () => update(undo) });
    if (name !== was.name.trim())
      change("name", <Icon name="person" size={16} />, t("newAgentCard.name"), `${was.name} → ${name || "…"}`, {
        name: was.name,
      });
    if (roleShown !== roleName.trim())
      change("role", <Icon name="flag" size={16} />, t("agent.roleLabel"), `${roleName} → ${roleShown || "…"}`, {
        role: undefined,
      });
    if (sector)
      change("sector", <Icon name="members" size={16} />, t("agentGroups.group"), sector.name, { groupId: null });
    const talked = was.audience ?? PRIVATE_AUDIENCE;
    if (JSON.stringify(audiencePatch(audience)) !== JSON.stringify(audiencePatch(talked)))
      change("audience", <Icon name={AUDIENCE_ICON[audience.mode]} size={16} />, t("audience.section"), changed, {
        audience: talked,
      });
    if (draft.what.trim() !== was.what.trim())
      change("what", <Icon name="message" size={16} />, t("newAgentCard.what"), changed, { what: was.what });
    if (JSON.stringify(draft.look) !== JSON.stringify(was.look))
      change("look", <Icon name="smile" size={16} />, t("newAgentCard.look"), changed, { look: was.look });
    for (const id of lines(draft.apps, was.apps)) {
      const now = draft.apps[id];
      const before = was.apps[id];
      const apps = { ...draft.apps };
      if (before) apps[id] = before;
      else delete apps[id];
      change(
        `app:${id}`,
        appIcon(id),
        appName(id),
        !now ? removed : !before ? level(now) : `${level(before)} → ${level(now)}`,
        { apps },
      );
    }
    for (const id of lines(draft.mail ?? {}, was.mail ?? {})) {
      const now = draft.mail?.[id];
      const before = was.mail?.[id];
      const mail = { ...draft.mail };
      if (before) mail[id] = before;
      else delete mail[id];
      change(
        `mail:${id}`,
        mailIcon(id),
        mailName(id),
        !now ? removed : !before ? level(now) : `${level(before)} → ${level(now)}`,
        { mail },
      );
    }
    const suggestedThen = suggestedSkills("proposal");
    for (const id of toggled(chosenSkills, suggestedThen))
      change(
        `skill:${id}`,
        <Icon name="book" size={16} />,
        skillName(id),
        chosenSkills.includes(id) ? added : removed,
        { skills: chosenSkills.includes(id) ? chosenSkills.filter((x) => x !== id) : [...chosenSkills, id] },
      );
    const nowChannels = draft.channels ?? [];
    for (const id of toggled(nowChannels, was.channels ?? []))
      change(
        `channel:${id}`,
        <Icon name="channel" size={16} />,
        `#${channelName(id)}`,
        nowChannels.includes(id) ? added : removed,
        { channels: nowChannels.includes(id) ? nowChannels.filter((x) => x !== id) : [...nowChannels, id] },
      );
    if (was.routine && !draft.routine && proposed.routine)
      change("routine", <Icon name="routines" size={16} />, proposed.routine.name, removed, { routine: true });
    if (draft.instructions.trim() !== was.instructions.trim())
      change("how", <Icon name="document" size={16} />, t("newAgentCard.proposal.changes.how"), changed, {
        instructions: was.instructions,
      });
    if (!brain.hasAi)
      afterRows.push({
        key: "ai",
        icon: <Icon name="bolt" size={16} />,
        text: name ? t("newAgentCard.proposal.afterAi", g) : t("newAgentCard.proposal.afterAiBlank"),
      });
    for (const id of proposed.later ?? [])
      if (!connectedApps.has(id) && !draft.apps[id])
        afterRows.push({ key: id, icon: appIcon(id), text: t("newAgentCard.proposal.afterApp", { app: appName(id) }) });
  }

  // Decided or expired meanwhile (someone else, the card in another tab): there is nothing left to review.
  const closed = review !== null && live.data !== undefined && !live.data.canDecide;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once it closes
  useEffect(() => {
    if (!closed || busy || deny.isPending || deny.isSuccess) return;
    toast.show(t("newAgent.proposalClosed"), "error");
    onClose();
  }, [closed]);
  const discard = () =>
    review &&
    deny.mutate(review.messageId, {
      onSuccess: onClose,
      onError: (error) => toast.show(failureText(t, error), "error"),
    });
  const discardLink = review ? (
    <button type="button" className="ac-link" disabled={busy || deny.isPending} onClick={discard}>
      {t("newAgentCard.proposal.discard")}
    </button>
  ) : undefined;
  /** The proposal beside the card; narrow, under it, in the card's one column (there is no list step to show it in). */
  const side = review ? (
    <ProposalSide
      review={review}
      withWhy={!steps}
      agentName={name}
      changes={changes}
      later={afterRows}
      task={task}
      onTask={setTask}
    />
  ) : null;
  const createLabel =
    reviewing && task.trim()
      ? t("rightHand.card.createTest")
      : name && name.length <= NAMED_CREATE
        ? t("newAgentCard.create", { name })
        : t("newAgentCard.createBlank");

  // The look's two buttons: what it wears (the fields give way to its fitting room) and a draw of one at random.
  const lookActs = (
    <>
      <Button size="sm" icon={lookOpen ? "check" : "smile"} className="nac__glass" onClick={() => showLook(!lookOpen)}>
        {lookOpen ? t("newAgentCard.lookDone") : t("newAgentCard.look")}
      </Button>
      <Button
        size="sm"
        iconOnly
        icon="shuffle"
        className="nac__glass"
        aria-label={t("newAgentCard.shuffle")}
        title={t("newAgentCard.shuffle")}
        onClick={() => void shuffle()}
      />
    </>
  );
  // An agent's proposal: the agent on its sky, introducing itself, edited in place on its card.
  const sky = (
    <div className="nac__cover" ref={cover} data-look={lookOpen || undefined}>
      <PixelSky
        className="nac__sky"
        options={agentCoverOptions(look.color as AgentColor, {
          // It sits on the card's well: its last tone is the well's, in either theme.
          surface: "--card-well",
          clear: () => [hero.current, bubble.current, cover.current?.querySelector(".nac__acts") ?? null],
          pool: facePool(cover, () => [hero.current]),
        })}
      />
      <span className="nac__hero" ref={hero}>
        <AgentAvatar
          appearance={look}
          name={name || t("newAgentCard.zero")}
          size="xl"
          framed={false}
          ground={agentCoverGround(look.color as AgentColor)}
          reactionKey={REACTION}
        />
      </span>
      {!lookOpen && (
        <div className="nac__bubble" ref={bubble}>
          <p className="nac__hi">
            <span>{name ? t("newAgentCard.hi", g) : t("newAgentCard.hiBlank")}</span>
            {/* A field that wraps: a long name goes on over a second line instead of scrolling out of
                sight. Enter creates (the form's keys), so it never holds a line break. */}
            <textarea
              ref={nameInput}
              className="nac__name"
              rows={1}
              value={draft.name}
              maxLength={40}
              placeholder={t("newAgentCard.namePlaceholder")}
              aria-label={t("newAgentCard.name")}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => update({ name: e.target.value.replace(/\s*\n\s*/g, " ") })}
              onFocus={() => gazeAt(bubble.current)}
              onBlur={() => {
                setGaze(null);
                if (name) react();
              }}
            />
          </p>
          <textarea
            ref={whatInput}
            className="nac__what"
            rows={1}
            value={draft.what}
            maxLength={500}
            placeholder={t("newAgentCard.whatPlaceholder")}
            aria-label={t("newAgentCard.what")}
            onChange={(e) => update({ what: e.target.value })}
            onFocus={() => gazeAt(bubble.current)}
            onBlur={() => setGaze(null)}
          />
          <Icon name="edit" size={14} className="nac__pen" />
        </div>
      )}
      <span className="nac__acts">{lookActs}</span>
    </div>
  );

  // The steps' stage: the row pointed at on the list, else the agent being made, as its fields say it now.
  const onStage = staged && stage === "start" && peek ? peek : sel;
  const stageDraft = onStage === sel ? draft : (drafts[onStage] ?? fresh(onStage));
  const stageName = onStage === sel ? name || tryName || "" : nameOf(onStage);
  const stageRole = onStage === sel ? roleShown : (stageDraft.role ?? roleNameOf(onStage)).trim();
  const stageBase = onStage === sel ? handle : handleForName(stageName);
  const stageHandle = onStage === sel || !taken.has(stageBase) ? stageBase : freeHandle(stageBase, taken);
  // Its AI's mark as "Quem pensa" shows it; nothing here that can think leaves its slot empty, and its sky at night.
  const aiRow = rowOfChoice(aiChoice.rows, brain.choice);
  const thinks = brain.hasAi || brain.loading;
  // Nothing chosen yet (a new agent of one's own, nothing typed for it, no row pointed at): the workspace's right hand
  // on the stage instead, a tip on making an agent at a time (ADR 0164, addendum of 2026-12-13).
  const rightHand = rightHandOf(agents.data ?? []);
  const tips =
    staged && stage === "start" && onStage === "zero" && !drafts.zero?.name.trim() && !drafts.zero?.what.trim()
      ? rightHand
      : undefined;
  const tip = useStageTip(tips !== undefined);
  const stageEl = tips ? (
    <AgentStage
      look={fullLook(lookOf(tips))}
      name={tips.name}
      hello={t("newAgentCard.tipsHi")}
      said={t(`newAgentCard.tips.${tip}`)}
      role={t("rightHand.labelCapitalized")}
      handle={tips.handle}
      thinks={thinks}
      ready={!brain.loading}
      ai={null}
      apps={[]}
      kit={false}
      sayKey={`tip-${tip}`}
      who="tips"
      refs={{ cover, hero, bubble }}
      reactionKey={REACTION}
    />
  ) : (
    <AgentStage
      look={onStage === sel ? look : stageDraft.look}
      name={stageName || t("newAgentCard.zero")}
      hello={
        stageName ? (
          <>
            {t("newAgentCard.hi", agentGrammar(stageName))} <b>{stageName}</b>
          </>
        ) : (
          t("newAgentCard.hiNew")
        )
      }
      said={stageDraft.what.trim()}
      role={stageRole}
      handle={stageHandle}
      thinks={thinks}
      ready={!brain.loading}
      ai={brain.hasAi ? aiRow ? rowMark(aiRow, "sm") : <Icon name="bolt" size={16} /> : null}
      apps={Object.keys(stageDraft.apps).map((id) => ({ key: id, icon: appIcon(id) }))}
      trying={lookOpen}
      sayKey={onStage}
      refs={{ cover, hero, bubble }}
      reactionKey={REACTION}
    >
      {stage === "card" && lookActs}
    </AgentStage>
  );

  const lookPicker = (
    <div className="nac__look">
      <LookPicker look={draft.look} onPick={setLook} onPreview={setPreview} />
    </div>
  );
  const handleLine = (
    <span className="nac__handle">
      {!name
        ? roleShown || t("newAgentCard.handleBlank")
        : isTaken
          ? t("newAgentCard.handleTaken", { ...g, handle })
          : roleShown
            ? t("newAgentCard.handleRole", { handle, role: roleShown })
            : t("newAgentCard.handle", { handle })}
    </span>
  );
  const similarLine = similar && (
    <span className="nac__similar">
      <AgentAvatar
        size="xs"
        name={nameOf(similar)}
        appearance={(starterOf(similar)?.look ?? ROLE_DEFAULTS[similar as TeamRole]?.look) as Look}
      />
      <span>{t("newAgentCard.similar", agentGrammar(nameOf(similar)))}</span>
      <button type="button" className="ac-link" onClick={() => pick(similar)}>
        {t("newAgentCard.similarAction", agentGrammar(nameOf(similar)))}
      </button>
    </span>
  );
  // Who thinks for it; while nothing here can think, it is made all the same and sleeps in its chat until it has an
  // AI, which can be connected from here (over this dialog, the draft stays).
  const brainSection =
    brain.hasAi && brain.choice ? (
      <section className="nac__sec" aria-label={t("aiHub.whoThinks")}>
        <span className="nac__head">
          <span className="nac__label">{t("aiHub.whoThinks")}</span>
        </span>
        <AiChoicePicker
          orgId={org.id}
          target={NEW_AGENT}
          value={brain.choice}
          onChange={setAiPick}
          disabled={busy}
          {...(connectAi ? { onAdd: addAi } : {})}
        />
      </section>
    ) : staged && !brain.hasAi && !brain.loading ? (
      <section className="nac__sec" aria-label={t("aiHub.whoThinks")}>
        <span className="nac__label">{t("aiHub.whoThinks")}</span>
        <span className="nac__noai ac-actline">
          <span className="nac__none">{t("newAgentCard.band.asleep")}</span>
          {connectAi && (
            <Button size="sm" icon="bolt" onClick={addAi}>
              {t("connectAi.title.any")}
            </Button>
          )}
        </span>
      </section>
    ) : null;
  const appsSection = (
    <section className="nac__sec" aria-label={t("newAgentCard.uses")}>
      <span className="nac__head">
        <span className="nac__label">{t("newAgentCard.uses")}</span>
        {managesAgents && (
          <Button
            size="sm"
            variant="ghost"
            icon="plus"
            className="nac__plus"
            aria-haspopup="dialog"
            onClick={() => setPicking(true)}
          >
            {appIds.length ? t("newAgentCard.otherApp") : t("newAgentCard.chooseApps")}
          </Button>
        )}
      </span>
      <span className="nac__chips">
        {appIds.length === 0 && mailIds.length === 0 && <span className="nac__none">{t("newAgentCard.usesNone")}</span>}
        {appIds.map((id) => (
          <ChipButton key={id} className="nac__app" lead={appIcon(id)} onClick={() => setAppOpen(id)}>
            {appName(id)}
            <span className="nac__level">{tt(`newAgentCard.level.${draft.apps[id] ?? "read"}`)}</span>
          </ChipButton>
        ))}
        {mailIds.map((id) => (
          <ChipButton key={id} className="nac__app" lead={mailIcon(id)} onClick={() => setMailOpen(id)}>
            {mailName(id)}
            <span className="nac__level">{tt(`newAgentCard.level.${draft.mail?.[id] ?? "read"}`)}</span>
          </ChipButton>
        ))}
      </span>
    </section>
  );
  const skillsSection = skillsShown && (
    <section className="nac__sec" aria-label={t("newAgentCard.skills")}>
      <span className="nac__head">
        <span className="nac__label">
          {t("newAgentCard.skills")}
          <span className="nac__help">
            {" · "}
            {name ? t("newAgent.skillsHelp", g) : t("newAgentCard.skillsHelpBlank")}
          </span>
        </span>
        <Button
          size="sm"
          variant="ghost"
          icon={addingSkills ? "chevronUp" : "plus"}
          className="nac__plus"
          aria-expanded={addingSkills}
          disabled={skillsLeft.length === 0 && !addingSkills}
          onClick={() => setAddingSkills((a) => !a)}
        >
          {chosenSkills.length ? t("newAgentCard.otherSkill") : t("newAgentCard.chooseSkills")}
        </Button>
      </span>
      <span className="nac__chips">
        {chosenSkills.length === 0 && <span className="nac__none">{t("newAgentCard.usesNone")}</span>}
        {chosenSkills.map((id) => (
          <ChipButton key={id} className="nac__app" icon="book" onClick={() => setSkillOpen(id)}>
            {skillName(id)}
          </ChipButton>
        ))}
      </span>
      {addingSkills && skillsLeft.length > 0 && (
        <span className="nac__offer">
          {skillsLeft.map((s) => (
            <button
              key={s.id}
              type="button"
              className="ac-chip nac__add"
              onClick={() => update({ skills: [...chosenSkills, s.id] })}
            >
              <Icon name="book" size={14} />
              <span className="ac-chip__text">{s.name}</span>
              <Icon name="plus" size={14} />
            </button>
          ))}
        </span>
      )}
    </section>
  );
  // A proposal's channels change here: its own and mine, each opening what it means.
  const proposalChannelsSection = reviewing && (!personal || inChannels.length > 0) && (
    <section className="nac__sec" aria-label={t("newAgentCard.worksIn")}>
      <span className="nac__head">
        <span className="nac__label">{t("newAgentCard.worksIn")}</span>
        {channelsLeft.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            icon={addingChannels ? "chevronUp" : "plus"}
            className="nac__plus"
            aria-expanded={addingChannels}
            onClick={() => setAddingChannels((a) => !a)}
          >
            {inChannels.length ? t("newAgentCard.proposal.otherChannel") : t("newAgentCard.proposal.chooseChannels")}
          </Button>
        )}
      </span>
      <span className="nac__chips">
        {inChannels.length === 0 && <span className="nac__none">{t("newAgentCard.proposal.channelsNone")}</span>}
        {inChannels.map((c) => (
          <ChipButton key={c.id} className="nac__app" icon="channel" onClick={() => setChannelOpen(c.id)}>
            #{c.name}
          </ChipButton>
        ))}
      </span>
      {addingChannels && channelsLeft.length > 0 && (
        <span className="nac__offer">
          {channelsLeft.map((c) => (
            <button
              key={c.id}
              type="button"
              className="ac-chip nac__add"
              onClick={() => update({ channels: [...(draft.channels ?? []), c.id] })}
            >
              <Icon name="channel" size={14} />
              <span className="ac-chip__text">#{c.name}</span>
              <Icon name="plus" size={14} />
            </button>
          ))}
        </span>
      )}
    </section>
  );
  const routineSection = reviewing && proposed.routine && (
    <section className="nac__sec" aria-label={t("newAgentCard.proposal.routine.label")}>
      <span className="nac__label">{t("newAgentCard.proposal.routine.label")}</span>
      <span className="nac__chips">
        {draft.routine ? (
          <ChipButton className="nac__app" icon="routines" onClick={() => setRoutineOpen(true)}>
            {proposed.routine.name}
            <span className="nac__level">{codeAndBold(proposedRoutineWhen(t, i18n.language, proposed.routine))}</span>
          </ChipButton>
        ) : (
          <button type="button" className="ac-chip nac__add" onClick={() => update({ routine: true })}>
            <Icon name="routines" size={14} />
            <span className="ac-chip__text">{proposed.routine.name}</span>
            <Icon name="plus" size={14} />
          </button>
        )}
      </span>
    </section>
  );
  const joinsSection = !reviewing && !personal && joins.length > 0 && (
    <section className="nac__sec" aria-label={t("newAgentCard.worksIn")}>
      <span className="nac__label">{t("newAgentCard.worksIn")}</span>
      <span className="nac__chips">
        {joins.map((c) => (
          <span key={c.id} className="ac-chip">
            <Icon name="channel" size={14} />
            <span className="ac-chip__text">#{c.name}</span>
          </span>
        ))}
      </span>
    </section>
  );
  // Its role (Função, as on its page: Cargos are people's roles, ADR 0085), the line under its name everywhere: its
  // starting point's to begin with, changed here in place.
  const roleSection = (
    <section className="nac__sec" aria-label={t("agent.roleLabel")}>
      <span className="nac__label">{t("agent.roleLabel")}</span>
      <span className="nac__how">
        <textarea
          ref={roleInput}
          className="nac__instr nac__role"
          rows={1}
          value={roleText}
          maxLength={200}
          placeholder={t("newAgentCard.rolePlaceholder")}
          aria-label={t("agent.roleLabel")}
          autoComplete="off"
          onChange={(e) => update({ role: e.target.value.replace(/\s*\n\s*/g, " ") })}
        />
        <Icon name="edit" size={14} className="nac__pen" />
      </span>
    </section>
  );
  const howSection = (
    <section className="nac__sec" aria-label={howLabel}>
      <span className="nac__label">{howLabel}</span>
      <span className="nac__how">
        <textarea
          ref={howInput}
          className="nac__instr"
          rows={3}
          value={draft.instructions}
          placeholder={t("newAgentCard.instructionsPlaceholder")}
          aria-label={t("newAgent.instructions")}
          aria-invalid={tooLong || undefined}
          aria-describedby={limitShown(draft.instructions, instructionsLimit) ? "nac-instr-limit" : undefined}
          onChange={(e) => update({ instructions: e.target.value })}
        />
        <Icon name="edit" size={14} className="nac__pen" />
      </span>
      <LimitLine id="nac-instr-limit" value={draft.instructions} limit={instructionsLimit} />
      <span className="nac__tips">
        {TIPS.map((tip) => (
          <Button key={tip} size="sm" variant="ghost" icon="plus" onClick={() => addTip(tip)}>
            {t(`newAgent.tips.${tip}.title`)}
          </Button>
        ))}
      </span>
    </section>
  );
  // The steps' card: plain fields of the kit beside the agent on its stage, which says them back as they are typed.
  const handleText = !name
    ? t("newAgentCard.handleBlank")
    : isTaken
      ? t("newAgentCard.handleTaken", { ...g, handle })
      : t("newAgentCard.handle", { handle });
  const nameField = (
    <Field label={t("newAgentCard.name")} example={<span className="nac__handle">{handleText}</span>}>
      {/* A field that wraps: a long name goes on over a second line instead of out of sight. Enter creates (the
          form's keys), so it never holds a line break. */}
      <Textarea
        ref={nameInput}
        rows={1}
        autoGrow
        value={draft.name}
        maxLength={40}
        placeholder={tryName ?? undefined}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => update({ name: e.target.value.replace(/\s*\n\s*/g, " ") })}
        onFocus={(e) => gazeAt(e.currentTarget)}
        onBlur={() => {
          setGaze(null);
          if (name) react();
        }}
      />
    </Field>
  );
  // Its role (Função, as on its page), one line that wraps when it is long, never cut.
  const mail = org.agentMail;
  const emailOn = draft.email ?? mail?.newAgents ?? false;
  const emailRow = mail && (
    <SettingRow
      title={t("agentEmail.dialog.address")}
      status={
        emailOn && name && mail.suffix ? (
          <span className="nac__email">{softBreaks(`${mailLocalPart(handle)}${mail.suffix}`, "@.")}</span>
        ) : undefined
      }
    >
      <Switch
        checked={emailOn}
        aria-label={t("agentEmail.dialog.address")}
        onCheckedChange={(email) => update({ email })}
      />
    </SettingRow>
  );
  const roleField = (
    <Field label={t("agent.roleLabel")}>
      <Textarea
        rows={1}
        autoGrow
        value={roleText}
        maxLength={200}
        placeholder={t("newAgentCard.rolePlaceholder")}
        autoComplete="off"
        onChange={(e) => update({ role: e.target.value.replace(/\s*\n\s*/g, " ") })}
        onFocus={(e) => gazeAt(e.currentTarget)}
        onBlur={() => setGaze(null)}
      />
    </Field>
  );
  const sectorSelect = managesAgents && sectors.length > 0 && (
    <SectorSelect
      id={reviewing ? "nac-sector" : undefined}
      value={groupId}
      onChange={(id) => update({ groupId: id })}
      manage={false}
    />
  );
  const sectorField = sectorSelect && <Field label={t("agentGroups.group")}>{sectorSelect}</Field>;
  const audienceRow = (
    <NewAudience
      value={audience}
      onChange={(next) => update({ audience: next })}
      ownerUserId={me.user.id}
      idPrefix="nac"
      disabled={busy}
    />
  );
  // On a proposal's card, a section like the ones around it.
  const sectorSection = sectorSelect && (
    <section className="nac__sec" aria-label={t("agentGroups.group")}>
      <label className="nac__label" htmlFor="nac-sector">
        {t("agentGroups.group")}
      </label>
      {sectorSelect}
    </section>
  );
  // From scratch, while it has no name: three that fit what it will do, each tried on in its bubble when pointed at.
  const ideasLine = ideas.length > 0 && (
    <span className="nac__names">
      <span>{t("newAgentCard.namesLead")}</span>
      {ideas.map((idea) => (
        <ChipButton
          key={idea}
          onPointerEnter={() => setTryName(idea)}
          onPointerLeave={() => setTryName(null)}
          onClick={() => {
            setTryName(null);
            update({ name: idea });
            react();
            burst(hero.current, look.color);
          }}
        >
          {idea}
        </ChipButton>
      ))}
      <Button
        size="sm"
        variant="ghost"
        iconOnly
        icon="shuffle"
        aria-label={t("newAgentCard.namesRoll")}
        title={t("newAgentCard.namesRoll")}
        onClick={() => void rollNames()}
      />
    </span>
  );
  // What it does, in its own voice: its bubble on the stage, its first message in its chat.
  const whatField = (
    <Field label={t("newAgentCard.what")}>
      <Textarea
        ref={whatInput}
        rows={2}
        autoGrow
        value={draft.what}
        maxLength={500}
        placeholder={t("newAgentCard.whatPlaceholder")}
        onChange={(e) => update({ what: e.target.value })}
        onFocus={(e) => gazeAt(e.currentTarget)}
        onBlur={() => setGaze(null)}
      />
    </Field>
  );
  // How it works, folded (ADR 0164, addendum of 2026-12-13): what it does already says the job, and from scratch,
  // with nothing written here, it is what the agent works by. A starting point's instructions wait inside, with the
  // helpers that add a line.
  const howField = (
    <Disclosure summary={howLabel} open={howOpen} onOpenChange={setHowOpen} className="nac__fold">
      <div className="nac__how-field">
        <Textarea
          ref={howInput}
          rows={5}
          autoGrow
          value={draft.instructions}
          limit={instructionsLimit}
          aria-label={howLabel}
          placeholder={t("newAgentCard.instructionsPlaceholder")}
          onChange={(e) => update({ instructions: e.target.value })}
        />
        <span className="nac__tips">
          {TIPS.map((tip) => (
            <Button key={tip} size="sm" variant="ghost" icon="plus" onClick={() => addTip(tip)}>
              {t(`newAgent.tips.${tip}.title`)}
            </Button>
          ))}
        </span>
      </div>
    </Disclosure>
  );
  // How it starts: a new agent of one's own, the first and largest choice, then the ready-made starting points.
  const startList = (
    <div
      key="list"
      className="nac__list"
      data-enter={enter ?? undefined}
      role="listbox"
      aria-label={t("newAgentCard.list")}
      ref={list}
      onPointerLeave={() => setPeek(null)}
    >
      <ListRow
        pick="zero"
        hero
        on={sel === "zero"}
        face={
          drafts.zero?.name.trim() || drafts.zero?.what.trim() ? (
            <AgentAvatar appearance={drafts.zero.look} name={nameOf("zero")} size="lg" />
          ) : (
            <span className="nac__blank">
              <Icon name="plus" size={20} />
            </span>
          )
        }
        title={drafts.zero?.name.trim() || t("newAgentCard.zero")}
        sub={drafts.zero?.what.trim() || t("newAgentCard.zeroSub")}
        onPick={choose}
        onPeek={setPeek}
      />
      <p className="nac__or">{t("newAgentCard.orTemplate")}</p>
      {personal ? (
        <>
          <p className="nac__group">{t("newAgent.roleGroups.personal")}</p>
          {PERSONAL_STARTERS.map((s) => (
            <ListRow
              key={s.id}
              pick={s.id}
              on={sel === s.id}
              face={<AgentAvatar appearance={drafts[s.id]?.look ?? s.look} name={nameOf(s.id)} />}
              title={nameOf(s.id)}
              sub={tt(`teamTemplates.agents.${s.id}.role`)}
              onPick={choose}
              onPeek={setPeek}
            />
          ))}
        </>
      ) : (
        ROLE_GROUPS.map((group) => (
          <div key={group.id} className="nac__groupbox">
            <p className="nac__group">
              <Icon name={GROUP_ICON[group.id]} size={14} />
              {tt(`newAgent.roleGroups.${group.id}`)}
            </p>
            {group.roles.map((id) => (
              <ListRow
                key={id}
                pick={id}
                on={sel === id}
                face={
                  <AgentAvatar appearance={(drafts[id]?.look ?? ROLE_DEFAULTS[id].look) as Look} name={nameOf(id)} />
                }
                title={nameOf(id)}
                sub={tt(`newAgent.roles.${id}.name`)}
                onPick={choose}
                onPeek={setPeek}
              />
            ))}
          </div>
        ))
      )}
    </div>
  );
  const stepName: Record<Stage, string> = {
    start: t("newAgentCard.steps.start"),
    setup: t("newAgentCard.steps.setup"),
    card: t("newAgentCard.steps.card"),
  };
  const importLink = (
    <button type="button" className="ac-link nac__import" onClick={() => setImporting(true)}>
      <Icon name="download" size={16} />
      {t("newAgentCard.import")}
    </button>
  );
  // ↵ beside the main button where there is a keyboard to press it.
  const enterKey = steps ? {} : { kbd: ["↵"] };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      // Narrow, a proposal's card is titled with its name.
      title={!staged && steps && name ? name : t("newAgentCard.title")}
      // The step it is on, said as it changes.
      subtitle={
        staged ? (
          <span key={stage} className="nac__stepline" data-enter={enter ?? undefined}>
            {t("newAgentCard.stepOf", { n: stageAt + 1, total: STAGES.length, step: stepName[stage] })}
          </span>
        ) : undefined
      }
      description={
        review
          ? steps
            ? t("newAgentCard.proposal.leadNarrow", {
                ...agentGrammar(review.proposerName),
                why: review.card.params.why,
              })
            : t("newAgentCard.proposal.lead", agentGrammar(review.proposerName))
          : undefined
      }
      closeLabel={t("common.close")}
      size="lg"
      className="nac"
      onEscapeKeyDown={(e) => {
        // Esc closes the look first, then the dialog.
        if (lookOpen) {
          e.preventDefault();
          showLook(false);
        }
      }}
    >
      {/* The dialog's keys (arrows move the list, Enter goes on and creates) on a form: it holds the sections. */}
      <form
        className="nac__keys"
        data-steps={steps || undefined}
        data-step={steps ? (staged && stage === "start" ? "list" : "card") : undefined}
        onKeyDown={onKeyDown}
        onSubmit={(e) => e.preventDefault()}
      >
        <DialogBody>
          {!staged ? (
            // An agent's proposal: beside its card (under it where they don't fit), the card whole.
            <div className="nac__grid">
              {!steps && side}
              <div className="tp-gallery__preview nac__card">
                {sky}
                <div className="nac__body" ref={body}>
                  {lookOpen ? (
                    lookPicker
                  ) : (
                    <>
                      {handleLine}
                      {brainSection}
                      {roleSection}
                      {audienceRow}
                      {sectorSection}
                      {appsSection}
                      {skillsSection}
                      {proposalChannelsSection}
                      {routineSection}
                      {howSection}
                    </>
                  )}
                </div>
              </div>
              {steps && side}
            </div>
          ) : (
            // Each step beside the agent on its stage; where two columns don't fit, the stage over the step's fields
            // and the list alone.
            <div className="nac__grid nac__grid--steps">
              {stage === "start" ? (
                startList
              ) : (
                <div
                  key={lookOpen ? "look" : stage}
                  className="nac__form"
                  data-enter={enter ?? undefined}
                  ref={body}
                  tabIndex={-1}
                >
                  {stage === "setup" ? (
                    <>
                      {brainSection}
                      {appsSection}
                      {skillsSection}
                      {joinsSection}
                    </>
                  ) : lookOpen ? (
                    lookPicker
                  ) : (
                    // From scratch what it does comes first (the cursor is there, and the names' ideas come from
                    // it); a starting point's name and role first.
                    <>
                      {sel === "zero" && whatField}
                      <div className="nac__pair">
                        {nameField}
                        {roleField}
                      </div>
                      {sectorField}
                      {audienceRow}
                      {emailRow}
                      {ideasLine}
                      {sel !== "zero" && whatField}
                      {similarLine}
                      {howField}
                    </>
                  )}
                </div>
              )}
              {!(steps && stage === "start") && stageEl}
            </div>
          )}
        </DialogBody>
        {staged ? (
          // How it starts: the import at the footer's start, Cancel. Then Back, and Continue until Create.
          <DialogFooter className="nac__foot" note={stage === "start" ? importLink : undefined}>
            {stage === "start" ? (
              <Button onClick={onClose} disabled={busy}>
                {t("common.cancel")}
              </Button>
            ) : (
              <Button onClick={backward} disabled={busy}>
                {t("common.back")}
              </Button>
            )}
            {stage === "card" ? (
              <Button variant="primary" {...enterKey} loading={busy} disabled={!ready} onClick={() => void submit()}>
                {createLabel}
              </Button>
            ) : (
              <Button variant="primary" {...enterKey} onClick={forward}>
                {t("common.continue")}
              </Button>
            )}
          </DialogFooter>
        ) : steps ? (
          // Narrow, a proposal's card ends on Create alone, the width of the sheet, Discard before it.
          <DialogFooter className="nac__foot nac__foot--create" note={discardLink}>
            <Button variant="primary" block loading={busy} disabled={!ready} onClick={() => void submit()}>
              {createLabel}
            </Button>
          </DialogFooter>
        ) : (
          // Left: Discard, and while nothing here can think, Connect AI over this dialog (the draft stays).
          <DialogFooter
            className="nac__foot"
            note={
              <span className="nac__foot-left">
                {discardLink}
                {!brain.hasAi && connectAi && (
                  <Button size="sm" icon="bolt" onClick={addAi}>
                    {t("connectAi.title.any")}
                  </Button>
                )}
              </span>
            }
          >
            <Button onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" kbd={["↵"]} loading={busy} disabled={!ready} onClick={() => void submit()}>
              {createLabel}
            </Button>
          </DialogFooter>
        )}
      </form>
      {channelOpen && offered.some((c) => c.id === channelOpen) && (
        <ChannelDialog
          channel={offered.find((c) => c.id === channelOpen) as (typeof offered)[number]}
          agentName={name}
          onRemove={() => {
            update({ channels: (draft.channels ?? []).filter((id) => id !== channelOpen) });
            setChannelOpen(null);
          }}
          onClose={() => setChannelOpen(null)}
        />
      )}
      {routineOpen && reviewing && proposed.routine && (
        <RoutineDialog
          routine={proposed.routine}
          where={proposed.routine.reportsIn ? channelName(proposed.routine.reportsIn) || null : null}
          agentName={name}
          onRemove={() => {
            update({ routine: false });
            setRoutineOpen(false);
          }}
          onClose={() => setRoutineOpen(false)}
        />
      )}
      {mailOpen && (
        <AppLevelDialog
          def={null}
          name={mailName(mailOpen)}
          leading={mailIcon(mailOpen)}
          agentName={name}
          level={draft.mail?.[mailOpen] ?? "read"}
          onDone={(level) => {
            update({ mail: { ...draft.mail, [mailOpen]: level } });
            setMailOpen(null);
          }}
          onRemove={() => {
            const { [mailOpen]: _gone, ...rest } = draft.mail ?? {};
            update({ mail: rest });
            setMailOpen(null);
          }}
          onClose={() => setMailOpen(null)}
        />
      )}
      {skillOpen && (
        <SkillDialog
          skillId={skillOpen}
          agentName={name}
          onRemove={() => {
            update({ skills: chosenSkills.filter((id) => id !== skillOpen) });
            setSkillOpen(null);
          }}
          onClose={() => setSkillOpen(null)}
        />
      )}
      {appOpen && (
        <AppLevelDialog
          def={defs.get(appOpen) ?? null}
          name={appName(appOpen)}
          agentName={name}
          level={draft.apps[appOpen] ?? "read"}
          onDone={(level) => {
            update({ apps: { ...draft.apps, [appOpen]: level } });
            setAppOpen(null);
          }}
          onRemove={() => {
            const { [appOpen]: _gone, ...rest } = draft.apps;
            update({ apps: rest });
            setAppOpen(null);
          }}
          onClose={() => setAppOpen(null)}
        />
      )}
      {picking && (
        <AppsPickerDialog
          agentName={name}
          connectors={catalog.data?.connectors ?? []}
          suggested={
            reviewing ? (proposed.later ?? []) : Object.keys(starterApps({ role, starter: starter?.id ?? null }))
          }
          connected={new Set(connectedApps.keys())}
          onCard={new Set(appIds)}
          canConnect={(d) => can(org, "manage_connectors") || personalServesAgents(d.id)}
          onUse={(d) => takeApp(d.id)}
          onConnect={connectApp}
          onClose={() => setPicking(false)}
        />
      )}
      {importing && (
        <Suspense fallback={null}>
          <ImportAgentsDialog orgId={org.id} standalone onClose={() => setImporting(false)} />
        </Suspense>
      )}
      {/* Signing in on the provider's page comes back here, to this card (`takeResume`). */}
      <ConnectFlow
        flow={flow}
        onChange={setFlow}
        onClose={() => {
          // Closed here, nothing comes back from a provider's page; one that did connect still lands on the card.
          setFlow(null);
          forgetReturn();
        }}
        returnTo={typeof window === "undefined" ? undefined : `${window.location.pathname}?${RESUME_PARAM}=resume`}
      />
    </Dialog>
  );
}

/** The card's own face reacts (a hop and hearts) through this key. */
const REACTION = "new-agent-card";

const burst = (el: Element | null | undefined, color: string) => {
  if (!el || prefersReducedMotion()) return;
  const r = el.getBoundingClientRect();
  const c = color as AgentColor;
  pixelBurst({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, agentTones(c), spriteTone(c));
};

/** The row's face when it was picked with the pointer (its hop starts there); none from the keyboard. */
const pointerFace = (e: ReactMouseEvent<HTMLButtonElement>) =>
  e.detail === 0 ? null : e.currentTarget.querySelector<HTMLElement>(".ac-avatar");

function ListRow({
  pick,
  on,
  face,
  title,
  sub,
  hero,
  onPick,
  onPeek,
}: {
  pick: Pick;
  on: boolean;
  face: ReactNode;
  title: string;
  sub: string;
  /** The first choice, a new agent of one's own: the whole width, a step ahead (›). */
  hero?: boolean;
  onPick: (pick: Pick, from?: HTMLElement | null) => void;
  /** Pointed at: shown on the stage beside the list. */
  onPeek?: (pick: Pick) => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={on}
      tabIndex={on ? 0 : -1}
      data-pick={pick}
      // A face beside two lines: the name's capitals start at its top (`ac-faceline`), never centred on both lines;
      // an accessory drawn above the tile is ink, not layout, so it moves nothing.
      className={cx("tp-gallery__item ac-faceline nac__item", hero && "nac__item--hero")}
      onClick={(e) => onPick(pick, pointerFace(e))}
      onPointerEnter={() => onPeek?.(pick)}
    >
      <span className="tp-gallery__faces nac__face" aria-hidden="true">
        {face}
      </span>
      <span className="tp-gallery__text">
        <b className="ac-captop">{title}</b>
        <small>{sub}</small>
      </span>
      {hero && <Icon name="chevronRight" size={16} className="nac__go" />}
    </button>
  );
}

/** One skill on the card: what it is, the start of its manual, and taking it off. */
function SkillDialog({
  skillId,
  agentName,
  onRemove,
  onClose,
}: {
  skillId: string;
  agentName: string;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const skill = useSkill(org.id, skillId);
  const g = agentGrammar(agentName);
  const body = skill.data?.body.trim() ?? "";
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={skill.data?.name ?? ""}
      leading={
        <span className="nac-skill__lead">
          <Icon name="book" size={18} />
        </span>
      }
      closeLabel={t("common.close")}
      size="sm"
      className="nac-app"
    >
      <DialogBody>
        {skill.data?.description && <p className="nac-skill__line">{skill.data.description}</p>}
        {body && (
          <blockquote className="nac-skill__body">{body.length > 280 ? `${body.slice(0, 280)}…` : body}</blockquote>
        )}
        <p className="nac-app__asks ac-iconline">
          <Icon name="info" size={16} />
          <span>{agentName ? t("newAgentCard.skill.opens", g) : t("newAgentCard.skill.opensBlank")}</span>
        </p>
      </DialogBody>
      <DialogFooter
        note={
          <button type="button" className="ac-link" onClick={onRemove}>
            {agentName ? t("newAgentCard.skill.remove", g) : t("newAgentCard.skill.removeBlank")}
          </button>
        }
      >
        <Button variant="primary" onClick={onClose}>
          {t("newAgentCard.skill.done")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/** One app on the card: how far the new agent goes there, what always asks first, and taking it off. */
function AppLevelDialog({
  def,
  name,
  leading,
  agentName,
  level,
  onDone,
  onRemove,
  onClose,
}: {
  def: ConnectorDef | null;
  name: string;
  /** Its face when it is no catalog app (a mailbox). */
  leading?: ReactNode;
  agentName: string;
  level: CardLevel;
  onDone: (level: CardLevel) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState<CardLevel>(level);
  const asks = (def?.scopes ?? []).filter((s) => s.sensitive).map((s) => scopeText(t, s).label);
  const g = agentGrammar(agentName);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={name}
      leading={leading ?? <ConnectorIcon def={def} label={name} />}
      description={
        agentName ? t("newAgentCard.app.lead", { ...g, app: name }) : t("newAgentCard.app.leadBlank", { app: name })
      }
      closeLabel={t("common.close")}
      size="sm"
      className="nac-app"
    >
      <DialogBody>
        <OptionList<CardLevel>
          aria-label={name}
          value={value}
          onValueChange={setValue}
          options={[
            {
              value: "read",
              title: t("newAgentCard.app.read"),
              description: t("newAgentCard.app.readDesc", { app: name }),
            },
            {
              value: "write",
              title: t("newAgentCard.app.write"),
              description: t("newAgentCard.app.writeDesc", { app: name }),
            },
          ]}
        />
        <p className="nac-app__asks ac-iconline">
          <Icon name="shield" size={16} />
          <span>
            {asks.length > 0
              ? t("newAgentCard.app.asks", { actions: asks.slice(0, 3).join(", ") })
              : t("newAgentCard.app.asksAny")}
          </span>
        </p>
      </DialogBody>
      <DialogFooter
        note={
          <button type="button" className="ac-link" onClick={onRemove}>
            {t("newAgentCard.app.remove", { app: name })}
          </button>
        }
      >
        <Button onClick={onClose}>{t("common.cancel")}</Button>
        <Button variant="primary" onClick={() => onDone(value)}>
          {t("newAgentCard.app.done")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/**
 * The new agent's flight (ADR 0164): from its card to its row in the sidebar, once that row is drawn, with a burst
 * where it lands. Its row's own face hides while it flies. Never with reduced motion (it isn't started then).
 */
export function AgentFlight({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let stop = false;
    let tries = 0;
    let target: HTMLElement | null = null;
    const land = () => {
      if (target) target.style.visibility = "";
      done.current();
    };
    const go = () => {
      if (stop) return;
      target = document.querySelector<HTMLElement>(`[data-agent-row="${flight.agentId}"] .ac-avatar`);
      const me = el.current;
      if (!target || !me) {
        // Its row comes with the next agents' list; give up after about two seconds.
        if (++tries < 120) requestAnimationFrame(go);
        else land();
        return;
      }
      const to = target.getBoundingClientRect();
      const from = flight.from;
      target.style.visibility = "hidden";
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const k = to.width / (from.width || 1);
      me.animate(
        [
          { transform: "none" },
          { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 70}px) scale(${((1 + k) / 2) * 1.06})`, offset: 0.5 },
          { transform: `translate(${dx}px, ${dy}px) scale(${k})` },
        ],
        { duration: 760, easing: "cubic-bezier(.3,.7,.2,1)", fill: "forwards" },
      ).finished.then(
        () => {
          burst(target, flight.look.color);
          land();
        },
        () => land(),
      );
    };
    requestAnimationFrame(go);
    return () => {
      stop = true;
      if (target) target.style.visibility = "";
    };
  }, [flight]);
  const r = flight.from;
  return createPortal(
    <div
      ref={el}
      className="nac-flight"
      style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
      aria-hidden="true"
    >
      {/* It leaves the cover as it stood there: its ink changes once it lands, never as it takes off. */}
      <AgentAvatar
        appearance={flight.look}
        name=""
        size="xl"
        framed={false}
        ground={agentCoverGround(flight.look.color as AgentColor)}
      />
    </div>,
    document.body,
  );
}
