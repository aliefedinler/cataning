import type { RngState } from './types';

/**
 * Seeded PRNG: sfc32 (Small Fast Counter, 128-bit state). Integer-only math, so it
 * gives the same sequence in every JS engine. The state is a 4-number tuple that
 * lives in GameState, so saving/loading a game also saves the RNG position.
 */

export interface RngHolder {
  rng: RngState;
}

/** Hash a string seed into 4 uint32 words (cyrb128). */
export function seedToState(seed: string): RngState {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < seed.length; i++) {
    const k = seed.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  const holder: RngHolder = { rng: [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0] };
  // Warm up so similar seeds diverge.
  for (let i = 0; i < 16; i++) nextU32(holder);
  return holder.rng;
}

/** Next uint32. Mutates holder.rng. */
export function nextU32(holder: RngHolder): number {
  let [a, b, c, d] = holder.rng;
  a >>>= 0;
  b >>>= 0;
  c >>>= 0;
  d >>>= 0;
  let t = (a + b) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  d = (d + 1) | 0;
  t = (t + d) | 0;
  c = (c + t) | 0;
  holder.rng = [a >>> 0, b >>> 0, c >>> 0, d >>> 0];
  return t >>> 0;
}

const U32 = 0x1_0000_0000;

/** Unbiased integer in [0, n). Rejection sampling avoids modulo bias. */
export function randInt(holder: RngHolder, n: number): number {
  if (!Number.isInteger(n) || n <= 0 || n > U32) throw new Error(`randInt: bad range ${n}`);
  const limit = U32 - (U32 % n);
  for (;;) {
    const x = nextU32(holder);
    if (x < limit) return x % n;
  }
}

/** In-place Fisher-Yates shuffle. */
export function shuffle<T>(holder: RngHolder, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randInt(holder, i + 1);
    const tmp = items[i] as T;
    items[i] = items[j] as T;
    items[j] = tmp;
  }
  return items;
}

export function rollDie(holder: RngHolder): number {
  return randInt(holder, 6) + 1;
}
