// Refresh OpenStreetMap amenity layers for the community map.
// Public toilets, defibrillators, drinking water, fuel, EV charging, dump
// points, pharmacies, hospitals and urgent care, police, fire, ambulance,
// SES, evacuation centres, libraries, community centres, post offices,
// playgrounds, BBQs and picnic shelters, and free public Wi-Fi.
//
//   node community/scripts/refresh-amenities.mjs
//       Fetch from Overpass (out center), one state at a time.
//   node community/scripts/refresh-amenities.mjs --from-pbf australia.osm.pbf
//       Same result from a Geofabrik .osm.pbf when Overpass is unavailable.
//       Way and relation positions are the centre of the bounding box,
//       which is the point Overpass `out center` returns.
//
// Writes community/data/amenities/index.json and z/x/y.json tiles (zoom 8).
// Also fills resource-geo.json "osm" with centres for community place ids.
// Nominatim results already stored under "places" are left in place.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = join(ROOT, 'community/data');
const OUT = join(DATA, 'amenities');
const GEO_PATH = join(DATA, 'resource-geo.json');
const UA = 'mahda-community-map/1.0 (https://mahda.com.au/community/; amenity refresh)';
const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'NT', 'ACT'];
const TILE_Z = 8;
const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const FILTERS = [
  'amenity=toilets', 'amenity=drinking_water', 'amenity=fountain', 'amenity=fuel',
  'amenity=charging_station', 'amenity=sanitary_dump_station', 'sanitary_dump_station=yes',
  'amenity=pharmacy', 'amenity=hospital', 'healthcare=hospital', 'healthcare=urgent_care', 'urgent_care=yes',
  'amenity=police', 'amenity=fire_station', 'amenity=ambulance_station', 'emergency=ambulance_station',
  'emergency=defibrillator', 'emergency=ses_station', 'amenity=ses_station',
  'fire_station:type=ses', 'rescue_station:type=ses', 'amenity=rescue_station',
  'emergency=evacuation_centre', 'emergency=disaster_help_point', 'evacuation_centre=yes',
  'emergency=assembly_point',
  'amenity=library', 'amenity=community_centre', 'amenity=community_hall', 'amenity=post_office',
  'leisure=playground', 'amenity=bbq', 'tourism=picnic_site', 'shelter_type=picnic_shelter', 'shelter_type=picnic',
  'internet_access=wlan', 'parking=disabled',
];

const round = (n) => Math.round(n * 1e5) / 1e5;
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const yn = (v) => v === 'yes' ? 'y' : v === 'no' ? 'n' : v === 'limited' ? 'l' : '';

function accessBlocked(tags, { customers = false } = {}) {
  const a = String(tags.access || '').toLowerCase();
  if (a === 'private' || a === 'no' || a === 'permit') return true;
  if (customers && (a === 'customers' || a === 'destination')) return true;
  return false;
}

function fuelDetail(tags) {
  const map = {
    octane_91: '91', octane_95: '95', octane_98: '98', unleaded: 'ulp', diesel: 'diesel',
    lpg: 'lpg', e10: 'e10', e85: 'e85', biodiesel: 'bio', adblue: 'adblue', octane_100: '100',
    lng: 'lng', cng: 'cng', ethanol: 'ethanol', hydrogen: 'h2',
  };
  const out = [];
  for (const [k, v] of Object.entries(tags)) {
    if (!k.startsWith('fuel:') || (v !== 'yes' && v !== 'true')) continue;
    const name = map[k.slice(5)];
    if (name && !out.includes(name)) out.push(name);
  }
  return out.join(',');
}

function socketDetail(tags) {
  const map = {
    type2: 't2', type2_combo: 'ccs', type2_cable: 't2c', chademo: 'chademo', tesla: 'tesla',
    nacs: 'nacs', schuko: 'schuko', cee_blue: 'cee', cee_red: 'cee3',
  };
  const bits = [];
  const cap = tags.capacity;
  if (/^\d+$/.test(cap || '')) bits.push('cap:' + cap);
  for (const [k, v] of Object.entries(tags)) {
    const m = k.match(/^socket:([a-z0-9_]+)$/);
    if (!m || v === 'no' || v === '0') continue;
    const short = map[m[1]] || (m[1].length <= 6 ? m[1] : '');
    if (!short) continue;
    if (/^\d+$/.test(v)) bits.push(short + ':' + v);
    else if (v === 'yes') bits.push(short);
  }
  return bits.join(',').slice(0, 80);
}

