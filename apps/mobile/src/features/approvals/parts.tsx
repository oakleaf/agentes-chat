import {
  type Approval,
  type ApprovalEmail,
  useApprovals,
  useCancelApproval,
  useCatalog,
  useCustomServers,
  useDecideApproval,
  useDecideApprovals,
  useRoutineZone,
  useRunApprovalNow,
} from "@agenteschat/client";
import { approveAllByAgent } from "@agenteschat/client/lib/approval-card";
import { aheadPhase, approvalAction, isOutsideRequest } from "@agenteschat/client/lib/approval-kind";
import {
  type ApprovalChangeKind,
  type ApprovalWarning,
  approvalDetail,
  approvalPlace,
  approvalWarning,
  whereOnCard,
} from "@agenteschat/client/lib/approval-review";
import {
  alwaysRoutineName,
  approvalDoing,
  approvalLetter,
  approvalLetterTo,
  approvalTitle,
  refuseHelp,
} from "@agenteschat/client/lib/approval-words";
import { fromServer, itemName } from "@agenteschat/client/lib/connected";
import { nextLabel } from "@agenteschat/client/lib/format";
import { connectorName } from "@agenteschat/client/lib/scopes";
import { textParts } from "@agenteschat/client/lib/text";
import { isPersonal } from "@agenteschat/client/lib/workspace-mode";
import type { TFunction } from "i18next";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Alert, Platform, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useOrg } from "@/providers/org";
import { Button, haptics, type IconName, LineIcon, Pressable, Text, useReducedMotion, useToast } from "@/ui";
import { router } from "@/ui/navigation";
import { REVEAL } from "../chat/ClippedMessage";
import { parseInline } from "../chat/logic";
import { Spans } from "../chat/MessageSpans";
import { MessageText } from "../chat/MessageText";
import { ConnectorIcon, IconTile } from "../connectors/ConnectorIcon";
import { hasOwnMark } from "../connectors/logic";
import { AgentFace } from "../shared/Face";
import { useColors, useDirectory, useOrgId } from "../shared/hooks";
import { genderOf } from "../shared/logic";
import { ApprovalDecision } from "./ApprovalDecision";
import { approvalRisk, approvalTable, approveAlwaysToast } from "./logic";

/**
 * The exact request, in reading order: the action in words, the action itself (an email as it will be,
 * else the details table: Por onde, then the values it runs with), what the agent said, what it affects
 * as chips, and its one warning. Nothing counts down on an approval. The chat's card and the request's screen draw
 * the same pieces.
 */

/**
 * The action in words, as the web says it: an email's ("Salvar um rascunho de resposta para…"), a tool run by
 * name ("Ver stack trace do evento", never "Sentry: Execute sentry tool"), the app's own tools, else the server's.
 */
export function approvalTitleText(
  t: TFunction,
  a: Pick<Approval, "tool" | "title" | "params" | "email"> & Partial<Pick<Approval, "connector">>,
) {
  return approvalTitle(t, a);
}

/**
 * The action as a card's title, in words and in the person's language: an email's and the app's own titles as
 * `approvalTitle` says them; a connector's tool by what it does ("Gerar imagem", never the server's
 * "mcp.higgsfield.ai: Generate image", which the details keep).
 */
export function approvalHeadline(t: TFunction, a: Approval, locale: string) {
  if (a.email || !a.connector) return approvalTitle(t, a);
  const doing = approvalDoing(t, a, locale);
  return doing.charAt(0).toLocaleUpperCase(locale) + doing.slice(1);
}

/**
 * The app a request goes through: the connector (a server connected by address goes by its preset's mark and its
 * own name), a mailbox for an email, our own tools otherwise. Its name heads the request's source line. `logo`: a
 * connector with a mark of its own (`hasOwnMark`), which a line of words may carry in place of its name.
 */
export function useApprovalSource(a: Approval) {
  return useApprovalSources([a])(a);
}

/**
 * Each request's app as `useApprovalSource` says it, for a list read at once (a digest's rows): the servers connected
 * by address are asked for only when one of the requests goes through one.
 */
