import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginPage, LoginView } from "@/features/auth/login-page";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your PREPForge GATE CS & IT practice workspace.",
};

// The fallback is the full form, so the prerendered HTML is never blank.
export default function Page() {
  return (
    <Suspense fallback={<LoginView />}>
      <LoginPage />
    </Suspense>
  );
}
