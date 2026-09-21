import { HistoryList } from "@/features/history/history-list";
import { RequireAuth } from "@/components/layout/guards";

export default function Page() {
  return (
    <RequireAuth>
      <HistoryList />
    </RequireAuth>
  );
}
