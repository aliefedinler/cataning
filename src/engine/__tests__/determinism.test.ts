import { describe, expect, it } from 'vitest';
import { createBasicBot } from '../../ai/basic-bot';
import { runGame } from '../../ai/runner';
import { applyAction } from '../actions';
import { createGame } from '../create';
import { replay } from '../replay';

describe('determinism', () => {
  it('creates identical games from identical seeds', () => {
    expect(JSON.stringify(createGame({ seed: 7 }))).toBe(JSON.stringify(createGame({ seed: 7 })));
    expect(JSON.stringify(createGame({ seed: 7 }))).not.toBe(JSON.stringify(createGame({ seed: 8 })));
  });

  it('replays a whole game from seed + actions to the same final state', () => {
    const options = { seed: 'replay-me', playerCount: 4 as const };
    const played = runGame(
      createGame(options),
      [0, 1, 2, 3].map((p) => createBasicBot(p, 'replay')),
    );
    expect(played.finished).toBe(true);
    const again = replay(options, played.actions);
    expect(JSON.stringify(again.state)).toBe(JSON.stringify(played.state));
  });

  it('keeps state plain JSON: a round trip changes nothing and play continues', () => {
    const s = createGame({ seed: 'json', firstPlayer: 0 });
    const copy = JSON.parse(JSON.stringify(s)) as typeof s;
    expect(copy).toEqual(s);
    const a = applyAction(s, { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: 10 });
    const b = applyAction(copy, { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: 10 });
    expect(a.ok && b.ok && JSON.stringify(a.state)).toBe(b.ok && JSON.stringify(b.state));
  });

  it('never mutates the input state', () => {
    const s = createGame({ seed: 'pure', firstPlayer: 0 });
    const before = JSON.stringify(s);
    applyAction(s, { type: 'BUILD_SETTLEMENT', playerId: 0, vertexId: 10 });
    applyAction(s, { type: 'BUILD_SETTLEMENT', playerId: 1, vertexId: 10 });
    expect(JSON.stringify(s)).toBe(before);
  });

  it('throws a clear error when a replay log is invalid', () => {
    expect(() => replay({ seed: 1, firstPlayer: 0 }, [{ type: 'ROLL_DICE', playerId: 0 }])).toThrow(/action 0/);
  });
});
