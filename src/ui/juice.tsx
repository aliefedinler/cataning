import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClientSnapshot } from '../client';
import type { PlayerId } from '../engine';
import type { RollFx } from '../render';
import { playerColor } from '../render';

type NameOf = (p: PlayerId) => string;

/** The latest roll as board effects: paying hexes and the cards they paid. */
export function useRollFx(snap: ClientSnapshot | null): RollFx | null {
  return useMemo(() => {
    if (!snap) return null;
    const ev = snap.events;
    let i = ev.length - 1;
    while (i >= 0 && ev[i]!.event.type !== 'DICE_ROLLED') i--;
    if (i < 0) return null;
    const rolled = ev[i]!;
    if (rolled.event.type !== 'DICE_ROLLED') return null;
    const produced = ev.slice(i + 1).find((e) => e.event.type === 'RESOURCES_PRODUCED' || e.event.type === 'DICE_ROLLED');
    const gains = produced?.event.type === 'RESOURCES_PRODUCED' ? produced.event.gains : [];
    return {
      id: rolled.seq,
      total: rolled.event.total,
      hexes: [...new Set(gains.map((g) => g.hexId))],
      gains: gains.map((g) => ({ hexId: g.hexId, resource: g.resource, amount: g.amount })),
    };
    // Only a new roll or its payout changes this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap?.version]);
}

// Which way the cube turns to show each face, and where each face sits on it.
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0] };
const FACE: Record<number, string> = {
  1: 'rotateY(0deg)',
  6: 'rotateY(180deg)',
  2: 'rotateY(90deg)',
  5: 'rotateY(-90deg)',
  3: 'rotateX(90deg)',
  4: 'rotateX(-90deg)',
};
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [1, 0], [2, 0], [0, 2], [1, 2], [2, 2]],
};

/** A real 3D die (six faces) that tumbles and lands on `value`. */
function Cube({ value, spin, delay }: { value: number; spin: number; delay: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !el.animate) return;
    const [x, y] = SHOW[value]!;
    const a = el.animate(
      [
        { transform: `translate3d(${-160 * spin}px, -90px, 0) rotateX(${x + 900 * spin}deg) rotateY(${y - 720}deg) rotateZ(${200 * spin}deg)` },
        { transform: `translate3d(${-30 * spin}px, 18px, 0) rotateX(${x + 160 * spin}deg) rotateY(${y - 90}deg) rotateZ(${30 * spin}deg)`, offset: 0.62 },
        { transform: `translate3d(0, -10px, 0) rotateX(${x - 12}deg) rotateY(${y + 8}deg) rotateZ(0deg)`, offset: 0.82 },
        { transform: `translate3d(0, 0, 0) rotateX(${x}deg) rotateY(${y}deg) rotateZ(0deg)` },
      ],
      { duration: 900, delay, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' },
    );
    return () => a.cancel();
  }, [value, spin, delay]);
  return (
    <div className="cube-wrap">
      <div className="cube" ref={ref}>
        {[1, 2, 3, 4, 5, 6].map((f) => (
          <div key={f} className="face" style={{ transform: `${FACE[f]} translateZ(var(--half))` }}>
            {PIPS[f]!.map(([r, c], i) => (
              <i key={i} style={{ gridRow: r + 1, gridColumn: c + 1 }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Dice tumble across the middle of the table, then the total pops up, then it all fades. */
export function RollCenter({ snap, name }: { snap: ClientSnapshot; name: NameOf }) {
  const last = useMemo(() => [...snap.events].reverse().find((e) => e.event.type === 'DICE_ROLLED'), [snap.events]);
  const seen = useRef(last?.seq ?? 0); // a roll already in the log on load is not replayed
  const [show, setShow] = useState<{ seq: number; dice: [number, number]; total: number; who: PlayerId } | null>(null);
  useEffect(() => {
    if (!last || last.seq === seen.current || last.event.type !== 'DICE_ROLLED') return;
    seen.current = last.seq;
    setShow({ seq: last.seq, dice: last.event.dice, total: last.event.total, who: last.event.playerId });
    const t = setTimeout(() => setShow(null), 2300);
    return () => clearTimeout(t);
  }, [last]);
  if (!show) return null;
  const seven = show.total === 7;
  const color = `#${playerColor(show.who).toString(16).padStart(6, '0')}`;
  return (
    <div key={show.seq} className={`roll-center${seven ? ' seven' : ''}`} aria-hidden="true">
      <div className="cubes">
        <Cube value={show.dice[0]} spin={1} delay={0} />
        <Cube value={show.dice[1]} spin={-1} delay={60} />
      </div>
      <div className="total">
        <span className="n">{show.total}</span>
        <span className="who" style={{ ['--who' as string]: color }}>
          {seven ? 'The Gloom wakes' : `${name(show.who)} rolled`}
        </span>
      </div>
    </div>
  );
}

/** "Your turn" slides in when the viewer's turn starts. */
export function TurnBanner({ snap, viewer }: { snap: ClientSnapshot; viewer: PlayerId | null }) {
  const last = useMemo(() => [...snap.events].reverse().find((e) => e.event.type === 'TURN_STARTED'), [snap.events]);
  const seen = useRef(last?.seq ?? 0);
  const [on, setOn] = useState<number | null>(null);
  useEffect(() => {
    if (!last || last.seq === seen.current) return;
    seen.current = last.seq;
    if (last.event.type !== 'TURN_STARTED' || last.event.playerId !== viewer) return;
    setOn(last.seq);
    const t = setTimeout(() => setOn(null), 1700);
    return () => clearTimeout(t);
  }, [last, viewer]);
  if (on === null) return null;
  return (
    <div key={on} className="turn-banner" role="status">
      Your turn
    </div>
  );
}
