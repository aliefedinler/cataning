import { ARMY_AWARD_MIN, ROAD_AWARD_MIN } from '../constants';
import { longestRoad } from '../queries';
import type { GameState, PlayerId } from '../types';
import type { Emit } from './common';

/**
 * Shared award logic.
 * - The holder keeps the award on a tie. Another player takes it only by beating the holder.
 * - If the holder drops below the minimum or below someone else, the award goes to the
 *   single best player at or above the minimum. If several players tie for best, nobody
 *   holds it until one of them pulls ahead.
 */
function resolve(holder: PlayerId | null, scores: number[], min: number): PlayerId | null {
  if (holder !== null) {
    const mine = scores[holder] ?? 0;
    const others = scores.some((s, i) => i !== holder && s > mine);
    if (mine >= min && !others) return holder;
  }
  const max = Math.max(...scores);
  if (max < min) return null;
  const top = scores.flatMap((s, i) => (s === max ? [i] : []));
  return top.length === 1 ? (top[0] ?? null) : null;
}

export function updateRoadAward(state: GameState, emit: Emit): void {
  const scores = state.players.map((p) => longestRoad(state, p.id));
  const from = state.awards.road;
  const to = resolve(from, scores, ROAD_AWARD_MIN);
  if (to !== from) {
    state.awards.road = to;
    emit({ type: 'AWARD_CHANGED', award: 'road', from, to });
  }
}

export function updateArmyAward(state: GameState, emit: Emit): void {
  const scores = state.players.map((p) => p.playedDev.warden);
  const from = state.awards.army;
  const to = resolve(from, scores, ARMY_AWARD_MIN);
  if (to !== from) {
    state.awards.army = to;
    emit({ type: 'AWARD_CHANGED', award: 'army', from, to });
  }
}
