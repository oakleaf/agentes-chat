import type { Config } from "@agenteschat/config";
import { mcpCallerKey } from "@agenteschat/engine";
import type { OpenAPIHono } from "@hono/zod-openapi";

/**
 * `/.well-known/jwks.json` (RFC 7517 §5): the public half of the key a statement to a host listed as `es256` in
 * `MCP_CALLER_IDENTITY` is signed with (ADR 0181, addendum of 2026-11-30), for anyone to check it. Served whatever
 * the list says: the key is derived from AGENTES_SECRET either way, and its public half is no secret.
 */
export function registerJwks(app: OpenAPIHono, config: Pick<Config, "AGENTES_SECRET">) {
  const body = { keys: [mcpCallerKey(config.AGENTES_SECRET).publicJwk] };
  // Cached like the OAuth discovery documents; a verifier fetches again when it meets a `kid` it doesn't know.
  app.get("/.well-known/jwks.json", (c) => c.json(body, 200, { "cache-control": "public, max-age=3600" }));
}
