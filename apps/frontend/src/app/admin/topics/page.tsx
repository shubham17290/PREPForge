import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Manage topics",
  robots: { index: false, follow: false },
};
import { AdminTopicsPage } from "@/features/admin/admin-taxonomy-pages";
import { RequireAdmin } from "@/components/layout/guards";

export default function Page() { return <RequireAdmin allowModerator={false}><AdminTopicsPage /></RequireAdmin>; }
