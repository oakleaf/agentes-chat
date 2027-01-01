import type { KeyWrapper, PubSub } from "@agenteschat/adapters";
import { and, asc, type Database, eq, inArray, isNull, schema } from "@agenteschat/db";
import { AUTO_MODEL, customModelId, isAutoModel, parseCustomModel } from "@agenteschat/providers";
import { editAgent } from "../agents";
import { decideApproval } from "../approvals";
import { type AgentBrainView, type AiComputer, getAgentBrain, listAiAccounts, setAgentBrain } from "../brain-settings";
import { connectionAgents } from "../connectors/personal";
import type { MemoryJudging } from "../context/items";
import {
  type CredentialSummary,
  checkCredential,
  defaultCredentialId,
  listCredentials,
  makeDefaultCredential,
  modelInfoFor,
} from "../credentials";
import { ConflictError, ForbiddenError, NotFoundError } from "../errors";
import { publishAgentsChanged } from "../events";
import type { ModelGateway } from "../gateway";
import {
  type AccountLoginStatus,
  type AccountLoginView,
  accountLoginStatus,
  beginAccountLogin,
  cancelAccountLogin,
  type MachineAccountHubDeps,
  sendAccountLoginCode,
} from "../machine-accounts";
import { mayBeHome, publishMachineAgentsChanged } from "../machines";
import { can, getMembership, requireChangePermission } from "../organizations";
import { enqueue } from "../outbox";
import { isRightHand } from "../right-hand";
import { surfaceOn } from "./config";
import { SURFACE_ANSWER_JOB, tellSurfaceConnected } from "./deliveries";
import { addViewSignIn, endSurfaceView, type SurfaceViewSession, viewGone } from "./views";

/**
 * What the `connect_ai`, `connect` and `approval` pages of the outside chat (ADR 0187 §12) do, each as the linked person
 * by the app's own rules: a plan signed in on the workspace's computer, an approval decided. A key, an app's sign-in
 * and a database are written by the server's routes, which hold what the app's own routes use for them, and end with
 * `finishConnectView`. Apart from `views.ts`, which loads none of the computers' code.
 */

const notAllowed = () => new ForbiddenError("This page takes no such answer", "view.not_allowed");

/**
 * Ends the page's session and says in the chat what it connected, then answers the message a no-AI card kept when
 * the page was that card's (`answers`). `view.gone` when it had ended already: a page connects once. `settle` puts the
 * agents on what was connected, in the page's ending transaction (`db`): two pages of one link never both do, a
 * refused step leaves the page open to say why, and the card's answer runs on what the agent thinks with now.
 * `connectionId`: the app connected, whose line says when no agent can use it yet.
 */
export async function finishConnectView(
  deps: { db: Database; pubsub?: PubSub },
  secret: string,
  session: SurfaceViewSession,
  name: string,
  settle?: (db: Database) => Promise<unknown>,
  connectionId?: string,
): Promise<void> {
  await deps.db.transaction(async (tx) => {
    if (!(await endSurfaceView(tx, secret))) throw viewGone();
    await settle?.(tx);
  });
  // Published once committed: a client told sooner could read the agents as they were.
  if (settle) await agentsChanged(deps.pubsub, session.orgId);
  const link = { id: session.linkId, userId: session.userId };
  const nobody =
    !!connectionId && !(await connectionAgents(deps.db, session.orgId, [connectionId])).get(connectionId)?.length;
  await tellSurfaceConnected(deps, session.orgId, link, name, nobody);
  if (session.kind === "connect_ai" && session.answers)
    await enqueue(deps.db, {
      orgId: session.orgId,
      kind: SURFACE_ANSWER_JOB,
      payload: { linkId: session.linkId, userId: session.userId, cardId: session.answers },
      maxAttempts: 1,
    });
}

/**
 * The computer a plan signs in on: the first offered agent's, else the first of the workspace's computers the person
 * may use (a connected one only if they paired it). Null when there is none.
 */
