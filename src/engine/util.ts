/** Narrow an indexed read (noUncheckedIndexedAccess) where the index is known valid. */
export function must<T>(value: T | undefined | null, what = 'value'): T {
  if (value === undefined || value === null) throw new Error(`Engine invariant broken: missing ${what}`);
  return value;
}

export function isInt(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x);
}

export function isIndex(x: unknown, length: number): x is number {
  return isInt(x) && x >= 0 && x < length;
}
