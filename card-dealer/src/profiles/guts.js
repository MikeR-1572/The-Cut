'use strict';

/**
 * NEW 13.3 (the-cut-spec_v13-3.md Part C): Guts.
 *
 * Phase graph (one hand):
 *   RequestAntes -> OpeningDeal -> Declare -> Showdown
 * A game of Guts is one or more hands: after a claim with losers (or with
 * nobody In), the hand waits at Showdown and the Dealer's New Hand starts
 * the next hand of the same game (usesReAnteableLoop). There is no
 * betting at all, so bettingRoundClosedTransitions is empty. Declare ->
 * Showdown is driven by gameTable._maybeAdvanceFromDeclare().
 */
module.exports = {
  id: 'guts',
  firstPhaseAfterAntes: 'OpeningDeal',
  bettingRoundClosedTransitions: {},
  capabilities: {
    phaseGated: true,
    usesReAnteableLoop: true,
    usesManualOpeningBettor: false,
    usesBringIn: false,
  },
};
