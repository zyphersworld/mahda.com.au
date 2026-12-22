#!/usr/bin/env node
// Rebuilds websites/studio/ (the public Studio demo) from a warrnambool-sites checkout.
//
//   node scripts/sync-studio.mjs /path/to/warrnambool-sites
//
// It starts at studio-lab/studio/, follows every relative import, stylesheet, dynamic import and
// fetch, copies only the files the studio reaches, and rewrites their paths:
//   studio-lab/studio/**         -> websites/studio/**
//   studio-lab/<module>/**       -> websites/studio/lib/<module>/**
//   src/lib/**                   -> websites/studio/lib/src/**
//   clients/examples/<x>.json    -> websites/studio/demo/<x>.json
// .mjs becomes .js. Then it adds the demo notice, share tags and canonical link.
// Run it after Studio PRs merge in warrnambool-sites, then open a PR with the result.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SRC = path.resolve(process.argv[2] || '');
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'websites', 'studio');
if (!fs.existsSync(path.join(SRC, 'studio-lab', 'studio', 'index.html'))) {
  console.error('Give the path to a warrnambool-sites checkout.');
  process.exit(1);
}

function destFor(rel) {
  const p = rel.split(path.sep).join('/');
  let d;
  if (p.startsWith('studio-lab/studio/')) d = p.slice('studio-lab/studio/'.length);
  else if (p.startsWith('studio-lab/')) d = 'lib/' + p.slice('studio-lab/'.length);
  else if (p.startsWith('src/lib/')) d = 'lib/src/' + p.slice('src/lib/'.length);
  else if (p.startsWith('clients/examples/')) d = 'demo/' + p.slice('clients/examples/'.length);
  else throw new Error(`No place for ${p}`);
  return d.replace(/\.mjs$/, '.js');
}

// Quoted ./ or ../ paths anywhere, plus bare file names in HTML src and href attributes.
const SPEC = /(['"])(\.{1,2}\/[^'"\s]+|(?<=(?:src|href)=["'])[\w-][\w./-]*\.(?:m?js|css|json))\1/g;
const seen = new Map(); // source rel -> dest rel
const queue = ['studio-lab/studio/index.html'];
for (const f of fs.readdirSync(path.join(SRC, 'studio-lab/studio/standins'))) queue.push(`studio-lab/studio/standins/${f}`);

while (queue.length) {
  const rel = queue.shift();
  if (seen.has(rel)) continue;
  seen.set(rel, destFor(rel));
  if (!/\.(m?js|html|css)$/.test(rel)) continue;
  const text = fs.readFileSync(path.join(SRC, rel), 'utf8');
  for (const m of text.matchAll(SPEC)) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[2]));
    if (fs.existsSync(path.join(SRC, target)) && fs.statSync(path.join(SRC, target)).isFile()) queue.push(target);
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
for (const [rel, dest] of seen) {
  let body = fs.readFileSync(path.join(SRC, rel));
  if (/\.(m?js|html|css)$/.test(rel)) {
    body = body.toString('utf8').replace(SPEC, (all, q, spec) => {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
      if (!seen.has(target)) return all;
      let to = path.posix.relative(path.posix.dirname(dest), seen.get(target));
      if (!to.startsWith('.')) to = './' + to;
      return q + to + q;
    });
  }
  fs.mkdirSync(path.join(OUT, path.dirname(dest)), { recursive: true });
  fs.writeFileSync(path.join(OUT, dest), body);
}

// Demo additions.
function patch(file, from, to) {
  const p = path.join(OUT, file);
  const s = fs.readFileSync(p, 'utf8');
  if (!s.includes(from)) throw new Error(`${file}: can't find ${JSON.stringify(from)}`);
  fs.writeFileSync(p, s.replace(from, to));
}
patch('index.html', '  <meta name="robots" content="noindex">\n  <title>South West Sites Studio</title>\n',
`  <title>South West Sites Studio: edit your own website</title>
  <meta name="description" content="Try the South West Sites Studio: click words on a website to change them, turn one dial from plain to broadcast, and keep the whole site in one file you own.">
  <meta property="og:title" content="South West Sites Studio">
  <meta property="og:description" content="Edit your own website by touching it. One dial from plain to broadcast. Your whole site in one file you keep.">
  <meta property="og:url" content="https://mahda.com.au/websites/studio/">
  <link rel="canonical" href="https://mahda.com.au/websites/studio/">
`);
// The fonts already live in websites/fonts/.
patch('index.html', '<html lang="en-AU">', '<html lang="en-AU" data-font-base="../fonts/">');
patch('index.html', '  </header>\n',
  '  </header>\n  <p class="demo-note">Demo with a made-up bike shop. Your changes stay in this browser and nothing is sent anywhere. <a href="/websites/">Back to South West Sites</a></p>\n');
patch('studio.css', 'grid-template-rows: auto auto minmax(0, 1fr) auto;', 'grid-template-rows: auto auto auto minmax(0, 1fr) auto;');
fs.appendFileSync(path.join(OUT, 'studio.css'),
  '\n/* Public demo notice (added by scripts/sync-studio.mjs) */\n.demo-note { margin: 0; padding: 6px 16px; font-size: 13px; background: #2a2210; color: #ffe3a3; border-bottom: 1px solid #4a3a14; }\n.demo-note a { color: #ffd35a; }\n');

let commit = '';
try { commit = execFileSync('git', ['-C', SRC, 'rev-parse', '--short', 'HEAD']).toString().trim(); } catch { /* not a git checkout */ }
fs.writeFileSync(path.join(OUT, 'SOURCE.txt'),
  `Built by scripts/sync-studio.mjs from zyphersworld/warrnambool-sites${commit ? ` at ${commit}` : ''}.\nDon't edit these files by hand: change warrnambool-sites, then run the script again.\n`);
console.log(`Copied ${seen.size} files to websites/studio/${commit ? ` from ${commit}` : ''}.`);
