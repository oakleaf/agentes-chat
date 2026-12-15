import { describe, expect, test } from "bun:test";
import {
  ApprovalChannelUnavailable,
  type AwsApprovalChannelParts,
  createAwsApprovalChannel,
  parseOutsideAsk,
} from "../src/approval-channel";

/**
 * Another system's approval channel over AWS (ADR 0273), with clients that record what they are sent: which role is
 * become and how, that every call is signed as it, and which answers mean "nothing was decided".
 */
const ASK = {
  approval: "1",
  issued_at: "2026-12-15T12:00:00Z",
  decide_by: "2026-12-22T12:00:00Z",
  state: "waiting",
  title: "Clerk asks",
  facts: [{ label: "Adds", value: "x" }],
  whole: true,
  shown: "sha256:1",
  said: "",
  deciders: ["ana@acme.com"],
  page: "https://there.example/?id=1",
};
const REVIEW = "https://there.example/?t=a&id=1(2)'*!";

function aws(answer: () => Response, messages: { Body?: string; ReceiptHandle: string }[] = []) {
  const roles: unknown[] = [];
  const calls: { url: string; init: RequestInit }[] = [];
  const deleted: unknown[] = [];
  const queues = { made: 0, refuses: null as Error | null };
  class Command {
    constructor(readonly input: unknown) {}
  }
  class ReceiveMessageCommand extends Command {}
  class DeleteMessageCommand extends Command {}
  const parts = {
    sts: async () => ({
      AssumeRoleCommand: Command,
      STSClient: class {
        async send(command: Command) {
          roles.push(command.input);
          return {
            Credentials: {
              AccessKeyId: "ASIAEXAMPLE",
              SecretAccessKey: "secret-example",
              SessionToken: "session-example",
              Expiration: new Date(Date.now() + 3600_000),
            },
          };
        }
        destroy() {}
      },
    }),
    sqs: async () => ({
      ReceiveMessageCommand,
      DeleteMessageCommand,
      SQSClient: class {
        constructor() {
          queues.made++;
        }
        async send(command: Command) {
          if (queues.refuses) throw queues.refuses;
          if (command instanceof ReceiveMessageCommand) return { Messages: messages };
          deleted.push((command.input as { ReceiptHandle: string }).ReceiptHandle);
          return {};
        }
      },
    }),
    fetch: async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return answer();
    },
  } as unknown as AwsApprovalChannelParts;
  const channel = createAwsApprovalChannel(
    {
      region: "eu-north-1",
      role: "arn:aws:iam::123456789012:role/approvals",
      queue: "https://sqs.eu-north-1.amazonaws.com/123456789012/q",
      url: "https://decide.example/",
    },
    parts,
  );
  return { channel, roles, calls, deleted, queues };
}
const json = (status: number, body: unknown) => () => Response.json(body, { status });
const press = { decision: "approve" as const, shown: "sha256:1", person: "ana@acme.com" };

describe("another system's approval channel over AWS", () => {
  test("becomes its role with the fixed external id, once for many calls, and signs each call as it", async () => {
    const t = aws(json(200, ASK));
    await t.channel.read(REVIEW);
    await t.channel.decide(REVIEW, press);
    expect(t.roles).toEqual([
      expect.objectContaining({ RoleArn: "arn:aws:iam::123456789012:role/approvals", ExternalId: "approval-channel" }),
    ]);
    expect(t.calls.map((c) => c.init.method)).toEqual(["GET", "POST"]);
    for (const { url, init } of t.calls) {
      expect((init.headers as Record<string, string>).authorization).toContain("/eu-north-1/lambda/aws4_request");
      expect(new URL(url).searchParams.get("ask")).toBe(REVIEW);
      // As it was signed: AWS refuses a query written any other way.
      expect(url).not.toMatch(/[!'()*]/);
    }
    expect(JSON.parse(t.calls[1]?.init.body as string)).toEqual(press);
  });

  test("only the other system's own refusal says nothing was decided", async () => {
    expect(await aws(json(409, { refused: "changed", ...ASK })).channel.decide(REVIEW, press)).toMatchObject({
      refused: "changed",
      ask: { state: "waiting" },
    });
    expect(await aws(json(403, { refused: "not theirs" })).channel.decide(REVIEW, press)).toEqual({
      refused: "not theirs",
      ask: null,
    });
    for (const answer of [
      json(403, { Message: "Forbidden" }),
      json(502, { refused: "x" }),
      json(200, { state: "done" }),
      () => new Response("<html>"),
    ])
      await expect(aws(answer).channel.decide(REVIEW, press)).rejects.toThrow(ApprovalChannelUnavailable);
  });

  test("an answer that isn't an ask is never shown as one", () => {
    expect(parseOutsideAsk(ASK).shown).toBe("sha256:1");
    for (const wrong of [
      { state: "new" },
      { facts: [{ label: "Adds" }] },
      { whole: true, shown: null },
      { whole: false },
      { deciders: undefined },
      { decide_by: "soon" },
      { title: undefined },
    ])
      expect(() => parseOutsideAsk({ ...ASK, ...wrong })).toThrow(ApprovalChannelUnavailable);
  });

  test("word of a request leaves the queue only when it was dealt with", async () => {
    const t = aws(json(200, ASK), [
      { Body: JSON.stringify({ data: { review: REVIEW } }), ReceiptHandle: "a" },
      { Body: "not json", ReceiptHandle: "b" },
    ]);
    const words = await t.channel.take();
    expect(words.map((w) => w.review)).toEqual([REVIEW, ""]);
    expect(t.deleted).toEqual([]);
    await words[0]?.done();
    expect(t.deleted).toEqual(["a"]);
    // Looked at all day long: one client, not one a look.
    await t.channel.take();
    expect(t.queues.made).toBe(1);
  });

  test("a refused queue is told by its kind: AWS's words name the role and the queue", async () => {
    const t = aws(json(200, ASK));
    t.queues.refuses = Object.assign(new Error("arn:aws:sts::123456789012:assumed-role/approvals is not authorized"), {
      name: "AccessDenied",
    });
    const error = await t.channel.take().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApprovalChannelUnavailable);
    expect(String(error)).toContain("AccessDenied");
    expect(String(error)).not.toContain("arn:");
  });
});
