import { bagTotal } from './bag';
import { ARMY_AWARD_MIN, DEV_DECK, PIECE_LIMITS, RESOURCE_SUPPLY, ROAD_AWARD_MIN } from './constants';
import { longestRoad, topo, victoryPoints } from './queries';
import { DEV_CARDS, RESOURCES, type GameState } from './types';

/**
 * Consistency checks that must hold after every action. Returns a list of
 * problems (empty = healthy). Used by tests and bot simulations; a server can
 * run it too.
 */
export function checkInvariants(state: GameState): string[] {
  const problems: string[] = [];
  const t = topo(state);
  const n = state.players.length;

  for (const r of RESOURCES) {
    let sum = state.bank[r];
    for (const p of state.players) {
      if (!Number.isInteger(p.resources[r]) || p.resources[r] < 0) problems.push(`player ${p.id} has bad ${r} count`);
      sum += p.resources[r];
    }
    if (state.bank[r] < 0) problems.push(`bank ${r} negative`);
    if (sum !== RESOURCE_SUPPLY) problems.push(`${r} total is ${sum}, expected ${RESOURCE_SUPPLY}`);
  }

  for (const card of DEV_CARDS) {
    let sum = state.devDeck.filter((c) => c === card).length;
    for (const p of state.players) sum += p.devCards[card] + p.newDevCards[card] + p.playedDev[card];
    if (sum !== DEV_DECK[card]) problems.push(`${card} cards total ${sum}, expected ${DEV_DECK[card]}`);
  }

  for (const p of state.players) {
    let roads = 0;
    let settlements = 0;
    let cities = 0;
    for (const o of state.roads) if (o === p.id) roads++;
    for (const b of state.buildings) {
      if (b?.owner === p.id) {
        if (b.kind === 'city') cities++;
        else settlements++;
      }
    }
    if (roads + p.pieces.roads !== PIECE_LIMITS.roads) problems.push(`player ${p.id} road pieces mismatch`);
    if (settlements + p.pieces.settlements !== PIECE_LIMITS.settlements) {
      problems.push(`player ${p.id} settlement pieces mismatch`);
    }
    if (cities + p.pieces.cities !== PIECE_LIMITS.cities) problems.push(`player ${p.id} city pieces mismatch`);
    if (p.pieces.roads < 0 || p.pieces.settlements < 0 || p.pieces.cities < 0) {
      problems.push(`player ${p.id} negative pieces`);
    }
  }

  // Distance rule.
  state.buildings.forEach((b, v) => {
    if (!b) return;
    for (const nb of t.vertices[v]!.neighbors) {
      if (state.buildings[nb]) problems.push(`buildings on neighboring vertices ${v} and ${nb}`);
    }
  });

  if (state.robberHex < 0 || state.robberHex >= state.board.hexes.length) problems.push('robber off board');

  const road = state.awards.road;
  if (road !== null) {
    const len = longestRoad(state, road);
    if (len < ROAD_AWARD_MIN) problems.push(`road award holder ${road} has only ${len}`);
    for (const p of state.players) {
      if (p.id !== road && longestRoad(state, p.id) > len) problems.push(`player ${p.id} beats road award holder`);
    }
  }
  const army = state.awards.army;
  if (army !== null) {
    const k = state.players[army]!.playedDev.warden;
    if (k < ARMY_AWARD_MIN) problems.push(`army award holder ${army} has only ${k}`);
    for (const p of state.players) {
      if (p.id !== army && p.playedDev.warden > k) problems.push(`player ${p.id} beats army award holder`);
    }
  }

  const ph = state.phase;
  if (ph.kind === 'discard') {
    if (ph.pending.length !== n) problems.push('discard pending has wrong length');
    if (ph.pending.every((x) => x === 0)) problems.push('discard phase with nothing pending');
  }
  if (ph.kind !== 'ended' && ph.kind !== 'setup') {
    if (victoryPoints(state, state.currentPlayer) >= state.config.victoryPoints) {
      problems.push('current player has enough points but the game is not over');
    }
  }
  if (ph.kind === 'ended' && victoryPoints(state, ph.winner) < state.config.victoryPoints) {
    problems.push('winner does not have enough points');
  }
  if (state.trade) {
    const sides = [state.trade.give, state.trade.get];
    if (sides.some((side) => side.length === 0 || side.some((b) => bagTotal(b) === 0))) problems.push('empty trade offer');
  }

  return problems;
}
