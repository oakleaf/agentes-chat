# 0271. An agent's own sign-in by an AWS role: an STS web identity token, one connection per agent

- Status: Accepted
- Date: 2026-12-02
- Builds on: ADR 0270 (an agent's own connection, one per agent, `connector_connections.agent_id`)
- Code: adapter `packages/adapters/src/aws-role.ts` (`createStsRoleTokens`, `AwsRoleRefused`, `AwsRoleUnavailable`;
  `@aws-sdk/client-sts`, loaded on first use); engine `connectors/aws-role.ts` (`checkAwsRole`, `awsRoleToken`,
  `dropAwsRoleToken`, `setAwsRoleTokens`, `AWS_ROLE_EARLY_MS`), `connectors/connections.ts` (`AWS_ROLE`,
  `signsInAsAgent`, the secret's `awsRole`, `roleToken`, `noteRefusedSignIn`), `connectors/custom.ts` (`connectCustomServer`'s
  `awsRole`, `connectAsRole`, `storedSignIn`, `movesTo`, `reconnectTarget`'s `authType`), `connectors/mcp.ts`
  (`withSession`'s one retry); setting `AWS_ROLE_STS_REGION` (`apps/server/src/start.ts`); route
  `POST …/connectors/custom` (`awsRole`); tests `packages/engine/test/connectors.test.ts` ("an agent's own AWS role") and `aws-role-token.test.ts`

## Context

ADR 0270 signs an agent in with its own OAuth client: a client secret per agent, sealed here and held by the server it
signs in to. A company can instead give each agent its own AWS role and keep no secret anywhere: the agent's runtime
becomes the role, naming the agent, and STS signs a short token for the role, for the company's audience
(`sts:GetWebIdentityToken`, AWS's outbound identity federation). The server trusts the account's own STS issuer for
that audience, and its rules name the role exactly. Removing the agent there takes its rules away at once and, once its
last token has ended, its role.

## Decision

1. **A server by address takes an AWS role sign-in**: `POST …/connectors/custom` with
   `awsRole: { agentId, roleArn, audience }`. `roleArn` is an IAM role's ARN (`arn:aws:iam::<12 digits>:role/<name>`,
   nothing else: `connector.role_arn`); `audience` is the one audience the token is for (no list, no space:
   `connector.role_audience`). Both are checked before AWS or the server hears of them. A first token is fetched before
   anything is kept: AWS refusing this server the role or its token (`AccessDenied`, or a request it can never take)
   is a 400 `connector.role_refused`, AWS not answering a 400 `connector.role_unavailable`; then the server at the
   address must take that token (an MCP `initialize` with it), else a 400 `connector.role_not_taken`; in each case
   nothing is stored or moved. It is the team's connection, never a person's, with no key, headers or client beside it
   (`connector.client_alone`), made only by who manages the agent (`requireAgentManager`, as granting it any scope
   asks; an agent's own client of ADR 0270 too).
2. **The token**: this server's own AWS identity (an ECS task role from the container's credentials, else whatever the
   SDK's default chain finds; never a key of ours) calls `sts:AssumeRole` on `roleArn` with `SourceIdentity` and
   `RoleSessionName` both the role's name (the last part of the ARN) and `ExternalId` the agent's workspace id, then,
   as that role, `sts:GetWebIdentityToken` with `Audience: [audience]`, `DurationSeconds: 300`,
   `SigningAlgorithm: RS256`, at the STS endpoint of `AWS_ROLE_STS_REGION` (GetWebIdentityToken has no global
   endpoint). Unset, the server signs nobody in by a role: `connector.aws_role_off`. The token goes as
   `Authorization: Bearer`, as any access token does. Its end is kept on this server's clock: its own lifetime
   (`exp` minus `iat`, both AWS's) from when it was asked for, so a clock that leads or lags AWS's neither cuts it
   short (a fetch on every call) nor holds it past its end; STS's `Expiration` when the token doesn't say. Each of the two calls ends within 10 s, its one retry included
   (a timeout throws; the SDK's default only warns), so neither outlives the 30 s lease of point 3.
   The external id is the confused-deputy guard AWS documents: a role's ARN is no secret, and every workspace on this
   server asks as the same AWS identity, so without it any workspace's admin who knows another's agent role could
   connect it. The workspace id is never typed by anyone; a role whose trust requires it can be become only for its
   own workspace. Sending it costs nothing where a trust doesn't ask for it.
3. **Held and fetched again like ADR 0270's**: the token sits in the connection's sealed secret with its end, as STS
   states it, in `token_expires_at`. A call within two minutes of that end fetches a new one (`AWS_ROLE_EARLY_MS`: a
   gateway may refuse a token in its last minute, and clocks differ a little) through the refresh path every sign-in
   uses, one fetch at a time per connection across processes. A 401 drops the token and the call goes once more with a
   new one; a new token refused too, or STS refusing the role (the agent removed or stopped), marks the connection
   `needs_reconnect`. Any other failure (STS throttled or unreachable, the account's federation off) fails that call
   only. AWS's own error text, which names both identities, is never kept or shown: only its kind.
4. **Nothing secret is kept**, and nothing is shown: the ARN and the audience are not secrets, but they sit sealed beside
   the token as ADR 0270's client does, and appear in no view, answer, tool, prompt or log beyond `auth_type: aws_role`.
5. **One connection is one agent's**, exactly as ADR 0270's point 4: every rule there that names an agent's own
   sign-in holds for both kinds (`signsInAsAgent`). Reconectar with nothing typed asks again as the kept role (one whose sealed role can't be opened any more asks for it
   to be typed again: `connector.role_again`). An
   agent's own connection may change its kind of sign-in in place, a role for a client or a client for a role, for the
   same agent only: its id, name, tools' decisions and grants stay, the other kind's secret is erased, and because the
   company's people and agents may have different doors, it takes the address sent with it (`movesTo`). A move to
   another address takes away what was given or kept for the old server alone: its "Aprovar sempre" rules, the
   requests still waiting on its tools (canceled, and out of the chat and the approvers' inboxes), its instructions and
   the account it reached; the audit entry names where it came from. Its tools' pins stay: a tool the new server
   describes otherwise is classified again and its change audited, as when a server changes a tool (ADR 0117). A call
   or a listing already on its way with the row as it was never reaches the new address, neither its token nor a
   retry, and writes nothing of the old server on the moved row: tools, levels or instructions
   (`connector.address_changed`). Any other Reconectar stays at the connection's own address, as before.
   A 401 drops the token the refused call was sent with, compared by its header, so a token the call fetched itself is
   not sent again and one another process fetched meanwhile stays.

## Infrastructure

The identity this server runs as may become the agents' roles of the accounts it serves, naming them, and nothing else
of theirs; for an account whose agents' roles are named `<prefix>-agent-*`:

```json
{"Effect": "Allow", "Action": ["sts:AssumeRole", "sts:SetSourceIdentity"],
 "Resource": "arn:aws:iam::<account>:role/<prefix>-agent-*"}
```

Each agent's role lists that identity as one of its runtimes and lets it in only for the agent's workspace
(`sts:ExternalId`, the guard of point 2: the id of the agentes.chat workspace the connection is posted to) and only
naming the role (`sts:SourceIdentity` equal to the role's name). That takes three statements, not one: STS
authorizes `sts:SetSourceIdentity` on a request that carries no external id, so one statement asking both of both
actions lets nobody in, and IAM Access Analyzer refuses `sts:SourceIdentity` on a statement for `sts:AssumeRole`
alone; the source identity is required by a deny instead:

```json
[{"Effect": "Allow", "Principal": {"AWS": "<this server's role>"}, "Action": "sts:AssumeRole",
  "Condition": {"StringEquals": {"sts:ExternalId": "<workspace id>"}}},
 {"Effect": "Allow", "Principal": {"AWS": "<this server's role>"}, "Action": "sts:SetSourceIdentity",
  "Condition": {"StringEquals": {"sts:SourceIdentity": "<role name>"}}},
 {"Effect": "Deny", "Principal": {"AWS": "<this server's role>"}, "Action": "sts:AssumeRole",
  "Condition": {"StringNotEquals": {"sts:SourceIdentity": "<role name>"}}}]
```

The right workspace's id gets in; a missing id, another workspace's id or no source identity are refused (checked
against a real account's roles on 2026-12-02).

## Consequences

- An agent's access is decided where it signs in, and nothing that signs it in is ever copied: there is no secret to
  leak from the database, its backups or a log.
- Removing an agent at the company needs nothing here: its token is refused at once (its rules are gone), STS refuses a
  new one, and the connection shows `needs_reconnect`.
- This server's AWS identity becomes a credential worth guarding: whoever runs as it may become any agent role that
  lists it as a runtime. It is the trust the server already holds over every sealed client, without the secrets at
  rest.
- Until a role's trust requires the external id, the workspaces of one server are not kept apart by AWS: an admin of
  one who knows another's agent role and audience could connect it. The account that makes the roles closes that by
  adding the condition above; nothing here changes when it does.
- The AWS SDK's STS client is a new dependency of the adapters, loaded only when a role signs in.

## Addendum (2026-12-03): ES384, and the token held in memory only

Two changes to points 2 and 3, for a server whose agents' roles allow a token signed one way only:

1. **ES384.** `GetWebIdentityToken` is asked with `SigningAlgorithm: ES384`, never RS256. A role's policy may pin the
   algorithm (`sts:SigningAlgorithm`); ES384 is the one STS documents beside RS256 and the shorter signature. A server
   that checks the token against the issuer's published keys (`/.well-known/jwks.json`) takes either, so nothing
   changes for one that doesn't pin it. There is no setting: one algorithm for every role.
2. **The token is never written anywhere.** The connection's sealed secret keeps the role and the audience alone; its
   `token_expires_at` stays empty. The token is held in this process's memory, by the workspace, the role and the
   audience (the workspace because it is the role's external id: a token got for one workspace is never handed to
   another naming the same role), and asked of STS again in its last two minutes (`AWS_ROLE_EARLY_MS`). Calls of one
   process that need it at once share one ask; each process asks for its own, so the cross-process refresh lease of
   point 3 no longer applies to a role. Making or reconnecting a connection always asks STS, whatever is held: the
   check of point 1 is against AWS as it stands. A 401 lets go of the token that call sent, if it is still the one held,
   and the call goes once more; the rest of point 3 holds (STS refusing the role, or a server that no longer signs
   agents in by a role, marks the connection `needs_reconnect`; anything else fails that call).

A failed ask that isn't AWS refusing the role (STS busy) keeps what is held, a token that ends before it could be sent
is never held, and a call holding the row as it was before a Reconectar marks it only while the row still names that
role. Point 2's 10 s bound on each STS call now bounds how long a call waits, not a lease. A token sealed in a row
before this change is never read again; it had ended within five minutes of being got.

## Addendum (2026-12-29): an AWS role belongs to one agent in a workspace

A server knows an agent by its role, so one agent to a role lets the server's rules and its log say which agent calls.
A role another agent's live connection in the workspace signs in by is refused for any other agent, compared by its
whole ARN: a 409 `connector.role_other_agent`, before AWS is asked and once more as the connection is stored, where
connects of one role wait for each other. The words name no agent. The same agent connects its role again as before,
also at another address, and a connection taken away frees its role. An archived agent keeps its connection, and so its
role. The rule is read as an agent connects; it ends no connection.
