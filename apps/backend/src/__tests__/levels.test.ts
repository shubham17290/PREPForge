// G3 — Level curve pure unit tests (no DB).
import { describe, expect, it } from "vitest";
import { LEVEL_THRESHOLDS, MAX_LEVEL } from "../core/config/levels";
import { computeLevel } from "../core/services/gamification.service";

describe("G3 computeLevel — pure", () => {
  it("1. computeLevel(0) → L1, next = threshold[1]", () => {
    expect(computeLevel(0)).toEqual({
      level: 1,
      current_xp: 0,
      next_threshold_xp: LEVEL_THRESHOLDS[1],
    });
  });

  it("2. Exactly L2 threshold → L2", () => {
    const t = LEVEL_THRESHOLDS[1];
    const result = computeLevel(t);
    expect(result.level).toBe(2);
    expect(result.current_xp).toBe(0);
  });

  it("3. Just below L2 threshold → L1", () => {
    const result = computeLevel(LEVEL_THRESHOLDS[1] - 1);
    expect(result.level).toBe(1);
    expect(result.next_threshold_xp).toBe(LEVEL_THRESHOLDS[1]);
  });

  it("4. Just above L2 threshold → L2", () => {
    const result = computeLevel(LEVEL_THRESHOLDS[1] + 1);
    expect(result.level).toBe(2);
    expect(result.current_xp).toBe(1);
  });

  it("5. Mid-level boundaries (L5, L10, L15) → correct level", () => {
    expect(computeLevel(LEVEL_THRESHOLDS[4]).level).toBe(5);
    expect(computeLevel(LEVEL_THRESHOLDS[9]).level).toBe(10);
    expect(computeLevel(LEVEL_THRESHOLDS[14]).level).toBe(15);
  });

  it("6. Exactly L19 threshold → L19", () => {
    const result = computeLevel(LEVEL_THRESHOLDS[18]);
    expect(result.level).toBe(19);
    expect(result.next_threshold_xp).toBe(LEVEL_THRESHOLDS[19]);
  });

  it("7. Exactly L20 threshold → L20, next = null", () => {
    expect(computeLevel(LEVEL_THRESHOLDS[19])).toEqual({
      level: 20,
      current_xp: 0,
      next_threshold_xp: null,
    });
  });

  it("8. Above L20 threshold → L20, next = null", () => {
    const total = LEVEL_THRESHOLDS[19] + 5630;
    expect(computeLevel(total)).toEqual({
      level: 20,
      current_xp: 5630,
      next_threshold_xp: null,
    });
  });

  it("9. computeLevel(-5) → clamped to L1", () => {
    expect(computeLevel(-5)).toEqual({
      level: 1,
      current_xp: 0,
      next_threshold_xp: LEVEL_THRESHOLDS[1],
    });
  });

  it("10. current_xp at level start = 0", () => {
    expect(computeLevel(LEVEL_THRESHOLDS[2]).current_xp).toBe(0);
  });

  it("11. current_xp just after start = 1", () => {
    expect(computeLevel(LEVEL_THRESHOLDS[2] + 1).current_xp).toBe(1);
  });

  it("12. current_xp just before next = delta - 1", () => {
    const start = LEVEL_THRESHOLDS[2];
    const next = LEVEL_THRESHOLDS[3];
    expect(computeLevel(next - 1)).toEqual({
      level: 3,
      current_xp: next - start - 1,
      next_threshold_xp: next,
    });
  });

  it("13. LEVEL_THRESHOLDS monotonically increasing", () => {
    for (let i = 1; i < LEVEL_THRESHOLDS.length; i++) {
      expect(LEVEL_THRESHOLDS[i]).toBeGreaterThan(LEVEL_THRESHOLDS[i - 1]);
    }
  });

  it("14. LEVEL_THRESHOLDS[0] === 0", () => {
    expect(LEVEL_THRESHOLDS[0]).toBe(0);
  });

  it("15. LEVEL_THRESHOLDS.length === 20", () => {
    expect(LEVEL_THRESHOLDS.length).toBe(20);
    expect(MAX_LEVEL).toBe(20);
  });
});
