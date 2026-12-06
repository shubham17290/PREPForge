import fs from "node:fs";
import path from "node:path";

const INPUT_DIRECTORY = path.resolve("data/raw/CS/question_papers/normalized");

const REPORT_FILE = path.resolve("data/raw/CS/question_papers/normalized-validation-report.json");

const MIN_QUESTION_NUMBER = 1;
const MAX_QUESTION_NUMBER = 200;

type Option = {
  label: string;
  text: string;
};

type Question = {
  questionNumber: number;
  questionType: string;
  questionText: string;
  options: Option[];
  rawText: string;
};

type Paper = {
  sourceFile: string;
  year?: number;
  paper?: string;
  exam?: string;
  subject?: string;
  totalQuestions?: number;
  questions: Question[];
};

type IssueSeverity = "WARNING" | "ERROR";

type QuestionIssue = {
  questionNumber: number;
  code: string;
  severity: IssueSeverity;
  message: string;
};

type PaperResult = {
  sourceFile: string;
  status: "PASS" | "REVIEW";
  totalQuestions: number;
  questionIssues: number;
  warnings: number;
  errors: number;
  issues: QuestionIssue[];
  missingQuestionNumbers: number[];
  duplicateQuestionNumbers: number[];
  optionDistribution: Record<string, number>;
};

type ValidationReport = {
  generatedAt: string;
  inputDirectory: string;
  papersChecked: number;
  pass: number;
  review: number;
  papers: PaperResult[];
};

function isValidQuestionNumber(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_QUESTION_NUMBER &&
    value <= MAX_QUESTION_NUMBER
  );
}

function cleanForInspection(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function hasSuspiciousCharacters(value: string): boolean {
  /*
   * These are common OCR/encoding artifacts seen in the
   * extracted GATE PDFs.
   *
   * This check ONLY reports them.
   * It never changes the text.
   */

  const suspiciousPatterns = [/�/, /Â/, /Ã/, /ð/, /Î/, /Ð/, /þ/, /¤/, /�/];

  return suspiciousPatterns.some((pattern) => pattern.test(value));
}

function isLikelyImageOnlyQuestion(question: Question): boolean {
  const text = cleanForInspection(question.questionText);

  /*
   * A very short question text with options can be
   * legitimate for figure/diagram questions.
   *
   * Therefore this is only a warning.
   */

  return text.length < 15 && question.options.length > 0;
}

function validateOptions(question: Question): QuestionIssue[] {
  const issues: QuestionIssue[] = [];

  const options = Array.isArray(question.options) ? question.options : [];

  if (options.length === 0) {
    return issues;
  }

  const labels = options.map((option) =>
    String(option.label ?? "")
      .trim()
      .toUpperCase(),
  );

  const expectedLabels = ["A", "B", "C", "D"];

  const hasValidSequence = labels.every((label, index) => label === expectedLabels[index]);

  if (!hasValidSequence) {
    issues.push({
      questionNumber: question.questionNumber,
      code: "OPTION_SEQUENCE",
      severity: "WARNING",
      message: `Option labels are not a clean A-B-C-D sequence: ${labels.join(", ")}`,
    });
  }

  for (const option of options) {
    const label = String(option.label ?? "")
      .trim()
      .toUpperCase();

    const text = typeof option.text === "string" ? option.text.trim() : "";

    if (!label) {
      issues.push({
        questionNumber: question.questionNumber,
        code: "EMPTY_OPTION_LABEL",
        severity: "ERROR",
        message: "An option has an empty label.",
      });
    }

    if (!text) {
      issues.push({
        questionNumber: question.questionNumber,
        code: "EMPTY_OPTION_TEXT",
        severity: "WARNING",
        message: `Option ${label || "?"} has empty text.`,
      });
    }
  }

  return issues;
}

function validateQuestion(question: Question): QuestionIssue[] {
  const issues: QuestionIssue[] = [];

  if (!isValidQuestionNumber(question.questionNumber)) {
    issues.push({
      questionNumber: Number(question.questionNumber) || 0,
      code: "INVALID_QUESTION_NUMBER",
      severity: "ERROR",
      message: "Question number is invalid.",
    });

    return issues;
  }

  const questionText =
    typeof question.questionText === "string" ? question.questionText.trim() : "";

  const rawText = typeof question.rawText === "string" ? question.rawText.trim() : "";

  if (!questionText) {
    issues.push({
      questionNumber: question.questionNumber,
      code: "EMPTY_QUESTION_TEXT",
      severity: "ERROR",
      message: "Normalized question text is empty.",
    });
  }

  if (!rawText) {
    issues.push({
      questionNumber: question.questionNumber,
      code: "EMPTY_RAW_TEXT",
      severity: "ERROR",
      message: "Original rawText is empty.",
    });
  }

  if (question.questionType !== "UNKNOWN") {
    issues.push({
      questionNumber: question.questionNumber,
      code: "UNEXPECTED_QUESTION_TYPE",
      severity: "WARNING",
      message: `Current normalization stage expects UNKNOWN, found "${question.questionType}".`,
    });
  }

  if (hasSuspiciousCharacters(questionText) || hasSuspiciousCharacters(rawText)) {
    issues.push({
      questionNumber: question.questionNumber,
      code: "OCR_CONTENT_SUSPECT",
      severity: "WARNING",
      message: "Question contains characters commonly associated with OCR/encoding corruption.",
    });
  }

  if (isLikelyImageOnlyQuestion(question)) {
    issues.push({
      questionNumber: question.questionNumber,
      code: "SHORT_QUESTION_TEXT",
      severity: "WARNING",
      message: "Question text is unusually short; it may depend on an image/figure.",
    });
  }

  issues.push(...validateOptions(question));

  return issues;
}

function detectMissingNumbers(questions: Question[]): number[] {
  const numbers = questions
    .map((question) => question.questionNumber)
    .filter(isValidQuestionNumber);

  if (numbers.length === 0) {
    return [];
  }

  const unique = [...new Set(numbers)];

  const min = Math.min(...unique);

  const max = Math.max(...unique);

  const missing: number[] = [];

  for (let number = min; number <= max; number++) {
    if (!unique.includes(number)) {
      missing.push(number);
    }
  }

  return missing;
}

function detectDuplicates(questions: Question[]): number[] {
  const counts = new Map<number, number>();

  for (const question of questions) {
    if (!isValidQuestionNumber(question.questionNumber)) {
      continue;
    }

    counts.set(question.questionNumber, (counts.get(question.questionNumber) ?? 0) + 1);
  }

  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([number]) => number)
    .sort((a, b) => a - b);
}

