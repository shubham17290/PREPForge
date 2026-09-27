import fs from "node:fs";
import path from "node:path";

const QUESTIONS_DIRECTORY = path.resolve("data/raw/CS/question_papers/questions");

const REPORT_FILE = path.resolve("data/raw/CS/question_papers/json-validation-report.json");

const VALID_QUESTION_TYPES = new Set(["MCQ", "MSQ", "NAT", "UNKNOWN"]);

type Option = {
  label: string;
  text: string;
};

type Question = {
  questionNumber: number;
  questionType?: string;
  questionText?: string;
  options?: Option[];
  rawText: string;
};

type PaperJson = {
  year?: number;
  paper?: string;
  exam?: string;
  subject?: string;
  totalQuestions?: number;
  questions?: Question[];
};

type ValidationIssue = {
  questionNumber?: number;
  code: string;
  severity: "ERROR" | "WARNING" | "INFO";
  message: string;
};

type QuestionValidationResult = {
  questionNumber: number;
  status: "PASS" | "REVIEW";
  issues: ValidationIssue[];
};

type PaperValidationResult = {
  file: string;
  status: "PASS" | "REVIEW";
  totalQuestions: number;
  validQuestions: number;
  reviewQuestions: number;
  issuesCount: number;
  questionResults: QuestionValidationResult[];
  paperIssues: ValidationIssue[];
};

