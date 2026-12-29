import {
  type Agent,
  type Approval,
  type Member,
  sendHelpers,
  UNTYPED,
  useAgents,
  useApprovals,
  useApprovalsDeciding,
  useApprovalTrigger,
  useDecideApproval,
  usePostMessage,
  useRoles,
  useRoutineZone,
} from "@agenteschat/client";
import { ownerNameOf } from "@agenteschat/client/lib/agent-owner";
import {
  approvalLine,
  approveAllScope,
  approveAlwaysAlso,
  approveAlwaysOn,
  approvedAlone,
  decidedRuns,
  type LinePlace,
} from "@agenteschat/client/lib/approval-card";
import {
  aheadPhase,
  approvalEndedAt,
  isOutsideRequest,
  type PlanAsk,
  planAskOf,
} from "@agenteschat/client/lib/approval-kind";
import { approvalOriginShort, approvalWhy, approvalWords } from "@agenteschat/client/lib/approval-origin";
import {
  type ApprovalWarning,
  approvalChange,
  approvalDetail,
  approvalPlace,
  approvalSaidKeys,
  approvalWarning,
  whereOnCard,
} from "@agenteschat/client/lib/approval-review";
import {
  aheadEndLine,
  approvalAskLine,
  approvalGroupWaitsFor,
  approvalLetter,
  approvalLetterKeys,
  approvalLetterTo,
  approvalOwnerOf,
  approvalPostFiles,
  approvalTitle,
  approvalWaitsFor,
  asksAnotherAsker,
  decisionOutcome,
  requesterDecidesLine,
} from "@agenteschat/client/lib/approval-words";
import { errorText } from "@agenteschat/client/lib/errors";
import { daysBetween, firstName, formatTime, nextLabel, whenAt } from "@agenteschat/client/lib/format";
import { messagePath } from "@agenteschat/client/lib/message-links";
import { around, sentText, visibleText } from "@agenteschat/client/lib/text";
import { isPersonal } from "@agenteschat/client/lib/workspace-mode";
import { Button, cx, Icon, type IconName } from "@agenteschat/ui";
import type { TFunction } from "i18next";
import { Fragment, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppLink } from "@/chat/AppLink";
import { AheadLine, ApprovalGroupMore, ApprovalMore, CancelAhead } from "@/components/ApprovalItem";
import { hasOwnMark } from "@/components/ConnectorIcon";
import { DetailsLink } from "@/components/details-link";
import { EmailFiles } from "@/components/EmailFiles";
import { useOrg } from "@/components/org-context";
import { useOverflows } from "@/hooks/useOverflows";
import { inlineWords, Markdown } from "@/lib/markdown";
import { softBreaks } from "@/lib/soft-breaks";
import { useToast } from "@/lib/toast";
import {
  ApproveAll,
  ApproveButton,
  approveAllPartial,
  ConnectorMark,
  ExactAction,
  HeldLine,
  RefuseBox,
  RefuseButton,
  useApprovalVia,
} from "@/pages/ApprovalsPage";
import { type RequestAnswer, RequestCard, RequestMore, RequestResultLine, useExpired } from "./RequestCard";
import { useRequestDock } from "./RequestDock";

/** The warning line's icon, by what it warns of. */
const WARNING_ICON: Record<ApprovalWarning, IconName> = {
  production: "alert",
  leaves: "external",
  noUndo: "alert",
  revert: "undo",
  unsent: "mail",
  computer: "computer",
};

/**
 * What a request will do, at a glance (ADR 0273): the action with its object, where it acts (the repository and the
 * service or the app's own tool, or the mailbox an email goes from), the one warning worth saying, and the text it
 * will write.
 */
export function useApprovalGlance(approval: Approval) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const via = useApprovalVia(approval);
  const { email } = approval;
  // The cards list an email's files under this title (`EmailFiles`).
  const title = approvalTitle(t, email ? { ...approval, email: { ...email, files: undefined } } : approval);
  if (
    approval.tool === "request_public_link" ||
    (approval.tool === "request_permission" && approval.status === "pending")
  ) {
    const where = approvalDetail(approval, { t, title });
    return { title, where, card: { card: where, marked: false }, warning: undefined, risk: undefined, change: null };
  }
  // The read draws the service's mark before these words, and a mark alone says nothing: the tool is named beside a
  // place, and a connector even alone; the app's own tool with no place gives no words, so the read draws no line.
  const place = approvalPlace(approval);
  const where = approval.email
    ? t("approval.from", { mailbox: approval.email.from || approval.email.mailbox })
    : [place, place || via.kind === "connector" ? via.name : null].filter(Boolean).join(" · ") || undefined;
  const tt = t as unknown as (key: string, options?: Record<string, unknown>) => string;
  const found = approvalWarning(approval);
  const warning = found
    ? {
        text: tt(
          `approval.warning.${found.warning === "leaves" && isPersonal(org) ? "leavesPersonal" : found.warning}`,
        ),
        icon: WARNING_ICON[found.warning],
        tone: found.tone,
      }
    : undefined;
  // On the card, where it acts only for a connector and only what the title doesn't say (`whereOnCard`): its mark at the
  // text's size before the place, else its name in the words. The app's own tools and a mailbox: nothing.
  const card = approval.email
    ? { card: null, marked: false }
    : whereOnCard(approvalPlace(approval), title, {
        kind: via.kind === "connector" ? "connector" : via.kind === "mail" ? "mail" : "builtin",
        name: via.name,
        logo: hasOwnMark(via.def, via.image),
      });
  // Only production and an action that leaves the company say so on the approve button itself (its tip).
  const risk = found && (found.warning === "production" || found.warning === "leaves") ? warning?.text : undefined;
  return { title, where, card, warning, risk, change: approvalChange(approval) };
}

