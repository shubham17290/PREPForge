import type { Metadata } from "next";
import { SubjectsPage } from "@/features/subjects/subject-pages";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = { title: "Subjects", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <RequireAuth>
      <SubjectsPage />
    </RequireAuth>
  );
}
