import {
  STATES, STATE_NAMES, KIND_LABEL, PIN_CATS, OSM_CAT, SERVICE_FILES,
  norm, safeUrl, xyToLatLng, inAu, haversine,
} from './config.js?v=dfbddbb236';
import { rankResources } from './rank.js?v=0dc7e9689b';

const jsonCache = new Map();
export function loadJSON(url) {
  if (jsonCache.has(url)) return jsonCache.get(url);
  const p = fetch(url).then((r) => {
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return r.json();
  });
  jsonCache.set(url, p);
  return p;
}

let base = null;
export function getBase() { return base; }

export async function loadBase() {
  if (base) return base;
  const [catalog, phones, websites, councils, directories, links, act] = await Promise.all([
    loadJSON('data/catalog.json'),
    loadJSON('data/council-phones.json'),
    loadJSON('data/council-websites.json'),
    // These cross-project feeds add detail; they are not required to open the map.
    loadJSON('../cyber/data/councils.json').catch(() => null),
    loadJSON('../cyber/data/directories.json').catch(() => null),
    loadJSON('data/state-links.json'),
    loadJSON('data/act-contacts.json'),
  ]);
  base = {
    catalog,
    links: links || { national: [], states: {} },
    act,
    councils: mergeCouncils(councils && councils.councils, phones, websites),
    directories: (directories && directories.directories) || {},
  };
  return base;
}

let townsP = null;
export function loadTowns() {
  if (!townsP) townsP = loadJSON('data/towns.json').then((f) => f.towns || []);
  return townsP;
}

let geoP = null;
export function loadResourceGeo() {
  if (!geoP) {
    geoP = Promise.all([
      loadJSON('data/resource-geo.json').catch(() => ({ osm: {}, places: {} })),
      // Name matches against OpenStreetMap points (match-resource-points.mjs).
      // A geocoded street address wins over a name match.
      loadJSON('data/resource-matches.json').catch(() => ({ places: {} })),
    ]).then(([geo, matches]) => ({ ...geo, places: { ...((matches && matches.places) || {}), ...(geo.places || {}) } }));
  }
  return geoP;
}

let amenityIndexP = null;
export function loadAmenityIndex() {
  if (!amenityIndexP) amenityIndexP = loadJSON('data/amenities/index.json').catch(() => ({ layers: [], tiles: [] }));
  return amenityIndexP;
}

const fullTowns = {};
export function loadFull(st) {
  if (st === 'ACT') return Promise.resolve(null);
  if (!fullTowns[st]) {
    fullTowns[st] = loadJSON(`../cyber/data/towns/${st}.json`).catch(() => ({ councils: {} }));
  }
  return fullTowns[st];
}

const communityCache = {};
function loadCommunity(st, file) {
  const key = st + '|' + file;
  if (!communityCache[key]) {
    communityCache[key] = loadJSON(`../cyber/data/community/${st}/${file}.json`).catch(() => ({ entries: [] }));
  }
  return communityCache[key];
}

const listingsCache = {};
function loadListings(st) {
  if (listingsCache[st]) return listingsCache[st];
  const n = base && base.catalog.coverage && base.catalog.coverage.byState[st] && base.catalog.coverage.byState[st].listings;
  listingsCache[st] = n ? loadJSON(`../cyber/data/listings/${st}.json`).catch(() => ({ councils: {} })) : Promise.resolve({ councils: {} });
  return listingsCache[st];
}

const servicesCache = {};
function loadServices(st) {
  if (!SERVICE_FILES[st]) return Promise.resolve(null);
  if (!servicesCache[st]) servicesCache[st] = loadJSON(SERVICE_FILES[st]).catch(() => ({ entries: [] }));
  return servicesCache[st];
}

let postcodesP = null;
function loadPostcodes() {
  if (!postcodesP) postcodesP = loadJSON('../cyber/data/postcodes.json').then((f) => f.postcodes || {}).catch(() => ({}));
  return postcodesP;
}

