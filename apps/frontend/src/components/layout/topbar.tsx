"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { useApi } from "@/hooks/use-api";
import { analyticsService } from "@/services";
import { Icon } from "@/components/ui/icon";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { BrandLockup } from "@/components/layout/brand-logo";
import { buttonVariants } from "@/components/ui/button";
import { routeContext } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export function Topbar() {
  const pathname = usePathname() ?? "/";
  const { status, user } = useAuth();
  const inLiveSession = /^\/practice\/[^/]+/.test(pathname);
  const summary = useApi(() => analyticsService.dashboardSummary(), [], {
    enabled: status === "authenticated" && !inLiveSession,
    key: "analytics:summary",
    staleTime: 60_000,
  });

  if (status !== "authenticated" || inLiveSession) return null;

  const { title, section } = routeContext(pathname);
  const streak = summary.data?.streak_days ?? 0;

  return (
    <header className="sticky top-0 z-20 hidden h-16 items-center justify-between gap-4 border-b border-line-subtle bg-navbar px-6 md:flex lg:px-8">
      <div className="flex min-w-0 items-baseline gap-2.5">
        <p className="text-xs text-muted">{section}</p>
        <span aria-hidden="true" className="text-line-strong">
          /
        </span>
        <p className="truncate text-sm font-medium tracking-tight text-ink">{title}</p>
      </div>

      <div className="flex items-center gap-2">
        {streak > 0 && (
          <Link
            href="/analytics"
            className="flex items-center gap-1.5 rounded-md2 border border-line bg-surface px-2.5 py-1.5 text-xs text-secondary transition-colors hover:border-line-strong hover:text-ink"
            title="Current daily practice streak"
          >
            <Icon name="flame" size={13} />
            <span className="tabular-nums text-ink">{streak}</span>
            <span>day{streak === 1 ? "" : "s"}</span>
          </Link>
        )}
        <ThemeToggle />
        <Link
          href="/profile"
          className="flex items-center gap-2 rounded-md2 border border-transparent p-1 pr-2.5 transition-colors hover:bg-surface-2"
        >
          <span
            aria-hidden="true"
            className="grid h-7 w-7 place-items-center rounded-md2 border border-line bg-surface-2 text-xs font-semibold text-ink"
          >
            {(user?.full_name || user?.email || "U").slice(0, 1).toUpperCase()}
          </span>
          <span className="max-w-[120px] truncate text-xs font-medium text-secondary">
            {(user?.full_name || "Account").split(" ")[0]}
          </span>
          <span className="sr-only"> — Open profile</span>
        </Link>
      </div>
    </header>
  );
}

const MARKETING_LINKS = [
  { href: "#subjects", label: "Subjects" },
  { href: "#features", label: "Features" },
  { href: "#workflow", label: "How it works" },
] as const;

export function MarketingHeader() {
  const { status } = useAuth();
  const authenticated = status === "authenticated";
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-line-subtle bg-navbar">
      <div className="mx-auto flex h-16 max-w-content items-center justify-between gap-4 px-4 sm:px-8">
        <Link href="/" className="rounded-md2">
          <BrandLockup markSize={30} />
        </Link>
        <nav
          aria-label="Marketing"
          className="hidden items-center gap-7 text-sm text-secondary md:flex"
        >
          {MARKETING_LINKS.map((link) => (
            <a key={link.href} href={link.href} className="transition-colors hover:text-ink">
              {link.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          {authenticated ? (
            <Link
              href="/dashboard"
              className={cn(buttonVariants({ variant: "primary", size: "sm" }), "gap-1.5")}
            >
              Dashboard
              <Icon name="arrow-right" size={14} />
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="hidden h-9 items-center rounded-md2 px-3 text-sm text-secondary transition-colors hover:text-ink sm:inline-flex"
              >
                Log in
              </Link>
              <Link
                href="/register"
                className={cn(buttonVariants({ variant: "primary", size: "sm" }))}
              >
                Get started
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="marketing-mobile-nav"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="flex h-10 w-10 items-center justify-center rounded-md2 text-secondary transition-colors hover:bg-surface-2 hover:text-ink md:hidden"
          >
            <Icon name={menuOpen ? "x" : "menu"} size={18} />
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav
          id="marketing-mobile-nav"
          aria-label="Marketing mobile"
          className="border-t border-line-subtle bg-navbar px-4 py-3 md:hidden"
        >
          <ul className="flex flex-col gap-1">
            {MARKETING_LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-md2 px-3 py-2.5 text-sm text-secondary transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  {link.label}
                </a>
              </li>
            ))}
            {!authenticated && (
              <li className="border-t border-line-subtle pt-1 sm:hidden">
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-md2 px-3 py-2.5 text-sm text-secondary transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  Log in
                </Link>
              </li>
            )}
          </ul>
        </nav>
      )}
    </header>
  );
}
