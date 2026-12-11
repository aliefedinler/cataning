# CATANing

A browser game about building villages and trading on a small hex island, styled as a living 3D tabletop diorama. The rules follow the classic hex-tile resource trading and building formula. Everything else (names, art, sound) is original.

**Status:** Milestones 1–8 are done. You can play a full game in the browser against bots, or pass-and-play with friends on one device. The island is alive: villagers work every tile, and you can zoom in close to watch them. Zoom all the way in and they stop, turn to you and wave. The sun crosses the table over an 8-minute day, night falls with lit windows, and showers, mist and wind come and go. Bots come in Easy, Medium and Hard; rolls, payouts and building are animated and have sound. It runs on phones, and lowers its own quality if a device struggles. Online play is Milestone 9.

## Run it

Requires Node 22 or newer (developed on Node 26).

```bash
npm install
npm run dev           # the game at http://localhost:5173
npm test              # rule tests, render-math tests, client tests, property tests, 100 headless bot games
npm run typecheck     # strict TypeScript; the engine compiles with no DOM or Node types
npm run build         # production build in dist/, plus dist/THIRD_PARTY_LICENSES.txt
npm run preview       # serve the production build
npm run play          # you (P0) against 3 bots in the console
npm run play -- --auto            # watch 4 bots play a full game
npm run simulate                  # bot tournament with invariant checks (default 100 games)
npm run simulate -- --levels hard,medium,easy   # win rate per bot level
```

### Playing in the browser

1. `npm run dev`, open http://localhost:5173.
2. Pick 3 or 4 players. Each seat is **Human** or **Bot**. Click a player's colored square to give them a picture: one of 12 icons, or a photo from your device (cropped square and kept small; it stays on the device). The table you set up is remembered for next time. With several humans, the game hands the device over between turns (a cover screen hides the last player's hand). Pick a random or the balanced beginner island, then **Start game**.
3. **Setup:** click a glowing corner for each settlement and a glowing edge for each road.
4. **Your turn:** **Roll dice** (or `R`). Then build with the buttons at the bottom (each shows its cost and lights up when you can afford it), **Trade**, or play a card from your hand (purple cards are playable now). **End turn** (or `E`).
5. A 7 asks everyone over 7 cards to discard half, then you move the Gloom (click a tile) and pick who to take a card from.

The game saves after every move. Reloading offers **Continue saved game**.

| Input | Does |
|---|---|
| Click a glowing spot | Place the piece shown (on touch: tap once to preview, again to place) |
| Drag (one finger on touch) | Orbit. Zoomed out you can tilt all the way to straight down; zoomed in the camera eases toward eye level |
| Right-drag (two fingers on touch) | Pan, kept near the island |
| Scroll / pinch | Zoom, toward the pointer. Zoom all the way in to watch the villagers; the ones in the middle of the view stop and wave |
| `T` / `V`, or the hexagon / tilted-board buttons (under ☰ in a game, top right on the title screen) | Glide to the top-down view / back to the 3/4 table view. Both reset the camera: they frame the whole island in the space the interface leaves free (between the top bar and your hand, or beside the setup panel), from any angle, zoom or pan. Dragging during the glide takes over |
| `R` / `E` | Roll / end turn |
| `Esc` | Leave build mode or close a dialog |
| `H` | Hide or show the whole interface (for screenshots) |
| `M`, or the speaker button | Sound on / off |
| ☰ menu | Settings, rules help, hide interface, new game |

**Trading.** The Trade window has two tabs. *With players:* tap the cards you give and the cards you want, **Offer to everyone**, then pick who to trade with among those who accept. Each side can be **All of these** (2 Wool and 1 Grain) or **One of these** (1 Wool or 1 Grain: whoever accepts picks one), and on the side you get, **Anything** means any one card that isn't on your give side ("1 Wool for anything but Wool"). Bots answer in a second or two, and each picks the choice it likes. If everyone says no, the offer is taken down so you can keep building. An offer you can't pay for in any way is never shown to you: the game passes on it for you. When an offer has choices, you only see the ones you can pay. *With the bank:* pick what you give and what you get; your best rate (4:1, 3:1 or 2:1 through your ports) is used.

**Who lives on the island.** Fields: a harvester with a scythe and a gatherer bundling wheat. Pasture: a grandmother shearing a sheep. Hills: a brick molder at the clay pit and a carrier taking bricks into a burning kiln. Mountains: a miner hanging from a rope on the peak and another at the mine with an ore cart. Forest: a woodcutter splitting logs. Desert: a camel on its rounds. Low quality keeps one worker per tile.

