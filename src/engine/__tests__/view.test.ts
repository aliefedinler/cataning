import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../types';
import { getPlayerView, redactEvent, redactEvents } from '../view';
import { give, giveDev, mainPhase } from './helpers';

describe('player view', () => {
  const s = giveDev(giveDev(give(give(mainPhase(0), 0, { wool: 2 }), 1, { stone: 3, grain: 1 }), 1, 'monument'), 1, 'warden', true);

  it('hides the RNG, the seed and the dev deck order', () => {
    const v = getPlayerView(s, 0) as unknown as Record<string, unknown>;
    expect(v.rng).toBeUndefined();
    expect(v.seed).toBeUndefined();
    expect(v.devDeck).toBeUndefined();
    expect(v.devDeckCount).toBe(s.devDeck.length);
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(s.rng));
  });

  it('shows only counts for other players', () => {
    const v = getPlayerView(s, 0);
    expect(v.players[1]).toMatchObject({ handSize: 4, devCardCount: 2, publicVictoryPoints: 0 });
    expect(JSON.stringify(v.players)).not.toContain('"resources"');
    expect(v.me).toEqual({
      resources: s.players[0]!.resources,
      devCards: s.players[0]!.devCards,
      newDevCards: s.players[0]!.newDevCards,
      victoryPoints: 0,
      tradeRatios: { timber: 4, clay: 4, wool: 4, grain: 4, stone: 4 },
    });
  });

  it('shows your own hidden points', () => {
    expect(getPlayerView(s, 1).me!.victoryPoints).toBe(1);
    expect(getPlayerView(s, 0).players[1]!.publicVictoryPoints).toBe(0);
  });

  it('gives spectators no private info', () => {
    expect(getPlayerView(s, null).me).toBeNull();
  });
});

describe('event redaction', () => {
  const steal = { type: 'RESOURCE_STOLEN', thiefId: 0, victimId: 1, resource: 'wool' } as const;
  const buy = { type: 'DEV_CARD_BOUGHT', playerId: 2, card: 'monument' } as const;

  it('shows a stolen card only to thief and victim', () => {
    expect(redactEvent(steal, 0)).toEqual(steal);
    expect(redactEvent(steal, 1)).toEqual(steal);
    expect(redactEvent(steal, 2)).toEqual({ ...steal, resource: null });
    expect(redactEvent(steal, null)).toEqual({ ...steal, resource: null });
  });

  it('shows a bought card only to the buyer', () => {
    expect(redactEvent(buy, 2)).toEqual(buy);
    expect(redactEvent(buy, 0)).toEqual({ ...buy, card: null });
  });

  it('leaves public events alone', () => {
    const roll: GameEvent = { type: 'DICE_ROLLED', playerId: 0, dice: [3, 4], total: 7 };
    expect(redactEvents([roll, steal], 3)).toEqual([roll, { ...steal, resource: null }]);
  });
});
