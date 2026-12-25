/**
 * A person's own yes at their company's door, for a tool that door lets through only on one. Given from
 * this page with the person's own sign-in there, which this app's server never holds: the door hears it from them.
 * The door keeps the approval's id and the call's hash, and the approved call names the id (`connectors/mcp.ts`).
 */
import { ApiError } from "./http";
import type { Approval } from "./types";

export type ApprovalDoor = NonNullable<Approval["door"]>;
type Asked = Pick<Approval, "id" | "params" | "door">;

/** The person's token for a door, from a sign-in of their own there (web: a window, `door-sign-in.ts`). */
export type DoorSignIn = (door: ApprovalDoor) => Promise<string>;

/**
 * Signs the person in at the door that holds this one, if one does, and returns the giving of their yes. The yes is
 * given after this app's own approval and names that decision (when it was committed): the door lets the call through
 * only when the call names the same one.
 */
export async function doorYes(
  { id, params, door }: Asked,
  signIn: DoorSignIn | undefined,
): Promise<(decidedAt: string | null) => Promise<void>> {
  if (!door) return async () => {};
  if (!signIn) throw new ApiError(409, "door.elsewhere", "Approve this one in the web app");
  const bearer = await signIn(door);
  return async (decidedAt) => {
    if (!decidedAt) return;
    const answer = await fetch(door.door, {
      method: "POST",
      headers: {
        authorization: `Bearer ${bearer}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "approvals___decide",
          arguments: {
            approval: id,
            agent: door.agent,
            decision: "approve",
            decided: decidedAt,
            call: { name: door.tool, arguments: params ?? {} },
          },
        },
      }),
    });
    const text = await answer.text();
    const line = text.startsWith("{")
      ? text
      : (text
          .split("\n")
          .find((l) => l.startsWith("data: "))
          ?.slice(6) ?? "{}");
    const { result } = JSON.parse(line) as { result?: { isError?: boolean; content?: { text?: string }[] } };
    // the door's own words, shown as any refusal of this app's server is
    if (!answer.ok || !result || result.isError)
      throw new ApiError(409, "door.refused", result?.content?.[0]?.text ?? "The door did not take this approval");
  };
}
