import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { CircleGeometry, Color, CylinderGeometry, Euler, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { TILE_TOP, TOKEN_HEIGHT, TOKEN_LIFT, TOKEN_RADIUS } from '../constants';
import type { HexId } from '../../engine';
import type { HexLayout } from '../layout';
import { TOKEN_EDGE, WOOD_DARK } from '../palette';
import { tokenTexture } from '../textures';
import { makeAtlas, setCell, atlasMaterial, withCells } from './atlas';
import { tokenPulse } from './RollFx';

const disc = new CylinderGeometry(TOKEN_RADIUS, TOKEN_RADIUS * 0.97, TOKEN_HEIGHT, 40);
const face = new CircleGeometry(TOKEN_RADIUS * 0.985, 40).rotateX(-Math.PI / 2);
const peg = new CylinderGeometry(0.035, 0.045, TOKEN_LIFT + 0.02, 8);
const edgeMaterial = new MeshStandardMaterial({ color: TOKEN_EDGE, roughness: 0.7 });
const pegMaterial = new MeshStandardMaterial({ color: WOOD_DARK, roughness: 0.9, flatShading: true });
const NUMBERS = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12];
const DIM = new Color(0x6f6a72);
const WHITE = new Color(0xffffff);

/** Scale of a token `t` seconds after it appears: a quick overshooting pop. */
function popIn(t: number): number {
  if (t <= 0) return 0.001;
  if (t >= 0.45) return 1;
  const k = t / 0.45;
  const c = 1.9;
  return Math.max(0.001, 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2));
}

const _m = new Matrix4();
const _f = new Matrix4().makeTranslation(0, TOKEN_HEIGHT / 2 + 0.003, 0);
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();
const _dir = new Vector3();

/**
 * Number tokens: thick discs on short pegs, turned to face the camera. The
 * robbed hex's token is dimmed; the rolled number bounces. All tokens are drawn
 * with three instanced meshes (pegs, discs, faces from one texture atlas).
 */
export function Tokens({
  hexes,
  shadows,
  robberHex = null,
  rolled = null,
}: {
  hexes: HexLayout[];
  shadows: boolean;
  robberHex?: HexId | null;
  /** The last roll; its tokens bounce once when `id` changes. */
  rolled?: { id: number; total: number } | null;
}) {
  const numbered = useMemo(() => hexes.filter((h) => h.number !== null), [hexes]);
  const n = Math.max(1, numbered.length);

  const meshes = useMemo(() => {
    const atlas = makeAtlas(NUMBERS.map(tokenTexture));
    // The printed face is a decal on the disc: pulled forward in depth so it never fights the disc's top.
    const faceMaterial = atlasMaterial(
      new MeshStandardMaterial({ map: atlas.texture, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
      atlas,
      'token',
    );
    const faceGeo = withCells(face, n);
    numbered.forEach((h, i) => setCell(faceGeo, i, atlas.cell(NUMBERS.indexOf(h.number!))));
    const pegs = new InstancedMesh(peg, pegMaterial, n);
    const discs = new InstancedMesh(disc, edgeMaterial, n);
    const faces = new InstancedMesh(faceGeo, faceMaterial, n);
    numbered.forEach((h, i) => {
      pegs.setMatrixAt(i, _m.makeTranslation(h.center.x, TILE_TOP + (TOKEN_LIFT + 0.02) / 2 - 0.02, h.center.z));
      faces.setColorAt(i, WHITE);
    });
    for (const m of [pegs, discs, faces]) {
      m.frustumCulled = false;
      m.raycast = () => {};
    }
    return { pegs, discs, faces, atlas, faceGeo, faceMaterial };
  }, [numbered, n]);

  useEffect(
    () => () => {
      meshes.atlas.texture.dispose();
      meshes.faceGeo.dispose();
      meshes.faceMaterial.dispose();
    },
    [meshes],
  );

  // The robbed token is dimmed.
  useEffect(() => {
    numbered.forEach((h, i) => meshes.faces.setColorAt(i, h.id === robberHex ? DIM : WHITE));
    if (meshes.faces.instanceColor) meshes.faces.instanceColor.needsUpdate = true;
  }, [numbered, robberHex, meshes]);

  // When the bounce for the current roll started (set on its first frame).
  const bounce = useRef<{ id: number; t0: number | null } | null>(null);
  // When the tokens appeared: they pop up onto their pegs (after the opening flight, or a new island).
  const born = useRef<number | null>(null);
  if (rolled && bounce.current?.id !== rolled.id) bounce.current = { id: rolled.id, t0: null };

  useFrame(({ camera, clock }) => {
    camera.getWorldDirection(_dir);
    _q.setFromEuler(_e.set(0, Math.atan2(-_dir.x, -_dir.z), 0));
    const b = bounce.current;
    if (b && b.t0 === null) b.t0 = clock.elapsedTime;
    const k = b && rolled ? tokenPulse(clock.elapsedTime - b.t0!) : 1;
    born.current ??= clock.elapsedTime;
    const age = clock.elapsedTime - born.current;
    const y = TILE_TOP + TOKEN_LIFT + TOKEN_HEIGHT / 2;
    numbered.forEach((h, i) => {
      const s = (rolled && rolled.total === h.number ? k : 1) * popIn(age - i * 0.03);
      _m.compose(_p.set(h.center.x, y + (s - 1) * 0.25, h.center.z), _q, _s.setScalar(s));
      meshes.discs.setMatrixAt(i, _m);
      meshes.faces.setMatrixAt(i, _m.multiply(_f));
    });
    meshes.discs.instanceMatrix.needsUpdate = true;
    meshes.faces.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <primitive object={meshes.pegs} castShadow={shadows} />
      <primitive object={meshes.discs} castShadow={shadows} receiveShadow={shadows} />
      <primitive object={meshes.faces} receiveShadow={shadows} />
    </group>
  );
}
