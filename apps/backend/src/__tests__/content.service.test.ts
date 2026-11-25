// OD-03 (decided 2026-11-25, Backlog Item 1): GATE awards no negative marks
// for MSQ or NAT. validateQuestionInput is pure validation (no DB access),
// so these tests run without a test database; the repo modules are mocked
// only because content.service.ts imports them.
import { describe, expect, it, vi } from "vitest";

vi.mock("../core/repositories/questions.repo", () => ({}));
vi.mock("../core/repositories/taxonomy.repo", () => ({}));
vi.mock("../core/repositories/analytics.repo", () => ({}));

import { validateQuestionInput } from "../core/services/content.service";

const MSQ_BASE = {
  type_code: "msq",
  subject_id: "subj-1",
  body: "Which of the following are correct?",
  gate_year: 2026,
  options: [
    { body: "Option A", is_correct: true },
    { body: "Option B", is_correct: true },
    { body: "Option C", is_correct: false },
  ],
};

const NAT_BASE = {
  type_code: "nat",
  subject_id: "subj-1",
  body: "What is the value of 2 + 2?",
  gate_year: 2026,
  numeric_answers: [{ numeric_value: 4 }],
};

const MCQ_BASE = {
  type_code: "mcq",
  subject_id: "subj-1",
  body: "Which option is correct?",
  gate_year: 2026,
  options: [
    { body: "Option A", is_correct: false },
    { body: "Option B", is_correct: true },
  ],
};

function expectNegativeMarksNotAllowed(error: unknown) {
  const err = error as { status?: number; code?: string; details?: Array<{ code?: string; field?: string }> };
  expect(err.status).toBe(422);
  expect(err.code).toBe("VALIDATION_ERROR");
  expect(err.details?.some((d) => d.code === "VALIDATION_NEGATIVE_MARKS_NOT_ALLOWED" && d.field === "negative_marks")).toBe(true);
}

describe("validateQuestionInput — OD-03 negative-marks rule", () => {
  it("rejects nonzero negative_marks for MSQ", async () => {
    try {
      await validateQuestionInput({ ...MSQ_BASE, negative_marks: 0.5 }, "create");
      throw new Error("expected validation to reject");
    } catch (error) {
      expectNegativeMarksNotAllowed(error);
    }
  });

  it("rejects nonzero negative_marks for NAT", async () => {
    try {
      await validateQuestionInput({ ...NAT_BASE, negative_marks: 1 }, "create");
      throw new Error("expected validation to reject");
    } catch (error) {
      expectNegativeMarksNotAllowed(error);
    }
  });

  it("rejects nonzero negative_marks for MSQ/NAT on import too (same validator)", async () => {
    // importQuestions funnels through validateQuestionInput with
    // allowKeylessDraft; the negative-marks rule applies identically.
    try {
      await validateQuestionInput({ ...MSQ_BASE, negative_marks: 0.33 }, "create", { allowKeylessDraft: true });
      throw new Error("expected validation to reject");
    } catch (error) {
      expectNegativeMarksNotAllowed(error);
    }
  });

  it("accepts negative_marks 0 for MSQ and NAT", async () => {
    const msq = await validateQuestionInput({ ...MSQ_BASE, negative_marks: 0 }, "create");
    expect(msq.negativeMarks).toBe(0);
    const nat = await validateQuestionInput({ ...NAT_BASE, negative_marks: 0 }, "create");
    expect(nat.negativeMarks).toBe(0);
  });

  it("accepts omitted / null negative_marks for MSQ and NAT", async () => {
    const msq = await validateQuestionInput({ ...MSQ_BASE }, "create");
    expect(msq.negativeMarks).toBeUndefined();
    const nat = await validateQuestionInput({ ...NAT_BASE, negative_marks: null }, "create");
    expect(nat.negativeMarks).toBe(0);
  });

  it("still accepts nonzero negative_marks for MCQ (OD-01 unchanged)", async () => {
    const mcq = await validateQuestionInput({ ...MCQ_BASE, negative_marks: 0.33 }, "create");
    expect(mcq.negativeMarks).toBe(0.33);
  });
});
