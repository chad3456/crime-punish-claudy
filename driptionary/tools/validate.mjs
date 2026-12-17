#!/usr/bin/env node
// Validates driptionary/entries.json. Exit code 1 on any error.
//   node driptionary/tools/validate.mjs          check
//   node driptionary/tools/validate.mjs --fix    also rewrite the file in canonical
//                                                one-entry-per-line format
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entriesPath = join(root, 'entries.json');
const countries = JSON.parse(readFileSync(join(root, 'countries.json'), 'utf8'));

const CATS = ['Algospeak', 'Brainrot', 'Clout', 'Dunk', 'Fandom', 'Gamer', 'Insult', 'Manosphere'];
const CONF = ['paper', 'credited', 'murky', 'folk'];
const VIA = ['editor', 'harvest'];
const TEXT = { t: 40, p: 40, pos: 20, def: 240, chat: 200, grand: 220, ex: 180,
  who: 90, when: 60, where: 90, story: 460, note: 170 };
const REQUIRED = ['id', 't', 'pos', 'def', 'chat', 'grand', 'ex', 'who', 'when', 'where', 'story', 'note'];

const errors = [];
const err = (i, id, msg) => errors.push(`#${i} ${id || '?'}: ${msg}`);

let raw, D;
try {
  raw = readFileSync(entriesPath, 'utf8');
  D = JSON.parse(raw);
} catch (e) {
  console.error('entries.json is not valid JSON: ' + e.message);
  process.exit(1);
}
if (!Array.isArray(D)) { console.error('entries.json must be an array'); process.exit(1); }

const today = new Date();
const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
const seenId = new Set(), seenTerm = new Map();
const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

D.forEach((d, i) => {
  const id = d && d.id;
  if (!d || typeof d !== 'object') return err(i, id, 'entry is not an object');

  for (const k of REQUIRED) {
    if (typeof d[k] !== 'string' || !d[k].trim()) err(i, id, `missing or empty "${k}"`);
  }
  if (typeof d.p !== 'string') err(i, id, '"p" (pronunciation) must be a string, may be empty');
  for (const [k, max] of Object.entries(TEXT)) {
    if (typeof d[k] === 'string') {
      if (d[k].length > max) err(i, id, `"${k}" is ${d[k].length} chars (max ${max})`);
      if (/[<>]/.test(d[k])) err(i, id, `"${k}" contains < or > (no HTML allowed)`);
      if (d[k] !== d[k].trim()) err(i, id, `"${k}" has leading/trailing whitespace`);
    }
  }

  if (typeof id === 'string') {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) err(i, id, 'id must be lowercase-kebab-case');
    if (seenId.has(id)) err(i, id, 'duplicate id');
    seenId.add(id);
  }
  if (typeof d.t === 'string') {
    const n = norm(d.t);
    if (seenTerm.has(n)) err(i, id, `duplicate term (same as "${seenTerm.get(n)}")`);
    seenTerm.set(n, d.t);
  }

  if (!Number.isInteger(d.s) || d.s < 1 || d.s > 5) err(i, id, '"s" (spice) must be an integer 1–5');
  if (!CATS.includes(d.cat)) err(i, id, `"cat" must be one of ${CATS.join(', ')}`);
  if (!CONF.includes(d.conf)) err(i, id, `"conf" must be one of ${CONF.join(', ')}`);
  if (!VIA.includes(d.via)) err(i, id, `"via" must be one of ${VIA.join(', ')}`);

  if (!countries[d.o]) err(i, id, `"o" country code "${d.o}" not in countries.json`);
  if (!Array.isArray(d.h)) err(i, id, '"h" must be an array of country codes');
  else {
    if (d.h.length > 6) err(i, id, '"h" has more than 6 countries');
    if (new Set(d.h).size !== d.h.length) err(i, id, '"h" has duplicates');
    for (const c of d.h) if (!countries[c]) err(i, id, `"h" country code "${c}" not in countries.json`);
    if (d.h.includes(d.o)) err(i, id, '"h" must not repeat the birth country "o"');
  }

  if (typeof d.added !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.added) || isNaN(new Date(d.added + 'T12:00:00'))) {
    err(i, id, '"added" must be a YYYY-MM-DD date');
  } else if (d.added > todayStr) err(i, id, '"added" is in the future');

  if (!Array.isArray(d.sources)) err(i, id, '"sources" must be an array of URLs');
  else {
    for (const u of d.sources) if (typeof u !== 'string' || !/^https:\/\/[^\s"<>]+$/.test(u)) err(i, id, `bad source URL: ${u}`);
    if (d.via === 'harvest') {
      if (d.sources.length < 2) err(i, id, 'harvested entries need at least 2 sources');
      const hosts = new Set(d.sources.map((u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } }));
      if (hosts.size < 2) err(i, id, 'harvested entries need sources from at least 2 different sites');
    }
  }

  const allowed = new Set([...REQUIRED, 'p', 's', 'cat', 'conf', 'o', 'h', 'added', 'via', 'sources']);
  for (const k of Object.keys(d)) if (!allowed.has(k)) err(i, id, `unknown field "${k}"`);
});

const canonical = '[\n' + D.map((d) => JSON.stringify(d)).join(',\n') + '\n]\n';
if (process.argv.includes('--fix')) {
  if (raw !== canonical) { writeFileSync(entriesPath, canonical); console.log('Rewrote entries.json in canonical format.'); }
} else if (raw !== canonical) {
  errors.push('entries.json is not in canonical format (one entry per line) — run with --fix');
}

if (errors.length) {
  console.error(`✗ ${errors.length} problem(s) in entries.json:\n  ` + errors.join('\n  '));
  process.exit(1);
}
const harvested = D.filter((d) => d.via === 'harvest').length;
console.log(`✓ entries.json OK — ${D.length} entries (${harvested} harvested by the agent)`);
