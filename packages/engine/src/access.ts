import { and, asc, type Database, type Executor, eq, inArray, isNotNull, isNull, or, schema } from "@agenteschat/db";
import { getAgent } from "./agents";
import { decidesAgentApprovals, keepAgentRule } from "./approval-rules";
import { managesAgent, ownsAgent, REACH_COLUMNS } from "./audience";
import { recordAudit } from "./audit";
import {
  BROWSER_SCOPE,
  BROWSER_TOOL_INFO,
  BROWSER_TOOLS,
  DESKTOP_SCOPE,
  DESKTOP_TOOL_INFO,
  PERSONAL_BROWSER,
} from "./browser/types";
import { caches } from "./cache";
import { CONNECTOR_CATALOG, catalogToolName, fullToolScope, rememberedVerb } from "./connectors/catalog";
import { connectorGrantValidator, toolPrefixOfConnection } from "./connectors/connections";
import { COMPOSIO_EXECUTOR, classifiedTools, customScope, isCustom, type ToolAccess } from "./connectors/custom";
import { exposedToolName } from "./connectors/mcp";
import {
  auditLabel,
  otherAgentsConnection,
  othersLabel,
  othersPersonal,
  seesOthersOnAgent,
} from "./connectors/personal";
import { activeService } from "./connectors/transport";
import { sha256 } from "./crypto";
import { APPS_TOOLS } from "./desktop/person-apps";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "./errors";
import { requirePermission } from "./organizations";
import { place } from "./places";
import { isRightHand, isRightHandId, RIGHT_HAND_COMPUTER_GRANTS, RIGHT_HAND_GRANTS } from "./right-hand";
import { isSensitive } from "./tools/gateway";
import {
  type AccessState,
  ALL_TOOLS,
  BUILTIN_SCOPES,
  CONNECTOR_ALL,
  freshGrantedKeys,
  grantedScopeKeys,
  grantKey,
  grantRows,
  holdsConnection,
  impliedByWrite,
  isAllowed,
  isBuiltinScope,
  mailConnectionIds,
  NOT_IN_ALL,
  notMailGrant,
  type ScopeGrant,
  toolAccess,
  toolAllowScope,
  toolDenyScope,
} from "./tools/scopes";
import type { UnlistedWhy } from "./tools/types";

const { agentScopes, connectorConnections, agents } = schema;

/**
 * Built-in tools by scope (what the built-in sources offer). `ask_user`, `react` and the blocks need no scope. Every
 * built-in scope has an entry, with tools or not: the app saves an agent's access from this tree, so a
 * scope missing here would be dropped by any save.
 */
export const BUILTIN_TOOLS: Record<string, string[]> = {
  "": [
    "ask_user",
    "ask_location",
    "request_approval",
    "react",
    "show_block",
    "start_poll",
    "ask_choices",
    "web_search",
    "web_fetch",
    "image_search",
    "show_image",
    "product_help",
  ],
  "context:read": ["search_context", "get_summary", "expand", "notebook_read"],
  "memory:write": [
    "remember",
    "update_memory",
    "forget",
    "save_how_to",
    "notebook_write",
    "propose_instruction_change",
  ],
  "drive:read": [
    "read_artifact",
    "list_artifacts",
    "share_artifact",
    "send_file_to_url",
    "read_spreadsheet",
    "read_presentation",
    "read_canvas",
    "read_document",
  ],
  "drive:write": [
    "request_public_link",
    "create_artifact",
    "update_artifact",
    "move_files",
    "organize_folder",
    "delete_files",
    "restore_files",
    "create_spreadsheet",
    "edit_spreadsheet",
    "create_presentation",
    "edit_presentation",
    "create_canvas",
    "edit_canvas",
    "edit_document",
    "generate_image",
    "generate_video",
  ],
  "issues:read": ["list_issues", "list_issue_columns"],
  "issues:write": ["create_issue", "update_issue", "comment_issue"],
  "calendar:read": ["list_events", "get_event", "find_free_time"],
  "calendar:write": ["propose_event"],
  "skills:read": [
    "load_skill",
    "read_skill_file",
    "update_skill",
    "create_skill",
    "change_skill_scope",
    "offer_install_skill",
    "update_skill_from_source",
  ],
  "schedule:write": [
    "schedule_reminder",
    "create_routine",
    "list_routines",
    "update_routine",
    "list_reminders",
    "cancel_reminder",
    "schedule_action",
  ],
  "wiki:read": ["list_wiki_pages", "search_wiki", "read_wiki_page"],
  "wiki:write": ["create_wiki_page", "update_wiki_page", "link_to_wiki"],
  "vault:read": ["vault_list"],
  "vault:write": ["vault_save", "vault_delete"],
  "setup:write": [
    "offer_connect_ai",
    "create_channel",
    "propose_agent",
    "offer_connect_app",
    "offer_invites",
    "propose_settings_change",
    "propose_remove_agents",
    "offer_approvals",
    "propose_member_changes",
    "offer_open_page",
    "offer_voice_setup",
    "offer_proxy",
    "set_team_week",
    "offer_answers",
    "propose_team",
  ],
  "sandbox:run": [
    "run_code",
    "export_file",
    "upload_file",
    "import_file",
    "run_skill_script",
    "computer_status",
    "vault_make_password",
  ],
  "sandbox:files": ["read_file", "write_file", "list_files", "search_files"],
  [BROWSER_SCOPE]: [...BROWSER_TOOLS, PERSONAL_BROWSER],
  [DESKTOP_SCOPE]: Object.keys(DESKTOP_TOOL_INFO),
};

/**
 * Tools a built-in scope carries with no row of their own on the access page: turned off with their scope.
 */
const UNLISTED_TOOLS: Record<string, string[]> = {
  "context:read": ["read_conversation", "read_call_transcript"],
  "schedule:write": ["delete_routine", "run_routine_now"],
  "sandbox:files": ["review_media"],
  // The person's own apps (ADR 0258): on with the desktop, for a computer whose runner serves them.
  [DESKTOP_SCOPE]: [...APPS_TOOLS],
};

/**
 * Whether any tool of a computer (commands, the browser, the desktop) is on with these grants: through its scope, or
 * turned on by name with the rest of its scope off.
 */
const usesComputer = (granted: Set<string>) =>
  RIGHT_HAND_COMPUTER_GRANTS.some((scope) =>
    (BUILTIN_TOOLS[scope] ?? []).some(
      (name) => name !== PERSONAL_BROWSER && isAllowed(toolAccess(granted, { name, scope })),
    ),
  );

/** Setting the workspace up is the right hand's job (ADR 0137): never an area to turn off, so its page has no row for it. */
const RIGHT_HAND_ALWAYS = "setup:write";

export interface ToolRef {
  connectionId: string | null;
  name: string;
}

export interface AccessInput {
  all: boolean;
  /** Connection id → every tool of that connection (now and later). */
  connectors: Record<string, boolean>;
  scopes: ScopeGrant[];
  tools: { allow: ToolRef[]; deny: ToolRef[] };
}

export interface AccessTool {
  name: string;
  /** Human name (English); the app translates built-ins by tool name. */
  label: string;
  description: string;
  connectionId: string | null;
  scope: string;
  sensitive: boolean;
  /** Only reads (built-in `:read` scopes, MCP `readOnlyHint` or classified as read, catalog read scopes). */
  readOnly: boolean;
  /**
   * The name an "Aprovar sempre" rule keeps this tool by, as the gateway reads it (`rememberKinds`). Absent: it never
   * asks, or it runs other actions and is kept by each of them, so there is nothing to approve ahead of its card.
   */
  rule?: string;
  state: AccessState;
}

/**
 * Labels and descriptions of the built-in tools (English). The app translates
 * them by tool name (`builtinTools.<name>.label` / `.description`), with these as defaults.
 */
