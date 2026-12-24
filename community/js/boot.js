import { createSavedResources, resourceSnapshot, savedResourceId, isInSavedScope, SAVED_RESOURCES_KEY } from './saved-resources.js?v=e3de6e32de';
import {
  STATES, STATE_NAMES, PIN_CATS, AMENITY_GROUPS, AMENITY_STYLE, CAT_STYLE,
  LAYER_STORE, THEME_STORE, GLOW_STORE, WHEEL_STORE, ZOOM_SPEEDS, HELP_STORE, GROUP_STORE, DRAWER_STORE, PIN_TAG_STORE, EMERG_STORE, esc, safeUrl, telHref, reduceMotion, osmUrl, styleOf, defaultOn,
  pinTag,
} from './config.js?v=ef6e84e0b3';
import { getBase, loadBase, loadTowns, loadAmenityIndex, searchPlaces, loadPlace, lgasOf, nearestTown } from './data.js?v=20cb086613';
import { mountMap } from './mapview.js?v=89b59ae670';
import { rankResources } from './rank.js?v=0dc7e9689b';
import { votesOn, loadVotes, voteKey, voteControls, castVote } from './votes.js?v=c1c0313996';
import { countPageView } from './analytics.js?v=d0c2bbff35';
import { startInterest, noteView, notePlace } from './interest.js?v=5f11c167ea';
import { mountEmergency } from './emergency.js?v=5d0268cc27';

const $ = (s) => document.querySelector(s);
const reduce = reduceMotion();
let theme = document.documentElement.dataset.theme || 'light';
// Dark mode comes in two neon looks: cool (cyan and pink) and warm (orange and gold).
let glow = document.documentElement.dataset.glow === 'warm' ? 'warm' : 'cool';
const LOOKS = [
  { id: 'light', name: 'Light', meta: '#efe2cc' },
  { id: 'cool', name: 'Cool neon', meta: '#010204' },
  { id: 'warm', name: 'Warm neon', meta: '#0a0402' },
];
const lookNow = () => (theme === 'dark' ? glow : 'light');
let layerChoice = readJSON(LAYER_STORE) || {};
let groupsOpen = readJSON(GROUP_STORE) || { resources: true, essentials: true };
let amenityHave = null;
let selected = null;
let mapApi = null;
let towns = [];
let suggest = [];
let suggestI = -1;
let returnFocus = null;
let placeCounts = {};
let railMore = false;
let drawerWanted = readFlag(DRAWER_STORE, true);
let pinTagsOn = readFlag(PIN_TAG_STORE, true);
let emergencyApi = null;
let alertsLayerOn = true;
let emergenciesOn = readFlag(EMERG_STORE, false);
let mode = 'national';
let placeToken = 0;
let paintTimer = 0;
const savedResources = createSavedResources();
let savedScope = 'all';
let localSavable = new Map();

function readJSON(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v && typeof v === 'object' ? v : null;
  } catch { return null; }
}
function readFlag(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    if (v === null || v === '') return fallback;
    const p = JSON.parse(v);
    return typeof p === 'boolean' ? p : fallback;
  } catch { return fallback; }
}
function readZoomSpeed() {
  try { const v = String(localStorage.getItem(WHEEL_STORE) || ''); return ZOOM_SPEEDS.some((z) => z.id === v) ? v : 'normal'; } catch { return 'normal'; }
}
let zoomSpeed = readZoomSpeed();
function setZoomSpeed(id) {
  if (!ZOOM_SPEEDS.some((z) => z.id === id)) return;
  zoomSpeed = id;
  try { localStorage.setItem(WHEEL_STORE, id); } catch { /* private mode */ }
  if (mapApi) mapApi.setZoomSpeed(id);
  say(`Scroll zoom speed: ${ZOOM_SPEEDS.find((z) => z.id === id).name}.`);
}
function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } }
const layerOn = (id) => (Object.prototype.hasOwnProperty.call(layerChoice, id) ? !!layerChoice[id] : defaultOn(id));
function enabledList() {
  const ids = [...PIN_CATS, ...Object.keys(AMENITY_STYLE)].filter((id) => amenityHave ? (!AMENITY_STYLE[id] || amenityHave.has(id)) : true);
  return ids.filter(layerOn);
}

function say(text) { const n = $('#live'); if (n) n.textContent = text; }

let townsP = null;
function ensureTowns(force) {
  if (towns.length) return Promise.resolve(towns);
  if (!force && (!mapApi || mapApi.view().zoom < 5)) return Promise.resolve([]);
  if (!townsP) {
    townsP = loadTowns().then((list) => { towns = list; if (mapApi) mapApi.setTowns(list); return list; }).catch((err) => { townsP = null; throw err; });
  }
  return townsP;
}
let amenitiesP = null;
function ensureAmenities() {
  if (amenitiesP) return amenitiesP;
  amenitiesP = loadAmenityIndex().then((idx) => {
    amenityHave = new Set(idx.layers || []);
    renderLayers();
    if (mapApi) mapApi.setLayers(layerOn);
    return idx;
  }).catch((err) => { amenitiesP = null; throw err; });
  return amenitiesP;
}

function hashViewport(parts) {
  if (parts.length !== 3 || parts.some((part) => !part || !part.trim())) return {};
  const [zoom, lat, lng] = parts.map(Number);
  if (![zoom, lat, lng].every(Number.isFinite) || zoom < 3 || zoom > 18 ||
      Math.abs(lat) > 90 || Math.abs(lng) > 180) return {};
  return { zoom, lat, lng };
}

function parseHash() {
  let parts;
  try {
    parts = (location.hash || '').replace(/^#/, '').split('/').map(decodeURIComponent);
  } catch {
    // A cut-off or malformed shared URL should still open the default map.
    return {};
  }
  if (!parts[0]) return {};
  if (parts[0] === 'map') {
    return { ...hashViewport(parts.slice(1, 4)), layers: (parts[4] || '').split('|').filter(Boolean) };
  }
  if (parts.length === 1 && parts[0] && parts[0] !== 'places') return { q: parts[0] };
  if (parts[0] !== 'places' || !STATES.includes(parts[1]) || !parts[2]) return {};
  const out = { st: parts[1], lga: parts[2], town: '', district: '', layers: [] };
  let i = 3;
  if (parts[i] === 'district') { out.district = parts[i + 1] || ''; i += 2; }
  else if (parts[i] && Number.isNaN(Number(parts[i]))) { out.town = parts[i]; i += 1; }
  if (parts[i] && !Number.isNaN(Number(parts[i])) && parts[i + 1]) {
    Object.assign(out, hashViewport(parts.slice(i, i + 3))); i += 3;
  }
  if (parts[i]) out.layers = parts[i].split('|').filter(Boolean);
  return out;
}

function placeHash(sel) {
  let path = `places/${sel.st}/${encodeURIComponent(sel.lga)}`;
  if (sel.district) path += '/district/' + encodeURIComponent(sel.district);
  else if (sel.town) path += '/' + encodeURIComponent(sel.town);
  return path;
}

function writeHash() {
  if (!mapApi) return;
  const v = mapApi.view();
  const layers = enabledList().join('|');
  const center = `${v.zoom.toFixed(2)}/${v.lat.toFixed(4)}/${v.lng.toFixed(4)}`;
  const path = selected ? placeHash(selected) : 'map';
  history.replaceState(null, '', `${location.pathname}#${path}/${center}/${layers}`);
}

function wirePlaceLink(panel) {
  const button = panel.querySelector('[data-copy-place]');
  const link = panel.querySelector('[data-place-link]');
  if (!navigator.clipboard?.writeText) {
    button.hidden = true;
    link.hidden = false;
    return;
  }
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(link.href);
      button.textContent = 'Place link copied';
      say('Place link copied.');
    } catch {
      link.hidden = false;
      say('Clipboard unavailable. Use the place link instead.');
      if (document.activeElement === button) link.focus();
    }
  });
}