export function useApprovalSources(list: readonly Pick<Approval, "connector">[]) {
  const { t } = useTranslation();
  const orgId = useOrgId();
  const catalog = useCatalog();
  const servers = useCustomServers(
    orgId,
    list.some((a) => a.connector?.startsWith("custom:")),
  );
  const defs = catalog.data?.connectors ?? [];
  return (a: Approval) => {
    if (a.email) return { kind: "mail" as const, name: a.email.mailbox, def: null, image: undefined, logo: false };
    if (!a.connector)
      return { kind: "builtin" as const, name: t("approvals.panel.builtIn"), def: null, image: undefined, logo: false };
    const customId = a.connector.startsWith("custom:") ? a.connector.slice("custom:".length) : null;
    const server = customId ? servers.data?.find((s) => s.id === customId) : undefined;
    const custom = server ? fromServer(server, defs) : null;
    const def = custom ? custom.def : (defs.find((d) => d.id === a.connector) ?? null);
    const name = custom
      ? itemName(t, custom)
      : customId
        ? t("approvals.panel.orgConnector")
        : def
          ? connectorName(t, def)
          : a.connector;
    return { kind: "connector" as const, name, def, image: custom?.image, logo: hasOwnMark(def, custom?.image) };
  };
}

/** A decision as the finger feels it, at the press: done, or turned down. */
export const decisionHaptic = (decision: "approve" | "refuse") =>
  decision === "approve" ? haptics.success() : haptics.warning();

/**
 * Approving a request where it shows (the conversation's card, a task's page): the success haptic at the press, with
 * the card that says it already, unless it was held to approve (a high-risk one buzzed as the hold filled); then a
 * toast saying what follows, except on a card that says so itself (`told`, the conversation's), and always when it
 * failed or when it approved for good, whose toast says where to undo it. `onApproved` lets the card's place know it is
 * settled. One to read first (`Approval.readFirst`) is never approved here: it opens on its sheet, which shows all of
 * it over its own Approve.
 */
export function useApproveNow(a: Approval, onApproved?: () => void, told = false) {
  const { t, i18n } = useTranslation();
  const orgId = useOrgId();
  const dir = useDirectory();
  const toast = useToast();
  const decide = useDecideApproval(orgId);
  const zone = useRoutineZone(orgId, a.routineId);
  const name = dir.agentById.get(a.agentId)?.name ?? "";
  const g = genderOf(name);
  const reads = a.readFirst === true;
  const high = !reads && approvalRisk(a) === "high";
  const approve = (always = false) => {
    if (reads) return router.push(`/approval/${a.id}`);
    if (always || !high) decisionHaptic("approve");
    // Not `mutate`'s own callbacks, here and in `useRefuseApproval`: the card may have left by the reply (the dock goes
    // on to the next request), and one that failed must still say so.
    decide.mutateAsync({ id: a.id, decision: "approve", always }).then(
      () => {
        onApproved?.();
        if (told && !always) return;
        toast({
          ...(always
            ? approveAlwaysToast(t, name, alwaysRoutineName(t, a))
            : {
                title: t("mobile.approval.approved"),
                subtitle: a.runAt
                  ? t("mobile.approval.approvedAhead", { when: nextLabel(i18n.language, a.runAt, zone) })
                  : t(`mobile.approval.approvedSub${g}`, { name }),
              }),
          agentId: a.agentId,
        });
      },
      () => toast({ title: t("mobile.app.failed"), icon: "x" }),
    );
  };
  return { approve, pending: decide.isPending, high };
}

/**
 * "Aprovar sempre: <request>" on the ⋯ of a card of several (ADR 0273, addendum of 2026-12-16), as the web's: approves
 * that request for good, then `also`, the card's others of its kind (`approveAlwaysKinds`), and says where to undo it.
 * The card's other kinds keep waiting. `onApproved` with every id it approved, for the card's place.
 */