export const BUILTIN_TOOL_INFO: Record<string, { label: string; description: string }> = {
  ask_user: { label: "Ask the person", description: "Asks a short question and waits for the answer." },
  ask_location: {
    label: "Ask for the location",
    description: "Asks the person to share where they are, once, for what they asked (places nearby, routes).",
  },
  react: { label: "React", description: "Reacts with an emoji instead of replying to a simple thanks or ok." },
  search_context: { label: "Search context", description: "Searches messages, summaries, facts and lessons." },
  get_summary: { label: "Read summary", description: "Reads the summary of a thread or period." },
  expand: { label: "Open item", description: "Opens a memory or message in full." },
  remember: { label: "Remember", description: "Saves a note when someone asks." },
  update_memory: { label: "Update memory", description: "Corrects a saved note." },
  forget: { label: "Forget", description: "Archives a note when someone asks." },
  save_how_to: {
    label: "Save how-to",
    description: "Saves how it did something that took figuring out, to reuse next time.",
  },
  notebook_read: { label: "Read notebook", description: "Reads its notebook as it is now." },
  product_help: {
    label: "Read the help pages",
    description: "Looks up how agentes.chat works in its help pages, to answer questions about the app.",
  },
  notebook_write: {
    label: "Write notebook",
    description: "Keeps its notebook current: what it is working on and what comes next.",
  },
  propose_instruction_change: {
    label: "Propose an instruction change",
    description:
      "Suggests changing its own instructions, other agents' instructions, roles and apps, or the org context. A person decides.",
  },
  read_artifact: { label: "Read file", description: "Reads a Drive file." },
  list_artifacts: { label: "List files", description: "Lists the Drive files it can see." },
  share_artifact: {
    label: "Share file",
    description:
      "Brings into the conversation a file it made in another one (such as a DM), if the person asking has access.",
  },
  send_file_to_url: {
    label: "Send a file to an app",
    description: "Sends a Drive file to an upload address an app connected here gave it, or a person wrote.",
  },
  create_artifact: { label: "Create file", description: "Creates a document, table, diff, diagram or page." },
  request_public_link: {
    label: "Request a public link",
    description: "Publishes a read-only link to one Drive file.",
  },
  update_artifact: { label: "Update file", description: "Saves a new version of a file, or renames it." },
  move_files: { label: "Move files", description: "Puts Drive files in a folder, without posting them." },
  organize_folder: { label: "Organize folders", description: "Makes, renames and moves Drive folders." },
  delete_files: {
    label: "Delete files",
    description: "Moves Drive files and folders to the trash, where they can be restored for 30 days.",
  },
  restore_files: { label: "Restore files", description: "Brings Drive files back from the trash." },
  // Live files (ADR 0196 §6) and images onto a canvas (ADR 0197).
  read_spreadsheet: { label: "Read spreadsheet", description: "Reads a spreadsheet's cells and formulas." },
  read_presentation: { label: "Read presentation", description: "Reads a presentation's slides and notes." },
  read_canvas: { label: "Read canvas", description: "Reads what is on a canvas: images, notes and text." },
  create_spreadsheet: { label: "Create spreadsheet", description: "Makes a spreadsheet, with its first rows." },
  edit_spreadsheet: {
    label: "Edit spreadsheet",
    description: "Changes cells, formulas, formats, rows and sheets while people watch.",
  },
  create_presentation: { label: "Create presentation", description: "Makes a presentation with its slides." },
  edit_presentation: {
    label: "Edit presentation",
    description: "Changes slides, their text, pictures, charts and notes while people watch.",
  },
  create_canvas: { label: "Create canvas", description: "Makes a canvas for images, notes and ideas." },
  edit_canvas: { label: "Edit canvas", description: "Adds and moves notes, text, pictures and arrows." },
  // Documents (ADR 0200): made with create_artifact.
  read_document: { label: "Read document", description: "Reads a document's text, block by block." },
  edit_document: {
    label: "Edit document",
    description: "Writes, rewrites and formats a document's text while people watch.",
  },
  generate_image: {
    label: "Generate images",
    description:
      "Makes images with the workspace's image AI, in the conversation or on a canvas. Paid from its budget.",
  },
  generate_video: {
    label: "Generate videos",
    description:
      "Makes short video clips with the workspace's video AI, posted in the conversation. Paid from its budget.",
  },
  list_issues: { label: "View issues", description: "Lists and opens issues." },
  list_issue_columns: { label: "View board columns", description: "Lists the board columns and their stages." },
  create_issue: { label: "Create issue", description: "Creates an issue with acceptance criteria." },
  update_issue: { label: "Update issue", description: "Changes status or priority, or links a PR." },
  comment_issue: { label: "Comment on issue", description: "Comments on progress in an issue." },
  list_events: { label: "View calendar", description: "Lists events." },
  get_event: { label: "View event", description: "Reads an event's place or meeting link and description." },
  find_free_time: { label: "Find free time", description: "Looks for free slots in common." },
  propose_event: { label: "Propose event", description: "Suggests an event. The person who asked confirms." },
  load_skill: { label: "Load skill", description: "Loads a skill's instructions." },
  read_skill_file: { label: "Read skill file", description: "Reads a reference file of a skill." },
  update_skill: { label: "Fix skill", description: "Fixes a skill it loaded. A person's skill becomes a proposal." },
  create_skill: {
    label: "Create skill",
    description: "Creates a skill for the person who asked or for the whole team.",
  },
  change_skill_scope: {
    label: "Change skill visibility",
    description: "Moves a skill between personal and team at its author's request.",
  },
  offer_install_skill: {
    label: "Offer to install a skill",
    description: "Posts a card whose button opens the install dialog with the skill read from its link or its .zip.",
  },
  update_skill_from_source: {
    label: "Update skills from their links",
    description: "Updates skills from where they were installed. Changes to scripts wait for a person.",
  },
  schedule_reminder: {
    label: "Create reminder",
    description: "Schedules a reminder in this conversation, for the person asking.",
  },
  create_routine: {
    label: "Create routine",
    description: "Creates a recurring routine in this conversation or in a channel.",
  },
  list_routines: {
    label: "View routines",
    description: "Lists the agent's routines, or another agent's to check them (read only).",
  },
  update_routine: { label: "Change routine", description: "Changes a routine's instructions, schedule or channel." },
  list_reminders: { label: "View reminders", description: "Lists the pending reminders of the person asking." },
  cancel_reminder: { label: "Cancel reminder", description: "Cancels a reminder of the person asking." },
  schedule_action: {
    label: "Schedule an action",
    description: "Prepares a connected app's action for a set time. A person approves it now.",
  },
  search_wiki: { label: "Search wiki", description: "Searches the organization's wiki pages." },
  list_wiki_pages: { label: "View wiki index", description: "Lists visible wiki pages by folder." },
  read_wiki_page: { label: "Read wiki page", description: "Reads a whole wiki page." },
  create_wiki_page: { label: "Create wiki page", description: "Creates a page when someone asks." },
  update_wiki_page: {
    label: "Edit wiki page",
    description: "Adds or rewrites a section when someone asks.",
  },
  link_to_wiki: { label: "Link wiki pages", description: "Links a page to others when someone asks." },
  vault_list: {
    label: "Look in the Vault",
    description: "Lists the logins, keys, certificates and contacts shared with the agent, never a password or a key.",
  },
  vault_save: {
    label: "Save to the Vault",
    description: "Saves or updates contact details, a login's username or a description.",
  },
  vault_delete: {
    label: "Delete from the Vault",
    description: "Deletes an item it saved.",
  },
  offer_connect_ai: {
    label: "Offer to connect an AI",
    description: "Posts a card whose button opens the dialog to connect a plan or an API key.",
  },
  create_channel: {
    label: "Create channel",
    description: "Creates a channel with people and agents for the person asking, with Undo.",
  },
  propose_agent: {
    label: "Propose an agent",
    description: "Posts a card with a new agent to review. A person creates it.",
  },
  offer_connect_app: {
    label: "Offer to connect an app or MCP",
    description:
      "Posts a card whose button opens the dialog to connect an app or an MCP server: from the catalog by name, any other by its address.",
  },
  offer_invites: {
    label: "Offer to invite people",
    description: "Posts a card whose button opens the invite dialog with the addresses filled in.",
  },
  propose_remove_agents: {
    label: "Propose archiving or deleting agents",
    description: "Posts one card listing the agents to archive or delete. A person who may applies it.",
  },
  offer_answers: {
    label: "Ask with answers to tap",
    description: "Posts a question with answers the person taps. Each tap is their own message.",
  },
  propose_team: {
    label: "Propose a team",
    description: "Posts one card with several agents, their channels, routines and skills. A person creates it.",
  },
  propose_settings_change: {
    label: "Propose a teammate's settings",
    description:
      "Posts a card with a teammate's new model, AI, budget, owner, audience or channels. A person applies it.",
  },
  offer_approvals: {
    label: "Show what waits for approval",
    description: "Posts one card with the approvals waiting for the person, who approves or refuses each there.",
  },
  propose_member_changes: {
    label: "Propose changes to people",
    description: "Posts one card with owners, roles or removals to change. A person who may applies each one.",
  },
  offer_open_page: {
    label: "Offer to open a screen",
    description: "Posts a card whose button opens a screen of the app, such as billing, roles or an agent's page.",
  },
  offer_proxy: {
    label: "Offer to use a proxy",
    description: "Posts a card that saves a proxy a person typed, for the workspace's agents or one computer's.",
  },
  offer_voice_setup: {
    label: "Offer to turn on voice messages",
    description: "Posts a card that turns on voice messages in one click for whoever runs the server, or asks them.",
  },
  set_team_week: {
    label: "Change the Team week card",
    description: "Stops, starts again or moves the weekly Team week card in the person's DM.",
  },
  run_code: { label: "Run code", description: "Runs Python, Node or bash on the agent's computer." },
  write_file: { label: "Write to environment", description: "Writes a file in the code environment." },
  read_file: { label: "Read from environment", description: "Reads a file from the code environment." },
  list_files: { label: "List environment", description: "Lists the files in the code environment." },
  search_files: { label: "Search environment", description: "Finds text in the files of the code environment." },
  export_file: { label: "Save to Drive", description: "Takes a file from the environment to the Drive." },
  upload_file: {
    label: "Upload to Drive",
    description: "Uploads a file or folder from the computer to the Drive as is (PDF, images, zip…).",
  },
  import_file: { label: "Bring from Drive", description: "Copies a Drive file into the environment." },
  run_skill_script: { label: "Run skill script", description: "Runs a skill's script in the environment." },
  computer_status: {
    label: "Check the computer",
    description: "Says which computer it is and whether it's answering.",
  },
  vault_make_password: {
    label: "Make a password",
    description: "Makes a strong password on its computer and keeps it in the Vault as a key, never seeing it.",
  },
  [PERSONAL_BROWSER]: {
    label: "Use shared tabs",
    description: "Uses tabs the person shares in a connected browser, on request in their direct conversation.",
  },
  ...BROWSER_TOOL_INFO,
  ...DESKTOP_TOOL_INFO,
};

