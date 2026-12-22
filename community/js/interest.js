// Anonymous "where is the map thin?" counts, for the self-filling Community Map.
//
// When the map settles at street level (zoom 11+) on an area that shows fewer
// than SPARSE Local Resources pins, or someone opens a place with fewer than
// SPARSE entries, this notes the zoom-11 map square (about 15 km across). Each
// square is noted at most once per browser per day, and the notes go to the
// vote service in one small request when the page is hidden or closed.
//
// It sends only square numbers like "11/1843/1263" and whether it was a look or
// an opened place. No search words, no exact position, no id, no cookies.
// Browsers that ask not to be tracked (Global Privacy Control or Do Not Track)
// send nothing. The service lists a square only once 5+ networks counted it.
//
// Off until the "interest-api" meta tag in community/index.html holds the vote
// service's address (after the Worker's interest tables are added).

export const SPARSE = 3;
export const ZOOM = 11;
const SEEN_STORE = 'cm-interest-seen';
const MAX_BATCH = 10;

let api;
const pending = new Map();

function meta(doc, name) {
  const el = doc && doc.querySelector && doc.querySelector(`meta[name="${name}"]`);
  return el ? String(el.getAttribute('content') || '').trim() : '';
}

export function interestApi(doc = globalThis.document, nav = globalThis.navigator) {
  if (api !== undefined && doc === globalThis.document) return api;
  const url = meta(doc, 'interest-api').replace(/\/+$/, '');
  const quiet = nav && (nav.globalPrivacyControl === true || nav.doNotTrack === '1');
  const out = !quiet && /^https:\/\/[a-z0-9.-]+$/i.test(url) ? url : '';
  if (doc === globalThis.document) api = out;
  return out;
}

/** The zoom-11 square ("11/x/y") holding a point. */
export function tileOf(lat, lng, z = ZOOM) {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return `${z}/${x}/${y}`;
}

function today() { return new Date().toISOString().slice(0, 10); }

function seenToday(tile, store = globalThis.localStorage) {
  try {
    const day = today();
    const seen = JSON.parse(store.getItem(SEEN_STORE) || '{}');
    if (seen.day !== day) { store.setItem(SEEN_STORE, JSON.stringify({ day, t: [tile] })); return false; }
    if (seen.t.includes(tile)) return true;
    seen.t.push(tile);
    store.setItem(SEEN_STORE, JSON.stringify(seen));
    return false;
  } catch { return pending.has(tile); }
}

function note(lat, lng, kind) {
  if (!interestApi() || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
  const t = tileOf(lat, lng);
  if (kind === 'f' && pending.get(t) === 'l') { pending.set(t, 'f'); return; }
  if (pending.has(t) || pending.size >= MAX_BATCH || seenToday(t)) return;
  pending.set(t, kind);
}

/** After the map moves: counts is the map's countsInView(), resourceCats the
 *  Local Resources categories (amenities like toilets don't count). */
export function noteView(view, counts, resourceCats) {
  if (!view || view.zoom < ZOOM) return;
  const shown = resourceCats.reduce((sum, cat) => sum + (counts[cat] || 0), 0);
  if (shown < SPARSE) note(view.lat, view.lng, 'l');
}

/** After a place opens: ref is its { lat, lng }. */
export function notePlace(ref, entries) {
  if (ref && entries < SPARSE) note(ref.lat, ref.lng, 'f');
}

export function flush(nav = globalThis.navigator) {
  const url = interestApi();
  if (!url || !pending.size || !nav || !nav.sendBeacon) return false;
  const tiles = [...pending].map(([t, k]) => ({ t, k }));
  pending.clear();
  return nav.sendBeacon(`${url}/interest`, new Blob([JSON.stringify({ tiles })], { type: 'text/plain' }));
}

export function startInterest(doc = globalThis.document) {
  if (!interestApi(doc)) return;
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') flush(); });
  globalThis.addEventListener('pagehide', () => flush());
}
