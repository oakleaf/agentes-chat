# 0181. An operator's own MCP servers are told, verifiably, who is calling

- Status: Accepted
- Date: 2026-11-13
- Code: config `packages/config/src/schema.ts` (`MCP_CALLER_IDENTITY`), `connectors.ts` (`mcpCallerIdentity`);
  engine `packages/engine/src/connectors/mcp.ts` (`callerStatement`, `CALLER_META_KEY`, `McpSession.callTool`'s
  `meta`), `crypto.ts` (`signJwtHs256`, `signJwtEs256`, `mcpCallerKey`); server `apps/server/src/engine.ts`,
  `jwks.ts`; tests `packages/engine/test/mcp-caller-identity.test.ts`, `packages/config/src/index.test.ts`,
  `apps/server/test/jwks.test.ts`

## Context

A workspace connects an MCP server by address (ADR 0016) with nothing, with one key sent as
`Authorization: Bearer <key>`, or with the server's own OAuth. The server process makes every call, and a call says
nothing of who is behind it: not the workspace, the agent, the run, nor the person the run acts for. The key is all
the server has to go on, and a key that leaks works from any other workspace of the instance (anyone can connect the
same address with it) and from anywhere else on the internet.

A public service has accounts of its own, so that is enough for it. It is not enough for a tool the operator of an
instance runs for their own workspace: an internal tool that should answer that workspace's agents and nobody
else's, perhaps only some of them, and whose own log should say which agent asked, in which run and for whom.

## Decision

1. **One optional setting names the servers.** `MCP_CALLER_IDENTITY` is a comma-separated list of `host=secret`
   pairs: a bare lower-case host name, and a secret of at least 32 characters that the server at that host holds too.
   A malformed value, or a host named twice, stops the server at boot like any other setting. It is marked secret, so
   it is masked wherever the configuration is printed. Unset, nothing changes for anyone.

