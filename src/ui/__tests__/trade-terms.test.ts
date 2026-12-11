import { describe, expect, it } from 'vitest';
import { bags } from '../../engine';
import { emptySide, setMode, sideOptions, sideResources, without, type SideDraft } from '../trade-terms';

const all = (b: object): SideDraft => ({ mode: 'all', bag: bags.bag(b) });

describe('putting an offer together', () => {
  it('"all of these" is one bag; empty is nothing', () => {
    expect(sideOptions(emptySide())).toEqual([]);
    expect(sideOptions(all({ wool: 2, grain: 1 }))).toEqual([bags.bag({ wool: 2, grain: 1 })]);
  });
  it('"one of these" is one bag per pick, each of the same count', () => {
    const d: SideDraft = { mode: 'oneOf', picks: ['stone', 'clay'], count: 2, any: false };
    expect(sideOptions(d)).toEqual([bags.bag({ clay: 2 }), bags.bag({ stone: 2 })]);
  });
  it('"anything" covers every resource the other side does not use', () => {
    const any: SideDraft = { mode: 'oneOf', picks: [], count: 1, any: true };
    expect(sideResources(any, all({ wool: 1 }))).toEqual(['timber', 'clay', 'grain', 'stone']);
    expect(sideOptions(any, all({ wool: 1, grain: 1 }))).toHaveLength(3);
  });
  it('switching modes keeps the picks', () => {
    const one = setMode(all({ wool: 2, grain: 1 }), 'oneOf');
    expect(one).toEqual({ mode: 'oneOf', picks: ['wool', 'grain'], count: 2, any: false });
    expect(setMode(one, 'all')).toEqual(all({ wool: 2, grain: 2 }));
  });
  it('moving a resource to the other side takes it off this one', () => {
    expect(without(all({ wool: 2, grain: 1 }), 'wool')).toEqual(all({ grain: 1 }));
    expect(without({ mode: 'oneOf', picks: ['wool', 'grain'], count: 1, any: false }, 'wool')).toMatchObject({ picks: ['grain'] });
  });
});
