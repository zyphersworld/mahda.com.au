// build-feed.mjs — Australian Cyber Watch (mahda.com.au/cyber/)
// Runs on a GitHub Actions runner (no CORS there). Pulls official ACSC feeds and
// targeted Google News searches, tags each item by threat type, state, council
// and affected organisation, merges with the previous run so history builds up,
// and writes cyber/data/feed.json. Zero dependencies: Node 18+ global fetch.

import { readFile, writeFile } from 'node:fs/promises';

const DIR = new URL('../data/', import.meta.url);
// FEED_PATH lets the live loop read and write its own copy (pushed to the cyber-live branch).
const FEED = process.env.FEED_PATH ? new URL('file://' + process.env.FEED_PATH) : new URL('feed.json', DIR);
const KEEP_DAYS = 30;
const MAX_ITEMS = 700;

const gnews = q => 'https://news.google.com/rss/search?' +
  new URLSearchParams({ q, hl: 'en-AU', gl: 'AU', ceid: 'AU:en' }).toString();

const yt = id => `https://www.youtube.com/feeds/videos.xml?channel_id=${id}`;
const CYBER_RX = /\b(cyber|hack(ed|ers?|ing)?|data breach|breach|ransom(ware)?|scam(s|mers?)?|phish(ing)?|malware|deepfake|voice clon|identity theft|dark web|data leak|stolen data)\b/i;
const AU_RX = /\b(australia(n|ns)?|aussie|nsw|victoria|queensland|tasmania|canberra|sydney|melbourne|brisbane|perth|adelaide|hobart|darwin|acsc|asd)\b/i;

