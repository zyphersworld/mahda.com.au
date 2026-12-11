// Builds cyber/data/councils.json: each council's official website (and main
// phone number where recorded) from Wikidata, matched to the names in
// lgas.json. Run by .github/workflows/cyber-councils.yml (weekly + on demand).
// Zero dependencies. Unmatched councils are listed in the log; the page falls
// back to a web search link for those.
import { readFile, writeFile } from 'node:fs/promises';

const DIR = new URL('../data/', import.meta.url);
const STATE_WORDS = { NSW: 'new south wales', VIC: 'victoria', QLD: 'queensland', SA: 'south australia', WA: 'western australia', TAS: 'tasmania', NT: 'northern territory' };

const QUERY = `
SELECT ?item ?itemLabel ?itemDescription ?site ?phone ?typeLabel WHERE {
  ?item wdt:P17 wd:Q408 ; wdt:P31 ?type ; wdt:P856 ?site .
  ?type rdfs:label ?tl . FILTER(LANG(?tl) = "en" && CONTAINS(LCASE(?tl), "local government area"))
  FILTER NOT EXISTS { ?item wdt:P576 ?ended }
  OPTIONAL { ?item wdt:P1329 ?phone }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`;

const key = s => s.toLowerCase()
  .replace(/&/g, 'and').replace(/['’]/g, '')
  .replace(/\b(the|city|shire|town|municipality|municipal|borough|rural|regional|region|council|district|aboriginal|of|local government area|lga)\b/g, ' ')
  .replace(/[^a-z0-9]+/g, '');

function stateOf(r) {
  const t = ((r.typeLabel?.value || '') + ' ' + (r.itemDescription?.value || '')).toLowerCase();
  // check "western australia" / "south australia" before anything shorter
  for (const s of ['WA', 'SA', 'NSW', 'VIC', 'QLD', 'TAS', 'NT']) if (t.includes(STATE_WORDS[s])) return s;
  return null;
}

const res = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(QUERY), {
  headers: { 'User-Agent': 'mahda.com.au-cyber-watch/1.0 (https://mahda.com.au/cyber/)', Accept: 'application/sparql-results+json' },
});
if (!res.ok) throw new Error('Wikidata HTTP ' + res.status);
const rows = (await res.json()).results.bindings;
console.log('Wikidata rows:', rows.length);

const cand = {}; // state -> key -> {u, ph, wd, label}
const types = {};
for (const r of rows) {
  types[r.typeLabel?.value] = (types[r.typeLabel?.value] || 0) + 1;
  const st = stateOf(r); if (!st) continue;
  let u = r.site.value; if (!/^https?:\/\//.test(u)) continue;
  u = u.replace(/^http:\/\//, 'https://');
  const k = key(r.itemLabel.value);
  const c = (cand[st] ||= {});
  const prev = c[k];
  const ph = r.phone?.value?.replace(/^tel:/, '').trim();
  if (!prev) c[k] = { u, ph, wd: r.item.value.split('/').pop(), label: r.itemLabel.value };
  else if (!prev.ph && ph) prev.ph = ph;
}
console.log('Class labels:', JSON.stringify(types));

// Checked by hand where Wikidata has no website. Add more here if the log lists them.
const EXTRA = { VIC: { Loddon: { u: 'https://www.loddon.vic.gov.au/' } } };
const lgas = JSON.parse(await readFile(new URL('lgas.json', DIR), 'utf8'));
const out = { source: 'Wikidata (CC0), official website (P856) and phone (P1329)', updated: new Date().toISOString(), councils: {} };
let hit = 0, total = 0; const missing = [];
for (const [st, names] of Object.entries(lgas)) {
  if (st === 'ACT') continue; // ACT has no councils; the ACT Government runs local services
  out.councils[st] = {};
  for (const n of names) {
    total++;
    const c = cand[st]?.[key(n)] || EXTRA[st]?.[n];
    if (c) { hit++; out.councils[st][n] = { u: c.u, ...(c.ph ? { ph: c.ph } : {}) }; }
    else missing.push(`${st}: ${n}`);
  }
}
await writeFile(new URL('councils.json', DIR), JSON.stringify(out, null, 0));
console.log(`Matched ${hit}/${total} councils.`);
console.log('Unmatched:\n' + missing.join('\n'));
