import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from 'three';
import { groundY, PERSON_HEIGHT, yawToward, type Actor, type Effect } from '../actors';
import { hash2 } from '../noise';
import { addStock, crossed, STOCK_MAX, stockFor, type Stocks, type TileStock } from '../stock';
import { live } from './live';

/**
 * Animated inhabitants. Every figure is a small hierarchy of joints (Object3D)
 * whose leaves are body parts. All parts of one primitive shape across the
 * whole island share one InstancedMesh, so ~60 figures cost 5 draw calls.
 * Each frame: pose the joints, update world matrices, copy them to the instances.
 *
 * People have elbows and knees. Hands that hold a tool are placed on its grip
 * with two-bone IK, so both hands stay on the handle through the swing.
 *
 * Attention: when the camera comes close, a figure's work clock slows to a stop,
 * it turns toward the camera, looks at it, and waves with whichever hand is free.
 */

type V3 = [number, number, number];
type Prim = 'box' | 'ball' | 'cyl' | 'cone' | 'skirt';
const PRIMS: Record<Prim, BufferGeometry> = {
  box: new BoxGeometry(1, 1, 1),
  ball: new IcosahedronGeometry(0.5, 1),
  cyl: new CylinderGeometry(0.5, 0.5, 1, 8),
  cone: new ConeGeometry(0.5, 1, 8),
  skirt: new CylinderGeometry(0.28, 0.5, 1, 10),
};
const PRIM_KEYS = Object.keys(PRIMS) as Prim[];

const SKIN = [0xf0c8a0, 0xe0ac87, 0xc58c63, 0x8d5a3b];
const HAIR = [0x2a1c12, 0x4a3020, 0x7a4e2a, 0xb08a4a, 0x8f8a84];
const SHIRT = [0xf1ece0, 0x9cc3e0, 0xe9dcc0, 0xd7e3c4, 0xc9b8a0];
const TROUSERS = [0x5a4632, 0x34405a, 0x4a4a3c];
const SUSPENDERS = [0x8a2f2a, 0x2b2b2b, 0x3c5a3a];
const STRAW = 0xe2c178;
const HAT_BAND = 0x6b3a2a;
const WOOD = 0x8a6440;
const DARK_WOOD = 0x4e3522;
const STEEL = 0x9aa2ab;
const EDGE = 0xe4e8ec;
const SHOE = 0x2e231b;
const BELT = 0x3b2a1c;
const BRASS = 0xc9a44a;
const EYE = 0x1c1510;
const MOUTH = 0x8a4a3a;
const GREY_HAIR = 0xd8d4ce;
const WHEAT = 0xe8c35b;
const WHEAT_TIP = 0xd9a441;
const WICKER = 0x9a7046;
const CLAY = 0xb5603a;
const BRICK = 0xa8513a;
/** Unfired (green) bricks: paler, duller clay. */
const GREEN_BRICK = 0xc8885e;
const WOOL = 0xf3efe4;
const SHEEP_FACE = 0x35302d;

const UP = new Vector3(0, 1, 0);
const IDENTITY = new Quaternion();
const HIDDEN = new Matrix4().makeScale(1e-5, 1e-5, 1e-5);

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
/** 0 at e0, 1 at e1 (either order), smooth in between. */
const smooth = (e0: number, e1: number, x: number) => ease((x - e0) / (e1 - e0));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

class Rig {
  readonly parts: { obj: Object3D; prim: Prim; color: number }[] = [];
  part(parent: Object3D, prim: Prim, color: number, pos: V3, size: V3, rot?: V3): Object3D {
    const o = new Object3D();
    o.position.set(...pos);
    o.scale.set(...size);
    if (rot) o.rotation.set(...rot);
    parent.add(o);
    this.parts.push({ obj: o, prim, color });
    return o;
  }
  joint(parent: Object3D, pos: V3, rot?: V3): Object3D {
    const o = new Object3D();
    o.position.set(...pos);
    if (rot) o.rotation.set(...rot);
    parent.add(o);
    return o;
  }
  /** A part stretched from `a` to `b` (parent space): width `wx`, depth `wz`, depth axis leaning toward `zHint`. */
  seg(parent: Object3D, prim: Prim, color: number, a: Vector3, b: Vector3, wx: number, wz = wx, zHint: Vector3 = UP): Object3D {
    const y = new Vector3().subVectors(b, a);
    const len = y.length();
    y.divideScalar(len || 1);
    const z = zHint.clone().addScaledVector(y, -zHint.dot(y));
    if (z.lengthSq() < 1e-6) z.set(1, 0, 0).addScaledVector(y, -y.x);
    z.normalize();
    const x = new Vector3().crossVectors(y, z);
    const o = new Object3D();
    o.position.addVectors(a, b).multiplyScalar(0.5);
    o.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
    o.scale.set(wx, len, wz);
    parent.add(o);
    this.parts.push({ obj: o, prim, color });
    return o;
  }
}

// ---------------------------------------------------------------------------
// People. 1 unit tall, feet at the origin, facing +z; their right side is -x.

const HIP_Y = 0.47;
const THIGH = 0.235;
const UPPER = 0.17;
const FORE = 0.165;
const NECK_Y = 0.34;
const HEAD_Y = 0.11;

interface Arm {
  shoulder: Object3D;
  elbow: Object3D;
  hand: Object3D;
  /** -1 right, +1 left. */
  side: number;
}
interface Leg {
  hip: Object3D;
  knee: Object3D;
}
interface Body {
  /** The person's own node: lowered to kneel/crouch, turned to face the camera. */
  stance: Object3D;
  hips: Object3D;
  waist: Object3D;
  neck: Object3D;
  R: Arm;
  L: Arm;
  /** [right, left]; empty under a skirt. */
  legs: Leg[];
}

interface Look {
  skin: number;
  hair: number;
  shirt: number;
  trousers: number;
  suspenders?: number;
  beard?: boolean;
  /** Sleeves rolled to the elbow. */
  rolled?: boolean;
  hat?: 'straw' | 'helmet' | 'cap';
  /** Grandmother: skirt, apron and headscarf instead of trousers and hat. */
  grandma?: { dress: number; scarf: number; apron: number };
}

