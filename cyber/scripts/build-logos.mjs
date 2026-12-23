// Builds small logo icons for Cyber Watch (Incidents and Your accounts), so
// people can spot an organisation at a glance. Logos are only used to say who
// an entry is about: shown small and unaltered, with no endorsement implied.
//
// For each organisation we work out its official website, then take the icon
// that site publishes for itself (apple-touch-icon or favicon), from that same
// site only. When a site gives nothing, an exact-name match from Simple Icons
// (CC0) is used. Sites that refuse the collector are left alone. Visitors'
// browsers only ever load the copies stored here.
//
// Writes cyber/logos/<domain>.<ext> and cyber/data/logos.json:
//   { updated, byHost: { "scamwatch.gov.au": "logos/scamwatch.gov.au.png" },
//     byIncident: { "<incident id>": "logos/....png" } }
// Anything without a usable icon falls back to the initials badge on the page.

import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const OUT_DIR = new URL('logos/', ROOT);
// The collector says plainly who it is. A site that refuses it (robots.txt,
// 401, 403 or 429) is left alone and keeps its initials.
const UA = 'AustralianCyberWatchLogoBot/1.0 (+https://mahda.com.au/cyber/)';
const HEADERS = { 'User-Agent': UA, Accept: '*/*' };
const REFUSED = new Set();
class Refused extends Error {}
const MAX_BYTES = 80 * 1024;

// news sites, trackers and aggregators: their icons are never the organisation's
const NOT_ORG = /(^|\.)(ransomware\.live|breachdetector\.com\.au|ironsights\.com\.au|assured\.au|abc\.net\.au|smh\.com\.au|theage\.com\.au|nine\.com\.au|9news\.com\.au|7news\.com\.au|news\.com\.au|theguardian\.com|aap\.com\.au|arnnet\.com\.au|itnews\.com\.au|cyberdaily\.au|crn\.com\.au|zdnet\.com|bleepingcomputer\.com|therecord\.media|databreaches\.net|afr\.com|skynews\.com\.au|sbs\.com\.au|youtube\.com|google\.com|facebook\.com|x\.com|twitter\.com|linkedin\.com|reddit\.com|mastodon\.social|thenightly\.com\.au|dmarge\.com|6ix\.com|chrislynchmedia\.com|cybersecurityhunter\.com|australiangolfdigest\.com\.au|wikipedia\.org|haveibeenpwned\.com)$/i;

const bare = h => String(h || '').toLowerCase().replace(/^www\./, '');
const hostOf = u => { try { return bare(new URL(u).hostname); } catch { return ''; } };
const norm = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
const words = s => String(s || '').replace(/\(.*?\)/g, ' ').split(/[^A-Za-z0-9]+/).filter(w => w.length > 1);
const acronym = s => words(s).filter(w => !/^(of|the|and|for)$/i.test(w)).map(w => w[0]).join('').toLowerCase();
const label = h => bare(h).split('.')[0];

// the incident's own site: a domain written in its name, or one of its sources
// whose web address matches the organisation's name
let CURATED = [];
function curatedDomain(org) {
  const name = String(org || '').replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  for (const [k, d] of CURATED) if (name === k || name.startsWith(k + ' ')) return d;
  return '';
}
function incidentDomain(inc) {
  const inName = String(inc.organisation || '').match(/\(([a-z0-9-]+(?:\.[a-z0-9-]+)+)\)/i);
  if (inName) return bare(inName[1]);
  const cur = curatedDomain(inc.organisation);
  if (cur) return cur;
  const n = norm(String(inc.organisation || '').replace(/\(.*?\)/g, '')), ac = acronym(inc.organisation);
  for (const s of inc.sources || []) {
    const h = hostOf(s.url);
    if (!h || NOT_ORG.test(h)) continue;
    const l = label(h);
    if (l.length >= 3 && (n.includes(l) || l.includes(n) || (ac.length >= 3 && l === ac))) return h;
  }
  return '';
}

async function fetchBuf(url, ms = 15000) {
  const r = await fetch(url, { headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(ms) });
  if ([401, 403, 429].includes(r.status)) throw new Refused('HTTP ' + r.status);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return { r, buf: Buffer.from(await r.arrayBuffer()) };
}

// what kind of image the bytes are, judged from the bytes themselves
function kind(buf) {
  if (buf.length < 8) return '';
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return 'ico';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.toString('ascii', 0, 3) === 'GIF') return 'gif';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return '';
}

