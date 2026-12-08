import { useEffect, useMemo, useState } from 'react';
import { BOT_LEVELS, type BotLevel } from '../ai';
import { cleanSeat, type Seat } from '../client';
import { BOT_NAMES, defaultSeats, loadSetup, SETUP_KEY } from './setup-seats';
import { createGame } from '../engine';
import { GameCanvas, QUALITIES, type Quality } from '../render';
import { AvatarPicker } from './avatars';
import { CameraButtons, useCameraView, usePanelInset } from './camera';
import { useIntro } from './intro';
import { Swatch } from './components';
import { usePrefs } from './prefs';
import { loadSave, useSession, type Layout } from './store';

const LEVEL_LABEL: Record<BotLevel, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const QUALITY_LABEL: Record<Quality, string> = { low: 'Low', medium: 'Medium', high: 'High' };

/** Title screen: choose players and island, or continue a saved game. The island previews behind. */
export function SetupScreen() {
  const { seed, layout, quality, hovered, uiHidden, setSeed, setLayout, setQuality, setHovered, newIsland, start, resume } = useSession();
  const board = useMemo(() => createGame({ seed, layout, playerCount: 4 }).board, [seed, layout]);
  const remembered = useMemo(loadSetup, []);
  const [seats, setSeats] = useState<Seat[]>(() => remembered?.seats ?? defaultSeats());
  const [count, setCount] = useState<3 | 4>(remembered?.count ?? 4);
  const [picking, setPicking] = useState<number | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem(SETUP_KEY, JSON.stringify({ seats, count }));
    } catch {
      // Storage full or blocked (a big photo can do it): the table still works for this visit.
    }
  }, [seats, count]);
  const [draft, setDraft] = useState(seed);
  const saved = useMemo(loadSave, []);
  useEffect(() => setDraft(seed), [seed]);
  const { view, look } = useCameraView();
  const intro = useIntro();
  const panel = !uiHidden && !intro.playing;
  const left = usePanelInset('.setup', !panel);
  const insets = useMemo(() => ({ top: 0, bottom: 0, left }), [left]);
  const dayNight = usePrefs((p) => p.dayNight);
  const weather = usePrefs((p) => p.weather);
  const world = useMemo(() => ({ cycle: dayNight, weather }), [dayNight, weather]);

  const used = seats.slice(0, count);
  const setSeat = (i: number, patch: Partial<Seat>) => setSeats(seats.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const names = used.map((s) => s.name.trim());
  const valid = names.every((n) => n.length > 0) && new Set(names).size === names.length;

  return (
    <div className="app">
      <GameCanvas board={board} quality={quality} hoveredHex={hovered} onHoverHex={setHovered} view={view} insets={insets} world={world} intro={intro.events} />
      {intro.overlay}
      {panel && <CameraButtons look={look} className="corner" />}
      {panel && (
        <div className="setup">
          <h1>CATANing</h1>
          <p className="sub">A living tabletop island. Build, trade, and race to 10 points.</p>

          {saved && (
            <button type="button" className="big primary wide" onClick={() => resume(saved)}>
              Continue saved game
            </button>
          )}

          <h2>Players</h2>
          <div className="row" role="radiogroup" aria-label="Number of players">
            {([3, 4] as const).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={count === n} className={count === n ? 'on' : ''} onClick={() => setCount(n)}>
                {n} players
              </button>
            ))}
          </div>
          <div className="seats">
            {used.map((s, i) => (
              <div key={i} className="seat">
                <button type="button" className="avatar-btn" aria-label={`Change picture for ${s.name || `player ${i + 1}`}`} title="Change picture" onClick={() => setPicking(i)}>
                  <Swatch p={i} size={26} avatar={s.avatar ?? null} />
                </button>
                <input aria-label={`Player ${i + 1} name`} value={s.name} maxLength={14} onChange={(e) => setSeat(i, { name: e.target.value })} />
                <div className="seg" role="radiogroup" aria-label={`Player ${i + 1} is`}>
                  {(['human', 'bot'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={s.kind === k}
                      className={s.kind === k ? 'on' : ''}
                      onClick={() => setSeat(i, { kind: k, level: s.level ?? 'medium', name: k === 'bot' && s.kind !== 'bot' ? BOT_NAMES[i]! : s.name })}
                    >
                      {k === 'human' ? 'Human' : 'Bot'}
                    </button>
                  ))}
                </div>
                {s.kind === 'bot' && (
                  <div className="seg level" role="radiogroup" aria-label={`${s.name || `Player ${i + 1}`} difficulty`}>
                    {BOT_LEVELS.map((l) => (
                      <button key={l} type="button" role="radio" aria-checked={(s.level ?? 'medium') === l} className={(s.level ?? 'medium') === l ? 'on' : ''} onClick={() => setSeat(i, { level: l })}>
                        {LEVEL_LABEL[l]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="muted small">Several humans share this device (pass and play). Play order is drawn at random.</p>

          <h2>Island</h2>
          <div className="row" role="radiogroup" aria-label="Layout">
            {(['random', 'fixed'] as Layout[]).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={layout === l} className={layout === l ? 'on' : ''} onClick={() => setLayout(l)}>
                {l === 'random' ? 'Random' : 'Balanced (beginner)'}
              </button>
            ))}
          </div>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              setSeed(draft);
              setLayout('random');
            }}
          >
            <input aria-label="Island seed" value={draft} spellCheck={false} autoComplete="off" onChange={(e) => setDraft(e.target.value)} />
            <button type="submit">Use seed</button>
            <button type="button" onClick={newIsland}>
              New island
            </button>
          </form>
          <div className="row" role="radiogroup" aria-label="Quality">
            <span className="label">Quality</span>
            {QUALITIES.map((q) => (
              <button key={q} type="button" role="radio" aria-checked={quality === q} className={quality === q ? 'on' : ''} onClick={() => setQuality(q)}>
                {QUALITY_LABEL[q]}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="big primary wide"
            disabled={!valid}
            onClick={() => start({ seed, layout, seats: used.map((s) => ({ ...s, name: s.name.trim() })) })}
          >
            Start game
          </button>
          {!valid && <p className="warn">Every player needs a different name.</p>}
        </div>
      )}
      {picking !== null && seats[picking] && (
        <AvatarPicker
          p={picking}
          name={seats[picking]!.name}
          value={seats[picking]!.avatar}
          onChange={(avatar) => setSeats((all) => all.map((s, j) => (j === picking ? cleanSeat({ ...s, avatar }) : s)))}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}
