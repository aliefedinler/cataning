import type { GameEvent, GameState, Phase, PhaseKind, RuleError, RuleErrorCode } from '../types';

export type Emit = (event: GameEvent) => void;

export interface Handler<A> {
  /** Return null when the action is legal. Must not mutate. */
  validate(state: GameState, action: A): RuleError | null;
  /** Mutates a draft. Only called after validate returned null. */
  apply(state: GameState, action: A, emit: Emit): void;
}

export function err(code: RuleErrorCode, message: string): RuleError {
  return { code, message };
}

/** Standard check for actions only the current player may take, in given phases. */
export function requireTurn(state: GameState, playerId: number, phases: PhaseKind[]): RuleError | null {
  if (!phases.includes(state.phase.kind)) {
    return err('WRONG_PHASE', `Not allowed during the ${state.phase.kind} phase`);
  }
  if (playerId !== state.currentPlayer) return err('NOT_YOUR_TURN', `It is player ${state.currentPlayer}'s turn`);
  return null;
}

export function setPhase(state: GameState, phase: Phase, emit: Emit): void {
  const changed = state.phase.kind !== phase.kind;
  state.phase = phase;
  if (changed) emit({ type: 'PHASE_CHANGED', phase: phase.kind });
}
