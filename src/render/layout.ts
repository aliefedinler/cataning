import { getTopology, type Board, type EdgeId, type HexId, type PortKind, type Terrain, type VertexId } from '../engine';
import { DOCK_DISTANCE, HEX_SIZE, SQRT3 } from './constants';

/**
 * World positions for everything on the board, derived from the engine's integer lattice.
 * Pure math: no Three.js, so it is unit-tested in Node.
 *
 * Axes: x to the right, z toward the viewer (screen "down" in the engine's lattice),
 * y up. Row 0 of hexes is at the back (negative z).
 */
export interface Vec2 {
  x: number;
  z: number;
}

export interface HexLayout {
  id: HexId;
  center: Vec2;
  terrain: Terrain;
  number: number | null;
  /** True when at least one side faces the sea. */
  coastal: boolean;
}

export interface EdgeLayout {
  id: EdgeId;
  a: Vec2;
  b: Vec2;
  mid: Vec2;
  /** Rotation about +y that turns local +x toward b - a. */
  yaw: number;
  length: number;
}

export interface PortLayout {
  edgeId: EdgeId;
  kind: PortKind;
  ratio: 2 | 3;
  /** Midpoint of the coast edge. */
  mid: Vec2;
  /** Unit vector pointing out to sea. */
  normal: Vec2;
  /** Center of the dock platform in the water. */
  dock: Vec2;
  /** The two coast corners that use this port. */
  ends: [Vec2, Vec2];
}

export interface CoastLoop {
  /** Coast corners in clockwise order (seen from above, z toward the viewer). */
  points: Vec2[];
  /** Per corner: offsetting by `miter * d` moves both adjacent sides out by d. */
  miters: Vec2[];
  /** Per side i (points[i] → points[i+1]): outward unit normal. */
  normals: Vec2[];
}

export interface BoardLayout {
  hexes: HexLayout[];
  vertices: Vec2[];
  edges: EdgeLayout[];
  ports: PortLayout[];
  coast: CoastLoop;
  /** Distance from the origin to the farthest corner. */
  radius: number;
}

export function latticeToWorld(x: number, y: number, size = HEX_SIZE): Vec2 {
  return { x: ((x * SQRT3) / 2) * size, z: (y * size) / 2 };
}

/** Rotation about +y that points local +x along `d`. */
export function yawFor(d: Vec2): number {
  return Math.atan2(-d.z, d.x);
}

export function sub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, z: a.z - b.z };
}
export function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, z: a.z + b.z };
}
export function scale(a: Vec2, s: number): Vec2 {
  return { x: a.x * s, z: a.z * s };
}
export function length(a: Vec2): number {
  return Math.hypot(a.x, a.z);
}
export function normalize(a: Vec2): Vec2 {
  const l = length(a);
  return l === 0 ? { x: 0, z: 0 } : { x: a.x / l, z: a.z / l };
}
export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.z * b.z;
}
export function lerp2(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

export function boardLayout(board: Board): BoardLayout {
  const topo = getTopology(board);
  const vertices = topo.vertices.map((v) => latticeToWorld(v.x, v.y));
  const centers = topo.hexes.map((h) => latticeToWorld(h.x, h.y));
  const coastSet = new Set(topo.coast);

  const hexes: HexLayout[] = board.hexes.map((h, id) => ({
    id,
    center: centers[id]!,
    terrain: h.terrain,
    number: h.number,
    coastal: topo.hexes[id]!.edges.some((e) => coastSet.has(e)),
  }));

  const edges: EdgeLayout[] = topo.edges.map((e, id) => {
    const a = vertices[e.vertices[0]]!;
    const b = vertices[e.vertices[1]]!;
    const d = sub(b, a);
    return { id, a, b, mid: lerp2(a, b, 0.5), yaw: yawFor(d), length: length(d) };
  });

  const outward = (edgeId: EdgeId): Vec2 => {
    const e = topo.edges[edgeId]!;
    const hex = e.hexes[0]!;
    return normalize(sub(edges[edgeId]!.mid, centers[hex]!));
  };

  const ports: PortLayout[] = board.ports.map((p) => {
    const e = edges[p.edgeId]!;
    const normal = outward(p.edgeId);
    return {
      edgeId: p.edgeId,
      kind: p.kind,
      ratio: p.kind === 'any' ? 3 : 2,
      mid: e.mid,
      normal,
      dock: add(e.mid, scale(normal, DOCK_DISTANCE * HEX_SIZE)),
      ends: [e.a, e.b],
    };
  });

  // Walk the coast edges (already in clockwise order) to get an ordered corner loop.
  const order: VertexId[] = [];
  const coast = topo.coast;
  const first = topo.edges[coast[0]!]!.vertices;
  const second = topo.edges[coast[1]!]!.vertices;
  let cur = second.includes(first[0]) ? first[1] : first[0];
  for (const edgeId of coast) {
    order.push(cur);
    const [x, y] = topo.edges[edgeId]!.vertices;
    cur = x === cur ? y : x;
  }
  const points = order.map((v) => vertices[v]!);
  const normals = coast.map(outward);
  const miters = points.map((_, i) => {
    const before = normals[(i - 1 + normals.length) % normals.length]!;
    const after = normals[i]!;
    const m = normalize(add(before, after));
    return scale(m, 1 / dot(m, after));
  });

  const radius = Math.max(...vertices.map(length));
  return { hexes, vertices, edges, ports, coast: { points, miters, normals }, radius };
}

/**
 * Hex "norm": 0 at the center of a pointy-top hex, 1 on its sides (at apothem `a`).
 * Level sets are hexagons, which makes it handy for falloffs that respect tile shape.
 */
export function hexNorm(u: number, v: number, a: number): number {
  const k = SQRT3 / 2;
  return Math.max(Math.abs(u), Math.abs(0.5 * u + k * v), Math.abs(0.5 * u - k * v)) / a;
}

/** Corner i of a pointy-top hex (clockwise from the top, matching the engine). */
export function hexCorner(center: Vec2, radius: number, i: number): Vec2 {
  const angle = -Math.PI / 2 + (i * Math.PI) / 3;
  return { x: center.x + radius * Math.cos(angle), z: center.z + radius * Math.sin(angle) };
}
