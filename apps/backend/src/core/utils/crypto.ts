// PHASE 8 — Crypto helpers: PBKDF2 password hashing + session tokens (Phase 3 §14.1, Phase 4 §5)
// Uses async `crypto.pbkdf2` (libuv threadpool) so 310k-iteration hashes never
// block the Node event loop under concurrent login/register traffic.
import { createHash, randomBytes, pbkdf2, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { config } from "../config/env";

const pbkdf2Async = promisify(pbkdf2);
const MAX_VERIFY_ITERATIONS = 2_000_000;
const HEX_RE = /^[0-9a-f]+$/i;

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = await pbkdf2Async(
    password,
    salt,
    config.password.iterations,
    config.password.keyLength,
    config.password.digest,
  );
  return `pbkdf2$${config.password.iterations}$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  const salt = parts[2];
  const hex = parts[3];
  if (
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > MAX_VERIFY_ITERATIONS ||
    salt.length === 0 ||
    salt.length > 128 ||
    hex.length === 0 ||
    hex.length % 2 !== 0 ||
    hex.length > 256 ||
    !HEX_RE.test(hex)
  ) {
    return false;
  }
  const expected = Buffer.from(hex, "hex");
  const derived = await pbkdf2Async(password, salt, iterations, expected.length, config.password.digest);
  return timingSafeEqual(derived, expected);
}

/** Opaque bearer value for the client; only its SHA-256 is persisted (Phase 3 sessions.token_hash). */
export function newSessionToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: sha256Hex(raw) };
}
