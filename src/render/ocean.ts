import { Color, ShaderMaterial, Vector2, Vector3 } from 'three';
import { APOTHEM } from './constants';
import type { Vec2 } from './layout';
import { FOAM, OCEAN_DEEP, OCEAN_SHALLOW } from './palette';

/**
 * Stylized ocean: gentle vertex waves, shallow turquoise near the island, deep
 * blue further out, and foam lines that pulse out from the coast. Distance to
 * the coast is a union of hexagon distance fields, one per land tile.
 */
const MAX_HEXES = 37;

const vertex = /* glsl */ `
  uniform float uTime;
  uniform float uWave;
  varying vec3 vWorld;
  varying vec3 vNormal;
  #include <fog_pars_vertex>

  float wave(vec2 p, float t) {
    return sin(p.x * 1.3 + t * 0.9) * 0.5 + sin(p.y * 1.7 - t * 0.7) * 0.35 + sin((p.x + p.y) * 2.9 + t * 1.6) * 0.15;
  }

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    float t = uTime;
    float h = wave(world.xz, t) * uWave;
    float e = 0.05;
    float hx = wave(world.xz + vec2(e, 0.0), t) * uWave;
    float hz = wave(world.xz + vec2(0.0, e), t) * uWave;
    world.y += h;
    vNormal = normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
    vWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uTint;
  uniform vec3 uGlint;
  uniform vec2 uHexes[${MAX_HEXES}];
  uniform int uHexCount;
  uniform float uApothem;
  uniform float uRadius;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  uniform vec3 uSunDir;
  varying vec3 vWorld;
  varying vec3 vNormal;
  #include <fog_pars_fragment>

  // Signed distance to a pointy-top hexagon with the given apothem.
  float sdHex(vec2 p, float r) {
    const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
    p = abs(p.yx);
    p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
    p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
    return length(p) * sign(p.y);
  }

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  void main() {
    vec2 p = vWorld.xz;
    float d = 1e5;
    for (int i = 0; i < ${MAX_HEXES}; i++) {
      if (i >= uHexCount) break;
      d = min(d, sdHex(p - uHexes[i], uApothem));
    }
    float n = noise(p * 2.3 + vec2(uTime * 0.15, -uTime * 0.1));
    float n2 = noise(p * 6.0 - vec2(uTime * 0.3, uTime * 0.2));

    float shallow = 1.0 - smoothstep(0.15, 2.6, d + (n - 0.5) * 0.4);
    vec3 col = mix(uDeep, uShallow, shallow * shallow);

    // Foam: a ragged band on the beach line, then rings that drift outward and fade.
    float shore = 1.0 - smoothstep(0.42, 0.52 + n * 0.12, d);
    float phase = d * 7.0 - uTime * 1.1 + n * 1.6;
    float ring = smoothstep(0.9, 0.98, sin(phase)) * (1.0 - smoothstep(0.5, 1.4, d)) * step(0.55, n2);
    float foam = clamp(max(shore, ring * 0.6), 0.0, 1.0);

    // Simple lighting: diffuse, a warm sun glint, and a lighter rim toward the tray edge.
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorld);
    float diff = clamp(dot(N, uSunDir), 0.0, 1.0);
    vec3 H = normalize(uSunDir + V);
    float spec = pow(max(dot(N, H), 0.0), 90.0);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    col *= 0.72 + 0.38 * diff;
    col *= uTint;
    col += uGlint * spec * 0.45;
    col = mix(col, uShallow * 1.1, fres * 0.25);
    col = mix(col, uFoam, foam);
    // Darker water hugging the tray wall.
    col *= 1.0 - 0.18 * smoothstep(uRadius - 0.9, uRadius, length(p));

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export interface OceanOptions {
  hexCenters: Vec2[];
  radius: number;
  sunDirection: Vector3;
}

export function createOceanMaterial({ hexCenters, radius, sunDirection }: OceanOptions): ShaderMaterial {
  const hexes = Array.from({ length: MAX_HEXES }, (_, i) => {
    const c = hexCenters[i];
    return c ? new Vector2(c.x, c.z) : new Vector2(1e4, 1e4);
  });
  return new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    fog: true,
    uniforms: {
      uTime: { value: 0 },
      uWave: { value: 0.02 },
      uHexes: { value: hexes },
      uHexCount: { value: Math.min(hexCenters.length, MAX_HEXES) },
      uApothem: { value: APOTHEM },
      uRadius: { value: radius },
      uDeep: { value: new Color(OCEAN_DEEP) },
      uShallow: { value: new Color(OCEAN_SHALLOW) },
      uFoam: { value: new Color(FOAM) },
      uSunDir: { value: sunDirection.clone().normalize() },
      uTint: { value: new Color(1, 1, 1) },
      uGlint: { value: new Color(1, 0.92, 0.75) },
      fogColor: { value: new Color() },
      fogNear: { value: 1 },
      fogFar: { value: 1000 },
      fogDensity: { value: 0 },
    },
  });
}