export function useApproveAlwaysWith(onApproved?: (ids: string[]) => void) {
  const { t } = useTranslation();
  const orgId = useOrgId();
  const dir = useDirectory();
  const toast = useToast();
  const decide = useDecideApproval(orgId);
  const others = useDecideApprovals(orgId);
  const failed = () => toast({ title: t("mobile.app.failed"), icon: "x" });
  const run = (a: Approval, also: string[]) => {
    const name = dir.agentById.get(a.agentId)?.name ?? "";
    decisionHaptic("approve");
    // Not `mutate`'s own onSuccess: the decided event can take the card's foot away before the reply, and that
    // callback would then never send `also`.
    decide.mutateAsync({ id: a.id, decision: "approve", always: true }).then(() => {
      if (also.length > 0) others.mutate({ ids: also, decision: "approve" }, { onError: failed });
      onApproved?.([a.id, ...also]);
      toast({ ...approveAlwaysToast(t, name, alwaysRoutineName(t, a)), agentId: a.agentId });
    }, failed);
  };
  return { run, pending: decide.isPending || others.isPending };
}

/**
 * The words of a request's two buttons: a switch the agent asks to have turned on (`request_permission`) is Allow and
 * Not now, as on the web. `whole`: all of the request is on screen with them, which approving one to read first
 * (`Approval.readFirst`) takes. Anywhere else its button opens it.
 */
export function decisionLabels(t: TFunction, a: Approval, high: boolean, whole = false) {
  if (a.readFirst && !whole) return { label: t("approval.readIt"), refuseLabel: t("mobile.approval.refuse") };
  if (a.tool === "request_permission") return { label: t("approval.allow"), refuseLabel: t("approval.notNow") };
  return {
    label: high
      ? t("mobile.approval.hold")
      : approvalAction(a) === "draft"
        ? t("approval.approve.draft")
        : t("mobile.approval.approve"),
    refuseLabel: t("mobile.approval.refuse"),
  };
}

/**
 * "Recusar" from a card or the request's sheet: the system's alert asks once, with the reason as an optional
 * field and Recusar in red; Cancelar leaves everything as it was (no mode of the sheet). Where the platform's
 * alerts take no text (Android), the request's sheet opens on its refusing step instead. The haptic of something turned
 * down as it is sent, then the toast saying what the agent makes of it, except on a card that says how it went itself
 * (`told`, the conversation's); `onRefused` lets the card's place know it is settled.
 */
export function useRefuseApproval(a: Approval, onRefused?: () => void, told = false) {
  const { t } = useTranslation();
  const orgId = useOrgId();
  const dir = useDirectory();
  const toast = useToast();
  const decide = useDecideApproval(orgId);
  const name = dir.agentById.get(a.agentId)?.name ?? "";
  const send = (reason: string) => {
    decisionHaptic("refuse");
    decide.mutateAsync({ id: a.id, decision: "refuse", ...(reason.trim() ? { reason: reason.trim() } : {}) }).then(
      () => {
        onRefused?.();
        if (told) return;
        toast({
          title: t("mobile.approval.refused"),
          subtitle: refusalHelp(t, a, name, "refusedSub"),
          agentId: a.agentId,
        });
      },
      () => toast({ title: t("mobile.app.failed"), icon: "x" }),
    );
  };
  const refuse = () => {
    // A switch it asked to have turned on is left off at once: Not now has nothing to explain.
    if (a.tool === "request_permission") return send("");
    if (Platform.OS !== "ios") {
      router.push(`/approval/${a.id}?mode=refuse`);
      return;
    }
    promptRefusal(t, a, name, send);
  };
  return { refuse, pending: decide.isPending };
}

/**
 * What a refusal's note does, in each place that says it (the alert, the field, the toast): the agent learns from it.
 * In work that teaches nothing (`Approval.learns`), what it does there instead (`refuseHelp`), if anything.
 */
export function refusalHelp(
  t: TFunction,
  a: Approval,
  name: string,
  place: "refuseWhy" | "whyPlaceholder" | "refusedSub",
): string | undefined {
  if (a.learns === false) return refuseHelp(t, a, name) ?? undefined;
  return t(`mobile.approval.${place}${genderOf(name)}`, { name });
}

/**
 * iOS: the system's alert that asks before refusing, with the reason as an optional field and Recusar in red (the
 * platform's alerts take text there). Cancelar leaves everything as it was; `send` gets what was typed. The cards and
 * the request's sheet ask with this one alert.
 */
