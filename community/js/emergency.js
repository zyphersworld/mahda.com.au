// Live emergency banner, panel, polling and ABC radio for the Community Map.
// Feed strings are written with textContent. Links are https: or tel: only.

import {
  FEED_PRIMARY, FEED_FALLBACK, POLL_MS, STALE_MS, HOTLINES, REGIONS,
  DEFAULT_REGION_ID, DEFAULT_SCOPE, HLS_JS_SRC, VICEMERGENCY_HOME,
  VICEMERGENCY_FEED_NOTICE, regionById, fireDistrictForLga, regionForLga,
} from './emergency-config.js?v=7213e407b7';
import {
  parseFeed, filterScope, melbourneStamp, formatFeedTime,
} from './emergency-feed.js?v=93fe9ea553';
import { STATE_SOURCES, loadNearby, sourcesNear } from '../emergency/states.js?v=2';
import { warningProblem, emptyWarningCopy } from '../emergency/feed-status.js?v=1';

const $ = (s, root = document) => root.querySelector(s);

export function safeHttps(u) {
  const s = String(u || '').trim();
  if (!s || /[\s"'<>]/.test(s)) return '';
  try {
    const url = new URL(s, VICEMERGENCY_HOME);
    return url.protocol === 'https:' ? url.href : '';
  } catch { return ''; }
}

export function telHrefSafe(p) {
  const digits = String(p || '').replace(/[^\d+]/g, '');
  return digits ? `tel:${digits}` : '';
}

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  if (text != null) node.textContent = text;
  return node;
}

function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

function httpsLink(href, label, extraClass) {
  const url = safeHttps(href);
  if (!url) return el('span', { class: extraClass || '' }, label);
  const a = el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', class: extraClass || '' });
  a.textContent = label;
  const vh = el('span', { class: 'vh' }, ' (opens in a new tab)');
  a.appendChild(vh);
  return a;
}

function telLink(tel, label, className) {
  const href = telHrefSafe(tel);
  const a = el('a', { class: className || 'em-hotline', href: href || undefined });
  a.textContent = label;
  return a;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if ([...document.scripts].some((s) => s.src === src)) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(src));
    document.head.appendChild(s);
  });
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store', credentials: 'omit' });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

