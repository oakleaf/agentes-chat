import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { EmailError, type EmailSender, type Undelivered } from "@agenteschat/adapters";
import {
  and,
  asc,
  type Database,
  desc,
  type Executor,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  schema,
  sql,
} from "@agenteschat/db";
import { formatMoneyUsd, isFeminineName } from "@agenteschat/i18n/format";
import { appLocale, localeInfo } from "@agenteschat/i18n/locale";
import { deepMerge } from "@agenteschat/i18n/tree";
import { nanoUsdToUsd } from "@agenteschat/providers";
import { z } from "zod";
import { accountDisplayName, accountNameColumns } from "./ai-accounts/name";
import type { AccountAudienceMode } from "./ai-accounts/serves";
import { approvalTitleIn } from "./approval-wording";
import { listApprovals, notifiedIds } from "./approvals";
import { agentOwnerIds } from "./audience";
import { type BrainKind, isComputerBrain, planName } from "./brains/types";
import { confidentialRoots } from "./confidential";
import { invitationMailProof } from "./crypto";
import { inertSender, inertText } from "./email/inert";
import {
  ASSISTANT_LOOK,
  type Block,
  EMAIL_PICTURES,
  type EmailArt,
  type EmailDoc,
  type EmailHelp,
  type EmailLocale,
  type Inline,
  type Look,
  ONBOARDING_CREW,
  renderDoc,
  type Scene,
  type Text,
} from "./email/layout";
import { type Words, wordsFor } from "./email/words";
import { sentences } from "./email/words/en";
import type { FirstAgentOption } from "./first-agents";
import { dayAndTime } from "./format";
import { adminIds } from "./gateway";
import { publicHostAddress, type ResolveHost, resolveHostDns } from "./net-guard";
import { noticeCategoryOn, noticePrefsOf } from "./notice-prefs";
import type { MemberRole } from "./organizations";
import { enqueue, type OutboxJob, PermanentJobError } from "./outbox";
import { billingHold } from "./standing";
import { isAgentesCloud } from "./telemetry";
import { withoutTrailingSlashes } from "./url-text";
import { budgetPercent } from "./usage";
import { isPersonalWorkspace } from "./workspace-mode";

export { EMAIL_DARK_HEAD, EMAIL_PICTURES, type EmailArt, type EmailHelp, type EmailLocale } from "./email/layout";

const {
  users,
  organizations,
  organizationInvitations,
  agents,
  approvals,
  appGrants,
  channels,
  firstAgentProposals,
  orgRoles,
} = schema;

/**
 * The sender's name when `EMAIL_FROM` is unset: the name on the logo and in the subjects. The self-host setup
 * writes the same into a new server's `.env` (`senderAt` in packages/setup/src/lib.ts).
 */
export const SENDER_NAME = "agentes.chat";

/** The sender when `EMAIL_FROM` is unset, at this server's host (`loadConfig` sets the Cloud's: ping@agentes.chat). */
export const defaultEmailFrom = (publicUrl: string) => `${SENDER_NAME} <ping@${new URL(publicUrl).hostname}>`;

/** A stored or chosen language as an email locale: any registry language ("pt-PT" reads pt-BR), else English. */
export const emailLocale = (value: unknown): EmailLocale =>
  (typeof value === "string" ? appLocale([value], true) : null) ?? "en";

/** The first agent a `plan_waiting` email speaks of, picked from what a person's own AI proposed (ADR 0264). */
export interface PlanWaitingPick {
  /** Its name and role as the AI proposed them: typed words, inert in the body only. */
  agentName: string;
  role: string;
  /** What it delivers on its first day, as proposed (up to 3, typed words too). */
  today: string[];
  /** The AI that proposed it, by its app's verified mark ("Claude"); left out when pasted or unknown. */
  ai?: string;
  /** The second reminder, on the third day: what hasn't started yet. */
  later?: true;
}

/**
 * Transactional emails in pt-BR or English (`locale`, the recipient's; jobs
 * queued before it existed have none and stay pt-BR), rendered when the
 * `email.send` job runs: a job queued before a deploy carries the payload of
 * its time, so every field added later is optional.
 */
