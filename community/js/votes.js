// Community votes on Local Resources rows ("useful" / "not useful").
//
// Off until the vote service is running: the two meta tags in
// community/index.html (votes-api and votes-sitekey) start empty, and while
// either is empty nothing here fetches, loads or shows anything.
// The service itself is in workers/votes/ (see its README for setup).

import { norm } from './config.js?v=ef6e84e0b3';

const KEY_RE = /^(NSW|VIC|QLD|SA|WA|TAS|NT|ACT)\|[^|\u0000-\u001f]{0,80}\|[^|\u0000-\u001f]{1,120}\|[^|\u0000-\u001f]{0,80}$/;
const DEVICE_STORE = 'cm-voter';
const MINE_STORE = 'cm-votes';
const PASS_STORE = 'cm-vote-pass';
const CACHE_MS = 5 * 60 * 1000;
const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let cfg;
const cache = new Map();

function meta(doc, name) {
  const el = doc && doc.querySelector && doc.querySelector(`meta[name="${name}"]`);
  return el ? String(el.getAttribute('content') || '').trim() : '';
}

/** The service settings, or null while voting is off. */
export function votesConfig(doc = globalThis.document) {
  if (cfg !== undefined && doc === globalThis.document) return cfg;
  const api = meta(doc, 'votes-api').replace(/\/+$/, '');
  const sitekey = meta(doc, 'votes-sitekey');
  const ok = /^https:\/\/[a-z0-9.-]+(\/[A-Za-z0-9._~/-]*)?$/i.test(api) && /^[A-Za-z0-9_-]{8,}$/.test(sitekey);
  const out = ok ? { api, sitekey } : null;
  if (doc === globalThis.document) cfg = out;
  return out;
}
export const votesOn = () => !!votesConfig();

/** The key a row is voted under: state|council|name|town, the same shape as
 *  the map's place keys. Null when the row has no usable name. */
export function voteKey(r, sel) {
  if (!r || !sel) return null;
  const k = `${sel.st}|${norm(r.lga || sel.lga)}|${norm(r.n)}|${norm(r.town)}`;
  return KEY_RE.test(k) ? k : null;
}

function store(kind) { try { return kind === 'session' ? sessionStorage : localStorage; } catch { return null; } }
function readJSON(kind, key) {
  try { const v = JSON.parse((store(kind) && store(kind).getItem(key)) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; }
}
function writeJSON(kind, key, v) { try { store(kind).setItem(key, JSON.stringify(v)); } catch { /* private mode */ } }

function deviceId() {
  let id = '';
  try { id = localStorage.getItem(DEVICE_STORE) || ''; } catch { /* private mode */ }
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    const b = new Uint8Array(18);
    crypto.getRandomValues(b);
    id = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    try { localStorage.setItem(DEVICE_STORE, id); } catch { /* private mode: a new id each visit */ }
  }
  return id;
}

/** This browser's own vote on a row: 1, -1 or 0. */
export function myVote(key) {
  const mine = readJSON('local', MINE_STORE) || {};
  return mine[key] === 1 || mine[key] === -1 ? mine[key] : 0;
}

/** Totals for a state: { votes: { key: net }, paused: Set }. Null on any
 *  failure, so the list keeps its starting order. */
export async function loadVotes(st, fetchFn = globalThis.fetch) {
  const c = votesConfig();
  if (!c) return null;
  const hit = cache.get(st);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  try {
    const res = await fetchFn(`${c.api}/scores?st=${encodeURIComponent(st)}`, { credentials: 'omit' });
    if (!res.ok) return null;
    const out = await res.json();
    const votes = {};
    for (const [k, v] of Object.entries((out && out.votes) || {})) if (Number.isFinite(v)) votes[k] = v;
    const data = { votes, paused: new Set(Array.isArray(out.paused) ? out.paused : []) };
    cache.set(st, { at: Date.now(), data });
    return data;
  } catch { return null; }
}

