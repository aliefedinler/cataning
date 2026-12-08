import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { PerspectiveCamera, Spherical, Vector3 } from 'three';
import { frame } from '../framing';

/** How far the orbit target may wander from the island center when panning. */
const PAN_LIMIT = 4.4;
/** Farthest zoom-out on a wide screen; narrow (portrait) screens may go farther so the whole island fits. */
const MAX_DISTANCE = 19;
/** Closest zoom: a villager (0.155 tall) fills a good part of the view. */
const MIN_DISTANCE = 0.9;
/** Camera near plane = distance to the orbit target × this, kept within [NEAR_MIN, NEAR_MAX]. */
const NEAR_PER_DISTANCE = 0.03;
const NEAR_MIN = 0.02;
const NEAR_MAX = 0.5;
/** Default view direction (from target toward camera): a 3/4 tabletop angle. */
export const VIEW_DIR = new Vector3(0, 10.2, 9.4).normalize();
/** Straight down, nudged a hair toward the player so "up" on screen is the far side of the table. */
const TOP_DIR = new Vector3(0, 1, 0.0005).normalize();
/** The orbit target stays on the tile-top plane, so close zooms land on the land, not under it. */
const TARGET_Y = 0.26;
export const TARGET = new Vector3(0, TARGET_Y, 0.3);
const TOP_TARGET = new Vector3(0, TARGET_Y, 0);
/** Seconds for the camera to glide to a preset view. */
const GLIDE = 0.7;
/** Seconds to settle into a new framing when the free part of the screen changes. */
const SETTLE = 1.6;

/**
 * Tilt limits follow the zoom. From far away any tilt is fine, straight down
 * included. Close in, a top-down view of a 1.5 cm villager shows only a hat, so
 * the camera is eased toward eye level (MIN tilt rises), and it may go lower
 * than from afar (MAX tilt rises) to look across a tile.
 */
const tiltLimits = (distance: number): [number, number] => {
  const near = Math.min(1, Math.max(0, (4.5 - distance) / (4.5 - MIN_DISTANCE))); // 0 far … 1 closest
  const s = near * near * (3 - 2 * near);
  return [s * 0.95, 1.22 + s * 0.24];
};

export type CameraView = 'table' | 'top';

/** The table view with nothing on screen around the island: where the opening flight lands. */
export function tablePose(camera: PerspectiveCamera, aspect: number, fitRadius: number): { position: Vector3; target: Vector3 } {
  const fit = frame(camera, aspect, fitRadius, TARGET, VIEW_DIR);
  return { position: fit.target.clone().addScaledVector(VIEW_DIR, fit.distance), target: fit.target };
}

/** Screen space covered by the interface (CSS pixels), which framing keeps the island out of. */
export interface ViewInsets {
  top: number;
  bottom: number;
  /** A side panel (the setup screen's), if any. */
  left?: number;
  right?: number;
}

/** A request to move to a preset view; bump `n` to ask again for the same view. */
export interface CameraViewRequest {
  kind: CameraView;
  n: number;
}

interface Glide {
  t: number;
  fromTarget: Vector3;
  toTarget: Vector3;
  from: Spherical;
  to: Spherical;
  /** How long the glide takes. */
  seconds: number;
}

/**
 * Tabletop camera: orbit, zoom and pan, kept within limits so the diorama
 * stays framed. Zoom goes toward the cursor and close enough to watch a single
 * villager at work. Touch: one finger orbits, two fingers pinch-zoom and pan.
 * Until the player moves the camera, it re-frames the island whenever the
 * window changes shape. `view` glides to the 3/4 table view or straight down.
 */
