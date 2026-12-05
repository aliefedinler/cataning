import { cleanSeat, type Seat } from '../client';

export const BOT_NAMES = ['Marlo', 'Tansy', 'Rook', 'Wren'];

export function defaultSeats(): Seat[] {
  return [
    { kind: 'human', name: 'You' },
    { kind: 'bot', name: BOT_NAMES[1]!, level: 'medium' },
    { kind: 'bot', name: BOT_NAMES[2]!, level: 'medium' },
    { kind: 'bot', name: BOT_NAMES[3]!, level: 'medium' },
  ];
}

/** The last table set up on this device (names, bots, pictures), so it's ready next time. */
export const SETUP_KEY = 'hex.setup';

export function parseSetup(raw: string | null): { seats: Seat[]; count: 3 | 4 } | null {
  try {
    const v = raw ? (JSON.parse(raw) as { seats?: unknown; count?: unknown }) : null;
    if (!v || !Array.isArray(v.seats) || v.seats.length !== 4) return null;
    const seats = v.seats.map((s: Partial<Seat>, i): Seat => {
      const kind = s?.kind === 'bot' ? 'bot' : 'human';
      const name = typeof s?.name === 'string' ? s.name.slice(0, 14) : defaultSeats()[i]!.name;
      const level = s?.level === 'easy' || s?.level === 'hard' ? s.level : 'medium';
      return cleanSeat({ kind, name, level, ...(s?.avatar ? { avatar: s.avatar } : {}) });
    });
    return { seats, count: v.count === 3 ? 3 : 4 };
  } catch {
    return null;
  }
}

export function loadSetup() {
  try {
    // Typed by hand so the tests (which have no DOM types) can import this file.
    const page = (globalThis as { window?: { localStorage: { getItem(key: string): string | null } } }).window;
    return parseSetup(page ? page.localStorage.getItem(SETUP_KEY) : null);
  } catch {
    return null;
  }
}