export type EmailTemplate =
  | {
      kind: "invitation";
      locale?: EmailLocale;
      orgName: string;
      /** Empty: the email names nobody. */
      inviterName: string;
      /** The inviter's account address, so the invitee can judge who sent it. */
      inviterEmail?: string;
      /** The workspace's agents, pictured over the headline (`emailCrew`); none: the onboarding's own. */
      crew?: Look[];
      url: string;
      role: MemberRole;
      /** The inviter's words (ADR 0090), made inert in the body. */
      note?: string | null;
      /** The cargos it gives (ADR 0184), by name: "as Support". None: "as a member". */
      roles?: string[];
      /** The channels the person starts in besides #general, by name without the #. */
      channels?: string[];
      /** The agents they start with, by name; pictured first in `crew`. */
      agents?: string[];
      /** A personal workspace's email (ADR 0159), stamped when queued (`modeStamp`); absent: a team's. */
      personal?: true;
    }
  | { kind: "password_reset"; locale?: EmailLocale; url: string }
  /** Someone invited you to an event (in-app too). `when` is already formatted in your time zone and language. */
  | {
      kind: "calendar_invite";
      locale?: EmailLocale;
      orgName: string;
      /** Empty: the email says "someone" in its language. */
      inviterName: string;
      title: string;
      when: string;
      url: string;
      personal?: true;
    }
  /**
   * Someone opened an expired email invitation and asked for a new one. `email` is empty only in jobs queued
   * from an invitation link before links asked to join instead.
   */
  | { kind: "invite_request"; locale?: EmailLocale; orgName: string; email: string; url: string; personal?: true }
  /**
   * Someone asks to join through the workspace's invitation link (ADR 0068), to its owners and admins at most
   * once an hour. Approve and Refuse open the request in the app: a link in an email never acts by itself, because
   * mail scanners open every link. The note the person typed never goes out.
   */
  | {
      kind: "join_request";
      locale?: EmailLocale;
      orgName: string;
      name: string;
      email: string;
      url: string;
      denyUrl: string;
      /** An outside collaborator's request (ADR 0191): who they work for, said in place of the link they came by. */
      outsideOf?: string;
      personal?: true;
    }
  /**
   * The answer to a request to join (ADR 0068), to the address that asked: in (`url` the workspace), approved
   * with an invitation to accept (`url` the invitation), or not approved with the admin's `reason`.
   */
  | {
      kind: "join_answer";
      locale?: EmailLocale;
      outcome: "joined" | "invited" | "denied";
      orgName: string;
      /** Empty: "Someone" in the email's language. */
      approverName?: string;
      role?: MemberRole;
      url?: string;
      reason?: string | null;
      /** In or invited: the workspace's agents, pictured over the headline (`emailCrew`); none: the onboarding's own. */
      crew?: Look[];
      personal?: true;
    }
  | { kind: "verify_email"; locale?: EmailLocale; url: string }
  /**
   * A code to type on an invitation link's page (ADR 0072), to prove the address before asking to join. No
   * button: the page is already open. `url` is the server's own address, for the pictures. Its outbox row is
   * deleted once it can't be sent again (`email.send`), since it holds the code and the address.
   */
  | { kind: "join_code"; locale?: EmailLocale; orgName: string; code: string; url: string; personal?: true }
  /**
   * A code to type before deleting (ADR 0088 §2): the workspace `orgName`, or without it the account `email`. No
   * button: the dialog is already open. `support`: whom to write to if it wasn't them, as `account_deleted`'s. Its
   * outbox row goes like `join_code`'s.
   */
  | {
      kind: "deletion_code";
      locale: EmailLocale;
      code: string;
      email: string;
      orgName?: string;
      support: string | null;
      url: string;
      /** With `orgName`: a personal workspace's (ADR 0159). */
      personal?: true;
      /** With `orgName`: the code resets the workspace instead of deleting it. */
      reset?: true;
    }
  /**
   * A code to type before the account's address becomes `newEmail` (ADR 0088 §2, addendum 2026-11-13), to its current
   * one, `email`. No button: the dialog is already open. `support`: whom to write to if it wasn't them, as
   * `deletion_code`'s. Its outbox row goes like `join_code`'s.
   */
  | {
      kind: "email_change_code";
      locale: EmailLocale;
      code: string;
      email: string;
      newEmail: string;
      support: string | null;
      url: string;
    }
  /**
   * A code to type on the sign-in page, for an account with no password (made from an outside chat, or by a provider),
   * to its address `email`. No button: the page is already open. `support`: whom to write to if it wasn't them, as
   * `deletion_code`'s. Its outbox row goes like `join_code`'s.
   */
  | { kind: "sign_in_code"; locale: EmailLocale; code: string; email: string; support: string | null; url: string }
  /** The link that makes this address the account's own, to the new address (`verify_email`'s words are a sign-up's). */
  | { kind: "email_change_link"; locale: EmailLocale; url: string }
  /**
   * To the address the account just left, `email`, now `newEmail`: `url` is "This wasn't me", a page whose button puts
   * `email` back for 7 days (`EMAIL_UNDO_DAYS`).
   */
  | { kind: "email_changed"; locale: EmailLocale; email: string; newEmail: string; url: string }
  /**
   * A GitHub account, `login`, was linked to the account at `at` (ISO), shown in the reader's `timeZone`: `url` is "This
   * wasn't me", a page whose button unlinks it for 7 days (`GITHUB_UNDO_MS`). Or a Google account, `login` its address,
   * was connected for the person to be known by in meetings.
   */
  | {
      kind: "github_linked" | "google_linked";
      locale: EmailLocale;
      login: string;
      at: string;
      timeZone: string;
      url: string;
    }
  /**
   * An outside chat surface was linked to the account (ADR 0187): `display` is how the surface shows the sender, `url`
   * the undo page that unlinks it, for 7 days.
   */
  | ({
      kind: "surface_linked";
      locale: EmailLocale;
      surface: string;
      display: string;
      orgName: string;
      url: string;
    } & Beside)
  /**
   * A sender on the surface asked to link the account (`requestLink`): `display` is how the surface shows them, `url`
   * the app's settings on the confirm step, where the signed-in person types the digits the chat shows.
   */
  | ({ kind: "surface_request"; locale: EmailLocale; surface: string; display: string; url: string } & Beside)
  /**
   * The account's sender on the surface was linked to another account too (`confirmLink`), which the email never
   * names: `display` is how the surface shows the sender, `url` the undo page that ends this account's own link.
   */
  | ({ kind: "surface_shared"; locale: EmailLocale; surface: string; display: string; url: string } & Beside)
  /**
   * A code to type on the surface (ADR 0187 §11), to an address with no account that a sender there typed: whoever
   * types it gets an account with it. No button: the chat is already open. `url`: the server, for the pictures. Its
   * outbox row goes like `join_code`'s.
   */
  | {
      kind: "surface_code";
      locale: EmailLocale;
      surface: string;
      display: string;
      code: string;
      url: string;
      /** To an account with no workspace: typing it links that account, in a personal workspace it makes. */
      account?: true;
    }
  /**
   * A sender on the surface asked to link an account whose workspaces' assistants may not talk to it (`requestLink`):
   * nothing was linked, and an admin can change it. `url`: the app.
   */
  | ({ kind: "surface_unavailable"; locale: EmailLocale; surface: string; display: string; url: string } & Beside)
  /** The surface unlinked the account because the sender's identity there changed. `url`: the app's linked accounts. */
  | ({ kind: "surface_unlinked"; locale: EmailLocale; surface: string; display: string; url: string } & Beside)
  /**
   * Double opt-in for the landing page's waiting list, in the language they
   * joined in. `email` is the address being confirmed (absent in jobs queued
   * before it existed).
   */
  | { kind: "waitlist_confirm"; locale: EmailLocale; url: string; email?: string }
  /**
   * The receipt of an application to the partner program (`joinPartnerWaitlist`). It carries nothing the person typed:
   * anyone can type any address into a public form. `url`: the server's own address, for the pictures.
   */
  | { kind: "partner_waitlist"; locale: EmailLocale; url: string }
  /**
   * Early access (ADR 0078): `email` may now create an account and workspaces, through `url` (the sign-up page
   * with the address filled in and the link's token), for `days` days.
   */
  | { kind: "early_access"; locale: EmailLocale; email: string; url: string; days: number }
  /** Early access for the account `email` already has (ADR 0078): it may make workspaces now, from `url`. */
  | { kind: "early_access_allowed"; locale: EmailLocale; email: string; url: string }
  | {
      kind: "budget";
      locale?: EmailLocale;
      level: "warning" | "exhausted";
      agentName: string;
      /** The agent's color (its face); none is sky. */
      agentColor?: string;
      orgName: string;
      /** Share of the budget used (owners who aren't admins never see money). */
      percent: number;
      url: string;
      personal?: true;
    }
  /**
   * A computer's workspace disk passed a line (ADR 0115): `level` 85% or almost full, what is in use of its size in GB,
   * and at the last line on the Cloud the disk another plan comes with (`biggerGb`). `url`: where the disk shows.
   */
  | {
      kind: "disk_full";
      locale?: EmailLocale;
      level: "warning" | "last";
      computerName: string;
      orgName: string;
      usedGb: number;
      sizeGb: number;
      biggerGb?: number;
      url: string;
    }
  | {
      kind: "approval_digest";
      locale?: EmailLocale;
      orgName: string;
      /** `agentName` empty: "an agent" in the email's language. */
      items: { agentName: string; agentColor?: string; title: string; ageHours: number }[];
      url: string;
      personal?: true;
    }
  /**
   * An owner deleted a workspace the reader is in, one email per member: it's read-only now and goes for good at
   * `dueAt` (ISO), shown in the reader's `timeZone`. Owners get a button to restore it. `url`: the workspace in the app.
   */
  | {
      kind: "workspace_deleting";
      locale: EmailLocale;
      orgName: string;
      /** Who deleted it. Empty: "Someone" in the email's language. */
      byName: string;
      dueAt: string;
      timeZone: string;
      owner: boolean;
      url: string;
      personal?: true;
    }
  /** An owner restored a workspace that was being deleted, one email per member. */
  | { kind: "workspace_restored"; locale: EmailLocale; orgName: string; byName: string; url: string; personal?: true }
  /**
   * Someone else let more people talk to an agent that thinks with the reader's plan (ADR 0059 §5), to the plan's
   * owner. `plan`: its maker's name ("Claude"). `was`/`now`: who could talk to it, names resolved (the reader aside).
   * `url`: the agent's Who can talk.
   */
  | {
      kind: "plan_opened";
      locale: EmailLocale;
      orgName: string;
      byName: string;
      agentName: string;
      plan: string;
      was: PlanAudience;
      now: PlanAudience;
      url: string;
      personal?: true;
    }
  /**
   * Someone other than the reader let more people use the reader's AI account ("Usar em agentes", `right: "use"`) or be
   * answered on it ("Atender todos", `right: "reply"`). `plan`: its maker's name ("Claude"). `url`: IA e uso.
   */
  | {
      kind: "account_opened";
      locale: EmailLocale;
      orgName: string;
      byName: string;
      account: string;
      plan: string;
      right: "use" | "reply";
      was: AccountAudienceNames;
      now: AccountAudienceNames;
      url: string;
      personal?: true;
    }
  /**
   * A team or a kept message waits for the workspace's first plan (ADR 0079 §6), to whoever can pay. `picked`: its
   * first agent came from what a person's own AI proposed (ADR 0264), and the email speaks of it instead of the counts.
   */
  | {
      kind: "plan_waiting";
      locale: EmailLocale;
      orgName: string;
      agents: number;
      channels: number;
      routines: number;
      crew?: Look[];
      url: string;
      personal?: true;
      picked?: PlanWaitingPick;
    }
  /** An AI app or a personal token got access to the person's account in a workspace (ADR 0119), to that person. */
  | { kind: "app_connected"; locale: EmailLocale; appName: string; orgName: string; url: string; personal?: true }
  /**
   * The account `email` was deleted. `orgNames`: the workspaces only they were in, which closed with it and go for
   * good at `dueAt` (ISO, shown in `timeZone`). `support`: whom to write to if it wasn't them (`SUPPORT_EMAIL`), else
   * the people who run the server. `url`: the server's own address, for the pictures.
   */
  | {
      kind: "account_deleted";
      locale: EmailLocale;
      email: string;
      orgNames: string[];
      dueAt: string | null;
      timeZone: string;
      support: string | null;
      url: string;
    }
  /**
   * An account deleted by its person (ADR 0088 §10): when it goes for good, in their time zone, the workspaces that
   * close with it, and that signing in with `url` brings it back until then.
   */
  | {
      kind: "account_deleting";
      locale: EmailLocale;
      email: string;
      orgNames: string[];
      dueAt: string;
      timeZone: string;
      support: string | null;
      url: string;
    }
  /** The workspace's own computer is ready after a long wait (ADR 0056 §10): what it is, and what to do next. */
  | {
      kind: "computer_ready";
      locale?: EmailLocale;
      orgName: string;
      /** No agent has an AI to think with yet: connecting one is a step. */
      needsAi: boolean;
      hasAgents: boolean;
      /** The agents around the computer in its picture (`emailCrew`); none: the onboarding's own; no agent at all: the computer alone. */
      crew?: Look[];
      /** The workspace in the app; the button adds its step's path. */
      url: string;
      /** A message kept on a billing hold: the conversation it waits in, which the AI step opens instead. */
      keptUrl?: string;
      personal?: true;
    }
  /**
   * The answer of whoever runs the server to a member's support request (ADR 0056), to the address of their account:
   * one of our own sentences (`reply`), or the operator's words (`text`), which are another party's and print inert,
   * line by line. With neither, the words were sent already (`forgetReplyWords`). `support`: where to answer back
   * (`SUPPORT_EMAIL`), or nowhere. `url`: the server's own address, for the pictures.
   */
  | {
      kind: "support_reply";
      locale: EmailLocale;
      reply?: keyof Words["supportReply"]["answers"];
      text?: string;
      assistedByAi: boolean;
      support: string | null;
      url: string;
    }
  /**
   * The daily stall-and-noise report to the people who run the server (`OPS_REPORT_EMAIL`, `autonomy-report.ts`):
   * each count of the UTC `day` against its daily average over the 7 days before, and the workspaces with the most.
   * Workspace names and counts only. `url`: the server's own address, for the pictures.
   */
  | {
      kind: "autonomy_report";
      locale?: EmailLocale;
      day: string;
      /** The day's stalls, each once (a line can be part of the one above it). */
      totalStalls: number;
      stalls: { metric: string; today: number; average: number }[];
      noise: { metric: string; today: number; average: number }[];
      topStalls: { name: string; count: number }[];
      topNoise: { name: string; count: number; costNanoUsd: number }[];
      url: string;
    };

/** Pictures linked from this server's own `/email/`. */
/** Who could talk to an agent, as the plan-owner email names it: everyone, only them, or them and these. */
export interface PlanAudience {
  mode: "everyone" | "people" | "owner";
  names: string[];
}

/** An account's permission as its owner reads it: names of the people or roles it names. */
export interface AccountAudienceNames {
  mode: AccountAudienceMode;
  names: string[];
}

export function emailArtAt(publicUrl: string): EmailArt {
  const home = withoutTrailingSlashes(publicUrl);
  return { home, base: `${home}/email/`, files: null };
}

/**
 * Where this server's emails get their pictures (`EMAIL_ART`). `auto`: from its own `/email/` when its
 * address is public, else attached to each message, since recipients' clients and Gmail's image proxy
 * can't reach a private, loopback or CGNAT address (a Tailscale name), or a name that resolves to one.
 * `attach`: always attached, for a public address outsiders still can't open (an access proxy, a VPN, an
 * IP allowlist). With no pictures in `webDir` (a server without the web app) they stay linked.
 * `attached` says why they are attached: `attach` asked, or the host is private (`blocked`) or didn't
 * resolve (`unreachable`); the choice holds until a restart.
 */
export async function emailArtFor(
  publicUrl: string,
  webDir: string | undefined,
  mode: "auto" | "attach",
  resolve: ResolveHost = resolveHostDns,
): Promise<EmailArt & { attached?: "attach" | "blocked" | "unreachable" }> {
  const art = emailArtAt(publicUrl);
  const host =
    mode === "auto" ? await publicHostAddress(new URL(publicUrl).hostname, resolve, { internet: true }) : null;
  if (host?.ok) return art;
  const files = webDir ? await readPictures(join(webDir, "email")) : null;
  return files ? { ...art, base: null, files, attached: host?.reason ?? "attach" } : art;
}

async function readPictures(dir: string) {
  try {
    return new Map(
      await Promise.all(EMAIL_PICTURES.map(async (f) => [f, new Uint8Array(await readFile(join(dir, f)))] as const)),
    );
  } catch {
    return null;
  }
}

/** The workspace's assistant beside the phone in the surface emails' picture (`emailAssistant`); none: its default look. */
interface Beside {
  assistant?: Look;
}

