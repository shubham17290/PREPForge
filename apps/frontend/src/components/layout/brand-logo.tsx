import { cn } from "@/lib/utils";

export function BrandMark({
  size = 32,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-[7px] border border-line bg-surface-2 text-ink",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <span
        className="font-sans font-bold leading-none tracking-[-0.05em]"
        style={{ fontSize: Math.max(9, Math.round(size * 0.34)) }}
      >
        PF
      </span>
    </span>
  );
}

export function BrandLockup({
  compact = false,
  markSize = 32,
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
          <span className="text-[16px] font-semibold tracking-[-0.03em] text-ink">
            PREPForge
          </span>
          <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
            GATE CS &amp; IT
          </span>
        </span>
      )}
    </span>
  );
}
