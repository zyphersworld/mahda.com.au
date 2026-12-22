// Community Map vote service: a Cloudflare Worker with a D1 database.
//
// Visitors mark a Local Resources row "useful" or "not useful". The site asks
// this service for each state's totals and blends them into its own starting
// order (community/js/rank.js caps the effect, so votes nudge the order and
// never replace it).
//
//   GET  /scores?st=VIC          totals for one state, and paused rows
//   POST /vote                   { key, v: 1 | -1 | 0, device, token | pass }
//   POST /admin/pause            { key, note }      (Authorization: Bearer ADMIN_TOKEN)
//   POST /admin/unpause          { key }
//   GET  /admin/top?st=VIC       most-voted rows, to look over for spam
//   POST /interest               { tiles: [{ t: '11/x/y', k: 'l' | 'f' }] }  map squares with few places
//   GET  /interest/top           busiest sparse squares this week (5+ networks)
//
// Spam checks: a Cloudflare Turnstile token on the first vote of a visit,
// then a signed pass for two hours; one vote per browser per row (a change
// replaces it); a daily cap per network. Old votes fade: a vote counts half
// after a year, so the list keeps up with what people find useful now.
//
// Secrets (never in the repo): TURNSTILE_SECRET, ADMIN_TOKEN.
// Vars: ALLOWED_ORIGINS (comma separated). Binding: DB (D1).
// One file on purpose, so it can be pasted into the dashboard editor.

const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'NT', 'ACT'];
const KEY_RE = /^(NSW|VIC|QLD|SA|WA|TAS|NT|ACT)\|[^|\u0000-\u001f]{0,80}\|[^|\u0000-\u001f]{1,120}\|[^|\u0000-\u001f]{0,80}$/;
const DEVICE_RE = /^[A-Za-z0-9_-]{16,64}$/;
const DAILY_CAP = 40;            // vote changes per network per day
const PASS_SECONDS = 2 * 3600;   // a Turnstile check covers two hours of votes
const HALF_LIFE_MONTHS = 12;     // a vote counts half after a year
const MAX_BODY = 2048;
const TILE_RE = /^11\/(\d{4})\/(\d{4})$/;
const TILE_X = [1650, 1910];     // zoom-11 tiles that cover Australia
const TILE_Y = [1040, 1360];
const INTEREST_CAP = 30;         // squares counted per network per day
const INTEREST_MIN = 5;          // networks a square needs before it is listed
const INTEREST_DAYS = 7;         // window for the top list
const INTEREST_KEEP_DAYS = 90;   // daily totals kept this long
const TOP_TTL = 600;
let topMemo = null;

const enc = new TextEncoder();

// Per-instance memory of each state's totals for two minutes, so busy
// moments read the database once rather than on every map visit.
const SCORE_TTL = 120;
const scoreMemo = new Map();

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