function layersFor(tags) {
  const out = [];
  const amenity = tags.amenity || '';
  const emergency = tags.emergency || '';
  if (amenity === 'toilets' && !accessBlocked(tags, { customers: true })) out.push('toilets');
  if (!accessBlocked(tags) && (amenity === 'drinking_water' || (amenity === 'fountain' && tags.drinking_water === 'yes'))) out.push('water');
  if (emergency === 'defibrillator' && !accessBlocked(tags)) out.push('defib');
  if (amenity === 'fuel' && !accessBlocked(tags)) out.push('fuel');
  if (amenity === 'charging_station' && !accessBlocked(tags)) out.push('ev');
  if ((amenity === 'sanitary_dump_station' || tags.sanitary_dump_station === 'yes') && !accessBlocked(tags)) out.push('dump');
  if (amenity === 'pharmacy') out.push('pharmacy');
  if (amenity === 'hospital' || tags.healthcare === 'hospital' || tags.healthcare === 'urgent_care' || tags.urgent_care === 'yes') out.push('hospital');
  if (amenity === 'police') out.push('police');
  const ses = emergency === 'ses_station' || amenity === 'ses_station'
    || tags['fire_station:type'] === 'ses' || tags['rescue_station:type'] === 'ses'
    || (amenity === 'rescue_station' && /\bSES\b|State Emergency/i.test(`${tags.name || ''} ${tags.operator || ''}`));
  if (ses) out.push('ses');
  if (amenity === 'fire_station' && !ses) out.push('fire');
  if (amenity === 'ambulance_station' || emergency === 'ambulance_station') out.push('ambulance');
  if (emergency === 'evacuation_centre' || tags.evacuation_centre === 'yes' || emergency === 'disaster_help_point') out.push('evac');
  if (emergency === 'assembly_point') out.push('assembly');
  if (amenity === 'library') out.push('library');
  if (amenity === 'community_centre' || amenity === 'community_hall') out.push('centre');
  if (amenity === 'post_office') out.push('post');
  if (tags.leisure === 'playground' && !accessBlocked(tags)) out.push('playground');
  if (amenity === 'bbq' || tags.tourism === 'picnic_site' || tags.shelter_type === 'picnic_shelter' || tags.shelter_type === 'picnic') out.push('picnic');
  if (tags.internet_access === 'wlan' && (tags['internet_access:fee'] === 'no' || tags.fee === 'no') && !accessBlocked(tags)) out.push('wifi');
  if (tags.parking === 'disabled' && amenity === 'parking' && !accessBlocked(tags)) out.push('parking');
  return out;
}

function detailFor(layer, tags) {
  if (layer === 'fuel') return fuelDetail(tags);
  if (layer === 'ev') return socketDetail(tags);
  return '';
}

function rowFor(layer, lat, lng, osmId, tags) {
  const name = clip(tags.name || tags.brand || '', 80);
  const op = clip(tags.operator || tags.brand || '', 48);
  const hours = clip(tags.opening_hours || '', 60);
  const wc = yn(tags.wheelchair);
  const fee = yn(tags.fee);
  const detail = detailFor(layer, tags);
  return [round(lat), round(lng), osmId, name, op === name ? '' : op, hours, wc, fee, detail];
}

function tileKey(lat, lng) {
  const n = 2 ** TILE_Z;
  const x = Math.min(n - 1, Math.max(0, Math.floor((lng + 180) / 360 * n)));
  const rad = lat * Math.PI / 180;
  const y = Math.min(n - 1, Math.max(0, Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n)));
  return `${TILE_Z}/${x}/${y}`;
}

function bboxCenter(coords) {
  let minLat = Infinity; let maxLat = -Infinity; let minLng = Infinity; let maxLng = -Infinity; let n = 0;
  const walk = (c) => {
    if (!c) return;
    if (typeof c[0] === 'number') {
      const lng = c[0]; const lat = c[1];
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      n += 1;
      return;
    }
    for (const x of c) walk(x);
  };
  walk(coords);
  if (!n) return null;
  return [(minLat + maxLat) / 2, (minLng + maxLng) / 2];
}

