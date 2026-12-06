import type { Metadata, Viewport } from "next";
// Self-hosted variable fonts (no runtime request to Google; works offline/CI).
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@/styles/globals.css";
import { AuthProvider } from "@/features/auth/auth-provider";
import { ToastProvider } from "@/components/ui/overlay";
import { AppShell } from "@/components/layout/app-shell";
import { THEME_INIT_SCRIPT, SIDEBAR_INIT_SCRIPT } from "@/lib/init-scripts";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "PREPForge — GATE CS & IT PYQ Practice",
    template: "%s · PREPForge",
  },
  description:
    "Forge your GATE CS & IT preparation with topic-wise PYQ practice, instant MCQ/MSQ/NAT grading, mistake recovery, and precision analytics.",
  applicationName: "PREPForge",
  openGraph: {
    type: "website",
    siteName: "PREPForge",
    title: "PREPForge — GATE CS & IT PYQ Practice",
    description:
      "Topic-wise GATE CS & IT previous-year questions with official negative marking, timed mocks, and analytics.",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `${THEME_INIT_SCRIPT}${SIDEBAR_INIT_SCRIPT}`,
          }}
        />
      </head>
      <body>
        <AuthProvider>
          <ToastProvider>
            <AppShell>{children}</AppShell>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
