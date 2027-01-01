import { ApiError, githubAppChanged, useCompleteOAuth } from "@agenteschat/client";
import { cancelledReturn, errorCode, oauthReturnText } from "@agenteschat/client/lib/errors";
import { safeRedirect } from "@agenteschat/client/lib/guards";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { AgentAvatar } from "@/components/AgentAvatar";
import { AuthShell } from "@/components/AuthLayout";
import { DESKTOP_GITHUB_APP_STATE, DESKTOP_MAIL_STATE } from "@/lib/desktop";
import { MEETING_GOOGLE, showNoticesIn } from "@/lib/return-notices";
import { useToast } from "@/lib/toast";

/**
 * In the app's window: a connector's sign-in that the browser handed back, finished with the window's session
 * (`POST …/connectors/oauth/complete`), then on to where it started with `?connected=…` (Conectores says it).
 * Refused at the provider or not finished: Conectores (Linked accounts for the meetings' Google account), with why. A
 * mailbox's return (Composio) comes already read by the server: Conectores with `?mail=connected|failed`, which opens
 * "O que faz" for it. A GitHub App return (installed, the server's app created) comes finished too: Conectores, saying
 * how it went, with the app's state read again.
 */
export function DesktopConnectorPage({
  org,
  state,
  code,
  iss,
  error,
}: {
  org?: string;
  state?: string;
  code?: string;
  /** RFC 9207's, passed on: a sign-in through the computer is checked again where it finishes (ADR 0299). */
  iss?: string;
  error?: string;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const complete = useCompleteOAuth(org ?? "");
  const qc = useQueryClient();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Replacing this page: the code it carried leaves the history.
    const go = (href: string) => void navigate({ href, replace: true });
    // `reason`: why, as the callbacks say it (oauthReturnText), or the API's code (and what it names) when finishing
    // here failed.
    const fail = (reason: string, params?: Record<string, unknown>) => {
      toast.show(oauthReturnText(t, reason, params), cancelledReturn(reason) ? "neutral" : "error");
      const google = state === MEETING_GOOGLE || reason.startsWith("meeting_google.");
      go(org ? `/org/${encodeURIComponent(org)}/settings/${google ? "links" : "connectors"}` : "/");
    };
    if (state === DESKTOP_MAIL_STATE) {
      if (org) {
        return go(
          `/org/${encodeURIComponent(org)}/settings/connectors?mail=${code === "connected" ? "connected" : "failed"}`,
        );
      }
      toast.show(t("mail.failed"), "error");
      return go("/");
    }
    if (state === DESKTOP_GITHUB_APP_STATE) {
      // Said as the web's return says it (`?github_app=` or `?github_app_error=`).
      const said = new URL(window.location.origin);
      said.searchParams.set(error ? "github_app_error" : "github_app", error ?? code ?? "");
      showNoticesIn(t, toast.show, said);
      if (!org) return go("/");
      void githubAppChanged(qc, org);
      return go(`/org/${encodeURIComponent(org)}/settings/connectors${said.search}`);
    }
    // The provider's own refusal (its `error`): cancelled. No code and no reason: it failed.
    // A connector's own refusal (Composio's unfinished sign-in) comes as its full code.
    if (error?.startsWith("connector.")) return fail(error);
    if (!org || error || !state || !code) return fail(error && error !== "missing_code" ? "cancelled" : "failed");
    complete.mutate(
      { state, code, ...(iss ? { iss } : {}) },
      {
        onSuccess: (done) => {
          const to = safeRedirect(done.returnTo) ?? `/org/${encodeURIComponent(org)}/settings/connectors`;
          const back = new URL(to, window.location.origin);
          back.searchParams.set("connected", done.connector);
          back.searchParams.set("outcome", done.outcome ?? "connected");
          showNoticesIn(t, toast.show, back);
          go(back.pathname + back.search + back.hash);
        },
        onError: (failed) =>
          fail(errorCode(failed) ?? "failed", failed instanceof ApiError ? failed.params : undefined),
      },
    );
  }, [org, state, code, iss, error, complete, navigate, toast, t, qc]);

  return (
    <AuthShell>
      <div className="auth__form">
        <header className="auth__ask">
          <AgentAvatar name="agentes.chat" size="lg" state="writing" />
          <div className="auth__bubble" aria-live="polite">
            <h1 className="auth__title">{t("auth.desktop.connecting")}</h1>
          </div>
        </header>
      </div>
    </AuthShell>
  );
}
