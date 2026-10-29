"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Rail } from "@/components/layout/rail";
import { MobileBar } from "@/components/layout/mobile-bar";
import { cn } from "@/lib/utils";

// Auth pages own their own centered card layout — no global shell there.
const NO_SHELL_PREFIXES = ["/login", "/register", "/reset-password"];

export function AppShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const showShell = !NO_SHELL_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (!showShell) {
    return <>{children}</>;
  }

  return (
    <>
      <Rail />
      <MobileBar />
      <div className={cn("md:pl-16", "pb-20 md:pb-0")}>{children}</div>
    </>
  );
}