/**
 * The island's sky and weather, as pure functions of time. The 3D scene and
 * the sound both read from here, so the rain you see is the rain you hear.
 * Nothing here touches the game rules: it is scenery, the same for everyone
 * at the same moment, and needs no syncing online.
 */

/** Seconds for a full day. Most of it is daylight; night is short and stays readable. */
export const DAY_SECONDS = 480;
/** Where in the day a fresh page starts (0 = midnight, 0.5 = noon): mid-morning. */
export const START_PHASE = 0.34;

export type RGB = [number, number, number];

export interface Sky {
  /** 0 = midnight, 0.5 = noon. */
  phase: number;
  /** 0 by day, 1 at full night. Lamps and windows follow this. */
  night: number;
  /** Direction toward the main light (the sun, or the moon at night), normalized. */
  lightDir: [number, number, number];
  lightColor: RGB;
  lightIntensity: number;
  hemiSky: RGB;
  hemiGround: RGB;
  hemiIntensity: number;
  /** Background gradient, top and bottom. */
  backTop: RGB;
  backBottom: RGB;
  /** Multiplies the ocean's colors. */
  water: RGB;
}

export interface Weather {
  /** 0..1 each. */
  cloud: number;
  rain: number;
  /** Falling snow. */
  snow: number;
  wind: number;
  fog: number;
  /** How cold it feels: villagers shiver and their breath shows. */
  cold: number;
}

export interface WorldState {
  sky: Sky;
  weather: Weather;
}

export interface WorldOptions {
  /** false: always the start-of-game daylight. */
  cycle: boolean;
  /** false: always clear. */
  weather: boolean;
}

const hex = (h: number): RGB => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const smooth = (k: number) => k * k * (3 - 2 * k);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

interface Key {
  at: number;
  light: RGB;
  intensity: number;
  hemiSky: RGB;
  hemiGround: RGB;
  hemi: number;
  top: RGB;
  bottom: RGB;
  water: RGB;
}

// Keyframes through the day. Night is moonlit blue, bright enough to play by.
const NIGHT: Omit<Key, 'at'> = {
  light: hex(0xa9bcff),
  intensity: 0.7,
  hemiSky: hex(0x7484c8),
  hemiGround: hex(0x30344e),
  hemi: 0.9,
  top: hex(0x1f2747),
  bottom: hex(0x3d3a5c),
  water: [0.38, 0.45, 0.7],
};
const DAY: Omit<Key, 'at'> = {
  light: hex(0xfff0d6),
  intensity: 2.3,
  hemiSky: hex(0xfff1d8),
  hemiGround: hex(0x6c7d58),
  hemi: 1.35,
  top: hex(0xf3e8d4),
  bottom: hex(0xd8c3a0),
  water: [1, 1, 1],
};
const GOLD: Omit<Key, 'at'> = {
  light: hex(0xffc58a),
  intensity: 2.0,
  hemiSky: hex(0xffd9b0),
  hemiGround: hex(0x6a5a4a),
  hemi: 1.2,
  top: hex(0xf6d6b0),
  bottom: hex(0xd9a77e),
  water: [1, 0.9, 0.82],
};
const DUSK: Omit<Key, 'at'> = {
  light: hex(0xff9a7a),
  intensity: 1.1,
  hemiSky: hex(0xc79ab8),
  hemiGround: hex(0x4a4058),
  hemi: 1.05,
  top: hex(0x7b6a9a),
  bottom: hex(0xc58f8a),
  water: [0.78, 0.72, 0.85],
};
const KEYS: Key[] = [
  { at: 0.0, ...NIGHT },
  { at: 0.18, ...NIGHT },
  { at: 0.23, ...DUSK }, // dawn
  { at: 0.29, ...GOLD },
  { at: 0.36, ...DAY },
  { at: 0.66, ...DAY },
  { at: 0.74, ...GOLD },
  { at: 0.8, ...DUSK },
  { at: 0.86, ...NIGHT },
  { at: 1.0, ...NIGHT },
];

