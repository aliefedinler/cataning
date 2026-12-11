import { describe, expect, it } from 'vitest';
import { getLegalActions } from '../legal';
import { maritimeRatio } from '../queries';
import type { ActionOf, GameState, PortKind } from '../types';
import { act, eventTypes, give, mainPhase, placeBuilding, rejects, setPhase, T } from './helpers';

function portVertex(state: GameState, kind: PortKind): number {
  const port = state.board.ports.find((p) => p.kind === kind)!;
  return T.edges[port.edgeId]!.vertices[0];
}

describe('bank and port trades', () => {
  it('trade 4:1 with the bank by default', () => {
    const s = give(mainPhase(0), 0, { wool: 4 });
    const r = act(s, { type: 'MARITIME_TRADE', playerId: 0, give: 'wool', get: 'stone' });
    expect(r.state.players[0]!.resources).toMatchObject({ wool: 0, stone: 1 });
    expect(r.events).toEqual([{ type: 'MARITIME_TRADED', playerId: 0, give: 'wool', giveCount: 4, get: 'stone' }]);
    rejects(give(mainPhase(0), 0, { wool: 3 }), { type: 'MARITIME_TRADE', playerId: 0, give: 'wool', get: 'stone' }, 'INSUFFICIENT_RESOURCES');
  });

  it('trade 3:1 at a generic port', () => {
    const base = mainPhase(0);
    const s = give(placeBuilding(base, 0, portVertex(base, 'any')), 0, { clay: 3 });
    expect(maritimeRatio(s, 0, 'clay')).toBe(3);
    act(s, { type: 'MARITIME_TRADE', playerId: 0, give: 'clay', get: 'grain' });
  });

  it('trade 2:1 at a matching port, and only for that resource', () => {
    const base = mainPhase(0);
    const s = give(placeBuilding(base, 0, portVertex(base, 'wool')), 0, { wool: 2, grain: 3 });
    expect(maritimeRatio(s, 0, 'wool')).toBe(2);
    expect(maritimeRatio(s, 0, 'grain')).toBe(4);
    act(s, { type: 'MARITIME_TRADE', playerId: 0, give: 'wool', get: 'stone' });
    rejects(s, { type: 'MARITIME_TRADE', playerId: 0, give: 'grain', get: 'stone' }, 'INSUFFICIENT_RESOURCES');
  });

  it('use the best port you have', () => {
    const base = mainPhase(0);
    let s = placeBuilding(base, 0, portVertex(base, 'any'));
    s = placeBuilding(s, 0, portVertex(base, 'stone'));
    expect(maritimeRatio(s, 0, 'stone')).toBe(2);
    expect(maritimeRatio(s, 0, 'wool')).toBe(3);
  });

  it('ignore ports owned by others', () => {
    const base = mainPhase(0);
    expect(maritimeRatio(placeBuilding(base, 1, portVertex(base, 'any')), 0, 'wool')).toBe(4);
  });

  it('need two different resources and stock in the bank', () => {
    const s = give(mainPhase(0), 0, { wool: 8 });
    rejects(s, { type: 'MARITIME_TRADE', playerId: 0, give: 'wool', get: 'wool' }, 'TRADE_INVALID');
    rejects(give(s, 1, { stone: 19 }), { type: 'MARITIME_TRADE', playerId: 0, give: 'wool', get: 'stone' }, 'BANK_EMPTY');
    rejects(setPhase(s, { kind: 'preRoll' }), { type: 'MARITIME_TRADE', playerId: 0, give: 'wool', get: 'stone' }, 'WRONG_PHASE');
  });
});

