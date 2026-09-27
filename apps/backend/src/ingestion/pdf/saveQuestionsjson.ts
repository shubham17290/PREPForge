import fs from "node:fs";
import path from "node:path";

const OCR_FILE = path.resolve("data/raw/CS/question_papers/2007_ocr.txt");

const OUTPUT_FILE = path.resolve("data/raw/CS/question_papers/2007_questions.json");

const QUESTION_START_REGEX = /^\s*(?:Q\.?\s*(\d{1,3})(?!\d)|Qs\s*(?=Consider\b))/i;

const OCR_Q48_REGEX =
  /^\s*48\s+Which\s+of\s+the\s+following\s+is\s+TRUE\s+about\s+formulae\s+in\s+Conjunctive\s+Normal\s+Form\?/i;

const PAGE_MARKER_REGEX = /^\s*=+\s*PAGE\s+\d+\s*=+\s*$/i;

const FOOTER_REGEX = /^\s*Cs-\d+\/\d+\s+\S+\/\S+\s*$/i;

const MULTIPLE_QUESTION_REFERENCE_REGEX = /^\s*Q\.?\d+\s*,\s*Q\.?\d+\s*,/i;

/*
 * Normalize OCR-corrupted option markers.
 *
 * Confirmed from actual Unicode:
 *   ® U+00AE -> B
 *   © U+00A9 -> C
 */
function normalizeOptionMarkers(value: string): string {
  let normalized = value;

  normalized = normalized.replace(/®\s*B?\)/g, "(B)");

  normalized = normalized.replace(/\(?(?:©)\)?\)/g, "(C)");

  normalized = normalized.replace(/(^|\s)([A-D])\)/g, "$1($2)");

  return normalized;
}

/*
 * Detect option markers even when the option text starts
 * immediately after the marker.
 *
 * Examples:
 *   (A)debfgca
 *   (A)-5
 *   (B)QandS
 *   (C):9
 *   (D) 10
 */
const OPTION_REGEX = /(?:^|\s)\(([A-D])\)(?=[^\r\n]|$)/gi;

type QuestionDraft = {
  number: number;
  text: string;
};

type StructuredQuestion = {
  questionNumber: number;
  questionText: string;
  options: {
    A?: string;
    B?: string;
    C?: string;
    D?: string;
  };
};

const text = fs.readFileSync(OCR_FILE, "utf-8");

const lines = text.split(/\r?\n/);

const questions: QuestionDraft[] = [];

let currentNumber: number | null = null;
let currentText = "";

for (const originalLine of lines) {
  if (PAGE_MARKER_REGEX.test(originalLine)) {
    continue;
  }

  if (FOOTER_REGEX.test(originalLine)) {
    continue;
  }

  if (originalLine.trim() === "|") {
    continue;
  }

  if (MULTIPLE_QUESTION_REFERENCE_REGEX.test(originalLine)) {
    if (currentNumber !== null) {
      currentText += `\n${originalLine}`;
    }

    continue;
  }

  const q48Match = originalLine.match(OCR_Q48_REGEX);

  if (q48Match) {
    if (currentNumber !== null && currentText.trim()) {
      questions.push({
        number: currentNumber,
        text: currentText.trim(),
      });
    }

    currentNumber = 48;
    currentText = originalLine;

    continue;
  }

  const match = originalLine.match(QUESTION_START_REGEX);

  if (match) {
    if (currentNumber !== null && currentText.trim()) {
      questions.push({
        number: currentNumber,
        text: currentText.trim(),
      });
    }

    const questionNumber = match[1] !== undefined ? Number(match[1]) : 5;

    currentNumber = questionNumber;
    currentText = originalLine;

    continue;
  }

  if (currentNumber !== null) {
    currentText += `\n${originalLine}`;
  }
}

if (currentNumber !== null && currentText.trim()) {
  questions.push({
    number: currentNumber,
    text: currentText.trim(),
  });
}

function structureQuestion(question: QuestionDraft): StructuredQuestion {
  const normalizedText = normalizeOptionMarkers(question.text);

  const matches = [...normalizedText.matchAll(OPTION_REGEX)];

  const options: StructuredQuestion["options"] = {};

  let questionText = normalizedText;

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];

    const optionLetter = match[1]?.toUpperCase();

    if (!optionLetter) {
      continue;
    }

    const startIndex = match.index ?? 0;

    const nextStart = matches[i + 1]?.index ?? normalizedText.length;

    const contentStart = startIndex + match[0].length;

    const optionText = normalizedText.slice(contentStart, nextStart).trim();

    options[optionLetter as keyof typeof options] = optionText;
  }

  if (matches.length > 0) {
    const firstOptionIndex = matches[0].index ?? 0;

    questionText = normalizedText.slice(0, firstOptionIndex).trim();
  }

  return {
    questionNumber: question.number,

    questionText,

    options,
  };
}

const structuredQuestions = questions.map(structureQuestion);

const output = {
  exam: "GATE",
  paper: "CS",
  year: 2007,

  totalQuestions: structuredQuestions.length,

  questions: structuredQuestions,
};

fs.writeFileSync(OUTPUT_FILE, JSON.stringify(output, null, 2), "utf-8");

console.log("\n========================================");

console.log("QUESTION JSON EXPORT");

console.log("========================================\n");

console.log(`Questions exported : ${structuredQuestions.length}`);

console.log(`Output file        : ${OUTPUT_FILE}`);

console.log("\n✓ JSON export completed successfully.");
