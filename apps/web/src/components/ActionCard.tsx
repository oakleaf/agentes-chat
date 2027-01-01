import type {
  AgentAudience,
  AgentDraft,
  AgentProposalCard,
  AudienceMode,
  Message,
  SkillSourceUpdate,
} from "@agenteschat/client";
import {
  proxyTestLine,
  useAgentProxyMutations,
  useAiStatus,
  useAllInvitations,
  useAskAgentProposal,
  useCatalog,
  useChannels,
  useConnections,
  useCreateProposedAgent,
  useCreateProposedRoutine,
  useCustomServers,
  useDenyAgentProposal,
  useMailAccounts,
  useMembers,
  useModelLabel,
  useRoles,
  useSkillAction,
  useSkills,
} from "@agenteschat/client";
import {
  actionCardOf,
  agentProposalEnd,
  type ConnectAppCard,
  connectAiDone,
  connectAppItem,
  connectAppToRenew,
  connectSignInLine,
  type InstallSkillCard,
  type InviteCard,
  installSkillDone,
  installSkillSource,
  inviteDone,
  madeDraft,
  type ProposalLine,
  type ProxyCard,
  proposalLines,
  proposalStatus,
  proposedAudience,
  proposedOwner,
  routineLeft,
  settingKey,
  skillUpdateState,
  suggestedAiText,
  type UpdateSkillsCard,
} from "@agenteschat/client/lib/action-cards";
import { delegateUndoLine } from "@agenteschat/client/lib/approval-words";
import { audiencePatch, createsRoutinesFor, startingAudience } from "@agenteschat/client/lib/audience";
import { connectedItems, connectedSummary, itemName, personalServesAgents } from "@agenteschat/client/lib/connected";
import { setDraftFor } from "@agenteschat/client/lib/drafts";
import { errorText } from "@agenteschat/client/lib/errors";
import { joinNames, whenAt } from "@agenteschat/client/lib/format";
import { hostOf } from "@agenteschat/client/lib/import/shared";
import { choiceOf } from "@agenteschat/client/lib/mail";
import { can } from "@agenteschat/client/lib/permissions";
import { sentToText, settingLineText } from "@agenteschat/client/lib/proposals";
import { isRightHand } from "@agenteschat/client/lib/right-hand";
import { holdersOf } from "@agenteschat/client/lib/roles";
import { connectorName } from "@agenteschat/client/lib/scopes";
import { SKILL_UPDATE_TOAST } from "@agenteschat/client/lib/skills";
import { BrainLogo, Button, codeAndBold, EventPillAction, Icon, MenuItem, MoreMenu } from "@agenteschat/ui";
import { Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useConnectedById } from "@/components/AccessLevels";
import { AskAdminButton } from "@/components/AdminAsk";
import { AUDIENCE_ICON, NewAudience } from "@/components/AgentAudience";
import { AgentAvatar } from "@/components/AgentAvatar";
import { AgentPackageCard } from "@/components/AgentPackageCard";
import { useOpenAgentPanel } from "@/components/agent-panel-context";
import { ConnectFlow, type FlowState } from "@/components/ConnectFlow";
import { ConnectorIcon, hasOwnMark } from "@/components/ConnectorIcon";
import { CostlyProposalCardView } from "@/components/CostlyProposalCard";
import { CalendarProposalCardView } from "@/components/calendar/ProposalCard";
import { useConnectAi } from "@/components/connect-ai-context";
import { useInviteDialog } from "@/components/invite/InviteDialog";
import { MailIcon } from "@/components/MailConnect";
import { useNewAgent } from "@/components/new-agent/new-agent-context";
import { useOrg } from "@/components/org-context";
import { PersonLimitCardView } from "@/components/PeopleUsage";
import { type RequestAnswer, RequestCard, RequestDone, RequestOpen, useExpired } from "@/components/RequestCard";
import { ApprovalsCardView } from "@/components/RightHandApprovalsCard";
import {
  MemberChangesCardView,
  OpenPageCardView,
  RuleChoiceCardView,
  SettingsProposalCardView,
  WorkspaceActionCardView,
} from "@/components/RightHandCards";
import { DelegateNote, DelegateUndo, useDelegateLine } from "@/components/RightHandDelegate";
import { InstallSkillDialog } from "@/components/Skills";
import { skillTitle } from "@/components/skills/common";
import { TeamPlanCardView } from "@/components/TeamPlan";
import { TeamWeekCardView } from "@/components/TeamWeekCard";
import { TextAction, UsagePauseCardView } from "@/components/UsagePauseCard";
import { VoiceSetupCardView } from "@/components/VoiceSetupDialog";
import { useDirectory } from "@/hooks/useDirectory";
import { lookOf } from "@/lib/look";
import { inlineWords } from "@/lib/markdown";
import { inPlaceClick } from "@/lib/navigate";
import { proposedRoutineWhen } from "@/lib/recurrence";
import { STORAGE_KEYS, sessionStore } from "@/lib/storage";
import { useToast } from "@/lib/toast";

