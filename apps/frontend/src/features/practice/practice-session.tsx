"use client";
// Focus-mode live practice: solve, palette, timer, autosave-on-nav, bookmark & notes.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/api";
import { practiceService } from "@/services";
import type { AttemptResponse, PersistedAttempt, SessionQuestion, SessionState } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { Modal, useToast } from "@/components/ui/overlay";
import { formatMarks } from "@/utils/format";
import { invalidateApiCache } from "@/lib/api-cache";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  hydrateAttempts,
  isNotLiveError,
  sameDraft,
  type AnswerDraft,
  type PersistOutcome,
  type SaveStatus,
} from "./session/session-model";
import { Palette, PaletteLegend } from "./session/session-palette";
import { NoteEditorModal, SessionNotLive, SubmitConfirmModal } from "./session/session-dialogs";
import { SessionHud } from "./session/session-hud";
import { SessionQuestionPanel } from "./session/session-question";
import { useSessionClock } from "./session/use-session-clock";
import { useBookmarkToggle } from "./session/use-bookmark-toggle";
import { useQuestionNotes } from "./session/use-question-notes";

export function PracticeSessionPage({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const { notify } = useToast();

  // Answers change XP, streaks and accuracy: drop cached analytics on the way out.
  useEffect(() => () => invalidateApiCache("analytics:"), []);

  const [state, setState] = useState<SessionState | null>(null);
  const [questions, setQuestions] = useState<SessionQuestion[]>([]);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);

  const [current, setCurrent] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, AnswerDraft>>({});
  const [results, setResults] = useState<Record<string, AttemptResponse>>({});
  const [marked, setMarked] = useState<Set<string>>(new Set());

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [markPulse, setMarkPulse] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [notLive, setNotLive] = useState<"completed" | "abandoned" | null>(null);
  // Render-safe mirror of dirtyRef (questions with unsaved local changes).
  const [dirtyIds, setDirtyIds] = useState<ReadonlySet<string>>(new Set());
  const isDesktop = useMediaQuery("(min-width: 1280px)");

  const question = questions[current];
  const { displaySeconds, timeUp, isLiveSession, syncClock } = useSessionClock(state);
  const { isBookmarked, bookmarkPulse, toggleBookmark } = useBookmarkToggle(question?.id);
  const notes = useQuestionNotes(question?.id);

  // Refs mirror mutable state so navigation/timeout/unmount never read stale closures.
  const questionsRef = useRef<SessionQuestion[]>([]);
  const currentRef = useRef(0);
  const draftsRef = useRef<Record<string, AnswerDraft>>({});
  const resultsRef = useRef<Record<string, AttemptResponse>>({});
  const markedRef = useRef<Set<string>>(new Set());
  const savedMarksRef = useRef<Set<string>>(new Set());
  // Last answer the server has stored per question (to tell real edits from no-ops).
  const savedDraftsRef = useRef<Record<string, AnswerDraft>>({});
  const dirtyRef = useRef<Set<string>>(new Set());
  const timeSpentMsRef = useRef<Map<string, number>>(new Map());
  const activeSinceRef = useRef<number>(0);
  const autoSubmittedRef = useRef(false);
  const flushInFlightRef = useRef<Map<string, Promise<PersistOutcome>>>(new Map());

  const markDirty = useCallback((qid: string, dirty: boolean) => {
    if (dirty) dirtyRef.current.add(qid);
    else dirtyRef.current.delete(qid);
    setDirtyIds(new Set(dirtyRef.current));
  }, []);
  const clearDirty = useCallback(() => {
    dirtyRef.current.clear();
    setDirtyIds(new Set());
  }, []);

  const syncDrafts = useCallback((next: Record<string, AnswerDraft>) => {
    draftsRef.current = next;
    setDrafts(next);
  }, []);
  const syncResults = useCallback((next: Record<string, AttemptResponse>) => {
    resultsRef.current = next;
    setResults(next);
  }, []);
  const syncMarked = useCallback((next: Set<string>) => {
    markedRef.current = next;
    setMarked(new Set(next));
  }, []);

  // ── Time tracking (accumulates per question, never relies on 1s-tick state) ──
  const bankActiveTime = useCallback(() => {
    const qid = questionsRef.current[currentRef.current]?.id;
    const nowMs = Date.now();
    if (qid && activeSinceRef.current > 0) {
      const prev = timeSpentMsRef.current.get(qid) ?? 0;
      timeSpentMsRef.current.set(qid, prev + Math.max(0, nowMs - activeSinceRef.current));
    }
    activeSinceRef.current = nowMs;
  }, []);

  const elapsedSecondsFor = useCallback((qid: string, hasAnswer: boolean): number => {
    if (!hasAnswer) return 0;
    const banked = timeSpentMsRef.current.get(qid) ?? 0;
    const live =
      questionsRef.current[currentRef.current]?.id === qid && activeSinceRef.current > 0
        ? Math.max(0, Date.now() - activeSinceRef.current)
        : 0;
    return Math.min(3600, Math.max(1, Math.round((banked + live) / 1000)));
  }, []);

  // ── Bootstrap session ─────────────────────────────────────────────────────
  const bootstrap = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      let sessionState: SessionState;
      let requestStartedAt = Date.now();
      try {
        sessionState = await practiceService.start(sessionId);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          requestStartedAt = Date.now();
          sessionState = await practiceService.state(sessionId);
          if (sessionState.status !== "in_progress") {
            setNotLive(sessionState.status === "abandoned" ? "abandoned" : "completed");
            setState(sessionState);
            return;
          }
        } else {
          throw error;
        }
      }

      const receivedAt = Date.now();
      syncClock(sessionState.server_time, requestStartedAt, receivedAt);
      setState(sessionState);

      const [fetchedQuestions, persisted] = await Promise.all([
        practiceService.questions(sessionId),
        practiceService.attempts(sessionId).catch(() => [] as PersistedAttempt[]),
      ]);
      setQuestions(fetchedQuestions);
      questionsRef.current = fetchedQuestions;

      const hydrated = hydrateAttempts(persisted, fetchedQuestions);
      for (const [qid, ms] of hydrated.timeSpentMs) timeSpentMsRef.current.set(qid, ms);
      const hydratedDrafts = hydrated.drafts;
      const hydratedMarked = hydrated.marked;

      syncDrafts(hydratedDrafts);
      syncResults(hydrated.results);
      syncMarked(hydratedMarked);
      savedMarksRef.current = new Set(hydratedMarked);
      savedDraftsRef.current = { ...hydratedDrafts };
      clearDirty();
      activeSinceRef.current = Date.now();
      setSaveStatus("idle");
    } catch (error) {
      setLoadError(
        error instanceof ApiError ? error : new ApiError(500, "UNKNOWN", "Unexpected error."),
      );
    } finally {
      setLoading(false);
    }
  }, [clearDirty, sessionId, syncClock, syncDrafts, syncMarked, syncResults]);

  useEffect(() => {
    const timer = window.setTimeout(() => void bootstrap(), 0);
    return () => window.clearTimeout(timer);
  }, [bootstrap]);

  // ── Persist helpers ───────────────────────────────────────────────────────
  const persistQuestion = useCallback(
    async (
      qid: string,
      opts: { explicit?: boolean; silent?: boolean } = {},
    ): Promise<PersistOutcome> => {
      if (!state || state.status !== "in_progress") return "not-live";
      const q = questionsRef.current.find((item) => item.id === qid);
      if (!q) return "skipped";
      const draft = draftsRef.current[qid] ?? null;
      const markedForReview = markedRef.current.has(qid);

      if (!draft && opts.explicit) {
        notify("Select an answer first", "error");
        return "skipped";
      }

      const inFlight = flushInFlightRef.current.get(qid);
      if (inFlight) return inFlight;

      const task = (async () => {
        if (opts.explicit) setSaving(true);
        setSaveStatus("saving");
        bankActiveTime();
        try {
          if (draft) {
            const result = await practiceService.attempt(state.id, {
              question_id: qid,
              answer: draft,
              time_taken_seconds: elapsedSecondsFor(qid, true),
              marked_for_review: markedForReview,
            });
            syncResults({ ...resultsRef.current, [qid]: result });
            if (!opts.silent) {
              if (result.is_correct === null || result.is_correct === undefined) {
                notify("Answer saved — verdict revealed after submit", "info");
              } else {
                notify(
                  result.is_correct
                    ? `Correct! +${formatMarks(result.marks)} marks`
                    : q.type_code === "msq"
                      ? "Incorrect — MSQ needs the exact set (no partial credit)"
                      : "Saved — incorrect",
                  result.is_correct ? "success" : "error",
                );
              }
            }
          } else {
            // Cleared selection or mark-only update: persist as an ungraded draft.
            await practiceService.saveDraft(state.id, {
              question_id: qid,
              answer: null,
              time_taken_seconds: 0,
              marked_for_review: markedForReview,
            });
            if (resultsRef.current[qid]) {
              const nextResults = { ...resultsRef.current };
              delete nextResults[qid];
              syncResults(nextResults);
            }
          }
          if (markedForReview) savedMarksRef.current.add(qid);
          else savedMarksRef.current.delete(qid);
          savedDraftsRef.current = { ...savedDraftsRef.current, [qid]: draft };
          // Only clear the dirty flag if nothing changed while the request was in flight.
          const unchanged =
            sameDraft(draftsRef.current[qid] ?? null, draft) &&
            markedRef.current.has(qid) === markedForReview;
          if (unchanged) markDirty(qid, false);
          setSaveStatus(dirtyRef.current.size > 0 ? "dirty" : "saved");
          return "ok";
        } catch (error) {
          setSaveStatus("error");
          if (isNotLiveError(error)) {
            setNotLive("completed");
            setConfirmOpen(false);
            return "not-live";
          }
          if (!opts.silent) {
            notify(error instanceof ApiError ? error.message : "Could not save answer.", "error");
          }
          return "failed";
        } finally {
          flushInFlightRef.current.delete(qid);
          if (opts.explicit) setSaving(false);
        }
      })();

      flushInFlightRef.current.set(qid, task);
      return task;
    },
    [bankActiveTime, elapsedSecondsFor, markDirty, notify, state, syncResults],
  );

  /** Persists every dirty question; reports which ones could not be saved. */
  const flushAllDirty = useCallback(async (): Promise<{ failed: string[]; notLive: boolean }> => {
    bankActiveTime();
    const pending = [...dirtyRef.current];
    const outcomes = await Promise.all(
      pending.map(async (qid) => [qid, await persistQuestion(qid, { silent: true })] as const),
    );
    return {
      failed: outcomes.filter(([, outcome]) => outcome === "failed").map(([qid]) => qid),
      notLive: outcomes.some(([, outcome]) => outcome === "not-live"),
    };
  }, [bankActiveTime, persistQuestion]);

  const onComplete = useCallback(
    async (opts: { auto?: boolean } = {}) => {
      if (!state) return;
      setCompleting(true);
      try {
        let flush = await flushAllDirty();
        if (flush.failed.length > 0 && !flush.notLive) {
          // One quick retry absorbs transient network blips.
          flush = await flushAllDirty();
        }
        if (flush.failed.length > 0 && !flush.notLive && !opts.auto) {
          // Never complete over unsaved answers on a manual submit — the student
          // would silently lose them. Keep the dialog open so they can retry.
          notify(
            `${flush.failed.length} answer${flush.failed.length === 1 ? "" : "s"} could not be saved. Check your connection and submit again.`,
            "error",
          );
          setCompleting(false);
          return;
        }
        if (flush.failed.length > 0 && opts.auto) {
          notify("Time's up — some answers could not be saved before the deadline.", "error");
        }
        await practiceService.complete(state.id);
        router.push(`/results/${state.id}`);
      } catch (error) {
        if (error instanceof ApiError && error.code === "SESSION_ALREADY_COMPLETED") {
          router.push(`/results/${state.id}`);
          return;
        }
        if (isNotLiveError(error)) {
          // Session expired or was finalized elsewhere — result may exist.
          try {
            await practiceService.result(state.id);
            router.push(`/results/${state.id}`);
            return;
          } catch {
            setNotLive("completed");
            setConfirmOpen(false);
          }
        } else {
          notify(error instanceof ApiError ? error.message : "Could not submit session.", "error");
        }
        setCompleting(false);
        autoSubmittedRef.current = false;
      }
    },
    [flushAllDirty, notify, router, state],
  );

  // Timed auto-submit exactly once at zero.
  useEffect(() => {
    if (!timeUp || autoSubmittedRef.current || completing) return;
    autoSubmittedRef.current = true;
    notify("Time's up — submitting your session…", "info");
    void onComplete({ auto: true });
  }, [timeUp, completing, notify, onComplete]);

  // Warn on tab close while unsaved changes exist; best-effort keepalive flush.
  useEffect(() => {
    if (!isLiveSession) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current.size > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isLiveSession]);

  const goTo = useCallback(
    (index: number) => {
      const target = Math.min(questionsRef.current.length - 1, Math.max(0, index));
      if (target === currentRef.current) {
        setPaletteOpen(false);
        return;
      }
      const leavingId = questionsRef.current[currentRef.current]?.id;
      bankActiveTime();
      if (leavingId && dirtyRef.current.has(leavingId)) {
        void persistQuestion(leavingId, { silent: true });
      }
      currentRef.current = target;
      setCurrent(target);
      setPaletteOpen(false);
      activeSinceRef.current = Date.now();
    },
    [bankActiveTime, persistQuestion],
  );

  const onSelectAnswer = useCallback(
    (answer: AnswerDraft) => {
      if (!question) return;
      const qid = question.id;
      syncDrafts({ ...draftsRef.current, [qid]: answer });
      markDirty(qid, true);
      setSaveStatus("dirty");
    },
    [markDirty, question, syncDrafts],
  );

  const toggleMark = useCallback(() => {
    if (!question || state?.status !== "in_progress" || timeUp) return;
    const qid = question.id;
    const next = new Set(markedRef.current);
    if (next.has(qid)) next.delete(qid);
    else next.add(qid);
    syncMarked(next);
    if (savedMarksRef.current.has(qid) !== next.has(qid)) {
      markDirty(qid, true);
      setSaveStatus("dirty");
      // Persist mark flag silently in the background so reloads never lose it.
      void persistQuestion(qid, { silent: true });
    } else if (sameDraft(draftsRef.current[qid] ?? null, savedDraftsRef.current[qid] ?? null)) {
      markDirty(qid, false);
    }
    setMarkPulse((k) => k + 1);
  }, [markDirty, persistQuestion, question, state?.status, syncMarked, timeUp]);

  // Keyboard shortcuts (ignored while typing in inputs/textareas or when modals are open).
  useEffect(() => {
    if (!question || !isLiveSession || timeUp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || confirmOpen || notes.noteModalOpen || paletteOpen) return;

      if (e.key === "ArrowRight" && e.altKey) {
        e.preventDefault();
        goTo(current + 1);
      } else if (e.key === "ArrowLeft" && e.altKey) {
        e.preventDefault();
        goTo(current - 1);
      } else if (e.key.toLowerCase() === "m" && !e.altKey) {
        e.preventDefault();
        toggleMark();
      } else if (
        (question.type_code === "mcq" || question.type_code === "msq") &&
        /^[1-6]$/.test(e.key)
      ) {
        const opt = question.options[Number(e.key) - 1];
        if (opt) {
          e.preventDefault();
          if (question.type_code === "mcq") {
            const currentSelected = draftsRef.current[question.id]?.["option_id"];
            onSelectAnswer(currentSelected === opt.id ? null : { option_id: opt.id });
          } else {
            const existing = new Set(
              (draftsRef.current[question.id]?.["option_ids"] as string[] | undefined) ?? [],
            );
            if (existing.has(opt.id)) existing.delete(opt.id);
            else existing.add(opt.id);
            onSelectAnswer(existing.size > 0 ? { option_ids: [...existing] } : null);
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    confirmOpen,
    current,
    goTo,
    isLiveSession,
    notes.noteModalOpen,
    onSelectAnswer,
    paletteOpen,
    question,
    timeUp,
    toggleMark,
  ]);

  // ── Render gates ──────────────────────────────────────────────────────────
  if (loading) return <PageLoading label="Preparing your questions…" />;
  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:px-8">
        <ErrorState error={loadError} retry={() => void bootstrap()} />
      </div>
    );
  }

  if (notLive) return <SessionNotLive sessionId={sessionId} reason={notLive} />;

  if (!question) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          icon="inbox"
          message="This session has no questions."
          cta="Set up a new one."
          onCta={() => router.push("/practice")}
        />
      </div>
    );
  }

  const draft = drafts[question.id] ?? null;
  const graded = results[question.id];
  const isMarked = marked.has(question.id);
  const isLocked = state?.status !== "in_progress" || timeUp;
  // A dirty question counts by its local selection (it is persisted and graded
  // on submit); a clean one counts by what the server has stored.
  const answeredCount = questions.filter((item) =>
    dirtyIds.has(item.id) ? Boolean(drafts[item.id]) : Boolean(results[item.id]),
  ).length;
  const pendingCount = questions.filter(
    (item) => dirtyIds.has(item.id) && Boolean(drafts[item.id]),
  ).length;
  const unansweredCount = questions.length - answeredCount;
  const totalDurationSec =
    state?.timed && state.expires_at
      ? Math.max(
          1,
          (new Date(state.expires_at).getTime() - new Date(state.started_at).getTime()) / 1000,
        )
      : 0;
  const urgentTimer = Boolean(
    state?.timed && displaySeconds <= Math.min(300, totalDurationSec * 0.2),
  );
  const criticalTimer = Boolean(
    state?.timed && displaySeconds <= Math.min(60, totalDurationSec * 0.1),
  );

  const statesForProgress = questions.map((item) => {
    if (marked.has(item.id)) return "marked" as const;
    const r = results[item.id];
    if (!r) return "unanswered" as const;
    if (r.is_correct === null || r.is_correct === undefined) return "answered" as const;
    return r.is_correct ? ("correct" as const) : ("incorrect" as const);
  });

  const paletteNode = (
    <Palette
      ids={questions.map((q) => q.id)}
      current={current}
      isMarked={(id) => marked.has(id)}
      isGraded={(id) => results[id]}
      onGo={goTo}
    />
  );

  return (
    <div className="min-h-dvh pb-24 xl:pb-10">
      {/* ── Focus HUD ─────────────────────────────────────────────────────── */}
      <SessionHud
        index={current}
        total={questions.length}
        timed={Boolean(state?.timed)}
        saveStatus={saveStatus}
        displaySeconds={displaySeconds}
        urgentTimer={urgentTimer}
        criticalTimer={criticalTimer}
        isBookmarked={isBookmarked}
        bookmarkPulse={bookmarkPulse}
        onToggleBookmark={() => void toggleBookmark()}
        hasNote={notes.hasNote}
        onOpenNote={notes.openNoteModal}
        onSubmit={() => setConfirmOpen(true)}
        completing={completing}
        statesForProgress={statesForProgress}
      />

      {/* ── Body ──────────────────────────────────────────────────────────── */}
      <div className="mx-auto grid max-w-[88rem] gap-6 px-4 pt-6 sm:px-6 lg:px-8 xl:grid-cols-[minmax(0,1fr)_272px]">
        <div className="min-w-0">
          <SessionQuestionPanel
            question={question}
            index={current}
            draft={draft}
            graded={graded}
            isMarked={isMarked}
            isLocked={isLocked}
            markPulse={markPulse}
            saveStatus={saveStatus}
            saving={saving}
            onSelect={onSelectAnswer}
            onToggleMark={toggleMark}
            onSave={() => void persistQuestion(question.id, { explicit: true })}
          />

          {/* Desktop prev/next */}
          <div className="mt-6 hidden items-center justify-between border-t border-line-subtle pt-5 xl:flex">
            <Button variant="secondary" disabled={current === 0} onClick={() => goTo(current - 1)}>
              <Icon name="arrow-left" size={16} />
              Previous
            </Button>
            <p className="hidden items-center gap-2 text-[11px] text-muted lg:flex">
              <span className="kbd">1</span>–<span className="kbd">4</span> select ·{" "}
              <span className="kbd">M</span> mark · <span className="kbd">Alt</span>+
              <span className="kbd">←</span>/<span className="kbd">→</span> navigate
            </p>
            {current < questions.length - 1 ? (
              <Button onClick={() => goTo(current + 1)}>
                Save &amp; Next
                <Icon name="arrow-right" size={16} />
              </Button>
            ) : (
              <Button onClick={() => setConfirmOpen(true)} disabled={completing}>
                Submit session ✓
              </Button>
            )}
          </div>
        </div>

        {/* Sticky desktop palette */}
        {isDesktop && (
          <aside className="hidden xl:block">
            <div className="sticky top-24 rounded-lg2 border border-line bg-surface p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-medium text-secondary">Question palette</h2>
                <span className="font-mono text-xs tabular-nums text-muted">
                  {answeredCount}/{questions.length}
                </span>
              </div>
              {paletteNode}
              <PaletteLegend timed={Boolean(state?.timed)} />
              <div className="mt-4 border-t border-line-subtle pt-4">
                <Button
                  className="w-full"
                  onClick={() => setConfirmOpen(true)}
                  disabled={completing}
                >
                  Finish &amp; submit
                </Button>
                <p className="mt-2 text-center text-[11px] text-muted">
                  {unansweredCount > 0 ? `${unansweredCount} unanswered` : "All questions answered"}
                </p>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Mobile / tablet bottom bar */}
      {!isDesktop && (
        <nav
          aria-label="Question navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line-subtle bg-navbar px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] xl:hidden"
        >
          <div className="mx-auto flex max-w-2xl items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={current === 0}
              onClick={() => goTo(current - 1)}
              aria-label="Previous question"
            >
              <Icon name="arrow-left" size={16} />
              <span className="hidden sm:inline">Prev</span>
            </Button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-md2 border border-line bg-surface text-xs font-medium text-ink transition-colors hover:bg-surface-2"
            >
              <Icon name="dashboard" size={15} className="text-secondary" />
              {current + 1} / {questions.length} · Palette
            </button>
            {current < questions.length - 1 ? (
              <Button size="sm" onClick={() => goTo(current + 1)}>
                Next
                <Icon name="arrow-right" size={15} />
              </Button>
            ) : (
              <Button size="sm" onClick={() => setConfirmOpen(true)} disabled={completing}>
                Finish ✓
              </Button>
            )}
          </div>
        </nav>
      )}

      {/* Mobile palette sheet */}
      {!isDesktop && (
        <Modal
          open={paletteOpen}
          title="Question palette"
          description={`${answeredCount} of ${questions.length} answered`}
          onClose={() => setPaletteOpen(false)}
        >
          {paletteNode}
          <PaletteLegend timed={Boolean(state?.timed)} />
          <Button
            className="mt-5 w-full"
            onClick={() => {
              setPaletteOpen(false);
              setConfirmOpen(true);
            }}
          >
            Review &amp; submit
          </Button>
        </Modal>
      )}

      <SubmitConfirmModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onSubmit={() => void onComplete()}
        completing={completing}
        answeredCount={answeredCount}
        unansweredCount={unansweredCount}
        markedCount={marked.size}
        pendingCount={pendingCount}
        totalCount={questions.length}
      />

      <NoteEditorModal
        open={notes.noteModalOpen}
        hasNote={notes.hasNote}
        draft={notes.noteDraft}
        saving={notes.noteSaving}
        onDraftChange={notes.setNoteDraft}
        onClose={() => notes.setNoteModalOpen(false)}
        onSave={() => void notes.saveNote()}
        onDelete={() => void notes.deleteNote()}
      />
    </div>
  );
}
