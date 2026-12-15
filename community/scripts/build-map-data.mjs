// Builds community/data from the Cyber Watch place files already in this repo.
// It does not fetch the network and it does not invent contacts.
//   node community/scripts/build-map-data.mjs
// Sources (read-only):
//   cyber/data/lga/<STATE>.json     ABS ASGS LGA outlines, SVG in the site projection
//   cyber/data/map.json             state outlines in the same projection (ACT only)
//   cyber/data/towns/<STATE>.json   OSM/Wikidata towns, x/y in the same projection
//   cyber/data/lgas.json            council and ACT district names
//   cyber/data/community/**         hand-checked lists (filenames recorded, not copied)
//   cyber/data/listings/<STATE>.json
//   cyber/data/councils.json, directories.json, postcodes.json  (stats only)
//   community/data/council-phones.json, council-websites.json  (phones and the 8 missing sites; not written back to cyber/data)
//   community/data/services-wa.json, services-tas.json, services-nt.json, act-contacts.json  (hand-checked lists)
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url);
const OUT = new URL('../data/', import.meta.url);
const GEO = new URL('geo/', OUT);
const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'NT', 'ACT'];

// Inverse of cyber/scripts/build-lga-shapes.mjs (same constants as map.json).
const K = Math.cos((26 * Math.PI) / 180) * 20;
const toLL = (x, y) => [round(x / K + 112.5, 5), round(-9.5 - y / 20, 5)];
const round = (n, d) => {
  const p = 10 ** d;
  return Math.round(n * p) / p;
};

function parseLgaPath(d) {
  const parts = String(d).match(/M[^MZ]+/gi) || [];
  return parts.map((part) => {
    const nums = part.slice(1).trim().split(/[L\s]+/i).map(Number).filter((n) => Number.isFinite(n));
    const ring = [];
    for (let i = 0; i + 1 < nums.length; i += 2) ring.push([nums[i], nums[i + 1]]);
    return ring;
  }).filter((r) => r.length >= 4);
}

function parseMapPath(d) {
  const ring = [];
  for (const token of String(d).trim().split(/\s+/)) {
    const t = token.replace(/[MZ]/gi, '');
    if (!t) continue;
    const [x, y] = t.split(',').map(Number);
    if (Number.isFinite(x) && Number.isFinite(y)) ring.push([x, y]);
  }
  return ring.length >= 4 ? [ring] : [];
}

function dedupe(ring) {
  const out = [];
  for (const p of ring) {
    const prev = out[out.length - 1];
    if (prev && prev[0] === p[0] && prev[1] === p[1]) continue;
    out.push(p);
  }
  if (out.length > 2) {
    const a = out[0];
    const b = out[out.length - 1];
    if (a[0] === b[0] && a[1] === b[1]) out.pop();
  }
  return out;
}

