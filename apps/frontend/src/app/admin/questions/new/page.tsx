import type { Metadata } from "next";
import { AdminQuestionEditorPage } from "@/features/admin/admin-question-editor-page";
import { RequireAdmin } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "New question · Admin",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAdmin allowModerator={false}>
      <AdminQuestionEditorPage />
    </RequireAdmin>
  );
}
