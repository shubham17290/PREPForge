import type { Metadata } from "next";
import { DashboardPage } from "@/features/dashboard/dashboard-page";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <RequireAuth>
      <DashboardPage />
    </RequireAuth>
  );
}
