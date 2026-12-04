import { produce } from 'immer';
import { expect } from 'vitest';
import { bag } from '../bag';
import { createGame, type CreateGameOptions } from '../create';
import { applyAction } from '../actions';
import { checkInvariants } from '../invariants';
import { STANDARD_TOPOLOGY, edgeBetween } from '../topology';
import type {
  Action,
  BagInput,
  BuildingKind,
  DevCard,
  EdgeId,
  GameEvent,
  GameState,
  HexId,
  Phase,
  PlayerId,
  RuleErrorCode,
  VertexId,
} from '../types';
import { RESOURCES } from '../types';
import { rollDie, seedToState } from '../rng';

export const T = STANDARD_TOPOLOGY;

/** Fixed layout, 4 players, player 0 first, unless overridden. */
export function newGame(options: Partial<CreateGameOptions> = {}): GameState {
  return createGame({ seed: 'test', layout: 'fixed', playerCount: 4, firstPlayer: 0, ...options });
}

export function edit(state: GameState, recipe: (s: GameState) => void): GameState {
  return produce(state, (d) => {
    recipe(d as GameState);
  });
}

export function act(state: GameState, action: Action): { state: GameState; events: GameEvent[] } {
  const r = applyAction(state, action);
  if (!r.ok) throw new Error(`Expected ${action.type} to succeed: ${r.error.code} ${r.error.message}`);
  expect(checkInvariants(r.state)).toEqual([]);
  return { state: r.state, events: r.events };
}

export function rejects(state: GameState, action: Action, code?: RuleErrorCode): void {
  const r = applyAction(state, action);
  expect(r.ok, `expected ${action.type} to be rejected`).toBe(false);
  if (!r.ok && code) expect(r.error.code).toBe(code);
}

export function eventTypes(events: GameEvent[]): string[] {
  return events.map((e) => e.type);
}

/** Move resources from the bank to a player (keeps totals consistent). */
export function give(state: GameState, p: PlayerId, cards: BagInput): GameState {
  return edit(state, (s) => {
    const b = bag(cards);
    for (const r of RESOURCES) {
      s.bank[r] -= b[r];
      s.players[p]!.resources[r] += b[r];
    }
  });
}

/** Put a player's whole hand back in the bank. */
export function clearHand(state: GameState, p: PlayerId): GameState {
  return edit(state, (s) => {
    for (const r of RESOURCES) {
      s.bank[r] += s.players[p]!.resources[r];
      s.players[p]!.resources[r] = 0;
    }
  });
}

export function placeBuilding(state: GameState, p: PlayerId, v: VertexId, kind: BuildingKind = 'settlement'): GameState {
  return edit(state, (s) => {
    const prev = s.buildings[v];
    if (prev) {
      if (prev.kind === 'city') s.players[prev.owner]!.pieces.cities += 1;
      else s.players[prev.owner]!.pieces.settlements += 1;
    }
    s.buildings[v] = { owner: p, kind };
    if (kind === 'city') s.players[p]!.pieces.cities -= 1;
    else s.players[p]!.pieces.settlements -= 1;
  });
}

export function placeRoads(state: GameState, p: PlayerId, edges: EdgeId[]): GameState {
  return edit(state, (s) => {
    for (const e of edges) {
      if (s.roads[e] !== null) throw new Error(`edge ${e} taken`);
      s.roads[e] = p;
      s.players[p]!.pieces.roads -= 1;
    }
  });
}

/** Hand a dev card to a player (taken from the deck), playable unless `fresh`. */
export function giveDev(state: GameState, p: PlayerId, card: DevCard, fresh = false): GameState {
  return edit(state, (s) => {
    const i = s.devDeck.lastIndexOf(card);
    if (i < 0) throw new Error(`no ${card} left in deck`);
    s.devDeck.splice(i, 1);
    if (fresh) s.players[p]!.newDevCards[card] += 1;
    else s.players[p]!.devCards[card] += 1;
  });
}

export function setPhase(state: GameState, phase: Phase, current: PlayerId = state.currentPlayer): GameState {
  return edit(state, (s) => {
    s.phase = phase;
    s.currentPlayer = current;
    if (s.turn === 0) s.turn = 1;
  });
}

/** Skip setup entirely: empty board, main phase, player `current` to move. */
export function mainPhase(current: PlayerId = 0, options: Partial<CreateGameOptions> = {}): GameState {
  return setPhase(newGame(options), { kind: 'main' }, current);
}

/** Run setup by always taking the first legal spot. */
export function autoSetup(state: GameState): GameState {
  let s = state;
  while (s.phase.kind === 'setup') {
    const ph = s.phase;
    const p = s.currentPlayer;
    let action: Action | null = null;
    if (ph.step === 'settlement') {
      for (let v = 0; v < s.buildings.length && !action; v++) {
        const a: Action = { type: 'BUILD_SETTLEMENT', playerId: p, vertexId: v };
        if (applyAction(s, a).ok) action = a;
      }
    } else {
      for (let e = 0; e < s.roads.length && !action; e++) {
        const a: Action = { type: 'BUILD_ROAD', playerId: p, edgeId: e };
        if (applyAction(s, a).ok) action = a;
      }
    }
    if (!action) throw new Error('autoSetup stuck');
    s = act(s, action).state;
  }
  return s;
}

/** `n` consecutive coastal edges starting at coast index `start`, and the n+1 vertices along them. */
export function coastPath(n: number, start = 0): { edges: EdgeId[]; vertices: VertexId[] } {
  const edges = Array.from({ length: n }, (_, i) => T.coast[(start + i) % T.coast.length]!);
  const vertices: VertexId[] = [];
  const [a0, b0] = T.edges[edges[0]!]!.vertices;
  if (n === 1) return { edges, vertices: [a0, b0] };
  const [a1, b1] = T.edges[edges[1]!]!.vertices;
  let cur = a0 === a1 || a0 === b1 ? b0 : a0;
  vertices.push(cur);
  for (const e of edges) {
    const [x, y] = T.edges[e]!.vertices;
    cur = x === cur ? y : x;
    vertices.push(cur);
  }
  return { edges, vertices };
}

/** Edges along a vertex path. */
export function pathEdges(vertices: VertexId[]): EdgeId[] {
  const out: EdgeId[] = [];
  for (let i = 0; i + 1 < vertices.length; i++) {
    const e = edgeBetween(T, vertices[i]!, vertices[i + 1]!);
    if (e === null) throw new Error(`vertices ${vertices[i]} and ${vertices[i + 1]} are not adjacent`);
    out.push(e);
  }
  return out;
}

export function hexWithNumber(state: GameState, n: number): HexId {
  const h = state.board.hexes.findIndex((x) => x.number === n);
  if (h < 0) throw new Error(`no hex with ${n}`);
  return h;
}

export function totalCards(state: GameState, p: PlayerId): number {
  const r = state.players[p]!.resources;
  return RESOURCES.reduce((s, k) => s + r[k], 0);
}

/** Set the RNG so the next roll totals `total`. */
export function withRoll(state: GameState, total: number): GameState {
  for (let i = 0; i < 100_000; i++) {
    const h = { rng: seedToState(`roll-${i}`) };
    if (rollDie(h) + rollDie(h) === total) {
      return edit(state, (s) => {
        s.rng = seedToState(`roll-${i}`);
      });
    }
  }
  throw new Error(`no seed rolls ${total}`);
}
