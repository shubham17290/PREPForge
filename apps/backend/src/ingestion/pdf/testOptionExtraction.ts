import fs from "node:fs";
import path from "node:path";

const OCR_FILE = path.resolve("data/raw/CS/question_papers/2007_ocr.txt");

/*
 * --------------------------------------------------
 * QUESTION DETECTION
 * --------------------------------------------------
 */

const QUESTION_START_REGEX = /^\s*(?:Q\.?\s*(\d{1,3})|Qs\s*(?=Consider\b))/i;

/*
 * --------------------------------------------------
 * PAGE / FOOTER NOISE
 * --------------------------------------------------
 */

const PAGE_MARKER_REGEX = /^\s*=+\s*PAGE\s+\d+\s*=+\s*$/i;

const FOOTER_REGEX = /^\s*Cs-\d+\/\d+\s+S\d+\s+\S+\/\S+\s*$/i;

/*
 * --------------------------------------------------
 * OPTION DETECTION
 * --------------------------------------------------
 *
 * Normal OCR:
 *
 * (A) 7
 * (B)8
 * (C)9
 * (D) 10
 *
 * Also:
 *
 * A) 7
 * B)8
 *
 * OCR corruption handled:
 *
 * (€)132465
 * ©)132465
 *
 * These are treated as C only when they
 * appear in an option-marker position.
 */

const OPTION_REGEX = /(?:^|\s)(?:\(([A-D])\)|([A-D])\)|\(([€©])\))(?=\s|[0-9(]|$)/gi;

/*
 * --------------------------------------------------
 * TYPES
 * --------------------------------------------------
 */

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

/*
 * --------------------------------------------------
 * READ OCR
 * --------------------------------------------------
 */

const text = fs.readFileSync(OCR_FILE, "utf-8");

const lines = text.split(/\r?\n/);

/*
 * --------------------------------------------------
 * STEP 1
 * BUILD QUESTION DRAFTS
 * --------------------------------------------------
 */

const questions: QuestionDraft[] = [];

let currentNumber: number | null = null;
let currentText = "";

for (const line of lines) {
  /*
   * Remove page markers
   */
  if (PAGE_MARKER_REGEX.test(line)) {
    continue;
  }

  /*
   * Remove known footer
   */
  if (FOOTER_REGEX.test(line)) {
    continue;
  }

  /*
   * Remove standalone OCR separator
   */
  if (line.trim() === "|") {
    continue;
  }

  /*
   * Detect question start
   */
  const match = line.match(QUESTION_START_REGEX);

  if (match) {
    /*
     * Save previous question
     */
    if (currentNumber !== null && currentText.trim()) {
      questions.push({
        number: currentNumber,
        text: currentText.trim(),
      });
    }

    /*
     * Normal question number
     *
     * Q1 → 1
     * Q.1 → 1
     *
     * OCR:
     * Qs Consider...
     * → 5
     */
    const questionNumber = match[1] !== undefined ? Number(match[1]) : 5;

    currentNumber = questionNumber;
    currentText = line;

    continue;
  }

  /*
   * Continue current question
   */
  if (currentNumber !== null) {
    currentText += `\n${line}`;
  }
}

/*
 * Save final question
 */
if (currentNumber !== null && currentText.trim()) {
  questions.push({
    number: currentNumber,
    text: currentText.trim(),
  });
}

/*
 * --------------------------------------------------
 * STEP 2
 * STRUCTURE QUESTION
 * --------------------------------------------------
 */

function structureQuestion(question: QuestionDraft): StructuredQuestion {
  const matches = [...question.text.matchAll(OPTION_REGEX)];

  const options: StructuredQuestion["options"] = {};

  let questionText = question.text;

  /*
   * Extract options
   */
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];

    /*
     * Normal marker:
     *
     * match[1] → A/B/C/D
     * match[2] → A/B/C/D
     *
     * OCR-corrupted C:
     *
     * match[3] → € or ©
     */
    let optionLetter = match[1] ?? match[2];

    /*
     * Recover OCR-corrupted C
     */
    if (match[3] !== undefined) {
      optionLetter = "C";
    }

    /*
     * Safety check
     */
    if (!optionLetter) {
      continue;
    }

    optionLetter = optionLetter.toUpperCase();

    const startIndex = match.index ?? 0;

    const nextStart = matches[i + 1]?.index ?? question.text.length;

    const contentStart = startIndex + match[0].length;

    const optionText = question.text.slice(contentStart, nextStart).trim();

    options[optionLetter as keyof typeof options] = optionText;
  }

  /*
   * Question text ends at first
   * detected option.
   */
  if (matches.length > 0) {
    const firstOptionIndex = matches[0].index ?? 0;

    questionText = question.text.slice(0, firstOptionIndex).trim();
  }

  return {
    questionNumber: question.number,
    questionText,
    options,
  };
}

/*
 * --------------------------------------------------
 * STEP 3
 * STRUCTURE ALL QUESTIONS
 * --------------------------------------------------
 */

const structuredQuestions = questions.map(structureQuestion);

/*
 * --------------------------------------------------
 * STEP 4
 * OPTION SUMMARY
 * --------------------------------------------------
 */

let fourOptions = 0;
let someOptions = 0;
let noOptions = 0;

for (const question of structuredQuestions) {
  const optionCount = Object.keys(question.options).length;

  if (optionCount === 4) {
    fourOptions++;
  } else if (optionCount > 0) {
    someOptions++;
  } else {
    noOptions++;
  }
}

/*
 * --------------------------------------------------
 * SUMMARY
 * --------------------------------------------------
 */

console.log("\n========================================");

console.log("QUESTION STRUCTURE EXTRACTION");

console.log("========================================\n");

console.log(`Question drafts : ${questions.length}`);

console.log(`Structured      : ${structuredQuestions.length}`);

console.log("\nOption detection summary:");

console.log(`4 options        : ${fourOptions}`);

console.log(`Some options     : ${someOptions}`);

console.log(`No options       : ${noOptions}`);

/*
 * --------------------------------------------------
 * STEP 5
 * INSPECT Q5
 * --------------------------------------------------
 */

const question5 = structuredQuestions.find((q) => q.questionNumber === 5);

console.log("\n========================================");

console.log("STRUCTURED QUESTION 5");

console.log("========================================");

if (!question5) {
  console.log("Question 5 not found.");
} else {
  console.log(JSON.stringify(question5, null, 2));
}
