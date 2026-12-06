import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "@/styles/globals.css";
import { AuthProvider } from "@/features/auth/auth-provider";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { ToastProvider } from "@/components/ui/overlay";
import { AppShell } from "@/components/layout/app-shell";
import { THEME_INIT_SCRIPT, SIDEBAR_INIT_SCRIPT } from "@/lib/init-scripts";
import { resolveServerAuth } from "@/lib/server-auth";
import { env } from "@/lib/env";
import { extractNonceFromCsp } from "@/lib/csp";

export const metadata: Metadata = {
  title: {
    default: "PREPForge — GATE CS & IT PYQ Practice",
    template: "%s · PREPForge",
  },
  description:
    "Forge your GATE CS & IT preparation with topic-wise PYQ practice, instant MCQ/MSQ/NAT grading, mistake recovery, and precision analytics.",
  applicationName: "PREPForge",
  metadataBase: new URL(env.appBaseUrl ?? "https://prepforge.app"),
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "PREPForge",
    title: "PREPForge — GATE CS & IT PYQ Practice",
    description:
      "Topic-wise GATE CS & IT PYQs, authentic MCQ/MSQ/NAT grading, timed mocks, mistake recovery, and precision analytics.",
  },
  twitter: {
    card: "summary",
    title: "PREPForge — GATE CS & IT PYQ Practice",
    description:
      "Topic-wise GATE CS & IT PYQs, authentic grading, timed mocks, and precision analytics.",
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [initialAuth, requestHeaders] = await Promise.all([
    resolveServerAuth(),
    headers(),
  ]);
  const nonce = extractNonceFromCsp(requestHeaders.get("content-security-policy"));

  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `${THEME_INIT_SCRIPT}${SIDEBAR_INIT_SCRIPT}`,
          }}
        />
      </head>
      <body>
        <AuthProvider initialAuth={initialAuth}>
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
