import type { Metadata } from "next";
import { DashboardPage } from "@/features/dashboard/dashboard-page";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Dashboard",
  description:
    "Your GATE CS & IT preparation overview, streaks, weak topics, and quick practice launch.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAuth>
      <DashboardPage />
    </RequireAuth>
  );
}
