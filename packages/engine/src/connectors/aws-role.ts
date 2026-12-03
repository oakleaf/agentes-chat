import { AwsRoleRefused, type AwsRoleTokens, AwsRoleUnavailable } from "@agenteschat/adapters/aws-role";
import { ValidationError } from "../errors";

/**
 * An agent's own sign-in by an AWS role (ADR 0271): the role this server becomes for it and the one audience its token
 * is for. Not secrets, but sealed in the connection's secret like ADR 0270's client, and shown nowhere; the token
 * itself is held in this process's memory alone (`awsRoleToken`).
 */
export interface AwsRole {
  roleArn: string;
  audience: string;
}

/** How long a token is asked for: STS's default, five minutes. */
export const AWS_ROLE_TOKEN_SECONDS = 300;

/**
 * A token is fetched again this long before it ends: a server may refuse one in its last minute (an AgentCore
 * gateway does), and this server's clock and AWS's may differ by a little.
 */
export const AWS_ROLE_EARLY_MS = 120_000;

/** An IAM role's ARN, and nothing else (a user, an assumed-role session, a wildcard). */
const ROLE_ARN = /^arn:aws(?:-[a-z]+)*:iam::\d{12}:role\/(?:[\w+=,.@-]+\/)*([\w+=,.@-]{2,64})$/;

/** One audience, as a token's `aud` holds it: no space, no list. */
const AUDIENCE = /^[\x21-\x7e]{1,255}$/;

/** What an admin sends for an agent's role, checked before anything is asked of AWS. */
export function checkAwsRole(input: { roleArn: unknown; audience: unknown }): AwsRole & { name: string } {
  const roleArn = typeof input.roleArn === "string" ? input.roleArn.trim() : "";
  const name = ROLE_ARN.exec(roleArn)?.[1];
  if (!name)
    throw new ValidationError("Check the role's ARN: arn:aws:iam::<account>:role/<name>", "connector.role_arn");
  const audience = typeof input.audience === "string" ? input.audience.trim() : "";
  if (!AUDIENCE.test(audience) || audience.includes(",")) {
    throw new ValidationError("Type the one audience the token is for", "connector.role_audience");
  }
  return { roleArn, audience, name };
}

/** The role's name, the last part of its ARN: its session's name and its source identity. */
export const roleName = (roleArn: string) => ROLE_ARN.exec(roleArn)?.[1] ?? "";

/** Tokens from STS for this process, set at boot when `AWS_ROLE_STS_REGION` is (`start.ts`); none: refused. */
let processTokens: AwsRoleTokens | null = null;

export function setAwsRoleTokens(tokens: AwsRoleTokens | null) {
  processTokens = tokens;
}

/** The tokens a caller's deps name (a test's), else this process's. */
export const awsRoleTokensOf = (deps: { awsRole?: AwsRoleTokens }) => deps.awsRole ?? processTokens;

/** A token as the role, for its audience, asked for the agent's workspace (`sts:ExternalId`): `AwsRoleRefused` when AWS refuses, `AwsRoleUnavailable` for anything else. */
async function askRoleToken(
  tokens: AwsRoleTokens | null,
  role: AwsRole,
  orgId: string,
): Promise<{ accessToken: string; expiresAt: Date }> {
  if (!tokens) {
    throw new ValidationError("This server doesn't sign agents in by an AWS role", "connector.aws_role_off");
  }
  const got = await tokens.token({
    roleArn: role.roleArn,
    name: roleName(role.roleArn),
    externalId: orgId,
    audience: role.audience,
    seconds: AWS_ROLE_TOKEN_SECONDS,
  });
  return { accessToken: got.token, expiresAt: got.expiresAt };
}

type Held = { accessToken: string; expiresAt: Date };

/**
 * The tokens this process holds, by the STS that signed them, then workspace, role and audience (ADR 0271, addendum of
 * 2026-12-03): in memory only, never written anywhere. The workspace is part of the key because it is the role's
 * external id: a token got for one workspace is never handed to another that names the same role.
 */
const held = new WeakMap<AwsRoleTokens, Map<string, Held | Promise<Held>>>();

const heldKey = (role: AwsRole, orgId: string) => JSON.stringify([orgId, role.roleArn, role.audience]);

/**
 * The role's token for its audience, as this process holds it while more than `AWS_ROLE_EARLY_MS` is left, else a new
 * one from STS; calls that need one at the same time share one ask. `fresh`: STS is asked whatever is held (a
 * connection being made is checked against AWS as it stands). Throws as `askRoleToken`.
 */
export async function awsRoleToken(
  deps: { awsRole?: AwsRoleTokens },
  role: AwsRole,
  orgId: string,
  at: Date = new Date(),
  fresh = false,
): Promise<Held> {
  const tokens = awsRoleTokensOf(deps);
  if (!tokens) return askRoleToken(tokens, role, orgId);
  let byKey = held.get(tokens);
  if (!byKey) {
    byKey = new Map();
    held.set(tokens, byKey);
  }
  const key = heldKey(role, orgId);
  const kept = byKey.get(key);
  if (kept && !fresh) {
    if (kept instanceof Promise) return kept;
    if (kept.expiresAt.getTime() - at.getTime() >= AWS_ROLE_EARLY_MS) return kept;
  }
  const asking = askRoleToken(tokens, role, orgId).then(
    (got) => {
      // A token that ends before it could be used (this clock ahead of AWS's, with no `exp` to read) is never held:
      // every call would ask again.
      if (got.expiresAt.getTime() <= at.getTime()) throw new AwsRoleUnavailable("token", "expired");
      forgetEnded(byKey, at);
      if (fresh || byKey.get(key) === asking) byKey.set(key, got);
      return got;
    },
    (error: unknown) => {
      // AWS refusing the role ends what was held for it; any other failure (STS busy) keeps a token still good.
      if (byKey.get(key) === asking || error instanceof AwsRoleRefused) byKey.delete(key);
      throw error;
    },
  );
  // A fresh ask (a connection being made) is shared by nobody: until it succeeds, calls keep what is held.
  if (!fresh) byKey.set(key, asking);
  return asking;
}

/** Tokens past their end are let go, so what is held is only what may still be sent. */
function forgetEnded(byKey: Map<string, Held | Promise<Held>>, at: Date) {
  const now = at.getTime();
  for (const [key, kept] of byKey) {
    if (!(kept instanceof Promise) && kept.expiresAt.getTime() <= now) byKey.delete(key);
  }
}

/**
 * The server refused `accessToken` (a 401): this process stops holding it, so the next call asks STS again. A token
 * another call got meanwhile stays.
 */
export function dropAwsRoleToken(deps: { awsRole?: AwsRoleTokens }, role: AwsRole, orgId: string, accessToken: string) {
  const tokens = awsRoleTokensOf(deps);
  const byKey = tokens ? held.get(tokens) : undefined;
  const key = heldKey(role, orgId);
  const kept = byKey?.get(key);
  if (kept && !(kept instanceof Promise) && kept.accessToken === accessToken) byKey?.delete(key);
}
