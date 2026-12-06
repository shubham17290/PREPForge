import fs from "node:fs";
import path from "node:path";

import { getQuestionPaperMetadata, type QuestionPaperMetadata } from "./questionPaperRegistry";

type QuestionType = "MCQ" | "MSQ" | "NAT" | "UNKNOWN";

type QuestionOption = {
  label: string;
  text: string;
};

type QuestionRecord = {
  questionNumber?: number;
  questionText?: string;
  questionType?: QuestionType;
  options?: QuestionOption[];
  rawText?: string;
};

type QuestionPaperJson = {
  exam?: string;
  paper?: string;
  year?: number;
  sourceFile?: string;
  extractionType?: string;
  totalQuestions?: number;
  questions?: QuestionRecord[];
};

type ValidationStatus = "PASS" | "REVIEW";

type ValidationIssue = {
  severity: "ERROR" | "WARNING";
  code: string;
  message: string;
};

type ValidationResult = {
  fileName: string;
  status: ValidationStatus;
  expectedQuestions: number | null;
  actualQuestions: number;
  questionRange: string | null;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
};

const QUESTIONS_DIRECTORY = path.resolve(process.cwd(), "data/raw/CS/question_papers/questions");

const REPORT_PATH = path.resolve(
  process.cwd(),
  "data/raw/CS/question_papers/json-validation-report.json",
);

function addIssue(
  list: ValidationIssue[],
  severity: ValidationIssue["severity"],
  code: string,
  message: string,
): void {
  list.push({
    severity,
    code,
    message,
  });
}

function isValidQuestionType(value: unknown): value is QuestionType {
  return value === "MCQ" || value === "MSQ" || value === "NAT" || value === "UNKNOWN";
}

function validateQuestion(
  question: QuestionRecord,
  index: number,
  errors: ValidationIssue[],
  warnings: ValidationIssue[],
): void {
  const questionLabel =
    question.questionNumber !== undefined ? `Q${question.questionNumber}` : `array index ${index}`;

  if (
    typeof question.questionNumber !== "number" ||
    !Number.isInteger(question.questionNumber) ||
    question.questionNumber <= 0
  ) {
    addIssue(
      errors,
      "ERROR",
      "INVALID_QUESTION_NUMBER",
      `${questionLabel} has an invalid questionNumber.`,
    );
  }

  if (question.rawText !== undefined && typeof question.rawText !== "string") {
    addIssue(errors, "ERROR", "INVALID_RAW_TEXT", `${questionLabel} has a non-string rawText.`);
  }

  if (question.questionText !== undefined && typeof question.questionText !== "string") {
    addIssue(
      errors,
      "ERROR",
      "INVALID_QUESTION_TEXT",
      `${questionLabel} has a non-string questionText.`,
    );
  }

  if (question.questionType !== undefined && !isValidQuestionType(question.questionType)) {
    addIssue(
      errors,
      "ERROR",
      "INVALID_QUESTION_TYPE",
      `${questionLabel} has an invalid questionType.`,
    );
  }

  if (question.options !== undefined && !Array.isArray(question.options)) {
    addIssue(
      errors,
      "ERROR",
      "INVALID_OPTIONS",
      `${questionLabel} has options that are not an array.`,
    );

    return;
  }

  const options = question.options ?? [];

  for (const option of options) {
    if (
      !option ||
      typeof option !== "object" ||
      typeof option.label !== "string" ||
      typeof option.text !== "string"
    ) {
      addIssue(
        errors,
        "ERROR",
        "INVALID_OPTION_OBJECT",
        `${questionLabel} contains an invalid option object.`,
      );
    }
  }

  const questionType = question.questionType;

  if (questionType === "MCQ" || questionType === "MSQ") {
    const labels = options.map((option) => option.label.toUpperCase());

    const expectedLabels = ["A", "B", "C", "D"];

    if (labels.length !== 4 || !expectedLabels.every((label, i) => labels[i] === label)) {
      addIssue(
        errors,
        "ERROR",
        `INVALID_${questionType}_OPTIONS`,
        `${questionLabel} is ${questionType} but does not contain exactly A, B, C, D options.`,
      );
    }
  }

  if (questionType === "NAT" && options.length > 0) {
    addIssue(
      warnings,
      "WARNING",
      "NAT_HAS_OPTIONS",
      `${questionLabel} is NAT but contains options.`,
    );
  }
}

function validateQuestionSequence(questions: QuestionRecord[], errors: ValidationIssue[]): void {
  const numbers = questions
    .map((question) => question.questionNumber)
    .filter((number): number is number => typeof number === "number" && Number.isInteger(number));

  const seen = new Set<number>();

  for (const number of numbers) {
    if (seen.has(number)) {
      addIssue(
        errors,
        "ERROR",
        "DUPLICATE_QUESTION_NUMBER",
        `Duplicate question number detected: Q${number}.`,
      );
    }

    seen.add(number);
  }

  const sortedNumbers = [...numbers].sort((a, b) => a - b);

  for (let i = 1; i < sortedNumbers.length; i += 1) {
    const previous = sortedNumbers[i - 1];
    const current = sortedNumbers[i];

    if (current !== previous + 1) {
      addIssue(
        errors,
        "ERROR",
        "QUESTION_SEQUENCE_GAP",
        `Question sequence gap detected between Q${previous} and Q${current}.`,
      );
    }
  }
}

