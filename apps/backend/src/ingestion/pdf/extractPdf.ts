import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

import { createCanvas } from "@napi-rs/canvas";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { createWorker } from "tesseract.js";

const require = createRequire(import.meta.url);

/* =========================================================
   PATHS
========================================================= */

const PDF_DIRECTORY = path.resolve("data/raw/CS/question_papers");

const OUTPUT_DIRECTORY = path.resolve("data/raw/CS/question_papers/extracted_text");

const PDFJS_ROOT = path.dirname(require.resolve("pdfjs-dist/package.json"));

const PDFJS_WASM_DIRECTORY = path.join(PDFJS_ROOT, "wasm");

const PDFJS_STANDARD_FONTS_DIRECTORY = path.join(PDFJS_ROOT, "standard_fonts");

/* =========================================================
   CONFIG
========================================================= */

const OCR_LANGUAGE = "eng";
const OCR_SCALE = 2;

const MIN_AVERAGE_CHARS_PER_PAGE = 80;
const MIN_ALPHABETIC_CHARACTERS = 1000;
const MIN_QUESTION_MARKERS = 5;

const MIN_OCR_CHARACTERS = 500;

/* =========================================================
   TYPES
========================================================= */

type ExtractionMode = "text" | "ocr";

type QualityStatus = "good" | "poor";

type TextExtractionResult = {
  pages: number;
  text: string;
};

type QualityReport = {
  status: QualityStatus;
  score: number;
  characters: number;
  alphabeticCharacters: number;
  averageCharactersPerPage: number;
  questionMarkers: number;
  reasons: string[];
};

type ProcessResult = {
  fileName: string;
  pages: number;
  mode: ExtractionMode;
  quality: QualityReport;
  outputFile: string;
};

type OCRResult = {
  pages: number;
  text: string;
  characters: number;
};

/* =========================================================
   CANVAS FACTORY
========================================================= */

class NodeCanvasFactory {
  create(width: number, height: number) {
    const canvas = createCanvas(width, height);

    return {
      canvas,
      context: canvas.getContext("2d"),
    };
  }

  reset(canvasAndContext: ReturnType<NodeCanvasFactory["create"]>, width: number, height: number) {
    canvasAndContext.canvas.width = width;
    canvasAndContext.canvas.height = height;
  }

  destroy(canvasAndContext: ReturnType<NodeCanvasFactory["create"]>) {
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
  }
}

/* =========================================================
   FILE URL HELPER
========================================================= */

function pathToFileUrl(filePath: string): string {
  const normalizedPath = path.resolve(filePath).replace(/\\/g, "/");

  /*
   * Always use "/" for URLs.
   * Never use Windows path.sep here.
   */

  if (normalizedPath.startsWith("/")) {
    return `file://${normalizedPath}/`;
  }

  return `file:///${normalizedPath}/`;
}

/* =========================================================
   PDF.JS OPTIONS
========================================================= */

function getPdfDocumentOptions(data: Uint8Array) {
  return {
    data,

    /*
     * Explicit PDF.js WASM directory.
     *
     * Important:
     * These are URL strings, not Windows filesystem paths.
     */

    wasmUrl: pathToFileUrl(PDFJS_WASM_DIRECTORY),

    standardFontDataUrl: pathToFileUrl(PDFJS_STANDARD_FONTS_DIRECTORY),

    CanvasFactory: NodeCanvasFactory,
  };
}

/* =========================================================
   FILE HELPERS
========================================================= */

function isPdfFile(fileName: string): boolean {
  return fileName.toLowerCase().endsWith(".pdf");
}

function getTextOutputPath(fileName: string): string {
  const outputFileName = fileName.replace(/\.pdf$/i, "_text.txt");

  return path.join(OUTPUT_DIRECTORY, outputFileName);
}

function getOcrOutputPath(fileName: string): string {
  const outputFileName = fileName.replace(/\.pdf$/i, "_ocr.txt");

  return path.join(OUTPUT_DIRECTORY, outputFileName);
}

