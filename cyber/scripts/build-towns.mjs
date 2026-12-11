// Builds cyber/data/towns/<STATE>.json: the towns and cities inside each
// council, and local community contacts (libraries, community centres and
// neighbourhood houses, men's sheds, police stations, halls, support services)
// with the phone numbers and websites recorded for them.
// Sources: OpenStreetMap contributors (ODbL) through the Overpass API, and
// Wikidata (CC0) for town populations and Wikipedia articles. Nothing is
// made up: an entry only appears if it exists in those sources.
// Needs cyber/data/lga/<STATE>.json (build-lga-shapes.mjs) to place each point
// in its council. Run by .github/workflows/cyber-councils.yml. Zero dependencies.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const DIR = new URL('../data/', import.meta.url);
const OUT = new URL('towns/', DIR);
const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'NT'];
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const UA = { 'user-agent': 'cyber-watch-dashboard/1.0 (community dashboard; github.com/zyphersworld/mahda.com.au)' };

const K = Math.cos(26 * Math.PI / 180) * 20;
const px = lon => +((lon - 112.5) * K).toFixed(3);
const py = lat => +((-9.5 - lat) * 20).toFixed(3);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// what each kind of place is called on the page
function kindOf(t) {
  const n = (t.name || '').toLowerCase();
  if (/neighbou?rhood (house|centre)|community house|learning centre/.test(n)) return 'Neighbourhood house';
  if (/men.?s shed/.test(n)) return "Men's shed";
  if (/\b(rotary|lions club|apex club|cwa|country women|probus|view club|zonta|soroptimist|quota)/.test(n)) return 'Service club';
  if (t.club && !/^(social|community|charity|senior|youth|scout|guide)/.test(t.club)) return null;
  if (t.club) return 'Community club';
  if (t.amenity === 'library') return 'Library';
  if (t.amenity === 'police') return 'Police station';
  if (t.amenity === 'community_centre' || t.amenity === 'social_centre') return 'Community centre';
  if (t.amenity === 'townhall') return t['townhall:type'] === 'city' || /council|civic/.test(n) ? 'Council office' : 'Community hall';
  if (t.amenity === 'social_facility') {
    const f = t.social_facility || '';
    if (/food_bank|soup_kitchen/.test(f)) return 'Food relief';
    if (/outreach|shelter|community/.test(f)) return 'Support service';
    return null;
  }
  return null;
}

function query(st) {
  return `[out:json][timeout:300];
area["ISO3166-2"="AU-${st}"]->.a;
(
  node["place"~"^(city|town|village|suburb)$"]["name"](area.a);
  nwr["amenity"~"^(library|community_centre|social_centre|police|townhall|social_facility)$"]["name"](area.a);
  nwr["club"]["name"](area.a);
);
out center tags;`;
}

async function overpass(st) {
  const body = 'data=' + encodeURIComponent(query(st));
  for (let round = 0; round < 2; round++) for (const ep of ENDPOINTS) {
    try {
      const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 330000);
      console.log(st, 'asking', ep);
      const r = await fetch(ep, { method: 'POST', headers: { ...UA, 'content-type': 'application/x-www-form-urlencoded' }, body, signal: ac.signal }).finally(() => clearTimeout(timer));
      if (r.ok) { const j = await r.json(); if (j.elements) { console.log(st, j.elements.length, 'map items'); return j.elements; } }
      console.warn(st, ep, 'HTTP', r.status);
    } catch (e) { console.warn(st, ep, e.message); }
    await sleep(8000);
  }
  throw new Error('Overpass failed for ' + st);
}

async function wikidata(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 250) {
    const vals = ids.slice(i, i + 250).map(q => 'wd:' + q).join(' ');
    const q = `SELECT ?i ?pop ?art WHERE { VALUES ?i { ${vals} } OPTIONAL { ?i wdt:P1082 ?pop } OPTIONAL { ?art schema:about ?i ; schema:isPartOf <https://en.wikipedia.org/> } }`;
    for (let t = 0; t < 3; t++) {
      try {
        const r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { headers: { ...UA, accept: 'application/sparql-results+json' } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        for (const b of j.results.bindings) {
          const id = b.i.value.split('/').pop(), o = out[id] || (out[id] = {});
          if (b.pop) o.pop = Math.max(o.pop || 0, Math.round(+b.pop.value));
          if (b.art) o.wp = b.art.value;
        }
        break;
      } catch (e) { console.warn('wikidata', e.message); await sleep(5000 * (t + 1)); }
    }
    await sleep(1000);
  }
  return out;
}

// council outlines -> rings for point-in-polygon tests
function rings(d) {
  return (d.match(/M[^MZ]+/g) || []).map(p => { const n = p.slice(1).split(/[L ]/).map(Number); const r = []; for (let i = 0; i + 1 < n.length; i += 2) r.push([n[i], n[i + 1]]); return r; });
}
function inside(x, y, rs) {
  let c = false;
  for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const https = u => { u = (u || '').trim().split(/[;\s]/)[0]; return /^https?:\/\/[^\s]+\.[a-z]{2,}/i.test(u) ? u : /^www\.[^\s]+\.[a-z]{2,}/i.test(u) ? 'https://' + u : null; };
// an organisation's own social page, from the tags mappers record for it
const social = (t) => {
  const out = {};
  const fb = (t['contact:facebook'] || t.facebook || '').trim(), ig = (t['contact:instagram'] || t.instagram || '').trim();
  if (fb) out.fb = /^https:\/\/(www\.|m\.)?facebook\.com\//i.test(fb) ? fb.split(/\s|;/)[0] : /^[\w.\-]{3,80}$/.test(fb) ? 'https://www.facebook.com/' + fb : null;
  if (ig) out.ig = /^https:\/\/(www\.)?instagram\.com\//i.test(ig) ? ig.split(/\s|;/)[0] : /^@?[\w.]{2,40}$/.test(ig) ? 'https://www.instagram.com/' + ig.replace(/^@/, '') : null;
  for (const k of Object.keys(out)) if (!out[k]) delete out[k];
  return out;
};
const email = e => { e = (e || '').split(';')[0].trim(); return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e) ? e : null; };
const phone = p => { p = (p || '').split(';')[0].trim(); return /^[+()\d\s-]{6,20}$/.test(p) ? p : null; };