/** A request's one warning (`approvalWarning`): its mark and its words, amber for what can't be taken back. */
export function ApprovalWarningLine({
  warning,
  className,
}: {
  warning: ReturnType<typeof useApprovalGlance>["warning"];
  className?: string;
}) {
  if (!warning) return null;
  return (
    <p className={cx("rq__warning ac-iconline", className)} data-tone={warning.tone}>
      <Icon name={warning.icon} size={14} />
      <span>{warning.text}</span>
    </p>
  );
}

/**
 * To whoever decides a request to read first (`Approval.readFirst`), right over what it would let out: that it may hold
 * something from inside the workspace.
 */
export function MayHoldInside({ approval, className }: { approval: Approval; className?: string }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  // What a company's door or another system holds is read first for its own sake, not for what it lets out.
  if (
    !approval.readFirst ||
    approval.door ||
    isOutsideRequest(approval) ||
    approval.status !== "pending" ||
    !approval.canDecide
  )
    return null;
  return (
    <p className={cx("rq__warning rq__warning--read ac-iconline", className)}>
      <Icon name="eye" size={14} />
      <span>{t("approval.mayHoldInside", { org: org.name })}</span>
    </p>
  );
}

/** A card's title. An email's wraps between its parts: what is done, the address it goes to, the words after it. */
function titleLine(approval: Approval, title: string): ReactNode {
  const to = approval.email?.to[0] ?? "";
  const cut = around(title, to);
  if (!cut) return title;
  return [cut[0], to, cut[1]].map((part, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one title, in its order
    <Fragment key={i}>
      {/^\s/.test(part) && " "}
      {part.trim() && <span className="email-letter__part">{part.trim()}</span>}
      {/\S\s+$/.test(part) && " "}
    </Fragment>
  ));
}

/** A post on its card's face: the names of the files it makes public, then its text. Nothing for any other request. */
function PostOnCard({ approval, change }: { approval: Approval; change: ReturnType<typeof approvalChange> }) {
  const { t } = useTranslation();
  const files = approvalPostFiles(approval);
  if (!files) return null;
  return (
    <div className="rq-post">
      <div className="rq-change">
        <span className="rq-change__label">{t("issues.files.title")}</span>
        <p>{files}</p>
      </div>
      {change && <ApprovalChange change={change} />}
    </div>
  );
}

/** The text a request will write, as the conversation draws it, under what it is ("New description"). */
export function ApprovalChange({ change }: { change: NonNullable<ReturnType<typeof approvalChange>> }) {
  const { t } = useTranslation();
  const tt = t as unknown as (key: string) => string;
  return (
    <div className="rq-change">
      <span className="rq-change__label">{tt(`approval.change.${change.kind}`)}</span>
      <Markdown source={change.text} variant="message" excerpt />
    </div>
  );
}

/**
 * Who a request waits for by name when nobody was named: the person or the role that answers for it (ADR 0085,
 * addendum of 2026-11-21), the request's own first, else its agent's.
 */
export function useOwnerName(approval: Approval | undefined, agent: Agent | undefined, members: Map<string, Member>) {
  const { org } = useOrg();
  const roles = useRoles(org.id).data?.roles;
  if (!approval) return undefined;
  return ownerNameOf(approvalOwnerOf(approval, agent), {
    person: (id) => members.get(id)?.name,
    role: (id) => roles?.find((r) => r.id === id)?.name,
  });
}

/**
 * A pending request shows the action, reason and risk above the decision. The title's chevron opens the full
 * action, origin and approval settings: one to read first (`Approval.readFirst`) starts with them open, but not in the
 * dock, a few lines high, where its button opens it in its dialog. Someone who cannot decide sees who can. Once decided, the outcome takes the buttons' place in the same card (`ApprovalDecided`).
 */