export async function signInMachine(
  db: Database,
  session: Pick<SurfaceViewSession, "orgId" | "userId" | "ai">,
): Promise<string | null> {
  const agentIds = session.ai?.agentIds ?? [];
  if (agentIds.length > 0) {
    const rows = await db
      .select({ id: schema.agents.id, machineId: schema.agents.machineId })
      .from(schema.agents)
      .where(and(eq(schema.agents.orgId, session.orgId), inArray(schema.agents.id, agentIds)));
    const first = agentIds.map((id) => rows.find((r) => r.id === id)?.machineId).find(Boolean);
    if (first) return first;
  }
  const machines = await db
    .select({ id: schema.machines.id, kind: schema.machines.kind, pairedBy: schema.machines.pairedByUserId })
    .from(schema.machines)
    .where(and(eq(schema.machines.orgId, session.orgId), isNull(schema.machines.deletedAt)))
    .orderBy(asc(schema.machines.createdAt));
  return machines.find((m) => mayBeHome(m) && (m.kind !== "connected" || m.pairedBy === session.userId))?.id ?? null;
}

/**
 * The computer a plan signs in on, as the app's "Contas de IA" lists it (`listAiAccounts`): what can think there and
 * why not, so the page's picker reads as the app's. Null when there is none.
 */
export async function signInComputer(
  db: Database,
  session: SurfaceViewSession,
): Promise<Pick<AiComputer, "machineId" | "name" | "os" | "online" | "keys" | "canAdd" | "brains" | "off"> | null> {
  const machineId = await signInMachine(db, session);
  if (!machineId) return null;
  const { computers } = await listAiAccounts({ db }, session.userId, session.orgId);
  const row = computers.find((c) => c.machineId === machineId);
  if (!row) return null;
  const { machineId: id, name, os, online, keys, canAdd, brains, off } = row;
  return { machineId: id, name, os, online, keys, canAdd, brains, off };
}

/**
 * Begins a plan's sign-in on the computer, as `POST …/account-logins` would for the person: the account is theirs,
 * any plan the app signs in (`provider`: a coding plan's or Cursor's key, Gemini Enterprise), never another account's
 * sign-in again. The page keeps reading and answering that sign-in alone.
 */
export async function beginViewSignIn(
  deps: MachineAccountHubDeps,
  secret: string,
  session: SurfaceViewSession,
  input: { kind: unknown; provider?: string },
): Promise<AccountLoginView> {
  if (session.kind !== "connect_ai") throw notAllowed();
  const machineId = await signInMachine(deps.db, session);
  if (!machineId) throw new ConflictError("No computer here can sign in to a plan yet", "view.no_computer");
  const { userId, orgId } = session;
  const login = await beginAccountLogin(
    deps,
    userId,
    orgId,
    machineId,
    input.kind,
    undefined,
    undefined,
    input.provider,
  );
  await addViewSignIn(deps.db, secret, { machineId, loginId: login.loginId });
  return login;
}

/** One of the page's sign-ins, by its id; absent, the last one begun. */
const signInOf = (session: SurfaceViewSession, loginId?: string) => {
  const signIns = session.kind === "connect_ai" ? (session.signIns ?? []) : [];
  const signIn = loginId ? signIns.find((s) => s.loginId === loginId) : signIns.at(-1);
  if (!signIn) throw notAllowed();
  return signIn;
};

/** Gives up on one of the page's sign-ins (Back, another plan picked): the computer stops it. */
export async function cancelViewSignIn(deps: MachineAccountHubDeps, session: SurfaceViewSession, loginId?: string) {
  const { machineId, loginId: id } = signInOf(session, loginId);
  await cancelAccountLogin(deps, session.userId, session.orgId, machineId, id);
}

