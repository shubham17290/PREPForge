"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { authService } from "@/services";
import { ApiError, onUnauthorized } from "@/lib/api";
import { clearQueryCache } from "@/lib/query-cache";
import { publishAuthEvent, subscribeAuthEvents } from "@/lib/auth-channel";
import type { ServerAuthBootstrap } from "@/lib/server-auth";
import type { CurrentUser } from "@/types/api";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "guest";

export type AuthRole = "student" | "admin" | "moderator";

export type LoginCredentials = {
  email: string;
  password: string;
};

export type RegisterPayload = {
  full_name: string;
  email: string;
  password: string;
};

export type AuthUser = {
  id: string;
  email: string;
  full_name: string;
  role: AuthRole;
  target_subject_id?: string | null;
  created_at?: string;
};

export type AuthContextValue = {
  user: AuthUser | null;
  status: AuthStatus;
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  /** Replace the signed-in user after a profile update (no refetch). */
  updateUser: (me: CurrentUser) => void;
};

export type AuthProviderProps = {
  children: ReactNode;
  /** Server-resolved session from the root layout (omitted => client lookup). */
  initialAuth?: ServerAuthBootstrap;
};

const DEFAULT_BOOTSTRAP: ServerAuthBootstrap = { kind: "unknown", user: null };

export const AuthContext = createContext<AuthContextValue | null>(null);

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function toAuthUser(me: CurrentUser): AuthUser {
  return {
    id: me.id,
    email: me.email,
    full_name: me.full_name,
    role: me.role as AuthRole,
    target_subject_id: me.target_subject_id,
    created_at: me.created_at,
  };
}

export function AuthProvider({ children, initialAuth = DEFAULT_BOOTSTRAP }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(() =>
    initialAuth.kind === "authenticated" ? toAuthUser(initialAuth.user) : null,
  );
  const [status, setStatus] = useState<AuthStatus>(() =>
    initialAuth.kind === "authenticated"
      ? "authenticated"
      : initialAuth.kind === "unauthenticated"
        ? "unauthenticated"
        : "loading",
  );

  const isClient = useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);

  const statusRef = useRef(status);
  // Monotonic auth generation: a slower `/auth/me` started for an earlier
  // signed-in event must never overwrite a newer signed-out event.
  const authEpochRef = useRef(0);

  const applyAuthenticated = useCallback((me: CurrentUser) => {
    statusRef.current = "authenticated";
    setUser(toAuthUser(me));
    setStatus("authenticated");
  }, []);

  const expireSession = useCallback(() => {
    authEpochRef.current += 1;
    statusRef.current = "unauthenticated";
    clearQueryCache();
    setUser(null);
    setStatus("unauthenticated");
  }, []);

  // Any 401 from an authenticated API call expires the local session so route
  // guards redirect to /login?next=... instead of rendering per-card errors.
  useEffect(() => {
    return onUnauthorized(() => {
      if (statusRef.current === "authenticated") {
        expireSession();
        publishAuthEvent("signed-out");
      }
    });
  }, [expireSession]);

  // Keep sibling tabs in sync: sign-out/401 clears cached data immediately;
  // sign-in re-resolves the active account so cached data from a previous
  // user is never shown.
  useEffect(() => {
    let cancelled = false;
    return subscribeAuthEvents((event) => {
      if (event === "signed-out") {
        if (statusRef.current !== "unauthenticated") expireSession();
        return;
      }
      if (event === "profile-updated") {
        // Another tab edited this account's profile: refresh the cached record
        // silently. Never clear the query cache or flip status for this event.
        const profileEpoch = ++authEpochRef.current;
        authService
          .me()
          .then((me) => {
            if (cancelled || profileEpoch !== authEpochRef.current) return;
            applyAuthenticated(me);
          })
          .catch(() => {
            /* transient failure: keep the current record */
          });
        return;
      }
      const epoch = ++authEpochRef.current;
      clearQueryCache();
      authService
        .me()
        .then((me) => {
          if (cancelled || epoch !== authEpochRef.current) return;
          applyAuthenticated(me);
        })
        .catch(() => {
          if (!cancelled && epoch === authEpochRef.current) expireSession();
        });
    });
  }, [applyAuthenticated, expireSession]);

  // Only fall back to a client `/auth/me` round trip when the server could not
  // resolve the session (e.g. backend briefly unreachable during SSR).
  useEffect(() => {
    if (initialAuth.kind !== "unknown") return;
    let cancelled = false;
    const epoch = authEpochRef.current;
    (async () => {
      try {
        const me = await authService.me();
        if (cancelled || epoch !== authEpochRef.current) return;
        applyAuthenticated(me);
      } catch (error) {
        if (cancelled || epoch !== authEpochRef.current) return;
        statusRef.current = "unauthenticated";
        setUser(null);
        setStatus("unauthenticated");
        if (!(error instanceof ApiError) || error.status !== 401) {
          console.warn("[auth] session lookup failed:", error);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialAuth.kind, applyAuthenticated]);

  const login = useCallback(
    async (credentials: LoginCredentials) => {
      // Never show cached data from a previously signed-in account.
      const epoch = ++authEpochRef.current;
      clearQueryCache();
      await authService.login(credentials);
      const me = await authService.me();
      if (epoch !== authEpochRef.current) return;
      applyAuthenticated(me);
      publishAuthEvent("signed-in");
    },
    [applyAuthenticated],
  );

  const register = useCallback(async (payload: RegisterPayload) => {
    await authService.register({
      email: payload.email,
      password: payload.password,
      full_name: payload.full_name,
    });
  }, []);

  const logout = useCallback(async () => {
    // Optimistic local sign-out: UI transitions immediately even on slow networks.
    expireSession();
    publishAuthEvent("signed-out");
    try {
      await authService.logout();
    } catch {
      // Session cookie may already be expired/revoked; local state is cleared.
    }
  }, [expireSession]);

  // Profile self-service: swap the cached user in place (no refetch, no broadcast).
  const updateUser = useCallback((me: CurrentUser) => {
    setUser(toAuthUser(me));
    // Notify other tabs so they re-resolve the account (no PII on the wire).
    publishAuthEvent("profile-updated");
  }, []);

  // On the server (and during hydration) we keep "loading" so the guard shows
  // a spinner instead of flashing the login page.
  const effectiveStatus: AuthStatus =
    !isClient && initialAuth.kind === "unknown" ? "loading" : status;

  const value = useMemo<AuthContextValue>(
    () => ({ user, status: effectiveStatus, login, register, logout, updateUser }),
    [user, effectiveStatus, login, register, logout, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
