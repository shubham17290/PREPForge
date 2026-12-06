"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

export default function GlobalRouteError({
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
    <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <div
        role="alert"
        className="w-full rounded-lg2 border border-line bg-surface p-8"
      >
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-md2 border border-danger/30 bg-danger-soft text-danger">
          <Icon name="alert" size={20} />
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">
          Something didn&apos;t load right
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-secondary">
          Your saved progress is safe. Retry this view, or head back to your dashboard.
        </p>
        {error.digest && (
          <p className="mt-3 font-mono text-[11px] text-muted">Reference: {error.digest}</p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button onClick={reset}>
            <Icon name="refresh" size={15} />
            Try again
          </Button>
          <Link href="/dashboard">
            <Button variant="secondary">Go to dashboard</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