const humanize = (name: string) => {
  const words = name.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

type CatalogTool = Pick<AccessTool, "name" | "label" | "description" | "sensitive" | "readOnly" | "rule">;

export interface AccessScope {
  scope: string;
  label: string;
  state: AccessState;
  tools: AccessTool[];
}

export interface AccessTree {
  all: boolean;
  builtins: AccessScope[];
  connectors: {
    connectionId: string;
    connector: string;
    label: string;
    custom: boolean;
    state: AccessState;
    scopes: AccessScope[];
    /** A personal connection's person; null: the team's. Someone else's comes with no scopes or tools. */
    ownerUserId: string | null;
  }[];
}

/**
 * Every tool the org offers, from the catalogs (no network): built-ins, catalog connectors, classified custom tools.
 * Without `viewer`, the team's connections alone. With it, also the viewer's own personal ones, and everyone else's
 * with no scopes or tools (only their name and person: an agent's page shows that it holds one). With `agentId`, what
 * that agent could hold: another agent's own connection (ADR 0270) is left out.
 */
export async function orgToolCatalog(db: Database, orgId: string, options: { viewer?: string; agentId?: string } = {}) {
  const connections = await db
    .select()
    .from(connectorConnections)
    .where(
      and(
        activeService(orgId),
        options.viewer === undefined ? isNull(connectorConnections.ownerUserId) : undefined,
        options.agentId === undefined
          ? undefined
          : or(isNull(connectorConnections.agentId), eq(connectorConnections.agentId, options.agentId)),
      ),
    )
    .orderBy(asc(connectorConnections.createdAt));
  const out: {
    connectionId: string;
    connector: string;
    label: string;
    custom: boolean;
    scopes: { scope: string; label: string; tools: CatalogTool[] }[];
    ownerUserId: string | null;
    /** An agent's own connection (ADR 0270): the one agent that may hold it. */
    agentId?: string;
  }[] = [];
  for (const c of connections) {
    if (options.viewer !== undefined && othersPersonal(c, options.viewer)) {
      out.push({
        connectionId: c.id,
        connector: isCustom(c) ? "custom" : c.connector,
        label: othersLabel(c.label, c.accountLabel),
        custom: isCustom(c),
        scopes: [],
        ownerUserId: c.ownerUserId,
      });
      continue;
    }
    if (isCustom(c)) {
      const tools = await classifiedTools(db, c);
      const byScope = new Map<string, CatalogTool[]>();
      for (const t of tools) {
        const scope = customScope(c.id, t.access as ToolAccess);
        const list = byScope.get(scope) ?? [];
        list.push({
          name: exposedToolName(toolPrefixOfConnection(c), t.name),
          label: t.label || humanize(t.name),
          description: t.description,
          sensitive: t.access === "approval",
          readOnly: t.access === "read" || t.readOnlyHint === true,
          ...(t.access === "approval" && t.name !== COMPOSIO_EXECUTOR ? { rule: t.name } : {}),
        });
        byScope.set(scope, list);
      }
      out.push({
        connectionId: c.id,
        connector: "custom",
        label: c.label,
        custom: true,
        ownerUserId: c.ownerUserId,
        ...(c.agentId ? { agentId: c.agentId } : {}),
        scopes: [...byScope].map(([scope, list]) => ({
          scope,
          label: scope.endsWith(":read") ? "Read" : "Write",
          tools: list,
        })),
      });
      continue;
    }
    const def = CONNECTOR_CATALOG[c.connector];
    if (!def) continue;
    out.push({
      connectionId: c.id,
      connector: def.id,
      label: c.label,
      custom: false,
      ownerUserId: c.ownerUserId,
      scopes: Object.entries(def.scopes).map(([id, s]) => ({
        scope: `${def.id}:${id}`,
        label: s.label,
        tools: Object.entries(def.tools)
          .filter(([, t]) => t.scope === id)
          .map(([name, t]) => {
            const exposed = catalogToolName(c, name);
            const sensitive = isSensitive({ name: exposed, scope: "", sensitive: t.sensitive });
            return {
              name: exposed,
              label: humanize(name),
              description: s.description,
              sensitive,
              readOnly: id.endsWith(".read"),
              ...(sensitive ? { rule: rememberedVerb(def, name) ?? exposed } : {}),
            };
          }),
      })),
    });
  }
  return out;
}

/** Whether `next` gives the agent anything `current` doesn't: a grant it lacks, or a denial lifted. */
function widens(current: Set<string>, next: Map<string, ScopeGrant>) {
  const deny = toolDenyScope("");
  for (const [key, grant] of next) {
    if (!grant.scope.startsWith(deny) && !current.has(key)) return true;
  }
  for (const key of current) {
    if (key.slice(key.indexOf("|") + 1).startsWith(deny) && !next.has(key)) return true;
  }
  return false;
}

function scopeState(granted: Set<string>, connectionId: string | null, scope: string): AccessState {
  if (granted.has(grantKey(connectionId, scope))) return "granted";
  const writeScope = impliedByWrite(scope);
  if (!connectionId && writeScope && granted.has(grantKey(null, writeScope))) return "inherited";
  if (connectionId && granted.has(grantKey(connectionId, CONNECTOR_ALL))) return "inherited";
  if (granted.has(grantKey(null, ALL_TOOLS))) return "inherited";
  return "off";
}

function builtinInfo(name: string, scope: string): Omit<AccessTool, "state"> {
  const info = BUILTIN_TOOL_INFO[name];
  return {
    name,
    label: info?.label ?? humanize(name),
    description: info?.description ?? "",
    connectionId: null,
    scope,
    sensitive: false,
    readOnly: scope.endsWith(":read"),
  };
}

/**
 * `rightHand`: its tree, which leaves out the setup tools it always has.
 */
function treeFor(
  granted: Set<string>,
  catalog: Awaited<ReturnType<typeof orgToolCatalog>>,
  rightHand = false,
): AccessTree {
  const builtins: AccessScope[] = Object.entries(BUILTIN_TOOLS)
    .filter(([scope]) => !(rightHand && scope === RIGHT_HAND_ALWAYS))
    .map(([scope, names]) => ({
      scope,
      label: scope === "" ? "Ask the person" : (BUILTIN_SCOPES[scope]?.label ?? scope),
      state: scope === "" ? "inherited" : scopeState(granted, null, scope),
      tools: names.map((name) => ({
        ...builtinInfo(name, scope),
        state: toolAccess(granted, { name, scope, connectionId: null }),
      })),
    }));
  // "All tools" never covers someone's personal connection: only grants of its own on it count.
  const own = new Set([...granted].filter((k) => k !== grantKey(null, ALL_TOOLS)));
  return {
    all: granted.has(grantKey(null, ALL_TOOLS)),
    builtins,
    connectors: catalog.map((c) => connectorTree(c, c.ownerUserId ? own : granted)),
  };
}

/** One connection's branch of an agent's access tree. */
function connectorTree(c: Awaited<ReturnType<typeof orgToolCatalog>>[number], granted: Set<string>) {
  return {
    connectionId: c.connectionId,
    connector: c.connector,
    label: c.label,
    custom: c.custom,
    ownerUserId: c.ownerUserId,
    state: (granted.has(grantKey(c.connectionId, CONNECTOR_ALL))
      ? "granted"
      : granted.has(grantKey(null, ALL_TOOLS))
        ? "inherited"
        : "off") as AccessState,
    scopes: c.scopes.map((s) => ({
      scope: s.scope,
      label: s.label,
      state: scopeState(granted, c.connectionId, s.scope),
      tools: s.tools.map((t) => ({
        ...t,
        connectionId: c.connectionId,
        scope: s.scope,
        state: toolAccess(granted, { name: t.name, scope: s.scope, connectionId: c.connectionId }),
      })),
    })),
  };
}

/**
 * The agent's tree as `actorId` may see it: someone else's personal connection only while the agent holds some of
 * it, so who manages agents or owns the agent can take it off.
 */
async function treeAs(
  db: Database,
  actorId: string,
  orgId: string,
  agent: { id: string; builtin?: string | null },
  others: boolean,
) {
  const granted = await freshGrantedKeys(db, orgId, agent.id);
  const catalog = (await orgToolCatalog(db, orgId, { viewer: actorId, agentId: agent.id })).filter(
    (c) => !othersPersonal(c, actorId) || (others && holdsConnection(granted, c.connectionId)),
  );
  return treeFor(granted, catalog, isRightHand(agent));
}

/**
 * "Aprovar sempre" for one tool of a connected app before it ever asks (`POST …/agents/{id}/approval-rules`): the rule
 * its approval card would keep, for who decides the agent's approvals; on a personal connection, for its person alone,
 * as on its card. Only at "Só o arriscado", the level that reads rules. Requests already waiting stay.
 */
export async function addAgentRule(
  db: Database,
  actorId: string,
  orgId: string,
  agentId: string,
  input: { connectionId: string; tool: string },
) {
  await requirePermission(db, actorId, orgId, "read");
  const connection = (await orgToolCatalog(db, orgId, { viewer: actorId })).find(
    (c) => c.connectionId === input.connectionId,
  );
  if (!connection) throw new NotFoundError("Connection not found");
  const known = connection.scopes.some((s) => s.tools.some((tool) => tool.rule === input.tool));
  await db.transaction(async (tx) => {
    // Its owner and level stay as checked until the rule is in: a handover running now waits for it and drops it
    // (`dropAgentRules`).
    const [agent] = await tx
      .select({
        ownerUserId: agents.ownerUserId,
        ownerRoleId: agents.ownerRoleId,
        approvalsLevel: agents.approvalsLevel,
      })
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.orgId, orgId), isNull(agents.deletedAt)))
      .for("share");
    if (!agent) throw new NotFoundError("Agent not found");
    const may = connection.ownerUserId
      ? connection.ownerUserId === actorId
      : await decidesAgentApprovals(tx, orgId, actorId, agent);
    if (!may) throw new ForbiddenError("Only the agent's owner or an admin can change this");
    if (agent.approvalsLevel !== "risky" || !known)
      throw new ConflictError("This action can't be approved for good", "approval.always_unavailable");
    await keepAgentRule(tx, actorId, { orgId, agentId, connectionId: input.connectionId }, input.tool);
  });
}

