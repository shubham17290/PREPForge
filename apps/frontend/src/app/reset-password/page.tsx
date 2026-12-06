import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordPage } from "@/features/auth/reset-password-page";
import { PageLoading } from "@/components/ui/states";

export const metadata: Metadata = {
  title: "Reset password",
  description: "Reset your PREPForge account password.",
};

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading…" />}>
      <ResetPasswordPage />
    </Suspense>
  );
}
