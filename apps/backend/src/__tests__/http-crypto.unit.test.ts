// Unit tests for cookie parsing and password hashing helpers (no DB access).
import { describe, expect, it } from "vitest";
import { MAX_PAGE, pageParams, parseCookies } from "../core/utils/http";
import {
  hashPassword,
  hashPasswordAsync,
  newSessionToken,
  sha256Hex,
  verifyAgainstDummyHash,
  verifyPassword,
  verifyPasswordAsync,
} from "../core/utils/crypto";

describe("parseCookies", () => {
  it("parses and decodes multiple cookies", () => {
    expect(parseCookies("a=1; b=hello%20world; c=x=y")).toEqual({
      a: "1",
      b: "hello world",
      c: "x=y",
    });
  });

  it("returns an empty object for a missing header", () => {
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies("")).toEqual({});
  });

  it("does not throw on malformed percent-encoding in an unrelated cookie", () => {
    const parsed = parseCookies("tracking=%E0%A4%A; gate_pyq_session=abc123");
    expect(parsed.gate_pyq_session).toBe("abc123");
    expect(parsed.tracking).toBe("%E0%A4%A");
  });
});

describe("password hashing", () => {
  it("round-trips between sync and async variants", async () => {
    const syncHash = hashPassword("correct horse");
    const asyncHash = await hashPasswordAsync("correct horse");
    expect(syncHash).toMatch(/^pbkdf2\$\d+\$[0-9a-f]{32}\$[0-9a-f]+$/);
    expect(syncHash).not.toBe(asyncHash); // fresh salt each time
    expect(verifyPassword("correct horse", asyncHash)).toBe(true);
    expect(await verifyPasswordAsync("correct horse", syncHash)).toBe(true);
    expect(await verifyPasswordAsync("wrong horse", syncHash)).toBe(false);
  });

  it("rejects malformed and tampered hashes without throwing", async () => {
    for (const stored of [
      "",
      "plain",
      "pbkdf2$abc$salt$00",
      "bcrypt$1$salt$00",
      "pbkdf2$1$$00",
      "pbkdf2$999999999$salt$00",
    ]) {
      expect(verifyPassword("x", stored)).toBe(false);
      expect(await verifyPasswordAsync("x", stored)).toBe(false);
    }
  });

  it("verifyAgainstDummyHash always resolves false", async () => {
    expect(await verifyAgainstDummyHash("anything")).toBe(false);
    expect(await verifyAgainstDummyHash("")).toBe(false);
  });
});

describe("session tokens", () => {
  it("returns a random token and its SHA-256", () => {
    const first = newSessionToken();
    const second = newSessionToken();
    expect(first.raw).not.toBe(second.raw);
    expect(first.hash).toBe(sha256Hex(first.raw));
    expect(first.hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("pageParams", () => {
  it("clamps a huge page to MAX_PAGE instead of overflowing offset", () => {
    expect(pageParams("999999999", "100")).toEqual({ page: MAX_PAGE, pageSize: 100 });
    expect(pageParams("3", "20")).toEqual({ page: 3, pageSize: 20 });
    expect(pageParams("0", "9999").page).toBe(1);
    expect(pageParams(undefined, undefined).page).toBe(1);
  });
});
