# The Cut — v13.3 Build Notes (Dev chat)

Built from `the-cut-spec_v13-3.md` against the resubmitted 13.2 build (`build-v13_2.zip` with the 13.2 buildfix: `cardsHiddenFromOwner` present, 512/512). Both `package.json` and `package-lock.json` (top-level and `packages[""]`) are `13.3.0`.

## Mike's answers (Dev chat, Dec 16) — these change the spec

Asked before building. Each answer below overrides the spec where they differ.

1. **No buying chips mid-game for use in that game.** A player still in a game of Guts can't buy chips until it ends. Once a player can't cover, **they're out of every later hand of that game**, and may buy chips (counted from the next game).
2. **Coverage, first hand:** count the players with at least the ante (N). Each needs **(N + 1) × ante, plus any pot carried from an earlier game**. For example, 4 players and a $1 ante means $5 each; with $10 carried, $15 each. **Later hands:** the pot is known, and a player qualifies if their chips (after their match) cover it. A qualified player is automatically in and can't buy chips.
3. **Carry to Next Game is allowed in Guts claims** (reverses spec C.6). An uneven split's remainder carries over in addition to the losers' matches.
4. **A loser must pay the match, and it's taken from their chips the moment the claim is approved,** so it's secured before anyone can time out or leave. This replaces the spec's "owe it, collect at New Hand".
5. **The ante can't be $0 in Guts, 7-27 or 15-35** (minimum $1, checked by the server and the client). Pick-a-Card keeps its $0 default; 7-Card No Peek still allows $0.
6. **The match is the whole pot as it stood**, even with a carry. On a $13 pot split $6 / $6 with $1 carried, each loser matches $13, and the next pot is $1 plus the matches. With no losers, the game ends and the $1 carries to the next game.

## Verification

- **Tests:** 540 passing: the 512 from 13.2 plus 28 new in `test/gameTable-13-3.test.js`. Stress-run 20 times in a row, all clean. `live_test_11_4.js` passes.
- **Proving the new tests can fail:** 34 rules were broken one at a time on a scratch copy, and all 34 were caught. One was caught only after a fix to my test: its "the Dealer proposed the claim" case depended on a random deal, and now uses a fixed Guts hand.
- **Existing tests updated:**
  - The catalog count goes 20 → 21.
  - The Home Game Favorites order now has Guts third.
  - 13.0 E.10: 7-27 now rejects a $0 ante (Mike).
  - The version test now expects 13.3.0.
- **Catalog diff:** the three `rules` fields replaced with Mike's text, plus the new Guts entry. Nothing else in any existing record changed. Test D.3 compares the three texts against a saved copy (`test/fixtures/rules-text-13-3.json`, extracted from the spec's code blocks with every space, `*` and trailing space kept).
- **Not checked in a live browser** (no browser run). Needs a look:
  - "Passed N of M"
  - the blinking "D", with its 10-second delay and the reduced-motion steady version
  - Guts: the Options layout (Initial Ante, Number of Cards), the In/Out buttons, "Declared ✓", "Can't Cover", the "Losers Match the Pot: …" banner, and New Hand

  The 13.1 and 13.2 screens are also still unseen.

## What was built

**Part A**
- **A.1:** "Passed N of M" / "Passed N", and "N Passed Draws". "Frozen" and "Never Freeze" are unchanged, and so are the stored values.
- **A.2 (`_waitingOnDealer()` on the server):**
  - It follows the spec's table per profile and phase, and is exposed as `waitingOnDealer`.
  - Claim approval counts only when the Dealer is the approver.
  - It never counts antes (even a stuck one), a deal-interrupt decision, player turns, declarations or claiming. Optional actions never count either.
- **A.2 (the client):**
  - It starts a 10-second timer when it first sees the flag go true, and resets it when the flag goes false. A 500 ms ticker applies the result, so the blink starts even without a new update from the server.
  - The blink is CSS on `#seats` (`.seats--dealer-wait`), so rebuilding the seats never restarts it.
  - It's a 2-second cycle, 1 second each way: white disc with black "D", then reversed. Under `prefers-reduced-motion: reduce` it's a steady reversed "D".