/** The look of the workspace's assistant (ADR 0137), when it has one of its own. */
export async function emailAssistant(db: Executor, orgId: string | null): Promise<Look | undefined> {
  if (!orgId) return undefined;
  const { RIGHT_HAND } = await import("./right-hand");
  const [row] = await db
    .select({ appearance: agents.appearance })
    .from(agents)
    .where(and(eq(agents.orgId, orgId), eq(agents.builtin, RIGHT_HAND), isNull(agents.archivedAt)));
  const a = row?.appearance;
  return a ? { color: a.color, eyes: a.eyes, accessory: a.accessory } : undefined;
}

/** The surface emails' stage: the assistant beside the phone, between two of the onboarding's agents. */
const surfaceCrew = (assistant: Look | undefined): Look[] => {
  // Atlas and Lia: Theo's indigo and Ada's headphones read as the blue, headset assistant's twin beside it.
  const [, , lia, atlas] = ONBOARDING_CREW;
  return [atlas, assistant ?? ASSISTANT_LOOK, lia];
};

/** How many agents a picture shows: two on each side of the computer still fit a 320 px phone. */
const CREW = 4;

/**
 * The workspace's agents its emails picture: the `CREW` oldest, each with its look, after `first` (the ones an
 * invitation starts someone with, ADR 0184). The team's own, not its right hand (ADR 0137), which every workspace has
 * and which works on no computer.
 */
export async function emailCrew(db: Executor, orgId: string, first: readonly string[] = []): Promise<Look[]> {
  const live = and(eq(agents.orgId, orgId), isNull(agents.archivedAt), isNull(agents.builtin));
  const look = { id: agents.id, appearance: agents.appearance };
  const theirs = first.length
    ? await db
        .select(look)
        .from(agents)
        .where(and(live, inArray(agents.id, [...first])))
    : [];
  const oldest = await db
    .select(look)
    .from(agents)
    .where(live)
    .orderBy(asc(agents.createdAt), asc(agents.id))
    .limit(CREW);
  const rows = [
    ...first.flatMap((id) => theirs.filter((r) => r.id === id)),
    ...oldest.filter((r) => !first.includes(r.id)),
  ];
  return rows.slice(0, CREW).map(({ appearance: a }) => ({ color: a?.color, eyes: a?.eyes, accessory: a?.accessory }));
}

/** A picture's agents: a job's own (cut to `CREW`), or the onboarding's when it has none. */
const crewOr = (crew: Look[] | undefined) => (crew?.length ? crew.slice(0, CREW) : ONBOARDING_CREW);

/** The inviter's note as the invitation shows it (ADR 0090). */
const INVITE_NOTE_SHOWN = 300;
/** The cargos, channels or agents an invitation's email names in one list (ADR 0184). */
const INVITE_NAMES_SHOWN = 5;
/** A name typed on an invitation link's page, as the admins' email shows it (ADR 0068). */
const JOIN_NAME_SHOWN = 60;
/** Who an outside collaborator works for, shown whole: the server keeps at most 80 characters (`OUTSIDE_OF_MAX`). */
const OUTSIDE_OF_SHOWN = 80;
/** An admin's reason for denying a request to join, as long as it is kept. */
const JOIN_REASON_SHOWN = 300;
/** The operator's own words in a reply to a support request, shown whole: the route takes no more. */
export const REPLY_TEXT_MAX = 2000;

/**
 * The template's stamp for a personal workspace (ADR 0159), spread into it where it is queued: the mode it had then
 * decides the words, since a job may run after the workspace is gone (or queued with no `orgId`). Only the words
 * change: the same emails go to the same people at the same moments.
 */
export const modeStamp = async (db: Executor, orgId: string): Promise<{ personal?: true }> =>
  (await isPersonalWorkspace(db, orgId)) ? { personal: true } : {};

/**
 * A word group as the email says it: a personal workspace's own words (its `personal`) over the team's. A job with no
 * stamp, every one queued before the mode existed among them, reads as a team's.
 */
const inMode = <G extends { personal: object }>(group: G, personal: boolean | undefined): G =>
  personal ? deepMerge(group, group.personal) : group;

/**
 * A role inside a sentence ("for billing"): lower case, unless it reads as an acronym ("SEO"). German keeps it as
 * written: its nouns start with a capital.
 */
function roleInSentence(role: string, lang: string) {
  const r = role.trim();
  if (lang === "de") return r;
  const second = r.charAt(1);
  return second && second === second.toLocaleLowerCase(lang) && second !== second.toLocaleUpperCase(lang)
    ? r.charAt(0).toLocaleLowerCase(lang) + r.slice(1)
    : r;
}

/** A first day's delivery as proposed, shown whole: the engine keeps at most 200 characters (`firstAgentsInput`). */
const TODAY_SHOWN = 200;

const LINE_BREAKS = new Set(["\n", "\r", "\u2028", "\u2029"]);

/**
 * `url` without its query and fragment, cut where `/[?#].*$/` cuts it: at the first `?` or `#` past its last line
 * break (`.` doesn't cross one). Read by index: that pattern reads the rest of the text again from each `?` or `#`
 * that a line break follows, quadratic in its length.
 */
function withoutQuery(url: string): string {
  let from = url.length;
  while (from > 0 && !LINE_BREAKS.has(url.charAt(from - 1))) from--;
  for (let i = from; i < url.length; i++) if (url.charAt(i) === "?" || url.charAt(i) === "#") return url.slice(0, i);
  return url;
}

/** Emails to people who may have no account yet: the app's support chat is behind a sign-in, so an address comes first. */
const BEFORE_AN_ACCOUNT: ReadonlySet<EmailTemplate["kind"]> = new Set([
  "partner_waitlist",
  "waitlist_confirm",
  "early_access",
  "invitation",
]);

/**
 * One email's content: our words in the subject, preheader, headline and buttons; what people typed or
 * agents wrote only in the body, made inert. `sender`: the self-hosted server's host, or null on agentes.chat.
 */
