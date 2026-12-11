import { RESOURCES, type BagInput, type GameEvent, type PlayerId, type PlayerView } from '../engine';
import { AWARD_NAME, DEV_NAME, RESOURCE_NAME, ROBBER_NAME, TERRAIN_NAME } from './names';

/** "2 Wool, 1 Grain". */
export function bagText(b: BagInput): string {
  const parts = RESOURCES.filter((r) => (b[r] ?? 0) > 0).map((r) => `${b[r]} ${RESOURCE_NAME[r]}`);
  return parts.length ? parts.join(', ') : 'nothing';
}

/**
 * The count of an "anything but …" side: every option is `n` of a single resource,
 * and together they are every resource the other side doesn't use. Null otherwise.
 */
export function anyCount(side: readonly BagInput[], other: readonly BagInput[]): number | null {
  if (side.length < 2) return null;
  const used = RESOURCES.filter((r) => other.some((b) => (b[r] ?? 0) > 0));
  const rest = RESOURCES.filter((r) => !used.includes(r));
  if (side.length !== rest.length) return null;
  let n: number | null = null;
  for (const b of side) {
    const rs = RESOURCES.filter((r) => (b[r] ?? 0) > 0);
    if (rs.length !== 1 || !rest.includes(rs[0]!)) return null;
    const c = b[rs[0]!]!;
    if (n !== null && c !== n) return null;
    n = c;
  }
  return n;
}

/** "1 Wool", "1 Wool or 1 Grain", "1 of anything but Wool". */
export function sideText(side: readonly BagInput[], other: readonly BagInput[]): string {
  const n = anyCount(side, other);
  if (n !== null) {
    const used = RESOURCES.filter((r) => other.some((b) => (b[r] ?? 0) > 0));
    return used.length ? `${n} of anything but ${used.map((r) => RESOURCE_NAME[r]).join(' or ')}` : `${n} of anything`;
  }
  return side.map(bagText).join(' or ');
}

export type NameOf = (p: PlayerId) => string;

/** One line for the game log, or null for events not worth a line. */
export function describeEvent(e: GameEvent, name: NameOf, view: PlayerView): string | null {
  // "You" takes the plain verb ("You decline") and is lowercase after the start ("from you").
  const says = (p: PlayerId, verb: string) => {
    const n = name(p);
    return `${n} ${n === 'You' ? verb.replace(/s$/, '') : verb}`;
  };
  const obj = (p: PlayerId) => (name(p) === 'You' ? 'you' : name(p));
  const hexName = (h: number) => {
    const t = view.board.hexes[h];
    return t ? `${TERRAIN_NAME[t.terrain]}${t.number ? ` ${t.number}` : ''}` : 'a tile';
  };
  switch (e.type) {
    case 'GAME_CREATED':
      return `${says(e.firstPlayer, 'places')} first.`;
    case 'SETTLEMENT_BUILT':
      return `${name(e.playerId)} built a settlement.`;
    case 'ROAD_BUILT':
      return `${name(e.playerId)} built a road.`;
    case 'CITY_BUILT':
      return `${name(e.playerId)} upgraded to a city.`;
    case 'STARTING_RESOURCES': {
      const total = e.gains.reduce((s, g) => s + g.amount, 0);
      return total ? `${says(e.playerId, 'gets')} ${total} starting card${total === 1 ? '' : 's'}.` : null;
    }
    case 'SETUP_COMPLETE':
      return 'Setup done. Let the trading begin.';
    case 'DICE_ROLLED':
      return `${name(e.playerId)} rolled ${e.total}.`;
    case 'RESOURCES_PRODUCED': {
      if (!e.gains.length) return 'Nothing produced.';
      const by = new Map<PlayerId, Partial<Record<string, number>>>();
      for (const g of e.gains) {
        const m = by.get(g.playerId) ?? {};
        m[g.resource] = (m[g.resource] ?? 0) + g.amount;
        by.set(g.playerId, m);
      }
      return [...by].map(([p, b]) => `${name(p)} +${bagText(b)}`).join(' · ');
    }
    case 'PRODUCTION_BLOCKED':
      return `${ROBBER_NAME[0]!.toUpperCase()}${ROBBER_NAME.slice(1)} blocks ${hexName(e.hexId)}.`;
    case 'BANK_SHORTAGE':
      return `The bank ran short of ${RESOURCE_NAME[e.resource]}.`;
    case 'DISCARD_REQUIRED':
      return `A 7! ${e.amounts.map((a) => `${says(a.playerId, 'discards')} ${a.count}`).join(', ')}.`;
    case 'DISCARDED': {
      const n = RESOURCES.reduce((s, r) => s + e.resources[r], 0);
      return `${name(e.playerId)} discarded ${n}.`;
    }
    case 'ROBBER_MOVED':
      return `${name(e.playerId)} sent ${ROBBER_NAME} to ${hexName(e.to)}.`;
    case 'RESOURCE_STOLEN':
      return `${name(e.thiefId)} took ${e.resource ? `1 ${RESOURCE_NAME[e.resource]}` : 'a card'} from ${obj(e.victimId)}.`;
    case 'DEV_CARD_BOUGHT':
      return `${name(e.playerId)} bought a card${e.card ? ` (${DEV_NAME[e.card]})` : ''}.`;
    case 'DEV_CARD_PLAYED':
      return `${name(e.playerId)} played ${DEV_NAME[e.card]}.`;
    case 'WINDFALL_TAKEN':
      return `${name(e.playerId)} took ${bagText(e.resources)}.`;
    case 'EMBARGO_RESOLVED': {
      const n = e.taken.reduce((s, t) => s + t.amount, 0);
      return `${name(e.playerId)} collected ${n} ${RESOURCE_NAME[e.resource]}.`;
    }
    case 'MARITIME_TRADED':
      return `${name(e.playerId)} traded ${e.giveCount} ${RESOURCE_NAME[e.give]} for 1 ${RESOURCE_NAME[e.get]}.`;
    case 'TRADE_OFFERED':
      return `${says(e.offer.from, 'offers')} ${sideText(e.offer.give, e.offer.get)} for ${sideText(e.offer.get, e.offer.give)}.`;
    case 'TRADE_RESPONDED': {
      const r = e.response;
      if (r.status === 'accepted') return `${says(e.playerId, 'accepts')}: ${bagText(r.give)} for ${bagText(r.get)}.`;
      if (r.status === 'declined') return `${says(e.playerId, 'declines')}.`;
      if (r.status === 'countered') return `${says(e.playerId, 'counters')}: ${bagText(r.give)} for ${bagText(r.get)}.`;
      return null;
    }
    case 'TRADE_COMPLETED':
      return `${name(e.from)} and ${obj(e.to)} traded.`;
    case 'TRADE_CANCELLED':
      return null;
    case 'AWARD_CHANGED':
      return e.to === null ? `Nobody holds the ${AWARD_NAME[e.award]} now.` : `${says(e.to, 'takes')} the ${AWARD_NAME[e.award]}!`;
    case 'AWARD_KEPT': {
      const what = e.award === 'road' ? `${e.count} roads` : `${e.count} Wardens`;
      return `${says(e.challenger, 'ties')} at ${what} — ${says(e.holder, 'keeps')} the ${AWARD_NAME[e.award]}.`;
    }
    case 'PHASE_CHANGED':
      return null;
    case 'TURN_STARTED':
      return null;
    case 'GAME_WON':
      return `${says(e.playerId, 'wins')} with ${e.victoryPoints} points!`;
  }
}
