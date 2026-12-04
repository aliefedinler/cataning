import { describe, expect, it } from 'vitest';
import { getLegalActions } from '../legal';
import { victoryPoints } from '../queries';
import type { GameState } from '../types';
import { act, edit, eventTypes, give, giveDev, mainPhase, placeBuilding, rejects, T } from './helpers';

const spots = [0, 2, 7, 11, 16, 18].map((h) => T.hexes[h]!.vertices[0]!);

/** Player p gets 3 settlements + 3 cities = 9 points. */
function ninePoints(state: GameState, p: number): GameState {
  let s = state;
  spots.forEach((v, i) => {
    s = placeBuilding(s, p, v, i < 3 ? 'settlement' : 'city');
  });
  return s;
}

describe('winning', () => {
  it('happens the moment the current player reaches 10', () => {
    const s = give(ninePoints(mainPhase(0), 0), 0, { grain: 2, stone: 3 });
    expect(victoryPoints(s, 0)).toBe(9);
    const r = act(s, { type: 'BUILD_CITY', playerId: 0, vertexId: spots[0]! });
    expect(r.state.phase).toEqual({ kind: 'ended', winner: 0 });
    expect(eventTypes(r.events)).toEqual(['CITY_BUILT', 'PHASE_CHANGED', 'GAME_WON']);
    expect(r.events[2]).toEqual({ type: 'GAME_WON', playerId: 0, victoryPoints: 10 });
  });

  it('counts hidden monuments, even one just bought', () => {
    let s = give(ninePoints(mainPhase(0), 0), 0, { wool: 1, grain: 1, stone: 1 });
    s = edit(s, (d) => {
      const i = d.devDeck.indexOf('monument');
      d.devDeck.splice(i, 1);
      d.devDeck.push('monument');
    });
    const r = act(s, { type: 'BUY_DEV_CARD', playerId: 0 });
    expect(r.state.phase).toEqual({ kind: 'ended', winner: 0 });
  });

  it('only happens on your own turn', () => {
    // Player 1 sits on 10 points during player 0's turn.
    let s = giveDev(ninePoints(mainPhase(0), 1), 1, 'monument');
    expect(victoryPoints(s, 1)).toBe(10);
    s = act(give(s, 0, { wool: 4 }), { type: 'MARITIME_TRADE', playerId: 0, give: 'wool', get: 'stone' }).state;
    expect(s.phase.kind).toBe('main');
    const r = act(s, { type: 'END_TURN', playerId: 0 });
    expect(r.state.phase).toEqual({ kind: 'ended', winner: 1 });
    expect(eventTypes(r.events).slice(-3)).toEqual(['TURN_STARTED', 'PHASE_CHANGED', 'GAME_WON']);
  });

  it('respects a custom target', () => {
    let s = mainPhase(0, { victoryPoints: 4 });
    s = placeBuilding(placeBuilding(s, 0, spots[0]!, 'city'), 0, spots[1]!);
    s = give(s, 0, { grain: 2, stone: 3 });
    expect(victoryPoints(s, 0)).toBe(3);
    const r = act(s, { type: 'BUILD_CITY', playerId: 0, vertexId: spots[1]! });
    expect(r.state.phase).toEqual({ kind: 'ended', winner: 0 });
  });

  it('stops the game', () => {
    const s = give(ninePoints(mainPhase(0), 0), 0, { grain: 2, stone: 3 });
    const over = act(s, { type: 'BUILD_CITY', playerId: 0, vertexId: spots[0]! }).state;
    rejects(over, { type: 'END_TURN', playerId: 0 }, 'GAME_OVER');
    for (let p = 0; p < 4; p++) expect(getLegalActions(over, p)).toEqual({ actions: [], templates: [] });
  });
});