/** Claude's code, sealed in the browser to the computer's key, for one of the page's sign-ins. */
export async function viewSignInCode(
  deps: MachineAccountHubDeps,
  session: SurfaceViewSession,
  box: unknown,
  loginId?: string,
) {
  const { machineId, loginId: id } = signInOf(session, loginId);
  await sendAccountLoginCode(deps, session.userId, session.orgId, machineId, id, box);
}

export interface ViewSignInStatus extends AccountLoginStatus {
  /** Once `done`: the offered agents that think with it now, and those it couldn't be given to, by id. */
  moved?: string[];
  notMoved?: string[];
}

/**
 * Where the page's sign-in is. Once done, the offered agents think with the new account (each as `PUT …/brain` would,
 * the person's own rights), the page closes and the chat says so.
 */
export async function viewSignInStatus(
  deps: MachineAccountHubDeps,
  secret: string,
  session: SurfaceViewSession,
  loginId?: string,
): Promise<ViewSignInStatus> {
  const { machineId, loginId: id } = signInOf(session, loginId);
  const status = await accountLoginStatus(deps, session.userId, session.orgId, machineId, id);
  const account = status.state === "done" ? status.account : undefined;
  if (!account) return status;
  const moved: string[] = [];
  const notMoved: string[] = [];
  for (const agentId of session.ai?.agentIds ?? []) {
    const input = { scope: "mine", brain: account.kind, account: account.id };
    await setAgentBrain(deps, session.userId, session.orgId, agentId, input).then(
      () => moved.push(agentId),
      () => notMoved.push(agentId),
    );
  }
  if (moved.length > 0) await agentsChanged(deps.pubsub, session.orgId);
  await finishConnectView(deps, secret, session, account.label);
  return { ...status, moved, notMoved };
}

type KeyDeps = { db: Database; pubsub?: PubSub };
/** In a savepoint of `db`: a refused step leaves nothing half done in the page's transaction. */
const inSavepoint = <T>(db: Database, step: (sp: Database) => Promise<T>) => db.transaction(step);
type HeldKey = Pick<CredentialSummary, "id" | "provider" | "label" | "endpoint">;

/** A saved key can think: a provider's once saved, an endpoint's once one of its models answered a test (ADR 0146). */
export const keyThinks = (key: HeldKey) =>
  key.provider !== "custom" || (key.endpoint?.models ?? []).some((m) => m.check === "ok" || m.check === "no_tools");

/**
 * The agent's model on this key, as the app's `modelOnKey` (packages/client/src/lib/providers.ts): kept while the key
 * runs it, Automático for a catalog key, an endpoint's chosen model where the new endpoint offers it too, else
 * Automático, which `updateAgent` sets to one of the endpoint's own.
 */
async function modelOnKey(db: Database, orgId: string, model: string, key: HeldKey) {
  const custom = parseCustomModel(model);
  const runs = isAutoModel(model)
    ? key.provider !== "custom"
    : custom
      ? custom.credentialId === key.id
      : key.provider !== "custom" && (await modelInfoFor(db, model, orgId))?.provider === key.provider;
  if (runs) return {};
  if (custom && key.endpoint?.models.some((m) => m.id === custom.model))
    return { model: customModelId(key.id, custom.model) };
  return { model: AUTO_MODEL };
}

/**
 * One agent onto a workspace key, as the app's `agentOnKey` and `rightHandOnKey` do, each step by the person's own
 * rights: the team's right hand gets it as the workspace's AI and the person's own DM goes back to that AI; any other
 * agent gets the model brain, the key and a model the key runs.
 */
