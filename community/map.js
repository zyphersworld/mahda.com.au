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
    return `<li class="contact"><span class="lp-name">${name}</span><span class="tag">${esc(e.cat || 'Contact')}</span>${where ? `<small>${esc(where)}</small>` : ''}${bits.length ? `<span class="lp-bits">${bits.join(' · ')}</span>` : ''}</li>`;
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
      rows.push({
        n: p.n, cat: p.t || 'Place', town: p.town || '', what: p.addr || '',
        ph: p.ph || '', em: p.em || '', u: safeUrl(p.web), src: osmUrl(p.osm),
        fb: p.fb, ig: p.ig, kind: 'osm',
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
      alt_ph: (alt && alt.ph) || '', alt_src: safeUrl(alt && alt.src), kind: 'checked',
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
      color: on ? cssColor('--accent', '#33e1c9') : cssColor('--accent2', '#5aa9ff'),
      weight: on ? 2.6 : 1,
      fillColor: on ? cssColor('--accent', '#33e1c9') : cssColor('--accent2', '#5aa9ff'),
      fillOpacity: dim ? 0.05 : on ? 0.38 : 0.16,
    };
  }

  function restyle() {
    for (const st of Object.keys(geoByState)) {
      geoByState[st].setStyle(styleOf);
    }
    paintListPressed();
  }

  function drawTowns() {
    if (!map || !townLayer) return;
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
        color: cssColor('--text', '#e6eef5'),
        weight: 1,
        fillColor: cssColor('--warn', '#ffc04d'),
        fillOpacity: 0.9,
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

  function focusSelection() {
    if (!map || !selected) return;
    const layer = lgaLayer[selected.st + '|' + selected.lga];
    const town = selected.town ? findTown(selected.st, selected.lga, selected.town) : null;
    if (town) {
      map.setView([town.a, town.g], Math.max(map.getZoom(), 12), { animate: !reduceMotion() });
    } else if (layer) {
      map.fitBounds(layer.getBounds(), { animate: !reduceMotion(), padding: [28, 28], maxZoom: 12 });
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

  function selectPlace(st, lga, town, district) {
    if (!st || !lga) return;
    selected = { st, lga, town: town || null, district: district || null };
    stateFilter = st;
    paintChips();
    renderGroups();
    const q = $('#place-q');
    if (q && !q.value) renderGroups();
    focusSelection();
    drawTowns();
    drawEventMarkers();
    renderPanel(selected, { focus: true });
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
    geoByState[st] = L.geoJSON(fc, { style: styleOf, onEachFeature }).addTo(map);
    const status = $('#map-status');
    if (status) {
      const n = Object.keys(geoByState).length;
      status.textContent = n >= STATES.length
        ? `Map ready · ${catalog.coverage.lgasWithBoundary} areas with boundaries · ${catalog.coverage.councilsWithPhone || 0} council phones · ${catalog.coverage.councilsWithWebsite || 0} council websites.`
        : `Loading outlines… ${n} of ${STATES.length} states.`;
    }
  }

  function hookMap() {
    let timer = 0;
    const redraw = () => { clearTimeout(timer); timer = setTimeout(() => { drawTowns(); drawEventMarkers(); }, 60); };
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
    map = L.map(el, {
      zoomControl: true,
      minZoom: 4,
      maxZoom: 18,
      maxBounds: [[-50, 100], [0, 170]],
      maxBoundsViscosity: 0.65,
      attributionControl: true,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(map);
    map.attributionControl.addAttribution('Shire outlines: ABS ASGS 2025, CC BY 4.0');
    map.attributionControl.addAttribution('Towns: OpenStreetMap contributors');
    map.createPane('towns');
    map.getPane('towns').style.zIndex = 450;
    map.createPane('events');
    map.getPane('events').style.zIndex = 460;
    const townRenderer = L.svg({ pane: 'towns' });
    townLayer = L.layerGroup().addTo(map);
    townLayer.options.renderer = townRenderer;
    const eventRenderer = L.svg({ pane: 'events' });
    eventLayer = L.layerGroup().addTo(map);
    eventLayer.options.renderer = eventRenderer;
    highlightLayer = L.layerGroup().addTo(map);
    hookMap();
    fitAustralia();
    await Promise.all(STATES.map((st) => loadGeo(st).catch((err) => {
      console.error(err);
      const status = $('#map-status');
      if (status) status.textContent = `Some outlines did not load (${st}). The place list below still works.`;
    })));
    drawTowns();
    drawEventMarkers();
    el.dataset.ready = '1';
    if (selected) focusSelection();
    window.communityPlaces = { map, select: selectPlace, get selected() { return selected; } };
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
      selectPlace(btn.dataset.st, lga, btn.dataset.town || null, btn.dataset.district || null);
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
      if (e.key === 'Escape' && selected && !$('#place-panel').hidden) closePanel();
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
    ]).then(([cat, townFile, links, councilFile, dirFile, phoneFile, webFile, actFile]) => {
      catalog = cat;
      towns = (townFile && townFile.towns) || [];
      stateLinks = links || stateLinks;
      councils = mergeCouncilExtras((councilFile && councilFile.councils) || {}, phoneFile, webFile);
      directories = (dirFile && dirFile.directories) || {};
      actContacts = actFile || null;
      if (actFile) servicesCache.ACT = actFile;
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
