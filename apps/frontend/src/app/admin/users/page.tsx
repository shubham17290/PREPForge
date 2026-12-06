import type { Metadata } from "next";
import { AdminUsersPage } from "@/features/admin/admin-dashboard-pages";
import { RequireAdmin } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Users · Admin",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAdmin allowModerator={false}>
      <AdminUsersPage />
    </RequireAdmin>
  );
}
