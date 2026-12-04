import { useMemo } from 'react';
import type { Board, HexId } from '../../engine';
import { boardLayout } from '../layout';
import { QUALITY, type Quality } from '../quality';
import { Backdrop } from './Backdrop';
import { HexHighlight } from './HexHighlight';
import { Island } from './Island';
import { Lights } from './Lights';
import { Ocean } from './Ocean';
import { Ports } from './Ports';
import { Props } from './Props';
import { Tiles } from './Tiles';
import { Tokens } from './Tokens';
import { Tray } from './Tray';

export interface BoardSceneProps {
  board: Board;
  quality: Quality;
  hoveredHex?: HexId | null;
  onHoverHex?: (hex: HexId | null) => void;
}

/** Everything inside the canvas for a static board. Reads the board; never changes game state. */
export function BoardScene({ board, quality, hoveredHex = null, onHoverHex }: BoardSceneProps) {
  const q = QUALITY[quality];
  const layout = useMemo(() => boardLayout(board), [board]);
  const centers = useMemo(() => layout.hexes.map((h) => h.center), [layout]);
  const hovered = hoveredHex === null ? null : (layout.hexes[hoveredHex]?.center ?? null);
  return (
    <>
      <Backdrop />
      <Lights shadows={q.shadows} shadowMapSize={q.shadowMapSize} />
      <Tray shadows={q.shadows} />
      <Ocean hexCenters={centers} segments={q.oceanSegments} />
      <Island coast={layout.coast} shadows={q.shadows} />
      <Tiles hexes={layout.hexes} tiles={board.hexes} subdivisions={q.tileSubdivisions} shadows={q.shadows} onHover={onHoverHex} />
      <Props hexes={layout.hexes} tiles={board.hexes} density={q.propDensity} shadows={q.shadows} />
      <Tokens hexes={layout.hexes} shadows={q.shadows} />
      <Ports ports={layout.ports} shadows={q.shadows} />
      <HexHighlight center={hovered} />
    </>
  );
}
