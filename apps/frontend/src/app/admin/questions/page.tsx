import type { Metadata } from "next";
import { AdminQuestionsPage } from "@/features/admin/admin-questions-list-page";
import { RequireAdmin } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Questions · Admin",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAdmin>
      <AdminQuestionsPage />
    </RequireAdmin>
  );
}
