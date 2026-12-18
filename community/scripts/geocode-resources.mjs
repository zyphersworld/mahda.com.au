// Geocode hand-checked community resources that have a street address.
// Nominatim, at most one request per second, results cached on disk.
// The browser never calls Nominatim. Run from the repository root:
//   node community/scripts/geocode-resources.mjs
//
// Writes community/data/geocode-cache.json (every query, including misses)
// and merges hits into community/data/resource-geo.json under "places".
// An entry with no street number is not geocoded and gets no pin.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = join(ROOT, 'community/data');
const CACHE_PATH = join(DATA, 'geocode-cache.json');
const GEO_PATH = join(DATA, 'resource-geo.json');
const UA = 'mahda-community-map/1.0 (https://mahda.com.au/community/; resource geocoder)';
const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'NT', 'ACT'];
const STATE_NAMES = {
  NSW: 'New South Wales', VIC: 'Victoria', QLD: 'Queensland', SA: 'South Australia',
  WA: 'Western Australia', TAS: 'Tasmania', NT: 'Northern Territory', ACT: 'Australian Capital Territory',
};
const STREET = 'Street|St|Road|Rd|Avenue|Ave|Drive|Dr|Parade|Pde|Lane|Ln|Court|Ct|Place|Pl|Crescent|Cres|Highway|Hwy|Boulevard|Blvd|Terrace|Tce|Way|Close|Cl|Circuit|Cct|Esplanade|Grove|Trail|Track|Rise|Walk|Quay|Square|Mall|Promenade|Crescent';
const STREET_RE = new RegExp(
  String.raw`\b(\d{1,4}[a-z]?(?:\s*(?:-|–|—|to)\s*\d{1,4}[a-z]?)?)\s+([A-Za-z0-9'’]+(?:\s+[A-Za-z0-9'’]+){0,4})\s+(${STREET})\b(?:\s+(North|South|East|West|Upper|Lower))?`,
  'gi',
);
const SUBURB_RE = new RegExp(
  String.raw`\b(?:${STREET})\b(?:\s+(?:North|South|East|West|Upper|Lower))?\s+([A-Za-z][A-Za-z'’.\- ]{1,40}?),?\s+(NSW|VIC|QLD|SA|WA|TAS|NT|ACT)\s+(\d{4})\b`,
  'i',
);

const norm = (s) => String(s || '').toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/\([^)]*\)/g, ' ')
  .replace(/[/–—-]/g, ' ')
  .replace(/\b(shire|council|city|municipality|municipal|borough|regional|lga|the|of)\b/g, ' ')
  .replace(/\bcbd\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const geoKey = (st, lga, name, town) => `${st}|${norm(lga)}|${norm(name)}|${norm(town)}`;

function cleanStreet(raw) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/\bSt\b/i, 'Street')
    .replace(/\bRd\b/i, 'Road')
    .replace(/\bAve\b/i, 'Avenue')
    .replace(/\bDr\b/i, 'Drive')
    .replace(/\bPde\b/i, 'Parade')
    .replace(/\bLn\b/i, 'Lane')
    .replace(/\bCt\b/i, 'Court')
    .replace(/\bPl\b/i, 'Place')
    .replace(/\bCres\b/i, 'Crescent')
    .replace(/\bHwy\b/i, 'Highway')
    .replace(/\bBlvd\b/i, 'Boulevard')
    .replace(/\bTce\b/i, 'Terrace')
    .replace(/\bCct\b/i, 'Circuit')
    .trim();
}