function docOf(t: EmailTemplate, sender: string | null, help?: EmailHelp): EmailDoc {
  const lang = emailLocale(t.locale);
  const w = wordsFor(lang);
  // Not where the body already says whom to write to (`support`), nor on an invite to an event, which may go outside.
  const inApp = help?.chat ? (help.replies ? w.help.replyOrApp : w.help.app) : null;
  const write = help?.email ? w.help.write(help.email) : null;
  const reach =
    "support" in t || t.kind === "calendar_invite"
      ? null
      : BEFORE_AN_ACCOUNT.has(t.kind)
        ? (write ?? inApp)
        : (inApp ?? write);
  const doc = (
    subject: string,
    preheader: string,
    headline: string,
    blocks: Block[],
    why: Text,
    scene?: Scene,
  ): EmailDoc => ({
    lang,
    subject,
    preheader,
    headline,
    scene,
    blocks,
    // The logo says who sent it; a self-hosted server also names itself.
    footer: [why, ...(reach ? [reach] : []), ...(sender ? [w.sentBy(sender)] : [])],
  });
  const fallback = (url: string): Block => ({ fallback: w.fallback, url });
  switch (t.kind) {
    case "verify_email": {
      const c = w.verify;
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [{ p: c.body }, { button: c.button, url: t.url }, { small: c.small }, fallback(t.url)],
        c.why(sender),
      );
    }
    case "password_reset": {
      const c = w.reset;
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [{ p: c.body }, { button: c.button, url: t.url }, { small: c.small }, fallback(t.url)],
        c.why(sender),
      );
    }
    case "invitation": {
      const c = inMode(w.invitation, t.personal);
      const org = inertText(t.orgName);
      // Past `INVITE_NAMES_SHOWN` names, the last place says how many more: a line, never a page of names. A channel
      // is held whole (`{ nobr }`): "#chamados-urgentes" would break at its hyphen.
      const names = new Intl.ListFormat(lang, { type: "conjunction" });
      const cut = (items: string[]) =>
        items.length > INVITE_NAMES_SHOWN
          ? [...items.slice(0, INVITE_NAMES_SHOWN - 1), c.more(items.length - INVITE_NAMES_SHOWN + 1)]
          : items;
      // A held name keeps the comma after it, so a name as wide as the line never leaves its comma alone below it.
      const listOf = (items: string[], hold = false): Inline[] =>
        names.formatToParts(cut(items)).reduce<Inline[]>((out, part) => {
          const prev = out.at(-1);
          const mark = /^[,、，]+/.exec(part.value)?.[0];
          if (hold && part.type === "element") out.push({ nobr: part.value });
          else if (mark && typeof prev === "object" && "nobr" in prev) {
            out[out.length - 1] = { nobr: prev.nobr + mark };
            if (part.value.length > mark.length) out.push(part.value.slice(mark.length));
          } else out.push(part.value);
          return out;
        }, []);
      // An owner's invitation reads "as an owner", whatever cargos come with it: an owner may everything.
      const role =
        t.roles?.length && t.role !== "owner" ? names.format(cut(t.roles.map((r) => inertText(r)))) : w.role[t.role];
      const rooms = t.channels?.length
        ? listOf(
            t.channels.map((name) => `#${inertText(name)}`),
            true,
          )
        : null;
      const crew = t.agents?.length ? listOf(t.agents.map((name) => inertText(name))) : null;
      const counts = { channels: t.channels?.length ?? 0, agents: t.agents?.length ?? 0 };
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [
          { p: c.body(inertText(t.inviterName), t.inviterEmail ? inertText(t.inviterEmail) : null, org, role) },
          ...(rooms || crew ? [{ p: c.starts(rooms, crew, counts) }] : []),
          ...(t.note?.trim()
            ? [{ note: c.noteFrom(inertText(t.inviterName), inertText(t.note, INVITE_NOTE_SHOWN)) }]
            : []),
          // A team's invitation only: a personal one says only whose space it is (ADR 0159).
          ...(t.personal ? [] : [{ p: c.arrive }]),
          { button: c.button, url: t.url },
          { small: c.small },
          fallback(t.url),
        ],
        c.why(org),
        { crew: crewOr(t.crew) },
      );
    }
    case "invite_request": {
      const c = inMode(w.inviteRequest, t.personal);
      const org = inertText(t.orgName);
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [{ p: c.body(inertText(t.email), org) }, { p: c.next }, { button: c.button, url: t.url }],
        c.why(org),
      );
    }
    case "calendar_invite": {
      const c = inMode(w.calendar, t.personal);
      const org = inertText(t.orgName);
      return doc(
        c.subject,
        c.preheader(t.when),
        c.headline,
        [
          {
            facts: [
              [c.facts.event, inertText(t.title, 120)],
              [c.facts.when, t.when],
              [c.facts.org, org],
              [c.facts.by, inertText(t.inviterName) || c.someone],
            ],
          },
          { button: c.button, url: t.url },
        ],
        c.why(org),
      );
    }
    case "waitlist_confirm": {
      const c = w.waitlist;
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [
          { p: c.body(t.email ? inertText(t.email) : null) },
          { button: c.button, url: t.url },
          { small: c.small },
          fallback(t.url),
        ],
        c.why,
      );
    }
    case "partner_waitlist": {
      const c = w.partnerWaitlist;
      return doc(c.subject, c.preheader, c.headline, [{ p: c.body }, { p: c.next }], c.why, { crew: ONBOARDING_CREW });
    }
    case "early_access": {
      const c = w.earlyAccess;
      return doc(
        c.subject,
        c.preheader(t.days),
        c.headline,
        [
          { p: c.body(inertText(t.email)) },
          { button: c.button, url: t.url },
          { small: c.small(t.days) },
          fallback(t.url),
        ],
        c.why,
        { crew: ONBOARDING_CREW },
      );
    }
    case "early_access_allowed": {
      const c = w.earlyAccessAllowed;
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [{ p: c.body(inertText(t.email)) }, { button: c.button, url: t.url }, fallback(t.url)],
        c.why,
        { crew: ONBOARDING_CREW },
      );
    }
    case "budget": {
      const c = inMode(w.budget, t.personal);
      const org = inertText(t.orgName);
      return doc(
        c.subject[t.level],
        c.preheader[t.level],
        c.headline[t.level],
        [
          {
            people: [
              {
                name: inertText(t.agentName) || w.anAgent,
                agent: t.agentColor ?? "sky",
                // "82%", "82 %": the sign as the language writes it, never alone on a line.
                detail: c.used(
                  new Intl.NumberFormat(localeInfo(lang).intl, { style: "percent" }).format(
                    Math.round(t.percent) / 100,
                  ),
                  org,
                ),
              },
            ],
          },
          { p: t.level === "warning" ? c.warning : c.exhausted },
          { button: c.button, url: t.url },
        ],
        c.why(org),
      );
    }
    case "disk_full": {
      const c = w.diskFull;
      const gb = (v: number) =>
        new Intl.NumberFormat(localeInfo(lang).intl, {
          style: "unit",
          unit: "gigabyte",
          maximumFractionDigits: v < 10 ? 1 : 0,
        }).format(v);
      return doc(
        c.subject[t.level],
        c.preheader,
        c.subject[t.level],
        [
          { p: c.used(gb(t.usedGb), gb(t.sizeGb), inertText(t.computerName), inertText(t.orgName)) },
          { p: c.fills },
          ...(t.level === "last" && t.biggerGb ? [{ p: c.bigger(gb(t.biggerGb)) }] : []),
          { button: c.button, url: t.url },
        ],
        c.why(inertText(t.orgName)),
      );
    }
    case "approval_digest": {
      const c = inMode(w.digest, t.personal);
      const org = inertText(t.orgName);
      const n = t.items.length;
      const shown = t.items.slice(0, DIGEST_SHOWN);
      return doc(
        c.subject(n),
        c.preheader,
        c.headline(n),
        [
          { p: c.body(n, org) },
          {
            people: shown.map((i) => ({
              name: inertText(i.agentName) || w.anAgent,
              agent: i.agentColor ?? "sky",
              detail: inertText(i.title, 120),
              time: c.age(Math.max(1, Math.round(i.ageHours))),
            })),
          },
          ...(n > shown.length ? [{ small: c.more(n - shown.length) }] : []),
          { button: c.button(n), url: t.url },
        ],
        c.why(org),
      );
    }
    case "computer_ready": {
      const c = inMode(w.ready, t.personal);
      const org = inertText(t.orgName);
      // A plan signs in for an agent, so with no agent the first step is making one.
      const first = !t.hasAgents ? "create" : t.needsAi ? "ai" : "task";
      const order: (keyof typeof c.steps)[] = t.hasAgents
        ? [...(t.needsAi ? (["ai"] as const) : []), "task", "watch"]
        : ["create", ...(t.needsAi ? (["ai"] as const) : [])];
      // `url` is the workspace in every job, however old: the button's address follows its step.
      const home = withoutQuery(t.url).replace(/\/$/, "");
      const url = { ai: `${t.keptUrl ?? home}?connect=ai`, task: t.keptUrl ?? home, create: `${home}/agents/new` }[
        first
      ];
      return doc(
        c.subject,
        c.preheader[first],
        c.headline,
        [
          { p: c.body(org) },
          // One step is the button's own: it needs no list.
          ...(order.length > 1 ? [{ h2: c.next }, { steps: order.map((s) => c.steps[s]) }] : []),
          { button: c.button[first], url },
        ],
        c.why(org),
        // With no agent yet, the computer stands alone: stand-ins would show agents the email then asks to create.
        { crew: t.hasAgents ? crewOr(t.crew) : [], computer: c.computer },
      );
    }
    case "join_request": {
      const c = inMode(w.joinRequest, t.personal);
      const org = inertText(t.orgName);
      // The address proved itself with a code (ADR 0072), so it is a mailto link, which copies whole. Only an address
      // the ask route would accept (`z.email()`): its characters stand as they are in a mailto URL. Anything else
      // stays typed text.
      const address = z.email().safeParse(t.email).success ? { mail: t.email } : inertText(t.email);
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [
          { people: [{ name: inertText(t.name, JOIN_NAME_SHOWN), detail: address }] },
          { p: t.outsideOf ? c.outside(inertText(t.outsideOf, OUTSIDE_OF_SHOWN)) : c.body(org) },
          { button: c.approve, url: t.url, also: { label: c.deny, url: t.denyUrl } },
          { small: c.note },
        ],
        c.why(org),
      );
    }
    case "join_answer": {
      const a = inMode(w.joinAnswer, t.personal);
      const org = inertText(t.orgName);
      const who = inertText(t.approverName ?? "") || a.someone;
      const url = t.url ?? "";
      if (t.outcome === "joined") {
        const c = a.joined;
        return doc(
          c.subject,
          c.preheader,
          c.headline,
          [{ p: c.body(who, org, w.role[t.role ?? "member"]) }, { button: c.button, url }],
          a.why(org),
          { crew: crewOr(t.crew) },
        );
      }
      if (t.outcome === "invited") {
        const c = a.invited;
        return doc(
          c.subject,
          c.preheader,
          c.headline,
          [{ p: c.body(who, org) }, { p: c.next }, { button: c.button, url }, fallback(url)],
          a.why(org),
          { crew: crewOr(t.crew) },
        );
      }
      const c = a.denied;
      const reason = t.reason?.trim();
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [
          { p: c.body(org) },
          ...(reason ? [{ note: c.reason(inertText(reason, JOIN_REASON_SHOWN)) }] : []),
          { small: c.small },
        ],
        a.why(org),
      );
    }
    case "join_code": {
      const c = inMode(w.joinCode, t.personal);
      const org = inertText(t.orgName);
      return doc(
        c.subject(t.code),
        c.preheader,
        c.headline,
        [{ p: c.body(org) }, { code: t.code }, { small: c.small }],
        c.why(org),
      );
    }
    case "deletion_code": {
      const c = inMode(w.deletionCode, t.personal);
      const help = t.support ? w.signInCode.support(t.support) : w.signInCode.noSupport;
      const org = t.orgName === undefined ? null : inertText(t.orgName);
      if (org !== null && t.reset)
        return doc(
          c.subjectReset(t.code),
          c.preheader,
          c.headline.reset,
          [{ p: c.reset(org) }, { code: t.code }, { small: help }],
          c.whyReset(org),
        );
      return doc(
        org === null ? c.subjectAccount(t.code) : c.subjectWorkspace(t.code),
        c.preheader,
        org === null ? c.headline.account : c.headline.workspace,
        [{ p: org === null ? c.account(inertText(t.email)) : c.workspace(org) }, { code: t.code }, { small: help }],
        org === null ? c.whyAccount : c.whyWorkspace(org),
      );
    }
    case "email_change_code": {
      const c = w.emailChange.code;
      return doc(
        c.subject(t.code),
        c.preheader,
        c.headline,
        [
          { p: c.body(inertText(t.email), inertText(t.newEmail)) },
          { code: t.code },
          { small: t.support ? w.signInCode.support(t.support) : w.signInCode.noSupport },
        ],
        c.why,
      );
    }
    case "sign_in_code": {
      const c = w.signInCode;
      return doc(
        c.subject(t.code),
        c.preheader,
        c.headline,
        [
          { p: c.body(inertText(t.email)) },
          { code: t.code },
          { small: t.support ? c.support(t.support) : c.noSupport },
        ],
        c.why,
      );
    }
    case "email_change_link": {
      const c = w.emailChange.link;
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [{ p: c.body }, { button: c.button, url: t.url }, { small: c.small }, fallback(t.url)],
        c.why,
      );
    }
    case "email_changed": {
      const c = w.emailChange.changed;
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [
          { p: c.body(inertText(t.email), inertText(t.newEmail)) },
          { note: c.notYou },
          { button: c.button, url: t.url },
          fallback(t.url),
        ],
        c.why,
      );
    }
    case "github_linked":
    case "google_linked": {
      const c = { ...w.githubLinked, ...(t.kind === "google_linked" ? w.googleLinked : {}) };
      const { day, time } = dayAndTime(new Date(t.at), t.timeZone, lang);
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [
          { p: c.body(inertText(t.login), day, time) },
          { note: c.notYou },
          { button: c.button, url: t.url },
          fallback(t.url),
        ],
        c.why,
      );
    }
    case "surface_linked": {
      const c = w.surface.linked;
      return doc(
        c.subject(t.surface),
        c.preheader,
        c.headline(t.surface),
        [
          { p: c.body(t.surface, inertSender(t.display), inertText(t.orgName)) },
          { note: c.notYou },
          { button: c.button, url: t.url },
          fallback(t.url),
        ],
        c.why(t.surface),
        { crew: surfaceCrew(t.assistant), phone: { alt: c.picture, on: true } },
      );
    }
    case "surface_request": {
      const c = w.surface.request;
      return doc(
        c.subject(t.surface),
        c.preheader,
        c.headline(t.surface),
        [
          { p: c.body(t.surface, inertSender(t.display)) },
          { note: c.onlyYou(t.surface) },
          { button: c.button, url: t.url },
          { small: c.small },
          fallback(t.url),
        ],
        c.why(t.surface),
        { crew: surfaceCrew(t.assistant), phone: { alt: w.surface.linked.picture, on: true } },
      );
    }
    case "surface_shared": {
      const c = w.surface.shared;
      return doc(
        c.subject(t.surface),
        c.preheader,
        c.headline(t.surface),
        [
          { p: c.body(t.surface, inertSender(t.display)) },
          { note: c.notYou },
          { button: c.button, url: t.url },
          fallback(t.url),
        ],
        c.why(t.surface),
        { crew: surfaceCrew(t.assistant), phone: { alt: w.surface.linked.picture, on: true } },
      );
    }
    case "surface_code": {
      const c = t.account ? w.surface.codeAccount : w.surface.code;
      return doc(
        w.joinCode.subject(t.code),
        c.preheader,
        c.headline,
        [{ p: c.body(t.surface, inertSender(t.display)) }, { code: t.code }, { small: c.small }],
        c.why(t.surface),
      );
    }
    case "surface_unavailable": {
      const c = w.surface.unavailable;
      return doc(
        c.subject(t.surface),
        c.preheader,
        c.headline(t.surface),
        [
          { p: c.body(t.surface, inertSender(t.display)) },
          { note: c.askAdmin },
          { button: c.button, url: t.url },
          { small: c.small },
          fallback(t.url),
        ],
        c.why(t.surface),
        { crew: surfaceCrew(t.assistant), phone: { alt: c.picture, on: false } },
      );
    }
    case "surface_unlinked": {
      const c = w.surface.unlinked;
      return doc(
        c.subject(t.surface),
        c.preheader,
        c.headline(t.surface),
        [
          { p: c.body(t.surface, inertSender(t.display)) },
          { p: c.next },
          { button: c.button, url: t.url },
          fallback(t.url),
        ],
        c.why(t.surface),
        { crew: surfaceCrew(t.assistant), phone: { alt: c.picture, on: false } },
      );
    }
    case "autonomy_report": {
      const c = w.autonomy;
      const num = (v: number, digits = 0) => v.toLocaleString(lang, { maximumFractionDigits: digits });
      const money = (nano: number) => formatMoneyUsd(localeInfo(lang).intl, nanoUsdToUsd(nano));
      // An average keeps a decimal, except a count of tokens.
      const shown = (metric: string, v: number, average = false) =>
        metric === "noiseCostNanoUsd" ? money(v) : num(v, average && metric !== "noiseTokens" ? 1 : 0);
      // The day's count on the right, alone; its 7-day average under the measure, quieter.
      const counts = (list: { metric: string; today: number; average: number }[]): Block => ({
        facts: list.map((m) => [
          c.metric[m.metric] ?? m.metric,
          shown(m.metric, m.today),
          c.average(shown(m.metric, m.average, true)),
        ]),
      });
      // A workspace beside its count, its cost under its name. A day with none leaves the list out.
      const top = (title: string, list: { name: string; count: number; costNanoUsd?: number }[]): Block[] =>
        list.length > 0
          ? [
              { h2: title },
              {
                facts: list.map((x) => [
                  inertText(x.name),
                  num(x.count),
                  ...(x.costNanoUsd === undefined ? [] : [money(x.costNanoUsd)]),
                ]) as [string, string, string?][],
              },
            ]
          : [];
      const noise = t.noise.find((m) => m.metric === "noiseRuns")?.today ?? 0;
      return doc(
        c.subject(t.day, num(t.totalStalls), num(noise)),
        c.preheader,
        c.headline(t.day),
        [
          { p: c.body },
          { h2: c.stalls },
          counts(t.stalls),
          { h2: c.noise },
          counts(t.noise),
          ...top(c.topStalls, t.topStalls),
          ...top(c.topNoise, t.topNoise),
          // The command moves down whole: a line would split its flag from it.
          { small: c.table({ nobr: `bun run report:autonomy --day ${t.day}` }) },
        ],
        c.why,
      );
    }
    case "workspace_deleting": {
      const c = inMode(w.deleting, t.personal);
      const org = inertText(t.orgName);
      const { day, time } = dayAndTime(new Date(t.dueAt), t.timeZone, lang);
      return doc(
        c.subject(day),
        c.preheader,
        c.headline,
        [
          { p: c.body(inertText(t.byName) || w.someone, org, day, time) },
          ...(t.owner ? [{ button: c.button, url: t.url }] : [{ p: c.member }]),
        ],
        c.why(org),
      );
    }
    case "workspace_restored": {
      const c = inMode(w.restored, t.personal);
      const org = inertText(t.orgName);
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [{ p: c.body(inertText(t.byName) || w.someone, org) }, { button: c.button, url: t.url }],
        c.why(org),
      );
    }
    case "app_connected": {
      const c = inMode(w.appConnected, t.personal);
      const org = inertText(t.orgName);
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [{ p: c.body(inertText(t.appName), org) }, { note: c.note }, { button: c.button, url: t.url }],
        c.why(org),
      );
    }
    case "plan_opened": {
      const c = inMode(w.planOpened, t.personal);
      const who = (a: PlanAudience): Text =>
        a.mode === "everyone"
          ? c.everyone
          : a.mode === "owner" || a.names.length === 0
            ? c.onlyYou
            : new Intl.ListFormat(lang, { type: "conjunction" }).format([c.you, ...a.names.map((n) => inertText(n))]);
      return doc(
        c.subject(t.plan),
        c.preheader(t.plan),
        c.headline,
        [
          { p: c.body(inertText(t.byName) || w.someone, inertText(t.agentName), t.plan) },
          {
            facts: [
              [c.was, who(t.was)],
              [c.now, who(t.now)],
            ],
          },
          { button: c.button, url: t.url },
        ],
        c.why(inertText(t.orgName)),
      );
    }
    case "account_opened": {
      const c = inMode(w.accountOpened, t.personal);
      const who = (a: AccountAudienceNames): Text =>
        a.mode === "everyone"
          ? c.everyone
          : a.mode === "admins"
            ? c.admins
            : (a.mode === "people" || a.mode === "roles") && a.names.length > 0
              ? new Intl.ListFormat(lang, { type: "conjunction" }).format(a.names.map((n) => inertText(n)))
              : t.right === "reply"
                ? c.agentOwner
                : c.onlyYou;
      const by = inertText(t.byName) || w.someone;
      return doc(
        c.subject(t.plan),
        c.preheader(t.plan),
        c.headline,
        [
          { p: c.body(by, inertText(t.account), t.plan) },
          {
            facts: [
              [c.setting, t.right === "use" ? c.use : c.reply],
              [c.was, who(t.was)],
              [c.now, who(t.now)],
            ],
          },
          { button: c.button, url: t.url },
        ],
        c.why(inertText(t.orgName)),
      );
    }
    case "plan_waiting": {
      const c = inMode(w.planWaiting, t.personal);
      const org = inertText(t.orgName);
      const scene = { crew: crewOr(t.crew) };
      const p = t.picked;
      if (p?.agentName) {
        // The agent's name, its role and its first day are typed words: only in the body, made inert (ADR 0069).
        const agent = inertText(p.agentName);
        const feminine = isFeminineName(p.agentName);
        const today = p.today
          .map((item) => inertText(item, TODAY_SHOWN))
          .filter(Boolean)
          .slice(0, 3);
        const list = today.length > 0 ? [{ steps: today.map((item): [string, string] => [item, ""]) }] : [];
        if (p.later) {
          const l = inMode(c.picked.later, t.personal);
          return doc(
            l.subject(today.length),
            l.preheader,
            l.headline(today.length),
            [{ p: l.body(agent, feminine, today.length, org) }, ...list, { button: l.button, url: t.url }],
            c.why(org),
            scene,
          );
        }
        const f = inMode(c.picked.first, t.personal);
        const role = inertText(roleInSentence(p.role, lang));
        return doc(
          f.subject,
          f.preheader,
          f.headline,
          [{ p: f.body(p.ai ?? null, agent, feminine, role, today.length) }, ...list, { button: f.button, url: t.url }],
          c.why(org),
          scene,
        );
      }
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [{ p: c.body(t.agents, t.channels, t.routines) }, { button: c.button, url: t.url }],
        c.why(org),
        scene,
      );
    }
    case "account_deleting": {
      const c = w.accountDeleting;
      const names = new Intl.ListFormat(lang, { type: "conjunction" })
        .formatToParts(t.orgNames.map((name) => inertText(name)))
        .map((part): Inline => (part.type === "element" ? { b: part.value } : part.value));
      const { day, time } = dayAndTime(new Date(t.dueAt), t.timeZone, lang);
      return doc(
        c.subject(day),
        c.preheader,
        c.headline,
        [
          { p: c.body(inertText(t.email), day, time) },
          ...(t.orgNames.length > 0 ? [{ p: c.closes(t.orgNames.length, names) }] : []),
          { p: c.undo },
          { button: c.button, url: t.url },
          { small: t.support ? w.accountDeleted.support(t.support) : w.accountDeleted.noSupport },
        ],
        c.why,
      );
    }
    case "account_deleted": {
      const c = w.accountDeleted;
      const names = new Intl.ListFormat(lang, { type: "conjunction" })
        .formatToParts(t.orgNames.map((name) => inertText(name)))
        .map((part): Inline => (part.type === "element" ? { b: part.value } : part.value));
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [
          { p: c.body(inertText(t.email)) },
          ...(t.dueAt && t.orgNames.length > 0
            ? [{ p: c.closes(t.orgNames.length, dayAndTime(new Date(t.dueAt), t.timeZone, lang).day, names) }]
            : []),
          { small: t.support ? c.support(t.support) : c.noSupport },
        ],
        c.why,
      );
    }
    case "support_reply": {
      const c = w.supportReply;
      // A line break ends a paragraph, as it was written: each line is inert on its own.
      const answer = t.reply
        ? [c.answers[t.reply]]
        : (t.text ?? "")
            .split(/[\r\n\u2028\u2029]+/)
            .map((line) => inertText(line, REPLY_TEXT_MAX))
            .filter(Boolean);
      return doc(
        c.subject,
        c.preheader,
        c.headline,
        [
          ...answer.map((p): Block => ({ p })),
          // Who answered and how, then how to answer back, in one quiet line under the answer.
          {
            small: sentences(
              ...[c.from(sender, t.assistedByAi), ...(t.support ? [c.reply(t.support)] : [])].map((part): Inline[] =>
                Array.isArray(part) ? part : [part],
              ),
            ),
          },
        ],
        c.why,
      );
    }
  }
}

