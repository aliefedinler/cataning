# Decisions

Architecture choices and rule interpretations, with reasons. Newest milestone at the bottom of each section.

## Project

- **Working title `HEX_GAME`.** Name to be picked from the Milestone 0 list (or another).
- **No trademarked names or original game text anywhere.** Card, award and robber names are original placeholders (see README). Internal ids are mechanical so the theme can rename things in the UI only.
- **Fixed layout is our own.** The "beginner" board option uses a layout designed for this project (balanced pips, no touching red numbers, no touching equal numbers), not the published starter map. Port positions use our own even spacing around the coast.
- **Assets:** procedural or CC0 only, logged in CREDITS.md. Fonts: SIL OFL allowed (approved with the M0 plan; first one bundled in M3). Audio: own Web Audio mixer instead of Howler (approved with the M0 plan).

## Architecture (Milestone 1)

- **TypeScript 7 (native compiler), strict, `noUncheckedIndexedAccess`.** Type checking only; Vite/Vitest do the transpiling.
- **Layer purity enforced two ways:** `tsconfig.engine.json` compiles `src/engine` and `src/ai` with no DOM and no Node types, and `architecture.test.ts` fails on UI/Node imports, `Math.random`, clocks, timers or browser globals in those folders. Chosen over ESLint boundary rules because typescript-eslint support for the TS 7 compiler is still catching up, and a test needs no extra tooling.
- **Single package for now.** Moving `src/engine` into its own workspace package for the server (M9) is a mechanical change because nothing in it imports outside itself.
- **State is one plain JSON object** (`GameState`). Ids are array indexes. No Maps, Sets, classes or Dates in state.
- **`applyAction(state, action)` returns `{ ok: true, state, events }` or `{ ok: false, error }`.** The prompt's `→ newState` signature, extended with the event list and a typed error so callers never need try/catch.
- **`validateAction` is the single gate.** It is safe to call with untrusted input (malformed ids, junk bags, unknown types), which a server will need. Property tests throw 3,000 junk actions at real positions.
- **`getLegalActions(state, playerId)` returns `{ actions, templates }`.** Finite moves are listed in full. Discards and trade terms have too many combinations, so they come back as templates (`{ type: 'DISCARD', count }`, `OFFER_TRADE`, `COUNTER_TRADE`). The list is built by generating candidates and filtering them through `validateAction`, so it can never disagree with the rules.
- **Immer** for reducers (`produce`). Readable mutations, structural sharing, and its patches can become network deltas later. Auto-freeze stays on to catch accidental mutation.
- **Events are deep-copied at emit time**, so they never hold references into state.
- **RNG:** sfc32 (128-bit state, integer-only math) seeded by a cyrb128 hash of the seed string. The RNG state is a 4-number tuple inside `GameState`. Integer sampling uses rejection to avoid modulo bias. Same seed + same actions = identical state, checked by a replay test.
- **Board geometry on an integer lattice.** Pointy-top axial hexes; hex center `(2q + r, 3r)`; corners at `(0,±2)`, `(±1,±1)`. All topology (54 vertices, 72 edges, coast order) is exact integer math, so ids are identical on every machine. The coast is ordered clockwise with an exact cross-product comparison.
- **Hidden information:** `getPlayerView(state, viewer)` removes the RNG state and seed (they predict future dice), dev deck order, and other players' hands and unplayed cards (counts stay). `redactEvent` hides stolen cards from bystanders and bought cards from everyone but the buyer. Bots decide from their view; they only use the full state to ask which moves are legal.
- **`checkInvariants(state)`** (resource totals = 19 each, dev card totals, piece counts, distance rule, award holders valid, win state valid) runs after every action in tests and simulations. A server can run it too.
- **Basic bot** (`src/ai/basic-bot.ts`): greedy builder with light planning, deterministic from its own seed. It is the Milestone 1 test opponent and the starting point for the Easy bot in Milestone 4. `src/ai/runner.ts` decides who acts next (discarders, then trade responders, then the current player).

## Rule interpretations

Where the prompt and the official base rules differ or are silent, the official rules win. Each rule below has tests.

