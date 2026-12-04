import type { Terrain } from '../engine';
import { PROP_CLEAR, PROP_MAX_NORM, TILE_TOP } from './constants';
import { hexNorm, type Vec2 } from './layout';
import { Rand } from './noise';
import { TOP_APOTHEM, terrainHeight } from './terrain';

/**
 * Decoration placement for each terrain. Pure data (kind + transform); the scene
 * turns each kind into instanced meshes. Deterministic from the tile seed.
 */
export const PROP_KINDS = [
  'pine',
  'bush',
  'rock',
  'pebble',
  'sheep',
  'fence',
  'wheat',
  'haystack',
  'claypit',
  'kiln',
  'bricks',
  'peak',
  'mine',
  'cactus',
  'bones',
  'deadbush',
] as const;
export type PropKind = (typeof PROP_KINDS)[number];

export interface PropInstance {
  kind: PropKind;
  /** World position (y is the ground height at that spot). */
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
}

/** Ground footprint radius per kind (world units, at scale 1). */
export const FOOTPRINT: Record<PropKind, number> = {
  pine: 0.075,
  bush: 0.06,
  rock: 0.08,
  pebble: 0.04,
  sheep: 0.07,
  fence: 0.1,
  wheat: 0.035,
  haystack: 0.08,
  claypit: 0.13,
  kiln: 0.12,
  bricks: 0.07,
  peak: 0.2,
  mine: 0.13,
  cactus: 0.06,
  bones: 0.09,
  deadbush: 0.05,
};

interface Spec {
  kind: PropKind;
  count: [number, number];
  scale: [number, number];
  /** The prop's far edge stays inside this hex-norm of the tile top (default PROP_MAX_NORM). */
  maxNorm?: number;
  /** Extra distance from the center beyond PROP_CLEAR. */
  minCenter?: number;
  /** Sinks the prop into the ground by this fraction of its scale. */
  sink?: number;
  /** Only the prop's center must respect the clearing and rim (big props like peaks). */
  centerOnly?: boolean;
  /** Tall props keep out of the strip in front of the token (as seen from the default camera). */
  tall?: boolean;
  /** Model has a front (door, mine entrance): turn it roughly toward the default camera. */
  face?: boolean;
}

const SPECS: Record<Terrain, Spec[]> = {
  forest: [
    { kind: 'pine', count: [11, 14], scale: [0.75, 1.25], tall: true },
    { kind: 'bush', count: [2, 4], scale: [0.85, 1.3] },
    { kind: 'rock', count: [0, 2], scale: [0.5, 0.8] },
  ],
  hills: [
    { kind: 'kiln', count: [1, 1], scale: [1.2, 1.35], maxNorm: 0.92, tall: true, face: true },
    { kind: 'claypit', count: [1, 2], scale: [0.95, 1.15], maxNorm: 0.9 },
    { kind: 'bricks', count: [1, 3], scale: [1.1, 1.4] },
    { kind: 'bush', count: [2, 4], scale: [0.8, 1.2] },
    { kind: 'pebble', count: [1, 3], scale: [0.9, 1.4] },
  ],
  pasture: [
    { kind: 'sheep', count: [3, 5], scale: [1.25, 1.5] },
    { kind: 'fence', count: [1, 2], scale: [0.9, 1.1], maxNorm: 0.88 },
    { kind: 'bush', count: [3, 5], scale: [0.8, 1.2] },
    { kind: 'rock', count: [0, 1], scale: [0.4, 0.6] },
  ],
  fields: [
    { kind: 'haystack', count: [1, 2], scale: [1.05, 1.3], maxNorm: 0.9 },
    { kind: 'bush', count: [0, 2], scale: [0.5, 0.8] },
  ],
  mountains: [
    { kind: 'mine', count: [1, 1], scale: [1.2, 1.35], maxNorm: 0.95, face: true },
    { kind: 'peak', count: [2, 3], scale: [0.85, 1.2], maxNorm: 0.68, minCenter: 0.1, sink: 0.05, centerOnly: true, tall: true },
    { kind: 'rock', count: [3, 5], scale: [0.6, 1.1] },
    { kind: 'pebble', count: [2, 4], scale: [0.8, 1.3] },
  ],
  desert: [
    { kind: 'bones', count: [1, 1], scale: [1.3, 1.5], maxNorm: 0.92 },
    { kind: 'cactus', count: [2, 4], scale: [1.15, 1.5], tall: true },
    { kind: 'deadbush', count: [2, 3], scale: [1.1, 1.5] },
    { kind: 'pebble', count: [1, 3], scale: [1, 1.4] },
  ],
};

