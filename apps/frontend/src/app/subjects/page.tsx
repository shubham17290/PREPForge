import type { Metadata } from "next";
import { SubjectsPage } from "@/features/subjects/subjects-page";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Subjects",
  description: "Browse GATE CS & IT subjects and topic-wise previous-year questions.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAuth>
      <SubjectsPage />
    </RequireAuth>
  );
}
