import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  generateSecretKeyPair,
  MACHINE_PROTOCOL_VERSION,
  type MachineRequest,
  openSecret,
  VAULT_PROTOCOL,
  vaultAad,
} from "@agenteschat/adapters";
import { and, eq, schema } from "@agenteschat/db";
import {
  createAgent,
  createApiKeyConnection,
  createRole,
  deleteAgent,
  drivePlugin,
  ForbiddenError,
  finishXSignIn,
  getPlugin,
  installPlugin,
  listPlugins,
  type MachineCaller,
  MachineOfflineError,
  type MachineStatus,
  NotFoundError,
  type PluginDeps,
  type PluginInstallView,
  removeAgentPlugins,
  removePlugin,
  restartPluginSignIn,
  setMemberRoles,
  signPluginToken,
  sweepPlugins,
  type VaultDeps,
} from "../src";
import { openItemValue } from "../src/vault/seal";
import { addMember, type Fixture, setup } from "./fixtures";
import { pairMachine } from "./machine-fixtures";

/** A PEM block's label, joined at run time: two blocks in one file read as one key to the secret scan. */
const KEY_LABEL = ["PRIVATE", "KEY"].join(" ");

/**
 * Installing a plugin on one agent (ADR 0280 §3–9): the person's keys go to the Vault shared with that agent alone
 * (or with none, for a key the server signs with), then the server drives the steps on the agent's computer, one
 * script at a time. The computer here is a fake that answers each script by the `AGENTES_PLUGIN <word>` line it ends
 * with, opens the keys sealed to it the way a runner does, and holds a sign-in's status until the test lets the
 * person finish it.
 */

// Each test drives an install to its end in the background and waits for it.
setDefaultTimeout(30_000);

let f: Fixture;
afterEach(async () => {
  const current = f;
  f = undefined as unknown as Fixture;
  await current?.close();
});

const { agentPlugins, vaultItems } = schema;
type Row = typeof agentPlugins.$inferSelect;
type Exec = Extract<MachineRequest, { op: "exec" }>;
type ExecReply = { exitCode: number; stdout: string; stderr: string; timedOut: boolean };
type Answer = (
  req: Exec,
  env: Map<string, string>,
) => Promise<string | Partial<ExecReply>> | string | Partial<ExecReply>;

const PUBLIC_URL = "https://agentes.example";
const X_ID = "Y2xpZW50LWlkLWFjbWUtMTIz";
const X_SECRET = "c2VjcmV0LWFjbWUtMDEyMzQ1Njc4OWFiY2RlZg_-x";
const ISSUER = "69a6de70-03db-47e3-e053-5b8c7c11a4d1";
const KEY_ID = "2X9R4HXF34";
const SERVICE_ACCOUNT = JSON.stringify({
  type: "service_account",
  project_id: "acme-play",
  client_email: "agents@acme-play.iam.gserviceaccount.com",
  private_key: `-----BEGIN ${KEY_LABEL}-----\nMIIE\n-----END ${KEY_LABEL}-----\n`,
});

/** A sign-in's status as `loginStatusScript` prints it. */
const statusOut = (out: string, exit: number | null) =>
  `SIZE ${out.length}\nEXIT ${exit ?? ""}\n---\n${out}\n\nAGENTES_PLUGIN status\n`;
const QR = `${JSON.stringify({ event: "qr_code", data: { code: "2@scan-me" } })}\n`;
const LINKED = `${JSON.stringify({ event: "connected", data: {} })}\n`;
const X_PAGE = "Open https://x.com/i/oauth2/authorize?response_type=code&client_id=abc&state=st4te-9\n";

/** A P-256 key as App Store Connect's `.p8`, and its public half to check the tokens with. */
async function p8Pair() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64");
  const pem = `-----BEGIN ${KEY_LABEL}-----\n${der.match(/.{1,64}/g)?.join("\n")}\n-----END ${KEY_LABEL}-----\n`;
  return { pem, publicKey: pair.publicKey };
}

/** heygen's `user me get`, signed in and signed out. */
const HEYGEN_ME = `${JSON.stringify({ data: { email: "nico@acme.example", username: "nico" } })}\nAGENTES_PLUGIN checked 0\n`;
const HEYGEN_OUT = `${JSON.stringify({ error: { code: "auth_error", message: "No stored credentials" } })}\nAGENTES_PLUGIN checked 3\n`;
/** What heygen's device sign-in prints on its terminal: HeyGen's page and the code, then how it ended. */
const HEYGEN_PROMPT = "Open https://app.heygen.com/oauth/device\r\nEnter code: wxyz-2345\r\nWaiting for approval…\r\n";
const HEYGEN_SIGNED = `Logged in as Nico\r\n${JSON.stringify({ message: "Signed in via device authorization; credentials saved" })}\r\n`;
const heygenFailed = (code: string) =>
  `${JSON.stringify({ error: { code: "error", message: `device login failed: oauth device authorization failed: ${code}` } })}\r\n`;

/** What each check script answers by default: signed in. */
function checked(req: Exec): string {
  if (req.command.includes('/heygen" user me get')) return HEYGEN_ME;
  if (req.command.includes('"$B/wacli" --json auth status'))
    return `${JSON.stringify({ success: true, data: { authenticated: true, phone: "5511999990000" } })}\nAGENTES_PLUGIN checked\n`;
  if (req.command.includes('"$B/xurl" /2/users/me'))
    return `${JSON.stringify({ data: { id: "1", username: "acme" } })}\nAGENTES_PLUGIN checked\n`;
  if (req.command.includes('/asc" apps list'))
    return `${JSON.stringify({ data: [{ attributes: { name: "Acme Rockets" } }, { attributes: { name: "Acme Lab" } }] })}\nAGENTES_PLUGIN checked\n`;
  return `{"apps":[{"packageName":"com.acme.rockets"}]}\nAGENTES_PLUGIN checked 0\n`;
}

/**
 * The agent's computer: its status as the test sets it, every request it got, the values of the keys sealed to it
 * (opened with the one-use key it made, as the runner does), and an answer per script.
 */
function fakeComputer(at: { machineId: string; orgId: string; name: string }) {
  const calls: MachineRequest[] = [];
  const opened: { name: string; value: string }[] = [];
  const keys = new Map<string, string>();
  const s = {
    online: true,
    os: "linux",
    protocol: MACHINE_PROTOCOL_VERSION as number,
    commands: true,
    mode: undefined as "system" | undefined,
    /** Set: every call fails as a computer that went away does. */
    gone: false,
  };
  const answers: Record<string, Answer> = {
    installed: () => "AGENTES_PLUGIN installed\n",
    started: () => "AGENTES_PLUGIN started\n",
    // The person finishes a sign-in at once unless a test holds it.
    status: () => statusOut(`${QR}${LINKED}`, 0),
    configured: () => "AGENTES_PLUGIN configured\n",
    checked: (req) => checked(req),
    removed: () => "AGENTES_PLUGIN removed\n",
    stopped: () => "AGENTES_PLUGIN stopped\n",
    sent: () => "AGENTES_PLUGIN sent\n",
    keep: () => "",
  };
  const hub: MachineCaller = {
    async status(id): Promise<MachineStatus | null> {
      if (id !== at.machineId) return null;
      return {
        id,
        orgId: at.orgId,
        name: at.name,
        online: s.online,
        execAllowed: true,
        os: s.os,
        protocol: s.protocol,
        executors: {} as MachineStatus["executors"],
        paused: null,
        access: { folders: [], tools: { claude: true, codex: true, commands: s.commands, browser: true } },
        ...(s.mode ? { mode: s.mode } : {}),
      };
    },
    async call(_id, request) {
      const r = request as MachineRequest;
      calls.push(r);
      if (s.gone) throw new MachineOfflineError(at.name, null);
      if (r.op === "vault.key") {
        const pair = await generateSecretKeyPair();
        const keyId = `key-${calls.length}`;
        keys.set(keyId, pair.privateKey);
        const expiresAt = new Date(Date.now() + 120_000).toISOString();
        return { vaultKey: { keyId, publicKey: pair.publicKey, expiresAt } } as never;
      }
      if (r.op !== "exec") return {} as never;
      const env = new Map<string, string>();
      if (r.vault) {
        const privateKey = keys.get(r.vault.keyId);
        // A one-use key: opened once, then gone.
        keys.delete(r.vault.keyId);
        if (!privateKey) throw new Error("key_expired");
        for (const k of r.vault.keys) {
          const aad = vaultAad({
            keyId: r.vault.keyId,
            agentId: r.agent?.id ?? "",
            use: { kind: "env", name: k.name },
          });
          const value = await openSecret(privateKey, k.box, aad);
          env.set(k.name, value);
          opened.push({ name: k.name, value });
        }
      }
      const last = r.command.trim().split("\n").at(-1) ?? "";
      const word = /AGENTES_PLUGIN (\w+)/.exec(last)?.[1] ?? "keep";
      const answer = answers[word];
      if (!answer) throw new Error(`no answer for ${word}`);
      const reply = await answer(r, env);
      const full: ExecReply =
        typeof reply === "string"
          ? { exitCode: 0, stdout: reply, stderr: "", timedOut: false }
          : { exitCode: 0, stdout: "", stderr: "", timedOut: false, ...reply };
      return full as never;
    },
  };
  /** The scripts it ran, by the label the person's Activity shows. */
  const ran = () => calls.filter((c): c is Exec => c.op === "exec").map((c) => c.label);
  return { hub, calls, opened, answers, s, ran };
}

