"use client";
// Route guards (Phase 5 §2): protected student routes + admin/mod role gates.
import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "./use-auth";
import { replaceWithProgress } from "@/lib/route-progress-store";

export function useRequireAuth(): ReturnType<typeof useAuth> {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? "";

  useEffect(() => {
    if (auth.status === "unauthenticated" || auth.status === "guest") {
      const currentPath = `${pathname}${search ? `?${search}` : ""}`;
      replaceWithProgress(router, `/login?next=${encodeURIComponent(currentPath)}`);
    }
  }, [auth.status, router, pathname, search]);

  return auth;
}
