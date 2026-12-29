import { existsSync } from "node:fs";
import { freemem, hostname, totalmem } from "node:os";
import { join, resolve } from "node:path";
import {
  type Adapters,
  backfillFoldedSearch,
  createAgentMail,
  createBitwardenSource,
  createCaptchaSolverRegistry,
  createComposioClient,
  createComposioMailConnector,
  createDiskBlobStore,
  createDomainDns,
  createErrorReporter,
  createGiphyGifs,
  createImapConnectionTester,
  createImapMailConnector,
  createImapPoller,
  createKeyedGifs,
  createLogEmailSender,
  createMemoryPresence,
  createMemoryPubSub,
  createMemoryRateLimiter,
  createMillionSendSender,
  createOnePasswordSource,
  createPhonePushSender,
  createPostgresBlobStore,
  createPostgresDatabaseDriver,
  createPostgresPresence,
  createPostgresPubSub,
  createPostgresRateLimiter,
  createPostgresSearchResolver,
  createProductAnalyticsSender,
  createRelayPushSender,
  createS3BlobStore,
  createSmtpEmailSender,
  createVoiceService,
  createWebPushSender,
  type EmailSender,
  type ErrorReporter,
  envPlatformCredentials,
  type GifProvider,
  type KeyWrapper,
  MAIL_PRESETS,
  type MailAdapters,
  postgresJsNotifier,
  type WebPushSender,
} from "@agenteschat/adapters";
import { createAwsApprovalChannel } from "@agenteschat/adapters/approval-channel";
import { createStsRoleTokens } from "@agenteschat/adapters/aws-role";
import {
  agentMailOf,
  type Config,
  ConfigError,
  composioAuthConfigs,
  loadConfig,
  productAnalyticsOf,
  redactConfig,
  unusedAnalyticsSettings,
} from "@agenteschat/config";
import {
  createDatabase,
  type Database,
  type DatabaseHandle,
  ensureMessagePartitions,
  eq,
  MigrationMismatchError,
  schema,
} from "@agenteschat/db";
import {
  APP_JOB_KINDS,
  adoptRestoredOperatorEvents,
  allowOutbound,
  allowsPrivateEndpoints,
  backfillMemoryTrust,
  composioUsageHook,
  createGifKey,
  createLocalKeyWrapper,
  createSiteIcons,
  defaultEmailFrom,
  drainLocalRuns,
  EMAIL_PICTURES,
  emailArtFor,
  enableAccountContacts,
  enableCaches,
  enableModelListing,
  enableOperatorEvents,
  enableProductEvents,
  enableSvgRasterizer,
  ensureRightHands,
  friendlyMachineNames,
  type GifKey,
  hasFontFiles,
  isAgentesCloud,
  isBlockedAddress,
  laneLimits,
  listHosts,
  loadManagedCaptchaPolicy,
  memoryBudget,
  meterComposio,
  moveIssueComments,
  noticeLendingComputers,
  type OutsideChannel,
  poolNeededFor,
  publicHostAddress,
  publicHttpsFetch,
  queueEmbeddingBackfill,
  recordOldForwards,
  relayCredentials,
  resolveHostDns,
  retireHostTokens,
  retireMillionSendMailboxes,
  STARTUP_RAMP_MS,
  SURFACE_PREFIX,
  serverLending,
  setAgentMailServer,
  setApprovalWording,
  setAwsRoleTokens,
  setFontsDir,
  setMessageLinkBase,
  setPlacesUrl,
  setRestrictionNotices,
  setServerLending,
  setServerStartedAt,
  setSurfaces,
  setWakeAtRunStart,
  setWorkspaceComputers,
  shareCacheInvalidations,
  shareCallAgents,
  surfaceRoomFiles,
  surfacesFromConfig,
  vapidKeys,
  vapidSubject,
  widenDmHowTos,
} from "@agenteschat/engine";
import { type AgentesModule, type Edition, type ModuleContext, resolveAdapters } from "@agenteschat/modules";
import {
  createModelProviders,
  embeddingFallbackRefusal,
  enableModelFeeds,
  enableOpenRouterModels,
} from "@agenteschat/providers";
import { DRIVE_FILE_BYTES } from "@agenteschat/tokens/files";
import { createApp } from "./app";
import { approvalWording } from "./approval-words";
import { createAuth } from "./auth";
import { clientVitals } from "./client-vitals";
import { buildEngine } from "./engine";
import { watchEventLoopLag } from "./event-loop-lag";
import { startFreezeWatch } from "./freeze-watch";
import { trustPeer } from "./http/client-ip";
import { isContentHost } from "./http/content-host";
import { checkHumanCheckAtBoot, createHumanCheck } from "./http/human-check";
import { loopbackCookies, withLoopbackCookies } from "./http/loopback-cookies";
import { nativeHostGuard } from "./http/native-hosts";
import { watchLoad } from "./load-shed";
import { createLogger, type Logger } from "./logger";
import { OPERATOR_API_PREFIX, serveOperatorApi } from "./operator/app";
import { watchPool } from "./pool-watch";
import { watchProcessHealth } from "./process-health";
import { apnsKeyGaps, directPushSenders, phonePushMode, relayServeSender } from "./push-senders";
import { createLiveSockets } from "./realtime/live";
import { createMachineSockets } from "./realtime/machines";
import { createStreamSockets } from "./realtime/streams";
import { createRealtime, type SocketData } from "./realtime/ws";
import { takeRouteTimes } from "./route-times";
import type { AppDeps } from "./routes/app/context";
import { workerHealth } from "./routes/health";
import { reportRunProfile } from "./run-reports";
import { startTelemetry } from "./telemetry";
import { releaseOf, version } from "./version";
import { type BootTask, startWorkers } from "./workers";

/** On SIGTERM, how long runs in progress get to finish before they are handed to the next instance. */
const RUN_DRAIN_MS = 20_000;
/** The same in the desktop app: no other instance serves meanwhile, and the person waits for the app to reopen. */
const DESKTOP_RUN_DRAIN_MS = 2_000;
/** How long the other jobs running here get at least (as long as the runs take, if longer) before they go back. */
const JOB_DRAIN_MS = 5_000;

/** How long the `agentes` tool calls of computers' tasks still running here get at least to store their answers. */
const MCP_DRAIN_MS = 5_000;

/** With links handed over (`SHUTDOWN_HANDOVER_MS`), how long a proxy's health check, one a second, gets to see the 503. */
const PROXY_NOTICE_MS = 2_000;

/** How long error reports still on their way get before the process exits. */
const EXIT_FLUSH_MS = 2_000;

export interface StartOptions {
  edition: Edition;
  modules?: AgentesModule[];
  /**
   * Native mode (`http/native-hosts.ts`, ADR 0265 §5): answer only requests addressed to this server's own names
   * (`127.0.0.1:<PORT>`, `localhost:<PORT>` and `PUBLIC_URL`'s host), with a 421 for any other: it listens on
   * loopback, where a web page that points a name of its own at 127.0.0.1 (DNS rebinding) would otherwise reach it.
   * `127.0.0.1:<PORT>` is served as its own origin, its sign-in cookies named per port (`http/loopback-cookies.ts`).
   * The one exemption: `GET`/`HEAD` `/api/native/here-id`, this process's id for any Host, so the app can check that
   * an address of the person's own leads here before it becomes `PUBLIC_URL` (ADR 0265 §4).
   */
  ownHostsOnly?: boolean;
}

