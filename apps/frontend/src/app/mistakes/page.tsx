import type { Metadata } from "next";
import { MistakesPage } from "@/features/student/mistakes-page";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Mistakes",
  description: "Recover previously missed questions with targeted mistake practice.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAuth>
      <MistakesPage />
    </RequireAuth>
  );
}
