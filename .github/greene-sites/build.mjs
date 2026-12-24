// Builds the Greene Sites website for its own domain from the websites/ folder. Uploads nothing.
//   node .github/greene-sites/build.mjs
// Copies websites/ to the root of .greene-sites-build/, points the page addresses at the address
// in site.json, adds favicon, robots.txt, sitemap.xml and a 404 page, then checks every link.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../..');
const OUT = join(ROOT, '.greene-sites-build');
const address = JSON.parse(readFileSync(join(HERE, 'site.json'), 'utf8')).address;
if (!/^https:\/\/[a-z0-9.-]+$/.test(address)) throw new Error('site.json: address must look like https://example.com');

// Addresses the pages carry in websites/. Each becomes the address in site.json.
const SOURCE = ['https://greenesites.com/', 'https://mahda.com.au/websites/'];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
cpSync(join(ROOT, 'websites'), OUT, { recursive: true });
cpSync(join(ROOT, 'favicon.svg'), join(OUT, 'favicon.svg'));

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const p = join(dir, name);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const pages = walk(OUT).filter((p) => p.endsWith('.html'));

for (const file of pages) {
  const folder = relative(OUT, dirname(file));
  const up = '../'.repeat((folder ? folder.split('/').length : 0) + 1); // from here to mahda.com.au's root
  let html = readFileSync(file, 'utf8');
  for (const old of SOURCE) html = html.replaceAll(old, address + '/');
  html = html
    .replaceAll('mahda.com.au/websites/', address.slice('https://'.length) + '/')
    .replaceAll('mahda.com.au/websites', address.slice('https://'.length))
    .replaceAll(`href="${up}favicon.svg"`, 'href="/favicon.svg"')
    .replaceAll(`href="${up}"`, 'href="https://mahda.com.au/"')
    .replaceAll('href="/websites/"', 'href="/"');
  writeFileSync(file, html);
}

writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${address}/</loc></url>
  <url><loc>${address}/studio/</loc></url>
</urlset>
`);
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${address}/sitemap.xml\n`);
// Cloudflare's own test address stays out of search results.
writeFileSync(join(OUT, '_headers'), 'https://site-greene-sites.:account.workers.dev/*\n  X-Robots-Tag: noindex, nofollow\n');
writeFileSync(join(OUT, '404.html'), `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page not found | Greene Sites</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
body{margin:0;min-height:100vh;display:grid;place-content:center;padding:24px;background:#082226;color:#eef5f2;font:18px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
h1{margin:0 0 12px;font-size:34px;line-height:1.1}
a{color:#eef5f2}
</style>
</head>
<body>
<main>
<h1>That page isn't here.</h1>
<p><a href="/">Go to Greene Sites</a></p>
</main>
</body>
</html>
`);

const problems = [];
let links = 0;
for (const file of walk(OUT).filter((p) => p.endsWith('.html'))) {
  const name = relative(OUT, file);
  const html = readFileSync(file, 'utf8');
  if (html.includes('mahda.com.au/websites')) problems.push(`${name}: still has the old address`);
  for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    let target = link.split('#')[0].split('?')[0];
    if (target === address || target.startsWith(address + '/')) target = target.slice(address.length) || '/';
    if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) continue;
    links++;
    const path = target.startsWith('/') ? join(OUT, target) : normalize(join(dirname(file), target));
    const found = !relative(OUT, path).startsWith('..') && existsSync(path)
      && (!statSync(path).isDirectory() || existsSync(join(path, 'index.html')));
    if (!found) problems.push(`${name}: ${link} goes nowhere`);
  }
}
for (const p of problems) console.error(p);
console.log(`Built ${walk(OUT).length} files for ${address}. Checked ${links} links, ${problems.length} problems.`);
process.exit(problems.length ? 1 : 0);