function person(rig: Rig, stance: Object3D, look: Look): Body {
  const g = look.grandma;
  const legs: Leg[] = [];
  if (!g) {
    for (const side of [-1, 1]) {
      const hip = rig.joint(stance, [side * 0.085, HIP_Y, 0]);
      rig.part(hip, 'box', look.trousers, [0, -0.115, 0], [0.135, 0.25, 0.15]);
      const knee = rig.joint(hip, [0, -THIGH, 0]);
      rig.part(knee, 'box', look.trousers, [0, -0.07, 0], [0.12, 0.15, 0.13]);
      rig.part(knee, 'box', SHOE, [0, -0.17, 0], [0.13, 0.1, 0.14]); // boot shaft
      rig.part(knee, 'box', SHOE, [0, -0.21, 0.035], [0.12, 0.05, 0.2]); // foot
      legs.push({ hip, knee });
    }
  } else {
    for (const side of [-1, 1]) rig.part(stance, 'box', SHOE, [side * 0.07, 0.025, 0.08], [0.1, 0.05, 0.16]);
  }

  const hips = rig.joint(stance, [0, HIP_Y, 0]);
  if (g) {
    rig.part(hips, 'skirt', g.dress, [0, -0.21, 0], [0.44, 0.48, 0.4]);
    rig.part(hips, 'box', g.apron, [0, -0.17, 0.16], [0.24, 0.4, 0.03], [-0.12, 0, 0]);
  } else {
    rig.part(hips, 'box', look.trousers, [0, -0.01, 0], [0.3, 0.12, 0.18]);
    rig.part(hips, 'box', BELT, [0, 0.045, 0], [0.31, 0.035, 0.19]);
    rig.part(hips, 'box', BRASS, [0, 0.045, 0.097], [0.04, 0.028, 0.008]);
  }

  const waist = rig.joint(hips, [0, 0.05, 0]);
  const top = g ? g.dress : look.shirt;
  rig.part(waist, 'box', top, [0, 0.13, 0], [0.29, 0.26, 0.18]);
  rig.part(waist, 'box', top, [0, 0.255, 0], [0.34, 0.09, 0.19]); // shoulders
  rig.part(waist, 'cyl', look.skin, [0, 0.32, 0], [0.08, 0.06, 0.08]); // throat
  if (g) {
    rig.part(waist, 'box', g.apron, [0, 0.15, 0.093], [0.17, 0.17, 0.012]); // apron bib
  } else {
    for (const y of [0.07, 0.14, 0.21]) rig.part(waist, 'box', EYE, [0, y, 0.091], [0.016, 0.016, 0.006]); // buttons
  }
  if (look.suspenders && !g) {
    for (const side of [-1, 1]) {
      rig.part(waist, 'box', look.suspenders, [side * 0.075, 0.15, 0.099], [0.04, 0.3, 0.01]);
      rig.part(waist, 'box', look.suspenders, [side * 0.075, 0.15, -0.099], [0.04, 0.3, 0.01]);
      rig.part(waist, 'box', look.suspenders, [side * 0.075, 0.3, 0], [0.04, 0.01, 0.2]);
      rig.part(waist, 'box', BRASS, [side * 0.075, 0.025, 0.104], [0.03, 0.022, 0.006]);
    }
  }

  const neck = rig.joint(waist, [0, NECK_Y, 0]);
  neck.userData.person = true; // found again for the breath that shows in the cold
  rig.part(neck, 'ball', look.skin, [0, HEAD_Y, 0], [0.2, 0.22, 0.2]);
  rig.part(neck, 'ball', look.skin, [0, 0.095, 0.1], [0.04, 0.05, 0.045]); // nose
  rig.part(neck, 'box', MOUTH, [0, 0.055, 0.09], [0.045, 0.01, 0.012]);
  for (const side of [-1, 1]) {
    rig.part(neck, 'ball', EYE, [side * 0.042, 0.125, 0.088], [0.026, 0.03, 0.02]);
    if (!g) {
      rig.part(neck, 'box', look.hair, [side * 0.042, 0.155, 0.092], [0.045, 0.012, 0.014]); // brow
      rig.part(neck, 'ball', look.skin, [side * 0.1, 0.11, -0.005], [0.03, 0.055, 0.045]); // ear
    }
  }
  if (g) {
    rig.part(neck, 'ball', g.scarf, [0, 0.14, -0.035], [0.235, 0.22, 0.235]);
    rig.part(neck, 'ball', g.scarf, [0, 0.012, 0.055], [0.05, 0.04, 0.04]); // knot under the chin
    rig.part(neck, 'cone', g.scarf, [0, 0.06, -0.13], [0.1, 0.12, 0.05], [-0.45, 0, 0]); // tail at the back
    rig.part(neck, 'box', GREY_HAIR, [0, 0.168, 0.084], [0.11, 0.022, 0.02]); // fringe
  } else {
    rig.part(neck, 'ball', look.hair, [0, 0.145, -0.015], [0.215, 0.18, 0.215]);
    if (look.beard) {
      rig.part(neck, 'ball', look.hair, [0, 0.045, 0.04], [0.18, 0.13, 0.15]);
      rig.part(neck, 'box', look.hair, [0, 0.072, 0.098], [0.07, 0.018, 0.02]); // moustache
    }
  }
  if (look.hat === 'straw') {
    rig.part(neck, 'cyl', STRAW, [0, 0.2, 0], [0.38, 0.018, 0.38]);
    rig.part(neck, 'cyl', STRAW, [0, 0.245, 0], [0.2, 0.08, 0.2]);
    rig.part(neck, 'cyl', HAT_BAND, [0, 0.215, 0], [0.205, 0.02, 0.205]);
  } else if (look.hat === 'helmet') {
    rig.part(neck, 'ball', 0xe6b84a, [0, 0.19, 0], [0.235, 0.16, 0.235]);
    rig.part(neck, 'cyl', 0xd9a83a, [0, 0.165, 0], [0.25, 0.015, 0.25]);
    rig.part(neck, 'cyl', 0xfff3b0, [0, 0.2, 0.115], [0.05, 0.04, 0.05], [Math.PI / 2, 0, 0]); // lamp
  } else if (look.hat === 'cap') {
    rig.part(neck, 'ball', 0x5a3c2a, [0, 0.19, -0.005], [0.225, 0.11, 0.225]);
    rig.part(neck, 'box', 0x5a3c2a, [0, 0.175, 0.1], [0.16, 0.014, 0.08]);
  }

  const arm = (side: number): Arm => {
    const shoulder = rig.joint(waist, [side * 0.2, 0.29, 0]);
    rig.part(shoulder, 'ball', top, [0, -0.01, 0], [0.11, 0.1, 0.11]);
    rig.part(shoulder, 'box', top, [0, -0.085, 0], [0.095, 0.18, 0.1]);
    const elbow = rig.joint(shoulder, [0, -UPPER, 0]);
    rig.part(elbow, 'box', look.rolled ? look.skin : top, [0, -0.08, 0], [0.08, 0.16, 0.085]);
    if (look.rolled) rig.part(elbow, 'box', top, [0, -0.012, 0], [0.1, 0.04, 0.1]); // rolled cuff
    const hand = rig.joint(elbow, [0, -FORE, 0]);
    rig.part(hand, 'ball', look.skin, [0, -0.025, 0.005], [0.07, 0.085, 0.075]);
    rig.part(hand, 'ball', look.skin, [-side * 0.015, -0.01, 0.034], [0.03, 0.045, 0.03]); // thumb
    return { shoulder, elbow, hand, side };
  };
  return { stance, hips, waist, neck, R: arm(-1), L: arm(1), legs };
}

function pick<T>(list: T[], seed: number): T {
  return list[Math.floor(seed * list.length) % list.length]!;
}

function lookFor(a: Actor, i: number): Look {
  const h = (k: number) => hash2(Math.round(a.x * 1000), Math.round(a.z * 1000), i * 7 + k);
  return {
    skin: pick(SKIN, h(1)),
    hair: pick(HAIR, h(5)),
    shirt: pick(SHIRT, h(2)),
    trousers: pick(TROUSERS, h(3)),
    ...(h(4) < 0.65 ? { suspenders: pick(SUSPENDERS, h(6)) } : {}),
    beard: h(7) < 0.3,
    rolled: h(8) < 0.5,
  };
}

// ---------------------------------------------------------------------------
// Arm IK and attention helpers. Scratch objects are shared: nothing here re-enters.

const _inv = new Matrix4();
const _basis = new Matrix4();
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _d = new Vector3();
const _e = new Vector3();
const _f = new Vector3();
const _local = new Vector3();
const _look = new Vector3();
const _wave = new Vector3();
const _wavePole = new Vector3();
const _pole = new Vector3();
const _g = new Vector3();
const _h = new Vector3();
const _q = new Quaternion();
const _euler = new Euler(0, 0, 0, 'YXZ');

/**
 * Two-bone arm from shoulder `s` to target `t` (shoulder-parent space), elbow pointing toward `pole`.
 * Writes the shoulder rotation to `q` and returns the elbow bend.
 */
function solveArm(s: Vector3, t: Vector3, pole: Vector3, q: Quaternion): number {
  const dir = _a.subVectors(t, s);
  const dist = clamp(dir.length(), UPPER - FORE + 1e-3, UPPER + FORE - 1e-4);
  dir.normalize();
  const p = _b.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (p.lengthSq() < 1e-8) p.set(0, 0, -1).addScaledVector(dir, dir.z);
  p.normalize();
  const cosA = clamp((UPPER * UPPER + dist * dist - FORE * FORE) / (2 * UPPER * dist), -1, 1);
  const upper = _c.copy(dir).multiplyScalar(cosA).addScaledVector(p, Math.sqrt(1 - cosA * cosA));
  const fore = _d.copy(dir).multiplyScalar(dist).addScaledVector(upper, -UPPER).divideScalar(FORE);
  const cosB = clamp(upper.dot(fore), -1, 1);
  // The elbow bends about the arm's local x, swinging the forearm toward local +z.
  const z = _e.copy(fore).addScaledVector(upper, -cosB);
  if (z.lengthSq() < 1e-8) z.copy(p).negate();
  else z.normalize();
  const y = upper.negate();
  const x = _f.crossVectors(y, z);
  q.setFromRotationMatrix(_basis.makeBasis(x, y, z));
  return Math.acos(cosB);
}

/** Put the hand on `target` (shoulder-parent space), blended over the current pose by `k`. */
function reachLocal(arm: Arm, target: Vector3, pole: Vector3, k = 1) {
  if (k <= 0) return;
  const bend = solveArm(arm.shoulder.position, target, pole, _q);
  arm.shoulder.quaternion.slerp(_q, k);
  arm.elbow.rotation.set(lerp(arm.elbow.rotation.x, -bend, k), 0, 0);
}

/** Put the hand on a world point. World matrices must be current. */
function reach(arm: Arm, world: Vector3, pole: Vector3, k = 1) {
  if (k <= 0) return;
  _inv.copy(arm.shoulder.parent!.matrixWorld).invert();
  reachLocal(arm, _local.copy(world).applyMatrix4(_inv), pole, k);
}

/** Elbows out and down: for swinging a long tool. */
const choppy = (arm: Arm) => _pole.set(arm.side * 0.8, -0.6, -0.25);
/** Elbows back: for reaching forward and down. */
const reachy = (arm: Arm) => _pole.set(arm.side * 0.45, -0.35, -0.8);

/** Wave for ~2.7 s, rest ~3.5 s, repeat. */
function waveAmount(wt: number): number {
  const c = wt % 6.5;
  return smooth(0.15, 0.55, c) * (1 - smooth(2.9, 3.4, c));
}

/** Blend a free arm toward hanging relaxed, or waving when `wt` says so. */
function greet(arm: Arm, k: number, wt: number | null) {
  if (k <= 0) return;
  const w = wt === null ? 0 : waveAmount(wt);
  const s = arm.side;
  const sway = wt === null ? 0 : Math.sin(wt * 11) * 0.06;
  _wave.set(s * lerp(0.22, 0.3 + sway, w), lerp(-0.02, 0.56, w), lerp(0.06, 0.1, w));
  _wavePole.set(s * lerp(0.2, 1, w), lerp(0, -0.5, w), lerp(-1, -0.3, w));
  reachLocal(arm, _wave, _wavePole, k);
}

/** Turn the head toward the camera, blended by `k`. `headY`: height of the eye line above the pivot. */
function lookAt(neck: Object3D, cam: Vector3, k: number, maxYaw = 1.2, headY = HEAD_Y) {
  if (k <= 0) return;
  _inv.copy(neck.parent!.matrixWorld).invert();
  const v = _look.copy(cam).applyMatrix4(_inv).sub(neck.position);
  v.y -= headY;
  const yaw = clamp(Math.atan2(v.x, v.z), -maxYaw, maxYaw);
  const pitch = clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)), -0.5, 0.75);
  neck.quaternion.slerp(_q.setFromEuler(_euler.set(-pitch, yaw, 0)), k);
}

/** Yaw from the actor's facing to the camera (the root sits in world space). */
function yawTo(root: Object3D, cam: Vector3): number {
  return wrap(Math.atan2(cam.x - root.position.x, cam.z - root.position.z) - root.rotation.y);
}