function getOptionDistribution(questions: Question[]): Record<string, number> {
  const distribution: Record<string, number> = {};

  for (const question of questions) {
    const count = Array.isArray(question.options) ? question.options.length : 0;

    const key = String(count);

    distribution[key] = (distribution[key] ?? 0) + 1;
  }

  return distribution;
}

function validatePaper(fileName: string): PaperResult | null {
  const filePath = path.join(INPUT_DIRECTORY, fileName);

  let paper: Paper;

  try {
    paper = JSON.parse(fs.readFileSync(filePath, "utf8")) as Paper;
  } catch (error) {
    console.error(`FAILED TO READ: ${fileName}`);

    console.error(error instanceof Error ? error.message : error);

    return null;
  }

  if (!Array.isArray(paper.questions)) {
    return {
      sourceFile: fileName,
      status: "REVIEW",
      totalQuestions: 0,
      questionIssues: 1,
      warnings: 0,
      errors: 1,
      issues: [
        {
          questionNumber: 0,
          code: "MISSING_QUESTIONS_ARRAY",
          severity: "ERROR",
          message: "Paper does not contain a questions array.",
        },
      ],
      missingQuestionNumbers: [],
      duplicateQuestionNumbers: [],
      optionDistribution: {},
    };
  }

  const issues: QuestionIssue[] = [];

  for (const question of paper.questions) {
    issues.push(...validateQuestion(question));
  }

  const missing = detectMissingNumbers(paper.questions);

  const duplicates = detectDuplicates(paper.questions);

  if (duplicates.length > 0) {
    for (const number of duplicates) {
      issues.push({
        questionNumber: number,
        code: "DUPLICATE_QUESTION_NUMBER",
        severity: "ERROR",
        message: `Question number ${number} appears more than once.`,
      });
    }
  }

  /*
   * Missing numbers are warnings here.
   *
   * We deliberately do not assume that the extracted
   * paper is complete because expectedQuestionCount may
   * not yet be available for every source.
   */

  if (missing.length > 0) {
    issues.push({
      questionNumber: 0,
      code: "MISSING_QUESTION_NUMBERS",
      severity: "WARNING",
      message: `Missing numbers between detected boundaries: ${missing.join(", ")}`,
    });
  }

  const errors = issues.filter((issue) => issue.severity === "ERROR").length;

  const warnings = issues.filter((issue) => issue.severity === "WARNING").length;

  return {
    sourceFile: fileName,
    status: errors > 0 || warnings > 0 ? "REVIEW" : "PASS",
    totalQuestions: paper.questions.length,
    questionIssues: issues.length,
    warnings,
    errors,
    issues,
    missingQuestionNumbers: missing,
    duplicateQuestionNumbers: duplicates,
    optionDistribution: getOptionDistribution(paper.questions),
  };
}

function getInputFiles(): string[] {
  if (!fs.existsSync(INPUT_DIRECTORY)) {
    throw new Error(`Input directory does not exist: ${INPUT_DIRECTORY}`);
  }

  return fs
    .readdirSync(INPUT_DIRECTORY)
    .filter((fileName) => fileName.toLowerCase().endsWith(".json"))
    .sort();
}

function main(): void {
  console.log("");
  console.log("==============================================");
  console.log("     NORMALIZED QUESTION VALIDATION");
  console.log("==============================================");
  console.log("");

  const files = getInputFiles();

  const results: PaperResult[] = [];

  for (const fileName of files) {
    const result = validatePaper(fileName);

    if (!result) {
      continue;
    }

    results.push(result);

    console.log(
      `${result.sourceFile.padEnd(32)} ` +
        `${result.status.padEnd(6)} ` +
        `questions=${String(result.totalQuestions).padStart(3)} ` +
        `issues=${String(result.questionIssues).padStart(3)} ` +
        `warnings=${String(result.warnings).padStart(3)} ` +
        `errors=${String(result.errors).padStart(2)}`,
    );
  }

  const pass = results.filter((result) => result.status === "PASS").length;

  const review = results.filter((result) => result.status === "REVIEW").length;

  const report: ValidationReport = {
    generatedAt: new Date().toISOString(),

    inputDirectory: INPUT_DIRECTORY,

    papersChecked: results.length,

    pass,

    review,

    papers: results,
  };

  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), "utf8");

  console.log("");
  console.log("==============================================");
  console.log(`Files checked : ${results.length}`);
  console.log(`PASS          : ${pass}`);
  console.log(`REVIEW        : ${review}`);
  console.log(`Report        : ${REPORT_FILE}`);
  console.log("==============================================");
  console.log("");
}

main();
