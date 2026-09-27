import fs from "node:fs";
import path from "node:path";

const EXTRACTION_DIRECTORY = path.resolve("data/raw/CS/question_papers/extracted_text");

const TARGET_FILES = ["2025_CS2_text.txt", "2026_CS1_text.txt", "2026_CS2_text.txt"];

const QUESTION_MARKER_REGEX = /\bQ\s*\.?\s*(\d{1,3})(?:\s*[\.\):\-])?(?=\s+[A-Za-z(])/gi;

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function inspectFile(fileName: string): void {
  const filePath = path.join(EXTRACTION_DIRECTORY, fileName);

  if (!fs.existsSync(filePath)) {
    console.log(`\nFILE NOT FOUND: ${fileName}`);
    return;
  }

  const text = fs.readFileSync(filePath, "utf8");

  const lines = text.split(/\r?\n/);

  console.log();
  console.log("========================================");
  console.log(`FILE: ${fileName}`);
  console.log("========================================");

  let matchesFound = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const rawLine = lines[lineIndex];

    const matches = [...rawLine.matchAll(QUESTION_MARKER_REGEX)];

    if (matches.length < 2) {
      continue;
    }

    matchesFound++;

    console.log();
    console.log("----------------------------------------");
    console.log(`Line ${lineIndex + 1}`);
    console.log(`Question markers found: ${matches.length}`);

    console.log(`Detected: ${matches.map((match) => `Q${match[1]}`).join(", ")}`);

    console.log();
    console.log(normalizeText(rawLine));

    const previousLine = lineIndex > 0 ? normalizeText(lines[lineIndex - 1]) : "";

    const nextLine = lineIndex + 1 < lines.length ? normalizeText(lines[lineIndex + 1]) : "";

    if (previousLine) {
      console.log();
      console.log(`Previous: ${previousLine}`);
    }

    if (nextLine) {
      console.log();
      console.log(`Next: ${nextLine}`);
    }
  }

  console.log();
  console.log("----------------------------------------");
  console.log(`Multi-question lines found: ${matchesFound}`);
}

console.log();
console.log("========================================");
console.log("QUESTION BOUNDARY DIAGNOSTIC");
console.log("========================================");

for (const file of TARGET_FILES) {
  inspectFile(file);
}

console.log();
console.log("========================================");
console.log("✓ DIAGNOSTIC COMPLETED");
console.log("========================================");