// kind: official | news | video | social. need: 'cyber' keeps only cyber items, 'cyber+au' also needs an Australian mention.
const SOURCES = [
  { name: 'ASD ACSC – Alerts',     url: 'https://www.cyber.gov.au/rss/alerts',     kind: 'official', cat: 'advisory' },
  { name: 'ASD ACSC – Advisories', url: 'https://www.cyber.gov.au/rss/advisories', kind: 'official', cat: 'advisory' },
  { name: 'ASD ACSC – News',       url: 'https://www.cyber.gov.au/rss/news',       kind: 'official' },
  { name: 'ASD ACSC (via Google News)', url: gnews('site:cyber.gov.au when:30d'), kind: 'official', cat: 'advisory' },
  { name: 'News: attacks & breaches', url: gnews('(cyber attack OR data breach OR ransomware OR hackers OR "cyber incident") Australia when:7d') },
  { name: 'News: AI threats',         url: gnews('(deepfake OR "AI scam" OR "voice clone" OR "AI-generated" OR "artificial intelligence" scam OR "AI agent" hack) Australia when:14d'), cat: 'ai' },
  { name: 'News: scams & phishing',   url: gnews('(scam OR phishing OR "fake text" OR smishing) Australia warning when:7d') },
  { name: 'News: government & councils', url: gnews('(council OR department OR "state government" OR hospital) ("cyber attack" OR "data breach" OR "cyber incident") Australia when:30d') },
  { name: 'News: last 24 hours',      url: gnews('("cyber attack" OR "data breach" OR ransomware OR hacked OR hackers OR "cyber incident" OR "cyber security incident" OR "unauthorised access") Australia when:1d') },
  { name: 'News: ASX cyber disclosures', url: gnews('("cyber security incident" OR "cyber incident" OR "unauthorised access") (ASX OR shareholders OR "trading halt") when:3d'), need: 'cyber' },
  { name: 'News: health and aged care', url: gnews('(hospital OR health OR "aged care" OR pathology OR clinic OR IVF) ("cyber attack" OR "data breach" OR hacked OR "cyber incident") Australia when:7d') },
  { name: 'News: privacy regulator (OAIC)', url: gnews('(OAIC OR "Information Commissioner") ("data breach" OR notifiable OR privacy) when:14d'), need: 'cyber' },
  { name: 'Cyber Daily',              url: gnews('site:cyberdaily.au when:3d'), need: 'cyber' },
  { name: 'iTnews security',          url: gnews('site:itnews.com.au (breach OR cyber OR hack OR ransomware OR scam) when:3d'), need: 'cyber' },
  { name: 'DataBreaches.net',         url: 'https://databreaches.net/feed/', need: 'cyber+au' },
  { name: 'The Record',               url: 'https://therecord.media/feed', need: 'cyber+au' },
  { name: 'BleepingComputer',         url: 'https://www.bleepingcomputer.com/feed/', need: 'cyber+au' },
  { name: 'Tracker: ransomware.live (Australian victims)', json: 'ransomware', url: 'https://api.ransomware.live/v2/countryvictims/AU', kind: 'claim' },
  { name: 'Tracker: Have I Been Pwned (new breaches)', json: 'hibp', url: 'https://haveibeenpwned.com/api/v3/breaches' },
  { name: 'News: state cyber',        url: gnews('cyber (NSW OR Victoria OR Queensland OR Tasmania OR "Western Australia" OR "South Australia" OR "Northern Territory" OR Canberra) when:7d') },
  { name: 'Video: TV news clips',     url: gnews('(cyber attack OR hack OR scam OR data breach OR deepfake) (site:9news.com.au/videos OR site:7news.com.au OR site:abc.net.au/news OR site:skynews.com.au) video when:14d'), kind: 'video', need: 'cyber' },
  { name: 'Video: 9 News (YouTube)',  url: yt('UCIYLOcEUX6TbBo7HQVF2PKA'), kind: 'video', need: 'cyber' },
  { name: 'Video: 7NEWS (YouTube)',   url: yt('UC5T7D-Dh1eDGtsAFCuwv_Sw'), kind: 'video', need: 'cyber' },
  { name: 'Video: Sky News Australia (YouTube)', url: yt('UCO0akufu9MOzyz3nvGIXAAw'), kind: 'video', need: 'cyber' },
  { name: 'Video: ABC News Australia (YouTube)', url: yt('UCVgO39Bk5sMo66-6o6Spn6Q'), kind: 'video', need: 'cyber' },
  { name: 'Social: Mastodon #cybersecurity (infosec.exchange)', url: 'https://infosec.exchange/tags/cybersecurity.rss', kind: 'social', need: 'cyber+au' },
  { name: 'Social: Mastodon #australia (infosec.exchange)', url: 'https://infosec.exchange/tags/australia.rss', kind: 'social', need: 'cyber' },
  { name: 'Social: Mastodon #cybersecurity (mastodon.social)', url: 'https://mastodon.social/tags/cybersecurity.rss', kind: 'social', need: 'cyber+au' },
  { name: 'Social: Mastodon #auspol (aus.social)', url: 'https://aus.social/tags/auspol.rss', kind: 'social', need: 'cyber' },
  { name: 'Social: Mastodon #cybersecurity (aus.social)', url: 'https://aus.social/tags/cybersecurity.rss', kind: 'social', need: 'cyber' },
  { name: 'Social: Mastodon #infosec (aus.social)', url: 'https://aus.social/tags/infosec.rss', kind: 'social', need: 'cyber' },
  { name: 'Social: Mastodon #databreach (aus.social)', url: 'https://aus.social/tags/databreach.rss', kind: 'social', need: 'cyber' },
  { name: 'Social: Mastodon #scam (aus.social)', url: 'https://aus.social/tags/scam.rss', kind: 'social', need: 'cyber' },
  { name: 'Social: Mastodon #cybersecurity (mastodon.au)', url: 'https://mastodon.au/tags/cybersecurity.rss', kind: 'social', need: 'cyber' },
  { name: 'Social: Mastodon #auspol (mastodon.au)', url: 'https://mastodon.au/tags/auspol.rss', kind: 'social', need: 'cyber' },
  { name: 'Social: Mastodon #databreach (infosec.exchange)', url: 'https://infosec.exchange/tags/databreach.rss', kind: 'social', need: 'cyber+au' },
  { name: 'Social: Lemmy Australia (aussie.zone)', url: 'https://aussie.zone/feeds/c/australia.xml?sort=New', kind: 'social', need: 'cyber' },
  { name: 'Social: Lemmy Technology (aussie.zone)', url: 'https://aussie.zone/feeds/c/technology.xml?sort=New', kind: 'social', need: 'cyber+au' },
];