/** `GET …/agents/{id}/access`: the effective access as a tree. */
/** `others`: someone else's personal connection the agent holds shows too (a client that knows the word). */
export async function getAgentAccess(
  db: Database,
  actorId: string,
  orgId: string,
  agentId: string,
  options: { others?: boolean } = {},
) {
  const membership = await requirePermission(db, actorId, orgId, "read");
  const agent = await getAgent(db, orgId, agentId);
  if (!agent) throw new NotFoundError("Agent not found");
  return treeAs(db, actorId, orgId, agent, options.others === true && seesOthersOnAgent(membership, agent, actorId));
}

/** The agent's grants on active connections and built-ins as a `setAgentAccess` body that keeps them all. */
async function heldInput(db: Database, orgId: string, agentId: string): Promise<AccessInput> {
  const live = await db.select({ id: connectorConnections.id }).from(connectorConnections).where(activeService(orgId));
  const active = new Set(live.map((r) => r.id));
  const input: AccessInput = { all: false, connectors: {}, scopes: [], tools: { allow: [], deny: [] } };
  for (const key of await freshGrantedKeys(db, orgId, agentId)) {
    const at = key.indexOf("|");
    const id = key.slice(0, at) === "builtin" ? null : key.slice(0, at);
    const scope = key.slice(at + 1);
    if (id && !active.has(id)) continue;
    if (!id && scope === ALL_TOOLS) input.all = true;
    else if (id && scope === CONNECTOR_ALL) input.connectors[id] = true;
    else if (scope.startsWith(toolAllowScope(""))) input.tools.allow.push({ connectionId: id, name: scope.slice(5) });
    else if (scope.startsWith(toolDenyScope(""))) input.tools.deny.push({ connectionId: id, name: scope.slice(5) });
    else input.scopes.push({ connectionId: id, scope });
  }
  return input;
}

/**
 * What the connect dialog's last step does for one agent: the whole connection on (`connector:*`), every other grant it
 * holds kept, through `setAgentAccess` and so its rules (an owner may not widen; someone else's personal connection
 * is its person's to give).
 */
export async function giveConnection(
  db: Database,
  actorId: string,
  orgId: string,
  agentId: string,
  connectionId: string,
): Promise<AccessTree> {
  const input = await heldInput(db, orgId, agentId);
  input.connectors[connectionId] = true;
  return setAgentAccess(db, actorId, orgId, agentId, input);
}

export type ConnectionLevel = "none" | "read" | "write";
type ConnectorBranch = AccessTree["connectors"][number];

/*
 * A connection's level on an agent ("Sem acesso", "Ler", "Ler e escrever"), read from and written to its grants
 * (`readScopesOf`). Mirrors `levelOf` and `apply` in `@agenteschat/client` `lib/access-levels.ts`.
 */

/** The levels a connection offers: "read" only when it has a read tool (or no tools listed yet). */
function connectionLevels(c: ConnectorBranch): ConnectionLevel[] {
  const tools = c.scopes.flatMap((s) => s.tools);
  const reads = readScopesOf(c);
  return tools.length === 0 || tools.some((t) => reads.includes(t.scope))
    ? ["none", "read", "write"]
    : ["none", "write"];
}

/** The level its tools' states add up to; `custom` when they match none (one tool on here, a denial there). */
export function connectionLevel(c: ConnectorBranch): ConnectionLevel | "custom" {
  const on = (s: AccessState) => s === "granted" || s === "inherited";
  const tools = c.scopes.flatMap((s) => s.tools);
  const whole = on(c.state);
  if (tools.length === 0) return whole ? "write" : "none";
  const granted = tools.filter((t) => on(t.state));
  if (granted.length === 0) return "none";
  const readable = connectionLevels(c).includes("read");
  const reads = new Set(readScopesOf(c));
  const readTools = tools.filter((t) => reads.has(t.scope));
  if (granted.length === tools.length)
    return readTools.length === tools.length && readable && !whole ? "read" : "write";
  if (readable && granted.length === readTools.length && granted.every((t) => reads.has(t.scope))) return "read";
  return "custom";
}

/** What "every tool" covers now, spelled out: the team's connections but `except`, and the built-ins. */
export const everyToolBut = (
  tree: Pick<AccessTree, "connectors" | "builtins">,
  except: readonly string[],
): ScopeGrant[] => [
  ...tree.connectors
    .filter((c) => !c.ownerUserId && !except.includes(c.connectionId))
    .map((c) => ({ connectionId: c.connectionId, scope: CONNECTOR_ALL })),
  ...tree.builtins
    .filter((s) => s.scope && !NOT_IN_ALL.has(s.scope))
    .map((s) => ({ connectionId: null, scope: s.scope })),
];

/**
 * The agent page's level picker for one connection: its grants replaced by the level's, every other grant kept.
 * "Every tool" is spelled out first (the team's connections and the built-ins it covers), so lowering one leaves
 * the rest as they were. Through `setAgentAccess`, so its rules hold.
 */
export async function setConnectionLevel(
  db: Database,
  actorId: string,
  orgId: string,
  agentId: string,
  connectionId: string,
  level: ConnectionLevel,
): Promise<AccessTree> {
  const tree = await getAgentAccess(db, actorId, orgId, agentId, { others: true });
  const c = tree.connectors.find((x) => x.connectionId === connectionId);
  if (!c) throw new NotFoundError("No active connection with this id");
  if (!connectionLevels(c).includes(level))
    throw new ValidationError(`${c.label} has no read-only tools: its levels are none and write.`);
  const input = await heldInput(db, orgId, agentId);
  if (input.all && level !== "write") {
    input.all = false;
    for (const grant of everyToolBut(tree, [connectionId]))
      if (grant.connectionId) input.connectors[grant.connectionId] = true;
      else if (!input.scopes.some((g) => !g.connectionId && g.scope === grant.scope)) input.scopes.push(grant);
  }
  delete input.connectors[connectionId];
  input.scopes = input.scopes.filter((g) => g.connectionId !== connectionId);
  input.tools.allow = input.tools.allow.filter((t) => t.connectionId !== connectionId);
  input.tools.deny = input.tools.deny.filter((t) => t.connectionId !== connectionId);
  if (level === "read") for (const scope of readScopesOf(c)) input.scopes.push({ connectionId, scope });
  if (level === "write") input.connectors[connectionId] = true;
  return setAgentAccess(db, actorId, orgId, agentId, input, { others: true });
}

/**
 * `PUT …/agents/{id}/access`: replaces the agent's grants. Who manages the agent (`managesAgent`, ADR 0085 addendum
 * of 2026-11-17) gives and takes anything; its owner may only narrow it (drop grants it has, add denials), like
 * `PUT …/scopes`: giving an agent a connector, a tool or a built-in is an admin's call, and "Quem pode editar" doesn't
 * give it. Approvals never change: sensitive tools still ask a person.
 */
