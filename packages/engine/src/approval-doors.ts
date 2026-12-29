import type { Approval } from "./tools/gateway";

/** What a company's door says of a tool it holds: where its people say yes, and for which of its agents. */
export interface SaidDoor {
  door: string;
  /** The role the agent signs in with there: a yes is for one agent. */
  agent: string;
  /** The held tool by the door's own name for it. */
  tool: string;
}

/** Where a person says yes themselves to a call their company's door holds: its address, its sign-in, and for whom. */
export interface ApprovalDoor extends SaidDoor {
  signIn: string;
  client: string;
}

/** Where a door says it, in the held tool's own `_meta`: `{ door, agent }`. */
export const DOOR_META_KEY = "chat.agentes/door";

/**
 * The one sign-in of all companies' doors (`APPROVAL_SIGN_IN`: `{ signIn, client }`), never a door's own word: no door
 * can send a person to another sign-in page. No secrets. Read at start, so a setting that is no JSON stops the server
 * instead of leaving a held call without its yes.
 */
const SIGN_IN = JSON.parse(process.env.APPROVAL_SIGN_IN || "null") as Pick<ApprovalDoor, "signIn" | "client"> | null;

/** The door a listed tool names in its `_meta`, if it names one whole. */
export function saidDoor(tool: string, meta: Record<string, unknown> | undefined): SaidDoor | undefined {
  const { door, agent } = Object(meta?.[DOOR_META_KEY]) as Record<string, unknown>;
  if (typeof door !== "string" || !door.startsWith("https://") || typeof agent !== "string" || !agent) return undefined;
  return { door, agent, tool };
}

/**
 * A request's door, as it was when the agent asked (`approvals.origin`). Held there without `APPROVAL_SIGN_IN` too: it
 * then can't be approved here at all, instead of here alone and refused there.
 */
export function doorOf(row: Pick<Approval, "origin">, signIn = SIGN_IN): ApprovalDoor | null {
  const said = row.origin?.door as SaidDoor | undefined;
  return said ? { ...said, ...(signIn ?? { signIn: "", client: "" }) } : null;
}
