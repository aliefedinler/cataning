import { describe, expect, it } from 'vitest';
import { getLegalActions } from '../legal';
import { act, give, mainPhase, newGame, setPhase, T } from './helpers';

describe('getLegalActions', () => {
  it('offers every vertex to the first setup player and nothing to others', () => {
    const s = newGame();
    expect(getLegalActions(s, 0).actions).toHaveLength(54);
    expect(getLegalActions(s, 1)).toEqual({ actions: [], templates: [] });
  });

  it('offers roll (and nothing else) before rolling with no dev cards', () => {
    expect(getLegalActions(setPhase(mainPhase(0), { kind: 'preRoll' }), 0).actions).toEqual([{ type: 'ROLL_DICE', playerId: 0 }]);
  });

  it('offers every other hex for the robber, with no victims on an empty board', () => {
    const s = setPhase(mainPhase(0), { kind: 'moveRobber', returnTo: 'main' });
    const moves = getLegalActions(s, 0).actions;
    expect(moves).toHaveLength(18);
    expect(moves.every((m) => m.type === 'MOVE_ROBBER' && m.victimId === null && m.hexId !== s.robberHex)).toBe(true);
  });

  it('lists maritime trades, the offer template and end turn in the main phase', () => {
    const s = give(mainPhase(0), 0, { wool: 4 });
    const m = getLegalActions(s, 0);
    expect(m.actions.filter((a) => a.type === 'MARITIME_TRADE')).toHaveLength(4);
    expect(m.actions).toContainEqual({ type: 'END_TURN', playerId: 0 });
    expect(m.templates).toEqual([{ type: 'OFFER_TRADE', playerId: 0 }]);
  });

  it('lets other players answer an open offer', () => {
    let s = give(give(mainPhase(0), 0, { wool: 1 }), 1, { stone: 1 });
    expect(getLegalActions(s, 1)).toEqual({ actions: [], templates: [] });
    s = act(s, { type: 'OFFER_TRADE', playerId: 0, give: { wool: 1 }, get: { stone: 1 } }).state;
    expect(getLegalActions(s, 1)).toEqual({
      actions: [
        { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'accept' },
        { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'decline' },
      ],
      templates: [{ type: 'COUNTER_TRADE', playerId: 1, tradeId: 1 }],
    });
    // Player 2 has no stone: can only decline or counter.
    expect(getLegalActions(s, 2).actions).toEqual([{ type: 'RESPOND_TRADE', playerId: 2, tradeId: 1, response: 'decline' }]);
  });

  it('gives a discard template to each player who owes cards', () => {
    const s = setPhase(give(mainPhase(0), 2, { wool: 8 }), { kind: 'discard', pending: [0, 0, 4, 0] });
    expect(getLegalActions(s, 2)).toEqual({ actions: [], templates: [{ type: 'DISCARD', playerId: 2, count: 4 }] });
    expect(getLegalActions(s, 0)).toEqual({ actions: [], templates: [] });
  });

  it('returns nothing for unknown players', () => {
    expect(getLegalActions(newGame(), 7)).toEqual({ actions: [], templates: [] });
  });

  it('lists only roads touching the new settlement in setup', () => {
    const v = T.hexes[9]!.vertices[1]!;
    const s = act(newGame(), { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: v }).state;
    expect(getLegalActions(s, 0).actions).toHaveLength(T.vertices[v]!.edges.length);
  });
});
