import fs from "node:fs";
import path from "node:path";

type QuestionType = "MCQ" | "MSQ" | "NAT" | "UNKNOWN";

type QuestionOption = {
  label: string;
  text: string;
};

type CanonicalQuestion = {
  questionId: string;
  exam: string;
  year: number;
  paper: string;
  questionNumber: number;
  questionType: QuestionType;
  questionText: string | null;
  options: QuestionOption[];
  rawText: string;
  sourceFile: string | null;
  extractionType: string | null;
};

type CanonicalDataset = {
  datasetVersion: string;
  generatedAt: string;
  totalQuestions: number;
  papers: number;
  questions: CanonicalQuestion[];
};

type IssueSeverity = "ERROR" | "WARNING";

type ValidationIssue = {
  severity: IssueSeverity;
  code: string;
  message: string;
};

const INPUT_FILE = path.resolve(
  process.cwd(),
  "data/raw/CS/question_papers/canonical/allQuestions.json",
);

const REPORT_FILE = path.resolve(
  process.cwd(),
  "data/raw/CS/question_papers/canonical/canonical-validation-report.json",
);

function addIssue(
  issues: ValidationIssue[],
  severity: IssueSeverity,
  code: string,
  message: string,
): void {
  issues.push({
    severity,
    code,
    message,
  });
}

function isValidQuestionType(value: unknown): value is QuestionType {
  return value === "MCQ" || value === "MSQ" || value === "NAT" || value === "UNKNOWN";
}

function validateQuestion(
  question: CanonicalQuestion,
  index: number,
  errors: ValidationIssue[],
  warnings: ValidationIssue[],
): void {
  const label = `Question index ${index}`;

  if (typeof question.questionId !== "string" || question.questionId.trim() === "") {
    addIssue(errors, "ERROR", "INVALID_QUESTION_ID", `${label} has an invalid questionId.`);
  }

  if (typeof question.year !== "number" || !Number.isInteger(question.year)) {
    addIssue(errors, "ERROR", "INVALID_YEAR", `${label} has an invalid year.`);
  }

  if (typeof question.paper !== "string" || question.paper.trim() === "") {
    addIssue(errors, "ERROR", "INVALID_PAPER", `${label} has an invalid paper.`);
  }

  if (
    typeof question.questionNumber !== "number" ||
    !Number.isInteger(question.questionNumber) ||
    question.questionNumber <= 0
  ) {
    addIssue(errors, "ERROR", "INVALID_QUESTION_NUMBER", `${label} has an invalid questionNumber.`);
  }

  if (!isValidQuestionType(question.questionType)) {
    addIssue(errors, "ERROR", "INVALID_QUESTION_TYPE", `${label} has an invalid questionType.`);
  }

  if (typeof question.rawText !== "string") {
    addIssue(errors, "ERROR", "INVALID_RAW_TEXT", `${label} has an invalid rawText.`);
  }

  if (question.questionText !== null && typeof question.questionText !== "string") {
    addIssue(errors, "ERROR", "INVALID_QUESTION_TEXT", `${label} has an invalid questionText.`);
  }

  if (!Array.isArray(question.options)) {
    addIssue(errors, "ERROR", "INVALID_OPTIONS", `${label} has options that are not an array.`);
  }

  if (question.questionType === "MCQ" || question.questionType === "MSQ") {
    const labels = question.options.map((option) =>
      typeof option?.label === "string" ? option.label.toUpperCase() : "",
    );

    const expected = ["A", "B", "C", "D"];

    if (
      labels.length !== 4 ||
      !expected.every((label, optionIndex) => labels[optionIndex] === label)
    ) {
      addIssue(
        warnings,
        "WARNING",
        "OPTION_STRUCTURE",
        `${question.questionId} is ${question.questionType} but does not have clean A-D options.`,
      );
    }
  }

  if (question.questionType === "NAT" && question.options.length > 0) {
    addIssue(
      warnings,
      "WARNING",
      "NAT_HAS_OPTIONS",
      `${question.questionId} is NAT but contains options.`,
    );
  }
}

function validateQuestionIds(questions: CanonicalQuestion[], errors: ValidationIssue[]): void {
  const seen = new Set<string>();

  for (const question of questions) {
    if (seen.has(question.questionId)) {
      addIssue(
        errors,
        "ERROR",
        "DUPLICATE_QUESTION_ID",
        `Duplicate questionId: ${question.questionId}`,
      );
    }

    seen.add(question.questionId);
  }
}

