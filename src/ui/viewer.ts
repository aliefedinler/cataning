import type { Seat } from '../client';
import type { PlayerId } from '../engine';

/**
 * Whose eyes the screen should show. One human: always them. No humans:
 * spectator (null). Several humans at one device: whichever human the game is
 * waiting on; while a bot acts, keep the current viewer.
 */
export function nextHumanViewer(seats: readonly Seat[], actor: PlayerId | null, viewer: PlayerId | null, current: PlayerId): PlayerId | null {
  const humans = seats.flatMap((s, i) => (s.kind === 'human' ? [i] : []));
  if (humans.length === 0) return null;
  if (humans.length === 1) return humans[0]!;
  if (actor !== null && seats[actor]?.kind === 'human') return actor;
  if (viewer !== null && seats[viewer]?.kind === 'human') return viewer;
  return seats[current]?.kind === 'human' ? current : humans[0]!;
}
