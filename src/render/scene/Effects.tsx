import { Bloom, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import type { QualitySettings } from '../quality';

/**
 * Post-processing. "full" adds a faint bloom on bright highlights (lamps,
 * glints) and a vignette, with MSAA. "basic" keeps tone mapping, anti-aliasing
 * and the vignette. There is no tilt-shift blur: it softened whole parts of the
 * board (the player has to read every tile and port), whatever the camera angle.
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
      <Bloom intensity={0.22} luminanceThreshold={0.82} luminanceSmoothing={0.2} mipmapBlur />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.3} darkness={0.48} />
    </EffectComposer>
  );
}
