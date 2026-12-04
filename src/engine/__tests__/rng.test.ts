import { describe, expect, it } from 'vitest';
import { nextU32, randInt, rollDie, seedToState, shuffle } from '../rng';

describe('seeded RNG', () => {
  it('gives the same sequence for the same seed', () => {
    const a = { rng: seedToState('alpha') };
    const b = { rng: seedToState('alpha') };
    const sa = Array.from({ length: 20 }, () => nextU32(a));
    const sb = Array.from({ length: 20 }, () => nextU32(b));
    expect(sa).toEqual(sb);
  });

  it('gives different sequences for different seeds', () => {
    const a = { rng: seedToState('alpha') };
    const b = { rng: seedToState('alphb') };
    expect(Array.from({ length: 5 }, () => nextU32(a))).not.toEqual(Array.from({ length: 5 }, () => nextU32(b)));
  });

  it('keeps its position through a JSON round trip', () => {
    const a = { rng: seedToState('json') };
    nextU32(a);
    const b = JSON.parse(JSON.stringify(a)) as typeof a;
    expect(nextU32(a)).toBe(nextU32(b));
  });

  it('produces uint32 values', () => {
    const h = { rng: seedToState('u32') };
    for (let i = 0; i < 1000; i++) {
      const x = nextU32(h);
      expect(Number.isInteger(x) && x >= 0 && x < 2 ** 32).toBe(true);
    }
  });

  it('randInt stays in range and is roughly uniform', () => {
    const h = { rng: seedToState('uniform') };
    const counts = [0, 0, 0, 0, 0, 0];
    const n = 60_000;
    for (let i = 0; i < n; i++) counts[randInt(h, 6)]! += 1;
    for (const c of counts) expect(Math.abs(c - n / 6)).toBeLessThan(n / 6 * 0.05);
  });

  it('rejects bad ranges', () => {
    const h = { rng: seedToState('x') };
    expect(() => randInt(h, 0)).toThrow();
    expect(() => randInt(h, 1.5)).toThrow();
  });

  it('dice roll 1-6', () => {
    const h = { rng: seedToState('dice') };
    const seen = new Set<number>();
    for (let i = 0; i < 600; i++) seen.add(rollDie(h));
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('shuffle returns a permutation', () => {
    const h = { rng: seedToState('shuffle') };
    const items = Array.from({ length: 25 }, (_, i) => i);
    const out = shuffle(h, [...items]);
    expect([...out].sort((a, b) => a - b)).toEqual(items);
    expect(out).not.toEqual(items);
  });
});
