import { applyAction } from './actions';
import { createGame, type CreateGameOptions } from './create';
import type { Action, GameEvent, GameState } from './types';

/** Rebuild a game from its options and action log. Same input, same output, everywhere. */
export function replay(options: CreateGameOptions, actions: Action[]): { state: GameState; events: GameEvent[][] } {
  let state = createGame(options);
  const events: GameEvent[][] = [];
  actions.forEach((action, i) => {
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(`Replay failed at action ${i} (${action.type}): ${result.error.message}`);
    state = result.state;
    events.push(result.events);
  });
  return { state, events };
}
