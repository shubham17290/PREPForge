import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
};
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 py-24 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted">404</p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink">
        This page doesn&apos;t exist
      </h1>
      <p className="mt-2 text-sm text-secondary">
        The link may be broken or the page may have moved.
      </p>
      <Link
        href="/"
        className={buttonVariants({ variant: "primary", size: "md", className: "mt-6" })}
      >
        Back home
      </Link>
    </div>
  );
}
