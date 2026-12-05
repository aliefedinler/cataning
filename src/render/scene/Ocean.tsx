import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Color, RingGeometry, Vector3 } from 'three';
import { OCEAN_RADIUS, WATER_LEVEL } from '../constants';
import type { Vec2 } from '../layout';
import { createOceanMaterial } from '../ocean';
import { SUN_DIRECTION } from './Lights';
import { live } from './live';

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
    const u = material.uniforms;
    u.uTime!.value += Math.min(dt, 0.1);
    // Follow the sun (or moon), tint with the hour and the weather, and roughen in the wind.
    const { sky, weather } = live.world;
    (u.uSunDir!.value as Vector3).set(...sky.lightDir);
    (u.uTint!.value as Color).setRGB(...sky.water);
    const g = Math.min(1, sky.lightIntensity / 2.3) * (1 - weather.cloud * 0.7);
    (u.uGlint!.value as Color).setRGB(sky.lightColor[0] * g, sky.lightColor[1] * g, sky.lightColor[2] * g);
    u.uWave!.value = 0.02 + weather.wind * 0.025;
  });
  return <mesh geometry={geometry} material={material} position={[0, WATER_LEVEL, 0]} />;
}
