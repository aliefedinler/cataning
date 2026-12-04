import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { MeshStandardMaterial, type Group } from 'three';
import type { Building, HexId, PlayerId } from '../../engine';
import { TILE_TOP } from '../constants';
import { cityGeometry, gloomGeometry, roadGeometry, settlementGeometry } from '../geometry/pieces';
import type { BoardLayout, Vec2 } from '../layout';
import { hash2 } from '../noise';

/** Ground height for pieces: the bottom of the bevel where tiles meet. */
export const PIECE_BASE = TILE_TOP - 0.045;
/** The Gloom stands just behind the number token so the number stays readable. */
export const GLOOM_OFFSET: Vec2 = { x: 0, z: -0.2 };

export interface PiecesData {
  buildings: (Building | null)[];
  roads: (PlayerId | null)[];
  robberHex: HexId;
}

export const pieceMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.7 });

/** A slight, stable turn per corner so a row of houses doesn't look stamped. */
export function buildingYaw(vertex: number): number {
  return (hash2(vertex, 17, 5) - 0.5) * 0.6;
}

export function Pieces({ layout, data, shadows }: { layout: BoardLayout; data: PiecesData; shadows: boolean }) {
  return (
    <group>
      {data.roads.map((owner, e) => {
        if (owner === null) return null;
        const edge = layout.edges[e]!;
        return (
          <mesh
            key={`r${e}`}
            geometry={roadGeometry(owner)}
            material={pieceMaterial}
            position={[edge.mid.x, PIECE_BASE, edge.mid.z]}
            rotation={[0, edge.yaw, 0]}
            scale={[edge.length * 0.66, 1, 1]}
            castShadow={shadows}
            receiveShadow={shadows}
          />
        );
      })}
      {data.buildings.map((b, v) => {
        if (!b) return null;
        const p = layout.vertices[v]!;
        return (
          <mesh
            key={`b${v}`}
            geometry={b.kind === 'city' ? cityGeometry(b.owner) : settlementGeometry(b.owner)}
            material={pieceMaterial}
            position={[p.x, PIECE_BASE, p.z]}
            rotation={[0, buildingYaw(v), 0]}
            castShadow={shadows}
            receiveShadow={shadows}
          />
        );
      })}
      <Gloom layout={layout} hex={data.robberHex} shadows={shadows} />
    </group>
  );
}

/** The robber figure. Glides to its new hex and hovers slightly, as if it never quite touches the ground. */
function Gloom({ layout, hex, shadows }: { layout: BoardLayout; hex: HexId; shadows: boolean }) {
  const ref = useRef<Group>(null);
  const target = useMemo(() => {
    const c = layout.hexes[hex]?.center ?? { x: 0, z: 0 };
    return { x: c.x + GLOOM_OFFSET.x, z: c.z + GLOOM_OFFSET.z };
  }, [layout, hex]);
  const placed = useRef(false);
  useFrame(({ clock }, dt) => {
    const g = ref.current;
    if (!g) return;
    if (!placed.current) {
      g.position.set(target.x, TILE_TOP, target.z);
      placed.current = true;
    }
    const k = 1 - Math.exp(-dt * 4);
    g.position.x += (target.x - g.position.x) * k;
    g.position.z += (target.z - g.position.z) * k;
    const moving = Math.hypot(target.x - g.position.x, target.z - g.position.z);
    const t = clock.elapsedTime;
    g.position.y = TILE_TOP + 0.03 + Math.sin(t * 1.6) * 0.012 + Math.min(moving, 0.6) * 0.5;
    g.rotation.z = Math.sin(t * 1.1) * 0.03;
  });
  return (
    <group ref={ref}>
      <mesh geometry={gloomGeometry()} material={pieceMaterial} castShadow={shadows} />
    </group>
  );
}
