import { useFrame } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import { Vector3, type Group } from 'three';

const dir = new Vector3();

/**
 * Turns its children about +y so their front (+z) faces back along the camera's
 * view direction. All tokens and signs share one heading, so they stay upright,
 * readable and neatly aligned from any orbit angle.
 */
export function YawToCamera({ position, children }: { position: [number, number, number]; children: ReactNode }) {
  const ref = useRef<Group>(null);
  useFrame(({ camera }) => {
    const g = ref.current;
    if (!g) return;
    camera.getWorldDirection(dir);
    g.rotation.y = Math.atan2(-dir.x, -dir.z);
  });
  return (
    <group ref={ref} position={position}>
      {children}
    </group>
  );
}
