import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin overview",
  robots: { index: false, follow: false },
};
import { AdminDashboardPage } from "@/features/admin/admin-overview-page";
import { RequireAdmin } from "@/components/layout/guards";

export default function Page() { return <RequireAdmin><AdminDashboardPage /></RequireAdmin>; }
