import type { HTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "@/components/ui/icon";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  /** @deprecated Decorative glows are disabled in the monochromatic system. */
  glow?: "primary" | "forge" | "iris" | "none";
}

export function Card({
  className,
  interactive = false,
  glow: _glow = "none",
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        "relative rounded-lg2 border border-line bg-surface p-5 transition-colors duration-150",
        interactive && "hover:border-line-strong hover:bg-surface-2/50",
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  icon,
  action,
  children,
  ...props
}: HTMLAttributes<HTMLHeadingElement> & {
  icon?: IconName;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h3
        className={cn(
          "flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-ink",
          className,
        )}
        {...props}
      >
        {icon && (
          <span className="flex h-7 w-7 items-center justify-center rounded-md2 border border-line bg-surface-2 text-secondary">
            <Icon name={icon} size={14} />
          </span>
        )}
        {children}
      </h3>
      {action}
    </div>
  );
}

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-sm2 border px-2 py-0.5 text-[11px] font-medium leading-5",
  {
    variants: {
      tone: {
        neutral: "border-line bg-surface-2 text-secondary",
        info: "border-line bg-surface-2 text-secondary",
        iris: "border-line bg-surface-2 text-secondary",
        primary: "border-line-strong bg-surface-2 text-ink",
        forge: "border-line bg-surface-2 text-ink",
        success: "border-success/25 bg-success-soft text-[color:var(--success)]",
        warning: "border-warning/25 bg-warning-soft text-[color:var(--warning)]",
        danger: "border-danger/25 bg-danger-soft text-[color:var(--danger)]",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
}

export function Badge({ tone, dot = false, className, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Difficulty is syllabus metadata, not grading feedback — keep monochrome. */
export function difficultyTone(
  _difficulty?: string | null,
): "neutral" | "success" | "warning" | "danger" {
  return "neutral";
}

export interface StatCardProps {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  emphasis?: boolean;
  icon?: IconName;
  accent?: "primary" | "neutral" | "forge" | "iris" | "success" | "warning" | "danger";
  className?: string;
}

const STAT_ACCENTS = {
  primary: "border-line bg-surface-2 text-secondary",
  neutral: "border-line bg-surface-2 text-secondary",
  forge: "border-line bg-surface-2 text-secondary",
  iris: "border-line bg-surface-2 text-secondary",
  success: "border-success/25 bg-success-soft text-success",
  warning: "border-warning/25 bg-warning-soft text-warning",
  danger: "border-danger/25 bg-danger-soft text-danger",
} as const;

export function StatCard({
  label,
  value,
  sub,
  emphasis: _emphasis = false,
  icon,
  accent = "primary",
  className,
}: StatCardProps) {
  return (
    <Card
      className={cn(
        "flex flex-col justify-between gap-4 p-4 sm:p-5",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-secondary">{label}</span>
        {icon && (
          <span
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-md2 border",
              STAT_ACCENTS[accent],
            )}
          >
            <Icon name={icon} size={14} />
          </span>
        )}
      </div>
      <div>
        <div className="text-2xl font-semibold tabular-nums tracking-tight text-ink sm:text-3xl">
          {value}
        </div>
        {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
      </div>
    </Card>
  );
}

export type SegmentState =
  | "unanswered"
  | "answered"
  | "correct"
  | "incorrect"
  | "marked";

export type SegmentProgressProps = {
  className?: string;
  label?: string;
} & (
  | { states: readonly SegmentState[]; attempted?: never; total?: never; flagged?: never }
  | { states?: never; attempted: number; total: number; flagged?: number }
);

const SEGMENT_COLORS: Record<Exclude<SegmentState, "unanswered">, string> = {
  answered: "bg-primary",
  correct: "bg-success",
  incorrect: "bg-danger",
  marked: "bg-warning",
};

export function SegmentProgress(props: SegmentProgressProps) {
  const { className, label = "Session progress" } = props;
  if (props.states) {
    const total = props.states.length;
    const answered = props.states.filter((s) => s !== "unanswered").length;
    return (
      <div
        className={cn("flex h-1.5 w-full gap-[2px]", className)}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={answered}
        aria-valuetext={`${answered} of ${total} answered`}
      >
        {props.states.map((s, i) => (
          <span
            key={i}
            className={cn(
              "h-full flex-1 rounded-[2px] transition-colors duration-150",
              s === "unanswered" ? "bg-surface-3" : SEGMENT_COLORS[s],
            )}
          />
        ))}
      </div>
    );
  }

  const { attempted, total, flagged = 0 } = props;
  const safeTotal = Math.max(total, 1);
  const attemptedPct = Math.min(100, (attempted / safeTotal) * 100);
  const flaggedPct = Math.min(100 - attemptedPct, (flagged / safeTotal) * 100);
  return (
    <div
      className={cn(
        "flex h-1.5 w-full gap-px overflow-hidden rounded-[3px] bg-surface-3",
        className,
      )}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={attempted}
      aria-valuetext={`${attempted} of ${total} attempted${flagged > 0 ? `, ${flagged} marked` : ""}`}
    >
      <span
        className="anm5-progress h-full bg-primary"
        style={{ width: `${attemptedPct}%` }}
      />
      <span
        className="anm5-progress h-full bg-warning"
        style={{ width: `${flaggedPct}%` }}
      />
    </div>
  );
}

export function ProgressBar({
  value,
  max = 100,
  tone = "primary",
  className,
  label = "Progress",
}: {
  value: number;
  max?: number;
  tone?: "primary" | "success" | "warning" | "danger" | "forge" | "info";
  className?: string;
  label?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const toneClass = {
    primary: "bg-primary",
    success: "bg-success",
    warning: "bg-warning",
    danger: "bg-danger",
    forge: "bg-primary",
    info: "bg-secondary",
  }[tone];
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-[3px] bg-surface-3", className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${Math.round(pct)}%`}
    >
      <div
        className={cn("anm5-progress h-full rounded-[3px]", toneClass)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
