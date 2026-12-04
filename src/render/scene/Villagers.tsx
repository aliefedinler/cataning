import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from 'three';
import { groundY, PERSON_HEIGHT, yawToward, type Actor, type Effect } from '../actors';
import { hash2 } from '../noise';

/**
 * Animated inhabitants. Every figure is a small hierarchy of joints (Object3D)
 * whose leaves are body parts. All parts of one primitive shape across the
 * whole island share one InstancedMesh, so ~40 figures cost 5 draw calls.
 * Each frame: pose the joints, update world matrices, copy them to the instances.
 */

type Prim = 'box' | 'ball' | 'cyl' | 'cone' | 'skirt';
const PRIMS: Record<Prim, BufferGeometry> = {
  box: new BoxGeometry(1, 1, 1),
  ball: new IcosahedronGeometry(0.5, 1),
  cyl: new CylinderGeometry(0.5, 0.5, 1, 7),
  cone: new ConeGeometry(0.5, 1, 7),
  skirt: new CylinderGeometry(0.28, 0.5, 1, 9),
};
const PRIM_KEYS = Object.keys(PRIMS) as Prim[];

const SKIN = [0xf0c8a0, 0xe0ac87, 0xc58c63, 0x8d5a3b];
const SHIRT = [0xf1ece0, 0x9cc3e0, 0xe9dcc0, 0xd7e3c4];
const TROUSERS = [0x5a4632, 0x34405a, 0x4a4a3c];
const SUSPENDERS = [0x8a2f2a, 0x2b2b2b, 0x3c5a3a];
const STRAW = 0xe2c178;
const WOOD = 0x7a5536;
const DARK_WOOD = 0x4e3522;
const STEEL = 0xb8bec6;
const SHOE = 0x2e231b;

class Rig {
  readonly parts: { obj: Object3D; prim: Prim; color: number }[] = [];
  readonly root = new Object3D();
  part(parent: Object3D, prim: Prim, color: number, pos: [number, number, number], size: [number, number, number], rot?: [number, number, number]): Object3D {
    const o = new Object3D();
    o.position.set(...pos);
    o.scale.set(...size);
    if (rot) o.rotation.set(...rot);
    parent.add(o);
    this.parts.push({ obj: o, prim, color });
    return o;
  }
  joint(parent: Object3D, pos: [number, number, number]): Object3D {
    const o = new Object3D();
    o.position.set(...pos);
    parent.add(o);
    return o;
  }
}

interface Body {
  waist: Object3D;
  neck: Object3D;
  armL: Object3D;
  armR: Object3D;
  handL: Object3D;
  handR: Object3D;
  legL: Object3D | null;
  legR: Object3D | null;
}

interface Look {
  skin: number;
  shirt: number;
  trousers: number;
  suspenders?: number;
  hat?: 'straw' | 'helmet' | 'cap';
  /** Grandmother: skirt, apron and headscarf instead of trousers and hat. */
  grandma?: { dress: number; scarf: number; apron: number };
}

