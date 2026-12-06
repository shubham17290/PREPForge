import type { Metadata } from "next";
import { MistakesPage } from "@/features/student/student-pages";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = { title: "Mistakes", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <RequireAuth>
      <MistakesPage />
    </RequireAuth>
  );
}
