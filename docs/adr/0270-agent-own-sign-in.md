# 0270. An agent's own sign-in to a server: OAuth client credentials, one connection per agent

- Status: Accepted
- Date: 2026-12-01
- Code: engine `connectors/custom.ts` (`connectCustomServer`'s `client`, `connectAsAgent`, `reconnectTarget`'s
  `agentId`, `storeCustomConnection`'s `agentId`), `connectors/connections.ts` (`CLIENT_CREDENTIALS`, `SoftwareClient`,
  `softwareToken`, `expiring`, `refreshTokens`, `noteRefusedSignIn`, `refusedSignIn`, `grantToEveryAgent`, `connectionView`, `dropAgentConnections`),
  `connectors/mcp.ts` (`withSession`'s one retry), `connectors/oauth-mcp.ts` (`clientSecretAuth`, `tokenEndpointMetadata`),
  `access.ts` (`orgToolCatalog`'s `agentId`, `accessMatrix`, `pendingConnectors`, `resolveApps`), `tools/permission.ts`,
  `agents.ts`, `agent-deletion.ts`, `connectors/personal.ts` (`usesConnection`,
  `usableConnections`, `personalTool`, `otherAgentsConnection`), `tools/gateway.ts`, `tools/types.ts` (`agentId`),
  `tools/scopes.ts` (`setAgentScopes`), `access.ts` (`setAgentAccess`); schema `connector_connections.agent_id`
  (migration 0375); route `POST …/connectors/custom` (`client`); tests `packages/engine/test/connectors.test.ts`
  ("an agent's own sign-in")

## Context

A server connected by address signs in as a person (OAuth authorization code with refresh, ADR 0099), with a key or
headers (ADR 0186), or not at all, and its tools then reach whichever agents the grants say. Some servers decide what a
caller may do by who signs in: a company's MCP gateway that admits each of its agents as a client of its own, with
that agent's own scopes, and refuses everything else. There an agent must sign in as itself, and no other agent may
ever use that sign-in. Making each agent a user of the server's login, signed in once through a browser, would put a
person's sign-in flow where software signs in, and keep a refresh token where the standard has none.

## Decision

1. **A server by address takes a client-credentials sign-in** (OAuth 2.0, RFC 6749 §4.4): `POST …/connectors/custom`
   with `client: { agentId, clientId, clientSecret, scopes? }`. The token endpoint is the one the server's OAuth
   metadata names, found as for a person's sign-in (the protected resource's metadata, RFC 9728, else the server's own
   origin, then the authorization server's, RFC 8414 or OpenID discovery), where metadata with a token endpoint and no
   authorization endpoint (a server for software alone) is enough; a server whose metadata lists grants without
   `client_credentials`, one that asks for no sign-in, and a service through Composio are refused before any request. The client goes by HTTP Basic, which every token endpoint
   takes, unless the metadata lists only the form; `resource` (RFC 8707) names the server; `scope` is sent only when
   typed (separated by spaces, RFC 6749 §3.3), so the server's default for the client applies otherwise. A first token is fetched before anything is
   kept: a refused client (`invalid_client`) is a 400 and nothing is stored. It is the team's connection, never a
   person's, with no key or headers beside it.
2. **The client is a secret like any other**: sealed in the connection's secret (`client`: id, secret, token endpoint,
   method, scope), envelope-encrypted per organization and bound to the connection (ADR 0007), and in no view, answer,
   tool, prompt or log. `auth_type` is `client_credentials`; the views say so and nothing more.
3. **The token is held and fetched again by the server**: the access token sits in the same sealed secret with its end
   in `token_expires_at`, and a call within a minute of that end fetches a new one through the refresh path every
   sign-in uses (one fetch at a time per connection across processes, the pinned fetch that only reaches public
   addresses). A token with no stated life (or one sent as a string, read as its number) is kept until the server
   answers 401: that drops the refused token alone, and the call goes once more with a new one (a 401 means it did
   nothing); a new token refused too is a client the server no longer takes, and marks the connection
   `needs_reconnect`. The token endpoint refusing the client itself (`invalid_client`, `unauthorized_client`,
   `invalid_scope`) marks it as a refused refresh does; any other answer (a proxy's 403, a 404 while it deploys) fails
   that call only. Reconectar with nothing typed signs in again with the kept client; with a new client, in place.
4. **One connection is one agent's** (`connector_connections.agent_id`, gone with the agent): it is granted to that
   agent alone when connected; `usableConnections` hides it from every other agent's run, whatever their grants ("all
   tools" included); its tools carry `agentId`, which the Tool Gateway checks on every call like a personal
   connection's `ownerUserId`; a grant on it for another agent is refused by both ways of saving grants
   (`connector.other_agent`), and nothing offers it to another agent: its access tree and the access matrix, a
   request for permission, the prompt's list of connectors it lacks, the apps a card names, a new agent's first
   grants. Reconectar takes only a client for the same agent, and a person's sign-in or key never goes over it. Each agent that needs the same server gets a connection of its own; the views say which agent
   in `agentIds`, the field personal connections already use.

## Consequences

- An agent's access at such a server is decided where it signs in: the server sees each agent's own client and
  scopes, and removing the connection or revoking the client there cuts that agent alone.
- Connections to one server are told apart by agent: the same provider account reached by another agent's client is
  never merged into this one's row, and the service's tool prefix goes `name`, `name_2` as for a second account.
- Deleting the agent for good revokes its connections and erases their sealed clients (its row stays as a tombstone,
  so the foreign key's cascade only covers a row removed outright, such as a workspace's purge).
- The web and phone show such a connection with the existing rows; a form to make one is not part of this decision.
