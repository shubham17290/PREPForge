// src/components/motion/Skeleton.tsx
export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={`skeleton rounded-md bg-white/[0.06] ${className ?? ""}`} />
  );
}
