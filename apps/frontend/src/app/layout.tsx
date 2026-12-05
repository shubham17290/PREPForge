import type { Metadata, Viewport } from "next";
import "@/styles/globals.css";
import { AuthProvider } from "@/features/auth/auth-provider";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { ToastProvider } from "@/components/ui/overlay";
import { AppShell } from "@/components/layout/app-shell";
import { THEME_INIT_SCRIPT } from "@/components/ui/theme-toggle";
import { SIDEBAR_INIT_SCRIPT } from "@/components/layout/rail";

export const metadata: Metadata = {
  title: {
    default: "PREPForge — GATE CS & IT PYQ Practice",
    template: "%s · PREPForge",
  },
  description:
    "Forge your GATE CS & IT preparation with topic-wise PYQ practice, instant MCQ/MSQ/NAT grading, mistake recovery, and precision analytics.",
  applicationName: "PREPForge",
};

export const viewport: Viewport = {
  themeColor: "#06090f",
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
            <MotionProvider>
              <AppShell>{children}</AppShell>
            </MotionProvider>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
