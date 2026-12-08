import { useFrame } from '@react-three/fiber';
import { Bloom, BrightnessContrast, ChromaticAberration, DepthOfField, EffectComposer, HueSaturation, N8AO, Noise, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode, type BrightnessContrastEffect, type ChromaticAberrationEffect, type DepthOfFieldEffect, type HueSaturationEffect, type NoiseEffect, type VignetteEffect } from 'postprocessing';
import { useMemo, useRef } from 'react';
import { Vector2 } from 'three';
import type { QualitySettings } from '../quality';
import { live } from './live';

/**
 * Post-processing. "full" adds a faint bloom on bright highlights (lamps,
 * glints) and a vignette, with MSAA. "basic" keeps tone mapping, anti-aliasing
 * and the vignette. There is no tilt-shift blur in play: it softened whole
 * parts of the board (the player has to read every tile and port), whatever
 * the camera angle.
 *
 * `cinematic` (the opening flight) adds a camera look on top: ambient
 * occlusion in the creases, a shallow focus on the subject, film grain, a hint
 * of lens fringing and a richer grade. Each fades with `live.cinematic`, so
 * by the time the flight lands the picture matches play exactly.
 */
export function Effects({ post, cinematic = false }: { post: QualitySettings['post']; cinematic?: boolean }) {
  if (post === 'none') return null;
  if (cinematic) return <CinematicEffects full={post === 'full'} />;
  if (post === 'basic') {
    return (
      <EffectComposer multisampling={0}>
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <SMAA />
        <Vignette offset={0.32} darkness={0.42} />
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={4}>
      <Bloom intensity={0.22} luminanceThreshold={0.82} luminanceSmoothing={0.2} mipmapBlur />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.3} darkness={0.48} />
    </EffectComposer>
  );
}

function CinematicEffects({ full }: { full: boolean }) {
  // The AO pass ships without types; only its intensity is touched here.
  const ao = useRef<{ configuration: { intensity: number } }>(null);
  const dof = useRef<DepthOfFieldEffect>(null);
  const grain = useRef<NoiseEffect>(null);
  const fringe = useRef<ChromaticAberrationEffect>(null);
  const grade = useRef<BrightnessContrastEffect>(null);
  const sat = useRef<HueSaturationEffect>(null);
  const vignette = useRef<VignetteEffect>(null);
  const offset = useMemo(() => new Vector2(0.0006, 0.0004), []);
  const base = full ? { vignette: 0.48, offset: 0.3 } : { vignette: 0.42, offset: 0.32 };

  useFrame(() => {
    const c = live.cinematic;
    if (ao.current) ao.current.configuration.intensity = 2.6 * c;
    if (dof.current) {
      dof.current.target?.copy(live.focus);
      dof.current.bokehScale = 2.6 * c;
    }
    if (grain.current) grain.current.blendMode.opacity.value = 0.07 * c;
    if (fringe.current) fringe.current.offset.set(0.0006 * c, 0.0004 * c);
    if (grade.current) grade.current.contrast = 0.09 * c;
    if (sat.current) sat.current.saturation = 0.08 * c;
    if (vignette.current) vignette.current.darkness = base.vignette + 0.12 * c;
  });

  return (
    <EffectComposer multisampling={full ? 4 : 0}>
      <N8AO ref={ao} aoRadius={0.22} distanceFalloff={0.6} intensity={2.6} quality={full ? 'medium' : 'performance'} halfRes={!full} />
      <DepthOfField ref={dof} target={[0, 0, 0]} worldFocusRange={1.6} bokehScale={2.6} />
      <Bloom intensity={full ? 0.3 : 0.2} luminanceThreshold={0.8} luminanceSmoothing={0.2} mipmapBlur />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <BrightnessContrast ref={grade} contrast={0.09} />
      <HueSaturation ref={sat} saturation={0.08} />
      <ChromaticAberration ref={fringe} offset={offset} radialModulation modulationOffset={0.3} />
      <SMAA />
      <Noise ref={grain} premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.07} />
      <Vignette ref={vignette} offset={base.offset} darkness={base.vignette + 0.12} />
    </EffectComposer>
  );
}
