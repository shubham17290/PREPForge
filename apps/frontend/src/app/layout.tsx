import "@/styles/globals.css";
import { AuthProvider } from "@/features/auth/auth-provider";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { ToastProvider } from "@/components/ui/overlay";
import { AppShell } from "@/components/layout/app-shell";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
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
