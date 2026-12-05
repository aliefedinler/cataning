import { createBot, nextActor, type Bot } from '../ai';
import {
  applyAction,
  bags,
  createGame,
  getLegalActions,
  getPlayerView,
  redactEvent,
  RESOURCES,
  type Action,
  type CreateGameOptions,
  type GameState,
  type PlayerId,
  type Resource,
} from '../engine';
import { cleanSeat } from './avatar';
import type { ClientSnapshot, DispatchResult, GameClient, LoggedEvent, Seat } from './types';

export interface LocalGameOptions {
  seed: string;
  layout: 'random' | 'fixed';
  seats: Seat[];
  /** Multiplier on bot thinking pauses. 0 = instant (tests). Default 1. */
  botPace?: number;
}

/** What is stored to resume a game: its options and every action, replayed on load. */
export interface SavedGame {
  version: 1;
  options: LocalGameOptions;
  actions: Action[];
}

const LOG_LIMIT = 300;

/**
 * Runs a whole game in this tab: the rules engine plus one bot per bot seat.
 * Humans act through dispatch(); bots are stepped on a timer so their moves
 * can be watched. The client validates every action with the engine, so a
 * UI bug can never break a rule.
 */
export class LocalClient implements GameClient {
  readonly seats: readonly Seat[];
  readonly seed: string;
  readonly options: LocalGameOptions;
  private state: GameState;
  private readonly bots: (Bot | null)[];
  private readonly listeners = new Set<() => void>();
  private readonly log: LoggedEvent[] = [];
  private readonly actions: Action[] = [];
  private seq = 0;
  private ver = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(options: LocalGameOptions, saved?: Action[]) {
    if (options.seats.length !== 3 && options.seats.length !== 4) throw new Error('3 or 4 seats');
    // Pictures come from storage (and later the network): only checked ones are kept.
    const seats = options.seats.map(cleanSeat);
    this.seats = seats;
    this.options = { ...options, seats };
    this.seed = options.seed;
    this.state = createGame(LocalClient.createOptions(options));
    this.bots = options.seats.map((s, i) => (s.kind === 'bot' ? createBot(i, options.seed, s.level ?? 'medium') : null));
    this.record(this.state.actionCount === 0 ? [{ type: 'GAME_CREATED', firstPlayer: this.state.currentPlayer, setupOrder: this.setupOrder() }] : []);
    for (const a of saved ?? []) {
      const r = applyAction(this.state, a);
      if (!r.ok) break; // a save from an older rules version: keep what still replays
      this.state = r.state;
      this.actions.push(a);
      this.record(r.events);
    }
    this.pump();
  }

  static createOptions(o: LocalGameOptions): CreateGameOptions {
    return { seed: o.seed, layout: o.layout, playerCount: o.seats.length as 3 | 4 };
  }

  static restore(saved: SavedGame): LocalClient {
    return new LocalClient(saved.options, saved.actions);
  }

  save(): SavedGame {
    return { version: 1, options: this.options, actions: [...this.actions] };
  }

  private setupOrder(): PlayerId[] {
    return this.state.phase.kind === 'setup' ? this.state.phase.order : [];
  }

  version(): number {
    return this.ver;
  }

  /** Who the game is waiting on. */
  actor(): PlayerId | null {
    return nextActor(this.state);
  }

  snapshot(viewer: PlayerId | null): ClientSnapshot {
    const actor = nextActor(this.state);
    return {
      version: this.ver,
      view: getPlayerView(this.state, viewer),
      legal: viewer === null ? { actions: [], templates: [] } : getLegalActions(this.state, viewer),
      actor,
      events: this.log.map((e) => ({ seq: e.seq, event: redactEvent(e.event, viewer) })),
    };
  }

  dispatch(action: Action): DispatchResult {
    if (this.disposed) return { ok: false, error: { code: 'BAD_ACTION', message: 'game closed' } };
    if (this.seats[action.playerId]?.kind !== 'human') {
      return { ok: false, error: { code: 'NOT_YOUR_TURN', message: 'that seat is played by a bot' } };
    }
    return this.apply(action);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.listeners.clear();
  }

  private apply(action: Action): DispatchResult {
    const r = applyAction(this.state, action);
    if (!r.ok) return r;
    this.state = r.state;
    this.actions.push(action);
    this.record(r.events);
    this.ver++;
    for (const l of [...this.listeners]) l();
    this.pump();
    return { ok: true };
  }

  private record(events: LoggedEvent['event'][]): void {
    for (const event of events) this.log.push({ seq: ++this.seq, event });
    if (this.log.length > LOG_LIMIT) this.log.splice(0, this.log.length - LOG_LIMIT);
  }

  /** If a bot is to move, schedule its move. */
  private pump(): void {
    if (this.disposed || this.timer) return;
    const actor = nextActor(this.state);
    if (actor === null) return;
    const bot = this.bots[actor];
    if (!bot) return;
    const pace = this.options.botPace ?? 1;
    const run = () => {
      this.timer = null;
      if (this.disposed) return;
      const now = nextActor(this.state);
      if (now !== actor) return this.pump();
      const action = bot.act(this.state) ?? fallbackAction(this.state, actor);
      const result = action ? this.apply(action) : null;
      if (!result || !result.ok) {
        // Never let a confused bot stall the table: take any legal move instead.
        const backup = fallbackAction(this.state, actor);
        if (backup) this.apply(backup);
      }
    };
    this.timer = setTimeout(run, delayFor(this.state) * pace);
  }
}

/** Thinking pause before a bot's move, so people can follow what happens. */
function delayFor(state: GameState): number {
  switch (state.phase.kind) {
    case 'setup':
      return 650;
    case 'preRoll':
      return 750;
    case 'discard':
      return 500;
    case 'moveRobber':
      return 900;
    default:
      return state.trade ? 700 : 600;
  }
}

/** A safe move for a stuck seat: end the turn, decline, cancel, or the first legal action. */
export function fallbackAction(state: GameState, p: PlayerId): Action | null {
  const legal = getLegalActions(state, p);
  const prefer = ['END_TURN', 'RESPOND_TRADE', 'CANCEL_TRADE', 'ROLL_DICE'];
  for (const type of prefer) {
    const a = legal.actions.find((x) => x.type === type && (x.type !== 'RESPOND_TRADE' || x.response === 'decline'));
    if (a) return a;
  }
  const discard = legal.templates.find((t) => t.type === 'DISCARD');
  if (discard && discard.type === 'DISCARD') {
    const hand = { ...state.players[p]!.resources };
    const out: Partial<Record<Resource, number>> = {};
    let left = discard.count;
    while (left > 0) {
      const r = RESOURCES.reduce((best, x) => (hand[x] > hand[best] ? x : best), RESOURCES[0]);
      hand[r]--;
      out[r] = (out[r] ?? 0) + 1;
      left--;
    }
    return { type: 'DISCARD', playerId: p, resources: bags.bag(out) };
  }
  return legal.actions[0] ?? null;
}
