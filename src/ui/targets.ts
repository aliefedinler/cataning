import type { Action, LegalMoves, PlayerId, PlayerView } from '../engine';
import type { Pick, TargetSet } from '../render';
import type { BuildMode } from './store';

/**
 * Which spots to light up on the board, worked out from the viewer's legal
 * moves. Setup placements, robber moves and free roads show on their own;
 * normal building shows only after the player picks Road/Settlement/City.
 */
export function targetsFor(view: PlayerView, legal: LegalMoves, mode: BuildMode | null, viewer: PlayerId | null): TargetSet | null {
  if (viewer === null) return null;
  const a = legal.actions;
  const ph = view.phase.kind;
  const base = { player: viewer, vertices: [] as number[], edges: [] as number[], hexes: [] as number[] };
  let set: TargetSet | null = null;
  if (ph === 'setup' || ph === 'freeRoads' || (ph === 'main' && mode)) {
    const want = ph === 'main' ? mode : null;
    const settlements = a.flatMap((x) => (x.type === 'BUILD_SETTLEMENT' ? [x.vertexId] : []));
    const cities = a.flatMap((x) => (x.type === 'BUILD_CITY' ? [x.vertexId] : []));
    const roads = a.flatMap((x) => (x.type === 'BUILD_ROAD' ? [x.edgeId] : []));
    if ((want === null || want === 'settlement') && settlements.length) set = { ...base, piece: 'settlement', vertices: settlements };
    else if ((want === null || want === 'road') && roads.length) set = { ...base, piece: 'road', edges: roads };
    else if (want === 'city' && cities.length) set = { ...base, piece: 'city', vertices: cities };
  } else if (ph === 'moveRobber') {
    const hexes = [...new Set(a.flatMap((x) => (x.type === 'MOVE_ROBBER' ? [x.hexId] : [])))];
    if (hexes.length) set = { ...base, piece: 'robber', hexes };
  }
  return set;
}

export type PickResult = { action: Action } | { choose: Action[] } | null;

/** The move a click on the board stands for, or the choices if there is more than one (robber victims). */
export function actionForPick(pick: Pick, targets: TargetSet, legal: LegalMoves): PickResult {
  const a = legal.actions;
  let found: Action[] = [];
  if (pick.kind === 'vertex') {
    const type = targets.piece === 'city' ? 'BUILD_CITY' : 'BUILD_SETTLEMENT';
    found = a.filter((x) => x.type === type && x.vertexId === pick.id);
  } else if (pick.kind === 'edge') {
    found = a.filter((x) => x.type === 'BUILD_ROAD' && x.edgeId === pick.id);
  } else {
    found = a.filter((x) => x.type === 'MOVE_ROBBER' && x.hexId === pick.id);
  }
  if (found.length === 0) return null;
  if (found.length === 1) return { action: found[0]! };
  return { choose: found };
}
