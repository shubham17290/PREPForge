import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Question studio",
  robots: { index: false, follow: false },
};
import { AdminQuestionsPage } from "@/features/admin/admin-questions-list-page";
import { RequireAdmin } from "@/components/layout/guards";

export default function Page() { return <RequireAdmin><AdminQuestionsPage /></RequireAdmin>; }
