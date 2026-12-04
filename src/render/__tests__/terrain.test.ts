import { describe, expect, it } from 'vitest';
import { TERRAINS } from '../../engine';
import { CLEARING_INNER, TILE_TOP, TOKEN_RADIUS } from '../constants';
import { hexCorner } from '../layout';
import { placeProps, FOOTPRINT, PROP_KINDS } from '../props';
import { TOP_APOTHEM, terrainHeight } from '../terrain';
import { hexNorm } from '../layout';

const origin = { x: 0, z: 0 };

describe('terrain height', () => {
  it.each(TERRAINS)('%s is flat on the rim and in the token clearing', (t) => {
    for (let seed = 1; seed < 30; seed += 7) {
      for (let i = 0; i < 6; i++) {
        const c = hexCorner(origin, TOP_APOTHEM / (Math.sqrt(3) / 2), i);
        expect(terrainHeight(t, seed, c.x, c.z)).toBe(0);
      }
      for (let a = 0; a < 12; a++) {
        const r = CLEARING_INNER * 0.99;
        expect(terrainHeight(t, seed, r * Math.cos(a), r * Math.sin(a))).toBe(0);
      }
      expect(CLEARING_INNER).toBeGreaterThan(TOKEN_RADIUS);
    }
  });

  it.each(TERRAINS)('%s stays between 0 and 0.4 above the rim', (t) => {
    for (let k = 0; k < 400; k++) {
      const u = ((k * 37) % 100) / 100 - 0.5;
      const v = ((k * 61) % 100) / 100 - 0.5;
      const h = terrainHeight(t, 12345, u * 1.6, v * 1.6);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(0.4);
    }
  });
});

describe('prop placement', () => {
  it.each(TERRAINS)('%s props stay on the tile, off the clearing, and apart', (t) => {
    for (let seed = 1; seed < 200; seed += 13) {
      const props = placeProps(t, origin, seed);
      expect(props.length).toBeGreaterThan(0);
      for (const p of props) {
        expect(PROP_KINDS).toContain(p.kind);
        expect(hexNorm(p.x, p.z, TOP_APOTHEM)).toBeLessThanOrEqual(0.85);
        expect(Math.hypot(p.x, p.z)).toBeGreaterThan(TOKEN_RADIUS + FOOTPRINT[p.kind] * 0.5);
        expect(p.y).toBeGreaterThan(TILE_TOP - 0.1);
      }
      const solid = props.filter((p) => p.kind !== 'wheat');
      for (let i = 0; i < solid.length; i++) {
        for (let j = i + 1; j < solid.length; j++) {
          const a = solid[i]!;
          const b = solid[j]!;
          const gap = Math.hypot(a.x - b.x, a.z - b.z);
          expect(gap).toBeGreaterThanOrEqual(FOOTPRINT[a.kind] * a.scale + FOOTPRINT[b.kind] * b.scale - 1e-9);
        }
      }
    }
  });

  it('is deterministic and moves with the tile center', () => {
    const a = placeProps('forest', origin, 99);
    const b = placeProps('forest', { x: 3, z: -2 }, 99);
    expect(b).toHaveLength(a.length);
    b.forEach((p, i) => {
      expect(p.x - 3).toBeCloseTo(a[i]!.x);
      expect(p.z + 2).toBeCloseTo(a[i]!.z);
      expect(p.kind).toBe(a[i]!.kind);
    });
  });

  it.each([1, 7, 42, 1234, 99999])('gives each terrain its landmark props (seed %i)', (seed) => {
    const kinds = (t: (typeof TERRAINS)[number]) => new Set(placeProps(t, origin, seed).map((p) => p.kind));
    expect(kinds('forest').has('pine')).toBe(true);
    expect(kinds('hills').has('kiln')).toBe(true);
    expect(kinds('pasture').has('sheep')).toBe(true);
    expect(kinds('fields').has('wheat')).toBe(true);
    expect(kinds('mountains').has('peak')).toBe(true);
    expect(kinds('mountains').has('mine')).toBe(true);
    expect(kinds('desert').has('cactus')).toBe(true);
    expect(kinds('desert').has('bones')).toBe(true);
  });

  it('thins decoration at low density but keeps landmarks', () => {
    const full = placeProps('fields', origin, 5, 1);
    const low = placeProps('fields', origin, 5, 0.4);
    expect(low.length).toBeLessThan(full.length * 0.7);
    expect(placeProps('mountains', origin, 5, 0.3).some((p) => p.kind === 'mine')).toBe(true);
  });
});
