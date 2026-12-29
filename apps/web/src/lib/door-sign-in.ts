import type { ApprovalDoor } from "@agenteschat/client";

const held = new Map<string, { token: string; until: number }>();
const b64 = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const RETURN = "/door-return";
const channel = () => new BroadcastChannel("door-return");

/**
 * An iPhone's Safari leaves the window open: it then says where to go, in the start page's own box (index.html), whose
 * fade-in keeps it unseen in a window that does close.
 */
function stillOpen() {
  const boot = document.querySelector("#root > .boot");
  if (!boot || !new URLSearchParams(location.search).get("code")) return;
  const box = document.createElement("div");
  box.className = "boot__box";
  box.setAttribute("role", "status");
  const line = document.createElement("p");
  line.textContent = "Signed in. Go back to the Agentes tab.";
  box.append(line);
  boot.removeAttribute("aria-hidden");
  boot.replaceChildren(box);
}

/** The sign-in's own window, back at this app: hands its answer to the page that asked, and goes. */
export function doorReturn(): boolean {
  if (location.pathname !== RETURN) return false;
  channel().postMessage(location.search);
  window.close();
  stillOpen();
  return true;
}

/**
 * What the sign-in's window brought back. By a channel of this address, as the sign-in page cuts the two windows apart
 * (Cognito's `Cross-Origin-Opener-Policy: same-origin`), after which this page can see neither where it is nor whether
 * it was closed: a person who comes back here without an answer has left it.
 */
function returned(state: string): Promise<string> {
  const answers = channel();
  return new Promise<string>((resolve, reject) => {
    const left = () => setTimeout(() => settle(null), 3000);
    const settle = (code: string | null) => {
      answers.close();
      window.removeEventListener("focus", left);
      if (code) resolve(code);
      else reject(new Error("The sign-in was not finished"));
    };
    answers.onmessage = ({ data }: MessageEvent<string>) => {
      const back = new URLSearchParams(data);
      if (back.get("state") === state) settle(back.get("code"));
    };
    window.addEventListener("focus", left);
  });
}

/**
 * Asks for one tap of its own to open the window: an iPhone's browser opens one only in the tap itself, never after a
 * request or a button held down (measured in Safari on iOS 27, 2026-12-27).
 */
function byTap(open: () => Window | null): Promise<boolean> {
  const box = document.createElement("dialog");
  box.style.cssText = "border: 0; border-radius: 16px; padding: 24px";
  const button = document.createElement("button");
  button.className = "ac-btn ac-btn--primary";
  button.textContent = "Sign in to approve";
  box.append(button);
  document.body.append(box);
  return new Promise((resolve) => {
    let opened = false;
    button.onclick = () => {
      opened = open() !== null;
      box.close();
    };
    box.onclose = () => {
      box.remove();
      resolve(opened);
    };
    box.showModal();
  });
}

/** The person's token for that door: kept in this page's memory until it runs out, asked for in a window of its own. */
export async function doorSignIn(d: ApprovalDoor): Promise<string> {
  const standing = held.get(d.door);
  if (standing && standing.until > Date.now()) return standing.token;
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const challenge = b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const state = crypto.randomUUID();
  const asked = { client_id: d.client, redirect_uri: `${location.origin}${RETURN}`, resource: d.door };
  const query = new URLSearchParams({
    ...asked,
    response_type: "code",
    scope: "openid email",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  const answered = returned(state);
  const open = () => window.open(`${d.signIn}/oauth2/authorize?${query}`, "_blank", "popup,width=480,height=680");
  if (!open() && !(await byTap(open))) throw new Error("Allow the sign-in window to approve this");
  const code = await answered;
  const answer = await fetch(`${d.signIn}/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...asked, grant_type: "authorization_code", code, code_verifier: verifier }),
  });
  const { access_token, expires_in } = (await answer.json()) as { access_token?: string; expires_in?: number };
  if (!access_token) throw new Error("The sign-in gave no token");
  held.set(d.door, { token: access_token, until: Date.now() + ((expires_in ?? 300) - 60) * 1000 });
  return access_token;
}