/** The sky at a point in the day (0..1, 0 = midnight). */
export function skyAt(phase: number): Sky {
  const p = ((phase % 1) + 1) % 1;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1]!.at <= p) i++;
  const a = KEYS[i]!;
  const b = KEYS[i + 1]!;
  const k = smooth(clamp01((p - a.at) / (b.at - a.at)));
  // Night: 1 from late dusk to early dawn, easing in and out.
  const night = p < 0.5 ? 1 - smooth(clamp01((p - 0.18) / 0.08)) : smooth(clamp01((p - 0.78) / 0.08));
  // The sun crosses from east (+x) at dawn, high at noon, to west at dusk. At night the
  // moon takes over from the other side, a little lower.
  const sunAngle = ((p - 0.25) / 0.5) * Math.PI; // 0 at dawn, PI at dusk
  const sun: [number, number, number] = [Math.cos(sunAngle) * 0.75, 0.35 + Math.sin(Math.max(0, Math.min(Math.PI, sunAngle))) * 0.9, 0.45];
  const moonAngle = sunAngle - Math.PI;
  const moon: [number, number, number] = [Math.cos(moonAngle) * 0.6, 0.6 + Math.sin(Math.max(0, Math.min(Math.PI, moonAngle))) * 0.5, 0.5];
  const d = night > 0.5 ? moon : sun;
  const len = Math.hypot(...d);
  return {
    phase: p,
    night,
    lightDir: [d[0] / len, d[1] / len, d[2] / len],
    lightColor: mix(a.light, b.light, k),
    // Dip the light while it hands over from sun to moon, so the jump in direction isn't seen.
    lightIntensity: (a.intensity + (b.intensity - a.intensity) * k) * (1 - 0.85 * (1 - Math.abs(night - 0.5) * 2)),
    hemiSky: mix(a.hemiSky, b.hemiSky, k),
    hemiGround: mix(a.hemiGround, b.hemiGround, k),
    hemiIntensity: a.hemi + (b.hemi - a.hemi) * k,
    backTop: mix(a.top, b.top, k),
    backBottom: mix(a.bottom, b.bottom, k),
    water: mix(a.water, b.water, k),
  };
}

/** Seconds per weather spell. Each spell is clear, breezy, misty, rainy or snowy. */
export const SPELL_SECONDS = 150;
/** Seconds to blend from one spell to the next: weather drifts in, it never switches. */
export const BLEND = 40;

function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export const CLEAR: Weather = { cloud: 0, rain: 0, snow: 0, wind: 0.15, fog: 0, cold: 0 };
const KEYS_W = Object.keys(CLEAR) as (keyof Weather)[];

/** The weather of one spell. The first spell of a visit is always clear. */
export function spell(index: number, seed = 0): Weather {
  if (index <= 0) return CLEAR;
  const r = hash(index * 7919 + seed);
  const strength = hash(index * 31 + seed + 1);
  if (r < 0.46) return CLEAR;
  if (r < 0.6) return { ...CLEAR, cloud: 0.4, wind: 0.7, cold: 0.2 }; // breezy
  if (r < 0.7) return { ...CLEAR, cloud: 0.3, wind: 0.05, fog: 0.8, cold: 0.3 }; // mist
  if (r < 0.86) return { ...CLEAR, cloud: 0.9, rain: 0.6 + strength * 0.4, wind: 0.55, fog: 0.25, cold: 0.45 }; // shower
  return { ...CLEAR, cloud: 0.8, snow: 0.6 + strength * 0.4, wind: 0.3, fog: 0.35, cold: 1 }; // snow
}

function lerpWeather(a: Weather, b: Weather, k: number): Weather {
  const out = { ...a };
  for (const key of KEYS_W) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}

/** Weather at `t` seconds into the visit: spells, blended at their edges. */
export function weatherAt(t: number, seed = 0): Weather {
  const i = Math.floor(t / SPELL_SECONDS);
  const into = t - i * SPELL_SECONDS;
  const now = spell(i, seed);
  if (into > BLEND) return now;
  return lerpWeather(spell(i - 1, seed), now, smooth(into / BLEND));
}

/** Rain, snow and cloud mute the light and grey the colors; cold days turn the light blue-white. */
function overcast(sky: Sky, w: Weather): Sky {
  const g = w.cloud * 0.55 + w.rain * 0.25 + w.snow * 0.1;
  if (g <= 0) return sky;
  const grey = (c: RGB): RGB => {
    const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
    return mix(c, [l, l, l * 1.04], g * 0.7);
  };
  const chill = (c: RGB): RGB => mix(c, [c[0] * 0.92, c[1] * 0.97, Math.min(1, c[2] * 1.08)], w.cold);
  return {
    ...sky,
    lightIntensity: sky.lightIntensity * (1 - g * 0.6),
    lightColor: chill(grey(sky.lightColor)),
    hemiSky: grey(sky.hemiSky),
    hemiIntensity: sky.hemiIntensity * (1 + g * 0.15),
    backTop: mix(grey(sky.backTop), [0.62, 0.64, 0.68], g * 0.4),
    backBottom: grey(sky.backBottom),
    water: mix(sky.water, [0.82, 0.86, 0.9], g * 0.5),
  };
}

