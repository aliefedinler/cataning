# HEX_GAME (working title)

A browser game about building villages and trading on a small hex island, styled as a living 3D tabletop diorama. The rules follow the classic hex-tile resource trading and building formula. Everything else (names, art, sound) is original.

**Status:** Milestones 1–2 are done. The rules engine plays full games in the console, and the browser shows the 3D island (static board: terrain, number tokens, ports, ocean, camera). Playing in 3D comes in Milestone 3.

## Run it

Requires Node 22 or newer (developed on Node 26).

```bash
npm install
npm run dev           # 3D board at http://localhost:5173
npm test              # rule tests, render-math tests, property tests, 100 headless bot games
npm run typecheck     # strict TypeScript; the engine compiles with no DOM or Node types
npm run build         # production build in dist/, plus dist/THIRD_PARTY_LICENSES.txt
npm run preview       # serve the production build
npm run play          # you (P0) against 3 bots in the console
npm run play -- --auto            # watch 4 bots play a full game
npm run simulate                  # bot tournament with invariant checks (default 100 games)
```

### Browser (Milestone 2: static board)

| Input | Does |
|---|---|
| Drag (one finger on touch) | Orbit |
| Right-drag (two fingers on touch) | Pan, kept near the island |
| Scroll / pinch | Zoom, within limits |
| Hover a tile | Shows its terrain, resource and number in the panel |
| `H` | Hide or show the panel (for clean screenshots) |

The panel picks an island (type a seed or press **New island**), switches between a random board and the fixed **Beginner** board, and sets quality (Low / Medium / High; the starting value is guessed from the device). On small screens the panel starts collapsed.

The address bar keeps the board, so a link reopens the same island: `?seed=demo&layout=random&quality=high`. Add `&ui=0` to start with the panel hidden.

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
src/render/   3D scene (React Three Fiber). Reads board data from props; never changes rules.
  layout.ts terrain.ts props.ts   pure math (world positions, terrain heights, decoration placement), unit-tested
  geometry/                       procedural meshes: tiles, island base, docks, decoration models
  scene/                          React components: tiles, props, tokens, ports, ocean, camera, effects
src/ui/       React UI and its Zustand store (Milestone 2: the board panel).
scripts/      console game, simulation, license file generator (Node).
```

Planned: `src/audio` (sound), `src/client` (GameClient: local now, network later; arrives with Milestone 3).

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
