/**
 * Console version of HEX_GAME (Milestone 1).
 *
 *   npm run play                       you (P0) vs 3 bots
 *   npm run play -- --auto             4 bots play a full game
 *   npm run play -- --seed 42 --players 3 --fixed --humans 2
 *
 * Type a number to take that action. Other commands: b (board), q (quit),
 * "offer wool 1 for stone 1", "counter grain 1 for wool 2", "discard wool 2 grain 2".
 */
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { createBasicBot } from '../src/ai/basic-bot';
import { nextActor } from '../src/ai/runner';
import {
  applyAction,
  createGame,
  getLegalActions,
  pips,
  queries,
  redactEvent,
  type Action,
  type GameEvent,
  type GameState,
  type PlayerId,
} from '../src/engine';
import { actionText, bold, dim, eventText, parseCards, playerName, renderBoard, scoreboard, templateText } from './lib/text';

const { values } = parseArgs({
  options: {
    seed: { type: 'string' },
    players: { type: 'string', default: '4' },
    humans: { type: 'string', default: '1' },
    fixed: { type: 'boolean', default: false },
    auto: { type: 'boolean', default: false },
    quiet: { type: 'boolean', default: false },
  },
});

const seed = values.seed ?? Date.now().toString(36);
const playerCount = values.players === '3' ? 3 : 4;
const humanCount = values.auto ? 0 : Math.max(0, Math.min(playerCount, Number(values.humans) || 0));
const humans = new Set(Array.from({ length: humanCount }, (_, i) => i));
const bots = Array.from({ length: playerCount }, (_, p) => createBasicBot(p, seed));
/** Whose secrets the console may show: the single human, or everything when bots play alone. */
const viewer: PlayerId | 'all' = humanCount === 0 ? 'all' : humanCount === 1 ? 0 : 'all';

let state: GameState = createGame({ seed, playerCount, layout: values.fixed ? 'fixed' : 'random' });

function log(line: string | null) {
  if (line !== null && !values.quiet) console.log(line);
}

function showEvents(events: GameEvent[]) {
  for (const e of events) {
    const visible = viewer === 'all' ? e : redactEvent(e, viewer);
    log(eventText(state, visible));
  }
}

function apply(action: Action): string | null {
  const r = applyAction(state, action);
  if (!r.ok) return r.error.message;
  state = r.state;
  showEvents(r.events);
  return null;
}

/** Sort settlement spots by pips so the best ones come first. */
function ordered(actions: Action[]): Action[] {
  const score = (a: Action) => {
    if (a.type !== 'BUILD_SETTLEMENT' && a.type !== 'BUILD_CITY') return 0;
    const t = queries.topo(state);
    return t.vertices[a.vertexId]!.hexes.reduce((s, h) => s + pips(state.board.hexes[h]!.number), 0);
  };
  return [...actions].sort((a, b) => (a.type === b.type ? score(b) - score(a) : 0));
}

type LineReader = () => Promise<string | null>;

/** Buffered line reader: works for a TTY and for piped input (no lines dropped). */
function lineReader(): { read: LineReader; close: () => void } {
  const rl = createInterface({ input: process.stdin, terminal: process.stdin.isTTY });
  const it = rl[Symbol.asyncIterator]();
  return {
    read: async () => {
      process.stdout.write('> ');
      const next = await it.next();
      if (next.done) return null;
      if (!process.stdin.isTTY) process.stdout.write(`${next.value}\n`);
      return next.value as string;
    },
    close: () => rl.close(),
  };
}

async function humanTurn(read: LineReader, p: PlayerId): Promise<boolean> {
  const legal = getLegalActions(state, p);
  const actions = ordered(legal.actions);
  console.log(`\n${playerName(p)} · ${bold(state.phase.kind)}`);
  console.log(scoreboard(state, viewer === 'all' ? p : viewer).split('\n')[p]);
  if (state.trade && state.trade.from !== p) {
    console.log(`Open offer from ${playerName(state.trade.from)}: ${actionText(state, { type: 'OFFER_TRADE', playerId: state.trade.from, give: state.trade.give, get: state.trade.get })}`);
  }
  actions.forEach((a, i) => console.log(`  ${String(i + 1).padStart(2)}. ${actionText(state, a)}`));
  for (const t of legal.templates) console.log(dim(`      ${templateText(t)}`));

  for (;;) {
    const raw = await read();
    if (raw === null) return false; // input closed
    const line = raw.trim();
    if (line === 'q') return false;
    if (line === 'b' || line === '') {
      console.log(renderBoard(state));
      console.log(scoreboard(state, viewer === 'all' ? p : viewer));
      continue;
    }
    const n = Number(line);
    if (Number.isInteger(n) && n >= 1 && n <= actions.length) {
      const error = apply(actions[n - 1]!);
      if (error) console.log(`✗ ${error}`);
      return true;
    }
    const m = /^(offer|counter)\s+(.+?)\s+for\s+(.+)$/i.exec(line);
    if (m) {
      const give = parseCards(m[2]!);
      const get = parseCards(m[3]!);
      if (!give || !get) {
        console.log('✗ Could not read those cards. Example: offer wool 1 for stone 1');
        continue;
      }
      const action: Action =
        m[1]!.toLowerCase() === 'offer'
          ? { type: 'OFFER_TRADE', playerId: p, give, get }
          : { type: 'COUNTER_TRADE', playerId: p, tradeId: state.trade?.id ?? -1, give, get };
      const error = apply(action);
      if (error) {
        console.log(`✗ ${error}`);
        continue;
      }
      return true;
    }
    const d = /^discard\s+(.+)$/i.exec(line);
    if (d) {
      const cards = parseCards(d[1]!);
      const error = cards ? apply({ type: 'DISCARD', playerId: p, resources: cards }) : 'Could not read those cards';
      if (error) {
        console.log(`✗ ${error}`);
        continue;
      }
      return true;
    }
    console.log('? Type a number, b (board), q (quit), or a trade/discard command.');
  }
}

async function main() {
  console.log(bold(`HEX_GAME console · seed "${seed}" · ${playerCount} players · ${values.fixed ? 'fixed' : 'random'} board`));
  console.log(renderBoard(state));
  log(bold(`\nSetup: ${state.phase.kind === 'setup' ? state.phase.order.map((p) => `P${p}`).join(' → ') : ''}`));

  const input = humanCount > 0 ? lineReader() : null;
  let steps = 0;
  try {
    while (state.phase.kind !== 'ended' && steps < 50_000) {
      const actor = nextActor(state);
      if (actor === null) break;
      if (input && humans.has(actor)) {
        if (!(await humanTurn(input.read, actor))) {
          console.log('Bye.');
          return;
        }
      } else {
        const action = bots[actor]!.act(state);
        if (!action) throw new Error(`Bot ${actor} is stuck in ${state.phase.kind}`);
        const error = apply(action);
        if (error) throw new Error(`Bot ${actor} made an illegal move: ${error}`);
      }
      steps++;
    }
  } finally {
    input?.close();
  }

  console.log(`\n${renderBoard(state)}\n${scoreboard(state, 'all')}`);
  if (state.phase.kind === 'ended') {
    console.log(bold(`\nWinner: ${playerName(state.phase.winner)} after ${state.turn} turns (${state.actionCount} actions). Seed "${seed}".`));
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
