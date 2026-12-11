import {
  bags,
  constants,
  getLegalActions,
  getPlayerView,
  pips,
  portsAtVertex,
  queries,
  RESOURCES,
  type Action,
  type BagInput,
  type EdgeId,
  type GameState,
  type PlayerId,
  type PlayerView,
  type Resource,
  type ResourceBag,
  type VertexId,
} from '../engine';
import { randInt, seedToState, type RngHolder } from '../engine/rng';

/**
 * Bots at three levels, sharing one decision loop.
 *
 * - **Easy**: noisy spot choice, never proposes trades, moves the robber at
 *   random (never onto itself), and sometimes skips a road it could build.
 * - **Medium**: the greedy builder with light planning that M1-M3 shipped.
 * - **Hard**: values spots by resource mix, scarcity and ports; picks between
 *   city and settlement by which is closer; races for the largest army; trades
 *   with the bank toward anything it can build now; robs and refuses trades
 *   with whoever is leading.
 *
 * Fairness: decisions read only the bot's PlayerView (own hand, public counts).
 * The full state is used only to ask the engine which moves are legal.
 * Determinism: all randomness comes from the bot's own seeded RNG.
 */
export interface Bot {
  readonly playerId: PlayerId;
  /** Next action for this player, or null if it has nothing to do right now. */
  act(state: GameState): Action | null;
}

type Goal = 'city' | 'settlement' | 'devCard' | 'road';

