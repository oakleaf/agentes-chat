import type { Approval } from "./tools/gateway";

/** What a company's door says of a tool it holds until one of its people approved the call here. */
export interface SaidDoor {
  door: string;
  /** The role the agent signs in with there. */
  agent: string;
  /** The held tool by the door's own name for it. */
  tool: string;
}

/** Where a door says it, in the held tool's own `_meta`: `{ door, agent }`. */
export const DOOR_META_KEY = "chat.agentes/door";

/** The door a listed tool names in its `_meta`, if it names one whole. */
export function saidDoor(tool: string, meta: Record<string, unknown> | undefined): SaidDoor | undefined {
  const { door, agent } = Object(meta?.[DOOR_META_KEY]) as Record<string, unknown>;
  if (typeof door !== "string" || !door.startsWith("https://") || typeof agent !== "string" || !agent) return undefined;
  return { door, agent, tool };
}

/** A request's door, as it was when the agent asked (`approvals.origin`): the approval here is what it goes by. */
export const doorOf = (row: Pick<Approval, "origin">) => (row.origin?.door as SaidDoor | undefined) ?? null;
