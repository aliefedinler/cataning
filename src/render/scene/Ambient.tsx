import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OCEAN_RADIUS, TILE_TOP } from '../constants';
import type { Point3 } from '../actors';
import { live } from './live';

const HIDE = new Matrix4().makeScale(0, 0, 0);
const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();

/** Seeded random for stable placement (no Math.random, so every visit looks the same). */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Rain
// ---------------------------------------------------------------------------

const RAIN_TOP = 6;
const rainGeo = new BoxGeometry(0.008, 0.2, 0.008);
const rainMat = new MeshBasicMaterial({ color: 0xdfe8f2, transparent: true, opacity: 0, depthWrite: false });

/** Rain streaks over the tray. Hidden (and nearly free) when it isn't raining. */
export function Rain({ count }: { count: number }) {
  const mesh = useMemo(() => {
    const m = new InstancedMesh(rainGeo, rainMat, Math.max(1, count));
    m.frustumCulled = false;
    m.raycast = () => {};
    m.renderOrder = 20;
    return m;
  }, [count]);
  const drops = useMemo(() => {
    const r = rng(77);
    return Array.from({ length: count }, () => {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * (OCEAN_RADIUS - 0.2);
      return { x: Math.cos(a) * d, z: Math.sin(a) * d, y: r() * RAIN_TOP, v: 6 + r() * 2 };
    });
  }, [count]);

  useFrame((_, dt) => {
    const { rain, wind } = live.world.weather;
    rainMat.opacity = Math.min(0.5, rain * 0.6);
    mesh.visible = rain > 0.02;
    if (!mesh.visible) return;
    const step = Math.min(dt, 0.1);
    const shown = Math.round(count * Math.min(1, rain * 1.2));
    const slant = wind * 0.35;
    _q.setFromEuler(_e.set(0, 0, slant));
    for (let i = 0; i < count; i++) {
      const d = drops[i]!;
      d.y -= d.v * step;
      d.x += slant * d.v * step * 0.4;
      if (d.y < 0) {
        d.y += RAIN_TOP;
        d.x -= slant * RAIN_TOP * 0.4;
      }
      if (i >= shown) {
        mesh.setMatrixAt(i, HIDE);
        continue;
      }
      _m.compose(_p.set(d.x, d.y, d.z), _q, _s.set(1, 1, 1));
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}

// ---------------------------------------------------------------------------
// Snow
// ---------------------------------------------------------------------------

const SNOW_TOP = 4.5;
const flakeGeo = new IcosahedronGeometry(0.013, 0);
const flakeMat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });

/**
 * Snowflakes drifting down: slow, each swaying on its own, carried sideways by
 * the wind. Hidden when it isn't snowing.
 */
export function Snow({ count }: { count: number }) {
  const mesh = useMemo(() => {
    const m = new InstancedMesh(flakeGeo, flakeMat, Math.max(1, count));
    m.frustumCulled = false;
    m.raycast = () => {};
    m.renderOrder = 20;
    return m;
  }, [count]);
  const flakes = useMemo(() => {
    const r = rng(91);
    return Array.from({ length: count }, () => {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * (OCEAN_RADIUS - 0.3);
      return { x: Math.cos(a) * d, z: Math.sin(a) * d, y: r() * SNOW_TOP, v: 0.35 + r() * 0.3, ph: r() * 10, s: 0.6 + r() * 0.8 };
    });
  }, [count]);

  useFrame((_, dt) => {
    const { snow, wind } = live.world.weather;
    flakeMat.opacity = Math.min(0.95, snow * 1.4);
    mesh.visible = snow > 0.02;
    if (!mesh.visible) return;
    const step = Math.min(dt, 0.1);
    const t = live.time;
    // Flakes thin out from the edges as the snow eases, rather than popping.
    const shown = Math.round(count * Math.min(1, snow * 1.2));
    const drift = wind * 0.5;
    for (let i = 0; i < count; i++) {
      const f = flakes[i]!;
      f.y -= f.v * step;
      f.x += (drift + Math.sin(t * 0.9 + f.ph) * 0.12) * step;
      f.z += Math.cos(t * 0.7 + f.ph * 1.3) * 0.1 * step;
      if (f.y < 0) {
        f.y += SNOW_TOP;
        f.x -= drift * (SNOW_TOP / f.v);
      }
      if (Math.hypot(f.x, f.z) > OCEAN_RADIUS) {
        // Blown off the tray: start again high up on the windward side.
        f.x = -f.x * 0.9;
        f.y = SNOW_TOP;
      }
      if (i >= shown) {
        mesh.setMatrixAt(i, HIDE);
        continue;
      }
      _q.setFromEuler(_e.set(t * f.ph * 0.2, t * 0.5 + f.ph, 0));
      _m.compose(_p.set(f.x, f.y, f.z), _q, _s.setScalar(f.s));
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}

// ---------------------------------------------------------------------------
// Clouds
// ---------------------------------------------------------------------------

/** One puffy low-poly cloud: a few squashed balls merged into one mesh. */
function cloudGeometry(): BufferGeometry {
  const r = rng(5);
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const g = new IcosahedronGeometry(0.22 + r() * 0.16, 1);
    g.scale(1, 0.7, 1);
    g.translate((i - 2.5) * 0.2 + r() * 0.08, Math.sin((i / 5) * Math.PI) * 0.12 + r() * 0.05, (r() - 0.5) * 0.22);
    parts.push(g);
  }
  const merged = mergeGeometries(parts)!;
  merged.computeVertexNormals();
  return merged;
}
const cloudGeo = cloudGeometry();
const cloudMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, transparent: true, opacity: 0.92 });
const CLOUDS = 9;

/**
 * Small cotton clouds drifting round the tray between the docks and the rim,
 * low enough to see from the table view. A couple always pass by; more gather
 * (and darken) before rain.
 */
export function Clouds() {
  const mesh = useMemo(() => {
    const m = new InstancedMesh(cloudGeo, cloudMat, CLOUDS);
    m.frustumCulled = false;
    m.raycast = () => {};
    return m;
  }, []);
  const clouds = useMemo(() => {
    const r = rng(19);
    return Array.from({ length: CLOUDS }, (_, i) => ({
      a: (i / CLOUDS) * Math.PI * 2 + r() * 0.4,
      d: OCEAN_RADIUS - 1.35 + r() * 0.7,
      y: 1.25 + r() * 0.6,
      s: 0.75 + r() * 0.5,
      yaw: r() * Math.PI,
      grow: 0,
    }));
  }, []);
  const grey = useMemo(() => new Color(), []);
  const slate = useMemo(() => new Color(0.6, 0.63, 0.68), []);
  const pale = useMemo(() => new Color(0.82, 0.85, 0.9), []);
  useFrame((_, dt) => {
    const { cloud, rain, wind } = live.world.weather;
    const want = 2 + Math.round(cloud * (CLOUDS - 2));
    const t = live.time;
    clouds.forEach((c, i) => {
      // Swell in and out rather than pop.
      c.grow += ((i < want ? 1 : 0) - c.grow) * Math.min(1, dt * 0.4);
      const a = c.a + t * (0.006 + wind * 0.02);
      if (c.grow < 0.02) {
        mesh.setMatrixAt(i, HIDE);
        return;
      }
      _q.setFromEuler(_e.set(0, c.yaw - a, 0));
      const k = c.s * c.grow * (1 + rain * 0.2);
      _m.compose(_p.set(Math.cos(a) * c.d, c.y + Math.sin(t * 0.2 + i) * 0.04, Math.sin(a) * c.d), _q, _s.set(k, k, k));
      mesh.setMatrixAt(i, _m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    // Rain clouds go slate grey; snow clouds a paler, colder grey.
    const snow = live.world.weather.snow;
    cloudMat.color.copy(grey.setRGB(1, 1, 1).lerp(slate, Math.min(1, rain * 0.9 + cloud * 0.15)).lerp(pale, snow * 0.6));
  });
  return <primitive object={mesh} />;
}

// ---------------------------------------------------------------------------
// Gulls
// ---------------------------------------------------------------------------

const gullBody = new BoxGeometry(0.05, 0.022, 0.12);
// A wing: a flat triangle from the shoulder out to the tip, swept back.
const gullWing = (() => {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([0, 0, -0.03, 0, 0, 0.035, 0.14, 0, -0.035], 3));
  g.computeVertexNormals();
  return g;
})();
const gullMat = new MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.8, side: DoubleSide, flatShading: true });
const GULLS = 12;

/**
 * Gulls, each on its own: every bird circles a point of its own somewhere over
 * the sea or the island, and that point slowly wanders round the tray, so the
 * birds spread over the whole map instead of flying in a flock. They roost at
 * night, in heavy rain and in snow.
 */
export function Gulls() {
  const body = useMemo(() => new InstancedMesh(gullBody, gullMat, GULLS), []);
  const left = useMemo(() => new InstancedMesh(gullWing, gullMat, GULLS), []);
  const right = useMemo(() => new InstancedMesh(gullWing, gullMat, GULLS), []);
  for (const m of [body, left, right]) {
    m.frustumCulled = false;
    m.raycast = () => {};
  }
  const birds = useMemo(() => {
    const r = rng(41);
    return Array.from({ length: GULLS }, (_, i) => ({
      // Where its circle sits: spread evenly round the tray, at mixed distances (some over the island).
      home: (i / GULLS) * Math.PI * 2 + r() * 0.4,
      dist: 1.2 + r() * (OCEAN_RADIUS - 2.6),
      /** How fast the circle itself drifts round the tray (either way). */
      wander: (r() < 0.5 ? -1 : 1) * (0.006 + r() * 0.012),
      ring: 0.45 + r() * 1.1,
      dir: r() < 0.5 ? -1 : 1,
      speed: 0.35 + r() * 0.35,
      phase: r() * Math.PI * 2,
      y: 1.4 + r() * 0.9,
      flap: r() * 10,
      show: 1,
    }));
  }, []);
  const wing = useMemo(() => new Matrix4(), []);
  const base = useMemo(() => new Matrix4(), []);
  useFrame((_, dt) => {
    const { sky, weather } = live.world;
    const out = sky.night < 0.5 && weather.rain < 0.6 && weather.snow < 0.5 ? 1 : 0;
    const t = live.time;
    birds.forEach((b, i) => {
      b.show += (out - b.show) * Math.min(1, dt * 0.5);
      if (b.show < 0.03) {
        for (const m of [body, left, right]) m.setMatrixAt(i, HIDE);
        return;
      }
      const h = b.home + t * b.wander;
      const cx = Math.cos(h) * b.dist;
      const cz = Math.sin(h) * b.dist;
      const dir = b.dir;
      const a = b.phase + (dir * t * b.speed) / b.ring;
      const x = cx + Math.cos(a) * b.ring;
      const z = cz + Math.sin(a) * b.ring;
      const y = b.y + Math.sin(t * 0.7 + i) * 0.08;
      // Face along the circle, banked into the turn.
      _q.setFromEuler(_e.set(0, -a + (dir > 0 ? Math.PI : 0), dir * 0.35, 'YXZ'));
      base.compose(_p.set(x, y, z), _q, _s.setScalar(b.show));
      body.setMatrixAt(i, base);
      // Flap for a while, then glide.
      const glide = Math.sin(t * 0.5 + b.flap) > 0.3;
      const f = glide ? 0.12 : Math.sin(t * 9 + b.flap) * 0.55;
      wing.makeRotationZ(f).premultiply(base);
      right.setMatrixAt(i, wing.multiply(_m.makeTranslation(0.02, 0.006, 0)));
      wing.makeRotationZ(Math.PI - f).premultiply(base);
      left.setMatrixAt(i, wing.multiply(_m.makeTranslation(0.02, -0.006, 0)));
    });
    for (const m of [body, left, right]) m.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <primitive object={body} />
      <primitive object={left} />
      <primitive object={right} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Boats
// ---------------------------------------------------------------------------

const hullMat = new MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.8, flatShading: true });
const trimMat = new MeshStandardMaterial({ color: 0x5d3b22, roughness: 0.8, flatShading: true });
const sailMat = new MeshStandardMaterial({ color: 0xf3ead6, roughness: 0.9, side: DoubleSide, flatShading: true });
const hullGeo = (() => {
  // A boat hull: a box whose bottom is pinched in and whose bow comes to a point.
  const g = new BoxGeometry(0.12, 0.06, 0.34, 1, 1, 2);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const z = p.getZ(i);
    if (y < 0) p.setX(i, p.getX(i) * 0.45);
    if (z > 0.1) p.setX(i, p.getX(i) * 0.15);
  }
  g.computeVertexNormals();
  return g;
})();
const deckGeo = new BoxGeometry(0.1, 0.012, 0.26);
const mastGeo = new CylinderGeometry(0.006, 0.008, 0.36, 5);
const sailGeo = (() => {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([0, 0.04, 0.01, 0, 0.36, 0.0, 0, 0.04, -0.2], 3));
  g.computeVertexNormals();
  return g;
})();
const flagGeo = new ConeGeometry(0.012, 0.05, 3).rotateZ(-Math.PI / 2);