export function ApprovalAsk({
  approval: row,
  agent,
  members,
  who,
  tail,
  neutral,
  origin,
  summary = false,
}: {
  approval: Approval;
  agent: Agent | undefined;
  members: Map<string, Member>;
  /** Who asks, before the kind (Notificações: the card stands away from its conversation). */
  who?: ReactNode;
  /** After the fuse at the footer's end (the notifications' Remind me later and Done). */
  tail?: ReactNode;
  /** A docked request from outside the loaded messages. Its link returns to the original card. */
  origin?: ReactNode;
  /** I may decide it, but the agent asked someone else. */
  neutral?: boolean;
  /** One of a summary's cards: the line over them says what they are, so it has no header and no asking line. */
  summary?: boolean;
}) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const deciding = useApprovalsDeciding(org.id, [row.id]);
  // Past its deadline it has expired, even before the server's event says so.
  const expired = useExpired(row.status === "pending" ? row.expiresAt : null);
  const approval: Approval = expired && row.status === "pending" ? { ...row, status: "expired" } : row;
  const pending = approval.status === "pending";
  const [refusing, setRefusing] = useState(false);
  const roomy = useRequestDock() === null && !origin;
  const [open, setOpen] = useState(approval.readFirst === true && roomy);
  const why = approvalWords(approval);
  const ownerName = useOwnerName(approval, agent, members);
  const waits = approvalWaitsFor(approval, ownerName);
  const glance = useApprovalGlance(approval);
  const askForMe = asksAnotherAsker(approval, me.user.id);
  if (!pending && origin) return null;
  if (!pending) return <ApprovalDecided approval={approval} agent={agent} members={members} summary={summary} />;
  const item = { kind: "approval" as const, id: approval.id };
  const title = titleLine(approval, glance.title);
  // Why only its asker decides waits in the details and on "Pedir para mim"'s tip, never on the card's face.
  const askerOnly = askForMe ? t("approval.askerOnly", { name: waits }) : null;
  const details = (
    <ApprovalDetails approval={approval} glance={glance} why={why} members={members} askerOnly={askerOnly} face />
  );
  const ask = planAskOf(approval);
  return (
    <RequestCard
      id={approval.id}
      kind="approval"
      agent={agent}
      runId={approval.runId}
      who={who}
      label={t("approval.group")}
      mine={approval.canDecide}
      waitingFor={waits ? t("ask.waitingFor", { name: waits }) : t("approval.waitingAdmin")}
      waitsAct={askForMe ? <AskForMe items={[approval]} agent={agent} waits={waits} /> : undefined}
      heading={{
        title: origin ? (
          <DetailsLink className="wait-review__open" item={item} aria-haspopup="dialog">
            {title}
          </DetailsLink>
        ) : (
          title
        ),
        where: glance.card.card ?? undefined,
        mark: glance.card.marked ? <ConnectorMark approval={approval} /> : undefined,
      }}
      // Keep the reason with the decision, including when the summary supplies the header.
      lead={why ?? undefined}
      headless={summary}
      elsewhere={
        origin
          ? {
              neutral,
              links: (
                <div className="wait-review__links">
                  <DetailsLink className="rq__more" item={item} aria-haspopup="dialog">
                    {t("approval.seeDetails")} <Icon name="chevronRight" size={14} />
                  </DetailsLink>
                  {origin}
                </div>
              ),
            }
          : undefined
      }
      details={origin ? undefined : details}
      open={open}
      onOpenChange={origin ? undefined : setOpen}
      body={
        <>
          {/* What leaves is named before the buttons; opened, the details' letter has it. */}
          {!open && <EmailFiles files={approval.email?.files} />}
          {!open && <PostOnCard approval={approval} change={glance.change} />}
          <AheadLine approval={approval} className="ap-ask__ahead" />
        </>
      }
      actions={
        !approval.canDecide ? undefined : ask ? (
          <PlanAskActions approval={approval} ask={ask} />
        ) : refusing ? (
          <RefuseBox approval={approval} agent={agent} onCancel={() => setRefusing(false)} />
        ) : (
          <>
            <ApproveButton approval={approval} tip={glance.risk} whole={open && roomy} />
            <RefuseButton approval={approval} onRefusing={() => setRefusing(true)} />
            <ApprovalMore approval={approval} agent={agent} />
          </>
        )
      }
      more={t("approval.seeDetails")}
      end={tail}
      what={glance.title}
      locked={deciding}
    />
  );
}

/**
 * A plan ask's answers (`planAskOf`), in the plan owner's words: answer this person once, always (where the plan's
 * audience can take one more person: `approveAlways`), everyone, or no.
 */