/** A person, 1 unit tall, feet at the origin, facing +z. */
function person(rig: Rig, parent: Object3D, look: Look): Body {
  let legL: Object3D | null = null;
  let legR: Object3D | null = null;
  if (look.grandma) {
    rig.part(parent, 'skirt', look.grandma.dress, [0, 0.25, 0], [0.42, 0.5, 0.4]);
    rig.part(parent, 'box', look.grandma.apron, [0, 0.28, 0.13], [0.22, 0.4, 0.04], [-0.18, 0, 0]);
  } else {
    for (const side of [-1, 1]) {
      const hip = rig.joint(parent, [side * 0.085, 0.46, 0]);
      rig.part(hip, 'box', look.trousers, [0, -0.21, 0], [0.13, 0.42, 0.15]);
      rig.part(hip, 'box', SHOE, [0, -0.44, 0.03], [0.14, 0.05, 0.21]);
      if (side < 0) legL = hip;
      else legR = hip;
    }
  }
  const waist = rig.joint(parent, [0, 0.46, 0]);
  const torsoColor = look.grandma ? look.grandma.dress : look.shirt;
  rig.part(waist, 'box', torsoColor, [0, 0.18, 0], [0.34, 0.37, 0.2]);
  if (!look.grandma) rig.part(waist, 'box', look.trousers, [0, 0.02, 0], [0.35, 0.06, 0.21]);
  if (look.suspenders) {
    for (const side of [-1, 1]) {
      rig.part(waist, 'box', look.suspenders, [side * 0.085, 0.2, 0.103], [0.05, 0.34, 0.012]);
      rig.part(waist, 'box', look.suspenders, [side * 0.085, 0.2, -0.103], [0.05, 0.34, 0.012]);
    }
  }
  const neck = rig.joint(waist, [0, 0.37, 0]);
  rig.part(neck, 'ball', look.skin, [0, 0.12, 0], [0.24, 0.25, 0.24]);
  rig.part(neck, 'ball', look.skin, [0, 0.11, 0.12], [0.05, 0.05, 0.05]); // nose
  if (look.grandma) {
    rig.part(neck, 'ball', look.grandma.scarf, [0, 0.15, -0.025], [0.28, 0.25, 0.27]);
    rig.part(neck, 'cone', look.grandma.scarf, [0, 0.02, -0.11], [0.12, 0.14, 0.06], [-0.4, 0, 0]);
  } else if (look.hat === 'straw') {
    rig.part(neck, 'cyl', STRAW, [0, 0.215, 0], [0.46, 0.025, 0.46]);
    rig.part(neck, 'cyl', STRAW, [0, 0.26, 0], [0.22, 0.09, 0.22]);
  } else if (look.hat === 'helmet') {
    rig.part(neck, 'ball', 0xe6b84a, [0, 0.2, 0], [0.27, 0.16, 0.27]);
    rig.part(neck, 'cyl', 0xfff3b0, [0, 0.2, 0.13], [0.05, 0.04, 0.05], [Math.PI / 2, 0, 0]);
  } else if (look.hat === 'cap') {
    rig.part(neck, 'ball', 0x5a3c2a, [0, 0.19, -0.01], [0.26, 0.14, 0.26]);
    rig.part(neck, 'box', 0x5a3c2a, [0, 0.17, 0.12], [0.18, 0.02, 0.1]);
  }
  const arms: Object3D[] = [];
  const hands: Object3D[] = [];
  for (const side of [-1, 1]) {
    const shoulder = rig.joint(waist, [side * 0.21, 0.33, 0]);
    rig.part(shoulder, 'box', torsoColor, [0, -0.15, 0], [0.1, 0.32, 0.11]);
    const hand = rig.joint(shoulder, [0, -0.34, 0]);
    rig.part(hand, 'ball', look.skin, [0, 0, 0], [0.09, 0.09, 0.09]);
    arms.push(shoulder);
    hands.push(hand);
  }
  return { waist, neck, armL: arms[0]!, armR: arms[1]!, handL: hands[0]!, handR: hands[1]!, legL, legR };
}

function pick<T>(list: T[], seed: number): T {
  return list[Math.floor(seed * list.length) % list.length]!;
}

function lookFor(a: Actor, i: number): Look {
  const h = (k: number) => hash2(Math.round(a.x * 1000), Math.round(a.z * 1000), i * 7 + k);
  return {
    skin: pick(SKIN, h(1)),
    shirt: pick(SHIRT, h(2)),
    trousers: pick(TROUSERS, h(3)),
    suspenders: pick(SUSPENDERS, h(4)),
  };
}

/** One animated figure: its rig plus a pose function called every frame. */
interface Puppet {
  rig: Rig;
  pose(t: number): void;
  /** Extra world-space parts posed by hand (rope). */
  rope?: { obj: Object3D; from: Vector3; to: () => Vector3 };
}

