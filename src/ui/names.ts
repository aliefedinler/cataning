import type { PortKind, Resource, Terrain } from '../engine';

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
