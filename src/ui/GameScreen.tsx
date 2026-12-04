import { useCallback, useEffect, useMemo } from 'react';
import { nextHumanViewer } from './viewer';
import { GameCanvas, type Pick } from '../render';
import { DiscardDialog, EmbargoDialog, GameOver, Handoff, Help, Menu, OfferDialog, TradeDialog, VictimDialog, WindfallDialog } from './dialogs';
import { useGame } from './game';
import { Actions, Hand, Log, Players, TopBar } from './hud';
import { SAVE_KEY, useSession } from './store';
import { actionForPick, targetsFor } from './targets';

export function GameScreen() {
  const { snap, viewer, name, act } = useGame();
  const s = useSession();
  const { client, mode, dialog, revealed, quality, uiHidden, error } = s;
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return;
      const k = e.key.toLowerCase();
      if (k === 'h') s.toggleUi();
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
  }, [s, viewer, snap, revealed, act]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => s.fail(null), 3500);
    return () => clearTimeout(t);
  }, [error, s]);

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
      />
      {!uiHidden && (
        <>
          <TopBar snap={snap} viewer={viewer} name={name} isBot={isBot} />
          <button type="button" className="menu-btn" aria-label="Menu" onClick={() => s.open({ kind: 'menu' })}>
            ☰
          </button>
          <Players snap={snap} viewer={viewer} name={name} isBot={isBot} />
          <Log snap={snap} name={name} />
          {showHand && (
            <div className="bottom">
              <Hand snap={snap} act={act} viewer={viewer} />
              {myMove && !ended && <Actions snap={snap} act={act} viewer={viewer} />}
            </div>
          )}
          {mode && <div className="mode-hint">Click a glowing spot to place your {mode}. <kbd>Esc</kbd> cancels.</div>}
          {error && (
            <div className="toast" role="alert">
              {error}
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
      {dialog?.kind === 'help' && <Help />}
      {ended && <GameOver snap={snap} name={name} />}
      {viewer !== null && !revealed && !ended && <Handoff to={viewer} name={name} />}
    </div>
  );
}
