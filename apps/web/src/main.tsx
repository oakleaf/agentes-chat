import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import "./styles.css";
import {
  authConfigQuery,
  createApiClient,
  createSnapshot,
  instanceQuery,
  keys,
  type Me,
  meQuery,
  notifyOncePerFrame,
  outbox,
  readSnapshot,
} from "@agenteschat/client";
import { ErrorBoundary } from "@agenteschat/client/lib/error-boundary";
import { errorText } from "@agenteschat/client/lib/errors";
import { holdSkies, installTitleTips, trackInput, watchSight } from "@agenteschat/ui";
import { notifyManager } from "@tanstack/react-query";
import { AppProviders, type AppServices } from "./app/providers";
import { createQueryClient } from "./app/query-client";
import { backToSignIn } from "./app/unauthorized";
import { createBetterAuthClient } from "./auth/better-auth";
import { mountWindowButtons } from "./components/DesktopWindowButtons";
import { ErrorScreen } from "./components/ErrorScreen";
import { onUnknownHost, showUnknownHost } from "./components/UnknownHost";
import { overlayEntries } from "./hooks/useBackCloses";
import { withComposerDraftsSignOut } from "./hooks/useComposerDraft";
import { brandTabTitle, loadI18n, savedLocale, translateTabTitle } from "./i18n";
import { accountInLink, followAccountChanges, takeAccountMove, watchAccount, withoutAccount } from "./lib/accounts";
import { showHostIcon, startAppIcon } from "./lib/app-icon";
import {
  checkAppVersion,
  createVersionWatch,
  fetchIndexHtml,
  loadedBuild,
  loadedEntry,
  reloadForMissingFile,
  reloadOnNavigation,
  reloadWhenSafe,
  startVersionWatch,
  VERSION_CHECK_MS,
  watchTyping,
} from "./lib/app-version";
import {
  applyDesktopDevice,
  askForPhone,
  asksForPhone,
  desktopPlatform,
  desktopRenderer,
  desktopWindowButtons,
  followWindowSeen,
  inDesktopApp,
  offerReloadCuts,
} from "./lib/desktop";
import { dropKeylessKeyEvents, tolerateForeignDomEdits } from "./lib/dom-guard";
import { doorReturn } from "./lib/door-sign-in";
import { announceConfirmation, emailConfirmedToast } from "./lib/email-confirmation";
import { catchEarlyErrors, reportError, setErrorScope, startErrorReports } from "./lib/error-reports";
import { askStylesAgain } from "./lib/missed-styles";
import { pageScrollReset } from "./lib/page-scroll";
import { rememberPublicUrl } from "./lib/public-origin";
import { forgetEndedSignIn } from "./lib/relay-retry";
import { showReturnNotices } from "./lib/return-notices";
import { holdSelectionsToWords } from "./lib/selection-words";
import { registerChatHydrator, snapshotStore } from "./lib/snapshot-store";
import { installSounds } from "./lib/sounds";
import { STORAGE_KEYS, sessionStore } from "./lib/storage";
import { createToastStore } from "./lib/toast";
import { startVitals } from "./lib/vitals";
import { withWebPushSignOut } from "./lib/web-push";
import { onMeetingView } from "./meeting/handle";
import { onRecordingView } from "./recorder/handle";
import { routeTree } from "./routeTree.gen";

