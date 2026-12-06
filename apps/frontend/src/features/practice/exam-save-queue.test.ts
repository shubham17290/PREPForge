import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { ExamSaveQueue, type QuestionSaveSnapshot, type SaveStatus } from "./exam-save-queue";

function snap(answer: string, marked = false): QuestionSaveSnapshot {
  return { draft: { option_ids: [answer] }, markedForReview: marked, timeTakenSeconds: 4 };
}

describe("ExamSaveQueue", () => {
  it("re-saves the newest snapshot when an answer changes mid-flight", async () => {
    const sent: string[] = [];
    let releaseFirst!: () => void;
    const gate = new Promise<void>((r) => {
      releaseFirst = r;
    });
    const onSaved = vi.fn();

    const queue = new ExamSaveQueue({
      save: async (_qid, snapshot) => {
        const id = (snapshot.draft as { option_ids: string[] }).option_ids[0]!;
        sent.push(id);
        if (sent.length === 1) await gate;
        return null;
      },
      onSaved,
      onError: () => {},
      onStatus: () => {},
    });

    let current = snap("wrong-option");
    const read = () => current;

    queue.markAnswerChanged("q1");
    const flushPromise = queue.flush("q1", read);
    // Wait until the first POST is genuinely in flight before editing.
    await vi.waitFor(() => expect(sent).toEqual(["wrong-option"]));
    current = snap("correct-option");
    queue.markAnswerChanged("q1");
    const secondFlush = queue.flush("q1", read);
    releaseFirst();

    await expect(flushPromise).resolves.toBe(true);
    await expect(secondFlush).resolves.toBe(true);
    expect(sent).toEqual(["wrong-option", "correct-option"]);
    expect(queue.isDirty("q1")).toBe(false);
    expect(queue.hasUnsavedChanges).toBe(false);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect((onSaved.mock.calls[0]![1].draft as { option_ids: string[] }).option_ids[0]).toBe(
      "correct-option",
    );
  });

  it("serializes saves per question while allowing different questions in parallel", async () => {
    let concurrent = 0;
    let maxConcurrent = 0;
    const queue = new ExamSaveQueue({
      save: async () => {
        concurrent += 1;
        maxConcurrent = Math.max(maxConcurrent, concurrent);
        await new Promise((r) => setTimeout(r, 5));
        concurrent -= 1;
        return null;
      },
      onSaved: () => {},
      onError: () => {},
      onStatus: () => {},
    });
    queue.markAnswerChanged("q1");
    queue.markAnswerChanged("q2");
    const ok = await queue.flushAll((qid) => snap(qid));
    expect(ok).toBe(true);
    expect(maxConcurrent).toBe(2);
    expect(queue.status).toBe("saved");
  });

  it("retains dirty state on network failure, reports error, and recovers on retry", async () => {
    const statuses: SaveStatus[] = [];
    let fail = true;
    const onError = vi.fn();
    const queue = new ExamSaveQueue({
      save: async () => {
        if (fail) throw new Error("offline");
        return null;
      },
      onSaved: () => {},
      onError,
      onStatus: (s) => statuses.push(s),
    });
    queue.markAnswerChanged("q1");
    await expect(queue.flush("q1", () => snap("a"))).resolves.toBe(false);
    expect(queue.isDirty("q1")).toBe(true);
    expect(queue.hasUnsavedChanges).toBe(true);
    expect(queue.status).toBe("error");
    expect(onError).toHaveBeenCalledTimes(1);

    fail = false;
    await expect(queue.flushAll(() => snap("a"))).resolves.toBe(true);
    expect(queue.isDirty("q1")).toBe(false);
    expect(queue.status).toBe("saved");
    expect(statuses).toContain("saving");
  });

  it("ignores no-op mark toggles back to the persisted state and skips duplicate flushes", async () => {
    const save = vi.fn(async () => null);
    const queue = new ExamSaveQueue({
      save,
      onSaved: () => {},
      onError: () => {},
      onStatus: () => {},
    });
    queue.hydrate(["q1"]);
    queue.markReviewChanged("q1", true); // already marked on server
    expect(queue.isDirty("q1")).toBe(false);
    queue.markReviewChanged("q1", false); // real change
    expect(queue.isDirty("q1")).toBe(true);
    await queue.flushAll(() => snap("a", false));
    await queue.flushAll(() => snap("a", false));
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe("isRetryableSaveError", () => {
  it("retries transient network, timeout, rate-limit, and 5xx failures", async () => {
    const { isRetryableSaveError } = await import("./exam-save-queue");
    expect(isRetryableSaveError(new TypeError("fetch failed"))).toBe(true);
    expect(isRetryableSaveError(new ApiError(0, "NETWORK_ERROR", "Network error"))).toBe(true);
    expect(isRetryableSaveError(new ApiError(0, "TIMEOUT", "Request timed out"))).toBe(true);
    expect(isRetryableSaveError(new ApiError(429, "RATE_LIMITED", "Slow down"))).toBe(true);
    expect(isRetryableSaveError(new ApiError(500, "INTERNAL", "Server error"))).toBe(true);
    expect(isRetryableSaveError(new ApiError(503, "UNAVAILABLE", "Try later"))).toBe(true);
  });

  it("never auto-retries 4xx validation/auth/terminal-session errors or aborts", async () => {
    const { isRetryableSaveError } = await import("./exam-save-queue");
    expect(isRetryableSaveError(new ApiError(0, "ABORTED", "Aborted"))).toBe(false);
    expect(isRetryableSaveError(new ApiError(400, "BAD_REQUEST", "Bad request"))).toBe(false);
    expect(isRetryableSaveError(new ApiError(401, "UNAUTHORIZED", "Sign in again"))).toBe(false);
    expect(isRetryableSaveError(new ApiError(403, "FORBIDDEN", "Forbidden"))).toBe(false);
    expect(isRetryableSaveError(new ApiError(404, "NOT_FOUND", "Not found"))).toBe(false);
    expect(isRetryableSaveError(new ApiError(409, "SESSION_EXPIRED", "Deadline passed"))).toBe(
      false,
    );
    expect(isRetryableSaveError(new ApiError(409, "SESSION_ALREADY_COMPLETED", "Completed"))).toBe(
      false,
    );
    expect(isRetryableSaveError(new ApiError(422, "VALIDATION_ERROR", "Invalid answer"))).toBe(
      false,
    );
  });
});
