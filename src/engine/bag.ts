import { RESOURCES, type BagInput, type Resource, type ResourceBag } from './types';

export function emptyBag(): ResourceBag {
  return { timber: 0, clay: 0, wool: 0, grain: 0, stone: 0 };
}

export function bag(input: BagInput = {}): ResourceBag {
  const out = emptyBag();
  for (const r of RESOURCES) out[r] = input[r] ?? 0;
  return out;
}

export function fullBag(n: number): ResourceBag {
  return { timber: n, clay: n, wool: n, grain: n, stone: n };
}

export function bagTotal(b: BagInput): number {
  let t = 0;
  for (const r of RESOURCES) t += b[r] ?? 0;
  return t;
}

export function hasBag(have: ResourceBag, need: BagInput): boolean {
  for (const r of RESOURCES) if (have[r] < (need[r] ?? 0)) return false;
  return true;
}

/** Mutates target. */
export function addBag(target: ResourceBag, delta: BagInput): void {
  for (const r of RESOURCES) target[r] += delta[r] ?? 0;
}

/** Mutates target. Caller must check hasBag first. */
export function subBag(target: ResourceBag, delta: BagInput): void {
  for (const r of RESOURCES) target[r] -= delta[r] ?? 0;
}

export function bagResources(b: BagInput): Resource[] {
  return RESOURCES.filter((r) => (b[r] ?? 0) > 0);
}

/**
 * Parse an untrusted bag (e.g. from a network message). Returns null unless it is a
 * plain object whose keys are resources and whose values are non-negative integers.
 */
export function parseBag(input: unknown): ResourceBag | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const out = emptyBag();
  for (const [key, value] of Object.entries(input)) {
    if (!(RESOURCES as readonly string[]).includes(key)) return null;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return null;
    out[key as Resource] = value;
  }
  return out;
}

export function isResource(x: unknown): x is Resource {
  return typeof x === 'string' && (RESOURCES as readonly string[]).includes(x);
}
