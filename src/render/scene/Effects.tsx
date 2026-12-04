import { Bloom, EffectComposer, SMAA, TiltShift2, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import type { QualitySettings } from '../quality';

/**
 * Post-processing. "full" gives the miniature look: a tilt-shift blur band
 * (sharp across the middle of the screen), a faint bloom on bright highlights
 * and a vignette. "basic" keeps tone mapping, anti-aliasing and the vignette.
 */
export function Effects({ post }: { post: QualitySettings['post'] }) {
  if (post === 'none') return null;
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
      <TiltShift2 blur={0.09} taper={0.6} start={[0.5, 0.0]} end={[0.5, 1.0]} samples={8} />
      <Bloom intensity={0.22} luminanceThreshold={0.82} luminanceSmoothing={0.2} mipmapBlur />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.3} darkness={0.48} />
    </EffectComposer>
  );
}
