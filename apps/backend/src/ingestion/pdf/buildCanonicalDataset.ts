import fs from "node:fs";
import path from "node:path";

type QuestionType = "MCQ" | "MSQ" | "NAT" | "UNKNOWN";

type QuestionOption = {
  label: string;
  text: string;
};

type ClassifiedQuestion = {
  questionNumber: number;
  questionType?: QuestionType;
  questionText?: string;
  options?: QuestionOption[];
  rawText?: string;
};

type ClassifiedPaper = {
  exam?: string;
  paper?: string;
  year?: number;
  sourceFile?: string;
  extractionType?: string;
  totalQuestions?: number;
  questions?: ClassifiedQuestion[];
};

type CanonicalQuestion = {
  questionId: string;
  exam: string;
  year: number;
  paper: string;
  questionNumber: number;
  questionType: QuestionType;
  questionText: string | null;
  options: QuestionOption[];
  rawText: string;
  sourceFile: string | null;
  extractionType: string | null;
};

type CanonicalDataset = {
  datasetVersion: string;
  generatedAt: string;
  totalQuestions: number;
  papers: number;
  questions: CanonicalQuestion[];
};

const CLASSIFIED_DIRECTORY = path.resolve(process.cwd(), "data/raw/CS/question_papers/classified");

const OUTPUT_DIRECTORY = path.resolve(process.cwd(), "data/raw/CS/question_papers/canonical");

const OUTPUT_FILE = path.join(OUTPUT_DIRECTORY, "allQuestions.json");

function normalizeQuestionType(value: unknown): QuestionType {
  if (value === "MCQ" || value === "MSQ" || value === "NAT" || value === "UNKNOWN") {
    return value;
  }

  return "UNKNOWN";
}

function getSafeYear(paper: ClassifiedPaper, fileName: string): number {
  if (typeof paper.year === "number" && Number.isInteger(paper.year)) {
    return paper.year;
  }

  const match = fileName.match(/\b(20\d{2})\b/);

  if (match) {
    return Number(match[1]);
  }

  throw new Error(`Unable to determine year for ${fileName}.`);
}

function getSafePaper(paper: ClassifiedPaper, fileName: string): string {
  /*
   * CS1 / CS2 must be resolved from the source filename
   * because older metadata may contain only "CS".
   *
   * Example:
   *   2024_CS1_questions.json -> CS1
   *   2024_CS2_questions.json -> CS2
   */

  if (fileName.includes("CS1")) {
    return "CS1";
  }

  if (fileName.includes("CS2")) {
    return "CS2";
  }

  if (typeof paper.paper === "string" && paper.paper.trim().length > 0) {
    return paper.paper.trim();
  }

  return "CS";
}

function buildQuestionId(year: number, paper: string, questionNumber: number): string {
  return `GATE-${year}-${paper}-Q${questionNumber}`;
}

function convertQuestion(
  paper: ClassifiedPaper,
  question: ClassifiedQuestion,
  fileName: string,
): CanonicalQuestion {
  const year = getSafeYear(paper, fileName);

  const paperName = getSafePaper(paper, fileName);

  return {
    questionId: buildQuestionId(year, paperName, question.questionNumber),
    exam:
      typeof paper.exam === "string" && paper.exam.trim().length > 0 ? paper.exam.trim() : "GATE",
    year,
    paper: paperName,
    questionNumber: question.questionNumber,
    questionType: normalizeQuestionType(question.questionType),
    questionText: typeof question.questionText === "string" ? question.questionText : null,
    options: Array.isArray(question.options) ? question.options : [],
    rawText: typeof question.rawText === "string" ? question.rawText : "",
    sourceFile: typeof paper.sourceFile === "string" ? paper.sourceFile : null,
    extractionType: typeof paper.extractionType === "string" ? paper.extractionType : null,
  };
}

function main(): void {
  if (!fs.existsSync(CLASSIFIED_DIRECTORY)) {
    throw new Error(`Classified directory does not exist:\n${CLASSIFIED_DIRECTORY}`);
  }

  fs.mkdirSync(OUTPUT_DIRECTORY, {
    recursive: true,
  });

  const files = fs
    .readdirSync(CLASSIFIED_DIRECTORY)
    .filter((fileName) => fileName.endsWith(".json"))
    .sort();

  const canonicalQuestions: CanonicalQuestion[] = [];

  const seenQuestionIds = new Set<string>();

  let papersProcessed = 0;

  for (const fileName of files) {
    const filePath = path.join(CLASSIFIED_DIRECTORY, fileName);

    const raw = fs.readFileSync(filePath, "utf8");

    const parsed = JSON.parse(raw) as ClassifiedPaper;

    if (!Array.isArray(parsed.questions)) {
      console.warn(`Skipping ${fileName}: no questions array.`);
      continue;
    }

    papersProcessed += 1;

    for (const question of parsed.questions) {
      if (
        typeof question.questionNumber !== "number" ||
        !Number.isInteger(question.questionNumber)
      ) {
        console.warn(`Skipping invalid question number in ${fileName}.`);

        continue;
      }

      const canonicalQuestion = convertQuestion(parsed, question, fileName);

      if (seenQuestionIds.has(canonicalQuestion.questionId)) {
        throw new Error(`Duplicate questionId detected: ${canonicalQuestion.questionId}`);
      }

      seenQuestionIds.add(canonicalQuestion.questionId);

      canonicalQuestions.push(canonicalQuestion);
    }
  }

  canonicalQuestions.sort(
    (a, b) =>
      a.year - b.year || a.paper.localeCompare(b.paper) || a.questionNumber - b.questionNumber,
  );

  const dataset: CanonicalDataset = {
    datasetVersion: "1.0.0",
    generatedAt: new Date().toISOString(),
    totalQuestions: canonicalQuestions.length,
    papers: papersProcessed,
    questions: canonicalQuestions,
  };

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(dataset, null, 2), "utf8");

  console.log("");
  console.log("========================================");
  console.log("CANONICAL DATASET BUILDER");
  console.log("========================================");
  console.log(`Papers processed : ${papersProcessed}`);
  console.log(`Questions        : ${canonicalQuestions.length}`);
  console.log(`Output           : ${OUTPUT_FILE}`);
  console.log("");
}

main();
