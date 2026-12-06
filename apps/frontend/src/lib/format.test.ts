import { describe, expect, it } from "vitest";
import {
  formatAccuracy,
  formatClock,
  formatDate,
  formatDateTime,
  formatDuration,
  formatMarks,
  formatNumber,
  formatPercent,
  formatRatioPercent,
  formatRelative,
  formatSeconds,
  initials,
  truncate,
} from "./format";

describe("format — dates are null-safe and never throw", () => {
  it("returns em-dash for null, empty, or invalid dates", () => {
    for (const bad of [null, undefined, "", "not-a-date", "2026-99-99T99:99:99Z", Number.NaN]) {
      expect(() => formatDate(bad)).not.toThrow();
      expect(() => formatDateTime(bad)).not.toThrow();
      expect(() => formatRelative(bad)).not.toThrow();
      expect(formatDate(bad)).toBe("—");
      expect(formatDateTime(bad)).toBe("—");
      expect(formatRelative(bad)).toBe("—");
    }
  });

  it("formats valid ISO timestamps in en-IN without crashing", () => {
    expect(formatDate("2026-01-12T10:00:00.000Z")).toMatch(/12 Jan 2026/);
    expect(formatDateTime("2026-01-12T10:00:00.000Z")).toContain("2026");
  });
});

describe("format — accuracy, ratios & marks", () => {
  it("formatAccuracy expects a 0..1 ratio and clamps out-of-range values", () => {
    expect(formatAccuracy(0.725)).toBe("73%");
    expect(formatAccuracy(0)).toBe("0%");
    expect(formatAccuracy(1)).toBe("100%");
    expect(formatAccuracy(1.4)).toBe("100%");
    expect(formatAccuracy(-0.2)).toBe("0%");
    expect(formatAccuracy(null)).toBe("—");
    expect(formatAccuracy(Number.NaN)).toBe("—");
  });

  it("distinguishes raw percentages from ratio percentages", () => {
    expect(formatPercent(72.5)).toBe("72.5%");
    expect(formatRatioPercent(0.725)).toBe("72.5%");
  });

  it("formatMarks preserves net-negative 1/3 penalties and never emits -0", () => {
    expect(formatMarks(2)).toBe("2");
    expect(formatMarks(-1 / 3)).toBe("-0.33");
    expect(formatMarks(1.5)).toBe("1.5");
    expect(formatMarks(1.25)).toBe("1.25");
    expect(formatMarks(-0.0001)).toBe("0");
    expect(formatMarks(null)).toBe("0");
    expect(formatMarks("abc")).toBe("0");
  });

  it("formatNumber uses en-IN grouping and handles null/empty strings", () => {
    expect(formatNumber(1248)).toBe("1,248");
    expect(formatNumber(1234567)).toBe("12,34,567");
    expect(formatNumber("")).toBe("—");
    expect(formatNumber(null)).toBe("—");
  });
});

describe("format — durations & exam clock", () => {
  it("formats exam clocks as MM:SS and H:MM:SS", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(59)).toBe("00:59");
    expect(formatClock(60)).toBe("01:00");
    expect(formatClock(3661)).toBe("1:01:01");
    expect(formatClock(-5)).toBe("00:00");
    expect(formatClock(null)).toBe("00:00");
  });

  it("formats average seconds and compact durations", () => {
    expect(formatSeconds(45)).toBe("45s");
    expect(formatSeconds(90)).toBe("1m 30s");
    expect(formatSeconds(null)).toBe("—");
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(312)).toBe("5m 12s");
    expect(formatDuration(4980)).toBe("1h 23m");
  });
});

describe("format — text helpers", () => {
  it("truncates with ellipsis and derives initials", () => {
    expect(truncate("hello world", 8)).toBe("hello w…");
    expect(truncate("short", 8)).toBe("short");
    expect(initials("Ada Lovelace")).toBe("AL");
    expect(initials("  ")).toBe("?");
  });
});
