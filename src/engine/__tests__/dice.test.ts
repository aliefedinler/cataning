import { describe, expect, it } from 'vitest';
import { applyAction } from '../actions';
import { produce } from '../rules/turn';
import type { GameEvent, GameState } from '../types';
import {
  act,
  edit,
  eventTypes,
  give,
  hexWithNumber,
  mainPhase,
  placeBuilding,
  rejects,
  setPhase,
  T,
  totalCards,
  withRoll,
} from './helpers';

function runProduce(state: GameState, total: number): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  const next = edit(state, (s) => produce(s, total, (e) => events.push(e)));
  return { state: next, events };
}

const preRoll = setPhase(mainPhase(0), { kind: 'preRoll' });

describe('rolling', () => {
  it('only happens once, before the main phase, by the current player', () => {
    rejects(preRoll, { type: 'ROLL_DICE', playerId: 1 }, 'NOT_YOUR_TURN');
    const r = act(withRoll(preRoll, 6), { type: 'ROLL_DICE', playerId: 0 });
    expect(r.state.phase.kind).toBe('main');
    expect(r.state.dice![0] + r.state.dice![1]).toBe(6);
    expect(r.events[0]).toMatchObject({ type: 'DICE_ROLLED', playerId: 0, total: 6 });
    rejects(r.state, { type: 'ROLL_DICE', playerId: 0 }, 'WRONG_PHASE');
  });

  it('is reproducible from the RNG state', () => {
    const a = applyAction(preRoll, { type: 'ROLL_DICE', playerId: 0 });
    const b = applyAction(preRoll, { type: 'ROLL_DICE', playerId: 0 });
    expect(a.ok && b.ok && a.state.dice).toEqual(b.ok && b.state.dice);
  });
});

describe('production', () => {
  // Fixed board: the 6s are on hex 3 (fields) and hex 13 (forest), which don't touch.
  const fields6 = 3;
  const forest6 = 13;
  const a = T.hexes[fields6]!.vertices[0]!;
  const b = T.hexes[fields6]!.vertices[3]!;
  const c = T.hexes[forest6]!.vertices[3]!;

  it('pays 1 per settlement and 2 per city on matching hexes', () => {
    expect(hexWithNumber(mainPhase(), 6)).toBe(fields6);
    let s = placeBuilding(preRoll, 0, a);
    s = placeBuilding(s, 1, c, 'city');
    const r = act(withRoll(s, 6), { type: 'ROLL_DICE', playerId: 0 });
    expect(r.state.players[0]!.resources.grain).toBe(1);
    expect(r.state.players[1]!.resources.timber).toBe(2);
    const produced = r.events.find((e) => e.type === 'RESOURCES_PRODUCED');
    expect(produced).toMatchObject({
      total: 6,
      gains: [
        { playerId: 1, hexId: forest6, resource: 'timber', amount: 2 },
        { playerId: 0, hexId: fields6, resource: 'grain', amount: 1 },
      ],
    });
  });

  it('skips the robber’s hex', () => {
    let s = placeBuilding(preRoll, 0, a);
    s = edit(s, (d) => {
      d.robberHex = fields6;
    });
    const r = runProduce(s, 6);
    expect(r.state.players[0]!.resources.grain).toBe(0);
    expect(r.events[0]).toEqual({ type: 'PRODUCTION_BLOCKED', hexId: fields6 });
  });

  it('pays nobody when the bank runs short for several players', () => {
    let s = placeBuilding(mainPhase(), 0, a);
    s = placeBuilding(s, 2, b);
    s = give(s, 3, { grain: 18 }); // bank keeps 1 grain, 2 are owed
    const r = runProduce(s, 6);
    expect(r.state.players[0]!.resources.grain).toBe(0);
    expect(r.state.players[2]!.resources.grain).toBe(0);
    expect(eventTypes(r.events)).toContain('BANK_SHORTAGE');
  });

  it('gives a lone player whatever is left when the bank runs short', () => {
    let s = placeBuilding(mainPhase(), 0, a, 'city');
    s = give(s, 3, { grain: 18 });
    const r = runProduce(s, 6);
    expect(r.state.players[0]!.resources.grain).toBe(1);
    expect(r.state.bank.grain).toBe(0);
  });
});

