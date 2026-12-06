import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Manage subjects",
  robots: { index: false, follow: false },
};
import { AdminSubjectsPage } from "@/features/admin/admin-taxonomy-pages";
import { RequireAdmin } from "@/components/layout/guards";

export default function Page() { return <RequireAdmin allowModerator={false}><AdminSubjectsPage /></RequireAdmin>; }
