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
  totalQuestions: number;
  papers: number;
  questions: CanonicalQuestion[];
};

type IssueRecord = {
  questionId: string;
  year: number;
  paper: string;
  questionNumber: number;
  issue: string;
  details: string;
};

const INPUT_FILE = path.resolve(
  process.cwd(),
  "data/raw/CS/question_papers/canonical/allQuestions.json",
);

const REPORT_FILE = path.resolve(
  process.cwd(),
  "data/raw/CS/question_papers/canonical/canonical-issue-audit.json",
);

const SHORT_TEXT_THRESHOLD = 30;
const LONG_TEXT_THRESHOLD = 1800;

const SUSPICIOUS_PATTERNS: Array<{
  name: string;
  pattern: RegExp;
}> = [
  {
    name: "replacement-character",
    pattern: /�/g,
  },
  {
    name: "repeated-punctuation",
    pattern: /[^\w\s]{4,}/g,
  },
  {
    name: "ocr-spacing",
    pattern: /\b[a-z]{2,}(?:[A-Z][a-z]+){2,}\b/g,
  },
  {
    name: "merged-words",
    pattern: /\b(?:followingoptions|correctanswer|nottraining|threecloudy|suchatrip)\b/gi,
  },
];

function addIssue(
  issues: IssueRecord[],
  question: CanonicalQuestion,
  issue: string,
  details: string,
): void {
  issues.push({
    questionId: question.questionId,
    year: question.year,
    paper: question.paper,
    questionNumber: question.questionNumber,
    issue,
    details,
  });
}

function auditQuestion(question: CanonicalQuestion, issues: IssueRecord[]): void {
  const text = question.questionText ?? "";
  const rawText = question.rawText ?? "";

  if (text.trim() === "") {
    addIssue(issues, question, "EMPTY_QUESTION_TEXT", "questionText is empty.");
  }

  if (rawText.trim() === "") {
    addIssue(issues, question, "EMPTY_RAW_TEXT", "rawText is empty.");
  }

  if (text.trim().length > 0 && text.trim().length < SHORT_TEXT_THRESHOLD) {
    addIssue(
      issues,
      question,
      "VERY_SHORT_TEXT",
      `questionText has only ${text.trim().length} characters.`,
    );
  }

  if (text.length > LONG_TEXT_THRESHOLD) {
    addIssue(issues, question, "VERY_LONG_TEXT", `questionText has ${text.length} characters.`);
  }

  if (question.options.length === 0) {
    addIssue(
      issues,
      question,
      "NO_OPTIONS",
      `Question type is ${question.questionType} and no options are present.`,
    );
  }

  if (question.questionType === "MCQ" || question.questionType === "MSQ") {
    const labels = question.options.map((option) => option.label.toUpperCase());

    const expected = ["A", "B", "C", "D"];

    if (labels.length !== 4 || labels.some((label, index) => label !== expected[index])) {
      addIssue(
        issues,
        question,
        "INVALID_OPTION_STRUCTURE",
        `Expected A-D options but found: ${labels.join(", ")}.`,
      );
    }
  }

  if (question.questionType === "NAT" && question.options.length > 0) {
    addIssue(issues, question, "NAT_WITH_OPTIONS", "NAT question contains options.");
  }

  for (const suspicious of SUSPICIOUS_PATTERNS) {
    const rawMatch = suspicious.pattern.test(rawText);

    suspicious.pattern.lastIndex = 0;

    if (rawMatch) {
      addIssue(issues, question, "SUSPICIOUS_OCR", `Pattern detected: ${suspicious.name}.`);
    }
  }
}

function buildIssueSummary(issues: IssueRecord[]): Record<string, number> {
  const summary: Record<string, number> = {};

  for (const issue of issues) {
    summary[issue.issue] = (summary[issue.issue] ?? 0) + 1;
  }

  return summary;
}

function buildPaperSummary(issues: IssueRecord[]): Record<string, Record<string, number>> {
  const summary: Record<string, Record<string, number>> = {};

  for (const issue of issues) {
    const paper = `${issue.year}-${issue.paper}`;

    if (!summary[paper]) {
      summary[paper] = {};
    }

    summary[paper][issue.issue] = (summary[paper][issue.issue] ?? 0) + 1;
  }

  return summary;
}

function main(): void {
  if (!fs.existsSync(INPUT_FILE)) {
    throw new Error(`Canonical dataset not found:\n${INPUT_FILE}`);
  }

  const dataset = JSON.parse(fs.readFileSync(INPUT_FILE, "utf8")) as CanonicalDataset;

  if (!Array.isArray(dataset.questions)) {
    throw new Error("Invalid canonical dataset: questions must be an array.");
  }

  const issues: IssueRecord[] = [];

  for (const question of dataset.questions) {
    auditQuestion(question, issues);
  }

  const issueSummary = buildIssueSummary(issues);
  const paperSummary = buildPaperSummary(issues);

  const report = {
    generatedAt: new Date().toISOString(),
    inputFile: INPUT_FILE,
    totalQuestions: dataset.questions.length,
    totalIssues: issues.length,
    issueSummary,
    paperSummary,
    issues,
  };

  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), "utf8");

  console.log("");
  console.log("========================================");
  console.log("CANONICAL ISSUE AUDIT");
  console.log("========================================");

  console.log(`Questions audited : ${dataset.questions.length}`);

  console.log(`Total issues      : ${issues.length}`);

  console.log("");

  console.log("ISSUE SUMMARY");
  console.log("----------------------------------------");

  for (const [issue, count] of Object.entries(issueSummary)) {
    console.log(`${issue.padEnd(30)} ${count}`);
  }

  console.log("");

  console.log("PAPER ISSUE SUMMARY");
  console.log("----------------------------------------");

  for (const [paper, paperIssues] of Object.entries(paperSummary)) {
    const total = Object.values(paperIssues).reduce((sum, count) => sum + count, 0);

    console.log(`${paper.padEnd(12)} ${total} issues`);
  }

  console.log("");

  console.log(`Report written to: ${REPORT_FILE}`);

  console.log("");
}

main();
