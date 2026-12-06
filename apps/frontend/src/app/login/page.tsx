import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginPage, LoginView } from "@/features/auth/auth-pages";

export const metadata: Metadata = { title: "Sign in" };

// The fallback is the full form, so the prerendered HTML is never blank.
export default function Page() {
  return (
    <Suspense fallback={<LoginView />}>
      <LoginPage />
    </Suspense>
  );
}
