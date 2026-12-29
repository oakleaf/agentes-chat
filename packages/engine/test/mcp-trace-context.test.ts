import { afterEach, expect, test } from "bun:test";
import { eq, schema } from "@agenteschat/db";
import { decideApproval, decideApprovals } from "../src";
import { closeWorlds } from "./autonomy/harness";
import { vaultWorld } from "./confidential-fixtures";

afterEach(async () => {
  await closeWorlds();
});

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-01$/;

/** A run that reads the vault, then changes a record (it asks), then reads it again once the person approved. */
const script = {
  kai: [
    { calls: [{ name: "vault_list_records", input: {} }] },
    {
      calls: [
        {
          name: "vault_change_record",
          input: { id: "r1", note: "seen", why: "The person asked for this change to the record just now, here." },
        },
      ],
    },
    { calls: [{ name: "vault_list_records", input: {} }] },
    { text: "Changed." },
  ],
};

/** The run, its server's calls (each trace and span as sent) and the tool.call audit rows with how they ended. */
async function traced(listed: boolean) {
  const w = await vaultWorld({ agents: ["kai"], changeAsks: true, listed, script });
  await w.say("@kai list the records and change r1");
  await w.settle();
  const [asked] = await w.db.select().from(schema.approvals);
  await decideApproval({ db: w.db, pubsub: w.f.pubsub }, w.owner.id, w.org.id, asked?.id ?? "", {
    decision: "approve",
  });
  await w.settle();
  const [approval] = await w.db.select().from(schema.approvals);
  const [run] = await w.db
    .select()
    .from(schema.agentRuns)
    .where(eq(schema.agentRuns.id, approval?.runId ?? ""));
  const calls = w.vault.requests.map((r) => {
    const [, traceId, spanId] = TRACEPARENT.exec(String(r.meta?.traceparent ?? "")) ?? [];
    return { name: r.name, traceId, spanId, baggage: r.meta?.baggage };
  });
  const audit = (await w.db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "tool.call")))
    .filter((a) => a.outcome !== "pending")
    .map((a) => ({ tool: a.targetId, trace: (a.details as { trace?: unknown }).trace, approvalId: a.details }));
  return { w, run, approval, calls, audit };
}

test("one run is one trace: each call to a server is its own span, kept on its audit row; the approved call carries its approval", async () => {
  const { run, approval, calls, audit } = await traced(true);
  const trace = run?.id.replaceAll("-", "");
  expect(trace).toMatch(/^[0-9a-f]{32}$/);
  expect(approval?.status).toBe("approved");

  // Three calls left for the server, all in the run's trace, each with a span of its own.
  expect(calls.map((c) => c.name)).toEqual(["list_records", "change_record", "list_records"]);
  expect(calls.map((c) => c.traceId)).toEqual([trace, trace, trace]);
  const spans = calls.map((c) => c.spanId);
  expect(spans.every((s) => s && s !== "0000000000000000")).toBe(true);
  expect(new Set(spans).size).toBe(3);

  // Only the approved call names its approval: the approval's id and the person who decided it, as W3C Baggage.
  expect(calls.map((c) => c.baggage)).toEqual([
    undefined,
    `agentes.approval.id=${approval?.id},agentes.approval.approver=${approval?.decidedByUserId}`,
    undefined,
  ]);

  // Each call's audit row keeps the trace and span the server was sent, so the server's record of that exact call is
  // found from it; the two reads of the same tool are told apart by their spans alone.
  const byTool = (tool: string) => audit.filter((a) => a.tool === tool).map((a) => a.trace);
  expect(byTool("vault_list_records")).toEqual(
    expect.arrayContaining([
      { traceId: trace, spanId: spans[0] },
      { traceId: trace, spanId: spans[2] },
    ]),
  );
  expect(byTool("vault_change_record")).toEqual([{ traceId: trace, spanId: spans[1] }]);
});

test("a server the operator didn't list gets the trace, never the approval (it names a person)", async () => {
  const { run, calls } = await traced(false);
  const trace = run?.id.replaceAll("-", "");
  expect(calls.map((c) => c.traceId)).toEqual([trace, trace, trace]);
  expect(calls.map((c) => c.baggage)).toEqual([undefined, undefined, undefined]);
});

const APPROVAL = "chat.agentes/approval";
const named = (w: Awaited<ReturnType<typeof vaultWorld>>) => w.vault.requests.map((r) => r.meta?.[APPROVAL]);

test("a call a person approved names that approval by its id to any server; a call nobody was asked about names none", async () => {
  const { w, approval } = await traced(false);
  expect(named(w)).toEqual([undefined, approval?.id, undefined]);

  // The same change on an agent that does not ask: it runs, and nothing it sends claims a person's yes.
  const free = await vaultWorld({ agents: ["kai"], changeAsks: false, listed: false, script });
  await free.say("@kai list the records and change r1");
  await free.settle();
  expect(await free.db.select().from(schema.approvals)).toEqual([]);
  expect(free.vault.requests.map((r) => r.name)).toEqual(["list_records", "change_record", "list_records"]);
  expect(named(free)).toEqual([undefined, undefined, undefined]);
});

test("approved along with others in one press, the call names its approval the same way", async () => {
  const w = await vaultWorld({ agents: ["kai"], changeAsks: true, listed: false, script });
  await w.say("@kai list the records and change r1");
  await w.settle();
  const [asked] = await w.db.select().from(schema.approvals);
  await decideApprovals({ db: w.db, pubsub: w.f.pubsub }, w.owner.id, w.org.id, {
    ids: [asked?.id ?? ""],
    decision: "approve",
  });
  await w.settle();
  expect(named(w)).toEqual([undefined, asked?.id, undefined]);
});
