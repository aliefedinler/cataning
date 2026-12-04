import { RingGeometry } from 'three';
import { TILE_TOP } from '../constants';
import type { Vec2 } from '../layout';

// A hexagonal ring on the tile's rim (pointy-top: corners at 30° + k·60° before the x-rotation).
const ring = new RingGeometry(0.8, 0.9, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2);

/** Soft outline on the hovered tile. Drawn on top so terrain bumps never hide it. */
export function HexHighlight({ center }: { center: Vec2 | null }) {
  if (!center) return null;
  return (
    <mesh geometry={ring} position={[center.x, TILE_TOP + 0.012, center.z]} renderOrder={10}>
      <meshBasicMaterial color={0xfff6dc} transparent opacity={0.85} depthTest={false} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
