import fs from "node:fs";
import path from "node:path";

const EXTRACTION_DIRECTORY = path.resolve("data/raw/CS/question_papers/extracted_text");

const REPORT_FILE = path.resolve("data/raw/CS/question_papers/extraction-audit.json");

const MIN_TOTAL_CHARACTERS = 5000;
const MIN_QUESTION_MARKERS = 10;

const MIN_QUESTION_NUMBER = 1;
const MAX_QUESTION_NUMBER = 200;

type ExtractionType = "TEXT" | "OCR";

interface QuestionBoundary {
  number: number;
  page: number;
  line: number;
  index: number;
  text: string;
}

interface AuditResult {
  file: string;
  type: ExtractionType;
  status: "PASS" | "REVIEW" | "CRITICAL";

  characters: number;
  alphabeticCharacters: number;

  pages: number;

  questionBoundaries: number;
  detectedQuestions: number[];
  missingQuestions: number[];
  duplicateQuestions: number[];

  reasons: string[];

  questionSamples: {
    number: number;
    page: number;
    line: number;
    text: string;
  }[];
}

/* =========================================================
   FILE HELPERS
========================================================= */

function getExtractionType(fileName: string): ExtractionType {
  return fileName.endsWith("_ocr.txt") ? "OCR" : "TEXT";
}

function normalizeLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function countAlphabeticCharacters(text: string): number {
  return (text.match(/[A-Za-z]/g) ?? []).length;
}

/* =========================================================
   PAGE DETECTION
========================================================= */

/**
 * Page markers are inserted by the extraction pipeline like:
 *
 * ==================== PAGE 1 ====================
 *
 * We do NOT split using a lookahead anymore.
 *
 * Instead, we explicitly locate page markers and use their
 * positions to determine the actual page number.
 */

const PAGE_MARKER_REGEX = /^\s*=+\s*PAGE\s+(\d+)\s*=+\s*$/i;

function detectPageNumber(line: string): number | null {
  const match = line.match(PAGE_MARKER_REGEX);

  if (!match) {
    return null;
  }

  return Number(match[1]);
}

/**
 * Count actual page markers.
 *
 * This avoids treating arbitrary chunks of text as pages.
 */
function countPages(lines: string[]): number {
  const detectedPages = new Set<number>();

  for (const line of lines) {
    const pageNumber = detectPageNumber(line);

    if (pageNumber !== null) {
      detectedPages.add(pageNumber);
    }
  }

  if (detectedPages.size > 0) {
    return detectedPages.size;
  }

  // If page markers do not exist, treat the extraction
  // as a single logical text document.
  return 1;
}

/* =========================================================
   QUESTION DETECTION
========================================================= */

/**
 * Generic question marker.
 *
 * Supported:
 *
 * Q1
 * Q.1
 * Q 1
 * Q. 1
 * Q1.
 * Q.1:
 * Q1)
 *
 * IMPORTANT:
 * This only finds candidates.
 * It does NOT decide whether the candidate is a real
 * question.
 */
const QUESTION_MARKER_REGEX = /\bQ\s*\.?\s*(\d{1,3})(?:\s*[\.\):\-])?(?=\s+)/gi;

/**
 * Some papers use "Question 1".
 */
const QUESTION_WORD_REGEX = /\bQuestion\s+(\d{1,3})(?:\s*[\.\):\-])?(?=\s+)/gi;

/**
 * Section/instruction headings such as:
 *
 * Q.1 – Q.5 Carry ONE mark each
 * Q.6 – Q.10 Carry TWO marks each
 * Q.36 – Q.65 Carry TWO marks each
 *
 * These are NOT questions.
 */
const QUESTION_RANGE_REGEX = /\bQ\s*\.?\s*\d{1,3}\s*[–—-]\s*Q\s*\.?\s*\d{1,3}\s+Carry\b/i;

/**
 * Modern GATE instruction heading:
 *
 * Q.1 Multiple Choice Question (MCQ), carry ONE mark each
 * Q.10 Multiple Choice Question (MCQ), carry TWO marks each
 *
 * These are also NOT questions.
 */
const QUESTION_INSTRUCTION_REGEX =
  /\bQ\s*\.?\s*\d{1,3}\s+(?:Multiple Choice Question|Multiple Select Question|Numerical Answer Type|MCQ|MSQ|NAT)\b/i;

/**
 * Generic instruction text containing "carry marks".
 */
const CARRY_MARKS_REGEX = /\bcarry\s+(?:ONE|TWO|\d+)\s+marks?\b/i;

