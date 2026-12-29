import { isIP } from "node:net";
import { z } from "zod";
import { parsePemKey, parseServiceAccount } from "./pem";

/** The JSON key of a Google service account: its contents, or base64 of the file. */
const ServiceAccountKey = z
  .string()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return value;
    try {
      return parseServiceAccount(value);
    } catch (error) {
      ctx.addIssue({ code: "custom", message: (error as Error).message });
      return z.NEVER;
    }
  });

/**
 * Every environment variable agentes.chat reads is declared here, exactly once.
 *
 * This list is the single source of truth for:
 * - runtime validation (see `loadConfig`)
 * - `.env.example` (`bun run docs:env`)
 *
 * Adding a variable anywhere else is a bug (docs/adr/0004-configuration.md).
 */
export interface EnvVarDefinition {
  /** Zod schema that parses the raw string value. Include `.default()` for optional vars. */
  schema: z.ZodType;
  /** Shown in `.env.example`. Write it for a self-hoster, not for us. */
  description: string;
  /** Grouping used in `.env.example`. */
  section:
    | "Server"
    | "Database"
    | "Security"
    | "Sign-in"
    | "Agents"
    | "Connectors"
    | "Search"
    | "Chat"
    | "Storage"
    | "Sandbox"
    | "Email"
    | "Composio"
    | "Email for agents"
    | "Push"
    | "Operator"
    | "Chat surfaces"
    | "Usage report"
    | "Product analytics"
    | "Observability";
  /** Example value for docs. Never a real secret. */
  example?: string;
  /** Secret values are never logged and are masked in diagnostics. */
  secret?: boolean;
}

/** A Sentry DSN: `https://<public key>@<host>/<project id>`. */
const DSN = /^https?:\/\/[^@/\s]+@[^/\s]+\/(?:[^\s]*\/)?\d+$/;
const DSN_MESSAGE = "must be a DSN such as https://<key>@errors.example.com/1";

/** `host=secret` pairs: a bare lower-case host name, and a secret of 32 characters or more with no comma or space. */
const HOST_NAME = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*";
const HOST_SECRET = `${HOST_NAME}=[^\\s,]{32,}`;
const TOOL_HOSTS = `[A-Za-z0-9_.-]+=${HOST_NAME}(?:\\|${HOST_NAME})*(?:;[A-Za-z0-9_-]+){0,2}`;
const FILE_LINKS = new RegExp(`^${TOOL_HOSTS}(?:,${TOOL_HOSTS})*$`);
const HOST_SECRETS = new RegExp(`^${HOST_SECRET}(?:,${HOST_SECRET})*$`);

/** Whether `value` is a web origin alone (http or https, host and port), the form a browser sends in `Origin`. */
function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.origin === value;
  } catch {
    return false;
  }
}

/** Claude model ids accepted as defaults. Prices live in `@agenteschat/providers` (`MODEL_CATALOG`). */
const modelId = z.string().regex(/^[a-z0-9][a-z0-9.-]*$/, "must be a model id such as claude-sonnet-5-5");
/** A Jev release such as `jev-1.16.0`; unset, the engine's pinned `DEFAULT_JEV_MODEL` (`jev-key.ts`). */
const jevModel = z
  .string()
  .regex(/^[a-z0-9][a-z0-9._-]{0,63}$/)
  .optional();

/** A comma-separated list, trimmed and normalized, empty entries dropped; each entry checked by `ok`. */
const commaList = (ok: (entry: string) => boolean, message: string, normalize = (entry: string) => entry) =>
  z
    .string()
    .optional()
    .transform((value) =>
      (value ?? "")
        .split(",")
        .map((entry) => normalize(entry.trim()))
        .filter(Boolean),
    )
    .refine((entries) => entries.every(ok), message);

/** What a model costs: `input,output` or `input,output,cache read,cache write`, in US dollars per million tokens. */
const tokenPrices = z
  .string()
  .regex(
    /^\s*\d+(\.\d+)?\s*,\s*\d+(\.\d+)?\s*(,\s*\d+(\.\d+)?\s*,\s*\d+(\.\d+)?\s*)?$/,
    "must be two prices in US dollars per million tokens, input then output, such as 0.1,0.4, or four with a cache read and a cache write after them, such as 0.1,0.4,0.01,0.125",
  )
  .transform((value) => {
    const [input = 0, output = 0, cacheRead, cacheWrite] = value.split(",").map(Number);
    return { input, output, ...(cacheRead === undefined ? {} : { cacheRead, cacheWrite }) };
  });

const HOST_LABELS = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
/**
 * A host name, or `*.` and a suffix of two labels or more (never a whole top-level domain). `localhost` is the one
 * single label: it lets a custom MCP server on this machine through.
 */
const allowedHost = (entry: string) =>
  entry === "localhost" || (!isIP(entry) && HOST_LABELS.test(entry.startsWith("*.") ? entry.slice(2) : entry));
/** An IPv4 or IPv6 address, alone or with a prefix length in range. */
const allowedRange = (entry: string) => {
  const [address = "", bits, ...rest] = entry.split("/");
  const family = isIP(address);
  if (!family || rest.length > 0) return false;
  return bits === undefined || (/^\d{1,3}$/.test(bits) && Number(bits) <= (family === 6 ? 128 : 32));
};

