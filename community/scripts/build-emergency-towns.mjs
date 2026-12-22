// Builds community/emergency/vic-towns.json, the list behind the fire
// monitor's "any Victorian town" search, from community/data/towns.json.
//   node community/scripts/build-emergency-towns.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = JSON.parse(readFileSync(join(root, 'data/towns.json'), 'utf8'));
const seen = new Set();
const rows = [];
for (const t of src.towns) {
  if (t.s !== 'VIC' || !Number.isFinite(t.a) || !Number.isFinite(t.g)) continue;
  const key = `${t.n}|${t.l}`;
  if (seen.has(key)) continue;
  seen.add(key);
  rows.push([t.n, t.l, Math.round(t.a * 1e4) / 1e4, Math.round(t.g * 1e4) / 1e4]);
}
rows.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
const out = { source: 'From community/data/towns.json (OpenStreetMap contributors, ODbL; Wikidata, CC0). Rows: [name, council area, latitude, longitude].', towns: rows };
writeFileSync(join(root, 'emergency/vic-towns.json'), JSON.stringify(out) + '\n');
console.log(`Wrote ${rows.length} Victorian places.`);
