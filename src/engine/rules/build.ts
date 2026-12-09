import { addBag, hasBag, subBag } from '../bag';
import { COSTS, TERRAIN_RESOURCE } from '../constants';
import { canPlaceRoad, canPlaceSettlement, hasAnyRoadSpot, playerOf, topo, vertexOpen } from '../queries';
import type { ActionOf, GameState, ProductionGain } from '../types';
import { isIndex, must } from '../util';
import { roadScores, updateRoadAward } from './awards';
import { err, requireTurn, setPhase, type Emit, type Handler } from './common';

// ---------------------------------------------------------------------------
// Settlement (setup and main game)
// ---------------------------------------------------------------------------

export const buildSettlement: Handler<ActionOf<'BUILD_SETTLEMENT'>> = {
  validate(state, a) {
    const turn = requireTurn(state, a.playerId, ['setup', 'main']);
    if (turn) return turn;
    if (!isIndex(a.vertexId, state.buildings.length)) return err('BAD_ACTION', 'Unknown vertex');
    const p = playerOf(state, a.playerId);
    if (state.phase.kind === 'setup') {
      if (state.phase.step !== 'settlement') return err('WRONG_PHASE', 'Place your road first');
      if (!vertexOpen(state, a.vertexId)) return err('ILLEGAL_LOCATION', 'Too close to another building');
      return null;
    }
    if (p.pieces.settlements <= 0) return err('NO_PIECES_LEFT', 'No settlements left');
    if (!hasBag(p.resources, COSTS.settlement)) return err('INSUFFICIENT_RESOURCES', 'Not enough resources');
    if (!canPlaceSettlement(state, a.playerId, a.vertexId)) {
      return err('ILLEGAL_LOCATION', 'Must be on an open spot reached by your road');
    }
    return null;
  },
  apply(state, a, emit) {
    const p = playerOf(state, a.playerId);
    const setup = state.phase.kind === 'setup' ? state.phase : null;
    const before = setup ? null : roadScores(state);
    if (!setup) {
      subBag(p.resources, COSTS.settlement);
      addBag(state.bank, COSTS.settlement);
    }
    state.buildings[a.vertexId] = { owner: a.playerId, kind: 'settlement' };
    p.pieces.settlements -= 1;
    emit({ type: 'SETTLEMENT_BUILT', playerId: a.playerId, vertexId: a.vertexId, free: setup !== null });

    if (setup) {
      // The second settlement of setup collects one card per adjacent land hex.
      if (setup.index >= state.players.length) grantStartingResources(state, a.playerId, a.vertexId, emit);
      setup.step = 'road';
      setup.lastVertex = a.vertexId;
    } else {
      // A new settlement can cut an opponent's road.
      updateRoadAward(state, emit, must(before));
    }
  },
};

function grantStartingResources(state: GameState, playerId: number, vertexId: number, emit: Emit): void {
  const t = topo(state);
  const gains: ProductionGain[] = [];
  const p = playerOf(state, playerId);
  for (const h of must(t.vertices[vertexId]).hexes) {
    const res = TERRAIN_RESOURCE[must(state.board.hexes[h]).terrain];
    if (!res || state.bank[res] <= 0) continue;
    state.bank[res] -= 1;
    p.resources[res] += 1;
    gains.push({ playerId, hexId: h, resource: res, amount: 1 });
  }
  emit({ type: 'STARTING_RESOURCES', playerId, gains });
}

// ---------------------------------------------------------------------------
// Road (setup, free roads from Pathfinders, main game)
// ---------------------------------------------------------------------------

export const buildRoad: Handler<ActionOf<'BUILD_ROAD'>> = {
  validate(state, a) {
    const turn = requireTurn(state, a.playerId, ['setup', 'main', 'freeRoads']);
    if (turn) return turn;
    if (!isIndex(a.edgeId, state.roads.length)) return err('BAD_ACTION', 'Unknown edge');
    if (state.roads[a.edgeId] !== null) return err('ILLEGAL_LOCATION', 'There is already a road here');
    const p = playerOf(state, a.playerId);
    if (p.pieces.roads <= 0) return err('NO_PIECES_LEFT', 'No roads left');

    if (state.phase.kind === 'setup') {
      if (state.phase.step !== 'road') return err('WRONG_PHASE', 'Place your settlement first');
      const ends = must(topo(state).edges[a.edgeId]).vertices;
      if (!ends.includes(must(state.phase.lastVertex))) {
        return err('ILLEGAL_LOCATION', 'Setup road must touch the settlement you just placed');
      }
      return null;
    }
    if (state.phase.kind === 'main' && !hasBag(p.resources, COSTS.road)) {
      return err('INSUFFICIENT_RESOURCES', 'Not enough resources');
    }
    if (!canPlaceRoad(state, a.playerId, a.edgeId)) {
      return err('ILLEGAL_LOCATION', 'Road must connect to your road or building');
    }
    return null;
  },
  apply(state, a, emit) {
    const p = playerOf(state, a.playerId);
    const phase = state.phase;
    const free = phase.kind !== 'main';
    const before = roadScores(state);
    if (!free) {
      subBag(p.resources, COSTS.road);
      addBag(state.bank, COSTS.road);
    }
    state.roads[a.edgeId] = a.playerId;
    p.pieces.roads -= 1;
    emit({ type: 'ROAD_BUILT', playerId: a.playerId, edgeId: a.edgeId, free });
    updateRoadAward(state, emit, before);

    if (phase.kind === 'setup') {
      phase.index += 1;
      if (phase.index >= phase.order.length) {
        const first = must(phase.order[0]);
        state.currentPlayer = first;
        state.turn = 1;
        emit({ type: 'SETUP_COMPLETE' });
        setPhase(state, { kind: 'preRoll' }, emit);
        emit({ type: 'TURN_STARTED', playerId: first, turn: 1 });
      } else {
        state.currentPlayer = must(phase.order[phase.index]);
        phase.step = 'settlement';
        phase.lastVertex = null;
      }
    } else if (phase.kind === 'freeRoads') {
      phase.remaining -= 1;
      if (phase.remaining <= 0 || !hasAnyRoadSpot(state, a.playerId)) {
        setPhase(state, { kind: phase.returnTo }, emit);
      }
    }
  },
};

// ---------------------------------------------------------------------------
// City
// ---------------------------------------------------------------------------

export const buildCity: Handler<ActionOf<'BUILD_CITY'>> = {
  validate(state, a) {
    const turn = requireTurn(state, a.playerId, ['main']);
    if (turn) return turn;
    if (!isIndex(a.vertexId, state.buildings.length)) return err('BAD_ACTION', 'Unknown vertex');
    const p = playerOf(state, a.playerId);
    const b = state.buildings[a.vertexId];
    if (!b || b.owner !== a.playerId || b.kind !== 'settlement') {
      return err('ILLEGAL_LOCATION', 'A city must replace one of your settlements');
    }
    if (p.pieces.cities <= 0) return err('NO_PIECES_LEFT', 'No cities left');
    if (!hasBag(p.resources, COSTS.city)) return err('INSUFFICIENT_RESOURCES', 'Not enough resources');
    return null;
  },
  apply(state, a, emit) {
    const p = playerOf(state, a.playerId);
    subBag(p.resources, COSTS.city);
    addBag(state.bank, COSTS.city);
    state.buildings[a.vertexId] = { owner: a.playerId, kind: 'city' };
    p.pieces.cities -= 1;
    p.pieces.settlements += 1;
    emit({ type: 'CITY_BUILT', playerId: a.playerId, vertexId: a.vertexId });
  },
};
