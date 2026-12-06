import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Profile",
  robots: { index: false, follow: false },
};
import { ProfilePage } from "@/features/student/profile-page";
import { RequireAuth } from "@/components/layout/guards";

export default function Page() { return <RequireAuth><ProfilePage /></RequireAuth>; }