// A hostname the server doesn't answer for (ADR 0194): its one screen, and nothing else of the app starts there (no
// session, router, socket, service worker or notifications).
if (onUnknownHost()) {
  const words = await loadI18n(savedLocale()).catch((error: unknown) => {
    window.__agentesBootFailed?.();
    throw error;
  });
  await showUnknownHost(words);
}
// The hidden page the call recorder films: the call's stage alone, reaching only the recorder's routes.
// The view and the call stage it films load only on that page, never with the app.
if (onRecordingView()) await (await import("./recorder/boot")).showRecordingView();
// The two an outside meeting's guest plays into it: its agent's face, and what the meeting is shown.
if (onMeetingView()) await (await import("./meeting/boot")).showMeetingView();
// Errors from the very start wait for the server to say where reports go (ADR 0104), asked before anything that can
// fail to load (the locale's chunk): a boot that breaks is reported too.
catchEarlyErrors();
tolerateForeignDomEdits();
dropKeylessKeyEvents();
const api = createApiClient();
const authConfig = api.account.authConfig();
// The session and the server's facts are asked now, beside the language's file, instead of after it, the snapshot
// and the first route: each answer is a round trip the opening no longer waits for in turn. Not while the desktop app
// moves this window to the account its address names (below): `me` is asked once that move is done.
const earlyMe = accountInLink(window.location.search) && inDesktopApp() ? null : api.account.me();
const earlyInstance = api.system.instance();
// Handled here too: a failure before the cache takes them (offline) is the queries' to show, not an unhandled error.
earlyMe?.catch(() => undefined);
earlyInstance.catch(() => undefined);
void authConfig.then(
  (config) =>
    startErrorReports(
      (inDesktopApp() && config.desktopErrorReports !== undefined ? config.desktopErrorReports : config.errorReports) ??
        null,
    ),
  () => startErrorReports(null),
);
// The address people open, for the links this page hands out (ADR 0265 §5: the desktop app's own server opens here at
// its loopback address).
void authConfig.then(
  (config) => rememberPublicUrl(config.publicUrl ?? null),
  () => undefined,
);
// The language's file is the app's own too: index.html's boot fallback reloads or says so, and the error is reported.
const i18n = await loadI18n(savedLocale()).catch((error: unknown) => {
  window.__agentesBootFailed?.();
  throw error;
});
document.documentElement.lang = i18n.language;
translateTabTitle(i18n);
// A registered host (ADR 0194): its name in the tabs' titles and its logo as their icon, on every page of it.
void authConfig.then(
  ({ host }) => {
    if (!host) return;
    brandTabTitle(host.name);
    if (host.logoUrl) showHostIcon(host.logoUrl);
  },
  () => undefined,
);
// In the desktop app (ADR 0036): the site draws the window's title bar (desktop.css), with room for a Mac's
// buttons there, and on Windows the window's buttons themselves (ADR 0306: `data-window-buttons`, in a root of their
// own that no error of the app's takes away); and "this Mac" is this computer's own name.
const platform = desktopPlatform();
if (platform) {
  document.documentElement.dataset.desktop = platform;
  if (desktopWindowButtons()) {
    document.documentElement.dataset.windowButtons = "";
    mountWindowButtons(i18n);
  }
  applyDesktopDevice(i18n, platform);
  if (asksForPhone(window.location.search)) askForPhone();
  // Painted in software (Linux's WebKitGTK): the skies stand still, or their frames keep a core busy (holdSkies), and
  // desktop.css drops the blurs and endless loops.
  const renderer = desktopRenderer();
  if (renderer) document.documentElement.dataset.desktopRenderer = renderer;
  if (renderer === "cpu") holdSkies();
}
// Out of sight, skies, agents and the stylesheets' loops stand still; behind another window or with no input for a
// while, only decoration does (`data-sight`, ADR 0228).
followWindowSeen();
offerReloadCuts();
watchSight();
// Focus rings only while the keys move the focus (`data-pointer` on <html>, read by the stylesheet).
trackInput();
// Every `title` and icon-only control says its words in the product's tooltip, not the browser's.
installTitleTips();
const toasts = createToastStore();
// The app's sounds (ADR 0070): a click or a key switches audio on; the person's choice is in Sua conta.
installSounds();
// The app icon this device picked (ADR 0179): the tab's, or the desktop app's Dock.
startAppIcon();

const onUnauthorized = () => backToSignIn({ router, queryClient, toasts, i18n });

// Batch all TanStack Query notifications (prefetches, boot seeds, realtime events) into one render per animation frame.
notifyManager.setScheduler(notifyOncePerFrame());

const queryClient = createQueryClient({
  onUnauthorized,
  onMutationError: (message) => toasts.show(message, "error"),
  describeError: (error) => errorText(i18n.t, error, i18n.language),
});

