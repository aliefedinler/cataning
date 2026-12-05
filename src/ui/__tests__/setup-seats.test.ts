import { describe, expect, it } from 'vitest';
import { defaultSeats, parseSetup } from '../setup-seats';

describe('remembered table', () => {
  it('reads back names, bots, levels and pictures', () => {
    const seats = defaultSeats();
    seats[0] = { ...seats[0]!, name: 'Ada', avatar: { kind: 'icon', icon: 'anchor' } };
    const back = parseSetup(JSON.stringify({ seats, count: 3 }));
    expect(back?.count).toBe(3);
    expect(back?.seats[0]).toEqual({ kind: 'human', name: 'Ada', level: 'medium', avatar: { kind: 'icon', icon: 'anchor' } });
    expect(back?.seats[2]?.kind).toBe('bot');
  });

  it('ignores broken data and unsafe pictures', () => {
    expect(parseSetup('nope')).toBeNull();
    expect(parseSetup(JSON.stringify({ seats: [1, 2] }))).toBeNull();
    const seats = defaultSeats().map((s) => ({ ...s, avatar: { kind: 'photo', src: 'https://tracker.example/x.png' } }));
    expect(parseSetup(JSON.stringify({ seats, count: 4 }))?.seats.every((s) => !s.avatar)).toBe(true);
  });
});
