import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Question review & edit",
  robots: { index: false, follow: false },
};
import { AdminQuestionEditorPage } from "@/features/admin/admin-question-editor-page";
import { RequireAdmin } from "@/components/layout/guards";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return (
    <RequireAdmin>
      <AdminQuestionEditorPage editId={id} />
    </RequireAdmin>
  );
}