function applyHashLayers(list) {
  if (!list || !list.length) return;
  const on = new Set(list);
  for (const id of [...PIN_CATS, ...Object.keys(AMENITY_STYLE)]) layerChoice[id] = on.has(id);
  save(LAYER_STORE, layerChoice);
}

const STATE_TINT = {
  NSW: '#1a4f86', VIC: '#0e6a58', QLD: '#8a4e16', SA: '#7a3050',
  WA: '#8a6412', TAS: '#1a5570', NT: '#8a3a28', ACT: '#3a3a78',
};
function paintThemeBtn() {
  const b = $('#theme-btn');
  const i = LOOKS.findIndex((l) => l.id === lookNow());
  const now = LOOKS[i];
  const next = LOOKS[(i + 1) % LOOKS.length];
  b.setAttribute('aria-label', `Map look: ${now.name}. Switch to ${next.name}`);
  b.title = `${now.name} (switch to ${next.name})`;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = now.meta;
  for (const r of document.querySelectorAll('input[name="map-look"]')) r.checked = r.value === now.id;
}
// Saved as plain words so the page's first script can read them before the
// map loads, which stops a flash of the wrong look.
function saveWord(key, v) { try { localStorage.setItem(key, v); } catch { /* private mode */ } }
// The short explainer. It opens once on a first visit and from the ? button.
// A native dialog traps focus and closes with Escape.
let helpReturn = null;
function openHelp() {
  const d = $('#help');
  if (!d || d.open) return;
  helpReturn = document.activeElement;
  if (typeof d.showModal === 'function') d.showModal();
  else d.setAttribute('open', '');
  const ok = d.querySelector('.help-ok');
  if (ok) ok.focus();
}
function wireHelp() {
  const d = $('#help');
  if (!d) return;
  $('#help-btn').addEventListener('click', openHelp);
  // A click outside the card lands on the dialog itself, which closes it.
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => {
    saveWord(HELP_STORE, '1');
    if (helpReturn && document.contains(helpReturn)) helpReturn.focus();
    helpReturn = null;
  });
}
function helpSeen() {
  try { return localStorage.getItem(HELP_STORE) === '1'; } catch { return true; }
}
async function setLook(id) {
  if (!LOOKS.some((l) => l.id === id) || id === lookNow()) return;
  theme = id === 'light' ? 'light' : 'dark';
  if (id !== 'light') glow = id;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.glow = glow;
  saveWord(THEME_STORE, theme);
  saveWord(GLOW_STORE, glow);
  paintThemeBtn();
  if (mapApi) await mapApi.setTheme(theme, glow);
}

function renderLayers() {
  const root = $('#layers');
  const groups = [
    { id: 'resources', title: 'Local resources', note: 'Contacts with a mapped location.', layers: PIN_CATS.map((id) => ({ id, label: id, ...CAT_STYLE[id] })) },
    ...AMENITY_GROUPS.map((g) => ({ ...g, layers: g.layers.filter((l) => !amenityHave || amenityHave.has(l.id)) })),
  ];
  const tags = `<div class="layer-group"><p class="layer-note">Small category names under pins, such as Library or Food relief, when you zoom in close.</p><label class="layer-row"><input type="checkbox" id="pin-tags-toggle" ${pinTagsOn ? 'checked' : ''}><i class="swatch tag-swatch" aria-hidden="true"><svg><use href="#i-tag"></use></svg></i><span class="name">Names on pins</span></label></div>`;
  const looks = `<fieldset class="layer-group look-group"><legend class="layer-note">Map look</legend>${LOOKS.map((l) => `<label class="look-row"><input type="radio" name="map-look" value="${l.id}" ${l.id === lookNow() ? 'checked' : ''}><span class="look-swatch ${l.id}" aria-hidden="true"></span><span class="name">${esc(l.name)}</span></label>`).join('')}</fieldset>`;
  const alerts = `<div class="layer-group"><p class="layer-note">Official VicEmergency warnings and incidents. Separate from Local Resources pins.</p><label class="layer-row"><input type="checkbox" id="alerts-toggle" ${alertsLayerOn ? 'checked' : ''}><i class="swatch" style="--c:#c44858" aria-hidden="true"><svg><use href="#i-siren"></use></svg></i><span class="name">Live Alerts</span></label></div>`;
  const speeds = `<fieldset class="layer-group look-group"><legend class="layer-note">Scroll zoom speed (mouse wheel and trackpad)</legend>${ZOOM_SPEEDS.map((z) => `<label class="look-row"><input type="radio" name="zoom-speed" value="${z.id}" ${z.id === zoomSpeed ? 'checked' : ''}><span class="name">${esc(z.name)}</span></label>`).join('')}</fieldset>`;
  root.innerHTML = `<h2>Layers</h2>` + looks + speeds + tags + alerts + groups.filter((g) => g.layers.length).map((g) => {
    const open = groupsOpen[g.id] !== false && (groupsOpen[g.id] === true || g.id === 'resources' || g.id === 'essentials');
    const rows = g.layers.map((l) => {
      const glyph = l.icon ? `<svg aria-hidden="true"><use href="#i-${esc(l.icon)}"></use></svg>` : esc(l.mark || '•');
      return `<label class="layer-row"><input type="checkbox" data-layer="${esc(l.id)}" ${layerOn(l.id) ? 'checked' : ''}><i class="swatch" style="--c:${l.color}" aria-hidden="true">${glyph}</i><span class="name">${esc(l.label)}</span></label>`;
    }).join('');
    return `<div class="layer-group"><div class="layer-bar"><button type="button" class="disc" data-group="${esc(g.id)}" aria-expanded="${open ? 'true' : 'false'}" aria-controls="lg-${esc(g.id)}">${esc(g.title)}</button><button type="button" class="bulk" data-all="${esc(g.id)}" data-on="1">All on</button><button type="button" class="bulk" data-all="${esc(g.id)}" data-on="0">All off</button></div><div id="lg-${esc(g.id)}" ${open ? '' : 'hidden'}>${g.note ? `<p class="layer-note">${esc(g.note)}</p>` : ''}${rows}</div></div>`;
  }).join('');
}

let emergencyWarnings = 0;

function setPinTags(on) {
  pinTagsOn = !!on;
  save(PIN_TAG_STORE, pinTagsOn);
  if (mapApi) mapApi.setPinTags(pinTagsOn);
  const box = $('#pin-tags-toggle');
  if (box) box.checked = pinTagsOn;
  renderRail();
  say(pinTagsOn ? 'Names on pins shown.' : 'Names on pins hidden.');
}

