import { validateAction } from './actions';
import { robberVictims } from './queries';
import { RESOURCES, type Action, type ActionTemplate, type GameState, type LegalMoves, type PlayerId } from './types';
import { isIndex } from './util';

/**
 * Every move `playerId` can make right now. Finite moves are listed in full;
 * open-ended ones (discard choice, trade terms) come back as templates.
 *
 * Built by generating candidates and keeping those that pass validateAction, so
 * the list can never disagree with the rules.
 */
export function getLegalActions(state: GameState, playerId: PlayerId): LegalMoves {
  const actions: Action[] = [];
  const templates: ActionTemplate[] = [];
  const out = { actions, templates };
  if (state.phase.kind === 'ended' || !isIndex(playerId, state.players.length)) return out;

  const push = (a: Action) => {
    if (validateAction(state, a) === null) actions.push(a);
  };
  const isCurrent = playerId === state.currentPlayer;
  const phase = state.phase;

  switch (phase.kind) {
    case 'discard': {
      const count = phase.pending[playerId] ?? 0;
      if (count > 0) templates.push({ type: 'DISCARD', playerId, count });
      break;
    }
    case 'setup': {
      if (!isCurrent) break;
      if (phase.step === 'settlement') {
        for (let v = 0; v < state.buildings.length; v++) push({ type: 'BUILD_SETTLEMENT', playerId, vertexId: v });
      } else {
        for (let e = 0; e < state.roads.length; e++) push({ type: 'BUILD_ROAD', playerId, edgeId: e });
      }
      break;
    }
    case 'preRoll': {
      if (!isCurrent) break;
      push({ type: 'ROLL_DICE', playerId });
      pushDevPlays(state, playerId, push);
      break;
    }
    case 'moveRobber': {
      if (!isCurrent) break;
      for (let h = 0; h < state.board.hexes.length; h++) {
        if (h === state.robberHex) continue;
        const victims = robberVictims(state, h, playerId);
        if (victims.length === 0) push({ type: 'MOVE_ROBBER', playerId, hexId: h, victimId: null });
        for (const victimId of victims) push({ type: 'MOVE_ROBBER', playerId, hexId: h, victimId });
      }
      break;
    }
    case 'freeRoads': {
      if (!isCurrent) break;
      for (let e = 0; e < state.roads.length; e++) push({ type: 'BUILD_ROAD', playerId, edgeId: e });
      break;
    }
    case 'main': {
      const trade = state.trade;
      if (!isCurrent) {
        if (trade && trade.responses[playerId]) {
          // One accept per pair of choices; a side with a single choice needs no pick.
          for (const give of trade.get) {
            for (const get of trade.give) {
              push({
                type: 'RESPOND_TRADE',
                playerId,
                tradeId: trade.id,
                response: 'accept',
                ...(trade.get.length > 1 ? { give } : {}),
                ...(trade.give.length > 1 ? { get } : {}),
              });
            }
          }
          push({ type: 'RESPOND_TRADE', playerId, tradeId: trade.id, response: 'decline' });
          templates.push({ type: 'COUNTER_TRADE', playerId, tradeId: trade.id });
        }
        break;
      }
      for (let v = 0; v < state.buildings.length; v++) {
        push({ type: 'BUILD_SETTLEMENT', playerId, vertexId: v });
        push({ type: 'BUILD_CITY', playerId, vertexId: v });
      }
      for (let e = 0; e < state.roads.length; e++) push({ type: 'BUILD_ROAD', playerId, edgeId: e });
      push({ type: 'BUY_DEV_CARD', playerId });
      pushDevPlays(state, playerId, push);
      for (const give of RESOURCES) {
        for (const get of RESOURCES) if (give !== get) push({ type: 'MARITIME_TRADE', playerId, give, get });
      }
      templates.push({ type: 'OFFER_TRADE', playerId });
      if (trade && trade.from === playerId) {
        for (let partnerId = 0; partnerId < state.players.length; partnerId++) {
          push({ type: 'CONFIRM_TRADE', playerId, tradeId: trade.id, partnerId });
        }
        push({ type: 'CANCEL_TRADE', playerId, tradeId: trade.id });
      }
      push({ type: 'END_TURN', playerId });
      break;
    }
  }
  return out;
}

function pushDevPlays(state: GameState, playerId: PlayerId, push: (a: Action) => void): void {
  push({ type: 'PLAY_WARDEN', playerId });
  push({ type: 'PLAY_PATHFINDERS', playerId });
  for (let i = 0; i < RESOURCES.length; i++) {
    for (let j = i; j < RESOURCES.length; j++) {
      push({ type: 'PLAY_WINDFALL', playerId, resources: [RESOURCES[i]!, RESOURCES[j]!] });
    }
  }
  for (const resource of RESOURCES) push({ type: 'PLAY_EMBARGO', playerId, resource });
}

/** Convenience: is any fully specified or template move available to this player? */
export function hasAnyMove(state: GameState, playerId: PlayerId): boolean {
  const m = getLegalActions(state, playerId);
  return m.actions.length > 0 || m.templates.length > 0;
}
