import { useEffect, useRef, useState } from 'react';
import type { ViewInsets } from '../render';

/**
 * How much of the screen the top bar (and, on an upright phone, the row of
 * players) and the bottom panel (hand and build buttons) cover, so the
 * camera frames the island in the space between them.
 * The bottom only ever grows while the same panels are up: the build buttons
 * come and go every turn, and the camera should not jump each time.
 */
export function useHudInsets(uiHidden: boolean, showHand: boolean): ViewInsets {
  const [insets, setInsets] = useState<ViewInsets>({ top: 0, bottom: 0 });
  const most = useRef(0);
  useEffect(() => {
    most.current = 0;
    if (uiHidden) {
      setInsets({ top: 0, bottom: 0 });
      return;
    }
    const measure = () => {
      const h = window.innerHeight;
      const topEl = document.querySelector('.topbar');
      const bottomEl = showHand ? document.querySelector('.bottom') : null;
      // On an upright phone the players sit in a row under the top bar: frame below them too.
      const playersEl = document.querySelector('.players');
      const row = playersEl && playersEl.getBoundingClientRect().width > window.innerWidth / 2 ? playersEl : null;
      const top = Math.round(Math.max(topEl?.getBoundingClientRect().bottom ?? 0, row?.getBoundingClientRect().bottom ?? 0) + 6);
      const bottom = bottomEl ? Math.round(h - bottomEl.getBoundingClientRect().top + 6) : 0;
      most.current = Math.max(most.current, bottom);
      setInsets((old) => (old.top === top && old.bottom === most.current ? old : { top, bottom: most.current }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const sel of ['.topbar', '.players', '.bottom']) {
      const el = document.querySelector(sel);
      if (el) ro.observe(el);
    }
    const onResize = () => {
      most.current = 0; // a new window shape: measure afresh
      measure();
    };
    window.addEventListener('resize', onResize);
    // The panels render a moment after the game screen; look again shortly.
    const again = setTimeout(measure, 300);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      clearTimeout(again);
    };
  }, [uiHidden, showHand]);
  return insets;
}