function setLayer(id, on) {
  layerChoice[id] = !!on;
  save(LAYER_STORE, layerChoice);
  if (mapApi) mapApi.setLayers(layerOn);
  const box = document.querySelector(`#layers input[data-layer="${CSS.escape(id)}"]`);
  if (box) box.checked = !!on;
  writeHash();
  renderRail();
}

function layerCatalog() {
  const resources = PIN_CATS.map((id) => ({ id, label: id, amenity: false, ...CAT_STYLE[id] }));
  const amenities = AMENITY_GROUPS.flatMap((g) => g.layers.filter((l) => !amenityHave || amenityHave.has(l.id)).map((l) => ({ ...l, amenity: true })));
  return [...resources, ...amenities];
}

function renderRail() {
  const rail = $('#layer-rail');
  if (!rail) return;
  const zoom = mapApi ? mapApi.view().zoom : 0;
  const zoomed = !!(selected && selected.lga) || zoom >= 11;
  const counts = mapApi && zoomed ? mapApi.countsInView() : {};
  const fromMap = Object.keys(counts).length > 0;
  const available = zoomed ? layerCatalog().filter((l) => ((fromMap ? counts[l.id] : placeCounts[l.id]) || 0) > 0) : [];
  if (!available.length) { rail.hidden = true; rail.innerHTML = ''; return; }
  const shown = available.slice(0, 6);
  const extra = available.slice(6);
  const button = (l) => {
    const n = counts[l.id] || 0;
    const short = pinTag(l.id);
    const title = n ? `${l.label}, ${n} in view` : l.label;
    // The spoken name starts with the visible word, so voice control users
    // can say what they see.
    const spoken = short === l.label ? title : `${short}: ${title}`;
    const on = layerOn(l.id);
    return `<button type="button" class="rail-btn" data-layer="${esc(l.id)}" data-amenity="${l.amenity ? '1' : '0'}" aria-pressed="${on ? 'true' : 'false'}" title="${esc(title)}" aria-label="${esc(spoken)}" style="--c:${l.color}"><svg aria-hidden="true"><use href="#i-${esc(l.icon || 'pin')}"></use></svg><span class="rail-text" aria-hidden="true">${esc(short)}</span></button>`;
  };
  const pack = (list) => {
    let html = '';
    let gap = false;
    for (const l of list) {
      if (l.amenity && !gap && html) { html += '<span class="rail-gap" aria-hidden="true"></span>'; gap = true; }
      if (l.amenity) gap = true;
      html += button(l);
    }
    return html;
  };
  const more = extra.length
    ? `<button type="button" class="rail-more" id="rail-more" aria-expanded="${railMore ? 'true' : 'false'}" aria-controls="rail-extra">${railMore ? 'Less' : 'More'}</button><div id="rail-extra" class="rail-group" role="group" aria-label="More layers" ${railMore ? '' : 'hidden'}>${pack(extra)}</div>`
    : '';
  rail.hidden = false;
  const tagBtn = `<button type="button" class="rail-btn tag-btn" id="rail-tags" aria-pressed="${pinTagsOn ? 'true' : 'false'}" title="Names on pins" aria-label="Names on pins"><svg aria-hidden="true"><use href="#i-tag"></use></svg><span class="rail-text" aria-hidden="true">Names</span></button><span class="rail-gap" aria-hidden="true"></span>`;
  rail.innerHTML = `<div class="rail-group" role="group" aria-label="Layers in view">${tagBtn}${pack(shown)}</div>${more}`;
}

function renderList(catalog) {
  const body = $('#place-list-body');
  body.innerHTML = STATES.map((st) => {
    const rows = lgasOf(st);
    const buttons = rows.map((r) => `<button type="button" data-st="${esc(st)}" data-lga="${esc(r.n)}">${esc(r.n)}</button>`).join('');
    const districts = ((catalog.states[st] && catalog.states[st].districts) || []).map((d) => `<button type="button" data-st="ACT" data-lga="Australian Capital Territory" data-district="${esc(d)}">${esc(d)}</button>`).join('');
    return `<section><h3>${esc(STATE_NAMES[st])}</h3><div class="place-buttons">${buttons}${districts}</div></section>`;
  }).join('');
}

function skeleton() {
  return '<div class="skel lg"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div>';
}

