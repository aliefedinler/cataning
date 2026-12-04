import { bagTotal } from './bag';
import { AWARD_POINTS } from './constants';
import { getTopology, otherEnd, portsAtVertex, type Topology } from './topology';
import type { EdgeId, GameState, HexId, PlayerId, PlayerState, Resource, VertexId } from './types';
import { must } from './util';

/** Read-only rule helpers shared by validation, legal-move listing, bots and UI. */

export function topo(state: GameState): Topology {
  return getTopology(state.board);
}

export function playerOf(state: GameState, id: PlayerId): PlayerState {
  return must(state.players[id], `player ${id}`);
}

export function handSize(p: PlayerState): number {
  return bagTotal(p.resources);
}

/** Vertex is empty and no neighbor has a building (distance rule). */
export function vertexOpen(state: GameState, v: VertexId): boolean {
  if (state.buildings[v] !== null) return false;
  for (const n of must(topo(state).vertices[v]).neighbors) {
    if (state.buildings[n] !== null) return false;
  }
  return true;
}

export function vertexTouchesOwnRoad(state: GameState, p: PlayerId, v: VertexId): boolean {
  for (const e of must(topo(state).vertices[v]).edges) if (state.roads[e] === p) return true;
  return false;
}

/** Settlement placement in the main game: open vertex reached by one of the player's roads. */
export function canPlaceSettlement(state: GameState, p: PlayerId, v: VertexId): boolean {
  return vertexOpen(state, v) && vertexTouchesOwnRoad(state, p, v);
}

/**
 * A road connects if one end has the player's building, or has another of the
 * player's roads and is not occupied by an opponent's building (roads can't
 * pass through an opponent's settlement or city).
 */
export function roadConnects(state: GameState, p: PlayerId, e: EdgeId): boolean {
  const t = topo(state);
  for (const v of must(t.edges[e]).vertices) {
    const b = state.buildings[v];
    if (b) {
      if (b.owner === p) return true;
      continue;
    }
    for (const other of must(t.vertices[v]).edges) {
      if (other !== e && state.roads[other] === p) return true;
    }
  }
  return false;
}

export function canPlaceRoad(state: GameState, p: PlayerId, e: EdgeId): boolean {
  return state.roads[e] === null && roadConnects(state, p, e);
}

export function hasAnyRoadSpot(state: GameState, p: PlayerId): boolean {
  if (playerOf(state, p).pieces.roads <= 0) return false;
  for (let e = 0; e < state.roads.length; e++) if (canPlaceRoad(state, p, e)) return true;
  return false;
}

/** Best bank trade ratio for giving `r`: 2 (matching port), 3 (generic port) or 4. */
export function maritimeRatio(state: GameState, p: PlayerId, r: Resource): number {
  const t = topo(state);
  let ratio = 4;
  for (let v = 0; v < state.buildings.length; v++) {
    if (state.buildings[v]?.owner !== p) continue;
    for (const kind of portsAtVertex(state.board, t, v)) {
      if (kind === r) ratio = Math.min(ratio, 2);
      else if (kind === 'any') ratio = Math.min(ratio, 3);
    }
  }
  return ratio;
}

/** Players the thief may steal from after moving the robber to `hex`. */
export function robberVictims(state: GameState, hex: HexId, thief: PlayerId): PlayerId[] {
  const out = new Set<PlayerId>();
  for (const v of must(topo(state).hexes[hex]).vertices) {
    const b = state.buildings[v];
    if (b && b.owner !== thief && handSize(playerOf(state, b.owner)) > 0) out.add(b.owner);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * Longest continuous road for a player: the longest trail (no edge used twice)
 * through their roads. A path can end at an opponent's building but can't pass
 * through it.
 */
export function longestRoad(state: GameState, p: PlayerId): number {
  const t = topo(state);
  const used = new Uint8Array(t.edges.length);
  let best = 0;
  const blocked = (v: VertexId) => {
    const b = state.buildings[v];
    return b !== null && b !== undefined && b.owner !== p;
  };
  const walk = (v: VertexId, len: number): void => {
    if (len > best) best = len;
    if (len > 0 && blocked(v)) return;
    for (const e of must(t.vertices[v]).edges) {
      if (used[e] || state.roads[e] !== p) continue;
      used[e] = 1;
      walk(otherEnd(t, e, v), len + 1);
      used[e] = 0;
    }
  };
  for (let v = 0; v < t.vertices.length; v++) {
    if (vertexTouchesOwnRoad(state, p, v)) walk(v, 0);
  }
  return best;
}

export function buildingPoints(state: GameState, p: PlayerId): number {
  let vp = 0;
  for (const b of state.buildings) {
    if (b?.owner === p) vp += b.kind === 'city' ? 2 : 1;
  }
  return vp;
}

/** Points everyone can see: buildings and awards. */
export function publicVictoryPoints(state: GameState, p: PlayerId): number {
  let vp = buildingPoints(state, p);
  if (state.awards.road === p) vp += AWARD_POINTS;
  if (state.awards.army === p) vp += AWARD_POINTS;
  return vp;
}

/** Public points plus hidden monument cards. */
export function victoryPoints(state: GameState, p: PlayerId): number {
  const pl = playerOf(state, p);
  return publicVictoryPoints(state, p) + pl.devCards.monument + pl.newDevCards.monument;
}