/**
 * An email in our look, in its language. `art`: where its pictures come from; without one (a direct
 * call), from its link's own server.
 */
export function renderEmail(
  t: EmailTemplate,
  art: EmailArt = emailArtAt(t.url && URL.canParse(t.url) ? new URL(t.url).origin : ""),
) {
  const sender = URL.canParse(art.home) && !isAgentesCloud(art.home) ? new URL(art.home).host : null;
  const doc = docOf(t, sender, art.help);
  return { subject: doc.subject, preheader: doc.preheader, ...renderDoc(doc, art) };
}

/**
 * Recipients grouped by language, one email per group. The pt-BR group keeps
 * `key` as is (jobs queued before locales existed dedupe the same); others add ":en".
 */
export function emailsByLocale(recipients: { email: string; locale: EmailLocale }[], key: string) {
  const groups = new Map<EmailLocale, string[]>();
  for (const r of recipients) groups.set(r.locale, [...(groups.get(r.locale) ?? []), r.email]);
  return [...groups].map(([locale, to]) => ({ locale, to, key: locale === "pt-BR" ? key : `${key}:${locale}` }));
}

/** What an account waiting for its deletion still gets: what it asked for, and what it must be told. */
const ABOUT_THE_ACCOUNT: ReadonlySet<EmailTemplate["kind"]> = new Set([
  "password_reset",
  "verify_email",
  "account_deleting",
  "account_deleted",
]);

