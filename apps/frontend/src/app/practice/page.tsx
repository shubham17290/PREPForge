import type { Metadata } from "next";
import { Suspense } from "react";
import { PracticeSetupPage } from "@/features/practice/practice-setup";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = { title: "Practice", robots: { index: false, follow: false } };

export default function Page() { return <RequireAuth><Suspense><PracticeSetupPage /></Suspense></RequireAuth>; }
