// Pure model helpers for the live practice session (no React).
import { ApiError } from "@/lib/api";
import type { AttemptResponse, PersistedAttempt, SessionQuestion } from "@/types/api";

export type AnswerDraft = Record<string, unknown> | null;
export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";
/** Outcome of persisting one question — callers decide whether to proceed. */
export type PersistOutcome = "ok" | "failed" | "not-live" | "skipped";

const NOT_LIVE_CODES = new Set([
  "CONFLICT_SESSION_NOT_LIVE",
  "SUBMITTED_SESSION_IMMUTABLE",
  "INVALID_SESSION_STATE",
  "SESSION_EXPIRED",
  "SESSION_ALREADY_COMPLETED",
]);

export function isNotLiveError(error: unknown): boolean {
  return error instanceof ApiError && (NOT_LIVE_CODES.has(error.code) || error.status === 409);
}

/** Server-minus-device clock offset (ms) using the request midpoint; 0 if unknown. */
export function estimateClockOffset(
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

export function sameDraft(a: AnswerDraft, b: AnswerDraft): boolean {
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

export interface HydratedAnswers {
  drafts: Record<string, AnswerDraft>;
  results: Record<string, AttemptResponse>;
  marked: Set<string>;
  timeSpentMs: Map<string, number>;
}

/** Rebuild local answer state from the attempts the server has persisted. */
export function hydrateAttempts(
  persisted: readonly PersistedAttempt[],
  questions: readonly SessionQuestion[],
): HydratedAnswers {
  const drafts: Record<string, AnswerDraft> = {};
  const results: Record<string, AttemptResponse> = {};
  const marked = new Set<string>();
  const timeSpentMs = new Map<string, number>();
  const questionMap = new Map(questions.map((q) => [q.id, q]));

  for (const attempt of persisted) {
    const qid = attempt.questionId;
    if (!qid || !questionMap.has(qid)) continue;
    const question = questionMap.get(qid)!;
    timeSpentMs.set(qid, Math.max(0, (attempt.timeTakenSeconds ?? 0) * 1000));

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
      drafts[qid] = draft;
      results[qid] = {
        attempt_id: attempt.attemptId,
        question_id: qid,
        is_correct: attempt.isCorrect,
        marks: attempt.marks,
        time_taken_seconds: attempt.timeTakenSeconds ?? 0,
      };
    }
    if (attempt.markedForReview) marked.add(qid);
  }
  return { drafts, results, marked, timeSpentMs };
}
