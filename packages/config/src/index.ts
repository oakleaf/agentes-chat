import { createECDH } from "node:crypto";
import type { z } from "zod";
import { type Config, configSchema, envVars } from "./schema";

export {
  composioAuthConfigs,
  connectorOAuthApps,
  githubAppConfig,
  mcpCallerIdentity,
  mcpFileLinks,
} from "./connectors";
export { type Config, type EnvVarDefinition, type EnvVarName, envVars } from "./schema";

/** agentes.chat's own servers: their legal pages are their own, and their mail goes out from agentes.chat. */
const OFFICIAL_HOSTS = new Set(["app.agentes.chat", "agentes.chat", "www.agentes.chat"]);

/** Whether a VAPID public key (an uncompressed P-256 point) belongs to this private key (`d`), both base64url. */
function vapidPairMatches(publicKey: string, privateKey: string): boolean {
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(privateKey.replace(/=+$/, ""), "base64url"));
    return ecdh.getPublicKey().equals(Buffer.from(publicKey.replace(/=+$/, ""), "base64url"));
  } catch {
    return false;
  }
}

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid configuration:\n${issues.map((i) => `  - ${i}`).join("\n")}`);
    this.name = "ConfigError";
  }
}

/**
 * Parses and validates configuration from environment variables.
 * Throws `ConfigError` listing every problem at once, so a self-hoster can fix
 * their `.env` in a single pass.
 */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  // Treat empty strings as unset so `FOO=` in a .env file falls back to the default.
  const raw = Object.fromEntries(Object.keys(envVars).map((key) => [key, env[key] === "" ? undefined : env[key]]));
  const result = configSchema.safeParse(raw);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) => {
        const key = String(issue.path[0]);
        const missing = raw[key] === undefined;
        return missing ? `${key} is required` : `${key}: ${issue.message}`;
      }),
    );
  }
  const config = result.data;
  if (config.HOST_COMPUTER_TOKEN && config.ALLOW_SIGNUP) {
    throw new ConfigError([
      "HOST_COMPUTER_TOKEN can't be set with ALLOW_SIGNUP=true: this server's computer runs agents on the machine itself, so people join only by invitation",
    ]);
  }
  // Its requests are read only through the operator API: without it every workspace would wait forever.
  if (config.MACHINE_PROVISIONING === "external" && !config.OPERATOR_API_TOKEN) {
    throw new ConfigError(["MACHINE_PROVISIONING=external needs OPERATOR_API_TOKEN"]);
  }
  // The screen's text leaves only through the operator API's review door: without it nobody could read it.
  if (config.SESSION_SCREENING && !config.OPERATOR_API_TOKEN) {
    throw new ConfigError(["SESSION_SCREENING needs OPERATOR_API_TOKEN"]);
  }
  // The listener exists only with the full token: alone, the read-only one would open nothing, in silence.
  if (config.OPERATOR_API_READ_TOKEN && !config.OPERATOR_API_TOKEN) {
    throw new ConfigError(["OPERATOR_API_READ_TOKEN needs OPERATOR_API_TOKEN"]);
  }
  // Equal, the token that should only read would hold every operator power.
  if (config.OPERATOR_API_READ_TOKEN && config.OPERATOR_API_READ_TOKEN === config.OPERATOR_API_TOKEN) {
    throw new ConfigError(["OPERATOR_API_READ_TOKEN must differ from OPERATOR_API_TOKEN"]);
  }
  if (config.OPERATOR_API_REVEAL_TOKEN && !config.OPERATOR_API_TOKEN) {
    throw new ConfigError(["OPERATOR_API_REVEAL_TOKEN needs OPERATOR_API_TOKEN"]);
  }
  // Equal to either, a token that should open one door would open the other's too.
  for (const other of ["OPERATOR_API_TOKEN", "OPERATOR_API_READ_TOKEN"] as const) {
    if (config.OPERATOR_API_REVEAL_TOKEN && config.OPERATOR_API_REVEAL_TOKEN === config[other]) {
      throw new ConfigError([`OPERATOR_API_REVEAL_TOKEN must differ from ${other}`]);
    }
  }
  if (config.SURFACE_BRIDGE_TOKEN && !(config.SURFACE_NAME && config.SURFACE_OPEN_URL)) {
    throw new ConfigError(["SURFACE_BRIDGE_TOKEN needs SURFACE_NAME and SURFACE_OPEN_URL"]);
  }
  if (!config.SURFACE_BRIDGE_TOKEN && (config.SURFACE_NAME || config.SURFACE_OPEN_URL || config.SURFACE_ONLY)) {
    throw new ConfigError(["SURFACE_NAME, SURFACE_OPEN_URL and SURFACE_ONLY need SURFACE_BRIDGE_TOKEN"]);
  }
  // Equal to one of them, a single token would open both doors, and each must reach only its own.
  for (const other of ["OPERATOR_API_TOKEN", "OPERATOR_API_READ_TOKEN", "OPERATOR_API_REVEAL_TOKEN"] as const) {
    if (config.SURFACE_BRIDGE_TOKEN && config.SURFACE_BRIDGE_TOKEN === config[other]) {
      throw new ConfigError([`SURFACE_BRIDGE_TOKEN must differ from ${other}`]);
    }
  }
  const extra = config.SURFACES ?? [];
  const unkeyed = extra.find((s) => !s.id && [...s.name.toLowerCase()].some((c) => c.charCodeAt(0) > 0x7f));
  if (unkeyed) {
    throw new ConfigError([
      `SURFACES: "${unkeyed.name}" is not plain ASCII, so it can't be the key its links are stored by: set its "id"`,
    ]);
  }
  const surfaceIds = [
    config.SURFACE_BRIDGE_TOKEN ? config.SURFACE_NAME?.toLowerCase() : undefined,
    ...extra.map((s) => s.id ?? s.name.toLowerCase()),
  ].filter((id): id is string => Boolean(id));
  if (new Set(surfaceIds).size !== surfaceIds.length) {
    throw new ConfigError([
      "SURFACES: every surface needs its own id (its lower-cased name when it has none, SURFACE_NAME's included)",
    ]);
  }
  const chats = extra.filter((s) => s.reply !== "app").length + (config.SURFACE_BRIDGE_TOKEN ? 1 : 0);
  if (chats > 1) {
    throw new ConfigError([
      'SURFACES: at most one surface replies on the chat (SURFACE_* counts as one): set "reply": "app"',
    ]);
  }
  // Each surface's token speaks for that surface alone: shared, one service could post as another's senders.
  const otherTokens = [
    config.OPERATOR_API_TOKEN,
    config.OPERATOR_API_READ_TOKEN,
    config.OPERATOR_API_REVEAL_TOKEN,
    config.SURFACE_BRIDGE_TOKEN,
    config.VOICE_SERVICE_TOKEN,
    config.VOICE_BRIDGE_TOKEN,
  ].filter(Boolean);
  const extraTokens = extra.map((s) => s.token);
  if (new Set(extraTokens).size !== extraTokens.length || extraTokens.some((t) => otherTokens.includes(t))) {
    throw new ConfigError(["SURFACES: every token must differ from the others and from every other token"]);
  }
  const agentMail = [
    "AGENT_MAIL_API_KEY",
    "AGENT_MAIL_API_URL",
    "AGENT_MAIL_WEBHOOK_SECRET",
    "AGENT_MAIL_DOMAIN",
  ] as const;
  const missingMail = agentMail.filter((name) => !config[name]);
  if (missingMail.length > 0 && missingMail.length < agentMail.length) {
    throw new ConfigError([`${agentMail.join(", ")} go together: set ${missingMail.join(", ")} too, or none`]);
  }
  const voiceSet = [config.VOICE_SERVICE_URL, config.VOICE_SERVICE_TOKEN, config.VOICE_BRIDGE_TOKEN].filter(Boolean);
  if (voiceSet.length > 0 && voiceSet.length < 3) {
    throw new ConfigError([
      "VOICE_SERVICE_URL, VOICE_SERVICE_TOKEN and VOICE_BRIDGE_TOKEN go together: set all three or none",
    ]);
  }
  const replySet = [
    config.VOICE_REPLY_URL,
    config.VOICE_REPLY_API_KEY,
    config.VOICE_REPLY_MODEL,
    config.VOICE_REPLY_PRICES,
  ].filter(Boolean);
  if (replySet.length > 0 && replySet.length < 4) {
    throw new ConfigError([
      "VOICE_REPLY_URL, VOICE_REPLY_API_KEY, VOICE_REPLY_MODEL and VOICE_REPLY_PRICES go together: set all four or none",
    ]);
  }
  if (config.VOICE_REPLY_STYLE && replySet.length === 0) {
    throw new ConfigError([
      "VOICE_REPLY_STYLE needs VOICE_REPLY_URL, VOICE_REPLY_API_KEY, VOICE_REPLY_MODEL and VOICE_REPLY_PRICES",
    ]);
  }
  if (Boolean(config.VOICE_TALK_MODEL) !== Boolean(config.VOICE_TALK_PRICES)) {
    throw new ConfigError(["VOICE_TALK_MODEL and VOICE_TALK_PRICES go together: set both or none"]);
  }
  if (config.VOICE_TALK_MODEL && replySet.length === 0) {
    throw new ConfigError([
      "VOICE_TALK_MODEL needs VOICE_REPLY_URL, VOICE_REPLY_API_KEY, VOICE_REPLY_MODEL and VOICE_REPLY_PRICES",
    ]);
  }
  for (const [address, key] of [
    ["MEETING_CALENDAR_ADDRESS", "MEETING_CALENDAR_KEY"],
    ["MEETING_GOOGLE_ADDRESS", "MEETING_GOOGLE_KEY"],
  ] as const) {
    if (Boolean(config[address]) !== Boolean(config[key])) {
      throw new ConfigError([`${address} and ${key} go together: set both or none`]);
    }
    if (config[address] && !config.VOICE_SERVICE_URL) throw new ConfigError([`${address} needs VOICE_SERVICE_URL`]);
  }
  // Each token opens one door: equal to another, the voice service could walk through that one too.
  for (const other of [
    "OPERATOR_API_TOKEN",
    "OPERATOR_API_READ_TOKEN",
    "OPERATOR_API_REVEAL_TOKEN",
    "SURFACE_BRIDGE_TOKEN",
    "VOICE_SERVICE_TOKEN",
  ] as const) {
    if (config.VOICE_BRIDGE_TOKEN && config.VOICE_BRIDGE_TOKEN === config[other]) {
      throw new ConfigError([`VOICE_BRIDGE_TOKEN must differ from ${other}`]);
    }
  }
  if (config.MACHINE_PROVISIONING === "external" && config.HOST_COMPUTER_TOKEN) {
    throw new ConfigError([
      "HOST_COMPUTER_TOKEN can't be set with MACHINE_PROVISIONING=external: every workspace gets its own computer, and no other computer joins it",
    ]);
  }
  if (Boolean(config.BILLING_URL) !== Boolean(config.BILLING_LINK_SECRET)) {
    throw new ConfigError(["BILLING_URL and BILLING_LINK_SECRET go together: set both or neither"]);
  }
  // Without a secret no link to the referral service could be signed.
  if (config.REFERRALS_URL && !referralsLinkSecret(config)) {
    throw new ConfigError([
      "REFERRALS_URL needs REFERRALS_LINK_SECRET (or BILLING_LINK_SECRET), which signs the link to the referral service",
    ]);
  }
  // Only the billing service lifts that hold, through the operator API: without them a new workspace would wait forever.
  if (config.BILLING_HOLD_NEW_WORKSPACES && !(config.BILLING_URL && config.OPERATOR_API_TOKEN)) {
    throw new ConfigError([
      "BILLING_HOLD_NEW_WORKSPACES=true needs BILLING_URL, BILLING_LINK_SECRET and OPERATOR_API_TOKEN",
    ]);
  }
  // With no slot left over, no agent run would ever start.
  if (config.OUTBOX_QUICK_SLOTS >= config.OUTBOX_MAX_IN_FLIGHT) {
    throw new ConfigError(["OUTBOX_QUICK_SLOTS must be below OUTBOX_MAX_IN_FLIGHT: agents' runs need the slots left"]);
  }
  if (
    config.OUTBOX_MAX_IN_FLIGHT_CEILING !== undefined &&
    config.OUTBOX_MAX_IN_FLIGHT_CEILING < config.OUTBOX_MAX_IN_FLIGHT
  ) {
    throw new ConfigError([
      "OUTBOX_MAX_IN_FLIGHT_CEILING can't be below OUTBOX_MAX_IN_FLIGHT, where the job slots start",
    ]);
  }
  // A worker shares the server's database; the built-in one belongs to one process.
  if (config.SERVER_ROLE === "worker" && config.DATABASE_URL.startsWith("pglite:")) {
    throw new ConfigError([
      "SERVER_ROLE=worker needs a PostgreSQL DATABASE_URL: the built-in database serves one process",
    ]);
  }
  // Half a pair means the bot check was meant to be on: it never runs quietly off.
  if (Boolean(config.TURNSTILE_SITE_KEY) !== Boolean(config.TURNSTILE_SECRET_KEY)) {
    throw new ConfigError(["TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY go together: set both, or neither"]);
  }
  // A key pair or nothing (ADR 0071): half a pair can't sign.
  if (Boolean(config.WEB_PUSH_VAPID_PUBLIC_KEY) !== Boolean(config.WEB_PUSH_VAPID_PRIVATE_KEY)) {
    throw new ConfigError([
      "WEB_PUSH_VAPID_PUBLIC_KEY and WEB_PUSH_VAPID_PRIVATE_KEY go together: set both or neither",
    ]);
  }
  // Halves of two pairs would get every push refused, with nothing at boot to say why.
  if (
    config.WEB_PUSH_VAPID_PUBLIC_KEY &&
    config.WEB_PUSH_VAPID_PRIVATE_KEY &&
    !vapidPairMatches(config.WEB_PUSH_VAPID_PUBLIC_KEY, config.WEB_PUSH_VAPID_PRIVATE_KEY)
  ) {
    throw new ConfigError(["WEB_PUSH_VAPID_PUBLIC_KEY isn't the public half of WEB_PUSH_VAPID_PRIVATE_KEY"]);
  }
  const site = new URL(config.PUBLIC_URL);
  if (OFFICIAL_HOSTS.has(site.hostname)) {
    config.TERMS_URL ??= `${site.origin}/terms`;
    config.PRIVACY_URL ??= `${site.origin}/privacy`;
    config.EMAIL_FROM ??= "agentes.chat <ping@agentes.chat>";
  }
  return config;
}

