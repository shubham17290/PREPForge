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
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-muted">
      <div className="relative flex h-12 w-12 items-center justify-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-primary/15" />
        <span className="relative flex h-10 w-10 items-center justify-center rounded-full border border-primary/25 bg-primary-soft">
          <Spinner size="sm" className="text-primary" />
        </span>
      </div>
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function SkeletonList({
  rows = 4,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div
      className={cn("flex flex-col gap-3", className)}
      aria-busy="true"
      aria-label="Loading content"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="rounded-lg2 border border-line bg-surface/60 p-5"
        >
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
}

export function EmptyState({
  icon = "inbox",
  title,
  message,
  cta,
  onCta,
  secondaryCta,
}: EmptyStateProps) {
  return (
    <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-lg2 border border-dashed border-line-strong bg-surface/50 px-6 py-14 text-center">
      <div className="pointer-events-none absolute inset-x-12 top-0 h-24 bg-primary/5 blur-3xl" />
      <div className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-lg2 border border-primary/20 bg-primary-soft text-primary shadow-glow">
        {typeof icon === "string" ? <Icon name={icon as IconName} size={24} /> : icon}
      </div>
      {title && <h3 className="mb-1.5 text-base font-semibold text-ink">{title}</h3>}
      <p className="max-w-sm text-sm text-muted">{message}</p>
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
    (isForbidden
      ? "Access restricted"
      : isNotFound
        ? "Not found"
        : "Something went wrong");
  const message =
    error instanceof Error
      ? error.message
      : "We couldn't load this right now. Please try again.";

  return (
    <div
      role="alert"
      className="relative flex flex-col items-center justify-center overflow-hidden rounded-lg2 border border-danger/25 bg-danger-soft/40 px-6 py-12 text-center"
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg2 border border-danger/25 bg-danger-soft text-danger">
        <Icon name={isForbidden ? "lock" : isNotFound ? "search" : "alert"} size={22} />
      </div>
      <h3 className="mb-1.5 text-base font-semibold text-ink">{heading}</h3>
      <p className="max-w-md text-sm text-muted">{message}</p>
      {retry && !isForbidden && !isNotFound && (
        <Button variant="secondary" size="sm" className="mt-5" onClick={retry}>
          <Icon name="refresh" size={14} />
          Try again
        </Button>
      )}
    </div>
  );
}
