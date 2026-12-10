import type { Metadata } from "next";
import { ProfilePage } from "@/features/student/profile-page";
import { RequireAuth } from "@/components/layout/guards";

export const metadata: Metadata = { title: "Profile", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <RequireAuth>
      <ProfilePage />
    </RequireAuth>
  );
}
