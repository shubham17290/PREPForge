import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordPage } from "@/features/auth/auth-pages";
import { PageLoading } from "@/components/ui/states";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading…" />}>
      <ResetPasswordPage />
    </Suspense>
  );
}
