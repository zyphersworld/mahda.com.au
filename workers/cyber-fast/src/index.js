// cyber-fast: keeps Australian Cyber Watch's newest reports current without
// waiting on GitHub Actions. Every minute a cron run asks the few fast sources
// that answer Cloudflare (ransomware.live, The Guardian Australia, ABC News). Items are
// tagged the same way as build-feed.mjs and kept for 3 days in a Durable Object.
// The page merges them with the GitHub-built feed, which stays the full copy.
//
//   GET /feed    { updated, sources, items }   (allowed origins only, 20 s cache)
//   GET /status  per-source health, for checking
//   email        ACSC alert emails (DKIM-signed by cyber.gov.au) become official items
//
// It identifies itself honestly and leaves alone any site that refuses it.

import { DurableObject } from 'cloudflare:workers';
import { parse, parseJSON, tagBasic, makeOrgMatcher, keep, gnews } from '../../../cyber/scripts/feed-core.mjs';
import services from '../../../cyber/data/services.json';

const UA = 'Mozilla/5.0 (compatible; AustralianCyberWatch/1.0; +https://mahda.com.au/cyber/)';
const KEEP_MS = 3 * 864e5, MAX_ITEMS = 300;
const DEFAULT_ORIGINS = 'https://mahda.com.au,https://www.mahda.com.au';

// Only sources that answer Cloudflare. Google News (503/429) and cyber.gov.au
// (timeout) refuse it, so they stay with the GitHub-built feed and aren't asked here.
const SOURCES = [
  { name: 'Fast: ransomware.live (Australian victims)', json: 'ransomware', url: 'https://api.ransomware.live/v2/countryvictims/AU', kind: 'claim', every: 15 }, // its API rate-limits (429) at once a minute
  { name: 'Fast: The Guardian Australia', url: 'https://www.theguardian.com/australia-news/rss', need: 'cyber' },
  { name: 'Fast: ABC News just in', url: 'https://www.abc.net.au/news/feed/51120/rss.xml', need: 'cyber' },
  // Joint advisories that ASD's ACSC co-writes are also published by CISA (US, public domain).
  { name: 'Fast: CISA joint advisories with ASD', url: 'https://www.cisa.gov/cybersecurity-advisories/all.xml', kind: 'official', cat: 'advisory', need: 'asd' },
];
const ASD_RX = /\b(ASD|ACSC|Australian Signals Directorate|Australian Cyber Security Centre|Australia)\b/;
const orgsOf = makeOrgMatcher(services);

