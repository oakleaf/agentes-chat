import { cancelledReturn, oauthReturnText } from "@agenteschat/client/lib/errors";
import { appNameOf } from "@agenteschat/client/lib/tool-labels";
import type { TFunction } from "i18next";
import type { ToastStore } from "./toast";

/** The server's callbacks say why a provider's return didn't connect in these parameters (a code, never words). */
const OAUTH_ERRORS = ["connector_error", "github_app_error", "github_link_error", "signin_link_error"];

/**
 * What GitHub's return did (`?github_app=`): the agentes.chat app installed (`connected`: the workspace's first GitHub),
 * or the server's own app made.
 */
const GITHUB_APP_DONE = {
  installed: "githubApp.installed",
  connected: "githubApp.installed",
  created: "githubApp.server.created",
} as const;

/**
 * The Google account Lodi knows the person by in meetings, among the connectors' returns: no app of theirs. Mirror:
 * `MEETING_GOOGLE_STATE` in packages/engine/src/calls/google-link.ts.
 */
export const MEETING_GOOGLE = "meeting-google";

/**
 * The code a callback's return is said by: its own, or for `misconfigured` (a provider refused this server's own app)
 * the API's, the GitHub App's or a connector's. The address names the connector by its id (`connector`): only a name
 * the app knows is said, any other keeps the plain "couldn't connect".
 */
function returnCode(
  param: string,
  code: string,
  connector: string | null,
): { code: string; params?: { provider: string } } {
  if (code !== "misconfigured") return { code };
  if (param === "github_app_error" || param === "github_link_error") return { code: "github_app.misconfigured" };
  const provider = appNameOf(connector ?? "");
  return provider ? { code: "connector.misconfigured", params: { provider } } : { code: "failed" };
}

/**
 * What a provider's return said in the address, as a toast once the app opens, on whatever page it lands: why a
 * connector or the GitHub App didn't connect (a cancel at the provider, and that the GitHub account's owner was asked
 * to install, are news, not errors), that the GitHub App was installed or made or the meetings' Google account
 * connected, and Gmail's or Outlook's failure that found no workspace (`/?mail=failed`). Takes only its own parameters
 * out of the address.
 */
export function showReturnNotices(t: TFunction, show: ToastStore["show"], location: Location = window.location) {
  const url = new URL(location.href);
  showNoticesIn(t, show, url);
  const next = url.pathname + url.search + url.hash;
  if (next !== location.pathname + location.search + location.hash) window.history.replaceState(null, "", next);
}

/** What `url`'s parameters say, as toasts; takes them out of `url`. */
export function showNoticesIn(t: TFunction, show: ToastStore["show"], url: URL) {
  for (const param of OAUTH_ERRORS) {
    // Better Auth says why a provider didn't link in `error`, after our own `signin_link_error=social`.
    if (!url.searchParams.has(param)) continue;
    const code =
      (param === "signin_link_error" ? url.searchParams.get("error") : url.searchParams.get(param)) ?? "failed";
    const said = returnCode(param, code, url.searchParams.get("connector"));
    show(
      oauthReturnText(t, said.code, said.params),
      cancelledReturn(code) ? "neutral" : code === "requested" ? "info" : "error",
    );
    url.searchParams.delete(param);
    if (param === "connector_error") url.searchParams.delete("connector");
    if (param === "signin_link_error") url.searchParams.delete("error");
  }
  for (const [param, key] of [
    ["github_link", "githubApp.linked"],
    ["signin_link", "signIns.linkedToast"],
  ] as const) {
    if (url.searchParams.get(param) !== "linked") continue;
    show(t(key));
    url.searchParams.delete(param);
  }
  if (url.searchParams.get("connected") === MEETING_GOOGLE) {
    show(t("meetingGoogle.connected"));
    url.searchParams.delete("connected");
    url.searchParams.delete("outcome");
  }
  const done = url.searchParams.get("github_app");
  if (done !== null && Object.hasOwn(GITHUB_APP_DONE, done)) {
    show(t(GITHUB_APP_DONE[done as keyof typeof GITHUB_APP_DONE]));
    url.searchParams.delete("github_app");
    // A new connection, as any sign-in's return says one: the page asks who uses it (`useConnectorReturn`).
    if (done === "connected") url.searchParams.set("connected", "github");
  }
  if (url.pathname === "/" && url.searchParams.get("mail") === "failed") {
    show(t("mail.failed"), "error");
    url.searchParams.delete("mail");
    url.searchParams.delete("account");
  }
}