export async function setAgentAccess(
  db: Database,
  actorId: string,
  orgId: string,
  agentId: string,
  input: AccessInput,
  options: { others?: boolean } = {},
): Promise<AccessTree> {
  const membership = await requirePermission(db, actorId, orgId, "read");
  const agent = await getAgent(db, orgId, agentId);
  if (!agent) throw new NotFoundError("Agent not found");
  const admin = managesAgent(agent, actorId, membership);
  if (!admin && !ownsAgent(agent, actorId, membership.roleIds)) {
    throw new ForbiddenError("Only an admin or the agent's owner can change its access");
  }
  const live = await db
    .select({
      id: connectorConnections.id,
      ownerUserId: connectorConnections.ownerUserId,
      connector: connectorConnections.connector,
      toolPrefix: connectorConnections.toolPrefix,
      agentId: connectorConnections.agentId,
    })
    .from(connectorConnections)
    .where(activeService(orgId));
  const active = new Map(live.map((r) => [r.id, r]));
  const current = await freshGrantedKeys(db, orgId, agentId);
  // Another agent's own connection (ADR 0270) is never given to this one.
  const othersOwn = new Set(live.filter((r) => r.agentId && r.agentId !== agentId).map((r) => r.id));
  const notOthersOwn = (connectionId: string | null | undefined) => {
    if (connectionId && othersOwn.has(connectionId)) throw otherAgentsConnection();
  };
  const rows: ScopeGrant[] = [];
  if (input.all) rows.push({ connectionId: null, scope: ALL_TOOLS });
  for (const [connectionId, on] of Object.entries(input.connectors ?? {})) {
    if (!on) continue;
    if (!active.has(connectionId)) throw new ValidationError(`${connectionId} is not an active connection`);
    notOthersOwn(connectionId);
    rows.push({ connectionId, scope: CONNECTOR_ALL });
  }
  for (const grant of input.scopes ?? []) {
    if (grant.connectionId) {
      const problem = await connectorGrantValidator(db, orgId, grant);
      if (problem) throw new ValidationError(problem);
      notOthersOwn(grant.connectionId);
    } else if (!isBuiltinScope(grant.scope) && !current.has(grantKey(null, grant.scope))) {
      // A row the catalog has since dropped (`captcha:solve`) rides along when a caller saves back what the agent
      // holds; only giving a new one is refused.
      throw new ValidationError(`Unknown scope ${grant.scope}`);
    }
    rows.push(grant);
  }
  const toolRow = (ref: ToolRef, deny: boolean) => {
    const name = ref.name.trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(name)) throw new ValidationError(`Invalid tool name ${ref.name}`);
    if (ref.connectionId && !active.has(ref.connectionId)) {
      throw new ValidationError(`${ref.connectionId} is not an active connection`);
    }
    notOthersOwn(ref.connectionId);
    // Stored under the name the agent calls, whichever an app opened before or a kept proposal says.
    const scope = fullToolScope(
      ref.connectionId ? active.get(ref.connectionId) : null,
      deny ? toolDenyScope(name) : toolAllowScope(name),
    );
    return { connectionId: ref.connectionId ?? null, scope };
  };
  for (const ref of input.tools?.allow ?? []) rows.push(toolRow(ref, false));
  for (const ref of input.tools?.deny ?? []) rows.push(toolRow(ref, true));
  // The right hand holds its built-in scopes whatever its rows say (`RIGHT_HAND_GRANTS`): one this save leaves out is
  // turned off tool by tool, and a later save that names the scope again lifts it.
  if (isRightHand(agent)) {
    const wanted = new Set(rows.map((r) => grantKey(r.connectionId, r.scope)));
    for (const scope of RIGHT_HAND_GRANTS.filter((s) => s !== RIGHT_HAND_ALWAYS))
      for (const name of [...(BUILTIN_TOOLS[scope] ?? []), ...(UNLISTED_TOOLS[scope] ?? [])])
        if (toolAccess(wanted, { name, scope }) === "off")
          rows.push({ connectionId: null, scope: toolDenyScope(name) });
  }
  const unique = new Map(rows.map((r) => [grantKey(r.connectionId, r.scope), r]));
  // Someone else's personal connection: only its person gives it to an agent. What a save says of one (its page shows
  // no tools of it) keeps what the agent holds, unless it turns the connection off (`connectors[id]: false`).
  const theirs = new Set(live.filter((c) => othersPersonal(c, actorId)).map((c) => c.id));
  for (const [key, grant] of unique) {
    if (!grant.connectionId || !theirs.has(grant.connectionId)) continue;
    if (!holdsConnection(current, grant.connectionId))
      throw new ForbiddenError("Only its person gives a personal connection to an agent");
    unique.delete(key);
  }
  for (const key of current) {
    const connectionId = key.slice(0, key.indexOf("|"));
    if (!theirs.has(connectionId) || input.connectors?.[connectionId] === false) continue;
    const scope = key.slice(key.indexOf("|") + 1);
    unique.set(key, { connectionId, scope });
  }
  // The actor's own personal connection is theirs to give, on an agent they may change.
  const mine = new Set(live.filter((c) => c.ownerUserId === actorId).map((c) => c.id));
  const widening = new Map([...unique].filter(([, g]) => !g.connectionId || !mine.has(g.connectionId)));
  if (!admin && widens(current, widening)) {
    throw new ForbiddenError("Only an admin can give an agent new access. Its owner can only take access away.");
  }
  // The audit line: what the save says of the team's connections and built-ins, and of the actor's own connections
  // apart (`own`), which only they read (`listAudit`). What it says of someone else's own changes nothing: left out.
  const ownerOf = new Map(live.map((c) => [c.id, c.ownerUserId]));
  const said = (owner: string | null) => {
    const of = (id: string | null | undefined) => (id ? (ownerOf.get(id) ?? null) : null) === owner;
    return {
      connectors: Object.keys(input.connectors ?? {}).filter((k) => input.connectors[k] && of(k)),
      scopes: (input.scopes ?? []).filter((g) => of(g.connectionId)).map((g) => g.scope),
      allow: (input.tools?.allow ?? []).filter((t) => of(t.connectionId)).map((t) => t.name),
      deny: (input.tools?.deny ?? []).filter((t) => of(t.connectionId)).map((t) => t.name),
    };
  };
  const own = said(actorId);
  await db.transaction(async (tx) => {
    // The right hand's shared seat on the workspace's computer (ADR 0175) goes with its last computer grant: the
    // computer stops what runs there, and a grant given again starts an empty one. A tool left on by name is a grant.
    if (isRightHand(agent) && !usesComputer(new Set(unique.keys()))) {
      const { removeSeat, SHARED_SEAT } = await import("./right-hand-seats");
      await removeSeat(tx, orgId, SHARED_SEAT);
    }
    // Mailbox grants are managed by the mail API (ADR 0038): kept as they are.
    await tx
      .delete(agentScopes)
      .where(and(eq(agentScopes.orgId, orgId), eq(agentScopes.agentId, agentId), notMailGrant(orgId)));
    if (unique.size > 0) {
      await tx.insert(agentScopes).values(
        [...unique.values()].map((g) => ({
          orgId,
          agentId,
          connectionId: g.connectionId,
          scope: g.scope,
          grantedByUserId: actorId,
        })),
      );
    }
    await recordAudit(tx, {
      orgId,
      actor: { type: "person", id: actorId },
      action: "agent.access_changed",
      target: { type: "agent", id: agentId },
      details: {
        all: input.all,
        ...said(null),
        ...(Object.values(own).some((l) => l.length) ? { own, personalOf: actorId } : {}),
      },
    });
  });
  caches.scopes.deletePrefix(`${orgId}:${agentId}`);
  return treeAs(db, actorId, orgId, agent, options.others === true && seesOthersOnAgent(membership, agent, actorId));
}

/**
 * The grants `setAgentAccess` replaces (mailboxes and databases keep their own), oldest first: the agent's rows, and
 * for the right hand the scopes it holds in code too, so a save made from this list turns none of them off.
 */
export async function replaceableGrants(db: Executor, orgId: string, agentId: string): Promise<ScopeGrant[]> {
  const rows = (
    await grantRows(db, and(eq(agentScopes.orgId, orgId), eq(agentScopes.agentId, agentId), notMailGrant(orgId)))
  ).map(({ connectionId, scope }) => ({ connectionId, scope }));
  if (!(await isRightHandId(db, orgId, agentId))) return rows;
  const held = new Set(rows.map((r) => grantKey(r.connectionId, r.scope)));
  return [
    ...rows,
    ...RIGHT_HAND_GRANTS.filter((scope) => !held.has(grantKey(null, scope))).map((scope) => ({
      connectionId: null,
      scope,
    })),
  ];
}

/** What a proposal of access was made against: changes to the same grants, in any order, hash alike. */
export const grantsHash = (grants: ScopeGrant[]) =>
  sha256(
    grants
      .map((g) => grantKey(g.connectionId, g.scope))
      .sort()
      .join("\n"),
  );

