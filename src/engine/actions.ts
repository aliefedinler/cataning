import { produce } from 'immer';
import { buildCity, buildRoad, buildSettlement } from './rules/build';
import { err, type Emit, type Handler } from './rules/common';
import { buyDevCard, playEmbargo, playPathfinders, playWarden, playWindfall } from './rules/dev';
import { cancelTrade, confirmTrade, counterTrade, maritimeTrade, offerTrade, respondTrade } from './rules/trade';
import { discard, endTurn, moveRobber, rollDice } from './rules/turn';
import { checkVictory } from './rules/victory';
import type { Action, ActionOf, ActionResult, ActionType, GameEvent, GameState, RuleError } from './types';
import { isIndex } from './util';

const HANDLERS: { [K in ActionType]: Handler<ActionOf<K>> } = {
  BUILD_SETTLEMENT: buildSettlement,
  BUILD_ROAD: buildRoad,
  BUILD_CITY: buildCity,
  BUY_DEV_CARD: buyDevCard,
  PLAY_WARDEN: playWarden,
  PLAY_PATHFINDERS: playPathfinders,
  PLAY_WINDFALL: playWindfall,
  PLAY_EMBARGO: playEmbargo,
  ROLL_DICE: rollDice,
  DISCARD: discard,
  MOVE_ROBBER: moveRobber,
  MARITIME_TRADE: maritimeTrade,
  OFFER_TRADE: offerTrade,
  RESPOND_TRADE: respondTrade,
  COUNTER_TRADE: counterTrade,
  CONFIRM_TRADE: confirmTrade,
  CANCEL_TRADE: cancelTrade,
  END_TURN: endTurn,
};

function handlerFor(action: Action): Handler<Action> {
  return HANDLERS[action.type] as Handler<Action>;
}

/**
 * Is this action legal right now? Returns null if yes, otherwise the reason.
 * Safe to call with untrusted input (e.g. a network message).
 */
export function validateAction(state: GameState, action: Action): RuleError | null {
  const a = action as unknown;
  if (typeof a !== 'object' || a === null) return err('BAD_ACTION', 'Action must be an object');
  const type = (a as { type?: unknown }).type;
  if (typeof type !== 'string' || !Object.hasOwn(HANDLERS, type)) return err('BAD_ACTION', 'Unknown action type');
  if (state.phase.kind === 'ended') return err('GAME_OVER', 'The game is over');
  if (!isIndex((a as { playerId?: unknown }).playerId, state.players.length)) {
    return err('BAD_ACTION', 'Unknown player');
  }
  return handlerFor(action).validate(state, action);
}

/**
 * The only way to change game state. Pure: returns a new state (structurally
 * shared with the old one) and the events that describe what happened, in order.
 */
export function applyAction(state: GameState, action: Action): ActionResult {
  const error = validateAction(state, action);
  if (error) return { ok: false, error };
  const events: GameEvent[] = [];
  // Copy at emit time so events never hold references into the draft.
  const emit: Emit = (e) => {
    events.push(JSON.parse(JSON.stringify(e)) as GameEvent);
  };
  const next = produce(state, (draft) => {
    const s = draft as GameState;
    handlerFor(action).apply(s, action, emit);
    s.actionCount += 1;
    checkVictory(s, emit);
  });
  return { ok: true, state: next, events };
}
