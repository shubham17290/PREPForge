import { describe, expect, it } from "vitest";
import { summarizeCspReport } from "../api/csp-report/csp-report.routes";

describe("summarizeCspReport", () => {
  it("extracts fields from the application/csp-report envelope", () => {
    const summary = summarizeCspReport({
      "csp-report": {
        "document-uri": "https://prepforge.app/practice/abc",
        "blocked-uri": "https://evil.example/x.js",
        "violated-directive": "script-src",
        "effective-directive": "script-src-elem",
        "line-number": 42,
      },
    });
    expect(summary.documentUri).toBe("https://prepforge.app/practice/abc");
    expect(summary.blockedUri).toBe("https://evil.example/x.js");
    expect(summary.violatedDirective).toBe("script-src");
    expect(summary.effectiveDirective).toBe("script-src-elem");
  });

  it("tolerates bare objects, control characters, and junk input", () => {
    expect(summarizeCspReport(null)).toEqual({});
    expect(summarizeCspReport("not json")).toEqual({});
    expect(summarizeCspReport({})).toEqual({});
    const summary = summarizeCspReport({
      "csp-report": { "document-uri": "https://a.example/\u0000\u000aforged-line\u001b" },
    });
    expect(summary.documentUri).not.toContain("\u000a");
    expect(summary.documentUri).not.toContain("\u0000");
    expect(summary.documentUri).not.toContain("\u001b");
  });

  it("truncates oversized field values", () => {
    const summary = summarizeCspReport({
      "csp-report": { "blocked-uri": "x".repeat(1000), "violated-directive": "img-src" },
    });
    expect(summary.blockedUri).toHaveLength(200);
    expect(summary.violatedDirective).toBe("img-src");
  });
});