/* =========================================================
   TEXT EXTRACTION
========================================================= */

async function extractTextFromPdf(pdfPath: string): Promise<TextExtractionResult> {
  const data = new Uint8Array(fs.readFileSync(pdfPath));

  const loadingTask = pdfjsLib.getDocument(getPdfDocumentOptions(data));

  const pdf = await loadingTask.promise;

  const pageTexts: string[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);

    const textContent = await page.getTextContent();

    const pageText = textContent.items
      .map((item) => {
        if ("str" in item && typeof item.str === "string") {
          return item.str;
        }

        return "";
      })
      .join(" ")
      .trim();

    pageTexts.push(`========== PAGE ${pageNumber} ==========\n${pageText}`);

    page.cleanup();
  }

  return {
    pages: pdf.numPages,
    text: pageTexts.join("\n\n"),
  };
}

/* =========================================================
   QUALITY ANALYSIS
========================================================= */

function countAlphabeticCharacters(text: string): number {
  const matches = text.match(/[A-Za-z]/g);

  return matches?.length ?? 0;
}

function countQuestionMarkers(text: string): number {
  const matches = text.match(/(?:^|\s)(?:Q\.?\s*\d{1,3}|QUESTION\s+\d{1,3})(?=\s|[.:)]|$)/gim);

  return matches?.length ?? 0;
}

function evaluateTextQuality(text: string, pages: number): QualityReport {
  const characters = text.replace(/\s/g, "").length;

  const alphabeticCharacters = countAlphabeticCharacters(text);

  const averageCharactersPerPage = pages > 0 ? characters / pages : 0;

  const questionMarkers = countQuestionMarkers(text);

  let score = 0;

  const reasons: string[] = [];

  if (averageCharactersPerPage >= MIN_AVERAGE_CHARS_PER_PAGE) {
    score += 2;
  } else {
    reasons.push(`Low average text density (${averageCharactersPerPage.toFixed(1)} chars/page)`);
  }

  if (alphabeticCharacters >= MIN_ALPHABETIC_CHARACTERS) {
    score += 2;
  } else {
    reasons.push(`Low alphabetic content (${alphabeticCharacters} characters)`);
  }

  if (questionMarkers >= MIN_QUESTION_MARKERS) {
    score += 2;
  } else {
    reasons.push(`Too few question markers detected (${questionMarkers})`);
  }

  const status: QualityStatus = score >= 4 ? "good" : "poor";

  if (status === "good") {
    reasons.push("PDF.js extraction appears usable");
  } else {
    reasons.push("PDF.js extraction appears incomplete; OCR fallback required");
  }

  return {
    status,
    score,
    characters,
    alphabeticCharacters,
    averageCharactersPerPage,
    questionMarkers,
    reasons,
  };
}

/* =========================================================
   PAGE RENDERING
========================================================= */

async function renderPageToPng(
  pdf: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  canvasFactory: NodeCanvasFactory
): Promise<Buffer> {
  const page = await pdf.getPage(pageNumber);

  try {
    const viewport = page.getViewport({
      scale: OCR_SCALE,
    });

    const width = Math.ceil(viewport.width);

    const height = Math.ceil(viewport.height);

    const canvasAndContext = canvasFactory.create(width, height);

    const { canvas, context } = canvasAndContext;

    try {
      await page.render({
        canvasContext: context,
        viewport,
      }).promise;

      return canvas.toBuffer("image/png");
    } finally {
      canvasFactory.destroy(canvasAndContext);
    }
  } finally {
    page.cleanup();
  }
}

/* =========================================================
   OCR
========================================================= */