/**
 * The engine's process-wide switches this config sets, every one of them here: `startServer` sets them at boot, and a
 * test that boots like a given setup (the Cloud) sets them the same way.
 */
export function applyBootSwitches(config: Config) {
  // On agentes.chat Cloud a restriction names its kind and how to contest it, elsewhere it reads as before.
  setRestrictionNotices(config.PUBLIC_URL);
  setPlacesUrl(config.PUBLIC_URL, isAgentesCloud(config.PUBLIC_URL));
  // The links to messages that agents write and their tools return.
  setMessageLinkBase(config.PUBLIC_URL);
  // The operator API's events feed records only while that API is on (ADR 0056).
  enableOperatorEvents(Boolean(config.OPERATOR_API_TOKEN));
  setSurfaces(surfacesFromConfig(config).map((s) => s.surface));
  // What the server itself says of an approval (a push, an outside chat surface) reads as the apps' cards do.
  setApprovalWording(approvalWording);
  // Where each workspace gets its own computer, the computers people bring are targets, never agents' homes.
  setWorkspaceComputers(config.MACHINE_PROVISIONING === "external");
  setWakeAtRunStart(config.WAKE_AT_RUN_START);
}

/**
 * Boots an agentes.chat server: config → database → migrations → adapters
 * (core defaults, then module overrides) → HTTP + WebSocket → workers.
 * Shared by the self-hosted entrypoint (`src/main.ts`) and any entrypoint
 * that adds public modules (ADR 0002); only `modules` differ.
 */
export async function startServer(options: StartOptions) {
  let config: ReturnType<typeof loadConfig>;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`${error.message}\n\nCopy .env.example to .env and fill in the required values.`);
      process.exit(1);
    }
    throw error;
  }

  const release = releaseOf(config);
  const errors = await createErrorReporter({
    dsn: config.SENTRY_DSN,
    environment: config.SENTRY_ENVIRONMENT,
    release,
    runtime: { name: "bun", version: Bun.version },
  });
  const log = createLogger(config.LOG_LEVEL, errors, config.LOG_FORMAT);
  try {
    const started = await boot(options, config, log, release, errors);
    // Once it serves: a boot's own long steps (migrations, the built-in database's start) aren't what it is for.
    startFreezeWatch(
      {
        logLevel: config.LOG_LEVEL,
        logFormat: config.LOG_FORMAT,
        ...(config.SENTRY_DSN
          ? { reports: { dsn: config.SENTRY_DSN, environment: config.SENTRY_ENVIRONMENT, release } }
          : {}),
      },
      log,
    );
    return started;
  } catch (error) {
    log.error("startup failed", { error, unhandled: true });
    await log.flush(EXIT_FLUSH_MS);
    throw error;
  }
}

