import type { Metadata } from "next";
import { AdminReportsPage } from "@/features/admin/admin-dashboard-pages";
import { RequireAdmin } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Reports · Admin",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAdmin>
      <AdminReportsPage />
    </RequireAdmin>
  );
}
