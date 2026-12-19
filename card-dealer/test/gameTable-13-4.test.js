'use strict';

const fs = require('fs');
const path = require('path');
const { assert, test, tableWithPlayers } = require('./helpers');
const { GAME_CHOICES } = require('../src/gameTable');

// ---------------------------------------------------------------
// v13.4: Guts "Out" badge (Part A), Mike's Rules text for Pick-a-Card
// and Guts (Part B), two missing Guts tests (Part C).
// the-cut-spec_v13-4.md Part D.
// ---------------------------------------------------------------

function payAntes(room) {
  for (const p of room.players) if (p.oweAnte > 0) room.postAnteBlind(p.id);
}

function gutsWithStacks(stacks) {
  const room = tableWithPlayers(...stacks.map((_, i) => String.fromCharCode(65 + i)));
  stacks.forEach((chips, i) => room.buyChips(`p${i + 1}`, chips));
  room.setGameChoice('p1', 'home-guts');
  assert.ok(room.startGame('p1').ok);
  payAntes(room);
  return room;
}

function dealAndDeclare(room, decide) {
  assert.strictEqual(room.handPhase, 'OpeningDeal');
  assert.ok(room.deal(2, 'p1').ok);
  for (const p of room.players) if (p.hand.length > 0) assert.ok(room.declare(p.id, decide(p.id)).ok);
  assert.strictEqual(room.handPhase, 'Showdown');
}

function claimWholePot(room, winnerId) {
  assert.ok(room.claimPot(winnerId, [{ playerId: winnerId, amount: room.pot }]).ok);
  assert.ok(room.resolveClaim(room.pendingClaim.approverId, true).ok);
}

test('13.4 D.1: the Guts seat badge says "Out" (with its own title); other games still say "Folded"', () => {
  const client = fs.readFileSync(path.join(__dirname, '..', 'public', 'client.js'), 'utf8');
  assert.ok(client.includes("const isGuts = gameTable.profile === 'guts'; // CHANGED 13.4"));
  assert.ok(client.includes("foldedBadge.textContent = isGuts ? 'Out' : 'Folded';"));
  assert.ok(client.includes("foldedBadge.title = isGuts ? `${player.name} is out this hand` : `${player.name} has folded this round`;"));
  assert.ok(client.includes("foldedBadge.className = 'seat-folded-badge';"), 'same class, same look');
});

test("13.4 D.2: Mike's Rules text for Pick-a-Card and Guts is exact", () => {
  const expected = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rules-text-13-4.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(expected).sort(), ['home-guts', 'home-pick-a-card']);
  for (const [id, text] of Object.entries(expected)) {
    assert.strictEqual(GAME_CHOICES.find((g) => g.id === id).rules, text, id);
  }
  assert.ok(expected['home-guts'].includes('must match the pot for the next round. \n\nDetails'), 'trailing space kept');
  for (const g of GAME_CHOICES) assert.ok(!g.rules.includes('DRAFT (Dev)'), `${g.id} still has a Dev draft`);
});

test('13.4 C.1: later-hand coverage -- a player who went Out and cannot cover the bigger pot is not dealt the next hand', () => {
  const room = gutsWithStacks([50, 50, 50, 6]);
  for (const p of room.players) assert.strictEqual(p.gutsNotCovered, false, 'all 4 qualify ($5 each)');
  dealAndDeclare(room, (id) => (id === 'p4' ? 'out' : 'in'));
  claimWholePot(room, 'p1');
  assert.strictEqual(room.pot, 8, 'p2 and p3 matched $4 each');
  assert.strictEqual(room.getPlayer('p4').chips, 5);
  assert.ok(room.newHand('p1').ok);
  assert.strictEqual(room.getPlayer('p4').gutsNotCovered, true, '$5 < $8');
  assert.ok(room.deal(2, 'p1').ok);
  assert.strictEqual(room.getPlayer('p4').hand.length, 0, 'p4 not dealt');
  for (const id of ['p1', 'p2', 'p3']) assert.strictEqual(room.getPlayer(id).hand.length, 2, `${id} dealt`);
});

test('13.4 C.2: a late joiner is not dealt into a game of Guts in progress', () => {
  const room = gutsWithStacks([50, 50, 50]);
  dealAndDeclare(room, () => 'in');
  claimWholePot(room, 'p1');
  room.addPlayer('p4', 'D');
  assert.ok(room.buyChips('p4', 100).ok, 'allowed: not in this game');
  assert.ok(room.newHand('p1').ok);
  assert.ok(room.deal(2, 'p1').ok);
  assert.strictEqual(room.getPlayer('p4').hand.length, 0, 'the late joiner waits for the next game');
  for (const id of ['p1', 'p2', 'p3']) assert.strictEqual(room.getPlayer(id).hand.length, 2);
});
