// Deterministic seeded shuffle — mulberry32 PRNG + Fisher-Yates.
//
// Used for practice-pool selection (Backlog Item 6, H4): the same
// (items, seed) always yields the same order, so a session's pool is
// reproducible from its stored shuffleSeed, while different seeds give
// different pools. Pure functions: the input array is never mutated.

/** Small fast seeded PRNG (mulberry32). Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return function next(): number {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Return a new array with `items` in a deterministic shuffled order for
 * `seed`. Does not mutate `items`. An empty or single-item input is
 * returned unchanged (as a copy).
 */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const shuffled = [...items];
  const rand = mulberry32(seed);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  return shuffled;
}