/** A gate a fake answer waits on until the test opens it (a person scanning, signing in). */
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

/**
 * Acme with `@dev` on its computer "Studio" (a fake), the Vault and the plugins' dependencies. `clock` moves the
 * server's time ahead.
 */
async function pluginsSetup() {
  f = await setup();
  const paired = await pairMachine({ db: f.db, pubsub: f.pubsub }, f.owner.id, f.org.id, { name: "Studio" });
  await f.db.update(schema.agents).set({ machineId: paired.machineId }).where(eq(schema.agents.id, f.agent.id));
  const computer = fakeComputer({ machineId: paired.machineId, orgId: f.org.id, name: "Studio" });
  const vault: VaultDeps = {
    db: f.db,
    keyWrapper: f.keyWrapper,
    keyWrappers: [f.keyWrapper],
    sources: {},
    pubsub: f.pubsub,
  };
  const clock = { skewMs: 0 };
  const deps: PluginDeps = {
    db: f.db,
    pubsub: f.pubsub,
    machines: computer.hub,
    vault,
    publicUrl: PUBLIC_URL,
    now: () => new Date(Date.now() + clock.skewMs),
  };
  const install = (
    plugin: string,
    values?: Record<string, string>,
    options: { actorId?: string; agentId?: string; phone?: string } = {},
  ) =>
    installPlugin(deps, options.actorId ?? f.owner.id, f.org.id, {
      plugin,
      agentId: options.agentId ?? f.agent.id,
      ...(values ? { values } : {}),
      ...(options.phone ? { phone: options.phone } : {}),
    });
  const rowOf = async (id: string) => (await f.db.select().from(agentPlugins).where(eq(agentPlugins.id, id)))[0];
  /** Waits until the install's row says `done`. */
  const until = async (id: string, done: (row: Row) => boolean, what = "the install to move") => {
    const end = Date.now() + 15_000;
    for (;;) {
      const row = await rowOf(id);
      if (row && done(row)) return row;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}: ${JSON.stringify(row)}`);
      await Bun.sleep(10);
    }
  };
  /** Waits until nobody drives the install, as it ended or as it waits for a person with nothing to look at. */
  const settled = async (id: string) => {
    const row = await until(id, (r) => r.leaseUntil === null && r.status !== "installing", "the drive to end");
    // The driver lets go of its lease last: give that write its turn.
    await Bun.sleep(30);
    return row;
  };
  const itemsOf = (ids: readonly string[]) =>
    ids.length > 0
      ? f.db
          .select()
          .from(vaultItems)
          .where(and(eq(vaultItems.orgId, f.org.id)))
          .then((rows) => rows.filter((r) => ids.includes(r.id)))
      : Promise.resolve([]);
  return { deps, computer, vault, machineId: paired.machineId, clock, install, rowOf, until, settled, itemsOf };
}

type Setup = Awaited<ReturnType<typeof pluginsSetup>>;

/**
 * The X API installed up to its sign-in page (its keys in the Vault, xurl configured with them). Its status then
 * waits for `page` to open, and says `after`: by default, that xurl ended signed in.
 */
async function xUpToSignIn(p: Setup, after = statusOut(`${X_PAGE}Signed in.\n`, 0)) {
  const page = gate();
  let polls = 0;
  p.computer.answers.status = async () => {
    polls++;
    if (polls === 1) return statusOut(X_PAGE, null);
    await page.opened;
    return after;
  };
  const view = await p.install("x-api", { clientId: ` ${X_ID} `, clientSecret: X_SECRET });
  const waiting = await p.until(view.id, (r) => r.status === "waiting" && r.detail.url !== undefined, "the page");
  return { view, waiting, page };
}

describe("installing", () => {
  test("WhatsApp: the program, a code to scan, the phone links it, the account is checked: ready", async () => {
    const p = await pluginsSetup();
    const scan = gate();
    let polls = 0;
    p.computer.answers.status = async () => {
      polls++;
      if (polls === 1) return statusOut(QR, null);
      await scan.opened;
      return statusOut(`${QR}${LINKED}`, 0);
    };
    const view = await p.install("whatsapp");
    expect(view).toMatchObject({ plugin: "whatsapp", agentId: f.agent.id, status: "installing", step: "program" });
    expect(view.machine).toEqual({ id: p.machineId, name: "Studio" });
    expect(view.installedByUserId).toBe(f.owner.id);

    // The person's turn: the code to scan shows, and only what the screen needs.
    await p.until(view.id, (r) => r.status === "waiting" && r.detail.qr === "2@scan-me", "the code");
    const shown = await getPlugin(p.deps, f.owner.id, f.org.id, view.id);
    expect(shown).toMatchObject({ status: "waiting", step: "scan", version: "0.28.0" });
    expect(shown.detail).toEqual({ qr: "2@scan-me" });
    scan.open();

    const ready = await p.settled(view.id);
    expect(ready).toMatchObject({ status: "ready", step: null, error: null, account: "+5511999990000" });
    expect(ready.readyAt).toBeInstanceOf(Date);
    expect(ready.detail).toEqual({ keys: {} });
    expect(p.computer.ran()).toEqual([
      "Plugin wacli: install",
      "Plugin wacli: sign in",
      "Plugin wacli: sign in",
      "Plugin wacli: sign in",
      "Plugin wacli: check",
    ]);
    // Every script ran as the agent, approved by the person's click, and nothing was sealed for a plugin with no keys.
    for (const call of p.computer.calls) {
      expect(call).toMatchObject({
        op: "exec",
        approved: true,
        stream: false,
        agent: { id: f.agent.id, handle: "dev" },
      });
    }
    expect(p.computer.opened).toEqual([]);
    const audit = await f.db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "agent.plugin_installed"));
    expect(audit.map((a) => a.details)).toEqual([{ plugin: "whatsapp", machineId: p.machineId }]);
    expect((await listPlugins(p.deps, f.owner.id, f.org.id)).map((v) => [v.plugin, v.status, v.account])).toEqual([
      ["whatsapp", "ready", "+5511999990000"],
    ]);
  });

  test("WhatsApp by the phone's number: its code to type shows instead", async () => {
    const p = await pluginsSetup();
    const typed = gate();
    let polls = 0;
    p.computer.answers.status = async () => {
      polls++;
      const code = `${JSON.stringify({ event: "pair_code", data: { code: "ABCD-EFGH" } })}\n`;
      if (polls === 1) return statusOut(code, null);
      await typed.opened;
      return statusOut(`${code}${LINKED}`, 0);
    };
    const view = await p.install("whatsapp", undefined, { phone: "+55 (11) 99999-0000" });
    await p.until(view.id, (r) => r.detail.code === "ABCD-EFGH", "the code to type");
    const shown = await getPlugin(p.deps, f.owner.id, f.org.id, view.id);
    expect(shown.detail).toEqual({ code: "ABCD-EFGH", phone: "5511999990000" });
    const started = p.computer.calls.find((c): c is Exec => c.op === "exec" && c.command.includes("--events auth"));
    expect(started?.command).toContain("--phone 5511999990000");
    typed.open();
    expect((await p.settled(view.id)).status).toBe("ready");
  });

  test("a code nobody scans runs out after 5 minutes; a new one is a click", async () => {
    const p = await pluginsSetup();
    const later = gate();
    let polls = 0;
    p.computer.answers.status = async () => {
      polls++;
      if (polls === 1) return statusOut(QR, null);
      if (polls === 2) {
        await later.opened;
        return statusOut(QR, null);
      }
      return statusOut(`${QR}${LINKED}`, 0);
    };
    const view = await p.install("whatsapp");
    await p.until(view.id, (r) => r.detail.qr === "2@scan-me", "the code");
    p.clock.skewMs = 6 * 60_000;
    later.open();
    const expired = await p.settled(view.id);
    expect(expired).toMatchObject({ status: "waiting", step: "scan" });
    expect((await getPlugin(p.deps, f.owner.id, f.org.id, view.id)).detail).toEqual({ expired: true });
    // The sign-in on the computer was stopped, and nothing drives it any more.
    expect(p.computer.ran().at(-1)).toBe("Plugin wacli: sign in");
    expect(p.computer.calls.some((c) => c.op === "exec" && c.command.includes("AGENTES_PLUGIN stopped"))).toBe(true);

    // Only who installed it asks for a new one.
    const bruno = await addMember(f.db, f.org.id, "member", "bruno");
    await expect(restartPluginSignIn(p.deps, bruno.id, f.org.id, view.id)).rejects.toBeInstanceOf(NotFoundError);
    await restartPluginSignIn(p.deps, f.owner.id, f.org.id, view.id);
    expect((await p.settled(view.id)).status).toBe("ready");
  });

  test("X API: its keys go to the Vault for this agent alone, reach xurl sealed, and the sign-in comes back", async () => {
    const p = await pluginsSetup();
    const { view, waiting, page } = await xUpToSignIn(p);
    expect(view.status).toBe("installing");

    // The keys: in the Vault under the agent's names, shared with this agent and nobody else.
    const items = await p.itemsOf(waiting.vaultItemIds);
    expect(items.map((i) => i.keyName).sort()).toEqual(["XURL_CLIENT_ID_DEV", "XURL_CLIENT_SECRET_DEV"]);
    for (const item of items) {
      expect(item).toMatchObject({
        kind: "key",
        ownerUserId: null,
        agentIds: [f.agent.id],
        allAgents: false,
        audienceEveryone: false,
        audienceRoleIds: [],
        audienceUserIds: [],
      });
    }
    const values = Object.fromEntries(
      await Promise.all(items.map(async (i) => [i.keyName, await openItemValue(p.vault, i)] as const)),
    );
    // Trimmed, as typed.
    expect(values).toEqual({ XURL_CLIENT_ID_DEV: X_ID, XURL_CLIENT_SECRET_DEV: X_SECRET });
    expect(waiting.detail.keys).toEqual({ clientId: "XURL_CLIENT_ID_DEV", clientSecret: "XURL_CLIENT_SECRET_DEV" });
    // They crossed to the computer only sealed, under the program's own variables, for the configure step.
    expect(p.computer.opened).toEqual([
      { name: "XURL_CLIENT_ID", value: X_ID },
      { name: "XURL_CLIENT_SECRET", value: X_SECRET },
    ]);
    const configure = p.computer.calls.find((c): c is Exec => c.op === "exec" && c.label === "Plugin xurl: configure");
    expect(configure?.vault?.keys.map((k) => k.name)).toEqual(["XURL_CLIENT_ID", "XURL_CLIENT_SECRET"]);
    expect(configure?.command).toContain(`--redirect-uri '${PUBLIC_URL}/api/app/plugins/x-api/callback'`);
    expect(JSON.stringify(p.computer.calls)).not.toContain(X_SECRET);
    expect(JSON.stringify(waiting)).not.toContain(X_SECRET);

    // The sign-in page and our callback show; the state the callback finds the install by doesn't.
    const shown = await getPlugin(p.deps, f.owner.id, f.org.id, view.id);
    expect(shown.detail).toEqual({
      url: X_PAGE.slice(5).trim(),
      callbackUrl: `${PUBLIC_URL}/api/app/plugins/x-api/callback`,
    });
    expect(waiting.detail.state).toBe("st4te-9");

    // X sends the browser back: only for who started it, and xurl gets the address.
    const bruno = await addMember(f.db, f.org.id, "member", "bruno");
    const search = "?state=st4te-9&code=c0de";
    expect(await finishXSignIn(p.deps, bruno.id, { state: "st4te-9", code: "c0de", search })).toBeNull();
    expect(await finishXSignIn(p.deps, f.owner.id, { state: "other", code: "c0de", search })).toBeNull();
    expect(await finishXSignIn(p.deps, f.owner.id, { state: "st4te-9", code: "c0de", search })).toEqual({
      orgId: f.org.id,
      agentId: f.agent.id,
      id: view.id,
    });
    const sent = p.computer.calls.find((c): c is Exec => c.op === "exec" && c.command.includes("AGENTES_PLUGIN sent"));
    expect(sent?.command).toContain(`'${PUBLIC_URL}/api/app/plugins/x-api/callback?state=st4te-9&code=c0de'`);
    page.open();
    const ready = await p.settled(view.id);
    expect(ready).toMatchObject({ status: "ready", account: "@acme", version: "1.3.4" });
    expect(ready.detail).toEqual({ keys: waiting.detail.keys });
  });

  test("X API: the person refusing on X's page fails the install, and the sign-in still running doesn't undo it", async () => {
    const p = await pluginsSetup();
    // xurl is still waiting for an address when the long-poll comes back: nothing ended on the computer.
    const { view, page } = await xUpToSignIn(p, statusOut(X_PAGE, null));
    const at = await finishXSignIn(p.deps, f.owner.id, { state: "st4te-9", error: "access_denied", search: "" });
    expect(at?.id).toBe(view.id);
    expect(await p.rowOf(view.id)).toMatchObject({ status: "failed", error: "signin_refused" });
    // The driver's long-poll answers after the refusal: the install stays failed, and nobody drives it on.
    page.open();
    expect(await p.settled(view.id)).toMatchObject({ status: "failed", error: "signin_refused", leaseUntil: null });
    const polls = p.computer.ran().length;
    await Bun.sleep(100);
    expect(p.computer.ran().length).toBe(polls);
  });

  test("App Store Connect: the .p8 stays on the server; the computer gets a credential that fetches tokens", async () => {
    const p = await pluginsSetup();
    const key = await p8Pair();
    const tokens: string[] = [];
    let credential = "";
    // The configure script asks for a token with the credential it was given: here, straight to the server's signer.
    p.computer.answers.configured = async (_req, env) => {
      credential = env.get("AGENTES_PLUGIN_CREDENTIAL") ?? "";
      const answer = await signPluginToken({ db: f.db, vault: p.vault }, credential);
      if (!answer.ok) return { stdout: `${answer.reason}\nAGENTES_PLUGIN configure\n`, exitCode: 10 };
      tokens.push(answer.token);
      return "AGENTES_PLUGIN configured\n";
    };
    const view = await p.install("app-store-connect", { issuerId: ISSUER, keyId: KEY_ID, privateKey: key.pem });
    const ready = await p.settled(view.id);
    expect(ready).toMatchObject({ status: "ready", account: "Acme Rockets, Acme Lab", version: "7.16.0" });

    // Its three keys are in the Vault, shared with no agent at all.
    const items = await p.itemsOf(ready.vaultItemIds);
    expect(items.map((i) => i.keyName).sort()).toEqual(["ASC_ISSUER_ID_DEV", "ASC_KEY_ID_DEV", "ASC_PRIVATE_KEY_DEV"]);
    for (const item of items) expect(item).toMatchObject({ agentIds: [], allAgents: false, audienceEveryone: false });
    // Only the install's credential crossed to the computer; its hash is what the row keeps.
    expect(p.computer.opened.map((o) => o.name)).toEqual(["AGENTES_PLUGIN_CREDENTIAL"]);
    expect(credential).toMatch(new RegExp(`^agp_${view.id}_[A-Za-z0-9_-]{43}$`));
    const secret = credential.slice(`agp_${view.id}_`.length);
    expect(ready.tokenHash).toBe(createHash("sha256").update(secret).digest("hex"));
    expect(JSON.stringify(p.computer.calls)).not.toContain("PRIVATE KEY");
    const configure = p.computer.calls.find((c): c is Exec => c.op === "exec" && c.label === "Plugin asc: configure");
    expect(configure?.command).toContain(`'${PUBLIC_URL}/api/plugins/token'`);
    // The token it fetched is the team's key's.
    const [header = "", payload = "", signature = ""] = tokens[0]?.split(".") ?? [];
    const signed = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key.publicKey,
      Buffer.from(signature, "base64url"),
      new TextEncoder().encode(`${header}.${payload}`),
    );
    expect(signed).toBe(true);
  });

  test("Google Play: the service account's key reaches gplay sealed; an invitation that works goes on to ready", async () => {
    const p = await pluginsSetup();
    const view = await p.install("google-play", { serviceAccount: SERVICE_ACCOUNT });
    const ready = await p.settled(view.id);
    expect(ready).toMatchObject({ status: "ready", account: "com.acme.rockets" });
    expect(p.computer.opened).toEqual([{ name: "GPLAY_SERVICE_ACCOUNT", value: SERVICE_ACCOUNT }]);
    const [item] = await p.itemsOf(ready.vaultItemIds);
    expect(item).toMatchObject({ keyName: "GPLAY_SERVICE_ACCOUNT_DEV", agentIds: [f.agent.id] });
    expect(p.computer.ran()).toEqual([
      "Plugin gplay: install",
      "Plugin gplay: configure",
      "Plugin gplay: check",
      "Plugin gplay: check",
    ]);
  });

  test("Google Play's invitation: the address to invite, then the API to turn on, then ready", async () => {
    const p = await pluginsSetup();
    const view = await p.install("google-play", { serviceAccount: SERVICE_ACCOUNT });
    await p.settled(view.id);
    // As the flow leaves it past its own 15 minutes of looking: the sweep's to look at again.
    const asked = new Date(Date.now() - 16 * 60_000).toISOString();
    const askAgain = () =>
      f.db
        .update(agentPlugins)
        .set({
          status: "waiting",
          step: "ask",
          leaseUntil: null,
          account: null,
          detail: { keys: { serviceAccount: "GPLAY_SERVICE_ACCOUNT_DEV" }, askedAt: asked },
        })
        .where(eq(agentPlugins.id, view.id));
    await askAgain();
    p.computer.answers.checked = () => '{"apps":[]}\nAGENTES_PLUGIN checked 0\n';
    await drivePlugin(p.deps, view.id);
    const invite = await getPlugin(p.deps, f.owner.id, f.org.id, view.id);
    expect(invite).toMatchObject({ status: "waiting", step: "ask" });
    expect(invite.detail).toEqual({ email: "agents@acme-play.iam.gserviceaccount.com", need: "invite" });

    await askAgain();
    p.computer.answers.checked = () =>
      "Google Play Developer Reporting API has not been used in project 123456789 before or it is disabled. Enable it by visiting https://console.developers.google.com/apis/api/playdeveloperreporting.googleapis.com/overview?project=123456789\nAGENTES_PLUGIN checked 1\n";
    await drivePlugin(p.deps, view.id);
    const api = await getPlugin(p.deps, f.owner.id, f.org.id, view.id);
    expect(api.detail).toMatchObject({
      need: "api",
      apiLink: "https://console.cloud.google.com/apis/library/playdeveloperreporting.googleapis.com?project=123456789",
    });

    p.computer.answers.checked = (req) => checked(req);
    await drivePlugin(p.deps, view.id);
    expect(await p.rowOf(view.id)).toMatchObject({ status: "ready", account: "com.acme.rockets" });
  });
});

describe("HeyGen: a code from its program, typed on HeyGen's page", () => {
  /**
   * HeyGen installed up to its code: the sign-in's status shows HeyGen's page and the code, then waits until the
   * person `answers` on HeyGen's page, and says what the program printed then (by default, signed in).
   */
  async function heygenUpToCode(p: Setup, after = statusOut(`${HEYGEN_PROMPT}${HEYGEN_SIGNED}`, 0)) {
    const person = gate();
    let polls = 0;
    p.computer.answers.status = async () => {
      polls++;
      if (polls === 1) return statusOut(HEYGEN_PROMPT, null);
      await person.opened;
      return after;
    };
    const view = await p.install("heygen");
    const waiting = await p.until(
      view.id,
      (r) => r.status === "waiting" && r.step === "device" && r.detail.code !== undefined,
      "the code",
    );
    return { view, waiting, answers: person.open };
  }

  test("the program with its launcher, HeyGen's page and the code shown, the person approves: ready", async () => {
    const p = await pluginsSetup();
    const { view, waiting, answers } = await heygenUpToCode(p);
    // The launcher went with the program: its session in the plugin's folder, nothing that would send it elsewhere,
    // and the resource HeyGen registered its sign-in for.
    const install = p.computer.calls.find((c): c is Exec => c.op === "exec" && c.label === "Plugin heygen: install");
    expect(install?.command).toContain("HEYGEN_CONFIG_DIR=");
    expect(install?.command).toContain("unset HEYGEN_API_KEY HEYGEN_API_BASE");
    expect(install?.command).toContain('HEYGEN_OAUTH_RESOURCE="https://api2.heygen.com"');
    // The sign-in runs on a terminal of its own on the computer, through the launcher; nobody is shown that terminal.
    const signIn = p.computer.calls.find(
      (c): c is Exec => c.op === "exec" && c.command.includes("auth login --device"),
    );
    expect(signIn).toMatchObject({ label: "Plugin heygen: sign in", approved: true });
    expect(signIn?.command).toContain("script -qfc");
    // What the flow shows: HeyGen's page and the code, nothing else; no key was asked for or kept.
    expect(waiting.vaultItemIds).toEqual([]);
    const shown = await getPlugin(p.deps, f.owner.id, f.org.id, view.id);
    expect(shown).toMatchObject({ status: "waiting", step: "device" });
    expect(shown.detail).toEqual({ url: "https://app.heygen.com/oauth/device", code: "WXYZ-2345" });

    answers();
    const ready = await p.settled(view.id);
    expect(ready).toMatchObject({ status: "ready", step: null, account: "nico@acme.example", error: null });
    expect((await getPlugin(p.deps, f.owner.id, f.org.id, view.id)).detail).toEqual({});
    expect(p.computer.ran()).toEqual([
      "Plugin heygen: install",
      "Plugin heygen: sign in",
      "Plugin heygen: sign in",
      "Plugin heygen: sign in",
      "Plugin heygen: check",
    ]);

    await removePlugin(p.deps, f.owner.id, f.org.id, view.id);
    expect(p.computer.ran().at(-1)).toBe("Plugin heygen: remove");
    const removal = p.computer.calls.at(-1) as Exec;
    expect(removal.command).toContain('"$HOME/.local/share/agentes-plugins/run/heygen" auth logout');
  });

  test("a code that runs out waits for a new one, by the program's own end or past 10 minutes", async () => {
    const p = await pluginsSetup();
    const { view, answers } = await heygenUpToCode(p, statusOut(`${HEYGEN_PROMPT}${heygenFailed("expired_token")}`, 0));
    answers();
    const expired = await p.settled(view.id);
    expect(expired).toMatchObject({ status: "waiting", step: "device" });
    expect((await getPlugin(p.deps, f.owner.id, f.org.id, view.id)).detail).toEqual({ expired: true });

    // A new code is a click: the sign-in starts again and shows it.
    const later = gate();
    let polls = 0;
    p.computer.answers.status = async () => {
      polls++;
      if (polls === 1) return statusOut(HEYGEN_PROMPT, null);
      await later.opened;
      return statusOut(HEYGEN_PROMPT, null);
    };
    await restartPluginSignIn(p.deps, f.owner.id, f.org.id, view.id);
    await p.until(view.id, (r) => r.detail.code === "WXYZ-2345" && !r.detail.expired, "the new code");
    // Nobody types it for 10 minutes: the sign-in on the computer stops, and the code is gone.
    p.clock.skewMs = 11 * 60_000;
    later.open();
    expect(await p.settled(view.id)).toMatchObject({ status: "waiting", step: "device" });
    expect((await getPlugin(p.deps, f.owner.id, f.org.id, view.id)).detail).toEqual({ expired: true });
    expect(p.computer.calls.some((c) => c.op === "exec" && c.command.includes("AGENTES_PLUGIN stopped"))).toBe(true);
  });

  test("refused on HeyGen's page, the install stops saying so", async () => {
    const p = await pluginsSetup();
    const { view, answers } = await heygenUpToCode(p, statusOut(`${HEYGEN_PROMPT}${heygenFailed("access_denied")}`, 0));
    answers();
    const refused = await p.settled(view.id);
    expect(refused).toMatchObject({ status: "failed", error: "signin_refused" });
    expect(refused.detail.said).toContain("access_denied");
    expect(refused.detail.said).not.toContain("\r");
  });

  test("any other end is a failed sign-in, with what it printed", async () => {
    const p = await pluginsSetup();
    const { view, answers } = await heygenUpToCode(p, statusOut("script: not found\n", 127));
    answers();
    const failed = await p.settled(view.id);
    expect(failed).toMatchObject({ status: "failed", error: "signin_failed" });
    expect(failed.detail.said).toContain("script: not found");
  });

  test("a page that isn't HeyGen's is never shown", async () => {
    const p = await pluginsSetup();
    p.computer.answers.status = () =>
      statusOut("Open https://heygen.com.example/oauth/device\r\nEnter code: WXYZ-2345\r\n", null);
    const view = await p.install("heygen");
    await p.until(view.id, (r) => r.detail.code === "WXYZ-2345", "the code");
    expect((await getPlugin(p.deps, f.owner.id, f.org.id, view.id)).detail).toEqual({ code: "WXYZ-2345" });
    await removePlugin(p.deps, f.owner.id, f.org.id, view.id);
  });

  test("a ready HeyGen signed out elsewhere is broken at the next look", async () => {
    const p = await pluginsSetup();
    const { view, answers } = await heygenUpToCode(p);
    answers();
    expect(await p.settled(view.id)).toMatchObject({ status: "ready", account: "nico@acme.example" });

    p.clock.skewMs = 7 * 60 * 60_000;
    p.computer.answers.checked = (req) => (req.command.includes('/heygen" user me get') ? HEYGEN_OUT : checked(req));
    expect(await sweepPlugins(p.deps)).toBe(1);
    expect(await p.rowOf(view.id)).toMatchObject({ status: "broken", error: "signed_out" });
  });
});

describe("when it fails", () => {
  test("a download that doesn't match its SHA-256: failed, with the code and what the computer said", async () => {
    const p = await pluginsSetup();
    p.computer.answers.installed = () => ({
      stdout: "AGENTES_PLUGIN checksum\n",
      stderr: "sha256 mismatch on wacli_0.28.0_linux_amd64.tar.gz",
      exitCode: 7,
    });
    const view = await p.install("whatsapp");
    const failed = await p.settled(view.id);
    expect(failed).toMatchObject({ status: "failed", error: "program_checksum", step: "program" });
    const shown = await getPlugin(p.deps, f.owner.id, f.org.id, view.id);
    expect(shown.error).toBe("program_checksum");
    expect(shown.detail.said).toContain("sha256 mismatch");
    // Nothing went on after it.
    expect(p.computer.ran()).toEqual(["Plugin wacli: install"]);
  });

  test("xurl refusing the keys, the account not signed in, the computer gone: each a reason", async () => {
    const p = await pluginsSetup();
    p.computer.answers.configured = () => ({ stdout: "invalid client\nAGENTES_PLUGIN configure\n", exitCode: 10 });
    const x = await p.install("x-api", { clientId: X_ID, clientSecret: X_SECRET });
    expect(await p.settled(x.id)).toMatchObject({ status: "failed", error: "configure_refused" });
    expect((await p.rowOf(x.id))?.detail.said).toBe("invalid client");

    p.computer.answers.status = () => statusOut(LINKED, 0);
    p.computer.answers.checked = () => '{"success":true,"data":{"authenticated":false}}\nAGENTES_PLUGIN checked\n';
    const wa = await p.install("whatsapp");
    expect(await p.settled(wa.id)).toMatchObject({ status: "failed", error: "check_failed" });

    // Installed again from the start once it failed; this time the computer goes away mid-way.
    p.computer.answers.installed = () => {
      p.computer.s.gone = true;
      return "AGENTES_PLUGIN installed\n";
    };
    const again = await p.install("whatsapp");
    expect(again.id).toBe(wa.id);
    expect(await p.settled(wa.id)).toMatchObject({ status: "failed", error: "computer_offline" });
  });

  test("installing again after a failure takes back the keys the last try saved", async () => {
    const p = await pluginsSetup();
    p.computer.answers.configured = () => "AGENTES_PLUGIN configure\n";
    const first = await p.install("x-api", { clientId: X_ID, clientSecret: X_SECRET });
    const failed = await p.settled(first.id);
    expect(failed.status).toBe("failed");
    p.computer.answers.configured = () => "AGENTES_PLUGIN configured\n";
    const person = gate();
    let polls = 0;
    p.computer.answers.status = async () => {
      if (++polls > 1) await person.opened;
      return statusOut(X_PAGE, null);
    };
    const second = await p.install("x-api", { clientId: X_ID, clientSecret: `${X_SECRET}2` });
    expect(second.id).toBe(first.id);
    const now = await p.until(second.id, (r) => r.status === "waiting", "the page");
    expect(await p.itemsOf(failed.vaultItemIds)).toEqual([]);
    expect(now.vaultItemIds).toHaveLength(2);
    // The same names again: the old keys went first.
    expect((await p.itemsOf(now.vaultItemIds)).map((i) => i.keyName).sort()).toEqual([
      "XURL_CLIENT_ID_DEV",
      "XURL_CLIENT_SECRET_DEV",
    ]);
    // While its page is up, installing it once more is refused: it is under way.
    await expect(p.install("x-api", { clientId: X_ID, clientSecret: X_SECRET })).rejects.toMatchObject({
      code: "plugin.installed",
    });
    // Stopped from outside (as Remove or a refusal would): its driver stops with it.
    await f.db.update(agentPlugins).set({ status: "failed" }).where(eq(agentPlugins.id, second.id));
    person.open();
    expect((await p.settled(second.id)).status).toBe("failed");
  });
});

describe("what installing refuses", () => {
  test("an unknown plugin, a field missing or in the wrong shape, a key file that isn't one: nothing saved", async () => {
    const p = await pluginsSetup();
    const refused = async (plugin: string, values: Record<string, string> | undefined, code: string) => {
      await expect(p.install(plugin, values)).rejects.toMatchObject({ code });
    };
    await refused("slack", undefined, "plugin.unknown");
    await refused("x-api", { clientId: X_ID }, "plugin.field_missing");
    await refused("x-api", { clientId: X_ID, clientSecret: "   " }, "plugin.field_missing");
    await refused("x-api", { clientId: "bad id!", clientSecret: X_SECRET }, "plugin.field_wrong");
    await refused(
      "app-store-connect",
      { issuerId: ISSUER, keyId: "short", privateKey: (await p8Pair()).pem },
      "plugin.field_wrong",
    );
    await refused(
      "app-store-connect",
      { issuerId: ISSUER, keyId: KEY_ID, privateKey: SERVICE_ACCOUNT },
      "plugin.file_wrong",
    );
    await refused("google-play", { serviceAccount: "{}" }, "plugin.file_wrong");
    await refused("google-play", { serviceAccount: `${SERVICE_ACCOUNT}${" ".repeat(8192)}` }, "plugin.file_too_large");
    await expect(p.install("whatsapp", undefined, { phone: "123" })).rejects.toMatchObject({
      code: "plugin.phone_wrong",
    });
    expect(await f.db.select().from(agentPlugins)).toEqual([]);
    expect(await f.db.select().from(vaultItems)).toEqual([]);
    expect(p.computer.calls).toEqual([]);
  });

  test("an agent with no computer, or one offline, on Windows, that runs no commands or is too old for keys", async () => {
    const p = await pluginsSetup();
    const refused = (code: string, plugin = "whatsapp", values?: Record<string, string>) =>
      expect(p.install(plugin, values)).rejects.toMatchObject({ code });
    p.computer.s.online = false;
    await refused("plugin.computer_offline");
    p.computer.s.online = true;
    p.computer.s.os = "win32";
    await refused("plugin.unsupported_os");
    p.computer.s.os = "darwin";
    p.computer.s.commands = false;
    await refused("plugin.commands_off");
    p.computer.s.commands = true;
    p.computer.s.protocol = VAULT_PROTOCOL - 1;
    await refused("plugin.computer_update", "x-api", { clientId: X_ID, clientSecret: X_SECRET });
    await f.db.update(schema.agents).set({ machineId: null }).where(eq(schema.agents.id, f.agent.id));
    await refused("plugin.no_computer");
    await expect(
      installPlugin({ ...p.deps, machines: undefined }, f.owner.id, f.org.id, {
        plugin: "whatsapp",
        agentId: f.agent.id,
      }),
    ).rejects.toMatchObject({ code: "plugin.no_computers" });
    expect(await f.db.select().from(agentPlugins)).toEqual([]);
    expect(await f.db.select().from(vaultItems)).toEqual([]);
  });

  test("one per agent; where agents share one user, one agent per plugin on that computer", async () => {
    const p = await pluginsSetup();
    const view = await p.install("google-play", { serviceAccount: SERVICE_ACCOUNT });
    await p.settled(view.id);
    await expect(p.install("google-play", { serviceAccount: SERVICE_ACCOUNT })).rejects.toMatchObject({
      code: "plugin.installed",
    });
    const ops = await createAgent(
      f.db,
      f.owner.id,
      f.org.id,
      { name: "Ops", handle: "ops", role: "Ops", instructions: "", credentialId: f.credential.id },
      { model: "claude-sonnet-5-5" },
    );
    await f.db.update(schema.agents).set({ machineId: p.machineId }).where(eq(schema.agents.id, ops.id));
    await expect(
      p.install("google-play", { serviceAccount: SERVICE_ACCOUNT }, { agentId: ops.id }),
    ).rejects.toMatchObject({ code: "plugin.computer_taken", params: { agent: "Dev", computer: "Studio" } });
    // Each agent its own OS user there: each its own sign-in.
    p.computer.s.mode = "system";
    const theirs = await p.install("google-play", { serviceAccount: SERVICE_ACCOUNT }, { agentId: ops.id });
    expect((await p.settled(theirs.id)).status).toBe("ready");
    const keyNames = (await f.db.select({ keyName: vaultItems.keyName }).from(vaultItems)).map((i) => i.keyName).sort();
    expect(keyNames).toEqual(["GPLAY_SERVICE_ACCOUNT_DEV", "GPLAY_SERVICE_ACCOUNT_OPS"]);
  });

  test("a right hand, an archived agent", async () => {
    const p = await pluginsSetup();
    await f.db.update(schema.agents).set({ builtin: "right_hand" }).where(eq(schema.agents.id, f.agent.id));
    await expect(p.install("whatsapp")).rejects.toMatchObject({ code: "plugin.right_hand" });
    await f.db
      .update(schema.agents)
      .set({ builtin: null, archivedAt: new Date() })
      .where(eq(schema.agents.id, f.agent.id));
    await expect(p.install("whatsapp")).rejects.toBeInstanceOf(NotFoundError);
  });

  test("Telegram: the bot is never given to another agent, also when it takes the place of one every agent had", async () => {
    const p = await pluginsSetup();
    const http = (async () =>
      Response.json({ ok: true, result: { id: 9001, is_bot: true, username: "acme_bot" } })) as unknown as typeof fetch;
    const connectors = {
      db: f.db,
      keyWrappers: [f.keyWrapper],
      publicUrl: PUBLIC_URL,
      http,
      resolveHost: async () => ["93.184.216.34"],
    };
    p.deps.connectors = connectors;
    const ops = await createAgent(
      f.db,
      f.owner.id,
      f.org.id,
      { name: "Ops", handle: "ops", role: "Ops", instructions: "", credentialId: f.credential.id },
      { model: "claude-sonnet-5-5" },
    );
    const token = `1234567890:${"x".repeat(35)}`;
    const holders = async (connectionId: string | null) =>
      (await f.db.select().from(schema.agentScopes))
        .filter((g) => g.connectionId === connectionId)
        .map((g) => g.agentId);
    /** Each agent the bot was ever given to, as the audit log has it. */
    const given = async (connectionId: string | null) =>
      (await f.db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "agent.access_changed")))
        .filter((a) => (a.details as { connectionId?: string }).connectionId === connectionId)
        .map((a) => a.targetId);
    const first = await p.rowOf((await p.install("telegram", { token })).id);
    expect(first).toMatchObject({ status: "ready" });
    expect(await holders(first?.connectionId ?? null)).toEqual([f.agent.id]);
    expect(await given(first?.connectionId ?? null)).toEqual([f.agent.id]);

    await removePlugin(p.deps, f.owner.id, f.org.id, first?.id ?? "");
    const teams = await createApiKeyConnection(connectors, f.owner.id, f.org.id, {
      initialAgentIds: [f.agent.id, ops.id],
      connector: "telegram",
      apiKey: token,
    });
    expect(await holders(teams.id)).toHaveLength(2);
    const second = await p.rowOf((await p.install("telegram", { token })).id);
    expect(await holders(second?.connectionId ?? null)).toEqual([f.agent.id]);
  });

  test("Telegram with no connectors on this server: refused, and its key and the install go with it", async () => {
    const p = await pluginsSetup();
    await expect(p.install("telegram", { token: `1234567890:${"x".repeat(35)}` })).rejects.toMatchObject({
      code: "plugin.no_connectors",
    });
    expect(await f.db.select().from(agentPlugins)).toEqual([]);
    expect(await f.db.select().from(vaultItems)).toEqual([]);
    expect(p.computer.calls).toEqual([]);
  });
});

describe("who installs and removes", () => {
  /** A member holding a role with exactly `permissions`. */
  async function memberWith(name: string, permissions: string[]) {
    const user = await addMember(f.db, f.org.id, "member", name);
    if (permissions.length > 0) {
      const role = await createRole(f.db, f.owner.id, f.org.id, { name: `Role ${name}`, permissions });
      await setMemberRoles(f.db, f.owner.id, f.org.id, user.id, [role.id]);
    }
    return user;
  }

  test("managing the agent and connecting apps, both; the keys are then the installer's own unless they manage credentials", async () => {
    const p = await pluginsSetup();
    const none = await memberWith("nico", []);
    const agentsOnly = await memberWith("lia", ["manage_agents"]);
    const connectorsOnly = await memberWith("rui", ["manage_connectors"]);
    const both = await memberWith("bia", ["manage_agents", "manage_connectors"]);
    for (const actor of [none, agentsOnly, connectorsOnly]) {
      await expect(p.install("whatsapp", undefined, { actorId: actor.id })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await f.db.select().from(agentPlugins)).toEqual([]);

    const view = await p.install("google-play", { serviceAccount: SERVICE_ACCOUNT }, { actorId: both.id });
    expect(view.installedByUserId).toBe(both.id);
    const ready = await p.settled(view.id);
    expect(ready.status).toBe("ready");
    // No "manage credentials": the key is Bia's own, still shared with this agent alone.
    const items = await p.itemsOf(ready.vaultItemIds);
    expect(items).toHaveLength(1);
    for (const item of items) {
      expect(item).toMatchObject({ ownerUserId: both.id, agentIds: [f.agent.id], allAgents: false });
    }

    // Removing takes the same.
    for (const actor of [none, agentsOnly, connectorsOnly]) {
      await expect(removePlugin(p.deps, actor.id, f.org.id, view.id)).rejects.toBeInstanceOf(ForbiddenError);
    }
    // Anyone in the workspace sees the plugins.
    expect((await listPlugins(p.deps, none.id, f.org.id)).map((v) => v.id)).toEqual([view.id]);
    await removePlugin(p.deps, both.id, f.org.id, view.id);
    expect(await p.rowOf(view.id)).toBeUndefined();
  });
});

describe("who sees a sign-in under way", () => {
  /** Bia, who manages agents and connectors, and Nico, a member: neither started the sign-ins below. */
  async function colleagues() {
    const bia = await addMember(f.db, f.org.id, "member", "bia");
    const nico = await addMember(f.db, f.org.id, "member", "nico");
    const role = await createRole(f.db, f.owner.id, f.org.id, {
      name: "Sets up agents",
      permissions: ["manage_agents", "manage_connectors"],
    });
    await setMemberRoles(f.db, f.owner.id, f.org.id, bia.id, [role.id]);
    return { bia, nico, role };
  }
  /** An install of the owner's (or `by`'s) waiting on a step, past its time so no look drives it. */
  const waitingInstall = async (agentId: string, step: string, detail: Row["detail"], by = f.owner.id) => {
    const [row] = await f.db
      .insert(agentPlugins)
      .values({
        orgId: f.org.id,
        agentId,
        plugin: step === "scan" ? "whatsapp" : step === "signIn" ? "x-api" : "heygen",
        status: "waiting",
        step,
        detail,
        installedByUserId: by,
        leaseUntil: new Date(Date.now() + 60_000),
      })
      .returning();
    return row as Row;
  };

  test("its code and page go to who started it; everyone else sees the plugin and its state", async () => {
    const p = await pluginsSetup();
    const { bia, nico } = await colleagues();
    const scan = await waitingInstall(f.agent.id, "scan", {
      qr: "2@scan-me",
      code: "ABCD2345",
      phone: "5511999990000",
    });
    const page = await waitingInstall(f.agent.id, "signIn", { url: "https://x.com/i/oauth2/authorize?state=s" });
    const device = await waitingInstall(f.agent.id, "device", {
      url: "https://app.heygen.com/oauth/device",
      code: "WXYZ-2345",
      said: "Enter code: WXYZ-2345",
      expired: true,
    });

    for (const row of [scan, page, device]) {
      expect((await getPlugin(p.deps, f.owner.id, f.org.id, row.id)).detail).toEqual(row.detail);
      for (const other of [bia, nico]) {
        const seen = await getPlugin(p.deps, other.id, f.org.id, row.id);
        expect(seen).toMatchObject({ id: row.id, status: "waiting", step: row.step, installedByUserId: f.owner.id });
        expect(seen.detail).toEqual(row.detail.expired ? { expired: true } : {});
      }
    }
    const mine = await listPlugins(p.deps, f.owner.id, f.org.id);
    expect(mine.map((v) => v.detail)).toEqual([scan.detail, page.detail, device.detail]);
    const theirs = await listPlugins(p.deps, nico.id, f.org.id, f.agent.id);
    expect(theirs.map((v) => [v.plugin, v.status, v.detail])).toEqual([
      ["whatsapp", "waiting", {}],
      ["x-api", "waiting", {}],
      ["heygen", "waiting", { expired: true }],
    ]);
  });

  test("a private agent's plugins are for who sees how it works alone", async () => {
    const p = await pluginsSetup();
    const { bia, nico } = await colleagues();
    await f.db
      .update(schema.agents)
      .set({ ownerUserId: f.owner.id, audienceMode: "owner" })
      .where(eq(schema.agents.id, f.agent.id));
    const row = await waitingInstall(f.agent.id, "scan", { qr: "2@scan-me" });
    expect((await listPlugins(p.deps, f.owner.id, f.org.id)).map((v) => v.id)).toEqual([row.id]);
    for (const other of [bia, nico]) {
      expect(await listPlugins(p.deps, other.id, f.org.id)).toEqual([]);
      expect(await listPlugins(p.deps, other.id, f.org.id, f.agent.id)).toEqual([]);
      await expect(getPlugin(p.deps, other.id, f.org.id, row.id)).rejects.toBeInstanceOf(NotFoundError);
    }
  });

  test("one whose code ran out is installed again by another who may: the new code is theirs alone", async () => {
    const p = await pluginsSetup();
    const { bia } = await colleagues();
    const row = await waitingInstall(f.agent.id, "scan", { expired: true }, bia.id);
    expect((await getPlugin(p.deps, f.owner.id, f.org.id, row.id)).detail).toEqual({ expired: true });
    const scanned = gate();
    let polls = 0;
    p.computer.answers.status = async () => {
      if (++polls > 1) await scanned.opened;
      return statusOut(polls > 1 ? `${QR}${LINKED}` : QR, polls > 1 ? 0 : null);
    };
    const again = await p.install("whatsapp");
    expect(again).toMatchObject({ id: row.id, installedByUserId: f.owner.id });
    await p.until(row.id, (r) => r.detail.qr === "2@scan-me", "the new code");
    expect((await getPlugin(p.deps, f.owner.id, f.org.id, row.id)).detail).toEqual({ qr: "2@scan-me" });
    expect((await getPlugin(p.deps, bia.id, f.org.id, row.id)).detail).toEqual({});
    await expect(restartPluginSignIn(p.deps, bia.id, f.org.id, row.id)).rejects.toBeInstanceOf(NotFoundError);
    scanned.open();
    expect((await p.settled(row.id)).status).toBe("ready");
  });

  test("who started it goes on with it only while they may install plugins on the agent", async () => {
    const p = await pluginsSetup();
    const { bia } = await colleagues();
    const row = await waitingInstall(
      f.agent.id,
      "signIn",
      { url: "https://x.com/i/oauth2/authorize", state: "st" },
      bia.id,
    );
    expect((await getPlugin(p.deps, bia.id, f.org.id, row.id)).detail).toEqual({
      url: "https://x.com/i/oauth2/authorize",
    });

    await setMemberRoles(f.db, f.owner.id, f.org.id, bia.id, []);
    expect((await getPlugin(p.deps, bia.id, f.org.id, row.id)).detail).toEqual({});
    await expect(restartPluginSignIn(p.deps, bia.id, f.org.id, row.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await finishXSignIn(p.deps, bia.id, { state: "st", code: "c", search: "?state=st&code=c" })).toBeNull();
    expect(p.computer.calls).toEqual([]);
  });
});

describe("removing", () => {
  test("its program leaves the computer, its keys the Vault, its row and credential with it", async () => {
    const p = await pluginsSetup();
    let credential = "";
    p.computer.answers.configured = (_req, env) => {
      credential = env.get("AGENTES_PLUGIN_CREDENTIAL") ?? "";
      return "AGENTES_PLUGIN configured\n";
    };
    const key = await p8Pair();
    const view = await p.install("app-store-connect", { issuerId: ISSUER, keyId: KEY_ID, privateKey: key.pem });
    const ready = await p.settled(view.id);
    expect(ready.status).toBe("ready");
    expect((await signPluginToken({ db: f.db, vault: p.vault }, credential)).ok).toBe(true);
    expect(await p.itemsOf(ready.vaultItemIds)).toHaveLength(3);

    await removePlugin(p.deps, f.owner.id, f.org.id, view.id);
    const remove = p.computer.calls.find((c): c is Exec => c.op === "exec" && c.label === "Plugin asc: remove");
    expect(remove?.command).toContain('rm -rf "$P"');
    expect(await p.itemsOf(ready.vaultItemIds)).toEqual([]);
    expect(await p.rowOf(view.id)).toBeUndefined();
    // The credential the computer kept is taken back with the row's hash.
    expect(await signPluginToken({ db: f.db, vault: p.vault }, credential)).toMatchObject({ ok: false, status: 401 });
    const audit = await f.db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "agent.plugin_removed"));
    expect(audit.map((a) => a.details)).toEqual([{ plugin: "app-store-connect" }]);
    // Its keys leave the Vault on record, by the person who removed it, as the Vault's own Delete writes it.
    const keys = await f.db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "vault.items_deleted"));
    expect(keys.map((a) => [a.actorId, a.details])).toEqual([
      [f.owner.id, { count: 3, ids: expect.arrayContaining(ready.vaultItemIds) }],
    ]);
  });

  test("a computer that doesn't answer keeps its files; the keys and the row go anyway", async () => {
    const p = await pluginsSetup();
    const view = await p.install("google-play", { serviceAccount: SERVICE_ACCOUNT });
    const ready = await p.settled(view.id);
    p.computer.s.gone = true;
    await removePlugin(p.deps, f.owner.id, f.org.id, view.id);
    expect(await p.rowOf(view.id)).toBeUndefined();
    expect(await p.itemsOf(ready.vaultItemIds)).toEqual([]);
  });

  test("removeAgentPlugins takes every plugin of that agent, and no other agent's", async () => {
    const p = await pluginsSetup();
    p.computer.s.mode = "system";
    const ops = await createAgent(
      f.db,
      f.owner.id,
      f.org.id,
      { name: "Ops", handle: "ops", role: "Ops", instructions: "", credentialId: f.credential.id },
      { model: "claude-sonnet-5-5" },
    );
    await f.db.update(schema.agents).set({ machineId: p.machineId }).where(eq(schema.agents.id, ops.id));
    const wa = await p.install("whatsapp");
    const gp = await p.install("google-play", { serviceAccount: SERVICE_ACCOUNT });
    const theirs = await p.install("google-play", { serviceAccount: SERVICE_ACCOUNT }, { agentId: ops.id });
    for (const id of [wa.id, gp.id, theirs.id]) await p.settled(id);
    const devItems = (await p.rowOf(gp.id))?.vaultItemIds ?? [];
    const opsItems = (await p.rowOf(theirs.id))?.vaultItemIds ?? [];

    await removeAgentPlugins(p.deps, f.owner.id, f.org.id, f.agent.id);
    expect((await f.db.select({ id: agentPlugins.id }).from(agentPlugins)).map((r) => r.id)).toEqual([theirs.id]);
    expect(await p.itemsOf(devItems)).toEqual([]);
    expect(await p.itemsOf(opsItems)).toHaveLength(1);
    expect(
      p.computer
        .ran()
        .filter((l) => l?.endsWith(": remove"))
        .sort(),
    ).toEqual(["Plugin gplay: remove", "Plugin wacli: remove"]);
  });

  test("deleting the agent removes its plugins before its tombstone, even with its computer away", async () => {
    const p = await pluginsSetup();
    const view = await p.install("google-play", { serviceAccount: SERVICE_ACCOUNT });
    const ready = await p.settled(view.id);
    await deleteAgent({ db: f.db, pubsub: f.pubsub, hub: null }, f.owner.id, f.org.id, f.agent.id);
    expect(await p.rowOf(view.id)).toBeUndefined();
    expect(await p.itemsOf(ready.vaultItemIds)).toEqual([]);
    const [agent] = await f.db.select().from(schema.agents).where(eq(schema.agents.id, f.agent.id));
    expect(agent?.deletedAt).toBeInstanceOf(Date);
  });
});

describe("the sweep", () => {
  test("a ready plugin is looked at every 6 hours: signed out it is broken, signed in again ready", async () => {
    const p = await pluginsSetup();
    const view = await p.install("whatsapp");
    expect((await p.settled(view.id)).status).toBe("ready");
    // Not yet due.
    expect(await sweepPlugins(p.deps)).toBe(0);

    p.clock.skewMs = 7 * 60 * 60_000;
    p.computer.answers.checked = () => '{"success":true,"data":{"authenticated":false}}\nAGENTES_PLUGIN checked\n';
    expect(await sweepPlugins(p.deps)).toBe(1);
    expect(await p.rowOf(view.id)).toMatchObject({ status: "broken", error: "signed_out" });
    // WhatsApp also syncs, which keeps its linked device alive.
    expect(p.computer.ran().slice(-2)).toEqual(["Plugin wacli: keep", "Plugin wacli: check"]);

    p.clock.skewMs = 14 * 60 * 60_000;
    p.computer.answers.checked = (req) => checked(req);
    expect(await sweepPlugins(p.deps)).toBe(1);
    expect(await p.rowOf(view.id)).toMatchObject({ status: "ready", error: null, account: "+5511999990000" });

    // An offline computer says nothing about the account: looked at again next time.
    p.clock.skewMs = 21 * 60 * 60_000;
    p.computer.s.online = false;
    const calls = p.computer.calls.length;
    expect(await sweepPlugins(p.deps)).toBe(1);
    expect(await p.rowOf(view.id)).toMatchObject({ status: "ready" });
    expect(p.computer.calls.length).toBe(calls);
  });

  test("an install left mid-way that nobody drives is picked up again", async () => {
    const p = await pluginsSetup();
    const view = await p.install("whatsapp");
    await p.settled(view.id);
    // As a replica that went away mid-step leaves it: its lease over, a minute ago.
    const past = new Date(Date.now() - 2 * 60_000);
    await f.db
      .update(agentPlugins)
      .set({ status: "installing", step: "check", leaseUntil: past, updatedAt: past, account: null })
      .where(eq(agentPlugins.id, view.id));
    expect(await sweepPlugins(p.deps)).toBe(1);
    expect(await p.rowOf(view.id)).toMatchObject({ status: "ready", account: "+5511999990000", leaseUntil: null });
    // One that another replica holds is left to it.
    const held = new Date(Date.now() + 5 * 60_000);
    await f.db
      .update(agentPlugins)
      .set({ status: "installing", step: "check", leaseUntil: held, updatedAt: past })
      .where(eq(agentPlugins.id, view.id));
    expect(await sweepPlugins(p.deps)).toBe(0);
    await drivePlugin(p.deps, view.id);
    expect((await p.rowOf(view.id))?.status).toBe("installing");
  });
});

/** Views carry no secret: what a plugin's screen gets is only what it shows. */
test("a view's detail is only what the screen shows", async () => {
  const p = await pluginsSetup();
  const view = await p.install("google-play", { serviceAccount: SERVICE_ACCOUNT });
  await p.settled(view.id);
  await f.db
    .update(agentPlugins)
    .set({ detail: { keys: { serviceAccount: "GPLAY_SERVICE_ACCOUNT_DEV" }, state: "s", seen: 3, email: "a@b.c" } })
    .where(eq(agentPlugins.id, view.id));
  const shown: PluginInstallView = await getPlugin(p.deps, f.owner.id, f.org.id, view.id);
  expect(shown.detail).toEqual({ email: "a@b.c" });
});
