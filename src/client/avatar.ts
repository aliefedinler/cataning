import type { Avatar, Seat } from './types';

/** The built-in player icons (drawn in src/ui/avatars.tsx). */
export const AVATAR_ICONS = ['sun', 'moon', 'star', 'crown', 'anchor', 'boat', 'fish', 'gull', 'tree', 'wheat', 'mountain', 'flower'] as const;
export type AvatarIcon = (typeof AVATAR_ICONS)[number];

/** Largest photo data URL accepted (a 128 px JPEG is about 5–10 KB). */
export const MAX_PHOTO_CHARS = 120_000;

/**
 * Checks an avatar read from storage (or, later, from the network). Only known
 * icons and small inline JPEG/PNG/WebP pictures pass: never a link to somewhere
 * else, so showing a player's picture can't load anything from outside.
 */
export function parseAvatar(x: unknown): Avatar | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const a = x as { kind?: unknown; icon?: unknown; src?: unknown };
  if (a.kind === 'icon' && typeof a.icon === 'string' && (AVATAR_ICONS as readonly string[]).includes(a.icon)) return { kind: 'icon', icon: a.icon };
  if (
    a.kind === 'photo' &&
    typeof a.src === 'string' &&
    a.src.length <= MAX_PHOTO_CHARS &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(a.src)
  ) {
    return { kind: 'photo', src: a.src };
  }
  return undefined;
}

/** A seat with its avatar checked (dropped if it doesn't pass). */
export function cleanSeat(seat: Seat): Seat {
  const { avatar, ...rest } = seat;
  const ok = parseAvatar(avatar);
  return ok ? { ...rest, avatar: ok } : rest;
}
