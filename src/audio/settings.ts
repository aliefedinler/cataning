/** The player's sound preferences, kept in localStorage between visits. */
export interface SoundSettings {
  /** 0..1 */
  volume: number;
  muted: boolean;
  /** Waves and birds under the game. */
  ambience: boolean;
}

export const SOUND_KEY = 'hex.sound';
export const DEFAULT_SOUND: SoundSettings = { volume: 0.7, muted: false, ambience: true };

/** Reads saved settings, falling back to defaults for anything missing or broken. */
export function parseSettings(raw: string | null): SoundSettings {
  if (!raw) return { ...DEFAULT_SOUND };
  try {
    const v = JSON.parse(raw) as Partial<SoundSettings>;
    const volume = typeof v.volume === 'number' && Number.isFinite(v.volume) ? Math.min(1, Math.max(0, v.volume)) : DEFAULT_SOUND.volume;
    return {
      volume,
      muted: typeof v.muted === 'boolean' ? v.muted : DEFAULT_SOUND.muted,
      ambience: typeof v.ambience === 'boolean' ? v.ambience : DEFAULT_SOUND.ambience,
    };
  } catch {
    return { ...DEFAULT_SOUND };
  }
}
