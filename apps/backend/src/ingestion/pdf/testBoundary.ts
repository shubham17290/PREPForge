import fs from "node:fs";
import path from "node:path";

const OCR_FILE = path.resolve("data/raw/CS/question_papers/2007_ocr.txt");

/*
 * Question-start detection
 *
 * Normal OCR:
 * Q1
 * Q.1
 * Q 1
 * Q. 1
 *
 * Known OCR corruption:
 * Qs Consider...
 * → treated as Q5
 */
const QUESTION_START_REGEX = /^\s*(?:Q\.?\s*(\d{1,3})|Qs\s*(?=Consider\b))/i;

/*
 * Page/footer noise that should NOT become
 * part of a question.
 *
 * Example:
 *
 * Cs-2/24 S121 Food/06-CS-1B
 * |
 *
 * ========== PAGE 3 ==========
 */
const PAGE_MARKER_REGEX = /^\s*=+\s*PAGE\s+\d+\s*=+\s*$/i;

const FOOTER_REGEX = /^\s*Cs-\d+\/\d+\s+S\d+\s+\S+\/\S+\s*$/i;

const text = fs.readFileSync(OCR_FILE, "utf-8");

const lines = text.split(/\r?\n/);

const questions: {
  number: number;
  text: string;
}[] = [];

let currentNumber: number | null = null;
let currentText = "";

for (const line of lines) {
  /*
   * ------------------------------------------------
   * 1. Ignore page markers
   * ------------------------------------------------
   */
  if (PAGE_MARKER_REGEX.test(line)) {
    continue;
  }

  /*
   * ------------------------------------------------
   * 2. Ignore known footer lines
   * ------------------------------------------------
   */
  if (FOOTER_REGEX.test(line)) {
    continue;
  }

  /*
   * ------------------------------------------------
   * 3. Ignore standalone OCR separator
   * ------------------------------------------------
   */
  if (line.trim() === "|") {
    continue;
  }

  /*
   * ------------------------------------------------
   * 4. Check for a new question
   * ------------------------------------------------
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
     * Q1 → match[1] = 1
     * Q.1 → match[1] = 1
     *
     * OCR:
     * Qs Consider...
     * → manually treated as Q5
     */
    const questionNumber = match[1] !== undefined ? Number(match[1]) : 5;

    currentNumber = questionNumber;
    currentText = line;

    continue;
  }

  /*
   * ------------------------------------------------
   * 5. Continue current question
   * ------------------------------------------------
   */
  if (currentNumber !== null) {
    currentText += `\n${line}`;
  }
}

/*
 * ------------------------------------------------
 * Save final question
 * ------------------------------------------------
 */
if (currentNumber !== null && currentText.trim()) {
  questions.push({
    number: currentNumber,
    text: currentText.trim(),
  });
}

/*
 * ------------------------------------------------
 * Inspect Q4, Q5 and Q6
 * ------------------------------------------------
 */
for (const number of [4, 5, 6]) {
  const question = questions.find((q) => q.number === number);

  console.log("\n========================================");

  console.log(`RAW QUESTION ${number} BLOCK`);

  console.log("========================================\n");

  if (!question) {
    console.log(`Question ${number} not detected.`);

    continue;
  }

  console.log(question.text);

  console.log("\n========================================");
}
