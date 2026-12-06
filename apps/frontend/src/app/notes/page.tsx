import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Notes",
  description: "Your personal revision notes attached to GATE questions.",
  robots: { index: false, follow: false },
};
import { NotesPage } from "@/features/notes/notes-page";
import { RequireAuth } from "@/components/layout/guards";

export default function Page() {
  return (
    <RequireAuth>
      <NotesPage />
    </RequireAuth>
  );
}
