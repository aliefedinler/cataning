import { addBag, bagTotal, hasBag, parseBag, subBag } from '../bag';
import { DISCARD_LIMIT, TERRAIN_RESOURCE } from '../constants';
import { handSize, playerOf, robberVictims, topo } from '../queries';
import { randInt, rollDie } from '../rng';
import { DEV_CARDS, RESOURCES, type ActionOf, type GameState, type PlayerId, type ProductionGain, type Resource } from '../types';
import { isIndex, must } from '../util';
import { err, requireTurn, setPhase, type Emit, type Handler } from './common';

// ---------------------------------------------------------------------------
// Roll and produce
// ---------------------------------------------------------------------------

export const rollDice: Handler<ActionOf<'ROLL_DICE'>> = {
  validate(state, a) {
    return requireTurn(state, a.playerId, ['preRoll']);
  },
  apply(state, a, emit) {
    const dice: [number, number] = [rollDie(state), rollDie(state)];
    const total = dice[0] + dice[1];
    state.dice = dice;
    emit({ type: 'DICE_ROLLED', playerId: a.playerId, dice, total });

    if (total !== 7) {
      produce(state, total, emit);
      setPhase(state, { kind: 'main' }, emit);
      return;
    }
    const pending = state.players.map((p) => {
      const n = handSize(p);
      return n > DISCARD_LIMIT ? Math.floor(n / 2) : 0;
    });
    if (pending.some((n) => n > 0)) {
      emit({
        type: 'DISCARD_REQUIRED',
        amounts: pending.flatMap((count, playerId) => (count > 0 ? [{ playerId, count }] : [])),
      });
      setPhase(state, { kind: 'discard', pending }, emit);
    } else {
      setPhase(state, { kind: 'moveRobber', returnTo: 'main' }, emit);
    }
  },
};

/**
 * Hand out resources for a roll. Bank shortage rule: if the bank can't pay everyone
 * who is owed a resource, nobody gets that resource, unless only one player is owed
 * it, in which case that player gets whatever is left.
 */
export function produce(state: GameState, total: number, emit: Emit): void {
  const t = topo(state);
  const owed = new Map<Resource, ProductionGain[]>();
  state.board.hexes.forEach((hex, hexId) => {
    if (hex.number !== total) return;
    if (hexId === state.robberHex) {
      emit({ type: 'PRODUCTION_BLOCKED', hexId });
      return;
    }
    const resource = TERRAIN_RESOURCE[hex.terrain];
    if (!resource) return;
    for (const v of must(t.hexes[hexId]).vertices) {
      const b = state.buildings[v];
      if (!b) continue;
      const list = owed.get(resource) ?? [];
      list.push({ playerId: b.owner, hexId, resource, amount: b.kind === 'city' ? 2 : 1 });
      owed.set(resource, list);
    }
  });

  const gains: ProductionGain[] = [];
  for (const resource of RESOURCES) {
    const list = owed.get(resource);
    if (!list) continue;
    const need = list.reduce((s, g) => s + g.amount, 0);
    const owners = new Set(list.map((g) => g.playerId));
    if (need <= state.bank[resource]) {
      gains.push(...list);
    } else if (owners.size === 1) {
      let left = state.bank[resource];
      for (const g of list) {
        const amount = Math.min(g.amount, left);
        left -= amount;
        if (amount > 0) gains.push({ ...g, amount });
      }
      emit({ type: 'BANK_SHORTAGE', resource });
    } else {
      emit({ type: 'BANK_SHORTAGE', resource });
    }
  }
  for (const g of gains) {
    state.bank[g.resource] -= g.amount;
    playerOf(state, g.playerId).resources[g.resource] += g.amount;
  }
  emit({ type: 'RESOURCES_PRODUCED', total, gains });
}

// ---------------------------------------------------------------------------
// Discard on a 7
// ---------------------------------------------------------------------------

