import { describe, expect, it } from 'vitest';
import { createGame, getPlayerView, type Building, type PlayerView } from '../../engine';
import { pointTerms, roadTarget } from '../score';

const base = getPlayerView(createGame({ seed: 't', layout: 'fixed', playerCount: 4, firstPlayer: 0 }), 0);

/** A view of player 0's table, changed by hand. */
function view(edit: (v: PlayerView) => void): PlayerView {
  const v: PlayerView = structuredClone(base);
  edit(v);
  return v;
}
const build = (v: PlayerView, owner: number, kind: Building['kind'], at: number) => {
  v.buildings[at] = { owner, kind };
};
const roads = (v: PlayerView, lengths: number[]) => lengths.forEach((n, p) => (v.players[p]!.longestRoad = n));

describe('point breakdown', () => {
  it('adds up buildings and awards to the total shown', () => {
    const v = view((d) => {
      build(d, 1, 'settlement', 0);
      build(d, 1, 'settlement', 10);
      build(d, 1, 'city', 20);
      d.awards.road = 1;
      d.players[1]!.publicVictoryPoints = 6;
    });
    const terms = pointTerms(v, 1);
    expect(terms).toEqual([
      { kind: 'settlements', count: 2, points: 2 },
      { kind: 'cities', count: 1, points: 2 },
      { kind: 'road', count: 1, points: 2 },
    ]);
    expect(terms.reduce((s, t) => s + (t.points ?? 0), 0)).toBe(v.players[1]!.publicVictoryPoints);
  });

  it('shows your own Monuments, but only a question mark for an opponent’s unplayed cards', () => {
    const v = view((d) => {
      build(d, 0, 'settlement', 0);
      d.me!.devCards.monument = 1;
      d.me!.newDevCards.monument = 1;
      d.players[2]!.devCardCount = 3;
      d.awards.army = 2;
    });
    expect(pointTerms(v, 0)).toEqual([
      { kind: 'settlements', count: 1, points: 1 },
      { kind: 'monuments', count: 2, points: 2 },
    ]);
    expect(pointTerms(v, 2)).toEqual([
      { kind: 'army', count: 1, points: 2 },
      { kind: 'hidden', count: 3, points: null },
    ]);
  });

  it('agrees with the engine’s own totals for every player in a real game', () => {
    let state = createGame({ seed: 'sum', layout: 'random', playerCount: 4 });
    state = structuredClone(state);
    state.buildings[3] = { owner: 0, kind: 'city' };
    state.buildings[30] = { owner: 2, kind: 'settlement' };
    state.awards.road = 2;
    state.awards.army = 0;
    for (let viewer = 0; viewer < 4; viewer++) {
      const v = getPlayerView(state, viewer);
      for (const p of v.players) {
        const known = pointTerms(v, p.id).reduce((s, t) => s + (t.points ?? 0), 0);
        expect(known).toBe(p.id === viewer ? v.me!.victoryPoints : p.publicVictoryPoints);
      }
    }
  });
});

describe('Grand Route target', () => {
  it('needs the minimum of 5 while nobody holds it', () => {
    expect(roadTarget(view((d) => roads(d, [2, 4, 3, 0])))).toBe(5);
  });

  it('needs one more than the holder: a tie is not enough', () => {
    expect(
      roadTarget(
        view((d) => {
          roads(d, [6, 6, 3, 0]);
          d.awards.road = 0;
        }),
      ),
    ).toBe(7);
  });

  it('needs one more than the longest when tied players left it with nobody', () => {
    expect(roadTarget(view((d) => roads(d, [6, 6, 3, 0])))).toBe(7);
  });
});