// How fast the app runs here, for its server (nobody's id): the opening, stalls, the heap, the reads after a return.
startVitals(api, queryClient);

// The answer above is the cache's: the sign-in guards don't ask again.
void queryClient.prefetchQuery({ ...authConfigQuery(api), queryFn: () => authConfig });
void queryClient.prefetchQuery({ ...instanceQuery(api), queryFn: () => earlyInstance });
if (earlyMe) void queryClient.prefetchQuery({ ...meQuery(api), queryFn: () => earlyMe });

// The last lists and chats saved on this device show at once; everything revalidates as usual.
// Tier-2 per-chat snapshots (backed by Rust RAM+disk in the desktop app, IndexedDB in browsers) keep up to 40
// conversations ready for sub-millisecond synchronous hydration on switch.
const snapshot = createSnapshot(queryClient, snapshotStore, { saveAfterMs: 15_000, maxChats: 40 });
registerChatHydrator((orgId, channelId) => snapshot.hydrateChat(orgId, channelId));
snapshot.start();
// Another of the browser's accounts took this tab (ADR 0183), by the workspace menu or by the address the desktop app
// opened (`?as=`): what the one before saved or left waiting to send stays behind.
const accountMoved = takeAccountMove();
const asAccount = accountInLink(window.location.search);
if (accountMoved || (asAccount && inDesktopApp())) sessionStore.remove(STORAGE_KEYS.outbox);
followAccountChanges();
watchAccount(api, () => queryClient.getQueryData<Me | null>(keys.me)?.user.id ?? null);
// What waits for the connection survives a reload of this tab: a new version loaded after a deploy, for one.
outbox.keep(queryClient, {
  read: () => sessionStore.get(STORAGE_KEYS.outbox),
  write: (value) => sessionStore.set(STORAGE_KEYS.outbox, value),
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") void snapshot.flush();
});
window.addEventListener("pagehide", () => void snapshot.flush());
/** Opening never waits longer than this for the snapshot (a slow disk loads from the server instead). */
const SNAPSHOT_WAIT_MS = 300;

const pageScroll = pageScrollReset();
// Before the router: its history listens for popstate after this.
overlayEntries();
const router = createRouter({
  routeTree,
  context: { queryClient, api },
  defaultPreload: "intent",
  defaultPreloadStaleTime: 10_000,
  scrollRestoration: true,
  scrollToTopSelectors: pageScroll.selectors,
  // No View Transitions: they freeze the whole page while the next one renders (the sidebar's pill
  // stalled mid-slide). Each page's main fades in on mount instead (layout.css).
});

router.subscribe("onBeforeLoad", pageScroll.track);

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// What an error report says about where it happened: the route's pattern, the workspace and the person, by id.
router.subscribe("onResolved", () => {
  const match = router.state.matches.at(-1);
  setErrorScope({
    route: match?.routeId,
    orgId: (match?.params as { orgId?: string } | undefined)?.orgId,
    userId: queryClient.getQueryData<Me | null>(keys.me)?.user.id,
  });
});

