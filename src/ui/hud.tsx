import { useEffect, useRef, useState } from 'react';
import { constants, RESOURCES, type Action, type DevCard, type PlayerId, type Resource } from '../engine';
import type { ClientSnapshot } from '../client';
import { playerColor } from '../render';
import { Bag, Die, ResourceCard, Swatch } from './components';
import { can } from './game';
import { AWARD_NAME, DEV_NAME, DEV_TEXT, ROBBER_NAME } from './names';
import { useSession, type BuildMode } from './store';
import { describeEvent, type NameOf } from './text';

/** What the game is waiting for, in plain words. */
export function phaseHint(snap: ClientSnapshot, viewer: PlayerId | null, name: NameOf, isBot: (p: PlayerId) => boolean): string {
  const v = snap.view;
  const ph = v.phase;
  const actor = snap.actor;
  if (ph.kind === 'ended') return `${name(ph.winner)} wins!`;
  if (actor !== null && actor !== viewer) {
    const who = name(actor);
    if (ph.kind === 'discard') return `${who} is choosing cards to discard…`;
    if (v.trade && actor !== v.trade.from) return `${who} is considering the offer…`;
    return isBot(actor) ? `${who} is thinking…` : `${who}'s move`;
  }
  switch (ph.kind) {
    case 'setup': {
      const second = ph.index >= ph.order.length / 2;
      if (ph.step === 'settlement') return second ? 'Place your second settlement — it collects starting resources' : 'Place your first settlement on a glowing corner';
      return 'Place a road next to it';
    }
    case 'preRoll':
      return 'Roll the dice (or play a card first)';
    case 'discard':
      return `A 7 was rolled: discard ${ph.pending[viewer ?? 0] ?? 0} cards`;
    case 'moveRobber':
      return `Move ${ROBBER_NAME} to another tile`;
    case 'freeRoads':
      return `Place ${ph.remaining} free road${ph.remaining === 1 ? '' : 's'}`;
    case 'main':
      if (v.trade && v.trade.from === viewer) return 'Waiting on answers to your offer';
      return 'Build, trade, or end your turn';
  }
}

export function TopBar({ snap, viewer, name, isBot }: { snap: ClientSnapshot; viewer: PlayerId | null; name: NameOf; isBot: (p: PlayerId) => boolean }) {
  const v = snap.view;
  const cur = v.currentPlayer;
  const lastRoll = [...snap.events].reverse().find((e) => e.event.type === 'DICE_ROLLED');
  const [rolling, setRolling] = useState(false);
  const seen = useRef(lastRoll?.seq ?? 0);
  useEffect(() => {
    if (!lastRoll || lastRoll.seq === seen.current) return;
    seen.current = lastRoll.seq;
    setRolling(true);
    const t = setTimeout(() => setRolling(false), 600);
    return () => clearTimeout(t);
  }, [lastRoll]);
  const yourMove = snap.actor !== null && snap.actor === viewer;
  return (
    <div className={`topbar${yourMove ? ' your-move' : ''}`}>
      <div className="who">
        <Swatch p={cur} size={20} />
        <span className="name">{v.phase.kind === 'setup' ? 'Setup' : `Turn ${v.turn}`} · {name(cur)}</span>
      </div>
      <div className="hint" aria-live="polite">
        {phaseHint(snap, viewer, name, isBot)}
      </div>
      {v.dice && (
        <div className={`dice${v.dice[0] + v.dice[1] === 7 ? ' seven' : ''}`} aria-label={`Rolled ${v.dice[0] + v.dice[1]}`}>
          <Die value={v.dice[0]} rolling={rolling} />
          <Die value={v.dice[1]} rolling={rolling} />
        </div>
      )}
    </div>
  );
}

