import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  SphereGeometry,
  type BufferGeometry,
} from 'three';
import type { EdgeId, HexId, PlayerId, VertexId } from '../../engine';
import { TILE_TOP } from '../constants';
import { cityGeometry, gloomGeometry, playerColor, roadGeometry, settlementGeometry } from '../geometry/pieces';
import type { BoardLayout } from '../layout';
import { buildingYaw, GLOOM_OFFSET, PIECE_BASE } from './Pieces';

/** Where the current player may put something, as the UI worked it out from the legal moves. */
export interface TargetSet {
  player: PlayerId;
  piece: 'settlement' | 'city' | 'road' | 'robber';
  vertices: VertexId[];
  edges: EdgeId[];
  hexes: HexId[];
}

export type Pick = { kind: 'vertex'; id: VertexId } | { kind: 'edge'; id: EdgeId } | { kind: 'hex'; id: HexId };

const ringGeo = new RingGeometry(0.085, 0.13, 28).rotateX(-Math.PI / 2);
const bigRingGeo = new RingGeometry(0.22, 0.27, 32).rotateX(-Math.PI / 2);
const dotGeo = new CircleGeometry(0.06, 20).rotateX(-Math.PI / 2);
const barGeo = new BoxGeometry(1, 0.035, 0.1);
const innerBarGeo = new BoxGeometry(1, 0.036, 0.045);
const hexRingGeo = new RingGeometry(0.74, 0.86, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2);
const vertexHit = new SphereGeometry(0.17, 10, 8);
const cityHit = new SphereGeometry(0.26, 10, 8);
const edgeHit = new BoxGeometry(1, 0.16, 0.17);
const hexHit = new CylinderGeometry(0.8, 0.8, 0.36, 6);
const hidden = new MeshBasicMaterial({ visible: false });

function overlay(color: number): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
}

const ghostMaterial = new MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  transparent: true,
  opacity: 0.6,
  // Writing depth keeps the ghost's own faces in order (no shimmer as the camera moves);
  // the glowing markers ignore depth, so they still show through it.
  depthWrite: true,
  emissive: new Color(0xffffff),
  emissiveIntensity: 0.15,
});

/**
 * Glowing markers on every legal spot, a see-through "ghost" of the piece on the
 * spot under the pointer, and click/tap handling. With a mouse one click places;
 * on touch the first tap shows the ghost and a second tap on the same spot places.
 */