**Part B:** Mike's Rules text for No Peek, 7-27 and 15-35, word for word. The Rules box's `white-space: pre-line` is unchanged.

**Part C: Guts** (new `guts` profile; `usesReAnteableLoop: true`; registered in the server and in `railTables.js`)
- **Catalog:** third in Home Game Favorites, `reAnteable: true`, Mike's description, and a marked DRAFT Rules text. Options: Initial Ante (a label used only in Guts) and Number of Cards (2 or 3, stored as numbers). The Limits column is empty.
- **The coverage rule** (`_gutsAssignAntes()`) works as in Mike's answer 2.
  - A separate per-player flag, `gutsNotCovered`, marks a player out for the rest of the game, shown as "Can't Cover". `folded` is used only for Out.
  - `deal()` and every participant check exclude flagged players. Players not in the game's first hand (including anyone who sits in mid-game) aren't dealt in later hands.
  - When fewer than 2 qualify, the game ends with no claim, the pot is untouched, and the spec's announcement is sent.
  - Qualification is fixed when the ante request goes out.
- **Hand flow:** RequestAntes → OpeningDeal (Deal 2/3 Cards) → Declare (automatic) → Showdown → CycleComplete.
  - Folds clear on every hand.
  - The Restore Stacks snapshot is taken only at the game's first hand. The new `newGame` setting on `_enterRequestAntes()` keeps that separate from clearing folds. Tested across a multi-hand game.
- **Declaration:** the existing Declaration Rail with In / Out (no Both).
  - Each player's choice stays hidden. Others see only "Declared ✓" (`hasDeclared`).
  - Out players fold for the hand, and their cards stay face down.
  - Anyone who sits out, leaves or times out before everyone has declared counts as Out, even after declaring In.
  - There's no Fold in Guts; the server rejects it.
- **Losers:** everyone who declared In and got nothing from the approved claim. The test is the In declaration, not `folded`, so an In player can't escape the match by sitting out or leaving once the cards are shown.
  - Each loser's match is taken at once and added to the pot.
  - The hand stays at Showdown with the losers banner and New Hand available. The game isn't idle, so Pass the Buck and Select are unavailable.
  - Claims are blocked until New Hand.
- **Nobody In:** stay at Showdown with New Hand available. There's no claim window, the pot is unchanged and nobody owes anything.
- **New Hand in Guts** is allowed only in those two moments. It always starts a later hand of the same game.
- **Buy Chips:** blocked for anyone still in the game (including Out-for-the-hand players and losers waiting for New Hand). Open for players out of the game, and for everyone once it ends.
- **Profile audit:** every `profile ===` site carries a `CHANGED 13.3` or `AUDIT 13.3` decision. Betting, Discard, Deal to Player, Deal to All and Deal Community reject Guts.
- **State:** `waitingOnDealer`, `newHandAvailable`, `gutsCoveragePot`, `gutsLosers`; per player, `gutsNotCovered`, `gutsMatchOwed` (the match just paid) and `hasDeclared`.

## Decisions beyond the spec and the answers (please confirm or redirect)

1. **An In player who sits out, leaves or times out after the cards are shown still matches.** Before everyone has declared, they count as Out.
2. **Only players dealt into a game's first hand play its later hands.** A player who sits in mid-game waits for the next game.
3. **No claim when nobody declared In.** The claim window stays closed and New Hand is the way forward.
4. **The losers banner** lists the matches just collected, e.g. "Losers Match the Pot: Ann $13, Carl $13."

## For Mike

- **Guts Rules text** is a marked Dev draft, starting with "DRAFT (Dev) -- Mike to replace."

## Carried, unchanged

Deck exhaustion in general; automatic round opening; the stale gold seat-turn highlight; the 13.x screens not yet seen live; inactivity timeout vs auto-reconnect; the 11.4 revert toggle; the 12.1 28px nudge; the 12.4 client-only clamp on Max Discards / Small Bet / Big Bet; shuffle randomness; Restore Stacks clears a carried pot (pre-existing).