export function Players({ snap, viewer, name, isBot }: { snap: ClientSnapshot; viewer: PlayerId | null; name: NameOf; isBot: (p: PlayerId) => boolean }) {
  const v = snap.view;
  return (
    <div className="players">
      {v.players.map((p) => {
        const mine = p.id === viewer && v.me;
        const vp = mine ? v.me!.victoryPoints : p.publicVictoryPoints;
        const hidden = mine ? v.me!.victoryPoints - p.publicVictoryPoints : 0;
        return (
          <div
            key={p.id}
            className={`pcard${p.id === v.currentPlayer ? ' current' : ''}${p.id === snap.actor ? ' acting' : ''}`}
            style={{ ['--pc' as string]: `#${playerColor(p.id).toString(16).padStart(6, '0')}` }}
          >
            <div className="ptop">
              <Swatch p={p.id} size={22} />
              <span className="pname">
                {name(p.id)}
                {isBot(p.id) && <small> bot</small>}
                {p.id === viewer && <small> you</small>}
              </span>
              <span key={vp} className="vp bump" title={hidden ? `${hidden} hidden in your cards` : 'Victory points'}>
                {vp}
                {hidden > 0 && <sup>*</sup>}
              </span>
            </div>
            <div className="pstats">
              <span title="Cards in hand">🂠 {p.handSize}</span>
              <span title="Unplayed development cards">✦ {p.devCardCount}</span>
              <span title="Longest road">⟿ {p.longestRoad}</span>
              <span title="Wardens played">⚑ {p.playedDev.warden}</span>
            </div>
            {(v.awards.road === p.id || v.awards.army === p.id) && (
              <div className="awards">
                {v.awards.road === p.id && <span className="award">{AWARD_NAME.road} +2</span>}
                {v.awards.army === p.id && <span className="award">{AWARD_NAME.army} +2</span>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The viewer's resource cards and development cards. */
export function Hand({ snap, act, viewer }: { snap: ClientSnapshot; act: (a: Action) => boolean; viewer: PlayerId }) {
  const me = snap.view.me;
  const open = useSession((s) => s.open);
  const prev = useRef(me?.resources);
  const [flash, setFlash] = useState<Set<Resource>>(new Set());
  useEffect(() => {
    if (!me) return;
    const was = prev.current;
    prev.current = me.resources;
    if (!was) return;
    const up = new Set(RESOURCES.filter((r) => me.resources[r] > was[r]));
    if (!up.size) return;
    setFlash(up);
    const t = setTimeout(() => setFlash(new Set()), 900);
    return () => clearTimeout(t);
  }, [me]);
  if (!me) return null;
  const devs = (Object.keys(DEV_NAME) as DevCard[]).filter((d) => me.devCards[d] + me.newDevCards[d] > 0);
  const play = (d: DevCard) => {
    if (d === 'warden') act({ type: 'PLAY_WARDEN', playerId: viewer });
    else if (d === 'pathfinders') act({ type: 'PLAY_PATHFINDERS', playerId: viewer });
    else if (d === 'windfall') open({ kind: 'windfall' });
    else if (d === 'embargo') open({ kind: 'embargo' });
  };
  const playType: Record<DevCard, Action['type'] | null> = {
    warden: 'PLAY_WARDEN',
    pathfinders: 'PLAY_PATHFINDERS',
    windfall: 'PLAY_WINDFALL',
    embargo: 'PLAY_EMBARGO',
    monument: null,
  };
  return (
    <div className="hand">
      <div className="cards">
        {RESOURCES.map((r) => (
          <ResourceCard key={r} r={r} n={me.resources[r]} dim={me.resources[r] === 0} flash={flash.has(r)} />
        ))}
      </div>
      {devs.length > 0 && (
        <div className="devs">
          {devs.map((d) => {
            const ready = me.devCards[d];
            const fresh = me.newDevCards[d];
            const t = playType[d];
            const playable = t !== null && can(snap, t);
            return (
              <button
                key={d}
                type="button"
                className={`devcard dev-${d}`}
                disabled={!playable}
                title={`${DEV_TEXT[d]}${fresh ? ' (Cards bought this turn can be played from your next turn.)' : ''}`}
                onClick={() => play(d)}
              >
                <span className="dname">{DEV_NAME[d]}</span>
                <span className="dcount">
                  ×{ready + fresh}
                  {fresh > 0 && <em> {fresh} new</em>}
                </span>
                {d === 'monument' && <span className="dnote">+1 VP</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const COST_ORDER: [BuildMode | 'devCard', string][] = [
  ['road', 'Road'],
  ['settlement', 'Settlement'],
  ['city', 'City'],
  ['devCard', 'Card'],
];

/** Roll / build / buy / trade / end turn. */
export function Actions({ snap, act, viewer }: { snap: ClientSnapshot; act: (a: Action) => boolean; viewer: PlayerId }) {
  const mode = useSession((s) => s.mode);
  const setMode = useSession((s) => s.setMode);
  const open = useSession((s) => s.open);
  const ph = snap.view.phase.kind;
  if (snap.view.currentPlayer !== viewer || (ph !== 'preRoll' && ph !== 'main')) return null;
  if (ph === 'preRoll') {
    return (
      <div className="actions">
        <button type="button" className="big primary" disabled={!can(snap, 'ROLL_DICE')} onClick={() => act({ type: 'ROLL_DICE', playerId: viewer })}>
          🎲 Roll dice <kbd>R</kbd>
        </button>
      </div>
    );
  }
  const typeFor: Record<BuildMode | 'devCard', Action['type']> = {
    road: 'BUILD_ROAD',
    settlement: 'BUILD_SETTLEMENT',
    city: 'BUILD_CITY',
    devCard: 'BUY_DEV_CARD',
  };
  return (
    <div className="actions">
      {COST_ORDER.map(([k, label]) => {
        const ok = can(snap, typeFor[k]);
        const on = k !== 'devCard' && mode === k;
        return (
          <button
            key={k}
            type="button"
            className={`build${on ? ' on' : ''}`}
            disabled={!ok}
            aria-pressed={k === 'devCard' ? undefined : on}
            onClick={() => (k === 'devCard' ? act({ type: 'BUY_DEV_CARD', playerId: viewer }) : setMode(on ? null : k))}
          >
            <span>{label}</span>
            <Bag bag={constants.COSTS[k]} />
          </button>
        );
      })}
      <button type="button" className="build" onClick={() => open({ kind: 'trade' })}>
        <span>Trade</span>
        <span className="muted small">bank · players</span>
      </button>
      <button type="button" className="big primary" disabled={!can(snap, 'END_TURN')} onClick={() => act({ type: 'END_TURN', playerId: viewer })}>
        End turn <kbd>E</kbd>
      </button>
    </div>
  );
}

export function Log({ snap, name }: { snap: ClientSnapshot; name: NameOf }) {
  const [open, setOpen] = useState(false);
  const lines = snap.events
    .map((e) => ({ seq: e.seq, text: describeEvent(e.event, name, snap.view) }))
    .filter((l): l is { seq: number; text: string } => l.text !== null);
  const shown = open ? lines.slice(-60) : lines.slice(-4);
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [shown.length, open]);
  return (
    <div className={`log${open ? ' open' : ''}`}>
      <button type="button" className="log-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? 'Hide log' : 'Log'}
      </button>
      <ol ref={ref} role="log" aria-live="polite" aria-label="Game log">
        {shown.map((l) => (
          <li key={l.seq}>{l.text}</li>
        ))}
      </ol>
    </div>
  );
}