function PlanAskActions({ approval, ask }: { approval: Approval; ask: PlanAsk }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const decide = useDecideApproval(org.id);
  const person = firstName(ask.personName);
  const go = (decision: "approve" | "refuse", always?: true | "everyone") =>
    decide.mutate(
      { id: approval.id, decision, ...(always ? { always } : {}) },
      { onError: (error) => toast.show(errorText(t, error), "error") },
    );
  return (
    <>
      <Button size="sm" variant="primary" disabled={decide.isPending} onClick={() => go("approve")}>
        {t("approval.planAsk.once", { person })}
      </Button>
      {approval.approveAlways && (
        <Button size="sm" disabled={decide.isPending} onClick={() => go("approve", true)}>
          {t("approval.planAsk.always", { person })}
        </Button>
      )}
      <Button size="sm" disabled={decide.isPending} onClick={() => go("approve", "everyone")}>
        {t("approval.planAsk.everyone")}
      </Button>
      <Button size="sm" variant="ghost" disabled={decide.isPending} onClick={() => go("refuse")}>
        {t("approval.planAsk.no")}
      </Button>
    </>
  );
}

/**
 * What "Ver detalhes" opens on a request: the agent's whole why where the card's face doesn't already open it (`face`),
 * the one warning worth saying, the message its run answers, what it will write (an email as it goes out), the exact
 * action, where it came from and who else may decide.
 */
function ApprovalDetails({
  approval,
  glance,
  why,
  members,
  askerOnly = null,
  face = false,
}: {
  approval: Approval;
  glance: ReturnType<typeof useApprovalGlance>;
  why: string | null;
  members: Map<string, Member>;
  /** Why someone else decides it: only its asker may, with their own access (`asksAnotherAsker`). */
  askerOnly?: string | null;
  face?: boolean;
}) {
  const { t } = useTranslation();
  const tt = t as unknown as (key: string, options?: Record<string, unknown>) => string;
  const origin = approvalOriginShort(approval);
  const decided = approval.status !== "pending";
  const requester = decided ? null : requesterDecidesLine(t, approval);
  return (
    <>
      {why && !face && <p className="rq__origin rq__why-all">{inlineWords(why, "rq-w")}</p>}
      {!decided && <ApprovalWarningLine warning={glance.warning} />}
      <ApprovalTriggerQuote approval={approval} members={members} />
      <MayHoldInside approval={approval} />
      <ApprovalPreview approval={approval} />
      {glance.change && <ApprovalChange change={glance.change} />}
      <ExactAction
        approval={approval}
        why={why}
        without={[glance.change?.key, ...approvalLetterKeys(approval), ...approvalSaidKeys(approval)]}
      />
      {origin && <p className="rq__origin">{tt(origin.key, origin.values)}</p>}
      {requester && <p className="rq__origin">{requester}</p>}
      {askerOnly && <p className="rq__origin">{askerOnly}</p>}
    </>
  );
}

/** A decided card's accessible name, by how it ended. */
const decidedLabel = (status: Approval["status"]) =>
  status === "approved"
    ? "approval.groupDone"
    : status === "expired"
      ? "approval.groupExpired"
      : status === "canceled"
        ? "approval.groupCanceled"
        : "approval.groupRefused";

/**
 * A decided request stays its card (ADR 0273, addendum of 2026-12-14, the second round's decided card): its title, the
 * agent's why in one quiet line, "Detalhes" opening what was approved, and how it ended in the buttons' place (who
 * decided, when, its mark in that state's color) with what can still be done about it (cancel one approved ahead,
 * decide the request it waits behind). In Bolhas it stays the agent's bubble.
 */
function ApprovalDecided({
  approval,
  agent,
  members,
  summary = false,
}: {
  approval: Approval;
  agent: Agent | undefined;
  members: Map<string, Member>;
  summary?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const known = useApprovals(org.id).data;
  const zone = useRoutineZone(org.id, approval.routineId);
  const glance = useApprovalGlance(approval);
  const why = approvalWords(approval);
  const answer = approvalAnswer(t, i18n.language, approval, me.user.id, members, approvalLine([approval], known), zone);
  return (
    <RequestCard
      id={approval.id}
      kind="approval"
      agent={agent}
      runId={approval.runId}
      label={t(decidedLabel(approval.status))}
      mine={approval.canDecide}
      heading={{
        title: titleLine(approval, glance.title),
        where: glance.card.card ?? undefined,
        mark: glance.card.marked ? <ConnectorMark approval={approval} /> : undefined,
      }}
      lead={summary ? undefined : (why ?? undefined)}
      headless={summary}
      details={<ApprovalDetails approval={approval} glance={glance} why={why} members={members} face={!summary} />}
      more={t("common.details")}
      moreName={t("approval.requestDetails")}
      what={glance.title}
      answer={answer}
    />
  );
}

/**
 * Requests decided together (`decidedRuns`: one title, one outcome, one decider, one minute) as one decided card: "6 ×
 * Dismiss alert" and how they ended, the agent's why when they share it, and the chevron listing each with its own why
 * and details.
 */
function ApprovalDecidedRun({
  items,
  agent,
  members,
}: {
  items: Approval[];
  agent: Agent | undefined;
  members: Map<string, Member>;
}) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const zone = useRoutineZone(org.id, items[0]?.routineId ?? null);
  const first = items[0];
  if (!first) return null;
  const title = `${items.length} × ${approvalTitle(t, first)}`;
  const whys = new Set(items.map((a) => approvalWords(a)));
  const why = whys.size === 1 ? approvalWords(first) : null;
  return (
    <RequestCard
      id={first.id}
      kind="approval"
      agent={agent}
      runId={first.runId}
      label={t(decidedLabel(first.status))}
      mine={first.canDecide}
      heading={{ title }}
      lead={why ?? undefined}
      details={
        <ul className="rq__runs">
          {items.map((a) => (
            <DecidedRunItem key={a.id} approval={a} members={members} />
          ))}
        </ul>
      }
      more={t("approval.runSeeAll", { count: items.length })}
      what={title}
      answer={approvalAnswer(t, i18n.language, first, me.user.id, members, new Map(), zone)}
    />
  );
}

