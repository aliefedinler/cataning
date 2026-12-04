import { useEffect, useMemo } from 'react';
import { createGame } from '../engine';
import { GameCanvas } from '../render';
import { BoardPanel } from './BoardPanel';
import { useBoardView } from './store';

export function App() {
  const { seed, layout, quality, hovered, uiHidden, setHovered, toggleUi } = useBoardView();
  // Milestone 2 shows a fresh board only. From Milestone 3 the board comes from a GameClient.
  const board = useMemo(() => createGame({ seed, layout, playerCount: 4 }).board, [seed, layout]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'h' || e.key === 'H') toggleUi();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleUi]);

  return (
    <div className="app">
      <GameCanvas board={board} quality={quality} hoveredHex={hovered} onHoverHex={setHovered} />
      {!uiHidden && <BoardPanel board={board} />}
    </div>
  );
}
