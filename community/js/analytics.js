// Google Analytics for the Community Map: one page view per visit, nothing else.
//
// People use this page to look for food relief, housing and other support, so it
// sends Google only what any page view needs: the page address without anything
// after it (no place, map position or search from the # part), the page title,
// the site that linked here (its address only) and screen size and language.
// It sends no searches, typed text, places, clicks or votes, and loads no Google
// script and sets no cookies. Each visit gets a fresh random id, so visits can't
// be linked together. Browsers that ask not to be tracked (Global Privacy Control
// or Do Not Track) send nothing.
//
// It posts the same single "page_view" hit that Google's own tag sends, to the
// same address. If Google ever changes that address, counts stop and the map is
// unaffected.
//
// The measurement ID is the one the rest of mahda.com.au uses (see index.html).

export const MEASUREMENT_ID = 'G-ZGWXJJ83MP';
export const COLLECT_URL = 'https://www.google-analytics.com/g/collect';
const LIVE_HOST = 'mahda.com.au';

const randomInt = (rand) => Math.floor(rand() * 2147483647) + 1;

function originOf(url) {
  try { return url ? new URL(url).origin + '/' : ''; } catch { return ''; }
}

// Returns the hit's address, or '' when nothing should be sent.
export function pageViewUrl({ loc, doc, nav, scr, now = Date.now(), rand = Math.random }) {
  if (!loc || loc.hostname !== LIVE_HOST) return '';
  if (nav && (nav.globalPrivacyControl === true || nav.doNotTrack === '1')) return '';
  const secs = Math.floor(now / 1000);
  const p = new URLSearchParams({
    v: '2',
    tid: MEASUREMENT_ID,
    _p: String(randomInt(rand)),
    cid: `${randomInt(rand)}.${secs}`,
    sid: String(secs),
    sct: '1',
    seg: '0',
    _fv: '1',
    _ss: '1',
    _nsi: '1',
    en: 'page_view',
    dl: loc.origin + loc.pathname,
    dt: (doc && doc.title) || '',
  });
  const dr = originOf(doc && doc.referrer);
  if (dr && dr !== loc.origin + '/') p.set('dr', dr);
  if (nav && nav.language) p.set('ul', String(nav.language).toLowerCase());
  if (scr && scr.width && scr.height) p.set('sr', `${scr.width}x${scr.height}`);
  return `${COLLECT_URL}?${p}`;
}

let sent = false;

export function countPageView(env = globalThis) {
  if (sent) return false;
  try {
    const url = pageViewUrl({ loc: env.location, doc: env.document, nav: env.navigator, scr: env.screen });
    if (!url) return false;
    sent = true;
    const nav = env.navigator;
    if (nav && typeof nav.sendBeacon === 'function' && nav.sendBeacon(url)) return true;
    if (typeof env.fetch === 'function') {
      env.fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true, credentials: 'omit' }).catch(() => {});
      return true;
    }
  } catch { /* Analytics never gets in the way of the map. */ }
  return false;
}