/** "Criar agente" in the card's review, loaded when it opens. */

/**
 * An agent's action card (ADR 0061, `meta.actionCard`) in place of its text: what needs a person's credentials or
 * consent, one click away, as a waiting pill (`RequestOpen`) that turns into a decided one (`RequestDone`). "Connect
 * an AI" waits for the viewer with "Connect", which opens the Connect dialog at the card's step for the agents it names
 * (the dialog says what each person may do), its why under it; "Connected" once they can think. A proposal of a new
 * agent (ADR 0081) is a request card while it is open (`AgentProposalCardView`); a stretch's pause with "Continue"
 * (ADR 0089) is its own pill.
 */
export function ActionCard({ message }: { message: Message }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const dir = useDirectory(org.id);
  const status = useAiStatus(org.id);
  const connect = useConnectAi();
  const card = actionCardOf(message.meta);
  if (!card) return null;
  if (card.kind === "agent_package") return <AgentPackageCard message={message} card={card} />;
  if (card.kind === "agent_proposal")
    return <AgentProposalCardView messageId={message.id} proposerId={message.author.id} card={card} />;
  if (card.kind === "team_proposal") return <TeamPlanCardView message={message} card={card} />;
  if (card.kind === "settings_proposal") return <SettingsProposalCardView card={card} />;
  if (card.kind === "rule_choice") return <RuleChoiceCardView message={message} card={card} />;
  if (card.kind === "approvals") return <ApprovalsCardView message={message} card={card} />;
  if (card.kind === "member_changes") return <MemberChangesCardView message={message} card={card} />;
  if (card.kind === "open_page") return <OpenPageCardView message={message} card={card} />;
  if (card.kind === "voice_setup") return <VoiceSetupCardView card={card} />;
  if (card.kind === "workspace_action")
    return (
      <WorkspaceActionCardView
        where={{ messageId: message.id, channelId: message.channelId }}
        agentId={message.author.id ?? null}
        card={card}
        actions={message.actions}
      />
    );
  if (card.kind === "usage_paused") return <UsagePauseCardView message={message} card={card} />;
  if (card.kind === "person_limit") return <PersonLimitCardView message={message} card={card} />;
  if (card.kind === "connect_app") return <ConnectAppCardView card={card} messageId={message.id} />;
  if (card.kind === "proxy_setup") return <ProxyCardView card={card} messageId={message.id} />;
  if (card.kind === "invite_people") return <InviteCardView card={card} morphKey={`act:${message.id}`} />;
  if (card.kind === "install_skill")
    return <InstallSkillCardView card={card} agentId={message.author.id} morphKey={`act:${message.id}`} />;
  if (card.kind === "update_skills") return <UpdateSkillsCardView message={message} card={card} />;
  if (card.kind === "autonomy_proposal") return <CostlyProposalCardView message={message} card={card} />;
  if (card.kind === "team_week") return <TeamWeekCardView message={message} card={card} />;
  if (card.kind === "calendar_proposal") return <CalendarProposalCardView message={message} card={card} />;
  const done = connectAiDone(card, status.data, dir.agentById);
  const agents = joinNames(
    card.agentIds.map((id) => dir.agentById.get(id)?.name ?? t("channel.unknownAgent")),
    t,
  );
  const title = agents
    ? t("actionCard.connect_ai.title", { context: card.what, agents })
    : t(`connectAi.title.${card.what ?? "any"}`);
  if (done) {
    return (
      <RequestDone done label={title} morphKey={`act:${message.id}`}>
        {t("actionCard.connected")}: <b>{title}</b>
      </RequestDone>
    );
  }
  // A key named for no agent is the workspace's: "Add AI" on its key, as in Settings. Else Connect, which gives each
  // agent an AI and says what each person may do.
  const orgKey = card.agentIds.length === 0 && card.what === "api_key" && can(org, "manage_credentials");
  return (
    <RequestOpen
      morphKey={`act:${message.id}`}
      mine={connect !== null}
      icon="plug"
      label={title}
      action={
        connect ? (
          <EventPillAction
            primary
            onClick={() =>
              connect.open(
                orgKey
                  ? { account: true, start: "key", ...(card.provider ? { provider: card.provider } : {}) }
                  : {
                      intent: card.what,
                      provider: card.provider,
                      agentIds: card.agentIds,
                      agentId: card.agentIds[0],
                    },
              )
            }
          >
            {t("actionCard.connect")}
          </EventPillAction>
        ) : undefined
      }
      below={card.why ? <p>{inlineWords(card.why)}</p> : undefined}
    >
      {title}
    </RequestOpen>
  );
}