/**
 * Product analytics as this server runs it (`ANALYTICS_*`): the collector's address, its key (this server's alone,
 * never sent to an app), the names and domain of the web tracker's cookies, and the web app's extra script. Null: none.
 */
export function productAnalyticsOf(
  config: Pick<
    Config,
    | "ANALYTICS_API_URL"
    | "ANALYTICS_API_KEY"
    | "ANALYTICS_COOKIE_PREFIX"
    | "ANALYTICS_COOKIE_DOMAIN"
    | "ANALYTICS_WEB_SCRIPT_URL"
  >,
): ProductAnalyticsSetup | null {
  if (!config.ANALYTICS_API_URL) return null;
  return {
    url: config.ANALYTICS_API_URL,
    key: config.ANALYTICS_API_KEY ?? null,
    cookiePrefix: config.ANALYTICS_COOKIE_PREFIX,
    cookieDomain: config.ANALYTICS_COOKIE_DOMAIN ?? null,
    webScriptUrl: config.ANALYTICS_WEB_SCRIPT_URL ?? null,
  };
}

/** Agents' own email addresses as this server runs them (`AGENT_MAIL_*`, ADR 0333); null: none. */
export function agentMailOf(
  config: Pick<
    Config,
    | "AGENT_MAIL_API_KEY"
    | "AGENT_MAIL_API_URL"
    | "AGENT_MAIL_WEBHOOK_SECRET"
    | "AGENT_MAIL_DOMAIN"
    | "AGENT_MAIL_ONLY_ORGS"
    | "AGENT_MAIL_NEW_ADDRESSES"
    | "AGENT_MAIL_OWN_DOMAIN_ORGS"
  >,
) {
  const { AGENT_MAIL_API_KEY, AGENT_MAIL_API_URL, AGENT_MAIL_WEBHOOK_SECRET, AGENT_MAIL_DOMAIN } = config;
  if (!AGENT_MAIL_API_KEY || !AGENT_MAIL_API_URL || !AGENT_MAIL_WEBHOOK_SECRET || !AGENT_MAIL_DOMAIN) return null;
  const ownDomainOrgs = config.AGENT_MAIL_OWN_DOMAIN_ORGS;
  return {
    apiKey: AGENT_MAIL_API_KEY,
    baseUrl: AGENT_MAIL_API_URL,
    webhookSecret: AGENT_MAIL_WEBHOOK_SECRET,
    domain: AGENT_MAIL_DOMAIN,
    /** The only workspaces that have it; null: every one. */
    onlyOrgs: config.AGENT_MAIL_ONLY_ORGS ?? null,
    /** Agents get an address by themselves. */
    newAddresses: config.AGENT_MAIL_NEW_ADDRESSES === "on",
    /** The workspaces that may have a domain of their own; null: every one. */
    ownDomainOrgs: ownDomainOrgs.includes("*") ? null : ownDomainOrgs,
  };
}

