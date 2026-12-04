import type { PortKind, Resource } from '../engine';

/**
 * Colors for things that carry meaning. Terrain ground colors live in terrain.ts.
 * All values are sRGB hex.
 */

/**
 * Player colors. Chosen by simulating protanopia, deuteranopia and tritanopia
 * (Machado 2009) and keeping every pair at CIE76 ΔE > 25 and every color
 * clear of the sea, while avoiding the classic game's red/blue/white/orange
 * set. Saffron sits close to the wheat fields, so pieces get a dark outline
 * and plinth (Milestone 3). Each player also gets a roof shape and banner
 * pattern, so color is never the only cue.
 */
export const PLAYER_COLORS: readonly { name: string; hex: number; pattern: string }[] = [
  { name: 'Saffron', hex: 0xe8b829, pattern: 'stripes' },
  { name: 'Ink', hex: 0x2f3440, pattern: 'dots' },
  { name: 'Violet', hex: 0x8c6bc8, pattern: 'chevrons' },
  { name: 'Mint', hex: 0x7fd8be, pattern: 'checks' },
];

/** Resource colors for port flags, icons and (later) cards. */
export const RESOURCE_COLORS: Record<Resource, number> = {
  timber: 0x2f6b3a,
  clay: 0xc0603a,
  wool: 0x9fd07a,
  grain: 0xe6b84a,
  stone: 0x8e939b,
};

export function portColor(kind: PortKind): number {
  return kind === 'any' ? 0xf1e7d0 : RESOURCE_COLORS[kind];
}

export const RED_NUMBER = 0xc2362b;
export const TOKEN_FACE = 0xf4ead2;
export const TOKEN_EDGE = 0xc8ad7c;
export const TOKEN_TEXT = 0x3a2c20;

export const WOOD = 0x8b6747;
export const WOOD_DARK = 0x5f432c;
export const SAND = 0xe9d5a1;
export const PLATE = 0x4b3626;

export const OCEAN_DEEP = 0x2a7fa5;
export const OCEAN_SHALLOW = 0x5cc6c9;
export const FOAM = 0xf6f1e3;

export const BACKDROP_TOP = 0xf3e8d4;
export const BACKDROP_BOTTOM = 0xd8c3a0;
