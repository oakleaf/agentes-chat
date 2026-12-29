import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { en as enStrings, ptBR, resources } from "@agenteschat/i18n";
import i18next, { type TFunction } from "i18next";
import { ApiError, createFileRequester, createRequester, invitationQuery, NetworkError } from "../src/index";
import {
  authErrorText,
  cancelledReturn,
  deviceFailure,
  errorText,
  hasWordsFor,
  loginStartErrorText,
  noAnswer,
  oauthReturnText,
  saveErrorText,
  sendFailureOf,
  sendFailureText,
  sendNeedsEdit,
  sendWaits,
  signInRefusalText,
  vaultConnectRefusal,
  wikiGitError,
} from "../src/lib/errors";
import { clippedHeight, LONG_MESSAGE, MAX_MESSAGE_LENGTH, tooLongToSend } from "../src/lib/message-length";

const failure = new TypeError("Failed to fetch");
const unreachable = async () => {
  throw failure;
};

describe("a request that got no answer", () => {
  test("is a NetworkError with fetch's words and fetch's error as its cause, still a TypeError", async () => {
    const request = createRequester({ fetch: unreachable });
    const error = await request("/api/app/me").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NetworkError);
    expect(error).toBeInstanceOf(TypeError);
    expect((error as NetworkError).message).toBe("Failed to fetch");
    expect((error as NetworkError).cause).toBe(failure);
    // A message that waits for the connection still does.
    expect(sendWaits(error)).toBe(true);
    const files = createFileRequester({ fetch: unreachable });
    expect(await files.upload("/x", new FormData()).catch((e: unknown) => e)).toBeInstanceOf(NetworkError);
    expect(await files.blob("/x").catch((e: unknown) => e)).toBeInstanceOf(NetworkError);
  });

  test("the phone's fetch (Expo's) says it as a plain Error: a NetworkError too, so a message waits instead of failing", async () => {
    const offline = new Error("fetch failed: The Internet connection appears to be offline.");
    const unanswered = async () => {
      throw offline;
    };
    const error = await createRequester({ fetch: unanswered })("/x", { json: { body: "oi" } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NetworkError);
    expect((error as NetworkError).cause).toBe(offline);
    expect(sendWaits(error)).toBe(true);
    expect(noAnswer(error)).toBe(true);
    const files = createFileRequester({ fetch: unanswered });
    expect(await files.upload("/x", new FormData()).catch((e: unknown) => e)).toBeInstanceOf(NetworkError);
    // Its stop of a request the app stopped reads the same: it stays a stop.
    const stopped = new Error("fetch failed: The operation was aborted.");
    const stop = new AbortController();
    stop.abort();
    const request = createRequester({
      fetch: async () => {
        throw stopped;
      },
    });
    expect(await request("/x", { json: {}, signal: stop.signal }).catch((e: unknown) => e)).toBe(stopped);
    // Any other throw of the phone's is no network failure.
    const broken = new Error("Unsupported FormDataPart implementation");
    const failing = createRequester({
      fetch: async () => {
        throw broken;
      },
    });
    expect(await failing("/x", { json: {} }).catch((e: unknown) => e)).toBe(broken);
  });

  test("a request the app stopped stays what it was", async () => {
    const stopped = new DOMException("The operation was aborted.", "AbortError");
    const request = createRequester({
      fetch: async () => {
        throw stopped;
      },
    });
    expect(await request("/x").catch((e: unknown) => e)).toBe(stopped);
  });

  test("deviceFailure: the phone's own throws, never the server's answer, the network or a stop", () => {
    expect(deviceFailure(new Error("Unsupported FormDataPart implementation"))).toBe(true);
    expect(deviceFailure(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(true);
    expect(deviceFailure(new TypeError("Network request failed"))).toBe(false);
    expect(deviceFailure(new Error("fetch failed: The Internet connection appears to be offline."))).toBe(false);
    expect(deviceFailure(new NetworkError(new Error("no answer in 5000 ms")))).toBe(false);
    expect(deviceFailure(new ApiError(500, "internal_error", "Something went wrong on our side"))).toBe(false);
    expect(deviceFailure(new ApiError(413, "file.too_large", "Too large"))).toBe(false);
    expect(deviceFailure(new DOMException("stopped", "AbortError"))).toBe(false);
  });

  test("noAnswer: none at all, or only the proxy's; never the server's own refusal or a bug", () => {
    expect(noAnswer(new NetworkError(new TypeError("Load failed")))).toBe(true);
    for (const status of [502, 503, 504, 520, 522, 524]) {
      expect(noAnswer(new ApiError(status, `http_${status}`, "Bad Gateway"))).toBe(true);
    }
    // The server's own 503 says why (a computer that can't take it now).
    expect(noAnswer(new ApiError(503, "machine.target_offline", "That computer is offline"))).toBe(false);
    expect(noAnswer(new ApiError(500, "internal_error", "Something went wrong on our side"))).toBe(false);
    expect(noAnswer(new ApiError(404, "not_found", "Not found"))).toBe(false);
    expect(noAnswer(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(false);
    expect(noAnswer(undefined)).toBe(false);
  });
});

/** `useTranslation`'s `t` in `lng`: the key itself, for the words to check. */
const tIn = (lng: string) => Object.assign((key: string) => key, { lng }) as unknown as TFunction;
const pt = tIn("pt-BR");
const en = tIn("en");

/** The browser offline while `run` runs (React Native says nothing: never offline). */
function offline<T>(run: () => T): T {
  const own = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: false } });
  try {
    return run();
  } finally {
    if (own) Object.defineProperty(globalThis, "navigator", own);
    else delete (globalThis as { navigator?: unknown }).navigator;
  }
}

describe("a computer that couldn't start an AI account's sign-in", () => {
  const t = ((key: string, o?: Record<string, unknown>) => `${key} ${JSON.stringify(o ?? {})}`) as unknown as TFunction;
  test("Claude's login it can't run yet says to wait; one off says how to connect again; the computer's words stay out", () => {
    const params = { computer: "MacBook" };
    expect(errorText(t, new ApiError(409, "account.claude_login_starting", "x", params))).toMatch(
      /^agentPage\.work\.brain\.add\.notReady .*"computer":"MacBook"/,
    );
    expect(errorText(t, new ApiError(409, "account.claude_login_off", "x", params))).toMatch(
      /^agentPage\.work\.brain\.add\.loginOff .*"computer":"MacBook"/,
    );
    expect(errorText(t, new ApiError(503, "machine.internal", "spawn /usr/bin/claude ENOENT"))).toBe(
      "common.ourSide {}",
    );
  });
  test("a CLI that is missing, couldn't be fetched or gave no link says which, with its name and the computer's", () => {
    const params = { program: "Codex", computer: "MacBook" };
    for (const [code, key] of [
      ["account.cli_missing", "errors.machine.signInCliMissing"],
      ["account.cli_no_link", "errors.machine.signInNoLink"],
      ["account.cli_offline", "connectAi.cliFetch.failed.offline"],
      ["account.cli_hash_mismatch", "connectAi.cliFetch.failed.hash_mismatch"],
      ["account.cli_no_build", "connectAi.cliFetch.failed.no_build"],
      ["account.cli_disk_full", "connectAi.cliFetch.failed.disk_full"],
      ["account.cli_not_fetched", "connectAi.cliFetch.failed.failed"],
    ] as const) {
      const said = loginStartErrorText(t, new ApiError(409, code, "x", params), "MacBook");
      expect(said.split(" ")[0]).toBe(key);
      expect(said).toContain('"program":"Codex"');
      expect(said).toContain('"computer":"MacBook"');
    }
  });
  test("every language has both lines", () => {
    for (const lng of Object.keys(resources)) {
      const instance = i18next.createInstance();
      void instance.init({ lng, fallbackLng: false, resources, initAsync: false });
      for (const key of ["agentPage.work.brain.add.notReady", "agentPage.work.brain.add.loginOff"])
        expect(instance.exists(key)).toBe(true);
    }
  });
});

describe("a failed request in the person's words (errorText)", () => {
  test("no answer: offline, else the server out of reach; never fetch's or the proxy's own words", () => {
    const network = new NetworkError(new TypeError("Failed to fetch"));
    const proxy = new ApiError(502, "http_502", "Bad Gateway");
    for (const t of [pt, en]) {
      expect(errorText(t, network)).toBe("common.unreachable");
      expect(errorText(t, proxy)).toBe("common.unreachable");
      expect(errorText(t, new ApiError(530, "http_530", ""))).toBe("common.unreachable");
      expect(offline(() => errorText(t, network))).toBe("common.offline");
      expect(offline(() => errorText(t, proxy))).toBe("common.offline");
    }
  });

  test("a host the server couldn't resolve says the server couldn't, and names both allow-lists", () => {
    const lang = (lng: string) => {
      const instance = i18next.createInstance();
      void instance.init({ lng, fallbackLng: "en", resources, initAsync: false });
      return instance.t;
    };
    const unresolved = new ApiError(400, "url.not_found", "Couldn't find git.corp.example", {
      host: "git.corp.example",
    });
    expect(errorText(lang("en"), unresolved)).toBe(enStrings.errors.said.hostNotFound);
    expect(errorText(lang("pt-BR"), unresolved)).toBe(ptBR.errors.said.hostNotFound);
    const internal = new ApiError(400, "url.internal", "This address points to an internal network", {
      host: "git.corp.example",
    });
    expect(errorText(lang("en"), internal)).toBe(enStrings.errors.said.privateNetwork);
    expect(errorText(lang("pt-BR"), internal)).toBe(ptBR.errors.said.privateNetwork);
  });

  test("a 500 says it failed on our side in both languages, never the server's own line", () => {
    const error = new ApiError(500, "internal_error", "Something went wrong on our side");
    expect(errorText(pt, error)).toBe("common.ourSide");
    expect(errorText(en, error)).toBe("common.ourSide");
  });

  test("package conflicts name the resource and Drive links explain the next step in the person's language", () => {
    const instance = i18next.createInstance();
    void instance.init({ lng: "pt-BR", resources, initAsync: false, interpolation: { escapeValue: false } });
    const say = (status: number, code: string, params?: Record<string, unknown>) =>
      errorText(instance.t, new ApiError(status, code, "Server fallback", params), "pt-BR");
    for (const code of ["agent_package.column", "agent_package.skill"]) {
      expect(say(409, code, { name: "roteiro" })).toBe(ptBR.agentPackage.conflict.replace("{{name}}", "roteiro"));
    }
    expect(say(409, "agent_package.changed")).toBe(ptBR.agentPackage.changed);
    expect(say(409, "agent_package.closed")).toBe(ptBR.agentPackage.closed);
    expect(say(409, "drive.link_changed")).toBe(ptBR.publicLink.review);
    expect(say(404, "drive.link_unavailable")).toBe(ptBR.publicLink.unavailable);
  });

  test("the only owner whose others are all outside collaborators hears the way out that works", () => {
    const refusal = (onlyOutside: boolean) =>
      new ApiError(409, "sole_owner", "You are the only owner", { organizations: ["Acme"], onlyOutside });
    expect(errorText(pt, refusal(true))).toBe("errors.said.soleOwnerOutside");
    expect(errorText(pt, refusal(false))).toBe("errors.said.soleOwner");
  });

  test("a computer that can't take it: offline, paused, too slow or commands off in words; its own refusal as said", () => {
    expect(errorText(pt, new ApiError(409, "machine.offline", "Mac is offline", { name: "Mac" }))).toBe(
      "errors.machine.offline",
    );
    expect(errorText(pt, new ApiError(409, "machine.paused", "Mac is paused", { name: "Mac" }))).toBe(
      "errors.machine.paused",
    );
    expect(errorText(pt, new ApiError(503, "machine.timeout", "the computer Mac did not answer in time"))).toBe(
      "errors.machine.timeout",
    );
    expect(errorText(pt, new ApiError(503, "machine.exec_disabled", "Commands are off"))).toBe(
      "errors.mission.execDisabled",
    );
    const own = "This folder is outside the folders this agent may use.";
    expect(errorText(pt, new ApiError(503, "machine.not_allowed", own))).toBe(own);
  });

  test("a workspace on hold says so and where to bring it back, never a plain 'not now'", () => {
    expect(errorText(pt, new ApiError(409, "workspace_paused", "This workspace is paused"))).toBe("errors.org.paused");
    // The phone has no hold banner, so the line itself says who brings it back.
    expect(ptBR.errors.org.paused).toContain("Quem administra o workspace pode reativá-lo");
    expect(ptBR.errors.org.paused).not.toMatch(/aviso|banner|suporte|[;"“”]/);
  });

  test("a budget or a missing key in the person's words, naming the provider when the server does", () => {
    expect(errorText(pt, new ApiError(402, "budget_exceeded", "This agent has used its monthly budget"))).toBe(
      "agentPage.activity.errors.budget_exceeded",
    );
    const missing = "Add an API key for OpenAI in the workspace settings";
    expect(errorText(pt, new ApiError(400, "missing_credential", missing, { provider: "OpenAI" }))).toBe(
      "agentPage.activity.errors.missing_credential",
    );
    expect(errorText(pt, new ApiError(400, "missing_credential", missing))).toBe(missing);
  });

  test("a 403: a code's own line, else that they can't; never the server's words or an 'ask an admin' guess", () => {
    const why = "Only the channel's creator or an admin can add members";
    expect(errorText(pt, new ApiError(403, "channel.members_forbidden", why))).toBe("errors.channel.membersForbidden");
    expect(errorText(pt, new ApiError(403, "account.not_owner", "Only the account's owner can rename it"))).toBe(
      "errors.account.notOwner",
    );
    expect(errorText(pt, new ApiError(403, "run.cancel_forbidden", "x"))).toBe("errors.run.cancelForbidden");
    expect(errorText(pt, new ApiError(403, "channel.post_denied", "x"))).toBe("channel.perms.readOnlyComposer");
    expect(errorText(pt, new ApiError(403, "forbidden", why))).toBe("common.notAllowed");
    expect(errorText(pt, new ApiError(403, "agent.no_words_yet", "This agent can't be added to a channel"))).toBe(
      "common.notAllowed",
    );
    expect(errorText(pt, new ApiError(403, "bad_origin", "Cross-origin request refused"))).toBe("common.notAllowed");
  });

  test("a 413 with no code of its own says the request was too big, with the caller's limit when it has one", () => {
    expect(errorText(pt, new ApiError(413, "too_large", "The request is too large"))).toBe("errors.tooLarge");
    // A proxy's own page in front of the server: no code at all.
    expect(errorText(pt, new ApiError(413, "http_413", "Payload Too Large"))).toBe("errors.tooLarge");
    expect(errorText(pt, new ApiError(413, "too_large", "x"), "pt-BR", { maxMb: 56 })).toBe("errors.tooLargeMax");
    // The Drive's own code keeps its own words.
    expect(errorText(pt, new ApiError(413, "artifact.file_too_large", "x"), "pt-BR", { maxMb: 56 })).toBe(
      "errors.artifact.fileTooLarge",
    );
  });

  test("a runner's internal failure is for the log: the person reads it's on our side", () => {
    expect(errorText(pt, new ApiError(503, "machine.internal", "ENOENT: no such file"))).toBe("common.ourSide");
  });

  test("a 4xx the app doesn't know: the server's own words in English, a plain line in any other language", () => {
    const error = new ApiError(409, "thing.busy", "That thing is busy right now.");
    expect(errorText(en, error)).toBe("That thing is busy right now.");
    const lang = (lng: string) => {
      const instance = i18next.createInstance();
      void instance.init({ lng, fallbackLng: "en", resources, initAsync: false });
      return instance.t;
    };
    expect(errorText(lang("en"), error)).toBe("That thing is busy right now.");
    expect(errorText(lang("pt-BR"), error)).toBe(ptBR.errors.said.conflict);
    expect(errorText(lang("pt-BR"), new ApiError(400, "thing.bad", "Bad thing"))).toBe(ptBR.errors.said.input);
    const card = new ApiError(400, "card.not_applicable", "At most 5 agents");
    expect(errorText(lang("pt-BR"), card)).toBe(ptBR.errors.said.card);
    expect(errorText(lang("en"), card)).toBe("At most 5 agents");
    expect(errorText(lang("pt-BR"), new ApiError(404, "thing.gone", "No thing"))).toBe(ptBR.errors.said.gone);
    expect(errorText(lang("pt-BR"), new ApiError(503, "machine.busy", "Busy computer"))).toBe(
      ptBR.errors.said.computer,
    );
    // Codes the app knows, 413 and 403 say what they always said.
    expect(errorText(pt, new ApiError(403, "forbidden", ""))).toBe("common.notAllowed");
    expect(errorText(pt, new ApiError(429, "rate_limited", "Slow down"))).toBe("common.tooMany");
  });

  test("Update now on a widget whose run waits says what for, in the reader's language", () => {
    const lang = (lng: string) => {
      const instance = i18next.createInstance();
      void instance.init({ lng, fallbackLng: "en", resources, initAsync: false });
      return instance.t;
    };
    const waiting = (params: Record<string, unknown>) =>
      new ApiError(409, "widget.waiting", "Its run waits for its plan, budget or computer", params);
    const budget = waiting({ code: "budget", source: "budget", resetsAt: null, agentName: "Theo" });
    expect(errorText(lang("en"), budget)).toBe("Waiting a moment for Theo's budget");
    expect(errorText(lang("pt-BR"), budget)).toBe("Esperando um instante pelo orçamento de Theo");
    expect(errorText(lang("en"), waiting({ code: "computer", source: null, resetsAt: null, agentName: "Theo" }))).toBe(
      "Waiting for Theo's computer",
    );
    // A limit of its model alone names the model and what it needs, never the plan's reset.
    const region = waiting({ code: "plan_limit", source: "plan", scope: "region", model: "DeepSeek V4 Pro" });
    expect(errorText(lang("en"), region)).toStartWith("DeepSeek V4 Pro needs the Global region turned on in OpenCode");
    expect(errorText(lang("en"), waiting({ code: "busy", agentName: "Theo" }))).toBe(
      "Waiting for room on Theo's computer",
    );
  });

  test("a field the server's validator refused reads by its kind in every language, never the validator's English", () => {
    const lang = (lng: string) => {
      const instance = i18next.createInstance();
      void instance.init({ lng, fallbackLng: "en", resources, initAsync: false });
      return instance.t;
    };
    const refused = (message: string, params?: Record<string, unknown>) =>
      new ApiError(400, "invalid_request", message, params);
    const long = refused("context: Too big: expected string to have <=20000 characters", {
      field: "context",
      issue: "too_long",
      max: 20000,
    });
    expect(errorText(lang("en"), long)).toBe(enStrings.errors.said.tooLong);
    expect(errorText(lang("pt-BR"), long)).toBe(ptBR.errors.said.tooLong);
    expect(errorText(lang("en"), refused("name: Too small", { field: "name", issue: "missing" }))).toBe(
      enStrings.errors.said.fillIn,
    );
    expect(errorText(lang("en"), refused("ids: Too big", { field: "ids", issue: "too_many", max: 50 }))).toBe(
      enStrings.errors.said.tooMany,
    );
    expect(errorText(lang("en"), refused("x: Invalid input", { field: "x", issue: "invalid" }))).toBe(
      enStrings.errors.said.input,
    );
    // A refusal the server wrote for people, with no field named, keeps its words in English.
    expect(errorText(lang("en"), refused("That column does not exist"))).toBe("That column does not exist");
    // Something gone says so plainly in English too: the server's "Agent not found" says nothing to do.
    expect(errorText(lang("en"), new ApiError(404, "not_found", "Agent not found"))).toBe(enStrings.errors.said.gone);
  });

  test("Better Auth's refusals a person meets on sign-up say what happened, never the plain line", () => {
    const instance = i18next.createInstance();
    void instance.init({ lng: "pt-BR", fallbackLng: "en", resources, initAsync: false });
    const said = (status: number, code: string) => authErrorText(instance.t, { status, code, message: code });
    expect(said(422, "USER_ALREADY_EXISTS")).toBe(ptBR.auth.refused.linked);
    expect(said(422, "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL")).toBe(ptBR.auth.refused.linked);
    expect(said(400, "PASSWORD_TOO_SHORT")).toBe(ptBR.auth.passwordHelp);
    expect(said(400, "INVALID_PASSWORD")).toBe(ptBR.errors.reauth.password);
  });

  test("anything that isn't the server's answer: common.unknownError, never its own message", () => {
    const bug = new TypeError("Cannot read properties of undefined (reading 'id')");
    expect(errorText(en, bug)).toBe("common.unknownError");
    expect(errorText(en, new Error("Load failed"))).toBe("common.unknownError");
    expect(errorText(en, "boom")).toBe("common.unknownError");
  });

  test("a sign-in that got no answer (status 0, or only the proxy's) says so; another refusal as errorText does", () => {
    const none = { status: 0, code: "network", message: "" };
    expect(authErrorText(pt, none)).toBe("common.unreachable");
    expect(offline(() => authErrorText(pt, none))).toBe("common.offline");
    expect(authErrorText(pt, { status: 503, message: "Service Unavailable" })).toBe("common.unreachable");
    expect(authErrorText(en, { status: 403, code: "INVALID_ORIGIN", message: "Invalid origin" })).toBe(
      "Invalid origin",
    );
    expect(authErrorText(pt, { status: 403, code: "INVALID_ORIGIN", message: "Invalid origin" })).toBe(
      "Invalid origin",
    );
    expect(authErrorText(en, { status: 500, message: "Internal Server Error" })).toBe("common.ourSide");
    expect(authErrorText(pt, { status: 429, message: "Too many" })).toBe("auth.tooManyTries");
  });

  test("an invitation that got no answer is asked twice more; an expired one never", () => {
    const retry = invitationQuery({} as never, "tok").retry as (count: number, error: unknown) => boolean;
    const network = new NetworkError(new TypeError("Failed to fetch"));
    expect([0, 1, 2].map((count) => retry(count, network))).toEqual([true, true, false]);
    expect(retry(0, new ApiError(503, "http_503", "Service Unavailable"))).toBe(true);
    expect(retry(0, new ApiError(404, "not_found", "Invitation not found"))).toBe(false);
  });
});

test("a provider's sign-in that didn't finish, by Better Auth's code: what the person can do", () => {
  const said = (code: string) => signInRefusalText(pt, code, true);
  expect(said("access_denied")).toBe("auth.refused.cancelled");
  // An unconfirmed password account's is the app's own words.
  expect(said("account_not_linked")).toBe("auth.unconfirmed");
  for (const code of ["unable_to_link_account", "account_already_linked_to_different_user"])
    expect(said(code)).toBe("auth.refused.linked");
  expect(said("email_does_not_match")).toBe("auth.refused.linked");
  expect([said("email_not_found"), said("email_not_verified")]).toEqual([
    "auth.refused.noEmail",
    "auth.refused.noEmail",
  ]);
  for (const code of [
    "state_mismatch",
    "state_not_found",
    "invalid_code",
    "no_code",
    "please_restart_the_process",
    "invalid_callback_request",
    "nonce_binding_missing",
    "issuer_mismatch",
    "issuer_missing",
  ])
    expect(said(code)).toBe("auth.refused.expired");
  for (const code of [
    "server_error",
    "internal_server_error",
    "unable_to_get_user_info",
    "oauth_provider_not_found",
    "no_callback_url",
  ])
    expect(said(code)).toBe("auth.refused.server");
  for (const code of ["UNKNOWN", "constructor", "__proto__", ""]) expect(said(code)).toBe("auth.refused.other");
  // The codes the app says itself never read Object's own names either.
  expect(errorText(pt, new ApiError(403, "toString", ""))).toBe("common.notAllowed");
});

test("a cancel at the provider is news in the cancel's words, by our callbacks' code or OAuth's own", () => {
  for (const code of ["cancelled", "access_denied"]) {
    expect(cancelledReturn(code)).toBe(true);
    expect(oauthReturnText(pt, code)).toBe("oauthReturn.cancelled");
  }
  for (const code of ["failed", "requested", "connector.unfinished", "server_error", "", null, undefined])
    expect(cancelledReturn(code)).toBe(false);
});

test("a computer that can't connect Claude this way is said in the person's language, not the server's English", () => {
  const said = ((key: string) => key) as unknown as TFunction;
  const refusal = new ApiError(409, "account.method_unsupported", "This computer can't connect Claude this way yet.");
  expect(errorText(said, refusal)).toBe("errors.machine.accountMethodUnsupported");
});

test("a CLI that doesn't run on the computer's system refuses its sign-in in the person's words", () => {
  const instance = i18next.createInstance();
  void instance.init({ lng: "en", resources, initAsync: false });
  const refusal = new ApiError(409, "account.system", "x", { program: "Grok Build", computer: "PC" });
  expect(errorText(instance.t, refusal)).toBe("Grok Build doesn't run on PC's system yet.");
});

test("an agent that doesn't answer this person says whom it answers, in the person's words", () => {
  const instance = i18next.createInstance();
  void instance.init({ lng: "pt-BR", fallbackLng: "en", resources, initAsync: false });
  const only = new ApiError(403, "audience.only", "Ada only replies to Walter and Ana.", {
    agentName: "Ada",
    names: ["Walter", "Ana"],
  });
  expect(errorText(instance.t, only)).toBe("A Ada só responde a Walter e Ana.");
  const nobody = new ApiError(403, "audience.nobody", "Theo isn't replying to anyone right now.", {
    agentName: "Theo",
    names: [],
  });
  expect(errorText(instance.t, nobody)).toBe("O Theo não está respondendo a ninguém agora.");
});

test("a talk ask refused when decided speaks of who asked, not of the decider", () => {
  const instance = i18next.createInstance();
  void instance.init({ lng: "pt-BR", fallbackLng: "en", resources, initAsync: false });
  expect(errorText(instance.t, new ApiError(409, "talk_ask.kept_out", "x"))).toBe(ptBR.talkAsk.errors.keptOut);
  expect(errorText(instance.t, new ApiError(409, "talk_ask.not_audience", "x"))).toBe(ptBR.talkAsk.errors.notAudience);
  const plan = new ApiError(409, "audience.plan_owner_only", "x", { agentId: "a", agentName: "Ada" });
  expect(errorText(instance.t, plan)).toContain("Ada");
});

test("a password manager's refusal to connect: in its own words when the app has them, else as any refusal", () => {
  const instance = i18next.createInstance();
  void instance.init({ lng: "pt-BR", fallbackLng: "en", resources, initAsync: false });
  const refusal = (code: string) => new ApiError(400, `vault.source.${code}`, "The password manager refused this.");
  const own = ptBR.vault.source.onepassword.error;
  expect(vaultConnectRefusal(instance.t, "onepassword", refusal("invalid_input"))).toBe(own.invalid_input);
  expect(vaultConnectRefusal(instance.t, "onepassword", refusal("many_vaults"))).toBe(own.many_vaults);
  expect(vaultConnectRefusal(instance.t, "onepassword", refusal("rate_limited"))).toBe(
    ptBR.errors.vault.source.rateLimited,
  );
  const bitwarden = vaultConnectRefusal(instance.t, "bitwarden", refusal("auth_failed"));
  expect(bitwarden).toBe(ptBR.errors.vault.source.authFailed);
  const ours = new ApiError(500, "internal_error", "Something went wrong on our side");
  expect(vaultConnectRefusal(instance.t, "onepassword", ours)).toBe(errorText(instance.t, ours));
});

test("the right hand refused a place: its own line, never ask an admin", () => {
  const t = ((key: string) => key) as unknown as TFunction;
  const refused = new ApiError(403, "agent.right_hand_permanent", "The team's right hand can't be added to a channel");
  expect(errorText(t, refused)).toBe("errors.rightHand.permanent");
  const computer = new ApiError(
    403,
    "agent.right_hand_computer",
    "The team's right hand always uses the workspace's own computer",
  );
  expect(errorText(t, computer)).toBe("errors.rightHand.computer");
});

test("an AI choice the server refused says which part: the model, the effort or the AI", () => {
  const t = ((key: string) => key) as unknown as TFunction;
  const said = (code: string) => errorText(t, new ApiError(400, code, "Choose another"));
  expect(["brain.invalid_model", "brain.invalid_effort", "brain.invalid"].map(said)).toEqual([
    "errors.brain.invalidModel",
    "errors.brain.invalidEffort",
    "errors.brain.invalid",
  ]);
  expect(saveErrorText(t, new ApiError(400, "brain.invalid_model", "Choose another"))).toBe(
    "errors.brain.invalidModel",
  );
  expect(saveErrorText(t, new Error("offline"))).toBe("agentPage.work.failed");
});

test("a provider refused this server's own OAuth app: what's wrong and who fixes it, never 'try again'", () => {
  const said = (lng: string) => {
    const instance = i18next.createInstance();
    void instance.init({ lng, fallbackLng: "en", resources, initAsync: false });
    const t = instance.t;
    const app = new ApiError(500, "github_app.misconfigured", "GitHub refused this server's GitHub App");
    const linear = { provider: "Linear" };
    const connector = new ApiError(500, "connector.misconfigured", "Linear refused this server's OAuth app", linear);
    // The phone says what finishing answered; the desktop window, by its code and what it names.
    const texts = [errorText(t, app), errorText(t, connector)];
    expect([
      oauthReturnText(t, "github_app.misconfigured"),
      oauthReturnText(t, "connector.misconfigured", linear),
    ]).toEqual(texts);
    return texts;
  };
  expect(said("pt-BR")).toEqual([
    "O app do GitHub está com a chave secreta errada no servidor, então a instalação não conclui. Quem cuida do servidor precisa trocar a chave nas configurações do app.",
    "A conexão com Linear está mal configurada no servidor, então ela não conclui. Quem cuida do servidor precisa trocar a chave nas configurações do app.",
  ]);
  expect(said("en")).toEqual([
    "The GitHub app has the wrong secret key on the server, so the install can't finish. Whoever runs the server needs to replace the key in the app's settings.",
    "The connection to Linear is set up wrong on the server, so it can't finish. Whoever runs the server needs to replace the key in the app's settings.",
  ]);
});

/**
 * Codes that keep the plain line (`untranslatedText`) on purpose: what only an agent or an API client meets, what the
 * form already prevents, or what `restrictionLine` and `limitRefusalText` say before `KNOWN`. A new code a person can
 * hit goes in `KNOWN` instead.
 */
const PLAIN_LINE = new Set([
  // An agent's own email (ADR 0333): the apps show it only to who edits the agent (`canEdit`).
  "agent_mail.not_allowed",
  // A yes to a request that has to be read first, from where it wasn't shown whole: the apps only offer it where it was.
  "approval.read_first",
  // A file changed between an email's card and its send: only the agent reads it, and asks again.
  "artifact.changed_since",
  // An agent's card refused by its values: the server's sentence in English, `errors.said.card` in any other language.
  "card.not_applicable",
  // A right hand's catalog action on a server that didn't pass it what its screen needs: only the agent reads it, and
  // the app's own routes always pass it (`actionServices`).
  "action.no_service",
  // "Pedir para falar" (talk asks): the apps offer the ask only on the person's own message.
  "talk_ask.not_yours",
  // A DM with an agent my roles don't write to: `refusalText` words it, with the agent's name, before `KNOWN`.
  "audience.no_dm",
  // "Usar seus servidores MCP": the switch can't be turned on while its line says why; a key, a server or a computer
  // that isn't there to pick, or the Vault off, the rows don't offer.
  "machine.own_mcp_blocked",
  "machine.own_mcp_invalid",
  "machine.own_mcp_no_computer",
  "machine.own_mcp_vault_off",
  // Calls (ADR 0298): the apps offer a call only in a channel or a DM; the rest only the voice service meets, on its
  // own bridge routes.
  "call.ai",
  "call.hung_up",
  "call.not_here",
  "call.agent_not_in",
  "call.no_model",
  "call.speaker",
  "call.who_failed",
  "call.who_off",
  // A name an agent was asked aloud to invite: only the voice service meets these, and the agent says the line.
  "call.invitee_ambiguous",
  "call.invitee_not_found",
  "call.already_in",
  // Recording a call: the recorder and the voice service meet the token, upload, size and agent-computer codes on
  // their own routes; `recording.already` is adopted by the app as the live recording; a stopped one is gone from the
  // bar.
  "recording.agent_not_in_call",
  "recording.already",
  "recording.not_found",
  "recording.not_uploading",
  "recording.token",
  "recording.too_large",
  // Outside meetings (ADR 0298): the link and what is shown are asked through an agent, which says the refusal in its
  // own words; the rest only the meeting's own page and the voice service meet.
  "meeting.file_kind",
  "meeting.link",
  "meeting.media",
  "meeting.no_controls",
  "meeting.no_screen",
  "meeting.not_recorded",
  "meeting.not_shown",
  "meeting.one_agent",
  "meeting.outside",
  "meeting.token",
  "meeting.unknown",
  "meeting.zoom",
  // The apps offer connecting a Google account only where the server can (`MeetingGoogle.available`).
  "meeting_google.off",
  // Calls' media signaling (`sfu` joins): the device's media engine acts on these (rebuilds, stops, or says the call
  // moved to the person's other device), and a failed join is worded by the apps' own media errors.
  "call.media_busy",
  "call.media_gone",
  "call.media_refused",
  "call.media_replaced",
  "call.media_full",
  // A request its company's door holds, approved from an app that gives no yes there: this app always does.
  "door.elsewhere",
  // Another system's request (ADR 0273): its card offers only its two buttons, which are never refused with this.
  "approval.outside",
  // A brain page read from a run's map (ADR 0272): the app reads the brain's name off the run, never typed.
  "page.brain",
  // A proxy card saved twice (ADR 0262): once saved, the card shows it and has no Save left.
  "proxy.card_saved",
  // A person's open on a computer whose Google Chrome is too old: the address bar words it (`openRefusalKey`), with
  // the computer's name.
  "browser.chrome_outdated",
  // Integration apps (ADR 0251): refusals of the app's own public API and `/mcp`, read by a program, never by the
  // apps (a color comes from the swatches, a new webhook secret is offered only with a webhook); a rate limit says
  // `common.tooMany` by its status.
  "integration.channel_post",
  "integration.channel_read",
  "integration.cursor",
  "integration.color",
  "integration.no_webhook",
  "message.empty",
  "message.forward_thread",
  "rate_limited",
  // A code session (ADR 0215): the apps start one only with words in the field and rename one only to a name, build
  // its git and file requests themselves, never offer removing who must stay, and retry only a failed worktree.
  "code_session.empty",
  "code_session.empty_title",
  "code_session.commit_sha",
  "code_session.file_path",
  "code_session.member_stays",
  "code_session.not_failed",
  // A file's conversation (ADR 0199): the apps start one only on a live file, never offer a task's or a file's
  // conversation to join, leave or rename, and build a message's `liveRef` from the selection themselves.
  "artifact.no_conversation",
  // An audio file's wave: kept by the apps on their own after measuring it, silently, and only for an audio file.
  "artifact.not_audio",
  "artifact.wave_invalid",
  "channel.file_conversation",
  "channel.task_conversation",
  "message.live_ref",
  // The apps offer "Agents reply in threads" only in a regular channel's details (ADR 0214).
  "channel.reply_in_threads",
  // The apps offer Resolve only on a comment with a pin on a picture, a video or a PDF (ADR 0208).
  "message.not_comment",
  // Only an agent writes an SVG picture (ADR 0196 §8): the refusal goes back to its tool call, never to a person.
  "live.svg_invalid",
  // Only an agent writes the markup `add_html` lays out (ADR 0220 §4): the refusal goes back to its tool call.
  "live.html_invalid",
  "live.html_too_large",
  // Only the outside chat surface's service meets these, on its own bridge routes (ADR 0187).
  "surface.approval_gone",
  "surface.busy",
  "surface.choose_place",
  "surface.claim_limit",
  "surface.file_gone",
  "surface.no_option",
  "surface.question_gone",
  "surface.rate_limited",
  "surface.unlinked",
  // A page opened from the outside chat turns the first two into its closing screens (`viewEnd`), and reads only its
  // own view.
  "view.gone",
  "view.done",
  "view.not_allowed",
  // Only the operator API ends an outside collaborator's access (ADR 0191): no person in the apps meets its refusal.
  "outside_access.member",
  // Only the operator API registers the hosts a server answers on (ADR 0194): no person in the apps meets these.
  "host.invalid",
  "host.own",
  "host.too_many",
  "host.needs_https",
  // Only the operator API moves a coding CLI's release (ADR 0327): no person in the apps meets its refusal.
  "unconfirmed",
  // Only an agent names a project by a name that isn't one, and the pickers offer only projects that exist.
  "issue_project.unknown",
  "issue_project.not_found",
  // A portrait's recipe is written by the builder, never typed: a malformed one is a fault of the app, not a choice
  // the person can fix.
  "avatar.portrait",
  // The feedback form says a file's type and size itself before any toast, and takes no more files than it may send
  // (FeedbackDialog).
  "feedback.file_too_large",
  "feedback.file_type",
  "feedback.files_many",
  // Only the landing page's partner form meets these, and it words them itself.
  "invalid_name",
  "invalid_whatsapp",
  // A phone that follows its computer's rule shows the computer's, with no control of its own; only the installer
  // meets a bad connect code.
  "device.follows_host",
  "machine.link_invalid",
  "account.invalid_code",
  "account.invalid_kind",
  "account.invalid_label",
  "account.invalid_plan",
  // "Quem usa" offers only Todos and Só eu: another value is a client fault.
  "account.invalid_serves",
  // The credits switch shows only on a ChatGPT plan: another account is a client fault.
  "account.no_credits",
  // An order's place comes from a drag or Move up and Move down, never typed: a bad one is a client fault.
  "account.invalid_order",
  // A permission comes from its select (Só você … Todos, the roles and people offered): another value is a client fault.
  "account.invalid_permission",
  // The API-key switch sends on or off only.
  "ai.invalid_key_fallback",
  // A workspace change's card offers Apply, Dismiss and Send on only to whom may (`mayApplyCard`).
  "action_card.not_allowed",
  "action_card.not_requester",
  "action_card.unknown",
  "action_card.yours",
  // A plugin an .agentes package asked for (ADR 0301, addendum of 2026-12-15): Lodi's card offers Install only once the
  // package is in, and only on the rows the package asked for (`packagePluginRows`).
  "agent_package.not_installed",
  "agent_package.plugin",
  // What the sender leaves out and edits in the review (ADR 0301, addendum of 2026-12-17): the review sends only what
  // the package holds and keeps the last agent's box, so other choices are a client fault.
  "agent_package.choices",
  // Every "Responde a" picker and drag offers only what `mayReportTo` allows, the server's own rules.
  "agent.reports_to",
  "agent_proposal.yours",
  "analytics.connector",
  "analytics.range",
  "approval_cover.self",
  "auth",
  "brain.invalid_context",
  "brain.invalid_speed",
  "brain.right_hand_account",
  "browser.not_allowed",
  "browser_profile.machine",
  "browser_profile.system_mode",
  "canceled",
  "channel.invalid_name",
  "channel.leave_kind",
  "channel.mute_dm",
  "claude_auth.invalid",
  "claude_auth.unknown_org",
  "connector.key_too_short",
  // A one-click connection is never offered "Passar para a equipe" (`connectionActs`), so only an API client meets this.
  "connector.move_one_click",
  "connector.sensitive_tool",
  "context.changes_permissions",
  "database.action",
  "database.daily_cap",
  "database.invalid_column",
  "database.invalid_table",
  "database.timeout",
  "early_access.used",
  "endpoint.model_id",
  "endpoint.prices",
  "endpoint.style",
  // The onboarding keeps the first delivery only of the agent it just made for the person (ADR 0264).
  "first_delivery.not_yours",
  // The GitHub App: installing is offered only where the server has it, and the manifest's failure comes back as
  // `github_app_error=failed` on the page it returns to.
  "github_app.manifest_failed",
  "github_app.not_configured",
  "import.file_path",
  "import.secret_file",
  "import.too_many_items",
  "invalid_cursor",
  "invalid_request",
  // The invite dialog offers only what may go, and words a chip refused in a race by its params (`why`).
  "invitation.agent",
  "invitation.channel",
  // The link's choices offer only these lists' values.
  "invite_link.choice",
  "machine.access_nothing",
  "machine.device_not_found",
  "machine.host_none",
  "machine.move_no_agents",
  "mail.action",
  "mail.daily_send_cap",
  "mail.no_password",
  "mail.not_reconnectable",
  "mail.preset",
  "mail.window_days",
  "message.attachment_not_found",
  "mission.bad_path",
  "mission.invalid_command_approval",
  "mission.invalid_decision",
  "mission.invalid_delivery",
  "mission.invalid_executor",
  "mission.invalid_findings",
  "mission.invalid_plan",
  "mission.invalid_review",
  "mission.not_started",
  "mission.rate_limited",
  "mission.too_many_decisions",
  "mission.worktree_not_failed",
  "not_member",
  "notifications.bad_cursor",
  "org.members_full",
  "proposal.yours",
  "provisioning.ready",
  "query",
  "request_expired",
  "request_unknown",
  "request_used",
  // Only the operator API's reveal door and its replies refuse with these (ADR 0056): no person in the apps meets them.
  "reveal.limit_day",
  "reveal.limit_minute",
  "reveal.limit_request",
  "reveal.limit_untold",
  "reveal.limit_workspace",
  "reveal.no_email",
  "reveal.no_error",
  "reveal.request_old",
  "right_hand.missing",
  "right_hand_approvals.budget",
  // "Quem pode" sends only the rows and steps the cargo page draws (`areaRows`, `rowMax`): another is a client fault.
  "role.level_invalid",
  "role.row_unknown",
  "routine.action_always_asks",
  "routine.action_invalid",
  "routine.connector_hook",
  // A routine's script (ADR 0317): the apps offer its code only where the routine's view carries its summary, which
  // the server leaves out for whoever may not read the routine's instructions.
  "routine.script_hidden",
  "routine.unknown_event",
  "routine.webhook_rate_limited",
  "schedule.invalid_count",
  "schedule.invalid_interval",
  "schedule.invalid_month",
  "schedule.invalid_month_day",
  "schedule.invalid_position",
  "schedule.invalid_weekday",
  "schedule.position_needs_month",
  "schedule.unknown_freq",
  "schedule.unknown_timezone",
  "setup.invalid",
  // Sua conta offers Unlink only on a provider that is linked.
  "sign_in.not_linked",
  "skill.auto_update_owner_gone",
  "skill.duplicate_path",
  "skill.no_dismissed_update",
  "skill.nothing_to_undo",
  "speech_key_invalid",
  "stale_cursor",
  "start.channel_unknown",
  "storage.daily_full",
  "storage.full",
  "storage.invalid_bucket",
  "team_week.no_skip",
  "team_week.own_path",
  "timeout",
  "tls",
  "too_many",
  "unknown",
  "unreachable",
  "upload.wrong_machine",
  "voice.bad_type",
  "voice.client_id_required",
  "widget.already_updated",
  "widget.failed_why",
  "widget.not_this_run",
  "widget.read_changed",
  "wiki.no_free_slug",
  // Clips (ADR 0293): only an agent's `generate_video` meets these, and it tells the people in its own words.
  "videos.frame",
  "videos.model",
  "videos.model_unavailable",
  "videos.no_model",
  "videos.too_many",
]);

/** Every code the server refuses with: `new XError(message, "code")`. */
function serverCodes() {
  const root = join(import.meta.dir, "../..");
  const roots = [join(root, "engine/src"), join(root, "adapters/src"), join(root, "../apps/server/src")];
  const coded =
    /new\s+\w*Error\(\s*(?:"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|[\w.]+(?:\([^)]*\))?)\s*,\s*"([a-z_][a-z_0-9.-]*)"/g;
  const codes = new Set<string>();
  for (const dir of roots)
    for (const file of readdirSync(dir, { recursive: true }) as string[]) {
      if (!file.endsWith(".ts")) continue;
      for (const m of readFileSync(join(dir, file), "utf8").matchAll(coded)) codes.add(m[1] ?? "");
    }
  return [...codes].sort();
}

test("manual and scheduled wiki sync failures use the same local words, even for an unfamiliar Git code", () => {
  for (const [lng, words] of [
    ["pt-BR", ptBR],
    ["en", enStrings],
  ] as const) {
    const t = i18next.createInstance();
    void t.init({ lng, resources, initAsync: false, interpolation: { escapeValue: false } });
    for (const [code, expected] of [
      ["wiki.git_push_failed", words.wiki.gitSync.pushError],
      ["wiki.git_conflict_changed", words.wiki.gitSync.changed],
      ["wiki.git_auth_required", words.wiki.gitSync.noConnection],
      ["wiki.git_unknown", words.wiki.gitSync.syncFailed],
    ] as const) {
      expect(errorText(t.t, new ApiError(400, code, "Server message"), lng)).toBe(expected);
      expect(wikiGitError(t.t, code)).toBe(expected);
    }
    expect(wikiGitError(t.t, "toString")).toBe(words.wiki.gitSync.syncFailed);
    expect(wikiGitError(t.t, "org.resetting")).toBe(words.wiki.gitSync.syncFailed);
    const reset = new ApiError(409, "org.resetting", "Reset in progress", { name: "Acme" });
    expect(errorText(t.t, reset, lng)).toBe(words.resetOrg.resetting.replace("{{name}}", "Acme"));
  }
});

describe("a message past the length limit", () => {
  const tooLong = new ApiError(400, "message.too_long", "Message is longer than 100000 characters", {
    length: 120_000,
    max: 100_000,
  });

  test("the client's limit is the server's", () => {
    const engine = readFileSync(join(import.meta.dir, "../../engine/src/messages.ts"), "utf8");
    const server = Number(/export const MAX_MESSAGE_LENGTH = ([\d_]+);/.exec(engine)?.[1]?.replace(/_/g, ""));
    expect(server).toBe(MAX_MESSAGE_LENGTH);
    expect(tooLongToSend("x".repeat(MAX_MESSAGE_LENGTH))).toBe(false);
    expect(tooLongToSend(` ${"x".repeat(MAX_MESSAGE_LENGTH)} `)).toBe(false);
    expect(tooLongToSend("x".repeat(MAX_MESSAGE_LENGTH + 1))).toBe(true);
  });

  test("the refusal says both sizes in the person's numbers and the way out", () => {
    const t = i18next.createInstance();
    void t.init({ lng: "pt-BR", resources, initAsync: false, interpolation: { escapeValue: false } });
    const said = errorText(t.t, tooLong, "pt-BR");
    expect(said).toBe("A mensagem tem 120.000 caracteres e o limite é 100.000. Envie o texto como arquivo.");
  });

  test("a failed row keeps the server's refusal and says it later; with none kept, that something went wrong", () => {
    const kept = sendFailureOf(tooLong);
    expect(kept).toEqual({ status: 400, code: "message.too_long", message: tooLong.message, params: tooLong.params });
    expect(sendFailureOf(new TypeError("Failed to fetch"))).toBeUndefined();
    const t = i18next.createInstance();
    void t.init({ lng: "pt-BR", resources, initAsync: false, interpolation: { escapeValue: false } });
    expect(sendFailureText(t.t, kept, "pt-BR")).toBe(
      "Não enviada. A mensagem tem 120.000 caracteres e o limite é 100.000. Envie o texto como arquivo.",
    );
    expect(sendFailureText(t.t, sendFailureOf(new ApiError(500, "internal_error", "x")))).toBe(
      `Não enviada. ${ptBR.common.ourSide}`,
    );
    expect(sendFailureText(t.t, undefined)).toBe("Não enviada. Algo deu errado.");
    expect(sendNeedsEdit(kept)).toBe(true);
    expect(sendNeedsEdit(undefined)).toBe(false);
  });

  test("a voice take past today's limit says so on its row, never a plain 'too many tries'", () => {
    const t = i18next.createInstance();
    void t.init({ lng: "pt-BR", resources, initAsync: false, interpolation: { escapeValue: false } });
    for (const code of ["voice_limit", "voice.limit"])
      expect(sendFailureText(t.t, sendFailureOf(new ApiError(429, code, "Too many voice messages")), "pt-BR")).toBe(
        `Não enviada. ${ptBR.voice.limit}`,
      );
  });

  test("a message shows whole up to a height, then clipped well short of it", () => {
    expect(clippedHeight(LONG_MESSAGE.over)).toBeNull();
    expect(clippedHeight(LONG_MESSAGE.over + 1)).toBe(LONG_MESSAGE.shows);
    expect(LONG_MESSAGE.over - LONG_MESSAGE.shows).toBeGreaterThanOrEqual(120);
  });
});

describe("every refusal has words", () => {
  const codes = serverCodes();

  test("the scan finds the server's codes", () => {
    expect(codes.length).toBeGreaterThan(300);
    expect(codes).toContain("mission.tasks_live");
  });

  test("a new code needs a line in KNOWN, or a place on the plain-line list", () => {
    expect(codes.filter((code) => !hasWordsFor(code) && !PLAIN_LINE.has(code))).toEqual([]);
  });

  test("the plain-line list holds nothing gone or worded since", () => {
    expect([...PLAIN_LINE].filter((code) => !codes.includes(code) || hasWordsFor(code))).toEqual([]);
  });
});
