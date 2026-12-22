// Tests for Community Map votes: the page side (community/js/votes.js) and
// the vote service (workers/votes/src/index.js), run against an in-memory
// SQLite database that stands in for Cloudflare D1. No network: the spam
// check (Turnstile) is answered by a stub.
//
// Run: node --test _dev/test-votes.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const SITE = 'https://mahda.com.au';

// The page reads two meta tags; pretend they are filled in.
const fakeDoc = (api, sitekey) => ({
  querySelector: (sel) => {
    const name = /name="([^"]+)"/.exec(sel)[1];
    const v = { 'votes-api': api, 'votes-sitekey': sitekey }[name];
    return v == null ? null : { getAttribute: () => v };
  },
});
globalThis.document = fakeDoc('https://community-votes.example.workers.dev', '0x4AAAAAAAtestkey');

const votesPage = await import('../community/js/votes.js');
const { geoKey } = await import('../community/js/data.js').catch(() => ({ geoKey: null }));
const { rankResources } = await import('../community/js/rank.js');
const worker = (await import('../workers/votes/src/index.js')).default;

// --- A D1 stand-in on node:sqlite --------------------------------------
function makeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../workers/votes/schema.sql', import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  });
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      db.exec('BEGIN');
      try { for (const s of list) db.prepare(s.sql).run(...s.args); db.exec('COMMIT'); }
      catch (e) { db.exec('ROLLBACK'); throw e; }
      return list.map(() => ({ success: true }));
    },
  };
}

let checks = 0;
let checkHost = 'mahda.com.au';
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  checks++;
  const token = init.body.get('response');
  return new Response(JSON.stringify({ success: token === 'good-token', hostname: checkHost }));
};

const env = () => ({
  DB: makeD1(),
  TURNSTILE_SECRET: 'test-secret-not-real',
  ADMIN_TOKEN: 'admin-token-for-tests-only-0123456789',
  ALLOWED_ORIGINS: `${SITE},https://www.mahda.com.au`,
});
const KEY = 'VIC|moyne|koroit library|koroit';
const DEVICE = 'device-aaaaaaaaaaaaaaaa';

