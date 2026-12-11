import { addBag, emptyBag, hasBag, isResource, subBag } from '../bag';
import { COSTS } from '../constants';
import { hasAnyRoadSpot, playerOf } from '../queries';
import type { ActionOf, DevCard, GameState, RuleError } from '../types';
import { must } from '../util';
import { armyScores, updateArmyAward } from './awards';
import { err, requireTurn, setPhase, type Emit, type Handler } from './common';

// ---------------------------------------------------------------------------
// Buy
// ---------------------------------------------------------------------------

export const buyDevCard: Handler<ActionOf<'BUY_DEV_CARD'>> = {
  validate(state, a) {
    const turn = requireTurn(state, a.playerId, ['main']);
    if (turn) return turn;
    if (state.devDeck.length === 0) return err('DEV_CARD_UNAVAILABLE', 'The development deck is empty');
    if (!hasBag(playerOf(state, a.playerId).resources, COSTS.devCard)) {
      return err('INSUFFICIENT_RESOURCES', 'Not enough resources');
    }
    return null;
  },
  apply(state, a, emit) {
    const p = playerOf(state, a.playerId);
    subBag(p.resources, COSTS.devCard);
    addBag(state.bank, COSTS.devCard);
    const card = must(state.devDeck.pop(), 'dev card');
    p.newDevCards[card] += 1;
    emit({ type: 'DEV_CARD_BOUGHT', playerId: a.playerId, card });
  },
};

// ---------------------------------------------------------------------------
// Play. One card per turn (monuments are never "played"), not one bought this
// turn, any time during your own turn including before the roll.
// ---------------------------------------------------------------------------

function canPlay(state: GameState, playerId: number, card: DevCard): RuleError | null {
  const turn = requireTurn(state, playerId, ['preRoll', 'main']);
  if (turn) return turn;
  if (state.devPlayedThisTurn) return err('DEV_CARD_UNAVAILABLE', 'You already played a development card this turn');
  if (playerOf(state, playerId).devCards[card] <= 0) {
    return err('DEV_CARD_UNAVAILABLE', 'You have no playable card of that kind (new cards wait a turn)');
  }
  return null;
}

function markPlayed(state: GameState, playerId: number, card: DevCard, emit: Emit): 'preRoll' | 'main' {
  const p = playerOf(state, playerId);
  p.devCards[card] -= 1;
  p.playedDev[card] += 1;
  state.devPlayedThisTurn = true;
  emit({ type: 'DEV_CARD_PLAYED', playerId, card });
  return state.phase.kind === 'preRoll' ? 'preRoll' : 'main';
}

export const playWarden: Handler<ActionOf<'PLAY_WARDEN'>> = {
  validate(state, a) {
    return canPlay(state, a.playerId, 'warden');
  },
  apply(state, a, emit) {
    const before = armyScores(state);
    const returnTo = markPlayed(state, a.playerId, 'warden', emit);
    updateArmyAward(state, emit, before);
    setPhase(state, { kind: 'moveRobber', returnTo }, emit);
  },
};

export const playPathfinders: Handler<ActionOf<'PLAY_PATHFINDERS'>> = {
  validate(state, a) {
    const base = canPlay(state, a.playerId, 'pathfinders');
    if (base) return base;
    if (!hasAnyRoadSpot(state, a.playerId)) return err('ILLEGAL_LOCATION', 'You have nowhere to build a road');
    return null;
  },
  apply(state, a, emit) {
    const returnTo = markPlayed(state, a.playerId, 'pathfinders', emit);
    const remaining = Math.min(2, playerOf(state, a.playerId).pieces.roads);
    setPhase(state, { kind: 'freeRoads', remaining, returnTo }, emit);
  },
};

export const playWindfall: Handler<ActionOf<'PLAY_WINDFALL'>> = {
  validate(state, a) {
    const base = canPlay(state, a.playerId, 'windfall');
    if (base) return base;
    const rs = a.resources as unknown;
    if (!Array.isArray(rs) || rs.length !== 2 || !rs.every(isResource)) {
      return err('BAD_ACTION', 'Pick exactly 2 resources');
    }
    const want = emptyBag();
    for (const r of a.resources) want[r] += 1;
    if (!hasBag(state.bank, want)) return err('BANK_EMPTY', 'The bank does not have those resources');
    return null;
  },
  apply(state, a, emit) {
    markPlayed(state, a.playerId, 'windfall', emit);
    const got = emptyBag();
    for (const r of a.resources) got[r] += 1;
    subBag(state.bank, got);
    addBag(playerOf(state, a.playerId).resources, got);
    emit({ type: 'WINDFALL_TAKEN', playerId: a.playerId, resources: got });
  },
};

export const playEmbargo: Handler<ActionOf<'PLAY_EMBARGO'>> = {
  validate(state, a) {
    const base = canPlay(state, a.playerId, 'embargo');
    if (base) return base;
    if (!isResource(a.resource)) return err('BAD_ACTION', 'Pick a resource');
    return null;
  },
  apply(state, a, emit) {
    markPlayed(state, a.playerId, 'embargo', emit);
    const me = playerOf(state, a.playerId);
    const taken: { from: number; amount: number }[] = [];
    for (const other of state.players) {
      if (other.id === a.playerId) continue;
      const amount = other.resources[a.resource];
      if (amount <= 0) continue;
      other.resources[a.resource] = 0;
      me.resources[a.resource] += amount;
      taken.push({ from: other.id, amount });
    }
    emit({ type: 'EMBARGO_RESOLVED', playerId: a.playerId, resource: a.resource, taken });
  },
};