async function pull(src) {
  const res = await fetch(src.url, { headers: { 'user-agent': UA, accept: src.json ? 'application/json' : '*/*' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('HTTP ' + res.status); // 401/403/429 included: we don't retry a refusal
  const s = { ...src, official: src.kind === 'official' };
  const items = s.json ? parseJSON(await res.json(), s) : parse(await res.text(), s);
  if (s.need === 'asd') return items.filter(x => ASD_RX.test(x.t + ' ' + x.d));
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
    const last = name => ((st.sources || {})[name] || {}).at || 0;
    const pickd = SOURCES.filter(x => !x.every || Date.now() - last(x.name) >= x.every * 60000 - 5000);
    st.sources = Object.fromEntries(Object.entries(st.sources || {}).filter(([k]) => SOURCES.some(x => x.name === k)));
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
  // An ACSC alert email, already checked by the email handler, becomes an official item.
  async addMail(x) {
    const st = (await this.ctx.storage.get('state')) || { items: [], sources: {} };
    if (!st.items.some(i => i.url === x.url && i.t === x.t)) st.items.unshift(tagBasic(x, orgsOf));
    st.items = st.items.sort((a, b) => b.ts - a.ts).slice(0, MAX_ITEMS);
    st.mail = { at: Date.now(), count: ((st.mail || {}).count || 0) + 1 };
    await this.ctx.storage.put('state', st);
  }
  async read() {
    const st = (await this.ctx.storage.get('state')) || { items: [], sources: {} };
    const mail = st.mail ? [{ name: 'ACSC alert emails', ok: true, count: st.mail.count, at: st.mail.at, kind: 'official' }] : [];
    return { updated: st.updated || null, error: st.error || null, sources: [...Object.values(st.sources || {}), ...mail], items: st.items || [] };
  }
}

const stub = env => env.FEED.get(env.FEED.idFromName('main'));

// ---------- ACSC alert emails ----------
// Only mail that Cloudflare's own checks show was signed (DKIM) by an allowed
// domain is used, because anyone can write to an address. Everything else is dropped
// quietly: never bounced, because a bounce to the ACSC's mailer could end the subscription.
const MAIL_DOMAINS = env => String(env.MAIL_DOMAINS || 'cyber.gov.au').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
export function signedBy(authResults, domains) {
  const a = String(authResults || '').toLowerCase();
  return domains.find(d => new RegExp(`dkim=pass[^;]*header\\.(d|i)=@?([a-z0-9-]+\\.)*${d.replace(/\./g, '\\.')}\\b`).test(a)) || '';
}
function decodeWords(s) {
  return s.replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_, cs, enc, txt) => {
    try {
      const bytes = enc.toLowerCase() === 'b' ? Uint8Array.from(atob(txt), c => c.charCodeAt(0))
        : new TextEncoder().encode(txt.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16))));
      return new TextDecoder(cs).decode(bytes);
    } catch { return txt; }
  });
}
const ACSC_LIST = 'https://www.cyber.gov.au/about-us/view-all-content/alerts-and-advisories';
export function mailToItem(raw, domain, now = Date.now()) {
  const head = raw.split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ');
  const subject = decodeWords((head.match(/^subject:\s*(.*)$/im) || [])[1] || '').trim().slice(0, 200);
  const date = Date.parse((head.match(/^date:\s*(.*)$/im) || [])[1] || '') || now;
  const body = raw.replace(/=\r?\n/g, '').replace(/=3D/gi, '=');
  const links = [...body.matchAll(/https:\/\/(?:www\.)?cyber\.gov\.au\/[^\s"'<>)\]]+/g)].map(m => m[0].replace(/[.,;]+$/, ''));
  // The ACSC's mailer may wrap links in click-tracking redirects; then the item links to
  // the ACSC's own alerts list instead, never to a tracking link.
  const url = links.find(u => /\/(about-us\/view-all-content\/alerts-and-advisories|alerts|advisories|news)\//.test(u) && !/unsubscribe|manage|preferences|confirm|verify/i.test(u)) || ACSC_LIST;
  if (!subject || /confirm|verif|subscri|welcome|password|account|preferences/i.test(subject)) return null;
  return { t: subject.replace(/^\s*(\[[^\]]*\]\s*)+/, ''), d: '', url, pub: 'ASD ACSC (alert email)', src: 'ACSC alert emails', official: true, kind: 'official', date: new Date(date).toISOString(), cat0: 'advisory', mailDomain: domain };
}

export default {
  async scheduled(_event, env, ctx) { ctx.waitUntil(stub(env).refresh()); },

  // Email Routing sends ACSC alert mail here (see README for the address).
  async email(message, env) {
    const auth = message.headers.get('authentication-results') || '';
    const domain = signedBy(auth, MAIL_DOMAINS(env));
    const from = String(message.headers.get('from') || '').toLowerCase().match(/@([a-z0-9.-]+)/);
    const fromOk = !!from && String(env.FROM_DOMAINS || 'cyber.gov.au').split(',').map(x => x.trim().toLowerCase()).some(d => from[1] === d || from[1].endsWith('.' + d));
    const signers = [...auth.toLowerCase().matchAll(/dkim=(\w+)[^;]*header\.d=([a-z0-9.-]+)/g)].map(m => `${m[2]} (${m[1]})`).join(', ') || 'none';
    // Private record in the Worker's logs (Cloudflare dashboard), never on the page:
    // which domain sent and signed each message, so a mailing provider can be added if needed.
    console.log(JSON.stringify({ mail: true, fromDomain: from ? from[1] : '', signers, dmarc: /\bdmarc=pass\b/i.test(auth), accepted: !!(domain && fromOk) }));
    // DMARC pass means the From address really is the ACSC's, whoever sent it for them.
    const dmarcOk = /\bdmarc=pass\b/i.test(auth);
    if (!fromOk || !(dmarcOk || domain)) return; // dropped quietly, no bounce
    // The owner's private copy of anything from the ACSC, including the subscription
    // confirmation, if a verified address is set as the FORWARD_TO secret.
    if (env.FORWARD_TO) { try { await message.forward(env.FORWARD_TO); } catch (e) { console.log(JSON.stringify({ mail: true, forwardError: String(e && e.message || e).slice(0, 120) })); } }
    if (!domain) return; // not signed by an allowed domain: forwarded privately, never published
    const raw = await new Response(message.raw).text();
    const item = mailToItem(raw.slice(0, 300000), domain);
    if (item) await stub(env).addMail(item);
  },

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
