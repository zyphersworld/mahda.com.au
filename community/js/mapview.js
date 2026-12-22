import { STATES, STATE_NAMES, AMENITY_STYLE, styleOf, pinTag, reduceMotion, esc, SHIRE_ZOOM, ZOOM_SPEEDS } from './config.js?v=dfbddbb236';
import { loadAmenityIndex, pinsForState } from './data.js?v=ac43048408';
import { labelStyle, layoutLabels } from './map-labels.js?v=7742fe5bd1';
import { PIN_TAG_ZOOM, TAG_FONT_PX, layoutPinTags, shortName } from './pin-labels.js?v=4cc6402add';

const AMENITY_Z = 11;
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function loadCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(src));
    document.head.appendChild(s);
  });
}

export async function mountMap(container, opts) {
  loadCss('vendor/leaflet/leaflet.css');
  loadCss('vendor/leaflet.markercluster/MarkerCluster.css');
  await loadScript('vendor/leaflet/leaflet.js');
  await loadScript('vendor/leaflet.markercluster/leaflet.markercluster.js');
  const reduce = reduceMotion();
  const L = window.L;
  let theme = opts.theme === 'dark' ? 'dark' : 'light';
  // The neon look used in dark mode: 'cool' (cyan and pink) or 'warm' (orange and gold).
  let glow = opts.glow === 'warm' ? 'warm' : 'cool';
  let layersOn = opts.layersOn || (() => true);
  let pad = { top: 84, left: 64, right: 16, bottom: 48 };
  let selected = null;
  let pinTagsOn = opts.pinTags !== false;
  let amenityMarkers = [];
  let labelBoxes = [];
  let tagTimer = 0;
  let tagFont = null;

  function wheelPx(id) { return (ZOOM_SPEEDS.find((z) => z.id === id) || ZOOM_SPEEDS[1]).px; }
  const map = L.map(container, {
    zoomControl: false,
    attributionControl: false,
    keyboard: true,
    fadeAnimation: !reduce,
    zoomAnimation: !reduce,
    markerZoomAnimation: !reduce,
    minZoom: 3,
    maxZoom: 18,
    // Smooth zoom: land on quarter steps instead of whole levels, so one wheel
    // notch or a short trackpad swipe no longer doubles the scale.
    zoomSnap: 0.25,
    wheelPxPerZoomLevel: wheelPx(opts.zoomSpeed),
    wheelDebounceTime: 60,
  });
  map.setView(opts.center ? [opts.center[1], opts.center[0]] : [-25.7, 134.2], opts.zoom || 4.15);
  const dimPane = map.createPane('dim');
  dimPane.style.zIndex = '350';
  dimPane.style.pointerEvents = 'none';
  const alertPane = map.createPane('alerts');
  alertPane.style.zIndex = '450';
  const labelPane = map.createPane('labels');
  labelPane.style.zIndex = '680';
  labelPane.style.pointerEvents = 'none';

  const tiles = L.tileLayer(TILES, { maxZoom: 19 });
  tiles.addTo(map);
  map.getContainer().dataset.basemap = theme;
  map.getContainer().dataset.glow = glow;

  // Hovering or focusing a shire, by its outline or its name, lights up both:
  // the outline glows and the name gets its highlight (style.css, .is-hot).
  const lgaLayerByKey = new Map();
  let hotKey = '';
  let coolTimer = 0;
  function paintHot() {
    for (const [key, layer] of lgaLayerByKey) layer.getElement()?.classList.toggle('is-hot', key === hotKey);
    let named = false;
    for (const m of shireMarkers.values()) {
      const el = m.getElement();
      const hot = !!el && el.dataset.shire === hotKey;
      if (el) el.classList.toggle('is-hot', hot);
      if (hot) named = true;
    }
    peekShire(named ? '' : hotKey);
  }
  // When zoomed out, or when other names crowd it out, a shire has no name
  // on the map. Hovering or focusing it then shows its name for as long as
  // it stays hot. The name ignores the pointer, so it never steals the hover
  // from the outline underneath, and screen readers already hear the
  // outline's own label.
  let peek = null;
  let peekKey = '';
  function shirePoint(key) {
    const [st, n] = key.split('|');
    const row = ((opts.catalog && opts.catalog.states && opts.catalog.states[st] || {}).lgas || []).find(r => r.n === n);
    if (row && Number.isFinite(row.lat) && Number.isFinite(row.lng)) return [row.lat, row.lng];
    const layer = lgaLayerByKey.get(key);
    return layer && layer.getBounds ? layer.getBounds().getCenter() : null;
  }
  function peekShire(key) {
    if (key === peekKey) return;
    peekKey = key;
    if (peek) { map.removeLayer(peek); peek = null; }
    const at = key && shirePoint(key);
    if (!at) return;
    const name = key.split('|')[1];
    peek = L.marker(at, {
      icon: L.divIcon({
        className: 'label-icon is-hot is-peek',
        html: `<span class="map-label shire" aria-hidden="true">${esc(name)}</span>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      }),
      keyboard: false, interactive: false, pane: 'labels', zIndexOffset: 1300,
    }).addTo(map);
  }
  function hotShire(key) {
    clearTimeout(coolTimer);
    if (hotKey === key) return;
    hotKey = key;
    paintHot();
  }
  // Moving from an outline onto its own name fires a leave then an enter.
  // A short delay stops the highlight from flickering off and on between them.
  function coolShire(key) {
    clearTimeout(coolTimer);
    coolTimer = setTimeout(() => { if (hotKey === key) { hotKey = ''; paintHot(); } }, 80);
  }
  const lgaLayer = L.geoJSON(null, {
    style: (f) => styleFor(f.properties || {}, false),
    onEachFeature: (f, layer) => {
      const p = f.properties || {};
      const name = `${p.n}, ${STATE_NAMES[p.st] || p.st}. Show this shire`;
      layer.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        opts.onPlace && opts.onPlace({ st: p.st, lga: p.n, town: '' });
      });
      const key = `${p.st}|${p.n}`;
      lgaLayerByKey.set(key, layer);
      layer.on('mouseover', () => hotShire(key));
      layer.on('mouseout', () => coolShire(key));
      layer.on('add', () => {
        const el = layer.getElement();
        if (!el || el.dataset.keybound) return;
        el.dataset.keybound = '1';
        el.addEventListener('focus', () => hotShire(key));
        el.addEventListener('blur', () => coolShire(key));
        el.setAttribute('tabindex', '0');
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', name);
        el.addEventListener('keydown', (ev) => {
          if (ev.key !== 'Enter' && ev.key !== ' ') return;
          ev.preventDefault();
          opts.onPlace && opts.onPlace({ st: p.st, lga: p.n, town: '' });
        });
      });
    },
  }).addTo(map);
  const shireLayer = L.layerGroup().addTo(map);
  const townLayer = L.layerGroup().addTo(map);
  const alertLayer = L.layerGroup().addTo(map);
  const alertById = new Map();
  let alertSelect = null;

  function alertColor(item) {
    if (item && item.level === 'Emergency Warning') return '#c81e1e';
    if (item && item.level === 'Watch and Act') return '#d97706';
    if (item && item.kind === 'warning') return '#ca8a04';
    return '#475569';
  }
  function alertIcon(item) {
    const color = alertColor(item);
    return L.divIcon({
      className: 'em-pin',
      html: `<button type="button" class="em-badge" style="--c:${color}" aria-label="Live alert"></button>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
  }
  function popupNode(item) {
    const wrap = document.createElement('div');
    wrap.className = 'em-popup';
    const kicker = document.createElement('p');
    kicker.className = 'em-kicker';
    kicker.textContent = item.kind === 'warning' ? (item.level || 'Warning') : (item.status || 'Incident');
    const title = document.createElement('strong');
    title.textContent = item.title || 'Alert';
    wrap.append(kicker, title);
    if (item.location) {
      const loc = document.createElement('p');
      loc.textContent = item.location;
      wrap.appendChild(loc);
    }
    const src = document.createElement('p');
    src.className = 'em-src';
    src.textContent = `Source: ${(item.raw && item.raw.via) || 'VicEmergency'}`;
    wrap.appendChild(src);
    return wrap;
  }
  function setAlerts(items, optsAlert = {}) {
    alertLayer.clearLayers();
    alertById.clear();
    alertSelect = optsAlert.onSelect || null;
    for (const item of items || []) {
      if (!item || !item.geometry) continue;
      const color = alertColor(item);
      const group = L.featureGroup();
      const geo = L.geoJSON(item.geometry, {
        pane: 'alerts',
        style: () => ({ color, weight: 2, fillColor: color, fillOpacity: 0.18, opacity: 0.95 }),
        pointToLayer: (f, latlng) => L.marker(latlng, { icon: alertIcon(item), keyboard: true, pane: 'alerts', title: 'Live alert' }),
        onEachFeature: (f, layer) => {
          layer.bindPopup(popupNode(item));
          layer.on('click', (e) => {
            L.DomEvent.stopPropagation(e);
            if (alertSelect) alertSelect(item.id);
          });
        },
      });
      geo.addTo(group);
      if (item.center && item.geometry.type !== 'Point') {
        const marker = L.marker([item.center.lat, item.center.lng], { icon: alertIcon(item), keyboard: true, pane: 'alerts', title: 'Live alert' });
        marker.bindPopup(popupNode(item));
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (alertSelect) alertSelect(item.id);
        });
        marker.addTo(group);
      }
      group.addTo(alertLayer);
      alertById.set(item.id, group);
    }
  }
  function flyToAlert(item) {
    if (!item) return;
    const group = alertById.get(item.id);
    const d = duration();
    if (group && group.getBounds && group.getBounds().isValid() && item.geometry && item.geometry.type !== 'Point') {
      skipAuto += 1;
      map.flyToBounds(group.getBounds(), {
        paddingTopLeft: [pad.left + 24, pad.top + 16],
        paddingBottomRight: [pad.right + 16, pad.bottom + 16],
        duration: d, animate: d > 0, maxZoom: 13,
      });
      return;
    }
    if (item.center) flyToPin(item.center.lng, item.center.lat, 13);
  }
  function dotIcon(cluster, amenity) {
    const n = cluster.getChildCount();
    const z = map.getZoom();
    const far = z < SHIRE_ZOOM + 1;
    const mag = Math.log2(Math.max(2, n));
    const size = Math.round(far ? 8 + Math.min(8, mag * 1.35) : 11 + Math.min(10, mag * 1.7));
    return L.divIcon({
      className: 'cluster-wrap' + (amenity ? ' am' : ''),
      html: `<span class="cluster-dot${amenity ? ' am' : ''}" style="--s:${size}px" role="img" aria-label="Group of places. Zoom in to separate them."></span>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
  }
  const clusterBase = {
    spiderfyOnMaxZoom: true,
    showCoverageOnHover: false,
    chunkedLoading: true,
    animate: !reduce,
    animateAddingMarkers: false,
    zoomToBoundsOnClick: true,
    maxClusterRadius: (z) => (z < 10 ? 72 : z < 12 ? 48 : 34),
    disableClusteringAtZoom: 14,
  };
  const resCluster = L.markerClusterGroup({
    ...clusterBase,
    iconCreateFunction: (c) => dotIcon(c, false),
  }).addTo(map);
  const amCluster = L.markerClusterGroup({
    ...clusterBase,
    iconCreateFunction: (c) => dotIcon(c, true),
  });

  const loadedStates = new Set();
  const lgaFeatures = [];
  const resourceMarkers = [];
  const pinLoads = {};
  const labelMeasure = document.createElement('canvas').getContext('2d');
  const townMarkers = new Map();
  const shireMarkers = new Map();
  let townRecords = [];
  const amenityTiles = {};
  let amenitySet = null;
  let amenityKey = '';
  let resourcesOnMap = false;
  let mask = null;
  let strokeZoom = -1;
  const featureByKey = new Map();
  let selectSource = null;
  let skipAuto = 0;
  let autoTimer = 0;
  let userHold = false;

  function duration() { return reduce ? 0 : 0.85; }
  function styleFor(p, on) {
    const dark = theme === 'dark';
    const warm = glow === 'warm';
    const neon = warm ? '#ff7a1a' : '#00e5ff';
    const z = map.getZoom();
    const weight = on ? 2.5 : (z <= 5 ? 0.7 : z <= 8 ? 1 : 1.35);
    return {
      // Dark mode is neon: saturated cyan lines and no tint over the land,
      // because a faint fill on every shire greyed out the whole map.
      // A fill of 0 still takes clicks and hover.
      color: on ? (dark ? (warm ? '#fff4e2' : '#f2fdff') : '#08362e') : (dark ? neon : (z <= 5 ? '#2f6d60' : '#14584c')),
      weight,
      opacity: on ? 1 : (dark ? 0.85 : 0.92),
      fillColor: dark ? neon : '#0e6a58',
      fillOpacity: dark ? (on ? 0.06 : 0) : on ? 0.04 : (z <= 5 ? 0.015 : 0.035),
      lineJoin: 'round',
      lineCap: 'round',
    };
  }

  function badgeIcon(cat, label) {
    const s = styleOf(cat);
    const name = `${label}, ${s.label || cat}`;
    const icon = s.icon || 'pin';
    return L.divIcon({
      className: 'pin',
      // The tag shows the pin's category in a word (Library, Food relief), as
      // Mahda asked. It is visual only: the button carries the full name.
      html: `<button type="button" class="badge" style="--c:${s.color}" aria-label="${esc(name)}" title="${esc(name)}"><svg aria-hidden="true" width="16" height="16"><use href="#i-${esc(icon)}"></use></svg></button><span class="pin-tag-row" aria-hidden="true"><span class="pin-tag" style="--c:${s.color}">${esc(shortName(pinTag(cat)))}</span></span>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
  }
  function labelIcon(name, kind) {
    return L.divIcon({
      className: 'label-icon',
      html: `<button type="button" class="map-label ${esc(kind)}">${esc(name)}</button>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }

  function holesForSelection() {
    let feature = null;
    lgaLayer.eachLayer((layer) => {
      const p = layer.feature && layer.feature.properties || {};
      if (selected && p.st === selected.st && p.n === selected.lga) feature = layer.feature;
    });
    const geom = feature && feature.geometry;
    if (!geom) return [];
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
    return polys.map((poly) => (poly[0] || []).map(([lng, lat]) => [lat, lng])).filter((ring) => ring.length > 2);
  }

  function updateMask() {
    if (mask) { map.removeLayer(mask); mask = null; }
    const holes = holesForSelection();
    if (!holes.length) return;
    const outer = [[-5, 100], [-5, 170], [-50, 170], [-50, 100]];
    mask = L.polygon([outer, ...holes], {
      stroke: false,
      fillColor: theme === 'dark' ? '#000208' : '#1c1812',
      fillOpacity: 0.35,
      interactive: false,
      className: 'shire-mask',
      pane: 'dim',
    }).addTo(map);
  }

  function publishShire() {
    container.dataset.shire = selected && selected.lga ? `${selected.st}:${selected.lga}` : '';
    container.dataset.selectSource = selectSource || '';
    container.dataset.shireZoom = String(SHIRE_ZOOM);
  }

  function markSelected(target, source) {
    if (!target) {
      selected = null;
      selectSource = null;
    } else {
      selected = {
        st: target.st,
        lga: target.lga,
        town: target.town || '',
        district: target.district || '',
      };
      selectSource = source;
    }
    publishShire();
    paintLgas();
    placeLabels();
  }

  function ringHas(lat, lng, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0];
      const yi = ring[i][1];
      const xj = ring[j][0];
      const yj = ring[j][1];
      if ((yi > lat) !== (yj > lat)) {
        const x = ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi;
        if (lng < x) inside = !inside;
      }
    }
    return inside;
  }

  function polyHas(lat, lng, rings) {
    if (!rings || !rings.length || !ringHas(lat, lng, rings[0])) return false;
    for (let i = 1; i < rings.length; i++) if (ringHas(lat, lng, rings[i])) return false;
    return true;
  }

  function geomHas(lat, lng, geom) {
    if (!geom) return false;
    if (geom.type === 'Polygon') return polyHas(lat, lng, geom.coordinates);
    if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates) if (polyHas(lat, lng, poly)) return true;
    }
    return false;
  }

  function lgaAt(lat, lng) {
    const cat = opts.catalog;
    if (!cat) return { pending: true };
    const hits = [];
    let pending = false;
    for (const st of Object.keys(cat.states || {})) {
      const sb = cat.states[st].bbox;
      if (sb && (lng < sb[0] || lng > sb[2] || lat < sb[1] || lat > sb[3])) continue;
      if (!loadedStates.has(st)) { pending = true; continue; }
      for (const row of cat.states[st].lgas || []) {
        const b = row.bbox;
        if (!b || lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) continue;
        const feature = featureByKey.get(`${st}|${row.n}`);
        if (!feature) { pending = true; continue; }
        if (!geomHas(lat, lng, feature.geometry)) continue;
        const area = (b[2] - b[0]) * (b[3] - b[1]);
        hits.push({ st, lga: row.n, area });
      }
    }
    if (hits.length) {
      hits.sort((a, c) => a.area - c.area);
      return { hit: hits[0] };
    }
    return pending ? { pending: true } : { hit: null };
  }

  function applyAutoShire() {
    if (userHold) return;
    const z = map.getZoom();
    if (z < SHIRE_ZOOM) {
      if (selectSource === 'auto') {
        markSelected(null, null);
        opts.onShire && opts.onShire(null);
      }
      return;
    }
    const c = map.getCenter();
    const found = lgaAt(c.lat, c.lng);
    if (found.pending) return;
    const hit = found.hit;
    if (!hit) {
      if (selectSource !== 'user' && selected) {
        markSelected(null, null);
        opts.onShire && opts.onShire(null);
      }
      return;
    }
    if (selected && selected.st === hit.st && selected.lga === hit.lga && (selectSource === 'user' || (!selected.town && !selected.district))) return;
    markSelected({ st: hit.st, lga: hit.lga }, 'auto');
    opts.onShire && opts.onShire({ st: hit.st, lga: hit.lga });
  }

  function scheduleAuto() {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(applyAutoShire, 200);
  }

  function paintLgas() {
    map.getContainer().classList.toggle('has-selection', !!(selected && selected.lga));
    lgaLayer.eachLayer((layer) => {
      const p = layer.feature.properties || {};
      const on = !!(selected && p.st === selected.st && p.n === selected.lga);
      layer.setStyle(styleFor(p, on));
      const el = layer.getElement();
      if (!el) return;
      el.classList.toggle('is-on', on);
      if (on) {
        el.setAttribute('pathLength', '1');
        layer.bringToFront();
      }
    });
    updateMask();
    strokeZoom = Math.round(map.getZoom());
  }

  const CAPITALS = new Set(['Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide', 'Hobart', 'Darwin', 'Canberra']);
  const townLabelId = t => 'town|' + t.s + '|' + t.l + '|' + t.n.toLowerCase();

  function placeLabels() {
    const z = map.getZoom();
    const bounds = map.getBounds();
    const items = [];
    const screen = map.getSize();
    const font = getComputedStyle(container).fontFamily;
    const add = (item) => {
      if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng) || !bounds.contains([item.lat, item.lng])) return;
      const { x, y } = map.latLngToContainerPoint([item.lat, item.lng]);
      items.push({ ...item, x, y });
    };

    if (opts.catalog && z >= 6 && z <= 13) {
      for (const [st, state] of Object.entries(opts.catalog.states || {})) {
        for (const row of state.lgas || []) {
          const span = row.bbox ? Math.max(row.bbox[2] - row.bbox[0], row.bbox[3] - row.bbox[1]) : 0.4;
          const on = !!(selected && selected.st === st && selected.lga === row.n && !selected.town);
          if (!on && (z > 12.2 || (z < 7 && span < 0.9) || (z < 9 && span < 0.28) || (z < 11 && span < 0.12))) continue;
          add({ kind: 'shire', id: `shire|${st}|${row.n}`, lat: row.lat, lng: row.lng, name: row.n, st, lga: row.n, selected: on, importance: span });
        }
      }
    }
    for (const t of townRecords) {
      const id = townLabelId(t);
      const on = !!(selected && selected.town === t.n && selected.st === t.s && selected.lga === t.l);
      const capital = CAPITALS.has(t.n) && t.k === 'city';
      add({
        kind: capital ? 'city' : t.k || 'town', id, lat: t.a, lng: t.g,
        name: t.n, st: t.s, lga: t.l, selected: on, capital, importance: t.p || 0,
      });
    }

    // A town and its council sometimes share a name. Disambiguate only
    // when both types are visible at this scale.
    const settlementNames = new Set(items.filter(c => c.kind !== 'shire' && labelStyle(c.kind, z, c))
      .map(c => c.st + '|' + c.name));
    for (const c of items) {
      if (c.kind === 'shire' && settlementNames.has(c.st + '|' + c.name)) c.label = c.name + ' · Council';
    }
    const labels = layoutLabels(items, {
      width: screen.x, height: screen.y, zoom: z, compact: screen.x < 520,
      measure: (name, size, weight) => {
        if (!labelMeasure) return name.length * size * 0.7;
        labelMeasure.font = `${weight} ${size}px ${font}`;
        return labelMeasure.measureText(name).width;
      },
    });
    labelBoxes = labels.map(c => c.box);
    const wantTown = new Set();
    const wantShire = new Set();
    for (const c of labels) {
      const shire = c.kind === 'shire';
      const [wanted, markers, layer] = shire ? [wantShire, shireMarkers, shireLayer] : [wantTown, townMarkers, townLayer];
      wanted.add(c.id);
      let m = markers.get(c.id);
      if (!m) {
        const place = { st: c.st, lga: c.lga, town: shire ? '' : c.name };
        // The actual button is the single keyboard stop, not the Leaflet wrapper.
        m = L.marker([c.lat, c.lng], { icon: labelIcon(c.name, c.kind), keyboard: false, pane: 'labels' });
        m.on('click', (e) => { L.DomEvent.stopPropagation(e); opts.onPlace && opts.onPlace(place); });
        markers.set(c.id, m);
        layer.addLayer(m);
        if (shire) {
          const key = `${c.st}|${c.lga}`;
          const wrap = m.getElement();
          wrap.dataset.shire = key;
          const btn = wrap.querySelector('button');
          btn.addEventListener('mouseenter', () => hotShire(key));
          btn.addEventListener('mouseleave', () => coolShire(key));
          btn.addEventListener('focus', () => hotShire(key));
          btn.addEventListener('blur', () => coolShire(key));
        }
      }
      const el = m.getElement();
      if (shire) el.classList.toggle('is-hot', el.dataset.shire === hotKey);
      el.style.setProperty('--label-size', `${c.size}px`);
      el.style.setProperty('--label-weight', c.weight);
      el.classList.toggle('is-selected', c.selected);
      el.style.setProperty('--label-shift', c.dy + 'px');
      el.classList.toggle('is-offset', c.dy !== 0);
      const button = el.querySelector('button');
      const name = c.label || c.name;
      if (button.textContent !== name) button.textContent = name;
      if (shire) button.setAttribute('aria-label', c.name + ' council area');
      if (c.selected) button.setAttribute('aria-current', 'location');
      else button.removeAttribute('aria-current');
      m.setZIndexOffset(c.selected ? 1100 : shire ? 800 : 900);
    }
    for (const [id, m] of shireMarkers) if (!wantShire.has(id)) { shireLayer.removeLayer(m); shireMarkers.delete(id); }
    for (const [id, m] of townMarkers) if (!wantTown.has(id)) { townLayer.removeLayer(m); townMarkers.delete(id); }
    // A shire that just lost or gained its name keeps showing one while hot.
    if (hotKey) paintHot();
  }

  // Pixel name tags under pins. Shown from PIN_TAG_ZOOM, never over another
  // pin or a place name, and hidden when the visitor turns them off.
  function ensureTagFont() {
    if (tagFont || !document.fonts || !document.fonts.load) return;
    tagFont = document.fonts.load(`${TAG_FONT_PX}px "Map Pixel"`).then(() => schedulePinTags()).catch(() => {});
  }
  function measureTag(text) {
    const fontReady = document.fonts && document.fonts.check && document.fonts.check(`${TAG_FONT_PX}px "Map Pixel"`);
    if (!labelMeasure || !fontReady) return text.length * TAG_FONT_PX * 0.78;
    labelMeasure.font = `${TAG_FONT_PX}px "Map Pixel"`;
    return labelMeasure.measureText(text).width;
  }
  function placePinTags() {
    clearTimeout(tagTimer);
    const el = map.getContainer();
    el.classList.toggle('pin-tags-off', !pinTagsOn);
    const z = map.getZoom();
    const pins = [];
    if (pinTagsOn && z >= PIN_TAG_ZOOM) {
      ensureTagFont();
      const size = map.getSize();
      const consider = (m, rank) => {
        const icon = m._icon;
        // A marker inside a cluster has no icon on the map.
        if (!icon || !m._map) return;
        const pt = map.latLngToContainerPoint(m.getLatLng());
        if (pt.x < -40 || pt.y < -40 || pt.x > size.x + 40 || pt.y > size.y + 40) return;
        pins.push({ id: L.stamp(m), x: pt.x, y: pt.y, name: m.options.tag || '',
          selected: icon.classList.contains('is-selected'), rank, icon });
      };
      for (const row of resourceMarkers) consider(row.marker, 0);
      for (const m of amenityMarkers) consider(m, 1);
    }
    // Group dots are obstacles too, so a tag never hides a group of pins.
    const obstacles = labelBoxes.slice();
    if (pins.length) {
      const origin = el.getBoundingClientRect();
      el.querySelectorAll('.leaflet-marker-icon.cluster-wrap').forEach((n) => {
        const r = n.getBoundingClientRect();
        obstacles.push({ left: r.left - origin.left, right: r.right - origin.left, top: r.top - origin.top, bottom: r.bottom - origin.top });
      });
    }
    const placed = pins.length ? layoutPinTags(pins, {
      width: map.getSize().x, height: map.getSize().y, zoom: z, measure: measureTag, obstacles,
    }) : [];
    const on = new Set(placed.map(p => p.id));
    el.querySelectorAll('.pin.has-tag').forEach((n) => n.classList.remove('has-tag'));
    for (const p of pins) if (on.has(p.id)) p.icon.classList.add('has-tag');
    el.dataset.pinTags = String(placed.length);
  }
  function schedulePinTags() {
    clearTimeout(tagTimer);
    tagTimer = setTimeout(placePinTags, 90);
  }

  function syncResources() {
    resCluster.clearLayers();
    if (map.getZoom() < 8) return;
    const show = [];
    for (const row of resourceMarkers) if (layersOn(row.cat)) show.push(row.marker);
    if (show.length) resCluster.addLayers(show);
    schedulePinTags();
  }

  function pinProps(p) {
    return {
      name: p.n, cat: p.cat, st: p.st, lga: p.lga, town: p.town || '',
      ph: p.ph || '', u: p.u || '', src: p.src || '', osm: p.osm || '',
      op: p.op || '', hours: p.hours || '', wc: p.wc || '', fee: p.fee || '', detail: p.detail || '',
    };
  }

  function addResourceMarkers(features) {
    for (const f of features) {
      const p = f.properties;
      const props = pinProps({ n: p.name, cat: p.cat, st: p.st, lga: p.lga, town: p.town, ph: p.ph, u: p.u, src: p.src });
      const marker = L.marker([f.geometry.coordinates[1], f.geometry.coordinates[0]], {
        icon: badgeIcon(p.cat, p.name), keyboard: true, title: p.name, tag: pinTag(p.cat),
      });
      marker.on('click', (e) => { L.DomEvent.stopPropagation(e); opts.onPin && opts.onPin(props); });
      resourceMarkers.push({ id: f.id, cat: p.cat, st: p.st, marker });
    }
    syncResources();
    if (opts.onCounts) opts.onCounts();
  }

  const seenPins = new Set();
  function ensurePins(st) {
    if (pinLoads[st]) return pinLoads[st];
    pinLoads[st] = pinsForState(st).then((features) => {
      const fresh = [];
      for (const f of features) {
        if (seenPins.has(f.id)) continue;
        seenPins.add(f.id);
        fresh.push(f);
      }
      addResourceMarkers(fresh);
    }).catch(() => { delete pinLoads[st]; });
    return pinLoads[st];
  }

  async function ensureState(st) {
    if (loadedStates.has(st)) return;
    loadedStates.add(st);
    try {
      const gj = await fetch(`data/geo/${st}.geojson`, { priority: 'low' }).then((r) => { if (!r.ok) throw new Error(st); return r.json(); });
      for (const f of gj.features || []) {
        lgaFeatures.push(f);
        const p = f.properties || {};
        if (p.st && p.n) featureByKey.set(`${p.st}|${p.n}`, f);
      }
      lgaLayer.addData(gj);
      paintLgas();
      container.dataset.outlines = String(lgaLayer.getLayers().length);
      scheduleAuto();
    } catch { loadedStates.delete(st); }
  }

  let outlinesStarted = false;
  function loadAllOutlines() {
    if (outlinesStarted) return;
    outlinesStarted = true;
    const order = ['ACT', 'TAS', 'NT', 'SA', 'VIC', 'WA', 'QLD', 'NSW'].filter((st) => STATES.includes(st));
    const run = async () => {
      for (const st of order) {
        await ensureState(st);
        await new Promise((r) => setTimeout(r, 0));
      }
      if (!reduce) {
        const pane = map.getPane('overlayPane');
        pane.querySelectorAll('path').forEach((el) => el.setAttribute('pathLength', '1'));
        pane.classList.add('intro');
        setTimeout(() => pane.classList.remove('intro'), 1100);
      }
      refreshView();
    };
    let started = false;
    const go = () => { if (!started) { started = true; run(); } };
    tiles.once('load', () => setTimeout(go, 1600));
    setTimeout(go, 7000);
  }

  function tileXY(lat, lng) {
    const n = 256;
    const x = Math.floor((lng + 180) / 360 * n);
    const rad = lat * Math.PI / 180;
    const y = Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n);
    return [x, y];
  }

  async function ensureAmenities() {
    if (map.getZoom() < AMENITY_Z) {
      if (map.hasLayer(amCluster)) map.removeLayer(amCluster);
      schedulePinTags();
      return;
    }
    if (!map.hasLayer(amCluster)) amCluster.addTo(map);
    const index = await loadAmenityIndex();
    if (!amenitySet) amenitySet = new Set(index.tiles || []);
    const b = map.getBounds();
    const nw = tileXY(b.getNorth(), b.getWest());
    const se = tileXY(b.getSouth(), b.getEast());
    const keys = [];
    for (let x = Math.min(nw[0], se[0]); x <= Math.max(nw[0], se[0]); x++) {
      for (let y = Math.min(nw[1], se[1]); y <= Math.max(nw[1], se[1]); y++) {
        const key = `8/${x}/${y}`;
        if (amenitySet.has(key)) keys.push(key);
      }
    }
    await Promise.all(keys.map(async (key) => {
      if (amenityTiles[key]) return;
      try { amenityTiles[key] = await fetch('data/amenities/' + key + '.json').then((r) => (r.ok ? r.json() : {})); }
      catch { amenityTiles[key] = {}; }
    }));
    const sig = keys.slice().sort().join(',') + '|' + Object.keys(AMENITY_STYLE).filter((c) => layersOn(c)).join(',');
    if (sig === amenityKey) return;
    amenityKey = sig;
    const markers = [];
    const seen = new Set();
    for (const key of keys) {
      const tile = amenityTiles[key];
      if (!tile) continue;
      for (const [layer, rows] of Object.entries(tile)) {
        if (!AMENITY_STYLE[layer] || !layersOn(layer)) continue;
        for (const row of rows) {
          const id = row[2] + '|' + layer;
          if (seen.has(id)) continue;
          seen.add(id);
          const props = pinProps({
            n: row[3] || AMENITY_STYLE[layer].label, cat: layer, op: row[4] || '', hours: row[5] || '',
            wc: row[6] || '', fee: row[7] || '', detail: row[8] || '', osm: row[2] || '',
          });
          const marker = L.marker([row[0], row[1]], { icon: badgeIcon(layer, props.name), keyboard: true, title: props.name, tag: pinTag(layer) });
          marker.on('click', (e) => { L.DomEvent.stopPropagation(e); opts.onPin && opts.onPin(props); });
          markers.push(marker);
        }
      }
    }
    amCluster.clearLayers();
    amenityMarkers = markers;
    if (markers.length) amCluster.addLayers(markers);
    schedulePinTags();
    if (opts.onCounts) opts.onCounts();
  }

  function countsInView() {
    const counts = {};
    if (!map._loaded) return counts;
    const b = map.getBounds();
    const bump = (cat) => { counts[cat] = (counts[cat] || 0) + 1; };
    for (const row of resourceMarkers) {
      if (b.contains(row.marker.getLatLng())) bump(row.cat);
    }
    if (map.getZoom() >= AMENITY_Z) {
      const nw = tileXY(b.getNorth(), b.getWest());
      const se = tileXY(b.getSouth(), b.getEast());
      for (let x = Math.min(nw[0], se[0]); x <= Math.max(nw[0], se[0]); x++) {
        for (let y = Math.min(nw[1], se[1]); y <= Math.max(nw[1], se[1]); y++) {
          const tile = amenityTiles[`8/${x}/${y}`];
          if (!tile) continue;
          for (const [layer, rows] of Object.entries(tile)) {
            if (!AMENITY_STYLE[layer]) continue;
            for (const row of rows) if (b.contains([row[0], row[1]])) bump(layer);
          }
        }
      }
    }
    return counts;
  }

  function statesTouching(b) {
    if (!opts.catalog) return [];
    const out = [];
    for (const st of Object.keys(opts.catalog.states || {})) {
      const box = opts.catalog.states[st].bbox;
      if (box && b.getWest() <= box[2] && b.getEast() >= box[0] && b.getSouth() <= box[3] && b.getNorth() >= box[1]) out.push(st);
    }
    return out;
  }

  function refreshView() {
    const z = map.getZoom();
    container.dataset.zoom = z.toFixed(2);
    if (Math.round(z) !== strokeZoom) paintLgas();
    placeLabels();
    schedulePinTags();
    if (z >= 8 && !resourcesOnMap) { resourcesOnMap = true; syncResources(); }
    else if (z < 8 && resourcesOnMap) { resourcesOnMap = false; resCluster.clearLayers(); }
    if (!opts.catalog) return;
    loadAllOutlines();
    if (z < 5) return;
    const b = map.getBounds();
    for (const st of statesTouching(b)) {
      ensureState(st);
      if (z >= 8) ensurePins(st);
    }
    if (z >= AMENITY_Z) ensureAmenities();
    else if (map.hasLayer(amCluster)) map.removeLayer(amCluster);
  }

  map.on('moveend', () => {
    opts.onMove && opts.onMove(view());
    refreshView();
    if (skipAuto > 0) { skipAuto -= 1; return; }
    userHold = false;
    scheduleAuto();
  });
  map.on('resize', () => { placeLabels(); schedulePinTags(); });
  // Clusters finish splitting after the move ends, so tag the pins once
  // their icons are on the map.
  for (const group of [resCluster, amCluster]) group.on('animationend spiderfied unspiderfied', schedulePinTags);
  map.on('click', () => opts.onPin && opts.onPin(null));

  function view() {
    const c = map.getCenter();
    return { zoom: map.getZoom(), lat: c.lat, lng: c.lng, bounds: map.getBounds() };
  }

  function shifted(lat, lng, zoom) {
    const p = map.project([lat, lng], zoom);
    const dx = (pad.left - pad.right) / 2;
    const dy = (pad.top - pad.bottom) / 2;
    return map.unproject(p.subtract([dx, dy]), zoom);
  }

  function restoreSelection(target) {
    clearTimeout(autoTimer);
    userHold = true;
    markSelected(target, 'user');
  }

  function go(target) {
    restoreSelection(target);
    const d = duration();
    if (target.bbox) {
      skipAuto += 1;
      const bounds = L.latLngBounds([target.bbox[1], target.bbox[0]], [target.bbox[3], target.bbox[2]]);
      map.flyToBounds(bounds, {
        paddingTopLeft: [pad.left + 24, pad.top + 16],
        paddingBottomRight: [pad.right + 16, pad.bottom + 16],
        duration: d, animate: d > 0,
      });
    } else if (target.lat != null) {
      skipAuto += 1;
      const zoom = target.town ? 14 : Math.max(map.getZoom(), 11);
      const center = shifted(target.lat, target.lng, zoom);
      map.flyTo(center, zoom, { duration: d, animate: d > 0 });
    }
    if (target.st) {
      ensureState(target.st);
      ensurePins(target.st);
    }
  }

  function clearSelect() {
    markSelected(null, null);
  }

  function padding(next) { pad = next; }
  function setZoomSpeed(id) { map.options.wheelPxPerZoomLevel = wheelPx(id); }
  function zoomBy(delta) {
    const current = map.getZoom();
    const zoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), current + delta));
    if (zoom === current) return;
    const size = map.getSize();
    // Keep the centre of the *visible* map still when an info sheet is open.
    const point = L.point(
      Math.max(0, Math.min(size.x, (size.x + pad.left - pad.right) / 2)),
      Math.max(0, Math.min(size.y, (size.y + pad.top - pad.bottom) / 2)),
    );
    map.setZoomAround(point, zoom, { animate: duration() > 0 });
  }
  function australia() {
    clearTimeout(autoTimer);
    userHold = true;
    skipAuto += 1;
    map.flyTo([-25.7, 134.2], 4.15, { duration: duration(), animate: duration() > 0 });
  }
  function flyToPin(lng, lat, z) {
    const zoom = z ? z : Math.max(map.getZoom(), 16);
    map.flyTo(shifted(lat, lng, zoom), zoom, { duration: duration(), animate: duration() > 0 });
  }

  function setLayers(fn) {
    layersOn = fn;
    amenityKey = '';
    if (map.getZoom() >= 8) { resourcesOnMap = true; syncResources(); }
    if (map.getZoom() >= AMENITY_Z) ensureAmenities();
  }
  function setPinTags(on) { pinTagsOn = !!on; placePinTags(); }
  function refreshPinTags() { schedulePinTags(); }
  function readyCatalog(catalog) { opts.catalog = catalog; placeLabels(); }
  function setTowns(list) {
    const seen = new Set();
    townRecords = (list || []).filter(t => {
      // Multiple OSM entries can resolve to the same place (e.g. Albury).
      const id = townLabelId(t);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    placeLabels();
  }

  async function setTheme(next, nextGlow) {
    theme = next === 'dark' ? 'dark' : 'light';
    if (nextGlow) glow = nextGlow === 'warm' ? 'warm' : 'cool';
    const el = map.getContainer();
    if (!reduce) {
      el.style.transition = 'opacity .22s ease';
      el.style.opacity = '0.15';
      await new Promise((r) => setTimeout(r, 220));
    }
    el.dataset.basemap = theme;
    el.dataset.glow = glow;
    paintLgas();
    if (!reduce) {
      el.style.opacity = '1';
      await new Promise((r) => setTimeout(r, 220));
      el.style.transition = '';
    }
  }

  container.dataset.ready = '1';
  publishShire();
  loadAllOutlines();
  return { map, setZoomSpeed, setTheme, go, restoreSelection, padding, zoomBy, australia, flyToPin, setLayers, setPinTags, refreshPinTags, readyCatalog, setTowns, view, refreshView, ensurePins, clearSelect, countsInView, setAlerts, flyToAlert };
}
