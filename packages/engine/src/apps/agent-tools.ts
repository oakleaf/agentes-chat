import { and, type Database, eq, schema } from "@agenteschat/db";
import { usdToNanoUsd } from "@agenteschat/providers";
import { matchesName } from "@agenteschat/tokens/names";
import { z } from "zod";
import { connectionLevel, getAgentAccess, setAgentAccess, setConnectionLevel } from "../access";
import { deleteAgent } from "../agent-deletion";
import { duplicateAgent } from "../agent-duplicate";
import {
  createAgentGroup,
  deleteAgentGroup,
  listAgentGroups,
  mergeAgentGroups,
  moveAgentToGroup,
  updateAgentGroup,
} from "../agent-groups";
import {
  AGENT_EMAIL_FILTERS,
  AGENT_EMAIL_WRITERS,
  type AgentEmailInput,
  type AgentEmailItem,
  type AgentEmailThread,
  type AgentEmailWriters,
  agentEmails,
  EMAIL_WRITER_RULES_MAX,
  getAgentEmail,
  listAgentEmail,
  readAgentEmailThread,
  updateAgentEmail,
} from "../agent-mail/views";
import { createProposedAgent, denyAgentProposal } from "../agent-proposals";
import { applyAgentSetup } from "../agent-setup";
import {
  type Agent,
  archiveAgent,
  createAgent,
  editAgent,
  freeHandle,
  listAgents,
  NEW_AGENT_DEFAULTS,
  takenHandles,
  unarchiveAgent,
  updateAgent,
} from "../agents";
import { AGENT_LOOK } from "../appearance";
import { listApprovalRules } from "../approval-rules";
import {
  agentRights,
  audienceMailLoss,
  editorsOf,
  hidesAgentPage,
  listsAgentTo,
  seesAgentDetails,
  setAgentAudience,
} from "../audience";
import { recordAudit } from "../audit";
import { UUID } from "../authority";
import { autonomySettings } from "../autonomy-settings";
import { BRAIN_KINDS, getAgentBrain, setAgentBrain } from "../brain-settings";
import { setAgentBrowserProfile } from "../browser/profiles";
import { getAgentBrowser, setAgentBrowserDomains } from "../browser/settings";
import { cancelRun } from "../cancel";
import { wakeConnectCards } from "../connectors/connect-cards";
import { agentScopesFor, takeConnectionOffAgent } from "../connectors/personal";
import { addContextItemByPerson, deleteContextItem, editContextItem, listContextItems } from "../context/items";
import { continueRun } from "../continue-run";
import { sha256 } from "../crypto";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { publishAgentsChanged } from "../events";
import {
  getAgentMergeRepositories,
  getAgentRepositories,
  setAgentMergeRepositories,
  setAgentRepositories,
} from "../git/repos";
import { handleFromName } from "../imports";
import { publishMachineAgentsChanged, setAgentComputerTarget } from "../machines";
import { getAgentMail, setAgentMail } from "../mail/policies";
import { agentDetail, setAgentChannels } from "../management";
import { announceMessageMemories } from "../message-memories";
import { editAgentNotebook, NOTEBOOK_MAX } from "../notebook";
import { getMembership } from "../organizations";
import { PLUGIN_IDS } from "../plugins/catalog";
import { installPlugin, listPlugins, removePlugin } from "../plugins/installs";
import { setReportsTo } from "../reporting";
import { setAgentOwnMcp } from "../sandbox";
import { listAgentSecrets, removeAgentSecret } from "../secrets";
import { closeSetup, confirmSetupStep, FIRST_RUN_STEPS, SETUP_STEPS } from "../setup-checklist";
import { setAgentLearnsSkills } from "../skill-library";
import { agentSkillList, listSkills, setAgentSkills } from "../skills";
import { createTeam, denyTeam, undoTeam } from "../team-proposals";
import { TEAM_TEMPLATES, useTeamTemplate } from "../team-templates";
import { canViewCost } from "../usage";
import { resumePlanWaits } from "../usage-pause";
import { cancelUsageQueue } from "../usage-queue";
import type { AppPrincipal } from "./grants";
import { type AppsToolDeps, AppToolError, CONVERSATION_BUDGET, cleanUntrusted, page, type RegisterTool } from "./tools";
import { appsUrls } from "./urls";
import {
  AGENT_REF,
  appWrites,
  type Done,
  ID,
  IDS,
  int,
  KEY,
  list,
  named,
  need,
  num,
  sameName,
  services,
  text,
} from "./writes";

/**
 * Agents on `/mcp` (ADR 0119 addendum of 2026-12-08): what the agent's page shows and changes, each through the engine
 * call its route makes, so the person's own permission decides.
 */

export const APP_AGENT_TOOLS = {
  read_agent: "read",
  create_agent: "manage",
  update_agent_instructions: "manage",
  update_agent: "manage",
  add_memory: "manage",
  agent_lifecycle: "manage",
  agent_access: "manage",
} as const;

const TEXT = text(200);
const LEVEL = z.enum(["always", "risky", "never", "workspace"]);
const LOOK = {
  avatar_color: z.enum(AGENT_LOOK.colors).optional(),
  avatar_eyes: z.enum(AGENT_LOOK.eyes).optional(),
  avatar_accessory: z.enum(AGENT_LOOK.accessories).optional(),
};
/** Fields an agent is created with and changed by, as `POST`/`PATCH …/agents` take them. */
const SETTINGS = {
  model: text(120).optional(),
  credential_id: ID.nullable().optional(),
  owner_user_id: text(200).nullable().optional(),
  owner_role_id: ID.nullable().optional(),
  department_id: ID.nullable().optional(),
  approvals_level: LEVEL.optional(),
  monthly_budget_usd: num(0).nullable().optional(),
  audience: z.enum(["everyone", "people", "owner"]).optional(),
  audience_user_ids: list(text(200), 500).optional(),
  audience_role_ids: IDS.optional(),
  editor_user_ids: list(text(200), 500).optional(),
  editor_role_ids: IDS.optional(),
  channel_ids: IDS.optional(),
  email: z.boolean().optional(),
  email_writers: z.enum(AGENT_EMAIL_WRITERS).optional(),
  email_writer_list: list(text(320), EMAIL_WRITER_RULES_MAX).optional(),
};
/** What `update_agent` changes beyond `SETTINGS`, which `create_agent` takes too, so nothing needs a second call. */
const EXTRAS = {
  brakes: z
    .object({
      costly: z.enum(["ask", "go"]).optional(),
      max_unrequested: int(1, 20).optional(),
      max_prs_per_hour: int(0, 50).optional(),
      call_agents: z.enum(["all", "some", "none"]).optional(),
      call_agent_ids: IDS.optional(),
      project: text(80).optional(),
      other_projects: z.boolean().optional(),
      call_people: z.boolean().optional(),
    })
    .optional(),
  media_replies: z.boolean().optional(),
  consultable: z.boolean().optional(),
  skills_on: list(text(64), 200).optional(),
  skills_off: list(text(64), 200).optional(),
  learns_skills: z.boolean().optional(),
  brain: z.enum(BRAIN_KINDS as [string, ...string[]]).optional(),
  brain_account: ID.nullable().optional(),
  brain_scope: z.enum(["mine", "workspace"]).optional(),
};
const STEPS = [...new Set<string>([...SETUP_STEPS, ...FIRST_RUN_STEPS])];
const LIFECYCLE = [
  "archive",
  "unarchive",
  "delete",
  "duplicate",
  "copy_setup",
  "cancel_usage_queue",
  "retry_usage_queue",
  "setup_step",
  "close_setup",
  "stop_run",
  "continue_run",
  "create_from_proposal",
  "deny_proposal",
  "use_team_template",
  "create_team",
  "deny_team",
  "undo_team",
  "department_create",
  "department_rename",
  "department_delete",
  "department_merge",
  "reports_to",
  "memory_edit",
  "memory_pin",
  "memory_unpin",
  "memory_archive",
  "memory_delete",
  "notebook",
] as const;
const ACCESS = [
  "level",
  "connections",
  "remove_connection",
  "repositories",
  "merge_repositories",
  "mailbox",
  "browser_sites",
  "browser_profile",
  "own_mcp",
  "computer_target",
  "plugin_install",
  "plugin_remove",
  "remove_secret",
] as const;
/** What a read hands back for `update_agent_instructions` to check: changes only when the instructions do. */
const instructionsVersion = (instructions: string) => sha256(instructions).slice(0, 16);
const GRANT = z.object({ connection_id: ID.nullable(), scope: text(200) });
const TOOL = z.object({ connection_id: ID.nullable(), name: text(64) });

