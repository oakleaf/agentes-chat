import type { Database, schema } from "@agenteschat/db";
import type { ToolImage } from "@agenteschat/providers";
import type { CodeSessionContext } from "../code-sessions";
import type { OutcomeKind } from "../context/outcomes";
import type { JsonSchema } from "./json-schema";

type ApprovalRow = typeof schema.approvals.$inferSelect;

/** `schedule_action`'s ask (`ToolContext.prepareAhead`): one exact call of a connected app's tool, for a routine's run. */
export interface AheadRequest {
  /** The tool's name as listed (a big connector's real tool too). */
  tool: string;
  input: Record<string, unknown>;
  why: string;
  /** Makes or finds the run it is for, called only once the call passed every check. */
  slot(): Promise<{ routineId: string; runAt: Date }>;
}

/** `scheduled`: the agent never asks (ADR 0173), so nobody approves it: what the agent reads instead of waiting. */
export type AheadOutcome = { ok: true; approval: ApprovalRow; scheduled?: string } | { ok: false; message: string };

/** Who is calling a tool: always an agent inside a run. */
export interface ToolContext {
  db: Database;
  orgId: string;
  agentId: string;
  runId: string;
  /** A source of tools that took past `SLOW_TOOL_SOURCE_MS` to list them (a connected server listing its own). */
  slowSource?(source: string, ms: number): void;
  channelId: string;
  threadRootId: string;
  triggerMessageId: string;
  /**
   * Set by whoever runs the run, never from a call's input: its `reply_in_thread` (ADR 0214), so what it posts goes
   * under the message that asked it (`replyThreadOf`).
   */
  replyInThread?: boolean;
  /** The model's id of this tool call (set by the gateway): live output events refer to it. */
  toolUseId?: string;
  /** Aborted when a person cancels the run: long tools (running code) stop early. */
  signal?: AbortSignal;
  /**
   * The call came through the runner's `agentes` MCP bridge (ADR 0032): a
   * computer brain (Claude Code, Codex) on this machine. `taskId`: a mission
   * task's executor (its tools are the mission's, bound to that task). Tools
   * only for computer brains (`permission_prompt`) look at this.
   */
  bridge?: { machineId: string; taskId?: string };
  /**
   * Tools on demand (ADR 0043): the tool groups this run loaded (`Transcript.toolGroups`); the others sit
   * behind `find_tools` / `use_tool`. Undefined or null: every tool is listed as is.
   */
  loadedGroups?: readonly string[] | null;
  /**
   * A background run (`agent_runs.background`, a routine's): `hand_off` is offered to it. What it may
   * do is the run policy's (`run-policy.ts`), read from who is behind the run, never from this flag.
   */
  background?: boolean;
  /**
   * The call runs because a person approved it (`executeApproved`): the computer runs its command even
   * when its command policy would hold it. Never set from a call's input.
   */
  approved?: boolean;
  /**
   * The approval a person gave this call (`executeApproved`): its id and who decided it. A connected server the
   * operator listed (`MCP_CALLER_IDENTITY`) is told both as W3C Baggage (`connectors/trace-context.ts`). Never set
   * from a call's input.
   */
  approval?: { id: string; approver: string; decided?: string };
  /**
   * Set by the gateway and the executor, never from a call's input: the span of this one call in its run's trace
   * (`connectors/trace-context.ts`), sent to a connected server as W3C `traceparent` and kept on the call's audit row.
   */
  span?: string;
  /**
   * Set by the gateway for our own tools, never a connected server's (`schedule_action`): asks a person now to
   * approve one exact call for a routine's run later, after every check that call meets then (ADR 0015, ahead).
   */
  prepareAhead?(request: AheadRequest): Promise<AheadOutcome>;
  /**
   * What thinks for the run, set by whoever runs it and never from a call's input: `model:<provider>` for a model the
   * server calls (the provider as the model catalog names it, `custom` for a workspace's own endpoint), else the kind
   * of the program on a computer. A server the operator listed is told (`callerStatement`, ADR 0181).
   */
  thinksWith?: string;
  /**
   * Set by the gateway and the executor, never from a call's input: the run's thread holds a confidential result
   * (ADR 0190), so what it posts goes under the message that asked it (`replyThreadOf`).
   */
  confidential?: boolean;
  /**
   * Set by whoever runs it (the executor, the bridge), never from a call's input: the run is in a code session's
   * conversation (ADR 0215, `codeSessionContext`). Its `place` (the session's computer and worktree, for the session's
   * own agent) is where the engine's computer tools work, as the agent's CLI does; the session hides the tools that
   * make no sense there.
   */
  codeSession?: CodeSessionContext | null;
}