/**
 * The desert camel walks a circle of this radius around the tile center, just
 * outside the token. Tall props (cacti) keep off the track; flat ones it steps over.
 */
export const CAMEL_LOOP = 0.43;

/** Spacing between neighbouring wheat rows and tufts. */
const WHEAT_ROW = 0.13;
const WHEAT_STEP = 0.075;

/**
 * Props for one tile. `density` (0..1] thins out the optional decoration for
 * low quality settings; landmark props (peaks, kiln, mine, bones) always stay.
 */
export function placeProps(terrain: Terrain, center: Vec2, seed: number, density = 1): PropInstance[] {
  const rand = new Rand(seed);
  const out: PropInstance[] = [];
  const ground = (u: number, v: number) => TILE_TOP + terrainHeight(terrain, seed, u, v);
  const landmark = new Set<PropKind>(['peak', 'kiln', 'mine', 'bones', 'claypit']);

  const placed: { u: number; v: number; r: number }[] = [];
  const fits = (u: number, v: number, r: number, spec: Spec): boolean => {
    const edge = spec.centerOnly ? 0 : r;
    if (Math.hypot(u, v) < PROP_CLEAR + edge + (spec.minCenter ?? 0)) return false;
    if (hexNorm(u, v, TOP_APOTHEM) + edge / TOP_APOTHEM > (spec.maxNorm ?? PROP_MAX_NORM)) return false;
    // The default camera looks toward -z, so tall things at +z in front of the token would hide it.
    if (spec.tall && v > 0 && Math.abs(u) < 0.34) return false;
    if (terrain === 'desert' && spec.tall && Math.abs(Math.hypot(u, v) - CAMEL_LOOP) < r + 0.04) return false;
    return placed.every((p) => Math.hypot(p.u - u, p.v - v) >= p.r + r);
  };

  for (const spec of SPECS[terrain]) {
    const [lo, hi] = spec.count;
    let count = lo + rand.int(hi - lo + 1);
    if (!landmark.has(spec.kind)) count = Math.round(count * density);
    for (let n = 0; n < count; n++) {
      const attempts = landmark.has(spec.kind) ? 200 : 40;
      for (let attempt = 0; attempt < attempts; attempt++) {
        const s = rand.range(spec.scale[0], spec.scale[1]);
        const r = FOOTPRINT[spec.kind] * s;
        const u = rand.range(-TOP_APOTHEM, TOP_APOTHEM);
        const v = rand.range(-TOP_APOTHEM * 1.16, TOP_APOTHEM * 1.16);
        if (!fits(u, v, r, spec)) continue;
        placed.push({ u, v, r });
        out.push({
          kind: spec.kind,
          x: center.x + u,
          y: ground(u, v) - (spec.sink ?? 0) * s,
          z: center.z + v,
          yaw: spec.face ? rand.range(-0.5, 0.5) : rand.range(0, Math.PI * 2),
          scale: s,
        });
        break;
      }
    }
  }

  if (terrain === 'fields') {
    // Wheat tufts follow the same row direction as the field's ground stripes.
    const angle = ((seed % 3) * Math.PI) / 3;
    const across = { x: Math.cos(angle), z: Math.sin(angle) };
    const along = { x: -across.z, z: across.x };
    const keep = Math.max(0.25, density);
    for (let i = -8; i <= 8; i++) {
      for (let j = -9; j <= 9; j++) {
        // Tufts stand on the gold rows (even row index), matching terrainFaceColor.
        const a = (2 * i + 0.5) * WHEAT_ROW;
        const b = j * WHEAT_STEP + (i % 2) * WHEAT_STEP * 0.5;
        const u = across.x * a + along.x * b + rand.range(-0.012, 0.012);
        const v = across.z * a + along.z * b + rand.range(-0.012, 0.012);
        const r = FOOTPRINT.wheat;
        if (!fits(u, v, r, { kind: 'wheat', count: [0, 0], scale: [1, 1], maxNorm: 0.84 })) continue;
        if (rand.next() > keep) continue;
        out.push({
          kind: 'wheat',
          x: center.x + u,
          y: ground(u, v),
          z: center.z + v,
          yaw: rand.range(0, Math.PI * 2),
          scale: rand.range(1.2, 1.55),
        });
      }
    }
  }
  return out;
}
