import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  type Group,
} from 'three';
import type { HexId, Resource } from '../../engine';
import { TILE_TOP } from '../constants';
import { drawResourceIcon } from '../icons';
import type { HexLayout } from '../layout';
import type { Point3 } from '../actors';
import { RESOURCE_COLORS } from '../palette';
import { stockFor, type Stocks } from '../stock';

/** What the last dice roll did, for the board to show. `id` changes on every roll. */
export interface RollFx {
  id: number;
  total: number;
  /** Hexes that paid out (robbed hex excluded). */
  hexes: HexId[];
  /** One chip per card paid, rising from its hex. */
  gains: { hexId: HexId; resource: Resource; amount: number }[];
}

/** Seconds a roll's effects last. */
export const ROLL_FX_SECONDS = 2.2;

const ringGeo = new RingGeometry(0.5, 0.74, 6, 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 6);

const chipTextures = new Map<Resource, CanvasTexture>();
function chipTexture(r: Resource): CanvasTexture {
  const hit = chipTextures.get(r);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  // A small rounded card in the resource color with its icon.
  ctx.fillStyle = 'rgba(30, 22, 12, 0.35)';
  roundRect(ctx, 14, 18, 100, 100, 22);
  ctx.fill();
  ctx.fillStyle = '#fbf6ea';
  roundRect(ctx, 10, 10, 100, 100, 22);
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = `#${RESOURCE_COLORS[r].toString(16).padStart(6, '0')}`;
  roundRect(ctx, 13.5, 13.5, 93, 93, 19);
  ctx.stroke();
  drawResourceIcon(ctx, r, 60, 60, 64);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  chipTextures.set(r, t);
  return t;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Board side of a dice roll: a warm ring sweeps out of each paying hex, and a
 * card chip for every resource paid floats up from it and fades. Keyed by
 * roll id, so each roll plays once.
 */
interface BurstProps {
  fx: RollFx;
  hexes: HexLayout[];
  /** Tile stockpiles: a payout takes its cards from here. */
  stocks?: Stocks;
  /** Where each tile keeps its goods: chips rise from there. */
  piles?: Map<HexId, Point3>;
}

export function RollEffects({ fx, ...rest }: Omit<BurstProps, 'fx'> & { fx: RollFx | null }) {
  if (!fx) return null;
  return <RollBurst key={fx.id} fx={fx} {...rest} />;
}

function RollBurst({ fx, hexes, stocks, piles }: BurstProps) {
  // The paid cards leave the tile's pile. A pile can't go below empty: the player
  // still gets every card (the rules decide that), the board just runs out.
  useEffect(() => {
    if (!stocks) return;
    const per = new Map<HexId, number>();
    for (const g of fx.gains) per.set(g.hexId, (per.get(g.hexId) ?? 0) + g.amount);
    for (const [hex, n] of per) {
      const s = stockFor(stocks, hex);
      if (s.takenRoll === fx.id) continue; // already taken (effects can run twice in dev)
      s.takenRoll = fx.id;
      s.n = Math.max(0, s.n - n);
    }
  }, [fx, stocks]);
  const start = useRef<number | null>(null);
  const rings = useRef<(Mesh | null)[]>([]);
  const chips = useRef<(Sprite | null)[]>([]);
  const group = useRef<Group>(null);
  const ringMats = useMemo(
    () => fx.hexes.map(() => new MeshBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0, depthWrite: false })),
    [fx],
  );
  // Expand amounts into single chips, spread a little around the hex center.
  const chipList = useMemo(() => {
    const out: { hex: HexId; r: Resource; i: number; n: number }[] = [];
    for (const g of fx.gains) for (let k = 0; k < g.amount; k++) out.push({ hex: g.hexId, r: g.resource, i: 0, n: 0 });
    // Line up every chip from the same hex side by side, whoever it goes to.
    for (const c of out) {
      const same = out.filter((o) => o.hex === c.hex);
      c.i = same.indexOf(c);
      c.n = same.length;
    }
    return out.slice(0, 24);
  }, [fx]);
  const chipMats = useMemo(() => chipList.map((c) => new SpriteMaterial({ map: chipTexture(c.r), transparent: true, opacity: 0, depthWrite: false })), [chipList]);

  useFrame(({ clock }) => {
    start.current ??= clock.elapsedTime;
    const t = clock.elapsedTime - start.current;
    if (group.current) group.current.visible = t < ROLL_FX_SECONDS;
    fx.hexes.forEach((_, i) => {
      const m = rings.current[i];
      const mat = ringMats[i]!;
      if (!m) return;
      const u = Math.min(1, t / 1.1);
      m.scale.setScalar(0.5 + easeOut(u) * 0.6);
      mat.opacity = (1 - u) * 0.85;
    });
    chipList.forEach((c, i) => {
      const s = chips.current[i];
      if (!s) return;
      const delay = 0.25 + i * 0.05;
      const u = Math.max(0, Math.min(1, (t - delay) / 1.5));
      const pile = piles?.get(c.hex);
      const center = pile ?? { ...hexes[c.hex]!.center, y: TILE_TOP };
      const spread = (c.i - (c.n - 1) / 2) * 0.24;
      // Chips lift off the pile, then drift up to a line above the tile.
      const base = pile ? pile.y + 0.08 : TILE_TOP + 0.3;
      const x = center.x + spread * easeOut(u);
      s.position.set(x, base + easeOut(u) * (TILE_TOP + 1.0 - base), center.z + 0.05);
      const a = u <= 0 ? 0 : u < 0.15 ? u / 0.15 : u > 0.7 ? (1 - u) / 0.3 : 1;
      s.material.opacity = a;
      const pop = u < 0.2 ? 0.6 + (u / 0.2) * 0.4 : 1;
      s.scale.setScalar(0.34 * pop);
    });
  });

  return (
    <group ref={group}>
      {fx.hexes.map((h, i) => {
        const c = hexes[h]?.center;
        if (!c) return null;
        return (
          <mesh
            key={h}
            ref={(m) => {
              rings.current[i] = m;
            }}
            geometry={ringGeo}
            material={ringMats[i]}
            position={[c.x, TILE_TOP + 0.03, c.z]}
            renderOrder={30}
          />
        );
      })}
      {chipList.map((c, i) => (
        <sprite
          key={i}
          ref={(s) => {
            chips.current[i] = s;
          }}
          material={chipMats[i]}
          renderOrder={31}
        />
      ))}
    </group>
  );
}

/** Token pulse for the rolled number: a quick bounce, eased out. Returns a scale factor. */
export function tokenPulse(t: number): number {
  if (t < 0 || t > 1.2) return 1;
  const u = t / 1.2;
  return 1 + Math.sin(u * Math.PI * 3) * (1 - u) * 0.28;
}

