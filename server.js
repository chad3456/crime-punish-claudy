/*
 * Shashn — Digital Edition · server.js
 * A tiny, dependency-free server that does two jobs:
 *   1. Serves the static game files.
 *   2. Proxies the live data APIs so the browser can read them WITHOUT
 *      hitting CORS — most importantly Reddit, which blocks cross-origin
 *      browser requests. Polymarket usually works directly but is allowed
 *      here too as a fallback.
 *
 * Run:  node server.js          (then open http://localhost:8000)
 *       PORT=3000 node server.js
 *
 * The proxy is locked to an allowlist of hosts, so it is NOT an open proxy.
 */
'use strict';

var http = require('http');
var https = require('https');
var fs = require('fs');
var path = require('path');
var url = require('url');

var PORT = process.env.PORT || 8000;
var ROOT = __dirname;

// Only these hosts may be proxied. Keeps this from becoming an SSRF/open proxy.
var ALLOW_HOSTS = [
  'www.reddit.com', 'reddit.com', 'oauth.reddit.com',
  'gamma-api.polymarket.com', 'clob.polymarket.com', 'polymarket.com',
];

var MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
};

function send(res, status, headers, body) {
  res.writeHead(status, headers);
  res.end(body);
}

/* ---- /api/proxy?url=<encoded> --------------------------------------- */
function handleProxy(req, res, target) {
  var parsed;
  try { parsed = new url.URL(target); } catch (e) {
    return send(res, 400, { 'Content-Type': 'application/json' }, JSON.stringify({ error: 'bad url' }));
  }
  if (parsed.protocol !== 'https:' || ALLOW_HOSTS.indexOf(parsed.hostname) < 0) {
    return send(res, 403, { 'Content-Type': 'application/json' }, JSON.stringify({ error: 'host not allowed: ' + parsed.hostname }));
  }

  var opts = {
    method: 'GET',
    headers: {
      // Reddit returns 429 without a descriptive, non-browser User-Agent.
      'User-Agent': 'shashn-game/1.0 (local proxy)',
      'Accept': 'application/json',
    },
  };

  var upstream = https.request(parsed, opts, function (up) {
    var chunks = [];
    up.on('data', function (c) { chunks.push(c); });
    up.on('end', function () {
      var body = Buffer.concat(chunks);
      send(res, up.statusCode || 502, {
        'Content-Type': up.headers['content-type'] || 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      }, body);
    });
  });
  upstream.setTimeout(8000, function () { upstream.destroy(new Error('timeout')); });
  upstream.on('error', function (err) {
    send(res, 502, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      JSON.stringify({ error: 'upstream failed', detail: String(err && err.message) }));
  });
  upstream.end();
}

/* ---- static files --------------------------------------------------- */
function handleStatic(req, res, pathname) {
  var rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  var filePath = path.join(ROOT, rel);
  // Block path traversal outside the project root.
  if (filePath.indexOf(ROOT) !== 0) return send(res, 403, {}, 'Forbidden');

  fs.readFile(filePath, function (err, data) {
    if (err) return send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found: ' + rel);
    var ext = path.extname(filePath).toLowerCase();
    send(res, 200, { 'Content-Type': MIME[ext] || 'application/octet-stream' }, data);
  });
}

http.createServer(function (req, res) {
  var u = url.parse(req.url, true);
  if (u.pathname === '/api/proxy') {
    var target = u.query.url;
    if (!target) return send(res, 400, { 'Content-Type': 'application/json' }, JSON.stringify({ error: 'missing url' }));
    return handleProxy(req, res, target);
  }
  handleStatic(req, res, u.pathname);
}).listen(PORT, function () {
  console.log('Shashn running →  http://localhost:' + PORT);
  console.log('Live data proxy →  /api/proxy?url=…  (allowed: ' + ALLOW_HOSTS.join(', ') + ')');
});
