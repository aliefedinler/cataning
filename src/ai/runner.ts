import { applyAction, type Action, type GameEvent, type GameState, type PlayerId } from '../engine';
import type { Bot } from './basic-bot';

/** Who should be asked to act next: discarders first, then trade responders, then the current player. */
export function nextActor(state: GameState): PlayerId | null {
  const ph = state.phase;
  if (ph.kind === 'ended') return null;
  if (ph.kind === 'discard') {
    const i = ph.pending.findIndex((n) => n > 0);
    return i >= 0 ? i : null;
  }
  const trade = state.trade;
  if (ph.kind === 'main' && trade) {
    const i = trade.responses.findIndex((r) => r?.status === 'pending');
    if (i >= 0) return i;
  }
  return state.currentPlayer;
}

export interface RunOptions {
  maxActions?: number;
  onStep?: (state: GameState, action: Action, events: GameEvent[]) => void;
}

export interface RunResult {
  state: GameState;
  actions: Action[];
  finished: boolean;
}

/** Play a game to the end (or maxActions) with one bot per seat. Throws on a stuck bot or illegal move. */
export function runGame(start: GameState, bots: Bot[], options: RunOptions = {}): RunResult {
  const max = options.maxActions ?? 20_000;
  let state = start;
  const actions: Action[] = [];
  while (state.phase.kind !== 'ended' && actions.length < max) {
    const actor = nextActor(state);
    if (actor === null) throw new Error('No player can act');
    const bot = bots[actor];
    if (!bot) throw new Error(`No bot for player ${actor}`);
    const action = bot.act(state);
    if (!action) throw new Error(`Bot ${actor} has no move in phase ${state.phase.kind}`);
    const result = applyAction(state, action);
    if (!result.ok) {
      throw new Error(`Bot ${actor} made an illegal move ${JSON.stringify(action)}: ${result.error.message}`);
    }
    state = result.state;
    actions.push(action);
    options.onStep?.(state, action, result.events);
  }
  return { state, actions, finished: state.phase.kind === 'ended' };
}
