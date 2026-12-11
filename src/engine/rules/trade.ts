import { addBag, bagTotal, hasBag, isResource, parseBag, subBag } from '../bag';
import { maritimeRatio, playerOf } from '../queries';
import { RESOURCES, type ActionOf, type BagInput, type GameState, type ResourceBag, type RuleError, type TradeOffer } from '../types';
import { isIndex, must } from '../util';
import { err, requireTurn, type Handler } from './common';

// ---------------------------------------------------------------------------
// Bank / port trade: give `ratio` of one resource, get 1 of another.
// ---------------------------------------------------------------------------

export const maritimeTrade: Handler<ActionOf<'MARITIME_TRADE'>> = {
  validate(state, a) {
    const turn = requireTurn(state, a.playerId, ['main']);
    if (turn) return turn;
    if (!isResource(a.give) || !isResource(a.get)) return err('BAD_ACTION', 'Pick two resources');
    if (a.give === a.get) return err('TRADE_INVALID', 'Pick two different resources');
    const ratio = maritimeRatio(state, a.playerId, a.give);
    if (playerOf(state, a.playerId).resources[a.give] < ratio) {
      return err('INSUFFICIENT_RESOURCES', `You need ${ratio} ${a.give}`);
    }
    if (state.bank[a.get] < 1) return err('BANK_EMPTY', `The bank has no ${a.get}`);
    return null;
  },
  apply(state, a, emit) {
    const p = playerOf(state, a.playerId);
    const ratio = maritimeRatio(state, a.playerId, a.give);
    p.resources[a.give] -= ratio;
    state.bank[a.give] += ratio;
    state.bank[a.get] -= 1;
    p.resources[a.get] += 1;
    emit({ type: 'MARITIME_TRADED', playerId: a.playerId, give: a.give, giveCount: ratio, get: a.get });
  },
};

// ---------------------------------------------------------------------------
// Player trades. Only the current player proposes. Others accept, decline or
// counter. The proposer then confirms with one partner (or cancels).
// ---------------------------------------------------------------------------

/** Both sides non-empty, and no resource on both sides. */
function checkTerms(give: unknown, get: unknown): { give: ResourceBag; get: ResourceBag } | RuleError {
  const g = parseBag(give);
  const w = parseBag(get);
  if (!g || !w) return err('BAD_ACTION', 'Bad resource list');
  if (bagTotal(g) === 0 || bagTotal(w) === 0) return err('TRADE_INVALID', 'Both sides must give something');
  if (RESOURCES.some((r) => g[r] > 0 && w[r] > 0)) {
    return err('TRADE_INVALID', 'The same resource cannot be on both sides');
  }
  return { give: g, get: w };
}

/** Most alternatives one side of an offer may list (one per resource). */
export const MAX_TRADE_OPTIONS = RESOURCES.length;

/** One side of an offer: a single bag, or a list of alternatives. Each non-empty, no repeats. */
function parseSide(input: unknown): ResourceBag[] | RuleError {
  const list = Array.isArray(input) ? input : [input];
  if (list.length === 0 || list.length > MAX_TRADE_OPTIONS) return err('BAD_ACTION', 'Offer 1 to 5 choices per side');
  const out: ResourceBag[] = [];
  for (const item of list) {
    const b = parseBag(item);
    if (!b) return err('BAD_ACTION', 'Bad resource list');
    if (bagTotal(b) === 0) return err('TRADE_INVALID', 'Both sides must give something');
    if (out.some((o) => sameBag(o, b))) return err('TRADE_INVALID', 'The same choice is listed twice');
    out.push(b);
  }
  return out;
}

function sameBag(a: BagInput, b: BagInput): boolean {
  return RESOURCES.every((r) => (a[r] ?? 0) === (b[r] ?? 0));
}

