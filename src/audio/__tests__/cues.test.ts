import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../engine';
import { cuesFor } from '../cues';
import { DEFAULT_SOUND, parseSettings } from '../settings';

const sounds = (c: { sound: string }[]) => c.map((x) => x.sound);

describe('sound cues', () => {
  it('a roll rattles the dice, then chimes once per card, pitched by resource', () => {
    const c = cuesFor(
      [
        { type: 'DICE_ROLLED', playerId: 1, dice: [3, 5], total: 8 },
        {
          type: 'RESOURCES_PRODUCED',
          total: 8,
          gains: [
            { playerId: 0, hexId: 4, resource: 'clay', amount: 2 },
            { playerId: 2, hexId: 9, resource: 'stone', amount: 1 },
          ],
        },
      ],
      0,
    );
    expect(sounds(c)).toEqual(['dice', 'card', 'card', 'card']);
    const cards = c.filter((x) => x.sound === 'card');
    // The cards come after the dice land, one after another.
    expect(cards[0]!.delay).toBeGreaterThan(0.5);
    expect(cards[1]!.delay).toBeGreaterThan(cards[0]!.delay);
    // Yours ring out; other players' are quieter.
    expect(cards[0]!.gain).toBe(1);
    expect(cards[2]!.gain).toBeLessThan(1);
    expect(cards[0]!.note).not.toBe(cards[2]!.note);
  });

  it('a seven brings the bandit sting', () => {
    expect(sounds(cuesFor([{ type: 'DICE_ROLLED', playerId: 0, dice: [3, 4], total: 7 }], 0))).toEqual(['dice', 'robber']);
  });

  it('a huge payout is capped', () => {
    const c = cuesFor([{ type: 'RESOURCES_PRODUCED', total: 6, gains: [{ playerId: 0, hexId: 1, resource: 'grain', amount: 20 }] }], 0);
    expect(c.length).toBeLessThanOrEqual(8);
  });

  it('building lands with a thunk when the piece lands', () => {
    const c = cuesFor(
      [
        { type: 'SETTLEMENT_BUILT', playerId: 0, vertexId: 3, free: false },
        { type: 'CITY_BUILT', playerId: 1, vertexId: 7 },
        { type: 'ROAD_BUILT', playerId: 2, edgeId: 5, free: false },
      ],
      null,
    );
    expect(sounds(c)).toEqual(['build', 'city', 'road']);
    for (const x of c) expect(x.delay).toBeGreaterThan(0.2);
  });

  it('only your own turn chimes', () => {
    expect(sounds(cuesFor([{ type: 'TURN_STARTED', playerId: 2, turn: 5 }], 2))).toEqual(['yourTurn']);
    expect(cuesFor([{ type: 'TURN_STARTED', playerId: 1, turn: 5 }], 2)).toEqual([]);
    expect(cuesFor([{ type: 'TURN_STARTED', playerId: 1, turn: 5 }], null)).toEqual([]);
  });

  it('the discard warning is only for players who must discard', () => {
    const e: GameEvent = { type: 'DISCARD_REQUIRED', amounts: [{ playerId: 1, count: 4 }] };
    expect(sounds(cuesFor([e], 1))).toEqual(['discard']);
    expect(cuesFor([e], 0)).toEqual([]);
  });

  it('the same sound at the same moment plays once', () => {
    const c = cuesFor(
      [
        { type: 'DEV_CARD_PLAYED', playerId: 0, card: 'warden' },
        { type: 'WINDFALL_TAKEN', playerId: 0, resources: { timber: 1, clay: 1, wool: 0, grain: 0, stone: 0 } },
      ],
      0,
    );
    expect(sounds(c)).toEqual(['devCard']);
  });

  it('quiet events make no sound', () => {
    expect(cuesFor([{ type: 'PHASE_CHANGED', phase: 'main' as never }, { type: 'SETUP_COMPLETE' }], 0)).toEqual([]);
  });
});

describe('sound settings', () => {
  it('fall back to defaults for missing or broken data', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SOUND);
    expect(parseSettings('not json')).toEqual(DEFAULT_SOUND);
    expect(parseSettings('{"volume":"loud"}')).toEqual(DEFAULT_SOUND);
  });

  it('keep what was saved, with the volume clamped', () => {
    expect(parseSettings('{"volume":0.3,"muted":true,"ambience":false}')).toEqual({ volume: 0.3, muted: true, ambience: false });
    expect(parseSettings('{"volume":4}').volume).toBe(1);
  });
});
