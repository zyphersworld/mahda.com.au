// The map: our own drawing of the town and the grounds, with no outside map service.
// Town streets and everyday places come from the Community Map's files (data/town.json).
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); };
const TOWN = { eat: ['Food', '#FF9F5A'], fuel: ['Fuel', '#FFD84D'], stay: ['Places to stay', '#9DB2FF'], toilets: ['Toilets', '#7FD6E8'], shop: ['Supermarkets', '#9BE08A'], health: ['Pharmacy and health', '#FF8FA0'], play: ['Playgrounds', '#E6A6FF'], water: ['Drinking water', '#6FC3FF'], atm: ['Cash and banks', '#C9E27A'], more: ['More', '#D9DED2'] };
const MORE = ['dump', 'info', 'police', 'defib', 'ev'];
const SPEED = { ground: ['The grounds', 'green'], partner: ['Club partners', 'amber'], spot: ['Classic week', 'red'] };
const GROUNDS = matchMedia('(max-width: 640px)').matches ? [[-38.38875, 142.5788], [-38.3851, 142.5845]] : [[-38.38895, 142.5776], [-38.38465, 142.5859]];
const pairs = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };

export async function start() {
  const L = window.L, [g, town, part] = await Promise.all([get('data/grounds.json'), get('data/town.json'), get('data/partners.json')]);
  const map = L.map('map', { preferCanvas: true, minZoom: 12, maxZoom: 19, zoomSnap: .25, wheelPxPerZoomLevel: 110, maxBounds: [[-38.45, 142.40], [-38.33, 142.65]], maxBoundsViscosity: .8, zoomControl: false, scrollWheelZoom: false });
  L.control.zoom({ position: 'bottomright' }).addTo(map); map.attributionControl.setPrefix(false).addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
  map.once('focus click', () => map.scrollWheelZoom.enable());
  const pane = (n, z) => { map.createPane(n).style.zIndex = z; return L.canvas({ pane: n, padding: .4 }); };
  const base = pane('base', 210), ground = pane('ground', 220), dots = pane('dots', 410);
  const poly = (pts, color, o = {}) => L.polygon(pts, { renderer: ground, pane: 'ground', stroke: false, fillColor: color, fillOpacity: 1, interactive: false, ...o }).addTo(map);
  // town
  L.polygon(pairs(town.sea), { renderer: base, pane: 'base', stroke: false, fillColor: '#0E262E', fillOpacity: 1, interactive: false }).addTo(map);
  const ROAD = { 8: ['#6d7f80', 1.2, .9], 7: ['#3f8290', 1.5, 2], 3: ['#3e6066', 1, 1.5], 2: ['#6f8c8c', 1.6, 2], 1: ['#d8b56e', 2.6, 3] }, lines = [];
  for (const k of [7, 8, 3, 2, 1]) lines.push([k, L.polyline((town.lines[k] || []).map(pairs), { renderer: base, pane: 'base', color: ROAD[k][0], weight: 1, interactive: false, smoothFactor: 1.2, dashArray: k === 8 ? '6 4' : null }).addTo(map)]);
  // the grounds
  poly(g.site, '#1D4037'); poly(g.park, '#295A42');
  const gl = [], line = (pts, color, m, o) => { const l = L.polyline(pts, { renderer: ground, pane: 'ground', color, weight: 1, smoothFactor: .6, interactive: false, lineCap: 'round', lineJoin: 'round', ...o }).addTo(map); gl.push([l, m]); return l; };
  line(g.highway, '#d8b56e', 11); line(g.rail, '#6d7f80', 2.5, { dashArray: '10 7' });
  g.roads.forEach((r) => line(r, '#7e8d84', 5));
  const smooth = (p) => { for (let k = 0; k < 3; k++) { const o = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } p = o; } return p; };
  const oval = smooth(g.track); oval.push(oval[0]);
  line(oval, '#f3ead2', 20); line(g.chute, '#a9a79a', 9); line(oval, '#9A4B28', 17);
  g.buildings.forEach((b) => poly(b.p, '#C9CFC6', { stroke: true, color: '#0B181C', weight: 1 }));
  const mpp = () => 40075016.7 * Math.cos(-38.387 * Math.PI / 180) / (256 * 2 ** map.getZoom());
  const weigh = () => { const z = map.getZoom(), m = mpp(); for (const [k, l] of lines) l.setStyle({ weight: Math.max(ROAD[k][1] * (z < 14 ? .75 : 1), (k === 1 ? 10 : k === 2 ? 7 : k === 3 ? 5.5 : k === 7 ? 6 : 2) / m) }); for (const [l, w] of gl) l.setStyle({ weight: Math.max(1.2, w / m) }); map.getContainer().dataset.near = z >= 16; };

  // pins
  const layers = {}, pins = new Map(), dirs = (at) => `<a href="https://www.google.com/maps/dir/?api=1&destination=${at[0]},${at[1]}">Directions</a>`;
  const icon = (c, s) => L.divIcon({ className: '', html: `<i class="pin pin-${c}"></i>`, iconSize: [s, s] });
  const pin = (lay, p, cls, size, tag, extra = '') => {
    const m = L.marker(p.at, { icon: icon(cls, size), title: p.n, alt: p.n, riseOnHover: true, zIndexOffset: cls === 'partner' ? 500 : 0 }).bindPopup(`<b>${esc(p.n)}</b>${extra}<p>${esc(p.d)}</p>${dirs(p.at)}`);
    m.bindTooltip(esc(p.n), { permanent: true, ...(p.id === 'entry-east' ? { direction: 'top', offset: [0, -12] } : { direction: 'right', offset: [size / 2 + 2, 0] }), className: `tag tag-${cls}` });
    (layers[lay] ||= L.layerGroup()).addLayer(m); pins.set(p.id, { m, lay, p, tag });
  };
  g.places.forEach((p) => pin('ground', p, p.k, p.k === 'track' ? 24 : 18, 15.8));
  part.partners.filter((p) => p.at).forEach((p) => pin('partner', p, 'partner', 20, 12, '<em>Premier Speedway partner</em>'));
  part.spots.forEach((p) => pin('spot', p, 'spot', 20, 13));
  const home = L.marker(g.centre, { icon: icon('track', 26), title: 'Premier Speedway', alt: 'Premier Speedway' }).bindTooltip('Premier Speedway', { permanent: true, direction: 'top', offset: [0, -14], className: 'tag' }).on('click', () => view('grounds'));
  const byCat = {};
  for (const p of town.places) { const k = MORE.includes(p.c) ? 'more' : p.c; (byCat[k] ||= []).push(p); }
  for (const [k, ps] of Object.entries(byCat)) {
    if (!TOWN[k]) continue; layers[k] = L.layerGroup();
    for (const p of ps) { const at = [p.a, p.o], kind = town.labels[p.c]; p.m = L.circleMarker(at, { renderer: dots, pane: 'dots', radius: 7, color: '#0B181C', weight: 1.5, fillColor: TOWN[k][1], fillOpacity: 1 }).bindPopup(`<b>${esc(p.n)}</b>${p.n === kind ? '' : `<p>${esc(kind)}</p>`}${p.d ? `<p>${esc(p.d)}</p>` : ''}${p.h ? `<p>Hours listed on OpenStreetMap: ${esc(p.h)}</p>` : ''}${dirs(at)}`).addTo(layers[k]); }
  }
  for (const [n, la, lo, c] of [['Warrnambool', -38.3685, 142.497], ['Allansford', -38.3845, 142.5975], ['Dennington', -38.3585, 142.4455], ['Lady Bay', -38.4035, 142.4905, 'lbl-sea'], ['Southern Ocean', -38.4165, 142.47, 'lbl-sea'], ['Hopkins River', -38.3965, 142.549, 'lbl-sea']]) L.marker([la, lo], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: `<span class="lbl ${c || ''}">${n}</span>`, iconSize: [110, 16] }) }).addTo(map);

  const on = new Set(['ground', 'partner', 'spot', 'fuel', 'toilets', 'stay']);
  function show() {
    const z = map.getZoom(), near = z >= 15;
    for (const [k, l] of Object.entries(layers)) { const want = on.has(k) && (k !== 'ground' || near); if (want !== map.hasLayer(l)) want ? l.addTo(map) : l.remove(); }
    if (near === map.hasLayer(home)) near ? home.remove() : home.addTo(map);
    // names only where there is room: show a tag unless it would sit on one already shown
    const taken = [];
    for (const { m, tag } of [...pins.values()].sort((a, b) => (b.lay === 'partner') - (a.lay === 'partner'))) {
      const t = m.getTooltip(), el = t?.getElement(); if (!el || !map.hasLayer(m)) continue;
      let ok = z >= tag; el.style.display = '';
      if (ok) { const r = el.getBoundingClientRect(), hit = taken.some((q) => r.left < q.right + 3 && r.right > q.left - 3 && r.top < q.bottom + 1 && r.bottom > q.top - 1); if (hit) ok = false; else taken.push(r); }
      el.style.display = ok ? '' : 'none';
    }
    for (const b of document.querySelectorAll('.mapkeys .lamp')) b.setAttribute('aria-pressed', on.has(b.dataset.k));
    document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.view === 'grounds') === (near && map.getBounds().contains(g.centre))));
    if ($('#asList').open) list();
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const view = (v) => map.flyToBounds(v === 'grounds' ? GROUNDS : [[-38.398, 142.45], [-38.364, 142.596]], { animate: !calm, duration: 1.1, padding: [10, 10] });
  const key = (k, [n, c], count) => `<button type="button" class="lamp${SPEED[k] ? ` lamp-${c}` : ''}"${SPEED[k] ? '' : ` style="--c:${c}"`} data-k="${k}"><i></i><span>${n}</span><small>${count}</small></button>`;
  $('#layS').innerHTML = Object.entries(SPEED).map(([k, v]) => key(k, v, [...pins.values()].filter((p) => p.lay === k).length)).join('');
  $('#layT').innerHTML = Object.entries(TOWN).filter(([k]) => byCat[k]).map(([k, v]) => key(k, v, byCat[k].length)).join('');
  $('.mapkeys').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.view) return view(b.dataset.view);
    const k = b.dataset.k; on.has(k) ? on.delete(k) : on.add(k);
    if (on.has(k) && k === 'ground' && map.getZoom() < 15) view('grounds'); else if (on.has(k) && k !== 'ground' && map.getZoom() > 15.5) view('town');
    show();
  });
  function list() {
    const sec = (n, items) => (items.length ? `<h3>${n}</h3><ul>${items.join('')}</ul>` : '');
    $('#mapList').innerHTML = Object.entries(SPEED).filter(([k]) => on.has(k)).map(([k, v]) => sec(v[0], [...pins].filter(([, p]) => p.lay === k).map(([id, p]) => `<li><button type="button" class="inline" data-pin="${id}">${esc(p.p.n)}</button><span>${esc(p.p.d)}</span></li>`))).join('')
      + Object.entries(TOWN).filter(([k]) => on.has(k) && byCat[k]).map(([k, v]) => sec(v[0], byCat[k].map((p) => `<li>${esc(p.n)}<span>${esc([p.n === town.labels[p.c] ? '' : p.d, p.h].filter(Boolean).join('. '))}</span></li>`))).join('');
  }
  $('#asList').addEventListener('toggle', () => { if ($('#asList').open) list(); });
  $('#townDate').textContent = `Town places last updated ${new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(town.updated))}.`;
  map.fitBounds(GROUNDS, { padding: [10, 10] });
  map.on('zoomend', weigh); map.on('zoomend moveend', show); weigh(); show();
  return {
    go(id) { const p = pins.get(id); if (!p) return; on.add(p.lay); map.setView(p.p.at, p.lay === 'ground' ? 18 : 15, { animate: !calm }); show(); p.m.openPopup(); },
    only(k) { for (const t of Object.keys(TOWN)) on.delete(t); on.add(k); view('town'); show(); },
  };
}