/** Turn a node toward the camera by `share` of the angle (at most `max`), blended by `k`. */
function turnTo(node: Object3D, root: Object3D, cam: Vector3, share: number, k: number, max = Math.PI) {
  node.rotation.y = k > 0 ? clamp(yawTo(root, cam) * share, -max, max) * k : 0;
}

const UPRIGHT = new Quaternion().setFromEuler(new Euler(0.04, 0, 0));
/** Blend a standing figure back to upright: legs straight, hips square, back straight. */
function stand(b: Body, k: number) {
  if (k <= 0) return;
  for (const l of b.legs) {
    l.hip.quaternion.slerp(IDENTITY, k);
    l.knee.quaternion.slerp(IDENTITY, k);
  }
  b.hips.quaternion.slerp(IDENTITY, k);
  b.waist.quaternion.slerp(UPRIGHT, k);
  b.stance.position.y *= 1 - k;
}

function show(parts: Object3D[], on: boolean) {
  for (const p of parts) p.visible = on;
}

/** Overhead chop: 1 at impact (held briefly), easing up to 0 at the top, then accelerating down. */
function chop(c: number): number {
  if (c < 0.1) return 1;
  if (c < 0.72) return 1 - ease((c - 0.1) / 0.62);
  const k = (c - 0.72) / 0.28;
  return k * k;
}

// ---------------------------------------------------------------------------
// Tools. Each tool's origin is where the hands hold it.

/** Felling axe: knob at the origin, haft along +y, the bit facing +z (the way it swings). */
function axe(rig: Rig, parent: Object3D): Object3D {
  const t = rig.joint(parent, [0, 0, 0]);
  rig.part(t, 'cyl', WOOD, [0, 0.215, 0], [0.034, 0.43, 0.034]);
  rig.part(t, 'ball', DARK_WOOD, [0, 0.008, 0], [0.046, 0.04, 0.046]); // knob
  rig.part(t, 'box', STEEL, [0, 0.4, -0.005], [0.044, 0.07, 0.065]); // eye
  rig.part(t, 'box', STEEL, [0, 0.4, -0.045], [0.048, 0.06, 0.03]); // poll (blunt back)
  rig.part(t, 'box', STEEL, [0, 0.398, 0.065], [0.026, 0.08, 0.08]); // cheek
  rig.part(t, 'cyl', EDGE, [0, 0.398, 0.09], [0.12, 0.012, 0.12], [0, 0, Math.PI / 2]); // curved bit
  return t;
}

/** Pickaxe: knob at the origin, haft along +y, the point facing +z, a flat chisel behind. */
function pickaxe(rig: Rig, parent: Object3D): Object3D {
  const t = rig.joint(parent, [0, 0, 0]);
  rig.part(t, 'cyl', WOOD, [0, 0.21, 0], [0.034, 0.42, 0.034]);
  rig.part(t, 'box', STEEL, [0, 0.41, 0], [0.046, 0.065, 0.06]);
  rig.part(t, 'cone', STEEL, [0, 0.405, 0.11], [0.042, 0.17, 0.046], [Math.PI / 2 + 0.14, 0, 0]);
  rig.part(t, 'cone', STEEL, [0, 0.405, -0.1], [0.055, 0.14, 0.016], [-Math.PI / 2 - 0.14, 0, 0]);
  return t;
}

/** Leaning on a long-handled tool: head on the ground ahead and to the right, knob up by the right hand. */
const LEAN_P = new Vector3(-0.2, 0.03, 0.15);
const LEAN_Q = new Quaternion().setFromEuler(new Euler(Math.PI - 0.15, Math.PI, 0));

/** Shoulder-height swing for a two-handed tool: grip path, tool angle and back bend per `u` (1 = impact). */
function swingTool(tool: Object3D, u: number, centerX: number, r: number, phi: [number, number], angle: [number, number]) {
  const p = lerp(phi[0], phi[1], u);
  tool.position.set(centerX, 0.29 + r * Math.cos(p), r * Math.sin(p));
  tool.rotation.set(lerp(angle[0], angle[1], u), 0, 0);
}

// ---------------------------------------------------------------------------

/** One animated figure: its rig plus a pose function called every frame. */
interface Puppet {
  rig: Rig;
  root: Object3D;
  /** Eye height above the root, world units: where attention is measured from. */
  eyeY: number;
  /** Work clock: runs while nobody is looking closely. */
  clock: number;
  /** 0..1, eased toward 1 while the camera is close. */
  attn: number;
  /** Seconds spent attending (drives the wave). */
  waveT: number;
  /** `t` work clock, `k` attention 0..1, `cam` camera position (world), `wt` wave clock. */
  pose(t: number, k: number, cam: Vector3, wt: number): void;
  /** Extra world-space parts posed by hand (rope). */
  rope?: { obj: Object3D; from: Vector3; to: () => Vector3 };
  /** The scaled body under the root: tilted a little when the figure hunches and shivers in the cold. */
  body: Object3D;
}