function pointInRing(lng, lat, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]; const yi = ring[i][1];
    const xj = ring[j][0]; const yj = ring[j][1];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function pointInGeom(lng, lat, geometry) {
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  for (const poly of polys) {
    if (!poly || !poly.length) continue;
    if (!pointInRing(lng, lat, poly[0])) continue;
    let hole = false;
    for (let h = 1; h < poly.length; h++) if (pointInRing(lng, lat, poly[h])) { hole = true; break; }
    if (!hole) return true;
  }
  return false;
}

async function loadStateIndex() {
  const catalog = JSON.parse(await readFile(join(DATA, 'catalog.json'), 'utf8'));
  const shapes = {};
  const centroids = [];
  for (const st of STATES) {
    const fc = JSON.parse(await readFile(join(DATA, 'geo', st + '.geojson'), 'utf8'));
    shapes[st] = [];
    for (const f of fc.features || []) {
      const b = f.bbox || f.properties && null;
      shapes[st].push(f.geometry);
    }
    const b = catalog.states[st].bbox;
    for (const row of catalog.states[st].lgas || []) {
      if (row.lat != null) centroids.push({ st, lat: row.lat, lng: row.lng });
    }
    shapes[st].bbox = b;
  }
  return { shapes, centroids, catalog };
}

function stateOf(lat, lng, index) {
  const hits = [];
  for (const st of STATES) {
    const b = index.shapes[st].bbox;
    if (lng >= b[0] - 0.15 && lng <= b[2] + 0.15 && lat >= b[1] - 0.15 && lat <= b[3] + 0.15) hits.push(st);
  }
  if (!hits.length) return '';
  if (hits.length === 1 && hits[0] !== 'NSW') return hits[0];
  const order = ['ACT', ...hits.filter((s) => s !== 'ACT')];
  for (const st of order) {
    if (!hits.includes(st) && st !== 'ACT') continue;
    if (st === 'ACT' && !hits.includes('ACT') && !hits.includes('NSW')) continue;
    for (const geom of index.shapes[st]) if (pointInGeom(lng, lat, geom)) return st;
  }
  let best = ''; let bestD = Infinity;
  for (const c of index.centroids) {
    const d = (c.lat - lat) ** 2 + (c.lng - lng) ** 2;
    if (d < bestD) { bestD = d; best = c.st; }
  }
  return best;
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(cmd + ' exited ' + code))));
  });
}

