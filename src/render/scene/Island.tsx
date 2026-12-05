import { useEffect, useMemo } from 'react';
import { MeshStandardMaterial } from 'three';
import { buildIslandGeometry } from '../geometry/island';
import type { CoastLoop } from '../layout';
import { weatherMaterial } from './weather-surface';

// The beach darkens when wet and takes only a light dusting of snow.
const material = weatherMaterial(new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }), 0.12, 'coast');

export function Island({ coast, shadows }: { coast: CoastLoop; shadows: boolean }) {
  const geometry = useMemo(() => buildIslandGeometry(coast), [coast]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} material={material} receiveShadow={shadows} />
  );
}