/** `setAgentAccess`'s body that writes exactly these grants. */
export function accessInputOf(grants: ScopeGrant[]): AccessInput {
  const input: AccessInput = { all: false, connectors: {}, scopes: [], tools: { allow: [], deny: [] } };
  const allow = toolAllowScope("");
  const deny = toolDenyScope("");
  for (const g of grants) {
    if (g.scope === ALL_TOOLS && !g.connectionId) input.all = true;
    else if (g.scope === CONNECTOR_ALL && g.connectionId) input.connectors[g.connectionId] = true;
    else if (g.scope.startsWith(allow))
      input.tools.allow.push({ connectionId: g.connectionId, name: g.scope.slice(allow.length) });
    else if (g.scope.startsWith(deny))
      input.tools.deny.push({ connectionId: g.connectionId, name: g.scope.slice(deny.length) });
    else input.scopes.push({ connectionId: g.connectionId, scope: g.scope });
  }
  return input;
}

/** An app turned on or off: `request_permission`'s unit, a built-in scope or a whole connection. */
export type AccessLine = schema.ProposedAccessLine;

const CONNECTOR_LINE = "connector:";
const lineConnection = (id: string) => (id.startsWith(CONNECTOR_LINE) ? id.slice(CONNECTOR_LINE.length) : null);

/** One of a built-in scope's tools turned on by itself (the Access tab's "custom" level): part of that app too. */
const builtinToolOf = (g: ScopeGrant, scope: string) =>
  g.connectionId === null && (BUILTIN_TOOLS[scope] ?? []).some((name) => g.scope === toolAllowScope(name));

/**
 * Whether the agent has an app: a whole connection (`any`: any of its tools), or a built-in scope, also through
 * its write scope (`any`: or any of its tools). "Every tool" covers both, but never code, the browser or the desktop.
 */
export function hasApp(grants: ScopeGrant[], id: string, any = false): boolean {
  const area = lineArea(id);
  if (area) return areaScopes(area).some((s) => hasApp(grants, s, any));
  const keys = new Set(grants.map((g) => grantKey(g.connectionId, g.scope)));
  const all = keys.has(grantKey(null, ALL_TOOLS));
  const connectionId = lineConnection(id);
  if (connectionId) {
    if (all) return true;
    return any
      ? grants.some((g) => g.connectionId === connectionId && !g.scope.startsWith(toolDenyScope("")))
      : keys.has(grantKey(connectionId, CONNECTOR_ALL));
  }
  const write = impliedByWrite(id);
  return (
    keys.has(grantKey(null, id)) ||
    (write !== null && keys.has(grantKey(null, write))) ||
    (all && !NOT_IN_ALL.has(id)) ||
    (any && grants.some((g) => builtinToolOf(g, id)))
  );
}

const AREA_LINE = "area:";
const lineArea = (id: string) => (id.startsWith(AREA_LINE) ? id.slice(AREA_LINE.length) : null);

/** A built-in scope's area, as the Access tab groups them (client `builtinArea` in `lib/access-levels.ts`). */
const areaOf = (scope: string) => {
  const prefix = scope.split(":")[0] ?? "";
  return prefix === "memory" ? "context" : prefix === "artifacts" ? "drive" : prefix;
};

/** The built-in areas an agent's Access tab shows a level for ("drive", "issues", "sandbox"…). */
export const ACCESS_AREAS = [...new Set(Object.keys(BUILTIN_SCOPES).map(areaOf))];

const areaScopes = (area: string) => Object.keys(BUILTIN_SCOPES).filter((s) => areaOf(s) === area);

/** An area's middle level ("Ler"): its reads, and running code's files (client `isMiddleScope`). */
const isMiddleScope = (scope: string) => /[.:]read$/.test(scope) || scope === "sandbox:files";

const areaLabel = (area: string) => area.charAt(0).toUpperCase() + area.slice(1);

/** The grants a line replaces: a built-in area's scopes and tools, or every grant on its connection. */
function lineGrants(grants: ScopeGrant[], line: AccessLine): ScopeGrant[] {
  const area = lineArea(line.id);
  if (area) {
    const scopes = areaScopes(area);
    return grants.filter(
      (g) => g.connectionId === null && (scopes.includes(g.scope) || scopes.some((s) => builtinToolOf(g, s))),
    );
  }
  const connectionId = lineConnection(line.id);
  return grants.filter((g) => g.connectionId === connectionId);
}

const sameGrants = (a: ScopeGrant[], b: ScopeGrant[]) => {
  const keys = (x: ScopeGrant[]) => [...new Set(x.map((g) => grantKey(g.connectionId, g.scope)))].sort().join("\n");
  return keys(a) === keys(b);
};

/**
 * The grants with each line applied: on is `request_permission`'s grant (the scope, or the whole connection),
 * off drops the scope with its tools turned on one by one (as the Access tab's "none"), or every grant on the
 * connection. Denials stay either way: with nothing else on they deny nothing, and dropping one would count as
 * giving access, which the agent's owner may not do. A line's `tools` then turn those tools on or off one by one
 * (dropping their own allow or denial first); a built-in area's line replaces every scope and tool of the area.
 */
export function withAccessLines(grants: ScopeGrant[], lines: AccessLine[]): ScopeGrant[] {
  let out = grants;
  const deny = toolDenyScope("");
  for (const line of lines) {
    const area = lineArea(line.id);
    if (area) {
      const replaced = new Set(lineGrants(out, line));
      out = out.filter((g) => !replaced.has(g));
      if (line.on) out = [...out, ...(line.scopes ?? areaScopes(area)).map((scope) => ({ connectionId: null, scope }))];
      continue;
    }
    const connectionId = lineConnection(line.id);
    if (!connectionId) {
      out = out.filter((g) => g.connectionId !== null || (g.scope !== line.id && !builtinToolOf(g, line.id)));
      if (line.on) out = [...out, { connectionId: null, scope: line.id }];
      continue;
    }
    const named = new Set((line.tools ?? []).flatMap((t) => [toolAllowScope(t.name), toolDenyScope(t.name)]));
    out = out.filter(
      (g) =>
        g.connectionId !== connectionId ||
        (!line.exact && !named.has(g.scope) && (g.scope.startsWith(deny) || line.keepLevel === true)),
    );
    if (line.scopes) out = [...out, ...line.scopes.map((scope) => ({ connectionId, scope }))];
    else if (line.on && !line.keepLevel) out = [...out, { connectionId, scope: CONNECTOR_ALL }];
    if (line.exact) continue;
    const whole = out.some((g) => g.connectionId === connectionId && g.scope === CONNECTOR_ALL);
    for (const t of line.tools ?? [])
      if (!(t.on && whole))
        out = [...out, { connectionId, scope: t.on ? toolAllowScope(t.name) : toolDenyScope(t.name) }];
  }
  return out;
}

/** An agent's grants on a connection, denials aside, sorted: what a line at a level replaces. */
const connectionScopes = (grants: ScopeGrant[], connectionId: string) =>
  grants
    .filter((g) => g.connectionId === connectionId && !g.scope.startsWith(toolDenyScope("")))
    .map((g) => g.scope)
    .sort();

/** Whether a line replaces whole grants (an area, a connection's tools or its Undo) rather than turning an app on or off. */
const replacesGrants = (line: AccessLine) => Boolean(lineArea(line.id) || line.tools || line.exact);

/** Whether the grants already are what the line gives: the app on or off, or a connection at exactly its scopes. */
export function lineHolds(grants: ScopeGrant[], line: AccessLine): boolean {
  if (replacesGrants(line))
    return sameGrants(lineGrants(withAccessLines(grants, [line]), line), lineGrants(grants, line));
  const connectionId = lineConnection(line.id);
  if (!connectionId || !line.scopes) return hasApp(grants, line.id, !line.on) === line.on;
  const now = connectionScopes(grants, connectionId);
  const want = [...line.scopes].sort();
  return now.length === want.length && want.every((s, i) => s === now[i]);
}

/** The line with what its connection (or area) had before it (`before`), so Undo puts back exactly that. */
export function withBefore(grants: ScopeGrant[], line: AccessLine): AccessLine {
  if (replacesGrants(line)) return { ...line, before: lineGrants(grants, line).map((g) => g.scope) };
  const connectionId = lineConnection(line.id);
  return connectionId ? { ...line, before: connectionScopes(grants, connectionId) } : line;
}

/** The line that undoes `line`: its connection's (or area's) grants from before, or else the app turned the other way. */
export function undoneLine(line: AccessLine): AccessLine {
  if (!line.before) return { id: line.id, label: line.label, on: !line.on };
  const back = { id: line.id, label: line.label, on: line.before.length > 0, scopes: line.before };
  return line.tools ? { ...back, exact: true } : back;
}

/**
 * Whether a line only takes access away from what its app had (`before`): off, or tools turned off. What the agent's
 * owner may make, as `setAgentAccess` lets them.
 */
