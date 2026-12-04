# Decisions

Architecture choices and rule interpretations, with reasons. Newest milestone at the bottom of each section.

## Project

- **Working title `HEX_GAME`.** Name to be picked from the Milestone 0 list (or another).
- **No trademarked names or original game text anywhere.** Card, award and robber names are original placeholders (see README). Internal ids are mechanical so the theme can rename things in the UI only.
- **Fixed layout is our own.** The "beginner" board option uses a layout designed for this project (balanced pips, no touching red numbers, no touching equal numbers), not the published starter map. Port positions use our own even spacing around the coast.
- **Assets:** procedural or CC0 only, logged in CREDITS.md. Fonts: SIL OFL proposed in M0 (needed from M3). Audio: own Web Audio mixer instead of Howler (proposed in M0).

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