// ---------- tiny RSS/Atom parsing (same approach as reckoning-desk) ----------
function ents(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, '&');
}
// Entities are decoded twice because some feeds (Mastodon) double-encode them.
function clean(s) {
  const once = ents(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]+>/g, ' ');
  return ents(once).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
const tag = (b, n) => { const m = b.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`, 'i')); return m ? clean(m[1]) : ''; };
function linkOf(b) {
  const a = b.match(/<link[^>]*>([\s\S]*?)<\/link>/i); if (a && a[1].trim()) return clean(a[1]);
  const h = b.match(/<link[^>]*href="([^"]+)"/i); return h ? h[1] : '';
}
function parse(xml, src) {
  const blocks = [...xml.matchAll(/<(item|entry)[\s>]([\s\S]*?)<\/\1>/gi)].map(m => m[2]);
  return blocks.map(b => {
    const official = src.kind === 'official', isGoogle = /news\.google\.com/.test(src.url);
    let t = tag(b, 'title'), pub = tag(b, 'source');
    let d = tag(b, 'description') || tag(b, 'summary') || tag(b, 'media:description') || tag(b, 'content');
    if (!t && d) { t = d.length > 160 ? d.slice(0, 157).replace(/\s+\S*$/, '') + '…' : d; } // Mastodon posts have no title
    if (isGoogle) {
      if (!pub) { const m = t.match(/\s-\s([^-]+)$/); if (m) { pub = m[1].trim(); t = t.replace(/\s-\s[^-]+$/, '').trim(); } }
      else t = t.replace(/\s-\s[^-]+$/, '').trim();
      d = ''; // Google News descriptions just repeat the headline
    }
    if (!pub) pub = tag(b, 'name') || tag(b, 'dc:creator') || '';
    if (src.kind === 'video' && /youtube/.test(src.url)) pub = src.name.replace(/^Video:\s*|\s*\(YouTube\)$/g, '');
    if (src.kind === 'social') pub = src.name.replace(/^Social:\s*/, '');
    if (d.length > 220) d = d.slice(0, 217).replace(/\s+\S*$/, '') + '…';
    const date = tag(b, 'pubDate') || tag(b, 'updated') || tag(b, 'published');
    const url = linkOf(b);
    const vid = (b.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/) || [])[1];
    const thumb = vid ? `https://i.ytimg.com/vi/${vid}/mqdefault.jpg` : '';
    return { t, d, url, pub: pub || src.name, src: src.name, official, kind: src.kind || 'news', date, cat0: src.cat, thumb, need: src.need };
  }).filter(x => x.t && /^https:\/\//.test(x.url));
}