/**
 * "Connect Linear" / "Add MCP" (`offer_connect_app`) as a waiting pill: "Connect" opens the same connect dialog as
 * Settings, at the catalog entry or at connecting by address with the address filled in; the person signs in or types
 * the key there. Its why, address, how it signs in and the scopes it asks go under it. Every member connects it, as
 * their own when they may not add the team's ("Para quem" there); GitHub connects for the team only, so who may not
 * reads who does, with one tap to ask them. Done once the viewer has it, theirs or the team's: who uses it, in the
 * dialog's own sentence (the agent that posted it was woken to go on, `settleConnectCards`).
 */
function ConnectAppCardView({ card, messageId }: { card: ConnectAppCard; messageId: string }) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const dir = useDirectory(org.id);
  const catalog = useCatalog();
  const connections = useConnections(org.id);
  const servers = useCustomServers(org.id);
  const [flow, setFlow] = useState<FlowState | null>(null);
  const morphKey = `act:${messageId}`;
  const defs = catalog.data?.connectors ?? [];
  const def = defs.find((d) => d.id === card.connector) ?? null;
  const name = def ? connectorName(t, def) : card.url ? hostOf(card.url) : "";
  const title = name ? t("actionCard.connect_app.title", { name }) : t("actionCard.connect_app.mcp");
  const items = connectedItems(connections.data ?? [], servers.data ?? [], defs);
  const item = connectAppItem(card, items);
  if (item) {
    return (
      <RequestDone
        done
        label={title}
        morphKey={morphKey}
        note={
          item.ownerUserId
            ? t(item.agentIds.length > 0 ? "connectors.personal.done" : "connectFlow.done.nobody")
            : connectedSummary(t, item)
        }
      >
        <span className="ac-iconline">
          <ConnectorIcon def={item.def} label={itemName(t, item)} image={item.image} />
          <span>
            {t("actionCard.connected")}: <b>{itemName(t, item)}</b>
          </span>
        </span>
      </RequestDone>
    );
  }
  const admin = can(org, "manage_connectors");
  const renew = connectAppToRenew(card, items, { userId: me.user.id, managesConnectors: admin });
  const may = admin || personalServesAgents(card.connector);
  const deciders = joinNames(
    (card.deciderIds ?? []).map((id) => dir.memberById.get(id)?.name).filter((n): n is string => !!n),
    t,
  );
  return (
    <>
      <RequestOpen
        morphKey={morphKey}
        mine={may}
        icon="plug"
        label={title}
        action={
          may ? (
            <EventPillAction
              primary
              onClick={() =>
                setFlow(
                  renew
                    ? { step: 0, def: renew.def, item: renew, mode: "reconnect" }
                    : def
                      ? { step: 0, def, personal: !admin }
                      : { step: 0, def: null, url: card.url, personal: !admin },
                )
              }
            >
              {renew ? t("connectors.detail.reconnect") : t("actionCard.connect")}
            </EventPillAction>
          ) : undefined
        }
        below={
          <>
            {card.why && <p>{inlineWords(card.why)}</p>}
            {card.url && (
              <p>
                <code>{card.url}</code>
              </p>
            )}
            {card.signIn && <p className="muted">{connectSignInLine(t, card)}</p>}
            {!may && (
              <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <p>
                  {deciders
                    ? t("actionCard.connect_app.whoCan", { names: deciders })
                    : t("actionCard.connect_app.adminOnly")}
                </p>
                <AskAdminButton ask={{ what: "connector", messageId }} />
              </div>
            )}
          </>
        }
      >
        {title}
      </RequestOpen>
      <ConnectFlow flow={flow} onChange={setFlow} onClose={() => setFlow(null)} />
    </>
  );
}

/**
 * "Use this proxy" (`offer_proxy`, ADR 0262) as a waiting pill: who may set it saves it in one click (the server reads
 * the address from the person's message and hides its password there), then the card says where agents come out.
 * Who may not reads that an admin does.
 */
