import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Euler,
  IcosahedronGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  BoxGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PropKind } from '../props';

/**
 * Low-poly decoration models, built from primitives in code (no asset files).
 * Each kind is merged into one vertex-colored geometry, so a whole board's worth
 * of a kind is a single instanced draw call. Local +z is the "front" of a model.
 */

export interface Part {
  geo: BufferGeometry;
  color: number;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

export function bake(parts: Part[]): BufferGeometry {
  const pieces = parts.map(({ geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] }) => {
    const m = new Matrix4().compose(
      new Vector3(...pos),
      new Quaternion().setFromEuler(new Euler(...rot)),
      new Vector3(...scale),
    );
    let g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(m);
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const c = new Color(color);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new BufferAttribute(colors, 3));
    return g;
  });
  const merged = mergeGeometries(pieces, false);
  if (!merged) throw new Error('could not merge model parts');
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

const cone = (r: number, h: number, seg = 6) => new ConeGeometry(r, h, seg, 1);
const cyl = (rt: number, rb: number, h: number, seg = 6) => new CylinderGeometry(rt, rb, h, seg, 1);
const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z);

const BARK = 0x6b4a2f;
const PINE_DARK = 0x2c5a34;
const PINE = 0x3a6f3d;
const PINE_LIGHT = 0x4b8545;
const LEAF = 0x4f8a3e;
const ROCK = 0x8d8a84;
const ROCK_LIGHT = 0xa29e96;
const WOOL = 0xf3efe4;
const SHEEP_FACE = 0x35302d;
const FENCE = 0x9a7550;
const WHEAT = 0xe8c35b;
const WHEAT_TIP = 0xd6a53a;
const HAY = 0xd8b45a;
const CLAY = 0xb5603a;
const CLAY_DEEP = 0x7a3420;
const BRICK = 0xa8513a;
const BRICK_LIGHT = 0xc0663f;
const SNOW = 0xf4f1ea;
const DARK = 0x1f1b18;
const BEAM = 0x8a6a45;
const CACTUS = 0x5c8f4a;
const BONE = 0xefe8d8;
const DRY = 0x8a6d4a;

