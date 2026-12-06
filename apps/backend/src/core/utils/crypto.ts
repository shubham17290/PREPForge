// PHASE 8 — Crypto helpers: PBKDF2 password hashing + session tokens (Phase 3 §14.1, Phase 4 §5)
// Request handlers use the async variants (libuv threadpool) so 310k-iteration
// hashes never block the Node event loop under concurrent login/register traffic.
import { createHash, pbkdf2, pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { config } from "../config/env";

const pbkdf2Async = promisify(pbkdf2);

/** Hard ceiling on iterations read back from a stored hash (defence against a tampered row). */
const MAX_STORED_ITERATIONS = 5_000_000;
const HEX_RE = /^[0-9a-f]+$/i;

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

interface ParsedHash {
  iterations: number;
  salt: string;
  expected: Buffer;
}

function parseStoredHash(stored: string): ParsedHash | null {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return null;
  const iterations = Number(parts[1]);
  const salt = parts[2];
  const hex = parts[3];
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_STORED_ITERATIONS)
    return null;
  if (salt.length === 0 || salt.length > 128 || !HEX_RE.test(salt) || salt.length % 2 !== 0)
    return null;
  if (hex.length === 0 || hex.length > 256 || hex.length % 2 !== 0 || !HEX_RE.test(hex))
    return null;
  const expected = Buffer.from(hex, "hex");
  if (expected.length === 0) return null;
  return { iterations, salt, expected };
}

function format(iterations: number, salt: string, derived: Buffer): string {
  return `pbkdf2$${iterations}$${salt}$${derived.toString("hex")}`;
}

/**
 * Synchronous variant — blocks the event loop (~200 ms at 310k iterations).
 * Kept for scripts, seeds and tests; request handlers use hashPasswordAsync.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = pbkdf2Sync(
    password,
    salt,
    config.password.iterations,
    config.password.keyLength,
    config.password.digest,
  );
  return format(config.password.iterations, salt, derived);
}

/** Synchronous variant — see hashPassword. Request handlers use verifyPasswordAsync. */
export function verifyPassword(password: string, stored: string): boolean {
  const parsed = parseStoredHash(stored);
  if (!parsed) return false;
  const derived = pbkdf2Sync(
    password,
    parsed.salt,
    parsed.iterations,
    parsed.expected.length,
    config.password.digest,
  );
  return timingSafeEqual(derived, parsed.expected);
}

/** Non-blocking PBKDF2 (runs on the libuv thread pool). */
export async function hashPasswordAsync(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = await pbkdf2Async(
    password,
    salt,
    config.password.iterations,
    config.password.keyLength,
    config.password.digest,
  );
  return format(config.password.iterations, salt, derived);
}

/** Non-blocking verification; same semantics as verifyPassword. */
export async function verifyPasswordAsync(password: string, stored: string): Promise<boolean> {
  const parsed = parseStoredHash(stored);
  if (!parsed) return false;
  const derived = await pbkdf2Async(
    password,
    parsed.salt,
    parsed.iterations,
    parsed.expected.length,
    config.password.digest,
  );
  return timingSafeEqual(derived, parsed.expected);
}

let dummyHash: Promise<string> | null = null;

/**
 * Burn the same PBKDF2 cost as a real verification when the account does not
 * exist, so login latency does not reveal whether an email is registered.
 * Always resolves false.
 */
export async function verifyAgainstDummyHash(password: string): Promise<false> {
  dummyHash ??= hashPasswordAsync(randomBytes(16).toString("hex"));
  await verifyPasswordAsync(password, await dummyHash);
  return false;
}

/** Opaque bearer value for the client; only its SHA-256 is persisted (Phase 3 sessions.token_hash). */
export function newSessionToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: sha256Hex(raw) };
}
