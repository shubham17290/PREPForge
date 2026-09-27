import fs from "node:fs";
import path from "node:path";

const EXTRACTION_DIRECTORY = path.resolve("data/raw/CS/question_papers");

const OUTPUT_DIRECTORY = path.resolve("data/raw/CS/question_papers/questions");

const PAGE_MARKER_REGEX = /^==========\s*PAGE\s+\d+\s*==========$/i;

/*
 * Supports:
 *
 * Q1
 * Q.1
 * Q. 1
 * Q:21
 * Q: 21
 * Q1.
 * Q1)
 * Q1:
 */
const QUESTION_MARKER_REGEX = /\bQ\s*[.:]?\s*(\d{1,3})(?:\s*[\.\):\-])?\s+/gi;

/*
 * OCR sometimes converts:
 *
 * Q5 -> Qs
 */
const OCR_QS_MARKER_REGEX = /\bQs\s+(?=[A-Za-z])/gi;

/*
 * OCR can completely lose the Q marker:
 *
 * 48 Which of the following...
 */
const STANDALONE_NUMBER_QUESTION_REGEX = /^\s*(\d{1,3})\s+(?=[A-Za-z])/gim;

const OPTION_REGEX = /(?:^|\s)\(([A-D])\)\s*/gi;

type QuestionCandidate = {
  questionNumber: number;
  index: number;
  markerEnd: number;
  source: "normal" | "ocr" | "number";
};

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

