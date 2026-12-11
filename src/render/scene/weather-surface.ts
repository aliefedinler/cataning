import type { MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three';
import type { Terrain } from '../../engine';
import { groundUniforms } from './live';
import { addRollLight } from './roll-light-surface';

/**
 * How readily each terrain takes snow (0..1). Mountains go white first and all
 * the way; the lowlands only get a patchy dusting, the desert hardly any.
 */
export const SNOWY: Record<Terrain, number> = { mountains: 1, hills: 0.55, forest: 0.45, pasture: 0.4, fields: 0.35, desert: 0.1 };

/**
 * Teaches a standard material about the weather. Settled snow (`uSnow`) whitens
 * up-facing surfaces: from the highest points down as it deepens, plus a patchy
 * dusting everywhere that grows with it. Wet ground (`uWet`) darkens and turns
 * glossy. Both come from `groundUniforms`, which lag behind the weather, so
 * snow builds up and melts, and puddles dry, over a minute or so.
 *
 * `snowy` is how readily this surface takes snow: a number for the whole
 * material, or 'attribute' to read it per vertex from `aSnowy`.
 */
export function addWeather(shader: WebGLProgramParametersWithUniforms, snowy: number | 'attribute'): void {
  shader.uniforms.uSnow = groundUniforms.uSnow;
  shader.uniforms.uWet = groundUniforms.uWet;
  const attr = snowy === 'attribute';
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec3 vWxPos;
      varying float vWxSnowy;
      ${attr ? 'attribute float aSnowy;' : ''}`,
    )
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec4 wxp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wxp = instanceMatrix * wxp;
        #endif
        vWxPos = (modelMatrix * wxp).xyz;
        vWxSnowy = ${attr ? 'aSnowy' : snowy.toFixed(3)};
      }`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float uSnow;
      uniform float uWet;
      varying vec3 vWxPos;
      varying float vWxSnowy;
      float wxHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wxNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wxHash(i), wxHash(i + vec2(1.0, 0.0)), f.x), mix(wxHash(i + vec2(0.0, 1.0)), wxHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      {
        float up = inverseTransformDirection(normal, viewMatrix).y;
        float n = wxNoise(vWxPos.xz * 5.0) * 0.5 + wxNoise(vWxPos.xz * 17.0) * 0.3 + wxNoise(vWxPos.xz * 61.0) * 0.2;
        // Snow line: comes down from the peaks as the snow deepens (lower on snowy terrain).
        float line = mix(1.25, 0.18, uSnow * vWxSnowy);
        float high = smoothstep(line - 0.06, line + 0.06, vWxPos.y + (n - 0.5) * 0.18);
        // Dusting: soft-edged patches that spread as more snow settles, thinner in the lowlands.
        float reach = uSnow * (0.15 + 0.55 * vWxSnowy);
        float dust = smoothstep(n - 0.14, n + 0.1, reach) * (0.55 + 0.45 * vWxSnowy);
        float cover = max(high, dust) * smoothstep(0.3, 0.8, up) * step(0.002, uSnow);
        // Thin snow lets the ground show through; deep snow is bright and a little blue in shade.
        // Drifts: a soft unevenness in the white, faintly blue where it is thinner.
        vec3 snowColor = mix(vec3(0.84, 0.88, 0.95), vec3(0.95, 0.96, 0.98), smoothstep(0.25, 0.75, n));
        diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, cover * (0.7 + 0.3 * uSnow));
        roughnessFactor = mix(roughnessFactor, 0.62, cover);
        // Wet: darker and glossier, most on flat ground where water stands.
        float wet = uWet * (1.0 - cover) * smoothstep(-0.2, 0.7, up);
        diffuseColor.rgb *= 1.0 - wet * 0.3;
        roughnessFactor = mix(roughnessFactor, 0.32, wet * 0.75);
      }`,
    );
}

/**
 * A material with `addWeather` applied (on top of any shader change it already makes),
 * and the roll spotlight, which works from the same world position.
 */
export function weatherMaterial<M extends MeshStandardMaterial>(material: M, snowy: number | 'attribute', key: string): M {
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    addWeather(shader, snowy);
    addRollLight(shader);
  };
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${prevKey()}|wx-${key}`;
  return material;
}
