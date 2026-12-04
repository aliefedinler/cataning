import { NUMBER_TOKENS, PORT_COAST_SLOTS, PORT_KINDS, TERRAIN_COUNTS } from './constants';
import { shuffle, type RngHolder } from './rng';
import { STANDARD_HEX_COORDS, STANDARD_TOPOLOGY, type Topology } from './topology';
import { TERRAINS, type Board, type HexId, type PortKind, type Terrain } from './types';
import { must } from './util';

/**
 * Our own fixed layout (not the published starter map). Balanced by hand:
 * each resource gets 11-12 pips, no two red numbers (6/8) touch, and no equal
 * numbers touch. Hex order is row by row from the top:
 *
 *        0   1   2
 *      3   4   5   6
 *    7   8   9  10  11
 *     12  13  14  15
 *       16  17  18
 */
const FIXED_TERRAIN: Terrain[] = [
  'mountains', 'pasture', 'forest',
  'fields', 'hills', 'pasture', 'fields',
  'forest', 'pasture', 'desert', 'mountains', 'hills',
  'hills', 'forest', 'fields', 'pasture',
  'fields', 'mountains', 'forest',
];
const FIXED_NUMBERS: (number | null)[] = [
  9, 11, 5,
  6, 10, 8, 4,
  3, 4, null, 5, 8,
  9, 6, 11, 2,
  3, 10, 12,
];
const FIXED_PORTS: PortKind[] = ['any', 'grain', 'any', 'stone', 'wool', 'any', 'clay', 'timber', 'any'];

export function isRed(n: number | null): boolean {
  return n === 6 || n === 8;
}

/** True when no two red numbers (6 or 8) are on neighboring hexes. */
export function redNumbersSeparated(board: Board, topo: Topology = STANDARD_TOPOLOGY): boolean {
  for (let h = 0; h < board.hexes.length; h++) {
    if (!isRed(must(board.hexes[h]).number)) continue;
    for (const n of must(topo.hexes[h]).neighbors) {
      if (isRed(must(board.hexes[n]).number)) return false;
    }
  }
  return true;
}

function portsFor(kinds: PortKind[], topo: Topology): Board['ports'] {
  return PORT_COAST_SLOTS.map((slot, i) => ({ edgeId: must(topo.coast[slot]), kind: must(kinds[i]) }));
}

export function fixedBoard(): Board {
  return {
    hexes: STANDARD_HEX_COORDS.map((c, i) => ({
      q: c.q,
      r: c.r,
      terrain: must(FIXED_TERRAIN[i]),
      number: FIXED_NUMBERS[i] ?? null,
    })),
    ports: portsFor(FIXED_PORTS, STANDARD_TOPOLOGY),
  };
}

/** Random standard board. Numbers are reshuffled until no red numbers touch. */
export function randomBoard(holder: RngHolder): Board {
  const topo = STANDARD_TOPOLOGY;
  const terrains: Terrain[] = [];
  for (const t of TERRAINS) for (let i = 0; i < TERRAIN_COUNTS[t]; i++) terrains.push(t);
  shuffle(holder, terrains);

  const board: Board = {
    hexes: STANDARD_HEX_COORDS.map((c, i) => ({ q: c.q, r: c.r, terrain: must(terrains[i]), number: null })),
    ports: [],
  };
  const landHexes = board.hexes.map((_, i) => i).filter((i) => must(board.hexes[i]).terrain !== 'desert');

  for (let attempt = 0; ; attempt++) {
    if (attempt > 10_000) throw new Error('randomBoard: could not separate red numbers');
    const tokens = shuffle(holder, [...NUMBER_TOKENS]);
    landHexes.forEach((h, i) => {
      must(board.hexes[h]).number = must(tokens[i]);
    });
    if (redNumbersSeparated(board, topo)) break;
  }

  board.ports = portsFor(shuffle(holder, [...PORT_KINDS]), topo);
  return board;
}

export function desertHex(board: Board): HexId {
  const i = board.hexes.findIndex((h) => h.terrain === 'desert');
  return i >= 0 ? i : 0;
}
