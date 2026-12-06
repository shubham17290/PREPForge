import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Session result",
  robots: { index: false, follow: false },
};
import { ResultPage } from "@/features/practice/result-page";
import { RequireAuth } from "@/components/layout/guards";

export default function Page() { return <RequireAuth><ResultPage /></RequireAuth>; }