async function ocrPdf(pdfPath: string): Promise<OCRResult> {
  console.log("   🔍 Starting OCR...");

  const data = new Uint8Array(fs.readFileSync(pdfPath));

  const loadingTask = pdfjsLib.getDocument(getPdfDocumentOptions(data));

  const pdf = await loadingTask.promise;

  const canvasFactory = new NodeCanvasFactory();

  const worker = await createWorker(OCR_LANGUAGE);

  const pageTexts: string[] = [];

  let failedPages = 0;

  try {
    console.log("   ✓ Tesseract ready");

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      console.log(`   📄 OCR page ${pageNumber}/${pdf.numPages}...`);

      try {
        const imageBuffer = await renderPageToPng(pdf, pageNumber, canvasFactory);

        const result = await worker.recognize(imageBuffer);

        const pageText = result.data.text.trim();

        pageTexts.push(`========== PAGE ${pageNumber} ==========\n${pageText}`);

        console.log(`      ✓ ${pageText.length} characters`);
      } catch (error: unknown) {
        failedPages++;

        console.error(`      ❌ Page ${pageNumber} OCR failed`);

        if (error instanceof Error) {
          console.error(`         ${error.message}`);
        } else {
          console.error(`         ${String(error)}`);
        }

        pageTexts.push(`========== PAGE ${pageNumber} ==========\n[OCR FAILED]`);
      }
    }
  } finally {
    await worker.terminate();

    console.log("   ✓ Tesseract worker terminated");
  }

  const text = pageTexts.join("\n\n");

  const characters = text.replace(/\s/g, "").replace(/\[OCR FAILED\]/g, "").length;

  if (characters < MIN_OCR_CHARACTERS) {
    throw new Error(
      `OCR produced insufficient text (${characters} characters). Failed pages: ${failedPages}/${pdf.numPages}`
    );
  }

  if (failedPages > 0) {
    console.warn(`   ⚠️ OCR completed with ${failedPages} failed page(s)`);
  }

  return {
    pages: pdf.numPages,
    text,
    characters,
  };
}

/* =========================================================
   PROCESS ONE PDF
========================================================= */

async function processPdf(fileName: string): Promise<ProcessResult> {
  const pdfPath = path.join(PDF_DIRECTORY, fileName);

  console.log("\n----------------------------------------");

  console.log(`📄 Processing: ${fileName}`);

  console.log("----------------------------------------");

  console.log("   1️⃣ Trying PDF.js text extraction...");

  const textResult = await extractTextFromPdf(pdfPath);

  const quality = evaluateTextQuality(textResult.text, textResult.pages);

  console.log(`   Pages                : ${textResult.pages}`);

  console.log(`   Characters           : ${quality.characters}`);

  console.log(`   Alphabetic characters: ${quality.alphabeticCharacters}`);

  console.log(`   Avg chars/page       : ${quality.averageCharactersPerPage.toFixed(1)}`);

  console.log(`   Question markers     : ${quality.questionMarkers}`);

  console.log(`   Quality score        : ${quality.score}/6`);

  console.log(`   Quality status       : ${quality.status.toUpperCase()}`);

  /* =======================================================
     GOOD TEXT EXTRACTION
  ======================================================= */

  if (quality.status === "good") {
    const outputPath = getTextOutputPath(fileName);

    fs.writeFileSync(outputPath, textResult.text, "utf-8");

    console.log("   ✅ Using PDF.js text extraction");

    console.log(`   Output               : ${outputPath}`);

    return {
      fileName,
      pages: textResult.pages,
      mode: "text",
      quality,
      outputFile: outputPath,
    };
  }

  /* =======================================================
     OCR FALLBACK
  ======================================================= */

  console.log("\n   ⚠️ PDF.js extraction quality is poor.");

  for (const reason of quality.reasons) {
    console.log(`      - ${reason}`);
  }

  try {
    const ocrResult = await ocrPdf(pdfPath);

    const outputPath = getOcrOutputPath(fileName);

    fs.writeFileSync(outputPath, ocrResult.text, "utf-8");

    console.log("\n   ✅ Using OCR extraction");

    console.log(`   OCR characters       : ${ocrResult.characters}`);

    console.log(`   Output               : ${outputPath}`);

    return {
      fileName,
      pages: ocrResult.pages,
      mode: "ocr",
      quality,
      outputFile: outputPath,
    };
  } catch (error: unknown) {
    console.error("\n   ❌ OCR fallback failed");

    if (error instanceof Error) {
      console.error(`   Reason: ${error.message}`);
    } else {
      console.error(`   Reason: ${String(error)}`);
    }

    /*
     * Do not create an OCR output file
     * when OCR actually failed.
     */

    throw error;
  }
}

