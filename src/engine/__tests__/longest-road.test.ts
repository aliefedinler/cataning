import { describe, expect, it } from 'vitest';
import { longestRoad, victoryPoints } from '../queries';
import type { GameEvent, GameState } from '../types';
import { act, coastPath, edit, give, mainPhase, pathEdges, placeBuilding, placeRoads, setPhase, T } from './helpers';

const ROAD = { timber: 1, clay: 1 };
const SETTLEMENT = { timber: 1, clay: 1, wool: 1, grain: 1 };

describe('longest road length', () => {
  const empty = mainPhase(0);

  it('counts a simple chain', () => {
    for (const n of [1, 3, 5, 8]) {
      expect(longestRoad(placeRoads(empty, 0, coastPath(n).edges), 0)).toBe(n);
    }
  });

  it('counts a branch as its longest path, not its total', () => {
    // Around the center hex: two 2-edge arms from vertex c, plus a 1-edge spoke.
    const hv = T.hexes[9]!.vertices; // clockwise; c = hv[0]
    const arms = pathEdges([hv[4]!, hv[5]!, hv[0]!, hv[1]!, hv[2]!]);
    const spoke = T.vertices[hv[0]!]!.edges.find((e) => !T.hexes[9]!.edges.includes(e))!;
    const s = placeRoads(empty, 0, [...arms, spoke]);
    expect(longestRoad(s, 0)).toBe(4);
  });

  it('counts a loop with a tail', () => {
    const ring = T.hexes[9]!.edges;
    expect(longestRoad(placeRoads(empty, 0, ring), 0)).toBe(6);
    const c = T.hexes[9]!.vertices[0]!;
    const tail = T.vertices[c]!.edges.find((e) => !ring.includes(e))!;
    expect(longestRoad(placeRoads(empty, 0, [...ring, tail]), 0)).toBe(7);
  });

  it('handles a figure-eight (two loops sharing an edge)', () => {
    // Center hex ring plus the ring of hex 4 (they share one edge): 11 edges, longest trail 11.
    const both = [...new Set([...T.hexes[9]!.edges, ...T.hexes[4]!.edges])];
    expect(both).toHaveLength(11);
    expect(longestRoad(placeRoads(empty, 0, both), 0)).toBe(11);
  });

  it('is cut by an opponent’s building but not by your own', () => {
    const { edges, vertices } = coastPath(7);
    const s = placeRoads(empty, 0, edges);
    expect(longestRoad(placeBuilding(s, 1, vertices[3]!), 0)).toBe(4);
    expect(longestRoad(placeBuilding(s, 1, vertices[2]!), 0)).toBe(5);
    expect(longestRoad(placeBuilding(s, 0, vertices[3]!), 0)).toBe(7);
  });

  it('still counts a road that ends at an opponent’s building', () => {
    const { edges, vertices } = coastPath(5);
    const s = placeBuilding(placeRoads(empty, 0, edges), 1, vertices[5]!);
    expect(longestRoad(s, 0)).toBe(5);
  });

  it('ignores other players’ roads', () => {
    const { edges } = coastPath(6);
    const s = placeRoads(placeRoads(empty, 0, edges.slice(0, 3)), 1, edges.slice(3));
    expect(longestRoad(s, 0)).toBe(3);
  });
});

describe('road award', () => {
  it('goes to the first road of 5+, worth 2 points', () => {
    const { edges, vertices } = coastPath(5);
    let s = placeBuilding(mainPhase(0), 0, vertices[0]!);
    s = give(placeRoads(s, 0, edges.slice(0, 4)), 0, ROAD);
    expect(s.awards.road).toBeNull();
    const r = act(s, { type: 'BUILD_ROAD', playerId: 0, edgeId: edges[4]! });
    expect(r.state.awards.road).toBe(0);
    expect(r.events).toContainEqual({ type: 'AWARD_CHANGED', award: 'road', from: null, to: 0 });
    expect(victoryPoints(r.state, 0)).toBe(3);
  });

  it('stays with the holder on a tie and moves to a strictly longer road', () => {
    const mine = coastPath(5, 0);
    const theirs = coastPath(6, 12);
    let s = placeBuilding(mainPhase(1), 0, mine.vertices[0]!);
    s = placeRoads(s, 0, mine.edges);
    s = placeBuilding(s, 1, theirs.vertices[0]!);
    s = placeRoads(s, 1, theirs.edges.slice(0, 4));
    s = edit(s, (d) => {
      d.awards.road = 0;
    });
    let r = act(give(s, 1, ROAD), { type: 'BUILD_ROAD', playerId: 1, edgeId: theirs.edges[4]! });
    expect(r.state.awards.road).toBe(0);
    r = act(give(r.state, 1, ROAD), { type: 'BUILD_ROAD', playerId: 1, edgeId: theirs.edges[5]! });
    expect(r.state.awards.road).toBe(1);
    expect(r.events).toContainEqual({ type: 'AWARD_CHANGED', award: 'road', from: 0, to: 1 });
  });
});

