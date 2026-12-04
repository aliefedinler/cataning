/**
 * Headless bot tournament with invariant checks after every action.
 *
 *   npm run simulate                    100 games, mixed 3/4 players
 *   npm run simulate -- --games 1000 --players 4
 *   npm run simulate -- --levels hard,medium,easy,medium   levels rotate seats each game; prints wins per level
 */
import { parseArgs } from 'node:util';
import { BOT_LEVELS, createBot, type BotLevel } from '../src/ai/basic-bot';
import { runGame } from '../src/ai/runner';
import { checkInvariants, createGame, queries } from '../src/engine';

const { values } = parseArgs({
  options: {
    games: { type: 'string', default: '100' },
    players: { type: 'string', default: 'mixed' },
    seed: { type: 'string', default: 'sim' },
    levels: { type: 'string', default: '' },
  },
});

const games = Math.max(1, Number(values.games) || 100);
const levels = values.levels ? (values.levels.split(',') as BotLevel[]) : null;
if (levels && levels.length !== 3 && levels.length !== 4) throw new Error('--levels needs 3 or 4 entries');
if (levels && !levels.every((l) => (BOT_LEVELS as readonly string[]).includes(l))) throw new Error(`levels must be from ${BOT_LEVELS.join(', ')}`);
const winsByLevel: Record<string, number> = {};
const seatsByLevel: Record<string, number> = {};
const t0 = performance.now();
let failures = 0;
let unfinished = 0;
const turns: number[] = [];
const actions: number[] = [];
const winsBySeat = [0, 0, 0, 0];
let roadAwards = 0;
let armyAwards = 0;

for (let g = 0; g < games; g++) {
  const playerCount: 3 | 4 = levels ? (levels.length === 3 ? 3 : 4) : values.players === '3' ? 3 : values.players === '4' ? 4 : g % 3 === 0 ? 3 : 4;
  // Rotate levels round the seats so seat order does not favor a level.
  const seatLevel = (p: number): BotLevel => (levels ? levels[(p + g) % levels.length]! : 'medium');
  const seed = `${values.seed}-${g}`;
  try {
    const start = createGame({ seed, playerCount, layout: g % 5 === 0 ? 'fixed' : 'random' });
    const bots = Array.from({ length: playerCount }, (_, p) => createBot(p, seed, seatLevel(p)));
    const r = runGame(start, bots, {
      onStep: (s) => {
        const problems = checkInvariants(s);
        if (problems.length) throw new Error(problems.join('; '));
      },
    });
    if (!r.finished || r.state.phase.kind !== 'ended') {
      unfinished++;
      continue;
    }
    const winner = r.state.phase.winner;
    if (queries.victoryPoints(r.state, winner) < r.state.config.victoryPoints) throw new Error('winner short of points');
    winsBySeat[winner]! += 1;
    winsByLevel[seatLevel(winner)] = (winsByLevel[seatLevel(winner)] ?? 0) + 1;
    for (let p = 0; p < playerCount; p++) seatsByLevel[seatLevel(p)] = (seatsByLevel[seatLevel(p)] ?? 0) + 1;
    turns.push(r.state.turn);
    actions.push(r.actions.length);
    if (r.state.awards.road !== null) roadAwards++;
    if (r.state.awards.army !== null) armyAwards++;
  } catch (e) {
    failures++;
    console.error(`✗ game ${g} (seed "${seed}"): ${(e as Error).message}`);
  }
}

const ms = performance.now() - t0;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
console.log(`Games:        ${games} (${failures} failed, ${unfinished} unfinished)`);
console.log(`Turns:        avg ${avg(turns).toFixed(1)}, min ${Math.min(...turns)}, max ${Math.max(...turns)}`);
console.log(`Actions:      avg ${avg(actions).toFixed(0)}`);
console.log(`Wins by seat: ${winsBySeat.map((w, i) => `P${i} ${w}`).join(', ')}`);
if (levels) {
  console.log(
    `Win rate:     ${Object.keys(seatsByLevel)
      .map((l) => `${l} ${(((winsByLevel[l] ?? 0) / seatsByLevel[l]!) * 100).toFixed(1)}%`)
      .join(', ')} (per seat played; ${(100 / levels.length).toFixed(0)}% is even)`,
  );
}
console.log(`Awards held at end: road ${roadAwards}, army ${armyAwards}`);
console.log(`Time:         ${ms.toFixed(0)} ms (${(ms / games).toFixed(1)} ms/game, invariants checked every action)`);
process.exit(failures || unfinished ? 1 : 0);
