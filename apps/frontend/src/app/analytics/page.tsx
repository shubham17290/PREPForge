import type { Metadata } from "next";
import { AnalyticsPage } from "@/features/analytics/analytics-page";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = { title: "Analytics", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <RequireAuth>
      <AnalyticsPage />
    </RequireAuth>
  );
}
