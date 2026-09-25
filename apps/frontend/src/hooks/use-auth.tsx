"use client";

// PHASE 5 §13 — Global auth context (UI-02: React Context).
//
// Design notes:
// - Status is a 3-state machine: `loading` → `authenticated` | `guest`.
// - `refresh` distinguishes auth failures (401 → guest) from network
//   failures (kept as authenticated, error surfaced). Avoids logging users
//   out on flaky connections.
// - Concurrent refreshes are guarded by a monotonic request id — the
//   latest wins, older responses are ignored.
// - All context methods have stable identities (useCallback) so consumers
//   can safely include them in effect deps.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/api";
import { authService } from "@/services";
import type { CurrentUser } from "@/types/api";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export type AuthStatus = "loading" | "authenticated" | "guest";

export interface LoginCredentials {
  readonly email: string;
  readonly password: string;
}

export interface RegisterPayload {
  readonly email: string;
  readonly password: string;
  readonly full_name: string;
}

export interface AuthContextValue {
  /** Current user, or `null` while loading / for guests. */
  readonly user: CurrentUser | null;
  /** Auth state machine — see `AuthStatus`. */
  readonly status: AuthStatus;
  /** Convenience: `status === "authenticated"`. */
  readonly isAuthenticated: boolean;
  /** Convenience: `status === "loading"`. */
  readonly isLoading: boolean;
  /** Authenticate and load the current user. Resolves to the user's role. */
  readonly login: (credentials: LoginCredentials) => Promise<CurrentUser["role"]>;
  /** Register a new account. Does not auto-login. */
  readonly register: (payload: RegisterPayload) => Promise<void>;
  /** Clear session and redirect to login. */
  readonly logout: () => Promise<void>;
  /** Re-fetch the current user (e.g., after profile update). */
  readonly refresh: () => Promise<CurrentUser | null>;
}

export interface AuthProviderProps {
  readonly children: ReactNode;
  /** Where to redirect after logout. Default: `"/login"`. */
  readonly loginPath?: string;
}

// -----------------------------------------------------------------------------
// Context
// -----------------------------------------------------------------------------

const AuthContext = createContext<AuthContextValue | null>(null);

const DEFAULT_LOGIN_PATH = "/login";

// -----------------------------------------------------------------------------
// Provider
// -----------------------------------------------------------------------------

export function AuthProvider({ children, loginPath = DEFAULT_LOGIN_PATH }: AuthProviderProps) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const router = useRouter();

  // Monotonic id guards against out-of-order refresh responses.
  const refreshIdRef = useRef(0);

  const refresh = useCallback(async (): Promise<CurrentUser | null> => {
    const requestId = ++refreshIdRef.current;

    try {
      const me = await authService.me();
      // Ignore stale responses from earlier in-flight refreshes.
      if (requestId !== refreshIdRef.current) return null;
      setUser(me);
      setStatus("authenticated");
      return me;
    } catch (error) {
      if (requestId !== refreshIdRef.current) return null;

      // 401/403 → genuinely a guest. Any other error (network, 500, timeout)
      // keeps the previous auth state so we don't log the user out on a blip.
      const isAuthFailure =
        error instanceof ApiError && (error.status === 401 || error.status === 403);

      if (isAuthFailure) {
        setUser(null);
        setStatus("guest");
        return null;
      }

      // Unknown user state — leave status untouched if we already have one.
      setStatus((prev) => (prev === "loading" ? "guest" : prev));
      return null;
    }
  }, []);

  // Kick off the initial session check outside the effect body (React 19).
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<CurrentUser["role"]> => {
      const result = await authService.login(credentials);
      await refresh();
      return result.user.role;
    },
    [refresh]
  );

  const register = useCallback(async (payload: RegisterPayload): Promise<void> => {
    await authService.register(payload);
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authService.logout();
    } catch (error) {
      // A 401 during logout means the session was already invalid — treat
      // as success. Any other error is real and should propagate.
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    } finally {
      // Clear local state regardless of the API outcome.
      setUser(null);
      setStatus("guest");
      router.push(loginPath);
    }
  }, [router, loginPath]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === "authenticated",
      isLoading: status === "loading",
      login,
      register,
      logout,
      refresh,
    }),
    [user, status, login, register, logout, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

AuthProvider.displayName = "AuthProvider";

// -----------------------------------------------------------------------------
// Consumer hook
// -----------------------------------------------------------------------------

/**
 * Access the global auth context.
 *
 * @throws If called outside of `<AuthProvider>`.
 * @returns The current user, status flags, and session actions.
 *
 * @example
 * const { user, status, logout } = useAuth();
 * if (status === "loading") return <Spinner />;
 */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return context;
}
