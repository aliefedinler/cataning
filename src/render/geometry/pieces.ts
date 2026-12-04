import { BoxGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Shape, SphereGeometry, type BufferGeometry } from 'three';
import { PLAYER_COLORS } from '../palette';
import { bake, type Part } from './models';

/**
 * Player pieces, built in code. Every piece sits on a dark plinth so light
 * colors (Saffron next to wheat) still stand out, and each player has its own
 * roof shape, so color is never the only cue:
 *   0 gable roof, 1 pyramid roof, 2 dome, 3 tall cone.
 * Local origin is the ground point under the piece; +z is the front.
 */

export const PLINTH = 0x231a13;
const DOOR = 0x2a1d14;
const WINDOW = 0xffe2a0;

export type RoofStyle = 0 | 1 | 2 | 3;

/** Roof color: darker than the walls, or lighter for very dark players. */
export function roofColor(hex: number): number {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const k = lum < 0.3 ? 1.9 : 0.68;
  const f = (c: number) => Math.min(255, Math.round(c * k + (lum < 0.3 ? 18 : 0)));
  return (f(r) << 16) | (f(g) << 8) | f(b);
}

function gable(w: number, h: number, d: number): BufferGeometry {
  const s = new Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(0, h);
  s.closePath();
  return new ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
}

/** A roof of the player's style over a w × d footprint, its base at y. */
function roof(style: RoofStyle, w: number, d: number, y: number, color: number): Part[] {
  switch (style) {
    case 0:
      return [{ geo: gable(w * 1.18, w * 0.62, d * 1.12), color, pos: [0, y, 0] }];
    case 1:
      return [{ geo: new ConeGeometry(Math.max(w, d) * 0.8, w * 0.7, 4, 1), color, pos: [0, y + w * 0.35, 0], rot: [0, Math.PI / 4, 0] }];
    case 2:
      return [
        { geo: new CylinderGeometry(w * 0.56, w * 0.56, 0.012, 10), color, pos: [0, y + 0.006, 0] },
        { geo: new SphereGeometry(w * 0.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), color, pos: [0, y + 0.01, 0] },
      ];
    case 3:
      return [{ geo: new ConeGeometry(Math.max(w, d) * 0.62, w * 1.15, 8, 1), color, pos: [0, y + w * 0.575, 0] }];
  }
}

function house(w: number, h: number, d: number, x: number, z: number, base: number, style: RoofStyle, wall: number, top: number): Part[] {
  return [
    { geo: new BoxGeometry(w, h, d), color: wall, pos: [x, base + h / 2, z] },
    ...roof(style, w, d, base + h, top).map((p) => ({ ...p, pos: [p.pos![0] + x, p.pos![1], p.pos![2] + z] as [number, number, number] })),
  ];
}

const cache = new Map<string, BufferGeometry>();
function cached(key: string, make: () => BufferGeometry): BufferGeometry {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
}

export function playerColor(player: number): number {
  return PLAYER_COLORS[player % PLAYER_COLORS.length]!.hex;
}

/** Pieces are modeled at this scale and then enlarged so they read at table distance. */
export const PIECE_SCALE = 1.5;

export function settlementGeometry(player: number): BufferGeometry {
  return cached(`s${player}`, () => {
    const wall = playerColor(player);
    const style = (player % 4) as RoofStyle;
    return bake([
      { geo: new BoxGeometry(0.19, 0.03, 0.17), color: PLINTH, pos: [0, 0.015, 0] },
      ...house(0.13, 0.085, 0.115, 0, 0, 0.03, style, wall, roofColor(wall)),
      { geo: new BoxGeometry(0.03, 0.05, 0.006), color: DOOR, pos: [0, 0.055, 0.059] },
      { geo: new BoxGeometry(0.022, 0.02, 0.006), color: WINDOW, pos: [0.04, 0.075, 0.059] },
    ]).scale(PIECE_SCALE, PIECE_SCALE, PIECE_SCALE);
  });
}

export function cityGeometry(player: number): BufferGeometry {
  return cached(`c${player}`, () => {
    const wall = playerColor(player);
    const top = roofColor(wall);
    const style = (player % 4) as RoofStyle;
    return bake([
      { geo: new BoxGeometry(0.28, 0.03, 0.21), color: PLINTH, pos: [0, 0.015, 0] },
      ...house(0.17, 0.1, 0.14, 0.035, 0.02, 0.03, style, wall, top),
      ...house(0.085, 0.2, 0.085, -0.075, -0.035, 0.03, style, wall, top),
      { geo: new BoxGeometry(0.034, 0.055, 0.006), color: DOOR, pos: [0.035, 0.058, 0.091] },
      { geo: new BoxGeometry(0.022, 0.022, 0.006), color: WINDOW, pos: [0.085, 0.09, 0.091] },
      { geo: new BoxGeometry(0.02, 0.026, 0.006), color: WINDOW, pos: [-0.075, 0.17, 0.0085] },
    ]).scale(PIECE_SCALE * 0.95, PIECE_SCALE * 0.95, PIECE_SCALE * 0.95);
  });
}

/** A road one unit long along local +x (scale x to the edge length). */
export function roadGeometry(player: number): BufferGeometry {
  return cached(`r${player}`, () =>
    bake([
      { geo: new BoxGeometry(1, 0.036, 0.135), color: PLINTH, pos: [0, 0.018, 0] },
      { geo: new BoxGeometry(0.97, 0.048, 0.1), color: playerColor(player), pos: [0, 0.058, 0] },
    ]),
  );
}

/** The Gloom: a hooded, cloaked figure with two pale eyes. Faces +z. */
export function gloomGeometry(): BufferGeometry {
  return cached('gloom', () =>
    bake([
      { geo: new CylinderGeometry(0.085, 0.1, 0.02, 10), color: 0x1d1a22, pos: [0, 0.01, 0] },
      { geo: new ConeGeometry(0.1, 0.34, 10, 1), color: 0x37304a, pos: [0, 0.18, 0] },
      { geo: new SphereGeometry(0.062, 10, 8), color: 0x2a2438, pos: [0, 0.34, 0] },
      { geo: new ConeGeometry(0.066, 0.1, 10, 1), color: 0x2a2438, pos: [0, 0.4, -0.01], rot: [-0.25, 0, 0] },
      { geo: new SphereGeometry(0.046, 10, 6), color: 0x0d0b12, pos: [0, 0.335, 0.025] },
      { geo: new BoxGeometry(0.014, 0.008, 0.004), color: 0xd9f2ff, pos: [-0.018, 0.34, 0.07] },
      { geo: new BoxGeometry(0.014, 0.008, 0.004), color: 0xd9f2ff, pos: [0.018, 0.34, 0.07] },
    ]),
  );
}
