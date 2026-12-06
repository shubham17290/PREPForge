import type { Metadata } from "next";
import { NotesPage } from "@/features/notes/notes-page";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = { title: "Notes", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <RequireAuth>
      <NotesPage />
    </RequireAuth>
  );
}