// ---------- JSON trackers ----------
const pick = (o, ...ks) => { for (const k of ks) if (o && o[k] != null && o[k] !== '') return o[k]; return ''; };
function parseJSON(j, src) {
  const now = Date.now();
  if (src.json === 'ransomware') {
    const arr = Array.isArray(j) ? j : (j.victims || j.data || j.results || []);
    if (arr[0]) console.log('ransomware.live fields:', Object.keys(arr[0]).join(','));
    return arr.map(v => {
      const who = clean(String(pick(v, 'post_title', 'victim', 'name', 'title'))).slice(0, 120);
      const grp = clean(String(pick(v, 'group_name', 'group'))).slice(0, 60);
      const date = String(pick(v, 'discovered', 'published', 'attackdate', 'date'));
      let url = String(pick(v, 'permalink', 'url', 'link'));
      if (!/^https:\/\/(www\.)?ransomware\.live\//.test(url)) url = grp ? `https://www.ransomware.live/group/${encodeURIComponent(grp)}` : 'https://www.ransomware.live/';
      return { t: `${grp || 'A ransomware group'} claims to have hit ${who}`, d: 'Posted on a criminal leak site and tracked by ransomware.live. The organisation has not necessarily confirmed it.', url: url + (url.includes('#') ? '' : '#' + encodeURIComponent(who).slice(0, 60)), pub: 'ransomware.live (claim)', src: src.name, official: false, kind: 'claim', date: date.replace(' ', 'T') + (/Z|[+-]\d\d:?\d\d$/.test(date) ? '' : 'Z'), cat0: 'ransomware' };
    }).filter(x => x.t && !/claims to have hit $/.test(x.t) && now - Date.parse(x.date) < 30 * 864e5);
  }
  if (src.json === 'hibp') {
    return (Array.isArray(j) ? j : []).filter(b => (/\.au$/i.test(b.Domain || '') || /\baustralia/i.test(b.Description || '')) && now - Date.parse(b.AddedDate) < 30 * 864e5)
      .map(b => ({ t: `${clean(b.Title)} breach added to Have I Been Pwned: ${Number(b.PwnCount || 0).toLocaleString('en-AU')} accounts`, d: clean(b.Description || '').slice(0, 200), url: `https://haveibeenpwned.com/breach/${encodeURIComponent(b.Name)}`, pub: 'Have I Been Pwned', src: src.name, official: false, kind: 'news', date: b.AddedDate, cat0: 'breach' }));
  }
  return [];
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
    readFile(FEED, 'utf8').then(JSON.parse).catch(() => ({ items: [] })),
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
  // Different sites are asked at the same time, so one slow site doesn't hold up
  // the 2-minute loop; feeds on the same site are asked one after another, with
  // one retry, because some sites (YouTube, cyber.gov.au) refuse bursts.
  const one = async src => {
    let last;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(src.url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; AustralianCyberWatch/1.0; +https://mahda.com.au/cyber/)', accept: src.json ? 'application/json' : '*/*' }, signal: AbortSignal.timeout(src.official ? 40000 : 25000) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        let items = src.json ? parseJSON(await res.json(), src) : parse(await res.text(), src);
        if (src.need) items = items.filter(x => CYBER_RX.test(x.t + ' ' + x.d) && (src.need !== 'cyber+au' || AU_RX.test(x.t + ' ' + x.d)));
        return { st: { name: src.name, ok: true, count: items.length, kind: src.kind || 'news' }, items };
      } catch (e) { last = e; await new Promise(r => setTimeout(r, 1500)); }
    }
    return { st: { name: src.name, ok: false, error: String(last.message || last).slice(0, 80), kind: src.kind || 'news' }, items: [] };
  };
  const byHost = new Map();
  for (const src of SOURCES) { const h = new URL(src.url).host; if (!byHost.has(h)) byHost.set(h, []); byHost.get(h).push({ ...src, official: src.kind === 'official' }); }
  const done = new Map();
  await Promise.all([...byHost.values()].map(async list => { for (const src of list) { done.set(src.name, await one(src)); await new Promise(r => setTimeout(r, 400)); } }));
  const results = SOURCES.map(src => done.get(src.name));
  for (const r of results) { status.push(r.st); fresh.push(...r.items); }
  for (const r of results) console.log(r.st.ok ? 'ok ' : 'FAIL', r.st.name, r.st.ok ? r.st.count : r.st.error);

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
    return { t: x.t, d: x.d, url: x.url, pub: x.pub, src: x.src, official: x.official, kind: x.kind || (x.official ? 'official' : 'news'), thumb: x.thumb || '', ts, cats: cats.length ? cats : ['general'], ai: cats.includes('ai'), states, councils, orgs: [...new Set(hit)], sev };
  };

  const key = x => x.t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 90);
  const map = new Map();
  for (const x of [...fresh.map(tagIt), ...(prev.items || []).map(p => p.cats ? p : tagIt(p))]) {
    x.t = clean(x.t); // tidy titles stored by older runs
    const k = key(x), u = 'u:' + x.url;
    if (!map.has(k) && !map.has(u)) { map.set(k, x); map.set(u, x); }
  }
  const items = [...new Set(map.values())]
    .filter(x => now - x.ts < KEEP_DAYS * 864e5 && x.ts <= now + 36e5)
    .sort((a, b) => b.ts - a.ts).slice(0, MAX_ITEMS);

  // keep the previous items if every source failed (do not blank the page)
  if (!fresh.length && prev.items?.length) {
    console.log('All sources failed; keeping previous feed.');
  }
  const out = { updated: new Date().toISOString(), sources: status, items };
  await writeFile(FEED, JSON.stringify(out));
  console.log(`feed.json: ${items.length} items; ${status.filter(s => s.ok).length}/${status.length} sources ok`);
}
main().catch(e => { console.error(e); process.exit(1); });
