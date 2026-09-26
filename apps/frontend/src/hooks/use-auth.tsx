"use client";

// Thin consumer over the auth context.
//
// The provider + context live in `@/features/auth/auth-provider` — this file
// exposes the `useAuth()` hook and re-exports the shared types so existing
// imports from `@/hooks/use-auth` keep working.

import { useContext } from "react";
import {
  AuthContext,
  type AuthContextValue,
  type AuthStatus,
  type LoginCredentials,
  type RegisterPayload,
} from "@/features/auth/auth-provider";

// -----------------------------------------------------------------------------
// Hook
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

// -----------------------------------------------------------------------------
// Type re-exports (backward-compatible)
// -----------------------------------------------------------------------------

export type { AuthContextValue, AuthStatus, LoginCredentials, RegisterPayload };
