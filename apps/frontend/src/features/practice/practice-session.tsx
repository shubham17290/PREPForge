"use client";
// Focus-mode live practice: solve, palette, timer, autosave-on-nav, bookmark & notes.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ApiError } from "@/lib/api";
import { notesService, practiceService, studentService } from "@/services";
import type {
  AttemptResponse,
  NoteItem,
  PersistedAttempt,
  SessionQuestion,
  SessionState,
} from "@/types/api";
import { Button, buttonVariants } from "@/components/ui/button";
import { MathText } from "@/components/ui/math-text";
import { Badge, SegmentProgress } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { BrandMark } from "@/components/layout/brand-logo";
import { CONTROL_BASE } from "@/components/ui/field";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { Modal, useToast } from "@/components/ui/overlay";
import { formatClock, formatMarks } from "@/utils/format";
import { cn } from "@/lib/utils";
import { invalidateApiCache } from "@/lib/api-cache";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { QuestionOptions } from "./question-options";

type AnswerDraft = Record<string, unknown> | null;
type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";
/** Outcome of persisting one question — callers decide whether to proceed. */
type PersistOutcome = "ok" | "failed" | "not-live" | "skipped";

const NOT_LIVE_CODES = new Set([
  "CONFLICT_SESSION_NOT_LIVE",
  "SUBMITTED_SESSION_IMMUTABLE",
  "INVALID_SESSION_STATE",
  "SESSION_EXPIRED",
  "SESSION_ALREADY_COMPLETED",
]);

