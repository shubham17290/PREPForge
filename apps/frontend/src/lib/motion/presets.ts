// src/lib/motion/presets.ts
export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_OUT_QUINT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const DURATION = {
  hover: 0.18,
  fast: 0.24,
  base: 0.32,
  reveal: 0.55,
  slow: 0.9,
} as const;

export const STAGGER = {
  tight: 0.06,
  base: 0.09,
  loose: 0.12,
} as const;

export const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));
