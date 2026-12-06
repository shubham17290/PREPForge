// Direct unit tests for the pure grader (no DB, no mocks).
import { describe, expect, it } from "vitest";
import {
  getCorrectOptionIds,
  getNumericAnswers,
  gradePracticeAnswer,
  withinTolerance,
} from "../core/grading/grading.service";

const mcqSnapshot = {
  options: [
    { id: "o1", isCorrect: false },
    { id: "o2", isCorrect: true },
    { id: "o3", isCorrect: false },
  ],
};

const msqSnapshot = {
  options: [
    { id: "o1", is_correct: true },
    { id: "o2", is_correct: false },
    { id: "o3", is_correct: true },
  ],
};

function nat(value: number, toleranceAbs = 0, toleranceRel = 0) {
  return {
    numeric_answers: [
      { numeric_value: value, tolerance_abs: toleranceAbs, tolerance_rel: toleranceRel },
    ],
  };
}

describe("withinTolerance", () => {
  it("accepts answers exactly on the absolute boundary despite binary rounding", () => {
    // |2.3 - 2.35| evaluates to 0.05000000000000027 in IEEE-754 doubles.
    expect(Math.abs(2.3 - 2.35) <= 0.05).toBe(false);
    expect(withinTolerance(2.3, 2.35, 0.05, 0)).toBe(true);
    expect(withinTolerance(2.4, 2.35, 0.05, 0)).toBe(true);
  });

  it("rejects answers meaningfully outside the window", () => {
    expect(withinTolerance(2.2999, 2.35, 0.05, 0)).toBe(false);
    expect(withinTolerance(2.4001, 2.35, 0.05, 0)).toBe(false);
  });

  it("supports relative tolerance and ignores it when the key is 0", () => {
    expect(withinTolerance(101, 100, 0, 0.01)).toBe(true);
    expect(withinTolerance(102, 100, 0, 0.01)).toBe(false);
    expect(withinTolerance(0.001, 0, 0, 0.5)).toBe(false);
  });

  it("treats exact matches as correct with zero tolerance", () => {
    expect(withinTolerance(0.1 + 0.2, 0.3, 0, 0)).toBe(true);
    expect(withinTolerance(7, 7, 0, 0)).toBe(true);
  });

  it("never accepts non-finite inputs", () => {
    expect(withinTolerance(Number.NaN, 1, 1, 0)).toBe(false);
    expect(withinTolerance(Number.POSITIVE_INFINITY, 1, 1, 0)).toBe(false);
    expect(withinTolerance(1, Number.NaN, 1, 0)).toBe(false);
  });
});

describe("snapshot helpers", () => {
  it("reads correct option ids in camelCase and snake_case", () => {
    expect(getCorrectOptionIds(mcqSnapshot)).toEqual(["o2"]);
    expect(getCorrectOptionIds(msqSnapshot)).toEqual(["o1", "o3"]);
    expect(getCorrectOptionIds({})).toEqual([]);
  });

  it("parses numeric answers, keeps precision 0 and drops non-finite keys", () => {
    const answers = getNumericAnswers({
      numericAnswers: [
        { numericValue: "4", toleranceAbs: "0", precision: 0 },
        { numericValue: "not-a-number" },
      ],
    });
    expect(answers).toEqual([
      { value: 4, toleranceAbs: 0, toleranceRel: 0, unit: undefined, precision: 0 },
    ]);
  });
});

describe("gradePracticeAnswer — MCQ", () => {
  it("awards full marks for the single correct option", () => {
    const result = gradePracticeAnswer({
      questionTypeCode: "mcq",
      studentAnswer: { selectedAnswers: ["o2"] },
      snapshot: mcqSnapshot,
      marks: 2,
      negativeMarks: 0.66,
    });
    expect(result).toMatchObject({ correct: true, marksAwarded: 2, negativeMarksApplied: 0 });
  });

  it("applies negative marks for a wrong option", () => {
    const result = gradePracticeAnswer({
      questionTypeCode: "mcq",
      studentAnswer: { selectedAnswers: ["o1"] },
      snapshot: mcqSnapshot,
      marks: 2,
      negativeMarks: 0.66,
    });
    // Signed net marks: wrong MCQ carries -negativeMarks in marksAwarded.
    expect(result).toMatchObject({
      correct: false,
      marksAwarded: -0.66,
      negativeMarksApplied: 0.66,
    });
  });

  it("scores unanswered as zero with no penalty", () => {
    const result = gradePracticeAnswer({
      questionTypeCode: "mcq",
      studentAnswer: { selectedAnswers: [] },
      snapshot: mcqSnapshot,
      marks: 2,
      negativeMarks: 0.66,
    });
    expect(result).toMatchObject({ correct: false, marksAwarded: 0, negativeMarksApplied: 0 });
  });
});