const ANALYTICS_SETTINGS = [
  "ANALYTICS_API_URL",
  "ANALYTICS_API_KEY",
  "ANALYTICS_COOKIE_PREFIX",
  "ANALYTICS_COOKIE_DOMAIN",
  "ANALYTICS_WEB_SCRIPT_URL",
] as const;

/**
 * The `ANALYTICS_*` set in `env` that this server leaves unused: not valid (the schema reads them as unset), or with
 * no collector (`ANALYTICS_API_URL`). Product analytics is optional, so none of them stops the server: it warns.
 */
export function unusedAnalyticsSettings(
  env: Record<string, string | undefined>,
  config: Pick<Config, (typeof ANALYTICS_SETTINGS)[number]>,
): string[] {
  return ANALYTICS_SETTINGS.filter((name) => env[name] && (!config.ANALYTICS_API_URL || config[name] !== env[name]));
}

export interface ProductAnalyticsSetup {
  url: string;
  key: string | null;
  cookiePrefix: string;
  cookieDomain: string | null;
  /** `ANALYTICS_WEB_SCRIPT_URL`. */
  webScriptUrl: string | null;
}

/** The support chat (`SUPPORT_CHAT_*`): its origin and tokens, or null unless all three are set. */
export function supportChatOf(
  config: Pick<Config, "SUPPORT_CHAT_URL" | "SUPPORT_CHAT_WEBSITE_TOKEN" | "SUPPORT_CHAT_HMAC_TOKEN">,
) {
  const {
    SUPPORT_CHAT_URL: url,
    SUPPORT_CHAT_WEBSITE_TOKEN: websiteToken,
    SUPPORT_CHAT_HMAC_TOKEN: hmacToken,
  } = config;
  return url && websiteToken && hmacToken ? { url: new URL(url).origin, websiteToken, hmacToken } : null;
}

