import { victoryPoints } from '../queries';
import type { GameState } from '../types';
import { setPhase, type Emit } from './common';

/**
 * Win check, run after every action. Only the current player can win, and only
 * on their own turn. A player pushed to the target during someone else's turn
 * (e.g. a road award changing hands) wins when their own turn starts.
 */
export function checkVictory(state: GameState, emit: Emit): void {
  const kind = state.phase.kind;
  if (kind === 'ended' || kind === 'setup') return;
  const p = state.currentPlayer;
  const vp = victoryPoints(state, p);
  if (vp < state.config.victoryPoints) return;
  if (state.trade) {
    emit({ type: 'TRADE_CANCELLED', tradeId: state.trade.id });
    state.trade = null;
  }
  setPhase(state, { kind: 'ended', winner: p }, emit);
  emit({ type: 'GAME_WON', playerId: p, victoryPoints: vp });
}