describe('road award ties are announced', () => {
  const kept = (events: GameEvent[]) => events.filter((e) => e.type === 'AWARD_KEPT');

  /** An edge off a middle vertex of the path: it adds a road without making the longest one longer. */
  function spur(state: GameState, path: { edges: number[]; vertices: number[] }): number {
    for (const k of [1, 2, 3, 4]) {
      const e = T.vertices[path.vertices[k]!]!.edges.find((x) => !path.edges.includes(x) && state.roads[x] === null);
      if (e !== undefined) return e;
    }
    throw new Error('no spur edge');
  }

  it('says so once when a player draws level, again after a new tie, and not when they pass', () => {
    const mine = coastPath(6, 0);
    const theirs = coastPath(7, 12);
    let s = placeBuilding(mainPhase(1), 0, mine.vertices[0]!);
    s = placeRoads(s, 0, mine.edges.slice(0, 5));
    s = placeBuilding(s, 1, theirs.vertices[0]!);
    s = placeRoads(s, 1, theirs.edges.slice(0, 4));
    s = edit(s, (d) => {
      d.awards.road = 0;
    });

    // Player 1 draws level at 5: player 0 keeps the award, and the event says so.
    let r = act(give(s, 1, ROAD), { type: 'BUILD_ROAD', playerId: 1, edgeId: theirs.edges[4]! });
    expect(r.state.awards.road).toBe(0);
    expect(kept(r.events)).toEqual([{ type: 'AWARD_KEPT', award: 'road', holder: 0, challenger: 1, count: 5 }]);

    // Another road that leaves them level is not a new tie.
    r = act(give(r.state, 1, ROAD), { type: 'BUILD_ROAD', playerId: 1, edgeId: spur(r.state, theirs) });
    expect(longestRoad(r.state, 1)).toBe(5);
    expect(kept(r.events)).toEqual([]);

    // The holder pulls ahead to 6: nothing to announce.
    r = act(give(setPhase(r.state, { kind: 'main' }, 0), 0, ROAD), { type: 'BUILD_ROAD', playerId: 0, edgeId: mine.edges[5]! });
    expect(kept(r.events)).toEqual([]);

    // Player 1 draws level again at 6: still a tie, still the holder's.
    r = act(give(setPhase(r.state, { kind: 'main' }, 1), 1, ROAD), { type: 'BUILD_ROAD', playerId: 1, edgeId: theirs.edges[5]! });
    expect(r.state.awards.road).toBe(0);
    expect(kept(r.events)).toEqual([{ type: 'AWARD_KEPT', award: 'road', holder: 0, challenger: 1, count: 6 }]);

    // 7 beats 6: the award moves, and there is no tie to announce.
    r = act(give(r.state, 1, ROAD), { type: 'BUILD_ROAD', playerId: 1, edgeId: theirs.edges[6]! });
    expect(r.state.awards.road).toBe(1);
    expect(kept(r.events)).toEqual([]);
  });
});

describe('road award after a road is cut', () => {
  /**
   * Player 0 holds the award with a 7-edge coastal road. Player 1 builds a
   * settlement on vertex k of that road (reached by an inland road), cutting it.
   */
  function scenario(k: number, others: { p: number; len: number }[]): { s: GameState; cut: number } {
    for (let start = 0; start < 30; start++) {
      const main = coastPath(7, start);
      const cut = main.vertices[k]!;
      if (T.vertices[cut]!.edges.length !== 3) continue;
      const inland = T.vertices[cut]!.edges.find((e) => !main.edges.includes(e))!;
      let s = placeBuilding(mainPhase(1), 0, main.vertices[0]!);
      s = placeRoads(s, 0, main.edges);
      s = placeRoads(s, 1, [inland]);
      others.forEach(({ p, len }, i) => {
        s = placeRoads(s, p, coastPath(len, start + 9 + i * 7).edges);
      });
      s = edit(s, (d) => {
        d.awards.road = 0;
      });
      return { s: give(s, 1, SETTLEMENT), cut };
    }
    throw new Error('no suitable coast segment');
  }

  it('is lost when the holder drops below 5 and nobody else qualifies', () => {
    const { s, cut } = scenario(3, []);
    const r = act(s, { type: 'BUILD_SETTLEMENT', playerId: 1, vertexId: cut });
    expect(longestRoad(r.state, 0)).toBe(4);
    expect(r.state.awards.road).toBeNull();
    expect(r.events).toContainEqual({ type: 'AWARD_CHANGED', award: 'road', from: 0, to: null });
  });

  it('passes to the single longest other road', () => {
    const { s, cut } = scenario(3, [{ p: 2, len: 5 }]);
    const r = act(s, { type: 'BUILD_SETTLEMENT', playerId: 1, vertexId: cut });
    expect(r.state.awards.road).toBe(2);
  });

  it('is set aside when other players tie for longest', () => {
    const { s, cut } = scenario(3, [
      { p: 2, len: 5 },
      { p: 3, len: 5 },
    ]);
    const r = act(s, { type: 'BUILD_SETTLEMENT', playerId: 1, vertexId: cut });
    expect(r.state.awards.road).toBeNull();
  });

  it('stays with the holder if the cut road still ties for longest', () => {
    const { s, cut } = scenario(2, [{ p: 2, len: 5 }]);
    const r = act(s, { type: 'BUILD_SETTLEMENT', playerId: 1, vertexId: cut });
    expect(longestRoad(r.state, 0)).toBe(5);
    expect(r.state.awards.road).toBe(0);
    expect(r.events).toContainEqual({ type: 'AWARD_KEPT', award: 'road', holder: 0, challenger: 2, count: 5 });
  });
});