/**
 * How this server's emails tell people where to get help: its support chat, a reply when replies reach someone
 * (`EMAIL_REPLY_TO`), else `SUPPORT_EMAIL`.
 */
export const emailHelpOf = (
  config: Pick<
    Config,
    "SUPPORT_CHAT_URL" | "SUPPORT_CHAT_WEBSITE_TOKEN" | "SUPPORT_CHAT_HMAC_TOKEN" | "EMAIL_REPLY_TO" | "SUPPORT_EMAIL"
  >,
) => ({
  chat: supportChatOf(config) !== null,
  replies: Boolean(config.EMAIL_REPLY_TO),
  email: config.SUPPORT_EMAIL ?? null,
});

/** What signs the link to the referral service (ADR 0192): its own secret, else the billing link's. */
export const referralsLinkSecret = (config: Pick<Config, "REFERRALS_LINK_SECRET" | "BILLING_LINK_SECRET">) =>
  config.REFERRALS_LINK_SECRET ?? config.BILLING_LINK_SECRET;

/** Returns a copy of the config safe to log: secret values are masked. */
export function redactConfig(config: Config): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(config).map(([key, value]) => {
      const def = envVars[key as keyof typeof envVars] as { secret?: boolean };
      return [key, def.secret ? "********" : value];
    }),
  );
}

