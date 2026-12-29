import { describe, expect, test } from "bun:test";
import {
  AwsRoleRefused,
  type AwsRoleTokenRequest,
  type AwsRoleTokens,
  AwsRoleUnavailable,
} from "@agenteschat/adapters/aws-role";
import { AWS_ROLE_EARLY_MS, awsRoleToken, dropAwsRoleToken } from "../src/connectors/aws-role";

/** An agent role's token held in this process's memory alone (ADR 0271, addendum of 2026-12-03). */
describe("an AWS role's token in memory", () => {
  const ROLE = { roleArn: "arn:aws:iam::123456789012:role/co-acme-agent-cfo", audience: "co-acme-agents" };
  const WORKSPACE = "0a0a0a0a-0000-4000-8000-000000000000";
  const OTHER = "0b0b0b0b-0000-4000-8000-000000000000";
  const at = new Date("2026-12-03T21:00:00Z");

  function sts(refuse = new Set<string>(), state = { down: false, life: 300 }) {
    const asked: AwsRoleTokenRequest[] = [];
    const awsRole: AwsRoleTokens = {
      async token(request) {
        asked.push(request);
        await Bun.sleep(1);
        if (state.down) throw new AwsRoleUnavailable("token", "ThrottlingException");
        if (refuse.has(request.externalId)) throw new AwsRoleRefused("assume");
        return { token: `t${asked.length}`, expiresAt: new Date(at.getTime() + state.life * 1000) };
      },
    };
    return { deps: { awsRole }, asked, state };
  }

  test("one ask while more than two minutes are left; calls at the same time share it", async () => {
    const { deps, asked } = sts();
    const both = await Promise.all([awsRoleToken(deps, ROLE, WORKSPACE, at), awsRoleToken(deps, ROLE, WORKSPACE, at)]);
    expect(both.map((t) => t.accessToken)).toEqual(["t1", "t1"]);
    const later = new Date(at.getTime() + 300_000 - AWS_ROLE_EARLY_MS);
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, later)).accessToken).toBe("t1");
    const inside = new Date(later.getTime() + 1);
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, inside)).accessToken).toBe("t2");
    expect(asked).toHaveLength(2);
    expect(asked[0]).toMatchObject({ externalId: WORKSPACE, audience: ROLE.audience, seconds: 300 });
  });

  test("a token got for one workspace is never another's, and the audience is part of what is held", async () => {
    const { deps, asked } = sts(new Set([OTHER]));
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, at)).accessToken).toBe("t1");
    // The same role named from another workspace asks STS with that workspace as its external id, which it refuses.
    await expect(awsRoleToken(deps, ROLE, OTHER, at)).rejects.toBeInstanceOf(AwsRoleRefused);
    expect((await awsRoleToken(deps, { ...ROLE, audience: "co-beta-agents" }, WORKSPACE, at)).accessToken).toBe("t3");
    expect(asked.map((a) => [a.externalId, a.audience])).toEqual([
      [WORKSPACE, "co-acme-agents"],
      [OTHER, "co-acme-agents"],
      [WORKSPACE, "co-beta-agents"],
    ]);
  });

  test("a refused token is let go, one got since stays; a fresh ask replaces what is held, and a refusal drops it", async () => {
    const refuse = new Set<string>();
    const { deps } = sts(refuse);
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, at)).accessToken).toBe("t1");
    dropAwsRoleToken(deps, ROLE, WORKSPACE, "t0");
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, at)).accessToken).toBe("t1");
    dropAwsRoleToken(deps, ROLE, WORKSPACE, "t1");
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, at)).accessToken).toBe("t2");
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, at, true)).accessToken).toBe("t3");
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, at)).accessToken).toBe("t3");
    refuse.add(WORKSPACE);
    await expect(awsRoleToken(deps, ROLE, WORKSPACE, at, true)).rejects.toBeInstanceOf(AwsRoleRefused);
    await expect(awsRoleToken(deps, ROLE, WORKSPACE, at)).rejects.toBeInstanceOf(AwsRoleRefused);
  });

  test("a connection made while STS is busy keeps the token calls hold; one that ends at once is never held", async () => {
    const { deps, asked, state } = sts();
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, at)).accessToken).toBe("t1");
    state.down = true;
    await expect(awsRoleToken(deps, ROLE, WORKSPACE, at, true)).rejects.toBeInstanceOf(AwsRoleUnavailable);
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, at)).accessToken).toBe("t1");
    state.down = false;
    state.life = 0;
    await expect(awsRoleToken(deps, ROLE, WORKSPACE, at, true)).rejects.toBeInstanceOf(AwsRoleUnavailable);
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, at)).accessToken).toBe("t1");
    // Past its end a token is let go when another is got, and never sent.
    state.life = 900;
    const after = new Date(at.getTime() + 301_000);
    const other = { ...ROLE, audience: "co-beta-agents" };
    expect((await awsRoleToken(deps, other, WORKSPACE, after)).accessToken).toBe("t4");
    expect((await awsRoleToken(deps, ROLE, WORKSPACE, after)).accessToken).toBe("t5");
    expect(asked).toHaveLength(5);
  });

  test("a server that signs nobody in by a role says so", async () => {
    await expect(awsRoleToken({}, ROLE, WORKSPACE, at)).rejects.toMatchObject({ code: "connector.aws_role_off" });
  });
});
