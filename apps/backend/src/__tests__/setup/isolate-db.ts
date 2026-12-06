// Vitest setup (runs before every test file is imported).
//
// Safety net: during a test run the application's Prisma singleton
// (src/core/repositories/prisma.ts) must never connect to the developer's
// DATABASE_URL, which a local `.env` may resolve to production Neon.
//
// - When TEST_DATABASE_URL is set, DATABASE_URL is pointed at it, so every
//   service/repository exercised by a test talks to the isolated database.
// - When it is not set, DATABASE_URL is pointed at an unroutable sentinel, so
//   any accidental real DB access fails fast instead of reaching production.
//
// The original value is preserved in PREPFORGE_ORIGINAL_DATABASE_URL so the
// helpers in ./helpers/test-db.ts can still refuse a TEST_DATABASE_URL that
// equals the real DATABASE_URL.

const UNSET_SENTINEL = "postgresql://test-database-url-not-set.invalid:5432/refuse";

function clean(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  let value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value.length > 0 ? value : undefined;
}

if (process.env.PREPFORGE_ORIGINAL_DATABASE_URL === undefined) {
  process.env.PREPFORGE_ORIGINAL_DATABASE_URL = process.env.DATABASE_URL ?? "";
}

const testUrl = clean(process.env.TEST_DATABASE_URL);
const originalUrl = clean(process.env.PREPFORGE_ORIGINAL_DATABASE_URL);

process.env.DATABASE_URL =
  testUrl !== undefined && testUrl !== originalUrl ? testUrl : UNSET_SENTINEL;
