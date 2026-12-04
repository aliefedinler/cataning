import { create } from 'zustand';
import type { HexId } from '../engine';
import { detectQuality, isQuality, type Quality } from '../render';

export type Layout = 'random' | 'fixed';

interface BoardViewState {
  seed: string;
  layout: Layout;
  quality: Quality;
  hovered: HexId | null;
  uiHidden: boolean;
  setSeed(seed: string): void;
  setLayout(layout: Layout): void;
  setQuality(quality: Quality): void;
  setHovered(hex: HexId | null): void;
  toggleUi(): void;
  newIsland(): void;
}

const WORDS = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Short random seed for "new island". UI only: game randomness stays in the engine RNG. */
export function randomSeed(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => WORDS[b % WORDS.length]).join('');
}

function fromUrl() {
  const p = new URLSearchParams(location.search);
  const quality = p.get('quality');
  return {
    seed: p.get('seed') || randomSeed(),
    layout: (p.get('layout') === 'fixed' ? 'fixed' : 'random') as Layout,
    quality: isQuality(quality) ? quality : detectQuality(),
    uiHidden: p.get('ui') === '0',
  };
}

export const useBoardView = create<BoardViewState>((set) => ({
  ...fromUrl(),
  hovered: null,
  setSeed: (seed) => set({ seed: seed.trim() || randomSeed(), hovered: null }),
  setLayout: (layout) => set({ layout, hovered: null }),
  setQuality: (quality) => set({ quality }),
  setHovered: (hovered) => set((s) => (s.hovered === hovered ? s : { hovered })),
  toggleUi: () => set((s) => ({ uiHidden: !s.uiHidden })),
  newIsland: () => set({ seed: randomSeed(), layout: 'random', hovered: null }),
}));

// Keep the address bar in sync so a board can be shared or reloaded.
useBoardView.subscribe((s, prev) => {
  if (s.seed === prev.seed && s.layout === prev.layout && s.quality === prev.quality) return;
  const p = new URLSearchParams(location.search);
  p.set('seed', s.seed);
  p.set('layout', s.layout);
  p.set('quality', s.quality);
  history.replaceState(null, '', `${location.pathname}?${p.toString()}`);
});
