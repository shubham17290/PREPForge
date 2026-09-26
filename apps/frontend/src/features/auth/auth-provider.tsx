"use client";

import {
  createContext,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export type AuthStatus =
  "loading" | "authenticated" | "unauthenticated" | "guest";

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
};

export type AuthProviderProps = {
  children: ReactNode;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

// Client-only flag via useSyncExternalStore — SSR-safe and lint-clean
// (no setState in effect): server/first-paint render stays "loading",
// then resolves to "unauthenticated" once the client takes over — the
// same sequence the previous mount effect produced.
const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  const isClient = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot,
  );

  const effectiveStatus: AuthStatus =
    isClient && status === "loading" ? "unauthenticated" : status;

  const login = useCallback(async (credentials: LoginCredentials) => {
    void credentials;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    void payload;
  }, []);

  const logout = useCallback(async () => {
    setUser(null);
    setStatus("unauthenticated");
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, status: effectiveStatus, login, register, logout }),
    [user, effectiveStatus, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
