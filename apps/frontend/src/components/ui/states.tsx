import type { ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

export function Spinner({
  size = "md",
  className,
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const px = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-8 w-8" : "h-5 w-5";
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn(
        "inline-block animate-spin rounded-full border-2 border-current border-t-transparent",
        px,
        className,
      )}
    />
  );
}

export function PageLoading({ label = "Loading your workspace…" }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-secondary">
      <Spinner size="md" className="text-ink" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export function SkeletonList({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div
      className={cn("flex flex-col gap-3", className)}
      aria-busy="true"
      aria-label="Loading content"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="rounded-lg2 border border-line bg-surface p-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex-1 space-y-3">
              <div className="skeleton h-3.5 w-2/3" />
              <div className="skeleton h-3 w-1/3 opacity-70" />
            </div>
            <div className="skeleton h-9 w-20 opacity-70" />
          </div>
        </div>
      ))}
    </div>
  );
}

export interface EmptyStateProps {
  icon?: ReactNode | IconName;
  title?: string;
  message: string;
  cta?: string;
  onCta?: () => void;
  secondaryCta?: ReactNode;
  /** Borderless, tighter variant for use inside a Card/panel. */
  compact?: boolean;
}

export function EmptyState({
  icon = "inbox",
  title,
  message,
  cta,
  onCta,
  secondaryCta,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact
          ? "px-4 py-6"
          : "rounded-lg2 border border-dashed border-line bg-surface px-6 py-12",
      )}
    >
      <div
        className={cn(
          "flex items-center justify-center rounded-md2 border border-line bg-surface-2 text-secondary",
          compact ? "mb-2.5 h-8 w-8" : "mb-4 h-10 w-10",
        )}
      >
        {typeof icon === "string" ? (
          <Icon name={icon as IconName} size={compact ? 15 : 18} />
        ) : (
          icon
        )}
      </div>
      {title && <h3 className="mb-1.5 text-base font-semibold text-ink">{title}</h3>}
      <p className="max-w-sm text-sm text-secondary">{message}</p>
      {(cta || secondaryCta) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {cta && onCta && <Button onClick={onCta}>{cta}</Button>}
          {secondaryCta}
        </div>
      )}
    </div>
  );
}

export interface ErrorStateProps {
  error: unknown;
  retry?: () => void;
  title?: string;
}

export function ErrorState({ error, retry, title }: ErrorStateProps) {
  const isForbidden = error instanceof ApiError && error.status === 403;
  const isNotFound = error instanceof ApiError && error.status === 404;
  const heading =
    title ??
    (isForbidden ? "Access restricted" : isNotFound ? "Not found" : "Something went wrong");
  const message =
    error instanceof Error ? error.message : "We couldn't load this right now. Please try again.";

  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-lg2 border border-danger/25 bg-surface px-6 py-12 text-center"
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg2 border border-danger/25 bg-danger-soft text-danger">
        <Icon name={isForbidden ? "lock" : isNotFound ? "search" : "alert"} size={22} />
      </div>
      <h3 className="mb-1.5 text-base font-semibold text-ink">{heading}</h3>
      <p className="max-w-md text-sm text-secondary">{message}</p>
      {retry && !isForbidden && !isNotFound && (
        <Button variant="secondary" size="sm" className="mt-5" onClick={retry}>
          <Icon name="refresh" size={14} />
          Try again
        </Button>
      )}
    </div>
  );
}