const tmp = new Vector3();
const UP = new Vector3(0, 1, 0);

function walkLegs(b: Body, t: number, speed: number, amount: number) {
  const s = Math.sin(t * speed) * amount;
  b.legL?.rotation.set(s, 0, 0);
  b.legR?.rotation.set(-s, 0, 0);
  b.armL.rotation.x = -s * 0.8;
  b.armR.rotation.x = s * 0.8;
}

/** Smooth 0→1→0 over one cycle with a quick middle (for strikes). */
function strike(c: number): number {
  return c < 0.7 ? Math.sin((c / 0.7) * (Math.PI / 2)) : Math.cos(((c - 0.7) / 0.3) * (Math.PI / 2));
}

function buildPuppet(a: Actor, i: number): Puppet {
  const rig = new Rig();
  const root = rig.root;
  root.position.set(a.x, a.y, a.z);
  root.rotation.y = a.yaw;
  const body = new Object3D();
  body.scale.setScalar(PERSON_HEIGHT * a.scale);
  root.add(body);
  const look = lookFor(a, i);
  const T = a.phase * 10;

  switch (a.kind) {
    case 'harvester': {
      const b = person(rig, body, { ...look, hat: 'straw' });
      // Scythe: long snath held across the body, curved blade near the ground.
      const snath = rig.joint(b.waist, [0.05, 0.08, 0.2]);
      rig.part(snath, 'cyl', WOOD, [0, -0.1, 0.12], [0.04, 0.85, 0.04], [0.55, 0, 0.35]);
      rig.part(snath, 'box', STEEL, [0.12, -0.46, 0.34], [0.5, 0.02, 0.07], [0, 0.5, 0]);
      b.armL.rotation.set(-0.9, 0, 0.25);
      b.armR.rotation.set(-0.6, 0, -0.1);
      return {
        rig,
        pose: (t) => {
          const s = Math.sin((t + T) * 1.9);
          b.waist.rotation.set(0.25, s * 0.75, 0);
          snath.rotation.y = s * 0.35;
          b.legL?.rotation.set(0.15, 0, 0);
          b.legR?.rotation.set(-0.15, 0, 0);
        },
      };
    }
    case 'gatherer': {
      const b = person(rig, body, { ...look, hat: 'straw' });
      const sheaf = rig.part(b.handR, 'cyl', 0xe8c35b, [0, -0.08, 0.02], [0.08, 0.28, 0.08]);
      const basket = rig.joint(body, [0.4, 0, 0.1]);
      rig.part(basket, 'skirt', 0x9a7046, [0, 0.12, 0], [0.32, 0.24, 0.32], [Math.PI, 0, 0]);
      rig.part(basket, 'cyl', 0xe8c35b, [0, 0.25, 0], [0.26, 0.06, 0.26]);
      return {
        rig,
        pose: (t) => {
          const c = ((t + T) / 3.4) % 1;
          // Bend down (0–.3), pick (.3–.45), rise and turn to the basket (.45–.75), drop, back.
          const bend = c < 0.3 ? c / 0.3 : c < 0.45 ? 1 : c < 0.65 ? 1 - (c - 0.45) / 0.2 : 0;
          const turn = c < 0.45 ? 0 : c < 0.65 ? (c - 0.45) / 0.2 : c < 0.85 ? 1 : 1 - (c - 0.85) / 0.15;
          b.waist.rotation.set(bend * 1.15, -turn * 0.9, 0);
          b.armR.rotation.set(-0.3 - bend * 0.5 - turn * 0.6, 0, 0);
          b.armL.rotation.set(-bend * 0.6, 0, 0.1);
          sheaf.visible = c > 0.38 && c < 0.8;
          sheaf.scale.set(0.08, sheaf.visible ? 0.28 : 0.001, 0.08);
        },
      };
    }
    case 'shearer': {
      const b = person(rig, body, { ...look, grandma: { dress: 0x6a4c7a, scarf: 0xc6483f, apron: 0xf2ead8 } });
      // Shears: two blades that open and close.
      const bladeA = rig.joint(b.handR, [0, -0.04, 0.02]);
      const bladeB = rig.joint(b.handR, [0, -0.04, 0.02]);
      rig.part(bladeA, 'box', STEEL, [0, -0.08, 0], [0.025, 0.17, 0.02]);
      rig.part(bladeB, 'box', STEEL, [0, -0.08, 0], [0.025, 0.17, 0.02]);
      // Clipped wool on the grass.
      for (const [x, z] of [
        [-0.25, 0.25],
        [-0.12, 0.38],
        [-0.32, 0.05],
      ] as const) {
        rig.part(body, 'ball', 0xf3efe4, [x, 0.04, z], [0.16, 0.09, 0.13]);
      }
      return {
        rig,
        pose: (t) => {
          const tt = t + T;
          b.waist.rotation.set(0.45, 0, 0);
          b.neck.rotation.set(0.2, Math.sin(tt * 0.5) * 0.2, 0);
          b.armR.rotation.set(-1.0 + Math.sin(tt * 1.3) * 0.35, 0, -0.15 + Math.sin(tt * 0.65) * 0.2);
          b.armL.rotation.set(-0.95, 0, 0.25);
          const snip = Math.abs(Math.sin(tt * 7)) * 0.45;
          bladeA.rotation.z = snip;
          bladeB.rotation.z = -snip;
        },
      };
    }
    case 'brickCarrier': {
      const b = person(rig, body, look);
      const brick = rig.part(b.waist, 'box', 0xa8513a, [0, 0.12, 0.27], [0.3, 0.12, 0.16]);
      const from = new Vector3(a.to!.x, a.to!.y, a.to!.z); // the brick stack
      const door = new Vector3(a.x, a.y, a.z);
      const g = a.ground;
      return {
        rig,
        pose: (t) => {
          // 0–.15 load at the stack, .15–.5 walk to the kiln, .5–.62 feed the kiln, .62–1 walk back.
          const c = ((t + T) / 9) % 1;
          let k: number;
          let carrying: boolean;
          let walking = true;
          if (c < 0.15) {
            k = 0;
            carrying = c > 0.08;
            walking = false;
          } else if (c < 0.5) {
            k = (c - 0.15) / 0.35;
            carrying = true;
          } else if (c < 0.62) {
            k = 1;
            carrying = c < 0.57;
            walking = false;
          } else {
            k = 1 - (c - 0.62) / 0.38;
            carrying = false;
          }
          const ease = k * k * (3 - 2 * k);
          tmp.lerpVectors(from, door, ease);
          root.position.set(tmp.x, groundY(g.terrain, g.seed, g.center, tmp.x, tmp.z), tmp.z);
          const toKiln = c < 0.62;
          const dx = (door.x - from.x) * (toKiln ? 1 : -1);
          const dz = (door.z - from.z) * (toKiln ? 1 : -1);
          root.rotation.y = walking ? yawToward({ x: dx, z: dz }) : c < 0.15 ? yawToward({ x: from.x - door.x, z: from.z - door.z }) : yawToward({ x: dx, z: dz });
          brick.visible = carrying;
          brick.scale.set(0.3, carrying ? 0.12 : 0.001, 0.16);
          if (walking) {
            walkLegs(b, t, 9, 0.5);
            if (carrying) {
              b.armL.rotation.set(-1.1, 0, 0.3);
              b.armR.rotation.set(-1.1, 0, -0.3);
            }
            b.waist.rotation.set(0.05, 0, 0);
          } else {
            b.legL?.rotation.set(0, 0, 0);
            b.legR?.rotation.set(0, 0, 0);
            b.waist.rotation.set(0.6, 0, 0);
            b.armL.rotation.set(-1.3, 0, 0.3);
            b.armR.rotation.set(-1.3, 0, -0.3);
          }
          root.position.y += walking ? Math.abs(Math.sin(t * 9)) * 0.004 : 0;
        },
      };
    }
    case 'brickMolder': {
      const b = person(rig, body, { ...look, hat: 'cap' });
      // Kneel: legs folded under.
      b.legL?.rotation.set(-1.45, 0, 0);
      b.legR?.rotation.set(-1.45, 0, 0);
      body.position.y = -0.2 * PERSON_HEIGHT;
      const mold = rig.joint(body, [0, 0.2, 0.42]);
      rig.part(mold, 'box', DARK_WOOD, [0, 0, 0], [0.34, 0.08, 0.2]);
      rig.part(mold, 'box', 0xb5603a, [0, 0.03, 0], [0.28, 0.06, 0.14]);
      for (let k = 0; k < 3; k++) rig.part(body, 'box', 0xc0663f, [-0.42 + k * 0.17, 0.25, 0.2], [0.14, 0.07, 0.24]);
      return {
        rig,
        pose: (t) => {
          const p = Math.max(0, Math.sin((t + T) * 2.6));
          b.waist.rotation.set(0.55 + p * 0.2, 0, 0);
          b.armL.rotation.set(-1.25 + p * 0.3, 0, 0.2);
          b.armR.rotation.set(-1.25 + p * 0.3, 0, -0.2);
        },
      };
    }
    case 'ropeMiner':
    case 'pickMiner': {
      const b = person(rig, body, { ...look, hat: 'helmet', shirt: 0x6f7f8f });
      // Pickaxe in the right hand.
      const pick = rig.joint(b.handR, [0, 0, 0]);
      rig.part(pick, 'cyl', WOOD, [0, -0.22, 0], [0.045, 0.48, 0.045]);
      rig.part(pick, 'box', STEEL, [0, -0.44, 0.04], [0.06, 0.06, 0.38], [0.25, 0, 0]);
      let rope: Puppet['rope'];
      if (a.kind === 'ropeMiner') {
        // Leaning back from the rock face, feet against it.
        body.rotation.x = -0.55;
        const ropeObj = new Object3D();
        rig.parts.push({ obj: ropeObj, prim: 'cyl', color: 0xd9c9a0 });
        const harness = new Vector3();
        const anchor = new Vector3(a.to!.x, a.to!.y, a.to!.z);
        rope = {
          obj: ropeObj,
          from: anchor,
          to: () => b.waist.getWorldPosition(harness).add(tmp.set(0, PERSON_HEIGHT * 0.2, 0)),
        };
        rig.part(b.waist, 'box', 0x8a5a2a, [0, 0.03, 0], [0.38, 0.06, 0.24]); // harness
      } else {
        // A cart of ore beside him.
        const cart = rig.joint(body, [0.55, 0, 0.1]);
        rig.part(cart, 'box', 0x5c5f66, [0, 0.22, 0], [0.4, 0.22, 0.3]);
        for (const [x, z] of [
          [-0.13, 0.16],
          [0.13, 0.16],
          [-0.13, -0.16],
          [0.13, -0.16],
        ] as const)
          rig.part(cart, 'cyl', 0x2b2b2b, [x, 0.08, z], [0.13, 0.04, 0.13], [Math.PI / 2, 0, 0]);
        for (let k = 0; k < 4; k++) rig.part(cart, 'ball', 0x8d8a84, [-0.1 + (k % 2) * 0.18, 0.36, -0.06 + Math.floor(k / 2) * 0.12], [0.16, 0.13, 0.15]);
      }
      return {
        rig,
        rope,
        pose: (t) => {
          const c = ((t + T) / (a.kind === 'ropeMiner' ? 1.5 : 1.25)) % 1;
          const s = strike(c);
          // Raise overhead, then a quick strike forward and down.
          b.armR.rotation.set(-2.7 + (1 - s) * 1.6, 0, -0.1);
          if (a.kind === 'ropeMiner') {
            b.armL.rotation.set(-2.6, 0, 0.3); // holding the rope
            root.position.x = a.x + Math.sin((t + T) * 0.9) * 0.006;
            b.legL?.rotation.set(-0.5, 0, -0.1);
            b.legR?.rotation.set(-0.3, 0, 0.1);
            b.waist.rotation.set(0.15 + (1 - s) * 0.15, 0, 0);
          } else {
            b.armL.rotation.set(-2.5 + (1 - s) * 1.4, 0, 0.2);
            b.waist.rotation.set((1 - s) * 0.45, 0, 0);
          }
        },
      };
    }
    case 'woodcutter': {
      const b = person(rig, body, { ...look, hat: 'cap' });
      const axe = rig.joint(b.handR, [0, 0, 0]);
      rig.part(axe, 'cyl', WOOD, [0, -0.2, 0], [0.045, 0.45, 0.045]);
      rig.part(axe, 'box', STEEL, [0, -0.4, 0.07], [0.04, 0.12, 0.16]);
      const stump = rig.joint(body, [0, 0, 0.55]);
      rig.part(stump, 'cyl', 0x6b4a2f, [0, 0.14, 0], [0.4, 0.28, 0.4]);
      rig.part(stump, 'cyl', 0xd9b98a, [0, 0.283, 0], [0.36, 0.01, 0.36]);
      const log = rig.part(stump, 'cyl', 0x8b6a45, [0, 0.42, 0], [0.18, 0.26, 0.18]);
      for (let k = 0; k < 3; k++) rig.part(body, 'box', 0xc49a63, [0.45 + k * 0.07, 0.05 + (k % 2) * 0.08, 0.25 - k * 0.1], [0.1, 0.1, 0.36], [0, 0.4 * k, 0]);
      return {
        rig,
        pose: (t) => {
          const c = ((t + T) / 1.6) % 1;
          const s = strike(c);
          b.armR.rotation.set(-2.9 + (1 - s) * 1.9, 0, 0.15);
          b.armL.rotation.set(-2.9 + (1 - s) * 1.9, 0, -0.15);
          b.waist.rotation.set((1 - s) * 0.35, 0, 0);
          // The split log vanishes at the strike and a fresh one is set up.
          log.scale.set(0.18, c > 0.12 ? 0.26 : 0.001, 0.18);
        },
      };
    }
    case 'camel': {
      const camel = new Object3D();
      camel.scale.setScalar(0.16);
      root.add(camel);
      const fur = 0xc9a26a;
      const furDark = 0xa9824f;
      rig.part(camel, 'ball', fur, [0, 0.62, 0], [0.42, 0.3, 0.75]);
      rig.part(camel, 'ball', fur, [0, 0.8, -0.02], [0.3, 0.3, 0.34]); // hump
      rig.part(camel, 'box', 0xb5443a, [0, 0.74, 0.18], [0.44, 0.14, 0.2]); // saddle blanket
      rig.part(camel, 'box', 0xe3c25a, [0, 0.74, 0.18], [0.46, 0.04, 0.22]);
      // Neck reaches forward, then the head lifts: the camel's S-curve.
      const neck = rig.joint(camel, [0, 0.66, 0.32]);
      rig.part(neck, 'cyl', fur, [0, 0.12, 0.13], [0.14, 0.38, 0.14], [0.8, 0, 0]);
      const head = rig.joint(neck, [0, 0.26, 0.28]);
      rig.part(head, 'box', fur, [0, 0, 0.08], [0.15, 0.14, 0.3]);
      rig.part(head, 'box', furDark, [0, -0.03, 0.22], [0.13, 0.1, 0.06]);
      rig.part(head, 'ball', furDark, [0.06, 0.09, -0.02], [0.05, 0.08, 0.04]);
      rig.part(head, 'ball', furDark, [-0.06, 0.09, -0.02], [0.05, 0.08, 0.04]);
      const legs: Object3D[] = [];
      for (const [x, z] of [
        [-0.12, 0.25],
        [0.12, 0.25],
        [-0.12, -0.25],
        [0.12, -0.25],
      ] as const) {
        const hip = rig.joint(camel, [x, 0.55, z]);
        rig.part(hip, 'cyl', fur, [0, -0.27, 0], [0.08, 0.55, 0.08]);
        rig.part(hip, 'box', furDark, [0, -0.54, 0.02], [0.1, 0.04, 0.13]);
        legs.push(hip);
      }
      const tail = rig.joint(camel, [0, 0.66, -0.36]);
      rig.part(tail, 'cyl', furDark, [0, -0.12, 0], [0.04, 0.24, 0.04]);
      const g = a.ground;
      const R = a.loop ?? 0.5;
      return {
        rig,
        pose: (t) => {
          const ang = (t + T * 3) * 0.11;
          const x = g.center.x + Math.cos(ang) * R;
          const z = g.center.z + Math.sin(ang) * R;
          root.position.set(x, groundY(g.terrain, g.seed, g.center, x, z), z);
          // Moving counter-clockwise seen from above: heading is the tangent.
          root.rotation.y = yawToward({ x: -Math.sin(ang), z: Math.cos(ang) });
          const w = (t + T) * 4.2;
          legs[0]!.rotation.x = Math.sin(w) * 0.4;
          legs[3]!.rotation.x = Math.sin(w) * 0.4;
          legs[1]!.rotation.x = -Math.sin(w) * 0.4;
          legs[2]!.rotation.x = -Math.sin(w) * 0.4;
          neck.rotation.x = Math.sin(w * 2) * 0.06;
          head.rotation.x = -0.1 + Math.sin(w * 2 + 1) * 0.05;
          tail.rotation.z = Math.sin(w * 0.5) * 0.3;
          camel.position.y = Math.abs(Math.sin(w)) * 0.004;
        },
      };
    }
  }
}

