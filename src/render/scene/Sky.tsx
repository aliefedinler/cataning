import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { CanvasTexture, Color, DirectionalLight, Fog, HemisphereLight, SRGBColorSpace } from 'three';
import { blendWorld, cinematicWorld, groundStep, skipWorldTime, worldAt, worldTime, type RGB, type WorldOptions, type WorldState } from '../../world';
import { groundUniforms, live, windUniforms } from './live';

/** Seconds for the scene to ease into a new state (a settings change, the sun handing over to the moon). */
const EASE = 2.5;
/** Half-width of the sun's shadow map in play (the whole island), and while the opening flight is close in. */
const SHADOW_EXTENT = 7;
const CLOSE_SHADOW_EXTENT = 2.8;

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
  const cinematic = useMemo(cinematicWorld, []);

  useFrame((_, delta) => {
    const t = worldTime();
    const dt = Math.min(delta, 0.25);
    const game = worldAt(t, opts.current);
    // The opening flight is lit by a low morning sun, and hands over to the game's sky as it lands.
    const c = live.cinematic;
    const target = c > 0 ? blendWorld(game, cinematic, c) : game;
    // Ease toward the target instead of jumping, so toggling day/night or weather
    // in the settings fades, and the light swings rather than snaps at dusk.
    const w = (eased.current = eased.current && c < 0.999 ? blendWorld(eased.current, target, 1 - Math.exp(-dt / EASE)) : target);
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
      // In the opening flight the shadow map follows what the camera looks at and covers less
      // ground, so close-up shadows are crisp; in play it covers the whole island.
      const fx = live.focus.x * c;
      const fz = live.focus.z * c;
      l.position.set(fx + s.lightDir[0] * 14, s.lightDir[1] * 14, fz + s.lightDir[2] * 14);
      l.target.position.set(fx, 0, fz);
      l.target.updateMatrixWorld();
      const extent = SHADOW_EXTENT + (CLOSE_SHADOW_EXTENT - SHADOW_EXTENT) * c;
      const cam = l.shadow.camera;
      if (Math.abs(cam.right - extent) > 1e-3) {
        cam.left = -extent;
        cam.right = extent;
        cam.top = extent;
        cam.bottom = -extent;
        cam.updateProjectionMatrix();
      }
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
    // The opening flight adds aerial haze, which gives depth at eye level and hides the table's edge.
    fog.near = 30 - f * 20 + (2.5 - (30 - f * 20)) * c;
    fog.far = 90 - f * 62 + (10 - (90 - f * 62)) * c;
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
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-camera-near={1}
        shadow-camera-far={30}
      />
    </>
  );
}