function simplify(pts, tol) {
  if (pts.length < 5) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const dx = bx - ax;
    const dy = by - ay;
    const L = dx * dx + dy * dy;
    let best = -1;
    let bi = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i];
      let dist;
      if (!L) dist = (x - ax) ** 2 + (y - ay) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L));
        dist = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
      }
      if (dist > best) {
        best = dist;
        bi = i;
      }
    }
    if (best > t2) {
      keep[bi] = 1;
      stack.push([a, bi], [bi, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

function ringBox(ring) {
  let w = Infinity; let s = Infinity; let e = -Infinity; let n = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < w) w = lng;
    if (lat < s) s = lat;
    if (lng > e) e = lng;
    if (lat > n) n = lat;
  }
  return [w, s, e, n];
}

function span(box) {
  return Math.max(box[2] - box[0], box[3] - box[1]);
}

function shoelace(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return a / 2;
}

function pointInRing(lng, lat, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function pointInPoly(lng, lat, outer, holes) {
  if (!pointInRing(lng, lat, outer)) return false;
  for (const h of holes) if (pointInRing(lng, lat, h)) return false;
  return true;
}

function interiorPoint(polys) {
  let best = null;
  let bestArea = -1;
  for (const p of polys) {
    const area = Math.abs(shoelace(p.outer));
    if (area > bestArea) {
      bestArea = area;
      best = p;
    }
  }
  if (!best) return null;
  const box = ringBox(best.outer);
  const samples = [];
  const cols = 18;
  const rows = 18;
  for (let r = 1; r < rows; r++) {
    for (let c = 1; c < cols; c++) {
      const lng = box[0] + ((box[2] - box[0]) * c) / cols;
      const lat = box[1] + ((box[3] - box[1]) * r) / rows;
      if (pointInPoly(lng, lat, best.outer, best.holes)) samples.push([lng, lat]);
    }
  }
  if (!samples.length) {
    const lng = (box[0] + box[2]) / 2;
    const lat = (box[1] + box[3]) / 2;
    return [round(lng, 5), round(lat, 5)];
  }
  // Prefer a point near the box centre that is still inside.
  const cx = (box[0] + box[2]) / 2;
  const cy = (box[1] + box[3]) / 2;
  samples.sort((a, b) => (a[0] - cx) ** 2 + (a[1] - cy) ** 2 - ((b[0] - cx) ** 2 + (b[1] - cy) ** 2));
  return [round(samples[0][0], 5), round(samples[0][1], 5)];
}

function closeRing(ring) {
  if (!ring.length) return ring;
  const a = ring[0];
  const b = ring[ring.length - 1];
  if (a[0] !== b[0] || a[1] !== b[1]) ring.push([a[0], a[1]]);
  return ring;
}

function toPolygons(xyRings) {
  const rings = [];
  for (const xy of xyRings) {
    const ll = dedupe(xy.map(([x, y]) => toLL(x, y)));
    if (ll.length < 4) continue;
    const box = ringBox(ll);
    const size = span(box);
    const tol = size < 0.08 ? 0.0006 : size < 0.4 ? 0.0015 : 0.003;
    const simple = dedupe(simplify(ll, tol));
    if (simple.length < 4) continue;
    rings.push({ ring: simple, box, area: Math.abs(shoelace(simple)) });
  }
  rings.sort((a, b) => b.area - a.area);
  const outers = [];
  const holes = [];
  for (const r of rings) {
    const mid = r.ring[0];
    const parent = outers.find((o) => pointInRing(mid[0], mid[1], o.ring) && span(o.box) >= span(r.box));
    if (parent) holes.push({ ...r, parent });
    else outers.push(r);
  }
  return outers.map((o) => ({
    outer: o.ring,
    holes: holes.filter((h) => h.parent === o).map((h) => h.ring),
  })).filter((p) => p.outer.length >= 4);
}

function geometryOf(polys) {
  const coords = polys.map((p) => [closeRing(p.outer.slice()), ...p.holes.map((h) => closeRing(h.slice()))]);
  if (!coords.length) return null;
  if (coords.length === 1) return { type: 'Polygon', coordinates: coords[0] };
  return { type: 'MultiPolygon', coordinates: coords };
}

function featureBBox(polys) {
  let w = Infinity; let s = Infinity; let e = -Infinity; let n = -Infinity;
  for (const p of polys) {
    for (const ring of [p.outer, ...p.holes]) {
      for (const [lng, lat] of ring) {
        if (lng < w) w = lng;
        if (lat < s) s = lat;
        if (lng > e) e = lng;
        if (lat > n) n = lat;
      }
    }
  }
  return [round(w, 4), round(s, 4), round(e, 4), round(n, 4)];
}

function unionBox(boxes) {
  let w = Infinity; let s = Infinity; let e = -Infinity; let n = -Infinity;
  for (const b of boxes) {
    if (!b) continue;
    if (b[0] < w) w = b[0];
    if (b[1] < s) s = b[1];
    if (b[2] > e) e = b[2];
    if (b[3] > n) n = b[3];
  }
  if (!Number.isFinite(w)) return null;
  return [round(w, 4), round(s, 4), round(e, 4), round(n, 4)];
}

async function readJSON(rel) {
  return JSON.parse(await readFile(new URL(rel, ROOT), 'utf8'));
}

function fileSlug(name) {
  // Matches the odd on-disk slug for names containing "&":
  // each non-alphanumeric character becomes its own hyphen.
  return name.toLowerCase().split('').map((ch) => (/[a-z0-9]/.test(ch) ? ch : '-')).join('').replace(/^-+|-+$/g, '');
}

const lgas = await readJSON('cyber/data/lgas.json');
const mapJson = await readJSON('cyber/data/map.json');
const councils = await readJSON('cyber/data/councils.json');
const directories = await readJSON('cyber/data/directories.json');
const postcodes = await readJSON('cyber/data/postcodes.json');
const extraPhones = await readJSON('community/data/council-phones.json');
const extraWebs = await readJSON('community/data/council-websites.json');
const serviceByState = {
  WA: await readJSON('community/data/services-wa.json'),
  TAS: await readJSON('community/data/services-tas.json'),
  NT: await readJSON('community/data/services-nt.json'),
};
const actContacts = await readJSON('community/data/act-contacts.json');

function extraPhone(st, name) {
  const fromList = extraPhones.councils?.[st]?.[name]?.ph;
  if (typeof fromList === 'string' && fromList) return fromList;
  const fromWeb = extraWebs.councils?.[st]?.[name]?.ph;
  if (typeof fromWeb === 'string' && fromWeb) return fromWeb;
  return '';
}
function extraSite(st, name) {
  const u = extraWebs.councils?.[st]?.[name]?.u;
  return typeof u === 'string' ? u : '';
}

const communityFiles = {};
for (const st of ['VIC', 'SA']) {
  const dir = new URL(`cyber/data/community/${st}/`, ROOT);
  const names = await readdir(dir);
  communityFiles[st] = new Set(names.filter((n) => n.endsWith('.json')));
}

const listingCouncils = {};
for (const st of STATES) {
  try {
    const j = await readJSON(`cyber/data/listings/${st}.json`);
    listingCouncils[st] = new Set(Object.keys(j.councils || {}));
  } catch {
    listingCouncils[st] = new Set();
  }
}

await mkdir(GEO, { recursive: true });

const catalog = {
  generated: new Date().toISOString(),
  projection: 'Inverse of the projection in cyber/scripts/build-lga-shapes.mjs (K = cos(26°) × 20, origin lon 112.5, lat -9.5).',
  states: {},
};
const coverage = {
  lgasWithBoundary: 0,
  lgasListed: 0,
  districtsWithoutBoundary: 0,
  towns: 0,
  townsByKind: {},
  osmPlaces: 0,
  osmPlacesWithPhone: 0,
  osmPlacesWithWeb: 0,
  osmPlacesWithEmail: 0,
  councilsWithWebsite: 0,
  councilsWithPhone: 0,
  councilsWithDirectory: 0,
  councilsWithCheckedList: 0,
  councilsWithListings: 0,
  lgasWithAnyLocalContact: 0,
  postcodes: Object.keys(postcodes.postcodes || {}).length,
  byState: {},
};
const townsOut = [];
const warnings = [];

for (const st of STATES) {
  const listed = lgas[st] || [];
  const byState = {
    listed: listed.length,
    boundaries: 0,
    towns: 0,
    osmPlaces: 0,
    websites: 0,
    phones: 0,
    directories: 0,
    checked: 0,
    listings: 0,
    withLocalContact: 0,
  };
  const features = [];
  const lgaRows = [];
  const seen = new Set();

  if (st !== 'ACT') {
    const shapes = (await readJSON(`cyber/data/lga/${st}.json`)).lgas || {};
    for (const [name, shape] of Object.entries(shapes)) {
      const polys = toPolygons(parseLgaPath(shape.d || ''));
      const geometry = geometryOf(polys);
      if (!geometry) {
        warnings.push(`${st} ${name}: outline did not convert`);
        continue;
      }
      const bbox = featureBBox(polys);
      const [lng, lat] = interiorPoint(polys);
      if (lat < -45 || lat > -9 || lng < 110 || lng > 160) {
        throw new Error(`bad interior ${st} ${name} ${lng},${lat}`);
      }
      features.push({
        type: 'Feature',
        properties: { n: name, st },
        bbox,
        geometry,
      });
      const checked = communityFiles[st]?.has(`${fileSlug(name)}.json`) ? fileSlug(name) : null;
      lgaRows.push({ n: name, lat, lng, bbox, ...(checked ? { checked } : {}) });
      seen.add(name);
      byState.boundaries += 1;
    }
    const missing = listed.filter((n) => !seen.has(n));
    for (const name of missing) {
      lgaRows.push({ n: name, boundary: false });
      warnings.push(`${st} ${name}: listed in lgas.json with no outline`);
    }
  } else {
    const polys = toPolygons(parseMapPath(mapJson.ACT?.d || ''));
    const geometry = geometryOf(polys);
    if (!geometry) throw new Error('ACT outline missing');
    const bbox = featureBBox(polys);
    const [lng, lat] = interiorPoint(polys);
    features.push({
      type: 'Feature',
      properties: { n: 'Australian Capital Territory', st: 'ACT', territory: true },
      bbox,
      geometry,
    });
    lgaRows.push({ n: 'Australian Capital Territory', lat, lng, bbox, territory: true });
    byState.boundaries = 1;
  }

  lgaRows.sort((a, b) => a.n.localeCompare(b.n));
  const stateBox = unionBox(lgaRows.map((r) => r.bbox).filter(Boolean));
  const entry = { bbox: stateBox, lgas: lgaRows };
  if (st === 'ACT') entry.districts = listed.slice();
  catalog.states[st] = entry;

  const fc = {
    type: 'FeatureCollection',
    source: st === 'ACT'
      ? 'Territory outline derived from cyber/data/map.json (same ABS-based projection as the state map). ACT has no LGA polygons in cyber/data/lga/ACT.json.'
      : 'Derived from cyber/data/lga/' + st + '.json. Original: ABS ASGS Edition 3 (2025) Local Government Areas, CC BY 4.0. Simplified with Douglas-Peucker in geographic coordinates.',
    features,
  };
  await writeFile(join(new URL(GEO).pathname, `${st}.geojson`), JSON.stringify(fc));

  if (st !== 'ACT') {
    let towns;
    try {
      towns = await readJSON(`cyber/data/towns/${st}.json`);
    } catch {
      towns = null;
      warnings.push(`${st}: no towns file`);
    }
    const councilNames = new Set(lgaRows.map((r) => r.n));
    for (const [lga, bucket] of Object.entries(towns?.councils || {})) {
      if (!councilNames.has(lga)) warnings.push(`${st} towns key not in outlines: ${lga}`);
      for (const t of bucket.towns || []) {
        const [lng, lat] = toLL(t.x, t.y);
        if (lat < -45 || lat > -9 || lng < 110 || lng > 160) {
          warnings.push(`${st} ${lga} ${t.n}: town coordinate outside Australia`);
          continue;
        }
        const row = { n: t.n, s: st, l: lga, g: lng, a: lat, k: t.k || 'town' };
        if (t.pop) row.p = t.pop;
        townsOut.push(row);
        byState.towns += 1;
        coverage.townsByKind[row.k] = (coverage.townsByKind[row.k] || 0) + 1;
      }
      for (const p of bucket.places || []) {
        byState.osmPlaces += 1;
        if (p.ph) coverage.osmPlacesWithPhone += 1;
        if (p.web) coverage.osmPlacesWithWeb += 1;
        if (p.em) coverage.osmPlacesWithEmail += 1;
      }
    }
  }

  const cset = councils.councils?.[st] || {};
  const dset = directories.directories?.[st] || {};
  for (const row of lgaRows) {
    if (row.territory) continue;
    const web = cset[row.n]?.u || extraSite(st, row.n);
    const ph = cset[row.n]?.ph || extraPhone(st, row.n);
    const dir = dset[row.n]?.u;
    const listedEntries = listingCouncils[st]?.has(row.n);
    const svc = serviceByState[st];
    const hasLocalService = !!(svc && (svc.entries || []).some((e) => e.lga === row.n));
    const hasStatewideService = !!(svc && (svc.entries || []).some((e) => !e.lga && !e.town));
    if (web) byState.websites += 1;
    if (ph) byState.phones += 1;
    if (dir) byState.directories += 1;
    if (row.checked || hasLocalService || hasStatewideService) byState.checked += 1;
    if (listedEntries) byState.listings += 1;
    const local = !!(dir || row.checked || listedEntries);
    // OSM contact presence is counted per place above; flag the LGA if any place exists.
    row._hasDir = !!dir;
  }
  // second pass for OSM-backed councils
  if (st !== 'ACT') {
    let towns;
    try { towns = await readJSON(`cyber/data/towns/${st}.json`); } catch { towns = null; }
    for (const row of lgaRows) {
      const places = towns?.councils?.[row.n]?.places || [];
      const hasOsm = places.some((p) => p.ph || p.web || p.em || p.fb || p.addr);
      const svc = serviceByState[st];
      const hasService = !!(svc && (svc.entries || []).some((e) => e.lga === row.n || (!e.lga && !e.town)));
      if (hasOsm || row.checked || hasService || listingCouncils[st]?.has(row.n) || directories.directories?.[st]?.[row.n]) {
        byState.withLocalContact += 1;
      }
      delete row._hasDir;
    }
  }

  coverage.byState[st] = byState;
  coverage.lgasWithBoundary += byState.boundaries;
  coverage.lgasListed += listed.length;
  coverage.towns += byState.towns;
  coverage.osmPlaces += byState.osmPlaces;
  coverage.councilsWithWebsite += byState.websites;
  coverage.councilsWithPhone += byState.phones;
  coverage.councilsWithDirectory += byState.directories;
  coverage.councilsWithCheckedList += byState.checked;
  coverage.councilsWithListings += byState.listings;
  coverage.lgasWithAnyLocalContact += byState.withLocalContact;
  if (st === 'ACT') {
    coverage.districtsWithoutBoundary = listed.length;
    if ((actContacts.entries || []).length) {
      byState.checked = 1;
      byState.withLocalContact = 1;
      coverage.councilsWithCheckedList += 1;
      coverage.lgasWithAnyLocalContact += 1;
    }
  }

  const kb = Buffer.byteLength(JSON.stringify(fc)) / 1024;
  console.log(`${st}: ${features.length} polygons, ${byState.towns} towns, ${byState.osmPlaces} osm places, geo ${kb.toFixed(0)} KB`);
}

townsOut.sort((a, b) => a.s.localeCompare(b.s) || a.l.localeCompare(b.l) || a.n.localeCompare(b.n));
catalog.coverage = coverage;

await writeFile(new URL('catalog.json', OUT), JSON.stringify(catalog));
await writeFile(new URL('towns.json', OUT), JSON.stringify({
  source: 'Coordinates converted from cyber/data/towns/*.json (OpenStreetMap contributors, ODbL, and Wikidata, CC0). Contacts stay in those files and are not copied here.',
  updated: new Date().toISOString(),
  towns: townsOut,
}));

const catKB = (Buffer.byteLength(JSON.stringify(catalog)) / 1024).toFixed(0);
const townKB = (Buffer.byteLength(JSON.stringify({ towns: townsOut })) / 1024).toFixed(0);
console.log(`catalog ${catKB} KB, towns index ${townKB} KB, warnings ${warnings.length}`);
if (warnings.length) console.log(warnings.slice(0, 40).join('\n'));

// Spot-check a known town.
const gisborne = townsOut.find((t) => t.n === 'Gisborne' && t.l === 'Macedon Ranges');
if (!gisborne) throw new Error('Gisborne missing');
if (Math.abs(gisborne.a + 37.49) > 0.2 || Math.abs(gisborne.g - 144.59) > 0.2) {
  throw new Error(`Gisborne landed in the wrong place: ${gisborne.g},${gisborne.a}`);
}
console.log(`Gisborne check ${gisborne.g}, ${gisborne.a}`);
console.log(JSON.stringify(coverage, null, 2));