export const BOT_LEVELS = ['easy', 'medium', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

/** The Milestone 1 bot, now the Medium level. */
export function createBasicBot(playerId: PlayerId, seed: string | number): Bot {
  return createBot(playerId, seed, 'medium');
}

export function createBot(playerId: PlayerId, seed: string | number, level: BotLevel = 'medium'): Bot {
  // Medium keeps the M1 seed string, so existing seeded games replay the same.
  const rng: RngHolder = { rng: seedToState(level === 'medium' ? `bot:${playerId}:${seed}` : `bot:${level}:${playerId}:${seed}`) };
  const easy = level === 'easy';
  const hard = level === 'hard';
  const chance = (n: number) => randInt(rng, 1000) < n * 1000;
  /** Turn number of the last player-trade offer this bot made. */
  let lastOfferTurn = -1;
  /** Hard: offers made this turn (it may try again with better terms). */
  let offersThisTurn = 0;

  const pick = <T>(items: T[]): T | undefined => (items.length ? items[randInt(rng, items.length)] : undefined);

  /** Highest-scoring item; random among ties. */
  function best<T>(items: T[], score: (x: T) => number): T | undefined {
    let top: T[] = [];
    let topScore = -Infinity;
    for (const x of items) {
      const s = score(x);
      if (s > topScore) {
        topScore = s;
        top = [x];
      } else if (s === topScore) top.push(x);
    }
    return pick(top);
  }

  return {
    playerId,
    act(state) {
      const me = playerId;
      const legal = getLegalActions(state, me);
      if (legal.actions.length === 0 && legal.templates.length === 0) return null;
      const view = getPlayerView(state, me);
      const hand = view.me!.resources;
      const spot = (v: VertexId) =>
        hard ? vertexScoreHard(state, view, v) : vertexScore(state, view, v) + (easy ? randInt(rng, 1000) / 200 : 0);
      const goalNow = () => (hard ? goalForHard(state, view) : goalFor(state, view));
      const of = <T extends Action['type']>(type: T) =>
        legal.actions.filter((a): a is Extract<Action, { type: T }> => a.type === type);

      // --- Discard -----------------------------------------------------------
      const disc = legal.templates.find((t) => t.type === 'DISCARD');
      if (disc && disc.type === 'DISCARD') {
        return { type: 'DISCARD', playerId: me, resources: chooseDiscard(hand, disc.count, goalNow()) };
      }

      const phase = state.phase.kind;

      // --- Setup -------------------------------------------------------------
      if (phase === 'setup') {
        const s = best(of('BUILD_SETTLEMENT'), (a) => spot(a.vertexId));
        if (s) return s;
        return best(of('BUILD_ROAD'), (a) => roadScore(state, view, a.edgeId)) ?? null;
      }

      // --- Answer an open trade offer ---------------------------------------
      if (state.currentPlayer !== me) {
        const offer = state.trade;
        if (!offer) return null;
        const need = missingFor(goalNow(), hand);
        // Hard never feeds the leader.
        const from = view.players[offer.from]!.publicVictoryPoints;
        const leader = Math.max(...view.players.map((p) => p.publicVictoryPoints));
        if (hard && (from >= 8 || (from === leader && from >= view.players[me]!.publicVictoryPoints + 3))) {
          return of('RESPOND_TRADE').find((a) => a.response === 'decline') ?? null;
        }
        // Offers may list choices on either side: weigh every pair it could pick.
        const accept = best(
          of('RESPOND_TRADE').filter((a) => {
            if (a.response !== 'accept') return false;
            const get = a.get ?? offer.give[0]!;
            const give = a.give ?? offer.get[0]!;
            const helps = RESOURCES.some((r) => (get[r] ?? 0) > 0 && need[r] > 0);
            const affordable = RESOURCES.every((r) => !give[r] || hand[r] - give[r]! >= need[r]);
            return helps && affordable;
          }),
          (a) => {
            const get = a.get ?? offer.give[0]!;
            const give = a.give ?? offer.get[0]!;
            // Most of what it needs for the fewest spare cards.
            return RESOURCES.reduce((s, r) => s + Math.min(get[r] ?? 0, need[r]) * 10 - (give[r] ?? 0), 0);
          },
        );
        if (accept) return accept;
        return of('RESPOND_TRADE').find((a) => a.response === 'decline') ?? null;
      }

      // --- Robber ------------------------------------------------------------
      if (phase === 'moveRobber') {
        if (easy) {
          const harmless = of('MOVE_ROBBER').filter((a) => robberScore(state, view, a.hexId, a.victimId) >= 0);
          return pick(harmless.length ? harmless : of('MOVE_ROBBER')) ?? null;
        }
        return best(of('MOVE_ROBBER'), (a) => (hard ? robberScoreHard : robberScore)(state, view, a.hexId, a.victimId)) ?? null;
      }

      // --- Free roads ----------------------------------------------------------
      if (phase === 'freeRoads') {
        return best(of('BUILD_ROAD'), (a) => roadScore(state, view, a.edgeId)) ?? null;
      }

      // --- Before the roll -----------------------------------------------------
      if (phase === 'preRoll') {
        const warden = of('PLAY_WARDEN')[0];
        if (warden && (robberHurtsMe(state, me) || (hard && armyRace(view, me)))) return warden;
        return of('ROLL_DICE')[0] ?? null;
      }

      // --- Main phase --------------------------------------------------------
      const offer = state.trade;
      if (offer && offer.from === me) {
        const confirm = pick(of('CONFIRM_TRADE'));
        if (confirm) return confirm;
        const cancel = of('CANCEL_TRADE')[0];
        if (cancel) return cancel;
      }

      const city = best(of('BUILD_CITY'), (a) => spot(a.vertexId));
      if (city) return city;
      const settlement = best(of('BUILD_SETTLEMENT'), (a) => spot(a.vertexId));
      if (settlement) return settlement;

      const goal = goalNow();

      // Dev cards.
      const windfall = best(of('PLAY_WINDFALL'), (a) => windfallScore(goal, hand, a.resources));
      if (windfall && windfallScore(goal, hand, windfall.resources) > 0) return windfall;
      const embargo = best(of('PLAY_EMBARGO'), (a) => missingFor(goal, hand)[a.resource] * 10 + randInt(rng, 3));
      if (embargo && randInt(rng, 2) === 0) return embargo;
      const pathfinders = of('PLAY_PATHFINDERS')[0];
      if (pathfinders && hasUsefulRoad(state, view)) return pathfinders;
      const warden = of('PLAY_WARDEN')[0];
      if (warden && (robberHurtsMe(state, me) || (hard ? armyRace(view, me) : randInt(rng, 3) === 0))) return warden;

      // Roads when there's nowhere to build a settlement yet.
      const roads = of('BUILD_ROAD');
      if (roads.length && (goal === 'road' || !hasSettlementSpot(state, me)) && !(easy && chance(0.4))) {
        const road = best(roads, (a) => roadScore(state, view, a.edgeId));
        if (road) return road;
      }

      const dev = of('BUY_DEV_CARD')[0];
      if (dev && (goal === 'devCard' || (hard ? handSize(hand) > 7 || cardsSpareFor(goal, hand) : randInt(rng, 3) === 0))) return dev;

      // Bank/port trade toward the goal (Hard: toward anything it could then build).
      const goals: Goal[] = hard ? [goal, ...(['city', 'settlement', 'devCard'] as Goal[]).filter((g) => g !== goal)] : [goal];
      for (const g of goals) {
        if (g !== goal && !buildableAfterOneTrade(g, hand, state, me)) continue;
        const maritime = (easy && chance(0.5)) ? null : chooseMaritime(state, me, g, hand, of('MARITIME_TRADE'));
        if (maritime) return maritime;
      }

      // Player offers: one 1:1 per turn; Hard follows a refusal with 2-for-1.
      const canOffer = legal.templates.some((t) => t.type === 'OFFER_TRADE');
      if (lastOfferTurn !== state.turn) offersThisTurn = 0;
      if (!easy && canOffer && (lastOfferTurn !== state.turn || (hard && offersThisTurn < 2))) {
        const terms = chooseOffer(goal, hand, hard && offersThisTurn > 0 ? 2 : 1);
        if (terms) {
          lastOfferTurn = state.turn;
          offersThisTurn++;
          return { type: 'OFFER_TRADE', playerId: me, give: terms.give, get: terms.get };
        }
      }

      if (hard) {
        // Spare road cards beyond the goal: extend toward spots and the longest road.
        const cost = bags.bag(GOAL_COST[goal]);
        if (roads.length && goal !== 'road' && hand.timber > cost.timber && hand.clay > cost.clay) {
          const road = best(roads, (a) => roadScore(state, view, a.edgeId));
          if (road) return road;
        }
        // Don't sit on more than seven cards for a 7 to halve.
        if (handSize(hand) > 7) {
          if (dev) return dev;
          for (const g of ['city', 'settlement', 'devCard', 'road'] as Goal[]) {
            const m = chooseMaritime(state, me, g, hand, of('MARITIME_TRADE'));
            if (m) return m;
          }
        }
      }

      return of('END_TURN')[0] ?? null;
    },
  };
}

// ---------------------------------------------------------------------------
// Scoring helpers (pure functions of public info + own hand)
// ---------------------------------------------------------------------------

const GOAL_COST: Record<Goal, BagInput> = {
  city: constants.COSTS.city,
  settlement: constants.COSTS.settlement,
  devCard: constants.COSTS.devCard,
  road: constants.COSTS.road,
};

function hasSettlementSpot(state: GameState, me: PlayerId): boolean {
  for (let v = 0; v < state.buildings.length; v++) if (queries.canPlaceSettlement(state, me, v)) return true;
  return false;
}

function goalFor(state: GameState, view: PlayerView): Goal {
  const me = view.viewer!;
  const pieces = view.players[me]!.pieces;
  const hasSettlement = view.buildings.some((b) => b?.owner === me && b.kind === 'settlement');
  if (pieces.settlements > 0 && hasSettlementSpot(state, me)) return 'settlement';
  if (hasSettlement && pieces.cities > 0) return 'city';
  if (pieces.roads > 0 && pieces.settlements > 0) return 'road';
  return 'devCard';
}

function missingFor(goal: Goal, hand: ResourceBag): ResourceBag {
  const cost = bags.bag(GOAL_COST[goal]);
  const out = bags.emptyBag();
  for (const r of RESOURCES) out[r] = Math.max(0, cost[r] - hand[r]);
  return out;
}

function chooseDiscard(hand: ResourceBag, count: number, goal: Goal): ResourceBag {
  const keep = bags.bag(GOAL_COST[goal]);
  const left = { ...hand };
  const out = bags.emptyBag();
  for (let i = 0; i < count; i++) {
    // Drop what we have most of beyond what the goal needs; fall back to most plentiful.
    let r = RESOURCES.filter((x) => left[x] > keep[x]).sort((a, b) => left[b] - keep[b] - (left[a] - keep[a]))[0];
    r ??= RESOURCES.filter((x) => left[x] > 0).sort((a, b) => left[b] - left[a])[0];
    if (!r) break;
    left[r] -= 1;
    out[r] += 1;
  }
  return out;
}

function vertexScore(state: GameState, view: PlayerView, v: VertexId): number {
  const t = queries.topo(state);
  const me = view.viewer!;
  const seen = new Set<Resource>();
  for (const b of view.buildings.map((b, i) => (b?.owner === me ? i : -1)).filter((i) => i >= 0)) {
    for (const h of t.vertices[b]!.hexes) {
      const res = constants.TERRAIN_RESOURCE[view.board.hexes[h]!.terrain];
      if (res) seen.add(res);
    }
  }
  let score = 0;
  for (const h of t.vertices[v]!.hexes) {
    const hex = view.board.hexes[h]!;
    const res = constants.TERRAIN_RESOURCE[hex.terrain];
    score += pips(hex.number) * (h === view.robberHex ? 0.3 : 1);
    if (res && !seen.has(res)) {
      score += 2;
      seen.add(res);
    }
  }
  return score;
}

/** Value of a road: how good the open spots it leads toward are. */
function roadScore(state: GameState, view: PlayerView, e: EdgeId): number {
  const t = queries.topo(state);
  let score = 0;
  for (const v of t.edges[e]!.vertices) {
    if (queries.vertexOpen(state, v)) score = Math.max(score, vertexScore(state, view, v));
    for (const n of t.vertices[v]!.neighbors) {
      if (queries.vertexOpen(state, n)) score = Math.max(score, vertexScore(state, view, n) * 0.8);
    }
  }
  return score;
}

function hasUsefulRoad(state: GameState, view: PlayerView): boolean {
  const me = view.viewer!;
  for (let e = 0; e < state.roads.length; e++) {
    if (queries.canPlaceRoad(state, me, e) && roadScore(state, view, e) > 0) return true;
  }
  return false;
}

function robberHurtsMe(state: GameState, me: PlayerId): boolean {
  const t = queries.topo(state);
  return t.hexes[state.robberHex]!.vertices.some((v) => state.buildings[v]?.owner === me);
}

function robberScore(state: GameState, view: PlayerView, hexId: number, victim: PlayerId | null): number {
  const t = queries.topo(state);
  const me = view.viewer!;
  const p = pips(view.board.hexes[hexId]!.number);
  let score = 0;
  for (const v of t.hexes[hexId]!.vertices) {
    const b = view.buildings[v];
    if (!b) continue;
    const weight = (b.kind === 'city' ? 2 : 1) * p;
    if (b.owner === me) score -= weight * 3;
    else score += weight * (1 + view.players[b.owner]!.publicVictoryPoints / 5);
  }
  if (victim !== null) score += view.players[victim]!.handSize * 0.5;
  return score;
}

function windfallScore(goal: Goal, hand: ResourceBag, picks: [Resource, Resource]): number {
  const need = missingFor(goal, hand);
  let score = 0;
  for (const r of picks) {
    if (need[r] > 0) {
      score += 1;
      need[r] -= 1;
    }
  }
  return score;
}

function chooseMaritime(
  state: GameState,
  me: PlayerId,
  goal: Goal,
  hand: ResourceBag,
  options: Extract<Action, { type: 'MARITIME_TRADE' }>[],
): Action | null {
  const need = missingFor(goal, hand);
  const cost = bags.bag(GOAL_COST[goal]);
  for (const o of options) {
    if (need[o.get] <= 0) continue;
    const ratio = queries.maritimeRatio(state, me, o.give);
    // Only give what the goal itself doesn't need.
    if (hand[o.give] - ratio >= cost[o.give]) return o;
  }
  return null;
}

/** Its best spare card for 1 of what it is missing; when it misses several kinds, any one of them will do. */
function chooseOffer(goal: Goal, hand: ResourceBag, giveCount = 1): { give: BagInput; get: BagInput | BagInput[] } | null {
  const need = missingFor(goal, hand);
  const cost = bags.bag(GOAL_COST[goal]);
  const wants = RESOURCES.filter((r) => need[r] > 0);
  const spare = RESOURCES.filter((r) => hand[r] - cost[r] > 0 && !wants.includes(r)).sort(
    (a, b) => hand[b] - cost[b] - (hand[a] - cost[a]),
  )[0];
  if (!wants.length || !spare || hand[spare] - cost[spare] < giveCount) return null;
  const get = wants.map((r) => ({ [r]: 1 }));
  return { give: { [spare]: giveCount }, get: get.length === 1 ? get[0]! : get };
}

// ---------------------------------------------------------------------------
// Hard-level helpers
// ---------------------------------------------------------------------------

function handSize(hand: ResourceBag): number {
  return RESOURCES.reduce((n, r) => n + hand[r], 0);
}

/** Pips per resource this player already collects (cities count double). */
function production(state: GameState, view: PlayerView): ResourceBag {
  const t = queries.topo(state);
  const me = view.viewer!;
  const out = bags.emptyBag();
  view.buildings.forEach((b, v) => {
    if (b?.owner !== me) return;
    for (const h of t.vertices[v]!.hexes) {
      const hex = view.board.hexes[h]!;
      const res = constants.TERRAIN_RESOURCE[hex.terrain];
      if (res) out[res] += pips(hex.number) * (b.kind === 'city' ? 2 : 1);
    }
  });
  return out;
}

/** Grain and stone build cities; timber and clay matter most early. */
const RES_WEIGHT: Record<Resource, number> = { timber: 1, clay: 1, wool: 0.8, grain: 1.1, stone: 1.05 };

/** Resources the island makes little of are worth more: 1 for an average resource, up to ~1.4 for a rare one. */
const scarcityCache = new WeakMap<object, ResourceBag>();
function scarcity(view: PlayerView): ResourceBag {
  const hit = scarcityCache.get(view.board);
  if (hit) return hit;
  const total = bags.emptyBag();
  for (const hex of view.board.hexes) {
    const res = constants.TERRAIN_RESOURCE[hex.terrain];
    if (res) total[res] += pips(hex.number);
  }
  const avg = RESOURCES.reduce((n, r) => n + total[r], 0) / RESOURCES.length;
  const out = bags.emptyBag();
  for (const r of RESOURCES) out[r] = Math.min(1.4, Math.max(0.8, Math.sqrt(avg / Math.max(1, total[r]))));
  scarcityCache.set(view.board, out);
  return out;
}

function vertexScoreHard(state: GameState, view: PlayerView, v: VertexId): number {
  const t = queries.topo(state);
  const prod = production(state, view);
  const here = bags.emptyBag();
  let score = 0;
  for (const h of t.vertices[v]!.hexes) {
    const hex = view.board.hexes[h]!;
    const res = constants.TERRAIN_RESOURCE[hex.terrain];
    if (!res) continue;
    const p = pips(hex.number) * (h === view.robberHex ? 0.4 : 1);
    here[res] += p;
    score += p * RES_WEIGHT[res] * scarcity(view)[res];
    if (prod[res] === 0) score += 2.5; // a resource we don't have yet
    else if (prod[res] < 4) score += p * 0.3; // scarce for us
  }
  for (const kind of portsAtVertex(view.board, t, v)) {
    if (kind === 'any') score += 0.8;
    else score += Math.min(3, (prod[kind] + here[kind]) * 0.25);
  }
  return score;
}

/** Settlement or city, whichever is closer; then roads; then cards. */
function goalForHard(state: GameState, view: PlayerView): Goal {
  const me = view.viewer!;
  const pieces = view.players[me]!.pieces;
  const hand = view.me!.resources;
  const hasSettlement = view.buildings.some((b) => b?.owner === me && b.kind === 'settlement');
  const missing = (g: Goal) => handSize(missingFor(g, hand));
  const canSettle = pieces.settlements > 0 && hasSettlementSpot(state, me);
  const canCity = hasSettlement && pieces.cities > 0;
  if (canSettle && canCity) return missing('city') <= missing('settlement') ? 'city' : 'settlement';
  if (canSettle) return 'settlement';
  if (canCity) return 'city';
  if (pieces.roads > 0 && pieces.settlements > 0) return 'road';
  return 'devCard';
}

/** True when one bank trade would make `goal` affordable. */
function buildableAfterOneTrade(goal: Goal, hand: ResourceBag, state: GameState, me: PlayerId): boolean {
  const need = missingFor(goal, hand);
  if (handSize(need) !== 1) return false;
  const cost = bags.bag(GOAL_COST[goal]);
  return RESOURCES.some((r) => hand[r] - queries.maritimeRatio(state, me, r) >= cost[r]);
}

/** Playing a warden now would take or keep the largest army. */
function armyRace(view: PlayerView, me: PlayerId): boolean {
  const mine = view.players[me]!.playedDev.warden + 1;
  const best = Math.max(0, ...view.players.filter((p) => p.id !== me).map((p) => p.playedDev.warden));
  return mine >= 3 && mine > best;
}

/** Like robberScore, but the leader's buildings count much more. */
function robberScoreHard(state: GameState, view: PlayerView, hexId: number, victim: PlayerId | null): number {
  const t = queries.topo(state);
  const me = view.viewer!;
  const p = pips(view.board.hexes[hexId]!.number);
  const leader = Math.max(...view.players.filter((x) => x.id !== me).map((x) => x.publicVictoryPoints));
  let score = 0;
  for (const v of t.hexes[hexId]!.vertices) {
    const b = view.buildings[v];
    if (!b) continue;
    const weight = (b.kind === 'city' ? 2 : 1) * p;
    const vp = view.players[b.owner]!.publicVictoryPoints;
    if (b.owner === me) score -= weight * 4;
    else score += weight * (1 + vp / 3 + (vp === leader ? 1.5 : 0));
  }
  if (victim !== null) score += view.players[victim]!.handSize * 0.7 + (view.players[victim]!.publicVictoryPoints === leader ? 2 : 0);
  return score;
}

/** Buying a card would not take anything the goal still needs. */
function cardsSpareFor(goal: Goal, hand: ResourceBag): boolean {
  const cost = bags.bag(GOAL_COST[goal]);
  const card = bags.bag(constants.COSTS.devCard);
  return RESOURCES.every((r) => card[r] === 0 || hand[r] - card[r] >= cost[r]);
}
