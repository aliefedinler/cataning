import { describe, expect, it } from 'vitest';
import { TERRAIN_RESOURCE } from '../constants';
import { createGame, setupOrder } from '../create';
import { getLegalActions } from '../legal';
import type { Resource } from '../types';
import { act, autoSetup, edit, eventTypes, newGame, rejects, T, totalCards } from './helpers';

describe('setup order', () => {
  it('snakes forward then back', () => {
    expect(setupOrder(0, 4)).toEqual([0, 1, 2, 3, 3, 2, 1, 0]);
    expect(setupOrder(2, 4)).toEqual([2, 3, 0, 1, 1, 0, 3, 2]);
    expect(setupOrder(1, 3)).toEqual([1, 2, 0, 0, 2, 1]);
  });

  it('picks the first player from the seed', () => {
    const firsts = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const a = createGame({ seed: i });
      expect(createGame({ seed: i }).currentPlayer).toBe(a.currentPlayer);
      firsts.add(a.currentPlayer);
    }
    expect(firsts.size).toBe(4);
  });

  it('follows the snake through a whole setup', () => {
    let s = newGame({ firstPlayer: 1 });
    const seen: number[] = [];
    while (s.phase.kind === 'setup') {
      if (s.phase.step === 'settlement') seen.push(s.currentPlayer);
      const p = s.currentPlayer;
      const v = getLegalActions(s, p).actions[0]!;
      s = act(s, v).state;
      const e = getLegalActions(s, p).actions[0]!;
      s = act(s, e).state;
    }
    expect(seen).toEqual([1, 2, 3, 0, 0, 3, 2, 1]);
  });
});

describe('setup placement', () => {
  it('places a settlement, then a road touching it', () => {
    let s = newGame();
    const v = T.hexes[0]!.vertices[0]!;
    s = act(s, { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: v }).state;
    expect(s.phase).toMatchObject({ kind: 'setup', step: 'road', lastVertex: v });
    const far = T.hexes[18]!.edges[0]!;
    rejects(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: far }, 'ILLEGAL_LOCATION');
    rejects(s, { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: T.hexes[18]!.vertices[0]! }, 'WRONG_PHASE');
    const e = T.vertices[v]!.edges[0]!;
    s = act(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: e }).state;
    expect(s.currentPlayer).toBe(1);
    expect(s.players[0]!.pieces).toEqual({ roads: 14, settlements: 4, cities: 4 });
  });

  it('only offers roads touching the new settlement', () => {
    let s = newGame();
    const v = T.hexes[9]!.vertices[0]!;
    s = act(s, { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: v }).state;
    const roads = getLegalActions(s, 0).actions;
    expect(roads.map((a) => (a.type === 'BUILD_ROAD' ? a.edgeId : -1)).sort()).toEqual([...T.vertices[v]!.edges].sort());
  });

  it('can’t place a road first, out of turn, or break the distance rule', () => {
    let s = newGame();
    rejects(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: 0 }, 'WRONG_PHASE');
    rejects(s, { type: 'BUILD_SETTLEMENT', playerId: 1, vertexId: 0 }, 'NOT_YOUR_TURN');
    s = act(s, { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: 0 }).state;
    s = act(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: T.vertices[0]!.edges[0]! }).state;
    const neighbor = T.vertices[0]!.neighbors[0]!;
    rejects(s, { type: 'BUILD_SETTLEMENT', playerId: 1, vertexId: neighbor }, 'ILLEGAL_LOCATION');
    rejects(s, { type: 'BUILD_SETTLEMENT', playerId: 1, vertexId: 0 }, 'ILLEGAL_LOCATION');
  });

  it('is free and needs no road connection', () => {
    let s = newGame();
    const bank = { ...s.bank };
    s = act(s, { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: 20 }).state;
    expect(s.bank).toEqual(bank);
    expect(totalCards(s, 0)).toBe(0);
  });

  it('gives no resources for the first settlement', () => {
    const s = act(newGame(), { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: T.hexes[4]!.vertices[2]! }).state;
    expect(totalCards(s, 0)).toBe(0);
  });

  it('gives one card per adjacent land hex for the second settlement', () => {
    // Jump to the second round, player 3's turn (index 4 of [0,1,2,3,3,2,1,0]).
    let s = edit(newGame(), (d) => {
      d.phase = { kind: 'setup', order: [0, 1, 2, 3, 3, 2, 1, 0], index: 4, step: 'settlement', lastVertex: null };
      d.currentPlayer = 3;
    });
    // Top corner of the center (desert) hex touches the desert and two land hexes.
    const v = T.hexes[9]!.vertices[0]!;
    const expected: Partial<Record<Resource, number>> = {};
    for (const h of T.vertices[v]!.hexes) {
      const r = TERRAIN_RESOURCE[s.board.hexes[h]!.terrain];
      if (r) expected[r] = (expected[r] ?? 0) + 1;
    }
    expect(Object.values(expected).reduce((a, b) => a + b, 0)).toBe(2);
    const r = act(s, { type: 'BUILD_SETTLEMENT', playerId: 3, vertexId: v });
    s = r.state;
    for (const [res, n] of Object.entries(expected)) expect(s.players[3]!.resources[res as Resource]).toBe(n);
    expect(totalCards(s, 3)).toBe(2);
    expect(eventTypes(r.events)).toEqual(['SETTLEMENT_BUILT', 'STARTING_RESOURCES']);
  });

  it('ends after 8 placements with the first player to roll', () => {
    const s = autoSetup(newGame({ firstPlayer: 2 }));
    expect(s.phase.kind).toBe('preRoll');
    expect(s.currentPlayer).toBe(2);
    expect(s.turn).toBe(1);
    for (const p of s.players) expect(p.pieces).toEqual({ roads: 13, settlements: 3, cities: 4 });
  });

  it('emits SETUP_COMPLETE and TURN_STARTED on the last road', () => {
    let s = newGame({ playerCount: 3 });
    while (!(s.phase.kind === 'setup' && s.phase.index === 5 && s.phase.step === 'road')) {
      const a = getLegalActions(s, s.currentPlayer).actions[0]!;
      s = act(s, a).state;
    }
    const last = getLegalActions(s, s.currentPlayer).actions[0]!;
    const r = act(s, last);
    expect(eventTypes(r.events)).toEqual(['ROAD_BUILT', 'SETUP_COMPLETE', 'PHASE_CHANGED', 'TURN_STARTED']);
    expect(r.state.phase.kind).toBe('preRoll');
  });

  it('works for 3 players (6 placements)', () => {
    const s = autoSetup(newGame({ playerCount: 3 }));
    expect(s.players).toHaveLength(3);
    expect(s.buildings.filter(Boolean)).toHaveLength(6);
    expect(s.roads.filter((r) => r !== null)).toHaveLength(6);
  });

  it('rejects rolling or trading during setup', () => {
    const s = newGame();
    rejects(s, { type: 'ROLL_DICE', playerId: 0 }, 'WRONG_PHASE');
    rejects(s, { type: 'END_TURN', playerId: 0 }, 'WRONG_PHASE');
    rejects(s, { type: 'MARITIME_TRADE', playerId: 0, give: 'wool', get: 'grain' }, 'WRONG_PHASE');
  });
});
