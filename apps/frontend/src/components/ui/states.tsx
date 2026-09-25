"use client";

// PHASE 5 §15 — UX state primitives: Spinner, SkeletonList, EmptyState, ErrorState.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

// =============================================================================
// Spinner
// =============================================================================

export type SpinnerSize = "sm" | "md" | "lg";

const SPINNER_SIZE: Record<SpinnerSize, string> = {
  sm: "size-4",
  md: "size-5",
  lg: "size-8",
};

export interface SpinnerProps {
  /** Accessible label announced to screen readers. Defaults to "Loading". */
  readonly label?: string;
  /** Visual size of the spinner ring. Defaults to "md". */
  readonly size?: SpinnerSize;
  /** Optional className applied to the wrapper. */
  readonly className?: string;
}

/**
 * Inline loading indicator.
 * `role="status"` gives an implicit polite live region — screen readers
 * announce the label once without needing an extra `aria-live` attribute.
 */
export function Spinner({ label = "Loading", size = "md", className }: SpinnerProps) {
  return (
    <div
      role="status"
      className={cn("flex items-center justify-center gap-2 py-8 text-muted", className)}
    >
      <span
        aria-hidden="true"
        className={cn(
          "animate-spin rounded-full border-2 border-line border-t-primary motion-reduce:animate-none",
          SPINNER_SIZE[size]
        )}
      />
      <span className="text-sm">{label}</span>
    </div>
  );
}

// =============================================================================
// SkeletonList
// =============================================================================

export interface SkeletonListProps {
  /** Number of skeleton rows to render. Defaults to 4. */
  readonly rows?: number;
  /** Accessible label announced while loading. Defaults to "Loading content". */
  readonly label?: string;
  /** Optional className applied to the skeleton container. */
  readonly className?: string;
}

/**
 * Placeholder rows rendered while content loads.
 * Wrapped in `role="status"` so screen readers hear the loading label, while
 * the visual skeletons themselves are `aria-hidden`.
 */
export function SkeletonList({
  rows = 4,
  label = "Loading content",
  className,
}: SkeletonListProps) {
  return (
    <div role="status" aria-label={label}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className={cn("flex flex-col gap-3", className)}>
        {Array.from({ length: rows }).map((_, index) => (
          <div
            // Positional placeholders with no stable identity — index is safe.

            key={index}
            className="skeleton h-16 w-full"
          />
        ))}
      </div>
    </div>
  );
}

// =============================================================================
// EmptyState
// =============================================================================

export interface EmptyStateProps {
  /** Decorative icon — string or JSX. Defaults to a file-cabinet emoji. */
  readonly icon?: ReactNode;
  /** Message explaining the empty state. */
  readonly message: string;
  /** Optional call-to-action button label. */
  readonly cta?: string;
  /** Handler for the CTA. Required if `cta` is provided. */
  readonly onCta?: () => void;
}

/** Friendly placeholder for "no data yet" screens. */
export function EmptyState({ icon = "🗂", message, cta, onCta }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-md2 border border-dashed border-line bg-surface px-6 py-12 text-center">
      <span aria-hidden="true" className="text-4xl">
        {icon}
      </span>
      <p className="text-muted">{message}</p>
      {cta && onCta ? (
        <Button type="button" onClick={onCta}>
          {cta}
        </Button>
      ) : null}
    </div>
  );
}

// =============================================================================
// ErrorState
// =============================================================================

export interface ErrorLike {
  readonly code: string;
  readonly message: string;
}

/** Auth/permission error codes that warrant the "locked" icon. */
const FORBIDDEN_CODES = new Set(["FORBIDDEN_ROLE", "FORBIDDEN_NOT_OWNER"]);

export interface ErrorStateProps {
  readonly error: ErrorLike;
  /** Optional retry handler; renders a Retry button when provided. */
  readonly retry?: () => void;
}

/** Inline error surface with an optional retry action. */
export function ErrorState({ error, retry }: ErrorStateProps) {
  const forbidden = FORBIDDEN_CODES.has(error.code);
  const message = error.message.trim() || "Something went wrong.";

  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-md2 border border-danger bg-danger-soft px-6 py-10 text-center"
    >
      <span aria-hidden="true" className="text-3xl">
        {forbidden ? "🔒" : "⚠️"}
      </span>
      <p className="font-medium text-danger">{message}</p>
      {retry ? (
        <Button type="button" variant="secondary" onClick={retry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}