export function promptRefusal(t: TFunction, a: Approval, name: string, send: (reason: string) => void) {
  Alert.prompt(
    t("mobile.approval.refuseAsk"),
    refusalHelp(t, a, name, "refuseWhy") ?? t("approvals.refusePlaceholder"),
    [
      { text: t("mobile.common.cancel"), style: "cancel" },
      { text: t("mobile.approval.refuse"), style: "destructive", onPress: (reason) => send(reason ?? "") },
    ],
    "plain-text",
  );
}

/**
 * The name of the app a request goes through, for its "Por onde" row: the catalog's ("GitHub"), a server connected
 * by address by its own name, the raw id until they load.
 */
export function useConnectorNamer(a: Pick<Approval, "connector">): (id: string) => string {
  const { t } = useTranslation();
  const orgId = useOrgId();
  const catalog = useCatalog();
  const customId = a.connector?.startsWith("custom:") ? a.connector.slice("custom:".length) : null;
  const servers = useCustomServers(orgId, customId !== null);
  return (id) => {
    if (customId) {
      const server = servers.data?.find((s) => s.id === customId);
      return server
        ? itemName(t, fromServer(server, catalog.data?.connectors ?? []))
        : t("approvals.panel.orgConnector");
    }
    const def = catalog.data?.connectors.find((d) => d.id === id);
    return def ? connectorName(t, def) : id;
  };
}

/**
 * The app a request goes through, as a mark on a tile (`useApprovalSource`); its name is read aloud. `bare`: the mark
 * alone, as a request card's name line draws it.
 */
export function ApprovalMark({
  approval: a,
  size = 20,
  bare = false,
}: {
  approval: Approval;
  size?: number;
  bare?: boolean;
}) {
  const source = useApprovalSource(a);
  return (
    <View accessible accessibilityLabel={source.name}>
      {source.kind === "mail" ? (
        <IconTile name="mail" size={size} bare={bare} />
      ) : source.kind === "builtin" ? (
        <IconTile name="shield" size={size} bare={bare} />
      ) : (
        <ConnectorIcon def={source.def} image={source.image} label={source.name} size={size} bare={bare} />
      )}
    </View>
  );
}

/**
 * Where a request acts and through what (ADR 0273). On its card (`card`), under `title`: only a connector's, only what
 * the title doesn't already say, the service once (its mark when it has one, else its name: `whereOnCard`); the card
 * of one request and each request on a card of several read it here, never from the values it runs with. On its screen
 * (`target`), beside the service's mark: the place alone, else the service's name; an email, the mailbox it goes from.
 * An access or a link acts nowhere: what a yes covers is a sentence of its own (`terms`), told after the agent's why.
 */
export function useApprovalWhere(
  a: Approval,
  title = "",
): { card: string | null; marked: boolean; target: string; terms?: boolean } {
  const { t } = useTranslation();
  const source = useApprovalSource(a);
  if (a.tool === "request_public_link" || (a.tool === "request_permission" && a.status === "pending")) {
    const detail = approvalDetail(a, { t, title });
    return { card: detail, marked: false, target: detail, terms: true };
  }
  if (a.email) {
    const from = t("mobile.approval.fromMailbox", { from: a.email.from || a.email.mailbox });
    return { card: null, marked: false, target: from };
  }
  const place = approvalPlace(a);
  return { ...whereOnCard(place, title, source), target: place ?? source.name };
}

/** Each warning's mark: a revert's undo, an arrow out, a computer for code, the rest a flag. */
const WARNING_ICON: Record<ApprovalWarning, IconName> = {
  production: "flag",
  leaves: "out",
  noUndo: "flag",
  revert: "undo",
  unsent: "archive",
  computer: "laptop",
};

/**
 * A request's warning (`approvalWarning`, ADR 0273) on its sheet, its mark before it; never on the card in chat.
 * What leaves a personal workspace (ADR 0159) goes to someone else.
 */
