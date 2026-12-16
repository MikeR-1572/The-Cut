'use strict';

const fs = require('fs');
const path = require('path');
const { assert, test, tableWithPlayers } = require('./helpers');
const { GAME_CHOICES } = require('../src/gameTable');

// ---------------------------------------------------------------
// v13.3: Passed wording and the Dealer blink (Part A), Mike's Rules text
// (Part B), Guts (Part C) -- the-cut-spec_v13-3.md Part D, with Guts as
// clarified by Mike on Dec 16 (coverage = carried pot + (N+1) x ante on
// the first hand; out-for-the-game players may buy chips, players still
// in may not; losers match the whole pot at claim approval; Carry is
// allowed; the ante can't be $0 in Guts / 7-27 / 15-35).
// ---------------------------------------------------------------

const GUTS = 'home-guts';

function payAntes(room) {
  for (const p of room.players) if (p.oweAnte > 0) room.postAnteBlind(p.id);
}

/** A table with the given chip stacks (p1 = Dealer). */
function tableWithStacks(stacks) {
  const names = stacks.map((_, i) => String.fromCharCode(65 + i));
  const room = tableWithPlayers(...names);
  stacks.forEach((chips, i) => room.buyChips(`p${i + 1}`, chips));
  return room;
}

/** Guts with these stacks, started and antes paid -> OpeningDeal (or CycleComplete if < 2 cover). */
function gutsStarted(stacks, options = {}) {
  const room = tableWithStacks(stacks);
  room.setGameChoice('p1', GUTS);
  for (const [k, v] of Object.entries(options)) assert.ok(room.setGameOption('p1', k, v).ok, k);
  assert.ok(room.startGame('p1').ok);
  payAntes(room);
  return room;
}

/** Deal, then everyone dealt in declares per decide(id) -> 'in' | 'out'. */
function dealAndDeclare(room, decide) {
  assert.strictEqual(room.handPhase, 'OpeningDeal');
  assert.ok(room.deal(9, 'p1').ok);
  assert.strictEqual(room.handPhase, 'Declare');
  for (const p of room.players) if (p.hand.length > 0) assert.ok(room.declare(p.id, decide(p.id)).ok);
}

/** Claim (proposer p2 unless given) and approve. */
function claimAndApprove(room, allocations, carry = 0, proposer = allocations[0].playerId) {
  const r = room.claimPot(proposer, allocations, carry);
  assert.ok(r.ok, r.error);
  assert.ok(room.resolveClaim(room.pendingClaim.approverId, true).ok);
}

// =============================== Part A ===============================