/** One request of a decided run, listed: its why (else where it acted), and "Detalhes" at its end opening what it did. */
function DecidedRunItem({ approval, members }: { approval: Approval; members: Map<string, Member> }) {
  const { t } = useTranslation();
  const glance = useApprovalGlance(approval);
  const why = approvalWords(approval);
  const [open, setOpen] = useState(false);
  return (
    <li className="rq__run" data-status={approval.status} data-open={open || undefined}>
      <span className="rq__run-why">{inlineWords(why ?? glance.where ?? glance.title, "dr")}</span>
      {/* Every row reads "Detalhes": a screen reader hears which one, its visible words first. */}
      <RequestMore
        open={open}
        onClick={() => setOpen(!open)}
        name={`${t(open ? "approval.hideDetails" : "common.details")}: ${approvalWhy(approval) ?? glance.title}`}
      >
        {t(open ? "approval.hideDetails" : "common.details")}
      </RequestMore>
      {open && (
        <div className="rq__details">
          <ApprovalDetails approval={approval} glance={glance} why={why} members={members} face />
        </div>
      )}
    </li>
  );
}

/**
 * How a request ended, for its folded card: who decided ("Approved by you", "Refused by Ana, covering for Bia") in that
 * state's color, when (the card's one time then; an expired one by its deadline, `approvalEndedAt`), when one approved
 * ahead runs or ran and the reason under it, and Cancel while that can still be withdrawn.
 */
function approvalAnswer(
  t: TFunction,
  locale: string,
  approval: Approval,
  meId: string,
  members: Map<string, Member>,
  /** Where it stands among the requests asked before it (`approvalLine`): approved and waiting, it says for what. */
  line: Map<string, LinePlace>,
  /** The zone its routine runs in (`useRoutineZone`): a run's time reads as on the routine's page. */
  zone: string,
): RequestAnswer {
  const ahead = aheadPhase(approval);
  const waitsOn = line.get(approval.id)?.waitsOn;
  const ended = approvalEndedAt(approval);
  const lines = endNotes(t, locale, approval, zone);
  return {
    done: approval.status === "approved",
    refused: approval.status === "refused",
    text: decisionOutcome(t, approval, meId, (id) => members.get(id)?.name),
    time: ended ? endedWords(t, locale, approval, ended) : undefined,
    note: waitsOn ? (
      <HeldLine approval={approval} waitsOn={waitsOn} />
    ) : lines.length > 0 ? (
      lines.map((l) => <p key={l}>{l}</p>)
    ) : undefined,
    action: ahead === "scheduled" && approval.canCancel ? <CancelAhead id={approval.id} /> : undefined,
  };
}

/** What a decided request says under how it ended: when an approved-ahead one runs or ran, and the refusal's reason. */
function endNotes(t: TFunction, locale: string, approval: Approval, zone: string): string[] {
  const ahead = aheadPhase(approval);
  return [
    ahead === "scheduled" && approval.runAt
      ? t("approval.ahead.scheduled", { when: nextLabel(locale, approval.runAt, zone) })
      : ahead === "ran" && approval.executedAt
        ? t("approval.ahead.ran", { when: whenAt(t, locale, approval.executedAt) })
        : aheadEndLine(t, approval),
    approval.reason ? t("approval.reasonLine", { reason: approval.reason }) : null,
  ].filter((l): l is string => Boolean(l));
}

/**
 * The message a request's run answers (`trigger`, read on its own), quoted with who wrote it and when, and "Abrir na
 * conversa" at that message: what led to the request, to read in its thread. Nothing for a request with none (a
 * mission's) or in a conversation the viewer doesn't read. The email an answer goes to (`from`) is in no conversation:
 * who wrote it and its words as plain text, for its writer is someone outside.
 */
