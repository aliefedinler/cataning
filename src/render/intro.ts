import { CatmullRomCurve3, Vector3 } from 'three';
import type { HexId, Terrain } from '../engine';
import { APOTHEM, TILE_TOP, WATER_LEVEL } from './constants';
import { hexNorm, type BoardLayout, type HexLayout } from './layout';

/**
 * The opening flight: a drone-style camera path that skims in from the sea,
 * makes a slow tracking pass past one tile of every terrain, then climbs back
 * to the table view the title screen starts from. Pure math (three's curve
 * and vector types only), so it is unit-tested in Node.
 */

/** Height of the tallest things on each kind of tile above the tile top: pines, peaks, the kiln, cacti. */
const CANOPY: Record<Terrain, number> = { forest: 0.6, mountains: 0.95, hills: 0.45, pasture: 0.2, fields: 0.14, desert: 0.3 };
/** Where the camera looks on each tile, above the tile top. */
const SUBJECT: Record<Terrain, number> = { forest: 0.2, mountains: 0.42, hills: 0.14, pasture: 0.07, fields: 0.05, desert: 0.08 };
/** Flying height above the tile top at the start and the end of the pass. Mountains get a rising reveal over the crest. */
const PASS: Record<Terrain, [number, number]> = {
  forest: [0.78, 0.7],
  mountains: [0.7, 1.25],
  hills: [0.5, 0.42],
  pasture: [0.3, 0.27],
  fields: [0.34, 0.4],
  desert: [0.32, 0.4],
};
/** Lower-third caption for each pass. */
export const INTRO_CAPTION: Record<Terrain, string> = {
  forest: 'Forest · timber',
  hills: 'Hills · clay',
  pasture: 'Pasture · wool',
  fields: 'Fields · grain',
  mountains: 'Mountains · stone',
  desert: 'Desert',
};
/** The order terrains are picked in (each gets the tile that spreads the tour out best). */
const PICK_ORDER: Terrain[] = ['mountains', 'forest', 'fields', 'pasture', 'hills', 'desert'];

/** Seconds the whole flight takes, from the first frame to the table view. */
export const INTRO_SECONDS = 40;
/** Field of view while flying (the table view uses the canvas's own, narrower one). */
export const INTRO_FOV = 46;
/** The camera never comes closer than this to the ground, trees or peaks below it. */
export const MIN_CLEARANCE = 0.13;

/** Half the length of a tracking pass along the direction of travel, and how far to the side of the subject it runs. */
const PASS_HALF = 0.85;
const PASS_SIDE = 1.45;
/** How much slower the camera moves during a pass than in between. */
const PASS_SLOW = 0.45;
const SAMPLES = 2400;
/** A stop's caption shows while its subject is within this angle (radians) of the view's center. */
const CAPTION_ANGLE = 0.5;
/** Blur radius, in samples, that turns the waypoint polyline into flowing curves. */
const PATH_SMOOTH = 70;
/** Blur radius, in samples, for changes of speed. */
const SPEED_SMOOTH = 160;
/** How far the view turns from straight ahead toward the subject: between passes, and during one. */
const SUBJECT_PULL = 0.35;
const PASS_PULL = 1;
/** Stiffness of the camera gimbal (per second): lower is lazier, smoother pans. */
const GIMBAL = 2;

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Three passes of a box blur (close to a Gaussian), with the ends held in place. */
function blur(values: number[], radius: number): number[] {
  let a = values.slice();
  const n = a.length;
  for (let pass = 0; pass < 3; pass++) {
    const sum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i]! + a[i]!;
    const b = a.slice();
    for (let i = 1; i < n - 1; i++) {
      const r = Math.min(radius, i, n - 1 - i);
      b[i] = (sum[i + r + 1]! - sum[i - r]!) / (2 * r + 1);
    }
    a = b;
  }
  return a;
}