/** Everything of the boot after the config, so `startServer` can report what fails in it. */
async function boot(
  { edition, modules = [], ownHostsOnly = false }: StartOptions,
  config: Config,
  log: Logger,
  release: string,
  errors: ErrorReporter,
) {
  log.info("starting agentes.chat", { version: release, edition, config: redactConfig(config) });
  log.info(
    "error reports",
    config.SENTRY_DSN
      ? { to: new URL(config.SENTRY_DSN).host, environment: config.SENTRY_ENVIRONMENT, release }
      : { reports: "off" },
  );
  if (
    config.NODE_ENV === "production" &&
    config.PUBLIC_URL === "http://localhost:3000" &&
    !config.EXTRA_TRUSTED_ORIGINS?.length
  ) {
    log.warn(
      "PUBLIC_URL is http://localhost:3000 (the default): only a browser on this machine, at exactly that address, can sign in and save. Set PUBLIC_URL to the address people open (e.g. https://chat.example.com): sign-in cookies, the browser origin allowed to make changes (CSRF) and the links in emails all come from it, so from any other address sign-in and saving fail with bad_origin.",
    );
  }

  const database = createDatabase({
    url: config.DATABASE_URL,
    poolMax: config.DATABASE_POOL_MAX,
    applicationName: `agentes:${config.SERVER_ROLE}:${hostname()}`,
    timeouts: {
      statementMs: config.DATABASE_STATEMENT_TIMEOUT_MS,
      lockMs: config.DATABASE_LOCK_TIMEOUT_MS,
      idleInTransactionMs: config.DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS,
    },
  });
  await prepareDatabase(database, log, config.RUN_MIGRATIONS_ON_BOOT);
  // Best effort: a replica that boots before the migrations ran (RUN_MIGRATIONS_ON_BOOT=false) still starts.
  await retireHostTokens(database.db, config.HOST_COMPUTER_TOKEN).then(
    (retired) =>
      retired > 0 && log.info("this server's computer: tokens of an earlier HOST_COMPUTER_TOKEN retired", { retired }),
    (error: unknown) => log.warn("couldn't check this server's computer's tokens", { error: String(error) }),
  );

  // Browser push's VAPID key is sealed with the installation's key wrappers, read once modules had their
  // say (`resolved`, ADR 0071).
  const localKeyWrapper = createLocalKeyWrapper(config.AGENTES_SECRET);
  let resolved: Adapters | null = null;
  // The push relay's credentials are sealed the same way (ADR 0152).
  const keyWrappers = () => [resolved?.keyWrapper ?? localKeyWrapper];
  // Pushes straight to Firebase and to Apple, and the push relay this server may run, share one sender each: one
  // access token, one connection to APNs (ADR 0152, ADR 0178).
  const direct = directPushSenders(config);
  const pushModes = {
    android: phonePushMode(config, direct.android),
    ios: phonePushMode(config, direct.ios),
  };
  // One relay sender for both platforms, so this installation registers there once.
  const relayed =
    pushModes.android === "relay" || pushModes.ios === "relay"
      ? createRelayPushSender({
          url: config.PUSH_RELAY_URL,
          credentials: relayCredentials(database.db, keyWrappers, config.PUSH_RELAY_URL),
          version: release,
        })
      : null;
  const phoneSender = (platform: "android" | "ios") =>
    pushModes[platform] === "direct" ? direct[platform] : pushModes[platform] === "relay" ? relayed : null;
  // The GIPHY key its owner may add in Settings (ADR 0091, amended 2026-10-31), made below once modules had their
  // say on the key wrappers; the GIF provider asks it on every call.
  let gifKey: GifKey | null = null;
  const agentMail = agentMailOf(config);
  const defaults: Adapters = {
    search: createPostgresSearchResolver(database.db),
    // PGlite (native mode) is one process: nothing to tell other replicas. A break in delivery stops every app's live
    // updates, so it is reported as an error (ADR 0104), and its end says how long it lasted (ADR 0010).
    pubsub: database.client
      ? await createPostgresPubSub(postgresJsNotifier(database.client, database.listenClient), {
          onTrouble: (kind, detail) => {
            if (kind === "resumed") log.warn("realtime events reach their subscribers again", { kind, ...detail });
            else
              log.error("realtime events stopped reaching their subscribers", {
                kind,
                ...detail,
                error: detail.error ?? kind,
              });
          },
        })
      : createMemoryPubSub(),
    // On Postgres, several processes may each hold some of the open apps and answer some of the requests: who is
    // online and how many tries a limit has left are counted where all of them read. The built-in database is one
    // process's.
    presence: database.client ? createPostgresPresence(database.db) : createMemoryPresence(),
    rateLimiter: database.client ? createPostgresRateLimiter(database.db) : createMemoryRateLimiter(),
    keyWrapper: localKeyWrapper,
    email: emailSender(config, log),
    platformCredentials: envPlatformCredentials({
      anthropic: { apiKey: config.PLATFORM_ANTHROPIC_API_KEY, workspaceId: config.PLATFORM_ANTHROPIC_WORKSPACE_ID },
      // Image generation's providers (ADR 0197), which serve their chat models to workspaces without a key too.
      openai: { apiKey: config.PLATFORM_OPENAI_API_KEY },
      gemini: { apiKey: config.PLATFORM_GEMINI_API_KEY },
      openrouter: { apiKey: config.PLATFORM_OPENROUTER_API_KEY },
    }),
    platformBlobs: platformBlobStore(config, database.db),
    // Phone app push (ADR 0035, ADR 0152, ADR 0178): only devices that registered get anything. Android straight
    // to Firebase and iPhones straight to Apple, or through the push relay (`PUSH_SENDER`).
    push: createPhonePushSender({ android: phoneSender("android"), ios: phoneSender("ios") }),
    // Browser push (ADR 0071): the installation's own VAPID pair, made on first use.
    webPush: webPushSender(config, database.db, keyWrappers, log),
    // Each Composio call counts for its workspace before it is made (ADR 0107 §7).
    mail: mailAdapters(
      config,
      database.db,
      meterComposio({ db: database.db, cap: config.COMPOSIO_CALLS_PER_MONTH, pubsub: () => resolved?.pubsub }),
    ),
    agentMail: agentMail && createAgentMail(agentMail),
    // People's Postgres databases for agents (ADR 0039): always on; every connection is checked and read-only.
    databases: createPostgresDatabaseDriver(),
    humanCheck: createHumanCheck(config, { log }),
    captchaRegistry: createCaptchaSolverRegistry({
      ninetileApiKey: config.NINETILE_API_KEY,
      capmonsterApiKey: config.CAPMONSTER_API_KEY,
      imagetyperzApiKey: config.IMAGETYPERZ_API_KEY,
      ...(config.CAPTCHA_SOLVER_URL && config.CAPTCHA_SOLVER_API_KEY
        ? {
            custom: {
              id: "managed",
              url: config.CAPTCHA_SOLVER_URL,
              apiKey: config.CAPTCHA_SOLVER_API_KEY,
              maxChargeNanoUsd: config.CAPTCHA_SOLVER_MAX_CHARGE_NANO_USD,
            },
          }
        : {}),
    }),
    // GIFs in chat (ADR 0091), only with a key: without one nothing reaches GIPHY and the app shows no GIFs.
    gifs: gifProvider(config, () => gifKey?.key() ?? null),
    // The Vault's external sources (ADR 0144): nothing reaches them until a person connects one. A self-hosted
    // Bitwarden's address is typed by a person, so its requests go only to public addresses, pinned at connect time.
    vaultSources: Object.fromEntries(
      [createOnePasswordSource(), createBitwardenSource({ fetch: publicHttpsFetch() })].map((source) => [
        source.kind,
        source,
      ]),
    ),
    // Product analytics' collector (ADR 0274): the apps' events and the workspaces' own, only with `ANALYTICS_API_URL`.
    productAnalytics: createProductAnalyticsSender(productAnalyticsOf(config)),
    // Calls with agents (ADR 0298), only with `VOICE_SERVICE_URL` and its token.
    voice: createVoiceService({ url: config.VOICE_SERVICE_URL, token: config.VOICE_SERVICE_TOKEN }),
  };
  // Product analytics is optional (ADR 0274 §5): a value it can't use is named here, never a refusal to start.
  const unusedAnalytics = unusedAnalyticsSettings(process.env, config);
  if (unusedAnalytics.length > 0) {
    log.warn("product analytics settings left unused: not valid, or without ANALYTICS_API_URL", {
      vars: unusedAnalytics,
    });
  }
  log.info("platform file storage", { kind: defaults.platformBlobs.kind });
  log.info("transactional email", { sender: defaults.email.id });
  log.info("mail for agents", {
    composio: Boolean(defaults.mail?.composio),
    imap: Boolean(defaults.mail?.imap),
    addresses: agentMail?.domain ?? "off",
  });
  log.info("browser push", defaults.webPush ? { webPush: "on", contact: vapidSubject(config) } : { webPush: "off" });
  log.info("phone push", pushModes);
  if (relayed) {
    // Said at every boot, so whoever runs the server knows what leaves it and how to stop it (ADR 0152).
    log.info(
      "Phone pushes go through the push relay: each one's phone token, title, text and ids pass through it, which keeps none of them. PUSH_SENDER=off turns them off; FIREBASE_SERVICE_ACCOUNT sends Android's straight to Firebase and APNS_KEY the iPhone's straight to Apple.",
      {
        relay: new URL(config.PUSH_RELAY_URL).host,
        platforms: (["android", "ios"] as const).filter((platform) => pushModes[platform] === "relay"),
      },
    );
  }
  const unsent = (["android", "ios"] as const).filter((platform) => pushModes[platform] === "off");
  if (config.PUSH_SENDER === "auto" && unsent.length > 0) {
    // This server is the push relay and holds no credentials for these: there is nowhere to send them (ADR 0178).
    log.info("phone push: none sent where this server, the push relay itself, has no credentials", {
      platforms: unsent,
      needs: unsent.map((platform) => (platform === "ios" ? "APNS_KEY" : "FIREBASE_SERVICE_ACCOUNT")),
    });
  }
  const apnsGaps = apnsKeyGaps(config);
  if (apnsGaps.length > 0) {
    log.warn("APNS_KEY, APNS_KEY_ID and APNS_TEAM_ID work only together: iPhones are not pushed straight to Apple", {
      missing: apnsGaps,
    });
  }
  if (config.PUSH_SENDER === "direct" && !direct.android) {
    log.warn("PUSH_SENDER=direct without FIREBASE_SERVICE_ACCOUNT: Android phones get no push");
  }
  if (config.PUSH_SENDER === "direct" && !direct.ios) {
    log.warn("PUSH_SENDER=direct without APNS_KEY, APNS_KEY_ID and APNS_TEAM_ID: iPhones get no push");
  }
  if (config.PUSH_RELAY_SERVE === "on") {
    const platforms = (["android", "ios"] as const).filter((platform) => direct[platform]);
    log.info("push relay", {
      serving: platforms.length > 0 ? "/api/push-relay/v1" : "nothing (no FIREBASE_SERVICE_ACCOUNT, no APNS_KEY)",
      platforms,
    });
  }
  const base = { config, db: database.db, edition, version: release };
  const endpointFetch = allowsPrivateEndpoints(config) ? fetch : publicHttpsFetch();
  const { adapters, modelProviders, overridden } = await resolveAdapters(
    modules,
    base,
    defaults,
    // A workspace's own model endpoint (ADR 0146): on agentes.chat Cloud every call connects only to public addresses.
    createModelProviders({
      endpointFetch,
      version: release,
      progressNotes: config.MODEL_PROGRESS_NOTES,
    }),
  );
  if (overridden.length > 0) log.info("adapters overridden by modules", { overridden });
  resolved = adapters;
  if (!isAgentesCloud(config.PUBLIC_URL)) {
    // Sealed with the installation's key wrappers, like the Jev key (ADR 0073), and read before anything serves.
    gifKey = createGifKey({
      db: database.db,
      keyWrapper: adapters.keyWrapper,
      keyWrappers: [adapters.keyWrapper],
      envKey: config.GIPHY_API_KEY,
    });
    await gifKey.ready();
  }
  log.info("GIFs in chat", { provider: adapters.gifs?.name ?? "off", available: adapters.gifs?.available() ?? false });
  try {
    await checkHumanCheckAtBoot(adapters.humanCheck, log);
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
  const ctx: ModuleContext = { ...base, adapters };

  // ADR 0237: people's computers lend their internet to this server's own computer and its reads of web pages, except
  // where a provisioner makes the workspaces' computers (the Cloud), which borrow alone.
  setServerLending(config.MACHINE_PROVISIONING !== "external");
  // The private hosts and ranges the operator named pass every guard for typed addresses (ADR 0210). agentes.chat
  // Cloud never lets a workspace reach a private network, whatever is set.
  const outboundLists = { hosts: config.OUTBOUND_ALLOW_HOSTS, cidrs: config.OUTBOUND_ALLOW_CIDRS };
  if (!isAgentesCloud(config.PUBLIC_URL)) allowOutbound(outboundLists);
  else if (outboundLists.hosts.length || outboundLists.cidrs.length)
    log.warn("OUTBOUND_ALLOW_HOSTS and OUTBOUND_ALLOW_CIDRS are ignored on agentes.chat Cloud");
  // Agents sign in by their own AWS role through this server's AWS identity (ADR 0271), only where the region is set.
  setAwsRoleTokens(config.AWS_ROLE_STS_REGION ? createStsRoleTokens(config.AWS_ROLE_STS_REGION) : null);
  // Per-process caches for agent/org/channel config, scopes, connections, credential rows (30 s TTL).
  enableCaches();
  setServerStartedAt();
  // A write in any process (the app, a worker) clears what every process cached of it.
  shareCacheInvalidations(adapters.pubsub);
  shareCallAgents(adapters.pubsub);
  // OpenRouter's public model list (ADR 0087): read only while a workspace has an OpenRouter key.
  enableOpenRouterModels(fetch);
  // Public model price lists (`MODEL_FEEDS`): a new model runs on the platform key once its prices agree.
  enableModelFeeds(config.MODEL_FEEDS === "on" ? fetch : null);
  // Each workspace key's own model list (openai, anthropic, gemini, deepseek, moonshot), read at most hourly per key.
  enableModelListing({ keyWrappers: () => [adapters.keyWrapper], fetch, endpointFetch });
  applyBootSwitches(config);
  const ownDomains = {
    orgs: agentMail?.ownDomainOrgs ?? [],
    appHost: new URL(config.PUBLIC_URL).hostname,
    dns: createDomainDns(isBlockedAddress),
  };
  setAgentMailServer(adapters.agentMail ?? null, agentMail?.onlyOrgs, ownDomains, agentMail?.newAddresses);
  enableAccountContacts(config.PUBLIC_URL, adapters.email);
  // Product analytics: queued only with a collector to send it to.
  enableProductEvents(Boolean(adapters.productAnalytics));
  if (config.OPERATOR_API_TOKEN) {
    // Before the API serves a page: a caller restarting after a restore must find these rows first.
    const adopted = await adoptRestoredOperatorEvents(database.db);
    if (adopted > 0) log.info("operator events from a restored dump moved to the front of the feed", { adopted });
  }
  const webDir = resolve(config.WEB_DIR);
  const emailArt = await emailArtFor(config.PUBLIC_URL, existsSync(webDir) ? webDir : undefined, config.EMAIL_ART);
  const because = {
    attach: "EMAIL_ART=attach",
    blocked: "PUBLIC_URL's host is private",
    unreachable: "PUBLIC_URL's host didn't resolve, until a restart",
  };
  const pictures = {
    from: emailArt.base ?? "attached to each message",
    ...(emailArt.attached && { because: because[emailArt.attached] }),
  };
  // A failed lookup attaches them for the whole run, though the host may well be public.
  if (emailArt.attached === "unreachable") log.warn("email pictures", pictures);
  else log.info("email pictures", pictures);
  // One missing picture leaves them all linked, even where they should go attached (`emailArtFor`).
  const missing = EMAIL_PICTURES.filter((f) => !existsSync(join(webDir, "email", f)));
  if (missing.length > 0) {
    log.warn("emails' pictures not found: they won't show", { dir: join(webDir, "email"), missing });
  }
  if (config.DRIVE_PUBLIC_URL)
    for (const { host } of await listHosts(database.db))
      if (isContentHost(config, new Request(`https://${host}/`)))
        log.warn("this registered host no longer opens: it is under DRIVE_PUBLIC_URL's address", { host });
  // Websites' icons (ADR 0278 §9): one memory for the routes, the messages and the daily look.
  const siteIcons = createSiteIcons({ db: database.db, log });
  await loadManagedCaptchaPolicy(database.db, config.CAPTCHA_BLOCKED_DOMAINS);
  const engine = buildEngine({
    siteIcons,
    db: database.db,
    config,
    adapters,
    modelProviders,
    onTiming: (name, ms, attrs) => log.info("latency", { metric: name, ms, ...attrs }),
    onRunProfile: (p) => {
      log.debug("run profile", { ...p });
      void reportRunProfile(
        errors,
        p,
        async (id) => (await engine.machineHub.status(id))?.protocol,
        async (runId) =>
          (
            await database.db
              .select({ cli: schema.agentRuns.cli })
              .from(schema.agentRuns)
              .where(eq(schema.agentRuns.id, runId))
          )[0]?.cli,
      ).catch(() => {});
    },
    emailArt,
    log,
    errors,
  });
  // The saved Jev key, before anything calls Jev (vision reads it synchronously); the saved GitHub App likewise.
  await engine.jevKey.ready();
  await engine.githubApp.ready();
  await engine.speech.ready();
  // Set up here before: the helper again, without waiting for it.
  void engine.speechLocal?.resume();
  log.info("voice messages", { engines: engine.speech.chain().map((e) => e.id) });
  const vectors = engine.embeddings;
  if (config.EMBEDDINGS_PROVIDER !== "none" && !vectors) {
    const missing = config.EMBEDDINGS_PROVIDER === "voyage" ? "VOYAGE_API_KEY" : "EMBEDDINGS_URL";
    log.warn("search goes on words alone", {
      because: `EMBEDDINGS_PROVIDER=${config.EMBEDDINGS_PROVIDER} needs ${missing}`,
    });
  }
  if (config.EMBEDDINGS_FALLBACK_URL && !vectors?.fallback) {
    log.warn("no second embeddings server", {
      because:
        (config.EMBEDDINGS_PROVIDER === "openai" &&
          embeddingFallbackRefusal(config.EMBEDDING_MODEL, config.EMBEDDINGS_FALLBACK_MODEL)) ||
        "EMBEDDINGS_FALLBACK_URL needs EMBEDDINGS_PROVIDER=openai and EMBEDDINGS_URL",
    });
  }
  // Off the boot path, in the process that does the database's sweeps (`BootTask`).
  const bootTasks: BootTask[] = [
    // MillionSend is called once per mailbox left from the withdrawn MillionSend-inbox path; a delete that failed goes again.
    {
      name: "millionsend-mailboxes",
      run: async () => {
        const r = await retireMillionSendMailboxes({ db: database.db, keyWrappers: engine.mail.keyWrappers });
        if (r.checked > 0)
          log.info("MillionSend mailboxes disconnected", { checked: r.checked, webhooksLeft: r.webhooksLeft });
      },
    },
    // Every workspace made before the right hand gets one (ADR 0137): one query once they all have it.
    {
      name: "right-hands",
      run: async () => {
        const made = await ensureRightHands(database.db);
        if (made > 0) log.info("right hands created", { made });
      },
    },
    // Untrusted memories saved from a person's own words are trusted again, and how-tos agents worked out between
    // themselves that name nobody reach their other work (ADR 0167).
    {
      name: "memory-trust",
      once: true,
      run: async () => {
        const r = await backfillMemoryTrust(database.db);
        if (Object.keys(r.changed).length > 0) log.info("memory trust re-derived", { ...r });
        const widened = await widenDmHowTos(database.db);
        if (widened > 0) log.info("how-tos out of agents' DMs", { widened });
      },
    },
    // What this model hasn't embedded yet gets its vectors, a reindex per workspace (ADR 0167); a failed one goes again.
    ...(vectors?.kinds
      ? [
          {
            name: "embeddings",
            run: async () => {
              const queued = await queueEmbeddingBackfill(database.db, {
                model: vectors.provider.model,
                kinds: vectors.kinds ?? [],
              });
              if (queued > 0)
                log.info("embeddings backfill queued", { workspaces: queued, model: vectors.provider.model });
            },
          },
        ]
      : []),
    // Tasks' comments from before their conversations move into them (ADR 0145).
    {
      name: "issue-comments",
      once: true,
      run: async () => {
        const moved = await moveIssueComments(database.db);
        if (moved > 0) log.info("task comments moved to conversations", { moved });
      },
    },
    // Files agents saved in rooms no person reads go to the person they worked for (ADR 0111).
    {
      name: "room-files",
      once: true,
      run: async () => {
        const moved = await surfaceRoomFiles(database.db);
        if (moved > 0) log.info("files moved out of agent rooms", { moved });
      },
    },
    // Where this server lends (ADR 0237), each lending computer's owner hears it once.
    ...(serverLending()
      ? [
          {
            name: "egress-share-notice-server",
            once: true,
            run: async () => {
              const told = await noticeLendingComputers(database.db);
              if (told > 0) log.info("lending computers' owners told", { told });
            },
          },
        ]
      : []),
    // Computers still called by their host name take their model and owner's name ("MacBook Pro do Tomás").
    {
      name: "friendly-machine-names",
      once: true,
      run: async () => {
        const renamed = await friendlyMachineNames(database.db, adapters.pubsub);
        if (renamed > 0) log.info("computers named after their model and owner", { renamed });
      },
    },
    // Messages forwarded before `message_forwards` follow the delete of their original too (ADR 0336). By then no
    // process from before it forwards any.
    {
      name: "message-forwards",
      once: true,
      run: async () => {
        const recorded = await recordOldForwards({
          db: database.db,
          pubsub: adapters.pubsub,
          artifacts: engine.artifacts,
        });
        if (recorded > 0) log.info("forwarded messages tied to their originals", { recorded });
      },
    },
    // Search's stored folded words for rows from before migration 0443, then the index they replace dropped. Last: on a
    // big database it takes a while. Numbered: databases that recorded an earlier one done still have the index.
    {
      name: "search-fold-tsv-3",
      once: true,
      run: async () => {
        const filled = await backfillFoldedSearch(database.db);
        if (filled > 0) log.info("search documents' folded words stored", { filled });
      },
    },
  ];
  // A worker (`SERVER_ROLE=worker`) runs jobs only: no app, API, sockets or usage report, its health check alone. Its
  // runs reach computers through the process that holds their socket (`machine_rpc`).
  const worker = config.SERVER_ROLE === "worker";
  const slots = { quick: config.OUTBOX_QUICK_SLOTS, long: config.OUTBOX_MAX_IN_FLIGHT - config.OUTBOX_QUICK_SLOTS };
  const memoryBytes = memoryBudget({
    limitBytes: process.constrainedMemory() || totalmem(),
    rssBytes: process.memoryUsage().rss,
    freeBytes: freemem(),
  });
  if (database.client && config.DATABASE_POOL_MAX < poolNeededFor(config.OUTBOX_MAX_IN_FLIGHT)) {
    log.warn("too few database connections for the job slots: jobs and requests will wait on each other", {
      DATABASE_POOL_MAX: config.DATABASE_POOL_MAX,
      OUTBOX_MAX_IN_FLIGHT: config.OUTBOX_MAX_IN_FLIGHT,
      needsAtLeast: poolNeededFor(config.OUTBOX_MAX_IN_FLIGHT),
    });
  }
  const outbox = {
    maxInFlight: config.OUTBOX_MAX_IN_FLIGHT,
    quickSlots: config.OUTBOX_QUICK_SLOTS,
    // The runs a restart left waiting start over a minute, the starting long slots in their first 10 seconds.
    startupRamp: { perSecond: Math.max(1, Math.ceil(slots.long / 10)), forMs: STARTUP_RAMP_MS },
    ...(config.OUTBOX_MAX_PER_WORKSPACE && { maxPerWorkspace: config.OUTBOX_MAX_PER_WORKSPACE }),
    ...(worker && { skipKinds: APP_JOB_KINDS }),
    // The built-in database is one process's, on one computer: its slots stay where they start.
    // Worked out once, from what the process holds at boot; `tune`'s memory room tracks what it holds later.
    ...(database.client && {
      limits: laneLimits(
        slots,
        { memoryBytes, rssBytes: process.memoryUsage().rss, dbConnections: config.DATABASE_POOL_MAX },
        config.OUTBOX_MAX_IN_FLIGHT_CEILING,
      ),
      memoryBytes,
    }),
  };
  log.info("job slots", { start: slots, upTo: outbox.limits ?? "fixed", memoryBytes, role: config.SERVER_ROLE });
  // The fonts live files use (ADR 0220): served, measured with and embedded; without them, system fonts.
  setFontsDir(config.FONTS_DIR ? resolve(config.FONTS_DIR) : null);
  if (config.FONTS_DIR && !hasFontFiles()) log.warn("fonts", { dir: config.FONTS_DIR, found: false });
  // SVG pictures drawn as PNGs for exports and models (ADR 0196 §8); without it they are left out of those.
  if (!(await enableSvgRasterizer())) log.warn("svg pictures", { drawn: false, because: "resvg didn't load" });
  // Other systems' approval channels (ADR 0273).
  const outsideChannels: OutsideChannel[] = (config.APPROVAL_CHANNELS ?? []).map(
    ({ name, org, channel, agent, people, ...aws }) => ({
      name,
      orgId: org,
      channelId: channel,
      agentId: agent,
      people,
      client: createAwsApprovalChannel(aws),
    }),
  );
  const workers = startWorkers({
    db: database.db,
    // By the signal a deploy sends: the same way out, with its drain and its hand-back.
    ...(worker && { startOver: () => void process.kill(process.pid, "SIGTERM") }),
    outsideChannels,
    handlers: engine.handlers,
    pubsub: adapters.pubsub,
    context: engine.context,
    artifacts: engine.artifacts,
    feedbackFiles: { db: database.db, blobs: adapters.platformBlobs },
    voice: engine.voice,
    calls: engine.calls,
    siteIcons,
    approvalDigest: { publicUrl: config.PUBLIC_URL, afterHours: config.APPROVAL_REMINDER_HOURS },
    mail: { deps: engine.mail, pollSeconds: config.MAIL_POLL_SECONDS },
    ...(adapters.agentMail && {
      agentMail: { webhookUrl: `${config.PUBLIC_URL.replace(/\/$/, "")}/api/webhooks/agent-mail` },
    }),
    connectors: engine.connectorDeps,
    wikiGitSync: {
      db: database.db,
      connectors: engine.connectorDeps,
      wiki: { db: database.db, pubsub: adapters.pubsub },
      github: { app: () => engine.githubApp.current(), http: engine.githubAccess.http },
    },
    github: {
      db: database.db,
      github: engine.githubAccess,
      publicUrl: config.PUBLIC_URL,
      connectors: engine.connectorDeps,
    },
    browserLive: engine.browserLive,
    desktops: engine.desktops,
    machines: engine.machineHub,
    cliReleases: config.CLI_RELEASES,
    plugins: {
      db: database.db,
      pubsub: adapters.pubsub,
      machines: engine.machineHub,
      vault: engine.vault,
      connectors: engine.connectorDeps,
      publicUrl: config.PUBLIC_URL,
    },
    ...(config.OPS_REPORT_EMAIL?.length
      ? { opsReport: { to: config.OPS_REPORT_EMAIL, publicUrl: config.PUBLIC_URL } }
      : {}),
    outbox,
    builtInDatabase: !database.client,
    role: config.SERVER_ROLE,
    bootTasks,
    errors,
    // The channels its push relay opened are its own sender's to close (ADR 0210 addendum of 2026-12-01).
    liveActivityChannels: { push: adapters.push, relay: relayServeSender(direct) },
    log,
  });
  const telemetry = worker ? null : startTelemetry({ db: database.db, config, log });

  const auth = createAuth({
    db: database.db,
    config,
    log,
    emailDelivers: adapters.email.delivers,
    rateLimiter: adapters.rateLimiter,
    humanCheck: adapters.humanCheck,
    pubsub: adapters.pubsub,
  });
  let stopping = false;
  const load = worker
    ? null
    : watchLoad({
        ping: database.ping,
        sockets: () => realtime.sockets(),
        limits: {
          eventLoopMs: config.LOAD_SHED_EVENT_LOOP_MS,
          dbWaitMs: config.LOAD_SHED_DB_WAIT_MS,
          sockets: config.LOAD_SHED_MAX_SOCKETS,
        },
        log,
      });
  const overloaded = () => load?.overloaded() ?? null;
  const services: AppDeps = {
    db: database.db,
    auth,
    config,
    adapters,
    wakeWorkers: workers.wakeAll,
    outsideChannels,
    extras: {
      siteIcons,
      embed: engine.gateway.embed,
      storage: engine.storage,
      artifacts: engine.artifacts,
      context: engine.context,
      sandbox: engine.sandbox,
      browserLive: engine.browserLive,
      streams: engine.streams,
      talker: engine.talker,
      router: engine.router,
      jevKey: engine.jevKey,
      gifKey: gifKey ?? undefined,
      githubApp: engine.githubApp,
      speech: engine.speech,
      speechLocal: engine.speechLocal,
      voice: engine.voice,
      calls: engine.calls,
      gitProxy: engine.gitProxy,
      pushRelaySender: relayServeSender(direct),
      live: engine.live,
      liveDeps: engine.liveDeps,
      images: engine.images,
    },
    log,
  };
  const app = createApp({
    edition,
    version,
    modules,
    draining: () => stopping,
    overloaded,
    // One a connection: the pool stays busy, and a write, a computer's link or a job waits for a query or two at most.
    readsAtOnce: database.client ? config.DATABASE_POOL_MAX : undefined,
    moduleContext: ctx,
    services,
    log,
    pingDatabase: database.ping,
    webDir: existsSync(webDir) ? webDir : undefined,
  });
  if (!worker && !existsSync(webDir)) log.warn("web app not found; serving API only", { webDir });

  // Live files' sockets (ADR 0196 §3): one per open spreadsheet, presentation or canvas.
  const liveSockets = createLiveSockets({
    db: database.db,
    auth,
    config,
    pubsub: adapters.pubsub,
    rateLimiter: adapters.rateLimiter,
    docs: engine.live,
    artifacts: engine.artifacts,
    log,
  });
  const realtime = createRealtime({
    db: database.db,
    auth,
    config,
    log,
    ...adapters,
    machines: createMachineSockets(engine.machineHub),
    browserLive: engine.browserLive,
    overloaded,
    streams: createStreamSockets({ db: database.db, auth, config, broker: engine.streams }),
    live: liveSockets,
    onTyping: engine.warmWhileTyping,
    onIntent: engine.noteWakeIntent,
  });
  // Native mode (ADR 0265 §5): its own names only, the loopback origin served as itself, and that origin's sign-in
  // cookies named per port, for WebSocket upgrades and data sockets too.
  const addresses = { port: config.PORT, publicUrl: config.PUBLIC_URL };
  const ownHostAnswer = ownHostsOnly
    ? nativeHostGuard({ ...addresses, contentHost: (req) => isContentHost(config, req) })
    : () => null;
  const serveApp = (req: Request, srv: Bun.Server<SocketData>) => realtime.fetch(req, srv, (r) => app.fetch(r));
  const serveHere = ownHostsOnly ? withLoopbackCookies(loopbackCookies(addresses), serveApp) : serveApp;
  // A worker answers its health check alone: the image's check reads it, and a deploy waits for it.
  const server = worker
    ? Bun.serve({
        hostname: config.HOST,
        port: config.PORT,
        fetch: workerHealth({
          version,
          edition,
          modules: modules.map((m) => m.name),
          pingDatabase: database.ping,
          draining: () => stopping,
        }),
      })
    : Bun.serve<SocketData>({
        hostname: config.HOST,
        port: config.PORT,
        // Bun's default (10 s) cuts a request still waiting on its answer: opening a site in an agent's
        // browser waits for the page, and a closed browser starts first (up to 90 s on the computer).
        idleTimeout: 120,
        // The largest file plus framing. Each route still applies its own narrower limit.
        maxRequestBodySize: DRIVE_FILE_BYTES + 1024 * 1024,
        fetch: (req, srv) => {
          trustPeer(req.headers, srv.requestIP(req)?.address, config.TRUSTED_PROXIES);
          return ownHostAnswer(req) ?? serveHere(req, srv);
        },
        websocket: realtime.websocket,
        // What the HTTP app doesn't answer itself: a WebSocket upgrade that failed before the socket opened.
        error(error) {
          log.error("request failed", { error, stack: error.stack });
          return new Response("Something went wrong on our side\n", { status: 500 });
        },
      });
  log.info(worker ? "running jobs only, answering /api/health alone (SERVER_ROLE=worker)" : "listening", {
    url: `http://${config.HOST}:${config.PORT}`,
  });
  const eventLoopLag = watchEventLoopLag(log);
  // The built-in database has no pool to get stuck.
  const poolWatch = database.client
    ? watchPool({
        ping: database.ping,
        probe: database.probe,
        log,
        exit: () => void log.flush(EXIT_FLUSH_MS).finally(() => process.exit(1)),
      })
    : null;
  const processHealth = watchProcessHealth({
    db: database.db,
    log,
    role: config.SERVER_ROLE,
    version: release,
    eventLoopLag,
    clientVitals: () => {
      // The apps' starts, step by step and by build, in the log: what two builds of an app did at start, side by side.
      for (const line of clientVitals.takeStartups()) log.info("client startups", { ...line });
      return clientVitals.take();
    },
    heapSnapshotMb: config.HEAP_SNAPSHOT_MB,
    heapSnapshotDir: config.HEAP_SNAPSHOT_DIR,
    ...(worker ? {} : { routeTimes: takeRouteTimes }),
    machineHellosBusy: () => engine.machineHub.takeBusyHellos(),
  });
  const operator = worker
    ? null
    : serveOperatorApi({
        db: database.db,
        config,
        version: release,
        log,
        pubsub: adapters.pubsub,
        blobs: adapters.platformBlobs,
        hub: engine.machineHub,
        emails: adapters.email.delivers,
        humanCheck: adapters.humanCheck,
        eventLoopLag,
        rateLimiter: adapters.rateLimiter,
        sessions: engine.sessions,
        surface: services,
        calls: engine.calls,
        jev: engine.jevKey,
      });
  if (operator && config.OPERATOR_API_TOKEN) {
    log.info("operator API listening", { url: `http://${config.HOST}:${operator.port}${OPERATOR_API_PREFIX}` });
  }
  if (operator && surfacesFromConfig(config).length > 0) {
    log.info("chat surface bridge listening", { url: `http://${config.HOST}:${operator.port}${SURFACE_PREFIX}` });
  }
  if (engine.sessions) log.info("session screening on: screens are read while people are in control (ADR 0076)");

  for (const module of modules) await module.onStart?.(ctx);

  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info("shutting down", { signal });
    // No new jobs, from now on: one started during the delay below would be cut by the drain.
    workers.stop();
    // The lists are the process's: a server started after this one sets its own.
    allowOutbound();
    setServerLending(false);
    // `/api/health` answers 503 from now on: the proxy's health check takes this instance out before it stops
    // listening, and holds new requests for the next one instead of failing them.
    const handOverMs = worker ? 0 : config.SHUTDOWN_HANDOVER_MS;
    const delayMs = Math.max(config.SHUTDOWN_DELAY_MS, handOverMs > 0 ? PROXY_NOTICE_MS : 0);
    engine.machineHub.askNoMoreLinks();
    if (delayMs > 0) await Bun.sleep(delayMs);
    // HTTP stops taking requests (the new deploy serves them). Not awaited: the
    // promise resolves only once every socket is closed, and browser tabs never close theirs.
    telemetry?.stop();
    load?.stop();
    poolWatch?.stop();
    processHealth.stop();
    void server?.stop();
    void operator?.stop();
    const drainMs =
      config.SHUTDOWN_RUN_DRAIN_MS ?? (config.INSTALL_MODE === "desktop" ? DESKTOP_RUN_DRAIN_MS : RUN_DRAIN_MS);
    // One by one, so no computer is away for more than its own dial. The runs go on meanwhile, so this comes out of
    // their time to finish below. People's apps go one by one too, over all of that time: each reads what is on its
    // screen again, and all of them at once would fill the next process's database pool.
    const handingFrom = Date.now();
    const appsGone = handOverMs > 0 ? realtime.leaveOneByOne(drainMs) : undefined;
    if (handOverMs > 0) {
      await engine.machineHub.handOverLinks(handOverMs);
      realtime.closeWatching();
    }
    const handedMs = Date.now() - handingFrom;
    // Runners reconnect to the next instance, and people's desktops and terminals open again there.
    await engine.machineHub.stop();
    engine.streams.stop();
    // People's live files open again on the next instance; what their apps sent that isn't stored yet goes again from
    // their state vectors there. The documents stay here for the agents' tools in the runs still finishing.
    liveSockets.stop();
    // Runs in progress get up to 20 s to finish (`SHUTDOWN_RUN_DRAIN_MS`); the rest are checkpointed and resume on the next instance. The other
    // jobs running here get as long, 5 s at least, then go back to the queue, due at once, instead of waiting out
    // their lease. A task's call cut by the stop is sent again to the next instance, which answers it from what is
    // stored: the calls still running here get as long too, 5 s at least, to store their answers. The runs that just let
    // go get up to 2 s more for their jobs to be written back (`HAND_BACK_MS`). All at once, so the whole stop fits the
    // container's stop grace (40 s in docker-compose.yml).
    const runs = drainLocalRuns(Math.max(0, drainMs - handedMs));
    const [interrupted, handed] = await Promise.all([
      runs,
      workers.drain(Promise.all([runs, Bun.sleep(JOB_DRAIN_MS)])).catch((error: unknown) => {
        log.warn("couldn't hand this instance's jobs back: they come back when their lease ends", {
          error: String(error),
        });
        return 0;
      }),
      engine.machineHub.drain(MCP_DRAIN_MS),
      appsGone,
    ]);
    if (interrupted.length > 0) log.info("runs handed back for the next instance", { runs: interrupted });
    if (handed > 0) log.info("jobs handed back for the next instance", { jobs: handed });
    // What live files hold that isn't stored yet is stored, now that no run here changes them (ADR 0196 §4).
    await engine.live.stop().catch((error: unknown) => log.warn("live files' last changes failed", { error }));
    // Browser tabs, left open so they saw those runs finish, reconnect to the next instance.
    // Their close frames get a moment to leave before the forced stop cuts the sockets.
    if (realtime.closeForRestart() > 0) await Bun.sleep(100);
    await server?.stop(true);
    for (const module of modules) await module.onStop?.();
    await adapters.pubsub.close?.();
    await database.close();
    await log.flush(EXIT_FLUSH_MS);
    process.exit(0);
  };
  const stop = (signal: string) =>
    void shutdown(signal).catch(async (error: unknown) => {
      log.error("shutdown failed", { error });
      await log.flush(EXIT_FLUSH_MS);
      process.exit(1);
    });
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));
  // Once it serves, a stray rejection or exception (a database blip under a callback nobody awaits) is logged
  // instead of ending the process with every run in progress. Not before: a failed boot must still exit, and a
  // rejected top-level `await startServer()` would come here and leave the process hanging.
  process.on("unhandledRejection", (reason) =>
    log.error("unhandled rejection", { error: reason, stack: (reason as Error | null)?.stack, unhandled: true }),
  );
  process.on("uncaughtException", (error) =>
    log.error("uncaught exception", { error, stack: error.stack, unhandled: true }),
  );

  return { server, config };
}

