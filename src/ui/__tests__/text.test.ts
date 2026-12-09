import { describe, expect, it } from 'vitest';
import { createGame, getPlayerView, type GameEvent } from '../../engine';
import { bagText, describeEvent } from '../text';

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
