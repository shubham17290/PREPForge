import fs from "node:fs";
import path from "node:path";

const INPUT_DIRECTORY = path.resolve("data/raw/CS/question_papers/questions");

const OUTPUT_DIRECTORY = path.resolve("data/raw/CS/question_papers/normalized");

const OPTION_MARKER_REGEX = /(?:^|\s)\(([A-D])\)\s*/gi;

const PAGE_FOOTER_REGEX = /\s*Organizing Institute:.*$/is;

const PAGE_NUMBER_REGEX = /\s*Page\s+\d+\s+of\s+\d+.*$/is;

const STANDALONE_SECTION_HEADER_REGEX = /^\s*Q\.?\s*\d+\s*[–—-]\s*Q\.?\s*\d+.*$/i;

type RawQuestion = {
  questionNumber: number;
  rawText: string;
  questionType?: string;
  questionText?: string;
  options?: Array<{
    label: string;
    text: string;
  }>;
};

type RawPaper = {
  year?: number;
  paper?: string;
  exam?: string;
  subject?: string;
  totalQuestions?: number;
  questions?: RawQuestion[];
  [key: string]: unknown;
};

type NormalizedOption = {
  label: string;
  text: string;
};

type NormalizedQuestion = {
  questionNumber: number;
  questionType: "UNKNOWN";
  questionText: string;
  options: NormalizedOption[];
  rawText: string;
};

type NormalizedPaper = {
  sourceFile: string;
  year?: number;
  paper?: string;
  exam?: string;
  subject?: string;
  totalQuestions?: number;
  questions: NormalizedQuestion[];
};

