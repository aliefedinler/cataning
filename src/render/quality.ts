/** Quality presets. Milestone 8 adds a settings screen and runtime adaptation. */
export type Quality = 'low' | 'medium' | 'high';
export const QUALITIES: readonly Quality[] = ['low', 'medium', 'high'];

export interface QualitySettings {
  /** Device pixel ratio range. */
  dpr: [number, number];
  shadows: boolean;
  shadowMapSize: number;
  /** none: straight render; basic: tone mapping + SMAA + vignette; full: adds tilt-shift and bloom with MSAA. */
  post: 'none' | 'basic' | 'full';
  /** Share of optional decoration kept (landmarks always stay). */
  propDensity: number;
  tileSubdivisions: number;
  oceanSegments: [number, number];
}

export const QUALITY: Record<Quality, QualitySettings> = {
  low: { dpr: [1, 1.25], shadows: false, shadowMapSize: 512, post: 'none', propDensity: 0.5, tileSubdivisions: 4, oceanSegments: [64, 24] },
  medium: { dpr: [1, 1.5], shadows: true, shadowMapSize: 1024, post: 'basic', propDensity: 0.8, tileSubdivisions: 5, oceanSegments: [96, 40] },
  high: { dpr: [1, 2], shadows: true, shadowMapSize: 2048, post: 'full', propDensity: 1, tileSubdivisions: 6, oceanSegments: [128, 64] },
};

export function isQuality(x: unknown): x is Quality {
  return x === 'low' || x === 'medium' || x === 'high';
}

/** A starting guess from cheap device checks (no benchmark downloads). */
export function detectQuality(): Quality {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 8;
  if (coarse) return cores >= 6 && memory >= 6 ? 'medium' : 'low';
  if (cores >= 8 && memory >= 8) return 'high';
  return 'medium';
}
