/**
 * Sound for the game: procedural effects and ambience, played from the event
 * log (cues.ts) so any client, local or networked, sounds the same.
 * Nothing here imports React, the render layer or the UI.
 */
import type { Cue } from './cues';
import { parseSettings, SOUND_KEY, type SoundSettings } from './settings';
import { Synth } from './synth';

export { cuesFor, type Cue, type SoundId } from './cues';
export { DEFAULT_SOUND, parseSettings, type SoundSettings } from './settings';

const synth = new Synth();
let settings: SoundSettings = parseSettings(typeof localStorage === 'undefined' ? null : localStorage.getItem(SOUND_KEY));
const listeners = new Set<() => void>();

function apply() {
  synth.setLevel(settings.volume, settings.muted);
  synth.setAmbience(settings.ambience && !settings.muted);
}

export const sound = {
  get settings(): SoundSettings {
    return settings;
  },
  update(patch: Partial<SoundSettings>): void {
    settings = { ...settings, ...patch };
    try {
      localStorage.setItem(SOUND_KEY, JSON.stringify(settings));
    } catch {
      // Private mode or full storage: the setting still applies for this visit.
    }
    apply();
    for (const l of listeners) l();
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  /** Tells the ambience what the world is doing (0..1 each). */
  setWorld(rain: number, night: number, wind: number, snow = 0): void {
    synth.setWorld(rain, night, wind, snow);
  },
  play(cues: Cue[]): void {
    if (cues.length) synth.play(cues);
  },
  /**
   * Starts audio on the first click or key press (browsers block sound before one),
   * and pauses it while the tab is hidden. Returns a cleanup function.
   */
  install(): () => void {
    if (typeof window === 'undefined') return () => {};
    const unlock = () => {
      if (synth.unlock()) apply();
    };
    const vis = () => synth.ready && synth.suspend(document.hidden);
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      document.removeEventListener('visibilitychange', vis);
    };
  },
};
