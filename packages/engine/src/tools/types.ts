import type { ExecAnswers, MachineReplies } from "@agenteschat/adapters";
import type { Database, schema } from "@agenteschat/db";
import type { ToolImage } from "@agenteschat/providers";
import type { SaidDoor } from "../approval-doors";
import type { RunAuthority } from "../authority";
import type { browserProfilesFor } from "../browser/profiles";
import type { CodeSessionContext } from "../code-sessions";
import type { CodingModelQuestion } from "../coding/provider";
import type { OutcomeKind } from "../context/outcomes";
import type { RunMission } from "../mission-context";
import type { ScriptDelivery } from "../routine-scripts/guards";
import type { RunRow } from "../run-state";
import type { SandboxSettings } from "../sandbox";
import type { JsonSchema } from "./json-schema";

type ApprovalRow = typeof schema.approvals.$inferSelect;

/** `schedule_action`'s ask (`ToolContext.prepareAhead`): one exact call of a connected app's tool, for a routine's run. */
export interface AheadRequest {
  /** The tool's name as listed (a big connector's real tool too). */
  tool: string;
  input: Record<string, unknown>;
  why: string;
  /** When it goes out. */
  at: Date;
  /**
   * Makes or finds the run it is for, called only once the call passed every check. `unasked`: nobody approves it, so
   * its run says how it went.
   */
  slot(unasked: boolean): Promise<{ routineId: string; runAt: Date }>;
  /** Refused while the same call is already set and waiting: set twice, it would go out twice. */
  once?: boolean;
  /** The run it is for is a one-off made for it alone, which the person takes back whole with Undo. */
  undoable?: boolean;
  /** The words gave an hour and no day, and it fell on another day because today's had passed. */
  hourPassed?: boolean;
}

/**
 * `scheduled`: nobody approves it, since the agent never asks (ADR 0173) or it is a post a call now would publish with
 * no card (ADR 0338): what the agent reads instead of waiting.
 */
export type AheadOutcome = { ok: true; approval: ApprovalRow; scheduled?: string } | { ok: false; message: string };

/**
 * The most of a read's output a routine's script gets (`ToolContext.byScript`, ADR 0317): code reads a whole JSON
 * answer where a model reads an excerpt. The sandbox's own `ANSWER_CHARS`, which it holds to again.
 */
export const SCRIPT_RESULT_CHARS = 256_000;

/**
 * Why a connection listed no tools for a run: its sign-in stopped working, a GitHub App connection has no installation
 * that gives a token, or its server failed to list them.
 */
export type UnlistedWhy = "sign_in" | "github_app" | "unreachable";

/** What a person already asked for (`ToolDefinition.asksNobody`). */
export interface AskedAlready {
  sure: number;
  release(): Promise<void>;
  /** Hears what the call answered, once it is done: what publishes it later asks about their words again. */
  prepared?(result: string): Promise<void>;
}

