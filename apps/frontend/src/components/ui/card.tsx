import type { HTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "@/components/ui/icon";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  glow?: "primary" | "forge" | "iris" | "none";
}

export function Card({
  className,
  interactive = false,
  glow = "none",
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        "relative rounded-lg2 border border-line bg-surface/80 p-5 shadow-low surface-sheen backdrop-blur-sm transition-all duration-200 ease-spring",
        interactive &&
          "hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-med",
        glow === "primary" &&
          "overflow-hidden before:pointer-events-none before:absolute before:-right-20 before:-top-24 before:h-48 before:w-48 before:rounded-full before:bg-primary/15 before:blur-3xl",
        glow === "forge" &&
          "overflow-hidden before:pointer-events-none before:absolute before:-right-16 before:-top-20 before:h-44 before:w-44 before:rounded-full before:bg-forge/15 before:blur-3xl",
        glow === "iris" &&
          "overflow-hidden before:pointer-events-none before:absolute before:-right-16 before:-top-20 before:h-44 before:w-44 before:rounded-full before:bg-iris/15 before:blur-3xl",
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
          "flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink",
          className,
        )}
        {...props}
      >
        {icon && (
          <span className="flex h-7 w-7 items-center justify-center rounded-sm2 border border-primary/20 bg-primary-soft text-primary">
            <Icon name={icon} size={15} />
          </span>
        )}
        {children}
      </h3>
      {action}
    </div>
  );
}

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-5 tracking-wide",
  {
    variants: {
      tone: {
        neutral: "border-line-strong bg-surface-2/80 text-muted",
        info: "border-info/25 bg-info-soft text-[color:var(--info)]",
        iris: "border-iris/25 bg-iris-soft text-[color:var(--iris)]",
        primary: "border-primary/30 bg-primary-soft text-accent-ink",
        forge: "border-forge/30 bg-forge-soft text-[color:var(--forge)]",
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

export function difficultyTone(
  difficulty?: string | null,
): "neutral" | "success" | "warning" | "danger" {
  switch (difficulty) {
    case "easy":
      return "success";
    case "medium":
      return "warning";
    case "hard":
      return "danger";
    default:
      return "neutral";
  }
}

export interface StatCardProps {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  emphasis?: boolean;
  icon?: IconName;
  accent?: "primary" | "forge" | "iris" | "success" | "warning" | "danger";
  className?: string;
}

const STAT_ACCENTS = {
  primary: "border-primary/20 bg-primary-soft text-primary",
  forge: "border-forge/25 bg-forge-soft text-forge",
  iris: "border-iris/25 bg-iris-soft text-iris",
  success: "border-success/25 bg-success-soft text-success",
  warning: "border-warning/25 bg-warning-soft text-warning",
  danger: "border-danger/25 bg-danger-soft text-danger",
} as const;

export function StatCard({
  label,
  value,
  sub,
  emphasis = false,
  icon,
  accent = "primary",
  className,
}: StatCardProps) {
  return (
    <Card
      className={cn(
        "group flex flex-col justify-between gap-3 p-4 sm:p-5",
        emphasis && "border-primary/30",
        className,
      )}
      glow={emphasis ? accent === "forge" ? "forge" : accent === "iris" ? "iris" : "primary" : "none"}
    >
      <div className="relative flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">
          {label}
        </span>
        {icon && (
          <span
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-md2 border transition-transform duration-200 group-hover:scale-105",
              STAT_ACCENTS[accent],
            )}
          >
            <Icon name={icon} size={16} />
          </span>
        )}
      </div>
      <div className="relative">
        <div
          className={cn(
            "text-2xl font-bold tabular-nums tracking-tight sm:text-3xl",
            emphasis ? "text-accent-ink" : "text-ink",
          )}
        >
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
} & (
  | { states: readonly SegmentState[]; attempted?: never; total?: never; flagged?: never }
  | { states?: never; attempted: number; total: number; flagged?: number }
);

const SEGMENT_COLORS: Record<Exclude<SegmentState, "unanswered">, string> = {
  answered: "bg-primary",
  correct: "bg-success",
  incorrect: "bg-danger",
  marked: "bg-forge",
};

export function SegmentProgress(props: SegmentProgressProps) {
  const { className } = props;
  if (props.states) {
    const total = props.states.length;
    const answered = props.states.filter((s) => s !== "unanswered").length;
    return (
      <div
        className={cn("flex h-1.5 w-full gap-[2px]", className)}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={answered}
      >
        {props.states.map((s, i) => (
          <span
            key={i}
            className={cn(
              "h-full flex-1 rounded-full transition-colors duration-300",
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
        "flex h-2 w-full gap-px overflow-hidden rounded-full bg-surface-3/70",
        className,
      )}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={attempted}
    >
      <span
        className="anm5-progress h-full rounded-l-full bg-gradient-to-r from-primary-strong to-primary"
        style={{ width: `${attemptedPct}%` }}
      />
      <span
        className="anm5-progress h-full bg-forge"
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
}: {
  value: number;
  max?: number;
  tone?: "primary" | "success" | "warning" | "danger" | "forge" | "info";
  className?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const toneClass = {
    primary: "from-primary-strong to-primary",
    success: "from-emerald-500 to-emerald-400",
    warning: "from-amber-500 to-amber-400",
    danger: "from-rose-500 to-rose-400",
    forge: "from-amber-500 to-forge",
    info: "from-indigo-500 to-iris",
  }[tone];
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-3/70", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <div
        className={cn("anm5-progress h-full rounded-full bg-gradient-to-r", toneClass)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
