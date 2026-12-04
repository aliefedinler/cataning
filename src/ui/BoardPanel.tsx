import { useEffect, useState } from 'react';
import { pips, type Board } from '../engine';
import { QUALITIES, type Quality } from '../render';
import { portName, RESOURCE_NAME, TERRAIN_NAME, TERRAIN_YIELD } from './names';
import { useBoardView, type Layout } from './store';

const QUALITY_LABEL: Record<Quality, string> = { low: 'Low', medium: 'Medium', high: 'High' };

/** Start collapsed on small screens so the board stays visible. */
const smallScreen = () => typeof matchMedia === 'function' && matchMedia('(max-width: 640px), (max-height: 520px)').matches;

/** Milestone 2 panel: pick an island, switch layout and quality, read the hovered tile. */
export function BoardPanel({ board }: { board: Board }) {
  const { seed, layout, quality, hovered, setSeed, setLayout, setQuality, newIsland } = useBoardView();
  const [draft, setDraft] = useState(seed);
  const [collapsed, setCollapsed] = useState(smallScreen);
  useEffect(() => setDraft(seed), [seed]);

  const tile = hovered === null ? null : board.hexes[hovered];
  const yieldOf = tile ? TERRAIN_YIELD[tile.terrain] : null;

  return (
    <>
      <aside className={collapsed ? 'panel collapsed' : 'panel'} aria-label="Board options">
        <header>
          <div>
            <h1>HEX_GAME</h1>
            {!collapsed && <p className="sub">Static board preview</p>}
          </div>
          <button
            type="button"
            className="collapse"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Show board options' : 'Hide board options'}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? '▸' : '▾'}
          </button>
        </header>
        {!collapsed && (
          <>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                setSeed(draft);
                setLayout('random');
              }}
            >
              <label htmlFor="seed">Island</label>
              <input
                id="seed"
                value={draft}
                spellCheck={false}
                autoComplete="off"
                disabled={layout === 'fixed'}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button type="button" onClick={newIsland}>
                New island
              </button>
            </form>

            <div className="row" role="radiogroup" aria-label="Layout">
              <span className="label">Layout</span>
              {(['random', 'fixed'] as Layout[]).map((l) => (
                <button key={l} type="button" role="radio" aria-checked={layout === l} className={layout === l ? 'on' : ''} onClick={() => setLayout(l)}>
                  {l === 'random' ? 'Random' : 'Beginner'}
                </button>
              ))}
            </div>

            <div className="row" role="radiogroup" aria-label="Quality">
              <span className="label">Quality</span>
              {QUALITIES.map((q) => (
                <button key={q} type="button" role="radio" aria-checked={quality === q} className={quality === q ? 'on' : ''} onClick={() => setQuality(q)}>
                  {QUALITY_LABEL[q]}
                </button>
              ))}
            </div>

            <div className="tile-info" aria-live="polite">
              {tile ? (
                <>
                  <strong>{TERRAIN_NAME[tile.terrain]}</strong>
                  {yieldOf ? <span> · {RESOURCE_NAME[yieldOf]}</span> : <span> · produces nothing</span>}
                  {tile.number !== null && (
                    <span className={tile.number === 6 || tile.number === 8 ? 'num red' : 'num'}>
                      {tile.number}{' '}
                      <span className="pips" role="img" aria-label={`${pips(tile.number)} of 36 rolls`}>
                        {'•'.repeat(pips(tile.number))}
                      </span>
                    </span>
                  )}
            </>
          ) : (
            <span className="muted">Hover a tile to inspect it</span>
          )}
        </div>

        <details>
          <summary>Ports</summary>
          <ul className="ports">
            {board.ports.map((p) => (
              <li key={p.edgeId}>{portName(p.kind)}</li>
            ))}
          </ul>
        </details>
          </>
        )}
      </aside>

      <footer className="hint">
        Drag to orbit · Right-drag or two fingers to pan · Scroll or pinch to zoom · <kbd>H</kbd> hides this panel
      </footer>
    </>
  );
}