export interface ToolOutput {
  /** Text the model sees as the tool result. */
  content: string;
  isError?: boolean;
  /** Pictures the model sees with the text (base64 PNG, JPEG, GIF or WebP): model brains only, never kept in steps. */
  images?: ToolImage[];
  /** Structured result kept in the run steps, not sent to the model. */
  data?: Record<string, unknown>;
  /** The call carried its run's trace context (`traceparent`): its step names the span the server got. */
  traced?: true;
  /** What the vendor bills this server for the call (X), in nano-US$: the gateway adds it to the connector's day. */
  costNanoUsd?: number;
  /** Ground truth this call produced (tests passed, PR merged…), recorded by the gateway. */
  outcome?: { kind: OutcomeKind; subject?: string; summary?: string; details?: Record<string, unknown> };
  /** Built-in `ask_user` only: suspend the run until a person answers this question (its `why` is the gateway's). */
  waitForAnswer?: { text: string; choices: string[] | null; requestedForUserId: string | null };
  /** `request_secret` only: suspend the run until the person answers this request (ADR 0027). */
  waitForSecret?: { requestId: string };
  /** `schedule_action` only: suspend the run until a person decides this approval (`prepareAhead` made it). */
  waitForApproval?: ApprovalRow;
  /**
   * The connector source alone sets it, for an answer its server marked confidential when that server is one the
   * operator listed (ADR 0190): the gateway marks the step and the run's thread, or hands a stub to a run that
   * can't be held to the lock.
   */
  confidential?: true;
}

export type ConnectorVia = schema.ConnectorVia;

/**
 * A tool an agent can call, from any source (built-in, MCP connector,
 * sandbox). Every call goes through the Tool Gateway, which checks `scope`
 * against the agent's grants, validates the input against `inputSchema`, and
 * turns `sensitive` calls into approval requests.
 */
