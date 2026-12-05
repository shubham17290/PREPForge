import { cn } from "@/lib/utils";

export function BrandMark({
  size = 36,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-primary/35 bg-[linear-gradient(145deg,rgba(45,226,176,0.22),rgba(20,27,40,0.95)_60%,rgba(240,185,90,0.18))] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_14px_-4px_rgba(45,226,176,0.35)]",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 32 32"
        width={size * 0.72}
        height={size * 0.72}
        fill="none"
      >
        {/* Stylized P/F monogram forged from two bevelled prisms */}
        <path
          d="M8 25V7.5C8 6.7 8.7 6 9.5 6H20l4 4-4 4h-7v3h6.5l-3.5 3.5H13V25H8Z"
          fill="url(#pf-mark-a)"
        />
        <path
          d="M20 6l4 4-4 4 1.6-4L20 6Z"
          fill="url(#pf-mark-b)"
        />
        <circle cx="24.5" cy="23.5" r="1.8" fill="var(--forge)" />
        <defs>
          <linearGradient id="pf-mark-a" x1="8" y1="6" x2="24" y2="25" gradientUnits="userSpaceOnUse">
            <stop stopColor="#7CF7D6" />
            <stop offset="1" stopColor="#1CC897" />
          </linearGradient>
          <linearGradient id="pf-mark-b" x1="20" y1="6" x2="24" y2="14" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FCE2AB" />
            <stop offset="1" stopColor="#F0B95A" />
          </linearGradient>
        </defs>
      </svg>
    </span>
  );
}

export function BrandLockup({
  compact = false,
  markSize = 36,
  className,
}: {
  compact?: boolean;
  markSize?: number;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark size={markSize} />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[17px] font-bold tracking-tight text-ink">
            PREP<span className="text-primary">Forge</span>
          </span>
          <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
            GATE CS &amp; IT
          </span>
        </span>
      )}
    </span>
  );
}