/** Who is calling a tool: always an agent inside a run. */
export interface ToolContext {
  /** The small model's opening DM line may only be the first, while the original turn still runs. */
  openingLine?: boolean;
  db: Database;
  orgId: string;
  agentId: string;
  runId: string;
  /** A source of tools that took past `SLOW_TOOL_SOURCE_MS` to list them (a connected server listing its own). */
  slowSource?(source: string, ms: number): void;
  /** A granted connection that gave the run no tools, and why (`pendingConnectors` names the switch). */
  unlistedConnection?(connectionId: string, why: UnlistedWhy): void;
  channelId: string;
  threadRootId: string;
  triggerMessageId: string;
  /**
   * Set by whoever runs the run, never from a call's input: its `reply_in_thread` (ADR 0214), so what it posts goes
   * under the message that asked it (`replyThreadOf`).
   */
  replyInThread?: boolean;
  /**
   * The run's row as whoever made this context for one list or one call just read it. Its trigger and `background`
   * never change; anything else a permission rests on is read again.
   */
  readRun?: RunRow;
  /** The model's id of this tool call (set by the gateway): live output events refer to it. */
  toolUseId?: string;
  /** Aborted when a person cancels the run: long tools (running code) stop early. */
  signal?: AbortSignal;
  /**
   * The call came through the runner's `agentes` MCP bridge (ADR 0032): a
   * computer brain (Claude Code, Codex) on this machine. `taskId`: a mission
   * task's executor (its tools are the mission's, bound to that task). Tools
   * only for computer brains (`permission_prompt`) look at this. `tokenId`: a run's, checked again as the call goes on
   * record.
   */
  bridge?: { machineId: string; taskId?: string; tokenId?: string };
  /**
   * The run waits on a card its computer brain's call posted this turn (`BridgeIdentity.askOnly`): a call that needs an
   * approval joins that card, and the notebook, memory and follow-up tools still run (`keepsPlan` in gateway.ts); any
   * other (a question or a secret's ask included) is refused, never run.
   */
  askOnly?: boolean;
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
  /** Only the executor sets this on a verified scheduled update. It never comes from tool arguments. */
  widgetReplay?: { fingerprint: string; updatedAt: Date; alerting: boolean };
  /**
   * Set by the gateway for a read a widget's number may come from, never from a call's input: a connected server's JSON
   * answer stays as written, since the number is read from it by its path, now and at each refresh.
   */
  widgetRead?: true;
  /**
   * Only the executor sets this, for the report of a routine's proven script (ADR 0317 §2), never from a call's input:
   * `hand_off` posts it without its resourcefulness hold, which judges a model's turn, not code.
   */
  scriptDelivery?: ScriptDelivery;
  /**
   * Only a routine's script host sets this (ADR 0317), never a call's input: code reads the answer, not a model. A
   * read may answer whole, up to `SCRIPT_RESULT_CHARS` (`web_fetch`: the page's whole text, without its `Page:` line).
   */
  byScript?: true;
  /**
   * The call runs because a person approved it (`executeApproved`): the computer runs its command even
   * when its command policy would hold it. Never set from a call's input.
   */
  approved?: boolean;
  /**
   * Who approved this call on its card (`runApproved`), when a person did: a key personal to them goes with this one
   * call (`releaseVaultKeys`). Unset for a call a rule or an agent that never asks let through.
   */
  approvedBy?: string;
  /** That approval's id, set with `approvedBy`. One given ahead for a routine is of another run and call than this. */
  approvalId?: string;
  /** The certificates that approval's card named: its command gets no other (ADR 0144). */
  certificatesApproved?: string[];
  /**
   * The approval a person gave this call (`executeApproved`): its id and who decided it. A connected server the
   * operator listed (`MCP_CALLER_IDENTITY`) is told both as W3C Baggage (`connectors/trace-context.ts`). Never set
   * from a call's input. `door`: a company's door held the call for it (`approval-doors.ts`).
   */
  approval?: { id: string; approver: string; decided?: string; door?: boolean };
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
  /** Selected by the executor for plain text summaries when the workspace only has a custom endpoint. */
  summaryFallback?: string;
  /**
   * Set by the gateway and the executor, never from a call's input: the run's thread holds a confidential result
   * (ADR 0190), so what it posts goes under the message that asked it (`replyThreadOf`).
   */
  confidential?: boolean;
  /**
   * Set by the gateway for one call that asks nobody (`ToolDefinition.everyMember`), never from a call's input nor on
   * an approved call: the read answers with what every member of the workspace may read, and says nothing of the rest.
   */
  everyMember?: true;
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
  /**
   * Where a browser step left the agent's browser, for the call its work was asked in: never kept in the run steps nor
   * sent to the model. `offDesktop`: it had no window on the agent's desktop. `tab`: the one it is on, the title the
   * site's words and never an address (null: none, or a blank one; absent: its runner didn't say).
   */
  browser?: { offDesktop?: boolean; tab?: { title: string; host: string } | null };
  /** This answer carries text from outside the org, from a tool that otherwise reads the org's own (`readsOutside`). */
  outside?: true;
  /** The call carried its run's trace context (`traceparent`): its step names the span the server got. */
  traced?: true;
  /** What the vendor bills this server for the call (X), in nano-US$: the gateway adds it to the connector's day. */
  costNanoUsd?: number;
  /** Ground truth this call produced (tests passed, PR merged…), recorded by the gateway. */
  outcome?: { kind: OutcomeKind; subject?: string; summary?: string; details?: Record<string, unknown> };
  /**
   * Built-in questions and managed coding launches suspend the run until a person answers.
   * A coding continuation stays off the wire and out of step and approval results.
   */
  waitForAnswer?:
    | CodingModelQuestion
    | {
        text: string;
        choices: string[] | null;
        requestedForUserId: string | null;
        kind?: "location" | "skill";
      };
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
   * What is listed instead where the description or the input names a thing of the workspace beyond the connection it
   * opens with (a computer, a shared browser, an address), for a run that must not learn it (`strangerMail`).
   */
  unnamed?: Partial<Pick<ToolDefinition, "description" | "inputSchema">>;
  /**
   * Scope the agent must hold, e.g. `context:read` or `github:pr.merge`.
   * Empty only for built-in tools every agent has (`ask_user`).
   */
  scope: string;
  /** Raw connector tools replaced in this run. The first supplies the grant, the adapter checks any others. */
  wraps?: readonly [string, ...string[]];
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
  /** Its company's door lets it through only on a person's own yes there (`approval-doors.ts`). */
  saidDoor?: SaidDoor | undefined;
  /** Needs a person's approval for every call. Merge, deploy and rollback do by their name too. */
  sensitive?: boolean;
  /** A person of the workspace said this connected app's step asks. */
  setToAsk?: boolean;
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
   * (`keep_running` listing the agent's holds or ending one). `sure`: the judge read in the person's own words that they
   * asked for it (`context/asked-to-do.ts`), with this much certainty, kept in the audit; `release` when the call then
   * does nothing.
   */
  asksNobody?(input: Record<string, unknown>): boolean | AskedAlready | Promise<boolean | AskedAlready>;
  /**
   * In a run a stranger's email started (`strangerMail`), a call of this read asks nobody: `true` when the tool leaves
   * out by itself all that some member can't read (`ToolContext.everyMember`), a function when that is decided per call.
   * Absent: it asks. Never a connected app's: what its server answers is not ours to vouch for.
   */
  everyMember?: true | ((input: Record<string, unknown>, ctx: ToolContext) => Promise<boolean>);
  /**
   * A command the computer held for a person (`command.approval_needed`) asks their approval with the call's `why`
   * (in the tool's own schema) on the card (ADR 0053 §3). The `why` alone never makes a call ask.
   */
  whyAsks?: boolean;
  /**
   * The same call again does nothing twice and tells what became of the first: an approved one that a restart cut off
   * goes on instead of being left with no result.
   */
  repeats?: true;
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
  /**
   * It prepares or publishes a post (`ComposioWay.posts`, `SCHEDULED_POSTS`) and nobody set it to ask: set for later, it
   * asks only where a call now would.
   */
  posts?: true;
  /** It publishes something the service keeps only this long (ms): never set for a time further away. */
  keptFor?: number;
  /**
   * For a post nobody was asked about: whether it may still go out, nobody having refused or undone it and its person
   * having written nothing since that holds or changes it (`stillAsked`, in `context/asked-to-do.ts`). `set`: whose order one set for later was, at its time.
   * `goesOut`: when it will, if not now.
   */
  stillAsked?(
    input: Record<string, unknown>,
    when?: { goesOut?: Date; set?: { runId: string; person: string; at: Date } },
  ): Promise<false | Pick<AskedAlready, "prepared">>;
  /**
   * Whether a saved yes (a rule, a routine's own actions) covers this call as far as its files go: each is `person`'s,
   * who the run works for, or this agent's.
   */
  ownFiles?(input: Record<string, unknown>, person: string): Promise<boolean>;
  /** Human summary of a call, for approval cards. `whole`: for one to read first, so nothing of it is left out. */
  describe?(input: Record<string, unknown>, whole?: boolean): { title: string; detail?: string };
  /**
   * Its detail is an email the cards draw as plain text, and keeps itself short: stored word for word, since the card's
   * cut (`APPROVAL_DETAIL_CHARS`) would take what has to be read.
   */
  wholeDetail?: true;
  /**
   * What a call's card names that only the workspace knows (the files it takes, by title), read when it asks: the
   * card's detail in place of `describe`'s.
   */
  cardDetail?(input: Record<string, unknown>, ctx: ToolContext): Promise<string>;
  /**
   * Our own tools only (`request_approval`, ADR 0126; a person's own mailbox, ADR 0038, or connection): who decides
   * this call's approval instead of the agent's owner and admins; `requestedBy` is the person behind the run. A message
   * refuses the call (a role that isn't there); null approvers: the usual rule. A server-resolved snapshot,
   * when present, is bound to this action's hash and available to its approval card and execution.
   */
  approvers?(
    input: Record<string, unknown>,
    ctx: ToolContext,
    requestedBy: string | null,
  ): Promise<
    | { ok: true; approvers: schema.ApprovalApprovers | null; snapshot?: Record<string, unknown> }
    | { ok: false; message: string }
  >;
  /**
   * `request_approval` only: at "Nunca perguntar", the people it would ask when they are all who decide the agent's
   * approvals; then the call runs with no card (`execute` without `ctx.approved`). Null: it asks. Not read in
   * a run that text from outside the team started (`outsideFed`), which always asks.
   */
  selfApprovers?(
    input: Record<string, unknown>,
    ctx: ToolContext,
    requestedBy: string | null,
  ): Promise<string[] | null>;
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
  /**
   * The answer of a call whose process is gone, from the command it left running on a computer: what `execute` would
   * have done with that command's result, and nothing it had done before.
   */
  finishLeft?(left: LeftCommand, ctx: ToolContext): Promise<ToolOutput>;
}

/** A command whose process went away before it ended, now over: what it was for and what the computer answered. */
export interface LeftCommand {
  machineId: string;
  answers: ExecAnswers;
  reply: MachineReplies["exec"];
  seconds: number;
  timeoutSeconds: number;
}

/**
 * Result of a per-call check. An allowed call's `data` is merged into the
 * tool result's data; a refusal's `message` is what the model sees and its
 * `data` is kept in the run step (e.g. `deniedRepo` for "Liberar").
 */
export type CallCheck =
  | { ok: true; data?: Record<string, unknown> }
  | { ok: false; message: string; data?: Record<string, unknown> };

/**
 * What the Tool Gateway read of the run for this listing or call, handed to every source: a source that needs it
 * reads it here instead of the database. `authority`: who is behind the run (`runAuthorityById`), the same promise the
 * gateway awaits, so a source waits on nothing more.
 */
export interface ListedFor {
  authority: Promise<RunAuthority | null>;
  /** The run as its claim returned it (its executor's first listing), or as the bridge's frame just read it. */
  claimed?: RunRow;
  /**
   * The tools are read to run a call, not to list them. What is listed changes while an agent works, and its program or
   * its earlier turns may still name what it had: a source gives a tool it stopped listing too, and the tool says why it
   * doesn't apply now and what to do instead.
   */
  calling?: true;
  /** `missionOfRun`, `getSandboxSettings` and `browserProfilesFor`, read when a source first asks, once for all. */
  mission?(): Promise<RunMission | null>;
  sandbox?(): Promise<SandboxSettings>;
  profiles?(): ReturnType<typeof browserProfilesFor>;
  /** The computer the run's agent works on (`toolMachineId`): for the listing alone, a call finds its own again. */
  computer?(): Promise<string | null>;
  /** The other computer the run moved its browser to (`runBrowserMachine`), from the run as listed. */
  browserMachine?(): Promise<string | null>;
}

/** Supplies tools for a run. The gateway filters them by the agent's scopes. */
export interface ToolSource {
  readonly name: string;
  /** `run`: unset only where the gateway reads no authority (an approved action's call). */
  tools(ctx: ToolContext, run?: ListedFor): Promise<ToolDefinition[]>;
}
