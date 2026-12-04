/**
 * Public engine API. Pure TypeScript: no React, no Three.js, no DOM, no Node.
 *
 *   createGame(options)               → GameState (setup phase)
 *   applyAction(state, action)        → { ok, state, events } | { ok: false, error }
 *   validateAction(state, action)     → RuleError | null
 *   getLegalActions(state, playerId)  → { actions, templates }
 *   getPlayerView(state, playerId)    → what that player may see
 */
export * from './types';
export { applyAction, validateAction } from './actions';
export { createGame, setupOrder, type CreateGameOptions } from './create';
export { getLegalActions, hasAnyMove } from './legal';
export { getPlayerView, redactEvent, redactEvents, type PlayerView, type PublicPlayerInfo, type PrivatePlayerInfo } from './view';
export { replay } from './replay';
export { checkInvariants } from './invariants';
export * as queries from './queries';
export { getTopology, portsAtVertex, STANDARD_TOPOLOGY, type Topology } from './topology';
export * as bags from './bag';
export * as constants from './constants';
export { pips } from './constants';
export { tradeTerms } from './rules/trade';
