// Unit tests for NAT answer-key mapping in the PYQ importer (no DB access).
import { describe, expect, it } from "vitest";
import { mapNumericAnswers, parseNumericRange } from "../ingestion/pyq-importer";
import type { StagedQuestion } from "../ingestion/staging";

function staged(answer: StagedQuestion["answer"]): StagedQuestion {
  return { answer } as StagedQuestion;
}

describe("parseNumericRange", () => {
  it.each([
    ["2.30 to 2.40", { min: 2.3, max: 2.4 }],
    ["2.30 - 2.40", { min: 2.3, max: 2.4 }],
    ["2.30–2.40", { min: 2.3, max: 2.4 }],
    ["10 : 12", { min: 10, max: 12 }],
    ["-1.5 to -0.5", { min: -1.5, max: -0.5 }],
    ["5 to 3", { min: 3, max: 5 }],
  ])("parses %s", (input, expected) => {
    expect(parseNumericRange(input)).toEqual(expected);
  });

  it("accepts two-element arrays of numbers or numeric strings", () => {
    expect(parseNumericRange([1, 2])).toEqual({ min: 1, max: 2 });
    expect(parseNumericRange(["0.25", "0.27"])).toEqual({ min: 0.25, max: 0.27 });
  });

  it.each([["abc"], ["1 to"], [""], [[1]], [[1, null]], [[" ", 2]], [null], [42]])(
    "rejects %j",
    (input) => {
      expect(parseNumericRange(input)).toBeNull();
    },
  );
});

describe("mapNumericAnswers", () => {
  it("maps a single numeric answer", () => {
    expect(mapNumericAnswers(staged({ type: "numeric", value: "12.5", raw_text: "12.5" }))).toEqual(
      [{ numericValue: 12.5 }],
    );
  });

  it("stores a numeric_range as midpoint ± half-width", () => {
    const [key] = mapNumericAnswers(
      staged({ type: "numeric_range", value: "2.30 to 2.40", raw_text: "" }),
    );
    expect(key.numericValue).toBeCloseTo(2.35, 12);
    expect(key.toleranceAbs).toBeCloseTo(0.05, 12);
  });

  it("keeps a legitimate zero but never turns a blank into zero", () => {
    expect(mapNumericAnswers(staged({ type: "numeric", value: 0, raw_text: "0" }))).toEqual([
      { numericValue: 0 },
    ]);
    expect(mapNumericAnswers(staged({ type: "numeric", value: null, raw_text: "" }))).toEqual([]);
    expect(mapNumericAnswers(staged({ type: "numeric", value: "  ", raw_text: "" }))).toEqual([]);
    expect(mapNumericAnswers(staged({ type: "numeric", value: "n/a", raw_text: "" }))).toEqual([]);
  });

  it("ignores non-numeric answer types and missing answers", () => {
    expect(mapNumericAnswers(staged({ type: "option", value: "A", raw_text: "A" }))).toEqual([]);
    expect(mapNumericAnswers(staged(null))).toEqual([]);
    expect(
      mapNumericAnswers(staged({ type: "numeric_range", value: "garbage", raw_text: "" })),
    ).toEqual([]);
  });
});
