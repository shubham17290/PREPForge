"use client";

// PHASE 5 §6 — Breadcrumb + Pagination.

import Link from "next/link";
import { memo, useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PaginationMeta } from "@/types/api";

// ----------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------

export interface Crumb {
  readonly label: string;
  readonly href?: string;
}

interface BreadcrumbProps {
  readonly items: readonly Crumb[];
}

interface PaginationProps {
  readonly meta?: PaginationMeta;
  readonly onPage: (page: number) => void;
  /** Disables controls during background refetch to prevent double-advance. */
  readonly busy?: boolean;
}

// ----------------------------------------------------------------------
// Breadcrumb
// ----------------------------------------------------------------------

const CRUMB_SEPARATOR = "›";

export const Breadcrumb = memo(function Breadcrumb({ items }: BreadcrumbProps) {
  if (items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          const isLink = !isLast && Boolean(item.href);

          return (
            <li key={item.href ?? `${item.label}-${index}`} className="flex items-center gap-1">
              {index > 0 && (
                <span aria-hidden="true" className="text-muted/60">
                  {CRUMB_SEPARATOR}
                </span>
              )}
              {isLink ? (
                <Link
                  href={item.href!}
                  className="rounded px-0.5 transition-colors duration-150 hover:text-ink"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className={cn("px-0.5", isLast && "font-medium text-ink")}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
});

// ----------------------------------------------------------------------
// Pagination
// ----------------------------------------------------------------------

function scrollToListTop(): void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
}

export function Pagination({ meta, onPage, busy = false }: PaginationProps) {
  const totalPages = useMemo(() => {
    if (!meta || meta.page_size <= 0) return 0;
    return Math.ceil(meta.total / meta.page_size);
  }, [meta]);

  const goPrev = useCallback(() => {
    if (busy || !meta || meta.page <= 1) return;
    onPage(meta.page - 1);
    scrollToListTop();
  }, [busy, meta, onPage]);

  const goNext = useCallback(() => {
    if (busy || !meta || meta.page >= totalPages) return;
    onPage(meta.page + 1);
    scrollToListTop();
  }, [busy, meta, totalPages, onPage]);

  // Hide entirely when there's nothing to paginate.
  if (!meta || meta.total <= meta.page_size || totalPages <= 1) {
    return null;
  }

  const isFirstPage = busy || meta.page <= 1;
  const isLastPage = busy || meta.page >= totalPages;

  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-3">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={isFirstPage}
        aria-disabled={isFirstPage}
        aria-label="Go to previous page"
        onClick={goPrev}
      >
        ← Prev
      </Button>

      <span role="status" aria-live="polite" aria-atomic="true" className="text-sm text-muted">
        Page <span aria-current="page">{meta.page}</span> of {totalPages} · {meta.total} items
      </span>

      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={isLastPage}
        aria-disabled={isLastPage}
        aria-label="Go to next page"
        onClick={goNext}
      >
        Next →
      </Button>
    </nav>
  );
}
