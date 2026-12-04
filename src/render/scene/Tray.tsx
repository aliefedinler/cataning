import { useMemo } from 'react';
import { DoubleSide, LatheGeometry, Vector2 } from 'three';
import { OCEAN_RADIUS } from '../constants';
import { WOOD } from '../palette';

/** The round wooden tray the sea sits in, like the base of a diorama. */
export function Tray({ shadows }: { shadows: boolean }) {
  const geometry = useMemo(() => {
    const R = OCEAN_RADIUS;
    const profile = [
      new Vector2(R - 0.02, -0.25),
      new Vector2(R - 0.02, 0.12),
      new Vector2(R + 0.05, 0.19),
      new Vector2(R + 0.3, 0.19),
      new Vector2(R + 0.38, 0.12),
      new Vector2(R + 0.38, -0.85),
      new Vector2(R + 0.3, -0.92),
      new Vector2(0, -0.92),
    ].reverse();
    return new LatheGeometry(profile, 96);
  }, []);
  return (
    <mesh geometry={geometry} receiveShadow={shadows} castShadow={false}>
      <meshStandardMaterial color={WOOD} roughness={0.8} flatShading side={DoubleSide} />
    </mesh>
  );
}
