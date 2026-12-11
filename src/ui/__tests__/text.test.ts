import { describe, expect, it } from 'vitest';
import { createGame, getPlayerView, type GameEvent } from '../../engine';
import { anyCount, bagText, describeEvent, sideText } from '../text';

const view = getPlayerView(createGame({ seed: 't', layout: 'fixed', playerCount: 4, firstPlayer: 0 }), 0);
const name = (p: number) => ['You', 'Tansy', 'Rook', 'Wren'][p]!;
const say = (e: GameEvent) => describeEvent(e, name, view);

describe('log text', () => {
  it('lists resources in a fixed order', () => {
    expect(bagText({ grain: 1, wool: 2 })).toBe('2 Wool, 1 Grain');
    expect(bagText({})).toBe('nothing');
  });

  it('uses the plain verb for "You" and the -s form for others', () => {
    const declined = (playerId: number): GameEvent =>
      ({ type: 'TRADE_RESPONDED', playerId, tradeId: 1, response: { status: 'declined' } }) as GameEvent;
    expect(say(declined(0))).toBe('You decline.');
    expect(say(declined(1))).toBe('Tansy declines.');
  });

  it('lowercases "you" as an object', () => {
    const stolen = { type: 'RESOURCE_STOLEN', thiefId: 2, victimId: 0, resource: 'wool' } as GameEvent;
    expect(say(stolen)).toBe('Rook took 1 Wool from you.');
  });

  it('says who drew level and who keeps an award', () => {
    const kept = (holder: number, challenger: number, award: 'road' | 'army', count: number): GameEvent => ({ type: 'AWARD_KEPT', award, holder, challenger, count });
    expect(say(kept(1, 2, 'road', 6))).toBe('Rook ties at 6 roads — Tansy keeps the Grand Route.');
    expect(say(kept(0, 3, 'road', 5))).toBe('Wren ties at 5 roads — You keep the Grand Route.');
    expect(say(kept(1, 0, 'army', 3))).toBe('You tie at 3 Wardens — Tansy keeps the Strongest Watch.');
  });
});

describe('offer text', () => {
  const wool = [{ wool: 1 }];
  const others = [{ timber: 1 }, { clay: 1 }, { grain: 1 }, { stone: 1 }];
  it('joins choices with "or"', () => {
    expect(sideText([{ wool: 1 }, { grain: 2 }], [{ stone: 1 }])).toBe('1 Wool or 2 Grain');
    expect(sideText([{ wool: 2, grain: 1 }], [{ stone: 1 }])).toBe('2 Wool, 1 Grain');
  });
  it('spots "anything but …"', () => {
    expect(anyCount(others, wool)).toBe(1);
    expect(sideText(others, wool)).toBe('1 of anything but Wool');
    expect(anyCount(others.slice(1), wool)).toBeNull();
    expect(anyCount([{ timber: 1 }, { clay: 2 }, { grain: 1 }, { stone: 1 }], wool)).toBeNull();
  });
  it('logs an offer with choices and what an accept picked', () => {
    const offer = { id: 1, from: 1, give: [{ timber: 0, clay: 0, wool: 1, grain: 0, stone: 0 }], get: others.map((b) => ({ timber: 0, clay: 0, wool: 0, grain: 0, stone: 0, ...b })), responses: [] };
    expect(say({ type: 'TRADE_OFFERED', offer })).toBe('Tansy offers 1 Wool for 1 of anything but Wool.');
    const response = { status: 'accepted', give: { timber: 0, clay: 1, wool: 0, grain: 0, stone: 0 }, get: { timber: 0, clay: 0, wool: 1, grain: 0, stone: 0 } } as const;
    expect(say({ type: 'TRADE_RESPONDED', tradeId: 1, playerId: 2, response })).toBe('Rook accepts: 1 Clay for 1 Wool.');
  });
});
