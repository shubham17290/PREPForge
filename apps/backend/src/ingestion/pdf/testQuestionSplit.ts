import fs from "node:fs";
import path from "node:path";

const OCR_FILE = path.resolve("data/raw/CS/question_papers/2007_ocr.txt");

const QUESTION_START_REGEX = /^\s*Q\.?\s*(\d{1,3})\s+(?=[A-Za-z])/i;

const text = fs.readFileSync(OCR_FILE, "utf-8");
const lines = text.split(/\r?\n/);

let currentQuestion = "";
let currentNumber: number | null = null;

const questions: {
  number: number;
  text: string;
}[] = [];

const detectedNumbers: number[] = [];

for (const line of lines) {
  const match = line.match(QUESTION_START_REGEX);

  if (match) {
    const questionNumber = Number(match[1]);

    detectedNumbers.push(questionNumber);

    // Save previous question
    if (currentQuestion.trim() && currentNumber !== null) {
      questions.push({
        number: currentNumber,
        text: currentQuestion.trim(),
      });
    }

    // Start new question
    currentNumber = questionNumber;
    currentQuestion = line;

    continue;
  }

  // Add lines to current question
  if (currentNumber !== null) {
    currentQuestion += `\n${line}`;
  }
}

// Save final question
if (currentQuestion.trim() && currentNumber !== null) {
  questions.push({
    number: currentNumber,
    text: currentQuestion.trim(),
  });
}

// Print detected questions
for (const question of questions) {
  console.log(`\n--- QUESTION ${question.number} ---`);

  console.log(question.text.slice(0, 500));

  console.log("...");
}

// Find missing question numbers
const missingNumbers: number[] = [];

for (let i = 1; i <= 85; i++) {
  if (!detectedNumbers.includes(i)) {
    missingNumbers.push(i);
  }
}

// Final summary
console.log("\n================================");
console.log(`Questions detected: ${questions.length}`);

console.log(
  `Missing question numbers: ${missingNumbers.length > 0 ? missingNumbers.join(", ") : "None"}`,
);

console.log("================================");