- **Setup:** snake order (1→4, 4→1). The setup road must touch the settlement just placed. The second settlement collects one card per adjacent land hex. *Deviation:* the first player is chosen from the seed instead of a dice roll-off (same effect, fewer steps).
- **Trade and build share one phase after the roll** (the official rules allow combining them).
- **Development cards:** one per turn (Monuments are never "played"), any time during your own turn including before the roll, never one bought this turn. Monuments count as hidden points immediately, so a bought Monument can win that turn.
- **Pathfinders:** can't be played if you have nowhere to build a road. Places up to 2 free roads (1 if only 1 piece left). The free-road step ends early if no legal spot remains. Roads must be placed (no skipping) while spots exist.
- **Windfall:** the bank must hold both cards.
- **Rolling a 7:** everyone with more than 7 cards discards half, rounded down, in any order. Then the current player must move the robber to a different hex (the desert is allowed). If any opponent with cards has a building there, the thief must pick one of them; the stolen card is random.
- **Bank shortage:** if the bank can't pay everyone owed a resource, nobody gets it, unless only one player is owed it; that player gets what is left.
- **Maritime trade:** one card received per action (repeat for more). Best of 4:1, 3:1 (generic port) or 2:1 (matching port), using any port touching one of your buildings.
- **Player trades:** only with the current player, after the roll. One open offer at a time; a new offer replaces it. Others accept, decline or counter. The proposer confirms with one partner; both hands are re-checked at that moment. No gifts (both sides non-empty) and no resource on both sides. Offers close at end of turn.
- **Road award:** longest trail (no edge used twice; loops count). An opponent's building cuts a road (a path can end there but not pass through). Needs 5+. The holder keeps it on a tie; others must beat it. After a cut: if the holder still has 5+ and no one is longer, the holder keeps it (including a tie); otherwise it goes to the single longest road of 5+, or is set aside if several players tie.
- **Army award:** 3+ Wardens played; holder keeps ties.
- **Winning:** checked after every action and when a turn starts. Only the current player can win. A player pushed to 10 during someone else's turn wins when their own turn begins.

## Rendering (Milestone 2)

