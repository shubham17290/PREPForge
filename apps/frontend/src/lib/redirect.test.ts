import { describe, expect, it } from "vitest";
import { safeNext } from "./redirect";

describe("safeNext", () => {
  it("preserves valid same-origin paths with query strings and hashes", () => {
    expect(safeNext("/dashboard")).toBe("/dashboard");
    expect(safeNext("/practice?mode=topic&subject_id=abc-123&timed=true")).toBe(
      "/practice?mode=topic&subject_id=abc-123&timed=true",
    );
    expect(safeNext("/subjects/123/topics#top")).toBe("/subjects/123/topics#top");
  });

  it("falls back to /dashboard for empty, null, or non-path inputs", () => {
    for (const raw of [
      null,
      undefined,
      "",
      "dashboard",
      "https://evil.com",
      "javascript:alert(1)",
      "data:text/html,x",
    ]) {
      expect(safeNext(raw)).toBe("/dashboard");
    }
  });

  it("blocks protocol-relative and backslash open-redirect bypasses", () => {
    const attacks = [
      "//evil.com",
      "///evil.com",
      "/\\evil.com",
      "/\\\\evil.com",
      "\\/evil.com",
      "/\tevil.com",
      "/\nevil.com",
      "/\revil.com",
      "/ /evil.com",
      "/%09/evil.com",
      "/\u0000/evil.com",
      "/\u007fevil.com",
    ];
    for (const attack of attacks) {
      expect(safeNext(attack), attack).toBe("/dashboard");
    }
  });

  it("keeps percent-encoded backslashes same-origin without decoding into an external host", () => {
    const result = safeNext("/%5cevil.com");
    expect(result.startsWith("/")).toBe(true);
    expect(result.startsWith("//")).toBe(false);
    expect(result.includes("\\")).toBe(false);
    expect(new URL(result, "https://prepforge.app").origin).toBe("https://prepforge.app");
  });

  it("prevents redirect loops back into /login and supports custom fallbacks", () => {
    expect(safeNext("/login")).toBe("/dashboard");
    expect(safeNext("/login?next=/dashboard")).toBe("/dashboard");
    expect(safeNext(null, "/")).toBe("/");
  });

  it("rejects excessively long redirect targets", () => {
    expect(safeNext(`/${"a".repeat(2_100)}`)).toBe("/dashboard");
  });
});
