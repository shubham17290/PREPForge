import type { Metadata } from "next";
import { BookmarksPage } from "@/features/student/student-pages";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = { title: "Bookmarks", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <RequireAuth>
      <BookmarksPage />
    </RequireAuth>
  );
}