async function overpass(query) {
  let last = '';
  for (const mirror of MIRRORS) {
    try {
      const res = await fetch(mirror, {
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: 'data=' + encodeURIComponent(query),
      });
      const text = await res.text();
      if (!res.ok || text.startsWith('<') || text.startsWith('#')) {
        last = mirror + ' ' + res.status + ' ' + text.slice(0, 180);
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }
      const json = JSON.parse(text);
      if (!json.elements) { last = mirror + ' no elements'; continue; }
      return json.elements;
    } catch (err) {
      last = mirror + ' ' + err.message;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  throw new Error('Overpass failed: ' + last);
}

function queriesForBox(s, w, n, e) {
  const box = `(${s},${w},${n},${e})`;
  const groups = [
    ['amenity=toilets', 'amenity=drinking_water', 'amenity=fountain', 'emergency=defibrillator'],
    ['amenity=fuel', 'amenity=charging_station', 'amenity=sanitary_dump_station', 'sanitary_dump_station=yes', 'parking=disabled'],
    ['amenity=pharmacy', 'amenity=hospital', 'healthcare=hospital', 'healthcare=urgent_care', 'urgent_care=yes', 'amenity=police', 'amenity=fire_station', 'amenity=ambulance_station', 'emergency=ambulance_station', 'emergency=ses_station', 'amenity=ses_station', 'fire_station:type=ses', 'rescue_station:type=ses', 'amenity=rescue_station', 'emergency=evacuation_centre', 'emergency=disaster_help_point', 'evacuation_centre=yes', 'emergency=assembly_point'],
    ['amenity=library', 'amenity=community_centre', 'amenity=community_hall', 'amenity=post_office', 'leisure=playground', 'amenity=bbq', 'tourism=picnic_site', 'shelter_type=picnic_shelter', 'shelter_type=picnic', 'internet_access=wlan'],
  ];
  return groups.map((tags) => {
    const body = tags.flatMap((tag) => {
      const [k, v] = tag.split('=');
      return ['node', 'way', 'relation'].map((t) => `${t}["${k}"="${v}"]${box};`);
    }).join('\n');
    return `[out:json][timeout:180];(\n${body}\n);\nout center;`;
  });
}

async function collectOverpass(index) {
  const features = [];
  const catalog = index.catalog;
  for (const st of STATES) {
    const b = catalog.states[st].bbox;
    const pad = 0.05;
    const boxes = [[b[1] - pad, b[0] - pad, b[3] + pad, b[2] + pad]];
    console.log('overpass', st);
    for (const box of boxes) {
      for (const q of queriesForBox(...box)) {
        const elements = await overpass(q);
        for (const el of elements) {
          const lat = el.lat ?? el.center?.lat;
          const lng = el.lon ?? el.center?.lon;
          if (lat == null || lng == null) continue;
          features.push({ lat, lng, id: el.type[0] + el.id, tags: el.tags || {} });
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }
  return features;
}

async function collectPbf(pbf) {
  const work = join(tmpdir(), 'mahda-amenities');
  await mkdir(work, { recursive: true });
  const expr = join(work, 'filters.txt');
  const lines = [];
  for (const f of FILTERS) for (const t of ['n', 'w', 'r']) lines.push(`${t}/${f}`);
  await writeFile(expr, lines.join('\n') + '\n');
  const filtered = join(work, 'filtered.osm.pbf');
  console.log('osmium tags-filter');
  await run('osmium', ['tags-filter', '-o', filtered, '-O', pbf, '-e', expr]);
  const seq = join(work, 'amenities.geojsonseq');
  console.log('osmium export amenities');
  await run('osmium', ['export', '-f', 'geojsonseq', '-a', 'type,id', '-o', seq, '-O', filtered]);

  const ids = [];
  for (const st of STATES) {
    if (st === 'ACT') continue;
    const data = JSON.parse(await readFile(join(ROOT, 'cyber/data/towns', st + '.json'), 'utf8'));
    for (const bucket of Object.values(data.councils || {})) {
      for (const p of bucket.places || []) if (p.osm) ids.push(p.osm);
    }
  }
  const idFile = join(work, 'place-ids.txt');
  await writeFile(idFile, ids.join('\n') + '\n');
  const placesPbf = join(work, 'places.osm.pbf');
  console.log('osmium getid', ids.length);
  await run('osmium', ['getid', '-r', '-i', idFile, '-o', placesPbf, '-O', pbf]);
  const placeSeq = join(work, 'places.geojsonseq');
  console.log('osmium export place centres');
  await run('osmium', ['export', '-f', 'geojsonseq', '-a', 'type,id', '-o', placeSeq, '-O', placesPbf]);
  return { seq, placeSeq };
}

async function readSeq(path, onFeature) {
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of rl) {
    const trimmed = line.trim().replace(/^\u001e/, '');
    if (!trimmed) continue;
    let feat;
    try { feat = JSON.parse(trimmed); } catch { continue; }
    const props = feat.properties || {};
    const id = (props.type && props.id) ? props.type[0] + props.id : (props['@type'] ? props['@type'][0] + props['@id'] : '');
    const tags = { ...props };
    delete tags.type; delete tags.id; delete tags['@type']; delete tags['@id'];
    let lat = null; let lng = null;
    if (feat.geometry && feat.geometry.type === 'Point') {
      lng = feat.geometry.coordinates[0];
      lat = feat.geometry.coordinates[1];
    } else if (feat.geometry) {
      const c = bboxCenter(feat.geometry.coordinates);
      if (c) { lat = c[0]; lng = c[1]; }
    }
    if (lat == null || !id) continue;
    await onFeature({ lat, lng, id, tags });
  }
}

async function main() {
  const pbfArg = process.argv.indexOf('--from-pbf');
  const pbf = pbfArg >= 0 ? process.argv[pbfArg + 1] : '';
  const index = await loadStateIndex();
  const tiles = new Map();
  const seen = new Set();
  const counts = {};
  const byState = {};
  for (const st of STATES) byState[st] = {};
  let kept = 0;
  let skipped = 0;

  const add = (lat, lng, id, tags) => {
    if (lat < -45 || lat > -9 || lng < 112 || lng > 155) { skipped += 1; return; }
    const layers = layersFor(tags);
    if (!layers.length) return;
    const st = stateOf(lat, lng, index);
    const key = tileKey(lat, lng);
    if (!tiles.has(key)) tiles.set(key, {});
    const bucket = tiles.get(key);
    for (const layer of layers) {
      const dedupe = layer + '|' + id;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      counts[layer] = (counts[layer] || 0) + 1;
      if (st) byState[st][layer] = (byState[st][layer] || 0) + 1;
      if (!bucket[layer]) bucket[layer] = [];
      bucket[layer].push(rowFor(layer, lat, lng, id, tags));
      kept += 1;
    }
  };

  let placeSeq = '';
  if (pbf) {
    if (!existsSync(pbf)) throw new Error('Missing pbf ' + pbf);
    const paths = await collectPbf(pbf);
    placeSeq = paths.placeSeq;
    console.log('reading amenity export');
    await readSeq(paths.seq, async (f) => add(f.lat, f.lng, f.id, f.tags));
  } else {
    const features = await collectOverpass(index);
    for (const f of features) add(f.lat, f.lng, f.id, f.tags);
  }

  const dropped = [];
  const dropLayer = (id, reason) => {
    dropped.push({ id, reason, count: counts[id] || 0 });
    for (const bucket of tiles.values()) delete bucket[id];
    delete counts[id];
    for (const st of STATES) delete byState[st][id];
  };
  if ((counts.wifi || 0) > 7000) dropLayer('wifi', 'More than 7000 free-Wi-Fi points, mostly venues rather than public hotspots, so the layer would crowd the map.');
  if ((counts.parking || 0) > 4000) dropLayer('parking', 'Too many accessible-parking areas to keep the map readable.');
  else if (!counts.parking) dropped.push({ id: 'parking', reason: 'Australia has almost no parking=disabled areas. Tagging every wheelchair=yes car park would crowd the map, so accessible parking is not a layer.', count: 0 });
  if ((counts.assembly || 0) > 1500) dropLayer('assembly', 'Assembly points are common and noisy. Evacuation centres stay.');
  else if (counts.assembly) {
    for (const bucket of tiles.values()) {
      if (!bucket.assembly) continue;
      bucket.evac = (bucket.evac || []).concat(bucket.assembly);
      delete bucket.assembly;
    }
    counts.evac = (counts.evac || 0) + counts.assembly;
    for (const st of STATES) {
      if (byState[st].assembly) byState[st].evac = (byState[st].evac || 0) + byState[st].assembly;
      delete byState[st].assembly;
    }
    delete counts.assembly;
  }
  if ((counts.ses || 0) < 8) dropLayer('ses', 'Fewer than 8 tagged SES stations nationally. Fire stations still cover the stations that are tagged as fire.');

  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  const tileNames = [];
  for (const [key, bucket] of tiles) {
    const slim = {};
    for (const [layer, rows] of Object.entries(bucket)) if (rows && rows.length && counts[layer]) slim[layer] = rows;
    if (!Object.keys(slim).length) continue;
    const file = join(OUT, key + '.json');
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(slim));
    tileNames.push(key);
  }
  tileNames.sort();
  const summary = {
    z: TILE_Z,
    updated: new Date().toISOString(),
    source: 'OpenStreetMap contributors, ODbL. Node positions are the node. Way and relation positions are the centre of the bounding box, the same point Overpass out center returns.',
    minZoom: 11,
    layers: Object.keys(counts).sort(),
    counts,
    byState,
    dropped,
    tiles: tileNames,
    records: kept,
    outsideAustralia: skipped,
  };
  summary.records = Object.values(counts).reduce((sum, n) => sum + n, 0);
  await writeFile(join(OUT, 'index.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ counts, dropped, tiles: tileNames.length, records: summary.records }, null, 2));

  if (placeSeq) {
    const osm = {};
    await readSeq(placeSeq, async (f) => {
      if (!osm[f.id]) osm[f.id] = [round(f.lat), round(f.lng)];
    });
    let prev = {};
    try { prev = JSON.parse(await readFile(GEO_PATH, 'utf8')); } catch { prev = {}; }
    prev.updated = new Date().toISOString();
    prev.note = prev.note || 'Resource pin coordinates. osm values are the OpenStreetMap node or the way/relation bounding-box centre.';
    prev.summary = { ...(prev.summary || {}), osmCentres: Object.keys(osm).length };
    prev.osm = osm;
    prev.places = prev.places || {};
    await writeFile(GEO_PATH, JSON.stringify(prev));
    console.log('osm centres', Object.keys(osm).length);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
