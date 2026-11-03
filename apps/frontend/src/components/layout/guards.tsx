"use client";

import type { ReactNode } from "react";
import { Spinner } from "@/components/ui/states";
import { useRequireAuth, useRequireRole } from "@/hooks/use-guards";

// ----------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------

interface GuardProps {
  readonly children: ReactNode;
}

// ----------------------------------------------------------------------
// Sub-components (Extracted for Single Responsibility Principle)
// ----------------------------------------------------------------------

/**
 * Standardized loading state used while checking the user's session.
 */
function SessionLoader() {
  return <Spinner label="Checking your session..." />;
}

/**
 * Rendered when a user is authenticated but does not have the required role.
 */
function AccessDenied() {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="mx-auto flex max-w-md flex-col items-center justify-center p-10 text-center"
    >
      <p className="text-4xl" aria-hidden="true">
        🔒
      </p>
      <h1 className="mt-4 text-xl font-bold tracking-tight">
        You don&apos;t have access
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This area is restricted to moderators and admins. If you believe this
        is a mistake, please contact support.
      </p>
    </div>
  );
}

// ----------------------------------------------------------------------
// Guard Components
// ----------------------------------------------------------------------

/**
 * Protects a route by ensuring the user is authenticated.
 * Redirects to login for guests, shows loader while checking, renders children if authenticated.
 */
export function RequireAuth({ children }: GuardProps) {
  const auth = useRequireAuth();

  // Unauthenticated/guests are handled by the hook (redirect to login).
  if (auth.status === "unauthenticated" || auth.status === "guest") return null;

  // Show loader while session is loading.
  if (auth.status !== "authenticated") {
    return <SessionLoader />;
  }

  return <>{children}</>;
}

/**
 * Protects a route by ensuring the user has an "admin" or "moderator" role.
 * Uses a shared session loader and a dedicated AccessDenied UI for unauthorized users.
 */
export function RequireAdmin({ children }: GuardProps) {
  const auth = useRequireRole(["admin", "moderator"]);

  // Unauthenticated/guests are handled by the hook (redirect to login).
  if (auth.status === "unauthenticated" || auth.status === "guest") return null;

  // Show loader while session is loading.
  if (auth.status !== "authenticated") {
    return <SessionLoader />;
  }

  // Clean boolean check for readability
  const isAuthorized =
    auth.user?.role === "admin" || auth.user?.role === "moderator";

  if (!isAuthorized) {
    return <AccessDenied />;
  }

  return <>{children}</>;
}
