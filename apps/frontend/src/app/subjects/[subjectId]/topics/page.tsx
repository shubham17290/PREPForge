import type { Metadata } from "next";
import { TopicsPage } from "@/features/subjects/subject-pages";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = { title: "Topics", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <RequireAuth>
      <TopicsPage />
    </RequireAuth>
  );
}
