import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  type AnchorHTMLAttributes,
  createContext,
  type ReactNode,
  type Ref,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useOrg } from "@/components/org-context";
import { lazyDialog } from "@/lib/lazy-dialog";

/*
 * The app store ("Loja de apps", ADR 0016 addendum of 2026-12-13) as the workspace's shell holds it: one dialog over
 * whatever page is open, from the sidebar (a team's tile over More, a personal workspace's row under the inbox),
 * Settings › Apps and every "Add an app". The dialog itself (`AppStore.tsx`, with every connect flow) comes when it
 * opens.
 */

const LazyAppStore = lazyDialog(() => import("./AppStore").then((m) => m.AppStore));

/** Where the store opens: its front, a service's page (`app`, its key in the store) or a server by its `address`. */
export interface AppStoreOpen {
  app?: string;
  /** A server by its address, handed over from the phone: its connect dialog, through the computer (ADR 0299). */
  address?: string;
}

/** What the shell hands the store: an opening, or a connect started in it, back from the service's page. */
export interface AppStoreRequest extends AppStoreOpen {
  /** The store shows. A return alone shows only how connecting ended (`useConnectorReturn`). */
  store: boolean;
  connected?: string;
  outcome?: string;
  /** Each request is its own store: what was picked in another one doesn't carry over. */
  n: number;
}

const AppStoreContext = createContext<((open?: AppStoreOpen) => void) | null>(null);

/** Opens the app store over the page. Null outside the workspace shell (an isolated page in a test). */
export const useAppStore = () => useContext(AppStoreContext);

/**
 * Opens the app store: over this page in the workspace's shell, else on Settings › Apps, whose shell opens it (a page
 * outside the shell, the onboarding's).
 */
export function useOpenAppStore() {
  const open = useAppStore();
  const { org } = useOrg();
  const navigate = useNavigate();
  return useCallback(
    (at: AppStoreOpen = {}) => {
      if (open) return open(at);
      void navigate({
        to: "/org/$orgId/settings/$section",
        params: { orgId: org.id, section: "connectors" },
        search: { apps: "store", ...at } as never,
      });
    },
    [open, navigate, org.id],
  );
}

/**
 * A link that opens the app store over the page it is on (`withAppStore`), at a service's page with `app`. Its other
 * attributes go on the link, so the kit's `Button asChild` can draw it.
 */
export function AppStoreLink({
  app,
  ...rest
}: { app?: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { ref?: Ref<HTMLAnchorElement> }) {
  return (
    <Link {...rest} to="." replace search={((prev: Record<string, unknown>) => withAppStore(prev, app)) as never} />
  );
}

/** The address's marks the store reads: `apps` says which (`store` or `back`), the rest what with. */
const PARAMS = ["apps", "app", "address", "connected", "outcome"] as const;

/** The address for a link that opens the store over the page it is on: the page's own search stays. */
export const withAppStore = (prev: Record<string, unknown>, app?: string) => ({
  ...prev,
  apps: "store",
  ...(app ? { app } : {}),
});

/**
 * Where a connect started in the store comes back to: this page, marked, so the store's own return reads it and no
 * other page's does (Settings › Apps reads its own returns, `useConnectorReturn`).
 */
export const appStoreReturn = (pathname: string, search = "") => `${pathname}${search ? `${search}&` : "?"}apps=back`;

const text = (v: unknown, max: number) => (typeof v === "string" && v && v.length <= max ? v : undefined);

/** What the address asks of the store: `?apps=store` (with `app` or `address`), or `?apps=back` from a sign-in. */
export function appStoreAsked(search: Record<string, unknown>): Omit<AppStoreRequest, "n"> | null {
  if (search.apps === "store") {
    const app = text(search.app, 200);
    const address = text(search.address, 2000);
    return { store: true, ...(app ? { app } : {}), ...(address ? { address } : {}) };
  }
  const connected = text(search.connected, 200);
  if (search.apps !== "back" || !connected) return null;
  const outcome = text(search.outcome, 40);
  return { store: false, connected, ...(outcome ? { outcome } : {}) };
}

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<AppStoreRequest | null>(null);
  const open = useCallback(
    (at: AppStoreOpen = {}) => setRequest((current) => ({ store: true, ...at, n: (current?.n ?? 0) + 1 })),
    [],
  );
  const close = useCallback(() => setRequest(null), []);
  // A link that asks for it (the sidebar's, a page's "Add an app", the phone's handover) or a sign-in back from
  // the service's page: taken once, then out of the address, so a reload or Back doesn't open it again.
  const search = useRouterState({ select: (s) => s.location.search }) as Record<string, unknown>;
  const navigate = useNavigate();
  const asked = appStoreAsked(search);
  const askedKey = asked && JSON.stringify(asked);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per link
  useEffect(() => {
    if (!asked) return;
    setRequest((current) => ({ ...asked, n: (current?.n ?? 0) + 1 }));
    void navigate({
      to: ".",
      replace: true,
      search: ((prev: Record<string, unknown>) => {
        const out = { ...prev };
        for (const key of PARAMS) delete out[key];
        return out;
      }) as never,
    });
  }, [askedKey]);
  return (
    <AppStoreContext.Provider value={open}>
      {children}
      {request && (
        <Suspense fallback={null}>
          <LazyAppStore key={request.n} request={request} onClose={close} />
        </Suspense>
      )}
    </AppStoreContext.Provider>
  );
}
