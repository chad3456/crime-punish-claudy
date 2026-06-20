/*
 * Shashn — Digital Edition
 * engine.js  ·  Pure game-state machine (no DOM)
 *
 * The same engine powers the human table-top UI and the AI simulator.
 * It exposes a small command API; every command returns {ok, error?} and
 * appends human-readable lines to state.log.
 */
window.SHASN = window.SHASN || {};

(function (S) {
  'use strict';

  /* ---- Tunables ------------------------------------------------------- */
  var CONFIG = {
    apPerTurn: 3,            // actions per turn
    ideologyHandStart: 4,    // ideology cards dealt at game start
    ideologyDrawPerTurn: 1,  // ideology cards drawn at start of each turn
    ideologyHandMax: 6,
    conspiracyHandStart: 1,
    conspiracyHandMax: 3,
    marketSize: 6,           // face-up voter blocs available to claim
    baseIncome: 3,           // resource tokens granted each turn
    incomePerVotes: 2,       // +1 income token per this many controlled votes
    axisClamp: 3,            // player axis value clamped to this when scoring
    maxTurns: 60,            // hard safety cap so a game always concludes
  };
  S.CONFIG = CONFIG;

  /* ---- Seedable RNG (mulberry32) -------------------------------------- */
  function makeRng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* ---- Construction --------------------------------------------------- */
  /**
   * createGame({ players:[{name,color,isAI}], voterCount, seed })
   */
  S.createGame = function (cfg) {
    cfg = cfg || {};
    var seed = (cfg.seed != null) ? cfg.seed : (Date.now() & 0x7fffffff);
    var rng = makeRng(seed);

    var voterCount = Math.max(8, Math.min(60, cfg.voterCount || 24));

    // Shared resource bank: 24 of each type.
    var bank = {};
    S.RESOURCES.forEach(function (r) { bank[r.key] = S.RESOURCE_TOTAL_EACH; });

    // Decks
    var ideologyDeck = shuffle(S.buildIdeologyDeck(), rng);
    var voterDeck = shuffle(S.buildVoterDeck(), rng).slice(0, voterCount);
    var conspiracyDeck = shuffle(S.buildConspiracyDeck(), rng);

    var totalVotes = voterDeck.reduce(function (s, b) { return s + b.votes; }, 0);

    var players = (cfg.players || []).map(function (p, i) {
      var ide = { eco: 0, soc: 0, gov: 0, nat: 0 };
      return {
        id: 'P' + (i + 1),
        name: p.name || ('Player ' + (i + 1)),
        color: p.color,
        isAI: !!p.isAI,
        resources: { funds: 0, media: 0, cadre: 0, intel: 0, charisma: 0 },
        ideology: ide,
        ideologyHand: [],
        ideologyPlayed: [],
        conspiracyHand: [],
        voters: [],          // captured voter blocs
        votes: 0,            // pegs controlled
        // status effects applied by conspiracies
        skipIncome: false,
        lockedActions: 0,
        discountNext: false,
      };
    });

    var state = {
      seed: seed,
      rng: rng,
      phase: 'elect-first',     // elect-first -> draft -> main -> ended
      bank: bank,
      ideologyDeck: ideologyDeck,
      voterDeck: voterDeck,
      conspiracyDeck: conspiracyDeck,
      conspiracyDiscard: [],
      ideologyDiscard: [],
      market: [],
      players: players,
      order: players.map(function (p) { return p.id; }), // turn order (set after election)
      turnIndex: 0,            // index into order for whose turn
      turnNumber: 0,
      ap: 0,                   // action points left for current player this turn
      totalVotes: totalVotes,
      winTarget: Math.floor(totalVotes / 2) + 1,
      // draft bookkeeping
      draftQueue: [],          // [{playerId, picks}]
      // election bookkeeping
      election: null,
      winner: null,
      // live "campaigns on real topics" and the resulting public-mood swing
      campaigns: [],
      swing: { eco: 0, soc: 0, gov: 0, nat: 0 },
      log: [],
    };

    // Deal opening ideology hands.
    players.forEach(function (p) {
      for (var k = 0; k < CONFIG.ideologyHandStart; k++) {
        if (ideologyDeck.length) p.ideologyHand.push(ideologyDeck.pop());
      }
      for (var c = 0; c < CONFIG.conspiracyHandStart; c++) {
        if (conspiracyDeck.length) p.conspiracyHand.push(conspiracyDeck.pop());
      }
    });

    // Fill the voter market.
    fillMarket(state);

    log(state, '🏛️ A national election begins — ' + players.length + ' candidates, ' +
      voterCount + ' voter blocs (' + totalVotes + ' votes, ' + state.winTarget + ' to win).');
    log(state, '🗳️ Phase: vote for who goes first (you cannot vote for yourself).');

    return state;
  };

  /* ---- Logging -------------------------------------------------------- */
  function log(state, msg) {
    state.log.push({ t: state.turnNumber, msg: msg });
    return msg;
  }
  S.log = log;

  /* ---- Helpers -------------------------------------------------------- */
  function fillMarket(state) {
    while (state.market.length < CONFIG.marketSize && state.voterDeck.length) {
      state.market.push(state.voterDeck.pop());
    }
  }
  function playerById(state, id) {
    return state.players.find(function (p) { return p.id === id; });
  }
  function currentPlayer(state) {
    return playerById(state, state.order[state.turnIndex]);
  }
  S.currentPlayer = currentPlayer;

  function totalResources(p) {
    return S.RESOURCES.reduce(function (s, r) { return s + p.resources[r.key]; }, 0);
  }
  S.totalResources = totalResources;

  /* Grant `n` resource tokens of a type from the bank to a player. */
  function grant(state, p, key, n) {
    var got = 0;
    for (var i = 0; i < n && state.bank[key] > 0; i++) { state.bank[key]--; p.resources[key]++; got++; }
    return got;
  }
  /* Return n tokens of a type from a player back to the bank. */
  function refund(state, p, key, n) {
    var back = 0;
    for (var i = 0; i < n && p.resources[key] > 0; i++) { p.resources[key]--; state.bank[key]++; back++; }
    return back;
  }

  /* Resource type a persona favours, based on its strongest leanings. */
  function favouredResources(p) {
    // Tally resource rewards from the ideology cards actually played.
    var tally = { funds: 0, media: 0, cadre: 0, intel: 0, charisma: 0 };
    p.ideologyPlayed.forEach(function (c) { tally[c.res] += 1; });
    var order = S.RESOURCES.map(function (r) { return r.key; })
      .sort(function (a, b) { return tally[b] - tally[a]; });
    return order;
  }

  /* Alignment between a player persona and a voter bloc (higher = closer).
   * An optional `swing` vector (the live "public mood") nudges every bloc's
   * effective leaning, so real-world consensus changes which blocs are in play. */
  function alignment(p, bloc, swing) {
    var score = 0;
    S.AXES.forEach(function (ax) {
      var pv = Math.max(-CONFIG.axisClamp, Math.min(CONFIG.axisClamp, p.ideology[ax.key]));
      var lean = bloc.lean[ax.key] + (swing ? (swing[ax.key] || 0) : 0);
      lean = Math.max(-3, Math.min(3, lean));
      score += pv * lean;
    });
    return score; // roughly -27 .. 27
  }
  S.alignment = alignment;

  /* Resource cost to win a voter bloc, after alignment discount. */
  function influenceCost(p, bloc, swing) {
    var discount = Math.round(alignment(p, bloc, swing) / 2);
    var cost = bloc.baseCost - discount;
    if (p.discountNext) cost = Math.ceil(cost / 2);
    return Math.max(2, Math.min(bloc.baseCost + 6, cost));
  }
  S.influenceCost = influenceCost;

  /* ====================================================================
   * CAMPAIGNS — real-world topics that swing the electorate
   * A campaign maps a topic to one political axis. Its live "consensus"
   * (from Polymarket / Reddit, or a fallback model) pushes every voter
   * bloc's effective leaning on that axis toward the public mood.
   * ================================================================== */
  S.SWING_MAX = 2.2; // max shift a unanimous, high-confidence consensus applies

  function recomputeSwing(state) {
    var sw = { eco: 0, soc: 0, gov: 0, nat: 0 };
    state.campaigns.forEach(function (c) {
      if (!c.consensus) return;
      // axisSign: +1 if the "for" side is the positive/left pole of the axis.
      var contrib = c.axisSign * c.consensus.value * c.consensus.confidence * S.SWING_MAX;
      sw[c.axis] += contrib;
    });
    S.AXES.forEach(function (ax) { sw[ax.key] = Math.max(-3, Math.min(3, sw[ax.key])); });
    state.swing = sw;
    return sw;
  }
  S.recomputeSwing = recomputeSwing;

  S.addCampaign = function (state, campaign) {
    // campaign: { id, topic, axis, forLabel, againstLabel, axisSign, consensus? }
    state.campaigns.push(campaign);
    recomputeSwing(state);
    log(state, '📣 New campaign launched: “' + campaign.topic + '” (' + axisName(campaign.axis) + ').');
    return { ok: true };
  };
  S.removeCampaign = function (state, id) {
    var i = state.campaigns.findIndex(function (c) { return c.id === id; });
    if (i < 0) return { ok: false, error: 'Campaign not found.' };
    var c = state.campaigns.splice(i, 1)[0];
    recomputeSwing(state);
    log(state, '🗑️ Campaign retired: “' + c.topic + '”.');
    return { ok: true };
  };
  S.setCampaignConsensus = function (state, id, consensus) {
    var c = state.campaigns.find(function (x) { return x.id === id; });
    if (!c) return { ok: false, error: 'Campaign not found.' };
    c.consensus = consensus;
    recomputeSwing(state);
    var dir = consensus.value >= 0 ? c.forLabel : c.againstLabel;
    log(state, '📊 Consensus on “' + c.topic + '”: the public leans ' + dir +
      ' (' + Math.round(Math.abs(consensus.value) * 100) + '% · ' +
      Math.round(consensus.confidence * 100) + '% confidence).');
    return { ok: true };
  };

  /* ====================================================================
   * PHASE 1 — Elect the first player
   * Votes is a map { voterPlayerId: targetPlayerId }. No self-votes.
   * ================================================================== */
  S.submitElection = function (state, votes) {
    if (state.phase !== 'elect-first') return { ok: false, error: 'Not in election phase.' };
    var tally = {};
    state.players.forEach(function (p) { tally[p.id] = 0; });
    var bad = null;
    Object.keys(votes).forEach(function (voter) {
      var target = votes[voter];
      if (voter === target) bad = 'A player cannot vote for themselves.';
      if (tally[target] == null) bad = 'Invalid vote target.';
      else tally[target]++;
    });
    if (bad) return { ok: false, error: bad };

    var max = -1, leaders = [];
    Object.keys(tally).forEach(function (id) {
      if (tally[id] > max) { max = tally[id]; leaders = [id]; }
      else if (tally[id] === max) leaders.push(id);
    });

    state.election = { tally: tally };
    var summary = state.players.map(function (p) { return p.name + ': ' + tally[p.id]; }).join(', ');
    log(state, '🗳️ Votes — ' + summary + '.');

    if (leaders.length > 1) {
      log(state, '⚖️ Tie between ' + leaders.map(function (id) { return playerById(state, id).name; }).join(' & ') + ' — vote again.');
      return { ok: true, tie: true, leaders: leaders };
    }

    var firstId = leaders[0];
    // Re-order so the elected player goes first; keep clockwise order otherwise.
    var startIdx = state.order.indexOf(firstId);
    state.order = state.order.slice(startIdx).concat(state.order.slice(0, startIdx));
    log(state, '👑 ' + playerById(state, firstId).name + ' is elected to go first.');
    beginDraft(state);
    return { ok: true, tie: false, first: firstId };
  };

  /* Auto-resolve the election (used by the simulator / quick start). */
  S.autoElection = function (state) {
    var attempts = 0, last = null;
    while (state.phase === 'elect-first' && attempts < 6) {
      attempts++;
      var votes = {};
      state.players.forEach(function (p) {
        // Vote for a random other player.
        var others = state.players.filter(function (o) { return o.id !== p.id; });
        votes[p.id] = others[Math.floor(state.rng() * others.length)].id;
      });
      last = S.submitElection(state, votes);
      if (!last.tie) break;
    }
    // Persistent tie (common with 2 players, who always vote for each other):
    // settle it with a coin toss, as a real table would.
    if (state.phase === 'elect-first' && last && last.tie) {
      var winnerId = last.leaders[Math.floor(state.rng() * last.leaders.length)];
      log(state, '🪙 Deadlock — a coin toss settles it.');
      forceFirst(state, winnerId);
    }
    return state;
  };

  /* Skip deliberation and just start with a chosen first player. */
  S.forceFirst = function (state, firstId) {
    if (state.phase !== 'elect-first') return { ok: false, error: 'Election already settled.' };
    forceFirst(state, firstId);
    return { ok: true };
  };
  function forceFirst(state, firstId) {
    var startIdx = state.order.indexOf(firstId);
    state.order = state.order.slice(startIdx).concat(state.order.slice(0, startIdx));
    log(state, '👑 ' + playerById(state, firstId).name + ' goes first.');
    beginDraft(state);
  }

  /* ====================================================================
   * PHASE 2 — Opening resource draft
   * Player 1 takes 1 resource, player 2 takes 2, ... player N takes N.
   * ================================================================== */
  function beginDraft(state) {
    state.phase = 'draft';
    state.draftQueue = state.order.map(function (id, i) {
      return { playerId: id, picks: i + 1 };
    });
    log(state, '📦 Opening draft — each candidate stocks their war chest by seat order.');
    advanceDraft(state);
  }
  function advanceDraft(state) {
    // Drop finished drafters.
    while (state.draftQueue.length && state.draftQueue[0].picks <= 0) {
      state.draftQueue.shift();
    }
    if (!state.draftQueue.length) {
      beginMain(state);
    }
  }
  S.draftCurrent = function (state) {
    return state.draftQueue.length ? state.draftQueue[0] : null;
  };
  S.draftTake = function (state, resourceKey) {
    if (state.phase !== 'draft') return { ok: false, error: 'Not in draft phase.' };
    var cur = state.draftQueue[0];
    if (!cur) return { ok: false, error: 'Draft is over.' };
    if (state.bank[resourceKey] <= 0) return { ok: false, error: 'No ' + resourceKey + ' left in the bank.' };
    var p = playerById(state, cur.playerId);
    grant(state, p, resourceKey, 1);
    cur.picks--;
    log(state, '📦 ' + p.name + ' takes 1 ' + resName(resourceKey) + '.');
    advanceDraft(state);
    return { ok: true };
  };

  /* ====================================================================
   * PHASE 3 — Main game (turns)
   * ================================================================== */
  function beginMain(state) {
    state.phase = 'main';
    state.turnNumber = 0;
    state.turnIndex = -1; // startTurn will advance to 0
    log(state, '🚩 The campaign begins!');
    startTurn(state);
  }

  function startTurn(state) {
    state.turnIndex = (state.turnIndex + 1) % state.order.length;
    if (state.turnIndex === 0) state.turnNumber++;
    var p = currentPlayer(state);

    // Draw an ideology card.
    if (state.ideologyDeck.length && p.ideologyHand.length < CONFIG.ideologyHandMax) {
      p.ideologyHand.push(state.ideologyDeck.pop());
    }

    // Income.
    if (p.skipIncome) {
      p.skipIncome = false;
      log(state, '💸 ' + p.name + ' collects NO income (sabotaged).');
    } else {
      var income = CONFIG.baseIncome + Math.floor(p.votes / CONFIG.incomePerVotes);
      var fav = favouredResources(p);
      var granted = [];
      for (var i = 0; i < income; i++) {
        // Spread across favoured types, cycling, skipping empty bank slots.
        var placed = false;
        for (var k = 0; k < fav.length && !placed; k++) {
          var key = fav[(i + k) % fav.length];
          if (state.bank[key] > 0) { grant(state, p, key, 1); granted.push(key); placed = true; }
        }
      }
      log(state, '💵 ' + p.name + ' collects income: ' + summariseGrant(granted) + '.');
    }

    // Action points (minus any locked actions from conspiracies).
    state.ap = Math.max(0, CONFIG.apPerTurn - (p.lockedActions || 0));
    if (p.lockedActions) {
      log(state, '⛔ ' + p.name + ' has ' + p.lockedActions + ' action(s) locked this turn.');
      p.lockedActions = 0;
    }
    log(state, '▶️ ' + p.name + '\'s turn (' + state.ap + ' actions).');
  }

  S.endTurn = function (state) {
    if (state.phase !== 'main') return { ok: false, error: 'Game is not in play.' };
    var p = currentPlayer(state);
    log(state, '⏹️ ' + p.name + ' ends their turn.');
    if (isExhausted(state)) { return endGame(state, 'No voter blocs remain to contest.'); }
    // Safety net: if a campaign drags on far past any reasonable length
    // (e.g. only hostile blocs remain), call the election on current votes.
    if (state.turnNumber >= CONFIG.maxTurns) {
      return endGame(state, 'The campaign reaches its statutory end.');
    }
    startTurn(state);
    return { ok: true };
  };

  function spendAp(state, n) { state.ap -= n; }

  /* ---- Action: Take a Stand (play an ideology card) ------------------- */
  S.actionTakeStand = function (state, cardId) {
    if (state.phase !== 'main') return { ok: false, error: 'Game is not in play.' };
    if (state.ap <= 0) return { ok: false, error: 'No actions left this turn.' };
    var p = currentPlayer(state);
    var idx = p.ideologyHand.findIndex(function (c) { return c.id === cardId; });
    if (idx < 0) return { ok: false, error: 'That ideology card is not in hand.' };
    var card = p.ideologyHand.splice(idx, 1)[0];
    // Shift persona.
    S.AXES.forEach(function (ax) { p.ideology[ax.key] += card.vec[ax.key]; });
    p.ideologyPlayed.push(card);
    // Reward resources for taking the stand.
    var got = grant(state, p, card.res, card.reward);
    spendAp(state, 1);
    log(state, '🧭 ' + p.name + ' takes a stand: “' + card.label + '” (' + axisName(card.axis) +
      ') — gains ' + got + ' ' + resName(card.res) + '.');
    return { ok: true, card: card };
  };

  /* ---- Action: Influence a voter bloc --------------------------------- */
  /**
   * payment: optional map {resourceKey: amount}. If omitted, the engine
   * auto-pays from the player's richest stockpiles.
   */
  S.actionInfluence = function (state, blocId, payment) {
    if (state.phase !== 'main') return { ok: false, error: 'Game is not in play.' };
    if (state.ap <= 0) return { ok: false, error: 'No actions left this turn.' };
    var p = currentPlayer(state);
    var mi = state.market.findIndex(function (b) { return b.id === blocId; });
    if (mi < 0) return { ok: false, error: 'That bloc is not in the market.' };
    var bloc = state.market[mi];
    var cost = influenceCost(p, bloc, state.swing);
    if (totalResources(p) < cost) {
      return { ok: false, error: 'Need ' + cost + ' resources to win ' + bloc.name + ' (have ' + totalResources(p) + ').' };
    }

    // Build payment.
    var pay = payment ? Object.assign({}, payment) : autoPayment(p, cost);
    var paid = 0;
    Object.keys(pay).forEach(function (k) { paid += pay[k]; });
    if (paid < cost) return { ok: false, error: 'Payment of ' + paid + ' is below cost ' + cost + '.' };
    // Validate the player owns what they offered.
    for (var k in pay) {
      if (pay[k] > p.resources[k]) return { ok: false, error: 'Not enough ' + k + ' to pay.' };
    }
    // Deduct exactly `cost` worth, preferring the offered mix.
    var remaining = cost;
    Object.keys(pay).forEach(function (key) {
      if (remaining <= 0) return;
      var take = Math.min(pay[key], remaining);
      refund(state, p, key, take);
      remaining -= take;
    });

    // Capture.
    state.market.splice(mi, 1);
    p.voters.push(bloc);
    p.votes += bloc.votes;
    p.discountNext = false;
    log(state, '✅ ' + p.name + ' wins over ' + bloc.name + ' (+' + bloc.votes + ' votes, paid ' + cost + ') — now ' + p.votes + ' votes.');

    // Capturing a bloc earns a conspiracy card (adapt & create problems).
    if (state.conspiracyDeck.length && p.conspiracyHand.length < CONFIG.conspiracyHandMax) {
      var cc = state.conspiracyDeck.pop();
      p.conspiracyHand.push(cc);
      log(state, '🗂️ ' + p.name + ' draws a conspiracy card.');
    }

    fillMarket(state);
    spendAp(state, 1);

    if (p.votes >= state.winTarget) return endGame(state, p.name + ' commands a majority!');
    if (isExhausted(state)) return endGame(state, 'No voter blocs remain to contest.');
    return { ok: true, bloc: bloc, cost: cost };
  };

  /* ---- Action: Play a Conspiracy -------------------------------------- */
  S.actionConspiracy = function (state, cardId, targetId, opts) {
    if (state.phase !== 'main') return { ok: false, error: 'Game is not in play.' };
    if (state.ap <= 0) return { ok: false, error: 'No actions left this turn.' };
    var p = currentPlayer(state);
    var idx = p.conspiracyHand.findIndex(function (c) { return c.id === cardId; });
    if (idx < 0) return { ok: false, error: 'That conspiracy is not in hand.' };
    var card = p.conspiracyHand[idx];
    opts = opts || {};

    var target = null;
    if (card.target === 'opponent') {
      target = targetId ? playerById(state, targetId) : null;
      if (!target || target.id === p.id) return { ok: false, error: 'Choose a rival to target.' };
    }
    if (card.target === 'market' && card.effect === 'grab_market') {
      if (!opts.blocId) return { ok: false, error: 'Choose a market bloc to seize.' };
    }

    var res = resolveConspiracy(state, p, card, target, opts);
    if (!res.ok) return res;

    // Discard the played card.
    p.conspiracyHand.splice(idx, 1);
    state.conspiracyDiscard.push(card);
    if (!res.free) spendAp(state, 1);

    if (p.votes >= state.winTarget) return endGame(state, p.name + ' commands a majority!');
    if (isExhausted(state)) return endGame(state, 'No voter blocs remain to contest.');
    return { ok: true };
  };

  function resolveConspiracy(state, p, card, target, opts) {
    var e = card.effect;
    switch (e) {
      case 'gain_intel':    grant(state, p, 'intel', 3);    log(state, '🕵️ ' + p.name + ' plays ' + card.name + ' (+3 Intel).'); return { ok: true };
      case 'gain_funds':    grant(state, p, 'funds', 3);    log(state, '💰 ' + p.name + ' plays ' + card.name + ' (+3 Funds).'); return { ok: true };
      case 'gain_cadre':    grant(state, p, 'cadre', 3);    log(state, '👥 ' + p.name + ' plays ' + card.name + ' (+3 Cadre).'); return { ok: true };
      case 'gain_media':    grant(state, p, 'media', 3);    log(state, '📺 ' + p.name + ' plays ' + card.name + ' (+3 Media).'); return { ok: true };
      case 'gain_charisma': grant(state, p, 'charisma', 3); log(state, '🎤 ' + p.name + ' plays ' + card.name + ' (+3 Charisma).'); return { ok: true };

      case 'extra_action':
        state.ap += 1;
        log(state, '⚡ ' + p.name + ' plays ' + card.name + ' (+1 action).');
        return { ok: true, free: true };

      case 'discount_next':
        p.discountNext = true;
        log(state, '🤝 ' + p.name + ' plays ' + card.name + ' — next bloc at half price.');
        return { ok: true };

      case 'extra_peg':
        if (!p.voters.length) return { ok: false, error: 'No bloc of yours to pad.' };
        p.votes += 1;
        log(state, '🗳️ ' + p.name + ' plays ' + card.name + ' (+1 phantom vote, now ' + p.votes + ').');
        return { ok: true };

      case 'steal_2': case 'steal_3': {
        var n = e === 'steal_3' ? 3 : 2;
        var moved = transferResources(state, target, p, n);
        log(state, '🪙 ' + p.name + ' plays ' + card.name + ' — takes ' + moved + ' resource(s) from ' + target.name + '.');
        return { ok: true };
      }
      case 'reveal_steal': {
        // Steal up to 2 of the target's richest single resource type.
        var key = richestType(target);
        var amt = Math.min(2, target.resources[key]);
        target.resources[key] -= amt; p.resources[key] += amt;
        log(state, '🔎 ' + p.name + ' plays ' + card.name + ' — steals ' + amt + ' ' + resName(key) + ' from ' + target.name + '.');
        return { ok: true };
      }
      case 'loot_half': case 'loot_quarter': {
        var frac = e === 'loot_half' ? 0.5 : 0.25;
        var lost = lootResources(state, target, frac);
        log(state, '💥 ' + p.name + ' plays ' + card.name + ' — ' + target.name + ' loses ' + lost + ' resource(s).');
        return { ok: true };
      }
      case 'skip_income':
        target.skipIncome = true;
        log(state, '🚫 ' + p.name + ' plays ' + card.name + ' — ' + target.name + ' skips next income.');
        return { ok: true };
      case 'lock_action':
        target.lockedActions = (target.lockedActions || 0) + 1;
        log(state, '⛓️ ' + p.name + ' plays ' + card.name + ' — ' + target.name + ' loses an action next turn.');
        return { ok: true };

      case 'shift_ideology': {
        var ax = S.AXES[Math.floor(state.rng() * S.AXES.length)];
        var dir = state.rng() < 0.5 ? 2 : -2;
        target.ideology[ax.key] += dir;
        log(state, '🌀 ' + p.name + ' plays ' + card.name + ' — ' + target.name + '\'s ' + ax.name + ' shifts ' + (dir > 0 ? '→' : '←') + '.');
        return { ok: true };
      }

      case 'lose_voter': case 'steal_voter': {
        if (!target.voters.length) return { ok: false, error: target.name + ' controls no voter blocs.' };
        // Take their weakest bloc.
        target.voters.sort(function (a, b) { return a.votes - b.votes; });
        var bloc = target.voters.shift();
        target.votes -= bloc.votes;
        if (e === 'steal_voter') {
          p.voters.push(bloc); p.votes += bloc.votes;
          log(state, '🎯 ' + p.name + ' plays ' + card.name + ' — steals ' + bloc.name + ' from ' + target.name + '.');
        } else {
          state.market.push(bloc); // back to the masses
          log(state, '📉 ' + p.name + ' plays ' + card.name + ' — ' + target.name + ' loses ' + bloc.name + ' back to the masses.');
        }
        return { ok: true };
      }

      case 'grab_market': {
        var mi = state.market.findIndex(function (b) { return b.id === opts.blocId; });
        if (mi < 0) return { ok: false, error: 'That bloc is not in the market.' };
        var grabbed = state.market.splice(mi, 1)[0];
        p.voters.push(grabbed); p.votes += grabbed.votes;
        fillMarket(state);
        log(state, '📰 ' + p.name + ' plays ' + card.name + ' — seizes ' + grabbed.name + ' for free (+' + grabbed.votes + ' votes).');
        return { ok: true };
      }
    }
    return { ok: false, error: 'Unknown conspiracy effect.' };
  }

  /* ---- Conspiracy sub-helpers ---------------------------------------- */
  function richestType(p) {
    var best = S.RESOURCES[0].key;
    S.RESOURCES.forEach(function (r) { if (p.resources[r.key] > p.resources[best]) best = r.key; });
    return best;
  }
  function transferResources(state, from, to, n) {
    var moved = 0;
    while (moved < n && totalResources(from) > 0) {
      var key = richestType(from);
      from.resources[key]--; to.resources[key]++; moved++;
    }
    return moved;
  }
  function lootResources(state, p, frac) {
    var total = totalResources(p);
    var toLose = Math.floor(total * frac);
    var lost = 0;
    while (lost < toLose && totalResources(p) > 0) {
      var key = richestType(p);
      refund(state, p, key, 1); lost++;
    }
    return lost;
  }

  /* ---- Payment helper ------------------------------------------------- */
  function autoPayment(p, cost) {
    var pay = {};
    var remaining = cost;
    // Spend from the most abundant types first.
    var keys = S.RESOURCES.map(function (r) { return r.key; })
      .sort(function (a, b) { return p.resources[b] - p.resources[a]; });
    keys.forEach(function (key) {
      if (remaining <= 0) return;
      var take = Math.min(p.resources[key], remaining);
      if (take > 0) { pay[key] = take; remaining -= take; }
    });
    return pay;
  }
  S.autoPayment = autoPayment;

  /* ---- End conditions ------------------------------------------------- */
  function isExhausted(state) {
    return state.market.length === 0 && state.voterDeck.length === 0;
  }
  function endGame(state, reason) {
    state.phase = 'ended';
    // Winner = most votes; tie broken by fewer resources spent (more votes-per is implicit).
    var ranked = state.players.slice().sort(function (a, b) {
      if (b.votes !== a.votes) return b.votes - a.votes;
      return b.voters.length - a.voters.length;
    });
    state.winner = ranked[0].id;
    log(state, '🏆 ' + reason + ' Winner: ' + ranked[0].name + ' with ' + ranked[0].votes + ' votes.');
    return { ok: true, ended: true, winner: ranked[0].id };
  }
  S.standings = function (state) {
    return state.players.slice().sort(function (a, b) {
      if (b.votes !== a.votes) return b.votes - a.votes;
      return b.voters.length - a.voters.length;
    });
  };

  /* ---- Small formatting helpers used in the log ----------------------- */
  function resName(key) {
    var r = S.RESOURCES.find(function (x) { return x.key === key; });
    return r ? (r.icon + ' ' + r.name) : key;
  }
  function axisName(key) {
    var a = S.AXES.find(function (x) { return x.key === key; });
    return a ? a.name : key;
  }
  function summariseGrant(arr) {
    if (!arr.length) return 'nothing (bank tapped out)';
    var counts = {};
    arr.forEach(function (k) { counts[k] = (counts[k] || 0) + 1; });
    return Object.keys(counts).map(function (k) { return counts[k] + '× ' + resName(k); }).join(', ');
  }
  S.resName = resName;
  S.axisName = axisName;

})(window.SHASN);