function extractAddress(what) {
  const text = String(what || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const matches = [...text.matchAll(STREET_RE)];
  if (!matches.length) return null;
  // Prefer the last numbered street. "Shop 64 / 10 Orchard Ave" and
  // "Unit 5, 14 Palmerston Circuit" both put the real street last.
  const m = matches[matches.length - 1];
  const number = m[1].split(/\s*(?:-|–|—|to)\s*/)[0];
  const street = cleanStreet(`${number} ${m[2]} ${m[3]}${m[4] ? ' ' + m[4] : ''}`);
  const sub = text.match(SUBURB_RE);
  return {
    street,
    suburb: sub ? sub[1].replace(/\s+/g, ' ').trim() : '',
    postcode: sub ? sub[3] : '',
  };
}

function townLooksLikeStreet(town) {
  return new RegExp(String.raw`\b(?:${STREET})\b`, 'i').test(town || '');
}

async function loadJSON(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch { return fallback; }
}

function indexTowns(towns) {
  const byLga = new Map();
  const byState = new Map();
  for (const t of towns) {
    if (t.a == null || t.g == null) continue;
    const k = t.s + '|' + norm(t.l) + '|' + norm(t.n);
    const prev = byLga.get(k);
    if (!prev || (t.p || 0) > (prev.p || 0)) byLga.set(k, t);
    const nk = t.s + '|' + norm(t.n);
    if (!byState.has(nk)) byState.set(nk, []);
    byState.get(nk).push(t);
  }
  return { byLga, byState };
}

function locateTown(index, st, lga, name) {
  const n = norm(name);
  if (!n) return null;
  if (lga) return index.byLga.get(st + '|' + norm(lga) + '|' + n) || null;
  const list = index.byState.get(st + '|' + n) || [];
  if (!list.length) return null;
  return list.slice().sort((a, b) => (b.p || 0) - (a.p || 0) || a.l.localeCompare(b.l))[0];
}

function haversine(aLat, aLng, bLat, bLng) {
  const R = 6371000;
  const p = Math.PI / 180;
  const dLat = (bLat - aLat) * p;
  const dLng = (bLng - aLng) * p;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * p) * Math.cos(bLat * p) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function nominatim(q) {
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&countrycodes=au&q=' + encodeURIComponent(q);
  let wait = 5000;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.status === 429 || res.status === 503) {
      await sleep(wait);
      wait *= 2;
      continue;
    }
    if (!res.ok) throw new Error('Nominatim ' + res.status + ' for ' + q);
    return res.json();
  }
  throw new Error('Nominatim rate limit for ' + q);
}

function stateMatches(addr, st) {
  const code = String(addr['ISO3166-2-lvl4'] || addr['ISO3166-2-lvl3'] || addr['ISO3166-2-lvl6'] || '');
  if (code) return code.endsWith('-' + st);
  const name = String(addr.state || addr.territory || '').toLowerCase();
  if (!name) return true;
  return name === STATE_NAMES[st].toLowerCase();
}

