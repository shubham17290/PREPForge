import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Practice setup",
  description: "Configure a timed or self-paced GATE PYQ practice session.",
  robots: { index: false, follow: false },
};
import { Suspense } from "react";
import { PracticeSetupPage } from "@/features/practice/practice-setup";
import { RequireAuth } from "@/components/layout/guards";

export default function Page() { return <RequireAuth><Suspense><PracticeSetupPage /></Suspense></RequireAuth>; }
