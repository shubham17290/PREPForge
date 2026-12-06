"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

// Route-level error boundary: a render crash shows this branded screen inside
// the app shell instead of Next's default error page.
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[route-error]", error);
  }, [error]);

  return (
    <div
      role="alert"
      className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 py-24 text-center"
    >
      <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-md2 border border-line bg-surface-2 text-secondary">
        <Icon name="alert" size={20} />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Something went wrong</h1>
      <p className="mt-2 text-sm text-secondary">
        This page hit an unexpected error. Your saved answers are safe on the server.
      </p>
      {error.digest && (
        <p className="mt-2 font-mono text-xs text-muted">Reference: {error.digest}</p>
      )}
      <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
        <Button onClick={reset}>Try again</Button>
        <Link href="/dashboard" className={buttonVariants({ variant: "secondary" })}>
          Go to dashboard
        </Link>
      </div>
    </div>
  );
}
