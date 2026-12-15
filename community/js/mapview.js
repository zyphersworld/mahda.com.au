import { PIN_CATS, AMENITY_STYLE, styleOf, reduceMotion, esc } from './config.js';
import { loadAmenityIndex, pinsForState } from './data.js';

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
  let layersOn = opts.layersOn || (() => true);
  let pad = { top: 84, left: 64, right: 16, bottom: 48 };
  let selected = null;

  const map = L.map(container, {
    zoomControl: false,
    attributionControl: false,
    keyboard: true,
    fadeAnimation: !reduce,
    zoomAnimation: !reduce,
    markerZoomAnimation: !reduce,
    minZoom: 3,
    maxZoom: 18,
  });
  map.setView(opts.center ? [opts.center[1], opts.center[0]] : [-25.7, 134.2], opts.zoom || 4.15);

  const tiles = L.tileLayer(TILES, { maxZoom: 19 });
  tiles.addTo(map);
  map.getContainer().dataset.basemap = theme;

  const lgaLayer = L.geoJSON(null, {
    style: () => ({ color: theme === 'dark' ? '#8aa0b4' : '#3d4c57', weight: 1.25, fillColor: theme === 'dark' ? '#7dffe0' : '#0c5c4a', fillOpacity: 0.05 }),
    onEachFeature: (f, layer) => {
      layer.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        const p = f.properties || {};
        opts.onPlace && opts.onPlace({ st: p.st, lga: p.n, town: '' });
      });
    },
  }).addTo(map);
  const shireLayer = L.layerGroup().addTo(map);
  const townLayer = L.layerGroup().addTo(map);
  const resCluster = L.markerClusterGroup({
    maxClusterRadius: 42, disableClusteringAtZoom: 16, spiderfyOnMaxZoom: true,
    showCoverageOnHover: false, chunkedLoading: true,
    iconCreateFunction: (c) => L.divIcon({ className: 'cluster-wrap', html: `<span class="cluster">${c.getChildCount()}</span>`, iconSize: [36, 36] }),
  }).addTo(map);
  const amCluster = L.markerClusterGroup({
    maxClusterRadius: 36, disableClusteringAtZoom: 16, spiderfyOnMaxZoom: true,
    showCoverageOnHover: false, chunkedLoading: true,
    iconCreateFunction: (c) => L.divIcon({ className: 'cluster-wrap am', html: `<span class="cluster">${c.getChildCount()}</span>`, iconSize: [32, 32] }),
  });

  const loadedStates = new Set();
  const lgaFeatures = [];
  const resourceMarkers = [];
  const pinLoads = {};
  const townMarkers = new Map();
  const shireMarkers = new Map();
  let townRecords = [];
  const amenityTiles = {};
  let amenitySet = null;
  let amenityKey = '';
  let resourcesOnMap = false;

  function accent() { return theme === 'dark' ? '#7dffe0' : '#0c5c4a'; }
  function duration() { return reduce ? 0 : 0.85; }

  function badgeIcon(cat, label) {
    const s = styleOf(cat);
    return L.divIcon({
      className: 'pin',
      html: `<button type="button" class="badge" style="--c:${s.color}" aria-label="${esc(label)}, ${esc(s.label || cat)}">${esc(s.mark || '•')}</button>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
  }
  function labelIcon(name, kind) {
    return L.divIcon({
      className: 'label-icon',
      html: `<button type="button" class="map-label ${esc(kind)}">${esc(name)}</button>`,
      iconSize: [8, 8],
      iconAnchor: [4, 4],
    });
  }

  function paintLgas() {
    lgaLayer.setStyle((f) => {
      const p = f.properties || {};
      const on = !!(selected && p.st === selected.st && p.n === selected.lga);
      return {
        color: on ? accent() : (theme === 'dark' ? '#8aa0b4' : '#3d4c57'),
        weight: on ? 2.6 : 1.15,
        fillColor: accent(),
        fillOpacity: on ? 0.16 : (theme === 'dark' ? 0.04 : 0.05),
      };
    });
  }

  function kindOn(k, z) {
    if (k === 'city') return z >= 5;
    if (k === 'town') return z >= 8;
    if (k === 'village') return z >= 10;
    return z >= 12;
  }

  function syncTowns() {
    const z = map.getZoom();
    const b = map.getBounds().pad(0.2);
    const keep = new Set();
    for (const t of townRecords) {
      if (t.a == null || !kindOn(t.k || 'town', z) || !b.contains([t.a, t.g])) continue;
      const id = `town|${t.s}|${t.l}|${t.n}`;
      keep.add(id);
      if (!townMarkers.has(id)) {
        const m = L.marker([t.a, t.g], { icon: labelIcon(t.n, t.k || 'town'), keyboard: true, zIndexOffset: 400 });
        m.on('click', (e) => { L.DomEvent.stopPropagation(e); opts.onPlace && opts.onPlace({ st: t.s, lga: t.l, town: t.n }); });
        townMarkers.set(id, m);
        townLayer.addLayer(m);
      }
    }
    for (const [id, m] of townMarkers) {
      if (!keep.has(id)) { townLayer.removeLayer(m); townMarkers.delete(id); }
    }
  }

  function syncShires() {
    if (!opts.catalog) return;
    const z = map.getZoom();
    const b = map.getBounds().pad(0.15);
    const keep = new Set();
    if (z >= 6 && z <= 12.2) {
      for (const st of Object.keys(opts.catalog.states || {})) {
        for (const row of opts.catalog.states[st].lgas || []) {
          if (row.lat == null) continue;
          const span = row.bbox ? Math.max(row.bbox[2] - row.bbox[0], row.bbox[3] - row.bbox[1]) : 0.4;
          if (z <= 6 && span < 1.2) continue;
          if (z < 8 && span < 0.55) continue;
          if (z < 9 && span < 0.22) continue;
          if (!b.contains([row.lat, row.lng])) continue;
          const id = `shire|${st}|${row.n}`;
          keep.add(id);
          if (!shireMarkers.has(id)) {
            const m = L.marker([row.lat, row.lng], { icon: labelIcon(row.n, 'shire'), keyboard: true, zIndexOffset: 300 });
            m.on('click', (e) => { L.DomEvent.stopPropagation(e); opts.onPlace && opts.onPlace({ st, lga: row.n, town: '' }); });
            shireMarkers.set(id, m);
            shireLayer.addLayer(m);
          }
        }
      }
    }
    for (const [id, m] of shireMarkers) {
      if (!keep.has(id)) { shireLayer.removeLayer(m); shireMarkers.delete(id); }
    }
  }

  function syncResources() {
    resCluster.clearLayers();
    if (map.getZoom() < 8) return;
    const show = [];
    for (const row of resourceMarkers) if (layersOn(row.cat)) show.push(row.marker);
    if (show.length) resCluster.addLayers(show);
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
        icon: badgeIcon(p.cat, p.name), keyboard: true, title: p.name,
      });
      marker.on('click', (e) => { L.DomEvent.stopPropagation(e); opts.onPin && opts.onPin(props); });
      resourceMarkers.push({ id: f.id, cat: p.cat, st: p.st, marker });
    }
    syncResources();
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
      const gj = await fetch(`data/geo/${st}.geojson`).then((r) => { if (!r.ok) throw new Error(st); return r.json(); });
      for (const f of gj.features || []) lgaFeatures.push(f);
      lgaLayer.addData(gj);
      paintLgas();
    } catch { loadedStates.delete(st); }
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
          const marker = L.marker([row[0], row[1]], { icon: badgeIcon(layer, props.name), keyboard: true, title: props.name });
          marker.on('click', (e) => { L.DomEvent.stopPropagation(e); opts.onPin && opts.onPin(props); });
          markers.push(marker);
        }
      }
    }
    amCluster.clearLayers();
    if (markers.length) amCluster.addLayers(markers);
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
    syncTowns();
    syncShires();
    if (z >= 8 && !resourcesOnMap) { resourcesOnMap = true; syncResources(); }
    else if (z < 8 && resourcesOnMap) { resourcesOnMap = false; resCluster.clearLayers(); }
    if (z < 6 || !opts.catalog) return;
    const b = map.getBounds();
    for (const st of statesTouching(b)) {
      ensureState(st);
      if (z >= 8) ensurePins(st);
    }
    if (z >= AMENITY_Z) ensureAmenities();
    else if (map.hasLayer(amCluster)) map.removeLayer(amCluster);
  }

  map.on('moveend', () => { opts.onMove && opts.onMove(view()); refreshView(); });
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

  function go(target) {
    selected = { st: target.st, lga: target.lga, n: target.lga };
    paintLgas();
    const d = duration();
    if (target.bbox) {
      const bounds = L.latLngBounds([target.bbox[1], target.bbox[0]], [target.bbox[3], target.bbox[2]]);
      map.flyToBounds(bounds, {
        paddingTopLeft: [pad.left + 24, pad.top + 16],
        paddingBottomRight: [pad.right + 16, pad.bottom + 16],
        duration: d, animate: d > 0,
      });
    } else if (target.lat != null) {
      const zoom = target.town ? 14 : Math.max(map.getZoom(), 11);
      const center = shifted(target.lat, target.lng, zoom);
      map.flyTo(center, zoom, { duration: d, animate: d > 0 });
    }
    if (target.st) ensureState(target.st);
  }

  function padding(next) { pad = next; }
  function zoomBy(delta) { map.setZoom(map.getZoom() + delta, { animate: duration() > 0 }); }
  function australia() { map.flyTo([-25.7, 134.2], 4.15, { duration: duration(), animate: duration() > 0 }); }
  function flyToPin(lng, lat) {
    const zoom = Math.max(map.getZoom(), 16);
    map.flyTo(shifted(lat, lng, zoom), zoom, { duration: duration(), animate: duration() > 0 });
  }

  function setLayers(fn) {
    layersOn = fn;
    amenityKey = '';
    if (map.getZoom() >= 8) { resourcesOnMap = true; syncResources(); }
    if (map.getZoom() >= AMENITY_Z) ensureAmenities();
  }
  function readyCatalog(catalog) { opts.catalog = catalog; syncShires(); }
  function setTowns(list) { townRecords = list || []; syncTowns(); }

  async function setTheme(next) {
    theme = next === 'dark' ? 'dark' : 'light';
    const el = map.getContainer();
    if (!reduce) {
      el.style.transition = 'opacity .22s ease';
      el.style.opacity = '0.15';
      await new Promise((r) => setTimeout(r, 220));
    }
    el.dataset.basemap = theme;
    paintLgas();
    if (!reduce) {
      el.style.opacity = '1';
      await new Promise((r) => setTimeout(r, 220));
      el.style.transition = '';
    }
  }

  container.dataset.ready = '1';
  return { map, setTheme, go, padding, zoomBy, australia, flyToPin, setLayers, readyCatalog, setTowns, view, refreshView, ensurePins };
}
