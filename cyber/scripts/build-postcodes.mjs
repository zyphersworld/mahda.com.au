// Builds cyber/data/postcodes.json: postcode -> the councils it falls in.
// Source: ABS ASGS Edition 3 (2021) correspondence, Postal Areas (POA) to
// Local Government Areas (LGA), CC BY 4.0. Found through data.gov.au's open API
// or the ABS correspondences page. Runs on GitHub Actions only.
import { writeFileSync, readFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const UA = { 'user-agent': 'mahda.com.au cyber watch data builder (+https://mahda.com.au/cyber/)' };
const STATE = { 1: 'NSW', 2: 'VIC', 3: 'QLD', 4: 'SA', 5: 'WA', 6: 'TAS', 7: 'NT', 8: 'ACT' };
const key = s => s.toLowerCase()
  .replace(/\s*\([^)]*\)\s*/g, ' ')
  .replace(/&/g, 'and').replace(/['’]/g, '')
  .replace(/\b(the|city|shire|town|municipality|municipal|borough|rural|regional|region|council|district|aboriginal|of)\b/g, ' ')
  .replace(/[^a-z0-9]+/g, '');
// 2021 names that councils have since changed
const RENAMED = { moreland: 'merribek' };

async function fetchBuf(u) {
  const r = await fetch(u, { headers: UA, redirect: 'follow' });
  if (!r.ok) throw new Error(`${r.status} ${u}`);
  return Buffer.from(await r.arrayBuffer());
}

async function candidates() {
  const out = [];
  try {
    const j = JSON.parse((await fetchBuf('https://data.gov.au/data/api/3/action/package_show?id=asgs-edition-3-2021-correspondences')).toString());
    for (const r of j.result.resources || []) {
      console.log('data.gov.au resource:', r.name, '|', r.format, '|', r.url);
      if (/poa/i.test(`${r.name} ${r.url}`) && /lga/i.test(`${r.name} ${r.url}`)) out.push(r.url);
    }
    for (const r of j.result.resources || []) if (/zip/i.test(r.format || r.url) && !out.includes(r.url) && /csv|all|correspond/i.test(`${r.name} ${r.url}`)) out.push(r.url);
  } catch (e) { console.log('data.gov.au:', e.message); }
  try {
    const page = (await fetchBuf('https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3/jul2021-jun2026/access-and-downloads/correspondences')).toString();
    for (const m of page.matchAll(/href="([^"]+\.(?:csv|zip|xlsx))"/gi)) {
      const u = new URL(m[1].replace(/&amp;/g, '&'), 'https://www.abs.gov.au/').href;
      if (/poa/i.test(u) && /lga/i.test(u)) { console.log('abs link:', u); if (!out.includes(u)) out.unshift(u); }
      else if (/\.zip$/i.test(u) && /csv/i.test(u)) { console.log('abs zip:', u); out.push(u); }
    }
  } catch (e) { console.log('abs page:', e.message); }
  return out;
}

// Reads an .xlsx (a zip of XML) with no extra packages: finds the sheet whose
// header row has POA_CODE and turns it into CSV text.
function xlsxToCsv(file) {
  const z = (...a) => execFileSync('unzip', a, { maxBuffer: 1 << 29 }).toString();
  const names = z('-Z1', file).split('\n');
  const dec = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const shared = names.includes('xl/sharedStrings.xml')
    ? [...z('-p', file, 'xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => dec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''))) : [];
  const col = ref => { let n = 0; for (const c of ref.replace(/\d+/g, '')) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
  for (const sh of names.filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))) {
    const xml = z('-p', file, sh);
    const rows = [];
    for (const r of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const row = [];
      for (const c of r[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const t = (c[2].match(/t="(\w+)"/) || [])[1], body = c[3] || '';
        const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        row[col(c[1])] = t === 's' ? shared[+v] : t === 'inlineStr' ? dec([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')) : dec(v || '');
      }
      rows.push(row);
    }
    const h = rows.findIndex(r => r.some(x => /^POA_CODE/i.test(x || '')));
    console.log('sheet', sh, rows.length, 'rows; header at', h);
    if (h < 0) continue;
    return rows.slice(h).map(r => Array.from(r, x => `"${String(x ?? '').replace(/"/g, '')}"`).join(',')).join('\n');
  }
  return null;
}

function csvFrom(buf, u) {
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    const d = mkdtempSync(join(tmpdir(), 'poa-'));
    writeFileSync(join(d, 'a.zip'), buf);
    const names = execFileSync('unzip', ['-Z1', join(d, 'a.zip')]).toString().split('\n');
    if (names.includes('[Content_Types].xml')) return xlsxToCsv(join(d, 'a.zip'));
    const n = names.find(x => /POA_2021_LGA_2021.*\.csv$/i.test(x)) || names.find(x => /POA_2021_LGA_2021.*\.xlsx$/i.test(x));
    console.log('zip', u, 'has', names.length, 'files; using', n);
    if (!n) return null;
    if (/\.csv$/i.test(n)) return execFileSync('unzip', ['-p', join(d, 'a.zip'), n], { maxBuffer: 1 << 28 }).toString();
    execFileSync('unzip', ['-o', '-q', join(d, 'a.zip'), n, '-d', d]);
    return xlsxToCsv(join(d, n));
  }
  if (/\.xlsx$/i.test(u)) {
    const d = mkdtempSync(join(tmpdir(), 'poa-'));
    writeFileSync(join(d, 'a.xlsx'), buf);
    return xlsxToCsv(join(d, 'a.xlsx'));
  }
  return buf.toString();
}

function parse(csv) {
  const rows = csv.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).map(l => {
    const o = []; let cur = '', q = false;
    for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(cur); cur = ''; } else cur += ch; }
    o.push(cur); return o;
  });
  const H = rows.shift().map(h => h.trim().toUpperCase());
  console.log('columns:', H.join(', '));
  const ix = re => H.findIndex(h => re.test(h));
  const P = ix(/^POA_CODE/), LC = ix(/^LGA_CODE/), LN = ix(/^LGA_NAME/), R = ix(/RATIO/);
  if (P < 0 || LC < 0 || LN < 0) throw new Error('unexpected columns');
  return rows.map(r => ({ poa: (r[P] || '').replace(/\D/g, ''), code: r[LC], name: r[LN], ratio: R >= 0 ? +r[R] : 1 }));
}

const lgas = JSON.parse(readFileSync('cyber/data/lgas.json', 'utf8'));
const site = {};
for (const [s, list] of Object.entries(lgas)) for (const n of list) site[`${s}|${key(n)}`] = n;

let rows = null;
for (const u of await candidates()) {
  try {
    const csv = csvFrom(await fetchBuf(u), u);
    if (!csv) continue;
    rows = parse(csv);
    console.log('using', u, rows.length, 'rows');
    break;
  } catch (e) { console.log('skip', u, e.message); }
}
if (!rows || rows.length < 1000) { console.log('No POA to LGA file found; leaving postcodes.json as it is.'); process.exit(0); }

const out = {}, miss = new Set();
for (const r of rows) {
  const st = STATE[String(r.code || '')[0]];
  if (!st || !/^\d{4}$/.test(r.poa) || !(r.ratio > 0)) continue;
  if (/unincorporated|no usual address|migratory|offshore/i.test(r.name)) {
    if (st !== 'ACT') continue;
  }
  let k = key(r.name); k = RENAMED[k] || k;
  const n = st === 'ACT' ? null : site[`${st}|${k}`];
  if (st !== 'ACT' && !n) miss.add(`${st} ${r.name}`);
  // a council the map doesn't draw is kept as its state, so the postcode still leads somewhere
  const a = (out[r.poa] ||= []), same = a.find(x => x[0] === st && x[1] === (n || ''));
  if (same) same[2] = Math.round((same[2] + r.ratio) * 1000) / 1000;
  else a.push([st, n || '', Math.round(r.ratio * 1000) / 1000]);
}
for (const p of Object.keys(out)) {
  const a = out[p].sort((x, y) => y[2] - x[2]);
  const top = a[0][2];
  // keep councils that hold a real share of the postcode's people
  out[p] = a.filter((x, i) => i === 0 || x[2] >= Math.min(0.03, top));
}
const sorted = Object.fromEntries(Object.keys(out).sort().map(p => [p, out[p]]));
writeFileSync('cyber/data/postcodes.json', JSON.stringify({
  source: 'ABS ASGS Edition 3 (2021) correspondence, Postal Areas to Local Government Areas, CC BY 4.0',
  note: 'Each postcode lists [state, council, share of the postcode]. An empty council means the ACT or a council not drawn on the map.',
  updated: new Date().toISOString(),
  postcodes: sorted
}));
console.log('postcodes:', Object.keys(sorted).length, 'multi-council:', Object.values(sorted).filter(a => a.length > 1).length);
if (miss.size) console.log('unmatched council names:', [...miss].join('; '));
