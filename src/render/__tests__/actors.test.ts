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
  pasture: ['shearer', 'sheep'],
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
        if (a.kind === 'camel' || a.kind === 'ropeMiner' || a.kind === 'sheep' || a.kind === 'brickStack') continue; // walks a loop / hangs on the peak / was a prop / is goods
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

  it('low quality keeps one worker per tile, and every sheep', () => {
    for (const t of TERRAINS) expect(life(t, 8, 0.5).actors.filter((a) => a.kind !== 'sheep' && a.kind !== 'brickStack').length).toBeLessThanOrEqual(1);
    const flock = (d: number) => life('pasture', 8, d).actors.filter((a) => a.kind === 'sheep').length;
    expect(flock(0.5)).toBeGreaterThan(0);
  });

  it('hills run a brick chain: drying rows, kiln, finished stack', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const { actors, pile, props } = life('hills', seed);
      const stack = actors.find((a) => a.kind === 'brickStack');
      const carrier = actors.find((a) => a.kind === 'brickCarrier');
      expect(stack).toBeDefined();
      expect(pile).not.toBeNull();
      // His round has a stop at the bricks, the kiln door and the stack.
      expect(carrier?.route?.length).toBeGreaterThanOrEqual(3);
      expect(carrier?.stops?.length).toBe(3);
      for (const st of carrier!.stops!) expect(st.at).toBeLessThan(carrier!.route!.length);
      for (const p of carrier!.route!) expect(hexNorm(p.x - center.x, p.z - center.z, TOP_APOTHEM)).toBeLessThan(1);
      // The old loose brick props are gone: bricks only exist where the work puts them.
      expect(props.some((p) => p.kind === 'bricks')).toBe(false);
    }
  });

  it('every working tile has somewhere to put its goods', () => {
    for (const t of ['fields', 'pasture', 'hills', 'mountains', 'forest'] as const) {
      for (let seed = 1; seed < 40; seed += 3) expect(life(t, seed).pile).not.toBeNull();
    }
    expect(life('desert', 4).pile).toBeNull();
  });

  it('pasture sheep are animated, not props', () => {
    for (let seed = 1; seed < 40; seed += 3) {
      const { actors, props } = life('pasture', seed);
      expect(props.some((p) => p.kind === 'sheep')).toBe(false);
      expect(actors.filter((a) => a.kind === 'sheep').length).toBeGreaterThanOrEqual(3);
    }
  });

  it('the rope miner always has his peak, and every worker keeps the prop he works at', () => {
    const needs: Partial<Record<ActorKind, { prop: string; within: number }>> = {
      ropeMiner: { prop: 'peak', within: 0.25 },
      pickMiner: { prop: 'mine', within: 0.3 },
      brickMolder: { prop: 'claypit', within: 0.3 },
    };
    for (let seed = 1; seed <= 1500; seed++) {
      for (const t of ['mountains', 'hills'] as const) {
        for (const d of [1, 0.5]) {
          const { actors, props } = life(t, seed, d);
          for (const a of actors) {
            const n = needs[a.kind];
            if (!n) continue;
            const ok = props.some((p) => p.kind === n.prop && Math.hypot(p.x - a.x, p.z - a.z) < n.within);
            expect(ok, `${a.kind} without ${n.prop}, ${t} seed ${seed} density ${d}`).toBe(true);
          }
        }
      }
    }
  });
});
