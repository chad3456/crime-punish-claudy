/*
 * Shashn — Digital Edition
 * ui.js  ·  All rendering & interaction (vanilla DOM, event-delegated)
 */
window.SHASN = window.SHASN || {};

(function (S) {
  'use strict';

  var App = {
    view: 'setup',          // setup | play | sim
    state: null,            // engine state during a live game
    setup: {
      players: [
        { name: 'Aria',  color: 'red',  isAI: false },
        { name: 'Bose',  color: 'blue', isAI: true  },
      ],
      voterCount: 24,
      seed: '',
    },
    pending: null,          // transient UI selection (e.g. conspiracy being played)
    autoBots: true,         // auto-run AI turns in the live game
    sim: { speed: 350, running: false, timer: null },
  };
  S.App = App;

  var $app;
  function colorOf(key) { return (S.PLAYER_COLORS.find(function (c) { return c.key === key; }) || {}).hex || '#888'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  /* ============================ ROUTER ============================ */
  function render() {
    if (App.view === 'sim') return renderSim();
    if (!App.state) return renderSetup();
    switch (App.state.phase) {
      case 'elect-first': return renderElection();
      case 'draft':       return renderDraft();
      case 'main':        return renderMain();
      case 'ended':       return renderEnded();
      default:            return renderSetup();
    }
  }
  S.render = render;

  function setHTML(html) { $app.innerHTML = html; }

  /* ============================ SETUP ============================ */
  function renderSetup() {
    var s = App.setup;
    var rows = s.players.map(function (p, i) {
      var dots = S.PLAYER_COLORS.map(function (c) {
        var taken = s.players.some(function (op, oi) { return oi !== i && op.color === c.key; });
        var sel = p.color === c.key ? ' sel' : '';
        return '<span class="color-dot' + sel + '" style="background:' + c.hex + (taken ? ';opacity:.25;pointer-events:none' : '') +
          '" data-act="pick-color" data-i="' + i + '" data-c="' + c.key + '" title="' + c.name + '"></span>';
      }).join('');
      return '<div class="player-row">' +
        '<span class="swatch" style="background:' + colorOf(p.color) + '"></span>' +
        '<input value="' + esc(p.name) + '" data-act="set-name" data-i="' + i + '" placeholder="Candidate name">' +
        '<div class="color-picker">' + dots + '</div>' +
        '<label class="pill"><input type="checkbox" ' + (p.isAI ? 'checked' : '') + ' data-act="set-ai" data-i="' + i + '"> Bot</label>' +
        '<button class="sm danger" data-act="rm-player" data-i="' + i + '" ' + (s.players.length <= 2 ? 'disabled' : '') + '>✕</button>' +
        '</div>';
    }).join('');

    setHTML(
      '<div class="wrap grid" style="max-width:780px">' +
      '<div class="hero"><h1>Build your <span class="accent-txt">persona</span>. Sway the <span class="accent-txt">masses</span>. Seize <span class="accent-txt">power</span>.</h1>' +
      '<p>A digital take on <b>Shashn</b> — 2–5 politicians take a stand on real agendas, manage resources, ' +
      'and influence voters whose mood now bends to <b>live real-world consensus</b>.</p></div>' +
      '<div class="card"><div class="hd">🏛️ New Election — Set Up Candidates</div><div class="bd col">' +
        '<p class="muted small">Add candidates, pick colors, mark which are bots, then begin. ' +
        'During the game you can launch <b>Live Campaigns</b> on real topics (e.g. “Equal Rights for all”) that swing the voters. ' +
        'Try the <b>Simulator</b> to watch a full bot match.</p>' +
        '<div class="col" id="players">' + rows + '</div>' +
        '<div class="row">' +
          '<button class="sm" data-act="add-player" ' + (s.players.length >= 5 ? 'disabled' : '') + '>+ Add candidate</button>' +
          '<span class="muted small">' + s.players.length + '/5 players</span>' +
        '</div>' +
        '<hr style="border-color:var(--line);width:100%">' +
        '<div class="row" style="gap:24px">' +
          '<label class="fld" style="min-width:230px">Voter blocs in play: <b style="color:var(--ink)">' + s.voterCount + '</b>' +
            '<input type="range" min="8" max="60" step="2" value="' + s.voterCount + '" data-act="set-voters">' +
            '<span class="small">Fewer = a quicker game. (Full deck is 60.)</span></label>' +
          '<label class="fld">Seed (optional)' +
            '<input value="' + esc(s.seed) + '" data-act="set-seed" placeholder="leave blank = random" style="width:160px"></label>' +
        '</div>' +
        '<div class="row spread">' +
          '<button class="ghost sm" data-act="goto-sim">▶ Open Simulator</button>' +
          '<button class="primary" data-act="start">Hold the Election →</button>' +
        '</div>' +
      '</div></div>' +
      countsFooter() +
      '</div>'
    );
  }

  /* ========================= ELECTION ========================= */
  function renderElection() {
    var st = App.state;
    var humanVoters = st.players.filter(function (p) { return !p.isAI; });
    var pickers = humanVoters.map(function (p) {
      var opts = st.players.filter(function (o) { return o.id !== p.id; })
        .map(function (o) { return '<option value="' + o.id + '">' + esc(o.name) + '</option>'; }).join('');
      return '<label class="fld"><span style="color:' + colorOf(p.color) + '">●</span> ' + esc(p.name) + ' votes for:' +
        '<select data-vote="' + p.id + '">' + opts + '</select></label>';
    }).join('');

    setHTML(
      '<div class="wrap grid" style="max-width:680px">' +
      banner('🗳️ Step 1 — Vote for who goes first. <span class="muted">No one may vote for themselves; ties trigger a revote.</span>', 'turn') +
      '<div class="card"><div class="bd col">' +
        (humanVoters.length ? '<div class="col">' + pickers + '</div>' :
          '<p class="muted">All candidates are bots — they will cast their votes automatically.</p>') +
        '<div class="row spread">' +
          '<button class="ghost sm" data-act="reset">← Back to setup</button>' +
          '<div class="row">' +
            '<button data-act="auto-elect">🤖 Auto-resolve</button>' +
            (humanVoters.length ? '<button class="primary" data-act="submit-votes">Cast Votes</button>' : '') +
          '</div>' +
        '</div>' +
      '</div></div>' +
      logCard() +
      '</div>'
    );
  }

  /* =========================== DRAFT =========================== */
  function renderDraft() {
    var st = App.state;
    var cur = S.draftCurrent(st);
    var p = cur ? st.players.find(function (x) { return x.id === cur.playerId; }) : null;
    var bankChips = S.RESOURCES.map(function (r) {
      var n = st.bank[r.key];
      return '<button class="res-chip" data-act="draft-take" data-r="' + r.key + '" ' + (n <= 0 ? 'disabled' : '') + '>' +
        r.icon + ' ' + r.name + ' <b>×' + n + '</b></button>';
    }).join('');

    setHTML(
      '<div class="wrap grid" style="max-width:760px">' +
      banner('📦 Step 2 — Opening draft. Seat 1 takes 1 resource, seat 2 takes 2, and so on.', 'turn') +
      '<div class="card"><div class="hd">War-chest draft</div><div class="bd col">' +
        (p ? '<div class="banner turn"><b style="color:' + colorOf(p.color) + '">' + esc(p.name) + '</b> — pick ' +
              '<b>' + cur.picks + '</b> more resource' + (cur.picks > 1 ? 's' : '') + '.</div>' : '') +
        '<div class="row">' + bankChips + '</div>' +
        (p && p.isAI ? '<button data-act="bot-draft">🤖 Let the bot draft</button>' : '') +
        '<div class="col" style="margin-top:6px">' + miniMats(st) + '</div>' +
      '</div></div>' +
      logCard() +
      '</div>'
    );
    maybeAutoDraft();
  }

  /* ============================ MAIN ============================ */
  function renderMain() {
    var st = App.state;
    var p = S.currentPlayer(st);

    setHTML(
      '<div class="wrap grid">' +
      banner('▶️ <b style="color:' + colorOf(p.color) + '">' + esc(p.name) + '</b>\'s turn — ' +
        '<b>' + st.ap + '</b> action' + (st.ap === 1 ? '' : 's') + ' left. ' +
        '<span class="muted">Turn ' + st.turnNumber + ' · ' + st.winTarget + ' votes to win</span>' +
        (p.isAI ? ' <span class="pill">🤖 Bot</span>' : ''), 'turn') +
      campaignsCard(st) +
      '<div class="board">' +
        '<div class="col">' +
          marketCard(st, p) +
          handCard(st, p) +
        '</div>' +
        '<div class="col">' +
          '<div class="card"><div class="hd">Candidates</div><div class="bd col">' + matsFull(st) + '</div></div>' +
          logCard() +
        '</div>' +
      '</div>' +
      '</div>'
    );
    maybeAutoBot();
  }

  function marketCard(st, p) {
    var cells = st.market.map(function (b) {
      var cost = S.influenceCost(p, b, st.swing);
      var baseCost = S.influenceCost(p, b, null);
      var moodDelta = cost - baseCost; // <0 cheaper thanks to public mood
      var afford = S.totalResources(p) >= cost && !p.isAI && st.ap > 0;
      var lean = S.AXES.map(function (ax) {
        var v = b.lean[ax.key]; if (!v) return '';
        // positive lean = the axis's LEFT pole (progressive/state/liberty/globalist)
        var side = v > 0 ? ax.left : ax.right;
        return '<span class="lean-tag">' + side + '</span>';
      }).join('');
      var align = S.alignment(p, b, st.swing);
      var costCls = (S.totalResources(p) >= cost) ? 'ok' : 'no';
      var moodTag = moodDelta !== 0
        ? '<span class="mood-tag ' + (moodDelta < 0 ? 'down' : 'up') + '" title="public mood vs base cost">🌊 ' +
            (moodDelta < 0 ? '' : '+') + moodDelta + '</span>'
        : '';
      return '<div class="voter ' + (afford ? '' : 'cant') + '" ' + (afford ? 'data-act="influence" data-b="' + b.id + '"' : '') + '>' +
        '<span class="vvotes">' + b.votes + '⭐</span>' +
        '<div class="vname">' + esc(b.name) + '</div>' +
        '<div class="lean">' + (lean || '<span class="lean-tag">centrist</span>') + '</div>' +
        '<div class="cost">Cost <b class="' + costCls + '">' + cost + '</b> ' + moodTag +
          '<span class="muted small">(align ' + (align >= 0 ? '+' : '') + align + ')</span></div>' +
        '</div>';
    }).join('') || '<p class="muted">The voter market is empty — the deck is exhausted.</p>';

    return '<div class="card"><div class="hd">🗳️ Voter Market <span class="muted small">— ' +
      st.voterDeck.length + ' left in deck · pay any mix of resources</span></div><div class="bd"><div class="market">' + cells + '</div></div></div>';
  }

  function handCard(st, p) {
    if (p.isAI) {
      return '<div class="card"><div class="hd">🤖 Bot is deliberating…</div><div class="bd">' +
        '<button class="primary" data-act="bot-step">Run bot\'s turn ▶</button></div></div>';
    }
    var ide = p.ideologyHand.map(function (c) {
      return '<div class="hcard" data-act="stand" data-c="' + c.id + '" title="Shifts your ' + S.axisName(c.axis) + ' & grants ' + c.reward + ' ' + c.res + '">' +
        '<div class="topic">' + esc(c.topic) + ' · ' + S.axisName(c.axis) + '</div>' +
        '<div class="lbl">' + esc(c.label) + '</div>' +
        '<div class="small muted">+' + c.reward + ' ' + resIcon(c.res) + '</div></div>';
    }).join('') || '<span class="muted small">No ideology cards in hand.</span>';

    var con = p.conspiracyHand.map(function (c) {
      return '<div class="hcard conspiracy" data-act="conspiracy" data-c="' + c.id + '" title="' + esc(c.blurb) + '">' +
        '<div class="topic">Conspiracy</div>' +
        '<div class="lbl">' + esc(c.name) + '</div>' +
        '<div class="small muted">' + esc(c.blurb) + '</div></div>';
    }).join('') || '<span class="muted small">No conspiracy cards.</span>';

    return '<div class="card"><div class="hd">🧭 Take a Stand <span class="muted small">— play a card to build your persona (1 action)</span></div><div class="bd col">' +
      '<div class="hand">' + ide + '</div>' +
      '<div class="hd" style="border:0;padding:6px 0 0">🗂️ Conspiracies</div>' +
      '<div class="hand">' + con + '</div>' +
      '<div class="row spread" style="margin-top:6px">' +
        '<span class="muted small">Resources: ' + S.totalResources(p) + ' total</span>' +
        '<button class="accent" data-act="end-turn">End turn ⏭</button>' +
      '</div>' +
      '</div></div>';
  }

  /* ====================== CAMPAIGNS (live consensus) ====================== */
  var QUICK_TOPICS = ['Equal Rights for all', 'Tax the billionaires', 'Climate action now', 'Stronger borders', 'Free speech online'];

  function campaignsCard(st) {
    var chips = QUICK_TOPICS.map(function (t) {
      return '<span class="quick-chip" data-act="quick-campaign" data-topic="' + esc(t) + '">＋ ' + esc(t) + '</span>';
    }).join('');

    var list = st.campaigns.length ? st.campaigns.map(campaignRow).join('') :
      '<p class="muted small" style="margin:4px 0 0">No live campaigns yet. Launch one above — real-world consensus from Polymarket &amp; Reddit (with an offline fallback) will swing the voters.</p>';

    return '<div class="card"><div class="hd">🌐 Live Campaigns <span class="muted small">— real-world topics swing the electorate</span></div><div class="bd col">' +
      '<div class="row">' +
        '<input id="campaign-topic" placeholder="e.g. Equal Rights for all" style="flex:1;min-width:200px" ' +
          'onkeydown="if(event.key===\'Enter\'){event.preventDefault();SHASN._addCampaign();}">' +
        '<button class="primary" data-act="add-campaign">Launch &amp; fetch consensus</button>' +
      '</div>' +
      '<div class="row">' + chips + '</div>' +
      '<div class="col" style="gap:10px">' + list + '</div>' +
      (st.campaigns.length ? moodPanel(st) : '') +
    '</div></div>';
  }

  function campaignRow(c) {
    var head = '<div class="row spread">' +
      '<div><div class="ctitle">📣 ' + esc(c.topic) + '</div>' +
        '<div class="caxis">' + S.axisName(c.axis) + ' · ' + esc(c.againstLabel) + ' ↔ ' + esc(c.forLabel) + '</div></div>' +
      '<div class="row" style="gap:6px">' +
        '<button class="sm ghost" data-act="refresh-campaign" data-cm="' + c.id + '" title="Re-fetch">⟳</button>' +
        '<button class="sm danger" data-act="rm-campaign" data-cm="' + c.id + '">✕</button>' +
      '</div></div>';

    if (c.loading) {
      return '<div class="campaign">' + head +
        '<div class="row" style="margin-top:8px"><span class="spinner"></span> <span class="muted small">Gauging public consensus…</span></div></div>';
    }
    if (!c.consensus) return '<div class="campaign">' + head + '</div>';

    var cn = c.consensus;
    var needlePct = ((cn.value + 1) / 2) * 100;
    var leansFor = cn.value >= 0;
    var pctTxt = Math.round(Math.abs(cn.value) * 100);
    var badges = cn.sources.map(function (s) {
      var cls = s.simulated ? 'model' : (s.ok ? 'on' : 'off');
      var dot = s.simulated ? '◆' : (s.ok ? '●' : '○');
      var inner = dot + ' ' + esc(s.name) + (s.detail ? ' · ' + esc(s.detail) : '');
      return s.url ? '<a class="srcbadge ' + cls + '" href="' + s.url + '" target="_blank" rel="noopener">' + inner + '</a>'
                   : '<span class="srcbadge ' + cls + '">' + inner + '</span>';
    }).join(' ');

    return '<div class="campaign">' + head +
      '<div class="meter"><div class="needle" style="left:' + needlePct + '%"></div></div>' +
      '<div class="meter-labels"><span>◀ ' + esc(c.againstLabel) + '</span><span>' + esc(c.forLabel) + ' ▶</span></div>' +
      '<div class="small" style="margin:6px 0 8px">Public leans <b style="color:' + (leansFor ? 'var(--blue)' : 'var(--bad)') + '">' +
        esc(leansFor ? c.forLabel : c.againstLabel) + '</b> · ' + pctTxt + '% · ' +
        '<span class="muted">confidence ' + Math.round(cn.confidence * 100) + '%' + (cn.simulated ? ' · modelled' : ' · live') + '</span></div>' +
      '<div class="row" style="gap:6px">' + badges + '</div>' +
    '</div>';
  }

  /* Electorate mood across the four axes (driven by active campaigns). */
  function moodPanel(st) {
    var bars = S.AXES.map(function (ax) {
      var sw = st.swing[ax.key] || 0;
      var pct = ((6 - sw * 2) / 12) * 100; // same scale feel as persona bars
      pct = Math.max(3, Math.min(97, pct));
      var marker = Math.abs(sw) > 0.05 ? '<div class="axis-swing" style="left:' + pct + '%"></div>' : '';
      return '<div class="axis-bar"><span>' + ax.left + '</span>' +
        '<div class="axis-track"><div class="axis-mid"></div>' + marker + '</div>' +
        '<span style="text-align:right">' + ax.right + '</span></div>';
    }).join('');
    return '<div style="margin-top:6px"><div class="caxis" style="margin-bottom:6px">🌊 Electorate mood (blue = where the public is pulling)</div>' +
      '<div class="col" style="gap:5px">' + bars + '</div></div>';
  }

  /* Async flow: classify the topic, add a loading campaign, fetch, then fill in. */
  function addCampaignFlow(topic) {
    var st = App.state;
    if (!st || st.phase !== 'main') return;
    topic = (topic || '').trim();
    if (!topic) { toast('Type a campaign topic first.'); return; }
    var cls = S.Live.classify(topic);
    var id = 'CM' + Date.now();
    S.addCampaign(st, { id: id, topic: topic, axis: cls.axis, forLabel: cls.forLabel,
      againstLabel: cls.againstLabel, axisSign: cls.axisSign, consensus: null, loading: true });
    render();
    S.Live.fetchConsensus(topic, cls).then(function (consensus) {
      var c = st.campaigns.find(function (x) { return x.id === id; });
      if (!c) return; // removed meanwhile
      c.loading = false;
      S.setCampaignConsensus(st, id, consensus);
      render();
    }).catch(function () {
      var c = st.campaigns.find(function (x) { return x.id === id; });
      if (c) c.loading = false;
      render();
    });
  }
  // Exposed for the input's Enter-key handler.
  S._addCampaign = function () {
    var inp = document.getElementById('campaign-topic');
    addCampaignFlow(inp ? inp.value : '');
  };

  function refreshCampaignFlow(id) {
    var st = App.state;
    var c = st.campaigns.find(function (x) { return x.id === id; });
    if (!c) return;
    c.loading = true; render();
    S.Live.fetchConsensus(c.topic, { axis: c.axis, forLabel: c.forLabel, againstLabel: c.againstLabel, axisSign: c.axisSign })
      .then(function (consensus) { c.loading = false; S.setCampaignConsensus(st, id, consensus); render(); })
      .catch(function () { c.loading = false; render(); });
  }

  /* ============================ ENDED ============================ */
  function renderEnded() {
    var st = App.state;
    var ranked = S.standings(st);
    var win = ranked[0];
    var rows = ranked.map(function (p, i) {
      return '<tr><td>' + (i === 0 ? '🏆' : (i + 1)) + '</td>' +
        '<td><span style="color:' + colorOf(p.color) + '">●</span> ' + esc(p.name) + (p.isAI ? ' 🤖' : '') + '</td>' +
        '<td><b>' + p.votes + '</b></td><td>' + p.voters.length + '</td>' +
        '<td>' + personaText(p) + '</td></tr>';
    }).join('');
    setHTML(
      '<div class="wrap grid" style="max-width:760px">' +
      '<div class="banner win center"><h1 style="margin:0">🏆 ' + esc(win.name) + ' wins the election!</h1>' +
        '<p class="muted">' + win.votes + ' votes secured.</p></div>' +
      '<div class="card"><div class="hd">Final Standings</div><div class="bd">' +
        '<table class="stats"><thead><tr><th>#</th><th>Candidate</th><th>Votes</th><th>Blocs</th><th>Persona</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div></div>' +
      '<div class="row center" style="justify-content:center">' +
        '<button class="primary" data-act="rematch">Rematch (same setup)</button>' +
        '<button data-act="reset">New setup</button>' +
      '</div>' +
      logCard() +
      '</div>'
    );
  }

  /* ========================= SIMULATOR ========================= */
  function renderSim() {
    var st = App.state && App.view === 'sim' ? App.state : null;
    setHTML(
      '<div class="wrap grid" style="max-width:920px">' +
      '<div class="card"><div class="hd">🤖 Simulator — watch the bots, or batch-run for stats</div><div class="bd col">' +
        '<p class="muted small">Spin up an all-bot match to <b>see the rules in motion</b>, or run hundreds of games to gauge balance.</p>' +
        '<div class="row" style="gap:20px">' +
          '<label class="fld">Players' +
            '<select id="sim-n">' + [2,3,4,5].map(function (n) {
              return '<option value="' + n + '"' + (n === 3 ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>' +
          '<label class="fld">Voter blocs<select id="sim-v">' +
            [12,16,24,32,48,60].map(function (v) { return '<option value="' + v + '"' + (v === 24 ? ' selected' : '') + '>' + v + '</option>'; }).join('') +
            '</select></label>' +
          '<label class="fld">Speed<select id="sim-speed">' +
            '<option value="700">Slow</option><option value="350" selected>Normal</option><option value="120">Fast</option><option value="0">Instant</option>' +
            '</select></label>' +
        '</div>' +
        '<div class="row">' +
          '<button class="primary" data-act="sim-watch">▶ Watch one game</button>' +
          '<button data-act="sim-step">Step turn</button>' +
          '<button data-act="sim-batch" data-n="200">📊 Batch 200 games</button>' +
          '<button class="ghost" data-act="goto-setup">← Back to setup</button>' +
        '</div>' +
      '</div></div>' +
      (st ? '<div class="board"><div class="col">' +
            '<div class="card"><div class="hd">Live board · turn ' + st.turnNumber + ' · ' + st.phase + '</div>' +
            '<div class="bd col">' + matsFull(st) + '</div></div></div>' +
            '<div class="col">' + logCard() + '</div></div>'
          : '') +
      '<div id="sim-stats"></div>' +
      '</div>'
    );
  }

  /* ====================== SHARED FRAGMENTS ====================== */
  function banner(html, cls) { return '<div class="banner ' + (cls || '') + '">' + html + '</div>'; }

  function logCard() {
    var st = App.state;
    var lines = st ? st.log.slice(-60).map(function (l) {
      return '<div class="line"><span class="tn">T' + l.t + '</span>' + l.msg + '</div>';
    }).reverse().join('') : '';
    return '<div class="card"><div class="hd">📜 Play-by-play</div><div class="bd"><div class="log" id="logbox">' + lines + '</div></div></div>';
  }

  function matsFull(st) {
    var curId = st.phase === 'main' ? st.order[st.turnIndex] : null;
    return st.players.map(function (p) {
      var chips = S.RESOURCES.map(function (r) {
        return '<span class="res-chip">' + r.icon + ' <b>' + p.resources[r.key] + '</b></span>';
      }).join('');
      var axes = S.AXES.map(function (ax) {
        // Convention: positive ideology value = the LEFT pole, so the knob
        // moves left as the value rises.
        var v = Math.max(-6, Math.min(6, p.ideology[ax.key]));
        var pct = ((6 - v) / 12) * 100;
        return '<div class="axis-bar"><span>' + ax.left + '</span>' +
          '<div class="axis-track"><div class="axis-mid"></div><div class="axis-knob" style="left:' + pct + '%"></div></div>' +
          '<span style="text-align:right">' + ax.right + '</span></div>';
      }).join('');
      var blocs = p.voters.map(function (b) { return '<span class="lean-tag">' + esc(b.name) + ' ' + b.votes + '⭐</span>'; }).join(' ') ||
        '<span class="muted small">no blocs yet</span>';
      return '<div class="card mat ' + (p.id === curId ? 'active' : '') + '" style="--c:' + colorOf(p.color) + '"><div class="bd col">' +
        '<div class="row spread"><span class="name" style="color:' + colorOf(p.color) + '">' + esc(p.name) + (p.isAI ? ' 🤖' : '') + '</span>' +
          '<span class="votes-big">' + p.votes + '<span class="muted" style="font-size:13px">⭐</span></span></div>' +
        '<div class="res-chips">' + chips + '</div>' +
        '<div class="col" style="gap:4px">' + axes + '</div>' +
        '<div><span class="muted small">Blocs:</span> ' + blocs + '</div>' +
        '<div class="small muted">Hand: ' + p.ideologyHand.length + ' ideology · ' + p.conspiracyHand.length + ' conspiracy</div>' +
        '</div></div>';
    }).join('');
  }

  function miniMats(st) {
    return '<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr))">' +
      st.players.map(function (p) {
        var chips = S.RESOURCES.map(function (r) { return r.icon + p.resources[r.key]; }).join(' ');
        return '<div class="pill" style="justify-content:flex-start"><span style="color:' + colorOf(p.color) + '">●</span> ' +
          esc(p.name) + ' — ' + chips + '</div>';
      }).join('') + '</div>';
  }

  function personaText(p) {
    var strong = S.AXES.map(function (ax) { return { ax: ax, v: p.ideology[ax.key] }; })
      .filter(function (x) { return Math.abs(x.v) >= 2; })
      .sort(function (a, b) { return Math.abs(b.v) - Math.abs(a.v); }).slice(0, 2);
    if (!strong.length) return '<span class="muted">centrist</span>';
    return strong.map(function (x) { return x.v > 0 ? x.ax.right : x.ax.left; }).join(' · ');
  }

  function resIcon(key) { var r = S.RESOURCES.find(function (x) { return x.key === key; }); return r ? r.icon : ''; }

  function countsFooter() {
    var c = S.COUNTS;
    return '<div class="card"><div class="bd small muted center">Faithful component count — ' +
      '<b style="color:var(--ink)">' + c.ideology + '</b> Ideology · ' +
      '<b style="color:var(--ink)">' + c.resources + '</b> Resources · ' +
      '<b style="color:var(--ink)">' + c.voters + '</b> Voters · ' +
      '<b style="color:var(--ink)">' + c.conspiracy + '</b> Conspiracy cards</div></div>';
  }

  /* ========================= MODALS ========================= */
  function openModal(html) {
    var ov = document.createElement('div');
    ov.className = 'overlay';
    ov.id = 'overlay';
    ov.innerHTML = '<div class="card modal"><div class="bd col">' + html + '</div></div>';
    document.body.appendChild(ov);
  }
  function closeModal() { var o = document.getElementById('overlay'); if (o) o.remove(); }

  function conspiracyModal(card) {
    var st = App.state, p = S.currentPlayer(st);
    var body = '<h3>🗂️ ' + esc(card.name) + '</h3><p class="muted">' + esc(card.blurb) + '</p>';
    if (card.target === 'opponent') {
      var rivals = st.players.filter(function (o) { return o.id !== p.id; })
        .map(function (o) { return '<button data-act="con-fire" data-c="' + card.id + '" data-t="' + o.id + '">' +
          '<span style="color:' + colorOf(o.color) + '">●</span> ' + esc(o.name) + ' (' + o.votes + '⭐)</button>'; }).join('');
      body += '<p>Choose a rival to target:</p><div class="row">' + rivals + '</div>';
    } else if (card.target === 'market' && card.effect === 'grab_market') {
      var blocs = st.market.map(function (b) { return '<button data-act="con-fire" data-c="' + card.id + '" data-mb="' + b.id + '">' +
        esc(b.name) + ' (' + b.votes + '⭐)</button>'; }).join('') || '<span class="muted">Market empty.</span>';
      body += '<p>Choose a bloc to seize:</p><div class="row">' + blocs + '</div>';
    } else {
      body += '<div class="row"><button class="primary" data-act="con-fire" data-c="' + card.id + '">Play it</button></div>';
    }
    body += '<div class="row" style="justify-content:flex-end"><button class="ghost sm" data-act="close-modal">Cancel</button></div>';
    openModal(body);
  }

  /* ========================= ACTIONS ========================= */
  function toast(msg) {
    // lightweight inline error via banner replacement
    var b = document.querySelector('.banner');
    if (b) { b.classList.add('flash'); }
    console.warn(msg);
    var note = document.createElement('div');
    note.className = 'banner'; note.style.borderColor = 'var(--bad)';
    note.textContent = '⚠ ' + msg;
    note.style.position = 'fixed'; note.style.bottom = '18px'; note.style.left = '50%';
    note.style.transform = 'translateX(-50%)'; note.style.zIndex = 200;
    document.body.appendChild(note);
    setTimeout(function () { note.remove(); }, 2200);
  }

  function handle(act, ds, ev) {
    var s = App.setup, st = App.state;
    switch (act) {
      /* ---- setup ---- */
      case 'add-player': {
        var used = s.players.map(function (p) { return p.color; });
        var free = S.PLAYER_COLORS.find(function (c) { return used.indexOf(c.key) < 0; });
        var names = ['Aria', 'Bose', 'Chen', 'Diaz', 'Eze'];
        s.players.push({ name: names[s.players.length] || ('Player ' + (s.players.length + 1)), color: free.key, isAI: true });
        return render();
      }
      case 'rm-player': s.players.splice(+ds.i, 1); return render();
      case 'set-name': s.players[+ds.i].name = ev.target.value; return; // no re-render (keep focus)
      case 'pick-color': s.players[+ds.i].color = ds.c; return render();
      case 'set-ai': s.players[+ds.i].isAI = ev.target.checked; return;
      case 'set-voters': s.voterCount = +ev.target.value; return render();
      case 'set-seed': s.seed = ev.target.value; return;
      case 'start': return startGame();
      case 'goto-sim': App.view = 'sim'; App.state = null; return render();
      case 'goto-setup': App.view = 'setup'; App.state = null; return render();
      case 'reset': App.view = 'setup'; App.state = null; return render();
      case 'rematch': return startGame();

      /* ---- election ---- */
      case 'submit-votes': {
        var votes = {};
        document.querySelectorAll('[data-vote]').forEach(function (sel) { votes[sel.getAttribute('data-vote')] = sel.value; });
        st.players.filter(function (p) { return p.isAI; }).forEach(function (p) {
          var others = st.players.filter(function (o) { return o.id !== p.id; });
          votes[p.id] = others[Math.floor(st.rng() * others.length)].id;
        });
        var r = S.submitElection(st, votes);
        if (!r.ok) toast(r.error);
        if (r.ok && r.tie) toast('Tie — vote again!');
        return render();
      }
      case 'auto-elect': S.autoElection(st); return render();

      /* ---- draft ---- */
      case 'draft-take': { var r2 = S.draftTake(st, ds.r); if (!r2.ok) toast(r2.error); return render(); }
      case 'bot-draft': { var pick = S.AI.draftPick(st); S.draftTake(st, pick); return render(); }

      /* ---- main: human actions ---- */
      case 'stand': { var rs = S.actionTakeStand(st, ds.c); if (!rs.ok) toast(rs.error); return render(); }
      case 'influence': { var ri = S.actionInfluence(st, ds.b, null); if (!ri.ok) toast(ri.error); return render(); }
      case 'conspiracy': {
        var card = S.currentPlayer(st).conspiracyHand.find(function (c) { return c.id === ds.c; });
        if (card) conspiracyModal(card);
        return;
      }
      case 'con-fire': {
        closeModal();
        var opts = ds.mb ? { blocId: ds.mb } : {};
        var rc = S.actionConspiracy(st, ds.c, ds.t || null, opts);
        if (!rc.ok) toast(rc.error);
        return render();
      }
      case 'close-modal': return closeModal();
      case 'end-turn': { var re = S.endTurn(st); if (!re.ok) toast(re.error); return render(); }
      case 'bot-step': S.AI.takeTurn(st); return render();

      /* ---- campaigns (live consensus) ---- */
      case 'add-campaign': { var inp = document.getElementById('campaign-topic'); addCampaignFlow(inp ? inp.value : ''); return; }
      case 'quick-campaign': addCampaignFlow(ds.topic); return;
      case 'refresh-campaign': refreshCampaignFlow(ds.cm); return;
      case 'rm-campaign': S.removeCampaign(st, ds.cm); return render();

      /* ---- simulator ---- */
      case 'sim-watch': return simWatch();
      case 'sim-step': return simStep();
      case 'sim-batch': return simBatch(+ds.n);
    }
  }

  /* ========================= FLOW HELPERS ========================= */
  function startGame() {
    var s = App.setup;
    var seed = s.seed === '' ? undefined : (parseInt(s.seed, 10) || hashStr(s.seed));
    App.state = S.createGame({
      players: s.players.map(function (p) { return { name: p.name, color: p.color, isAI: p.isAI }; }),
      voterCount: s.voterCount, seed: seed,
    });
    App.view = 'play';
    render();
  }
  function hashStr(str) { var h = 0; for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return Math.abs(h); }

  function maybeAutoDraft() {
    if (!App.autoBots) return;
    var cur = S.draftCurrent(App.state);
    if (cur) { var p = App.state.players.find(function (x) { return x.id === cur.playerId; });
      if (p && p.isAI) setTimeout(function () { if (App.view === 'play') { S.draftTake(App.state, S.AI.draftPick(App.state)); render(); } }, 250); }
  }
  function maybeAutoBot() {
    if (!App.autoBots) return;
    var p = S.currentPlayer(App.state);
    if (p && p.isAI && App.state.phase === 'main') {
      setTimeout(function () { if (App.view === 'play' && App.state.phase === 'main' && S.currentPlayer(App.state).isAI) { S.AI.takeTurn(App.state); render(); } }, 500);
    }
  }

  /* ----- simulator helpers ----- */
  function simNewGame() {
    var n = +document.getElementById('sim-n').value;
    var v = +document.getElementById('sim-v').value;
    var players = [];
    for (var i = 0; i < n; i++) players.push({ name: 'Bot ' + (i + 1), color: S.PLAYER_COLORS[i].key, isAI: true });
    var st = S.createGame({ players: players, voterCount: v });
    S.autoElection(st);
    while (st.phase === 'draft') S.draftTake(st, S.AI.draftPick(st));
    return st;
  }
  function simStep() {
    if (!App.state || App.state.phase === 'ended') App.state = simNewGame();
    if (App.state.phase === 'main') S.AI.takeTurn(App.state);
    render();
  }
  function simWatch() {
    App.sim.speed = +document.getElementById('sim-speed').value;
    App.state = simNewGame();
    render();
    clearInterval(App.sim.timer);
    var tick = function () {
      if (!App.state || App.state.phase === 'ended' || App.view !== 'sim') { clearInterval(App.sim.timer); render(); return; }
      S.AI.takeTurn(App.state); render();
    };
    if (App.sim.speed === 0) { while (App.state.phase === 'main') S.AI.takeTurn(App.state); render(); }
    else App.sim.timer = setInterval(tick, App.sim.speed);
  }
  function simBatch(N) {
    var n = +document.getElementById('sim-n').value;
    var v = +document.getElementById('sim-v').value;
    var wins = {}, turnSum = 0, finished = 0, voteSum = 0;
    for (var g = 0; g < N; g++) {
      var players = [];
      for (var i = 0; i < n; i++) players.push({ name: 'Bot ' + (i + 1), color: S.PLAYER_COLORS[i].key, isAI: true });
      var st = S.createGame({ players: players, voterCount: v, seed: g * 101 + 7 });
      S.autoElection(st);
      while (st.phase === 'draft') S.draftTake(st, S.AI.draftPick(st));
      var guard = 0;
      while (st.phase === 'main' && guard++ < 5000) S.AI.takeTurn(st);
      if (st.phase === 'ended') {
        finished++; turnSum += st.turnNumber;
        var w = st.players.find(function (p) { return p.id === st.winner; });
        wins[w.name] = (wins[w.name] || 0) + 1; voteSum += w.votes;
      }
    }
    var seatRows = Object.keys(wins).sort().map(function (k) {
      return '<tr><td>' + k + '</td><td>' + wins[k] + '</td><td>' + (100 * wins[k] / finished).toFixed(1) + '%</td></tr>';
    }).join('');
    document.getElementById('sim-stats').innerHTML =
      '<div class="card"><div class="hd">📊 Batch results — ' + finished + '/' + N + ' games (' + n + ' players, ' + v + ' blocs)</div>' +
      '<div class="bd col"><div class="row"><span class="pill">Avg turns/game: <b>&nbsp;' + (turnSum / finished).toFixed(1) + '</b></span>' +
      '<span class="pill">Avg winning votes: <b>&nbsp;' + (voteSum / finished).toFixed(1) + '</b></span></div>' +
      '<table class="stats"><thead><tr><th>Seat</th><th>Wins</th><th>Win rate</th></tr></thead><tbody>' + seatRows + '</tbody></table>' +
      '<p class="small muted">A roughly even spread (with a mild first-mover edge) means the seating/draft is fairly balanced.</p></div></div>';
  }

  /* ========================= BOOTSTRAP ========================= */
  S.boot = function () {
    $app = document.getElementById('app');
    document.body.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-act]');
      if (!t) return;
      var act = t.getAttribute('data-act');
      handle(act, datasetOf(t), ev);
    });
    document.body.addEventListener('input', function (ev) {
      var t = ev.target.closest('[data-act]');
      if (!t) return;
      var act = t.getAttribute('data-act');
      if (act === 'set-name' || act === 'set-seed' || act === 'set-voters' || act === 'set-ai') handle(act, datasetOf(t), ev);
    });
    render();
  };
  function datasetOf(el) {
    var d = {};
    ['i', 'c', 'r', 'b', 't', 'mb', 'n', 'cm', 'topic'].forEach(function (k) { if (el.hasAttribute('data-' + k)) d[k] = el.getAttribute('data-' + k); });
    return d;
  }

})(window.SHASN);
