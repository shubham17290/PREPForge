import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Reset password",
  description: "Reset your PREPForge account password.",
};
import { Suspense } from "react";
import { ResetPasswordPage } from "@/features/auth/reset-password-page";

export default function Page() { return <Suspense><ResetPasswordPage /></Suspense>; }