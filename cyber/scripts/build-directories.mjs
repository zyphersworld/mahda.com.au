// Builds cyber/data/directories.json: for each council, the community
// directory or community groups page on the council's own website, found by
// reading the council's home page (and its Community page if needed) for a
// link with words like "community directory" or "clubs and groups".
// Only links on the council's own site are kept. Councils where nothing is
// found are left out, and the page says so. Zero dependencies.
import { readFile, writeFile } from 'node:fs/promises';

const DIR = new URL('../data/', import.meta.url);
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; cyber-watch-dashboard/1.0; +https://mahda.com.au/cyber/)', accept: 'text/html' };
const BEST = /community\s+(services\s+)?directory|community\s+groups?\s+(and\s+organisations\s+)?directory|directory\s+of\s+(community\s+)?(groups|organisations|services)|clubs?\s*(and|&|,)\s*(groups|organisations|associations)|community\s+(groups|organisations|clubs)/i;
const HUB = /^\s*(our\s+)?community(\s+and\s+[a-z ]+)?\s*$|^\s*community\s+(life|support|services|living)\s*$/i;

async function get(u) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(u, { headers: UA, redirect: 'follow', signal: ac.signal });
    if (!r.ok || !/html/.test(r.headers.get('content-type') || '')) return null;
    return { url: r.url, html: (await r.text()).slice(0, 1_500_000) };
  } catch { return null; } finally { clearTimeout(t); }
}
const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim();
const root = h => h.replace(/^www\./, '').split('.').slice(-4).join('.');
function links(page) {
  const out = [];
  for (const m of page.html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) {
    let href; try { href = new URL(m[1], page.url); } catch { continue; }
    if (!/^https?:$/.test(href.protocol)) continue;
    const text = strip(m[2]); if (!text || text.length > 80) continue;
    out.push({ href: href.href.replace(/^http:/, 'https:'), host: href.hostname, text });
  }
  return out;
}
function pick(ls, home) {
  const same = ls.filter(l => root(l.host) === root(home));
  return same.find(l => /directory/i.test(l.text) && BEST.test(l.text)) || same.find(l => BEST.test(l.text)) || null;
}

const councils = JSON.parse(await readFile(new URL('councils.json', DIR), 'utf8')).councils;
const jobs = Object.entries(councils).flatMap(([st, cs]) => Object.entries(cs).map(([n, c]) => ({ st, n, u: c.u })));
const out = {}; let found = 0, reached = 0;
async function work(j) {
  const home = await get(j.u); if (!home) return;
  reached++;
  const host = new URL(home.url).hostname;
  let ls = links(home), hit = pick(ls, host);
  if (!hit) {
    const hub = ls.find(l => root(l.host) === root(host) && HUB.test(l.text));
    if (hub) { const p = await get(hub.href); if (p) hit = pick(links(p), host); }
  }
  if (hit) { (out[j.st] ||= {})[j.n] = { u: hit.href, t: hit.text }; found++; }
}
// a few at a time, to be polite to council websites
const queue = jobs.slice();
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await work(queue.shift()); }));
await writeFile(new URL('directories.json', DIR), JSON.stringify({ source: "Each council's own website", updated: new Date().toISOString(), coverage: { councils: jobs.length, reached, found }, directories: out }));
console.log(`community directory pages found for ${found} of ${jobs.length} councils (${reached} websites reached)`);
for (const [st, cs] of Object.entries(out)) console.log(st, Object.keys(cs).length);
