import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterPage, RegisterView } from "@/features/auth/register-page";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create your free PREPForge account for GATE CS & IT PYQ practice.",
};

// The fallback is the full form, so the prerendered HTML is never blank.
export default function Page() {
  return (
    <Suspense fallback={<RegisterView />}>
      <RegisterPage />
    </Suspense>
  );
}