function normalizeWhitespace(value: string): string {
  return value
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function removePageMarkers(value: string): string {
  return value
    .split(/\r?\n/)
    .filter((line) => !PAGE_MARKER_REGEX.test(line.trim()))
    .join("\n");
}

function getPaperBaseName(fileName: string): string {
  return fileName.replace(/_(text|ocr)\.txt$/i, "");
}

function getExpectedQuestionCount(text: string): number | null {
  const totalPatterns = [
    /(?:there\s+are\s+a\s+total\s+of|total\s+of)\s+(\d{1,3})\s+questions?\b/i,

    /contains\s+(\d{1,3})\s+(?:objective\s+type\s+)?questions?\b/i,

    /(?:has|have)\s+(\d{1,3})\s+questions?\b/i,
  ];

  for (const regex of totalPatterns) {
    const match = text.match(regex);

    if (match) {
      return Number(match[1]);
    }
  }

  /*
   * Fallback:
   *
   * Q.1 – Q.20 carry...
   * Q.21 – Q.85 carry...
   */
  const rangeRegex =
    /Q\s*[.:]?\s*\d{1,3}\s*(?:to|[-–—])\s*Q\s*[.:]?\s*(\d{1,3})\s+(?:carry|belong)\b/gi;

  let maximum = 0;

  for (const match of text.matchAll(rangeRegex)) {
    const value = Number(match[1]);

    if (value > maximum) {
      maximum = value;
    }
  }

  return maximum > 0 ? maximum : null;
}

function isInstructionReference(textAfterMarker: string): boolean {
  const value = normalizeWhitespace(textAfterMarker);

  if (!value) {
    return true;
  }

  if (/^(?:to|[-–—])\s*Q\s*[.:]?\s*\d{1,3}\s+(?:carry|belong)\b/i.test(value)) {
    return true;
  }

  if (/^belong\s+to\s+general\s+aptitude\b/i.test(value)) {
    return true;
  }

  if (/^carry\s+(?:one|two|\d+)\s+marks?\b/i.test(value)) {
    return true;
  }

  if (/^[-–—”:;,. \s]*$/i.test(value)) {
    return true;
  }

  return false;
}

function collectQuestionCandidates(text: string): QuestionCandidate[] {
  const candidates: QuestionCandidate[] = [];

  for (const match of text.matchAll(QUESTION_MARKER_REGEX)) {
    const index = match.index ?? -1;

    if (index < 0) {
      continue;
    }

    const number = Number(match[1]);

    if (number < 1 || number > 200) {
      continue;
    }

    candidates.push({
      questionNumber: number,
      index,
      markerEnd: index + match[0].length,
      source: "normal",
    });
  }

  for (const match of text.matchAll(OCR_QS_MARKER_REGEX)) {
    const index = match.index ?? -1;

    if (index < 0) {
      continue;
    }

    const after = text.slice(index + match[0].length, index + match[0].length + 150);

    if (normalizeWhitespace(after).length < 5) {
      continue;
    }

    candidates.push({
      questionNumber: 5,
      index,
      markerEnd: index + match[0].length,
      source: "ocr",
    });
  }

  for (const match of text.matchAll(STANDALONE_NUMBER_QUESTION_REGEX)) {
    const index = match.index ?? -1;

    if (index < 0) {
      continue;
    }

    const number = Number(match[1]);

    if (number < 1 || number > 200) {
      continue;
    }

    candidates.push({
      questionNumber: number,
      index,
      markerEnd: index + match[0].length,
      source: "number",
    });
  }

  candidates.sort((a, b) => a.index - b.index);

  const unique: QuestionCandidate[] = [];

  const seen = new Set<string>();

  for (const candidate of candidates) {
    const key = `${candidate.index}:${candidate.questionNumber}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    unique.push(candidate);
  }

  return unique;
}

function selectQuestionBoundaries(text: string, expectedTotal: number | null): QuestionCandidate[] {
  const candidates = collectQuestionCandidates(text);

  const accepted: QuestionCandidate[] = [];

  let expectedQuestionNumber = 1;

  for (const candidate of candidates) {
    if (candidate.questionNumber < expectedQuestionNumber) {
      continue;
    }

    if (expectedTotal !== null && candidate.questionNumber > expectedTotal) {
      continue;
    }

    if (candidate.questionNumber !== expectedQuestionNumber) {
      continue;
    }

    const afterMarker = text.slice(
      candidate.markerEnd,
      Math.min(text.length, candidate.markerEnd + 250)
    );

    if (isInstructionReference(afterMarker)) {
      continue;
    }

    if (normalizeWhitespace(afterMarker).length < 5) {
      continue;
    }

    const previous = accepted[accepted.length - 1];

    if (previous && previous.questionNumber === candidate.questionNumber) {
      continue;
    }

    accepted.push(candidate);

    expectedQuestionNumber++;

    if (expectedTotal !== null && accepted.length >= expectedTotal) {
      break;
    }
  }

  return accepted;
}

function normalizeOptionMarkers(text: string): string {
  return text
    .replace(/(^|\s)@(?=\s*\))/g, "$1(A")
    .replace(/(^|\s)Â®(?=\s*\))/g, "$1(B")
    .replace(/(^|\s)Â©(?=\s*\))/g, "$1(C")
    .replace(/(^|\s)â‚¬(?=\s*\))/g, "$1(C")
    .replace(/(^|\s)([A-D])\)/g, "$1($2)");
}

function extractOptions(questionText: string): {
  stem: string;
  options: Option[];
} {
  const normalized = normalizeOptionMarkers(questionText);

  const matches = [...normalized.matchAll(OPTION_REGEX)];

  if (matches.length === 0) {
    return {
      stem: normalizeWhitespace(normalized),
      options: [],
    };
  }

  const first = matches[0];

  const firstIndex = first.index ?? 0;

  const stem = normalizeWhitespace(normalized.slice(0, firstIndex));

  const options: Option[] = [];

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];

    const start = (current.index ?? 0) + current[0].length;

    const end =
      i + 1 < matches.length ? (matches[i + 1].index ?? normalized.length) : normalized.length;

    const optionText = normalizeWhitespace(normalized.slice(start, end));

    options.push({
      label: current[1].toUpperCase(),
      text: optionText,
    });
  }

  return {
    stem,
    options,
  };
}

function buildQuestions(text: string): Question[] {
  const cleanedText = removePageMarkers(text);

  const expectedTotal = getExpectedQuestionCount(cleanedText);

  const boundaries = selectQuestionBoundaries(cleanedText, expectedTotal);

  const questions: Question[] = [];

  for (let i = 0; i < boundaries.length; i++) {
    const current = boundaries[i];

    const next = boundaries[i + 1];

    const end = next ? next.index : cleanedText.length;

    const rawText = normalizeWhitespace(cleanedText.slice(current.markerEnd, end));

    const { stem, options } = extractOptions(rawText);

    const questionType = options.length >= 4 ? "MCQ" : "UNKNOWN";

    questions.push({
      questionNumber: current.questionNumber,
      questionType,
      questionText: stem,
      options,
      rawText,
    });
  }

  return questions;
}

function calculateSourceQuality(content: string): number {
  const withoutPages = removePageMarkers(content);

  const compact = withoutPages.replace(/\s/g, "");

  const alphabetic = (withoutPages.match(/[A-Za-z]/g) ?? []).length;

  const questionMarkers = (withoutPages.match(/\bQ\s*[.:]?\s*\d{1,3}\b/gi) ?? []).length;

  return Math.min(compact.length, 50000) + alphabetic * 2 + questionMarkers * 500;
}

function selectBestSource(textFile?: string, ocrFile?: string): string | null {
  const candidates: string[] = [];

  if (textFile) {
    candidates.push(textFile);
  }

  if (ocrFile) {
    candidates.push(ocrFile);
  }

  if (candidates.length === 0) {
    return null;
  }

  let bestFile = candidates[0];

  let bestScore = -1;

  for (const file of candidates) {
    const fullPath = path.join(EXTRACTION_DIRECTORY, file);

    const content = fs.readFileSync(fullPath, "utf8");

    const score = calculateSourceQuality(content);

    if (score > bestScore) {
      bestScore = score;
      bestFile = file;
    }
  }

  return bestFile;
}

function getSourceFiles(): string[] {
  if (!fs.existsSync(EXTRACTION_DIRECTORY)) {
    throw new Error(`Extraction directory not found:\n${EXTRACTION_DIRECTORY}`);
  }

  const allFiles = fs
    .readdirSync(EXTRACTION_DIRECTORY)
    .filter((file) => file.endsWith("_text.txt") || file.endsWith("_ocr.txt"))
    .sort();

  const grouped = new Map<
    string,
    {
      text?: string;
      ocr?: string;
    }
  >();

  for (const file of allFiles) {
    const base = getPaperBaseName(file);

    const group = grouped.get(base) ?? {};

    if (file.endsWith("_text.txt")) {
      group.text = file;
    } else {
      group.ocr = file;
    }

    grouped.set(base, group);
  }

  const selected: string[] = [];

  for (const group of grouped.values()) {
    const selectedFile = selectBestSource(group.text, group.ocr);

    if (selectedFile) {
      selected.push(selectedFile);
    }
  }

  return selected.sort();
}

function ensureOutputDirectory(): void {
  fs.mkdirSync(OUTPUT_DIRECTORY, {
    recursive: true,
  });
}

function writeQuestionJson(sourceFile: string, questions: Question[]): void {
  const baseName = getPaperBaseName(sourceFile);

  const yearMatch = baseName.match(/^(\d{4})/);

  if (!yearMatch) {
    throw new Error(`Could not determine year from: ${sourceFile}`);
  }

  const year = Number(yearMatch[1]);

  const output = {
    exam: "GATE",
    paper: "CS",
    year,
    totalQuestions: questions.length,
    questions,
  };

  const outputFile = path.join(OUTPUT_DIRECTORY, `${baseName}_questions.json`);

  fs.writeFileSync(outputFile, JSON.stringify(output, null, 2), "utf8");
}

function getSourcePairInfo(sourceFile: string): {
  textFile?: string;
  ocrFile?: string;
} {
  const baseName = getPaperBaseName(sourceFile);

  const textFile = `${baseName}_text.txt`;
  const ocrFile = `${baseName}_ocr.txt`;

  return {
    textFile: fs.existsSync(path.join(EXTRACTION_DIRECTORY, textFile)) ? textFile : undefined,

    ocrFile: fs.existsSync(path.join(EXTRACTION_DIRECTORY, ocrFile)) ? ocrFile : undefined,
  };
}

function getFileStats(fileName?: string): {
  chars: number;
  score: number;
  expected: number | null;
} | null {
  if (!fileName) {
    return null;
  }

  const fullPath = path.join(EXTRACTION_DIRECTORY, fileName);

  const content = fs.readFileSync(fullPath, "utf8");

  return {
    chars: content.length,
    score: calculateSourceQuality(content),
    expected: getExpectedQuestionCount(removePageMarkers(content)),
  };
}

function printSourceDiagnostic(selectedFile: string, questions: Question[]): void {
  const pair = getSourcePairInfo(selectedFile);

  const textStats = getFileStats(pair.textFile);

  const ocrStats = getFileStats(pair.ocrFile);

  const selectedStats = getFileStats(selectedFile);

  console.log("");

  console.log(`  Selected source : ${selectedFile}`);

  if (textStats) {
    console.log(
      `  Text source     : ${pair.textFile} | chars=${textStats.chars} | score=${textStats.score} | expected=${textStats.expected ?? "?"}`
    );
  }

  if (ocrStats) {
    console.log(
      `  OCR source      : ${pair.ocrFile} | chars=${ocrStats.chars} | score=${ocrStats.score} | expected=${ocrStats.expected ?? "?"}`
    );
  }

  if (selectedStats) {
    console.log(`  Parsed          : ${questions.length} questions`);
  }
}

function main(): void {
  ensureOutputDirectory();

  console.log("========================================");

  console.log("Building question JSON files");

  console.log("========================================");

  const sourceFiles = getSourceFiles();

  for (const sourceFile of sourceFiles) {
    const fullPath = path.join(EXTRACTION_DIRECTORY, sourceFile);

    const text = fs.readFileSync(fullPath, "utf8");

    const questions = buildQuestions(text);

    const expected = getExpectedQuestionCount(removePageMarkers(text));

    writeQuestionJson(sourceFile, questions);

    const status = expected === null ? "" : ` / expected ${expected}`;

    console.log(`${sourceFile} -> ${questions.length} questions${status}`);

    /*
     * Diagnostic information only.
     * No parsing behavior is changed here.
     */
    printSourceDiagnostic(sourceFile, questions);
  }

  console.log("");

  console.log("✓ Question JSON files created");

  console.log(`✓ Output: ${OUTPUT_DIRECTORY}`);

  console.log("========================================");
}

main();
