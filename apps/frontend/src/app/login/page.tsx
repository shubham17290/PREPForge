import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Log in",
  description: "Sign in to your PREPForge GATE CS & IT practice workspace.",
};
import { Suspense } from "react";
import { LoginPage } from "@/features/auth/login-page";

export default function Page() { return <Suspense><LoginPage /></Suspense>; }