import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';

/** How far the orbit target may wander from the island center when panning. */
const PAN_LIMIT = 4.4;
/** Farthest zoom-out on a wide screen; narrow (portrait) screens may go farther so the whole island fits. */
const MAX_DISTANCE = 19;
/** Camera near plane = distance to the orbit target × this, kept within [NEAR_MIN, NEAR_MAX]. */
const NEAR_PER_DISTANCE = 0.03;
const NEAR_MIN = 0.02;
const NEAR_MAX = 0.5;
/** Default view direction (from target toward camera): a 3/4 tabletop angle. */
const VIEW_DIR = new Vector3(0, 10.2, 9.4).normalize();
/** The orbit target stays on the tile-top plane, so close zooms land on the land, not under it. */
const TARGET_Y = 0.26;
const TARGET = new Vector3(0, TARGET_Y, 0.3);

/**
 * Tabletop camera: orbit, zoom and pan, kept within limits so the diorama
 * stays framed. Zoom goes toward the cursor and close enough to watch a single
 * villager at work. Touch: one finger orbits, two fingers pinch-zoom and pan.
 * Until the player moves the camera, it re-frames the island whenever the
 * window changes shape.
 */
export function CameraRig({ fitRadius }: { fitRadius: number }) {
  const ref = useRef<ComponentRef<typeof OrbitControls>>(null);
  const touched = useRef(false);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  const fit = useMemo(
    () => (camera instanceof PerspectiveCamera ? fitDistance(camera, size.width / size.height, fitRadius) : MAX_DISTANCE),
    [camera, size.width, size.height, fitRadius],
  );

  useEffect(() => {
    if (touched.current || !(camera instanceof PerspectiveCamera)) return;
    const d = fit;
    camera.position.copy(TARGET).addScaledVector(VIEW_DIR, d);
    camera.lookAt(TARGET);
    ref.current?.target.copy(TARGET);
    ref.current?.update();
  }, [camera, fit]);

  // Near plane follows the zoom. A fixed near of 0.02 (needed to stand 0.9 from a villager) leaves
  // under one depth-buffer step between a sign's face and its board at the default distance, which
  // shows as flicker while zooming. Scaling near with distance keeps depth precision roughly constant.
  useFrame(() => {
    const c = ref.current;
    if (!c || !(camera instanceof PerspectiveCamera)) return;
    const near = Math.min(NEAR_MAX, Math.max(NEAR_MIN, camera.position.distanceTo(c.target) * NEAR_PER_DISTANCE));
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
      minDistance={0.9}
      maxDistance={Math.max(MAX_DISTANCE, fit * 1.15)}
      minPolarAngle={0.28}
      maxPolarAngle={1.22}
      zoomToCursor
      onStart={() => {
        touched.current = true;
      }}
      onChange={clamp}
    />
  );
}

/**
 * Smallest camera distance (along VIEW_DIR) at which a circle of `radius` on the
 * table, plus some height, fits inside the view with a small margin.
 */
function fitDistance(base: PerspectiveCamera, aspect: number, radius: number): number {
  const cam = base.clone();
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  const points: Vector3[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    for (const y of [0, 0.6]) points.push(new Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
  }
  const fits = (d: number) => {
    cam.position.copy(TARGET).addScaledVector(VIEW_DIR, d);
    cam.lookAt(TARGET);
    cam.updateMatrixWorld();
    return points.every((p) => {
      const v = p.clone().project(cam);
      return Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.92;
    });
  };
  let lo = 4;
  let hi = 40;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}