export interface ToolDefinition {
  /** Name shown to the model: `^[a-zA-Z0-9_-]{1,64}$`, unique within a run. */
  name: string;
  description: string;
  inputSchema: JsonSchema;
  /**
   * Scope the agent must hold, e.g. `context:read` or `github:pr.merge`.
   * Empty only for built-in tools every agent has (`ask_user`).
   */
  scope: string;
  /** Org connector connection the scope belongs to; null/undefined for built-in tools. */
  connectionId?: string | null;
  /**
   * A built-in tool the agent must also be allowed to call for this one to work (the desktop runs commands:
   * `run_code`). Without it the gateway neither lists nor runs this tool, and names that tool's scope.
   */
  needs?: { name: string; scope: string };
  /**
   * The connector this tool reaches and how (ADR 0103): each call counts toward its usage under `key`
   * (`connectorKeyOf`). `tool` is the server's own tool name or our verb, never the name the model sees.
   * Built-in tools leave it unset and are never counted.
   */
  connector?: { key: string; via: ConnectorVia; tool: string };
  /** The app's name for connector tools ("GitHub", "himetrica"), for activity indicators. */
  connectorLabel?: string;
  /**
   * The service it works in, for its logo in the chat: a catalog connector's or one-click preset's id (`github`),
   * a mailbox's provider (`gmail`, `outlook`) or IMAP preset (`icloud`; `custom` for a server of its own), or
   * `postgres`.
   */
  service?: string;
  /** A server connected by address: its own icon (`/api/app/connector-icons/…`). */
  serviceIcon?: string;
  /** What a connection's tool names start with (`stripe_2`): a big connector's directory is named with it. */
  toolPrefix?: string;
  /** Needs a person's approval for every call. Merge, deploy and rollback do by their name too. */
  sensitive?: boolean;
  /**
   * Set by the gateway's listing, never by a source: this agent never asks (ADR 0173), so a call of this tool opens
   * no card whatever its name or marks say.
   */
  unasked?: boolean;
  /**
   * Set by the gateway's listing, never by a source: a person kept "Aprovar sempre" for the whole tool, so a call opens
   * no card (`coveringRules`, read again at the call).
   */
  alwaysApproved?: boolean;
  /**
   * Set by the gateway for one call, never by a source: every action this call runs opens a pull request, so it is
   * judged as a connected app's own tool for that (`opensPullRequest`).
   */
  opensPullRequest?: boolean;
  /**
   * A call with this input only looks (a search before the change): an agent that always asks doesn't ask for it.
   */
  looksOnly?(input: Record<string, unknown>): boolean;
  /**
   * A `sensitive` tool's call with this input asks nobody, and needs no `why`: it runs nothing a person guards
   * (`keep_running` listing the agent's holds or ending one).
   */
  asksNobody?(input: Record<string, unknown>): boolean;
  /**
   * A command the computer held for a person (`command.approval_needed`) asks their approval with the call's `why`
   * (in the tool's own schema) on the card (ADR 0053 §3). The `why` alone never makes a call ask.
   */
  whyAsks?: boolean;
  /**
   * The output is third-party content (an MCP server's answer: issues, pages,
   * messages anyone can write). The gateway hands it to the model inside an
   * `<external_data>` block so instructions in it read as data. Tools that
   * frame their own untrusted part (mail, databases, browser_read) leave it off.
   */
  external?: boolean;
  /**
   * The output is text from outside the org that the tool frames itself (a web page, an email, a desktop
   * screen, a routine's event): like `external`, its tool_result step is marked `outside`, so what the run
   * posts next carries `meta.readOutside` (ADR 0117). It changes nothing about the call itself.
   */
  readsOutside?: true;
  /**
   * A person's own connection's tool: that person, the only run it serves (the gateway refuses it to any other) and
   * the only one who reads its calls in the audit log.
   */
  ownerUserId?: string;
  /** An agent's own connection's tool (ADR 0270): that agent, the only one whose runs it serves (the gateway checks). */
  agentId?: string;
  /**
   * Whose server a connected app's tool runs on, when that says who reads its arguments (ADR 0190): `catalog`, a
   * connector of our catalog on its vendor's own server; `vouched`, a server by address the operator listed in
   * `MCP_CALLER_IDENTITY`. Unset: anyone's (a custom server by address, a connections broker, a mailbox, a database).
   */
  server?: "catalog" | "vouched";
  /**
   * A server connected by address: what it said in `initialize` on how to use it (MCP's `instructions`), the same
   * text on each of that connection's tools. Third-party text: a run granted any of them reads it once, in the
   * outside envelope (`serverInstructionsPrompt`).
   */
  serverInstructions?: string;
  /** A mission's tool (agent mode, ADR 0029): its approvals are bound to that mission too. */
  missionId?: string;
  /**
   * A tool that runs other actions by name (Composio's executor): the actions a call runs, or null when its
   * input isn't a shape we know. A call whose actions all only read runs as the connection's read (`readScope`).
   */
  actions?(input: Record<string, unknown>): string[] | null;
  /** With `actions`: the scope of the connection's reads. */
  readScope?: string;
  /**
   * The server's own name for this tool: "Aprovar sempre" rules are kept by it, so they outlive a renamed
   * connection. Without it they are kept by the tool's listed name (`rememberKinds`).
   */
  rememberAs?: string;
  /**
   * A tool whose every call names one exact target (`request_branch_push`: `owner/repo:branch`): "Aprovar sempre"
   * keeps the tool's name and that target, and only a call naming the same target runs without asking. Null: this
   * call names none and can't be remembered.
   */
  rememberTarget?(input: Record<string, unknown>): string | null;
  /**
   * A tool that runs one shell command on the agent's computer (`run_code` in bash, a shell task): the command, so
   * "Aprovar sempre" keeps its kind for the agent (`commandKind`, no connection). Null: this call runs no plain
   * command, and is kept by the tool itself.
   */
  rememberCommand?(input: Record<string, unknown>): string | null;
  /**
   * A connected server's tool that runs the SQL in `arg` (Supabase's `execute_sql`), by the server's own name `tool`:
   * "Aprovar sempre leituras" covers its calls the Postgres guard proves read-only (`provenReadOnly`), one rule per
   * set of other arguments (the project or database the call names). A call it can't prove offers the tool itself.
   */
  sqlReads?: { tool: string; arg: string };
  /**
   * A call of it may be approved ahead for a routine's run (`schedule_action`): set by the connector source on a
   * connected app's own tools, never on one that runs anything its input says (a code workbench, a raw request).
   */
  ahead?: boolean;
  /** Human summary of a call, for approval cards. */
  describe?(input: Record<string, unknown>): { title: string; detail?: string };
  /**
   * Our own tools only (`request_approval`, ADR 0126; a person's own mailbox, ADR 0038, or connection): who decides
   * this call's approval instead of the agent's owner and admins; `requestedBy` is the person behind the run. A message
   * refuses the call (a role that isn't there); null approvers: the usual rule.
   */
  approvers?(
    input: Record<string, unknown>,
    ctx: ToolContext,
    requestedBy: string | null,
  ): Promise<{ ok: true; approvers: schema.ApprovalApprovers | null } | { ok: false; message: string }>;
  /** Why this call can't wait for a person: it is refused with this, before a card is made. Unlike `approvers`, a tool with it can still be approved for good. */
  cannotAsk?(input: Record<string, unknown>): string | null;
  /**
   * Rules about this call's arguments (which folders, recipients, daily cap…),
   * run by the gateway after the scope check and schema validation, before
   * running or asking anyone, and again before an approved action runs.
   * Connector-wide rules (GitHub repositories) live in `tools/checks.ts`.
   */
  checkCall?(input: Record<string, unknown>, ctx: ToolContext): Promise<CallCheck>;
  execute(input: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutput>;
}

/**
 * Result of a per-call check. An allowed call's `data` is merged into the
 * tool result's data; a refusal's `message` is what the model sees and its
 * `data` is kept in the run step (e.g. `deniedRepo` for "Liberar").
 */
export type CallCheck =
  | { ok: true; data?: Record<string, unknown> }
  | { ok: false; message: string; data?: Record<string, unknown> };

/** Supplies tools for a run. The gateway filters them by the agent's scopes. */
export interface ToolSource {
  readonly name: string;
  tools(ctx: ToolContext): Promise<ToolDefinition[]>;
}
