import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterPage, RegisterView } from "@/features/auth/auth-pages";

export const metadata: Metadata = { title: "Create account" };

// The fallback is the full form, so the prerendered HTML is never blank.
export default function Page() {
  return (
    <Suspense fallback={<RegisterView />}>
      <RegisterPage />
    </Suspense>
  );
}
