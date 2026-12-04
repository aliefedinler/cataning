import { describe, expect, it } from 'vitest';
import { deltaE, luminance, simulate, type Vision } from '../color';
import { OCEAN_DEEP, PLAYER_COLORS, RED_NUMBER, TOKEN_FACE, TOKEN_TEXT } from '../palette';

const VISIONS: Vision[] = ['normal', 'protanopia', 'deuteranopia', 'tritanopia'];

describe('palette', () => {
  it('has 4 player colors with distinct patterns', () => {
    expect(PLAYER_COLORS).toHaveLength(4);
    expect(new Set(PLAYER_COLORS.map((p) => p.pattern)).size).toBe(4);
  });

  it.each(VISIONS)('player colors stay distinguishable with %s', (vision) => {
    for (let i = 0; i < PLAYER_COLORS.length; i++) {
      for (let j = i + 1; j < PLAYER_COLORS.length; j++) {
        const a = simulate(PLAYER_COLORS[i]!.hex, vision);
        const b = simulate(PLAYER_COLORS[j]!.hex, vision);
        expect(deltaE(a, b), `${PLAYER_COLORS[i]!.name} vs ${PLAYER_COLORS[j]!.name}`).toBeGreaterThan(25);
      }
    }
  });

  it('player colors stand out from the sea', () => {
    for (const v of VISIONS) {
      for (const p of PLAYER_COLORS) expect(deltaE(simulate(p.hex, v), simulate(OCEAN_DEEP, v))).toBeGreaterThan(12);
    }
  });

  it('token numbers meet WCAG AA contrast on the token face', () => {
    const contrast = (a: number, b: number) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    };
    expect(contrast(TOKEN_TEXT, TOKEN_FACE)).toBeGreaterThan(4.5);
    expect(contrast(RED_NUMBER, TOKEN_FACE)).toBeGreaterThan(4.5);
  });

  it('simulation leaves gray alone', () => {
    for (const v of VISIONS) {
      const [r, g, b] = simulate(0x808080, v);
      expect(Math.abs(r - g)).toBeLessThan(0.02);
      expect(Math.abs(g - b)).toBeLessThan(0.02);
    }
  });
});
