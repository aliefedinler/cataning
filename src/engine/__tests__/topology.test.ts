import { describe, expect, it } from 'vitest';
import { buildTopology, STANDARD_HEX_COORDS } from '../topology';
import { T } from './helpers';

describe('board topology', () => {
  it('has 19 hexes, 54 vertices, 72 edges', () => {
    expect(T.hexes).toHaveLength(19);
    expect(T.vertices).toHaveLength(54);
    expect(T.edges).toHaveLength(72);
  });

  it('gives every hex 6 distinct vertices and edges', () => {
    for (const h of T.hexes) {
      expect(new Set(h.vertices).size).toBe(6);
      expect(new Set(h.edges).size).toBe(6);
      h.edges.forEach((e, i) => {
        const ends = T.edges[e]!.vertices;
        expect(ends).toContain(h.vertices[i]);
        expect(ends).toContain(h.vertices[(i + 1) % 6]);
      });
    }
  });

  it('gives vertices 1-3 hexes and 2-3 neighbors', () => {
    for (const v of T.vertices) {
      expect(v.hexes.length).toBeGreaterThanOrEqual(1);
      expect(v.hexes.length).toBeLessThanOrEqual(3);
      expect(v.neighbors.length).toBeGreaterThanOrEqual(2);
      expect(v.neighbors.length).toBeLessThanOrEqual(3);
      expect(v.edges.length).toBe(v.neighbors.length);
    }
  });

  it('has symmetric hex neighbors (center hex has 6)', () => {
    T.hexes.forEach((h, i) => {
      for (const n of h.neighbors) expect(T.hexes[n]!.neighbors).toContain(i);
    });
    expect(T.hexes[9]!.neighbors).toHaveLength(6);
  });

  it('has a 30-edge coast forming one clockwise loop', () => {
    expect(T.coast).toHaveLength(30);
    for (let i = 0; i < T.coast.length; i++) {
      const a = T.edges[T.coast[i]!]!.vertices;
      const b = T.edges[T.coast[(i + 1) % T.coast.length]!]!.vertices;
      expect(a.some((v) => b.includes(v)), `coast ${i} and ${i + 1} share a vertex`).toBe(true);
      expect(T.edges[T.coast[i]!]!.hexes).toHaveLength(1);
    }
  });

  it('assigns stable ids', () => {
    // Hex 0 is (q=0, r=-2); its top corner is vertex 0.
    expect(T.hexes[0]).toMatchObject({ q: 0, r: -2, x: -2, y: -6 });
    expect(T.vertices[0]).toMatchObject({ x: -2, y: -8 });
    expect(buildTopology(STANDARD_HEX_COORDS)).toEqual(T);
  });
});