function acceptHit(hit, st, townPoint) {
  if (!hit) return { ok: false, why: 'empty' };
  const lat = Number(hit.lat);
  const lng = Number(hit.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { ok: false, why: 'coords' };
  const addr = hit.address || {};
  if (!stateMatches(addr, st)) return { ok: false, why: 'state' };
  const rank = Number(hit.place_rank) || 0;
  const hasNumber = !!addr.house_number;
  const preciseClass = /^(amenity|building|shop|office|healthcare|tourism|leisure|craft|emergency|man_made)$/.test(hit.category || '');
  if (!(hasNumber || preciseClass || rank >= 27)) return { ok: false, why: 'coarse' };
  if (townPoint) {
    const d = haversine(lat, lng, townPoint.a, townPoint.g);
    if (d > 40000) return { ok: false, why: 'far' };
  }
  return { ok: true, lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, rank, osm: (hit.osm_type ? hit.osm_type[0] : '') + (hit.osm_id || '') };
}

async function collectEntries() {
  const catalog = await loadJSON(join(DATA, 'catalog.json'), null);
  const townFile = await loadJSON(join(DATA, 'towns.json'), { towns: [] });
  const index = indexTowns(townFile.towns || []);
  const jobs = [];
  const seen = new Set();
  const push = (st, lga, e) => {
    const addr = extractAddress(e.what);
    if (!addr) return;
    const townName = e.town || '';
    const located = locateTown(index, st, lga, townName);
    const resolvedLga = lga || (located && located.l) || '';
    const suburb = addr.suburb || (townLooksLikeStreet(townName) ? '' : townName);
    const city = suburb || (located && located.n) || '';
    if (!city) return;
    const q = [addr.street, city, addr.postcode, STATE_NAMES[st], 'Australia'].filter(Boolean).join(', ');
    const key = geoKey(st, resolvedLga, e.n, townName);
    if (seen.has(key)) return;
    seen.add(key);
    jobs.push({
      key, q, st, lga: resolvedLga, n: e.n, town: townName,
      townPoint: located ? { a: located.a, g: located.g } : null,
    });
  };

  for (const st of ['VIC', 'SA']) {
    const lgas = (catalog.states[st] && catalog.states[st].lgas) || [];
    for (const row of lgas) {
      if (!row.checked) continue;
      const file = join(ROOT, 'cyber/data/community', st, row.checked + '.json');
      const pack = await loadJSON(file, { entries: [] });
      for (const e of pack.entries || []) push(st, row.n, e);
    }
  }
  for (const [st, file] of [['WA', 'services-wa.json'], ['TAS', 'services-tas.json'], ['NT', 'services-nt.json'], ['ACT', 'act-contacts.json']]) {
    const pack = await loadJSON(join(DATA, file), { entries: [] });
    for (const e of pack.entries || []) push(st, e.lga || '', e);
  }
  return jobs;
}

async function main() {
  const prev = await loadJSON(GEO_PATH, {});
  // Preserve independently researched exact locations on routine address refreshes.
  const curated = Object.fromEntries(Object.entries(prev.places || {}).filter(([, point]) =>
    ['gnaf', 'declared-public-hospitals', 'official-location'].includes(point.src)));
  const jobs = (await collectEntries()).filter((job) => !curated[job.key]);
  if (process.argv.includes('--dry')) {
    console.log('queries', jobs.length);
    for (const job of jobs.slice(0, 12)) console.log(job.st, job.lga, '|', job.n, '|', job.q);
    const by = {};
    for (const job of jobs) by[job.st] = (by[job.st] || 0) + 1;
    console.log(by);
    return;
  }
  const cache = await loadJSON(CACHE_PATH, { source: 'Nominatim, OpenStreetMap contributors, ODbL', queries: {} });
  cache.queries ||= {};
  let fetched = 0;
  let hits = 0;
  let misses = 0;
  console.log('address queries', jobs.length, 'cached', Object.keys(cache.queries).length);
  for (const job of jobs) {
    const cached = cache.queries[job.q];
    if (cached && (cached.status === 'ok' || cached.status === 'miss' || cached.status === 'reject')) {
      if (cached.status === 'ok') hits += 1;
      else misses += 1;
      continue;
    }
    await sleep(1100);
    let rows;
    try {
      rows = await nominatim(job.q);
    } catch (err) {
      console.error(err.message);
      await sleep(4000);
      continue;
    }
    fetched += 1;
    const verdict = acceptHit(rows && rows[0], job.st, job.townPoint);
    if (verdict.ok) {
      hits += 1;
      cache.queries[job.q] = {
        status: 'ok', lat: verdict.lat, lng: verdict.lng, osm: verdict.osm, rank: verdict.rank,
        name: (rows[0] && rows[0].name) || '',
      };
    } else {
      misses += 1;
      cache.queries[job.q] = { status: rows && rows[0] ? 'reject' : 'miss', why: verdict.why || 'none' };
    }
    if (fetched % 20 === 0) {
      cache.updated = new Date().toISOString();
      await writeFile(CACHE_PATH, JSON.stringify(cache));
      console.log('fetched', fetched, 'hits', hits, 'misses', misses);
    }
  }
  cache.updated = new Date().toISOString();
  await mkdir(DATA, { recursive: true });
  await writeFile(CACHE_PATH, JSON.stringify(cache));

  const places = { ...curated };
  let placed = 0;
  for (const job of jobs) {
    const row = cache.queries[job.q];
    if (!row || row.status !== 'ok') continue;
    places[job.key] = { lat: row.lat, lng: row.lng, src: 'nominatim', q: job.q };
    if (!job.lga) places[geoKey(job.st, '', job.n, job.town)] = places[job.key];
    placed += 1;
  }
  const out = {
    updated: new Date().toISOString(),
    note: 'Resource pin coordinates. places: street address geocoded with Nominatim (cached, 1 request/second). osm: OpenStreetMap node coordinate or way/relation bounding-box centre, the same point Overpass out center returns. Nothing is placed on a town-centre ring.' + (Object.keys(curated).length ? ' Additional source-backed coordinates are preserved; see community/data/README.md for attribution.' : ''),
    summary: {
      ...(prev.summary || {}),
      addressQueries: jobs.length,
      geocoded: placed,
      geocodeMiss: jobs.length - placed,
      verifiedAdditionalLocations: Object.keys(curated).length,
    },
    osm: prev.osm || {},
    places,
  };
  await writeFile(GEO_PATH, JSON.stringify(out));
  console.log(JSON.stringify({ queries: jobs.length, fetched, geocoded: placed, miss: jobs.length - placed }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