/** These addresses, less the accounts waiting for their deletion (ADR 0088 §10): nothing else reaches them. */
async function inUse(tx: Executor, to: string[]) {
  const leaving = await tx
    .select({ email: schema.users.email })
    .from(schema.users)
    .where(
      and(
        isNotNull(schema.users.deletionDueAt),
        inArray(
          sql`lower(${schema.users.email})`,
          to.map((a) => a.toLowerCase()),
        ),
      ),
    );
  const gone = new Set(leaving.map((r) => r.email.toLowerCase()));
  return to.filter((a) => !gone.has(a.toLowerCase()));
}

/**
 * Queues an email (outbox job `email.send`), in the caller's transaction.
 * `key` is the idempotency key: the same key is sent once (outbox dedupe and
 * the provider's Idempotency-Key).
 */
export async function queueEmail(
  tx: Executor,
  input: {
    orgId: string | null;
    key: string;
    to: string[];
    template: EmailTemplate;
    maxAttempts?: number;
    runAt?: Date;
    /** Sent again by hand after the provider stopped mailing the address: it is asked to mail it again first. */
    unsuppress?: boolean;
  },
) {
  const to = ABOUT_THE_ACCOUNT.has(input.template.kind) ? input.to : await inUse(tx, input.to);
  if (to.length === 0) return;
  await enqueue(tx, {
    orgId: input.orgId,
    kind: "email.send",
    payload: { key: input.key, to, template: input.template, ...(input.unsuppress ? { unsuppress: true } : {}) },
    dedupeKey: `email:${input.key}`,
    maxAttempts: input.maxAttempts ?? 6,
    runAt: input.runAt,
  });
}

export const PLAN_WAITING_JOB = "plan.waiting";
/** An hour after the first team or kept message, then on the third day: two, then silence. */
const PLAN_WAITING_AFTER_MS = [3600_000, 3 * 24 * 3600_000];

/** Queues both reminders, in the caller's transaction: only the first team or kept message of a workspace counts. */
export async function queuePlanWaiting(db: Executor, orgId: string) {
  for (const [step, after] of PLAN_WAITING_AFTER_MS.entries()) {
    await enqueue(db, {
      orgId,
      kind: PLAN_WAITING_JOB,
      payload: { step },
      dedupeKey: `${PLAN_WAITING_JOB}:${orgId}:${step}`,
      runAt: new Date(Date.now() + after),
    });
  }
}

/** The AI a first agent's proposal came from, by its app's verified mark: the assistants people ask, not an editor. */
const AI_OF_MARK: Record<string, string> = { claude: "Claude", openai: "ChatGPT" };

/**
 * The workspace's first agent, when it was picked from what a person's own AI proposed (ADR 0264): the option's name,
 * role and first day, and the AI that proposed it when its app is one we know. Null when the first agent came another
 * way (made by hand, imported) or there is none.
 */
async function pickedFirstAgent(db: Database, orgId: string): Promise<PlanWaitingPick | null> {
  const [first] = await db
    .select({ id: agents.id })
    .from(agents)
    .where(and(eq(agents.orgId, orgId), isNull(agents.archivedAt), isNull(agents.builtin)))
    .orderBy(asc(agents.createdAt), asc(agents.id))
    .limit(1);
  if (!first) return null;
  const [row] = await db
    .select({ options: firstAgentProposals.options, picked: firstAgentProposals.picked, mark: appGrants.brand })
    .from(firstAgentProposals)
    .leftJoin(appGrants, eq(appGrants.id, firstAgentProposals.grantId))
    .where(and(eq(firstAgentProposals.orgId, orgId), eq(firstAgentProposals.agentId, first.id)))
    .orderBy(desc(firstAgentProposals.createdAt))
    .limit(1);
  if (!row || row.picked === null) return null;
  const option = (row.options as unknown as Partial<FirstAgentOption>[])[row.picked];
  if (!option?.name) return null;
  const ai = row.mark ? AI_OF_MARK[row.mark] : undefined;
  return {
    agentName: option.name,
    role: option.role ?? "",
    today: (option.today ?? []).slice(0, 3),
    ...(ai ? { ai } : {}),
  };
}

/**
 * Job `plan.waiting`: while the workspace still waits for its first plan, what is ready for it, to whoever can pay at
 * a confirmed address. The link is the billing page, which no phone app claims: a phone opens the website, the one
 * place it can pay (ADR 0079 §6). A first agent picked from what a person's own AI proposed (ADR 0264) is what the two
 * speak of: the first says it is ready, the one on the third day lists its first day's deliveries.
 */
export async function sendPlanWaitingEmail(db: Database, publicUrl: string, orgId: string, step: unknown) {
  if ((await billingHold(db, orgId)) !== "payment") return;
  const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, orgId));
  if (!org) return;
  const payers = await adminIds(db, orgId, "manage_billing");
  if (payers.length === 0) return;
  const people = await db
    .select({ email: users.email, locale: users.locale })
    .from(users)
    .where(and(inArray(users.id, payers), eq(users.emailVerified, true)));
  const count = sql<number>`count(*)::int`;
  const [[agentCount], [channelCount], [routineCount], crew, picked] = await Promise.all([
    db
      .select({ n: count })
      .from(agents)
      .where(and(eq(agents.orgId, orgId), isNull(agents.archivedAt))),
    db
      .select({ n: count })
      .from(schema.channels)
      .where(
        and(eq(schema.channels.orgId, orgId), eq(schema.channels.kind, "channel"), isNull(schema.channels.archivedAt)),
      ),
    db
      .select({ n: count })
      .from(schema.routines)
      .where(and(eq(schema.routines.orgId, orgId), isNull(schema.routines.deletedAt))),
    emailCrew(db, orgId),
    pickedFirstAgent(db, orgId),
  ]);
  const mode = await modeStamp(db, orgId);
  const groups = emailsByLocale(
    people.map((p) => ({ email: p.email, locale: emailLocale(p.locale) })),
    `plan-waiting:${orgId}:${String(step)}`,
  );
  const later = Number(step) > 0;
  for (const group of groups) {
    await queueEmail(db, {
      orgId,
      key: group.key,
      to: group.to,
      template: {
        kind: "plan_waiting",
        locale: group.locale,
        orgName: org.name,
        agents: agentCount?.n ?? 0,
        channels: channelCount?.n ?? 0,
        routines: routineCount?.n ?? 0,
        crew,
        url: `${publicUrl.replace(/\/$/, "")}/org/${orgId}/settings/billing`,
        ...(picked ? { picked: later ? { ...picked, later: true as const } : picked } : {}),
        ...mode,
      },
    });
  }
}

/** Kinds no template renders anymore, which a job queued before their removal may still carry. */
const REMOVED_TEMPLATES: ReadonlySet<string> = new Set(["computer_down", "surface_pin_reset", "surface_pin_locked"]);

/** Job `email.send`. Retries on transient provider errors; permanent ones fail the job. */
export async function sendQueuedEmail(sender: EmailSender, payload: Record<string, unknown>, art?: EmailArt) {
  const to = Array.isArray(payload.to) ? payload.to.map(String) : [];
  if (to.length === 0) throw new PermanentJobError("email without recipients");
  const template = payload.template as EmailTemplate;
  // A reply whose words are gone was sent, or given up: its job run again (a lease lost after the send) sends nothing.
  if (template.kind === "support_reply" && !template.reply && template.text === undefined) return;
  // A template since removed (the computer notices, ADR 0241, the surface's PIN): a job queued before that sends
  // nothing.
  if (REMOVED_TEMPLATES.has(template.kind)) return;
  const { subject, html, text, inline } = renderEmail(template, art);
  await sender
    .send({
      subject,
      html,
      text,
      ...(inline.length > 0 ? { inline } : {}),
      to,
      idempotencyKey: String(payload.key),
      tags: [{ name: "kind", value: template.kind }],
    })
    .catch(rethrowEmailError);
}

/** A provider's refusal that a retry won't change fails the job for good; anything else is retried. */
export function rethrowEmailError(error: unknown): never {
  if (error instanceof EmailError && !error.retryable) {
    throw new PermanentJobError(error.message, error.status, { cause: error });
  }
  throw error;
}

/** Why an email's job failed for good because of its recipient, if it did. */
function undeliveredOf(error: unknown): Undelivered | undefined {
  const cause = error instanceof PermanentJobError ? error.cause : error;
  return cause instanceof EmailError && !cause.retryable ? cause.recipient : undefined;
}

/** The emails a person waits on in the app besides an invitation: the account's confirmation and reset links. */
const WAITED_ON: ReadonlySet<EmailTemplate["kind"]> = new Set(["verify_email", "password_reset"]);

/** Whether the email reached its recipients, where someone waits on it: the invitation's row, or the account. */
async function noteDelivery(
  db: Executor,
  orgId: string | null,
  kind: EmailTemplate["kind"],
  to: string[],
  undelivered: Undelivered | null,
) {
  const addresses = to.map((a) => a.toLowerCase());
  if (kind === "invitation" && orgId) {
    await db
      .update(organizationInvitations)
      .set({ undelivered })
      .where(
        and(
          eq(organizationInvitations.orgId, orgId),
          inArray(organizationInvitations.email, addresses),
          isNull(organizationInvitations.acceptedAt),
        ),
      );
  } else if (WAITED_ON.has(kind)) {
    await db
      .update(users)
      .set({ emailUndelivered: undelivered })
      .where(inArray(sql`lower(${users.email})`, addresses));
  }
}

/**
 * Job `email.send` (`sendQueuedEmail`), on a server: one sent again by hand after a suppression (`unsuppress`) first
 * has the provider mail its addresses again, when the provider keeps such a list (`removeSuppression`); then the
 * invitation or the account it was for says whether it could be delivered (ADR 0006, 0090).
 */