/**
 * The exit code when the database's migrations don't match this build (another build, or another app on the same
 * data folder, migrated it): the desktop app reads it to offer a new folder instead of starting again.
 */
export const MIGRATION_MISMATCH_EXIT = 6;

/**
 * The database steps of boot, shared with `main.ts migrate`: pending
 * migrations (unless `migrate` is false), then the upcoming `messages`
 * partitions. Exits `MIGRATION_MISMATCH_EXIT` when the database's migrations don't match this build.
 */
export async function prepareDatabase(database: DatabaseHandle, log: Logger, migrate = true) {
  if (migrate) {
    log.info("applying database migrations");
    try {
      await database.migrate();
    } catch (error) {
      if (error instanceof MigrationMismatchError) {
        // Never re-run or skip a changed migration against a real database.
        log.error("refusing to migrate: the database's migrations don't match this build", {
          reason: error.message,
          error,
        });
        await log.flush(EXIT_FLUSH_MS);
        process.exit(MIGRATION_MISMATCH_EXIT);
      }
      throw error;
    }
  }
  await ensureMessagePartitions(database.db);
}

/** MillionSend (or another Resend-compatible API) when keyed, else SMTP when `SMTP_URL` is set, else only the log. */
function emailSender(config: Config, log: Logger): EmailSender {
  const from = config.EMAIL_FROM ?? defaultEmailFrom(config.PUBLIC_URL);
  const replyTo = config.EMAIL_REPLY_TO;
  if (config.MILLIONSEND_API_KEY) {
    return createMillionSendSender({
      apiKey: config.MILLIONSEND_API_KEY,
      baseURL: config.MILLIONSEND_API_URL,
      from,
      replyTo,
    });
  }
  if (config.SMTP_URL) return createSmtpEmailSender({ url: config.SMTP_URL, from, replyTo });
  return createLogEmailSender((line, data) => log.info(line, data));
}

