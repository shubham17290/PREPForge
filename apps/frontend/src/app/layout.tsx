// src/app/layout.tsx  (additions only)
import { MotionProvider } from "@/components/motion/MotionProvider";
// ...your existing imports

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <MotionProvider>
          {/* existing providers / nav / shell */}
          {children}
        </MotionProvider>
      </body>
    </html>
  );
}
