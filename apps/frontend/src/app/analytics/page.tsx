import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Analytics",
  description: "Subject, topic, difficulty, and 12-week accuracy analytics for your GATE practice.",
  robots: { index: false, follow: false },
};
import { AnalyticsPage } from "@/features/analytics/analytics-page";
import { RequireAuth } from "@/components/layout/guards";

export default function Page() { return <RequireAuth><AnalyticsPage /></RequireAuth>; }
