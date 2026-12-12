// Builds line-drawn street maps for towns: cyber/data/streets/<STATE>/<council>/<town>.json
// Each file has the streets, rivers, coast and railway around the town centre,
// plus pins for everyday community places (supermarkets, fuel, ATMs, toilets,
// pharmacies, doctors, libraries, playgrounds, defibrillators and so on).
// Source: OpenStreetMap contributors (ODbL) through the Overpass API. Nothing is
// made up: a pin only appears if it is mapped in OpenStreetMap.
// Councils to build are listed in COUNCILS below (Moyne Shire first).
// Needs cyber/data/towns/<STATE>.json for town positions. Zero dependencies.
import { readFile, writeFile as rawWrite, rename, mkdir } from 'node:fs/promises';
// write to a temp file then rename, so a push mid-build never catches half a file
const writeFile = async (u, d) => { const tmp = new URL(u.href + '.tmp'); await rawWrite(tmp, d); await rename(tmp, u); };

const DIR = new URL('../data/', import.meta.url);
const COUNCILS = (process.env.STREET_COUNCILS || 'VIC:Moyne').split(',').map(s => s.split(':'));
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const UA = { 'user-agent': 'cyber-watch-dashboard/1.0 (community street maps; github.com/zyphersworld/mahda.com.au)' };
const K = Math.cos(26 * Math.PI / 180) * 20;
const lonOf = x => x / K + 112.5, latOf = y => -9.5 - y / 20;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const slug = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const RADIUS = { city: 4500, town: 1800, village: 1100, suburb: 1000, hamlet: 800, locality: 800 };

// what each mapped place becomes on the page (category, label)
function cat(t) {
  const a = t.amenity, s = t.shop, tr = t.tourism, l = t.leisure;
  if (s === 'supermarket') return 'supermarket';
  if (/^(convenience|general|greengrocer|butcher|bakery)$/.test(s)) return 'food-shop';
  if (s === 'chemist' || a === 'pharmacy') return 'pharmacy';
  if (/^(hardware|newsagent)$/.test(s)) return 'shop';
  if (a === 'fuel') return 'fuel';
  if (a === 'charging_station') return 'charging';
  if (a === 'atm' || a === 'bank') return 'atm';
  if (a === 'toilets') return 'toilets';
  if (/^(hospital|doctors|clinic|dentist)$/.test(a)) return 'health';
  if (a === 'post_office') return 'post';
  if (/^(police|fire_station|ambulance_station)$/.test(a)) return 'emergency';
  if (t.emergency === 'defibrillator') return 'defib';
  if (a === 'library') return 'library';
  if (/^(community_centre|townhall|social_facility|marketplace)$/.test(a)) return 'community';
  if (/^(cafe|restaurant|fast_food|pub)$/.test(a)) return 'eat';
  if (/^(school|kindergarten|childcare)$/.test(a)) return 'school';
  if (a === 'place_of_worship') return 'worship';
  if (a === 'drinking_water') return 'water';
  if (a === 'bbq' || tr === 'picnic_site' || a === 'shelter') return 'picnic';
  if (a === 'bus_station' || t.highway === 'bus_stop' || t.railway === 'station') return 'transport';
  if (tr === 'information') return 'info';
  if (/^(camp_site|caravan_site|motel|hotel|guest_house)$/.test(tr)) return 'stay';
  if (tr === 'museum') return 'info';
  if (l === 'playground') return 'playground';
  if (l === 'dog_park') return 'park';
  if (l === 'park') return 'park';
  if (/^(sports_centre|swimming_pool|pitch)$/.test(l)) return 'sport';
  if (a === 'veterinary') return 'shop';
  return null;
}
const ROAD = { motorway: 1, trunk: 1, primary: 1, secondary: 2, tertiary: 2, unclassified: 3, residential: 3, living_street: 3, service: 4, track: 5, footway: 6, path: 6, cycleway: 6, pedestrian: 6, steps: 6, bridleway: 6 };

function query(lat, lon, r) {
  const A = `(around:${r},${lat.toFixed(6)},${lon.toFixed(6)})`;
  return `[out:json][timeout:120];
(way["highway"]["highway"!~"^(proposed|construction|abandoned|platform|raceway|elevator|corridor)$"]${A};
 way["waterway"~"^(river|stream|canal)$"]${A};
 way["natural"="coastline"]${A};
 way["railway"="rail"]${A};)->.w;
.w out geom;
(nwr["shop"~"^(supermarket|convenience|general|bakery|butcher|greengrocer|chemist|hardware|newsagent)$"]${A};
 nwr["amenity"~"^(fuel|charging_station|atm|bank|toilets|pharmacy|post_office|hospital|doctors|clinic|dentist|police|fire_station|ambulance_station|library|community_centre|townhall|social_facility|marketplace|cafe|restaurant|fast_food|pub|bus_station|drinking_water|bbq|place_of_worship|school|kindergarten|childcare|veterinary)$"]${A};
 nwr["tourism"~"^(information|camp_site|caravan_site|picnic_site|motel|hotel|guest_house|museum)$"]${A};
 nwr["leisure"="playground"]${A};
 nwr["leisure"~"^(park|sports_centre|swimming_pool|dog_park)$"]["name"]${A};
 node["emergency"="defibrillator"]${A};
 node["highway"="bus_stop"]${A};
 nwr["railway"="station"]${A};);
out center tags;`;
}

