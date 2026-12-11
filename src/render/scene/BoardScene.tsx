import { useEffect, useMemo } from 'react';
import type { Board, HexId } from '../../engine';
import { placeActors } from '../actors';
import { tileSeed } from '../decor';
import { boardLayout } from '../layout';
import { placeProps } from '../props';
import type { Point3 } from '../actors';
import type { Stocks } from '../stock';
import { QUALITY, type Quality } from '../quality';
import { Boats, Clouds, glowMaterial, Gulls, NightLights, Rain, Snow, WINDOW_Y, type Lamp } from './Ambient';
import { HexHighlight } from './HexHighlight';
import { Island } from './Island';
import { Ocean } from './Ocean';
import { DOCK_DECK } from '../geometry/dock';
import { Pieces, type PiecesData } from './Pieces';
import { Sky } from './Sky';
import type { WorldOptions } from '../../world';
import { Ports } from './Ports';
import { Props } from './Props';
import { Tiles } from './Tiles';
import { Targets, type Pick, type TargetSet } from './Targets';
import { RollEffects, type RollFx } from './RollFx';
import { RollLight } from './RollLight';
import { Tokens } from './Tokens';
import { Tray } from './Tray';
import { Villagers } from './Villagers';

export interface BoardSceneProps {
  board: Board;
  quality: Quality;
  hoveredHex?: HexId | null;
  onHoverHex?: (hex: HexId | null) => void;
  /** Pieces on the board. Omit for an empty board (the M2 viewer). */
  pieces?: PiecesData;
  /** Legal spots to highlight for the player whose turn it is. */
  targets?: TargetSet | null;
  onPick?: (pick: Pick) => void;
  /** The last dice roll, to show on the board (token bounce, rolled hexes lit and the rest dimmed, rising cards). */
  roll?: RollFx | null;
  /** Day and night cycle and weather on or off. Both on when absent. */
  world?: WorldOptions;
  /** The opening flight is playing: the island without its game markings (number tokens, port signs, hover ring). */
  cinematic?: boolean;
}

const WORLD_DEFAULT: WorldOptions = { cycle: true, weather: true };
/** Rain streaks per quality level. */
const RAIN = { low: 120, medium: 320, high: 600 } as const;
/** Snowflakes per quality level. */
const SNOWFLAKES = { low: 150, medium: 400, high: 800 } as const;

/**
 * Everything inside the canvas. Reads the board and pieces it is given and
 * reports clicks on legal spots through onPick; it never changes game state.
 */
export function BoardScene({ board, quality, hoveredHex = null, onHoverHex, pieces, targets, onPick, roll = null, world = WORLD_DEFAULT, cinematic = false }: BoardSceneProps) {
  const q = QUALITY[quality];
  const layout = useMemo(() => boardLayout(board), [board]);
  const centers = useMemo(() => layout.hexes.map((h) => h.center), [layout]);
  const hovered = hoveredHex === null ? null : (layout.hexes[hoveredHex]?.center ?? null);
  // Decoration and inhabitants for every tile, deterministic from the tile seed.
  const life = useMemo(() => {
    const piles = new Map<HexId, Point3>();
    const tiles = layout.hexes.map((h) => {
      const seed = tileSeed(board.hexes[h.id]!, h.id);
      const t = placeActors(h.terrain, h.center, seed, placeProps(h.terrain, h.center, seed, q.propDensity), q.propDensity);
      // Everyone on a tile works for the same stockpile.
      for (const a of t.actors) a.hex = h.id;
      if (t.pile) piles.set(h.id, t.pile);
      return t;
    });
    const all = { props: tiles.flatMap((t) => t.props), actors: tiles.flatMap((t) => t.actors), effects: tiles.flatMap((t) => t.effects), piles };
    // Dev-only: lets the console find villagers to look at. Stripped from production builds.
    if (import.meta.env.DEV) (window as unknown as { __life?: unknown }).__life = all;
    return all;
  }, [layout, board, q.propDensity]);
  // What each tile has made and not yet paid out. Lives as long as the board does;
  // workers add to it each frame and dice payouts take from it (display only).
  const stocks = useMemo<Stocks>(() => new Map(), [layout]);
  useEffect(() => {
    // Dev-only: lets the console watch the piles.
    if (import.meta.env.DEV) (window as unknown as { __stocks?: Stocks }).__stocks = stocks;
  }, [stocks]);
  // Lights that come on at night: one in every building, one on each dock, the kilns.
  const glow = useMemo(() => glowMaterial(), []);
  const lamps = useMemo<Lamp[]>(() => {
    const out: Lamp[] = [];
    pieces?.buildings.forEach((b, v) => {
      if (!b) return;
      const p = layout.vertices[v]!;
      out.push({ x: p.x, y: b.kind === 'city' ? WINDOW_Y + 0.07 : WINDOW_Y, z: p.z, size: b.kind === 'city' ? 0.42 : 0.32 });
    });
    for (const port of layout.ports) out.push({ x: port.dock.x, y: DOCK_DECK + 0.08, z: port.dock.z, size: 0.28 });
    for (const e of life.effects) if (e.kind === 'kilnFire') out.push({ x: e.x, y: e.y, z: e.z, size: 0.26 });
    return out;
  }, [pieces?.buildings, layout, life.effects]);
  return (
    <>
      <Sky shadows={q.shadows} shadowMapSize={q.shadowMapSize} options={world} />
      <Tray shadows={q.shadows} />
      <Ocean hexCenters={centers} segments={q.oceanSegments} />
      <Island coast={layout.coast} shadows={q.shadows} />
      <Tiles hexes={layout.hexes} tiles={board.hexes} subdivisions={q.tileSubdivisions} shadows={q.shadows} onHover={onHoverHex} />
      <Props instances={life.props} shadows={q.shadows} />
      <Villagers actors={life.actors} effects={life.effects} shadows={q.shadows} stocks={stocks} />
      {!cinematic && <Tokens hexes={layout.hexes} shadows={q.shadows} robberHex={pieces?.robberHex ?? null} rolled={roll} />}
      <RollEffects fx={roll} hexes={layout.hexes} stocks={stocks} piles={life.piles} />
      <RollLight fx={cinematic ? null : roll} hexes={layout.hexes} robberHex={pieces?.robberHex ?? null} />
      <Ports ports={layout.ports} shadows={q.shadows} signs={!cinematic} />
      {pieces && <Pieces layout={layout} data={pieces} shadows={q.shadows} />}
      {targets && onPick && <Targets layout={layout} targets={targets} onPick={onPick} />}
      {!cinematic && <HexHighlight center={hovered} />}
      <NightLights lamps={lamps} glow={glow} />
      <Clouds />
      <Gulls />
      <Boats glow={glow} />
      {/* Always mounted: they fade out with the weather (and hide themselves when it is dry). */}
      <Rain count={RAIN[quality]} />
      <Snow count={SNOWFLAKES[quality]} />
    </>
  );
}