/** Two little sailboats circling the island in opposite directions, with a lantern at night. */
export function Boats({ glow }: { glow: SpriteMaterial }) {
  const boats = useRef<(Group | null)[]>([]);
  const lamps = useRef<(Sprite | null)[]>([]);
  const lampMat = useMemo(() => glow.clone(), [glow]);
  const specs = useMemo(
    () => [
      { r: OCEAN_RADIUS - 1.15, a0: 1.0, dir: 1, speed: 0.022 },
      { r: OCEAN_RADIUS - 0.85, a0: 4.2, dir: -1, speed: 0.017 },
    ],
    [],
  );
  useFrame(() => {
    const { sky, weather } = live.world;
    const t = live.time;
    lampMat.opacity = sky.night * 0.9;
    specs.forEach((s, i) => {
      const g = boats.current[i];
      if (!g) return;
      const a = s.a0 + s.dir * t * s.speed;
      g.position.set(Math.cos(a) * s.r, 0.02 + Math.sin(t * 1.3 + i) * (0.008 + weather.wind * 0.012), Math.sin(a) * s.r);
      // Bow along the direction of travel; rock and heel with the wind.
      g.rotation.set(Math.sin(t * 1.1 + i) * 0.04, -a + (s.dir > 0 ? Math.PI : 0), s.dir * (0.05 + weather.wind * 0.12) + Math.sin(t * 0.9 + i * 2) * 0.03);
      const l = lamps.current[i];
      if (l) l.visible = sky.night > 0.05;
    });
  });
  return (
    <>
      {specs.map((_, i) => (
        <group
          key={i}
          ref={(g) => {
            boats.current[i] = g;
          }}
          scale={1.15}
        >
          <mesh geometry={hullGeo} material={hullMat} position={[0, 0.02, 0]} />
          <mesh geometry={deckGeo} material={trimMat} position={[0, 0.052, -0.02]} />
          <mesh geometry={mastGeo} material={trimMat} position={[0, 0.23, 0.04]} />
          <mesh geometry={sailGeo} material={sailMat} position={[0, 0.04, 0.035]} />
          <mesh geometry={flagGeo} material={i === 0 ? hullMat : sailMat} position={[0.02, 0.42, 0.04]} />
          <sprite
            ref={(s) => {
              lamps.current[i] = s;
            }}
            material={lampMat}
            position={[0, 0.12, -0.15]}
            scale={0.22}
          />
        </group>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Night lights
// ---------------------------------------------------------------------------

/** A soft round glow, for windows, lanterns and the kiln mouth at night. */
export function glowMaterial(): SpriteMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 226, 160, 1)');
  g.addColorStop(0.25, 'rgba(255, 190, 110, 0.55)');
  g.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  // Drawn over the piece it belongs to (a lamp inside a house would otherwise be hidden by its walls).
  return new SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: AdditiveBlending, toneMapped: false });
}

export interface Lamp extends Point3 {
  size: number;
}

/**
 * Warm lights that come on at dusk: a glow in every house and city, a lantern
 * on each dock, the kilns burning brighter. Each flickers a little on its own.
 */
export function NightLights({ lamps, glow }: { lamps: Lamp[]; glow: SpriteMaterial }) {
  const refs = useRef<(Sprite | null)[]>([]);
  const mats = useMemo(() => lamps.map(() => glow.clone()), [lamps, glow]);
  useFrame(() => {
    const n = live.world.sky.night;
    const t = live.time;
    lamps.forEach((l, i) => {
      const s = refs.current[i];
      if (!s) return;
      s.visible = n > 0.02;
      // Lamps come on one by one as it gets dark, not all at once.
      const on = Math.min(1, Math.max(0, (n - (i % 5) * 0.08) * 2.5));
      mats[i]!.opacity = on * (0.8 + Math.sin(t * 7 + i * 1.7) * 0.06 + Math.sin(t * 13 + i) * 0.04);
    });
  });
  return (
    <>
      {lamps.map((l, i) => (
        <sprite
          key={i}
          ref={(s) => {
            refs.current[i] = s;
          }}
          material={mats[i]}
          position={[l.x, l.y, l.z]}
          scale={l.size}
          renderOrder={25}
        />
      ))}
    </>
  );
}

/** Height of a window glow above a building's base. */
export const WINDOW_Y = TILE_TOP + 0.03;
