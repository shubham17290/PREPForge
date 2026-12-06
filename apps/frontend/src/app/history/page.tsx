import type { Metadata } from "next";
import { HistoryList } from "@/features/history/history-list";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = { title: "History", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <RequireAuth>
      <HistoryList />
    </RequireAuth>
  );
}
