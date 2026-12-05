import { useCallback, useEffect, useMemo, useState } from 'react';
import { nextHumanViewer } from './viewer';
import { GameCanvas, type CameraView, type CameraViewRequest, type Pick } from '../render';
import { DiscardDialog, EmbargoDialog, GameOver, Handoff, Help, Menu, OfferDialog, QUALITY_LABEL, Settings, TradeDialog, VictimDialog, WindfallDialog } from './dialogs';
import { useGame } from './game';
import { Actions, Hand, Log, Players, TopBar } from './hud';
import { RollCenter, TurnBanner, useRollFx } from './juice';
import { useHudInsets } from './insets';
import { usePrefs } from './prefs';
import { MuteButton, useGameSounds, useWorldSound } from './sound';
import { SAVE_KEY, useSession } from './store';
import { sound } from '../audio';
import { actionForPick, targetsFor } from './targets';

export function GameScreen() {
  const { snap, viewer, name, act } = useGame();
  const s = useSession();
  const { client, mode, dialog, revealed, quality, uiHidden, error, notice } = s;
  const isBot = useCallback((p: number) => client?.seats[p]?.kind === 'bot', [client]);

  // Pass-and-play: whenever a different human must act, hand the device over.
  useEffect(() => {
    if (!client || !snap) return;
    const next = nextHumanViewer(client.seats, snap.actor, viewer, snap.view.currentPlayer);
    if (next !== viewer) s.setViewer(next, client.seats.filter((x) => x.kind === 'human').length <= 1);
  }, [client, snap, viewer, s]);

  // Autosave after every change; clear the save once the game is over.
  useEffect(() => {
    if (!client || !snap) return;
    try {
      if (snap.view.phase.kind === 'ended') localStorage.removeItem(SAVE_KEY);
      else localStorage.setItem(SAVE_KEY, JSON.stringify(client.save()));
    } catch {
      /* storage full or blocked: the game still works, it just won't resume */
    }
  }, [client, snap]);

  // When everyone has said no to the viewer's offer, take it down so building unlocks again.
  const trade = snap?.view.trade;
  const allDeclined =
    !!trade && trade.from === viewer && trade.responses.every((r, p) => p === trade.from || r === null || r.status === 'declined');
  useEffect(() => {
    if (!allDeclined || !trade || viewer === null) return;
    const t = setTimeout(() => act({ type: 'CANCEL_TRADE', playerId: viewer, tradeId: trade.id }), 900);
    return () => clearTimeout(t);
  }, [allDeclined, trade, viewer, act]);

  // Leave build mode when it no longer applies (turn over, nothing left to place).
  const targets = useMemo(() => (snap && revealed ? targetsFor(snap.view, snap.legal, mode, viewer) : null), [snap, revealed, mode, viewer]);
  useEffect(() => {
    if (mode && snap && !targets) s.setMode(null);
  }, [mode, snap, targets, s]);

  const onPick = useCallback(
    (p: Pick) => {
      if (!snap || !targets) return;
      const r = actionForPick(p, targets, snap.legal);
      if (!r) return;
      if ('choose' in r) s.open({ kind: 'victim', hex: p.id });
      else if (act(r.action) && mode) s.setMode(null);
    },
    [snap, targets, act, mode, s],
  );

  const [view, setView] = useState<CameraViewRequest | undefined>(undefined);
  const look = useCallback((kind: CameraView) => setView((v) => ({ kind, n: (v?.n ?? 0) + 1 })), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return;
      const k = e.key.toLowerCase();
      if (k === 'h') s.toggleUi();
      else if (k === 't') look('top');
      else if (k === 'v') look('table');
      else if (k === 'm') sound.update({ muted: !sound.settings.muted });
      else if (k === 'escape') {
        if (s.mode) s.setMode(null);
        else if (s.dialog) s.open(null);
      } else if (viewer !== null && snap && revealed) {
        const find = (type: string) => snap.legal.actions.find((a) => a.type === type);
        const a = k === 'r' ? find('ROLL_DICE') : k === 'e' ? find('END_TURN') : undefined;
        if (a) act(a);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s, viewer, snap, revealed, act, look]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => s.note(null), 6000);
    return () => clearTimeout(t);
  }, [notice, s]);

  // Running slowly: step the quality down one level (if the player allows it).
  const autoQuality = usePrefs((p) => p.autoQuality);
  const onSlow = useCallback(() => {
    const lower = quality === 'high' ? 'medium' : quality === 'medium' ? 'low' : null;
    if (!lower) return;
    s.setQuality(lower);
    s.note(`Quality lowered to ${QUALITY_LABEL[lower]} to keep the game smooth. Change it in Settings.`);
  }, [quality, s]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => s.fail(null), 3500);
    return () => clearTimeout(t);
  }, [error, s]);

  const roll = useRollFx(snap ?? null);
  useGameSounds(snap ?? null, viewer);
  const insets = useHudInsets(uiHidden, viewer !== null && revealed);
  const dayNight = usePrefs((p) => p.dayNight);
  const weather = usePrefs((p) => p.weather);
  const world = useMemo(() => ({ cycle: dayNight, weather }), [dayNight, weather]);
  useWorldSound(world);
  if (!client || !snap) return null;
  const v = snap.view;
  const pieces = { buildings: v.buildings, roads: v.roads, robberHex: v.robberHex };
  const showHand = viewer !== null && revealed;
  const myMove = showHand && snap.actor === viewer;
  const ended = v.phase.kind === 'ended';

  return (
    <div className="app">
      <GameCanvas
        board={v.board}
        quality={quality}
        pieces={pieces}
        targets={myMove ? targets : null}
        onPick={onPick}
        hoveredHex={null}
        view={view}
        insets={insets}
        world={world}
        onSlow={autoQuality && quality !== 'low' ? onSlow : undefined}
        roll={roll}
      />
      {!uiHidden && (
        <>
          <TopBar snap={snap} viewer={viewer} name={name} isBot={isBot} />
          <button type="button" className="menu-btn" aria-label="Menu" onClick={() => s.open({ kind: 'menu' })}>
            ☰
          </button>
          <div className="view-btns" role="group" aria-label="Camera">
            <button type="button" aria-label="Top view (T)" title="Top view (T)" onClick={() => look('top')}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 4l7 4v8l-7 4-7-4V8z" />
                <circle cx="12" cy="12" r="1.6" />
              </svg>
            </button>
            <button type="button" aria-label="Table view (V)" title="Table view (V)" onClick={() => look('table')}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 15l8-5 8 5-8 5z" />
                <path d="M12 3v5M9.5 5.5L12 8l2.5-2.5" />
              </svg>
            </button>
            <MuteButton />
          </div>
          <Players snap={snap} viewer={viewer} name={name} isBot={isBot} />
          <Log snap={snap} name={name} />
          {showHand && (
            <div className="bottom">
              <Hand snap={snap} act={act} viewer={viewer} />
              {myMove && !ended && <Actions snap={snap} act={act} viewer={viewer} />}
            </div>
          )}
          {!uiHidden && <RollCenter snap={snap} name={name} />}
      {!uiHidden && <TurnBanner snap={snap} viewer={viewer} />}
      {mode && <div className="mode-hint">Click a glowing spot to place your {mode}. <kbd>Esc</kbd> cancels.</div>}
          {error && (
            <div className="toast" role="alert">
              {error}
            </div>
          )}
          {notice && !error && (
            <div className="toast notice" role="status">
              {notice}
            </div>
          )}
        </>
      )}
      {showHand && <DiscardDialog key={`d${snap.view.actionCount}`} snap={snap} viewer={viewer} act={act} />}
      {showHand && <OfferDialog key={`o${v.trade?.id ?? 0}`} snap={snap} viewer={viewer} act={act} name={name} />}
      {showHand && dialog?.kind === 'trade' && <TradeDialog snap={snap} viewer={viewer} act={act} name={name} />}
      {showHand && dialog?.kind === 'victim' && <VictimDialog snap={snap} hex={dialog.hex} act={act} name={name} />}
      {showHand && dialog?.kind === 'windfall' && <WindfallDialog snap={snap} act={act} />}
      {showHand && dialog?.kind === 'embargo' && <EmbargoDialog viewer={viewer} act={act} />}
      {dialog?.kind === 'menu' && <Menu />}
      {dialog?.kind === 'settings' && <Settings />}
      {dialog?.kind === 'help' && <Help />}
      {ended && <GameOver snap={snap} name={name} />}
      {viewer !== null && !revealed && !ended && <Handoff to={viewer} name={name} />}
    </div>
  );
}