export function ApprovalWarningLine({ approval: a }: { approval: Approval }) {
  const { t } = useTranslation();
  const c = useColors();
  const personal = isPersonal(useOrg().org);
  const found = approvalWarning(a);
  if (!found) return null;
  const key = found.warning === "leaves" && personal ? "leavesPersonal" : found.warning;
  const color = found.tone === "warn" ? c.amberInk : c.muted;
  const words = t(`approval.warning.${key}`);
  return (
    // Its mark on the words' first line, also when they wrap.
    <View style={styles.warning}>
      <LineIcon variant="subhead" name={WARNING_ICON[found.warning]} size={16} color={color} />
      <Text variant="subhead" style={[styles.grow, { color }]}>
        {words}
      </Text>
    </View>
  );
}

/**
 * To whoever decides a request to read first (`Approval.readFirst`), right over what it would let out: that it may hold
 * something from inside the workspace.
 */
export function MayHoldInside({ approval: a }: { approval: Approval }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  if (!a.readFirst || a.door || isOutsideRequest(a) || a.status !== "pending" || !a.canDecide) return null;
  return (
    <View style={styles.warning}>
      <LineIcon variant="subhead" name="eye" size={16} />
      <Text variant="subhead" style={styles.grow}>
        {t("approval.mayHoldInside", { org: org?.name ?? "" })}
      </Text>
    </View>
  );
}

/**
 * The text a request will write, on its card (`approvalChange`): what it is in a small label ("New description"), then
 * the text as the app draws a message (headings, lists), at the card's size. The card cuts it with its fade.
 */
export function ApprovalChangePreview({ change }: { change: { kind: ApprovalChangeKind; text: string } }) {
  const { t } = useTranslation();
  return (
    <View style={styles.change}>
      <Text variant="caption" tone="faint" style={styles.medium}>
        {t(`approval.change.${change.kind}`)}
      </Text>
      <MessageText body={change.text} card selectable={false} />
    </View>
  );
}

/** The names of the files a post makes public (`approvalPostFiles`), over its text. */
export function PostFilesPreview({ files }: { files: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.change}>
      <Text variant="caption" tone="faint" style={styles.medium}>
        {t("issues.files.title")}
      </Text>
      <Text variant="small">{files}</Text>
    </View>
  );
}

/**
 * What an approval will do, drawn on its card (its preview): an email as it goes, its subject in bold, to whom under
 * it, then its text. Only an email: an action's values stay on its line (their names are the tool's own, often
 * English), the whole call under "Ver detalhes". `hasApprovalPreview` says whether there is one.
 */
export function ApprovalPreview({ approval: a }: { approval: Approval }) {
  const { t } = useTranslation();
  const letter = approvalLetter(a);
  if (letter) return <ApprovalLetter letter={letter} />;
  if (!a.email) return null;
  return (
    <View style={styles.previewMail}>
      <Text variant="subhead" tone="ink" style={styles.medium} numberOfLines={2}>
        {a.email.subject || t("approval.email.noSubject")}
      </Text>
      {a.email.to.length > 0 ? (
        <Text variant="footnote" tone="muted" numberOfLines={1}>
          {a.email.to.join(", ")}
        </Text>
      ) : null}
      {a.email.body ? (
        <Text variant="small" tone="ink2" style={[styles.said, styles.previewBody]}>
          {a.email.body}
        </Text>
      ) : null}
    </View>
  );
}

export const hasApprovalPreview = (a: Approval) => Boolean(a.email || approvalLetter(a));

/**
 * A connector's message (`approvalLetter`): its subject, to whom, the first three lines of its text; the whole call
 * under "Ver detalhes".
 */
export function ApprovalLetter({ letter }: { letter: NonNullable<ReturnType<typeof approvalLetter>> }) {
  const { t } = useTranslation();
  const to = approvalLetterTo(t, letter);
  return (
    <View style={styles.previewMail}>
      {letter.subject ? (
        <Text variant="subhead" tone="ink" style={styles.medium}>
          {letter.subject}
        </Text>
      ) : null}
      {to ? (
        <Text variant="footnote" tone="muted">
          {to}
        </Text>
      ) : null}
      <Text variant="small" tone="ink2" style={[styles.said, styles.previewBody]} numberOfLines={3}>
        {letter.body}
      </Text>
    </View>
  );
}

/**
 * A text as typed, never as Markdown: whole, however long, or a `long` one's first `lines` until "See more" opens it in
 * place.
 */
