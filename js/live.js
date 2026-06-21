/*
 * Shashn — Digital Edition
 * live.js  ·  Real-world "public consensus" for campaign topics
 *
 * Given a topic like "Equal Rights for all", this module:
 *   1. Classifies it onto one of the four political axes and decides which
 *      pole the "for" side maps to.
 *   2. Best-effort fetches live signals from Polymarket (prediction markets)
 *      and Reddit (discussion sentiment).
 *   3. Falls back to a deterministic opinion model when a source is blocked
 *      by CORS, is offline, or returns nothing — so the game ALWAYS runs.
 *
 * Output: a consensus object
 *   { value: -1..1 (+ = public favours the "for" side),
 *     confidence: 0..1,
 *     sources: [{ name, ok, value, detail, url }],
 *     simulated: bool }
 */
window.SHASN = window.SHASN || {};

(function (S) {
  'use strict';
  S.Live = {};

  /* ---------------------------------------------------------------- *
   * 1. Topic → axis classifier
   * Each axis has keyword cues and a notion of which side is the
   * progressive / "for change" pole (axisSign = +1 means that pole is
   * the POSITIVE/left pole in our internal vector convention).
   * ---------------------------------------------------------------- */
  var THEMES = [
    // axis, forLabel, againstLabel, axisSign(+1 => for-side is positive/left pole), keywords, seedLean(-1..1 default public mood)
    { axis: 'soc', forLabel: 'Progressive', againstLabel: 'Traditional', axisSign: 1,
      kw: ['equal rights', 'equality', 'lgbt', 'gay', 'marriage', 'gender', 'abortion', 'choice', 'diversity', 'racism', 'civil rights', 'trans', 'feminis', 'secular', 'religio', 'drug'],
      seed: 0.35 },
    { axis: 'eco', forLabel: 'State / Redistribution', againstLabel: 'Free Market', axisSign: 1,
      kw: ['tax', 'wealth', 'rich', 'minimum wage', 'union', 'welfare', 'ubi', 'healthcare', 'public', 'nationali', 'housing', 'inequality', 'corporat', 'billionaire', 'subsid'],
      seed: 0.2 },
    { axis: 'gov', forLabel: 'Liberty / Rights', againstLabel: 'Order / Authority', axisSign: 1,
      kw: ['privacy', 'surveillance', 'free speech', 'censorship', 'police', 'protest', 'gun', 'rights', 'liberty', 'encryption', 'authoritarian', 'democracy', 'court', 'judiciary'],
      seed: 0.1 },
    { axis: 'nat', forLabel: 'Globalist / Open', againstLabel: 'Nationalist', axisSign: 1,
      kw: ['immigration', 'migrant', 'border', 'climate', 'foreign', 'globali', 'trade', 'war', 'nato', 'sovereign', 'nationalis', 'tariff', 'refugee', 'aid'],
      seed: 0.0 },
  ];

  S.Live.classify = function (topic) {
    var t = (topic || '').toLowerCase();
    var best = THEMES[0], bestHits = -1;
    THEMES.forEach(function (th) {
      var hits = th.kw.reduce(function (n, k) { return n + (t.indexOf(k) >= 0 ? 1 : 0); }, 0);
      if (hits > bestHits) { bestHits = hits; best = th; }
    });
    return {
      axis: best.axis,
      forLabel: best.forLabel,
      againstLabel: best.againstLabel,
      axisSign: best.axisSign,
      seed: best.seed,
      matched: bestHits > 0,
    };
  };

  /* ---------------------------------------------------------------- *
   * Small helpers
   * ---------------------------------------------------------------- */
  function hash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0); }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, ms);
      promise.then(function (v) { if (!done) { done = true; clearTimeout(timer); resolve(v); } })
             .catch(function () { if (!done) { done = true; clearTimeout(timer); resolve(null); } });
    });
  }

  // Route a request through the local server's proxy (see server.js), which
  // adds CORS headers so Reddit/Polymarket are readable from the browser.
  function proxied(target) { return '/api/proxy?url=' + encodeURIComponent(target); }

  // Try a list of URLs in order; resolve with the first that returns JSON.
  function seqFetchJSON(urls, ms) {
    var i = 0;
    function attempt() {
      if (i >= urls.length) return Promise.resolve(null);
      var u = urls[i++];
      return withTimeout(fetch(u).then(function (r) { return r.ok ? r.json() : null; }), ms)
        .then(function (json) { return json != null ? json : attempt(); });
    }
    return attempt();
  }

  // Tiny sentiment lexicon for headline polarity (toward the "for"/change side).
  var POS = ['support', 'win', 'right', 'progress', 'reform', 'protect', 'historic', 'legal', 'equal', 'approve', 'pass', 'victory', 'hope'];
  var NEG = ['ban', 'oppose', 'reject', 'against', 'crackdown', 'block', 'illegal', 'fail', 'threat', 'crisis', 'fraud', 'repeal'];
  function headlinePolarity(text) {
    var t = text.toLowerCase(), s = 0;
    POS.forEach(function (w) { if (t.indexOf(w) >= 0) s += 1; });
    NEG.forEach(function (w) { if (t.indexOf(w) >= 0) s -= 1; });
    return s;
  }

  /* ---------------------------------------------------------------- *
   * 2a. Polymarket (prediction markets) — usually CORS-friendly
   * We search active markets for the topic keywords and read the YES
   * probability as a proxy for the public's expected outcome.
   * ---------------------------------------------------------------- */
  function fetchPolymarket(topic) {
    var api = 'https://gamma-api.polymarket.com/markets?closed=false&active=true&limit=80&order=volume&ascending=false';
    // Polymarket is usually CORS-open, so try it directly first, then the proxy.
    return seqFetchJSON([api, proxied(api)], 6000).then(function (data) {
      if (!Array.isArray(data)) return null;
      var words = topic.toLowerCase().split(/\s+/).filter(function (w) { return w.length > 3; });
      var hits = data.filter(function (m) {
        var q = (m.question || '').toLowerCase();
        return words.some(function (w) { return q.indexOf(w) >= 0; });
      }).slice(0, 6);
      if (!hits.length) return null;
      var vals = [];
      hits.forEach(function (m) {
        var p = null;
        try {
          var prices = typeof m.outcomePrices === 'string' ? JSON.parse(m.outcomePrices) : m.outcomePrices;
          if (prices && prices.length) p = parseFloat(prices[0]);
        } catch (e) { /* ignore */ }
        if (p != null && !isNaN(p)) vals.push(p);
      });
      if (!vals.length) return null;
      var avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
      return {
        name: 'Polymarket', ok: true, value: clamp(avg * 2 - 1, -1, 1),
        detail: hits.length + ' market(s), avg YES ' + Math.round(avg * 100) + '%',
        url: 'https://polymarket.com/markets?_q=' + encodeURIComponent(topic),
      };
    });
  }

  /* ---------------------------------------------------------------- *
   * 2b. Reddit — blocked by CORS from a browser, so we go through the
   * local proxy (server.js) first; direct is the fallback (works in Node).
   * ---------------------------------------------------------------- */
  function fetchReddit(topic) {
    var api = 'https://www.reddit.com/search.json?q=' + encodeURIComponent(topic) + '&sort=top&t=year&limit=25';
    return seqFetchJSON([proxied(api), api], 6000).then(function (data) {
      var posts = data && data.data && data.data.children;
      if (!posts || !posts.length) return null;
      var polSum = 0, ratioSum = 0, n = 0;
      posts.forEach(function (c) {
        var d = c.data; if (!d) return;
        polSum += headlinePolarity(d.title || '') * Math.log10((d.score || 0) + 10);
        ratioSum += (d.upvote_ratio != null ? d.upvote_ratio : 0.5);
        n++;
      });
      if (!n) return null;
      var pol = polSum / n;           // crude title polarity, score-weighted
      var ratio = ratioSum / n;       // 0.5 neutral .. 1 strongly upvoted
      var value = clamp(pol / 3 + (ratio - 0.5), -1, 1);
      return {
        name: 'Reddit', ok: true, value: value,
        detail: n + ' top posts · avg upvote ' + Math.round(ratio * 100) + '%',
        url: 'https://www.reddit.com/search/?q=' + encodeURIComponent(topic),
      };
    });
  }

  /* ---------------------------------------------------------------- *
   * 2c. Deterministic fallback "opinion model"
   * Stable per-topic, blends the theme's seed mood with a topic-hash
   * jitter so different phrasings differ but replay identically.
   * ---------------------------------------------------------------- */
  function fallbackModel(topic, cls) {
    var h = hash(topic.toLowerCase());
    var jitter = ((h % 1000) / 1000) * 0.8 - 0.4;       // -0.4 .. +0.4
    var value = clamp(cls.seed + jitter, -1, 1);
    return {
      name: 'Opinion model', ok: true, value: value, simulated: true,
      detail: 'deterministic estimate (no live data)',
      url: null,
    };
  }

  /* ---------------------------------------------------------------- *
   * 3. Combine everything into one consensus
   * ---------------------------------------------------------------- */
  S.Live.fetchConsensus = function (topic, cls) {
    cls = cls || S.Live.classify(topic);
    var canFetch = (typeof fetch === 'function');
    var jobs = canFetch ? [fetchPolymarket(topic), fetchReddit(topic)] : [Promise.resolve(null), Promise.resolve(null)];
    return Promise.all(jobs).then(function (res) {
      var sources = [];
      var live = res.filter(Boolean);
      live.forEach(function (s) { sources.push(s); });

      // Always include the model; it carries the weight when live data is thin.
      var model = fallbackModel(topic, cls);

      // Weighted blend: live sources count more than the model.
      var weighted = 0, wsum = 0;
      live.forEach(function (s) { weighted += s.value * 1.0; wsum += 1.0; });
      weighted += model.value * 0.5; wsum += 0.5;
      var value = wsum ? weighted / wsum : model.value;

      // Confidence rises with how many live sources actually answered.
      var liveCount = live.length;
      var confidence = clamp(0.35 + liveCount * 0.3, 0.35, 0.95);

      // Note any sources we TRIED but that failed (helps explain CORS).
      if (canFetch) {
        if (!live.some(function (s) { return s.name === 'Polymarket'; }))
          sources.push({ name: 'Polymarket', ok: false, detail: 'no match / unreachable', url: 'https://polymarket.com' });
        if (!live.some(function (s) { return s.name === 'Reddit'; }))
          sources.push({ name: 'Reddit', ok: false, detail: 'no results (run via node server.js for the proxy)', url: 'https://www.reddit.com/search/?q=' + encodeURIComponent(topic) });
      }
      sources.push(model);

      return {
        value: clamp(value, -1, 1),
        confidence: confidence,
        simulated: liveCount === 0,
        sources: sources,
        ts: Date.now(),
      };
    });
  };

})(window.SHASN);
