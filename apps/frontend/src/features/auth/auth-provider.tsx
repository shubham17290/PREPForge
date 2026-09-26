"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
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

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  useEffect(() => {
    setStatus("unauthenticated");
  }, []);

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
    () => ({ user, status, login, register, logout }),
    [user, status, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
