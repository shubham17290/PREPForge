"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { Rail, useSidebarCollapsed } from "@/components/layout/rail";
import { MobileBar } from "@/components/layout/mobile-bar";
import { MarketingHeader, Topbar } from "@/components/layout/topbar";
import { cn } from "@/lib/utils";

// Auth screens own their split-panel layout; live sessions run in focus mode.
const NO_SHELL_PREFIXES = ["/login", "/register", "/reset-password"];

export function AppShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const { status } = useAuth();
  const [collapsed] = useSidebarCollapsed();
  const isMarketingHome = pathname === "/";
  const isLiveSession = /^\/practice\/[^/]+/.test(pathname);

  if (isLiveSession) {
    return <main id="main-content">{children}</main>;
  }

  const showShell =
    !NO_SHELL_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    ) && (!isMarketingHome || status === "authenticated");

  if (!showShell) {
    if (isMarketingHome && status !== "authenticated") {
      return (
        <>
          <MarketingHeader />
          {children}
        </>
      );
    }
    return <>{children}</>;
  }

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md2 focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-fill-ink"
      >
        Skip to content
      </a>
      <Rail />
      <MobileBar />
      <div
        className={cn(
          "min-h-dvh pb-20 transition-[padding] duration-300 ease-spring md:pb-0",
          status === "authenticated" && (collapsed ? "md:pl-[76px]" : "md:pl-[244px]"),
        )}
      >
        <Topbar />
        <main id="main-content">{children}</main>
      </div>
    </>
  );
}