/** Everything about the world at `t` seconds into the visit. */
export function worldAt(t: number, opts: WorldOptions = { cycle: true, weather: true }, seed = 0): WorldState {
  const phase = opts.cycle ? START_PHASE + t / DAY_SECONDS : START_PHASE;
  const weather = opts.weather ? weatherAt(t, seed) : CLEAR;
  return { sky: overcast(skyAt(phase), weather), weather };
}

/** Phase of the day the opening flight is lit by: the low, warm sun of early morning. */
export const CINEMATIC_PHASE = 0.315;

/**
 * The opening flight's world: low golden sun, a light breeze, and an outdoor
 * sky (blue overhead, warm haze at the horizon) instead of the tabletop's
 * plain backdrop. The sun is a little stronger against the sky light, for
 * deeper shadows.
 */
export function cinematicWorld(): WorldState {
  const weather: Weather = { ...CLEAR, wind: 0.3 };
  const sky = skyAt(CINEMATIC_PHASE);
  return {
    sky: { ...sky, lightIntensity: sky.lightIntensity * 1.15, hemiIntensity: sky.hemiIntensity * 0.85, backTop: hex(0x86aed6), backBottom: hex(0xf2d7b4) },
    weather,
  };
}

/** Blend two world states (`k` = 0 gives `a`). Used to ease the scene into a new state, so nothing ever jumps. */
export function blendWorld(a: WorldState, b: WorldState, k: number): WorldState {
  const s = a.sky;
  const t = b.sky;
  const n = (x: number, y: number) => x + (y - x) * k;
  const d: [number, number, number] = [n(s.lightDir[0], t.lightDir[0]), n(s.lightDir[1], t.lightDir[1]), n(s.lightDir[2], t.lightDir[2])];
  const len = Math.hypot(...d) || 1;
  return {
    sky: {
      phase: t.phase,
      night: n(s.night, t.night),
      lightDir: [d[0] / len, d[1] / len, d[2] / len],
      lightColor: mix(s.lightColor, t.lightColor, k),
      lightIntensity: n(s.lightIntensity, t.lightIntensity),
      hemiSky: mix(s.hemiSky, t.hemiSky, k),
      hemiGround: mix(s.hemiGround, t.hemiGround, k),
      hemiIntensity: n(s.hemiIntensity, t.hemiIntensity),
      backTop: mix(s.backTop, t.backTop, k),
      backBottom: mix(s.backBottom, t.backBottom, k),
      water: mix(s.water, t.water, k),
    },
    weather: lerpWeather(a.weather, b.weather, k),
  };
}

/**
 * Move `current` toward `target` over time, taking about `rise` seconds to go up
 * and `fall` seconds to come down. The ground gets wet quickly and dries slowly;
 * snow settles over a minute and takes longer to melt.
 */
export function approach(current: number, target: number, dt: number, rise: number, fall: number): number {
  const tau = target > current ? rise : fall;
  return current + (target - current) * (1 - Math.exp(-dt / Math.max(1e-3, tau)));
}

/** What the weather has left on the ground: wetness from rain, settled snow. 0..1 each. */
export interface Ground {
  wet: number;
  snow: number;
}

/** One step of the ground's memory of the weather. */
export function groundStep(g: Ground, w: Weather, dt: number): Ground {
  return {
    wet: approach(g.wet, Math.min(1, w.rain * 1.3), dt, 12, 50),
    // Rain washes snow away faster than sun alone.
    snow: approach(g.snow, Math.min(1, w.snow * 1.25), dt, 30, 70 - w.rain * 45),
  };
}

/**
 * The shared clock: seconds since the page loaded. Both the scene and the sound
 * read it, so they agree. `skip` jumps it ahead (used by the dev console).
 */
const origin = typeof performance === 'undefined' ? 0 : performance.now();
let offset = 0;
export function worldTime(): number {
  const now = typeof performance === 'undefined' ? 0 : performance.now();
  return (now - origin) / 1000 + offset;
}
export function skipWorldTime(seconds: number): void {
  offset += seconds;
}