function ProxyCardView({ card, messageId }: { card: ProxyCard; messageId: string }) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const act = useAgentProxyMutations(org.id);
  const morphKey = `act:${messageId}`;
  const title = t("actionCard.proxy.title", { proxy: card.label });
  const where = card.machineName ?? t("actionCard.proxy.everyComputer");
  if (card.savedAt) {
    const exit = card.exit
      ? proxyTestLine(
          t,
          "ip" in card.exit ? { ok: true, ...card.exit } : { ok: false, reason: card.exit.failed },
          i18n.language,
        )
      : undefined;
    return (
      <RequestDone done label={title} morphKey={morphKey} note={exit}>
        {t("actionCard.proxy.saved", { proxy: card.label, where })}
      </RequestDone>
    );
  }
  const may = card.machineId === null ? can(org, "configure") : true;
  return (
    <RequestOpen
      morphKey={morphKey}
      mine={may}
      icon="globe"
      label={title}
      action={
        may ? (
          <EventPillAction
            primary
            disabled={act.fromCard.isPending}
            onClick={() => act.fromCard.mutate(messageId, { onError: (e) => toast.show(errorText(t, e), "error") })}
          >
            {t("actionCard.proxy.save")}
          </EventPillAction>
        ) : undefined
      }
      below={
        <>
          {card.why && <p>{inlineWords(card.why)}</p>}
          <p className="muted">
            {t("actionCard.proxy.for", { where })}
            {card.hasAuth ? ` · ${t("agentProxy.withSignIn")}` : ""}
          </p>
          {!may && <p>{t("actionCard.proxy.adminOnly")}</p>}
        </>
      }
    >
      {title}
    </RequestOpen>
  );
}

/**
 * "Install a skill" (`offer_install_skill`) as a waiting pill, its why and its link or .zip under it: "Install" opens
 * Install skill with the link or the .zip read, its skills listed to pick; its box turns what installs on for the
 * agent that posted the card (`agentId`). Who manages agents installs it for the team or for themselves, anyone else
 * as their own personal skill. Done once the library has a skill from that link, or every skill the .zip names.
 */