/** A part the person may not see on this agent: left out, as its card is on the agent's page. */
const orNull = <T>(work: Promise<T>) =>
  work.catch((error) => {
    if (error instanceof ForbiddenError || error instanceof NotFoundError) return null;
    throw error;
  });

export function registerAgentTools(deps: AppsToolDeps, p: AppPrincipal, tool: RegisterTool) {
  const base = `${appsUrls(deps.publicUrl).issuer}/org/${p.orgId}`;
  const w = appWrites(deps, p);
  const fenced = (text: string | null | undefined, max: number) =>
    text ? { untrusted_text: cleanUntrusted(text, max).text } : null;
  const agentOut = (a: Pick<Agent, "id" | "name" | "handle">, existing: boolean) => ({
    id: a.id,
    name: a.name,
    handle: a.handle,
    existing,
    url: `${base}/agents/${a.id}`,
  });
  const ev = { db: deps.db, pubsub: deps.pubsub };
  const skillIds = async (db: Database, refs: string[]) => {
    if (refs.length === 0) return [];
    // The caller's transaction handle: PGlite has one connection, and deps.db would wait on that transaction forever.
    const skills = await listSkills(db, p.userId, p.orgId);
    return refs.map((ref) => {
      const s = skills.find((x) => x.id === ref || x.name === ref.trim().toLowerCase());
      if (!s) throw new ValidationError(`No skill "${ref}" here. list_skills lists them.`);
      return s.id;
    });
  };
  /** Whether its own address is on and who may write to it, in the caller's transaction. */
  const setEmail = async (db: Database, agentId: string, args: EmailArgs) => {
    const input = emailOf(args);
    if (Object.keys(input).length > 0) await updateAgentEmail(db, p.userId, p.orgId, agentId, input);
  };
  /** Its skills, learning on its own and brain, as its page sets them, in the caller's transaction. */
  const setExtras = async (
    db: Database,
    agentId: string,
    args: Pick<
      z.infer<z.ZodObject<typeof EXTRAS>>,
      "skills_on" | "skills_off" | "learns_skills" | "brain" | "brain_account" | "brain_scope"
    > & { model?: string },
  ) => {
    if (args.skills_on?.length || args.skills_off?.length) {
      const [on, off] = await Promise.all([skillIds(db, args.skills_on ?? []), skillIds(db, args.skills_off ?? [])]);
      await setAgentSkills(db, p.userId, p.orgId, agentId, [
        ...on.map((skillId) => ({ skillId, enabled: true })),
        ...off.map((skillId) => ({ skillId, enabled: false })),
      ]);
    }
    if (args.learns_skills !== undefined)
      await setAgentLearnsSkills(db, p.userId, p.orgId, agentId, args.learns_skills);
    if (args.brain !== undefined || args.brain_account !== undefined || args.brain_scope !== undefined)
      await setAgentBrain({ db }, p.userId, p.orgId, agentId, {
        scope: args.brain_scope ?? "mine",
        ...(args.brain !== undefined ? { brain: args.brain } : {}),
        ...(args.brain_account !== undefined ? { account: args.brain_account } : {}),
        ...(args.model !== undefined ? { model: args.model } : {}),
      });
  };

  tool(
    "read_agent",
    {
      scope: "read",
      title: "Read an agent's settings",
      description:
        "An agent's settings as its page shows them to this person; instructions, with the instructions_version update_agent_instructions checks, to who sees its details. memory: true adds its memory. email: all, waiting, held or thread id.",
      input: z
        .object({
          agent: AGENT_REF,
          memory: z.boolean().optional(),
          email: text(64, 1).optional(),
          limit: int(1, 50).optional(),
          cursor: text(200).optional(),
        })
        .strict(),
      readOnly: true,
      destructive: false,
      idempotent: true,
      openWorld: false,
    },
    async (args) => {
      const { id } = await w.agentByRef(args.agent);
      const d = await agentDetail(deps.db, p.userId, p.orgId, id);
      const a = d.agent;
      const [viewer, seesCost] = await Promise.all([
        getMembership(deps.db, p.userId, p.orgId),
        canViewCost(deps.db, p.userId, p.orgId),
      ]);
      if (hidesAgentPage(a, p.userId, viewer)) throw new NotFoundError("Agent not found");
      // Asked for by itself, and refused as its route refuses it.
      const filter = AGENT_EMAIL_FILTERS.find((f) => f === args.email);
      if (args.email !== undefined && !filter) {
        if (!UUID.test(args.email)) throw new ValidationError("email is all, waiting, held or a thread's id");
        const thread = await readAgentEmailThread(deps.db, p.userId, p.orgId, id, args.email);
        return { id: a.id, name: a.name, ...emailThreadOut(thread, args.cursor, args.limit) };
      }
      if (filter) {
        const { threads, counts, nextCursor, notice } = await listAgentEmail(deps.db, p.userId, p.orgId, id, {
          filter,
          limit: args.limit,
          cursor: args.cursor,
        });
        return {
          id: a.id,
          name: a.name,
          emails: threads.map(emailLineOut),
          counts: { waiting: counts.waiting, held: counts.held },
          notice,
          next_cursor: nextCursor,
        };
      }
      const details = seesAgentDetails(a, p.userId, viewer);
      const hub = deps.services?.cards.hub ?? undefined;
      // How it works: the parts the app's page hides from whoever doesn't see its details (`agentDetailsGate`).
      const ofDetails = <T>(read: () => Promise<T>) => (details ? orNull(read()) : null);
      const [
        access,
        scopes,
        rules,
        brain,
        mail,
        skills,
        repos,
        merges,
        browser,
        groups,
        plugins,
        secrets,
        email,
        addresses,
      ] = await Promise.all([
        ofDetails(() => getAgentAccess(deps.db, p.userId, p.orgId, id)),
        ofDetails(() => agentScopesFor(deps.db, p.userId, p.orgId, id)),
        ofDetails(() => listApprovalRules(deps.db, p.userId, p.orgId, id)),
        orNull(getAgentBrain({ db: deps.db }, p.userId, p.orgId, id, "mine")),
        ofDetails(() => getAgentMail(deps.db, p.userId, p.orgId, id)),
        ofDetails(() => agentSkillList(deps.db, p.userId, p.orgId, id)),
        ofDetails(() => getAgentRepositories(deps.db, p.userId, p.orgId, id)),
        ofDetails(() => getAgentMergeRepositories(deps.db, p.userId, p.orgId, id)),
        ofDetails(() => getAgentBrowser(deps.db, hub, p.userId, p.orgId, id)),
        orNull(listAgentGroups(deps.db, p.userId, p.orgId)),
        ofDetails(() => listPlugins({ db: deps.db }, p.userId, p.orgId, id)),
        ofDetails(() => listAgentSecrets(deps.db, p.userId, p.orgId, id)),
        orNull(getAgentEmail(deps.db, p.userId, p.orgId, id)),
        agentEmails(deps.db, p.orgId, id),
      ]);
      const memory =
        args.memory && details
          ? page(
              await listContextItems(deps.db, p.userId, p.orgId, { agentId: id, limit: 500 }),
              args.cursor,
              args.limit,
              `memory:${id}`,
            )
          : null;
      return {
        id: a.id,
        name: a.name,
        handle: a.handle,
        role: fenced(a.role, 200),
        rights: agentRights(a, p.userId, viewer),
        owner: { user_id: a.ownerUserId, role_id: a.ownerRoleId ?? null },
        department: groups?.find((g) => g.agentIds.includes(a.id))?.name ?? null,
        model: a.model,
        credential_id: details ? a.credentialId : null,
        brain,
        approvals_level: a.approvalsLevel,
        approvals_level_follows_workspace: !a.approvalsLevelOwn,
        brakes: details ? autonomySettings(a.autonomyBrakes) : null,
        media_replies: a.mediaReplies,
        ...(seesCost
          ? { monthly_budget_usd: a.monthlyBudgetNanoUsd === null ? null : a.monthlyBudgetNanoUsd / 1e9 }
          : {}),
        audience: { mode: a.audienceMode, user_ids: a.audienceUserIds, role_ids: a.audienceRoleIds },
        editors: details ? editorsOf(a) : null,
        channels: d.channels,
        skills,
        learns_skills: a.learnsSkills,
        access: access && {
          all: access.all,
          builtins: access.builtins.map((s) => ({ scope: s.scope, state: s.state })),
          connectors: access.connectors.map((c) => ({
            connection_id: c.connectionId,
            label: c.label,
            state: c.state,
            level: connectionLevel(c),
            scopes: c.scopes.map((s) => ({ scope: s.scope, state: s.state })),
          })),
        },
        scopes,
        rules,
        repositories: repos,
        merge_repositories: merges,
        mailboxes: mail,
        email: email
          ? {
              address: email.address,
              state: email.state,
              writers: email.writers,
              writer_list: email.writerRules,
            }
          : listsAgentTo(a, p.userId, viewer)
            ? (addresses.get(a.id) ?? null)
            : null,
        browser,
        plugins,
        secrets: secrets?.map((s) => ({ name: s.name })) ?? null,
        instructions: details ? fenced(a.instructions, 50_000) : null,
        instructions_version: details ? instructionsVersion(a.instructions) : null,
        updated_at: a.updatedAt.toISOString(),
        ...(memory
          ? {
              memory: memory.slice.map((i) => ({
                id: i.id,
                kind: i.kind,
                pinned: i.pinned,
                archived: i.status === "archived",
                ...fenced(i.content, 2_000),
              })),
              next_cursor: memory.next_cursor,
            }
          : {}),
        url: `${base}/agents/${a.id}`,
      };
    },
  );

  tool(
    "create_agent",
    {
      scope: "manage",
      title: "Create an agent",
      description: `Creates an agent owned by ${p.personName}, private unless audience says else. A same-named one comes back as existing: true, unchanged.`,
      input: z
        .object({
          name: named(80),
          role: TEXT.optional(),
          instructions: text(50_000).optional(),
          handle: text(32).optional(),
          ...LOOK,
          ...SETTINGS,
          ...EXTRAS,
          idempotency_key: KEY,
        })
        .strict(),
      readOnly: false,
      destructive: false,
      idempotent: true,
      openWorld: false,
    },
    async (args) => {
      const [agents, viewer] = await Promise.all([
        listAgents(deps.db, p.userId, p.orgId),
        getMembership(deps.db, p.userId, p.orgId),
      ]);
      const keyed = await w.madeWith(args.idempotency_key, "agent");
      // A teammate's private agent of that name is not theirs to be given, nor to hear of: they make their own.
      const same =
        agents.find((a) => a.id === keyed) ??
        agents.find((a) => sameName(a.name, args.name) && listsAgentTo(a, p.userId, viewer));
      if (same) return agentOut(same, true);
      await w.allow();
      const wanted =
        args.handle?.trim().replace(/^@/, "").toLowerCase() ||
        handleFromName(args.name, args.role ?? "", args.instructions ?? "");
      const taken = await takenHandles(deps.db, p.orgId);
      const brain = args.brain !== undefined || args.brain_account !== undefined;
      // One transaction: a department or channel the person may not set makes no agent.
      const agent = await deps.db.transaction(async (raw) => {
        const db = raw as unknown as Database;
        const made = await createAgent(
          db,
          p.userId,
          p.orgId,
          {
            name: args.name,
            handle: taken.has(wanted) ? freeHandle(wanted, taken) : wanted,
            role: args.role,
            instructions: args.instructions,
            ...settingsOf(brain ? { ...args, model: undefined } : args),
            ...(args.media_replies !== undefined ? { mediaReplies: args.media_replies } : {}),
            ...(args.brakes ? { autonomyBrakes: brakesOf(args.brakes) } : {}),
            ...(args.email !== undefined ? { email: args.email } : {}),
            // Who talks to it is set with it: a second call would answer the wrong people for a moment.
            ...(namesAudience(args) ? { audience: audienceOf(args, null) } : {}),
            ...(args.editor_user_ids || args.editor_role_ids ? { editors: editorsIn(args, null) } : {}),
            ...(args.avatar_color || args.avatar_eyes || args.avatar_accessory
              ? {
                  appearance: {
                    color: args.avatar_color ?? AGENT_LOOK.colors[0],
                    eyes: args.avatar_eyes ?? AGENT_LOOK.eyes[0],
                    accessory: args.avatar_accessory ?? "none",
                  },
                }
              : {}),
          },
          NEW_AGENT_DEFAULTS,
          { pubsub: deps.pubsub },
        );
        // Asked alone, whether teammates may consult it keeps the audience a new agent starts with.
        if (args.consultable !== undefined && !namesAudience(args))
          await setAgentAudience(db, p.userId, p.orgId, made.id, audienceOf(args, made), undefined, { checked: true });
        if (args.department_id)
          await moveAgentToGroup({ db, pubsub: deps.pubsub }, p.userId, p.orgId, made.id, {
            groupId: args.department_id,
          });
        if (args.channel_ids)
          await setAgentChannels(
            db,
            p.userId,
            p.orgId,
            made.id,
            args.channel_ids.map((channelId) => ({ channelId })),
            { pubsub: deps.pubsub },
          );
        await setExtras(db, made.id, args);
        await setEmail(db, made.id, { ...args, email: undefined });
        return made;
      });
      if (brain) await publishAgentsChanged(deps.pubsub, p.orgId);
      // Born on the workspace's own computer: it lists its agents again.
      if (agent.machineId || brain) await publishMachineAgentsChanged(deps.pubsub, p.orgId);
      await w.made("agent", agent.id, agent.name, args.idempotency_key);
      return agentOut(agent, false);
    },
  );

  tool(
    "update_agent_instructions",
    {
      scope: "manage",
      title: "Replace an agent's instructions",
      description:
        "Replaces the instructions (system prompt) of an existing agentes.chat agent. Needs the permission to manage agents in this workspace. expected_version (read_agent's instructions_version) refuses when they changed since that read.",
      input: z.object({ agent: AGENT_REF, instructions: text(50_000), expected_version: text(64).optional() }).strict(),
      readOnly: false,
      destructive: true,
      idempotent: true,
      openWorld: false,
    },
    async (args) => {
      const agent = await w.agentByRef(args.agent);
      await w.allow();
      // Locked from the check to the write: an edit made in the app between them can't be overwritten.
      const updated = await deps.db.transaction(async (raw) => {
        const db = raw as unknown as Database;
        const [row] = await db
          .select({ instructions: schema.agents.instructions })
          .from(schema.agents)
          .where(and(eq(schema.agents.orgId, p.orgId), eq(schema.agents.id, agent.id)))
          .for("update");
        if (args.expected_version && row && instructionsVersion(row.instructions) !== args.expected_version)
          throw new AppToolError(
            "The instructions changed since they were read. Read them again with read_agent, merge the change into them and send the new instructions_version.",
          );
        return updateAgent(
          db,
          p.userId,
          p.orgId,
          agent.id,
          { instructions: args.instructions },
          { remember: false, pubsub: deps.pubsub },
        );
      });
      await updatedAudit(agent.id, ["instructions"]);
      return { ...agentOut(updated, true), instructions_version: instructionsVersion(updated.instructions) };
    },
  );

  const updatedAudit = (agentId: string, changed: string[]) =>
    recordAudit(deps.db, {
      orgId: p.orgId,
      actor: { type: "person", id: p.userId },
      action: "apps.updated",
      target: { type: "agent", id: agentId },
      details: { grantId: p.grantId, client: p.app.name, changed },
    });

  tool(
    "update_agent",
    {
      scope: "manage",
      title: "Change an agent's settings",
      description:
        "Changes an agent's settings as its page does; what is left out stays. Each part needs its card's permission, and one refused saves none. An audience that takes away others' mailboxes needs confirm: true.",
      input: z
        .object({
          agent: AGENT_REF,
          name: named(80).optional(),
          role: TEXT.optional(),
          handle: text(32, 2).optional(),
          ...LOOK,
          ...SETTINGS,
          ...EXTRAS,
          confirm: z.boolean().optional(),
        })
        .strict(),
      readOnly: false,
      destructive: false,
      idempotent: true,
      openWorld: false,
    },
    async (args) => {
      const agent = await w.agentByRef(args.agent);
      const fields = {
        ...(args.role !== undefined ? { role: args.role } : {}),
        ...(args.name ? { name: args.name } : {}),
        ...(args.handle ? { handle: args.handle.replace(/^@/, "").toLowerCase() } : {}),
        ...(args.media_replies !== undefined ? { mediaReplies: args.media_replies } : {}),
        ...(args.brakes ? { autonomyBrakes: brakesOf(args.brakes) } : {}),
        ...settingsOf(
          args.brain !== undefined || args.brain_account !== undefined ? { ...args, model: undefined } : args,
        ),
      };
      const look = args.avatar_color || args.avatar_eyes || args.avatar_accessory;
      const audience =
        args.audience || args.audience_user_ids || args.audience_role_ids || args.consultable !== undefined
          ? audienceOf(args, agent)
          : undefined;
      const editors = args.editor_user_ids || args.editor_role_ids ? editorsIn(args, agent) : undefined;
      const brain = args.brain !== undefined || args.brain_account !== undefined || args.brain_scope !== undefined;
      const skills = [...(args.skills_on ?? []), ...(args.skills_off ?? [])];
      const changed = [
        ...Object.keys(fields),
        ...(look ? ["look"] : []),
        ...(audience ? ["audience"] : []),
        ...(editors ? ["editors"] : []),
        ...(args.department_id !== undefined ? ["department"] : []),
        ...(args.channel_ids ? ["channels"] : []),
        ...(skills.length ? ["skills"] : []),
        ...(args.learns_skills !== undefined ? ["learns_skills"] : []),
        ...(brain ? ["brain"] : []),
        ...(Object.keys(emailOf(args)).length > 0 ? ["email"] : []),
      ];
      if (changed.length === 0) throw new ValidationError("Nothing to change: give one of the agent's settings.");
      // Letting more people talk to it takes away mailboxes others gave it: the app asks first, and so does this.
      const lost = audience ? await audienceMailLoss(deps.db, p.userId, p.orgId, agent.id, audience) : [];
      if (lost.length > 0 && args.confirm !== true)
        throw new ValidationError(
          `This audience takes away mailboxes others gave ${agent.name}: ${lost.map((m) => m.address).join(", ")}. update_agent needs confirm: true.`,
        );
      await w.allow();
      // Every part in one transaction, its own card's check each: one refused undoes the ones before it.
      const updated = await deps.db.transaction(async (raw) => {
        const db = raw as unknown as Database;
        const now = agent.appearance;
        let out: Agent = agent;
        if (Object.keys(fields).length || look || audience || editors)
          out = await editAgent({ db, pubsub: deps.pubsub }, p.userId, p.orgId, agent.id, {
            ...(Object.keys(fields).length > 0 ? { fields } : {}),
            ...(audience ? { audience, mailLossSeen: lost.map((m) => m.accountId) } : {}),
            ...(editors ? { editors } : {}),
            ...(look
              ? {
                  appearance: {
                    color: args.avatar_color ?? now?.color ?? AGENT_LOOK.colors[0],
                    eyes: args.avatar_eyes ?? now?.eyes ?? AGENT_LOOK.eyes[0],
                    accessory: args.avatar_accessory ?? now?.accessory ?? "none",
                  },
                }
              : {}),
          });
        if (args.department_id !== undefined)
          await moveAgentToGroup({ db, pubsub: deps.pubsub }, p.userId, p.orgId, agent.id, {
            groupId: args.department_id,
          });
        if (args.channel_ids)
          await setAgentChannels(
            db,
            p.userId,
            p.orgId,
            agent.id,
            args.channel_ids.map((channelId) => ({ channelId })),
            {
              pubsub: deps.pubsub,
            },
          );
        await setExtras(db, agent.id, args);
        await setEmail(db, agent.id, args);
        return out;
      });
      if (brain || args.email !== undefined) await publishAgentsChanged(deps.pubsub, p.orgId);
      if (updated.machineId || brain) await publishMachineAgentsChanged(deps.pubsub, p.orgId);
      await updatedAudit(agent.id, changed);
      return { ...agentOut(updated, true), changed };
    },
  );

  tool(
    "add_memory",
    {
      scope: "manage",
      title: "Add to an agent's memory",
      description: `Adds a fact or a preference to an agent's own memory, marked as sent through this app for ${p.personName} to review. Needs to be the agent's owner or to manage agents.`,
      input: z
        .object({
          agent: AGENT_REF,
          text: named(2_000),
          kind: z.enum(["fact", "preference"]).optional(),
          idempotency_key: KEY,
        })
        .strict(),
      readOnly: false,
      destructive: false,
      idempotent: true,
      openWorld: false,
    },
    async (args) => {
      const agent = await w.agentByRef(args.agent);
      const keyed = await w.madeWith(args.idempotency_key, "memory");
      if (keyed) return { id: keyed, existing: true, agent: { id: agent.id, name: agent.name } };
      await w.allow();
      const item = await addContextItemByPerson(
        deps.db,
        p.userId,
        p.orgId,
        { kind: args.kind ?? "fact", content: args.text, agentId: agent.id, viaApp: true },
        deps.judge,
      );
      await w.made("memory", item.id, agent.name, args.idempotency_key);
      return { id: item.id, existing: false, agent: { id: agent.id, name: agent.name } };
    },
  );

  tool(
    "agent_lifecycle",
    {
      scope: "manage",
      title: "Archive, delete and run agents",
      description:
        "Agents' lifecycle, setup, runs, proposals, teams, departments and memory. delete: agent, confirm_name; duplicate: agent, name; copy_setup: agents, brain; setup_step: agent, step; *_run: run_id; *_proposal, *_team: message_id; use_team_template: template_id; department_*: name or department_id (+ into to merge); reports_to: agent, reports_to; memory_*: item_id; notebook: agent, page, text; others: agent. archive, department_delete/merge, memory_delete and undo_team need confirm: true.",
      input: z
        .object({
          action: z.enum(LIFECYCLE),
          agent: AGENT_REF.optional(),
          agents: list(AGENT_REF, 200).optional(),
          run_id: ID.optional(),
          reason: text(500).optional(),
          message_id: ID.optional(),
          test: z.boolean().optional(),
          template_id: z.enum(TEAM_TEMPLATES).optional(),
          step: z.enum(STEPS as [string, ...string[]]).optional(),
          department_id: ID.optional(),
          into: ID.optional(),
          name: named(80).optional(),
          reports_to: AGENT_REF.nullable().optional(),
          item_id: ID.optional(),
          text: text(NOTEBOOK_MAX).optional(),
          page: z.enum(["shared", "mine"]).optional(),
          brain: z.enum(BRAIN_KINDS as [string, ...string[]]).optional(),
          model: text(80).nullable().optional(),
          credential_id: ID.nullable().optional(),
          machine_id: ID.nullable().optional(),
          account_id: ID.nullable().optional(),
          confirm: z.boolean().optional(),
          confirm_name: text(200).optional(),
          idempotency_key: KEY,
        })
        .strict(),
      readOnly: false,
      destructive: true,
      idempotent: false,
      openWorld: false,
    },
    async (args) => {
      const a = args.action;
      const agentOf = async () => w.agentByRef(need(a, "agent", args.agent));
      const confirmed = () => {
        if (args.confirm !== true) throw new ValidationError(`${a} needs confirm: true.`);
      };
      const keyed = ["create_from_proposal", "use_team_template", "create_team", "department_create", "duplicate"];
      if (keyed.includes(a) && !args.idempotency_key) throw new ValidationError(`${a} needs idempotency_key.`);
      const teamDeps = { ...ev, gateway: deps.context?.gateway };
      const done = (id: string | null, out: Record<string, unknown>): Done => ({
        target: { type: "agent", id },
        result: id ? { id, ...out } : out,
      });
      return w.once(`agent.${a}`, args.idempotency_key, async () => {
        await w.allow();
        switch (a) {
          case "archive": {
            const agent = await agentOf();
            confirmed();
            await archiveAgent(deps.db, p.userId, p.orgId, agent.id, deps.pubsub);
            await publishMachineAgentsChanged(deps.pubsub, p.orgId);
            return done(agent.id, { archived: agent.id });
          }
          case "unarchive": {
            const agent = await agentOf();
            await unarchiveAgent(deps.db, p.userId, p.orgId, agent.id, { pubsub: deps.pubsub });
            await publishMachineAgentsChanged(deps.pubsub, p.orgId);
            return done(agent.id, { unarchived: agent.id });
          }
          case "delete": {
            const agent = await agentOf();
            if (!args.confirm_name || !matchesName(args.confirm_name, agent.name))
              throw new ValidationError(
                `Deleting ${agent.name} for good takes its conversations' replies, memory and routines with it. delete needs confirm_name with its name.`,
              );
            const cards = services(deps).cards;
            await deleteAgent(
              { db: deps.db, pubsub: deps.pubsub, hub: cards.hub ?? null, mail: cards.mail },
              p.userId,
              p.orgId,
              agent.id,
            );
            return done(agent.id, { deleted: agent.id });
          }
          case "duplicate": {
            const from = await agentOf();
            const { agent: made, left } = await duplicateAgent(ev, p.userId, p.orgId, from.id, {
              name: need(a, "name", args.name),
            });
            if (made.machineId) await publishMachineAgentsChanged(deps.pubsub, p.orgId);
            return done(made.id, { agent: agentOut(made, false), left });
          }
          case "copy_setup": {
            const ids = await Promise.all(need(a, "agents", args.agents).map(async (r) => (await w.agentByRef(r)).id));
            const results = await applyAgentSetup({ db: deps.db, pubsub: deps.pubsub }, p.userId, p.orgId, {
              setup: {
                brain: need(a, "brain", args.brain),
                model: args.model ?? null,
                ...(args.credential_id !== undefined ? { key: args.credential_id } : {}),
                ...(args.machine_id !== undefined ? { machineId: args.machine_id } : {}),
                ...(args.account_id !== undefined ? { account: args.account_id } : {}),
              } as never,
              agentIds: ids,
            });
            if (results.some((r) => r.status === "applied")) {
              await publishMachineAgentsChanged(deps.pubsub, p.orgId);
              await publishAgentsChanged(deps.pubsub, p.orgId);
            }
            return done(null, { results });
          }
          case "cancel_usage_queue": {
            const agent = await agentOf();
            return done(agent.id, await cancelUsageQueue(ev, p.userId, p.orgId, agent.id));
          }
          case "retry_usage_queue": {
            const agent = await agentOf();
            const resumed = await resumePlanWaits(ev, p.userId, p.orgId, agent.id, Date.now(), { limitsOnly: true });
            return done(agent.id, { resumed });
          }
          case "setup_step":
          case "close_setup": {
            const agent = await agentOf();
            if (a === "setup_step")
              await confirmSetupStep(deps.db, p.userId, p.orgId, agent.id, need(a, "step", args.step) as never);
            else await closeSetup(deps.db, p.userId, p.orgId, agent.id);
            await publishAgentsChanged(deps.pubsub, p.orgId);
            return done(agent.id, { agent: agent.id, [a]: true });
          }
          case "stop_run": {
            const runId = need(a, "run_id", args.run_id);
            const r = await cancelRun(ev, p.userId, p.orgId, runId, args.reason ? { reason: args.reason } : {});
            return done(runId, { run_id: r.id, status: "canceled", previous_status: r.previousStatus });
          }
          case "continue_run": {
            const runId = need(a, "run_id", args.run_id);
            const r = await continueRun(ev, p.userId, p.orgId, runId);
            deps.wakeWorkers?.();
            return done(runId, { run_id: r.runId });
          }
          case "create_from_proposal": {
            const id = need(a, "message_id", args.message_id);
            const made = await createProposedAgent(teamDeps, p.userId, p.orgId, id, { test: args.test === true });
            if (made.agent.machineId) await publishMachineAgentsChanged(deps.pubsub, p.orgId);
            return done(made.agent.id, { agent: agentOut(made.agent, false), ai: made.ai });
          }
          case "deny_proposal": {
            const id = need(a, "message_id", args.message_id);
            await denyAgentProposal(ev, p.userId, p.orgId, id);
            return done(id, { denied: id });
          }
          case "use_team_template": {
            const t = need(a, "template_id", args.template_id);
            const out = await useTeamTemplate({ ...teamDeps, context: deps.context }, p.userId, p.orgId, t);
            return done(out.messageId, out);
          }
          case "create_team":
          case "deny_team":
          case "undo_team": {
            const id = need(a, "message_id", args.message_id);
            if (a === "undo_team") confirmed();
            const run = a === "create_team" ? createTeam : a === "deny_team" ? denyTeam : undoTeam;
            const out: { card: { state: string }; noAi?: string[] } = await run(teamDeps, p.userId, p.orgId, id);
            return done(id, { state: out.card.state, ...(out.noAi ? { no_ai: out.noAi } : {}) });
          }
          case "department_create": {
            const ids = await Promise.all((args.agents ?? []).map(async (r) => (await w.agentByRef(r)).id));
            const groups = await createAgentGroup(ev, p.userId, p.orgId, {
              name: need(a, "name", args.name),
              agentIds: ids,
            });
            return done(null, { departments: groups.map(groupOut) });
          }
          case "department_rename":
          case "department_delete": {
            const id = need(a, "department_id", args.department_id);
            if (a === "department_delete") confirmed();
            const groups =
              a === "department_rename"
                ? await updateAgentGroup(ev, p.userId, p.orgId, id, { name: need(a, "name", args.name) })
                : await deleteAgentGroup(ev, p.userId, p.orgId, id);
            return done(id, { departments: groups.map(groupOut) });
          }
          case "department_merge": {
            const id = need(a, "department_id", args.department_id);
            const into = need(a, "into", args.into);
            confirmed();
            const groups = await mergeAgentGroups(ev, p.userId, p.orgId, id, into);
            return done(into, { departments: groups.map(groupOut) });
          }
          case "reports_to": {
            const agent = await agentOf();
            if (args.reports_to === undefined) throw new ValidationError("reports_to needs reports_to.");
            const boss = args.reports_to === null ? null : (await w.agentByRef(args.reports_to)).id;
            await setReportsTo(ev, p.userId, p.orgId, [{ agentId: agent.id, reportsToAgentId: boss }]);
            return done(agent.id, { agent: agent.id, reports_to: boss });
          }
          case "memory_edit":
          case "memory_pin":
          case "memory_unpin":
          case "memory_archive": {
            const id = need(a, "item_id", args.item_id);
            const row = await editContextItem(deps.db, p.userId, p.orgId, id, {
              ...(a === "memory_edit" ? { content: need(a, "text", args.text) } : {}),
              ...(a === "memory_pin" || a === "memory_unpin" ? { pinned: a === "memory_pin" } : {}),
              ...(a === "memory_archive" ? { archived: true } : {}),
            });
            await announceMessageMemories(ev, p.orgId, row).catch(() => {});
            return done(id, { id, pinned: row.pinned, archived: row.status === "archived" });
          }
          case "memory_delete": {
            const id = need(a, "item_id", args.item_id);
            confirmed();
            await deleteContextItem(deps.db, p.userId, p.orgId, id);
            return done(id, { deleted: id });
          }
          case "notebook": {
            const agent = await agentOf();
            const view = await editAgentNotebook(
              deps.db,
              p.userId,
              p.orgId,
              agent.id,
              need(a, "page", args.page),
              need(a, "text", args.text),
            );
            return done(agent.id, { agent: agent.id, page: args.page, updated_at: view.updatedAt ?? null });
          }
        }
      });
    },
  );

  tool(
    "agent_access",
    {
      scope: "manage",
      title: "Set what an agent may use",
      description:
        "What an agent may use; every action takes agent. level: connection_id, level (none, read, read_write), as its page's picker. connections replaces its grants (all, connection_ids, scopes, allow_tools, deny_tools) and its owner may only narrow them. remove_connection: connection_id; *repositories: repos; mailbox: account_id, level; browser_sites: domains; browser_profile: profile_id; own_mcp: on or servers; computer_target: machine_id; plugin_install: plugin; plugin_remove: plugin_id; remove_secret: secret_name.",
      input: z
        .object({
          action: z.enum(ACCESS),
          agent: AGENT_REF,
          all: z.boolean().optional(),
          connection_ids: IDS.optional(),
          scopes: list(GRANT, 500).optional(),
          allow_tools: list(TOOL, 500).optional(),
          deny_tools: list(TOOL, 500).optional(),
          connection_id: ID.optional(),
          repos: list(text(220), 200).optional(),
          account_id: ID.optional(),
          level: z.enum(["none", "read", "read_write"]).optional(),
          can_delete: z.boolean().optional(),
          mail_policy: z
            .object({
              folders: list(text(300), 50).optional(),
              senders: list(text(320), 200).optional(),
              window_days: int(1, 3650).nullable().optional(),
              recipients: list(text(320), 200).optional(),
              daily_send_cap: int(0, 1000).optional(),
              send_without_asking: z.boolean().optional(),
              from: text(320).nullable().optional(),
            })
            .optional(),
          domains: list(text(253), 200).nullable().optional(),
          profile_id: ID.nullable().optional(),
          on: z.boolean().optional(),
          servers: z
            .array(
              z.object({
                name: text(64, 1),
                keys: list(text(64, 1), 10).optional(),
                hidden: list(text(128, 1), 200).optional(),
              }),
            )
            .max(40)
            .optional(),
          machine_id: ID.nullable().optional(),
          plugin: z.enum(PLUGIN_IDS).optional(),
          values: z.record(z.string(), text(16_384)).optional(),
          phone: text(32).optional(),
          plugin_id: ID.optional(),
          secret_name: text(64).optional(),
          idempotency_key: KEY,
        })
        .strict(),
      readOnly: false,
      destructive: true,
      idempotent: true,
      openWorld: false,
    },
    async (args) => {
      const a = args.action;
      const agent = await w.agentByRef(args.agent);
      if (a === "plugin_install" && !args.idempotency_key) throw new ValidationError(`${a} needs idempotency_key.`);
      const hub = deps.services?.cards.hub ?? undefined;
      return w.once(`agent.${a}`, args.idempotency_key, async () => {
        await w.allow();
        const out = await (async (): Promise<unknown> => {
          switch (a) {
            case "level": {
              const connectionId = need(a, "connection_id", args.connection_id);
              const level = need(a, "level", args.level);
              const tree = await setConnectionLevel(
                deps.db,
                p.userId,
                p.orgId,
                agent.id,
                connectionId,
                level === "read_write" ? "write" : level,
              );
              await wakeConnectCards(deps, p.orgId, agent.id);
              await publishMachineAgentsChanged(deps.pubsub, p.orgId);
              const c = tree.connectors.find((x) => x.connectionId === connectionId);
              return { connection_id: connectionId, level: c ? connectionLevel(c) : "none" };
            }
            case "connections": {
              const tree = await setAgentAccess(deps.db, p.userId, p.orgId, agent.id, {
                all: args.all ?? false,
                connectors: Object.fromEntries((args.connection_ids ?? []).map((id) => [id, true])),
                scopes: (args.scopes ?? []).map((g) => ({ connectionId: g.connection_id, scope: g.scope })),
                tools: {
                  allow: (args.allow_tools ?? []).map((t) => ({ connectionId: t.connection_id, name: t.name })),
                  deny: (args.deny_tools ?? []).map((t) => ({ connectionId: t.connection_id, name: t.name })),
                },
              });
              await wakeConnectCards(deps, p.orgId, agent.id);
              await publishMachineAgentsChanged(deps.pubsub, p.orgId);
              return {
                all: tree.all,
                connectors: tree.connectors.map((c) => ({ connection_id: c.connectionId, state: c.state })),
              };
            }
            case "remove_connection": {
              await takeConnectionOffAgent(
                deps.db,
                p.userId,
                p.orgId,
                need(a, "connection_id", args.connection_id),
                agent.id,
              );
              return { removed: args.connection_id };
            }
            case "repositories":
              return {
                repositories: await setAgentRepositories(
                  deps.db,
                  p.userId,
                  p.orgId,
                  agent.id,
                  need(a, "repos", args.repos),
                ),
              };
            case "merge_repositories":
              return {
                repositories: await setAgentMergeRepositories(
                  deps.db,
                  p.userId,
                  p.orgId,
                  agent.id,
                  need(a, "repos", args.repos),
                ),
              };
            case "mailbox": {
              const accountId = need(a, "account_id", args.account_id);
              const now = (await getAgentMail(deps.db, p.userId, p.orgId, agent.id)).find(
                (m) => m.accountId === accountId,
              );
              const was = now?.policy;
              const m = args.mail_policy ?? {};
              return setAgentMail(deps.db, p.userId, p.orgId, agent.id, accountId, {
                level: need(a, "level", args.level),
                canDelete: args.can_delete ?? now?.canDelete ?? false,
                policy: {
                  folders: m.folders ?? was?.folders ?? [],
                  senders: m.senders ?? was?.senders ?? [],
                  windowDays: m.window_days !== undefined ? m.window_days : (was?.windowDays ?? null),
                  allowedRecipients: m.recipients ?? was?.allowedRecipients ?? [],
                  dailySendCap: m.daily_send_cap ?? was?.dailySendCap ?? 0,
                  sendWithoutAsking: m.send_without_asking ?? was?.sendWithoutAsking ?? false,
                  fromAddress: m.from !== undefined ? m.from : (was?.fromAddress ?? null),
                },
              });
            }
            case "browser_sites":
              if (args.domains === undefined) throw new ValidationError("browser_sites needs domains.");
              return setAgentBrowserDomains(deps.db, hub, p.userId, p.orgId, agent.id, args.domains);
            case "browser_profile":
              if (args.profile_id === undefined) throw new ValidationError("browser_profile needs profile_id.");
              await setAgentBrowserProfile(deps.db, p.userId, p.orgId, agent.id, args.profile_id);
              return { profile_id: args.profile_id };
            case "own_mcp":
              return setAgentOwnMcp(
                deps.db,
                p.userId,
                p.orgId,
                agent.id,
                args.servers ? { servers: args.servers } : { on: need(a, "on or servers", args.on) },
              );
            case "computer_target":
              if (args.machine_id === undefined) throw new ValidationError("computer_target needs machine_id.");
              return setAgentComputerTarget(ev, p.userId, p.orgId, agent.id, args.machine_id);
            case "plugin_install": {
              const r = await deps.rateLimiter.consume(`plugin-install:${p.userId}`, { limit: 20, windowMs: 600_000 });
              if (!r.allowed) throw new ValidationError("Too many installs. Try again in a few minutes.");
              const view = await installPlugin(services(deps).plugins, p.userId, p.orgId, {
                plugin: need(a, "plugin", args.plugin),
                agentId: agent.id,
                values: args.values,
                phone: args.phone,
              });
              return { plugin: view };
            }
            case "plugin_remove":
              await removePlugin(services(deps).plugins, p.userId, p.orgId, need(a, "plugin_id", args.plugin_id));
              return { removed: args.plugin_id };
            case "remove_secret": {
              const sandbox = services(deps).sandbox;
              if (!sandbox) throw new NotFoundError("Agent computers are not available on this server");
              await removeAgentSecret(
                sandbox,
                p.userId,
                p.orgId,
                agent.id,
                need(a, "secret_name", args.secret_name),
                args.machine_id ?? null,
              );
              return { removed: args.secret_name };
            }
          }
        })();
        return {
          target: { type: "agent", id: agent.id },
          result: { id: agent.id, agent: agent.id, action: a, result: out },
        };
      });
    },
  );
}