export function Targets({ layout, targets, onPick }: { layout: BoardLayout; targets: TargetSet; onPick: (p: Pick) => void }) {
  const [hover, setHover] = useState<Pick | null>(null);
  const [armed, setArmed] = useState<Pick | null>(null);
  const cream = useMemo(() => overlay(0xfff4d6), []);
  const tint = useMemo(() => overlay(playerColor(targets.player)), [targets.player]);
  const hot = useMemo(() => overlay(0xffffff), []);
  useEffect(
    () => () => {
      cream.dispose();
      tint.dispose();
      hot.dispose();
    },
    [cream, tint, hot],
  );

  // Clear stale hover when the set of targets changes.
  const key = `${targets.piece}:${targets.vertices.join(',')}:${targets.edges.join(',')}:${targets.hexes.join(',')}`;
  useEffect(() => {
    setHover(null);
    setArmed(null);
  }, [key]);
  useEffect(() => {
    document.body.style.cursor = hover ? 'pointer' : '';
    return () => {
      document.body.style.cursor = '';
    };
  }, [hover]);

  useFrame(({ clock }) => {
    const pulse = 0.78 + 0.22 * Math.sin(clock.elapsedTime * 4);
    cream.opacity = pulse;
    tint.opacity = 0.75 + 0.25 * Math.sin(clock.elapsedTime * 4 + 1);
    hot.opacity = 0.95;
  });

  const same = (a: Pick | null, b: Pick) => a !== null && a.kind === b.kind && a.id === b.id;
  const handlers = (p: Pick) => ({
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      if (e.pointerType !== 'touch') setHover(p);
    },
    onPointerOut: () => setHover((h) => (same(h, p) ? null : h)),
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (e.delta > 8) return; // the pointer moved: that was a camera drag
      const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch';
      if (touch && !same(armed, p)) {
        setArmed(p);
        setHover(p);
        return;
      }
      setArmed(null);
      setHover(null);
      onPick(p);
    },
  });

  const ghost = hover ?? armed;
  const city = targets.piece === 'city';
  return (
    <group>
      {targets.vertices.map((v) => {
        const p = layout.vertices[v]!;
        const pick: Pick = { kind: 'vertex', id: v };
        const isHot = same(ghost, pick);
        return (
          <group key={`v${v}`} position={[p.x, 0, p.z]}>
            <mesh geometry={city ? bigRingGeo : ringGeo} material={isHot ? hot : cream} position={[0, TILE_TOP + (city ? 0.3 : 0.03), 0]} renderOrder={20} />
            {!city && <mesh geometry={dotGeo} material={tint} position={[0, TILE_TOP + 0.031, 0]} renderOrder={21} />}
            <mesh geometry={city ? cityHit : vertexHit} material={hidden} position={[0, TILE_TOP + 0.05, 0]} {...handlers(pick)} />
          </group>
        );
      })}
      {targets.edges.map((id) => {
        const e = layout.edges[id]!;
        const pick: Pick = { kind: 'edge', id };
        return (
          <group key={`e${id}`} position={[e.mid.x, 0, e.mid.z]} rotation={[0, e.yaw, 0]}>
            <mesh geometry={barGeo} material={same(ghost, pick) ? hot : cream} position={[0, TILE_TOP + 0.02, 0]} scale={[e.length * 0.5, 1, 1]} renderOrder={20} />
            <mesh geometry={innerBarGeo} material={tint} position={[0, TILE_TOP + 0.021, 0]} scale={[e.length * 0.42, 1, 1]} renderOrder={21} />
            <mesh geometry={edgeHit} material={hidden} position={[0, TILE_TOP, 0]} scale={[e.length * 0.62, 1, 1]} {...handlers(pick)} />
          </group>
        );
      })}
      {targets.hexes.map((id) => {
        const c = layout.hexes[id]!.center;
        const pick: Pick = { kind: 'hex', id };
        return (
          <group key={`h${id}`} position={[c.x, 0, c.z]}>
            <mesh geometry={hexRingGeo} material={same(ghost, pick) ? hot : cream} position={[0, TILE_TOP + 0.015, 0]} renderOrder={20} />
            <mesh geometry={hexHit} material={hidden} position={[0, TILE_TOP + 0.05, 0]} {...handlers(pick)} />
          </group>
        );
      })}
      {ghost && <Ghost layout={layout} targets={targets} pick={ghost} />}
    </group>
  );
}

function Ghost({ layout, targets, pick }: { layout: BoardLayout; targets: TargetSet; pick: Pick }) {
  let geometry: BufferGeometry;
  let position: [number, number, number];
  let rotation: [number, number, number] = [0, 0, 0];
  let scale: [number, number, number] = [1, 1, 1];
  if (pick.kind === 'vertex') {
    const p = layout.vertices[pick.id]!;
    geometry = targets.piece === 'city' ? cityGeometry(targets.player) : settlementGeometry(targets.player);
    position = [p.x, PIECE_BASE + 0.01, p.z];
    rotation = [0, buildingYaw(pick.id), 0];
    if (targets.piece === 'city') scale = [1.04, 1.04, 1.04];
  } else if (pick.kind === 'edge') {
    const e = layout.edges[pick.id]!;
    geometry = roadGeometry(targets.player);
    position = [e.mid.x, PIECE_BASE + 0.01, e.mid.z];
    rotation = [0, e.yaw, 0];
    scale = [e.length * 0.66, 1, 1];
  } else {
    const c = layout.hexes[pick.id]!.center;
    geometry = gloomGeometry();
    position = [c.x + GLOOM_OFFSET.x, TILE_TOP + 0.03, c.z + GLOOM_OFFSET.z];
  }
  return <mesh geometry={geometry} material={ghostMaterial} position={position} rotation={rotation} scale={scale} renderOrder={15} />;
}
