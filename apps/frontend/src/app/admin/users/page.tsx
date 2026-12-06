import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Manage users",
  robots: { index: false, follow: false },
};
import { AdminUsersPage } from "@/features/admin/admin-users-page";
import { RequireAdmin } from "@/components/layout/guards";

export default function Page() {
  return (
    <RequireAdmin allowModerator={false}>
      <AdminUsersPage />
    </RequireAdmin>
  );
}
