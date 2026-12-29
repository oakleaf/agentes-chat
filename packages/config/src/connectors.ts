import type { Config } from "./schema";

/** OAuth apps of the connectors configured in this deployment (by connector id). */
export function connectorOAuthApps(
  config: Config,
): Record<string, { clientId: string; clientSecret: string; configId?: string } | undefined> {
  const pair = (id?: string, secret?: string) => (id && secret ? { clientId: id, clientSecret: secret } : undefined);
  return {
    github: pair(config.CONNECTOR_GITHUB_CLIENT_ID, config.CONNECTOR_GITHUB_CLIENT_SECRET),
    sentry: pair(config.CONNECTOR_SENTRY_CLIENT_ID, config.CONNECTOR_SENTRY_CLIENT_SECRET),
    linear: pair(config.CONNECTOR_LINEAR_CLIENT_ID, config.CONNECTOR_LINEAR_CLIENT_SECRET),
    gitlab: pair(config.CONNECTOR_GITLAB_CLIENT_ID, config.CONNECTOR_GITLAB_CLIENT_SECRET),
    bitbucket: pair(config.CONNECTOR_BITBUCKET_CLIENT_ID, config.CONNECTOR_BITBUCKET_CLIENT_SECRET),
    x: pair(config.CONNECTOR_X_CLIENT_ID, config.CONNECTOR_X_CLIENT_SECRET),
    threads: pair(config.CONNECTOR_THREADS_APP_ID, config.CONNECTOR_THREADS_APP_SECRET),
    tiktok: pair(config.CONNECTOR_TIKTOK_CLIENT_KEY, config.CONNECTOR_TIKTOK_CLIENT_SECRET),
    // Meta Ads signs in only through its Login for Business configuration.
    "meta-ads": config.CONNECTOR_META_ADS_CONFIG_ID
      ? (() => {
          const app = pair(config.CONNECTOR_META_ADS_APP_ID, config.CONNECTOR_META_ADS_APP_SECRET);
          return app && { ...app, configId: config.CONNECTOR_META_ADS_CONFIG_ID };
        })()
      : undefined,
  };
}

/** `COMPOSIO_AUTH_CONFIGS` by toolkit (`{ googledrive: "ac_…" }`): this server's own auth configs for connectors. */
export function composioAuthConfigs(config: Pick<Config, "COMPOSIO_AUTH_CONFIGS">): Record<string, string> {
  return Object.fromEntries(
    (config.COMPOSIO_AUTH_CONFIGS ?? "")
      .split(",")
      .map((pair) => pair.split("=").map((part) => part.trim()))
      .filter((pair): pair is [string, string] => pair.length === 2 && Boolean(pair[0]) && Boolean(pair[1])),
  );
}

/** `MCP_CALLER_IDENTITY` by host: the secret each listed MCP server checks the caller's statement with. */
export function mcpCallerIdentity(config: Pick<Config, "MCP_CALLER_IDENTITY">): Map<string, string> {
  return new Map(
    (config.MCP_CALLER_IDENTITY ?? "")
      .split(",")
      .filter(Boolean)
      .map((pair): [string, string] => {
        // A secret may hold `=` (base64 padding): the host ends at the first one.
        const at = pair.indexOf("=");
        return [pair.slice(0, at), pair.slice(at + 1)];
      }),
  );
}

/** `MCP_FILE_LINKS` by tool: the hosts its files come from, and the answer's fields for a link and its headers. */
export function mcpFileLinks(config: Pick<Config, "MCP_FILE_LINKS">) {
  const entries = (config.MCP_FILE_LINKS ?? "").split(",").filter(Boolean);
  return new Map(
    entries.map((entry) => {
      const [tool = "", rest = ""] = entry.split("=");
      const [hosts = "", link, headers] = rest.split(";");
      return [tool, { hosts: hosts.split("|"), ...(link ? { link } : {}), ...(headers ? { headers } : {}) }];
    }),
  );
}

/** Our GitHub App (git and PRs; ADR 0033), or null when `GITHUB_APP_ID` + `GITHUB_APP_PRIVATE_KEY` aren't set. */
export function githubAppConfig(config: Config) {
  if (!config.GITHUB_APP_ID || !config.GITHUB_APP_PRIVATE_KEY) return null;
  return {
    appId: config.GITHUB_APP_ID,
    privateKey: config.GITHUB_APP_PRIVATE_KEY,
    slug: config.GITHUB_APP_SLUG,
    clientId: config.GITHUB_APP_CLIENT_ID,
    clientSecret: config.GITHUB_APP_CLIENT_SECRET,
    webhookSecret: config.GITHUB_APP_WEBHOOK_SECRET,
  };
}
