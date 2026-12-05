import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { CanvasTexture, Color, DirectionalLight, Fog, HemisphereLight, SRGBColorSpace } from 'three';
import { blendWorld, groundStep, skipWorldTime, worldAt, worldTime, type RGB, type WorldOptions, type WorldState } from '../../world';
import { groundUniforms, live, windUniforms } from './live';

/** Seconds for the scene to ease into a new state (a settings change, the sun handing over to the moon). */
const EASE = 2.5;

const css = (c: RGB) => `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`;

/**
 * Light, background and haze for the time of day and the weather: the sun
 * crosses the table, the light warms toward evening, a short moonlit night
 * follows, and showers or mist grey it all. Runs before everything else each
 * frame and publishes the state in `live`.
 */
export function Sky({ shadows, shadowMapSize, options }: { shadows: boolean; shadowMapSize: number; options: WorldOptions }) {
  const scene = useThree((s) => s.scene);
  const sun = useRef<DirectionalLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const { canvas, ctx, texture } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return { canvas, ctx, texture };
  }, []);
  const fog = useMemo(() => new Fog(0xffffff, 40, 120), []);
  const drawn = useRef<string>('');
  const opts = useRef(options);
  opts.current = options;
  const eased = useRef<WorldState | null>(null);

  useEffect(() => {
    // Dev-only: jump the clock from the console to see night or rain. Stripped from production builds.
    // `settle()` skips the easing and lets the ground catch up at once (wet, snowed on).
    if (import.meta.env.DEV) {
      const settle = () => {
        eased.current = null;
        const w = worldAt(worldTime(), opts.current).weather;
        live.ground = { wet: Math.min(1, w.rain * 1.3), snow: Math.min(1, w.snow * 1.25) };
      };
      (window as unknown as { __world?: unknown }).__world = { skip: skipWorldTime, settle, live };
    }
    scene.background = texture;
    scene.fog = fog;
    return () => {
      scene.background = null;
      scene.fog = null;
      texture.dispose();
    };
  }, [scene, texture, fog]);

  const tmp = useMemo(() => new Color(), []);

  useFrame((_, delta) => {
    const t = worldTime();
    const dt = Math.min(delta, 0.25);
    const target = worldAt(t, opts.current);
    // Ease toward the target instead of jumping, so toggling day/night or weather
    // in the settings fades, and the light swings rather than snaps at dusk.
    const w = (eased.current = eased.current ? blendWorld(eased.current, target, 1 - Math.exp(-dt / EASE)) : target);
    live.world = w;
    live.time = t;
    live.ground = groundStep(live.ground, w.weather, dt);
    live.cold = Math.max(w.weather.cold, w.sky.night * 0.35);
    groundUniforms.uSnow.value = live.ground.snow;
    groundUniforms.uWet.value = live.ground.wet;
    windUniforms.uTime.value = t;
    windUniforms.uWind.value = w.weather.wind;
    const s = w.sky;

    const l = sun.current;
    if (l) {
      l.position.set(s.lightDir[0] * 14, s.lightDir[1] * 14, s.lightDir[2] * 14);
      l.color.setRGB(...s.lightColor);
      l.intensity = s.lightIntensity;
    }
    const h = hemi.current;
    if (h) {
      h.color.setRGB(...s.hemiSky);
      h.groundColor.setRGB(...s.hemiGround);
      h.intensity = s.hemiIntensity;
    }

    // Repaint the background gradient only when it has visibly changed.
    const key = css(s.backTop) + css(s.backBottom);
    if (key !== drawn.current) {
      drawn.current = key;
      const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
      g.addColorStop(0, css(s.backTop));
      g.addColorStop(1, css(s.backBottom));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      texture.needsUpdate = true;
    }

    // Mist rolls in from the far side of the table; clear weather has none.
    const f = w.weather.fog;
    fog.color.copy(tmp.setRGB(...s.backBottom));
    fog.near = 30 - f * 20;
    fog.far = 90 - f * 62;
  }, -1);

  return (
    <>
      <hemisphereLight ref={hemi} args={[0xfff1d8, 0x6c7d58, 1.35]} />
      <ambientLight intensity={0.18} color={0xffe9cc} />
      <directionalLight
        ref={sun}
        position={[5, 9, 4]}
        intensity={2.3}
        color={0xfff0d6}
        castShadow={shadows}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-camera-near={1}
        shadow-camera-far={30}
      />
    </>
  );
}