type Settings = {
  model?: string;
  credential_id?: string | null;
  owner_user_id?: string | null;
  owner_role_id?: string | null;
  approvals_level?: "always" | "risky" | "never" | "workspace";
  monthly_budget_usd?: number | null;
};

/** The fields `createAgent` and `updateAgent` take, from the tool's names. */
const settingsOf = (s: Settings) => ({
  ...(s.model !== undefined ? { model: s.model } : {}),
  ...(s.credential_id !== undefined ? { credentialId: s.credential_id } : {}),
  ...(s.owner_user_id !== undefined ? { ownerUserId: s.owner_user_id } : {}),
  ...(s.owner_role_id !== undefined ? { ownerRoleId: s.owner_role_id } : {}),
  ...(s.approvals_level ? { approvalsLevel: s.approvals_level === "workspace" ? null : s.approvals_level } : {}),
  ...(s.monthly_budget_usd !== undefined
    ? { monthlyBudgetNanoUsd: s.monthly_budget_usd === null ? null : usdToNanoUsd(s.monthly_budget_usd) }
    : {}),
});

type EmailArgs = { email?: boolean; email_writers?: AgentEmailWriters; email_writer_list?: string[] };
const emailOf = (s: EmailArgs): AgentEmailInput => ({
  ...(s.email !== undefined ? { enabled: s.email } : {}),
  ...(s.email_writers !== undefined ? { writers: s.email_writers } : {}),
  ...(s.email_writer_list !== undefined ? { writerRules: s.email_writer_list } : {}),
});

