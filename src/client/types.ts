import type { BotLevel } from '../ai';
import type { Action, GameEvent, LegalMoves, PlayerId, PlayerView, RuleError } from '../engine';

/**
 * The boundary between the UI and wherever the game actually runs. Today that
 * is LocalClient (rules engine + bots in this tab). Online play (Milestone 9)
 * adds a NetworkClient with the same interface: the server owns the GameState
 * and sends each player only their PlayerView, legal moves and redacted events.
 * The UI never sees a GameState.
 */

/**
 * How a player shows up in the interface: one of the built-in icons, or a
 * small photo (a square JPEG data URL, about 128 px). Plain player color when absent.
 */
export type Avatar = { kind: 'icon'; icon: string } | { kind: 'photo'; src: string };

export interface Seat {
  kind: 'human' | 'bot';
  name: string;
  /** Bot strength; Medium when absent (saves from before Milestone 4). */
  level?: BotLevel;
  avatar?: Avatar;
}

export interface LoggedEvent {
  /** Increases by one per event over the whole game. */
  seq: number;
  event: GameEvent;
}

export interface ClientSnapshot {
  /** Bumps on every change; cheap equality check for subscribers. */
  version: number;
  view: PlayerView;
  /** The viewer's legal moves right now (empty when it is not their move). */
  legal: LegalMoves;
  /** The player the game is waiting on, or null when it has ended. */
  actor: PlayerId | null;
  /** Recent events, redacted for the viewer, oldest first. */
  events: LoggedEvent[];
}

export type DispatchResult = { ok: true } | { ok: false; error: RuleError };

export interface GameClient {
  readonly seats: readonly Seat[];
  readonly seed: string;
  version(): number;
  snapshot(viewer: PlayerId | null): ClientSnapshot;
  dispatch(action: Action): DispatchResult;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}
