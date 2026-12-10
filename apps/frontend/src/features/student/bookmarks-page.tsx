"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { ApiError } from "@/lib/api";
import { studentService } from "@/services";
import { Card, Badge } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { useToast } from "@/components/ui/overlay";
import { formatDate } from "@/lib/format";
import { pushWithProgress } from "@/lib/route-progress-store";

export function BookmarksPage() {
  const [page, setPage] = useState(1);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const router = useRouter();
  const { notify } = useToast();
  const { data, initialLoading, fetching, error, retry } = useApi(
    () => studentService.bookmarks(page),
    [page],
    { key: `bookmarks:page:${page}` },
  );

  async function onRemove(bookmarkId: string) {
    setRemovingId(bookmarkId);
    try {
      await studentService.removeBookmark(bookmarkId);
      notify("Bookmark removed", "info");
      retry();
    } catch (removeError) {
      notify(
        removeError instanceof ApiError ? removeError.message : "Could not remove bookmark.",
        "error",
      );
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Bookmarks" }]}
        eyebrow="Saved for revision"
        title="Bookmarks"
        description="Questions you pinned during practice — revisit them before your next mock."
        badge={
          fetching ? (
            <Badge tone="primary" dot>
              Refreshing…
            </Badge>
          ) : undefined
        }
        actions={
          <Link href="/practice" className={buttonVariants({ variant: "primary" })}>
            <Icon name="sparkles" size={16} />
            Start practice
          </Link>
        }
      />

      {initialLoading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <ErrorState error={error} retry={retry} />
      ) : (data?.items ?? []).length === 0 ? (
        <EmptyState
          icon="bookmark"
          message="No bookmarks yet — star questions while practicing."
          cta="Start practice"
          onCta={() => pushWithProgress(router, "/practice")}
        />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {(data?.items ?? []).map((bookmark) => (
              <li key={bookmark.id}>
                <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/questions/${bookmark.question.id}`}
                      className="line-clamp-2 text-[15px] font-medium leading-relaxed text-ink transition-colors hover:text-secondary"
                    >
                      {bookmark.question.body}
                    </Link>
                    <p className="mt-2 text-xs capitalize text-secondary">
                      {[
                        bookmark.question.subject.name,
                        bookmark.question.topic?.name,
                        bookmark.question.difficulty,
                        `Saved ${formatDate(bookmark.created_at)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/questions/${bookmark.question.id}`}
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      Open
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger hover:bg-danger-soft"
                      loading={removingId === bookmark.id}
                      onClick={() => void onRemove(bookmark.id)}
                    >
                      Remove
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination meta={data?.meta} onPage={setPage} busy={fetching} />
        </>
      )}
    </div>
  );
}