/** What strangers wrote (names, subjects, texts, file names) is only ever inside `untrusted_text`. */
const emailLineOut = ({ id, at, lastIsOurs, files, state, reason, ...t }: AgentEmailThread) => ({
  id,
  at,
  last_is_ours: lastIsOurs,
  files,
  state,
  reason,
  untrusted_text: cleanUntrusted(
    [`With: ${t.name ? `${t.name} <${t.address}>` : t.address}`, `Subject: ${t.subject}`, t.snippet].join("\n"),
    1_000,
  ).text,
});
/** One page of a conversation: its newest emails, as many as the answer's size holds; `next_cursor`: the ones before. */
function emailThreadOut(
  { id, subject, items }: Awaited<ReturnType<typeof readAgentEmailThread>>,
  cursor: string | undefined,
  limit: number | undefined,
) {
  const key = `email:${id}`;
  const newest = [...items].reverse();
  const asked = page(newest, cursor, limit, key).slice.map((i) => emailOut(i, subject));
  // The newest one always fits: an email is cut shorter than the budget.
  let fit = 0;
  for (let left = CONVERSATION_BUDGET; fit < asked.length; fit++) {
    left -= asked[fit]?.untrusted_text.length ?? 0;
    if (left < 0) break;
  }
  const { next_cursor } = page(newest, cursor, fit || limit, key);
  return { email_thread: { id, items: asked.slice(0, fit).reverse() }, next_cursor };
}
function emailOut(i: AgentEmailItem, subject: string) {
  const { text, truncated } = cleanUntrusted(
    [
      `From: ${i.fromName ? `${i.fromName} <${i.fromAddress}>` : i.fromAddress}`,
      `To: ${i.to.join(", ")}`,
      ...(i.cc.length ? [`Cc: ${i.cc.join(", ")}`] : []),
      `Subject: ${subject}`,
      ...i.attachments.map((f) => `Attachment: ${f.name} (${f.size} bytes)`),
      "",
      i.text ?? "(held: not shown)",
    ].join("\n"),
    20_000,
  );
  return {
    id: i.id,
    direction: i.direction,
    at: i.at,
    state: i.state,
    reason: i.reason,
    sent_by: i.sentBy === null || i.sentBy === "itself" ? i.sentBy : i.sentBy.userId,
    untrusted_text: text,
    truncated,
  };
}

