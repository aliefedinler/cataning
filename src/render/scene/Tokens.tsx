import { useMemo } from 'react';
import { CircleGeometry, CylinderGeometry, MeshStandardMaterial } from 'three';
import { TILE_TOP, TOKEN_HEIGHT, TOKEN_LIFT, TOKEN_RADIUS } from '../constants';
import type { HexId } from '../../engine';
import type { HexLayout } from '../layout';
import { TOKEN_EDGE, WOOD_DARK } from '../palette';
import { tokenTexture } from '../textures';
import { YawToCamera } from './Billboard';

const disc = new CylinderGeometry(TOKEN_RADIUS, TOKEN_RADIUS * 0.97, TOKEN_HEIGHT, 40);
const face = new CircleGeometry(TOKEN_RADIUS * 0.985, 40).rotateX(-Math.PI / 2);
const peg = new CylinderGeometry(0.035, 0.045, TOKEN_LIFT + 0.02, 8);
/** The printed face is a decal on the disc: pulled forward in depth so it never fights the disc's top. */
const DECAL = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 } as const;
const edgeMaterial = new MeshStandardMaterial({ color: TOKEN_EDGE, roughness: 0.7 });
const pegMaterial = new MeshStandardMaterial({ color: WOOD_DARK, roughness: 0.9, flatShading: true });

/** Number tokens: thick discs on short pegs, turned to face the camera. The robbed hex's token is dimmed. */
export function Tokens({ hexes, shadows, robberHex = null }: { hexes: HexLayout[]; shadows: boolean; robberHex?: HexId | null }) {
  const numbered = hexes.filter((h) => h.number !== null);
  const faces = useMemo(
    () => new Map(numbered.map((h) => [h.number!, new MeshStandardMaterial({ map: tokenTexture(h.number!), roughness: 0.75, ...DECAL })])),
    // Materials depend only on which numbers exist (always 2..12 minus 7 on a full board).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [numbered.map((h) => h.number).join(',')],
  );
  const dimmed = useMemo(
    () => new Map([...faces].map(([n, m]) => [n, new MeshStandardMaterial({ map: m.map, color: 0x6f6a72, roughness: 0.75, ...DECAL })])),
    [faces],
  );
  const y = TILE_TOP + TOKEN_LIFT;
  return (
    <group>
      {numbered.map((h) => (
        <group key={h.id} position={[h.center.x, 0, h.center.z]}>
          <mesh geometry={peg} material={pegMaterial} position={[0, TILE_TOP + (TOKEN_LIFT + 0.02) / 2 - 0.02, 0]} castShadow={shadows} />
          <YawToCamera position={[0, y + TOKEN_HEIGHT / 2, 0]}>
            <mesh geometry={disc} material={edgeMaterial} castShadow={shadows} receiveShadow={shadows} />
            <mesh geometry={face} material={(h.id === robberHex ? dimmed : faces).get(h.number!)} position={[0, TOKEN_HEIGHT / 2 + 0.003, 0]} receiveShadow={shadows} />
          </YawToCamera>
        </group>
      ))}
    </group>
  );
}
