import type { Metadata } from "next";
import { Suspense } from "react";
import { PracticeSetupPage } from "@/features/practice/practice-setup";
import { RequireAuth } from "@/components/layout/guards";
import { PageLoading } from "@/components/ui/states";

export const metadata: Metadata = {
  title: "Practice",
  description: "Configure a timed or self-paced GATE PYQ practice session.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAuth>
      <Suspense fallback={<PageLoading />}>
        <PracticeSetupPage />
      </Suspense>
    </RequireAuth>
  );
}
