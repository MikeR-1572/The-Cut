# The Cut: Build Notes v13.4

Built from `the-cut-spec_v13-4.md`, `the-cut-versioning_v13-4.md` and `rules-text-13-4.json`. Base: build 13.3 (approved, no buildfix). There were no questions before building.

## What changed

| Part | Change | Files |
|---|---|---|
| 0 | Version is now 13.4.0 in `package.json` and in both places in `package-lock.json`. The version test was renamed to "13.4 Part 0". | package.json, package-lock.json, test/gameTable-13-1.test.js |
| A | In Guts, the seat badge says **Out** (title "<name> is out this hand"). Every other game still says **Folded**. The class is still `seat-folded-badge`, so the look is unchanged. The code is the spec's snippet, word for word. | public/client.js |
| B | The `home-pick-a-card` and `home-guts` `rules` fields are copied from the fixture word for word. The trailing space after the Guts Summary paragraph is kept. The fixture is now also at `test/fixtures/rules-text-13-4.json`. No other catalog fields or records changed: the diff is exactly 2 lines. | public/game-choices.json, test/fixtures/rules-text-13-4.json |
| C | Two Guts tests that were missing (C.1 and C.2, below). | test/gameTable-13-4.test.js |
| D | Test checks for the badge text and for the rules text matching the fixture. | test/gameTable-13-4.test.js, test/run-all.js |

There are **no server changes**: `src/` and `server.js` are identical to 13.3.

## New tests (4)

- **D.1:** The client source has the Guts `'Out'` / `'Folded'` badge text, both titles, and the same class.
- **D.2:** Both Rules strings equal the fixture exactly. The trailing space is checked on its own. No catalog entry still has a "DRAFT (Dev)" placeholder.
- **C.1:** Stacks 50/50/50/6, ante $1. p1–p3 go In and p4 goes Out. p1 claims, and p2 and p3 match, so the pot is $8 and p4 has $5. After New Hand, p4 is `gutsNotCovered` and gets no cards; p1–p3 get 2 each.
- **C.2:** 3 × $50, all go In, and p1 claims. A 4th player joins and buys $100, which is allowed. After New Hand, the late joiner gets no cards.

## Checks

- **Tests:** 544 of 544 pass (540 + 4 new).
- **Stress runs:** 20 of 20 full-suite runs were clean.
- **`live_test_11_4.js`:** exits with 0.
- **Rule-breaking checks:** 6 out of 6 caught. Each rule was broken on a copy of the code:
  - Removing the later-hand chips ≥ pot check broke C.1 (plus one 13.3 test).
  - Removing the `_gutsInGame` check broke C.2.
  - Setting the badge text back to 'Folded' broke D.1.
  - Dropping the Guts trailing space broke D.2.
  - Editing the Pick-a-Card text broke D.2.
  - Setting the lock-file version back to 13.3.0 broke Part 0.

## Not verified live

I did not run a browser, per Mike's instruction not to run scripts. So the "Out" badge on a seat and the new Rules text in the Rules dialog are checked only through the source and the data, not by looking at them on screen. The screens from 13.1–13.3 also remain unverified live.
