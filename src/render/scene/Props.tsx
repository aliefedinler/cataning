import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, Euler, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { propGeometry } from '../geometry/models';
import { hash2 } from '../noise';
import { PROP_KINDS, type PropInstance, type PropKind } from '../props';
import { windUniforms } from './live';

const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });

/** Plants bend in the wind: the higher a vertex, the more it moves. Each plant has its own rhythm. */
const SWAYS = new Set<PropKind>(['pine', 'bush', 'wheat', 'deadbush']);
const swayMaterial = material.clone();
swayMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uTime = windUniforms.uTime;
  shader.uniforms.uWind = windUniforms.uWind;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 sw = instanceMatrix[3].xz;
      #else
        vec2 sw = vec2(0.0);
      #endif
      float sh = max(position.y, 0.0);
      float sp = uTime * (1.3 + uWind * 1.6) + sw.x * 1.7 + sw.y * 1.3;
      float sa = sh * sh * (0.12 + 0.4 * uWind);
      transformed.x += (sin(sp) + uWind * 0.6) * sa;
      transformed.z += cos(sp * 0.8) * sa * 0.5;`,
    );
};
swayMaterial.customProgramCacheKey = () => 'sway';

/** All decoration on the board: one instanced mesh per prop kind. */
export function Props({ instances, shadows }: { instances: PropInstance[]; shadows: boolean }) {
  const byKind = useMemo(() => {
    const map = new Map<PropKind, PropInstance[]>();
    for (const p of instances) {
      let list = map.get(p.kind);
      if (!list) map.set(p.kind, (list = []));
      list.push(p);
    }
    return map;
  }, [instances]);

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
      args={[propGeometry(kind), SWAYS.has(kind) ? swayMaterial : material, instances.length]}
      castShadow={shadows}
      receiveShadow={shadows}
      raycast={() => null}
    />
  );
}