/* =========================================================
   MAIN
========================================================= */

async function main(): Promise<void> {
  console.log("\n========================================");

  console.log("🚀 GATE CS PDF EXTRACTION PIPELINE");

  console.log("========================================\n");

  console.log(`PDF.js root: ${PDFJS_ROOT}`);

  console.log(`WASM directory: ${PDFJS_WASM_DIRECTORY}`);

  console.log(`Standard fonts: ${PDFJS_STANDARD_FONTS_DIRECTORY}\n`);

  if (!fs.existsSync(PDF_DIRECTORY)) {
    throw new Error(`PDF directory not found: ${PDF_DIRECTORY}`);
  }

  fs.mkdirSync(OUTPUT_DIRECTORY, {
    recursive: true,
  });

  const pdfFiles = fs.readdirSync(PDF_DIRECTORY).filter(isPdfFile).sort();

  if (pdfFiles.length === 0) {
    throw new Error(`No PDF files found in: ${PDF_DIRECTORY}`);
  }

  console.log(`Found ${pdfFiles.length} PDF files.\n`);

  const results: ProcessResult[] = [];

  const failedFiles: {
    fileName: string;
    error: string;
  }[] = [];

  for (const fileName of pdfFiles) {
    try {
      const result = await processPdf(fileName);

      results.push(result);
    } catch (error: unknown) {
      let message = String(error);

      if (error instanceof Error) {
        message = error.message;
      }

      console.error(`\n❌ Failed: ${fileName}`);

      console.error(`   ${message}`);

      failedFiles.push({
        fileName,
        error: message,
      });
    }
  }

  /* =======================================================
     SUMMARY
  ======================================================= */

  const textResults = results.filter((result) => result.mode === "text");

  const ocrResults = results.filter((result) => result.mode === "ocr");

  console.log("\n========================================");

  console.log("📊 EXTRACTION SUMMARY");

  console.log("========================================\n");

  console.log(`PDF files found       : ${pdfFiles.length}`);

  console.log(`Successfully processed: ${results.length}`);

  console.log(`Text extraction       : ${textResults.length}`);

  console.log(`OCR extraction        : ${ocrResults.length}`);

  console.log(`Failed                : ${failedFiles.length}`);

  console.log("\n----------------------------------------");

  console.log("TEXT EXTRACTION");

  console.log("----------------------------------------");

  if (textResults.length === 0) {
    console.log("None");
  } else {
    for (const result of textResults) {
      console.log(
        `✓ ${result.fileName} | score ${result.quality.score}/6 | ${result.quality.characters} chars`
      );
    }
  }

  console.log("\n----------------------------------------");

  console.log("OCR EXTRACTION");

  console.log("----------------------------------------");

  if (ocrResults.length === 0) {
    console.log("None");
  } else {
    for (const result of ocrResults) {
      console.log(`✓ ${result.fileName} | PDF.js score ${result.quality.score}/6`);
    }
  }

  console.log("\n----------------------------------------");

  console.log("FAILED FILES");

  console.log("----------------------------------------");

  if (failedFiles.length === 0) {
    console.log("None");
  } else {
    for (const failed of failedFiles) {
      console.log(`❌ ${failed.fileName}`);

      console.log(`   ${failed.error}`);
    }
  }

  console.log("\n========================================");

  console.log("✅ EXTRACTION PIPELINE COMPLETED");

  console.log("========================================\n");
}

/* =========================================================
   START
========================================================= */

main().catch((error: unknown) => {
  console.error("\n❌ EXTRACTION PIPELINE FAILED");

  if (error instanceof Error) {
    console.error(`Message: ${error.message}`);

    if (error.stack) {
      console.error("\nStack:");

      console.error(error.stack);
    }
  } else {
    console.error(error);
  }

  process.exitCode = 1;
});
