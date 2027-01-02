// Keeps SCREAM 2 on the player's device so solo racing works with no internet.
//
// There is nothing to edit or rebuild here when the game changes. Upload the new index.html as usual:
// - Opening the game asks the site for the page's version (a few hundred bytes), not the page. The upload to
//   Cloudflare stamps that version by itself (X-Page-Version, from .github/south-west-sites/host.mjs), because
//   Cloudflare takes the usual ETag off web pages.
// - A changed page is downloaded whole, along with any new script, stylesheet or font it names, and only
//   then replaces the saved one. A download that breaks off leaves the saved game as it was.
// - If that takes longer than WAIT, the saved game opens now and the new one is used next time.
// Scripts, stylesheets and fonts are downloaded once and kept, so give a changed one a new file name.
//
// To turn offline play off everywhere, replace this file with:
//   self.addEventListener('activate', e => e.waitUntil(caches.delete('scream-2').then(() => self.registration.unregister())));
const CACHE = 'scream-2';
const GAME = new URL('./', self.location).href;
const WAIT = 4000;
const DAY = 24 * 60 * 60 * 1000;

// Our own copies of files an older or hand-made copy of the page may still ask other sites for.
const OURS = [
  [/^https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/three\.js\/r128\/three(\.min)?\.js$/, 'vendor/three-r128.min.js'],
  [/^https:\/\/fonts\.googleapis\.com\/css2?\?/, 'fonts/fonts.css'],
];
function local(address) {
  for (const [theirs, ours] of OURS) if (theirs.test(address)) return new URL(ours, GAME).href;
  return address.startsWith(GAME) ? address : null;
}

// The scripts and stylesheets a page names that are on this site.
function filesIn(html) {
  const found = new Set();
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]{0,600}>/gi)) {
    const at = /^<script/i.test(tag) ? /\ssrc="([^"]+)"/i.exec(tag) : /\srel="stylesheet"/i.test(tag) && /\shref="([^"]+)"/i.exec(tag);
    if (!at) continue;
    const file = local(new URL(at[1].replace(/&amp;/g, '&'), GAME).href);
    if (file) found.add(file);
  }
  return found;
}
const filesInCss = (css, from) => [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => new URL(m[1], from).href).filter((u) => u.startsWith(GAME));

// A file the page names but the site doesn't have is skipped; a dropped connection stops the save.
async function get(url) {
  const r = await fetch(url, { cache: 'force-cache' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
}

// Saves a page and everything it needs. The page goes in last, so a saved page is always complete.
async function save(cache, html, version, keep = new Set()) {
  const need = new Set([GAME]);
  for (const url of filesIn(html)) {
    need.add(url);
    const old = await cache.match(url, { ignoreVary: true });
    const r = old || await get(url);
    if (!r) continue;
    if (/\.css$/.test(new URL(url).pathname)) for (const f of filesInCss(await r.clone().text(), url)) {
      need.add(f);
      const font = await cache.match(f, { ignoreVary: true }) ? null : await get(f);
      if (font) await cache.put(f, font);
    }
    if (!old) await cache.put(url, r);
  }
  await cache.put(GAME, new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-saved-at': String(Date.now()), ...(version ? { 'x-page-version': version } : {}) } }));
  for (const r of await cache.keys()) if (!need.has(r.url) && !keep.has(r.url)) await cache.delete(r);
}

const versionOf = (r) => r.headers.get('x-page-version') || (r.headers.get('etag') || '').replace(/^W\//, '');

async function pageText(r) {
  if (!r.ok || r.redirected || !/^text\/html/.test(r.headers.get('content-type') || '')) throw new Error(`page: ${r.status}`);
  const html = await r.text();
  if (html.length < 100000) throw new Error('that is not the game');   // an error page
  return html;
}

// Asks the site for a newer page. Returns true once a newer one is saved.
let checking = null;
function refresh(cache, saved) {
  return checking ||= (async () => {
    const head = await fetch(GAME, { method: 'HEAD', cache: 'no-store' });
    if (!head.ok) throw new Error(`page: ${head.status}`);
    const now = versionOf(head);
    if (now ? now === versionOf(saved) : Date.now() - Number(saved.headers.get('x-saved-at')) < DAY) return false;   // no version to go by: look once a day
    const r = await fetch(GAME, { cache: 'no-store' });
    const html = await pageText(r);
    const before = await saved.clone().text();
    await save(cache, html, versionOf(r), filesIn(before));
    return html !== before;
  })().finally(() => { checking = null; });
}

async function tell(type) {
  for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) if (c.url.startsWith(GAME)) c.postMessage({ scream: type });
}

async function openGame(event) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(GAME);
  if (!saved) return fetch(event.request);
  let opened = false;
  const check = refresh(cache, saved).then((newer) => { if (newer && opened) return tell('newer'); }).catch(() => {});
  event.waitUntil(check);
  await Promise.race([check, new Promise((done) => setTimeout(done, WAIT))]);
  opened = true;
  return (await cache.match(GAME)) || saved;
}

self.addEventListener('install', (event) => event.waitUntil((async () => {
  // Without this, browsers start downloading the page from the site while this file wakes up, in case it's needed.
  try { await event.addRoutes?.({ condition: { requestMode: 'navigate' }, source: 'fetch-event' }); } catch { /* older browsers */ }
  const cache = await caches.open(CACHE);
  if (!await cache.match(GAME)) {
    const r = await fetch(GAME, { cache: 'force-cache' });   // the copy the browser has just downloaded, when it has one
    await save(cache, await pageText(r), versionOf(r));
  }
  await self.skipWaiting();
})()));

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim().then(() => tell('saved'))));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    if (url.origin === self.location.origin && (url.pathname === new URL(GAME).pathname || url.pathname === new URL('index.html', GAME).pathname)) event.respondWith(openGame(event));
    return;
  }
  const file = local(request.url);
  if (file) event.respondWith(caches.open(CACHE).then((c) => c.match(file, { ignoreVary: true })).then((r) => r || fetch(request)));
});
