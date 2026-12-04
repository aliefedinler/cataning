import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalClient } from '../local';
import type { Seat } from '../types';

const bots = (n: number): Seat[] => Array.from({ length: n }, (_, i) => ({ kind: 'bot', name: `Bot ${i}` }));

describe('LocalClient', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('plays an all-bot game to the end on its own', () => {
    const c = new LocalClient({ seed: 'client-1', layout: 'random', seats: bots(4), botPace: 0 });
    for (let i = 0; i < 20_000 && c.actor() !== null; i++) vi.runOnlyPendingTimers();
    const s = c.snapshot(null);
    expect(s.view.phase.kind).toBe('ended');
    expect(s.actor).toBeNull();
    c.dispose();
  });

  it('waits for a human seat and refuses moves for bot seats', () => {
    const seats: Seat[] = [{ kind: 'human', name: 'Ada' }, ...bots(2)];
    const c = new LocalClient({ seed: 'client-2', layout: 'fixed', seats, botPace: 0 });
    // Run bots until it is the human's move.
    for (let i = 0; i < 100 && c.actor() !== 0; i++) vi.runOnlyPendingTimers();
    expect(c.actor()).toBe(0);
    const snap = c.snapshot(0);
    expect(snap.legal.actions.length).toBeGreaterThan(0);
    const before = c.version();
    vi.runOnlyPendingTimers();
    expect(c.version()).toBe(before); // nobody moves while the human thinks

    const botMove = c.snapshot(1).legal.actions[0];
    if (botMove) expect(c.dispatch(botMove).ok).toBe(false);
    const mine = snap.legal.actions[0]!;
    expect(c.dispatch(mine)).toEqual({ ok: true });
    expect(c.version()).toBe(before + 1);
    c.dispose();
  });

  it('notifies subscribers and redacts other players’ secrets in events', () => {
    const c = new LocalClient({ seed: 'client-3', layout: 'random', seats: bots(3), botPace: 0 });
    let calls = 0;
    c.subscribe(() => calls++);
    for (let i = 0; i < 3000 && c.actor() !== null; i++) vi.runOnlyPendingTimers();
    expect(calls).toBeGreaterThan(10);
    const bought = c.snapshot(null).events.filter((e) => e.event.type === 'DEV_CARD_BOUGHT');
    for (const e of bought) if (e.event.type === 'DEV_CARD_BOUGHT') expect(e.event.card).toBeNull();
    c.dispose();
  });

  it('saves and restores by replaying actions', () => {
    const c = new LocalClient({ seed: 'client-4', layout: 'random', seats: bots(4), botPace: 0 });
    for (let i = 0; i < 120; i++) vi.runOnlyPendingTimers();
    const saved = c.save();
    const view = c.snapshot(null).view;
    c.dispose();
    const r = LocalClient.restore(JSON.parse(JSON.stringify(saved)));
    expect(r.save().actions.length).toBe(saved.actions.length);
    expect(r.snapshot(null).view).toEqual(view);
    r.dispose();
  });
});
