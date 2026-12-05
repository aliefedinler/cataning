import { describe, expect, it } from 'vitest';
import { approach, blendWorld, DAY_SECONDS, groundStep, SPELL_SECONDS, skyAt, spell, START_PHASE, weatherAt, worldAt, type Ground } from '..';

describe('day and night', () => {
  it('noon is day, midnight is night, and the light always comes from above', () => {
    expect(skyAt(0.5).night).toBe(0);
    expect(skyAt(0).night).toBe(1);
    for (let p = 0; p < 1; p += 0.01) {
      const s = skyAt(p);
      expect(s.lightDir[1]).toBeGreaterThan(0.25);
      expect(Math.hypot(...s.lightDir)).toBeCloseTo(1, 6);
      expect(s.night).toBeGreaterThanOrEqual(0);
      expect(s.night).toBeLessThanOrEqual(1);
    }
  });

  it('changes smoothly (no jumps in color between nearby moments)', () => {
    for (let p = 0; p < 1; p += 0.002) {
      const a = skyAt(p);
      const b = skyAt(p + 0.002);
      for (let i = 0; i < 3; i++) expect(Math.abs(a.backTop[i]! - b.backTop[i]!)).toBeLessThan(0.05);
      expect(Math.abs(a.lightIntensity - b.lightIntensity)).toBeLessThan(0.15);
    }
  });

  it('most of the day is daylight, and night is still lit enough to play', () => {
    let dark = 0;
    for (let p = 0; p < 1; p += 0.001) {
      const s = skyAt(p);
      if (s.night > 0.5) dark++;
      expect(s.hemiIntensity).toBeGreaterThan(0.85);
    }
    expect(dark / 1000).toBeLessThan(0.45);
  });

  it('a visit starts in the morning, and "always day" stays there', () => {
    expect(worldAt(0).sky.night).toBe(0);
    expect(worldAt(DAY_SECONDS * 0.5, { cycle: false, weather: true }).sky.phase).toBeCloseTo(START_PHASE, 6);
  });
});

describe('weather', () => {
  it('starts clear and is the same for the same moment', () => {
    expect(weatherAt(5).rain).toBe(0);
    expect(weatherAt(1234.5, 3)).toEqual(weatherAt(1234.5, 3));
  });

  it('has every kind of spell, mostly clear, and rain does not hog the day', () => {
    const kinds = { clear: 0, rain: 0, snow: 0, mist: 0, breeze: 0 };
    for (let i = 1; i <= 400; i++) {
      const w = spell(i);
      if (w.snow > 0) kinds.snow++;
      else if (w.rain > 0) kinds.rain++;
      else if (w.fog > 0.5) kinds.mist++;
      else if (w.wind > 0.5) kinds.breeze++;
      else kinds.clear++;
    }
    expect(kinds.clear).toBeGreaterThan(160);
    for (const n of Object.values(kinds)) expect(n).toBeGreaterThan(10);
    expect(kinds.rain).toBeLessThan(120);
    expect(kinds.snow).toBeLessThan(90);
  });

  it('snow is cold, rain is chilly, clear days are not', () => {
    for (let i = 1; i <= 400; i++) {
      const w = spell(i);
      if (w.snow > 0) expect(w.cold).toBe(1);
      else if (w.rain > 0) expect(w.cold).toBeGreaterThan(0.3);
      else if (w.wind < 0.5 && w.fog < 0.5) expect(w.cold).toBe(0);
      expect(w.rain > 0 && w.snow > 0).toBe(false);
    }
  });

  it('blends between spells instead of switching', () => {
    for (let t = 0; t < SPELL_SECONDS * 20; t += 0.5) {
      const a = weatherAt(t);
      const b = weatherAt(t + 0.5);
      expect(Math.abs(a.rain - b.rain)).toBeLessThan(0.05);
      expect(Math.abs(a.fog - b.fog)).toBeLessThan(0.05);
      expect(Math.abs(a.snow - b.snow)).toBeLessThan(0.03);
      expect(Math.abs(a.cold - b.cold)).toBeLessThan(0.03);
    }
  });

  it('weather off means always clear', () => {
    for (let t = 0; t < SPELL_SECONDS * 30; t += 37) expect(worldAt(t, { cycle: true, weather: false }).weather.rain).toBe(0);
  });
});

describe('easing the scene', () => {
  it('blending world states goes from one to the other, with a unit light direction', () => {
    const a = worldAt(0);
    const b = worldAt(DAY_SECONDS * 0.55); // night
    expect(blendWorld(a, b, 0).sky.night).toBeCloseTo(a.sky.night, 6);
    expect(blendWorld(a, b, 1).sky.night).toBeCloseTo(b.sky.night, 6);
    const mid = blendWorld(a, b, 0.5);
    expect(mid.sky.night).toBeGreaterThan(Math.min(a.sky.night, b.sky.night));
    expect(Math.hypot(...mid.sky.lightDir)).toBeCloseTo(1, 6);
  });

  it('the ground gets wet fast, dries slowly, and snow settles and melts', () => {
    const shower = { ...spell(1), rain: 1, snow: 0 };
    const snowing = { ...spell(1), rain: 0, snow: 1 };
    const clear = { ...spell(1), rain: 0, snow: 0 };
    const run = (g: Ground, w: typeof clear, seconds: number) => {
      for (let t = 0; t < seconds; t += 0.1) g = groundStep(g, w, 0.1);
      return g;
    };
    const wet = run({ wet: 0, snow: 0 }, shower, 30);
    expect(wet.wet).toBeGreaterThan(0.85);
    const drying = run(wet, clear, 30);
    expect(drying.wet).toBeGreaterThan(0.4); // still damp half a minute later
    expect(run(wet, clear, 300).wet).toBeLessThan(0.02);
    const white = run({ wet: 0, snow: 0 }, snowing, 120);
    expect(white.snow).toBeGreaterThan(0.95);
    expect(run(white, clear, 400).snow).toBeLessThan(0.02);
    expect(approach(0, 1, 1e9, 5, 5)).toBeCloseTo(1, 6);
  });
});
