import type { Metadata } from "next";
import { AdminSubjectsPage } from "@/features/admin/admin-taxonomy-pages";
import { RequireAdmin } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Subjects · Admin",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAdmin allowModerator={false}>
      <AdminSubjectsPage />
    </RequireAdmin>
  );
}