function validateExpectedQuestionCount(
  fileName: string,
  actualQuestions: number,
  warnings: ValidationIssue[],
): number | null {
  const metadata: QuestionPaperMetadata | undefined = getQuestionPaperMetadata(fileName);

  if (!metadata) {
    addIssue(
      warnings,
      "WARNING",
      "MISSING_PAPER_METADATA",
      `No question-paper metadata found for ${fileName}.`,
    );

    return null;
  }

  if (actualQuestions !== metadata.expectedQuestions) {
    addIssue(
      warnings,
      "WARNING",
      "QUESTION_COUNT_MISMATCH",
      `Expected ${metadata.expectedQuestions} questions but found ${actualQuestions}.`,
    );
  }

  return metadata.expectedQuestions;
}

function getQuestionRange(questions: QuestionRecord[]): string | null {
  const numbers = questions
    .map((question) => question.questionNumber)
    .filter((number): number is number => typeof number === "number" && Number.isInteger(number));

  if (numbers.length === 0) {
    return null;
  }

  return `Q${Math.min(...numbers)}-Q${Math.max(...numbers)}`;
}

function validateFile(filePath: string): ValidationResult {
  const fileName = path.basename(filePath);

  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  let paperJson: QuestionPaperJson = {};
  let questions: QuestionRecord[] = [];

  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed: unknown = JSON.parse(raw);

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      addIssue(
        errors,
        "ERROR",
        "INVALID_JSON_STRUCTURE",
        "Root JSON value must be a question-paper object.",
      );
    } else {
      paperJson = parsed as QuestionPaperJson;

      if (!Array.isArray(paperJson.questions)) {
        addIssue(
          errors,
          "ERROR",
          "MISSING_QUESTIONS_ARRAY",
          "Question-paper JSON does not contain a valid questions array.",
        );
      } else {
        questions = paperJson.questions;
      }
    }
  } catch (error) {
    addIssue(
      errors,
      "ERROR",
      "JSON_READ_ERROR",
      `Unable to read or parse JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (paperJson.totalQuestions !== undefined && typeof paperJson.totalQuestions !== "number") {
    addIssue(errors, "ERROR", "INVALID_TOTAL_QUESTIONS", "totalQuestions must be a number.");
  }

  for (let i = 0; i < questions.length; i += 1) {
    validateQuestion(questions[i], i, errors, warnings);
  }

  validateQuestionSequence(questions, errors);

  const expectedQuestions = validateExpectedQuestionCount(fileName, questions.length, warnings);

  const status: ValidationStatus = errors.length > 0 || warnings.length > 0 ? "REVIEW" : "PASS";

  return {
    fileName,
    status,
    expectedQuestions,
    actualQuestions: questions.length,
    questionRange: getQuestionRange(questions),
    errors,
    warnings,
  };
}

function main(): void {
  if (!fs.existsSync(QUESTIONS_DIRECTORY)) {
    throw new Error(`Questions directory does not exist: ${QUESTIONS_DIRECTORY}`);
  }

  const files = fs
    .readdirSync(QUESTIONS_DIRECTORY)
    .filter((fileName) => fileName.endsWith(".json"))
    .sort();

  const results: ValidationResult[] = [];

  for (const fileName of files) {
    const filePath = path.join(QUESTIONS_DIRECTORY, fileName);

    results.push(validateFile(filePath));
  }

  fs.writeFileSync(REPORT_PATH, JSON.stringify(results, null, 2), "utf8");

  const passCount = results.filter((result) => result.status === "PASS").length;

  const reviewCount = results.filter((result) => result.status === "REVIEW").length;

  const errorCount = results.reduce((total, result) => total + result.errors.length, 0);

  const warningCount = results.reduce((total, result) => total + result.warnings.length, 0);

  console.log("");
  console.log("========================================");
  console.log("QUESTION JSON VALIDATION");
  console.log("========================================");
  console.log(`Files checked : ${results.length}`);
  console.log(`PASS          : ${passCount}`);
  console.log(`REVIEW        : ${reviewCount}`);
  console.log(`Errors        : ${errorCount}`);
  console.log(`Warnings      : ${warningCount}`);
  console.log("");
  console.log("PAPER SUMMARY");
  console.log("----------------------------------------");

  for (const result of results) {
    const expected = result.expectedQuestions === null ? "?" : String(result.expectedQuestions);

    console.log(
      `${result.status.padEnd(6)} ${result.fileName.padEnd(30)} ${String(
        result.actualQuestions,
      ).padStart(3)}/${expected.padEnd(3)} ${result.questionRange ?? "-"}`,
    );
  }

  console.log("");
  console.log(`Report written to: ${REPORT_PATH}`);
  console.log("");
}

main();
