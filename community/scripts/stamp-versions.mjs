// Stamps the Community Map's own files with a short fingerprint of their
// contents, like `./config.js?v=1a2b3c4d5e`, so a browser fetches the new copy
// as soon as a change is merged instead of mixing old and new files for the
// ten minutes GitHub Pages lets them be cached. A mix can stop the map loading.
//
// A file's stamp covers its imports' stamps too, so changing config.js also
// changes the stamp on every file that imports it, up to js/boot.js and the
// page itself.
//
//   node community/scripts/stamp-versions.mjs          update the stamps
//   node community/scripts/stamp-versions.mjs --check  fail if any are out of date
//
// Run it after changing anything in community/js/ or community/style.css.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const IMPORT = /(\bfrom\s*|\bimport\s*\(?\s*)(['"])\.\/([\w.-]+\.js)(?:\?v=[\w.-]*)?\2/g;
const PAGE_REFS = [
  { re: /(<script type="module" src=")js\/boot\.js(?:\?v=[\w.-]*)?(")/, file: 'js/boot.js', path: 'js/boot.js' },
  { re: /(<link rel="stylesheet" href=")style\.css(?:\?v=[\w.-]*)?(")/, file: 'style.css', path: 'style.css' },
];

export const fingerprint = (text) => createHash('sha256').update(text).digest('hex').slice(0, 10);

/**
 * Stamps a set of module files held in memory.
 * @param {Record<string, string>} modules  file name in js/ -> source
 * @returns {{ out: Record<string, string>, stamp: Record<string, string> }}
 */
export function stampModules(modules) {
  const out = {};
  const stamp = {};
  const busy = new Set();
  const visit = (name) => {
    if (stamp[name]) return stamp[name];
    if (!(name in modules)) throw new Error(`js/${name} is imported but does not exist`);
    if (busy.has(name)) throw new Error(`js/${name} imports itself through a loop; stamps need a one-way chain`);
    busy.add(name);
    const text = modules[name].replace(IMPORT, (_, lead, q, dep) => `${lead}${q}./${dep}?v=${visit(dep)}${q}`);
    busy.delete(name);
    out[name] = text;
    stamp[name] = fingerprint(text);
    return stamp[name];
  };
  for (const name of Object.keys(modules).sort()) visit(name);
  return { out, stamp };
}

/** Stamps the page's links to js/boot.js and style.css. */
export function stampPage(html, stamps) {
  let text = html;
  for (const ref of PAGE_REFS) {
    if (!ref.re.test(text)) throw new Error(`community/index.html no longer links ${ref.path} in the expected way`);
    text = text.replace(ref.re, `$1${ref.path}?v=${stamps[ref.file]}$2`);
  }
  return text;
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const check = process.argv.includes('--check');
  const jsDir = join(root, 'js');
  const modules = {};
  for (const f of readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort()) modules[f] = readFileSync(join(jsDir, f), 'utf8');

  const { out, stamp } = stampModules(modules);
  const css = readFileSync(join(root, 'style.css'), 'utf8');
  const pagePath = join(root, 'index.html');
  const page = readFileSync(pagePath, 'utf8');
  const newPage = stampPage(page, { 'js/boot.js': stamp['boot.js'], 'style.css': fingerprint(css) });

  const stale = [];
  for (const [f, text] of Object.entries(out)) {
    if (text === modules[f]) continue;
    stale.push(`community/js/${f}`);
    if (!check) writeFileSync(join(jsDir, f), text);
  }
  if (newPage !== page) {
    stale.push('community/index.html');
    if (!check) writeFileSync(pagePath, newPage);
  }

  if (check && stale.length) {
    console.error('These Community Map files have out-of-date version stamps:');
    for (const f of stale) console.error('  ' + f);
    console.error('Fix: run  node community/scripts/stamp-versions.mjs  and commit the result.');
    process.exit(1);
  }
  console.log(check ? 'Community Map version stamps are up to date.' : stale.length ? `Stamped ${stale.length} file(s): ${stale.join(', ')}` : 'Stamps already up to date.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
