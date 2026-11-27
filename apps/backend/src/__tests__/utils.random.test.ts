// Item 6 — seeded shuffle: deterministic per seed, permutation-preserving,
// never mutates its input. Pure unit tests (no DB, no mocks).
import { describe, expect, it } from "vitest";
import { mulberry32, seededShuffle } from "../core/utils/random";

describe("mulberry32", () => {
  it("produces the same sequence for the same seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = [a(), a(), a(), a(), a()];
    const seqB = [b(), b(), b(), b(), b()];
    expect(seqA).toEqual(seqB);
  });

  it("produces different sequences for different seeds", () => {
    const a = mulberry32(42);
    const b = mulberry32(7);
    const seqA = [a(), a(), a(), a(), a()];
    const seqB = [b(), b(), b(), b(), b()];
    expect(seqA).not.toEqual(seqB);
  });

  it("produces values in [0, 1)", () => {
    const rand = mulberry32(123);
    for (let i = 0; i < 1000; i++) {
      const v = rand();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("seededShuffle", () => {
  const five = ["q-1", "q-2", "q-3", "q-4", "q-5"];

  it("is deterministic for a given seed (pinned order, seed 42)", () => {
    expect(seededShuffle(five, 42)).toEqual(["q-1", "q-5", "q-3", "q-2", "q-4"]);
    expect(seededShuffle(five, 42)).toEqual(seededShuffle(five, 42));
  });

  it("differs across seeds", () => {
    expect(seededShuffle(five, 42)).not.toEqual(seededShuffle(five, 7));
  });

  it("returns a permutation of its input (same elements, no loss or duplication)", () => {
    const shuffled = seededShuffle(five, 42);
    expect(shuffled).toHaveLength(five.length);
    expect([...shuffled].sort()).toEqual([...five].sort());
  });

  it("does not mutate its input", () => {
    const input = [...five];
    const snapshot = [...input];
    seededShuffle(input, 42);
    expect(input).toEqual(snapshot);
  });

  it("handles empty and single-item inputs", () => {
    expect(seededShuffle([], 42)).toEqual([]);
    expect(seededShuffle(["only"], 42)).toEqual(["only"]);
  });
});