export function lineNarrows(line: AccessLine): boolean {
  if (!line.on && !line.tools?.some((t) => t.on)) return true;
  if (!line.before) return false;
  const had = new Set(line.before);
  // Grant for grant, as `setAgentAccess` reads a widening: Ler under Ler e escrever is new grants, so not the owner's.
  const covered = (scope: string) => had.has(scope);
  const added = [
    ...(line.scopes ?? (line.keepLevel || !line.on ? [] : [CONNECTOR_ALL])),
    ...(line.tools ?? []).filter((t) => t.on).map((t) => toolAllowScope(t.name)),
  ];
  return added.every(covered) && !(line.tools ?? []).some((t) => t.on && had.has(toolDenyScope(t.name)));
}

/** " (read only)" or " (reads and writes)" after an app a line turns on at a level, then the tools it turns on or off. */
export const accessLevelNote = (line: Pick<AccessLine, "on" | "level" | "tools">) =>
  `${!line.on || !line.level ? "" : line.level === "read" ? " (read only)" : " (reads and writes)"}${
    line.tools?.length ? ` (tools: ${line.tools.map((t) => `${t.name} ${t.on ? "on" : "off"}`).join(", ")})` : ""
  }`;

/** A connection's read level: its read scopes no sensitive tool needs (as `connectorResource` in the apps' access levels). */
export const readScopesOf = (c: Awaited<ReturnType<typeof orgToolCatalog>>[number]) =>
  c.custom
    ? [customScope(c.connectionId, "read")]
    : c.scopes.filter((s) => /[.:]read$/.test(s.scope) && !s.tools.some((t) => t.sensitive)).map((s) => s.scope);

/**
 * The team's connected apps and the built-in areas an agent has, each at its level as the Access tab shows it:
 * "write" (the whole connection, every tool on, or an area's writes), "read" (only its read scopes) or "some" (tools
 * picked one by one); `off` names the tools turned off one by one. Apps it lacks are left out.
 */
export async function agentAppLevels(db: Database, orgId: string, agentId: string) {
  const [grants, catalog] = await Promise.all([replaceableGrants(db, orgId, agentId), orgToolCatalog(db, orgId)]);
  const keys = new Set(grants.map((g) => grantKey(g.connectionId, g.scope)));
  const all = keys.has(grantKey(null, ALL_TOOLS));
  const deny = toolDenyScope("");
  const out: { label: string; level: "read" | "write" | "some"; off: string[]; area?: true }[] = [];
  for (const c of catalog) {
    const own = connectionScopes(grants, c.connectionId);
    const off = grants
      .filter((g) => g.connectionId === c.connectionId && g.scope.startsWith(deny))
      .map((g) => g.scope.slice(deny.length));
    if (all || own.includes(CONNECTOR_ALL)) out.push({ label: c.label, level: "write", off });
    else if (own.length > 0) {
      const read = new Set(readScopesOf(c));
      out.push({ label: c.label, level: own.every((s) => read.has(s)) ? "read" : "some", off });
    }
  }
  for (const area of ACCESS_AREAS) {
    const has = (s: string) => keys.has(grantKey(null, s)) || (all && !NOT_IN_ALL.has(s));
    const scopes = areaScopes(area);
    const level = scopes.some((s) => !isMiddleScope(s) && has(s))
      ? "write"
      : scopes.some((s) => isMiddleScope(s) && has(s))
        ? "read"
        : grants.some((g) => scopes.some((s) => builtinToolOf(g, s)))
          ? "some"
          : null;
    if (level) out.push({ label: areaLabel(area), level, off: [], area: true });
  }
  return out;
}

/** What a person asks of one app for an agent: on or off, at a level, and tools one by one. */
export interface WantedApp {
  app: { id: string; label: string };
  on: boolean;
  level?: "read" | "write";
  tools?: { name: string; on: boolean }[];
  /** With `tools`: no level was said, so the app keeps its own. */
  keepLevel?: boolean;
}

/**
 * The lines that give agents apps at a level, as the Access tab's levels do: "read" a connection's read scopes (one
 * with none is refused), "write" or no level the whole connection (stated as "write", so every summary says it); a
 * built-in area by its name ("drive") at "read" (its reads; running code's files) or "write" (every scope of it). A
 * built-in scope (`browser:use`) is on or off, with no level. `tools` turn a connection's tools on or off one by one,
 * by the names its Access tab lists.
 */
export async function accessLinesAt(db: Database, orgId: string, wanted: WantedApp[]): Promise<AccessLine[]> {
  const catalog = wanted.some((w) => (w.on && w.level === "read") || w.tools?.length)
    ? await orgToolCatalog(db, orgId)
    : [];
  return wanted.map(({ app, on, level, tools, keepLevel }) => {
    const connectionId = lineConnection(app.id);
    const area = lineArea(app.id);
    if (area) {
      if (tools?.length)
        throw new ValidationError(`${app.label} is a built-in area: give it a level (none, read or write).`);
      if (!on) return { id: app.id, label: app.label, on };
      const scopes = areaScopes(area).filter((s) => level !== "read" || isMiddleScope(s));
      if (scopes.length === 0) throw new ValidationError(`${app.label} has no read level: give it write, or none.`);
      return { id: app.id, label: app.label, on, level: level ?? "write", scopes };
    }
    if (!connectionId) {
      if (level || tools?.length)
        throw new ValidationError(`${app.label} is a built-in scope: it is on or off, with no level.`);
      return { id: app.id, label: app.label, on };
    }
    const c = catalog.find((x) => x.connectionId === connectionId);
    const readScopes = () => {
      const scopes = c ? readScopesOf(c) : [];
      if (scopes.length === 0)
        throw new ValidationError(
          `${app.label} has no read-only level: give it with write (reads and writes), or leave it off.`,
        );
      return scopes;
    };
    if (!tools?.length) {
      if (!on) return { id: app.id, label: app.label, on };
      if (level !== "read") return { id: app.id, label: app.label, on, level: "write" };
      return { id: app.id, label: app.label, on, level, scopes: readScopes() };
    }
    const listed = (c?.scopes ?? []).flatMap((s) => s.tools);
    const labeled = (words: string) => listed.find((x) => x.label.toLowerCase() === words.toLowerCase());
    const named = tools.map((t) => ({
      // A catalog tool's label is its bare name in words: "send_message" finds it too.
      tool:
        listed.find((x) => x.name === t.name) ?? labeled(t.name) ?? (c?.custom ? undefined : labeled(humanize(t.name))),
      ...t,
    }));
    const unknown = named.filter((t) => !t.tool).map((t) => t.name);
    if (unknown.length > 0)
      throw new ValidationError(
        listed.length
          ? `${app.label} has no tool ${unknown.join(", ")}. Its tools: ${listed
              .slice(0, 40)
              .map((x) => x.name)
              .join(", ")}${listed.length > 40 ? "…" : ""}.`
          : `${app.label} lists no tools yet: give it a level instead.`,
      );
    const picked = named.map((t) => ({ name: t.tool?.name ?? t.name, on: t.on }));
    if (keepLevel) return { id: app.id, label: app.label, on: true, tools: picked, keepLevel: true };
    const scopes = !on ? [] : level === "read" ? readScopes() : [CONNECTOR_ALL];
    return {
      id: app.id,
      label: app.label,
      on: scopes.length > 0 || picked.some((t) => t.on),
      ...(on ? { level: level ?? "write" } : {}),
      scopes,
      tools: picked,
    };
  });
}

/** What keeps an app on once its own grants are gone: every tool, or a read scope's write scope. */
export function appHeldBy(grants: ScopeGrant[], id: string): string | null {
  const keys = new Set(grants.map((g) => grantKey(g.connectionId, g.scope)));
  const area = lineArea(id);
  if (area && areaScopes(area).every((s) => NOT_IN_ALL.has(s))) return null;
  if (!lineConnection(id)) {
    const write = impliedByWrite(id);
    if (write && keys.has(grantKey(null, write))) return write;
    if (NOT_IN_ALL.has(id)) return null;
  }
  return keys.has(grantKey(null, ALL_TOOLS)) ? ALL_TOOLS : null;
}

/**
 * Apps a person names for an agent, as `request_permission` names them: a built-in scope (`browser:use`), a built-in
 * area by its name (`drive`, for a level), or one of the organization's connections by `connector:<id>`, its name or its catalog id (mailboxes and databases have
 * their own screens). `choices` lists them all.
 */
