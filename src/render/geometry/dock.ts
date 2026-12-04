import type { BufferGeometry } from 'three';
import { SAND_TOP } from '../constants';
import { add, scale, type PortLayout } from '../layout';
import { WOOD, WOOD_DARK } from '../palette';
import { MeshBuilder } from './builder';

/** Deck height of the dock platforms. */
export const DOCK_DECK = 0.1;
/** Where the sign hangs (center height). */
export const SIGN_HEIGHT = 0.5;
export const SIGN_RADIUS = 0.24;

/**
 * A wooden dock out in the water with two gangways back to the coast corners
 * that can use it, and a post for the sign. World coordinates, one mesh per port.
 */
export function buildDockGeometry(p: PortLayout): BufferGeometry {
  const m = new MeshBuilder();
  const wood = m.color(WOOD);
  const woodLight = m.color(WOOD, 1.15);
  const dark = m.color(WOOD_DARK);
  const n = p.normal;
  const across = { x: -n.z, z: n.x };
  const yaw = Math.atan2(-n.z, n.x);
  const depth = 0.26;
  const width = 0.4;

  // Deck planks (alternating shade), then posts down into the sea.
  const planks = 5;
  for (let i = 0; i < planks; i++) {
    const t = (i + 0.5) / planks - 0.5;
    const c = add(p.dock, scale(across, t * width));
    m.box(c.x, DOCK_DECK - 0.015, c.z, depth, 0.03, width / planks - 0.006, i % 2 ? wood : woodLight, yaw);
  }
  for (const [a, b] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    const c = add(add(p.dock, scale(n, (a * depth) / 2.3)), scale(across, (b * width) / 2.3));
    m.box(c.x, -0.15, c.z, 0.04, 0.5, 0.04, dark, yaw);
  }

  // Gangways from each coast corner (stepped onto the sand) to the deck's near corners.
  for (const end of p.ends) {
    const side = (end.x - p.mid.x) * across.x + (end.z - p.mid.z) * across.z > 0 ? 1 : -1;
    const onSand = add(end, scale(n, 0.12));
    const target = add(add(p.dock, scale(n, -depth / 2)), scale(across, side * width * 0.3));
    m.beam([onSand.x, SAND_TOP + 0.02, onSand.z], [target.x, DOCK_DECK - 0.01, target.z], 0.075, 0.022, wood);
  }

  // Sign post at the back of the deck.
  const post = add(p.dock, scale(n, depth * 0.2));
  m.box(post.x, (DOCK_DECK + SIGN_HEIGHT) / 2, post.z, 0.035, SIGN_HEIGHT - DOCK_DECK, 0.035, dark, yaw);
  return m.build();
}

/** Where a port's sign is centered (world). */
export function signPosition(p: PortLayout): { x: number; y: number; z: number } {
  const c = add(p.dock, scale(p.normal, 0.26 * 0.2 + 0.03));
  return { x: c.x, y: SIGN_HEIGHT + 0.06, z: c.z };
}