export async function fetchEmergencyFeed() {
  const urls = [FEED_PRIMARY, `${FEED_PRIMARY}?_=${Date.now()}`, FEED_FALLBACK];
  let lastErr = null;
  for (const url of urls) {
    try {
      const geojson = await fetchJson(url);
      if (!geojson || !Array.isArray(geojson.features)) throw new Error('unexpected feed');
      return { geojson, source: url.startsWith(FEED_FALLBACK) ? FEED_FALLBACK : FEED_PRIMARY };
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error('feed');
}

function severityClass(item) {
  if (!item) return 'incident';
  if (item.level === 'Emergency Warning') return 'emergency';
  if (item.level === 'Watch and Act') return 'watch';
  if (item.level === 'Advice' || item.level === 'Community Update') return 'advice';
  return 'incident';
}

function fireBadgeText(fire) {
  const lead = fire && fire.lead;
  if (!lead) return '';
  const bits = [];
  if (lead.fdr) bits.push(lead.fdr);
  if (lead.ban) bits.push('Total Fire Ban');
  if (!bits.length) return '';
  return `${bits.join(' · ')} — ${lead.district}`;
}

export function mountEmergency(opts = {}) {
  const banner = $('#em-banner');
  const panel = $('#em-panel');
  if (!banner || !panel) return { refresh() {}, setMap() {}, destroy() {} };

  const state = {
    scope: DEFAULT_SCOPE,
    regionId: DEFAULT_REGION_ID,
    parsed: null,
    filtered: null,
    fetchedAt: 0,
    source: '',
    error: '',
    loading: true,
    panelOpen: false,
    layerOn: true,
    selectedId: '',
    timer: 0,
    hls: null,
    playing: false,
    enabled: opts.enabled !== false,
    others: [],
    othersKey: '',
  };

  const say = (text) => { if (opts.say) opts.say(text); };
  const mapApi = () => (typeof opts.mapApi === 'function' ? opts.mapApi() : opts.mapApi);

  function currentRegion() {
    if (state.scope === 'vic') return regionById('vic');
    if (state.scope === 'map') {
      const sel = opts.getSelected && opts.getSelected();
      const fromLga = sel && sel.lga ? regionForLga(sel.lga) : null;
      return fromLga || regionById(state.regionId);
    }
    return regionById(state.regionId);
  }

  function currentScope() {
    const region = currentRegion();
    if (state.scope === 'vic') {
      return { kind: 'vic', districts: Object.keys((state.parsed && state.parsed.conditions.fdr) || {}) };
    }
    if (state.scope === 'map') {
      const sel = opts.getSelected && opts.getSelected() || null;
      // No Victorian shire chosen yet: watch the default region rather than
      // whatever the zoomed-out map happens to show.
      const covered = sel && sel.lga && (sel.st === 'VIC' || STATE_SOURCES.some((x) => x.state === sel.st));
      if (!covered) {
        return { kind: 'region', region, districts: region.fireDistrict ? [region.fireDistrict] : [] };
      }
      const api = mapApi();
      const view = api && api.view ? api.view() : null;
      const bounds = view && view.bounds;
      const bbox = bounds
        ? [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]
        : (region && region.bbox);
      const lga = sel ? sel.lga : '';
      const vicLga = sel && sel.st === 'VIC' ? sel.lga : '';
      return {
        kind: 'map',
        bbox,
        lga,
        town: sel && sel.town || '',
        district: sel && sel.district || '',
        st: sel ? sel.st : 'VIC',
        fireDistrict: vicLga ? fireDistrictForLga(vicLga) : '',
        region,
        districts: vicLga ? [fireDistrictForLga(vicLga)].filter(Boolean) : [],
      };
    }
    return { kind: 'region', region, districts: region.fireDistrict ? [region.fireDistrict] : [] };
  }

  function applyFilter() {
    if (!state.parsed) { state.filtered = null; return; }
    state.filtered = filterScope(state.parsed, currentScope());
  }

  function feedProblem() {
    return warningProblem({ failed: !!state.error, checkedAt: state.fetchedAt,
      sourceTime: state.parsed?.lastUpdated, maxCheckAge: STALE_MS,
      partial: !!state.otherFeedFailed || state.others.some(f => !f.ok) });
  }
  function stale() { return !!feedProblem(); }

  function paintBanner() {
    const fireEl = $('#em-fire', banner);
    const countEl = $('#em-count', banner);
    const timeEl = $('#em-time', banner);
    const statusEl = $('#em-status', banner);
    const openBtn = $('#em-open', banner);
    const filtered = state.filtered;
    // Show the banner only when the area chosen on the map has a warning or an
    // active incident, or when the feed can't be trusted (failed or stale), so
    // silence never stands in for an all-clear. The small monitor link on the
    // map stays visible either way.
    // Emergencies now live at the top of the Info panel; the old tab stays hidden.
    paintInfo();
    banner.hidden = true;
    if (opts.onPad) opts.onPad();
    if (banner.hidden) return;
    const active = !!(filtered && (filtered.warningCount || filtered.incidentCount));
    const failing = !!(state.error || (state.fetchedAt && stale()));
    const show = active || failing;
    banner.hidden = !show;
    // The tab replaces the monitor button while it shows, so the corner stays tidy.
    const link = document.querySelector('.emerg-link');
    if (link) { link.hidden = show; link.classList.toggle('is-quiet', !!state.parsed); }
    if (!show) {
      if (openBtn) openBtn.setAttribute('aria-expanded', state.panelOpen ? 'true' : 'false');
      if (opts.onPad) opts.onPad();
      return;
    }

    const alert = !!(filtered && filtered.alert);
    banner.classList.toggle('is-alert', alert);
    banner.classList.toggle('is-clear', !alert && !state.error);
    banner.classList.toggle('is-stale', !!(state.error || (state.fetchedAt && stale())));
    banner.dataset.level = filtered && filtered.leadWarning ? severityClass(filtered.leadWarning) : (filtered && filtered.incidentCount ? 'incident' : 'clear');

    const scope = currentScope();
    const place = scope.kind === 'map' && scope.lga ? scope.lga : (scope.region && scope.region.name) || 'this area';
    const warnN = filtered ? filtered.warningCount : 0;
    const incN = filtered ? filtered.incidentCount : 0;
    const bits = [];
    if (warnN) bits.push(`${warnN} warning${warnN === 1 ? '' : 's'}`);
    if (incN) bits.push(`${incN} incident${incN === 1 ? '' : 's'}`);
    if (!state.parsed && state.error) {
      countEl.textContent = 'Live alerts unavailable';
      statusEl.textContent = '';
    } else {
      countEl.textContent = bits.length ? `${bits.join(' · ')} near ${place}` : 'Live alerts';
      if (state.error) statusEl.textContent = 'Last refresh failed';
      else if (stale()) statusEl.textContent = 'Feed may be out of date';
      else statusEl.textContent = '';
    }
    fireEl.textContent = fireBadgeText(filtered && filtered.fire) || '';
    const checked = state.fetchedAt ? melbourneStamp(new Date(state.fetchedAt)) : '';
    timeEl.textContent = checked ? `Checked ${checked}` : '';
    if (openBtn) openBtn.setAttribute('aria-label', `${countEl.textContent}. ${statusEl.textContent ? statusEl.textContent + '. ' : ''}Open live alerts`);
    if (openBtn) openBtn.setAttribute('aria-expanded', state.panelOpen ? 'true' : 'false');
    if (opts.onPad) opts.onPad();
  }

  // One tidy line per item in the Info panel: level, title, place and time, then Map and source.
  function infoRow(item) {
    const sev = severityClass(item);
    const li = el('li', { class: `em-row em-${sev}`, 'data-em-id': item.id });
    if (state.selectedId === item.id) li.classList.add('is-selected');
    const main = el('div', { class: 'em-row-main' });
    main.appendChild(el('span', { class: 'em-row-level' }, item.kind === 'warning' ? (item.level || 'Warning') : (item.status || 'Incident')));
    main.appendChild(el('strong', { class: 'em-row-title' }, item.kind === 'warning' ? (item.category2 || item.title) : item.title));
    const meta = [item.kind === 'warning' ? item.location : '', item.updated ? formatFeedTime(item.updated) : ''].filter(Boolean).join(' · ');
    if (meta) main.appendChild(el('span', { class: 'em-row-meta' }, meta));
    const acts = el('div', { class: 'em-row-acts' });
    if (item.center) acts.appendChild(el('button', { type: 'button', class: 'em-row-btn', 'data-em-zoom': item.id, 'aria-label': `Show ${item.title} on the map` }, 'Map'));
    acts.appendChild(httpsLink(item.url, (item.raw && item.raw.via) || 'VicEmergency', 'em-row-src'));
    li.append(main, acts);
    return li;
  }

  // The Emergencies section at the top of the Info panel, and the red number on the Info button.
  function paintInfo() {
    const box = $('#em-info');
    if (!box) return;
    for (const id of ['#em-discovery', '#em-map-discovery']) { const sw = $(id); if (sw) sw.checked = state.enabled; }
    const summary = $('#em-info-summary');
    const fireBox = $('#em-info-fire');
    const list = $('#em-info-list');
    const stamp = $('#em-info-time');
    clear(fireBox); clear(list); stamp.textContent = '';
    const f = state.filtered;
    const warnN = state.enabled && f ? f.warningCount : 0;
    const badge = $('#em-info-badge');
    if (badge) {
      badge.hidden = !warnN;
      badge.textContent = warnN ? String(warnN) : '';
      badge.dataset.level = f && f.leadWarning ? severityClass(f.leadWarning) : '';
    }
    if (opts.onBadge) opts.onBadge(warnN);
    box.classList.toggle('is-on', state.enabled);
    if (!state.enabled) { summary.textContent = 'Off. Turn on to see official warnings and incidents on the map and here.'; return; }
    if (state.loading && !state.parsed) { summary.textContent = 'Checking official feeds…'; return; }
    if (state.error && !state.parsed) {
      summary.textContent = "The live feeds could not be loaded. Check VicEmergency or your state's emergency service, and call 000 in a life-threatening emergency.";
      return;
    }
    const scope = currentScope();
    const place = scope.kind === 'map' && scope.lga ? scope.lga : (scope.region && scope.region.name) || 'this area';
    const incN = f ? f.incidentCount : 0;
    const bits = [];
    if (warnN) bits.push(`${warnN} warning${warnN === 1 ? '' : 's'}`);
    if (incN) bits.push(`${incN} active incident${incN === 1 ? '' : 's'}`);
    const top = f && f.leadWarning ? ` · highest: ${f.leadWarning.level || 'Warning'}` : '';
    const problem = feedProblem();
    summary.textContent = problem
      ? `${problem} Check official sources.${bits.length ? ` Previous or partial feed showed ${bits.join(' and ')} near ${place}${top}.` : ' Current warnings and incidents cannot be confirmed.'}`
      : bits.length ? `${bits.join(' and ')} near ${place}${top}` : emptyWarningCopy('', place);
    summary.dataset.level = f && f.leadWarning ? severityClass(f.leadWarning) : (problem || incN ? 'incident' : 'clear');
    for (const row of (f && f.fire && f.fire.rows) || []) {
      if (!row.severe && !row.ban && !row.fdr) continue;
      const chip = el('span', { class: `em-chip${row.severe || row.ban ? ' is-hot' : ''}` });
      chip.textContent = [row.district, row.fdr, row.ban ? 'Total Fire Ban' : ''].filter(Boolean).join(' · ');
      fireBox.appendChild(chip);
    }
    const rows = (f ? f.warnings : []).concat(f ? f.incidents : []);
    for (const item of rows.slice(0, 20)) list.appendChild(infoRow(item));
    if (rows.length > 20) list.appendChild(el('li', { class: 'hint' }, `${rows.length - 20} more on the Fire and emergency monitor.`));
    const more = $('#em-info-more');
    if (more && !more.dataset.touched) more.open = false;
    if (state.fetchedAt) {
      const extra = state.others.length ? `, plus ${state.others.map((x) => `${x.source.short}${x.ok ? '' : ' (could not load)'}`).join(', ')}` : '';
      stamp.textContent = `Last checked ${melbourneStamp(new Date(state.fetchedAt))}. Source: State of Victoria (VicEmergency)${extra}. Always check official sources.`;
    }
  }

  function paintScopeButtons() {
    panel.querySelectorAll('[data-em-scope]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.emScope === state.scope ? 'true' : 'false');
    });
  }

  function cardFor(item) {
    const card = el('article', { class: `em-card em-${severityClass(item)}`, 'data-em-id': item.id });
    if (state.selectedId === item.id) card.classList.add('is-selected');
    const kicker = el('p', { class: 'em-kicker' });
    kicker.textContent = item.kind === 'warning' ? (item.level || 'Warning') : (item.category2 || item.category1 || 'Incident');
    const title = el('h3');
    title.textContent = item.title;
    card.append(kicker, title);
    if (item.location) {
      const loc = el('p', { class: 'em-loc' });
      loc.textContent = item.location;
      card.appendChild(loc);
    }
    const meta = [];
    if (item.status) meta.push(`Status: ${item.status}`);
    if (item.relatedStatus) meta.push(`Incident: ${item.relatedStatus}`);
    if (item.action) meta.push(item.action);
    if (item.updated) meta.push(`Updated ${formatFeedTime(item.updated)}`);
    if (meta.length) {
      const p = el('p', { class: 'em-meta' });
      p.textContent = meta.join(' · ');
      card.appendChild(p);
    }
    const actions = el('p', { class: 'em-actions' });
    if (item.center) {
      const zoom = el('button', { type: 'button', class: 'row-btn', 'data-em-zoom': item.id });
      zoom.textContent = 'See on map';
      actions.appendChild(zoom);
    }
    actions.appendChild(httpsLink(item.url, (item.raw && item.raw.via) || 'VicEmergency'));
    card.appendChild(actions);
    return card;
  }

  function paintRadio(region) {
    const radio = (region && region.radio) || {};
    $('#em-abc-name').textContent = radio.abcName || 'ABC Local Radio';
    $('#em-abc-note').textContent = radio.abcNote || '';
    const fallback = $('#em-abc-fallback');
    const href = safeHttps(radio.abcFallback) || 'https://www.abc.net.au/listen';
    fallback.href = href;
    const links = $('#em-radio-links');
    clear(links);
    for (const link of region.links || []) {
      const li = el('li');
      li.appendChild(httpsLink(link.href, link.label, 'em-ext'));
      links.appendChild(li);
    }
  }

  function paintPanel() {
    paintScopeButtons();
    const region = currentRegion();
    const scope = currentScope();
    const title = $('#em-panel-title');
    const lead = $('#em-panel-lead');
    if (state.scope === 'vic') {
      title.textContent = 'All Victoria';
      lead.textContent = 'Warnings, incidents and fire danger across Victoria.';
    } else if (state.scope === 'map') {
      const sel = opts.getSelected && opts.getSelected();
      title.textContent = scope.kind === 'map' ? (sel.town || sel.lga) : region.name;
      lead.textContent = scope.kind === 'map'
        ? `Following ${sel.town || sel.lga}${scope.fireDistrict ? ` · ${scope.fireDistrict} fire district` : ''}.${scope.st && scope.st !== 'VIC' ? ` Shows ${(STATE_SOURCES.find((x) => x.state === scope.st) || {}).name || 'the state agency'} as well as VicEmergency. Check their site for fire danger and bans.` : ''}`
        : sel && sel.st && sel.st !== 'VIC'
          ? `Live alerts here cover VIC, ${STATE_SOURCES.map((x) => x.state).join(', ')}. ${sel.lga || 'This shire'} is outside them, so check your state's emergency service. Until then this shows ${region.name}.`
          : `Choose a shire on the map to follow it. Until then this shows ${region.name}.`;
    } else {
      title.textContent = region.name;
      lead.textContent = 'Warrnambool, Moyne, Woolsthorpe, Koroit, Kirkstall, Winslow, Port Fairy, Hamilton, Glenelg, Corangamite and Southern Grampians.';
    }

    const fireBox = $('#em-panel-fire');
    clear(fireBox);
    const fire = state.filtered && state.filtered.fire;
    if (fire && fire.rows.length) {
      for (const row of fire.rows) {
        const chip = el('span', { class: `em-chip${row.severe || row.ban ? ' is-hot' : ''}` });
        const bits = [row.district];
        if (row.fdr) bits.push(row.fdr);
        if (row.ban) bits.push('Total Fire Ban');
        else if (row.tfb) bits.push(row.tfb);
        chip.textContent = bits.join(' · ');
        fireBox.appendChild(chip);
      }
    }

    const list = $('#em-list');
    clear(list);
    if (state.loading && !state.parsed) {
      list.appendChild(el('p', { class: 'hint' }, 'Loading live VicEmergency data…'));
    } else if (state.error && !state.parsed) {
      list.appendChild(el('p', { class: 'hint' }, 'The live feed could not be loaded. Open VicEmergency and call 000 in a life-threatening emergency.'));
    } else {
      const warnings = (state.filtered && state.filtered.warnings) || [];
      const incidents = (state.filtered && state.filtered.incidents) || [];
      const problem = feedProblem();
      if (problem) list.appendChild(el('p', { class: 'hint' }, `${problem} Check official sources. Any items below are from a previous or partial feed.`));
      if (!warnings.length && !incidents.length && !problem) {
        list.appendChild(el('p', { class: 'hint' }, emptyWarningCopy('', 'this area')));
      }
      if (warnings.length) {
        list.appendChild(el('h3', { class: 'cat-h' }, problem ? 'Previous or partial warnings' : 'Official warnings'));
        for (const item of warnings) list.appendChild(cardFor(item));
      }
      if (incidents.length) {
        list.appendChild(el('h3', { class: 'cat-h' }, 'Incidents'));
        for (const item of incidents) list.appendChild(cardFor(item));
      }
    }

    const stamp = $('#em-panel-time');
    if (state.error && state.parsed) stamp.textContent = `Last good check ${melbourneStamp(new Date(state.fetchedAt))}. Refresh failed.`;
    else if (state.fetchedAt) stamp.textContent = `Last checked ${melbourneStamp(new Date(state.fetchedAt))}. Source: State of Victoria, Australia (VicEmergency)${state.others.length ? `, plus ${state.others.map((f) => `${f.source.short}${f.ok ? '' : ' (could not load)'}`).join(', ')}` : ''}.`;
    else stamp.textContent = '';

    paintRadio(region);
    paintMap();
  }

  function paintMap() {
    const api = mapApi();
    if (!api || !api.setAlerts) return;
    // The map shows every current warning and active incident from every feed, wherever it is;
    // the tab and drawer stay with the chosen area.
    const items = state.enabled && state.layerOn && state.parsed ? state.parsed.items.filter((i) => i.kind !== 'tfb' && i.geometry && (i.kind === 'warning' || i.active)) : [];
    api.setAlerts(items, { onSelect: (id) => focusItem(id, false) });
  }

  function setPanel(open) {
    state.panelOpen = !!open;
    panel.hidden = !state.panelOpen;
    panel.classList.toggle('open', state.panelOpen);
    document.querySelector('.stage')?.classList.toggle('em-panel-open', state.panelOpen);
    $('#em-open')?.setAttribute('aria-expanded', state.panelOpen ? 'true' : 'false');
    if (state.panelOpen) {
      paintPanel();
      $('#em-panel-title')?.focus();
    }
    if (opts.onPad) opts.onPad();
  }

  function focusItem(id, fly) {
    state.selectedId = id;
    const item = state.parsed && state.parsed.items.find((row) => row.id === id);
    if (fly && item && item.center) {
      const api = mapApi();
      if (api && api.flyToAlert) api.flyToAlert(item);
      else if (api && api.flyToPin) api.flyToPin(item.center.lng, item.center.lat, 12);
    }
    paintInfo();
    const card = document.querySelector(`#em-info [data-em-id="${CSS.escape(id)}"]`);
    if (card) card.scrollIntoView({ block: 'nearest' });
  }

  // Which other states the map view reaches, as a centre and radius for loadNearby.
  function othersReach() {
    const api = mapApi();
    const view = api && api.view ? api.view() : null;
    if (!view || !view.bounds) return null;
    const b = view.bounds;
    const km = Math.max(25, Math.round(b.getNorthEast().distanceTo(b.getSouthWest()) / 2000));
    const centre = [view.lat, view.lng];
    return { centre, km, key: sourcesNear(centre, km).map((x) => x.id).join(',') };
  }

  async function refresh(manual) {
    state.loading = true;
    if (manual) paintBanner();
    try {
      const { geojson, source } = await fetchEmergencyFeed();
      // Other states' official feeds, for the states the map is showing.
      state.others = [];
      state.otherFeedFailed = false;
      const reach = othersReach();
      state.othersKey = reach ? reach.key : '';
      if (reach && reach.key) {
        try {
          const near = await loadNearby(reach.centre, reach.km);
          if (near.features.length) geojson.features = geojson.features.concat(near.features);
          state.others = near.feeds;
        } catch { state.otherFeedFailed = true; /* Victoria still shows */ }
      }
      state.parsed = parseFeed(geojson);
      state.source = source;
      state.fetchedAt = Date.now();
      state.error = '';
      applyFilter();
      if (manual) say('Live alerts refreshed.');
    } catch (err) {
      state.error = 'fetch-failed';
      if (manual) say('Live alerts could not be refreshed. Check VicEmergency.');
    } finally {
      state.loading = false;
      paintBanner();
      if (state.panelOpen) paintPanel();
      else paintMap();
    }
  }

  function schedule() {
    clearTimeout(state.timer);
    if (!state.enabled || document.visibilityState !== 'visible') return;
    state.timer = setTimeout(() => { refresh(false).finally(schedule); }, POLL_MS);
  }

  async function playAbc() {
    const region = currentRegion();
    const radio = region.radio || {};
    const audio = $('#em-audio');
    const note = $('#em-audio-note');
    const hlsUrl = safeHttps(radio.abcHls);
    if (!audio || !hlsUrl) {
      note.textContent = 'Open ABC Listen for this area.';
      return;
    }
    note.textContent = '';
    try {
      if (audio.canPlayType('application/vnd.apple.mpegurl')) {
        audio.src = hlsUrl;
      } else {
        await loadScript(HLS_JS_SRC);
        const Hls = window.Hls;
        if (!Hls || !Hls.isSupported()) throw new Error('hls');
        if (state.hls) { state.hls.destroy(); state.hls = null; }
        state.hls = new Hls({ enableWorker: true });
        state.hls.loadSource(hlsUrl);
        state.hls.attachMedia(audio);
        await new Promise((resolve, reject) => {
          state.hls.on(Hls.Events.MANIFEST_PARSED, resolve);
          state.hls.on(Hls.Events.ERROR, (_, data) => { if (data && data.fatal) reject(new Error('hls-fatal')); });
        });
      }
      await audio.play();
      state.playing = true;
      $('#em-abc-play').textContent = 'Pause ABC South West Vic';
    } catch {
      state.playing = false;
      note.textContent = 'Playback failed. Use the ABC Listen link.';
      $('#em-abc-fallback').hidden = false;
    }
  }

  function pauseAbc() {
    const audio = $('#em-audio');
    if (audio) audio.pause();
    state.playing = false;
    const btn = $('#em-abc-play');
    if (btn) btn.textContent = 'Listen Live — ABC South West Vic';
  }

  function wire() {
    $('#em-open').addEventListener('click', () => setPanel(!state.panelOpen));
    $('#em-refresh').addEventListener('click', () => refresh(true));
    $('#em-close').addEventListener('click', () => setPanel(false));
    panel.addEventListener('click', (e) => {
      const scopeBtn = e.target.closest('[data-em-scope]');
      if (scopeBtn) {
        state.scope = scopeBtn.dataset.emScope;
        applyFilter();
        paintBanner();
        paintPanel();
        return;
      }
      const zoom = e.target.closest('[data-em-zoom]');
      if (zoom) focusItem(zoom.dataset.emZoom, true);
    });
    const more = $('#em-info-more');
    if (more) {
      more.addEventListener('toggle', () => { more.dataset.touched = '1'; });
      // The list opens over the panel; a click elsewhere or Escape closes it.
      document.addEventListener('click', (e) => { if (more.open && !e.target.closest('#em-info')) more.open = false; });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && more.open) { more.open = false; $('#em-info-summary')?.focus(); } });
    }
    const info = $('#em-info');
    if (info) info.addEventListener('click', (e) => {
      const zoom = e.target.closest('[data-em-zoom]');
      if (zoom) focusItem(zoom.dataset.emZoom, true);
    });
    $('#em-abc-play').addEventListener('click', () => {
      if (state.playing) pauseAbc();
      else playAbc();
    });
    $('#em-audio').addEventListener('error', () => {
      $('#em-audio-note').textContent = 'Playback failed. Use the ABC Listen link.';
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (state.enabled) refresh(false).finally(schedule);
      } else {
        clearTimeout(state.timer);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.panelOpen) {
        setPanel(false);
        $('#em-open')?.focus();
      }
    });
  }

  // Hotlines are static official numbers, filled once with tel: links.
  const hot = $('#em-hotlines');
  if (hot && !hot.childElementCount) {
    for (const row of HOTLINES) {
      const li = el('li');
      const a = telLink(row.tel, `${row.label} ${row.display}`);
      li.appendChild(a);
      hot.appendChild(li);
    }
  }
  const notice = $('#em-source-link');
  if (notice) notice.href = safeHttps(VICEMERGENCY_FEED_NOTICE) || VICEMERGENCY_HOME;

  wire();
  paintBanner();
  if (state.enabled) refresh(false).finally(schedule);

  return {
    refresh,
    // Emergencies on or off (the "Show emergencies" button). Off stops checking the feeds,
    // hides the alerts tab and drawer and clears the dots and areas from the map.
    setEnabled(on) {
      state.enabled = !!on;
      if (state.enabled) { refresh(true).finally(schedule); return; }
      clearTimeout(state.timer);
      if (state.panelOpen) setPanel(false);
      pauseAbc();
      paintBanner();
      paintMap();
    },
    enabled() { return state.enabled; },
    setMap() {
      applyFilter(); paintBanner(); if (state.panelOpen) paintPanel(); else paintMap();
      // The map moved onto a state whose feed isn't loaded yet: fetch it now, not at the next poll.
      const reach = state.enabled ? othersReach() : null;
      if (reach && reach.key && !reach.key.split(',').every((id) => state.othersKey.split(',').includes(id))) {
        state.othersKey = reach.key;
        clearTimeout(state.timer);
        refresh(false).finally(schedule);
      }
    },
    setLayer(on) { state.layerOn = !!on; paintMap(); },
    layerOn() { return state.layerOn; },
    panelOpen() { return state.panelOpen; },
    closePanel() { setPanel(false); },
    destroy() {
      clearTimeout(state.timer);
      pauseAbc();
      if (state.hls) state.hls.destroy();
    },
  };
}
