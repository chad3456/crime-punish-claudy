/*
 * SHASN — Digital Edition
 * ui.js · rendering & interaction (vanilla DOM, event-delegated)
 */
(function (S) {
  'use strict';

  var App = {
    state: null,
    view: 'setup',          // setup | election | play | ended
    mode: null,             // interaction mode (place / gerry / target)
    setup: { players: [{ name: 'You', ai: false }, { name: 'Red Bot', ai: true }, { name: 'Blue Bot', ai: true }], seed: '' },
    aiTimer: null,
    revealed: null,         // last revealed ideology answer (for flash)
  };
  S.App = App;

  /* ---------------------------------------------------------------- *
   * tiny helpers
   * ---------------------------------------------------------------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function el(id) { return document.getElementById(id); }
  function root() { return el('app'); }
  function setHTML(html) { root().innerHTML = html; }
  function rcolor(p) { return p.color; }
  function resChip(key, n, big) {
    var r = S.resMeta(key);
    return '<span class="res ' + (big ? 'big' : '') + '" style="--rc:' + r.color + '" title="' + r.name + '">' +
      '<span class="ri">' + r.icon + '</span>' + (n != null ? '<b>' + n + '</b>' : '') + '</span>';
  }
  function costRow(cost) {
    return S.RESOURCES.filter(function (r) { return cost[r.key]; }).map(function (r) {
      return '<span class="res sm" style="--rc:' + r.color + '"><span class="ri">' + r.icon + '</span><b>' + cost[r.key] + '</b></span>';
    }).join('');
  }
  function toast(msg, kind) {
    var t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.innerHTML = msg;
    el('toasts').appendChild(t);
    setTimeout(function () { t.classList.add('show'); }, 10);
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, 2600);
  }

  /* ================================================================ *
   * BOOT + event delegation
   * ================================================================ */
  S.boot = function () {
    if (!el('toasts')) { var d = document.createElement('div'); d.id = 'toasts'; document.body.appendChild(d); }
    document.body.addEventListener('click', onClick);
    document.body.addEventListener('change', onChange);
    document.body.addEventListener('input', onInput);
    render();
  };

  function dsOf(t) {
    var el = t.closest('[data-act]'); if (!el) return null;
    var d = { act: el.getAttribute('data-act') };
    ['z', 'm', 'i', 'k', 'g', 's', 'l', 'side', 'pid'].forEach(function (k) {
      if (el.hasAttribute('data-' + k)) d[k] = el.getAttribute('data-' + k);
    });
    return d;
  }

  function onChange(e) {
    var t = e.target;
    if (t.matches('[data-setup]')) handleSetupChange(t);
  }
  function onInput(e) {
    var t = e.target;
    if (t.id === 'seed') App.setup.seed = t.value;
  }

  function onClick(e) {
    var d = dsOf(e.target);
    if (!d) return;
    var st = App.state;
    switch (d.act) {
      /* setup */
      case 'add-player': if (App.setup.players.length < 5) { App.setup.players.push({ name: 'Bot ' + (App.setup.players.length + 1), ai: true }); render(); } return;
      case 'rm-player': App.setup.players.splice(+d.i, 1); render(); return;
      case 'toggle-ai': App.setup.players[+d.i].ai = !App.setup.players[+d.i].ai; render(); return;
      case 'set-color': App.setup.players[+d.i].colorKey = d.k; render(); return;
      case 'start-game': startGame(false); return;
      case 'simulate': startGame(true); return;

      /* election */
      case 'vote': castVote(d.pid); return;

      /* play */
      case 'answer': doAnswer(d.side); return;
      case 'pick-market': enterPlace(+d.m); return;
      case 'zone-click': onZoneClick(d.z); return;
      case 'slot-click': onSlotClick(d.z, +d.s); return;
      case 'cancel-mode': App.mode = null; render(); return;
      case 'gerry-start': App.mode = { type: 'gerry', stage: 'from' }; render(); return;
      case 'trade': doTrade(d.g, d.k); return;
      case 'buy-consp': { var r = S.buyConspiracy(st); flash(r); return; }
      case 'play-consp': playConspiracy(+d.i); return;
      case 'use-power': enterPower(d.k, +d.l); return;
      case 'confirm-targets': confirmTargets(); return;
      case 'end-turn': endHumanTurn(); return;
      case 'new-game': App.view = 'setup'; App.state = null; App.mode = null; render(); return;
      case 'toggle-trade': App.showTrade = !App.showTrade; render(); return;
    }
  }

  function flash(r) {
    if (r && r.ok === false) toast('⚠️ ' + r.error, 'bad');
    render();
  }

  /* ================================================================ *
   * SETUP
   * ================================================================ */
  function handleSetupChange(t) {
    var i = +t.getAttribute('data-i');
    if (t.getAttribute('data-setup') === 'name') App.setup.players[i].name = t.value;
  }

  function startGame(simulate) {
    var ps = App.setup.players;
    if (ps.length < 2) { toast('Need at least 2 candidates.', 'bad'); return; }
    var used = {};
    var players = ps.map(function (p, i) {
      var ck = p.colorKey || S.PLAYER_COLORS[i % S.PLAYER_COLORS.length].key;
      var color = (S.PLAYER_COLORS.find(function (c) { return c.key === ck; }) || S.PLAYER_COLORS[i]).hex;
      return { name: p.name || ('Player ' + (i + 1)), color: color, isAI: simulate ? true : p.ai };
    });
    var seed = App.setup.seed !== '' ? (parseInt(App.setup.seed, 10) || hashStr(App.setup.seed)) : undefined;
    App.state = S.createGame({ players: players, seed: seed });
    App.mode = null;
    if (simulate) {
      S.autoElection(App.state);
      App.view = 'play';
      render();
      runSimulation();
    } else {
      App.view = 'election';
      render();
      maybeAutoVotes();
    }
  }
  function hashStr(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h >>> 0; }

  /* ================================================================ *
   * ELECTION (vote first player)
   * ================================================================ */
  function maybeAutoVotes() {
    // AI players auto-vote immediately; we keep human votes pending.
    var st = App.state;
    st._votes = st._votes || {};
    st.players.forEach(function (p) {
      if (p.isAI && !st._votes[p.id]) {
        var others = st.players.filter(function (o) { return o.id !== p.id; });
        st._votes[p.id] = others[Math.floor(st.rng() * others.length)].id;
      }
    });
    render();
  }
  function castVote(targetId) {
    var st = App.state;
    var human = st.players.find(function (p) { return !p.isAI; });
    if (!human) return;
    st._votes[human.id] = targetId;
    var r = S.submitElection(st, st._votes);
    if (!r.ok && r.tie) {
      toast('Tied vote — everyone votes again.', '');
      st._votes = {}; maybeAutoVotes(); return;
    }
    App.view = 'play';
    render();
    advanceAI();
  }

  /* ================================================================ *
   * PLAY — actions
   * ================================================================ */
  function humanTurn() {
    var st = App.state;
    return st && st.phase === 'main' && !S.current(st).isAI;
  }

  function doAnswer(side) {
    var r = S.answerIdeology(App.state, side);
    if (!r.ok) { toast('⚠️ ' + r.error, 'bad'); return; }
    var idg = S.idgMeta(r.side.idg);
    var gained = S.RESOURCES.filter(function (x) { return r.side.res[x.key]; })
      .map(function (x) { return r.side.res[x.key] + ' ' + x.icon; }).join(' ');
    toast('Levelled <b>' + idg.name + '</b> → ' + gained + (r.unlocked ? ' · unlocked <b>' + r.unlocked.name + '</b>!' : ''), 'good');
    render();
  }

  function enterPlace(marketIndex) {
    if (!humanTurn()) return;
    var st = App.state, p = S.current(st), card = st.voterMarket[marketIndex];
    var cost = S.voterCost(st, p, card);
    if (S.totalRes(p) < 1 || !affordable(p, cost)) { toast('You cannot afford that voter card.', 'bad'); return; }
    if (st.ap < 1) { toast('No actions left this turn.', 'bad'); return; }
    App.mode = { type: 'place', marketIndex: marketIndex, size: S.voterSize(p, card) };
    render();
  }
  function affordable(p, cost) { for (var k in cost) if ((p.resources[k] || 0) < cost[k]) return false; return true; }

  function onZoneClick(zoneId) {
    var st = App.state, m = App.mode;
    if (!m) return;
    if (m.type === 'place') {
      var r = S.buyVoter(st, m.marketIndex, zoneId);
      if (!r.ok) { toast('⚠️ ' + r.error, 'bad'); return; }
      App.mode = null; render(); checkEnd();
    } else if (m.type === 'gerry') {
      if (m.stage === 'from') {
        if (!S.canGerryFrom(st, S.current(st), zoneId)) { toast('You need a clear lead in that zone to gerrymander it.', 'bad'); return; }
        m.from = zoneId; m.stage = 'slot'; render();
      } else if (m.stage === 'to') {
        var gr = S.gerrymander(st, m.from, m.slotIdx, zoneId);
        if (!gr.ok) { toast('⚠️ ' + gr.error, 'bad'); return; }
        App.mode = null; render(); checkEnd();
      }
    } else if (m.type === 'freevoter') {
      var fr = S.playConspiracy(st, m.handIdx, { zoneId: zoneId });
      if (!fr.ok) { toast('⚠️ ' + fr.error, 'bad'); return; }
      App.mode = null; render(); checkEnd();
    }
  }

  function onSlotClick(zoneId, slotIdx) {
    var st = App.state, m = App.mode;
    if (!m) return;
    var slot = st.zones[zoneId].slots[slotIdx];
    if (m.type === 'gerry' && m.stage === 'slot') {
      if (!slot.owner || slot.fixed) { toast('Pick an unlocked voter to move.', 'bad'); return; }
      m.slotIdx = slotIdx; m.stage = 'to'; render();
    } else if (m.type === 'target') {
      if (!slot.owner || slot.fixed) { toast('Pick a valid voter.', 'bad'); return; }
      if (m.purpose === 'convert' && slot.owner === S.current(st).id) { toast('Pick a RIVAL voter.', 'bad'); return; }
      var key = zoneId + ':' + slotIdx;
      var exists = m.targets.findIndex(function (x) { return x.zoneId === zoneId && x.slotIdx === slotIdx; });
      if (exists >= 0) m.targets.splice(exists, 1);
      else if (m.targets.length < m.need) m.targets.push({ zoneId: zoneId, slotIdx: slotIdx });
      render();
    } else if (m.type === 'place') {
      onZoneClick(zoneId);
    }
  }

  function enterPower(idgKey, level) {
    var st = App.state, p = S.current(st);
    if (!S.hasPower(p, idgKey, level)) return;
    // Active targeted powers
    if ((idgKey === 'capitalist' && level === 5) || (idgKey === 'supremo' && level === 5)) {
      App.mode = { type: 'target', purpose: 'evict', need: idgKey === 'capitalist' ? 3 : 2, targets: [], power: { idgKey: idgKey, level: level } };
      render(); return;
    }
    if (idgKey === 'idealist' && level === 5) {
      App.mode = { type: 'target', purpose: 'convert', need: 2, targets: [], power: { idgKey: idgKey, level: level } };
      render(); return;
    }
    if (idgKey === 'supremo' && level === 3) {
      var r = S.usePower(st, 'supremo', 3, {}); flash(r); return;
    }
    toast('That power is passive — it applies automatically.', '');
  }

  function confirmTargets() {
    var st = App.state, m = App.mode;
    if (!m || m.type !== 'target') return;
    if (!m.targets.length) { toast('Select at least one voter.', 'bad'); return; }
    var r;
    if (m.power) r = S.usePower(st, m.power.idgKey, m.power.level, { targets: m.targets });
    else r = S.playConspiracy(st, m.handIdx, { targets: m.targets });
    if (!r.ok) { toast('⚠️ ' + r.error, 'bad'); return; }
    App.mode = null; render(); checkEnd();
  }

  function doTrade(giveKey, getKey) {
    var r = S.tradeReserve(App.state, giveKey, getKey);
    flash(r);
  }

  function playConspiracy(handIdx) {
    var st = App.state, p = S.current(st), card = p.conspiracies[handIdx];
    if (!card) return;
    if (card.effect === 'evict1') { App.mode = { type: 'target', purpose: 'evict', need: 1, targets: [], handIdx: handIdx }; render(); return; }
    if (card.effect === 'convert1') { App.mode = { type: 'target', purpose: 'convert', need: 1, targets: [], handIdx: handIdx }; render(); return; }
    if (card.effect === 'freevoter') { App.mode = { type: 'freevoter', handIdx: handIdx }; render(); return; }
    var r = S.playConspiracy(st, handIdx, {});
    flash(r); checkEnd();
  }

  function endHumanTurn() {
    if (!humanTurn()) return;
    App.mode = null;
    var r = S.endTurn(App.state);
    render();
    if (checkEnd()) return;
    advanceAI();
  }

  function checkEnd() {
    if (App.state.phase === 'ended') { App.view = 'ended'; App.mode = null; render(); return true; }
    return false;
  }

  /* ---- AI driving ---- */
  function advanceAI() {
    var st = App.state;
    if (!st || st.phase !== 'main') { checkEnd(); return; }
    if (!S.current(st).isAI) { render(); return; }
    App.aiTimer = setTimeout(function () {
      S.AI.takeTurn(st);
      render();
      if (checkEnd()) return;
      advanceAI();
    }, 750);
  }
  function runSimulation() {
    var st = App.state;
    if (!st || st.phase !== 'main') { checkEnd(); return; }
    App.aiTimer = setTimeout(function () {
      S.AI.takeTurn(st); render();
      if (checkEnd()) return;
      runSimulation();
    }, 450);
  }

  /* ================================================================ *
   * RENDER
   * ================================================================ */
  S.render = render;
  function render() {
    if (App.view === 'setup') return renderSetup();
    if (App.view === 'election') return renderElection();
    if (App.view === 'ended') return renderEnded();
    return renderPlay();
  }

  function topbar(sub) {
    return '<header class="topbar"><div class="logo">SH<span>Ǝ</span>SHN</div>' +
      '<div class="tagline">Digital Edition</div><div class="sp"></div>' +
      '<div class="subbar">' + (sub || '') + '</div></header>';
  }

  /* ---- setup ---- */
  function renderSetup() {
    var rows = App.setup.players.map(function (p, i) {
      var ck = p.colorKey || S.PLAYER_COLORS[i % S.PLAYER_COLORS.length].key;
      var dots = S.PLAYER_COLORS.map(function (c) {
        return '<span class="cdot ' + (c.key === ck ? 'sel' : '') + '" data-act="set-color" data-i="' + i + '" data-k="' + c.key + '" style="background:' + c.hex + '"></span>';
      }).join('');
      return '<div class="prow">' +
        '<input class="pname" data-setup="name" data-i="' + i + '" value="' + esc(p.name) + '">' +
        '<div class="cpick">' + dots + '</div>' +
        '<button class="chip ' + (p.ai ? 'on' : '') + '" data-act="toggle-ai" data-i="' + i + '">' + (p.ai ? '🤖 Bot' : '🧑 Human') + '</button>' +
        (App.setup.players.length > 2 ? '<button class="xbtn" data-act="rm-player" data-i="' + i + '">✕</button>' : '<span class="xbtn"></span>') +
        '</div>';
    }).join('');

    setHTML(topbar('') +
      '<div class="wrap narrow">' +
      '<div class="hero">' +
      '<h1>Win the nation, one <span class="g">gerrymandered</span> zone at a time.</h1>' +
      '<p>Build a four-headed political platform, bankroll voters with four kinds of capital, seize majorities across 9 zones — and bury your rivals in conspiracies and headlines.</p>' +
      '</div>' +
      '<div class="panel">' +
      '<div class="phd">Candidates <span class="muted">(2–5)</span></div>' +
      '<div class="pbd">' + rows +
      (App.setup.players.length < 5 ? '<button class="btn ghost wide" data-act="add-player">+ Add candidate</button>' : '') +
      '<div class="setup-foot">' +
      '<label class="seed">Seed <input id="seed" value="' + esc(App.setup.seed) + '" placeholder="random"></label>' +
      '<div class="sp"></div>' +
      '<button class="btn ghost" data-act="simulate">▶ Simulate (all bots)</button>' +
      '<button class="btn primary" data-act="start-game">Begin election →</button>' +
      '</div></div></div>' +
      '<p class="muted center small">A faithful digital take on the board game <b>Shashn</b>. See <span class="kbd">HOW_TO_PLAY.md</span> for full rules.</p>' +
      '</div>');
  }

  /* ---- election ---- */
  function renderElection() {
    var st = App.state;
    var human = st.players.find(function (p) { return !p.isAI; });
    var youVoted = human && st._votes[human.id];
    var cards = st.players.map(function (p) {
      if (human && p.id === human.id) return '';
      return '<button class="votecard" data-act="vote" data-pid="' + p.id + '" style="--pc:' + p.color + '">' +
        '<span class="vc-dot"></span><span class="vc-name">' + esc(p.name) + '</span>' +
        (st._votes[p.id] ? '<span class="vc-note">voted</span>' : '') + '</button>';
    }).join('');
    setHTML(topbar('Electing the first mover') +
      '<div class="wrap narrow"><div class="panel">' +
      '<div class="phd">🗳️ Vote for who goes first</div>' +
      '<div class="pbd"><p class="muted">' + (human ? 'You cannot vote for yourself. Pick a rival to hand them the (dubious) honour of moving first.' : 'The bots are deciding…') + '</p>' +
      '<div class="votegrid">' + cards + '</div></div></div></div>');
    if (!human) { setTimeout(function () { S.autoElection(st); App.view = 'play'; render(); advanceAI(); }, 700); }
  }

  /* ---- main play ---- */
  function renderPlay() {
    var st = App.state;
    var p = S.current(st);
    var sub = '<span class="pill round">Round ' + st.round + '</span>' +
      '<span class="pill turnp" style="--pc:' + p.color + '">' + (p.isAI ? '🤖 ' : '') + esc(p.name) + '’s turn</span>' +
      '<span class="pill ap">⚡ ' + st.ap + ' AP</span>';

    setHTML(topbar(sub) +
      '<div class="layout">' +
      '<section class="boardcol">' +
        modeBanner() +
        mapHTML() +
      '</section>' +
      '<aside class="sidecol">' +
        playerPanel(p) +
        actionBar(p) +
        standingsHTML() +
        logHTML() +
      '</aside>' +
      '</div>');
  }

  function modeBanner() {
    var m = App.mode; if (!m) return '';
    var txt = '', cancel = '<button class="btn sm ghost" data-act="cancel-mode">Cancel</button>';
    if (m.type === 'place') txt = '🪧 <b>Place ' + m.size + ' voter' + (m.size > 1 ? 's' : '') + '</b> — click a zone with room.';
    else if (m.type === 'gerry') txt = '🗺️ <b>Gerrymander</b> — ' + (m.stage === 'from' ? 'pick a zone you lead.' : m.stage === 'slot' ? 'pick an unlocked voter to move.' : 'pick an adjacent zone.');
    else if (m.type === 'freevoter') txt = '🪧 <b>Astroturf</b> — click any zone to drop a free voter.';
    else if (m.type === 'target') {
      txt = (m.purpose === 'convert' ? '🔄 <b>Convert</b>' : '🧹 <b>Evict</b>') +
        ' — select up to ' + m.need + ' ' + (m.purpose === 'convert' ? 'rival ' : '') + 'voter(s). Selected: ' + m.targets.length +
        ' <button class="btn sm primary" data-act="confirm-targets">Confirm</button>';
    }
    return '<div class="banner">' + txt + ' ' + cancel + '</div>';
  }

  /* ---- the 9-zone map ---- */
  function mapHTML() {
    var st = App.state;
    var cells = S.ZONES.map(function (z) { return zoneCard(z); }).join('');
    return '<div class="map">' + cells + '</div>';
  }

  function zoneCard(z) {
    var st = App.state, zone = st.zones[z.id];
    var counts = S.zoneCounts(st, z.id);
    var leader = S.zoneLeader(st, z.id);
    var decided = zone.majorityBy;
    var m = App.mode;

    // interactivity classes
    var clickable = false, hi = '';
    if (m && m.type === 'place' && !decided) { var room = zone.slots.filter(function (s) { return !s.owner; }).length; if (room >= m.size) { clickable = true; hi = 'hi'; } }
    if (m && m.type === 'gerry') {
      if (m.stage === 'from' && S.canGerryFrom(st, S.current(st), z.id)) { clickable = true; hi = 'hi'; }
      if (m.stage === 'to' && S.zoneMeta(m.from).adj.indexOf(z.id) >= 0 && !decided && zone.slots.some(function (s) { return !s.owner; })) { clickable = true; hi = 'hi'; }
    }
    if (m && m.type === 'freevoter' && !decided) { clickable = true; hi = 'hi'; }

    var slots = zone.slots.map(function (s, i) {
      var owner = s.owner ? S.playerById(st, s.owner) : null;
      var cls = 'slot';
      if (s.volatile) cls += ' vol';
      if (owner) cls += ' own';
      if (s.flipped) cls += ' flip';
      if (s.fixed) cls += ' fixed';
      var selectable = m && (m.type === 'gerry' && m.stage === 'slot' && m.from === z.id) ||
                       (m && m.type === 'target');
      if (selectable && owner && !s.fixed) cls += ' pick';
      if (m && m.type === 'target') {
        var sel = m.targets.some(function (x) { return x.zoneId === z.id && x.slotIdx === i; });
        if (sel) cls += ' sel';
      }
      var style = owner ? 'style="--oc:' + owner.color + '"' : '';
      var glyph = s.flipped ? '★' : '';
      var act = (selectable && owner) ? ' data-act="slot-click" data-z="' + z.id + '" data-s="' + i + '"' : '';
      return '<span class="' + cls + '" ' + style + act + '>' + glyph + '</span>';
    }).join('');

    var leadName = leader ? S.playerById(st, leader).name : '';
    var head = '<div class="z-head"><span class="z-name">' + z.name + '</span>' +
      '<span class="z-maj">' + z.majority + '<small>/' + z.total + '</small></span></div>';
    var status = decided
      ? '<div class="z-status won" style="--pc:' + S.playerById(st, decided).color + '">✓ ' + esc(S.playerById(st, decided).name) + ' +' + z.majority + '</div>'
      : (leader ? '<div class="z-status" style="--pc:' + S.playerById(st, leader).color + '">▲ ' + esc(leadName) + ' ' + counts[leader] + '/' + z.majority + '</div>'
                : '<div class="z-status muted">contested</div>');

    return '<div class="zone ' + (decided ? 'decided' : '') + ' ' + hi + '" ' +
      (clickable ? 'data-act="zone-click" data-z="' + z.id + '"' : '') + ' style="grid-row:' + (z.row + 1) + ';grid-column:' + (z.col + 1) + '">' +
      head + '<div class="slots">' + slots + '</div>' + status + '</div>';
  }

  /* ---- player panel (resources, platform, conspiracies, ideology Q) ---- */
  function playerPanel(p) {
    var resHTML = S.RESOURCES.map(function (r) { return resChip(r.key, p.resources[r.key], true); }).join('');
    var cap = '<span class="cap ' + (S.totalRes(p) >= S.RES_CAP ? 'full' : '') + '">' + S.totalRes(p) + '/' + S.RES_CAP + '</span>';

    var plat = S.IDEOLOGUES.map(function (idg) {
      var lvl = S.idgLevel(p, idg.key);
      var inc = Math.floor(lvl / 2);
      var pw = [3, 5].map(function (L) {
        var power = idg.powers[L];
        var has = lvl >= L;
        var active = has && p.id === S.current(App.state).id && !p.isAI &&
          ((idg.key === 'capitalist' && L === 5) || (idg.key === 'supremo' && (L === 3 || L === 5)) || (idg.key === 'idealist' && L === 5));
        var used = p.powersUsed[idg.key + L];
        return '<span class="pw ' + (has ? 'on' : 'off') + ' ' + (active && !used ? 'use' : '') + '" ' +
          (active && !used ? 'data-act="use-power" data-k="' + idg.key + '" data-l="' + L + '"' : '') +
          ' title="L' + L + ' ' + esc(power.name) + ' — ' + esc(power.desc) + (used ? ' (used)' : '') + '">' + L + '</span>';
      }).join('');
      return '<div class="plat" style="--ic:' + idg.color + '">' +
        '<span class="pl-dot"></span>' +
        '<span class="pl-name">' + idg.name.replace('The ', '') + '</span>' +
        '<span class="pl-lvl">L' + lvl + '</span>' +
        (inc ? '<span class="pl-inc">+' + inc + resChipMini(idg.resource) + '/turn</span>' : '<span class="pl-inc muted">—</span>') +
        '<span class="pl-pw">' + pw + '</span>' +
        '</div>';
    }).join('');

    var consp = p.conspiracies.length
      ? '<div class="consp-hand">' + p.conspiracies.map(function (c, i) {
          var canPlay = p.id === S.current(App.state).id && !p.isAI;
          return '<button class="consp ' + (canPlay ? '' : 'dis') + '" ' + (canPlay ? 'data-act="play-consp" data-i="' + i + '"' : '') +
            ' title="' + esc(c.desc) + '">🕵️ ' + esc(c.name) + '</button>';
        }).join('') + '</div>'
      : '';

    var q = '';
    if (p.id === S.current(App.state).id && !p.isAI && App.state.pendingIdeology) {
      q = ideologyCard(App.state.pendingIdeology.card);
    }

    return '<div class="panel ppanel" style="--pc:' + p.color + '">' +
      '<div class="phd"><span class="pdot"></span>' + esc(p.name) + (p.isAI ? ' <span class="muted">🤖</span>' : '') +
        '<span class="sp"></span><span class="score">★ ' + p.score + '</span></div>' +
      '<div class="pbd">' +
        '<div class="reswrap">' + resHTML + cap + '</div>' +
        '<div class="platwrap">' + plat + '</div>' +
        (consp ? '<div class="lbl">Conspiracies</div>' + consp : '') +
        q +
      '</div></div>';
  }
  function resChipMini(key) { var r = S.resMeta(key); return '<span class="rim" style="color:' + r.color + '">' + r.icon + '</span>'; }

  function ideologyCard(card) {
    return '<div class="ideo">' +
      '<div class="ideo-q">' + esc(card.q) + '</div>' +
      '<div class="ideo-ans">' +
        '<button class="ideo-a" data-act="answer" data-side="a">' + esc(card.a.text) + '</button>' +
        '<div class="ideo-or">vs</div>' +
        '<button class="ideo-a" data-act="answer" data-side="b">' + esc(card.b.text) + '</button>' +
      '</div>' +
      '<div class="ideo-hint muted small">Rewards &amp; ideologue are hidden — answer on instinct. <span class="muted">(costs 1 AP)</span></div>' +
      '</div>';
  }

  /* ---- action bar (market + buttons) ---- */
  function actionBar(p) {
    var st = App.state;
    var human = !p.isAI;
    var market = st.voterMarket.map(function (card, i) {
      var cost = S.voterCost(st, p, card);
      var size = S.voterSize(p, card);
      var can = human && st.ap > 0 && affordable(p, cost);
      return '<button class="vcard ' + (can ? '' : 'dis') + '" ' + (human ? 'data-act="pick-market" data-m="' + i + '"' : '') + '>' +
        '<span class="vsize">' + size + '<small>👤</small></span>' +
        '<span class="vcost">' + costRow(cost) + '</span>' +
        '</button>';
    }).join('') || '<span class="muted small">Voter supply exhausted.</span>';

    var gerryLeft = S.gerryLimit(p) - p.gerryUsed;
    var canGerry = human && gerryLeft > 0 && !p._gerryBlocked && S.ZONES.some(function (z) { return S.canGerryFrom(st, p, z.id); });

    var trade = App.showTrade ? tradePanel(p) : '';

    var btns = human ? '<div class="abtns">' +
      '<button class="btn sm ' + (canGerry ? '' : 'dis') + '" data-act="gerry-start">🗺️ Gerrymander (' + gerryLeft + ')</button>' +
      '<button class="btn sm" data-act="toggle-trade">🔁 Trade</button>' +
      '<button class="btn sm ' + (st.ap > 0 && st.conspiracyDeck.length ? '' : 'dis') + '" data-act="buy-consp">🕵️ Buy conspiracy</button>' +
      '<button class="btn sm primary" data-act="end-turn">End turn →</button>' +
      '</div>' : '<div class="abtns muted small">🤖 ' + esc(p.name) + ' is scheming…</div>';

    return '<div class="panel"><div class="phd">Voter Market <span class="muted">click to acquire</span></div>' +
      '<div class="pbd"><div class="market">' + market + '</div>' + trade + btns + '</div></div>';
  }

  function tradePanel(p) {
    var rate = S.hasPower(p, 'capitalist', 3) ? '1→2' : '2→1';
    var cells = '';
    S.RESOURCES.forEach(function (g) {
      S.RESOURCES.forEach(function (k) {
        if (g.key === k.key) return;
        cells += '<button class="tbtn" data-act="trade" data-g="' + g.key + '" data-k="' + k.key + '" title="give ' + g.name + ' for ' + k.name + '">' +
          '<span style="color:' + g.color + '">' + g.icon + '</span>→<span style="color:' + k.color + '">' + k.icon + '</span></button>';
      });
    });
    return '<div class="trade"><div class="lbl">Trade with reserve <span class="muted">(' + rate + ', 1 AP)</span></div><div class="tgrid">' + cells + '</div></div>';
  }

  /* ---- standings + log ---- */
  function standingsHTML() {
    var st = App.state;
    var rows = S.standings(st).map(function (s, i) {
      return '<div class="stand"><span class="rank">' + (i + 1) + '</span>' +
        '<span class="sdot" style="background:' + s.color + '"></span>' +
        '<span class="sname">' + esc(s.name) + '</span>' +
        '<span class="svotes muted">' + s.voters + ' voters</span>' +
        '<span class="sscore">★ ' + s.score + '</span></div>';
    }).join('');
    return '<div class="panel"><div class="phd">Standings</div><div class="pbd standings">' + rows + '</div></div>';
  }
  function logHTML() {
    var st = App.state;
    var lines = st.log.slice(-26).reverse().map(function (l) {
      return '<div class="logline"><span class="lt">T' + l.t + '</span>' + l.msg + '</div>';
    }).join('');
    return '<div class="panel"><div class="phd">Feed</div><div class="pbd log">' + lines + '</div></div>';
  }

  /* ---- ended ---- */
  function renderEnded() {
    var st = App.state;
    var ranked = S.standings(st);
    var win = S.playerById(st, st.winner);
    var rows = ranked.map(function (s, i) {
      return '<tr class="' + (i === 0 ? 'win' : '') + '"><td>' + (i + 1) + '</td>' +
        '<td><span class="sdot" style="background:' + s.color + '"></span> ' + esc(s.name) + '</td>' +
        '<td>★ ' + s.score + '</td><td class="muted">' + s.voters + ' voters</td></tr>';
    }).join('');
    var zones = S.ZONES.map(function (z) {
      var by = st.zones[z.id].majorityBy;
      return '<span class="zchip" style="--pc:' + (by ? S.playerById(st, by).color : '#555') + '">' + z.name + '<b>' + (by ? '+' + z.majority : '—') + '</b></span>';
    }).join('');
    setHTML(topbar('Final results') +
      '<div class="wrap narrow"><div class="panel win-panel" style="--pc:' + win.color + '">' +
      '<div class="winhero">🏆<div><div class="winname">' + esc(win.name) + ' wins!</div>' +
      '<div class="muted">' + win.score + ' majority points across ' + S.ZONES.filter(function (z) { return st.zones[z.id].majorityBy === win.id; }).length + ' zones</div></div></div>' +
      '<table class="results"><thead><tr><th>#</th><th>Candidate</th><th>Points</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="lbl">Zone control</div><div class="zonechips">' + zones + '</div>' +
      '<div class="setup-foot"><div class="sp"></div><button class="btn primary" data-act="new-game">New game →</button></div>' +
      '</div></div>');
  }

})(window.SHASN);
