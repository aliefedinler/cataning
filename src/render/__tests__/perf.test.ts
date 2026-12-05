import { describe, expect, it } from 'vitest';
import { FrameWatch } from '../perf';

const run = (w: FrameWatch, fps: number, seconds: number) => {
  let fired = 0;
  for (let t = 0; t < seconds; t += 1 / fps) if (w.frame(1 / fps)) fired++;
  return fired;
};

describe('frame watch', () => {
  it('stays quiet at a good frame rate', () => {
    expect(run(new FrameWatch(), 60, 60)).toBe(0);
  });

  it('asks to lower quality after a steady low frame rate, not during warm-up', () => {
    const w = new FrameWatch();
    expect(run(w, 20, 5)).toBe(0); // warm-up
    expect(run(w, 20, 7)).toBe(1);
  });

  it('ignores one slow window (a hiccup) and long pauses', () => {
    const w = new FrameWatch();
    run(w, 60, 6);
    expect(run(w, 20, 3.2)).toBe(0);
    expect(run(w, 60, 3.2)).toBe(0);
    for (let i = 0; i < 50; i++) expect(w.frame(2)).toBe(false); // hidden tab
  });
});
