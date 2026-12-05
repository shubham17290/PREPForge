import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/__tests__/**/*.test.ts"],
    // Repoints DATABASE_URL at TEST_DATABASE_URL (or an unroutable sentinel)
    // before every test file, so no test can ever reach the real database.
    setupFiles: ["src/__tests__/setup/isolate-db.ts"],
    testTimeout: 30000,
    // Remote-DB integration suite: beforeAll/afterAll hooks run several
    // round-trips (and PBKDF2 user seeding) against the pooled Neon endpoint,
    // so vitest's 10s default hook timeout is too small for them.
    hookTimeout: 120000,
    // Both integration suites share ONE database and content-integrity performs
    // sweeps of its fixture rows, so test FILES must not interleave. Keeping it
    // serial also avoids pool starvation on the pooled Neon endpoint.
    fileParallelism: false,
  },
});
