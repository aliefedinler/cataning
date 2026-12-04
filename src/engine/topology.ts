import type { Board, EdgeId, HexId, PortKind, VertexId } from './types';

/**
 * Board graph: hexes, vertices (intersections) and edges (paths), with adjacency.
 *
 * Geometry uses an integer lattice so every computation is exact:
 * - pointy-top hexes, axial coords (q, r), r grows downward (screen-style)
 * - lattice x unit = sqrt(3)/2 * hexSize, lattice y unit = hexSize / 2
 * - hex center = (2q + r, 3r)
 * - corners, clockwise from the top: (0,-2) (1,-1) (1,1) (0,2) (-1,1) (-1,-1)
 * The render layer converts with worldX = x * sqrt(3)/2 * size, worldZ = y * size/2.
 *
 * Ids are assigned in a fixed order (hex order, then corner order), so the same hex
 * list always gives the same ids on every machine.
 */

export interface HexNode {
  q: number;
  r: number;
  x: number;
  y: number;
  /** Clockwise from the top corner. */
  vertices: VertexId[];
  /** edges[i] joins vertices[i] and vertices[(i + 1) % 6]. */
  edges: EdgeId[];
  neighbors: HexId[];
}

export interface VertexNode {
  x: number;
  y: number;
  hexes: HexId[];
  edges: EdgeId[];
  neighbors: VertexId[];
}

export interface EdgeNode {
  vertices: [VertexId, VertexId];
  hexes: HexId[];
}

export interface Topology {
  hexes: HexNode[];
  vertices: VertexNode[];
  edges: EdgeNode[];
  /** Coastal edges (one land hex) in clockwise order, starting just right of straight up. */
  coast: EdgeId[];
}

const CORNERS: readonly (readonly [number, number])[] = [
  [0, -2],
  [1, -1],
  [1, 1],
  [0, 2],
  [-1, 1],
  [-1, -1],
];

const AXIAL_NEIGHBORS: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

/** The 19 hexes of the standard board, row by row from the top. */
export const STANDARD_HEX_COORDS: readonly { q: number; r: number }[] = (() => {
  const out: { q: number; r: number }[] = [];
  for (let r = -2; r <= 2; r++) {
    for (let q = -2; q <= 2; q++) {
      if (Math.abs(q + r) <= 2) out.push({ q, r });
    }
  }
  return out;
})();

export function buildTopology(coords: readonly { q: number; r: number }[]): Topology {
  const hexes: HexNode[] = [];
  const vertices: VertexNode[] = [];
  const edges: EdgeNode[] = [];
  const vertexByKey = new Map<string, VertexId>();
  const edgeByKey = new Map<string, EdgeId>();
  const hexByKey = new Map<string, HexId>();

  coords.forEach((c, i) => hexByKey.set(`${c.q},${c.r}`, i));

  coords.forEach((c, hexId) => {
    const cx = 2 * c.q + c.r;
    const cy = 3 * c.r;
    const hv: VertexId[] = [];
    for (const [dx, dy] of CORNERS) {
      const x = cx + dx;
      const y = cy + dy;
      const key = `${x},${y}`;
      let v = vertexByKey.get(key);
      if (v === undefined) {
        v = vertices.length;
        vertices.push({ x, y, hexes: [], edges: [], neighbors: [] });
        vertexByKey.set(key, v);
      }
      vertices[v]!.hexes.push(hexId);
      hv.push(v);
    }
    const he: EdgeId[] = [];
    for (let i = 0; i < 6; i++) {
      const a = hv[i]!;
      const b = hv[(i + 1) % 6]!;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = `${lo}-${hi}`;
      let e = edgeByKey.get(key);
      if (e === undefined) {
        e = edges.length;
        edges.push({ vertices: [lo, hi], hexes: [] });
        edgeByKey.set(key, e);
        vertices[lo]!.edges.push(e);
        vertices[hi]!.edges.push(e);
        vertices[lo]!.neighbors.push(hi);
        vertices[hi]!.neighbors.push(lo);
      }
      edges[e]!.hexes.push(hexId);
      he.push(e);
    }
    const neighbors: HexId[] = [];
    for (const [dq, dr] of AXIAL_NEIGHBORS) {
      const n = hexByKey.get(`${c.q + dq},${c.r + dr}`);
      if (n !== undefined) neighbors.push(n);
    }
    hexes.push({ q: c.q, r: c.r, x: cx, y: cy, vertices: hv, edges: he, neighbors });
  });

  // Coast, clockwise. Exact integer angle comparison around the board centroid.
  const n = hexes.length;
  let sx = 0;
  let sy = 0;
  for (const h of hexes) {
    sx += h.x;
    sy += h.y;
  }
  // Direction of an edge midpoint from the centroid, scaled by 2n to stay integer.
  const dir = (e: EdgeId): [number, number] => {
    const [a, b] = edges[e]!.vertices;
    const va = vertices[a]!;
    const vb = vertices[b]!;
    return [n * (va.x + vb.x) - 2 * sx, n * (va.y + vb.y) - 2 * sy];
  };
  // Clockwise angle from "up" on screen == counter-clockwise angle of m = (-y, x).
  const half = (mx: number, my: number) => (my < 0 || (my === 0 && mx < 0) ? 1 : 0);
  const coast = edges
    .map((_, i) => i)
    .filter((e) => edges[e]!.hexes.length === 1)
    .sort((ea, eb) => {
      const [ax, ay] = dir(ea);
      const [bx, by] = dir(eb);
      const amx = -ay;
      const amy = ax;
      const bmx = -by;
      const bmy = bx;
      const ha = half(amx, amy);
      const hb = half(bmx, bmy);
      if (ha !== hb) return ha - hb;
      const cross = amx * bmy - amy * bmx;
      return cross > 0 ? -1 : cross < 0 ? 1 : ea - eb;
    });

  return { hexes, vertices, edges, coast };
}

const byKey = new Map<string, Topology>();
const byBoard = new WeakMap<Board, Topology>();

/** Topology for a board. Cached by board object, then by hex coordinates. */
export function getTopology(board: Board): Topology {
  let topo = byBoard.get(board);
  if (topo) return topo;
  const key = board.hexes.map((h) => `${h.q},${h.r}`).join(';');
  topo = byKey.get(key);
  if (!topo) {
    topo = buildTopology(board.hexes);
    byKey.set(key, topo);
  }
  byBoard.set(board, topo);
  return topo;
}

export const STANDARD_TOPOLOGY: Topology = buildTopology(STANDARD_HEX_COORDS);

/** Port kinds a vertex has access to (0 or 1 entries on the standard board). */
export function portsAtVertex(board: Board, topo: Topology, v: VertexId): PortKind[] {
  const out: PortKind[] = [];
  for (const p of board.ports) {
    const [a, b] = topo.edges[p.edgeId]!.vertices;
    if (a === v || b === v) out.push(p.kind);
  }
  return out;
}

export function edgeBetween(topo: Topology, a: VertexId, b: VertexId): EdgeId | null {
  for (const e of topo.vertices[a]!.edges) {
    const [x, y] = topo.edges[e]!.vertices;
    if ((x === a && y === b) || (x === b && y === a)) return e;
  }
  return null;
}

export function otherEnd(topo: Topology, e: EdgeId, v: VertexId): VertexId {
  const [a, b] = topo.edges[e]!.vertices;
  return a === v ? b : a;
}