/** Offer terms: both sides parsed, and no resource anywhere on both sides. */
function checkOffer(give: unknown, get: unknown): { give: ResourceBag[]; get: ResourceBag[] } | RuleError {
  const g = parseSide(give);
  if (isError(g)) return g;
  const w = parseSide(get);
  if (isError(w)) return w;
  if (RESOURCES.some((r) => g.some((b) => b[r] > 0) && w.some((b) => b[r] > 0))) {
    return err('TRADE_INVALID', 'The same resource cannot be on both sides');
  }
  return { give: g, get: w };
}

function isError(x: unknown): x is RuleError {
  return typeof x === 'object' && x !== null && 'code' in x;
}

function openTrade(state: GameState, tradeId: unknown): TradeOffer | RuleError {
  if (state.phase.kind !== 'main') return err('WRONG_PHASE', 'Trading happens after the roll');
  if (!state.trade || state.trade.id !== tradeId) return err('TRADE_INVALID', 'That offer is no longer open');
  return state.trade;
}

export const offerTrade: Handler<ActionOf<'OFFER_TRADE'>> = {
  validate(state, a) {
    const turn = requireTurn(state, a.playerId, ['main']);
    if (turn) return turn;
    const terms = checkOffer(a.give, a.get);
    if (isError(terms)) return terms;
    // Whichever choice the partner takes, the proposer must be able to pay it.
    const hand = playerOf(state, a.playerId).resources;
    if (!terms.give.every((b) => hasBag(hand, b))) {
      return err('INSUFFICIENT_RESOURCES', "You don't have what you're offering");
    }
    return null;
  },
  apply(state, a, emit) {
    const terms = checkOffer(a.give, a.get);
    if (isError(terms)) return;
    if (state.trade) emit({ type: 'TRADE_CANCELLED', tradeId: state.trade.id });
    const offer: TradeOffer = {
      id: state.nextTradeId,
      from: a.playerId,
      give: terms.give,
      get: terms.get,
      responses: state.players.map((p) => (p.id === a.playerId ? null : { status: 'pending' })),
    };
    state.nextTradeId += 1;
    state.trade = offer;
    emit({ type: 'TRADE_OFFERED', offer });
  },
};

/**
 * The choice an accept makes from one side of the offer: the given bag if it
 * is one of the options, or the only option when there is just one.
 */
function pickOption(options: ResourceBag[], picked: unknown): ResourceBag | RuleError {
  if (picked === undefined) {
    if (options.length === 1) return options[0]!;
    return err('TRADE_INVALID', 'Pick which of the choices you want');
  }
  const b = parseBag(picked);
  if (!b) return err('BAD_ACTION', 'Bad resource list');
  const hit = options.find((o) => sameBag(o, b));
  return hit ?? err('TRADE_INVALID', "That isn't one of the choices on offer");
}

/** What an accept means, from the responder's point of view. */
function acceptTerms(offer: TradeOffer, a: ActionOf<'RESPOND_TRADE'>): { give: ResourceBag; get: ResourceBag } | RuleError {
  const give = pickOption(offer.get, a.give);
  if (isError(give)) return give;
  const get = pickOption(offer.give, a.get);
  if (isError(get)) return get;
  return { give, get };
}

export const respondTrade: Handler<ActionOf<'RESPOND_TRADE'>> = {
  validate(state, a) {
    const offer = openTrade(state, a.tradeId);
    if (isError(offer)) return offer;
    if (a.playerId === offer.from) return err('TRADE_INVALID', "You can't answer your own offer");
    if (a.response !== 'accept' && a.response !== 'decline') return err('BAD_ACTION', 'Answer accept or decline');
    if (a.response === 'accept') {
      const terms = acceptTerms(offer, a);
      if (isError(terms)) return terms;
      if (!hasBag(playerOf(state, a.playerId).resources, terms.give)) {
        return err('INSUFFICIENT_RESOURCES', "You don't have what they're asking for");
      }
    }
    return null;
  },
  apply(state, a, emit) {
    const offer = must(state.trade);
    const terms = a.response === 'accept' ? acceptTerms(offer, a) : null;
    const response =
      terms && !isError(terms)
        ? ({ status: 'accepted', give: { ...terms.give }, get: { ...terms.get } } as const)
        : ({ status: 'declined' } as const);
    offer.responses[a.playerId] = response;
    emit({ type: 'TRADE_RESPONDED', tradeId: offer.id, playerId: a.playerId, response });
  },
};

