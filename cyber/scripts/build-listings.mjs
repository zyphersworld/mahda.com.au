// Builds cyber/data/listings/VIC.json: community groups and services listed on
// each council's OWN website, starting with south-west Victoria.
//
// Privacy: only organisations' details are kept. Contact people's names and
// postal addresses are never stored (the address is only used to work out the
// town). A mobile number or a personal webmail address is not copied: the entry
// says "contact details on the council's page" and links there instead.
// Every entry links back to the council page it came from. Zero dependencies.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const DATA = new URL('../data/', import.meta.url);
const DEBUG = process.env.LISTINGS_DEBUG_DIR || '';
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; cyber-watch-dashboard/1.0; +https://mahda.com.au/cyber/)', accept: 'text/html' };

// Where each council keeps its list. kind: dir = one page per group (OpenCities
// directory), table = clubs in a table on one page, page = a single list page.
const SOURCES = {
  VIC: {
    'Moyne': [{ kind: 'dir', u: 'https://www.moyne.vic.gov.au/Our-community/Community-Directory', t: 'Community Directory' }],
    'Glenelg': [{ kind: 'pointer', u: 'https://www.glenelg.vic.gov.au/Our-Community/Community-Support/Community-Directory', t: 'Community Directory' }],
    'Corangamite': [{ kind: 'dir', u: 'https://www.corangamite.vic.gov.au/Community/Community-Directory', t: 'Community Directory' }],
    'Colac Otway': [{ kind: 'dir', u: 'https://www.colacotway.vic.gov.au/Community-services/Local-Directory/Find-a-community-group', t: 'Find a community group', also: ['/Community-services/Local-Community-Business-Directory/Local-Community-Directory-2/'] }],
    'Southern Grampians': [
      { kind: 'table', u: 'https://www.sthgrampians.vic.gov.au/Our-Services/Sport-and-Recreation/Sports-Clubs', t: 'Sports Clubs', type: 'Sports club' },
      { kind: 'table', u: 'https://www.sthgrampians.vic.gov.au/Our-Services/Sport-and-Recreation/Recreation-Clubs', t: 'Recreation Clubs', type: 'Recreation club' },
    ],
    'Warrnambool': [{ kind: 'page', u: 'https://www.warrnambool.vic.gov.au/wellbeing-services-directory', t: 'Wellbeing Services Directory' }],
  },
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
let lastStatus = 0;
async function get(u, opt = {}) {
  for (let i = 0; i < 2; i++) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 25000);
    try {
      const headers = { ...UA, ...(opt.cookie ? { cookie: opt.cookie } : {}), ...(opt.body ? { 'content-type': 'application/x-www-form-urlencoded', referer: u } : {}) };
      const r = await fetch(u, { method: opt.body ? 'POST' : 'GET', body: opt.body, headers, redirect: 'follow', signal: ac.signal });
      if (r.ok && /html/.test(r.headers.get('content-type') || '')) {
        const ck = (r.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
        return { url: r.url, html: (await r.text()).slice(0, 3_000_000), cookie: [opt.cookie, ck].filter(Boolean).join('; ') };
      }
      lastStatus = r.status;
      if (r.status === 404) return null;
      console.log('  HTTP', r.status, u);
    } catch (e) { console.log('  fetch failed', u, e.message); } finally { clearTimeout(t); }
    await sleep(1500);
  }
  return null;
}
// the next page of an ASP.NET (OpenCities "Seamless") list is a form post
function nextPost(p) {
  const nb = p.html.match(/<input\b[^>]*type=["']submit["'][^>]*value=["']Next["'][^>]*>/i);
  if (!nb || /disabled/i.test(nb[0]) || !/_enabled/.test(nb[0])) return null;
  const name = (nb[0].match(/name=["']([^"']+)["']/) || [])[1]; if (!name) return null;
  const form = p.html.match(/<form\b[^>]*id=["']mainForm["'][^>]*>([\s\S]*?)<\/form>/i); const f = form ? form[1] : p.html;
  const params = new URLSearchParams();
  for (const m of f.matchAll(/<input\b[^>]*type=["']hidden["'][^>]*>/gi)) {
    const n = (m[0].match(/name=["']([^"']+)["']/) || [])[1]; if (!n) continue;
    params.append(n, dec((m[0].match(/value=["']([^"']*)["']/) || [, ''])[1]));
  }
  params.append(name, 'Next');
  const action = (p.html.match(/<form\b[^>]*id=["']mainForm["'][^>]*action=["']([^"']+)["']/i) || p.html.match(/<form\b[^>]*action=["']([^"']+)["'][^>]*id=["']mainForm["']/i) || [])[1];
  return { u: new URL(dec(action || p.url), p.url).href, body: params.toString() };
}
const ENT = { amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', ndash: '-', mdash: '-', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', hellip: '...' };
const dec = s => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m));
const clean = s => dec(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
// html -> lines of text, one per block element
function lines(html) {
  const t = html.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6]|tr|dt|dd|section|article|span class="[^"]*label[^"]*")>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' | ').replace(/<(h[1-6]|dt|strong)\b[^>]*>/gi, '\n');
  return dec(t.replace(/<[^>]+>/g, ' ')).split('\n').map(l => l.replace(/\s+/g, ' ').replace(/^\|\s*|\s*\|$/g, '').trim()).filter(Boolean);
}
function anchors(html, base) {
  const out = [];
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,5000}?)<\/a>/gi)) {
    const raw = dec(m[1]).trim(); let u;
    if (/^(mailto|tel):/i.test(raw)) { out.push({ href: raw, text: clean(m[2]) }); continue; }
    try { u = new URL(raw, base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    out.push({ href: u.href, url: u, text: clean(m[2]) });
  }
  return out;
}

const PHONE = /(?:\+?61[\s-]?|\(0\d\)[\s-]?|\b0)(?:[2378][\s-]?\d{4}[\s-]?\d{4}|4\d{2}[\s-]?\d{3}[\s-]?\d{3})\b|\b1[38]00[\s-]?\d{3}[\s-]?\d{3}\b|\b13[\s-]?\d{2}[\s-]?\d{2}\b|\b5\d{3}[\s-]\d{4}\b/g;
const normPhone = p => { let d = p.replace(/[^\d+]/g, '').replace(/^\+?61/, '0'); if (/^5\d{7}$/.test(d)) d = '03' + d; return d; };
const fmtPhone = d => /^0[2378]\d{8}$/.test(d) ? `(${d.slice(0, 2)}) ${d.slice(2, 6)} ${d.slice(6)}` : /^1[38]00\d{6}$/.test(d) ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : /^13\d{4}$/.test(d) ? `${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4)}` : d;
const FREEMAIL = /@(gmail|googlemail|bigpond|hotmail|outlook|live|yahoo|icloud|me|mac|aol|optusnet|iinet|tpg|internode|westnet|dodo|ozemail|msn|protonmail|proton|bigpond\.net)\b/i;
const ROLE = /^(info|admin|secretary|sec|president|contact|enquir|hello|office|club|treasurer|membership|members|bookings?|general|reception|team|mail|committee|coordinator|manager)/i;
const personalEmail = m => FREEMAIL.test(m) || (!ROLE.test(m) && /^[a-z]+[._-][a-z]+@/i.test(m));
const SKIPLINK = /facebook\.com\/(sharer|share|dialog|plugins)|twitter\.com\/(intent|share)|x\.com\/intent|linkedin\.com\/share|addthis|google\.[a-z.]+\/maps|maps\.google|goo\.gl\/maps|youtube\.com\/(?!@|c\/|channel\/|user\/)|vision6|mailchimp\.com\/(?!.*list-manage)|apple\.com|play\.google/i;
const host = u => u.hostname.replace(/^www\./, '');

// sort out one entry's links and text into what we show
function contacts(anchs, text, siteHost, personalText = '') {
  const e = {}; let held = false;
  for (const a of anchs) {
    if (/^mailto:/i.test(a.href)) { const m = decodeURIComponent(a.href.slice(7).split('?')[0]).trim(); if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(m)) continue; if (personalEmail(m)) held = true; else e.em ||= m; continue; }
    if (/^tel:/i.test(a.href)) { const d = normPhone(a.href.slice(4)); if (/^04/.test(d)) held = true; else if (d.length >= 6) e.ph ||= fmtPhone(d); continue; }
    if (!a.url || host(a.url).endsWith(siteHost) || SKIPLINK.test(a.href)) continue;
    const h = host(a.url);
    if (/(^|\.)facebook\.com$|(^|\.)fb\.com$/.test(h)) { if (a.url.pathname.length > 2) e.fb ||= a.href.replace(/^http:/, 'https:'); continue; }
    if (/(^|\.)instagram\.com$/.test(h)) { if (a.url.pathname.length > 2) e.ig ||= a.href.replace(/^http:/, 'https:'); continue; }
    if (/(^|\.)(twitter|x|linkedin|youtube|tiktok)\.com$/.test(h)) continue;
    e.web ||= a.href.replace(/^http:\/\//, 'https://');
  }
  // numbers listed next to a contact person may be their own phone: leave those on the council page
  for (const m of (personalText.match(PHONE) || [])) { const d = normPhone(m); if (/^1[38]/.test(d) && !e.ph) e.ph = fmtPhone(d); else held = true; }
  for (const m of (personalText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [])) { if (FREEMAIL.test(m) || !ROLE.test(m)) held = true; else e.em ||= m; }
  for (const m of (text.match(PHONE) || [])) {
    const d = normPhone(m);
    if (/^04/.test(d)) { held = true; continue; }
    if (!e.ph && d.length >= 6) e.ph = fmtPhone(d);
  }
  for (const m of (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [])) { if (personalEmail(m)) held = true; else e.em ||= m; }
  if (held) e.held = 1;
  return e;
}

// town: the longest town name in this council that appears in the text
function townFinder(towns) {
  const names = towns.map(t => t.n).sort((a, b) => b.length - a.length);
  const res = names.map(n => [n, new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')]);
  return (...texts) => { for (const t of texts) { if (!t) continue; for (const [n, r] of res) if (r.test(t)) return n; } return null; };
}

const LABELS = /^(type|category|categories|contact|contact details|contact person|contact name|postal address|address|street address|location|venue|phone|telephone|mobile|email|e-mail|website|web|web address|facebook|instagram|social media|meeting times?|meets|description|about|town|area|hours|opening hours|services?|cost|fees)\s*:?$/i;
const STOP = /^(back to|share this|was this page helpful|last updated|related information|print this page|report an issue|did you find|feedback|subscribe)/i;

async function scrapeDir(src, findTown, dbg) {
  const start = new URL(src.u), prefix = src.prefix || start.pathname.replace(/\/?$/, '/');
  const siteHost = start.hostname.replace(/^www\./, '');
  const entryUrls = new Set(); let pages = 0;
  const SKIPPATH = /(add-or-update|terms|find-a-|submission|create-|update-an|manage-|listing-guidelines)/i;
  let p = await get(src.u); if (p) dbg('list', p.html);
  while (p && pages < 60) {
    pages++;
    for (const a of anchors(p.html, p.url)) {
      if (!a.url || a.url.hostname.replace(/^www\./, '') !== siteHost || a.url.search) continue;
      const path = decodeURIComponent(a.url.pathname);
      const pre = [prefix, ...(src.also || [])].find(x => path.toLowerCase().startsWith(x.toLowerCase())); if (!pre) continue;
      const rest = path.slice(pre.length).replace(/\/$/, '');
      if (rest && !rest.includes('/') && !SKIPPATH.test(rest) && `${a.url.origin}${a.url.pathname}` !== src.u) entryUrls.add(`${a.url.origin}${a.url.pathname}`);
    }
    if (DEBUG === 'pages') { const hs = [...new Set(anchors(p.html, p.url).filter(a => a.url && a.url.hostname.replace(/^www\./, '') === siteHost && /directory/i.test(a.url.pathname)).map(a => a.url.pathname + a.url.search))]; console.log(`  page ${pages}: ${hs.length} directory links; ${hs.slice(0, 40).join(' ')}`); }
    const nx = nextPost(p); if (!nx) break;
    await sleep(600);
    const before = entryUrls.size;
    p = await get(nx.u, { body: nx.body, cookie: p.cookie });
    if (p && pages > 1 && entryUrls.size === before && !anchors(p.html, p.url).length) break;
  }
  const out = []; const urls = [...entryUrls].slice(0, 800); let n = 0;
  const queue = urls.slice();
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const u = queue.shift(); const p = await get(u); await sleep(300); if (!p) continue;
      if (n++ < 3) dbg('entry' + n, p.html);
      const h1 = p.html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i); if (!h1) continue;
      const name = clean(h1[1]); if (!name || name.length > 120) continue;
      let body = p.html.slice(h1.index);
      const end = body.search(/<footer\b|id=["']footer|class=["'][^"']*(page-feedback|site-footer|related-information)/i);
      if (end > 0) body = body.slice(0, end);
      const ls = lines(body).slice(1); const f = {}; let lab = null;
      for (const l of ls) {
        if (STOP.test(l)) break;
        if (LABELS.test(l)) { lab = l.replace(/:$/, '').toLowerCase(); continue; }
        const m = l.match(/^(type|category|phone|telephone|email|website|postal address|address|location|venue|meeting times?|meets|town)\s*:\s*(.+)$/i);
        if (m) { (f[m[1].toLowerCase()] ||= []).push(m[2]); continue; }
        (f[lab || '_'] ||= []).push(l);
      }
      // only keep pages that look like a directory entry
      const keys = Object.keys(f).filter(k => k !== '_');
      if (!keys.length) continue;
      const orgText = [...(f.phone || []), ...(f.telephone || []), ...(f.email || []), ...(f['e-mail'] || [])].join(' \n ');
      const personText = [...(f.contact || []), ...(f['contact details'] || []), ...(f['contact person'] || []), ...(f['contact name'] || []), ...(f.mobile || [])].join(' \n ');
      // a tel: or mailto: link inside the contact person's block counts as theirs
      const anchs = anchors(body, p.url).filter(a => !(/^(tel|mailto):/i.test(a.href) && personText.includes(a.text)));
      const e = { n: name, u: p.url, ...contacts(anchs, orgText, siteHost, personText) };
      const type = (f.type || f.category || f.categories || [])[0]; if (type && type.length < 60) e.type = type;
      const place = [...(f.location || []), ...(f.venue || []), ...(f.address || []), ...(f['street address'] || []), ...(f.town || [])].join(' ');
      const postal = (f['postal address'] || []).join(' ');
      const desc = [...(f.description || []), ...(f.about || []), ...(f._ || [])].join(' ');
      e.town = findTown(place, name, desc, postal) || null;
      out.push(e);
    }
  }));
  return { entries: out, found: urls.length, pages };
}

async function scrapeTable(src, findTown, dbg) {
  const p = await get(src.u); if (!p) return { entries: [], found: 0 };
  dbg('table', p.html);
  const siteHost = new URL(p.url).hostname.replace(/^www\./, '');
  const out = []; let section = '';
  const rows = p.html.split(/<tr\b/i).slice(1);
  // section headings in a table sit in rows with a single cell
  for (const r of rows) {
    const row = r.split(/<\/tr>/i)[0];
    const cells = [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m => m[1]);
    if (!cells.length) continue;
    const texts = cells.map(clean);
    if (cells.length === 1 || texts.slice(1).every(t => !t)) { if (texts[0] && texts[0].length < 60) section = texts[0]; continue; }
    if (/^club$/i.test(texts[0]) || !texts[0] || texts[0].length > 120) continue;
    const e = { n: texts[0], u: p.url, ...contacts(anchors(row, p.url).filter(a => !/^(tel|mailto):/i.test(a.href)), '', siteHost, texts.slice(1).join(' \n ') + ' ' + anchors(row, p.url).filter(a => /^(tel|mailto):/i.test(a.href)).map(a => a.href.replace(/^(tel|mailto):/i, '')).join(' ')) };
    e.type = src.type || null;
    if (section && !/^club/i.test(section)) e.grp = section.replace(/\s+-\s+/g, ', ');
    e.town = findTown(texts[1], texts[0]) || (/hamilton based/i.test(section) ? findTown('Hamilton') : null);
    out.push(e);
  }
  return { entries: out, found: out.length };
}

async function scrapePage(src, findTown, dbg) {
  const p = await get(src.u); if (!p) return { entries: [], found: 0 };
  dbg('page', p.html);
  const siteHost = new URL(p.url).hostname.replace(/^www\./, '');
  let body = p.html; const h1 = body.search(/<h1\b/i); if (h1 > 0) body = body.slice(h1);
  const end = body.search(/<footer\b|id=["']footer/i); if (end > 0) body = body.slice(0, end);
  const out = []; let heading = '';
  // list items or paragraphs that hold a phone number: "Service name - 03 5555 5555"
  const blocks = body.split(/(?=<(?:h[2-4]|li|p|tr)\b)/i);
  for (const b of blocks) {
    const hm = b.match(/^<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>/i);
    if (hm) { heading = clean(hm[1]); continue; }
    const text = clean(b); if (!text || text.length > 400) continue;
    const ph = text.match(PHONE); if (!ph) continue;
    let name = text.slice(0, text.search(PHONE)).replace(/[\s:,\-–|]*(phone|ph|call|tel|telephone)?[\s:,\-–|]*$/i, '').trim();
    if (!name || name.length < 3 || name.length > 110) continue;
    const e = { n: name, u: p.url, ...contacts(anchors(b, p.url), text, siteHost) };
    if (heading && heading.length < 60) e.type = heading;
    e.town = findTown(text) || null;
    out.push(e);
  }
  return { entries: out, found: out.length };
}

// a council page that points to other places (a Facebook group, a PDF directory)
async function scrapePointer(src, findTown, dbg) {
  const p = await get(src.u); if (!p) return { entries: [], found: 0 };
  const siteHost = new URL(p.url).hostname.replace(/^www\./, '');
  let body = p.html; const h1 = body.search(/<h1\b/i); if (h1 > 0) body = body.slice(h1);
  const end = body.search(/<footer\b|id=["']footer|Related Information|class=["'][^"']*share/i); if (end > 0) body = body.slice(0, end);
  const out = []; const seen = new Set();
  for (const a of anchors(body, p.url)) {
    if (!a.url || SKIPLINK.test(a.href) || seen.has(a.href)) continue;
    const own = a.url.hostname.replace(/^www\./, '').endsWith(siteHost);
    if (own && !/\.pdf$/i.test(a.url.pathname)) continue;
    seen.add(a.href);
    // name it from the heading or paragraph the link sits under
    const before = lines(body.slice(0, body.indexOf(a.href))).filter(l => l.length > 3 && l.length < 90);
    const n = (before.reverse().find(l => !/^(join|click|visit|download|read)/i.test(l)) || a.text || '').slice(0, 110);
    const e = { n, u: p.url };
    if (/(^|\.)facebook\.com$/.test(a.url.hostname.replace(/^www\./, ''))) e.fb = a.href; else e.web = a.href.replace(/^http:/, 'https:');
    if (/\.pdf$/i.test(a.url.pathname)) e.type = 'PDF directory';
    out.push(e);
  }
  return { entries: out, found: out.length };
}

const KIND = { dir: scrapeDir, table: scrapeTable, page: scrapePage, pointer: scrapePointer };

for (const [st, councils] of Object.entries(SOURCES)) {
  const towns = JSON.parse(await readFile(new URL(`towns/${st}.json`, DATA), 'utf8')).councils;
  const result = { source: "Each council's own website", note: 'Organisations only. Contact names and postal addresses are not copied; mobile numbers and personal email addresses are left on the council page.', updated: new Date().toISOString(), councils: {} };
  let prev = {}; try { prev = JSON.parse(await readFile(new URL(`listings/${st}.json`, DATA), 'utf8')).councils || {}; } catch {}
  for (const [lga, srcs] of Object.entries(councils)) {
    const findTown = townFinder(towns[lga]?.towns || []);
    const all = []; const used = [];
    for (const src of srcs) {
      const dbg = (tag, html) => {
        if (!DEBUG || !/^(none)$/.test(tag)) return;
        console.log(`::group::debug ${lga} ${tag}`);
        const hs = new Set(); for (const a of anchors(html, src.u)) { const k = a.href.slice(0, 160); if (!hs.has(k) && !/\.(css|js|png|jpg|svg)(\?|$)/.test(k)) { hs.add(k); console.log('A', k, '|', a.text.slice(0, 60)); } }
        for (const m of html.matchAll(/<(form|input|select|button)\b[^>]{0,200}/gi)) console.log('F', m[0].replace(/\s+/g, ' ').slice(0, 200));
        lines(html.slice(Math.max(0, html.search(/<h1\b/i)))).slice(0, 160).forEach(l => console.log('L', l.slice(0, 160)));
        console.log('::endgroup::');
      };
      let r; try { r = await KIND[src.kind](src, findTown, dbg); } catch (e) { console.log(lga, src.u, 'failed', e.message); r = { entries: [], found: 0 }; }
      console.log(`${st} ${lga}: ${r.entries.length} entries from ${src.u}${r.pages ? ` (${r.pages} list pages, ${r.found} links)` : ''}`);
      all.push(...r.entries); used.push({ u: src.u, t: src.t, n: r.entries.length, ...(!r.entries.length && (lastStatus === 403 || lastStatus === 429) ? { blocked: 1 } : {}) });
      lastStatus = 0;
    }
    // de-duplicate by name
    const seen = new Set(); const entries = all.filter(e => { const k = e.n.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    if (!entries.length && prev[lga]?.entries?.length) { result.councils[lga] = prev[lga]; console.log(`  kept the previous ${prev[lga].entries.length} entries for ${lga}`); continue; }
    result.councils[lga] = { sources: used, entries };
  }
  await mkdir(new URL('listings/', DATA), { recursive: true });
  await writeFile(new URL(`listings/${st}.json`, DATA), JSON.stringify(result));
  const tot = Object.values(result.councils).reduce((a, c) => a + c.entries.length, 0);
  const withTown = Object.values(result.councils).reduce((a, c) => a + c.entries.filter(e => e.town).length, 0);
  console.log(`${st}: ${tot} entries, ${withTown} matched to a town`);
}
