import fs from "node:fs";
import path from "node:path";

const INPUT_DIRECTORY = path.resolve("data/raw/CS/question_papers/normalized");

const OUTPUT_DIRECTORY = path.resolve("data/raw/CS/question_papers/classified");

type QuestionType = "MCQ" | "MSQ" | "NAT" | "UNKNOWN";

type Option = {
  label: string;
  text: string;
};

type Question = {
  questionNumber: number;
  questionType: QuestionType | string;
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
  [key: string]: unknown;
};

/*
 * ---------------------------------------------------------
 * NORMALIZATION HELPERS
 * ---------------------------------------------------------
 */

function normalizeForClassification(value: string): string {
  return value.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim().toLowerCase();
}

/*
 * ---------------------------------------------------------
 * NAT DETECTION
 * ---------------------------------------------------------
 *
 * We only classify as NAT when there is reasonable textual
 * evidence that the answer is a numerical input.
 *
 * Missing options alone is NOT enough.
 */

const NAT_PATTERNS: RegExp[] = [
  /\banswer\s+in\s+integer\b/i,

  /\banswer\s+is\s+(?:an?\s+)?integer\b/i,

  /\banswer\s+to\s+the\s+nearest\s+integer\b/i,

  /\brounded\s+(?:off\s+)?to\s+(?:the\s+)?(?:one|two|three|\d+)\s+decimal/i,

  /\bround(?:ed)?\s+(?:off\s+)?to\s+(?:one|two|three|\d+)\s+decimal/i,

  /\bcorrect\s+answer\s+is\s+an?\s+integer\b/i,

  /\benter\s+(?:the\s+)?(?:answer|value)\s+in\s+integer\b/i,

  /\banswer\s+in\s+the\s+form\s+of\s+(?:an?\s+)?integer\b/i,

  /\bvalue\s+of\s+the\s+answer\b.*\b(?:integer|decimal)\b/i,
];

function hasNatEvidence(text: string): boolean {
  return NAT_PATTERNS.some((pattern) => pattern.test(text));
}

/*
 * ---------------------------------------------------------
 * MSQ DETECTION
 * ---------------------------------------------------------
 *
 * We look for wording that indicates multiple correct
 * statements/options.
 *
 * We deliberately do NOT classify based only on A-D options.
 */

const MSQ_PATTERNS: RegExp[] = [
  /\bwhich\s+of\s+the\s+following\s+(?:statements\s+)?(?:are|is)\s+(?:true|correct)\b/i,

  /\bwhich\s+of\s+the\s+following\s+are\s+correct\b/i,

  /\bwhich\s+of\s+the\s+following\s+statements\s+are\s+true\b/i,

  /\bwhich\s+of\s+the\s+following\s+statements\s+are\s+correct\b/i,

  /\bwhich\s+of\s+the\s+following\s+can\s+be\s+true\b/i,

  /\bwhich\s+of\s+the\s+following\s+can\s+be\s+correct\b/i,

  /\bselect\s+all\s+(?:the\s+)?correct\b/i,

  /\bselect\s+the\s+correct\s+options\b/i,

  /\bselect\s+all\s+that\s+apply\b/i,

  /\bmore\s+than\s+one\s+of\s+the\s+following\b/i,

  /\bone\s+or\s+more\s+of\s+the\s+following\b/i,

  /\bwhich\s+of\s+the\s+following\s+options\s+is\/are\s+(?:true|correct)\b/i,

  /\bwhich\s+of\s+the\s+following\s+is\/are\s+(?:true|correct)\b/i,
];

function hasMsqEvidence(text: string): boolean {
  return MSQ_PATTERNS.some((pattern) => pattern.test(text));
}

/*
 * ---------------------------------------------------------
 * MCQ DETECTION
 * ---------------------------------------------------------
 *
 * MCQ requires actual A-D options.
 *
 * We don't try to prove single-correctness perfectly.
 * We classify it only when:
 *
 *   1. Four options exist
 *   2. There is no strong NAT evidence
 *   3. There is no strong MSQ evidence
 */

function hasFourOptions(options: Option[]): boolean {
  if (!Array.isArray(options)) {
    return false;
  }

  if (options.length !== 4) {
    return false;
  }

  const labels = options.map((option) =>
    String(option.label ?? "")
      .trim()
      .toUpperCase(),
  );

  return labels[0] === "A" && labels[1] === "B" && labels[2] === "C" && labels[3] === "D";
}

/*
 * ---------------------------------------------------------
 * QUESTION TYPE CLASSIFIER
 * ---------------------------------------------------------
 */

function classifyQuestion(question: Question): QuestionType {
  const questionText = typeof question.questionText === "string" ? question.questionText : "";

  const rawText = typeof question.rawText === "string" ? question.rawText : "";

  /*
   * Classification uses both normalized questionText and
   * rawText because some classification hints may have been
   * affected by normalization.
   */

  const classificationText = normalizeForClassification(`${questionText} ${rawText}`);

  const options = Array.isArray(question.options) ? question.options : [];

  /*
   * Priority 1:
   * Explicit NAT evidence.
   *
   * NAT has no option requirement, but textual evidence
   * must exist.
   */

  if (hasNatEvidence(classificationText)) {
    return "NAT";
  }

  /*
   * Priority 2:
   * Explicit MSQ evidence.
   */

  if (hasMsqEvidence(classificationText)) {
    /*
     * MSQ should normally have options.
     *
     * However, if extraction lost options, we still retain
     * the classification because the wording itself gives
     * evidence.
     */

    return "MSQ";
  }

  /*
   * Priority 3:
   * Four clean A-D options.
   */

  if (hasFourOptions(options)) {
    return "MCQ";
  }

  /*
   * Insufficient evidence.
   */

  return "UNKNOWN";
}