- **Everything on the board is procedural.** No model, texture or font files. Tiles, island base, docks and the 16 decoration models are built from code; token faces, port signs and resource icons are drawn on a 2D canvas.
- **One height function per terrain** (`terrainHeight`) shapes both the tile mesh and where decorations stand, so props always sit on the ground. Heights are exactly 0 on the tile rim (tiles line up, walls stay simple) and inside a central clearing (tokens and, later, the Gloom stand level).
- **Carved-board look:** each tile is a thick, bevelled piece with soil walls; a dark plate under the tiles shows as grooves between them; a sand beach slopes into the sea; the sea sits in a round wooden tray like a diorama base.
- **Decoration placement is pure and tested** (`placeProps`): deterministic from a per-tile seed, stays inside the tile and clear of the token and the road edges, never overlaps, and always includes each terrain's landmark (kiln, mine, peaks, bones…). Tall props avoid the strip in front of the token so they never hide the number from the default camera.
- **Decoration seed comes from public tile data**, not the game seed. A player's view hides the seed (it predicts dice), and the board must still look identical for everyone.
- **Instancing:** each decoration kind is one merged, vertex-colored geometry drawn as one instanced mesh, so the whole board's trees are one draw call.
- **Tokens stand on short pegs and turn to face the camera** (all tokens and port signs share the camera's heading), so they read upright from any orbit angle. 6 and 9 are underlined. 6 and 8 are red and bigger; pips show the odds. Number colors pass WCAG AA contrast (tested).
- **Ports:** a dock out in the water with two gangways to the two coast corners that can use it, and a round sign (resource icon + 2:1, or 3:1 any).
- **Ocean:** a custom shader. Depth color and foam come from the distance to the island, computed as a union of hexagon distance fields, so foam hugs the real coast for any board shape.
- **No runtime network requests.** drei's `Text` (fetches a default font from a CDN) and `Environment` presets (fetch HDR images) are not used. Text uses the system serif stack until a bundled SIL OFL font arrives in Milestone 3.
- **Camera:** orbit controls with distance, tilt and pan limits. Until the player moves it, the camera re-frames the island to fit any window shape.
- **Quality presets** (Low / Medium / High) change pixel ratio, shadows, post-processing, decoration density and mesh detail. The starting preset is a cheap guess from the device (pointer type, cores, memory); no GPU benchmark downloads. Changing quality remounts the canvas, because shadow maps and MSAA are fixed when the WebGL context is created. Runtime adaptation and a settings screen are Milestone 8.
- **Post-processing is lazy-loaded.** High: tilt-shift band, faint bloom, neutral tone mapping, vignette, MSAA. Medium: tone mapping, SMAA, vignette. Low: none, and the post-processing code (~100 KB gzipped) is never downloaded. First load is ~334 KB gzipped (target: under 450 KB); three.js is most of it.
- **Neutral tone mapping** (Khronos PBR Neutral) instead of ACES, so the palette keeps its colors.
- **Player colors changed from the M0 plan.** Okabe-Ito teal and sky blue both came too close to the sea under simulated color blindness. The colors are now Saffron, Ink, Violet and Mint: every pair stays above ΔE 25 (CIE76) under normal vision, protanopia, deuteranopia and tritanopia (Machado 2009 simulation, tested), and none uses the classic game's red/blue/white/orange set. Saffron is close to the wheat fields, so pieces get a dark outline and plinth in Milestone 3, plus per-player roof shapes and banner patterns.
- **Layering is tested:** the render layer takes board data as props and never imports UI code or Zustand; the UI uses the render layer only through `src/render/index.ts`; the engine and bots never import either. In Milestone 2 the UI builds the board with `createGame` directly. The `GameClient` seam (local now, network at M9) arrives with Milestone 3, when there are actions to send.
- **Third-party licenses:** `npm run build` writes `dist/THIRD_PARTY_LICENSES.txt` (every runtime package installed for the build, with its license text) and fails if a license is not on a permissive allow-list. Chosen over `rollup-plugin-license` because Vite 8 bundles with Rolldown and a 60-line script needs no plugin compatibility.
- **Measured (this Mac, 2880×1800, High, before post-processing):** ~2.5 ms per frame for the scene, 209 draw calls including the shadow pass, ~70k triangles. Merging tokens and signs into fewer draw calls is a Milestone 8 item. Real phone testing is still to do.
- **Dev-only profiling handle:** in `npm run dev`, `window.__hex` holds the R3F state (renderer, scene, camera). It is stripped from production builds.


## Playable game (Milestone 3)

- **`GameClient` is the seam for online play.** The UI never imports the engine's `applyAction`. It reads `snapshot(viewer)` (a `PlayerView`, the viewer's legal moves, who the game waits on, and the event log redacted for that viewer) and sends `dispatch(action)`. `LocalClient` runs the engine and bots in the page; a server client in Milestone 9 implements the same interface, and the server will send exactly what the snapshot already holds. The architecture test checks that `src/client` imports only the engine and bots, and that the render layer never imports UI, Zustand or the client.
- **Bots run inside `LocalClient` on timers**, with a short pause per phase so people can follow along (`botPace` scales it; tests use fake timers). If a bot ever returns an illegal move, the client takes any legal move instead, so a game can never stall.
- **Saves are the seed plus the action list**, replayed on load (`hexgame.save.v1` in localStorage, written after every move, cleared at game over). Small, exact, and the same format a server can use for reconnects and replays. A save from an older rules version replays as far as it still can.
- **Board clicks come from legal moves.** The glowing spots for a road, settlement, city or the Gloom are the targets of the viewer's legal actions, so the board can never offer a move the rules reject. On touch, the first tap previews the piece (a ghost) and the second places it, so a stray tap during an orbit never builds anything. A drag that ends on a target is ignored.
- **Pass and play:** with several human seats, the viewer switches to whichever human the game waits on (including discards and trade answers out of turn). A cover screen hides the hand until that player taps to reveal it. With one human, there is no cover.
- **Player pieces are 1.5× the M2 scale and sit on dark plinths.** Each player has its own roof shape (gable, pyramid, dome, cone) and banner pattern (stripes, dots, chevrons, checks), so color is never the only cue, and Saffron reads against the wheat.
- **The Gloom** is a hooded dark figure. It glides between tiles, lifts while moving and bobs at rest. It stands behind the number token (so the number stays readable) and the blocked tile's token dims.
- **Small UX rules found in play-testing:** an offer you made that everyone declined is withdrawn automatically (otherwise building stays locked behind an open offer); a bot's offer you can't pay passes by itself after 2.5 s unless you start a counter; log lines use "You decline" / "from you" for the default "You" seat.
- **Villagers (pulled forward from the Milestone 6 "living board" work, at the user's request).** Placement is pure and tested (`actors.ts`): deterministic from the tile seed, every tile gets its workers (checked over 300 seeds per terrain), nobody stands outside the tile or inside a prop. Figures are built from primitive shapes on simple joint rigs (`Villagers.tsx`) and drawn as one instanced mesh per shape, so all villagers on the board cost a handful of draw calls. Animation is computed per frame from time and a per-actor phase; no animation files. The kiln fire flickers and its chimney smokes. The camel walks a loop that tall desert props keep clear of. Low quality keeps one worker per tile.
- **Close zoom:** minimum camera distance is 0.9 (a person is 0.155 tall), zoom goes toward the pointer, and the orbit target stays on the tile-top plane so the camera never dips under the land. On narrow portrait screens the camera backs out far enough to fit the whole island.
- **Port signs are bigger and lean back toward the camera** (radius 0.31, bold numerals, colored rim), so "2:1" and "3:1" read from the default view.
- **Fonts are bundled (SIL OFL 1.1, via @fontsource):** Fraunces for headings, numbers on tokens and signs; Nunito for the interface. The app waits up to 2.5 s for the heading font before first render so canvas-drawn tokens use it. No font is fetched from a CDN.
- **Not in this milestone:** bot difficulty levels (only the basic bot plays), sound, animated cards flying between hands, an undo button. First load is now ~364 KB gzipped JavaScript plus ~100 KB of fonts (six woff2 files); splitting the game screen from the setup screen is a Milestone 8 item.
