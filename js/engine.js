/*
 * SHASN — Digital Edition
 * engine.js · pure, deterministic game-state machine (no DOM)
 *
 * Public API (window.SHASN):
 *   createGame(opts)            → state
 *   submitElection(state,votes) / autoElection(state)
 *   startTurn(state) / endTurn(state)
 *   answerIdeology(state, choice)        choice = 'a' | 'b'
 *   buyVoter(state, marketIndex, zoneId)
 *   gerrymander(state, fromZone, slotIdx, toZone)
 *   tradeReserve(state, giveKey, getKey)
 *   buyConspiracy(state, deckIdx) / playConspiracy(state, handIdx, args)
 *   usePower(state, idgKey, level, args)
 *   ...plus read helpers (zoneCounts, zoneLeader, etc.)
 */
(function (S) {
  'use strict';

  var CONFIG = {
    apPerTurn: 3,
    startResources: 2,   // of each type, per player
    marketSize: 3,
    conspiracyHandMax: 4,
  };
  S.CONFIG = CONFIG;

  /* ---- seeded RNG (mulberry32) --------------------------------------- */
  function makeRNG(seed) {
    var a = (seed >>> 0) || 1;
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

  /* ---- resource helpers ---------------------------------------------- */
  function emptyRes() { return { funds: 0, clout: 0, media: 0, trust: 0 }; }
  function totalRes(p) { return p.resources.funds + p.resources.clout + p.resources.media + p.resources.trust; }
  S.totalRes = totalRes;

  function canAfford(p, cost) {
    // cost is a resource map; affordable if player has each type.
    for (var k in cost) if ((p.resources[k] || 0) < cost[k]) return false;
    return true;
  }
  function payToReserve(state, p, cost) {
    for (var k in cost) { p.resources[k] -= cost[k]; state.reserve[k] += cost[k]; }
  }
  // Add resources from the reserve, honouring the 12 cap (auto-trim the most abundant).
  function grantFromReserve(state, p, res) {
    for (var k in res) {
      var n = res[k];
      var take = Math.min(n, state.reserve[k]);
      p.resources[k] += take; state.reserve[k] -= take;
    }
    trimToCap(state, p);
  }
  function trimToCap(state, p) {
    while (totalRes(p) > S.RES_CAP) {
      // discard one of the most-abundant resource back to the reserve
      var best = null;
      S.RESOURCES.forEach(function (r) { if (!best || p.resources[r.key] > p.resources[best]) best = r.key; });
      p.resources[best]--; state.reserve[best]++;
    }
  }

  /* ---- ideologue level / income -------------------------------------- */
  function idgLevel(p, key) { return p.platform[key].length; }
  S.idgLevel = idgLevel;
  function hasPower(p, idgKey, level) { return idgLevel(p, idgKey) >= level; }
  S.hasPower = hasPower;

  function incomeFor(p) {
    var inc = emptyRes();
    S.IDEOLOGUES.forEach(function (idg) {
      inc[idg.resource] += Math.floor(idgLevel(p, idg.key) / 2);
    });
    return inc;
  }
  S.incomeFor = incomeFor;

  /* ---- zone helpers --------------------------------------------------- */
  function zoneCounts(state, zoneId) {
    var counts = {};
    state.players.forEach(function (p) { counts[p.id] = 0; });
    state.zones[zoneId].slots.forEach(function (s) { if (s.owner) counts[s.owner]++; });
    return counts;
  }
  S.zoneCounts = zoneCounts;

  // Strict leader of a zone, or null on a tie/empty.
  function zoneLeader(state, zoneId) {
    var c = zoneCounts(state, zoneId), best = null, bestN = 0, tie = false;
    for (var pid in c) {
      if (c[pid] > bestN) { bestN = c[pid]; best = pid; tie = false; }
      else if (c[pid] === bestN && bestN > 0) tie = true;
    }
    return (bestN === 0 || tie) ? null : best;
  }
  S.zoneLeader = zoneLeader;

  function emptySlotIdxs(zone) {
    var out = [];
    zone.slots.forEach(function (s, i) { if (!s.owner) out.push(i); });
    return out;
  }

  // Form a majority if a player has reached the threshold (locks & scores).
  function evalZone(state, zoneId) {
    var zm = S.zoneMeta(zoneId), zone = state.zones[zoneId];
    if (zone.majorityBy) return;
    var c = zoneCounts(state, zoneId);
    for (var pid in c) {
      if (c[pid] >= zm.majority) {
        zone.majorityBy = pid;
        // flip exactly `majority` of this player's voters to party side & lock them.
        var flipped = 0;
        zone.slots.forEach(function (s) {
          if (s.owner === pid && flipped < zm.majority) { s.flipped = true; s.fixed = true; flipped++; }
        });
        var pl = playerById(state, pid);
        pl.score += zm.majority;
        markProgress(state);
        log(state, '🏛️ ' + pl.name + ' seizes a majority in ' + zm.name + ' (+' + zm.majority + ' points).');
        return;
      }
    }
  }

  function allZonesDecided(state) {
    return S.ZONES.every(function (z) { return state.zones[z.id].majorityBy; });
  }

  // The election runs until voters run out, all zones decide, or play stalls.
  function supplyExhausted(state) {
    return state.voterDeck.length === 0 && state.voterMarket.length === 0;
  }
  function stalled(state) {
    return (state.turnNumber - state.lastProgressTurn) > state.players.length * 3;
  }
  function shouldEnd(state) {
    return allZonesDecided(state) || supplyExhausted(state) || stalled(state);
  }
  function markProgress(state) { state.lastProgressTurn = state.turnNumber; }

  /* ---- misc ----------------------------------------------------------- */
  function playerById(state, id) { return state.players.find(function (p) { return p.id === id; }); }
  S.playerById = playerById;
  function current(state) { return state.players[state.order[state.turnIndex]]; }
  S.current = current;
  function log(state, msg) { state.log.push({ t: state.turnNumber, msg: msg }); return msg; }
  S.log = log;

  /* ==================================================================== *
   * CREATE GAME
   * ==================================================================== */
  S.createGame = function (opts) {
    opts = opts || {};
    var seed = opts.seed != null ? opts.seed : Math.floor(Math.random() * 1e9);
    var rng = makeRNG(seed);

    var players = (opts.players || []).map(function (cfg, i) {
      var res = emptyRes();
      S.RESOURCES.forEach(function (r) { res[r.key] = CONFIG.startResources; });
      return {
        id: 'P' + (i + 1),
        name: cfg.name || ('Player ' + (i + 1)),
        color: cfg.color || S.PLAYER_COLORS[i % S.PLAYER_COLORS.length].hex,
        isAI: !!cfg.isAI,
        resources: res,
        platform: { capitalist: [], supremo: [], showstopper: [], idealist: [] },
        conspiracies: [],
        score: 0,            // total majority points won
        gerryUsed: 0,
        blockGerry: false,   // set by Red Tape
        powersUsed: {},      // per-turn active-power lock
      };
    });

    // Build zones with slot arrays + volatile markers.
    var zones = {};
    S.ZONES.forEach(function (z) {
      var slots = [];
      for (var i = 0; i < z.total; i++) {
        slots.push({ owner: null, volatile: z.volatile.indexOf(i) >= 0, fixed: false, flipped: false });
      }
      zones[z.id] = { id: z.id, slots: slots, majorityBy: null };
    });

    // Decks.
    var voterDeck = shuffle(S.buildVoterDeck(), rng);
    var ideologyDeck = shuffle(S.IDEOLOGY_CARDS.map(function (c) { return c; }), rng);
    var conspiracyDeck = shuffle(S.CONSPIRACY_CARDS.map(function (c) { return c; }), rng);
    var headlineDeck = shuffle(S.HEADLINES.map(function (h) { return h; }), rng);

    var market = [];
    for (var m = 0; m < CONFIG.marketSize && voterDeck.length; m++) market.push(voterDeck.pop());

    var state = {
      seed: seed, rng: rng,
      phase: 'election',
      players: players,
      reserve: { funds: 200, clout: 200, media: 200, trust: 200 },
      zones: zones,
      voterDeck: voterDeck,
      voterMarket: market,
      ideologyDeck: ideologyDeck, ideologyDiscard: [],
      conspiracyDeck: conspiracyDeck,
      headlineDeck: headlineDeck, headlineLog: [],
      order: players.map(function (_, i) { return i; }),
      turnIndex: 0, turnNumber: 0, round: 0,
      lastProgressTurn: 0,
      ap: 0,
      pendingIdeology: null,   // {card} drawn for the current player to answer
      pendingHeadlines: [],    // [{playerId, zoneId}]
      election: { votes: {}, done: false },
      winner: null,
      log: [],
    };

    log(state, '🗳️ A national election begins — ' + players.length + ' candidates across 9 zones.');
    log(state, 'First, vote for who goes first (you cannot vote for yourself).');
    return state;
  };

  /* ==================================================================== *
   * ELECTION (first player)
   * ==================================================================== */
  function tallyElection(votes) {
    var tally = {};
    for (var voter in votes) { var t = votes[voter]; tally[t] = (tally[t] || 0) + 1; }
    var best = null, bestN = -1, tie = false;
    for (var pid in tally) {
      if (tally[pid] > bestN) { bestN = tally[pid]; best = pid; tie = false; }
      else if (tally[pid] === bestN) tie = true;
    }
    return { winner: best, tie: tie, tally: tally };
  }

  S.submitElection = function (state, votes) {
    if (state.phase !== 'election') return { ok: false, error: 'Not in election.' };
    state.election.votes = votes;
    var r = tallyElection(votes);
    if (r.tie || !r.winner) {
      log(state, '🤝 The vote is tied — a re-vote is needed.');
      return { ok: false, tie: true, error: 'Tied vote — vote again.' };
    }
    beginMain(state, r.winner);
    return { ok: true, firstPlayer: r.winner };
  };

  // Convenience for all-AI / quick start: everyone votes for a random rival.
  S.autoElection = function (state) {
    var votes = {};
    state.players.forEach(function (p) {
      var others = state.players.filter(function (o) { return o.id !== p.id; });
      votes[p.id] = others[Math.floor(state.rng() * others.length)].id;
    });
    var r = tallyElection(votes);
    var winner = r.winner;
    if (r.tie || !winner) winner = state.players[Math.floor(state.rng() * state.players.length)].id;
    state.election.votes = votes;
    beginMain(state, winner);
    return winner;
  };

  function beginMain(state, firstPlayerId) {
    var startIdx = state.players.findIndex(function (p) { return p.id === firstPlayerId; });
    // turn order starts from the elected first player.
    state.order = [];
    for (var i = 0; i < state.players.length; i++) state.order.push((startIdx + i) % state.players.length);
    state.turnIndex = 0;
    state.phase = 'main';
    state.election.done = true;
    log(state, '🎖️ ' + state.players[startIdx].name + ' is elected to move first.');
    startTurn(state);
  }

  /* ==================================================================== *
   * TURN LIFECYCLE
   * ==================================================================== */
  function startTurn(state) {
    var p = current(state);
    state.turnNumber++;
    if (state.turnIndex === 0) state.round++;
    state.ap = CONFIG.apPerTurn;
    p.gerryUsed = 0;
    p.powersUsed = {};

    // 1) Income from the platform (every 2 cards of an ideologue → 1 resource).
    var inc = incomeFor(p);
    var got = [];
    S.RESOURCES.forEach(function (r) { if (inc[r.key]) got.push(inc[r.key] + ' ' + r.icon); });
    if (got.length) { grantFromReserve(state, p, inc); }

    // 2) Draw an ideology question for this player to answer.
    if (!state.ideologyDeck.length) { state.ideologyDeck = shuffle(state.ideologyDiscard, state.rng); state.ideologyDiscard = []; }
    state.pendingIdeology = state.ideologyDeck.length ? { card: state.ideologyDeck.pop() } : null;

    log(state, '▶️ ' + p.name + "'s turn (round " + state.round + ')' + (got.length ? ' — income ' + got.join(' ') : '') + '.');
  }
  S.startTurn = startTurn;

  S.endTurn = function (state) {
    if (state.phase !== 'main') return { ok: false, error: 'Game not running.' };
    var p = current(state);

    // Resolve headlines for any volatile voters this player triggered.
    resolveHeadlines(state, p);

    // Unanswered ideology card is discarded.
    if (state.pendingIdeology) { state.ideologyDiscard.push(state.pendingIdeology.card); state.pendingIdeology = null; }

    // Clear one-shot block flags belonging to the next player as their turn starts.
    if (shouldEnd(state)) return finishGame(state);

    state.turnIndex = (state.turnIndex + 1) % state.order.length;
    var next = current(state);
    if (next.blockGerry) { /* consumed at start of their turn below */ }
    startTurn(state);
    // The just-started player's gerry block is cleared after this turn begins.
    if (next.blockGerry) { next.blockGerry = false; log(state, '⛓️ ' + next.name + ' is tangled in red tape — no gerrymander this turn.'); next._gerryBlocked = true; }
    else next._gerryBlocked = false;
    return { ok: true };
  };

  function resolveHeadlines(state, p) {
    if (!state.pendingHeadlines.length) return;
    state.pendingHeadlines.forEach(function (ph) {
      if (ph.playerId !== p.id) return;
      if (!state.headlineDeck.length) state.headlineDeck = shuffle(S.HEADLINES.map(function (h) { return h; }), state.rng);
      var h = state.headlineDeck.pop();
      applyHeadline(state, p, h);
      state.headlineLog.push({ player: p.id, headline: h });
      log(state, '📰 HEADLINE for ' + p.name + ': ' + h.text);
    });
    state.pendingHeadlines = state.pendingHeadlines.filter(function (ph) { return ph.playerId !== p.id; });
  }

  function applyHeadline(state, p, h) {
    switch (h.effect) {
      case 'gain2': grantFromReserve(state, p, bestNeed(p, 2)); break;
      case 'media2': grantFromReserve(state, p, { media: 2 }); break;
      case 'lose3': loseResources(state, p, 3); break;
      case 'lose2rand': loseRandom(state, p, 2); break;
      case 'taxidg': loseTop(state, p, 1); break;
    }
  }

  /* ==================================================================== *
   * ACTION — answer ideology card
   * ==================================================================== */
  S.answerIdeology = function (state, choice) {
    if (state.phase !== 'main') return { ok: false, error: 'Game not running.' };
    if (!state.pendingIdeology) return { ok: false, error: 'No question to answer.' };
    if (state.ap < 1) return { ok: false, error: 'No actions left.' };
    var p = current(state);
    var card = state.pendingIdeology.card;
    var side = choice === 'b' ? card.b : card.a;

    p.platform[side.idg].push(card);
    grantFromReserve(state, p, side.res);
    state.ap--;
    state.pendingIdeology = null;

    var idg = S.idgMeta(side.idg);
    var lvl = idgLevel(p, side.idg);
    var msg = '🧠 ' + p.name + ' answers “' + card.q + '” → ' + idg.name + ' (now level ' + lvl + ')';
    var unlocked = idg.powers[lvl];
    if (unlocked) msg += ' — unlocks ' + unlocked.name + '!';
    log(state, msg);
    return { ok: true, side: side, level: lvl, unlocked: unlocked || null };
  };

  /* ==================================================================== *
   * ACTION — buy & place a voter card
   * ==================================================================== */
  S.voterCost = function (state, p, card) {
    var cost = Object.assign({}, card.cost);
    if (hasPower(p, 'idealist', 3)) { // Helping Hands: -2 total
      var reduce = 2;
      S.RESOURCES.forEach(function (r) {
        while (reduce > 0 && cost[r.key]) { cost[r.key]--; reduce--; }
      });
      Object.keys(cost).forEach(function (k) { if (!cost[k]) delete cost[k]; });
    }
    return cost;
  };
  S.voterSize = function (p, card) {
    return card.size + (hasPower(p, 'showstopper', 3) ? 1 : 0); // Going Viral: +1 voter
  };

  S.buyVoter = function (state, marketIndex, zoneId) {
    if (state.phase !== 'main') return { ok: false, error: 'Game not running.' };
    if (state.ap < 1) return { ok: false, error: 'No actions left.' };
    var card = state.voterMarket[marketIndex];
    if (!card) return { ok: false, error: 'No such voter card.' };
    var zone = state.zones[zoneId];
    if (!zone) return { ok: false, error: 'No such zone.' };
    if (zone.majorityBy) return { ok: false, error: 'That zone is already decided.' };

    var p = current(state);
    var cost = S.voterCost(state, p, card);
    if (!canAfford(p, cost)) return { ok: false, error: 'You cannot afford that voter card.' };
    var size = S.voterSize(p, card);
    var empties = emptySlotIdxs(zone);
    if (empties.length < size) return { ok: false, error: 'Not enough room in ' + S.zoneMeta(zoneId).name + ' for all ' + size + ' voters.' };

    payToReserve(state, p, cost);
    var placedVolatile = false;
    for (var i = 0; i < size; i++) {
      var idx = empties[i], slot = zone.slots[idx];
      slot.owner = p.id; slot.flipped = false;
      if (slot.volatile) { slot.fixed = true; placedVolatile = true; }
    }
    if (placedVolatile) state.pendingHeadlines.push({ playerId: p.id, zoneId: zoneId });

    // replace market card
    state.voterMarket.splice(marketIndex, 1);
    if (state.voterDeck.length) state.voterMarket.push(state.voterDeck.pop());

    markProgress(state);
    evalZone(state, zoneId);
    state.ap--;
    log(state, '🪧 ' + p.name + ' wins ' + size + ' voter' + (size > 1 ? 's' : '') + ' in ' + S.zoneMeta(zoneId).name +
      (placedVolatile ? ' — and steps into a VOLATILE area! 😬' : '') + '.');
    if (shouldEnd(state)) finishGame(state);
    return { ok: true };
  };

  /* ==================================================================== *
   * ACTION — gerrymander (free, once/turn; twice with Election Fever)
   * ==================================================================== */
  S.gerryLimit = function (p) { return hasPower(p, 'showstopper', 5) ? 2 : 1; };

  S.canGerryFrom = function (state, p, zoneId) {
    // You may gerrymander voters out of a zone where you are the strict leader.
    return zoneLeader(state, zoneId) === p.id && !state.zones[zoneId].majorityBy;
  };

  S.gerrymander = function (state, fromZoneId, slotIdx, toZoneId) {
    if (state.phase !== 'main') return { ok: false, error: 'Game not running.' };
    var p = current(state);
    if (p._gerryBlocked) return { ok: false, error: 'Red tape blocks your gerrymander this turn.' };
    if (p.gerryUsed >= S.gerryLimit(p)) return { ok: false, error: 'No gerrymander left this turn.' };
    var from = state.zones[fromZoneId], to = state.zones[toZoneId];
    if (!from || !to) return { ok: false, error: 'Bad zones.' };
    if (S.zoneMeta(fromZoneId).adj.indexOf(toZoneId) < 0) return { ok: false, error: 'Zones are not adjacent.' };
    if (to.majorityBy) return { ok: false, error: 'Target zone already decided.' };
    if (!S.canGerryFrom(state, p, fromZoneId)) return { ok: false, error: 'You need a clear lead in the source zone to gerrymander it.' };
    var slot = from.slots[slotIdx];
    if (!slot || !slot.owner) return { ok: false, error: 'No voter there.' };
    if (slot.fixed) return { ok: false, error: 'That voter is locked (majority or volatile).' };
    var dest = emptySlotIdxs(to);
    if (!dest.length) return { ok: false, error: 'No room in the target zone.' };

    var movedOwner = slot.owner;
    var di = dest[0], dslot = to.slots[di];
    dslot.owner = movedOwner; dslot.flipped = false;
    slot.owner = null; slot.flipped = false;
    if (dslot.volatile) { dslot.fixed = true; state.pendingHeadlines.push({ playerId: movedOwner, zoneId: toZoneId }); }

    p.gerryUsed++;
    evalZone(state, toZoneId);
    log(state, '🗺️ ' + p.name + ' gerrymanders a voter from ' + S.zoneMeta(fromZoneId).name + ' into ' + S.zoneMeta(toZoneId).name + '.');
    if (shouldEnd(state)) finishGame(state);
    return { ok: true };
  };

  /* ==================================================================== *
   * ACTION — trade with the reserve (exchange)
   * ==================================================================== */
  S.tradeReserve = function (state, giveKey, getKey) {
    if (state.ap < 1) return { ok: false, error: 'No actions left.' };
    var p = current(state);
    if (giveKey === getKey) return { ok: false, error: 'Pick two different resources.' };
    var rate = hasPower(p, 'capitalist', 3) ? 1 : 2; // Prospecting: 1→2 (give 1 get 2). Base: give 2 get 1.
    var gain = hasPower(p, 'capitalist', 3) ? 2 : 1;
    if ((p.resources[giveKey] || 0) < rate) return { ok: false, error: 'Not enough ' + S.resMeta(giveKey).name + '.' };
    p.resources[giveKey] -= rate; state.reserve[giveKey] += rate;
    grantFromReserve(state, p, (function () { var o = {}; o[getKey] = gain; return o; })());
    state.ap--;
    log(state, '🔁 ' + p.name + ' trades ' + rate + ' ' + S.resMeta(giveKey).icon + ' → ' + gain + ' ' + S.resMeta(getKey).icon + '.');
    return { ok: true };
  };

  /* ==================================================================== *
   * CONSPIRACY — buy (costs 1 AP) & play (free)
   * ==================================================================== */
  S.buyConspiracy = function (state) {
    if (state.ap < 1) return { ok: false, error: 'No actions left.' };
    var p = current(state);
    if (p.conspiracies.length >= CONFIG.conspiracyHandMax) return { ok: false, error: 'Conspiracy hand is full.' };
    if (!state.conspiracyDeck.length) return { ok: false, error: 'No conspiracies left.' };
    var card = state.conspiracyDeck[state.conspiracyDeck.length - 1];
    if (totalRes(p) < card.cost) return { ok: false, error: 'You cannot afford the conspiracy (' + card.cost + ').' };
    payAny(state, p, card.cost);
    state.conspiracyDeck.pop();
    p.conspiracies.push(card);
    state.ap--;
    log(state, '🕵️ ' + p.name + ' buys a conspiracy card.');
    return { ok: true, card: card };
  };

  S.playConspiracy = function (state, handIdx, args) {
    var p = current(state);
    var card = p.conspiracies[handIdx];
    if (!card) return { ok: false, error: 'No such card.' };
    var res = applyConspiracy(state, p, card, args || {});
    if (!res.ok) return res;
    p.conspiracies.splice(handIdx, 1);
    log(state, '💥 ' + p.name + ' plays ' + card.name + ' — ' + card.desc);
    if (shouldEnd(state)) finishGame(state);
    return { ok: true };
  };

  function applyConspiracy(state, p, card, args) {
    switch (card.effect) {
      case 'steal2': return snatchFromRichest(state, p, 2);
      case 'gain3': grantFromReserve(state, p, bestNeed(p, 3)); return { ok: true };
      case 'drain': state.players.forEach(function (o) { if (o.id !== p.id) loseRandom(state, o, 1); }); return { ok: true };
      case 'blockgerry': {
        var t = richestRival(state, p); if (t) t.blockGerry = true; return { ok: true };
      }
      case 'refresh': {
        while (state.voterMarket.length) state.voterDeck.unshift(state.voterMarket.pop());
        shuffle(state.voterDeck, state.rng);
        for (var m = 0; m < CONFIG.marketSize && state.voterDeck.length; m++) state.voterMarket.push(state.voterDeck.pop());
        return { ok: true };
      }
      case 'evict1': return evictVoters(state, p, 1, args);
      case 'convert1': return convertVoters(state, p, 1, args);
      case 'freevoter': {
        if (!args.zoneId) return { ok: false, error: 'Pick a zone for the free voter.' };
        var zone = state.zones[args.zoneId];
        if (!zone || zone.majorityBy) return { ok: false, error: 'Cannot place there.' };
        var e = emptySlotIdxs(zone); if (!e.length) return { ok: false, error: 'No room.' };
        var slot = zone.slots[e[0]]; slot.owner = p.id;
        if (slot.volatile) { slot.fixed = true; state.pendingHeadlines.push({ playerId: p.id, zoneId: args.zoneId }); }
        evalZone(state, args.zoneId);
        return { ok: true };
      }
    }
    return { ok: false, error: 'Unknown conspiracy.' };
  }

  /* ==================================================================== *
   * POWERS — active abilities at levels 3/5 (once per turn each)
   * ==================================================================== */
  S.usePower = function (state, idgKey, level, args) {
    var p = current(state);
    if (!hasPower(p, idgKey, level)) return { ok: false, error: 'Power not unlocked.' };
    var lockKey = idgKey + level;
    if (p.powersUsed[lockKey]) return { ok: false, error: 'Already used this turn.' };
    var res = runPower(state, p, idgKey, level, args || {});
    if (!res.ok) return res;
    p.powersUsed[lockKey] = true;
    if (shouldEnd(state)) finishGame(state);
    return res;
  };

  function runPower(state, p, idgKey, level, args) {
    // Supremo L3 Donations — snatch 2 resources
    if (idgKey === 'supremo' && level === 3) return snatchFromRichest(state, p, 2);
    // Supremo L5 Payback — discard up to 2 rival voters
    if (idgKey === 'supremo' && level === 5) return evictVoters(state, p, 2, args);
    // Capitalist L5 Breaking Ground — evict up to 3 voters
    if (idgKey === 'capitalist' && level === 5) return evictVoters(state, p, 3, args);
    // Idealist L5 Tough Love — convert up to 2 rival voters
    if (idgKey === 'idealist' && level === 5) return convertVoters(state, p, 2, args);
    // Passive powers have no active use.
    return { ok: false, error: 'That power is passive (auto-applied).' };
  }

  /* ---- shared power/conspiracy mechanics ----------------------------- */
  function evictVoters(state, p, n, args) {
    // args.targets = [{zoneId, slotIdx}], must be unlocked rival (or any) voters.
    var targets = (args.targets || []).slice(0, n);
    if (!targets.length) return { ok: false, error: 'Select voter(s) to evict.' };
    var done = 0;
    targets.forEach(function (t) {
      var zone = state.zones[t.zoneId]; if (!zone || zone.majorityBy) return;
      var slot = zone.slots[t.slotIdx]; if (!slot || !slot.owner || slot.fixed) return;
      slot.owner = null; slot.flipped = false; done++;
    });
    if (!done) return { ok: false, error: 'No valid (unlocked) voters to evict.' };
    return { ok: true, evicted: done };
  }
  function convertVoters(state, p, n, args) {
    var targets = (args.targets || []).slice(0, n);
    if (!targets.length) return { ok: false, error: 'Select rival voter(s) to convert.' };
    var done = 0;
    targets.forEach(function (t) {
      var zone = state.zones[t.zoneId]; if (!zone || zone.majorityBy) return;
      var slot = zone.slots[t.slotIdx]; if (!slot || !slot.owner || slot.fixed || slot.owner === p.id) return;
      slot.owner = p.id; done++;
      if (slot.volatile) { slot.fixed = true; state.pendingHeadlines.push({ playerId: p.id, zoneId: t.zoneId }); }
      evalZone(state, t.zoneId);
    });
    if (!done) return { ok: false, error: 'No valid rival voters to convert.' };
    return { ok: true, converted: done };
  }
  function snatchFromRichest(state, p, n) {
    var t = richestRival(state, p);
    if (!t || totalRes(t) === 0) return { ok: false, error: 'No rival has resources to snatch.' };
    for (var i = 0; i < n; i++) {
      var best = null;
      S.RESOURCES.forEach(function (r) { if (t.resources[r.key] > 0 && (!best || t.resources[r.key] > t.resources[best])) best = r.key; });
      if (best == null) break;
      t.resources[best]--; p.resources[best]++;
    }
    trimToCap(state, p);
    return { ok: true };
  }
  function richestRival(state, p) {
    var best = null;
    state.players.forEach(function (o) { if (o.id !== p.id && (!best || totalRes(o) > totalRes(best))) best = o; });
    return best;
  }

  /* ---- resource loss helpers ----------------------------------------- */
  function loseResources(state, p, n) { for (var i = 0; i < n; i++) loseTop(state, p, 1); }
  function loseTop(state, p, n) {
    for (var i = 0; i < n; i++) {
      var best = null;
      S.RESOURCES.forEach(function (r) { if (p.resources[r.key] > 0 && (!best || p.resources[r.key] > p.resources[best])) best = r.key; });
      if (best == null) return;
      p.resources[best]--; state.reserve[best]++;
    }
  }
  function loseRandom(state, p, n) {
    for (var i = 0; i < n; i++) {
      var have = S.RESOURCES.filter(function (r) { return p.resources[r.key] > 0; });
      if (!have.length) return;
      var pick = have[Math.floor(state.rng() * have.length)].key;
      p.resources[pick]--; state.reserve[pick]++;
    }
  }
  function bestNeed(p, n) { // grant the player their lowest resources (round it out)
    var out = emptyRes();
    for (var i = 0; i < n; i++) {
      var low = null;
      S.RESOURCES.forEach(function (r) { if (low == null || (p.resources[r.key] + out[r.key]) < (p.resources[low] + out[low])) low = r.key; });
      out[low]++;
    }
    return out;
  }
  function payAny(state, p, amount) {
    // Spend `amount` total resources, taking from the most abundant first.
    for (var i = 0; i < amount; i++) {
      var best = null;
      S.RESOURCES.forEach(function (r) { if (p.resources[r.key] > 0 && (!best || p.resources[r.key] > p.resources[best])) best = r.key; });
      if (best == null) break;
      p.resources[best]--; state.reserve[best]++;
    }
  }

  /* ==================================================================== *
   * END / SCORING
   * ==================================================================== */
  function finishGame(state) {
    if (state.phase === 'ended') return { ok: true };
    state.phase = 'ended';
    var ranked = state.players.slice().sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return boardVoters(state, b.id) - boardVoters(state, a.id);
    });
    state.winner = ranked[0].id;
    log(state, '🏆 The election is decided! ' + ranked[0].name + ' wins with ' + ranked[0].score + ' majority points.');
    return { ok: true };
  }
  S.finishGame = finishGame;

  function boardVoters(state, pid) {
    var n = 0;
    S.ZONES.forEach(function (z) { state.zones[z.id].slots.forEach(function (s) { if (s.owner === pid) n++; }); });
    return n;
  }
  S.boardVoters = boardVoters;

  // Live standings (for UI): score + provisional leads in undecided zones.
  S.standings = function (state) {
    return state.players.map(function (p) {
      return { id: p.id, name: p.name, color: p.color, score: p.score, voters: boardVoters(state, p.id) };
    }).sort(function (a, b) { return b.score - a.score || b.voters - a.voters; });
  };

})(window.SHASN);