async function overpass(q) {
  for (let round = 0; round < 2; round++) for (const ep of ENDPOINTS) {
    try {
      const r = await fetch(ep, { method: 'POST', headers: { ...UA, 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(180000) });
      if (r.ok) { const j = await r.json(); if (j.elements) return j.elements; }
      console.warn(ep, 'HTTP', r.status);
    } catch (e) { console.warn(ep, e.message); }
    await sleep(6000);
  }
  throw new Error('Overpass failed');
}

function dp(pts, eps) {
  if (pts.length < 3) return pts;
  let max = 0, idx = 0; const [a, b] = [pts[0], pts[pts.length - 1]];
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / L; if (d > max) { max = d; idx = i; } }
  return max > eps ? [...dp(pts.slice(0, idx + 1), eps).slice(0, -1), ...dp(pts.slice(idx), eps)] : [a, b];
}

async function build(st, lga) {
  const towns = JSON.parse(await readFile(new URL(`towns/${st}.json`, DIR), 'utf8')).councils[lga]?.towns || [];
  const out = new URL(`streets/${st}/${slug(lga)}/`, DIR);
  await mkdir(out, { recursive: true });
  const index = [];
  const FORCE = process.env.STREET_FORCE === '1';
  for (const t of towns) {
    const prev = await readFile(new URL(`${slug(t.n)}.json`, out), 'utf8').then(JSON.parse).catch(() => null);
    if (prev && !FORCE && Date.now() - Date.parse(prev.updated) < 5 * 864e5) { index.push({ n: t.n, f: `${slug(t.n)}.json`, pins: prev.pois.length }); console.log(`${lga} ${t.n}: built ${prev.updated.slice(0, 10)}, kept`); continue; }
    const lat = latOf(t.y), lon = lonOf(t.x), r = RADIUS[t.k] || 1000;
    const mx = 111320 * Math.cos(lat * Math.PI / 180), my = 110540;
    const xy = (la, lo) => [Math.round((lo - lon) * mx), Math.round(-(la - lat) * my)];
    let els;
    try { els = await overpass(query(lat, lon, r)); } catch (e) { console.log(`${lga} ${t.n}: ${e.message}, kept the old file`); await sleep(5000); continue; }
    const B = r * 1.35, inB = p => Math.abs(p[0]) <= B && Math.abs(p[1]) <= B;
    const ways = [], pois = [];
    for (const e of els) {
      const tg = e.tags || {};
      if (e.type === 'way' && e.geometry && (tg.highway || tg.waterway || tg.natural || tg.railway)) {
        const pts = e.geometry.map(g => xy(g.lat, g.lon));
        // keep the parts inside the box, with one point either side so lines run to the edge
        let run = [];
        const flush = () => { if (run.length > 1) { const s = dp(run, 1.5); ways.push([tg.highway ? (ROAD[tg.highway] || 4) : tg.railway ? 8 : 7, tg.highway ? (tg.name || '') : (tg.name || ''), s.flat()]); } run = []; };
        pts.forEach((p, i) => { const keep = inB(p) || (pts[i - 1] && inB(pts[i - 1])) || (pts[i + 1] && inB(pts[i + 1])); if (keep) run.push(p); else flush(); });
        flush();
        continue;
      }
      const c = cat(tg); if (!c) continue;
      const la = e.lat ?? e.center?.lat, lo = e.lon ?? e.center?.lon; if (la == null) continue;
      const p = xy(la, lo); if (!inB(p)) continue;
      const https = u => /^https:\/\//.test(u || '') ? u : '';
      const addr = [tg['addr:housenumber'], tg['addr:street']].filter(Boolean).join(' ');
      const o = { c, x: p[0], y: p[1] };
      if (tg.name) o.n = tg.name.slice(0, 80);
      else if (tg.brand) o.n = tg.brand.slice(0, 80);
      if (addr) o.a = addr.slice(0, 80);
      if (tg.opening_hours) o.h = tg.opening_hours.slice(0, 120);
      const ph = tg.phone || tg['contact:phone']; if (ph && !/^(\+?61\s?4|04)/.test(ph.replace(/\s/g, ''))) o.ph = ph.slice(0, 30); // no mobiles
      const w = https(tg.website || tg['contact:website']); if (w) o.w = w.slice(0, 200);
      if (tg.wheelchair === 'yes') o.wc = 1;
      if (c === 'toilets' && tg.changing_table === 'yes') o.bc = 1;
      if (c === 'fuel' && tg['fuel:diesel'] === 'yes') o.ds = 1;
      if (c === 'defib' && tg['defibrillator:location']) o.l = tg['defibrillator:location'].slice(0, 120);
      o.id = e.type[0] + e.id;
      pois.push(o);
    }
    const file = { town: t.n, lga, state: st, kind: t.k, lat: +lat.toFixed(5), lon: +lon.toFixed(5), r, source: 'OpenStreetMap contributors, ODbL', updated: new Date().toISOString(), ways, pois };
    await writeFile(new URL(`${slug(t.n)}.json`, out), JSON.stringify(file));
    index.push({ n: t.n, f: `${slug(t.n)}.json`, pins: pois.length });
    await writeFile(new URL('index.json', out), JSON.stringify({ lga, state: st, updated: new Date().toISOString(), towns: index })); // so each town shows as soon as it lands
    console.log(`${lga} ${t.n}: ${ways.length} lines, ${pois.length} pins, ${(JSON.stringify(file).length / 1024).toFixed(0)} KB`);
    await sleep(4000);
  }
  if (index.length) await writeFile(new URL('index.json', out), JSON.stringify({ lga, state: st, updated: new Date().toISOString(), towns: index }));
}

for (const [st, lga] of COUNCILS) await build(st, lga);