type ValidationReport = {
  generatedAt: string;
  directory: string;
  totalFiles: number;
  passedFiles: number;
  reviewFiles: number;
  papers: PaperValidationResult[];
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function hasPaperInstructionLeak(questionText: string): boolean {
  const text = normalizeWhitespace(questionText);

  const instructionPatterns = [
    /\bthis question paper contains\b/i,
    /\bcalculator is allowed\b/i,
    /\bcalculator is not allowed\b/i,
    /\brough work can be done\b/i,
    /\bunattempted questions\b/i,
    /\bnegative marking\b/i,
    /\bwrite your registration number\b/i,
    /\bquestion paper contains\b/i,
    /\bmore than one answer\b/i,
  ];

  return instructionPatterns.some((pattern) => pattern.test(text));
}

function getOptionLabels(options: Option[]): string[] {
  return options
    .map((option) => option?.label)
    .filter((label): label is string => isNonEmptyString(label))
    .map((label) => label.trim().toUpperCase());
}

function validateQuestion(question: unknown): QuestionValidationResult {
  const issues: ValidationIssue[] = [];

  if (!question || typeof question !== "object") {
    return {
      questionNumber: 0,
      status: "REVIEW",
      issues: [
        {
          code: "INVALID_QUESTION_OBJECT",
          severity: "ERROR",
          message: "Question is not a valid object.",
        },
      ],
    };
  }

  const currentQuestion = question as Partial<Question>;

  const questionNumber = isPositiveInteger(currentQuestion.questionNumber)
    ? currentQuestion.questionNumber
    : 0;

  /*
   * ------------------------------------------------------------
   * Mandatory extraction fields
   * ------------------------------------------------------------
   *
   * At the current ingestion stage, these are the fields that
   * must exist for every extracted question.
   */

  if (!isPositiveInteger(currentQuestion.questionNumber)) {
    issues.push({
      code: "INVALID_QUESTION_NUMBER",
      severity: "ERROR",
      message: "Question number is missing or invalid.",
    });
  }

  if (!isNonEmptyString(currentQuestion.rawText)) {
    issues.push({
      questionNumber,
      code: "EMPTY_RAW_TEXT",
      severity: "ERROR",
      message: "Raw text is empty.",
    });
  }

  /*
   * ------------------------------------------------------------
   * Optional structured fields
   * ------------------------------------------------------------
   *
   * Some existing JSON files currently contain only:
   *
   * questionNumber + rawText
   *
   * Therefore these fields are NOT mandatory at this stage.
   */

  const hasQuestionType = currentQuestion.questionType !== undefined;

  const hasQuestionText = currentQuestion.questionText !== undefined;

  const hasOptions = currentQuestion.options !== undefined;

  /*
   * ------------------------------------------------------------
   * questionType
   * ------------------------------------------------------------
   */

  if (hasQuestionType) {
    if (!isNonEmptyString(currentQuestion.questionType)) {
      issues.push({
        questionNumber,
        code: "INVALID_QUESTION_TYPE",
        severity: "ERROR",
        message: "Question type exists but is empty or invalid.",
      });
    } else if (!VALID_QUESTION_TYPES.has(currentQuestion.questionType.toUpperCase())) {
      issues.push({
        questionNumber,
        code: "INVALID_QUESTION_TYPE",
        severity: "ERROR",
        message: `Invalid question type: ${currentQuestion.questionType}`,
      });
    }
  }

  /*
   * ------------------------------------------------------------
   * questionText
   * ------------------------------------------------------------
   */

  if (hasQuestionText) {
    if (!isNonEmptyString(currentQuestion.questionText)) {
      issues.push({
        questionNumber,
        code: "EMPTY_QUESTION_TEXT",
        severity: "ERROR",
        message: "Question text exists but is empty.",
      });
    } else if (hasPaperInstructionLeak(currentQuestion.questionText)) {
      issues.push({
        questionNumber,
        code: "CONTENT_BOUNDARY",
        severity: "WARNING",
        message:
          "Question text appears to contain paper-level instructions before the actual question.",
      });
    }
  }

  /*
   * ------------------------------------------------------------
   * options
   * ------------------------------------------------------------
   */

  if (hasOptions && !Array.isArray(currentQuestion.options)) {
    issues.push({
      questionNumber,
      code: "INVALID_OPTIONS",
      severity: "ERROR",
      message: "Options field exists but is not an array.",
    });
  }

  const options = Array.isArray(currentQuestion.options) ? currentQuestion.options : [];

  /*
   * Validate individual option objects only when options
   * are actually present.
   */

  for (const option of options) {
    if (!option || typeof option !== "object") {
      issues.push({
        questionNumber,
        code: "INVALID_OPTION",
        severity: "ERROR",
        message: "An option is not a valid object.",
      });

      continue;
    }

    const currentOption = option as Partial<Option>;

    if (!isNonEmptyString(currentOption.label)) {
      issues.push({
        questionNumber,
        code: "INVALID_OPTION_LABEL",
        severity: "ERROR",
        message: "An option is missing its label.",
      });
    }

    if (!isNonEmptyString(currentOption.text)) {
      issues.push({
        questionNumber,
        code: "EMPTY_OPTION_TEXT",
        severity: "WARNING",
        message: "An option has empty text.",
      });
    }
  }

  /*
   * ------------------------------------------------------------
   * Structured question-type validation
   * ------------------------------------------------------------
   *
   * These checks run ONLY when questionType is explicitly
   * available.
   */

  const questionType = isNonEmptyString(currentQuestion.questionType)
    ? currentQuestion.questionType.toUpperCase()
    : null;

  if (questionType === "MCQ" || questionType === "MSQ") {
    if (!hasOptions) {
      issues.push({
        questionNumber,
        code: "MISSING_OPTIONS",
        severity: "WARNING",
        message: `${questionType} question has no structured options field.`,
      });
    } else if (options.length === 0) {
      issues.push({
        questionNumber,
        code: "OPTION_COUNT",
        severity: "WARNING",
        message: `${questionType} question has no extracted options.`,
      });
    } else if (options.length !== 4) {
      issues.push({
        questionNumber,
        code: "OPTION_COUNT",
        severity: "WARNING",
        message: `${questionType} question has ${options.length} extracted options; expected 4.`,
      });
    }
  }

  /*
   * NAT normally does not have options.
   *
   * Therefore no option-count validation is performed for NAT.
   */

  /*
   * UNKNOWN is allowed.
   *
   * We deliberately do not treat UNKNOWN as an error because
   * question-type detection may happen in a later enrichment step.
   */

  /*
   * ------------------------------------------------------------
   * Option labels
   * ------------------------------------------------------------
   */

  const optionLabels = getOptionLabels(options);

  const uniqueLabels = new Set(optionLabels);

  if (uniqueLabels.size !== optionLabels.length) {
    issues.push({
      questionNumber,
      code: "DUPLICATE_OPTION_LABEL",
      severity: "WARNING",
      message: "Duplicate option labels detected.",
    });
  }

  /*
   * If a structured MCQ/MSQ has exactly four options,
   * verify A/B/C/D structure.
   */

  if ((questionType === "MCQ" || questionType === "MSQ") && options.length === 4) {
    const expectedLabels = ["A", "B", "C", "D"];

    const missingLabels = expectedLabels.filter((label) => !uniqueLabels.has(label));

    if (missingLabels.length > 0) {
      issues.push({
        questionNumber,
        code: "OPTION_LABEL_STRUCTURE",
        severity: "WARNING",
        message: `Expected option labels A, B, C, D; missing: ${missingLabels.join(", ")}.`,
      });
    }
  }

  /*
   * ------------------------------------------------------------
   * Final question status
   * ------------------------------------------------------------
   *
   * INFO does not make a question REVIEW.
   * WARNING/ERROR does.
   */

  const hasErrorOrWarning = issues.some(
    (issue) => issue.severity === "ERROR" || issue.severity === "WARNING"
  );

  return {
    questionNumber,
    status: hasErrorOrWarning ? "REVIEW" : "PASS",
    issues,
  };
}

function validateQuestionSequence(
  questions: Question[],
  expectedTotal: number | null
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  const numbers = questions.map((question) => question.questionNumber).filter(isPositiveInteger);

  const seen = new Set<number>();
  const duplicates = new Set<number>();

  for (const number of numbers) {
    if (seen.has(number)) {
      duplicates.add(number);
    }

    seen.add(number);
  }

  /*
   * ------------------------------------------------------------
   * Duplicate questions
   * ------------------------------------------------------------
   */

  for (const number of [...duplicates].sort((a, b) => a - b)) {
    issues.push({
      questionNumber: number,
      code: "DUPLICATE_QUESTION",
      severity: "ERROR",
      message: `Question ${number} appears more than once.`,
    });
  }

  /*
   * ------------------------------------------------------------
   * Missing questions
   * ------------------------------------------------------------
   */

  const maximumExpected = expectedTotal ?? (numbers.length > 0 ? Math.max(...numbers) : 0);

  if (maximumExpected > 0) {
    for (let number = 1; number <= maximumExpected; number++) {
      if (!seen.has(number)) {
        issues.push({
          questionNumber: number,
          code: "MISSING_QUESTION",
          severity: "ERROR",
          message: `Question ${number} is missing.`,
        });
      }
    }
  }

  /*
   * ------------------------------------------------------------
   * Total question count
   * ------------------------------------------------------------
   */

  if (expectedTotal !== null && numbers.length !== expectedTotal) {
    issues.push({
      code: "QUESTION_SEQUENCE",
      severity: "ERROR",
      message: `Expected ${expectedTotal} questions but found ${numbers.length} question entries.`,
    });
  }

  return issues;
}

function validatePaper(fileName: string): PaperValidationResult {
  const filePath = path.join(QUESTIONS_DIRECTORY, fileName);

  const paperIssues: ValidationIssue[] = [];
  const questionResults: QuestionValidationResult[] = [];

  let parsed: PaperJson;

  /*
   * ------------------------------------------------------------
   * JSON parsing
   * ------------------------------------------------------------
   */

  try {
    const raw = fs.readFileSync(filePath, "utf8");

    parsed = JSON.parse(raw) as PaperJson;
  } catch (error) {
    return {
      file: fileName,
      status: "REVIEW",
      totalQuestions: 0,
      validQuestions: 0,
      reviewQuestions: 0,
      issuesCount: 1,
      questionResults: [],
      paperIssues: [
        {
          code: "INVALID_JSON",
          severity: "ERROR",
          message: error instanceof Error ? error.message : "Unable to parse JSON.",
        },
      ],
    };
  }

  /*
   * ------------------------------------------------------------
   * Questions array
   * ------------------------------------------------------------
   */

  if (!Array.isArray(parsed.questions)) {
    paperIssues.push({
      code: "MISSING_QUESTIONS_ARRAY",
      severity: "ERROR",
      message: "The JSON does not contain a valid questions array.",
    });

    return {
      file: fileName,
      status: "REVIEW",
      totalQuestions: 0,
      validQuestions: 0,
      reviewQuestions: 0,
      issuesCount: paperIssues.length,
      questionResults: [],
      paperIssues,
    };
  }

  const questions = parsed.questions;

  /*
   * ------------------------------------------------------------
   * Expected question count
   * ------------------------------------------------------------
   */

  if (parsed.totalQuestions !== undefined && !isPositiveInteger(parsed.totalQuestions)) {
    paperIssues.push({
      code: "INVALID_TOTAL_QUESTIONS",
      severity: "ERROR",
      message: "totalQuestions exists but is invalid.",
    });
  }

  const expectedTotal = isPositiveInteger(parsed.totalQuestions) ? parsed.totalQuestions : null;

  /*
   * ------------------------------------------------------------
   * Question sequence
   * ------------------------------------------------------------
   */

  paperIssues.push(...validateQuestionSequence(questions, expectedTotal));

  /*
   * ------------------------------------------------------------
   * Individual questions
   * ------------------------------------------------------------
   */

  for (const question of questions) {
    questionResults.push(validateQuestion(question));
  }

  const validQuestions = questionResults.filter((result) => result.status === "PASS").length;

  const reviewQuestions = questionResults.filter((result) => result.status === "REVIEW").length;

  const questionIssuesCount = questionResults.reduce(
    (count, result) => count + result.issues.length,
    0
  );

  const issuesCount = paperIssues.length + questionIssuesCount;

  return {
    file: fileName,
    status: issuesCount === 0 ? "PASS" : "REVIEW",
    totalQuestions: questions.length,
    validQuestions,
    reviewQuestions,
    issuesCount,
    questionResults,
    paperIssues,
  };
}

function getQuestionJsonFiles(): string[] {
  if (!fs.existsSync(QUESTIONS_DIRECTORY)) {
    throw new Error(`Questions directory does not exist: ${QUESTIONS_DIRECTORY}`);
  }

  return fs
    .readdirSync(QUESTIONS_DIRECTORY)
    .filter((fileName) => fileName.toLowerCase().endsWith(".json"))
    .filter((fileName) => !fileName.toLowerCase().includes("validation-report"))
    .sort();
}

function writeReport(report: ValidationReport): void {
  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), "utf8");
}