export async function deliverQueuedEmail(
  db: Executor,
  sender: EmailSender,
  job: Pick<OutboxJob, "id" | "orgId" | "payload">,
  art?: EmailArt,
  log?: { info(message: string, data?: Record<string, unknown>): void },
) {
  const to = Array.isArray(job.payload.to) ? job.payload.to.map(String) : [];
  const kind = (job.payload.template as EmailTemplate | undefined)?.kind;
  if (job.payload.unsuppress === true && sender.removeSuppression) {
    for (const address of to) {
      // A provider that won't lift it (a key without the right, say) still gets the email, whose refusal then marks
      // the row as before; only a failure a retry may change retries the job.
      const lifted = await sender.removeSuppression(address).catch((error: unknown) => {
        if (error instanceof EmailError && !error.retryable) return `refused ${error.status ?? ""}`.trim();
        throw error;
      });
      log?.info("email: asked the provider to mail an address again before sending to it", {
        jobId: job.id,
        kind,
        lifted,
      });
    }
  }
  try {
    await sendQueuedEmail(sender, job.payload, art);
  } catch (error) {
    const undelivered = undeliveredOf(error);
    if (undelivered && kind) await noteDelivery(db, job.orgId, kind, to, undelivered);
    throw error;
  }
  if (kind) await noteDelivery(db, job.orgId, kind, to, null);
}

/** The 80%/100% budget email to the agent's owner, or the admins without one (once per agent, month and level). */
export async function queueBudgetEmail(
  db: Database,
  publicUrl: string,
  e: {
    agent: { id: string; orgId: string; name: string; ownerUserId: string | null; ownerRoleId?: string | null };
    level: "warning" | "exhausted";
    spentNanoUsd: number;
    budgetNanoUsd: number;
  },
) {
  // The owner (or whoever holds its owner role), or the org's admins when the agent has neither.
  const owners = await agentOwnerIds(db, e.agent.orgId, {
    ownerUserId: e.agent.ownerUserId,
    ownerRoleId: e.agent.ownerRoleId ?? null,
  });
  const recipientIds = owners.length > 0 ? owners : await adminIds(db, e.agent.orgId);
  if (recipientIds.length === 0) return;
  const recipients = await db
    .select({ email: users.email, locale: users.locale })
    .from(users)
    .where(inArray(users.id, recipientIds));
  const [org] = await db
    .select({ name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, e.agent.orgId));
  if (recipients.length === 0 || !org) return;
  const [look] = await db.select({ appearance: agents.appearance }).from(agents).where(eq(agents.id, e.agent.id));
  const month = new Date().toISOString().slice(0, 7);
  const mode = await modeStamp(db, e.agent.orgId);
  const groups = emailsByLocale(
    recipients.map((r) => ({ email: r.email, locale: emailLocale(r.locale) })),
    `budget:${e.agent.id}:${month}:${e.level}`,
  );
  for (const group of groups) {
    await queueEmail(db, {
      orgId: e.agent.orgId,
      key: group.key,
      to: group.to,
      template: {
        kind: "budget",
        locale: group.locale,
        level: e.level,
        agentName: e.agent.name,
        agentColor: look?.appearance?.color,
        orgName: org.name,
        percent: budgetPercent(e.spentNanoUsd, e.budgetNanoUsd),
        url: `${publicUrl.replace(/\/$/, "")}/org/${e.agent.orgId}/agents/${e.agent.id}?tab=settings&sec=budget`,
        ...mode,
      },
    });
  }
}

/**
 * The workspace's own Cloud computer's disk passed a line (`notifyComputerDiskFull`): the same people hear it by email,
 * in their languages, once a line a day. Its size and what is in use come from its last report; the Cloud's bigger
 * disk at the last line. A paired computer is its owner's to clear and no plan grows it: the inbox and push only.
 */
export async function queueDiskFullEmail(
  db: Database,
  publicUrl: string,
  e: {
    machine: { id: string; orgId: string; name: string; kind: string };
    userIds: string[];
    level: "warning" | "last";
    diskUse: number;
    diskFreeGb?: number;
    diskGb?: number;
  },
) {
  const size = e.diskGb ?? (e.diskFreeGb !== undefined && e.diskUse < 1 ? e.diskFreeGb / (1 - e.diskUse) : null);
  if (e.machine.kind !== "managed" || e.userIds.length === 0 || !size) return;
  const tenth = (gb: number) => Math.round(gb * 10) / 10;
  const sizeGb = tenth(size);
  const [org] = await db
    .select({ name: organizations.name, bigger: organizations.limitBiggerDisk })
    .from(organizations)
    .where(eq(organizations.id, e.machine.orgId));
  const recipients = await db
    .select({ email: users.email, locale: users.locale })
    .from(users)
    .where(inArray(users.id, e.userIds));
  if (!org || recipients.length === 0) return;
  const day = new Date().toISOString().slice(0, 10);
  const groups = emailsByLocale(
    recipients.map((r) => ({ email: r.email, locale: emailLocale(r.locale) })),
    `disk:${e.machine.id}:${e.level}:${day}`,
  );
  for (const group of groups) {
    await queueEmail(db, {
      orgId: e.machine.orgId,
      key: group.key,
      to: group.to,
      template: {
        kind: "disk_full",
        locale: group.locale,
        level: e.level,
        computerName: e.machine.name,
        orgName: org.name,
        usedGb: tenth(e.diskFreeGb === undefined ? size * e.diskUse : Math.max(0, size - e.diskFreeGb)),
        sizeGb,
        ...(org.bigger ? { biggerGb: org.bigger.gb } : {}),
        url: `${publicUrl.replace(/\/$/, "")}/org/${e.machine.orgId}/settings/storage`,
      },
    });
  }
}

/**
 * Job `agent.plan_opened` (`planOpened`): the plan-owner email, in their language, through `email.send`. Nothing
 * when the agent, its owner or the person who changed it is gone, or its owner's plan no longer thinks for it.
 */
export async function queuePlanOpenedEmail(
  db: Database,
  publicUrl: string,
  orgId: string,
  jobId: string,
  payload: Record<string, unknown>,
) {
  const { agentId, actorId } = payload as { agentId: string; actorId: string };
  const from = payload.from as { mode: PlanAudience["mode"]; userIds: string[]; roleIds: string[] };
  const to = payload.to as typeof from;
  const [row] = await db
    .select({
      orgId: agents.orgId,
      name: agents.name,
      builtin: agents.builtin,
      ownerUserId: agents.ownerUserId,
      brain: agents.brain,
      brainAccountId: agents.brainAccountId,
      brainAccountLentBy: agents.brainAccountLentBy,
      machineId: agents.machineId,
      planForOthers: agents.planForOthers,
    })
    .from(agents)
    .where(and(eq(agents.orgId, orgId), eq(agents.id, agentId)));
  // The team's right hand: its plan's owner and computer (ADR 0137 §1); nothing once the switch is off again.
  const { thinkingAgent, isRightHand } = await import("./right-hand");
  if (row && isRightHand(row) && !row.planForOthers) return;
  const agent = row ? { ...(await thinkingAgent(db, row)), accountId: row.brainAccountId } : undefined;
  if (!agent?.ownerUserId || !isComputerBrain(agent.brain) || !agent.machineId) return;
  // A plan someone else gave it (ADR 0059 §3): that plan's owner hears it, not the agent's.
  const lentFrom =
    row?.brainAccountLentBy && agent.accountId
      ? (
          await db
            .select({ ownerId: schema.machineAccounts.createdBy })
            .from(schema.machineAccounts)
            .where(and(eq(schema.machineAccounts.orgId, orgId), eq(schema.machineAccounts.id, agent.accountId)))
        )[0]?.ownerId
      : undefined;
  const ownerId = lentFrom ?? agent.ownerUserId;
  // Its owner's plan thinks there, and they are still in the workspace: not OpenCode's free tier on a computer nobody
  // connected (ADR 0132), nor a plan that no longer thinks for it.
  const { planIsOwners } = await import("./brains/select");
  const signIn = agent.accountId ? { id: agent.accountId } : undefined;
  if (!(await planIsOwners(db, { orgId, ownerUserId: ownerId }, agent.machineId, signIn))) return;
  const userIds = [...new Set([ownerId, actorId, ...from.userIds, ...to.userIds])];
  const roleIds = [...new Set([...from.roleIds, ...to.roleIds])];
  const [people, roles, [org], [account]] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, locale: users.locale })
      .from(users)
      .where(inArray(users.id, userIds)),
    roleIds.length
      ? db
          .select({ id: schema.orgRoles.id, name: schema.orgRoles.name })
          .from(schema.orgRoles)
          .where(and(eq(schema.orgRoles.orgId, orgId), inArray(schema.orgRoles.id, roleIds)))
      : Promise.resolve([]),
    db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, orgId)),
    agent.accountId
      ? db
          .select({ provider: schema.machineAccounts.provider })
          .from(schema.machineAccounts)
          .where(eq(schema.machineAccounts.id, agent.accountId))
      : Promise.resolve([]),
  ]);
  const owner = people.find((p) => p.id === ownerId);
  const actor = people.find((p) => p.id === actorId);
  if (!owner || !actor || !org) return;
  const name = new Map([...people, ...roles].map((x) => [x.id, x.name]));
  const audience = (a: typeof from): PlanAudience => ({
    mode: a.mode,
    names: [...a.roleIds, ...a.userIds.filter((id) => id !== ownerId)].flatMap((id) => name.get(id) ?? []),
  });
  await queueEmail(db, {
    orgId,
    key: `plan-opened:${jobId}`,
    to: [owner.email],
    template: {
      kind: "plan_opened",
      locale: emailLocale(owner.locale),
      orgName: org.name,
      byName: actor.name,
      agentName: agent.name,
      plan: planName(agent.brain, account?.provider ?? undefined),
      was: audience(from),
      now: audience(to),
      url: `${publicUrl.replace(/\/$/, "")}/org/${orgId}/agents/${agentId}?tab=settings&sec=audience`,
      ...(await modeStamp(db, orgId)),
    },
  });
}

/**
 * Job `account.opened` (`ACCOUNT_OPENED_JOB`): the account owner's email, in their language, through `email.send`.
 * Nothing when the account, its owner or the person who changed it is gone, or the change was undone since.
 */
