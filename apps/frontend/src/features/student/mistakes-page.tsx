"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { questionsService, studentService, subjectsService } from "@/services";
import type { PublicQuestion } from "@/types/api";
import { Card, Badge, difficultyTone } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { pushWithProgress } from "@/lib/route-progress-store";

export function MistakesPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [subjectId, setSubjectId] = useState("");
  const subjects = useApi(() => subjectsService.list(), [], {
    key: "subjects:list",
    staleTime: 120_000,
  });

  // Backend embeds question previews in /mistakes. Fallback batch fetch only if absent.
  const details = useApi(
    async () => {
      const list = await studentService.mistakes(page, subjectId ? { subject_id: subjectId } : {});
      const rows = await Promise.all(
        (list.items ?? []).map(async (item) => {
          if (item.question?.subject) {
            return {
              id: item.question_id,
              question: item.question as unknown as PublicQuestion,
              lastIncorrectAt: item.last_incorrect_at,
            };
          }
          try {
            const q = await questionsService.get(item.question_id);
            return { id: item.question_id, question: q, lastIncorrectAt: item.last_incorrect_at };
          } catch {
            return null;
          }
        }),
      );
      return { rows: rows.filter((r): r is NonNullable<typeof r> => r !== null), meta: list.meta };
    },
    [page, subjectId],
    { key: `mistakes:${page}:${subjectId}` },
  );

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Mistakes" }]}
        eyebrow="Recovery loop"
        title="Mistake review"
        description="Unresolved misses from completed sessions. Answer correctly in practice to clear them."
        badge={
          details.fetching ? (
            <Badge tone="primary" dot>
              Updating…
            </Badge>
          ) : undefined
        }
        actions={
          <Link href="/practice?mode=mistake" className={buttonVariants({ variant: "primary" })}>
            <Icon name="refresh" size={16} />
            Practice mistakes →
          </Link>
        }
      />

      <div className="mb-5 max-w-xs">
        <Select
          aria-label="Filter mistakes by subject"
          value={subjectId}
          onChange={(e) => {
            setSubjectId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All subjects</option>
          {(subjects.data?.items ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </div>

      {details.initialLoading ? (
        <SkeletonList rows={4} />
      ) : details.error ? (
        <ErrorState error={details.error} retry={details.retry} />
      ) : (details.data?.rows ?? []).length === 0 ? (
        <EmptyState
          icon="check-circle"
          message={
            subjectId ? "No unresolved mistakes in this subject." : "No mistakes — keep it up!"
          }
          cta="Practice more"
          onCta={() => pushWithProgress(router, "/practice")}
        />
      ) : (
        <>
          <ul className="grid gap-4 lg:grid-cols-2">
            {(details.data?.rows ?? []).map(({ id, question, lastIncorrectAt }) => (
              <li key={id}>
                <Link href={`/questions/${id}`} className="group block h-full rounded-lg2">
                  <Card interactive className="flex h-full flex-col justify-between">
                    <p className="line-clamp-3 text-[15px] font-medium leading-relaxed text-ink">
                      {question.body}
                    </p>
                    <div className="mt-4">
                      <div className="flex flex-wrap gap-1.5">
                        {question.type_code && (
                          <Badge tone="primary">{question.type_code.toUpperCase()}</Badge>
                        )}
                        {question.gate_year && (
                          <Badge tone="neutral">GATE {question.gate_year}</Badge>
                        )}
                        {question.difficulty && (
                          <Badge tone={difficultyTone(question.difficulty)} className="capitalize">
                            {question.difficulty}
                          </Badge>
                        )}
                        {question.topic && <Badge tone="neutral">{question.topic.name}</Badge>}
                      </div>
                      <div className="mt-3.5 flex items-center justify-between border-t border-line-subtle pt-3 text-xs">
                        <span className="text-muted">
                          Last missed {formatDate(lastIncorrectAt)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-secondary transition-colors group-hover:text-ink">
                          Open question
                          <Icon
                            name="arrow-right"
                            size={13}
                            className="transition-transform group-hover:translate-x-1"
                          />
                        </span>
                      </div>
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination meta={details.data?.meta} onPage={setPage} busy={details.fetching} />
        </>
      )}
    </div>
  );
}
