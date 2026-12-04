import { OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useRef, type ComponentRef } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';

/** How far the orbit target may wander from the island center when panning. */
const PAN_LIMIT = 3.4;
/** Default view direction (from target toward camera): a 3/4 tabletop angle. */
const VIEW_DIR = new Vector3(0, 10.2, 9.4).normalize();
const TARGET = new Vector3(0, 0, 0.3);

/**
 * Tabletop camera: orbit, zoom and pan, kept within limits so the diorama
 * stays framed. Touch: one finger orbits, two fingers pinch-zoom and pan.
 * Until the player moves the camera, it re-frames the island whenever the
 * window changes shape.
 */
export function CameraRig({ fitRadius }: { fitRadius: number }) {
  const ref = useRef<ComponentRef<typeof OrbitControls>>(null);
  const touched = useRef(false);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  useEffect(() => {
    if (touched.current || !(camera instanceof PerspectiveCamera)) return;
    const d = fitDistance(camera, size.width / size.height, fitRadius);
    camera.position.copy(TARGET).addScaledVector(VIEW_DIR, d);
    camera.lookAt(TARGET);
    ref.current?.target.copy(TARGET);
    ref.current?.update();
  }, [camera, size.width, size.height, fitRadius]);

  const clamp = () => {
    const c = ref.current;
    if (!c) return;
    const t = c.target;
    const d = Math.hypot(t.x, t.z);
    if (d > PAN_LIMIT || t.y !== 0) {
      const k = d > PAN_LIMIT ? PAN_LIMIT / d : 1;
      const dx = t.x * k - t.x;
      const dz = t.z * k - t.z;
      const dy = -t.y;
      t.set(t.x + dx, 0, t.z + dz);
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
      minDistance={5}
      maxDistance={19}
      minPolarAngle={0.28}
      maxPolarAngle={1.12}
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
