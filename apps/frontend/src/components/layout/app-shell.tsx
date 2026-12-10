"use client";

import { Suspense, useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { Rail, useSidebarCollapsed } from "@/components/layout/rail";
import { MobileBar } from "@/components/layout/mobile-bar";
import { MarketingHeader, Topbar } from "@/components/layout/topbar";
import { RouteProgress } from "@/components/layout/route-progress";
import { cn } from "@/lib/utils";

// Auth screens own their split-panel layout; live sessions run in focus mode.
const NO_SHELL_PREFIXES = ["/login", "/register", "/reset-password"];
const PREFETCH_ROUTES = ["/dashboard", "/practice", "/history", "/analytics", "/subjects"] as const;

let prefetchedThisSession = false;

function SkipLink() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-md2 focus:border focus:border-line focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-fill-ink"
    >
      Skip to content
    </a>
  );
}

/** Respect metered connections (Data Saver / 2G) instead of warming 5 routes on slow networks. */
function canIdlePrefetch(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (!conn) return true;
  return !conn.saveData && !/(^|-)2g$/.test(conn.effectiveType ?? "");
}

export function AppShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const { status } = useAuth();
  const [collapsed] = useSidebarCollapsed();
  const isMarketingHome = pathname === "/";
  const isLiveSession = /^\/practice\/[^/]+/.test(pathname);
  const authenticated = status === "authenticated";

  // Warm route bundles during browser idle time so first navigation feels instant.
  useEffect(() => {
    if (!authenticated || prefetchedThisSession || !canIdlePrefetch()) return;
    prefetchedThisSession = true;
    const warm = () => {
      for (const href of PREFETCH_ROUTES) {
        if (href !== pathname) router.prefetch(href);
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 2_500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(warm, 1_200);
    return () => window.clearTimeout(id);
  }, [authenticated, pathname, router]);

  if (isLiveSession) {
    return (
      <>
        <Suspense fallback={null}>
          <RouteProgress />
        </Suspense>
        <SkipLink />
        <main id="main-content">{children}</main>
      </>
    );
  }

  const isAuthScreen = NO_SHELL_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  const showShell = authenticated && !isAuthScreen;

  if (!showShell) {
    return (
      <>
        <Suspense fallback={null}>
          <RouteProgress />
        </Suspense>
        <SkipLink />
        {isMarketingHome && !isAuthScreen ? (
          <>
            <MarketingHeader />
            {children}
          </>
        ) : isAuthScreen ? (
          // AuthCard renders its own <main id="main-content">.
          children
        ) : (
          // Guest 404 / error fallback still needs a SkipLink landmark.
          <main id="main-content">{children}</main>
        )}
      </>
    );
  }

  return (
    <>
      <Suspense fallback={null}>
        <RouteProgress />
      </Suspense>
      <SkipLink />
      <Rail />
      <MobileBar />
      <div
        className={cn(
          "min-h-dvh pb-[calc(4.5rem+env(safe-area-inset-bottom))] transition-[padding] duration-200 md:pb-0",
          collapsed ? "md:pl-[76px]" : "md:pl-[244px]",
        )}
      >
        <Topbar />
        <main id="main-content">{children}</main>
      </div>
    </>
  );
}