// true when the site's robots.txt shuts out every bot, or this one, from the whole site
async function robotsSaysNo(domain) {
  try {
    const { buf } = await fetchBuf(`https://${domain}/robots.txt`, 8000);
    let applies = false, no = false, seenRule = false;
    for (const raw of buf.toString('utf8', 0, 100000).split(/\r?\n/)) {
      const line = raw.replace(/#.*/, '').trim();
      const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
      if (!m) continue;
      const key = m[1].toLowerCase(), val = m[2].trim();
      if (key === 'user-agent') {
        if (seenRule) { applies = false; seenRule = false; }
        if (val === '*' || /australiancyberwatch/i.test(val)) applies = true;
      } else if (key === 'disallow' || key === 'allow') {
        seenRule = true;
        if (applies && key === 'disallow' && val === '/') no = true;
      }
    }
    return no;
  } catch (e) { return e instanceof Refused; }
}

async function iconFor(domain) {
  const site = `https://${domain}/`;
  const tries = [];
  if (await robotsSaysNo(domain)) { REFUSED.add(domain); return null; }
  try {
    const { r, buf } = await fetchBuf(site);
    const finalHost = hostOf(r.url);
    // only follow icons on the same organisation's site
    if (finalHost && (finalHost === domain || finalHost.endsWith('.' + domain) || domain.endsWith('.' + finalHost))) {
      const html = buf.toString('utf8', 0, 200000);
      const links = [...html.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]);
      const pick = re => links.filter(l => re.test((l.match(/\brel\s*=\s*["']?([^"'>]+)/i) || [])[1] || ''))
        .map(l => (l.match(/\bhref\s*=\s*["']?([^"' >]+)/i) || [])[1]).filter(Boolean);
      for (const href of [...pick(/apple-touch-icon/i), ...pick(/(^|\s)icon(\s|$)/i)]) {
        try {
          const u = new URL(href.replace(/&amp;/g, '&'), r.url);
          const h = hostOf(u.href);
          if (u.protocol === 'https:' && (h === finalHost || h.endsWith('.' + domain) || h === domain)) tries.push(u.href);
        } catch { /* skip */ }
      }
    }
  } catch (e) {
    if (e instanceof Refused) { REFUSED.add(domain); return null; }
    /* home page unreachable: still try the plain favicon */
  }
  tries.push(`https://${domain}/apple-touch-icon.png`, `https://${domain}/favicon.ico`, `https://www.${domain}/favicon.ico`);
  for (const u of tries) {
    try {
      const { buf } = await fetchBuf(u);
      const k = kind(buf);
      if (k && buf.length <= MAX_BYTES && buf.length > 100) return { buf, ext: k };
    } catch (e) { if (e instanceof Refused) { REFUSED.add(domain); return null; } }
  }
  return null;
}

// For an organisation with no site in its record, try the obvious web
// addresses for its name, and keep one only if that site's own title names the
// organisation, so a parked or unrelated site is never used.
async function guessDomain(org) {
  const name = String(org || '').replace(/\(.*?\)/g, ' ').trim();
  const n = norm(name);
  const first = norm(words(name).find(w => w.length >= 3 && !/^(the|group|australia|pty|ltd)$/i.test(w)) || '');
  if (n.length < 3 || !first) return '';
  const cands = [...new Set([`${n}.com.au`, `${n}.com`, `${n}.org.au`, n.endsWith('australia') ? '' : `${n}australia.com.au`].filter(Boolean))];
  for (const d of cands) {
    try {
      const { r, buf } = await fetchBuf(`https://${d}/`, 12000);
      const h = hostOf(r.url);
      if (!(h === d || h.endsWith('.' + d) || label(h) === label(d))) continue;
      const html = buf.toString('utf8', 0, 120000);
      const title = norm((html.match(/<title[^>]*>([^<]{1,200})/i) || [])[1] || '') + norm((html.match(/property=["']og:site_name["'][^>]*content=["']([^"']{1,120})/i) || [])[1] || '');
      if (title.includes(first)) return d;
    } catch { /* next */ }
  }
  return '';
}

async function simpleIcons() {
  try {
    const m = await import('simple-icons');
    return new Map(Object.values(m).filter(x => x && x.title && x.path && /^[0-9a-f]{6}$/i.test(x.hex)).map(x => [norm(x.title), x]));
  } catch { console.log('simple-icons not installed; skipping'); return new Map(); }
}

async function main() {
  try {
    const m = JSON.parse(await readFile(new URL('data/logo-domains.json', ROOT), 'utf8')).domains || {};
    CURATED = Object.entries(m).map(([k, d]) => [k.toLowerCase(), bare(d)]).sort((a, b) => b[0].length - a[0].length);
  } catch { /* no map */ }
  const svc = JSON.parse(await readFile(new URL('data/services.json', ROOT), 'utf8'));
  const inc = JSON.parse(await readFile(new URL('data/incidents.json', ROOT), 'utf8'));
  const incidents = [...(inc.incidents || []), ...(inc.separate_groups || []).flatMap(g => g.incidents || [])];

  const hosts = new Set();
  for (const g of svc.groups || []) for (const i of g.items || []) { const h = hostOf(i.u); if (h) hosts.add(h); }
  const incDomain = {};
  const keyOf = i => norm(String(i.organisation || '').replace(/\(.*?\)/g, ''));
  const toGuess = [...new Map(incidents.filter(i => i.id && !incidentDomain(i)).map(i => [keyOf(i), i.organisation])).entries()];
  const guessed = {};
  for (let k = 0; k < toGuess.length; k += 8) {
    await Promise.all(toGuess.slice(k, k + 8).map(async ([key, org]) => { guessed[key] = await guessDomain(org); }));
  }
  for (const i of incidents) {
    if (!i.id) continue;
    const d = incidentDomain(i) || guessed[keyOf(i)] || '';
    if (d) { incDomain[i.id] = d; hosts.add(d); }
  }

  await mkdir(OUT_DIR, { recursive: true });
  let prev = {};
  try { prev = JSON.parse(await readFile(new URL('data/logos.json', ROOT), 'utf8')).byHost || {}; } catch { /* first run */ }
  const have = new Set(await readdir(OUT_DIR));
  const file = {};
  const list = [...hosts].sort();
  let ok = 0;
  // a few sites at a time, so no one site is asked twice at once
  for (let i = 0; i < list.length; i += 6) {
    await Promise.all(list.slice(i, i + 6).map(async d => {
      const got = await iconFor(d);
      if (!got) {
        // a site that is down today keeps the icon it gave last time
        if (prev[d] && have.has(prev[d].slice(6))) file[d] = prev[d];
        return;
      }
      const name = `${d.replace(/[^a-z0-9.-]/g, '')}.${got.ext}`;
      await writeFile(new URL(name, OUT_DIR), got.buf);
      file[d] = 'logos/' + name; ok++;
    }));
  }
  // Simple Icons (CC0, simpleicons.org) for brands whose own site gave nothing.
  // Only an exact name match counts, so a different company with a similar
  // name never borrows another's mark.
  const siByName = await simpleIcons();
  const siFor = name => {
    const n = String(name || '').replace(/\(.*?\)/g, ' ').split(/ [\u2013-] /)[0];
    return siByName.get(norm(n)) || siByName.get(norm(n.replace(/\baustralia\b/i, ''))) || null;
  };
  const siFile = async icon => {
    const fill = /^f{6}$/i.test(icon.hex) ? '000000' : icon.hex;
    const name = `si-${icon.slug.replace(/[^a-z0-9-]/g, '')}.svg`;
    await writeFile(new URL(name, OUT_DIR), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><title>${icon.title.replace(/[<&>"]/g, '')}</title><path fill="#${fill}" d="${icon.path.replace(/[^0-9a-zA-Z.,\s-]/g, '')}"/></svg>\n`);
    return 'logos/' + name;
  };
  const siUsed = {};
  for (const i of incidents) {
    if (!i.id || (incDomain[i.id] && file[incDomain[i.id]])) continue;
    const icon = siFor(i.organisation);
    if (icon) siUsed['inc:' + i.id] = await siFile(icon);
  }
  for (const g of svc.groups || []) for (const it of g.items || []) {
    const h = hostOf(it.u);
    if (!h || file[h]) continue;
    const icon = siFor(it.n);
    if (icon) file[h] = await siFile(icon);
  }

  // remove icons nobody uses any more
  const keep = new Set([...Object.values(file), ...Object.values(siUsed)]);
  for (const f of await readdir(OUT_DIR)) if (!keep.has('logos/' + f)) await unlink(new URL(f, OUT_DIR));

  const byHost = {}, byIncident = {};
  for (const h of hosts) if (file[h]) byHost[h] = file[h];
  for (const [id, d] of Object.entries(incDomain)) if (file[d]) byIncident[id] = file[d];
  for (const [k, f] of Object.entries(siUsed)) byIncident[k.slice(4)] = f;
  await writeFile(new URL('data/logos.json', ROOT), JSON.stringify({ updated: new Date().toISOString(), byHost, byIncident }, null, 0) + '\n');
  console.log(`logos: ${ok}/${list.length} sites gave an icon; ${REFUSED.size} refused the collector (${[...REFUSED].sort().join(', ')}); ${Object.keys(siUsed).length} incidents from Simple Icons; ${Object.keys(byIncident).length} incidents, ${Object.keys(byHost).length} hosts`);
}
main().catch(e => { console.error(e); process.exit(1); });
