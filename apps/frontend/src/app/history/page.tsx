import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Practice history",
  description: "Resume in-progress practice sessions and review completed attempt scores.",
  robots: { index: false, follow: false },
};
import { HistoryList } from "@/features/history/history-list";
import { RequireAuth } from "@/components/layout/guards";

export default function Page() {
  return (
    <RequireAuth>
      <HistoryList />
    </RequireAuth>
  );
}