describe("gradePracticeAnswer — MSQ", () => {
  it("requires the exact set, in any order", () => {
    const result = gradePracticeAnswer({
      questionTypeCode: "msq",
      studentAnswer: { selectedAnswers: ["o3", "o1"] },
      snapshot: msqSnapshot,
      marks: 2,
    });
    expect(result).toMatchObject({ correct: true, marksAwarded: 2 });
  });

  it("ignores duplicate selections instead of rejecting a correct set", () => {
    const result = gradePracticeAnswer({
      questionTypeCode: "msq",
      studentAnswer: { selectedAnswers: ["o1", "o3", "o1"] },
      snapshot: msqSnapshot,
      marks: 2,
    });
    expect(result.correct).toBe(true);
  });

  it("cannot be gamed with duplicates of one correct option", () => {
    const result = gradePracticeAnswer({
      questionTypeCode: "msq",
      studentAnswer: { selectedAnswers: ["o1", "o1"] },
      snapshot: msqSnapshot,
      marks: 2,
    });
    expect(result.correct).toBe(false);
  });

  it("gives partial or superset answers zero and never a negative mark", () => {
    for (const selected of [["o1"], ["o1", "o2", "o3"]]) {
      const result = gradePracticeAnswer({
        questionTypeCode: "msq",
        studentAnswer: { selectedAnswers: selected },
        snapshot: msqSnapshot,
        marks: 2,
        negativeMarks: 0.66,
      });
      expect(result).toMatchObject({ correct: false, marksAwarded: 0, negativeMarksApplied: 0 });
    }
  });

  it("never marks anything correct when the key has no correct options", () => {
    const result = gradePracticeAnswer({
      questionTypeCode: "msq",
      studentAnswer: { selectedAnswers: ["o1"] },
      snapshot: { options: [{ id: "o1", isCorrect: false }] },
      marks: 2,
    });
    expect(result.correct).toBe(false);
  });
});

describe("gradePracticeAnswer — NAT", () => {
  it("accepts the published range boundaries", () => {
    // A "2.30 to 2.40" key is stored as 2.35 ± 0.05.
    for (const value of [2.3, 2.35, 2.4]) {
      const result = gradePracticeAnswer({
        questionTypeCode: "nat",
        studentAnswer: { numericAnswer: value },
        snapshot: nat(2.35, 0.05),
        marks: 1,
      });
      expect(result.correct, `value ${value}`).toBe(true);
    }
  });

  it("matches any of several accepted keys", () => {
    const result = gradePracticeAnswer({
      questionTypeCode: "nat",
      studentAnswer: { numericAnswer: 9 },
      snapshot: {
        numeric_answers: [
          { numeric_value: 3, tolerance_abs: 0 },
          { numeric_value: 9, tolerance_abs: 0 },
        ],
      },
      marks: 1,
    });
    expect(result.correct).toBe(true);
  });

  it("gives wrong answers zero, never negative, even if the snapshot has negative marks", () => {
    const result = gradePracticeAnswer({
      questionTypeCode: "nat",
      studentAnswer: { numericAnswer: 5 },
      snapshot: nat(4),
      marks: 2,
      negativeMarks: 0.66,
    });
    expect(result).toMatchObject({ correct: false, marksAwarded: 0, negativeMarksApplied: 0 });
  });

  it("treats a keyless NAT as unanswerable rather than correct", () => {
    const result = gradePracticeAnswer({
      questionTypeCode: "nat",
      studentAnswer: { numericAnswer: 0 },
      snapshot: { numeric_answers: [] },
      marks: 1,
    });
    expect(result.correct).toBe(false);
  });
});
