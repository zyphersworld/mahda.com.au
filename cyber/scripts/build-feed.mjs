// build-feed.mjs — Australian Cyber Watch (mahda.com.au/cyber/)
// Runs on a GitHub Actions runner (no CORS there). Pulls official ACSC feeds and
// targeted Google News searches, tags each item by threat type, state, council
// and affected organisation, merges with the previous run so history builds up,
// and writes cyber/data/feed.json. Zero dependencies: Node 18+ global fetch.

import { readFile, writeFile } from 'node:fs/promises';

const DIR = new URL('../data/', import.meta.url);
const KEEP_DAYS = 30;
const MAX_ITEMS = 400;

const gnews = q => 'https://news.google.com/rss/search?' +
  new URLSearchParams({ q, hl: 'en-AU', gl: 'AU', ceid: 'AU:en' }).toString();

const SOURCES = [
  { name: 'ASD ACSC – Alerts',     url: 'https://www.cyber.gov.au/rss/alerts',     official: true, cat: 'advisory' },
  { name: 'ASD ACSC – Advisories', url: 'https://www.cyber.gov.au/rss/advisories', official: true, cat: 'advisory' },
  { name: 'ASD ACSC – News',       url: 'https://www.cyber.gov.au/rss/news',       official: true },
  { name: 'News: attacks & breaches', url: gnews('(cyber attack OR data breach OR ransomware OR hackers OR "cyber incident") Australia when:7d') },
  { name: 'News: AI threats',         url: gnews('(deepfake OR "AI scam" OR "voice clone" OR "AI-generated" OR "artificial intelligence" scam OR "AI agent" hack) Australia when:14d'), cat: 'ai' },
  { name: 'News: scams & phishing',   url: gnews('(scam OR phishing OR "fake text" OR smishing) Australia warning when:7d') },
  { name: 'News: government & councils', url: gnews('(council OR department OR "state government" OR hospital) ("cyber attack" OR "data breach" OR "cyber incident") Australia when:30d') },
  { name: 'News: state cyber',        url: gnews('cyber (NSW OR Victoria OR Queensland OR Tasmania OR "Western Australia" OR "South Australia" OR "Northern Territory" OR Canberra) when:7d') },
];

