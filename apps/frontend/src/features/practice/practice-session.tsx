"use client";
// PG-STD-PRAC — Active practice: solve, palette, timer, bookmark, complete (Phase 5 §7–8).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ApiError } from "@/lib/api";
import {
  notesService,
  practiceService,
  questionsService,
  studentService,
} from "@/services";
import type {
  AttemptResponse,
  NoteItem,
  PersistedAttempt,
  PublicQuestion,
  SessionQuestion,
  SessionState,
} from "@/types/api";
import { Button } from "@/components/ui/button";
import { Badge, difficultyTone, SegmentProgress } from "@/components/ui/card";
import { ErrorState, Spinner } from "@/components/ui/states";
import { Modal, useToast } from "@/components/ui/overlay";
import { formatSeconds } from "@/utils/format";
import { QuestionOptions } from "./question-options";

type AnswerDraft = Record<string, unknown> | null;

export function PracticeSessionPage({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const { notify } = useToast();

  const [state, setState] = useState<SessionState | null>(null);
  const [questions, setQuestions] = useState<SessionQuestion[]>([]);
  const [meta, setMeta] = useState<Record<string, PublicQuestion>>({});
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);

  const [current, setCurrent] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, AnswerDraft>>({});
  const [results, setResults] = useState<Record<string, AttemptResponse>>({});
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [bookmarksByQuestion, setBookmarksByQuestion] = useState<
    Record<string, string>
  >({});
  const [notesByQuestion, setNotesByQuestion] = useState<
    Record<string, NoteItem>
  >({});
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [bookmarkPulse, setBookmarkPulse] = useState(0);
  const [markPulse, setMarkPulse] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [notLive, setNotLive] = useState<"completed" | "abandoned" | null>(
    null,
  );

  const questionStartRef = useRef<number>(0);
  const autoSubmittedRef = useRef(false);
  const [now, setNow] = useState(0);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      let sessionState: SessionState;
      try {
        sessionState = await practiceService.start(sessionId);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          sessionState = await practiceService.state(sessionId);
          if (sessionState.status !== "in_progress") {
            setNotLive(
              sessionState.status === "abandoned" ? "abandoned" : "completed",
            );
            setState(sessionState);
            return;
          }
        }
        throw error;
      }

      setState(sessionState);

      const fetchedQuestions = await practiceService.questions(sessionId);
      setQuestions(fetchedQuestions);

      // Rehydrate persisted attempts (idempotent, safe for in_progress)
      let persisted: PersistedAttempt[] = [];
      try {
        persisted = await practiceService.attempts(sessionId);
      } catch {
        persisted = [];
      }

      const hydratedDrafts: Record<string, AnswerDraft> = {};
      const hydratedResults: Record<string, AttemptResponse> = {};
      const hydratedMarked = new Set<string>();

      // Map questionId -> question for type-aware draft reconstruction (strip correct answer/tolerance)
      const questionMap = new Map(fetchedQuestions.map((q) => [q.id, q]));
      for (const attempt of persisted) {
        const qid = attempt.questionId as string | null;
        if (!qid || !questionMap.has(qid)) continue;
        const question = questionMap.get(qid)!;
        // Reconstruct draft from persisted selectedAnswers/numericAnswer (do not expose correct answer)
        let draft: AnswerDraft = null;
        const selected = attempt.selectedAnswers as unknown as string[] | null;
        const numeric = attempt.numericAnswer as unknown as number | null;
        if (numeric !== null && numeric !== undefined) {
          draft = { value: String(numeric) };
        } else if (selected && Array.isArray(selected) && selected.length > 0) {
          if (question.type_code === "msq") {
            draft = { option_ids: selected };
          } else {
            // mcq single
            draft =
              selected.length === 1
                ? { option_id: selected[0] }
                : { option_ids: selected };
          }
        }
        if (draft) hydratedDrafts[qid] = draft;
        // Hydrate correctness badge only from persisted isCorrect/marks (already computed, not answer key)
        // For timed in_progress, isCorrect/marks are null (withheld until completed) — still hydrate as "answered" without verdict
        const isCorrect = attempt.isCorrect as boolean | null;
        const marks = attempt.marks as number | null;
        const attemptId = attempt.attemptId as string;
        const timeTaken = attempt.timeTakenSeconds as number;
        hydratedResults[qid] = {
          attempt_id: attemptId,
          question_id: qid,
          is_correct: isCorrect,
          marks,
          time_taken_seconds: timeTaken,
        };
        if (attempt.markedForReview) hydratedMarked.add(qid);
      }

      setDrafts(hydratedDrafts);
      setResults(hydratedResults);
      setMarked(hydratedMarked);

      const details = await Promise.allSettled(
        fetchedQuestions.map((item) => questionsService.get(item.id)),
      );
      const metaMap: Record<string, PublicQuestion> = {};
      details.forEach((entry) => {
        if (entry.status === "fulfilled") metaMap[entry.value.id] = entry.value;
      });
      setMeta(metaMap);
    } catch (error) {
      setLoadError(
        error instanceof ApiError
          ? error
          : new ApiError(500, "UNKNOWN", "Unexpected error."),
      );
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void bootstrap(), 0);
    void studentService
      .bookmarks(1)
      .then((page) => {
        const map: Record<string, string> = {};
        for (const item of page.items ?? []) map[item.question.id] = item.id;
        setBookmarksByQuestion(map);
      })
      .catch(() => undefined);
    void notesService
      .list({ page: 1, page_size: 100 })
      .then((page) => {
        const map: Record<string, NoteItem> = {};
        for (const item of page.items ?? []) map[item.question_id] = item;
        setNotesByQuestion(map);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!state || state.status !== "in_progress") return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [state]);

  const displaySeconds = useMemo(() => {
    if (!state) return 0;
    if (state.timed && state.expires_at) {
      return Math.max(
        0,
        Math.floor((new Date(state.expires_at).getTime() - now) / 1000),
      );
    }
    return Math.max(
      0,
      Math.floor((now - new Date(state.started_at).getTime()) / 1000),
    );
  }, [state, now]);

  const timeUp = Boolean(
    state?.timed && state.expires_at && displaySeconds <= 0,
  );

  // Timed auto-submit: when the countdown hits 0, submit exactly once and
  // lock the UI. The server is authoritative (it finalises expired
  // sessions and rejects late attempts), this only drives the client.
  useEffect(() => {
    if (!state || state.status !== "in_progress" || !timeUp) return;
    if (autoSubmittedRef.current || completing) return;
    autoSubmittedRef.current = true;
    notify("Time's up — submitting your session…", "info");
    void onComplete();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp, state]);

  useEffect(() => {
    questionStartRef.current = Date.now();
  }, [current]);

  async function persistAnswer() {
    if (!state || !question) return;
    const qid = question.id;
    const draft = drafts[qid];
    if (!draft) {
      notify("Select an answer first", "error");
      return;
    }
    setSaving(true);
    try {
      const elapsed = Math.min(
        3600,
        Math.max(0, Math.floor((now - questionStartRef.current) / 1000)),
      );
      const result = await practiceService.attempt(state.id, {
        question_id: qid,
        answer: draft,
        time_taken_seconds: elapsed,
      });
      setResults((currentResults) => ({
        ...currentResults,
        [question.id]: result,
      }));
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1600);
      if (result.is_correct === null || result.is_correct === undefined) {
        notify("Answer saved — awaiting result", "info");
      } else {
        // OD-03 (decided): MSQ is all-or-nothing — there is no partial
        // credit. A wrong answer always scores 0, so never imply otherwise.
        notify(
          result.is_correct
            ? "Correct! 🎉"
            : question.type_code === "msq"
              ? "Saved — incorrect (MSQ needs the exact set; no partial credit)"
              : "Saved — incorrect",
          result.is_correct ? "success" : "error",
        );
      }
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === "CONFLICT_SESSION_NOT_LIVE" ||
          error.code === "SESSION_EXPIRED")
      )
        // The session is over (expired while answering): show the
        // completed screen with its View-result link instead of a toast.
        setNotLive("completed");
      else
        notify(
          error instanceof ApiError ? error.message : "Could not save answer.",
          "error",
        );
    } finally {
      setSaving(false);
    }
  }

  async function toggleBookmark() {
    if (!question) return;
    try {
      const existingId = bookmarksByQuestion[question.id];
      if (existingId) {
        await studentService.removeBookmark(existingId);
        setBookmarksByQuestion((current) => {
          const next = { ...current };
          delete next[question.id];
          return next;
        });
        setBookmarkPulse((key) => key + 1);
        notify("Bookmark removed", "info");
      } else {
        const created = await studentService.addBookmark(question.id);
        setBookmarksByQuestion((current) => ({
          ...current,
          [created.question_id]: created.id,
        }));
        setBookmarkPulse((key) => key + 1);
        notify("Bookmarked ⭐", "success");
      }
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Bookmark failed",
        "error",
      );
    }
  }

  function openNoteModal() {
    if (!question) return;
    const existing = notesByQuestion[question.id];
    setNoteDraft(existing ? existing.body : "");
    setNoteModalOpen(true);
  }

  async function saveNote() {
    if (!question) return;
    const trimmed = noteDraft.trim();
    if (trimmed.length === 0) {
      notify("Note must be 1–1000 characters.", "error");
      return;
    }
    if (trimmed.length > 1000) {
      notify("Note must be at most 1000 characters.", "error");
      return;
    }
    setNoteSaving(true);
    try {
      const existing = notesByQuestion[question.id];
      if (existing) {
        const updated = await notesService.update(existing.id, {
          body: trimmed,
        });
        setNotesByQuestion((prev) => ({ ...prev, [question.id]: updated }));
        notify("Note updated", "success");
      } else {
        const created = await notesService.create({
          question_id: question.id,
          body: trimmed,
        });
        setNotesByQuestion((prev) => ({ ...prev, [question.id]: created }));
        notify("Note saved", "success");
      }
      setNoteModalOpen(false);
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Could not save note.",
        "error",
      );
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
      notify(
        error instanceof ApiError ? error.message : "Could not delete note.",
        "error",
      );
    } finally {
      setNoteSaving(false);
    }
  }

  async function onComplete() {
    if (!state) return;
    setCompleting(true);
    try {
      await practiceService.complete(state.id);
      router.push(`/results/${state.id}`);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.code === "CONFLICT_SESSION_NOT_LIVE"
      ) {
        setNotLive("completed");
        setConfirmOpen(false);
      } else if (
        error instanceof ApiError &&
        error.code === "SESSION_ALREADY_COMPLETED"
      ) {
        // The server already finalised this session (e.g. it expired
        // while the submit was in flight) — that is the success outcome.
        router.push(`/results/${state.id}`);
      } else {
        notify(
          error instanceof ApiError
            ? error.message
            : "Could not submit session.",
          "error",
        );
      }
      setCompleting(false);
    }
  }

  if (loading) return <Spinner label="Preparing your questions" />;
  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:px-8">
        <ErrorState error={loadError} retry={() => void bootstrap()} />
      </div>
    );
  }

  if (notLive) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-4xl" aria-hidden="true">
          {notLive === "abandoned" ? "⏸" : "✅"}
        </p>
        <h1 className="mt-3 text-xl font-bold">
          {notLive === "abandoned"
            ? "This session was abandoned"
            : "This session is already completed"}
        </h1>
        <div className="mt-5 flex justify-center gap-3">
          <Link
            href="/practice"
            className="touch-target inline-flex items-center rounded-md2 border border-line bg-surface px-4 font-medium"
          >
            New session
          </Link>
          <Link
            href={`/results/${sessionId}`}
            className="touch-target inline-flex items-center rounded-md2 bg-primary px-4 font-medium text-fill-ink"
          >
            View result
          </Link>
        </div>
      </div>
    );
  }

  const question = questions[current];
  const answeredCount = Object.keys(results).length;
  const isLocked = state?.status !== "in_progress" || timeUp;

  if (!question) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center text-muted">
        This session has no questions.{" "}
        <Link className="font-medium text-primary" href="/practice">
          Set up a new one.
        </Link>
      </div>
    );
  }

  const draft = drafts[question.id];
  const graded = results[question.id];
  const questionMeta = meta[question.id];

  function goTo(index: number) {
    setCurrent(Math.min(questions.length - 1, Math.max(0, index)));
  }

  return (
    <div className="mx-auto flex max-w-content flex-col px-4 pb-28 sm:px-8">
      <header className="bg-surface/95 sticky top-0 z-20 -mx-4 mb-4 border-b border-line px-4 py-2 backdrop-blur sm:-mx-8 sm:px-8">
        <div className="flex items-center justify-between gap-3 py-1">
          <p aria-live="polite" className="text-sm font-semibold">
            Question {current + 1} of {questions.length}
          </p>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-3 py-1 font-mono text-sm font-semibold ${
                state?.timed
                  ? "bg-danger-soft text-danger"
                  : "bg-surface-2 text-muted"
              }`}
              data-testid="timer"
            >
              ⏱ {formatSeconds(displaySeconds)}
            </span>
            <button
              type="button"
              data-testid="bookmark-button"
              onClick={() => void toggleBookmark()}
              aria-label={
                bookmarksByQuestion[question.id]
                  ? "Remove bookmark"
                  : "Bookmark this question"
              }
              aria-pressed={Boolean(bookmarksByQuestion[question.id])}
              className="touch-target rounded-md2 border border-line bg-surface px-2 text-lg"
            >
              <span
                key={bookmarkPulse}
                className={bookmarkPulse > 0 ? "anm5-pulse" : undefined}
              >
                {bookmarksByQuestion[question.id] ? "★" : "☆"}
              </span>
            </button>
            <button
              type="button"
              data-testid="note-button"
              onClick={openNoteModal}
              aria-label={
                notesByQuestion[question.id] ? "Edit note" : "Add note"
              }
              aria-pressed={Boolean(notesByQuestion[question.id])}
              className={`touch-target rounded-md2 border px-2 text-lg ${notesByQuestion[question.id] ? "border-warning bg-warning-soft text-warning" : "border-line bg-surface"}`}
            >
              {notesByQuestion[question.id] ? "📝" : "📄"}
            </button>
          </div>
        </div>
        <SegmentProgress
          states={questions.map((item) => {
            if (marked.has(item.id)) return "marked";
            const itemResult = results[item.id];
            if (!itemResult) return "unanswered";
            if (
              itemResult.is_correct === null ||
              itemResult.is_correct === undefined
            )
              return "answered";
            return itemResult.is_correct ? "correct" : "incorrect";
          })}
        />
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        {questionMeta && <Badge tone="info">{questionMeta.subject.name}</Badge>}
        {questionMeta?.topic && (
          <Badge tone="neutral">{questionMeta.topic.name}</Badge>
        )}
        <Badge tone="neutral">GATE {question.gate_year}</Badge>
        <Badge tone={difficultyTone(question.difficulty)}>
          {question.difficulty}
        </Badge>
        <Badge tone="neutral">{question.type_code.toUpperCase()}</Badge>
        <Badge tone={question.marks >= 2 ? "warning" : "neutral"}>
          {question.marks} mark{question.marks === 1 ? "" : "s"}
        </Badge>
        {graded &&
          graded.is_correct !== null &&
          graded.is_correct !== undefined && (
            <Badge
              tone={graded.is_correct ? "success" : "danger"}
            >
              {graded.is_correct ? "✓ Correct" : "✗ Incorrect"}
            </Badge>
          )}
        {marked.has(question.id) && <Badge tone="warning">⚑ Marked</Badge>}
      </div>

      <main
        key={question.id}
        className="anm5-qenter mt-4 rounded-md2 border border-line bg-surface p-5 shadow-low"
      >
        <p className="whitespace-pre-wrap text-base leading-relaxed">
          {question.body}
        </p>
        <div className="mt-6">
          <QuestionOptions
            question={question}
            disabled={isLocked}
            selected={draft ?? null}
            onSelect={(answer) =>
              setDrafts((currentDrafts) => ({
                ...currentDrafts,
                [question.id]: answer,
              }))
            }
            gradedResult={graded ?? null}
          />
        </div>
        {graded &&
          graded.is_correct !== null &&
          graded.is_correct !== undefined && (
            <p
              role="status"
              className={`mt-4 rounded-md2 px-3 py-2 text-sm font-medium ${graded.is_correct ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}
            >
              {graded.is_correct
                ? `Correct — +${graded.marks} marks`
                : question.type_code === "msq"
                  ? "Incorrect — MSQ needs the exact set; no partial credit"
                  : `Incorrect — ${graded.marks} marks`}
            </p>
          )}
      </main>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          data-testid="mark-review-button"
          onClick={() => {
            setMarked((currentMarked) => {
              const nextMarked = new Set(currentMarked);
              if (nextMarked.has(question.id)) nextMarked.delete(question.id);
              else nextMarked.add(question.id);
              return nextMarked;
            });
            setMarkPulse((key) => key + 1);
          }}
          aria-pressed={marked.has(question.id)}
          className={`touch-target inline-flex items-center justify-center gap-1.5 rounded-md2 border px-4 text-sm font-medium ${
            marked.has(question.id)
              ? "border-warning bg-warning-soft text-warning"
              : "border-line bg-surface text-muted"
          }`}
        >
          <span
            key={markPulse}
            className={markPulse > 0 ? "anm5-pulse" : undefined}
          >
            ⚑{" "}
            {marked.has(question.id) ? "Marked for review" : "Mark for review"}
          </span>
        </button>
        <Button
          data-testid="save-answer-button"
          className="anm5-press"
          onClick={() => void persistAnswer()}
          loading={saving}
          disabled={isLocked}
        >
          {graded ? "Update answer" : "Save answer"}
        </Button>
      </div>
      <p
        aria-live="polite"
        className="mt-1 h-5 text-xs font-medium text-success"
      >
        {savedFlash ? "Answer saved ✓" : ""}
      </p>

      <nav
        aria-label="Question navigation"
        className="bg-surface/95 fixed inset-x-0 bottom-0 z-20 border-t border-line px-4 py-2 backdrop-blur sm:static sm:mt-6 sm:border-0 sm:bg-transparent sm:px-0"
      >
        <div className="mx-auto flex max-w-content items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            disabled={current === 0}
            onClick={() => goTo(current - 1)}
          >
            ← Prev
          </Button>
          <Palette
            total={questions.length}
            current={current}
            ids={questions.map((item) => item.id)}
            isMarked={(id) => marked.has(id)}
            isGraded={(id) => results[id]}
            onGo={goTo}
          />
          {current < questions.length - 1 ? (
            <Button size="sm" onClick={() => goTo(current + 1)}>
              Next →
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={() => setConfirmOpen(true)}
              disabled={completing}
            >
              Finish ✓
            </Button>
          )}
        </div>
      </nav>

      <Modal
        open={confirmOpen}
        title="Submit session?"
        onClose={() => setConfirmOpen(false)}
      >
        <p className="text-sm text-muted">
          You answered <strong>{answeredCount}</strong> of{" "}
          <strong>{questions.length}</strong> questions.
          {questions.length - answeredCount > 0 && (
            <>
              {" "}
              <strong className="text-warning">
                {questions.length - answeredCount} unanswered
              </strong>{" "}
              — they will be skipped and not scored.
            </>
          )}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
            Keep solving
          </Button>
          <Button loading={completing} onClick={() => void onComplete()}>
            Submit &amp; view result
          </Button>
        </div>
      </Modal>

      <Modal
        open={noteModalOpen}
        title={notesByQuestion[question.id] ? "Edit note" : "Add note"}
        onClose={() => setNoteModalOpen(false)}
      >
        <label htmlFor="practice-note-body" className="text-sm font-medium">
          Your note (plain text, 1–1000 chars)
        </label>
        <textarea
          id="practice-note-body"
          data-testid="note-editor"
          className="mt-2 min-h-[120px] w-full rounded-md2 border border-line bg-surface p-3 text-sm leading-relaxed focus:border-primary focus:outline-none"
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          maxLength={1000}
          placeholder="Write a personal note for this question..."
        />
        <p className="mt-1 text-xs text-muted">{noteDraft.length} / 1000</p>
        <div className="mt-4 flex justify-between gap-2">
          {notesByQuestion[question.id] ? (
            <Button
              variant="secondary"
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

function Palette({
  total,
  current,
  ids,
  isMarked,
  isGraded,
  onGo,
}: {
  total: number;
  current: number;
  ids: string[];
  isMarked: (id: string) => boolean;
  isGraded: (id: string) => AttemptResponse | undefined;
  onGo: (index: number) => void;
}) {
  return (
    <ol
      className="flex flex-1 flex-wrap justify-center gap-1"
      aria-label="Question palette"
      data-testid="palette"
    >
      {Array.from({ length: total }).map((_, index) => {
        const id = ids[index];
        const itemResult = id ? isGraded(id) : undefined;
        const stateClass =
          id && isMarked(id)
            ? "border-warning bg-warning-soft text-warning"
            : itemResult
              ? itemResult.is_correct === null ||
                itemResult.is_correct === undefined
                ? "border-primary bg-[color:var(--primary-soft)]"
                : itemResult.is_correct
                  ? "border-success bg-success-soft text-success"
                  : "border-danger bg-danger-soft text-danger"
              : "border-line bg-surface text-muted";
        return (
          <li key={id ?? index}>
            <button
              type="button"
              data-testid={`palette-cell-${index + 1}`}
              onClick={() => onGo(index)}
              aria-label={`Question ${index + 1}${itemResult ? (itemResult.is_correct === null || itemResult.is_correct === undefined ? ", answered" : itemResult.is_correct ? ", correct" : ", incorrect") : isMarked(id) ? ", marked for review" : ", unanswered"}`}
              aria-current={index === current || undefined}
              className={`size-11 rounded-md2 border text-xs font-semibold transition-transform ${stateClass} ${
                index === current ? "ring-2 ring-primary ring-offset-1" : ""
              }`}
            >
              {index + 1}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
