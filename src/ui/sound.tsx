import { useEffect, useRef, useSyncExternalStore } from 'react';
import { cuesFor, sound, type SoundSettings } from '../audio';
import type { ClientSnapshot } from '../client';
import type { PlayerId } from '../engine';
import { worldAt, worldTime, type WorldOptions } from '../world';

/** Starts the audio system (on the first click or key) and gives buttons a soft tick. */
export function useSoundSystem(): void {
  useEffect(() => {
    const off = sound.install();
    const tick = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('button')) sound.play([{ sound: 'click', delay: 0 }]);
    };
    window.addEventListener('click', tick, true);
    return () => {
      off();
      window.removeEventListener('click', tick, true);
    };
  }, []);
}

/** Plays the sounds for events that arrive after the game screen opened (a loaded game's history stays quiet). */
export function useGameSounds(snap: ClientSnapshot | null, viewer: PlayerId | null): void {
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (!snap) return;
    const last = snap.events.at(-1)?.seq ?? 0;
    if (seen.current === null) {
      seen.current = last;
      return;
    }
    const since = seen.current;
    const fresh = snap.events.filter((e) => e.seq > since).map((e) => e.event);
    seen.current = Math.max(since, last);
    sound.play(cuesFor(fresh, viewer));
    // Only new events matter, and they always come with a new version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap?.version]);
}

/** Keeps the ambience in step with the weather and time of day on screen (checked once a second). */
export function useWorldSound(options: WorldOptions): void {
  const { cycle, weather } = options;
  useEffect(() => {
    const tick = () => {
      const w = worldAt(worldTime(), { cycle, weather });
      sound.setWorld(w.weather.rain, w.sky.night, w.weather.wind, w.weather.snow);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [cycle, weather]);
}

export function useSoundSettings(): SoundSettings {
  return useSyncExternalStore(sound.subscribe, () => sound.settings);
}

/** Speaker button: mutes and unmutes everything. */
export function MuteButton() {
  const { muted } = useSoundSettings();
  const label = muted ? 'Sound off (M)' : 'Sound on (M)';
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={muted} onClick={() => sound.update({ muted: !muted })}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
        {muted ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11" />}
      </svg>
    </button>
  );
}

/** Volume and ambience controls for the menu. */
export function SoundControls() {
  const s = useSoundSettings();
  return (
    <>
      <div className="row sound-row">
        <span className="label">Sound</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.muted ? 0 : s.volume}
          aria-label="Volume"
          onChange={(e) => sound.update({ volume: Number(e.target.value), muted: Number(e.target.value) === 0 })}
        />
        <button type="button" aria-pressed={s.muted} className={s.muted ? 'on' : ''} onClick={() => sound.update({ muted: !s.muted })}>
          {s.muted ? 'Muted' : 'Mute'}
        </button>
      </div>
      <label className="check">
        <input type="checkbox" checked={s.ambience} onChange={(e) => sound.update({ ambience: e.target.checked })} /> Waves and birds
      </label>
    </>
  );
}
