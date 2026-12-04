import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { CircleGeometry, CylinderGeometry, MeshStandardMaterial, Vector3, type Group } from 'three';
import type { ReactNode } from 'react';
import type { PortKind } from '../../engine';
import { buildDockGeometry, signPosition, SIGN_RADIUS } from '../geometry/dock';
import type { PortLayout } from '../layout';
import { WOOD_DARK } from '../palette';
import { portTexture } from '../textures';
import { YawToCamera } from './Billboard';

const board = new CylinderGeometry(SIGN_RADIUS, SIGN_RADIUS, 0.04, 40).rotateX(Math.PI / 2);
const face = new CircleGeometry(SIGN_RADIUS * 0.97, 40);
/** Face sits 3 mm proud of the board's front (0.02). */
const FACE_Z = 0.023;
/**
 * The sign tips back to face the camera's height: a little from a low angle,
 * almost flat from straight above, so the trade stays readable from any view.
 */
const LEAN_MIN = 0.25;
const LEAN_MAX = 1.3;
const toCam = new Vector3();
const here = new Vector3();
const boardMaterial = new MeshStandardMaterial({ color: WOOD_DARK, roughness: 0.85 });
const dockMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
const faceMaterials = new Map<PortKind, MeshStandardMaterial>();
function faceMaterial(kind: PortKind): MeshStandardMaterial {
  let m = faceMaterials.get(kind);
  if (!m) {
    // A little self-light keeps the sign readable on the shadowed side of the island.
    m = new MeshStandardMaterial({
      map: portTexture(kind),
      roughness: 0.8,
      emissive: 0xffffff,
      emissiveMap: portTexture(kind),
      emissiveIntensity: 0.22,
      // The face is a decal on the board: pull it forward in depth so it never fights the board.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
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
              <Lean>
                <mesh geometry={board} material={boardMaterial} castShadow={shadows} />
                <mesh geometry={face} material={faceMaterial(p.kind)} position={[0, 0, FACE_Z]} />
              </Lean>
            </YawToCamera>
          </group>
        );
      })}
    </group>
  );
}

function Lean({ children }: { children: ReactNode }) {
  const ref = useRef<Group>(null);
  useFrame(({ camera }) => {
    const g = ref.current;
    if (!g) return;
    g.getWorldPosition(here);
    toCam.copy(camera.position).sub(here).normalize();
    const elevation = Math.asin(Math.max(-1, Math.min(1, toCam.y)));
    g.rotation.x = -Math.min(LEAN_MAX, Math.max(LEAN_MIN, elevation));
  });
  return <group ref={ref}>{children}</group>;
}
