import type { Metadata } from "next";
import { AdminDashboardPage } from "@/features/admin/admin-dashboard-pages";
import { RequireAdmin } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Admin console",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAdmin>
      <AdminDashboardPage />
    </RequireAdmin>
  );
}