export function ApprovalTriggerQuote({ approval, members }: { approval: Approval; members: Map<string, Member> }) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const trigger = useApprovalTrigger(org.id, approval.id, Boolean(approval.runId)).data;
  const agents = useAgents(org.id, trigger?.author.type === "agent").data;
  if (!trigger) return null;
  const when = ` · ${whenAt(t, i18n.language, trigger.at)}`;
  if (trigger.from)
    return (
      <figure className="rq-trigger">
        <figcaption className="rq-trigger__head">
          {softBreaks(t("approval.trigger.email", { from: visibleText(trigger.from) }), "@.")}
          {when}
        </figcaption>
        {trigger.text && <EmailQuote text={sentText(trigger.text)} />}
      </figure>
    );
  const { type, id } = trigger.author;
  const name =
    type === "person" && id
      ? members.get(id)?.name
      : type === "agent"
        ? agents?.find((a) => a.id === id)?.name
        : undefined;
  return (
    <figure className="rq-trigger">
      <figcaption className="rq-trigger__head">
        {name ? t("approval.trigger.from", { name }) : t("approval.trigger.plain")}
        {when}
      </figcaption>
      <blockquote className="rq-trigger__text">
        <Markdown source={trigger.text} variant="message" excerpt />
      </blockquote>
      <AppLink
        path={messagePath(org.id, { id: trigger.messageId, channelId: trigger.channelId, threadId: trigger.threadId })}
        className="rq-trigger__open ac-link ac-link--muted"
      >
        {t("approval.trigger.open")}
      </AppLink>
    </figure>
  );
}

/** Past ten lines an email's words fold to six (`request-card.css`): never for a last line or two. */
const QUOTE_FOLDS_OVER = 200;

/** An email's words, plain: whole, or a long one's first lines and the rest after "See more". */
function EmailQuote({ text }: { text: string }) {
  const { t } = useTranslation();
  const [whole, setWhole] = useState(false);
  const box = useRef<HTMLQuoteElement>(null);
  const folded = useOverflows(box, !whole, QUOTE_FOLDS_OVER) && !whole;
  return (
    <>
      <blockquote ref={box} className={cx("rq-trigger__text rq-trigger__text--plain", folded && "is-folded")}>
        {text}
      </blockquote>
      {folded && (
        <Button variant="link" className="folded-body__more" onClick={() => setWhole(true)}>
          {t("channel.long.more")}
        </Button>
      )}
    </>
  );
}

/**
 * A connector's message as it will go out (its subject, to whom, its words), in a request's details. An email of a
 * mailbox shows as the email itself there (`ExactAction`).
 */
function ApprovalPreview({ approval }: { approval: Approval }) {
  const { t } = useTranslation();
  const letter = approval.email ? null : approvalLetter(approval);
  if (!letter) return null;
  const to = approvalLetterTo(t, letter);
  return (
    <div className="rq-mail">
      {letter.subject && <b className="rq-mail__subject">{letter.subject}</b>}
      {to && <span className="rq-mail__to">{softBreaks(to, "@.")}</span>}
      <p className="rq-mail__body">{letter.body}</p>
    </div>
  );
}

/**
 * When a request ended, as its card says it: the clock on the day it was asked (the conversation's day says that day),
 * else with its day ("ontem 10:30", "12 out").
 */
const endedWords = (t: TFunction, locale: string, approval: Approval, ended: string) =>
  daysBetween(ended, new Date(approval.createdAt)) === 0 ? formatTime(locale, ended) : whenAt(t, locale, ended);

/**
 * Several requests of one agent in one conversation, on one card (the server joins them: `openApprovalCard`): who asks
 * and how many, one line per request (its action and service) opening its own details with its own decision, then
 * "Aprovar tudo" / "Recusar tudo" over the ones listed now and the ⋯ with "Aprovar sempre" per kind
 * (`ApprovalGroupMore`); one left, its own buttons and ⋯ as on a card of one. A decided request stays a quiet line with
 * how it ended. With every request decided, each stays its own card with how it ended (`ApprovalDecided`).
 */
