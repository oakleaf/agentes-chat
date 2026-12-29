import type { AgentMail } from "./agent-mail";
import type { BlobStore } from "./blob";
import type { CaptchaSolver } from "./captcha";
import type { CaptchaSolverRegistry } from "./captcha-config";
import type { DatabaseDriver } from "./database";
import type { EmailSender } from "./email";
import type { GifProvider } from "./gifs";
import type { HumanCheck } from "./human-check";
import type { KeyWrapper, PlatformCredentials } from "./keys";
import type { MailAdapters } from "./mail";
import type { Presence } from "./presence";
import type { ProductAnalyticsSender } from "./product-analytics";
import type { PubSub } from "./pubsub";
import type { PushSender } from "./push";
import type { RateLimiter } from "./rate-limiter";
import type { SearchIndexResolver } from "./search";
import type { VaultSources } from "./vault/source";
import type { VoiceService } from "./voice-service";
import type { WebPushSender } from "./web-push";

export * from "./agent-mail";
export * from "./agent-mail-fake";
export * from "./argument-limit";
export * from "./blob";
export * from "./blob-disk";
export * from "./blob-postgres";
export * from "./captcha";
export * from "./captcha-clients";
export * from "./captcha-config";
export * from "./captcha-http";
export * from "./command-policy";
export * from "./composio";
export { decodeBase64, parseAddressList } from "./composio-mail";
export * from "./database";
export * from "./domain-dns";
export * from "./email";
export * from "./error-reports";
export * from "./error-scrub";
export * from "./gifs";
export * from "./google-calendar";
export * from "./google-meet";
export * from "./google-token";
export { cleanOutside, decodeEntities, hasInvisible, htmlToText, replaceDisguised } from "./html-text";
export * from "./human-check";
export * from "./imap";
export { readEmailFile } from "./imap-parse";
export * from "./keys";
export * from "./machine-protocol";
export * from "./mail";
export * from "./mail-fake";
export * from "./mail-presets";
export * from "./outbound-url";
export * from "./presence";
export * from "./problem-report";
export * from "./product-analytics";
export * from "./pubsub";
export * from "./push";
export * from "./push-apns";
export * from "./push-fcm";
export * from "./push-relay";
export * from "./rate-limiter";
export * from "./read-capped";
export * from "./redact";
export * from "./s3";
export * from "./s3-fake";
export * from "./sandbox";
export * from "./search";
export * from "./secret-box";
export * from "./site-domain";
export * from "./speech";
export * from "./standard-webhooks";
export * from "./stopwords";
export { createBitwardenSource } from "./vault/bitwarden";
export { createOnePasswordSource } from "./vault/onepassword";
export * from "./vault/site";
export * from "./vault/source";
export * from "./voice-service";
export * from "./web-push";

/**
 * Infrastructure the core talks to through interfaces, so each edition can
 * plug its own implementation (ADR 0002). The server builds
 * core defaults, then applies each module's overrides in order.
 */
export interface Adapters {
  search: SearchIndexResolver;
  pubsub: PubSub;
  presence: Presence;
  rateLimiter: RateLimiter;
  keyWrapper: KeyWrapper;
  platformCredentials: PlatformCredentials;
  /** Transactional email (sent from the `email.send` outbox job). */
  email: EmailSender;
  /**
   * Platform file storage (our bucket, a folder on disk, or Postgres). Orgs with
   * their own bucket are resolved on top of it by the engine.
   */
  platformBlobs: BlobStore;
  /** Push to the phone app (`push.send` outbox job, ADR 0035); null/absent = no push. */
  push?: PushSender | null;
  /** Web Push to browsers (`push.send` outbox job, ADR 0071); null/absent = browsers get no push. */
  webPush?: WebPushSender | null;
  /** People's mailboxes for agents (ADR 0038); absent = no email connectors. */
  mail?: MailAdapters;
  /** Agents' own email addresses (`AGENT_MAIL_*`, ADR 0333); null/absent = agents have none. */
  agentMail?: AgentMail | null;
  /** People's Postgres databases for agents (ADR 0039); null/absent = no database connector. */
  databases?: DatabaseDriver | null;
  /** A bot check before public forms (ADR 0075): Turnstile when both of its keys are set; null/absent = none. */
  humanCheck?: HumanCheck | null;
  /**
   * GIF search (ADR 0091): GIPHY with `GIPHY_API_KEY`, or, on a server that isn't agentes.chat's own, the provider
   * that follows the installation's key (`createKeyedGifs`), whose `available()` says whether it has one now;
   * null/absent = no GIFs.
   */
  gifs?: GifProvider | null;
  /**
   * The Vault's external sources by kind (ADR 0144): 1Password and Bitwarden by default, a module's merged by kind.
   * The built-in source is the engine's own. null/absent = only built-in items.
   */
  vaultSources?: VaultSources | null;
  /**
   * Product analytics (`ANALYTICS_API_URL`, ADR 0274): the apps' events and the workspaces' own, from the
   * `product_analytics.track` outbox job; null/absent = none.
   */
  productAnalytics?: ProductAnalyticsSender | null;
  /** The voice service for calls (`VOICE_SERVICE_URL`, ADR 0298); null/absent = no calls. */
  voice?: VoiceService | null;
  /** Optional third-party CAPTCHA solver; null/absent = manual browser handoff only. */
  captcha?: CaptchaSolver | null;
  /** Provider routing and lifecycle for automatic browser verification; null/absent = manual handoff only. */
  captchaRegistry?: CaptchaSolverRegistry | null;
}