export const discard: Handler<ActionOf<'DISCARD'>> = {
  validate(state, a) {
    if (state.phase.kind !== 'discard') return err('WRONG_PHASE', 'No discard pending');
    const owed = state.phase.pending[a.playerId] ?? 0;
    if (owed <= 0) return err('WRONG_PHASE', 'You have nothing to discard');
    const cards = parseBag(a.resources);
    if (!cards) return err('BAD_ACTION', 'Bad resource list');
    if (bagTotal(cards) !== owed) return err('BAD_ACTION', `You must discard exactly ${owed} cards`);
    if (!hasBag(playerOf(state, a.playerId).resources, cards)) {
      return err('INSUFFICIENT_RESOURCES', "You don't have those cards");
    }
    return null;
  },
  apply(state, a, emit) {
    const phase = state.phase;
    if (phase.kind !== 'discard') return;
    const cards = must(parseBag(a.resources));
    subBag(playerOf(state, a.playerId).resources, cards);
    addBag(state.bank, cards);
    phase.pending[a.playerId] = 0;
    emit({ type: 'DISCARDED', playerId: a.playerId, resources: cards });
    if (phase.pending.every((n) => n === 0)) {
      setPhase(state, { kind: 'moveRobber', returnTo: 'main' }, emit);
    }
  },
};

// ---------------------------------------------------------------------------
// Robber
// ---------------------------------------------------------------------------

export const moveRobber: Handler<ActionOf<'MOVE_ROBBER'>> = {
  validate(state, a) {
    const turn = requireTurn(state, a.playerId, ['moveRobber']);
    if (turn) return turn;
    if (!isIndex(a.hexId, state.board.hexes.length)) return err('BAD_ACTION', 'Unknown hex');
    if (a.hexId === state.robberHex) return err('ILLEGAL_LOCATION', 'The robber must move to a different hex');
    const victims = robberVictims(state, a.hexId, a.playerId);
    if (victims.length === 0) {
      if (a.victimId !== null) return err('BAD_ACTION', 'Nobody to steal from there');
    } else if (a.victimId === null || !victims.includes(a.victimId)) {
      return err('BAD_ACTION', `Choose a player to steal from: ${victims.join(', ')}`);
    }
    return null;
  },
  apply(state, a, emit) {
    const from = state.robberHex;
    state.robberHex = a.hexId;
    emit({ type: 'ROBBER_MOVED', playerId: a.playerId, from, to: a.hexId });
    if (a.victimId !== null) steal(state, a.playerId, a.victimId, emit);
    const phase = state.phase;
    if (phase.kind === 'moveRobber') setPhase(state, { kind: phase.returnTo }, emit);
  },
};

function steal(state: GameState, thiefId: PlayerId, victimId: PlayerId, emit: Emit): void {
  const victim = playerOf(state, victimId);
  const total = handSize(victim);
  if (total === 0) return;
  let pick = randInt(state, total);
  for (const r of RESOURCES) {
    if (pick < victim.resources[r]) {
      victim.resources[r] -= 1;
      playerOf(state, thiefId).resources[r] += 1;
      emit({ type: 'RESOURCE_STOLEN', thiefId, victimId, resource: r });
      return;
    }
    pick -= victim.resources[r];
  }
}

// ---------------------------------------------------------------------------
// End turn
// ---------------------------------------------------------------------------

export const endTurn: Handler<ActionOf<'END_TURN'>> = {
  validate(state, a) {
    return requireTurn(state, a.playerId, ['main']);
  },
  apply(state, a, emit) {
    const p = playerOf(state, a.playerId);
    for (const card of DEV_CARDS) {
      p.devCards[card] += p.newDevCards[card];
      p.newDevCards[card] = 0;
    }
    if (state.trade) {
      emit({ type: 'TRADE_CANCELLED', tradeId: state.trade.id });
      state.trade = null;
    }
    state.devPlayedThisTurn = false;
    state.dice = null;
    state.currentPlayer = (a.playerId + 1) % state.players.length;
    state.turn += 1;
    setPhase(state, { kind: 'preRoll' }, emit);
    emit({ type: 'TURN_STARTED', playerId: state.currentPlayer, turn: state.turn });
  },
};

