// feed-core.mjs: RSS/Atom and tracker parsing plus threat tagging for Australian
// Cyber Watch. Shared by build-feed.mjs (GitHub Actions) and the cyber-fast
// Cloudflare Worker, so both describe items the same way. No dependencies.

// ---------- tiny RSS/Atom parsing (same approach as reckoning-desk) ----------
export function ents(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, '&');
}
// Entities are decoded twice because some feeds (Mastodon) double-encode them.
export function clean(s) {
  const once = ents(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]+>/g, ' ');
  return ents(once).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
export const tag = (b, n) => { const m = b.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`, 'i')); return m ? clean(m[1]) : ''; };
export function linkOf(b) {
  const a = b.match(/<link[^>]*>([\s\S]*?)<\/link>/i); if (a && a[1].trim()) return clean(a[1]);
  const h = b.match(/<link[^>]*href="([^"]+)"/i); return h ? h[1] : '';
}
export function parse(xml, src) {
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
export const pick = (o, ...ks) => { for (const k of ks) if (o && o[k] != null && o[k] !== '') return o[k]; return ''; };
export function parseJSON(j, src) {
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
export const CATS = [
  ['ai',         /\b(ai|a\.i\.|artificial intelligence|deepfake|deep fake|voice clon|chatbot|llm|generative|machine learning|ai-generated|agentic)\b/i],
  ['ransomware', /\bransom(ware)?\b|extort/i],
  ['attack',     /\b(cyber[- ]?attacks?|hack(ed|ers?|ing)?|malicious actor|compromised|intrusion|cyber incident)\b/i],
  ['breach',     /\b(data breach|breach|leak(ed)?|stolen data|exposed|dark web|records)\b/i],
  ['scam',       /\b(scam|phishing|smishing|fraud|impersonat|fake (text|call|email|website))\b/i],
  ['vuln',       /\b(vulnerabilit|patch|cve-\d|zero-day|exploit|critical flaw|update now)\b/i],
  ['outage',     /\b(outage|offline|shut down|disrupt|ddos|denial of service)\b/i],
  ['advisory',   /\b(advisory|alert|warning|guidance)\b/i],
];
export const STATES = {
  NSW: /\b(nsw|new south wales|sydney|newcastle|wollongong|parramatta)\b/i,
  VIC: /\b(vic|victoria(n)?|melbourne|geelong|ballarat|bendigo|warrnambool)\b/i,
  QLD: /\b(qld|queensland|brisbane|gold coast|sunshine coast|townsville|cairns)\b/i,
  SA:  /\b(south australia(n)?|adelaide)\b|\bSA (government|health|police)\b/,
  WA:  /\b(western australia(n)?|perth|fremantle)\b|\bWA (government|health|police)\b/,
  TAS: /\b(tas|tasmania(n)?|hobart|launceston)\b/i,
  NT:  /\b(northern territory|darwin|alice springs)\b|\bNT (government|health|police)\b/,
  ACT: /\b(act government|canberra|australian capital territory)\b/i,
};
export const SEV = [[/\b(critical|millions?|nationwide|ransom|shut down|emergency)\b/i, 3], [/\b(breach|stolen|hack|attack|leak|exposed)\b/i, 2]];

// The tags every item gets, apart from councils (build-feed adds those).
// orgs: [{ n, k: [keywords] }] from services.json.
export function makeOrgMatcher(services) {
  const orgs = services.groups.flatMap(g => g.items.map(i => ({ n: i.n, rx: (i.k || []).map(k => new RegExp(`\\b${k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)) })));
  return low => orgs.filter(o => o.rx.some(r => r.test(low))).map(o => o.n);
}
export function tagBasic(x, orgsOf, now = Date.now()) {
  const text = `${x.t} ${x.d}`;
  const cats = CATS.filter(([, rx]) => rx.test(text)).map(([c]) => c);
  if (x.cat0 && !cats.includes(x.cat0)) cats.unshift(x.cat0);
  const states = Object.entries(STATES).filter(([, rx]) => rx.test(text)).map(([s]) => s);
  let sev = 1; for (const [rx, v] of SEV) if (rx.test(text)) sev = Math.max(sev, v);
  if (x.official && cats.includes('advisory')) sev = Math.max(sev, 2);
  const ts = Date.parse(x.date) || now;
  return { t: x.t, d: x.d, url: x.url, pub: x.pub, src: x.src, official: x.official, kind: x.kind || (x.official ? 'official' : 'news'), thumb: x.thumb || '', ts, cats: cats.length ? cats : ['general'], ai: cats.includes('ai'), states, councils: [], orgs: [...new Set(orgsOf ? orgsOf(text.toLowerCase()) : [])], sev };
}
export const CYBER_RX = /\b(cyber|hack(ed|ers?|ing)?|data breach|breach|ransom(ware)?|scam(s|mers?)?|phish(ing)?|malware|deepfake|voice clon|identity theft|dark web|data leak|stolen data)\b/i;
export const AU_RX = /\b(australia(n|ns)?|aussie|nsw|victoria|queensland|tasmania|canberra|sydney|melbourne|brisbane|perth|adelaide|hobart|darwin|acsc|asd)\b/i;
export const keep = (items, need) => need ? items.filter(x => CYBER_RX.test(x.t + ' ' + x.d) && (need !== 'cyber+au' || AU_RX.test(x.t + ' ' + x.d))) : items;
export const gnews = q => 'https://news.google.com/rss/search?' + new URLSearchParams({ q, hl: 'en-AU', gl: 'AU', ceid: 'AU:en' }).toString();
