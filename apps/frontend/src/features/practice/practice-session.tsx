"use client";
// Focus-mode live practice: solve, palette, isolated timer, race-free autosave,
// batch-hydrated bookmarks & notes, optimistic toggles, full keyboard control.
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
import { Badge, SegmentProgress } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { BrandMark } from "@/components/layout/brand-logo";
import { CONTROL_BASE } from "@/components/ui/field";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { ConfirmDialog, Modal, useToast } from "@/components/ui/overlay";
import { formatMarks } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useExamShortcuts } from "./use-exam-shortcuts";
import { OfflineBanner, ShortcutHelpDialog } from "./exam-overlays";
import { QuestionOptions } from "./question-options";
import {
  ExamSaveQueue,
  isRetryableSaveError,
  type AnswerDraft,
  type SaveStatus,
  type SnapshotReader,
} from "./exam-save-queue";
import {
  ExamClock,
  Palette,
  PaletteLegend,
  SaveIndicator,
  SummaryTile,
  type PaletteCellState,
} from "./exam-parts";
import { pushWithProgress } from "@/lib/route-progress-store";
import { invalidateQueries } from "@/lib/query-cache";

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

  const [state, setState] = useState<SessionState | null>(null);
  const [questions, setQuestions] = useState<SessionQuestion[]>([]);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);

  const [current, setCurrent] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, AnswerDraft>>({});

  // Answers change XP, streaks and accuracy: revalidate analytics on the way out.
  useEffect(() => () => invalidateQueries("analytics:"), []);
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
  const [timeUp, setTimeUp] = useState(false);
  // Server clock minus device clock (ms): skewed device clocks can neither
  // submit early nor keep inputs live past the server deadline.
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [unsavedAnsweredCount, setUnsavedAnsweredCount] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const online = useOnlineStatus();
  const isDesktop = useMediaQuery("(min-width: 1280px)");

  // Refs mirror mutable state so navigation/timeout/unmount never read stale closures.
  const questionsRef = useRef<SessionQuestion[]>([]);
  const currentRef = useRef(0);
  const draftsRef = useRef<Record<string, AnswerDraft>>({});
  const resultsRef = useRef<Record<string, AttemptResponse>>({});
  const markedRef = useRef<Set<string>>(new Set());
  const timeSpentMsRef = useRef<Map<string, number>>(new Map());
  const activeSinceRef = useRef<number>(0);
  const autoSubmittedRef = useRef(false);
  const stateRef = useRef<SessionState | null>(null);
  const notifyRef = useRef(notify);
  const explicitSavesRef = useRef<Set<string>>(new Set());
  const bookmarkBusyRef = useRef<Set<string>>(new Set());
  const autosaveTimerRef = useRef<number | undefined>(undefined);
  const lastSavedDraftsRef = useRef<Record<string, AnswerDraft>>({});
  const timeUpRef = useRef(false);
  const retryableErrorRef = useRef(false);
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    timeUpRef.current = timeUp;
  }, [timeUp]);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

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

  const readSnapshot: SnapshotReader = useCallback(
    (qid: string) => {
      const draft = draftsRef.current[qid] ?? null;
      return {
        draft,
        markedForReview: markedRef.current.has(qid),
        timeTakenSeconds: elapsedSecondsFor(qid, Boolean(draft)),
      };
    },
    [elapsedSecondsFor],
  );

  // Stable per-mount save queue (created once in effect; transport reads refs).
  const saveQueueRef = useRef<ExamSaveQueue | null>(null);
  useEffect(() => {
    const queue = new ExamSaveQueue({
      save: async (qid, snapshot) => {
        const currentState = stateRef.current;
        if (!currentState || currentState.status !== "in_progress") return null;
        if (snapshot.draft) {
          return practiceService.attempt(currentState.id, {
            question_id: qid,
            answer: snapshot.draft,
            time_taken_seconds: snapshot.timeTakenSeconds,
            marked_for_review: snapshot.markedForReview,
          });
        }
        await practiceService.saveDraft(currentState.id, {
          question_id: qid,
          answer: null,
          time_taken_seconds: 0,
          marked_for_review: snapshot.markedForReview,
        });
        return null;
      },
      onSaved: (qid, snapshot, result) => {
        lastSavedDraftsRef.current = { ...lastSavedDraftsRef.current, [qid]: snapshot.draft };
        invalidateQueries("analytics:");
        const next = { ...resultsRef.current };
        if (result) next[qid] = result;
        else delete next[qid];
        syncResults(next);

        if (explicitSavesRef.current.delete(qid) && result) {
          const q = questionsRef.current.find((item) => item.id === qid);
          if (result.is_correct === null || result.is_correct === undefined) {
            notifyRef.current("Answer saved — verdict revealed after submit", "info");
          } else if (result.is_correct) {
            notifyRef.current(`Correct! +${formatMarks(result.marks)} marks`, "success");
          } else {
            notifyRef.current(
              q?.type_code === "msq"
                ? "Incorrect — MSQ needs the exact set (no partial credit)"
                : "Saved — incorrect",
              "error",
            );
          }
        }
      },
      onError: (qid, error) => {
        retryableErrorRef.current = isRetryableSaveError(error);
        if (isNotLiveError(error)) {
          setNotLive("completed");
          setConfirmOpen(false);
        } else if (explicitSavesRef.current.delete(qid)) {
          notifyRef.current(
            error instanceof ApiError ? error.message : "Could not save answer.",
            "error",
          );
        }
      },
      onStatus: (status) => {
        setSaveStatus(status);
        const dirty = saveQueueRef.current?.dirtyIds ?? new Set<string>();
        let pending = 0;
        for (const qid of dirty) if (draftsRef.current[qid]) pending += 1;
        setUnsavedAnsweredCount(pending);
      },
    });
    saveQueueRef.current = queue;
    return () => {
      saveQueueRef.current = null;
    };
  }, [syncResults]);

  // ── Bootstrap session ─────────────────────────────────────────────────────
  const bootstrap = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setNotLive(null);
    setTimeUp(false);
    autoSubmittedRef.current = false;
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
      const offsetMs = estimateClockOffset(sessionState.server_time, requestStartedAt, receivedAt);
      setClockOffsetMs(offsetMs);
      setState(sessionState);
      stateRef.current = sessionState;
      setTimeUp(
        Boolean(
          sessionState.timed &&
          sessionState.expires_at &&
          new Date(sessionState.expires_at).getTime() <= receivedAt + offsetMs,
        ),
      );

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
        // Draft rows (ungraded autosaves) restore the selection without a verdict.
        const hasVerdict = attempt.isCorrect !== null && attempt.isCorrect !== undefined;
        const isSealedTimed = Boolean(sessionState.timed) && attempt.answerState === "answered";
        if (draft) {
          hydratedDrafts[qid] = draft;
          if (hasVerdict || isSealedTimed || !attempt.attemptId) {
            hydratedResults[qid] = {
              attempt_id: attempt.attemptId,
              question_id: qid,
              is_correct: attempt.isCorrect,
              marks: attempt.marks,
              time_taken_seconds: attempt.timeTakenSeconds ?? 0,
            };
          }
        }
        if (attempt.markedForReview) hydratedMarked.add(qid);
      }

      syncDrafts(hydratedDrafts);
      lastSavedDraftsRef.current = { ...hydratedDrafts };
      syncResults(hydratedResults);
      syncMarked(hydratedMarked);
      saveQueueRef.current?.hydrate(hydratedMarked);
      activeSinceRef.current = Date.now();

      // Batch-load bookmarks & notes for the whole session in 2 requests total
      // (previously up to 20 paginated bookmark requests + 1 note request per Q).
      const ids = fetchedQuestions.map((q) => q.id);
      if (ids.length > 0) {
        void studentService
          .bookmarksForQuestions(ids)
          .then((map) => setBookmarksByQuestion((prev) => ({ ...map, ...prev })))
          .catch(() => undefined);
        void notesService
          .forQuestions(ids)
          .then((map) => setNotesByQuestion((prev) => ({ ...map, ...prev })))
          .catch(() => undefined);
      }
    } catch (error) {
      setLoadError(
        error instanceof ApiError ? error : new ApiError(500, "UNKNOWN", "Unexpected error."),
      );
    } finally {
      setLoading(false);
    }
  }, [sessionId, syncDrafts, syncMarked, syncResults]);

  useEffect(() => {
    const timer = window.setTimeout(() => void bootstrap(), 0);
    return () => window.clearTimeout(timer);
  }, [bootstrap]);

  const isLiveSession = state?.status === "in_progress";
  const handleExpire = useCallback(() => setTimeUp(true), []);

  const cancelScheduledAutosave = useCallback(() => {
    if (autosaveTimerRef.current !== undefined) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = undefined;
    }
  }, []);

  // Persist answer edits (including NAT keystrokes and rapid MSQ toggles) 1.2s
  // after the student pauses, instead of waiting until they leave the question.
  // ExamSaveQueue serializes per-question tails so mid-flight edits re-drain.
  const scheduleAutosave = useCallback(() => {
    cancelScheduledAutosave();
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = undefined;
      if (!saveQueueRef.current?.hasUnsavedChanges) return;
      bankActiveTime();
      void saveQueueRef.current.flushAll(readSnapshot);
    }, 1_200);
  }, [bankActiveTime, cancelScheduledAutosave, readSnapshot]);

  useEffect(() => cancelScheduledAutosave, [cancelScheduledAutosave]);

  const onComplete = useCallback(async () => {
    if (!state) return;
    cancelScheduledAutosave();
    setCompleting(true);
    try {
      bankActiveTime();
      // Drain all dirty + in-flight writes before completing so submission
      // can never race an in-flight answer upsert. If a save failed during a
      // MANUAL submit, keep the session open and preserve the student's latest
      // selections instead of silently scoring stale answers. At the timed
      // deadline we still complete so the server seals pre-deadline attempts.
      const flushed = (await saveQueueRef.current?.flushAll(readSnapshot)) ?? true;
      if (!flushed && !timeUpRef.current) {
        notify(
          "Some answers haven't saved yet — check your connection and retry. Your selections are still here.",
          "error",
        );
        setCompleting(false);
        autoSubmittedRef.current = false;
        return;
      }
      await practiceService.complete(state.id);
      pushWithProgress(router, `/results/${state.id}`);
    } catch (error) {
      if (error instanceof ApiError && error.code === "SESSION_ALREADY_COMPLETED") {
        pushWithProgress(router, `/results/${state.id}`);
        return;
      }
      if (isNotLiveError(error)) {
        try {
          await practiceService.result(state.id);
          pushWithProgress(router, `/results/${state.id}`);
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
  }, [bankActiveTime, cancelScheduledAutosave, notify, readSnapshot, router, state]);

  // Auto-flush pending writes immediately when connectivity returns, and retry
  // transient save failures with capped exponential backoff (3s → 6s → 12s → 30s)
  // while online. Non-retryable 4xx errors wait for an explicit user action.
  useEffect(() => {
    if (!isLiveSession) return;
    if (!online) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      if (saveQueueRef.current?.hasUnsavedChanges) {
        void saveQueueRef.current.flushAll(readSnapshot);
      }
    }
    if (saveStatus !== "error" || !retryableErrorRef.current) return;

    let cancelled = false;
    let timer: number | undefined;
    let attempt = 0;
    const schedule = () => {
      const delay = Math.min(30_000, 3_000 * 2 ** attempt);
      attempt += 1;
      timer = window.setTimeout(() => {
        void (async () => {
          if (cancelled || !navigator.onLine) return;
          const ok = (await saveQueueRef.current?.flushAll(readSnapshot)) ?? true;
          if (!cancelled && !ok && retryableErrorRef.current && navigator.onLine) schedule();
        })();
      }, delay);
    };
    schedule();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isLiveSession, online, saveStatus, readSnapshot]);

  const retrySavesNow = useCallback(() => {
    cancelScheduledAutosave();
    bankActiveTime();
    void saveQueueRef.current?.flushAll(readSnapshot);
  }, [bankActiveTime, cancelScheduledAutosave, readSnapshot]);

  // Timed auto-submit exactly once at zero.
  useEffect(() => {
    if (!timeUp || !isLiveSession || autoSubmittedRef.current || completing) return;
    autoSubmittedRef.current = true;
    notify("Time's up — submitting your session…", "info");
    void onComplete();
  }, [timeUp, isLiveSession, completing, notify, onComplete]);

  // Warn on tab close with unsaved work; flush immediately when tab is hidden.
  useEffect(() => {
    if (!isLiveSession) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveQueueRef.current?.hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && saveQueueRef.current?.hasUnsavedChanges) {
        bankActiveTime();
        void saveQueueRef.current?.flushAll(readSnapshot);
      } else if (document.visibilityState === "visible") {
        activeSinceRef.current = Date.now();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isLiveSession, bankActiveTime, readSnapshot]);

  const goTo = useCallback(
    (index: number) => {
      const target = Math.min(questionsRef.current.length - 1, Math.max(0, index));
      if (target === currentRef.current) {
        setPaletteOpen(false);
        return;
      }
      const leavingId = questionsRef.current[currentRef.current]?.id;
      cancelScheduledAutosave();
      bankActiveTime();
      if (leavingId && saveQueueRef.current?.isDirty(leavingId)) {
        void saveQueueRef.current?.flush(leavingId, readSnapshot);
      }
      currentRef.current = target;
      setCurrent(target);
      setPaletteOpen(false);
      activeSinceRef.current = Date.now();
      window.scrollTo({ top: 0, behavior: "auto" });
    },
    [bankActiveTime, cancelScheduledAutosave, readSnapshot],
  );

  const question = questions[current];

  const onSelectAnswer = useCallback(
    (answer: AnswerDraft) => {
      if (!question) return;
      const qid = question.id;
      const unchanged =
        sameDraft(answer, lastSavedDraftsRef.current[qid] ?? null) &&
        !saveQueueRef.current?.isDirty(qid);
      if (unchanged) return;
      syncDrafts({ ...draftsRef.current, [qid]: answer });
      saveQueueRef.current?.markAnswerChanged(qid);
      scheduleAutosave();
    },
    [question, scheduleAutosave, syncDrafts],
  );

  const saveCurrentExplicit = useCallback(async () => {
    if (!question) return;
    const qid = question.id;
    if (!draftsRef.current[qid]) {
      notify("Select an answer first", "error");
      return;
    }
    cancelScheduledAutosave();
    bankActiveTime();
    saveQueueRef.current?.markAnswerChanged(qid);
    explicitSavesRef.current.add(qid);
    setSaving(true);
    try {
      await saveQueueRef.current?.flush(qid, readSnapshot);
    } finally {
      explicitSavesRef.current.delete(qid);
      setSaving(false);
    }
  }, [bankActiveTime, cancelScheduledAutosave, notify, question, readSnapshot]);

  const toggleMark = useCallback(() => {
    if (!question) return;
    if (state?.status !== "in_progress" || timeUp) return; // session locked: no marks on a completed exam
    const qid = question.id;
    const next = new Set(markedRef.current);
    const nextValue = !next.has(qid);
    if (nextValue) next.add(qid);
    else next.delete(qid);
    syncMarked(next);
    saveQueueRef.current?.markReviewChanged(qid, nextValue);
    if (saveQueueRef.current?.isDirty(qid)) {
      if (autosaveTimerRef.current !== undefined) {
        // An answer autosave is already scheduled and flushAll will include this mark.
        scheduleAutosave();
      } else {
        bankActiveTime();
        void saveQueueRef.current?.flush(qid, readSnapshot);
      }
    }
    setMarkPulse((k) => k + 1);
  }, [bankActiveTime, question, readSnapshot, scheduleAutosave, syncMarked, state?.status, timeUp]);

  // ── Optimistic bookmark & notes ───────────────────────────────────────────
  const toggleBookmark = useCallback(async () => {
    if (!question) return;
    const qid = question.id;
    if (bookmarkBusyRef.current.has(qid)) return;
    bookmarkBusyRef.current.add(qid);

    const previousId = bookmarksByQuestion[qid];
    // Optimistic paint: icon updates on the same frame as the click.
    setBookmarksByQuestion((curr) => {
      const next = { ...curr };
      if (previousId) delete next[qid];
      else next[qid] = "pending";
      return next;
    });
    setBookmarkPulse((k) => k + 1);

    try {
      if (previousId) {
        await studentService.removeBookmark(previousId);
        setBookmarksByQuestion((curr) => {
          if (curr[qid] !== undefined) return curr;
          const next = { ...curr };
          delete next[qid];
          return next;
        });
        notify("Bookmark removed", "info");
      } else {
        const created = await studentService.addBookmark(qid);
        setBookmarksByQuestion((curr) => ({ ...curr, [created.question_id]: created.id }));
        notify("Bookmarked", "success");
      }
    } catch (error) {
      // Roll back optimistic state on failure.
      setBookmarksByQuestion((curr) => {
        const next = { ...curr };
        if (previousId) next[qid] = previousId;
        else delete next[qid];
        return next;
      });
      notify(error instanceof ApiError ? error.message : "Bookmark failed", "error");
    } finally {
      bookmarkBusyRef.current.delete(qid);
    }
  }, [bookmarksByQuestion, notify, question]);

  const toggleHelp = useCallback(() => setHelpOpen((v) => !v), []);
  const selectOptionByIndex = useCallback(
    (index: number) => {
      if (!question || (question.type_code !== "mcq" && question.type_code !== "msq")) return;
      const opt = question.options[index];
      if (!opt) return;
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
    },
    [onSelectAnswer, question],
  );

  useExamShortcuts({
    enabled: Boolean(question && isLiveSession && !timeUp),
    blockedByModal: confirmOpen || noteModalOpen || paletteOpen,
    helpOpen,
    onToggleHelp: toggleHelp,
    onPrev: () => goTo(current - 1),
    onNext: () => goTo(current + 1),
    onToggleMark: toggleMark,
    onToggleBookmark: () => void toggleBookmark(),
    onSelectOptionIndex: selectOptionByIndex,
  });

  const savedNoteBody = question ? (notesByQuestion[question.id]?.body ?? "") : "";
  const noteDirty = noteModalOpen && noteDraft !== savedNoteBody;
  const {
    confirmOpen: noteConfirmOpen,
    requestNavigation: requestNoteNavigation,
    cancelNavigation: cancelNoteNavigation,
    confirmNavigation: confirmNoteNavigation,
  } = useUnsavedChangesGuard(noteDirty && !noteSaving);
  const requestCloseNote = useCallback(() => {
    requestNoteNavigation(() => setNoteModalOpen(false));
  }, [requestNoteNavigation]);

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

  const questionIds = useMemo(() => questions.map((q) => q.id), [questions]);
  const paletteCells = useMemo<PaletteCellState[]>(
    () =>
      questions.map((item) => {
        const r = results[item.id];
        const verdict: PaletteCellState["verdict"] = !r
          ? "unanswered"
          : r.is_correct === null || r.is_correct === undefined
            ? "answered"
            : r.is_correct
              ? "correct"
              : "incorrect";
        return { verdict, flagged: marked.has(item.id) };
      }),
    [questions, results, marked],
  );
  const segmentStates = useMemo(
    () =>
      questions.map((item, i) =>
        marked.has(item.id) ? ("marked" as const) : paletteCells[i].verdict,
      ),
    [questions, marked, paletteCells],
  );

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
            <Link href={`/results/${sessionId}`} className={buttonVariants({ variant: "primary" })}>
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
          onCta={() => pushWithProgress(router, "/practice")}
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
  const answeredCount = Object.keys(results).length;
  const unansweredCount = questions.length - answeredCount;

  const penaltyText =
    question.type_code !== "mcq"
      ? "No negative"
      : `−${formatMarks(question.negative_marks ?? question.marks / 3)} if wrong`;

  const paletteNode = (
    <Palette ids={questionIds} current={current} cells={paletteCells} onGo={goTo} />
  );

  return (
    <div className="min-h-dvh pb-24 xl:pb-10">
      <OfflineBanner online={online} />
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
                <SaveIndicator status={saveStatus} online={online} onRetry={retrySavesNow} />
              </div>
            </div>

            <div className="flex items-center gap-2">
              {state && (
                <ExamClock
                  startedAt={state.started_at}
                  expiresAt={state.expires_at ?? null}
                  timed={Boolean(state.timed)}
                  live={Boolean(isLiveSession) && !timeUp}
                  onExpire={handleExpire}
                  serverOffsetMs={clockOffsetMs}
                />
              )}

              <button
                type="button"
                data-testid="bookmark-button"
                onClick={() => void toggleBookmark()}
                aria-label={isBookmarked ? "Remove bookmark" : "Bookmark this question"}
                aria-pressed={isBookmarked}
                aria-keyshortcuts="b"
                title={isBookmarked ? "Remove bookmark (B)" : "Bookmark question (B)"}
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

              <button
                type="button"
                data-testid="shortcut-help-button"
                onClick={toggleHelp}
                aria-label="Keyboard shortcuts"
                aria-keyshortcuts="?"
                title="Keyboard shortcuts (?)"
                className="hidden h-9 w-9 items-center justify-center rounded-md2 border border-line bg-surface font-mono text-xs font-semibold text-muted transition-colors hover:border-line-strong hover:text-ink sm:flex"
              >
                ?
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
            <SegmentProgress states={segmentStates} />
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
            className="anm5-qenter mt-4 rounded-lg2 border border-line bg-surface p-5 sm:p-7"
          >
            <div className="flex items-start gap-4">
              <span className="hidden h-8 w-8 shrink-0 place-items-center rounded-md2 border border-line bg-surface-2 font-mono text-xs font-semibold text-secondary sm:grid">
                {String(current + 1).padStart(2, "0")}
              </span>
              <p className="whitespace-pre-wrap text-[16px] font-medium leading-[1.75] text-ink sm:text-[17px]">
                {question.body}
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
              aria-pressed={isMarked}
              aria-keyshortcuts="m"
              aria-disabled={isLocked || undefined}
              disabled={isLocked}
              title={isLocked ? "Session locked — marks can no longer be changed" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center justify-center gap-2 rounded-md2 border px-4 text-sm font-semibold transition-colors",
                isLocked
                  ? "cursor-not-allowed border-line bg-surface text-muted opacity-60"
                  : isMarked
                    ? "border-warning/50 bg-warning-soft text-warning"
                    : "border-line bg-surface text-secondary hover:border-line-strong hover:text-ink",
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
                    ? "Unsaved change"
                    : ""}
              </span>
              <Button
                data-testid="save-answer-button"
                className="anm5-press w-full sm:w-auto"
                onClick={() => void saveCurrentExplicit()}
                loading={saving}
                disabled={isLocked}
              >
                <Icon name="check" size={16} />
                {graded ? "Update answer" : "Save answer"}
              </Button>
            </div>
          </div>
          {/* Autosave is implicit: marking for review, navigating away, hiding the
              tab or submitting all flush pending selections for grading. Make that
              explicit so "Save answer" doesn't read as the only persistence path. */}
          <p className="mt-2 text-[11px] leading-snug text-muted">
            Answers auto-save as you go — marking for review, moving to another question or leaving
            the tab also saves a pending selection (wrong MCQ answers cost negative marks). Use
            “Save answer” to force an immediate save.
          </p>

          {/* Desktop prev/next */}
          <div className="mt-6 hidden items-center justify-between border-t border-line-subtle pt-5 xl:flex">
            <Button
              variant="secondary"
              aria-keyshortcuts="ArrowLeft"
              disabled={current === 0}
              onClick={() => goTo(current - 1)}
            >
              <Icon name="arrow-left" size={16} />
              Previous
            </Button>
            <p className="hidden items-center gap-2 text-[11px] text-muted lg:flex">
              <span className="kbd">←</span>/<span className="kbd">→</span> navigate ·{" "}
              <span className="kbd">1</span>–<span className="kbd">6</span> select ·{" "}
              <span className="kbd">M</span> mark · <span className="kbd">B</span> bookmark ·{" "}
              <span className="kbd">?</span> help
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
        {unsavedAnsweredCount > 0 && (
          <p
            data-testid="submit-pending-notice"
            className="mt-3 rounded-md2 border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-secondary"
          >
            <strong className="text-ink">
              {unsavedAnsweredCount} selection{unsavedAnsweredCount === 1 ? " is" : "s are"} not
              saved yet.
            </strong>{" "}
            {unsavedAnsweredCount === 1 ? "It" : "They"} will be saved before submit — including
            negative marking for wrong MCQ answers. Clear a selection first if you want to skip it.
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
        onClose={requestCloseNote}
      >
        <label htmlFor="practice-note-body" className="text-[13px] font-semibold text-ink">
          Your note (plain text, 1–1000 chars)
        </label>
        <textarea
          id="practice-note-body"
          data-testid="note-editor"
          data-autofocus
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
            <Button variant="secondary" onClick={requestCloseNote} disabled={noteSaving}>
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

      <ShortcutHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />

      <ConfirmDialog
        open={noteConfirmOpen}
        title="Discard unsaved note?"
        description="Your edits to this note haven't been saved yet."
        confirmLabel="Discard note edits"
        cancelLabel="Keep editing"
        onCancel={cancelNoteNavigation}
        onConfirm={confirmNoteNavigation}
      />
    </div>
  );
}

/**
 * Midpoint (NTP-style) server-minus-device clock offset from a single round trip.
 * Sub-second skew is ignored as noise; backend remains the final deadline authority.
 */
function estimateClockOffset(
  serverTime: string | undefined,
  sentAt: number,
  receivedAt: number,
): number {
  if (!serverTime) return 0;
  const server = Date.parse(serverTime);
  if (Number.isNaN(server)) return 0;
  const offset = server - (sentAt + receivedAt) / 2;
  return Math.abs(offset) < 1000 ? 0 : Math.round(offset);
}

/** Structural answer equality (MSQ order-insensitive; NAT unit edits count as real edits). */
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