function mergeCouncilRecord(st, name, row, phone, web) {
  const out = { ...(row || {}) };
  if (web) {
    if (!out.u && web.u) out.u = web.u;
    if (web.body_type) out.body_type = web.body_type;
    if (web.src) out.u_src = web.src;
    if (web.ph) { out.ph = web.ph; out.ph_src = web.src || ''; }
  }
  if (phone && phone.ph) {
    out.ph = phone.ph;
    out.ph_src = phone.src || '';
    if (phone.note) out.ph_note = phone.note;
  }
  if (phone?.notel === true) out.ph_notel = true;
  return out;
}

function mergeCouncils(raw, phones, websites) {
  const out = {};
  for (const st of STATES) {
    const b = (raw && raw[st]) || {};
    const p = (phones && phones.councils && phones.councils[st]) || {};
    const w = (websites && websites.councils && websites.councils[st]) || {};
    out[st] = {};
    for (const name of new Set([...Object.keys(b), ...Object.keys(p), ...Object.keys(w)])) {
      out[st][name] = mergeCouncilRecord(st, name, b[name], p[name], w[name]);
    }
  }
  return out;
}

export function lgasOf(st) {
  return (base && base.catalog.states[st] && base.catalog.states[st].lgas) || [];
}
export function lgaRow(st, name) {
  return lgasOf(st).find((r) => r.n === name) || null;
}

export function geoKey(st, lga, name, town) {
  return `${st}|${norm(lga)}|${norm(name)}|${norm(town)}`;
}
export function lookupPlace(geo, st, lga, name, town) {
  const p = (geo && geo.places) || {};
  return p[geoKey(st, lga, name, town)] || p[geoKey(st, '', name, town)] || null;
}
export function coordsFromOsm(geo, id, x, y) {
  const hit = id && geo && geo.osm && geo.osm[id];
  if (hit && Number.isFinite(hit[0])) return { lat: hit[0], lng: hit[1], geo: 'osm' };
  if (x == null || y == null) return null;
  const p = xyToLatLng(x, y);
  return inAu(p.lat, p.lng) ? { ...p, geo: 'osm' } : null;
}

function hostOf(u) {
  try { return new URL(u).host.replace(/^www\./, ''); } catch { return ''; }
}

function entryFromChecked(e) {
  const alt = e.alt_listed || null;
  return {
    n: e.n, cat: e.cat || 'Contact', town: e.town || '', what: e.what || '',
    ph: e.ph || '', alt_ph: (alt && alt.ph) || '', u: safeUrl(e.u), src: safeUrl(e.src || e.u),
    lga: e.lga || '', kind: 'checked', districts: Array.isArray(e.districts) ? e.districts : [],
  };
}

export async function searchPlaces(raw) {
  const v = raw.trim();
  if (!v) return [];
  if (/^\d{1,4}$/.test(v)) {
    const pc = await loadPostcodes();
    const items = [];
    for (const k of Object.keys(pc).filter((key) => key.startsWith(v)).sort().slice(0, 12)) {
      for (const [st, name] of pc[k] || []) {
        items.push({ st, lga: name || (st === 'ACT' ? 'Australian Capital Territory' : ''), town: '', label: `${k} ${name || STATE_NAMES[st]}`, sub: st });
        if (items.length >= 8) return items;
      }
    }
    return items;
  }
  if (v.length < 2) return [];
  const n = v.toLowerCase();
  const rank = (name) => {
    const l = name.toLowerCase();
    if (l.startsWith(n)) return 0;
    if (l.split(/[\s-]+/).some((w) => w.startsWith(n))) return 1;
    if (l.includes(n)) return 2;
    return 9;
  };
  const items = [];
  let towns = [];
  try { towns = await loadTowns(); } catch { towns = []; }
  for (const t of towns) {
    const r = rank(t.n);
    if (r < 2) items.push({ r, pop: t.p || 0, st: t.s, lga: t.l, town: t.n, label: t.n, sub: `${KIND_LABEL[t.k] || 'Place'} in ${t.l} · ${t.s}`, kind: t.k });
  }
  if (base) {
    for (const st of STATES) {
      for (const row of lgasOf(st)) {
        const r = rank(row.n);
        if (r < 9) items.push({ r, pop: 0, st, lga: row.n, town: '', label: row.n, sub: `${row.territory ? 'Territory' : 'Shire'} · ${st}`, kind: 'lga' });
      }
    }
  }
  items.sort((a, b) => a.r - b.r || b.pop - a.pop || a.label.localeCompare(b.label));
  const out = [];
  const seen = new Set();
  for (const it of items) {
    const key = it.st + '|' + it.lga + '|' + it.town;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
    if (out.length >= 8) break;
  }
  return out;
}

