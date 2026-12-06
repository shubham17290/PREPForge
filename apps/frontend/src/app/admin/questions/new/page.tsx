import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "New question",
  robots: { index: false, follow: false },
};
import { AdminQuestionEditorPage } from "@/features/admin/admin-question-editor-page";
import { RequireAdmin } from "@/components/layout/guards";

export default function Page() { return <RequireAdmin allowModerator={false}><AdminQuestionEditorPage /></RequireAdmin>; }