2. **A tool call to a listed host carries a signed statement.** For a server connected by address whose host is in
   the list, every `tools/call` the server process sends has, in the request's `params._meta`, the key
   `chat.agentes/caller` with a compact JWS: header `{"alg":"HS256","typ":"JWT"}`, signed with that host's secret
   (its UTF-8 bytes), and these claims:

   | Claim | What it is |
   | --- | --- |
   | `iss` | The instance's public origin (`PUBLIC_URL`) |
   | `aud` | The server's host, lower case |
   | `org` | The calling workspace's id |
   | `agent` | The agent's id |
   | `run` | The run's id; absent for a call made outside any run (a mission task's executor) |
   | `conn` | The connection's id |
   | `user` | The id of the person the run acts for; absent when nobody is behind it (a routine's run, an unattended one) |
   | `iat`, `exp` | When it was made, and 60 seconds later |
   | `jti` | A random id, new for every call |

   `user` comes from where the audit log's `tool.call` row takes the person behind a run (`runAuthorityById`), so the
   server's log and the workspace's audit log name the same person.

3. **It goes beside the arguments, never in them.** The arguments are the agent's own words: they are what an
   approval card shows and what the run's steps and the audit log keep. The statement is in none of those, and no API
   returns it. `_meta` is where the protocol lets a client add what the tool's schema doesn't know.

4. **Only where it means something.** Never on `initialize` or `tools/list`: the server process lists a server's
   tools outside any run, for every agent of the workspace at once, so there is no caller to name. Never to a catalog
   connector or a service through Composio, which other companies run. Never to a host that isn't listed: a host is
   matched by its whole name, so a parent domain or a neighbour covers nothing. Never over http, where anyone on the
   way could read the statement and send it again within its life, and never to a port other than https's own: the
   list holds bare names, so the audience is exactly one origin. The one call made to a server by address outside an
   agent's work (asking a one-click service which account a new sign-in reached) carries none either.

5. **One place signs.** The connector tool source's `execute` for a server by address, which the Tool Gateway calls
   with the run's context. Both kinds of agent go through it: the model loop in the server, and a vendor CLI on a
   computer, whose tool calls come back through the runner's bridge (ADR 0032).

6. **A shared secret per host, not a key pair of the instance.** The operator runs both ends, so a secret in both
   environments needs no endpoint to publish keys and no library to check with: the server verifies with an HMAC.
   What it costs is that the server could sign statements itself, which only lets it lie to its own log. Each host has
   its own secret, so one listed server can't make statements another would accept. Statements a third party could
   check (signed with a key pair, the public half served by the instance) wait for a server that needs them.

7. **What the server checks.** The signature under its secret, with the algorithm pinned to HS256; `aud` equal to
   its own host and `iss` to the instance it expects; `exp` not passed, with little slack for clocks; a `jti` it
   hasn't seen within the statement's life, so each is used once; then `org` and `agent` against whatever its key is
   meant to serve. A call it refuses should come back as a tool error: an HTTP 401 tells agentes.chat the
   connection's own sign-in stopped working, and it asks a person to reconnect.

## Consequences

- An instance without the setting sends exactly what it sent before, and so does every server that isn't listed. No
  migration, and nothing new in the apps: this is the operator's setting, and a workspace's admins connect such a
  server the way they connect any other.
- A leaked key alone no longer opens a server that checks the statement: a call from another workspace names that
  workspace, and a call from outside the instance has no statement at all.
- Every workspace of the instance that connects a listed address has its calls signed, each with its own ids. The
  server decides which it serves.
- The statement says who calls, not that the call is wise: an agent that text it read talked into calling the tool is
  still that agent. What each agent may ask stays the server's to decide, and the agent's access in the workspace
  still says which tools it reaches.
- Changing a secret means setting it on both sides and restarting this server; between the two, the other side
  refuses the calls.

## Addendum (2026-11-16): what thinks for the run, and where it answers

The statement gains four claims, so that a server can refuse to hand out what the caller could not keep to itself
(ADR 0190):

| Claim | What it is |
| --- | --- |
| `brain` | What thinks for the run: `model` for a model the server process calls through the Model Gateway, else the kind of the program on a computer (`claude_code`, `codex`, …). Absent for a call made outside any run |
| `provider` | With `brain: "model"`, where that model is, as the model catalog names its provider (`anthropic`, `openai`, …); `custom` for a workspace's own endpoint. Absent for a program on a computer, which signs in by itself |
| `channel` | The id of the conversation the run answers in; for a routine's own run, its room |
| `thread` | The id of the root message of the run's thread: for a run asked in the main timeline, the message that asked it |

`brain` and `provider` are set by whoever runs the run and never by a call's input: the executor, when it settles
what the run thinks with (again when a run falls back to the model or returns to its own program), and the bridge a
program on a computer calls back through, from the run's own row (`ToolContext.thinksWith`). `channel` and `thread`
are the run's own, as the server process holds them.

A server that hands out private text should check them like the rest: a missing `brain` is a caller it knows nothing
about, a program on a computer keeps what it reads and has tools of its own that the instance never sees, and a
provider is a company the text would be sent to. An instance from before this addendum sends none of the four.

## Addendum (2026-11-30): a key pair for a server that holds no secret, and a statement bound to its call

§6 kept statements a third party could check for a server that needs them. One does: a gateway in front of tools,
run apart from the instance, that must check every call with a public key and must know the statement was made for
exactly the call it came with. Two changes, both in standard formats:

1. **`host=es256` lists a host whose statements the instance signs with its own key.** In `MCP_CALLER_IDENTITY` a
   host's value may be the literal `es256` instead of a secret (no secret is that short, so the two never meet).
   Such a host gets the same statement, signed ES256 (RFC 7518 §3.4: P-256 and SHA-256, the signature R and S as 64
   bytes), with the header `{"alg":"ES256","typ":"JWT","kid":<kid>}`. The key is the instance's own: a P-256 private
   key derived from `AGENTES_SECRET` like the instance's other keys (purpose `mcp-caller-key`, reduced into the
   curve's range), built in the process and never stored or sent. A new `AGENTES_SECRET` is a new key; a server
   that checks with the old one refuses the calls until it fetches the new one. `kid` is the key's RFC 7638
   thumbprint. Hosts with a secret keep HS256; one list can hold both.

2. **Every statement, in both modes, names its call.** Two claims join the table of §2:

   | Claim | What it is |
   | --- | --- |
   | `tool` | The tool's name exactly as the request's `params.name` has it |
   | `args` | base64url (no padding) SHA-256 of the RFC 8785 (JCS) form of the request's `params.arguments` as sent (`{}` for none) |

   `args` is taken of the arguments the request carries, after they are made JSON, so a server computes it from
   what it received and gets the same digest. A statement copied onto another call within its 60 seconds names the
   wrong tool or the wrong arguments.

3. **The public half is served.** `GET /.well-known/jwks.json` answers, with no sign-in, a JWK Set (RFC 7517 §5)
   with the one key: `kty`, `crv`, `x`, `y`, `kid`, `alg: "ES256"`, `use: "sig"`, never `d`. It is served whatever
   the list holds: the key exists either way, its public half is no secret, and a route that comes and goes with a
   setting is one more thing to get wrong. It is cached for an hour, like the OAuth discovery documents.

4. **What a verifier checks.** The algorithm pinned to ES256 (never what the header asks for); the `kid` among the
   keys of the instance's JWKS, fetched again when it meets one it doesn't know; then as §7: `aud` its own host,
   `iss` the instance it expects, `exp` not passed and `iat` not in the future, with little slack for clocks, a
   `jti` it hasn't seen within the statement's life; and `tool` and `args` equal to the name and the digest of the
   arguments of the call it holds. A server with a secret should check `tool` and `args` too.

The instance sends the two claims to every listed host from this addendum on; a server that ignores them is
unchanged.
