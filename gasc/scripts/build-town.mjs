// build-town.mjs
// Makes gasc/data/town.json: the Warrnambool to Allansford street drawing and the everyday places
// around it, taken from the Community Map's own files so the two never disagree.
// No network and no dependencies. The Pitstop feed workflow runs it, so the places here follow
// whatever the Community Map holds. Run from the repo root: node gasc/scripts/build-town.mjs
import { readFile, writeFile } from 'node:fs/promises';

const STREETS = ['cyber/data/streets/VIC/warrnambool/warrnambool.json', 'cyber/data/streets/VIC/warrnambool/allansford.json'];
const AMENITIES = 'community/data/amenities/8/229/157.json';
const BOX = { s: -38.418, n: -38.345, w: 142.425, e: 142.622 };
const inBox = (la, lo) => la > BOX.s && la < BOX.n && lo > BOX.w && lo < BOX.e;
const json = async (p) => JSON.parse(await readFile(p, 'utf8'));
const r5 = (v) => Math.round(v * 1e5) / 1e5;

// what the two sources call a thing, and what it is here
const CAT = {
  eat: 'eat', 'food-shop': 'eat', supermarket: 'shop', stay: 'stay', fuel: 'fuel', charging: 'ev', ev: 'ev',
  atm: 'atm', toilets: 'toilets', pharmacy: 'health', health: 'health', hospital: 'health', ambulance: 'health',
  defib: 'defib', police: 'police', emergency: 'police', playground: 'play', water: 'water', dump: 'dump', info: 'info',
};
const LABEL = {
  eat: 'Food', shop: 'Supermarket', stay: 'Place to stay', fuel: 'Fuel', ev: 'EV charger', atm: 'Cash machine or bank',
  toilets: 'Public toilets', health: 'Health service', defib: 'Defibrillator', police: 'Emergency service',
  play: 'Playground', water: 'Drinking water', dump: 'Caravan dump point', info: 'Visitor information',
};
const KIND = { hospital: 'Hospital or health service', pharmacy: 'Pharmacy', ambulance: 'Ambulance station', police: 'Police station' };

const lines = {}, places = new Map();
const add = (id, raw, la, lo, n, h, a) => {
  const c = CAT[raw]; if (!c || !inBox(la, lo)) return;
  const old = places.get(id);
  const p = { c, a: r5(la), o: r5(lo), n: n || KIND[raw] || LABEL[c] };
  if (h) p.h = h;
  if (a) p.d = a;
  if (!old || (!old.h && h)) places.set(id, { ...old, ...p });
};

let updated = '';
for (const file of STREETS) {
  const t = await json(file);
  updated = t.updated > updated ? t.updated : updated;
  const mx = 111320 * Math.cos(t.lat * Math.PI / 180), my = 110540;      // same scale build-streets.mjs used
  const at = (x, y) => [r5(t.lat - y / my), r5(t.lon + x / mx)];
  for (const [k, , flat] of t.ways) {
    if (k > 3 && k < 7) continue;                                        // leave out service lanes and footpaths
    const pts = [];
    for (let i = 0; i < flat.length; i += 2) pts.push(at(flat[i], flat[i + 1]));
    if (pts.some(([la, lo]) => inBox(la, lo))) (lines[k] ||= []).push(pts.flat());
  }
  for (const p of t.pois) { const [la, lo] = at(p.x, p.y); add(p.id || `${p.c}${la}${lo}`, p.c, la, lo, p.n, p.h, p.a); }
}
const am = await json(AMENITIES);
for (const [cat, rows] of Object.entries(am)) for (const [la, lo, id, name, , hours] of rows) add(id, cat, la, lo, name, hours);

// one pin per place: OpenStreetMap sometimes has a point and an outline for the same thing
const out = [];
for (const p of places.values()) {
  if (out.some((q) => q.c === p.c && q.n === p.n && Math.hypot((q.a - p.a) * 111e3, (q.o - p.o) * 87e3) < 120)) continue;
  out.push(p);
}
out.sort((x, y) => x.c.localeCompare(y.c) || x.n.localeCompare(y.n) || x.a - y.a);
// the stretch of highway and railway between the two street files, traced from OpenStreetMap and
// tied to wherever the Warrnambool file stops and the Allansford file starts
const edge = (k, east) => {
  let best = null;
  for (const w of lines[k] || []) for (let i = 0; i < w.length; i += 2) {
    if (east ? w[i + 1] < 142.566 || w[i] > -38.37 : w[i + 1] > 142.566 || w[i] > -38.37) continue;
    if (!best || (east ? w[i + 1] < best[1] : w[i + 1] > best[1])) best = [w[i], w[i + 1]];
  }
  return best;
};
for (const [k, mid] of [[1, [-38.38787, 142.56093]], [8, [-38.38818, 142.56093]]]) {
  const a = edge(k, false), b = edge(k, true);
  if (a && b) lines[k].push([...a, ...mid, ...b]);
}

// the sea: the coastline ways joined end to end, then the cliffs east of the street file (traced)
const coastWays = (lines[7] || []).filter((w) => w[1] < 142.53 && w[w.length - 1] < 142.53);
let coast = coastWays.reduce((a, b) => (b[1] < a[1] ? b : a)).slice();
for (;;) {
  const la = coast.at(-2), lo = coast.at(-1);
  const next = coastWays.find((w) => w !== coast && Math.hypot((w[0] - la) * 111e3, (w[1] - lo) * 87e3) < 15 && w.at(-1) > lo - 0.0002);
  if (!next || coast.length > 2000) break;
  coast = coast.concat(next.slice(2));
}
const EAST = [-38.4079, 142.5314, -38.4105, 142.5361, -38.4122, 142.5404, -38.4121, 142.5423, -38.4146, 142.5476, -38.4172, 142.5523, -38.4195, 142.5571, -38.4215, 142.5609, -38.4288, 142.5800, -38.4430, 142.6219];
const sea = coast.concat(EAST, [-38.46, 142.63, -38.46, coast[1]]);
(lines[7] ||= []).push([-38.4034, 142.5519, -38.4004, 142.5525, -38.3971, 142.5543, -38.3954, 142.5576, -38.3974, 142.5609, -38.4004, 142.5657, -38.4027, 142.5690, -38.4033, 142.5733, -38.4015, 142.5771, -38.4015, 142.5805, -38.4033, 142.5821, -38.3989, 142.5821, -38.3978, 142.5790, -38.3944, 142.5771, -38.3918, 142.5760, -38.3911, 142.5790, -38.3918, 142.5838, -38.3915, 142.5886, -38.3933, 142.5924, -38.3907, 142.5938, -38.3870, 142.5914, -38.3851, 142.5881, -38.3836, 142.5914, -38.3834, 142.5944]);

await writeFile('gasc/data/town.json', JSON.stringify({
  updated, source: 'Community Map (mahda.com.au/community), from OpenStreetMap contributors, ODbL', labels: LABEL, sea, lines, places: out,
}) + '\n');
console.log(`town.json: ${Object.values(lines).flat().length} lines, ${out.length} places`);
