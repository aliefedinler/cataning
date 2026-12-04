import type { BagInput, DevCard, PortKind, Resource, Terrain } from './types';

export const COSTS = {
  road: { timber: 1, clay: 1 },
  settlement: { timber: 1, clay: 1, wool: 1, grain: 1 },
  city: { grain: 2, stone: 3 },
  devCard: { wool: 1, grain: 1, stone: 1 },
} as const satisfies Record<string, BagInput>;

export const PIECE_LIMITS = { roads: 15, settlements: 5, cities: 4 } as const;

/** Cards of each resource in the game. Bank + all hands always add up to this. */
export const RESOURCE_SUPPLY = 19;

export const DEV_DECK: Record<DevCard, number> = {
  warden: 14,
  monument: 5,
  pathfinders: 2,
  windfall: 2,
  embargo: 2,
};

export const TERRAIN_RESOURCE: Record<Terrain, Resource | null> = {
  forest: 'timber',
  hills: 'clay',
  pasture: 'wool',
  fields: 'grain',
  mountains: 'stone',
  desert: null,
};

export const TERRAIN_COUNTS: Record<Terrain, number> = {
  forest: 4,
  hills: 3,
  pasture: 4,
  fields: 4,
  mountains: 3,
  desert: 1,
};

export const NUMBER_TOKENS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12] as const;

export const PORT_KINDS: PortKind[] = ['any', 'any', 'any', 'any', 'timber', 'clay', 'wool', 'grain', 'stone'];

/** Positions of the 9 ports along the 30 coastal edges (clockwise from the top). Our own spacing. */
export const PORT_COAST_SLOTS = [0, 3, 6, 10, 13, 16, 20, 23, 26] as const;

export const ROAD_AWARD_MIN = 5;
export const ARMY_AWARD_MIN = 3;
export const AWARD_POINTS = 2;
export const DISCARD_LIMIT = 7;
export const DEFAULT_VICTORY_POINTS = 10;

/** Ways to roll each total with 2d6 (the "pips" on a number token). */
export function pips(n: number | null): number {
  if (n === null || n < 2 || n > 12 || n === 7) return 0;
  return 6 - Math.abs(7 - n);
}
