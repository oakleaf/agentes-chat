/**
 * Another system's requests for a person's approval (ADR 0273): a queue that says one was asked or moved, and an address
 * that tells one request (`read`) and takes a person's decision on it (`decide`). Both as one AWS role of the other
 * system's naming, which this server's own AWS identity becomes: no key is read or kept.
 */

/** One request as the other system tells it: every word is its own, and nothing here adds to them. */
export interface OutsideAsk {
  /** Its id there. */
  approval: string;
  /** When it was asked and until when it may be decided; absent once it is gone. */
  issuedAt: string | null;
  decideBy: string | null;
  state: OutsideAskState;
  title: string;
  facts: { label: string; value: string }[];
  /** The facts say all of it and it may be decided now: without it, it is decided on the other system's own page. */
  whole: boolean;
  /** The digest of exactly these words and this request: a decision names it. Null when `whole` is false. */
  shown: string | null;
  /** What came of it, in words. */
  said: string;
  /** The addresses of who may decide it now. */
  deciders: string[];
  /** Its page there. */
  page: string;
}

export const OUTSIDE_ASK_STATES = [
  "waiting",
  "approved",
  "running",
  "done",
  "replaced",
  "refused",
  "failed",
  "expired",
  "unclear",
  "gone",
] as const;
export type OutsideAskState = (typeof OUTSIDE_ASK_STATES)[number];

export interface OutsideDecision {
  decision: "approve" | "refuse";
  shown: string;
  /** The address the other system knows the person who pressed by. */
  person: string;
}

/** `refused`: the other system decided nothing, and why. `ask`: the request as it stands after, when it said so. */
export interface OutsideAnswer {
  refused: string | null;
  ask: OutsideAsk | null;
}

export interface ApprovalChannel {
  /** Waits up to 20 s for word of requests: each one's link, and `done` once it was dealt with (else it comes again). */
  take(): Promise<{ review: string; done(): Promise<void> }[]>;
  read(review: string): Promise<OutsideAsk>;
  decide(review: string, decision: OutsideDecision): Promise<OutsideAnswer>;
}

/** The other system or AWS didn't answer, or not as agreed: nothing is known of what it did. */
export class ApprovalChannelUnavailable extends Error {
  constructor(what: string) {
    super(`The approval channel didn't answer (${what})`);
    this.name = "ApprovalChannelUnavailable";
  }
}

export interface AwsApprovalChannel {
  region: string;
  /** The role to become, its queue and its address. */
  role: string;
  queue: string;
  url: string;
}

/**
 * The fixed external id the role asks for. Agents' own roles are always become with their workspace's id (ADR 0271),
 * which is never this word, so no connection anyone types can become this role.
 */
export const APPROVAL_CHANNEL_EXTERNAL_ID = "approval-channel";

const CALL_MS = 15_000;

const text = (v: unknown) => (typeof v === "string" ? v : null);

/** An answer as an ask; throws when it isn't one, so a field the other system renamed is never shown as empty. */
export function parseOutsideAsk(body: unknown): OutsideAsk {
  const b = (body ?? {}) as Record<string, unknown>;
  const facts = Array.isArray(b.facts) ? (b.facts as Record<string, unknown>[]) : null;
  const deciders = Array.isArray(b.deciders) ? b.deciders : null;
  const state = OUTSIDE_ASK_STATES.find((s) => s === b.state);
  const shown = b.shown === null ? null : text(b.shown);
  if (
    !state ||
    !facts?.every((f) => text(f?.label) !== null && text(f?.value) !== null) ||
    !deciders?.every((d) => text(d) !== null) ||
    typeof b.whole !== "boolean" ||
    b.whole !== (shown !== null) ||
    !text(b.approval) ||
    text(b.title) === null ||
    text(b.said) === null ||
    !text(b.page) ||
    (state !== "gone" && (!at(b.issued_at) || !at(b.decide_by)))
  )
    throw new ApprovalChannelUnavailable("not an ask");
  return {
    approval: b.approval as string,
    issuedAt: text(b.issued_at),
    decideBy: text(b.decide_by),
    state,
    title: b.title as string,
    facts: facts.map((f) => ({ label: f.label as string, value: f.value as string })),
    whole: b.whole,
    shown,
    said: b.said as string,
    deciders: deciders as string[],
    page: b.page as string,
  };
}

const at = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** The SDKs and the one call that isn't AWS's SDK's, so a test can stand in for AWS. */
export interface AwsApprovalChannelParts {
  sts: () => Promise<Pick<typeof import("@aws-sdk/client-sts"), "STSClient" | "AssumeRoleCommand">>;
  sqs: () => Promise<
    Pick<typeof import("@aws-sdk/client-sqs"), "SQSClient" | "ReceiveMessageCommand" | "DeleteMessageCommand">
  >;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
}

