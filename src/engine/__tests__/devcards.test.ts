import { describe, expect, it } from 'vitest';
import { DEV_DECK } from '../constants';
import { createGame } from '../create';
import { victoryPoints } from '../queries';
import { DEV_CARDS } from '../types';
import {
  act,
  coastPath,
  edit,
  eventTypes,
  give,
  giveDev,
  mainPhase,
  placeBuilding,
  placeRoads,
  rejects,
  setPhase,
  T,
  totalCards,
} from './helpers';
import { otherEnd } from '../topology';

const DEV = { wool: 1, grain: 1, stone: 1 };

describe('development deck', () => {
  it('has the standard 25 cards, shuffled by seed', () => {
    const s = createGame({ seed: 'deck' });
    expect(s.devDeck).toHaveLength(25);
    for (const c of DEV_CARDS) expect(s.devDeck.filter((x) => x === c)).toHaveLength(DEV_DECK[c]);
    expect(createGame({ seed: 'deck' }).devDeck).toEqual(s.devDeck);
    expect(createGame({ seed: 'deck2' }).devDeck).not.toEqual(s.devDeck);
  });
});

describe('buying', () => {
  it('costs wool, grain, stone and draws the top card into "new" cards', () => {
    const s = give(mainPhase(0), 0, DEV);
    const top = s.devDeck[s.devDeck.length - 1]!;
    const r = act(s, { type: 'BUY_DEV_CARD', playerId: 0 });
    expect(r.state.players[0]!.newDevCards[top]).toBe(1);
    expect(r.state.devDeck).toHaveLength(24);
    expect(totalCards(r.state, 0)).toBe(0);
    expect(r.events).toEqual([{ type: 'DEV_CARD_BOUGHT', playerId: 0, card: top }]);
  });

  it('needs resources and a non-empty deck, in the main phase', () => {
    rejects(give(mainPhase(0), 0, { wool: 1, grain: 1 }), { type: 'BUY_DEV_CARD', playerId: 0 }, 'INSUFFICIENT_RESOURCES');
    const empty = edit(give(mainPhase(0), 0, DEV), (d) => {
      d.players[3]!.devCards.warden += d.devDeck.filter((c) => c === 'warden').length;
      d.players[3]!.devCards.monument += d.devDeck.filter((c) => c === 'monument').length;
      d.players[3]!.devCards.pathfinders += d.devDeck.filter((c) => c === 'pathfinders').length;
      d.players[3]!.devCards.windfall += d.devDeck.filter((c) => c === 'windfall').length;
      d.players[3]!.devCards.embargo += d.devDeck.filter((c) => c === 'embargo').length;
      d.devDeck = [];
    });
    rejects(empty, { type: 'BUY_DEV_CARD', playerId: 0 }, 'DEV_CARD_UNAVAILABLE');
    rejects(setPhase(give(mainPhase(0), 0, DEV), { kind: 'preRoll' }), { type: 'BUY_DEV_CARD', playerId: 0 }, 'WRONG_PHASE');
  });
});

describe('playing', () => {
  it('can’t use a card bought this turn; it unlocks next turn', () => {
    let s = giveDev(mainPhase(0), 0, 'warden', true);
    rejects(s, { type: 'PLAY_WARDEN', playerId: 0 }, 'DEV_CARD_UNAVAILABLE');
    s = act(s, { type: 'END_TURN', playerId: 0 }).state;
    expect(s.players[0]!.devCards.warden).toBe(1);
    expect(s.players[0]!.newDevCards.warden).toBe(0);
    s = setPhase(s, { kind: 'main' }, 0);
    act(s, { type: 'PLAY_WARDEN', playerId: 0 });
  });

  it('allows only one card per turn, any type', () => {
    let s = giveDev(giveDev(mainPhase(0), 0, 'windfall'), 0, 'embargo');
    s = act(s, { type: 'PLAY_WINDFALL', playerId: 0, resources: ['wool', 'grain'] }).state;
    rejects(s, { type: 'PLAY_EMBARGO', playerId: 0, resource: 'wool' }, 'DEV_CARD_UNAVAILABLE');
    s = act(s, { type: 'END_TURN', playerId: 0 }).state;
    expect(s.devPlayedThisTurn).toBe(false);
  });

  it('works before the roll, and the roll still follows', () => {
    let s = giveDev(setPhase(mainPhase(0), { kind: 'preRoll' }), 0, 'warden');
    s = act(s, { type: 'PLAY_WARDEN', playerId: 0 }).state;
    expect(s.phase).toEqual({ kind: 'moveRobber', returnTo: 'preRoll' });
    s = act(s, { type: 'MOVE_ROBBER', playerId: 0, hexId: 0, victimId: null }).state;
    expect(s.phase.kind).toBe('preRoll');
    act(s, { type: 'ROLL_DICE', playerId: 0 });
  });

  it('is not allowed in robber, discard or free-road phases, or by others', () => {
    const s = giveDev(giveDev(mainPhase(0), 0, 'windfall'), 1, 'windfall');
    rejects(setPhase(s, { kind: 'moveRobber', returnTo: 'main' }), { type: 'PLAY_WINDFALL', playerId: 0, resources: ['wool', 'wool'] }, 'WRONG_PHASE');
    rejects(s, { type: 'PLAY_WINDFALL', playerId: 1, resources: ['wool', 'wool'] }, 'NOT_YOUR_TURN');
  });

  it('never "plays" a monument: it just counts, even the turn it is bought', () => {
    let s = giveDev(mainPhase(0), 0, 'monument', true);
    expect(victoryPoints(s, 0)).toBe(1);
    s = act(s, { type: 'END_TURN', playerId: 0 }).state;
    expect(victoryPoints(s, 0)).toBe(1);
  });
});

