import { useEffect, useMemo } from 'react';
import { buildIslandGeometry } from '../geometry/island';
import type { CoastLoop } from '../layout';

export function Island({ coast, shadows }: { coast: CoastLoop; shadows: boolean }) {
  const geometry = useMemo(() => buildIslandGeometry(coast), [coast]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} receiveShadow={shadows}>
      <meshStandardMaterial vertexColors flatShading roughness={0.95} />
    </mesh>
  );
}
