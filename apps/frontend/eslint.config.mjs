import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated Playwright artifacts (git-ignored); linting them made
    // `npm run lint` fail after any local E2E run.
    "playwright-report/**",
    "test-results/**",
  ]),
]);
