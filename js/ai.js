/*
 * Shashn — Digital Edition
 * ai.js  ·  A simple-but-sensible bot brain for the simulator.
 *
 * The bot plays one full turn at a time via S.AI.takeTurn(state).
 * Strategy in priority order:
 *   1. If a conspiracy is clearly worth it, play it.
 *   2. If it can afford a well-aligned voter bloc, win it.
 *   3. Otherwise take an ideology stand that improves its best target.
 *   4. Fall back to ending the turn.
 */
window.SHASN = window.SHASN || {};

(function (S) {
  'use strict';

  S.AI = {};

  /* Score every market bloc for this player: alignment minus cost. */
  function rankMarket(state, p) {
    return state.market.map(function (bloc) {
      var cost = S.influenceCost(p, bloc, state.swing);
      var afford = S.totalResources(p) >= cost;
      // Value a bloc by its votes, discounted by how expensive it is.
      var value = bloc.votes * 6 - cost + S.alignment(p, bloc, state.swing);
      return { bloc: bloc, cost: cost, afford: afford, value: value };
    }).sort(function (a, b) { return b.value - a.value; });
  }

  /* Pick the ideology card that best improves alignment with a target bloc. */
  function bestStand(state, p, targetBloc) {
    var best = null, bestGain = -Infinity;
    p.ideologyHand.forEach(function (card) {
      // Simulate alignment change.
      var before = targetBloc ? S.alignment(p, targetBloc, state.swing) : 0;
      var sim = { ideology: {} };
      S.AXES.forEach(function (ax) { sim.ideology[ax.key] = p.ideology[ax.key] + card.vec[ax.key]; });
      var after = targetBloc ? S.alignment(sim, targetBloc, state.swing) : 0;
      var gain = (after - before) + 1; // +1 so resource reward alone is still slightly positive
      if (gain > bestGain) { bestGain = gain; best = card; }
    });
    return best;
  }

  /* Decide whether/how to fire a conspiracy. Returns a play or null. */
  function chooseConspiracy(state, p) {
    if (!p.conspiracyHand.length) return null;
    var leader = S.standings(state)[0];
    var rivals = state.players.filter(function (o) { return o.id !== p.id; });
    var topRival = rivals.sort(function (a, b) { return b.votes - a.votes; })[0];

    for (var i = 0; i < p.conspiracyHand.length; i++) {
      var c = p.conspiracyHand[i];
      switch (c.target) {
        case 'self':
          // Self-buffs are always fine to cash in.
          return { cardId: c.id };
        case 'market': {
          if (c.effect === 'grab_market') {
            var ranked = rankMarket(state, p);
            if (ranked.length) return { cardId: c.id, opts: { blocId: ranked[0].bloc.id } };
          } else {
            return { cardId: c.id }; // discount_next — cheap value
          }
          break;
        }
        case 'opponent': {
          // Only attack when someone is genuinely ahead of us.
          if (topRival && topRival.votes >= p.votes && topRival.votes > 0) {
            // Voter-stealing effects need the target to hold blocs.
            if ((c.effect === 'lose_voter' || c.effect === 'steal_voter') && !topRival.voters.length) break;
            return { cardId: c.id, targetId: topRival.id };
          }
          break;
        }
      }
    }
    return null;
  }

  /* Play a single action; returns false when the turn should end. */
  function step(state, p) {
    // 1. Conspiracy?
    var con = chooseConspiracy(state, p);
    if (con) {
      var r = S.actionConspiracy(state, con.cardId, con.targetId, con.opts);
      if (r.ok) return true;
    }

    // 2. Buy the best affordable bloc.
    var ranked = rankMarket(state, p);
    var affordable = ranked.filter(function (x) { return x.afford && x.value > 0; });
    if (affordable.length) {
      var pick = affordable[0];
      var r2 = S.actionInfluence(state, pick.bloc.id, null);
      if (r2.ok) return true;
    }

    // 3. Take a stand to improve toward the best target (if cards remain).
    if (p.ideologyHand.length) {
      var target = ranked.length ? ranked[0].bloc : null;
      var card = bestStand(state, p, target);
      if (card) {
        var r3 = S.actionTakeStand(state, card.id);
        if (r3.ok) return true;
      }
    }

    // 4. Desperation: out of cards & no "good" bloc, but able to afford one —
    //    grab the cheapest to keep the campaign (and the game) moving.
    if (!p.ideologyHand.length) {
      var cheapest = ranked.filter(function (x) { return x.afford; })
        .sort(function (a, b) { return a.cost - b.cost; })[0];
      if (cheapest) {
        var r4 = S.actionInfluence(state, cheapest.bloc.id, null);
        if (r4.ok) return true;
      }
    }

    return false; // nothing useful to do
  }

  /* Play out the current player's whole turn. */
  S.AI.takeTurn = function (state) {
    if (state.phase !== 'main') return;
    var p = S.currentPlayer(state);
    var guard = 0;
    while (state.ap > 0 && state.phase === 'main' && guard < 12) {
      guard++;
      if (!step(state, p)) break;
    }
    if (state.phase === 'main') S.endTurn(state);
  };

  /* Bot decisions for the opening phases. */
  S.AI.draftPick = function (state) {
    var cur = S.draftCurrent(state);
    if (!cur) return null;
    // Take whatever the bank has most of, to keep options open.
    var best = S.RESOURCES[0].key, bestN = -1;
    S.RESOURCES.forEach(function (r) {
      if (state.bank[r.key] > bestN) { bestN = state.bank[r.key]; best = r.key; }
    });
    return best;
  };

})(window.SHASN);