/** Top of whatever is under (x, z): water, a tile, or the trees and peaks on it. */
export function obstacleTop(hexes: readonly HexLayout[], x: number, z: number): number {
  let top = WATER_LEVEL;
  for (const h of hexes) {
    const u = x - h.center.x;
    const v = z - h.center.z;
    if (u * u + v * v > 1.6) continue;
    const rho = hexNorm(u, v, APOTHEM);
    // The tile itself, and what grows on it, thinning out toward the rim and a little past it.
    if (rho <= 1) top = Math.max(top, TILE_TOP);
    top = Math.max(top, TILE_TOP + CANOPY[h.terrain] * (1 - smooth(0.55, 1.2, rho)));
  }
  return top;
}

/** Ground (not trees) under (x, z): the tile top or the water. */
function groundTop(hexes: readonly HexLayout[], x: number, z: number): number {
  for (const h of hexes) if (hexNorm(x - h.center.x, z - h.center.z, APOTHEM) <= 1) return TILE_TOP;
  return WATER_LEVEL;
}

/** One tile of each terrain on the island, spread around it, in flying order (ending at the front). */
export function pickStops(hexes: readonly HexLayout[]): HexLayout[] {
  const chosen: HexLayout[] = [];
  const angle = (h: HexLayout) => Math.atan2(h.center.z, h.center.x);
  const radius = (h: HexLayout) => Math.hypot(h.center.x, h.center.z);
  for (const t of PICK_ORDER) {
    let best: HexLayout | null = null;
    let score = -Infinity;
    for (const h of hexes) {
      if (h.terrain !== t) continue;
      // Prefer the coast (the sea behind the subject), and tiles away from the ones already picked.
      let gap = Math.PI;
      for (const c of chosen) {
        if (radius(c) < 0.5 || radius(h) < 0.5) continue;
        const d = Math.abs(((angle(h) - angle(c) + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        gap = Math.min(gap, d);
      }
      const s = radius(h) * 0.35 + gap;
      if (s > score) {
        score = s;
        best = h;
      }
    }
    if (best) chosen.push(best);
  }
  // Around the island by angle; the middle tile (if any) goes where it adds the least distance.
  const ring = chosen.filter((h) => radius(h) >= 0.5).sort((a, b) => angle(a) - angle(b));
  const middle = chosen.filter((h) => radius(h) < 0.5);
  // End at the front (the side the table view looks from), so the climb out is short.
  const front = Math.PI / 2;
  let last = 0;
  ring.forEach((h, i) => {
    const d = (a: HexLayout) => Math.abs(((angle(a) - front + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (d(h) < d(ring[last]!)) last = i;
  });
  const order = [...ring.slice(last + 1), ...ring.slice(0, last + 1)];
  for (const m of middle) {
    let at = 0;
    let cost = Infinity;
    for (let i = 1; i < order.length; i++) {
      const a = order[i - 1]!.center;
      const b = order[i]!.center;
      const c = Math.hypot(a.x - m.center.x, a.z - m.center.z) + Math.hypot(b.x - m.center.x, b.z - m.center.z) - Math.hypot(a.x - b.x, a.z - b.z);
      if (c < cost) {
        cost = c;
        at = i;
      }
    }
    order.splice(order.length > 1 ? at : 0, 0, m);
  }
  return order;
}

/** A camera pose at one moment of the flight. */
export interface IntroFrame {
  position: Vector3;
  look: Vector3;
  /** Roll about the view axis (radians), a gentle bank into turns. */
  roll: number;
  fov: number;
  /** 1 while flying, easing to 0 on the climb back to the table: drives the cinematic look and light. */
  cinematic: number;
  /** Index of the stop being shown, or -1 between stops. */
  shot: number;
}

export interface IntroPlan {
  stops: { hex: HexId; terrain: Terrain; caption: string; t0: number; t1: number; x: number; y: number; z: number }[];
  /** When the climb back to the table begins (the title shows from here). */
  finale: number;
  duration: number;
  /** Per sample: time, position, look target, roll. */
  times: Float64Array;
  points: Vector3[];
  looks: Vector3[];
  rolls: Float64Array;
  /** Arc length of the samples where the cinematic look starts to fade and the field of view narrows. */
  fadeFrom: number;
}

/**
 * Plan the flight for a board. `end` is the table view's camera position and
 * target, so the flight lands exactly where the interactive camera takes over.
 */
export function planIntro(layout: BoardLayout, end: { position: Vector3; target: Vector3 }, duration = INTRO_SECONDS): IntroPlan {
  const hexes = layout.hexes;
  const stops = pickStops(hexes);
  const flat = (v: Vector3) => new Vector3(v.x, 0, v.z);
  const subject = (h: HexLayout) => new Vector3(h.center.x, TILE_TOP + SUBJECT[h.terrain], h.center.z);

  // Where each pass starts and ends: alongside the subject on its inland side, moving toward the next
  // stop, so the camera looks across the land with the sea behind (not at the tile's outer wall).
  const firstDir = stops.length ? flat(subject(stops[0]!)).normalize() : new Vector3(0, 0, 1);
  if (firstDir.lengthSq() < 0.5) firstDir.set(0, 0, 1);
  const start = firstDir.clone().multiplyScalar(6.6).setY(0.85);
  const approach = firstDir.clone().multiplyScalar(5.1).setY(0.42);
  // `look` null: the view keeps easing from the previous subject to the next one through this point.
  const way: { p: Vector3; look: Vector3 | null; slow: boolean; stop: number }[] = [];
  const s0 = stops[0] ? subject(stops[0]) : end.target.clone();
  way.push({ p: start, look: s0, slow: false, stop: -1 });
  way.push({ p: approach, look: s0, slow: false, stop: -1 });
  stops.forEach((h, i) => {
    const c = subject(h);
    const prev = i === 0 ? approach : subject(stops[i - 1]!);
    const next = i === stops.length - 1 ? end.position : subject(stops[i + 1]!);
    const t = flat(next).sub(flat(prev));
    if (t.lengthSq() < 1e-6) t.set(1, 0, 0);
    t.normalize();
    // Inward, toward the middle of the island, square to the direction of travel. The first and
    // last passes stay on the sea side instead: the flight arrives from the sea and leaves toward
    // the table view, and the subject must stay in front of the camera on the way in and out.
    const seaward = i === 0 || i === stops.length - 1;
    const out = seaward ? flat(c) : flat(c).negate();
    out.addScaledVector(t, -out.dot(t));
    if (out.lengthSq() < 0.04) out.set(-t.z, 0, t.x);
    out.normalize();
    const [ya, yb] = PASS[h.terrain];
    const a = c.clone().addScaledVector(t, -PASS_HALF).addScaledVector(out, PASS_SIDE).setY(TILE_TOP + ya);
    const b = c.clone().addScaledVector(t, PASS_HALF).addScaledVector(out, PASS_SIDE).setY(TILE_TOP + yb);
    if (i > 0) {
      // Between passes: a gentle arc, a little higher than either end, swinging out over the coast.
      const before = way[way.length - 1]!.p;
      const mid = before.clone().add(a).multiplyScalar(0.5);
      const swing = flat(mid);
      if (swing.lengthSq() > 0.01) mid.addScaledVector(swing.normalize(), 0.35);
      mid.y = Math.max(before.y, a.y) + 0.2;
      way.push({ p: mid, look: null, slow: false, stop: -1 });
    }
    way.push({ p: a, look: c, slow: true, stop: i });
    way.push({ p: b, look: c, slow: true, stop: i });
  });
  // The climb: up and back off the last subject, then out to the table view.
  const lastB = way[way.length - 1]!.p;
  const back = flat(lastB).sub(flat(end.position));
  const climb = lastB.clone().addScaledVector(back.lengthSq() > 0.01 ? back.normalize() : new Vector3(), -0.9);
  climb.y = lastB.y + 1.1;
  way.push({ p: climb, look: null, slow: false, stop: -1 });
  way.push({ p: end.position.clone(), look: end.target.clone(), slow: false, stop: -1 });

  const curve = new CatmullRomCurve3(
    way.map((w) => w.p),
    false,
    'centripetal',
  );

  // Even samples along the curve, lifted clear of the ground, trees and peaks.
  const n = SAMPLES;
  const points: Vector3[] = [];
  for (let i = 0; i < n; i++) points.push(curve.getPointAt(i / (n - 1)));
  // Waypoints are found on the unsmoothed curve (smoothing cuts corners, but keeps sample order).
  const raw = points.map((p) => p.clone());
  // Iron out the corners at the waypoints: a drone flies long, flowing curves. The start and the
  // landing keep their exact positions.
  const flowing = blur(
    points.map((p) => p.x),
    PATH_SMOOTH,
  );
  const flowingY = blur(
    points.map((p) => p.y),
    PATH_SMOOTH,
  );
  const flowingZ = blur(
    points.map((p) => p.z),
    PATH_SMOOTH,
  );
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const k = smooth(0, 0.03, u) * (1 - smooth(0.9, 1, u));
    const p = points[i]!;
    p.set(p.x + (flowing[i]! - p.x) * k, p.y + (flowingY[i]! - p.y) * k, p.z + (flowingZ[i]! - p.z) * k);
  }
  const floor = points.map((p) => obstacleTop(hexes, p.x, p.z) + MIN_CLEARANCE);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) points[i]!.y = Math.max(points[i]!.y, floor[i]!);
    // Smooth the lifted heights so the clearance never shows as a bump.
    const y = points.map((p) => p.y);
    const R = 40;
    for (let i = 1; i < n - 1; i++) {
      let sum = 0;
      let k = 0;
      for (let j = Math.max(0, i - R); j <= Math.min(n - 1, i + R); j++) {
        sum += y[j]!;
        k++;
      }
      points[i]!.y = Math.max(sum / k, y[i]!);
    }
  }
  for (let i = 0; i < n; i++) points[i]!.y = Math.max(points[i]!.y, floor[i]!);
  points[n - 1]!.copy(end.position);

  // Which sample each waypoint is nearest to, in order along the path.
  const at: number[] = [];
  let from = 0;
  for (const w of way) {
    let best = from;
    let d = Infinity;
    for (let i = from; i < n; i++) {
      const e = raw[i]!.distanceToSquared(w.p);
      if (e < d) {
        d = e;
        best = i;
      }
      if (e > d * 4 && i > best + 200) break;
    }
    at.push(best);
    from = best;
  }
  at[0] = 0;
  at[at.length - 1] = n - 1;

  // Look targets: hold on each subject through its pass, and ease from one to the next all the
  // way between passes (so the view turns slowly, never whips round).
  const keys = way.flatMap((w, k) => (w.look ? [{ i: at[k]!, look: w.look }] : []));
  const looks: Vector3[] = new Array(n);
  for (let k = 0; k + 1 < keys.length; k++) {
    const i0 = keys[k]!.i;
    const i1 = Math.max(keys[k + 1]!.i, i0 + 1);
    // Let go of the last subject early and settle on the next one well before reaching it.
    const i2 = i1;
    for (let i = i0; i <= Math.min(i1, n - 1); i++) looks[i] = keys[k]!.look.clone().lerp(keys[k + 1]!.look, smooth(i0, i2, i));
  }
  for (let i = 0; i < n; i++) looks[i] ??= end.target.clone();

  // Speed: slower near the ground and during passes (so the apparent speed stays calm), faster high up.
  const arc = new Float64Array(n);
  for (let i = 1; i < n; i++) arc[i] = arc[i - 1]! + points[i]!.distanceTo(points[i - 1]!);
  const length = arc[n - 1]!;
  const slow = new Float64Array(n);
  for (let k = 0; k + 1 < way.length; k++) {
    if (!(way[k]!.slow && way[k + 1]!.slow)) continue;
    const i0 = at[k]!;
    const i1 = at[k + 1]!;
    const ramp = Math.max(1, Math.round((i1 - i0) * 0.8));
    for (let i = Math.max(0, i0 - ramp); i <= Math.min(n - 1, i1 + ramp); i++) slow[i] = Math.max(slow[i]!, smooth(i0 - ramp, i0, i) * (1 - smooth(i1, i1 + ramp, i)));
  }
  const cruiseSpeed = (i: number) => {
    const p = points[i]!;
    const h = Math.max(0, p.y - groundTop(hexes, p.x, p.z));
    return (0.3 + 0.45 * h) * (1 - (1 - PASS_SLOW) * slow[i]!);
  };
  // Speed changes are spread out over a long stretch, so the camera never visibly brakes or surges.
  const cruise = blur(Array.from({ length: n }, (_, i) => cruiseSpeed(i)), SPEED_SMOOTH);
  const speed = (i: number) => {
    const u = arc[i]! / length;
    // Ease in from a hover at the start, and settle into the table view at the end.
    return cruise[i]! * (0.14 + 0.86 * smooth(0, 0.06, u)) * (0.08 + 0.92 * smooth(0, 0.14, 1 - u));
  };
  const times = new Float64Array(n);
  for (let i = 1; i < n; i++) times[i] = times[i - 1]! + (arc[i]! - arc[i - 1]!) / (0.5 * (speed(i) + speed(i - 1)));
  const scale = duration / times[n - 1]!;
  for (let i = 0; i < n; i++) times[i]! *= scale;

  // A gimbal: the view direction follows the planned one through a critically damped spring,
  // so pans start and stop softly and never snap. It lets go near the end, where the view
  // must land exactly on the table camera's.
  // The camera mostly looks where it is flying, tipped down a little, and turns toward each
  // subject as it passes (more during a pass, less in between), like a drone pilot framing a reveal.
  const climbU = arc[at[at.length - 3]!]! / length;
  const dirOf = (i: number) => {
    const ahead = points[Math.min(n - 1, i + 24)]!.clone().sub(points[Math.max(0, i - 24)]!);
    const toSubject = looks[i]!.clone().sub(points[i]!).normalize();
    // Look at the subject from a little higher than it is: the horizon stays in the shot.
    toSubject.y = toSubject.y * 0.6 + 0.02;
    toSubject.normalize();
    if (ahead.lengthSq() < 1e-8) return toSubject;
    ahead.normalize();
    ahead.y -= 0.06;
    ahead.normalize();
    const u = arc[i]! / length;
    // Fully on the subject: at the start (the island ahead), on the closing pull-back (flying
    // backward and up, where "ahead" is the sky), and whenever ahead points away from the subject.
    const away = smooth(0.25, -0.35, ahead.dot(toSubject));
    const w = Math.max(1 - smooth(0.02, 0.08, u), smooth(climbU - 0.01, climbU + 0.03, u), away, SUBJECT_PULL + (PASS_PULL - SUBJECT_PULL) * slow[i]!);
    return ahead.multiplyScalar(1 - w).addScaledVector(toSubject, w).normalize();
  };
  const gimbal = dirOf(0);
  const spin = new Vector3();
  const acc = new Vector3();
  for (let i = 1; i < n; i++) {
    const dt = times[i]! - times[i - 1]!;
    const want = dirOf(i);
    acc.copy(want).sub(gimbal).multiplyScalar(GIMBAL * GIMBAL).addScaledVector(spin, -2 * GIMBAL);
    spin.addScaledVector(acc, dt);
    gimbal.addScaledVector(spin, dt).normalize();
    const reach = looks[i]!.distanceTo(points[i]!);
    const held = points[i]!.clone().addScaledVector(gimbal, reach);
    looks[i] = held.lerp(looks[i]!, smooth(0.86, 1, arc[i]! / length));
  }

  // A slight bank into turns, from the sideways acceleration.
  const rolls = new Float64Array(n);
  const vel = (i: number) => {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    return points[b]!.clone().sub(points[a]!).divideScalar(Math.max(1e-4, times[b]! - times[a]!));
  };
  for (let i = 2; i < n - 2; i++) {
    const v0 = vel(i - 1);
    const v1 = vel(i + 1);
    const acc = v1.clone().sub(v0).divideScalar(Math.max(1e-4, times[i + 1]! - times[i - 1]!));
    const dir = vel(i).setY(0);
    if (dir.lengthSq() < 1e-6) continue;
    dir.normalize();
    const side = dir.x * acc.z - dir.z * acc.x;
    rolls[i] = Math.max(-0.07, Math.min(0.07, -side * 0.05));
  }
  for (let pass = 0; pass < 4; pass++) {
    const r = Float64Array.from(rolls);
    for (let i = 1; i < n - 1; i++) {
      let sum = 0;
      let k = 0;
      for (let j = Math.max(0, i - 30); j <= Math.min(n - 1, i + 30); j++) {
        sum += r[j]!;
        k++;
      }
      rolls[i] = sum / k;
    }
  }
  // No bank at the very end, where the table camera takes over.
  for (let i = 0; i < n; i++) rolls[i]! *= 1 - smooth(0.85, 1, arc[i]! / length);

  const climbAt = at[at.length - 3]!;
  const stopsOut = stops.map((h, i) => {
    const k = way.findIndex((w) => w.stop === i);
    return { hex: h.id, terrain: h.terrain, caption: INTRO_CAPTION[h.terrain], t0: times[at[k]!]!, t1: times[at[k + 1]!]!, x: h.center.x, y: TILE_TOP + SUBJECT[h.terrain], z: h.center.z };
  });
  return { stops: stopsOut, finale: times[climbAt]!, duration, times, points, looks, rolls, fadeFrom: arc[climbAt]! };
}

/** The camera pose `t` seconds into the flight. */
export function introAt(plan: IntroPlan, t: number, endFov: number): IntroFrame {
  const { times, points, looks, rolls } = plan;
  const n = times.length;
  const time = Math.min(plan.duration, Math.max(0, t));
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! <= time) lo = mid;
    else hi = mid;
  }
  const k = times[hi]! > times[lo]! ? (time - times[lo]!) / (times[hi]! - times[lo]!) : 0;
  const position = points[lo]!.clone().lerp(points[hi]!, k);
  const look = looks[lo]!.clone().lerp(looks[hi]!, k);
  const roll = rolls[lo]! + (rolls[hi]! - rolls[lo]!) * k;
  const f = smooth(plan.finale, plan.duration, time);
  // The caption names the tile actually in the middle of the frame: of the stops around this
  // time, the one whose subject sits closest to the view's center, if it is near the center.
  // Compared across the ground only: the framing keeps subjects low in the frame, under the horizon.
  const ray = look.clone().sub(position).setY(0);
  let shot = -1;
  let best = CAPTION_ANGLE;
  plan.stops.forEach((s, i) => {
    if (time < s.t0 - 2 || time > s.t1 + 2) return;
    const to = new Vector3(s.x - position.x, 0, s.z - position.z);
    if (to.length() > 3 || ray.lengthSq() < 1e-8) return;
    const a = ray.angleTo(to);
    if (a < best) {
      best = a;
      shot = i;
    }
  });
  return { position, look, roll, fov: INTRO_FOV + (endFov - INTRO_FOV) * f, cinematic: 1 - f, shot };
}
