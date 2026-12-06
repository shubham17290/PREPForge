"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { authService } from "@/services";
import { ApiError } from "@/lib/api";
import { clearApiCache } from "@/lib/api-cache";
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
};

export const AuthContext = createContext<AuthContextValue | null>(null);

// Client-only flag via useSyncExternalStore — SSR-safe and lint-clean
// (no setState in effect): server/first-paint render stays "loading",
// then resolves once the client takes over.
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

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  const isClient = useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);

  // Resolve the session on mount (client only). /auth/me is the source of truth.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await authService.me();
        if (cancelled) return;
        setUser(toAuthUser(me));
        setStatus("authenticated");
      } catch (error) {
        if (cancelled) return;
        // Only a 401 means "no valid session". Other failures (network, 5xx)
        // are treated as unauthenticated so the app never hangs on "loading",
        // but we do not claim the session expired.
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
  }, []);

  const login = useCallback(async (credentials: LoginCredentials) => {
    await authService.login(credentials);
    const me = await authService.me();
    clearApiCache();
    setUser(toAuthUser(me));
    setStatus("authenticated");
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    await authService.register({
      email: payload.email,
      password: payload.password,
      full_name: payload.full_name,
    });
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Ignore backend failures; clear client state regardless.
    }
    clearApiCache();
    setUser(null);
    setStatus("unauthenticated");
  }, []);

  const updateUser = useCallback((me: CurrentUser) => {
    setUser(toAuthUser(me));
  }, []);

  // On the server (and during hydration) we keep "loading" so the guard shows
  // a spinner instead of flashing the login page.
  const effectiveStatus: AuthStatus = isClient ? status : "loading";

  const value = useMemo<AuthContextValue>(
    () => ({ user, status: effectiveStatus, login, register, logout, updateUser }),
    [user, effectiveStatus, login, register, logout, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
