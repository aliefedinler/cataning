import type { Terrain } from '../engine';
import { PROP_CLEAR, TILE_TOP } from './constants';
import { hexNorm, type Vec2 } from './layout';
import { Rand } from './noise';
import { CAMEL_LOOP, FOOTPRINT, type PropInstance } from './props';
import { TOP_APOTHEM, terrainHeight } from './terrain';

/**
 * The island's inhabitants: small animated figures doing the work each tile
 * stands for. Pure placement data here (tested in Node); the scene builds the
 * rigs and animates them. Each actor clears the decoration props it would
 * stand in, so nobody is buried in a bush.
 */
export type ActorKind =
  | 'harvester' // fields: swings a scythe through the wheat
  | 'gatherer' // fields: bends to pick up cut wheat, drops it in a basket
  | 'shearer' // pasture: a grandmother clipping a sheep
  | 'brickCarrier' // hills: carries bricks from the stack into the kiln
  | 'brickMolder' // hills: presses clay into a brick mold by the clay pit
  | 'ropeMiner' // mountains: hangs from a rope on a peak, swinging a pickaxe
  | 'pickMiner' // mountains: works the mine entrance, cart beside him
  | 'camel' // desert: walks a slow loop over the dunes
  | 'woodcutter' // forest: splits logs on a stump
  | 'sheep'; // pasture: grazes, now and then looks up

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface Actor {
  kind: ActorKind;
  /** Home position on the ground (world). */
  x: number;
  y: number;
  z: number;
  /** Facing: rotation about +y, local +z is the front. */
  yaw: number;
  scale: number;
  /** 0..1 offset so neighbours don't move in lockstep. */
  phase: number;
  /** Walkers: second end of their path. Rope miner: top of the rope. */
  to?: Point3;
  /** Ground the actor walks on, for following the terrain while moving. */
  ground: { terrain: Terrain; seed: number; center: Vec2 };
  /** Camel: radius of its loop around the tile center. */
  loop?: number;
}

/** Fixed effects that belong to the work: kiln fire and chimney smoke. */
export interface Effect {
  kind: 'kilnFire' | 'smoke';
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  phase: number;
}

export interface TileLife {
  props: PropInstance[];
  actors: Actor[];
  effects: Effect[];
}

/** Standing height of a person, in world units (a hex is 1 unit corner to center). */
export const PERSON_HEIGHT = 0.155;

/** Mid-range scale of the sheep props; a sheep actor's scale is relative to it. */
const SHEEP_PROP_SCALE = 1.375;

