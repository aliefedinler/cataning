import { emptyBag, fullBag } from './bag';
import { desertHex, fixedBoard, randomBoard } from './board';
import { DEFAULT_VICTORY_POINTS, DEV_DECK, PIECE_LIMITS, RESOURCE_SUPPLY } from './constants';
import { randInt, seedToState, shuffle, type RngHolder } from './rng';
import { STANDARD_TOPOLOGY } from './topology';
import { DEV_CARDS, type DevBag, type DevCard, type GameState, type PlayerId, type PlayerState } from './types';

export interface CreateGameOptions {
  seed: string | number;
  playerCount?: 3 | 4;
  /** 'random' (default) or our fixed balanced layout. */
  layout?: 'random' | 'fixed';
  victoryPoints?: number;
  /** Who places first and takes the first turn. Random from the seed if omitted. */
  firstPlayer?: PlayerId;
}

export function emptyDevBag(): DevBag {
  return { warden: 0, pathfinders: 0, windfall: 0, embargo: 0, monument: 0 };
}

function newPlayer(id: PlayerId): PlayerState {
  return {
    id,
    resources: emptyBag(),
    devCards: emptyDevBag(),
    newDevCards: emptyDevBag(),
    playedDev: emptyDevBag(),
    pieces: { roads: PIECE_LIMITS.roads, settlements: PIECE_LIMITS.settlements, cities: PIECE_LIMITS.cities },
  };
}

/** Snake order: first..last, then last..first. */
export function setupOrder(first: PlayerId, playerCount: number): PlayerId[] {
  const forward = Array.from({ length: playerCount }, (_, i) => (first + i) % playerCount);
  return [...forward, ...[...forward].reverse()];
}

/** A new game in the setup phase. All randomness comes from `seed`. */
export function createGame(options: CreateGameOptions): GameState {
  const seed = String(options.seed);
  const playerCount = options.playerCount ?? 4;
  if (playerCount !== 3 && playerCount !== 4) throw new Error('playerCount must be 3 or 4');
  const layout = options.layout ?? 'random';
  const holder: RngHolder = { rng: seedToState(seed) };

  const board = layout === 'fixed' ? fixedBoard() : randomBoard(holder);
  const deck: DevCard[] = [];
  for (const card of DEV_CARDS) for (let i = 0; i < DEV_DECK[card]; i++) deck.push(card);
  shuffle(holder, deck);

  const first = options.firstPlayer ?? randInt(holder, playerCount);
  if (!Number.isInteger(first) || first < 0 || first >= playerCount) throw new Error('Bad firstPlayer');
  const order = setupOrder(first, playerCount);

  return {
    version: 1,
    seed,
    config: { playerCount, layout, victoryPoints: options.victoryPoints ?? DEFAULT_VICTORY_POINTS },
    rng: holder.rng,
    board,
    robberHex: desertHex(board),
    bank: fullBag(RESOURCE_SUPPLY),
    devDeck: deck,
    players: Array.from({ length: playerCount }, (_, i) => newPlayer(i)),
    buildings: STANDARD_TOPOLOGY.vertices.map(() => null),
    roads: STANDARD_TOPOLOGY.edges.map(() => null),
    awards: { road: null, army: null },
    currentPlayer: first,
    turn: 0,
    phase: { kind: 'setup', order, index: 0, step: 'settlement', lastVertex: null },
    dice: null,
    devPlayedThisTurn: false,
    trade: null,
    nextTradeId: 1,
    actionCount: 0,
  };
}
