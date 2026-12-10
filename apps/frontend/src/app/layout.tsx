import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
// Self-hosted variable fonts (no runtime request to Google; works offline/CI).
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@/styles/globals.css";
import { AuthProvider } from "@/features/auth/auth-provider";
import { ToastProvider } from "@/components/ui/overlay";
import { AppShell } from "@/components/layout/app-shell";
import { THEME_INIT_SCRIPT, SIDEBAR_INIT_SCRIPT } from "@/lib/init-scripts";
import { resolveServerAuth } from "@/lib/server-auth";
import { extractNonceFromCsp } from "@/lib/csp";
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
  alternates: { canonical: "/" },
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
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [initialAuth, requestHeaders] = await Promise.all([resolveServerAuth(), headers()]);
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
            <AppShell>{children}</AppShell>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
