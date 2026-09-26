"use client";

// PHASE 5 §6 — Display primitives:
// Card, CardTitle, Badge, StatCard, SegmentProgress, ProgressBar.

import { forwardRef, type ElementType, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// =============================================================================
// Card
// =============================================================================

export interface CardProps extends HTMLAttributes<HTMLElement> {
  readonly as?: ElementType;
}

/**
 * Surface container with border, padding, and low shadow.
 * Polymorphic — renders `<section>` by default; pass `as` for `<article>`, `<div>`, etc.
 */
export const Card = forwardRef<HTMLElement, CardProps>(function Card(
  { as: Component = "section", className, children, ...rest },
  ref
) {
  return (
    <Component
      {...rest}
      ref={ref}
      className={cn("rounded-md2 border border-line bg-surface p-5 shadow-low", className)}
    >
      {children}
    </Component>
  );
});

Card.displayName = "Card";

// =============================================================================
// CardTitle
// =============================================================================

type HeadingLevel = "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

export interface CardTitleProps extends Omit<HTMLAttributes<HTMLHeadingElement>, "children"> {
  readonly as?: HeadingLevel;
  readonly children: ReactNode;
}

/** Section heading inside a Card. Defaults to `<h2>`. */
export const CardTitle = forwardRef<HTMLHeadingElement, CardTitleProps>(function CardTitle(
  { as: Tag = "h2", className, children, ...rest },
  ref
) {
  return (
    <Tag {...rest} ref={ref} className={cn("mb-3 text-lg font-semibold text-ink", className)}>
      {children}
    </Tag>
  );
});

CardTitle.displayName = "CardTitle";

// =============================================================================
// Badge
// =============================================================================

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

const BADGE_TONE: Record<BadgeTone, string> = {
  neutral: "bg-surface-2 text-muted",
  info: "bg-info-soft text-info",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

export interface BadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  readonly tone?: BadgeTone;
  readonly children: ReactNode;
}

/** Inline status pill. */
export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(function Badge(
  { tone = "neutral", className, children, ...rest },
  ref
) {
  return (
    <span
      {...rest}
      ref={ref}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        BADGE_TONE[tone],
        className
      )}
    >
      {children}
    </span>
  );
});

Badge.displayName = "Badge";

// -----------------------------------------------------------------------------
// Difficulty → Badge tone
// -----------------------------------------------------------------------------

const DIFFICULTY_TONE: Record<string, BadgeTone> = {
  easy: "success",
  medium: "warning",
  hard: "danger",
};

/** Maps a difficulty label to a Badge tone. Falls back to `"warning"`. */
export function difficultyTone(difficulty: string): BadgeTone {
  return DIFFICULTY_TONE[difficulty] ?? "warning";
}

// =============================================================================
// StatCard
// =============================================================================

export interface StatCardProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  readonly label: string;
  readonly value: ReactNode;
  readonly sub?: string;
  readonly emphasis?: boolean;
}

/** Small metric tile — label + big value + optional caption. */
export const StatCard = forwardRef<HTMLDivElement, StatCardProps>(function StatCard(
  { label, value, sub, emphasis = false, className, ...rest },
  ref
) {
  return (
    <div
      {...rest}
      ref={ref}
      className={cn(
        "rounded-md2 border p-4 shadow-low",
        emphasis ? "border-primary bg-[color:var(--primary-soft)]" : "border-line bg-surface",
        className
      )}
    >
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className={cn("mt-1 text-3xl font-bold", emphasis ? "text-primary" : "text-ink")}>
        {value}
      </p>
      {sub ? <p className="mt-0.5 text-xs text-muted">{sub}</p> : null}
    </div>
  );
});

StatCard.displayName = "StatCard";

// =============================================================================
// SegmentProgress
// =============================================================================

export type SegmentState = "answered" | "correct" | "incorrect" | "marked" | "unanswered";

const SEGMENT_COLOR: Record<SegmentState, string> = {
  answered: "bg-primary",
  correct: "bg-primary",
  incorrect: "bg-danger",
  marked: "bg-warning",
  unanswered: "bg-line",
};

export interface SegmentProgressProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  readonly states: readonly SegmentState[];
}

/**
 * Per-question state bar (Phase 5 §8.2). One thin segment per question,
 * colored by state. Positional — segments are never reordered.
 */
export const SegmentProgress = forwardRef<HTMLDivElement, SegmentProgressProps>(
  function SegmentProgress({ states, className, ...rest }, ref) {
    const answered = states.filter((s) => s !== "unanswered").length;
    const ariaLabel = `${answered} of ${states.length} answered`;

    return (
      <div
        {...rest}
        ref={ref}
        role="img"
        aria-label={ariaLabel}
        className={cn("flex gap-1", className)}
      >
        {states.map((state, index) => (
          <span
            // Positional list — index is a stable key here.

            key={index}
            className={cn(
              "h-1.5 flex-1 rounded-full transition-colors duration-300 motion-reduce:transition-none",
              SEGMENT_COLOR[state]
            )}
          />
        ))}
      </div>
    );
  }
);

SegmentProgress.displayName = "SegmentProgress";

// =============================================================================
// ProgressBar
// =============================================================================

export interface ProgressBarProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  readonly value: number;
  readonly label?: string;
  readonly showLabel?: boolean;
}

/**
 * Accuracy-style progress bar. Thresholds: ≥60 success, 45–59 warning, <45 danger.
 * Fully accessible via `role="progressbar"` + aria-value attributes.
 */
export const ProgressBar = forwardRef<HTMLDivElement, ProgressBarProps>(function ProgressBar(
  { value, label, showLabel = false, className, ...rest },
  ref
) {
  const percent = Math.min(100, Math.max(0, value));
  const tone = percent >= 60 ? "bg-success" : percent >= 45 ? "bg-warning" : "bg-danger";

  return (
    <div {...rest} ref={ref} className={className}>
      {showLabel && (
        <div className="mb-1 flex items-baseline justify-between text-sm">
          <span className="min-w-0 truncate font-medium">{label}</span>
          <span aria-hidden="true" className="shrink-0 text-xs text-muted">
            {percent}%
          </span>
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 overflow-hidden rounded-full bg-line"
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-150 ease-out motion-reduce:transition-none",
            tone
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
});

ProgressBar.displayName = "ProgressBar";
