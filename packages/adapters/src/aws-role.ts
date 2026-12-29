/**
 * An agent's own sign-in by an AWS role (ADR 0271): this server's own AWS identity (an ECS task role, or whatever the
 * SDK's default chain finds) becomes the agent's role, naming it as the source identity, and as that role asks STS for
 * a web identity token for one audience. No key is read or kept: the role trusts this server's identity by name.
 */

/**
 * One token asked for: the role to become, the name it is known by, the workspace asking, the audience, how long the
 * token lives.
 */
export interface AwsRoleTokenRequest {
  roleArn: string;
  /** The role's own name: its session's name and its source identity (`sts:SourceIdentity`). */
  name: string;
  /**
   * The workspace the agent belongs to, as `sts:ExternalId`: never typed by anyone, so a role whose trust requires it
   * can be become only for its own workspace, whoever else on this server knows its ARN (ADR 0271 §2).
   */
  externalId: string;
  audience: string;
  seconds: number;
}

export interface AwsRoleTokens {
  token(request: AwsRoleTokenRequest): Promise<{ token: string; expiresAt: Date }>;
}

/**
 * STS refused this server the role or a token as it (`AccessDenied`): the role is gone, stopped, or doesn't trust this
 * server. Its message never carries AWS's own, which names both the server's identity and the role.
 */
export class AwsRoleRefused extends Error {
  constructor(readonly step: "assume" | "token") {
    super(step === "assume" ? "AWS refused this server the agent's role" : "AWS refused the agent's role a token");
    this.name = "AwsRoleRefused";
  }
}

/**
 * Any other failure (STS unreachable, throttled, the account's outbound identity federation off), said by its kind
 * alone: that call fails, the sign-in stays.
 */
export class AwsRoleUnavailable extends Error {
  constructor(
    readonly step: "assume" | "token",
    kind: string,
  ) {
    super(
      `AWS couldn't ${step === "assume" ? "give this server the agent's role" : "sign a token for the role"} (${kind})`,
    );
    this.name = "AwsRoleUnavailable";
  }
}

/** The shortest session STS gives: the role is only held for the one token asked as it. */
const SESSION_SECONDS = 900;

/** Each of the two calls ends by this, retries included: a tool call waits on them for at most 20 s. */
const CALL_MS = 10_000;

/**
 * STS's words for a refusal: STS's own query errors say `AccessDenied`, its newer JSON ones `AccessDeniedException`;
 * a request STS can never take (an audience it refuses) is refused too, so it isn't asked again as if STS were busy.
 */
const REFUSED = new Set(["AccessDenied", "AccessDeniedException", "ValidationError", "InvalidParameterValue"]);

/**
 * When a token ends on this server's clock: its own lifetime (`exp` minus `iat`, both on AWS's clock) from when it was
 * asked for, so a clock ahead of AWS's neither cuts its life short (every call fetching again) nor, behind, holds it
 * past its end. Null when the token doesn't say: STS's `Expiration` is used.
 */
export function endOnOurClock(token: string, asked: number): Date | null {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
    const life = Number(claims?.exp) - Number(claims?.iat);
    return Number.isFinite(life) && life > 0 && life <= 3600 ? new Date(asked + life * 1000) : null;
  } catch {
    return null;
  }
}

type Sdk = typeof import("@aws-sdk/client-sts");

/**
 * Tokens from STS at `region`'s endpoint (GetWebIdentityToken is regional only). The SDK is loaded on first use, so a
 * server that never signs in by a role never loads it; a test gives its own.
 */
export function createStsRoleTokens(
  region: string,
  load: () => Promise<Pick<Sdk, "STSClient" | "AssumeRoleCommand" | "GetWebIdentityTokenCommand">> = () =>
    import("@aws-sdk/client-sts"),
): AwsRoleTokens {
  let loaded: ReturnType<typeof load> | null = null;
  // A timeout throws (by default the SDK only warns); each call also ends by CALL_MS, its one retry included.
  const options = {
    region,
    maxAttempts: 2,
    requestHandler: { connectionTimeout: 3_000, requestTimeout: 4_000, throwOnRequestTimeout: true },
  };
  let own: InstanceType<Sdk["STSClient"]> | null = null;
  return {
    async token({ roleArn, name, externalId, audience, seconds }) {
      // A failed load is tried again next time, and said as STS not answering.
      loaded ??= load().catch((error: unknown) => {
        loaded = null;
        throw error;
      });
      const { STSClient, AssumeRoleCommand, GetWebIdentityTokenCommand } = await loaded.catch(() => {
        throw new AwsRoleUnavailable("assume", "sdk");
      });
      own ??= new STSClient(options);
      const said = (step: "assume" | "token", error: unknown) =>
        error instanceof Error && REFUSED.has(error.name)
          ? new AwsRoleRefused(step)
          : new AwsRoleUnavailable(step, error instanceof Error ? error.name : "unknown");
      const assumed = await own
        .send(
          new AssumeRoleCommand({
            RoleArn: roleArn,
            RoleSessionName: name,
            SourceIdentity: name,
            ExternalId: externalId,
            DurationSeconds: SESSION_SECONDS,
          }),
          { abortSignal: AbortSignal.timeout(CALL_MS) },
        )
        .catch((error: unknown) => {
          throw said("assume", error);
        });
      const c = assumed.Credentials;
      if (!c?.AccessKeyId || !c.SecretAccessKey || !c.SessionToken) throw new AwsRoleUnavailable("assume", "empty");
      const asRole = new STSClient({
        ...options,
        credentials: { accessKeyId: c.AccessKeyId, secretAccessKey: c.SecretAccessKey, sessionToken: c.SessionToken },
      });
      try {
        const asked = Date.now();
        const got = await asRole
          .send(
            new GetWebIdentityTokenCommand({
              Audience: [audience],
              DurationSeconds: seconds,
              SigningAlgorithm: "ES384",
            }),
            { abortSignal: AbortSignal.timeout(CALL_MS) },
          )
          .catch((error: unknown) => {
            throw said("token", error);
          });
        if (!got.WebIdentityToken || !got.Expiration) throw new AwsRoleUnavailable("token", "empty");
        return {
          token: got.WebIdentityToken,
          expiresAt: endOnOurClock(got.WebIdentityToken, asked) ?? got.Expiration,
        };
      } finally {
        asRole.destroy();
      }
    },
  };
}