/** The town a resource names, also when the field starts with a street
 *  ("Roberts Street Kalgoorlie"): the longest run of last words that is a
 *  town, in the same council area first, then anywhere in the state. */
export function townForResource(towns, st, lga, field) {
  const words = String(field || '').trim().split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const name = words.slice(i).join(' ');
    const t = findTown(towns, st, lga, name) || (i === 0 ? towns.find((x) => x.s === st && norm(x.n) === norm(name)) : null);
    if (t) return t;
  }
  return null;
}

export function findTown(towns, st, lga, name) {
  const n = norm(name);
  return towns.find((t) => t.s === st && t.l === lga && norm(t.n) === n) || null;
}

export async function loadPlace(sel) {
  await loadBase();
  const geo = await loadResourceGeo();
  const towns = await loadTowns().catch(() => []);
  const row = lgaRow(sel.st, sel.lga);
  const town = sel.town ? findTown(towns, sel.st, sel.lga, sel.town) : null;
  const checkedFile = row && row.checked;
  const [full, checked, listed, services] = await Promise.all([
    sel.st === 'ACT' ? null : loadFull(sel.st),
    checkedFile ? loadCommunity(sel.st, checkedFile) : null,
    loadListings(sel.st),
    loadServices(sel.st),
  ]);
  const council = (base.councils[sel.st] || {})[sel.lga] || null;
  const directory = (base.directories[sel.st] || {})[sel.lga] || null;
  const bucket = full && full.councils && full.councils[sel.lga];
  const tRec = bucket && sel.town ? (bucket.towns || []).find((t) => norm(t.n) === norm(sel.town)) : null;
  const names = new Set((bucket && bucket.places || []).map((p) => norm(sel.lga) + '|' + norm(p.n)));

  const org = /land-rights/i.test((council && council.body_type) || '') ? 'land'
    : /statutory authority/i.test((council && council.body_type) || '') ? 'authority' : 'council';
  const links = [];
  if (sel.st === 'ACT') {
    for (const r of ((base.links.states.ACT && base.links.states.ACT.local) || [])) links.push(r);
  } else if (council && safeUrl(council.u)) {
    const label = org === 'land' ? 'Land council' : org === 'authority' ? 'Managing authority' : `${sel.lga} council website`;
    links.push({ n: label, u: council.u, d: hostOf(council.u), src: council.u_src || '' });
  }
  if (council && council.ph && sel.st !== 'ACT') {
    const call = org === 'land' ? 'Call the land council' : org === 'authority' ? 'Call the managing authority' : 'Call the council';
    links.push(council.ph_notel
      ? { n: call, phText: council.ph, d: 'Check this number before you call.', src: council.ph_src || '' }
      : { n: call, tel: council.ph, d: 'Main switchboard.', src: council.ph_src || '' });
  }
  if (directory && safeUrl(directory.u)) links.push({ n: directory.t || `${sel.lga} community directory`, u: directory.u, d: 'The council’s own list of local groups.' });
  if (tRec && safeUrl(tRec.web)) links.push({ n: `${sel.town} website`, u: tRec.web, d: 'Recorded in OpenStreetMap.' });
  if (tRec && safeUrl(tRec.wp)) links.push({ n: `About ${sel.town} on Wikipedia`, u: tRec.wp, d: 'Linked from Wikidata.' });

  const rows = [];
  const push = (e, kind) => {
    const item = kind === 'checked' ? entryFromChecked(e) : {
      n: e.n, cat: e.type || e.grp || 'Community group', town: e.town || '', what: '',
      ph: e.ph || '', u: safeUrl(e.web), src: safeUrl(e.u), kind: 'listing',
    };
    if (sel.town && item.town && norm(item.town) !== norm(sel.town)) return;
    if (sel.town && !item.town && kind !== 'checked') return;
    rows.push(item);
  };
  for (const e of (checked && checked.entries) || []) push(e, 'checked');
  for (const e of ((listed && listed.councils && listed.councils[sel.lga] && listed.councils[sel.lga].entries) || [])) push(e, 'listing');
  if (bucket) {
    for (const p of bucket.places || []) {
      if (sel.town && p.town && norm(p.town) !== norm(sel.town)) continue;
      if (sel.town && !p.town) continue;
      const point = coordsFromOsm(geo, p.osm, p.x, p.y);
      rows.push({
        n: p.n, cat: OSM_CAT[p.t] || p.t || 'Place', town: p.town || '', what: p.addr || '',
        ph: p.ph || '', u: safeUrl(p.web), src: osmUrlSafe(p.osm), kind: 'osm', osm: p.osm || '',
        lat: point && point.lat, lng: point && point.lng, geo: point && point.geo,
      });
    }
  }
  const actRows = [];
  if (services && sel.st === 'ACT') {
    for (const e of services.entries || []) {
      const item = entryFromChecked(e);
      if (sel.district && e.districts && e.districts.includes(sel.district)) actRows.push(item);
      else if (!sel.district) rows.push(item);
    }
    if (sel.district) {
      const d = (services.districts || {})[sel.district];
      if (d && d.community_council) {
        actRows.unshift({ n: d.community_council, cat: 'Community houses', town: sel.district, what: d.note || '', ph: d.ph || '', u: safeUrl(d.u), src: safeUrl(d.src), kind: 'checked' });
      }
    }
  } else if (services) {
    for (const e of services.entries || []) {
      if (e.lga === sel.lga || (!e.lga && !e.town)) push(e, 'checked');
    }
  }

  const ref = town ? { lat: town.a, lng: town.g } : (row && row.lat != null ? { lat: row.lat, lng: row.lng } : null);
  const merged = mergeRows(rows.concat(sel.st === 'ACT' && sel.district ? actRows : []));
  const usedOsm = new Set();
  for (const item of merged) {
    if (item.kind === 'checked' || item.kind === 'listing') {
      const useLga = item.lga || sel.lga;
      const hit = lookupPlace(geo, sel.st, useLga, item.n, item.town);
      const named = names.has(norm(useLga) + '|' + norm(item.n));
      if (hit && Number.isFinite(hit.lat)) {
        item.lat = hit.lat; item.lng = hit.lng; item.geo = hit.src || 'nominatim';
        if (hit.osm) usedOsm.add(hit.osm);
      } else if (item.town && !named && item.lat == null) item.unmapped = true;
    } else if (item.kind === 'osm' && item.lat == null && item.town) item.unmapped = true;
  }
  // A hand-checked or council-listed entry matched to an OpenStreetMap place
  // replaces that place's own row, so it is not listed twice.
  const listedRows = merged.filter((item) => !(item.kind === 'osm' && item.osm && usedOsm.has(item.osm)));
  for (const item of listedRows) {
    if (ref && item.lat != null) item.dist = haversine(ref.lat, ref.lng, item.lat, item.lng);
    if (item.lat == null && item.town) {
      // No exact spot: offer the town itself. The town point is from the
      // towns file; no pin is placed there.
      const t = townForResource(towns, sel.st, item.lga || sel.lga, item.town);
      if (t && t.a != null) { item.townLat = t.a; item.townLng = t.g; item.townName = t.n; }
    }
  }
  rankResources(listedRows);

  const pack = (base.links.states && base.links.states[sel.st]) || {};
  const servicesRows = [];
  if (pack.police) servicesRows.push(pack.police);
  if (pack.councils) servicesRows.push(pack.councils);
  for (const extra of pack.extra || []) servicesRows.push(extra);
  for (const n of base.links.national || []) servicesRows.push(n);

  const pop = (tRec && tRec.pop) || (town && town.p) || null;
  return {
    title: sel.district || (town ? town.n : sel.lga),
    kind: sel.district ? 'District' : town ? (KIND_LABEL[town.k] || 'Place') : (row && row.territory ? 'Territory' : 'Local government area'),
    lead: `${STATE_NAMES[sel.st] || sel.st}${town || sel.district ? ' · ' + sel.lga : ''}`,
    pop, popSrc: (tRec && tRec.popSrc) || (town ? 'towns file' : ''),
    links, resources: listedRows, services: servicesRows,
    ref,
  };
}

