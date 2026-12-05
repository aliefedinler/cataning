import { create } from 'zustand';

/** Display preferences, kept between visits. Sound has its own (src/audio). */
export interface Prefs {
  /** The sun moves and night falls. Off: always morning light. */
  dayNight: boolean;
  /** Showers, mist and breezes come and go. */
  weather: boolean;
  /** Drop the quality level by itself if the frame rate stays low. */
  autoQuality: boolean;
}

export const PREFS_KEY = 'hex.prefs';
export const DEFAULT_PREFS: Prefs = { dayNight: true, weather: true, autoQuality: true };

export function parsePrefs(raw: string | null): Prefs {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    const bool = (x: unknown, d: boolean) => (typeof x === 'boolean' ? x : d);
    return {
      dayNight: bool(v.dayNight, DEFAULT_PREFS.dayNight),
      weather: bool(v.weather, DEFAULT_PREFS.weather),
      autoQuality: bool(v.autoQuality, DEFAULT_PREFS.autoQuality),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

// Typed by hand so the tests (which have no DOM types) can import this file.
const page = (globalThis as { window?: { localStorage: { getItem(key: string): string | null } } }).window;
const read = (): Prefs => {
  try {
    return parsePrefs(page ? page.localStorage.getItem(PREFS_KEY) : null);
  } catch {
    return { ...DEFAULT_PREFS }; // storage blocked
  }
};

export const usePrefs = create<Prefs & { set(patch: Partial<Prefs>): void }>((set, get) => ({
  ...read(),
  set: (patch) => {
    set(patch);
    const { dayNight, weather, autoQuality } = get();
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ dayNight, weather, autoQuality }));
    } catch {
      // Storage unavailable: the choice still holds for this visit.
    }
  },
}));
