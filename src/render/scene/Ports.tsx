import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { BufferGeometry, CircleGeometry, CylinderGeometry, Euler, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RESOURCES, type PortKind } from '../../engine';
import { buildDockGeometry, signPosition, SIGN_RADIUS } from '../geometry/dock';
import type { PortLayout } from '../layout';
import { WOOD_DARK } from '../palette';
import { portTexture } from '../textures';
import { atlasMaterial, makeAtlas, setCell, withCells } from './atlas';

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
const KINDS: PortKind[] = ['any', ...RESOURCES];

const _m = new Matrix4();
const _f = new Matrix4().makeTranslation(0, 0, FACE_Z);
const _q = new Quaternion();
const _e = new Euler(0, 0, 0, 'YXZ');
const _s = new Vector3(1, 1, 1);
const _dir = new Vector3();

/**
 * Docks with gangways, and a round sign showing the trade each one offers.
 * All docks are one merged mesh; boards and faces are one instanced mesh each
 * (faces from a texture atlas), so the whole harbor costs three draw calls.
 */
export function Ports({ ports, shadows, signs = true }: { ports: PortLayout[]; shadows: boolean; /** Show the trade signs (hidden in the opening flight). */ signs?: boolean }) {
  const n = Math.max(1, ports.length);
  const built = useMemo(() => {
    const parts = ports.map(buildDockGeometry);
    const docks = parts.length ? mergeGeometries(parts, false)! : new BufferGeometry();
    parts.forEach((g) => g.dispose());
    const atlas = makeAtlas(KINDS.map(portTexture));
    // A little self-light keeps the sign readable on the shadowed side of the island.
    // The face is a decal on the board: pulled forward in depth so it never fights the board.
    const faceMaterial = atlasMaterial(
      new MeshStandardMaterial({
        map: atlas.texture,
        roughness: 0.8,
        emissive: 0xffffff,
        emissiveMap: atlas.texture,
        emissiveIntensity: 0.22,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      }),
      atlas,
      'port',
    );
    const faceGeo = withCells(face, n);
    ports.forEach((p, i) => setCell(faceGeo, i, atlas.cell(KINDS.indexOf(p.kind))));
    const boards = new InstancedMesh(board, boardMaterial, n);
    const faces = new InstancedMesh(faceGeo, faceMaterial, n);
    for (const m of [boards, faces]) {
      m.frustumCulled = false;
      m.raycast = () => {};
    }
    return { docks, boards, faces, atlas, faceGeo, faceMaterial, signs: ports.map(signPosition) };
  }, [ports, n]);
  useEffect(
    () => () => {
      built.docks.dispose();
      built.atlas.texture.dispose();
      built.faceGeo.dispose();
      built.faceMaterial.dispose();
    },
    [built],
  );

  useFrame(({ camera }) => {
    // Every sign turns to the camera's heading, and tips back to face the camera's height.
    camera.getWorldDirection(_dir);
    const yaw = Math.atan2(-_dir.x, -_dir.z);
    built.signs.forEach((s, i) => {
      here.set(s.x, s.y, s.z);
      toCam.copy(camera.position).sub(here).normalize();
      const elevation = Math.asin(Math.max(-1, Math.min(1, toCam.y)));
      _q.setFromEuler(_e.set(-Math.min(LEAN_MAX, Math.max(LEAN_MIN, elevation)), yaw, 0));
      _m.compose(here, _q, _s);
      built.boards.setMatrixAt(i, _m);
      built.faces.setMatrixAt(i, _m.multiply(_f));
    });
    built.boards.instanceMatrix.needsUpdate = true;
    built.faces.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <mesh geometry={built.docks} material={dockMaterial} castShadow={shadows} receiveShadow={shadows} />
      {signs && <primitive object={built.boards} castShadow={shadows} />}
      {signs && <primitive object={built.faces} />}
    </group>
  );
}
