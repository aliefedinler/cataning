import type { DevCard, PortKind, Resource, Terrain } from '../engine';

/** Display names. Placeholders until the theme and name are chosen. */
export const TERRAIN_NAME: Record<Terrain, string> = {
  forest: 'Forest',
  hills: 'Hills',
  pasture: 'Pasture',
  fields: 'Fields',
  mountains: 'Mountains',
  desert: 'Desert',
};

export const RESOURCE_NAME: Record<Resource, string> = {
  timber: 'Timber',
  clay: 'Clay',
  wool: 'Wool',
  grain: 'Grain',
  stone: 'Stone',
};

export const TERRAIN_YIELD: Record<Terrain, Resource | null> = {
  forest: 'timber',
  hills: 'clay',
  pasture: 'wool',
  fields: 'grain',
  mountains: 'stone',
  desert: null,
};

export function portName(kind: PortKind): string {
  return kind === 'any' ? '3:1 any' : `2:1 ${RESOURCE_NAME[kind]}`;
}

export const DEV_NAME: Record<DevCard, string> = {
  warden: 'Warden',
  pathfinders: 'Pathfinders',
  windfall: 'Windfall',
  embargo: 'Embargo',
  monument: 'Monument',
};

export const DEV_TEXT: Record<DevCard, string> = {
  warden: 'Move the Gloom and take a card from someone next to it. Counts toward the Strongest Watch.',
  pathfinders: 'Place 2 roads for free.',
  windfall: 'Take any 2 resources from the bank.',
  embargo: 'Name a resource. Every other player gives you all of theirs.',
  monument: 'Worth 1 victory point. Kept hidden until it wins you the game.',
};

/** The two 2-point awards. */
export const AWARD_NAME = { road: 'Grand Route', army: 'Strongest Watch' } as const;
export const ROBBER_NAME = 'the Gloom';