function printSummary(report: ValidationReport): void {
  console.log("");
  console.log("==============================================");
  console.log("       GATE QUESTION JSON VALIDATION");
  console.log("==============================================");
  console.log("");

  console.log(`Files checked : ${report.totalFiles}`);

  console.log(`PASS          : ${report.passedFiles}`);

  console.log(`REVIEW        : ${report.reviewFiles}`);

  console.log("");

  for (const paper of report.papers) {
    console.log(
      `${paper.file.padEnd(32)} ` +
        `${paper.status.padEnd(6)} ` +
        `questions=${String(paper.totalQuestions).padStart(3)} ` +
        `valid=${String(paper.validQuestions).padStart(3)} ` +
        `review=${String(paper.reviewQuestions).padStart(3)} ` +
        `issues=${String(paper.issuesCount).padStart(3)}`
    );
  }

  console.log("");

  console.log(`Report: ${REPORT_FILE}`);

  console.log("");
}

function main(): void {
  const files = getQuestionJsonFiles();

  const papers: PaperValidationResult[] = [];

  for (const fileName of files) {
    console.log(`Validating: ${fileName}`);

    const result = validatePaper(fileName);

    papers.push(result);
  }

  const passedFiles = papers.filter((paper) => paper.status === "PASS").length;

  const reviewFiles = papers.filter((paper) => paper.status === "REVIEW").length;

  const report: ValidationReport = {
    generatedAt: new Date().toISOString(),

    directory: QUESTIONS_DIRECTORY,

    totalFiles: papers.length,

    passedFiles,

    reviewFiles,

    papers,
  };

  writeReport(report);

  printSummary(report);
}

main();