/** A new agent's call says who talks to it: a mode, or someone by id (an empty list names nobody). */
const namesAudience = (s: { audience?: string; audience_user_ids?: string[]; audience_role_ids?: string[] }) =>
  Boolean(s.audience || s.audience_user_ids?.length || s.audience_role_ids?.length);

const audienceOf = (
  s: {
    audience?: "everyone" | "people" | "owner";
    audience_user_ids?: string[];
    audience_role_ids?: string[];
    consultable?: boolean;
  },
  agent: Pick<Agent, "audienceMode" | "audienceUserIds" | "audienceRoleIds"> | null,
) => ({
  mode: s.audience ?? agent?.audienceMode ?? ("people" as const),
  userIds: s.audience_user_ids ?? agent?.audienceUserIds ?? [],
  roleIds: s.audience_role_ids ?? agent?.audienceRoleIds ?? [],
  ...(s.consultable !== undefined ? { consultable: s.consultable } : {}),
});

const editorsIn = (
  s: { editor_user_ids?: string[]; editor_role_ids?: string[] },
  agent: Pick<Agent, "editorUserIds" | "editorRoleIds"> | null,
) => ({
  userIds: s.editor_user_ids ?? agent?.editorUserIds ?? [],
  roleIds: s.editor_role_ids ?? agent?.editorRoleIds ?? [],
});

const brakesOf = (b: {
  costly?: "ask" | "go";
  max_unrequested?: number;
  max_prs_per_hour?: number;
  call_agents?: "all" | "some" | "none";
  call_agent_ids?: string[];
  project?: string;
  other_projects?: boolean;
  call_people?: boolean;
}) => ({
  ...(b.costly ? { costly: b.costly } : {}),
  ...(b.max_unrequested !== undefined ? { maxUnrequested: b.max_unrequested } : {}),
  ...(b.max_prs_per_hour !== undefined ? { maxPrsPerHour: b.max_prs_per_hour } : {}),
  ...(b.call_agents ? { callAgents: b.call_agents } : {}),
  ...(b.call_agent_ids ? { callAgentIds: b.call_agent_ids } : {}),
  ...(b.project !== undefined ? { project: b.project } : {}),
  ...(b.other_projects !== undefined ? { otherProjects: b.other_projects } : {}),
  ...(b.call_people !== undefined ? { callPeople: b.call_people } : {}),
});

const groupOut = (g: { id: string; name: string; agentIds: string[] }) => ({
  id: g.id,
  name: g.name,
  agent_ids: g.agentIds,
});