function buildPuppet(a: Actor, i: number, stocks: Stocks): Puppet {
  const rig = new Rig();
  const root = new Object3D();
  root.position.set(a.x, a.y, a.z);
  root.rotation.y = a.yaw;
  const S = PERSON_HEIGHT * a.scale;
  const body = new Object3D();
  body.scale.setScalar(S);
  root.add(body);
  const stance = rig.joint(body, [0, 0, 0]);
  const look = lookFor(a, i);
  // The tile's stockpile this figure adds to (a throwaway one for figures with no tile).
  const stock: TileStock = a.hex !== undefined ? stockFor(stocks, a.hex) : { n: 0, drying: 0, takenRoll: -1 };
  /** Work clock at the previous frame, to spot the moments work completes. */
  let prevT: number | null = null;
  const since = (t: number): number => {
    const p = prevT ?? t;
    prevT = t;
    return p;
  };
  const make = (pose: Puppet['pose'], extra: Partial<Puppet> = {}): Puppet => ({
    rig,
    root,
    eyeY: 0.85 * S,
    clock: a.phase * 10,
    attn: 0,
    waveT: 0,
    pose,
    body,
    ...extra,
  });

  switch (a.kind) {
    case 'harvester': {
      const b = person(rig, stance, { ...look, hat: 'straw', rolled: true });
      // Cut stalks lying in a row to his left.
      for (let k = 0; k < 4; k++) rig.part(body, 'box', WHEAT, [0.34 + k * 0.1, 0.015, 0.32 - k * 0.07], [0.06, 0.03, 0.3], [0, 0.9 + k * 0.1, 0]);

      // Scythe, built in hip space at the start of a stroke. Long snath from the heel on the ground
      // up past the left hip, two short handles (nibs), and a long blade lying flat, pointing left
      // with its edge toward the mower. Left hand on the top nib, right hand on the lower one.
      const scythe = rig.joint(b.hips, [0, 0, 0]);
      const heel = new Vector3(-0.3, -0.43, 0.52);
      const up = new Vector3(0.613, 0.664, -0.429).normalize();
      const at = (d: number) => heel.clone().addScaledVector(up, d);
      rig.seg(scythe, 'cyl', WOOD, heel, at(0.86), 0.03);
      rig.seg(scythe, 'cyl', STEEL, heel, at(0.05), 0.04); // ferrule
      const nib = new Vector3(-0.55, 0.2, -0.8);
      nib.addScaledVector(up, -nib.dot(up)).normalize();
      const grips = [0.8, 0.5].map((d) => {
        const p = at(d);
        rig.seg(scythe, 'cyl', WOOD, p, p.clone().addScaledVector(nib, 0.075), 0.024);
        return p.clone().addScaledVector(nib, 0.055);
      });
      const gripL = grips[0]!;
      const gripR = grips[1]!;
      const mid = heel.clone().add(new Vector3(0.24, 0.005, 0.08));
      const tip = mid.clone().add(new Vector3(0.22, 0, -0.035));
      rig.seg(scythe, 'box', STEEL, heel, mid, 0.06, 0.01);
      rig.seg(scythe, 'cone', STEEL, mid, tip, 0.06, 0.01);
      rig.seg(scythe, 'box', EDGE, heel.clone().add(new Vector3(0, 0, -0.026)), mid.clone().add(new Vector3(0, 0, -0.026)), 0.012, 0.012);
      // Resting: snath stood upright on its heel by his right foot, blade on the ground.
      const restQ = new Quaternion().setFromUnitVectors(up, new Vector3(0.08, 1, 0.06).normalize());
      const restP = new Vector3(-0.27, -0.45, 0.2).sub(heel.clone().applyQuaternion(restQ));
      const restGrip = at(0.62);
      return make((t, k, cam, wt) => {
        const c = (t / 2.3) % 1;
        // Cutting stroke right to left, then lift the blade a little and swing back.
        const st = c < 0.58 ? ease(c / 0.58) : 1 - ease((c - 0.58) / 0.42);
        const yaw = lerp(-0.75, 0.7, st);
        b.hips.rotation.set(0, yaw, 0);
        b.waist.rotation.set(0.42, yaw * 0.25, 0);
        b.neck.rotation.set(0.25, 0, 0);
        scythe.position.set(0, c < 0.58 ? 0 : Math.sin(((c - 0.58) / 0.42) * Math.PI) * 0.04, 0);
        scythe.quaternion.identity();
        b.legs[0]!.hip.rotation.set(0.12, 0, 0);
        b.legs[0]!.knee.rotation.set(0.25, 0, 0);
        b.legs[1]!.hip.rotation.set(-0.3, 0, 0);
        b.legs[1]!.knee.rotation.set(0.35, 0, 0);
        stance.position.y = -0.02;
        stand(b, k);
        turnTo(stance, root, cam, 1, k);
        scythe.position.lerp(restP, k);
        scythe.quaternion.slerp(restQ, k);
        root.updateMatrixWorld(true);
        reach(b.L, scythe.localToWorld(_g.copy(gripL)), reachy(b.L));
        reach(b.R, scythe.localToWorld(_g.copy(gripR).lerp(restGrip, k)), reachy(b.R));
        greet(b.L, k, wt);
        lookAt(b.neck, cam, k);
      });
    }

    case 'gatherer': {
      const b = person(rig, stance, { ...look, hat: 'straw' });
      const sheaf = rig.joint(b.R.hand, [0, -0.05, 0.02], [0, 0, 1.3]);
      const sheafParts = [
        rig.part(sheaf, 'cyl', WHEAT, [0, 0, 0], [0.07, 0.24, 0.07]),
        rig.part(sheaf, 'cyl', WHEAT_TIP, [0, 0.02, 0], [0.078, 0.025, 0.078]), // tie
        rig.part(sheaf, 'cone', WHEAT_TIP, [0, 0.16, 0], [0.11, 0.1, 0.09], [Math.PI, 0, 0]), // ears fanning out
      ];
      const basket = rig.joint(body, [0.42, 0, 0.12]);
      rig.part(basket, 'skirt', WICKER, [0, 0.11, 0], [0.32, 0.22, 0.32], [Math.PI, 0, 0]);
      rig.part(basket, 'cyl', 0x7a5432, [0, 0.215, 0], [0.33, 0.025, 0.33]); // rim
      rig.part(basket, 'cyl', WHEAT, [0, 0.2, 0], [0.27, 0.05, 0.27]);
      for (let k = 0; k < 3; k++) rig.part(basket, 'cone', WHEAT_TIP, [-0.06 + k * 0.06, 0.27, (k % 2) * 0.05 - 0.02], [0.05, 0.12, 0.05], [0.2 * (k - 1), 0, 0.3 * (1 - k)]);
      // Bound sheaves stood up in a stook beside the basket: one more for every third armful.
      const stook = Array.from({ length: 9 }, (_, n) => {
        const j = rig.joint(body, [0.72 + (n % 3) * 0.1, 0, 0.0 + Math.floor(n / 3) * 0.1], [((n % 3) - 1) * 0.12, 0, (Math.floor(n / 3) - 1) * 0.12]);
        return [
          rig.part(j, 'cyl', WHEAT, [0, 0.12, 0], [0.07, 0.24, 0.07]),
          rig.part(j, 'cyl', WHEAT_TIP, [0, 0.14, 0], [0.078, 0.025, 0.078]),
          rig.part(j, 'cone', WHEAT_TIP, [0, 0.28, 0], [0.1, 0.09, 0.08], [Math.PI, 0, 0]),
        ];
      });
      const ground = new Vector3(-0.1, 0.05, 0.36);
      const over = new Vector3(0.33, 0.36, 0.14);
      const hang = new Vector3();
      return make((t, k, cam, wt) => {
        if (crossed(since(t), t, 10.8, 2.6) > 0) addStock(stock);
        stook.forEach((ps, n) => show(ps, n < stock.n));
        const c = (t / 3.6) % 1;
        // Bend and pick (0–.42), rise and turn to the basket (.42–.6), drop it in, turn back.
        const bend = c < 0.28 ? ease(c / 0.28) : c < 0.42 ? 1 : c < 0.6 ? 1 - ease((c - 0.42) / 0.18) : 0;
        const turn = c < 0.42 ? 0 : c < 0.6 ? ease((c - 0.42) / 0.18) : c < 0.84 ? 1 : 1 - ease((c - 0.84) / 0.16);
        b.hips.rotation.set(0, turn * 0.7, 0);
        b.waist.rotation.set(bend * 1.0, turn * 0.55, 0);
        b.neck.rotation.set(bend * 0.3, 0, 0);
        for (const l of b.legs) {
          l.hip.rotation.set(-bend * 0.7, 0, 0);
          l.knee.rotation.set(bend * 1.2, 0, 0);
        }
        stance.position.y = -bend * 0.08;
        show(sheafParts, c > 0.36 && c < 0.74);
        stand(b, k);
        turnTo(stance, root, cam, 1, k);
        root.updateMatrixWorld(true);
        b.waist.localToWorld(hang.set(-0.22, -0.02, 0.06));
        _g.copy(hang).lerp(body.localToWorld(_h.copy(ground)), bend);
        _g.lerp(body.localToWorld(_h.copy(over)), turn);
        reach(b.R, _g, reachy(b.R));
        b.waist.localToWorld(_g.set(0.22, -0.02, 0.06));
        _g.lerp(b.legs[1]!.knee.localToWorld(_h.set(0, 0.05, 0.08)), bend);
        reach(b.L, _g, reachy(b.L));
        greet(b.R, k, null);
        greet(b.L, k, wt);
        lookAt(b.neck, cam, k);
      });
    }

    case 'shearer': {
      const b = person(rig, stance, { ...look, grandma: { dress: 0x6a4c7a, scarf: 0xc6483f, apron: 0xf2ead8 } });
      // Hand shears: one spring-steel bow in the palm, two blades that close together.
      const shears = rig.joint(b.R.hand, [0, -0.045, 0.01]);
      rig.part(shears, 'box', STEEL, [0, 0, 0], [0.05, 0.016, 0.028]);
      const bladeA = rig.joint(shears, [0.014, 0, 0]);
      const bladeB = rig.joint(shears, [-0.014, 0, 0]);
      rig.part(bladeA, 'cone', EDGE, [0, -0.08, 0], [0.024, 0.16, 0.012], [Math.PI, 0, 0]);
      rig.part(bladeB, 'cone', EDGE, [0, -0.08, 0], [0.024, 0.16, 0.012], [Math.PI, 0, 0]);
      // Clipped wool on the grass.
      for (const [x, z] of [
        [0.12, 0.3],
        [-0.22, 0.26],
        [0.28, 0.2],
      ] as const) {
        rig.part(body, 'ball', WOOL, [x, 0.03, z], [0.16, 0.07, 0.12]);
      }
      // A basket on her right fills with fleece as she clips.
      const woolBasket = rig.joint(body, [-0.4, 0, 0.05]);
      rig.part(woolBasket, 'skirt', WICKER, [0, 0.1, 0], [0.34, 0.2, 0.34], [Math.PI, 0, 0]);
      rig.part(woolBasket, 'cyl', 0x7a5432, [0, 0.2, 0], [0.35, 0.025, 0.35]);
      const fleece = Array.from({ length: 9 }, (_, n) =>
        rig.part(woolBasket, 'ball', WOOL, [((n % 3) - 1) * 0.09, 0.17 + Math.floor(n / 3) * 0.06, ((Math.floor(n / 3) % 2) - 0.5) * 0.08], [0.13, 0.09, 0.12]),
      );
      // The sheep stands about half a body-length ahead (placeActors puts her at its side).
      const cut = new Vector3();
      const hold = new Vector3();
      return make((t, k, cam, wt) => {
        if (crossed(since(t), t, 12, 3) > 0) addStock(stock);
        fleece.forEach((p, n) => (p.visible = n < stock.n));
        const along = Math.sin(t * 0.7) * 0.12;
        b.hips.rotation.set(0.05, 0, 0);
        b.waist.rotation.set(0.62, 0, 0);
        b.neck.rotation.set(0.35, Math.sin(t * 0.5) * 0.15, 0);
        stand(b, k);
        b.waist.quaternion.slerp(_q.setFromEuler(_euler.set(0.12, 0, 0)), k * 0.5);
        turnTo(stance, root, cam, 1, k);
        root.updateMatrixWorld(true);
        reach(b.R, body.localToWorld(cut.set(along - 0.04, 0.5 + Math.abs(Math.sin(t * 1.4)) * 0.02, 0.33)), reachy(b.R));
        reach(b.L, body.localToWorld(hold.set(along + 0.14, 0.52, 0.36)), reachy(b.L));
        greet(b.R, k, null);
        greet(b.L, k, wt);
        lookAt(b.neck, cam, k);
        const snip = Math.abs(Math.sin(t * 7)) * 0.32;
        bladeA.rotation.z = snip;
        bladeB.rotation.z = -snip;
      });
    }

    case 'brickCarrier': {
      const b = person(rig, stance, { ...look, hat: 'cap', rolled: true });
      const load = rig.joint(b.waist, [0, 0.1, 0.2]);
      const brick = (color: number) => [0, 1, 2].map((k) => rig.part(load, 'box', color, [(k % 2) * 0.016 - 0.008, 0.035 + k * 0.066, 0], [0.22, 0.06, 0.11]));
      const green = brick(GREEN_BRICK);
      const fired = brick(BRICK);
      const gr = a.ground;
      // His round: drying rows (pick up green bricks), kiln door (load them, take fired ones out),
      // the finished stack (set them down), and back. Walking speed is steady; work stops pause.
      const route = (a.route ?? [a, a.to ?? a]).map((p) => new Vector3(p.x, p.y, p.z));
      const stops = a.stops ?? [{ at: 0, yaw: a.yaw }];
      const SPEED = 0.085;
      const PAUSE = [1.6, 2.6, 1.5];
      const segs: { t0: number; dur: number; walk: boolean; from: Vector3; to: Vector3; stop: number }[] = [];
      let T = 0;
      route.forEach((p, idx) => {
        const si = stops.findIndex((st) => st.at === idx);
        if (si >= 0) {
          segs.push({ t0: T, dur: PAUSE[si] ?? 1.5, walk: false, from: p, to: p, stop: si });
          T += PAUSE[si] ?? 1.5;
        }
        const next = route[(idx + 1) % route.length]!;
        const dur = Math.max(0.25, Math.hypot(next.x - p.x, next.z - p.z) / SPEED);
        segs.push({ t0: T, dur, walk: true, from: p, to: next, stop: -1 });
        T += dur;
      });
      const mid = (si: number) => {
        const sg = segs.find((x) => x.stop === si);
        return sg ? sg.t0 + sg.dur * 0.5 : 0;
      };
      const [m0, m1, m2] = [mid(0), mid(1), mid(2)];
      const pos = new Vector3();
      const loadWork = new Vector3(0, 0.1, 0.2);
      const loadRest = new Vector3(0.17, 0.08, 0.12); // cradled on the left arm
      const low = new Vector3();
      return make((t, k, cam, wt) => {
        const prev = since(t);
        // Green bricks leave the drying rows; a round's worth of fired bricks joins the stack.
        if (crossed(prev, t, T, m0) > 0) stock.drying = Math.max(0, stock.drying - 3);
        if (crossed(prev, t, T, m2) > 0) addStock(stock);
        const c = ((t % T) + T) % T;
        const seg = segs.find((x) => c >= x.t0 && c < x.t0 + x.dur) ?? segs[0]!;
        const u = (c - seg.t0) / seg.dur;
        const walking = seg.walk;
        pos.lerpVectors(seg.from, seg.to, walking ? u : 0);
        root.rotation.y = walking ? yawToward({ x: seg.to.x - seg.from.x, z: seg.to.z - seg.from.z }) : stops[seg.stop]!.yaw;
        const carryGreen = c >= m0 && c < m1;
        const carryFired = c >= m1 && c < m2;
        const carrying = carryGreen || carryFired;
        show(green, carryGreen);
        show(fired, carryFired);
        const step = t * 9;
        const bob = walking ? Math.abs(Math.sin(step)) * 0.004 * (1 - k) : 0;
        root.position.set(pos.x, groundY(gr.terrain, gr.seed, gr.center, pos.x, pos.z) + bob, pos.z);
        const sw = Math.sin(step) * 0.45;
        // At a stop he crouches in the middle of it (picking up, loading, setting down).
        const bend = walking ? 0 : Math.sin(clamp((u - 0.15) / 0.7, 0, 1) * Math.PI);
        if (walking) {
          // Legs swing; the knee folds while the foot comes forward.
          b.legs[0]!.hip.rotation.set(sw, 0, 0);
          b.legs[0]!.knee.rotation.set(0.8 * Math.max(0, -Math.cos(step)), 0, 0);
          b.legs[1]!.hip.rotation.set(-sw, 0, 0);
          b.legs[1]!.knee.rotation.set(0.8 * Math.max(0, Math.cos(step)), 0, 0);
          b.waist.rotation.set(0.05, 0, 0);
          stance.position.y = 0;
          b.R.shoulder.rotation.set(-sw * 0.8, 0, -0.05);
          b.L.shoulder.rotation.set(sw * 0.8, 0, 0.05);
          b.R.elbow.rotation.set(-0.3, 0, 0);
          b.L.elbow.rotation.set(-0.3, 0, 0);
        } else {
          for (const l of b.legs) {
            l.hip.rotation.set(-0.35 * bend, 0, 0);
            l.knee.rotation.set(0.6 * bend, 0, 0);
          }
          b.waist.rotation.set(0.1 + 0.55 * bend, 0, 0);
          stance.position.y = -0.035 * bend;
        }
        stand(b, k);
        turnTo(stance, root, cam, 1, k);
        load.position.lerpVectors(loadWork, loadRest, k);
        root.updateMatrixWorld(true);
        if (carrying && (walking || bend < 0.5)) {
          reach(b.L, load.localToWorld(_g.set(0.1, 0.01, 0)), reachy(b.L));
          reach(b.R, load.localToWorld(_g.set(-0.1, 0.01, 0)), reachy(b.R));
        } else if (!walking) {
          reach(b.L, stance.localToWorld(low.set(0.1, lerp(0.42, 0.2, bend), 0.36)), reachy(b.L));
          reach(b.R, stance.localToWorld(low.set(-0.1, lerp(0.42, 0.2, bend), 0.36)), reachy(b.R));
        }
        greet(b.R, k, wt);
        if (!carrying) greet(b.L, k, null);
        lookAt(b.neck, cam, k);
      });
    }

    case 'brickStack': {
      // Fired bricks on a pallet, laid in crossed courses. Payouts take from the top.
      rig.part(body, 'box', DARK_WOOD, [0, 0.02, 0], [0.46, 0.04, 0.46]);
      const SLOTS = 12;
      const slots = Array.from({ length: SLOTS }, (_, n) => {
        const layer = Math.floor(n / 3);
        const j = (n % 3) - 1;
        const y = 0.07 + layer * 0.064;
        return layer % 2 === 0
          ? rig.part(body, 'box', n % 4 === 1 ? 0xb45c40 : BRICK, [0, y, j * 0.125], [0.36, 0.06, 0.115])
          : rig.part(body, 'box', n % 4 === 2 ? 0x9c4a34 : BRICK, [j * 0.125, y, 0], [0.115, 0.06, 0.36]);
      });
      return make(() => {
        const shown = Math.round((Math.min(stock.n, STOCK_MAX) / STOCK_MAX) * SLOTS);
        slots.forEach((p, n) => (p.visible = n < shown));
      });
    }

    case 'brickMolder': {
      const b = person(rig, stance, { ...look, hat: 'cap', rolled: true });
      // Kneeling: thighs nearly upright, shins flat on the ground behind, toes tucked.
      for (const l of b.legs) {
        l.hip.rotation.set(-0.2, 0, 0);
        l.knee.rotation.set(1.77, 0, 0);
      }
      stance.position.y = -0.18;
      // A plank on two bricks, the wooden mold on it, clay pressed in.
      for (const x of [-0.17, 0.17]) rig.part(body, 'box', BRICK, [x, 0.05, 0.36], [0.1, 0.1, 0.2]);
      rig.part(body, 'box', DARK_WOOD, [0, 0.115, 0.36], [0.5, 0.03, 0.26]);
      const mold = rig.joint(body, [0, 0.155, 0.34]);
      for (const z of [-0.07, 0.07]) rig.part(mold, 'box', WOOD, [0, 0, z], [0.3, 0.05, 0.022]);
      for (const x of [-0.14, 0.14]) rig.part(mold, 'box', WOOD, [x, 0, 0], [0.022, 0.05, 0.16]);
      const fill = rig.part(mold, 'box', CLAY, [0, 0.0, 0], [0.26, 0.045, 0.12]);
      // Green bricks drying on his right (the clay pit is on his left), and a water bucket.
      // A row grows with every brick he turns out and shrinks when the carrier collects.
      const drying = Array.from({ length: 6 }, (_, k) =>
        rig.part(body, 'box', GREEN_BRICK, [-0.5 - (k % 2) * 0.17, 0.035, 0.12 - Math.floor(k / 2) * 0.27], [0.13, 0.07, 0.24]),
      );
      rig.part(body, 'cyl', DARK_WOOD, [-0.36, 0.08, 0.46], [0.17, 0.16, 0.17]);
      rig.part(body, 'cyl', 0x6f8fa8, [-0.36, 0.155, 0.46], [0.14, 0.01, 0.14]);
      const target = new Vector3();
      return make((t, k, cam, wt) => {
        const prev = since(t);
        // Every second pressing turns out a brick to dry.
        if (crossed(prev, t, 5.2, 2.5) > 0) stock.drying = Math.min(drying.length, stock.drying + 1);
        drying.forEach((p, n) => (p.visible = n < stock.drying));
        const c = (t / 2.6) % 1;
        // Press the clay down with both hands, then smooth the top with the right.
        const press = c < 0.5 ? Math.sin((c / 0.5) * Math.PI) : 0;
        const stroke = c >= 0.5 ? Math.sin(((c - 0.5) / 0.5) * Math.PI * 2) * 0.09 : 0;
        fill.scale.y = 0.045 - press * 0.006;
        b.waist.rotation.set(lerp(0.95 + press * 0.08, 0.2, k), clamp(yawTo(root, cam), -0.8, 0.8) * k, 0);
        b.neck.rotation.set(0.3, 0, 0);
        root.updateMatrixWorld(true);
        reach(b.L, body.localToWorld(target.set(0.07, 0.2 - press * 0.03, 0.34)), reachy(b.L));
        reach(b.R, body.localToWorld(target.set(-0.07 + stroke, 0.2 - press * 0.03, 0.34)), reachy(b.R));
        // Paying attention: the right hand comes to rest on the thigh, the left waves.
        reach(b.R, stance.localToWorld(target.set(-0.1, 0.33, 0.16)), reachy(b.R), k);
        greet(b.L, k, wt);
        lookAt(b.neck, cam, k);
      });
    }

    case 'pickMiner': {
      const b = person(rig, stance, { ...look, hat: 'helmet', shirt: 0x6f7f8f, rolled: true });
      const tool = pickaxe(rig, b.waist);
      // The rock he is breaking, and a cart of ore beside him.
      rig.part(body, 'ball', 0x8d8a84, [0, 0.1, 0.66], [0.38, 0.26, 0.34], [0.2, 0.5, 0]);
      rig.part(body, 'ball', 0x6f7a86, [0.08, 0.18, 0.56], [0.08, 0.06, 0.06]);
      rig.part(body, 'ball', 0xc9b47a, [-0.07, 0.15, 0.54], [0.06, 0.05, 0.05]);
      const cart = rig.joint(body, [0.6, 0, 0.1]);
      rig.part(cart, 'box', 0x5c5f66, [0, 0.22, 0], [0.4, 0.22, 0.3]);
      rig.part(cart, 'box', DARK_WOOD, [0, 0.335, 0], [0.42, 0.02, 0.32]);
      for (const [x, z] of [
        [-0.13, 0.16],
        [0.13, 0.16],
        [-0.13, -0.16],
        [0.13, -0.16],
      ] as const)
        rig.part(cart, 'cyl', 0x2b2b2b, [x, 0.08, z], [0.13, 0.04, 0.13], [Math.PI / 2, 0, 0]);
      // Ore in the cart: a lump every few blows, taken away when the tile pays out.
      const ore = Array.from({ length: 9 }, (_, n) =>
        rig.part(cart, 'ball', n % 3 === 1 ? 0x6f7a86 : 0x8d8a84, [-0.11 + (n % 3) * 0.11, 0.35 + Math.floor(n / 6) * 0.08, -0.06 + (Math.floor(n / 3) % 2) * 0.12], [0.14, 0.12, 0.13]),
      );
      return make((t, k, cam, wt) => {
        if (crossed(since(t), t, 10.8, 0.2) > 0) addStock(stock);
        ore.forEach((p, n) => (p.visible = n < stock.n));
        const u = chop((t / 1.35) % 1);
        swingTool(tool, u, 0, 0.31, [-0.1, 2.05], [-0.75, 1.95]);
        b.waist.rotation.set(lerp(-0.08, 0.42, u), 0, 0);
        b.neck.rotation.set(lerp(-0.1, 0.35, u), 0, 0);
        b.legs[0]!.hip.rotation.set(0.05, 0, -0.08);
        b.legs[1]!.hip.rotation.set(-0.2, 0, 0.08);
        for (const l of b.legs) l.knee.rotation.set(lerp(0.05, 0.25, u), 0, 0);
        stance.position.y = -0.015 * u;
        stand(b, k);
        turnTo(stance, root, cam, 1, k);
        tool.position.lerp(LEAN_P, k);
        tool.quaternion.slerp(LEAN_Q, k);
        root.updateMatrixWorld(true);
        reach(b.L, tool.localToWorld(_g.set(0, 0.03, 0)), choppy(b.L));
        reach(b.R, tool.localToWorld(_g.set(0, lerp(lerp(0.24, 0.07, u), 0.03, k), 0)), choppy(b.R));
        greet(b.L, k, wt);
        lookAt(b.neck, cam, k);
      });
    }

    case 'ropeMiner': {
      const b = person(rig, stance, { ...look, hat: 'helmet', shirt: 0x6f7f8f, rolled: true });
      // Leaning back from the rock face on the rope, feet braced against it.
      body.rotation.x = -0.55;
      for (const l of b.legs) {
        l.hip.rotation.set(-0.9, 0, 0);
        l.knee.rotation.set(0.75, 0, 0);
      }
      b.legs[0]!.hip.rotation.z = -0.12;
      b.legs[1]!.hip.rotation.z = 0.12;
      rig.part(b.hips, 'box', 0x8a5a2a, [0, 0.02, 0], [0.34, 0.06, 0.22]); // harness belt
      for (const side of [-1, 1]) rig.part(b.legs[side < 0 ? 0 : 1]!.hip, 'box', 0x8a5a2a, [0, -0.05, 0], [0.15, 0.04, 0.17]); // leg loops
      rig.part(b.hips, 'cyl', STEEL, [0, 0.0, 0.11], [0.04, 0.05, 0.04], [Math.PI / 2, 0, 0]); // carabiner
      const tool = pickaxe(rig, b.waist);
      const ropeObj = new Object3D();
      rig.parts.push({ obj: ropeObj, prim: 'cyl', color: 0xd9c9a0 });
      const anchor = new Vector3(a.to!.x, a.to!.y, a.to!.z);
      const harness = new Vector3();
      const toHarness = () => b.hips.localToWorld(harness.set(0, 0.0, 0.11));
      // Resting: the pick hooked on the harness at his right hip.
      const hookP = new Vector3(-0.19, -0.02, 0.08);
      const hookQ = new Quaternion().setFromEuler(new Euler(Math.PI - 0.1, Math.PI, 0.1));
      const onRope = new Vector3();
      return make(
        (t, k, cam, wt) => {
          const u = chop((t / 1.6) % 1);
          swingTool(tool, u, -0.2, 0.28, [0.25, 1.7], [-0.4, 1.55]);
          root.position.x = a.x + Math.sin(t * 0.9) * 0.006 * (1 - k);
          b.waist.rotation.set(lerp(0.12, 0.3, u), 0, 0);
          b.waist.quaternion.slerp(_q.setFromEuler(_euler.set(0.1, clamp(yawTo(root, cam), -0.5, 0.5), 0)), k);
          b.neck.rotation.set(0.15, 0, 0);
          tool.position.lerp(hookP, k);
          tool.quaternion.slerp(hookQ, k);
          root.updateMatrixWorld(true);
          // Left hand grips the rope a forearm's length above the harness; right swings the pick.
          toHarness();
          onRope.subVectors(anchor, harness).normalize().multiplyScalar(0.32 * S).add(harness);
          reach(b.L, onRope, _pole.set(0.9, -0.2, -0.4));
          reach(b.R, tool.localToWorld(_g.set(0, 0.05, 0)), choppy(b.R));
          greet(b.R, k, wt);
          lookAt(b.neck, cam, k);
        },
        { rope: { obj: ropeObj, from: anchor, to: toHarness } },
      );
    }

    case 'woodcutter': {
      const b = person(rig, stance, { ...look, hat: 'cap', beard: true, shirt: 0xa8382f, rolled: true });
      const tool = axe(rig, b.waist);
      // Chopping block (a stump) with a log standing on it; split halves fall apart after each blow.
      rig.part(body, 'cyl', 0x6b4a2f, [0, 0.09, 0.66], [0.42, 0.18, 0.42]);
      rig.part(body, 'cyl', 0xd9b98a, [0, 0.182, 0.66], [0.38, 0.01, 0.38]);
      const log = [rig.part(body, 'cyl', 0x8b6a45, [0, 0.27, 0.66], [0.17, 0.17, 0.17])];
      const halves = [-1, 1].map((s) => {
        const pivot = rig.joint(body, [s * 0.085, 0.185, 0.66]);
        const half = rig.part(pivot, 'cyl', 0x8b6a45, [-s * 0.042, 0.085, 0], [0.085, 0.17, 0.17]);
        const face = rig.part(pivot, 'box', 0xe2c79a, [-s * 0.084, 0.085, 0], [0.004, 0.16, 0.15]);
        return { pivot, s, parts: [half, face] };
      });
      // Split wood stacked to his left: it grows by one piece for every six logs he splits.
      const woodpile = Array.from({ length: 9 }, (_, n) =>
        rig.part(body, 'cyl', n % 2 ? 0xb88c58 : 0xc49a63, [0.48 + (n % 3) * 0.1 + (Math.floor(n / 3) % 2) * 0.05, 0.045 + Math.floor(n / 3) * 0.085, 0.22], [0.085, 0.3, 0.09], [Math.PI / 2, 0, 0]),
      );
      return make((t, k, cam, wt) => {
        if (crossed(since(t), t, 10.8, 1.0) > 0) addStock(stock);
        woodpile.forEach((p, n) => (p.visible = n < stock.n));
        const c = (t / 1.8) % 1;
        const u = chop(c);
        swingTool(tool, u, 0, 0.31, [-0.1, 1.9], [-0.75, 1.75]);
        b.waist.rotation.set(lerp(-0.08, 0.28, u), 0, 0);
        b.neck.rotation.set(lerp(-0.1, 0.35, u), 0, 0);
        b.legs[0]!.hip.rotation.set(0.05, 0, -0.08);
        b.legs[1]!.hip.rotation.set(-0.15, 0, 0.08);
        for (const l of b.legs) l.knee.rotation.set(lerp(0.05, 0.18, u), 0, 0);
        stance.position.y = -0.01 * u;
        // Whole log until the blow, then two halves tipping apart, then a fresh log.
        const split = c >= 0.1 && c < 0.55;
        show(log, !split && !(c >= 0.55 && c < 0.62));
        for (const h of halves) {
          show(h.parts, split);
          h.pivot.rotation.z = h.s * -1.25 * ease((c - 0.1) / 0.14);
        }
        stand(b, k);
        turnTo(stance, root, cam, 1, k);
        tool.position.lerp(LEAN_P, k);
        tool.quaternion.slerp(LEAN_Q, k);
        root.updateMatrixWorld(true);
        // Left hand at the knob; the right slides up toward the head on the backswing.
        reach(b.L, tool.localToWorld(_g.set(0, 0.03, 0)), choppy(b.L));
        reach(b.R, tool.localToWorld(_g.set(0, lerp(lerp(0.25, 0.07, u), 0.03, k), 0)), choppy(b.R));
        greet(b.L, k, wt);
        lookAt(b.neck, cam, k);
      });
    }

    case 'sheep': {
      // Built in person units so it stands about half a person tall at the back.
      for (const [pos, size] of [
        [[0, 0.38, 0], [0.42, 0.34, 0.66]],
        [[0, 0.5, -0.06], [0.32, 0.16, 0.42]],
        [[0.12, 0.4, 0.1], [0.2, 0.24, 0.3]],
        [[-0.12, 0.4, 0.1], [0.2, 0.24, 0.3]],
        [[0, 0.42, -0.26], [0.3, 0.26, 0.2]],
      ] as [V3, V3][]) {
        rig.part(stance, 'ball', WOOL, pos, size);
      }
      for (const [x, z] of [
        [-0.1, 0.2],
        [0.1, 0.2],
        [-0.1, -0.2],
        [0.1, -0.2],
      ] as const) {
        rig.part(stance, 'cyl', SHEEP_FACE, [x, 0.12, z], [0.055, 0.24, 0.055]);
        rig.part(stance, 'box', 0x1f1a17, [x, 0.015, z + 0.008], [0.06, 0.03, 0.07]); // hoof
      }
      const neck = rig.joint(stance, [0, 0.38, 0.27]);
      rig.seg(neck, 'ball', WOOL, new Vector3(0, -0.02, -0.02), new Vector3(0, 0.06, 0.2), 0.19, 0.2);
      const head = rig.joint(neck, [0, 0.04, 0.2]);
      rig.part(head, 'ball', SHEEP_FACE, [0, 0, 0.07], [0.13, 0.15, 0.2]);
      rig.part(head, 'ball', SHEEP_FACE, [0, -0.03, 0.15], [0.1, 0.09, 0.09]); // muzzle
      rig.part(head, 'box', 0x1a1614, [0, -0.02, 0.195], [0.04, 0.02, 0.01]); // nose
      rig.part(head, 'ball', WOOL, [0, 0.075, 0.02], [0.15, 0.1, 0.14]); // topknot
      for (const s of [-1, 1]) {
        rig.part(head, 'ball', SHEEP_FACE, [s * 0.09, 0.035, 0.01], [0.13, 0.035, 0.06], [0, 0, s * -0.35]); // ear
        rig.part(head, 'ball', 0xb8913a, [s * 0.058, 0.035, 0.1], [0.024, 0.024, 0.02]); // eye
      }
      const tail = rig.joint(stance, [0, 0.42, -0.34]);
      rig.part(tail, 'ball', WOOL, [0, -0.06, -0.01], [0.08, 0.14, 0.08]);
      return make(
        (t, k, cam) => {
          const c = (t / 11) % 1;
          // Mostly grazing; now and then the head comes up for a look around.
          const up = smooth(0.62, 0.7, c) * (1 - smooth(0.92, 0.99, c));
          const glance = Math.sin((c - 0.62) * 22) * 0.6 * up;
          neck.rotation.set(lerp(1.3 + Math.sin(t * 0.8) * 0.06, -0.15, up), glance, 0);
          head.rotation.set(lerp(0.2, 0, up) + Math.sin(t * 9) * 0.04 * (1 - up), 0, 0);
          tail.rotation.set(0, 0, Math.sin(t * 6) * 0.3 * smooth(0.4, 0.9, Math.sin(t * 0.6)));
          turnTo(stance, root, cam, 0.45, k, 1.1);
          root.updateMatrixWorld(true);
          lookAt(neck, cam, k, 1.1, 0.05);
          head.quaternion.slerp(IDENTITY, k);
        },
        { eyeY: 0.45 * S },
      );
    }

    case 'camel': {
      const camel = rig.joint(root, [0, 0, 0]);
      camel.scale.setScalar(0.16);
      const fur = 0xc9a26a;
      const furDark = 0xa9824f;
      const furLight = 0xdcbb88;
      rig.part(camel, 'ball', fur, [0, 0.62, -0.02], [0.4, 0.32, 0.78]);
      rig.part(camel, 'ball', fur, [0, 0.6, 0.22], [0.36, 0.34, 0.36]); // chest
      rig.part(camel, 'ball', fur, [0, 0.82, -0.04], [0.3, 0.32, 0.38]); // hump
      // Saddle blanket, a wooden saddle frame and two bags hung on the sides.
      rig.part(camel, 'box', 0xb5443a, [0, 0.76, 0.2], [0.44, 0.12, 0.22]);
      rig.part(camel, 'box', 0xe3c25a, [0, 0.705, 0.2], [0.46, 0.03, 0.24]);
      rig.part(camel, 'box', DARK_WOOD, [0, 0.85, 0.2], [0.09, 0.1, 0.2]);
      rig.part(camel, 'box', 0x3f6a8a, [0.25, 0.62, 0.18], [0.08, 0.17, 0.2]);
      rig.part(camel, 'box', 0x7a5a3a, [-0.25, 0.62, 0.18], [0.08, 0.17, 0.2]);
      // Neck reaches forward and down, then up to the head: the camel's S-curve.
      const neck1 = rig.joint(camel, [0, 0.7, 0.34]);
      rig.seg(neck1, 'cyl', fur, new Vector3(0, 0, -0.04), new Vector3(0, -0.03, 0.22), 0.15);
      const neck2 = rig.joint(neck1, [0, -0.03, 0.2]);
      rig.part(neck2, 'ball', fur, [0, 0, 0], [0.14, 0.14, 0.14]);
      rig.seg(neck2, 'cyl', fur, new Vector3(0, 0, 0), new Vector3(0, 0.27, 0.07), 0.115);
      const head = rig.joint(neck2, [0, 0.27, 0.07]);
      rig.part(head, 'box', fur, [0, 0.03, 0.08], [0.13, 0.13, 0.22]);
      rig.part(head, 'box', furLight, [0, 0, 0.2], [0.11, 0.1, 0.09]); // muzzle
      rig.part(head, 'box', furDark, [0, -0.05, 0.19], [0.1, 0.03, 0.09]); // drooping lip
      rig.part(head, 'box', 0xb5443a, [0, 0.005, 0.16], [0.125, 0.11, 0.025]); // halter noseband
      for (const s of [-1, 1]) {
        rig.part(head, 'box', 0x2a201a, [s * 0.03, 0.03, 0.247], [0.02, 0.012, 0.006]); // nostril
        rig.part(head, 'ball', EYE, [s * 0.067, 0.07, 0.08], [0.025, 0.028, 0.03]);
        rig.part(head, 'box', furDark, [s * 0.066, 0.095, 0.085], [0.03, 0.015, 0.05]); // brow
        rig.part(head, 'ball', furDark, [s * 0.05, 0.11, -0.01], [0.035, 0.06, 0.035]); // ear
        rig.part(head, 'box', 0xb5443a, [s * 0.067, 0.03, 0.06], [0.008, 0.02, 0.18]); // cheek strap
      }
      const legs: Leg[] = [];
      for (const [x, z] of [
        [-0.12, 0.25],
        [0.12, 0.25],
        [-0.12, -0.25],
        [0.12, -0.25],
      ] as const) {
        const hip = rig.joint(camel, [x, 0.55, z]);
        rig.part(hip, 'box', fur, [0, -0.13, 0], [0.11, 0.3, z < 0 ? 0.15 : 0.12]);
        const knee = rig.joint(hip, [0, -0.28, 0]);
        if (z > 0) rig.part(knee, 'ball', furDark, [0, 0, 0.03], [0.08, 0.07, 0.07]); // knee callus
        rig.part(knee, 'box', furLight, [0, -0.12, 0], [0.065, 0.25, 0.065]);
        rig.part(knee, 'box', 0x6e5a44, [0, -0.255, 0.025], [0.12, 0.03, 0.15]); // broad foot pad
        legs.push({ hip, knee });
      }
      const tail = rig.joint(camel, [0, 0.68, -0.38]);
      rig.seg(tail, 'cyl', furDark, new Vector3(0, 0, 0), new Vector3(0, -0.2, -0.03), 0.035);
      rig.part(tail, 'ball', 0x5a4632, [0, -0.22, -0.035], [0.05, 0.08, 0.05]); // tuft
      const g = a.ground;
      const R = a.loop ?? 0.5;
      return make(
        (t, k, cam) => {
          const ang = (t + a.phase * 20) * 0.11;
          const x = g.center.x + Math.cos(ang) * R;
          const z = g.center.z + Math.sin(ang) * R;
          root.position.set(x, groundY(g.terrain, g.seed, g.center, x, z), z);
          // Moving counter-clockwise seen from above: heading is the tangent.
          root.rotation.y = yawToward({ x: -Math.sin(ang), z: Math.cos(ang) });
          // Pacing: both legs on one side move together, the body rolls from side to side.
          const w = t * 4.2;
          const sw = Math.sin(w) * 0.32;
          for (const [n, l] of legs.entries()) {
            const right = n % 2 === 0;
            l.hip.rotation.set(right ? sw : -sw, 0, 0);
            l.knee.rotation.set(0.75 * Math.max(0, right ? -Math.cos(w) : Math.cos(w)), 0, 0);
            l.hip.quaternion.slerp(IDENTITY, k);
            l.knee.quaternion.slerp(IDENTITY, k);
          }
          camel.rotation.set(0, 0, Math.sin(w) * 0.035 * (1 - k));
          camel.position.y = Math.abs(Math.sin(w)) * 0.004 * (1 - k);
          // Paying attention: stop, turn the body part way, and the neck and head the rest.
          const turn = clamp(yawTo(root, cam) * 0.35, -0.9, 0.9) * k;
          root.rotation.y += turn;
          const yaw = yawTo(root, cam);
          neck1.rotation.set(Math.sin(w * 2) * 0.05 * (1 - k), clamp(yaw * 0.6, -0.9, 0.9) * k, 0);
          head.rotation.set(-0.1 + Math.sin(w * 2 + 1) * 0.05, 0, 0);
          tail.rotation.set(0, 0, Math.sin(w * 0.5) * 0.3);
          root.updateMatrixWorld(true);
          lookAt(head, cam, k, 0.9, 0);
        },
        { eyeY: 0.16 },
      );
    }
  }
}