export async function queueAccountOpenedEmail(
  db: Database,
  publicUrl: string,
  orgId: string,
  jobId: string,
  payload: Record<string, unknown>,
) {
  const { accountId, actorId } = payload as { accountId: string; actorId: string };
  const right = payload.right === "use" ? "use" : "reply";
  const from = payload.from as { mode: AccountAudienceMode; userIds: string[]; roleIds: string[] };
  const to = payload.to as typeof from;
  const [account] = await db
    .select({
      ...accountNameColumns,
      mode: right === "use" ? schema.machineAccounts.useMode : schema.machineAccounts.replyMode,
    })
    .from(schema.machineAccounts)
    .where(and(eq(schema.machineAccounts.orgId, orgId), eq(schema.machineAccounts.id, accountId)));
  if (!account?.ownerId || account.mode !== to.mode) return;
  const userIds = [...new Set([account.ownerId, actorId, ...from.userIds, ...to.userIds])];
  const roleIds = [...new Set([...from.roleIds, ...to.roleIds])];
  const [people, roles, [org]] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, locale: users.locale })
      .from(users)
      .where(inArray(users.id, userIds)),
    roleIds.length
      ? db
          .select({ id: schema.orgRoles.id, name: schema.orgRoles.name })
          .from(schema.orgRoles)
          .where(and(eq(schema.orgRoles.orgId, orgId), inArray(schema.orgRoles.id, roleIds)))
      : Promise.resolve([]),
    db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, orgId)),
  ]);
  const owner = people.find((p) => p.id === account.ownerId);
  const actor = people.find((p) => p.id === actorId);
  if (!owner || !actor || !org) return;
  const name = new Map([...people, ...roles].map((x) => [x.id, x.name]));
  const names = (a: typeof from): AccountAudienceNames => ({
    mode: a.mode,
    names: [...a.roleIds, ...a.userIds].flatMap((id) => name.get(id) ?? []),
  });
  await queueEmail(db, {
    orgId,
    key: `account-opened:${jobId}`,
    to: [owner.email],
    template: {
      kind: "account_opened",
      locale: emailLocale(owner.locale),
      orgName: org.name,
      byName: actor.name,
      account: accountDisplayName(account, owner.id),
      plan: planName(account.kind as BrainKind, account.provider ?? undefined),
      right,
      was: names(from),
      now: names(to),
      url: `${publicUrl.replace(/\/$/, "")}/org/${orgId}/settings/usage?tab=accounts`,
      ...(await modeStamp(db, orgId)),
    },
  });
}

/** The requests an approvals email lists; it counts the rest. */
const DIGEST_SHOWN = 10;

/**
 * Worker: approvals pending longer than `afterHours` get one digest email per
 * person told about them (`notifiedIds`: the agent's owner, else the admins), and are marked so nobody is
 * emailed twice about the same request. Who turned that email off in this workspace (`waitingEmail`) gets none.
 */
export async function queueApprovalDigests(db: Database, publicUrl: string, afterHours: number, now = new Date()) {
  const due = await db
    .select()
    .from(approvals)
    .where(
      and(
        eq(approvals.status, "pending"),
        // Another system (ADR 0273) reminds of its own.
        eq(approvals.outside, false),
        isNull(approvals.remindedAt),
        lt(approvals.createdAt, new Date(now.getTime() - afterHours * 3600_000)),
      ),
    )
    .limit(500);
  if (due.length === 0) return 0;
  const agentRows = await db
    .select({ id: agents.id, name: agents.name, appearance: agents.appearance })
    .from(agents)
    .where(inArray(agents.id, [...new Set(due.map((a) => a.agentId))]));
  const agentOf = new Map(agentRows.map((a) => [a.id, a]));
  // A request made in a confidential thread (ADR 0190) is counted and never quoted: its title is the agent's words.
  const sealed = await confidentialRoots(db, [...new Set(due.map((a) => a.threadRootId))]);
  let queued = 0;
  for (const orgId of new Set(due.map((a) => a.orgId))) {
    const mine = due.filter((a) => a.orgId === orgId);
    const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, orgId));
    const mode = await modeStamp(db, orgId);
    const byUser = new Map<string, typeof mine>();
    for (const a of mine) for (const u of await notifiedIds(db, a)) byUser.set(u, [...(byUser.get(u) ?? []), a]);
    const people = new Map(
      (byUser.size
        ? await db
            .select({
              id: users.id,
              email: users.email,
              locale: users.locale,
              prefs: schema.organizationMembers.noticePrefs,
            })
            .from(users)
            .innerJoin(
              schema.organizationMembers,
              and(eq(schema.organizationMembers.orgId, orgId), eq(schema.organizationMembers.userId, users.id)),
            )
            .where(inArray(users.id, [...byUser.keys()]))
        : []
      ).map((u) => [u.id, u]),
    );
    const mails: Parameters<typeof queueEmail>[1][] = [];
    for (const [userId, items] of byUser) {
      const person = people.get(userId);
      if (!person || !noticeCategoryOn(noticePrefsOf(person.prefs), "waitingEmail")) continue;
      const locale = emailLocale(person.locale);
      // Each request as its card says it to this person; one that can't be read as them keeps its stored title.
      const ids = items.slice(0, DIGEST_SHOWN).map((i) => i.id);
      const views = await listApprovals(db, userId, orgId, { ids }).catch(() => []);
      const asked = new Map(views.map((a) => [a.id, approvalTitleIn(locale, a)]));
      mails.push({
        orgId,
        key: `approval-digest:${userId}:${items
          .map((i) => i.id)
          .sort()
          .join(",")
          .slice(0, 200)}`,
        to: [person.email],
        template: {
          kind: "approval_digest",
          locale,
          orgName: org?.name ?? "",
          items: items.map((i) => ({
            agentName: agentOf.get(i.agentId)?.name ?? "",
            agentColor: agentOf.get(i.agentId)?.appearance?.color,
            title: sealed.has(i.threadRootId) ? "" : (asked.get(i.id) ?? i.title),
            ageHours: (now.getTime() - i.createdAt.getTime()) / 3600_000,
          })),
          // One request: the button opens it.
          url: `${publicUrl.replace(/\/$/, "")}/org/${orgId}/approvals${items.length === 1 ? `?open=${items[0]?.id}` : ""}`,
          ...mode,
        },
      });
    }
    await db.transaction(async (tx) => {
      for (const mail of mails) await queueEmail(tx, mail);
      await tx
        .update(approvals)
        .set({ remindedAt: now })
        .where(
          inArray(
            approvals.id,
            mine.map((a) => a.id),
          ),
        );
    });
    queued += mails.length;
  }
  return queued;
}

/** The query parameter an emailed invitation link carries its `invitationMailProof` in (ADR 0090). */
export const INVITATION_MAIL_PARAM = "mail";

/**
 * An invitation's link as its own email carries it (ADR 0090): `url` (the link anyone it's shown to can copy) with the
 * proof that only the message has, so accepting from it confirms the address.
 */
export function invitationMailLink(secret: string, invitationId: string, url: string): string {
  return `${url}?${INVITATION_MAIL_PARAM}=${invitationMailProof(secret, invitationId)}`;
}

/**
 * Invitation email (create, batch and resend). The key changes with each new link.
 * In the invitee's language when they already have an account, else the inviter's. With `secret` (`AGENTES_SECRET`,
 * always there on a server), its link carries the proof that it came by email (`invitationMailLink`); without it, the
 * link alone, which confirms no address.
 */
export async function queueInvitationEmail(
  db: Executor,
  input: {
    orgId: string;
    invitationId: string;
    email: string;
    role: MemberRole;
    url: string;
    inviterId: string;
    secret?: string;
    /** Sent again by hand after the provider stopped mailing the address (`resendInvitation`). */
    unsuppress?: boolean;
  },
) {
  const [invitation] = await db
    .select({
      note: organizationInvitations.note,
      expiresAt: organizationInvitations.expiresAt,
      roleIds: organizationInvitations.roleIds,
      channelIds: organizationInvitations.channelIds,
      agentIds: organizationInvitations.agentIds,
    })
    .from(organizationInvitations)
    .where(eq(organizationInvitations.id, input.invitationId));
  const [inviter] = await db
    .select({ name: users.name, email: users.email, locale: users.locale })
    .from(users)
    .where(eq(users.id, input.inviterId));
  const [invitee] = await db
    .select({ locale: users.locale })
    .from(users)
    .where(eq(users.email, input.email.trim().toLowerCase()));
  const [org] = await db
    .select({ name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, input.orgId));
  await queueEmail(db, {
    orgId: input.orgId,
    // One per sending: the link stays the same when sent again (ADR 0090), its expiry doesn't.
    key: `invite:${input.invitationId}:${invitation?.expiresAt.getTime() ?? input.url.slice(-16)}`,
    to: [input.email],
    unsuppress: input.unsuppress,
    template: {
      kind: "invitation",
      locale: emailLocale(invitee?.locale ?? inviter?.locale),
      orgName: org?.name ?? "",
      inviterName: inviter?.name ?? "",
      inviterEmail: inviter?.email,
      crew: await emailCrew(db, input.orgId, invitation?.agentIds),
      url: input.secret ? invitationMailLink(input.secret, input.invitationId, input.url) : input.url,
      role: input.role,
      note: invitation?.note ?? null,
      ...(invitation ? await invitationGives(db, input.orgId, invitation) : {}),
      ...(await modeStamp(db, input.orgId)),
    },
  });
}

/**
 * What an invitation's email says it gives (ADR 0184), by name, in its own order: its cargos, and the channels and
 * agents still there (#general and the right hand, which everyone has, are never among them).
 */
async function invitationGives(
  db: Executor,
  orgId: string,
  i: { roleIds: string[]; channelIds: string[]; agentIds: string[] },
) {
  const named = <T extends { id: string; name: string }>(order: string[], rows: T[]) =>
    order.flatMap((id) => rows.filter((r) => r.id === id).map((r) => r.name));
  const [roles, rooms, crew] = await Promise.all([
    i.roleIds.length
      ? db
          .select({ id: orgRoles.id, name: orgRoles.name })
          .from(orgRoles)
          .where(and(eq(orgRoles.orgId, orgId), eq(orgRoles.kind, "custom"), inArray(orgRoles.id, i.roleIds)))
      : [],
    i.channelIds.length
      ? db
          .select({ id: channels.id, name: channels.name })
          .from(channels)
          .where(
            and(
              eq(channels.orgId, orgId),
              inArray(channels.id, i.channelIds),
              isNull(channels.archivedAt),
              eq(channels.kind, "channel"),
            ),
          )
      : [],
    i.agentIds.length
      ? db
          .select({ id: agents.id, name: agents.name })
          .from(agents)
          .where(
            and(
              eq(agents.orgId, orgId),
              inArray(agents.id, i.agentIds),
              isNull(agents.archivedAt),
              isNull(agents.builtin),
            ),
          )
      : [],
  ]);
  const out = {
    roles: named(i.roleIds, roles),
    channels: named(i.channelIds, rooms),
    agents: named(i.agentIds, crew),
  };
  return Object.fromEntries(Object.entries(out).filter(([, names]) => names.length > 0));
}
