// PHASE 12G-T14 — Grading Service
// Grades practice answers using frozen QuestionVersion snapshots.
// Never uses live Question/QuestionOption data — only frozen published versions.
//
// OD-03 (DECIDED 2026-11-25, Backlog Item 1): MSQ is all-or-nothing exact-set
// match with NO negative marking; NAT is within-tolerance with NO negative
// marking; unanswered is 0, never negative. Only MCQ carries negative marks
// (GATE official policy, OD-01). The write path (content.service.ts) rejects
// negative_marks != 0 for MSQ/NAT; this grader also forces 0 here so a stale
// snapshot with a nonzero value can never penalise an MSQ/NAT answer.

export interface GradingInput {
  questionTypeCode: string;
  studentAnswer: {
    selectedAnswers?: string[];
    numericAnswer?: number | null;
  };
  snapshot: Record<string, unknown>;
  marks: number;
  negativeMarks?: number | null;
}

export interface GradingResult {
  correct: boolean;
  marksAwarded: number;
  negativeMarksApplied: number;
  details: Record<string, unknown>;
}

function getSnapshotValue<T>(snapshot: Record<string, unknown>, key: string): T | undefined {
  return snapshot[key] as T | undefined;
}

function getCorrectOptionIds(snapshot: Record<string, unknown>): string[] {
  const options = getSnapshotValue<Record<string, unknown>[]>(snapshot, "options");
  if (!options) return [];
  return options
    .filter((opt) => opt.isCorrect === true || (opt as Record<string, unknown>).is_correct === true)
    .map((opt) => String(opt.id));
}

function getNumericAnswers(snapshot: Record<string, unknown>): Array<{
  value: number;
  toleranceAbs: number;
  toleranceRel: number;
  unit?: string;
  precision?: number;
}> {
  const numericAnswers =
    getSnapshotValue<Record<string, unknown>[]>(snapshot, "numericAnswers") ??
    getSnapshotValue<Record<string, unknown>[]>(snapshot, "numeric_answers");
  if (!numericAnswers) return [];
  return numericAnswers.map((na) => ({
    value: Number((na.numericValue ?? (na as Record<string, unknown>).numeric_value) as unknown),
    toleranceAbs: Number((na.toleranceAbs ?? (na as Record<string, unknown>).tolerance_abs ?? 0) as unknown),
    toleranceRel: Number((na.toleranceRel ?? (na as Record<string, unknown>).tolerance_rel ?? 0) as unknown),
    unit: na.unit ? String(na.unit) : undefined,
    precision: na.precision ? Number(na.precision) : undefined,
  }));
}

export function roundMarks(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function gradePracticeAnswer(input: GradingInput): GradingResult {
  const { questionTypeCode, studentAnswer, snapshot, marks } = input;
  const fullMarks = roundMarks(Number(marks));

  // GATE OD-01: MCQ penalty defaults to 1/3 of question marks when unset (null).
  const negativeMarksValue = roundMarks(
    input.negativeMarks !== undefined && input.negativeMarks !== null
      ? Math.max(0, Number(input.negativeMarks))
      : fullMarks / 3,
  );

  // Determine question type from code
  const isMCQ = questionTypeCode === "mcq";
  const isMSQ = questionTypeCode === "msq";
  const isNAT = questionTypeCode === "nat";

  // Unanswered check
  const isUnanswered = (!studentAnswer.selectedAnswers || studentAnswer.selectedAnswers.length === 0) &&
    (studentAnswer.numericAnswer === undefined || studentAnswer.numericAnswer === null);

  if (isUnanswered) {
    return {
      correct: false,
      marksAwarded: 0,
      negativeMarksApplied: 0,
      details: { reason: "unanswered" },
    };
  }

  // MCQ Grading: exactly one correct option
  if (isMCQ) {
    const correctOptionIds = getCorrectOptionIds(snapshot);
    const studentSelected = studentAnswer.selectedAnswers || [];

    const isCorrect = studentSelected.length === 1 &&
      correctOptionIds.length === 1 &&
      studentSelected[0] === correctOptionIds[0];

    // Net marks are persisted on Attempt.marks: wrong MCQ = -penalty (3 dp).
    const marksAwarded = isCorrect ? fullMarks : -negativeMarksValue;
    const negativeMarksApplied = isCorrect ? 0 : negativeMarksValue;

    return {
      correct: isCorrect,
      marksAwarded,
      negativeMarksApplied,
      details: {
        correctOptionIds,
        studentSelected,
      },
    };
  }

  // MSQ Grading: exact set match (all-or-nothing)
  if (isMSQ) {
    const correctOptionIds = getCorrectOptionIds(snapshot);
    const studentSelected = studentAnswer.selectedAnswers || [];

    // Exact set equality (duplicate selections never match)
    const isCorrect = new Set(studentSelected).size === studentSelected.length &&
      correctOptionIds.length === studentSelected.length &&
      correctOptionIds.every((id) => studentSelected.includes(id));

    const marksAwarded = isCorrect ? fullMarks : 0;
    // OD-03 (decided): GATE awards no negative marks for MSQ — wrong answers
    // score 0 regardless of the snapshot's negative_marks value.
    const negativeMarksApplied = 0;

    return {
      correct: isCorrect,
      marksAwarded,
      negativeMarksApplied,
      details: {
        correctOptionIds,
        studentSelected,
      },
    };
  }

  // NAT Grading: numeric tolerance
  if (isNAT) {
    const numericAnswers = getNumericAnswers(snapshot);
    const studentValue = studentAnswer.numericAnswer;

    if (studentValue === undefined || studentValue === null) {
      return {
        correct: false,
        marksAwarded: 0,
        negativeMarksApplied: 0,
        details: { reason: "no_numeric_answer" },
      };
    }

    let isCorrect = false;

    for (const na of numericAnswers) {
      const absDiff = Math.abs(studentValue - na.value);
      const withinAbs = absDiff <= na.toleranceAbs;
      const withinRel = na.value !== 0 && absDiff <= Math.abs(na.value * na.toleranceRel);

      if (withinAbs || withinRel) {
        isCorrect = true;
        break;
      }
    }

    const marksAwarded = isCorrect ? fullMarks : 0;
    // OD-03 (decided): GATE awards no negative marks for NAT — wrong answers
    // score 0 regardless of the snapshot's negative_marks value.
    const negativeMarksApplied = 0;

    return {
      correct: isCorrect,
      marksAwarded,
      negativeMarksApplied,
      details: {
        studentValue,
        expectedValues: numericAnswers.map((na) => na.value),
        tolerances: numericAnswers.map((na) => ({
          absolute: na.toleranceAbs,
          relative: na.toleranceRel,
        })),
      },
    };
  }

  // Unknown question type
  return {
    correct: false,
    marksAwarded: 0,
    negativeMarksApplied: 0,
    details: { reason: "unknown_question_type" },
  };
}