const material = new MeshStandardMaterial({ flatShading: true, roughness: 0.82 });
const fireMaterial = new MeshBasicMaterial({ color: new Color(1.0, 0.42, 0.06), toneMapped: false });
const smokeMaterial = new MeshStandardMaterial({ color: 0xd8d2c8, transparent: true, opacity: 0.6, depthWrite: false, roughness: 1 });
const fireGeo = new BoxGeometry(0.034, 0.032, 0.006);
const smokeGeo = new IcosahedronGeometry(0.02, 0);
const PUFFS = 5;
/** Breath that shows in the cold: a soft white puff from each villager's mouth. */
const breathMaterial = new MeshBasicMaterial({ color: 0xf4f7fb, map: vapourTexture(), transparent: true, opacity: 0, depthWrite: false });
const breathGeo = new PlaneGeometry(1, 1);

/** A soft round wisp, densest in the middle, for breath in the cold. */
function vapourTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  g.addColorStop(0.45, 'rgba(255, 255, 255, 0.35)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}
const _wind = new Vector3();
/** Seconds per breath, and the part of it a puff lasts. */
const BREATH_PERIOD = 3.2;
const BREATH_LIFE = 0.5;
/** Animals and the brick stack don't shiver. */
const NOT_PEOPLE = new Set<Actor['kind']>(['camel', 'sheep', 'brickStack']);

/**
 * How a person reacts to the cold: a hunch that deepens with it, a shiver that
 * comes in fits once it is properly cold, and visible breath. Applied on top of
 * the work pose each frame; `base` is the body's own tilt (the rope miner leans back).
 */
interface Chill {
  base: { x: number; z: number };
  neck: Object3D | null;
  /** The current puff: where it left the mouth, which way it drifts, and when. */
  puff: { at: Vector3; dir: Vector3; cycle: number };
}

/** Within this camera distance (world units) a figure stops to greet; past ATTN_FAR it works on. */
const ATTN_NEAR = 1.15;
const ATTN_FAR = 1.5;

export function Villagers({ actors, effects, shadows, stocks }: { actors: Actor[]; effects: Effect[]; shadows: boolean; stocks: Stocks }) {
  const built = useMemo(() => {
    const puppets = actors.map((a, i) => buildPuppet(a, i, stocks));
    const batches = new Map<Prim, { obj: Object3D; color: number }[]>();
    for (const p of puppets) {
      for (const part of p.rig.parts) {
        let list = batches.get(part.prim);
        if (!list) batches.set(part.prim, (list = []));
        list.push(part);
      }
    }
    const meshes = PRIM_KEYS.filter((k) => batches.has(k)).map((k) => {
      const list = batches.get(k)!;
      const mesh = new InstancedMesh(PRIMS[k], material, list.length);
      const c = new Color();
      list.forEach((part, i) => mesh.setColorAt(i, c.setHex(part.color)));
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      return { mesh, list };
    });
    const fire = new InstancedMesh(fireGeo, fireMaterial, Math.max(1, effects.filter((e) => e.kind === 'kilnFire').length));
    const smokes = effects.filter((e) => e.kind === 'smoke');
    const smoke = new InstancedMesh(smokeGeo, smokeMaterial, Math.max(1, smokes.length * PUFFS));
    fire.raycast = () => {};
    smoke.raycast = () => {};
    fire.frustumCulled = false;
    smoke.frustumCulled = false;
    const chills: (Chill | null)[] = puppets.map((p, i) => {
      if (NOT_PEOPLE.has(actors[i]!.kind)) return null;
      let neck: Object3D | null = null;
      p.body.traverse((o) => {
        if (!neck && o.userData.person) neck = o;
      });
      return { base: { x: p.body.rotation.x, z: p.body.rotation.z }, neck, puff: { at: new Vector3(), dir: new Vector3(), cycle: -1 } };
    });
    const breath = new InstancedMesh(breathGeo, breathMaterial, Math.max(1, chills.length));
    breath.frustumCulled = false;
    breath.raycast = () => {};
    breath.renderOrder = 15;
    return { puppets, meshes, fire, smoke, chills, breath };
  }, [actors, effects, stocks]);

  useEffect(() => {
    // Dev-only: lets the console inspect the figures. Stripped from production builds.
    if (import.meta.env.DEV) (window as unknown as { __puppets?: unknown }).__puppets = built.puppets;
  }, [built]);
  useEffect(
    () => () => {
      built.meshes.forEach((m) => m.mesh.dispose());
      built.fire.dispose();
      built.smoke.dispose();
      built.breath.dispose();
    },
    [built],
  );
  useEffect(() => {
    for (const m of built.meshes) {
      m.mesh.castShadow = shadows;
      m.mesh.receiveShadow = shadows;
    }
  }, [built, shadows]);

  const scratch = useMemo(() => ({ q: new Quaternion(), holder: new Object3D(), view: new Vector3(), eye: new Vector3(), d: new Vector3() }), []);
  useFrame(({ clock, camera }, delta) => {
    const { q, holder, view, eye, d } = scratch;
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 0.1);
    const cam = camera.position;
    camera.getWorldDirection(view);
    // Dev-only switch to watch the work up close without the greeting.
    // The opening flight's drone goes unnoticed: everyone keeps working.
    const greetOff = live.cinematic > 0 || (import.meta.env.DEV && (window as unknown as { __noGreet?: boolean }).__noGreet === true);
    const cold = live.cold;
    for (let pi = 0; pi < built.puppets.length; pi++) {
      const p = built.puppets[pi]!;
      // Close and near the middle of the view: stop work and greet the camera.
      eye.set(p.root.position.x, p.root.position.y + p.eyeY, p.root.position.z).sub(cam);
      const dist = eye.length() || 1;
      const want = greetOff ? 0 : smooth(ATTN_FAR, ATTN_NEAR, dist) * smooth(0.86, 0.94, eye.dot(view) / dist);
      p.attn += (want - p.attn) * (1 - Math.exp(-dt * 3));
      const k = ease(p.attn);
      p.clock += dt * (1 - k);
      p.waveT = k > 0.4 ? p.waveT + dt : 0;
      p.pose(p.clock, k < 0.002 ? 0 : k, cam, p.waveT);
      const chill = built.chills[pi];
      if (chill) {
        // Hunched against the cold, and shivering in fits once it is really cold.
        const shiver = smooth(0.45, 0.95, cold);
        const fit = Math.pow(Math.max(0, Math.sin(t * 0.8 + pi * 2.3)), 2);
        const tremble = (Math.sin(t * 80 + pi * 3.1) * 0.7 + Math.sin(t * 53 + pi) * 0.3) * 0.03 * shiver * (0.25 + 0.75 * fit);
        p.body.rotation.x = chill.base.x + 0.09 * smooth(0.3, 1, cold);
        p.body.rotation.z = chill.base.z + tremble;
      }
      p.root.updateMatrixWorld(true);
      if (p.rope) {
        const to = p.rope.to();
        const from = p.rope.from;
        d.subVectors(from, to);
        const len = d.length();
        p.rope.obj.position.copy(to).addScaledVector(d, 0.5);
        p.rope.obj.quaternion.copy(q.setFromUnitVectors(UP, d.normalize()));
        p.rope.obj.scale.set(0.006, len, 0.006);
        p.rope.obj.updateMatrixWorld(true);
      }
    }
    for (const { mesh, list } of built.meshes) {
      list.forEach((part, i) => mesh.setMatrixAt(i, part.obj.visible ? part.obj.matrixWorld : HIDDEN));
      mesh.instanceMatrix.needsUpdate = true;
    }
    // Breath: from about 0.25 cold (a chilly night) it starts to show.
    const show = smooth(0.25, 0.7, cold);
    breathMaterial.opacity = 0.55 * show;
    built.breath.visible = show > 0.01;
    if (built.breath.visible) {
      const wind = live.world.weather.wind;
      built.chills.forEach((c, i) => {
        if (!c || !c.neck) {
          built.breath.setMatrixAt(i, HIDDEN);
          return;
        }
        const p = built.puppets[i]!;
        const S = p.eyeY / 0.85;
        const b = (t + i * 0.73) / BREATH_PERIOD;
        const cycle = Math.floor(b);
        const life = (b - cycle) / BREATH_LIFE;
        if (cycle !== c.puff.cycle) {
          // A new breath: leaves the mouth now, drifting the way the face points.
          c.puff.cycle = cycle;
          c.neck.localToWorld(c.puff.at.set(0, 0.05, 0.13));
          c.neck.localToWorld(c.puff.dir.set(0, 0.05, 1)).sub(c.puff.at).setY(0).normalize();
        }
        if (life >= 1) {
          built.breath.setMatrixAt(i, HIDDEN);
          return;
        }
        const e = 1 - (1 - life) * (1 - life);
        holder.position.copy(c.puff.at).addScaledVector(c.puff.dir, e * 0.7 * S).add(_wind.set(wind * e * 0.4 * S, e * 0.35 * S, 0));
        holder.quaternion.copy(camera.quaternion); // a wisp always faces the viewer
        // Swells as it leaves the mouth, then thins away.
        holder.scale.setScalar(S * 0.16 * (0.3 + e * 1.2) * (life > 0.55 ? (1 - life) / 0.45 : 1));
        holder.updateMatrix();
        built.breath.setMatrixAt(i, holder.matrix);
      });
      built.breath.instanceMatrix.needsUpdate = true;
    }
    let f = 0;
    let s = 0;
    for (const e of effects) {
      if (e.kind === 'kilnFire') {
        const flicker = 0.75 + 0.25 * Math.sin(t * 13 + e.phase * 9) * Math.sin(t * 7.3 + e.phase * 3);
        holder.position.set(e.x, e.y, e.z);
        holder.rotation.set(0, e.yaw, 0);
        holder.scale.set(e.scale, e.scale * flicker, e.scale);
        holder.updateMatrix();
        built.fire.setMatrixAt(f++, holder.matrix);
      } else {
        for (let k = 0; k < PUFFS; k++) {
          const c = (t * 0.22 + e.phase + k / PUFFS) % 1;
          holder.position.set(e.x + Math.sin(c * 5 + k) * 0.02 * c, e.y + c * 0.32, e.z + c * 0.05);
          holder.rotation.set(0, 0, 0);
          holder.scale.setScalar(e.scale * (0.5 + c * 2.2) * (c > 0.85 ? (1 - c) / 0.15 : 1));
          holder.updateMatrix();
          built.smoke.setMatrixAt(s++, holder.matrix);
        }
      }
    }
    built.fire.count = f;
    built.smoke.count = s;
    built.fire.instanceMatrix.needsUpdate = true;
    built.smoke.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {built.meshes.map(({ mesh }, i) => (
        <primitive key={i} object={mesh} />
      ))}
      <primitive object={built.fire} />
      <primitive object={built.smoke} />
      <primitive object={built.breath} />
    </group>
  );
}
