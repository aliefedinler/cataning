import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type ReactNode } from 'react';
import { AdditiveBlending, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, type Group, type Mesh } from 'three';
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
  // Pieces already on the board when the scene mounts (a loaded save) appear without the drop.
  const initial = useRef<Set<string> | null>(null);
  initial.current ??= new Set([
    ...data.roads.flatMap((o, e) => (o === null ? [] : [`r${e}`])),
    ...data.buildings.flatMap((b, v) => (b ? [`b${v}${b.kind}`] : [])),
  ]);
  const fresh = (key: string) => !initial.current!.has(key);
  return (
    <group>
      {data.roads.map((owner, e) => {
        if (owner === null) return null;
        const edge = layout.edges[e]!;
        const key = `r${e}`;
        return (
          <Drop key={key} animate={fresh(key)} position={[edge.mid.x, PIECE_BASE, edge.mid.z]} dust={0.09}>
            <mesh
              geometry={roadGeometry(owner)}
              material={pieceMaterial}
              rotation={[0, edge.yaw, 0]}
              scale={[edge.length * 0.66, 1, 1]}
              castShadow={shadows}
              receiveShadow={shadows}
            />
          </Drop>
        );
      })}
      {data.buildings.map((b, v) => {
        if (!b) return null;
        const p = layout.vertices[v]!;
        // The key includes the kind, so a city replacing a settlement drops in too.
        const key = `b${v}${b.kind}`;
        return (
          <Drop key={key} animate={fresh(key)} position={[p.x, PIECE_BASE, p.z]} dust={b.kind === 'city' ? 0.16 : 0.12}>
            <mesh
              geometry={b.kind === 'city' ? cityGeometry(b.owner) : settlementGeometry(b.owner)}
              material={pieceMaterial}
              rotation={[0, buildingYaw(v), 0]}
              castShadow={shadows}
              receiveShadow={shadows}
            />
          </Drop>
        );
      })}
      <Gloom layout={layout} hex={data.robberHex} shadows={shadows} />
    </group>
  );
}

const dustGeo = new RingGeometry(0.55, 1, 20, 1).rotateX(-Math.PI / 2);

/**
 * A newly built piece falls in from above, lands with a small squash and a
 * puff of dust. Pieces that were already there just sit.
 */
function Drop({ animate, position, dust, children }: { animate: boolean; position: [number, number, number]; dust: number; children: ReactNode }) {
  const body = useRef<Group>(null);
  const ring = useRef<Mesh>(null);
  const t0 = useRef<number | null>(null);
  const done = useRef(!animate);
  const dustMat = useMemo(
    () => (animate ? new MeshBasicMaterial({ color: 0xfff1d6, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }) : null),
    [animate],
  );
  useFrame(({ clock }) => {
    if (done.current) return;
    const g = body.current;
    if (!g) return;
    t0.current ??= clock.elapsedTime;
    const t = clock.elapsedTime - t0.current;
    const FALL = 0.32;
    if (t < FALL) {
      const u = t / FALL;
      g.position.y = (1 - u * u) * 0.45;
      g.scale.set(0.9, 1.12, 0.9);
    } else {
      const u = Math.min(1, (t - FALL) / 0.35);
      const squash = Math.sin(u * Math.PI * 2) * (1 - u) * 0.18;
      g.position.y = 0;
      g.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
    }
    const r = ring.current;
    if (r && dustMat) {
      const u = Math.max(0, Math.min(1, (t - FALL) / 0.6));
      r.visible = t >= FALL && u < 1;
      r.scale.setScalar(dust * (0.4 + u));
      dustMat.opacity = (1 - u) * 0.55;
    }
    if (t > FALL + 0.7) {
      g.position.y = 0;
      g.scale.set(1, 1, 1);
      if (r) r.visible = false;
      done.current = true;
    }
  });
  return (
    <group position={position}>
      <group ref={body} position={[0, animate ? 0.45 : 0, 0]}>
        {children}
      </group>
      {dustMat && <mesh ref={ring} geometry={dustGeo} material={dustMat} position={[0, 0.012, 0]} visible={false} renderOrder={25} />}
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
