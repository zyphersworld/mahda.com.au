// Fire and emergency monitor. Reads VicEmergency's public feed straight from
// the browser (it allows cross-site reads), every minute by default, and shows
// what is near the chosen area. Road checks use our separate Worker, no cookies.
import { AREAS, RADII, INTERVALS } from './areas.js?v=4';
import { loadNearby } from './states.js?v=2';
import { FEED_URL, selectItems, changes, conditionsFor, fdrClass, tfbOn, levelClass, statusClass } from './monitor.js?v=5';
import { warningWords, fdrWords } from './levels.js?v=1';
import { radioFor } from './radio.js?v=1';
import { createRoadMonitor, roadScope, roadSummary, VIC_TRAFFIC, ROAD_MAX_AGE } from './road-status.js?v=1';
import { warningProblem } from './feed-status.js?v=1';
import { countPageView } from '../js/analytics.js?v=d0c2bbff35';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('emerg.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('emerg.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};

const params = new URLSearchParams(location.search);

// Fire weather district by council area, where it is certain. Other towns
// still get warnings and incidents; fire danger then links to CFA.
const DISTRICT_BY_COUNCIL = { Glenelg: 'South West', 'Southern Grampians': 'South West', Moyne: 'South West', Warrnambool: 'South West', Corangamite: 'South West' };
let townRows = null;
let roadExpired = false;
async function loadTowns() {
  if (townRows) return townRows;
  const res = await fetch('vic-towns.json?v=1');
  townRows = (await res.json()).towns;
  return townRows;
}
const townLabel = (r) => `${r[0]} (${r[1]})`;
function areaFromTown(r) {
  return { id: `town:${r[0]}|${r[1]}`, name: `${r[0]} and district`, centre: [r[2], r[3]], radiusKm: 25, district: DISTRICT_BY_COUNCIL[r[1]] || '', towns: [r[0]], custom: true };
}
function findTown(rows, text) {
  const q = String(text || '').trim().toLowerCase();
  if (!q) return null;
  return rows.find((r) => townLabel(r).toLowerCase() === q) || rows.find((r) => r[0].toLowerCase() === q) || null;
}
const state = {
  area: AREAS.find((a) => a.id === params.get('area')) || AREAS.find((a) => a.id === store.get('area')) || AREAS[0],
  radius: Number(params.get('r')) || store.get('radius', null),
  every: store.get('every', 60),
  alerts: store.get('alerts', false),
  mine: null,              // [lat, lon] when "Use my location" is on (never stored)
  data: null,
  lastOk: 0,
  lastTry: 0,
  lastFail: 0,
  feedTime: null,
  seen: null,
  timer: 0,
  busy: false,
  showAllIncidents: false,
};
if (!RADII.includes(state.radius)) state.radius = state.area.radiusKm;
if (!INTERVALS.includes(state.every)) state.every = 60;