export async function resolveApps(db: Executor, orgId: string, names: string[], personId?: string | null) {
  // The team's alone: a person's own connection is given to agents by that person only, never through a card.
  // `personId`'s own are read only to say which unknown names are theirs (`personal`); nobody else's is ever named.
  const active = await db
    .select({
      id: connectorConnections.id,
      label: connectorConnections.label,
      connector: connectorConnections.connector,
      ownerUserId: connectorConnections.ownerUserId,
    })
    .from(connectorConnections)
    .where(
      and(
        activeService(orgId),
        personId
          ? or(isNull(connectorConnections.ownerUserId), eq(connectorConnections.ownerUserId, personId))
          : isNull(connectorConnections.ownerUserId),
        // An agent's own connection (ADR 0270) is given to it when connected, never through a card.
        isNull(connectorConnections.agentId),
      ),
    )
    .orderBy(asc(connectorConnections.createdAt));
  const own = await mailConnectionIds(
    db,
    orgId,
    active.map((c) => c.id),
  );
  const apps = active.filter((c) => !own.has(c.id));
  const connections = apps.filter((c) => !c.ownerUserId);
  const theirs = apps.filter((c) => c.ownerUserId);
  const found = new Map<string, { id: string; label: string }>();
  const unknown: string[] = [];
  const personal: string[] = [];
  for (const name of new Set(names)) {
    const key = name.trim();
    const builtin = isBuiltinScope(key) ? BUILTIN_SCOPES[key] : undefined;
    if (builtin) {
      found.set(name, { id: key, label: builtin.label });
      continue;
    }
    const lower = key.toLowerCase();
    const byId = lineConnection(lower);
    const named = (c: { id: string; label: string; connector: string }) =>
      byId ? c.id === byId : c.label.toLowerCase() === lower || c.connector === lower;
    const matches = connections.filter(named);
    const [only] = matches;
    // A connection by that name first: "calendar" is the team's calendar app when it connected one by that name.
    const area = lineArea(lower) ?? lower;
    if (matches.length === 0 && ACCESS_AREAS.includes(area))
      found.set(name, { id: `${AREA_LINE}${area}`, label: areaLabel(area) });
    else if (only && matches.length === 1) found.set(name, { id: `${CONNECTOR_LINE}${only.id}`, label: only.label });
    else {
      unknown.push(name);
      if (matches.length === 0 && theirs.some(named)) personal.push(name);
    }
  }
  const choices = [
    ...connections.map((c) => `${CONNECTOR_LINE}${c.id} (${c.label})`),
    ...Object.entries(BUILTIN_SCOPES).map(([scope, info]) => `${scope} (${info.label})`),
    `a built-in area at a level: ${ACCESS_AREAS.join(", ")}`,
  ];
  return { found, unknown, personal, choices };
}

/**
 * `GET …/access-matrix` (admins): agents × tools with the effective state, for the agents the person manages
 * (`managesAgent`): a private agent's access stays out of reach of who merely edits any agent (ADR 0085 addendum of
 * 2026-11-17).
 */
export async function accessMatrix(db: Database, actorId: string, orgId: string) {
  const membership = await requirePermission(db, actorId, orgId, "manage_agents");
  const catalog = await orgToolCatalog(db, orgId);
  const tools: (Omit<AccessTool, "state"> & { group: string; key: string })[] = [
    ...Object.entries(BUILTIN_TOOLS).flatMap(([scope, names]) =>
      names.map((name) => ({ ...builtinInfo(name, scope), group: "agentes", key: `builtin|${name}` })),
    ),
    ...catalog.flatMap((c) =>
      c.scopes.flatMap((s) =>
        s.tools.map((t) => ({
          ...t,
          connectionId: c.connectionId,
          scope: s.scope,
          group: c.label,
          key: `${c.connectionId}|${t.name}`,
        })),
      ),
    ),
  ];
  // Another agent's own connection (ADR 0270) is off for everyone else, whatever "all tools" says.
  const onlyFor = new Map(catalog.flatMap((c) => (c.agentId ? [[c.connectionId, c.agentId] as const] : [])));
  const agentRows = (
    await db
      .select({ id: agents.id, name: agents.name, handle: agents.handle, ...REACH_COLUMNS })
      .from(agents)
      .where(and(eq(agents.orgId, orgId), isNull(agents.archivedAt)))
      .orderBy(asc(agents.createdAt))
  )
    .filter((a) => managesAgent(a, actorId, membership))
    .map((a) => ({ id: a.id, name: a.name, handle: a.handle }));
  const grants = agentRows.length
    ? await grantRows(
        db,
        inArray(
          agentScopes.agentId,
          agentRows.map((a) => a.id),
        ),
      )
    : [];
  const cells: Record<string, Record<string, AccessState>> = {};
  for (const a of agentRows) {
    const granted = new Set(grants.filter((g) => g.agentId === a.id).map((g) => grantKey(g.connectionId, g.scope)));
    cells[a.id] = Object.fromEntries(
      tools.map((t) => {
        const only = t.connectionId ? onlyFor.get(t.connectionId) : undefined;
        return [t.key, only && only !== a.id ? "off" : toolAccess(granted, t)];
      }),
    );
  }
  return { agents: agentRows, tools, cells };
}

export interface PendingConnector {
  label: string;
  reason: string;
}

const ASK_ADMIN = "ask an admin to check it in Connectors";

/** What keeps a granted connection's tools out of a run (`UnlistedWhy`), in words the agent passes on. */
const UNLISTED_REASONS: Record<UnlistedWhy, string> = {
  sign_in: "connected and enabled for you, but its sign-in stopped working; ask an admin to reconnect it in Connectors",
  github_app:
    "connected and enabled for you, but the workspace's GitHub App has no working installation (removed or suspended on GitHub, or the App isn't set up on this server); ask an admin to install the GitHub App again from Connectors",
  unreachable: `connected and enabled for you, but its server didn't answer or refused the sign-in when listing its tools; ${ASK_ADMIN}`,
};

/** The same for the own connection of the person behind the run, whom the agent asks instead of an admin. */
const UNLISTED_OWN_REASONS: Record<UnlistedWhy, string> = {
  sign_in: `the connection of the person you work for here, enabled for you, but its sign-in stopped working; ask them to reconnect it in ${place("connectors")}`,
  github_app: `the connection of the person you work for here, enabled for you, but none of its tools reached this run; ask them to check it in ${place("connectors")}`,
  unreachable: `the connection of the person you work for here, enabled for you, but its server didn't answer or refused the sign-in when listing its tools; ask them to check it in ${place("connectors")}`,
};

/**
 * Connectors the org has that this agent can't use in this run, and why, by the same grants (`grantedScopeKeys`,
 * `toolAccess`) the tool gateway and the Access tab read: no permission; or granted, with the switch that held its
 * tools back (the source's `unlisted` reason, or the run's policy in `heldBack`). A custom MCP server with no tool on
 * (tools come in working, ADR 0016 addendum of 2026-12-09) says so. The prompt lists them so the agent says what's
 * missing and who can fix it, instead of "I don't have it", and never "not enabled" while its page shows it on.
 * A person's own connection is named only when this run may use it (the source asked it for tools, `unlisted`).
 */
export async function pendingConnectors(
  db: Database,
  orgId: string,
  offeredToolNames: Set<string>,
  held: { agentId: string; heldBack?: string[]; unlisted?: ReadonlyMap<string, UnlistedWhy> },
): Promise<PendingConnector[]> {
  const [any] = await db
    .select({ id: connectorConnections.id })
    .from(connectorConnections)
    .where(and(activeService(orgId), isNull(connectorConnections.ownerUserId)))
    .limit(1);
  const own = held.unlisted?.size
    ? await db
        .select()
        .from(connectorConnections)
        .where(
          and(
            activeService(orgId),
            isNotNull(connectorConnections.ownerUserId),
            inArray(connectorConnections.id, [...held.unlisted.keys()]),
          ),
        )
    : [];
  const out: PendingConnector[] = own.flatMap((c) => {
    const why = held.unlisted?.get(c.id);
    return why ? [{ label: auditLabel(c), reason: UNLISTED_OWN_REASONS[why] }] : [];
  });
  if (!any) return out;
  const [catalog, keys] = await Promise.all([
    orgToolCatalog(db, orgId, { agentId: held.agentId }),
    grantedScopeKeys(db, orgId, held.agentId),
  ]);
  const heldBack = new Set(held.heldBack);
  for (const c of catalog) {
    const tools = c.scopes.flatMap((s) => s.tools.map((t) => ({ ...t, scope: s.scope, connectionId: c.connectionId })));
    if (tools.length === 0) {
      // A server's tools come in working (ADR 0016, 2026-12-09): none here means it lists none, or all are off.
      out.push({ label: c.label, reason: "connected, no tools available" });
      continue;
    }
    if (tools.some((t) => offeredToolNames.has(t.name))) continue;
    const why = held.unlisted?.get(c.connectionId);
    const reason = !tools.some((t) => isAllowed(toolAccess(keys, t)))
      ? "connected, but the tools were not enabled for you; ask an admin to enable them in Agents and access or on the agent's page"
      : why
        ? UNLISTED_REASONS[why]
        : tools.some((t) => heldBack.has(t.name))
          ? "enabled for you, but this run may not use them: a routine, a widget's refresh or a message from outside the team started it"
          : `connected and enabled for you, but none of its tools reached this run; ${ASK_ADMIN}`;
    out.push({ label: c.label, reason });
  }
  return out;
}
