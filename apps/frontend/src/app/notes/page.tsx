import { NotesPage } from "@/features/notes/notes-page";
import { RequireAuth } from "@/components/layout/guards";

export default function Page() {
  return (
    <RequireAuth>
      <NotesPage />
    </RequireAuth>
  );
}
