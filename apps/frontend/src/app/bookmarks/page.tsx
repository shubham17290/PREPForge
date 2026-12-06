import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Bookmarks",
  description: "Saved GATE CS & IT questions for focused revision.",
  robots: { index: false, follow: false },
};
import { BookmarksPage } from "@/features/student/bookmarks-page";
import { RequireAuth } from "@/components/layout/guards";

export default function Page() { return <RequireAuth><BookmarksPage /></RequireAuth>; }