const material = new MeshStandardMaterial({ flatShading: true, roughness: 0.82 });
const fireMaterial = new MeshBasicMaterial({ color: new Color(1.0, 0.42, 0.06), toneMapped: false });
const smokeMaterial = new MeshStandardMaterial({ color: 0xd8d2c8, transparent: true, opacity: 0.6, depthWrite: false, roughness: 1 });
const fireGeo = new BoxGeometry(0.034, 0.032, 0.006);
const smokeGeo = new IcosahedronGeometry(0.02, 0);
const PUFFS = 5;

export function Villagers({ actors, effects, shadows }: { actors: Actor[]; effects: Effect[]; shadows: boolean }) {
  const built = useMemo(() => {
    const puppets = actors.map(buildPuppet);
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
    return { puppets, meshes, fire, smoke };
  }, [actors, effects]);

  useEffect(
    () => () => {
      built.meshes.forEach((m) => m.mesh.dispose());
      built.fire.dispose();
      built.smoke.dispose();
    },
    [built],
  );
  useEffect(() => {
    for (const m of built.meshes) {
      m.mesh.castShadow = shadows;
      m.mesh.receiveShadow = shadows;
    }
  }, [built, shadows]);

  const q = useMemo(() => new Quaternion(), []);
  const holder = useMemo(() => new Object3D(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (const p of built.puppets) {
      p.pose(t);
      p.rig.root.updateMatrixWorld(true);
      if (p.rope) {
        const to = p.rope.to();
        const from = p.rope.from;
        const d = tmp.subVectors(from, to);
        const len = d.length();
        p.rope.obj.position.copy(to).addScaledVector(d, 0.5);
        p.rope.obj.quaternion.copy(q.setFromUnitVectors(UP, d.normalize()));
        p.rope.obj.scale.set(0.006, len, 0.006);
        p.rope.obj.updateMatrixWorld(true);
      }
    }
    for (const { mesh, list } of built.meshes) {
      list.forEach((part, i) => mesh.setMatrixAt(i, part.obj.matrixWorld));
      mesh.instanceMatrix.needsUpdate = true;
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
    </group>
  );
}