**Their work piles up, and the dice take it.** Each tile keeps its finished goods where you can see them: split wood beside the woodcutter, ore in the miner's cart, sheaves stood up by the gatherer, fleece in the shearer's basket, fired bricks on a pallet by the kiln. On the hills it is a real chain: the molder presses green bricks and lays them out to dry, the carrier picks them up, loads them into the kiln, takes fired ones out and stacks them. When a tile pays out, the cards rise from its pile and the pile shrinks. It is only for show: a short pile still pays in full.

**Settings** (☰ → Settings) holds picture quality (Low, Medium, High) and *Lower quality by itself if the game runs slowly*, sound volume and the waves-and-birds ambience, and the living world: *Day and night* and *Weather*. Everything is remembered on this device. If the frame rate stays under 30 for a few seconds, the game steps quality down one level and says so in a small notice.

**The living world.** A day lasts 8 minutes: morning, a golden evening, a short moonlit night with lights in windows, at the docks and on the boats, then dawn. Every couple of minutes the weather may drift into something else: a breeze (gusts roll across the island, trees and wheat lean together, the sea gets choppier), mist rolling in from the far side, a shower (grey clouds, rain, the ground turns dark and glossy and dries slowly afterwards), or snow (flakes drift down, the mountains turn white from the peaks down, the rest of the island gets a patchy dusting that melts away afterwards, faster in rain). In the cold the villagers hunch, shiver in fits, and their breath shows; on a chilly night you see their breath too. A dozen gulls each circle their own patch of sky, spread over the whole map, and two sailboats tack around the island; the gulls go to roost at night, in heavy rain and in snow. Sound follows along: rain hiss, crickets at night, birdsong by day, and snow hushes it all. Changes always fade in: weather blends over 40 seconds, and switching day/night or weather off in Settings eases the scene over a couple of seconds. Turn either off in Settings for steady morning light.

The address bar keeps the island, so a link reopens the same board: `?seed=demo&layout=random&quality=high`.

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

## Working together

1. Clone the repository, then `npm install` and `npm run dev`.
2. Start each piece of work on its own branch from an up-to-date `main`: `git switch main && git pull && git switch -c your-change`.
3. Before you push, run `npm run check` (typecheck and all tests). Keep the rules in the engine pure; `src/engine/__tests__/architecture.test.ts` fails if a layer imports something it shouldn't.
4. Push the branch and open a pull request into `main`. GitHub runs the same check and the production build on every pull request (`.github/workflows/check.yml`); merge when it is green.
5. Record any rule interpretation or design choice in [DECISIONS.md](DECISIONS.md), and any asset you add, with its CC0 or public-domain source, in [CREDITS.md](CREDITS.md).

Formatting: `.prettierrc.json` and `.editorconfig` hold the house style (single quotes, 2 spaces, long lines are fine), so editors with Prettier format the same way.

Branding rule: the game's name was the owner's choice; beyond it, do not use the name "Settlers" or any official art, logos, card designs, icons or flavor text from the board game this plays like. Mechanics are fine. Build assets yourself or use CC0/public-domain ones only.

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
src/client/   GameClient: the only way the UI talks to a game. LocalClient runs the engine and bots
              in the browser; a network client (Milestone 9) will implement the same interface.
src/render/   3D scene (React Three Fiber). Draws what it is given; never changes rules.
  layout.ts terrain.ts props.ts actors.ts   pure math (positions, heights, decoration and villager placement), unit-tested
  geometry/                                 procedural meshes: tiles, island base, docks, decorations, player pieces
  scene/                                    React components: tiles, props, villagers, pieces, targets, tokens, ports, ocean, sky, ambient life, camera
src/world/    time of day and weather: pure functions of the clock (light colors, sun angle, rain, wind, mist).
src/audio/    sound: every effect and the ambience synthesized with Web Audio (no files), cued from the event log.
src/ui/       React screens (setup, game HUD, dialogs) and the Zustand session store.
scripts/      console game, simulation, license file generator (Node).
```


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

The browser goes through `GameClient` instead of calling the engine directly:

```ts
const client = new LocalClient({ seed: 'abc', layout: 'random', seats });
client.subscribe(() => render(client.snapshot(myPlayerId)));   // { view, legal, actor, events }
client.dispatch({ type: 'ROLL_DICE', playerId: myPlayerId });  // bots move on their own
localStorage.setItem('save', JSON.stringify(client.save()));  // seed + action list
```
