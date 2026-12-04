import type { GameEvent, PlayerId, Resource } from '../engine';

/** Every sound the game makes. Each one is synthesized (see synth.ts); there are no audio files. */
export type SoundId =
  | 'dice'
  | 'card'
  | 'build'
  | 'city'
  | 'road'
  | 'yourTurn'
  | 'robber'
  | 'steal'
  | 'devCard'
  | 'trade'
  | 'award'
  | 'win'
  | 'discard'
  | 'click';

export interface Cue {
  sound: SoundId;
  /** Seconds from now. */
  delay: number;
  /** Which note of the scale (cards are pitched by resource). */
  note?: number;
  /** 0..1, for quieter versions (other players' moves). */
  gain?: number;
}

/** Notes for each resource card's chime, on a pentatonic scale so any mix sounds pleasant. */
const RESOURCE_NOTE: Record<Resource, number> = { timber: 0, clay: 1, wool: 2, grain: 3, stone: 4 };

/** When a dice roll's cards rise from the board (the dice tumble first). */
const CARDS_AT = 0.85;
/** When a new piece lands (Pieces.tsx drops it for 0.32 s). */
const LANDS_AT = 0.3;

/**
 * What to play for a batch of new events, as seen by `viewer` (null for a
 * spectator). Pure, so it is easy to test and works the same for a network
 * client: sounds follow the event log, never the local UI.
 */
export function cuesFor(events: GameEvent[], viewer: PlayerId | null): Cue[] {
  const out: Cue[] = [];
  const mine = (p: PlayerId) => viewer !== null && p === viewer;
  for (const e of events) {
    switch (e.type) {
      case 'DICE_ROLLED':
        out.push({ sound: 'dice', delay: 0 });
        if (e.total === 7) out.push({ sound: 'robber', delay: 0.9, gain: 0.7 });
        break;
      case 'RESOURCES_PRODUCED': {
        // One chime per card, capped so a big payout stays a flourish, not a din.
        const cards = e.gains.flatMap((g) => Array.from({ length: g.amount }, () => g));
        cards.slice(0, 8).forEach((g, i) =>
          out.push({ sound: 'card', delay: CARDS_AT + i * 0.07, note: RESOURCE_NOTE[g.resource], gain: mine(g.playerId) ? 1 : 0.45 }),
        );
        break;
      }
      case 'STARTING_RESOURCES':
        e.gains.slice(0, 3).forEach((g, i) => out.push({ sound: 'card', delay: 0.4 + i * 0.08, note: RESOURCE_NOTE[g.resource], gain: mine(e.playerId) ? 1 : 0.45 }));
        break;
      case 'SETTLEMENT_BUILT':
        out.push({ sound: 'build', delay: LANDS_AT });
        break;
      case 'CITY_BUILT':
        out.push({ sound: 'city', delay: LANDS_AT });
        break;
      case 'ROAD_BUILT':
        out.push({ sound: 'road', delay: LANDS_AT });
        break;
      case 'TURN_STARTED':
        if (mine(e.playerId)) out.push({ sound: 'yourTurn', delay: 0.15 });
        break;
      case 'ROBBER_MOVED':
        out.push({ sound: 'robber', delay: 0 });
        break;
      case 'RESOURCE_STOLEN':
        out.push({ sound: 'steal', delay: 0.35, gain: mine(e.thiefId) || mine(e.victimId) ? 1 : 0.5 });
        break;
      case 'DEV_CARD_BOUGHT':
      case 'DEV_CARD_PLAYED':
      case 'WINDFALL_TAKEN':
      case 'EMBARGO_RESOLVED':
        out.push({ sound: 'devCard', delay: 0 });
        break;
      case 'TRADE_COMPLETED':
      case 'MARITIME_TRADED':
        out.push({ sound: 'trade', delay: 0 });
        break;
      case 'AWARD_CHANGED':
        if (e.to !== null) out.push({ sound: 'award', delay: 0.5, gain: mine(e.to) ? 1 : 0.6 });
        break;
      case 'DISCARD_REQUIRED':
        if (viewer !== null && e.amounts.some((a) => a.playerId === viewer)) out.push({ sound: 'discard', delay: 1.1 });
        break;
      case 'GAME_WON':
        out.push({ sound: 'win', delay: 0.4 });
        break;
      default:
        break;
    }
  }
  return dedupe(out);
}

/** Two of the same sound starting at the same moment only sound louder: keep one. */
function dedupe(cues: Cue[]): Cue[] {
  const seen = new Set<string>();
  return cues.filter((c) => {
    if (c.sound === 'card') return true;
    const k = `${c.sound}@${c.delay.toFixed(2)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