function post(path, body, headers = {}) {
  return new Request(`https://votes.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: SITE, 'CF-Connecting-IP': '203.0.113.9', ...headers },
    body: JSON.stringify(body),
  });
}
const get = (path, headers = {}) => new Request(`https://votes.test${path}`, { headers: { Origin: SITE, ...headers } });
async function call(e, req) { const res = await worker.fetch(req, e); return { status: res.status, body: await res.json(), res }; }

// --- Page side -----------------------------------------------------------

test('vote keys use the same shape as the map place keys', () => {
  const sel = { st: 'VIC', lga: 'Moyne Shire' };
  const r = { n: 'Koroit Library', town: 'Koroit' };
  assert.equal(votesPage.voteKey(r, sel), 'VIC|moyne|koroit library|koroit');
  if (geoKey) assert.equal(votesPage.voteKey(r, sel), geoKey('VIC', 'Moyne Shire', 'Koroit Library', 'Koroit'));
  assert.equal(votesPage.voteKey({ n: 'Council', town: '' }, sel), null, 'a name that is only filler words gets no key');
  assert.equal(votesPage.voteKey({ n: 'x'.repeat(200) }, sel), null, 'an over-long name gets no key');
});

test('voting stays off until both meta tags are filled in', () => {
  assert.equal(votesPage.votesConfig(fakeDoc('', '')), null);
  assert.equal(votesPage.votesConfig(fakeDoc('https://x.workers.dev', '')), null);
  assert.equal(votesPage.votesConfig(fakeDoc('http://x.workers.dev', '0x4AAAAAAAtestkey')), null, 'https only');
  assert.deepEqual(votesPage.votesConfig(fakeDoc('https://x.workers.dev/', '0x4AAAAAAAtestkey')), { api: 'https://x.workers.dev', sitekey: '0x4AAAAAAAtestkey' });
});

test('vote buttons show, except on paused rows', () => {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const html = votesPage.voteControls(KEY, new Set(), esc);
  assert.match(html, /data-vote="1"/);
  assert.match(html, /data-vote="-1"/);
  assert.match(html, /aria-pressed="false"/);
  assert.equal(votesPage.voteControls(KEY, new Set([KEY]), esc), '');
  assert.equal(votesPage.voteControls(null, null, esc), '');
});

test('loadVotes reads totals and keeps the order on failure', async () => {
  const ok = await votesPage.loadVotes('VIC', async () => new Response(JSON.stringify({ votes: { [KEY]: 3, bad: 'x' }, paused: ['VIC|a|b|c'] })));
  assert.deepEqual(ok.votes, { [KEY]: 3 });
  assert.ok(ok.paused.has('VIC|a|b|c'));
  assert.equal(await votesPage.loadVotes('NSW', async () => new Response('nope', { status: 500 })), null);
  assert.equal(await votesPage.loadVotes('QLD', async () => { throw new Error('offline'); }), null);
});

test('votes nudge the order but do not override need', () => {
  const crisis = { n: 'Crisis line', cat: 'Support lines', what: 'crisis support', ph: '13 11 14' };
  const hall = { n: 'Town hall', cat: 'Community houses' };
  const list = [crisis, hall];
  rankResources(list, { hall: 500 }, (r) => (r === hall ? 'hall' : 'crisis'));
  assert.equal(list[0], crisis, 'a pile of votes is capped');
  const a = { n: 'Library A', cat: 'Libraries & learning' };
  const b = { n: 'Library B', cat: 'Libraries & learning' };
  const pair = [a, b];
  rankResources(pair, { b: 2 }, (r) => (r === b ? 'b' : 'a'));
  assert.equal(pair[0], b, 'between equals, votes decide');
});

// --- Vote service --------------------------------------------------------

test('scores need a known state', async () => {
  const e = env();
  assert.equal((await call(e, get('/scores?st=XX'))).status, 400);
  const r = await call(e, get('/scores?st=VIC'));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { st: 'VIC', votes: {}, paused: [] });
  assert.equal(r.res.headers.get('Access-Control-Allow-Origin'), SITE);
});

test('a vote needs the site origin, a good key and a passed check', async () => {
  const e = env();
  assert.equal((await call(e, post('/vote', { key: KEY, v: 1, device: DEVICE, token: 'good-token' }, { Origin: 'https://evil.example' }))).status, 403);
  assert.equal((await call(e, post('/vote', { key: 'nope', v: 1, device: DEVICE, token: 'good-token' }))).status, 400);
  assert.equal((await call(e, post('/vote', { key: KEY, v: 5, device: DEVICE, token: 'good-token' }))).status, 400);
  assert.equal((await call(e, post('/vote', { key: KEY, v: 1, device: 'short', token: 'good-token' }))).status, 400);
  const bad = await call(e, post('/vote', { key: KEY, v: 1, device: DEVICE, token: 'bad-token' }));
  assert.equal(bad.status, 403);
  assert.equal(bad.body.check, true);
});

test('a check from another site is refused', async () => {
  checkHost = 'evil.example';
  try {
    const r = await call(env(), post('/vote', { key: KEY, v: 1, device: DEVICE, token: 'good-token' }));
    assert.equal(r.status, 403);
  } finally { checkHost = 'mahda.com.au'; }
});

test('one vote per browser per row; a pass skips the check; changes replace', async () => {
  const e = env();
  const before = checks;
  const first = await call(e, post('/vote', { key: KEY, v: 1, device: DEVICE, token: 'good-token' }));
  assert.equal(first.status, 200);
  assert.ok(first.body.pass, 'first vote gets a pass');
  assert.equal(checks, before + 1);

  const again = await call(e, post('/vote', { key: KEY, v: 1, device: DEVICE, pass: first.body.pass }));
  assert.equal(again.status, 200);
  assert.equal(checks, before + 1, 'the pass means no second check');
  assert.equal((await call(e, get('/scores?st=VIC'))).body.votes[KEY], 1, 'same vote twice counts once');

  await call(e, post('/vote', { key: KEY, v: -1, device: DEVICE, pass: first.body.pass }));
  assert.equal((await call(e, get('/scores?st=VIC'))).body.votes[KEY], -1, 'a change replaces the vote');

  await call(e, post('/vote', { key: KEY, v: 0, device: DEVICE, pass: first.body.pass }));
  assert.equal((await call(e, get('/scores?st=VIC'))).body.votes[KEY], undefined, 'taking a vote back removes it');

  const other = 'device-bbbbbbbbbbbbbbbb';
  const stolen = await call(e, post('/vote', { key: KEY, v: 1, device: other, pass: first.body.pass }));
  assert.equal(stolen.status, 403, 'a pass belongs to one browser');
});

test('nothing that identifies a person is stored', async () => {
  const e = env();
  await call(e, post('/vote', { key: KEY, v: 1, device: DEVICE, token: 'good-token' }));
  const dump = JSON.stringify([...e.DB.raw.prepare('SELECT * FROM votes').all(), ...e.DB.raw.prepare('SELECT * FROM limits').all()]);
  assert.ok(!dump.includes('203.0.113.9'), 'no IP address');
  assert.ok(!dump.includes(DEVICE), 'no raw browser id');
});

test('old votes fade: a year-old vote counts half', async () => {
  const e = env();
  const now = Math.floor(Date.now() / 1000);
  e.DB.raw.prepare('INSERT INTO votes (rkey, st, voter, v, ts) VALUES (?, ?, ?, ?, ?)').run(KEY, 'VIC', 'v1', 1, now - 12 * 2592000);
  e.DB.raw.prepare('INSERT INTO votes (rkey, st, voter, v, ts) VALUES (?, ?, ?, ?, ?)').run(KEY, 'VIC', 'v2', 1, now);
  assert.equal((await call(e, get('/scores?st=VIC'))).body.votes[KEY], 1.5);
});

test('a network can make 40 vote changes a day', async () => {
  const e = env();
  const first = await call(e, post('/vote', { key: KEY, v: 1, device: DEVICE, token: 'good-token' }));
  let last;
  for (let i = 0; i < 40; i++) last = await call(e, post('/vote', { key: KEY, v: i % 2 ? 1 : -1, device: DEVICE, pass: first.body.pass }));
  assert.equal(last.status, 429);
  assert.equal(last.body.limit, true);
  const elsewhere = await call(e, post('/vote', { key: KEY, v: 1, device: DEVICE, pass: first.body.pass }, { 'CF-Connecting-IP': '198.51.100.4' }));
  assert.equal(elsewhere.status, 200, 'another network is not affected');
});

test('admin can pause a row; paused rows take no votes and drop out of totals', async () => {
  const e = env();
  const auth = { Authorization: `Bearer ${e.ADMIN_TOKEN}` };
  const first = await call(e, post('/vote', { key: KEY, v: 1, device: DEVICE, token: 'good-token' }));
  assert.equal((await call(e, post('/admin/pause', { key: KEY, note: 'pile-on' }))).status, 401, 'needs the admin token');
  assert.equal((await call(e, post('/admin/pause', { key: KEY, note: 'pile-on' }, { Authorization: 'Bearer wrong' }))).status, 401);
  assert.equal((await call(e, post('/admin/pause', { key: KEY, note: 'pile-on' }, auth))).status, 200);
  const s = (await call(e, get('/scores?st=VIC'))).body;
  assert.equal(s.votes[KEY], undefined);
  assert.deepEqual(s.paused, [KEY]);
  assert.equal((await call(e, post('/vote', { key: KEY, v: 1, device: DEVICE, pass: first.body.pass }))).status, 409);
  const top = await call(e, get('/admin/top?st=VIC', auth));
  assert.equal(top.body.rows[0].rkey, KEY);
  assert.equal((await call(e, post('/admin/unpause', { key: KEY }, auth))).status, 200);
  assert.equal((await call(e, get('/scores?st=VIC'))).body.votes[KEY], 1, 'unpausing brings the votes back');
});

test('admin is closed while no strong admin token is set', async () => {
  const e = { ...env(), ADMIN_TOKEN: '' };
  assert.equal((await call(e, get('/admin/top?st=VIC', { Authorization: 'Bearer ' }))).status, 401);
});

test('the daily clean-up forgets network counts older than two days', async () => {
  const e = env();
  e.DB.raw.prepare('INSERT INTO limits (iph, day, n) VALUES (?, ?, ?)').run('old', '2000-01-01', 3);
  e.DB.raw.prepare('INSERT INTO limits (iph, day, n) VALUES (?, ?, ?)').run('new', new Date().toISOString().slice(0, 10), 3);
  await worker.scheduled({}, e);
  assert.deepEqual(e.DB.raw.prepare('SELECT iph FROM limits').all().map((r) => r.iph), ['new']);
});

test('no secrets or real ids in the committed config', () => {
  const toml = readFileSync(new URL('../workers/votes/wrangler.toml', import.meta.url), 'utf8');
  assert.match(toml, /PASTE-THE-DATABASE-ID-HERE|[0-9a-f-]{36}/);
  assert.doesNotMatch(toml, /TURNSTILE_SECRET\s*=|ADMIN_TOKEN\s*=/);
  const html = readFileSync(new URL('../community/index.html', import.meta.url), 'utf8');
  assert.match(html, /<meta name="votes-api" content="[^"]*">/);
});

test('the human check shows right under the row being voted on, then goes back', async () => {
  // A tiny stand-in for the page: the box's home, and a row's vote buttons.
  const node = (name) => ({
    name, parentNode: null, nextSibling: null, kids: [], hidden: true, innerHTML: '', isConnected: true,
    appendChild(k) { return this.insertBefore(k, null); },
    insertBefore(k, ref) {
      if (k.parentNode) k.parentNode.kids.splice(k.parentNode.kids.indexOf(k), 1);
      const i = ref ? this.kids.indexOf(ref) : this.kids.length;
      this.kids.splice(i < 0 ? this.kids.length : i, 0, k);
      k.parentNode = this;
      this.kids.forEach((c, j) => { c.nextSibling = this.kids[j + 1] || null; });
      return k;
    },
    after(k) { this.parentNode.insertBefore(k, this.nextSibling); },
  });
  const drawer = node('drawer'); const box = node('vote-check'); const footer = node('footer');
  drawer.appendChild(box); drawer.appendChild(footer);
  const row = node('li'); const group = node('vote'); row.appendChild(group);

  const where = [];
  const saved = { doc: globalThis.document, ts: globalThis.turnstile, fetch: globalThis.fetch,
    ls: globalThis.localStorage, ss: globalThis.sessionStorage };
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
  globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
  globalThis.document = Object.assign(fakeDoc('https://community-votes.example.workers.dev', '0x4AAAAAAAtestkey'), {
    getElementById: (id) => (id === 'vote-check' ? box : null),
    createElement: () => node('slot'),
  });
  globalThis.turnstile = { render: (slot, o) => { where.push(box.parentNode.name, box.hidden); o.callback('tok'); } };
  let calls = 0;
  globalThis.fetch = async (_u, init) => {
    calls += 1;
    const body = JSON.parse(init.body);
    const ok = Boolean(body.token);
    return { status: ok ? 200 : 403, json: async () => (ok ? { ok: true, pass: 'p' } : { ok: false, check: true }) };
  };
  try {
    const out = await votesPage.castVote('VIC|warrnambool|library|', 1, group);
    assert.equal(out, 'ok');
    assert.equal(calls, 1, "no saved pass, so the check runs first");
    assert.deepEqual(where, ['li', false], 'box sat in the voted row, visible');
    assert.equal(box.parentNode, drawer, 'box went back home');
    assert.equal(box.nextSibling, footer, 'box went back to its old place');
    assert.equal(box.hidden, true);
  } finally {
    Object.assign(globalThis, { document: saved.doc, turnstile: saved.ts, fetch: saved.fetch,
      localStorage: saved.ls, sessionStorage: saved.ss });
  }
});

// --- Interest counts -----------------------------------------------------

test('interest counts each network once per square per day, nothing more', async () => {
  const e = env();
  const tiles = [{ t: '11/1843/1263', k: 'l' }, { t: '11/1843/1263', k: 'f' }, { t: '11/9999/1263' }, { t: 'bad' }];
  let r = await call(e, post('/interest', { tiles }));
  assert.equal(r.status, 200);
  assert.equal(r.body.counted, 1, 'one good square; out-of-range and bad ones dropped');
  r = await call(e, post('/interest', { tiles }));
  assert.equal(r.body.counted, 0, 'same network, same day: not counted again');
  r = await call(e, post('/interest', { tiles }, { 'CF-Connecting-IP': '203.0.113.10' }));
  assert.equal(r.body.counted, 1, 'another network counts');
  const row = e.DB.raw.prepare('SELECT * FROM interest').get();
  assert.deepEqual({ look: row.look, find: row.find }, { look: 0, find: 2 }, 'a find wins over a look');
  const dump = JSON.stringify([...e.DB.raw.prepare('SELECT * FROM interest').all(), ...e.DB.raw.prepare('SELECT * FROM interest_seen').all()]);
  assert.ok(!dump.includes('203.0.113'), 'no IP stored');
});

test('interest needs the site origin and caps squares per network', async () => {
  const e = env();
  let r = await call(e, post('/interest', { tiles: [{ t: '11/1843/1263' }] }, { Origin: 'https://evil.example' }));
  assert.equal(r.status, 403);
  let counted = 0;
  for (let i = 0; i < 5; i++) {
    const tiles = Array.from({ length: 10 }, (_, j) => ({ t: `11/1800/${1100 + i * 10 + j}` }));
    r = await call(e, post('/interest', { tiles }));
    counted += r.body.counted || 0;
  }
  assert.equal(counted, 30, 'daily cap of 30 squares');
  assert.equal(r.status, 429);
});

test('the top list hides squares fewer than 5 networks counted', async () => {
  const e = env();
  for (let n = 1; n <= 5; n++) await call(e, post('/interest', { tiles: [{ t: '11/1843/1263' }] }, { 'CF-Connecting-IP': `198.51.100.${n}` }));
  for (let n = 1; n <= 4; n++) await call(e, post('/interest', { tiles: [{ t: '11/1844/1263' }] }, { 'CF-Connecting-IP': `198.51.100.${n}` }));
  const r = await call(e, get('/interest/top'));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.tiles.map((t) => t.tile), ['11/1843/1263']);
});
