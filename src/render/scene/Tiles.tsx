import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { MeshStandardMaterial } from 'three';
import type { HexId, HexTile } from '../../engine';
import { tileSeed } from '../decor';
import { buildTileGeometry } from '../geometry/tile';
import type { HexLayout } from '../layout';

interface TilesProps {
  hexes: HexLayout[];
  tiles: HexTile[];
  subdivisions: number;
  shadows: boolean;
  onHover?: (hex: HexId | null) => void;
}

/** The 19 land tiles. Each is its own mesh so pointer events know which hex they hit. */
export function Tiles({ hexes, tiles, subdivisions, shadows, onHover }: TilesProps) {
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92 }), []);
  const geometries = useMemo(
    () => hexes.map((h) => buildTileGeometry(h.terrain, tileSeed(tiles[h.id]!, h.id), subdivisions)),
    [hexes, tiles, subdivisions],
  );
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries]);
  useEffect(() => () => material.dispose(), [material]);

  const over = (id: HexId) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHover?.(id);
  };
  const out = () => onHover?.(null);

  return (
    <group>
      {hexes.map((h, i) => (
        <mesh
          key={h.id}
          geometry={geometries[i]}
          material={material}
          position={[h.center.x, 0, h.center.z]}
          castShadow={shadows}
          receiveShadow={shadows}
          onPointerMove={onHover ? over(h.id) : undefined}
          onPointerOut={onHover ? out : undefined}
          userData={{ hexId: h.id }}
        />
      ))}
    </group>
  );
}
