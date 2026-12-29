export type {
  PackageAgentEdit,
  PackageCard,
  PackageChoices,
  PackageDetails,
  PackageMcp,
  PackagePlugin,
} from "@agenteschat/tokens/agent-package";

import type { PackageCard } from "@agenteschat/tokens/agent-package";
/** Types of the private web-app API (`/api/app/*`, apps/server/src/routes/app). */

import type { CanvasPreview, DocumentPreview, SheetPreview, SlidesPreview } from "@agenteschat/live";
import type { CodeSuggestion } from "../code/types";
import type { ChatPrefs } from "../lib/chat-look";
import type { RoleId } from "../lib/new-agent";
import type { OnboardingStepId } from "../lib/onboarding";
import type { Permission } from "../lib/permissions";
import type { Seat } from "../lib/seat";
import type { AudienceChoice } from "../lib/who-sees";
import type { LiveRef } from "../live/types";

/** Whether a person owns the workspace (ADR 0085); what anyone may do comes from their roles (`OrgRole`). */
export type Role = "owner" | "member";
export type Edition = "selfhost" | "cloud";

export interface Health {
  status: "ok" | "degraded";
  version: string;
  edition: Edition;
}

/**
 * An app's own speed, for its server (`POST /api/app/client-vitals`): what it measured since its last report, all in
 * milliseconds but the heap (bytes) and the counts.
 */
export interface ClientVitalsReport {
  /** The desktop app reports as its system (`macos`, `windows`, `linux`): each one's web view is its own. */
  platform: "ios" | "android" | "web" | "macos" | "windows" | "linux";
  /** From the app's start to its first screen: the launch splash leaving, a page's first paint. */
  coldStartMs?: number;
  /** From the app's start to its first list drawn with rows. */
  firstRowsMs?: number;
  jsLagP95Ms?: number;
  jsLagMaxMs?: number;
  heapBytes?: number;
  /** The desktop app's: the memory of the processes behind its main window's web view. */
  webviewBytes?: number;
  /** Reads (GETs) in the 10 s after the app came back to the front. */
  getsPerReturn?: number;
  reconnects?: number;
  /** Each conversation opened since the last report: from the click or tap to its messages drawn. */
  chatOpenMs?: number[];
  /** The same, for the opens that waited for the server. */
  chatOpenFetchMs?: number[];
  /** Each older page of a conversation read since the last report: asked to landed. */
  historyPageMs?: number[];
  /** Each picture or video in a conversation shown since the last report: its request to its first frame. */
  mediaFirstPaintMs?: number[];
}

/**
 * What a workspace's first screen reads (`GET …/boot`, ADR 0268), each part by the name the server gives it: `channels`
 * is `GET …/channels`, `working` is `GET …/active-runs`, and so on.
 */
export type WorkspaceBootPart =
  | "channels"
  | "dms"
  | "agents"
  | "formerAgents"
  | "members"
  | "roles"
  | "agentStatus"
  | "working"
  | "approvals"
  | "notificationCount"
  | "unreadThreads"
  | "machineOutages"
  | "sidebarView";

/** Each part exactly as its own route answered it: its status and its JSON body (an error's, when it failed). */
export interface WorkspaceBoot {
  parts: Partial<Record<WorkspaceBootPart, { status: number; body: unknown }>>;
}

/** The usage report's switch, for the installation's owner (`GET /api/app/telemetry`). */
export interface ServerTelemetry {
  /** The owner's switch. */
  enabled: boolean;
  /** `TELEMETRY=off` on the server: nothing is sent, whatever the switch says. */
  envOff: boolean;
  /** Exactly what the next report sends (shown as is). */
  report: Record<string, unknown>;
}

/** Where a problem report comes from (`POST /api/app/problem-reports/preview`). */
export type ProblemReportPlace = "browser" | "computer" | "run" | "settings";

export interface ProblemReportPreviewInput {
  orgId: string;
  place: ProblemReportPlace;
  code?: string | null;
  step?: string | null;
  context?: { machineId?: string; agentId?: string; runId?: string };
  timings?: Record<string, number>;
  /** What the screen measured (a card's state, its attempt). */
  facts?: Record<string, string | number | boolean>;
  client?: { web?: string; mobile?: string; browser?: string; locale?: string };
}

/** A problem report, shown in full before it's sent, and why a log may be missing from it. */
export interface ProblemReportPreview {
  report: Record<string, unknown>;
  /** The report as shown and copied. */
  text: string;
  /** `off`: the server sends none (`PROBLEM_REPORT_URL` is empty), only Copy works. */
  send: "on" | "off";
  missing: { computer?: string; runnerLog?: "no_answer" | "old_app"; serverLines?: boolean };
}

export interface ProblemReportSendInput {
  orgId: string;
  report: Record<string, unknown>;
  note?: string | null;
  replyTo?: string | null;
}

/** The installation's Jev key, for its pinned owner on a self-hosted server (`GET /api/app/jev`, ADR 0073). */
export interface JevKey {
  /** `env`: `TYPESAFE_API_KEY`, read-only here. `settings`: added in Settings. Null: none. */
  source: "env" | "settings" | null;
  /** Who the key is from: Jev called and paid through TypeSafe, or through OpenRouter. Null: no key. */
  via: "typesafe" | "openrouter" | null;
  /** The key's last 4 characters (the key itself is never returned). */
  hint: string | null;
  /** What its owner can fix: TypeSafe or OpenRouter refused the key, or its account is out of credit. Else `ok`. */
  state: "off" | "ok" | "invalid" | "no_credit";
  /** Jev's calls this month (UTC), every workspace together. */
  month: { decisions: number; costUsd: number };
}

/** Jev's key to save: one pasted (TypeSafe's or OpenRouter's), or the workspace's own OpenRouter key. */
export type JevKeyInput = string | { orgId: string; credentialId: string };

/**
 * The installation's GIPHY key, for its pinned owner on a server that isn't agentes.chat's own (`GET
 * /api/app/gif-key`, ADR 0091): with it, every workspace has GIFs (`OrgSettings.gifsAvailable`).
 */
export interface GifKey {
  /** `env`: `GIPHY_API_KEY`, read-only here. `settings`: added in Settings. Null: none. */
  source: "env" | "settings" | null;
  /** The key's last 4 characters (the key itself is never returned). */
  hint: string | null;
  /** `invalid`: a saved key this server can't read, or one in `GIPHY_API_KEY` that can't be a key. */
  state: "off" | "ok" | "invalid";
}

/** Who can turn voice into text on this server (ADR 0100). */
export type SpeechProvider = "assemblyai" | "elevenlabs" | "soniox" | "groq" | "openai" | "local" | "deepinfra";

/**
 * The installation's speech engine, for its pinned owner on a server that isn't agentes.chat's own (`GET
 * /api/app/speech-key`, ADR 0100): with one, every workspace has voice messages (`OrgSettings.voiceAvailable`).
 */
export interface SpeechKey {
  /** The one chosen in Settings. Null: none. */
  provider: SpeechProvider | null;
  /** The key's last 4 characters, or the server's address (the key itself is never returned). */
  hint: string | null;
  /** `invalid`: a saved key this server can't read. */
  state: "off" | "ok" | "invalid";
  /** Engines set in the server's environment. */
  envProviders: SpeechProvider[];
}

/** How the speech model on this server's own computer goes (`GET /api/app/speech-local`). */
export type LocalSpeechStatus =
  | { state: "off" }
  | { state: "downloading"; doneBytes: number; totalBytes: number }
  | { state: "starting" }
  | { state: "ready" }
  /** `download`: the network stopped it (Resume goes on from the same byte). `start`: the helper's own words. */
  | { state: "failed"; reason: "download" | "disk" | "start"; detail: string };

/**
 * Speech to text on this server's own computer, for its owner (ADR 0100): `fit` says whether it can run here
 * (`memory`: under 8 GB or one CPU, `disk`: under `needDiskBytes` free, `platform`: no build for it).
 */
export interface LocalSpeech {
  fit: "fits" | "memory" | "disk" | "platform";
  memoryBytes: number;
  freeDiskBytes: number | null;
  needDiskBytes: number;
  sizeBytes: number;
  status: LocalSpeechStatus;
}

/** What `PUT /api/app/speech-key` takes: tried with the provider before it is kept. */
export interface SpeechKeyInput {
  provider: SpeechProvider;
  apiKey?: string;
  /** `local`: the address of a server speaking the OpenAI format. */
  baseUrl?: string;
  model?: string;
}

/**
 * A device that hears pushes (`POST /api/app/push/devices`): the phone app's token (ADR 0035; an iPhone's with its
 * app's id and whether it is a development build, ADR 0178), or this
 * browser's Web Push subscription (ADR 0071: its endpoint and keys, from `PushSubscription.toJSON()`).
 */
export type PushDeviceInput =
  | { platform: "ios" | "android"; token: string; locale: string; appId?: string; sandbox?: boolean }
  | { platform: "web"; endpoint: string; keys: { p256dh: string; auth: string }; locale: string };

/**
 * Where the agents' Live Activity goes on an iPhone (`POST /api/app/push/live-activity`, ADR 0210), per install: the
 * push-to-start token, the running activity's id and token, the app group's widgets directory (the faces' folder),
 * the app's id, whether its tokens are the APNs sandbox's, and its language. Fields left out keep what was there.
 */
export interface LiveActivityInput {
  installId: string;
  pushToStartToken?: string | null;
  activity?: { id: string; token: string } | null;
  widgetsDir: string;
  appId?: string | null;
  sandbox?: boolean;
  /** The phone takes a start on a broadcast channel (iOS 18 or later, ADR 0210 addendum of 2026-12-01). */
  broadcast?: boolean;
  locale?: string;
}

/** What the feedback form sends (`POST /api/app/feedback`): `id` is made by the app, so a retry goes once. */
export interface FeedbackInput {
  id: string;
  text: string;
  /** The workspace the person is in. */
  orgId?: string;
  /** The screen they are on (a path), and the app that sends it. */
  where?: string;
  app?: string;
  /** The thing the feedback is about (a right click's), and what it says, as the form showed it. */
  about?: FeedbackAbout;
  /** What the app knows of where the person is, label and value, as the form listed it. */
  facts?: [string, string][];
  /** Files added with `uploadFeedbackFile`. */
  files?: string[];
}

/**
 * `message.meta.feedbackOffer` (server-made): a report about the app the agent offered on its own, under its reply.
 * Only `forUserId` sees its row and decides it (`decideFeedbackOffer`); `auto`: it went with the reply, because they
 * chose Always send.
 */
export interface FeedbackOffer {
  id: string;
  forUserId: string;
  /** The problem in a few words, as the row's one line. */
  summary: string;
  /** The report, as the email carries it. */
  text: string;
  state: "offered" | "sent" | "dismissed";
  auto?: true;
  decidedAt?: string;
}

export interface FeedbackAbout {
  /** The app's own word for the thing: `message`, `card`, `button`… */
  kind: string;
  /** Its name on screen: an author, a title. */
  label?: string;
  text?: string;
}

/** A picture or a video added to the feedback being written (`POST /api/app/feedback/files`). */
export interface FeedbackFile {
  id: string;
  name: string;
  size: number;
  kind: "image" | "video";
  contentType: string;
}

export interface AuthConfig {
  socialProviders: { google: boolean; github: boolean; apple?: boolean };
  /**
   * The address people open (`PUBLIC_URL`, no trailing slash): links handed out use it, also from a native server's
   * loopback address on the computer that runs it (ADR 0265 §5). Absent: a server too old to say.
   */
  publicUrl?: string;
  signupOpen: boolean;
  firstRun: boolean;
  /** No account yet, and the first one only through the owner link (`/owner#claim=…`; absent: false). */
  ownerClaim?: boolean;
  /** "Esqueci a senha" can send its e-mail. */
  passwordReset?: boolean;
  /** The owner signs in with no password on the computer that runs the server (run here); absent: false. */
  ownerOnItsComputer?: boolean;
  /** Linked on the sign-in screen; the line shows only when both are set. */
  termsUrl?: string | null;
  privacyUrl?: string | null;
  /** Where people write to whoever runs this server (a workspace on hold or suspended); null: not given. */
  supportEmail?: string | null;
  /** The server takes feedback (`POST /api/app/feedback`): the apps show the form; absent: a server too old to. */
  feedback?: boolean;
  /** It goes to the agentes.chat team, not to whoever runs this server: the form says so and takes pictures only. */
  feedbackRelay?: boolean;
  /** The largest file the server takes, in bytes (ADR 0328); absent: a server from before, which takes 256 MB. */
  maxFileBytes?: number;
  /** What a person asked for may go out without a card at the "risky" level (ADR 0338). Absent: no. */
  askedMeansApproved?: boolean;
  /** Every workspace gets a computer of its own (the Cloud); absent: a server too old to say. */
  workspaceComputer?: boolean;
  /** The billing service (ADR 0079): owners and admins open a workspace's plan there; null or absent: no billing. */
  billingUrl?: string | null;
  /** The referral service (ADR 0192): "Affiliates" opens it (`account.referralsLink`); null or absent: none. */
  referralsUrl?: string | null;
  /** One of agentes.chat's own servers (`Instance.cloud`); absent: a self-hosted server too old to say. */
  cloud?: boolean;
  /** The bot check's site key (Cloudflare Turnstile, ADR 0075); null or absent: no check, nothing from Cloudflare. */
  turnstileSiteKey?: string | null;
  /** Where the app reports its own errors (a Sentry-compatible server, ADR 0104); null or absent: nowhere. */
  errorReports?: ErrorReportsConfig | null;
  /** The same for the site inside the desktop app; absent (a server from before it): `errorReports`. */
  desktopErrorReports?: ErrorReportsConfig | null;
  /** The same for the phone app; null or absent (a server from before it): nowhere. */
  mobileErrorReports?: ErrorReportsConfig | null;
  /**
   * A Chatwoot-compatible support chat (`lib/support-chat.ts`): the apps offer Contact us, signed in through
   * `account.supportChatIdentity`. Null or absent: none.
   */
  supportChat?: { url: string; websiteToken: string } | null;
  /**
   * The server collects product analytics (ADR 0274): the app runs its tracker (`@agenteschat/analytics`, through
   * `account.track`) with these cookie names and domain, and shows the person's switch (`User.productAnalytics`). Null
   * or absent: nothing goes, and the app shows neither. Not `productAnalytics`, the name apps from before `asks` read:
   * they track without asking, so for them the server collects nothing.
   */
  analytics?: {
    cookiePrefix: string;
    cookieDomain: string | null;
    /** The law asks first where I am: with nobody signed in, nothing is tracked. */
    asks: boolean;
    /** The web app's extra analytics script (`ANALYTICS_WEB_SCRIPT_URL`). Null or absent: none. */
    scriptUrl?: string | null;
  } | null;
  /** At least one outside surface is bridged (ADRs 0187, 0322); whether I may link each: `surfaces.list().surfaces`. */
  surface?: boolean;
  /** A computer's own install at an address only that computer opens: its invitation links work nowhere else. */
  localOnly?: boolean;
  /**
   * This address is one the server's operator registered (ADR 0194): the pages before sign-in show its look, and sign-in
   * is by email alone. Null or absent on any other address.
   */
  host?: HostLook | null;
}

/** Who I am to the support chat: my id, signed by the server for the chat to trust it. */
export interface SupportChatIdentity {
  identifier: string;
  identifierHash: string;
  name: string;
  /** Absent until the address is confirmed: the chat would merge someone else's earlier contact with that email. */
  email?: string;
}

/**
 * A registered host's look (`AuthConfig.host`): `accent` a `#rrggbb` or null, `logoUrl` on that host or null,
 * `poweredBy` whether its pages end with the powered-by line.
 */
export interface HostLook {
  name: string;
  accent: string | null;
  logoUrl: string | null;
  poweredBy: boolean;
}

export interface ErrorReportsConfig {
  dsn: string;
  environment: string;
  release: string;
}

/** A workspace's use against its limits (ADR 0079, `GET …/limits`), for any member; a null limit: none. */
export interface WorkspaceLimits {
  /**
   * `limit`: the seats paid for. `max`: the most the plan takes with seats added (null: not said), below which
   * `canAddSeats`. `payer`: who pays, the only one who adds seats or changes plans (null: not said); `name` only to
   * anyone else who manages billing, while the payer is in the workspace. All absent from servers older than them.
   */
  members: {
    used: number;
    limit: number | null;
    max?: number | null;
    canAddSeats?: boolean;
    payer?: { you: boolean; name: string | null } | null;
  };
  /** `ownStorage`: new files go to the workspace's own bucket, which no limit counts. */
  storage: { usedBytes: number; limitBytes: number | null; ownStorage: boolean };
  uploads: { usedBytes24h: number; limitBytesPerDay: number | null };
  /** What vendors that bill per call (X) charged this month, against the month's limit, in US$. Absent from older servers. */
  connectors?: { usedUsd: number; limitUsd: number | null };
  /** The computer another plan gives, offered while agents wait for room (`queue.full`); null or absent: none. */
  biggerComputer?: { cpus: number; memoryGb: number } | null;
  /** The disk another plan gives, in GB, offered once the computer's disk is almost full; null or absent: none. */
  biggerDisk?: { gb: number } | null;
}

/** Where in the app a billing link is opened from: the billing service opens on what it came for (ADR 0079). */
export type BillingFrom =
  | "settings"
  | "hold"
  | "onboarding"
  | "new_workspace"
  | "invite_full"
  | "upload_full"
  | "storage"
  | "surface"
  | "computer_full"
  | "disk_full";

export type SignInProvider = "google" | "github" | "apple";

/** How an e-mail signs in: the sign-in screen asks for the e-mail first (`account.signInOptions`). */
export interface SignInOptions {
  account: boolean;
  /** The account has a password. */
  password: boolean;
  /** Social sign-ins linked to the account. */
  providers: SignInProvider[];
  /** No account, and this e-mail may create one. */
  canSignUp: boolean;
  /** The page's early-access link is for this address, and it expired. */
  accessExpired?: true;
  /**
   * With the bot check on: what the next step for this address (the password, the new account, the reset link) sends
   * in place of a token, so the person passes the check once (`withHumanCheck`'s `pass`).
   */
  pass?: string;
}

/** `GET /api/instance`: what the phone and desktop apps check before using a server. Public, nothing secret. */
export interface Instance {
  /** Always "agentes.chat". */
  name: string;
  version: string;
  /** The app API contract the server speaks, and the oldest one it still serves. */
  api: number;
  minApi: number;
  /** The server's own address (`PUBLIC_URL`), the only one its realtime accepts. */
  url: string;
  /** Where to get the server's source code (AGPL-3.0 section 13; absent: an older server). */
  sourceUrl?: string;
  signIn: { email: boolean; google: boolean; github: boolean; apple: boolean };
  signup: "open" | "invite";
  /** No account yet, and the first one only through the owner link the setup printed (absent: false). */
  ownerClaim?: boolean;
  /** One of agentes.chat's own servers: `/terms` and `/privacy` are agentes.chat Cloud's (absent: an older server). */
  cloud?: boolean;
}

/** "Open on another device": a sign-in for another device of the person's, single use, a few minutes long. */
export interface PhoneSignIn {
  token: string;
  /** The same sign-in to type on the other device (`ABCD-EFGH`); absent from servers older than it. */
  code?: string;
  /** The server's own address (`PUBLIC_URL`). */
  server: string;
  /** Seconds it lasts from the answer: counted on the device's clock, which may disagree with the server's. */
  expiresIn: number;
}

/** A sender on the outside chat surface linked to my account (ADR 0187). */
export interface SurfaceLink {
  id: string;
  status: "pending" | "active";
  /** What the surface shows of the sender (a number, a handle): shown in full, never trusted. */
  display: string | null;
  /** The sender's own name on the surface. Untrusted. */
  profileName: string | null;
  /** The sender's picture on the surface (`https://`), loaded with no referrer. Null or absent: initials. */
  avatarUrl?: string | null;
  /** The workspace it answers in; null when that workspace is gone. */
  orgId: string | null;
  orgName: string | null;
  createdAt: string;
  confirmedAt: string | null;
  /** Pending only: when it stops counting. */
  expiresAt: string | null;
  /**
   * Pending only: asked for from the surface with my email address, not by a code I made. Confirming takes the two
   * digits the chat there shows, in one try. Absent on a server from before it.
   */
  asked?: boolean;
  /**
   * The same sender is linked to another account too, never said which: confirming adds mine beside it, and unlinking
   * ends only mine. Absent on a server from before it.
   */
  shared?: boolean;
  /** The unread nudge on the surface (ADR 0234), the person's own. */
  nudge: SurfaceNudge;
}

/** When the surface reminds the person of what waits unread: on, after how many hours, never in the quiet hours. */
export interface SurfaceNudge {
  on: boolean;
  afterHours: number;
  /** Whole hours of the day in the person's time zone; equal: no quiet hours. */
  quietFrom: number;
  quietTo: number;
}

/** How Lodi knows me in an outside Google Meet (`GET /me/meeting-google`). */
export interface MeetingGoogle {
  /** False: this server can't connect one, so nothing of it is shown. */
  available: boolean;
  /** I sign in with Google: that account is known already. */
  signsIn: boolean;
  /** The account I connected for meetings; null: none. */
  email: string | null;
  /** Whether to offer it beside a Google Meet. */
  offer: boolean;
}

/**
 * `GET /me/surface-links`: `allowed`, never `AuthConfig.surface`, decides whether the apps offer linking. The top-level
 * fields are the chat surface's; `surfaces` lists every one (ADR 0322), absent on an older server
 * (`surfacesOf` in lib/surface-links reads both).
 */
export interface SurfaceLinks {
  surfaces?: {
    id: string;
    name: string;
    /** Where the assistant's answers to what I send there are read: on the surface, or here alone. */
    reply: "chat" | "app";
    allowed: boolean;
    links: SurfaceLink[];
    workspaces: { orgId: string; name: string }[];
  }[];
  /** Null when this server bridges no chat surface. */
  surface: { name: string } | null;
  allowed: boolean;
  /** Active first, then pending. */
  links: SurfaceLink[];
  /**
   * With an active link: the workspaces it can answer in, mine whose assistant may talk to me. An older server names
   * none.
   */
  workspaces?: { orgId: string; name: string }[];
}

/** A code to type on the surface, 10 minutes, once. */
export interface SurfaceLinkCode {
  /** As shown: `KQ7M-3XPF`. */
  code: string;
  /** Opens the surface with the code typed. */
  openUrl: string;
  expiresAt: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  image: string | null;
  /** Signs in with a password (false: only Google or Apple, or the desktop app that runs the server). */
  hasPassword?: boolean;
  /** Opened the link that confirms the email address. */
  emailVerified?: boolean;
  /**
   * On a server that sends email, an address never confirmed: `required` while in no workspace (the apps show only
   * "check your inbox", and none can be made), `reminder` once in one (a line asks for it). Null or absent: nothing.
   */
  emailConfirmation?: "required" | "reminder" | null;
  /**
   * The installation's owner on the desktop app's own server: a sign-in in the last 10 minutes through Continue on this
   * Mac is their proof before a deletion (absent from an older server: false).
   */
  confirmsOnThisMac?: boolean;
  /**
   * A new workspace would be made for them (false on agentes.chat Cloud while sign-up is by invitation, unless early
   * access allowed them; `org.create_refused` and `org.create_unpaid` can still refuse it).
   */
  canCreateWorkspace?: boolean;
  /** They deleted this account: the apps show only its waiting screen. `dueAt` is null once the date passed. */
  deletion?: { dueAt: string | null; requestedAt: string | null };
  /**
   * The last confirmation or reset email to their address could never be delivered (`EmailUndelivered`); null or
   * absent: nothing says so.
   */
  emailUndelivered?: EmailUndelivered | null;
  /** The app's language for emails, pushes and every device (ADR 0122); null before any app said one. */
  locale?: string | null;
  /** The language follows each device's own (Automático) until the person picks one. */
  localeAuto?: boolean;
  /** Their own area, asked once during the onboarding (`WORK_AREAS`), or `skipped`; null until asked. */
  workArea?: string | null;
  /**
   * The server sends product analytics about them where it has it (`AuthConfig.analytics`): what they
   * chose, else on, but off where the law asks first. Absent (a server from before it): on.
   */
  productAnalytics?: boolean;
  /** They didn't choose yet and the law asks first where they are: the onboarding asks. */
  productAnalyticsAsk?: boolean;
}

/** ADR 0056 §8: `hold` pauses the agents, `suspended` closes the workspace. */
export type StandingState = "active" | "hold" | "suspended";

/** What a member is told of the workspace's standing: `reason` only when the people who run the server show it. */
export interface OrgStanding {
  state: StandingState;
  reason: string | null;
  /** agentes.chat Cloud: a reason reads with how to contest it, and `review` as the automatic hold's line. */
  cloud?: boolean;
}

export interface OrgSummary {
  id: string;
  name: string;
  role: Role;
  /**
   * Everything the person may do here, resolved by the server from their roles (ADR 0085): read it with `can`
   * (lib/permissions). Absent: nothing past reading.
   */
  permissions?: string[];
  /** Their highest role's position (0 the top), null with none: they manage the roles and people below it. */
  rank?: number | null;
  /** The workspace logo (`/api/app/org-logos/…`, `#ink=light` after a light-ink one); null or absent = the agent mark. */
  logo?: string | null;
  /** The workspace's accent "#rrggbb" (ADR 0193): the apps paint the agent colors from it. Null or absent: the default. */
  accent?: string | null;
  /** From `GET /me`: when it was made. Absent from older servers. */
  createdAt?: string;
  /** From `GET /me`; absent from older servers (active). Changes come as `org.standing` events. */
  standing?: OrgStanding;
  /**
   * From `GET /me`, to its owner only, while they haven't finished setting it up: the apps open its onboarding,
   * which resumes it, instead of the workspace. Absent: finished, not theirs to set up, or an older server.
   */
  onboarding?: OrgOnboarding;
  /** From `GET /me` while an owner's deletion is pending, set at once by `org.deleting`: the workspace is read-only. */
  deletion?: OrgDeletion;
  /** From `GET /me`: I pay for its plan (ADR 0079), so I may move it to another workspace. Absent otherwise. */
  paysPlan?: true;
  /** From `GET /me`: what opens when the app starts here (ADR 0108). Absent from older servers: the home. */
  start?: StartChoice;
  /** From `GET /me`: whether I see what agents did under each reply. Absent (an older server): off. */
  showActivity?: boolean;
  /** How agents talk to me here (ADR 0147): null until I pick (they talk simply); absent from an older server. */
  agentStyle?: AgentStyle | null;
  /** How conversations look to me here: only what I chose (`chatLookOf`); absent from an older server. */
  chatPrefs?: ChatPrefs;
  /**
   * Who the workspace is for (ADR 0159): `team` or `personal`. Read it with `isPersonal` (lib/workspace-mode); absent
   * from an older server, which is a team's.
   */
  mode?: WorkspaceMode;
  /** From `GET /me`: its agents have their own email addresses (ADR 0333). Absent: they have none, so nothing shows. */
  agentMail?: OrgAgentMail;
}

/** The agents' own email in a workspace: what addresses end with, and whether a new agent's starts on. */
export interface OrgAgentMail {
  /** The server's domain for addresses, `agents.example.com`. */
  domain: string;
  /**
   * What a new agent's address ends with: `@acme.agents.example.com`, or the workspace's own domain while its agents are
   * on it. Null until its first agent has an address.
   */
  suffix: string | null;
  newAgents: boolean;
  /** The workspace may put its agents' addresses on a domain of its own (`emailDomain`); false: don't offer it. */
  ownDomain: boolean;
}

/** Who a workspace is for (ADR 0159): the server's `WORKSPACE_MODES`. */
export const WORKSPACE_MODES = ["team", "personal"] as const;
export type WorkspaceMode = (typeof WORKSPACE_MODES)[number];

/** How agents talk to a person (ADR 0147): the server's `AGENT_STYLES`. */
export const AGENT_STYLES = ["simple", "technical"] as const;
export type AgentStyle = (typeof AGENT_STYLES)[number];

/** What opens when the app starts in a workspace (ADR 0108): the app's home, where the person was, or a channel. */
export type StartPage = "home" | "last" | "channel";

export interface StartChoice {
  page: StartPage;
  /** With `channel`, else null. */
  channelId: string | null;
}

/** A workspace being deleted. Any owner restores it until `dueAt`. */
export interface OrgDeletion {
  /** When it goes for good; null once that date passed, while it is only being deleted. */
  dueAt: string | null;
  requestedAt: string | null;
  /** Who deleted it; null once their account is gone. */
  requestedBy: { id: string; name: string } | null;
}

/** What proves it's me before deleting (ADR 0088 §2): the code emailed to me, or my password where no email goes. */
export interface DeletionProofInput {
  code?: string;
  password?: string;
}

/** `GET /account/deletion`: what deleting my account would close, leave and remove. */
export interface AccountDeletionPlan {
  /**
   * Only I am in them: they close now and are deleted for good 7 days later. One being deleted already keeps its date
   * (`deletion.dueAt`, null once it passed).
   */
  closes: {
    id: string;
    name: string;
    /** What it holds, unless it's being deleted already. Absent from older servers. */
    agents?: number;
    messages?: number;
    deletion?: { dueAt: string | null };
  }[];
  /** Others are in them: I leave. */
  leaves: { id: string; name: string; role: Role }[];
  /** I'm their only owner, others are in them and they aren't being deleted: the account can't go yet (`sole_owner`). */
  /** `onlyOutside`: everyone else is an outside collaborator (ADR 0191); optional, an older server doesn't say. */
  soleOwner: { id: string; name: string; onlyOutside?: boolean }[];
  /** Computers I connected in the workspaces I leave, not in system mode: removed with the account. */
  computers: { orgId: string; id: string; name: string }[];
  /** Keys, connections and mailboxes I added to the workspaces I leave: the workspace's, so they stay. */
  staysBehind: { orgId: string; kind: "key" | "connection" | "mailbox"; name: string }[];
  /** I set up this server: its own settings will have no owner here, only in its environment (ADR 0073). */
  serverOwner: boolean;
}

/** Where a workspace's onboarding stands. */
export interface OrgOnboarding {
  /** The furthest step reached: where it resumes. */
  step: OnboardingStepId;
  /** #general, where the onboarding puts the agents and posts the first message. */
  generalChannelId: string;
}

/** An email invitation that waits for the signed-in person's confirmed address: `token` opens its page. */
export interface WaitingInvitation {
  orgId: string;
  orgName: string;
  token: string;
}

export interface Me {
  user: User;
  organizations: OrgSummary[];
  /** Newest first; absent when none waits or the address isn't confirmed. */
  invitations?: WaitingInvitation[];
}

/**
 * An account signed in on this browser (`GET /device-accounts`, ADR 0183): the person, their workspaces and each
 * one's unread count. `current`: the one the browser is on now.
 */
export interface DeviceAccount {
  current: boolean;
  user: { id: string; name: string; email: string; image: string | null };
  organizations: OrgSummary[];
  unread: { orgId: string; unread: number; waiting: number }[];
}

export interface Organization extends OrgSummary {
  context?: string;
}

/** What removing a member (or leaving) does (`GET …/members/{userId}/removal`). */
export interface RemovalPreview {
  /** Who answers for their agents from then on: whoever removes them, or the longest-standing other owner. */
  heir: { userId: string; name: string } | null;
  /** The agents they answer for. */
  agents: { id: string; name: string }[];
  /** Agents that think with a plan they signed in (or on their computer): they lose it. */
  losePlan: { id: string; name: string }[];
  /** The computers they connected here: removed. */
  computers: { id: string; name: string }[];
  /** Their routines still on: paused. */
  routines: number;
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  /** The photo uploaded here (`PUT …/me/avatar`); wins over `image`. */
  avatarUrl?: string | null;
  role: Role;
  /** Their roles (`OrgRole` ids), not `everyone`. */
  roleIds?: string[];
  joinedAt: string;
  /**
   * Who the person works for, when they come from outside the workspace (ADR 0191): shown beside their name, and they
   * never count toward its limit of people. Null (absent on a server from before it) for everyone else.
   */
  outsideOf?: string | null;
  /** `@ana`: unique in the organization; mentions resolve by it. */
  handle: string;
  /** IANA zone (the organization's if the person didn't pick one). */
  timezone: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  /** Roles they get on accepting. */
  roleIds?: string[];
  expiresAt: string;
}

/** One of a workspace's roles (ADR 0085, `GET …/roles`). */
export interface OrgRole {
  id: string;
  /** `everyone`: the base every member holds ("Todos"), always last. */
  kind: "custom" | "everyone";
  name: string;
  /** A `ROLE_ICONS` icon name. */
  icon: string;
  /** One of the agents' colors (not sky): the role's mark is drawn in it. */
  color: string;
  /** 0 the highest. */
  position: number;
  /** Its keys; `administrator` grants every other one. */
  permissions: string[];
  mentionable: boolean;
  hoist: boolean;
  people: number;
  /** Whether you may change it (you manage roles and it is below your own). */
  editable: boolean;
  /** Whether you may give it to people: it is below your own. */
  givable: boolean;
  /**
   * The channels it opens that you see: those limited to it (ADR 0125); for `everyone`, every public channel.
   * Older servers leave the reach out.
   */
  channelIds?: string[];
  /** Channels limited to it that you don't see: counted, never named. */
  hiddenChannels?: number;
  /** The agents it lets people talk to: those whose audience lists it; for `everyone`, those that answer everyone. */
  agentIds?: string[];
}

/** A permission area: its "use" keys and every key (its "manage" level). */
export interface PermissionArea {
  id: string;
  use: string[];
  keys: string[];
}

export interface OrgRoles {
  roles: OrgRole[];
  areas: PermissionArea[];
  colors: string[];
  icons: string[];
}

export interface RoleInput {
  name: string;
  icon?: string;
  color?: string;
  permissions?: string[];
  mentionable?: boolean;
  hoist?: boolean;
  /** Duplicar: a role below yours whose keys you hold; what's left out comes from it, and the copy joins its channels and agents. */
  copyFrom?: string;
}

/**
 * Who holds one permission row (`PUT …/permissions/{row}`): `everyone`'s level and each listed role's; every other
 * role the sender may change goes to 0. A level is 0 or 1, or a step of the agents' computers (0 to 4).
 */
export interface RowHolders {
  everyone: number;
  roles: { id: string; level: number }[];
}

/** A mailbox an agent would lose when someone gets a role (`…/roles/{roleId}/members/preview`). */
export interface RoleMailLoss extends ForeignMailbox {
  agentId: string;
  agentName: string;
}

export interface InvitationPreview {
  orgName: string;
  /** Empty for an org-wide invite link. */
  email: string;
  role: Role;
  kind?: "email" | "link";
  /** Who invited (their name), when known. */
  invitedBy?: string | null;
  /**
   * Who the workspace is for (ADR 0159): a personal one's page speaks of the person who invited, not of a team or of
   * its name. Absent from an older server and on one that no longer works: a team's words.
   */
  mode?: WorkspaceMode;
  /**
   * The workspace's logo, served for this invitation or link only (absent without one, or while it is paused or
   * being deleted).
   */
  logo?: string;
  /**
   * The organization's first agents ("Theo, Ada, Lia e Atlas já trabalham lá"), an email invitation's own first
   * (ADR 0184).
   */
  agents?: { id: string; name: string; appearance: { color: string; eyes: string; accessory: string } | null }[];
  /** An email invitation: how many of `agents`, from the first, it starts the person with ("Max vai trabalhar com você"). */
  yours?: number;
  /** An email invitation: the cargos it gives (ADR 0184); empty, a member. Absent from an older server. */
  roles?: { name: string; color: string; icon: string }[];
  /** How many more agents work there than `agents` names ("… e mais 2 já trabalham lá"). */
  moreAgents?: number;
  /**
   * A link turned off, expired, or whose workspace is paused, or an invitation to a workspace paused or being
   * deleted: nobody can ask or join with it (ADR 0068).
   */
  closed?: true;
  /** A link opened signed in: where that person stands (on a link that no longer works, only a member's). */
  you?: JoinStatus;
  /** An email invitation: until when it works. */
  expiresAt?: string;
  /** An email invitation: how its address signs in, so the page asks only what is missing (ADR 0090). */
  account?: { exists: boolean; password: boolean; providers: ("google" | "github" | "apple")[] };
  /**
   * An email invitation to a workspace with no seat left, said before anyone makes an account (ADR 0090); a link that
   * took all the people it may, said before anyone asks (ADR 0184).
   */
  full?: true;
}

/** An email invitation that no longer opens (ADR 0090): accepted, or expired and who to ask. */
export type InvitationState =
  | { state: "accepted"; orgId: string; orgName: string; at: string }
  | { state: "expired"; orgName: string; invitedBy: string | null; at: string };

/** A signed-in person and a workspace's invitation link: in or not, and their latest request with its answer. */
export interface JoinStatus {
  member: boolean;
  /** Only when they are a member. */
  orgId?: string;
  email: string;
  request: { status: "pending" | "approved" | "denied"; reason: string | null } | null;
  /** Approved with an email invitation that still waits: its token, which this account accepts as it is. */
  invitation?: string;
}

/** `invites.ask`: asking is all a link does; the admins answer. `emailed`: this server sends email. */
export interface AskToJoinResult {
  status: "pending";
  email: string;
  emailed: boolean;
  /** Asked with a `password` (ADR 0090): what this page keeps to sign in once approved (`invites.claim`). */
  key?: string;
}

/**
 * Where the request a page made stands (ADR 0090): waiting, in (once: `signIn` for the one-time sign-in), invited
 * (once: an address that already had an account, the invitation's `token` and its email's `mail` proof), denied,
 * or closed (run out, turned off, or joined another way).
 */
export type JoinClaim =
  | { status: "pending" }
  | { status: "in"; orgId: string; signIn: string }
  | { status: "invited"; token: string; mail: string }
  | { status: "denied"; reason: string | null }
  | { status: "closed" };

/** A suggestion a member made that still waits for the admins (ADR 0090). */
export interface MySuggestion {
  id: string;
  email: string;
  note: string | null;
  createdAt: string;
}

/**
 * A code emailed to `email` (ADR 0072's `invites.sendCode`, ADR 0088's deletion codes); another can go after `resendIn`
 * seconds.
 */
export interface CodeSent {
  email: string;
  resendIn: number;
}

/**
 * Where a new address for my account stands (`account.changeEmail`): a link went to it (`sent`), it changed at once on
 * a server that sends no email (`changed`), or a code went to my current address first (`code`, as `CodeSent`).
 */
export type EmailChange = { status: "sent" | "changed"; email: string } | ({ status: "code" } & CodeSent);

/** A workspace's invitation link people can still ask with (admins). */
export interface InviteLink {
  id: string;
  /** Null for a link made before links could be shown again: it can only be turned off. */
  url: string | null;
  expiresAt: string;
  /** "Não expira" (ADR 0184): `expiresAt` is a date far away. */
  neverExpires?: true;
  createdAt: string;
  /** Who made it (their name). */
  createdBy: string | null;
  createdByUserId?: string | null;
  /** Requests made through it, still waiting. */
  waiting: number;
  /** The workspace's own link, made with no choices (ADR 0184). Absent from an older server: it is. */
  plain?: boolean;
  /** What an approval starts on (ADR 0184): its cargos, channels and agents. */
  roleIds?: string[];
  channelIds?: string[];
  agentIds?: string[];
  /** The people it takes; null: no limit. */
  maxUses?: number | null;
  /** People approved through it so far. */
  uses?: number;
}

/** What a link gives and how long it works (ADR 0184); an omitted part stays as it is. */
export interface InviteLinkChoices {
  roleIds?: string[];
  channelIds?: string[];
  agentIds?: string[];
  /** 1, 5, 10, 25, 50 or 100; null: no limit. */
  maxUses?: number | null;
  expiresIn?: InviteLinkTtl;
}

export type InviteLinkTtl = "30m" | "1h" | "1d" | "7d" | "30d" | "never";

/** A link as made or changed: its address and what it gives. */
export interface InviteLinkMade {
  id: string;
  url: string;
  expiresAt: string;
  neverExpires?: true;
  roleIds?: string[];
  channelIds?: string[];
  agentIds?: string[];
  maxUses?: number | null;
}

/** A link as changed: `url` is null for one made before links could be shown again. */
export type InviteLinkChanged = Omit<InviteLinkMade, "url"> & { url: string | null };

/** Someone who asked to join through a link, waiting for an admin (ADR 0068). */
export interface JoinRequest {
  id: string;
  name: string;
  email: string;
  /** Their words: shown here only, never in an email or a push. */
  note: string | null;
  /**
   * A code proved the address, or a confirmed account with it asked (ADR 0072). False only on a server without
   * email, or for a request typed before codes: approving can't add anyone at once then.
   */
  verified: boolean;
  /** The member who suggested this person (their name, ADR 0090): it came through no link. */
  suggestedBy?: string | null;
  /**
   * Who the person works for, on a request the server's operator filed for an outside collaborator (ADR 0191):
   * approving lets them in at once, even into a full workspace.
   */
  outsideOf?: string | null;
  /**
   * The link it came through (ADR 0184): who made it, and the cargos, channels and agents an approval starts on.
   * `full`: it took all its people, so approving is refused (`join.link_full_approval`) until its maximum grows.
   */
  link?: {
    id: string;
    createdBy: string | null;
    roleIds: string[];
    channelIds: string[];
    agentIds: string[];
    full: boolean;
  } | null;
  createdAt: string;
  /** Closes unanswered after this. */
  expiresAt: string;
}

/** An approval: in at once, or an invitation to the address (`emailed: false`: hand them `url` yourself). */
export type JoinApproval = { outcome: "joined" } | { outcome: "invited"; url: string; emailed: boolean };

export interface Credential {
  id: string;
  /** "anthropic", "openai", …, "custom" (a workspace's own endpoint). */
  provider: string;
  label: string;
  keyHint: string;
  /** Last characters of the Anthropic workspace the key is scoped to, if set. */
  workspaceIdHint?: string | null;
  /** `custom` (ADR 0146): the endpoint's address, API and models. */
  endpoint?: { style: EndpointStyle; baseURL: string; models: EndpointModel[] };
  /** The agents that think with it, in a list of keys: what removing it would change. */
  usedBy?: { id: string; name: string }[];
  /** On a key just saved: `ok` a real call passed, `unchecked` the provider didn't say. */
  check?: "ok" | "unchecked";
  /** On a key just saved: the workspace already had it, so that key was updated instead of adding a copy. */
  reused?: boolean;
  /** In a list of keys: how many other saved keys are this same key ("Remover cópias" folds them into it). */
  copies?: number;
  /** In a list of keys: the key this one is a copy of, the row shown for both. */
  copyOf?: string;
  createdAt: string;
  revokedAt: string | null;
}

/** The API a workspace's own endpoint speaks: OpenAI's Chat Completions or Anthropic's Messages. */
export type EndpointStyle = "openai" | "anthropic";

/** Per million tokens, in US dollars. A cache price left out is the input's. */
export interface EndpointPrices {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

/** The last test call of a model: it called a tool, answered without one, or failed. */
export type EndpointCheckResult = "ok" | "no_tools" | "failed";

export interface EndpointModel {
  id: string;
  label?: string;
  /** Absent: unpriced (its calls cost 0, so no budget limits them). */
  prices?: EndpointPrices;
  check?: EndpointCheckResult;
  /** Tools' pictures go to it. Absent: as the endpoint's list says (none: they don't). */
  images?: boolean;
}

export interface EndpointCheck {
  model: string;
  check: EndpointCheckResult;
  /** The server's words, when it failed. */
  error?: string;
}

/** Who can talk to an agent: everyone, some people, or only its owner. */
export type AudienceMode = "everyone" | "people" | "owner";

/** "Quem pode editar" (ADR 0085, addendum of 2026-11-17): who edits an agent besides its owner and who manages it. */
export interface AgentEditors {
  userIds: string[];
  roleIds: string[];
}

export interface AgentAudience {
  mode: AudienceMode;
  /** For `people` (the owner can always talk to it). */
  userIds: string[];
  /** For `people`: whoever holds one of these roles at the time (not `everyone`). Older servers leave it out. */
  roleIds?: string[];
  /** Other agents may consult it for people outside the audience (it answers them only). Absent = on. */
  consultable?: boolean;
}

/** A mailbox someone else gave the agent, which a wider audience takes from it (only its owner gives it again). */
export interface ForeignMailbox {
  accountId: string;
  address: string;
  ownerUserId: string | null;
  ownerName: string | null;
}

export interface Agent {
  id: string;
  name: string;
  handle: string;
  /** Handles it had before a rename: mentions still reach it by them, and no one else may take them. */
  previousHandles?: string[];
  role: string;
  instructions: string;
  model: string;
  ownerUserId: string | null;
  /** A role that answers for it instead of a person (ADR 0085, addendum of 2026-11-21); absent from older servers. */
  ownerRoleId?: string | null;
  hasCredential: boolean;
  /** Admins only: its own monthly budget; null = the workspace default. Absent for members. */
  monthlyBudgetUsd?: number | null;
  /** This month's spend over its budget, in % (agent list). */
  budgetUsedPercent?: number;
  createdAt: string;
  /** Expected from the backend; absent = everyone. */
  audience?: AgentAudience;
  audienceMode?: AudienceMode;
  /** Whether I can talk to it (absent = yes). */
  canTalk?: boolean;
  /** Whether I answer for it: its owner, or holding the role that owns it (absent: an older server, read `ownerUserId`). */
  owns?: boolean;
  /**
   * Whether I manage it (ADR 0085, addendum of 2026-11-17): "Editar qualquer agente" where it reaches (owners and
   * administrators every agent, anyone else the agents whose audience takes them and the ones with no owner).
   * Everything about it, its apps, budget and owner included. Absent = no.
   */
  canManage?: boolean;
  /** Whether I edit how it works: its instructions, role, skills and routines (its owner, who manages it, `editors`). */
  canEdit?: boolean;
  /** Whether I set up its routines: who edits it, and "Criar rotinas" where it reaches. */
  canManageRoutines?: boolean;
  /** "Quem pode editar": who edits it besides its owner and who manages it (empty for who doesn't see its details). */
  editors?: AgentEditors;
  /**
   * Whether I see how it works (its owner, who manages agents, whoever it answers); absent = yes (an older server).
   * Without it `instructions` is empty and its tools, memory, usage and activity are refused: only its public card.
   */
  seesDetails?: boolean;
  /**
   * A teammate's private agent I see through "Editar agentes": listed on Equipe with a lock, its page its facts and
   * this month's usage, never how it works, nothing to change. Absent = no (an older server).
   */
  factsOnly?: boolean;
  /**
   * Whether my lists and pickers name it; absent = yes (an older server). False for a private agent (it answers only its
   * owner) to anyone but its owner, administrators and who its "Quem pode editar" names: its messages and its public
   * card still show.
   */
  listed?: boolean;
  /** Its own email address (ADR 0333). Absent: agents have none here, or this one's is still on the way. */
  email?: { address: string; state: AgentEmailState };
  /** Its look (color, eyes, accessory), from the backend's allow-list. */
  appearance?: AgentLookInput;
  /** Who thinks for it (ADR 0032): the brain, a computer brain's model label, its computer (owner and admins). */
  brain?: AgentBrainLine;
  /** A built-in agent the product ships (ADR 0137): `right_hand`, the team's right hand. Null or absent for the others. */
  builtin?: "right_hand" | null;
  /** Responde a (ADR 0148 addendum): the agent it reports to; null or absent = its owner, else its setor's lead. */
  reportsToAgentId?: string | null;
  /** No longer in the team (ADR 0082): only its name, role and look, from `FormerAgent`. */
  former?: "archived" | "deleted";
  /**
   * It may send a sticker or a GIF (ADR 0091): when someone asks for one, and after a light reply as often as the
   * workspace allows. Absent: on (the default).
   */
  mediaReplies?: boolean;
  /** Its autonomy brakes (ADR 0131); absent from an older server (the defaults). */
  brakes?: AgentBrakes;
  /** How much it asks before acting (ADR 0173); absent from an older server (`risky`). */
  approvalsLevel?: ApprovalsLevel;
  /** Whether that level is its own choice; false: it follows the workspace's. Absent from an older server. */
  approvalsLevelOwn?: boolean;
  /**
   * Its setup checklist at the top of its chat (ADR 0155 §2): the ready-made role it started from and the steps a
   * person confirmed. Null or absent: an agent made before it (none shows).
   */
  setup?: AgentSetupChecklist | null;
  /** Calls (ADR 0297): its voice (null until it gets one in its first call) and how much its face reacts. */
  voiceId?: string | null;
  callLook?: "calm" | "natural" | "expressive";
  /** How fast it speaks in calls; absent from an older server (normal). */
  callPace?: "slower" | "normal" | "faster";
  /** The room its camera shows in calls (`CAMERA_SCENES`): the one in use, its default when nobody chose one. */
  cameraScene?: string | null;
  /**
   * In a call, it sits in one office with the other agents of the call's channel or its team whose rooms are offices
   * too. Absent from an older server: on.
   */
  shareOffice?: boolean;
}

/**
 * A step of a new agent's setup checklist (ADR 0155 §2), in `SETUP_STEPS`' order, or of the right hand's first run
 * (§6: `about`, `team`, `ai`, `apps`, `people`, in `FIRST_RUN_STEPS`' order). Both in lib/setup-checklist.
 */
export type SetupStep = AgentSetupStep | "about" | "team" | "people";
/** A new agent's own steps (ADR 0155 §2). */
export type AgentSetupStep = "ai" | "apps" | "where" | "who" | "how";

/** A new agent's setup checklist (ADR 0155 §2). */
export interface AgentSetupChecklist {
  /** The ready-made role it started from (a `RoleId`, "support"); null: from scratch or made elsewhere. */
  role: string | null;
  /** The steps a person confirmed (chose in its dialog, or skipped). */
  done: SetupStep[];
  /** How it introduced itself on its card, in its own voice (ADR 0164): its first message says it. */
  hello?: string;
  /** The personal starter it began as ("clara", ADR 0159 §3): its first tasks. */
  starter?: string;
  /** The apps it was made to use (catalog connector ids) at their levels (ADR 0164): its checklist suggests them. */
  apps?: Record<string, "read" | "write">;
  /** Closed on its page (its ×): the page shows it no more, whatever is left; its chat keeps its own. */
  closed?: true;
  /** It finished work once: in use, its checklist shows nowhere, to nobody. */
  used?: true;
}

/** A costly step unrequested work needs a person's go for (ADR 0131 §3). */
export type CostKind = "pr" | "install" | "long";

/**
 * How much an agent asks before acting (ADR 0173): `always` (every write to a connected app), `risky` (what is marked
 * sensitive, the default) or `never` (only merge, deploy, rollback and the like).
 */
export type ApprovalsLevel = "always" | "risky" | "never";

/** What an agent may start that nobody asked for directly, and which agents it may call (ADR 0131). */
export interface AgentBrakes {
  /** Costly work nobody asked for: `ask` proposes it first, `go` does it. */
  costly: "ask" | "go";
  go: CostKind[];
  never: CostKind[];
  maxUnrequested: number;
  maxPrsPerHour: number;
  callAgents: "all" | "some" | "none";
  callAgentIds: string[];
  project: string;
  otherProjects: boolean;
  /** It may ring a person, in a call, when something is urgent. Off: only calls people ask for. */
  callPeople: boolean;
}

/** The brakes an agent has when none were set (`autonomySettings`' defaults on the server). */
export const BRAKES_DEFAULTS: AgentBrakes = {
  costly: "go",
  go: [],
  never: [],
  maxUnrequested: 2,
  maxPrsPerHour: 3,
  callAgents: "all",
  callAgentIds: [],
  project: "",
  otherProjects: false,
  callPeople: true,
};

/** What depends on an agent, for its archive dialog: each group counted, a few names, and who may take over. */
export interface ArchiveImpact {
  routines: { count: number; names: string[] };
  widgets: { count: number; boards: string[] };
  tasks: { count: number; items: { number: number; title: string }[] };
  channels: { count: number; leads: string[]; answers: string[] };
  approvals: { count: number };
  /** Telegram and WhatsApp: `plugin` its id, `account` the bot or number people know. */
  surfaces: { plugin: string; account: string | null }[];
  /** The agents I may hand these to, the suggested one first. */
  successors: string[];
  suggested: string | null;
}

/** Who takes over each group as an agent is archived; null leaves it paused or unassigned. */
export interface ArchiveChoices {
  routines?: string | null;
  tasks?: string | null;
  channels?: string | null;
}

/** What an archive handed over; `routinesKept`: routines the new agent couldn't run, left paused. */
export interface ArchiveHandover {
  routines: number;
  routinesKept: number;
  tasks: number;
  channels: number;
}

/** An agent no longer in the team (archived or deleted): what its messages and reports still show. */
export interface FormerAgent {
  id: string;
  name: string;
  role: string;
  appearance: AgentLookInput | null;
  /** Deleted for good; false: archived (an admin may still delete it). */
  deleted: boolean;
  /**
   * An archived one: whether I manage it (as `Agent.canManage`, ADR 0085 addendum of 2026-11-17), so I bring it back or
   * delete it for good. Absent once deleted, and from an older server.
   */
  canManage?: boolean;
}

/**
 * A named group of the workspace's agents (ADR 0083), shared by everyone in it: the sidebar's sections, shown as a
 * setor (ADR 0148). The list comes in the workspace's order; `agentIds` in the group's. An agent is in one group at
 * most.
 */
export interface AgentGroup {
  id: string;
  name: string;
  agentIds: string[];
  /** One of the roles' colors; absent from an older server (graphite). */
  color?: string;
  /** One of the roles' icons; absent from an older server. */
  icon?: string;
  /** Who leads it: its agents with no owner report to them on the org chart. */
  leadUserId?: string | null;
  /** Who covers for the lead. */
  backupUserId?: string | null;
}

/** What a setor's look and people may change to; null clears a person. */
export interface AgentGroupPatch {
  name?: string;
  index?: number;
  color?: string;
  icon?: string;
  leadUserId?: string | null;
  backupUserId?: string | null;
}

/** An agent on the team screen: what it can do. What it does comes from its instructions (`Agent`). */
export interface TeamAgent {
  id: string;
  name: string;
  handle: string;
  role: string;
  appearance: AgentLookInput | null;
  ownerUserId: string | null;
  /** A role that answers for it instead of a person (absent from an older server). */
  ownerRoleId?: string | null;
  /** Responde a: the agent it reports to (absent from an older server). */
  reportsToAgentId?: string | null;
  /** What it can do, as stable group keys (`drive`, `github`, `calendar`, `custom`…). */
  capabilities: string[];
  /** Working on something right now. */
  busy: boolean;
  /** The channels it is in that I may see, in the sidebar's order; absent from an older server. */
  channelIds?: string[];
  canTalk: boolean;
  /** Whether I see how it works (absent = yes); without it `capabilities` is empty. */
  seesDetails?: boolean;
  /** A teammate's private agent I see by its facts alone (as `Agent.factsOnly`); absent = no. */
  factsOnly?: boolean;
  /** Whether I manage it (as `Agent.canManage`); absent = no. */
  canManage?: boolean;
}

/** Responde a: one agent and the agent it reports to (null: nobody, its owner then). */
export interface AgentLineChange {
  agentId: string;
  reportsToAgentId: string | null;
}

/** One agent asked another (`ask_agent`); the question itself stays private. */
export interface TeamConsultation {
  id: string;
  askerAgentId: string;
  targetAgentId: string;
  status: string;
  createdAt: string;
}

/** The team screen: agents, the people responsible for them, the last day's consultations. */
export interface Team {
  agents: TeamAgent[];
  people: { id: string; name: string; image: string | null }[];
  consultations: TeamConsultation[];
}

/** `Agent.brain`: shown next to its name instead of the API model when a computer thinks. */
export interface AgentBrainLine {
  kind: BrainKind;
  /** A computer brain's model ("Sonnet 5.5"); null for the model brain. */
  model: string | null;
  computer?: string;
  /** A plan account's provider (`zai`, `kimi`…), whose mark replaces the brain's; absent for the CLI's own sign-in. */
  provider?: string | null;
  /** On a plan: the account it thinks with ("Claude Team 2"; a computer's own sign-in by its plan, "Claude Max"). */
  account?: string;
  /** On a plan: that account's limits as last reported; absent: not known yet. */
  usage?: PlanUsage;
  /** Set to Rápida where that applies to what it thinks with; absent: standard speed. */
  speed?: "fast";
  /** An API brain on Automático: the maker its models come from, whose logo shows beside it. */
  maker?: string;
  /**
   * Its plan answers only its owner, and I'm not them: whose plan it is (null: nobody's), and whether I may open it to
   * everyone (the plan's owner or an admin; then `accountId`, for its permissions).
   */
  planOwnerOnly?: { ownerUserId: string | null; canOpen: boolean; accountId?: string };
}

/** `appearance` as stored: the UI only draws known values. */
export interface AgentLookInput {
  color?: string;
  eyes?: string;
  accessory?: string;
}

export interface AgentInput {
  name: string;
  handle: string;
  role?: string;
  instructions?: string;
  model?: string;
  credentialId?: string | null;
  ownerUserId?: string | null;
  /** A role that answers for it instead of a person: naming it clears `ownerUserId`, and a person clears it. */
  ownerRoleId?: string | null;
  monthlyBudgetUsd?: number | null;
  audience?: AgentAudience;
  /** With `audience`: the mailboxes the person agreed it loses; losing another refuses the save (409). */
  mailLossSeen?: string[];
  /**
   * "Quem pode editar" (ADR 0085, addendum of 2026-11-17): the whole lists, empty for only who looks after it. Its
   * owner or who manages it sends it; never on the team's right hand.
   */
  editors?: AgentEditors;
  appearance?: AgentLookInput;
  /** Created from an agent's proposal (its card's message id, ADR 0081): the card is marked created. */
  proposal?: string;
  /**
   * The person chose `audience` on the screen. Without it, who a proposal's card says holds, and the phone app's
   * `everyone` counts as left out (versions that never ask send it by themselves).
   */
  audienceChosen?: boolean;
  /** Its stickers and GIFs after a light reply (ADR 0091); same permission as editing the agent. */
  mediaReplies?: boolean;
  /** The Autonomia it starts with (the last setup's, ADR 0094): only an admin or its own owner sends it. */
  autonomy?: CommandApproval;
  /** Its autonomy brakes (ADR 0131); the fields given change. Same permission as editing the agent. */
  brakes?: Partial<AgentBrakes>;
  /** How much it asks before acting (ADR 0173), as its own choice; null follows the workspace's again. */
  approvalsLevel?: ApprovalsLevel | null;
  /**
   * Creating only: the ready-made role it starts from, for its setup checklist (ADR 0155 §2), and what its card said
   * (ADR 0164): how it introduced itself, the personal starter it began as, the apps it will use at their levels.
   */
  setup?: { role: RoleId | null; hello?: string; starter?: string; apps?: Record<string, "read" | "write"> };
  /** Calls (ADR 0297): the voice the agent speaks with, and how much its face reacts. */
  voiceId?: string;
  callLook?: "calm" | "natural" | "expressive";
  /** How fast it speaks in calls. */
  callPace?: "slower" | "normal" | "faster";
  /** Its camera's room; null: its default room again. */
  cameraScene?: string | null;
  /** Whether it shares an office with teammates in calls. */
  shareOffice?: boolean;
  /** Creating only: whether its own email address starts on (ADR 0333); left out, the workspace's choice. */
  email?: boolean;
}

/** A person's answer to an agent's proposal of costly work nobody asked for (ADR 0131 §3). */
export type CostlyDecision = "go" | "not_now" | "never" | "always";

/**
 * The AI a proposed agent starts with (ADR 0081): an account of the person it was proposed for that thinks for
 * no agent, else the workspace's model (it has a key), else none (connected after it is created).
 */
export type SuggestedAi =
  | {
      kind: "account";
      brain: "claude_code" | "codex" | "cursor" | "opencode" | "grok" | "antigravity" | "devin";
      machineId: string;
      accountId: string;
      label: string;
    }
  | { kind: "model" }
  | { kind: "none" };

/** What an agent proposes, as "Criar agente" takes it. */
export interface AgentDraft {
  name: string;
  handle: string;
  role: string;
  instructions: string;
  appearance: Required<AgentLookInput> | null;
  /** Channels it joins: public ones, and private ones everyone who reads the card is in. */
  channelIds: string[];
  /** Its level on the workspace's connections (the connected apps' ids). */
  access: { connectionId: string; level: "read" | "write" }[];
  /** Mailboxes of the person who asked: only a mailbox's owner gives an agent access to it. */
  mail?: { accountId: string; address: string; level: "read" | "write"; ownerUserId: string }[];
  /** A routine of its own, created with it. */
  routine?: ProposedRoutine | null;
  /** How it introduces itself, in its own voice (ADR 0164): the speech bubble on its card. */
  hello?: string;
  /** Catalog apps its job needs that aren't connected yet (preset ids): its chat asks to connect them. */
  later?: string[];
  /** Its other settings from the start, as a settings card's lines (who talks to it is set as it is made). */
  settings?: Omit<ProposalSettingLine, "from">[];
  /** When it asks a person before acting; absent: the workspace's. */
  approvals?: ApprovalsLevel;
  ai: SuggestedAi;
}

/** The routine a proposal comes with, its schedule read when proposed (`rule`, else `cron`). */
export interface ProposedRoutine {
  name: string;
  prompt: string;
  /** As the agent wrote it. */
  schedule: string;
  rule: ApiRule | null;
  cron: string;
  timezone: string;
  /** English (the agent's); the apps say `rule` in the reader's language. */
  description: string;
  report: RoutineReport;
  access: RoutineAccess;
  /** The channel it reports in, which the agent must be in first (null: the creator's DM; absent on older cards). */
  reportsIn?: string | null;
}

/** What "Criar" on the card gave the agent of its draft (ids); the rest waits for who may give it. */
export interface ProposalApplied {
  channelIds: string[];
  connectionIds: string[];
  mailAccountIds: string[];
  /** The draft's settings it got (`field:channelId|skillId`), and "approvals". */
  settings?: string[];
  /** Who talks to it, as whoever created it chose on the card, over what the draft said. */
  audience?: AgentAudience;
}

/** One agent on the right hand's team card (ADR 0137 §10). */
export interface TeamAgentDraft {
  name: string;
  handle: string;
  role: string;
  line: string;
  instructions: string;
  appearance: Required<AgentLookInput> | null;
  /** The channel it lives in, by name; empty: it lives in its DM with the person (a personal template, ADR 0159). */
  channel: string;
  routines: ProposedRoutine[];
  firstTask: string | null;
}

export interface TeamSkillDraft {
  name: string;
  title: string;
  description: string;
  body: string;
  /** Handles of the team's agents that get it. */
  agents: string[];
}

export interface TeamPlan {
  lead: string;
  agents: TeamAgentDraft[];
  /** Channel names the team creates. */
  newChannels: string[];
  skills: TeamSkillDraft[];
  /** The right hand's own weekly check. */
  weekly: ProposedRoutine | null;
  approvals: string;
  /** People named as working there, invited after. */
  invite: string[];
  /** The connected apps each agent gets as it is made, by name; absent on older cards. */
  apps?: string[];
  /** Who talks to its agents; absent: only whoever creates them. */
  audience?: AgentAudience;
  template?: string;
}

/** The right hand's team card (`meta.actionCard`): several agents created in one click ("Criar o time"). */
export interface TeamProposalCard {
  kind: "team_proposal";
  forUserId: string | null;
  params: TeamPlan;
  state: "pending" | "creating" | "created" | "denied" | "superseded" | "undone";
  decidedByUserId: string | null;
  decidedAt: string | null;
  expiresAt: string;
  created?: {
    agentIds: string[];
    channelIds: string[];
    routineIds: string[];
    skillIds: string[];
    skipped: ("skills" | "weekly")[];
    noAi: string[];
  };
  /** The last try failed at `step`, creating nothing: `reason` in English, `status`/`code`/`params` to translate. */
  error?: { step: string; reason: string; status?: number; code?: string; params?: Record<string, unknown> } | null;
  undoneAt?: string;
}

/** A team template by business type ("Ver modelos de time"), in the person's language. */
export interface TeamTemplate {
  id: string;
  name: string;
  sub: string;
  description: string;
  team: TeamPlan;
}

/** An app a first agent needs: `key` names its mark (a connector's brand, a mailbox's provider) when known. */
export interface FirstAgentApp {
  key: string | null;
  label: string;
}

/** The routine of a first agent: `cron` read by the server in the person's time zone, null when it couldn't be. */
export interface FirstAgentRoutine {
  title: string;
  /** As the AI wrote it ("toda segunda às 8:00"). */
  schedule: string;
  prompt: string;
  cron: string | null;
  timezone: string | null;
}

/** One option for the person's first agent, proposed by their own AI like a job opening (ADR 0264). */
export interface FirstAgentOption {
  name: string;
  /** Free when proposed; the server takes a free one again when it is picked. */
  handle: string;
  role: string;
  why: string;
  /** Its responsibilities, 1 to 4. */
  tasks: string[];
  apps: FirstAgentApp[];
  routine: FirstAgentRoutine | null;
  /** What it delivers on its first day, up to 3. */
  today: string[];
  instructions: string;
  /** Picked by the server: a different color for each option. */
  appearance: Required<AgentLookInput>;
}

/** The person's newest first-agent proposal (`GET …/first-agents`): sent through `propose_first_agents` or pasted. */
export interface FirstAgents {
  id: string;
  /** What the AI said the workspace (or the person) does. */
  about: string | null;
  source: "mcp" | "paste";
  /** 1 to 3, the task that takes the most time first. */
  options: FirstAgentOption[];
  /** The option picked, from when the pick starts. */
  picked: number | null;
  /** The agent made from it, once made. */
  agentId: string | null;
  createdAt: string;
}

/** What an AI with no connector answers, pasted (`POST …/first-agents`): the shape `propose_first_agents` takes. */
export interface FirstAgentsInput {
  about?: string;
  options: {
    name: string;
    handle?: string;
    role: string;
    why: string;
    tasks: string[];
    apps?: string[];
    routine?: { title: string; schedule: string; prompt: string; cron?: string };
    today?: string[];
    instructions?: string;
  }[];
}

/** The agent an option became (`POST …/first-agents/{id}/pick`): its channel in a team's workspace, else my DM. */
export interface FirstAgentPicked {
  agentId: string;
  handle: string;
  channelId: string;
}

/**
 * An agent of one of the onboarding's areas, or of "Outro" (`POST …/first-agents/start`, ADR 0264 addendum): made with
 * no routine (connecting an app brings it, ADR 0242); its first delivery is kept.
 */
export interface FirstAgentStartInput {
  /** The onboarding's area (`support`, `life`, `custom`), up to 40 characters. */
  area: string;
  /** 1 to 60 characters. */
  name: string;
  /** Up to 80 characters. */
  role?: string;
  /** Up to 4000 characters. */
  instructions?: string;
  appearance?: Required<AgentLookInput> | null;
  /** What it delivers first when it has no routine of mine, up to 500 characters. */
  task?: string;
  /** Catalog ids of the apps its job needs, up to 8: its checklist asks for those not connected yet. */
  apps?: string[];
  /** My first agent made a moment ago that this one takes the place of: archived while its delivery hasn't fired. */
  replace?: string | null;
}

/**
 * An agent I brought from another app on the onboarding's work step, as my first agent (`POST …/first-agents/adopt`,
 * ADR 0264 addendum): its first delivery kept, in the place of the one made a moment ago (`replace`, archived).
 */
export interface FirstAgentAdoptInput {
  agentId: string;
  replace?: string | null;
  /** The export's other agents, when it had more than this one: kept for the agent's checklist (ADR 0264 addendum). */
  rest?: FirstAgentRest | null;
}

/**
 * The other agents of the import that made my first agent on the onboarding (`GET …/first-agents/rest`, ADR 0264
 * addendum of 2026-11-29): the app they came from, their names and the export as the import read it, which my first
 * agent's checklist opens the import with.
 */
export interface FirstAgentRest {
  app: string;
  names: string[];
  bundle: MigrationBundle;
}

/**
 * My first delivery here (`GET …/first-delivery`, ADR 0264 addendum): what the agent I set up on the onboarding does
 * for me first, in my DM with it, once I left the agent's step (`keepDelivery` arms it), the workspace has its plan and
 * the agent its AI. Its reply carries `meta.firstDelivery` (`{ summary }`).
 */
export interface FirstDeliveryRow {
  agentId: string;
  /** The onboarding's area; null for an agent brought from another app. */
  area: string | null;
  task: string;
  /** When I left the agent's step: it fires only once armed. */
  armedAt: string | null;
  /** When it went out; null while it waits to be armed, for the plan or the AI. */
  firedAt: string | null;
  /** The run it woke in my DM with the agent, once fired. */
  runId: string | null;
  /** The other agents its import left for later: my first agent's checklist brings them. */
  rest: Pick<FirstAgentRest, "app" | "names"> | null;
}

/** `meta.replyChips` of a right hand's question: answers to tap, each sent as the person's own message. */
export interface ReplyChips {
  choices: string[];
  multiple: boolean;
  step: number;
  of: number;
}

/** An agent's proposal of a new agent (`meta.actionCard` of its card, ADR 0081). A person creates it or says no. */
export interface AgentProposalCard {
  kind: "agent_proposal";
  /** The right hand looked at it for the person it is for (ADR 0139 §2). */
  delegate?: CardDelegate | null;
  /** The person behind the run that proposed it. */
  forUserId: string | null;
  /** `firstTask`: what "Criar e testar" puts in the composer of the clicker's DM with the new agent (ADR 0137). */
  params: { draft: AgentDraft; why: string; firstTask?: string };
  /** `creating`: a person is creating it right now; `superseded`: a newer card for the same handle took its place. */
  state: "pending" | "creating" | "created" | "denied" | "superseded";
  /** When the person it is for, who can't create agents, sent it to whoever may ("Pedir a um admin"). */
  askedAt?: string;
  agentId: string | null;
  decidedByUserId: string | null;
  decidedAt: string | null;
  /** Past it, a pending one is expired. */
  expiresAt: string;
  /** Created in one click: what it got. Absent when it was created from the review. */
  applied?: ProposalApplied;
  /** The routine made with it. */
  routineId?: string | null;
}

/** What a person decided on a proposal: all that `agent.proposal.updated` carries of its card. */
export type AgentProposalDecision = Pick<
  AgentProposalCard,
  "state" | "agentId" | "decidedByUserId" | "decidedAt" | "applied" | "routineId" | "askedAt"
>;

/** `POST …/agents/{agentId}/duplicate`. `left`: what the copy goes without (`ai`: it thinks through the API). */
export interface AgentCopy {
  agent: Agent;
  left: ("group" | "reports_to" | "mailbox" | "database" | "computer" | "ai")[];
}

/** `GET …/agent-proposals/{messageId}`: the card, where it is and what the viewer may do. */
export interface AgentProposal extends AgentProposalCard {
  messageId: string;
  channelId: string;
  threadId: string | null;
  proposedByAgentId: string;
  expired: boolean;
  canDecide: boolean;
}

export interface Model {
  id: string;
  label: string;
  provider: string;
  /** Its context window in tokens: which context limits are worth offering with it. */
  contextWindow?: number;
  /** Levels the endpoint lists. An empty list means the model takes no effort. */
  efforts?: BrainEffort[];
  inputUsdPerMTok: number;
  outputUsdPerMTok: number;
  /** The workspace can use it (has a key for the provider). Expected from the backend; derived until then. */
  available?: boolean;
  /**
   * `false`: offered only to a workspace with its provider's key (OpenRouter's long list, Command Code's).
   * `true`: a long list's good pick, greyed without a key. Absent: a catalog model.
   */
  pick?: boolean;
  /** The size Automático uses it for on its provider's key, by default. */
  tier?: ModelTier;
  /** A workspace endpoint's model (ADR 0146): whose credential, under what name. */
  endpoint?: { credentialId: string; name: string };
  /** No prices known: its calls cost 0, so a budget can't count money for it. */
  unpriced?: boolean;
  /** Listed by the workspace's own key before agentes.chat has its prices: priced at its family's dearest rates. */
  estimated?: boolean;
  /** With `estimated`, on the list of every workspace: the keys (credential ids) that list it. */
  listedBy?: string[];
}

export interface AgentUsage {
  agentId: string;
  handle: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface Channel {
  id: string;
  name: string;
  topic: string;
  visibility: "public" | "private";
  /** Private and limited to these roles (departments, ADR 0125): their people see it and may join. Empty or absent: public or invite only. */
  audienceRoleIds?: string[];
  isMember: boolean;
  /** Listed only because I'm an administrator (ADR 0151): off the sidebar until I open or join it. */
  seenAsAdmin?: boolean;
  createdAt: string;
  /** Who created it: may change it and its members, like admins. */
  createdByUserId?: string | null;
  /** Its sector (ADR 0240); null or absent: under Canais, in none. */
  groupId?: string | null;
  /** Order inside its sector (or among the channels in none), from 0. */
  position?: number;
  /** Agents asked in its main timeline answer in the thread under that message (ADR 0214). Regular channels only. */
  replyInThreads?: boolean;
  /** The agent responsible for the channel, one of its member agents; null or absent: none. */
  leadAgentId?: string | null;
  /**
   * Channel list only (`chat.channels`): messages since you last read it
   * (since you joined, if never), not yours; a thread reply counts only in a
   * thread you follow. At most 100 (show "99+"); 0 when not a member.
   */
  unreadCount?: number;
  /**
   * Channel list only: of `unreadCount`, the messages for you: they mention you, or reply in a thread you follow
   * (counted even while muted). The red count.
   */
  mentionCount?: number;
  /** Channel list only: where the unread starts (when you last read it, or joined); null when not a member. */
  lastReadAt?: string | null;
  /** Channel list only: you muted it, so it never looks unread. */
  muted?: boolean;
  /** Channel list only: the latest top-level message; null when empty or not a member. */
  lastMessage?: ChannelLastMessage | null;
  /**
   * Channel list only: what I may do here with its exceptions (ADR 0134): send messages, wake its agents, manage it.
   * Absent (an older server): the workspace's keys decide.
   */
  can?: { post: boolean; callAgents: boolean; manage: boolean };
  /**
   * Channel list only: its first agents, in the order they joined (at most 4), and how many it has. A personal
   * workspace's group conversation shows them as its face (ADR 0159, amendment of 2026-11-26).
   */
  agentIds?: string[];
  agentCount?: number;
  /**
   * Channel list only: its first people other than me, in the order they joined (at most 4), and how many there are.
   * The phone shows them after its agents as the channel's face (ADR 0159, amendment of 2026-11-29).
   */
  personIds?: string[];
  personCount?: number;
  /** A voice channel (ADR 0297): people and agents talk in its call, its chat beside it. */
  voice?: boolean;
}

/** A key a channel may change for a role or a person (ADR 0134). */
export type ChannelKey = "post" | "talk_to_agents" | "manage_channels";
export const CHANNEL_KEYS: readonly ChannelKey[] = ["post", "talk_to_agents", "manage_channels"];

/** One exception of a channel: for a role (`everyone`, "Todos", too) or a person. */
export interface ChannelOverride {
  target: { type: "role" | "person"; id: string };
  allow: ChannelKey[];
  deny: ChannelKey[];
}

/** Who may join a channel, on creating it or changing it later. */
export interface ChannelInput {
  topic?: string;
  visibility?: "public" | "private";
  /** Private only: limits it to people holding one of these roles (ADR 0125); empty: invite only. */
  audienceRoleIds?: string[];
  /** Agents asked in its main timeline answer in the thread under that message (ADR 0214). */
  replyInThreads?: boolean;
  /** The agent responsible for the channel, one of its member agents; null: none. */
  leadAgentId?: string | null;
}

/** A `#channel` link's card (`chat.card`): what the channel is and who is in it. */
/** A pasted message link's pill (`GET …/messages/{id}/card`): where the message is and who wrote it, never its text. */
export interface MessageCard {
  id: string;
  channelId: string;
  /** The thread a reply is in; null for any other message. A file's or a task's conversation: always its thread. */
  threadId: string | null;
  kind: "channel" | "dm" | "file" | "task";
  /** The channel's name, who else is in the DM, or the file's or task's title. */
  name: string;
  author: string;
}

/** An archived channel the viewer may bring back (`GET …/archived-channels`). */
export interface ArchivedChannel {
  id: string;
  name: string;
  topic: string;
  visibility: "public" | "private";
  archivedAt: string;
}

/**
 * What an internal id written in a text names (`chat.idRef`), as its pill shows it: a file, a task, or a message (a
 * run's id: its reply; a background work's: its card). Only what the viewer may see; anything else is a 404 and the
 * text stays as written.
 */
export type IdRef =
  | {
      kind: "file";
      id: string;
      title: string;
      artifactKind: string;
      fileName: string | null;
      contentType: string | null;
    }
  | { kind: "task"; id: string; number: number; title: string }
  | { kind: "message"; message: MessageCard };

export interface ChannelCard {
  id: string;
  name: string;
  topic: string;
  visibility: "public" | "private";
  /** As on `Channel`. */
  audienceRoleIds?: string[];
  isMember: boolean;
  archived: boolean;
  /** People in it. */
  people: number;
  /** Agents in it. */
  agents: number;
}

/** A channel's latest top-level message, for the conversation list. */
export interface ChannelLastMessage {
  id: string;
  authorType: "person" | "agent";
  authorId: string | null;
  /** Null when the author was deleted. */
  authorName: string | null;
  /** Plain text, at most 140 characters. */
  preview: string;
  /** A body the server wrote: show it in the reader's language (`previewBody`). Null for a plain message. */
  meta?: PreviewMeta | null;
  /** It was a GIF or a sticker (ADR 0091): with no text, `previewBody` says which. */
  mediaKind?: MediaKind | null;
  createdAt: string;
}

/**
 * A last-message preview's `meta` (channels, DMs, threads): the keys the chat reads to show a body the
 * server wrote in the reader's language (`bodyCode` + `bodyParams`, a cut-off run's notes, memory lines).
 */
export type PreviewMeta = Record<string, unknown>;

export type AuthorType = "person" | "agent";

export interface ChannelMember {
  type: AuthorType;
  id: string;
}

export interface Message {
  id: string;
  channelId: string;
  threadId: string | null;
  /** `app`: an integration app (ADR 0251); `appAuthor(meta)` reads its name, color and sender. */
  author: { type: AuthorType | "app"; id: string | null };
  body: string;
  mentionedAgentIds: string[];
  agentRunId: string | null;
  /** Attachments, e.g. `{ approvalId }` on an approval card. */
  meta?: Record<string, unknown>;
  /** Echo of the id the client sent, to reconcile an optimistic message (expected from the backend). */
  clientId?: string | null;
  /** Agent receipts on a person's message (expected from the backend). */
  receipts?: MessageReceipts;
  /** Reaction counts (expected from the backend in the message list; else loaded on hover). */
  reactions?: ReactionCount[];
  /** In lists: true when pinned in its channel (absent: not pinned); live via `message.pinned` / `message.unpinned`. */
  pinned?: boolean;
  /** Agents' messages: what the agent changed with it, as receipts with Undo; live via `message.actions`. */
  actions?: AgentAction[];
  /** A long work's anchor (`meta.longWork`, ADR 0121): its line; live via `agent.work`. */
  longWork?: WorkView;
  /** On a run's last message here: the works it handed over to other agents, each with its line; live via `agent.work`. */
  handedWorks?: WorkView[];
  /**
   * `meta.liveRef` (ADR 0199): the live file the message is about and what its writer had selected in it, shown as a
   * line above it. An older server leaves it in `meta` only: `liveRefOf(message.meta)` reads it there.
   */
  liveRef?: LiveRef;
  /** Client only: an optimistic message waiting for the server, or one that failed to send. */
  local?: "pending" | "failed";
  /** Client only, on a `failed` one the server refused: why (`sendFailureText`). */
  sendFailure?: { status: number; code: string; message: string; params?: Record<string, unknown> };
  createdAt: string;
  /**
   * When its words last changed (its writer edited it: `messageVersions`; a routine's post of the day that was added to),
   * null as posted. Absent: not said.
   */
  editedAt?: string | null;
  /** It was deleted and its thread goes on: it holds its place with no words (`body` says so in English). */
  deleted?: true;
}

/** What a message said (`GET …/messages/{id}/versions`): its words now first, then each earlier one, newest first. */
export interface MessageVersion {
  body: string;
  /** When it came to say this. */
  at: string;
}

/** How an agent's question to another agent (`ask_agent`), or the work it handed it (`tell_agent`), ended. */
export type ConsultationStatus = "answered" | "expired" | "failed";

/**
 * A question to another agent (`ask_agent`), or work handed to one (`note`, `tell_agent`). Absent from servers
 * before notes were tracked: a question.
 */
export type ConsultationKind = "question" | "note";

/**
 * How a question or a hand-off closed (packages/engine/src/consultations.ts `ConsultationCloseReason`): `delivered`, a
 * note that needed no answer; `run_failed` and `stopped` come with the run's own `failure`; `never_started` and
 * `waited_*` (its computer, its plan or budget, its AI, its own long work): no run of it ever got going.
 */
export type ConsultationCloseReason =
  | "delivered"
  | "no_reply"
  | "run_failed"
  | "stopped"
  | "chain_stopped"
  | "never_started"
  | "waited_computer"
  | "waited_plan"
  | "waited_ai"
  | "waited_work";

/** `message.meta.consulted` on the asking agent's reply: one entry per agent it asked. */
export interface MessageConsultation {
  agentId: string;
  consultationId: string;
  /** A `consult_reply` notice of work handed off carries `note`. */
  kind?: ConsultationKind;
  status: ConsultationStatus;
  question: string;
  /** Only when answered. */
  answer: string | null;
}

/** Which agents saw a person's message, picked it up, and how their runs ended. */
export interface MessageReceipts {
  seenBy: string[];
  pickedBy: string[];
  handled: {
    agentId: string;
    runId?: string;
    status: RunStatus | "waiting_input" | "canceled";
    /** `no_ai`: it couldn't answer, it has no AI connected. */
    reason?: string;
    /** `failed` for another reason: why, as a run's error is worded (`runErrorText`). */
    errorCode?: string;
    errorParams?: Record<string, string>;
    /** `waiting_input` because its AI isn't answering (its provider down, or its computer refusing while online): it retries by itself. */
    outage?: true;
    /** `waiting_input` for its computer: in line for room (`queued`) or for it to come back (`away`). */
    computer?: "queued" | "away" | "line" | "offline" | "reconnecting";
    /** `waiting_input` on its plan's limit or its budget: it answers when that renews. */
    usage?: "plan" | "budget";
    /** It ended without answering: passed and posted nothing, or canceled before it started. */
    passed?: true;
  }[];
  /** Agents it mentions that won't answer (they don't reply to this person). */
  blocked?: string[];
  /** Agents it only references as part of the request to another agent: no run, by design. */
  referenced?: string[];
  /** Nobody was asked: the organization has no AI connected. */
  noAi?: boolean;
  /** With `noAi`: it came in on a billing hold, to be answered after the plan. */
  kept?: boolean;
  /** Nobody was asked: the workspace used up its platform AI for the month, so only @mentions start agents. */
  platformCap?: boolean;
  /** Who picked the agents for it (ADR 0074); absent on a decision from before. */
  decidedBy?: DecidedBy;
  /** No step could read it and no rule fit: only a mention reaches an agent. */
  reason?: "mention_needed";
}

/**
 * Which step picked the agents for a message nobody mentioned (ADR 0074): Jev, the organization's small model
 * (its catalog id and provider), the author's own plan (`ownerId`: the author), or a rule.
 */
export type DecidedBy =
  | { step: "jev" }
  | { step: "model"; model: string; provider: string }
  | { step: "plan"; brand: "claude" | "chatgpt"; ownerId: string }
  | { step: "rule"; rule: "reply" | "only_agent" | "follow_up" | "default" | "alone" };

/**
 * Who picks the agents for a message nobody mentioned (`ai-status`, ADR 0074): `by` for the workspace, `mine` for
 * the person asking (a plan picks only for its owner's own messages). `off`: only mentions. `model`: the small
 * model while it picks. `noSmallModel`: with `rules`, the default key's provider, which has none (Kimi).
 */
export interface AiRouting {
  by: "jev" | "model" | "plans" | "rules" | "off";
  mine: "jev" | "model" | "plan" | "rules" | "off";
  model: string | null;
  noSmallModel: string | null;
}

/**
 * What checks an agent's reply at the end of its turn (`ai-status`): Jev, the small model (`model`), a plan where
 * neither is set up (`plan`: the viewer's own, null for the plan each agent thinks with), or nothing (`off`).
 */
export interface AiChecks {
  by: "jev" | "model" | "plan" | "off";
  model: string | null;
  plan: "claude" | "chatgpt" | null;
}

/** What a person who met "no AI" asked for (Jev): a Connect dialog step; `any` and `task` open its first step. */
export type ConnectIntent = "claude" | "chatgpt" | "api_key" | "any" | "task";

/** `GET …/ai-status` (ADR 0061): whether each agent has an AI to think with, and whether the organization has any. */
export interface AiStatus {
  /** An agent that isn't archived is ready, or waits for its computer. */
  any: boolean;
  /** Who picks the agents (absent from an older server). */
  routing?: AiRouting;
  /** What checks replies (absent from an older server, null with the router off). */
  checks?: AiChecks | null;
  /** The organization has a key of its own, or the server's own Claude key. */
  apiKey?: boolean;
  /** Memory reflects on finished conversations: there is a summary model it can call (absent from an older server). */
  reflection?: boolean;
  /**
   * The right hand's widgets waiting for an AI, or stopped for the lack of one, whose build has one now, among those
   * the viewer sees (`widgetAiReady`). Absent from an older server.
   */
  widgetsReady?: string[];
  agents: {
    agentId: string;
    /** `waiting`: its computer is away for now (not "no AI"). */
    state: "ready" | "no_ai" | "waiting";
    reason?:
      | "no_key"
      | "not_signed_in"
      | "no_computer"
      | "cli_missing"
      | "computer_away"
      | "computer_failed"
      | "cli_failed"
      | "plan_limit"
      | "model_limit"
      | "model_region"
      | "model_off"
      | "plan_inactive"
      | "commands_off"
      | "plan_not_shared"
      | "plans_not_yours"
      | "runner_outdated"
      | "plan_tools"
      | "account_on_hold";
    /** Ready on an API key with Automático: the maker of the key it thinks with (`autoMakerOf`). */
    provider?: string;
    /** With `plans_not_yours`: whose the workspace's plans are (each serves only who connected it), and what ("Claude"). */
    owner?: string;
    plan?: string;
    /**
     * Its state for background work (a routine, a widget's build) where that differs from `state`: background work
     * never falls back on the model brain, and the right hand's thinks with the workspace's own AI, nobody's.
     */
    background?: "ready" | "no_ai" | "waiting";
    /**
     * Its own account is signed out: which, on which computer and whose (who signs it in again). `via`: the account
     * its runs go on with meanwhile, by which it is `ready`; none when it is pinned to its account or no other can.
     */
    signedOut?: AgentSignedOut;
  }[];
}

/** `AiStatus.agents[].signedOut`. */
export interface AgentSignedOut {
  accountId: string;
  label: string;
  machineId: string;
  ownerUserId: string | null;
  via?: string;
  /** Not signed out: its provider put it on hold (`account_on_hold`), with its appeal link when there is one. */
  hold?: { appealUrl?: string };
}

export type RunStatus = "queued" | "running" | "waiting_approval" | "done" | "failed";

/** What became of a person's message that reached a waiting run (`agent.run.wait_message`). */
export type WaitMessageOutcome = "resolved" | "woke" | "held";

/** A run the server still considers active in a channel (`GET …/channels/{id}/active-runs`). */
/** A question an agent asked from a conversation, still out (`GET …/active-runs`): the working line's "asking…". */
export interface OpenConsult {
  /** The asking run (it may have ended: the answer wakes the agent). */
  runId: string;
  agentId: string;
  consultedAgentId: string;
  channelId: string;
  threadId: string;
  /** When the question went out (ISO). */
  since: string;
  /** A question (`ask_agent`) or work handed off (`tell_agent`); older servers send questions only, with none. */
  kind?: ConsultationKind;
}

/**
 * What a consulted agent waits on before it can answer: an approval, or a person's answer or secret (a person);
 * `computer`: its computer coming back (no one to ask); `outage`: its AI provider coming back; `plan`, `budget`: its
 * plan's limit or its budget renewing (absent on an older server); `agents`: its part done, what it handed on to other
 * agents; `queued`: a worker to take its run, or its own long work to end.
 */
export type ConsultationWait = "approval" | "input" | "computer" | "agents" | "outage" | "plan" | "budget" | "queued";

/**
 * A question an agent asked another agent from a conversation, or work it handed one (`GET
 * …/channels/{id}/consultations`): drawn as one row before the reply of the run that asked ("Theo ⇄ Atlas · 2 min"),
 * with where each is and, once closed, the answer (shown only when opened).
 */
export interface RunConsultation {
  id: string;
  kind?: ConsultationKind;
  /** The asking run: its reply (`agentRunId`) shows the list. */
  runId: string;
  agentId: string;
  consultedAgentId: string;
  /** The consulted agent's run: the cards it posts here carry it (`agentRunId`), "ajudando o Theo". */
  consultedRunId: string | null;
  status: "open" | ConsultationStatus;
  /** Open, and the consulted agent waits: on a person, or for its computer to come back. */
  waiting: ConsultationWait | null;
  /** Since when it waits (`waiting`), ISO. Older servers send none. */
  waitingSince?: string | null;
  question: string;
  /** The answer once answered; why it couldn't once failed. */
  answer: string | null;
  /** How it closed; null while open. Older servers send none. */
  closeReason?: ConsultationCloseReason | null;
  /** `run_failed` or `stopped`: the run's error, as a failed run's (`runErrorText`). */
  failure?: { errorCode: string; errorParams?: Record<string, string> } | null;
  /** Open: what the consulted agent posted in the agents' DM so far (ADR 0097). Older servers send none. */
  progress?: { posts: number; latest: string; at: string } | null;
  /**
   * The team's right hand asked, opened alone: whom its run was for (null: nobody behind it) and whose AI it took
   * (`plan` null: an API key). Older servers send none.
   */
  thoughtWith?: { personId: string | null; plan: string | null; planOwnerId: string | null } | null;
  createdAt: string;
  answeredAt: string | null;
  expiresAt: string;
}

/**
 * One question opened beside the conversation that asked it ("Theo ⇄ Iris", `GET …/consultations/{id}`): the
 * question as it went into the agents' DM, the consulted agent's messages there and the cards it posted where the
 * person asked, oldest first. Read only.
 */
export interface ConsultationConversation {
  consultation: RunConsultation;
  messages: Message[];
  /** How many other questions the two agents have from this conversation. Older servers send none. */
  others?: number;
}

export interface ActiveRun {
  runId: string;
  agentId: string;
  channelId: string;
  threadId: string | null;
  status: RunStatus;
  /** The message that started it (the live row goes right after it). */
  triggerMessageId?: string | null;
  startedAt?: string | null;
  /** Last sign of life from the worker. */
  heartbeatAt?: string | null;
  createdAt?: string;
  /**
   * How long the work it is doing now has taken, in milliseconds, as the server counts it (since it last went back
   * to work or last posted, else since it was created). A length, not a time: "thinking for …" counts on from it by
   * this device's clock. Absent on a server from before it.
   */
  workingMs?: number;
  /** Messages sent to it while it works that it hasn't read yet (the others steered into it, it read). */
  pendingMessageIds?: string[];
  /** A routine's run working in the background: it holds no conversation and shows no "trabalhando". */
  background?: boolean;
  /**
   * Asked in the main timeline, it answers in the thread under that message (ADR 0214), as its channel said when it was
   * asked. `threadId` is its conversation's root either way. Absent on a server from before it.
   */
  replyInThread?: boolean;
}

/** A message was deleted (`removeMessage`). `tombstone`: its thread goes on, so this stands in its place. */
export interface MessageDeletedEvent {
  type: "message.deleted";
  channelId: string;
  threadId: string | null;
  messageId: string;
  tombstone?: Message;
}

/** `run.continued`: "Continuar" under the stopped reply `messageId`; `newRunId` picks up where `runId` stopped. */
export interface RunContinuedEvent {
  type: "run.continued";
  channelId: string;
  threadId: string | null;
  agentId?: string;
  runId: string;
  newRunId: string;
  messageId: string;
}

/** Real-time channel events (packages/engine/src/events.ts, docs/adr/0010-realtime.md). */
export type ChannelEvent =
  | RunContinuedEvent
  /** `message` is left out when too big for the server's pub/sub (read it over HTTP); its thread and run still come. */
  | {
      type: "message.created";
      channelId: string;
      messageId: string;
      message?: Message;
      threadId?: string | null;
      agentRunId?: string | null;
      /** With `message` left out: the person who wrote it (null for an agent), so their typing line ends with it. */
      authorUserId?: string | null;
      /**
       * Its run posted it and goes on working (ADR 0112): not that run's end, its working row stays. Absent on a
       * server from before it, whose apps took every message of a run for its end.
       */
      goesOn?: true;
      /**
       * Not a new message: one already there changed in place (a run's line that its provider or its internet is back),
       * or its writer edited it or brought it back, or the answer on a question's card was (`changedMessage`). No answer
       * and no end of its run: only the message redraws.
       */
      changed?: true;
      /**
       * The message its writer changed, for `changeMessage`; `message` is left out then. Absent when it is too big, and
       * for a line a run changed (in `message`).
       */
      changedMessage?: Message;
    }
  /** Someone joined or left, or an agent's way of replying changed (agents carry `autoReply`). */
  | {
      type: "channel.member_added" | "channel.member_removed" | "channel.member_updated";
      channelId: string;
      member: { type: "person" | "agent"; id: string; autoReply?: boolean };
    }
  /** Someone reacted or took it back: the message's reactions now (replace). */
  | { type: "message.reactions"; channelId: string; messageId: string; reactions: ReactionCount[] }
  /** A vote came in or the poll closed (ADR 0113). */
  | { type: "poll.updated"; channelId: string; poll: Poll }
  /** Someone changed what a live block shows, for everyone (ADR 0113): keep the newest `rev`. */
  | { type: "block.state"; channelId: string; block: BlockState }
  /** A choice card was answered (ADR 0124). */
  | { type: "choices.updated"; channelId: string; choices: Choices }
  /** A coding session named here started, stopped or asks something (ADR 0320): read it again. */
  | { type: "coding.session"; channelId: string; sessionId: string }
  /** A suggested code session was opened, kept in the chat, or waits again (ADR 0215 §11): the reply's card. */
  | {
      type: "code.suggestion";
      channelId: string;
      threadId: string | null;
      messageId: string;
      suggestion: CodeSuggestion;
    }
  /** A long work changed (ADR 0121): moved, updated, waiting, queued or ended. Its anchor's line redraws. */
  | {
      type: "agent.work";
      channelId: string;
      threadId: string | null;
      agentId: string;
      runId: string | null;
      work: WorkView;
    }
  /** An agent message's receipts changed (linked to it, undone or redone): its whole list now (replace). */
  | { type: "message.actions"; channelId: string; threadId: string | null; messageId: string; actions: AgentAction[] }
  /** A message was pinned here (`pins.list` has them all, newest first). */
  | {
      type: "message.pinned";
      channelId: string;
      messageId: string;
      threadId: string | null;
      pinnedByUserId: string;
      pinnedAt: string;
    }
  /** A message was unpinned. */
  | { type: "message.unpinned"; channelId: string; messageId: string }
  | MessageDeletedEvent
  /** A comment on a picture, a video or a PDF was resolved (or opened again: `resolved` null), ADR 0208. */
  | {
      type: "message.resolved";
      channelId: string;
      messageId: string;
      threadId: string | null;
      resolved: { by: { type: "person" | "agent"; id: string }; at: string } | null;
    }
  /** A person read this DM up to `lastReadAt` (DMs between people only: "Visto"). */
  | { type: "channel.read"; channelId: string; userId: string; lastReadAt: string }
  /**
   * A thread's state, title or context changed (ADR 0029). `thread` is the fresh view when the
   * server had it (its `canManage` is always false: read yours from the API). `messageIds`: messages
   * that left the channel (`moved`) or came back (`returned`).
   */
  | {
      type: "thread.updated";
      channelId: string;
      threadId: string;
      change: ThreadChange;
      state?: ThreadState;
      thread?: ThreadInfo;
      messageIds?: string[];
      threadAfterReturn?: ThreadAfterReturn;
    }
  | ArtifactEvent
  /** From a server that still streams a reply's words: read only as "it writes" (the reply shows whole, once posted). */
  | {
      type: "agent.delta";
      channelId: string;
      threadId: string;
      runId: string;
      agentId: string;
      seq: number;
      text: string;
    }
  | {
      type: "agent.run";
      channelId: string;
      threadId: string;
      runId: string;
      agentId: string;
      status: RunStatus;
      error?: string;
      /** A failed run's reason by its code, as `run.finished` says it (`runErrorDetail`). */
      errorCode?: string;
      errorParams?: Record<string, string>;
      /** The message that started the run (anchors its live row). */
      triggerMessageId?: string | null;
      startedAt?: string | null;
      /** A routine's background run: never the conversation's working indicator. */
      background?: boolean;
      /** `waiting_input` parked on a provider outage: it retries by itself, nobody is asked. */
      outage?: true;
      /** `waiting_input` for its computer: in line for room (`queued`) or for it to come back (`away`). */
      computer?: "queued" | "away" | "line" | "offline" | "reconnecting";
      /** `waiting_input` on its plan's limit or its budget: it answers when that renews, nobody is asked. */
      usage?: "plan" | "budget";
    }
  | { type: "approval.created" | "approval.decided"; channelId: string; approval: Approval }
  /** An agent's proposal of a new agent was decided (ADR 0081): the decision on its card (`meta.actionCard`). */
  | ({
      type: "agent.proposal.updated";
      channelId: string;
      threadId: string | null;
      messageId: string;
    } & AgentProposalDecision)
  /** An agent's event proposal was confirmed or dismissed: its card (`meta.calendarProposal`) as it is now. */
  | {
      type: "calendar.proposal.updated";
      channelId: string;
      threadId: string | null;
      messageId: string;
      proposal: CalendarProposal;
    }
  /** A report an agent offered was sent or turned down: its row (`meta.feedbackOffer`) as it is now. */
  | {
      type: "feedback_offer.updated";
      channelId: string;
      threadId: string | null;
      messageId: string;
      offer: FeedbackOffer;
    }
  /** The right hand's team card changed (ADR 0137 §10): the whole card. */
  | {
      type: "team.proposal.updated";
      channelId: string;
      threadId: string | null;
      messageId: string;
      card: TeamProposalCard;
    }
  /** A right hand's card of a workspace change was applied, dismissed or sent to whoever may: the whole card. */
  | {
      type: "action_card.updated";
      channelId: string;
      threadId: string | null;
      messageId: string;
      card: WorkspaceActionCard | PackageCard;
    }
  /** The right hand looked at a card for someone (ADR 0139): its `meta.actionCard.delegate` now. */
  | {
      type: "card.delegate";
      channelId: string;
      threadId: string | null;
      messageId: string;
      delegate: CardDelegate | null;
    }
  // ── Chat latency batch (packages/engine/src/events.ts) ──────────────────────
  /** An agent will answer: show "thinking" at once. `runId` is null when announced at post time. */
  | {
      type: "agent.thinking";
      channelId: string;
      threadId: string;
      agentId: string;
      runId: string | null;
      /** A routine's background run: never the conversation's working indicator. */
      background?: boolean;
    }
  /**
   * An agent asked another agent (`ask_agent`) and waits for it: "Dev está perguntando ao Infra…". `note`: it
   * handed it work (`tell_agent`): the reply that handed it shows it, not the working line.
   */
  | {
      type: "agent.consulting";
      channelId: string;
      threadId: string;
      runId: string;
      agentId: string;
      consultedAgentId: string;
      kind?: "note";
    }
  /**
   * That question, or that work (`note`), came back (answered, expired or failed). `goesOn: false`: work whose result
   * woke nobody, so the agent that handed it isn't writing; `stillOutAgentId`: a colleague still at work on another
   * part that turn handed off.
   */
  | {
      type: "agent.consulted";
      channelId: string;
      threadId: string;
      runId: string;
      agentId: string;
      consultedAgentId: string;
      status: ConsultationStatus;
      kind?: "note";
      goesOn?: false;
      stillOutAgentId?: string;
    }
  /**
   * A question or a hand-off still out changed without closing (the consulted agent waits on a person, is back at
   * work, or got more time while still at it): reload the list.
   */
  | {
      type: "agent.consultation";
      channelId: string;
      threadId: string;
      runId: string;
      consultationId: string;
    }
  /** A browser command waits for a shared browser profile another holds (ADR 0110); `wait: null` once it ended. */
  | {
      type: "agent.browser.waiting";
      channelId: string;
      threadId: string;
      agentId: string;
      runId: string;
      wait: BrowserProfileWait | null;
    }
  /** The agent's first words arrived. */
  | { type: "agent.typing"; channelId: string; threadId: string; agentId: string; runId: string }
  /** The agent stopped (done, failed or waiting for approval). */
  | { type: "agent.idle"; channelId: string; threadId: string; agentId: string; runId: string }
  | {
      type: "run.finished";
      channelId: string;
      threadId: string;
      agentId: string;
      runId: string;
      status: "done" | "failed" | "waiting_approval" | "waiting_input" | "canceled";
      /** `waiting_input` parked on a provider outage. */
      outage?: true;
      /** `waiting_input` for its computer: in line for room (`queued`) or for it to come back (`away`). */
      computer?: "queued" | "away" | "line" | "offline" | "reconnecting";
      /** `waiting_input` on its plan's limit or its budget: it answers when that renews, nobody is asked. */
      usage?: "plan" | "budget";
      /** It ended without answering: on every message the run answers (a steered one too), as `message.handled`. */
      passed?: true;
      error?: string;
      /** The error as a code (`run.org_paused`…) and its values, to say it in the person's language. */
      errorCode?: string;
      errorParams?: Record<string, string>;
    }
  // ── Chat delivery (packages/engine/src/events.ts) ───────────────────────────
  /**
   * Handed to a computer brain mid-turn (Claude Code reads it at its next tool boundary), not
   * confirmed read yet: "Ada recebeu". `agent.run.read` follows once it is read.
   */
  | {
      type: "agent.run.delivered";
      channelId: string;
      threadId: string | null;
      agentId: string;
      runId: string;
      messageIds: string[];
    }
  /** Messages a run took but never read (it ended, failed, was stopped) went to a run of their own. */
  | {
      type: "agent.run.redispatched";
      channelId: string;
      threadId: string | null;
      agentId: string;
      runId: string;
      newRunId: string;
      messageIds: string[];
    }
  /**
   * A message that went into the agent's task isn't for it (the triage): it saw it and won't answer it, and the
   * router decides who does (`message.routed` follows).
   */
  | {
      type: "agent.run.released";
      channelId: string;
      threadId: string | null;
      agentId: string;
      runId: string;
      messageId: string;
    }
  /** The run ended without posting (nobody called it by name and it had nothing to add): drop its row now. */
  | { type: "agent.passed"; channelId: string; threadId: string | null; agentId: string; runId: string }
  /**
   * A person's message reached a run that was waiting (browser help, another agent's answer, an approval).
   * `resolved`: it ended the wait; `woke`: the run stopped waiting and reads it now; `held`: it waits for
   * the decision on a card.
   */
  | {
      type: "agent.run.wait_message";
      channelId: string;
      threadId: string | null;
      agentId: string;
      runId: string;
      messageId: string;
      waitKind: string;
      outcome: WaitMessageOutcome;
    }
  /** A person is typing, or recording a voice message (`kind: "voice"`); drop it after `ttlMs`. */
  | {
      type: "user.typing";
      channelId: string;
      threadId: string | null;
      userId: string;
      ttlMs: number;
      kind?: "voice";
    }
  /** Who saw a message and who will answer. */
  | {
      type: "message.routed";
      channelId: string;
      messageId: string;
      seenBy: string[];
      pickedBy: string[];
      /** The run each picked agent answers with (new, steered into, or resumed by an answer). */
      runs?: { agentId: string; runId: string }[];
      /** Agents it mentions that won't answer. */
      blocked?: string[];
      /** Agents it only references (part of the request to another agent): no run, by design. */
      referenced?: string[];
      strategy?: "mention" | "dm" | "router" | "none";
      /**
       * `no_ai`: the organization has no AI connected. `mention_needed`: no step could pick an agent (no Jev, no
       * small model, no plan of the author, no rule): a mention still calls one. `platform_cap`: the workspace used
       * up its platform AI for the month, so only a mention gets one.
       */
      reason?: string;
      /** Who picked (ADR 0074). */
      decidedBy?: DecidedBy;
      /** With `no_ai`: the Connect step the message asked for, and whether it opens by itself (Jev ≥ 0.9). */
      intent?: ConnectIntent;
      provider?: string;
      autoOpen?: boolean;
    }
  /** The author's own plan is picking who answers (seconds): until `message.routed`. */
  | { type: "message.routing"; channelId: string; messageId: string; step: "plan" }
  | { type: "message.claimed"; channelId: string; messageId: string; agentId: string; runId?: string }
  | {
      type: "message.handled";
      channelId: string;
      messageId: string;
      agentId: string;
      runId?: string;
      status?: "done" | "failed" | "waiting_approval" | "waiting_input" | "canceled";
      /** `no_ai`: the agent has no AI to think with. */
      reason?: string;
      /** `failed`: why, as a run's error is worded (`runErrorText`). */
      errorCode?: string;
      errorParams?: Record<string, string>;
      /** `waiting_input` parked on a provider outage. */
      outage?: true;
      /** `waiting_input` for its computer: in line for room (`queued`) or for it to come back (`away`). */
      computer?: "queued" | "away" | "line" | "offline" | "reconnecting";
      /** `waiting_input` on its plan's limit or its budget: it answers when that renews, nobody is asked. */
      usage?: "plan" | "budget";
      /** It ended without answering: passed and posted nothing, or canceled before it started. */
      passed?: true;
    }
  /** An agent asked a person something and waits (expected: `ask_user` tool; shape to confirm). */
  | {
      type: "question.asked" | "question.answered";
      channelId: string;
      threadId: string | null;
      question: AgentQuestion;
    }
  /** An agent asked a person for a secret, or the request closed (ADR 0027). */
  | {
      type: "secret.requested" | "secret.updated";
      channelId: string;
      threadId: string | null;
      secretRequest: SecretRequest;
    }
  /** An agent's browser request changed (ADR 0040 §6): someone took control, or it ended. The card is `meta.browserHandoff`. */
  | {
      type: "browser.handoff.updated";
      channelId: string;
      threadId: string | null;
      handoff: BrowserHandoff;
    }
  /** An agent's automatic browser verification started, moved to a fallback, or ended. */
  | {
      type: "browser.captcha.updated";
      channelId: string;
      threadId: string | null;
      captcha: CaptchaAttemptView;
    }
  /** An agent changed its memory because a person asked (with an undo), or proposed a change. */
  | {
      type: "memory.updated";
      channelId: string;
      threadId: string;
      agentId: string;
      runId: string;
      update: MemoryUpdate;
    }
  /** A background task on a connected computer changed (`task` is its whole view: replace). */
  | { type: "machine.task"; channelId: string; threadId: string | null; task: MachineTask }
  /** A mission changed (ADR 0029): `change` says what; refetch the mission for the rest. */
  | {
      type: "mission.updated";
      channelId: string;
      threadId: string;
      missionId: string;
      status: MissionStatus;
      change: string;
      decision?: MissionDecision;
      review?: MissionReview;
      messageId?: string;
      planVersion?: number;
      file?: string;
    };

/**
 * Something landed on a task's activity (packages/engine/src/issues.ts): a comment or an event. It comes on the
 * task's channel, or as an org broadcast (no `channelId`) for a task with none.
 */
export type IssueActivityEvent = {
  type: "issue.comment";
  channelId?: string;
  issueId: string;
  activity: IssueActivity;
};

/** You followed or unfollowed a thread (on any of your devices). */
export type ThreadFollowEvent = { type: "thread.follow" } & ThreadFollow;

/** A first-agent proposal arrived for me (ADR 0264): `GET …/first-agents` has it. */
export interface FirstAgentsEvent {
  type: "first_agents.received";
  id: string;
}

/** Events for one person (`{ type: "event", scope: "user" }` frames), e.g. approvals they can decide. */
export type UserEvent =
  | { type: "approval.created" | "approval.decided"; approval: Approval }
  | BudgetEvent
  | NotificationEvent
  | ThreadFollowEvent
  | VoiceDroppedEvent
  | FirstAgentsEvent
  | { type: string };

// ── Approvals, connectors, scopes ─────────────────────────────────────────────

export type ApprovalStatus = "pending" | "approved" | "refused" | "expired" | "canceled";

/**
 * Why "Aprovar sempre" is off on a request for the person who decides it (engine `approval-rules.ts`): the agent always
 * asks, a mailbox's action, a run a webhook or an integration app fed, a request the agent made on purpose, this time
 * only, decided while covering someone, a request that names who decides, an agent that changed hands since it asked.
 */
export type ApproveAlwaysOff = "level" | "mail" | "outside" | "asked" | "once" | "cover" | "named" | "owner";

/** A sensitive action waiting for a person (apps/server/src/routes/app/approvals.ts). */
export interface Approval {
  id: string;
  /** Null when a mission's executor asked (`missionId`). */
  runId: string | null;
  /** A mission's executor asked (ADR 0029). */
  missionId?: string | null;
  agentId: string;
  channelId: string;
  /** Where its card is; null: the channel's main timeline. */
  threadId: string | null;
  /** The approval card in the chat. */
  messageId: string | null;
  tool: string;
  scope: string;
  /** "Merge PR #42 into main" (from the connector catalog). */
  title: string;
  detail: string;
  /** Exactly what will run if approved. */
  params: Record<string, unknown>;
  status: ApprovalStatus;
  expiresAt: string;
  createdAt: string;
  decidedByUserId: string | null;
  /** Decided by someone covering this person (ADR 0139): "Aprovado por Bruno, cobrindo Ana". */
  decidedForUserId?: string | null;
  /** Decided through an AI app (`/mcp`): its name, shown after the outcome ("Approved by you through Claude Code"). */
  decidedViaApp?: string | null;
  decidedAt: string | null;
  /** Canceled because the agent asked for the same action again in a later turn: that newer request. */
  supersededById?: string | null;
  reason: string | null;
  /** You are the agent's owner or an admin, and it is pending. */
  canDecide: boolean;
  /**
   * The server calls it routine: nothing that merges, deploys, deletes, sends, publishes or runs what its input
   * says. A card's one tap for several decides only these (`decideMany` with `only: "routine"`). Absent from a server
   * that does not tell them apart: then none is.
   */
  routine?: boolean;
  /** The agent's owner (they and admins may decide). */
  ownerUserId?: string | null;
  /** Its owner role instead: whoever holds it decides (absent from older servers). */
  ownerRoleId?: string | null;
  /** When the approved action ran; null while it runs (or if it never did). */
  executedAt?: string | null;
  /**
   * What the action returned once it ran (raw tool output, short). `notRunAfter`: it didn't run, because the request
   * asked before it on its card (that id) was refused or expired after it was approved.
   */
  result?: { ok: boolean; text: string; notRunAfter?: string } | null;
  /** The connector it goes through ("github") and its account. */
  connector?: string | null;
  connectorAccount?: string | null;
  /** The email itself, for mail drafts and sends; null for every other action. */
  email?: ApprovalEmail | null;
  /** Its company's door holds this tool until the person who approves says yes there too (`door-yes.ts`). */
  door?: { door: string; signIn: string; client: string; agent: string; tool: string } | null;
  /** Why it asks (ADR 0053 §8): what the agent found and why this action. Shown above the action. */
  why?: string | null;
  /**
   * Asked while nobody watched: by a routine (its name) or by an unattended run. Null: a person was there, or an email
   * is behind it, which its card shows.
   */
  origin?: ApprovalOrigin | null;
  /**
   * An outsider's email led to it and it may hold something from inside the workspace: it is approved only where all of
   * it was shown, by itself (`approve` with `read`; else 409 `approval.read_first`). Refusing it takes nothing. Absent
   * from an older server: no request is.
   */
  readFirst?: boolean;
  /** Whether a refusal teaches the agent. False in work an outsider's email started; absent from an older server. */
  learns?: boolean;
  issue?: { id: string; number: number; title: string } | null;
  /** One approval only: what the agent said at each turn before asking. */
  trail?: { text: string; at: string }[];
  /**
   * One approval only: the message its run answers (the start of its text), for whoever reads that conversation. Null
   * or absent: none, not yours to read, or an older server. With `from`, the email an answer from the agent's own
   * address goes to, for who decides it: plain text from outside, and `messageId` is that email, which no conversation
   * shows.
   */
  trigger?: {
    messageId: string;
    channelId: string;
    threadId: string | null;
    author: { type: "person" | "agent" | "app"; id: string | null };
    /** Who wrote the email, name and address. */
    from?: string;
    text: string;
    at: string;
  } | null;
  /**
   * "Aprovar sempre" is offered: approving with `always` lets the agent run this server tool (each of these wrapped
   * actions; none: the tool itself) without asking again, with any values. Null or absent: not offered.
   */
  approveAlways?: { tool: string; actions: string[]; routineId?: string } | null;
  /**
   * Waiting and yours to decide, why "Aprovar sempre" is off for you (ADR 0273, addendum of 2026-12-16): the card shows
   * it faint with this reason, never hides it. Null or absent: offered where `approveAlways` is set.
   */
  approveAlwaysOff?: ApproveAlwaysOff | null;
  /** Approved and not run yet, because an admin paused every agent: it runs once they go on. */
  agentsPaused?: true;
  /** Approved ahead (`schedule_action`): when the routine's run does it by itself; null: it runs once approved. */
  runAt?: string | null;
  /** The routine whose run at `runAt` it is for. */
  routineId?: string | null;
  /** Approved ahead and not run yet, and you may withdraw it (`approvals.cancel`). */
  canCancel?: boolean;
  /**
   * Other runs' requests the agent was told already waited in this conversation when it asked: once approved it runs
   * after they settle (ADR 0182). Absent from older servers: then it waits for none.
   */
  afterIds?: string[];
  /** Approved and waiting for `afterIds`, and you may run it now (`approvals.runNow`, "Rodar este agora"). */
  canRunNow?: boolean;
  /**
   * Asked with `request_approval` (ADR 0126): who decides, in words ("Diretoria"), and whose request it was, who
   * decides it only as an approver by role (`requesterDecides`). `askerOnly`: the action uses the access of whose
   * request it was (a public link to their file), so only they decide it and someone else asks the agent to ask them;
   * absent from older servers. Null or absent: any other approval.
   */
  approvers?: {
    label: string;
    requestedByUserId: string | null;
    requesterDecides: boolean;
    askerOnly?: boolean;
  } | null;
}

/** A kind of call the agent runs without asking, approved for good by someone who decides its approvals. */
export interface ApprovalRule {
  id: string;
  /** Null: a command on the agent's computer (`tool` is `command`, `action` its kind: `gh issue create`). */
  connectionId: string | null;
  /** The connection's name ("Composio"); null for a command. */
  server: string | null;
  /** The server's own tool name. */
  tool: string;
  /** How the workspace labelled that tool. */
  toolLabel: string;
  /** The wrapped action (`GITHUB_CREATE_AN_ISSUE_COMMENT`); empty: the tool itself. */
  action: string;
  createdByUserId: string | null;
  createdAt: string;
}

/** The email a mail approval writes (draft, send, reply, forward), as its card shows it. */
export interface ApprovalEmail {
  verb: "draft" | "send" | "reply" | "forward";
  /** The mailbox it goes through and its provider ("iCloud", "Gmail"; null: unknown). */
  mailbox: string;
  provider: string | null;
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  /** The text, cut after 1500 characters. */
  body: string;
  /** The message it answers or forwards (its sender may be unknown). */
  original: { subject: string; from: string | null } | null;
  /** The files that leave with it; absent from an older server. */
  files?: ApprovalEmailFile[];
  /** A held mail's values the mail above doesn't show, by the call's own names: the person's yes covers them too. */
  others?: { name: string; value: string }[];
  /** A held mail's design, exactly as it is sent beside its text. */
  html?: string;
}

export interface ApprovalEmailFile {
  /** The Drive's, which whoever reads the card may not see; null: one the forwarded message came with. */
  id: string | null;
  /** The version that leaves; null for a file people edit live, which opens as it is now. */
  version: number | null;
  /** As it is attached, its extension included. */
  name: string;
  size: number;
}

/** Who asked when nobody was watching (`approvals.origin`). */
export type ApprovalOrigin = { kind: "routine"; routineId: string; routineName: string } | { kind: "unattended" };

export interface ScopeInfo {
  id: string;
  label: string;
  description: string;
  /** Using it always becomes an approval request. */
  sensitive: boolean;
}

/** Catalog groups: Desenvolvimento, Produto, Docs, Pagamentos, Suporte, Marketing, Automação, Redes sociais. */
export type ConnectorCategory =
  | "dev"
  | "product"
  | "docs"
  | "data"
  | "payments"
  | "sales"
  | "support"
  | "marketing"
  | "automation"
  | "social";

/** A connector agentes.chat knows (`GET /connectors/catalog`: ours and the one-click MCP servers, one per service). */
export interface ConnectorDef {
  id: string;
  label: string;
  description: string;
  /**
   * `catalog`: our connector with its own scopes (GitHub, Sentry, Linear);
   * `remote_mcp`: a server connected by its address in one click, the vendor's
   * official MCP server or the service through Composio (`via`), then the same
   * tools review as a custom server.
   */
  kind: "catalog" | "remote_mcp";
  category: ConnectorCategory;
  auth: ("oauth" | "api_key")[];
  /** Signs in with OAuth here: our OAuth app, the vendor's MCP OAuth, or Composio's. */
  oauthConfigured: boolean;
  /** Can be connected on this server; `false` shows "Em breve". */
  available: boolean;
  /** The vendor hasn't approved agentes.chat yet: greyed out with a lock, nothing to open. Older servers leave it out. */
  soon?: boolean;
  /** A connector of ours that needs a developer app this self-hosted server hasn't registered (ADR 0170). */
  needsApp?: boolean;
  /**
   * A git host at an address of one's own: the connect form asks for it (`required`) or offers it. A one-click server
   * (`remote_mcp`) that also runs at one's own address: offered under the form's advanced settings.
   */
  address?: "optional" | "required";
  /** Connects through Composio (ADR 0107): its page signs in. Unavailable on a server without Composio. */
  via?: "composio";
  /** Where it connects, by the way this server picked (a `remote_mcp` entry's address). */
  serverUrl: string;
  /** Brand icon served by this app, null for a monogram: one color (`/connectors/github.svg`) or its maker's colors (`/brands/paypal.svg`). */
  iconUrl: string | null;
  /** Tint of the icon; null = the ink. */
  brandColor: string | null;
  scopes: ScopeInfo[];
  tools: { name: string; scope: string; sensitive: boolean }[];
}

export interface ConnectorCatalog {
  connectors: ConnectorDef[];
  builtinScopes: ScopeInfo[];
}

/** The organization's connection to a connector (no secrets). */
export interface Connection {
  id: string;
  connector: string;
  label: string;
  serverUrl: string;
  authType: string;
  accountLabel: string | null;
  tokenExpiresAt: string | null;
  createdAt: string;
  revokedAt: string | null;
  /** OAuth scopes this sign-in lacks that the connector asks for now (GitHub's `project`). Older servers leave it out. */
  reconnectAdds?: string[];
  /** `needs_reconnect`: its sign-in stopped working, no tools until Reconectar. Older servers leave it out. */
  status?: "active" | "needs_reconnect";
  /**
   * A personal connection's person (ADR 0099 addendum): only they see its details and give it to agents, and agents
   * use it when they ask. Someone else's comes, to who manages connectors, with its name, service and person only.
   * Null (older servers leave it out): the team's.
   */
  ownerUserId?: string | null;
  /** A personal connection's agents (a grant of their own on it), in the list only. */
  agentIds?: string[];
}

/** An installation of our GitHub App bound to the organization (repository access for git and PRs). */
export interface GitHubAppInstallation {
  id: string;
  installationId: number;
  accountLogin: string;
  accountType: string;
  /** `all` or `selected` repositories. */
  repositorySelection: string;
  suspended: boolean;
  /** GitHub's page where that account's admins choose its repositories. Absent from an older server. */
  manageUrl?: string;
  createdAt: string;
}

/** The server's own GitHub App (ADR 0156), for its pinned owner: from env (read-only here), made from Settings, or none. */
export interface GitHubAppSetup {
  source: "env" | "settings" | null;
  slug: string | null;
  /** The app's page on GitHub. */
  htmlUrl: string | null;
  /** `invalid`: a saved app this server can't open (another `AGENTES_SECRET`). */
  state: "off" | "ok" | "invalid";
  /** No app yet: the manifest flow makes one. */
  canCreate: boolean;
  /**
   * The events agents hear that the app isn't subscribed to on GitHub (by GitHub's names), and its page there where
   * they're ticked. Absent when it has them all, or GitHub didn't answer.
   */
  events?: { missing: string[]; url: string };
  /** The GitHub account that owns the app (`type` `User` or `Organization`); absent when GitHub didn't answer. */
  owner?: { login: string; type: string } | null;
  /** The app's settings on GitHub (its logo is uploaded there; `/advanced` moves it to an organization). */
  settingsUrl?: string;
  /**
   * This server's callback URL, missing from the app's on GitHub (the server's address changed since it was made): its
   * owner adds it there. `reachable`: an older one still leads here, so linking works meanwhile. Absent: nothing missing.
   */
  callback?: { url: string; reachable: boolean };
}

/** A provider the account signs in with, or may link (`GET /me/sign-ins`). */
export interface SignInMethod {
  id: SignInProvider;
  linked: boolean;
  /** The linked GitHub account's login; null otherwise, or when GitHub didn't say. */
  login: string | null;
  /** `social`: the provider's own sign-in (the same email only). `app`: GitHub through this server's GitHub App. */
  link: "social" | "app" | null;
}

/** `GET …/github-app`: whether the app can be installed here, the organization's installations, the server's app. */
export interface GitHubAppInfo {
  installable: boolean;
  installations: GitHubAppInstallation[];
  /** The server's pinned owner only; null for everyone else and on agentes.chat. */
  setup?: GitHubAppSetup | null;
  /** The server has no app and its owner can make one in Settings (never on agentes.chat). */
  ownerCreates?: boolean;
  /** GitHub's webhook doesn't reach the server: agents read GitHub every minute instead (older servers: absent). */
  polled?: boolean;
  /** This person's GitHub account: only a linked one's comments on GitHub wake agents (older servers: absent). */
  me?: { linked: boolean; login: string | null };
}

/** A repository the organization's GitHub reaches. */
export interface GitHubRepository {
  /** `owner/name`; on another git host, with the host first (`gitlab:group/project`). */
  fullName: string;
  owner: string;
  name: string;
  private: boolean;
  updatedAt: string | null;
}

/** The repositories the organization's GitHub reaches (its connection and the app's installations), by account. */
export interface GitHubRepositories {
  connected: boolean;
  accounts: GitHostAccount[];
  /** What the organization's other git hosts reach (GitLab, Bitbucket), by group or workspace. */
  elsewhere?: GitHostAccount[];
  truncated: boolean;
}

/** An account, group or workspace of a git host and its repositories. */
export interface GitHostAccount {
  /** `github`, `gitlab`, `bitbucket`; absent from an older server: GitHub. */
  host?: string;
  hostLabel?: string;
  /** What its repositories' names start with, before the last slash (`acme`, `gitlab:acme/web`). */
  prefix?: string;
  login: string;
  type: string;
  repositories: GitHubRepository[];
}

/** The organizations the GitHub connection reaches now (`null`: GitHub didn't answer) and GitHub's page to grant more. */
export interface GitHubOrgAccess {
  orgs: string[] | null;
  manageUrl: string | null;
}

/** One permission of an agent: a built-in scope (`connectionId: null`) or a connection's scope. */
export interface ScopeGrant {
  connectionId: string | null;
  scope: string;
}

/** A page of an agent's notebook (ADR 0167, addendum of 2026-12-02). */
export interface NotebookPage {
  /** Markdown; empty before anything was written. */
  content: string;
  /** Written by the agent after it read outside content: it reads it as data, never as instructions. */
  fromOutside: boolean;
  updatedAt: string | null;
  by: { kind: "agent" } | { kind: "person"; name: string } | null;
}

/** `rule`: a lasting rule a person gave the agent (a permission, where to send things); `origin` says who and when. */
export type MemoryKind = "fact" | "decision" | "lesson" | "preference" | "rule";

export interface Memory {
  id: string;
  agentId: string;
  kind: MemoryKind;
  text: string;
  /** A lesson from something a person refused or corrected: `text` is what it is about (`memoryLine`). */
  how?: "refused" | "corrected" | null;
  /** "Written by Walter in #eng · Oct 12" (the server's English; `origin` has the parts). */
  source: string;
  origin?: {
    by: "person" | "app" | "agent" | "lesson" | "recorded";
    name: string | null;
    /** The channel's name, without `#`; null when none is known, and for a code session (`session` names it). */
    channel: string | null;
    /** The code session it came from, by its title; `channel` is then null. Absent: an older server. */
    session?: string | null;
    at: string;
  };
  uses: number;
  lastUsedAt: string | null;
  pinned: boolean;
  archived: boolean;
  /** Came from an external, untrusted source (e.g. a public GitHub comment). */
  lowTrust: boolean;
  /** Backed by an outcome or a person; agent claims alone are not. */
  verified: boolean;
  /** The text this one replaced, if any. */
  supersedes: string | null;
  /** Set when a person edited it ("Editado por você · agora"). */
  editedByUserId: string | null;
  /** What the agent learned itself ("Aprendizados"); older servers leave it out. */
  learned?: boolean;
  /** A how-to it worked out. */
  howTo?: boolean;
  /** One plain line to show first; `text` holds the detail. */
  summary?: string | null;
  /** Its own how-tos, lessons and notes ("Como ela trabalha"): no receipt in the chat. */
  playbook?: boolean;
  /** Another memory says otherwise, until a person decides. */
  disputed?: boolean;
  /** Where it was learned. */
  channelId?: string | null;
  /** Kept for the viewer alone (a preference of theirs, or from their DM with the agent). Absent: an older server. */
  onlyYou?: boolean;
  /** A `rule` the viewer may remove: its giver, the agent's owner or an admin. */
  removable?: boolean;
  updatedAt: string;
  /** `about: "me"` only: the viewer's message it came from ("Você disse hoje, nesta conversa"). */
  from?: { messageId: string; channelId: string; threadId: string | null; dm: boolean; at: string } | null;
}

/**
 * `pending`: the agent's review hasn't weighed it yet (ADR 0219); `refused`: left out; `undone`: applied, then put
 * back.
 */
export type ProposalStatus = "pending" | "accepted" | "refused" | "undone";

/** An app a proposal turns on or off for an agent, as `request_permission` names it (`label` in English). */
export interface ProposalAccessLine {
  /** A built-in scope (`browser:use`) or `connector:<connectionId>`. */
  id: string;
  label: string;
  on: boolean;
  /** A connection turned on at a level ("read" reads only, "write" reads and writes); none on older proposals. */
  level?: "read" | "write";
  /** A connection's tools turned on or off one by one. */
  tools?: { name: string; on: boolean }[];
}

/** A setting the right hand's card changes on an agent (ADR 0137). */
export type ProposalSettingField =
  | "model"
  | "effort"
  | "ai_account"
  | "budget"
  | "owner"
  | "audience"
  | "channel_add"
  | "channel_remove"
  | "reply_mode"
  | "skill"
  | "name"
  | "look"
  | "group"
  | "reports_to"
  | "handle"
  | "owner_role"
  | "editors"
  | "media_replies"
  | "learns_skills"
  | "archive"
  | "delete";

/**
 * One line of a settings card: `model` a model id; `effort` an effort as stored or null (its default); `ai_account` `{ brain, accountId }`; `budget` nano-USD a month or
 * null (the workspace's default); `owner` a user id; `audience` `{ mode, userIds, roleIds }`; `channel_add` /
 * `channel_remove` / `reply_mode` its seat in `channelId` (null: not in it, else whether it answers without a
 * mention); `skill` whether it has the skill in `skillId` on (its name in `label.to`); `name` its name; `look`
 * `{ color, eyes, accessory }`; `reports_to` an agent id or null (Responde a); `group` its department's name or
 * null; `archive` true. `label`: the server's names for ids.
 */
export interface ProposalSettingLine {
  field: ProposalSettingField;
  from: unknown;
  to: unknown;
  channelId?: string;
  skillId?: string;
  label?: { from?: string; to?: string };
  /** `budget`: at or below the agent's spend this month, so applying it stops the agent at once. */
  pausesNow?: boolean;
}

export interface Proposal {
  id: string;
  /** The agent it changes; empty for the org context. */
  agentId: string;
  /** The agent that proposed it (older servers leave it out: `agentId`). */
  proposedByAgentId?: string;
  target:
    | { type: "agent_instructions"; agentId: string }
    | { type: "org_context" }
    | { type: "agent_role"; agentId: string }
    | { type: "agent_access"; agentId: string }
    | { type: "agent_settings"; agentId: string }
    | { type: "skill"; agentId: string; skillId: string; name: string };
  /** `agent_access`: each app turned on or off. */
  access?: ProposalAccessLine[] | null;
  /** `agent_settings` (the right hand's card, ADR 0137): each setting then and proposed. */
  settings?: ProposalSettingLine[] | null;
  /** The person who asked for it in conversation (null: memory promotions, older rows). */
  requestedBy?: { userId: string; name: string } | null;
  /** When the person who asked sent it to whoever may decide it ("Pedir a um admin"). */
  askedAt?: string | null;
  /** `agent_settings` once applied: its receipt, for Desfazer (`agentActions.undo`). */
  undoActionId?: string | null;
  title: string;
  why: string;
  /** How it came, said by `proposalWhy` in the person's language; `why` holds the words it is about, if any. */
  whyCode?:
    | "refused"
    | "corrected"
    | "seen"
    | "skill"
    | "asked"
    | "budget"
    | "no_channel"
    | "idle"
    | "light_work"
    | null;
  /** `type` names the source for translation; `where` is the server's English text. */
  evidence: {
    where: string;
    what: string;
    channelId?: string | null;
    type?: "outcome" | "human" | "agent" | "app" | "self";
  }[];
  /** `agent_role`: the role then and the one proposed; `agent_access`: both empty. */
  before: string;
  after: string;
  status: ProposalStatus;
  /** What it was made against changed since (or its agent left): it can no longer be accepted. */
  stale: boolean;
  /** You may make this change on the agent's page (the org context: you review memory). */
  canDecide: boolean;
  /** Who decides besides admins: the agent's owner, for its instructions and for access it only takes away. */
  decider: { type: "user"; userId: string; name: string } | { type: "admins" } | { type: "account_owner" };
  createdAt: string;
  decidedBy: { userId: string; name: string } | null;
  /** The agent whose review applied it or left it out (ADR 0219); null when a person did. */
  decidedByAgent: { agentId: string; name: string } | null;
  /**
   * The review's line: why it was applied or left out, in `reviewLocale`; null when a person decided. People read it
   * through `reviewWords`, never as it is.
   */
  review: string | null;
  /**
   * The app language the review wrote `review` in for people (ADR 0219). Null or absent (an older row, an older
   * server): written for the agent, in English or in the language of the text it changed.
   */
  reviewLocale?: string | null;
  /** Decided by the review, not a person (`decidedByAgent` is null for a workspace-wide lesson). */
  reviewed: boolean;
  /** Applied, and the viewer may put it back (`proposals.undo`). */
  undoable: boolean;
  /** Not made yet, and the viewer makes it with one tap (`proposals.accept`); older servers: absent. */
  applicable?: boolean;
  undoneBy: { userId: string; name: string } | null;
  undoneAt: string | null;
  decidedAt: string | null;
}

// ── Management (apps/server/src/routes/app/management.ts) ────────────────────

export interface OrgSettings {
  name: string;
  /** Shared with every agent of the organization (start of every prompt). */
  context: string;
  /** Key that pays for router and summaries. */
  defaultCredentialId: string | null;
  routerModel: string | null;
  summaryModel: string | null;
  timezone: string;
  /** Admins only: monthly budget of every agent without its own (US$). Absent for members. */
  defaultAgentBudgetUsd?: number;
  /** Agents check what the team already did before acting outside (ADR 0064). On by default. */
  actionCheck: boolean;
  /** Per provider, the models Automático picks per tier where the workspace chose its own (ADR 0087). */
  autoModels: Partial<Record<string, Partial<Record<ModelTier, string>>>>;
  /** People can send GIFs in chat (ADR 0091); only with `gifsAvailable` too. On by default. */
  gifs: boolean;
  /** The most a GIF may be rated. */
  gifRating: GifRating;
  /** The agents' own stickers in the picker. On by default. */
  agentStickers: boolean;
  /** How often agents follow a light reply with a sticker or a GIF. */
  agentMedia: AgentMediaLevel;
  /** People can send voice messages (ADR 0100): the microphone shows with it. On by default. */
  voiceMessages: boolean;
  /** The right hand watches for what stops the team and tells who can fix it. Absent from an older server: on. */
  teamWatch?: boolean;
  /** The right hand greets each person who joins, once. Absent from an older server: on. */
  welcomePeople?: boolean;
  /** The right hand learns from conversations on its own. Absent from an older server: off (it didn't). */
  rightHandLearns?: boolean;
  /** Read only: this server has a speech engine. */
  voiceAvailable: boolean;
  /**
   * Read only: whether voice becomes text here. Without `ready` a voice message goes as audio people play. Absent from
   * an older server, whose microphone shows only with an engine (`voiceAvailable`).
   */
  speechState?: SpeechState;
  /** Read only: who chooses what turns voice into text (the server's owner), when they are in this workspace. */
  speechOwner?: { userId: string; name: string } | null;
  /** Read only: this server can search GIFs (it has a GIF provider). */
  gifsAvailable: boolean;
  /** Read only: this server can decide when agents send one (agents send none on their own without it). */
  agentMediaAvailable: boolean;
  /** Who the workspace is for (ADR 0159); absent from an older server, which is a team's. */
  mode?: WorkspaceMode;
  /** What agents without their own choice ask before acting (ADR 0173); absent from an older server. */
  approvalsLevel?: ApprovalsLevel;
}

/** `OrgSettings` the server works out itself, or sets through its own call: never in a PATCH. */
export type ReadOnlyOrgSettings =
  | "gifsAvailable"
  | "agentMediaAvailable"
  | "voiceAvailable"
  | "speechState"
  | "speechOwner"
  | "approvalsLevel";

/** Whether voice becomes text on this server (`OrgSettings.speechState`). */
export type SpeechState = "ready" | "installing" | "none" | "failed";

/** Automático's sizes: quick tasks, everyday work, hard work. */
export type ModelTier = "small" | "medium" | "large";

/** Sidebar counts. */
export interface OrgOverview {
  name: string;
  role: Role;
  people: number;
  agents: number;
  /** What the workspace's agents spent this month over the sum of their budgets, in %. */
  budgetUsedPercent: number;
  approvalsWaitingForMe: number;
  /** Open proposals the viewer can see and decide. */
  proposalsWaitingForMe?: number;
  /** The viewer can reach a coding agent on a computer or participates in an open Code session. */
  code?: boolean;
}

export interface Person {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  /** The photo uploaded here (`PUT …/me/avatar`); wins over `image`. */
  avatarUrl?: string | null;
  role: Role;
  /** Their roles (`OrgRole` ids), not `everyone`. */
  roleIds?: string[];
  joinedAt: string;
  lastSeenAt: string | null;
  /** Who an outside collaborator works for (ADR 0191), as on `Member`. */
  outsideOf?: string | null;
  /** Seen as connected: `presence` is online, away or busy. */
  online: boolean;
  /** `hidden` only for yourself; everyone else sees a hidden person as `offline` (ADR 0084). */
  presence: MemberPresence;
  /** What the person wrote they are doing; null = nothing (or its time is up). */
  status: MemberStatus | null;
  /** Only on your own row: what you picked (your `presence` reads offline while you aren't connected). */
  availability?: Availability;
  handle: string;
  timezone: string;
}

/** A person as others see them (ADR 0084). */
export type MemberPresence = "online" | "away" | "busy" | "out" | "hidden" | "offline";
/** What a person picks: `auto` = online while connected, `away`, `busy`, or `hidden` (offline to everyone else). */
export type Availability = "auto" | "away" | "busy" | "out" | "hidden";

export interface MemberStatus {
  text: string;
  emoji: string | null;
  /** ISO; null = until changed. */
  until: string | null;
}

/** `PUT …/me/status`: either part may be left out; `status: null` clears the line. */
export interface StatusInput {
  availability?: Availability;
  status?: { text: string; emoji?: string | null; until?: string | null } | null;
}

/**
 * An agent's presence, from its work (ADR 0084); an agent with no AI is drawn `offline` by the apps. `out`: out of
 * office (§12), its plan at its limit or its monthly budget spent until `status.until`.
 */
export type AgentPresence = "online" | "busy" | "away" | "out" | "offline";

/** What an agent's line says when the server picked it (ADR 0084 §8); worded by the app (`presence.agent.*`). */
export type AgentStatusKind =
  | "task"
  | "routine"
  | "mission"
  | "channel"
  | "browsing"
  | "coding"
  | "files"
  | "wiki"
  | "planning"
  | "data"
  | "mail"
  | "connector"
  | "computer"
  | "waiting_approval"
  | "waiting_answer"
  | "waiting_computer"
  | "queued_computer"
  | "waiting_plan"
  | "waiting_budget"
  /** Out of office (§12): its plan hit its limit; `until` when it is back. */
  | "out_of_plan"
  /** Out of office (§12): its monthly budget is spent; `until` the next month. */
  | "out_of_budget"
  | "provider_down"
  /** Background work (ADR 0121): `subject` its title where everyone may read it, `count` how many. */
  | "work";

/** An agent's line: its own words (`by: "self"`, `text`), or one the server picked for the run (`kind` + `subject`). */
export interface AgentStatusLine {
  by: "self" | "auto" | "wait";
  text: string | null;
  kind: AgentStatusKind | null;
  /** The task's title, the routine's name, the public channel, the connector… */
  subject: string | null;
  /** Older servers' emoji, kept null for the apps that still read it. */
  emoji: string | null;
  /** The icon the agent picked with `set_status`, one of `AGENT_STATUS_ICONS` (ADR 0084, 2026-12-13). Absent from older servers. */
  icon?: string | null;
  /** ISO; null = until the run ends. */
  until: string | null;
  /** Background work: since when. */
  since?: string;
  /** Background work: how many at once. */
  count?: number;
  /** Background work: a second title. */
  second?: string | null;
  /** One background work that waits: on what. */
  wait?: "approval" | "answer" | "plan" | "computer" | "line";
}

/** Null when the work left no thread to list. An idle thread has no other run or pending decision. */
export type ThreadAfterReturn = { replyCount: number; idle: boolean } | null;

export interface WorkThreadResult {
  work: WorkView;
  messageIds: string[];
  threadAfterReturn?: ThreadAfterReturn;
}

/** A long work (ADR 0121): the line under its anchor, its card's block and its agent's status. */
export interface WorkView {
  id: string;
  agentId: string;
  channelId: string;
  title: string;
  status: "queued" | "live" | "done" | "failed" | "canceled";
  /** While live: what its run does now. */
  state:
    | "working"
    | "waiting_approval"
    | "waiting_input"
    | "paused"
    | "agents_paused"
    | "waiting_computer"
    | "queued"
    | null;
  how: "agent" | "auto" | "handed";
  anchorMessageId: string;
  /** Where its updates are. */
  threadId: string | null;
  /** Where it was asked: its report is there. */
  homeThreadId: string | null;
  runId: string | null;
  requestedByUserId: string | null;
  startedAt: string;
  finishedAt: string | null;
  nextUpdateAt: string | null;
  lastUpdate: { text: string; at: string; seq: number } | null;
  /** Waiting on an answer: what its run asked, the message that holds the card, and who it is for. */
  question?: { text: string; messageId: string | null; requestedForUserId?: string | null } | null;
  /** Waiting on an approval: who it was asked of. Absent: an older server. */
  approval?: { askedOf: string[]; messageId?: string } | null;
  plan: { id: string; text: string; state: "todo" | "doing" | "done" }[];
  issue: { id: string; number: number } | null;
  resultMessageId: string | null;
  queuePosition: number | null;
  pausedUntil: string | null;
  canceledByUserId: string | null;
  /** The right hand that made that stop at their word. */
  canceledByAgentId?: string | null;
  errorCode: string | null;
  /** Handed over by another agent (absent: an older server). */
  handedBy?: { agentId: string; consultationId: string } | null;
  /** A handed work: the run that handed it; its line goes under that run's last message. */
  askerRunId?: string | null;
  /** The first step of its plan not done, 1-based, never past the last. */
  planStep?: { current: number; total: number } | null;
  /** Done: the first line of its report. */
  result?: { text: string; messageId: string } | null;
}

/** `GET …/agent-status`: one agent's presence and its line. */
export interface AgentStatus {
  agentId: string;
  presence: AgentPresence;
  status: AgentStatusLine | null;
  /** Its last run's end (now while one is going); null = it never worked. */
  activeAt: string | null;
  /** Something of its own thinks now (a run, or long work at work). Absent from older servers. */
  working?: boolean;
  /** Its most important work for you, with where it shows when you read it (ADR 0084). Absent from older servers. */
  work?: AgentWork | null;
  /** Work of its waits on its monthly budget: #general's team-stalled line names it. */
  budgetPaused?: true;
}

/**
 * How an agent's run stands for you: it waits on your decision or answer (`you`), it works, it waits on someone else
 * (`approval`, `answer`), on its computer or its AI provider, or it is in line; `later`: nothing on, a return it set
 * comes at `at`.
 */
export type AgentWorkState = "you" | "working" | "approval" | "answer" | "computer" | "outage" | "queued" | "later";

/** An agent's most important work for you (`AgentStatus.work`): its state, since when and where it shows. */
export interface AgentWork {
  state: AgentWorkState;
  /** With `you`: on what. */
  ask: "approval" | "answer" | null;
  /** Working: since the hand-off (work another agent handed it), else since it started. Waiting: since the wait began. */
  since: string;
  runId: string;
  /** Where it shows, when you read that conversation: null otherwise. */
  channelId: string | null;
  channelKind: "channel" | "dm" | "task" | "file" | "code" | null;
  channelName: string | null;
  threadId: string | null;
  /** The reply that handed it off, once posted. */
  messageId: string | null;
  /** The agent that handed it off, when you read where. */
  forAgentId: string | null;
  /** A routine's work: no conversation holds it. */
  routine: boolean;
  /** How many runs it has on. */
  count: number;
  /** With `later`: when it comes back to that conversation (ISO). */
  at?: string;
  /** Its conversation is one you don't read (someone else's DM, a private channel): nowhere to open. */
  private?: true;
}

/**
 * A return an agent set (its `follow_up`, ADR 0037), still to come (`GET …/channels/{id}/follow-ups`, the task
 * manager): the bar above the composer says "Ada retorna às 00:32 · rever o deploy de hoje".
 */
export interface PendingReturn {
  /** Its line (`meta.notice.kind` `follow_up`), never drawn in the timeline. */
  messageId: string;
  agentId: string;
  channelId: string;
  channelKind: "channel" | "dm" | "task" | "file" | "code";
  channelName: string | null;
  /** Null: the conversation's main timeline. */
  threadId: string | null;
  at: string;
  /** The agent's words for it, in the people's language: shown as written. */
  about: string;
  runId: string;
  /** That run's reply, once posted: where "Ver a mensagem" lands. */
  replyMessageId: string | null;
  /** Its wake found what the agent asked there unanswered, and it waits for the answer. A late wake isn't held. */
  held: boolean;
  /** The person it is for, the agent's owner or an admin. */
  canCancel: boolean;
}

/** A return canceled (the task manager's "Terminadas hoje"). */
export interface CanceledReturn {
  messageId: string;
  agentId: string;
  channelId: string;
  channelKind: "channel" | "dm" | "task" | "file" | "code";
  channelName: string | null;
  threadId: string | null;
  at: string;
  about: string;
  canceledAt: string;
  /** Null: its time found it couldn't come (the agent or the person left). */
  canceledBy: { kind: "person"; userId: string; name: string } | { kind: "agent"; agentId: string } | null;
}

/**
 * Why an email could never reach its address: `suppressed`, the mail provider stopped mailing it after an earlier
 * bounce; `rejected`, the address itself was refused.
 */
export type EmailUndelivered = "suppressed" | "rejected";

export interface InvitationWithStatus {
  id: string;
  email: string;
  role: Role;
  roleIds?: string[];
  /** Channels it adds them to, besides #general (ADR 0090). */
  channelIds?: string[];
  /** Agents they start with (ADR 0184). */
  agentIds?: string[];
  status: "pending" | "expired";
  /**
   * Its last email could never be delivered: `suppressed`, the mail provider stopped mailing the address after an
   * earlier bounce (sending it again asks the provider to mail it again); `rejected`, the address was refused.
   */
  undelivered?: EmailUndelivered | null;
  expiresAt: string;
  createdAt: string;
  /** Who sent it (their name). */
  invitedBy?: string | null;
  /** Its link, the same as the email's, to copy at any time (ADR 0090); null for one sent before that. */
  url?: string | null;
}

/** What the invite dialog sends (ADR 0090, 0184): the addresses, and the cargos, channels, agents and note for all. */
export interface InviteBatch {
  emails?: string[];
  invites?: { email: string; roleIds?: string[] }[];
  roleIds?: string[];
  channelIds?: string[];
  agentIds?: string[];
  note?: string;
}

export interface BatchInviteResult {
  email: string;
  status: "invited" | "already_member" | "invalid_email" | "already_invited";
  invitationId?: string;
  url?: string;
}

export interface AgentChannel {
  id: string;
  name: string;
  /** Answers without a mention in this channel. */
  autoReply: boolean;
}

export interface AgentDetail {
  id: string;
  name: string;
  handle: string;
  role: string;
  instructions: string;
  model: string;
  ownerUserId: string | null;
  /** A role that answers for it instead of a person (absent from older servers). */
  ownerRoleId?: string | null;
  /** Null = platform key (Cloud). */
  credentialId: string | null;
  /** This month's spend over its budget (its own, else the workspace default), in %. */
  budgetUsedPercent: number;
  /** Admins only: its own budget; null = the workspace default. Absent for members. */
  monthlyBudgetUsd?: number | null;
  /** Admins only, when it follows the default: the workspace default budget. */
  defaultBudgetUsd?: number;
  tokensThisMonth: number;
  runsThisMonth: number;
  failuresThisMonth: number;
  /** This month's runs and failures per day of the month (UTC); only days with runs. */
  runsByDay: { day: number; runs: number; failed: number }[];
  pendingApprovals: number;
  channels: AgentChannel[];
  createdAt: string;
  /** "Quem pode editar", for who sees its details or its facts (absent from older servers). */
  editors?: AgentEditors;
  /** Its facts alone (as `Agent.factsOnly`); absent = no. */
  factsOnly?: boolean;
  /** Who made it, for who sees its details or facts (absent from older servers). */
  createdByUserId?: string | null;
  /** When its last run started, for who sees its details or facts (absent from older servers). */
  lastActivityAt?: string | null;
}

export interface Run {
  id: string;
  agentId: string;
  channelId: string;
  threadId: string;
  trigger: string;
  status: string;
  /** `waiting_input` because an admin paused every agent: it waits on nobody's answer (older servers: absent). */
  paused?: boolean;
  error: string | null;
  /** The error as a code (`run.budget_exceeded`…) and its values, to say it in the person's language. */
  errorCode?: string;
  errorParams?: Record<string, string>;
  /** Start of the message that started the run; empty when `private`. */
  what: string;
  /** The viewer isn't in the run's conversation: no `what` and no steps, only its numbers (older servers: absent). */
  private?: boolean;
  /** Started by one of the agent's routines, also when `private` (older servers: absent). */
  routine?: boolean;
  turns: number;
  /** Every input token, cache included. */
  inputTokens: number;
  /** How much of `inputTokens` was read from the prompt cache (older servers: absent). */
  cachedTokens?: number;
  outputTokens: number;
  createdAt: string;
  finishedAt: string | null;
  /** The GitHub repository it worked in (`owner/name`). */
  repo?: string | null;
  /** A GitHub repository it was refused (not in the agent's repositories). */
  deniedRepo?: string | null;
  /** It went on with another account than its agent's own, and why (absent: an older server). */
  accountSwitch?: RunAccountSwitch | null;
}

/** An account a run thought with: its id, and the name it went by then (with its owner's when not the agent owner's). */
export interface RunAccount {
  /** `OWN_SIGN_IN` (`@agenteschat/providers/plans`) for the computer's own sign-in, which goes by its computer's name. */
  id: string;
  name: string;
}

export interface RunAccountSwitch {
  /** The first account it left. */
  from: RunAccount;
  /** The last one it moved to. */
  to: RunAccount;
  /**
   * Its plan's limit, the pause line (99%) of long work, the paid extra usage `from` would go into, `from` busy with all
   * the runs it takes at once, `from` signed out, or `from` not answering the person who asked.
   */
  cause: "limit" | "line" | "extra" | "busy" | "signed_out" | "not_shared";
}

export interface RunStep {
  seq: number;
  kind: string;
  data: Record<string, unknown>;
  createdAt: string;
}

export interface UsageReport {
  since: string;
  /** Budget of agents without their own. */
  defaultAgentBudgetUsd: number;
  totalUsd: number;
  byKind: {
    kind: "agent" | "router" | "embedding" | "summary" | "image" | "video" | "voice";
    calls: number;
    partialCalls: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
  }[];
  agents: {
    agentId: string;
    handle: string;
    name: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    /** Its effective budget (own or the default). */
    monthlyBudgetUsd: number;
    budgetIsDefault: boolean;
    budgetUsedPercent: number;
  }[];
}

export interface RosterMember {
  type: AuthorType;
  id: string;
  name: string;
  handle: string | null;
  /** Agents: answers without a mention here. */
  autoReply: boolean | null;
  joinedAt: string;
}

/** `budget.warning` (80%) / `budget.exhausted` (100%), sent to the agent's owner. */
export interface BudgetEvent {
  type: "budget.warning" | "budget.exhausted";
  agentId: string;
  /** Share of the budget used (no money: owners may be members). */
  percent: number;
}

// ── Custom MCP servers (apps/server/src/routes/app/connectors-custom.ts) ─────

/** How a tool of a custom server may be used. A tool comes in with one (ADR 0016 addendum of 2026-12-09). */
export type ToolAccess = "read" | "write" | "approval";
/** An admin's decision on a tool: how it may be used, or `off` (never offered, not asked again). */
export type ToolDecision = ToolAccess | "off";

export interface CustomTool {
  name: string;
  /** As the server describes it. */
  description: string;
  /** The server's `readOnlyHint` annotation, when it sends one. */
  readOnlyHint: boolean | null;
  /** Our suggestion until an admin decides (read-only → read, destructive/write-like → approval, else write). */
  suggestedAccess?: ToolAccess | null;
  access: ToolDecision | null;
  /** The decision, else the suggestion. */
  level?: ToolDecision;
  /** Where the suggestion came from: the server's hints, the name's verb, or the judge (ambiguous names). */
  suggestionSource?: "annotation" | "verb" | "preset" | "judge" | "judge_failed" | null;
  /** Why we suggest it, as a code (`spends_money`, `unknown`…): `toolReview.reason.*`. */
  suggestionReason?: string | null;
  /** Deletes, sends, pays…: only "Pede aprovação" or "Desligada". */
  sensitive?: boolean;
  /** Its level was a guess (it came in asking for approval) and no one set it yet: the apps mark it "Nova". */
  pending?: boolean;
  off?: boolean;
  /** The readable name's parts (English words; the web says them in the person's language). */
  nameParts?: { verb: string | null; words: string[] };
  /** The resource it is about (`campaign`): tools are grouped by it. */
  subject?: string;
  /** Shown to people (approval cards, permissions), in pt-BR. */
  label: string;
  firstSeenAt: string;
}

export interface CustomServer {
  id: string;
  serverUrl: string;
  /** The account's name here ("Stripe (Acme)", "Stripe 2"): admins rename it. */
  label: string;
  /** The account as the provider names it ("Acme"), when it says. */
  accountLabel?: string | null;
  /** `client_credentials` (ADR 0270), `aws_role` (ADR 0271): one agent signs in as itself, on it alone (`agentIds`). */
  authType: "oauth" | "api_key" | "client_credentials" | "aws_role";
  /**
   * The request headers typed for it, by name (their values are never returned); empty when it has none, and for
   * who doesn't manage connectors. Older servers leave it out.
   */
  headerNames?: string[];
  /** The server's own icon, kept and served by the backend (`/api/app/connector-icons/…`); null = a monogram. */
  iconUrl?: string | null;
  /** A service through Composio (ADR 0107): its address means nothing to people. */
  via?: "composio";
  /** The one-click server it is at an address of one's own: its catalog id. */
  preset?: string;
  /** `needs_reconnect`: its Composio account stopped working; no tools until Reconectar. Older servers leave it out. */
  status?: "active" | "needs_reconnect";
  /** Why its tools couldn't be read the last time they were listed (short); null or absent when they were. */
  toolsError?: string | null;
  tools: CustomTool[];
  /** What routines can wait on from it (ADR 0130). Older servers leave it out. */
  events?: RoutineConnectorTrigger["event"][];
  /**
   * What the server says on how to use its tools (MCP's `instructions`), as agents read it: `cut` when it said more
   * than `maxChars`. Null when it says nothing, and for who doesn't manage connectors. Older servers leave it out.
   */
  instructions?: { text: string; cut: boolean; maxChars: number } | null;
  /** Agents granted its tools get `instructions` after their own. Older servers leave it out (on). */
  useInstructions?: boolean;
  /** Last time someone saved the tools' levels; null = never (the tools still work as they came in). */
  reviewedAt: string | null;
  createdAt: string;
  /**
   * A personal connection's person (ADR 0099 addendum): only they see its details and give it to agents, and agents
   * use it when they ask. Someone else's comes, to who manages connectors, with its name, service and person only.
   * Null (older servers leave it out): the team's.
   */
  ownerUserId?: string | null;
  /** A personal connection's agents (a grant of their own on it), in the list only; an agent's own connection's one. */
  agentIds?: string[];
}

/** The workspace's Composio calls this month (UTC): connectors and mailboxes together (ADR 0107 §7). */
export interface ComposioUsage {
  calls: number;
  /** The month's cap; null: none. */
  limit: number | null;
  /** `2026-11`. */
  month: string;
}

/** A request header an admin types for a server by address, sent with every request to it. */
export interface RequestHeader {
  name: string;
  value: string;
}

/** What connecting did: a new account, a new sign-in for one ("Reconectar"), or the same account again. */
export type ConnectOutcome = "connected" | "reconnected" | "same_account";

/**
 * A sign-in's page to open. `via: "computer"`: its vendor sends the sign-in back only to an app on the person's
 * computer, so it returns through the agentes.chat desktop app (ADR 0299); `pendingId` names it for `relayOpen` and
 * the `connector.relay.*` events.
 */
export interface OAuthStart {
  authorizeUrl: string;
  via?: "computer";
  pendingId?: string;
}

/**
 * A sign-in through the computer, as the person's screens hear it (ADR 0299): `arm`, the desktop apps listen for this
 * state's return (its SHA-256, hex); `ready`, one did on `device` (`busy`: another program holds its port there);
 * `open`, the one that answered `deviceId` opens the page in its computer's browser; `done`, it ended.
 */
export type RelayEvent =
  | { type: "connector.relay.arm"; pendingId: string; stateHash: string; expiresAt: string; name: string }
  | { type: "connector.relay.ready"; pendingId: string; device: string; deviceId: string; busy?: true }
  | { type: "connector.relay.open"; pendingId: string; deviceId: string; stateHash: string; authorizeUrl: string }
  | {
      type: "connector.relay.done";
      pendingId: string;
      connectionId?: string;
      outcome?: ConnectOutcome;
      /** Why it ended without connecting: a `connector_error` reason (`cancelled`, `connector.wrong_issuer`…). */
      error?: string;
    };

/** What connecting to a URL needs: OAuth (discovery + dynamic client registration) or an API key. */
export type CustomConnectStart =
  /** `outcome`: absent from an older server. */
  | { status: "connected"; server: CustomServer; outcome?: ConnectOutcome }
  | ({ status: "oauth" } & OAuthStart)
  /**
   * `not_approved`: it has OAuth but only lets in apps it approved, and agentes.chat isn't one yet. `detail`: how it
   * refused our registration, in its own words (`error: error_description`, short). `cimdUnreachable`: it would let in
   * this server's client ID metadata document, but `PUBLIC_URL` isn't a public https address it can fetch.
   */
  | { status: "needs_key"; reason?: "not_approved"; detail?: string; cimdUnreachable?: true };

/**
 * A workspace's own OAuth client (its app at the provider) for an MCP server that takes only clients it approved: one
 * per authorization server (`issuer`). Its secret is never returned.
 */
export interface OwnOAuthClient {
  /** The redirect URI to register in that app. */
  redirectUri: string;
  issuer: string;
  client: { clientId: string; hasSecret: boolean; scopes: string | null } | null;
}

// ── Knowledge (phase 5: apps/server/src/routes/app/knowledge.ts) ─────────────

export type SearchKind = "message" | "context_item" | "issue" | "file" | "wiki" | "action";

export interface SearchHit {
  kind: SearchKind;
  /** The message id, context item id, … */
  sourceId: string;
  channelIds: string[];
  title: string;
  snippet: string;
  score: number;
  createdAt: string;
  /** Message hits: who wrote it; action hits: the agent that did it. */
  author?: { type: AuthorType; id: string; name: string } | null;
  /** Message hits: the message (open it there) and its thread (null = the main timeline). */
  messageId?: string | null;
  threadId?: string | null;
  /** Message hits in a thread: its title (else its root message's first line); null on the main timeline. */
  threadTitle?: string | null;
  /** Message hits: a voice message (its snippet is empty, ADR 0100), a GIF or a sticker. `hitText` says which. */
  mediaKind?: MediaKind;
}

/** What a message has (ADR 0123): a link, a file, an image (an image file, a GIF, a sticker), a card. */
export type SearchHas = "link" | "file" | "image" | "card";
/** `relevance`: the best matches; `newest` / `oldest`: by date. */
export type SearchSort = "relevance" | "newest" | "oldest";

/** Search filters as the API takes them (ADR 0123; `lib/search-filters.ts` builds them from chips). */
export interface SearchFilterInput {
  in?: string[];
  fromUsers?: string[];
  fromAgents?: string[];
  mentionsUsers?: string[];
  mentionsAgents?: string[];
  has?: SearchHas[];
  author?: "person" | "agent";
  pinned?: boolean;
  /** ISO times: at or after, before. */
  after?: string;
  before?: string;
  sort?: SearchSort;
}

/**
 * `message.meta.teamChecks` (ADR 0064, server-made): outside actions the agent didn't repeat because the
 * team already did them. `agentId` null = it happened where the agent can't see: only "someone" and when.
 */
export interface TeamCheck {
  id: string;
  tool: string;
  /** What it touched, as people read it (`ana@acme.com`, `acme/app#212`). */
  targets: string[];
  matches: {
    agentId: string | null;
    agentName: string | null;
    channelId: string | null;
    channelName: string | null;
    summary: string | null;
    at: string;
  }[];
}

/** `message.meta.replyTo`: the message a quote reply answers, as it was when quoted (server-made). */
export interface ReplyRef {
  messageId: string;
  /** Its thread (null = the main timeline). */
  threadId: string | null;
  author: { type: AuthorType | "app"; id: string | null };
  authorName: string;
  excerpt: string;
  /** What it quotes was a GIF or a sticker (ADR 0091): the quote says so where its excerpt is empty. */
  media?: MediaKind;
  /** The original is gone: the server keeps nothing of it here. */
  deleted?: boolean;
  /** An outside post's address on its surface (`outsideQuotesOf`). */
  url?: string;
  /** Its author's profile there, read off `url`. */
  authorUrl?: string;
}

// ── GIFs and stickers in chat (ADR 0091) ──────────────────────────────────────

/** A message's media: a GIF or one of an agent's stickers. */
export type MediaKind = "gif" | "sticker" | "voice";

/**
 * `message.meta.voice` (ADR 0100): the message is this recording. `message.body` holds its words for the agents; people
 * read them only by opening them in the player.
 */
export interface MessageVoice {
  clipId: string;
  durationMs: number;
  /** The wave, from 0 to 1. */
  peaks: number[];
  /** When the recording goes. The server may also answer 410 `voice.expired` before that. */
  expiresAt?: string;
  /** No engine could make out the words: there are none to open. */
  noWords?: boolean;
  /**
   * Typed beside the take: `body` starts with it, then a blank line, then the words (`voiceParts`). Absent on a
   * message from before typed text could go with a take: its `body` is the words.
   */
  text?: string;
}

/** A recording I sent didn't become a message: nothing was said, or the conversation refused it. */
export interface VoiceDroppedEvent {
  type: "voice.dropped";
  clientId: string;
  channelId: string;
  reason: "silent" | "refused";
}

/** The agents' stickers, one animation per mood (`STICKER_MOODS` in `lib/media.ts`). */
export type StickerMood = "celebrate" | "love" | "deal" | "thinking" | "wow" | "dizzy" | "wave";

/** The GIF picker's chips (`GIF_CATEGORY_IDS` in `lib/media.ts`); the server searches each with its own words. */
export type GifCategory =
  | "celebrate"
  | "thanks"
  | "ok"
  | "applause"
  | "wow"
  | "coffee"
  | "good_morning"
  | "bye"
  | "friday"
  | "oops"
  | "thinking";

/** Which file of a GIF the server sends: a small one for the picker, the one a message shows, or a still frame. */
export type GifSize = "preview" | "full" | "still";

/** The most a GIF may be rated in the workspace: `g` (any age) or `pg` (up to 13). */
export type GifRating = "g" | "pg";

/** How often the workspace's agents follow a light reply with a sticker or a GIF. */
export type AgentMediaLevel = "never" | "sometimes" | "often";

/** `meta.media` of a GIF message: what the app needs to draw it, never a URL (the file comes from our server). */
export interface GifMedia {
  kind: "gif";
  provider: "giphy";
  id: string;
  /** The provider's title (outside text). */
  title: string;
  width: number;
  height: number;
}

/** `meta.media` of a sticker: each app draws it from the agent's look. */
export interface StickerMedia {
  kind: "sticker";
  agentId: string;
  mood: StickerMood;
}

/** `message.meta.media`: a message may have media and no text. */
export type MessageMedia = GifMedia | StickerMedia;

/** What `chat.post` takes for a message's media: the server looks a GIF up again and writes the real `meta.media`. */
export type PostMedia = { kind: "gif"; id: string } | { kind: "sticker"; agentId: string; mood: StickerMood };

/** A GIF the search found (`GET …/gifs`). */
export interface Gif {
  id: string;
  /** The provider's title (outside text). */
  title: string;
  /** Of the `full` file, in pixels. */
  width: number;
  height: number;
}

/** A page of GIFs; `next` is the offset of the next page (null: no more). */
export interface GifPage {
  gifs: Gif[];
  next: number | null;
}

/**
 * What a page says about itself (Open Graph / oEmbed), read by the server for a link in a message (ADR 0278): the
 * reader's app never opens the page to show its card. Outside text: shown as words, never as markup.
 */
export interface LinkPreview {
  /** The address asked for. */
  url: string;
  title: string | null;
  description: string | null;
  /** `og:site_name`, or the oEmbed provider's name. */
  siteName: string | null;
  /** https only, absolute: loaded from its site (ADR 0278 §7). */
  image: string | null;
  /** The page's declared icon, https only, absolute; null: none declared. The apps show `SiteIcon` (§9), never this. */
  icon: string | null;
}

/** A GIF search: free text, a category, or neither (what is trending); `lang` is the person's (two letters). */
export interface GifQuery {
  q?: string;
  category?: GifCategory | null;
  offset?: number;
  limit?: number;
  lang?: string;
}

/**
 * Act with undo (ADR 0037 round 2): what an agent changed with its reply,
 * shown as a receipt under the message. Say it with `agentActions.{kind}`
 * (pt-BR and en) and `params`. The same list as the engine's `AGENT_ACTION_KINDS`
 * (a test keeps them so), but a newer server can still send a kind this build doesn't know.
 */
export const AGENT_ACTION_KINDS = [
  "issue.created",
  "issue.updated",
  "issue.assigned",
  "memory.saved",
  "memory.updated",
  "memory.forgotten",
  "routine.created",
  "routine.updated",
  "routine.deleted",
  "channel.agent_added",
  "channel.lead_changed",
  "channel.created",
  "wiki.page_created",
  "wiki.page_edited",
  "thread.renamed",
  "thread.closed",
  "skill.created",
  "skill.updated",
  "skill.scope_changed",
  "agent.settings_changed",
  "pr.merged",
  "approval.unasked",
  "workspace.changed",
] as const;
export type AgentActionKind = (typeof AGENT_ACTION_KINDS)[number];

/**
 * The right hand's catalog actions this build can word (`workspace.changed` receipts, its cards): the engine's
 * `WORKSPACE_ACTIONS` (a test keeps them the same). A newer server's action reads the plain sentence.
 */
export const WORKSPACE_ACTION_IDS = [
  "create_role",
  "update_role",
  "delete_role",
  "move_role",
  "set_permission_holders",
  "set_member_roles",
  "set_channel_permissions",
  "set_my_status",
  "set_notifications",
  "set_my_timezone",
  "update_channel",
  "archive_channel",
  "channel_people",
  "delete_channel",
  "revoke_invitation",
  "resend_invitation",
  "set_invitation_roles",
  "decide_join_request",
  "stop_work",
  "continue_work",
  "update_workspace",
  "set_action_check",
  "set_computer_help",
  "set_approvals_level",
  "set_agent_approvals_level",
  "approve_always",
  "approve_always_off",
  "invite_people",
  "remove_ai_key",
  "track_kpi",
  "stop_kpi",
  "department",
  "duplicate_channel",
  "my_channel",
  "follow_thread",
  "routine_run",
  "routine_webhook",
  "update_connection",
  "disconnect",
  "set_connector_tools",
  "mailbox",
  "browser_profile",
  "database",
  "integration_app",
  "remove_oauth_client",
  "ai_key",
  "plan_settings",
  "approval",
  "my_cover",
  "right_hand_approvals",
  "invite_link",
  "suggest_person",
  "workspace_accent",
  "usage_limits",
  "sandbox_settings",
  "set_email_domain",
  "computer",
  "set_my_profile",
  "wiki_page",
  "drive_file",
  "skill_admin",
  "dashboard",
  "delete_issue",
  "calendar_event",
  "set_agent_email",
  "set_workspace_email",
] as const;

/** What the change was made to (link it: issue → Issues, wiki_page → Wiki, routine → Rotinas…). */
export interface AgentActionTarget {
  type:
    | "issue"
    | "memory"
    | "routine"
    | "channel"
    | "wiki_page"
    | "thread"
    | "skill"
    | "agent"
    | "repository"
    | "role"
    | "person"
    | "workspace";
  id: string;
  /** Issues. */
  number?: number;
  /** Issue, routine, wiki page or thread title; channel name (without `#`). */
  title?: string;
  /** Wiki pages. */
  slug?: string;
}

/**
 * Values for the sentence, by kind:
 * - `issue.created`: `number`, `title`
 * - `issue.updated`: `number`, `title`, `fields` (any of title, description, status, priority,
 *   assignees, labels, dueDate, criteria) and the new `status`, `priority`, `dueDate`, `labels`,
 *   `assigneeName`/`assigneeIsSelf`/`assigneeNames` for the fields that changed
 * - `issue.assigned`: `number`, `title`, `assigneeName` (who was given it, several joined; null when people only
 *   left it), `assigneeIsSelf`, `assigneeNames` (everyone who has it now); an older server sends `assigneeType` and
 *   `assigneeId` of the one assignee
 * - `memory.saved`: `text` (and `previousText` when it replaced one); `memory.updated`: `text`, `previousText`;
 *   `memory.forgotten`: `text`
 * - `routine.created`: `name`, `rule` (an `ApiRule`, said in the person's language), `schedule` (the server's
 *   English words, never shown), `active`; `scheduledFor` (ISO 8601): one action set for that time; `routine.updated`: `name`,
 *   `fields` (name, prompt, target, schedule, active, model), `active`, `schedule`
 * - `channel.agent_added`: `agentId`, `agentName`, `agentHandle`, `channel`
 * - `channel.lead_changed` (ADR 0095): `channel`, `agentId`, `agentName`, `agentHandle` (null: the channel has no
 *   responsible agent now), `self` (the agent made itself responsible), `previousAgentId`, `previousAgentName`
 * - `channel.created`: `name` (undo archives it)
 * - `pr.merged`: `repo`, and `number` (a pull request) or `ref` (a branch); nothing undoes it
 * - `approval.unasked`: `summary`, `people` (who it would have asked: they get Undo and "Ask me next time")
 * - `wiki.page_created` / `wiki.page_edited`: `title`, `slug`
 * - `thread.renamed`: `from`, `to`; `thread.closed`: `title`
 * - `agent.settings_changed` (ADR 0137): `agentName`, `fields`, `proposalId` (the right hand's card, applied by the
 *   person who clicked: Undo puts each setting back; or one row applied at once from what they asked, `fields` then
 *   `instructions`, `role` or `apps`, ADR 0092 §5)
 */
export type AgentActionParams = Record<string, string | number | boolean | null | string[] | ApiRule>;

export interface AgentAction {
  id: string;
  kind: AgentActionKind;
  agentId: string;
  messageId: string | null;
  /** The person the agent worked for: they, admins and the agent's owner may undo (see `lib/actions`). */
  requestedByUserId: string | null;
  target: AgentActionTarget;
  params: AgentActionParams;
  createdAt: string;
  /** Desfazer (or Refazer, once undone) works until then; every undo or redo moves it 5 minutes ahead. */
  undoableUntil: string;
  /** Set while undone ("Desfeito por …", Refazer). */
  undoneAt: string | null;
  undoneByUserId: string | null;
  redoneAt: string | null;
}

/** One line of "O que fez por você" (`GET …/agents/{id}/for-you`). */
export type AgentForYouItem =
  | { type: "action"; at: string; channelId: string; action: AgentAction }
  | {
      type: "file";
      at: string;
      file: { id: string; kind: ArtifactKind; title: string; channelId: string | null; threadId: string | null };
    }
  | {
      type: "approval";
      at: string;
      approval: {
        id: string;
        title: string;
        status: ApprovalStatus;
        channelId: string;
        /** Where its card is; null: the main timeline. */
        threadId: string | null;
        /** Pending, and the viewer may decide it ("espera seu ok"). */
        waitingOnYou: boolean;
      };
    };

/** What an agent did for the viewer: their receipts, its files where both are, approvals on them; newest first. */
export interface AgentForYou {
  items: AgentForYouItem[];
  /** Items since the first day of this month. */
  monthCount: number;
}

/**
 * The right hand's card of a workspace change (`workspace_action`): an action of its catalog (`create_role`…) for whoever
 * may make it, applied as them. Its receipt, with Desfazer, lands on the card's message.
 */
export interface WorkspaceActionCard {
  kind: "workspace_action";
  forUserId: string;
  params: {
    /** The sentence: `rightHand.action.{action}` with `words`; done, `agentActions.workspace.changed_{action}`. */
    action: string;
    input: Record<string, unknown>;
    words: Record<string, string>;
    /** The key its screen asks for (the server checks it again); null: anyone. */
    needs: Permission | null;
    why: string;
    /** The person it was for tried and the screen's own rule refused them: they send it on, not apply it. */
    refused?: boolean;
    /** It changes whoever applies it (their own status…): only the person it was for may. */
    self?: boolean;
    /** Dismissed because what it changes already was that way when someone applied it: nothing was done. */
    stale?: boolean;
  };
  state: "pending" | "applied" | "dismissed";
  decidedByUserId: string | null;
  decidedAt: string | null;
  /** Sent to whoever may ("Pedir a quem pode"). */
  askedAt?: string | null;
}

/** `GET …/action-cards/{messageId}`: the card where it is, for its conversation or the inbox it was sent to. */
export interface WorkspaceActionCardView {
  messageId: string;
  channelId: string;
  threadId: string | null;
  card: WorkspaceActionCard;
}

/** `POST …/messages/{messageId}/actions/undo` (Desfazer tudo). */
export interface UndoAllResult {
  /** The message's receipts now. */
  actions: AgentAction[];
  /** Changes that could not be undone, with the error code (`action.changed_since`, …). */
  failed: { id: string; code: string; message: string }[];
}

export interface ReactionCount {
  /** `+1` / `-1` on agent replies are feedback for the agent. */
  reaction: string;
  /** People and agents together. */
  count: number;
  /** People who reacted. */
  userIds: string[];
  /** Agents who reacted instead of replying (the `react` tool). Older payloads may lack it. */
  agentIds?: string[];
}

/** A memory change an agent made because a person asked, or a proposal it made (`memory.updated`). */
export interface MemoryUpdate {
  action: "remembered" | "forgot" | "updated" | "proposed";
  itemId: string;
  text: string;
  previousText?: string | null;
  requestedByUserId: string;
  /** Undo: `POST …/memories/{itemId}/revert`. Absent for proposals. */
  undo?: { method: "POST"; path: string };
  /** For `proposed`: the proposal to decide inline (a card of several: the first). */
  proposalId?: string;
  /** For `proposed`: every proposal on the card, one per agent and kind of change. */
  proposalIds?: string[];
  canDecide?: boolean;
}

/** Who a direct message is with. */
export type DmTarget = { agentId: string } | { userId: string };

/** A direct conversation (`GET …/dms`). */
/** Where another person of a DM stopped reading ("Visto"). */
export interface DmRead {
  userId: string;
  lastReadAt: string;
}

export interface DirectMessage {
  channelId: string;
  with: { type: AuthorType; id: string; name: string; handle: string | null };
  /** `meta`: a body the server wrote, shown in the reader's language (`previewBody`); `mediaKind`: a GIF or a sticker. */
  lastMessage: {
    id: string;
    /** A reply in the DM's thread. Absent for the main timeline and on older servers. */
    threadId?: string;
    body: string;
    meta?: PreviewMeta | null;
    mediaKind?: MediaKind | null;
    createdAt: string;
    authorType: string;
    /** I wrote it: the lists say "You:" before it. Absent from an older server and from a line heard live. */
    mine?: boolean;
    /** Who wrote it, on a line heard live (`channel.activity`), where `mine` is unknown. */
    authorId?: string | null;
  } | null;
  unread: number;
  /** Where the unread starts: when I last read it; null when I never did. Absent from an older server. */
  lastReadAt?: string | null;
  /** False until this person first reads it (server side, so on every device): the right hand waves then. */
  everRead?: boolean;
  /** When the DM began: where it sorts until its first message. Absent from an older server. */
  openedAt?: string;
}

/**
 * A question an agent asked (`ask_user`). Expected shape, to confirm when the
 * backend lands it: carried by `question.asked` and by the question message
 * (`meta.question` or `meta.questionId`).
 */
export interface AgentQuestion {
  id: string;
  agentId: string;
  channelId: string;
  /** The person message the agent's run answers (receipts: "esperando uma resposta"). */
  threadId: string | null;
  messageId: string | null;
  /** The run that asked: the receipt finds the message it answers (a channel question has no thread). */
  runId?: string | null;
  text: string;
  /** Buttons to answer with; null = free answer in the composer. */
  choices: string[] | null;
  /** The one person who may answer it; null or absent (an older server): anyone in the conversation. */
  requestedForUserId?: string | null;
  status: "open" | "answered";
  answer: string | null;
  answeredByUserId: string | null;
  /** When a person answered or skipped it; absent on a card an older server wrote. */
  answeredAt?: string | null;
  /** The agent took it back: it no longer needs an answer. */
  withdrawn?: true;
  /** A person (`answeredByUserId`) skipped it: the agent went on without an answer. */
  dismissed?: true;
  /**
   * `location`: the agent asked for the person's location (`ask_location`). Share sends it once
   * (`questions.shareLocation`), Decline skips it (`questions.dismiss`); `text` is what the agent said. Absent: a
   * question to answer.
   */
  kind?: "location";
  /**
   * A location question once shared: the place as the person's device named it, and whether the device gave only an
   * approximate point. `address` is null when the device named none (the web) or others read this conversation: the
   * place is the asker's alone, and `answer` is never sent for a location question.
   */
  sharedLocation?: { address: string | null; approximate: boolean } | null;
}

/** What a device sends to share its location once (`questions.shareLocation`). */
export interface SharedLocationInput {
  latitude: number;
  longitude: number;
  /** The point's accuracy radius, in meters. */
  accuracy: number;
  /** The place as the device's own geocoder named it (street and number, neighborhood, city); none on the web. */
  address?: string | null;
  /** The person allowed only an approximate location (iOS Precise off, Android coarse only). */
  approximate?: boolean;
}

/**
 * Where a secret goes on the agent's computer (ADR 0027): a variable of its commands, a file in its folder, or
 * (`site`) only its browser's typing on that site (`https://host`), never its commands.
 */
export type SecretTarget = { kind: "env" } | { kind: "file"; path: string } | { kind: "site"; site: string };

/**
 * An agent asked a person for a secret for its computer (`request_secret`,
 * ADR 0027): carried by `meta.secretRequest` and `secret.requested` /
 * `secret.updated`. Never the value.
 */
export interface SecretRequest {
  id: string;
  agentId: string;
  channelId: string;
  threadId: string | null;
  messageId: string | null;
  /** The only person who can answer. */
  requestedForUserId: string;
  /** The agent's own name for it, for the box's binding: never shown. */
  name: string;
  /** What people read, in the agent's words. Null or absent: `secretLabel` derives one. */
  label?: string | null;
  purpose: string;
  target: SecretTarget;
  /** For a browser password: the only site it may be typed on (`https://host`). */
  site?: string | null;
  /** The connected machine that holds it. */
  machineId: string | null;
  /** The computer's key for this request; null once it is closed. */
  publicKey: string | null;
  status: "pending" | "delivered" | "declined" | "expired" | "canceled";
  expiresAt: string;
  deliveredAt: string | null;
  removed: boolean;
  /** The agent took it back: it no longer needs it. */
  withdrawn?: true;
  /** Why it closed with nobody answering. Null or absent: answered, expired, or closed before this was kept. */
  endReason?: "run_stopped" | "withdrawn" | "person_left" | "superseded" | "computer_changed" | null;
  /** The newer request that took its place. */
  supersededBy?: string | null;
  /** The agent already held this name on this computer: a delivery replaces that value. */
  replaces?: boolean;
  /**
   * A site's password: the username the agent will type with it, prefilled in the card's "Save to the Vault"
   * (ADR 0144). Absent on cards from before the Vault.
   */
  username?: string | null;
  /** A verification code: how many digits (one box each). Never saved to the Vault. Null or absent otherwise. */
  codeDigits?: number | null;
  /** Several logins and keys in one card, each answered into the Vault (`secrets.answerItem`). Absent for one secret. */
  items?: SecretRequestItem[];
}

/** One of a request's `items`: what the card asks, step by step, and how the person answered it. */
export interface SecretRequestItem {
  name: string;
  kind: "login" | "key";
  label: string | null;
  /** A login's site (`https://host`). */
  site: string | null;
  username: string | null;
  purpose: string;
  /** Where the person gets it (the provider's page). */
  help: string | null;
  /** `shared`: the Vault already shared it with the agent, so the card leaves it out. */
  state: "saved" | "skipped" | "shared" | null;
}

/** A secret on an agent's computer, by name (the agent page). */
export interface AgentSecret {
  /** What removing it goes by, never shown: people read `label`. */
  name: string;
  label: string;
  target: SecretTarget;
  machineId: string | null;
  deliveredAt: string;
  deliveredByUserId: string;
}

/** The value sealed in the browser to the request's key (`lib/secret-box.ts`). */
export interface SecretBox {
  v: 1;
  epk: string;
  iv: string;
  ct: string;
}

// ── Automatic browser verification (`GET/PUT …/captcha`, `POST …/captcha/{id}/cancel`) ──

/** Workspace policy facts only. Provider configuration and response bodies stay on the server. */
export interface CaptchaPolicy {
  enabled: boolean;
  fallback: boolean;
  /** Empty means every HTTPS site. A non-empty list is the workspace's optional restriction. */
  domains: string[];
  disclosures: string[];
  providerConfigured: boolean;
  monthlyCapNanoUsd: number;
  dailyCapNanoUsd: number;
  maxAttemptsPerChallenge: number;
  maxAttemptsPerRun: number;
  concurrency: number;
  minimumScore: number;
  version: number;
}

export type CaptchaPolicyPatch = Partial<Omit<CaptchaPolicy, "providerConfigured" | "version">> & {
  providerConfigId?: string | null;
};

export interface CaptchaUsage {
  capNanoUsd: number;
  spentNanoUsd: number;
  reservedNanoUsd: number;
  remainingNanoUsd: number;
  attempts: number;
  accepted: number;
  rejected: number;
  pending: number;
}

export interface CaptchaSettings {
  policy: CaptchaPolicy;
  usage: CaptchaUsage;
}

/** Where one automatic verification stands, as its run's conversation hears it. Never its provider, token or charge. */
export interface CaptchaAttemptView {
  attemptId: string;
  runId: string;
  agentId: string;
  /** `solving` while it is open; then how it ended. */
  phase: "solving" | "passed" | "needs_person" | "cancelled" | "failed";
  /** Still `solving`, but its form went: the site's answer is awaited. */
  sent?: true;
}

export interface CaptchaCancellation {
  state: string;
  cancellationRequested: boolean;
}

// ── File storage (expected: `GET/PUT …/storage`, `POST …/storage/test`, `…/storage/migrate`) ──

export type StorageKind = "agentes" | "s3";

/** The service an admin picked when connecting their own storage: which steps the app shows. */
export type StorageProvider = "r2" | "s3" | "b2" | "other";

/** What an admin types for "Your own storage". Keys empty = keep the stored ones. */
export interface S3Input {
  /** Null from settings saved before the app said it (older servers leave it out). */
  provider?: StorageProvider | null;
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string | null;
  pathStyle: boolean;
  accessKeyId?: string;
  secretAccessKey?: string;
}

/**
 * Where the server keeps the files of workspaces without a bucket of their own: its disk, its database or the bucket
 * its operator set. `folder`: that disk's folder, absolute, only where the server isn't in a container.
 */
export interface StoragePlatform {
  kind: "disk" | "database" | "bucket";
  folder: string | null;
}

/** What the workspace's files take, summed from the sizes recorded as they were written. */
export interface StorageUsage {
  /** On this server's storage (`platform`), files in the trash left out. */
  platformBytes: number;
  /** In the workspace's own buckets, the trash left out too. */
  ownBucketBytes: number;
  /**
   * The disk holding this server's files folder: its size and what is free. Null without a folder, and on the Cloud,
   * where that disk is every workspace's.
   */
  disk: { sizeBytes: number; freeBytes: number } | null;
}

export interface StorageConfig {
  kind: StorageKind;
  /** The bucket in use (keys never come back: only their last characters). */
  s3: (Omit<S3Input, "accessKeyId" | "secretAccessKey"> & { accessKeyIdHint: string; secretHint: string }) | null;
  migration: StorageMigration | null;
  platform: StoragePlatform;
  /** Absent from an older server. */
  usage?: StorageUsage;
}

export type StorageStep = "write" | "read" | "list" | "delete";

export interface StorageTestResult {
  ok: boolean;
  /** `code`: the failure's stable code (`storage.permission`…), absent from an older server. */
  steps: { step: StorageStep; ok: boolean; error?: string | null; code?: string | null }[];
}

export interface StorageMigration {
  status: "running" | "failed" | "done";
  copied: number;
  total: number;
  error?: string | null;
}

// ── Artifacts (expected: `…/artifacts`, events `artifact.created` / `artifact.updated`, `meta.artifacts`) ──

export type ArtifactKind =
  | "document"
  | "table"
  | "diff"
  | "diagram"
  | "html"
  | "file"
  | "block"
  | "poll"
  | "choices"
  /** Live files people and agents edit together (ADR 0196): their content here is a small preview. */
  | "spreadsheet"
  | "slides"
  | "canvas";

/**
 * An uploaded file as is (ADR 0025): metadata only; the bytes come from the
 * download link. `text`: small UTF-8 text files only.
 */
export interface ArtifactFileContent {
  kind: "file";
  name: string;
  contentType: string;
  /** Bytes. */
  size: number;
  sha256: string;
  text?: string;
  /** A picture's own size (pixels), when the server read it: its box has its proportions before it loads. */
  width?: number;
  height?: number;
  /** An audio file's wave and length, once an app measured it. */
  wave?: FileWave;
}

/** An audio file's wave (0–1 per bar) and its length. */
export interface FileWave {
  peaks: number[];
  durationMs: number;
}

export interface ArtifactAuthor {
  type: "agent" | "person";
  id: string;
}

/** One file of a code change: a unified patch (`@@ -1,3 +1,4 @@` hunks). */
export interface ArtifactDiffFile {
  path: string;
  patch: string;
}

export type ArtifactContent =
  /**
   * A document (ADR 0200): a live file, sent as its whole text in Markdown (what the apps show until they edit it
   * live) and its card's preview.
   */
  | { kind: "document"; markdown: string; preview?: DocumentPreview }
  | { kind: "table"; columns: string[]; rows: string[][] }
  | { kind: "diff"; files: ArtifactDiffFile[] }
  | { kind: "diagram"; mermaid: string }
  | { kind: "html"; html: string }
  /**
   * Parts the apps draw (`spec`, checked and drawn by `@agenteschat/ui/blocks/spec`), or the agent's own page (`html`),
   * which runs only when a person asks (ADR 0113). Exactly one of the two.
   */
  | { kind: "block"; spec?: Record<string, unknown>; html?: string; subtitle?: string }
  | { kind: "poll"; question: string; options: string[]; multiple: boolean }
  /** `goOn`: the agent went on with the recommended options; another pick redoes the work. */
  | { kind: "choices"; questions: ChoiceQuestion[]; goOn?: true }
  | ArtifactFileContent
  | ArtifactLiveContent;

/**
 * A live file's content (ADR 0196 §7): the small preview cards and the Drive draw (the top-left cells, the first slide,
 * the canvas's first shapes), never the whole document, which only the room (`useLiveRoom`) holds.
 */
export type ArtifactLiveContent =
  | { kind: "spreadsheet"; preview: SheetPreview }
  | { kind: "slides"; preview: SlidesPreview }
  | { kind: "canvas"; preview: CanvasPreview };

/** One question of a choice card (ADR 0124): its options show as 1, 2, 3…, then "Outra resposta". */
export interface ChoiceQuestion {
  question: string;
  /** `recommended`: the agent's pick, at most one per question. */
  options: { label: string; description?: string; recommended?: true }[];
}

/**
 * A choice card's answer, once someone picked (`choices.updated`): the option of each question, in order; one past a
 * question's last option is a written answer, its text in `others` at that place.
 */
export interface Choices {
  id: string;
  answer: {
    userId: string;
    picks: number[];
    messageId: string | null;
    at: string;
    others?: (string | null)[];
  } | null;
}

/** Who set a block's value last; `drawn`: the server picked it among that many options. */
export interface BlockChange {
  by: string;
  name: string;
  at: string;
  drawn?: number;
}

/** What a live block shows, the same for everyone in its conversation (ADR 0113). */
export interface BlockState {
  id: string;
  version: number;
  state: Record<string, unknown>;
  changes: Record<string, BlockChange>;
  /** Goes up on every change: the newest one wins. */
  rev: number;
}

/** One person's mark in a poll: a row per option they chose. */
export interface PollVote {
  userId: string;
  option: number;
}

/** A vote among the people of a conversation (ADR 0113); its question and options are the artifact's content. */
export interface Poll {
  id: string;
  closesAt: string;
  closedAt: string | null;
  /** How many people can answer. */
  people: number;
  votes: PollVote[];
}

export interface Artifact {
  id: string;
  kind: ArtifactKind;
  title: string;
  /** Latest version number (1, 2, …). */
  version: number;
  channelId: string | null;
  threadId: string | null;
  createdBy: ArtifactAuthor;
  updatedBy: ArtifactAuthor;
  createdAt: string;
  updatedAt: string;
  /** The viewer may save new versions (documents and tables; uploaded files by uploading again). */
  canEdit: boolean;
  /** HTML: render only in a sandboxed iframe (we always do). */
  untrusted: boolean;
  /** The creator, who asked the agent, the agent's owner and admins may delete it. */
  canDelete?: boolean;
  /** False for a block or a poll, which live in their conversation until someone keeps a block (ADR 0113). */
  inDrive?: boolean;
  /** Who can see it, from the conversation it came from (ADR 0111). */
  audience: ArtifactAudience;
  /** Who sees it on top of that conversation (ADR 0157); absent from an older server. */
  sharing?: ArtifactSharing;
  /** Who sees and who edits it, people, roles and agents (ADR 0202); absent from an older server. */
  access?: ArtifactAccess;
  /** What its access lets me do (ADR 0202): `view` is read only; absent from an older server (edit). */
  myAccess?: "view" | "edit";
  /**
   * I may change `sharing`: it lives in a conversation not everyone reads, and I read it there; or it is a file of the
   * Drive itself (ADR 0157, amendment 2026-11-17), and I made it or I'm an administrator.
   */
  canShare?: boolean;
  /** The Drive folder it is in; null = the top level. Absent from an older server. */
  folderId?: string | null;
  /** A live file's conversation (ADR 0199), once someone opened or wrote in it; null until then and for other kinds. */
  conversation?: FileConversation | null;
}

/** Where a live file's conversation lives (ADR 0199): the chat's routes read and post to this thread. */
export interface FileConversationRef {
  channelId: string;
  rootId: string;
}

/** A live file's conversation as its page shows it: its messages, who took part, an agent at work now. */
export interface FileConversation extends FileConversationRef {
  count: number;
  lastAt: string | null;
  /** The first ones to write, oldest first (at most 5). */
  participants: Actor[];
  working: boolean;
}

/** A live file's conversation with something I haven't read (`GET …/unread-files`, ADR 0199). */
export interface UnreadFile {
  artifactId: string;
  /** Replies I haven't read: every one where I follow the conversation, else only those that mention me. */
  unread: number;
  mentions: number;
}

/**
 * A place I was (`GET …/recents`), on any device, by my own last action: a channel, a DM, a thread, or the chat of a
 * task, a file or a code session.
 */
export interface RecentPlace {
  kind: "channel" | "dm" | "thread" | "task" | "file" | "code";
  channelId: string;
  /** A thread's root message; null for every other kind. */
  threadId: string | null;
  /** The thread's, task's, file's or session's title, or the channel's name; null for a DM (`with` names it). */
  title: string | null;
  /** Where a thread lives; null in a DM. */
  channelName: string | null;
  /** The other one of a DM, or of the DM a thread lives in. */
  with: { type: "person" | "agent"; id: string; name: string } | null;
  issueNumber: number | null;
  artifactId: string | null;
  codeSessionId: string | null;
  at: string;
  did: "wrote" | "read";
  lastMessage: {
    author: { type: "person" | "agent" | "app"; id: string | null };
    excerpt: string;
    meta: PreviewMeta | null;
    mediaKind: string | null;
    createdAt: string;
    mine: boolean;
  } | null;
  /** Someone wrote there after my last action. */
  unread: boolean;
}

/** A bearer link is returned only to someone who can change sharing. */
export interface DriveLink {
  id: string;
  url: string;
  /** Dedicated signed-out viewer. Older servers only provide the short address. */
  viewUrl?: string;
  expiresAt: string | null;
}
export type DriveLinkTarget = { artifactId: string };
export interface DriveLinkInspection {
  title: string;
  count: number;
  snapshot: string;
  link: DriveLink | null;
  /** Whoever runs the server ended the file's link: it can't get another (`restrictionLine`). Absent: older servers. */
  ended?: { reason: string | null; cloud?: true } | null;
}

/** A Drive folder: every one in the workspace sees it; a file in it keeps its own visibility. */
export interface DriveFolder {
  id: string;
  name: string;
  /** Null: at the Drive's top level. */
  parentId: string | null;
  createdBy: ArtifactAuthor;
  createdAt: string;
  updatedAt: string;
}

/**
 * Who sees a file past where it lives (ADR 0157): nobody more (`conversation`), the people and roles listed and
 * administrators (`people`), or the whole workspace (`everyone`). A file of the Drive itself lives with its maker, so
 * `conversation` is its maker alone (and administrators).
 */
export interface ArtifactSharing {
  mode: "conversation" | "people" | "everyone";
  userIds: string[];
  roleIds: string[];
}

/** What someone may do with a file (ADR 0202). */
export type AccessLevel = "none" | "view" | "edit";

/** Someone named on a file's access: a person, a role or an agent by id. */
export interface ArtifactAccessRow {
  id: string;
  level: "view" | "edit";
}

/**
 * Who sees and who edits a file (ADR 0202), row by row as Compartilhar shows it: who reads it where it lives (`place`:
 * a conversation's readers; a file of the Drive itself has its maker, who always edits), the whole workspace, people,
 * roles, every agent (a file of the Drive) or the agents where it lives, and agents by name. Administrators always see
 * and edit. `limited`: someone who sees it only reads it.
 */
export interface ArtifactAccess {
  place: "view" | "edit";
  workspace: AccessLevel;
  users: ArtifactAccessRow[];
  roles: ArtifactAccessRow[];
  agents: AccessLevel;
  agentRows: ArtifactAccessRow[];
  limited: boolean;
}

export type ArtifactAudience =
  | { kind: "workspace" }
  /**
   * A public channel's files: anyone in the workspace may open them. `outside`: I don't read the channel, the file was
   * shared with me (ADR 0157), so there's no way into it.
   */
  | { kind: "channel"; name: string; private: boolean; outside?: true }
  /**
   * `with`: the other participant of the DM; `gone`: an archived agent or a person who left (the DM can't open).
   * `between`: I'm not in it, the file was shared with me (ADR 0157): its sides, no `with`, no way into it.
   */
  | { kind: "dm"; with: ArtifactAuthor | null; gone?: true; between?: ArtifactAuthor[] };

/** `GET …/artifacts-trash`: deleted files, kept for 30 days. */
export interface TrashedArtifact extends Artifact {
  deletedAt: string;
  /** After this it can't be restored (409 `artifact.purged`). */
  purgeAt: string;
}

export interface ArtifactVersion {
  version: number;
  author: ArtifactAuthor;
  /** "Corrigi os números de março". */
  note: string | null;
  createdAt: string;
}

/** An artifact at one version, with its content. */
export interface ArtifactDetail extends Artifact {
  /** The version shown (may be older than `version`). */
  shownVersion: number;
  content: ArtifactContent;
  /** It keeps versions (a history, "Enviar nova versão"): false for a snapshot such as a screenshot (ADR 0019). */
  versioned?: boolean;
}

/** `message.meta.artifacts`: what the agent created or changed in that reply. */
export interface ArtifactRef {
  id: string;
  version?: number;
  /** The file was deleted: the card shows "Arquivo removido". */
  deleted?: boolean;
  title?: string;
  /** A picture's size (pixels), when the server knew it: its card has its box before the file's details load. */
  width?: number;
  height?: number;
  /**
   * An uploaded file's name, type and bytes (servers from 2026-11 on): a picture or a video shows from these alone,
   * with no request for the file's details first.
   */
  name?: string;
  contentType?: string;
  size?: number;
  /** A phone's recording or screenshot an agent took (ADR 0215 §18): in a code session it opens as a session tab. */
  capture?: ArtifactCapture;
}

/** A phone's capture (`ArtifactRef.capture`): a recording, `seconds` long, or a screenshot, and of which phone. */
export interface ArtifactCapture {
  kind: "video" | "screenshot";
  phoneId: string;
  /** The phone's name when it was taken. */
  device: string;
  seconds?: number;
}

/** A file's capture, when it is a phone's recording or screenshot with every part it needs; null otherwise. */
export function captureOf(ref: ArtifactRef): ArtifactCapture | null {
  const c: unknown = ref.capture;
  if (!c || typeof c !== "object") return null;
  const { kind, phoneId, device, seconds } = c as Record<string, unknown>;
  if (kind !== "video" && kind !== "screenshot") return null;
  if (typeof phoneId !== "string" || !phoneId || typeof device !== "string") return null;
  const capture: ArtifactCapture = { kind, phoneId, device };
  if (typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0) capture.seconds = seconds;
  return capture;
}

/**
 * What a page of messages carries for its cards (`include=cards`): each live block, vote and question card at the
 * version shown, with its state, so the cards draw whole on the first paint.
 */
export interface MessageCards {
  /** The cards' files, and the files the messages attach (the newest 40), each as its own read gives it. */
  artifacts: ArtifactDetail[];
  polls: Poll[];
  choices: Choices[];
  blocks: BlockState[];
  /** The approvals the messages' cards ask for, each as its own read gives it. Absent from an older server. */
  approvals?: Approval[];
}

export interface ArtifactFilters {
  /** Words in the title, the text or the conversation's name. */
  q?: string;
  kind?: ArtifactKind;
  /** Any of these kinds. */
  kinds?: ArtifactKind[];
  channelId?: string;
  /** In any of these conversations. */
  channelIds?: string[];
  author?: ArtifactAuthor;
  /** `author` made or changed it (any version), not only made it. */
  changed?: boolean;
  /** Made or last changed by any of them. */
  authors?: ArtifactAuthor[];
  /** Made by an agent or by a person. */
  who?: "agents" | "people";
  /** Newest update first (default), by name, or by kind. */
  sort?: "recent" | "name" | "kind";
  /** In this Drive folder; null = the top level; absent = anywhere. */
  folderId?: string | null;
  /** Page size override (defaults to 100 on the server). */
  limit?: number;
  /** Pass false to omit kind counts on the first page when only the rows are shown (e.g. recent files). */
  counts?: boolean;
}

/** A page of the Drive: the next one starts at `nextCursor`; the first also counts the files per kind. */
export interface ArtifactPage {
  artifacts: Artifact[];
  nextCursor: string | null;
  /** First page only (older servers leave it out): how many files each kind has for the filters, kinds left out. */
  counts?: Partial<Record<ArtifactKind, number>>;
}

/** Channel event: an artifact was created or got a new version. */
export type ArtifactEvent = {
  type: "artifact.created" | "artifact.updated";
  channelId: string;
  artifact: Artifact;
};

// ── Issues, routines and calendar ───────────────────────────────────────────

/** A person or an agent (issues, routines, calendar). */
export type Actor = ArtifactAuthor;

export type IssueStatus = "todo" | "in_progress" | "in_review" | "done" | "canceled";
export type IssuePriority = "low" | "normal" | "high";

export interface IssueCriterion {
  id: string;
  text: string;
  done: boolean;
  /** Who checked it (an agent shows its face next to it). */
  doneBy?: Actor | null;
}

/**
 * The assigned agent's work on an issue, from its runs: live (`running`,
 * waiting on a person) or `stalled` (in progress with the agent, no run alive).
 */
export interface IssueWork {
  agentId: string;
  runId: string | null;
  state: "running" | "waiting_approval" | "waiting_input" | "stalled";
  /** The live run is a routine's: stopped, it can't be continued. */
  background?: boolean;
  since: string;
  /** The run's last tool calls, oldest first; a computer command's check says when it was refused or waits. */
  steps: { tool: string; detail?: string; at: string; outcome?: "refused" | "waiting" }[];
  reason?: "failed" | "canceled" | "budget";
}

export interface Issue {
  id: string;
  /** Per organization: #131. */
  number: number;
  title: string;
  description: string;
  status: IssueStatus;
  /** Its board column, always one of its stage. */
  columnId: string | null;
  /** Order inside the column, lowest first. */
  boardRank: number;
  priority: IssuePriority;
  /** Its one project, or none (a server from before projects sends nothing). */
  project?: IssueProjectRef | null;
  /** Who does it, people and agents, in order; empty when nobody. */
  assignees: Actor[];
  labels: string[];
  /** Day only, `YYYY-MM-DD`. */
  dueDate: string | null;
  criteria: IssueCriterion[];
  createdBy: Actor;
  /** Where it came from: "a partir de uma mensagem no #produto". */
  source:
    | { type: "manual" }
    | { type: "message"; channelId: string; messageId: string }
    | { type: "agent"; agentId: string; workId?: string; channelId?: string; messageId?: string }
    | { type: "webhook"; provider: string };
  /** The channel it lives in (from a message, or chosen). */
  channelId: string | null;
  /**
   * Who sees it besides administrators (ADR 0151). `channelId`: those people are whoever is in that conversation now.
   * Absent on an older server: as `everyone`.
   */
  audience?: { mode: "everyone" | "people"; userIds: string[]; channelId: string | null };
  pullRequests: { number: number; url: string; openedBy: Actor | null }[];
  /** The GitHub issue or pull request it is about: only a link, nothing syncs. */
  githubUrl: string | null;
  artifacts: { id: string; title: string; createdBy: Actor }[];
  /** Visible open work linked to this task by a handoff or a child assignment. */
  downstream?: {
    number: number;
    title: string;
    agentId: string;
    state: "running" | "waiting_approval" | "waiting_input" | "in_review";
  }[];
  work?: IssueWork | null;
  /** Background work stopped on something (ADR 0121): a badge, the card stays in its stage. */
  blocked?: { reason: string; since: string; text?: string } | null;
  /** The agent's background work this card tracks: its plan, last update and line (ADR 0121). */
  backgroundWork?: WorkView | null;
  /** Its conversation (ADR 0145), once opened or written: a thread of its own channel. */
  conversation?: IssueConversation | null;
  /** The issue this one is a sub-issue of. */
  parentIssueId?: string | null;
  /**
   * "Depois de": the task this one waits on; its first agent starts on its own when that one is done. `title` is null
   * when that task reaches fewer people. Absent on an older server.
   */
  after?: { id: string; number: number; title: string | null; status: IssueStatus } | null;
  /** On the detail: its sub-issues. */
  subIssues?: { id: string; number: number; title: string; status: IssueStatus; assignees: Actor[] }[];
  /** When it last changed, once nobody touched it for a month and nothing holds it. Absent on an older server. */
  idleSince?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Where a task's conversation lives (ADR 0145): the chat's routes read and post to this thread. */
export interface IssueConversationRef {
  channelId: string;
  rootId: string;
}

/** A task's conversation as its card and dialog show it: its messages, who took part, an agent at work now. */
export interface IssueConversation extends IssueConversationRef {
  count: number;
  lastAt: string | null;
  /** The first ones to write, oldest first (at most 5). */
  participants: Actor[];
  working: boolean;
}

export interface IssueActivity {
  id: string;
  kind: "comment" | "event";
  author: Actor;
  /** Comment body, or the event in words ("asked Ada to implement"; English, the fallback). */
  text: string;
  /** Machine form of an event (`status_changed`, `assigned`, `agent_asked`, …). */
  event?: string;
  /** An `assigned` event: who was put on the task, or taken off it (`textCode` `unassigned`). */
  assignee?: Actor;
  /**
   * The event in the app's words: `issues.event.{textCode}` with `textParams`. `textParams.login`: the GitHub account
   * that did it, nobody's here: its name goes where the author's would.
   */
  textCode?: string;
  textParams?: Record<string, string>;
  /** The system moved it on its own (the agent's runs, a linked PR). */
  auto?: boolean;
  /** Files attached to a comment (Drive). */
  attachments?: { id: string; title: string }[];
  createdAt: string;
}

export interface IssueInput {
  title: string;
  description?: string;
  criteria?: string[];
  assignees?: Actor[];
  priority?: IssuePriority;
  dueDate?: string | null;
  labels?: string[];
  projectId?: string | null;
  githubUrl?: string | null;
  /** Drive files uploaded from the new-issue box (only on create): linked to the issue. */
  attachmentIds?: string[];
  /** Who sees it (ADR 0151). Left out: the whole workspace. */
  audience?: AudienceChoice;
}

export type IssuePatch = Partial<
  Pick<
    Issue,
    "title" | "description" | "status" | "priority" | "assignees" | "dueDate" | "labels" | "boardRank" | "githubUrl"
  >
> & {
  /** Move to a board column: the issue takes that column's stage. */
  columnId?: string;
  /** Null takes it out of its project. */
  projectId?: string | null;
  /**
   * The whole list of acceptance criteria, in order (edited in place): an `id` keeps that criterion and its check,
   * one without is new, one left out is removed.
   */
  criteria?: { id?: string; text: string }[];
  /** Files to take off the task ("Anexos" ×): they stay in the Drive. */
  removeFiles?: string[];
  /** "Depois de": the task this one waits on; null takes the order off. */
  afterIssueId?: string | null;
};

/** A task's project as its card shows it: a name and one of the roles' colors. Archived: offered to no new task. */
export interface IssueProjectRef {
  id: string;
  name: string;
  color: string;
  archived: boolean;
}

/** A project in the projects menu, with the open tasks in it that I see. */
export interface IssueProject extends IssueProjectRef {
  open: number;
}

/** The projects by name (archived last) and how many of my open tasks have none. */
export interface IssueProjects {
  projects: IssueProject[];
  unfiled: number;
}

/** A board column: it sits in a fixed stage; `name` null shows the stage's own name. */
export interface IssueColumn {
  id: string;
  stage: IssueStatus;
  name: string | null;
  position: number;
}

export type RoutineEvent =
  | "sentry.issue_created"
  | "github.pr_opened"
  | "github.pr_updated"
  | "github.pr_comment"
  | "github.pr_closed"
  | "issue.created"
  | "issue.updated"
  | "deploy.succeeded"
  | "telegram.message";

/** Which pull requests and comments fire a GitHub pull request routine (the engine's `GitHubRoutineFilter`). */
export interface GitHubRoutineFilter {
  /** `owner/name` or `owner/*`; empty: every repository the agent may use. */
  repos: string[];
  /** Pull requests our agents opened (with `prAuthors`: either). */
  byOurAgents: boolean;
  /** GitHub usernames whose pull requests count; empty: anyone's. */
  prAuthors: string[];
  /** Members (user ids) whose comments count, by their GitHub sign-in; empty: people with write access to the repository. */
  commentAuthors: string[];
  /** At least one changed file matches one of these; empty: any file. */
  paths: string[];
  /** Changed files that don't count. */
  ignorePaths: string[];
  /** A fork's pull requests are left out. */
  sameRepoOnly: boolean;
  /** Runs per pull request a day, at most. */
  maxRunsPerPr: number;
}

/**
 * The rule as the API sends it: monthly/yearly positions are in `byWeekday`
 * ("2TU", "-1FR"); yearly may carry `byMonth`; `"once"` means no repeat.
 */
export interface ApiRule {
  freq: "once" | "hourly" | "daily" | "weekly" | "monthly" | "yearly";
  interval?: number;
  byWeekday?: string[];
  byMonthDay?: number[];
  byMonth?: number[];
  /** Which of the days it names: the server keeps a list, also of one (`[-1]`). */
  bySetPos?: number | number[] | null;
  times?: string[];
  timezone: string;
  start?: string | null;
  until?: string | null;
  count?: number | null;
}

/** `POST …/routines/parse-rule` and `…/describe-rule`. */
export type RuleInfo =
  | { ok: true; rule: ApiRule; description: string; cron: string; nextRuns: string[] }
  /** `code`: stable, for the app to say it in the UI language (`error` is the English fallback). */
  | { ok: false; error: string; code?: string };

export type RoutineTrigger =
  | {
      type: "schedule";
      /** Set when it was written as a phrase; routines made with the picker have only `rule`. */
      phrase?: string | null;
      rule?: ApiRule | null;
      cron: string;
      timezone: string;
      description: string;
    }
  /**
   * `github`: a pull request event's filters, the defaults filled in. `lacks`: what keeps a Telegram one from starting,
   * no `bot` its creator may use or its agent's `access` to one. Null (older servers leave it out): nothing.
   */
  | { type: "event"; event: RoutineEvent; github?: GitHubRoutineFilter; lacks?: "bot" | "access" | null }
  /** A one-off (reminders, "amanhã às 9h"): fires once at `at`, then the routine is inactive. */
  | { type: "once"; at: string; timezone: string; description: string }
  | RoutineEmailTrigger
  | RoutineWebhookTrigger
  | RoutineConnectorTrigger;

/** A connector's event (ADR 0130): "Quando chegar um e-mail no MillionSend", from an inbox or all of them. */
export interface RoutineConnectorTrigger {
  type: "connector";
  connectionId: string;
  event: "millionsend.email.received";
  /** Null: every inbox of the team. */
  inboxId: string | null;
  /** `to`: the inbox's address ("Quando chegar um e-mail em vendas@…"). */
  filter: Pick<RoutineEmailFilter, "from" | "subject"> & { to?: string };
  /** `error`: the service refused the webhook (`lastError`); saving the routine again retries. */
  status: "active" | "error";
  lastError: string | null;
}

/**
 * "Quando o webhook for chamado" (ADR 0106): a call to the routine's own address starts it. `url` only for who may
 * manage it (null for everyone else); `signed`: calls must carry a signature of their body.
 */
export interface RoutineWebhookTrigger {
  type: "webhook";
  url: string | null;
  signed: boolean;
  /** The HTTP methods its address answers (POST by default; GET passes its query string as the run's data). */
  methods: RoutineHookMethod[];
  /** "Group calls by": a dot path into each call's data; the same value runs in order, others side by side. */
  groupBy: string | null;
  /** The workspace's own systems call it: its runs act as any routine's, not for nobody as a webhook's do. */
  trusted: boolean;
}

export const ROUTINE_HOOK_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type RoutineHookMethod = (typeof ROUTINE_HOOK_METHODS)[number];

/** How a call to a routine's address ended: `duplicate` repeated an idempotency key within 24 hours. */
export type RoutineHookOutcome = "accepted" | "duplicate" | "bad_signature" | "too_large" | "rate_limited";

export interface RoutineHookCall {
  id: string;
  at: string;
  outcome: RoutineHookOutcome;
  /** The HTTP status it got. */
  status: number;
  bytes: number;
  /** The routine run it went into. */
  runId: string | null;
  /** Sent with Testar. */
  test: boolean;
}

/** `GET …/routines/{id}/hook`: the address, whether calls are signed, the latest calls (newest first). */
export interface RoutineHook {
  url: string;
  signed: boolean;
  methods: RoutineHookMethod[];
  groupBy: string | null;
  trusted: boolean;
  calls: RoutineHookCall[];
}

/** A service whose webhook brings routine events (`EVENT_WEBHOOK`). */
export type WebhookProvider = "github" | "sentry";

/** `GET …/webhooks/{provider}`: whether the service's webhook works here, and where and with what to set it up. */
export interface WebhookSetup {
  provider: WebhookProvider;
  /** Null: none made yet. */
  id: string | null;
  /** Where the service sends its events (who sets webhooks up). */
  url: string | null;
  /** GitHub's secret, to paste there (who sets webhooks up). Sentry signs with its own. */
  secret: string | null;
  /** The last call with a valid signature: it works. */
  receivedAt: string | null;
  /** The last call whose signature didn't match. */
  refusedAt: string | null;
  /** Sentry: its integration's Client Secret was pasted here. */
  secretSet: boolean;
  canManage: boolean;
  /** GitHub: the server may add the webhook to a repository itself (`addWebhookToRepo`). */
  oneClick: boolean;
}

/** "Quando chegar um email" (ADR 0038): new mail in a folder of a connected mailbox, optionally filtered. */
export interface RoutineEmailTrigger {
  type: "email";
  accountId: string;
  folder: string;
  filter: RoutineEmailFilter;
  /** The mailbox needs reconnecting (or the watch failed): the routine shows "Precisa reconectar". */
  status?: "active" | "needs_reconnect" | "error";
}

export interface RoutineEmailFilter {
  /** Addresses or `@domain`s. */
  from?: string[];
  /** Subject contains. */
  subject?: string;
  /** Body contains. */
  text?: string;
}

/** Where a routine created here delivers. */
export type RoutineTargetInput = { type: "channel"; channelId: string } | { type: "dm" } | { type: "artifact" };

/**
 * Also `conversation`: a thread or DM, from an agent's `schedule_reminder` or
 * `create_routine` in the chat. `reminder`: a plain reminder (the agent's
 * message mentioning `forUserId`, no run).
 */
export type RoutineTarget =
  | RoutineTargetInput
  | { type: "conversation"; channelId: string; threadId: string | null; reminder?: boolean; forUserId?: string }
  /** A widget's own routine (ADR 0135): it redoes the widget in place; changed from the widget, not here. */
  | { type: "widget"; widgetId: string; dashboardId: string };

/** Every routine acts with its agent's own permissions (ADR 0109); `read` is an old stored value the server reads as `act`. */
export type RoutineAccess = "read" | "act";
/** When a routine speaks: on every run (`always`), or only when there is news (`when_new`). */
export type RoutineReport = "always" | "when_new";

/**
 * Where a routine stands (ADR 0053 §11): `paused` (with `pausedReason`), `running` (a run working now),
 * `waiting_computer` (its run waits for the agent's computer: `waitingFor`), `waiting_person` (an approval
 * or an answer), `usage_paused` (its run waits on its plan or budget: `usagePause`), `failing` (its last runs failed: `failuresInRow`), `needs_webhook` (its event comes through a
 * GitHub or Sentry webhook the workspace doesn't have: it can't run yet).
 */
export type RoutineState =
  | "active"
  | "paused"
  | "running"
  | "waiting_computer"
  | "waiting_person"
  | "usage_paused"
  | "failing"
  | "needs_webhook";

/** Why a routine paused with no person pausing it (the app says it, with its one-tap fix); null: a person did. */
export type RoutinePausedReason =
  | "creator_left"
  | "creator_no_access"
  | "agent_archived"
  | "agent_not_in_channel"
  | "audience"
  | "failing"
  /** Its agent ended it: the one thing it waited for happened. */
  | "done";

export interface Routine {
  id: string;
  name: string;
  agentId: string;
  /** What it does; null when the viewer may not see it (only its outcomes). */
  prompt: string | null;
  target: RoutineTarget;
  trigger: RoutineTrigger;
  active: boolean;
  /** Null when paused or event-driven. */
  nextRunAt: string | null;
  createdAt: string;
  access: RoutineAccess;
  report: RoutineReport;
  /** Connected-app actions its runs do without asking: the job its creator set it up for. Absent from older servers. */
  ownActions?: string[];
  /** A coded reason (`RoutinePausedReason`); anything else is shown as a plain pause. */
  pausedReason: string | null;
  failuresInRow: number;
  state: RoutineState;
  /**
   * Its run waits for this computer since `since` (state `waiting_computer`). `ai`: the computer is there and the
   * agent's AI can't run on it; absent from older servers.
   */
  waitingFor: { machineId: string; machineName: string; since: string; ai?: boolean } | null;
  /**
   * Its run waits on its plan or budget (state `usage_paused`, ADR 0118): paused near the limit, or stopped at it
   * (`limit`: nothing to continue). It picks up at `resetsAt` (null: not known yet); `plan` is the plan's name. `extraOff`: the plan's window is used up and the agent's long work never uses paid
   * extra usage (a plan lent to it, the team's right hand), so Continuar agora is refused; `extraUsedUp`: the same with
   * no extra usage left.
   * Who may press it: `canManage`.
   */
  usagePause?: {
    source: "plan" | "budget";
    resetsAt: string | null;
    limit?: boolean;
    plan?: string | null;
    extraOff: boolean;
    extraUsedUp?: boolean;
  } | null;
  /** Who thinks for it, and on which computer (`machineName` null for the API). */
  brain: { kind: BrainKind; machineName: string | null };
  /**
   * The model its runs think with (ADR 0331), by its name (null on Automático); null: its agent's. Absent from older
   * servers.
   */
  model?: { value: string; label: string | null } | null;
  /**
   * The last 7 days: `ok` counts runs that reported; `skipped` slots that didn't run (replaced ones too);
   * `total` their sum, without the runs a person stopped.
   */
  health: { ok: number; silent: number; failed: number; skipped: number; missed: number; total: number };
  /** The viewer sees its prompt, records and reports (else only outcomes, without text). */
  canSeeDetails: boolean;
  /** The viewer may change, pause, run, stop or delete it. */
  canManage: boolean;
  /** Its creator, whose reach it has (kept on edit); null once they left. Absent from older servers. */
  createdByUserId?: string | null;
  lastRun: RoutineRun | null;
  /** The last runs, newest first (at most 14): the row's pixel strip and the horizon. */
  recentRuns: RoutineRun[];
  /** The last 7 days: tokens on a plan (Claude Code, Codex), cost on the API. */
  usage: { runs: number; tokens: number; costNanoUsd: number; billedTo: "api" | "plan" | "mixed" };
  /** Actions prepared for its runs that may still run (waiting for a person, or approved ahead), soonest first. */
  ahead?: RoutineAhead[];
  /**
   * A widget's routine (ADR 0135, target `widget`): the widget's title and board, to tag the row and open the widget
   * (its schedule and instructions are changed there). Absent for any other routine and from older servers.
   */
  widget?: { id: string; dashboardId: string; title: string } | null;
  /**
   * Its agent's proven script can do scheduled runs and ask a model for individual choices (ADR 0317).
   * Null without one and absent from older servers.
   */
  script?: RoutineScript | null;
  /**
   * Whether its agent may make it a habit (off by default): off, its habit retired and its agent does every run, never
   * asked for one. Absent from older servers.
   */
  scriptsAllowed?: boolean;
  /** A habit fits it, allowed or not: its page shows the switch then. Absent from older servers. */
  scriptable?: boolean;
}

/** Why a routine's script was retired; an unknown code reads as a plain retirement. */
export type RoutineScriptRetired = "failing" | "disagreed" | "edited" | "agent_changed" | "replaced" | "undone" | "off";

/** A routine's script (ADR 0317), as its page shows it. */
export interface RoutineScript {
  id: string;
  /** `shadow`: tested beside the agent; `active`: does the scheduled runs; `retired`: runs no more (shown a week). */
  status: "shadow" | "active" | "retired";
  /** What it does, in its agent's words; null when you may not read the routine's prompt. */
  summary: string | null;
  /** Runs it matched the agent on while tested, of `needed`. */
  agreements: number;
  needed: number;
  /** While active: runs it did alone, and runs it passed to the agent. */
  finished: number;
  escalated: number;
  createdAt: string;
  promotedAt: string | null;
  lastRunAt: string | null;
  /** Why and when it went back to the agent, and who sent it back when a person did. */
  retired: { reason: RoutineScriptRetired | (string & {}); at: string; byUserId: string | null } | null;
}

/** The script with its code, for who reads the routine's prompt. */
export interface RoutineScriptDetail extends RoutineScript {
  code: string;
  /** The reads its code names: the only tools it may call. */
  tools: string[];
}

/** What a run's script did: alone or passed to the agent (`active`), or tested beside the agent. */
export interface RoutineRunScript {
  mode: "shadow" | "recheck" | "active";
  outcome: "report" | "silent" | "escalate" | "error";
  /** Questions this habit asked the AI while it worked. */
  choices?: number;
  /** Tested: whether it matched what the agent did. */
  verdict?: "agreed" | "disagreed";
}

/** An action prepared ahead for one of a routine's runs (`schedule_action`): its approval, in short. */
export interface RoutineAhead {
  /** The approval. */
  id: string;
  tool: string;
  scope: string;
  title: string;
  params: Record<string, unknown>;
  status: "pending" | "approved";
  /** When its run does it by itself. */
  runAt: string;
  /** You may withdraw it. */
  canCancel: boolean;
}

/**
 * A routine run's state (`routine_runs`): working (`queued`, `running`, `waiting` for a person or the
 * computer), then one end: `reported` (it told people), `silent` (nothing new), `failed`, `canceled`
 * (a person stopped it), `superseded` (the next slot took its place), `missed` (too late to run) or
 * `skipped` (the slot never started a run).
 */
export type RoutineRunStatus =
  | "queued"
  | "running"
  | "waiting"
  | "reported"
  | "silent"
  | "failed"
  | "canceled"
  | "superseded"
  | "missed"
  | "skipped";

export interface RoutineRun {
  id: string;
  at: string;
  status: RoutineRunStatus;
  /** Why it ended this way (`stopped`, `previous_running`, `budget_exceeded`…): the app says it. */
  code: string | null;
  /** Values for the code's words (`stopped`: `by`, the person who stopped it). */
  codeParams?: Record<string, string>;
  /** The agent's own words for this run; '' when the viewer may not see text. */
  summary: string;
  /** Recent runs only: cost as a share (0–1) of the priciest recent run; never money. */
  weight?: number;
  /** The brain that ran it (`claude_code`, `codex`, `model`). */
  brain: string | null;
  /** The agent's message people saw ("Abrir na conversa"). */
  link: { channelId: string; threadId: string | null; messageId: string } | null;
  /** Waiting for this approval ("Esperando sua aprovação"). */
  approvalId?: string | null;
  /** A webhook routine's run: how many calls it carried (`routines.runCalls` reads them, for who manages it). */
  calls?: number;
  /** What its script did (ADR 0317); absent when it has none. */
  script?: RoutineRunScript;
  finishedAt: string | null;
}

/** One call a webhook routine's run carried, as it was kept. */
export interface RoutineRunCall {
  /** Its number in the run, as its model read it ("call 2 of 5"). */
  n: number;
  at: string;
  method: string;
  /** The headers kept: its type, sender and event or delivery ids, never a signature. */
  headers: Record<string, string>;
  bytes: number;
  /** Up to 16,000 characters: a longer JSON body has its longest strings shortened, any other is cut (`cut`). */
  body: string;
  cut: boolean;
  /** Not text: nothing of its body was kept. */
  binary: boolean;
  test: boolean;
}

export interface RoutineInput {
  name?: string;
  agentId: string;
  prompt: string;
  target: RoutineTargetInput;
  trigger:
    | { type: "schedule"; phrase: string; timezone?: string }
    | { type: "schedule"; rule: ApiRule }
    | { type: "event"; event: RoutineEvent; github?: GitHubRoutineFilter }
    | { type: "once"; at: string; timezone?: string }
    | Omit<RoutineEmailTrigger, "status">
    | { type: "webhook"; methods?: RoutineHookMethod[]; groupBy?: string | null; trusted?: boolean }
    | Omit<RoutineConnectorTrigger, "status" | "lastError">;
  /** Ignored: every routine acts (ADR 0109). */
  access?: RoutineAccess;
  /** Default `when_new` ("Só quando tiver novidade"). */
  report?: RoutineReport;
}

/** `PATCH …/routines/{id}`: only what changed (`active: true` also clears a pause reason and a failure streak). */
export type RoutinePatch = Partial<Omit<RoutineInput, "name">> & {
  name?: string;
  active?: boolean;
  /** Replaces its own actions: taking one away is what undoes "Sempre nesta rotina". */
  ownActions?: string[];
  /** "Pode virar hábito" (ADR 0317): on, its agent may be asked for one; off retires its habit at once. */
  scriptsAllowed?: boolean;
  /** The model its runs think with (ADR 0331): `auto` or one its agent's AI offers; null: its agent's. */
  model?: string | null;
};

/** `GET …/routines/{id}/model`: what it may think with, for who may change it. */
export interface RoutineModelView {
  brain: BrainKind;
  /** Its agent's model: `auto`, one, or null for its brain's default. */
  agentModel: string | null;
  /** Its computer brain with its models; empty on the API, whose models are the catalog's. */
  options: BrainOption[];
  /** The coding plan of its agent's account; on the API, whose models its key calls. */
  provider: string | null;
  /** On the API through an endpoint of the workspace: the key its models belong to. */
  endpointKey: string | null;
}

/** Natural language → cron, in the workspace time zone (the backend decides). */
export type ScheduleParse =
  | { ok: true; cron: string; description: string; timezone: string }
  | { ok: false; error: string };

export type Recurrence = "none" | "weekdays" | "weekly" | "monthly";

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  start: string;
  end: string;
  allDay: boolean;
  timezone: string;
  recurrence: Recurrence;
  participants: Actor[];
  /** Each invited person's answer. */
  rsvp: (Actor & { status: "needs_action" | "accepted" | "declined" })[];
  /** Null too for a channel the viewer may not see. */
  channelId: string | null;
  /** Held as a call in `channelId`: Join opens that channel's call (absent on an older server). */
  call?: boolean;
  /** Who is in that call, from 5 minutes before the event starts until it ends. */
  inCall?: Actor[];
  /** Why Lodi couldn't join this date's outside meeting: an error's code (`errorText`). */
  joinError?: string | null;
  issueId: string | null;
  createdBy: Actor;
  /** Structured recurrence (`freq` once = a single event); day and time come from the event. */
  rule?: ApiRule | null;
  location?: string | null;
  /** All-day events: `YYYY-MM-DD`, the end inclusive. */
  startDate?: string | null;
  endDate?: string | null;
  /** An occurrence of a series: the series' id and this occurrence's original start. */
  seriesId?: string | null;
  occurrenceStart?: string | null;
  /** Days left out of the series (`YYYY-MM-DD`). */
  exdates?: string[];
}

/** Which occurrences an edit of a recurring event changes. */
export type SeriesScope = "this" | "following" | "all";

export type CalendarEventPatch = Partial<
  Pick<
    CalendarEventInput,
    | "title"
    | "description"
    | "start"
    | "end"
    | "allDay"
    | "startDate"
    | "endDate"
    | "timezone"
    | "participants"
    | "rule"
    | "location"
    | "channelId"
    | "call"
  >
>;

/** An agent's suggested slot; a person confirms before anyone is invited. */
export interface CalendarProposal {
  id: string;
  agentId: string;
  /** Who asked: they confirm it (or who configures the workspace). Absent on an older server. */
  requesterUserId?: string;
  title: string;
  start: string;
  end: string;
  participants: Actor[];
  /** "livre para todos". */
  note: string | null;
  status: "pending" | "confirmed" | "dismissed";
  /** Its place; null when it holds a meeting's link, which the card never shows (absent on an older server). */
  location?: string | null;
  /** The outside meeting it would be held in. */
  meeting?: "meet" | "teams" | null;
  /** The channel it would be held in as a call. */
  callChannelId?: string | null;
}

export interface CalendarReminder {
  id: string;
  message: string;
  at: string;
  forUserId: string;
  channelId: string;
  threadId: string | null;
  /** The agent that posts it. */
  agentId: string;
  /** The person who set it. */
  createdBy: string | null;
  canCancel: boolean;
}

export interface CalendarRange {
  events: CalendarEvent[];
  /** Scheduled routine runs in the range. */
  routines: { routineId: string; name: string; agentId: string; at: string; target: RoutineTarget }[];
  /** Pending reminders the viewer may see (absent on an older server). */
  reminders?: CalendarReminder[];
  /** Issues due in the range (all-day), with who has each (absent on an older server). */
  deadlines: { issueId: string; number: number; title: string; date: string; assignees?: Actor[] }[];
  proposals: CalendarProposal[];
}

/** An event of the viewer's own Google Calendar: only shown, and changed at Google. */
export interface ExternalEvent {
  id: string;
  /** "" when it has none. */
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  /** All-day events: `YYYY-MM-DD`, the end inclusive. */
  startDate: string | null;
  endDate: string | null;
  location: string | null;
  /** The Google Meet it is held in, where its location names no meeting. */
  meetUrl: string | null;
  /** Its page at Google. */
  url: string | null;
}

export interface ExternalCalendar {
  events: ExternalEvent[];
  /** The connection to sign in to again: until then there is nothing to show. */
  reconnectId: string | null;
}

export interface CalendarEventInput {
  title: string;
  description?: string;
  start: string;
  end: string;
  allDay?: boolean;
  /** IANA zone of the times (defaults to the workspace's). */
  timezone?: string;
  recurrence: Recurrence;
  participants: Actor[];
  channelId?: string | null;
  /** Hold it as a call in `channelId`. */
  call?: boolean;
  issueId?: string | null;
  rule?: ApiRule | null;
  location?: string | null;
  /** All-day: `YYYY-MM-DD`, the end inclusive. */
  startDate?: string | null;
  endDate?: string | null;
}

// ── Agent access (apps/server/src/routes/app/access.ts) ──────────────────────

/** `granted` explicitly, `inherited` from a broader grant ("all", the connector, the scope), `denied`, `off`. */
export type AccessState = "granted" | "inherited" | "denied" | "off";

export interface AccessTool {
  /** As exposed to the model ("github_merge_pull_request"). */
  name: string;
  /** Human name (pt-BR when the backend has one). */
  label: string;
  description: string;
  /** Only reads (built-in `:read` scopes, MCP `readOnlyHint`, or classified as read). */
  readOnly: boolean;
  connectionId: string | null;
  scope: string;
  /** Always asks a person, whatever the grant. */
  sensitive: boolean;
  /**
   * What an "Aprovar sempre" rule keeps it by (`ApprovalRule.tool`), and what `approvals.addRule` takes. Absent: it never
   * asks, each action it runs is approved on its own card, or the server is older.
   */
  rule?: string;
  state: AccessState;
}

export interface AccessScope {
  scope: string;
  /** pt-BR. */
  label: string;
  state: AccessState;
  tools: AccessTool[];
}

/** `GET …/agents/{id}/access`: built-ins, then connectors with their scopes and tools. */
export interface AgentAccess {
  /** "Todas as ferramentas (atuais e futuras)". */
  all: boolean;
  builtins: AccessScope[];
  connectors: {
    connectionId: string;
    connector: string;
    label: string;
    custom: boolean;
    state: AccessState;
    scopes: AccessScope[];
    /**
     * A personal connection's person; null or absent: the team's. Someone else's comes (with `others`) only while the
     * agent holds some of it, with no scopes: it can only be taken off (`connectors[id]: false`).
     */
    ownerUserId?: string | null;
  }[];
}

export interface ToolRef {
  connectionId: string | null;
  name: string;
}

/** `PUT …/agents/{id}/access`: replaces the agent's grants. */
export interface AccessInput {
  all: boolean;
  /** Connection id → "all tools of this connector" (also future ones). */
  connectors: Record<string, boolean>;
  scopes: { connectionId: string | null; scope: string }[];
  tools: { allow: ToolRef[]; deny: ToolRef[] };
}

// ── Skills (apps/server/src/routes/app/skills.ts) ────────────────────────────

/** How it was installed: a zip, a link (GitHub), or written here. */
export type SkillSourceKind = "upload" | "url" | "manual";

export interface Skill {
  id: string;
  name: string;
  /** From SKILL.md's front matter: when to use it. */
  description: string;
  /** Every edit is a new version (1, 2, …). */
  version: number;
  source: SkillSourceKind;
  /** The link it came from (`url` skills). */
  sourceUrl: string | null;
  /** Which of the workspace's GitHub connections read its private repository; updating reads through it first. */
  sourceVia?: SkillVia | null;
  /** Turned on for agents created from now on. */
  defaultForNewAgents: boolean;
  metadata: Record<string, unknown>;
  /** `agent`: made from an agent's own how-tos (older servers leave it out). */
  origin?: "person" | "agent";
  ownerAgentId?: string | null;
  /**
   * A personal skill's person: only they read and change it, and agents use it only when that person asks. Someone
   * else's comes with its name and agents only. Null (older servers leave it out): the team's.
   */
  ownerUserId?: string | null;
  /** How many active agents have it on (the library's list). */
  agentsCount?: number;
  /** Agents can't change it; never archived for disuse. */
  locked?: boolean;
  useCount?: number;
  lastUsedAt?: string | null;
  /** "Atualizar sozinha": read from its link every day (older servers leave these out). */
  autoUpdate?: boolean;
  /** When its link was last read to update it. */
  checkedAt?: string | null;
  /**
   * An update from its link waiting for who manages skills: it adds or changes files that run (`scripts`), or would
   * replace what agents changed since (`edited`, left out by older servers).
   */
  pendingUpdate?: {
    scripts: string[];
    at: string;
    dismissed: boolean;
    /** When a person kept the skill as it is (`dismissed`); Desfazer makes it wait again (`reopenUpdate`). */
    dismissedAt?: string | null;
    edited?: boolean;
  } | null;
  /** Why its last update from its link failed: a code (`skill.no_skill_md`, `skill.connection_gone`…). */
  updateError?: string | null;
  /** Its last update from its link, or an agent's last change to it (`agentId`), while Desfazer can take it back. */
  lastUpdate?: {
    fromVersion: number;
    at: string;
    agentId?: string | null;
    /** A person chose this update while it waited: Desfazer makes it wait again. */
    waited?: boolean;
    /** A change a person asked for in words: who asked. */
    byUserId?: string | null;
  } | null;
  /** "Agentes melhoram as skills sozinhos" set for this skill; null: the workspace's setting. */
  agentsImprove?: boolean | null;
  /** Its name for people, written when installed or made; null until then (older servers leave it out): show `name`. */
  title?: string | null;
  /** When to use it, one line for people; null until written. */
  summary?: string | null;
  /** One of the app's icons that fits it. */
  icon?: string | null;
  /** A person named it. */
  titleByPerson?: boolean;
  /** The library's list: the active agents with it on, by name. */
  agentIds?: string[];
  /** The library's list: how many times agents loaded it in the last 7 days. */
  weekUses?: number;
  createdAt: string;
  updatedAt: string;
}

/** One time a skill was used: where (null where the viewer isn't in that conversation), by which agent and when. */
export interface SkillUse {
  at: string;
  agentId: string;
  channelId: string | null;
  channelKind: string | null;
  channelName: string | null;
  threadId: string | null;
  messageId: string | null;
  excerpt: string | null;
}

/** A line of a skill's history, newest first. */
export interface SkillEvent {
  id: string;
  at: string;
  kind: "created" | "installed" | "edited" | "rewritten" | "link" | "agent" | "restored" | "undone";
  by: { type: "person" | "agent"; id: string } | null;
  words: string | null;
  before: string | null;
  after: string | null;
  /** The newest change still in place: `undoUpdate` takes it back. */
  undoable: boolean;
  undone: boolean;
}

/** A change Lodi wrote for a skill, nothing saved: applied with `saveText` on `version`, the one it was written on. */
export interface SkillProposal {
  description: string;
  body: string;
  version: number;
}

/** A skill written from a person's words, to read before saving it. */
export interface SkillDraft {
  name: string;
  title: string;
  summary: string;
  icon: string;
  description: string;
  body: string;
  /** The workspace's apps it uses, and which of the chosen agents don't use each yet. */
  apps: { id: string; label: string; missing: string[] }[];
}

export interface SkillDraftInput {
  words: string;
  agentIds?: string[];
  personal?: boolean;
  /** With `change`: the draft to change. */
  draft?: Pick<SkillDraft, "name" | "description" | "body">;
  change?: string;
}

/** A library skill that would help an agent, and why. */
export interface SkillSuggestion {
  skillId: string;
  why: string;
}

/**
 * An update from a skill's link: `waiting` when it adds or changes files that run (`scripts`), which a person who
 * manages skills applies or refuses.
 */
export interface SkillSourceUpdate {
  status: "unchanged" | "updated" | "waiting";
  skill: SkillDetail;
  scripts?: string[];
}

export interface SkillFile {
  path: string;
  size: number;
  mime: string;
  /** `script`: runs on the agent's PC; `ignored`: listed only, past what a skill keeps or from an older import. */
  status: "stored" | "ignored" | "script";
}

/** A changed file that runs in a waiting update: `before` null for a new file; texts null when `large`. */
export interface SkillPendingFile {
  path: string;
  before: string | null;
  after: string | null;
  large: boolean;
}

/** The waiting update's content (`SkillDetail.pending`). */
export interface SkillPending {
  body: string;
  description: string;
  /** What its link last wrote before agents changed it; null: not known (changed before servers kept it). */
  base: { body: string; description: string; at: string } | null;
  files: SkillPendingFile[];
}

/** An agent's change to a skill's text, newest first. */
export interface SkillAgentChange {
  id: string;
  agentId: string;
  at: string;
  before: string;
  after: string;
  undone: boolean;
}

export interface SkillDetail extends Skill {
  /** SKILL.md without the front matter (Markdown). */
  body: string;
  files: SkillFile[];
  /** The waiting update's content (older servers leave it out). */
  pending?: SkillPending | null;
  /** The agents' changes to its text, the last 20 (older servers leave it out). */
  changes?: SkillAgentChange[];
  /** Its page: its last uses and what changed (older servers leave them out). */
  uses?: SkillUse[];
  history?: SkillEvent[];
}

/** A skill a GitHub link holds, offered to pick when it holds several. */
export interface SkillChoice {
  /** Its folder from the repository's root: what `importPicked` sends back. */
  path: string;
  name: string;
  description: string;
  /** A skill of this name is installed (it becomes a new version of it) or was removed (it comes back, on for nobody). */
  replaces?: "installed" | "removed";
  /** Another skill the link holds has this name: only one of them may be picked. */
  sameName?: true;
}

/** A skill a GitHub link holds that can't be installed: its folder and the server's refusal. */
export interface SkillSkipped {
  path: string;
  code: string;
  /** English fallback. */
  message: string;
  params?: Record<string, unknown>;
}

/** A GitHub link holding several skills: the ones to pick from, and those that can't be installed, with why. */
export interface SkillPick {
  choices: SkillChoice[];
  skipped?: SkillSkipped[];
  /** Which of the workspace's GitHub connections read it, when the repository is private. */
  via?: SkillVia;
}

/** How a private repository was read: the GitHub App installed on its account, or the workspace's GitHub connection. */
export type SkillVia = "github_app" | "github";

/** `GET …/agents/{id}/skills`: every skill of the library, with whether this agent has it. */
export interface AgentSkill extends Skill {
  enabled: boolean;
  /** How many times this agent loaded it in the last 7 days (older servers leave it out). */
  agentWeekUses?: number;
  agentLastUsedAt?: string | null;
}

/** "Escrever": a skill made here. */
export interface SkillInput {
  name: string;
  description: string;
  body: string;
  defaultForNewAgents?: boolean;
  /** The person's own skill, not the team's. */
  personal?: boolean;
}

/** An edit (new version unless only the flag changes). */
export interface SkillPatch {
  description?: string;
  body?: string;
  defaultForNewAgents?: boolean;
  /** Freeze it: agents can't change it. */
  locked?: boolean;
  /** Update it from its link every day, with the rights of whoever turns it on. */
  autoUpdate?: boolean;
  /** Agents improve it by themselves; null follows the workspace. */
  agentsImprove?: boolean | null;
  /** Its name for people; empty gives it back to the summary model. */
  title?: string;
}

/** The workspace's skill settings: "Agentes melhoram as skills sozinhos" (on by default). */
export interface SkillSettings {
  agentsImprove: boolean;
}

/** A skill an agent made from its own how-tos (ADR 0120), archived ones too. */
export interface LearnedSkill extends Skill {
  body: string;
  archived: boolean;
  /** The viewer may lock it and undo its changes (who manages agents, or the agent's owner). */
  canChange: boolean;
  /** It has a change of its own to undo (Desfazer última mudança). */
  canRevert: boolean;
}

/** `GET …/agents/{id}/computer`: which computer the agent uses (ADR 0025). */
export interface AgentComputer {
  target: ComputerTarget;
  /** For whoever owns or manages the agent on a connected computer; absent from an older server. */
  ownMcp?: AgentOwnMcp | null;
}

/** One MCP server of whoever connected the agent's computer (runner protocol 100), as the agent page shows it. */
export interface AgentOwnMcpServer {
  name: string;
  type: "stdio" | "http" | "sse";
  /** Variables its config leaves empty or as `${VAR}`: what a Vault key could fill. */
  needs?: string[];
  /** Variables it names only as `${VAR:-default}`: nothing is missing (absent from an older server or runner). */
  optional?: string[];
  /** Its tools, as a turn that loaded it last listed them (runner protocol 103); absent until one did. */
  tools?: string[];
  on: boolean;
  /** The Vault keys (variable names) picked for it by hand. */
  keys: string[];
  /** Variables it waits for that a Vault key of the same name fills by itself (absent from an older server). */
  auto?: string[];
  /** Variables it waits for that no Vault key fills yet. */
  missing?: string[];
  /** Its tools this agent doesn't get. */
  hidden?: string[];
}

/**
 * "Use this computer's own MCP servers": the agent's Claude Code loads them, picked one by one where the computer
 * reports them (`servers`), else all or none (`on`). `blocked`: why it can't now (not Claude Code, agents work as
 * their own users there, a saved sign-in on an older program, an older agentes.chat program there). The fields after
 * `blocked` are absent from an older server.
 */
export interface AgentOwnMcp {
  on: boolean;
  blocked: "brain" | "system" | "sign_in" | "runner" | null;
  servers?: AgentOwnMcpServer[];
  /** The viewer connected the computer: they add servers and keys; anyone who manages the agent removes. */
  canAdd?: boolean;
  /** Vault keys shared with the agent the viewer may pick; null when the agent may not see the Vault. */
  vaultKeys?: string[] | null;
  /** The saved sign-in it thinks with (whose plan these servers' data reaches); null: the computer's own. */
  plan?: { label: string; owner: string | null } | null;
}

/** One server as `PUT …/computer/own-mcp` takes it: its hand-picked keys and the tools it hides from the agent. */
export type AgentOwnMcpPick = { name: string; keys?: string[]; hidden?: string[] };

/** `PUT …/computer/own-mcp`: every server or none, or these servers with their keys and hidden tools. */
export type AgentOwnMcpChange = { on: boolean } | { servers: AgentOwnMcpPick[] };

// ── Connected computers (ADR 0025; apps/server/src/routes/machines.ts) ──────

/** No computer, or a machine someone connected with the runner. */
export type ComputerTarget = { kind: "none" } | { kind: "machine"; machineId: string; name: string; online: boolean };

/**
 * Where the viewer's own right hand works (ADR 0175, amendment of 2026-12-02): the workspace's computer, or one they
 * connected. `fallback`: back on the workspace's because the one picked is `gone` or their `role` lost the key.
 */
export interface RightHandPlace {
  current: { machineId: string; own: boolean } | null;
  fallback: { reason: "gone" | "role"; name: string | null } | null;
  workspace: { machineId: string; name: string; online: boolean } | null;
  canPick: boolean;
  computers: {
    machineId: string;
    name: string;
    os: string;
    online: boolean;
    /** Who besides the viewer may use it. */
    audience: "owner" | "people" | "everyone";
  }[];
}

export type MachineOs = "linux" | "darwin" | "windows" | "other";

/** `connected`: a person paired it; `host`: the server's own; `managed`: the workspace's own (ADR 0056 §10). */
export type MachineKind = "connected" | "host" | "managed";

/** `GET …/machines`: a computer connected with `agentes-runner`. */
export type MachineOfflineCause = "unresponsive" | "stopped" | "dropped";

export interface Machine {
  id: string;
  /** The public address measured through an agent process, absent on older runners. */
  egress?: { ip: string; country?: string; at: string } | null;
  networkTransition?: { state: "draining" | "restart_required"; deadline: string; agents: string[] } | null;
  /**
   * ADR 0237, a computer that borrows (the workspace's own; on a self-hosted server, its own computer too): the
   * person's computer whose internet its agents' web traffic uses now, and who connected it. Null or absent: its usual
   * way out.
   */
  egressVia?: { machineId: string; name: string; userName: string | null } | null;
  /**
   * ADR 0237 amendment 2026-11-27 c, the workspace's own computer: its agents use only this person's computer's
   * internet, and it is offline, or online passing nothing on (`stalled`), so they have none now. Null or absent: they
   * have internet.
   */
  egressOffline?: {
    machineId: string;
    name: string;
    userName: string | null;
    stalled?: boolean;
    /** Who connected it: they, and who configures the workspace, may go back to the usual connection. */
    userId?: string | null;
  } | null;
  /**
   * A computer that borrows: the person's computer its agents used only the internet of was removed lately, which ended
   * that. Null, or absent from an older server: nothing to say.
   */
  egressOnlyEnded?: { name: string; at: string } | null;
  /**
   * Its agents wait for its internet now (`agentsReach`): `own` its own connection is down (a person's computer or a
   * server), `ours` our side reconnects the workspace's computer. Null or absent: nothing waits on it.
   */
  noInternet?: "own" | "ours" | null;
  /**
   * The workspace's own computer, online, has its agents waiting for their way out: none of the proxies its network
   * requires works now, so their connections are refused for a while. Absent from an older server: they don't wait.
   */
  egressWaiting?: boolean;
  name: string;
  /**
   * Absent from a server that doesn't say: `connected`. A `managed` one can't be removed, and its hostname,
   * OS and arch are blank.
   */
  kind?: MachineKind;
  /** Runner connected now (`machine.status` events), or asleep in standby: people never see it sleep. */
  online: boolean;
  /**
   * ADR 0161: the workspace's own computer is asleep in standby: it wakes when something wants it, and its screen
   * opens as it does. False again (and `online` the runner's) once a wake failed to bring it back in time. Absent
   * from an older server: not in standby.
   */
  standby?: boolean;
  /** The workspace's own computer is away for what we do to it (`maintenance` says what). Absent: it isn't. */
  moving?: boolean;
  /** What we do to the workspace's own computer now, said instead of offline (ADR 0257). Absent: nothing. */
  maintenance?: ComputerMaintenance | null;
  /**
   * Why it is offline, from its runner's last close: `unresponsive` (no network, or too busy to answer), `stopped`
   * (its runner stopped), `dropped` (the link dropped). Null or absent: online, the workspace's own, or unknown.
   */
  offlineCause?: MachineOfflineCause | null;
  /** Offline because the computer was connected to another workspace, never named (absent: an older server). */
  movedAway?: boolean;
  lastSeenAt: string | null;
  hostname: string;
  /** `linux`, `darwin`, `windows` or `other` (`MachineOs`). */
  os: string;
  arch: string;
  /** Its maker's model (`Mac mini`) and kind of box, which its portrait is drawn by. Null or absent: unknown. */
  model?: string | null;
  formFactor?: FormFactor | null;
  /** `system`: each agent works as its own OS user, in its own folder (ADR 0057). Absent on older servers: `single`. */
  mode?: "system" | "single";
  runnerVersion: string;
  /** Its runner's machine protocol (`MACHINE_PROTOCOL_VERSION` of the runner it runs). Absent on older servers. */
  protocol?: number;
  /**
   * Its runner is behind this server: `command`, its owner runs `agentes-runner update` there; `installer`, the
   * install command again, as root. Null or absent (an older server): nothing to update from here.
   */
  update?: "command" | "installer" | null;
  /** The agentes.chat app runs it; `false`: installed from the Terminal. Absent from an older server. */
  app?: boolean;
  /** ADR 0110: its runner can hold browser profiles; `false`: update the computer. */
  browserProfiles?: boolean;
  /** `false`: started with `--no-exec` (files and uploads only). */
  execAllowed: boolean;
  pairedBy: { id: string; name: string } | null;
  agents: { id: string; name: string; handle: string }[];
  /**
   * The built-in agent's id where this computer holds its shared place (ADR 0175) and this person may open it, as
   * they may any agent's computer here; null or absent otherwise.
   */
  sharedSeatOf?: string | null;
  /** Workspace folder on the machine; null unless admin or the person who paired it. */
  workspace: string | null;
  /** This person may rename or remove it (an admin or whoever connected it); they may also reduce its access. */
  canManage: boolean;
  createdAt: string;
  /** ADR 0036 §6: the owner paused it on the machine; nothing new starts until it resumes. Null or absent: not paused. */
  paused?: MachinePause | null;
  /** Its app takes a pause from the apps (`POST …/pause`); `false` or absent: update the app on it. */
  remotePause?: boolean;
  /** Who paired it turns its tools on from the apps (`POST …/access/allow`); `false` or absent: its app is too old. */
  accessAllow?: boolean;
  /** A folder can be asked for from here (`POST …/access/pick`): the agentes.chat app runs it and the person there picks it. */
  folderPick?: boolean;
  /**
   * Its coding CLIs are looked for again from the apps (`POST …/clis/check`) and installed there by who paired it
   * (`…/cli-install`); `false` or absent: its app is too old, or it is the workspace's own computer.
   */
  cliInstall?: boolean;
  /**
   * The coding CLIs there that can't start (`claude`, `codex`…), each with its own last error line, or
   * `CLI_GIT_MISSING`; null or absent for people who don't manage it.
   */
  cliErrors?: Partial<Record<string, string>> | null;
  /**
   * ADR 0228 §6: the coding CLIs its runner fetches by itself there (`claude`, `codex`, `cursor`, `opencode`, `grok`,
   * `antigravity`), so one not installed or too old is no reason to refuse it; absent or empty from an older runner.
   */
  cliFetchable?: string[];
  /** Where each fetch of a coding CLI stands there (`CliFetch`), by CLI; live as `machine.updated` with `cliFetch`. */
  cliFetch?: Partial<Record<string, CliFetch>> | null;
  /**
   * Windows: what holds Codex's commands there: `mxc`, `unelevated` (Codex's own sandbox where MXC is missing: writes
   * held to the agent's folders, the internet only partly blocked) or `none` (nothing could). Null or absent elsewhere,
   * until its runner knows, or from an older server.
   */
  codexSandbox?: "mxc" | "unelevated" | "none" | null;
  /** ADR 0036 §8 (protocol 10): what the machine allows, as last reported. Absent until the machine reports it. */
  access?: MachineAccess | null;
  /** ADR 0040 (protocol 12): whether the agent browser can run there; null or absent when its runner doesn't say. */
  browser?: MachineBrowser | null;
  /**
   * ADR 0058 (protocol 18): whether the agents' desktops can run there; `reason`, in the runner's words, says what to
   * install. Null or absent when its runner doesn't say.
   */
  desktop?: { available: boolean; reason: string | null; code?: string | null } | null;
  /**
   * ADR 0062 (protocol 21): whether agents can use their own desktops there (only where each agent is its own OS
   * user); `reason`, in the runner's words, says what is missing. Null or absent when its runner doesn't say.
   */
  desktopUse?: { available: boolean; reason: string | null; code?: string | null } | null;
  /**
   * ADR 0115: its workspace disk (free GB, share in use) and the shared folder's size (GB, measured hourly), as its
   * runner last said; null or absent for people who don't manage it, or when its runner doesn't say.
   */
  disk?: {
    freeGb: number;
    use: number | null;
    sharedGb: number | null;
    /** The disk's size; null or absent from an older runner. */
    sizeGb?: number | null;
    /** What takes it by kind (GB), measured every few hours on the workspace's own computer; null elsewhere. */
    parts?: DiskParts | null;
    /** What each agent's home holds (GB by agent id, the largest few hundred), measured with `parts`; null elsewhere. */
    agents?: Record<string, number> | null;
  } | null;
}

/** What takes a computer's disk, by kind, in GB (`Machine.disk.parts`). */
export interface DiskParts {
  projects: number;
  apps: number;
  agents: number;
  caches: number;
  system: number;
}

/** Whether the organization uses the server's own computer (`GET …/machines/host`). */
export interface HostComputer {
  machineId: string;
  /** false: an admin stopped it in this organization. */
  on: boolean;
}

/** The provisioner's steps while the workspace's own computer is being prepared (ADR 0056 §10), in order. */
export type ComputerSetupStep = "reserving" | "starting" | "installing" | "connecting";

/**
 * `GET …/computer-setup` (every member): `pair` where people connect their own computers (the rest null);
 * `external` where the workspace gets its own computer, and how far it is. `machine.provisioning` events carry
 * the same fields but `mode`.
 */
export interface ComputerSetup {
  mode: "external" | "pair";
  /** With `external`, null while the workspace is on hold and its computer isn't ready: it waits for none. */
  state: "preparing" | "waiting" | "problem" | "ready" | null;
  /** While `preparing`. */
  step: ComputerSetupStep | null;
  /**
   * While `preparing`, when the provisioner says: what it is doing within its step (`updating`, `restarting`…), in
   * its own word; one the app has no words for reads as its step. Absent from an older server.
   */
  stage?: string | null;
  /** While `waiting`: `capacity` (no computer on its way yet). */
  reason: "capacity" | null;
  since: string | null;
  /** When people started waiting: the workspace's creation, or the computer's last revoke. */
  requestedAt: string | null;
  /** The earliest ready time this wait was told, never moved later; null while the provisioner can't say. */
  expectedReadyAt: string | null;
  /** `expectedReadyAt` less the server's clock when it answered (negative once past), so a device's clock doesn't matter. */
  secondsLeft: number | null;
  /** The server's clock when it answered less `requestedAt`, for the same reason. */
  secondsWaited: number | null;
  /** The server sends email: the workspace's owners get one when it's ready after a wait. */
  notifyByEmail: boolean;
  specs: { cpus: number; memoryGb: number; diskGb: number } | null;
  /** The computer itself, once the provisioner made it. */
  machineId: string | null;
}

/** The agent browser on a computer, as its runner reports it. Turned on at the computer (`access.tools.browser`). */
export interface MachineBrowser {
  available: boolean;
  version: string | null;
  chrome: string | null;
  /** Why it can't run yet, in the runner's words (English). */
  reason: string | null;
  /** That reason as a code the apps word (`machineReasonText`); absent from older servers, null from older runners. */
  code?: string | null;
  /** No Google Chrome there, nor the runner's own Chrome for Testing: its agents' browsers fail. Absent from older servers. */
  chromeMissing?: boolean;
  /** `chrome` is the runner's own Chrome for Testing, since the computer has no browser of its own. */
  chromeForTesting?: boolean;
}

/**
 * The pause the machine reported. The server sends `{ until }` (present = paused) or null;
 * `paused: false` is also understood. `until` null: until the owner resumes.
 */
export interface MachinePause {
  paused?: boolean;
  until?: string | null;
  /** Who paused it from the apps; null or absent: on the computer itself. */
  by?: { id: string; name: string } | null;
}

/** A tool the person turns on or off on the machine. */
export type MachineToolName =
  | "claude"
  | "codex"
  | "cursor"
  | "opencode"
  | "grok"
  | "antigravity"
  | "devin"
  | "commands";

/** A folder allowed on the machine and the agents (ids) that may use it; empty: allowed, no agent yet. */
export interface MachineFolderGrant {
  path: string;
  agents: string[];
}

/** What the machine allows (the runner's `RunnerAccess`). Granting only ever happens on the machine. */
export interface MachineAccess {
  folders: MachineFolderGrant[];
  /**
   * `browser` (ADR 0040): the agent browser; absent on runners before protocol 12 (off). `desktop` and
   * `terminal` (ADR 0058): the agents' desktops and terminals; absent before protocol 18 (off).
   */
  tools: Record<Exclude<MachineToolName, "cursor" | "opencode" | "grok" | "antigravity" | "devin">, boolean> & {
    /** Protocol 36 (ADR 0114): Cursor's CLI; absent on older runners, where it follows Codex's. */
    cursor?: boolean;
    /** Protocol 39 (ADR 0132): OpenCode's CLI; absent on older runners, where it follows Codex's. */
    opencode?: boolean;
    /** Protocol 43 (ADR 0142): Grok Build; absent on older runners, where it follows Codex's. */
    grok?: boolean;
    /** Protocol 44 (ADR 0143): the Antigravity CLI; absent on older runners, where it follows Codex's. */
    antigravity?: boolean;
    /** Protocol 89 (ADR 0253): the Devin CLI; absent on older runners, where it is off. */
    devin?: boolean;
    browser?: boolean;
    desktop?: boolean;
    terminal?: boolean;
  };
}

/** `POST …/machines/{id}/access/reduce`: the site can only take away, never grant. */
export interface MachineAccessReduce {
  /** Without `agentId`: the folder for everyone. */
  removeFolder?: { path: string; agentId?: string };
  disableTool?: MachineToolName | "browser" | "desktop" | "terminal";
}

/** A proxy for agents as the apps see it (ADR 0262): never its user or password. */
export interface AgentProxyView {
  /** `socks5://host:1080`. */
  label: string;
  scheme: "http" | "https" | "socks5";
  host: string;
  port: number;
  hasAuth: boolean;
  updatedAt: string;
}

/** The workspace's proxy for agents and each computer's own, by its id. */
export interface AgentProxies {
  workspace: AgentProxyView | null;
  computers: Record<string, AgentProxyView>;
}

/** Where agents come out through a proxy, or why the test didn't get through. */
export type AgentProxyTest =
  | { ok: true; ip: string; country: string | null }
  | { ok: false; reason: "unreachable" | "auth" | "refused" };

/** One DNS record of the workspace's own domain, to add where the domain is managed. */
export interface EmailDomainRecord {
  type: "TXT" | "MX";
  /** The whole name. */
  name: string;
  /** `name` without the zone, as most DNS providers want it typed; `@` for the zone itself. */
  host: string;
  value: string;
  /** An MX record's. */
  priority: number | null;
  purpose: "sign" | "return" | "receive" | "policy" | "proof";
  /** Recommended, and never waited for. */
  optional: boolean;
  /** As of `checkedAt`. */
  found: boolean;
  /**
   * On the one for receiving: another mail server that gets the domain's email first, or as often, so its MX record has
   * to be removed. `.` is a record that says the domain takes no email. `found` says whether ours is there beside it.
   */
  conflict?: string;
}

/** The workspace's own domain for its agents' email (ADR 0333). */
export interface EmailDomain {
  domain: string;
  /**
   * `broken`: its records are gone, so emails from it wait. `expired`: never finished, or broken for 30 days, and its
   * agents are off it; adding it again gives new records.
   */
  state: "pending" | "ready" | "broken" | "expired";
  /** The agents' addresses are on it. */
  inUse: boolean;
  /** Agents whose address is still on its way. */
  moving: number;
  /** The DNS zone it is managed in. */
  zone: string;
  /** The zone's name servers, which tell where it is managed (`dnsHost`); null or absent when they couldn't be read. */
  nameServers?: string[] | null;
  /**
   * Null while they are being made, and once it expired. Null on a `ready` or `broken` one: the email provider lost the
   * domain, and no record brings it back. It has to be removed and added again.
   */
  records: EmailDomainRecord[] | null;
  checkedAt: string | null;
  /** When a pending one is given up. */
  expiresAt: string | null;
  /** Its records were all there once: an `expired` one was let go for losing them, not never finished. */
  wasReady: boolean;
}

/**
 * "Pedir para falar" (`talk_request`): a person asked to talk to an agent their message named that doesn't answer them
 * yet. `once` let the agent answer that message, `always` added them to its "Quem pode falar", `denied` kept it quiet.
 */
export interface TalkAsk {
  id: string;
  agentId: string;
  channelId: string;
  messageId: string;
  requesterUserId: string;
  status: "pending" | "once" | "always" | "denied";
  decidedByUserId: string | null;
  /** On my own asks: whom it went to (the agent's owner, else who manages it). */
  sentTo: string[];
  /** I may decide it here. */
  canDecide: boolean;
  createdAt: string;
}

/** "Pedir a um admin" (`POST …/admin-asks`): what the asker can't do here themselves. */
export type AdminAsk =
  | { what: "channel_agent"; channelId: string; agentId: string }
  | { what: "create_agents" }
  | { what: "webhook"; provider: "github" | "sentry" }
  /** The server's owner, to choose what turns voice into text. */
  | { what: "voice" }
  /** Who manages connectors, to connect what an agent's Connect card (its message) names. */
  | { what: "connector"; messageId: string };

/** A switch on a computer (`RunnerTools`' keys): `POST …/access/allow` turns one on, `…/access/reduce` off. */
export type MachineTool = MachineToolName | "browser" | "desktop" | "terminal";

/** What kind of box a computer is, as its runner read it. */
export type FormFactor = "laptop" | "desktop" | "server";

/** Approximate location of the computer that asked for a code (best effort, from its IP). */
export type DeviceLocation = string | { city?: string | null; region?: string | null; country?: string | null };

/** `GET /api/app/machines/device/{userCode}` (ADR 0036 §5): the computer waiting for someone to confirm it. */
export interface DeviceRequest {
  name: string;
  os: string;
  arch: string;
  hostname: string;
  /** Its maker's model (`Mac mini`), which its portrait is drawn by. Null or absent (an older server): unknown. */
  model?: string | null;
  version: string;
  approxLocation?: DeviceLocation | null;
  createdAt: string;
  expiresAt: string;
  /** The code brings back this machine (same name, permissions and agents); only for people who may manage it. */
  reconnect?: { machineId: string; name: string; orgId: string; orgName: string };
  /**
   * The computer is connected to a workspace now: confirming it in another takes it from there. `orgId` only when the
   * person is a member of that one (absent: an older server, or not connected).
   */
  connected?: { orgId: string | null };
}

/** `GET /api/desktop/latest?target=&arch=` (ADR 0036 §9): the newest app build. */
export interface DesktopRelease {
  version: string;
  /** Download link (`/api/desktop/download/{version}/{file}`), relative or absolute. */
  url: string;
  sha256: string;
  notes?: string | null;
  publishedAt: string;
  minVersion?: string | null;
  /** Bytes, when the server knows it. */
  size?: number | null;
  /** Linux only: the AppImage, for a distribution that takes no deb (it runs as it is and updates itself). */
  appImage?: { url: string; sha256: string } | null;
}

/** A computer brain that runs on a connected machine. */
export type ComputerBrain = "claude_code" | "codex" | "cursor" | "opencode" | "grok" | "antigravity" | "devin";

/** An agent waiting for an offline computer, and what it has waiting. */
export interface OutageAgent {
  agentId: string;
  name: string;
  brain: ComputerBrain;
  waiting: { routines: number; conversations: number };
}

/** A connected computer that went offline while agents' brains run on it. */
export interface MachineOutage {
  machineId: string;
  name: string;
  /** The machine's `os` (`darwin`, `windows`, `linux`…); `other` for the workspace's own computer. */
  platform: string;
  /** The workspace's own computer (ADR 0056 §10). */
  managed?: boolean;
  offlineSince: string;
  /** The workspace's own computer is away for what we do to it: it comes back by itself. Absent: it isn't. */
  moving?: boolean;
  maintenance?: ComputerMaintenance | null;
  agents: OutageAgent[];
  /** Runs parked until the computer (or another one) can take them. */
  waitingRuns: number;
}

/** Where waiting agents may move: another connected machine. */
export type OutageTarget = {
  kind: "machine";
  machineId: string;
  name: string;
  platform: string;
  /** The workspace's own computer (ADR 0056 §10). */
  managed?: boolean;
  online: boolean;
  brains: ComputerBrain[];
  /** Why it can't take them now, or null. */
  reasonOff: "offline" | "paused" | null;
};

/** What a turn on a computer is for, never its content. Ids are null when the author is gone. */
export type QueuePurpose =
  | { kind: "person"; userId: string | null }
  | { kind: "agent"; agentId: string | null }
  | { kind: "routine" }
  | { kind: "work" };

export interface QueueWhere {
  channelId: string;
  threadId: string | null;
  /** Two agents' private conversation, said only to who may see that work. */
  agents?: boolean;
}

/** What you may do with a row of the line (absent on an older server: nothing). */
export interface QueueAccess {
  /** You see it in the task manager: the row opens it. */
  canOpen?: boolean;
  /** You may stop it. */
  canStop?: boolean;
}

export interface QueueWorking extends QueueAccess {
  runId: string;
  agentId: string;
  purpose: QueuePurpose;
  where: QueueWhere;
  startedAt: string;
  /** An estimate (the agent's typical turn), never exact; null with no basis or past it. */
  estimatedEndAt: string | null;
  /** Past its typical turn: there is no honest end to give. */
  overdue?: boolean;
}

export interface QueueWaiting extends QueueAccess {
  runId: string;
  agentId: string;
  purpose: QueuePurpose;
  where: QueueWhere;
  /** A person waits on it: it goes first. */
  people: boolean;
  /** 1 = next. */
  position: number;
  estimatedStartAt: string | null;
  /** Who it waits for: for the head, the running turn expected to end first; behind it, the agents ahead in line. */
  after: string[];
  /** When it started waiting for room; null or absent (an older server): not known. */
  since?: string | null;
}

/** `GET …/machines/{machineId}/queue`: a computer's line; `computer.queue` org events say it changed. */
/** One conversation (or routine, or long work) an agent picks up when its plan or budget is back (ADR 0118). */
export interface UsageQueueRow {
  runId: string;
  kind: "conversation" | "routine" | "work";
  channelId: string;
  threadId: string | null;
  channelKind: string;
  /** Null for a DM. */
  channelName: string | null;
  /** What it answers ("Ver conversa" opens it). */
  messageId: string;
  /** Who asked (people's ids): the trigger's author, then whoever joined. */
  askers: string[];
  /** When it first paused. */
  since: string;
  /** What was posted after it in its conversation. */
  after: { count: number; names: string[] };
  state: "queued" | "answering";
  /** A routine's or a long work's title. */
  title: string | null;
  /** The viewer may say not to run it. */
  mayStop: boolean;
}

/** What an agent picks up when its plan or budget is back, in order (`GET …/agents/{agentId}/usage-queue`). */
export interface UsageQueue {
  agentId: string;
  reason: "plan" | "budget" | null;
  plan: string | null;
  resetsAt: string | null;
  /** A plan's line: when its plan was last read or asked about (absent: an older server). */
  checkedAt?: string | null;
  /**
   * A plan's line: the account it waits on, another than the agent's own when its run went on with the next account
   * (ADR 0041 §6); null: the computer's own sign-in, or a budget (absent: an older server).
   */
  account?: { id: string; label: string } | null;
  /** Every account of the order is at its limit: how many (`resetsAt`: when the first resets); null otherwise. */
  chain?: number | null;
  /** Other agents in the same plan's line. */
  sharedWith: string[];
  rows: UsageQueueRow[];
  /** Waiting in conversations the viewer can't read. */
  hidden: number;
  /** "Don't run any": the agent's owner and admins. */
  mayStopAll: boolean;
  /** Skipped in the last day as already handled (ADR 0136), newest first. */
  closed: UsageQueueClosedRow[];
}

/** Why a catch-up was skipped (`meta.usageWait.closed`), and who may answer it anyway. */
export interface CatchUpClosed {
  reason: "solved" | "withdrawn" | "task_canceled" | "mixed";
  who?: { name: string; userId?: string; agentId?: string };
  askers: string[];
  at: string;
}

export interface UsageQueueClosedRow {
  runId: string;
  channelId: string;
  threadId: string | null;
  channelKind: string;
  channelName: string | null;
  /** The skipped note ("Ver conversa" opens it). */
  messageId: string;
  closed: CatchUpClosed;
  /** Someone asked it to answer anyway. */
  continuedRunId: string | null;
  /** The viewer may press "Responder mesmo assim". */
  mayAnswer: boolean;
}

export interface ComputerQueue {
  machineId: string;
  name: string;
  /** It is away for what we do to it: the line waits for it. Absent: it isn't. */
  moving?: boolean;
  maintenance?: ComputerMaintenance | null;
  working: QueueWorking[];
  waiting: QueueWaiting[];
  /** A provider's computer where a run waits because its memory is short: a bigger one would help. Absent: no. */
  full?: boolean;
}

/** `GET …/machines/outages`. */
/** Why a computer's agents have no internet (`agentsReach`). */
export type NoInternetCause = "lent_offline" | "lent_stalled" | "ours" | "own";

export interface MachineOutages {
  outages: MachineOutage[];
  targets: OutageTarget[];
  /**
   * Computers online whose agents wait for the internet, with those agents: never outages (no banner, no "went
   * offline"), only the agents' presence reads them. Absent from an older server.
   */
  noInternet?: { machineId: string; cause: NoInternetCause; agentIds: string[] }[];
}

/** `POST …/machines/{machineId}/move-agents`. */
export interface MoveAgentsInput {
  agentIds: string[];
  target: { kind: "machine"; machineId: string };
}

export interface MoveAgentsResult {
  moved: string[];
  skipped: { agentId: string; reason: string }[];
  /** Waiting runs that started again on the new computer. */
  resumed: number;
  /** Runs that keep waiting for the old computer (they already changed files there). */
  stillWaiting: number;
  /** Moved agents whose plan is signed in only on the old computer (`kind`, a coding plan's `provider`). */
  planDropped?: PlanDropped[];
}

/** An agent moved without its plan: it stays signed in on the computer it left. */
export interface PlanDropped {
  agentId: string;
  kind: MachineAccountKind;
  provider: string | null;
}

/**
 * A runner's fetch of a coding CLI's pinned build (ADR 0228 §6): `fetching` (`done` bytes of `total`, null while
 * unknown), `ready`, or `failed` with why: `offline`, `hash_mismatch` (not the vendor's build, so never used),
 * `no_build` (none for that system), `disk_full`, or `failed`.
 */
export interface CliFetch {
  state: "fetching" | "ready" | "failed";
  version: string;
  done?: number;
  total?: number | null;
  reason?: "offline" | "hash_mismatch" | "no_build" | "disk_full" | "failed";
}

/** Org events about connected computers. */
export type MachineEvent =
  | { type: "machine.status"; machineId: string; online: boolean }
  | { type: "machine.paired"; machineId: string; name: string }
  | {
      type: "machine.updated";
      machineId: string;
      name?: string;
      paused?: MachinePause | null;
      /** `true`: what it allows changed; refetch the list (each person sees only what they may). */
      access?: MachineAccess | null | true;
      /** `true`: its Claude Code / Codex accounts changed (ADR 0041); refetch the agents' brain settings. */
      accounts?: true;
      /** `true`: the coding CLIs it found changed (protocol 41); refetch the agents' brain settings. */
      executors?: true;
      /** ADR 0228 §6: a fetch of a coding CLI moved on, ended or failed there (by CLI), patched in place. */
      cliFetch?: Partial<Record<string, CliFetch>>;
    }
  /** ADR 0036: a new pause state or access reported by the machine (also accepted inside `machine.updated`). */
  | { type: "machine.state"; machineId: string; paused?: MachinePause | null }
  | { type: "machine.access"; machineId: string; access?: MachineAccess | null }
  | { type: "machine.deleted"; machineId: string }
  /** Waiting agents moved off an offline computer ("Trocar computador"). */
  | { type: "machine.agents_moved"; machineId: string };

// ── Wiki (expected from the backend; the fake defines the shapes) ────────────

/** Who wrote a version: a person, or an agent (and the person who asked it). */
export interface WikiAuthor {
  type: "person" | "agent";
  id: string;
  /** For agents: "por Theo, a pedido de Walter". */
  onBehalfOf?: string | null;
}

/** Who sees a restricted wiki page besides owners: roles (`OrgRole` ids) and people. */
export interface WikiAudience {
  roleIds: string[];
  userIds: string[];
}

/** A wiki folder's audience: `audience` null = every member, `agentIds` null = every agent. */
export interface WikiFolderAudience {
  folder: string;
  audience: WikiAudience | null;
  agentIds: string[] | null;
  editors: WikiAudience | null;
  agentEditorIds: string[] | null;
}

export interface WikiPageSummary {
  id: string;
  /** URL key ("processos/onboarding"); changes when the page is renamed. */
  slug: string;
  title: string;
  /** "Processos/Vendas" ("" = the root). */
  folder: string;
  tags: string[];
  /** Bumped on every save. */
  version?: number;
  /** Only admins edit it. */
  locked?: boolean;
  /** "Fixadas": at the top of the wiki for everyone. */
  pinned?: boolean;
  /** "Sempre no contexto dos agentes": in every run of an agent that reads it (at most 3 per workspace). */
  agentContext?: boolean;
  /** Limited to these roles and people (owners always read it); null or missing = every member. */
  audience?: WikiAudience | null;
  /** Limited to these agents; null or missing = every agent. */
  agentIds?: string[] | null;
  /** Who edits among those who see it and hold `edit_wiki`; null or missing = all of them. */
  editors?: WikiAudience | null;
  /** The agents that edit it, among those that read it; null or missing = all of them. */
  agentEditorIds?: string[] | null;
  /** The folder whose audience it follows. */
  audienceFolder?: string | null;
  /** The start of the text, plain, for cards. */
  excerpt?: string;
  /** An imported page: `obsidian`, `github` or `files` (`WikiImportSource`). */
  sourceType?: string | null;
  /** An imported page: the name of what was imported (the vault, the repository, the folder). */
  sourceName?: string | null;
  /** The import that brought it (null for pages imported before imports had ids). */
  importId?: string | null;
  updatedAt: string;
  updatedBy: WikiAuthor;
  /** In the trash since then (the trash's list). */
  deletedAt?: string | null;
}

/** Agents that used pages (in their context or reading them), last 7 days. */
export interface WikiAgentReads {
  total: number;
  agents: { agentId: string; count: number }[];
}

/** "What the agents read most" on the wiki's home. */
export interface WikiTopRead extends WikiAgentReads {
  slug: string;
  title: string;
}

/** A note of an Obsidian vault, read by the app, sent to `POST …/wiki/import`. */
export interface WikiImportNote {
  title: string;
  folder?: string;
  body: string;
  tags?: string[];
  aliases?: string[];
  /** Embedded attachments already in the Drive: name as written in `![[…]]` → artifact id. */
  attachments?: Record<string, string>;
}

/** Where an import's notes came from: an Obsidian vault, a GitHub link, or Markdown files. */
export type WikiImportSource = "obsidian" | "github" | "files";

export interface WikiImportInput {
  source: { type: WikiImportSource; name: string };
  notes: WikiImportNote[];
  folder?: string;
  onConflict: "keep_both" | "skip";
  /** The same for every batch and retry of one import. */
  importId?: string;
}

/** What "Apagar" reaches: chosen pages, a folder with its subfolders, or one import (by id, or by vault for older ones). */
export type WikiBulkTarget =
  | { ids: string[] }
  | { folder: string }
  | { importId: string }
  | { source: { type: string; name: string } };

/** Pages a bulk change couldn't reach, with the error code. */
export type WikiBulkFailed = { id: string; title: string; code: string }[];

export interface WikiImportResult {
  created: WikiPageSummary[];
  skipped: string[];
  failed: { title: string; reason: "title" | "too_long" }[];
}

export type WikiGitHost = "github" | "gitlab" | "bitbucket" | "git";
export interface WikiGitConflict {
  id: string;
  path: string;
  pageId: string;
  kind: string;
  at: string;
}
export interface WikiGitConflictDetail extends WikiGitConflict {
  revision: string;
  wikiBody: string;
  gitBody: string;
  baseBody: string | null;
}
export type WikiGitResolution = { revision: string } & ({ choice: "wiki" | "git" } | { choice: "merge"; body: string });
export interface WikiGitSync {
  id: string;
  connectionId: string;
  host: WikiGitHost;
  repoPath: string;
  branch: string;
  directory: string;
  enabled: boolean;
  intervalMinutes: number;
  lastSyncedAt: string | null;
  lastCommit: string | null;
  lastError: string | null;
  running: boolean;
  pendingCount: number;
  pending: { id: string; title: string; folder: string }[];
  conflicts: WikiGitConflict[];
}
export interface WikiGitSyncInput {
  connectionId: string;
  repoPath: string;
  branch: string;
  directory?: string;
  intervalMinutes?: number;
  enabled?: boolean;
}
export interface WikiGitSyncResult {
  pulled: number;
  pushed: number;
  conflicts: number;
  lastCommit: string | null;
}

/**
 * Everything an import can create, in one shape for every source (ADR 0055).
 * The app parses another product's files into it where the person is (their
 * browser); `POST …/imports` plans it (`dryRun`) and applies the picked items;
 * `GET …/export` returns this workspace as one. Keys are the source's own ids:
 * they only link items to each other and tell a re-import what it created.
 * Never carries keys, tokens or passwords.
 */
export interface MigrationBundle {
  format: "agenteschat.bundle";
  version: 1;
  source: {
    /** The app it came from: an import source id ("openmausbot", "openclaw"…) or "agenteschat". */
    app: string;
    /** Stable id of the package or workspace in that app; with `app`, which earlier import an item belongs to. */
    ref: string;
    /** For the header ("Equipe de vendas", "~/.openclaw"). */
    name: string;
    files: string[];
  };
  agents: BundleAgent[];
  skills: BundleSkill[];
  channels: BundleChannel[];
  routines: BundleRoutine[];
  notes: BundleNote[];
  /** What the person does afterwards: connect an app, add a key, sign in. */
  todo: BundleTodo[];
  /** What doesn't come along: labels, with why when our export knows (`reason`, a code such as `private_or_archived_channel`). */
  leftOut: { kind: string; label: string; reason?: string }[];
}

export interface BundleAgent {
  key: string;
  /** The workspace's right hand (ADR 0137): an import never makes one, what it brings lands on the importer's own. */
  builtin?: "right_hand";
  name: string;
  handle: string;
  role: string;
  instructions: string;
  /** A model id of our catalog, else null (the workspace's suggestion). */
  model: string | null;
  appearance: { color?: string; eyes?: string; accessory?: string };
  /** Keys in `skills` this agent had on. */
  skills: string[];
  /**
   * How much it asks, from the source's approval mode, when it is made. `never` only from a team file the person
   * exported themselves, and the server sets it only for who manages agents.
   */
  approvals?: "always" | "never";
  /** Its department's name there, when it is made: the plan says which one it goes to (`ImportItemResult.department`). */
  department?: string;
}

export interface BundleSkill {
  key: string;
  /** The whole SKILL.md: frontmatter with `name` and `description`, then the body. */
  markdown: string;
}

export interface BundleChannel {
  key: string;
  name: string;
  topic: string;
  agents: { key: string; autoReply: boolean }[];
}

export interface BundleRoutine {
  key: string;
  name: string;
  /** Key of the agent that runs it. */
  agent: string;
  prompt: string;
  /** Key of a channel in the bundle; null posts in the importer's DM with the agent. */
  channel: string | null;
  /** A schedule, a call to an address of its own (made new here), or an event this server has. */
  trigger:
    | { cron: string; timezone: string | null }
    | { rule: ApiRule }
    | { at: string }
    | { webhook: true }
    | { event: "github.pr_opened" };
  /** It was off where it comes from, so it arrives off. Only when it is made: an update keeps it as the person left it. */
  paused?: boolean;
}

export interface BundleNote {
  key: string;
  /** Key of the agent it belongs to; null for the whole workspace. */
  agent: string | null;
  kind: "fact" | "preference" | "decision" | "note" | "lesson";
  title?: string;
  content: string;
}

export interface BundleTodo {
  /**
   * `webhook`: a routine that now has an address of its own here, to give the app that called the old one. `path`: a
   * file or folder an agent's instructions point at that the import didn't bring. `computer`: something to set up on
   * the agent's computer: a folder it worked in (`label` an absolute path) or a local MCP server (`label` its name).
   */
  kind: "connection" | "app" | "secret" | "model" | "file" | "path" | "webhook" | "computer";
  label: string;
  url?: string;
  /** Keys of the agents it matters to. */
  agents: string[];
}

export type ImportItemKind = "agent" | "skill" | "channel" | "routine" | "note";

export type ImportSkipReason =
  | "exists"
  | "model_not_in_catalog"
  | "invalid_skill"
  | "schedule_unsupported"
  | "schedule_in_past"
  | "secret_like"
  | "agent_not_picked"
  /** A routine whose channel isn't coming (unpicked, or a private channel with that name exists). */
  | "channel_not_picked"
  | "invalid"
  | "failed"
  /** A note on a created routine: its agent already had the most active routines, so it arrived paused. */
  | "too_many_routines";

export interface ImportItemResult {
  kind: ImportItemKind;
  key: string;
  label: string;
  action: "create" | "update" | "unchanged" | "skip";
  /**
   * Why it is skipped. On a create or update, a note: `model_not_in_catalog` (the workspace's
   * default model instead), `exists` (a public channel with that name: the agents join it).
   */
  reason?: ImportSkipReason;
  /** Fields cut to fit our limits. */
  trimmed?: string[];
  /** The @handle an agent gets (or got) when it isn't the bundle's: that one was taken, or is an id. */
  renamedTo?: string;
  /** The row created or updated (after an apply). */
  targetId?: string;
  /** A new agent's own approvals level from the bundle; none: it follows the workspace's. */
  approvals?: "always" | "never";
  /** The department a new agent goes to: the workspace's own of that name (as it writes it), else one made with it. */
  department?: string;
}

export interface ImportInput {
  bundle: MigrationBundle;
  dryRun: boolean;
  /**
   * `kind:key` of the items to apply; default every item (items left out aren't in the plan). One
   * apply creates or updates at most 200 (`import.too_many_items`): apply a big import in chunks,
   * in the plan's order (each call is safe to repeat).
   */
  pick?: string[];
}

export interface ImportPlan {
  items: ImportItemResult[];
}

/** One of an imported agent's own files, copied into its folder in the Drive (`POST …/imports/files`). */
export interface ImportFileInput {
  file: Blob;
  /** The file's name, for its download. */
  name: string;
  /** The agent the import made (or an earlier one did). */
  agentId: string;
  /** Where it goes in the agent's folder, keeping the source's folders. */
  path: string;
  /** For its first version (the importer's language). */
  note?: string;
}

export interface ImportedFile {
  /** `exists`: the folder had a file with that name already, and it stays as it was. */
  status: "created" | "exists";
  artifactId: string;
  /** `<folder>/<path>`. */
  title: string;
  /** The agent's folder in the Drive: its name. */
  folder: string;
}

/** A source package this workspace brought things from, with how many of each kind came. */
export interface ImportedSource {
  app: string;
  ref: string;
  counts: Record<ImportItemKind, number>;
}

/** Where a page is mentioned: other pages, messages, issues. */
export type WikiBacklink =
  | { kind: "page"; slug: string; title: string; excerpt?: string }
  | {
      kind: "message";
      channelId: string;
      messageId: string;
      channelName: string;
      /** In a direct conversation: who it is with (a DM's name is an internal key). */
      dm?: { type: "agent" | "person"; id: string } | null;
      excerpt: string;
      at: string;
    }
  | { kind: "issue"; number: number; title: string };

export interface WikiPage extends WikiPageSummary {
  body: string;
  version: number;
  createdAt: string;
  createdBy: WikiAuthor;
  /** Everyone who wrote it, most recent first. */
  authors: WikiAuthor[];
  backlinks: WikiBacklink[];
  /** The closest limited folder: this page can only be narrower. */
  folderAudience?: WikiFolderAudience | null;
  /** False when its editors' list leaves this reader out (a locked page or a missing `edit_wiki` still stop them). */
  canEdit?: boolean;
  /** Where it came from; an import keeps its attachments (name → Drive artifact id). */
  source?: { type: string; id: string; channelId?: string; attachments?: Record<string, string> } | null;
  /** Agents that used it in the last 7 days; the channel only when public. */
  reads?: WikiAgentReads & {
    last: { agentId: string; channelId: string | null; channelName: string | null; at: string } | null;
  };
}

export interface WikiVersion {
  version: number;
  at: string;
  author: WikiAuthor;
  note: string | null;
  /** A note the server wrote ("created the page"), translated as `wiki.note.{noteCode}`. */
  noteCode?: string;
  noteParams?: Record<string, string>;
}

export interface WikiPageInput {
  title: string;
  folder?: string;
  tags?: string[];
  body: string;
  /** Who sees it (ADR 0151), inside its folder's audience. */
  audience?: AudienceChoice;
}

/** `PUT …/wiki/pages/{slug}`: `baseVersion` is the version edited (409 `version_conflict` if it moved). */
export interface WikiUpdateInput {
  body: string;
  baseVersion: number;
  title?: string;
  folder?: string;
  tags?: string[];
  note?: string;
}

export interface WikiGraph {
  nodes: {
    slug: string;
    title: string;
    folder: string;
    tags: string[];
    agentId?: string | null;
    sourceType?: string | null;
    /** Absent from a server older than the wiki's views. */
    updatedAt?: string;
    /** The agent that saved it last; null: a person. */
    editorAgentId?: string | null;
  }[];
  edges: { from: string; to: string }[];
  /** Pages agents opened lately, the newest first; absent from a server older than the wiki's views. */
  reads?: { agentId: string; slug: string; at: string }[];
}

// ── Threads (ADR 0029; apps/server/src/routes/app/threads.ts) ──────────────────

export type ThreadState = "open" | "closed" | "archived";
export type ThreadTab = "all" | "working" | "missions" | "closed" | "archived";

/** What a thread's work waits on when none of it runs (`ThreadInfo.wait`): someone's approval or answer, its computer, a place in line. */
export type ThreadWait = "approval" | "input" | "computer" | "queued";
export type ThreadChange =
  | "created"
  | "title"
  | "context"
  | "moved"
  | "returned"
  | "closed"
  | "reopened"
  | "archived"
  | "unarchived"
  | "deleted";

/** A person or an agent in a thread (`id` null: someone who left). */
export interface ThreadActor {
  /** `app`: an integration app (ADR 0251). */
  type: AuthorType | "app";
  id: string | null;
}

/** The range of a conversation a thread was made from. */
export interface ThreadContext {
  channelId: string;
  firstMessageId: string;
  lastMessageId: string;
  excludedMessageIds: string[];
  /** The range left the channel (a stub stays there). */
  moved: boolean;
  /** Messages in the range now (deleted and excluded ones don't count). */
  count: number;
}

/** A task's conversation with something I haven't read (`GET …/unread-tasks`, ADR 0145). */
export interface UnreadTask {
  issueId: string;
  /** What names and opens it where the task isn't loaded; a server from before it sends neither. */
  number?: number;
  title?: string;
  /** Replies I haven't read: every one where I follow the conversation, else only those that mention me. */
  unread: number;
  mentions: number;
}

export interface ThreadInfo {
  /** The root message id (what replies carry as `threadId`). */
  id: string;
  channelId: string;
  channelName: string;
  channelKind: "channel" | "dm" | "task" | "file" | "code";
  /** Null: show `rootText`. */
  title: string | null;
  rootText: string;
  /** Its first message was deleted and the thread goes on: `rootText` says so in English, for apps from before. */
  rootDeleted?: true;
  rootAuthor: ThreadActor;
  state: ThreadState;
  createdBy: string | null;
  closedBy: string | null;
  closedAt: string | null;
  archivedBy: string | null;
  archivedAt: string | null;
  context: ThreadContext | null;
  replyCount: number;
  lastActivityAt: string;
  /** `meta`: a body the server wrote, shown in the reader's language (`previewBody`). */
  lastMessage: {
    author: ThreadActor;
    excerpt: string;
    meta?: PreviewMeta | null;
    /** A GIF or a sticker (ADR 0091): with no text, `previewBody` says which. */
    mediaKind?: MediaKind | null;
    createdAt: string;
  } | null;
  participants: ThreadActor[];
  /** An agent run is queued or running in this thread, or one a run here handed work to is. */
  working: boolean;
  /** An agent's question here waits on you, or an approval here that you may decide. */
  needsYou: boolean;
  /** With nothing of its work running and nothing waiting on you: what it waits on. Older servers send none. */
  wait?: ThreadWait | null;
  /** Since when its state holds: what waits on you, the work, or the wait (ISO). Older servers send none. */
  since?: string | null;
  /** The agent at it longest: the chip's orbit takes its tones. Older servers send none. */
  worker?: string | null;
  /** The soonest return an agent set here, still ahead: "Retorno às 00:32" when nothing else is on. */
  laterAt?: string | null;
  /** Open, and a model judged its matter done after its last message: offer one-click close. Never closes by itself. */
  /**
   * When "Responder" opened it (its first reply from the thread panel): replies from then on live in
   * the panel and the channel shows one line. Null: the channel shows its replies in the timeline.
   */
  openedByReplyAt: string | null;
  suggestedResolved: boolean;
  /** You may close, archive, rename or change the context. */
  canManage: boolean;
  /**
   * You follow it: notified of its replies, which count as unread in the
   * channel. By default whoever started it or wrote in it. Always sent by the
   * API; absent in `thread.updated` events (it is per person).
   */
  following?: boolean;
  /**
   * Replies you haven't read in a thread you follow, else those that mention you, at most 100. Always sent by the API;
   * absent in `thread.updated` events (it is per person).
   */
  unread?: number;
  /** The thread's mission, in short (details: `GET …/threads/{id}/mission`). */
  mission?: ThreadMissionSummary | null;
  createdAt: string;
}

export interface ThreadMissionSummary {
  id: string;
  /** The mission's agent (the row's avatar). */
  agentId: string;
  status: MissionStatus;
  planDone: number;
  planTotal: number;
  /** Plan items waiting for people, pending decisions and reviews; command cards for whoever answers them. */
  waitingYou: number;
}

export interface ThreadPage {
  threads: ThreadInfo[];
  nextCursor: string | null;
}

export interface ThreadFilters {
  tab?: ThreadTab;
  channelId?: string;
  agentId?: string;
  needsYou?: boolean;
  mine?: boolean;
  q?: string;
  cursor?: string;
  limit?: number;
}

export interface ThreadCreateInput {
  /** Where the thread lives. */
  channelId: string;
  /** Where the range comes from (default: `channelId`). */
  contextChannelId?: string;
  firstMessageId: string;
  lastMessageId: string;
  excludedMessageIds?: string[];
  title?: string | null;
}

export interface ThreadPatch {
  /** Empty or null: no title of its own. */
  title?: string | null;
  firstMessageId?: string;
  lastMessageId?: string;
  excludedMessageIds?: string[];
}

export type ThreadAction = "move" | "return" | "close" | "reopen" | "archive" | "unarchive";

/** `meta.threadStart` on the root of a thread made from a range: the channel shows it as a marker. */
export interface ThreadStartMeta {
  title: string;
  contextChannelId: string;
  firstMessageId: string;
  lastMessageId: string;
  count: number;
  moved: boolean;
  movedCount: number;
}

// ── Missions (ADR 0029; apps/server/src/routes/app/missions.ts) ────────────────

/** `awaiting_close`: every plan item is done and nothing runs; the owner (or a decider) concludes it. */
export type MissionStatus = "proposed" | "active" | "paused" | "awaiting_close" | "done" | "canceled";
export type MissionRole = "owner" | "decide" | "comment" | "none";
export type PlanItemStatus = "todo" | "doing" | "waiting_you" | "done" | "dropped";

export interface PlanItem {
  id: string;
  title: string;
  status: PlanItemStatus;
  note?: string;
}

/** Who programs a mission: Claude Code, Codex or the agent itself with its own tools. */
export type MissionExecutor = "claude" | "codex" | "agent";

/**
 * What the agent found before proposing a mission (ADR 0037 round 2), shown on the plan card:
 * `read` = code or files it read (icon: search), `data` = numbers from analytics, logs or errors
 * (icon: chart), `decision` = the one open question left for the person (icon: help; at most one).
 * `refs`: files with lines (`ReviewPrompt.swift:41`), links or ids it cites.
 */
export interface MissionFinding {
  kind: "read" | "data" | "decision";
  text: string;
  refs?: string[];
}

export interface Mission {
  id: string;
  /** The home thread (root message id). */
  threadId: string;
  channelId: string;
  agentId: string;
  ownerId: string | null;
  /** "claude" | "codex" | "agent". */
  executor: string;
  title: string;
  goal: string;
  /** What the agent found before proposing it (read only); empty when a person started it and planning found nothing yet. */
  findings: MissionFinding[];
  /** The `decision` finding's text: the one question left for the person (null: none). */
  openQuestion: string | null;
  status: MissionStatus;
  /** In a list, active with nothing running: an admin paused every agent, so nobody works on it now. */
  agentsPaused?: true;
  repoDir: string;
  resumeTasks: boolean;
  /** Autonomia: when the mission stops to ask a person before a command. */
  commandApproval: CommandApproval;
  plan: {
    version: number;
    done: number;
    total: number;
    waiting: number;
    /** Items in progress now. */
    doing: number;
    /** The latest plan in order (at most 40), for the strip. */
    items: Pick<PlanItem, "id" | "title" | "status">[];
  };
  pending: {
    decisions: number;
    provisional: number;
    reviews: number;
    suggestions: number;
    /** Requests to join (0 unless you can answer them). */
    joinRequests: number;
    /** Command cards waiting for an answer (0 unless you can answer them). */
    commands: number;
    /** Delivery cards waiting for you to conclude (0 unless you can answer them). */
    deliveries?: number;
  };
  /** You asked to join and nobody answered yet. */
  joinRequested: boolean;
  runningTasks: number;
  machine: {
    id: string;
    name: string;
    online: boolean;
    lentBy: string | null;
    /** Who can program on that computer (the plan card switches before Start). */
    executors: MissionExecutor[];
  } | null;
  /** Handed over without a computer: the owner sets one. */
  needsComputer: boolean;
  /** Your role in it. */
  role: MissionRole;
  /** You may start work, decide, review, pause and stop. */
  canAct: boolean;
  /** You may close it and change who takes part. */
  canManage: boolean;
  createdAt: string;
  startedAt: string | null;
  pausedAt: string | null;
  closedAt: string | null;
  closeReason: string | null;
  wikiPageId: string | null;
  /** ADR 0044: the mission's own branch in its copy of the project (null until it is prepared). */
  branch?: string | null;
  /** The branch it started from ("a partir de main"). */
  baseBranch?: string | null;
  baseSha?: string | null;
  /** Its copy of the project: being prepared, ready, failed (`worktreeError`), or removed at close. */
  worktreeState?: MissionWorktreeState;
  /** Why preparing failed (the last lines of the output). */
  worktreeError?: string | null;
  /** Why it is `failed` (`branch_missing`: the branch is gone, trying again starts over); null otherwise. */
  worktreeFailReason?: MissionSetupMeta["reason"] | null;
}

export type MissionWorktreeState = "none" | "preparing" | "ready" | "failed" | "removed";

/** `meta.missionSetup`: preparing the mission's copy of the project failed ("Tentar de novo"). */
export interface MissionSetupMeta {
  state: "failed";
  /** `branch_missing`: the mission's branch is gone from the computer; trying again starts over from the base. */
  reason: "setup" | "ensure" | "branch_missing";
  error: string;
  branch?: string;
  /** The thread's mission is used when absent. */
  missionId?: string;
}

export type MissionListStatus = "open" | "closed" | "waiting_you" | MissionStatus;

/** `GET …/missions` filters (the server's; the Missões tab sends them). */
export interface MissionListQuery {
  status?: MissionListStatus;
  channelId?: string;
  agentId?: string;
  /** Words of the title or the goal. */
  q?: string;
  limit?: number;
}

/** Same filters, any status: the tabs and the sidebar's count. */
export interface MissionCounts {
  active: number;
  waitingYou: number;
  closed: number;
}

export interface MissionList {
  missions: Mission[];
  counts: MissionCounts;
}

/** "Pedir para participar": answered by the owner and those who decide. */
export interface MissionJoinRequest {
  id: string;
  missionId: string;
  userId: string;
  name: string;
  status: "pending" | "accepted" | "declined";
  role: MissionParticipantRole | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

/** Why an agent can't run a mission for you. */
export type MissionIneligibleReason = "no_computer" | "exec_off" | "runner_outdated" | "not_in_audience";

/** An agent for "Nova missão": whether it can run a mission for you, and why not. */
export interface MissionEligibleAgent {
  agentId: string;
  handle: string;
  name: string;
  /** Older servers only listed eligible agents (absent = eligible). */
  eligible?: boolean;
  reason?: MissionIneligibleReason | null;
  /** You can choose its computer (an admin or its owner). */
  canManage?: boolean;
  machine: { id: string; name: string; online: boolean } | null;
  ready: boolean;
  /** Who can program on its computer ("Quem programa"), and the default. */
  executors: MissionExecutor[];
  defaultExecutor: MissionExecutor | null;
  /** The autonomy its new missions start with ("Usar como padrão"); absent on older servers. */
  commandApproval?: CommandApproval;
}

/** A command allowed for the whole mission ("Aprovar sempre"), in "O que já foi liberado". */
export interface MissionCommandRule {
  id: string;
  /** `Bash(swift build *)`. */
  rule: string;
  /** Who allowed it (user id). */
  by: string | null;
  createdAt: string;
}

/** "Configurações da missão": what the dialog reads besides the mission itself. */
export interface MissionSettings {
  missionId: string;
  rules: MissionCommandRule[];
  /** "Nesta missão: N liberados automaticamente · N perguntados · N bloqueados". */
  stats: { auto: number; asked: number; blocked: number };
  /** "Próximas missões do <agente>". */
  agentDefault: { commandApproval: CommandApproval; canSet: boolean; ownerId: string | null };
}

/** "Quem pensa" (ADR 0032): the API, or Claude Code / Codex on the agent's computer with a person's plan. */
export type BrainKind = "model" | "claude_code" | "codex" | "cursor" | "opencode" | "grok" | "antigravity" | "devin";

/** Why a computer brain can't be chosen now. */
export type BrainUnavailable =
  | "no_computer"
  | "exec_off"
  | "runner_old"
  | "tool_off"
  | "not_installed"
  /** Its runner hasn't said which CLIs it has yet. */
  | "not_reported"
  /** Its runner doesn't run this CLI on the computer's system (Cursor on Windows, for one). */
  | "system"
  /** It is there and can't start: the computer's row has its error (`Machine.cliErrors`). */
  | "cant_start"
  /** It is there at a version agentes.chat holds back: too old, or a blocked one (`BrainOption.outdated`). */
  | "cli_outdated"
  /** Codex on a Windows computer where no sandbox could hold its commands. */
  | "windows_sandbox";

export interface BrainModelOption {
  /** What is stored (`fable`, `opus`, `sonnet`, `haiku`, a Codex model). */
  value: string;
  label: string;
  modelId?: string;
  recommended?: boolean;
  /** Its context window in tokens. */
  contextWindow?: number;
  /** Cursor (ADR 0114): its CLI said the person's plan includes it; absent: it didn't say. */
  inPlan?: boolean;
  /** OpenCode (ADR 0132): a model of OpenCode's free tier (no key, no cost). Devin (ADR 0253): one the plan serves at no cost. */
  free?: boolean;
  /** The effort levels its CLI lists for it: Devin (absent: every level the apps offer), Codex (absent: up to high). */
  efforts?: BrainEffort[];
  /** Devin: it has a faster variant, which Velocidade's "Rápida" runs. */
  fast?: boolean;
}

export interface BrainOption {
  kind: BrainKind;
  available: boolean;
  reason?: BrainUnavailable;
  models: BrainModelOption[];
  defaultModel: string | null;
  /**
   * `partial`: Codex on a Windows computer without MXC, in Codex's own sandbox: its commands write only in the agent's
   * folders, but the internet is kept from them only in part. Absent from an older server.
   */
  sandbox?: "partial";
  /**
   * Antigravity: the newest Gemini isn't among its models, and why: the computer's agentes.chat is too old to bring a
   * CLI that runs it (`app_old`), its CLI predates it where the computer's setup installs it (`cli_old`), or no
   * account there has a plan that includes it (`plan`).
   */
  missing?: { modelId: string; label: string; why: "app_old" | "cli_old" | "plan" };
  /** With `cli_outdated`: the version reported, the oldest one that runs (absent: blocked), and the command that updates it. */
  outdated?: { version: string; min?: string; command?: string };
}

/** A computer the caller may give an agent, with what it offers. */
export interface BrainMachine {
  machineId: string;
  name: string;
  online: boolean;
  options: BrainOption[];
}

/** `GET …/agents/{id}/brain` (its owner or an admin; the team's right hand's `mine`, anyone). */
export interface AgentBrain {
  agentId: string;
  /**
   * The team's right hand only (ADR 0137 §11): `mine`, the viewer's own AI for their DM with it (`brain` `model`: none,
   * it thinks with the workspace's); `workspace`, what every DM thinks with while its person has none.
   */
  scope?: BrainScope;
  /** With `mine`: the workspace's AI (`model`: an API key), and whether it thinks for the viewer. */
  workspaceAi?: {
    brain: BrainKind;
    ownerId: string | null;
    servesYou: boolean;
    /** On a key: the workspace's key it thinks with; null with none (the server's own key may serve). */
    key?: { provider: string; label: string } | null;
  };
  brain: BrainKind;
  /** As stored; null = the brain's default. */
  model: string | null;
  effectiveModel: string | null;
  /** `os`: its system, where a plan doesn't run there (absent: an older server). */
  computer: { machineId: string; name: string; online: boolean; os?: string } | null;
  options: BrainOption[];
  /** Every computer the caller may give the agent, with what each offers ("Vai para o Mac mini"). */
  machines: BrainMachine[];
  canEdit: boolean;
  /** ADR 0041: the account on the agent's computer it thinks with; null = "Conta deste computador". */
  account: string | null;
  /**
   * "Só esta conta" (ADR 0041 §6): at its plan's limit it waits for `account`. Off: the run goes on with the next
   * account of the order (`nextAccounts`). Absent: an older server, which never moves.
   */
  accountPinned?: boolean;
  /** How much it thinks before answering; `auto` = picked per task; null = the brain's default. */
  effort: BrainEffortSetting | null;
  /** How fast it answers in conversations; kept whatever it thinks with, applied only where `speedFits`. */
  speed: BrainSpeed;
  /** The most context it reads, in tokens (200K, 400K or 1M), any brain; null = its model's window. */
  contextTokens?: number | null;
  /**
   * The agent's owner's accounts on its computer (both kinds) and the one it thinks with; "Conta deste
   * computador" isn't listed. A plan thinks only for its owner's agents (ADR 0059).
   */
  accounts: MachineAccount[];
  /** The viewer may add an account there for this agent: its owner or who manages it, on a computer where they add accounts. */
  canManageAccounts: boolean;
  /** False while the app on the computer is too old for accounts (nothing about them shows). */
  accountsSupported: boolean;
  /** Nobody but the agent's owner talks to it ("Atende outras pessoas" off). */
  onlyOwner: boolean;
  /** The viewer owns the agent: only they connect its plan. */
  canUsePlans: boolean;
  /**
   * True since plans serve the whole workspace (ADR 0059 §3): `accounts` has every plan on its computer that serves
   * everyone, and the viewer may give it any of them. Absent on older servers.
   */
  canUseOthersPlans?: boolean;
  /** It may go on past the plan's windows into what the plan's owner pays; false: a lent plan. Absent: an older server. */
  extraUsage?: boolean;
  /** "Conta deste computador" can think for it: whoever connected the computer owns the agent. */
  ownSignIn: boolean;
  /** "Conta deste computador"'s plan usage, by brain (absent: not known). */
  ownUsage: Partial<Record<MachineAccountKind, PlanUsage>>;
  /** Its Autonomia (its new missions' autonomy), copied with its setup (ADR 0094); absent on older servers. */
  autonomy?: CommandApproval;
  /** The workspace's live API keys, id and provider only: what its owner may move it onto (absent: an older server). */
  keys?: { id: string; provider: string }[];
  /**
   * On the API: the workspace's key its calls take now (its own, else its provider's), the one the picker shows chosen
   * even when it isn't the default; null with none or on a plan (absent: an older server).
   */
  keyId?: string | null;
  /**
   * On the API: the agent's stored model (`auto`, a catalog id, or `custom:<credentialId>:<model>`), the one the picker
   * shows chosen when reopened; null on a plan (absent: an older server).
   */
  apiModel?: string | null;
}

/** The team's right hand's AIs: the viewer's own, or the workspace's (admins). */
export type BrainScope = "mine" | "workspace";

/** ADR 0041 §5: `xhigh` may be stored; the page offers low, medium, high and max. */
export type BrainEffort = "low" | "medium" | "high" | "xhigh" | "max";
/** A level, or "Automático" (each run picks low, medium or high with the model). */
export type BrainEffortSetting = BrainEffort | "auto";

export type BrainSpeed = "standard" | "fast";

export type MachineAccountKind = "claude_code" | "codex" | "cursor" | "opencode" | "grok" | "antigravity" | "devin";

/** ADR 0041 §3, ADR 0059: a Claude Code or Codex account signed in on a connected computer (metadata only). */
export interface MachineAccount {
  id: string;
  kind: MachineAccountKind;
  label: string;
  /** Its owner gave it its name; false or absent (an older server): the automatic one ("Claude 2"), so the apps show the account by its email. */
  named?: boolean;
  /** Only for its owner. */
  email: string | null;
  /** `pro`, `max`, `ultra`, `team`… from what the CLI says (`planWordOf` names it). */
  plan: string | null;
  status: "active" | "signed_out";
  /** False: the computer's last look at its sign-in said nothing for sure; `status` is the last known (older servers leave it out). */
  statusKnown?: boolean;
  /**
   * Signed out by a refusal the computer saw: when, the HTTP status, and (its owner's eyes only) the CLI's words. Null
   * while signed in or not said; absent: an older server.
   */
  signedOut?: { at: string; httpStatus: number | null; said: string | null } | null;
  /**
   * Its provider put it on hold or restricted it: since when, and the provider's appeal link. No turn goes to it until
   * someone tries it again. Null: not held; absent: an older server.
   */
  hold?: { at: string; appealUrl: string | null } | null;
  /** Whose it is (the person who signed it in); null: nobody's. */
  ownerId: string | null;
  ownerName: string | null;
  /** The viewer owns it: only they rename it or pick it for an agent. */
  mine: boolean;
  /** Names of the agents that think with it (one at most, unless `shared`). */
  usedBy: string[];
  /** Their ids, in the same order (absent: an older server). */
  usedByIds?: string[];
  /** Its plan's usage limits; null: not known yet. */
  usage: PlanUsage | null;
  /** A key account's coding plan (`zai`, `kimi`, `minimax`, `opencode`); null: the CLI's own sign-in. */
  provider: string | null;
  /** The last 4 of a key account's key (its owner only). */
  keyHint: string | null;
  /** It thinks for every agent its owner gives it on that computer, with no new sign-in (absent: an older server). */
  shared?: boolean;
  /** Claude's organization it is signed in to (opaque), its owner's eyes only; null or absent: not known. */
  providerOrgId?: string | null;
  /** Who it thinks for (ADR 0059 §3): everyone in the workspace, or only its owner (absent: an older server). */
  serves?: PlanServes;
  /**
   * A ChatGPT plan's agents go on into its credits once its windows are full, which OpenAI's Automatic Reload may
   * charge to its owner's card. Off by default, only its owner turns it on (absent: an older server).
   */
  creditsOn?: boolean;
  /**
   * In an agent's "Quem pensa" (`GET …/brain`): it may think for that agent, its owner being in "Usar em agentes"
   * (absent: an older server, which says it with `serves`).
   */
  usable?: boolean;
  /**
   * Its place in the order of use of its computer's accounts of its kind (ADR 0041 §6), 0 first; null: after the
   * placed ones, oldest first (absent: an older server).
   */
  useOrder?: number | null;
  /**
   * The id of the oldest login of the same account on its computer: the same for every login of one account (Claude
   * signs in once per agent), whoever looks, where its email and key's end are its owner's (absent: an older server).
   */
  sameAs?: string;
  /**
   * A run at another account's limit may go on with it: Claude Code's or Codex's own sign-in (never a key), shared
   * between agents and signed in. Only these have a place in the order of use (absent: an older server).
   */
  movable?: boolean;
}

/** `GET …/ai-accounts/order`: one computer's Claude or ChatGPT accounts in their order of use (ADR 0041 §6). */
export interface AccountOrderGroup {
  machineId: string;
  computer: string;
  kind: MachineAccountKind;
  /** First to last. `canMove`: the viewer may move it (its owner or an admin). */
  accounts: (MachineAccount & { canMove: boolean })[];
}

/** Who a plan thinks for (ADR 0059 §3): everyone in the workspace, or only the person who connected it. */
export type PlanServes = "everyone" | "owner";

/** `GET …/ai-accounts`: the viewer's AI accounts on the organization's computers, and where they can add one. */
export interface AiAccounts {
  accounts: (MachineAccount & { machineId: string; computer: string })[];
  computers: AiComputer[];
  /** "Contas de IA" as one view (absent: an older server). */
  hub?: AiHub;
}

/**
 * Who besides its owner holds one of an AI account's permissions: nobody (`owner`), administrators (`admins`), the
 * holders of some roles (`roles`), some people (`people`) or everyone. In the apps: Só você, Você e administradores,
 * Cargos, Pessoas, Todos.
 */
export type AccountAudienceMode = "owner" | "admins" | "roles" | "people" | "everyone";

export interface AccountAudience {
  mode: AccountAudienceMode;
  /** With `people`. */
  userIds: string[];
  /** With `roles`. */
  roleIds: string[];
}

/**
 * Where an agent taken off an account thinks then (`POST …/ai-accounts/{id}/release`). `none`: with nothing, its
 * computer signed out or no key there (an older server says `own` or `api`).
 */
export type AccountReleaseTo =
  | { kind: "account"; accountId: string; name: string }
  | { kind: "own" }
  | { kind: "api" }
  | { kind: "none" };

/** One agent of an account's "Agentes" taken off it: `moved` (in a preview, would be) and where, or why it stays. */
export interface AccountReleaseResult {
  agentId: string;
  status: "moved" | "skipped";
  reason?: "not_allowed" | "not_on_account";
  to?: AccountReleaseTo;
  /** Moved: what it thought with before, a setup that puts it back (Desfazer). */
  before?: AgentSetup;
}

/**
 * An AI account's permissions. `manage` ("Gerenciar": rename, sign in again, remove), `use` ("Usar em agentes": whose
 * agents, by the agent's owner, and whose Lodi may think with it) and `reply` ("Atender todos": whom an agent on it
 * answers besides the agent's own owner; `owner` there reads "Só o dono do agente").
 */
export interface AccountPermissions {
  manage: AccountAudience;
  use: AccountAudience;
  reply: AccountAudience;
}

/** Why the viewer's agents can't think with an account: dimmed in the picker with this reason. */
export type AccountUseReason = "signed_out" | "held" | "owner_left" | "owner_only" | "not_allowed";

/** What the viewer may do with an AI account. */
export interface AccountRights {
  /** Rename it, remove it, choose `use`. */
  canManage: boolean;
  /** Choose `manage`: its owner. */
  canSetManage: boolean;
  /** The viewer's agents and Lodi may think with it; else `useReason`. */
  canUse: boolean;
  useReason?: AccountUseReason;
  /** Choose `reply`: its owner or an administrator. */
  canReplyAll: boolean;
}

/** A plan account in "Contas de IA", whoever connected it. */
export interface AiHubAccount extends MachineAccount {
  machineId: string;
  computer: string;
  permissions: AccountPermissions;
  rights: AccountRights;
}

/** A workspace API key in "Contas de IA": that it exists, for everyone; who uses it only for whoever manages keys. */
export interface AiHubKey {
  id: string;
  provider: string;
  label: string;
  keyHint: string;
  isDefault: boolean;
  usedBy?: { id: string; name: string }[];
  endpoint?: Credential["endpoint"];
}

/** `GET …/ai-accounts`'s `hub`: every account, the keys, the order of use and the API-key switch. */
export interface AiHub {
  accounts: AiHubAccount[];
  keys: AiHubKey[];
  order: AccountOrderGroup[];
  /** "Continuar com a chave de API quando todos os planos estiverem no limite" (off by default). */
  keyFallback: boolean;
  canManageKeys: boolean;
  /** Turns `keyFallback` on or off and moves anyone's account in the order. */
  canConfigure: boolean;
}

export interface AiComputer {
  machineId: string;
  name: string;
  online: boolean;
  /** Its system, where a plan doesn't run there (absent: an older server). */
  os?: string;
  /** The viewer connected it. */
  mine: boolean;
  /** The viewer adds accounts there (they connected it, or nobody did), on a runner that knows accounts. */
  canAdd: boolean;
  /** Its runner takes coding plans' keys. */
  keys: boolean;
  /** A new sign-in there thinks for all of the viewer's agents on it (absent: an older server). */
  shares?: {
    claude_code: boolean;
    codex: boolean;
    cursor?: boolean;
    opencode?: boolean;
    grok?: boolean;
    antigravity?: boolean;
    devin?: boolean;
    key: boolean;
  };
  /** Why a CLI of `brains` can't think there (absent: an older server). */
  off?: Partial<Record<MachineAccountKind, BrainUnavailable>>;
  /** What it can think with now: Claude Code (Claude and the coding plans) and Codex (ChatGPT). */
  brains: {
    claude_code: boolean;
    codex: boolean;
    cursor?: boolean;
    opencode?: boolean;
    grok?: boolean;
    antigravity?: boolean;
    devin?: boolean;
  };
  /**
   * "Conta deste computador": each CLI's own sign-in there, on a computer the viewer connected (absent: a server
   * too old to say). Its plan and usage when the computer reported them.
   */
  own?: Partial<Record<MachineAccountKind, { plan?: string; usage?: PlanUsage }>>;
}

/** A plan's usage window: how much of it is used (0–100) and when it resets. */
export interface PlanWindow {
  kind: "five_hour" | "seven_day" | "seven_day_opus" | "seven_day_sonnet" | "monthly" | "other";
  /** `other`: the provider's name for it ("Extra usage", a model's name). */
  label?: string;
  usedPercent: number;
  resetsAt?: string;
  /** When this window was last read, where that is before the reading's `at`. */
  at?: string;
}

/** A plan's usage limits, as the CLI on its computer said them (`at`); no token is ever read. */
export interface PlanUsage {
  windows: PlanWindow[];
  /** The plan refused a request for its limit (until a window resets). */
  limited?: boolean;
  source: "turn" | "probe";
  at: string;
  /** A ChatGPT plan's credits, spent once its windows are full; `balance` only for the account's owner. */
  credits?: { left: boolean; unlimited?: true; balance?: number; ended?: true };
  /** Its sign-in's owner turned on going on into the credits; absent: they are never spent. */
  creditsOn?: true;
  /**
   * Models at a limit of their own, by model id: until `until` (absent: unknown), `region` the model needs, or `off`
   * the plan refused it for the key. The usage views list them, one line each, as the quota per model.
   */
  models?: Record<string, { at: string; until?: string; region?: true; off?: true; inactive?: true }>;
  /** On a plan whose models have their own limits: the model that last answered with this key. */
  answered?: string;
  /** Stuck at its limit: when the server last asked its computer to read it again. */
  checkedAt?: string;
}

export interface AgentBrainInput {
  /** The team's right hand: the viewer's own AI (`mine`, the server's default) or the workspace's (admins). */
  scope?: BrainScope;
  brain?: BrainKind;
  model?: string | null;
  /**
   * "Atende outras pessoas" turned off: false lets in whoever its "who can talk" list allows (everyone with no list).
   */
  onlyOwner?: boolean;
  /** One of the viewer's own accounts; null = "Conta deste computador". */
  account?: string | null;
  /** The account thinks for another agent: take it from that one. */
  moveAccount?: boolean;
  /** "Só esta conta". Omitted = keep. */
  accountPinned?: boolean;
  effort?: BrainEffortSetting | null;
  speed?: BrainSpeed;
  /** 200K, 400K or 1M tokens; null = the model's window; omitted = keep. */
  contextTokens?: number | null;
}

/** One agent's "Quem pensa" as a value, to use on other agents (ADR 0094, `POST …/agent-setup`). */
export interface AgentSetup {
  brain: BrainKind;
  /** The API brain: the agent's model (`auto` included). A computer brain: its model as stored (null: the default). */
  model: string | null;
  /** The API brain's key; null = the workspace's default; omitted = each agent keeps its own. */
  key?: string | null;
  /** A computer brain: the computer it thinks on, and its account there (null: that computer's own sign-in). */
  machineId?: string | null;
  account?: string | null;
  effort?: BrainEffortSetting | null;
  /** Omitted = each agent keeps its own. */
  speed?: BrainSpeed;
  contextTokens?: number | null;
  /** "Atende outras pessoas" off, for the agents that move onto the plan. */
  onlyOwner?: boolean;
  /** Its Autonomia, wherever the caller may set it by hand, whatever the AI takes; omitted = each keeps its own. */
  autonomy?: CommandApproval;
  /** Only in what puts an agent back (`AgentSetupResult.before`): it had no computer. */
  noComputer?: true;
  /** Only the account or the key changes: each agent keeps how it thinks where the new one runs its model. */
  accountOnly?: true;
}

/** Why an agent can't take a setup. */
export type AgentSetupReason =
  | "not_allowed"
  | "admins_only"
  | "account_owner"
  | "account_single"
  | "other_computer"
  | "model_missing"
  | "failed";

/** What a setup does to one agent (in a preview, would do). */
export interface AgentSetupResult {
  agentId: string;
  /** Its AI. `same`: it already thinks this way; `skipped`: it takes none of the AI (`reason`), maybe the Autonomia. */
  status: "applied" | "same" | "skipped";
  /** It keeps the account it has (another person's plan) and takes the rest: its name; null = its computer's own. */
  keeps?: { account: string | null };
  /** It had no computer: it works on the account's from now on (in a preview, would). */
  computer?: { id: string; name: string };
  reason?: AgentSetupReason;
  /** `owner` (account_owner, not the caller's), `agent` (account_single), `computer`, `plan` and `model`. */
  params?: Record<string, string>;
  /** Its Autonomia changes, whatever its AI does: wherever the caller may set it by hand, `skipped` agents too. */
  autonomy?: { from: CommandApproval; to: CommandApproval };
  /** It lets more people talk to it on its owner's plan, someone else's: the apps ask first (`setupPlanQuestion`). */
  opensPlan?: true;
  /** Changed: what it thought with before (its Autonomia when that changed), a setup that puts it back (Desfazer). */
  before?: AgentSetup;
  /** A Desfazer: it took the setup, yet isn't back as it was in every part (its account, whom it answers, Autonomia). */
  differs?: true;
}

/** `GET …/agent-setup`: what a new agent starts thinking with (the last setup saved or used on others). */
export interface NewAgentSetup {
  brain: BrainKind;
  model: string | null;
  /** The API brain's key, still the workspace's; null = the workspace's default. */
  key: string | null;
  contextTokens: number | null;
  /** A computer brain: where it thinks. */
  computer?: { machineId: string; name: string };
  /** Its account there; null = that computer's own sign-in. */
  account?: {
    id: string;
    label: string;
    /** Its owner gave it its name; false or absent (an older server): shown by its email. */
    named?: boolean;
    email?: string | null;
    plan?: string | null;
    provider: string | null;
    mine: boolean;
    free: boolean;
  } | null;
  /** The computer's own sign-in thinks for the caller's agents there (they connected it). */
  ownSignIn?: boolean;
  effort?: BrainEffortSetting | null;
  /** Its Autonomia; null or absent = the default. */
  autonomy?: CommandApproval | null;
}

/** `POST …/machines/{id}/account-logins` (201): what the person needs to sign in. */
export interface AccountLoginStart {
  loginId: string;
  kind: MachineAccountKind;
  /** The provider's own page (Claude's sign-in, the device page for Codex, or where a plan's key is made). */
  url: string;
  /** A coding plan's key account. */
  provider?: string;
  /** Claude Code: the computer's one-time key the pasted code is sealed to. */
  publicKey?: string;
  /** Codex: the one-time code to type on the device page. */
  userCode?: string;
  expiresAt: string;
}

/** Why a sign-in ended on the computer (mirror of `ACCOUNT_LOGIN_FAILURES` in `@agenteschat/adapters`). */
export type AccountLoginFailure =
  | "not_installed"
  | "no_tty"
  | "network"
  | "bad_code"
  | "cli_exit"
  | "not_signed_in_after_login"
  | "status_unknown"
  | "no_token"
  | "not_kept"
  | "sandbox"
  | "timeout"
  | "canceled";

/** `GET …/account-logins/{loginId}`. */
export interface AccountLoginStatus {
  state: "waiting" | "done" | "failed" | "expired";
  account?: MachineAccount;
  error?: string;
  /** `failed` or `expired` on the computer: why (an older runner sends none). */
  code?: AccountLoginFailure;
  /** With `code`: what the CLI itself said, in English. */
  message?: string;
  /** `failed`: the viewer already has this account on that computer, named `label` (an older server sends no `account`). */
  duplicate?: { label: string; account?: MachineAccount };
  /** `failed`: signing in again came back as another account, this email; the account stays signed out. */
  signedInAs?: string;
}

/** `GET …/missions/{id}/brain`: who does the work and with which model. */
export interface MissionBrain {
  missionId: string;
  /** The override; null = from the executor. */
  brain: BrainKind | null;
  model: string | null;
  effectiveBrain: BrainKind;
  effectiveModel: string | null;
  options: BrainOption[];
  canSetBrain: boolean;
  canSetModel: boolean;
}

/** "Ver saída": the last lines of a task, from the computer or what the server kept. */
export interface TaskOutput {
  taskId: string;
  status: MachineTaskStatus;
  source: "computer" | "saved";
  lines: string[];
  truncated: boolean;
}

/** Autonomia ("Pergunta sempre", "Só o que é arriscado", "Não pergunta"): every command, only the risky ones (low-risk ones allowed automatically), or never (but the blocked ones). */
export type CommandApproval = "always" | "low_risk_auto" | "never";

/** `meta.missionAutoApproved`: a command allowed without a card (one quiet line, Revogar). */
export interface MissionAutoApprovedMeta {
  missionId: string;
  taskId: string;
  tool: string;
  command: string;
  reason: "low_risk" | "never";
}

export interface MissionCreateInput {
  agentId: string;
  goal: string;
  title?: string;
  /** Where it starts (a new thread there). */
  channelId?: string;
  /** Or the thread that becomes its home. */
  threadId?: string;
  /** The repository on the computer, relative to the agent's folder. */
  folder?: string;
  /** Default: Claude Code when the computer has it, else the agent itself. */
  executor?: MissionExecutor;
  /** Default: low_risk_auto. */
  commandApproval?: CommandApproval;
}

export interface MissionDecision {
  id: string;
  missionId: string;
  taskId: string | null;
  messageId: string | null;
  question: string;
  options: string[];
  recommendation: string | null;
  why: string | null;
  impact: string | null;
  blocking: boolean;
  status: "pending" | "provisional" | "taken";
  chosen: string | null;
  chosenBy: string | null;
  chosenAt: string | null;
  opinions: { userId: string; option: string; at: string }[];
  createdAt: string;
}

export interface MissionReview {
  id: string;
  missionId: string;
  taskId: string | null;
  messageId: string | null;
  title: string;
  summary: string;
  prUrl: string | null;
  artifactIds: string[];
  status: "pending" | "approved" | "changes_requested";
  note: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export type MissionParticipantRole = "decide" | "comment";

export interface MissionParticipants {
  owner: { userId: string; name: string } | null;
  participants: {
    userId: string;
    name: string;
    role: MissionParticipantRole;
    addedBy: string | null;
    createdAt: string;
  }[];
}

export type MachineTaskStatus = "queued" | "running" | "interrupted" | "done" | "failed" | "canceled";

/** A background task on a connected computer (one session of a mission's executor). */
export interface MachineTask {
  id: string;
  agentId: string;
  machineId: string;
  channelId: string;
  threadId: string | null;
  missionId: string | null;
  title: string;
  executor: string;
  status: MachineTaskStatus;
  exitCode: number | null;
  seconds: number | null;
  lastLine: string | null;
  files: string[];
  /** A pull request it opened (detected by the server). */
  prUrl?: string | null;
  branch: string | null;
  cwd: string | null;
  resumedFromId: string | null;
  resumedTaskId: string | null;
  startedAt: string | null;
  endedAt: string | null;
  lastEventAt: string | null;
  createdAt: string;
  /** ADR 0044 (missions): writes in the mission's copy, only reads, or prepares the copy. */
  mode?: "write" | "read" | "setup" | null;
  /** The commits it started from and ended at ("O que mudou" per session). */
  startSha?: string | null;
  endSha?: string | null;
}

export type MissionFileName = "mission.md" | "decisions.md" | "notes.md";

export interface MissionFile {
  name: MissionFileName | string;
  content: string | null;
  source: string | null;
  writtenAt: string | null;
  updatedAt: string | null;
}

/** A `.agentes/` file edited on the machine: we kept the approved version. */
export interface MissionFileEdit {
  id?: string;
  name?: string;
  approved?: string;
  edited?: string;
  diff?: string;
  at?: string;
  [key: string]: unknown;
}

export interface MissionFiles {
  files: MissionFile[];
  editedOnMachine: MissionFileEdit[];
}

/** `/summary`: where it stands, from the database. */
export interface MissionSummary {
  missionId: string;
  text: string;
  plan: { done: number; total: number; doing: number; waiting: number };
  running: number;
  pendingDecisions: number;
  provisionalDecisions: number;
  pendingReviews: number;
}

export interface MissionPlanVersion {
  version: number;
  items: PlanItem[];
  source: string;
  taskId: string | null;
  createdAt: string;
}

/** `/plan`: the latest version and the history. */
export interface MissionPlan {
  missionId: string;
  current: MissionPlanVersion | null;
  history: MissionPlanVersion[];
}

export type MissionControl = "start" | "pause" | "resume" | "stop";

/** `meta.missionPlan`: the plan card (Começar / Mudar algo). */
/** `meta.missionLink` on an agent's reply: the mission it proposed, whose thread lives elsewhere. */
export interface MissionLinkMeta {
  missionId: string;
  threadId: string;
}

export interface MissionPlanMeta {
  missionId: string;
  title: string;
  goal: string;
  computer: string;
  executor: string;
}

/** `meta.missionReport`: a report the executor wrote in the thread. */
export interface MissionReportMeta {
  missionId: string;
  taskId: string;
  status: string;
  executor: string;
  computer: string | null;
  main: boolean;
}

/** `meta.missionPlanChange`: one line per plan change. */
export interface MissionPlanChangeMeta {
  missionId: string;
  version: number;
  added: { id: string; title: string }[];
  removed: { id: string; title: string }[];
  changed: { id: string; title: string; from: PlanItemStatus; to: PlanItemStatus; renamedFrom?: string }[];
}

/** `meta.missionSuggestion`: a person without the right to ask for work addressed the agent. */
export interface MissionSuggestionMeta {
  status: "pending" | "accepted" | "declined";
  missionId: string;
  by?: string;
  at?: string;
}

/** `meta.machineTask`: the notice when a background task ended. */
export interface MachineTaskMeta {
  id: string;
  title: string;
  status: MachineTaskStatus;
  exitCode: number | null;
  seconds: number;
  computer: string;
  executor: string;
  branch?: string;
  lastLine?: string;
  files?: string[];
  result?: string;
  missionId?: string;
  /** Commands it was refused with nobody to ask ("Bloqueado", "Liberar e repetir"). */
  blocked?: { tool: string; command: string }[];
}

/** `meta.missionCommand`: the executor asks to run a command off its allow list (the command card). */
/**
 * The end of a mission (`complete_mission`, or `auto` when every plan item
 * is done and nothing runs): what was delivered, what to check (per-person
 * checks), Concluir missão / Pedir ajustes.
 */
export interface MissionDelivery {
  id: string;
  missionId: string;
  taskId: string | null;
  messageId: string | null;
  auto: boolean;
  summary: string;
  artifactIds: string[];
  paths: string[];
  checklist: { id: string; text: string; checkedBy: string[] }[];
  status: "pending" | "accepted" | "changes_requested" | "superseded";
  note: string | null;
  saveToWiki: boolean;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

/** `meta.missionDelivery` on the delivery card's message. */
export interface MissionDeliveryMeta {
  missionId: string;
  id: string;
}

export interface MissionCommandMeta {
  id: string;
  missionId: string;
  taskId: string;
  tool: string;
  command: string;
}

/** A command the executor asked to run, and what became of it. */
export interface MissionCommand {
  id: string;
  missionId: string;
  taskId: string;
  tool: string;
  command: string;
  state: "pending" | "allowed" | "denied" | "expired";
  /** "Aprovar sempre": the rules it adds (`Bash(swift *)`). */
  rules: string[];
  decidedBy: string | null;
  decidedAt: string | null;
  always: boolean;
  /** "Aprovar sempre para o agente" is offered: the kind of command it keeps (`gh issue create`). Older servers leave it out. */
  agentKind?: string | null;
  /** The person chose it. */
  forAgent?: boolean;
  createdAt: string;
  expiresAt: string;
}

/** A mission command card's answer: `always` for the rest of the mission, `agent` that kind for the agent for good. */
export type MissionCommandDecision = "allow" | "deny" | "always" | "agent";

// ── Notifications (contract: one inbox per person per organization) ─────────────

export type NotificationKind =
  | "mention"
  /** ADR 0297: a call ringing the person (resolved when the ring stops), and one they missed. Open the conversation. */
  | "call_incoming"
  | "call_missed"
  /**
   * ADR 0333: too many emails of the workspace's agents came back or were reported as spam, so none leaves for now (who
   * configures the workspace). `latest.reason`: `bounce` or `complaint`; `latest.percent`: the share. Done once over.
   */
  | "mail_paused"
  /**
   * ADR 0333: the workspace's own email domain, `latest.title` (who configures the workspace). `latest.reason`:
   * `broken`, its DNS records are gone and email from it waits; `given_up`, gone for 30 days, so the agents are back on
   * the default addresses. Opens the workspace's email settings. Done once the domain works again or is removed.
   */
  | "mail_domain"
  /**
   * ADR 0333: `count` conversations by email with people outside got no answer because of whom the agent (the actor,
   * `source.agentId`) answers, to who decides for it. Opens the only one (`source.mailThreadId`) or the agent's Email.
   * Done by itself once they are read, answered or in Spam.
   */
  | "mail_unanswered"
  | "thread_reply"
  | "dm"
  | "agent_reply"
  | "agent_question"
  | "issue_assigned"
  | "issue_comment"
  | "issue_status"
  | "approval"
  | "mission_finished"
  | "mission_stopped"
  /** ADR 0053: the agent told people what a routine found. Opens its message (`source.channelId`, `messageId`). */
  | "routine_finished"
  /** A routine's failure streak began (one per streak; the next good run resolves it). Opens it in Rotinas. */
  | "routine_failed"
  /** ADR 0097: an agent's run in a conversation failed for good (`latest.reason` coded). Opens that conversation. */
  | "run_failed"
  /** The server paused a routine (`latest.reason`: its coded `pausedReason`). Opens it in Rotinas. */
  | "routine_paused"
  | "routine_script"
  /** A routine waits for its computer (once per outage; `source.machineId`). Opens it in Rotinas. */
  | "routine_stalled"
  /**
   * A routine set to act couldn't call an agent its creator can't talk to (the agent's owner, else who manages
   * agents). Opens the agent's page; `source.userId` is the creator, whom its action lets talk to it.
   */
  | "agent_unreached"
  /** A routine's run waits for its agent's plan to reset (once per outage). Opens it in Rotinas. */
  | "routine_waiting_plan"
  | "plan_reset_unknown"
  /** ADR 0136: an agent back from its plan or budget skipped catch-ups that looked handled (its owner; `count`). */
  | "catch_up_closed"
  /** ADR 0136: who asked, when their catch-up was skipped crediting someone else (`latest.title` who, `latest.reason`). */
  | "catch_up_closed_asker"
  | "reaction"
  /** ADR 0036 §5: a new computer joined the organization (admins). `source.machineId`; `source.label` = its name. */
  | "machine_connected"
  /** A computer ran a connect link and asks to join (its maker). `source.requestId`; `source.label` = its name. */
  | "device.join_request"
  /** Someone else's agent uses this person's device (once per run). `source.phoneId` or `machineId`; Stop. */
  | "device.in_use"
  /** An agent asks to use this person's device. `source.requestId`; Allow once, Always, No. */
  | "device.access_request"
  /**
   * Someone asks this person to turn a tool on on their computer (`POST …/access/ask`): `source.machineId`, its name in
   * `source.label`, the tool in `latest.reason`, the asker as actor; the row turns it on in one click.
   */
  | "device.tool_request"
  /** Someone needs a coding CLI installed on this person's computer: `latest.reason` the program, one-click install. */
  | "device.cli_request"
  /**
   * An agent waits for a folder on this person's computer (`request_folder_access`): `source.machineId`, its name in
   * `source.label`, the folder in `latest.title`, its reason in `latest.text`, the agent as actor. Waiting; answered on
   * the computer itself, and done once it says so.
   */
  | "device.folder_request"
  /**
   * ADR 0237: a computer paired before agents could use a person's internet lends its own now (its owner, else who
   * configures the workspace), once: `source.machineId`, its name in `source.label`. Inbox only, "Turn off" on the row.
   */
  | "device.internet_shared"
  /**
   * "Pedir a um admin" (`POST …/admin-asks`): the asker as actor, what in `latest.reason` (`channel_agent` with
   * `source.channelId` and `agentId`, waiting until added; `create_agents`; `webhook` with the service in `latest.title`).
   */
  | "admin_ask"
  /** Someone asks to talk to an agent of mine that doesn't answer them (`talk-asks.ts`). `source.requestId` the ask. */
  | "talk_request"
  /** Someone's agent waits for this person's device to come back. `source.phoneId` or `machineId`. */
  | "device.waiting"
  /** ADR 0040 §6: an agent needs a person in its browser (sign in, a code). `source.handoffId`. */
  | "browser_handoff"
  /**
   * ADR 0027: an agent waits for a secret only this person can give (`latest.title` its name, `latest.text` what it
   * is for, `latest.expiresAt`). Opens the conversation at its card, where it is typed: never answered in the inbox.
   */
  | "secret_request"
  /**
   * ADR 0056 §8: the workspace was held, suspended or restored (owners and admins). `latest.statusTo`, `latest.text`:
   * why. On agentes.chat Cloud also an agent held (`statusTo: "agent_hold"`, `latest.holdKind`, `source.agentId`).
   */
  | "org_standing"
  /** ADR 0056 §10: the workspace's own computer is ready (owners). `source.machineId`; `source.label` = its name. */
  | "computer_ready"
  /**
   * ADR 0068: someone asks to join through the invitation link (owners and admins). Waiting; no actor;
   * `latest.title` the newest name, `count` how many asked while it was unread. Opens Members.
   */
  | "join_request"
  /**
   * ADR 0090: someone accepted the email invitation this person sent. The person as actor, `latest.title` their
   * name, `source.label` the workspace's. Inbox only. Opens Members.
   */
  | "invitation_accepted"
  /** ADR 0107 §7: the workspace used its Composio calls for the month (connector admins). `latest.title`: the month. */
  | "composio_limit"
  /**
   * ADR 0079 amendment of 2026-12-16: past its platform AI for the month, the workspace's own AI key refused the small
   * model that decides in its place (who manages billing or AI keys, once a month). `source.label`: the model;
   * `latest.title`: the month; `latest.text`: the provider's reason.
   */
  | "platform_ai_refused"
  /**
   * ADR 0110: an agent's owner asks for one more browser profile for it (the people who grant profiles). Waiting;
   * `source.agentId` and its name in `source.label`. Opens the agent's page.
   */
  | "browser_profile_request"
  /** ADR 0115: a computer's disk passed 85% in use (admins). `source.machineId`; `latest.diskUse`, `latest.diskFreeGb`. */
  | "computer_disk_full"
  /** ADR 0133: a computer has no Google Chrome for its agents' browsers (who connected it). `source.machineId`. */
  | "computer_no_chrome"
  | "agents_no_internet"
  /**
   * ADR 0241: a computer the agents work on has been away 10 minutes (who configures the workspace). Once per outage;
   * `source.machineId` and its name in `source.label`, `latest.since`, `latest.runs`, `latest.calls`.
   */
  | "computer_down"
  /** ADR 0241: that computer is back (who heard it was down), with the same fields. Opens the computer. */
  | "computer_back"
  /** ADR 0059 §8: someone else took control of the person's agent's desktop. Once a day per agent; `source.agentId`. */
  | "desktop_taken"
  /**
   * ADR 0059 §3: someone gave an agent the person's plan (`use_others_plans`). One per agent and account;
   * `source.agentId`, `source.accountId`, `latest.plan`. "Tirar de volta" (`takeBackPlan`) makes it done.
   */
  | "plan_lent"
  /**
   * ADR 0059 §3: the person's plan serves everyone in the workspace now. `source.accountId`, its name in `latest.plan`;
   * "Mudar para Só eu" (`setAccountServes`) makes it done.
   */
  | "plan_serves"
  /**
   * A model an agent thinks with left its plan's live list, so its turns run another (the agent's owner, once per agent
   * and model). `source.agentId`, the model in `latest.title`, the plan in `latest.plan`, what runs now in
   * `latest.nowModel`. Choosing another model makes it done.
   */
  | "plan_model_dropped"
  /**
   * A plan the person connected is almost at its weekly or monthly limit, once per limit and renewal: `latest.plan`,
   * `latest.provider`, `latest.percent`, `latest.window`, `latest.resetsAt`. Opens their AI accounts.
   */
  | "plan_near_limit"
  /**
   * Someone else's plan left an agent and its owner's own sign-in answers only them, so only its owner talks to it now
   * (the agent's owner, one per agent while unread). `source.agentId` and its name in `source.label`.
   */
  | "audience_narrowed"
  /**
   * ADR 0119: an AI app connected as this person created things for them. One per connection while unread;
   * `latest.title` the app's name, `latest.created` how many of each kind; opens `source.agentId` or `source.routineId`.
   */
  | "app_created"
  /**
   * ADR 0135: a widget's alert condition was met (whoever turned its alert on). Waiting; `source.widgetId`,
   * `source.dashboardId`, `source.agentId`, the widget's title in `source.label`, what the agent saw in `latest.text`.
   * Opens the widget.
   */
  | "widget_alert"
  /**
   * ADR 0135: a widget stopped updating (its creator), once per failure streak. `latest.reason` the coded reason
   * (`widgetFailureKey`); `agent_reported`: the agent's words in `latest.text`. Inbox only. Opens the widget.
   */
  | "widget_failed"
  /**
   * ADR 0135: an agent asks to show a board to more people (the person it made it for). Waiting; `source.dashboardId`,
   * `source.agentId`, the board's title in `source.label`, `latest.statusTo` `workspace` or `roles` (the roles' names
   * in `latest.names`), the agent's reason in `latest.text`. Opens the board, where Publish / Keep only for me are.
   */
  | "dashboard_proposal"
  /**
   * An update of a skill from its link: `latest.statusTo` `updated`, `waiting` (it changes files that run: who manages
   * skills, waiting, the files in `latest.title`) or `failed` (`latest.reason` its code). `source.skillId`, its name in
   * `source.label`. Opens the skill.
   */
  | "skill_update"
  /**
   * ADR 0137: someone asked the right hand for a change only others decide and sent it ("Pedir a um admin"). Waiting;
   * `source.proposalId` (or `source.messageId` for a new agent's card), `source.agentId` and `label` the agent,
   * `latest.text` why. Done once someone decides. Also a card an agent posted, quietly, for who may answer it: a team,
   * an app to connect or a skill to install (`source.action` `team_proposal`, `connect_app`, `install_skill`), `label`
   * the app or the skill, `latest.agents` how many agents, answered at `source.messageId` (`isCardAsk`).
   */
  | "change_request"
  | "proposal_waiting"
  /**
   * ADR 0219: an agent applied a change it judged worth making to an agent this person looks after (or the workspace's
   * context): one row a day while unread, `count`, `latest.title` the newest change, `source.agentId`/`label` the agent
   * it changed, `source.proposalId`, the applying agent as actor. Inbox only.
   */
  | "proposal_applied"
  /**
   * ADR 0141: a person's monthly AI limit, `source.userId` the person, `latest.statusTo`: `warning` (80%, the
   * person), `reached` (who decides; `reached_notify` to the person when the limit only notifies), `request` (who
   * decides, waiting, with `raiseToUsd`), `raised` or `refused` (the person). The person's own carry a percent only.
   */
  | "usage_limit"
  /**
   * ADR 0139: someone chose this person to approve for them (`latest.statusTo` `always` or `while_out`,
   * `latest.expiresAt` its end), or the covered person hears the cover said no (`declined`) or an admin ended it
   * (`ended`). The other person is the actor. Inbox only. Opens Configurações › Aprovações.
   */
  | "approval_cover"
  /**
   * ADR 0139 §2: the right hand approved cards for this person today (`count` how many, `latest.title` the newest
   * one's agent, `source.agentId` the right hand, its name in `label`). Inbox only.
   */
  | "right_hand_decided"
  /** ADR 0139 §2: three of its decisions undone in a week stopped it. Waiting until it is turned back on. */
  | "right_hand_paused"
  /**
   * ADR 0177 §1: the right hand found something that stops the team and this person can fix. One open row per cause
   * (`latest.reason`: `sign_in`, `connector`, `mailbox`, `database`, `budget_out`, `budget_low`, `computer`),
   * `latest.names` the first things it is about and `count` how many, `latest.text` the whole sentence in the
   * person's language. `source.agentId`, `machineId` or `accountId` when it is about one. Done once fixed.
   */
  | "team_watch"
  /** An agent's work stopped on its monthly budget: `source.agentId`, `latest.percent`. */
  | "budget_paused"
  /**
   * The person's account signed in on another device with a sign-in one of theirs made ("Open on another device"):
   * `latest.reason` `link` or `code`, `latest.browser`, `latest.os` and `latest.ip`. Inbox only.
   */
  | "new_sign_in";

/** "O Gerente aprova por você" (ADR 0139 §2): what the person let the workspace's right hand approve. */
export interface RightHandApprovals {
  enabled: boolean;
  /** Creating agents other agents propose (no apps, open channels). */
  newAgents: boolean;
  /** Model on the same AI account, budget and open channels of an existing agent. */
  agentChanges: boolean;
  /** What it may add to one agent's budget in a month. */
  budgetCapNanoUsd: number;
  guidance: string;
  /** Three decisions undone in a week stopped it. */
  pausedAt: string | null;
  rightHand: { id: string; name: string } | null;
  /** What the person may decide themselves now: a kind they can't is greyed. */
  mayDecide: { newAgents: boolean; agentChanges: boolean };
  caps: { decisionsPerDay: number; newAgentsPerDay: number; monthNanoUsd: number };
  used: { decisionsToday: number; newAgentsToday: number; monthNanoUsd: number };
}

export type RightHandApprovalsInput = Partial<
  Pick<RightHandApprovals, "enabled" | "newAgents" | "agentChanges" | "budgetCapNanoUsd" | "guidance">
>;

/**
 * `meta.actionCard.delegate` (ADR 0139 §2): the right hand looked at the card for `forUserId`. Deciding, approved
 * (Desfazer until `undoUntil`, "Por quê?" reads `reason`), passed with its reason, out of reach, its own chain, a cap
 * reached, or undone.
 */
export interface CardDelegate {
  agentId: string;
  forUserId: string;
  state: "deciding" | "approved" | "passed" | "outside" | "own" | "limit" | "undone";
  reason?: string;
  decisionId?: string;
  at: string;
  undoUntil?: string;
  undoneByUserId?: string;
}

/** "Quem aprova por mim" (ADR 0139): how one cover reads, from either side. */
export interface ApprovalCoverView {
  /** Who covers me (`cover`), or whom I cover (`covering`). */
  userId: string;
  /** `while_out`: only while the covered person's status says out of office. */
  mode: "always" | "while_out";
  /** Merge, deploy and other high-risk actions are in. */
  risky: boolean;
  endsAt: string | null;
  /** Deciding now. */
  active: boolean;
}

export interface ApprovalCovers {
  cover: ApprovalCoverView | null;
  covering: ApprovalCoverView[];
}

export interface ApprovalCoverInput {
  userId: string;
  mode: "always" | "while_out";
  risky: boolean;
  endsAt: string | null;
}

/** Who did it; names and avatars come from the directory. */
export interface NotificationActor {
  type: "user" | "agent";
  id: string;
}

/** Where it lives: only the relevant ids are set. */
export interface NotificationSource {
  channelId?: string;
  threadId?: string;
  messageId?: string;
  dmId?: string;
  issueId?: string;
  issueNumber?: number;
  topicId?: string;
  approvalId?: string;
  questionId?: string;
  missionId?: string;
  routineId?: string;
  /** `skill_update`: the skill. */
  skillId?: string;
  /** `plan_lent`, `plan_near_limit`: the plan's account. */
  accountId?: string;
  /** `machine_connected`: the computer. */
  machineId?: string;
  /** Bring your own devices: the join or access request, and the phone. */
  requestId?: string;
  phoneId?: string;
  /** `browser_handoff`: the request (its chat card has the same id). */
  handoffId?: string;
  /** `change_request`: the proposal to decide. */
  proposalId?: string;
  /** `change_request` of a right hand's card of a workspace change (`messageId`): the action; else the card's kind. */
  action?: string;
  /** `browser_handoff`: the agent's screen it is on, when not its browser (ADR 0058: `desktop`). */
  screen?: ScreenKind;
  /** `agent_unreached`: the routine's creator, whom the agent's owner may let talk to `agentId`. */
  userId?: string;
  /** `org_standing` to `agent_hold`: the agent held (its name in `label`); a widget's or board's agent. */
  agentId?: string;
  /** `widget_alert`, `widget_failed`, `dashboard_proposal`: the board (ADR 0135). */
  dashboardId?: string;
  /** `widget_alert`, `widget_failed`: the widget. */
  widgetId?: string;
  /** A message in a live file's conversation (ADR 0199): the file, opened with it at `messageId`. */
  artifactId?: string;
  /** A message in a code session's conversation (ADR 0215): the session, opened on the Code page. */
  codeSessionId?: string;
  /** `mail_unanswered` of one conversation: which, in the email of `agentId`. */
  mailThreadId?: string;
  /** Channel name, thread title, issue title, topic title, mission or routine name (or the computer's name). */
  label?: string;
}

/** What the card shows (plain text; only @mentions are highlighted). */
export interface NotificationLatest {
  /** Snippet of the latest message, comment, question or summary (≤ 280 chars); an approval's why. */
  text?: string;
  /** The latest message was a GIF or a sticker (ADR 0091): with no `text`, the card names what it was. */
  media?: MediaKind;
  /** A body the server wrote: `text` in the reader's language by `latestText`. */
  meta?: PreviewMeta;
  /** Issue title, the approval's action title, the topic's question. */
  title?: string;
  /** `dm`: an agent's message sent for someone else: their name ("on behalf of …"). */
  onBehalfOf?: string;
  /** Reactions: distinct emojis (≤ 5) and my message's snippet. */
  emojis?: string[];
  quote?: string;
  statusFrom?: string;
  statusTo?: string;
  /** `org_standing`: the billing hold put on (ADR 0079), in place of `text`. */
  billingHold?: string;
  /** Missions and routines. */
  steps?: { done: number; total: number; failedAt?: number };
  /** An agent's question with options. */
  suggestions?: string[];
  /** An agent's question: the message its run posted just before asking (markdown), what the question refers to. */
  context?: string;
  /** Approvals. */
  expiresAt?: string;
  /**
   * `routine_paused`: why (a `RoutinePausedReason`); `routine_failed`: its failed run's code (`routines.code.*`).
   * Both said in the person's language.
   */
  reason?: string;
  /** `widget_failed` with `missing_credential`: why its agent has no AI, coded (`widgetFailureKey`'s `detail`). */
  detail?: string;
  /** `approval`: asked while nobody watched, by a routine or an unattended run (ADR 0053 §8). */
  origin?: ApprovalOrigin;
  /** `org_standing` to `agent_hold` (agentes.chat Cloud): `network` or `operator`, never the hold's reason. */
  holdKind?: string;
  /** `org_standing` on agentes.chat Cloud: `text` is the reason a restriction reads with (`restrictionOf`). */
  cloud?: boolean;
  /** `join_request`: the first two people who asked, in the order they asked (`count` says how many in all). */
  names?: string[];
  /** `join_request` from a member's suggestion (ADR 0090): who suggested. */
  suggestedBy?: string;
  /** `join_request` for an outside collaborator (ADR 0191): who they work for, so a row of one says so. */
  outsideOf?: string;
  /** `computer_disk_full`: the share of the disk in use (0 to 1) and the GB left. */
  diskUse?: number;
  diskFreeGb?: number;
  /** `computer_disk_full`: the workspace's own Cloud computer, whose disk Settings › Storage shows. */
  storage?: boolean;
  /** `computer_down`, `computer_back`: when the outage began (ISO), the webhook calls that waited (`runs`: the runs). */
  since?: string;
  calls?: number;
  /** `app_created`: how many of each kind (`agent`, `routine`, `skill`, `memory`, `channel`). */
  created?: Record<string, number>;
  /** `run_failed`: every run the row stands for, failed for one cause close together (`latest.reason`). */
  failures?: RunFailure[];
  /** `run_failed` on a computer brain: the plan's name its cause names ("Claude"); `routine_waiting_plan`, `plan_near_limit`: the plan's. */
  plan?: string;
  /** `routine_waiting_plan`, `plan_near_limit`: when the plan's limit resets (ISO), when the plan said. */
  resetsAt?: string;
  /** `plan_near_limit`: its coding plan's id, else its CLI's (`zai`, `claude_code`), for its mark. */
  provider?: string;
  /** `plan_near_limit`: the limit almost full (`seven_day`, `seven_day_opus`, `seven_day_sonnet`, `monthly`). */
  window?: string;
  /** `routine_waiting_plan`: the routines that wait, which `count` counts. */
  routineIds?: string[];
  /** `plan_model_dropped`: the model the agent's turns run now. */
  nowModel?: string;
  /** `usage_limit`: the share of the person's limit used; `plan_near_limit`: of the plan's. */
  percent?: number;
  /** `usage_limit` to who decides: the limit, the raise offered, where the limit comes from, this month's requests. */
  limitUsd?: number;
  raiseToUsd?: number;
  limitFrom?: string;
  /** `usage_limit`: this month's requests; `computer_down`, `computer_back`: the runs that waited for the computer. */
  runs?: number;
  /** `change_request` of a team's card: how many agents it proposes. */
  agents?: number;
  /** `usage_limit`: the share of the requests made with the agent named in `title`. */
  share?: number;
  /** A reminder of what was left unread: how many things still wait on the person, this one included. */
  still?: number;
  /** `new_sign_in`: the browser (`chrome 142`, `app` for the phone app), its system (`osName`) and address. */
  browser?: string;
  os?: string;
  ip?: string;
}

/** A run a `run_failed` row lists: its agent and where it failed (`key` names both). */
export interface RunFailure {
  key: string;
  agentId: string;
  channelId: string;
  threadId?: string;
  messageId: string;
  label?: string;
}

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  /** Goes into "Esperando você": it blocks an agent or a decision. */
  waiting: boolean;
  /** Most recent first, at most 10. */
  actors: NotificationActor[];
  /** Events merged into it (replies, comments, reactions). */
  count: number;
  source: NotificationSource;
  latest: NotificationLatest;
  readAt: string | null;
  doneAt: string | null;
  snoozedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

// ── Audit (Configurações › Auditoria) ────────────────────────────────────────

export type AuditOutcome = "done" | "failed" | "refused" | "pending";

/**
 * One row of the org's audit log (`GET …/audit`, admins): an agent's tool call
 * (`action: "tool.call"`, with an `outcome`) or a change (`approval.approved`,
 * `routine.created`…; `outcome` null).
 */
export interface AuditRow {
  id: string;
  at: string;
  actor: { type: "person" | "agent" | "system"; id: string | null; name: string | null };
  action: string;
  target: { type: string; id: string | null };
  /**
   * A tool call's: `kind`, `connector`, `title` (the call in words), `behind` (`person`, `routine`,
   * `unattended`), `routine` ({ id, name }), `input` (secrets masked), `reason`, `approvalId`, `secretRequestId`.
   */
  details: Record<string, unknown>;
  runId: string | null;
  channelId: string | null;
  channel: { id: string; name: string; kind: "channel" | "dm" | "task" | "file" | "code" } | null;
  onBehalfOf: { id: string; name: string | null } | null;
  outcome: AuditOutcome | null;
  /** The approval the call waited for or ran after, as it stands now. */
  approval: { id: string; status: string; decidedBy: { id: string; name: string | null } | null } | null;
  /** The secret the call waited for (`request_secret`), as it stands now. */
  secret: { id: string; status: "pending" | "delivered" | "declined" | "expired" | "canceled" } | null;
}

export interface AuditPage {
  rows: AuditRow[];
  next: string | null;
}

export interface AuditQuery {
  actorType?: "person" | "agent" | "system";
  actorId?: string;
  /** An agent's id: what it did, and what people applied from its cards. */
  via?: string;
  outcome?: AuditOutcome[];
  /** Only calls whose approval or secret nobody has answered yet. */
  waiting?: boolean;
  kind?: "tool" | "change";
}

/** `done`: "Concluídas", what I marked done in the last 30 days, the latest first (not counted). */
export type NotificationFilter = "all" | "mentions" | "waiting" | "unread" | "reactions" | "done";

export type NotificationCounts = Record<Exclude<NotificationFilter, "done">, number>;

/** `GET …/notifications`: visible ones (not done, not snoozed), waiting first, then newest. */
export interface NotificationPage {
  items: AppNotification[];
  counts: NotificationCounts;
  nextCursor: string | null;
}

/**
 * One thing waiting on me (`GET …/waiting`, ADR 0172): a view of an inbox row that waits, so `id` is that
 * notification's and `source` opens as it does.
 */
export interface WaitingItem {
  id: string;
  kind: NotificationKind;
  /** Who asks; null when nobody is behind it (a workspace's notice). */
  asker: NotificationActor | null;
  source: NotificationSource;
  /** What is asked, in one line. */
  question: string;
  since: string;
}

/** `GET …/waiting`: oldest first, at most 100. */
export interface WaitingList {
  items: WaitingItem[];
  count: number;
}

/** The sidebar badge (`GET …/notifications/count`, `notification.counts`). */
/**
 * What reaches my devices as a notification, by category (ADR 0071 §8): the phone's and the browser's pushes and
 * the desktop app's banners. The inbox keeps everything either way.
 */
export type NoticeCategory =
  | "waiting"
  /** The email about approvals still waiting; left out where the server sends no email. */
  | "waitingEmail"
  | "replies"
  /** What people wrote; an agent's mentions and DMs are `agentMentions`. */
  | "mentions"
  | "agentMentions"
  /** No notification: whether agents may ring me, in a call, when it's urgent. Left out where they can't call. */
  | "agentCalls"
  | "threads"
  | "tasks"
  | "routines"
  | "computers"
  | "reactions";

export interface NoticePrefs {
  /** The categories to show, in the order the settings show them. */
  categories: { id: NoticeCategory; on: boolean }[];
  /** My phones that get pushes (the phone app). */
  phones: number;
}

/** A tool at the top of the sidebar (`SIDEBAR_ITEMS` in packages/engine/src/sidebar-items.ts). */
export type SidebarItem =
  | "waiting"
  | "threads"
  | "issues"
  | "wiki"
  | "drive"
  | "routines"
  | "calendar"
  | "team"
  | "skills"
  | "dashboards"
  | "taskManager"
  | "code";
/** `always` in the list, `more` only in the More menu, `auto` in the list while its count is above zero. */
export type SidebarPlace = "always" | "more" | "auto";
/** Where I put each tool I moved, in one workspace (`GET …/me/sidebar`); the others keep their default. */
export type SidebarItems = Partial<Record<SidebarItem, SidebarPlace>>;
/** A section of the sidebar, in the order I put them (`SIDEBAR_SECTIONS` in packages/engine/src/sidebar-items.ts). */
export type SidebarSection = "tools" | "channels" | "agents" | "people";
/** How AGENTES orders each group (`AGENT_SORTS` in packages/engine/src/sidebar-items.ts). */
export type AgentSort = "workspace" | "mine" | "working";
/** "Fixar no topo": agent, channel and user ids on top of their own section, in order. */
export interface SidebarPins {
  agents: string[];
  channels: string[];
  people: string[];
}
/** One of my own sections (ADR 0260): its name and what it holds, in order, a channel's id or `agent:<id>`. */
export interface SidebarChannelSection {
  id: string;
  name: string;
  channelIds: string[];
}
/** What Mensagens diretas lists: everyone in the workspace, or only who I talked to. */
export type SidebarDmShow = "all" | "recent";
/** How my sidebar shows the agents, my Favoritos and my sections, in one workspace (`GET …/me/sidebar/view`). */
export interface SidebarView {
  agentSort: AgentSort;
  /** The pins of before Favoritos: read only to start `favorites` (`favoritesOf`). */
  pins: SidebarPins | null;
  /** Favoritos in order (`agent:<id>`, `channel:<id>`, `person:<user id>`); null or absent: never saved. */
  favorites?: string[] | null;
  /** My sections in order; null or absent: none. */
  sections?: SidebarChannelSection[] | null;
  /** Absent: `all`. */
  dms?: SidebarDmShow;
  /** The agents I took off my list, the last one first. Absent: a server from before it, or not loaded yet. */
  hiddenAgents?: string[];
}

/**
 * How I look at Tarefas in one workspace (`GET …/me/issues-view`), on every device: `ISSUES_VIEW_DEFAULT` in
 * packages/client/src/lib/issues-view.ts until I change it. The search is never kept.
 */
export interface IssuesView {
  layout: "board" | "list";
  group: "stage" | "assignee" | "priority";
  /**
   * `manual`: the board's own order (what people drag); by priority (high first), by due date (soonest first) or by
   * the last change (newest first).
   */
  sort: "manual" | "priority" | "due" | "updated";
  /** What the cards show besides their number and title. */
  fields: Record<IssueCardField, boolean>;
  /** Only tasks one of these has: `agent:<id>`, `person:<id>`, or `none` for a task nobody has (empty: every task). */
  assignees: string[];
  /** Only tasks with one of these priorities (empty: every task). */
  priorities: IssuePriority[];
  /** Only tasks with one of these labels (empty: every task). */
  labels: string[];
  /** Which finished tasks show: every one, the ones changed in the last `DONE_RECENT_DAYS` days, or none. */
  done: "all" | "recent" | "hidden";
  showCanceled: boolean;
  /** Groups with no task on screen take no room (they come back while a card moves, to drop it there). */
  hideEmpty: boolean;
  /** The groups folded to their name and count: column ids, assignee keys or priorities. */
  collapsed: string[];
  /**
   * The list's columns I gave a width, in pixels (`ISSUE_COLUMN_WIDTHS` holds each one's least and most); a column
   * not named has its own width.
   */
  widths: Partial<Record<IssueListColumn, number>>;
}
export type IssueCardField = "project" | "assignee" | "priority" | "due" | "criteria" | "pullRequest" | "label";
/** A column of the list a person can give a width: the task's title, or a card field's. */
export type IssueListColumn = "title" | IssueCardField;

export interface NotificationCount {
  unread: number;
  waiting: number;
}

/** Per person (user scope): created or merged, auto-resolved, and the new counts. */
export type NotificationEvent =
  | {
      type: "notification.upserted";
      notification: AppNotification;
      /** Whether it reaches my devices as a notification, by my choices (ADR 0071 §8); absent from older servers. */
      alert?: boolean;
    }
  | { type: "notification.removed"; id: string }
  | ({ type: "notification.counts" } & NotificationCount);

// ── Phone app: pins, following threads, working now, reminders ─────────────────

/** Your explicit choice about a thread (`threadFollows.follow` / `unfollow`). */
export interface ThreadFollow {
  threadId: string;
  channelId: string;
  following: boolean;
}

/**
 * A new message as the conversation lists show it (`channel.activity`): whether it counts as unread and, when it may
 * be a list's last line, that line (`Channel.lastMessage`'s `preview`, `DirectMessage.lastMessage`'s `body`).
 */
export interface ActivityLine {
  id: string;
  createdAt: string;
  /** It counts as unread: not a quiet notice, nor an agent's sticker after its own reply. */
  counts: boolean;
  /** A channel's top-level message or any of a DM's; absent for a routine's call (its answer is the line). */
  last?: {
    authorType: AuthorType;
    authorId: string | null;
    preview: string;
    body: string;
    meta: PreviewMeta | null;
    mediaKind: MediaKind | null;
  };
}

/**
 * Unread marks on my own topic: a message in a conversation I'm in (with its list line, `message`, the lists patch
 * their row; without, from an older server or for a confidential message, they read again), and my reads and mutes
 * from any device.
 */
export type UnreadEvent =
  | {
      type: "channel.activity";
      channelId: string;
      threadId: string | null;
      dm?: boolean;
      message?: ActivityLine;
      /** With `message`: it mentions me. */
      mentioned?: boolean;
    }
  | { type: "channel.read"; channelId: string; userId: string; lastReadAt: string }
  | { type: "channel.muted"; channelId: string; muted: boolean }
  | { type: "thread.read"; threadId: string; channelId: string; lastReadAt: string }
  /** I read or wrote somewhere, on any device: "Continuar de onde parou" reads again. */
  | { type: "place.visited"; channelId: string; threadId: string | null; at: string }
  /** One of my outside chat surface links changed (ADR 0187): `surfaces.list` reads again. */
  | { type: "surface_link.changed"; linkId: string; status: "pending" | "active" | "gone" }
  /** How my conversations look here, changed on another device (`chatPrefs` as the server keeps it). */
  | { type: "chat.prefs"; chatPrefs: ChatPrefs };

/** A pinned message (`GET …/channels/{id}/pins`, newest pin first). */
export interface MessagePin {
  messageId: string;
  channelId: string;
  /** The message's thread (null: the main timeline). */
  threadId: string | null;
  /** Null when that person was deleted. */
  pinnedByUserId: string | null;
  pinnedAt: string;
  message: Message;
}

/** "Trabalhando agora": an agent run in progress in a conversation you are in (`GET …/active-runs`). */
export interface WorkingRun {
  runId: string;
  agentId: string;
  channelId: string;
  channelKind: "channel" | "dm";
  /** Null for a DM. */
  channelName: string | null;
  /** Null: the main timeline (DMs are flat). */
  threadId: string | null;
  status: "queued" | "running" | "waiting_approval" | "waiting_input";
  startedAt: string | null;
  createdAt: string;
  /** What it works on: the thread's title (≤ 80 chars), never its first message's words; null: say where. */
  label: string | null;
  /** Messages sent to it while it works that it hasn't read yet. */
  pendingMessageIds?: string[];
  /** A routine's run working in the background: it holds no conversation and shows no "trabalhando". */
  background?: boolean;
  /** Long work in the background (ADR 0121): its title, plan and start. */
  work?: { id: string; title: string; plan: { done: number; total: number } | null; since: string } | null;
  /** Work another agent handed it: that agent (listed where it was handed off). Older servers send none. */
  forAgentId?: string | null;
  /** The reply that handed it off, once posted. */
  anchorMessageId?: string | null;
}

/** What a task uses right now: its latest tool call, as the chat's live chip says it (ADR 0128). */
export interface TaskNow {
  tool: string;
  detail: string | null;
  connector: string | null;
  service: string | null;
  serviceIcon: string | null;
  at: string;
}

/** Who asked a task in agents' private conversation, and what started the chain. */
export interface TaskDelegation {
  agentId: string;
  origin: { kind: "person"; userId: string; name: string } | { kind: "routine"; name: string } | { kind: "agent" };
  /** Where it was handed off, when you read that conversation. Older servers send none. */
  from?: {
    channelId: string;
    channelKind: "channel" | "dm" | "task" | "file" | "code";
    channelName: string | null;
    threadId: string | null;
    messageId: string | null;
    /** The thread's title; null without one. */
    label: string | null;
  } | null;
}

/** One task in the task manager (`GET …/task-manager`, ADR 0128): a run still on. No cost. */
export interface ManagedTask {
  runId: string;
  agentId: string;
  channelId: string;
  channelKind: "channel" | "dm";
  /** Null for a DM (and a routine's room). */
  channelName: string | null;
  /** A conversation only agents are in: nobody can open it, its steps say what happens there. */
  betweenAgents?: boolean;
  /** Null: the main timeline. */
  threadId: string | null;
  status: "queued" | "running" | "waiting_approval" | "waiting_input";
  startedAt: string | null;
  createdAt: string;
  /** What it works on (≤ 80): its work's title, else its thread's, never its first message's words; null: say where. */
  label: string | null;
  /** A routine's background run. */
  background: boolean;
  routine: { id: string; name: string } | null;
  /** Long work (ADR 0121): its plan's progress. */
  plan: { done: number; total: number } | null;
  /** Who asked (a person); null for another agent, a routine or an event. */
  requester: { userId: string; name: string } | null;
  /** Another agent asked it, in their private conversation (absent on an older server). */
  delegation?: TaskDelegation | null;
  /**
   * What the latest agent to ask it asked, one line: what its row is called by. Null unless you read the conversation
   * it was handed off from (`delegation.from`); absent on an older server.
   */
  subject?: string | null;
  /** What it asked of other agents and is still on or not started, all the way down. */
  helpers?: number;
  /** `model`, `claude_code`, `codex`, `cursor`; null before its first turn. */
  brain: string | null;
  /** The agent's computer. */
  machine: { id: string; name: string } | null;
  now: TaskNow | null;
  /** Tool calls so far. */
  steps: number;
  pendingMessageIds: string[];
  /** You may stop it (who asked, the agent's owner, an admin). */
  canStop: boolean;
  /** What it waits on when it isn't a person: its computer (full or away), its plan's limit, the budget. */
  held?: "computer_busy" | "computer_offline" | "plan" | "budget" | null;
  /** Its place in its computer's line for room (people's turns first, then the longest wait). */
  line?: {
    machineId: string;
    position: number;
    of: number;
    people: boolean;
    /** When it should start (the line's estimate); null with no basis. */
    estimatedStartAt: string | null;
  } | null;
  /** Why a `waiting_input` run waits (absent on an older server). */
  wait?: TaskWait | null;
  /**
   * How it stands for you, as an agent's line says it (ADR 0084 addendum), and since when by the lists' clock. Null:
   * it waits on its plan or budget (`held`). Absent on an older server.
   */
  work?: {
    state: AgentWorkState;
    since: string;
    /** The card it waits on, when it waits on a person: its message, where its row opens. */
    card: string | null;
  } | null;
}

/** What a task waits on, in the words the apps need to say why. */
export interface TaskWait {
  /**
   * `usage_pause`, `plan_limit`, `budget`, `busy`, `work_queue`, `agents_paused` (an admin paused every agent), or what
   * keeps its computer away.
   */
  code: string;
  /** Runs with the same key wait on the same plan or budget. */
  key: string | null;
  /** The plan in words ("Claude"); null for a budget. */
  plan: string | null;
  /** A wait on one model's refusal (its own limit, the region it needs, switched off): the model's name, and which. */
  model: string | null;
  scope: "model" | "region" | "off" | "inactive" | null;
  /** Paused near a limit: how far along, and the plan's window. */
  percent: number | null;
  window: string | null;
  /** When the limit resets; null when unknown. */
  resetsAt: string | null;
  /** When it began waiting on its plan or budget; null when unknown (absent on an older server). */
  since?: string | null;
  /** You may press Continuar agora. */
  canContinue: boolean;
  /** Its computer is away for what we do to it: it comes back by itself. */
  moving?: boolean;
  maintenance?: ComputerMaintenance;
}

/** A computer with turns running or waiting for room (counts only). */
export interface ComputerSummary {
  id: string;
  name: string;
  working: number;
  inLine: number;
}

/** A task that ended (`ended` of the task manager). */
export interface EndedTask {
  runId: string;
  agentId: string;
  channelId: string;
  channelKind: "channel" | "dm";
  channelName: string | null;
  betweenAgents?: boolean;
  threadId: string | null;
  status: "done" | "failed" | "canceled";
  label: string | null;
  background: boolean;
  routine: { id: string; name: string } | null;
  startedAt: string | null;
  finishedAt: string;
  /** Stopped by a person: who, and the agent that stopped it at their word (the right hand). */
  stoppedBy: { userId: string; name: string; agentId?: string } | null;
  /** It stopped for lack of credit (absent on an older server). */
  stopped?: "credit" | null;
  /** You may continue it (`working.continueTasks`); false too for one that Continue can't take on. */
  canContinue?: boolean;
}

/** A task's steps (`GET …/task-manager/{runId}/steps`): the chat chip's fields per call, how each ended. */
export interface TaskSteps {
  run: { createdAt: string; finishedAt: string | null };
  steps: RunStep[];
}

/** The workspace's work you may not see: how much, never what. */
export interface HiddenTasks {
  total: number;
  /** Of them, running now. */
  working: number;
  /** Per agent: its tasks still on. */
  byAgent: Record<string, number>;
}

/** An admin's pause of every agent and routine: since when, and who (null: their account is gone). */
export interface AgentsPause {
  at: string;
  by: { userId: string; name: string } | null;
}

export interface TaskManagerView {
  /** Null while the agents work; absent on an older server, which can't pause them. */
  paused?: AgentsPause | null;
  tasks: ManagedTask[];
  ended: EndedTask[];
  /**
   * What stopped for lack of credit that you may continue and `ended` leaves out: before `since`, or past its maximum
   * (absent on an older server).
   */
  stoppedEarlier?: EndedTask[];
  /** Absent on an older server. */
  hidden?: HiddenTasks;
  /** Computers with turns running or waiting for room (absent on an older server). */
  computers?: ComputerSummary[];
  /** Per agent with work in the last hour: tool calls per minute, 60 points, oldest first. */
  activity: Record<string, number[]>;
  /** "Retornos": returns still to come where you read, the soonest first (absent on an older server). */
  followUps?: PendingReturn[];
  /** Returns canceled since `since`, the latest first (absent on an older server). */
  canceledFollowUps?: CanceledReturn[];
  /** Your tasks done since `since`, all of them (`ended` is cut at 50); only when asked (`doneToday`). */
  doneToday?: number;
}

/** A one-off reminder in a conversation (`reminders.*`; also a routine in Rotinas). */
export interface Reminder {
  id: string;
  message: string;
  /** When it fires; null once done. */
  at: string | null;
  timezone: string;
  /** When, in English ("tomorrow, Oct 16, at 09:00 (…)"): show `at` in the app's words instead. */
  description: string;
  forUserId: string;
  channelId: string;
  threadId: string | null;
  done: boolean;
}

/**
 * "Lembrar": at `at` (ISO with offset) an agent of the conversation posts
 * "@you Reminder: …" where the message is. Agent: `agentId`, else the
 * message's agent author, else the first agent there you can talk to
 * (`reminder.no_agent` when none). Errors: `when.past`, `when.too_far`.
 */
export interface ReminderInput {
  channelId: string;
  threadId?: string | null;
  messageId?: string | null;
  agentId?: string | null;
  at: string;
  text?: string | null;
  timezone?: string | null;
}

// ── Mailboxes (ADR 0038) ────────────────────────────────────────────────────

/** A preset for our IMAP/SMTP connector (iCloud, Locaweb, Hostinger, Zoho…). */
export interface MailPreset {
  id: string;
  label: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  /** What to log in with: the whole address, or only the part before the @. */
  username: "address" | "local";
  /** Where the person creates an app password; null = none to link. */
  appPasswordUrl: string | null;
}

/** `GET …/mail/providers`: which ways in this server offers. */
export interface MailProviders {
  /** Gmail and Outlook (through Composio). */
  composio: boolean;
  /** iCloud and any other mailbox (IMAP/SMTP). */
  imap: boolean;
  presets: MailPreset[];
}

export type MailLevel = "read" | "read_write";

/** A mailbox the organization connected (never its password). */
export interface MailAccount {
  id: string;
  provider: "gmail" | "outlook" | "imap";
  via: "composio" | "imap";
  address: string;
  label: string;
  status: "pending" | "active" | "needs_reconnect";
  lastError: string | null;
  /** The IMAP preset (`icloud`, `locaweb`…); null for Gmail/Outlook or a custom server. */
  preset: string | null;
  createdAt: string;
  /** Actions turned off in this mailbox for every agent ("O que faz"). */
  offActions: MailActionName[];
  /** Actions that always ask a person in this mailbox (`draft`, `organize`). */
  askActions: MailActionName[];
  /** Other addresses of this mailbox: a reply goes out from the one the email arrived at. */
  aliases: string[];
  /** What new emails go out from; null = `address`. */
  defaultFrom: string | null;
  /** Who connected it: the only person who gives agents access to it (absent on older servers). */
  ownerUserId?: string | null;
  /** Agents with access, and how much. */
  agents: { agentId: string; level: MailLevel; canDelete: boolean }[];
}

/** What can be turned on or off for a mailbox; each of the agents' email tools belongs to one. */
export type MailActionName =
  | "search"
  | "read"
  | "folders"
  | "draft"
  | "organize"
  | "send"
  | "reply"
  | "forward"
  | "delete";

/** Why an IMAP mailbox didn't connect (`422 { error }`). */
export type MailConnectError = "auth" | "imap_unreachable" | "smtp_unreachable" | "tls" | "blocked_host" | "unknown";

/** What a mailbox's PATCH changes (each field optional). */
export interface MailAccountUpdate {
  label?: string;
  /** A new app password (IMAP): tested first, a `422` carries `MailConnectError`. */
  password?: string;
  offActions?: MailActionName[];
  askActions?: MailActionName[];
  /** The mailbox's other addresses (replaces the list). */
  aliases?: string[];
  /** One of `address` or `aliases`; null = `address`. */
  defaultFrom?: string | null;
}

export interface MailImapInput {
  preset: string;
  address: string;
  password: string;
  label?: string;
  username?: string;
  imapHost?: string;
  imapPort?: number;
  smtpHost?: string;
  smtpPort?: number;
}

export interface MailFolder {
  id: string;
  name: string;
  /** `inbox`, `sent`, `drafts`, `trash`, `archive`, `junk`… */
  role?: string;
}

/** An agent's rules for one mailbox. */
export interface MailPolicy {
  /** Folders it may read; empty = all. */
  folders: string[];
  /** Only mail from these addresses or `@domain`s; empty = anyone. */
  senders: string[];
  /** Only mail from the last N days; null = no limit. */
  windowDays: number | null;
  /** Only send to these addresses or `@domain`s; empty = anyone (always asking). */
  allowedRecipients: string[];
  dailySendCap: number;
  /** Sends without asking (only with `allowedRecipients`). */
  sendWithoutAsking: boolean;
  /** The only address this agent sends from (one of the mailbox's); null = automatic (replies from where the email arrived). */
  fromAddress: string | null;
}

/** An agent's access to one mailbox. */
export interface AgentMailbox {
  accountId: string;
  level: "none" | MailLevel;
  canDelete: boolean;
  policy: MailPolicy;
}

export interface AgentMailboxInput {
  level: "none" | MailLevel;
  canDelete: boolean;
  policy: MailPolicy;
}

// ── Databases (ADR 0039) ────────────────────────────────────────────────────

/** Where the database lives (only for the help when connecting). */
export type DatabaseProvider = "supabase" | "neon" | "railway" | "rds" | "render" | "other";

/** What can be turned on or off for a database; one of the agents' database tools each. */
export type DatabaseActionName = "list_tables" | "describe_table" | "query";

/** A Postgres database the organization connected (never its password). */
export interface DatabaseConnection {
  id: string;
  label: string;
  provider: DatabaseProvider;
  host: string;
  port: number;
  /** On a whole server, the sample database (where the rules' tables come from). */
  database: string;
  /** Agents read every database of the server, one per call. */
  wholeServer: boolean;
  /** Whole server: only the databases whose names start with this; null = every one. */
  databasePrefix: string | null;
  /** Whole server: how many databases agents see, when read in the last minutes; else null. */
  databaseCount: number | null;
  username: string;
  sslmode: "require" | "disable";
  status: "active" | "needs_reconnect";
  lastError: string | null;
  /** The user can change data: the app recommends a read-only one (agents only read anyway). */
  canWrite: boolean;
  createdAt: string;
  offActions: DatabaseActionName[];
  /** Columns hidden by default in agents' rules (`schema.table.column`). */
  suggestedHidden: string[];
  /** Agents that can read it. */
  agents: { agentId: string }[];
}

/** Why a database didn't connect (`422 { error }`). */
export type DatabaseConnectError = "auth" | "unreachable" | "blocked_host" | "tls" | "no_databases" | "unknown";

export interface DatabaseConnectionInput {
  label?: string;
  provider?: DatabaseProvider;
  /** `postgres://user:password@host:5432/database`; the fields win over it. */
  url?: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
  sslmode?: "require" | "disable";
  /** Every database of the server; the database, if given, is where the rules' tables come from. */
  wholeServer?: boolean;
  /** Whole server: only the databases whose names start with this. */
  databasePrefix?: string;
}

export interface DatabaseTable {
  schema: string;
  name: string;
  kind: string;
  rowsEstimate: number;
}

/** An agent's rules for one database. */
export interface DatabasePolicy {
  /** `schema.table`; empty = every table. */
  tables: string[];
  /** `schema.table.column`, never read. */
  hiddenColumns: string[];
  /** Queries per day; null = no cap. */
  dailyQueryCap: number | null;
  /** Each query is cancelled past this. */
  timeoutSeconds: number;
  /** Whole-server connections: the only databases it reads; absent or empty = every one. */
  databases?: string[];
}

/** An agent's access to one database. */
export interface AgentDatabase {
  connectionId: string;
  level: "none" | "read";
  policy: DatabasePolicy;
}

export interface AgentDatabaseInput {
  level: "none" | "read";
  policy: DatabasePolicy;
}

// ── Agent browser (ADR 0040) ─────────────────────────────────────────────────

export type BrowserHandoffStatus = "pending" | "active" | "done" | "failed" | "expired" | "cancelled" | "withdrawn";

/** The screens of an agent that people watch and take over: one open handoff per agent and screen. */
export type ScreenKind = "browser" | "desktop";

/**
 * A person's turn on one of an agent's screens: the agent asked (`ask`, with a
 * chat card `meta.browserHandoff` whose message id is this id) or someone
 * watching took over (`takeover`: no card of its own; its browser card stays
 * with the run it is bound to, `runId`).
 */
/** Where the person in control sends the agent's page: an address they typed, or the address bar's arrows and reload. */
export type PageTarget = string | { go: "back" | "forward" | "reload" | "normalSize" };

export interface BrowserHandoff {
  id: string;
  agentId: string;
  runId: string | null;
  machineId: string;
  /** Absent from servers older than screens: the browser (`handoffScreen`). */
  screen?: ScreenKind;
  kind: "ask" | "takeover";
  instructions: string;
  status: BrowserHandoffStatus;
  requestedForUserId: string | null;
  /** Who is in control now (null: nobody yet). */
  controllerUserId: string | null;
  /**
   * On the workspace's built-in agent: the handoff is of its shared place on the workspace's computer, not of a
   * person's own (ADR 0175). Absent for every other handoff.
   */
  seat?: Seat;
  /**
   * The live call this desktop was taken from: the people in it who may watch the desktop see it meanwhile, with this
   * person's pointer (`personPointerFrame`). Absent: private, and from older servers, which know no pointer frame.
   */
  callId?: string;
  /** What the person told the agent when it ended ("Não consegui"'s reason, or a note on "Pronto"/"Devolver"). */
  note: string | null;
  /** While nobody has opened it: when it expires. Null once someone is in control (no deadline then). */
  expiresAt: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

/** Why an agent can't use its browser now (codes for the app's own text). */
export type BrowserUnavailableReason =
  | "no_machine"
  | "machine_removed"
  | "outdated"
  | "switched_off"
  | "not_installed"
  | "not_reported";

/** `GET …/agents/{id}/browser`: whether its computer serves the browser, and the sites it may open. */
export interface AgentBrowserSettings {
  /** Null: any site. `*.example.com` covers the domain too. */
  allowedDomains: string[] | null;
  available: boolean;
  reason: BrowserUnavailableReason | null;
  /** The computer's own words, when it said why. */
  detail: string | null;
  machine: { id: string; name: string } | null;
  /** Its default browser: a shared browser profile it may use (ADR 0110); null or absent = its own. */
  profileId?: string | null;
  /** On, but its computer has no Google Chrome: every command fails until one is installed. Absent from older servers. */
  chromeMissing?: boolean;
}

/** `GET …/agents/{id}/desktop` (ADR 0058): the agent's desktop as this person sees it. */
export interface DesktopStatus {
  /** Whether it can be shown now, else why (`reason`). */
  available: boolean;
  /** `no_desktop`, `no_computer`, `offline`, `other_server`, `runner_outdated`, `not_allowed` (its switch is off), `desktop_unavailable`. */
  reason: string | null;
  /** What the computer says it lacks (what to install). */
  detail: string | null;
  running: boolean;
  startedAt: string | null;
  /** Who is in control (of the desktop, or of the browser showing the same window), and that handoff. */
  controllerUserId: string | null;
  /** Someone else is in control from a call this person is in, so they go on watching. Absent from older servers. */
  controlShared?: boolean;
  handoff: BrowserHandoff | null;
  viewers: number;
  /** This person may take control. */
  canControl: boolean;
  /**
   * Why not: `pairer` (only who connected the computer), `owner_plan` (only the agent's owner and admins who manage
   * agents while it thinks with the owner's plan), `role` (their roles give them the agents' browsers, not the whole
   * computer), `not_allowed` (neither an admin nor its owner). Absent from older servers.
   */
  controlRefusal?: "pairer" | "owner_plan" | "role" | "not_allowed" | null;
  /** The agent is held, or the workspace is on hold: people watch, nobody takes control. */
  held: boolean;
  /** The agent's browser runs on this desktop (ADR 0058 §7). Absent from older servers. */
  browserOnDesktop?: boolean;
  /** Watched only while the agent shares it in a call this person is in: nothing offers to open its computer. */
  viaCall?: true;
}

/**
 * What an agent keeps running on its computer (`keep_running`, ADR 0176): one of its programs (it ends with it), its
 * browser, or a time alone.
 */
export interface Hold {
  id: string;
  agentId: string;
  machineId: string;
  /** In the agent's words, for people. */
  what: string;
  why: string;
  kind: "program" | "browser" | "time";
  since: string;
  /** When it ends at the latest; null: when its program stops (or its browser closes). */
  until: string | null;
}

/** `GET …/agents/{id}/holds`: for whoever may watch the agent's computer. */
export interface AgentHolds {
  holds: Hold[];
  /** This person may stop them: who may use the agent's computer, and the admins of computers. */
  canStop: boolean;
}

/** `GET …/desktop/picture`: a recent picture of the agent's screen or browser, or why there is none. */
export interface DesktopPictureView {
  picture: {
    /** A JPEG, base64. */
    data: string;
    width: number;
    height: number;
    capturedAt: string;
    /** The last one kept of its browser, not its screen now. */
    kept?: true;
  } | null;
  /** `stopped`: its screen isn't running. `hidden`: someone else is in control. */
  reason: "stopped" | "hidden" | "unavailable" | null;
}

/** A plan window with each agent's estimated part of it (the usage views, ADR 0063). */
export interface PlanWindowParts extends PlanWindow {
  /**
   * The window's percent × each agent's API-priced share of the account's use since it started, biggest
   * first; null for a window of unknown length (no estimate).
   */
  agents: { agentId: string; name: string; percent: number }[] | null;
}

/** A plan account as the usage views name it. */
export interface PlanAccountInfo {
  /** `machineId:kind:accountId`, or `…:computer` for the computer's own sign-in. */
  key: string;
  machineId: string;
  machineName: string;
  kind: MachineAccountKind;
  /** Null: the computer's own sign-in ("Conta deste computador"). */
  accountId: string | null;
  label: string | null;
  /** Its owner gave it its name; false or absent (an older server): the automatic one, shown by its email. */
  named?: boolean;
  plan: string | null;
  /** A key account's coding plan (`zai`, `kimi`…). */
  provider: string | null;
  /** Its owner, or the person who connected the computer for its own sign-in. */
  ownerName: string | null;
  /** The viewer owns it. */
  mine: boolean;
  /** Only for its owner. */
  email: string | null;
  signedOut: boolean;
  /** Who it thinks for; null for the computer's own sign-in (absent: an older server). */
  serves?: PlanServes | null;
  /** The same seat whoever connected it (opaque): rows with one `seat` are one account. Null: not known. */
  seat?: string | null;
  /** How many logins this row stands for, once grouped (`groupUsageAccounts`); absent: one. */
  logins?: number;
}

/** What a plan's use was for: work handed between agents, people's conversations, routines. */
export type PlanUseKind = "handoffs" | "people" | "routines";

export interface PlanAccountUsage extends PlanAccountInfo {
  /** Its windows as last reported, each with the agents' parts; null: not known yet. */
  usage: (Omit<PlanUsage, "windows"> & { windows: PlanWindowParts[] }) | null;
  /** This month per agent; `now`: it thinks with this account today. */
  agents: { agentId: string; name: string; tokens: number; now: boolean }[];
  monthTokens: number;
  /**
   * This month's tokens by what they were for, each with its estimated part of the window the agents' list splits
   * (null: none has parts). Absent: an older server.
   */
  kinds?: { kind: PlanUseKind; tokens: number; percent: number | null }[];
  /** Handoffs led the week: the agent that took most of that work, to ask directly. Absent: an older server. */
  hint?: { kind: "handoffs"; agentId: string } | null;
  /** What the month's tokens would cost through the API: older servers alone send it. */
  equivalentUsd?: number | null;
}

/** `GET …/usage/plans`: every plan account by computer, and the API per agent this month. */
export interface OrgPlanUsage {
  /** `YYYY-MM`. */
  month: string;
  /** The viewer sees money. */
  money: boolean;
  accounts: PlanAccountUsage[];
  api: {
    agentId: string;
    name: string;
    tokens: number;
    budgetPercent: number;
    costUsd?: number;
    budgetUsd?: number;
    budgetIsDefault?: boolean;
  }[];
}

export interface AgentUsageSource {
  /** An account's key, `plan:<kind>` (before accounts were recorded) or `api`. */
  key: string;
  type: "plan" | "api";
  kind: MachineAccountKind | null;
  /** Null: the API, a removed account, or plan usage from before accounts were recorded. */
  account: PlanAccountInfo | null;
  /** A plan account that is no longer there. */
  removed: boolean;
  tokens: number;
  /** Share of the agent's month, 0–100. */
  share: number;
  /** `YYYY-MM-DD`. */
  lastDay: string | null;
  /** The account it thinks with now. */
  now: boolean;
  /** Plan: what it would cost through the API. Older servers alone send it. */
  equivalentUsd?: number | null;
  /** API: what it cost (money only). */
  costUsd?: number;
  /** API: this month's spend over the agent's budget. */
  budgetPercent?: number;
}

/** The measures of an agent's work its page and its owner's card compare with its usual (engine `agent-quality.ts`). */
export const QUALITY_MEASURES = ["redo", "failed", "slow", "refused", "setbacks", "cost"] as const;
export type QualityMeasure = (typeof QUALITY_MEASURES)[number];

/**
 * `GET …/agents/{id}/performance`: its last seven days against its usual of the four weeks before. Values are in each
 * measure's unit: a count (redo, setbacks), a percent (failed, refused), seconds (slow), nano-dollars (cost, 0 and
 * null for who may not see usage). Null: nothing to measure it by.
 */
export interface AgentPerformance {
  week: {
    runs: number;
    failed: number;
    replySeconds: number | null;
    approvalsAsked: number;
    approvalsRefused: number;
    setbacks: number;
    redoAsks: number;
    costNanoUsd: number;
    tasksClosed: number;
  };
  now: Record<QualityMeasure, number | null>;
  usual: Record<QualityMeasure, number | null>;
  flag: { measure: QualityMeasure; now: number; usual: number; fix: "instructions" | "settings" } | null;
}

/** `GET …/agents/{id}/usage`: an agent's month by account and day, and the account it thinks with now. */
export interface AgentPlanUsage {
  month: string;
  money: boolean;
  tokens: number;
  /** Older servers alone send it (`AgentUsageSource.equivalentUsd`). */
  equivalentUsd?: number | null;
  sources: AgentUsageSource[];
  /** Every day of the month so far: tokens per source key. */
  days: { date: string; tokens: Record<string, number> }[];
  current: PlanAccountUsage | null;
}

/** The periods Uso shows (ADR 0296), as Uso › Pessoas (`USAGE_PERIODS`). */
export type UsageOverviewPeriod = "month" | "last7" | "last30" | "lastMonth";

/** An agent in the usage overview's lists. */
export interface UsageOverviewNamed {
  agentId: string;
  name: string;
}

/**
 * Where the agents' AI stands (ADR 0296): the plan window, or the API's month against the agents' budgets, that
 * reaches its limit first at its pace so far, else the plan that ends fullest.
 */
export interface UsageOutlook {
  kind: "plan" | "api";
  /** At this pace it reaches its limit before it renews. */
  short: boolean;
  /** The plan account; null on the API. */
  account: PlanAccountInfo | null;
  /** The plan's window (`seven_day`, `monthly`…); null on the API (the month). */
  window: string | null;
  start: string;
  /** When it renews. */
  end: string;
  /** Percent of the limit (or of the budgets) used now. */
  used: number;
  /** So far, from the start (0) to now (`used`). */
  points: { at: string; percent: number }[];
  /** When it reaches 100% at this pace, before it renews; null when it renews first. */
  full: string | null;
  /** Where it ends at this pace when it renews (percent). */
  ends: number;
  /** The agents that think with it now. */
  agents: UsageOverviewNamed[];
  /**
   * Who used it so far: each agent's estimated part of `used` (on the API, its spend against the budgets, only the
   * agents whose spend the viewer sees), biggest first. Older servers send none.
   */
  parts?: (UsageOverviewNamed & { percent: number })[];
  /**
   * Who used it when, for the chart's bars: by hour over a week, else by UTC day, each agent's part of `used` in that
   * step (keys: the agents `parts` names; `others`: the rest). Older servers send none.
   */
  steps?: { at: string; agents: Record<string, number>; others?: number }[];
  /** API and money only. */
  spentUsd?: number;
  budgetUsd?: number;
}

/**
 * Where the workspace's tokens go, as Uso lists it and narrows to (ADR 0296, addendum of 2026-12-14): a plan account
 * (one seat's logins as one), the API, an account that was removed, or a plan's use from before accounts were
 * recorded.
 */
export interface UsageOverviewSource extends UsagePart {
  /** What `account` takes for its own view: the account's key (a seat's first login's), `api` or `plan:<kind>`. */
  key: string;
  type: "plan" | "api";
  /** What thinks with it; null on the API. */
  kind: MachineAccountKind | null;
  /** Null on the API, for a removed account and for a plan's use from before accounts were recorded. */
  account: PlanAccountInfo | null;
  /** A plan account that is no longer there. */
  removed: boolean;
  /** How many logins of one seat it stands for. */
  logins: number;
  /** The agents that think with it now. */
  agents: UsageOverviewNamed[];
  /** A plan's windows as last reported (a seat's newest), each with who used it so far; null: not known, the API. */
  usage: PlanAccountUsage["usage"];
  /** The API's month against the budgets of the agents on it; null elsewhere, or with no agent on it. */
  budget: { percent: number; ends: number; full: string | null; spentUsd?: number; budgetUsd?: number } | null;
  /** The period's tokens through it. */
  tokens: number;
  /** The period's runs that called a model through it. */
  responses: number;
  /** Money only: what the API keys charged; null: nothing went through one. */
  usd?: number | null;
  /** An older server's, which counts a plan's use in `usd` at the API's price: an amount nobody paid. */
  estimate?: boolean;
}

/**
 * What the period, a model, an agent or an account was made of (ADR 0296, addendum of 2026-12-23), so the app shows any
 * of them alone. Older servers send none of it but the period's and the accounts' `responses`.
 */
export interface UsagePart {
  /** The runs that called a model. */
  responses?: number;
  kinds?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  /** Those runs by when they started, on the reader's clock: 7 days of 24 hours, Sunday's midnight first. */
  hours?: number[];
  /** Money only: what the cache spared of what the API keys charged; null: nothing went through one. */
  savedUsd?: number | null;
}

/** `GET …/usage/overview?period=&account=&zone=`: Configurações › IA e uso › Uso (ADR 0296). */
export interface UsageOverview extends UsagePart {
  period: UsageOverviewPeriod;
  /** The account this view is narrowed to (a `sources` key); null: every account. Absent: an older server. */
  account?: string | null;
  /** The chart's first and last days (`YYYY-MM-DD`, UTC); this month's last is its end, the days after `today` to come. */
  from: string;
  to: string;
  /** The last day used so far: today, or `to` for a period that ended. */
  today: string;
  money: boolean;
  /**
   * Every day from `from` to `today`: tokens by model key, by source key and by agent (`agents`: only the ones the
   * viewer sees, the rest is what they leave of the day). An older server sends neither `sources` nor `agents`.
   */
  days: {
    date: string;
    tokens: Record<string, number>;
    sources?: Record<string, number>;
    agents?: Record<string, number>;
  }[];
  tokens: number;
  kinds: { input: number; output: number; cacheRead: number; cacheWrite: number };
  /** The runs that called a model. */
  responses: number;
  /** Tokens over the span just before (this month: the same days of the last one); null: nothing then. */
  before: number | null;
  /** Money only: as `billedUsd`; older servers add the plans' use at the API's price. */
  usd?: number | null;
  /** Money only: what the API keys charged. */
  billedUsd?: number;
  /**
   * Biggest first. `label`: the catalog's name (null: unknown); `provider`: its maker or program, for the logo;
   * `agents`: who used it, biggest first (absent on an older server).
   */
  models: (UsagePart & {
    key: string;
    label: string | null;
    provider: string;
    agents?: string[];
    tokens: number;
    usd?: number | null;
    estimate?: boolean;
  })[];
  /** Biggest first; without money, only the agents whose details the viewer sees. */
  agents: (UsageOverviewNamed & UsagePart & { tokens: number; usd?: number | null; estimate?: boolean })[];
  outlook: UsageOutlook | null;
  /**
   * The workspace's other plan accounts, the ones agents think with now first. Each window says who used it so far
   * (`agents`, absent on an older server). Every account's view only: one account's has none.
   */
  accounts: { account: PlanAccountInfo; usage: PlanAccountUsage["usage"]; agents: UsageOverviewNamed[] }[];
  /**
   * The API's month, when agents use it and the outlook is a plan's: where it ends at this pace (`ends`, percent of
   * the budgets) and when it passes them before the month ends (`full`), and who spent it so far (`parts`, only the
   * agents whose spend the viewer sees). Older servers send none of the three. Every account's view only.
   */
  api: {
    percent: number;
    ends?: number;
    full?: string | null;
    spentUsd?: number;
    budgetUsd?: number;
    agents: UsageOverviewNamed[];
    parts?: (UsageOverviewNamed & { percent: number })[];
  } | null;
  /**
   * Every account the workspace has and the API, in any view: the period's biggest first, then those it didn't use
   * (the ones agents think with now first). Absent: an older server, which has no view of one account.
   */
  sources?: UsageOverviewSource[];
}

// ── AI apps (ADR 0119): this server as a remote MCP server ──

/**
 * What a connected app or a personal token may do: `read` only reads, `write` also sends tasks, `manage` also creates
 * and edits agents, routines and skills and writes wiki pages.
 */
export type AppAccess = "read" | "write" | "manage";

/**
 * How an app is shown, from the address its codes go back to: `verified` (its metadata document was fetched from
 * `host`), `https` (a site that says its own name), `loopback` (a program on this computer), `app_scheme` (Cursor).
 */
export type AppDisplayKind = "verified" | "https" | "loopback" | "app_scheme";

/** `GET /api/app/authorize/{req}`: what the consent page shows. */
export interface AppConsent {
  request: {
    id: string;
    expiresAt: string;
    access: { requested: AppAccess[] };
    client: {
      displayKind: AppDisplayKind;
      /** As the app calls itself: text, never markup. */
      name: string;
      host: string | null;
      /** `claude`, `openai`, `cursor`, `vscode`: only from an address the app proved. */
      brand: string | null;
      /** Where the browser goes back to: a host, or `scheme://host`. */
      returnsTo: string;
      reservedNameWarning: boolean;
    };
  };
  account: { name: string; email: string };
  workspaces: {
    id: string;
    name: string;
    logo: string | null;
    paused: boolean;
    current: boolean;
    /** Tells apart two with the same name. Absent from older servers. */
    createdAt?: string;
    /** While it's being deleted, when it goes. Absent from older servers. */
    deletion?: { dueAt: string };
  }[];
}

export interface AppConsentDecision {
  decision: "allow" | "deny";
  orgId?: string;
  access?: AppAccess;
}

export interface ConnectedApp {
  id: string;
  kind: "oauth";
  displayKind: AppDisplayKind;
  name: string;
  host: string | null;
  brand: string | null;
  access: AppAccess;
  /** Only in the whole workspace's list. */
  person?: { id: string; name: string };
  connectedAt: string;
  lastUsedAt: string | null;
}

export interface PersonalToken {
  id: string;
  name: string;
  access: AppAccess;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  person?: { id: string; name: string };
}

/** `GET …/apps`: this server's `/mcp`, the connected apps and the personal tokens. */
export interface AppsList {
  serverUrl: string;
  /** Apps that call from their own servers (claude.ai, ChatGPT) can reach it: https on a public name. */
  serverPublic: boolean;
  apps: ConnectedApp[];
  tokens: PersonalToken[];
}

export interface PersonalTokenInput {
  name: string;
  access: AppAccess;
  expiresInDays: 30 | 90 | 365 | null;
}

/** `POST …/tokens`: `secret` is shown once. */
export interface CreatedPersonalToken {
  token: { id: string; name: string; access: AppAccess; expiresAt: string | null };
  secret: string;
}

/** Who has a shared browser profile now (ADR 0110): an agent's run or a person in control. */
export type BrowserProfileHolder =
  | { type: "agent"; agentId: string; since: string }
  | { type: "person"; userId: string; since: string };

/** A browser profile (ADR 0110): named, shared logins on one computer that the agents granted it use. */
export interface BrowserProfile {
  id: string;
  machineId: string;
  name: string;
  createdAt: string;
  agentIds: string[];
  holder: BrowserProfileHolder | null;
  lastUsedAt: string | null;
}

/** What an agent's browser command waits for. */
export interface BrowserProfileWait {
  profileId: string;
  name: string;
  holder: BrowserProfileHolder;
}

/** Where a person's work happened, as the viewer may see it (ADR 0141): never a DM's content. */
export interface UsagePlace {
  kind: "channel" | "private" | "hidden" | "routine";
  channelId?: string;
  channelName?: string;
  routineName?: string;
}

export interface PersonLimitView {
  percent: number | null;
  state: "none" | "ok" | "near" | "at";
  requested: boolean;
  reachedAt: string | null;
  /** With money (`view_usage`) only. */
  monthUsd?: number;
  limitUsd?: number | null;
  limitFrom?: "raised" | "person" | "role" | "default" | "owner" | "none";
  limitRoleId?: string | null;
  raiseToUsd?: number | null;
}

export interface PersonLiveWork {
  personId: string | null;
  agentId: string;
  routine: boolean;
  place: UsagePlace;
  title: string | null;
  startedAt: string;
}

/** `GET …/usage/people`: Uso › Pessoas (ADR 0141), for who sees money. */
export interface PeopleUsage {
  month: string;
  since: string;
  until: string;
  /** Everyone's use: what the API keys charged, and the plans' use at the API's price, to compare people by. */
  totalUsd: number;
  /** What the API keys charged of it. Absent: an older server. */
  totalPaidUsd?: number;
  plansOnly: boolean;
  limitsOn: boolean;
  people: (Required<Omit<PersonLimitView, "limitRoleId">> & {
    limitRoleId: string | null;
    userId: string;
    name: string;
    image: string | null;
    owner: boolean;
    roleIds: string[];
    runs: number;
    costUsd: number;
    /** What the API keys charged of `costUsd`. Absent: an older server. */
    paidUsd?: number;
    /** Some of it was use on a plan: `costUsd` and `monthUsd` are no amount to show (`personShare`). */
    estimated: boolean;
    agents: { agentId: string; share: number }[];
    caresFor: string[];
    created: number;
    lastActiveAt: string | null;
    now: { agentId: string; place: UsagePlace; title: string | null; startedAt: string } | null;
  })[];
  live: PersonLiveWork[];
}

export type PersonUsageRecent =
  | {
      kind: "work";
      agentId: string;
      place: UsagePlace;
      title: string | null;
      startedAt: string;
      minutes: number;
      amount: number;
    }
  | { kind: "private" | "hidden"; agentId: string; runs: number; amount: number; lastAt: string };

/** `GET …/usage/people/{userId}`: a person's month; `money` false: amounts are percentages of their limit. */
export interface PersonUsage {
  userId: string;
  name: string;
  image: string | null;
  roleIds: string[];
  owner: boolean;
  money: boolean;
  /** Some of it was use on a plan, priced at the API's list price: its amounts are shown as parts (`monthPart`). */
  estimated: boolean;
  /** Money only: what the API keys charged of `total`. Absent: an older server. */
  paidUsd?: number;
  renewsAt: string;
  since: string;
  until: string;
  limit: PersonLimitView;
  total: number;
  days: { date: string; agents: Record<string, number> }[];
  agents: { agentId: string; runs: number; amount: number }[];
  recent: PersonUsageRecent[];
  created: { agentId: string; createdAt: string }[];
}

/** The monthly AI limits per person, in US$ (null: no limit); a role not in `roles` uses the default. */
export interface PersonLimits {
  defaultUsd: number | null;
  roles: Record<string, number | null>;
  people: Record<string, number | null>;
  onLimit: "block" | "notify";
  warn: boolean;
}

/** `meta.actionCard` of the card an agent posts when the person behind its run is at their limit (ADR 0141). */
export interface PersonLimitCard {
  kind: "person_limit";
  state: "limited" | "raised" | "refused";
  userId: string | null;
  agentId: string;
  runId: string;
  renewsAt: string;
  byUserId?: string;
}

/** Bring your own devices: who may point their agents at a device (the words of an agent's audience). */
export interface DeviceAudience {
  mode: "everyone" | "people" | "owner";
  userIds: string[];
  roleIds: string[];
}

/** A device's state, worded by the apps. Reason codes: `PhoneReason` in the machine protocol, plus the server's own. */
/**
 * What we do to the workspace's own computer (ADR 0257): a move, a restart, an update, a disk conversion, host
 * maintenance. Or `reconnecting`, any computer: it just dropped and comes back by itself.
 */
export type MaintenanceKind = "moving" | "restarting" | "updating" | "converting" | "host_maintenance" | "reconnecting";

export interface ComputerMaintenance {
  /** A kind this app doesn't know yet reads as work being done on it. */
  kind: MaintenanceKind | (string & {});
  /** ISO: when it began. */
  since: string;
  /** ISO: when it should be back (away) or done; null: unknown. */
  eta: string | null;
  /** A move's `copying` (it works, maybe slower) or `handover`, a restart's `unresponsive`. Unknown codes: none. */
  detail: "copying" | "handover" | "unresponsive" | (string & {}) | null;
  /** Away for it. False: it works, maybe slower. */
  away: boolean;
}

export type DeviceStatus =
  | { kind: "ready" }
  | {
      kind: "in_use";
      agentId: string | null;
      agentName: string | null;
      userId: string | null;
      userName: string | null;
      label?: string;
      since: string;
    }
  /** `max` null: tasks start on room there (`taskRoom`). */
  | { kind: "busy"; running: number; max: number | null }
  | { kind: "needs_you"; reason: string }
  | { kind: "preparing"; reason: string }
  | { kind: "paused"; until: string | null }
  /**
   * Away for what we do to the workspace's own computer, or any computer reconnecting (`maintenance` says which),
   * since `since`.
   */
  | { kind: "moving"; since: string; maintenance: ComputerMaintenance }
  /** `cause`: a computer's, as `Machine.offlineCause`; absent: unknown. `elsewhere`: as `Machine.movedAway`. */
  | { kind: "offline"; lastSeenAt: string | null; withHost?: boolean; cause?: MachineOfflineCause; elsewhere?: true }
  | { kind: "unsupported"; reason: string };

export interface PhoneDevice {
  id: string;
  platform: "android" | "ios";
  phoneKind: "device" | "emulator" | "simulator";
  name: string;
  /** What it is for, in its people's words, which its agents read with its name; empty: none. */
  description: string;
  model: string;
  osVersion: string;
  hostMachineId: string | null;
  ownerUserId: string | null;
  /** null: it follows its host's rule (an iPhone). */
  audience: DeviceAudience | null;
  status: DeviceStatus;
  transport: "usb" | "wifi" | "local" | null;
  lastSeenAt: string | null;
  mayUse: boolean;
  mayManage: boolean;
}

/** An OS permission a computer waits on (macOS's Full Disk Access, Screen Recording…): what asked, which agent, since. */
export interface PermissionNeed {
  permission:
    | "app_management"
    | "screen"
    | "accessibility"
    | "disk"
    | "network"
    | "camera"
    | "microphone"
    | "automation";
  trigger: string;
  agentId?: string;
  since: string;
}

export interface ComputerDevice {
  id: string;
  machineKind: "connected" | "host" | "managed";
  name: string;
  /** As `PhoneDevice.description`. */
  description: string;
  os: string;
  arch: string;
  hostname: string;
  cpus: number | null;
  /** The processor's name (`Apple M4 Pro`); null: an older runner. Absent from an older server. */
  cpuModel?: string | null;
  /** Its physical cores (`cpus` counts logical CPUs, threads); null: an older runner, or Windows. Absent: older server. */
  cores?: number | null;
  /** The system and its version (`macOS 26.1`); null: an older runner or the workspace's own computer. */
  system?: string | null;
  /** Its maker's model (`Mac mini`) and kind of box, which its portrait is drawn by. Null or absent: unknown. */
  model?: string | null;
  formFactor?: FormFactor | null;
  memoryGb: number | null;
  ownerUserId: string | null;
  belongsToWorkspace: boolean;
  /**
   * "Help when the team's computer is full or away": fresh turns of its owner's agents (anyone's, on one marked the
   * workspace's) may think here while their own computer is full or away. An older server also sent a retired `others`.
   * `first`: "Use this computer for my agents' work", its owner's agents' asks, routines and long work start here first
   * (absent: an older server).
   */
  spill: { own: boolean; first?: boolean };
  /**
   * ADR 0237: whether its owner lends its internet, and whether it carried agents' web traffic lately. `only`: the
   * workspace's agents use only its internet (absent from an older server, which has no such choice). Null (or absent
   * from an older server): nothing to lend to.
   */
  /** `stalled`: online, its lent connections failing, so it carries nothing now (absent from an older server). */
  shareInternet?: { on: boolean; inUse: boolean; only?: boolean; stalled?: boolean } | null;
  /** What we do to the workspace's own computer now, away (`status` says it too) or while it works, maybe slower. */
  maintenance?: ComputerMaintenance | null;
  systemMode: boolean;
  audience: DeviceAudience;
  status: DeviceStatus;
  maxTasks: number | null;
  /** Tasks start on room, not on `maxTasks`; null: the count decides (an older app). Absent from an older server. */
  taskRoom?: { more: number; freeGb: number; cpuBusy: boolean; pushHarder: boolean } | null;
  toolchains: Record<string, string>;
  /** Commands are enabled and this viewer has ongoing access. Absent on older servers. */
  commandsAllowed?: boolean;
  /** The OS permissions its agents' work waits on there, asked in its agentes.chat app; absent from an older server. */
  permissions?: PermissionNeed[];
  /**
   * The agents that can't run anything there, though it is online: since when and, for who manages the computer, what it
   * said. Null: none. Absent from an older server.
   */
  workFailed?: { agentIds: string[]; since: string; error: string | null } | null;
  /** A Mac whose app opens Xcode and looks at its iPhone again for the iPhone guide; absent from an older server. */
  opensXcode?: boolean;
  lastSeenAt: string | null;
  mayUse: boolean;
  mayManage: boolean;
  phones: PhoneDevice[];
}

/**
 * A computer that ran a connect link and waits for the link's maker to let it join. Not `JoinRequest`, a person's
 * request to join the workspace: two interfaces of one name would merge into one.
 */
export interface DeviceJoinRequest {
  id: string;
  linkId: string;
  name: string;
  hostname: string;
  os: string;
  arch: string;
  ip: string;
  location: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface PersonalBrowser {
  id: string;
  /** Empty: named after its computer ("Chrome on Sam's Mac", `browserName`). */
  name: string;
  agentIds: string[];
  paused: boolean;
  online: boolean;
  lastSeenAt: string | null;
  /** The owner's computer it runs on; null: not known. Absent from an older server. */
  machineId?: string | null;
}

/** What a browser's code is made with: the agents it connects for, and whether the desktop app made it. */
export interface BrowserPairingInput {
  agentIds?: string[];
  /** The extension then opens the desktop app, where its person is signed in, instead of the web app. */
  desktopApp?: boolean;
}

export interface BrowserPairing {
  id: string;
  server: string;
  code: string;
  expiresAt: string;
}

export interface DevicesList {
  /** Private to this member. Older servers do not offer browser pairing. */
  browsers?: PersonalBrowser[];
  browserAgents?: { id: string; name: string; appearance?: AgentLookInput }[];
  devices: ComputerDevice[];
  requests: DeviceJoinRequest[];
  /** People's computers may help when the workspace's is full or away (an admin's switch). Absent from an older server: on. */
  devicesHelp?: boolean;
  /**
   * ADR 0237: people's computers here lend their internet (the workspace has its own computer, or a self-hosted
   * server lends). Absent from an older server: only where the workspace has its own computer (`lendsInternet`).
   */
  lendsInternet?: boolean;
  /** ADR 0237: this server lends, so a Linux Terminal install that joins borrows instead. Absent from an older server: no. */
  serverBoxesBorrow?: boolean;
}

/** A one-line install: works once, for a few minutes, and the computer still asks to join. */
export interface ConnectLink {
  id: string;
  code: string;
  expiresAt: string;
  commands: { unix: string; windows: string };
}

export interface ConnectLinkState {
  status: "waiting" | "asking" | "joined" | "denied" | "expired";
  request?: DeviceJoinRequest;
  machineId?: string;
}

/** An iPhone on a Mac's Wi-Fi that trusts it, not used until the person who manages the Mac picks it. */
export interface WifiIphone {
  /** Its UDID: the phone's `serial` once picked. */
  serial: string;
  model: string;
  name?: string;
  osVersion: string;
}

/** The iPhones a Mac offers over Wi-Fi; `update`: its agentes.chat is too old for it. */
export interface WifiIphones {
  available: WifiIphone[];
  update?: true;
}

/**
 * A Mac fixing its own Xcode for an iPhone (`select`: Xcode in use, its license, first launch, behind macOS's password
 * window on that Mac; `update`: support files for a newer iOS). `step`: how many of `select`'s 3 commands are done.
 */
export interface XcodeFix {
  kind: "select" | "update";
  state: "asking" | "running" | "done" | "canceled" | "no_answer" | "failed" | "unsupported";
  step: number;
  message?: string;
  /** `failed` after every command ran: Xcode is still blocked on the Mac, and why. */
  still?: "command_line_tools" | "license";
}

/** The coding CLIs a computer installs from the apps (`INSTALLABLE_CLIS`). */
export type InstallableCli = "claude" | "codex";

/**
 * Where an install of a coding CLI stands (`…/cli-install`): `failed` with the installer's `message`, or a `cause`:
 * `git_missing` (Claude Code on Windows without Git for Windows, nothing installed), `still_missing` (installed, and
 * the computer still doesn't find it). `unsupported`: no installer for it there.
 */
export interface CliInstall {
  tool: InstallableCli;
  state: "running" | "done" | "failed" | "canceled" | "unsupported";
  message?: string;
  cause?: "git_missing" | "still_missing";
}

/** A repair of an iPhone's test helper started on its Mac; `update`: the Mac's agentes.chat is too old for it. */
export interface IphoneRepairView {
  repairing: boolean;
  update?: true;
}

/** `fix: null`: none ran; `update`: the Mac's agentes.chat is too old to fix it (the Terminal way instead). */
export interface XcodeFixView {
  fix: XcodeFix | null;
  update?: true;
}

/** Pairing an Android phone over Wi-Fi with a computer: where it stands. */
export interface WifiPairing {
  id: string;
  way: "qr" | "code";
  state: "waiting" | "pairing" | "connecting" | "connected" | "failed";
  /** Why it failed; `update`: the computer's agentes.chat is too old for it. */
  reason?: WifiPairFailure;
  /** Only when it starts: Android's QR text for Wireless debugging. */
  qr?: string;
  /** Connected: the phone in the devices list. */
  phoneId?: string;
  expiresAt: string;
}

export type WifiPairFailure =
  | "mdns_off"
  | "same_wifi"
  | "refused"
  | "timed_out"
  | "outdated"
  | "adb_missing"
  | "canceled"
  | "failed"
  | "update";

export interface ComputerDeviceInput {
  name?: string;
  /** Up to `DEVICE_DESCRIPTION_MAX` characters, kept on one line; empty clears it. */
  description?: string;
  audience?: DeviceAudience;
  belongsToWorkspace?: boolean;
  maxTasks?: number;
  pushHarder?: boolean;
  /** ADR 0237: lend its internet to the workspace's own computer (its owner); on again picks it first. */
  shareInternet?: boolean;
  /** ADR 0237: with `shareInternet` on, the workspace's agents use only its internet (its owner's to turn on). */
  internetOnly?: boolean;
  spill?: { own?: boolean; first?: boolean };
}

export interface PhoneDeviceInput {
  name?: string;
  /** As `ComputerDeviceInput.description`. */
  description?: string;
  audience?: DeviceAudience;
}

/** An integration app (ADR 0251) as Settings › Integrations lists it. Its token is never shown again. */
export interface IntegrationApp {
  id: string;
  name: string;
  color: string;
  channels: { channelId: string; canPost: boolean }[];
  /** The live token's last four characters; null once revoked. */
  tokenHint: string | null;
  tokenCreatedAt: string | null;
  webhookUrl: string | null;
  webhookLastAt: string | null;
  /** `http_<status>`, `network` or `address_refused`; null when the last delivery went through. */
  webhookLastError: string | null;
  createdByUserId: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface IntegrationAppInput {
  name: string;
  color?: string;
  channels: { channelId: string; canPost: boolean }[];
  webhookUrl?: string | null;
}

/** What a change shows once: a new token, a new webhook signing secret. */
export interface IntegrationAppSecrets {
  app: IntegrationApp;
  token?: string;
  webhookSecret?: string | null;
}

// ── Agents' own email (ADR 0333) ─────────────────────────────────────────────

/** `creating`: its inbox is being made. `failed`: it couldn't be; turning it on tries again. */
export type AgentEmailState = "creating" | "on" | "off" | "failed";
/** Whose emails it reads and answers: anyone's, the members', or the ones `writerRules` names. */
export type AgentEmailWriters = "anyone" | "team" | "list";
/**
 * `inbox`: something in it came in and wasn't held. `sent`: the agent wrote in it. `held`: Spam, an email in it was set
 * aside. A conversation can be in several. A server older than the folders knows only `all`, `waiting` and `held`.
 */
export type AgentEmailFilter = "all" | "waiting" | "held" | "inbox" | "sent";

/**
 * How the whole workspace's emails fare, on each read of its agents' email; absent from a server that doesn't count
 * them. `warning`: too many come back or are marked as spam. `paused`: so many that no agent here sends until
 * `resumesAt`; receiving goes on.
 */
export interface AgentEmailHealth {
  status: "ok" | "warning" | "paused";
  /** What it is about; null while all is well. The numbers are this one's, 0 for null. */
  metric: "bounce" | "complaint" | null;
  /** Shares, like `limit`: 0.05 is 5%. */
  rate: number;
  /** The line it is past: the warning's, or the pause's. */
  limit: number;
  /** The emails the rate is of. */
  sent: number;
  /** When sending comes back if nothing else goes wrong; null unless paused. */
  resumesAt: string | null;
}

/** One conversation of an agent's email. */
export interface AgentEmailThread {
  id: string;
  /** Who it is with. */
  name: string | null;
  address: string;
  subject: string;
  /** The start of the newest email in the folder asked for; empty for a held one. */
  snippet: string;
  /** Of that one, as is `lastIsOurs`. */
  at: string;
  /** It is the agent's. */
  lastIsOurs: boolean;
  files: number;
  /**
   * `waiting`: something in it waits for a person's approval or answer. `held`: an email in it was set aside unread, as spam or
   * unsafe. `failed`: the agent's last email didn't arrive. `not_answered`: the last one that came in got no answer.
   */
  state: "waiting" | "held" | "not_answered" | "failed" | null;
  /**
   * Why, as a code. `not_answered`: `automatic`, `not_allowed`, `unverified`, `archived`, `workspace_paused`,
   * `audience`, `plan`, `sending_paused`, `undeliverable`, `limit`, `run_failed`, `sender_left` (the member who wrote is no
   * member any more), `expired` (nobody approved its answer in time), `refused` (a person refused it), `canceled` (its
   * request was taken back undecided), `not_sent` (approved, and it could not go out any more), `not_needed` (the agent
   * read it and ended without an answer); `failed`: `bounced`, `soft_bounce`, `suppressed`, `address_gone` or another of
   * the server's;
   * `held`: the mail service's word. One this build doesn't know reads as the state alone.
   */
  reason: string | null;
  /** Only while `waiting`: whether what waits in it is mine to decide. */
  mine?: boolean;
  /** An email came in that I haven't opened. Mine alone: another person has their own. */
  unread?: boolean;
}

/** A question of the agent's about an email, and where its card is. */
export interface AgentEmailQuestion {
  id: string;
  channelId: string;
  messageId: string;
}

export interface AgentEmailPage {
  threads: AgentEmailThread[];
  /** Of all its conversations, whatever the filter. `unread`: in the inbox, by me. `all`: in any folder. */
  counts: { waiting: number; held: number; unread?: number; all?: number };
  /** What waits for my decision: in how many conversations, and the one that has waited longest, by its request. */
  asks?: { count: number; approvalId: string; subject: string } | null;
  /**
   * The same with what waits for my answer (`questions`: some of it does): the one that has waited longest is a request
   * or a question. Older servers send only `asks`.
   */
  waits?: {
    count: number;
    questions: boolean;
    subject: string;
    approvalId?: string;
    question?: AgentEmailQuestion;
  } | null;
  /** How far this answer goes, to mark as read what was shown and nothing that came since. */
  asOf?: string;
  nextCursor: string | null;
  /**
   * Why it doesn't answer everybody outside, the one that stops the most: work here is paused, its AI plan answers only
   * some people, or its audience is only some people. A newer server may say another: show nothing for that one.
   */
  notice: "plan" | "workspace_paused" | "audience" | null;
  health?: AgentEmailHealth;
}

export interface AgentEmailItem {
  id: string;
  direction: "in" | "out";
  fromName: string | null;
  fromAddress: string;
  to: string[];
  cc: string[];
  at: string;
  /** Plain text; null while held. */
  text: string | null;
  /** `received`, `held`; the agent's own: `sending`, `sent`, `delivered`, `bounced`, `complained`, `failed`. */
  state: string;
  reason: string | null;
  /** Only while held: whether "Not spam" can let it out. */
  releasable?: boolean;
  /** It came in and I haven't opened its conversation since. */
  unread?: boolean;
  /**
   * `n` opens one that came in; none from a server older than that. `id` and `version` (null: open it as it is now): the
   * Drive's, on what the agent attached.
   */
  attachments: { n?: number; id?: string; version?: number | null; name: string; size: number }[];
  /** The person who approved it, or `itself`; null for one that came in. */
  sentBy: "itself" | { userId: string } | null;
}

/** The oldest email first. */
export interface AgentEmailConversation
  extends Pick<AgentEmailThread, "id" | "subject" | "state" | "reason" | "mine" | "unread"> {
  /** Only while `mine`: the request to decide, or the question to answer. */
  approvalId?: string;
  question?: AgentEmailQuestion;
  items: AgentEmailItem[];
  /** It has earlier emails than these. */
  more: boolean;
  /** As the list's. */
  asOf?: string;
}

export interface AgentEmailSettings {
  /** Null while its address is still on the way. */
  address: string | null;
  enabled: boolean;
  state: AgentEmailState;
  writers: AgentEmailWriters;
  /** Addresses and `@domains`, lowercased. */
  writerRules: string[];
  health?: AgentEmailHealth;
  /** As on its page. Absent: a server that answers nobody outside such an agent's audience, whoever wrote first. */
  notice?: AgentEmailPage["notice"];
}

/** What is left out stays. */
export type AgentEmailInput = Partial<Pick<AgentEmailSettings, "enabled" | "writers" | "writerRules">>;

export interface WorkspaceEmail extends Omit<OrgAgentMail, "ownDomain"> {
  health?: AgentEmailHealth;
  agents: { agentId: string; address: string | null; enabled: boolean; state: AgentEmailState }[];
}

/** `agentIds` and `enabled` go together: the switch of those agents, or of all. */
export interface WorkspaceEmailInput {
  newAgents?: boolean;
  agentIds?: string[] | "all";
  enabled?: boolean;
}