function validateQuestionGroups(questions: CanonicalQuestion[], errors: ValidationIssue[]): void {
  const groups = new Map<string, number[]>();

  for (const question of questions) {
    const key = `${question.year}-${question.paper}`;

    if (!groups.has(key)) {
      groups.set(key, []);
    }

    groups.get(key)!.push(question.questionNumber);
  }

  for (const [group, numbers] of groups) {
    const seen = new Set<number>();

    for (const number of numbers) {
      if (seen.has(number)) {
        addIssue(
          errors,
          "ERROR",
          "DUPLICATE_QUESTION_NUMBER_IN_PAPER",
          `Duplicate Q${number} detected in ${group}.`,
        );
      }

      seen.add(number);
    }
  }
}

function buildTypeDistribution(questions: CanonicalQuestion[]): Record<QuestionType, number> {
  const distribution: Record<QuestionType, number> = {
    MCQ: 0,
    MSQ: 0,
    NAT: 0,
    UNKNOWN: 0,
  };

  for (const question of questions) {
    distribution[question.questionType] += 1;
  }

  return distribution;
}

function buildPaperDistribution(questions: CanonicalQuestion[]): Record<string, number> {
  const distribution: Record<string, number> = {};

  for (const question of questions) {
    const key = `${question.year}-${question.paper}`;

    distribution[key] = (distribution[key] ?? 0) + 1;
  }

  return distribution;
}

function main(): void {
  if (!fs.existsSync(INPUT_FILE)) {
    throw new Error(`Canonical dataset not found:\n${INPUT_FILE}`);
  }

  const raw = fs.readFileSync(INPUT_FILE, "utf8");

  const dataset = JSON.parse(raw) as CanonicalDataset;

  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  if (!Array.isArray(dataset.questions)) {
    throw new Error("Canonical dataset does not contain a valid questions array.");
  }

  if (dataset.totalQuestions !== dataset.questions.length) {
    addIssue(
      errors,
      "ERROR",
      "TOTAL_QUESTION_MISMATCH",
      `Dataset says ${dataset.totalQuestions} questions but contains ${dataset.questions.length}.`,
    );
  }

  for (let index = 0; index < dataset.questions.length; index += 1) {
    validateQuestion(dataset.questions[index], index, errors, warnings);
  }

  validateQuestionIds(dataset.questions, errors);

  validateQuestionGroups(dataset.questions, errors);

  const typeDistribution = buildTypeDistribution(dataset.questions);

  const paperDistribution = buildPaperDistribution(dataset.questions);

  const report = {
    generatedAt: new Date().toISOString(),
    inputFile: INPUT_FILE,
    totalQuestions: dataset.questions.length,
    papers: dataset.papers,
    status: errors.length > 0 ? "REVIEW" : warnings.length > 0 ? "REVIEW" : "PASS",
    errors,
    warnings,
    typeDistribution,
    paperDistribution,
  };

  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), "utf8");

  console.log("");
  console.log("========================================");
  console.log("CANONICAL DATASET VALIDATION");
  console.log("========================================");
  console.log(`Questions : ${dataset.questions.length}`);
  console.log(`Papers    : ${dataset.papers}`);
  console.log(`Status    : ${report.status}`);
  console.log(`Errors    : ${errors.length}`);
  console.log(`Warnings  : ${warnings.length}`);

  console.log("");
  console.log("QUESTION TYPE DISTRIBUTION");
  console.log("----------------------------------------");
  console.log(`MCQ      : ${typeDistribution.MCQ}`);
  console.log(`MSQ      : ${typeDistribution.MSQ}`);
  console.log(`NAT      : ${typeDistribution.NAT}`);
  console.log(`UNKNOWN  : ${typeDistribution.UNKNOWN}`);

  console.log("");
  console.log("PAPER DISTRIBUTION");
  console.log("----------------------------------------");

  for (const [paper, count] of Object.entries(paperDistribution)) {
    console.log(`${paper.padEnd(12)} ${count}`);
  }

  console.log("");
  console.log(`Report written to: ${REPORT_FILE}`);
  console.log("");
}

main();
