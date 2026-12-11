import { constants, type PlayerId, type PlayerView } from '../engine';

/** One part of a player's victory points, as the viewer may see it. */
export interface PointTerm {
  kind: 'settlements' | 'cities' | 'road' | 'army' | 'monuments' | 'hidden';
  /** Pieces or cards behind the term (1 for an award). For 'hidden': the opponent's unplayed cards. */
  count: number;
  /** Points it adds, or null when the viewer cannot know (an opponent's hidden cards). */
  points: number | null;
}

/**
 * How a player's total is made up: buildings, awards and, on the viewer's own card,
 * their Monument cards. An opponent with unplayed cards gets a 'hidden' term, since any
 * of those may be a Monument. The known points always add up to the total shown.
 */
export function pointTerms(view: PlayerView, p: PlayerId): PointTerm[] {
  const terms: PointTerm[] = [];
  let settlements = 0;
  let cities = 0;
  for (const b of view.buildings) {
    if (b?.owner !== p) continue;
    if (b.kind === 'city') cities++;
    else settlements++;
  }
  if (settlements) terms.push({ kind: 'settlements', count: settlements, points: settlements });
  if (cities) terms.push({ kind: 'cities', count: cities, points: cities * 2 });
  if (view.awards.road === p) terms.push({ kind: 'road', count: 1, points: constants.AWARD_POINTS });
  if (view.awards.army === p) terms.push({ kind: 'army', count: 1, points: constants.AWARD_POINTS });
  if (p === view.viewer && view.me) {
    const monuments = view.me.devCards.monument + view.me.newDevCards.monument;
    if (monuments) terms.push({ kind: 'monuments', count: monuments, points: monuments });
  } else {
    const unplayed = view.players[p]?.devCardCount ?? 0;
    if (unplayed) terms.push({ kind: 'hidden', count: unplayed, points: null });
  }
  return terms;
}

/**
 * The road length a player needs to take the Grand Route. A tie never takes it:
 * with a holder you need one more than they have; with nobody holding it you need
 * the minimum, or one more than the players who are tied for longest.
 */
export function roadTarget(view: PlayerView): number {
  const holder = view.awards.road;
  if (holder !== null) return (view.players[holder]?.longestRoad ?? 0) + 1;
  const best = Math.max(0, ...view.players.map((q) => q.longestRoad));
  return best >= constants.ROAD_AWARD_MIN ? best + 1 : constants.ROAD_AWARD_MIN;
}