/*
 * ---------------------------------------------------------
 * PAPER CLASSIFICATION
 * ---------------------------------------------------------
 */

function classifyPaper(fileName: string): Paper | null {
  const inputPath = path.join(INPUT_DIRECTORY, fileName);

  let paper: Paper;

  try {
    paper = JSON.parse(fs.readFileSync(inputPath, "utf8")) as Paper;
  } catch (error) {
    console.error(`FAILED TO READ: ${fileName}`);

    console.error(error instanceof Error ? error.message : error);

    return null;
  }

  if (!Array.isArray(paper.questions)) {
    console.log(`SKIPPED: ${fileName} — no questions array`);

    return null;
  }

  const questions = paper.questions.map((question) => ({
    ...question,

    questionType: classifyQuestion(question),
  }));

  return {
    ...paper,
    questions,
  };
}

/*
 * ---------------------------------------------------------
 * OUTPUT
 * ---------------------------------------------------------
 */

function writePaper(fileName: string, paper: Paper): void {
  fs.mkdirSync(OUTPUT_DIRECTORY, {
    recursive: true,
  });

  const outputPath = path.join(OUTPUT_DIRECTORY, fileName);

  fs.writeFileSync(outputPath, JSON.stringify(paper, null, 2), "utf8");
}

/*
 * ---------------------------------------------------------
 * SUMMARY
 * ---------------------------------------------------------
 */

function getTypeCounts(questions: Question[]): Record<QuestionType, number> {
  const counts: Record<QuestionType, number> = {
    MCQ: 0,
    MSQ: 0,
    NAT: 0,
    UNKNOWN: 0,
  };

  for (const question of questions) {
    const type = question.questionType;

    if (type === "MCQ" || type === "MSQ" || type === "NAT" || type === "UNKNOWN") {
      counts[type]++;
    } else {
      counts.UNKNOWN++;
    }
  }

  return counts;
}

/*
 * ---------------------------------------------------------
 * INPUT FILES
 * ---------------------------------------------------------
 */

function getInputFiles(): string[] {
  if (!fs.existsSync(INPUT_DIRECTORY)) {
    throw new Error(`Input directory does not exist: ${INPUT_DIRECTORY}`);
  }

  return fs
    .readdirSync(INPUT_DIRECTORY)
    .filter((fileName) => fileName.toLowerCase().endsWith(".json"))
    .filter((fileName) => !fileName.toLowerCase().includes("validation-report"))
    .sort();
}

/*
 * ---------------------------------------------------------
 * MAIN
 * ---------------------------------------------------------
 */

function main(): void {
  console.log("");
  console.log("==============================================");
  console.log("       GATE QUESTION TYPE CLASSIFICATION");
  console.log("==============================================");
  console.log("");

  console.log(`Input : ${INPUT_DIRECTORY}`);

  console.log(`Output: ${OUTPUT_DIRECTORY}`);

  console.log("");

  const files = getInputFiles();

  let processed = 0;
  let skipped = 0;

  const globalCounts: Record<QuestionType, number> = {
    MCQ: 0,
    MSQ: 0,
    NAT: 0,
    UNKNOWN: 0,
  };

  for (const fileName of files) {
    const paper = classifyPaper(fileName);

    if (!paper) {
      skipped++;
      continue;
    }

    writePaper(fileName, paper);

    const counts = getTypeCounts(paper.questions);

    globalCounts.MCQ += counts.MCQ;

    globalCounts.MSQ += counts.MSQ;

    globalCounts.NAT += counts.NAT;

    globalCounts.UNKNOWN += counts.UNKNOWN;

    console.log(
      `${fileName.padEnd(32)} ` +
        `MCQ=${String(counts.MCQ).padStart(3)} ` +
        `MSQ=${String(counts.MSQ).padStart(3)} ` +
        `NAT=${String(counts.NAT).padStart(3)} ` +
        `UNKNOWN=${String(counts.UNKNOWN).padStart(3)}`,
    );

    processed++;
  }

  console.log("");

  console.log("==============================================");

  console.log(`Files found      : ${files.length}`);

  console.log(`Files classified : ${processed}`);

  console.log(`Files skipped    : ${skipped}`);

  console.log("");

  console.log("TOTAL QUESTION TYPES");

  console.log(`MCQ              : ${globalCounts.MCQ}`);

  console.log(`MSQ              : ${globalCounts.MSQ}`);

  console.log(`NAT              : ${globalCounts.NAT}`);

  console.log(`UNKNOWN          : ${globalCounts.UNKNOWN}`);

  console.log("==============================================");

  console.log("");
}

main();