export const envVars = {
  NODE_ENV: {
    schema: z.enum(["development", "test", "production"]).default("development"),
    description: "Runtime mode. Use `production` for any real deployment.",
    section: "Server",
    example: "production",
  },
  HOST: {
    schema: z.string().default("0.0.0.0"),
    description: "Interface the HTTP server binds to.",
    section: "Server",
  },
  PORT: {
    schema: z.coerce.number().int().min(1).max(65535).default(3000),
    description: "Port the HTTP and WebSocket server listens on.",
    section: "Server",
  },
  PUBLIC_URL: {
    schema: z.url().default("http://localhost:3000"),
    description:
      "Public base URL of this instance, without a trailing slash. Used for sign-in callbacks, invitation links and the allowed browser origin.",
    section: "Server",
    example: "https://chat.example.com",
  },
  DRIVE_PUBLIC_URL: {
    schema: z
      .string()
      .trim()
      .transform((url) => url.replace(/\/+$/, ""))
      .refine(isOrigin, "must be an http or https origin such as https://files.example.com, with no path")
      .optional(),
    description:
      "Optional origin for anonymous Drive links, including direct file URLs for agents: a separate domain, so what people and agents publish never answers from the app's. Point it at the same server without a sign-in gate. There the server answers those links, the page that opens them and the report form alone, and the app's own addresses send older links to it. An address the app itself is opened at (PUBLIC_URL, EXTRA_TRUSTED_ORIGINS) only names the links. Unset: use the workspace's registered host or PUBLIC_URL.",
    section: "Server",
    example: "https://files.example.com",
  },
  CONTENT_REPORT_EMAIL: {
    schema: z.email().optional(),
    description:
      "Where reports of public Drive links go. Set, with email on (MILLIONSEND_API_KEY or SMTP_URL), every public link offers Report, a short form anyone can send without an account: one email per report, with the link and the ids of its workspace, file and author. Unset (default): no Report.",
    section: "Server",
    example: "abuse@example.com",
  },
  EXTRA_TRUSTED_ORIGINS: {
    schema: z
      .string()
      .optional()
      .transform((value) =>
        value
          ?.split(",")
          .map((entry) => entry.trim().replace(/\/+$/, ""))
          .filter(Boolean),
      )
      .pipe(
        z
          .array(
            z
              .string()
              .refine(isOrigin, "must be an http or https origin such as https://chat.example.com, with no path"),
          )
          .optional(),
      ),
    description:
      "Other origins this instance is opened at, comma-separated (`http://192.168.0.10:3000`, `https://agentes.tail1234.ts.net`). `PUBLIC_URL` is always trusted; these are too, for sign-in and for saving from those addresses (the sign-in origin check, the app's writes and its WebSockets). Each is http or https, host and port, with no path; a trailing slash is dropped. Unset (default): `PUBLIC_URL` only.",
    section: "Server",
    example: "http://192.168.0.10:3000,https://agentes.tail1234.ts.net",
  },
  LANDING_URL: {
    schema: z.url().optional(),
    description:
      "Public URL of the agentes.chat landing page (its own site), without a trailing slash. Turns on the waiting lists, the product's and the partner program's: that origin may call them (CORS on `/api/waitlist` and `/api/partners/waitlist` only), and the confirmation email links there. With the bot check on, a token its page makes on this host counts for these lists and nothing else. Unset: no waiting lists.",
    section: "Server",
    example: "https://agentes.chat",
  },
  APP_VERSION: {
    schema: z
      .string()
      .regex(/^[\w.+-]{1,64}$/, "must be a version such as 2026.10.31.4")
      .optional(),
    description:
      "This deploy's version: the release error reports are filed under, and `version` in `GET /api/instance` and `/api/health`. `deploy/deploy.sh` sets it in the image it deploys, from its second argument. Unset (default): the server's own version.",
    section: "Server",
    example: "2026.10.31.4",
  },
  // Mirror: PUBLIC_SOURCE_URL in packages/client/src/lib/about.ts.
  SOURCE_URL: {
    schema: z.url().default("https://github.com/agentes-chat/agentes-chat"),
    description:
      "Where people get this server's source code, shown as \"Source code\" on the About screen of every app (AGPL-3.0 section 13). Running a modified version: point it at your modified source. Default: agentes.chat's public repository.",
    section: "Server",
    example: "https://github.com/your-org/your-fork",
  },
  WEB_DIR: {
    schema: z.string().default("./public"),
    description:
      "Directory containing the built web app (single-page app). Served by this server when it exists; otherwise only the API runs.",
    section: "Server",
  },
  FONTS_DIR: {
    schema: z.string().optional(),
    description:
      "Directory of the fonts live files use (ADR 0220): the catalog built by `scripts/fonts/build.py` (the image sets it). Served at `/api/fonts/*`, read to measure text, draw pictures and embed fonts in PDFs. Unset: the catalog is still offered, and every app and export falls back to system fonts.",
    section: "Server",
  },
  SHUTDOWN_DELAY_MS: {
    schema: z.coerce.number().int().min(0).max(5_000).default(0),
    description:
      "On SIGTERM, how long the server keeps serving while `/api/health` answers 503, before it stops taking requests. Behind a reverse proxy with an active health check (and a retry window), set it above the check's interval so the proxy stops sending requests here first and holds them for the next instance instead of failing them (2000 for a check every second). 0 (default): stop taking requests at once.",
    section: "Server",
  },
  SHUTDOWN_HANDOVER_MS: {
    // At most 15 s: it is spent inside the runs' own time to finish, so the stop fits docker-compose's 40 s as before.
    schema: z.coerce.number().int().min(0).max(15_000).default(0),
    description:
      "On SIGTERM, over how long this process closes its connected computers' links, one by one, so each dials again within a second and lands on another process; the apps' connections go one by one too, over `SHUTDOWN_RUN_DRAIN_MS`, since each app then reads what it shows again. Only for several app processes behind a reverse proxy that sends new connections to one its health check (`/api/health`, every second) finds healthy: with it on, a live view opened on a process that doesn't hold its computer's link also asks for that link, at most once a minute for one computer. At most 15000; 5000 is enough for a few hundred computers. How a whole stop adds up: `SHUTDOWN_DELAY_MS` (2 seconds at least with this on, 5 at most), then `SHUTDOWN_RUN_DRAIN_MS` (20 seconds at most, both times counted in it), then up to 9 seconds to store what is left: 34 seconds at most, inside docker-compose's 40-second stop grace. 0 (default), for a single process: links close together at the stop, and the computers come back spread over 30 seconds.",
    section: "Server",
  },
  SHUTDOWN_RUN_DRAIN_MS: {
    // At most 20 s: with the 5 s checkpoint grace after it the stop fits the desktop app's 25 s kill timeout, and with SHUTDOWN_DELAY_MS (5 s at most) too, docker-compose's 40 s stop grace.
    schema: z.coerce.number().int().min(0).max(20_000).optional(),
    description:
      "On SIGTERM, how long agents' runs in progress get to finish before they are checkpointed and handed back (they resume from there when the server is up again, here or on another instance). At most 20000. Unset: 20000, or 2000 when `INSTALL_MODE` is `desktop`, where nothing serves meanwhile and the person waits for the app to open again.",
    section: "Server",
  },
  LOAD_SHED_EVENT_LOOP_MS: {
    schema: z.coerce.number().int().min(0).default(500),
    description:
      "Load shedding: while the event loop's p99 delay over the last 5 seconds is above this, the process is overloaded. It then answers new WebSocket connections and the apps' reads (`GET /api/app/*`, not links a person opens) with 503 and a `Retry-After` of 5 to 15 seconds instead of queueing everyone. `/api/health` says `overloaded`, still with 200; `/api/health?load=1` answers 503 then, for a proxy's active health check across several app processes (never a single process's: it would take out the only one). Writes, sign-in and open sockets carry on. 0: off.",
    section: "Server",
  },
  LOAD_SHED_DB_WAIT_MS: {
    schema: z.coerce.number().int().min(0).default(2_000),
    description:
      "Load shedding: while a `select 1` (waiting for one of the `DATABASE_POOL_MAX` connections included) takes longer than this, the process is overloaded (see `LOAD_SHED_EVENT_LOOP_MS`). 0: off.",
    section: "Server",
  },
  LOAD_SHED_MAX_SOCKETS: {
    schema: z.coerce.number().int().min(0).default(4_000),
    description:
      "Load shedding: at this many of the apps' open sockets in one process, it is overloaded (see `LOAD_SHED_EVENT_LOOP_MS`): a new one is turned away until some close, and behind a proxy goes to another process. Each person has at most 50 per process. 0: no cap.",
    section: "Server",
  },
  MACHINE_HELLOS_AT_ONCE: {
    schema: z.coerce.number().int().min(0).default(16),
    description:
      "How many connected computers' hellos (the first message after each reconnect: a dozen database reads and writes) one process works on at once. The next ones wait in line, holding no database connection, so a restart that drops every computer at once doesn't take the whole pool when they come back. One that waited 20 seconds is turned away and its computer tries again 2 to 10 seconds later. One computer has at most one hello in the count; keep it under `DATABASE_POOL_MAX`. The process's vitals count the ones turned away. 0: no cap.",
    section: "Server",
  },
  OUTBOX_MAX_IN_FLIGHT: {
    schema: z.coerce.number().int().min(1).default(48),
    description:
      "How many jobs one server process runs at once besides its requests: agents' runs, routines, a message's routing, notifications, emails. Agents' runs spend most of their time waiting for their model or their computer, so this can be far above the number of CPUs. A job holds a database connection only while it reads or writes (`DATABASE_POOL_MAX`). Native mode (`agentes-server`, with the database built in: one process, one connection) defaults to 16, 4 of them quick (`OUTBOX_QUICK_SLOTS`).",
    section: "Server",
  },
  OUTBOX_QUICK_SLOTS: {
    schema: z.coerce.number().int().min(0).default(12),
    description:
      "Of `OUTBOX_MAX_IN_FLIGHT`, the slots only quick jobs may take (a message's routing, notifications, push, emails, search indexing), so they never wait behind agents' runs and routines, which hold the rest at most. Must be below `OUTBOX_MAX_IN_FLIGHT`. 0: no slots of their own.",
    section: "Server",
  },
  OUTBOX_MAX_IN_FLIGHT_CEILING: {
    schema: z.coerce.number().int().min(1).optional(),
    description:
      "At most this many jobs at once in one process, however far the slots could grow. While jobs wait for a slot (a burst of routines, a busy hour), the slots double every 30 seconds from `OUTBOX_MAX_IN_FLIGHT`: agents' runs as far as half the process's memory holds them (about 4 MB each while they wait), quick jobs to 4 per database connection (`DATABASE_POOL_MAX`); they shrink back once nothing waits. After a restart, agents' runs already waiting start as a ramp over the first minute, not all at once. Unset (default): 8 jobs per database connection (160 with 20). Set it to `OUTBOX_MAX_IN_FLIGHT` to keep the slots fixed. With the built-in database they never grow.",
    section: "Server",
  },
  OUTBOX_MAX_PER_WORKSPACE: {
    schema: z.coerce.number().int().min(1).optional(),
    description:
      "At most this many jobs of one workspace at once in each lane (quick jobs, agents' runs, routines), across every process, while another workspace has jobs waiting or running in that lane: one workspace's burst can't take every slot before the others' jobs come in. A workspace alone in a lane takes every slot. Unset (default): a quarter of the lane's slots in each process, at least 2, growing with the slots; agents' runs may go past it into free slots, as long as each process keeps a quarter of them free for the other workspaces.",
    section: "Server",
  },
  SERVER_ROLE: {
    schema: z.enum(["all", "worker"]).default("all"),
    description:
      "What this process does. `all` (default): serves the app and its API, and runs jobs. `worker`: only runs jobs (agents' runs, routines, notifications, emails; pushes stay with the app, which knows who has it open), and answers nothing over HTTP but its health check (`/api/health` on `PORT`). When jobs keep waiting for a slot (the log says so), start one more process with `SERVER_ROLE=worker` and the same settings: jobs share out across every process on the database, each workspace taking its turn. Processes booting together take turns on the migrations; a worker may leave them to the app (`RUN_MIGRATIONS_ON_BOOT=false`). Needs a PostgreSQL database, not the built-in one.",
    section: "Server",
  },
  DATABASE_URL: {
    schema: z
      .string()
      .regex(
        /^(postgres(ql)?:\/\/|pglite:\/\/\/)/,
        "must be a postgres:// or postgresql:// URL, or pglite:/// and an absolute folder",
      ),
    description:
      "PostgreSQL connection string (PostgreSQL 15 or newer with the `vector` extension available). Add `?sslmode=require` for managed databases that require TLS. Native mode (`agentes-server`, no Docker) sets it to `pglite:///<folder>`: the database built into the server, in that folder, for one process.",
    section: "Database",
    example: "postgres://agenteschat:password@db.example.com:5432/agenteschat?sslmode=require",
    secret: true,
  },
  DATABASE_POOL_MAX: {
    schema: z.coerce.number().int().min(1).default(20),
    description:
      "Maximum number of open connections per agentes.chat process, shared by its HTTP requests and its jobs (`OUTBOX_MAX_IN_FLIGHT`). Give it at least one per 4 job slots (12 for the default 48): below that the server warns as it starts. Keep it, times the number of processes, under the database's `max_connections`.",
    section: "Database",
  },
  DATABASE_STATEMENT_TIMEOUT_MS: {
    schema: z.coerce.number().int().min(0).default(60_000),
    description:
      "Longest a statement of the server's connections may run before Postgres cancels it with an error, so a stuck query gives its connection back instead of holding it. The few that may rightly take longer (deleting or resetting a workspace, deleting a channel or an account, one-off upgrades) lift it for themselves; migrations run on a connection of their own, without it. 0: no limit (the database's own setting).",
    section: "Database",
  },
  DATABASE_LOCK_TIMEOUT_MS: {
    schema: z.coerce.number().int().min(0).default(10_000),
    description:
      "Longest a statement of the server's connections waits for a lock (a row, a table, an advisory lock) before it fails, so requests piling up behind one held lock end instead of taking every connection. 0: no limit (the database's own setting).",
    section: "Database",
  },
  DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS: {
    schema: z.coerce.number().int().min(0).default(60_000),
    description:
      "Longest one of the server's connections may sit idle inside an open transaction: Postgres then ends that session, releasing its locks. 0: no limit (the database's own setting).",
    section: "Database",
  },
  RUN_MIGRATIONS_ON_BOOT: {
    schema: z.stringbool().default(true),
    description:
      "Apply pending database migrations when the server starts. Disable only if you run migrations as a separate deployment step.",
    section: "Database",
  },
  AGENTES_SECRET: {
    schema: z.string().min(32, "must be at least 32 characters. Generate one with `openssl rand -base64 48`"),
    description:
      "Master secret. Session signing and the key that encrypts stored provider credentials (API keys of model providers) derive from it. Generate with `openssl rand -base64 48`. **Changing it makes stored credentials unreadable.** Back it up.",
    section: "Security",
    example: "<output of openssl rand -base64 48>",
    secret: true,
  },
  ALLOW_SIGNUP: {
    schema: z.stringbool().default(false),
    description:
      "Forces sign-up open: anyone can create an account. When off (default), the **first** account can sign up (it becomes owner of the installation), and after it sign-up is by invitation only until the operator API's sign-up mode is set to open, live, with no restart (ADR 0078). Keep it off on a self-hosted instance reachable from the internet.",
    section: "Sign-in",
  },
  SESSION_IDLE_DAYS: {
    schema: z.coerce.number().int().min(0).max(400).optional(),
    description:
      "Days a sign-in lasts without use (at most 400, the longest a browser keeps a cookie); each day it is used starts the count again. 0 = as long as a browser allows: only 400 days with no use at all end it (signing out, a new password, a block or deleting the account still end it at once). Unset: 0 on a self-hosted server, 90 on agentes.chat Cloud.",
    section: "Sign-in",
  },
  OWNER_CLAIM_SHA256: {
    schema: z
      .string()
      .regex(/^[0-9a-f]{64}$/, "must be 64 hex characters (the SHA-256 of the owner link's token)")
      .optional(),
    description:
      "SHA-256 (hex) of the token in an owner link (`<PUBLIC_URL>/owner#claim=<token>`). While no account exists, only that link creates the first account, the installation's owner; every other sign-up waits. Unset: the first account to sign up owns the installation.",
    section: "Sign-in",
  },
  OWNER_KEY_SHA256: {
    schema: z
      .string()
      .regex(/^[0-9a-f]{64}$/, "must be 64 hex characters (the SHA-256 of the owner key)")
      .optional(),
    description:
      "SHA-256 (hex) of the key the agentes.chat desktop app keeps when it runs this server on the same computer. Only that key creates the first account (the owner, with no password), and the app signs that owner in with it again whenever the session ends. Set by the desktop app.",
    section: "Sign-in",
  },
  TERMS_URL: {
    schema: z.url().optional(),
    description:
      "Your terms of service, linked on the sign-in and sign-up screens when `PRIVACY_URL` is set too, and where this server's /terms leads. Default on agentes.chat Cloud (https://app.agentes.chat): its /terms page.",
    section: "Sign-in",
    example: "https://example.com/terms",
  },
  PRIVACY_URL: {
    schema: z.url().optional(),
    description:
      "Your privacy policy, linked on the sign-in and sign-up screens together with `TERMS_URL`, and where this server's /privacy leads. Default on agentes.chat Cloud (https://app.agentes.chat): its /privacy page.",
    section: "Sign-in",
    example: "https://example.com/privacy",
  },
  TRUSTED_PROXIES: {
    schema: z
      .string()
      .optional()
      .transform((value) =>
        value
          ?.split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
      ),
    description:
      "Comma-separated IPs/CIDRs of public proxies in front of agentes.chat (a load balancer, Cloudflare…). Every rate limit reads the client's address from X-Forwarded-For only when the connection comes from loopback, a private network or one of these; from anyone else, the connection's own address counts. CF-Connecting-IP is never read. Leave empty behind the bundled Caddy or Tailscale, a proxy on the same machine or private network, or with nothing in front.",
    section: "Sign-in",
    example: "10.0.0.0/8,172.16.0.0/12",
  },
  TURNSTILE_SITE_KEY: {
    schema: z.string().optional(),
    description:
      "For agentes.chat Cloud. Unset by default. Cloudflare Turnstile's site key. With `TURNSTILE_SECRET_KEY`, a bot check runs before email lookup, sign-in, sign-up, password reset, the code to ask to join and the waiting lists. The widget's hostnames in Cloudflare hold `PUBLIC_URL`'s host, and `LANDING_URL`'s when it is set. Unset: no check, and no page loads anything from Cloudflare.",
    section: "Sign-in",
  },
  TURNSTILE_SECRET_KEY: {
    schema: z.string().optional(),
    description:
      "For agentes.chat Cloud. Unset by default. Cloudflare Turnstile's secret key, which this server uses to check each answer with Cloudflare. A token counts only for the form it was made for, on `PUBLIC_URL`'s host. One made on `LANDING_URL`'s host counts only for the waiting lists. Set both keys or neither. A secret Cloudflare refuses stops the server at boot.",
    section: "Sign-in",
    secret: true,
  },
  GOOGLE_CLIENT_ID: {
    schema: z.string().optional(),
    description:
      "Enables “Sign in with Google” when set together with `GOOGLE_CLIENT_SECRET`. Redirect URI: `{PUBLIC_URL}/api/auth/callback/google`.",
    section: "Sign-in",
  },
  GOOGLE_CLIENT_SECRET: {
    schema: z.string().optional(),
    description: "OAuth client secret for Google sign-in.",
    section: "Sign-in",
    secret: true,
  },
  GITHUB_CLIENT_ID: {
    schema: z.string().optional(),
    description:
      "Enables “Sign in with GitHub” when set together with `GITHUB_CLIENT_SECRET`. Callback URL: `{PUBLIC_URL}/api/auth/callback/github`.",
    section: "Sign-in",
  },
  GITHUB_CLIENT_SECRET: {
    schema: z.string().optional(),
    description: "OAuth client secret for GitHub sign-in.",
    section: "Sign-in",
    secret: true,
  },
  APPLE_CLIENT_ID: {
    schema: z.string().optional(),
    description:
      "Services ID for “Sign in with Apple” (e.g. `chat.agentes.signin`). Enabled when set together with `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY`. Return URL: `{PUBLIC_URL}/api/auth/callback/apple`. Someone who hides their address behind Apple gets email from this server only once `EMAIL_FROM`'s domain is registered in Apple Developer › Sign in with Apple for Email Communication, with SPF and DKIM passing: until then they get no code to delete their account, nor any other email.",
    section: "Sign-in",
  },
  APPLE_TEAM_ID: {
    schema: z.string().optional(),
    description:
      "Apple Developer team id (10 characters) for Sign in with Apple and, with `APPLE_APP_BUNDLE_ID`, for links that open the iOS app.",
    section: "Sign-in",
  },
  APPLE_KEY_ID: {
    schema: z.string().optional(),
    description: "Key id of the Sign in with Apple private key.",
    section: "Sign-in",
  },
  APPLE_PRIVATE_KEY: {
    schema: z
      .string()
      .optional()
      .transform((value, ctx) => {
        if (value === undefined) return value;
        try {
          return parsePemKey(value);
        } catch (error) {
          ctx.addIssue({ code: "custom", message: (error as Error).message });
          return z.NEVER;
        }
      }),
    description:
      "Sign in with Apple private key (.p8): PEM, PEM with `\\n`, or base64 of the PEM file. The server signs Apple's client secret with it at boot (valid 150 days: restart at least that often).",
    section: "Sign-in",
    secret: true,
  },
  APPLE_APP_BUNDLE_ID: {
    schema: z.string().optional(),
    description:
      "Bundle id of the iOS app (e.g. `chat.agentes.app`), so it can sign in with Apple natively. With `APPLE_TEAM_ID`, links to this server's pages the app has a screen for (conversations, messages, threads, agents, tasks, routines, approvals, the inbox, settings; invitations and password resets) open the app: `/.well-known/apple-app-site-association`, also at `/apple-app-site-association`. Comma-separated for several builds (e.g. `chat.agentes.app,chat.agentes.app.preview`): all get the links, the first signs in with Apple. The app must be built with this server's host in its Associated Domains (`EXPO_PUBLIC_API_URL`).",
    section: "Sign-in",
  },
  ANDROID_APP_PACKAGE: {
    schema: z.string().optional(),
    description:
      "Package of the Android app (e.g. `chat.agentes.app`). With `ANDROID_APP_CERT_SHA256`, links to this server's pages the app has a screen for open the app, as on iOS (`/.well-known/assetlinks.json`). Comma-separated for several builds (e.g. `chat.agentes.app,chat.agentes.app.preview`). The app must be built with this server's host (`EXPO_PUBLIC_API_URL`).",
    section: "Sign-in",
  },
  ANDROID_APP_CERT_SHA256: {
    schema: z.string().optional(),
    description:
      "SHA-256 fingerprints of the Android app's signing certificates (`AA:BB:…`), comma-separated: Google Play's app signing key (Play Console › Test and release › App integrity › App signing), and the upload key's for builds installed outside Play.",
    section: "Sign-in",
  },
  AGENT_DEFAULT_MODEL: {
    schema: modelId.default("claude-sonnet-5-5"),
    description:
      "Unused: new agents start on Automático (`auto`, each run picks the model and effort), whatever this says. Still checked when set; to be removed.",
    section: "Agents",
  },
  MODEL_PROGRESS_NOTES: {
    schema: z.stringbool().default(true),
    description:
      "Ask the models that keep their notes between tool calls apart from the reply (Claude's progress updates, OpenAI's reasoning summaries) to send them, so the conversation shows what an agent is doing while it works. Their reasoning stays hidden either way. Off = only the words a model writes as text.",
    section: "Agents",
  },
  ASKED_MEANS_APPROVED: {
    schema: z.stringbool().default(false),
    description:
      "At the level that asks only for what is risky, a social post a person already asked for in their own typed words goes out, now or at the time they set, without a card asking them again. So does a public link to a Drive file, at the level that never asks too. Whether they asked is read by Jev, and for a post by the workspace's small model without it; with nothing to read it, or in any doubt, the card opens. Instagram then also takes a Drive file by its id. Off = every such post and link asks as any other action.",
    section: "Agents",
  },
  ASKED_MEASURE: {
    schema: z.stringbool().default(false),
    description:
      "For whoever tunes when agents ask. When a card opens for a connected app's action on a person's request, at the level that asks only for what is risky, Jev is also asked whether their own words had already asked for it: at most 5 cards a minute per workspace, never in a confidential thread. The card opens as always and waits for nothing. Only the answers, as numbers, and the rule that would have kept the card are stored, beside the card in the audit log. Jev reads the person's words and the action, on this server's key (`TYPESAFE_API_KEY`): without one, only the rule is kept. What it costs is this server's: no part of the workspace's usage nor of its platform AI for the month. `bun run report:asked` counts them by kind of action.",
    section: "Agents",
  },
  ROUTER_ENABLED: {
    schema: z.stringbool().default(true),
    description:
      "Let the router pick which agents (at most 4) answer messages that mention nobody. Off = agents answer only when @mentioned.",
    section: "Agents",
  },
  ROUTER_MODEL: {
    schema: modelId.default("claude-haiku-5-5"),
    description:
      "Small model the router uses on a Claude key when Jev doesn't decide. An OpenAI key uses `OPENAI_CHEAP_MODEL`, other providers their catalog's routing pick. Any model in the catalog. An organization can override it in its settings.",
    section: "Agents",
  },
  ROUTER_STRATEGY: {
    schema: z.enum(["jev", "llm"]).optional(),
    description:
      "How the router starts: `jev` (TypeSafe Jev, with the server's Jev key from `TYPESAFE_API_KEY` or Settings › AI accounts) or `llm` (skips Jev). When a step can't decide, the next one does: a small model on the organization's keys, then, on a self-hosted server, the author's own plan, then simple rules. Default: `jev` when a Jev key is set.",
    section: "Agents",
  },
  TYPESAFE_API_KEY: {
    schema: z.string().optional(),
    description:
      "Your TypeSafe key for Jev (https://console.typesafe.ai/keys), optional. Jev picks who answers messages nobody @mentioned, keeps memory tidy and finds what agents look for on their screens. An OpenRouter key (sk-or-…) works too: the same Jev, called and billed through OpenRouter. The installation's owner can also add one in Settings › AI accounts. This variable wins over that one. Never sent to a browser. Calls are billed to the key's account.",
    section: "Agents",
    secret: true,
  },
  JEV_TIMEOUT_MS: {
    schema: z.coerce.number().int().min(200).max(30_000).default(2000),
    description:
      "Timeout for each Jev call: picking who answers and its judgments (memory, stops, hand-offs, the tools a turn loads). Screen judgments wait at least 6 s. After it, the next step decides, as without Jev.",
    section: "Agents",
  },
  JEV_MODEL: {
    schema: jevModel,
    description:
      "Jev release for its judgments (stops, hand-offs, what a message asks, catching up), except picking who answers (JEV_ROUTER_MODEL) and memory (JEV_MEMORY_MODEL). Pinned so a new release never changes them unannounced; set it to roll back to another release without a new version. Default: jev-1.16.0.",
    section: "Agents",
  },
  JEV_ROUTER_MODEL: {
    schema: jevModel,
    description:
      "Jev release for picking who answers a message nobody @mentioned. Pinned apart from JEV_MODEL: it moves only after the router eval scores a release at least as well. Default: jev-1.14.0.",
    section: "Agents",
  },
  JEV_MEMORY_MODEL: {
    schema: jevModel,
    description:
      "Jev release for how a new memory relates to the ones already saved (same, updates, contradicts...). Pinned apart from JEV_MODEL: it moves only after the memory eval scores a release at least as well. Default: jev-1.14.0.",
    section: "Agents",
  },
  JEV_VISION_MODEL: {
    schema: jevModel,
    description:
      "Jev release for judgments over images (an agent finding a target on a screenshot of its browser or desktop). Needs a release that takes images and Box questions (1.14 or later). Default: jev-1.16.0.",
    section: "Agents",
  },
  OPENAI_CHEAP_MODEL: {
    schema: modelId.default("gpt-6-luna"),
    description:
      "Small OpenAI model for the organization's own calls on an OpenAI key: picking who answers when Jev doesn't, summaries, reflection.",
    section: "Agents",
  },
  ROUTER_MIN_SCORE: {
    schema: z.coerce.number().min(0).max(1).default(0.5),
    description: "Minimum router score (0–1) for an agent to answer a message without mentions.",
    section: "Agents",
  },
  ROUTER_MENTION_THRESHOLD: {
    schema: z.coerce.number().min(0).max(1).default(0.6),
    description:
      "When an agent @mentions another, minimum probability (0–1) that the message plainly asks that agent to do something for it to answer. A mention is credit or a reference unless it asks: agents ask each other with ask_agent and tell_agent.",
    section: "Agents",
  },
  AGENT_MAX_OUTPUT_TOKENS: {
    schema: z.coerce.number().int().min(256).max(128_000).optional(),
    description:
      "Upper bound on tokens an agent may generate in one model call, thinking included. Unset: 64,000 (up to 128,000 at maximum effort), within the model's own limit: known, read from its provider's model list, or learned when the provider refuses a larger request. A reply cut at the limit goes on in the next call. The agent's monthly budget is still reserved before each call.",
    section: "Agents",
  },
  CLAUDE_PLAN_CONCURRENCY: {
    schema: z.coerce.number().int().min(0).max(50).optional(),
    description:
      "An optional cap on how many agent runs one Claude plan sign-in (a subscription, never an API key) works on at once. Past it, the next run waits in line like any other and starts as soon as one ends. Unset or 0: no cap.",
    section: "Agents",
  },
  AGENT_WORK_MAX_PER_ORG: {
    schema: z.coerce.number().int().min(1).max(1000).default(10),
    description:
      "How many background works (long tasks agents moved out of a conversation) may run at once in one workspace. Past it a new one waits in line and starts by itself when one ends. Each agent runs at most 3 at once.",
    section: "Agents",
  },
  AGENT_CONTEXT_MESSAGES: {
    schema: z.coerce.number().int().min(1).max(500).default(30),
    description: "How many recent channel (or thread) messages are included in an agent's context.",
    section: "Agents",
  },
  AGENT_MAX_HOPS: {
    schema: z.coerce.number().int().min(1).max(500).default(100),
    description:
      "Depth backstop: the most agent replies in a row along one chain without a person. Past it the chain stops silently (the operator hears of it); a person's next message starts a fresh chain.",
    section: "Agents",
  },
  PLATFORM_ANTHROPIC_API_KEY: {
    schema: z.string().optional(),
    description:
      "The server's own Claude API key. Workspaces without a key of their own can use it (the setup's key step offers it beside the providers), and the router uses its small model when a workspace has no key with one. Usage is still recorded per organization.",
    section: "Agents",
    secret: true,
  },
  PLATFORM_ANTHROPIC_WORKSPACE_ID: {
    schema: z.string().optional(),
    description:
      "Workspace id for the platform key, when the key is not scoped to a workspace (sent as `anthropic-workspace-id`).",
    section: "Agents",
  },
  PLATFORM_OPENAI_API_KEY: {
    schema: z.string().optional(),
    description:
      "The server's own OpenAI API key. Workspaces without an OpenAI key of their own use it to generate images on canvases (GPT Image, ADR 0197) and for agents on OpenAI models. Usage is still recorded per organization.",
    section: "Agents",
    secret: true,
  },
  PLATFORM_GEMINI_API_KEY: {
    schema: z.string().optional(),
    description:
      "The server's own Gemini API key. Workspaces without a Gemini key of their own use it to generate images on canvases (Nano Banana, ADR 0197) and for agents on Gemini models. Usage is still recorded per organization.",
    section: "Agents",
    secret: true,
  },
  PLATFORM_OPENROUTER_API_KEY: {
    schema: z.string().optional(),
    description:
      "The server's own OpenRouter API key. Workspaces without an OpenRouter key of their own use it to generate images on canvases (ADR 0197) and for agents on OpenRouter models. Usage is still recorded per organization.",
    section: "Agents",
    secret: true,
  },
  MODEL_FEEDS: {
    schema: z
      .stringbool()
      .transform((on) => (on ? "on" : "off") as "on" | "off")
      .default("on"),
    description:
      "Reads two public model price lists hourly (models.dev and LiteLLM's, beside OpenRouter's), with no key: a model released after this version runs on the platform keys as soon as two of the lists give it exactly the same prices, kept in the database for every replica. Its usage is recorded at those prices. `off`: only the models this version knows run on the platform keys.",
    section: "Agents",
  },
  MODEL_ENDPOINTS_PRIVATE: {
    schema: z.stringbool().optional(),
    description:
      "Whether a workspace's own model endpoint (Settings › AI keys › Other provider) may be on this server's network or over http: an Ollama, vLLM, LM Studio or LiteLLM next to it. The other addresses a workspace names (custom MCP servers and their sign-in, its own bucket, server icons, the pages agents read) reach a private network only through `OUTBOUND_ALLOW_CIDRS` or `OUTBOUND_ALLOW_HOSTS`. Unset: allowed, except on agentes.chat Cloud (https://app.agentes.chat) and with `ALLOW_SIGNUP=true`, where only public https addresses are, checked again at every connection.",
    section: "Agents",
  },
  OUTBOUND_ALLOW_HOSTS: {
    schema: commaList(
      allowedHost,
      "must be host names or *.suffixes such as *.tail1234.ts.net, comma-separated",
      (host) => host.toLowerCase(),
    ),
    description:
      "Comma-separated host names, or `*.` suffixes, that addresses a workspace types (custom MCP servers and their sign-in, its own bucket, a database, a mail server, a password manager, the pages its agents read) may reach on a private network, such as a Tailscale tailnet or a LAN, whatever they resolve to, checked again at every connection. A custom MCP server (and its sign-in) on a listed host may also use http://, and `localhost` here lets one on this machine through; every other loopback and cloud metadata address stays refused, and agentes.chat Cloud ignores it. Listing loopback opens every port on this machine (this server included) to everyone who can add a custom MCP server, so do it only with sign-up closed; a LAN address listed alone is narrower. Name a narrow suffix: everyone who can make a name under it can point it at your network. Unset: none.",
    section: "Security",
    example: "*.tail1234.ts.net,nas.example.com",
  },
  AWS_ROLE_STS_REGION: {
    schema: z
      .string()
      .regex(/^[a-z]{2,4}(-[a-z]+)+-\d+$/, "must be an AWS region such as eu-north-1")
      .optional(),
    description:
      "The AWS region whose STS endpoint signs agents in by their own AWS role (ADR 0271): this server's own AWS identity (an ECS task role, or the AWS SDK's default credentials) becomes an agent's role and asks for a short web identity token, so a server by address can know each agent with no stored secret. Use the region of the account the roles live in. Unset: connections by an AWS role are refused.",
    section: "Security",
    example: "eu-north-1",
  },
  APPROVAL_CHANNELS: {
    schema: z
      .string()
      .transform((raw, ctx) => {
        try {
          return JSON.parse(raw) as unknown;
        } catch {
          ctx.addIssue({ code: "custom", message: "must be JSON" });
          return z.NEVER;
        }
      })
      .pipe(
        z
          .array(
            z.strictObject({
              name: z.string().regex(/^[A-Za-z][A-Za-z0-9 -]{0,39}$/),
              org: z.uuid(),
              channel: z.uuid(),
              agent: z.uuid(),
              people: z.record(z.string().min(1), z.email()),
              region: z.string().regex(/^[a-z]{2,4}(-[a-z]+)+-\d+$/),
              role: z.string().regex(/^arn:aws[a-z-]*:iam::\d{12}:role\/[\w+=,.@/-]{1,512}$/),
              queue: z.url({ protocol: /^https$/ }),
              url: z.url({ protocol: /^https$/ }),
            }),
          )
          .refine((all) => new Set(all.map((c) => c.name)).size === all.length, "each channel has its own name"),
      )
      .optional(),
    description:
      "Other systems whose requests for a person's approval show as cards here and are decided there (ADR 0273), as a JSON list. Each has a `name`, the workspace (`org`), conversation (`channel`) and agent (`agent`) its cards are posted in and under, the `people` who may decide there (each user's id with the address the other system knows them by), and its AWS side: the `region`, the `role` this server's own AWS identity becomes (its trust requires the external id `approval-channel`), the SQS `queue` that says what moved and the `url` that tells and decides one request. Set by whoever runs the server, never in a workspace. Unset: none.",
    section: "Security",
    example:
      '[{"name":"Ledger","org":"00000000-0000-4000-8000-000000000001","channel":"00000000-0000-4000-8000-000000000002","agent":"00000000-0000-4000-8000-000000000003","people":{"user-id":"ana@example.com"},"region":"eu-north-1","role":"arn:aws:iam::123456789012:role/approvals","queue":"https://sqs.eu-north-1.amazonaws.com/123456789012/approvals","url":"https://approvals.example.com/"}]',
  },
  OUTBOUND_ALLOW_CIDRS: {
    schema: commaList(allowedRange, "must be IP addresses or CIDR ranges such as 100.64.0.0/10, comma-separated"),
    description:
      "Comma-separated IP ranges (CIDR) or addresses that addresses a workspace types may reach, as with `OUTBOUND_ALLOW_HOSTS`: Tailscale's are `100.64.0.0/10` and `fd7a:115c:a1e0::/48`. A custom MCP server (and its sign-in) in a listed range may also use http://, and `127.0.0.1` or `::1` written here alone (not inside a range) lets one on this machine through. Other loopback, link-local and cloud metadata addresses stay refused even inside a range, and agentes.chat Cloud ignores it. Listing loopback opens every port on this machine (this server included) to everyone who can add a custom MCP server, so do it only with sign-up closed; a LAN address listed alone is narrower. Unset: none.",
    section: "Security",
    example: "100.64.0.0/10,fd7a:115c:a1e0::/48",
  },
  WEBHOOK_LIMIT_PER_WORKSPACE: {
    schema: z.coerce.number().int().min(0).default(1200),
    description:
      "Calls a minute one workspace's incoming webhooks (its Telegram bots) may take, counted once the call's workspace is known, so one busy workspace can't take the whole server's share. 0 = no limit.",
    section: "Security",
  },
  APPS_MCP_CALLS_PER_10_MIN: {
    schema: z.coerce.number().int().min(1).default(1000),
    description:
      "Calls one connection of an AI app (Claude, ChatGPT…) may make to `/mcp` in 10 minutes, on top of 120 a minute; past it the call gets 429 with `Retry-After`. A workspace's own limit, set through the operator API (`mcpCallsPer10Min`), takes its place.",
    section: "Security",
  },
  SUMMARY_MODEL: {
    schema: modelId.default("claude-haiku-5-5"),
    description:
      "Model that writes thread and channel summaries and extracts decisions, facts and lessons (reflection). An organization can override it. Billed to the organization (usage kind `summary`).",
    section: "Agents",
  },
  REFLECT_EVERY_MESSAGES: {
    schema: z.coerce.number().int().min(2).max(500).default(20),
    description: "Reflect on a thread (extract decisions, facts, lessons) each time it grows by this many replies.",
    section: "Agents",
  },
  REFLECT_IDLE_MINUTES: {
    schema: z.coerce.number().int().min(5).max(10_080).default(120),
    description: "Also reflect on a thread once it has been quiet this long.",
    section: "Agents",
  },
  REFLECT_MAX_PER_THREAD: {
    schema: z.coerce.number().int().min(1).max(100).default(5),
    description: "Upper bound on reflections per thread (bounds cost and agent-to-agent loops).",
    section: "Agents",
  },
  LEARN_MAX_PER_AGENT_DAY: {
    schema: z.coerce.number().int().min(0).max(1000).default(20),
    description:
      "Upper bound on background learning jobs per agent and day (an agent's run that figured something out or was corrected). 0 turns them off.",
    section: "Agents",
  },
  LEARN_MIN_TOOL_CALLS: {
    schema: z.coerce.number().int().min(1).max(100).default(6),
    description:
      "Without a judge, a run learns after a failed tool call later fixed only when it made at least this many tool calls.",
    section: "Agents",
  },
  LEARN_SKILL_AFTER: {
    schema: z.coerce.number().int().min(2).max(100).default(3),
    description: "A how-to an agent reused successfully this many times becomes one of its skills.",
    section: "Agents",
  },
  EMBEDDINGS_PROVIDER: {
    schema: z.enum(["none", "voyage", "openai"]).default("none"),
    description:
      "Vector embeddings for search, so a request finds what was written in other words or another language (ADR 0167). `none`: full-text search only. `voyage`: Voyage AI (needs `VOYAGE_API_KEY`). `openai`: any server with OpenAI's embeddings API at `EMBEDDINGS_URL`: DeepInfra, OpenAI, or one of your own such as the compose file's `embeddings` profile. Usage is recorded per organization (kind `embedding`). When the server can't answer, search goes on with words alone.",
    section: "Search",
  },
  VOYAGE_API_KEY: {
    schema: z.string().optional(),
    description: "Voyage AI API key, used when `EMBEDDINGS_PROVIDER=voyage`.",
    section: "Search",
    secret: true,
  },
  EMBEDDINGS_URL: {
    schema: z.url().optional(),
    description:
      "With `EMBEDDINGS_PROVIDER=openai`: the base of the embeddings API, requests go to `/embeddings` under it. DeepInfra: `https://api.deepinfra.com/v1/openai`. The compose file's `embeddings` profile: `http://embeddings:8080/v1`. It may be on your own network: only this server calls it.",
    section: "Search",
    example: "https://api.deepinfra.com/v1/openai",
  },
  EMBEDDINGS_API_KEY: {
    schema: z.string().optional(),
    description:
      "The key that embeddings server asks for, sent as `Authorization: Bearer` (with `EMBEDDINGS_PROVIDER=openai`). A server of your own may need none.",
    section: "Search",
    secret: true,
  },
  EMBEDDING_MODEL: {
    schema: z.string().optional(),
    description:
      "Embedding model, with at most 1024 numbers per vector (fewer are padded with zeros). Default: `voyage-3.5` for `voyage`, `Qwen/Qwen3-Embedding-0.6B` for `openai`. Also `Qwen/Qwen3-Embedding-8B`, `BAAI/bge-m3` and `ibm-granite/granite-embedding-311m-multilingual-r2`, or any other the server knows. After a change, each workspace's documents of `EMBEDDINGS_KINDS` get vectors again in the background from the next start; until then search finds them by their words.",
    section: "Search",
  },
  EMBEDDINGS_KINDS: {
    schema: z
      .string()
      .default("context_item")
      .transform((value) =>
        value
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.enum(["message", "context_item", "issue", "file", "wiki", "action"]))),
    description:
      "What gets vectors, comma-separated, from context_item (memories), wiki, file, issue, action and message. The rest is found by its words alone. Messages are most of what is indexed, and their vectors would take most of the disk.",
    section: "Search",
    example: "context_item,wiki,file,issue,action",
  },
  EMBEDDINGS_QUERY_TIMEOUT_MS: {
    schema: z.coerce.number().int().min(100).max(60_000).default(1500),
    description:
      "How long a search waits for its query's vector before it goes on with words alone, in milliseconds. An agent's run searches its memory before it starts, so a run may start this much later. A model on a small CPU may need more.",
    section: "Search",
  },
  EMBEDDINGS_FALLBACK_URL: {
    schema: z.url().optional(),
    description:
      "With `EMBEDDINGS_PROVIDER=openai`, a second server of the same model, optional: a search's query goes to it when the first server fails or hasn't answered within half a second. Documents always get their vectors from the first. Cloudflare Workers AI: `https://api.cloudflare.com/client/v4/accounts/<account id>/ai/v1`. Check with `scripts/embeddings-compare.ts` that both give the same vectors before setting it.",
    section: "Search",
  },
  EMBEDDINGS_FALLBACK_API_KEY: {
    schema: z.string().optional(),
    description: "The key the server at `EMBEDDINGS_FALLBACK_URL` asks for, sent as `Authorization: Bearer`.",
    section: "Search",
    secret: true,
  },
  EMBEDDINGS_FALLBACK_MODEL: {
    schema: z.string().optional(),
    description:
      "What the server at `EMBEDDINGS_FALLBACK_URL` calls `EMBEDDING_MODEL`, when its name differs: `@cf/qwen/qwen3-embedding-0.6b` on Cloudflare Workers AI. Another model is refused at start, and search goes on with the first server alone.",
    section: "Search",
  },
  BRAVE_SEARCH_API_KEY: {
    schema: z.string().optional(),
    description:
      "Brave Search API key (https://brave.com/search/api), optional. Agents' `web_search` uses it first when set. Without it: `SEARXNG_URL` when set, else the agent's own browser on its computer (Google, then Bing or DuckDuckGo), else DuckDuckGo's HTML page, with no key.",
    section: "Search",
    secret: true,
  },
  SEARXNG_URL: {
    schema: z.url().optional(),
    description:
      "Base URL of a SearXNG instance with the JSON format turned on (`search.formats: [html, json]`), optional. Agents' `web_search` uses it when `BRAVE_SEARCH_API_KEY` isn't set. It may be on your own network: only this server calls it.",
    section: "Search",
  },
  GIPHY_API_KEY: {
    schema: z.string().optional(),
    description:
      "GIPHY API key (https://developers.giphy.com), optional. With it, people search and send GIFs in chat and agents may follow a light reply with one; each workspace can turn GIFs off and pick their rating in Settings › GIFs and stickers. The installation's owner can also add it there, on a server that isn't agentes.chat's own. This variable wins over that one. This server searches GIPHY and serves every GIF itself, so browsers and the phone app never talk to GIPHY and the key never leaves the server. With no key: no GIFs anywhere; the agents' own stickers still work.",
    section: "Chat",
    secret: true,
  },
  SPEECH_ENGINES: {
    schema: z.string().optional(),
    description:
      "Speech engines for voice messages, in the order they are tried (ADR 0100): comma-separated, from assemblyai, elevenlabs, soniox, groq, openai, local and deepinfra. Empty: every one with a key, in that order. With none, the microphone stays hidden, unless the installation's owner sets one in Settings.",
    section: "Chat",
    example: "assemblyai,groq",
  },
  ASSEMBLYAI_API_KEY: {
    schema: z.string().optional(),
    description: "AssemblyAI key for voice messages, optional (ADR 0100). The audio goes to AssemblyAI to become text.",
    section: "Chat",
    secret: true,
  },
  ELEVENLABS_API_KEY: {
    schema: z.string().optional(),
    description: "ElevenLabs key for voice messages, optional (ADR 0100). The audio goes to ElevenLabs to become text.",
    section: "Chat",
    secret: true,
  },
  SONIOX_API_KEY: {
    schema: z.string().optional(),
    description: "Soniox key for voice messages, optional (ADR 0100). The audio goes to Soniox to become text.",
    section: "Chat",
    secret: true,
  },
  GROQ_API_KEY: {
    schema: z.string().optional(),
    description: "Groq key for voice messages, optional (ADR 0100). The audio goes to Groq to become text.",
    section: "Chat",
    secret: true,
  },
  OPENAI_SPEECH_API_KEY: {
    schema: z.string().optional(),
    description: "OpenAI key for voice messages, optional (ADR 0100). The audio goes to OpenAI to become text.",
    section: "Chat",
    secret: true,
  },
  DEEPINFRA_API_KEY: {
    schema: z.string().optional(),
    description: "DeepInfra key for voice messages, optional (ADR 0100). The audio goes to DeepInfra to become text.",
    section: "Chat",
    secret: true,
  },
  LOCAL_SPEECH_URL: {
    schema: z.url().optional(),
    description:
      "A speech server of your own that speaks the OpenAI format, for voice messages (ADR 0100): the compose file's `speech` profile (Parakeet, at `http://speech:8000/v1`), Speaches or a local Whisper. The audio stays with you.",
    section: "Chat",
    example: "http://speech:8000/v1",
  },
  LOCAL_SPEECH_MODEL: {
    schema: z.string().optional(),
    description: "The model that speech server loads (default `whisper-1`).",
    section: "Chat",
  },
  LOCAL_SPEECH_API_KEY: {
    schema: z.string().optional(),
    description: "The key that speech server asks for, if it asks for one (sent as `Authorization: Bearer`).",
    section: "Chat",
    secret: true,
  },
  LOCAL_SPEECH_WARM: {
    schema: z
      .stringbool()
      .transform((on) => (on ? "on" : "off") as "on" | "off")
      .default("off"),
    description:
      "`on`: tell that speech server when someone starts recording (`POST <LOCAL_SPEECH_URL>/warm`, with the workspace in `X-Agentes-Org`, as every request to it has), so a model it loads on demand is ready when the recording arrives.",
    section: "Chat",
  },
  VOICE_RETENTION_DAYS: {
    schema: z.coerce.number().int().min(0).default(90),
    description:
      "Days a voice message's recording is kept (ADR 0100). After that its audio is deleted; the message and its words stay. 0 = keep it forever.",
    section: "Chat",
  },
  VOICE_LIMIT_PERSON_MINUTES_PER_DAY: {
    schema: z.coerce.number().int().min(0).default(60),
    description:
      "agentes.chat's own servers: minutes of voice messages one person may send in 24 hours (ADR 0100). 0 = no limit. Never applies on a self-hosted server.",
    section: "Chat",
  },
  VOICE_LIMIT_ORG_MINUTES_PER_MEMBER: {
    schema: z.coerce.number().int().min(0).default(20),
    description:
      "agentes.chat's own servers: minutes of voice messages a workspace may send in 24 hours, per member (ADR 0100). 0 = no limit for the workspace.",
    section: "Chat",
  },
  VOICE_LIMIT_ORG_MIN_MINUTES_PER_DAY: {
    schema: z.coerce.number().int().min(0).default(300),
    description: "agentes.chat's own servers: the least a workspace's limit above may be, however few its members.",
    section: "Chat",
  },
  CONNECTOR_GITHUB_CLIENT_ID: {
    schema: z.string().optional(),
    description:
      "Client id of the GitHub OAuth app used to connect GitHub for agents (not sign-in). Set together with `CONNECTOR_GITHUB_CLIENT_SECRET`. Redirect URI: `{PUBLIC_URL}/api/app/connectors/oauth/callback`. Without it, GitHub can still be connected with an API key.",
    section: "Connectors",
  },
  CONNECTOR_GITHUB_CLIENT_SECRET: {
    schema: z.string().optional(),
    description: "Client secret of the GitHub OAuth app for the GitHub connector.",
    section: "Connectors",
    secret: true,
  },
  GITHUB_APP_ID: {
    schema: z.string().optional(),
    description:
      "Id of the GitHub App agents act as on GitHub (ADR 0156). With `GITHUB_APP_PRIVATE_KEY`, every GitHub call an agent makes (tools, git pushes and fetches) goes with a short installation token for that repository where the workspace installed the app from agentes.chat, so pull requests, issues, comments and commits come from the app's bot; the workspace's own GitHub connection elsewhere. Each token asks only what its tool needs. Permissions: read and write on the repository ones agents use (SELF_HOSTING.md, GitHub as an app), metadata read; on organizations, members read and projects read and write. Without these variables, the server's owner can create the app from Settings › Connectors (GitHub's manifest flow); set here, they win.",
    section: "Connectors",
  },
  GITHUB_APP_PRIVATE_KEY: {
    schema: z
      .string()
      .optional()
      .transform((value, ctx) => {
        if (value === undefined) return value;
        try {
          return parsePemKey(value);
        } catch (error) {
          ctx.addIssue({ code: "custom", message: (error as Error).message });
          return z.NEVER;
        }
      }),
    description: "Private key of that GitHub App: PEM, PEM with `\\n`, or base64 of the PEM file.",
    section: "Connectors",
    secret: true,
  },
  GITHUB_APP_SLUG: {
    schema: z.string().optional(),
    description:
      "URL name of that GitHub App (`github.com/apps/{slug}`). Workspaces install it from the app; only installations made that way are used.",
    section: "Connectors",
  },
  GITHUB_APP_CLIENT_ID: {
    schema: z.string().optional(),
    description:
      "Client id of that GitHub App, with Request user authorization (OAuth) during installation on. Callback URL: `{PUBLIC_URL}/api/app/github-app/callback`. Used to check that the person installing can see the installation.",
    section: "Connectors",
  },
  GITHUB_APP_CLIENT_SECRET: {
    schema: z.string().optional(),
    description: "Client secret of that GitHub App.",
    section: "Connectors",
    secret: true,
  },
  GITHUB_APP_WEBHOOK_SECRET: {
    schema: z.string().optional(),
    description:
      "Webhook secret of that GitHub App. Webhook URL: `{PUBLIC_URL}/api/github-app/webhook` (uninstalls, suspensions and repository changes). Optional: without the webhook, reading the GitHub panel checks the installations with GitHub.",
    section: "Connectors",
    secret: true,
  },
  CONNECTOR_SENTRY_CLIENT_ID: {
    schema: z.string().optional(),
    description:
      "Client id of the Sentry integration used to connect Sentry for agents (not sign-in). Set together with `CONNECTOR_SENTRY_CLIENT_SECRET`. Redirect URI: `{PUBLIC_URL}/api/app/connectors/oauth/callback`. Without it, Sentry can still be connected with an API key.",
    section: "Connectors",
  },
  CONNECTOR_SENTRY_CLIENT_SECRET: {
    schema: z.string().optional(),
    description: "Client secret of the Sentry integration for the Sentry connector.",
    section: "Connectors",
    secret: true,
  },
  CONNECTOR_LINEAR_CLIENT_ID: {
    schema: z.string().optional(),
    description:
      "Client id of the Linear OAuth app used to connect Linear for agents (not sign-in). Set together with `CONNECTOR_LINEAR_CLIENT_SECRET`. Redirect URI: `{PUBLIC_URL}/api/app/connectors/oauth/callback`. Without it, Linear can still be connected with an API key.",
    section: "Connectors",
  },
  CONNECTOR_LINEAR_CLIENT_SECRET: {
    schema: z.string().optional(),
    description: "Client secret of the Linear OAuth app for the Linear connector.",
    section: "Connectors",
    secret: true,
  },
  CONNECTOR_GITLAB_CLIENT_ID: {
    schema: z.string().optional(),
    description:
      "Application ID of this server's GitLab application (gitlab.com › Preferences › Applications, confidential, scopes `api` and `write_repository`), so people connect GitLab by signing in (ADR 0227). Set together with `CONNECTOR_GITLAB_CLIENT_SECRET`. Redirect URI: `{PUBLIC_URL}/api/app/connectors/oauth/callback`. Without it, GitLab connects with an access token, as a GitLab of one's own always does.",
    section: "Connectors",
  },
  CONNECTOR_GITLAB_CLIENT_SECRET: {
    schema: z.string().optional(),
    description: "Secret of the GitLab application for the GitLab connector.",
    section: "Connectors",
    secret: true,
  },
  CONNECTOR_BITBUCKET_CLIENT_ID: {
    schema: z.string().optional(),
    description:
      "Key of this server's Bitbucket OAuth consumer (a workspace's settings › OAuth consumers; permissions: Account read, Repositories write, Pull requests write), so people connect Bitbucket by signing in (ADR 0227). Set together with `CONNECTOR_BITBUCKET_CLIENT_SECRET`. Callback URL: `{PUBLIC_URL}/api/app/connectors/oauth/callback`. Without it, Bitbucket connects with an access token.",
    section: "Connectors",
  },
  CONNECTOR_BITBUCKET_CLIENT_SECRET: {
    schema: z.string().optional(),
    description: "Secret of the Bitbucket OAuth consumer for the Bitbucket connector.",
    section: "Connectors",
    secret: true,
  },
  CONNECTOR_X_CLIENT_ID: {
    schema: z.string().optional(),
    description:
      "OAuth 2.0 client id of this server's X app (console.x.com, type Web App, Automated App or Bot; Read and write), for the X connector (ADR 0170). Set together with `CONNECTOR_X_CLIENT_SECRET`. Callback URL: `{PUBLIC_URL}/api/app/connectors/oauth/callback`. Without it, X isn't offered. Steps: docs/social-apps-checklist.md.",
    section: "Connectors",
  },
  CONNECTOR_X_CLIENT_SECRET: {
    schema: z.string().optional(),
    description: "OAuth 2.0 client secret of this server's X app (not its API key).",
    section: "Connectors",
    secret: true,
  },
  CONNECTOR_X_CALLS_PER_MONTH: {
    schema: z.coerce.number().int().min(0).default(0),
    description:
      "X calls a workspace may make per calendar month (UTC): X bills this server's app per post written and read. At the cap its X tools stop until the next month. 0: no cap.",
    section: "Connectors",
  },
  CONNECTOR_THREADS_APP_ID: {
    schema: z.string().optional(),
    description:
      "Threads app id of this server's Meta app with the Threads use case (its own id, not the main app's), for the Threads connector (ADR 0170). Set together with `CONNECTOR_THREADS_APP_SECRET`. Redirect URI: `{PUBLIC_URL}/api/app/connectors/oauth/callback`; uninstall and delete callbacks: `{PUBLIC_URL}/api/webhooks/meta/deauthorize` and `/api/webhooks/meta/data-deletion`. Without it, Threads isn't offered. Steps: docs/social-apps-checklist.md.",
    section: "Connectors",
  },
  CONNECTOR_THREADS_APP_SECRET: {
    schema: z.string().optional(),
    description: "Threads app secret of this server's Meta app for Threads.",
    section: "Connectors",
    secret: true,
  },
  CONNECTOR_META_ADS_APP_ID: {
    schema: z.string().optional(),
    description:
      "App id of this server's Meta business app (Marketing API), for the Meta Ads connector (ADR 0170). Set together with `CONNECTOR_META_ADS_APP_SECRET` and `CONNECTOR_META_ADS_CONFIG_ID`. Valid OAuth redirect URI: `{PUBLIC_URL}/api/app/connectors/oauth/callback`; deauthorize and data deletion callbacks as for Threads. Without them, Meta Ads isn't offered.",
    section: "Connectors",
  },
  CONNECTOR_META_ADS_APP_SECRET: {
    schema: z.string().optional(),
    description: "App secret of this server's Meta business app for Meta Ads.",
    section: "Connectors",
    secret: true,
  },
  CONNECTOR_META_ADS_CONFIG_ID: {
    schema: z.string().optional(),
    description:
      "Configuration ID of the app's Facebook Login for Business configuration (a system-user token that doesn't expire; ad accounts and Pages).",
    section: "Connectors",
  },
  CONNECTOR_META_ADS_APPROVED: {
    schema: z.stringbool().default(false),
    description:
      "On the agentes.chat Cloud, Meta Ads is listed as coming soon until Meta approves the app. Set to true once it is approved.",
    section: "Connectors",
  },
  CONNECTOR_TIKTOK_CLIENT_KEY: {
    schema: z.string().optional(),
    description:
      "Client key of this server's TikTok for Developers app (Login Kit for Web and the Content Posting API), for the TikTok connector (ADR 0170). Set together with `CONNECTOR_TIKTOK_CLIENT_SECRET`. Redirect URI: `{PUBLIC_URL}/api/app/connectors/oauth/callback`. Without it, TikTok isn't offered.",
    section: "Connectors",
  },
  CONNECTOR_TIKTOK_CLIENT_SECRET: {
    schema: z.string().optional(),
    description: "Client secret of this server's TikTok app.",
    section: "Connectors",
    secret: true,
  },
  MCP_CALLER_IDENTITY: {
    schema: z
      .string()
      .regex(HOST_SECRETS, {
        error:
          "must be host=secret pairs separated by commas, with no spaces: a lower-case host name, and a secret of at least 32 characters",
      })
      .refine((value) => {
        const hosts = value.split(",").map((pair) => pair.slice(0, pair.indexOf("=")));
        return new Set(hosts).size === hosts.length;
      }, "names a host more than once")
      .optional(),
    description:
      "MCP servers of your own that are told, verifiably, who is calling (ADR 0181), as `host=secret` pairs separated by commas: the host name of a server connected by address in Settings › Connectors (lower case, with no scheme, port or path) and a secret of at least 32 characters that the server holds too (`openssl rand -base64 48`). Every tool call an agent makes to that server carries, in the request's `params._meta[\"chat.agentes/caller\"]`, a statement signed with the secret (a JWT, HS256): this instance, the workspace, the agent, the run, the connection and the person the run acts for, good for 60 seconds. With it the server can refuse a call that doesn't come from the workspaces and agents it expects, even one that carries its key. Only over https on the default port; a host that isn't listed gets nothing. Unset (default): no call carries it.",
    section: "Connectors",
    example: "tools.example.com=<output of openssl rand -base64 48>",
    secret: true,
  },
  MCP_FILE_LINKS: {
    schema: z
      .string()
      .regex(FILE_LINKS, {
        error:
          "must be tool=host pairs separated by commas, with no spaces: several hosts of a tool are separated by |, then ;link field;headers field if it has them",
      })
      .optional(),
    description:
      "Tools of MCP servers connected by address that answer with a temporary link to a file (ADR 0275), as `tool=host` entries separated by commas: the tool's name as its server lists it, and the host names its files come from (lower case, `|` between several, and any host a link redirects to). That opens the links the server marks as such (MCP's `resource_link`). For a tool that writes its link in a JSON answer, the field that holds it follows, and then the one beside it with the headers the link needs, if any: `tool=host;link_field;headers_field`. Each file is fetched at once over https and kept in the workspace's Drive, and the agent gets its id; the rest of the answer is shown without any link and without the headers field. List a tool only if its server doesn't repeat a header's value elsewhere: that would be shown. Any other tool's links are left as they are, unopened. Unset (default): no link is opened.",
    section: "Connectors",
    example:
      "get_report=files.example.com|storage.example.net;download_url,get_document=docs.example.org;url;url_headers",
  },
  MILLIONSEND_API_KEY: {
    schema: z.string().optional(),
    description:
      "MillionSend API key (transactional email: invitations, password reset, email verification, budget and approval alerts). Without it or `SMTP_URL`, emails are written to the log instead of sent, and password reset and email verification stay off.",
    section: "Email",
    secret: true,
  },
  MILLIONSEND_API_URL: {
    schema: z.url().default("https://api.millionsend.com"),
    description:
      "Base URL of the email API used with `MILLIONSEND_API_KEY`. Any Resend-compatible API works (Resend, a self-hosted MillionSend).",
    section: "Email",
  },
  SMTP_URL: {
    // Parsed, not only prefix-checked: nodemailer prints a URL it can't parse, password included, then throws at boot.
    schema: z
      .url({
        protocol: /^smtps?$/,
        error: "must be an smtp:// or smtps:// URL, with any / # ? in the user and password percent-encoded",
      })
      .optional(),
    description:
      "SMTP server for transactional email when `MILLIONSEND_API_KEY` is not set: `smtps://` for implicit TLS (port 465), `smtp://` for STARTTLS (port 587), which is then required; `?requireTLS=false` at the end allows a relay without TLS on a trusted network. Percent-encode special characters in the user and password.",
    section: "Email",
    example: "smtps://user:password@smtp.example.com:465",
    secret: true,
  },
  EMAIL_FROM: {
    schema: z.string().optional(),
    description:
      "Sender of transactional emails, e.g. `agentes.chat <ping@example.com>` (its domain must be verified with your email provider). Default: `agentes.chat <ping@HOST>`, HOST being the host of `PUBLIC_URL`. On agentes.chat Cloud (https://app.agentes.chat): `agentes.chat <ping@agentes.chat>`.",
    section: "Email",
  },
  EMAIL_ART: {
    schema: z.enum(["auto", "attach"]).default("auto"),
    description:
      "Where emails get their pictures. `auto`: from this server's `/email/` when its address is public, else attached to each message. `attach`: always attached, for a server that people outside can't open.",
    section: "Email",
  },
  NINETILE_API_KEY: {
    schema: z.string().optional(),
    description:
      "Optional hCaptcha recovery provider. Only this server's worker sends the public site key and page URL to Ninetile; the runner and model never receive this credential. Without a provider, browser verification keeps its manual handoff.",
    section: "Agents",
    secret: true,
  },
  CAPMONSTER_API_KEY: {
    schema: z.string().optional(),
    description:
      "Optional reCAPTCHA/Turnstile recovery provider. The workspace still needs its own provider policy, explicit sites, agent grant and spending allowance.",
    section: "Agents",
    secret: true,
  },
  IMAGETYPERZ_API_KEY: {
    schema: z.string().optional(),
    description:
      "Optional fallback CAPTCHA recovery provider, used after the configured first provider when the workspace policy enables that fallback.",
    section: "Agents",
    secret: true,
  },
  CAPTCHA_SOLVER_URL: {
    schema: z.url().optional(),
    description:
      "Optional HTTPS base URL of a custom or managed CAPTCHA solver implementing the public submit/poll/cancel contract under `/v1/captcha`. An alternative to the direct provider adapters; never called by the browser or runner.",
    section: "Agents",
    example: "https://solver.example.com",
  },
  CAPTCHA_SOLVER_API_KEY: {
    schema: z.string().optional(),
    description: "Bearer credential for `CAPTCHA_SOLVER_URL`, kept only on this server.",
    section: "Agents",
    secret: true,
  },
  CAPTCHA_BLOCKED_DOMAINS: {
    schema: z
      .preprocess(
        (value) =>
          typeof value === "string"
            ? value
                .split(",")
                .map((entry) => entry.trim())
                .filter(Boolean)
            : value,
        z.array(z.string()),
      )
      .default([]),
    description:
      "Operator-only comma-separated domains (`example.com` includes subdomains) or HTTPS URL prefixes where automatic CAPTCHA recovery is disabled. Empty by default; never exposed to workspace users or agents.",
    section: "Agents",
    example: "accounts.example.com,https://checkout.example.com/sensitive",
  },
  CAPTCHA_SOLVER_MAX_CHARGE_NANO_USD: {
    schema: z.coerce.number().int().min(1).max(2_000_000_000).default(2_000_000),
    description:
      "Most one custom solver attempt may charge, in nano-USD. Reserved before submission; the monthly workspace allowance is separate and never raised by this setting.",
    section: "Agents",
  },
  CLI_RELEASES: {
    schema: z.stringbool().default(true),
    description:
      "Whether connected computers follow each coding CLI's vendor releases (ADR 0327): an hourly job reads them from each vendor's download site and sends a new one to every computer once its hashes are confirmed. A failure on the way, or a rise in failed turns after, is an error report (`SENTRY_DSN`). A computer is never sent a version older than this server's own pins, and its runner never switches to a version older than the one it runs: turning this off, or holding a release, only stops it from reaching more computers. Off: no vendor is read, and computers are sent the pins this server was built with.",
    section: "Agents",
  },
  CLI_CHANNEL: {
    schema: z.enum(["stable", "latest"]).default("stable"),
    description:
      "Which of Claude Code's release channels `CLI_RELEASES` follows: `stable`, what its installer gives by default, or `latest`, its newest build, often days ahead (a new model that needs the newest Claude Code reaches computers when `stable` has it). The other CLIs have one channel.",
    section: "Agents",
  },
  COMPOSIO_API_KEY: {
    schema: z.string().optional(),
    description:
      "Composio project API key: Gmail and Outlook mailboxes for agents (ADR 0038) and the connectors that go through Composio, Google Drive, Slack and more (ADR 0107). Without it, Gmail and Outlook don't appear among the email connectors and those services are unavailable; IMAP mailboxes still work.",
    section: "Composio",
    secret: true,
  },
  COMPOSIO_WEBHOOK_SECRET: {
    schema: z.string().optional(),
    description:
      "Signing secret of the Composio webhook subscription (Standard Webhooks). Point the subscription at `{PUBLIC_URL}/api/webhooks/composio`. Without it, routines can't wake on new Gmail/Outlook mail, and an expired connector account is only noticed when a call fails.",
    section: "Composio",
    secret: true,
  },
  COMPOSIO_GMAIL_AUTH_CONFIG_ID: {
    schema: z.string().optional(),
    description:
      "Composio auth config for Gmail (`ac_…`). Optional: without it, one using Composio's managed Google app is created on first use. Set it to use our own Google OAuth app (white label).",
    section: "Composio",
  },
  COMPOSIO_OUTLOOK_AUTH_CONFIG_ID: {
    schema: z.string().optional(),
    description:
      "Composio auth config for Outlook (`ac_…`). Optional: without it, one using Composio's managed Microsoft app is created on first use.",
    section: "Composio",
  },
  COMPOSIO_AUTH_CONFIGS: {
    schema: z
      .string()
      .regex(/^\s*([a-z0-9_]+\s*=\s*ac_[A-Za-z0-9_-]+\s*)(,\s*[a-z0-9_]+\s*=\s*ac_[A-Za-z0-9_-]+\s*)*$/, {
        error: "must be toolkit=ac_… pairs separated by commas",
      })
      .optional(),
    description:
      "Composio auth configs for connectors, as `toolkit=ac_…` pairs separated by commas: an OAuth app of your own made in Composio's dashboard, or a white label. Each one wins over Composio's own app for its toolkit.",
    section: "Composio",
    example: "googledrive=ac_abc123,slack=ac_def456",
  },
  COMPOSIO_CALLS_PER_MONTH: {
    schema: z.coerce.number().int().min(0).default(0),
    description:
      "Composio tool calls a workspace may make per calendar month (UTC), connectors and mailboxes together; at the cap its Composio tools stop until the next month and its admins are told. 0: no cap (a self-hosted server pays its own Composio project).",
    section: "Composio",
  },
  MAIL_IMAP_ENABLED: {
    schema: z.stringbool().default(true),
    description: "IMAP/SMTP mailboxes for agents (iCloud, hosting providers, any server). `false` hides them.",
    section: "Email for agents",
  },
  MAIL_POLL_SECONDS: {
    schema: z.coerce.number().int().min(60).max(3600).default(300),
    description: "How often IMAP folders watched by routines are checked for new mail.",
    section: "Email for agents",
  },
  AGENT_MAIL_API_KEY: {
    schema: z.string().optional(),
    description:
      "Gives every agent an email address of its own, through MillionSend (its cloud, or a server of yours): a full access API key, not limited to a domain or an inbox. It goes with `AGENT_MAIL_API_URL`, `AGENT_MAIL_WEBHOOK_SECRET` and `AGENT_MAIL_DOMAIN`: set all four or none.",
    section: "Email for agents",
    secret: true,
  },
  AGENT_MAIL_API_URL: {
    schema: z.url({ protocol: /^https?$/ }).optional(),
    description:
      "Address of that MillionSend's API, the same as its own `PUBLIC_API_URL`: emails' files are only downloaded from there, so an internal address brings the emails and none of their files.",
    section: "Email for agents",
    example: "https://api.millionsend.com",
  },
  AGENT_MAIL_WEBHOOK_SECRET: {
    schema: z.string().optional(),
    description:
      "Signing secret of the MillionSend webhook that tells this server about agents' email. Point it at `{PUBLIC_URL}/api/webhooks/agent-mail`, for the events `inbox.email.received`, `inbox.email.quarantined`, `email.delivered`, `email.bounced` and `email.complained`.",
    section: "Email for agents",
    secret: true,
  },
  AGENT_MAIL_DOMAIN: {
    schema: z
      .string()
      .regex(new RegExp(`^${HOST_NAME}$`), "must be a lower-case domain name such as agents.example.com")
      .optional(),
    description:
      "Domain the agents' addresses are under, each workspace on a name of its own (`ada@acme.agents.example.com`): verified in that MillionSend, with receiving on and inboxes allowed on its subdomains. It needs an MX record for `*.agents.example.com`, not only for `agents.example.com`. Use one that has no other mailboxes.",
    section: "Email for agents",
    example: "agents.example.com",
  },
  AGENT_MAIL_ONLY_ORGS: {
    schema: z
      .string()
      .optional()
      .transform((value) =>
        value
          ?.split(",")
          .map((entry) => entry.trim().toLowerCase())
          .filter(Boolean),
      )
      .pipe(z.array(z.uuid()).optional()),
    description:
      "While you try it out: only the workspaces with these ids (separated by commas) have email addresses for agents. Unset (default): every workspace.",
    section: "Email for agents",
    example: "7eeb9517-aed7-40d7-ad65-500be42ed147",
  },
  AGENT_MAIL_NEW_ADDRESSES: {
    schema: z
      .stringbool()
      .transform((on) => (on ? "on" : "off") as "on" | "off")
      .default("on"),
    description:
      "Every agent gets an email address by itself. `off`: no agent does, new or old, until this is on again. Addresses there are keep working, and an agent whose email a person turns on still gets one. A copy of an agent made meanwhile has its email off until a person turns it on.",
    section: "Email for agents",
  },
  AGENT_MAIL_OWN_DOMAIN_ORGS: {
    schema: commaList(
      (entry) => entry === "*" || z.uuid().safeParse(entry).success,
      "must be workspace ids separated by commas, or *",
      (entry) => entry.toLowerCase(),
    ),
    description:
      "Which workspaces may put their agents' addresses on a domain of their own (`ada@example.com`): their ids, separated by commas, or `*` for every one. Unset (default): none. Each such domain is added to the MillionSend team of `AGENT_MAIL_API_KEY`, and counts toward what that team may have.",
    section: "Email for agents",
    example: "*",
  },
  EMAIL_REPLY_TO: {
    schema: z.string().optional(),
    description: "Optional Reply-To address for transactional emails.",
    section: "Email",
  },
  APPROVAL_REMINDER_HOURS: {
    schema: z.coerce.number().min(0.25).max(23).default(4),
    description: "Email approvers a digest of requests still waiting after this many hours (requests expire at 24 h).",
    section: "Email",
  },
  FIREBASE_SERVICE_ACCOUNT: {
    schema: ServiceAccountKey,
    description:
      "Android pushes straight to Firebase Cloud Messaging: the JSON key of a service account of the Firebase project the Android app is built with (Firebase console › Project settings › Service accounts), as the file's contents or base64 of the file. Only for a server that sends with its own Firebase project (`PUSH_SENDER`) or runs the push relay (`PUSH_RELAY_SERVE`); the app from the stores is reached through the relay.",
    section: "Push",
    secret: true,
  },
  APNS_KEY: {
    schema: z
      .string()
      .optional()
      .transform((value, ctx) => {
        if (value === undefined) return value;
        try {
          const pem = parsePemKey(value);
          if (!pem.includes("BEGIN PRIVATE KEY")) throw new Error("must be the .p8 key (-----BEGIN PRIVATE KEY-----)");
          return pem;
        } catch (error) {
          ctx.addIssue({ code: "custom", message: (error as Error).message });
          return z.NEVER;
        }
      }),
    description:
      "iPhone pushes straight to Apple (APNs): an APNs auth key (the .p8 file from the Apple Developer account › Keys, with the Apple Push Notifications service on) as PEM, PEM with `\\n` for newlines, or base64 of the file. Set it with `APNS_KEY_ID` and `APNS_TEAM_ID`. Only for a server that sends to an iPhone app signed by its own Apple team (`PUSH_SENDER`) or runs the push relay (`PUSH_RELAY_SERVE`); the app from the App Store is reached through the relay.",
    section: "Push",
    secret: true,
  },
  APNS_KEY_ID: {
    schema: z
      .string()
      .regex(/^[A-Z0-9]{10}$/, "must be the 10-character id of the APNs key")
      .optional(),
    description: "The id of `APNS_KEY` (10 characters, shown beside the key in the Apple Developer account).",
    section: "Push",
    example: "ABC123DEFG",
  },
  APNS_TEAM_ID: {
    schema: z
      .string()
      .regex(/^[A-Z0-9]{10}$/, "must be the 10-character Apple team id")
      .optional(),
    description: "The Apple Developer team that owns `APNS_KEY` and the iPhone app (10 characters).",
    section: "Push",
    example: "XYZ987WVUT",
  },
  APNS_APP_IDS: {
    schema: z
      .string()
      .default("chat.agentes.app,chat.agentes.app.preview,chat.agentes.app.development")
      .transform((value, ctx) => {
        const ids = value
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean);
        const bad = ids.find((id) => !/^[A-Za-z][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+){1,10}$/.test(id) || id.length > 155);
        if (ids.length === 0 || bad !== undefined) {
          ctx.addIssue({ code: "custom", message: `must be bundle ids separated by commas${bad ? ` (${bad})` : ""}` });
          return z.NEVER;
        }
        return ids;
      }),
    description:
      "The iPhone apps (bundle ids, separated by commas) this server pushes to with `APNS_KEY`; a push for any other is refused, since one key signs for every app of its team. The first is used for a phone that didn't say which app it runs.",
    section: "Push",
  },
  PUSH_SENDER: {
    schema: z.enum(["auto", "direct", "relay", "off"]).default("auto"),
    description:
      "How pushes to the phone app are sent, each platform on its own. `auto` (default): Android straight to Firebase when `FIREBASE_SERVICE_ACCOUNT` is set and iPhones straight to Apple when `APNS_KEY` is, else through the push relay (the server that is the relay itself sends none for a platform without its credentials). `relay`: through the agentes.chat push relay (`PUSH_RELAY_URL`), which is what lets the app from the stores get this server's pushes; the server registers itself there on its first push, no account needed, and each push's text passes through it. `direct`: straight to Firebase with `FIREBASE_SERVICE_ACCOUNT` and to Apple with `APNS_KEY`, for an app built with your own Firebase project and Apple team. `off`: no phone pushes.",
    section: "Push",
  },
  PUSH_RELAY_URL: {
    schema: z
      .url()
      .refine((u) => u.startsWith("https://"), "must be an https URL")
      .default("https://app.agentes.chat/api/push-relay/v1"),
    description:
      "The push relay phone pushes go through with `PUSH_SENDER=relay` (or `auto` without the platform's own credentials).",
    section: "Push",
  },
  PUSH_RELAY_SERVE: {
    schema: z
      .stringbool()
      .transform((on) => (on ? "on" : "off") as "on" | "off")
      .default("off"),
    description:
      "Runs the push relay at `/api/push-relay/v1` for other installations' phone pushes, sent with this server's `FIREBASE_SERVICE_ACCOUNT` (Android) and `APNS_KEY` (iPhone): agentes.chat's own servers. `on` with neither serves nothing.",
    section: "Push",
  },
  WEB_PUSH: {
    schema: z
      .stringbool()
      .transform((on) => (on ? "on" : "off") as "on" | "off")
      .default("on"),
    description:
      "Push notifications to browsers (Web Push), for people who turn them on in the web app. Nothing to set up: the server makes its own key pair on first use and keeps it in the database. `off` turns it off.",
    section: "Push",
  },
  WEB_PUSH_VAPID_PUBLIC_KEY: {
    schema: z
      .string()
      .regex(/^[A-Za-z0-9_-]{86,88}={0,2}$/, "must be a base64url P-256 public key (65 bytes)")
      .optional(),
    description:
      "Pins the Web Push key pair (VAPID public key, base64url) instead of the one the server makes; set it with `WEB_PUSH_VAPID_PRIVATE_KEY`. Changing it makes every browser subscribe again.",
    section: "Push",
  },
  WEB_PUSH_VAPID_PRIVATE_KEY: {
    schema: z
      .string()
      .regex(/^[A-Za-z0-9_-]{42,44}={0,2}$/, "must be a base64url P-256 private key (32 bytes)")
      .optional(),
    description: "The private half of `WEB_PUSH_VAPID_PUBLIC_KEY` (base64url).",
    section: "Push",
    secret: true,
  },
  FILES_DIR: {
    // `/data/files`, or on Windows (the desktop app's server) `C:\…` or `\\server\share\…`.
    schema: z
      .string()
      .regex(/^(\/|[A-Za-z]:[\\/]|\\\\)/, "must be an absolute path")
      .optional(),
    description:
      "Absolute path of a folder on this server's disk for platform file storage (Drive files, uploads, photos), used when the `S3_*` bucket is not set. Without either, files are stored in Postgres. Choose before the first upload: files stay in the store they were written to.",
    section: "Storage",
    example: "/data/files",
  },
  MAX_FILE_MB: {
    schema: z.coerce.number().int().min(1).max(102_400).optional(),
    description:
      "The largest file people and agents may add, in MB. Files over 8 MB go up in parts, straight to the bucket where browsers reach it, so this server never holds one whole. Unset: 10240 (10 GB) with a bucket or `FILES_DIR`, 1024 when files are stored in Postgres.",
    section: "Storage",
    example: "10240",
  },
  S3_ENDPOINT: {
    schema: z.url().optional(),
    description:
      "S3-compatible endpoint for platform file storage (artifacts, uploads), e.g. a Cloudflare R2 endpoint. Used when S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are all set.",
    section: "Storage",
    example: "https://<account>.r2.cloudflarestorage.com",
  },
  S3_REGION: {
    schema: z.string().default("auto"),
    description: "Region of the platform bucket (`auto` for R2).",
    section: "Storage",
  },
  S3_BUCKET: {
    schema: z.string().optional(),
    description: "Bucket for platform file storage. Each organization gets its own key prefix; objects stay private.",
    section: "Storage",
  },
  S3_ACCESS_KEY_ID: {
    schema: z.string().optional(),
    description: "Access key id for the platform bucket.",
    section: "Storage",
  },
  S3_SECRET_ACCESS_KEY: {
    schema: z.string().optional(),
    description: "Secret access key for the platform bucket.",
    section: "Storage",
    secret: true,
  },
  S3_PATH_STYLE: {
    schema: z.stringbool().default(false),
    description:
      "Path-style bucket URLs (`https://endpoint/bucket/key`), for MinIO, Garage and similar stores. Off: virtual-hosted URLs (`https://bucket.endpoint/key`), as R2 and AWS expect.",
    section: "Storage",
  },
  S3_PRESIGNED_URLS: {
    schema: z.stringbool().default(true),
    description:
      "Browsers and the apps download files of the platform bucket straight from it, by short-lived presigned links the server hands out after its own checks (videos and downloads; previews still come through the server), and send it big files in parts the same way (the bucket's CORS must allow `PUT` from this server's address, else the parts come through the server). Only for an `https` `S3_ENDPOINT`: an `http` one is never linked to. Set to `false` when browsers can't reach `S3_ENDPOINT` (a bucket on a private network): the server then sends every file itself.",
    section: "Storage",
  },
  HOST_COMPUTER_TOKEN: {
    schema: z
      .string()
      .min(32, "must be at least 32 characters. Generate one with `openssl rand -base64 48`")
      .optional(),
    description:
      "Makes the machine this server runs on a computer for its agents: `agentes-runner host` on it, with the same token, joins the organizations the installation's first account made and is an owner or admin of (one computer per organization). Can't be set with `ALLOW_SIGNUP=true` or `MACHINE_PROVISIONING=external`. Unset: off.",
    section: "Sandbox",
    example: "<output of openssl rand -base64 48>",
    secret: true,
  },
  DESKTOP_RELEASES_TOKEN: {
    schema: z.string().optional(),
    description:
      "Fine-grained GitHub token (read-only contents) for the repository that publishes the desktop app's releases and the server's. The server reads the latest `desktop-v*` release with it (`/api/desktop/latest`, `/api/desktop/download/...`), and the packages that run agentes.chat without Docker from the latest `v*` one (`/api/native/latest`, `/api/native/download/...`). Unset: those endpoints answer 404.",
    section: "Sandbox",
    secret: true,
  },
  DESKTOP_RELEASES_REPO: {
    schema: z
      .string()
      .regex(/^[\w.-]+\/[\w.-]+$/, "must be owner/repo")
      .default("agentes-chat/agentes-chat"),
    description:
      "GitHub repository (`owner/repo`) whose releases tagged `desktop-v<version>` hold the desktop app, and `v<version>` the packages without Docker.",
    section: "Sandbox",
  },
  OPERATOR_API_TOKEN: {
    schema: z
      .string()
      .min(32, "must be at least 32 characters. Generate one with `openssl rand -base64 48`")
      .optional(),
    description:
      "Turns on the operator API (ADR 0056): a second listener on `OPERATOR_API_PORT` that serves `/api/operator/v1` to your own automation, called with this value as `Authorization: Bearer`. It reaches every workspace and account on the instance, so never publish that port or put it behind your reverse proxy. While it is set the server also keeps 90 days of events for it (sign-ups, sign-ins with their IP address, workspaces, agents, runs; metadata only). Unset (default): nothing listens there and nothing is recorded. Generate with `openssl rand -base64 48`.",
    section: "Operator",
    example: "<output of openssl rand -base64 48>",
    secret: true,
  },
  OPERATOR_API_READ_TOKEN: {
    schema: z
      .string()
      .min(32, "must be at least 32 characters. Generate one with `openssl rand -base64 48`")
      .optional(),
    description:
      "A second token for the operator API that only reads, for a caller that looks things up and changes nothing: accepted for `GET` requests alone, and never under `/review` (what a run or task did). Anything else it asks for is refused (403). It still reads every workspace's and account's names, emails and IP addresses, so keep it as private as the other. Needs `OPERATOR_API_TOKEN` and must differ from it. Unset (default): only `OPERATOR_API_TOKEN` is accepted. Generate with `openssl rand -base64 48`.",
    section: "Operator",
    example: "<output of openssl rand -base64 48>",
    secret: true,
  },
  OPERATOR_API_REVEAL_TOKEN: {
    schema: z
      .string()
      .min(32, "must be at least 32 characters. Generate one with `openssl rand -base64 48`")
      .optional(),
    description:
      "A third token for the operator API, for the one thing the other two never do: read a single piece of what a workspace wrote (a message, a step of a run, an agent's instructions), one at a time, with a stated reason, for a member who asked for help or to diagnose a run that failed or got stuck (`POST /reveal/...`, ADR 0056). Every such read is recorded first and shows in that workspace's audit log. Leave it unset unless a tool of yours needs it: setting it makes you a reader of your workspaces' content, which you must tell them, and makes the server keep what members write in the feedback form for 90 days. Needs `OPERATOR_API_TOKEN` and must differ from it and from `OPERATOR_API_READ_TOKEN`. Unset (default): every path under `/reveal` answers 403 and none of those words are kept. Generate with `openssl rand -base64 48`.",
    section: "Operator",
    example: "<output of openssl rand -base64 48>",
    secret: true,
  },
  OPERATOR_API_PORT: {
    schema: z.coerce.number().int().min(1).max(65535).default(3001),
    description:
      "Port of the operator API's listener, on the same `HOST`; only with `OPERATOR_API_TOKEN`, `SURFACE_BRIDGE_TOKEN` or `VOICE_BRIDGE_TOKEN`. The compose file doesn't publish it: containers on the same Docker network reach it as `agentes:3001`.",
    section: "Operator",
  },
  SURFACE_BRIDGE_TOKEN: {
    schema: z
      .string()
      .min(32, "must be at least 32 characters. Generate one with `openssl rand -base64 48`")
      .optional(),
    description:
      "Turns on the bridge for an outside chat surface (ADR 0187): `/api/surface/v1` on the operator API's listener (`OPERATOR_API_PORT`), called with this value as `Authorization: Bearer` by a separate service of yours that carries people's messages between a chat app and their DM with the workspace's assistant. It can post as any linked person into that DM and read every reply sent to linked people, so never publish that port or put it behind your reverse proxy. It opens nothing under `/api/operator/v1`, and the operator tokens don't open the bridge. Needs `SURFACE_NAME` and `SURFACE_OPEN_URL`, and must differ from every operator token. Unset (default): no bridge, nothing recorded, no row in the apps. Generate with `openssl rand -base64 48`.",
    section: "Chat surfaces",
    example: "<output of openssl rand -base64 48>",
    secret: true,
  },
  VOICE_SERVICE_URL: {
    schema: z.url().optional(),
    description:
      "Turns on calls with agents (ADR 0298): the address of a voice service that hosts the calls' media and gives agents a voice. The server asks it which workspaces may call, opens a room per call and invites agents. It must speak the voice-service protocol in the ADR. Needs `VOICE_SERVICE_TOKEN` and `VOICE_BRIDGE_TOKEN`. Unset (default): no calls, and nothing about them shows in the apps.",
    section: "Chat",
    example: "http://voice.internal:7890",
  },
  VOICE_SERVICE_TOKEN: {
    schema: z
      .string()
      .min(32, "must be at least 32 characters. Generate one with `openssl rand -base64 48`")
      .optional(),
    description:
      "What the server sends the voice service as `Authorization: Bearer`. Only with `VOICE_SERVICE_URL`. Generate with `openssl rand -base64 48`.",
    section: "Chat",
    example: "<output of openssl rand -base64 48>",
    secret: true,
  },
  VOICE_BRIDGE_TOKEN: {
    schema: z
      .string()
      .min(32, "must be at least 32 characters. Generate one with `openssl rand -base64 48`")
      .optional(),
    description:
      "What the voice service sends back as `Authorization: Bearer` to `/api/voice/v1` on the operator API's listener (`OPERATOR_API_PORT`): what was said in a call, who came and went, an agent's spoken answers and the work it hands over. It opens nothing else there, and no other token opens it. Only with `VOICE_SERVICE_URL`, and must differ from every other token. Generate with `openssl rand -base64 48`.",
    section: "Chat",
    example: "<output of openssl rand -base64 48>",
    secret: true,
  },
  VOICE_REPLY_URL: {
    schema: z.url().optional(),
    description:
      "The calls' reply model (ADR 0298): the base address of an endpoint speaking `VOICE_REPLY_STYLE`'s API that agents' spoken answers in calls, the choice of who answers each turn (`VOICE_WHO_MODEL`) and the calls' recaps use, ahead of the workspace's own models, so a workspace with no API key of its own can still talk in a call. Only calls use it: never the chat's routing, agents' runs or anything else, and workspaces are never offered it. Each call goes through the Model Gateway and is recorded with the workspace and the agent at `VOICE_REPLY_PRICES`. On agentes.chat Cloud it must be a public https address, like workspaces' own endpoints. Needs `VOICE_REPLY_API_KEY`, `VOICE_REPLY_MODEL` and `VOICE_REPLY_PRICES`. Unset (default): calls use the workspace's own models.",
    section: "Chat",
    example: "https://api.example.com/v1",
  },
  VOICE_REPLY_STYLE: {
    schema: z.enum(["openai", "anthropic"]).optional(),
    description:
      "The API the calls' reply model endpoint speaks, as for workspaces' own endpoints: `openai` (default), Chat Completions, with `VOICE_REPLY_URL` the address requests go to `/chat/completions` under, version path included (`https://api.example.com/v1`); or `anthropic`, the Messages API, with `VOICE_REPLY_URL` the address without `/v1` (`https://api.example.com`; requests go to `/v1/messages`), which caches the prompt and turns thinking off for spoken answers where the model allows. Only with `VOICE_REPLY_URL`.",
    section: "Chat",
    example: "openai",
  },
  VOICE_REPLY_API_KEY: {
    schema: z.string().min(1).optional(),
    description:
      "The key the calls' reply model endpoint asks for, sent as `Authorization: Bearer` (`openai`) or `x-api-key` (`anthropic`). Only with `VOICE_REPLY_URL`.",
    section: "Chat",
    secret: true,
  },
  VOICE_REPLY_MODEL: {
    schema: z.string().trim().min(1).max(200).optional(),
    description: "The model id sent to the calls' reply model endpoint. Only with `VOICE_REPLY_URL`.",
    section: "Chat",
  },
  VOICE_REPLY_PRICES: {
    schema: tokenPrices.optional(),
    description:
      "What the calls' reply model costs, in US dollars per million tokens: input, then output, then optionally a cache read and a cache write, comma-separated. Its calls' usage is recorded at these prices. Without the cache prices, the `anthropic` style records a cache read at a tenth of the input price and a cache write at 1.25 times it (that API's 5-minute cache), and the `openai` style both at the input price. Only with `VOICE_REPLY_URL`.",
    section: "Chat",
    example: "0.1,0.4",
  },
  VOICE_TALK_MODEL: {
    schema: z.string().trim().min(1).max(200).optional(),
    description:
      "A stronger model for agents' spoken answers in calls alone (ADR 0298), by the id sent to the calls' reply model endpoint: same address, API and key (`VOICE_REPLY_*`). Who answers each turn and the recaps stay on `VOICE_REPLY_MODEL`. It may think before it speaks, so its answers get a higher output cap. Set together with `VOICE_TALK_PRICES`; needs `VOICE_REPLY_URL`. Unset (default): spoken answers use `VOICE_REPLY_MODEL`.",
    section: "Chat",
  },
  VOICE_TALK_PRICES: {
    schema: tokenPrices.optional(),
    description:
      "What `VOICE_TALK_MODEL` costs, as `VOICE_REPLY_PRICES`: its answers' usage is recorded at these prices and told to the voice service, which counts them in the workspace's voice time. Give all four when its cache prices aren't the ones `VOICE_REPLY_PRICES` assumes. Only with `VOICE_TALK_MODEL`.",
    section: "Chat",
    example: "2,8,0.2,2.5",
  },
  VOICE_WHO_MODEL: {
    schema: z.enum(["reply", "router"]).optional(),
    description:
      "Which model decides who answers each person's turn in a call (ADR 0298), in the workspaces the voice service's `ownAiOrgs` leaves out: in the others the agents' own AI decides, never the server's. `reply`, the calls' reply model (`VOICE_REPLY_*`, else the workspace's small model), or `router`, the router's fast judge. Each decision goes through the Model Gateway, recorded as router usage with the workspace and the agent. No answer in time means no agent answers that turn. Default: `reply`. `router` needs a calibrated router judge.",
    section: "Chat",
    example: "reply",
  },
  MEETING_CALENDAR_ADDRESS: {
    schema: z
      .email()
      .transform((e) => e.toLowerCase())
      .optional(),
    description:
      "The Google account people invite to a calendar event to have the assistant come to that meeting (ADR 0298). Whoever organizes the event, when that address is their confirmed one here, or else whoever here accepted it, is asked in their own chat before it goes. The server reads that account's calendar every minute. Only on agentes.chat Cloud, the one that sends the assistant to outside meetings. Set together with `MEETING_CALENDAR_KEY`; needs `VOICE_SERVICE_URL`. Unset (default): invitations do nothing.",
    section: "Chat",
    example: "assistant@example.com",
  },
  MEETING_CALENDAR_KEY: {
    schema: ServiceAccountKey,
    description:
      "The JSON key of a Google service account that may act as `MEETING_CALENDAR_ADDRESS` (domain-wide delegation, scope `https://www.googleapis.com/auth/calendar.events`), as the file's contents or base64 of the file. Only with `MEETING_CALENDAR_ADDRESS`.",
    section: "Chat",
    secret: true,
  },
  MEETING_GOOGLE_ADDRESS: {
    schema: z
      .email()
      .transform((e) => e.toLowerCase())
      .optional(),
    description:
      "The Google account the assistant is in Google Meet with (ADR 0298): as it, this server asks Google which Google account is behind each person of a meeting the assistant is in, and so recognises the members of the workspace there. Only on agentes.chat Cloud, the one that sends the assistant to outside meetings. Set together with `MEETING_GOOGLE_KEY`; needs `VOICE_SERVICE_URL`, and does nothing without `GOOGLE_CLIENT_ID`. Unset (default): nobody is recognised in a meeting.",
    section: "Chat",
    example: "assistant@example.com",
  },
  MEETING_GOOGLE_KEY: {
    schema: ServiceAccountKey,
    description:
      "The JSON key of a Google service account that may act as `MEETING_GOOGLE_ADDRESS` (domain-wide delegation, scope `https://www.googleapis.com/auth/meetings.space.readonly`), as the file's contents or base64 of the file. Only with `MEETING_GOOGLE_ADDRESS`.",
    section: "Chat",
    secret: true,
  },
  SURFACE_NAME: {
    schema: z.string().trim().min(1).max(32).optional(),
    description:
      "The chat surface's name as people and the assistant read it, in settings and in the assistant's instructions. Only with `SURFACE_BRIDGE_TOKEN`. Its lower-cased form is what stored links are keyed by: changing it (even its capitals) ends every link, silently.",
    section: "Chat surfaces",
    example: "Example Chat",
  },
  SURFACE_OPEN_URL: {
    schema: z
      .url({ protocol: /^https$/ })
      .refine((url) => url.split("{text}").length === 2, "must hold {text} once")
      .optional(),
    description:
      "An `https://` address that opens a chat with the surface's account with a text already typed: `{text}` (once) is replaced by the linking code. Only with `SURFACE_BRIDGE_TOKEN`.",
    section: "Chat surfaces",
    example: "https://chat.example.com/open?text={text}",
  },
  SURFACE_ONLY: {
    schema: z
      .string()
      .optional()
      .transform((value) =>
        value
          ?.split(",")
          .map((entry) => entry.trim().toLowerCase())
          .filter(Boolean),
      )
      .pipe(z.array(z.email()).optional()),
    description:
      "While you try the surface out: only the accounts with these emails (separated by commas) may link it; nobody else sees its row. Only with `SURFACE_BRIDGE_TOKEN`. Unset (default): everyone may.",
    section: "Chat surfaces",
    example: "you@example.com",
  },
  SURFACES: {
    schema: z
      .string()
      .optional()
      .transform((value, ctx) => {
        if (value === undefined || !value.trim()) return undefined;
        try {
          return JSON.parse(value) as unknown;
        } catch {
          ctx.addIssue({ code: "custom", message: "must be a JSON array" });
          return z.NEVER;
        }
      })
      .pipe(
        z
          .array(
            z
              .object({
                token: z.string().min(32, "each token must be at least 32 characters"),
                id: z
                  .string()
                  .regex(/^[a-z0-9][a-z0-9_-]{0,31}$/, "lower-case letters, digits, - and _, at most 32")
                  .optional(),
                name: z.string().trim().min(1).max(32),
                openUrl: z
                  .url({ protocol: /^https$/ })
                  .refine((url) => url.split("{text}").length === 2, "must hold {text} once"),
                only: z.array(z.email().transform((e) => e.toLowerCase())).optional(),
                reply: z.enum(["chat", "app"]).optional(),
              })
              .strict(),
          )
          .optional(),
      ),
    description:
      'More chat surfaces beside the one of `SURFACE_*` (ADR 0322), as a JSON array of `{ "token", "id"?, "name", "openUrl", "only"?, "reply"? }`: each one\'s own bridge token (at least 32 characters, different from every other token), name, open address and list of who may link it, as `SURFACE_BRIDGE_TOKEN`, `SURFACE_NAME`, `SURFACE_OPEN_URL` and `SURFACE_ONLY` set them for the first one. The token a call to `/api/surface/v1` carries says which surface it speaks for. `reply` says where the assistant\'s answers are read: `chat` (default) on the surface, as for `SURFACE_*`; `app` in the apps alone, for a public place such as a social network: nothing is ever sent there, and its service only links people, posts their messages and ends links. A server bridges at most one `chat` surface, `SURFACE_*` counted. `id` is what stored links are keyed by: lower-case letters, digits, `-` and `_`, the lower-cased name when absent (required when the name is not plain ASCII), so a name a person reads differently from its key (a symbol, capitals) keeps the links when it changes. A surface already in use that adds `id` sets it to its lower-cased name of before, or its links, codes and messages\' `meta.via` stay behind. Ids differ from each other and from the lower-cased `SURFACE_NAME`. Unset (default): only `SURFACE_*`, if set.',
    section: "Chat surfaces",
    example:
      '[{"token":"<output of openssl rand -base64 48>","id":"social","name":"Example Social","openUrl":"https://bridge.example.com/link?code={text}","reply":"app"}]',
    secret: true,
  },
  SUPPORT_EMAIL: {
    schema: z.email().optional(),
    description:
      "Where people write to whoever runs this server, shown with a workspace's hold notice, its suspended screen and the workspace's own computer when something on it doesn't work. Unset (default): they are told to ask the people who run the server.",
    section: "Operator",
    example: "support@example.com",
  },
  FEEDBACK_EMAIL: {
    schema: z.email().optional(),
    description:
      "For agentes.chat Cloud. Unset by default. The address the agentes.chat team reads feedback at: what people write in the apps' feedback form there, and what other servers send to its inbox (`POST /api/feedback/inbox`, there only), one email per message, nothing kept. A self-hosted server leaves it unset: its feedback goes to that team (`FEEDBACK_RELAY`).",
    section: "Operator",
    example: "feedback@example.com",
  },
  FEEDBACK_RELAY: {
    schema: z.stringbool().default(true),
    description:
      "What a person writes in the feedback form goes to the agentes.chat team, who make the app (`FEEDBACK_URL`), and the form says so. Only when someone presses Send, and only that message: their text, their name and address to answer them, the workspace's name, the app's version and the pictures they added, never a conversation (https://agentes.chat/docs/install-on-a-server#data). `false`: the apps show no form.",
    section: "Operator",
  },
  FEEDBACK_INBOX: {
    schema: z.stringbool().default(true),
    description:
      "For agentes.chat Cloud. On agentes.chat's own servers, takes the feedback other servers send (`POST /api/feedback/inbox`) and mails each one to `FEEDBACK_EMAIL`, keeping nothing. `false` stops taking it. No other server has the route.",
    section: "Operator",
  },
  FEEDBACK_URL: {
    schema: z.url().default("https://app.agentes.chat/api/feedback/inbox"),
    description: "Where `FEEDBACK_RELAY` sends a feedback (as JSON in a POST).",
    section: "Operator",
  },
  SUPPORT_CHAT_URL: {
    schema: z.url().optional(),
    description:
      "A Chatwoot-compatible support chat (optional): the address of its server. With `SUPPORT_CHAT_WEBSITE_TOKEN` and `SUPPORT_CHAT_HMAC_TOKEN`, the apps show Contact us, which opens that server's chat page (`/widget`) in a panel, signed in as the person (their id, name and email, the workspace's id, their role and the app's version). Any of the three unset (default): no chat, and no page loads anything from it.",
    section: "Operator",
    example: "https://chat.example.com",
  },
  SUPPORT_CHAT_WEBSITE_TOKEN: {
    schema: z.string().min(1).optional(),
    description:
      "The support chat's website inbox token (`SUPPORT_CHAT_URL`). Public: every signed-in browser and phone gets it.",
    section: "Operator",
  },
  SUPPORT_CHAT_HMAC_TOKEN: {
    schema: z.string().min(1).optional(),
    description:
      "The support chat's identity validation key (`SUPPORT_CHAT_URL`): this server signs each person's id with it (HMAC-SHA256), so the chat knows who they are and nobody can open another person's conversations. Never sent to an app.",
    section: "Operator",
    secret: true,
  },
  OPS_REPORT_EMAIL: {
    schema: z
      .string()
      .optional()
      .transform((value) =>
        value
          ?.split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.email()).optional()),
    description:
      "Where the daily stall-and-noise report goes, one address or several separated by commas: for each workspace, where agents stopped although someone waited on them and where they acted for nothing, over the previous UTC day and against the 7 days before it. Workspace names and counts only, never what anyone wrote. Needs email (`MILLIONSEND_API_KEY` or `SMTP_URL`). Unset (default): no report. `bun run report:autonomy` prints the same table at any time.",
    section: "Operator",
    example: "ops@example.com",
  },
  BILLING_URL: {
    schema: z.url({ protocol: /^https$/ }).optional(),
    description:
      "Your billing service's address. With `BILLING_LINK_SECRET`, owners and admins get a Plan and billing page and buttons on billing holds and full workspaces that open it signed in. Unset (default): no billing anywhere.",
    section: "Operator",
    example: "https://billing.example.com",
  },
  BILLING_LINK_SECRET: {
    schema: z
      .string()
      .min(32, "must be at least 32 characters; generate one with `openssl rand -base64 48`")
      .optional(),
    description:
      "Seals the link to the billing service (AES-256-GCM under a key derived from it, 5 minutes). The billing service holds the same value. Generate with `openssl rand -base64 48`.",
    section: "Operator",
    example: "<output of openssl rand -base64 48>",
    secret: true,
  },
  REFERRALS_URL: {
    schema: z.url({ protocol: /^https$/ }).optional(),
    description:
      "Your referral service's address (ADR 0192). Signed-in people get Affiliates in their menu, and `/refer`, which open it signed in as them. Needs `REFERRALS_LINK_SECRET`, or `BILLING_LINK_SECRET` when this server also has a billing service, to seal the link. Unset (default): no referrals anywhere.",
    section: "Operator",
    example: "https://refer.example.com",
  },
  REFERRALS_LINK_SECRET: {
    schema: z
      .string()
      .min(32, "must be at least 32 characters; generate one with `openssl rand -base64 48`")
      .optional(),
    description:
      "Seals the link to the referral service (AES-256-GCM under a key derived from it, 5 minutes). The referral service holds the same value. Unset (default): `BILLING_LINK_SECRET` seals it. Generate with `openssl rand -base64 48`.",
    section: "Operator",
    example: "<output of openssl rand -base64 48>",
    secret: true,
  },
  BILLING_HOLD_NEW_WORKSPACES: {
    schema: z.stringbool().default(false),
    description:
      "New workspaces start on a payment hold: their agents wait until the billing service lifts it. Needs `BILLING_URL`, `BILLING_LINK_SECRET` and `OPERATOR_API_TOKEN`.",
    section: "Operator",
  },
  SESSION_SCREENING: {
    schema: z.stringbool().default(false),
    description:
      "For agentes.chat Cloud. Unset by default. While a person is in control of an agent's screen, reads the screen's text to screen it for abuse (needs `OPERATOR_API_TOKEN`).",
    section: "Operator",
  },
  MACHINE_PROVISIONING: {
    schema: z.enum(["off", "external"]).default("off"),
    description:
      "Where workspaces get their computer. `off` (default): people connect their own computers. `external`: from a provisioner you run (ADR 0056 §10): every workspace without a ready computer is a request it reads on the operator API, its people see the computer being prepared, and it hands the computer a single-use code to connect with. People may still connect computers of their own under Settings › Devices: agents use them when they name them, but always live on the workspace's computer. Needs `OPERATOR_API_TOKEN`; can't be set with `HOST_COMPUTER_TOKEN`.",
    section: "Operator",
  },
  WAKE_AT_RUN_START: {
    schema: z.stringbool().default(false),
    description:
      "Asks a workspace's computer in standby to wake as soon as a person's message, an integration's post or the router's pick starts a run of an agent that thinks on it (a command-line brain), and any other run as soon as its job is picked up, instead of once its context is built, so the wake overlaps them. Not for an agent that thinks with the API, one on hold, or a workspace that can't work. Off (default): the run asks when it lines up for the computer. Only matters with `MACHINE_PROVISIONING=external`.",
    section: "Operator",
  },
  TELEMETRY: {
    schema: z
      .stringbool()
      .transform((on) => (on ? "on" : "off") as "on" | "off")
      .default("on"),
    description:
      "Send anonymous usage statistics to agentes.chat once a day: counts such as people, agents, machine sizes, AI tokens used, how much data the agents' browsers send and receive, and how fast the apps open and run. Never messages, files, names or sites. `off` stops it, whatever the switch in Settings → General says (the installation's owner can turn it off there too). `docker compose run --rm agentes telemetry` prints exactly what would be sent (https://agentes.chat/docs/install-on-a-server#data).",
    section: "Usage report",
  },
  TELEMETRY_URL: {
    schema: z.url().default("https://telemetry.agentes.chat/v1/report"),
    description: "Where the usage report is sent (the report as JSON in a POST).",
    section: "Usage report",
  },
  PROBLEM_REPORT_URL: {
    schema: z.union([z.literal("off"), z.url()]).default("https://telemetry.agentes.chat/v1/problem-report"),
    description:
      "Where Send a report sends a report someone chose to send after seeing it in full (versions, which settings are set, what failed, recent log lines; never messages, pages, names or keys). Sent even with `TELEMETRY=off`, since a person clicked Send. `off`: the button only copies the report.",
    section: "Usage report",
  },
  INSTALL_MODE: {
    schema: z.enum(["docker", "native", "desktop"]).optional(),
    description:
      "How this server was installed, as the usage report says it: `docker`, `native` or `desktop`. The desktop app sets it, and `agentes-server` (no Docker) when it isn't set. Unset: `docker` inside a container, else `native`.",
    section: "Usage report",
  },
  ANALYTICS_API_URL: {
    schema: z.url().optional().catch(undefined),
    description:
      "Where product analytics goes: a collector this server forwards to, never the apps. It takes two things by `POST`: the apps' tracker calls at `<url>/t/<call>` (`e` a page or screen view, `ce` an event, `i` the signed-in person, `b` a view's duration, `h` a visit coming back; JSON bodies as `@agenteschat/analytics` defines them, forwarded at once as each app sends them to this server), and what happens inside the workspaces at `<url>` itself (a JSON batch in the Segment spec's shape, `{ batch: [...] }` of `identify` and `track` calls, and a `delete` for a person whose account is deleted, from the job queue). Views are routes' templates (`/org/$orgId/c/$channelId`), events come from a closed list with ids, counts and choices, and a signed-in person is said by account id, e-mail and language; never a name or anything anyone writes. On by default for each person; the onboarding says so, and each person turns it off there or under Settings › Your account. In the EEA, the UK and Switzerland, and wherever the country isn't known (it is read from Cloudflare's `CF-IPCountry`), it is off until the person allows it. Unset (default): nothing is sent, and the apps neither track nor show the switch. No `ANALYTICS_*` value ever stops the server: one that isn't valid, or set without this one, is left unused, with a warning at start.",
    section: "Product analytics",
  },
  ANALYTICS_API_KEY: {
    schema: z.string().min(1).max(500).optional().catch(undefined),
    description:
      "The collector's key (`ANALYTICS_API_URL`), sent as `Authorization: Bearer <key>`. This server's alone: no app ever gets it.",
    section: "Product analytics",
    secret: true,
  },
  ANALYTICS_COOKIE_PREFIX: {
    schema: z
      .string()
      .regex(/^[A-Za-z0-9_]{1,16}$/)
      .default("pa_")
      .catch("pa_"),
    description:
      "The prefix of the web tracker's cookies and stored keys: `<prefix>vid` (the visitor, a year), `<prefix>sid` and `<prefix>sts` (the session, half an hour without anything), `<prefix>ref` and `<prefix>utm` (where the visit came from and its campaign). With `ANALYTICS_COOKIE_DOMAIN`, a website on that domain whose tracker uses the same names shares its visitor with the app, so a visit before sign-up joins the account.",
    section: "Product analytics",
  },
  ANALYTICS_COOKIE_DOMAIN: {
    schema: z
      .string()
      .regex(/^\.?[a-z0-9-]+(\.[a-z0-9-]+)+$/)
      .optional()
      .catch(undefined),
    description:
      "The parent domain the web tracker's cookies go on (`.example.com`), shared with a website there. Unset: the browser's own storage, for this server's site alone.",
    section: "Product analytics",
  },
  ANALYTICS_WEB_SCRIPT_URL: {
    schema: z
      .url({ protocol: /^https$/ })
      .optional()
      .catch(undefined),
    description:
      "An extra analytics script for the web app (an https address), loaded only for signed-in people with analytics on. Unset (default): none.",
    section: "Product analytics",
    example: "https://example.com/analytics.js",
  },
  LOG_LEVEL: {
    schema: z.enum(["debug", "info", "warn", "error"]).default("info"),
    description: "Minimum log level written to stdout.",
    section: "Observability",
  },
  LOG_FORMAT: {
    schema: z.enum(["json", "gcp"]).default("json"),
    description:
      "How each log line is written. json: time, level and msg. gcp: time, severity and message, the fields Google Cloud Logging reads.",
    section: "Observability",
  },
  SENTRY_DSN: {
    schema: z.string().regex(DSN, DSN_MESSAGE).optional(),
    description:
      "Error reports from this server to a Sentry-compatible server: the DSN of a project there. Each report holds the error, its stack, the release and internal ids, never message content, emails, IP addresses, cookies or tokens (https://agentes.chat/docs/install-on-a-server#data). Unset (default): no reports, and the reporting code isn't loaded.",
    section: "Observability",
    example: "https://<key>@errors.example.com/1",
    secret: true,
  },
  SENTRY_WEB_DSN: {
    schema: z.string().regex(DSN, DSN_MESSAGE).optional(),
    description:
      "The same for the web app (and the desktop app, without `SENTRY_DESKTOP_DSN`): every browser that opens this server gets this DSN (a browser DSN is public by design) and reports its own errors there. Unset (default): browsers report nothing and load no reporting code.",
    section: "Observability",
    example: "https://<key>@errors.example.com/2",
  },
  SENTRY_MOBILE_DSN: {
    schema: z.string().regex(DSN, DSN_MESSAGE).optional(),
    description:
      "The same for the phone app, so its reports land in a project of their own. Unset (default): the phone app reports where `SENTRY_WEB_DSN` says, and nowhere without it.",
    section: "Observability",
    example: "https://<key>@errors.example.com/3",
  },
  SENTRY_DESKTOP_DSN: {
    schema: z.string().regex(DSN, DSN_MESSAGE).optional(),
    description:
      "The same for the desktop app, so its reports land in a project of their own. Unset (default): the desktop app reports where `SENTRY_WEB_DSN` says, and nowhere without it.",
    section: "Observability",
    example: "https://<key>@errors.example.com/4",
  },
  SENTRY_ENVIRONMENT: {
    schema: z.string().min(1).max(64).default("production"),
    description: "The environment error reports are filed under (`production`, `staging`).",
    section: "Observability",
  },
  HEAP_SNAPSHOT_MB: {
    schema: z.coerce.number().int().min(64).optional(),
    description:
      "Once a process's JavaScript heap passes this many MiB, it writes one heap snapshot to `HEAP_SNAPSHOT_DIR` (once per process start), to find what holds the memory. Writing it pauses the process for seconds to minutes and takes about as much memory again as the heap, so set it well under the process's memory limit. The file holds everything in the process's memory in clear (decrypted keys, sessions, messages), readable by the server's user alone: delete it once read. No process writes one while the folder holds 3. Unset (default): never.",
    section: "Observability",
    example: "3072",
  },
  HEAP_SNAPSHOT_DIR: {
    schema: z
      .string()
      .regex(/^(\/|[A-Za-z]:[\\/]|\\\\)/, "must be an absolute path")
      .optional(),
    description:
      "Absolute path of the folder `HEAP_SNAPSHOT_MB` writes its snapshot to; in a container, a mounted volume, or it is gone with the container. Unset: the system's temporary folder.",
    section: "Observability",
    example: "/data/heap",
  },
} satisfies Record<string, EnvVarDefinition>;

export type EnvVarName = keyof typeof envVars;

export const configSchema = z.object(
  Object.fromEntries(Object.entries(envVars).map(([key, def]) => [key, def.schema])) as {
    [K in EnvVarName]: (typeof envVars)[K]["schema"];
  },
);

export type Config = z.infer<typeof configSchema>;
