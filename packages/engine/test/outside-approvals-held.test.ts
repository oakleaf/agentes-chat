import { afterEach, beforeEach, expect, test } from "bun:test";
import { eq, schema } from "@agenteschat/db";
import { decideApproval, decideApprovals } from "../src";
import { type Fixture, setup } from "./fixtures";

/**
 * A card a newer version made for another system's request (ADR 0273), met by this one after going back to it: this
 * version can't ask that system, so it must not say anything was decided.
 */
let f: Fixture;
beforeEach(async () => {
  f = await setup();
});
afterEach(async () => {
  await f?.close();
});

test("another system's request is neither approved, refused nor approved with the others here", async () => {
  const id = Bun.randomUUIDv7();
  await f.db.insert(schema.approvals).values({
    id,
    orgId: f.org.id,
    agentId: f.agent.id,
    channelId: f.general.id,
    threadRootId: id,
    toolUseId: id,
    tool: "outside_ask",
    scope: "outside:ask",
    params: {},
    actionHash: id,
    title: "Clerk asks to change the company acme",
    detail: "Adds: lease: true",
    expiresAt: new Date(Date.now() + 3600_000),
    outside: true,
  });
  const deps = { db: f.db, pubsub: f.pubsub };
  for (const decision of ["approve", "refuse"] as const) {
    await expect(decideApproval(deps, f.owner.id, f.org.id, id, { decision })).rejects.toThrow("another system's");
  }
  const several = await decideApprovals(deps, f.owner.id, f.org.id, { ids: [id], decision: "approve" });
  expect(several).toEqual({ approvals: [], skipped: [id] });
  const [row] = await f.db.select().from(schema.approvals).where(eq(schema.approvals.id, id));
  expect(row?.status).toBe("pending");
});
