/**
 * Each tile's stockpile of finished goods: what its workers have made and
 * not yet handed out. Workers add to it as their work completes; a dice
 * payout takes from it. It is only for show: the rules engine decides who
 * gets what, and an empty pile still pays (the extra just isn't on the board).
 */
export interface TileStock {
  /** Finished goods (one per resource card). */
  n: number;
  /** Hills only: green bricks drying beside the molder. */
  drying: number;
  /** The last roll already taken from this pile (so a roll takes once). */
  takenRoll: number;
}

export type Stocks = Map<number, TileStock>;

/** Goods on a pile when the island is made. */
export const STOCK_START = 4;
/** Workers stop adding once the pile is this big (it is full; they keep working). */
export const STOCK_MAX = 9;

export function stockFor(stocks: Stocks, hex: number): TileStock {
  let s = stocks.get(hex);
  if (!s) stocks.set(hex, (s = { n: STOCK_START, drying: 2, takenRoll: -1 }));
  return s;
}

/** How many times the moment `at` (seconds into each `period`) fell within (prev, t]. */
export function crossed(prev: number, t: number, period: number, at: number): number {
  if (t <= prev) return 0;
  return Math.floor((t - at) / period) - Math.floor((prev - at) / period);
}

export function addStock(s: TileStock, k = 1): void {
  s.n = Math.min(STOCK_MAX, s.n + k);
}
