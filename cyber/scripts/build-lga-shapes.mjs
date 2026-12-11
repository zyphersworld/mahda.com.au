// Builds cyber/data/lga/<STATE>.json: an outline of every council (local
// government area) in that state, drawn in the same coordinates as map.json,
// so the page can zoom in and outline a council when it's picked.
// Source: Australian Bureau of Statistics, ASGS Edition 3 (2025) Local
// Government Areas, via the ABS ArcGIS service. CC BY 4.0.
// Run by .github/workflows/cyber-councils.yml (weekly + on demand).
// Zero dependencies.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const DIR = new URL('../data/', import.meta.url);
const OUT = new URL('lga/', DIR);
const SVC = 'https://geo.abs.gov.au/arcgis/rest/services/ASGS2025/LGA/MapServer/0/query';
// ABS names that differ from the names the page uses
const ALIAS = { 'lowereyre': 'Lower Eyre Peninsula' };
const CODES = { 1: 'NSW', 2: 'VIC', 3: 'QLD', 4: 'SA', 5: 'WA', 6: 'TAS', 7: 'NT', 8: 'ACT' };

// same projection as map.json
const K = Math.cos(26 * Math.PI / 180) * 20;
const px = lon => (lon - 112.5) * K;
const py = lat => (-9.5 - lat) * 20;

const key = s => s.toLowerCase()
  .replace(/\s*\([^)]*\)\s*/g, ' ')
  .replace(/&/g, 'and').replace(/['’]/g, '')
  .replace(/\b(the|city|shire|town|municipality|municipal|borough|rural|regional|region|council|district|aboriginal|of)\b/g, ' ')
  .replace(/[^a-z0-9]+/g, '');

// Douglas-Peucker on [x,y] points
function simplify(pts, tol) {
  if (pts.length < 5) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]], t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i];
      let d;
      if (!L) d = (x - ax) ** 2 + (y - ay) ** 2;
      else { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)); d = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2; }
      if (d > best) { best = d; bi = i; }
    }
    if (best > t2) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

async function getJSON(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'cyber-watch-dashboard/1.0' } });
      if (r.ok) return await r.json();
      console.warn('HTTP', r.status, url.slice(0, 120));
    } catch (e) { console.warn('fetch failed', e.message); }
    await new Promise(r => setTimeout(r, 3000 * (i + 1)));
  }
  throw new Error('gave up: ' + url.slice(0, 120));
}

async function fetchState(code) {
  const feats = [];
  for (let off = 0; ; off += 100) {
    const q = new URLSearchParams({
      where: `STATE_CODE_2021='${code}'`, outFields: 'LGA_NAME_2025,LGA_CODE_2025',
      outSR: '4326', maxAllowableOffset: '0.0006', geometryPrecision: '4',
      resultOffset: String(off), resultRecordCount: '100', orderByFields: 'LGA_CODE_2025', f: 'geojson'
    });
    const j = await getJSON(`${SVC}?${q}`);
    feats.push(...(j.features || []));
    if (!j.features || j.features.length < 100) break;
  }
  return feats;
}

function shape(geom) {
  if (!geom) return null;
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const rings = [];
  for (const poly of polys) for (const ring of poly) {
    const pts = ring.map(([lon, lat]) => [px(lon), py(lat)]);
    for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    rings.push(pts);
  }
  if (!rings.length) return null;
  const size = Math.max(x1 - x0, y1 - y0);
  const tol = Math.max(0.004, size / 400);      // detail follows the council's size
  const minRing = size / 150;                     // drop specks (tiny islands)
  const parts = [];
  for (const pts of rings) {
    let rx0 = Infinity, rx1 = -Infinity, ry0 = Infinity, ry1 = -Infinity;
    for (const [x, y] of pts) { if (x < rx0) rx0 = x; if (x > rx1) rx1 = x; if (y < ry0) ry0 = y; if (y > ry1) ry1 = y; }
    if (Math.max(rx1 - rx0, ry1 - ry0) < minRing) continue;
    const s = simplify(pts, tol);
    if (s.length < 4) continue;
    const dp = size < 3 ? 3 : 2;
    parts.push('M' + s.map(([x, y]) => `${+x.toFixed(dp)} ${+y.toFixed(dp)}`).join('L') + 'Z');
  }
  const r = n => +n.toFixed(2);
  return { d: parts.join(''), b: [r(x0), r(y0), r(x1), r(y1)] };
}

const lgas = JSON.parse(await readFile(new URL('lgas.json', DIR), 'utf8'));
await mkdir(OUT, { recursive: true });
let total = 0, matched = 0;
for (const [code, st] of Object.entries(CODES)) {
  const names = lgas[st] || [];
  const want = new Map(names.map(n => [key(n), n]));
  const feats = await fetchState(code);
  const out = {};
  const missing = [];
  for (const f of feats) {
    const abs = f.properties?.LGA_NAME_2025 || '';
    if (/unincorporated|no usual address|migratory|offshore/i.test(abs)) continue;
    const s = shape(f.geometry);
    if (!s || !s.d) continue;
    total++;
    const k = key(abs), hit = want.get(k) || (ALIAS[k] && names.includes(ALIAS[k]) ? ALIAS[k] : null);
    const name = hit || abs.replace(/\s*\([^)]*\)\s*$/, '');
    if (hit) matched++; else missing.push(abs);
    out[name] = s;
  }
  const notFound = names.filter(n => !out[n]);
  const json = JSON.stringify({ source: 'ABS ASGS Edition 3 (2025) Local Government Areas, CC BY 4.0', updated: new Date().toISOString(), lgas: out });
  await writeFile(new URL(`${st}.json`, OUT), json);
  console.log(`${st}: ${Object.keys(out).length} outlines, ${(json.length / 1024).toFixed(0)} KB` +
    (missing.length ? ` | ABS names not in lgas.json: ${missing.join(', ')}` : '') +
    (notFound.length ? ` | lgas.json names with no outline: ${notFound.join(', ')}` : ''));
}
console.log(`total ${total} outlines, ${matched} matched to lgas.json`);
