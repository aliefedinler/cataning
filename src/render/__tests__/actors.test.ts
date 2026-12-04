import { describe, expect, it } from 'vitest';
import { TERRAINS, type Terrain } from '../../engine';
import { placeActors, type ActorKind } from '../actors';
import { hexNorm } from '../layout';
import { FOOTPRINT, placeProps } from '../props';
import { TOP_APOTHEM } from '../terrain';

const center = { x: 1.3, z: -0.8 };
const life = (t: Terrain, seed: number, density = 1) => placeActors(t, center, seed, placeProps(t, center, seed, density), density);

/** Who works where. The user asked for each of these by name. */
const EXPECTED: Record<Terrain, ActorKind[]> = {
  fields: ['harvester', 'gatherer'],
  pasture: ['shearer'],
  hills: ['brickCarrier', 'brickMolder'],
  mountains: ['ropeMiner', 'pickMiner'],
  desert: ['camel'],
  forest: ['woodcutter'],
};

describe('villagers', () => {
  it.each(TERRAINS)('%s gets its workers', (t) => {
    for (let seed = 1; seed <= 300; seed++) {
      const kinds = life(t, seed).actors.map((a) => a.kind);
      for (const k of EXPECTED[t]) expect(kinds).toContain(k);
    }
  });

  it.each(TERRAINS)('%s placement is deterministic', (t) => {
    expect(life(t, 77)).toEqual(life(t, 77));
  });

  it.each(TERRAINS)('%s keeps workers on the tile', (t) => {
    for (let seed = 1; seed < 40; seed += 3) {
      for (const a of life(t, seed).actors) {
        expect(hexNorm(a.x - center.x, a.z - center.z, TOP_APOTHEM)).toBeLessThan(1);
        expect(Number.isFinite(a.y)).toBe(true);
      }
    }
  });

  it.each(TERRAINS)('%s clears props where people stand', (t) => {
    for (let seed = 1; seed < 40; seed += 3) {
      const { actors, props } = life(t, seed);
      for (const a of actors) {
        if (a.kind === 'camel' || a.kind === 'ropeMiner') continue; // walks a loop / hangs on the peak
        for (const p of props) {
          // Work props (kiln, stump, cart, ...) sit right next to their worker on purpose, so only
          // check that nothing is planted on the worker's own spot.
          expect(Math.hypot(p.x - a.x, p.z - a.z)).toBeGreaterThan(FOOTPRINT[p.kind] * p.scale * 0.3);
        }
      }
    }
  });

  it('hills have a burning kiln with smoke', () => {
    const kinds = life('hills', 5).effects.map((e) => e.kind);
    expect(kinds).toContain('kilnFire');
    expect(kinds).toContain('smoke');
  });

  it('low quality keeps one worker per tile', () => {
    for (const t of TERRAINS) expect(life(t, 8, 0.5).actors.length).toBeLessThanOrEqual(1);
  });
});