/**
 * Common paper-level instruction lines.
 */
const PAPER_INSTRUCTION_REGEX = /^(?:instructions?|general instructions?|section|part|note)\b/i;

/**
 * Detect whether a candidate is actually an instruction/heading.
 */
function isInstructionCandidate(text: string, matchIndex: number, matchLength: number): boolean {
  const before = text.slice(Math.max(0, matchIndex - 80), matchIndex).trim();

  const after = text.slice(matchIndex + matchLength, matchIndex + matchLength + 180).trim();

  const localContext = `${before} ${after}`.trim();

  /*
   * Example:
   *
   * Q.1 – Q.5 Carry ONE mark each
   */
  if (QUESTION_RANGE_REGEX.test(localContext)) {
    return true;
  }

  /*
   * Example:
   *
   * Q.1 Multiple Choice Question (MCQ),
   * carry ONE mark each
   */
  if (QUESTION_INSTRUCTION_REGEX.test(localContext)) {
    return true;
  }

  /*
   * If the immediate context contains "Carry ONE/TWO marks",
   * this is very likely a section heading.
   */
  if (CARRY_MARKS_REGEX.test(localContext)) {
    return true;
  }

  /*
   * Pure paper-level instruction.
   */
  if (PAPER_INSTRUCTION_REGEX.test(localContext)) {
    return true;
  }

  return false;
}

/**
 * Extract all Q candidates from a single line.
 *
 * Important:
 * matchAll() allows multiple questions on the same line.
 */
function detectQuestionMarkers(line: string, page: number, lineNumber: number): QuestionBoundary[] {
  const boundaries: QuestionBoundary[] = [];

  const patterns = [QUESTION_MARKER_REGEX, QUESTION_WORD_REGEX];

  for (const regex of patterns) {
    regex.lastIndex = 0;

    const matches = [...line.matchAll(regex)];

    for (const match of matches) {
      const number = Number(match[1]);

      if (number < MIN_QUESTION_NUMBER || number > MAX_QUESTION_NUMBER) {
        continue;
      }

      const index = match.index ?? 0;

      const markerLength = match[0].length;

      if (isInstructionCandidate(line, index, markerLength)) {
        continue;
      }

      const questionText = normalizeLine(line.slice(index));

      if (questionText.length < 4) {
        continue;
      }

      boundaries.push({
        number,
        page,
        line: lineNumber,
        index,
        text: questionText,
      });
    }
  }

  return boundaries;
}

/* =========================================================
   QUESTION BOUNDARY EXTRACTION
========================================================= */

function detectQuestionBoundaries(lines: string[]): QuestionBoundary[] {
  const boundaries: QuestionBoundary[] = [];

  let currentPage = 1;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const rawLine = lines[lineIndex];

    const pageNumber = detectPageNumber(rawLine);

    if (pageNumber !== null) {
      currentPage = pageNumber;
      continue;
    }

    const line = normalizeLine(rawLine);

    if (!line) {
      continue;
    }

    const detected = detectQuestionMarkers(line, currentPage, lineIndex + 1);

    boundaries.push(...detected);
  }

  /*
   * Same question can sometimes be detected twice
   * because both Q-patterns match the same marker.
   *
   * Deduplicate using:
   *
   * question number + page + line + position
   */
  const unique = new Map<string, QuestionBoundary>();

  for (const boundary of boundaries) {
    const key = [boundary.number, boundary.page, boundary.line, boundary.index].join(":");

    unique.set(key, boundary);
  }

  return [...unique.values()].sort((a, b) => {
    if (a.page !== b.page) {
      return a.page - b.page;
    }

    if (a.line !== b.line) {
      return a.line - b.line;
    }

    return a.index - b.index;
  });
}

/* =========================================================
   QUESTION SEQUENCE VALIDATION
========================================================= */

function getDuplicateQuestions(boundaries: QuestionBoundary[]): number[] {
  const counts = new Map<number, number>();

  for (const boundary of boundaries) {
    counts.set(boundary.number, (counts.get(boundary.number) ?? 0) + 1);
  }

  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([number]) => number)
    .sort((a, b) => a - b);
}

function getMissingQuestions(boundaries: QuestionBoundary[]): number[] {
  if (boundaries.length === 0) {
    return [];
  }

  const numbers = new Set(boundaries.map((boundary) => boundary.number));

  const min = Math.min(...numbers);

  const max = Math.max(...numbers);

  const missing: number[] = [];

  for (let number = min; number <= max; number++) {
    if (!numbers.has(number)) {
      missing.push(number);
    }
  }

  return missing;
}