describe('player trades', () => {
  const base = give(give(give(mainPhase(0), 0, { wool: 2, grain: 1 }), 1, { stone: 2 }), 2, { stone: 1, timber: 3 });
  const offer = { type: 'OFFER_TRADE', playerId: 0, give: { wool: 2 }, get: { stone: 1 } } as const;

  it('offer → accept → confirm moves the cards', () => {
    let r = act(base, offer);
    expect(r.state.trade).toMatchObject({ id: 1, from: 0, responses: [null, { status: 'pending' }, { status: 'pending' }, { status: 'pending' }] });
    expect(eventTypes(r.events)).toEqual(['TRADE_OFFERED']);
    r = act(r.state, { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'accept' });
    expect(r.events[0]).toMatchObject({ type: 'TRADE_RESPONDED', playerId: 1, response: { status: 'accepted' } });
    r = act(r.state, { type: 'CONFIRM_TRADE', playerId: 0, tradeId: 1, partnerId: 1 });
    expect(r.state.players[0]!.resources).toMatchObject({ wool: 0, grain: 1, stone: 1 });
    expect(r.state.players[1]!.resources).toMatchObject({ wool: 2, stone: 1 });
    expect(r.state.trade).toBeNull();
    expect(r.events[0]).toMatchObject({ type: 'TRADE_COMPLETED', from: 0, to: 1 });
  });

  it('can’t confirm with a player who declined or hasn’t answered', () => {
    let s = act(base, offer).state;
    rejects(s, { type: 'CONFIRM_TRADE', playerId: 0, tradeId: 1, partnerId: 1 }, 'TRADE_INVALID');
    s = act(s, { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'decline' }).state;
    rejects(s, { type: 'CONFIRM_TRADE', playerId: 0, tradeId: 1, partnerId: 1 }, 'TRADE_INVALID');
  });

  it('confirms a counter offer on the counter’s terms', () => {
    let s = act(base, offer).state;
    // Player 2: "I'll give you 1 timber for 1 grain instead."
    s = act(s, { type: 'COUNTER_TRADE', playerId: 2, tradeId: 1, give: { timber: 1 }, get: { grain: 1 } }).state;
    expect(s.trade!.responses[2]).toMatchObject({ status: 'countered' });
    s = act(s, { type: 'CONFIRM_TRADE', playerId: 0, tradeId: 1, partnerId: 2 }).state;
    expect(s.players[0]!.resources).toMatchObject({ wool: 2, grain: 0, timber: 1 });
    expect(s.players[2]!.resources).toMatchObject({ grain: 1, timber: 2 });
  });

  it('needs the cards on both sides', () => {
    rejects(base, { ...offer, give: { wool: 3 } }, 'INSUFFICIENT_RESOURCES');
    const s = act(base, { ...offer, get: { timber: 1 } }).state;
    rejects(s, { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'accept' }, 'INSUFFICIENT_RESOURCES');
    rejects(s, { type: 'COUNTER_TRADE', playerId: 1, tradeId: 1, give: { clay: 1 }, get: { wool: 1 } }, 'INSUFFICIENT_RESOURCES');
  });

  it('forbids gifts and the same resource on both sides', () => {
    rejects(base, { ...offer, get: {} }, 'TRADE_INVALID');
    rejects(base, { ...offer, give: {} }, 'TRADE_INVALID');
    rejects(base, { ...offer, give: { wool: 1 }, get: { wool: 1, stone: 1 } }, 'TRADE_INVALID');
    rejects(base, { ...offer, give: { wool: -1 } }, 'BAD_ACTION');
    rejects(base, { ...offer, give: { gold: 1 } as never }, 'BAD_ACTION');
  });

  it('lets only the current player propose and confirm', () => {
    rejects(base, { ...offer, playerId: 1, give: { stone: 1 }, get: { wool: 1 } }, 'NOT_YOUR_TURN');
    let s = act(base, offer).state;
    rejects(s, { type: 'RESPOND_TRADE', playerId: 0, tradeId: 1, response: 'accept' }, 'TRADE_INVALID');
    s = act(s, { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'accept' }).state;
    rejects(s, { type: 'CONFIRM_TRADE', playerId: 1, tradeId: 1, partnerId: 1 }, 'NOT_YOUR_TURN');
    rejects(s, { type: 'CONFIRM_TRADE', playerId: 0, tradeId: 1, partnerId: 0 }, 'BAD_ACTION');
  });

  it('re-checks cards at confirm time', () => {
    let s = act(base, offer).state;
    s = act(s, { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'accept' }).state;
    // Player 0 spends the wool before confirming.
    s = give(s, 0, { wool: 2 });
    s = act(s, { type: 'MARITIME_TRADE', playerId: 0, give: 'wool', get: 'clay' }).state;
    rejects(s, { type: 'CONFIRM_TRADE', playerId: 0, tradeId: 1, partnerId: 1 }, 'INSUFFICIENT_RESOURCES');
  });

  it('replaces an open offer with a new one', () => {
    let s = act(base, offer).state;
    const r = act(s, { ...offer, give: { grain: 1 } });
    expect(eventTypes(r.events)).toEqual(['TRADE_CANCELLED', 'TRADE_OFFERED']);
    s = r.state;
    expect(s.trade!.id).toBe(2);
    rejects(s, { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'decline' }, 'TRADE_INVALID');
  });

  it('can be cancelled, and closes at end of turn', () => {
    let s = act(base, offer).state;
    rejects(s, { type: 'CANCEL_TRADE', playerId: 1, tradeId: 1 }, 'NOT_YOUR_TURN');
    const c = act(s, { type: 'CANCEL_TRADE', playerId: 0, tradeId: 1 });
    expect(c.state.trade).toBeNull();
    s = act(base, offer).state;
    const e = act(s, { type: 'END_TURN', playerId: 0 });
    expect(e.state.trade).toBeNull();
    expect(eventTypes(e.events)).toContain('TRADE_CANCELLED');
  });

  it('only happens in the main phase', () => {
    rejects(setPhase(base, { kind: 'preRoll' }), offer, 'WRONG_PHASE');
  });
});

