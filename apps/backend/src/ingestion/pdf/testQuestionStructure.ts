import fs from "node:fs";
import path from "node:path";

const OCR_FILE = path.resolve("data/raw/CS/question_papers/2007_ocr.txt");

const QUESTION_START_REGEX = /^\s*Q\.?\s*(\d{1,3})\s+(?=[A-Za-z])/i;

const text = fs.readFileSync(OCR_FILE, "utf-8");

const lines = text.split(/\r?\n/);

type QuestionDraft = {
  questionNumber: number;
  questionText: string;
};

const questions: QuestionDraft[] = [];

let currentNumber: number | null = null;
let currentText = "";

for (const line of lines) {
  const match = line.match(QUESTION_START_REGEX);

  if (match) {
    if (currentNumber !== null && currentText.trim()) {
      questions.push({
        questionNumber: currentNumber,
        questionText: currentText.trim(),
      });
    }

    currentNumber = Number(match[1]);
    currentText = line;

    continue;
  }

  if (currentNumber !== null) {
    currentText += `\n${line}`;
  }
}

if (currentNumber !== null && currentText.trim()) {
  questions.push({
    questionNumber: currentNumber,
    questionText: currentText.trim(),
  });
}

console.log("\n========================================");
console.log("QUESTION STRUCTURE TEST");
console.log("========================================");

console.log(`Total question drafts: ${questions.length}`);

console.log("\nFirst 3 question objects:\n");

for (const question of questions.slice(0, 3)) {
  console.log(JSON.stringify(question, null, 2));

  console.log("\n----------------------------------------");
}
