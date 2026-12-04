import { describe, expect, it } from 'vitest';
import { createGame } from '../../engine';
import { APOTHEM, DOCK_DISTANCE, HEX_SIZE, SQRT3 } from '../constants';
import { boardLayout, dot, hexCorner, hexNorm, latticeToWorld, length, sub, yawFor } from '../layout';

const board = createGame({ seed: 'layout', layout: 'random', playerCount: 4 }).board;
const L = boardLayout(board);

describe('board layout', () => {
  it('converts the lattice to world units', () => {
    expect(latticeToWorld(2, 0).x).toBeCloseTo(SQRT3);
    expect(latticeToWorld(0, 2).z).toBeCloseTo(1);
  });

  it('puts neighbouring hex centers one hex width apart', () => {
    const d = length(sub(L.hexes[0]!.center, L.hexes[1]!.center));
    expect(d).toBeCloseTo(2 * APOTHEM);
  });

  it('puts every corner of a hex at the hex radius', () => {
    for (const h of L.hexes) {
      for (let i = 0; i < 6; i++) {
        const c = hexCorner(h.center, HEX_SIZE, i);
        const nearest = Math.min(...L.vertices.map((v) => length(sub(v, c))));
        expect(nearest).toBeLessThan(1e-9);
      }
    }
  });

  it('centers the board on the origin, with row 0 at the back', () => {
    const cx = L.hexes.reduce((s, h) => s + h.center.x, 0) / L.hexes.length;
    const cz = L.hexes.reduce((s, h) => s + h.center.z, 0) / L.hexes.length;
    expect(cx).toBeCloseTo(0);
    expect(cz).toBeCloseTo(0);
    expect(L.hexes[0]!.center.z).toBeLessThan(L.hexes[18]!.center.z);
    expect(L.radius).toBeCloseTo(Math.sqrt(19));
  });

  it('gives edges unit length and a yaw that maps +x onto them', () => {
    for (const e of L.edges) {
      expect(e.length).toBeCloseTo(HEX_SIZE);
      const d = sub(e.b, e.a);
      // three.js: rotating (1,0,0) by yaw about +y gives (cos, 0, -sin).
      expect(Math.cos(e.yaw) * e.length).toBeCloseTo(d.x);
      expect(-Math.sin(e.yaw) * e.length).toBeCloseTo(d.z);
    }
    expect(yawFor({ x: 0, z: 1 })).toBeCloseTo(-Math.PI / 2);
  });

  it('marks 12 coastal hexes and 7 inland ones', () => {
    expect(L.hexes.filter((h) => h.coastal)).toHaveLength(12);
  });

  it('places 9 docks out at sea, facing away from their hex', () => {
    expect(L.ports).toHaveLength(9);
    for (const p of L.ports) {
      expect(length(p.normal)).toBeCloseTo(1);
      expect(length(p.dock)).toBeGreaterThan(length(p.mid));
      expect(length(sub(p.dock, p.mid))).toBeCloseTo(DOCK_DISTANCE);
      expect(p.ratio).toBe(p.kind === 'any' ? 3 : 2);
      for (const end of p.ends) expect(length(sub(end, p.mid))).toBeCloseTo(0.5);
    }
  });

  it('walks the coast as one closed loop of 30 corners', () => {
    const { points, miters, normals } = L.coast;
    expect(points).toHaveLength(30);
    expect(new Set(points.map((p) => `${p.x.toFixed(6)},${p.z.toFixed(6)}`)).size).toBe(30);
    for (let i = 0; i < points.length; i++) {
      const next = points[(i + 1) % points.length]!;
      expect(length(sub(next, points[i]!))).toBeCloseTo(HEX_SIZE);
      // Side normals are perpendicular to their side and point away from the center.
      expect(dot(normals[i]!, sub(next, points[i]!))).toBeCloseTo(0);
      expect(dot(normals[i]!, points[i]!)).toBeGreaterThan(0);
      // Miters push both adjacent sides out by exactly 1.
      expect(dot(miters[i]!, normals[i]!)).toBeCloseTo(1);
      expect(dot(miters[i]!, normals[(i + normals.length - 1) % normals.length]!)).toBeCloseTo(1);
    }
  });

  it('hexNorm is 1 on the sides and at the corners of a hex', () => {
    expect(hexNorm(APOTHEM, 0, APOTHEM)).toBeCloseTo(1);
    expect(hexNorm(0, HEX_SIZE, APOTHEM)).toBeCloseTo(1);
    expect(hexNorm(0, 0, APOTHEM)).toBe(0);
    const c = hexCorner({ x: 0, z: 0 }, HEX_SIZE, 1);
    expect(hexNorm(c.x, c.z, APOTHEM)).toBeCloseTo(1);
  });
});
