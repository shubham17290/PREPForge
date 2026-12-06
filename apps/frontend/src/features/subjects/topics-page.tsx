"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { subjectsService } from "@/services";
import { Card, Badge, difficultyTone } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { cn } from "@/lib/utils";

export function TopicsPage() {
  const params = useParams<{ subjectId: string }>();
  const [query, setQuery] = useState("");
  const [previewTopicId, setPreviewTopicId] = useState<string | null>(null);
  const subject = useApi(() => subjectsService.detail(params.subjectId), [params.subjectId], {
    key: `subjects:detail:${params.subjectId}`,
    staleTime: 120_000,
  });
  const { data, initialLoading, error, retry } = useApi(
    () => subjectsService.topics(params.subjectId),
    [params.subjectId],
    { key: `subjects:topics:${params.subjectId}`, staleTime: 120_000 },
  );
  const preview = useApi(
    () => subjectsService.topicQuestions(params.subjectId, previewTopicId ?? ""),
    [params.subjectId, previewTopicId],
    {
      key: `subjects:preview:${params.subjectId}:${previewTopicId}`,
      enabled: Boolean(previewTopicId),
      staleTime: 120_000,
    },
  );

  const filteredTopics = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = data?.items ?? [];
    if (!q) return items;
    return items.filter((t) => t.name.toLowerCase().includes(q));
  }, [data, query]);

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Subjects", href: "/subjects" },
          { label: subject.data?.name ?? "Topics" },
        ]}
        eyebrow={subject.data ? `${subject.data.questions_count} questions` : "Syllabus"}
        title={subject.data?.name ?? "Topics"}
        description="Pick a topic for a focused drill, or preview a sample of its published questions first."
        actions={
          <Link
            href={`/practice?mode=subject&subject_id=${params.subjectId}`}
            className={buttonVariants({ variant: "primary" })}
          >
            <Icon name="practice" size={15} />
            Practice whole subject
          </Link>
        }
      />

      {initialLoading ? (
        <SkeletonList rows={5} />
      ) : error ? (
        <ErrorState error={error} retry={retry} />
      ) : (data?.items ?? []).length === 0 ? (
        <EmptyState icon="subjects" message="No questions published for this subject yet." />
      ) : (
        <>
          <div className="mb-5 max-w-sm">
            <Input
              leadingIcon="search"
              placeholder="Filter topics…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Filter topics"
            />
          </div>
          {filteredTopics.length === 0 ? (
            <EmptyState icon="search" message={`No topics match “${query}”.`} />
          ) : (
            <ul className="flex flex-col gap-3">
              {filteredTopics.map((topic) => {
                const expanded = topic.id === previewTopicId;
                return (
                  <li key={topic.id}>
                    <Card className={cn("p-4 sm:p-5", expanded && "border-line-strong")}>
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div className="flex min-w-0 flex-1 items-center gap-3.5">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md2 border border-line bg-surface-2 font-mono text-xs font-medium text-secondary">
                            {String(topic.sort_order || 0).padStart(2, "0")}
                          </span>
                          <div className="min-w-0">
                            <h2 className="truncate text-[15px] font-semibold text-ink">
                              {topic.name}
                            </h2>
                            <p className="text-xs text-muted">
                              {topic.questions_count} published questions
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewTopicId(expanded ? null : topic.id)}
                            aria-expanded={expanded}
                            className={buttonVariants({ variant: "ghost", size: "sm" })}
                          >
                            <Icon name={expanded ? "chevron-down" : "eye"} size={15} />
                            Preview
                          </button>
                          <Link
                            href={`/practice?mode=topic&topic_id=${topic.id}&subject_id=${params.subjectId}`}
                            className={buttonVariants({ variant: "primary", size: "sm" })}
                          >
                            Practice
                            <Icon name="arrow-right" size={14} />
                          </Link>
                        </div>
                      </div>

                      {expanded && (
                        <div className="mt-4 border-t border-line-subtle pt-4">
                          {preview.initialLoading ? (
                            <SkeletonList rows={2} />
                          ) : preview.error ? (
                            <ErrorState error={preview.error} retry={preview.retry} />
                          ) : (preview.data?.items ?? []).length === 0 ? (
                            <p className="py-3 text-center text-sm text-secondary">
                              No published questions in this topic yet.
                            </p>
                          ) : (
                            <ul className="grid gap-2.5 md:grid-cols-3">
                              {(preview.data?.items ?? []).slice(0, 3).map((question) => (
                                <li
                                  key={question.id}
                                  className="flex flex-col justify-between rounded-md2 border border-line bg-bg p-3.5"
                                >
                                  <p className="line-clamp-3 text-[13px] leading-relaxed text-ink">
                                    {question.body}
                                  </p>
                                  <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5">
                                    <div className="flex flex-wrap gap-1.5">
                                      <Badge tone="info">{question.type_code.toUpperCase()}</Badge>
                                      <Badge tone="neutral">GATE {question.gate_year}</Badge>
                                      <Badge tone={difficultyTone(question.difficulty)}>
                                        {question.difficulty}
                                      </Badge>
                                    </div>
                                    <Link
                                      href={`/questions/${question.id}`}
                                      className="shrink-0 text-xs font-medium text-ink underline-offset-4 hover:underline"
                                    >
                                      Open →
                                    </Link>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
