import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    testTimeout: 10_000,
    coverage: {
      provider: "v8",
      reporter: ["text-summary"],
      // Pure client-side logic modules covered by the unit suite must not regress.
      include: [
        "src/lib/query-cache.ts",
        "src/lib/auth-channel.ts",
        "src/lib/csp.ts",
        "src/lib/redirect.ts",
        "src/lib/route-progress-store.ts",
        "src/lib/format.ts",
        "src/features/auth/auth-errors.ts",
        "src/features/practice/exam-save-queue.ts",
      ],
      thresholds: {
        statements: 60,
        branches: 50,
        functions: 60,
        lines: 60,
      },
    },
  },
});
