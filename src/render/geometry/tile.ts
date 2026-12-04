import { Color, type BufferGeometry } from 'three';
import type { Terrain } from '../../engine';
import { APOTHEM, HEX_SIZE, TILE_BEVEL, TILE_BOTTOM, TILE_GAP, TILE_TOP } from '../constants';
import { hexCorner, type Vec2 } from '../layout';
import { SOIL_COLOR, SOIL_DARK, TERRAIN_COLORS, TOP_APOTHEM, terrainFaceColor, terrainHeight } from '../terrain';
import { MeshBuilder } from './builder';

const UP = [0, 1, 0] as const;
/** Height the bevel drops from the top rim to the side wall. */
const BEVEL_DROP = 0.05;

/**
 * One land tile in local coordinates (origin at the hex center, y = 0 at the
 * water line): a subdivided, terrain-shaped top, a beveled rim and soil walls,
 * like a chunky carved board piece.
 */
export function buildTileGeometry(terrain: Terrain, seed: number, subdivisions = 6): BufferGeometry {
  const m = new MeshBuilder();
  const origin: Vec2 = { x: 0, z: 0 };
  const topR = TOP_APOTHEM / (APOTHEM / HEX_SIZE);
  const sideR = HEX_SIZE - TILE_GAP / (APOTHEM / HEX_SIZE);
  const top = Array.from({ length: 6 }, (_, i) => hexCorner(origin, topR, i));
  const side = Array.from({ length: 6 }, (_, i) => hexCorner(origin, sideR, i));
  const n = subdivisions;
  const pal = TERRAIN_COLORS[terrain];
  const a = new Color();
  const b = new Color();

  const point = (u: number, v: number): [number, number, number] => [u, TILE_TOP + terrainHeight(terrain, seed, u, v), v];
  const faceColor = (p: readonly (readonly [number, number, number])[]): Color => {
    const u = (p[0]![0] + p[1]![0] + p[2]![0]) / 3;
    const v = (p[0]![2] + p[1]![2] + p[2]![2]) / 3;
    const h = (p[0]![1] + p[1]![1] + p[2]![1]) / 3 - TILE_TOP;
    const c = terrainFaceColor(terrain, seed, u, v, h);
    a.setHex(c.a);
    b.setHex(c.b);
    return a.clone().lerp(b, c.t).multiplyScalar(1 + c.jitter);
  };

  // Top: six triangular sectors, each subdivided into n² small triangles.
  for (let s = 0; s < 6; s++) {
    const c0 = top[s]!;
    const c1 = top[(s + 1) % 6]!;
    const at = (i: number, j: number): [number, number, number] => {
      // i: rings out from the center (0..n); j: steps along the ring (0..i).
      const t = i / n;
      const f = i === 0 ? 0 : j / i;
      const ex = c0.x + (c1.x - c0.x) * f;
      const ez = c0.z + (c1.z - c0.z) * f;
      return point(ex * t, ez * t);
    };
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        const p1 = at(i, j);
        const p2 = at(i + 1, j);
        const p3 = at(i + 1, j + 1);
        m.tri(p1, p2, p3, faceColor([p1, p2, p3]), UP);
        if (j < i) {
          const p4 = at(i, j + 1);
          m.tri(p1, p3, p4, faceColor([p1, p3, p4]), UP);
        }
      }
    }
  }

  // Bevel: from the top rim down and out to the wall.
  const bevelY = TILE_TOP - BEVEL_DROP;
  const bevel = m.color(pal.bevel);
  const bevelLight = m.color(pal.bevel, 1.12);
  for (let i = 0; i < 6; i++) {
    const t0 = top[i]!;
    const t1 = top[(i + 1) % 6]!;
    const s0 = side[i]!;
    const s1 = side[(i + 1) % 6]!;
    const out: [number, number, number] = [(s0.x + s1.x) / 2, 0.5, (s0.z + s1.z) / 2];
    m.quad(
      [t0.x, TILE_TOP, t0.z],
      [t1.x, TILE_TOP, t1.z],
      [s1.x, bevelY, s1.z],
      [s0.x, bevelY, s0.z],
      [bevelLight, bevelLight, bevel, bevel],
      out,
    );
  }

  // Walls: soil, darker toward the bottom.
  const soil = m.color(SOIL_COLOR);
  const dark = m.color(SOIL_DARK);
  for (let i = 0; i < 6; i++) {
    const s0 = side[i]!;
    const s1 = side[(i + 1) % 6]!;
    const out: [number, number, number] = [(s0.x + s1.x) / 2, 0, (s0.z + s1.z) / 2];
    m.quad([s0.x, bevelY, s0.z], [s1.x, bevelY, s1.z], [s1.x, TILE_BOTTOM, s1.z], [s0.x, TILE_BOTTOM, s0.z], [soil, soil, dark, dark], out);
  }
  return m.build();
}

/** Total width of the gap between neighbouring tiles' walls. */
export const TILE_GROOVE = 2 * TILE_GAP;