// ---------- time words ----------
const TZ = 'Australia/Melbourne';
const clock = new Intl.DateTimeFormat('en-AU', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const clockSec = new Intl.DateTimeFormat('en-AU', { timeZone: TZ, hour: 'numeric', minute: '2-digit', second: '2-digit' });
const dayClock = new Intl.DateTimeFormat('en-AU', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
function ago(d) {
  if (!d) return '';
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${m % 60} min ago`;
  return dayClock.format(d);
}
const when = (d) => (d ? `${Date.now() - d.getTime() > 20 * 3600e3 ? dayClock.format(d) : clock.format(d)} (${ago(d)})` : 'time not given');

// ---------- small DOM helper (text only, never HTML from the feed) ----------
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}

const centre = () => state.mine || state.area.centre;
const placeWord = () => (state.mine ? 'you' : state.area.name.replace(/ and district$/, ''));
function awayWord(it) {
  if (it.inside) return state.mine ? 'covers where you are' : `covers ${placeWord()}`;
  if (it.shapes.length && it.edgeKm != null) return `edge ${Math.max(1, Math.round(it.edgeKm))} km from ${placeWord()}`;
  return it.km != null ? `${Math.round(it.km)} km ${it.dir} of ${placeWord()}` : '';
}
const levelWord = (it) => (it.level === 'Met' ? 'Weather warning' : it.level);
const warningHealth = () => warningProblem({ failed: state.lastFail > state.lastOk, checkedAt: state.lastOk,
  sourceTime: state.feedTime, partial: !!state.otherFeedFailed || (state.otherFeeds || []).some(f => !f.ok) });

// ---------- rendering ----------
function renderWarnings(list) {
  const ol = $('warnings');
  ol.replaceChildren();
  $('w-title').textContent = list.length ? `Warnings (${list.length})` : 'Warnings';
  if (!list.length) {
    ol.append(el('li', { class: 'empty', text: warningHealth() ? 'Current warnings could not be confirmed. Check VicEmergency and other official sources.' : `No warnings reported within ${state.radius} km in the checked feed from ${clock.format(new Date(state.lastOk))}. That is not an all-clear.` }));
    return;
  }
  for (const w of list) {
    const cls = levelClass(w.level);
    const body = w.body ? el('details', {}, el('summary', { text: 'Read the full warning' }), el('p', { class: 'body', text: w.body })) : null;
    ol.append(el('li', { class: `item warn ${cls}${w.fresh ? ' fresh' : ''}`, 'data-id': w.id },
      el('p', { class: 'badge', text: [levelWord(w), w.type].filter(Boolean).join(' · ') }),
      el('h3', { text: w.location || w.name || 'Location not given' }),
      warningWords(w.level) ? el('p', { class: 'what', text: warningWords(w.level) }) : null,
      el('p', { class: 'meta', text: [awayWord(w), `Updated ${when(w.updated)}`].filter(Boolean).join(' · ') }),
      body,
      el('p', { class: 'src' }, `Source: ${w.org || w.via} via `, el('a', { href: w.link, text: w.via })),
    ));
  }
}

function renderIncidents(list) {
  const ol = $('incidents');
  const btn = $('more-incidents');
  ol.replaceChildren();
  $('i-title').textContent = list.length ? `Incidents within ${state.radius} km (${list.length})` : `Incidents within ${state.radius} km`;
  if (!list.length) {
    ol.append(el('li', { class: 'empty', text: warningHealth() ? 'Current incidents could not be confirmed. Check official sources.' : `No incidents reported within ${state.radius} km in the checked feed from ${clock.format(new Date(state.lastOk))}.` }));
    btn.hidden = true;
    return;
  }
  // Finished incidents (safe, complete) are folded away until asked for.
  const active = list.filter((i) => statusClass(i.status) !== 'done');
  const shown = state.showAllIncidents || !active.length ? list : active;
  for (const i of shown) {
    const facts = [i.status, i.size && `${i.size} size`, i.resources != null && `${i.resources} vehicles or crews`].filter(Boolean).join(' · ');
    ol.append(el('li', { class: `item inc ${statusClass(i.status)}${i.fresh ? ' fresh' : ''}`, 'data-id': i.id },
      el('p', { class: 'badge', text: [i.level, i.type !== i.level && i.type].filter(Boolean).join(' · ') }),
      el('h3', { text: i.location || i.name || 'Location not given' }),
      el('p', { class: 'meta', text: [facts, awayWord(i)].filter(Boolean).join(' · ') }),
      el('p', { class: 'meta', text: `Updated ${when(i.updated)}` }),
      el('p', { class: 'src' }, `Source: ${i.org || i.via} via `, el('a', { href: i.link, text: i.via })),
    ));
  }
  const hidden = list.length - shown.length;
  btn.hidden = !(hidden > 0 || state.showAllIncidents) || active.length === list.length;
  btn.textContent = state.showAllIncidents ? 'Hide finished incidents' : `Show ${hidden} finished incident${hidden === 1 ? '' : 's'}`;
}

function renderHero(warnings, incidents) {
  const hero = $('hero');
  const top = warnings[0];
  $('hero-kick').textContent = `Highest warning near ${placeWord()}`;
  const problem = warningHealth();
  if (problem) {
    hero.className = 'hero info';
    $('hero-big').textContent = 'Updates unavailable or incomplete';
    $('hero-act').textContent = `${problem} Check VicEmergency directly.${top ? ` Previous or partial feed showed: ${levelWord(top)} — ${top.location || 'location not given'}.` : ''}`;
  } else if (top) {
    hero.className = `hero ${top.level === 'Met' ? 'info' : levelClass(top.level)}`;
    $('hero-big').textContent = levelWord(top);
    $('hero-act').textContent = [top.location, warningWords(top.level)].filter(Boolean).join('. ').replace(/\.\./g, '.');
  } else {
    const going = incidents.filter((i) => statusClass(i.status) === 'active').length;
    hero.className = 'hero none';
    $('hero-big').textContent = 'No warnings reported';
    $('hero-act').textContent = `No VicEmergency warnings within ${state.radius} km in the feed from ${clock.format(new Date(state.lastOk))}${going ? `, but ${going} incident${going === 1 ? ' is' : 's are'} still going` : ''}. That is not an all-clear.`;
  }
}

function renderConditions(fc) {
  const box = $('conditions');
  const { fdr, tfb } = conditionsFor(fc, state.area.district);
  if (!fdr && !tfb) {
    box.hidden = false;
    box.replaceChildren(el('p', { class: 'src' }, `Fire danger and Total Fire Ban for ${placeWord()}: see `, el('a', { href: 'https://www.cfa.vic.gov.au/warnings-and-restrictions/fire-bans-ratings-and-restrictions/total-fire-bans-fire-danger-ratings', text: 'CFA ratings and bans by district' }), '.'));
    return;
  }
  box.hidden = false;
  box.replaceChildren(
    fdr ? el('p', { class: `fdr ${fdrClass(fdr)}` }, el('span', { text: `Fire danger today, ${state.area.district}` }), el('b', { text: fdr }), fdrWords(fdr) ? el('span', { class: 'what', text: fdrWords(fdr) }) : null) : null,
    tfb ? el('p', { class: `tfb ${tfbOn(tfb) ? 'on' : ''}` }, el('span', { text: 'Total Fire Ban' }), el('b', { text: tfb })) : null,
    el('p', { class: 'src' }, 'From the VicEmergency feed. Ratings and bans: ', el('a', { href: 'https://www.cfa.vic.gov.au/warnings-and-restrictions/fire-bans-ratings-and-restrictions/total-fire-bans-fire-danger-ratings', text: 'CFA' }), '. What warning levels mean: ', el('a', { href: 'https://www.australianwarningsystem.com.au/', text: 'Australian Warning System' }), '.'),
  );
}

function renderStatus() {
  const line = $('status-line');
  const parts = [];
  if (state.lastOk) parts.push(`Checked ${clockSec.format(new Date(state.lastOk))}`);
  if (state.feedTime) parts.push(`feed updated ${clock.format(state.feedTime)} (${ago(state.feedTime)})`);
  const next = state.timer ? Math.max(0, Math.round((state.lastTry + state.every * 1000 - Date.now()) / 1000)) : null;
  if (state.busy) parts.push('checking now…');
  else if (next != null && !document.hidden) parts.push(`next check in ${next}s`);
  for (const f of state.otherFeeds || []) parts.push(`${f.source.short} ${f.ok ? 'checked' : 'could not load'}`);
  line.textContent = parts.length ? parts.join(' · ') : 'Checking VicEmergency…';
  const stale = $('stale');
  const problem = state.lastOk || state.lastFail ? warningHealth() : '';
  stale.hidden = !problem;
  stale.textContent = problem ? `${problem} ${state.lastOk ? 'Displayed information is from the previous or partial feed. ' : ''}Check VicEmergency directly.` : '';
  $('live-dot').className = `live-dot ${!state.lastOk ? 'wait' : stale.hidden ? 'ok' : 'old'}`;
  // Detect expiry even between fetches; refresh the headline and empty rows
  // without disturbing an open warning or its keyboard focus.
  if (state.data && problem !== state.renderedWarningHealth) {
    renderAll();
  }
  if (!roadExpired && roadMonitor.snapshot?.status === 'ok' && Date.now() - roadMonitor.snapshot.fetched.getTime() > ROAD_MAX_AGE) {
    roadExpired = true;
    renderRoads(roadMonitor.snapshot);
  }

}

// Lists are rebuilt on every check, so keep what the reader had open or focused.
function keepPlace() {
  const open = new Set([...document.querySelectorAll('.items li[data-id] details[open]')].map((d) => d.closest('li').dataset.id));
  const f = document.activeElement;
  const li = f && f.closest ? f.closest('.items li[data-id]') : null;
  const focus = li ? { id: li.dataset.id, tag: f.tagName } : null;
  return () => {
    for (const id of open) {
      const d = document.querySelector(`.items li[data-id="${CSS.escape(id)}"] details`);
      if (d) d.open = true;
    }
    if (focus) {
      const again = document.querySelector(`.items li[data-id="${CSS.escape(focus.id)}"] ${focus.tag === 'A' ? 'a' : 'summary'}`);
      if (again) again.focus({ preventScroll: true });
    }
  };
}

// ---------- radio for the chosen area ----------
let lastRadio = null;
function renderRadio() {
  if (lastRadio === state.area.id) return;
  lastRadio = state.area.id;
  $('radio-title').textContent = `Emergency radio near ${state.area.name.replace(/ and district$/, '')}:`;
  $('radio').replaceChildren(...radioFor(state.area.id).map((s) => el('li', { class: `station ${s.role}` },
    el('span', { class: 'st-name' }, el('b', { text: s.name }), ' ',
      el('span', { class: 'st-role', text: s.role === 'emergency' ? 'emergency broadcaster' : 'community radio' })),
    el('span', { class: 'st-freq', text: s.freq || 'Frequency not confirmed here, see the station' }),
    el('a', { class: 'st-go', href: s.href, rel: 'noopener', text: s.cta }))));
}

function renderAll() {
  renderRadio();
  if (!state.data) return;
  state.renderedWarningHealth = warningHealth();
  const restore = keepPlace();
  const { warnings, incidents } = selectItems(state.data, { centre: centre(), radiusKm: state.radius, towns: state.mine ? [] : state.area.towns });
  const { seen, fresh } = changes(state.seen, [...warnings, ...incidents]);
  const freshIds = new Set(fresh.map((f) => f.id));
  for (const it of [...warnings, ...incidents]) it.fresh = freshIds.has(it.id);
  if (state.seen && fresh.length) announce(fresh);
  state.seen = seen;
  renderHero(warnings, incidents);
  renderConditions(state.data);
  renderWarnings(warnings);
  renderIncidents(incidents);
  restore();
  drawMap(warnings, incidents);
  document.title = `${warnings.length ? `(${warnings.length}) ` : ''}Fire and emergency monitor — ${state.area.name}`;
}

// ---------- alerts ----------
function announce(fresh) {
  const words = fresh.slice(0, 3).map((f) => `${f.kind === 'warning' ? levelWord(f) : `${f.level} ${f.status}`.trim()}: ${f.location}`);
  $('announce').textContent = `New or changed: ${words.join('; ')}`;
  if (!state.alerts) return;
  try { navigator.vibrate && navigator.vibrate([300, 120, 300]); } catch { /* not supported */ }
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const title = fresh.length === 1 ? words[0] : `${fresh.length} new or changed items near ${placeWord()}`;
  const opts = { body: 'Check VicEmergency for the official warning. Tap to open the monitor.', tag: 'emerg-' + fresh[0].id, renotify: true };
  navigator.serviceWorker?.getRegistration?.('./').then((reg) => {
    if (reg) return reg.showNotification(title, opts);
    new Notification(title, opts); // desktop browsers
  }).catch(() => { try { new Notification(title, opts); } catch { /* phones without a worker */ } });
}

async function toggleAlerts() {
  if (state.alerts) { state.alerts = false; store.set('alerts', false); paintAlerts(); return; }
  if ('Notification' in window && Notification.permission !== 'granted') {
    try { await Notification.requestPermission(); } catch { /* old Safari */ }
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  state.alerts = true;
  store.set('alerts', true);
  paintAlerts();
}
function paintAlerts() {
  const b = $('alerts');
  b.setAttribute('aria-pressed', String(state.alerts));
  const denied = 'Notification' in window && Notification.permission === 'denied';
  b.textContent = state.alerts ? 'Alerts on: tap to turn off' : 'Alert me about new warnings';
  $('alerts-note').textContent = state.alerts && denied
    ? 'Your browser blocks notifications for this site, so alerts will only show on the page and vibrate. They only work while this page is open.'
    : 'Alerts only work while this page is open on your phone or computer. They are not a replacement for the VicEmergency app, which can alert you when it is closed.';
}

// ---------- road closures (only when the roads-api meta tag is filled in) ----------
const ROADS_API = (document.querySelector('meta[name="roads-api"]')?.content || '').replace(/\/+$/, '');
const roadMonitor = createRoadMonitor({ api: ROADS_API, getScope: () => roadScope(state.area, state.radius), onChange: (value) => { roadExpired = false; renderRoads(value); } });
function checkRoads() { return roadMonitor.refresh(); }
function renderRoads(roads) {
  if (!ROADS_API) return;
  $('roads-box').hidden = false;
  const ol = $('roads');
  ol.replaceChildren();
  ol.append(el('li', { class: 'empty' }, roadSummary(roads, when), ' ', el('a', { href: VIC_TRAFFIC, text: 'Open official VicTraffic' })));
  if (!roads || roads.status !== 'ok' || Date.now() - roads.fetched.getTime() > ROAD_MAX_AGE || !roads.items.length) return;
  // The feed writes road and place names in capitals; show them in normal case.
  const soft = (v) => String(v || '').replace(/\b[A-Z][A-Z']+\b/g, (w) => w[0] + w.slice(1).toLowerCase());
  for (const r of roads.items) {
    const closed = /clos/i.test(`${r.type} ${r.impact}`);
    const road = soft(r.road), near = soft(r.near), locality = soft(r.locality);
    const updated = r.updated ? new Date(r.updated) : null;
    ol.append(el('li', { class: `item road${closed ? ' closed' : ''}` },
      el('p', { class: 'badge', text: [...new Set([r.type, r.subType].filter(Boolean))].join(' · ') || 'Road disruption' }),
      el('h3', { text: [road, locality].filter(Boolean).join(', ') || 'Road not named' }),
      near ? el('p', { class: 'what', text: near }) : null,
      el('p', { class: 'meta', text: [r.impact, r.direction, r.status].filter(Boolean).join(' · ') }),
      r.description ? el('p', { class: 'meta', text: r.description }) : null,
      el('p', { class: 'src', text: `Updated ${when(updated && Number.isFinite(updated.getTime()) ? updated : null)}` }),
    ));
  }
}

// ---------- fetching ----------
async function check() {
  if (state.busy) return;
  state.busy = true;
  state.lastTry = Date.now();
  // Roads are independent of the warning feed, including when it is down.
  checkRoads();
  renderStatus();
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 25000);
    const res = await fetch(FEED_URL, { cache: 'no-store', signal: ctl.signal, credentials: 'omit' });
    clearTimeout(t);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const fc = await res.json();
    if (!fc || !Array.isArray(fc.features)) throw new Error('unexpected feed');
    // Neighbouring states' official feeds, only when the watched area reaches them.
    try {
      const near = await loadNearby(centre(), state.radius);
      if (near.features.length) fc.features = fc.features.concat(near.features);
      state.otherFeeds = near.feeds;
      state.otherFeedFailed = false;
    } catch { state.otherFeeds = []; state.otherFeedFailed = true; }
    state.data = fc;
    state.lastOk = Date.now();
    const lu = fc.properties && fc.properties.lastUpdated ? new Date(fc.properties.lastUpdated) : null;
    state.feedTime = lu && !Number.isNaN(lu.getTime()) ? lu : null;
    renderAll();
  } catch {
    state.lastFail = Date.now();
    if (state.data) renderAll();
    else {
      $('hero-big').textContent = 'Updates unavailable';
      $('hero-act').textContent = 'Could not load VicEmergency. Check the official warnings directly.';
      for (const id of ['warnings', 'incidents']) $(id).replaceChildren(el('li', { class: 'empty', text: 'Could not load VicEmergency just now. Trying again shortly.' }));
    }
  } finally {
    state.busy = false;
    schedule();
    renderStatus();
  }
}

function schedule() {
  clearTimeout(state.timer);
  state.timer = document.hidden ? 0 : setTimeout(check, state.every * 1000);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { clearTimeout(state.timer); state.timer = 0; return; }
  if (Date.now() - state.lastTry > 15000) check(); else schedule();
});
window.addEventListener('online', () => check());
setInterval(() => { if (!document.hidden) renderStatus(); }, 1000);
// Re-draw "x min ago" words once a minute even between checks.
setInterval(() => { if (!document.hidden && state.data) { const s = state.seen; renderAll(); state.seen = s; } }, 60000);

// ---------- map (Leaflet, loaded after the lists) ----------
let map = null, layer = null, ring = null, leafletLoading = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (leafletLoading) return leafletLoading;
  leafletLoading = new Promise((ok, fail) => {
    document.head.append(el('link', { rel: 'stylesheet', href: '../vendor/leaflet/leaflet.css' }));
    const s = el('script', { src: '../vendor/leaflet/leaflet.js' });
    s.onload = ok; s.onerror = fail;
    document.head.append(s);
  });
  return leafletLoading;
}
const COLOURS = { emergency: '#c92a2a', watch: '#e8590c', advice: '#f0b400', info: '#4c6ef5', active: '#e03131', controlling: '#f76707', controlled: '#2f9e44', done: '#868e96' };
async function drawMap(warnings, incidents) {
  try { await loadLeaflet(); } catch { $('map').textContent = 'The map could not load. The lists above are complete.'; return; }
  const L = window.L;
  if (!map) {
    map = L.map('map', { scrollWheelZoom: false, zoomControl: true }).setView(centre(), 10);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '' }).addTo(map);
    layer = L.layerGroup().addTo(map);
  }
  layer.clearLayers();
  if (ring) ring.remove();
  ring = L.circle(centre(), { radius: state.radius * 1000, color: '#555', weight: 1, dashArray: '4 6', fill: false, interactive: false }).addTo(map);
  for (const w of [...warnings].reverse()) {
    const c = COLOURS[levelClass(w.level)];
    for (const s of w.shapes) L.polygon(s, { color: c, weight: 2, fillOpacity: 0.18 }).bindPopup(`${w.level}: ${w.location}`.replace(/[<>&]/g, '')).addTo(layer);
  }
  for (const i of incidents) {
    if (!i.point) continue;
    const c = COLOURS[statusClass(i.status)];
    L.circleMarker(i.point, { radius: 8, color: '#111', weight: 1.5, fillColor: c, fillOpacity: 0.95 })
      .bindPopup(`${i.level} · ${i.status}: ${i.location}`.replace(/[<>&]/g, '')).addTo(layer);
  }
  L.circleMarker(centre(), { radius: 5, color: '#111', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(layer);
  if (!map._fitted || map._fitKey !== `${centre()}|${state.radius}`) {
    map.fitBounds(L.latLng(centre()).toBounds(state.radius * 2000), { padding: [8, 8] });
    map._fitted = true;
    map._fitKey = `${centre()}|${state.radius}`;
  }
}

// ---------- controls ----------
function fillSelect(sel, values, current, word) {
  sel.replaceChildren(...values.map((v) => el('option', { value: v.value ?? v, selected: String(v.value ?? v) === String(current), text: v.label ?? word(v) })));
}
function fillAreas() {
  const list = AREAS.map((a) => ({ value: a.id, label: a.name }));
  if (state.area.custom) list.unshift({ value: state.area.id, label: state.area.name });
  fillSelect($('area'), list, state.area.id);
}
fillAreas();
fillSelect($('radius'), RADII, state.radius, (r) => `${r} km`);
fillSelect($('every'), INTERVALS, state.every, (s) => (s < 60 ? `${s} seconds` : s === 60 ? '1 minute' : `${s / 60} minutes`));

$('area').addEventListener('change', (e) => {
  if (state.area.custom && e.target.value === state.area.id) return;
  state.area = AREAS.find((a) => a.id === e.target.value) || AREAS[0];
  fillAreas();
  state.mine = null; $('near').textContent = 'Use my location';
  store.set('area', state.area.id);
  state.seen = null;
  checkRoads();
  renderAll();
});
$('radius').addEventListener('change', (e) => { state.radius = Number(e.target.value); store.set('radius', state.radius); state.seen = null; checkRoads(); renderAll(); });
$('every').addEventListener('change', (e) => { state.every = Number(e.target.value); store.set('every', state.every); schedule(); renderStatus(); });
$('refresh').addEventListener('click', () => check());
$('alerts').addEventListener('click', toggleAlerts);
$('more-incidents').addEventListener('click', () => { state.showAllIncidents = !state.showAllIncidents; const s = state.seen; renderAll(); state.seen = s; });
$('near').addEventListener('click', () => {
  if (state.mine) { state.mine = null; $('near').textContent = 'Use my location'; state.seen = null; renderAll(); return; }
  if (!navigator.geolocation) return;
  $('near').textContent = 'Finding you…';
  navigator.geolocation.getCurrentPosition((p) => {
    state.mine = [p.coords.latitude, p.coords.longitude];
    $('near').textContent = 'Stop using my location';
    state.seen = null;
    renderAll();
  }, () => { $('near').textContent = 'Location not available'; }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
});

function useTown(r) {
  state.area = areaFromTown(r);
  state.radius = RADII.includes(state.radius) ? state.radius : 25;
  state.mine = null; $('near').textContent = 'Use my location';
  store.set('area', state.area.id);
  state.seen = null;
  fillAreas();
  $('town').value = '';
  $('town-msg').textContent = '';
  $('town-pick').open = false;
  checkRoads();
  renderAll();
}
$('town').addEventListener('focus', async () => {
  if ($('town-list').children.length) return;
  try {
    const rows = await loadTowns();
    $('town-list').replaceChildren(...rows.map((r) => el('option', { value: townLabel(r) })));
  } catch { /* the form still says when a town can't be found */ }
}, { once: true });
$('town-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const r = findTown(await loadTowns(), $('town').value);
    if (r) useTown(r);
    else $('town-msg').textContent = 'No Victorian town by that name in the list. Try the nearest bigger town.';
  } catch { $('town-msg').textContent = 'The town list could not load. Try again.'; }
});
$('town').addEventListener('change', async () => {
  try { const r = findTown(await loadTowns(), $('town').value); if (r) useTown(r); } catch { /* submit handles errors */ }
});
// A town from the address (?town=Name) or from last time.
{
  const want = params.get('town') || (!params.get('area') && String(store.get('area', '')).startsWith('town:') ? store.get('area').slice(5).replace('|', ' (') + ')' : '');
  if (want) loadTowns().then((rows) => { const r = findTown(rows, want); if (r) useTown(r); }).catch(() => {});
}

paintAlerts();
if (state.alerts && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
renderRadio();
check();
countPageView();
