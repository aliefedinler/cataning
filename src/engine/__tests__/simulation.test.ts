import { describe, expect, it } from 'vitest';
import { createBasicBot } from '../../ai/basic-bot';
import { runGame } from '../../ai/runner';
import { applyAction } from '../actions';
import { createGame } from '../create';
import { checkInvariants } from '../invariants';
import { getLegalActions } from '../legal';
import { victoryPoints } from '../queries';

/**
 * Headless bot games. Every action is checked against the invariants, and at
 * sampled moments every listed legal action for every player is applied to make
 * sure none of them crash or break the state.
 */
describe('100 headless bot games', () => {
  it('all finish with a valid winner and never reach an illegal state', () => {
    const turns: number[] = [];
    for (let g = 0; g < 100; g++) {
      const playerCount = g % 3 === 0 ? 3 : 4;
      const layout = g % 5 === 0 ? 'fixed' : 'random';
      const start = createGame({ seed: `sim-${g}`, playerCount, layout });
      const bots = Array.from({ length: playerCount }, (_, p) => createBasicBot(p, `sim-${g}`));
      let step = 0;
      const result = runGame(start, bots, {
        onStep: (state) => {
          const problems = checkInvariants(state);
          if (problems.length) throw new Error(`game ${g} step ${step}: ${problems.join('; ')}`);
          if (step % 37 === 0) {
            for (let p = 0; p < playerCount; p++) {
              for (const a of getLegalActions(state, p).actions) {
                const r = applyAction(state, a);
                if (!r.ok) throw new Error(`listed action rejected: ${JSON.stringify(a)} ${r.error.message}`);
                const after = checkInvariants(r.state);
                if (after.length) throw new Error(`listed action broke state: ${JSON.stringify(a)} ${after.join('; ')}`);
              }
            }
          }
          step++;
        },
      });
      expect(result.finished, `game ${g} finished`).toBe(true);
      const phase = result.state.phase;
      if (phase.kind !== 'ended') throw new Error('not ended');
      expect(victoryPoints(result.state, phase.winner)).toBeGreaterThanOrEqual(10);
      turns.push(result.state.turn);
    }
    const avg = turns.reduce((a, b) => a + b, 0) / turns.length;
    expect(avg).toBeGreaterThan(20);
    expect(avg).toBeLessThan(200);
  });
});