await mkdir(OUT, { recursive: true });
const report = [];
for (const st of STATES) {
  let shapes;
  try { shapes = JSON.parse(await readFile(new URL(`lga/${st}.json`, DIR), 'utf8')).lgas; } catch { console.warn(st, 'no outlines, skipped'); continue; }
  const polys = Object.entries(shapes).map(([n, s]) => ({ n, b: s.b, r: rings(s.d) }));
  const councilOf = (x, y) => {
    for (const p of polys) if (x >= p.b[0] && x <= p.b[2] && y >= p.b[1] && y <= p.b[3] && inside(x, y, p.r)) return p.n;
    // just outside a simplified edge: take the nearest council within ~1 km
    let best = null, bd = 0.2;
    for (const p of polys) for (const r of p.r) for (const [a, b] of r) { const d = Math.hypot(a - x, b - y); if (d < bd) { bd = d; best = p.n; } }
    return best;
  };

  let els;
  try { els = await overpass(st); } catch (e) { console.warn(e.message); report.push(`${st}: Overpass failed, kept the old file`); continue; }
  const towns = [], places = [], seen = new Set();
  for (const e of els) {
    const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null || !t.name) continue;
    const x = px(lon), y = py(lat), id = e.type[0] + e.id;
    if (t.place) {
      towns.push({ n: t.name, k: t.place, x, y, id, wd: /^Q\d+$/.test(t.wikidata || '') ? t.wikidata : null, opop: /^\d+$/.test(t.population || '') ? +t.population : null, web: https(t.website || t['contact:website']) });
      continue;
    }
    const kind = kindOf(t); if (!kind) continue;
    const key = kind + '|' + t.name.toLowerCase() + '|' + Math.round(x * 20) + '|' + Math.round(y * 20);
    if (seen.has(key)) continue; seen.add(key);
    const addr = [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:suburb'] || t['addr:city']].filter(Boolean).join(', ');
    places.push({ n: t.name, t: kind, x, y, id, ph: phone(t.phone || t['contact:phone']), em: email(t.email || t['contact:email']), ...social(t), web: https(t.website || t['contact:website'] || t.url), addr: addr || null });
  }

  const wd = await wikidata([...new Set(towns.map(t => t.wd).filter(Boolean))]);
  const councils = {};
  const C = n => councils[n] || (councils[n] = { towns: [], places: [] });
  for (const t of towns) {
    const c = councilOf(t.x, t.y); if (!c) continue;
    const w = (t.wd && wd[t.wd]) || {};
    const o = { n: t.n, k: t.k, x: t.x, y: t.y, osm: t.id };
    const pop = w.pop || t.opop; if (pop) { o.pop = pop; o.popSrc = w.pop ? 'Wikidata' : 'OpenStreetMap'; }
    if (w.wp) o.wp = w.wp;
    if (t.web) o.web = t.web;
    if (t.wd) o.wd = t.wd;
    C(c).towns.push(o);
  }
  // suburbs only where a council has hardly any towns (the cities' councils)
  for (const c of Object.values(councils)) { const real = c.towns.filter(t => t.k !== 'suburb').length; if (real >= 3) c.towns = c.towns.filter(t => t.k !== 'suburb'); }
  for (const c of Object.values(councils)) c.towns.sort((a, b) => ({ city: 0, town: 1, village: 2, suburb: 3 }[a.k] - { city: 0, town: 1, village: 2, suburb: 3 }[b.k]) || (b.pop || 0) - (a.pop || 0) || a.n.localeCompare(b.n));
  for (const p of places) {
    const c = councilOf(p.x, p.y); if (!c) continue;
    // nearest town in the same council, within about 4 km
    let best = null, bd = 0.75;
    for (const t of C(c).towns) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < bd) { bd = d; best = t.n; } }
    const o = { n: p.n, t: p.t, x: p.x, y: p.y, osm: p.id };
    if (best) o.town = best;
    for (const k of ['ph', 'em', 'web', 'fb', 'ig', 'addr']) if (p[k]) o[k] = p[k];
    C(c).places.push(o);
  }
  const names = Object.keys(shapes);
  const cov = {
    councils: names.length,
    withTowns: names.filter(n => councils[n]?.towns.length).length,
    withContacts: names.filter(n => councils[n]?.places.length).length,
    withPhoneOrWeb: names.filter(n => councils[n]?.places.some(p => p.ph || p.web || p.fb || p.em)).length,
    towns: towns.length, contacts: places.length
  };
  const json = JSON.stringify({ source: 'OpenStreetMap contributors (ODbL) and Wikidata (CC0)', updated: new Date().toISOString(), coverage: cov, councils });
  await writeFile(new URL(`${st}.json`, OUT), json);
  const line = `${st}: ${cov.towns} towns and suburbs, ${cov.contacts} contacts; councils with towns ${cov.withTowns}/${cov.councils}, with contacts ${cov.withContacts}/${cov.councils}, with a phone or website ${cov.withPhoneOrWeb}/${cov.councils}; ${(json.length / 1024).toFixed(0)} KB`;
  console.log(line); report.push(line);
  await sleep(5000);
}
console.log('\n' + report.join('\n'));
