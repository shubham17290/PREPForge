import type { Metadata } from "next";
import { ResultPage } from "@/features/practice/result-page";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Session result",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <RequireAuth>
      <ResultPage />
    </RequireAuth>
  );
}
