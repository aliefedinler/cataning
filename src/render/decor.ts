import type { HexTile } from '../engine';
import { hashString } from './noise';

/**
 * Decoration seed for a tile. Depends only on public tile data, so it works
 * from a player's view (which hides the game seed) and is stable across reloads.
 */
export function tileSeed(tile: HexTile, id: number): number {
  return hashString(`${id}:${tile.q},${tile.r}:${tile.terrain}:${tile.number ?? '-'}`);
}