function linkItem(r) {
  const url = safeUrl(r.u);
  const bits = [];
  if (url) bits.push(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(r.n)}<span class="vh"> (opens in a new tab)</span></a>`);
  else bits.push(`<span>${esc(r.n)}</span>`);
  if (r.tel) bits.push(`<a href="${esc(telHref(r.tel))}">${esc(r.tel)}</a>`);
  if (r.phText) bits.push(`<span>${esc(r.phText)}</span>`);
  const src = r.src && safeUrl(r.src) ? ` <a class="meta" href="${esc(safeUrl(r.src))}" target="_blank" rel="noopener noreferrer">source</a>` : '';
  return `<li class="card">${bits.join(' · ')}${r.d ? `<small class="meta">${esc(r.d)}</small>` : ''}${src}</li>`;
}

function resourceItem(r, sel, paused) {
  const dist = r.dist != null ? (r.dist < 1000 ? `${Math.round(r.dist)} m` : `${(r.dist / 1000).toFixed(1)} km`) : '';
  const bits = [];
  const label = esc(r.n);
  if (r.ph) bits.push(`<a href="${esc(telHref(r.ph))}" aria-label="Call ${label} at ${esc(r.ph)}">${esc(r.ph)}</a>`);
  if (safeUrl(r.u)) bits.push(`<a href="${esc(safeUrl(r.u))}" target="_blank" rel="noopener noreferrer" aria-label="Website for ${label}">Website</a>`);
  if (safeUrl(r.src)) bits.push(`<a href="${esc(safeUrl(r.src))}" target="_blank" rel="noopener noreferrer" aria-label="Source for ${label}">Source</a>`);
  let show = '';
  if (r.lat != null) show = `<button type="button" class="row-btn" data-lng="${r.lng}" data-lat="${r.lat}" aria-label="See on map: ${label}">See on map</button>`;
  else if (r.townLat != null) show = `<button type="button" class="row-btn" data-lng="${r.townLng}" data-lat="${r.townLat}" data-zoom="13" aria-label="See ${esc(r.townName)} on map, where ${label} is. Exact spot not mapped.">See ${esc(r.townName)} on map</button>`;
  const icon = styleOf(r.cat).icon ? `<span class="row-ico" style="--c:${styleOf(r.cat).color}"><svg aria-hidden="true"><use href="#i-${esc(styleOf(r.cat).icon)}"></use></svg></span>` : '';
  return `<li class="card">${icon}<strong>${esc(r.n)}</strong><small class="meta">${esc([r.town, dist].filter(Boolean).join(' · '))}</small>${r.what ? `<small class="meta">${esc(r.what)}</small>` : ''}${r.lat == null && r.townLat != null ? '<small class="meta unmapped">Town only, exact spot not mapped</small>' : r.unmapped ? '<small class="meta unmapped">Location not mapped</small>' : ''}${bits.length ? `<span class="meta">${bits.join(' · ')}</span>` : ''}${show}${sel ? voteControls(voteKey(r, sel), paused, esc) : ''}</li>`;
}

const VOTE_SAY = {
  ok: 'Thanks. Votes nudge the order for everyone.',
  paused: 'Votes on this one are paused.',
  limit: 'That is the vote limit for today on this network.',
  failed: 'That vote did not go through. Try again later.',
};
async function onVote(btn) {
  const group = btn.closest('.vote');
  const key = btn.dataset.vkey;
  const pressed = btn.getAttribute('aria-pressed') === 'true';
  const v = pressed ? 0 : Number(btn.dataset.vote);
  group.querySelectorAll('.vote-btn').forEach((b) => { b.disabled = true; });
  const result = await castVote(key, v, group);
  group.querySelectorAll('.vote-btn').forEach((b) => {
    b.disabled = false;
    if (result === 'ok') b.setAttribute('aria-pressed', String(Number(b.dataset.vote) === v));
  });
  const note = group.querySelector('.vote-note');
  if (note) note.textContent = result === 'ok' && v === 0 ? 'Vote taken back.' : VOTE_SAY[result];
}

function placeKey(sel) {
  if (!sel) return '';
  return `${sel.st}|${sel.lga}|${sel.town || ''}|${sel.district || ''}`;
}

function paintContent(render, animate) {
  const body = $('.drawer-body');
  if (!body || !animate || reduce) { render(); return; }
  body.classList.add('is-out');
  clearTimeout(paintTimer);
  paintTimer = setTimeout(() => {
    render();
    requestAnimationFrame(() => body.classList.remove('is-out'));
  }, 140);
}

function syncDrawerButton(open) {
  const btn = $('#drawer-toggle');
  if (!btn) return;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  const warn = emergencyWarnings ? `, ${emergencyWarnings} emergency warning${emergencyWarnings === 1 ? '' : 's'} near the chosen area` : '';
  btn.setAttribute('aria-label', (open ? 'Hide the info panel' : 'Show the info panel') + warn);
}

function applyDrawer(open, animate) {
  const d = $('#drawer');
  syncDrawerButton(open);
  if (open) {
    d.hidden = false;
    document.querySelector('.stage').classList.add('place-open');
    const show = () => {
      d.classList.add('open');
      if (matchMedia('(max-width: 800px)').matches && !d.matches('.snap-peek, .snap-half, .snap-full')) {
        d.classList.add(innerHeight < 580 ? 'snap-peek' : 'snap-half');
      }
      syncPad();
    };
    if (!animate || reduce) show();
    else requestAnimationFrame(show);
  } else {
    d.classList.remove('open', 'snap-peek', 'snap-half', 'snap-full');
    d.style.transform = '';
    document.querySelector('.stage').classList.remove('place-open');
    const hide = () => { if (!d.classList.contains('open')) d.hidden = true; };
    if (!animate || reduce) hide();
    else setTimeout(hide, 400);
  }
  drawerWanted = open;
  syncPad();
}

function setDrawer(open, opts = {}) {
  applyDrawer(open, opts.animate !== false);
  save(DRAWER_STORE, open);
  renderRail();
  if (!open && opts.focusToggle) {
    const btn = $('#drawer-toggle');
    if (btn) btn.focus();
  } else if (!open && returnFocus && opts.restoreFocus) {
    returnFocus.focus();
  }
}

function clearPinCard() {
  const card = $('#pin-card');
  if (!card) return;
  card.hidden = true;
  card.classList.remove('show');
  const slot = $('#pin-slot');
  if (slot) { slot.hidden = true; slot.innerHTML = ''; }
}

// The place name stays on one line, cut short with an ellipsis; the full name shows on hover.
function setDrawerTitle(text) {
  const h = $('#drawer-title');
  h.textContent = text || '';
  h.title = text || '';
}

// On phones the fully raised Info panel stops just below the search box and top
// buttons, whatever their height, instead of sliding under them.
function syncTopHeight() {
  const top = document.querySelector('.top');
  if (top) document.documentElement.style.setProperty('--top-h', `${Math.ceil(top.getBoundingClientRect().bottom + 8)}px`);
}
addEventListener('resize', syncTopHeight);

// Narrow phones: a shorter search hint, so it fits beside the 000 pill.
{
  const narrow = matchMedia('(max-width: 480px)');
  const hint = () => { const q = $('#q'); if (q) q.placeholder = narrow.matches ? 'Town or shire' : 'Town, suburb or shire'; };
  hint();
  narrow.addEventListener('change', hint);
}

function syncPad() {
  syncTopHeight();
  if (!mapApi) return;
  const drawer = $('#drawer');
  const mobile = matchMedia('(max-width: 800px)').matches;
  const bannerPad = document.querySelector('.stage')?.classList.contains('has-em-banner') ? (mobile ? 0 : 72) : 0;
  if (!drawerWanted) {
    mapApi.padding({ top: (mobile ? 118 : 84) + bannerPad, left: mobile ? 16 : 64, right: 16, bottom: mobile ? 120 : 48 });
  } else if (mobile) {
    // The bottom sheet covers different amounts of the map on different
    // phones. Aim above it *and* the layer strip, not a fixed 280px inset.
    const peek = drawer.classList.contains('snap-peek') || (!drawer.classList.contains('snap-half') && innerHeight < 580);
    const cover = peek ? 168 : drawer.offsetHeight * 0.58;
    const top = 118;
    const bottom = Math.min(Math.max(0, innerHeight - top - 65), Math.ceil(cover) + 120);
    mapApi.padding({ top, left: 16, right: 16, bottom });
  } else {
    mapApi.padding({ top: 84 + bannerPad, left: emergencyApi && emergencyApi.panelOpen() ? 430 : 64, right: 430, bottom: 48 });
  }
}

function makeSavedButton(item, remove = false) {
  const button = document.createElement('button');
  const id = savedResourceId(item);
  button.type = 'button';
  button.className = 'row-btn ' + (remove ? 'remove-resource' : 'save-resource');
  if (remove) {
    button.dataset.removeResource = id;
    button.setAttribute('aria-label', `Remove ${item.n} from Your resources`);
    button.textContent = 'Remove';
  } else {
    button.dataset.saveResource = id;
    button.setAttribute('aria-label', `Save ${item.n} to Your resources`);
    syncSaveButton(button);
  }
  return button;
}

function syncSaveButton(button) {
  const on = savedResources.has(button.dataset.saveResource);
  button.setAttribute('aria-pressed', String(on));
  button.textContent = on ? 'Saved' : 'Save';
}

function bindLocalResources(rows, sel) {
  localSavable = new Map();
  const cards = $('#panel-nearby').querySelectorAll('.res-list > li');
  rows.forEach((r, i) => {
    const item = resourceSnapshot(r, sel);
    if (!item || !cards[i]) return;
    localSavable.set(savedResourceId(item), item);
    cards[i].append(makeSavedButton(item));
  });
}

function renderSavedResources() {
  const panel = $('#panel-saved');
  const all = savedResources.all();
  const inPlace = selected ? all.filter((item) => isInSavedScope(item, selected)) : [];
  if (!selected) savedScope = 'all';
  const list = savedScope === 'place' ? inPlace : all;
  const allButton = panel.querySelector('[data-saved-scope="all"]');
  const placeButton = panel.querySelector('[data-saved-scope="place"]');
  allButton.textContent = `All saved (${all.length})`;
  placeButton.textContent = selected ? `${selected.district ? 'This district' : selected.town ? 'This town' : 'This shire'} (${inPlace.length})` : 'Current place';
  placeButton.disabled = !selected;
  allButton.setAttribute('aria-pressed', String(savedScope === 'all'));
  placeButton.setAttribute('aria-pressed', String(savedScope === 'place'));
  const status = [];
  if (!savedResources.persistent) status.push('Browser storage is unavailable or could not be read. Changes may be lost when you leave.');
  if (!list.length) status.push(all.length ? 'No saved resources for this place yet.' : 'Save a Local Resources entry to find it here.');
  if (savedScope === 'place' && selected) status.push(`Showing only ${selected.district || selected.town || selected.lga}.`);
  if (!mapApi && list.length) status.push('Map locations are unavailable until the map loads; saved contact details are still here.');
  $('#saved-status').textContent = status.join(' ');
  const root = $('#saved-list');
  root.innerHTML = list.map((item) => {
    const area = [item.town, item.lga, item.st].filter(Boolean).filter((part, i, a) => a.indexOf(part) === i).join(' · ');
    return resourceItem({ ...item, town: area });
  }).join('');
  [...root.children].forEach((card, i) => {
    if (!mapApi) card.querySelectorAll('[data-lat]').forEach((b) => { b.disabled = true; });
    card.append(makeSavedButton(list[i], true));
  });
}

function wireSavedResources() {
  $('#panel-nearby').addEventListener('click', (e) => {
    const button = e.target.closest('[data-save-resource]');
    if (!button) return;
    const item = localSavable.get(button.dataset.saveResource);
    if (!item) return;
    const result = savedResources.toggle(item);
    syncSaveButton(button);
    $('#panel-nearby').querySelectorAll('.save-storage-notice').forEach((n) => n.remove());
    if (!result.persisted) {
      const notice = document.createElement('small');
      notice.className = 'meta save-storage-notice';
      notice.textContent = 'Storage unavailable. This change may be lost when you leave.';
      button.after(notice);
    }
    renderSavedResources();
    say(`${result.saved ? 'Saved' : 'Removed'} ${item.n} ${result.saved ? 'to' : 'from'} Your resources.${result.persisted ? '' : ' Browser storage unavailable. Changes may be lost when you leave.'}`);
  });
  $('#panel-saved').addEventListener('click', (e) => {
    const scope = e.target.closest('[data-saved-scope]');
    if (scope) {
      if (scope.dataset.savedScope === 'place' && !selected) return;
      savedScope = scope.dataset.savedScope;
      renderSavedResources();
      say(savedScope === 'all' ? 'Showing all saved resources.' : `Showing saved resources for ${selected.district || selected.town || selected.lga}.`);
      return;
    }
    const button = e.target.closest('[data-remove-resource]');
    if (!button) return;
    const buttons = [...$('#saved-list').querySelectorAll('[data-remove-resource]')];
    const index = buttons.indexOf(button);
    const item = savedResources.all().find((r) => savedResourceId(r) === button.dataset.removeResource);
    const persisted = savedResources.remove(button.dataset.removeResource);
    $('#panel-nearby').querySelectorAll('[data-save-resource]').forEach(syncSaveButton);
    renderSavedResources();
    const remaining = $('#saved-list').querySelectorAll('[data-remove-resource]');
    (remaining[Math.min(index, remaining.length - 1)] || $('#panel-saved').querySelector('[data-saved-scope="all"]')).focus();
    say(`Removed ${item?.n || 'resource'} from Your resources.${persisted ? '' : ' Browser storage unavailable. Changes may be lost when you leave.'}`);
  });
  window.addEventListener('storage', (e) => {
    if (e.key !== SAVED_RESOURCES_KEY && e.key !== null) return;
    // Do not discard unsaved session-only changes when another tab writes.
    if (!savedResources.persistent) return;
    savedResources.reload();
    $('#panel-nearby').querySelectorAll('[data-save-resource]').forEach(syncSaveButton);
    renderSavedResources();
  });
  renderSavedResources();
}

function nationalList() {
  // National scope is the `national` array in data/state-links.json.
  // Entries have no scope field. State contacts live under `states` and are not included here.
  const base = getBase();
  return (base && base.links && base.links.national) || [];
}

function renderNational(animate) {
  const token = ++placeToken;
  selected = null;
  mode = 'national';
  localSavable.clear();
  renderSavedResources();
  placeCounts = {};
  const drawer = $('#drawer');
  if (drawer) {
    drawer.dataset.mode = 'national';
    drawer.style.setProperty('--tint', '#0e6a58');
  }
  $('#drawer-kicker').textContent = 'Australia';
  setDrawerTitle('National resources');
  $('#drawer-lead').textContent = 'Contacts that apply across Australia. Zoom in, or choose a shire, for local ones.';
  const items = nationalList();
  const list = `<ul class="links">${items.map(linkItem).join('') || '<li>No national contacts are listed.</li>'}</ul>`;
  paintContent(() => {
    if (token !== placeToken) return;
    clearPinCard();
    $('#panel-overview').innerHTML = `<div class="reveal"><p class="fact">No shire is selected, so this list is national only.</p>${list}</div>`;
    $('#panel-nearby').innerHTML = '<div class="reveal"><p class="hint">Local resources show here once a shire is selected.</p></div>';
    $('#panel-services').innerHTML = `<div class="reveal"><p class="hint">National contacts only. State services are left out at this view.</p>${list}</div>`;
  }, animate);
  renderRail();
  writeHash();
  if (emergencyApi) emergencyApi.setMap();
}

async function flyToSelection(sel) {
  const list = await loadTowns().catch(() => []);
  const town = sel.town ? list.find((t) => t.s === sel.st && t.l === sel.lga && t.n === sel.town) : null;
  const base = (await loadBase()).catalog;
  const lga = (base.states[sel.st].lgas || []).find((r) => r.n === sel.lga);
  if (!mapApi) return;
  mapApi.go({
    st: sel.st, lga: sel.lga, town: sel.town || '',
    lat: town ? town.a : (lga && lga.lat),
    lng: town ? town.g : (lga && lga.lng),
    bbox: town ? null : (lga && lga.bbox),
  });
}

async function showPlace(sel, opts = {}) {
  const fly = opts.fly !== false;
  const user = opts.user !== false;
  const focus = opts.focus !== false;
  if (user) returnFocus = returnFocus || document.activeElement;
  if (mode === 'place' && placeKey(selected) === placeKey(sel)) {
    if (user) setDrawer(true);
    if (fly) await flyToSelection(sel);
    if (user && focus) $('#drawer-title').focus();
    writeHash();
    return;
  }
  const token = ++placeToken;
  selected = sel;
  mode = 'place';
  renderSavedResources();
  clearPinCard();
  ensureTowns(true);
  ensureAmenities();
  if (user) setDrawer(true);
  const drawer = $('#drawer');
  if (drawer) drawer.dataset.mode = 'place';
  $('#drawer-kicker').textContent = `${sel.st} · loading`;
  setDrawerTitle(sel.district || sel.town || sel.lga);
  $('#drawer-lead').textContent = '';
  if (user) {
    $('#panel-overview').innerHTML = skeleton();
    $('#panel-nearby').innerHTML = '';
    $('#panel-services').innerHTML = '';
    say(`Opening ${sel.district || sel.town || sel.lga}`);
  }
  let place;
  try { place = await loadPlace(sel); }
  catch (err) {
    if (token !== placeToken) return;
    $('#panel-overview').innerHTML = '<p>This place could not be loaded. The map is still usable.</p>';
    return;
  }
  if (token !== placeToken) return;
  notePlace(place.ref, place.resources.length);
  // Blend community votes into the order, if the vote service is running.
  // Waits a moment at most; a slow or missing service keeps the starting order.
  let paused = null;
  if (votesOn() && place.resources.length) {
    const vv = await Promise.race([loadVotes(sel.st), new Promise((r) => setTimeout(() => r(null), 1200))]);
    if (token !== placeToken) return;
    if (vv) {
      paused = vv.paused;
      rankResources(place.resources, vv.votes, (r) => voteKey(r, sel));
    }
  }
  if (drawer) drawer.style.setProperty('--tint', STATE_TINT[sel.st] || '#0e6a58');
  $('#drawer-kicker').textContent = `${sel.st} · ${place.kind}`;
  setDrawerTitle(place.title);
  $('#drawer-lead').textContent = place.lead;
  const chips = [`<span>${esc(place.kind)}</span>`];
  if (place.pop) chips.push(`<span>${Number(place.pop).toLocaleString('en-AU')} people</span>`);
  chips.push(`<span>${esc(sel.st)}</span>`);
  const pop = place.pop ? `<p class="fact">About ${Number(place.pop).toLocaleString('en-AU')} people${place.popSrc ? ` (${esc(place.popSrc)})` : ''}.</p>` : '';
  placeCounts = {};
  for (const r of place.resources) if (r.cat) placeCounts[r.cat] = (placeCounts[r.cat] || 0) + 1;
  paintContent(() => {
    if (token !== placeToken) return;
    const overview = $('#panel-overview');
    const share = esc(location.pathname + '#' + placeHash(sel));
    overview.innerHTML = `<div class="reveal"><div class="stat-chips">${chips.join('')}</div>${pop}<button type="button" class="row-btn" data-copy-place>Copy place link</button> <a data-place-link href="${share}" target="_blank" rel="noopener" hidden>Place link (opens in a new tab)</a><h3 class="cat-h">Council and contacts</h3><ul class="links">${place.links.map(linkItem).join('') || '<li>No council website listed yet.</li>'}</ul></div>`;
    wirePlaceLink(overview);
    $('#panel-nearby').innerHTML = place.resources.length
      ? `<ul class="res-list reveal">${place.resources.map((r) => resourceItem(r, sel, paused)).join('')}</ul>`
      : '<p>No local resources listed for this place yet.</p>';
    $('#panel-services').innerHTML = `<div class="reveal"><p class="hint">These are statewide and national contacts, not specific to this place.</p><ul class="links">${place.services.map(linkItem).join('')}</ul></div>`;
    bindLocalResources(place.resources, sel);
  }, true);
  renderRail();
  if (user) $('#q').value = place.title;
  if (user && focus) $('#drawer-title').focus();
  say(`${place.title}, ${place.lead}`);
  if (fly) await flyToSelection(sel);
  if (token !== placeToken) return;
  writeHash();
  if (emergencyApi) emergencyApi.setMap();
}

function pinDetails(p) {
  const bits = [];
  if (p.op) bits.push(p.op);
  if (p.hours) bits.push(p.hours);
  if (p.wc === 'y') bits.push('Wheelchair access');
  else if (p.wc === 'l') bits.push('Limited wheelchair access');
  else if (p.wc === 'n') bits.push('No wheelchair access');
  if (p.fee === 'y') bits.push('Fee');
  else if (p.fee === 'n') bits.push('No fee');
  if (p.detail) bits.push(p.detail);
  if (p.town) bits.push(p.town);
  return bits;
}

function markPin(el) {
  document.querySelectorAll('.pin.is-selected').forEach((n) => n !== el && n.classList.remove('is-selected'));
  if (el) el.classList.add('is-selected');
  if (mapApi) mapApi.refreshPinTags();
}
document.addEventListener('click', (e) => {
  const pin = e.target.closest && e.target.closest('.leaflet-marker-icon.pin');
  if (pin) markPin(pin);
}, true);

function showPin(p) {
  if (!p) { markPin(null); clearPinCard(); return; }
  const card = $('#pin-card');
  card.hidden = false;
  requestAnimationFrame(() => card.classList.add('show'));
  const label = AMENITY_STYLE[p.cat] ? AMENITY_STYLE[p.cat].label : (p.cat || 'Place');
  $('#pin-kicker').textContent = label;
  $('#pin-title').textContent = p.name || 'Place';
  const bits = pinDetails(p);
  $('#pin-meta').textContent = bits.join(' · ');
  const actions = [];
  if (p.ph) actions.push(`<a href="${esc(telHref(p.ph))}">${esc(p.ph)}</a>`);
  if (safeUrl(p.u)) actions.push(`<a href="${esc(safeUrl(p.u))}" target="_blank" rel="noopener noreferrer">Website</a>`);
  const src = p.osm ? osmUrl(p.osm) : safeUrl(p.src);
  if (src) actions.push(`<a href="${esc(src)}" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>`);
  if (p.st && p.lga) actions.push(`<button type="button" class="row-btn pin-place">Open ${esc(p.town || p.lga)}</button>`);
  $('#pin-actions').innerHTML = actions.join(' ');
  const slot = $('#pin-slot');
  if (slot) {
    slot.hidden = false;
    const icon = styleOf(p.cat).icon ? `<span class="row-ico" style="--c:${styleOf(p.cat).color}"><svg aria-hidden="true"><use href="#i-${esc(styleOf(p.cat).icon)}"></use></svg></span>` : '';
    slot.innerHTML = `<div class="reveal card">${icon}<p class="pin-kicker">${esc(label)}</p><strong>${esc(p.name || 'Place')}</strong>${bits.length ? `<small class="meta">${esc(bits.join(' · '))}</small>` : ''}${actions.length ? `<span class="meta">${actions.join(' · ')}</span>` : ''}</div>`;
  }
  if (!drawerWanted) setDrawer(true);
  const openPlace = () => showPlace({ st: p.st, lga: p.lga, town: p.town || '' });
  document.querySelectorAll('.pin-place').forEach((b) => { b.onclick = openPlace; });
}

function renderSuggest(items) {
  const list = $('#suggest');
  const input = $('#q');
  suggest = items;
  suggestI = items.length ? 0 : -1;
  if (!items.length) {
    list.hidden = true;
    list.innerHTML = '';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    return;
  }
  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  list.innerHTML = items.map((it, i) => `<li role="presentation"><button type="button" role="option" id="opt-${i}" aria-selected="${i === suggestI ? 'true' : 'false'}" data-i="${i}"><b>${esc(it.label)}</b><small>${esc(it.sub)}</small></button></li>`).join('');
  input.setAttribute('aria-activedescendant', 'opt-' + suggestI);
}

function chooseSuggest(it) {
  renderSuggest([]);
  $('#q').value = it.label;
  returnFocus = $('#q');
  showPlace({ st: it.st, lga: it.lga, town: it.town || '', district: it.district || '' });
}

function wire() {
  paintThemeBtn();
  wireHelp();
  renderLayers();
  wireSavedResources();
  applyDrawer(drawerWanted, false);
  $('#theme-btn').addEventListener('click', () => {
    const i = LOOKS.findIndex((l) => l.id === lookNow());
    setLook(LOOKS[(i + 1) % LOOKS.length].id);
  });
  $('#layers-btn').addEventListener('click', () => {
    const box = $('#layers');
    const open = box.hidden;
    box.hidden = !open;
    $('#layers-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { ensureAmenities(); const first = box.querySelector('button, input'); if (first) first.focus(); }
  });
  $('#layers').addEventListener('change', (e) => {
    if (e.target.id === 'pin-tags-toggle') { setPinTags(e.target.checked); return; }
    if (e.target.id === 'alerts-toggle') {
      alertsLayerOn = e.target.checked;
      if (emergencyApi) emergencyApi.setLayer(alertsLayerOn);
      say(alertsLayerOn ? 'Live alerts shown on the map.' : 'Live alerts hidden on the map.');
      return;
    }
    if (e.target.name === 'map-look') { setLook(e.target.value); return; }
    if (e.target.name === 'zoom-speed') { setZoomSpeed(e.target.value); return; }
    const input = e.target.closest('input[data-layer]');
    if (!input) return;
    setLayer(input.dataset.layer, input.checked);
  });
  $('#layers').addEventListener('click', (e) => {
    const all = e.target.closest('[data-all]');
    if (all) {
      const ids = [...$('#layers').querySelectorAll(`#lg-${CSS.escape(all.dataset.all)} input[data-layer]`)].map((n) => n.dataset.layer);
      for (const id of ids) layerChoice[id] = all.dataset.on === '1';
      save(LAYER_STORE, layerChoice);
      renderLayers();
      if (mapApi) mapApi.setLayers(layerOn);
      writeHash();
      renderRail();
      return;
    }
    const disc = e.target.closest('.disc');
    if (!disc) return;
    const open = disc.getAttribute('aria-expanded') !== 'true';
    disc.setAttribute('aria-expanded', open ? 'true' : 'false');
    const body = document.getElementById(disc.getAttribute('aria-controls'));
    if (body) body.hidden = !open;
    groupsOpen[disc.dataset.group] = open;
    save(GROUP_STORE, groupsOpen);
  });
  $('#zoom-in').onclick = () => mapApi && mapApi.zoomBy(1);
  $('#zoom-out').onclick = () => mapApi && mapApi.zoomBy(-1);
  $('#drawer-toggle').addEventListener('click', () => setDrawer(!drawerWanted));
  $('#au').onclick = () => {
    placeCounts = {};
    if (mapApi) {
      mapApi.clearSelect();
      mapApi.australia();
    }
    renderNational(true);
  };
  $('#layer-rail').addEventListener('click', (e) => {
    const more = e.target.closest('#rail-more');
    if (more) {
      railMore = more.getAttribute('aria-expanded') !== 'true';
      renderRail();
      const again = $('#rail-more');
      if (again) again.focus();
      return;
    }
    if (e.target.closest('#rail-tags')) {
      setPinTags(!pinTagsOn);
      const again = $('#rail-tags');
      if (again) again.focus();
      return;
    }
    const b = e.target.closest('.rail-btn[data-layer]');
    if (!b) return;
    setLayer(b.dataset.layer, b.getAttribute('aria-pressed') !== 'true');
  });
  $('#near').onclick = async () => {
    if (!navigator.geolocation) { say('Location is not available in this browser.'); return; }
    say('Asking for your location.');
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const list = await loadTowns().catch(() => []);
      const near = nearestTown(list, lat, lng);
      if (near && near.metres < 80000) {
        returnFocus = $('#near');
        showPlace({ st: near.town.s, lga: near.town.l, town: near.town.n });
        say(`Nearest place in the index is ${near.town.n}, about ${Math.round(near.metres / 1000)} kilometres away.`);
      } else if (mapApi) {
        mapApi.flyToPin(lng, lat);
        say('Showing your location. No indexed town is close.');
      }
    }, () => say('Location was not shared. You can search for a place instead.'), { enableHighAccuracy: false, timeout: 8000 });
  };
  $('#drawer-close').onclick = () => setDrawer(false, { focusToggle: true });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#place-list').hidden) { $('#place-list').hidden = true; $('#list-open').focus(); return; }
    if (!$('#suggest').hidden) return;
    if (!$('#pin-card').hidden) { showPin(null); return; }
    if (!$('#layers').hidden) { $('#layers').hidden = true; $('#layers-btn').setAttribute('aria-expanded', 'false'); $('#layers-btn').focus(); return; }
    if (emergencyApi && emergencyApi.panelOpen()) { emergencyApi.closePanel(); return; }
    if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
    if ($('#drawer').classList.contains('open')) setDrawer(false, { focusToggle: true });
  });
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  tabs.forEach((tab, i) => tab.addEventListener('click', () => selectTab(i)));
  $('#drawer').addEventListener('keydown', (e) => {
    const current = tabs.indexOf(e.target);
    if (current < 0) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); selectTab((current + 1) % tabs.length); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); selectTab((current + tabs.length - 1) % tabs.length); }
    if (e.key === 'Home') { e.preventDefault(); selectTab(0); }
    if (e.key === 'End') { e.preventDefault(); selectTab(tabs.length - 1); }
  });
  $('#drawer').addEventListener('click', async (e) => {
    const vb = e.target.closest('[data-vote]');
    if (vb) { await onVote(vb); return; }
    const b = e.target.closest('[data-lat]');
    if (!b || !mapApi) return;
    mapApi.flyToPin(+b.dataset.lng, +b.dataset.lat, b.dataset.zoom ? +b.dataset.zoom : undefined);
  });
  $('#pin-close').onclick = () => showPin(null);
  const form = $('#search-form');
  const input = $('#q');
  let timer = 0;
  let searchTicket = 0;
  const cancelSearch = () => { clearTimeout(timer); searchTicket++; };
  const updateSuggestions = async (pickFirst = false) => {
    const ticket = ++searchTicket;
    const query = input.value;
    const items = await searchPlaces(query).catch(() => []);
    if (ticket !== searchTicket || query !== input.value) return;
    if (pickFirst && items.length) chooseSuggest(items[0]);
    else renderSuggest(items);
  };
  form.addEventListener('submit', (e) => e.preventDefault());
  input.addEventListener('input', () => {
    ensureTowns(true);
    cancelSearch();
    renderSuggest([]);
    timer = setTimeout(updateSuggestions, 120);
  });
  input.addEventListener('keydown', (e) => {
    const buttons = [...document.querySelectorAll('#suggest [role="option"]')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!buttons.length) return;
      e.preventDefault();
      suggestI = (suggestI + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons.forEach((b, i) => b.setAttribute('aria-selected', i === suggestI ? 'true' : 'false'));
      input.setAttribute('aria-activedescendant', 'opt-' + suggestI);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const it = suggest[suggestI] || suggest[0];
      cancelSearch();
      if (it) chooseSuggest(it);
      else if (input.value.trim()) updateSuggestions(true);
    } else if (e.key === 'Escape') {
      cancelSearch();
      renderSuggest([]);
      e.stopPropagation();
    }
  });
  $('#suggest').addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b || !suggest[+b.dataset.i]) return;
    cancelSearch();
    chooseSuggest(suggest[+b.dataset.i]);
  });
  $('#list-open').onclick = () => { $('#place-list').hidden = false; $('#list-title').focus(); };
  $('#list-close').onclick = () => { $('#place-list').hidden = true; $('#list-open').focus(); };
  $('#place-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-st]');
    if (!b) return;
    returnFocus = b;
    $('#place-list').hidden = true;
    showPlace({ st: b.dataset.st, lga: b.dataset.lga, town: '', district: b.dataset.district || '' });
  });
  const handle = $('#sheet-handle');
  let drag = null;
  handle.addEventListener('pointerdown', (e) => {
    if (!matchMedia('(max-width: 800px)').matches) return;
    const d = $('#drawer');
    const m = new DOMMatrix(getComputedStyle(d).transform);
    drag = { y: e.clientY, base: m.m42 || 0 };
    d.style.transition = 'none';
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const d = $('#drawer');
    const y = Math.max(0, drag.base + (e.clientY - drag.y));
    d.style.transform = `translateY(${y}px)`;
  });
  handle.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = $('#drawer');
    const y = Math.max(0, drag.base + (e.clientY - drag.y));
    drag = null;
    d.style.transition = '';
    d.style.transform = '';
    const h = d.offsetHeight || 1;
    d.classList.remove('snap-peek', 'snap-half', 'snap-full');
    if (y > h * 0.72) { setDrawer(false); return; }
    d.classList.add(y < h * 0.22 ? 'snap-full' : y > h * 0.5 ? 'snap-peek' : 'snap-half');
    syncPad();
  });
  handle.addEventListener('pointercancel', () => { drag = null; const d = $('#drawer'); d.style.transition = ''; d.style.transform = ''; });
}

