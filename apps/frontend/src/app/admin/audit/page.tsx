import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Audit log",
  robots: { index: false, follow: false },
};
import { AdminAuditPage } from "@/features/admin/admin-audit-page";
import { RequireAdmin } from "@/components/layout/guards";

export default function Page() { return <RequireAdmin allowModerator={false}><AdminAuditPage /></RequireAdmin>; }