export function PlainWords({ text, long = false, lines }: { text: string; long?: boolean; lines?: number }) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const folded = long && !open;
  // iOS draws nothing for a text view thousands of points tall: a long text is several, one under another.
  const parts = folded ? [text] : textParts(text);
  return (
    <>
      <Animated.View layout={open && !reduced ? REVEAL : undefined} style={styles.clip}>
        {parts.map((part, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text, always in its order
          <Text key={i} variant="small" tone="ink2" style={styles.said} numberOfLines={folded ? lines : undefined}>
            {part}
          </Text>
        ))}
      </Animated.View>
      {folded ? (
        // An 18-point line: 13 of slop around it gives the 44-point target.
        <Pressable
          accessibilityRole="button"
          hitSlop={13}
          onPress={() => setOpen(true)}
          style={({ pressed }) => (pressed ? styles.pressed : null)}
        >
          <Text variant="footnote" tone="ink2" style={[styles.medium, styles.underline]}>
            {t("channel.long.more")}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}

/**
 * The email an approval writes, as it will be: its subject in bold, then De (the mailbox and its provider), Para,
 * Cc, Cco, each label above its value (never beside it), the text folded to four lines until "Ver mais" opens it in
 * place (unless `full`), and the message it answers. `flat`: drawn on a request card, no frame of its own (never a
 * box in a card).
 */
export function ApprovalEmailLetter({
  email,
  full,
  flat = false,
}: {
  email: ApprovalEmail;
  full?: boolean;
  flat?: boolean;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const long = email.body.length > 180 || email.body.split("\n").length > 4;
  const rows: { label: string; value: string; note?: string }[] = [
    { label: t("approval.email.from"), value: email.from || email.mailbox, note: email.provider ?? undefined },
    ...(email.to.length > 0 ? [{ label: t("approval.email.to"), value: email.to.join(", ") }] : []),
    ...(email.cc.length > 0 ? [{ label: t("approval.email.cc"), value: email.cc.join(", ") }] : []),
    ...(email.bcc.length > 0 ? [{ label: t("approval.email.bcc"), value: email.bcc.join(", ") }] : []),
  ];
  const answers = email.original
    ? t(
        email.verb === "forward"
          ? email.original.from
            ? "mobile.approval.forwardsFrom"
            : "mobile.approval.forwards"
          : email.original.from
            ? "mobile.approval.answersFrom"
            : "mobile.approval.answers",
        { subject: email.original.subject, from: email.original.from ?? "" },
      )
    : null;
  return (
    <View style={flat ? styles.letterFlat : [styles.letter, { borderColor: c.line2 }]}>
      <View style={[flat ? styles.letterHeadFlat : styles.letterHead, { borderBottomColor: c.line2 }]}>
        <Text variant="subhead" tone="ink" style={styles.medium}>
          {email.subject || t("approval.email.noSubject")}
        </Text>
        {rows.map((r) => (
          <View key={r.label}>
            <Text variant="footnote" tone="muted">
              {r.label}
            </Text>
            <Text variant="small" tone="ink" style={styles.medium}>
              {r.value}
            </Text>
            {r.note ? (
              <Text variant="footnote" tone="muted">
                {r.note}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {email.body ? (
        <View style={flat ? styles.letterBodyFlat : styles.letterBody}>
          <PlainWords text={email.body} long={!full && long} lines={4} />
        </View>
      ) : null}
      {answers ? (
        <View
          style={[
            flat ? styles.answersFlat : styles.answers,
            { borderTopColor: c.line2 },
            !flat && { backgroundColor: c.sunken },
          ]}
        >
          <Text variant="footnote" tone="muted" style={styles.grow}>
            {answers}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Por onde, then the exact values (at most `max` rows; `long`: whole, every one), on a sunken plate.
 * `stacked`: each label above its value and no plate, for a request card where a label column squeezes the values.
 */
export function ApprovalDetails({
  approval: a,
  max = 3,
  long = false,
  stacked = false,
}: {
  approval: Approval;
  max?: number;
  long?: boolean;
  stacked?: boolean;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const nameOf = useConnectorNamer(a);
  const rows = approvalTable(a, max, nameOf, long, t("issues.files.title"));
  if (rows.length === 0) return null;
  return (
    // Stacked it opens inside a request card: flat on it, divided by hairlines (never a plate in a card).
    <View style={stacked ? undefined : [styles.facts, { backgroundColor: c.sunken }]}>
      {rows.map((r, i) => (
        <View
          key={r.label ?? "via"}
          style={[
            stacked ? styles.factStacked : styles.fact,
            i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line2 },
          ]}
        >
          <Text
            variant={stacked ? "footnote" : "small"}
            tone="muted"
            style={stacked ? undefined : styles.factKey}
            numberOfLines={1}
          >
            {r.label ?? t("mobile.approval.via")}
          </Text>
          <Text
            variant="small"
            tone="ink"
            style={stacked ? styles.wrapAnywhere : styles.grow}
            numberOfLines={long ? undefined : stacked ? 4 : 2}
          >
            <Spans inline={parseInline(r.value)} />
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A request for an action prepared ahead: that approving covers a later run, and when, as on the web. */
export function ApprovalAheadLine({
  approval: a,
}: {
  approval: Pick<Approval, "runAt" | "routineId" | "status" | "executedAt" | "decidedAt">;
}) {
  const { t, i18n } = useTranslation();
  const zone = useRoutineZone(useOrgId(), a.routineId);
  if (aheadPhase(a) !== "asking" || !a.runAt) return null;
  // No icon before it: the sentence wraps, and an icon would set it in from the words around it.
  return (
    <Text variant="small" tone="ink" style={styles.medium}>
      {t("approval.ahead.line", { when: nextLabel(i18n.language, a.runAt, zone) })}
    </Text>
  );
}

/**
 * An approved request still waiting for one asked before it (`approvalLine`), as the web's `HeldLine`: that request by
 * name, which opens its screen, then what moves it: deciding that one where this person may, or "Rodar este agora" when
 * it is another run's (`canRunNow`).
 */
export function HeldLine({ approval: a, waitsOn }: { approval: Approval; waitsOn: Approval }) {
  const { t } = useTranslation();
  const toast = useToast();
  const runNow = useRunApprovalNow(useOrgId());
  const { approve, pending: approving, high } = useApproveNow(waitsOn);
  const { refuse, pending: refusing } = useRefuseApproval(waitsOn);
  // Its own run's request is decided where it stands, beside it: only another run's gets buttons here.
  const other = waitsOn.runId !== a.runId;
  const decidable = other && waitsOn.status === "pending" && waitsOn.canDecide === true;
  const freeable = other && a.canRunNow === true;
  const busy = approving || refusing || runNow.isPending;
  return (
    <View style={styles.held}>
      <Text variant="footnote" tone="muted">
        <Trans
          i18nKey="approval.held.waiting"
          components={{
            link: (
              <Text
                variant="footnote"
                tone="ink"
                accessibilityRole="link"
                style={styles.heldLink}
                onPress={() => router.push(`/approval/${waitsOn.id}`)}
              >
                {approvalTitle(t, waitsOn)}
              </Text>
            ),
          }}
        />
      </Text>
      {decidable ? (
        <ApprovalDecision
          high={high}
          {...decisionLabels(t, waitsOn, high)}
          onApprove={() => approve()}
          onRefuse={refuse}
          disabled={busy}
        />
      ) : null}
      {freeable ? (
        <View style={styles.heldActs}>
          <Button
            variant="secondary"
            size="card"
            label={t("approval.held.runNow")}
            disabled={busy}
            loading={runNow.isPending}
            onPress={() =>
              runNow.mutate({ id: a.id }, { onError: () => toast({ title: t("mobile.app.failed"), icon: "x" }) })
            }
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * "Aprovar todos" / "Recusar todos" per agent over what waits on you, as the web's inbox: one row for each agent with
 * two or more requests you may decide (`approveAllByAgent`), deciding exactly those. Held when any is high risk.
 */
export function ApproveAllByAgent() {
  const { t } = useTranslation();
  const orgId = useOrgId();
  const dir = useDirectory();
  const toast = useToast();
  const c = useColors();
  const decide = useDecideApprovals(orgId);
  const groups = approveAllByAgent(useApprovals(orgId).data ?? []);
  if (groups.length === 0) return null;
  const go = (ids: string[], decision: "approve" | "refuse") => {
    decisionHaptic(decision);
    decide.mutate({ ids, decision }, { onError: () => toast({ title: t("mobile.app.failed"), icon: "x" }) });
  };
  return (
    <View style={styles.byAgent}>
      {groups.map((g, i) => {
        const name = dir.agentById.get(g.agentId)?.name ?? "";
        const high = g.items.some((a) => g.ids.includes(a.id) && approvalRisk(a) === "high");
        return (
          <View
            key={g.agentId}
            style={[styles.byAgentRow, i > 0 && [styles.byAgentDivided, { borderTopColor: c.line2 }]]}
          >
            <View style={styles.byAgentWho}>
              {/* On the words' first line when they wrap (a long name), not on their middle. */}
              <LineIcon variant="subhead" size={20}>
                <AgentFace agentId={g.agentId} size={20} />
              </LineIcon>
              <Text variant="subhead" tone="ink" style={styles.byAgentName}>
                {t("approval.byAgent.head", { count: g.ids.length, name })}
              </Text>
            </View>
            <ApprovalDecision
              high={high}
              label={t("approval.byAgent.approve")}
              refuseLabel={t("approval.byAgent.refuse")}
              onApprove={() => go(g.ids, "approve")}
              onRefuse={() => go(g.ids, "refuse")}
              disabled={decide.isPending}
            />
          </View>
        );
      })}
    </View>
  );
}

/**
 * Withdraws an action approved ahead before its time (its routine's run won't do it), and says so. Asked first, in the
 * system's alert: once withdrawn it won't run at its time.
 */
export function useCancelAhead() {
  const { t } = useTranslation();
  const toast = useToast();
  const cancel = useCancelApproval(useOrgId());
  return {
    pending: cancel.isPending,
    cancel: (id: string, onDone?: () => void) =>
      Alert.alert(t("mobile.approval.cancelAheadTitle"), t("mobile.approval.cancelAheadText"), [
        { text: t("mobile.common.back"), style: "cancel" },
        {
          text: t("approval.ahead.cancel"),
          style: "destructive",
          onPress: () =>
            cancel.mutate(id, {
              onSuccess: () => {
                toast({ title: t("approval.ahead.canceled") });
                onDone?.();
              },
              onError: () => toast({ title: t("mobile.app.failed"), icon: "x" }),
            }),
        },
      ]),
  };
}

const styles = StyleSheet.create({
  held: { width: "100%", gap: 8, marginTop: 4 },
  heldActs: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  heldLink: { textDecorationLine: "underline" },
  byAgent: { paddingHorizontal: 16, marginBottom: 8 },
  byAgentRow: { gap: 8, paddingVertical: 12 },
  byAgentDivided: { borderTopWidth: StyleSheet.hairlineWidth },
  byAgentWho: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  byAgentName: { flexShrink: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  facts: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4 },
  // With the box's 4, the first and last fact sit 10 from its edge, as the letter's head and body do.
  fact: { flexDirection: "row", gap: 10, paddingVertical: 6 },
  factStacked: { gap: 2, paddingVertical: 6 },
  wrapAnywhere: { flexShrink: 1 },
  factKey: { width: 92 },
  grow: { flex: 1, minWidth: 0 },
  said: { lineHeight: 20 },
  clip: { overflow: "hidden" },
  why: { gap: 4 },
  letter: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, borderBottomLeftRadius: 6, overflow: "hidden" },
  letterHead: { gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  letterBody: { gap: 6, paddingHorizontal: 12, paddingVertical: 10 },
  // On a request card: no frame, the head and the text divided by a hairline.
  letterFlat: { gap: 0 },
  letterHeadFlat: { gap: 8, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  letterBodyFlat: { gap: 6, paddingTop: 10 },
  answersFlat: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  previewMail: { gap: 2 },
  previewBody: { marginTop: 6 },
  // The values side by side as they fit, each label above its value.
  answers: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  medium: { fontWeight: "600" },
  underline: { textDecorationLine: "underline" },
  pressed: { opacity: 0.6 },
  saidRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  // A warning: its mark on the words' first line, the words wrapping beside it.
  warning: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  change: { gap: 4 },
});
