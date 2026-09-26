import fs from "node:fs";
import path from "node:path";

import { createCanvas } from "@napi-rs/canvas";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { createWorker } from "tesseract.js";

// --------------------------------------------------
// Paths
// --------------------------------------------------

const pdfPath = path.resolve("data/raw/CS/question_papers/2007_CS.pdf");

const outputPath = path.resolve("data/raw/CS/question_papers/2007_ocr.txt");

// --------------------------------------------------
// Canvas Factory
// --------------------------------------------------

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

// --------------------------------------------------
// Main OCR pipeline
// --------------------------------------------------

async function extractPdfWithOCR(): Promise<void> {
  console.log("🚀 Starting PDF OCR pipeline...\n");

  // ------------------------------------------------
  // Validate PDF
  // ------------------------------------------------

  if (!fs.existsSync(pdfPath)) {
    throw new Error(`PDF file not found:\n${pdfPath}`);
  }

  console.log("1️⃣ PDF file found");

  // ------------------------------------------------
  // Read PDF
  // ------------------------------------------------

  const data = new Uint8Array(fs.readFileSync(pdfPath));

  console.log("2️⃣ PDF loaded into memory");

  // ------------------------------------------------
  // Canvas factory
  // ------------------------------------------------

  const canvasFactory = new NodeCanvasFactory();

  // ------------------------------------------------
  // Load PDF
  // ------------------------------------------------

  const loadingTask = pdfjsLib.getDocument({
    data,
    CanvasFactory: NodeCanvasFactory,
  });

  const pdf = await loadingTask.promise;

  console.log(`3️⃣ PDF loaded: ${pdf.numPages} pages`);

  // ------------------------------------------------
  // Start Tesseract
  // ------------------------------------------------

  console.log("4️⃣ Starting Tesseract OCR...");

  const worker = await createWorker("eng");

  console.log("✓ Tesseract ready\n");

  // ------------------------------------------------
  // OCR result
  // ------------------------------------------------

  const pages: string[] = [];

  try {
    // ----------------------------------------------
    // Process every page
    // ----------------------------------------------

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      console.log(`📄 Processing page ${pageNumber}/${pdf.numPages}...`);

      // --------------------------------------------
      // Get page
      // --------------------------------------------

      const page = await pdf.getPage(pageNumber);

      // --------------------------------------------
      // Render page
      // --------------------------------------------

      const scale = 2;

      const viewport = page.getViewport({
        scale,
      });

      const width = Math.ceil(viewport.width);
      const height = Math.ceil(viewport.height);

      const canvasAndContext = canvasFactory.create(width, height);

      const { canvas, context } = canvasAndContext;

      await page.render({
        canvasContext: context,
        viewport,
      }).promise;

      // --------------------------------------------
      // Convert canvas → PNG buffer
      // --------------------------------------------

      const imageBuffer = canvas.toBuffer("image/png");

      // --------------------------------------------
      // OCR
      // --------------------------------------------

      const result = await worker.recognize(imageBuffer);

      const text = result.data.text.trim();

      // --------------------------------------------
      // Store page text
      // --------------------------------------------

      pages.push(`\n\n========== PAGE ${pageNumber} ==========\n\n${text}`);

      console.log(`   ✓ OCR complete (${text.length} characters)`);

      // --------------------------------------------
      // Cleanup canvas
      // --------------------------------------------

      canvasFactory.destroy(canvasAndContext);

      await page.cleanup();
    }

    // ------------------------------------------------
    // Save OCR output
    // ------------------------------------------------

    const finalText = pages.join("");

    fs.writeFileSync(outputPath, finalText, "utf8");

    console.log("\n========================================");
    console.log("✅ OCR PIPELINE COMPLETED");
    console.log("========================================");
    console.log(`Pages processed : ${pdf.numPages}`);
    console.log(`Characters      : ${finalText.length}`);
    console.log(`Output          : ${outputPath}`);
  } finally {
    // ----------------------------------------------
    // Always terminate Tesseract
    // ----------------------------------------------

    await worker.terminate();

    console.log("✓ Tesseract worker terminated");
  }
}

// --------------------------------------------------
// Execute
// --------------------------------------------------

extractPdfWithOCR().catch((error: unknown) => {
  console.error("\n❌ OCR pipeline failed:");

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