function osmUrlSafe(id) {
  const kind = { n: 'node', w: 'way', r: 'relation' }[String(id || '')[0]];
  return kind ? `https://www.openstreetmap.org/${kind}/${String(id).slice(1)}` : '';
}

function mergeRows(rows) {
  const out = [];
  const seen = new Map();
  for (const row of rows) {
    const key = norm(row.n) + '|' + norm(row.town || '');
    const prev = seen.get(key);
    if (prev) {
      if (!prev.ph && row.ph) prev.ph = row.ph;
      if (!prev.u && row.u) prev.u = row.u;
      if (row.lat != null && prev.lat == null) { prev.lat = row.lat; prev.lng = row.lng; prev.geo = row.geo; }
      if (!prev.what && row.what) prev.what = row.what;
      if (!prev.cat && row.cat) prev.cat = row.cat;
      continue;
    }
    seen.set(key, row);
    out.push(row);
  }
  const order = new Map(PIN_CATS.map((c, i) => [c, i]));
  out.sort((a, b) => (order.get(a.cat) ?? 99) - (order.get(b.cat) ?? 99) || a.n.localeCompare(b.n));
  return out;
}

export async function pinsForState(st) {
  await loadBase();
  const [full, geo] = await Promise.all([loadFull(st), loadResourceGeo()]);
  const features = [];
  const names = new Set();
  const pinnedOsm = new Set();
  const councils = (full && full.councils) || {};
  for (const [lga, bucket] of Object.entries(councils)) {
    for (const p of bucket.places || []) {
      const point = coordsFromOsm(geo, p.osm, p.x, p.y);
      if (!point) continue;
      names.add(norm(lga) + '|' + norm(p.n));
      if (p.osm) pinnedOsm.add(p.osm);
      features.push(pinFeature({
        n: p.n, cat: OSM_CAT[p.t] || p.t || 'Place', lat: point.lat, lng: point.lng,
        st, lga, town: p.town || '', ph: p.ph || '', u: safeUrl(p.web), src: osmUrlSafe(p.osm),
      }));
    }
  }
  const packs = await Promise.all(lgasOf(st).filter((r) => r.checked).map(async (r) => ({
    lga: r.n, file: await loadCommunity(st, r.checked),
  })));
  for (const { lga, file } of packs) {
    for (const e of (file && file.entries) || []) {
      const useLga = e.lga || lga;
      if (names.has(norm(useLga) + '|' + norm(e.n))) continue;
      const hit = lookupPlace(geo, st, useLga, e.n, e.town || '');
      if (!hit || !Number.isFinite(hit.lat)) continue;
      if (hit.osm && pinnedOsm.has(hit.osm)) continue;
      features.push(pinFeature({
        n: e.n, cat: e.cat || 'Contact', lat: hit.lat, lng: hit.lng,
        st, lga: useLga, town: e.town || '', ph: e.ph || '', u: safeUrl(e.u), src: safeUrl(e.src || e.u),
      }));
    }
  }
  return features;
}

export function pinFeature(p) {
  const id = `${p.st}|${p.lga}|${norm(p.n)}|${p.lat.toFixed(5)}`;
  return {
    type: 'Feature', id,
    properties: { id, name: p.n, cat: p.cat, st: p.st, lga: p.lga, town: p.town || '', ph: p.ph || '', u: p.u || '', src: p.src || '', kind: 'resource' },
    geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
  };
}

export function nearestTown(towns, lat, lng) {
  let best = null;
  let bestD = Infinity;
  for (const t of towns) {
    if (t.a == null) continue;
    const d = haversine(lat, lng, t.a, t.g);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best ? { town: best, metres: bestD } : null;
}