function build(kind: PropKind): BufferGeometry {
  switch (kind) {
    case 'pine':
      return bake([
        { geo: cyl(0.018, 0.024, 0.08), color: BARK, pos: [0, 0.04, 0] },
        { geo: cone(0.11, 0.18, 7), color: PINE_DARK, pos: [0, 0.15, 0] },
        { geo: cone(0.085, 0.15, 7), color: PINE, pos: [0, 0.24, 0], rot: [0, 0.4, 0] },
        { geo: cone(0.055, 0.12, 7), color: PINE_LIGHT, pos: [0, 0.32, 0], rot: [0, 0.9, 0] },
      ]);
    case 'bush':
      return bake([{ geo: new IcosahedronGeometry(0.06, 0), color: LEAF, pos: [0, 0.035, 0], scale: [1, 0.75, 1] }]);
    case 'rock':
      return bake([
        { geo: new DodecahedronGeometry(0.07, 0), color: ROCK, pos: [0, 0.025, 0], scale: [1, 0.7, 0.85], rot: [0.3, 0.5, 0.1] },
        { geo: new DodecahedronGeometry(0.035, 0), color: ROCK_LIGHT, pos: [0.06, 0.015, 0.03], rot: [0.2, 0, 0.4] },
      ]);
    case 'pebble':
      return bake([{ geo: new IcosahedronGeometry(0.035, 0), color: ROCK_LIGHT, pos: [0, 0.012, 0], scale: [1, 0.6, 0.8] }]);
    case 'sheep': {
      const legs: Part[] = [
        [0.035, 0.025],
        [0.035, -0.025],
        [-0.035, 0.025],
        [-0.035, -0.025],
      ].map(([x, z]) => ({ geo: box(0.014, 0.05, 0.014), color: SHEEP_FACE, pos: [x!, 0.025, z!] as [number, number, number] }));
      return bake([
        { geo: new IcosahedronGeometry(0.05, 0), color: WOOL, pos: [0, 0.075, 0], scale: [1.3, 0.9, 0.95] },
        { geo: new IcosahedronGeometry(0.026, 0), color: WOOL, pos: [-0.045, 0.1, 0], scale: [1, 0.8, 1] },
        { geo: box(0.04, 0.038, 0.036), color: SHEEP_FACE, pos: [0.075, 0.09, 0] },
        { geo: box(0.012, 0.012, 0.03), color: SHEEP_FACE, pos: [0.07, 0.105, 0], scale: [1, 1, 1.9] },
        ...legs,
      ]);
    }
    case 'fence':
      return bake([
        { geo: box(0.018, 0.1, 0.018), color: FENCE, pos: [-0.09, 0.05, 0] },
        { geo: box(0.018, 0.1, 0.018), color: FENCE, pos: [0, 0.05, 0] },
        { geo: box(0.018, 0.1, 0.018), color: FENCE, pos: [0.09, 0.05, 0] },
        { geo: box(0.2, 0.014, 0.012), color: FENCE, pos: [0, 0.04, 0] },
        { geo: box(0.2, 0.014, 0.012), color: FENCE, pos: [0, 0.075, 0] },
      ]);
    case 'wheat':
      return bake([
        { geo: cone(0.016, 0.13, 4), color: WHEAT, pos: [0, 0.065, 0] },
        { geo: cone(0.014, 0.11, 4), color: WHEAT_TIP, pos: [0.02, 0.055, 0.008], rot: [0, 0, -0.18] },
        { geo: cone(0.014, 0.12, 4), color: WHEAT, pos: [-0.016, 0.06, -0.012], rot: [0.14, 0, 0.14] },
        { geo: cone(0.013, 0.1, 4), color: WHEAT_TIP, pos: [0.004, 0.05, 0.02], rot: [-0.2, 0, 0] },
      ]);
    case 'haystack':
      return bake([
        { geo: cyl(0.07, 0.075, 0.05, 8), color: HAY, pos: [0, 0.025, 0] },
        { geo: cone(0.078, 0.08, 8), color: WHEAT_TIP, pos: [0, 0.09, 0] },
      ]);
    case 'claypit':
      return bake([
        { geo: cyl(0.135, 0.15, 0.025, 9), color: CLAY, pos: [0, 0.005, 0] },
        { geo: cyl(0.105, 0.105, 0.026, 9), color: CLAY_DEEP, pos: [0, 0.0055, 0] },
        { geo: box(0.05, 0.02, 0.025), color: BRICK_LIGHT, pos: [0.1, 0.03, 0.06], rot: [0, 0.5, 0] },
      ]);
    case 'kiln':
      return bake([
        // An earth bank heaped round the foot, so the kiln looks dug into the slope rather than set on it.
        // It reaches well below the base: on a slope the low side stands up to ~0.1 proud of the ground.
        { geo: cyl(0.1, 0.17, 0.15, 9), color: 0x7d6142, pos: [0, -0.055, 0] },
        { geo: cyl(0.085, 0.09, 0.03, 9), color: BRICK, pos: [0, 0.015, 0] },
        {
          geo: new SphereGeometry(0.08, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2),
          color: BRICK_LIGHT,
          pos: [0, 0.03, 0],
          scale: [1, 1.05, 1],
        },
        { geo: box(0.045, 0.05, 0.03), color: DARK, pos: [0, 0.05, 0.068] },
        { geo: cyl(0.02, 0.022, 0.13, 6), color: BRICK, pos: [0.035, 0.12, -0.035] },
        { geo: cyl(0.024, 0.024, 0.02, 6), color: DARK, pos: [0.035, 0.19, -0.035] },
      ]);
    case 'bricks':
      return bake([
        { geo: box(0.05, 0.022, 0.026), color: BRICK, pos: [-0.027, 0.011, 0] },
        { geo: box(0.05, 0.022, 0.026), color: BRICK_LIGHT, pos: [0.027, 0.011, 0] },
        { geo: box(0.05, 0.022, 0.026), color: BRICK, pos: [0, 0.033, 0], rot: [0, 0.2, 0] },
      ]);
    case 'peak': {
      const h = 0.5;
      const r = 0.24;
      const capH = 0.2;
      return bake([
        { geo: cone(r, h, 7), color: ROCK, pos: [0, h / 2, 0] },
        { geo: cone((r * capH) / h + 0.006, capH + 0.006, 7), color: SNOW, pos: [0, h - capH / 2 + 0.002, 0] },
        { geo: cone(r * 0.55, h * 0.5, 6), color: ROCK_LIGHT, pos: [0.13, h * 0.25, 0.06], rot: [0, 0.6, 0] },
      ]);
    }
    case 'mine':
      return bake([
        { geo: new DodecahedronGeometry(0.11, 0), color: ROCK, pos: [0, 0.03, -0.02], scale: [1.15, 0.85, 0.9] },
        { geo: box(0.06, 0.07, 0.04), color: DARK, pos: [0, 0.04, 0.075] },
        { geo: box(0.014, 0.085, 0.014), color: BEAM, pos: [-0.038, 0.042, 0.09] },
        { geo: box(0.014, 0.085, 0.014), color: BEAM, pos: [0.038, 0.042, 0.09] },
        { geo: box(0.095, 0.016, 0.018), color: BEAM, pos: [0, 0.088, 0.09] },
        { geo: box(0.012, 0.006, 0.1), color: BEAM, pos: [-0.018, 0.003, 0.14] },
        { geo: box(0.012, 0.006, 0.1), color: BEAM, pos: [0.018, 0.003, 0.14] },
      ]);
    case 'cactus':
      return bake([
        { geo: cyl(0.024, 0.028, 0.18, 6), color: CACTUS, pos: [0, 0.09, 0] },
        { geo: new SphereGeometry(0.024, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), color: CACTUS, pos: [0, 0.18, 0] },
        { geo: cyl(0.015, 0.015, 0.05, 5), color: CACTUS, pos: [0.04, 0.09, 0], rot: [0, 0, Math.PI / 2] },
        { geo: cyl(0.015, 0.015, 0.07, 5), color: CACTUS, pos: [0.062, 0.12, 0] },
        { geo: cyl(0.013, 0.013, 0.04, 5), color: CACTUS, pos: [-0.036, 0.07, 0], rot: [0, 0, Math.PI / 2] },
        { geo: cyl(0.013, 0.013, 0.05, 5), color: CACTUS, pos: [-0.053, 0.095, 0] },
      ]);
    case 'bones': {
      const ribs: Part[] = [-0.04, -0.013, 0.013, 0.04].map((x, i) => ({
        geo: new TorusGeometry(0.034 - i * 0.003, 0.006, 3, 7, Math.PI),
        color: BONE,
        pos: [x, 0.0, 0] as [number, number, number],
        rot: [0, Math.PI / 2, 0] as [number, number, number],
      }));
      return bake([
        ...ribs,
        { geo: box(0.13, 0.012, 0.012), color: BONE, pos: [0, 0.006, 0] },
        { geo: new IcosahedronGeometry(0.024, 0), color: BONE, pos: [0.09, 0.016, 0.01], scale: [1.3, 0.8, 1] },
      ]);
    }
    case 'deadbush':
      return bake([
        { geo: cyl(0.004, 0.007, 0.08, 4), color: DRY, pos: [0, 0.035, 0], rot: [0, 0, 0.35] },
        { geo: cyl(0.004, 0.007, 0.09, 4), color: DRY, pos: [0, 0.04, 0], rot: [0.3, 0, -0.3] },
        { geo: cyl(0.004, 0.007, 0.07, 4), color: DRY, pos: [0, 0.03, 0], rot: [-0.35, 0, 0.1] },
        { geo: new IcosahedronGeometry(0.012, 0), color: DRY, pos: [0, 0.006, 0] },
      ]);
  }
}

const cache = new Map<PropKind, BufferGeometry>();

/** Shared geometry for a prop kind (built once). */
export function propGeometry(kind: PropKind): BufferGeometry {
  let g = cache.get(kind);
  if (!g) {
    g = build(kind);
    cache.set(kind, g);
  }
  return g;
}