describe('offers with choices ("or" and "anything")', () => {
  // P0 has wool and grain; P1 stone and clay; P2 only timber.
  const base = give(give(give(mainPhase(0), 0, { wool: 2, grain: 1 }), 1, { stone: 2, clay: 1 }), 2, { timber: 2 });
  const either: ActionOf<'OFFER_TRADE'> = { type: 'OFFER_TRADE', playerId: 0, give: [{ wool: 1 }, { grain: 1 }], get: [{ stone: 1 }, { clay: 1 }] };

  it('the partner picks one choice from each side, and the trade uses those', () => {
    let s = act(base, either).state;
    expect(s.trade!.give).toHaveLength(2);
    s = act(s, { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'accept', give: { clay: 1 }, get: { grain: 1 } }).state;
    expect(s.trade!.responses[1]).toMatchObject({ status: 'accepted', give: { clay: 1 }, get: { grain: 1 } });
    s = act(s, { type: 'CONFIRM_TRADE', playerId: 0, tradeId: 1, partnerId: 1 }).state;
    expect(s.players[0]!.resources).toMatchObject({ wool: 2, grain: 0, clay: 1, stone: 0 });
    expect(s.players[1]!.resources).toMatchObject({ grain: 1, clay: 0, stone: 2 });
  });

  it('an accept must say which choice when a side has several, and only listed ones', () => {
    const s = act(base, either).state;
    rejects(s, { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'accept' }, 'TRADE_INVALID');
    rejects(s, { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'accept', give: { stone: 1 } }, 'TRADE_INVALID');
    rejects(s, { type: 'RESPOND_TRADE', playerId: 1, tradeId: 1, response: 'accept', give: { stone: 2 }, get: { wool: 1 } }, 'TRADE_INVALID');
    // P2 has neither stone nor clay.
    rejects(s, { type: 'RESPOND_TRADE', playerId: 2, tradeId: 1, response: 'accept', give: { stone: 1 }, get: { wool: 1 } }, 'INSUFFICIENT_RESOURCES');
  });

  it('"anything but Wool": every other resource is a choice', () => {
    const any: ActionOf<'OFFER_TRADE'> = { type: 'OFFER_TRADE', playerId: 0, give: { wool: 1 }, get: [{ timber: 1 }, { clay: 1 }, { grain: 1 }, { stone: 1 }] };
    let s = act(base, any).state;
    s = act(s, { type: 'RESPOND_TRADE', playerId: 2, tradeId: 1, response: 'accept', give: { timber: 1 } }).state;
    s = act(s, { type: 'CONFIRM_TRADE', playerId: 0, tradeId: 1, partnerId: 2 }).state;
    expect(s.players[0]!.resources).toMatchObject({ wool: 1, timber: 1 });
    expect(s.players[2]!.resources).toMatchObject({ wool: 1, timber: 1 });
  });

  it('the proposer must be able to pay every choice they offer', () => {
    rejects(base, { ...either, give: [{ wool: 1 }, { timber: 1 }] }, 'INSUFFICIENT_RESOURCES');
  });

  it('no resource on both sides, no empty or repeated choices, at most 5', () => {
    rejects(base, { ...either, get: [{ stone: 1 }, { wool: 1 }] }, 'TRADE_INVALID');
    rejects(base, { ...either, get: [{ stone: 1 }, {}] }, 'TRADE_INVALID');
    rejects(base, { ...either, get: [{ stone: 1 }, { stone: 1 }] }, 'TRADE_INVALID');
    rejects(base, { ...either, get: [] }, 'BAD_ACTION');
    rejects(base, { ...either, get: [{ stone: 1 }, { clay: 1 }, { timber: 1 }, { stone: 2 }, { clay: 2 }, { timber: 2 }] }, 'BAD_ACTION');
  });

  it('lists one accept per pair of choices the responder can pay', () => {
    const s = act(base, either).state;
    const accepts = getLegalActions(s, 1).actions.filter((a) => a.type === 'RESPOND_TRADE' && a.response === 'accept');
    expect(accepts).toHaveLength(4);
    expect(getLegalActions(s, 2).actions.filter((a) => a.type === 'RESPOND_TRADE' && a.response === 'accept')).toHaveLength(0);
  });
});
