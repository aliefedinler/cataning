# HEX_GAME (working title)

A browser game about building villages and trading on a small hex island, styled as a living 3D tabletop diorama. The rules follow the classic hex-tile resource trading and building formula. Everything else (names, art, sound) is original.

**Status:** Milestone 1 (rules engine) is done. The game plays in the console. The 3D board starts in Milestone 2.

## Run it

Requires Node 22 or newer (developed on Node 26).

```bash
npm install
npm test              # 170+ rule tests, property tests, 100 headless bot games
npm run typecheck     # strict TypeScript; the engine compiles with no DOM or Node types
npm run play          # you (P0) against 3 bots in the console
npm run play -- --auto            # watch 4 bots play a full game
npm run simulate                  # bot tournament with invariant checks (default 100 games)
```

### Console options

| Flag | Meaning |
|---|---|
| `--seed <text>` | Same seed + same moves = same game |
| `--players 3` | 3-player game (default 4) |
| `--fixed` | Our fixed balanced board instead of a random one |
| `--humans <n>` | Number of human seats, starting at P0 (default 1) |
| `--auto` | Bots only |
| `--quiet` | With `--auto`: only print the final result |

### Console controls

- Type the **number** of an action to take it.
- `b` shows the board and scores. `q` quits.
- `offer wool 1 for stone 1` proposes a trade (your turn, after rolling).
- `counter grain 1 for wool 2` answers someone else's offer with your own terms.
- `discard wool 2 grain 2` when a 7 makes you discard.

Vertices are shown as `v23 (FLD4 MTN5 HIL8; 12 pips)`: the hexes they touch and the total dice odds.

## Rules in brief

Standard base game for 3–4 players: 19 land hexes, 18 number tokens, 9 ports, snake-order setup, 4:1 / 3:1 / 2:1 maritime trade, player trades, 25 development cards, and two 2-point awards. First to 10 points on their own turn wins. Rule details and interpretations are in [DECISIONS.md](DECISIONS.md).

### Names (placeholders until the theme is chosen)

| Internal id | Shown as | Does |
|---|---|---|
| `timber clay wool grain stone` | same | Resources from forest, hills, pasture, fields, mountains |
| `robber` | the Gloom | Blocks a hex; moved on a 7 or by a Warden |
| `warden` | Warden | Move the Gloom and steal; counts toward the army award |
| `pathfinders` | Pathfinders | Build 2 free roads |
| `windfall` | Windfall | Take any 2 resources from the bank |
| `embargo` | Embargo | Take all of one resource from every opponent |
| `monument` | Monument | Hidden victory point |
| `awards.road` | Grand Route | Longest continuous road of 5+ (2 points) |
| `awards.army` | Strongest Watch | Most Wardens played, 3+ (2 points) |

## Project layout

```
src/engine/   pure rules: no React, Three.js, DOM or Node. One JSON state, applyAction, events.
src/ai/       bots. Read only their PlayerView; use the same actions as humans.
scripts/      console game and simulation (Node).
```

Planned: `src/render` (3D scene), `src/ui` (HUD, menus), `src/audio` (sound), `src/client` (local now, network later).

## Engine API

```ts
import { createGame, applyAction, getLegalActions, getPlayerView } from './src/engine';

let state = createGame({ seed: 'abc', playerCount: 4 });
const moves = getLegalActions(state, state.currentPlayer);   // { actions, templates }
const result = applyAction(state, moves.actions[0]);
if (result.ok) {
  state = result.state;        // new immutable state
  result.events;               // what happened, in order (for animation)
}
getPlayerView(state, 2);       // what player 2 is allowed to see
```

`replay(options, actions)` rebuilds any game from its seed and action log.
