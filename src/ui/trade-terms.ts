import { bags, RESOURCES, type Resource, type ResourceBag } from '../engine';

/**
 * One side of a trade offer while it is being put together.
 * - `all`: every card in `bag` changes hands ("2 Wool and 1 Grain").
 * - `oneOf`: `count` of one of the `picks`, chosen by the partner ("1 Wool or 1 Grain").
 *   With `any`, the picks are every resource not on the other side ("1 of anything but Wool").
 */
export type SideDraft = { mode: 'all'; bag: ResourceBag } | { mode: 'oneOf'; picks: Resource[]; count: number; any: boolean };

export const emptySide = (): SideDraft => ({ mode: 'all', bag: bags.emptyBag() });

/** Resources a side uses (any count, any choice). */
export function sideResources(d: SideDraft, other?: SideDraft): Resource[] {
  if (d.mode === 'all') return RESOURCES.filter((r) => d.bag[r] > 0);
  if (d.any) {
    const taken = other ? sideResources(other) : [];
    return RESOURCES.filter((r) => !taken.includes(r));
  }
  return RESOURCES.filter((r) => d.picks.includes(r));
}

/** The side as the engine takes it: a list of alternatives (one bag for `all`). Empty when nothing is picked. */
export function sideOptions(d: SideDraft, other?: SideDraft): ResourceBag[] {
  if (d.mode === 'all') return bags.bagTotal(d.bag) > 0 ? [{ ...d.bag }] : [];
  if (d.count < 1) return [];
  return sideResources(d, other).map((r) => bags.bag({ [r]: d.count }));
}

/** Switch a side between "all of these" and "one of these", keeping what was picked. */
export function setMode(d: SideDraft, mode: SideDraft['mode']): SideDraft {
  if (d.mode === mode) return d;
  if (d.mode === 'all') {
    const picks = RESOURCES.filter((r) => d.bag[r] > 0);
    const count = Math.max(1, ...picks.map((r) => d.bag[r]));
    return { mode: 'oneOf', picks, count, any: false };
  }
  const bag = bags.emptyBag();
  for (const r of d.picks) bag[r] = d.count;
  return { mode: 'all', bag };
}

/** Clear `r` from a side (it was just put on the other side). */
export function without(d: SideDraft, r: Resource): SideDraft {
  if (d.mode === 'all') return d.bag[r] ? { ...d, bag: { ...d.bag, [r]: 0 } } : d;
  return d.picks.includes(r) ? { ...d, picks: d.picks.filter((x) => x !== r) } : d;
}