test('13.3 D.1: "Passed N of M" / "Passed N" and "N Passed Draws" replace "Skipped"', () => {
  const client = fs.readFileSync(path.join(__dirname, '..', 'public', 'client.js'), 'utf8');
  assert.ok(client.includes('`Passed ${player.consecutivePasses} of ${freezeAfter}`'));
  assert.ok(client.includes('`Passed ${player.consecutivePasses}`'));
  assert.ok(client.includes("2: '2 Passed Draws', 3: '3 Passed Draws', 4: '4 Passed Draws', 5: '5 Passed Draws', never: 'Never Freeze'"));
  assert.ok(!/['`"][^'`"\n]*Skipped/.test(client), 'no "Skipped" left in player-facing text (comments may mention the rename)');
});

const W = (room) => room.toRedactedState('p2').waitingOnDealer;

function startedGame(id, names = ['A', 'B', 'C'], options = {}) {
  const room = tableWithPlayers(...names);
  for (const p of room.players) room.buyChips(p.id, 1000);
  room.setGameChoice('p1', id);
  for (const [k, v] of Object.entries(options)) room.setGameOption('p1', k, v);
  room.startGame('p1');
  return room;
}

function checkAround(room) {
  let g = 0;
  while (room.bettingOpen && g++ < 40) room.check(room.currentTurnPlayerId);
}

test('13.3 D.2: waitingOnDealer -- between games, and claim approval only when the Dealer approves', () => {
  const room = tableWithPlayers('A', 'B', 'C');
  assert.strictEqual(W(room), true, 'PreGame: the Dealer must pick a game');
  const draw = startedGame('draw-5card');
  payAntes(draw);
  draw.deal(5, 'p1');
  draw.openBetting('p1');
  draw.placeBet(draw.currentTurnPlayerId, 5);
  while (draw.bettingOpen) draw.fold(draw.currentTurnPlayerId);
  const winner = draw.players.find((p) => !p.folded).id;
  assert.notStrictEqual(winner, 'p1');
  draw.claimPot(winner, [{ playerId: winner, amount: draw.pot }]);
  assert.strictEqual(draw.pendingClaim.approverId, 'p1');
  assert.strictEqual(W(draw), true, 'the Dealer is the approver');
  draw.resolveClaim('p1', true);
  assert.strictEqual(draw.handPhase, 'CycleComplete');
  assert.strictEqual(W(draw), true, 'CycleComplete: Same Game / Select');

  // The Dealer proposes (only the Dealer is In) -- another player approves: not waiting on the Dealer.
  const self = gutsStarted([100, 100, 100]);
  dealAndDeclare(self, (id) => (id === 'p1' ? 'in' : 'out'));
  assert.ok(self.claimPot('p1', [{ playerId: 'p1', amount: self.pot }]).ok);
  assert.notStrictEqual(self.pendingClaim.approverId, 'p1');
  assert.strictEqual(W(self), false, 'the Dealer proposed -- another player approves');
});

test('13.3 D.2: waitingOnDealer -- antes (even a stuck one) never wait on the Dealer', () => {
  const room = startedGame('draw-5card');
  assert.strictEqual(room.handPhase, 'RequestAntes');
  assert.strictEqual(W(room), false);
  const stuck = tableWithPlayers('A', 'B', 'C');
  room.buyChips; // (keep lint quiet)
  stuck.buyChips('p1', 100);
  stuck.buyChips('p2', 100);
  stuck.buyChips('p3', 1);
  stuck.setGameChoice('p1', 'draw-5card');
  stuck.setGameOption('p1', 'anteAmount', 5);
  stuck.startGame('p1');
  assert.ok(stuck.toRedactedState('p1').stuckAntePlayerIds.includes('p3'), 'p3 is stuck');
  assert.strictEqual(W(stuck), false, 'a stuck ante waits on the player, not the Dealer');
});

test('13.3 D.2: waitingOnDealer -- Draw', () => {
  const r = startedGame('draw-5card');
  payAntes(r);
  assert.strictEqual(r.handPhase, 'OpeningDeal');
  assert.strictEqual(W(r), true);
  r.deal(5, 'p1');
  assert.strictEqual(W(r), true, 'FirstBetting, betting not open');
  r.openBetting('p1');
  assert.strictEqual(W(r), false, 'betting open');
  checkAround(r);
  assert.strictEqual(r.handPhase, 'DiscardPhase');
  assert.strictEqual(W(r), false, 'players discard');
  for (const p of r.players) r.standPat(p.id);
  assert.strictEqual(r.handPhase, 'DrawPhase');
  assert.strictEqual(W(r), true, 'Dealer deals replacements');
  r.dealToPlayer('p1', null);
  r.dealToAllPlayers('p1');
  if (r.handPhase === 'SecondBetting') {
    assert.strictEqual(W(r), true);
    r.openBetting('p1');
    checkAround(r);
  }
  assert.strictEqual(r.handPhase, 'Showdown');
  assert.strictEqual(W(r), false, 'claiming at Showdown');
});

test('13.3 D.2: waitingOnDealer -- Draw Jacks or Better no-opener (New Hand the only way forward)', () => {
  const r = startedGame('draw-5card-jacks');
  payAntes(r);
  r.deal(5, 'p1');
  r.openBetting('p1');
  checkAround(r);
  assert.strictEqual(r.handPhase, 'FirstBetting');
  assert.ok(r.toRedactedState('p1').bettingRoundsThisHand >= 1);
  assert.strictEqual(W(r), true);
});

test("13.3 D.2: waitingOnDealer -- Hold'em", () => {
  const r = startedGame('holdem-texas');
  payAntes(r);
  assert.strictEqual(r.handPhase, 'PreFlop');
  assert.strictEqual(W(r), true);
  r.deal(2, 'p1');
  assert.strictEqual(W(r), true, 'PreFlopBetting, not open');
  r.openBetting('p1');
  assert.strictEqual(W(r), false);
  let g = 0;
  while (r.bettingOpen && g++ < 20) {
    const id = r.currentTurnPlayerId;
    const me = r.getPlayer(id);
    if (r.currentBetToCall > me.currentBet) r.call(id);
    else r.check(id);
  }
  assert.strictEqual(r.handPhase, 'Flop');
  assert.strictEqual(W(r), true, 'Dealer deals the Flop');
});

test('13.3 D.2: waitingOnDealer -- Stud (street deal; betting not open, including Select Opening Bettor)', () => {
  const r = startedGame('stud-7card');
  payAntes(r);
  assert.strictEqual(r.handPhase, 'StreetA');
  assert.strictEqual(W(r), true);
  r.deal(3, 'p1');
  assert.strictEqual(r.handPhase, 'StreetABetting');
  assert.strictEqual(W(r), true);
  r.setOpeningBettor('p1', 'p2');
  r.openBetting('p1');
  assert.strictEqual(W(r), false);
});

test('13.3 D.2: waitingOnDealer -- 7-27 (deal; betting not open; drawing round not open; never the reveal, rail or declare)', () => {
  const r = startedGame('home-7-27');
  payAntes(r);
  assert.strictEqual(W(r), true, 'OpeningDeal');
  r.deal(2, 'p1');
  assert.strictEqual(r.handPhase, 'InitialReveal');
  assert.strictEqual(W(r), false);
  for (const p of r.players) r.revealComplete(p.id, [p.hand[0].id]);
  assert.strictEqual(W(r), true, 'InitialBetting, not open');
  r.openBetting('p1');
  checkAround(r);
  assert.strictEqual(r.handPhase, 'DrawRound');
  assert.strictEqual(W(r), true, 'drawing round not open');
  r.openDrawingRound('p1');
  assert.strictEqual(W(r), false, 'a player holds the Drawing Rail');
  while (r.drawRoundOpen) r.passDraw(r.drawTurnPlayerId);
  assert.strictEqual(r.handPhase, 'Declare');
  assert.strictEqual(W(r), false);
});

test('13.3 D.2: waitingOnDealer -- No Peek (deal; RevealBetting not open; never a Reveal turn)', () => {
  const r = startedGame('stud-7card-no-peek');
  payAntes(r);
  assert.strictEqual(W(r), true);
  r.deal(7, 'p1');
  assert.strictEqual(r.handPhase, 'Reveal');
  assert.strictEqual(W(r), false);
  r.revealNext('p2');
  assert.strictEqual(r.handPhase, 'RevealBetting');
  assert.strictEqual(W(r), true);
  r.openBetting('p1');
  assert.strictEqual(W(r), false);
});

test('13.3 D.2: waitingOnDealer -- Pick-a-Card only between games (never picks or the $0 wait)', () => {
  const r = startedGame('home-pick-a-card', ['A', 'B'], { reveal: 'at-showdown' });
  assert.strictEqual(r.handPhase, 'PickDraw');
  assert.strictEqual(W(r), false);
  while (r.handPhase === 'PickDraw') r.pickCard(r.pickTurnPlayerId, 1);
  assert.strictEqual(r.handPhase, 'Showdown');
  assert.strictEqual(W(r), false, 'the $0 Showdown wait is on the players');
});

// =============================== Part B ===============================

test("13.3 D.3: Mike's Rules text for No Peek, 7-27 and 15-35 is exact", () => {
  const expected = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rules-text-13-3.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(expected).sort(), ['home-15-35', 'home-7-27', 'stud-7card-no-peek']);
  for (const [id, text] of Object.entries(expected)) {
    assert.strictEqual(GAME_CHOICES.find((g) => g.id === id).rules, text, id);
  }
  assert.ok(expected['stud-7card-no-peek'].startsWith('Stud\n7-Card Stud (Variant)\n\n* Each player is dealt 7 cards face down'));
  assert.ok(expected['home-7-27'].includes('J-K  = .5 pt\nAce  = 1pt or 11pts*'), 'spacing kept');
  assert.ok(expected['home-15-35'].endsWith('(e.g. A-A-5-8 = both 15 and 35)'));
});

// =============================== Part C: Guts ===============================

test('13.3 D.4: catalog -- Home Game Favorites, third; defaults; Number of Cards 2 or 3 only; ante at least $1', () => {
  const home = GAME_CHOICES.filter((g) => g.menuGroup === 'home-favorites').map((g) => g.id);
  assert.deepStrictEqual(home, ['home-7-27', 'home-15-35', GUTS, 'home-pick-a-card']);
  const g = GAME_CHOICES.find((x) => x.id === GUTS);
  assert.strictEqual(g.profile, 'guts');
  assert.strictEqual(g.reAnteable, true);
  assert.strictEqual(g.description, 'Guts - Are you In or Out? Losers match the pot');
  assert.deepStrictEqual(g.dealerOptions, { anteAmount: 1, cardsPerPlayer: 2, audible: '' });
  const room = tableWithPlayers('A', 'B');
  room.setGameChoice('p1', GUTS);
  for (const bad of [1, 4, 'x']) assert.strictEqual(room.setGameOption('p1', 'cardsPerPlayer', bad).ok, false);
  assert.ok(room.setGameOption('p1', 'cardsPerPlayer', '3').ok);
  assert.strictEqual(room.gameOptions.cardsPerPlayer, 3);
  assert.strictEqual(room.setGameOption('p1', 'anteAmount', 0).ok, false, 'no $0 ante in Guts');
  room.setGameChoice('p1', 'home-15-35');
  assert.strictEqual(room.setGameOption('p1', 'anteAmount', 0).ok, false, 'no $0 ante in 15-35');
  room.setGameChoice('p1', 'stud-7card-no-peek');
  assert.ok(room.setGameOption('p1', 'anteAmount', 0).ok, 'No Peek keeps allowing $0');
  room.setGameChoice('p1', 'home-pick-a-card');
  assert.ok(room.setGameOption('p1', 'anteAmount', 0).ok, 'Pick-a-Card keeps allowing $0');
});

test('13.3 D.5: first hand, everyone covers -- each pays the Initial Ante; pot = N x ante (plus any carry)', () => {
  const room = gutsStarted([100, 100, 100], { anteAmount: 2 });
  assert.strictEqual(room.handPhase, 'OpeningDeal');
  assert.strictEqual(room.pot, 6);
  for (const p of room.players) assert.strictEqual(p.chips, 98);
  assert.strictEqual(room.toRedactedState('p1').gutsCoveragePot, 6);
  room.deal(2, 'p1');
  for (const p of room.players) assert.strictEqual(p.hand.length, 2, 'Number of Cards = 2');

  const carry = tableWithStacks([100, 100, 100]);
  carry.pot = 10;
  carry.setGameChoice('p1', GUTS);
  carry.startGame('p1');
  payAntes(carry);
  assert.strictEqual(carry.pot, 13);
});

test("13.3 D.6: first-hand coverage (Mike's formula) -- each needs carried pot + (N+1) x ante; short players pay nothing", () => {
  // 4 players with at least the $1 ante: each needs $5. p4 has $4 -> out.
  const room = gutsStarted([100, 100, 100, 4]);
  const p4 = room.getPlayer('p4');
  assert.strictEqual(p4.gutsNotCovered, true);
  assert.strictEqual(p4.chips, 4, 'pays nothing');
  assert.strictEqual(room.pot, 3, 'the pot holds the three qualifiers’ antes');
  room.deal(2, 'p1');
  assert.strictEqual(p4.hand.length, 0, 'not dealt in');
  assert.strictEqual(room.toRedactedState('p2').players.find((p) => p.id === 'p4').gutsNotCovered, true, "seat shows Can't Cover");

  // A player with less than the ante isn't counted in N: ante $5, p3 has $3 -> N = 2, each needs $15.
  const small = gutsStarted([15, 15, 3], { anteAmount: 5 });
  assert.strictEqual(small.handPhase, 'OpeningDeal', 'p1 and p2 qualify at exactly $15');
  assert.strictEqual(small.getPlayer('p3').gutsNotCovered, true);
  assert.strictEqual(small.pot, 10);

  // With the carried pot added: $10 carried, 4 players, $1 ante -> each needs $15.
  const carry = tableWithStacks([15, 15, 14, 100]);
  carry.pot = 10;
  carry.setGameChoice('p1', GUTS);
  carry.startGame('p1');
  payAntes(carry);
  assert.deepStrictEqual(carry.players.map((p) => p.gutsNotCovered), [false, false, true, false]);
});

test('13.3 D.7: first hand, large carried pot -- fewer than 2 can cover: CycleComplete at once, pot untouched, announcement', () => {
  const room = tableWithStacks([30, 20, 20]);
  room.pot = 25; // each needs 25 + 4 = $29: only p1
  room.setGameChoice('p1', GUTS);
  assert.ok(room.startGame('p1').ok);
  assert.strictEqual(room.handPhase, 'CycleComplete');
  assert.strictEqual(room.pot, 25);
  for (const p of room.players) assert.strictEqual(p.oweAnte, 0);
  assert.strictEqual(room.getPlayer('p1').chips, 30, 'nobody paid');
  const notes = room.drainAnnouncements().map((a) => a.text || a);
  assert.ok(notes.some((t) => String(t).includes('Not enough players can cover the $25 pot — the game is over, and the pot carries to the next game.')));
});

test('13.3 D.8: declaration hidden until all declare; Out players fold; no Fold button in Guts', () => {
  const room = gutsStarted([100, 100, 100]);
  room.deal(2, 'p1');
  assert.ok(room.declare('p2', 'in').ok);
  assert.strictEqual(room.declare('p2', 'out').ok, false, 'final');
  assert.strictEqual(room.declare('p3', 'a').ok, false, 'In or Out only');
  const view = room.toRedactedState('p3').players.find((p) => p.id === 'p2');
  assert.strictEqual(view.declaration, null, 'choice hidden');
  assert.strictEqual(view.hasDeclared, true, '"Declared ✓"');
  assert.strictEqual(room.fold('p3').ok, false, 'fold by declaring Out');
  room.declare('p3', 'out');
  room.declare('p1', 'in');
  assert.strictEqual(room.handPhase, 'Showdown');
  assert.strictEqual(room.getPlayer('p3').folded, true);
  assert.strictEqual(room.getPlayer('p3').hand.length, 2, 'cards stay face down on the table');
  assert.ok(room.getPlayer('p3').hand.every((c) => !c.faceUp));
});

test('13.3 D.8: sit-out or grace expiry during Declare counts as Out (also after declaring In)', () => {
  const room = gutsStarted([100, 100, 100, 100]);
  room.deal(2, 'p1');
  room.declare('p1', 'in');
  room.declare('p2', 'in');
  room.declare('p3', 'in');
  room.sitOut('p3', 'foldAndSitOut'); // declared In, then left before everyone declared
  room.markDisconnected('p4');
  room.expireDisconnectGrace('p4');
  assert.strictEqual(room.handPhase, 'Showdown');
  assert.strictEqual(room.getPlayer('p3').declaration, 'out', 'counts as Out -- not a loser');
  claimAndApprove(room, [{ playerId: 'p2', amount: room.pot }]);
  assert.deepStrictEqual(room.gutsLosers.map((l) => l.playerId), ['p1'], 'only p1 matches');
});

test('13.3 D.9: nobody In -- New Hand; pot unchanged, nobody owes, Out players are dealt again', () => {
  const room = gutsStarted([100, 100, 100]);
  dealAndDeclare(room, () => 'out');
  assert.strictEqual(room.handPhase, 'Showdown');
  const s = room.toRedactedState('p1');
  assert.strictEqual(s.newHandAvailable, true);
  assert.strictEqual(s.claimWindowOpen, false);
  assert.strictEqual(s.waitingOnDealer, true);
  assert.ok(room.newHand('p1').ok);
  assert.strictEqual(room.pot, 3, 'pot unchanged');
  assert.strictEqual(room.handPhase, 'OpeningDeal', 'nobody owes anything');
  for (const p of room.players) assert.strictEqual(p.folded, false, 'Out lasts one hand');
  room.deal(2, 'p1');
  for (const p of room.players) assert.strictEqual(p.hand.length, 2);
});

test('13.3 D.10: one In -- claims the whole pot -> CycleComplete', () => {
  const room = gutsStarted([100, 100, 100]);
  dealAndDeclare(room, (id) => (id === 'p2' ? 'in' : 'out'));
  assert.ok(room.toRedactedState('p2').claimWindowOpen);
  claimAndApprove(room, [{ playerId: 'p2', amount: 3 }]);
  assert.strictEqual(room.handPhase, 'CycleComplete');
  assert.strictEqual(room.getPlayer('p2').chips, 102);
  assert.deepStrictEqual(room.gutsLosers, []);
});

test('13.3 D.11: two or more In, one winner -- losers match the whole pot at once; New Hand; next pot = losers x match', () => {
  const room = gutsStarted([100, 100, 100, 100], { anteAmount: 3 });
  assert.strictEqual(room.pot, 12);
  dealAndDeclare(room, (id) => (id === 'p4' ? 'out' : 'in'));
  claimAndApprove(room, [{ playerId: 'p2', amount: 12 }]);
  assert.strictEqual(room.handPhase, 'Showdown', 'the game goes on');
  assert.strictEqual(room.idle, false);
  assert.deepStrictEqual(
    room.gutsLosers.map((l) => [l.playerId, l.match]),
    [
      ['p1', 12],
      ['p3', 12],
    ]
  );
  assert.strictEqual(room.getPlayer('p1').chips, 97 - 12, 'match taken from the loser at once');
  assert.strictEqual(room.pot, 24, 'next pot = 2 losers x $12');
  const s = room.toRedactedState('p4');
  assert.strictEqual(s.newHandAvailable, true);
  assert.strictEqual(s.claimWindowOpen, false, 'the pot is the next hand’s');
  assert.strictEqual(s.players.find((p) => p.id === 'p3').gutsMatchOwed, 12);
  assert.strictEqual(room.claimPot('p2', [{ playerId: 'p2', amount: 24 }]).ok, false);
  assert.strictEqual(room.passTheBuck('p1').ok, false, 'Pass the Buck not available mid-game');
  assert.strictEqual(room.setGameChoice('p1', 'draw-5card').ok, false, 'no Select mid-game');
  assert.ok(room.newHand('p1').ok);
  assert.strictEqual(room.handPhase, 'OpeningDeal', 'matches already collected -- nobody owes');
  assert.strictEqual(room.pot, 24);
  assert.strictEqual(room.toRedactedState('p1').gutsCoveragePot, 24);
});

test('13.3 D.12: a split among ALL In players ends the game; a split among some makes the others losers', () => {
  const all = gutsStarted([100, 100, 100]);
  dealAndDeclare(all, (id) => (id === 'p3' ? 'out' : 'in'));
  claimAndApprove(all, [
    { playerId: 'p1', amount: 1 },
    { playerId: 'p2', amount: 2 },
  ]);
  assert.strictEqual(all.handPhase, 'CycleComplete');

  const some = gutsStarted([100, 100, 100, 100]);
  dealAndDeclare(some, () => 'in');
  claimAndApprove(some, [
    { playerId: 'p1', amount: 2 },
    { playerId: 'p2', amount: 2 },
  ]);
  assert.strictEqual(some.handPhase, 'Showdown');
  assert.deepStrictEqual(some.gutsLosers.map((l) => [l.playerId, l.match]), [
    ['p3', 4],
    ['p4', 4],
  ]);
});

test("13.3 D.13: a later hand -- a player who can't cover the new pot is out for the rest of the game; fewer than 2 -> game over, pot carried", () => {
  // p3 can cover the first pot ($3) but not 2 x $3 later.
  const room = gutsStarted([100, 100, 8]);
  dealAndDeclare(room, () => 'in');
  claimAndApprove(room, [{ playerId: 'p1', amount: 3 }]);
  assert.strictEqual(room.pot, 6, 'p2 and p3 matched $3 each');
  assert.strictEqual(room.getPlayer('p3').chips, 4);
  room.newHand('p1');
  assert.strictEqual(room.getPlayer('p3').gutsNotCovered, true, '$4 < $6: Can’t Cover');
  assert.strictEqual(room.handPhase, 'OpeningDeal', 'p1 and p2 still cover');
  room.deal(2, 'p1');
  assert.strictEqual(room.getPlayer('p3').hand.length, 0);
  room.declare('p1', 'out');
  room.declare('p2', 'out');
  room.newHand('p1');
  assert.strictEqual(room.getPlayer('p3').gutsNotCovered, true, 'stays out for the whole game');

  // Fewer than 2 cover after the matches -> game over, pot carried.
  const short = gutsStarted([100, 8, 8]);
  dealAndDeclare(short, () => 'in');
  claimAndApprove(short, [{ playerId: 'p1', amount: 3 }]);
  assert.strictEqual(short.pot, 6);
  short.newHand('p1');
  assert.strictEqual(short.handPhase, 'CycleComplete');
  assert.strictEqual(short.pot, 6, 'carries to the next game');
});

test('13.3 D.14 (Mike): Carry is allowed -- the match is still the whole pot; next pot = carry + matches; no losers -> carry to next game', () => {
  const room = gutsStarted([100, 100, 100, 100, 100], { anteAmount: 3 });
  assert.strictEqual(room.pot, 15);
  dealAndDeclare(room, () => 'in');
  claimAndApprove(
    room,
    [
      { playerId: 'p1', amount: 7 },
      { playerId: 'p2', amount: 7 },
    ],
    1
  );
  assert.deepStrictEqual(room.gutsLosers.map((l) => l.match), [15, 15, 15], 'still the whole $15 pot');
  assert.strictEqual(room.pot, 1 + 3 * 15);

  const noLosers = gutsStarted([100, 100, 100]);
  dealAndDeclare(noLosers, (id) => (id === 'p3' ? 'out' : 'in'));
  claimAndApprove(
    noLosers,
    [
      { playerId: 'p1', amount: 1 },
      { playerId: 'p2', amount: 1 },
    ],
    1
  );
  assert.strictEqual(noLosers.handPhase, 'CycleComplete');
  assert.strictEqual(noLosers.pot, 1, 'carries to the next game');
});

test('13.3 D.15 (Mike): players still in a game of Guts cannot buy chips; players out of it can; everyone can once it ends', () => {
  const room = gutsStarted([100, 100, 100, 4]);
  assert.strictEqual(room.buyChips('p1', 50).ok, false, 'still in the game (OpeningDeal)');
  assert.strictEqual(room.toRedactedState('p1').players.find((p) => p.id === 'p1').canBuyChips, false);
  assert.ok(room.buyChips('p4', 50).ok, 'Can’t Cover: out of the game, may buy');
  assert.strictEqual(room.getPlayer('p4').gutsNotCovered, true, 'buying doesn’t bring them back this game');
  dealAndDeclare(room, (id) => (id === 'p3' ? 'out' : 'in'));
  assert.strictEqual(room.buyChips('p3', 10).ok, false, 'declared Out this hand -- still in the game');
  claimAndApprove(room, [{ playerId: 'p2', amount: room.pot }]);
  assert.strictEqual(room.buyChips('p1', 10).ok, false, 'a loser waiting for New Hand is still in the game');

  // Mid-ante: qualification is fixed when the request goes out.
  const ante = tableWithStacks([100, 100, 3]);
  ante.setGameChoice('p1', GUTS);
  ante.startGame('p1');
  assert.strictEqual(ante.getPlayer('p3').gutsNotCovered, true);
  assert.ok(ante.buyChips('p3', 100).ok);
  payAntes(ante);
  ante.deal(2, 'p1');
  assert.strictEqual(ante.getPlayer('p3').hand.length, 0, 'qualifies from the next game, not this one');

  const done = gutsStarted([100, 100]);
  dealAndDeclare(done, (id) => (id === 'p1' ? 'in' : 'out'));
  claimAndApprove(done, [{ playerId: 'p1', amount: done.pot }]);
  assert.strictEqual(done.handPhase, 'CycleComplete');
  assert.ok(done.buyChips('p2', 10).ok, 'game over: buying is open again');
});

test('13.3 D.16: Restore Stacks across a multi-hand game of Guts returns everyone to the start of that game', () => {
  const room = gutsStarted([100, 100, 100]);
  dealAndDeclare(room, () => 'in');
  claimAndApprove(room, [{ playerId: 'p1', amount: 3 }]);
  room.newHand('p1');
  dealAndDeclare(room, () => 'in');
  assert.notDeepStrictEqual(room.players.map((p) => p.chips), [100, 100, 100]);
  assert.ok(room.restorePlayerStacks('p1').ok);
  assert.deepStrictEqual(room.players.map((p) => p.chips), [100, 100, 100]);
  assert.strictEqual(room.pot, 0);
});

test('13.3 C.6: a loser who sits out or leaves after the cards are shown still pays the match', () => {
  const room = gutsStarted([100, 100, 100]);
  dealAndDeclare(room, () => 'in');
  room.sitOut('p3', 'foldAndSitOut');
  claimAndApprove(room, [{ playerId: 'p2', amount: 3 }]);
  assert.deepStrictEqual(room.gutsLosers.map((l) => l.playerId).sort(), ['p1', 'p3']);
  assert.strictEqual(room.getPlayer('p3').chips, 99 - 3);
});

test('13.3 C.7: Guts rejects betting and the Discard / Deal to Player / Deal to All / Deal Community primitives', () => {
  const room = gutsStarted([100, 100]);
  assert.strictEqual(room.openBetting('p1').ok, false);
  room.deal(2, 'p1');
  const card = room.getPlayer('p2').hand[0];
  assert.strictEqual(room.discard('p2', [card.id]).ok, false);
  assert.strictEqual(room.dealToPlayer('p1', 'p2').ok, false);
  assert.strictEqual(room.dealToAllPlayers('p1').ok, false);
  assert.strictEqual(room.dealCommunity('p1', 1).ok, false);
  assert.strictEqual(room.newHand('p1').ok, false, 'New Hand only in its two moments');
});

test('13.3 D.2: waitingOnDealer -- Guts (deal; Showdown with New Hand; never the declaration)', () => {
  const room = gutsStarted([100, 100, 100]);
  assert.strictEqual(W(room), true, 'OpeningDeal');
  room.deal(2, 'p1');
  assert.strictEqual(W(room), false, 'Declare');
  for (const p of room.players) room.declare(p.id, 'in');
  assert.strictEqual(W(room), false, 'claiming at Showdown');
  claimAndApprove(room, [{ playerId: 'p2', amount: 3 }]);
  assert.strictEqual(W(room), true, 'losers matched -- New Hand is the way forward');
});
