import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, Euler, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { HexTile } from '../../engine';
import { tileSeed } from '../decor';
import { propGeometry } from '../geometry/models';
import type { HexLayout } from '../layout';
import { hash2 } from '../noise';
import { placeProps, PROP_KINDS, type PropInstance, type PropKind } from '../props';

interface PropsProps {
  hexes: HexLayout[];
  tiles: HexTile[];
  density: number;
  shadows: boolean;
}

const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });

/** All decoration on the board: one instanced mesh per prop kind. */
export function Props({ hexes, tiles, density, shadows }: PropsProps) {
  const byKind = useMemo(() => {
    const map = new Map<PropKind, PropInstance[]>();
    for (const h of hexes) {
      for (const p of placeProps(h.terrain, h.center, tileSeed(tiles[h.id]!, h.id), density)) {
        let list = map.get(p.kind);
        if (!list) map.set(p.kind, (list = []));
        list.push(p);
      }
    }
    return map;
  }, [hexes, tiles, density]);

  return (
    <group>
      {PROP_KINDS.filter((k) => byKind.has(k)).map((k) => (
        <PropBatch key={`${k}:${byKind.get(k)!.length}`} kind={k} instances={byKind.get(k)!} shadows={shadows} />
      ))}
    </group>
  );
}

function PropBatch({ kind, instances, shadows }: { kind: PropKind; instances: PropInstance[]; shadows: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4();
    const q = new Quaternion();
    const e = new Euler();
    const pos = new Vector3();
    const scl = new Vector3();
    const tint = new Color();
    instances.forEach((p, i) => {
      q.setFromEuler(e.set(0, p.yaw, 0));
      m.compose(pos.set(p.x, p.y, p.z), q, scl.setScalar(p.scale));
      mesh.setMatrixAt(i, m);
      // Small brightness variation so repeated models don't look stamped.
      const v = 0.9 + hash2(Math.round(p.x * 100), Math.round(p.z * 100), 3) * 0.2;
      mesh.setColorAt(i, tint.setScalar(v));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [instances]);
  return (
    <instancedMesh
      ref={ref}
      args={[propGeometry(kind), material, instances.length]}
      castShadow={shadows}
      receiveShadow={shadows}
      raycast={() => null}
    />
  );
}
