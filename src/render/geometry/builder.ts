import { BufferGeometry, Color, Float32BufferAttribute } from 'three';

/**
 * Collects flat-shaded triangles with per-vertex colors. Every triangle gets
 * its own vertices, so `computeVertexNormals` yields crisp low-poly facets.
 */
export class MeshBuilder {
  readonly positions: number[] = [];
  readonly colors: number[] = [];
  private readonly tmp = new Color();

  /** Adds a triangle; flips it if needed so its normal points along `facing` (if given). */
  tri(
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    c: readonly [number, number, number],
    color: Color | readonly [Color, Color, Color],
    facing?: readonly [number, number, number],
  ): void {
    let [p, q, r] = [a, b, c];
    let cols: readonly [Color, Color, Color] = color instanceof Color ? [color, color, color] : color;
    if (facing) {
      const ux = q[0] - p[0];
      const uy = q[1] - p[1];
      const uz = q[2] - p[2];
      const vx = r[0] - p[0];
      const vy = r[1] - p[1];
      const vz = r[2] - p[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      if (nx * facing[0] + ny * facing[1] + nz * facing[2] < 0) {
        [q, r] = [r, q];
        cols = [cols[0], cols[2], cols[1]];
      }
    }
    for (const [pt, col] of [
      [p, cols[0]],
      [q, cols[1]],
      [r, cols[2]],
    ] as const) {
      this.positions.push(pt[0], pt[1], pt[2]);
      this.colors.push(col.r, col.g, col.b);
    }
  }

  quad(
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    c: readonly [number, number, number],
    d: readonly [number, number, number],
    color: Color | readonly [Color, Color, Color, Color],
    facing?: readonly [number, number, number],
  ): void {
    const cols = color instanceof Color ? [color, color, color, color] : color;
    this.tri(a, b, c, [cols[0]!, cols[1]!, cols[2]!], facing);
    this.tri(a, c, d, [cols[0]!, cols[2]!, cols[3]!], facing);
  }

  /**
   * Axis-aligned box (before yaw) centered at (cx, cy, cz), turned by `yaw` about +y.
   * Faces point outward.
   */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: Color, yaw = 0, topColor?: Color): void {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const P = (x: number, y: number, z: number): [number, number, number] => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const v = [
      P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(-hx, hy, -hz),
      P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz),
    ] as const;
    const faces: [number, number, number, number, Color][] = [
      [3, 2, 6, 7, topColor ?? color], // top
      [0, 4, 5, 1, color], // bottom
      [4, 7, 6, 5, color], // +z
      [1, 2, 3, 0, color], // -z
      [5, 6, 2, 1, color], // +x
      [0, 3, 7, 4, color], // -x
    ];
    for (const [a, b, d, e, col] of faces) {
      const pa = v[a]!;
      const pb = v[b]!;
      const pd = v[d]!;
      const pe = v[e]!;
      const mid = [(pa[0] + pd[0]) / 2 - cx, (pa[1] + pd[1]) / 2 - cy, (pa[2] + pd[2]) / 2 - cz] as const;
      this.quad(pa, pb, pd, pe, col, mid);
    }
  }

  /** A plank-like box running from `a` to `b` (both at their own heights). */
  beam(a: readonly [number, number, number], b: readonly [number, number, number], width: number, thickness: number, color: Color): void {
    const yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const hw = width / 2;
    const ht = thickness / 2;
    // Local x runs a → b; local z is across. Slope comes from the end heights.
    const P = (y: number, z: number, base: readonly [number, number, number]): [number, number, number] => [
      base[0] + z * s,
      base[1] + y,
      base[2] + z * c,
    ];
    const a0 = P(-ht, -hw, a);
    const a1 = P(-ht, hw, a);
    const a2 = P(ht, hw, a);
    const a3 = P(ht, -hw, a);
    const b0 = P(-ht, -hw, b);
    const b1 = P(-ht, hw, b);
    const b2 = P(ht, hw, b);
    const b3 = P(ht, -hw, b);
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const mz = (a[2] + b[2]) / 2;
    const out = (p: readonly (readonly [number, number, number])[]) => {
      const x = p.reduce((t, q) => t + q[0], 0) / p.length - mx;
      const y = p.reduce((t, q) => t + q[1], 0) / p.length - my;
      const z = p.reduce((t, q) => t + q[2], 0) / p.length - mz;
      return [x, y, z] as const;
    };
    const quads: [number, number, number][][] = [
      [a3, a2, b2, b3],
      [a0, b0, b1, a1],
      [a1, b1, b2, a2],
      [a0, a3, b3, b0],
      [a0, a1, a2, a3],
      [b0, b3, b2, b1],
    ];
    for (const q of quads) this.quad(q[0]!, q[1]!, q[2]!, q[3]!, color, out(q));
  }

  /** A color from an sRGB hex, converted to the linear working space. */
  color(hex: number, brightness = 1): Color {
    return this.tmp.setHex(hex).multiplyScalar(brightness).clone();
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}
