"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { useApi } from "@/hooks/use-api";
import { analyticsService } from "@/services";
import { Icon } from "@/components/ui/icon";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { BrandLockup } from "@/components/layout/brand-logo";
import { routeContext } from "@/lib/navigation";

export function Topbar() {
  const pathname = usePathname() ?? "/";
  const { status, user } = useAuth();
  const inLiveSession = /^\/practice\/[^/]+/.test(pathname);
  const summary = useApi(
    () => analyticsService.dashboardSummary(),
    [pathname],
    { enabled: status === "authenticated" && !inLiveSession },
  );

  if (status !== "authenticated" || inLiveSession) return null;

  const { title, section } = routeContext(pathname);
  const streak = summary.data?.streak_days ?? 0;

  return (
    <header className="sticky top-0 z-20 hidden h-16 items-center justify-between gap-4 border-b border-line bg-[color:var(--surface-glass)] px-6 backdrop-blur-xl md:flex lg:px-8">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted/80">
          {section}
        </p>
        <p className="truncate text-[15px] font-semibold tracking-tight text-ink">{title}</p>
      </div>

      <div className="flex items-center gap-2.5">
        {streak > 0 && (
          <Link
            href="/analytics"
            className="flex items-center gap-1.5 rounded-full border border-forge/25 bg-forge-soft px-3 py-1.5 text-xs font-semibold text-forge transition-colors hover:border-forge/50"
            title="Current daily practice streak"
          >
            <Icon name="flame" size={14} />
            <span className="tabular-nums">{streak} day{streak === 1 ? "" : "s"}</span>
          </Link>
        )}
        <ThemeToggle />
        <Link
          href="/profile"
          aria-label="Open profile"
          className="flex items-center gap-2 rounded-full border border-line bg-surface-2/60 py-1 pl-1 pr-3 transition-colors hover:border-primary/35"
        >
          <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-primary/30 to-iris/25 text-xs font-bold text-accent-ink">
            {(user?.full_name || user?.email || "U").slice(0, 1).toUpperCase()}
          </span>
          <span className="max-w-[120px] truncate text-xs font-semibold text-ink">
            {(user?.full_name || "Account").split(" ")[0]}
          </span>
        </Link>
      </div>
    </header>
  );
}

export function MarketingHeader() {
  const { status } = useAuth();
  const authenticated = status === "authenticated";

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-[color:var(--surface-glass)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-content items-center justify-between gap-4 px-4 sm:px-8">
        <Link href="/" aria-label="PREPForge home" className="rounded-md2">
          <BrandLockup markSize={34} />
        </Link>
        <nav aria-label="Marketing" className="hidden items-center gap-7 text-sm font-medium text-muted md:flex">
          <a href="#features" className="transition-colors hover:text-ink">Why PREPForge</a>
          <a href="#subjects" className="transition-colors hover:text-ink">Syllabus</a>
          <a href="#workflow" className="transition-colors hover:text-ink">How it works</a>
        </nav>
        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          {authenticated ? (
            <Link
              href="/dashboard"
              className="inline-flex h-9 items-center gap-1.5 rounded-md2 border border-primary/30 bg-primary-soft px-4 text-xs font-semibold text-accent-ink transition-colors hover:bg-primary/20"
            >
              Open dashboard
              <Icon name="arrow-right" size={14} />
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="hidden h-9 items-center rounded-md2 px-3.5 text-xs font-semibold text-muted transition-colors hover:text-ink sm:inline-flex"
              >
                Log in
              </Link>
              <Link
                href="/register"
                className="inline-flex h-9 items-center rounded-md2 border border-white/15 px-4 text-xs font-semibold text-fill-ink [background:var(--gradient-primary)] transition-all hover:brightness-110"
              >
                Get started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
