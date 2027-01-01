import { useCompleteGitHubApp, useCompleteOAuth } from "@agenteschat/client";
import { cancelledReturn, errorCode, knownErrorText, oauthReturnText } from "@agenteschat/client/lib/errors";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useToast } from "@/ui";
import { router } from "@/ui/navigation";
import { useColors, useOrgId } from "../shared/hooks";
import { errorHaptic, goBack, successHaptic } from "../shared/parts";
import { useAnnounceConnected } from "./connect";
import { installationIdOf, isFinishing } from "./logic";
import { connectorsHref } from "./nav";

/**
 * A connector's sign-in that came back to the app through its link (Android opens the app with it; iOS hands
 * it to the browser session that started it). When that session is still finishing, this screen just steps aside;
 * otherwise (the app was closed meanwhile) it finishes here and lands on Conectores with the notice connecting
 * always gives ("X conectado", its routine started, Ajustar); a new sign-in for an account, or the same account
 * again, lands on that account's screen. The agentes.chat GitHub app's install comes back with its
 * `installation_id` and lands on Conectores.
 */
export function ConnectorOAuthReturn() {
  const { t } = useTranslation();
  const c = useColors();
  const orgId = useOrgId();
  const toast = useToast();
  const announce = useAnnounceConnected();
  const complete = useCompleteOAuth(orgId);
  const completeApp = useCompleteGitHubApp(orgId);
  const params = useLocalSearchParams<{ state?: string; code?: string; error?: string; installation_id?: string }>();
  const { state, code, error } = params;
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const leave = () => goBack("/connectors");
    if (state && isFinishing(state)) return leave();
    if (error || !state || !code) {
      // A cancel at the provider, or the GitHub account's owner asked to install: news, not a failure.
      const news = error === "requested" || cancelledReturn(error);
      if (!news) errorHaptic();
      toast({
        title: error ? oauthReturnText(t, error) : t("mobile.connectors.failed"),
        icon: news ? "info" : "x",
      });
      return void router.replace("/connectors");
    }
    const installationId = installationIdOf(params.installation_id);
    if (installationId) {
      return completeApp.mutate(
        { state, code, installationId },
        {
          onSettled: (done, failed) => {
            if (failed) errorHaptic();
            else successHaptic();
            toast(
              failed
                ? { title: knownErrorText(t, failed) ?? t("mobile.connectors.failed"), icon: "x" }
                : { title: t("githubApp.installed") },
            );
            router.replace("/connectors");
            if (done?.connectionId) void announce(done.connectionId, "connected");
          },
        },
      );
    }
    complete.mutate(
      { state, code },
      {
        onSettled: (done, failed) => {
          if (failed || !done) {
            errorHaptic();
            toast({ title: knownErrorText(t, failed) ?? t("mobile.connectors.failed"), icon: "x" });
            const google = errorCode(failed) === "meeting_google.taken";
            return void router.replace(google ? "/me/linked-accounts" : "/connectors");
          }
          // The Google account they are known by in meetings is no connector: it shows in their linked accounts.
          if (!done.connectionId) {
            successHaptic();
            toast({ title: t("meetingGoogle.connected") });
            return void router.replace("/me/linked-accounts");
          }
          const outcome = done.outcome ?? "connected";
          // Nothing was asked: a new account lands on Conectores, its notice's Ajustar opening it.
          router.replace(
            outcome === "connected"
              ? "/connectors"
              : (connectorsHref(`/${encodeURIComponent(done.connectionId)}`) as never),
          );
          void announce(done.connectionId, outcome);
        },
      },
    );
  }, [state, code, error, params.installation_id, complete, completeApp, toast, t, announce]);
  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ActivityIndicator color={c.muted} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center" },
});