// ---------- tiny RSS/Atom parsing (same approach as reckoning-desk) ----------
function clean(s) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/<[^>]+>/g, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}
const tag = (b, n) => { const m = b.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`, 'i')); return m ? clean(m[1]) : ''; };
function linkOf(b) {
  const a = b.match(/<link[^>]*>([\s\S]*?)<\/link>/i); if (a && a[1].trim()) return clean(a[1]);
  const h = b.match(/<link[^>]*href="([^"]+)"/i); return h ? h[1] : '';
}
function parse(xml, src) {
  const blocks = [...xml.matchAll(/<(item|entry)[\s>]([\s\S]*?)<\/\1>/gi)].map(m => m[2]);
  return blocks.map(b => {
    let t = tag(b, 'title'), pub = tag(b, 'source');
    if (!pub) { const m = t.match(/\s-\s([^-]+)$/); if (m && !src.official) { pub = m[1].trim(); t = t.replace(/\s-\s[^-]+$/, '').trim(); } }
    else t = t.replace(/\s-\s[^-]+$/, '').trim();
    let d = tag(b, 'description') || tag(b, 'summary');
    if (!src.official) d = ''; // Google News descriptions just repeat the headline
    if (d.length > 220) d = d.slice(0, 217).replace(/\s+\S*$/, '') + '…';
    const date = tag(b, 'pubDate') || tag(b, 'updated') || tag(b, 'published');
    const url = linkOf(b);
    return { t, d, url, pub: pub || src.name, src: src.name, official: !!src.official, date, cat0: src.cat };
  }).filter(x => x.t && /^https:\/\//.test(x.url));
}

// ---------- tagging ----------
const CATS = [
  ['ai',         /\b(ai|a\.i\.|artificial intelligence|deepfake|deep fake|voice clon|chatbot|llm|generative|machine learning|ai-generated|agentic)\b/i],
  ['ransomware', /\bransom(ware)?\b|extort/i],
  ['attack',     /\b(cyber[- ]?attacks?|hack(ed|ers?|ing)?|malicious actor|compromised|intrusion|cyber incident)\b/i],
  ['breach',     /\b(data breach|breach|leak(ed)?|stolen data|exposed|dark web|records)\b/i],
  ['scam',       /\b(scam|phishing|smishing|fraud|impersonat|fake (text|call|email|website))\b/i],
  ['vuln',       /\b(vulnerabilit|patch|cve-\d|zero-day|exploit|critical flaw|update now)\b/i],
  ['outage',     /\b(outage|offline|shut down|disrupt|ddos|denial of service)\b/i],
  ['advisory',   /\b(advisory|alert|warning|guidance)\b/i],
];
const STATES = {
  NSW: /\b(nsw|new south wales|sydney|newcastle|wollongong|parramatta)\b/i,
  VIC: /\b(vic|victoria(n)?|melbourne|geelong|ballarat|bendigo|warrnambool)\b/i,
  QLD: /\b(qld|queensland|brisbane|gold coast|sunshine coast|townsville|cairns)\b/i,
  SA:  /\b(south australia(n)?|adelaide)\b|\bSA (government|health|police)\b/,
  WA:  /\b(western australia(n)?|perth|fremantle)\b|\bWA (government|health|police)\b/,
  TAS: /\b(tas|tasmania(n)?|hobart|launceston)\b/i,
  NT:  /\b(northern territory|darwin|alice springs)\b|\bNT (government|health|police)\b/,
  ACT: /\b(act government|canberra|australian capital territory)\b/i,
};
const SEV = [[/\b(critical|millions?|nationwide|ransom|shut down|emergency)\b/i, 3], [/\b(breach|stolen|hack|attack|leak|exposed)\b/i, 2]];

function stem(n) { return n.replace(/^Greater\s+/, '').replace(/\s+(Regional|Shire|Plains|Range[s]?)$/i, '').trim(); }

async function main() {
  const [lgas, services, prev] = await Promise.all([
    readFile(new URL('lgas.json', DIR), 'utf8').then(JSON.parse),
    readFile(new URL('services.json', DIR), 'utf8').then(JSON.parse),
    readFile(new URL('feed.json', DIR), 'utf8').then(JSON.parse).catch(() => ({ items: [] })),
  ]);
  // council matchers: require "<stem> council|city|shire" OR exact distinctive name to avoid false hits
  const councilRx = [];
  for (const [st, list] of Object.entries(lgas)) {
    if (st === 'ACT') continue;
    for (const n of list) {
      const s = stem(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      councilRx.push({ st, n, rx: new RegExp(`\\b${s}\\s+(city\\s+|shire\\s+|regional\\s+|municipal\\s+)?(council|shire|city council)\\b`, 'i') });
    }
  }
  const orgs = services.groups.flatMap(g => g.items.map(i => ({ n: i.n, k: i.k || [] })));

  const status = [];
  let fresh = [];
  for (const src of SOURCES) {
    try {
      const res = await fetch(src.url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; AustralianCyberWatch/1.0)' }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const items = parse(await res.text(), src);
      status.push({ name: src.name, ok: true, count: items.length, official: !!src.official });
      fresh.push(...items);
    } catch (e) {
      status.push({ name: src.name, ok: false, error: String(e.message || e).slice(0, 80), official: !!src.official });
    }
  }

  const now = Date.now();
  const tagIt = x => {
    const text = `${x.t} ${x.d}`;
    const cats = CATS.filter(([, rx]) => rx.test(text)).map(([c]) => c);
    if (x.cat0 && !cats.includes(x.cat0)) cats.unshift(x.cat0);
    const states = Object.entries(STATES).filter(([, rx]) => rx.test(text)).map(([s]) => s);
    const councils = councilRx.filter(c => c.rx.test(text)).map(c => ({ s: c.st, n: c.n }));
    for (const c of councils) if (!states.includes(c.s)) states.push(c.s);
    const low = text.toLowerCase();
    const hit = orgs.filter(o => o.k.some(k => new RegExp(`\\b${k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(low))).map(o => o.n);
    let sev = 1; for (const [rx, v] of SEV) if (rx.test(text)) { sev = Math.max(sev, v); }
    if (x.official && cats.includes('advisory')) sev = Math.max(sev, 2);
    const ts = Date.parse(x.date) || now;
    return { t: x.t, d: x.d, url: x.url, pub: x.pub, src: x.src, official: x.official, ts, cats: cats.length ? cats : ['general'], ai: cats.includes('ai'), states, councils, orgs: [...new Set(hit)], sev };
  };

  const key = x => x.t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 90);
  const map = new Map();
  for (const x of [...fresh.map(tagIt), ...(prev.items || []).map(p => p.cats ? p : tagIt(p))]) {
    const k = key(x); if (!map.has(k)) map.set(k, x);
  }
  const items = [...map.values()]
    .filter(x => now - x.ts < KEEP_DAYS * 864e5 && x.ts <= now + 36e5)
    .sort((a, b) => b.ts - a.ts).slice(0, MAX_ITEMS);

  // keep the previous items if every source failed (do not blank the page)
  if (!fresh.length && prev.items?.length) {
    console.log('All sources failed; keeping previous feed.');
  }
  const out = { updated: new Date().toISOString(), sources: status, items };
  await writeFile(new URL('feed.json', DIR), JSON.stringify(out));
  console.log(`feed.json: ${items.length} items; ${status.filter(s => s.ok).length}/${status.length} sources ok`);
}
main().catch(e => { console.error(e); process.exit(1); });