describe('rolling a 7', () => {
  function sevenSetup(): GameState {
    let s = give(preRoll, 1, { timber: 4, clay: 4 }); // 8 cards → discard 4
    s = give(s, 2, { wool: 5, grain: 4 }); // 9 → 4
    s = give(s, 3, { stone: 7 }); // 7 → keeps all
    return withRoll(s, 7);
  }

  it('makes everyone with more than 7 cards discard half, rounded down', () => {
    const r = act(sevenSetup(), { type: 'ROLL_DICE', playerId: 0 });
    expect(r.state.phase).toEqual({ kind: 'discard', pending: [0, 4, 4, 0] });
    expect(r.events).toContainEqual({
      type: 'DISCARD_REQUIRED',
      amounts: [
        { playerId: 1, count: 4 },
        { playerId: 2, count: 4 },
      ],
    });
  });

  it('blocks other moves until discards are done', () => {
    const s = act(sevenSetup(), { type: 'ROLL_DICE', playerId: 0 }).state;
    rejects(s, { type: 'MOVE_ROBBER', playerId: 0, hexId: 0, victimId: null }, 'WRONG_PHASE');
    rejects(s, { type: 'END_TURN', playerId: 0 }, 'WRONG_PHASE');
    rejects(s, { type: 'DISCARD', playerId: 3, resources: { stone: 3 } }, 'WRONG_PHASE');
    rejects(s, { type: 'DISCARD', playerId: 1, resources: { timber: 3 } }, 'BAD_ACTION');
    rejects(s, { type: 'DISCARD', playerId: 1, resources: { wool: 4 } }, 'INSUFFICIENT_RESOURCES');
    rejects(s, { type: 'DISCARD', playerId: 1, resources: { timber: -1, clay: 5 } as never }, 'BAD_ACTION');
  });

  it('moves on to the robber once everyone has discarded', () => {
    let s = act(sevenSetup(), { type: 'ROLL_DICE', playerId: 0 }).state;
    const r1 = act(s, { type: 'DISCARD', playerId: 2, resources: { wool: 3, grain: 1 } });
    s = r1.state;
    expect(r1.events).toEqual([{ type: 'DISCARDED', playerId: 2, resources: { timber: 0, clay: 0, wool: 3, grain: 1, stone: 0 } }]);
    rejects(s, { type: 'DISCARD', playerId: 2, resources: { wool: 2, grain: 2 } }, 'WRONG_PHASE');
    s = act(s, { type: 'DISCARD', playerId: 1, resources: { timber: 2, clay: 2 } }).state;
    expect(s.phase).toEqual({ kind: 'moveRobber', returnTo: 'main' });
    expect(totalCards(s, 1)).toBe(4);
    expect(totalCards(s, 2)).toBe(5);
    expect(totalCards(s, 3)).toBe(7);
  });

  it('goes straight to the robber when nobody is over the limit', () => {
    const r = act(withRoll(give(preRoll, 1, { wool: 7 }), 7), { type: 'ROLL_DICE', playerId: 0 });
    expect(r.state.phase).toEqual({ kind: 'moveRobber', returnTo: 'main' });
    expect(eventTypes(r.events)).not.toContain('DISCARD_REQUIRED');
  });
});

describe('robber', () => {
  const target = 0; // hex 0 (mountains 9)
  const v = T.hexes[target]!.vertices[0]!;
  const robberTurn = setPhase(mainPhase(0), { kind: 'moveRobber', returnTo: 'main' });

  it('steals one random card from a chosen neighbor', () => {
    let s = placeBuilding(robberTurn, 1, v);
    s = give(s, 1, { wool: 2, stone: 1 });
    const r = act(s, { type: 'MOVE_ROBBER', playerId: 0, hexId: target, victimId: 1 });
    expect(r.state.robberHex).toBe(target);
    expect(totalCards(r.state, 1)).toBe(2);
    expect(totalCards(r.state, 0)).toBe(1);
    expect(r.state.phase.kind).toBe('main');
    expect(eventTypes(r.events)).toEqual(['ROBBER_MOVED', 'RESOURCE_STOLEN', 'PHASE_CHANGED']);
  });

  it('must move to a different hex', () => {
    rejects(robberTurn, { type: 'MOVE_ROBBER', playerId: 0, hexId: robberTurn.robberHex, victimId: null }, 'ILLEGAL_LOCATION');
  });

  it('must steal when someone can be robbed, and only from them', () => {
    let s = placeBuilding(robberTurn, 1, v);
    s = give(s, 1, { wool: 1 });
    s = give(s, 2, { wool: 1 });
    rejects(s, { type: 'MOVE_ROBBER', playerId: 0, hexId: target, victimId: null }, 'BAD_ACTION');
    rejects(s, { type: 'MOVE_ROBBER', playerId: 0, hexId: target, victimId: 2 }, 'BAD_ACTION');
    rejects(s, { type: 'MOVE_ROBBER', playerId: 0, hexId: target, victimId: 0 }, 'BAD_ACTION');
  });

  it('can’t steal from players with no cards or from yourself', () => {
    let s = placeBuilding(robberTurn, 1, v);
    s = placeBuilding(s, 0, T.hexes[target]!.vertices[3]!);
    s = give(s, 0, { wool: 3 });
    rejects(s, { type: 'MOVE_ROBBER', playerId: 0, hexId: target, victimId: 1 }, 'BAD_ACTION');
    act(s, { type: 'MOVE_ROBBER', playerId: 0, hexId: target, victimId: null });
  });

  it('returns to the phase it came from', () => {
    const s = setPhase(mainPhase(0), { kind: 'moveRobber', returnTo: 'preRoll' });
    const r = act(s, { type: 'MOVE_ROBBER', playerId: 0, hexId: target, victimId: null });
    expect(r.state.phase.kind).toBe('preRoll');
  });

  it('is only moved by the current player', () => {
    rejects(robberTurn, { type: 'MOVE_ROBBER', playerId: 1, hexId: target, victimId: null }, 'NOT_YOUR_TURN');
    rejects(robberTurn, { type: 'END_TURN', playerId: 0 }, 'WRONG_PHASE');
  });
});

describe('ending the turn', () => {
  it('passes play to the next player, who must roll', () => {
    const r = act(mainPhase(3), { type: 'END_TURN', playerId: 3 });
    expect(r.state.currentPlayer).toBe(0);
    expect(r.state.phase.kind).toBe('preRoll');
    expect(r.state.turn).toBe(2);
    expect(r.state.dice).toBeNull();
    expect(r.events).toContainEqual({ type: 'TURN_STARTED', playerId: 0, turn: 2 });
  });

  it('is not allowed before rolling', () => {
    rejects(preRoll, { type: 'END_TURN', playerId: 0 }, 'WRONG_PHASE');
  });
});