export function ApprovalGroupAsk({
  items,
  agent,
  members,
  who,
  tail,
  more = true,
}: {
  items: Approval[];
  agent: Agent | undefined;
  members: Map<string, Member>;
  /** Who asks, before the kind (Notificações: the card stands away from its conversation). */
  who?: ReactNode;
  /** After the decision at the footer's end (the notifications' Remind me later and Done). */
  tail?: ReactNode;
  /** Off where the page holds their ⋯ (the inbox's open item). */
  more?: boolean;
}) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const deciding = useApprovalsDeciding(
    org.id,
    items.map((a) => a.id),
  );
  const known = useApprovals(org.id).data;
  const [refusing, setRefusing] = useState(false);
  const first = items[0];
  const ownerName = useOwnerName(first, agent, members);
  if (!first) return null;
  const waiting = items.filter((a) => a.status === "pending");
  if (waiting.length === 0) {
    const line = approvalLine(items, known);
    const runs = decidedRuns(
      items,
      (a) => approvalTitle(t, a),
      (a) => Boolean(line.get(a.id)?.waitsOn),
    );
    return (
      <>
        {runs.map((run) =>
          run.length > 1 ? (
            <ApprovalDecidedRun key={run[0]?.id} items={run} agent={agent} members={members} />
          ) : (
            run.map((a) => <ApprovalDecided key={a.id} approval={a} agent={agent} members={members} />)
          ),
        )}
      </>
    );
  }
  const mine = waiting.some((a) => a.canDecide);
  const waits = approvalGroupWaitsFor(items, ownerName);
  // Every request still waiting uses the asker's own access and isn't mine: why, and a way to have them asked of me.
  const askForMe = waiting.every((a) => asksAnotherAsker(a, me.user.id));
  const always = approveAlwaysOn(items);
  const partial = approveAllPartial(t, items, waits);
  const line = approvalLine(items, known);
  const { ids } = approveAllScope(items);
  // One left to decide here: its own buttons at the foot, as on a card of one. Not under another to read first, whose
  // decision is with its words: these would read as its own.
  const solo =
    ids.length === 1 && !waiting.some((a) => a.canDecide && approvedAlone(a))
      ? waiting.find((a) => a.id === ids[0])
      : undefined;
  return (
    <RequestCard
      id={first.id}
      kind="approval"
      agent={agent}
      runId={first.runId}
      who={who}
      label={t("approval.group")}
      mine={mine}
      waitingFor={waits ? t("ask.waitingFor", { name: waits }) : t("approval.waitingAdmin")}
      waitsAct={askForMe ? <AskForMe items={waiting} agent={agent} waits={waits} /> : undefined}
      heading={{
        title: t("approval.groupHead", { count: waiting.length, name: agent?.name ?? t("channel.unknownAgent") }),
      }}
      body={
        <>
          <ul className="rq__items">
            {items.map((a) => (
              <GroupItem
                key={a.id}
                approval={a}
                always={always.has(a.id)}
                also={approveAlwaysAlso(items, a)}
                place={line.get(a.id)}
                agent={agent}
                members={members}
              />
            ))}
          </ul>
          {partial && <p className="rq__note">{partial}</p>}
        </>
      }
      actions={
        ids.length > 1 ? (
          <>
            <ApproveAll items={items} />
            {more && <ApprovalGroupMore items={items} agent={agent} />}
          </>
        ) : solo && refusing ? (
          <RefuseBox approval={solo} agent={agent} onCancel={() => setRefusing(false)} />
        ) : solo ? (
          <>
            <SoloApprove approval={solo} />
            <RefuseButton approval={solo} onRefusing={() => setRefusing(true)} />
            {more && <ApprovalMore approval={solo} agent={agent} />}
          </>
        ) : undefined
      }
      // No countdown (ADR 0273).
      end={tail}
      what={approvalAskLine(t, mine, waiting.length)}
      locked={deciding}
    />
  );
}

/**
 * Asks the agent in the request's conversation, mentioning it (`body`): "Pedir de novo" on an expired request (an
 * approval's or a secret's), "Pedir para mim" on one only its asker decides.
 */
