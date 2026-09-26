"use client";

import { useContext } from "react";
import {
  AuthContext,
  type AuthContextValue,
  type AuthStatus,
  type LoginCredentials,
  type RegisterPayload,
} from "@/features/auth/auth-provider";

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return context;
}

export type { AuthContextValue, AuthStatus, LoginCredentials, RegisterPayload };
