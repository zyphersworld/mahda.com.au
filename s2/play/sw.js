// Keeps SCREAM 2 on the player's device so solo racing works with no internet.
//
// There is nothing to edit or rebuild here when the game changes. Upload the new index.html as usual:
// - Opening the game asks the site "has the page changed?" (a few hundred bytes if it hasn't).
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
  const r = await fetch(url, { cache: 'no-cache' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
}

// Saves a page and everything it needs. The page goes in last, so a saved page is always complete.
async function save(cache, html, etag, keep = new Set()) {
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
  await cache.put(GAME, new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', ...(etag ? { etag } : {}) } }));
  for (const r of await cache.keys()) if (!need.has(r.url) && !keep.has(r.url)) await cache.delete(r);
}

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
    const tag = saved.headers.get('etag');
    const r = await fetch(GAME, { cache: 'no-store', headers: tag ? { 'if-none-match': tag } : {} });
    if (r.status === 304) return false;
    const html = await pageText(r);
    const before = await saved.clone().text();
    await save(cache, html, r.headers.get('etag'), filesIn(before));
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
  const cache = await caches.open(CACHE);
  if (!await cache.match(GAME)) {
    const r = await fetch(GAME, { cache: 'no-cache' });
    await save(cache, await pageText(r), r.headers.get('etag'));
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
