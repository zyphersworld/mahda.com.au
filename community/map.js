/* Community places map — mahda.com.au/community/
   Zoomable map of councils and towns. Contacts are loaded from existing
   site data (see community/data/README.md). Nothing is invented. */
(() => {
  'use strict';

  const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'NT', 'ACT'];
  const STATE_NAMES = {
    NSW: 'New South Wales', VIC: 'Victoria', QLD: 'Queensland', SA: 'South Australia',
    WA: 'Western Australia', TAS: 'Tasmania', NT: 'Northern Territory', ACT: 'Australian Capital Territory',
  };
  const KIND_LABEL = {
    city: 'City', town: 'Town', village: 'Village', suburb: 'Suburb', neighbourhood: 'Neighbourhood',
    lga: 'Local government area', district: 'District', territory: 'Territory', alias: 'Territory',
  };
  const CAT_ORDER = ['Emergency', 'Support lines', 'Housing', 'Health', 'Mental health', 'Libraries & learning', 'Community houses', 'Government services', 'Council services'];
  // Same idea as Cyber Watch street pins: one colour and icon per group.
  // Community-resource categories, not the street-map shop groups.
  const PIN_CATS = ['Emergency', 'Support lines', 'Housing', 'Health', 'Mental health', 'Libraries & learning', 'Community houses', 'Service clubs', 'Food relief', 'Government services', 'Council services'];
  const CAT_STYLE = {
    Emergency: { color: '#d84a5f', icon: '🚓' },
    'Support lines': { color: '#d98a2b', icon: '☎' },
    Housing: { color: '#a0607e', icon: '🏠' },
    Health: { color: '#c4476a', icon: '🩺' },
    'Mental health': { color: '#8a63d2', icon: '💬' },
    'Libraries & learning': { color: '#2f86c9', icon: '📚' },
    'Community houses': { color: '#6b4c9a', icon: '🏛' },
    'Service clubs': { color: '#5b9a3c', icon: '🤝' },
    'Food relief': { color: '#c47a2a', icon: '🍞' },
    'Government services': { color: '#4a6fa5', icon: '🏢' },
    'Council services': { color: '#2e9e6b', icon: '🏛' },
  };
  const AMENITY_MIN_ZOOM = 11;
  const LAYER_STORE = 'mahda.map.layers';
  const LEGEND_STORE = 'mahda.map.legend';
  const GROUP_STORE = 'mahda.map.groups';
  // Amenity layers are smaller and muted so the community-resource pins stay
  // the ones you notice. Only toilets and defibrillators start turned on.
  const AMENITY_GROUPS = [
    {
      id: 'essentials', title: 'Essentials', note: 'Shown from zoom 11.',
      layers: [
        { id: 'toilets', label: 'Public toilets', color: '#5d7380', mark: 'WC', on: true },
        { id: 'water', label: 'Drinking water', color: '#3d7d94', mark: 'W', on: false },
        { id: 'defib', label: 'Defibrillators', color: '#a85d68', mark: '+', on: true },
      ],
    },
    {
      id: 'transport', title: 'Transport and fuel', note: 'Shown from zoom 11.',
      layers: [
        { id: 'fuel', label: 'Petrol stations', color: '#8d7344', mark: 'F', on: false },
        { id: 'ev', label: 'EV charging', color: '#3f7d62', mark: 'E', on: false },
        { id: 'dump', label: 'Dump points', color: '#7a6848', mark: 'D', on: false },
        { id: 'parking', label: 'Accessible parking', color: '#5c6b78', mark: 'P', on: false },
      ],
    },
    {
      id: 'health', title: 'Health and safety', note: 'Shown from zoom 11.',
      layers: [
        { id: 'pharmacy', label: 'Pharmacies', color: '#3f6f62', mark: 'Rx', on: false },
        { id: 'hospital', label: 'Hospitals and urgent care', color: '#8d5a64', mark: 'H', on: false },
        { id: 'police', label: 'Police', color: '#3d5c80', mark: 'Po', on: false },
        { id: 'fire', label: 'Fire stations', color: '#8d5a3c', mark: 'Fi', on: false },
        { id: 'ambulance', label: 'Ambulance', color: '#7a5558', mark: 'A', on: false },
        { id: 'ses', label: 'SES', color: '#8d6a32', mark: 'S', on: false },
        { id: 'evac', label: 'Evacuation centres', color: '#8a6230', mark: 'Ev', on: false },
      ],
    },
    {
      id: 'community', title: 'Community and services', note: 'Shown from zoom 11.',
      layers: [
        { id: 'library', label: 'Libraries', color: '#4d6580', mark: 'L', on: false },
        { id: 'centre', label: 'Community centres', color: '#655880', mark: 'C', on: false },
        { id: 'post', label: 'Post offices', color: '#7a5c40', mark: 'Po', on: false },
        { id: 'playground', label: 'Playgrounds', color: '#4f7348', mark: 'Pl', on: false },
        { id: 'picnic', label: 'BBQs and picnic shelters', color: '#7a6840', mark: 'B', on: false },
        { id: 'wifi', label: 'Free public Wi-Fi', color: '#4a6e84', mark: 'Wi', on: false },
      ],
    },
  ];
  const AMENITY_STYLE = {};
  for (const group of AMENITY_GROUPS) for (const layer of group.layers) AMENITY_STYLE[layer.id] = layer;

  const OSM_CAT = {
    'Police station': 'Emergency',
    Library: 'Libraries & learning',
    'Neighbourhood house': 'Community houses',
    'Community centre': 'Community houses',
    'Community hall': 'Community houses',
    "Men's shed": 'Community houses',
    'Community club': 'Community houses',
    'Service club': 'Service clubs',
    'Food relief': 'Food relief',
    'Support service': 'Support lines',
    'Council office': 'Council services',
  };
  // Inverse of the projection used in cyber/data/towns (see build-map-data.mjs).
  const PROJ_K = Math.cos((26 * Math.PI) / 180) * 20;

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => {
    const s = String(u || '').trim();
    if (!/^https?:\/\//i.test(s) || /[\s"'<>]/.test(s)) return '';
    return s;
  };
  const norm = (s) => String(s || '').toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[/–—-]/g, ' ')
    .replace(/\b(shire|council|city|municipality|municipal|borough|regional|lga|the|of)\b/g, ' ')
    .replace(/\bcbd\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const telHref = (p) => 'tel:' + String(p).replace(/[^\d+]/g, '');
  const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return ''; } };
  const osmUrl = (id) => {
    const kind = { n: 'node', w: 'way', r: 'relation' }[String(id || '')[0]];
    return kind ? `https://www.openstreetmap.org/${kind}/${String(id).slice(1)}` : '';
  };
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  let catalog = null;
  let towns = [];
  let councils = {};
  let directories = {};
  let stateLinks = { national: [], states: {} };
  let postcodes = null;
  let events = [];
  let eventsReady = false;
  let map = null;
  let geoByState = {};
  let lgaLayer = {};
  let townLayer = null;
  let eventLayer = null;
  let highlightLayer = null;
  let stateFilter = '';
  let selected = null;
  let suggestItems = [];
  let suggestActive = -1;
  let contactLimit = 12;
  let panelSeq = 0;
  let eventMarkCache = null;
  const fullTowns = {};
  const communityCache = {};
  const listingsCache = {};
  const servicesCache = {};
  let actContacts = null;
  let labelLayer = null;
  let pinLayer = null;
  let casingByState = {};
  const pinCache = {};
  const pinLoading = {};
  let layerChoice = null;
  try {
    const saved = JSON.parse(localStorage.getItem(LAYER_STORE) || 'null');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) layerChoice = saved;
  } catch { layerChoice = null; }
  let pinViewKey = '';
  let pinShowChain = Promise.resolve();
  let lastPinAddMs = 0;
  let resourceGeo = { osm: {}, places: {} };
  let amenityIndex = null;
  const amenityTiles = {};
  const amenityTileLoads = {};
  let amenityLayer = null;
  let amenitySeq = 0;
  let townByLga = null;
  let townByStateName = null;
  const SERVICE_FILES = {
    WA: 'data/services-wa.json',
    TAS: 'data/services-tas.json',
    NT: 'data/services-nt.json',
    ACT: 'data/act-contacts.json',
  };

  function cssColor(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function loadJSON(url) {
    return fetch(url).then((r) => {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.json();
    });
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(src));
      document.body.appendChild(s);
    });
  }

  function lgasOf(st) {
    return (catalog && catalog.states[st] && catalog.states[st].lgas) || [];
  }

  function lgaRow(st, name) {
    return lgasOf(st).find((r) => r.n === name) || null;
  }

  function findTown(st, lga, name) {
    const n = norm(name);
    return towns.find((t) => t.s === st && t.l === lga && norm(t.n) === n) || null;
  }

  function townsIn(st, lga) {
    return towns.filter((t) => t.s === st && (!lga || t.l === lga));
  }

  /* ---------- events ---------- */
  const placeIndex = new Map();
  function addKey(key, item) {
    if (!key) return;
    if (!placeIndex.has(key)) placeIndex.set(key, []);
    placeIndex.get(key).push(item);
  }

  function buildPlaceIndex() {
    placeIndex.clear();
    if (!catalog) return;
    for (const st of STATES) {
      for (const r of lgasOf(st)) {
        addKey(norm(r.n), { st, lga: r.n, town: null, k: r.territory ? 'territory' : 'lga', lat: r.lat, lng: r.lng });
      }
      for (const d of (catalog.states[st] && catalog.states[st].districts) || []) {
        const act = lgaRow('ACT', 'Australian Capital Territory');
        addKey(norm(d), { st: 'ACT', lga: 'Australian Capital Territory', town: d, k: 'district', lat: act && act.lat, lng: act && act.lng });
      }
    }
    const act = lgaRow('ACT', 'Australian Capital Territory');
    if (act) addKey('canberra', { st: 'ACT', lga: act.n, town: null, k: 'alias', lat: act.lat, lng: act.lng });
    for (const t of towns) addKey(norm(t.n), { st: t.s, lga: t.l, town: t.n, k: t.k, lat: t.a, lng: t.g });
  }

  function matchPiece(raw, states) {
    const n = norm(raw);
    if (n.length < 3) return [];
    const lookups = [n];
    if (n.startsWith('greater ')) lookups.push(n.slice(8));
    const cands = [];
    for (const [key, places] of placeIndex) {
      let hit = false;
      for (const look of lookups) {
        if (key === look || (key.length >= 4 && look.startsWith(key + ' '))) { hit = true; break; }
      }
      if (hit) cands.push([key.length, places]);
    }
    if (!cands.length) return [];
    const best = Math.max(...cands.map((c) => c[0]));
    let hits = [];
    for (const [len, places] of cands) {
      if (len !== best) continue;
      for (const p of places) if (!states.length || states.includes(p.st)) hits.push(p);
    }
    const lgas = hits.filter((h) => h.k === 'lga' || h.k === 'territory');
    if (lgas.length && /\b(shire|council|lga)\b/i.test(raw)) {
      const allowed = new Set(lgas.map((h) => h.st + '|' + h.lga));
      hits = hits.filter((h) => !h.town || h.k === 'district' || allowed.has(h.st + '|' + h.lga));
    }
    return hits;
  }

  function eventsFor(st, lga, town) {
    const out = [];
    const seen = new Set();
    for (const e of events) {
      if (st && !(e.states || []).includes(st)) continue;
      let hit = false;
      for (const loc of e.locations || []) {
        for (const part of String(loc).split(/\s*\/\s*/)) {
          for (const m of matchPiece(part, e.states || [])) {
            if (m.st !== st || m.lga !== lga) continue;
            if (town) {
              if (m.town && norm(m.town) === norm(town)) hit = true;
            } else hit = true;
          }
        }
      }
      if (hit && e.id && !seen.has(e.id)) { seen.add(e.id); out.push(e); }
    }
    return out;
  }

  function eventMarkers() {
    if (eventMarkCache) return eventMarkCache;
    const marks = new Map();
    for (const e of events) {
      const hits = [];
      for (const loc of e.locations || []) {
        for (const part of String(loc).split(/\s*\/\s*/)) hits.push(...matchPiece(part, e.states || []));
      }
      const seen = new Set();
      for (const h of hits) {
        if (h.lat == null || h.lng == null) continue;
        const key = h.st + '|' + h.lga + '|' + (h.town || '') + '|' + e.id;
        if (seen.has(key)) continue;
        seen.add(key);
        const mk = (Math.round(h.lat * 200) / 200) + ',' + (Math.round(h.lng * 200) / 200);
        if (!marks.has(mk)) marks.set(mk, { lat: h.lat, lng: h.lng, st: h.st, lga: h.lga, town: h.town, events: [] });
        const row = marks.get(mk);
        if (!row.events.some((x) => x.id === e.id)) row.events.push(e);
      }
    }
    eventMarkCache = [...marks.values()];
    return eventMarkCache;
  }

  function ingestEvents(data) {
    if (eventsReady) return;
    events = (data && Array.isArray(data.events)) ? data.events.filter((e) => e && typeof e === 'object') : [];
    eventsReady = true;
    eventMarkCache = null;
    if (catalog) buildPlaceIndex();
    drawEventMarkers();
    if (selected) renderPanel(selected, { keepLimit: true });
  }

  /* ---------- panel ---------- */
  function srcAnchor(src) {
    const s = safeUrl(src);
    if (!s) return '';
    return `<a class="src" href="${esc(s)}" target="_blank" rel="noopener noreferrer">source</a>`;
  }

  function linkRows(items) {
    return items.map((r) => {
      const url = safeUrl(r.u);
      const bits = esc(r.n);
      const sub = r.d ? `<small>${esc(r.d)}</small>` : '';
      const src = safeUrl(r.src);
      const srcA = src && src !== url ? ` ${srcAnchor(src)}` : '';
      if (r.phText) return `<li><span>${bits} · ${esc(r.phText)}</span>${sub}${srcA}</li>`;
      if (r.tel) return `<li><a href="${esc(telHref(r.tel))}">${bits} · ${esc(r.tel)}</a>${sub}${srcA}</li>`;
      if (url) return `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${bits}<span class="vh"> (opens in a new tab)</span></a>${sub}${srcA}</li>`;
      return `<li>${bits}${sub}${srcA}</li>`;
    }).join('');
  }

  function contactLi(e) {
    const url = safeUrl(e.u);
    const name = url
      ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(e.n)}<span class="vh"> (opens in a new tab)</span></a>`
      : esc(e.n);
    const bits = [];
    if (e.ph && e.alt_ph) {
      bits.push(`<a href="${esc(telHref(e.ph))}">${esc(e.ph)}</a>${srcAnchor(e.src) ? ' ' + srcAnchor(e.src) : ''}`);
      bits.push(`<a href="${esc(telHref(e.alt_ph))}">${esc(e.alt_ph)}</a>${srcAnchor(e.alt_src) ? ' ' + srcAnchor(e.alt_src) : ''}`);
    } else if (e.ph) {
      bits.push(`<a href="${esc(telHref(e.ph))}">${esc(e.ph)}</a>`);
    }
    if (e.em) bits.push(`<a href="mailto:${esc(e.em)}">${esc(e.em)}</a>`);
    if (safeUrl(e.fb)) bits.push(`<a href="${esc(safeUrl(e.fb))}" target="_blank" rel="noopener noreferrer">Facebook</a>`);
    if (safeUrl(e.ig)) bits.push(`<a href="${esc(safeUrl(e.ig))}" target="_blank" rel="noopener noreferrer">Instagram</a>`);
    const src = safeUrl(e.src);
    if (!e.alt_ph && src && src !== url) bits.push(srcAnchor(src));
    const where = [e.town || '', e.what || ''].filter(Boolean).join(' · ');
    const unmapped = e.unmapped ? '<small class="unmapped">Location not mapped</small>' : '';
    return `<li class="contact"><span class="lp-name">${name}</span><span class="tag">${esc(e.cat || 'Contact')}</span>${where ? `<small>${esc(where)}</small>` : ''}${unmapped}${bits.length ? `<span class="lp-bits">${bits.join(' · ')}</span>` : ''}</li>`;
  }

  function sortContacts(list) {
    const rank = (c) => {
      const i = CAT_ORDER.indexOf(c);
      return i < 0 ? CAT_ORDER.length : i;
    };
    return list.slice().sort((a, b) => rank(a.cat) - rank(b.cat) || String(a.cat).localeCompare(String(b.cat)) || String(a.n).localeCompare(String(b.n)));
  }

  function mergeContacts(rows) {
    const out = [];
    const seen = new Map();
    for (const row of rows) {
      const key = norm(row.n) + '|' + norm(row.town || '');
      const prev = seen.get(key);
      if (prev) {
        if (!prev.ph && row.ph) { prev.ph = row.ph; if (row.src) prev.src = row.src; }
        if (!prev.alt_ph && row.alt_ph) { prev.alt_ph = row.alt_ph; if (row.alt_src) prev.alt_src = row.alt_src; }
        if (!prev.u && row.u) prev.u = row.u;
        if (!prev.em && row.em) prev.em = row.em;
        if (!prev.what && row.what) prev.what = row.what;
        if (row.lat != null && prev.lat == null) {
          prev.lat = row.lat;
          prev.lng = row.lng;
          prev.geo = row.geo;
        }
        if (prev.lat != null) prev.unmapped = false;
        else if (row.unmapped) prev.unmapped = true;
        continue;
      }
      seen.set(key, row);
      out.push(row);
    }
    return sortContacts(out);
  }

  function rowsFromCommunity(data, town) {
    const rows = [];
    for (const e of (data && data.entries) || []) {
      if (town && e.town && norm(e.town) !== norm(town)) continue;
      rows.push({
        n: e.n, cat: e.cat || 'Contact', town: e.town || '', what: e.what || '',
        ph: e.ph || '', em: e.em || '', u: safeUrl(e.u), src: safeUrl(e.src || e.u), kind: 'checked',
      });
    }
    return rows;
  }

  function rowsFromListings(data, lga, town) {
    const C = data && data.councils && data.councils[lga];
    if (!C) return [];
    const rows = [];
    for (const e of C.entries || []) {
      if (town && e.town && norm(e.town) !== norm(town)) continue;
      rows.push({
        n: e.n, cat: e.type || e.grp || 'Community group', town: e.town || '',
        ph: e.ph || '', em: e.em || '', u: safeUrl(e.web), src: safeUrl(e.u),
        fb: e.fb, ig: e.ig, kind: 'listing',
      });
    }
    return rows;
  }

  function rowsFromOsm(data, lga, town) {
    const C = data && data.councils && data.councils[lga];
    if (!C) return [];
    const rows = [];
    for (const p of C.places || []) {
      if (town && p.town && norm(p.town) !== norm(town)) continue;
      if (town && !p.town) continue;
      const point = coordsFromOsm(p.osm, p.x, p.y);
      rows.push({
        n: p.n, cat: p.t || 'Place', town: p.town || '', what: p.addr || '',
        ph: p.ph || '', em: p.em || '', u: safeUrl(p.web), src: osmUrl(p.osm),
        fb: p.fb, ig: p.ig, kind: 'osm', osm: p.osm || '',
        lat: point && point.lat, lng: point && point.lng, geo: point && point.geo,
        unmapped: !!(p.town && !point),
      });
    }
    return rows;
  }

  function townRecord(data, lga, town) {
    const C = data && data.councils && data.councils[lga];
    if (!C || !town) return null;
    return (C.towns || []).find((t) => norm(t.n) === norm(town)) || null;
  }

  async function loadFull(st) {
    if (fullTowns[st]) return fullTowns[st];
    try {
      fullTowns[st] = await loadJSON(`../cyber/data/towns/${st}.json`);
    } catch {
      fullTowns[st] = { councils: {} };
    }
    return fullTowns[st];
  }

  async function loadCommunity(st, file) {
    const key = st + '|' + file;
    if (communityCache[key]) return communityCache[key];
    try {
      communityCache[key] = await loadJSON(`../cyber/data/community/${st}/${file}.json`);
    } catch {
      communityCache[key] = { entries: [] };
    }
    return communityCache[key];
  }

  async function loadListings(st) {
    if (listingsCache[st]) return listingsCache[st];
    const n = catalog && catalog.coverage && catalog.coverage.byState[st] && catalog.coverage.byState[st].listings;
    if (!n) { listingsCache[st] = { councils: {} }; return listingsCache[st]; }
    try {
      listingsCache[st] = await loadJSON(`../cyber/data/listings/${st}.json`);
    } catch {
      listingsCache[st] = { councils: {} };
    }
    return listingsCache[st];
  }

  async function loadServices(st) {
    if (!SERVICE_FILES[st]) return null;
    if (servicesCache[st]) return servicesCache[st];
    try {
      servicesCache[st] = await loadJSON(SERVICE_FILES[st]);
    } catch (err) {
      console.error(err);
      servicesCache[st] = { entries: [] };
    }
    return servicesCache[st];
  }

  function organisationKind(council) {
    const t = (council && council.body_type) || '';
    if (/land-rights/i.test(t)) return 'land';
    if (/statutory authority/i.test(t)) return 'authority';
    return 'council';
  }

  function entryFromChecked(e) {
    const alt = e.alt_listed || null;
    return {
      n: e.n, cat: e.cat || 'Contact', town: e.town || '', what: e.what || '',
      ph: e.ph || '', em: e.em || '', u: safeUrl(e.u), src: safeUrl(e.src || e.u),
      alt_ph: (alt && alt.ph) || '', alt_src: safeUrl(alt && alt.src),
      lga: e.lga || '', kind: 'checked',
    };
  }

  function mergeCouncilRecord(st, name, base, phonePatch, webPatch) {
    const row = { ...(base || {}) };
    if (webPatch) {
      if (!row.u && webPatch.u) row.u = webPatch.u;
      if (webPatch.body_type) row.body_type = webPatch.body_type;
      if (webPatch.src) row.u_src = webPatch.src;
      if (typeof webPatch.ph === 'string' && webPatch.ph) {
        row.ph = webPatch.ph;
        row.ph_src = webPatch.src || '';
        if (webPatch.ph_as_published) row.ph_as_published = webPatch.ph_as_published;
      }
    }
    if (phonePatch && phonePatch.ph) {
      row.ph = phonePatch.ph;
      row.ph_src = phonePatch.src || '';
      if (phonePatch.ph_as_published) row.ph_as_published = phonePatch.ph_as_published;
      if (phonePatch.note) row.ph_note = phonePatch.note;
    }
    // Printed number and the page's tel: link disagree. Show the printed number only.
    if (st === 'NT' && name === 'West Daly') row.ph_notel = true;
    return row;
  }

  function mergeCouncilExtras(base, phones, websites) {
    const out = {};
    for (const st of STATES) {
      const b = (base && base[st]) || {};
      const p = (phones && phones.councils && phones.councils[st]) || {};
      const w = (websites && websites.councils && websites.councils[st]) || {};
      const names = new Set([...Object.keys(b), ...Object.keys(p), ...Object.keys(w)]);
      out[st] = {};
      for (const name of names) out[st][name] = mergeCouncilRecord(st, name, b[name], p[name], w[name]);
    }
    return out;
  }

  function statewideBlock(st) {
    const pack = (stateLinks.states && stateLinks.states[st]) || {};
    const rows = [];
    if (pack.police) rows.push(pack.police);
    if (pack.councils) rows.push(pack.councils);
    for (const extra of pack.extra || []) rows.push(extra);
    for (const n of stateLinks.national || []) rows.push(n);
    if (!rows.length) return '';
    return `<details class="statewide"><summary>Statewide and national contacts</summary><p class="small">These are not specific to this place. They are the same contacts already recorded on Cyber Watch.</p><ul class="link-list">${linkRows(rows)}</ul></details>`;
  }

  function eventBlock(list) {
    if (!list.length) return '<h4>Incidents at this place</h4><p class="small">No incident in the current list matches this place.</p>';
    const items = list.map((e) => {
      const id = e.id ? `<a href="#${esc(e.id)}">${esc(e.title || e.id)}</a>` : esc(e.title || 'Incident');
      const locs = (e.locations || []).filter(Boolean).join(' · ');
      return `<li>${id}${locs ? `<small>${esc(locs)}</small>` : ''}</li>`;
    }).join('');
    return `<h4>Incidents at this place · ${list.length}</h4><ul class="link-list incidents-at">${items}</ul>`;
  }

  async function renderPanel(sel, opts) {
    const panel = $('#place-panel');
    if (!panel || !sel) return;
    if (!opts || !opts.keepLimit) contactLimit = 12;
    const my = ++panelSeq;
    const row = lgaRow(sel.st, sel.lga);
    const town = sel.town ? findTown(sel.st, sel.lga, sel.town) : null;
    const district = sel.district || null;
    const title = district || (town ? town.n : sel.lga);
    const kind = district ? 'District' : town ? (KIND_LABEL[town.k] || 'Place') : (row && row.territory ? 'Territory' : 'Local government area');
    panel.hidden = false;
    $('#map-stage').classList.add('panel-open');
    panel.innerHTML = `<div class="place-panel-bar"><p class="eyebrow">${esc(sel.st)} · ${esc(kind)}</p><button type="button" class="ghost" id="place-close">Close</button></div>
      <h3 id="place-heading" tabindex="-1">${esc(title)}</h3>
      <p class="small" id="place-lead">${esc(STATE_NAMES[sel.st] || sel.st)}${town ? ` · ${esc(sel.lga)}` : ''}</p>
      <p class="small" id="place-loading">Loading contacts…</p>`;
    const heading = $('#place-heading');
    if (heading) heading.focus();
    if (map) setTimeout(() => map.invalidateSize(), 60);

    const council = (councils[sel.st] || {})[sel.lga] || null;
    const directory = (directories[sel.st] || {})[sel.lga] || null;
    const checkedFile = row && row.checked;
    const [full, checked, listed, services] = await Promise.all([
      sel.st === 'ACT' ? null : loadFull(sel.st),
      checkedFile ? loadCommunity(sel.st, checkedFile) : null,
      loadListings(sel.st),
      loadServices(sel.st),
    ]);
    if (my !== panelSeq) return;

    const tRec = townRecord(full, sel.lga, sel.town);
    const facts = [];
    if (tRec && tRec.pop) facts.push(`About ${Number(tRec.pop).toLocaleString('en-AU')} people (${esc(tRec.popSrc || 'recorded in the towns file')}).`);
    else if (town && town.p) facts.push(`About ${Number(town.p).toLocaleString('en-AU')} people (figure from the towns file).`);
    if (district) facts.push('No separate boundary is on this map. The ACT Government runs local services for every district.');

    const councilRows = [];
    const orgKind = organisationKind(council);
    const LINK_LABEL = { land: 'Land council', authority: 'Managing authority' };
    const CALL_LABEL = { land: 'Call the land council', authority: 'Call the managing authority', council: 'Call the council' };
    if (sel.st === 'ACT') {
      for (const r of ((stateLinks.states.ACT && stateLinks.states.ACT.local) || [])) councilRows.push(r);
    } else if (council && safeUrl(council.u)) {
      const label = LINK_LABEL[orgKind] || `${sel.lga} council website`;
      const host = hostOf(council.u);
      const d = orgKind === 'council'
        ? (council.u_src ? `${host} · from the council's own site` : `${host} · from Wikidata, via the site council list`)
        : (council.body_type || host);
      councilRows.push({ n: label, u: council.u, d, src: council.u_src || '' });
    }
    if (council && council.ph && sel.st !== 'ACT') {
      const phoneRow = { n: CALL_LABEL[orgKind], src: council.ph_src || '' };
      if (council.ph_notel) {
        phoneRow.phText = council.ph;
        phoneRow.d = 'check number';
      } else {
        phoneRow.tel = council.ph;
        phoneRow.d = 'Main switchboard.';
      }
      councilRows.push(phoneRow);
    }
    if (directory && safeUrl(directory.u)) {
      councilRows.push({ n: directory.t || `${sel.lga} community directory`, u: directory.u, d: "The council's own list of local groups." });
    }
    if (tRec && safeUrl(tRec.web)) councilRows.push({ n: `${sel.town} website`, u: tRec.web, d: 'Recorded in OpenStreetMap.' });
    if (tRec && safeUrl(tRec.wp)) councilRows.push({ n: `About ${sel.town} on Wikipedia`, u: tRec.wp, d: 'Linked from Wikidata.' });

    const specific = [];
    const shireWide = [];
    const pushSplit = (rows) => {
      for (const r of rows) {
        if (!sel.town) { specific.push(r); continue; }
        if (r.town && norm(r.town) === norm(sel.town)) specific.push(r);
        else if (!r.town) shireWide.push(r);
      }
    };
    pushSplit(rowsFromCommunity(checked, sel.town));
    pushSplit(rowsFromListings(listed, sel.lga, sel.town));
    if (sel.town) {
      specific.push(...rowsFromOsm(full, sel.lga, sel.town));
      shireWide.push(...rowsFromOsm(full, sel.lga, null).filter((r) => !r.town));
    } else {
      specific.push(...rowsFromOsm(full, sel.lga, null));
    }
    const unplaced = [];
    const actTerritory = [];
    const actDistrict = [];
    if (services && sel.st === 'ACT') {
      for (const e of services.entries || []) {
        const row = entryFromChecked(e);
        if (e.districts && e.districts.length) {
          if (district && e.districts.includes(district)) actDistrict.push(row);
          else if (!district) actTerritory.push(row);
        } else actTerritory.push(row);
      }
      if (district) {
        const d = (services.districts || {})[district];
        if (d && d.community_council && (safeUrl(d.u) || d.ph)) {
          actDistrict.push({
            n: d.community_council,
            cat: 'Community houses',
            town: district,
            what: d.note || '',
            ph: d.ph || '',
            u: safeUrl(d.u),
            src: safeUrl(d.src),
            kind: 'checked',
          });
        }
      } else {
        specific.push(...actTerritory);
      }
    } else if (services) {
      for (const e of services.entries || []) {
        if (e.lga === sel.lga || (!e.lga && !e.town)) pushSplit([entryFromChecked(e)]);
        else if (!e.lga && e.town) unplaced.push(entryFromChecked(e));
      }
    }
    const names = osmNamesFor(full, sel.lga);
    for (const row of specific) locateChecked(row, sel.st, sel.lga, names);
    for (const row of shireWide) locateChecked(row, sel.st, sel.lga, names);
    for (const row of unplaced) locateChecked(row, sel.st, row.lga || '', names);
    for (const row of actDistrict) locateChecked(row, 'ACT', 'Australian Capital Territory', names);
    for (const row of actTerritory) locateChecked(row, 'ACT', 'Australian Capital Territory', names);
    const localSpecific = mergeContacts(specific);
    const localShire = mergeContacts(shireWide);
    let anyLocal = localSpecific.length || localShire.length || (directory && safeUrl(directory.u));
    if (sel.st === 'ACT' && district) anyLocal = true;

    const evs = eventsFor(sel.st, sel.lga, sel.town);
    const shownSpecific = localSpecific.slice(0, contactLimit);
    const more = localSpecific.length - shownSpecific.length;

    let html = `<div class="place-panel-bar"><p class="eyebrow">${esc(sel.st)} · ${esc(kind)}</p><button type="button" class="ghost" id="place-close">Close</button></div>
      <h3 id="place-heading" tabindex="-1">${esc(title)}</h3>
      <p class="small">${esc(STATE_NAMES[sel.st] || sel.st)}${town || district ? ` · ${esc(sel.lga)}` : ''}</p>
      ${facts.length ? `<p class="small">${facts.join(' ')}</p>` : ''}
      <h4>Council and links</h4>`;
    if (councilRows.length) html += `<ul class="link-list">${linkRows(councilRows)}</ul>`;
    else html += '<p class="small">No council website listed yet.</p>';
    if (sel.st === 'ACT' && district) {
      if (actDistrict.length) html += `<h4>This district · ${actDistrict.length}</h4><ul class="local-list">${sortContacts(actDistrict).map(contactLi).join('')}</ul>`;
      else html += '<p class="gap-note">No local contacts listed yet.</p>';
      if (actTerritory.length) html += `<h4>Territory-wide contacts · ${actTerritory.length}</h4><ul class="local-list">${sortContacts(actTerritory).map(contactLi).join('')}</ul>`;
    } else if (!anyLocal) html += '<p class="gap-note">No local contacts listed yet.</p>';
    else if (sel.town && !localSpecific.length) html += '<p class="gap-note">No contacts listed for this town yet.</p>';

    if (shownSpecific.length) {
      html += `<h4>Local resources · ${localSpecific.length}</h4><ul class="local-list" id="local-list">${shownSpecific.map(contactLi).join('')}</ul>`;
      if (more > 0) html += `<button type="button" class="ghost" id="place-more">Show ${Math.min(24, more)} more of ${more}</button>`;
    }
    if (sel.town && localShire.length) {
      html += `<h4>Also listed for all of ${esc(sel.lga)}</h4><ul class="local-list">${localShire.slice(0, 8).map(contactLi).join('')}</ul>`;
      if (localShire.length > 8) html += `<p class="small">${localShire.length - 8} more shire-wide contacts are on the shire panel.</p><button type="button" class="ghost" id="place-shire">Show all of ${esc(sel.lga)}</button>`;
    }
    if (unplaced.length) {
      html += `<details class="statewide"><summary>Recorded for this state, not matched to a shire · ${unplaced.length}</summary><p class="small">The source list left these without a council, so they are not shown as this shire’s own services.</p><ul class="local-list">${sortContacts(unplaced).map(contactLi).join('')}</ul></details>`;
    }
    html += eventBlock(evs);
    html += statewideBlock(sel.st);
    const sources = ['Council websites: Wikidata, via cyber/data/councils.json.'];
    if (council && council.u_src) sources.push('Council website added from community/data/council-websites.json.');
    if (council && council.ph_src) sources.push('Council phone: community/data/council-phones.json or council-websites.json. The source link is on the number.');
    if (directory) sources.push('Directory link: the council’s own site, via cyber/data/directories.json.');
    if (checked && (checked.entries || []).length) sources.push('Hand-checked list: cyber/data/community.');
    if (services && ((services.entries || []).length || (sel.st === 'ACT' && services.districts))) sources.push('Hand-checked list: community/data.');
    if (listed && listed.councils && listed.councils[sel.lga]) sources.push('Council directory copy: cyber/data/listings.');
    if (full && full.councils && full.councils[sel.lga] && (full.councils[sel.lga].places || []).length) sources.push('Places: OpenStreetMap contributors and Wikidata, via cyber/data/towns.');
    html += `<p class="src-note">${sources.map(esc).join(' ')} Details can change, so check before you rely on them.</p>`;
    panel.innerHTML = html;
    const h2 = $('#place-heading');
    if (h2 && opts && opts.focus) h2.focus();
    if (map) map.invalidateSize();
  }

  function closePanel() {
    panelSeq += 1;
    selected = null;
    const panel = $('#place-panel');
    if (panel) { panel.hidden = true; panel.innerHTML = ''; }
    $('#map-stage').classList.remove('panel-open');
    if (highlightLayer) highlightLayer.clearLayers();
    restyle();
    paintListPressed();
    writeHash(false);
    if (map) map.invalidateSize();
  }

  /* ---------- list fallback ---------- */
  function paintListPressed() {
    for (const btn of document.querySelectorAll('#place-fallback [data-st]')) {
      const on = !!(selected && btn.dataset.st === selected.st && btn.dataset.lga === selected.lga && (btn.dataset.town || '') === (selected.town || '') && (btn.dataset.district || '') === (selected.district || ''));
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function renderGroups() {
    const box = $('#place-groups');
    if (!box || !catalog) return;
    const q = ($('#place-q') && $('#place-q').value.trim()) || '';
    const results = $('#place-results');
    if (q) {
      box.hidden = true;
      if (results) results.hidden = false;
      return;
    }
    if (results) results.hidden = true;
    box.hidden = false;
    box.innerHTML = STATES.filter((st) => !stateFilter || st === stateFilter).map((st) => {
      const rows = lgasOf(st);
      const districts = (catalog.states[st] && catalog.states[st].districts) || [];
      const phoneOf = (state, name) => {
        const c = (councils[state] || {})[name];
        return c && c.ph ? `<small>${esc(c.ph)}</small>` : '';
      };
      const buttons = rows.map((r) => `<button type="button" class="place-btn" data-st="${esc(st)}" data-lga="${esc(r.n)}">${esc(r.n)}${phoneOf(st, r.n)}</button>`).join('');
      const dButtons = districts.map((d) => {
        const rec = actContacts && actContacts.districts && actContacts.districts[d];
        const ph = rec && rec.ph ? `<small>${esc(rec.ph)}</small>` : '';
        return `<button type="button" class="place-btn" data-st="ACT" data-lga="Australian Capital Territory" data-district="${esc(d)}">${esc(d)}${ph}</button>`;
      }).join('');
      const open = stateFilter === st ? ' open' : '';
      return `<details class="place-state"${open}><summary>${esc(STATE_NAMES[st])} · ${rows.length} ${st === 'ACT' ? 'territory' : 'areas'}${districts.length ? ` · ${districts.length} districts` : ''}</summary><div class="place-buttons">${buttons}${dButtons}</div></details>`;
    }).join('');
    paintListPressed();
  }

  function renderSearchResults(items, note) {
    const results = $('#place-results');
    if (!results) return;
    $('#place-groups').hidden = true;
    results.hidden = false;
    if (!items.length) {
      results.innerHTML = `<p class="small">${esc(note || 'Nothing matches. Try a postcode or another spelling.')}</p>`;
      return;
    }
    results.innerHTML = `<p class="small" id="place-hitcount">${items.length} ${items.length === 1 ? 'match' : 'matches'}</p><div class="place-buttons">${items.map((it, i) => {
      if (it.none) return '';
      return `<button type="button" class="place-btn" data-i="${i}" data-st="${esc(it.st)}" data-lga="${esc(it.lga || '')}" data-town="${esc(it.town || '')}" data-district="${esc(it.district || '')}"><b>${it.label}</b><small>${esc(it.sub)}</small></button>`;
    }).join('')}</div>`;
    paintListPressed();
  }

  async function ensurePostcodes() {
    if (postcodes) return postcodes;
    try { postcodes = (await loadJSON('../cyber/data/postcodes.json')).postcodes || {}; }
    catch { postcodes = {}; }
    return postcodes;
  }

  async function searchPlaces(raw) {
    const v = raw.trim();
    if (!v) { renderGroups(); return; }
    if (/^\d{1,4}$/.test(v)) {
      const pc = await ensurePostcodes();
      const keys = Object.keys(pc).filter((k) => k.startsWith(v)).sort().slice(0, 12);
      const items = [];
      for (const k of keys) {
        for (const [st, name] of pc[k] || []) {
          const lga = name || (st === 'ACT' ? 'Australian Capital Territory' : '');
          items.push({
            st, lga, town: '', label: `${k} ${lga || STATE_NAMES[st] || st}`,
            sub: `${st}${name ? '' : ' · no council named on this postcode'}`,
          });
          if (items.length >= 8) break;
        }
        if (items.length >= 8) break;
      }
      suggestItems = items;
      renderSearchResults(items, v.length < 4 ? 'No postcodes start with ' + v + '.' : 'No council found for postcode ' + v + '.');
      return;
    }
    if (v.length < 2) { suggestItems = []; renderSearchResults([], 'Type at least two letters, or a postcode.'); return; }
    const n = v.toLowerCase();
    const rank = (name) => {
      const l = name.toLowerCase();
      if (l.startsWith(n)) return 0;
      if (l.split(/[\s-]+/).some((w) => w.startsWith(n))) return 1;
      if (l.includes(n)) return 2;
      return 9;
    };
    const here = (st) => (stateFilter && st === stateFilter ? 0 : 1);
    const items = [];
    for (const t of towns) {
      const r = rank(t.n);
      if (r < 2) items.push({ r, here: here(t.s), pop: t.p || 0, st: t.s, lga: t.l, town: t.n, label: t.n, sub: `${KIND_LABEL[t.k] || 'Place'} in ${t.l} · ${t.s}` });
    }
    items.sort((a, b) => a.r - b.r || a.here - b.here || b.pop - a.pop || a.label.localeCompare(b.label));
    const top = items.slice(0, 8);
    for (const st of STATES) {
      for (const row of lgasOf(st)) {
        const r = rank(row.n);
        if (r < 9) top.push({ r, here: here(st), pop: 0, st, lga: row.n, town: '', label: row.n, sub: `${row.territory ? 'Territory' : 'Council'} · ${st}` });
      }
    }
    top.sort((a, b) => a.r - b.r || a.here - b.here || b.pop - a.pop || a.label.localeCompare(b.label));
    const trimmed = [];
    const seen = new Set();
    for (const it of top) {
      const key = it.st + '|' + it.lga + '|' + it.town;
      if (seen.has(key)) continue;
      seen.add(key);
      trimmed.push(it);
      if (trimmed.length >= 12) break;
    }
    suggestItems = trimmed;
    renderSearchResults(trimmed, `Nothing matches “${v}”. Try a postcode.`);
  }

  /* ---------- map ---------- */
  function styleOf(feature) {
    const p = feature.properties || {};
    const on = selected && selected.st === p.st && selected.lga === p.n;
    const dim = stateFilter && stateFilter !== p.st;
    return {
      color: on ? '#066b5e' : '#123a66',
      weight: on ? 3.2 : 2.1,
      opacity: dim ? 0.4 : 1,
      lineJoin: 'round',
      lineCap: 'round',
      fillColor: on ? '#148f7e' : '#2a6cb0',
      fillOpacity: dim ? 0.04 : on ? 0.34 : 0.16,
    };
  }

  function casingStyle(feature) {
    const p = feature.properties || {};
    const dim = stateFilter && stateFilter !== p.st;
    return {
      color: '#ffffff',
      weight: 5.5,
      opacity: dim ? 0.28 : 0.92,
      fill: false,
      interactive: false,
      lineJoin: 'round',
      lineCap: 'round',
    };
  }

  function restyle() {
    for (const st of Object.keys(geoByState)) geoByState[st].setStyle(styleOf);
    for (const st of Object.keys(casingByState)) casingByState[st].setStyle(casingStyle);
    paintListPressed();
  }

  function drawTowns() {
    if (!map || !townLayer || !map._loaded) return;
    townLayer.clearLayers();
    const z = map.getZoom();
    const bounds = map.getBounds().pad(0.15);
    const focusLga = selected && selected.lga;
    for (const t of towns) {
      if (stateFilter && t.s !== stateFilter) continue;
      if (t.a == null || t.g == null) continue;
      const inFocus = focusLga && t.s === selected.st && t.l === focusLga;
      if (!inFocus) {
        if (t.k === 'suburb' || t.k === 'neighbourhood') { if (z < 12) continue; }
        else if (t.k === 'village') { if (z < (stateFilter ? 8 : 9)) continue; }
        else if (t.k === 'town') { if (z < (stateFilter ? 6 : 7)) continue; }
        else if (z < 5) continue;
      }
      if (!bounds.contains([t.a, t.g])) continue;
      const marker = L.circleMarker([t.a, t.g], {
        renderer: townLayer.options.renderer,
        pane: 'towns',
        radius: t.k === 'city' ? 5 : t.k === 'town' ? 4 : 3,
        color: '#142033',
        weight: 1,
        fillColor: '#c47a12',
        fillOpacity: 0.95,
      });
      marker.bindTooltip(`${t.n} · ${t.l}`, { direction: 'top' });
      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        selectPlace(t.s, t.l, t.n);
      });
      marker.addTo(townLayer);
    }
  }

  function drawEventMarkers() {
    if (!map || !eventLayer) return;
    eventLayer.clearLayers();
    for (const m of eventMarkers()) {
      if (stateFilter && m.st !== stateFilter) continue;
      const marker = L.circleMarker([m.lat, m.lng], {
        renderer: eventLayer.options.renderer,
        pane: 'events',
        radius: 8,
        color: cssColor('--crit', '#ff8b9a'),
        weight: 2,
        fillColor: cssColor('--crit', '#ff8b9a'),
        fillOpacity: 0.85,
      });
      const title = m.events.map((e) => e.title).filter(Boolean).slice(0, 2).join(' · ');
      marker.bindTooltip(`${m.events.length} incident${m.events.length === 1 ? '' : 's'}${title ? ': ' + title : ''}`, { direction: 'top' });
      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        selectPlace(m.st, m.lga, m.town || null);
      });
      marker.addTo(eventLayer);
    }
  }

  function drawLabels() {
    if (!map || !labelLayer || !catalog || !map._loaded) return;
    labelLayer.clearLayers();
    const z = map.getZoom();
    if (z < 6) return;
    const size = map.getSize();
    const bounds = map.getBounds().pad(0.08);
    const candidates = [];
    if (z <= 11) {
      for (const st of STATES) {
        if (stateFilter && st !== stateFilter) continue;
        for (const row of lgasOf(st)) {
          if (row.lat == null || row.lng == null) continue;
          if (!bounds.contains([row.lat, row.lng])) continue;
          const box = row.bbox;
          const span = box ? Math.max(box[2] - box[0], box[3] - box[1]) : 0.2;
          if (z <= 6 && span < 1.2) continue;
          if (z === 7 && span < 0.55) continue;
          if (z === 8 && span < 0.22) continue;
          const area = box ? (box[2] - box[0]) * (box[3] - box[1]) : 0;
          const on = selected && selected.st === st && selected.lga === row.n;
          candidates.push({ lat: row.lat, lng: row.lng, text: row.n, kind: 'shire', st, lga: row.n, priority: on ? -1e9 : -area });
        }
      }
    } else if (selected) {
      const row = lgaRow(selected.st, selected.lga);
      if (row && row.lat != null && bounds.contains([row.lat, row.lng])) {
        candidates.push({ lat: row.lat, lng: row.lng, text: row.n, kind: 'shire', st: selected.st, lga: row.n, priority: -1e9 });
      }
    }
    const focus = selected && selected.lga;
    for (const t of towns) {
      if (stateFilter && t.s !== stateFilter) continue;
      if (t.a == null || t.g == null) continue;
      const inFocus = !!(focus && t.s === selected.st && t.l === focus);
      let show = false;
      if (t.k === 'city') show = z >= (inFocus ? 7 : 8);
      else if (t.k === 'town') show = z >= (inFocus ? 8 : 9);
      else if (t.k === 'village') show = z >= (inFocus ? 9 : 10);
      else show = z >= (inFocus ? 11 : 12);
      if (!show || !bounds.contains([t.a, t.g])) continue;
      const on = selected && selected.town && selected.st === t.s && selected.lga === t.l && norm(selected.town) === norm(t.n);
      const rank = { city: 0, town: 1, village: 2, suburb: 3, neighbourhood: 4 }[t.k] ?? 5;
      candidates.push({
        lat: t.a, lng: t.g, text: t.n, kind: 'town', k: t.k, st: t.s, lga: t.l, town: t.n,
        priority: on ? -1e8 : rank * 1e7 - (t.p || 0),
      });
    }
    candidates.sort((a, b) => a.priority - b.priority);
    const boxes = [];
    let placed = 0;
    const cap = z >= 12 ? 70 : 48;
    for (const c of candidates) {
      if (placed >= cap && c.priority > -1e8) break;
      const fs = c.kind === 'shire' ? 13 : (c.k === 'village' || c.k === 'suburb' || c.k === 'neighbourhood' ? 11 : 12);
      const w = Math.ceil(String(c.text).length * fs * 0.62) + 16;
      const h = fs + 10;
      const pt = map.latLngToContainerPoint([c.lat, c.lng]);
      if (pt.x < -8 || pt.y < -8 || pt.x > size.x + 8 || pt.y > size.y + 8) continue;
      const box = { x: pt.x - w / 2, y: pt.y - h - 1, w, h };
      let hit = false;
      for (const b of boxes) {
        if (box.x < b.x + b.w + 5 && box.x + box.w + 5 > b.x && box.y < b.y + b.h + 3 && box.y + box.h + 3 > b.y) { hit = true; break; }
      }
      if (hit) continue;
      boxes.push(box);
      const kindWord = c.kind === 'shire' ? 'shire' : (KIND_LABEL[c.k] || 'place');
      const where = c.kind === 'town' ? ` in ${c.lga}` : '';
      const aria = `${c.text}, ${kindWord}${where}. Zoom to this place`;
      const icon = L.divIcon({
        className: `map-label ${c.kind}-label${c.k ? ' k-' + c.k : ''}`,
        html: `<span>${esc(c.text)}</span>`,
        iconSize: [w, h],
        iconAnchor: [Math.round(w / 2), h],
      });
      const place = { kind: c.kind, st: c.st, lga: c.lga, town: c.town || null };
      const marker = L.marker([c.lat, c.lng], {
        icon,
        interactive: true,
        keyboard: true,
        autoPanOnFocus: false,
        bubblingMouseEvents: false,
        pane: 'labels',
        title: aria,
        alt: aria,
      });
      let lastOpen = 0;
      const openLabel = (ev) => {
        const now = Date.now();
        if (now - lastOpen < 400) return;
        lastOpen = now;
        if (ev) {
          L.DomEvent.stop(ev);
          if (ev.originalEvent) L.DomEvent.stop(ev.originalEvent);
        }
        if (place.kind === 'town') selectPlace(place.st, place.lga, place.town, null, { zoomTo: true });
        else selectPlace(place.st, place.lga, null, null, { zoomTo: true });
      };
      marker.on('click', openLabel);
      marker.on('add', () => {
        const el = marker.getElement();
        if (!el || el.dataset.keybound) return;
        el.dataset.keybound = '1';
        el.dataset.kind = place.kind;
        el.dataset.name = c.text;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', aria);
        el.addEventListener('keydown', (ev) => {
          if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar') return;
          ev.preventDefault();
          ev.stopPropagation();
          openLabel();
        });
      });
      marker.addTo(labelLayer);
      placed += 1;
    }
  }

  function indexTowns() {
    townByLga = new Map();
    townByStateName = new Map();
    for (const t of towns) {
      if (t.a == null || t.g == null) continue;
      const k = t.s + '|' + norm(t.l) + '|' + norm(t.n);
      const prev = townByLga.get(k);
      if (!prev || (t.p || 0) > (prev.p || 0)) townByLga.set(k, t);
      const nk = t.s + '|' + norm(t.n);
      if (!townByStateName.has(nk)) townByStateName.set(nk, []);
      townByStateName.get(nk).push(t);
    }
  }

  function locateTown(st, lga, name) {
    const n = norm(name);
    if (!n || !townByLga) return null;
    if (lga) return townByLga.get(st + '|' + norm(lga) + '|' + n) || null;
    const list = townByStateName.get(st + '|' + n) || [];
    if (!list.length) return null;
    return list.slice().sort((a, b) => (b.p || 0) - (a.p || 0) || a.l.localeCompare(b.l))[0];
  }

  function xyToLatLng(x, y) {
    return [-9.5 - y / 20, x / PROJ_K + 112.5];
  }

  function inAustralia(lat, lng) {
    return lat >= -45 && lat <= -9 && lng >= 110 && lng <= 160;
  }

  function styleFor(cat) {
    return CAT_STYLE[cat] || { color: '#4a6fa5', icon: '●' };
  }

  const pinIcons = {};
  function iconFor(cat) {
    if (pinIcons[cat]) return pinIcons[cat];
    const s = styleFor(cat);
    pinIcons[cat] = L.divIcon({
      className: 'res-pin',
      html: `<span class="res-pin-dot" style="--pc:${s.color}"><span aria-hidden="true">${s.icon}</span></span>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -16],
    });
    return pinIcons[cat];
  }

  function layerOn(id) {
    if (layerChoice && Object.prototype.hasOwnProperty.call(layerChoice, id)) return !!layerChoice[id];
    if (AMENITY_STYLE[id]) return !!AMENITY_STYLE[id].on;
    return true;
  }

  function saveLayers() {
    try { localStorage.setItem(LAYER_STORE, JSON.stringify(layerChoice || {})); } catch { /* private mode */ }
  }

  function geoKey(st, lga, name, town) {
    return st + '|' + norm(lga) + '|' + norm(name) + '|' + norm(town);
  }

  function lookupPlace(st, lga, name, town) {
    const places = (resourceGeo && resourceGeo.places) || {};
    return places[geoKey(st, lga, name, town)] || places[geoKey(st, '', name, town)] || null;
  }

  function coordsFromOsm(id, x, y) {
    const hit = id && resourceGeo && resourceGeo.osm && resourceGeo.osm[id];
    if (hit && hit.length === 2 && Number.isFinite(hit[0]) && Number.isFinite(hit[1])) return { lat: hit[0], lng: hit[1], geo: 'osm' };
    if (x == null || y == null) return null;
    const [lat, lng] = xyToLatLng(x, y);
    if (!inAustralia(lat, lng)) return null;
    return { lat, lng, geo: 'osm' };
  }

  function osmNamesFor(full, lga) {
    const set = new Set();
    const bucket = full && full.councils && full.councils[lga];
    if (!bucket) return set;
    for (const p of bucket.places || []) set.add(norm(lga) + '|' + norm(p.n));
    return set;
  }

  function locateChecked(row, st, lga, names) {
    if (!row || row.kind !== 'checked') return row;
    const townRec = row.town ? locateTown(st, row.lga || lga || '', row.town) : null;
    const useLga = row.lga || (townRec && townRec.l) || lga || '';
    const hit = lookupPlace(st, useLga, row.n, row.town);
    if (hit && Number.isFinite(hit.lat) && Number.isFinite(hit.lng)) {
      row.lat = hit.lat;
      row.lng = hit.lng;
      row.geo = hit.src || 'nominatim';
      row.unmapped = false;
      return row;
    }
    const named = !!(names && names.has(norm(useLga) + '|' + norm(row.n)));
    row.unmapped = !!(row.town && !named);
    return row;
  }

  function pinPopup(p) {
    const url = safeUrl(p.u);
    const src = safeUrl(p.src);
    let html = `<div class="pin-pop"><b>${esc(p.n)}</b><span class="tag">${esc(p.cat || 'Contact')}</span>`;
    if (p.town) html += `<small>${esc(p.town)}</small>`;
    if (p.addr) html += `<small>${esc(p.addr)}</small>`;
    if (p.what && p.what !== p.addr) html += `<small>${esc(p.what)}</small>`;
    const bits = [];
    if (p.ph) bits.push(`<a href="${esc(telHref(p.ph))}">${esc(p.ph)}</a>`);
    if (p.alt_ph) bits.push(`<a href="${esc(telHref(p.alt_ph))}">${esc(p.alt_ph)}</a>`);
    if (url) bits.push(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Website</a>`);
    if (src) bits.push(`<a class="src" href="${esc(src)}" target="_blank" rel="noopener noreferrer">source</a>`);
    if (bits.length) html += `<span class="lp-bits">${bits.join(' · ')}</span>`;
    if (p.geo === 'nominatim') html += '<small>Mapped from its street address</small>';
    html += '</div>';
    return html;
  }

  function makePinMarker(p) {
    const marker = L.marker([p.lat, p.lng], {
      icon: iconFor(p.cat),
      title: `${p.n}${p.cat ? ', ' + p.cat : ''}`,
      alt: `${p.n}${p.cat ? ', ' + p.cat : ''}`,
      pane: 'resources',
      keyboard: true,
      cat: p.cat,
      st: p.st,
      osm: p.osm || '',
    });
    marker.bindPopup(pinPopup(p), { maxWidth: 300, minWidth: 180, autoPan: true, className: 'pin-popup' });
    marker.on('click', (ev) => { if (ev.originalEvent) L.DomEvent.stopPropagation(ev.originalEvent); });
    return marker;
  }

  function rememberCat(cat) {
    const c = cat || 'Contact';
    if (!PIN_CATS.includes(c)) PIN_CATS.push(c);
    return c;
  }

  async function mapPool(items, limit, fn) {
    const ret = new Array(items.length);
    let i = 0;
    async function worker() {
      while (i < items.length) {
        const k = i;
        i += 1;
        ret[k] = await fn(items[k]);
      }
    }
    const n = Math.min(limit, items.length) || 0;
    await Promise.all(Array.from({ length: n }, worker));
    return ret;
  }

  async function loadPins(st) {
    const t0 = performance.now();
    const exact = [];
    const names = new Set();
    const stats = { exact: 0, listOnly: 0, coveredByOsm: 0, skippedNoTown: 0, skippedUnmatched: 0, osm: 0, osmWithPhone: 0, osmWithWeb: 0 };
    if (st !== 'ACT') {
      let data = { councils: {} };
      try { data = await loadJSON(`../cyber/data/towns/${st}.json`); }
      catch (err) { console.error(err); }
      for (const [lga, bucket] of Object.entries((data && data.councils) || {})) {
        for (const p of bucket.places || []) {
          stats.osm += 1;
          if (p.ph) stats.osmWithPhone += 1;
          if (p.web) stats.osmWithWeb += 1;
          const point = coordsFromOsm(p.osm, p.x, p.y);
          if (!point) continue;
          const cat = rememberCat(OSM_CAT[p.t] || p.t || 'Contact');
          names.add(norm(lga) + '|' + norm(p.n));
          exact.push({
            lat: point.lat, lng: point.lng, geo: 'osm', osm: p.osm || '', n: p.n, cat, town: p.town || '',
            addr: p.addr || '', what: '', ph: p.ph || '', u: p.web || '', src: osmUrl(p.osm), st, lga,
          });
        }
      }
    }
    const checked = [];
    if (st === 'VIC' || st === 'SA') {
      const files = lgasOf(st).map((r) => r.checked).filter(Boolean);
      const packs = await mapPool(files, 8, (file) => loadCommunity(st, file));
      files.forEach((file, i) => {
        const lga = (lgasOf(st).find((r) => r.checked === file) || {}).n || '';
        for (const e of (packs[i] && packs[i].entries) || []) checked.push({ e, lga });
      });
    } else if (SERVICE_FILES[st]) {
      const services = await loadServices(st);
      for (const e of (services && services.entries) || []) checked.push({ e, lga: e.lga || '' });
    }
    for (const { e, lga } of checked) {
      const townName = e.town || '';
      const town = townName ? locateTown(st, lga, townName) : null;
      const resolved = lga || (town && town.l) || '';
      const hit = lookupPlace(st, resolved, e.n, townName);
      const sameOsm = names.has(norm(resolved) + '|' + norm(e.n));
      if (hit && Number.isFinite(hit.lat) && Number.isFinite(hit.lng) && inAustralia(hit.lat, hit.lng)) {
        if (sameOsm) { stats.coveredByOsm += 1; continue; }
        const cat = rememberCat(e.cat || 'Contact');
        const alt = e.alt_listed || null;
        exact.push({
          lat: hit.lat, lng: hit.lng, geo: hit.src || 'nominatim', osm: '', n: e.n, cat, town: townName,
          addr: '', what: e.what || '', ph: e.ph || '', alt_ph: (alt && alt.ph) || '',
          u: e.u || '', src: e.src || e.u || '', st, lga: resolved,
        });
        continue;
      }
      if (!townName) { stats.skippedNoTown += 1; continue; }
      if (!town) { stats.skippedUnmatched += 1; continue; }
      if (sameOsm) { stats.coveredByOsm += 1; continue; }
      stats.listOnly += 1;
    }
    const markers = exact.map(makePinMarker);
    stats.exact = exact.length;
    stats.ms = Math.round(performance.now() - t0);
    stats.markers = markers;
    return stats;
  }

  function pinStats() {
    const out = {};
    for (const st of STATES) {
      const p = pinCache[st];
      if (!p || !p.markers) continue;
      out[st] = {
        exact: p.exact, listOnly: p.listOnly, coveredByOsm: p.coveredByOsm,
        skippedNoTown: p.skippedNoTown, skippedUnmatched: p.skippedUnmatched,
        osm: p.osm, osmWithPhone: p.osmWithPhone, osmWithWeb: p.osmWithWeb, ms: p.ms,
        markers: p.markers.length,
      };
    }
    out.addMs = lastPinAddMs;
    return out;
  }

  let legendSig = '';
  let amenityTileSet = null;

  function groupOpen(id) {
    try {
      const saved = JSON.parse(localStorage.getItem(GROUP_STORE) || 'null');
      if (saved && typeof saved[id] === 'boolean') return saved[id];
    } catch { /* ignore */ }
    return id === 'resources' || id === 'essentials';
  }

  function setGroupOpen(id, open) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(GROUP_STORE) || '{}') || {}; } catch { saved = {}; }
    saved[id] = !!open;
    try { localStorage.setItem(GROUP_STORE, JSON.stringify(saved)); } catch { /* ignore */ }
  }

  function amenityListed(id) {
    if (!amenityIndex || !Array.isArray(amenityIndex.layers)) return !!AMENITY_STYLE[id];
    return amenityIndex.layers.includes(id);
  }

  function tileXY(lat, lng) {
    const n = 256;
    const x = Math.min(n - 1, Math.max(0, Math.floor((lng + 180) / 360 * n)));
    const rad = lat * Math.PI / 180;
    const y = Math.min(n - 1, Math.max(0, Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n)));
    return [x, y];
  }

  function tilesInView() {
    if (!map || !map._loaded) return [];
    const b = map.getBounds().pad(0.05);
    const nw = tileXY(b.getNorth(), b.getWest());
    const se = tileXY(b.getSouth(), b.getEast());
    const out = [];
    for (let x = Math.min(nw[0], se[0]); x <= Math.max(nw[0], se[0]); x++) {
      for (let y = Math.min(nw[1], se[1]); y <= Math.max(nw[1], se[1]); y++) out.push('8/' + x + '/' + y);
    }
    return out;
  }

  function viewCounts() {
    const counts = {};
    if (!map || !map._loaded) return counts;
    const b = map.getBounds();
    for (const st of statesInView()) {
      const pack = pinCache[st];
      if (!pack) continue;
      for (const m of pack.markers) {
        if (b.contains(m.getLatLng())) counts[m.options.cat] = (counts[m.options.cat] || 0) + 1;
      }
    }
    if (map.getZoom() >= AMENITY_MIN_ZOOM) {
      const keys = new Set(tilesInView());
      for (const [key, tile] of Object.entries(amenityTiles)) {
        if (!keys.has(key)) continue;
        for (const [layer, rows] of Object.entries(tile)) {
          for (const row of rows) if (b.contains([row[0], row[1]])) counts[layer] = (counts[layer] || 0) + 1;
        }
      }
    }
    return counts;
  }

  function legendRow(id, label, color, mark, emoji) {
    const sw = emoji
      ? `<i class="legend-swatch legend-emoji" style="--pc:${color}" aria-hidden="true">${mark}</i>`
      : `<i class="legend-swatch" style="--pc:${color}" aria-hidden="true">${esc(mark)}</i>`;
    return `<label class="legend-row"><input type="checkbox" data-layer="${esc(id)}" ${layerOn(id) ? 'checked' : ''}>${sw}<span class="legend-label">${esc(label)}</span><span class="legend-count" data-count="${esc(id)}"></span></label>`;
  }

  function legendGroup(id, title, note, rows, open) {
    return `<div class="legend-group"><div class="legend-group-bar"><button type="button" class="legend-disclosure" data-disclose="${esc(id)}" aria-expanded="${open ? 'true' : 'false'}" aria-controls="legend-g-${esc(id)}">${esc(title)}</button><button type="button" class="legend-bulk" data-group="${esc(id)}" data-bulk="on" aria-label="Turn on every layer in ${esc(title)}">All on</button><button type="button" class="legend-bulk" data-group="${esc(id)}" data-bulk="off" aria-label="Turn off every layer in ${esc(title)}">All off</button></div><div id="legend-g-${esc(id)}" class="legend-group-body"${open ? '' : ' hidden'}>${note ? `<p class="legend-note">${esc(note)}</p>` : ''}${rows}</div></div>`;
  }

  function legendHTML() {
    const resourceRows = PIN_CATS.map((c) => {
      const s = styleFor(c);
      return legendRow(c, c, s.color, s.icon, true);
    }).join('');
    let html = legendGroup('resources', 'Local resources', 'Pins sit on a mapped address or an OpenStreetMap place.', resourceRows, groupOpen('resources'));
    for (const group of AMENITY_GROUPS) {
      const layers = group.layers.filter((layer) => amenityListed(layer.id));
      if (!layers.length) continue;
      const rows = layers.map((layer) => legendRow(layer.id, layer.label, layer.color, layer.mark, false)).join('');
      html += legendGroup(group.id, group.title, group.note, rows, groupOpen(group.id));
    }
    return html;
  }

  function refreshLegendCounts() {
    const counts = viewCounts();
    const zoomed = map && map.getZoom() >= AMENITY_MIN_ZOOM;
    for (const el of document.querySelectorAll('#map-legend [data-count]')) {
      const id = el.getAttribute('data-count');
      if (AMENITY_STYLE[id] && !zoomed) { el.textContent = ''; continue; }
      const n = counts[id] || 0;
      el.textContent = n ? String(n) : '';
    }
    for (const input of document.querySelectorAll('#map-legend input[data-layer]')) {
      const on = layerOn(input.dataset.layer);
      if (input.checked !== on) input.checked = on;
    }
  }

  function ensureLegend() {
    const root = document.getElementById('map-legend');
    if (!root) return;
    const sig = PIN_CATS.join('|') + '|' + ((amenityIndex && amenityIndex.layers) || []).join('|');
    if (sig !== legendSig) {
      legendSig = sig;
      root.innerHTML = legendHTML();
    }
    refreshLegendCounts();
  }

  function setLayer(id, on) {
    if (!layerChoice) layerChoice = {};
    layerChoice[id] = !!on;
    saveLayers();
    pinViewKey = '';
    if (AMENITY_STYLE[id]) showAmenities();
    else showPins();
    refreshLegendCounts();
  }

  function setGroupLayers(groupId, on) {
    const ids = groupId === 'resources'
      ? PIN_CATS.slice()
      : ((AMENITY_GROUPS.find((g) => g.id === groupId) || {}).layers || []).map((l) => l.id).filter(amenityListed);
    if (!layerChoice) layerChoice = {};
    for (const id of ids) layerChoice[id] = !!on;
    saveLayers();
    pinViewKey = '';
    showPins();
    showAmenities();
    refreshLegendCounts();
  }

  function setLegendOpen(open, moveFocus) {
    const panel = document.getElementById('map-legend');
    const btn = document.getElementById('legend-toggle');
    if (!panel || !btn) return;
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.textContent = open ? 'Hide legend' : 'Legend';
    try { localStorage.setItem(LEGEND_STORE, open ? 'open' : 'closed'); } catch { /* ignore */ }
    if (open) ensureLegend();
    if (moveFocus) (open ? panel : btn).focus();
  }

  function wireLegend(root) {
    root.addEventListener('change', (e) => {
      const input = e.target.closest('input[data-layer]');
      if (!input) return;
      setLayer(input.dataset.layer, input.checked);
    });
    root.addEventListener('click', (e) => {
      const bulk = e.target.closest('[data-bulk]');
      if (bulk) { setGroupLayers(bulk.dataset.group, bulk.dataset.bulk === 'on'); return; }
      const disc = e.target.closest('[data-disclose]');
      if (!disc) return;
      const open = disc.getAttribute('aria-expanded') !== 'true';
      disc.setAttribute('aria-expanded', open ? 'true' : 'false');
      const body = document.getElementById(disc.getAttribute('aria-controls'));
      if (body) body.hidden = !open;
      setGroupOpen(disc.dataset.disclose, open);
    });
  }

  function loadAmenityTile(key) {
    if (amenityTiles[key]) return Promise.resolve(amenityTiles[key]);
    if (amenityTileLoads[key]) return amenityTileLoads[key];
    amenityTileLoads[key] = loadJSON('data/amenities/' + key + '.json').then((data) => {
      amenityTiles[key] = data || {};
      return amenityTiles[key];
    }).catch((err) => {
      console.error(err);
      amenityTiles[key] = {};
      return amenityTiles[key];
    }).finally(() => { delete amenityTileLoads[key]; });
    return amenityTileLoads[key];
  }

  const amenityIcons = {};
  function amenityIcon(id) {
    if (amenityIcons[id]) return amenityIcons[id];
    const s = AMENITY_STYLE[id] || { color: '#667788', mark: '•' };
    amenityIcons[id] = L.divIcon({
      className: 'amenity-pin',
      html: `<span class="amenity-dot" style="--pc:${s.color}">${esc(s.mark)}</span>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      popupAnchor: [0, -10],
    });
    return amenityIcons[id];
  }

  function amenityPopup(layer, row) {
    const name = row[3] || '';
    const op = row[4] || '';
    const hours = row[5] || '';
    const wc = row[6] || '';
    const fee = row[7] || '';
    const detail = row[8] || '';
    const label = (AMENITY_STYLE[layer] && AMENITY_STYLE[layer].label) || layer;
    let html = `<div class="pin-pop amenity-pop"><b>${esc(name || label)}</b><span class="tag">${esc(label)}</span>`;
    if (op) html += `<small>${esc(op)}</small>`;
    if (hours) html += `<small>${esc(hours)}</small>`;
    const bits = [];
    if (wc === 'y') bits.push('Wheelchair access');
    else if (wc === 'l') bits.push('Limited wheelchair access');
    else if (wc === 'n') bits.push('No wheelchair access');
    if (fee === 'y') bits.push('Fee');
    else if (fee === 'n') bits.push('No fee');
    if (detail && layer === 'fuel') bits.push('Fuel: ' + detail);
    if (detail && layer === 'ev') bits.push(detail);
    if (bits.length) html += `<small>${esc(bits.join(' · '))}</small>`;
    const link = osmUrl(row[2]);
    if (link) html += `<span class="lp-bits"><a class="src" href="${esc(link)}" target="_blank" rel="noopener noreferrer">OpenStreetMap</a></span>`;
    html += '</div>';
    return html;
  }

  function resourceOsmIds() {
    const set = new Set();
    for (const st of statesInView()) {
      const pack = pinCache[st];
      if (!pack) continue;
      for (const m of pack.markers) if (m.options.osm && layerOn(m.options.cat)) set.add(m.options.osm);
    }
    return set;
  }

  function showAmenities() {
    if (!amenityLayer || !map || !map._loaded) return;
    const seq = ++amenitySeq;
    if (map.getZoom() < AMENITY_MIN_ZOOM) {
      amenityLayer.clearLayers();
      ensureLegend();
      return;
    }
    const keys = tilesInView().filter((key) => !amenityTileSet || amenityTileSet.has(key));
    Promise.all(keys.map(loadAmenityTile)).then(() => {
      if (seq !== amenitySeq || !map || !amenityLayer) return;
      if (map.getZoom() < AMENITY_MIN_ZOOM) { amenityLayer.clearLayers(); ensureLegend(); return; }
      const bounds = map.getBounds().pad(0.25);
      const skip = resourceOsmIds();
      const markers = [];
      for (const key of keys) {
        const tile = amenityTiles[key];
        if (!tile) continue;
        for (const [layer, rows] of Object.entries(tile)) {
          if (!layerOn(layer) || !AMENITY_STYLE[layer]) continue;
          for (const row of rows) {
            if (skip.has(row[2]) || !bounds.contains([row[0], row[1]])) continue;
            const label = row[3] || AMENITY_STYLE[layer].label;
            const marker = L.marker([row[0], row[1]], {
              icon: amenityIcon(layer),
              pane: 'amenities',
              keyboard: true,
              title: label,
              alt: label + ', ' + AMENITY_STYLE[layer].label,
            });
            marker.bindPopup(amenityPopup(layer, row), { maxWidth: 280, minWidth: 160, autoPan: true, className: 'pin-popup' });
            markers.push(marker);
          }
        }
      }
      amenityLayer.clearLayers();
      if (markers.length) amenityLayer.addLayers(markers);
      const el = $('#au-map');
      if (el) el.dataset.amenities = markers.length ? '1' : '0';
      ensureLegend();
    }).catch((err) => { console.error(err); });
  }

  function bindClusterActivate(group) {
    if (!group) return;
    const activate = (ev) => {
      const cluster = ev.layer;
      if (!cluster || typeof cluster.spiderfy !== 'function') return;
      if (ev.originalEvent) {
        const key = ev.originalEvent.key;
        if (ev.originalEvent.type === 'keydown' && key !== 'Enter' && key !== ' ') return;
        L.DomEvent.stopPropagation(ev.originalEvent);
      }
      const bounds = cluster.getBounds();
      const meters = bounds.getNorthEast().distanceTo(bounds.getSouthWest());
      if (meters < 55 || map.getZoom() >= map.getMaxZoom()) cluster.spiderfy();
      else cluster.zoomToBounds({ padding: [36, 36] });
    };
    group.on('clusterclick', activate);
    group.on('clusterkeypress', activate);
  }

  function clusterOptions(pane) {
    return {
      chunkedLoading: true,
      chunkInterval: 40,
      chunkDelay: 12,
      spiderfyOnMaxZoom: false,
      spiderfyOnEveryZoom: false,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: false,
      removeOutsideVisibleBounds: true,
      animate: !reduceMotion(),
      animateAddingMarkers: false,
      clusterPane: pane,
      maxClusterRadius: (z) => (z >= 15 ? 1 : z >= 12 ? 32 : z >= 9 ? 48 : 64),
    };
  }

  function statesInView() {
    if (!map || !map._loaded || !catalog) return [];
    if (stateFilter) return [stateFilter];
    if (map.getZoom() < 6) return [];
    const b = map.getBounds();
    const out = [];
    for (const st of STATES) {
      const box = catalog.states[st] && catalog.states[st].bbox;
      if (!box) continue;
      if (b.intersects(L.latLngBounds([box[1], box[0]], [box[3], box[2]]))) out.push(st);
    }
    return out;
  }

  function updatePinStatus() {
    const status = $('#map-status');
    if (!status || !catalog) return;
    const cov = catalog.coverage || {};
    const base = `Map ready · ${cov.lgasWithBoundary || 0} areas with boundaries`;
    const visible = statesInView();
    const loading = visible.some((st) => pinLoading[st]);
    let exact = 0;
    let listOnly = 0;
    for (const st of visible) {
      const p = pinCache[st];
      if (!p) continue;
      exact += p.exact;
      listOnly += p.listOnly || 0;
    }
    if (!visible.length) {
      status.textContent = `${base}. Zoom in or choose a state to load community resource pins.`;
      return;
    }
    const where = stateFilter || visible.filter((st) => pinCache[st]).join(', ');
    const line = `${exact} resource pins at mapped locations` + (listOnly ? `, ${listOnly} listed without a pin` : '');
    status.textContent = loading
      ? `${base}. Loading pins… ${line} so far${where ? ' for ' + where : ''}.`
      : `${base}. ${line}${where ? ' for ' + where : ''}.`;
  }

  function showPins() {
    if (!pinLayer) return pinShowChain;
    const states = statesInView().filter((st) => pinCache[st]);
    const cats = PIN_CATS.filter((c) => layerOn(c)).sort().join('\n');
    const key = states.join(',') + '|' + cats;
    if (key === pinViewKey) return pinShowChain;
    pinViewKey = key;
    const layers = [];
    for (const st of states) {
      for (const m of pinCache[st].markers) if (layerOn(m.options.cat)) layers.push(m);
    }
    const t0 = performance.now();
    pinShowChain = pinShowChain.then(() => new Promise((resolve) => {
      if (!pinLayer) { resolve(); return; }
      pinLayer.clearLayers();
      if (!layers.length) {
        updatePinStatus();
        ensureLegend();
        resolve();
        return;
      }
      pinLayer.options.chunkProgress = (done, total) => {
        if (done < total) return;
        lastPinAddMs = Math.round(performance.now() - t0);
        setTimeout(() => {
          updatePinStatus();
          ensureLegend();
          const el = $('#au-map');
          if (el) el.dataset.pins = '1';
          resolve();
        }, 0);
      };
      pinLayer.addLayers(layers);
    })).catch((err) => { console.error(err); });
    return pinShowChain;
  }

  function ensurePins(st) {
    if (pinCache[st]) return Promise.resolve(pinCache[st]);
    if (pinLoading[st]) return pinLoading[st];
    pinLoading[st] = loadPins(st).then((pack) => {
      pinCache[st] = pack;
      return pack;
    }).finally(() => { delete pinLoading[st]; });
    return pinLoading[st];
  }

  let pinPump = null;
  function schedulePins() {
    if (!map || !pinLayer || !catalog) return;
    const want = statesInView().filter((st) => !pinCache[st]);
    showPins();
    if (!want.length) { updatePinStatus(); return; }
    if (pinPump) return;
    pinPump = (async () => {
      try {
        while (map && pinLayer) {
          const next = statesInView().find((st) => !pinCache[st] && !pinLoading[st]);
          if (!next) break;
          updatePinStatus();
          const status = $('#map-status');
          if (status) status.textContent = `Loading community resource pins for ${next}…`;
          await ensurePins(next);
          pinViewKey = '';
          await showPins();
        }
      } catch (err) {
        console.error(err);
      } finally {
        pinPump = null;
        updatePinStatus();
        ensureLegend();
        const still = map && statesInView().some((st) => !pinCache[st]);
        if (still) schedulePins();
      }
    })();
  }

  function highlightTown(st, lga, town) {
    if (!highlightLayer) return;
    highlightLayer.clearLayers();
    const t = town ? findTown(st, lga, town) : null;
    if (!t) return;
    L.circleMarker([t.a, t.g], {
      radius: 9,
      color: cssColor('--accent', '#33e1c9'),
      weight: 3,
      fillColor: cssColor('--accent', '#33e1c9'),
      fillOpacity: 0.45,
    }).addTo(highlightLayer);
  }

  function fitAustralia() {
    if (!map) return;
    map.fitBounds([[-44.2, 112.4], [-10.2, 154.2]], { animate: !reduceMotion(), padding: [12, 12] });
  }

  function fitState(st) {
    const b = catalog && catalog.states[st] && catalog.states[st].bbox;
    if (!map || !b) return;
    map.fitBounds([[b[1], b[0]], [b[3], b[2]]], { animate: !reduceMotion(), padding: [18, 18] });
  }

  function focusSelection(opts) {
    if (!map || !selected) return;
    const layer = lgaLayer[selected.st + '|' + selected.lga];
    const town = selected.town ? findTown(selected.st, selected.lga, selected.town) : null;
    const animate = !reduceMotion();
    if (opts && opts.zoomTo) {
      if (town) {
        if (animate) map.flyTo([town.a, town.g], 14, { duration: 0.6 });
        else map.setView([town.a, town.g], 14, { animate: false });
      } else if (layer) {
        if (animate) map.flyToBounds(layer.getBounds(), { padding: [32, 32], duration: 0.6 });
        else map.fitBounds(layer.getBounds(), { padding: [32, 32], animate: false });
      } else fitState(selected.st);
    } else if (town) {
      map.setView([town.a, town.g], Math.max(map.getZoom(), 12), { animate });
    } else if (layer) {
      map.fitBounds(layer.getBounds(), { animate, padding: [28, 28], maxZoom: 12 });
    } else fitState(selected.st);
    highlightTown(selected.st, selected.lga, selected.town);
    restyle();
  }

  function writeHash(on) {
    const search = location.search || '';
    let hash = '#places';
    if (on !== false && selected) {
      hash += '/' + selected.st + '/' + encodeURIComponent(selected.lga);
      if (selected.town) hash += '/' + encodeURIComponent(selected.town);
      else if (selected.district) hash += '/district/' + encodeURIComponent(selected.district);
    }
    history.replaceState(null, '', location.pathname + search + hash);
  }

  function selectPlace(st, lga, town, district, opts) {
    if (!st || !lga) return;
    selected = { st, lga, town: town || null, district: district || null };
    stateFilter = st;
    paintChips();
    renderGroups();
    const q = $('#place-q');
    if (q && !q.value) renderGroups();
    drawTowns();
    drawEventMarkers();
    renderPanel(selected, { focus: true });
    if (opts && opts.zoomTo) {
      const token = selected;
      setTimeout(() => {
        if (!map || selected !== token) return;
        map.invalidateSize({ pan: false, animate: false });
        focusSelection(opts);
      }, 70);
    } else {
      focusSelection();
    }
    writeHash(true);
    const stage = $('#places');
    if (stage && matchMedia('(max-width: 800px)').matches) stage.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  function setStateFilter(st) {
    stateFilter = st || '';
    if (selected && stateFilter && selected.st !== stateFilter) closePanel();
    paintChips();
    const q = $('#place-q');
    if (q && q.value.trim()) searchPlaces(q.value);
    else renderGroups();
    if (!map) return;
    if (stateFilter) fitState(stateFilter);
    else fitAustralia();
    drawTowns();
    drawEventMarkers();
    restyle();
  }

  function paintChips() {
    for (const btn of document.querySelectorAll('#place-states [data-state]')) {
      const on = (btn.dataset.state || '') === stateFilter;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function onEachFeature(feature, layer) {
    const name = feature.properties.n;
    const st = feature.properties.st;
    lgaLayer[st + '|' + name] = layer;
    layer.bindTooltip(name, { sticky: true });
    layer.on('click', (ev) => {
      const target = ev.originalEvent && ev.originalEvent.target;
      if (target && target.closest && target.closest('.map-label')) return;
      L.DomEvent.stopPropagation(ev);
      selectPlace(st, name, null);
    });
    layer.on('add', () => {
      const path = layer.getElement && layer.getElement();
      if (!path || path.dataset.keybound) return;
      path.dataset.keybound = '1';
      path.setAttribute('tabindex', '0');
      path.setAttribute('role', 'button');
      path.setAttribute('aria-label', `${name}, ${STATE_NAMES[st] || st}. Show resources`);
      path.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          selectPlace(st, name, null);
        }
      });
    });
  }

  async function loadGeo(st) {
    if (geoByState[st] || !map) return;
    const fc = await loadJSON(`data/geo/${st}.geojson`);
    casingByState[st] = L.geoJSON(fc, { pane: 'casing', interactive: false, style: casingStyle }).addTo(map);
    geoByState[st] = L.geoJSON(fc, { style: styleOf, onEachFeature }).addTo(map);
    const status = $('#map-status');
    if (status) {
      const n = Object.keys(geoByState).length;
      status.textContent = n >= STATES.length
        ? `Map ready · ${catalog.coverage.lgasWithBoundary} areas with boundaries · ${catalog.coverage.councilsWithPhone || 0} council phones · ${catalog.coverage.councilsWithWebsite || 0} council websites.`
        : `Loading outlines… ${n} of ${STATES.length} states.`;
    }
  }

  function legendOpenPref() {
    try {
      const v = localStorage.getItem(LEGEND_STORE);
      if (v === 'open') return true;
      if (v === 'closed') return false;
    } catch { /* ignore */ }
    return !matchMedia('(max-width: 800px)').matches;
  }

  function hookMap() {
    let timer = 0;
    const redraw = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { drawTowns(); drawLabels(); drawEventMarkers(); schedulePins(); showAmenities(); }, 60);
    };
    map.on('moveend', redraw);
    map.on('zoomend', redraw);
    const Home = L.Control.extend({
      options: { position: 'topleft' },
      onAdd() {
        const wrap = L.DomUtil.create('div', 'leaflet-bar map-home-wrap');
        const btn = L.DomUtil.create('button', 'map-home', wrap);
        btn.type = 'button';
        btn.textContent = 'AU';
        btn.setAttribute('aria-label', 'Show all of Australia');
        L.DomEvent.disableClickPropagation(wrap);
        L.DomEvent.on(btn, 'click', (e) => {
          L.DomEvent.stop(e);
          setStateFilter('');
        });
        return wrap;
      },
    });
    map.addControl(new Home());
    const LegendCtl = L.Control.extend({
      options: { position: 'topright' },
      onAdd() {
        const wrap = L.DomUtil.create('div', 'map-legend-wrap');
        wrap.innerHTML = '<button type="button" class="map-legend-toggle" id="legend-toggle" aria-expanded="false" aria-controls="map-legend">Legend</button><div id="map-legend" class="map-legend" role="region" aria-label="Map legend and layer filters" tabindex="-1" hidden></div>';
        L.DomEvent.disableClickPropagation(wrap);
        L.DomEvent.disableScrollPropagation(wrap);
        const btn = wrap.querySelector('#legend-toggle');
        L.DomEvent.on(btn, 'click', (e) => {
          L.DomEvent.stop(e);
          const panel = wrap.querySelector('#map-legend');
          setLegendOpen(panel.hidden, false);
        });
        wireLegend(wrap.querySelector('#map-legend'));
        return wrap;
      },
    });
    map.addControl(new LegendCtl());
    setLegendOpen(legendOpenPref(), false);
    const zin = document.querySelector('.leaflet-control-zoom-in');
    const zout = document.querySelector('.leaflet-control-zoom-out');
    if (zin) zin.setAttribute('aria-label', 'Zoom in');
    if (zout) zout.setAttribute('aria-label', 'Zoom out');
  }

  async function initMap() {
    const el = $('#au-map');
    if (!el || map) return;
    await loadScript('vendor/leaflet/leaflet.js?v=1.9.4');
    if (typeof L === 'undefined') throw new Error('Leaflet missing');
    try {
      await loadScript('vendor/leaflet.markercluster/leaflet.markercluster.js?v=1.5.3');
    } catch (err) {
      console.error(err);
    }
    map = L.map(el, {
      zoomControl: true,
      minZoom: 4,
      maxZoom: 18,
      maxBounds: [[-50, 100], [0, 170]],
      maxBoundsViscosity: 0.65,
      attributionControl: true,
    });
    // OSM standard tiles. CARTO Positron/Voyager now require an API key
    // (unauthenticated raster tiles are a watermark, since 25 Sep 2026).
    // detectRetina asks for the next zoom and draws it sharper; maxNativeZoom
    // stops Leaflet scaling a tile up past the last real OSM zoom.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      maxNativeZoom: 19,
      detectRetina: true,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(map);
    map.attributionControl.addAttribution('Shire outlines: ABS ASGS 2025, CC BY 4.0');
    map.attributionControl.addAttribution('Towns, places and amenities: OpenStreetMap contributors, ODbL');
    map.createPane('casing');
    map.getPane('casing').style.zIndex = 350;
    map.createPane('amenities');
    map.getPane('amenities').style.zIndex = 455;
    map.createPane('towns');
    map.getPane('towns').style.zIndex = 450;
    map.createPane('resources');
    map.getPane('resources').style.zIndex = 470;
    map.createPane('events');
    map.getPane('events').style.zIndex = 620;
    map.createPane('labels');
    map.getPane('labels').style.zIndex = 650;
    map.getPane('labels').style.pointerEvents = 'none';
    const townRenderer = L.svg({ pane: 'towns' });
    townLayer = L.layerGroup().addTo(map);
    townLayer.options.renderer = townRenderer;
    const eventRenderer = L.svg({ pane: 'events' });
    eventLayer = L.layerGroup().addTo(map);
    eventLayer.options.renderer = eventRenderer;
    highlightLayer = L.layerGroup().addTo(map);
    labelLayer = L.layerGroup().addTo(map);
    if (typeof L.markerClusterGroup === 'function') {
      pinLayer = L.markerClusterGroup(clusterOptions('resources')).addTo(map);
      bindClusterActivate(pinLayer);
      amenityLayer = L.markerClusterGroup({
        ...clusterOptions('amenities'),
        iconCreateFunction(cluster) {
          const n = cluster.getChildCount();
          const size = n < 10 ? 'small' : n < 100 ? 'medium' : 'large';
          return L.divIcon({
            html: '<div><span>' + n + '</span></div>',
            className: 'marker-cluster marker-cluster-' + size + ' amenity-cluster',
            iconSize: [30, 30],
          });
        },
      }).addTo(map);
      bindClusterActivate(amenityLayer);
    } else {
      const status = $('#map-status');
      if (status) status.textContent = 'Resource pins did not load. Shires, towns and the place list still work.';
    }
    hookMap();
    fitAustralia();
    await Promise.all(STATES.map((st) => loadGeo(st).catch((err) => {
      console.error(err);
      const status = $('#map-status');
      if (status) status.textContent = `Some outlines did not load (${st}). The place list below still works.`;
    })));
    drawTowns();
    drawLabels();
    drawEventMarkers();
    el.dataset.ready = '1';
    if (selected) focusSelection();
    schedulePins();
    showAmenities();
    window.communityPlaces = {
      map,
      select: selectPlace,
      pinStats,
      pins: pinCache,
      whenPins: () => pinShowChain,
      get selected() { return selected; },
    };
  }

  function readHash() {
    const m = (location.hash || '').match(/^#places(?:\/([A-Z]{2,3})(?:\/([^/]+))?(?:\/(?:district\/)?([^/]+))?)?/);
    if (!m) return;
    const st = m[1];
    if (!st || !STATE_NAMES[st]) return;
    const lga = m[2] ? decodeURIComponent(m[2]) : '';
    const extra = m[3] ? decodeURIComponent(m[3]) : '';
    if (!lga) { setStateFilter(st); return; }
    const district = /\/district\//.test(location.hash) ? extra : null;
    const town = district ? null : (extra || null);
    selectPlace(st, lga, town, district);
  }

  function boot() {
    const root = $('#places');
    if (!root) return;
    const form = $('#place-form');
    form.addEventListener('submit', (e) => e.preventDefault());
    $('#place-states').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-state]');
      if (!btn) return;
      setStateFilter(btn.dataset.state || '');
    });
    const input = $('#place-q');
    let searchTimer = 0;
    input.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => searchPlaces(input.value), 120);
    });
    input.addEventListener('keydown', (e) => {
      const buttons = [...document.querySelectorAll('#place-results [data-st]')];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!buttons.length) return;
        e.preventDefault();
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        suggestActive = (suggestActive + dir + buttons.length) % buttons.length;
        buttons.forEach((b, i) => b.setAttribute('aria-selected', i === suggestActive ? 'true' : 'false'));
        buttons[suggestActive].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const btn = buttons[suggestActive] || buttons[0];
        if (btn) btn.click();
      } else if (e.key === 'Escape') {
        input.value = '';
        suggestActive = -1;
        renderGroups();
      }
    });
    $('#place-clear').addEventListener('click', () => {
      input.value = '';
      suggestActive = -1;
      renderGroups();
      input.focus();
    });
    $('#place-fallback').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-st]');
      if (!btn) return;
      const lga = btn.dataset.lga;
      if (!lga) return;
      selectPlace(btn.dataset.st, lga, btn.dataset.town || null, btn.dataset.district || null, { zoomTo: true });
    });
    $('#place-panel').addEventListener('click', (e) => {
      if (e.target.closest('#place-close')) { closePanel(); return; }
      if (e.target.closest('#place-more')) {
        contactLimit += 24;
        renderPanel(selected, { keepLimit: true, focus: false });
        return;
      }
      if (e.target.closest('#place-shire') && selected) {
        selectPlace(selected.st, selected.lga, null);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const legend = document.getElementById('map-legend');
      if (legend && !legend.hidden && legend.contains(document.activeElement)) {
        setLegendOpen(false, true);
        return;
      }
      if (selected && !$('#place-panel').hidden) closePanel();
    });
    document.addEventListener('community-data', (e) => ingestEvents(e.detail));

    const status = $('#map-status');
    status.textContent = 'Loading place index…';
    Promise.all([
      loadJSON('data/catalog.json'),
      loadJSON('data/towns.json'),
      loadJSON('data/state-links.json'),
      loadJSON('../cyber/data/councils.json'),
      loadJSON('../cyber/data/directories.json'),
      loadJSON('data/council-phones.json'),
      loadJSON('data/council-websites.json'),
      loadJSON('data/act-contacts.json'),
      loadJSON('data/resource-geo.json').catch(() => ({ osm: {}, places: {} })),
      loadJSON('data/amenities/index.json').catch(() => ({ layers: [], tiles: [] })),
    ]).then(([cat, townFile, links, councilFile, dirFile, phoneFile, webFile, actFile, geoFile, amenityFile]) => {
      catalog = cat;
      towns = (townFile && townFile.towns) || [];
      indexTowns();
      stateLinks = links || stateLinks;
      councils = mergeCouncilExtras((councilFile && councilFile.councils) || {}, phoneFile, webFile);
      directories = (dirFile && dirFile.directories) || {};
      actContacts = actFile || null;
      if (actFile) servicesCache.ACT = actFile;
      resourceGeo = geoFile || { osm: {}, places: {} };
      amenityIndex = amenityFile || { layers: [], tiles: [] };
      amenityTileSet = new Set(amenityIndex.tiles || []);
      const cov = catalog.coverage || {};
      const line = $('#place-coverage');
      if (line) {
        line.textContent = `${cov.lgasWithBoundary || 0} areas with boundaries · ${cov.towns || 0} towns and suburbs · ${cov.councilsWithWebsite || 0} council websites · ${cov.councilsWithPhone || 0} council phones · ${cov.councilsWithCheckedList || 0} hand-checked lists · ${cov.lgasWithAnyLocalContact || 0} areas with a local contact or directory link.`;
      }
      buildPlaceIndex();
      renderGroups();
      paintChips();
      if (window.__COMMUNITY_DATA) ingestEvents(window.__COMMUNITY_DATA);
      else setTimeout(() => {
        if (!eventsReady) {
          loadJSON('events.json').then(ingestEvents).catch((err) => console.error(err));
        }
      }, 600);
      status.textContent = 'Loading the map…';
      return initMap();
    }).then(() => {
      readHash();
    }).catch((err) => {
      console.error(err);
      status.textContent = 'The map could not be loaded. The place list may also be unavailable. The incident list is separate and still on this page.';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
