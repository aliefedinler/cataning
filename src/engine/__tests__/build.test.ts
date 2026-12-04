import { describe, expect, it } from 'vitest';
import { fullBag } from '../bag';
import { RESOURCE_SUPPLY } from '../constants';
import { act, coastPath, edit, eventTypes, give, mainPhase, placeBuilding, placeRoads, rejects, setPhase, totalCards } from './helpers';

const { edges, vertices } = coastPath(6);
const base = placeBuilding(mainPhase(0), 0, vertices[0]!);
const ROAD = { timber: 1, clay: 1 };
const SETTLEMENT = { timber: 1, clay: 1, wool: 1, grain: 1 };
const CITY = { grain: 2, stone: 3 };

describe('roads', () => {
  it('cost timber + clay and connect to your settlement', () => {
    const s = give(base, 0, ROAD);
    const r = act(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[0]! });
    expect(r.state.roads[edges[0]!]).toBe(0);
    expect(totalCards(r.state, 0)).toBe(0);
    expect(r.state.bank).toEqual(fullBag(RESOURCE_SUPPLY));
    expect(r.state.players[0]!.pieces.roads).toBe(14);
    expect(r.events[0]).toEqual({ type: 'ROAD_BUILT', playerId: 0, edgeId: edges[0], free: false });
  });

  it('extend your own road', () => {
    const s = give(placeRoads(base, 0, [edges[0]!]), 0, ROAD);
    act(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[1]! });
  });

  it('must connect to your network', () => {
    rejects(give(base, 0, ROAD), { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[3]! }, 'ILLEGAL_LOCATION');
  });

  it('cannot connect through an opponent’s building', () => {
    let s = placeRoads(base, 0, [edges[0]!, edges[1]!]);
    s = placeBuilding(s, 1, vertices[2]!);
    rejects(give(s, 0, ROAD), { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[2]! }, 'ILLEGAL_LOCATION');
  });

  it('can connect to the far side of an opponent’s road', () => {
    let s = placeRoads(base, 1, [edges[1]!]);
    s = give(s, 0, ROAD);
    act(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[0]! });
  });

  it('cannot go on an occupied edge', () => {
    const s = give(placeRoads(base, 1, [edges[0]!]), 0, ROAD);
    rejects(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[0]! }, 'ILLEGAL_LOCATION');
  });

  it('are limited to 15', () => {
    const s = give(
      edit(base, (d) => {
        d.players[0]!.pieces.roads = 0;
      }),
      0,
      ROAD,
    );
    rejects(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[0]! }, 'NO_PIECES_LEFT');
  });

  it('need the resources', () => {
    rejects(give(base, 0, { timber: 1 }), { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[0]! }, 'INSUFFICIENT_RESOURCES');
  });

  it('wait for the roll and your turn', () => {
    const s = give(base, 0, ROAD);
    rejects(setPhase(s, { kind: 'preRoll' }), { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[0]! }, 'WRONG_PHASE');
    rejects(give(s, 1, ROAD), { type: 'BUILD_ROAD', playerId: 1, edgeId: edges[0]! }, 'NOT_YOUR_TURN');
  });

  it('reject unknown edges', () => {
    rejects(give(base, 0, ROAD), { type: 'BUILD_ROAD', playerId: 0, edgeId: 999 }, 'BAD_ACTION');
    rejects(give(base, 0, ROAD), { type: 'BUILD_ROAD', playerId: 0, edgeId: -1 }, 'BAD_ACTION');
    rejects(give(base, 0, ROAD), { type: 'BUILD_ROAD', playerId: 0, edgeId: 1.5 }, 'BAD_ACTION');
  });
});

describe('settlements', () => {
  const withRoads = placeRoads(base, 0, [edges[0]!, edges[1]!, edges[2]!]);

  it('go on an open spot your road reaches, at full cost', () => {
    const r = act(give(withRoads, 0, SETTLEMENT), { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: vertices[2]! });
    expect(r.state.buildings[vertices[2]!]).toEqual({ owner: 0, kind: 'settlement' });
    expect(totalCards(r.state, 0)).toBe(0);
    expect(r.state.players[0]!.pieces.settlements).toBe(3);
    expect(r.events[0]).toMatchObject({ type: 'SETTLEMENT_BUILT', free: false });
  });

  it('follow the distance rule', () => {
    rejects(give(withRoads, 0, SETTLEMENT), { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: vertices[1]! }, 'ILLEGAL_LOCATION');
  });

  it('need your own road', () => {
    rejects(give(withRoads, 0, SETTLEMENT), { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: vertices[5]! }, 'ILLEGAL_LOCATION');
    const theirs = give(placeRoads(base, 1, [edges[3]!, edges[4]!]), 0, SETTLEMENT);
    rejects(theirs, { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: vertices[4]! }, 'ILLEGAL_LOCATION');
  });

  it('cannot go on an occupied spot', () => {
    rejects(give(withRoads, 0, SETTLEMENT), { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: vertices[0]! }, 'ILLEGAL_LOCATION');
  });

  it('are limited to 5', () => {
    const s = edit(give(withRoads, 0, SETTLEMENT), (d) => {
      d.players[0]!.pieces.settlements = 0;
    });
    rejects(s, { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: vertices[2]! }, 'NO_PIECES_LEFT');
  });

  it('need the resources', () => {
    rejects(give(withRoads, 0, { timber: 1, clay: 1, wool: 1 }), { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: vertices[2]! }, 'INSUFFICIENT_RESOURCES');
  });
});

describe('cities', () => {
  it('upgrade your settlement and return it to your supply', () => {
    const r = act(give(base, 0, CITY), { type: 'BUILD_CITY', playerId: 0, vertexId: vertices[0]! });
    expect(r.state.buildings[vertices[0]!]).toEqual({ owner: 0, kind: 'city' });
    expect(r.state.players[0]!.pieces).toMatchObject({ settlements: 5, cities: 3 });
    expect(totalCards(r.state, 0)).toBe(0);
    expect(eventTypes(r.events)).toEqual(['CITY_BUILT']);
  });

  it('only replace your own settlement', () => {
    const s = give(placeBuilding(base, 1, vertices[3]!), 0, CITY);
    rejects(s, { type: 'BUILD_CITY', playerId: 0, vertexId: vertices[3]! }, 'ILLEGAL_LOCATION');
    rejects(s, { type: 'BUILD_CITY', playerId: 0, vertexId: vertices[5]! }, 'ILLEGAL_LOCATION');
    const city = give(placeBuilding(base, 0, vertices[0]!, 'city'), 0, CITY);
    rejects(city, { type: 'BUILD_CITY', playerId: 0, vertexId: vertices[0]! }, 'ILLEGAL_LOCATION');
  });

  it('are limited to 4', () => {
    const s = edit(give(base, 0, CITY), (d) => {
      d.players[0]!.pieces.cities = 0;
    });
    rejects(s, { type: 'BUILD_CITY', playerId: 0, vertexId: vertices[0]! }, 'NO_PIECES_LEFT');
  });

  it('need 2 grain and 3 stone', () => {
    rejects(give(base, 0, { grain: 2, stone: 2 }), { type: 'BUILD_CITY', playerId: 0, vertexId: vertices[0]! }, 'INSUFFICIENT_RESOURCES');
  });
});
