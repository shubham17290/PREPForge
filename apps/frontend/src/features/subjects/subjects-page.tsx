"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { subjectsService } from "@/services";
import { Card, Badge } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { formatAccuracy } from "@/lib/format";
import { pushWithProgress } from "@/lib/route-progress-store";

export function SubjectsPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const { data, initialLoading, error, retry } = useApi(() => subjectsService.list(), [], {
    key: "subjects:list",
    staleTime: 120_000,
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = data?.items ?? [];
    if (!q) return items;
    return items.filter(
      (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q),
    );
  }, [data, query]);

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Subjects" }]}
        eyebrow="Syllabus map"
        title="Browse subjects"
        description="Explore every GATE CS & IT subject, drill into topics, and preview published questions."
      />

      {initialLoading ? (
        <SkeletonList rows={5} />
      ) : error ? (
        <ErrorState error={error} retry={retry} />
      ) : (data?.items ?? []).length === 0 ? (
        <EmptyState
          icon="subjects"
          message="No subjects published yet."
          cta="Back to dashboard"
          onCta={() => pushWithProgress(router, "/dashboard")}
        />
      ) : (
        <>
          <div className="mb-6 max-w-sm">
            <Input
              leadingIcon="search"
              placeholder="Search subjects…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search subjects"
            />
          </div>
          {filtered.length === 0 ? (
            <EmptyState icon="search" message={`No subjects match “${query}”.`} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((subject) => (
                <Link
                  key={subject.id}
                  href={`/subjects/${subject.id}/topics`}
                  className="group block h-full rounded-lg2"
                >
                  <Card
                    interactive
                    className="flex h-full flex-col justify-between overflow-hidden"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-md2 border border-line bg-surface-2 font-mono text-xs font-semibold text-secondary">
                          {subject.name
                            .split(/\s+/)
                            .map((w) => w[0])
                            .join("")
                            .slice(0, 2)
                            .toUpperCase()}
                        </span>
                        {subject.accuracy !== null && subject.accuracy !== undefined && (
                          <Badge
                            tone={
                              subject.accuracy >= 0.6
                                ? "success"
                                : subject.accuracy >= 0.45
                                  ? "warning"
                                  : "danger"
                            }
                          >
                            {formatAccuracy(subject.accuracy)} accuracy
                          </Badge>
                        )}
                      </div>
                      <h2 className="mt-4 text-base font-semibold text-ink transition-colors group-hover:text-ink">
                        {subject.name}
                      </h2>
                      <div className="mt-3 flex items-center gap-4 text-xs text-secondary">
                        <span className="flex items-center gap-1.5">
                          <Icon name="layers" size={13} />
                          {subject.questions_count} questions
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Icon name="subjects" size={13} />
                          {subject.topics_count} topics
                        </span>
                      </div>
                    </div>
                    <div className="mt-5 flex items-center justify-between border-t border-line-subtle pt-3.5 text-xs font-medium text-secondary transition-colors group-hover:text-ink">
                      <span>Explore topics</span>
                      <Icon
                        name="arrow-right"
                        size={15}
                        className="transition-transform duration-200 group-hover:translate-x-1"
                      />
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