function origins(env) {
  return String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function cors(req, env) {
  const o = req.headers.get('Origin') || '';
  if (!origins(env).includes(o)) return {};
  return {
    'Access-Control-Allow-Origin': o,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

async function sha256hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sameString(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function today(now) { return new Date(now * 1000).toISOString().slice(0, 10); }

async function makePass(env, voter, now) {
  const exp = now + PASS_SECONDS;
  const body = `${voter}.${exp}`;
  return `${exp}.${await hmac(env.TURNSTILE_SECRET + '|pass', body)}`;
}

async function passOk(env, voter, pass, now) {
  const m = /^(\d{10})\.([A-Za-z0-9_-]{20,})$/.exec(String(pass || ''));
  if (!m || Number(m[1]) < now) return false;
  return sameString(m[2], await hmac(env.TURNSTILE_SECRET + '|pass', `${voter}.${m[1]}`));
}

async function turnstileOk(env, token, ip) {
  if (!token || String(token).length > 2048) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', String(token));
  if (ip) form.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  if (!res.ok) return false;
  const out = await res.json();
  if (!out.success) return false;
  const hosts = origins(env).map((o) => { try { return new URL(o).hostname; } catch { return ''; } });
  return !out.hostname || hosts.includes(out.hostname);
}

async function readBody(req) {
  const text = await req.text();
  if (text.length > MAX_BODY) return null;
  try { const v = JSON.parse(text); return v && typeof v === 'object' ? v : null; } catch { return null; }
}

/** Fade weight for a vote `months` old. */
function weight(months) { return Math.pow(0.5, Math.max(0, months) / HALF_LIFE_MONTHS); }

async function scores(env, st, now) {
  const hit = scoreMemo.get(st);
  if (hit && hit.db === env.DB && now - hit.at < SCORE_TTL) return hit.data;
  const data = await readScores(env, st, now);
  scoreMemo.set(st, { at: now, db: env.DB, data });
  return data;
}

async function readScores(env, st, now) {
  const rows = await env.DB.prepare(
    `SELECT rkey, SUM(v) AS s, CAST((?1 - ts) / 2592000 AS INTEGER) AS m
       FROM votes WHERE st = ?2 GROUP BY rkey, m`,
  ).bind(now, st).all();
  const paused = await env.DB.prepare('SELECT rkey FROM paused WHERE st = ?1').bind(st).all();
  const stop = new Set((paused.results || []).map((r) => r.rkey));
  const votes = {};
  for (const r of rows.results || []) {
    if (stop.has(r.rkey)) continue;
    votes[r.rkey] = (votes[r.rkey] || 0) + r.s * weight(r.m);
  }
  for (const k of Object.keys(votes)) {
    const v = Math.round(votes[k] * 10) / 10;
    if (v === 0) delete votes[k]; else votes[k] = v;
  }
  return { st, votes, paused: [...stop] };
}

async function vote(req, env, now) {
  const b = await readBody(req);
  if (!b) return json({ ok: false, error: 'bad request' }, 400);
  const key = String(b.key || '');
  const v = Number(b.v);
  const device = String(b.device || '');
  if (!KEY_RE.test(key) || ![1, -1, 0].includes(v) || !DEVICE_RE.test(device)) return json({ ok: false, error: 'bad request' }, 400);

  const ip = req.headers.get('CF-Connecting-IP') || '';
  const voter = await sha256hex('voter|' + device);
  let pass = null;
  if (!(await passOk(env, voter, b.pass, now))) {
    if (!(await turnstileOk(env, b.token, ip))) return json({ ok: false, error: 'check failed', check: true }, 403);
    pass = await makePass(env, voter, now);
  }

  const st = key.slice(0, key.indexOf('|'));
  const isPaused = await env.DB.prepare('SELECT 1 AS p FROM paused WHERE rkey = ?1').bind(key).first();
  if (isPaused) return json({ ok: false, error: 'paused', paused: true, pass }, 409);

  const day = today(now);
  const iph = await sha256hex(`${day}|${ip}|${await hmac(env.TURNSTILE_SECRET, 'salt|' + day)}`);
  const used = await env.DB.prepare('SELECT n FROM limits WHERE iph = ?1 AND day = ?2').bind(iph, day).first();
  if (used && used.n >= DAILY_CAP) return json({ ok: false, error: 'daily limit', limit: true, pass }, 429);

  const stmts = [
    env.DB.prepare(
      `INSERT INTO limits (iph, day, n) VALUES (?1, ?2, 1)
       ON CONFLICT (iph, day) DO UPDATE SET n = n + 1`,
    ).bind(iph, day),
  ];
  if (v === 0) stmts.push(env.DB.prepare('DELETE FROM votes WHERE rkey = ?1 AND voter = ?2').bind(key, voter));
  else {
    stmts.push(env.DB.prepare(
      `INSERT INTO votes (rkey, st, voter, v, ts) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (rkey, voter) DO UPDATE SET v = excluded.v, ts = excluded.ts`,
    ).bind(key, st, voter, v, now));
  }
  await env.DB.batch(stmts);
  scoreMemo.delete(st);
  return json({ ok: true, pass });
}

/** Count map squares that showed few places. Called by navigator.sendBeacon,
 *  so the body arrives as text and nobody reads the answer. */
async function interest(req, env, now) {
  const b = await readBody(req);
  const list = b && Array.isArray(b.tiles) ? b.tiles.slice(0, 10) : null;
  if (!list || !list.length) return json({ ok: false, error: 'bad request' }, 400);
  const tiles = new Map();
  for (const it of list) {
    const m = TILE_RE.exec(String(it && it.t || ''));
    const k = it && it.k === 'f' ? 'find' : 'look';
    if (!m) continue;
    const x = Number(m[1]), y = Number(m[2]);
    if (x < TILE_X[0] || x > TILE_X[1] || y < TILE_Y[0] || y > TILE_Y[1]) continue;
    if (!tiles.has(it.t) || k === 'find') tiles.set(it.t, k);
  }
  if (!tiles.size) return json({ ok: false, error: 'bad request' }, 400);

  const ip = req.headers.get('CF-Connecting-IP') || '';
  const day = today(now);
  const salt = await hmac(env.TURNSTILE_SECRET, 'salt|' + day);
  const iph = await sha256hex(`${day}|${ip}|${salt}`);
  const capKey = await sha256hex(`interest|${day}|${ip}|${salt}`);
  const used = await env.DB.prepare('SELECT n FROM limits WHERE iph = ?1 AND day = ?2').bind(capKey, day).first();
  const room = INTEREST_CAP - (used ? used.n : 0);
  if (room <= 0) return json({ ok: false, error: 'daily limit' }, 429);

  let counted = 0;
  for (const [tile, kind] of [...tiles].slice(0, room)) {
    const seen = await env.DB.prepare('INSERT OR IGNORE INTO interest_seen (tile, day, iph) VALUES (?1, ?2, ?3)')
      .bind(tile, day, iph).run();
    if (!seen.meta || !seen.meta.changes) continue;
    await env.DB.prepare(
      `INSERT INTO interest (tile, day, ${kind}) VALUES (?1, ?2, 1)
       ON CONFLICT (tile, day) DO UPDATE SET ${kind} = ${kind} + 1`,
    ).bind(tile, day).run();
    counted++;
  }
  if (counted) {
    await env.DB.prepare(
      `INSERT INTO limits (iph, day, n) VALUES (?1, ?2, ?3)
       ON CONFLICT (iph, day) DO UPDATE SET n = n + ?3`,
    ).bind(capKey, day, counted).run();
  }
  return json({ ok: true, counted });
}

/** Busiest sparse squares over the last week, only squares that at least
 *  INTEREST_MIN networks counted, so no single household shows up. */
async function interestTop(env, now) {
  if (topMemo && topMemo.db === env.DB && now - topMemo.at < TOP_TTL) return topMemo.data;
  const since = today(now - (INTEREST_DAYS - 1) * 86400);
  const r = await env.DB.prepare(
    `SELECT tile, SUM(look) AS look, SUM(find) AS find FROM interest
      WHERE day >= ?1 GROUP BY tile HAVING SUM(look) + SUM(find) >= ?2
      ORDER BY SUM(look) + SUM(find) DESC LIMIT 50`,
  ).bind(since, INTEREST_MIN).all();
  const data = { since, min: INTEREST_MIN, tiles: r.results || [] };
  topMemo = { at: now, db: env.DB, data };
  return data;
}

async function admin(req, env, url, now) {
  const auth = req.headers.get('Authorization') || '';
  if (!env.ADMIN_TOKEN || String(env.ADMIN_TOKEN).length < 24 || !sameString(auth, `Bearer ${env.ADMIN_TOKEN}`)) {
    return json({ ok: false, error: 'not allowed' }, 401);
  }
  if (req.method === 'GET' && url.pathname === '/admin/top') {
    const st = url.searchParams.get('st') || '';
    if (!STATES.includes(st)) return json({ ok: false, error: 'bad state' }, 400);
    const r = await env.DB.prepare(
      `SELECT rkey, SUM(CASE WHEN v > 0 THEN 1 ELSE 0 END) AS up,
              SUM(CASE WHEN v < 0 THEN 1 ELSE 0 END) AS down, MAX(ts) AS last
         FROM votes WHERE st = ?1 GROUP BY rkey ORDER BY (up + down) DESC LIMIT 100`,
    ).bind(st).all();
    return json({ ok: true, rows: r.results || [] });
  }
  const b = req.method === 'POST' ? await readBody(req) : null;
  const key = b && String(b.key || '');
  if (!key || !KEY_RE.test(key)) return json({ ok: false, error: 'bad key' }, 400);
  if (url.pathname === '/admin/pause') {
    await env.DB.prepare(
      `INSERT INTO paused (rkey, st, note, ts) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (rkey) DO UPDATE SET note = excluded.note, ts = excluded.ts`,
    ).bind(key, key.slice(0, key.indexOf('|')), String(b.note || '').slice(0, 200), now).run();
    scoreMemo.delete(key.slice(0, key.indexOf('|')));
    return json({ ok: true });
  }
  if (url.pathname === '/admin/unpause') {
    await env.DB.prepare('DELETE FROM paused WHERE rkey = ?1').bind(key).run();
    scoreMemo.delete(key.slice(0, key.indexOf('|')));
    return json({ ok: true });
  }
  return json({ ok: false, error: 'not found' }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const now = Math.floor(Date.now() / 1000);
    const c = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: c });
    try {
      if (url.pathname.startsWith('/admin/')) return await admin(req, env, url, now);
      if (req.method === 'GET' && url.pathname === '/scores') {
        const st = url.searchParams.get('st') || '';
        if (!STATES.includes(st)) return json({ error: 'bad state' }, 400, c);
        return json(await scores(env, st, now), 200, { ...c, 'Cache-Control': 'public, max-age=120' });
      }
      if (req.method === 'GET' && url.pathname === '/interest/top') {
        return json(await interestTop(env, now), 200, { ...c, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=3600' });
      }
      if (req.method === 'POST' && url.pathname === '/interest') {
        if (!c['Access-Control-Allow-Origin']) return json({ ok: false, error: 'not allowed' }, 403);
        const res = await interest(req, env, now);
        for (const [k, v] of Object.entries(c)) res.headers.set(k, v);
        return res;
      }
      if (req.method === 'POST' && url.pathname === '/vote') {
        // Votes only come from the site's own pages.
        if (!c['Access-Control-Allow-Origin']) return json({ ok: false, error: 'not allowed' }, 403);
        const res = await vote(req, env, now);
        for (const [k, v] of Object.entries(c)) res.headers.set(k, v);
        return res;
      }
      return json({ error: 'not found' }, 404, c);
    } catch (err) {
      return json({ ok: false, error: 'server error' }, 500, c);
    }
  },

  // Daily: forget network counts older than two days, and interest totals
  // older than INTEREST_KEEP_DAYS.
  async scheduled(event, env) {
    const now = Math.floor(Date.now() / 1000);
    const cutoff = today(now - 2 * 86400);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM limits WHERE day < ?1').bind(cutoff),
      env.DB.prepare('DELETE FROM interest_seen WHERE day < ?1').bind(cutoff),
      env.DB.prepare('DELETE FROM interest WHERE day < ?1').bind(today(now - INTEREST_KEEP_DAYS * 86400)),
    ]);
  },
};
