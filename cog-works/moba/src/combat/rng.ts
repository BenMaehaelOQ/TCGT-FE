/**
 * Seeded random numbers (mulberry32, the generator the arena maps use).
 * The state is a plain number, so it travels inside SimState.
 */
export function nextRandom(rng: number): { rng: number; value: number } {
  const t = (rng + 0x6d2b79f5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), 1 | t);
  r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
  return { rng: t, value: ((r ^ (r >>> 14)) >>> 0) / 4294967296 };
}
