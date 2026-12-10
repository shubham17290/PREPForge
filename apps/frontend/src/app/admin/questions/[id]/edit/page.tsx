import type { Metadata } from "next";
import { AdminQuestionEditorPage } from "@/features/admin/admin-question-editor-page";
import { RequireAdmin } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Edit question · Admin",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return (
    <RequireAdmin>
      <AdminQuestionEditorPage editId={id} />
    </RequireAdmin>
  );
}
