import type { Metadata } from "next";
import { AnalyticsPage } from "@/features/analytics/analytics-page";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Analytics",
  description: "Subject, topic, difficulty, and 12-week accuracy analytics for your GATE practice.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAuth>
      <AnalyticsPage />
    </RequireAuth>
  );
}
