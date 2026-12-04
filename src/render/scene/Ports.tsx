import { useEffect, useMemo } from 'react';
import { CircleGeometry, CylinderGeometry, MeshStandardMaterial } from 'three';
import type { PortKind } from '../../engine';
import { buildDockGeometry, signPosition, SIGN_RADIUS } from '../geometry/dock';
import type { PortLayout } from '../layout';
import { WOOD_DARK } from '../palette';
import { portTexture } from '../textures';
import { YawToCamera } from './Billboard';

const board = new CylinderGeometry(SIGN_RADIUS, SIGN_RADIUS, 0.03, 32).rotateX(Math.PI / 2);
const face = new CircleGeometry(SIGN_RADIUS * 0.97, 32);
const boardMaterial = new MeshStandardMaterial({ color: WOOD_DARK, roughness: 0.85 });
const dockMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
const faceMaterials = new Map<PortKind, MeshStandardMaterial>();
function faceMaterial(kind: PortKind): MeshStandardMaterial {
  let m = faceMaterials.get(kind);
  if (!m) {
    m = new MeshStandardMaterial({ map: portTexture(kind), roughness: 0.8 });
    faceMaterials.set(kind, m);
  }
  return m;
}

/** Docks with gangways, and a round sign showing the trade each one offers. */
export function Ports({ ports, shadows }: { ports: PortLayout[]; shadows: boolean }) {
  const docks = useMemo(() => ports.map(buildDockGeometry), [ports]);
  useEffect(() => () => docks.forEach((g) => g.dispose()), [docks]);
  return (
    <group>
      {ports.map((p, i) => {
        const s = signPosition(p);
        return (
          <group key={p.edgeId}>
            <mesh geometry={docks[i]} material={dockMaterial} castShadow={shadows} receiveShadow={shadows} />
            <YawToCamera position={[s.x, s.y, s.z]}>
              <mesh geometry={board} material={boardMaterial} castShadow={shadows} />
              <mesh geometry={face} material={faceMaterial(p.kind)} position={[0, 0, 0.0155]} />
            </YawToCamera>
          </group>
        );
      })}
    </group>
  );
}
