import { describe, expect, it } from 'vitest';
import { TERRAINS } from '../../engine';
import { TILE_TOP } from '../constants';
import { BANK_BURY, BANKED, FLAT_BASE, FOOTPRINT, placeProps } from '../props';
import { terrainHeight } from '../terrain';

const center = { x: 0.4, z: 1.1 };

/** Ground under a prop's middle and around its rim. */
function under(t: (typeof TERRAINS)[number], seed: number, p: { x: number; z: number; kind: keyof typeof FOOTPRINT; scale: number }) {
  const u = p.x - center.x;
  const v = p.z - center.z;
  const r = FOOTPRINT[p.kind] * p.scale * 0.9;
  const g = (du: number, dv: number) => TILE_TOP + terrainHeight(t, seed, u + du, v + dv);
  return [g(0, 0), ...Array.from({ length: 8 }, (_, k) => g(Math.cos((k / 8) * Math.PI * 2) * r, Math.sin((k / 8) * Math.PI * 2) * r))];
}

describe('props sit on the ground', () => {
  it.each(TERRAINS)('%s: flat-bottomed props never hang in the air', (t) => {
    for (let seed = 1; seed <= 200; seed++) {
      for (const p of placeProps(t, center, seed)) {
        if (!FLAT_BASE.has(p.kind) || BANKED.has(p.kind)) continue;
        // The base is at or below the ground everywhere under its rim and its middle.
        for (const h of under(t, seed, p)) expect(p.y).toBeLessThanOrEqual(h + 1e-9);
      }
    }
  });

  it('the kiln stands on an earth bank: not sunk into the hill, and the bank reaches the ground', () => {
    for (let seed = 1; seed <= 300; seed++) {
      for (const p of placeProps('hills', center, seed)) {
        if (p.kind !== 'kiln') continue;
        const g = under('hills', seed, p);
        // High side buried no more than the bank allows, so the door stays clear...
        expect(Math.max(...g) - p.y).toBeLessThanOrEqual(BANK_BURY + 1e-9);
        // ...and the bank skirt (0.13 of the model below the base) reaches the low side.
        expect(p.y - Math.min(...g)).toBeLessThan(0.13 * p.scale);
      }
    }
  });
});
