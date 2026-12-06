// Load local `.env` files into process.env for `npm run dev` / `npm start`.
//
// - Variables already present in the environment always win (deploy
//   platforms, shells and CI are authoritative); files only fill gaps.
// - apps/backend/.env is read first, then the repository-root .env (the
//   location documented in .env.example).
// - Skipped under NODE_ENV=test: test runs must get their database settings
//   explicitly (see src/__tests__/setup/isolate-db.ts), never from a local
//   .env that may point at production.
import { existsSync } from "node:fs";
import path from "node:path";

type LoadEnvFile = (file: string) => void;

export function loadLocalEnvFiles(): void {
  if (process.env.NODE_ENV === "test") return;
  const loader = (process as unknown as { loadEnvFile?: LoadEnvFile }).loadEnvFile;
  if (typeof loader !== "function") return; // Node < 20.12 — rely on the real environment.

  // src/core/config (tsx) and dist/core/config (compiled) sit at the same depth.
  const backendRoot = path.resolve(__dirname, "..", "..", "..");
  const candidates = [
    path.join(backendRoot, ".env"),
    path.resolve(backendRoot, "..", "..", ".env"),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      loader.call(process, file);
    } catch (error) {
      console.warn(`[config] Could not read ${file}:`, error);
    }
  }
}

loadLocalEnvFiles();
