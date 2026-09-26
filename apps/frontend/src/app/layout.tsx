import "@/styles/globals.css";
import { AuthProvider } from "@/features/auth/auth-provider";
import { MotionProvider } from "@/components/motion/MotionProvider";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <MotionProvider>{children}</MotionProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