function selectTab(i) {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  tabs.forEach((t, n) => {
    const on = n === i;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  tabs[i].focus();
}

async function main() {
  wire();
  window.addEventListener('resize', syncPad, { passive: true });
  const hash = parseHash();
  if (hash.layers && hash.layers.length) {
    const on = new Set(hash.layers);
    for (const id of [...PIN_CATS, ...Object.keys(AMENITY_STYLE)]) layerChoice[id] = on.has(id);
  }
  renderLayers();
  const base = await loadBase();
  const knownPlace = Boolean(hash.st && lgasOf(hash.st).some((row) => row.n === hash.lga));
  renderList(base.catalog);
  if (!knownPlace && !hash.q) renderNational(false);
  $('#map-status').textContent = 'Loading the map…';
  let interestTimer = 0;
  startInterest();
  mapApi = await mountMap($('#map'), {
    theme,
    glow,
    center: hash.lng !== undefined ? [hash.lng, hash.lat] : [134.2, -25.7],
    zoom: hash.zoom ?? 4.15,
    catalog: base.catalog,
    layersOn: layerOn,
    pinTags: pinTagsOn,
    zoomSpeed,
    onPlace: (p) => { returnFocus = document.activeElement; showPlace(p, { user: true, focus: true }); },
    onPin: showPin,
    onShire: (sel) => {
      if (!sel) { renderNational(true); return; }
      showPlace({ st: sel.st, lga: sel.lga, town: '', district: '' }, { fly: false, user: false, focus: false });
      if (emergencyApi) emergencyApi.setMap();
    },
    onCluster: (leaves) => {
      if (!leaves.length) return;
      showPin(leaves[0]);
      say(`${leaves.length} places share this point. Showing ${leaves[0].name}.`);
    },
    onMove: () => {
      clearTimeout(interestTimer);
      interestTimer = setTimeout(() => { if (mapApi) noteView(mapApi.view(), mapApi.countsInView(), PIN_CATS); }, 3000);
      writeHash(); ensureTowns(false); if (mapApi && mapApi.view().zoom >= 10) ensureAmenities(); renderRail(); if (emergencyApi) emergencyApi.setMap(); },
    onCounts: () => renderRail(),
  });
  mapApi.readyCatalog(base.catalog);
  renderSavedResources();
  syncPad();
  ensureTowns(false);
  if (mapApi.view().zoom >= 10) ensureAmenities();
  emergencyApi = mountEmergency({
    mapApi: () => mapApi,
    getSelected: () => selected,
    say,
    onPad: syncPad,
    enabled: emergenciesOn,
    onBadge: (n) => { if (n !== emergencyWarnings) { emergencyWarnings = n; syncDrawerButton(drawerWanted); } },
  });
  emergencyApi.setLayer(alertsLayerOn);
  // Two switches, one setting: the "Show emergencies" box on the map and the
  // Emergencies switch in the Info panel stay in step.
  const setDiscovery = (on) => {
    emergenciesOn = !!on;
    save(EMERG_STORE, emergenciesOn);
    for (const id of ['em-discovery', 'em-map-discovery']) { const box = document.getElementById(id); if (box) box.checked = emergenciesOn; }
    emergencyApi.setEnabled(emergenciesOn);
    say(emergenciesOn ? 'Emergencies shown: official warnings and incidents on the map and in Info.' : 'Emergencies hidden.');
  };
  for (const id of ['em-discovery', 'em-map-discovery']) {
    const box = document.getElementById(id);
    if (box) { box.checked = emergenciesOn; box.addEventListener('change', (e) => setDiscovery(e.target.checked)); }
  }
  $('#map-status').textContent = 'Map ready. Search for a place, or choose one from the list.';
  say('Community map ready.');
  syncPad();
  if (knownPlace) {
    const place = { st: hash.st, lga: hash.lga, town: hash.town || '', district: hash.district || '' };
    if (hash.zoom !== undefined) {
      // The viewport was already restored when Leaflet mounted. Select the
      // place without flying away from the saved zoom or centre.
      mapApi.restoreSelection(place);
      mapApi.refreshView();
      await showPlace(place, { fly: false });
    } else {
      await showPlace(place);
    }
  }
  else if (hash.q) openQuery(hash.q);
  else mapApi.refreshView();
  // Last, so nothing above moves focus out from under it.
  if (!helpSeen()) openHelp();
}

async function openQuery(q) {
  const name = q.trim().toLowerCase();
  const list = await ensureTowns(true);
  const town = list.find((t) => t.n.toLowerCase() === name && (t.k === 'city' || t.k === 'town')) || list.find((t) => t.n.toLowerCase() === name);
  if (town) { showPlace({ st: town.s, lga: town.l, town: town.n }); return; }
  for (const st of STATES) {
    const row = lgasOf(st).find((r) => r.n.toLowerCase() === name);
    if (row) { showPlace({ st, lga: row.n, town: '' }); return; }
  }
  renderNational(false);
  mapApi.refreshView();
}

countPageView();
main().catch((err) => {
  const s = $('#map-status');
  if (s) s.textContent = 'The map could not be started. The place list and saved resources are still available.';
  if (savedResources.all().length) {
    // The site shell may be cached even if the map data is temporarily offline.
    // Do not cover the saved list with an empty place-list overlay.
    setDrawerTitle('Your resources');
    setDrawer(true, { animate: false });
    selectTab([...document.querySelectorAll('[role="tab"]')].findIndex((t) => t.id === 'tab-saved'));
    renderSavedResources();
  } else $('#place-list').hidden = false;
  console.error(err);
});
