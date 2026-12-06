// Race-free per-question persistence queue for live exam sessions.
//
// Why the old ref-based `flushInFlight` map lost answers: if Q1 was saving and
// the student changed Q1 again before the POST resolved, a second save call
// returned the *old* promise, and when that old POST finished it deleted Q1
// from `dirtyRef` — silently discarding the newer selection.
//
// Here every mutation bumps a per-question version. Each question has a serial
// drain loop: a response only clears the dirty flag when the version it sent
// still matches the latest version. If the student edited mid-flight, the loop
// immediately sends the newest snapshot before settling.

import { ApiError } from "@/lib/api";
import type { AttemptResponse } from "@/types/api";

export type AnswerDraft = Record<string, unknown> | null;
export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

export interface QuestionSaveSnapshot {
  readonly draft: AnswerDraft;
  readonly markedForReview: boolean;
  readonly timeTakenSeconds: number;
}

export type SnapshotReader = (questionId: string) => QuestionSaveSnapshot;

export interface ExamSaveTransport {
  save: (questionId: string, snapshot: QuestionSaveSnapshot) => Promise<AttemptResponse | null>;
  onSaved: (
    questionId: string,
    snapshot: QuestionSaveSnapshot,
    result: AttemptResponse | null,
  ) => void;
  onError: (questionId: string, error: unknown) => void;
  onStatus: (status: SaveStatus) => void;
}

export class ExamSaveQueue {
  private readonly versions = new Map<string, number>();
  private readonly savedMarks = new Map<string, boolean>();
  private readonly dirty = new Set<string>();
  private readonly tails = new Map<string, Promise<boolean>>();
  private activeCount = 0;
  private failed = false;
  private hasEverSaved = false;
  private lastStatus: SaveStatus = "idle";

  constructor(private readonly transport: ExamSaveTransport) {}

  /** Seeds baseline mark flags after rehydrating persisted attempts. */
  hydrate(markedQuestionIds: Iterable<string>): void {
    this.versions.clear();
    this.savedMarks.clear();
    for (const qid of markedQuestionIds) this.savedMarks.set(qid, true);
    this.dirty.clear();
    this.failed = false;
    this.hasEverSaved = false;
    this.emitStatus(true);
  }

  markAnswerChanged(questionId: string): void {
    this.versions.set(questionId, (this.versions.get(questionId) ?? 0) + 1);
    this.dirty.add(questionId);
    this.emitStatus();
  }

  markReviewChanged(questionId: string, markedForReview: boolean): void {
    const wasSaved = this.savedMarks.get(questionId) ?? false;
    if (wasSaved === markedForReview && !this.dirty.has(questionId)) {
      return;
    }
    this.versions.set(questionId, (this.versions.get(questionId) ?? 0) + 1);
    this.dirty.add(questionId);
    this.emitStatus();
  }

  isDirty(questionId: string): boolean {
    return this.dirty.has(questionId);
  }

  /** Snapshot of question IDs with unsaved local edits (read inside status callbacks). */
  get dirtyIds(): ReadonlySet<string> {
    return new Set(this.dirty);
  }

  get hasUnsavedChanges(): boolean {
    return this.dirty.size > 0 || this.activeCount > 0;
  }

  get status(): SaveStatus {
    return this.lastStatus;
  }

  /**
   * Enqueues a save for `questionId` behind any in-flight save for the SAME
   * question (different questions may persist in parallel). Resolves `true`
   * only when no unsaved version remains for this question.
   */
  flush(questionId: string, readSnapshot: SnapshotReader): Promise<boolean> {
    const previous = this.tails.get(questionId) ?? Promise.resolve(true);
    const next = previous.catch(() => false).then(() => this.drain(questionId, readSnapshot));
    this.tails.set(questionId, next);
    return next;
  }

  /**
   * Flushes every dirty question AND waits for all in-flight question tails to
   * settle so `/complete` can never race an answer write. Returns false if any
   * save failed (caller should not submit on a failed explicit flush unless
   * the session itself already finalized).
   */
  async flushAll(readSnapshot: SnapshotReader): Promise<boolean> {
    const dirtyIds = [...this.dirty];
    const results = await Promise.all(dirtyIds.map((qid) => this.flush(qid, readSnapshot)));
    if (this.tails.size > 0) {
      await Promise.allSettled([...this.tails.values()]);
    }
    return results.every(Boolean) && this.dirty.size === 0;
  }

  private async drain(questionId: string, readSnapshot: SnapshotReader): Promise<boolean> {
    let ok = true;
    while (this.dirty.has(questionId)) {
      const version = this.versions.get(questionId) ?? 0;
      const snapshot = readSnapshot(questionId);
      this.activeCount += 1;
      this.emitStatus();
      try {
        const result = await this.transport.save(questionId, snapshot);
        if ((this.versions.get(questionId) ?? 0) === version) {
          this.dirty.delete(questionId);
          this.savedMarks.set(questionId, snapshot.markedForReview);
          this.failed = false;
          this.hasEverSaved = true;
          this.transport.onSaved(questionId, snapshot, result);
        } else {
          // A newer edit happened mid-flight; still surface graded state if the
          // answer matches, otherwise the next loop iteration overwrites it.
          this.hasEverSaved = true;
        }
      } catch (error) {
        ok = false;
        this.failed = true;
        this.transport.onError(questionId, error);
        break;
      } finally {
        this.activeCount -= 1;
      }
    }
    this.emitStatus();
    return ok && !this.dirty.has(questionId);
  }

  private emitStatus(force = false): void {
    let next: SaveStatus;
    if (this.activeCount > 0) next = "saving";
    else if (this.failed) next = "error";
    else if (this.dirty.size > 0) next = "dirty";
    else next = this.hasEverSaved ? "saved" : "idle";

    if (force || next !== this.lastStatus) {
      this.lastStatus = next;
      this.transport.onStatus(next);
    }
  }
}

/** Only transient network/timeout/5xx/429 failures should auto-retry; 4xx validation or terminal session states must not loop. */
export function isRetryableSaveError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  if (error.code === "ABORTED") return false;
  if (error.code === "NETWORK_ERROR" || error.code === "TIMEOUT") return true;
  return error.status === 429 || error.status >= 500;
}
