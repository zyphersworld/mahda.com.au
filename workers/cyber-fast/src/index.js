// cyber-fast: keeps Australian Cyber Watch's newest reports current without
// waiting on GitHub Actions. Every minute a cron run asks the quickest source
// (a Google News search for the last hour) plus one other source in turn, so
// each source is asked every few minutes and no run uses much CPU. Items are
// tagged the same way as build-feed.mjs and kept for 3 days in a Durable Object.
// The page merges them with the GitHub-built feed, which stays the full copy.
//
//   GET /feed    { updated, sources, items }   (allowed origins only, 20 s cache)
//   GET /status  per-source health, for checking
//
// It identifies itself honestly and leaves alone any site that refuses it.

import { DurableObject } from 'cloudflare:workers';
import { parse, parseJSON, tagBasic, makeOrgMatcher, keep, gnews } from '../../../cyber/scripts/feed-core.mjs';
import services from '../../../cyber/data/services.json';

const UA = 'Mozilla/5.0 (compatible; AustralianCyberWatch/1.0; +https://mahda.com.au/cyber/)';
const KEEP_MS = 3 * 864e5, MAX_ITEMS = 300;
const DEFAULT_ORIGINS = 'https://mahda.com.au,https://www.mahda.com.au';

const EVERY = { name: 'Fast: news in the last hour', url: gnews('("cyber attack" OR "data breach" OR ransomware OR hacked OR hackers OR "cyber incident" OR "cyber security incident" OR "unauthorised access" OR scam) Australia when:1h') };
const ROTA = [
  { name: 'Fast: news in the last day', url: gnews('("cyber attack" OR "data breach" OR ransomware OR hacked OR hackers OR "cyber incident" OR "cyber security incident" OR "unauthorised access") Australia when:1d') },
  { name: 'Fast: ASX cyber disclosures', url: gnews('("cyber security incident" OR "cyber incident" OR "unauthorised access") (ASX OR shareholders OR "trading halt") when:1d'), need: 'cyber' },
  { name: 'Fast: ransomware.live (Australian victims)', json: 'ransomware', url: 'https://api.ransomware.live/v2/countryvictims/AU', kind: 'claim' },
  { name: 'Fast: ASD ACSC alerts', url: 'https://www.cyber.gov.au/rss/alerts', kind: 'official', cat: 'advisory' },
  { name: 'Fast: The Guardian Australia', url: 'https://www.theguardian.com/australia-news/rss', need: 'cyber' },
  { name: 'Fast: ABC News just in', url: 'https://www.abc.net.au/news/feed/51120/rss.xml', need: 'cyber' },
  { name: 'Fast: scams and phishing', url: gnews('(scam OR phishing OR "fake text" OR smishing) Australia warning when:1d') },
];
const orgsOf = makeOrgMatcher(services);

async function pull(src) {
  const res = await fetch(src.url, { headers: { 'user-agent': UA, accept: src.json ? 'application/json' : '*/*' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('HTTP ' + res.status); // 401/403/429 included: we don't retry a refusal
  const s = { ...src, official: src.kind === 'official' };
  const items = s.json ? parseJSON(await res.json(), s) : parse(await res.text(), s);
  return keep(items, s.need);
}

export class Feed extends DurableObject {
  // Refreshes at most once every 50 seconds, whether the cron or a page visit asks.
  async refresh() {
    const st = (await this.ctx.storage.get('state')) || { turn: 0, items: [], sources: {} };
    if (st.updated && Date.now() - Date.parse(st.updated) < 50000) return;
    try { await this.step(st); st.error = null; } catch (e) { st.error = String(e && e.message || e).slice(0, 160); }
    st.updated = new Date().toISOString();
    await this.ctx.storage.put('state', st);
  }
  async step(st) {
    const pickd = [EVERY, ROTA[st.turn % ROTA.length]];
    st.turn = (st.turn + 1) % (ROTA.length * 1000);
    const now = Date.now();
    const seen = new Set(st.items.map(x => x.url));
    const keyOf = x => x.t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 90);
    const titles = new Set(st.items.map(keyOf));
    for (const src of pickd) {
      try {
        const raw = await pull(src);
        let added = 0;
        for (const r of raw) {
          if (seen.has(r.url)) continue;
          const x = tagBasic(r, orgsOf, now);
          if (now - x.ts > KEEP_MS || x.ts > now + 36e5 || titles.has(keyOf(x))) continue;
          st.items.push(x); seen.add(x.url); titles.add(keyOf(x)); added++;
        }
        st.sources[src.name] = { name: src.name, ok: true, count: raw.length, added, at: now, kind: src.kind || 'news' };
      } catch (e) {
        st.sources[src.name] = { name: src.name, ok: false, error: String(e.message || e).slice(0, 80), at: now, kind: src.kind || 'news' };
      }
    }
    st.items = st.items.filter(x => now - x.ts < KEEP_MS).sort((a, b) => b.ts - a.ts).slice(0, MAX_ITEMS);
  }
  async read() {
    const st = (await this.ctx.storage.get('state')) || { items: [], sources: {} };
    return { updated: st.updated || null, error: st.error || null, sources: Object.values(st.sources || {}), items: st.items || [] };
  }
}

const stub = env => env.FEED.get(env.FEED.idFromName('main'));

export default {
  async scheduled(_event, env, ctx) { ctx.waitUntil(stub(env).refresh()); },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const allowed = String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map(s => s.trim());
    const origin = request.headers.get('Origin') || '';
    const cors = allowed.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {};
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'GET' } });
    if (request.method !== 'GET' || !['/feed', '/status'].includes(url.pathname)) return new Response('Not found', { status: 404 });

    const cache = caches.default, key = new Request(`${url.origin}${url.pathname}`);
    let res = await cache.match(key);
    if (!res) {
      const data = await stub(env).read();
      // a backup for the cron: a visit to a copy older than 2 minutes starts a refresh
      if (!data.updated || Date.now() - Date.parse(data.updated) > 120000) ctx.waitUntil(stub(env).refresh());
      const body = url.pathname === '/status' ? { updated: data.updated, error: data.error, items: data.items.length, sources: data.sources } : data;
      res = new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=20' } });
      ctx.waitUntil(cache.put(key, res.clone()));
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
};
