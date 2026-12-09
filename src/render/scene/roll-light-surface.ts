import type { WebGLProgramParametersWithUniforms } from 'three';
import { APOTHEM } from '../constants';
import { ROLL_DIM } from '../roll-light';
import { MAX_ROLL_HEXES, rollUniforms } from './live';

/**
 * Teaches a weather material (it needs `vWxPos` from `addWeather`) about the
 * roll spotlight. Each fragment finds the land hex it stands in; a lit hex
 * glows warmly, any other land hex darkens by up to ROLL_DIM. Anything
 * outside the land hexes (beach, island rim) is left alone. Everything on a
 * tile that uses these materials (ground, trees, rocks, peaks) follows its tile.
 */
export function addRollLight(shader: WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uRollHex = rollUniforms.uRollHex;
  shader.uniforms.uRoll = rollUniforms.uRoll;
  // A little past the apothem, so tile walls and bevels go with their tile.
  const edge = (APOTHEM + 0.03).toFixed(4);
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform vec3 uRollHex[${MAX_ROLL_HEXES}];
      uniform float uRoll;`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      if (uRoll > 0.001) {
        // x, z: hex center; third value: 1 lit, 0 dimmed, -1 unused slot.
        float rollState = -1.0;
        for (int i = 0; i < ${MAX_ROLL_HEXES}; i++) {
          vec3 h = uRollHex[i];
          if (h.z < -0.5) continue;
          vec2 d = abs(vWxPos.xz - h.xy);
          // Pointy-top hexagon (corners toward ±z).
          if (max(d.x, d.x * 0.5 + d.y * 0.8660254) <= ${edge}) { rollState = h.z; break; }
        }
        if (rollState > 0.5) {
          totalEmissiveRadiance += (diffuseColor.rgb * 0.45 + vec3(0.09, 0.07, 0.03)) * uRoll;
        } else if (rollState > -0.5) {
          diffuseColor.rgb *= 1.0 - ${ROLL_DIM.toFixed(2)} * uRoll;
        }
      }`,
    );
}