// A deploy while this tab is open: say so, and load the new app when nothing would be lost and nobody is using the tab,
// each tab at a moment of its own (`reloadWhenSafe`); an urgent one also at the next page change.
watchTyping();
const versionWatch = startVersionWatch(
  createVersionWatch({
    loaded: loadedEntry(),
    built: loadedBuild(),
    fetchHtml: fetchIndexHtml,
    onStale: () => {
      toasts.show(i18n.t("common.newVersion"), "info", {
        label: i18n.t("common.reload"),
        run: () => window.location.reload(),
      });
      reloadWhenSafe(versionWatch);
    },
  }),
);
router.subscribe("onBeforeNavigate", ({ toLocation, fromLocation }) => {
  if (reloadOnNavigation(versionWatch) && fromLocation && toLocation.href !== fromLocation.href) {
    window.location.assign(toLocation.href);
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void checkAppVersion();
});
window.addEventListener("online", () => void checkAppVersion());
holdSelectionsToWords();
setInterval(() => void checkAppVersion(), VERSION_CHECK_MS);

// Back from a provider's sign-in that didn't connect (a connector, the GitHub App, a mailbox): why, once. A sign-in
// that ended so offers no other way in afterwards (read before the address loses its words).
forgetEndedSignIn(window.location.search);
showReturnNotices(i18n.t, toasts.show);

const services: AppServices = {
  api,
  // Signing out also stops this browser's notifications for the account (ADR 0071) and forgets unsent texts.
  auth: withComposerDraftsSignOut(
    withWebPushSignOut(
      createBetterAuthClient(window.location.origin, () => i18n.language),
      api,
    ),
  ),
  queryClient,
  i18n,
  toasts,
};

// The confirmation email's link: wherever `/` then goes, the person hears how it went.
const confirmation = emailConfirmedToast(window.location.search);
if (confirmation) {
  window.history.replaceState(null, "", window.location.pathname);
  void announceConfirmation(confirmation, {
    auth: services.auth,
    t: i18n.t,
    show: toasts.show,
    me: () => queryClient.fetchQuery({ ...meQuery(api), staleTime: 0 }),
  });
}

const root = document.getElementById("root");
if (!root) throw new Error("#root element missing from index.html");

// The address names an account. In the desktop app, whose window the app itself steers, the browser moves to it
// before anything is read; refused (not signed in on this window any more), the page opens as whoever is. In a
// browser a link never moves the account by itself: whoever opened the address (the service worker, for a clicked
// notification) moved it first, and the name only keeps the account before's saved start out of this load.
if (asAccount) {
  const { pathname, search, hash } = window.location;
  window.history.replaceState(window.history.state, "", withoutAccount(pathname, search, hash));
}
const arrived =
  asAccount && inDesktopApp() ? api.account.switchDeviceAccount(asAccount).catch(() => {}) : Promise.resolve();
const restored = arrived
  .then(() => {
    if (accountMoved || asAccount) return snapshotStore.remove().then(() => false);
    // In the desktop app, Rust injects the cached shell snapshot synchronously before line 1 of JS runs:
    // restore immediately without waiting on async storage I/O.
    const syncRaw = snapshotStore.readNow?.() ?? null;
    const syncSaved = readSnapshot(syncRaw);
    if (syncSaved) {
      snapshot.restoreSaved(syncSaved);
      return true;
    }
    return snapshot.restore();
  })
  .catch(() => false)
  .then((found) => {
    // The saved `me` let the app open without asking: ask now (no session: sign-in, and the snapshot goes).
    if (!found) return;
    outbox.show(queryClient);
    // The read started with the page answers it, when there was one.
    void (earlyMe ?? queryClient.fetchQuery({ ...meQuery(api), staleTime: 0 }))
      .then((me) => {
        if (!me) onUnauthorized();
      })
      .catch(() => {});
  });
/** A render error a boundary caught (the error screen) or none did: logged as React would, and reported. */
const renderError = (error: unknown) => {
  console.error(error);
  reportError(error);
};

// A page's code from before a deploy is gone: the new version, with the boot sky in between (ErrorScreen).
window.addEventListener("vite:preloadError", () => void reloadForMissingFile());
askStylesAgain();

// The account the address names comes first, however long its answer takes: the page never opens as another one.
void arrived
  .then(() => Promise.race([restored, new Promise((resolve) => setTimeout(resolve, SNAPSHOT_WAIT_MS))]))
  .then(() => {
    // A sign-in at a company's door comes back here in a window of its own, which only hands its answer over.
    if (doorReturn()) return;
    createRoot(root, { onCaughtError: renderError, onUncaughtError: renderError }).render(
      <StrictMode>
        {/* Above the router's own boundary: a provider that throws (theme, toasts, sign-in) gets the crash screen. */}
        <ErrorBoundary
          fallback={(error) => (
            <I18nextProvider i18n={i18n}>
              <ErrorScreen error={error as Error} reset={() => window.location.reload()} />
            </I18nextProvider>
          )}
        >
          <AppProviders services={services}>
            <RouterProvider router={router} />
          </AppProviders>
        </ErrorBoundary>
      </StrictMode>,
    );
  });