let turnstileP = null;
function loadTurnstile() {
  if (globalThis.turnstile) return Promise.resolve(globalThis.turnstile);
  if (!turnstileP) {
    turnstileP = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = TURNSTILE_SRC;
      s.async = true;
      s.onload = () => (globalThis.turnstile ? resolve(globalThis.turnstile) : reject(new Error('no turnstile')));
      s.onerror = () => { turnstileP = null; reject(new Error('turnstile failed to load')); };
      document.head.appendChild(s);
    });
  }
  return turnstileP;
}

/** Ask Cloudflare's spam check for a one-time token. Most visitors see
 *  nothing; a few get a box to tick in #vote-check, which moves to sit
 *  just under `near` (the row's vote buttons) while it is up. */
async function checkToken(near) {
  const c = votesConfig();
  const ts = await loadTurnstile();
  const box = document.getElementById('vote-check');
  if (!box) throw new Error('no check box');
  const home = box.parentNode;
  const homeNext = box.nextSibling;
  if (near && near.isConnected && typeof near.after === 'function') {
    near.after(box);
  }
  box.hidden = false;
  box.innerHTML = '';
  const slot = document.createElement('div');
  box.appendChild(slot);
  try {
    return await new Promise((resolve, reject) => {
      ts.render(slot, {
        sitekey: c.sitekey,
        appearance: 'interaction-only',
        action: 'vote',
        callback: resolve,
        'error-callback': () => reject(new Error('check failed')),
        'expired-callback': () => reject(new Error('check expired')),
      });
    });
  } finally {
    box.hidden = true;
    box.innerHTML = '';
    // Put the box back where the page keeps it, so a list redraw can't lose it.
    if (home && box.parentNode !== home) {
      home.insertBefore(box, homeNext && homeNext.parentNode === home ? homeNext : null);
    }
  }
}

/** Send a vote. Resolves to 'ok', 'paused', 'limit' or 'failed'. */
export async function castVote(key, v, near) {
  const c = votesConfig();
  if (!c || !key) return 'failed';
  const post = async (extra) => {
    const res = await fetch(`${c.api}/vote`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key, v, device: deviceId(), ...extra }),
    });
    let out = {};
    try { out = await res.json(); } catch { /* empty */ }
    if (out.pass) writeJSON('session', PASS_STORE, { pass: out.pass });
    return { status: res.status, out };
  };
  try {
    const saved = readJSON('session', PASS_STORE);
    let r = saved && saved.pass ? await post({ pass: saved.pass }) : { status: 403, out: { check: true } };
    if (r.status === 403 && r.out.check) r = await post({ token: await checkToken(near) });
    if (r.status === 200 && r.out.ok) {
      const mine = readJSON('local', MINE_STORE) || {};
      if (v === 0) delete mine[key]; else mine[key] = v;
      writeJSON('local', MINE_STORE, mine);
      for (const hit of cache.values()) {
        // Show this browser's own vote straight away on a revisit.
        hit.at = 0;
      }
      return 'ok';
    }
    if (r.out.paused) return 'paused';
    if (r.out.limit) return 'limit';
    return 'failed';
  } catch { return 'failed'; }
}

/** The two buttons under a row. Empty while voting is off or the row's
 *  votes are paused. */
export function voteControls(key, paused, esc) {
  if (!votesOn() || !key || (paused && paused.has(key))) return '';
  const mine = myVote(key);
  const k = esc(key);
  return `<span class="vote" role="group" aria-label="Was this useful?"><span class="vote-q">Useful?</span>`
    + `<button type="button" class="vote-btn" data-vote="1" data-vkey="${k}" aria-pressed="${mine === 1}">Yes</button>`
    + `<button type="button" class="vote-btn" data-vote="-1" data-vkey="${k}" aria-pressed="${mine === -1}">No</button>`
    + `<span class="vote-note" aria-live="polite"></span></span>`;
}
