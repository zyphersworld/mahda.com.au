// Finds map points for Local Resources that have a town but no geocoded
// address, by matching their names against OpenStreetMap points this repo
// already ships. No network calls. Run from the repository root:
//   node community/scripts/match-resource-points.mjs          (writes the file)
//   node community/scripts/match-resource-points.mjs --dry    (prints matches only)
//
// Writes community/data/resource-matches.json. It is kept apart from
// resource-geo.json because geocode-resources.mjs rewrites that file's
// "places" from scratch. The page reads both; a geocoded address wins.
//
// A resource only gets a point when exactly one OpenStreetMap point fits, by
// one of three rules, tried in order:
//   name    same name as an OSM place in the same council area
//   amenity same name as an OSM amenity point within 25 km of its town
//   kind    same kind of place (library, health, community house, hall,
//           council office, police, men's shed) within 6 km of its town, and
//           the same name once the town name and filler words such as
//           "Public", "District" or "Customer Service" are set aside
// Nothing is placed at a town centre. Resources with no match keep their
// town and the page offers to show the town instead.
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = join(ROOT, 'community/data');
const OUT = join(DATA, 'resource-matches.json');
const { STATES, SERVICE_FILES, norm, haversine, xyToLatLng, inAu } = await import(pathToFileURL(join(ROOT, 'community/js/config.js')));

const AMENITY_RADIUS = 25000;
const KIND_RADIUS = 6000;
const AMENITY_KIND = { library: 'library', hospital: 'health', centre: 'house', police: 'police' };
const OSM_KIND = {
  Library: 'library', 'Neighbourhood house': 'house', 'Community centre': 'house', 'Community hall': 'hall',
  'Council office': 'council', 'Police station': 'police', "Men's shed": 'shed',
};
const KIND_WORDS = {
  library: ['library'], health: ['hospital', 'health', 'healthcare'], house: ['neighbourhood', 'house', 'hub'],
  // norm() drops the word "council", so council offices match on "civic".
  hall: ['hall'], council: ['civic'], police: ['police'], shed: ['shed'],
};
const FILLER = new Set(['inc', 'incorporated', 'and', 'of', 'the', 'public', 'regional', 'district', 'town', 'central',
  'shire', 'customer', 'service', 'services', 'centre', 'center', 'community', 'branch', 'ltd', 'limited', 'city', 'municipal']);

const geoKey = (st, lga, name, town) => `${st}|${norm(lga)}|${norm(name)}|${norm(town)}`;
const round5 = (n) => Math.round(n * 1e5) / 1e5;

async function loadJSON(path, fallback = null) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}

export function kindOf(name) {
  const words = norm(name).split(' ');
  for (const [kind, list] of Object.entries(KIND_WORDS)) if (list.some((w) => words.includes(w))) return kind;
  return null;
}

/** Name words that tell two places apart, once the town and filler are gone. */
export function coreWords(name, town) {
  const townWords = new Set(norm(town).split(' '));
  return norm(name).split(' ').filter((w) => w && !FILLER.has(w) && !townWords.has(w));
}

export function sameCore(a, b, town) {
  const x = coreWords(a, town);
  const y = coreWords(b, town);
  if (!x.length && !y.length) {
    // "Bright Library" and "Bright Public Library": both reduce to the kind
    // word, so the OSM name must still carry the town (or nothing else).
    const townWords = new Set(norm(town).split(' '));
    const words = norm(b).split(' ').filter((w) => !FILLER.has(w));
    return words.every((w) => townWords.has(w) || Object.values(KIND_WORDS).flat().includes(w));
  }
  const X = new Set(x);
  const Y = new Set(y);
  return x.every((w) => Y.has(w)) && y.every((w) => X.has(w));
}

function single(points) {
  const by = new Map(points.map((p) => [p.lat.toFixed(4) + ',' + p.lng.toFixed(4), p]));
  return by.size === 1 ? [...by.values()][0] : null;
}