function InstallSkillCardView({
  card,
  agentId,
  morphKey,
}: {
  card: InstallSkillCard;
  agentId?: string | null;
  morphKey: string;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const admin = can(org, "manage_agents");
  const skills = useSkills(org.id);
  const [open, setOpen] = useState(false);
  const title = t("actionCard.install_skill.title");
  if (installSkillDone(card, skills.data ?? [])) {
    return (
      <RequestDone done label={title} morphKey={morphKey}>
        {t("actionCard.install_skill.done")}: <b>{installSkillSource(card)}</b>
      </RequestDone>
    );
  }
  return (
    <>
      <RequestOpen
        morphKey={morphKey}
        mine
        icon="book"
        label={title}
        action={
          <EventPillAction
            primary
            onClick={() => {
              // Kept for the way back from connecting GitHub on its site (SkillsSection).
              if (agentId && card.url) {
                sessionStore.set(STORAGE_KEYS.skillInstallFor, JSON.stringify({ url: card.url, agentId }));
              }
              setOpen(true);
            }}
          >
            {t("actionCard.install_skill.open")}
          </EventPillAction>
        }
        below={
          <>
            {card.why && <p>{inlineWords(card.why)}</p>}
            <p>
              <code>{installSkillSource(card)}</code>
            </p>
          </>
        }
      >
        {title}
      </RequestOpen>
      <InstallSkillDialog
        open={open}
        onOpenChange={setOpen}
        onInstalled={() => {}}
        initialUrl={open ? card.url : undefined}
        initialFile={open && card.file ? card.file : undefined}
        forAgentId={agentId ?? undefined}
        scope={admin ? undefined : "personal"}
      />
    </>
  );
}

/**
 * "Update skills" (`update_skill_from_source`) as a waiting pill, each skill a line under it with where it stands.
 * "Update" reads its link (new text applies, files that run wait); "Review" opens the skill, where its waiting update
 * is applied or refused. Done once every one was read after the card and nothing waits.
 */
function UpdateSkillsCardView({ message, card }: { message: Message; card: UpdateSkillsCard }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const may = can(org, "manage_agents");
  const skills = useSkills(org.id, true);
  const action = useSkillAction(org.id);
  const navigate = useNavigate();
  const rows = card.skillIds.map((id) => {
    const skill = skills.data?.find((s) => s.id === id);
    return { id, name: skill ? skillTitle(skill) : "", state: skillUpdateState(skill, message.createdAt) };
  });
  const title = t("actionCard.update_skills.title", { count: rows.length });
  if (skills.data && rows.every((r) => r.state === "done")) {
    return (
      <RequestDone done label={title}>
        {t("actionCard.update_skills.done")}:{" "}
        <b>
          {rows
            .map((r) => r.name)
            .filter(Boolean)
            .join(", ")}
        </b>
      </RequestDone>
    );
  }
  const update = (r: (typeof rows)[number]) =>
    action.mutate(
      { type: "updateFromSource", id: r.id },
      { onSuccess: (u) => toast.show(t(SKILL_UPDATE_TOAST[(u as SkillSourceUpdate).status], { name: r.name })) },
    );
  const named = rows.filter((r) => r.name);
  return (
    <RequestOpen
      mine={may}
      icon="book"
      label={title}
      below={
        <>
          {card.why && <p>{inlineWords(card.why)}</p>}
          {/* A skill a line, each with its own action ("Update", "Review"): the pill's sentence covers them all. */}
          <ul className="waitcard__lines">
            {named.map((r) => (
              <li key={r.id} className="ac-iconline">
                <Icon name={r.state === "done" ? "check" : "book"} size={14} />
                <span>
                  <b>{r.name}</b>
                  {r.state === "done" ? (
                    <> · {t("actionCard.update_skills.done")}</>
                  ) : !may ? (
                    r.state === "waiting" && <> · {t("actionCard.update_skills.waiting")}</>
                  ) : (
                    <>
                      {" · "}
                      {r.state === "waiting" ? (
                        <TextAction
                          onClick={() =>
                            void navigate({
                              to: "/org/$orgId/skills/$skillId",
                              params: { orgId: org.id, skillId: r.id },
                            })
                          }
                        >
                          {t("actionCard.update_skills.review")}
                        </TextAction>
                      ) : (
                        <TextAction pending={action.isPending} onClick={() => update(r)}>
                          {t("actionCard.update_skills.update")}
                        </TextAction>
                      )}
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {!may && <p>{t("actionCard.update_skills.adminOnly")}</p>}
        </>
      }
    >
      {title}
    </RequestOpen>
  );
}

/**
 * "Invite people" (`offer_invites`) as a waiting pill, its why and addresses under it: "Invite" opens the workspace's
 * invite dialog with the addresses filled in, as members; the person sends it there. Done once each address is
 * invited or a member.
 */
function InviteCardView({ card, morphKey }: { card: InviteCard; morphKey: string }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const invite = useInviteDialog();
  const mayInvite = can(org, "invite_people");
  const invitations = useAllInvitations(org.id, mayInvite);
  const members = useMembers(org.id);
  const title = t("actionCard.invite.title", { count: card.emails.length });
  const known = [
    ...(invitations.data ?? []).filter((i) => i.status === "pending").map((i) => i.email),
    ...(members.data ?? []).map((m) => m.email),
  ];
  if (inviteDone(card, known)) {
    return (
      <RequestDone done label={title} morphKey={morphKey}>
        {t("actionCard.invite.done")}: <b>{card.emails.join(", ")}</b>
      </RequestDone>
    );
  }
  return (
    <RequestOpen
      morphKey={morphKey}
      mine={mayInvite && invite !== null}
      icon="personAdd"
      label={title}
      action={
        mayInvite && invite ? (
          <EventPillAction primary onClick={() => invite.open({ emails: card.emails })}>
            {t("actionCard.invite.open")}
          </EventPillAction>
        ) : undefined
      }
      below={
        <>
          {card.why && <p>{inlineWords(card.why)}</p>}
          <p>{card.emails.join(", ")}</p>
          {!(mayInvite && invite) && <p>{t("actionCard.invite.adminOnly")}</p>}
        </>
      }
    >
      {title}
    </RequestOpen>
  );
}

/**
 * "Ada propõe um novo agente". While it is open, a request card like every other: the agent's reason, the draft in the
 * well (its face, name and role), and under "O que Ada recebe" the AI it would think with and what it gets, a line
 * each. Create makes it as it is, in one click, with each line the person may give; Review opens the new agent's
 * dialog filled in with it, the proposal beside the card; "Not now" says no; all three for who may create agents.
 * Then one line says what was decided, what it got still under "O que Ada recebe"; created, it links to the agent
 * there.
 *
 * The right hand's (ADR 0137) reads Criar e testar when it comes with a first task (created, the task goes from the
 * clicker in their DM with it, which opens) and Editar antes; a newer one for the same agent greys it out;
 * and a person who can't create agents sends it to whoever may (Pedir a um admin), then reads whom it went to. In
 * their inbox it is the same card (`ChangeRequestCard`).
 */
export function AgentProposalCardView({
  messageId,
  proposerId,
  card,
}: {
  messageId: string;
  proposerId: string | null;
  card: AgentProposalCard;
}) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const dir = useDirectory(org.id);
  const navigate = useNavigate();
  const ask = useAskAgentProposal(org.id);
  const members = useMembers(org.id).data ?? [];
  const roles = useRoles(org.id).data?.roles ?? [];
  const create = useCreateProposedAgent(org.id);
  const makeRoutine = useCreateProposedRoutine(org.id);
  const connect = useConnectAi();
  const newAgent = useNewAgent();
  const deny = useDenyAgentProposal(org.id);
  const toast = useToast();
  const openPanel = useOpenAgentPanel();
  const { why } = card.params;
  const draft = madeDraft(card);
  const [picked, setPicked] = useState<AgentAudience>();
  const audience = picked ?? startingAudience(card, me.user.id, proposedAudience(draft));
  const status = proposalStatus(card);
  // The right hand looked at it for the person it is for (ADR 0139): its line, Desfazer and "Por quê?".
  const delegate = card.delegate;
  const delegated = useDelegateLine(delegate);
  // Open until it expires: drawn again at that moment, even before the server's event says so.
  useExpired(status === "open" ? card.expiresAt : null);
  const decides = status === "open" && can(org, "create_agents");
  const agent = proposerId ? dir.anyAgent(proposerId) : undefined;
  const rightHand = isRightHand(agent);
  // The person it is for, who can't create agents: they send it on (the right hand's cards only).
  const asks = status === "open" && rightHand && !decides && card.forUserId === me.user.id;
  const proposer = agent?.name || t("channel.unknownAgent");
  const title = t("actionCard.agentProposal.title", { agent: proposer });
  // Who talks to it is chosen on the card itself while the viewer decides, never said twice.
  const lines = proposalLines(
    { ...card, params: { ...card.params, draft } },
    { userId: me.user.id, admin: can(org, "manage_agents") },
  ).filter((l) => !(decides && l.key === "setting:audience:"));
  const failed = (error: unknown) => toast.show(errorText(t, error), "error");
  const busy = create.isPending || deny.isPending;
  // Only for the person it was written for: anyone else (an admin from the inbox) gets the plain Criar.
  const firstTask = rightHand && card.forUserId === me.user.id ? card.params.firstTask : undefined;
  const test = Boolean(firstTask);
  const sent =
    asks && card.askedAt
      ? sentToText(
          t,
          i18n.language,
          holdersOf(members, roles, "create_agents").map((m) => m.name),
          card.askedAt,
        )
      : null;
  if (status === "superseded") {
    return (
      <RequestCard
        id={messageId}
        kind="agent"
        agent={agent}
        label={title}
        mine={false}
        muted
        waitingFor={t("rightHand.card.superseded")}
        lead={why || title}
        object={{
          logo: <AgentAvatar name={draft.name} appearance={lookOf(draft)} size="md" />,
          title: draft.name,
          detail: draft.role || `@${draft.handle}`,
        }}
        what={draft.name}
      />
    );
  }
  // Created, refused or expired: the same card, how it ended where its buttons were, and what can still be done
  // (its page, a routine left to make) under its lines. No one decided one that ran out: it expired at its deadline.
  const open = status === "open";
  const byRightHand =
    status === "created" && delegated && (delegate?.state === "approved" || delegate?.state === "undone");
  const at = byRightHand ? delegate?.at : status === "expired" ? card.expiresAt : card.decidedAt;
  const decider = dir.memberById.get(card.decidedByUserId ?? "")?.name;
  const answer: RequestAnswer | undefined = open
    ? undefined
    : {
        done: byRightHand ? delegate?.state === "approved" : status === "created",
        text: byRightHand ? delegated : agentProposalEnd(t, card, status, me.user.id, decider),
        note:
          byRightHand && delegate?.state === "approved"
            ? delegateUndoLine(t, i18n.language, delegate, draft.name)
            : undefined,
        time: at ? whenAt(t, i18n.language, at) : undefined,
        action: byRightHand ? <DelegateUndo d={delegate} agentId={card.agentId} /> : undefined,
      };
  const after = status === "created" && (card.agentId || routineLeft(card)) && (
    <div className="ac-acts">
      {card.agentId && (
        <Button asChild size="sm" variant="ghost">
          {/* In a conversation, its page opens in the panel beside it. */}
          <Link
            to="/org/$orgId/agents/$agentId"
            params={{ orgId: org.id, agentId: card.agentId }}
            onClick={openPanel ? (e) => inPlaceClick(e, () => card.agentId && openPanel(card.agentId)) : undefined}
          >
            {t("newAgent.openProfile")}
          </Link>
        </Button>
      )}
      {routineLeft(card) &&
        // Who created it, or who may make a routine for it (`createsRoutinesFor`: the server's `createRoutine`, ADR 0085
        // addendum of 2026-11-17).
        (card.decidedByUserId === me.user.id || createsRoutinesFor(dir.agentById.get(card.agentId ?? ""))) && (
          // Not made with it (the agent wasn't where it reports yet): made from here once it is.
          <Button
            size="sm"
            variant="ghost"
            loading={makeRoutine.isPending}
            onClick={() => makeRoutine.mutate(messageId, { onError: failed })}
          >
            {t("newAgent.routineKeep", { name: draft.routine?.name })}
          </Button>
        )}
    </div>
  );
  return (
    <RequestCard
      id={messageId}
      kind="agent"
      agent={agent}
      label={title}
      mine={decides}
      waitingFor={t(asks && !card.askedAt ? "rightHand.card.onlyCreators" : "proposals.waitingAdmin")}
      answer={answer}
      lead={(byRightHand && delegate?.reason) || why || title}
      object={{
        logo: <AgentAvatar name={draft.name} appearance={lookOf(draft)} size="md" />,
        title: draft.name,
        // One fact at a glance; its AI and what it gets wait under "O que Ada recebe".
        detail: draft.role || `@${draft.handle}`,
        more: t("actionCard.agentProposal.lines", { name: draft.name }),
      }}
      details={<ProposalLines lines={lines} draft={draft} />}
      body={
        decides || (open && delegated) || after ? (
          <>
            {decides && (
              <div className="rq__who">
                <NewAudience
                  value={audience}
                  onChange={setPicked}
                  {...proposedOwner(draft, me.user.id)}
                  idPrefix={messageId}
                  disabled={busy}
                />
              </div>
            )}
            {open && <DelegateNote d={delegate} />}
            {after}
          </>
        ) : undefined
      }
      actions={
        !open ? undefined : decides ? (
          <>
            <Button
              size="sm"
              variant="primary"
              loading={create.isPending}
              disabled={deny.isPending}
              onClick={() =>
                create.mutate(
                  { messageId, test, audience: picked && audiencePatch(picked) },
                  {
                    // Nothing to think with yet (the clicker's accounts decide, not the suggestion): it is
                    // created all the same, and Connect opens for it. Tried: its DM, the task in the composer.
                    onSuccess: ({ agent: made, ai, testChannelId }) => {
                      if (ai === "none") connect?.open({ agentId: made.id, agentIds: [made.id] });
                      else if (testChannelId) {
                        if (firstTask) setDraftFor(`agent:${made.id}`, firstTask);
                        void navigate({
                          to: "/org/$orgId/dm/agent/$agentId",
                          params: { orgId: org.id, agentId: made.id },
                        });
                      }
                    },
                    onError: failed,
                  },
                )
              }
            >
              {test ? t("rightHand.card.createTest") : t("newAgent.create", { name: draft.name })}
            </Button>
            {newAgent && (
              // The new agent's dialog filled in with the draft, the proposal beside it (ADR 0081, ADR 0164).
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  newAgent.open({
                    proposal: {
                      messageId,
                      card,
                      proposerId,
                      proposerName: proposer,
                      ...(firstTask ? { firstTask } : {}),
                      ...(picked ? { audience: picked } : {}),
                    },
                  })
                }
              >
                {t(rightHand ? "rightHand.card.editFirst" : "actionCard.agentProposal.review")}
              </Button>
            )}
            <MoreMenu loading={deny.isPending} disabled={create.isPending}>
              <MenuItem onSelect={() => deny.mutate(messageId, { onError: failed })}>
                {t("rightHand.card.dismiss")}
              </MenuItem>
            </MoreMenu>
          </>
        ) : sent ? (
          <span className="rq__sent ac-iconline">
            <Icon name="arrowUp" size={14} />
            <span>{sent}</span>
          </span>
        ) : asks ? (
          <Button
            size="sm"
            variant="primary"
            loading={ask.isPending}
            onClick={() => ask.mutate(messageId, { onError: failed })}
          >
            {t("rightHand.card.askAdmin")}
          </Button>
        ) : undefined
      }
      what={draft.name}
      locked={busy || ask.isPending}
    />
  );
}

/**
 * What the proposed agent gets, a line each: the AI it would think with, its channels, its apps and mailboxes at their
 * level, its routine and what each run is told. A line the viewer can't give says who gives it; created in one click,
 * the lines it got take a check.
 */
function ProposalLines({ lines, draft }: { lines: ProposalLine[]; draft: AgentDraft }) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const dir = useDirectory(org.id);
  const channels = useChannels(org.id);
  const apps = useConnectedById();
  const mail = useMailAccounts(org.id);
  const modelLabel = useModelLabel();
  const says = (level: "read" | "write" | undefined, name: string) =>
    t(level === "write" ? "newAgent.preview.readsWrites" : "newAgent.preview.reads", { name });
  const shown = (l: ProposalLine): { icon: ReactNode; text: string } => {
    if (l.kind === "approvals")
      return {
        icon: <Icon name="shield" size={14} />,
        text: `${t("approvalsLevel.title")}: ${t(`approvalsLevel.${draft.approvals ?? "risky"}.when`)}`,
      };
    if (l.kind === "setting") {
      const setting = draft.settings?.find((s) => settingKey(s) === l.id);
      const words = setting
        ? settingLineText(
            t,
            i18n.language,
            { ...setting, from: null },
            {
              model: (id) => modelLabel(id) ?? id,
              person: (id) => dir.memberById.get(id)?.name,
              channel: (id) => channels.data?.find((c) => c.id === id)?.name,
              role: dir.roleName,
            },
          )
        : null;
      return {
        icon: (
          <Icon
            name={
              setting?.field === "audience"
                ? AUDIENCE_ICON[(setting.to as { mode?: AudienceMode }).mode ?? "everyone"]
                : "cog"
            }
            size={14}
          />
        ),
        text: words ? `${words.field}: ${words.to}` : l.id,
      };
    }
    if (l.kind === "channel") {
      const name = channels.data?.find((c) => c.id === l.id)?.name;
      return {
        icon: <Icon name="channel" size={14} />,
        text: name ?? t("actionCard.agentProposal.aChannel"),
      };
    }
    if (l.kind === "app") {
      const item = apps.get(l.id);
      const name = item ? itemName(t, item) : t("actionCard.agentProposal.anApp");
      return {
        icon:
          item && hasOwnMark(item.def, item.image) ? (
            <ConnectorIcon def={item.def} image={item.image} label={name} size="line" />
          ) : (
            <Icon name="plug" size={14} />
          ),
        text: says(l.level, name),
      };
    }
    if (l.kind === "mail") {
      const box = draft.mail?.find((m) => m.accountId === l.id);
      const account = mail.data?.find((a) => a.id === l.id);
      return {
        icon: account ? <MailIcon choice={choiceOf(account)} size="line" /> : <Icon name="mail" size={14} />,
        text: says(l.level, box?.address ?? ""),
      };
    }
    const routine = draft.routine;
    return {
      icon: <Icon name="routines" size={14} />,
      text: routine ? [routine.name, proposedRoutineWhen(t, i18n.language, routine)].join(" · ") : l.id,
    };
  };
  const needs = (l: ProposalLine) =>
    !l.needs
      ? null
      : l.needs.who === "admin"
        ? t("actionCard.agentProposal.needsAdmin")
        : t("actionCard.agentProposal.needsPerson", {
            name: dir.memberById.get(l.needs.userId)?.name ?? t("actionCard.agentProposal.itsOwner"),
          });
  const ai = draft.ai;
  return (
    <ul className="waitcard__lines" aria-label={t("actionCard.agentProposal.lines", { name: draft.name })}>
      <li className="ac-iconline">
        {ai.kind === "account" ? <BrainLogo kind={ai.brain} size="xs" /> : <Icon name="brainAgent" size={14} />}
        <span>{suggestedAiText(t, ai)}</span>
      </li>
      {lines.map((l) => {
        const { icon, text } = shown(l);
        const who = needs(l);
        return (
          <li key={l.key} className="ac-iconline" data-given={l.given ?? undefined}>
            {l.given ? <Icon name="check" size={14} /> : icon}
            <span>
              {codeAndBold(text)}
              {who && <span className="waitcard__needs"> · {who}</span>}
              {l.kind === "routine" && l.given === false && (
                <span className="waitcard__needs"> · {t("actionCard.agentProposal.routineNotMade")}</span>
              )}
              {l.kind === "routine" && draft.routine && (
                <span className="waitcard__prompt">{draft.routine.prompt}</span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
