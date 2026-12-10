import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};
import { LandingPage } from "@/features/landing/landing-page";

export default function Page() {
  return <LandingPage />;
}
