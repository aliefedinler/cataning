import { create } from 'zustand';
import { LocalClient, type LocalGameOptions, type SavedGame } from '../client';
import type { HexId, PlayerId } from '../engine';
import { detectQuality, isQuality, type Quality } from '../render';

export type Layout = 'random' | 'fixed';
export type BuildMode = 'road' | 'settlement' | 'city';
export type Dialog =
  | { kind: 'trade' }
  | { kind: 'victim'; hex: HexId }
  | { kind: 'windfall' }
  | { kind: 'embargo' }
  | { kind: 'menu' }
  | { kind: 'settings' }
  | { kind: 'help' };

interface Session {
  /** Board shown behind the setup screen. */
  seed: string;
  layout: Layout;
  quality: Quality;
  hovered: HexId | null;
  uiHidden: boolean;

  client: LocalClient | null;
  /** Whose eyes the screen shows. null = spectator (all-bot game). */
  viewer: PlayerId | null;
  /** In pass-and-play, false until the next player confirms they hold the device. */
  revealed: boolean;
  mode: BuildMode | null;
  dialog: Dialog | null;
  error: string | null;
  /** A short friendly message (not an error), shown for a few seconds. */
  notice: string | null;

  setSeed(seed: string): void;
  setLayout(layout: Layout): void;
  setQuality(quality: Quality): void;
  setHovered(hex: HexId | null): void;
  toggleUi(): void;
  newIsland(): void;
  start(options: LocalGameOptions): void;
  resume(saved: SavedGame): void;
  quit(): void;
  setViewer(viewer: PlayerId | null, revealed: boolean): void;
  reveal(): void;
  setMode(mode: BuildMode | null): void;
  open(dialog: Dialog | null): void;
  fail(message: string | null): void;
  note(message: string | null): void;
}

const WORDS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const SAVE_KEY = 'hexgame.save.v1';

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

export function loadSave(): SavedGame | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SavedGame;
    return s && s.version === 1 && Array.isArray(s.actions) ? s : null;
  } catch {
    return null;
  }
}

function firstHuman(c: LocalClient): PlayerId | null {
  const i = c.seats.findIndex((s) => s.kind === 'human');
  return i >= 0 ? i : null;
}

export const useSession = create<Session>((set, get) => ({
  ...fromUrl(),
  hovered: null,
  client: null,
  viewer: null,
  revealed: true,
  mode: null,
  dialog: null,
  error: null,
  notice: null,

  setSeed: (seed) => set({ seed: seed.trim() || randomSeed(), hovered: null }),
  setLayout: (layout) => set({ layout, hovered: null }),
  setQuality: (quality) => set({ quality }),
  setHovered: (hovered) => set((s) => (s.hovered === hovered ? s : { hovered })),
  toggleUi: () => set((s) => ({ uiHidden: !s.uiHidden })),
  newIsland: () => set({ seed: randomSeed(), layout: 'random', hovered: null }),

  start: (options) => {
    get().client?.dispose();
    const client = new LocalClient(options);
    set({ client, seed: options.seed, layout: options.layout, viewer: firstHuman(client), revealed: true, mode: null, dialog: null, error: null });
  },
  resume: (saved) => {
    get().client?.dispose();
    try {
      const client = LocalClient.restore(saved);
      set({ client, seed: saved.options.seed, layout: saved.options.layout, viewer: firstHuman(client), revealed: true, mode: null, dialog: null });
    } catch {
      localStorage.removeItem(SAVE_KEY);
    }
  },
  quit: () => {
    get().client?.dispose();
    set({ client: null, viewer: null, mode: null, dialog: null, error: null });
  },
  setViewer: (viewer, revealed) => set({ viewer, revealed, mode: null, dialog: null }),
  reveal: () => set({ revealed: true }),
  setMode: (mode) => set({ mode, dialog: null }),
  open: (dialog) => set({ dialog, mode: null }),
  fail: (error) => set({ error }),
  note: (notice) => set({ notice }),
}));

// Keep the address bar in sync so a board can be shared or reloaded.
useSession.subscribe((s, prev) => {
  if (s.seed === prev.seed && s.layout === prev.layout && s.quality === prev.quality) return;
  const p = new URLSearchParams(location.search);
  p.set('seed', s.seed);
  p.set('layout', s.layout);
  p.set('quality', s.quality);
  history.replaceState(null, '', `${location.pathname}?${p.toString()}`);
});

// Dev-only handle for poking at the session from the console; stripped from production builds.
if (import.meta.env.DEV) (window as unknown as { __session?: unknown }).__session = useSession;
