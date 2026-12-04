import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createBasicBot } from '../../ai/basic-bot';
import { runGame } from '../../ai/runner';
import { applyAction } from '../actions';
import { emptyBag } from '../bag';
import { createGame } from '../create';
import { checkInvariants } from '../invariants';
import { getLegalActions } from '../legal';
import { RESOURCES, type Action, type GameState } from '../types';

describe('property: random legal play', () => {
  it('never breaks an invariant, whatever legal moves anyone picks', () => {
    fc.assert(
      fc.property(fc.integer(), fc.array(fc.nat(), { minLength: 50, maxLength: 400 }), (seed, choices) => {
        let state = createGame({ seed, playerCount: seed % 2 === 0 ? 4 : 3 });
        for (const choice of choices) {
          if (state.phase.kind === 'ended') break;
          const options: Action[] = [];
          for (let p = 0; p < state.players.length; p++) {
            const m = getLegalActions(state, p);
            options.push(...m.actions);
            for (const t of m.templates) {
              if (t.type !== 'DISCARD') continue;
              const hand = { ...state.players[p]!.resources };
              const out = emptyBag();
              for (let i = 0; i < t.count; i++) {
                const r = RESOURCES.filter((x) => hand[x] > 0)[(choice + i) % RESOURCES.filter((x) => hand[x] > 0).length]!;
                hand[r] -= 1;
                out[r] += 1;
              }
              options.push({ type: 'DISCARD', playerId: p, resources: out });
            }
          }
          expect(options.length).toBeGreaterThan(0);
          const action = options[choice % options.length]!;
          const r = applyAction(state, action);
          if (!r.ok) throw new Error(`legal move rejected: ${JSON.stringify(action)}: ${r.error.message}`);
          expect(checkInvariants(r.state)).toEqual([]);
          state = r.state;
        }
      }),
      { numRuns: 40 },
    );
  });
});

describe('property: garbage input', () => {
  // A few real mid-game positions to throw junk at.
  const snapshots: GameState[] = [];
  runGame(
    createGame({ seed: 'garbage' }),
    [0, 1, 2, 3].map((p) => createBasicBot(p, 'garbage')),
    {
      onStep: (s) => {
        if (s.actionCount % 23 === 0) snapshots.push(s);
      },
    },
  );

  const types = [
    'BUILD_SETTLEMENT', 'BUILD_ROAD', 'BUILD_CITY', 'BUY_DEV_CARD', 'PLAY_WARDEN', 'PLAY_PATHFINDERS',
    'PLAY_WINDFALL', 'PLAY_EMBARGO', 'ROLL_DICE', 'DISCARD', 'MOVE_ROBBER', 'MARITIME_TRADE', 'OFFER_TRADE',
    'RESPOND_TRADE', 'COUNTER_TRADE', 'CONFIRM_TRADE', 'CANCEL_TRADE', 'END_TURN', 'NOT_A_THING',
  ];
  const junkValue = fc.oneof(fc.integer({ min: -3, max: 80 }), fc.string(), fc.constant(null), fc.double(), fc.constantFrom(...RESOURCES));
  const junkBag = fc.oneof(fc.dictionary(fc.constantFrom(...RESOURCES, 'gold'), fc.integer({ min: -2, max: 5 })), junkValue);
  const junkAction = fc.record({
    type: fc.constantFrom(...types),
    playerId: fc.integer({ min: -1, max: 5 }),
    vertexId: junkValue,
    edgeId: junkValue,
    hexId: junkValue,
    victimId: fc.option(fc.integer({ min: -1, max: 5 })),
    resource: junkValue,
    resources: fc.oneof(fc.array(junkValue, { maxLength: 3 }), junkBag),
    give: fc.oneof(junkBag, fc.constantFrom(...RESOURCES)),
    get: fc.oneof(junkBag, fc.constantFrom(...RESOURCES)),
    tradeId: junkValue,
    partnerId: junkValue,
    response: fc.constantFrom('accept', 'decline', 'maybe'),
  });

  it('never throws, never mutates, and anything accepted keeps the state valid', () => {
    expect(snapshots.length).toBeGreaterThan(5);
    fc.assert(
      fc.property(fc.nat(), junkAction, (i, raw) => {
        const state = snapshots[i % snapshots.length]!;
        const before = JSON.stringify(state);
        const r = applyAction(state, raw as unknown as Action);
        expect(JSON.stringify(state)).toBe(before);
        if (r.ok) expect(checkInvariants(r.state)).toEqual([]);
      }),
      { numRuns: 3000 },
    );
  });
});
