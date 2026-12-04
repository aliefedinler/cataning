import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { RingGeometry } from 'three';
import { OCEAN_RADIUS, WATER_LEVEL } from '../constants';
import type { Vec2 } from '../layout';
import { createOceanMaterial } from '../ocean';
import { SUN_DIRECTION } from './Lights';

export function Ocean({ hexCenters, segments }: { hexCenters: Vec2[]; segments: [number, number] }) {
  const geometry = useMemo(() => {
    const g = new RingGeometry(0.01, OCEAN_RADIUS, segments[0], segments[1]);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [segments]);
  const material = useMemo(
    () => createOceanMaterial({ hexCenters, radius: OCEAN_RADIUS, sunDirection: SUN_DIRECTION }),
    [hexCenters],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame((_, dt) => {
    material.uniforms.uTime!.value += Math.min(dt, 0.1);
  });
  return <mesh geometry={geometry} material={material} position={[0, WATER_LEVEL, 0]} />;
}
