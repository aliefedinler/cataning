import type { HexId } from '../engine';
import type { HexLayout } from './layout';

/**
 * The roll spotlight: after the dice land, the hexes with the rolled number
 * light up and every other land hex goes 50% darker, then the board returns
 * to normal. Pure math, unit-tested; the shader side is in scene/roll-light-surface.ts.
 */

/** The spotlight waits for the dice to land (their tumble takes about 0.9 s). */
export const ROLL_LIGHT_DELAY = 0.9;
/** How long the spotlight lasts once it starts, fade in and out included. */
export const ROLL_LIGHT_SECONDS = 1.75;
const FADE_IN = 0.25;
const FADE_OUT = 0.5;
/** How much darker the other hexes get at full strength. */
export const ROLL_DIM = 0.5;

const smooth = (u: number) => u * u * (3 - 2 * u);

/** Strength of the spotlight (0..1) `t` seconds after the roll: waits for the dice, eases in, holds about a second, eases out. */
export function rollLightEnvelope(sinceRoll: number): number {
  const t = sinceRoll - ROLL_LIGHT_DELAY;
  if (!(t > 0) || t >= ROLL_LIGHT_SECONDS) return 0;
  if (t < FADE_IN) return smooth(t / FADE_IN);
  const outStart = ROLL_LIGHT_SECONDS - FADE_OUT;
  if (t > outStart) return smooth(1 - (t - outStart) / FADE_OUT);
  return 1;
}

/**
 * Hexes that produce on `total`: every hex with that number, except the one
 * the Gloom blocks. A 7 produces nothing, so it gets no spotlight (empty list).
 */
export function litHexes(hexes: readonly HexLayout[], total: number, robberHex: HexId | null): HexId[] {
  if (total === 7) return [];
  return hexes.filter((h) => h.number === total && h.id !== robberHex).map((h) => h.id);
}