async function agentOnViewKey(deps: { db: Database }, userId: string, orgId: string, agentId: string, key: HeldKey) {
  const { agents } = schema;
  const [agent] = await deps.db
    .select({ builtin: agents.builtin, brain: agents.brain, model: agents.model })
    .from(agents)
    .where(and(eq(agents.orgId, orgId), eq(agents.id, agentId), isNull(agents.deletedAt)));
  if (!agent) throw notAllowed();
  const hand = isRightHand(agent);
  if (hand) await setAgentBrain(deps, userId, orgId, agentId, { scope: "workspace", brain: "model" });
  else if (agent.brain !== "model") await setAgentBrain(deps, userId, orgId, agentId, { brain: "model" });
  const fields = { credentialId: key.id, ...(await modelOnKey(deps.db, orgId, agent.model, key)) };
  await editAgent(deps, userId, orgId, agentId, { fields });
  if (hand) await setAgentBrain(deps, userId, orgId, agentId, { scope: "mine", brain: "model" });
}

const agentsChanged = async (pubsub: PubSub | undefined, orgId: string) => {
  await publishMachineAgentsChanged(pubsub, orgId);
  await publishAgentsChanged(pubsub, orgId);
};

/**
 * A key just saved on a `connect_ai` page, settled as the app's `settleSavedKey` settles one from its connect flow: on
 * the team's right hand among the offered agents (the workspace's AI), else on the one agent offered, else for every
 * agent, made the workspace's default only where the default can't think and this one can (`savedKeyReach`). The
 * agent the person may not set up (or one deleted since) keeps what it had, as the app's toast leaves it: the key is
 * the workspace's all the same, so it settles as for every agent.
 */
export async function settleViewKey(deps: { db: Database }, session: SurfaceViewSession, key: HeldKey): Promise<void> {
  const { db } = deps;
  const { userId, orgId } = session;
  const ids = session.ai?.agentIds ?? [];
  const rows = ids.length
    ? await db
        .select({ id: schema.agents.id, builtin: schema.agents.builtin })
        .from(schema.agents)
        .where(and(eq(schema.agents.orgId, orgId), inArray(schema.agents.id, ids), isNull(schema.agents.deletedAt)))
    : [];
  const one = rows.find(isRightHand) ?? (ids.length === 1 ? rows[0] : undefined);
  const placed =
    one &&
    (await inSavepoint(db, (sp) => agentOnViewKey({ db: sp }, userId, orgId, one.id, key)).then(
      () => true,
      (e: unknown) => {
        if (e instanceof ForbiddenError || e instanceof NotFoundError) return false;
        throw e;
      },
    ));
  if (placed) return;
  const current = await defaultCredentialId(db, orgId);
  if (!current || current === key.id) return;
  const was = (await listCredentials(db, userId, orgId)).find((k) => k.id === current && !k.revokedAt);
  if (was && !keyThinks(was) && keyThinks(key)) await makeDefaultCredential(db, userId, orgId, key.id);
}

/** What the person already has for a `connect_ai` page's agents (`viewHave`). */
export interface ViewHave {
  accounts: AgentBrainView["accounts"];
  /** The account the first offered agent thinks with now, which is never listed as a new choice. */
  account: string | null;
  canUseOthersPlans: boolean;
  keys: CredentialSummary[];
  /** The first offered agent's owner: their own plan on it is no one else's lent to it. */
  ownerId: string | null;
}

/**
 * What the person already has for the page's agents, as the app's Connect an AI lists it for one agent before its new
 * sign-ins: the accounts on the first offered agent's computer, and the workspace's live keys they may give it. For
 * several agents, as the app's choice for every agent: only accounts that think for all of their owner's agents there,
 * and no key. Null where the person may not choose that agent's AI.
 */
