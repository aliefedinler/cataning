import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { CameraView, CameraViewRequest } from '../render';

/**
 * Camera presets for any screen with the island on it. `look('top')` or
 * `look('table')` asks the camera to glide there; asking again re-frames.
 * `T` and `V` do the same unless the player is typing.
 */
export function useCameraView(): { view: CameraViewRequest | undefined; look: (kind: CameraView) => void } {
  const [view, setView] = useState<CameraViewRequest | undefined>(undefined);
  const look = useCallback((kind: CameraView) => setView((v) => ({ kind, n: (v?.n ?? 0) + 1 })), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 't') look('top');
      else if (k === 'v') look('table');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [look]);
  return { view, look };
}

/** The top-view and table-view buttons (plus anything else that belongs in the column, like the mute button). */
export function CameraButtons({ look, className = '', children }: { look: (kind: CameraView) => void; className?: string; children?: ReactNode }) {
  return (
    <div className={`view-btns ${className}`.trim()} role="group" aria-label="Camera">
      <button type="button" aria-label="Top view (T)" title="Top view (T)" onClick={() => look('top')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 4l7 4v8l-7 4-7-4V8z" />
          <circle cx="12" cy="12" r="1.6" />
        </svg>
      </button>
      <button type="button" aria-label="Table view (V)" title="Table view (V)" onClick={() => look('table')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 15l8-5 8 5-8 5z" />
          <path d="M12 3v5M9.5 5.5L12 8l2.5-2.5" />
        </svg>
      </button>
      {children}
    </div>
  );
}

/**
 * Keeps the island clear of the setup panel: the panel's width (CSS pixels) as
 * a left inset, when it leaves enough room beside it (on a phone it covers the
 * screen, and the island just shows behind it).
 */
export function usePanelInset(selector: string, hidden: boolean): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (hidden) {
      setLeft(0);
      return;
    }
    const measure = () => {
      const el = document.querySelector(selector);
      const r = el?.getBoundingClientRect();
      setLeft(r && r.right < window.innerWidth * 0.6 ? Math.round(r.right + 8) : 0);
    };
    measure();
    const again = setTimeout(measure, 300);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(again);
      window.removeEventListener('resize', measure);
    };
  }, [selector, hidden]);
  return left;
}