async function main() {
  const dry = process.argv.includes('--dry');
  const catalog = await loadJSON(join(DATA, 'catalog.json'));
  const geo = await loadJSON(join(DATA, 'resource-geo.json'), { osm: {}, places: {} });
  const towns = ((await loadJSON(join(DATA, 'towns.json'), { towns: [] })).towns || []).filter((t) => t.a != null);
  const townIn = (st, lga, name) => towns.find((t) => t.s === st && t.l === lga && norm(t.n) === norm(name))
    || towns.filter((t) => t.s === st && norm(t.n) === norm(name)).sort((a, b) => (b.p || 0) - (a.p || 0))[0] || null;

  const amenities = new Map();
  const kinds = [];
  const index = await loadJSON(join(DATA, 'amenities/index.json'), { tiles: [] });
  for (const key of index.tiles || []) {
    const tile = await loadJSON(join(DATA, 'amenities', key + '.json'), {});
    for (const [layer, rows] of Object.entries(tile)) {
      for (const r of rows) {
        if (!r[3]) continue;
        const p = { lat: r[0], lng: r[1], osm: r[2], n: r[3] };
        const k = norm(r[3]);
        if (!amenities.has(k)) amenities.set(k, []);
        amenities.get(k).push(p);
        if (AMENITY_KIND[layer]) kinds.push({ ...p, kind: AMENITY_KIND[layer] });
      }
    }
  }

  const fulls = {};
  for (const st of STATES) {
    if (st === 'ACT') continue;
    fulls[st] = await loadJSON(join(ROOT, `cyber/data/towns/${st}.json`), { councils: {} });
    for (const bucket of Object.values(fulls[st].councils || {})) {
      for (const p of bucket.places || []) {
        if (!OSM_KIND[p.t]) continue;
        const pt = osmPoint(geo, p);
        if (pt) kinds.push({ ...pt, osm: p.osm || '', n: p.n, kind: OSM_KIND[p.t] });
      }
    }
  }

  const matches = {};
  const counts = { name: 0, amenity: 0, kind: 0, none: 0 };
  const seen = new Set();
  const consider = (st, lga, e, bucket) => {
    const town = e.town || '';
    if (!town || !e.n) return;
    const key = geoKey(st, lga, e.n, town);
    if (seen.has(key)) return;
    seen.add(key);
    if (geo.places[key] || geo.places[geoKey(st, '', e.n, town)]) return;
    let hit = null;
    let rule = '';
    const sameName = (bucket?.places || []).filter((p) => norm(p.n) === norm(e.n)).map((p) => ({ ...osmPoint(geo, p), osm: p.osm || '', n: p.n })).filter((p) => p.lat != null);
    hit = single(sameName);
    if (hit) rule = 'name';
    const tp = townIn(st, lga, town);
    if (!hit && tp) {
      hit = single((amenities.get(norm(e.n)) || []).filter((p) => haversine(tp.a, tp.g, p.lat, p.lng) < AMENITY_RADIUS));
      if (hit) rule = 'amenity';
    }
    const kind = kindOf(e.n);
    if (!hit && tp && kind) {
      hit = single(kinds.filter((p) => p.kind === kind && haversine(tp.a, tp.g, p.lat, p.lng) < KIND_RADIUS && sameCore(e.n, p.n, town)));
      if (hit) rule = 'kind';
    }
    if (!hit) { counts.none += 1; return; }
    counts[rule] += 1;
    matches[key] = { lat: round5(hit.lat), lng: round5(hit.lng), src: 'osm-' + rule, osm: hit.osm || '', as: hit.n };
    if (dry) console.log(rule.padEnd(7), st, lga, '|', e.n, '=>', hit.n);
  };

  for (const st of STATES) {
    const listed = await loadJSON(join(ROOT, `cyber/data/listings/${st}.json`), { councils: {} });
    const services = SERVICE_FILES[st] ? await loadJSON(join(ROOT, 'community', SERVICE_FILES[st]), { entries: [] }) : null;
    for (const row of (catalog.states[st] && catalog.states[st].lgas) || []) {
      const bucket = fulls[st]?.councils?.[row.n];
      if (row.checked) {
        const pack = await loadJSON(join(ROOT, `cyber/data/community/${st}/${row.checked}.json`), { entries: [] });
        for (const e of pack.entries || []) consider(st, e.lga || row.n, e, bucket);
      }
      for (const e of listed.councils?.[row.n]?.entries || []) consider(st, row.n, e, bucket);
      for (const e of services?.entries || []) if (e.lga === row.n) consider(st, row.n, e, bucket);
    }
  }

  console.log(JSON.stringify(counts));
  if (dry) return;
  const out = {
    note: 'Map points for Local Resources found by matching names against OpenStreetMap points already in this repo (OpenStreetMap contributors, ODbL). Built by community/scripts/match-resource-points.mjs. src says which rule matched; as is the OpenStreetMap name. Nothing is placed at a town centre.',
    summary: counts,
    places: Object.fromEntries(Object.entries(matches).sort(([a], [b]) => a.localeCompare(b))),
  };
  await writeFile(OUT, JSON.stringify(out, null, 0) + '\n');
}

function osmPoint(geo, p) {
  const hit = p.osm && geo.osm && geo.osm[p.osm];
  if (hit && Number.isFinite(hit[0])) return { lat: hit[0], lng: hit[1] };
  if (p.x == null || p.y == null) return null;
  const q = xyToLatLng(p.x, p.y);
  return inAu(q.lat, q.lng) ? q : null;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
