import { exposedToolName } from "./connectors/mcp";
import type { Approval } from "./tools/gateway";

/** Where a person says yes themselves to a call their company's door holds: its address, its sign-in, and for whom. */
export interface ApprovalDoor {
  door: string;
  signIn: string;
  client: string;
  /** The role the agent signs in with there: a yes is for one agent. */
  agent: string;
  /** The held tool by the door's own name for it. */
  tool: string;
}

/**
 * The companies' doors (`APPROVAL_DOORS`, one entry for each company): its address, its sign-in, the tools it holds as
 * a mail, and the role of each of its agents by the agent's id here. No secrets. Read at start, so a setting that is no
 * JSON stops the server instead of leaving a held mail without its words.
 */
type CompanyDoor = Omit<ApprovalDoor, "agent" | "tool"> & { tools: string[]; agents: Record<string, string> };

const COMPANY_DOORS = JSON.parse(process.env.APPROVAL_DOORS || "[]") as CompanyDoor[];

/** Whether an agent's name for a tool is a connection's own prefix and that server's tool (`exposedToolName`). */
const namesTool = (exposed: string, tool: string) =>
  [...exposed].some((c, at) => c === "_" && exposedToolName(exposed.slice(0, at), tool) === exposed);

export function doorOf(row: Pick<Approval, "tool" | "agentId">, doors = COMPANY_DOORS): ApprovalDoor | null {
  for (const { door, signIn, client, tools, agents } of doors) {
    const agent = agents[row.agentId];
    const tool = tools.find((held) => namesTool(row.tool, held));
    if (agent && tool) return { door, signIn, client, agent, tool };
  }
  return null;
}