/** Local +z of a model turned by `yaw`, in world x/z. */
export function forward(yaw: number): Vec2 {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

/** The yaw that turns local +z toward `d`. */
export function yawToward(d: Vec2): number {
  return Math.atan2(d.x, d.z);
}

export function groundY(terrain: Terrain, seed: number, center: Vec2, x: number, z: number): number {
  return TILE_TOP + terrainHeight(terrain, seed, x - center.x, z - center.z);
}

function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

/** Inside the tile top and outside the token clearing (local coordinates). */
function onTile(u: number, v: number, margin = 0.05): boolean {
  return Math.hypot(u, v) > PROP_CLEAR + margin && hexNorm(u, v, TOP_APOTHEM) < 0.86;
}

/**
 * Inhabitants for one tile, plus the props that remain once they have room.
 * `density` < 1 (low quality) keeps only the first worker per tile; animals always stay.
 */
export function placeActors(terrain: Terrain, center: Vec2, seed: number, props: PropInstance[], density = 1): TileLife {
  const rand = new Rand(seed ^ 0x5bd1e995);
  const ground = { terrain, seed, center };
  const y = (x: number, z: number) => groundY(terrain, seed, center, x, z);
  let kept = props;
  const actors: Actor[] = [];
  /** Animals are cheap and stay at every quality level. */
  const animals: Actor[] = [];
  const effects: Effect[] = [];

  /** Drop props whose footprint overlaps a disc (world x/z), except `keep`. */
  const clear = (x: number, z: number, r: number, keep: PropInstance[] = []) => {
    kept = kept.filter((p) => keep.includes(p) || Math.hypot(p.x - x, p.z - z) >= r + FOOTPRINT[p.kind] * p.scale * 0.7);
  };
  const clearPath = (a: Vec2, b: Vec2, r: number, keep: PropInstance[] = []) => {
    kept = kept.filter((p) => keep.includes(p) || distToSegment(p, a, b) >= r + FOOTPRINT[p.kind] * p.scale * 0.7);
  };
  /** A free spot at `radius` from the center, trying angles from a seeded start. */
  const ring = (radius: number, start: number): Vec2 => {
    for (let k = 0; k < 12; k++) {
      const a = start + (k * Math.PI) / 6;
      const u = Math.cos(a) * radius;
      const v = Math.sin(a) * radius;
      if (onTile(u, v)) return { x: center.x + u, z: center.z + v };
    }
    return { x: center.x + radius, z: center.z };
  };
  const person = (kind: ActorKind, p: Vec2, yaw: number, extra: Partial<Actor> = {}): Actor => ({
    kind,
    x: p.x,
    y: y(p.x, p.z),
    z: p.z,
    yaw,
    scale: rand.range(0.92, 1.08),
    phase: rand.next(),
    ground,
    ...extra,
  });
  const toCenter = (p: Vec2) => yawToward({ x: center.x - p.x, z: center.z - p.z });

  switch (terrain) {
    case 'fields': {
      const a = rand.range(0, Math.PI * 2);
      const p = ring(0.56, a);
      clear(p.x, p.z, 0.13);
      actors.push(person('harvester', p, toCenter(p) + Math.PI / 2));
      const q = ring(0.58, a + 2.2);
      clear(q.x, q.z, 0.1);
      actors.push(person('gatherer', q, toCenter(q) + rand.range(-0.6, 0.6)));
      break;
    }
    case 'pasture': {
      // The flock placed as props becomes animated: same spots, turned to face along their length.
      const flock = kept.filter((p) => p.kind === 'sheep');
      kept = kept.filter((p) => p.kind !== 'sheep');
      for (const s of flock) {
        animals.push({ kind: 'sheep', x: s.x, y: s.y, z: s.z, yaw: s.yaw + Math.PI / 2, scale: s.scale / SHEEP_PROP_SCALE, phase: rand.next(), ground });
      }
      for (const s of flock) {
        // Stand at the sheep's flank (its local ±z as a prop), on whichever side has room.
        const side = forward(s.yaw);
        const gap = 0.075 * (s.scale / SHEEP_PROP_SCALE);
        const cands = [1, -1].map((k) => ({ x: s.x + side.x * gap * k, z: s.z + side.z * gap * k }));
        const spot = cands.find((c) => onTile(c.x - center.x, c.z - center.z, 0.02));
        if (!spot) continue;
        clear(spot.x, spot.z, 0.06);
        actors.push(person('shearer', spot, yawToward({ x: s.x - spot.x, z: s.z - spot.z })));
        break;
      }
      break;
    }
    case 'hills': {
      const kiln = kept.find((p) => p.kind === 'kiln');
      const pit0 = kept.find((p) => p.kind === 'claypit');
      if (kiln) {
        const f = forward(kiln.yaw);
        const k = kiln.scale;
        effects.push({ kind: 'kilnFire', x: kiln.x + f.x * 0.084 * k, y: kiln.y + 0.048 * k, z: kiln.z + f.z * 0.084 * k, yaw: kiln.yaw, scale: k, phase: rand.next() });
        // Chimney top: local (0.035, 0.2, -0.035) turned by yaw.
        const cx = 0.035 * Math.cos(kiln.yaw) + -0.035 * Math.sin(kiln.yaw);
        const cz = -0.035 * Math.sin(kiln.yaw) + -0.035 * Math.cos(kiln.yaw);
        effects.push({ kind: 'smoke', x: kiln.x + cx * k, y: kiln.y + 0.2 * k, z: kiln.z + cz * k, yaw: 0, scale: k, phase: rand.next() });

        const door = { x: kiln.x + f.x * 0.17 * k, z: kiln.z + f.z * 0.17 * k };
        const stack = kept.find((p) => p.kind === 'bricks' && Math.hypot(p.x - door.x, p.z - door.z) < 0.45);
        let far: Vec2 | null = null;
        if (stack && onTile(stack.x - center.x, stack.z - center.z, -0.02)) {
          const d = Math.hypot(stack.x - door.x, stack.z - door.z) || 1;
          far = { x: stack.x + ((door.x - stack.x) / d) * 0.07, z: stack.z + ((door.z - stack.z) / d) * 0.07 };
        }
        // No stack nearby: walk out to the side and back. Shorter walks when the kiln sits near the edge.
        for (const len of [0.24, 0.18, 0.13]) {
          for (const turn of [1.2, -1.2, 2.0, -2.0, 0.5, -0.5, Math.PI]) {
            if (far) break;
            const g = forward(kiln.yaw + turn);
            const c = { x: door.x + g.x * len, z: door.z + g.z * len };
            if (onTile(c.x - center.x, c.z - center.z)) far = c;
          }
        }
        if (far) {
          clearPath(door, far, 0.045, [kiln, ...(stack ? [stack] : []), ...(pit0 ? [pit0] : [])]);
          actors.push(person('brickCarrier', door, kiln.yaw + Math.PI, { to: { x: far.x, y: y(far.x, far.z), z: far.z } }));
        }
      }
      const pit = pit0;
      if (pit && density >= 1) {
        // Kneel at the pit's edge: away from the tile center if there's room, else wherever there is.
        const out = Math.atan2(pit.z - center.z, pit.x - center.x);
        for (const turn of [0, 1, -1, 2, -2, 3]) {
          const a = out + (turn * Math.PI) / 3;
          const spot = { x: pit.x + Math.cos(a) * 0.15 * pit.scale, z: pit.z + Math.sin(a) * 0.15 * pit.scale };
          if (!onTile(spot.x - center.x, spot.z - center.z, 0)) continue;
          // Pit on his left, so the mold board in front of him stands on firm ground.
          const yaw = yawToward({ x: pit.x - spot.x, z: pit.z - spot.z }) - Math.PI / 2;
          const f = forward(yaw);
          clear(spot.x, spot.z, 0.06, [pit]);
          clear(spot.x + f.x * 0.055, spot.z + f.z * 0.055, 0.05, [pit]);
          actors.push(person('brickMolder', spot, yaw));
          break;
        }
      }
      break;
    }
    case 'mountains': {
      const peaks = kept.filter((p) => p.kind === 'peak').sort((a, b) => b.scale - a.scale);
      const peak = peaks[0];
      if (peak) {
        // Hang on the face that looks toward the default camera (+z), turned a little by the seed.
        const yaw = rand.range(-0.5, 0.5);
        const d = forward(yaw);
        const H = 0.5 * peak.scale;
        const R = 0.24 * peak.scale;
        const h = 0.42 * H;
        const r = R * (1 - 0.42) + 0.012;
        const top = { x: peak.x, y: peak.y + H * 0.97, z: peak.z };
        actors.push({
          kind: 'ropeMiner',
          x: peak.x + d.x * r,
          y: peak.y + h,
          z: peak.z + d.z * r,
          yaw: yaw + Math.PI,
          scale: 0.95,
          phase: rand.next(),
          ground,
          to: top,
        });
      }
      const mine = kept.find((p) => p.kind === 'mine');
      if (mine && density >= 1) {
        const jitter = rand.range(-0.4, 0.4);
        // Stand at the entrance; when that is past the tile's edge, step round to the side,
        // and failing that stand on the inland side of the mine.
        const inland = yawToward({ x: center.x - mine.x, z: center.z - mine.z });
        const headings = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8].map((t) => mine.yaw + t).concat(inland);
        for (const [i, h] of headings.entries()) {
          const f = forward(h);
          const spot = { x: mine.x + f.x * 0.2 * mine.scale, z: mine.z + f.z * 0.2 * mine.scale };
          if (i < headings.length - 1 && hexNorm(spot.x - center.x, spot.z - center.z, TOP_APOTHEM) > 0.95) continue;
          // Never clear away the peak the rope miner hangs on: he would be left dangling in the air.
          if (peak && i < headings.length - 1 && Math.hypot(spot.x - peak.x, spot.z - peak.z) < 0.08 + FOOTPRINT.peak * peak.scale * 0.7) continue;
          clear(spot.x, spot.z, 0.08, peak ? [mine, peak] : [mine]);
          actors.push(person('pickMiner', spot, yawToward({ x: mine.x - spot.x, z: mine.z - spot.z }) + jitter));
          break;
        }
      }
      break;
    }
    case 'desert': {
      // placeProps already keeps the desert props off this track.
      const loop = CAMEL_LOOP;
      actors.push({ kind: 'camel', x: center.x + loop, y: y(center.x + loop, center.z), z: center.z, yaw: 0, scale: 1, phase: rand.next(), ground, loop });
      break;
    }
    case 'forest': {
      const p = ring(0.55, rand.range(0, Math.PI * 2));
      clear(p.x, p.z, 0.14);
      actors.push(person('woodcutter', p, toCenter(p) + rand.range(-0.8, 0.8)));
      break;
    }
  }
  return { props: kept, actors: [...(density >= 1 ? actors : actors.slice(0, 1)), ...animals], effects };
}
