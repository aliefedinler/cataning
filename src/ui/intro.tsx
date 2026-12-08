import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { IntroEvents } from '../render';

/**
 * The opening flight, as the title screen sees it: whether it plays, the
 * letterbox, the caption for each terrain, the title as the camera climbs
 * away, and skipping (any key, a click, the Skip button).
 *
 * It plays once per page load. `?intro=0` turns it off and `?intro=1` forces
 * it; people who ask their system for reduced motion don't get it.
 */
const ON_LOAD = (() => {
  if (typeof window === 'undefined') return false;
  const q = new URLSearchParams(window.location.search).get('intro');
  if (q === '0') return false;
  if (q === '1') return true;
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
})();
let played = false;

/** How long the screen goes dark when the flight is skipped, and how long it takes to come back. */
const SKIP_OUT = 380;
const SKIP_IN = 650;
/** From landing on the table view to the setup panel appearing (the letterbox opens meanwhile). */
const LAND = 1000;

type Phase = 'fly' | 'land' | 'skip';

export function useIntro(): { playing: boolean; events: IntroEvents | null; overlay: ReactNode } {
  const [playing, setPlaying] = useState(() => ON_LOAD && !played);
  const [phase, setPhase] = useState<Phase>('fly');
  const [caption, setCaption] = useState<string | null>(null);
  // The last caption stays in place while it fades out.
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (caption) setShown(caption);
  }, [caption]);
  const [title, setTitle] = useState(false);
  const [veil, setVeil] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), []);
  const later = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms));

  const finish = useCallback(() => {
    played = true;
    setPlaying(false);
  }, []);
  // The phase also lives in a ref: the handlers below must act once, not once per render.
  const current = useRef<Phase>('fly');
  const go = (p: Phase) => {
    current.current = p;
    setPhase(p);
  };
  const land = useCallback(() => {
    if (current.current !== 'fly') return;
    go('land');
    later(LAND, finish);
  }, [finish]);
  const skip = useCallback(() => {
    if (current.current !== 'fly') return;
    go('skip');
    setVeil(true);
    later(SKIP_OUT, () => {
      finish();
      later(SKIP_IN, () => setVeil(false));
    });
  }, [finish]);

  // Any key or click skips (the flight has no controls of its own).
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;
      skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing, skip]);

  const events = useMemo<IntroEvents | null>(() => (playing ? { onCaption: setCaption, onFinale: () => setTitle(true), onDone: land } : null), [playing, land]);

  const [name, resource] = (shown ?? '').split(' · ');
  const overlay = (
    <>
      {playing && (
        <div className={`intro ${phase}`} onPointerDown={skip} onWheel={skip} aria-label="Opening flight over the island. Press any key to skip.">
          <div className="intro-bar intro-bar-top" />
          <div className="intro-bar intro-bar-bottom" />
          <div className={`intro-caption ${caption ? 'on' : ''}`} aria-live="polite">
            {shown && (
              <>
                <span className="intro-name">{name}</span>
                {resource && <span className="intro-resource">{resource}</span>}
              </>
            )}
          </div>
          <div className={`intro-title ${title ? 'on' : ''}`}>
            <h1>CATANing</h1>
            <p>A living tabletop island</p>
          </div>
          <button
            type="button"
            className="intro-skip"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              skip();
            }}
          >
            Skip <span aria-hidden="true">›</span>
          </button>
          <div className="intro-fade-in" />
        </div>
      )}
      <div className={`intro-veil ${veil ? 'on' : ''}`} />
    </>
  );
  return { playing, events, overlay };
}