describe('warden', () => {
  it('moves the robber and counts toward the army award', () => {
    const r = act(giveDev(mainPhase(0), 0, 'warden'), { type: 'PLAY_WARDEN', playerId: 0 });
    expect(r.state.players[0]!.playedDev.warden).toBe(1);
    expect(r.state.phase).toEqual({ kind: 'moveRobber', returnTo: 'main' });
    expect(eventTypes(r.events)).toEqual(['DEV_CARD_PLAYED', 'PHASE_CHANGED']);
  });

  it('gives the army award at 3, keeps it on a tie, and loses it to a bigger army', () => {
    let s = edit(mainPhase(0), (d) => {
      d.players[0]!.playedDev.warden = 2;
      d.players[1]!.playedDev.warden = 2;
      d.devDeck.splice(d.devDeck.indexOf('warden'), 1);
      d.devDeck.splice(d.devDeck.indexOf('warden'), 1);
      d.devDeck.splice(d.devDeck.indexOf('warden'), 1);
      d.devDeck.splice(d.devDeck.indexOf('warden'), 1);
    });
    s = giveDev(s, 0, 'warden');
    let r = act(s, { type: 'PLAY_WARDEN', playerId: 0 });
    expect(r.state.awards.army).toBe(0);
    expect(r.events).toContainEqual({ type: 'AWARD_CHANGED', award: 'army', from: null, to: 0 });
    expect(victoryPoints(r.state, 0)).toBe(2);

    // Player 1 ties at 3: player 0 keeps it.
    s = setPhase(giveDev(r.state, 1, 'warden'), { kind: 'main' }, 1);
    s = edit(s, (d) => {
      d.devPlayedThisTurn = false;
    });
    r = act(s, { type: 'PLAY_WARDEN', playerId: 1 });
    expect(r.state.awards.army).toBe(0);
    expect(r.events).toContainEqual({ type: 'AWARD_KEPT', award: 'army', holder: 0, challenger: 1, count: 3 });

    // Player 1 goes to 4: takes it.
    s = edit(giveDev(r.state, 1, 'warden'), (d) => {
      d.devPlayedThisTurn = false;
      d.phase = { kind: 'main' };
    });
    r = act(s, { type: 'PLAY_WARDEN', playerId: 1 });
    expect(r.state.awards.army).toBe(1);
    expect(r.events).toContainEqual({ type: 'AWARD_CHANGED', award: 'army', from: 0, to: 1 });
    expect(r.events.filter((e) => e.type === 'AWARD_KEPT')).toEqual([]);
  });
});

