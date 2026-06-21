/*
 * SHASN — Digital Edition
 * ai.js · bot decision-making (used by AI players and the simulator)
 *
 * The bot plays a full turn via S.AI.takeTurn(state). It answers the
 * ideology question greedily, buys voters where it can make progress,
 * gerrymanders rivals when it leads, and ends its turn.
 */
(function (S) {
  'use strict';
  S.AI = {};

  function rng(state) { return state.rng(); }

  /* Value a candidate ideology answer: prefer resources we're short on
   * and ideologues we're close to levelling. */
  function scoreAnswer(state, p, side) {
    var resVal = 0;
    for (var k in side.res) resVal += side.res[k];
    var lvl = S.idgLevel(p, side.idg);
    // bonus for reaching a power threshold (3 or 5)
    var thresholdBonus = (lvl + 1 === 3 || lvl + 1 === 5) ? 3 : 0;
    // mild bonus for concentrating (so income kicks in on even counts)
    var evenBonus = ((lvl + 1) % 2 === 0) ? 1 : 0;
    return resVal + thresholdBonus + evenBonus;
  }

  S.AI.answer = function (state, p) {
    if (!state.pendingIdeology) return null;
    var c = state.pendingIdeology.card;
    return scoreAnswer(state, p, c.a) >= scoreAnswer(state, p, c.b) ? 'a' : 'b';
  };

  /* For a voter card, find the best zone to place it in. */
  function bestZoneFor(state, p, size) {
    var best = null, bestVal = -Infinity;
    S.ZONES.forEach(function (z) {
      var zs = state.zones[z.id];
      if (zs.majorityBy) return;
      var counts = S.zoneCounts(state, z.id);
      var mine = counts[p.id] || 0;
      var room = zs.slots.filter(function (s) { return !s.owner; }).length;
      if (room < size) return;
      var after = mine + size;
      var val = 0;
      // strongly value completing a majority
      if (after >= z.majority) val += 100 + z.majority * 4;
      else val += after * 6 - z.majority; // progress toward smaller zones first
      // avoid volatile slots a little
      val -= zs.slots.filter(function (s) { return !s.owner && s.volatile; }).length * 0.5;
      if (val > bestVal) { bestVal = val; best = z.id; }
    });
    return best ? { zoneId: best, val: bestVal } : null;
  }

  /* Best affordable voter card to buy this turn. */
  function bestBuy(state, p) {
    var best = null, bestVal = -Infinity;
    state.voterMarket.forEach(function (card, i) {
      var cost = S.voterCost(state, p, card);
      var afford = true;
      for (var k in cost) if ((p.resources[k] || 0) < cost[k]) afford = false;
      if (!afford) return;
      var size = S.voterSize(p, card);
      var z = bestZoneFor(state, p, size);
      if (!z) return;
      var spend = 0; for (var kk in cost) spend += cost[kk];
      var val = z.val + size * 3 - spend;
      if (val > bestVal) { bestVal = val; best = { index: i, zoneId: z.zoneId }; }
    });
    return best;
  }

  /* Try a useful gerrymander: pull a rival voter out of a zone they could
   * win, into an adjacent zone — only where we lead. */
  function tryGerry(state, p) {
    for (var zi = 0; zi < S.ZONES.length; zi++) {
      var z = S.ZONES[zi];
      if (!S.canGerryFrom(state, p, z.id)) continue;
      var zs = state.zones[z.id];
      // find a rival voter we can shove out
      for (var si = 0; si < zs.slots.length; si++) {
        var slot = zs.slots[si];
        if (!slot.owner || slot.owner === p.id || slot.fixed) continue;
        for (var ai = 0; ai < z.adj.length; ai++) {
          var to = z.adj[ai];
          if (state.zones[to].majorityBy) continue;
          if (state.zones[to].slots.some(function (s) { return !s.owner; })) {
            return { from: z.id, slotIdx: si, to: to };
          }
        }
      }
    }
    return null;
  }

  S.AI.takeTurn = function (state) {
    if (state.phase !== 'main') return;
    var p = S.current(state);
    if (!p.isAI) return; // safety — only drive bots

    var guard = 0;
    // Answer the ideology question first (good platform growth).
    if (state.pendingIdeology && state.ap > 0) {
      S.answerIdeology(state, S.AI.answer(state, p));
    }

    // Spend remaining AP buying voters where it helps.
    while (state.ap > 0 && guard++ < 12) {
      var buy = bestBuy(state, p);
      if (!buy) break;
      var r = S.buyVoter(state, buy.index, buy.zoneId);
      if (!r.ok) break;
      if (state.phase !== 'main') return;
    }

    // Occasionally buy a conspiracy if flush with resources.
    if (state.ap > 0 && S.totalRes(p) >= 9 && p.conspiracies.length < 2 && state.conspiracyDeck.length && rng(state) < 0.4) {
      S.buyConspiracy(state);
    }

    // Gerrymander a rival if we can.
    var limit = S.gerryLimit(p);
    while (p.gerryUsed < limit && !p._gerryBlocked) {
      var g = tryGerry(state, p);
      if (!g) break;
      var gr = S.gerrymander(state, g.from, g.slotIdx, g.to);
      if (!gr.ok) break;
      if (state.phase !== 'main') return;
    }

    if (state.phase === 'main') S.endTurn(state);
  };

})(window.SHASN);