export const counterTrade: Handler<ActionOf<'COUNTER_TRADE'>> = {
  validate(state, a) {
    const offer = openTrade(state, a.tradeId);
    if (isError(offer)) return offer;
    if (a.playerId === offer.from) return err('TRADE_INVALID', "You can't counter your own offer");
    const terms = checkTerms(a.give, a.get);
    if (isError(terms)) return terms;
    if (!hasBag(playerOf(state, a.playerId).resources, terms.give)) {
      return err('INSUFFICIENT_RESOURCES', "You don't have what you're offering");
    }
    return null;
  },
  apply(state, a, emit) {
    const offer = must(state.trade);
    const terms = checkTerms(a.give, a.get);
    if (isError(terms)) return;
    const response = { status: 'countered' as const, give: terms.give, get: terms.get };
    offer.responses[a.playerId] = response;
    emit({ type: 'TRADE_RESPONDED', tradeId: offer.id, playerId: a.playerId, response });
  },
};

/** Who gives what if the proposer confirms with `partnerId`. */
export function tradeTerms(
  offer: TradeOffer,
  partnerId: number,
): { proposerGives: ResourceBag; partnerGives: ResourceBag } | null {
  const r = offer.responses[partnerId];
  if (!r) return null;
  if (r.status === 'accepted' || r.status === 'countered') return { proposerGives: r.get, partnerGives: r.give };
  return null;
}

export const confirmTrade: Handler<ActionOf<'CONFIRM_TRADE'>> = {
  validate(state, a) {
    const turn = requireTurn(state, a.playerId, ['main']);
    if (turn) return turn;
    const offer = openTrade(state, a.tradeId);
    if (isError(offer)) return offer;
    if (offer.from !== a.playerId) return err('TRADE_INVALID', 'Not your offer');
    if (!isIndex(a.partnerId, state.players.length) || a.partnerId === a.playerId) {
      return err('BAD_ACTION', 'Unknown trade partner');
    }
    const terms = tradeTerms(offer, a.partnerId);
    if (!terms) return err('TRADE_INVALID', 'That player has not accepted or countered');
    if (!hasBag(playerOf(state, a.playerId).resources, terms.proposerGives)) {
      return err('INSUFFICIENT_RESOURCES', "You no longer have what you're offering");
    }
    if (!hasBag(playerOf(state, a.partnerId).resources, terms.partnerGives)) {
      return err('INSUFFICIENT_RESOURCES', 'Your partner no longer has those cards');
    }
    return null;
  },
  apply(state, a, emit) {
    const offer = must(state.trade);
    const terms = must(tradeTerms(offer, a.partnerId));
    const me = playerOf(state, a.playerId);
    const them = playerOf(state, a.partnerId);
    const gave = { ...terms.proposerGives };
    const got = { ...terms.partnerGives };
    subBag(me.resources, gave);
    addBag(them.resources, gave);
    subBag(them.resources, got);
    addBag(me.resources, got);
    state.trade = null;
    emit({ type: 'TRADE_COMPLETED', tradeId: offer.id, from: a.playerId, to: a.partnerId, gave, got });
  },
};

export const cancelTrade: Handler<ActionOf<'CANCEL_TRADE'>> = {
  validate(state, a) {
    const turn = requireTurn(state, a.playerId, ['main']);
    if (turn) return turn;
    const offer = openTrade(state, a.tradeId);
    if (isError(offer)) return offer;
    if (offer.from !== a.playerId) return err('TRADE_INVALID', 'Not your offer');
    return null;
  },
  apply(state, a, emit) {
    state.trade = null;
    emit({ type: 'TRADE_CANCELLED', tradeId: a.tradeId });
  },
};