/* =========================================================
   AUDIT
========================================================= */

function auditFile(fileName: string): AuditResult {
  const filePath = path.join(EXTRACTION_DIRECTORY, fileName);

  const text = fs.readFileSync(filePath, "utf8");

  const lines = text.split(/\r?\n/);

  const characters = text.replace(/\s/g, "").length;

  const alphabeticCharacters = countAlphabeticCharacters(text);

  const pages = countPages(lines);

  const boundaries = detectQuestionBoundaries(lines);

  const detectedQuestions = [...new Set(boundaries.map((boundary) => boundary.number))].sort(
    (a, b) => a - b
  );

  const missingQuestions = getMissingQuestions(boundaries);

  const duplicateQuestions = getDuplicateQuestions(boundaries);

  const reasons: string[] = [];

  if (characters < MIN_TOTAL_CHARACTERS) {
    reasons.push(`Low total characters: ${characters}`);
  }

  if (detectedQuestions.length < MIN_QUESTION_MARKERS) {
    reasons.push(`Low question boundary count: ${detectedQuestions.length}`);
  }

  if (missingQuestions.length > 0) {
    reasons.push(`Missing question numbers: ${missingQuestions.join(", ")}`);
  }

  if (duplicateQuestions.length > 0) {
    reasons.push(`Duplicate question numbers: ${duplicateQuestions.join(", ")}`);
  }

  let status: "PASS" | "REVIEW" | "CRITICAL";

  if (characters < 1000 || detectedQuestions.length < 5) {
    status = "CRITICAL";
  } else if (missingQuestions.length > 0 || duplicateQuestions.length > 0) {
    status = "REVIEW";
  } else {
    status = "PASS";
  }

  const questionSamples = boundaries.slice(0, 10).map((boundary) => ({
    number: boundary.number,
    page: boundary.page,
    line: boundary.line,
    text: boundary.text.slice(0, 220),
  }));

  return {
    file: fileName,
    type: getExtractionType(fileName),

    status,

    characters,
    alphabeticCharacters,

    pages,

    questionBoundaries: boundaries.length,

    detectedQuestions,

    missingQuestions,

    duplicateQuestions,

    reasons,

    questionSamples,
  };
}

/* =========================================================
   MAIN
========================================================= */

function main(): void {
  console.log();
  console.log("========================================");
  console.log("EXTRACTION AUDIT");
  console.log("========================================");

  if (!fs.existsSync(EXTRACTION_DIRECTORY)) {
    throw new Error(`Extraction directory not found:\n${EXTRACTION_DIRECTORY}`);
  }

  const files = fs
    .readdirSync(EXTRACTION_DIRECTORY)
    .filter((file) => file.endsWith("_text.txt") || file.endsWith("_ocr.txt"))
    .sort();

  if (files.length === 0) {
    throw new Error(`No extraction files found in:\n${EXTRACTION_DIRECTORY}`);
  }

  const results: AuditResult[] = [];

  for (const fileName of files) {
    const result = auditFile(fileName);

    results.push(result);

    console.log();
    console.log("----------------------------------------");
    console.log(`FILE: ${result.file}`);
    console.log("----------------------------------------");

    console.log(`Status             : ${result.status}`);

    console.log(`Type               : ${result.type}`);

    console.log(`Pages              : ${result.pages}`);

    console.log(`Characters         : ${result.characters}`);

    console.log(`Alphabetic chars   : ${result.alphabeticCharacters}`);

    console.log(`Q boundaries       : ${result.questionBoundaries}`);

    console.log(`Detected Q         : ${result.detectedQuestions.join(", ") || "None"}`);

    console.log(`Missing Q          : ${result.missingQuestions.join(", ") || "None"}`);

    console.log(`Duplicate Q        : ${result.duplicateQuestions.join(", ") || "None"}`);

    console.log(`Reasons            : ${result.reasons.join(" | ") || "None"}`);

    console.log("Question samples:");

    for (const sample of result.questionSamples) {
      console.log(
        `   Q${sample.number} | page ${sample.page} | line ${sample.line} | ${sample.text}`
      );
    }
  }

  fs.writeFileSync(
    REPORT_FILE,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        totalFiles: results.length,
        results,
      },
      null,
      2
    ),
    "utf8"
  );

  console.log();
  console.log("========================================");
  console.log(`✓ Audit completed`);
  console.log(`✓ Report: ${REPORT_FILE}`);
  console.log("========================================");
}

main();