function normalizeWhitespace(value: string): string {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function removePageFooter(value: string): string {
  let cleaned = value;

  /*
   * Modern GATE papers often contain:
   *
   * Organizing Institute: IIT ...
   * Page X of Y
   * Computer Science & Information Technology (...)
   *
   * This belongs to the PDF page, not the question.
   *
   * rawText itself is never modified.
   */

  cleaned = cleaned.replace(PAGE_FOOTER_REGEX, "");

  /*
   * Some extracted questions may contain a standalone
   * page marker without the Organizing Institute prefix.
   */

  cleaned = cleaned.replace(PAGE_NUMBER_REGEX, "");

  return cleaned.trim();
}

function cleanQuestionText(value: string): string {
  let cleaned = value;

  cleaned = removePageFooter(cleaned);

  /*
   * A section heading accidentally captured by extraction
   * should not become part of questionText.
   */

  cleaned = cleaned.replace(STANDALONE_SECTION_HEADER_REGEX, "");

  /*
   * Normalize only whitespace.
   *
   * IMPORTANT:
   * We deliberately do NOT repair:
   * - mathematical symbols
   * - OCR characters
   * - Unicode corruption
   * - missing spaces inside words
   * - formulas
   */

  cleaned = normalizeWhitespace(cleaned);

  return cleaned;
}

function cleanOptionText(value: string): string {
  let cleaned = removePageFooter(value);

  cleaned = normalizeWhitespace(cleaned);

  return cleaned;
}

function extractOptions(cleanedRawText: string): {
  questionText: string;
  options: NormalizedOption[];
} {
  const matches: Array<{
    label: string;
    start: number;
    contentStart: number;
  }> = [];

  const regex = new RegExp(OPTION_MARKER_REGEX.source, "gi");

  let match: RegExpExecArray | null;

  while ((match = regex.exec(cleanedRawText)) !== null) {
    const label = match[1]?.toUpperCase();

    if (!label) {
      continue;
    }

    /*
     * match[0] may include whitespace before "(A)".
     * The actual option content begins after the marker.
     */

    const markerIndex = match.index + match[0].search(/\([A-D]\)/i);

    const contentStart = regex.lastIndex;

    matches.push({
      label,
      start: markerIndex,
      contentStart,
    });
  }

  /*
   * No option markers:
   *
   * This is valid for NAT questions and also for questions
   * whose extraction is incomplete.
   */

  if (matches.length === 0) {
    return {
      questionText: cleanQuestionText(cleanedRawText),
      options: [],
    };
  }

  /*
   * The first option marker separates question text from
   * the option block.
   */

  const firstOptionStart = matches[0].start;

  const questionText = cleanQuestionText(cleanedRawText.slice(0, firstOptionStart));

  const options: NormalizedOption[] = [];

  for (let index = 0; index < matches.length; index++) {
    const current = matches[index];

    const next = matches[index + 1];

    const optionEnd = next?.start ?? cleanedRawText.length;

    const optionText = cleanedRawText.slice(current.contentStart, optionEnd);

    options.push({
      label: current.label,
      text: cleanOptionText(optionText),
    });
  }

  return {
    questionText,
    options,
  };
}

function normalizeQuestion(question: RawQuestion): NormalizedQuestion {
  const rawText = typeof question.rawText === "string" ? question.rawText : "";

  const cleanedRawText = removePageFooter(rawText);

  const { questionText, options } = extractOptions(cleanedRawText);

  return {
    questionNumber: question.questionNumber,

    /*
     * Question type is deliberately UNKNOWN at this stage.
     *
     * We will classify MCQ/MSQ/NAT separately after the
     * structural normalization is reliable.
     */

    questionType: "UNKNOWN",

    questionText,

    options,

    /*
     * Original extraction remains untouched.
     */

    rawText,
  };
}

function extractYearAndPaper(fileName: string): {
  year?: number;
  paper?: string;
} {
  const match = fileName.match(/^(\d{4})_CS(1|2)?_questions\.json$/i);

  if (!match) {
    return {};
  }

  return {
    year: Number(match[1]),
    paper: match[2] ? `CS${match[2]}` : "CS",
  };
}

function normalizePaper(fileName: string): NormalizedPaper | null {
  const inputPath = path.join(INPUT_DIRECTORY, fileName);

  let parsed: RawPaper;

  try {
    const content = fs.readFileSync(inputPath, "utf8");

    parsed = JSON.parse(content) as RawPaper;
  } catch (error) {
    console.error(`FAILED: ${fileName}`);

    console.error(error instanceof Error ? error.message : error);

    return null;
  }

  if (!Array.isArray(parsed.questions)) {
    console.log(`SKIPPED: ${fileName} — no questions array`);

    return null;
  }

  const { year, paper } = extractYearAndPaper(fileName);

  const normalizedQuestions = parsed.questions
    .filter((question) => question && typeof question === "object")
    .map(normalizeQuestion);

  return {
    sourceFile: fileName,

    year: parsed.year ?? year,

    paper: parsed.paper ?? paper,

    exam: typeof parsed.exam === "string" ? parsed.exam : "GATE",

    subject:
      typeof parsed.subject === "string"
        ? parsed.subject
        : "Computer Science and Information Technology",

    totalQuestions: parsed.totalQuestions,

    questions: normalizedQuestions,
  };
}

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

function writeNormalizedPaper(paper: NormalizedPaper): void {
  fs.mkdirSync(OUTPUT_DIRECTORY, {
    recursive: true,
  });

  const outputFile = path.join(OUTPUT_DIRECTORY, paper.sourceFile);

  fs.writeFileSync(outputFile, JSON.stringify(paper, null, 2), "utf8");
}

function printPaperSummary(paper: NormalizedPaper): void {
  const questionCount = paper.questions.length;

  const questionsWithOptions = paper.questions.filter(
    (question) => question.options.length > 0,
  ).length;

  const questionsWithoutOptions = questionCount - questionsWithOptions;

  const invalidQuestionNumbers = paper.questions.filter(
    (question) => !Number.isInteger(question.questionNumber) || question.questionNumber <= 0,
  ).length;

  console.log(
    `${paper.sourceFile.padEnd(32)} ` +
      `questions=${String(questionCount).padStart(3)} ` +
      `withOptions=${String(questionsWithOptions).padStart(3)} ` +
      `withoutOptions=${String(questionsWithoutOptions).padStart(3)} ` +
      `invalidNumbers=${String(invalidQuestionNumbers).padStart(2)}`,
  );
}

function main(): void {
  console.log("");
  console.log("==============================================");
  console.log("       GATE QUESTION NORMALIZATION");
  console.log("==============================================");
  console.log("");

  console.log(`Input : ${INPUT_DIRECTORY}`);

  console.log(`Output: ${OUTPUT_DIRECTORY}`);

  console.log("");

  const files = getInputFiles();

  let processed = 0;
  let skipped = 0;

  for (const fileName of files) {
    const paper = normalizePaper(fileName);

    if (!paper) {
      skipped++;
      continue;
    }

    writeNormalizedPaper(paper);

    printPaperSummary(paper);

    processed++;
  }

  console.log("");

  console.log("==============================================");

  console.log(`Files found      : ${files.length}`);

  console.log(`Files normalized : ${processed}`);

  console.log(`Files skipped    : ${skipped}`);

  console.log(`Output directory : ${OUTPUT_DIRECTORY}`);

  console.log("==============================================");

  console.log("");
}

main();