/** Our bucket (S3_*) when configured, else a folder on this server (FILES_DIR), else Postgres. */
function platformBlobStore(config: Config, db: Database) {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = config;
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
    return config.FILES_DIR ? createDiskBlobStore(config.FILES_DIR) : createPostgresBlobStore(db);
  }
  return createS3BlobStore(
    {
      endpoint: S3_ENDPOINT,
      region: config.S3_REGION,
      bucket: S3_BUCKET,
      accessKeyId: S3_ACCESS_KEY_ID,
      secretAccessKey: S3_SECRET_ACCESS_KEY,
      pathStyle: config.S3_PATH_STYLE,
    },
    { presign: config.S3_PRESIGNED_URLS },
  );
}

/** At most one log line this often about push services refusing this server's signature. */
const WEB_PUSH_REFUSED_LOG_MS = 10 * 60_000;

/**
 * Browser push, unless `WEB_PUSH=off`. Endpoints come from browsers, so hosts on our own network are refused;
 * a DNS that doesn't answer is a failure to retry (`resolveHostDns` throws), never a refused host.
 */
function webPushSender(config: Config, db: Database, wrappers: () => KeyWrapper[], log: Logger): WebPushSender | null {
  if (config.WEB_PUSH === "off") return null;
  const sender = createWebPushSender({
    vapid: () => vapidKeys(db, wrappers(), config),
    checkHost: async (host) => {
      const addresses = await resolveHostDns(host);
      if (addresses.length === 0) throw new Error(`no address for ${host}`);
      return !addresses.some(isBlockedAddress);
    },
  });
  // A push service refusing the signature (401/403) keeps the subscription (ADR 0071) and is the operator's to
  // see: for a while after the key changed it's expected, all the time it's this server's key or contact.
  let loggedAt = 0;
  return {
    id: sender.id,
    async send(message) {
      const result = await sender.send(message);
      if (result.unauthorized && Date.now() - loggedAt > WEB_PUSH_REFUSED_LOG_MS) {
        loggedAt = Date.now();
        log.warn("a browser's push service refused this server's Web Push signature", {
          pushService: new URL(message.endpoint).host,
          error: result.error,
          contact: vapidSubject(config),
        });
      }
      return result;
    },
  };
}

