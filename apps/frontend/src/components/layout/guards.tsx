"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { PageLoading } from "@/components/ui/states";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { useRequireAuth } from "@/hooks/use-guards";

interface GuardProps {
  readonly children: ReactNode;
  /** When true (default), moderators may view; when false only admins. */
  readonly allowModerator?: boolean;
}

function AccessDenied({ adminOnly = false }: { adminOnly?: boolean }) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-6 py-16 text-center">
      <div
        role="alert"
        aria-live="assertive"
        className="w-full rounded-lg2 border border-line-strong bg-surface/80 p-8 shadow-low surface-sheen"
      >
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-lg2 border border-forge/30 bg-forge-soft text-forge">
          <Icon name="lock" size={24} />
        </div>
        <h1 className="text-xl font-bold tracking-tight">You don&apos;t have access</h1>
        <p className="mt-2 text-sm text-muted">
          {adminOnly
            ? "This area is restricted to administrators. Moderators can review and publish questions and resolve student reports from the question studio."
            : "This area is restricted to moderators and admins. If you believe this is a mistake, please contact an administrator."}
        </p>
        <Link href="/dashboard" className="mt-6 inline-block">
          <Button variant="secondary">Back to dashboard</Button>
        </Link>
      </div>
    </div>
  );
}

export function RequireAuth({ children }: GuardProps) {
  const auth = useRequireAuth();
  if (auth.status === "unauthenticated" || auth.status === "guest") return null;
  if (auth.status !== "authenticated") {
    return <PageLoading label="Checking your session…" />;
  }
  return <>{children}</>;
}

export function RequireAdmin({ children, allowModerator = true }: GuardProps) {
  const auth = useRequireAuth();
  if (auth.status === "unauthenticated" || auth.status === "guest") return null;
  if (auth.status !== "authenticated") {
    return <PageLoading label="Checking your session…" />;
  }

  const isAuthorized =
    auth.user?.role === "admin" ||
    (allowModerator && auth.user?.role === "moderator");

  if (!isAuthorized) return <AccessDenied adminOnly={!allowModerator} />;
  return <>{children}</>;
}