export async function viewHave(
  deps: { db: Database; keyWrappers?: KeyWrapper[] },
  session: SurfaceViewSession,
): Promise<ViewHave | null> {
  const ids = session.kind === "connect_ai" ? (session.ai?.agentIds ?? []) : [];
  const [first] = ids;
  if (!first) return null;
  const { db } = deps;
  const { userId, orgId } = session;
  const view = await getAgentBrain({ db }, userId, orgId, first, "mine").catch((e: unknown) => {
    if (e instanceof ForbiddenError || e instanceof NotFoundError) return null;
    throw e;
  });
  if (!view) return null;
  const several = ids.length > 1;
  const [membership, [agent]] = await Promise.all([
    getMembership(db, userId, orgId),
    db
      .select({ ownerId: schema.agents.ownerUserId })
      .from(schema.agents)
      .where(and(eq(schema.agents.orgId, orgId), eq(schema.agents.id, first))),
  ]);
  const keys =
    !several && membership && can(membership, "manage_credentials")
      ? (await listCredentials(db, userId, orgId, deps.keyWrappers)).filter((k) => !k.revokedAt && !k.copyOf)
      : [];
  return {
    accounts: several ? view.accounts.filter((a) => a.shared === true) : view.accounts,
    account: view.account,
    canUseOthersPlans: view.canUseOthersPlans === true,
    keys,
    ownerId: agent?.ownerId ?? null,
  };
}

/**
 * "Use one you already have" on a `connect_ai` page: one of `viewHave`'s rows, as the app's `useExistingAi` uses it. An
 * account moves the offered agents onto it (`move`: taken from the agent on it); a key is tried first (one kept earlier
 * may have run out of credit), then goes on the agent as a key saved there would. The page closes with it.
 */
export async function pickViewHave(
  deps: KeyDeps & { keyWrappers?: KeyWrapper[]; gateway?: Pick<ModelGateway, "verifyStoredKey"> },
  secret: string,
  session: SurfaceViewSession,
  input: { account: string; move?: boolean } | { credentialId: string },
): Promise<{ label: string }> {
  const have = await viewHave(deps, session);
  const [first, ...rest] = session.ai?.agentIds ?? [];
  if (!have || !first) throw notAllowed();
  const { userId, orgId } = session;
  if ("credentialId" in input) {
    const key = have.keys.find((k) => k.id === input.credentialId);
    if (!key) throw notAllowed();
    if (deps.gateway) await checkCredential(deps.db, deps.gateway, userId, orgId, key.id);
    await finishConnectView(deps, secret, session, key.label, (tx) =>
      agentOnViewKey({ db: tx }, userId, orgId, first, key),
    );
    return { label: key.label };
  }
  const account = have.accounts.find((a) => a.id === input.account);
  if (!account) throw notAllowed();
  const brain = {
    scope: "mine",
    brain: account.kind,
    account: account.id,
    ...(input.move ? { moveAccount: true } : {}),
  };
  await finishConnectView(deps, secret, session, account.label, async (tx) => {
    await setAgentBrain({ db: tx }, userId, orgId, first, brain);
    // The others as a sign-in's are: those it can't be given to keep what they had.
    for (const agentId of rest)
      await inSavepoint(tx, (sp) => setAgentBrain({ db: sp }, userId, orgId, agentId, brain)).catch(() => undefined);
  });
  return { label: account.label };
}

/**
 * Decides the page's approval as the linked person, by `decideApproval`'s rules as in the app (the surface adds and
 * lifts none), recorded as decided on the surface. The page closes with it.
 */
export async function decideViewApproval(
  deps: { db: Database; pubsub: PubSub; memory?: MemoryJudging },
  secret: string,
  session: SurfaceViewSession,
  input: { decision: "approve" | "refuse"; reason?: string },
): Promise<{ status: string }> {
  if (session.kind !== "approval") throw notAllowed();
  const { userId, orgId, targetId } = session;
  // The app's routes refuse every change in a workspace being deleted before `decideApproval` runs.
  await requireChangePermission(deps.db, userId, orgId, "read");
  const decided = await decideApproval(deps, userId, orgId, targetId, {
    decision: input.decision,
    // The page's title names them (`approvalTitle`).
    files: true,
    ...(input.reason ? { reason: input.reason } : {}),
    ...(surfaceOn() ? { surface: surfaceOn()?.id } : {}),
  });
  await endSurfaceView(deps.db, secret);
  return { status: decided.status };
}
