import type { Metadata } from "next";
import { PracticeSessionPage } from "@/features/practice/practice-session";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = {
  title: "Practice session",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;

  return (
    <RequireAuth>
      <PracticeSessionPage sessionId={sessionId} />
    </RequireAuth>
  );
}
