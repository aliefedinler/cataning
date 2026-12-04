import { describe, expect, it } from 'vitest';
import { createGame, TERRAINS } from '../../engine';
import { TILE_TOP } from '../constants';
import { buildIslandGeometry } from '../geometry/island';
import { propGeometry } from '../geometry/models';
import { buildTileGeometry } from '../geometry/tile';
import { boardLayout } from '../layout';
import { PROP_KINDS } from '../props';

describe('procedural geometry', () => {
  it.each(TERRAINS)('builds a %s tile with upward-facing top and no NaNs', (t) => {
    const g = buildTileGeometry(t, 42);
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    expect(pos.count % 3).toBe(0);
    let upFaces = 0;
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
      if (pos.getY(i) >= TILE_TOP - 1e-6 && nor.getY(i) > 0.05) upFaces++;
    }
    // 6 sectors × 36 triangles × 3 vertices on top, all facing up.
    expect(upFaces).toBeGreaterThanOrEqual(6 * 36 * 3);
    expect(g.boundingSphere!.radius).toBeLessThan(1.05);
  });

  it.each(PROP_KINDS)('builds the %s model', (k) => {
    const g = propGeometry(k);
    expect(g.getAttribute('position').count).toBeGreaterThan(0);
    expect(g.getAttribute('color').count).toBe(g.getAttribute('position').count);
    expect(g.boundingSphere!.radius).toBeLessThan(0.6);
  });

  it('builds the island base from the coast', () => {
    const layout = boardLayout(createGame({ seed: 'g', layout: 'fixed' }).board);
    const g = buildIslandGeometry(layout.coast);
    expect(g.getAttribute('position').count).toBeGreaterThan(30 * 3 * 2 * 3);
  });
});
