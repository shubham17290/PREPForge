// G3 — Level curve (domain constants, not env-driven).
// PLACEHOLDER — L1–L20 rough ~doubling curve, soft cap 20.
// Not final product values. Tune post-playtest.
// Per 2D-C Decision 10: levels are implementation-config, not spec.

/** Cumulative XP required to reach each level. Index 0 = L1 = 0. */
export const LEVEL_THRESHOLDS: readonly number[] = [
  0, // L1
  50, // L2
  120, // L3
  210, // L4
  320, // L5
  450, // L6
  600, // L7
  770, // L8
  960, // L9
  1170, // L10
  1400, // L11
  1650, // L12
  1920, // L13
  2210, // L14
  2520, // L15
  2850, // L16
  3200, // L17
  3570, // L18
  3960, // L19
  4370, // L20
] as const;

/** Soft-cap max level (= 20). */
export const MAX_LEVEL = LEVEL_THRESHOLDS.length;