function isNotLiveError(error: unknown): boolean {
  return error instanceof ApiError && (NOT_LIVE_CODES.has(error.code) || error.status === 409);
}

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
  const [bookmarksByQuestion, setBookmarksByQuestion] = useState<Record<string, string>>({});
  const [notesByQuestion, setNotesByQuestion] = useState<Record<string, NoteItem>>({});

  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [bookmarkPulse, setBookmarkPulse] = useState(0);
  const [markPulse, setMarkPulse] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [notLive, setNotLive] = useState<"completed" | "abandoned" | null>(null);
  const [now, setNow] = useState(0);
  // Server clock minus device clock (ms). The countdown runs on server time so a
  // skewed device clock can neither submit early nor keep inputs live past the deadline.
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  // Render-safe mirror of dirtyRef (questions with unsaved local changes).
  const [dirtyIds, setDirtyIds] = useState<ReadonlySet<string>>(new Set());
  const isDesktop = useMediaQuery("(min-width: 1280px)");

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
      setClockOffsetMs(estimateClockOffset(sessionState.server_time, requestStartedAt, receivedAt));
      setState(sessionState);
      setNow(receivedAt);

      const [fetchedQuestions, persisted] = await Promise.all([
        practiceService.questions(sessionId),
        practiceService.attempts(sessionId).catch(() => [] as PersistedAttempt[]),
      ]);
      setQuestions(fetchedQuestions);
      questionsRef.current = fetchedQuestions;

      const hydratedDrafts: Record<string, AnswerDraft> = {};
      const hydratedResults: Record<string, AttemptResponse> = {};
      const hydratedMarked = new Set<string>();
      const questionMap = new Map(fetchedQuestions.map((q) => [q.id, q]));

      for (const attempt of persisted) {
        const qid = attempt.questionId;
        if (!qid || !questionMap.has(qid)) continue;
        const question = questionMap.get(qid)!;
        timeSpentMsRef.current.set(qid, Math.max(0, (attempt.timeTakenSeconds ?? 0) * 1000));

        const selected = attempt.selectedAnswers as unknown as string[] | null;
        const numeric = attempt.numericAnswer as unknown as number | null;
        let draft: AnswerDraft = null;
        if (numeric !== null && numeric !== undefined) {
          draft = { value: String(numeric) };
        } else if (Array.isArray(selected) && selected.length > 0) {
          draft =
            question.type_code === "msq"
              ? { option_ids: selected }
              : selected.length === 1
                ? { option_id: selected[0] }
                : { option_ids: selected };
        }
        if (draft) {
          hydratedDrafts[qid] = draft;
          hydratedResults[qid] = {
            attempt_id: attempt.attemptId,
            question_id: qid,
            is_correct: attempt.isCorrect,
            marks: attempt.marks,
            time_taken_seconds: attempt.timeTakenSeconds ?? 0,
          };
        }
        if (attempt.markedForReview) hydratedMarked.add(qid);
      }

      syncDrafts(hydratedDrafts);
      syncResults(hydratedResults);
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
  }, [clearDirty, sessionId, syncDrafts, syncMarked, syncResults]);

  useEffect(() => {
    const timer = window.setTimeout(() => void bootstrap(), 0);
    void studentService
      .allBookmarks()
      .then(setBookmarksByQuestion)
      .catch(() => undefined);
    return () => window.clearTimeout(timer);
  }, [bootstrap]);

  // Load note lazily for the active question.
  const question = questions[current];
  const activeQuestionId = question?.id;
  useEffect(() => {
    if (!activeQuestionId || notesByQuestion[activeQuestionId]) return;
    let cancelled = false;
    void notesService
      .forQuestion(activeQuestionId)
      .then((note) => {
        if (cancelled || !note) return;
        setNotesByQuestion((prev) => ({ ...prev, [activeQuestionId]: note }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeQuestionId, notesByQuestion]);

  // ── Timer tick ────────────────────────────────────────────────────────────
  const isLiveSession = state?.status === "in_progress";
  useEffect(() => {
    if (!isLiveSession) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [isLiveSession]);

  const displaySeconds = useMemo(() => {
    if (!state) return 0;
    const serverNow = now + clockOffsetMs;
    if (state.timed && state.expires_at) {
      return Math.max(0, Math.ceil((new Date(state.expires_at).getTime() - serverNow) / 1000));
    }
    return Math.max(0, Math.floor((serverNow - new Date(state.started_at).getTime()) / 1000));
  }, [state, now, clockOffsetMs]);

  const timeUp = Boolean(isLiveSession && state?.timed && state.expires_at && displaySeconds <= 0);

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
      if (e.metaKey || e.ctrlKey || confirmOpen || noteModalOpen || paletteOpen) return;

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
    noteModalOpen,
    onSelectAnswer,
    paletteOpen,
    question,
    timeUp,
    toggleMark,
  ]);

  // ── Bookmark & notes ──────────────────────────────────────────────────────
  async function toggleBookmark() {
    if (!question) return;
    try {
      const existingId = bookmarksByQuestion[question.id];
      if (existingId) {
        await studentService.removeBookmark(existingId);
        setBookmarksByQuestion((curr) => {
          const next = { ...curr };
          delete next[question.id];
          return next;
        });
        setBookmarkPulse((k) => k + 1);
        notify("Bookmark removed", "info");
      } else {
        const created = await studentService.addBookmark(question.id);
        setBookmarksByQuestion((curr) => ({ ...curr, [created.question_id]: created.id }));
        setBookmarkPulse((k) => k + 1);
        notify("Bookmarked", "success");
      }
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Bookmark failed", "error");
    }
  }

  function openNoteModal() {
    if (!question) return;
    setNoteDraft(notesByQuestion[question.id]?.body ?? "");
    setNoteModalOpen(true);
  }

  async function saveNote() {
    if (!question) return;
    const trimmed = noteDraft.trim();
    if (trimmed.length === 0 || trimmed.length > 1000) {
      notify("Note must be 1–1000 characters.", "error");
      return;
    }
    setNoteSaving(true);
    try {
      const existing = notesByQuestion[question.id];
      const saved = existing
        ? await notesService.update(existing.id, { body: trimmed })
        : await notesService.create({ question_id: question.id, body: trimmed });
      setNotesByQuestion((prev) => ({ ...prev, [question.id]: saved }));
      notify(existing ? "Note updated" : "Note saved", "success");
      setNoteModalOpen(false);
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Could not save note.", "error");
    } finally {
      setNoteSaving(false);
    }
  }

  async function deleteNote() {
    if (!question) return;
    const existing = notesByQuestion[question.id];
    if (!existing) return;
    setNoteSaving(true);
    try {
      await notesService.remove(existing.id);
      setNotesByQuestion((prev) => {
        const next = { ...prev };
        delete next[question.id];
        return next;
      });
      notify("Note deleted", "info");
      setNoteModalOpen(false);
      setNoteDraft("");
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Could not delete note.", "error");
    } finally {
      setNoteSaving(false);
    }
  }

  // ── Render gates ──────────────────────────────────────────────────────────
  if (loading) return <PageLoading label="Preparing your questions…" />;
  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:px-8">
        <ErrorState error={loadError} retry={() => void bootstrap()} />
      </div>
    );
  }

  if (notLive) {
    return (
      <div className="mx-auto flex min-h-[80dvh] max-w-md flex-col justify-center px-4 py-16 text-center">
        <div className="rounded-lg2 border border-line bg-surface p-8">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-md2 border border-line bg-surface-2 text-ink">
            <Icon name={notLive === "abandoned" ? "clock" : "check-circle"} size={26} />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            {notLive === "abandoned"
              ? "This session was abandoned"
              : "This session is already completed"}
          </h1>
          <p className="mt-2 text-sm text-secondary">
            Review your score, per-topic breakdown, and detailed explanations.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
            <Link href="/practice" className={buttonVariants({ variant: "secondary" })}>
              New session
            </Link>
            <Link href={`/results/${sessionId}`} className={buttonVariants()}>
              View result
            </Link>
          </div>
        </div>
      </div>
    );
  }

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
  const isBookmarked = Boolean(bookmarksByQuestion[question.id]);
  const hasNote = Boolean(notesByQuestion[question.id]);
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

  const penaltyText =
    question.type_code !== "mcq"
      ? "No negative"
      : `−${formatMarks(question.negative_marks ?? question.marks / 3)} if wrong`;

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
      <header className="sticky top-0 z-30 border-b border-line-subtle bg-navbar">
        <div className="mx-auto max-w-[88rem] px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href="/history"
                aria-label="Exit to practice history"
                title="Save & exit to history"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md2 border border-line bg-surface text-secondary transition-colors hover:border-line-strong hover:text-ink sm:h-9 sm:w-9"
              >
                <Icon name="arrow-left" size={16} />
              </Link>
              <BrandMark size={30} className="hidden sm:inline-flex" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p
                    aria-live="polite"
                    className="whitespace-nowrap text-sm font-semibold text-ink"
                  >
                    <span className="sm:hidden">
                      Q{current + 1} / {questions.length}
                    </span>
                    <span className="hidden sm:inline">
                      Question {current + 1} of {questions.length}
                    </span>
                  </p>
                  <Badge tone="neutral" className="hidden sm:inline-flex">
                    {state?.timed ? "Timed" : "Practice"}
                  </Badge>
                </div>
                <SaveIndicator status={saveStatus} />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                data-testid="timer"
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-md2 border px-3 font-mono text-sm font-semibold tabular-nums",
                  state?.timed
                    ? criticalTimer
                      ? "border-danger/50 bg-danger-soft text-danger"
                      : urgentTimer
                        ? "border-warning/50 bg-warning-soft text-warning"
                        : "border-line bg-surface-2 text-ink"
                    : "border-line bg-surface-2 text-ink",
                )}
              >
                <Icon name="clock" size={15} />
                {formatClock(displaySeconds)}
              </span>

              <button
                type="button"
                data-testid="bookmark-button"
                onClick={() => void toggleBookmark()}
                aria-label={isBookmarked ? "Remove bookmark" : "Bookmark this question"}
                aria-pressed={isBookmarked}
                title={isBookmarked ? "Remove bookmark" : "Bookmark question"}
                className={cn(
                  "flex h-10 w-10 items-center justify-center rounded-md2 border transition-colors sm:h-9 sm:w-9",
                  isBookmarked
                    ? "border-line-strong bg-surface-3 text-ink"
                    : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
                )}
              >
                <span key={bookmarkPulse} className={bookmarkPulse > 0 ? "anm5-pulse" : undefined}>
                  <Icon name="bookmark" size={17} fill={isBookmarked ? "currentColor" : "none"} />
                </span>
              </button>

              <button
                type="button"
                data-testid="note-button"
                onClick={openNoteModal}
                aria-label={hasNote ? "Edit note" : "Add note"}
                aria-pressed={hasNote}
                title={hasNote ? "Edit note" : "Add note"}
                className={cn(
                  "flex h-10 w-10 items-center justify-center rounded-md2 border transition-colors sm:h-9 sm:w-9",
                  hasNote
                    ? "border-line-strong bg-surface-3 text-ink"
                    : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
                )}
              >
                <Icon name="notes" size={17} />
              </button>

              <Button
                size="sm"
                variant="secondary"
                className="hidden xl:inline-flex"
                onClick={() => setConfirmOpen(true)}
                disabled={completing}
              >
                Submit session
              </Button>
            </div>
          </div>
          <div className="pb-2">
            <SegmentProgress states={statesForProgress} />
          </div>
        </div>
      </header>

      {/* ── Body ──────────────────────────────────────────────────────────── */}
      <div className="mx-auto grid max-w-[88rem] gap-6 px-4 pt-6 sm:px-6 lg:px-8 xl:grid-cols-[minmax(0,1fr)_272px]">
        <div className="min-w-0">
          {/* Metadata strip */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-xs text-secondary">
              {[
                question.subject?.name,
                question.topic?.name,
                `GATE ${question.gate_year}`,
                question.difficulty,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">{question.type_code.toUpperCase()}</Badge>
              <span className="font-mono text-xs text-secondary">
                +{formatMarks(question.marks)} <span className="text-muted">/ {penaltyText}</span>
              </span>
              {graded && graded.is_correct !== null && graded.is_correct !== undefined && (
                <Badge tone={graded.is_correct ? "success" : "danger"}>
                  {graded.is_correct ? "✓ Correct" : "✗ Incorrect"}
                </Badge>
              )}
              {isMarked && <Badge tone="warning">⚑ Marked</Badge>}
            </div>
          </div>

          {/* Question card */}
          <section
            key={question.id}
            className="mt-4 rounded-lg2 border border-line bg-surface p-5 sm:p-7"
          >
            <div className="flex items-start gap-4">
              <span className="hidden h-8 w-8 shrink-0 place-items-center rounded-md2 border border-line bg-surface-2 font-mono text-xs font-semibold text-secondary sm:grid">
                {String(current + 1).padStart(2, "0")}
              </span>
              <p className="whitespace-pre-wrap text-[16px] font-medium leading-[1.75] text-ink sm:text-[17px]">
                <MathText text={question.body} />
              </p>
            </div>

            <div className="mt-7">
              <QuestionOptions
                question={question}
                disabled={isLocked}
                selected={draft}
                onSelect={onSelectAnswer}
                gradedResult={graded ?? null}
              />
            </div>

            {graded && graded.is_correct !== null && graded.is_correct !== undefined && (
              <div
                role="status"
                className={cn(
                  "mt-5 flex items-start gap-3 rounded-md2 border px-4 py-3.5 text-sm font-medium",
                  graded.is_correct
                    ? "border-success/30 bg-success-soft text-success"
                    : "border-danger/30 bg-danger-soft text-danger",
                )}
              >
                <Icon
                  name={graded.is_correct ? "check-circle" : "x-circle"}
                  size={18}
                  className="mt-0.5 shrink-0"
                />
                <div>
                  {graded.is_correct ? (
                    <p>Correct — +{formatMarks(graded.marks)} marks</p>
                  ) : question.type_code === "msq" ? (
                    <p>Incorrect — MSQ needs the exact set; no partial credit.</p>
                  ) : (
                    <p>
                      Incorrect — {formatMarks(graded.marks)} marks
                      {question.type_code === "mcq" &&
                        ` (net −${formatMarks(question.negative_marks ?? question.marks / 3)})`}
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Question actions */}
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              data-testid="mark-review-button"
              onClick={toggleMark}
              disabled={isLocked}
              aria-pressed={isMarked}
              className={cn(
                "inline-flex min-h-11 items-center justify-center gap-2 rounded-md2 border px-4 text-sm font-semibold transition-colors",
                isMarked
                  ? "border-warning/50 bg-warning-soft text-warning"
                  : "border-line bg-surface text-secondary hover:border-line-strong hover:text-ink",
                "disabled:pointer-events-none disabled:opacity-40",
              )}
            >
              <span
                key={markPulse}
                className={cn("inline-flex items-center gap-2", markPulse > 0 && "anm5-pulse")}
              >
                <Icon name="flag" size={16} fill={isMarked ? "currentColor" : "none"} />
                {isMarked ? "Marked for review" : "Mark for review"}
              </span>
            </button>

            <div className="flex items-center gap-3">
              <span aria-live="polite" className="hidden text-xs text-muted sm:inline">
                {saveStatus === "saved"
                  ? "Saved ✓"
                  : saveStatus === "dirty"
                    ? "Unsaved — saves when you move on"
                    : saveStatus === "error"
                      ? "Save failed — tap Save to retry"
                      : ""}
              </span>
              <Button
                data-testid="save-answer-button"
                className="anm5-press w-full sm:w-auto"
                onClick={() => void persistQuestion(question.id, { explicit: true })}
                loading={saving}
                disabled={isLocked}
              >
                <Icon name="check" size={16} />
                {graded ? "Update answer" : "Save answer"}
              </Button>
            </div>
          </div>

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

      {/* Submit confirmation */}
      <Modal
        open={confirmOpen}
        title="Submit session?"
        description="Once submitted, answers lock and full explanations are revealed."
        onClose={() => setConfirmOpen(false)}
      >
        <div className="grid grid-cols-3 gap-2.5">
          <SummaryTile label="Answered" value={answeredCount} tone="text-ink" />
          <SummaryTile
            label="Unanswered"
            value={unansweredCount}
            tone={unansweredCount > 0 ? "text-warning" : "text-muted"}
          />
          <SummaryTile
            label="Marked"
            value={marked.size}
            tone={marked.size > 0 ? "text-warning" : "text-muted"}
          />
        </div>
        <p className="mt-4 text-sm text-secondary">
          You answered <strong className="text-ink">{answeredCount}</strong> of{" "}
          <strong className="text-ink">{questions.length}</strong> questions.
          {unansweredCount > 0 && (
            <>
              {" "}
              <strong className="text-warning">{unansweredCount} unanswered</strong> — they will be
              skipped with zero penalty.
            </>
          )}
        </p>
        {pendingCount > 0 && (
          <p
            data-testid="submit-pending-notice"
            className="mt-3 rounded-md2 border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-secondary"
          >
            <strong className="text-ink">
              {pendingCount} selection{pendingCount === 1 ? " is" : "s are"} not saved yet.
            </strong>{" "}
            {pendingCount === 1 ? "It" : "They"} will be saved and graded when you submit —
            including negative marking for wrong MCQ answers. Clear a selection first if you want to
            skip it.
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
            Keep solving
          </Button>
          <Button loading={completing} onClick={() => void onComplete()}>
            Submit &amp; view result
          </Button>
        </div>
      </Modal>

      {/* Note editor */}
      <Modal
        open={noteModalOpen}
        title={hasNote ? "Edit note" : "Add note"}
        description="Private to you — visible whenever you revisit this question."
        onClose={() => setNoteModalOpen(false)}
      >
        <label htmlFor="practice-note-body" className="text-[13px] font-semibold text-ink">
          Your note (plain text, 1–1000 chars)
        </label>
        <textarea
          id="practice-note-body"
          data-testid="note-editor"
          className={cn(CONTROL_BASE, "mt-2 min-h-[140px] leading-relaxed")}
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          maxLength={1000}
          placeholder="Write a personal note for this question..."
        />
        <p className="mt-1 text-right text-xs text-muted">{noteDraft.length} / 1000</p>
        <div className="mt-4 flex justify-between gap-2">
          {hasNote ? (
            <Button
              variant="ghost"
              className="text-danger hover:bg-danger-soft"
              onClick={() => void deleteNote()}
              disabled={noteSaving}
            >
              Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() => setNoteModalOpen(false)}
              disabled={noteSaving}
            >
              Cancel
            </Button>
            <Button
              data-testid="note-save-button"
              onClick={() => void saveNote()}
              loading={noteSaving}
              disabled={noteDraft.trim().length === 0}
            >
              Save
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === "saving") {
    return (
      <span className="mt-0.5 flex items-center gap-1 whitespace-nowrap text-[11px] text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-muted" />
        Saving…
      </span>
    );
  }
  if (status === "dirty") {
    return (
      <span className="mt-0.5 block whitespace-nowrap text-[11px] text-warning">
        Unsaved changes
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="mt-0.5 block whitespace-nowrap text-[11px] text-danger">
        Save failed — tap Save to retry
      </span>
    );
  }
  if (status === "saved") {
    return <span className="mt-0.5 block whitespace-nowrap text-[11px] text-muted">Saved ✓</span>;
  }
  return (
    <span className="mt-0.5 hidden whitespace-nowrap text-[11px] text-muted sm:block">
      Answers auto-save on navigation
    </span>
  );
}

function SummaryTile({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-md2 border border-line bg-bg px-3 py-3 text-center">
      <p className={cn("text-xl font-semibold tabular-nums", tone)}>{value}</p>
      <p className="mt-0.5 text-[11px] font-medium text-muted">{label}</p>
    </div>
  );
}

function PaletteLegend({ timed }: { timed: boolean }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5 text-[11px] text-secondary">
      <span className="flex items-center gap-2">
        <span
          className={cn(
            "h-3 w-3 shrink-0 rounded-[3px] border",
            timed ? "border-primary bg-primary" : "border-success/60 bg-success-soft",
          )}
        />
        {timed ? "Answered" : "Correct"}
      </span>
      <span className="flex items-center gap-2">
        <span className="h-3 w-3 shrink-0 rounded-[3px] border border-line bg-bg" />
        Unanswered
      </span>
      {!timed && (
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-[3px] border border-danger/60 bg-danger-soft" />
          Incorrect
        </span>
      )}
      <span className="flex items-center gap-2">
        <span className="relative h-3 w-3 shrink-0 rounded-[3px] border border-line bg-bg">
          <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-warning" />
        </span>
        Marked
      </span>
      <span className="flex items-center gap-2">
        <span className="h-3 w-3 shrink-0 rounded-[3px] border border-line bg-bg outline-1 outline-offset-1 outline-primary" />
        Current
      </span>
    </div>
  );
}

function Palette({
  current,
  ids,
  isMarked,
  isGraded,
  onGo,
}: {
  current: number;
  ids: string[];
  isMarked: (id: string) => boolean;
  isGraded: (id: string) => AttemptResponse | undefined;
  onGo: (index: number) => void;
}) {
  return (
    <ol className="grid grid-cols-5 gap-2" aria-label="Question palette" data-testid="palette">
      {ids.map((id, index) => {
        const itemResult = isGraded(id);
        const flagged = isMarked(id);
        const stateClass = itemResult
          ? itemResult.is_correct === null || itemResult.is_correct === undefined
            ? "border-primary bg-primary text-fill-ink"
            : itemResult.is_correct
              ? "border-success/60 bg-success-soft text-success"
              : "border-danger/60 bg-danger-soft text-danger"
          : "border-line bg-bg text-secondary hover:border-line-strong hover:text-ink";

        return (
          <li key={id} className="relative">
            <button
              type="button"
              data-testid={`palette-cell-${index + 1}`}
              onClick={() => onGo(index)}
              aria-label={`Question ${index + 1}${
                itemResult
                  ? itemResult.is_correct === null || itemResult.is_correct === undefined
                    ? ", answered"
                    : itemResult.is_correct
                      ? ", correct"
                      : ", incorrect"
                  : flagged
                    ? ", marked for review"
                    : ", unanswered"
              }`}
              aria-current={index === current || undefined}
              className={cn(
                "relative h-10 w-full rounded-md2 border font-mono text-xs font-semibold tabular-nums transition-colors duration-150",
                stateClass,
                index === current && "outline-2 outline-offset-2 outline-primary",
              )}
            >
              {index + 1}
              {flagged && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-[color:var(--surface-rgb)] bg-warning"
                />
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Server-minus-device clock offset (ms) using the request midpoint; 0 if unknown. */
function estimateClockOffset(
  serverTime: string | undefined,
  sentAt: number,
  receivedAt: number,
): number {
  if (!serverTime) return 0;
  const server = Date.parse(serverTime);
  if (Number.isNaN(server)) return 0;
  const offset = server - (sentAt + receivedAt) / 2;
  // Ignore sub-second noise; skew that small cannot change the outcome.
  return Math.abs(offset) < 1000 ? 0 : Math.round(offset);
}

function sameDraft(a: AnswerDraft, b: AnswerDraft): boolean {
  if (!a || !b) return !a && !b;
  const norm = (d: Record<string, unknown>) => {
    const ids = d["option_ids"];
    return JSON.stringify({
      option_id: d["option_id"] ?? null,
      option_ids: Array.isArray(ids) ? [...(ids as string[])].sort() : null,
      value: d["value"] === undefined || d["value"] === null ? null : String(d["value"]),
      unit: d["unit"] === undefined || d["unit"] === null ? null : String(d["unit"]),
    });
  };
  return norm(a) === norm(b);
}
