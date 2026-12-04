import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, createBot, runGame } from '..';
import { checkInvariants, createGame } from '../../engine';

describe('bot levels', () => {
  it.each(BOT_LEVELS)('%s bots finish games with only legal moves', (level) => {
    for (let g = 0; g < 6; g++) {
      const seed = `lvl-${level}-${g}`;
      const start = createGame({ seed, playerCount: g % 2 ? 3 : 4, layout: 'random' });
      const bots = Array.from({ length: start.players.length }, (_, p) => createBot(p, seed, level));
      const r = runGame(start, bots, { onStep: (s) => expect(checkInvariants(s)).toEqual([]) });
      expect(r.finished).toBe(true);
    }
  });

  it('mixed levels at one table are deterministic', () => {
    const play = () => {
      const start = createGame({ seed: 'mix', playerCount: 3, layout: 'random' });
      return runGame(start, BOT_LEVELS.map((l, p) => createBot(p, 'mix', l))).actions;
    };
    expect(play()).toEqual(play());
  });

  // Strength ordering is measured with `npm run simulate -- --levels ...` (hundreds of games),
  // too slow for the unit suite; see DECISIONS.md for the numbers.
});
