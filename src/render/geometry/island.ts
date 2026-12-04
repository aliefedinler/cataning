import { Color, ShapeUtils, Vector2, type BufferGeometry } from 'three';
import { PLATE_TOP, SAND_RING } from '../constants';
import { add, scale, type CoastLoop } from '../layout';
import { PLATE, SAND } from '../palette';
import { MeshBuilder } from './builder';

/**
 * The island base: a dark plate filling the coast outline (it shows as grooves
 * between tiles) and a sand beach sloping from the coast into the sea.
 */
export function buildIslandGeometry(coast: CoastLoop): BufferGeometry {
  const m = new MeshBuilder();
  const plate = m.color(PLATE);
  const sand = m.color(SAND);
  const wetSand = m.color(SAND, 0.82);
  const under = m.color(SAND, 0.6);

  // Plate: triangulate the coast polygon.
  const contour = coast.points.map((p) => new Vector2(p.x, p.z));
  for (const tri of ShapeUtils.triangulateShape(contour, [])) {
    const p = coast.points[tri[0]!]!;
    const q = coast.points[tri[1]!]!;
    const r = coast.points[tri[2]!]!;
    m.tri([p.x, PLATE_TOP, p.z], [q.x, PLATE_TOP, q.z], [r.x, PLATE_TOP, r.z], plate, [0, 1, 0]);
  }

  // Beach rings, mitered at each corner so both sides move out evenly.
  const shades: Color[] = [sand, sand, wetSand, under];
  const ring = (k: number) =>
    coast.points.map((p, i) => {
      const o = add(p, scale(coast.miters[i]!, SAND_RING[k]!.offset));
      return [o.x, SAND_RING[k]!.y, o.z] as [number, number, number];
    });
  const rings = SAND_RING.map((_, k) => ring(k));
  const count = coast.points.length;
  for (let k = 0; k + 1 < rings.length; k++) {
    const inner = rings[k]!;
    const outer = rings[k + 1]!;
    const c0 = shades[k]!;
    const c1 = shades[k + 1]!;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const n = coast.normals[i]!;
      m.quad(inner[i]!, inner[j]!, outer[j]!, outer[i]!, [c0, c0, c1, c1], [n.x, 1, n.z]);
    }
  }
  // A wall down from the last ring so no gap shows under the waves.
  const last = rings[rings.length - 1]!;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const n = coast.normals[i]!;
    const a = last[i]!;
    const b = last[j]!;
    m.quad(a, b, [b[0], -0.6, b[2]], [a[0], -0.6, a[2]], under, [n.x, 0, n.z]);
  }
  return m.build();
}
