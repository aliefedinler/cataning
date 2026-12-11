import { ARMY_AWARD_MIN, ROAD_AWARD_MIN } from '../constants';
import { longestRoad } from '../queries';
import type { GameState, PlayerId } from '../types';
import type { Emit } from './common';

type Award = 'road' | 'army';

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

/**
 * Moves the award if it should change hands. If the holder keeps it while a player
 * has just drawn level (they were not level in `before`), says so with AWARD_KEPT,
 * so a tie that changes nothing is still visible.
 */
function update(state: GameState, emit: Emit, award: Award, scores: number[], before: number[], min: number): void {
  const from = state.awards[award];
  const to = resolve(from, scores, min);
  if (to !== from) {
    state.awards[award] = to;
    emit({ type: 'AWARD_CHANGED', award, from, to });
    return;
  }
  if (from === null) return;
  const held = scores[from] ?? 0;
  scores.forEach((s, p) => {
    if (p !== from && s === held && before[p] !== before[from]) {
      emit({ type: 'AWARD_KEPT', award, holder: from, challenger: p, count: held });
    }
  });
}

/** Each player's longest road: what the road award goes by. */
export function roadScores(state: GameState): number[] {
  return state.players.map((p) => longestRoad(state, p.id));
}

/** Wardens each player has played: what the army award goes by. */
export function armyScores(state: GameState): number[] {
  return state.players.map((p) => p.playedDev.warden);
}

/** `before`: roadScores() from just before the action changed the board. */
export function updateRoadAward(state: GameState, emit: Emit, before: number[]): void {
  update(state, emit, 'road', roadScores(state), before, ROAD_AWARD_MIN);
}

/** `before`: armyScores() from just before the Warden was played. */
export function updateArmyAward(state: GameState, emit: Emit, before: number[]): void {
  update(state, emit, 'army', armyScores(state), before, ARMY_AWARD_MIN);
}
