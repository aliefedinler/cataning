import type { Terrain } from '../engine';
import { APOTHEM, CLEARING_INNER, CLEARING_OUTER, TILE_BEVEL, TILE_GAP } from './constants';
import { hexNorm } from './layout';
import { fbm, hash2, smoothstep } from './noise';

/**
 * Terrain shape and color for one tile, as pure functions of local position
 * (u, v) = world offset from the tile center. Tile geometry and prop placement
 * both use `terrainHeight`, so props always sit on the ground.
 */

/** Apothem of the tile's top face (inside the bevel). */
export const TOP_APOTHEM = APOTHEM - TILE_GAP - TILE_BEVEL;

const AMPLITUDE: Record<Terrain, number> = {
  forest: 0.09,
  hills: 0.3,
  pasture: 0.08,
  fields: 0.03,
  mountains: 0.24,
  desert: 0.14,
};

/**
 * Height above the tile rim. Exactly 0 on the rim (so walls are simple and tiles
 * line up) and inside the central clearing (so the token sits level).
 */
export function terrainHeight(terrain: Terrain, seed: number, u: number, v: number): number {
  const rho = hexNorm(u, v, TOP_APOTHEM);
  const rim = 1 - smoothstep(0.7, 0.97, rho);
  const clearing = smoothstep(CLEARING_INNER, CLEARING_OUTER, Math.hypot(u, v));
  const mask = rim * clearing;
  if (mask <= 0) return 0;
  const s = seed % 10007;
  let shape: number;
  switch (terrain) {
    case 'hills': {
      // Two or three rounded humps.
      const n = fbm(u * 2.1 + 3, v * 2.1 + 7, s, 2);
      shape = Math.pow(n, 1.4) * 1.5;
      break;
    }
    case 'mountains': {
      const n = fbm(u * 1.8, v * 1.8, s, 3);
      shape = 0.35 + n * 0.9;
      break;
    }
    case 'desert': {
      // Dune ridges with a sharp crest.
      const w = fbm(u * 0.9, v * 0.9, s, 2) * 2.5;
      const ridge = 0.5 + 0.5 * Math.sin(u * 4.2 + v * 1.6 + w);
      shape = Math.pow(ridge, 1.8);
      break;
    }
    case 'fields':
      shape = fbm(u * 1.2, v * 1.2, s, 2);
      break;
    default:
      shape = fbm(u * 2.1 + 11, v * 2.1, s, 3);
  }
  return AMPLITUDE[terrain] * shape * mask;
}

/** sRGB colors per terrain: ground, alternate ground, and a highlight for high ground. */
export const TERRAIN_COLORS: Record<Terrain, { low: number; high: number; alt: number; bevel: number }> = {
  forest: { low: 0x3f6b35, high: 0x55833f, alt: 0x4a7a3b, bevel: 0x6a5537 },
  hills: { low: 0xb8643a, high: 0x8c9a4a, alt: 0xc77a4b, bevel: 0x8f5532 },
  pasture: { low: 0x8fc25a, high: 0xa9d26a, alt: 0x7fb44e, bevel: 0x6d7f3e },
  fields: { low: 0xe0b54e, high: 0xedc965, alt: 0xb58a3c, bevel: 0x8f6c36 },
  mountains: { low: 0x6f7d5c, high: 0xa7a39b, alt: 0x8a8781, bevel: 0x6b675f },
  desert: { low: 0xe2c98e, high: 0xf0dcaa, alt: 0xd4b277, bevel: 0xb39463 },
};

export const SOIL_COLOR = 0x6b4b33;
export const SOIL_DARK = 0x4a3324;

/**
 * Face color as a blend between terrain colors.
 * Returns [colorA, colorB, t]: final = mix(A, B, t), then brightness-jittered by `jitter`.
 */
export function terrainFaceColor(
  terrain: Terrain,
  seed: number,
  u: number,
  v: number,
  h: number,
): { a: number; b: number; t: number; jitter: number } {
  const c = TERRAIN_COLORS[terrain];
  const jitter = (hash2(Math.round(u * 40), Math.round(v * 40), seed) - 0.5) * 0.08;
  switch (terrain) {
    case 'fields': {
      // Alternating crop rows in one of three directions.
      const dir = seed % 3;
      const angle = (dir * Math.PI) / 3;
      const across = u * Math.cos(angle) + v * Math.sin(angle);
      const row = Math.floor(across / 0.13 + 100);
      return { a: c.low, b: c.alt, t: row % 2 === 0 ? 0 : 0.55, jitter };
    }
    case 'hills':
      // Clay in the hollows, grassy tops.
      return { a: c.low, b: c.high, t: smoothstep(0.1, 0.19, h), jitter };
    case 'mountains': {
      // Grass at the foot, grey rock above, pale stone near the top.
      const t = smoothstep(0.02, 0.1, h);
      return t < 1 ? { a: c.low, b: c.alt, t, jitter } : { a: c.alt, b: c.high, t: smoothstep(0.14, 0.22, h), jitter };
    }
    case 'desert':
      // Pale crests on the dunes.
      return { a: c.low, b: c.high, t: smoothstep(0.04, 0.11, h), jitter };
    default: {
      const n = fbm(u * 3 + 5, v * 3 - 2, seed + 7, 2);
      return { a: c.low, b: c.high, t: smoothstep(0.35, 0.7, n) * 0.8 + (h > 0.05 ? 0.2 : 0), jitter };
    }
  }
}
