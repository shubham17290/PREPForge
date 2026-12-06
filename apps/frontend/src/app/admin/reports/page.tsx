import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Question reports",
  robots: { index: false, follow: false },
};
import { AdminReportsPage } from "@/features/admin/admin-reports-page";
import { RequireAdmin } from "@/components/layout/guards";

export default function Page() {
  return (
    <RequireAdmin>
      <AdminReportsPage />
    </RequireAdmin>
  );
}
