"use client";
// Configure & launch a practice session (topic / subject / mistake) with optional filters.
// Deep links: /practice?mode=topic&topic_id=…&subject_id=…
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { ApiError } from "@/lib/api";
import { practiceService, subjectsService, type PracticeFilters } from "@/services";
import type { Difficulty, Paginated, QuestionTypeCode, TopicSummary } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { useToast } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";
import { pushWithProgress } from "@/lib/route-progress-store";

type Mode = "topic" | "subject" | "mistake";

const MODES: Array<{ value: Mode; title: string; desc: string; icon: IconName }> = [
  {
    value: "topic",
    title: "Topic focus",
    desc: "Laser-target a single syllabus topic.",
    icon: "target",
  },
  {
    value: "subject",
    title: "Subject drill",
    desc: "Mixed questions across a whole subject.",
    icon: "subjects",
  },
  {
    value: "mistake",
    title: "Mistake review",
    desc: "Re-attempt questions you previously missed.",
    icon: "refresh",
  },
];

const COUNT_PRESETS = [5, 10, 15, 20];
const CURRENT_GATE_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from(
  { length: CURRENT_GATE_YEAR - 1989 },
  (_, i) => CURRENT_GATE_YEAR - i,
);

export function PracticeSetupPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { notify } = useToast();

  const [mode, setMode] = useState<Mode>(() => {
    const m = searchParams.get("mode");
    return m === "mistake" ? "mistake" : m === "subject" ? "subject" : "topic";
  });
  const [subjectId, setSubjectId] = useState<string>(searchParams.get("subject_id") ?? "");
  const [topicId, setTopicId] = useState<string>(searchParams.get("topic_id") ?? "");
  const [questionCount, setQuestionCount] = useState(5);
  const [timed, setTimed] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty | "">("");
  const [year, setYear] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<QuestionTypeCode | "">("");
  const [topicQuery, setTopicQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<ApiError | null>(null);

  const subjects = useApi(() => subjectsService.list(), [], {
    key: "subjects:list",
    staleTime: 120_000,
  });
  const topics = useApi<Paginated<TopicSummary> | null>(
    () => (subjectId ? subjectsService.topics(subjectId) : Promise.resolve(null)),
    [subjectId],
    { key: `subjects:topics:${subjectId}`, enabled: Boolean(subjectId), staleTime: 120_000 },
  );

  // Resolve a topic-only deep link (e.g. dashboard weak-topics) to its owning subject.
  const resolvedRef = useRef(false);
  useEffect(() => {
    const subjectsData = subjects.data;
    if (!topicId || subjectId || !subjectsData || resolvedRef.current) return;
    resolvedRef.current = true;
    void (async () => {
      for (const subject of subjectsData.items ?? []) {
        try {
          const { items } = await subjectsService.topics(subject.id);
          if ((items ?? []).some((topic) => topic.id === topicId)) {
            setSubjectId(subject.id);
            break;
          }
        } catch {
          // Best-effort prefill: keep scanning unreadable subjects.
        }
      }
    })();
  }, [topicId, subjectId, subjects.data]);

  const selectedSubject = useMemo(
    () => (subjects.data?.items ?? []).find((subject) => subject.id === subjectId) ?? null,
    [subjects.data, subjectId],
  );

  const topicOptions = useMemo(() => {
    const all = topics.data?.items ?? [];
    const q = topicQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((t) => t.name.toLowerCase().includes(q));
  }, [topics.data, topicQuery]);

  const activeTopicId = (topics.data?.items ?? []).some((topic) => topic.id === topicId)
    ? topicId
    : "";
  const selectedTopic =
    (topics.data?.items ?? []).find((topic) => topic.id === activeTopicId) ?? null;
  const needsTopic = mode === "topic";
  const availablePool =
    mode === "topic"
      ? (selectedTopic?.questions_count ?? null)
      : mode === "subject"
        ? (selectedSubject?.questions_count ?? null)
        : null;
  const effectiveCount =
    availablePool !== null && !difficulty && !year && !typeFilter
      ? Math.min(questionCount, availablePool)
      : questionCount;
  const estimatedMinutes = Math.max(1, Math.round(effectiveCount * 1.8));
  const activeFilterCount = [difficulty, year, typeFilter].filter(Boolean).length;

  const validationMessage = useMemo(() => {
    if (creating) return null;
    if (mode !== "mistake" && !subjectId) return "Pick a subject to continue.";
    if (needsTopic && !activeTopicId) return "Pick a topic to focus this session.";
    if (availablePool === 0) return "No published questions match this selection yet.";
    return null;
  }, [creating, mode, needsTopic, subjectId, activeTopicId, availablePool]);

  async function handleStart() {
    if (creating || validationMessage) return;
    setCreateError(null);
    setCreating(true);
    try {
      const filters: PracticeFilters = {};
      if (mode !== "mistake" && subjectId) filters.subject_id = subjectId;
      if (mode === "topic" && activeTopicId) filters.topic_id = activeTopicId;
      if (difficulty) filters.difficulty = difficulty;
      if (year) filters.year = Number(year);
      if (typeFilter) filters.question_types = [typeFilter];

      const session = await practiceService.create({
        mode,
        filters,
        timed,
        question_count: questionCount,
      });
      notify(`Session ready — ${session.total_questions} question(s) queued.`, "success");
      pushWithProgress(router, `/practice/${session.id}`);
    } catch (error) {
      setCreateError(
        error instanceof ApiError
          ? error
          : new ApiError(500, "UNKNOWN", "Could not start the session."),
      );
    } finally {
      setCreating(false);
    }
  }

  const subjectsEmpty = (subjects.data?.items ?? []).length === 0;

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Practice" }]}
        eyebrow="Session builder"
        title="Start a practice session"
        description="Configure a focused set and get graded against official GATE marking rules."
        badge={<Badge tone="primary">MCQ · MSQ · NAT</Badge>}
      />

      {subjects.initialLoading ? (
        <SkeletonList rows={5} />
      ) : subjects.error ? (
        <ErrorState error={subjects.error} retry={subjects.retry} />
      ) : subjectsEmpty ? (
        <EmptyState
          icon="subjects"
          message="No subjects are published yet. Check back soon to start practicing."
          cta="Back to dashboard"
          onCta={() => pushWithProgress(router, "/dashboard")}
        />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="flex flex-col gap-5">
            {/* Step 1 — format */}
            <Card>
              <StepTitle step={1} title="Choose your format" />
              <div className="grid gap-3 sm:grid-cols-3">
                {MODES.map((choice) => {
                  const active = mode === choice.value;
                  return (
                    <button
                      key={choice.value}
                      type="button"
                      onClick={() => setMode(choice.value)}
                      aria-pressed={active}
                      className={cn(
                        "group rounded-md2 border p-4 text-left transition-colors duration-150",
                        active
                          ? "border-primary bg-surface-2"
                          : "border-line bg-bg hover:border-line-strong hover:bg-surface",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-9 w-9 items-center justify-center rounded-md2 border transition-colors",
                          active
                            ? "border-primary bg-primary text-fill-ink"
                            : "border-line bg-surface-2 text-secondary group-hover:text-ink",
                        )}
                      >
                        <Icon name={choice.icon} size={17} />
                      </span>
                      <span className="mt-3 block text-sm font-medium text-ink">
                        {choice.title}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-secondary">
                        {choice.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>

            {/* Step 2 — scope */}
            {mode === "mistake" ? (
              <Card>
                <StepTitle step={2} title="Mistake recovery" />
                <div className="flex items-start gap-3.5 rounded-md2 border border-line bg-surface-2 p-4">
                  <Icon name="info" size={18} className="mt-0.5 shrink-0 text-secondary" />
                  <div className="text-sm">
                    <p className="font-semibold text-ink">Only unresolved mistakes are queued.</p>
                    <p className="mt-1 text-xs leading-relaxed text-secondary">
                      Questions you answered incorrectly in a completed session and haven&apos;t
                      corrected since. Once you answer a question correctly in practice, it leaves
                      your mistake notebook.
                    </p>
                  </div>
                </div>
              </Card>
            ) : (
              <Card>
                <StepTitle step={2} title={needsTopic ? "Pick subject & topic" : "Pick subject"} />
                <div className="max-w-md">
                  <Select
                    label="Subject"
                    value={subjectId}
                    onChange={(event) => {
                      setSubjectId(event.target.value);
                      setTopicId("");
                      setTopicQuery("");
                    }}
                  >
                    <option value="">— Select a subject —</option>
                    {(subjects.data?.items ?? []).map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name} · {subject.questions_count} questions
                      </option>
                    ))}
                  </Select>
                </div>

                {subjectId && needsTopic && (
                  <div className="mt-5">
                    <div className="mb-2.5 flex items-center justify-between gap-3">
                      <p className="text-[13px] font-semibold text-ink">Topic</p>
                      {(topics.data?.items.length ?? 0) > 6 && (
                        <div className="w-48">
                          <Input
                            leadingIcon="search"
                            placeholder="Filter topics…"
                            value={topicQuery}
                            onChange={(e) => setTopicQuery(e.target.value)}
                            aria-label="Filter topics"
                            className="h-8 min-h-0 py-1 text-xs"
                          />
                        </div>
                      )}
                    </div>
                    {topics.initialLoading ? (
                      <SkeletonList rows={3} />
                    ) : topics.error ? (
                      <ErrorState error={topics.error} retry={topics.retry} />
                    ) : (topics.data?.items ?? []).length === 0 ? (
                      <p className="rounded-md2 border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted">
                        No published questions in this subject yet.
                      </p>
                    ) : topicOptions.length === 0 ? (
                      <p className="rounded-md2 border border-dashed border-line px-4 py-4 text-center text-xs text-muted">
                        No topics match “{topicQuery}”.
                      </p>
                    ) : (
                      <ul className="grid max-h-72 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                        {topicOptions.map((topic) => {
                          const active = topic.id === activeTopicId;
                          return (
                            <li key={topic.id}>
                              <button
                                type="button"
                                onClick={() => setTopicId(active ? "" : topic.id)}
                                aria-pressed={active}
                                className={cn(
                                  "flex min-h-[44px] w-full items-center justify-between gap-3 rounded-md2 border px-3.5 py-2.5 text-left transition-colors",
                                  active
                                    ? "border-primary bg-surface-2 text-ink"
                                    : "border-line bg-bg text-secondary hover:border-line-strong hover:text-ink",
                                )}
                              >
                                <span className="truncate text-[13px] font-medium">
                                  {topic.name}
                                </span>
                                <span className="shrink-0 text-[11px] tabular-nums text-muted">
                                  {topic.questions_count} Qs
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </Card>
            )}

            {/* Step 3 — settings */}
            <Card>
              <StepTitle step={3} title="Session settings" />
              <div className="grid gap-6 sm:grid-cols-2">
                <fieldset>
                  <legend className="mb-2.5 text-[13px] font-semibold text-ink">
                    Question count
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {COUNT_PRESETS.map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setQuestionCount(count)}
                        aria-pressed={questionCount === count}
                        title={`${count} questions`}
                        className={cn(
                          "h-10 min-w-[52px] rounded-md2 border px-3 font-mono text-sm font-semibold transition-colors",
                          questionCount === count
                            ? "border-primary bg-primary text-fill-ink"
                            : "border-line bg-bg text-secondary hover:border-line-strong hover:text-ink",
                        )}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2.5 text-xs text-muted">
                    {availablePool !== null &&
                    availablePool < questionCount &&
                    activeFilterCount === 0
                      ? `Pool has ${availablePool} question${availablePool === 1 ? "" : "s"} — all ${availablePool} will be queued.`
                      : "Randomly sampled without repeats; smaller pools queue every match."}
                  </p>
                </fieldset>

                <div>
                  <p className="mb-2.5 text-[13px] font-semibold text-ink">Exam mode</p>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={timed}
                    onClick={() => setTimed((v) => !v)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-md2 border p-3 text-left transition-colors",
                      timed
                        ? "border-primary bg-surface-2"
                        : "border-line bg-bg hover:border-line-strong",
                    )}
                  >
                    <span
                      className={cn(
                        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
                        timed ? "bg-primary" : "bg-surface-3",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "h-4 w-4 rounded-full transition-transform",
                          timed ? "translate-x-6 bg-fill-ink" : "translate-x-1 bg-muted",
                        )}
                      />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-ink">Timed session</span>
                      <span className="block text-xs text-muted">
                        {timed
                          ? "Verdicts sealed until auto-submit"
                          : "Instant feedback after each save"}
                      </span>
                    </span>
                  </button>
                </div>
              </div>

              {/* Advanced filters */}
              <div className="mt-5 border-t border-line-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  aria-expanded={showFilters}
                  className="flex items-center gap-2 text-xs font-semibold text-muted transition-colors hover:text-ink"
                >
                  <Icon name="filter" size={14} />
                  Advanced filters
                  {activeFilterCount > 0 && <Badge tone="primary">{activeFilterCount}</Badge>}
                  <Icon name={showFilters ? "chevron-down" : "chevron-right"} size={13} />
                </button>
                {showFilters && (
                  <div className="mt-4 grid gap-4 sm:grid-cols-3">
                    <Select
                      label="Difficulty"
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as Difficulty | "")}
                    >
                      <option value="">Any difficulty</option>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </Select>
                    <Select
                      label="GATE year"
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                    >
                      <option value="">All years</option>
                      {YEAR_OPTIONS.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </Select>
                    <Select
                      label="Question type"
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value as QuestionTypeCode | "")}
                    >
                      <option value="">All types</option>
                      <option value="mcq">MCQ (single)</option>
                      <option value="msq">MSQ (multiple)</option>
                      <option value="nat">NAT (numeric)</option>
                    </Select>
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Sticky launch summary */}
          <aside className="lg:sticky lg:top-24">
            <Card>
              <h2 className="text-sm font-semibold tracking-tight text-ink">Session summary</h2>
              <dl className="mt-4 space-y-3 text-sm">
                <SummaryRow
                  label="Format"
                  value={MODES.find((m) => m.value === mode)?.title ?? mode}
                />
                <SummaryRow
                  label="Subject"
                  value={
                    mode === "mistake" ? "Unresolved mistakes" : (selectedSubject?.name ?? "—")
                  }
                />
                {mode === "topic" && (
                  <SummaryRow label="Topic" value={selectedTopic?.name ?? "—"} />
                )}
                <SummaryRow
                  label="Questions"
                  value={
                    availablePool !== null &&
                    availablePool < questionCount &&
                    activeFilterCount === 0
                      ? `${availablePool} available`
                      : `Up to ${questionCount}`
                  }
                />
                <SummaryRow label="Est. time" value={`~${estimatedMinutes} min`} />
                <SummaryRow label="Feedback" value={timed ? "After submit" : "Instant"} />
                <SummaryRow
                  label="Filters"
                  value={
                    activeFilterCount === 0
                      ? "None"
                      : [difficulty, year ? `GATE ${year}` : "", typeFilter.toUpperCase()]
                          .filter(Boolean)
                          .join(" · ")
                  }
                />
              </dl>

              <div className="mt-5 border-t border-line-subtle pt-5">
                <Button
                  size="lg"
                  className="w-full"
                  loading={creating}
                  disabled={Boolean(validationMessage)}
                  onClick={() => void handleStart()}
                >
                  {creating ? "Creating session…" : "Start practice →"}
                </Button>
                {validationMessage && (
                  <p
                    role="note"
                    className="mt-2.5 flex items-start gap-1.5 text-xs font-medium text-warning"
                  >
                    <Icon name="info" size={13} className="mt-0.5 shrink-0" />
                    {validationMessage}
                  </p>
                )}
                {createError && (
                  <p
                    role="alert"
                    className="mt-2.5 rounded-md2 border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-medium text-danger"
                  >
                    {createError.message}
                  </p>
                )}
              </div>

              <ul className="mt-5 space-y-2 text-xs text-muted">
                <li className="flex items-center gap-2">
                  <Icon name="check" size={13} className="text-secondary" /> Answers auto-save on
                  navigation
                </li>
                <li className="flex items-center gap-2">
                  <Icon name="check" size={13} className="text-secondary" /> Wrong answers feed
                  mistake review
                </li>
                <li className="flex items-center gap-2">
                  <Icon name="check" size={13} className="text-secondary" /> Skipped questions never
                  penalised
                </li>
              </ul>
            </Card>

            <Link
              href="/subjects"
              className="mt-3 flex min-h-[44px] items-center justify-center gap-1.5 rounded-md2 border border-line bg-surface text-xs font-medium text-secondary transition-colors hover:border-line-strong hover:text-ink"
            >
              Browse subjects instead →
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}

function StepTitle({ step, title }: { step: number; title: string }) {
  return (
    <div className="mb-4 flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="grid h-6 w-6 place-items-center rounded-md2 border border-line bg-surface-2 font-mono text-[11px] font-medium text-secondary"
      >
        {step}
      </span>
      <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="truncate text-right font-semibold text-ink" title={value}>
        {value}
      </dd>
    </div>
  );
}
