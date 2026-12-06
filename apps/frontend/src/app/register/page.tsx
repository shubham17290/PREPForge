import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create your free PREPForge account for GATE CS & IT PYQ practice.",
};
import { Suspense } from "react";
import { RegisterPage } from "@/features/auth/register-page";

export default function Page() { return <Suspense><RegisterPage /></Suspense>; }