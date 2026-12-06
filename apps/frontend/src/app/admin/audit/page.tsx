import type { Metadata } from "next";
import { AdminAuditPage } from "@/features/admin/admin-dashboard-pages";
import { RequireAdmin } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Audit log · Admin",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAdmin allowModerator={false}>
      <AdminAuditPage />
    </RequireAdmin>
  );
}