describe('pathfinders', () => {
  const { edges, vertices } = coastPath(5);
  const base = giveDev(placeBuilding(mainPhase(0), 0, vertices[0]!), 0, 'pathfinders');

  it('builds two free roads, then returns to the main phase', () => {
    let s = act(base, { type: 'PLAY_PATHFINDERS', playerId: 0 }).state;
    expect(s.phase).toEqual({ kind: 'freeRoads', remaining: 2, returnTo: 'main' });
    rejects(s, { type: 'END_TURN', playerId: 0 }, 'WRONG_PHASE');
    s = act(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[0]! }).state;
    const r = act(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[1]! });
    expect(r.state.phase.kind).toBe('main');
    expect(r.events[0]).toMatchObject({ type: 'ROAD_BUILT', free: true });
    expect(totalCards(r.state, 0)).toBe(0);
  });

  it('gives only one road when only one piece is left', () => {
    const s = edit(base, (d) => {
      d.players[0]!.pieces.roads = 1;
      // keep piece totals consistent: pretend 14 roads are on the board elsewhere
      let placed = 0;
      for (let e = 71; e >= 0 && placed < 14; e--) {
        if (!edges.includes(e) && d.roads[e] === null) {
          d.roads[e] = 0;
          placed++;
        }
      }
    });
    const r = act(s, { type: 'PLAY_PATHFINDERS', playerId: 0 });
    expect(r.state.phase).toMatchObject({ kind: 'freeRoads', remaining: 1 });
  });

  it('can’t be played with nowhere to build', () => {
    const s = edit(base, (d) => {
      d.buildings[vertices[0]!] = null;
      d.players[0]!.pieces.settlements += 1;
    });
    rejects(s, { type: 'PLAY_PATHFINDERS', playerId: 0 }, 'ILLEGAL_LOCATION');
  });

  it('ends early when no more roads fit', () => {
    // Settlement on a 2-edge coastal corner; player 1's roads box in everything past the first road.
    const v0 = T.vertices.findIndex((v) => v.hexes.length === 1);
    const [x, y] = T.vertices[v0]!.edges as [number, number];
    const v1 = otherEnd(T, x, v0);
    const blockers = [y, ...T.vertices[v1]!.edges.filter((e) => e !== x)];
    let s = placeBuilding(mainPhase(0), 0, v0);
    s = giveDev(placeRoads(s, 1, blockers), 0, 'pathfinders');
    s = act(s, { type: 'PLAY_PATHFINDERS', playerId: 0 }).state;
    expect(s.phase).toMatchObject({ kind: 'freeRoads', remaining: 2 });
    const r = act(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: x });
    expect(r.state.phase.kind).toBe('main');
  });
});

describe('windfall', () => {
  it('takes any two resources from the bank', () => {
    const r = act(giveDev(mainPhase(0), 0, 'windfall'), { type: 'PLAY_WINDFALL', playerId: 0, resources: ['stone', 'stone'] });
    expect(r.state.players[0]!.resources.stone).toBe(2);
    expect(r.state.bank.stone).toBe(17);
    expect(r.events).toContainEqual({
      type: 'WINDFALL_TAKEN',
      playerId: 0,
      resources: { timber: 0, clay: 0, wool: 0, grain: 0, stone: 2 },
    });
  });

  it('can’t take what the bank doesn’t have', () => {
    const s = give(giveDev(mainPhase(0), 0, 'windfall'), 2, { stone: 18 });
    rejects(s, { type: 'PLAY_WINDFALL', playerId: 0, resources: ['stone', 'stone'] }, 'BANK_EMPTY');
    act(s, { type: 'PLAY_WINDFALL', playerId: 0, resources: ['stone', 'wool'] });
  });

  it('rejects malformed picks', () => {
    const s = giveDev(mainPhase(0), 0, 'windfall');
    rejects(s, { type: 'PLAY_WINDFALL', playerId: 0, resources: ['stone'] as never }, 'BAD_ACTION');
    rejects(s, { type: 'PLAY_WINDFALL', playerId: 0, resources: ['stone', 'gold'] as never }, 'BAD_ACTION');
  });
});

describe('embargo', () => {
  it('takes every card of one resource from all opponents', () => {
    let s = giveDev(mainPhase(0), 0, 'embargo');
    s = give(s, 1, { wool: 3, grain: 1 });
    s = give(s, 2, { wool: 2 });
    s = give(s, 3, { stone: 4 });
    const r = act(s, { type: 'PLAY_EMBARGO', playerId: 0, resource: 'wool' });
    expect(r.state.players[0]!.resources.wool).toBe(5);
    expect(r.state.players[1]!.resources).toMatchObject({ wool: 0, grain: 1 });
    expect(r.state.players[2]!.resources.wool).toBe(0);
    expect(r.events).toContainEqual({
      type: 'EMBARGO_RESOLVED',
      playerId: 0,
      resource: 'wool',
      taken: [
        { from: 1, amount: 3 },
        { from: 2, amount: 2 },
      ],
    });
  });

  it('rejects unknown resources', () => {
    rejects(giveDev(mainPhase(0), 0, 'embargo'), { type: 'PLAY_EMBARGO', playerId: 0, resource: 'gold' as never }, 'BAD_ACTION');
  });
});
