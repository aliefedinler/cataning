import {
  bags,
  constants,
  getLegalActions,
  getPlayerView,
  pips,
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
 * A simple, sensible bot: greedy builder with light planning. It is the dev and
 * test opponent for Milestone 1 and the base for the "easy" bot in Milestone 4.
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

export function createBasicBot(playerId: PlayerId, seed: string | number): Bot {
  const rng: RngHolder = { rng: seedToState(`bot:${playerId}:${seed}`) };
  /** Turn number of the last player-trade offer this bot made. */
  let lastOfferTurn = -1;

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
      const of = <T extends Action['type']>(type: T) =>
        legal.actions.filter((a): a is Extract<Action, { type: T }> => a.type === type);

      // --- Discard -----------------------------------------------------------
      const disc = legal.templates.find((t) => t.type === 'DISCARD');
      if (disc && disc.type === 'DISCARD') {
        return { type: 'DISCARD', playerId: me, resources: chooseDiscard(hand, disc.count, goalFor(state, view)) };
      }

      const phase = state.phase.kind;

      // --- Setup -------------------------------------------------------------
      if (phase === 'setup') {
        const s = best(of('BUILD_SETTLEMENT'), (a) => vertexScore(state, view, a.vertexId));
        if (s) return s;
        return best(of('BUILD_ROAD'), (a) => roadScore(state, view, a.edgeId)) ?? null;
      }

      // --- Answer an open trade offer ---------------------------------------
      if (state.currentPlayer !== me) {
        const offer = state.trade;
        if (!offer) return null;
        const need = missingFor(goalFor(state, view), hand);
        const helps = RESOURCES.some((r) => offer.give[r] > 0 && need[r] > 0);
        const affordable = RESOURCES.every((r) => offer.get[r] === 0 || hand[r] - offer.get[r] >= need[r]);
        const accept = of('RESPOND_TRADE').find((a) => a.response === 'accept');
        if (helps && affordable && accept) return accept;
        return of('RESPOND_TRADE').find((a) => a.response === 'decline') ?? null;
      }

      // --- Robber ------------------------------------------------------------
      if (phase === 'moveRobber') {
        return best(of('MOVE_ROBBER'), (a) => robberScore(state, view, a.hexId, a.victimId)) ?? null;
      }

      // --- Free roads ----------------------------------------------------------
      if (phase === 'freeRoads') {
        return best(of('BUILD_ROAD'), (a) => roadScore(state, view, a.edgeId)) ?? null;
      }

      // --- Before the roll -----------------------------------------------------
      if (phase === 'preRoll') {
        const warden = of('PLAY_WARDEN')[0];
        if (warden && robberHurtsMe(state, me)) return warden;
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

      const city = best(of('BUILD_CITY'), (a) => vertexScore(state, view, a.vertexId));
      if (city) return city;
      const settlement = best(of('BUILD_SETTLEMENT'), (a) => vertexScore(state, view, a.vertexId));
      if (settlement) return settlement;

      const goal = goalFor(state, view);

      // Dev cards.
      const windfall = best(of('PLAY_WINDFALL'), (a) => windfallScore(goal, hand, a.resources));
      if (windfall && windfallScore(goal, hand, windfall.resources) > 0) return windfall;
      const embargo = best(of('PLAY_EMBARGO'), (a) => missingFor(goal, hand)[a.resource] * 10 + randInt(rng, 3));
      if (embargo && randInt(rng, 2) === 0) return embargo;
      const pathfinders = of('PLAY_PATHFINDERS')[0];
      if (pathfinders && hasUsefulRoad(state, view)) return pathfinders;
      const warden = of('PLAY_WARDEN')[0];
      if (warden && (robberHurtsMe(state, me) || randInt(rng, 3) === 0)) return warden;

      // Roads when there's nowhere to build a settlement yet.
      const roads = of('BUILD_ROAD');
      if (roads.length && (goal === 'road' || !hasSettlementSpot(state, me))) {
        const road = best(roads, (a) => roadScore(state, view, a.edgeId));
        if (road) return road;
      }

      const dev = of('BUY_DEV_CARD')[0];
      if (dev && (goal === 'devCard' || randInt(rng, 3) === 0)) return dev;

      // Bank/port trade toward the goal.
      const maritime = chooseMaritime(state, me, goal, hand, of('MARITIME_TRADE'));
      if (maritime) return maritime;

      // One 1:1 player offer per turn.
      if (lastOfferTurn !== state.turn && legal.templates.some((t) => t.type === 'OFFER_TRADE')) {
        const terms = chooseOffer(goal, hand);
        if (terms) {
          lastOfferTurn = state.turn;
          return { type: 'OFFER_TRADE', playerId: me, give: terms.give, get: terms.get };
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

function chooseOffer(goal: Goal, hand: ResourceBag): { give: BagInput; get: BagInput } | null {
  const need = missingFor(goal, hand);
  const cost = bags.bag(GOAL_COST[goal]);
  const want = RESOURCES.find((r) => need[r] > 0);
  const spare = RESOURCES.filter((r) => hand[r] - cost[r] > 0 && r !== want).sort(
    (a, b) => hand[b] - cost[b] - (hand[a] - cost[a]),
  )[0];
  if (!want || !spare) return null;
  return { give: { [spare]: 1 }, get: { [want]: 1 } };
}