export function CameraRig({ fitRadius, view, insets }: { fitRadius: number; view?: CameraViewRequest | undefined; insets?: ViewInsets | undefined }) {
  const ref = useRef<ComponentRef<typeof OrbitControls>>(null);
  const touched = useRef(false);
  const glide = useRef<Glide | null>(null);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  const insetTop = insets?.top ?? 0;
  const insetBottom = insets?.bottom ?? 0;
  const insetLeft = insets?.left ?? 0;
  const insetRight = insets?.right ?? 0;
  const fits = useMemo(() => {
    if (!(camera instanceof PerspectiveCamera)) {
      const none = (t: Vector3) => ({ distance: MAX_DISTANCE, target: t.clone() });
      return { table: none(TARGET), top: none(TOP_TARGET) };
    }
    const aspect = size.width / size.height;
    // The part of the screen the interface leaves free, in normalized device coordinates.
    const free: [number, number] = [-1 + (2 * insetBottom) / size.height, 1 - (2 * insetTop) / size.height];
    const freeX: [number, number] = [-1 + (2 * insetLeft) / size.width, 1 - (2 * insetRight) / size.width];
    return {
      table: frame(camera, aspect, fitRadius, TARGET, VIEW_DIR, free, freeX),
      top: frame(camera, aspect, fitRadius, TOP_TARGET, TOP_DIR, free, freeX),
    };
  }, [camera, size.width, size.height, fitRadius, insetTop, insetBottom, insetLeft, insetRight]);

  // Frame the island: at once the first time, then by gliding (a window resize, the setup panel
  // appearing after the opening flight), until the player moves the camera themselves.
  const placed = useRef(false);
  useEffect(() => {
    const c = ref.current;
    if (touched.current || !(camera instanceof PerspectiveCamera)) return;
    if (placed.current && c && !glide.current) {
      const to = new Spherical().setFromVector3(VIEW_DIR);
      to.radius = fits.table.distance;
      const from = new Spherical().setFromVector3(c.object.position.clone().sub(c.target));
      glide.current = { t: 0, fromTarget: c.target.clone(), toTarget: fits.table.target.clone(), from, to, seconds: SETTLE };
      return;
    }
    if (glide.current) return;
    placed.current = true;
    camera.position.copy(fits.table.target).addScaledVector(VIEW_DIR, fits.table.distance);
    camera.lookAt(fits.table.target);
    c?.target.copy(fits.table.target);
    c?.update();
  }, [camera, fits]);

  // Glide to a requested preset view.
  useEffect(() => {
    const c = ref.current;
    if (!view || !c) return;
    const top = view.kind === 'top';
    const fit = top ? fits.top : fits.table;
    const toTarget = fit.target.clone();
    const to = new Spherical().setFromVector3(top ? TOP_DIR : VIEW_DIR);
    to.radius = fit.distance;
    const from = new Spherical().setFromVector3(c.object.position.clone().sub(c.target));
    // Turn the short way round.
    while (to.theta - from.theta > Math.PI) to.theta -= Math.PI * 2;
    while (to.theta - from.theta < -Math.PI) to.theta += Math.PI * 2;
    glide.current = { t: 0, fromTarget: c.target.clone(), toTarget, from, to, seconds: GLIDE };
    // The fit distance now reflects a deliberate choice, so window resizes should re-frame again.
    touched.current = false;
  }, [view, fits]);

  const tmp = useMemo(() => ({ s: new Spherical(), v: new Vector3() }), []);

  useFrame((_, dt) => {
    const c = ref.current;
    if (!c || !(camera instanceof PerspectiveCamera)) return;

    const g = glide.current;
    if (g) {
      g.t = Math.min(1, g.t + dt / g.seconds);
      const k = g.t * g.t * (3 - 2 * g.t);
      c.target.lerpVectors(g.fromTarget, g.toTarget, k);
      tmp.s.set(
        g.from.radius + (g.to.radius - g.from.radius) * k,
        g.from.phi + (g.to.phi - g.from.phi) * k,
        g.from.theta + (g.to.theta - g.from.theta) * k,
      );
      camera.position.copy(c.target).add(tmp.v.setFromSpherical(tmp.s));
      camera.lookAt(c.target);
      if (g.t >= 1) glide.current = null;
    }

    const distance = camera.position.distanceTo(c.target);
    // Tilt limits follow the zoom; skipped mid-glide so the glide is not bent by them.
    const [minTilt, maxTilt] = g ? [0, Math.PI / 2] : tiltLimits(distance);
    c.minPolarAngle = minTilt;
    c.maxPolarAngle = maxTilt;

    // Near plane follows the zoom. A fixed near of 0.02 (needed to stand 0.9 from a villager) leaves
    // under one depth-buffer step between a sign's face and its board at the default distance, which
    // shows as flicker while zooming. Scaling near with distance keeps depth precision roughly constant.
    const near = Math.min(NEAR_MAX, Math.max(NEAR_MIN, distance * NEAR_PER_DISTANCE));
    if (Math.abs(near - camera.near) > camera.near * 0.02) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
  });

  const clamp = () => {
    const c = ref.current;
    if (!c) return;
    const t = c.target;
    const d = Math.hypot(t.x, t.z);
    if (d > PAN_LIMIT || t.y !== TARGET_Y) {
      const k = d > PAN_LIMIT ? PAN_LIMIT / d : 1;
      const dx = t.x * k - t.x;
      const dz = t.z * k - t.z;
      const dy = TARGET_Y - t.y;
      t.set(t.x + dx, TARGET_Y, t.z + dz);
      c.object.position.set(c.object.position.x + dx, c.object.position.y + dy, c.object.position.z + dz);
    }
  };

  return (
    <OrbitControls
      ref={ref}
      makeDefault
      target={[TARGET.x, TARGET.y, TARGET.z]}
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.6}
      zoomSpeed={0.8}
      panSpeed={0.8}
      screenSpacePanning={false}
      minDistance={MIN_DISTANCE}
      maxDistance={Math.max(MAX_DISTANCE, fits.table.distance * 1.15, fits.top.distance * 1.05)}
      minPolarAngle={0}
      maxPolarAngle={1.22}
      zoomToCursor
      onStart={() => {
        touched.current = true;
        glide.current = null; // the player takes over mid-glide
      }}
      onChange={clamp}
    />
  );
}