/**
 * GIF search (ADR 0091): on agentes.chat's own servers GIPHY only with `GIPHY_API_KEY`; elsewhere a provider that
 * follows the installation's key (`GIPHY_API_KEY`, or the one its owner adds in Settings), there while it has one.
 */
function gifProvider(config: Config, key: () => string | null): GifProvider | null {
  if (!isAgentesCloud(config.PUBLIC_URL)) return createKeyedGifs({ key });
  return config.GIPHY_API_KEY ? createGiphyGifs({ apiKey: config.GIPHY_API_KEY }) : null;
}

/**
 * People's mailboxes for agents (ADR 0038): Gmail/Outlook through Composio when keyed, IMAP unless turned off. The same
 * Composio client serves the connectors that go through it (ADR 0107).
 */
function mailAdapters(
  config: Config,
  db: Database,
  beforeToolCall: (call: { slug: string; userId: string }) => Promise<void>,
): MailAdapters {
  const composio = config.COMPOSIO_API_KEY
    ? createComposioClient({
        apiKey: config.COMPOSIO_API_KEY,
        webhookSecret: config.COMPOSIO_WEBHOOK_SECRET,
        gmailAuthConfigId: config.COMPOSIO_GMAIL_AUTH_CONFIG_ID,
        outlookAuthConfigId: config.COMPOSIO_OUTLOOK_AUTH_CONFIG_ID,
        // What Composio bills, counted per workspace (ADR 0103): it has no usage API to read back.
        onExecute: composioUsageHook(db),
        authConfigs: composioAuthConfigs(config),
        beforeToolCall,
      })
    : null;
  // A mail server named by a person never resolves to our network (private, loopback, metadata), unless the
  // operator allowed that host or range (ADR 0210): the same check as when the account was saved.
  const checkHost = async (host: string) => {
    const checked = await publicHostAddress(host);
    if (!checked.ok) throw new Error(checked.reason === "blocked" ? "blocked host" : `no address for ${host}`);
  };
  const imapOptions = { checkHost };
  return {
    composio: composio ? { client: composio, connector: createComposioMailConnector(composio) } : null,
    imap: config.MAIL_IMAP_ENABLED
      ? {
          connector: createImapMailConnector(imapOptions),
          poller: createImapPoller(imapOptions),
          tester: createImapConnectionTester(imapOptions),
          presets: MAIL_PRESETS,
        }
      : null,
  };
}