/** The channel over AWS: the SDKs are loaded on first use, so a server with no channel never loads them. */
export function createAwsApprovalChannel(
  { region, role, queue, url }: AwsApprovalChannel,
  parts: AwsApprovalChannelParts = {
    sts: () => import("@aws-sdk/client-sts"),
    sqs: () => import("@aws-sdk/client-sqs"),
    fetch: (u, init) => fetch(u, init),
  },
): ApprovalChannel {
  let held: { accessKeyId: string; secretAccessKey: string; sessionToken: string; expiration: Date } | null = null;

  let sqs: InstanceType<typeof import("@aws-sdk/client-sqs").SQSClient> | null = null;

  /** A call to the queue; what failed is told by its kind alone, as the role's is. */
  async function queued<T>(send: () => Promise<T>): Promise<T> {
    try {
      return await send();
    } catch (error) {
      if (error instanceof ApprovalChannelUnavailable) throw error;
      throw new ApprovalChannelUnavailable(`queue: ${error instanceof Error ? error.name : "unknown"}`);
    }
  }

  /** The role's session, taken again five minutes before it ends. */
  async function credentials() {
    if (held && held.expiration.getTime() - Date.now() > 5 * 60_000) return held;
    const { STSClient, AssumeRoleCommand } = await parts.sts();
    const client = new STSClient({ region, maxAttempts: 2 });
    try {
      const { Credentials: c } = await client.send(
        new AssumeRoleCommand({
          RoleArn: role,
          RoleSessionName: APPROVAL_CHANNEL_EXTERNAL_ID,
          ExternalId: APPROVAL_CHANNEL_EXTERNAL_ID,
          DurationSeconds: 3600,
        }),
        { abortSignal: AbortSignal.timeout(CALL_MS) },
      );
      if (!c?.AccessKeyId || !c.SecretAccessKey || !c.SessionToken || !c.Expiration) throw new Error("empty");
      held = {
        accessKeyId: c.AccessKeyId,
        secretAccessKey: c.SecretAccessKey,
        sessionToken: c.SessionToken,
        expiration: c.Expiration,
      };
      return held;
    } catch (error) {
      // Its kind alone: AWS's own words name both identities.
      throw new ApprovalChannelUnavailable(`role: ${error instanceof Error ? error.name : "unknown"}`);
    } finally {
      client.destroy();
    }
  }

  /** One signed call (AWS Signature Version 4, as a Lambda function's own address takes it). */
  async function call(method: "GET" | "POST", review: string, body?: string) {
    const [{ SignatureV4 }, { Sha256 }, as] = await Promise.all([
      import("@smithy/signature-v4"),
      import("@aws-crypto/sha256-js"),
      credentials(),
    ]);
    const { hostname, pathname, origin } = new URL(url);
    const signed = await new SignatureV4({ credentials: as, region, service: "lambda", sha256: Sha256 }).sign({
      method,
      protocol: "https:",
      hostname,
      path: pathname,
      query: { ask: review },
      headers: { host: hostname, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body } : {}),
    });
    let response: Response;
    let answer: unknown;
    try {
      // encodeURIComponent leaves !'()* as they are and the signature doesn't: the query is written as it was signed.
      const ask = encodeURIComponent(review).replace(
        /[!'()*]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      );
      response = await parts.fetch(`${origin}${pathname}?ask=${ask}`, {
        method,
        headers: signed.headers,
        redirect: "error",
        signal: AbortSignal.timeout(CALL_MS),
        ...(body ? { body } : {}),
      });
      answer = await response.json();
    } catch (error) {
      throw new ApprovalChannelUnavailable(error instanceof Error ? error.name : "unknown");
    }
    return { status: response.status, answer: (answer ?? {}) as Record<string, unknown> };
  }

  return {
    async take() {
      const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } = await parts.sqs();
      // One for good: it asks for the role's session again itself, before the last one ends.
      sqs ??= new SQSClient({ region, credentials, maxAttempts: 2 });
      const client = sqs;
      const { Messages: messages = [] } = await queued(() =>
        client.send(
          new ReceiveMessageCommand({
            QueueUrl: queue,
            MaxNumberOfMessages: 10,
            WaitTimeSeconds: 20,
            // Longer than ten requests take to read, each given 15 seconds; one that failed comes again after it.
            VisibilityTimeout: 180,
          }),
          { abortSignal: AbortSignal.timeout(30_000) },
        ),
      );
      return messages.map((m) => ({
        review: reviewOf(m.Body),
        done: async () => {
          await queued(() =>
            client.send(new DeleteMessageCommand({ QueueUrl: queue, ReceiptHandle: m.ReceiptHandle })),
          );
        },
      }));
    },
    async read(review) {
      const { status, answer } = await call("GET", review);
      if (status !== 200) throw new ApprovalChannelUnavailable(`read ${status}`);
      return parseOutsideAsk(answer);
    },
    async decide(review, decision) {
      const { status, answer } = await call("POST", review, JSON.stringify(decision));
      if (status === 200) return { refused: null, ask: parseOutsideAsk(answer) };
      const why = text(answer.refused);
      // Only the other system's own refusal says nothing was decided; AWS's, or an error, says nothing.
      if (why === null || ![400, 403, 409].includes(status)) throw new ApprovalChannelUnavailable(`decide ${status}`);
      return { refused: why, ask: "state" in answer ? parseOutsideAsk(answer) : null };
    },
  };
}

/** The link of the request an event (a CloudEvent) is about; "" when it names none. */
function reviewOf(body: string | undefined): string {
  try {
    return text(JSON.parse(body ?? "")?.data?.review) ?? "";
  } catch {
    return "";
  }
}