/** Settings a problem report gives by value: modes, never anything a person typed. */
const REPORTED_VALUES = new Set(["TELEMETRY", "INSTALL_MODE", "NODE_ENV", "LOG_LEVEL", "MACHINE_PROVISIONING"]);

/**
 * Which settings differ from their defaults, for a problem report: `config.<NAME>: "set"`, never the value (a few
 * modes excepted), and `config.publicUrl` as `https`, `http` or `loopback`, never the host.
 */
export function configFacts(config: Config): Record<string, string> {
  const facts: Record<string, string> = {};
  for (const [key, def] of Object.entries(envVars)) {
    if (key === "PUBLIC_URL") continue;
    const value = (config as Record<string, unknown>)[key];
    const fallback = (def.schema as z.ZodType).safeParse(undefined);
    const isDefault = fallback.success
      ? JSON.stringify(fallback.data) === JSON.stringify(value)
      : value === undefined || value === "";
    if (isDefault) continue;
    facts[`config.${key}`] = REPORTED_VALUES.has(key) && typeof value === "string" ? value : "set";
  }
  const url = new URL(config.PUBLIC_URL);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  facts["config.publicUrl"] = loopback ? "loopback" : url.protocol === "https:" ? "https" : "http";
  return facts;
}

/** The largest file people and agents may add, in bytes (`MAX_FILE_MB`, ADR 0328). */
export function maxFileBytes(
  config: Pick<
    Config,
    "MAX_FILE_MB" | "FILES_DIR" | "S3_ENDPOINT" | "S3_BUCKET" | "S3_ACCESS_KEY_ID" | "S3_SECRET_ACCESS_KEY"
  >,
): number {
  const bucket = config.S3_ENDPOINT && config.S3_BUCKET && config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY;
  // In Postgres a file weighs on every backup and on the database's own disk.
  const mb = config.MAX_FILE_MB ?? (bucket || config.FILES_DIR ? 10 * 1024 : 1024);
  return mb * 1024 * 1024;
}

/**
 * Config for tests: fixed secret, no real database. Never use outside tests.
 * Lets `bun test` run with no `.env` present.
 */
export function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://unused/test",
    AGENTES_SECRET: "test-secret-".padEnd(48, "x"),
    PUBLIC_URL: "http://localhost:3000",
    ...overrides,
  });
}