export function AskAgentButton({
  request,
  body,
  icon,
  link = false,
  title,
  children,
}: {
  request: Pick<Approval, "agentId" | "channelId" | "threadId">;
  body: string;
  icon?: IconName;
  /** The card's quiet action: its words alone, at the line's size. */
  link?: boolean;
  title?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const toast = useToast();
  const post = usePostMessage(org.id, request.channelId, {
    me: { id: me.user.id },
    mentioned: () => [request.agentId],
    onSent: () => toast.show(t("approvals.againSent"), "info"),
  });
  return (
    <Button
      size="sm"
      variant={link ? "link" : undefined}
      icon={icon}
      title={title}
      loading={post.isPending}
      disabled={post.isPending || post.isSuccess}
      onClick={(e) => {
        e.stopPropagation();
        sendHelpers(post).send(body, request.threadId, UNTYPED);
      }}
    >
      {children}
    </Button>
  );
}

/**
 * "Pedir para mim", quiet at the end of the waiting line: the agent asks again in the viewer's turn, so the new request
 * is theirs to decide. Its tip says why only the asker decides this one.
 */
function AskForMe({ items, agent, waits }: { items: Approval[]; agent: Agent | undefined; waits: string | undefined }) {
  const { t } = useTranslation();
  const [first] = items;
  if (!agent || !first) return null;
  const title = items.map((a) => approvalTitle(t, a)).join(", ");
  return (
    <AskAgentButton
      request={first}
      link
      title={t("approval.askerOnly", { name: waits })}
      body={t("approval.askForMeBody", { handle: agent.handle, title })}
    >
      {t("approval.askForMe")}
    </AskAgentButton>
  );
}

/**
 * One request on a shared card, one line: its title and where it acts (a connector's mark at the text's size), and
 * "Detalhes" opening what it will do with its own decision. Decided, the same line with how it ended.
 */
/** The last one left on a group card: its button says what approving risks, as on a card of one. */
function SoloApprove({ approval }: { approval: Approval }) {
  return <ApproveButton approval={approval} tip={useApprovalGlance(approval).risk} />;
}

function GroupItem({
  approval,
  always,
  also,
  place,
  agent,
  members,
}: {
  approval: Approval;
  always: boolean;
  also: string[];
  /** Where it stands on the card: an approved one runs after what the agent asked before it (`approvalLine`). */
  place: LinePlace | undefined;
  agent: Agent | undefined;
  members: Map<string, Member>;
}) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const zone = useRoutineZone(org.id, approval.routineId);
  const via = useApprovalVia(approval);
  const glance = useApprovalGlance(approval);
  const [refusing, setRefusing] = useState(false);
  const [open, setOpen] = useState(approval.readFirst === true);
  const ownerName = useOwnerName(approval, agent, members);
  // On a shared card too, why only its asker decides is in its details: a link's tip never shows on a touch screen.
  const askerOnly = asksAnotherAsker(approval, me.user.id)
    ? t("approval.askerOnly", { name: approvalWaitsFor(approval, ownerName) })
    : null;
  const title = glance.title;
  const detail = approvalDetail(approval, { t, title, service: via.name }) || undefined;
  // A connector's mark at the text's size before where it acts, when it has one of its own (else its name says it).
  const marked = via.kind === "connector" && hasOwnMark(via.def, via.image) && Boolean(detail);
  const pending = approval.status === "pending";
  const why = approvalWords(approval);
  if (!pending) {
    // Replaced by the agent's newer request for the same action, on the card under it: quiet, nothing to do about it.
    const replaced = approval.status === "canceled" && Boolean(approval.supersededById);
    const notes = replaced || place?.waitsOn ? [] : endNotes(t, i18n.language, approval, zone);
    const ahead = aheadPhase(approval);
    return (
      <li
        className={cx("rq__item rq__item--done ac-actline", replaced && "rq__item--replaced")}
        data-status={approval.status}
      >
        <div
          className="rq__result"
          data-tone={approval.status === "approved" ? "ok" : approval.status === "refused" ? "danger" : undefined}
        >
          <RequestResultLine done={approval.status === "approved"} refused={approval.status === "refused"}>
            <span>
              <span className="rq__item-title">{title}</span>
              {" · "}
              <span className="rq__result-text">
                {decisionOutcome(t, approval, me.user.id, (id) => members.get(id)?.name)}
              </span>
              {!replaced && !place?.waitsOn && approval.result?.notRunAfter ? ` · ${t("approval.line.notRun")}` : null}
            </span>
          </RequestResultLine>
          {notes.length > 0 && (
            <div className="rq__result-note">
              {notes.map((l) => (
                <p key={l}>{l}</p>
              ))}
            </div>
          )}
          {!replaced && (place?.waitsOn || (ahead === "scheduled" && approval.canCancel)) && (
            <div className="rq__result-acts ac-acts">
              {place?.waitsOn && <HeldLine approval={approval} waitsOn={place.waitsOn} />}
              {ahead === "scheduled" && approval.canCancel && <CancelAhead id={approval.id} />}
            </div>
          )}
        </div>
      </li>
    );
  }
  return (
    <li className="rq__item ac-actline" data-status={approval.status}>
      <div className="rq__well">
        <span className="rq__wt">
          <b>{title}</b>
          {detail && (
            <small className={marked ? "rq__where ac-iconline" : undefined}>
              {marked && (
                <span className="rq__where-mark">
                  <ConnectorMark approval={approval} />
                </span>
              )}
              <span>{inlineWords(detail, "it-d")}</span>
            </small>
          )}
          {why && <span className="rq__why rq__why--whole">{inlineWords(why, "it-w")}</span>}
        </span>
      </div>
      {!open && <EmailFiles files={approval.email?.files} />}
      {!open && <PostOnCard approval={approval} change={glance.change} />}
      <RequestMore open={open} onClick={() => setOpen(!open)}>
        {t(open ? "approval.hideDetails" : "approval.seeDetails")}
      </RequestMore>
      {open && (
        <div className="rq__details">
          <ApprovalDetails approval={approval} glance={glance} why={why} members={members} askerOnly={askerOnly} face />
          <AheadLine approval={approval} className="ap-ask__ahead" />
          {approval.canDecide &&
            (refusing ? (
              <RefuseBox approval={approval} agent={agent} onCancel={() => setRefusing(false)} />
            ) : (
              <div className="rq__item-acts ac-acts">
                <ApproveButton approval={approval} tip={glance.risk} whole />
                <RefuseButton approval={approval} onRefusing={() => setRefusing(true)} />
                <ApprovalMore approval={approval} agent={agent} also={also} always={always} />
              </div>
            ))}
        </div>
      )}
    </li>
  );
}
