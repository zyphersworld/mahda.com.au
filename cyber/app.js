/* Australian Cyber Watch — mahda.com.au/cyber/
   Static and dependency-free. data/feed.json is rebuilt by a GitHub Action about
   every 30 minutes; this page re-checks it every 2 minutes while open.
   Three depths (Simple / Detailed / Technical) and three places
   (Australia > state > council) decide how much is shown. */
(() => {
  'use strict';
  const POLL_MS = 60 * 1000, LIVE = 'https://raw.githubusercontent.com/zyphersworld/mahda.com.au/cyber-live/feed.json', DAY = 864e5, VB = [0, 0, 760, 700];
  const STATES = {
    NSW: { n: 'New South Wales', police: 'https://www.police.nsw.gov.au/', privacy: ['Information and Privacy Commission NSW', 'https://www.ipc.nsw.gov.au/data-breach-support'] },
    VIC: { n: 'Victoria', police: 'https://www.police.vic.gov.au/', privacy: ['Office of the Victorian Information Commissioner', 'https://ovic.vic.gov.au/'] },
    QLD: { n: 'Queensland', police: 'https://www.police.qld.gov.au/', privacy: ['Office of the Information Commissioner Queensland', 'https://www.oic.qld.gov.au/'] },
    SA:  { n: 'South Australia', police: 'https://www.police.sa.gov.au/' },
    WA:  { n: 'Western Australia', police: 'https://www.police.wa.gov.au/' },
    TAS: { n: 'Tasmania', police: 'https://www.police.tas.gov.au/' },
    NT:  { n: 'Northern Territory', police: 'https://pfes.nt.gov.au/' },
    ACT: { n: 'Australian Capital Territory', police: 'https://www.police.act.gov.au/' },
  };
  const CAT = { all: 'All', attack: 'Attacks', breach: 'Breaches', ransomware: 'Ransomware', ai: 'AI', scam: 'Scams', vuln: 'Vulnerabilities', outage: 'Outages', advisory: 'Official alerts' };
  const LEVELS = [null,
    { w: 'Normal', c: 'var(--ok)', s: 'Things are fairly quiet. Normal care is enough.' },
    { w: 'Be careful', c: 'var(--warn)', s: 'There is more scam and hacking news than usual.' },
    { w: 'Extra care', c: 'var(--high)', s: 'Several big hacks are in the news.' },
    { w: 'High alert', c: 'var(--crit)', s: 'Australia is in a serious wave of cyber attacks.' }];

  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safe = u => /^https:\/\//.test(u || '') ? u : '#';
  const slug = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const host = u => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return ''; } };
  const short = n => n.split(' – ')[0].replace(/\s*\(.*\)$/, '');
  const ago = ts => { const m = Math.round((Date.now() - ts) / 6e4); if (m < 1) return 'just now'; if (m < 60) return m + 'm ago'; const h = Math.round(m / 60); if (h < 48) return h + 'h ago'; return Math.round(h / 24) + 'd ago'; };
  const within = (x, d) => Date.now() - x.ts < d * DAY;
  const listJoin = a => a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const kindOf = x => x.kind || (x.official ? 'official' : 'news');
  // Google Analytics (G-ZGWXJJ83MP is loaded in index.html). Search text is cut to 60 characters.
  const track = (name, params = {}) => { try { if (typeof window.gtag === 'function') window.gtag('event', name, params); } catch {} };
  const debounced = {}; const trackLater = (key, name, params) => { clearTimeout(debounced[key]); debounced[key] = setTimeout(() => track(name, params), 1500); };

  let COUNCILS = {}, FEED = { items: [], sources: [] }, LGAS = {}, SVC = { groups: [] }, INC = { items: [] }, MAP = {};
  const view = { town: null, tab: sessionStorage.getItem('cw-tab') || 'overview', depth: +(localStorage.getItem('cw-depth') || 1), state: null, lga: null, cat: 'all', q: '', limit: 20, svcq: '', rawq: '' };
  let PC = null, pcLoad = null;
  let revealNext = false, vbNow = VB.slice(), vbAnim = 0, vbTarget = VB.slice(), freeK = 1, lpList = [];
  const SHAPES = {}, shapeLoad = {}, TOWNS = {}, LIST = {}; let DIRS = {};   // council outlines per state, loaded when a state is opened

  /* ---------- routing: #/vic/warrnambool ---------- */
  function readHash() {
    const [, st, lg] = location.hash.split('/');
    const S = (st || '').toUpperCase();
    view.state = STATES[S] ? S : null;
    view.lga = view.state && lg ? [...(LGAS[view.state] || []), ...Object.keys(SHAPES[view.state] || {})].find(n => slug(n) === lg) || null : null;
    const tw = location.hash.split('/')[3];
    view.town = view.lga && tw ? (townsOf(view.state, view.lga).find(t => slug(t.n) === tw) || null) : null;
  }
  const go = (st, lga, town) => { location.hash = st ? '/' + st.toLowerCase() + (lga ? '/' + slug(lga) + (town ? '/' + slug(town) : '') : '') : '/'; };
  const listed = (st, lga) => ((LIST[st] || {}).councils || {})[lga] || null;
  const local = (st, lga) => ((TOWNS[st] || {}).councils || {})[lga] || { towns: [], places: [] };
  const townsOf = (st, lga) => local(st, lga).towns;

  /* ---------- data ---------- */
  // Newest of the live branch copy (rebuilt about every 2 minutes) and the site copy.
  async function getFeed() {
    const opts = { cache: 'no-store' };
    const [a, b] = await Promise.allSettled([
      fetch(LIVE + '?t=' + Date.now(), opts).then(r => r.ok ? r.json() : Promise.reject(r.status)),
      fetch('data/feed.json?t=' + Date.now(), opts).then(r => r.ok ? r.json() : Promise.reject(r.status))]);
    const ok = [a, b].filter(x => x.status === 'fulfilled' && x.value && x.value.items).map(x => x.value);
    if (!ok.length) throw new Error('feed unavailable');
    ok.sort((x, y) => Date.parse(y.updated || 0) - Date.parse(x.updated || 0));
    ok[0]._via = ok[0] === (a.value || null) ? 'live' : 'site';
    return ok[0];
  }
  const getJSON = async p => { const r = await fetch(p + (p.includes('feed') ? '?t=' + Date.now() : ''), { cache: 'no-store' }); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); };
  async function load(first) {
    try {
      if (first) {
        [FEED, LGAS, SVC, INC, MAP] = await Promise.all([getFeed(), ...['data/lgas.json', 'data/services.json', 'data/incidents.json', 'data/map.json'].map(getJSON)]);
        getJSON('data/councils.json').then(j => { COUNCILS = j.councils || {}; if (view.lga) renderScope(); }).catch(() => {});
        getJSON('data/directories.json').then(j => { DIRS = j.directories || {}; if (view.lga) renderScope(); }).catch(() => {});
        drawMap(); setupPanZoom(); readHash(); setDepth(view.depth, true); setTab(view.tab, true); render(); zoomTo(true);
      } else {
        const f = await getFeed();
        if (f.updated !== FEED.updated) { FEED = f; render(); }
      }
    } catch (e) { $('#updated').textContent = 'could not load data'; console.error(e); }
  }

  /* ---------- scope helpers ---------- */
  const inState = (x, s) => (x.states || []).includes(s);
  const inLga = (x, s, l) => (x.councils || []).some(c => c.n === l && c.s === s);
  function scoped(items) {
    if (!view.state) return items;
    return items.filter(x => view.lga ? inLga(x, view.state, view.lga) : inState(x, view.state));
  }
  function levelOf(items) {
    const score = items.filter(x => within(x, 3)).reduce((a, x) => a + (x.sev || 1), 0);
    return score >= 120 ? 4 : score >= 50 ? 3 : score >= 15 ? 2 : 1;
  }
  function topOrgs(items, n) {
    const c = new Map();
    for (const i of INC.items || []) if (within({ ts: Date.parse(i.date) }, 10)) c.set(i.org.replace(/\s*\(.*\)$/, ''), 5);
    for (const x of items.filter(x => within(x, 7))) for (const o of x.orgs || []) {
      const k = short(o); if (/ReportCyber|Scamwatch|IDCARE|OAIC|Pwned|Equifax|Experian|illion|myGov|IDMatch/.test(k)) continue;
      c.set(k, (c.get(k) || 0) + 1);
    }
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(e => e[0]);
  }

  /* ---------- render all ---------- */
  function render() {
    $('#updated').textContent = FEED.updated ? 'updated ' + ago(Date.parse(FEED.updated)) : '—';
    const inc = (INC.items || []).filter(i => !view.state || i.states.includes('ALL') || i.states.includes(view.state));
    $('#b-incidents').textContent = inc.length || '';
    $('#b-feed').textContent = scoped(FEED.items || []).filter(x => within(x, 1)).length || '';
    const pill = $('#place-pill'); pill.hidden = !view.state; pill.textContent = view.town ? view.town.n : view.lga || (view.state ? STATES[view.state].n : '');
    renderTicker(); renderHero(); paintMap(); ensureShapes(); renderCrumbs(); renderScope(); renderIncidents();
    renderServices(); renderWatch(); renderChips(); renderFeed(); renderAI();
    if (view.depth === 3) renderTech();
  }

  function renderTicker() {
    const items = (FEED.items || []).filter(x => kindOf(x) !== 'social').slice(0, 18);
    const html = items.map(x => `<a href="${esc(safe(x.url))}" target="_blank" rel="noopener nofollow">${esc(x.t)}</a>`).join('');
    const tr = $('#ticker'); if (tr.dataset.h !== html) { tr.innerHTML = html; tr.dataset.h = html; }
  }

  function renderHero() {
    const all = FEED.items || [];
    const items = scoped(all);
    const lv = levelOf(view.state ? items : all);
    const L = LEVELS[view.state && lv < levelOf(all) ? Math.max(lv, 1) : lv];
    $('#where').textContent = view.town ? view.town.n : view.lga || (view.state ? STATES[view.state].n : 'Australia');
    $('#level-word').textContent = L.w; $('#level-word').style.color = L.c;
    const fg = $('#g-fg'); fg.style.stroke = L.c; requestAnimationFrame(() => { fg.style.strokeDashoffset = String(157 - 157 * (lv / 4)); });
    const orgs = topOrgs(all, 3);
    let txt = esc(L.s);
    if (orgs.length) txt += ` This week, criminals broke into <strong>${esc(listJoin(orgs))}</strong>.`;
    txt += ' Scammers may now use stolen names, emails and phone numbers to send messages that look real.';
    if (view.lga) txt = `Nothing in the news names <strong>${esc(view.lga)}</strong> right now. ` + 'The biggest risk is still the national wave of hacks, so watch for fake messages.';
    else if (view.state) { const n = items.filter(x => within(x, 7)).length; txt = `<strong>${n}</strong> report${n === 1 ? '' : 's'} mention ${esc(STATES[view.state].n)} this week. ` + txt; }
    $('#plain').innerHTML = txt;
  }

  /* ---------- map ---------- */
  function drawMap() {
    const g = $('#states'), lab = $('#labels');
    const order = ['WA', 'NT', 'SA', 'QLD', 'NSW', 'VIC', 'TAS', 'ACT'];
    g.innerHTML = order.map(s => `<path class="st" data-st="${s}" d="${MAP[s].d}" tabindex="0" role="button" aria-label="${esc(STATES[s].n)}"></path>`).join('');
    lab.innerHTML = order.filter(s => s !== 'ACT').map(s => { const [x, y] = MAP[s].c; return `<text class="st-label" data-st="${s}" x="${x}" y="${y}">${s}<tspan class="n" x="${x}" dy="16"></tspan></text>`; }).join('');
    const tip = $('#tip'), stage = $('.map-stage');
    g.addEventListener('pointermove', e => {
      const p = e.target.closest('.st'); if (!p) { tip.hidden = true; return; }
      const s = p.dataset.st, n = (FEED.items || []).filter(x => within(x, 7) && inState(x, s)).length;
      const r = stage.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(STATES[s].n)}</b>${n} report${n === 1 ? '' : 's'} this week`;
      tip.style.left = (e.clientX - r.left) + 'px'; tip.style.top = (e.clientY - r.top) + 'px'; tip.hidden = false;
    });
    g.addEventListener('pointerleave', () => { tip.hidden = true; });
    g.addEventListener('click', e => { const p = e.target.closest('.st'); if (p) go(p.dataset.st); });
    g.addEventListener('keydown', e => { const p = e.target.closest('.st'); if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(p.dataset.st); } });
    $('#map-back').addEventListener('click', () => view.town ? go(view.state, view.lga) : go(view.lga ? view.state : ''));
    const lg = $('#lgas');
    lg.addEventListener('pointermove', e => {
      const p = e.target.closest('.lga-shape'); if (!p) { tip.hidden = true; return; }
      const n = p.dataset.lga, k = (FEED.items || []).filter(x => inLga(x, view.state, n)).length, r = stage.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(n)}</b>${k ? `${k} report${k === 1 ? '' : 's'} name it · ` : ''}${n === view.lga ? 'Tap to see its local contacts' : 'Tap for its towns and local contacts'}`;
      tip.style.left = (e.clientX - r.left) + 'px'; tip.style.top = (e.clientY - r.top) + 'px'; tip.hidden = false;
    });
    lg.addEventListener('pointerleave', () => { tip.hidden = true; });
    lg.addEventListener('click', e => { const p = e.target.closest('.lga-shape'); if (p) { tip.hidden = true; revealNext = true; if (p.dataset.lga === view.lga && !view.town) revealContacts(); else go(view.state, p.dataset.lga); } });
    const tg = $('#towns');
    tg.addEventListener('pointermove', e => {
      const lp = e.target.closest('.lp,.lp-label');
      if (lp) { const q = lpList[+lp.dataset.pi]; if (!q) return; const r = stage.getBoundingClientRect(); tip.innerHTML = `<b>${esc(q.n)}</b>${esc(q.t)}${q.town && !view.town ? ` · ${esc(q.town)}` : ''}`; tip.style.left = (e.clientX - r.left) + 'px'; tip.style.top = (e.clientY - r.top) + 'px'; tip.hidden = false; return; }
      const p = e.target.closest('.town'); if (!p) { tip.hidden = true; return; }
      const t = townsOf(view.state, view.lga).find(x => x.n === p.dataset.town); if (!t) return;
      const k = local(view.state, view.lga).places.filter(x => x.town === t.n).length, r = stage.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(t.n)}</b>${t.pop ? `About ${t.pop.toLocaleString('en-AU')} people · ` : ''}${k ? `${k} local contact${k === 1 ? '' : 's'} · ` : ''}Tap to see what's there`;
      tip.style.left = (e.clientX - r.left) + 'px'; tip.style.top = (e.clientY - r.top) + 'px'; tip.hidden = false;
    });
    tg.addEventListener('pointerleave', () => { tip.hidden = true; });
    tg.addEventListener('click', e => { const lp = e.target.closest('.lp,.lp-label'); if (lp) { e.stopPropagation(); tip.hidden = true; showPlace(+lp.dataset.pi); return; } const p = e.target.closest('.town'); if (p) { e.stopPropagation(); tip.hidden = true; revealNext = true; if (view.town && view.town.n === p.dataset.town) revealContacts(); else go(view.state, view.lga, p.dataset.town); } });
    tg.addEventListener('keydown', e => { const lp = e.target.closest('.lp,.lp-label'); if (lp && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showPlace(+lp.dataset.pi); return; } const p = e.target.closest('.town'); if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(view.state, view.lga, p.dataset.town); } });
  }
  /* ---------- a local group or contact picked on the map: its details in a card on the map ---------- */
  function showPlace(i) {
    const q = lpList[i], stage = $('.map-stage'); if (!q) return;
    let card = $('#place-card');
    if (!card) {
      stage.insertAdjacentHTML('beforeend', '<div class="place-card" id="place-card" role="dialog" aria-label="Place details" hidden></div>'); card = $('#place-card');
      card.addEventListener('click', e => { if (e.target.closest('[data-close]')) { card.hidden = true; return; } const b = e.target.closest('[data-open-town]'); if (b) { card.hidden = true; revealNext = true; go(view.state, view.lga, b.dataset.openTown); } });
    }
    const goTown = q.town && !(view.town && view.town.n === q.town);
    card.innerHTML = `<button type="button" class="pc-x" data-close aria-label="Close">×</button><ul class="local">${placeHTML(q)}</ul>` +
      (goTown ? `<button type="button" class="pc-town" data-open-town="${esc(q.town)}">See everything in ${esc(q.town)} →</button>` : '');
    card.hidden = false;
    $('#see-contacts') && ($('#see-contacts').hidden = true);
    track('select_place', { state: view.state, council: view.lga || '(none)', town: q.town || '(none)', place: q.n.slice(0, 80) });
  }
  /* ---------- after a tap on the map, bring the local contacts into view ---------- */
  function revealContacts() {
    revealNext = false;
    const sc = $('#scope'); if (!sc) return;
    const h = [...sc.querySelectorAll('h4')].find(x => /^(Groups on|Local groups)/.test(x.textContent)); if (!h) return;
    const stacked = matchMedia('(max-width:760px)').matches;
    if (stacked) {
      // on phones the contacts sit below the map: offer a button rather than jumping the page away from the map
      const stage = $('.map-stage'); let pill = $('#see-contacts');
      if (!pill) { stage.insertAdjacentHTML('beforeend', '<button type="button" class="see-contacts" id="see-contacts"></button>'); pill = $('#see-contacts'); pill.addEventListener('click', () => { const t = [...$('#scope').querySelectorAll('h4')].find(x => /^(Groups on|Local groups)/.test(x.textContent)); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); pill.hidden = true; }); }
      pill.textContent = `See local contacts for ${view.town ? view.town.n : view.lga} ↓`; pill.hidden = false;
    } else if (sc.scrollHeight > sc.clientHeight + 4) {
      sc.scrollTo({ top: Math.max(0, h.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 10), behavior: 'smooth' });
    } else h.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    h.classList.remove('flash'); void h.offsetWidth; h.classList.add('flash');
  }
  /* ---------- free zoom and pan: wheel, drag, pinch, buttons ---------- */
  function setupPanZoom() {
    const svg = $('#map'), stage = $('.map-stage'), tip = $('#tip');
    stage.insertAdjacentHTML('beforeend', `<div class="map-zoom" role="group" aria-label="Zoom the map"><button type="button" data-z="in" aria-label="Zoom in" title="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out" title="Zoom out">−</button><button type="button" data-z="reset" aria-label="Reset the map view" title="Reset view">⟲</button></div><span class="map-zoom-hint" aria-hidden="true">Scroll or pinch to zoom · drag to move</span>`);
    let redraw = 0;
    const apply = () => {
      svg.setAttribute('viewBox', vbNow.map(v => v.toFixed(4)).join(' '));
      freeK = vbTarget[2] / vbNow[2];
      stage.classList.toggle('free', Math.abs(freeK - 1) > 0.02 || Math.abs(vbNow[0] - vbTarget[0]) > vbNow[2] * 0.02 || Math.abs(vbNow[1] - vbTarget[1]) > vbNow[3] * 0.02);
      if (!redraw) redraw = requestAnimationFrame(() => { redraw = 0; drawTowns(); });
    };
    const toUser = (cx, cy) => { const m = svg.getScreenCTM && svg.getScreenCTM(); if (!m || typeof DOMPoint === 'undefined') return { x: vbNow[0], y: vbNow[1] }; const p = new DOMPoint(cx, cy).matrixTransform(m.inverse()); return { x: p.x, y: p.y }; };
    const zoomAt = (k, cx, cy) => {
      cancelAnimationFrame(vbAnim);
      const minW = 0.04, maxW = VB[2] * 1.6, w = Math.min(maxW, Math.max(minW, vbNow[2] * k)); k = w / vbNow[2];
      const p = cx == null ? { x: vbNow[0] + vbNow[2] / 2, y: vbNow[1] + vbNow[3] / 2 } : toUser(cx, cy);
      vbNow = [p.x - (p.x - vbNow[0]) * k, p.y - (p.y - vbNow[1]) * k, vbNow[2] * k, vbNow[3] * k];
      apply();
    };
    svg.addEventListener('wheel', e => { e.preventDefault(); tip.hidden = true; zoomAt(Math.exp(Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? 0.05 : 0.0018)))), e.clientX, e.clientY); }, { passive: false });
    const pts = new Map(); let start = null, dragged = false, pinch = null;
    svg.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { start = { ...toUser(e.clientX, e.clientY), cx: e.clientX, cy: e.clientY }; dragged = false; }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; }
    });
    svg.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size >= 2 && pinch) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        zoomAt(pinch.d / d, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch.d = d; dragged = true; return;
      }
      if (!start) return;
      if (!dragged && Math.hypot(e.clientX - start.cx, e.clientY - start.cy) < (e.pointerType === 'touch' ? 12 : 6)) return;
      if (!dragged) { dragged = true; cancelAnimationFrame(vbAnim); try { svg.setPointerCapture(e.pointerId); } catch {} svg.classList.add('panning'); tip.hidden = true; }
      const p = toUser(e.clientX, e.clientY);
      vbNow = [vbNow[0] + start.x - p.x, vbNow[1] + start.y - p.y, vbNow[2], vbNow[3]];
      apply();
    });
    const end = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) { start = null; svg.classList.remove('panning'); } };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    // a drag shouldn't also count as a tap on a state, council or town
    svg.addEventListener('click', e => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
    stage.querySelector('.map-zoom').addEventListener('click', e => {
      const b = e.target.closest('[data-z]'); if (!b) return;
      if (b.dataset.z === 'reset') { zoomTo(false); track('map_zoom', { action: 'reset' }); return; }
      zoomAt(b.dataset.z === 'in' ? 0.6 : 1 / 0.6); track('map_zoom', { action: b.dataset.z });
    });
  }
  function ensureShapes() {
    const st = view.state;
    if (st && !TOWNS[st]) {
      TOWNS[st] = { councils: {}, loading: true };
      fetch(`data/towns/${st}.json`).then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(j => { TOWNS[st] = j; if (view.state === st) { if (!view.town && location.hash.split('/')[3]) readHash(); render(); zoomTo(false); } })
        .catch(() => { TOWNS[st] = { councils: {}, failed: true }; if (view.state === st && view.lga) renderScope(); });
    }
    if (st && !LIST[st]) {
      LIST[st] = { councils: {}, loading: true };
      fetch(`data/listings/${st}.json`).then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(j => { LIST[st] = j; if (view.state === st && view.lga) renderScope(); })
        .catch(() => { LIST[st] = { councils: {} }; });
    }
    if (st && !SHAPES[st] && !shapeLoad[st]) {
      shapeLoad[st] = fetch(`data/lga/${st}.json`).then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(j => { SHAPES[st] = j.lgas || {}; if (view.state === st) { if (!view.lga && location.hash.split('/')[2]) { readHash(); render(); } else drawLgas(); zoomTo(false); } })
        .catch(() => { SHAPES[st] = {}; });
    }
    drawLgas(); drawTowns();
  }
  function drawLgas() {
    const g = $('#lgas'), lab = $('#lga-label'), svg = $('#map');
    const st = view.state, S = st && SHAPES[st];
    if (!S || !Object.keys(S).length) { g.innerHTML = ''; lab.innerHTML = ''; g.dataset.st = ''; svg.classList.remove('zoom-lga'); return; }
    if (g.dataset.st !== st) {
      g.dataset.st = st;
      g.innerHTML = Object.entries(S).map(([n, x]) => `<path class="lga-shape" data-lga="${esc(n)}" d="${x.d}"></path>`).join('');
    }
    let on = null;
    for (const p of g.children) { const yes = p.dataset.lga === view.lga; p.classList.toggle('on', yes); if (yes) on = p; }
    if (on && on !== g.lastElementChild) g.appendChild(on);   // keep the picked outline on top
    const x = view.lga && S[view.lga];
    svg.classList.toggle('zoom-lga', !!x);
    svg.classList.toggle('zoom-state', !!st);
    if (!x || view.town) { lab.innerHTML = ''; return; }
    const [x0, y0, x1, y1] = x.b, fs = Math.max(x1 - x0, y1 - y0) / 11;
    lab.innerHTML = `<text class="lga-name" x="${((x0 + x1) / 2).toFixed(3)}" y="${(y0 - fs * 0.5).toFixed(3)}" style="font-size:${fs.toFixed(3)}px;stroke-width:${(fs / 4).toFixed(3)}px">${esc(view.lga)}</text>`;
  }
  // the area a town view shows: the town and the local contacts placed in it
  function townBox(t) {
    const pts = [[t.x, t.y], ...local(view.state, view.lga).places.filter(p => p.town === t.n).map(p => [p.x, p.y])];
    let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
    const m = Math.max(0.9, x1 - x0, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return [cx - m / 2, cy - m / 2, cx + m / 2, cy + m / 2];
  }
  function drawTowns() {
    const g = $('#towns');
    const cs = view.lga && SHAPES[view.state] && SHAPES[view.state][view.lga];
    const L = view.lga ? local(view.state, view.lga) : null;
    if (!cs || !L || !L.towns.length) { g.innerHTML = ''; lpList = []; return; }
    const t = view.town;
    // sizes are set in screen pixels, so labels stay readable and grow as you zoom in
    const svg = $('#map'), rc = svg.getBoundingClientRect(), pw = rc.width || 700, ph = rc.height || pw * VB[3] / VB[2];
    const vw = vbTarget[2] / Math.max(0.02, freeK), vh = vbTarget[3] / Math.max(0.02, freeK);
    const u = Math.max(vw / pw, vh / ph);                      // map units per screen pixel
    const grow = Math.min(1.6, Math.max(1, 1 + 0.25 * Math.log2(Math.max(1, freeK)))) * (pw < 520 ? 1.08 : 1);
    const PX = { city: 15, town: 13.5, village: 12, suburb: 12 }, RAD = { city: 6, town: 5, village: 3.6, suburb: 3.6 };
    const placed = [];                                          // label boxes already drawn, in map units
    const fits = (cx, cy, w, h) => { const b = [cx - w / 2, cy - h, cx + w / 2, cy]; if (placed.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return false; placed.push(b); return true; };
    const rank = { city: 0, town: 1, village: 2, suburb: 3 };
    const towns = L.towns.slice().sort((a, b2) => ((t && b2.n === t.n) - (t && a.n === t.n)) || (rank[a.k] - rank[b2.k]) || ((b2.pop || 0) - (a.pop || 0)));
    const parts = towns.map(x => {
      const on = t && x.n === t.n, r = (on ? 1.5 : 1) * RAD[x.k] * Math.sqrt(grow) * u;
      const fpx = (on ? 17 : PX[x.k]) * grow, fs = fpx * u, ly = x.y - r - fpx * 0.25 * u;
      const lab = fits(x.x, ly, (x.n.length * 0.56 * fpx + 6) * u, fpx * 1.05 * u);
      return { x, html: `<g class="town k-${x.k}${on ? ' on' : ''}" data-town="${esc(x.n)}" tabindex="0" role="button" aria-label="${esc(x.n)}">` +
        `<circle cx="${x.x}" cy="${x.y}" r="${r.toFixed(5)}" style="stroke-width:${(r / 3).toFixed(5)}"></circle>` +
        (lab ? `<text x="${x.x}" y="${ly.toFixed(5)}" style="font-size:${fs.toFixed(5)}px;stroke-width:${(fpx * 0.28 * u).toFixed(5)}px">${esc(x.n)}</text>` : '') + '</g>' };
    });
    const order = new Map(L.towns.map((x, i) => [x.n, i]));
    let h = parts.sort((a, b2) => order.get(a.x.n) - order.get(b2.x.n)).map(p => p.html).join('');
    lpList = [];
    if (t || freeK > 2.2) {
      const ps = lpList = t ? L.places.filter(p => p.town === t.n) : L.places, sz = 8 * Math.sqrt(grow) * u;
      const showNames = t ? freeK >= 1 : freeK > 4.5, fpx = 11.5 * grow, fs = fpx * u;
      h += ps.map((p, i) => {
        const lab = showNames && fits(p.x, p.y + sz / 2 + fpx * 1.05 * u, (Math.min(p.n.length, 34) * 0.55 * fpx + 6) * u, fpx * 1.05 * u);
        const nm = p.n.length > 34 ? p.n.slice(0, 32) + '…' : p.n;
        return `<rect class="lp" data-pi="${i}" role="button" tabindex="0" aria-label="${esc(p.n)}" x="${(p.x - sz / 2).toFixed(5)}" y="${(p.y - sz / 2).toFixed(5)}" width="${sz.toFixed(5)}" height="${sz.toFixed(5)}" rx="${(sz / 4).toFixed(5)}" style="stroke-width:${(sz / 5).toFixed(5)}"><title>${esc(p.n)} (${esc(p.t)})</title></rect>` +
          (lab ? `<text class="lp-label" data-pi="${i}" role="button" tabindex="0" x="${p.x}" y="${(p.y + sz / 2 + fpx * 0.95 * u).toFixed(5)}" style="font-size:${fs.toFixed(5)}px;stroke-width:${(fpx * 0.28 * u).toFixed(5)}px">${esc(nm)}</text>` : '');
      }).join('');
    }
    g.innerHTML = h;
  }
  function paintMap() {
    const wk = (FEED.items || []).filter(x => within(x, 7));
    const counts = Object.fromEntries(Object.keys(STATES).map(s => [s, wk.filter(x => inState(x, s)).length]));
    const max = Math.max(1, ...Object.values(counts));
    for (const p of $$('.st')) {
      const s = p.dataset.st, a = counts[s] / max;
      p.style.fill = `color-mix(in srgb, var(--crit) ${Math.round(8 + a * 62)}%, var(--panel2))`;
      p.classList.toggle('sel', view.state === s);
      p.classList.toggle('dim', !!view.state && view.state !== s);
    }
    for (const t of $$('.st-label')) { t.querySelector('.n').textContent = counts[t.dataset.st] || ''; t.classList.toggle('dim', !!view.state && view.state !== t.dataset.st); }
    const hot = Object.entries(counts).filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
    $('#pings').innerHTML = view.state ? '' : hot.map(([s], i) => { const [x, y] = MAP[s].c; return `<circle class="ping" cx="${x}" cy="${y - 26}" r="4"/><circle class="ping-ring" cx="${x}" cy="${y - 26}" r="6" style="animation-delay:${i * .6}s"/>`; }).join('');
    $('#map-back').hidden = !view.state;
    $('#map-back').textContent = view.town ? `← All of ${view.lga}` : view.lga ? `← All of ${STATES[view.state].n}` : '← All of Australia';
  }
  function zoomTo(instant) {
    let target = VB;
    const cs = view.lga && SHAPES[view.state] && SHAPES[view.state][view.lga];
    if (cs) {
      let [x0, y0, x1, y1] = view.town ? townBox(view.town) : cs.b, w = Math.max(x1 - x0, 0.4), h = Math.max(y1 - y0, 0.4);
      const pad = Math.max(w, h) * 0.32;
      let x = (x0 + x1) / 2 - w / 2 - pad, y = (y0 + y1) / 2 - h / 2 - pad * 1.25; w += pad * 2; h += pad * 2.25;
      const ar = VB[2] / VB[3];
      if (w / h > ar) { const nh = w / ar; y -= (nh - h) / 2; h = nh; } else { const nw = h * ar; x -= (nw - w) / 2; w = nw; }
      target = [x, y, w, h];
    } else if (view.state) {
      let [x, y, w, h] = MAP[view.state].bbox;
      const pad = Math.max(w, h) * (view.state === 'ACT' ? 1.6 : 0.22);
      x -= pad; y -= pad; w += pad * 2; h += pad * 2;
      const ar = VB[2] / VB[3];
      if (w / h > ar) { const nh = w / ar; y -= (nh - h) / 2; h = nh; } else { const nw = h * ar; x -= (nw - w) / 2; w = nw; }
      target = [x, y, w, h];
    }
    vbTarget = target.slice(); freeK = 1; $('.map-stage').classList.remove('free');
    drawTowns();
    const svg = $('#map'), from = vbNow.slice(), t0 = performance.now(), dur = instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 850;
    cancelAnimationFrame(vbAnim);
    const step = t => {
      const k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 4);
      vbNow = from.map((v, i) => v + (target[i] - v) * e);
      svg.setAttribute('viewBox', vbNow.map(v => v.toFixed(3)).join(' '));
      if (k < 1) vbAnim = requestAnimationFrame(step);
    };
    vbAnim = requestAnimationFrame(step);
  }

  function renderCrumbs() {
    const c = [`<button class="crumb" data-go="">Australia</button>`];
    if (view.state) c.push(`<span class="sep">›</span><button class="crumb" data-go="${view.state}">${esc(STATES[view.state].n)}</button>`);
    if (view.lga) c.push(view.town ? `<span class="sep">›</span><button class="crumb" data-go="${view.state}" data-lga="${esc(view.lga)}">${esc(view.lga)}</button><span class="sep">›</span><span class="crumb">${esc(view.town.n)}</span>` : `<span class="sep">›</span><span class="crumb">${esc(view.lga)}</span>`);
    $('#crumbs').innerHTML = c.join('');
  }

  /* ---------- feed item templates ---------- */
  function item(x) {
    const tags = (x.cats || []).filter(c => c !== 'general' && CAT[c]).slice(0, 3).map(c => `<span class="tag ${c}">${esc(CAT[c])}</span>`).join('');
    const st = (x.states || []).map(s => `<span class="tag">${s}</span>`).join('');
    const cn = (x.councils || []).map(c => `<span class="tag">${esc(c.n)}</span>`).join('');
    const k = kindOf(x);
    return `<li class="s${x.sev || 1}"><div><a class="t" href="${esc(safe(x.url))}" target="_blank" rel="noopener nofollow">${k === 'video' ? '▶ ' : ''}${esc(x.t)}</a>
      <div class="meta">${k === 'official' ? '<span class="tag official">Official</span>' : k === 'claim' ? '<span class="tag claim">Hacker claim, not confirmed</span>' : ''}<span>${esc(x.pub)}</span><span>· ${ago(x.ts)}</span>${tags}${st}${cn}</div></div></li>`;
  }
  const list = (items, empty) => items.length ? items.map(item).join('') : `<li class="empty">${esc(empty)}</li>`;
  const stat = (n, label) => `<div class="stat"><b data-count="${n}">0</b><span>${esc(label)}</span></div>`;
  function countUp(root) {
    for (const el of root.querySelectorAll('[data-count]')) {
      const end = +el.dataset.count, t0 = performance.now();
      const f = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); };
      requestAnimationFrame(f);
    }
  }
  function stateLinks(s) {
    const S = STATES[s];
    const rows = SVC.groups.flatMap(g => g.items).filter(i => (i.s || []).includes(s)).map(i => [i.n, i.u, i.d]);
    rows.push([S.n + ' Police', S.police, 'Non-urgent help. Report cybercrime at ReportCyber.']);
    if (S.privacy) rows.push([S.privacy[0], S.privacy[1], 'Privacy complaints about state agencies.']);
    return `<ul class="links">${rows.map(([n, u, d]) => `<li><a href="${esc(safe(u))}" target="_blank" rel="noopener">${esc(n)}<small>${esc(d)}</small></a></li>`).join('')}</ul>`;
  }
  // Council and community contacts for the council view. All links checked by hand
  // except council websites, which come from Wikidata (cyber/data/councils.json).
  const STATE_COUNCILS = {
    NSW: ['Office of Local Government – find your council', 'https://www.olg.nsw.gov.au/public/find-my-council/'],
    VIC: ['Know Your Council (Victorian Government)', 'https://www.vic.gov.au/know-your-council'],
    QLD: ['Your local council (Queensland Government)', 'https://www.qld.gov.au/about/contact-government/contacts/your-local-council'],
    SA: ['Find your council (SA Local Government)', 'https://www.localcouncils.sa.gov.au/get-involved/find-your-council'],
    WA: ['My council (WA Government)', 'https://www.wa.gov.au/organisation/local-government/my-council'],
    TAS: ['Find your local council (Tasmanian Government)', 'https://www.dpac.tas.gov.au/divisions/local_government/council_directory'],
    NT: ['NT councils (Local Government Association of the NT)', 'https://lgant.asn.au/about/membership/'],
  };
  // one list of contacts, used by the council view and the help sheet PDF
  function councilRows(st, lga) {
    const c = (COUNCILS[st] || {})[lga], rows = [];
    if (st === 'ACT') rows.push({ n: 'Access Canberra', u: 'https://www.accesscanberra.act.gov.au/', d: 'The ACT Government runs local services in every district.' }, { n: 'Access Canberra', tel: '13 22 81', d: 'Rates, bins, roads and local services.' });
    else if (c) { rows.push({ n: `${lga} council website`, u: c.u, d: `${host(c.u)} · phone numbers, opening hours and how to report a problem`, primary: true }); if (c.ph) rows.push({ n: 'Call the council', tel: c.ph, d: 'Main switchboard.' }); }
    else if (lga) rows.push({ n: `Find ${lga}'s website`, u: `https://duckduckgo.com/?q=${encodeURIComponent(lga + ' council site:gov.au')}`, d: 'A web search. Check the address ends in .gov.au.', search: true });
    const dir = ((DIRS || {})[st] || {})[lga];
    if (dir) rows.push({ n: `${lga} community directory`, u: dir.u, d: `The council's own list of local groups, clubs and services (${host(dir.u)}).` });
    if (st !== 'ACT' && STATE_COUNCILS[st]) rows.push({ n: STATE_COUNCILS[st][0], u: STATE_COUNCILS[st][1], d: 'The state list of every council and its contacts.' });
    return rows;
  }
  function communityRows(st) {
    const rows = [{ n: 'Be Connected (eSafety)', u: 'https://beconnected.esafety.gov.au/', d: 'Free lessons on staying safe online, and local places that help in person.' }];
    if (st === 'VIC') rows.push({ n: 'Find a neighbourhood house', u: 'https://www.nhvic.org.au/find-a-neighbourhood-house', d: 'Many run free computer and phone help sessions.' });
    rows.push({ n: 'Community legal centres', u: 'https://clcs.org.au/legal-help', d: 'Free legal help, including if a scam or breach has cost you money.' },
      { n: 'ReportCyber', u: 'https://www.cyber.gov.au/report-and-recover/report', d: 'Report a scam, hack or cybercrime to the Australian Cyber Security Centre.' },
      { n: 'Scamwatch', u: 'https://www.scamwatch.gov.au/report-a-scam', d: 'Report a scam and see what scams are going around.' },
      { n: 'IDCARE', tel: '1800 595 160', d: 'Free help if your identity or details were stolen.' },
      { n: 'Police Assistance Line', tel: '131 444', d: 'Non-urgent police help. In an emergency call 000.' },
      { n: 'Crime Stoppers', tel: '1800 333 000', d: 'Report information about a crime, without giving your name.' },
      { n: 'Lifeline', tel: '13 11 14', d: 'If a scam has left you upset or worried, someone will listen, any time.' });
    return rows;
  }
  const rowHTML = r => r.tel
    ? `<li><a href="tel:${r.tel.replace(/\s/g, '')}">${esc(r.n)} · ${esc(r.tel)}<small>${esc(r.d)}</small></a></li>`
    : `<li><a${r.primary ? ' class="primary"' : ''} href="${esc(safe(r.u))}" target="_blank" rel="noopener">${esc(r.n)}<small>${esc(r.d)}</small></a></li>`;
  function councilContacts(st, lga) {
    return `<h4>${st === 'ACT' ? 'Local services' : 'Your council'}</h4><ul class="links council">${councilRows(st, lga).map(rowHTML).join('')}</ul>` +
      `<h4>Community help</h4><ul class="links">${communityRows(st).map(rowHTML).join('')}</ul>`;
  }
  // local groups and contacts from OpenStreetMap: each with its source
  const KIND_ORDER = ['Neighbourhood house', 'Community centre', 'Library', "Men's shed", 'Service club', 'Community club', 'Food relief', 'Support service', 'Community hall', 'Police station', 'Council office'];
  const osmUrl = id => `https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[id[0]]}/${id.slice(1)}`;
  function placeHTML(p) {
    const name = p.web && /^https:/.test(p.web) ? `<a href="${esc(p.web)}" target="_blank" rel="noopener nofollow">${esc(p.n)}</a>` : esc(p.n);
    const bits = [];
    if (p.ph) bits.push(`<a href="tel:${esc(p.ph.replace(/[^\d+]/g, ''))}">${esc(p.ph)}</a>`);
    if (p.em) bits.push(`<a href="mailto:${esc(p.em)}">${esc(p.em)}</a>`);
    if (p.fb && /^https:/.test(p.fb)) bits.push(`<a href="${esc(p.fb)}" target="_blank" rel="noopener nofollow">Facebook</a>`);
    if (p.ig && /^https:/.test(p.ig)) bits.push(`<a href="${esc(p.ig)}" target="_blank" rel="noopener nofollow">Instagram</a>`);
    if (p.web && !/^https:/.test(p.web)) bits.push(esc(host(p.web)));
    bits.push(`<a class="src" href="${osmUrl(p.osm)}" target="_blank" rel="noopener nofollow" title="Where this came from">source</a>`);
    return `<li><span class="lp-name">${name}</span><span class="tag">${esc(p.t)}</span>${p.addr ? `<small>${esc(p.addr)}${p.town && !view.town ? '' : ''}</small>` : p.town && !view.town ? `<small>${esc(p.town)}</small>` : ''}<span class="lp-bits">${bits.join(' · ')}</span></li>`;
  }
  function localBlock(places, where, st) {
    const L = TOWNS[st] || {};
    if (L.loading) return `<h4>Local groups and contacts</h4><p class="small muted">Loading…</p>`;
    const sorted = places.slice().sort((a, b) => (KIND_ORDER.indexOf(a.t) - KIND_ORDER.indexOf(b.t)) || ((b.ph || b.web || b.fb ? 1 : 0) - (a.ph || a.web || a.fb ? 1 : 0)) || a.n.localeCompare(b.n));
    const q = encodeURIComponent(`${where} ${STATES[st] ? STATES[st].n : ''} community groups`);
    let h = `<h4>Local groups and contacts in ${esc(where)}</h4>`;
    if (!sorted.length) h += `<p class="small muted">${L.failed ? 'Local contacts could not be loaded just now.' : `No local groups or contacts for ${esc(where)} are recorded in OpenStreetMap yet. New ones are added every day.`}</p>`;
    else {
      const first = sorted.slice(0, 12), rest = sorted.slice(12);
      h += `<ul class="local">${first.map(placeHTML).join('')}</ul>`;
      if (rest.length) h += `<details class="more-local"><summary>Show ${rest.length} more</summary><ul class="local">${rest.map(placeHTML).join('')}</ul></details>`;
    }
    h += `<p class="small muted src-note">From OpenStreetMap, the open map anyone can edit${L.updated ? `, checked ${esc(new Date(L.updated).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }))}` : ''}. Details can be out of date, so check before you go.</p>`;
    h += `<h4>Find more</h4><ul class="links search-links">` +
      `<li><a href="https://duckduckgo.com/?q=${q}" target="_blank" rel="noopener">Search the web for groups in ${esc(where)}<small>A web search, not a checked list.</small></a></li>` +
      `<li><a href="https://www.facebook.com/search/groups/?q=${encodeURIComponent(where + ' ' + (st || ''))}" target="_blank" rel="noopener">Search Facebook groups for ${esc(where)}<small>Local community pages often live here. Check a page is genuine before sharing details.</small></a></li></ul>`;
    return h;
  }
  // groups listed on the council's own website, each linked to the council page it came from
  function listHTML(e) {
    const name = e.web && /^https:/.test(e.web) ? `<a href="${esc(e.web)}" target="_blank" rel="noopener nofollow">${esc(e.n)}</a>` : esc(e.n);
    const bits = [];
    if (e.ph) bits.push(`<a href="tel:${esc(e.ph.replace(/[^\d+]/g, ''))}">${esc(e.ph)}</a>`);
    if (e.em) bits.push(`<a href="mailto:${esc(e.em)}">${esc(e.em)}</a>`);
    if (e.fb && /^https:/.test(e.fb)) bits.push(`<a href="${esc(e.fb)}" target="_blank" rel="noopener nofollow">Facebook</a>`);
    if (e.ig && /^https:/.test(e.ig)) bits.push(`<a href="${esc(e.ig)}" target="_blank" rel="noopener nofollow">Instagram</a>`);
    if (e.held && /^https:/.test(e.u)) bits.push(`<a href="${esc(e.u)}" target="_blank" rel="noopener">${bits.length ? 'more contacts' : 'contact details'} on the council's page</a>`);
    else if (/^https:/.test(e.u)) bits.push(`<a class="src" href="${esc(e.u)}" target="_blank" rel="noopener" title="Where this came from">source</a>`);
    const tag = e.type || e.grp;
    return `<li><span class="lp-name">${name}</span>${tag ? `<span class="tag">${esc(tag)}</span>` : ''}${e.town && !view.town ? `<small>${esc(e.town)}</small>` : ''}<span class="lp-bits">${bits.join(' · ')}</span></li>`;
  }
  function listedBlock(st, lga, town) {
    const C = listed(st, lga), Lst = LIST[st] || {};
    if (!C) return '';
    const es = (town ? C.entries.filter(e => e.town === town) : C.entries).slice().sort((a, b) => (a.town ? 0 : 1) - (b.town ? 0 : 1) || (a.type || a.grp || '~').localeCompare(b.type || b.grp || '~') || a.n.localeCompare(b.n));
    const srcs = (C.sources || []).filter(x => /^https:/.test(x.u));
    const from = srcs.map(x => `<a href="${esc(x.u)}" target="_blank" rel="noopener">${esc(x.t)}</a>`).join(', ');
    if (town && !es.length) return '';
    let h = `<h4>Groups on ${esc(lga)} council's list${town ? ` in ${esc(town)}` : ''}${es.length ? ` · ${es.length}` : ''}</h4>`;
    if (!es.length) h += srcs.some(x => x.blocked)
      ? `<p class="small muted">${esc(lga)} council's website doesn't let automated tools read its ${from || 'directory'}, so it isn't copied here. Open it on the council's site instead.</p>`
      : `<p class="small muted placeholder">The council's list couldn't be read just now. It's checked again every day.</p>`;
    else {
      h += `<ul class="local listed">${es.slice(0, 12).map(listHTML).join('')}</ul>`;
      if (es.length > 12) h += `<details class="more-local"><summary>Show ${es.length - 12} more</summary><ul class="local listed">${es.slice(12).map(listHTML).join('')}</ul></details>`;
    }
    h += `<p class="small muted src-note">From the council's own website${from ? ` (${from})` : ''}${Lst.updated ? `, checked ${esc(new Date(Lst.updated).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }))}` : ''}. Contact people's names, home addresses and mobile numbers stay on the council's page.</p>`;
    return h;
  }
  const townsBlock = (st, lga) => {
    const ts = townsOf(st, lga), T = TOWNS[st] || {};
    if (!ts.length) return T.loading ? '' : `<h4>Towns and suburbs in ${esc(lga)}</h4><p class="small muted placeholder">Still being added. They'll appear here by themselves as the map data comes in.</p>`;
    return `<h4>Towns and places in ${esc(lga)} · ${ts.length}</h4><div class="lga-list towns">${ts.map(t => `<button class="lga k-${t.k}" data-go="${st}" data-lga="${esc(lga)}" data-town="${esc(t.n)}">${esc(t.n)}</button>`).join('')}</div>`;
  };
  const pdfBtn = where => `<button class="pdf-btn" data-pdf="1" type="button"><span aria-hidden="true">⤓</span> Download a help sheet for ${esc(where)} <small>PDF, made fresh with the latest news</small></button>`;
  function bars(pairs) {
    const max = Math.max(1, ...pairs.map(p => p[1]));
    return pairs.map(([k, v]) => `<div class="bar-row"><span>${esc(k)}</span><span class="tr"><span class="fl" data-w="${Math.round(v / max * 100)}"></span></span><span>${v}</span></div>`).join('');
  }
  const growBars = root => requestAnimationFrame(() => root.querySelectorAll('.fl').forEach(f => { f.style.width = f.dataset.w + '%'; }));

  /* ---------- scope panel (gets deeper with place and depth) ---------- */
  function renderScope() {
    const p = $('#scope'), all = FEED.items || [], D = view.depth;
    const key = `${view.state}|${view.lga}|${view.town ? view.town.n : ''}|${D}|${(TOWNS[view.state] || {}).updated || ''}|${(LIST[view.state] || {}).updated || ''}`;
    let h = '';
    if (!view.state) {
      const wk = all.filter(x => within(x, 7));
      h = `<span class="kick">Australia</span><h3 class="title">The national picture</h3>
        <p>Most attacks hit big companies and government services that people use everywhere. Pick a state on the map to see local news.</p>
        ${pdfBtn('Australia')}<h4>Find your council</h4>
        <input class="search lga-search" id="lga-q" type="search" inputmode="numeric" maxlength="4" placeholder="Type your postcode…" aria-label="Find your council by postcode">
        <div class="pc-result" id="pc-result" aria-live="polite"></div><div class="stats">${stat(all.filter(x => within(x, 1)).length, 'reports today')}${stat(wk.filter(x => (x.cats || []).some(c => /breach|attack|ransomware/.test(c))).length, 'hacks and breaches, 7 days')}${stat(all.filter(x => within(x, 14) && x.ai).length, 'AI threats, 14 days')}</div>`;
      if (D >= 2) h += `<h4>Most serious this week</h4><ol class="feed compact">${list(wk.slice().sort((a, b) => (b.sev - a.sev) || (b.ts - a.ts)).slice(0, 5), 'Nothing yet this week.')}</ol>`;
      if (D >= 3) h += `<h4>Reports by state · 7 days</h4><div class="bars">${bars(Object.keys(STATES).map(s => [s, wk.filter(x => inState(x, s)).length]).sort((a, b) => b[1] - a[1]))}</div>`;
    } else if (!view.lga) {
      const S = STATES[view.state], st = all.filter(x => inState(x, view.state)), lgas = LGAS[view.state] || [];
      const hot = new Set(all.flatMap(x => (x.councils || []).filter(c => c.s === view.state).map(c => c.n)));
      const isACT = view.state === 'ACT';
      h = `<span class="kick">${view.state}</span><h3 class="title">${esc(S.n)}</h3>
        <div class="stats">${stat(st.filter(x => within(x, 1)).length, 'reports today')}${stat(st.filter(x => within(x, 7)).length, 'this week')}${stat(hot.size, isACT ? 'districts named' : 'councils named')}</div>
        ${pdfBtn(S.n)}
        <h4>${isACT ? 'Find your district' : 'Find your council'}</h4>
        <input class="search lga-search" id="lga-q" type="search" placeholder="Type your ${isACT ? 'suburb district or postcode' : 'council or postcode'}…" aria-label="Find your council by name or postcode">
        <div class="pc-result" id="pc-result" aria-live="polite"></div>
        <div class="lga-list" id="lga-list">${lgas.map(n => `<button class="lga${hot.has(n) ? ' has' : ''}" data-go="${view.state}" data-lga="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
      if (D >= 2) h += `<h4>Latest in ${esc(S.n)}</h4><ol class="feed compact">${list(st.slice(0, 5), 'No reports name this state in the last 30 days.')}</ol><h4>State services and help</h4>${stateLinks(view.state)}`;
      if (D >= 3) {
        const wk = st.filter(x => within(x, 7)), cats = {};
        for (const x of wk) for (const c of x.cats || []) if (CAT[c]) cats[CAT[c]] = (cats[CAT[c]] || 0) + 1;
        h += `<h4>${view.state} by type · 7 days</h4><div class="bars">${bars(Object.entries(cats).sort((a, b) => b[1] - a[1]))}</div>
          <p class="small muted mono">Tagged when a headline matches the state name, its abbreviation or a major city, or names a council.</p>`;
      }
    } else if (view.town) {
      const S = STATES[view.state], t = view.town, L = local(view.state, view.lga);
      const re = new RegExp(`\\b${t.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      const news = all.filter(x => re.test(x.t) && (inState(x, view.state) || (x.states || []).length === 0)).slice(0, 6);
      const kinds = { city: 'City', town: 'Town', village: 'Village', suburb: 'Suburb' };
      h = `<span class="kick">${esc(view.lga)} · ${esc(S.n)}</span><h3 class="title">${esc(t.n)}</h3>
        <p>${kinds[t.k]} in ${esc(view.lga)}${t.pop ? `, home to about <b>${t.pop.toLocaleString('en-AU')}</b> people <span class="muted small">(${esc(t.popSrc)})</span>` : ''}.</p>
        <ul class="links">${t.wp ? `<li><a href="${esc(safe(t.wp))}" target="_blank" rel="noopener">About ${esc(t.n)} on Wikipedia<small>en.wikipedia.org</small></a></li>` : ''}${t.web && /^https:/.test(t.web) ? `<li><a href="${esc(t.web)}" target="_blank" rel="noopener nofollow">${esc(t.n)} community website<small>${esc(host(t.web))} · recorded in OpenStreetMap</small></a></li>` : ''}</ul>
        ${pdfBtn(t.n)}` + listedBlock(view.state, view.lga, t.n) + localBlock(L.places.filter(p => p.town === t.n), t.n, view.state) +
        `<h4>News mentioning ${esc(t.n)}</h4><ol class="feed compact">${list(news, `No current news mentions ${t.n}. That's good.`)}</ol>` +
        councilContacts(view.state, view.lga) + `<p class="small muted">Councils never text you a payment link. Pay rates and fines only through the council's own website.</p>`;
    } else {
      const S = STATES[view.state], mine = all.filter(x => inLga(x, view.state, view.lga)), isACT = view.state === 'ACT';
      const q = encodeURIComponent(`${view.lga} ${isACT ? 'ACT' : 'council'} site:gov.au`);
      h = `<span class="kick">${esc(S.n)}</span><h3 class="title">${esc(view.lga)}</h3>
        <p>${mine.length ? `${mine.length} report${mine.length === 1 ? ' names' : 's name'} this ${isACT ? 'district' : 'council'} in the last 30 days.` : `No news names this ${isACT ? 'district' : 'council'} right now. That's good.`} Local risks usually come from national companies and fake messages.</p>
        ${pdfBtn(view.lga)}` + townsBlock(view.state, view.lga) + listedBlock(view.state, view.lga) + councilContacts(view.state, view.lga) + localBlock(local(view.state, view.lga).places, view.lga, view.state) + `<p class="small muted">Councils never text you a payment link. Pay rates and fines only through the council's own website.</p>`;
      if (D >= 2) h += `<h4>Reports naming ${esc(view.lga)}</h4><ol class="feed compact">${list(mine.slice(0, 8), 'None in the last 30 days.')}</ol><h4>Latest in ${esc(S.n)}</h4><ol class="feed compact">${list(all.filter(x => inState(x, view.state)).slice(0, 4), 'No state reports yet.')}</ol><h4>${esc(S.n)} services</h4>${stateLinks(view.state)}`;
      if (D >= 3) h += `<h4>Matching</h4><p class="small mono muted">A report is tied to ${esc(view.lga)} when its headline says "${esc(view.lga.replace(/^Greater /, ''))} council", "city council" or "shire". Scanned across ${(FEED.items || []).length} items from ${(FEED.sources || []).length} sources.</p>`;
    }
    p.innerHTML = h;
    if (p.dataset.key !== key) { p.classList.remove('swap'); void p.offsetWidth; p.classList.add('swap'); p.dataset.key = key; countUp(p); }
    else p.querySelectorAll('[data-count]').forEach(el => { el.textContent = el.dataset.count; });
    growBars(p);
    const box = $('#lga-q');
    if (box) box.addEventListener('input', () => findCouncil(box));
  }

  /* ---------- find your council: by name or by postcode ---------- */
  function loadPostcodes() {
    return pcLoad ||= fetch('data/postcodes.json').then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(j => { PC = j.postcodes || {}; return PC; }).catch(() => { pcLoad = null; return null; });
  }
  function findCouncil(box) {
    const raw = box.value.trim(), v = raw.toLowerCase(), out = $('#pc-result'), isPc = /^\d+$/.test(raw);
    $$('#lga-list .lga').forEach(b => { b.hidden = isPc ? raw.length > 0 : !b.textContent.toLowerCase().includes(v); });
    if (!out) return;
    if (!isPc) { out.innerHTML = ''; return; }
    if (raw.length < 4) { out.innerHTML = `<p class="small muted">Keep typing: postcodes have 4 digits.</p>`; loadPostcodes(); return; }
    out.innerHTML = `<p class="small muted">Looking up ${esc(raw)}…</p>`;
    loadPostcodes().then(pc => {
      if (box.value.trim() !== raw) return;
      if (!pc) { out.innerHTML = `<p class="small muted">The postcode list didn't load. Try typing your council's name instead.</p>`; return; }
      const hits = pc[raw] || [];
      trackLater('pc', 'search_postcode', { postcode: raw, matches: hits.length, state: view.state || 'AU' });
      if (!hits.length) { out.innerHTML = `<p class="small muted">No council found for postcode ${esc(raw)}. It may be a PO box postcode. Try your council's name.</p>`; return; }
      const many = hits.length > 1;
      const btn = ([st, n, r]) => {
        if (!STATES[st]) return '';
        const away = st !== view.state;
        const share = many ? `<small>${r >= 0.6 ? 'most of it' : r >= 0.4 ? 'about half' : r >= 0.15 ? 'part of it' : 'a small part'}</small>` : '';
        return n ? `<button class="lga pc" data-go="${esc(st)}" data-lga="${esc(n)}">${esc(n)}${away ? ` <span class="muted">${esc(st)}</span>` : ''}${share}</button>`
          : `<button class="lga pc" data-go="${esc(st)}">${esc(STATES[st].n)}${st === 'ACT' ? '' : '<small>its council isn\'t on our map yet</small>'}${share}</button>`;
      };
      out.innerHTML = `<p class="small">${many ? `Postcode ${esc(raw)} crosses ${hits.length} councils. Pick yours:` : `Postcode ${esc(raw)} is in:`}</p><div class="lga-list pc-list">${hits.map(btn).join('')}</div>`;
    });
  }

  function renderIncidents() {
    const D = view.depth;
    const items = (INC.items || []).filter(i => !view.state || i.states.includes('ALL') || i.states.includes(view.state)).sort((a, b) => b.date.localeCompare(a.date));
    $('#incidents').innerHTML = items.map(i => {
      const first = i.what.split(/(?<=\.)\s/)[0];
      const news = (FEED.items || []).filter(x => (x.orgs || []).some(o => (i.k || []).some(k => o.toLowerCase().includes(k)))).length;
      return `<article class="card ${esc(i.sev)}"><span class="sev">${esc(i.sev)}</span>
        <h3>${esc(i.org)}</h3><div class="meta">${esc(new Date(i.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }))} · ${i.states.includes('ALL') ? 'National' : esc(i.states.join(', '))}${news ? ` · ${news} reports` : ''}</div>
        <p>${esc(D >= 2 ? i.what : first)}</p><a class="small" href="${esc(safe(i.src))}" target="_blank" rel="noopener">Source: ${esc(host(i.src))} ↗</a></article>`;
    }).join('') || '<p class="empty">No confirmed incidents for this area.</p>';
    const claims = (FEED.items || []).filter(x => kindOf(x) === 'claim' && within(x, 14) && (!view.state || inState(x, view.state) || !(x.states || []).length)).slice(0, D >= 2 ? 20 : 8);
    $('#incidents').innerHTML += `<div class="inc-foot"><p class="small muted">Each card above is checked by hand against the organisation's statement or major news, and the list was last checked ${INC.updated ? esc(ago(Date.parse(INC.updated))) : 'recently'}. New reports land in the live feed first, about every 2 minutes.</p>` +
      (claims.length ? `<h4>Claimed by ransomware groups · last 14 days</h4><p class="small muted">Criminal groups post these on leak sites to pressure victims. They are tracked automatically and are not confirmed by the organisations.</p><ul class="claims">${claims.map(x => `<li><a href="${esc(safe(x.url))}" target="_blank" rel="noopener nofollow">${esc(x.t)}</a> <span class="muted small">· ${esc(ago(x.ts))}</span></li>`).join('')}</ul>` : '') + '</div>';
  }

  function renderServices() {
    const hot = new Map();
    for (const x of (FEED.items || []).filter(x => within(x, 14))) for (const o of x.orgs || []) if (!hot.has(o)) hot.set(o, x);
    const q = view.svcq.toLowerCase(), D = view.depth;
    $('#services').innerHTML = SVC.groups.map(g => {
      let items = g.items.filter(i => !i.s || !view.state || i.s.includes(view.state));
      if (q) items = items.filter(i => (i.n + ' ' + i.d + ' ' + (i.k || []).join(' ')).toLowerCase().includes(q));
      else if (D === 1) items = items.filter(i => hot.has(i.n) || g.id === 'report' || g.id === 'federal').slice(0, 5);
      items.sort((a, b) => hot.has(b.n) - hot.has(a.n));
      if (!items.length) return '';
      return `<div class="svc-group"><h3>${esc(g.title)}</h3>${items.map(i => {
        const h = hot.get(i.n);
        return `<a class="svc${h ? ' hot' : ''}" href="${esc(safe(i.u))}" target="_blank" rel="noopener"><span class="mk">${esc(short(i.n).replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase())}</span>
          <span><b>${esc(short(i.n))}</b> ${h ? '<span class="tag hot">In the news</span>' : ''}<small>${esc(i.d)}</small>${h && D >= 2 ? `<small>Latest: ${esc(h.t)} · ${ago(h.ts)}</small>` : ''}<span class="host">${esc(host(i.u))}</span></span></a>`;
      }).join('')}</div>`;
    }).join('') || '<p class="empty">No match.</p>';
  }

  function renderWatch() {
    const items = scoped(FEED.items || []);
    const vids = items.filter(x => kindOf(x) === 'video').slice(0, view.depth >= 3 ? 12 : 6);
    $('#videos').innerHTML = vids.map(x => `<a class="vid" href="${esc(safe(x.url))}" target="_blank" rel="noopener nofollow"><span class="th">${x.thumb ? `<img src="${esc(safe(x.thumb))}" alt="" loading="lazy">` : ''}</span><span class="cap">${esc(x.t)}<span>${esc(x.pub)} · ${ago(x.ts)}</span></span></a>`).join('') || '<p class="empty">No video clips in the feed for this area yet. They appear after the next automatic update.</p>';
    const posts = items.filter(x => kindOf(x) === 'social').slice(0, view.depth >= 3 ? 14 : 7);
    $('#social').innerHTML = posts.map(x => { const r = /reddit/i.test(x.src); return `<li><a class="post" href="${esc(safe(x.url))}" target="_blank" rel="noopener nofollow"><span class="who"><span class="av ${r ? 'r' : 'm'}">${r ? 'r/' : 'M'}</span>${esc(x.pub)} · ${ago(x.ts)}</span><p>${esc(x.t)}</p></a></li>`; }).join('') || '<li class="empty">No posts for this area yet.</li>';
  }

  function renderChips() { $('#chips').innerHTML = Object.entries(CAT).map(([k, v]) => `<button class="chip" data-cat="${k}" aria-pressed="${view.cat === k}">${esc(v)}</button>`).join(''); }
  function renderFeed() {
    let items = scoped(FEED.items || []).filter(x => kindOf(x) !== 'social');
    if (view.cat !== 'all') items = items.filter(x => (x.cats || []).includes(view.cat));
    if (view.q) { const q = view.q.toLowerCase(); items = items.filter(x => (x.t + ' ' + x.pub).toLowerCase().includes(q)); }
    $('#feed').innerHTML = list(items.slice(0, view.limit), 'Nothing matches. Try All, or go back to Australia.');
    $('#more').hidden = items.length <= view.limit;
  }
  function renderAI() { $('#ai-feed').innerHTML = list(scoped(FEED.items || []).filter(x => x.ai).slice(0, 6), 'No AI reports for this area yet.'); }

  /* ---------- technical ---------- */
  function renderTech() {
    const all = FEED.items || [];
    // per-day stacked by kind
    const days = [...Array(14)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + i); return d.getTime(); });
    const kinds = ['official', 'news', 'video', 'social'], col = { official: 'var(--accent)', news: 'var(--accent2)', video: 'var(--warn)', social: 'var(--ai)' };
    const counts = days.map(d => kinds.map(k => all.filter(x => x.ts >= d && x.ts < d + DAY && kindOf(x) === k).length));
    const max = Math.max(1, ...counts.map(c => c.reduce((a, b) => a + b, 0)));
    const W = 560, H = 140, bw = W / 14;
    let svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Reports per day">`;
    counts.forEach((c, i) => {
      let y = H - 16;
      c.forEach((v, j) => { const hh = v / max * (H - 30); y -= hh; svg += `<rect x="${i * bw + 3}" y="${y.toFixed(1)}" width="${bw - 6}" height="${hh.toFixed(1)}" rx="2" fill="${col[kinds[j]]}"><title>${v} ${kinds[j]}</title></rect>`; });
      if (i % 2 === 0) svg += `<text x="${i * bw + bw / 2}" y="${H - 3}" text-anchor="middle">${new Date(days[i]).getDate()}</text>`;
    });
    $('#chart-days').innerHTML = svg + '</svg>' + `<div class="meta">${kinds.map(k => `<span class="tag" style="color:${col[k]};border-color:${col[k]}">${k}</span>`).join('')}</div>`;
    const wk = all.filter(x => within(x, 7)), cats = {};
    for (const x of wk) for (const c of x.cats || []) cats[c] = (cats[c] || 0) + 1;
    $('#chart-cats').innerHTML = bars(Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 9));
    $('#chart-states').innerHTML = bars(Object.keys(STATES).map(s => [s, wk.filter(x => inState(x, s)).length]).sort((a, b) => b[1] - a[1]));
    const ok = (FEED.sources || []).filter(s => s.ok).length;
    $('#pipeline').innerHTML = [
      ['last build', FEED.updated ? new Date(FEED.updated).toISOString().replace('.000', '') : '—'],
      ['age', FEED.updated ? ago(Date.parse(FEED.updated)) : '—'],
      ['schedule', 'GitHub Actions loop, rebuilt about every 2 min'], ['served from', FEED._via === 'live' ? 'cyber-live branch (raw.githubusercontent.com)' : 'site copy (data/feed.json)'], ['client poll', '60 s while visible'],
      ['sources ok', `${ok}/${(FEED.sources || []).length}`], ['items held', `${all.length} (30-day window)`],
      ['data', '<a href="data/feed.json" target="_blank">feed.json</a> · <a href="data/services.json" target="_blank">services.json</a> · <a href="data/lgas.json" target="_blank">lgas.json</a>'],
    ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${k === 'data' ? v : esc(v)}</dd>`).join('');
    $('#sources').innerHTML = '<tr><th>Source</th><th>Kind</th><th>Status</th><th>Items</th></tr>' + (FEED.sources || []).map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.kind || (s.official ? 'official' : 'news'))}</td><td class="${s.ok ? 'ok' : 'bad'}">${s.ok ? 'ok' : esc(s.error || 'failed')}</td><td>${s.ok ? s.count : '—'}</td></tr>`).join('');
    let raw = scoped(all);
    if (view.rawq) { const q = view.rawq.toLowerCase(); raw = raw.filter(x => [x.t, x.pub, x.src, kindOf(x), ...(x.cats || []), ...(x.states || []), ...(x.orgs || []), ...(x.councils || []).map(c => c.n)].join(' ').toLowerCase().includes(q)); }
    $('#raw').innerHTML = '<tr><th>Time (UTC)</th><th>Sev</th><th>Kind</th><th>Tags</th><th>Headline</th><th>Source</th></tr>' + raw.slice(0, 300).map(x => `<tr><td>${esc(new Date(x.ts).toISOString().slice(5, 16).replace('T', ' '))}</td><td>${x.sev}</td><td>${esc(kindOf(x))}</td><td>${esc([...(x.cats || []), ...(x.states || [])].join(' '))}</td><td><a href="${esc(safe(x.url))}" target="_blank" rel="noopener nofollow">${esc(x.t)}</a></td><td>${esc(x.pub)}</td></tr>`).join('');
    growBars($('[data-panel="tech"]'));
  }

  /* ---------- depth ---------- */
  function setDepth(d, quiet) {
    view.depth = d; document.body.dataset.depth = d; localStorage.setItem('cw-depth', d);
    $$('.depth button').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.depth === d)));
    const cur = document.querySelector(`.tabs [data-tab="${view.tab}"]`);
    if (!tabOK(cur)) setTab('overview', true);
    if (!quiet) { render(); track('change_detail', { level: ['', 'simple', 'detailed', 'technical'][d] }); }
    requestAnimationFrame(inkTo);
  }

  /* ---------- tabs ---------- */
  const tabOK = b => !!b && !(b.classList.contains("lvl2") && view.depth < 2) && !(b.classList.contains("lvl3") && view.depth < 3);
  function inkTo() {
    const b = document.querySelector(`.tabs [data-tab="${view.tab}"]`), ink = $('.tab-ink'); if (!b || !ink) return;
    ink.style.setProperty('--x', b.offsetLeft + 'px'); ink.style.setProperty('--w', b.offsetWidth + 'px');
  }
  function setTab(t, quiet) {
    const b = document.querySelector(`.tabs [data-tab="${t}"]`);
    if (!tabOK(b)) t = 'overview';
    view.tab = t; sessionStorage.setItem('cw-tab', t);
    $$('.tabs [role=tab]').forEach(x => { const on = x.dataset.tab === t; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; });
    $$('.tp').forEach(p => p.classList.toggle('on', p.dataset.panel === t));
    if (t === 'tech' && FEED.items && FEED.items.length) renderTech();
    requestAnimationFrame(() => { inkTo(); const sel = document.querySelector(`.tabs [data-tab="${t}"]`); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
    if (!quiet) track('tab_view', { tab: t, depth: view.depth });
  }

  /* ---------- help sheet PDF, built in the browser from the latest data ---------- */
  const when = d => d && !isNaN(d) ? d.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'unknown';
  async function helpSheet(btn) {
    if (!window.CyberPDF) return;
    const label = btn.innerHTML; btn.disabled = true; btn.classList.add('busy'); btn.textContent = 'Getting the latest news…';
    try {
      const bust = p => fetch(p + '?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : Promise.reject(r.status));
      const [f, inc, cn, ls] = await Promise.allSettled([getFeed(), bust('data/incidents.json'), bust('data/councils.json'), view.state ? bust(`data/listings/${view.state}.json`) : Promise.reject(0)]);
      if (ls.status === 'fulfilled') LIST[view.state] = ls.value;
      if (f.status === 'fulfilled') FEED = f.value;
      if (inc.status === 'fulfilled') INC = inc.value;
      if (cn.status === 'fulfilled') COUNCILS = cn.value.councils || COUNCILS;
      const st = view.state, lga = view.lga, S = st && STATES[st], town = view.town;
      const place = town ? `${town.n}, ${lga}, ${S.n}` : lga ? `${lga}, ${S.n}` : st ? S.n : 'Australia';
      const all = FEED.items || [], now = new Date();
      const lv = levelOf(st ? scoped(all) : all), L = LEVELS[st && lv < levelOf(all) ? Math.max(lv, 1) : lv];
      const B = [];
      B.push({ band: `Cyber help sheet: ${place}`, sub: `Made ${when(now)} from the latest data. News last updated ${when(new Date(FEED.updated))}.` });
      B.push({ h2: `Threat level right now: ${L.w}` }, { p: L.s });
      const orgs = topOrgs(all, 4);
      if (orgs.length) B.push({ p: `This week, criminals broke into ${listJoin(orgs)}. Scammers may now use stolen names, emails and phone numbers to send messages that look real.` });
      if (st) {
        B.push({ h2: st === 'ACT' ? 'Local services' : lga ? `Your council: ${lga}` : `Councils in ${S.n}` });
        const cr = councilRows(st, lga);
        if (!lga && st !== 'ACT') B.push({ p: 'Pick your council on the map at mahda.com.au/cyber to add its own website and phone number to this sheet.' });
        cr.forEach(r => B.push(r.tel ? { link: `${r.n}: ${r.tel}`, url: 'tel:' + r.tel.replace(/\s/g, ''), d: r.d, showUrl: false } : { link: r.n, url: r.u, d: r.search ? r.d : r.d }));
        B.push({ small: 'Councils never text you a payment link. Pay rates and fines only through the council\'s own website.' });
        if (lga) {
          const where = town ? town.n : lga, L = local(st, lga);
          const ps = (town ? L.places.filter(p => p.town === town.n) : L.places).slice().sort((a, b) => (KIND_ORDER.indexOf(a.t) - KIND_ORDER.indexOf(b.t)) || a.n.localeCompare(b.n)).slice(0, 30);
          const C = listed(st, lga);
          if (C && C.entries.length) {
            const es = (town ? C.entries.filter(e => e.town === town.n) : C.entries).slice().sort((a, b) => (a.type || a.grp || '~').localeCompare(b.type || b.grp || '~') || a.n.localeCompare(b.n)).slice(0, 40);
            if (es.length) {
              B.push({ h2: `Groups on ${lga} council's list${town ? ` in ${town.n}` : ''}` });
              es.forEach(e => {
                const d = [e.type || e.grp, !town && e.town, e.ph && 'Phone ' + e.ph, e.em, e.fb && 'Facebook page listed', e.held && 'More contact details on the council\'s page'].filter(Boolean).join(' · ');
                const u = e.web && /^https:/.test(e.web) ? e.web : e.fb && /^https:/.test(e.fb) ? e.fb : e.u;
                if (/^https:/.test(u)) B.push({ link: e.n, url: u, d, showUrl: false }); else B.push({ p: `${e.n}${d ? ' · ' + d : ''}` });
              });
              B.push({ small: `From ${lga} council's own website. Contact people's names, home addresses and mobile numbers stay on the council's page.` });
            }
          }
          B.push({ h2: `Local groups and contacts in ${where}` });
          if (town && town.pop) B.push({ p: `${town.n} is home to about ${town.pop.toLocaleString('en-AU')} people (${town.popSrc}).` });
          if (ps.length) ps.forEach(p => {
            const d = [p.t, p.addr, p.ph && 'Phone ' + p.ph, p.em, p.fb && 'Facebook page listed'].filter(Boolean).join(' · ');
            const u = p.web && /^https:/.test(p.web) ? p.web : p.fb && /^https:/.test(p.fb) ? p.fb : osmUrl(p.osm);
            B.push({ link: p.n, url: u, d, showUrl: false });
          });
          else B.push({ p: `No local groups or contacts for ${where} are recorded in OpenStreetMap yet. The council's website and the help lines below can point you to local groups.` });
          B.push({ small: 'Local groups and contacts come from OpenStreetMap, the open map anyone can edit. Details can be out of date, so check before you go.' });
        }
      }
      B.push({ h2: 'Free help and where to report' });
      communityRows(st).forEach(r => B.push(r.tel ? { link: `${r.n}: ${r.tel}`, url: 'tel:' + r.tel.replace(/\s/g, ''), d: r.d, showUrl: false } : { link: r.n, url: r.u, d: r.d }));
      B.push({ li: 'In danger or a crime is happening: call 000.', bold: true });
      B.push({ h2: 'Your details were stolen. Now what?' });
      [['Change that password', ', and anywhere you used the same one.'], ['Turn on the extra sign-in code', ' (an app or passkey beats SMS).'], ['Expect fake messages', ' that use your real name and address.'], ['ID documents exposed?', ' Ask Equifax, Experian and illion for a free credit ban.'], ['Get free help:', ' call IDCARE on 1800 595 160, or report at ReportCyber.']]
        .forEach(([a, b], i) => B.push({ li: a + b, num: i + 1 }));
      B.push({ p: 'Lost money? Call your bank straight away on the number on your card. Then report it at ReportCyber.' });
      const incs = (INC.items || []).filter(i => !st || i.states.includes('ALL') || i.states.includes(st)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
      if (incs.length) {
        B.push({ h2: `Recent hacks and breaches${st ? ` affecting ${S.n}` : ''}` });
        incs.forEach(i => B.push({ link: `${i.org} (${new Date(i.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}, ${i.sev})`, url: i.src, d: i.what, showUrl: false }));
      }
      const local2 = (lga ? all.filter(x => inLga(x, st, lga)) : st ? all.filter(x => inState(x, st)) : all.slice().sort((a, b) => (b.sev - a.sev) || (b.ts - a.ts))).filter(x => kindOf(x) !== 'social').slice(0, 8);
      B.push({ h2: lga ? `News naming ${lga}` : st ? `Latest news in ${S.n}` : 'Most serious news this week' });
      if (local2.length) local2.forEach(x => B.push({ link: x.t, url: x.url, d: `${x.pub} · ${ago(x.ts)}`, showUrl: false }));
      else B.push({ p: lga ? `No news names ${lga} right now. Local risks usually come from national companies and fake messages.` : 'No reports right now.' });
      B.push({ gap: 8 }, { rule: true }, { small: 'Made by Cyber Watch, a community dashboard by Mahda Greene. It is not a government service. Headlines are each publisher\'s claims and tags are automatic. Check before you act, and always contact organisations using details from their own website or your card or bill. The live version is at https://mahda.com.au/cyber/' });
      const pad = n => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const blob = window.CyberPDF.make(B, { title: `Cyber help sheet: ${place}`, author: 'Cyber Watch, mahda.com.au/cyber', stamp, footer: `Cyber help sheet: ${place} · made ${when(now)} · mahda.com.au/cyber` });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `cyber-help-${slug(place) || 'australia'}-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.pdf`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      track('download_pdf', { place: place.slice(0, 80), state: st || 'AU', council: lga || '(none)', town: town ? town.n : '(none)' });
      btn.innerHTML = label; btn.classList.add('done'); setTimeout(() => btn.classList.remove('done'), 2500);
    } catch (e) {
      console.warn(e); btn.textContent = 'Could not make the sheet. Try again.';
      setTimeout(() => { btn.innerHTML = label; }, 3000);
    } finally { btn.disabled = false; btn.classList.remove('busy'); }
  }

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const dep = e.target.closest('.depth button'); if (dep) { setDepth(+dep.dataset.depth); return; }
    const tb = e.target.closest('.tabs [role=tab]'); if (tb) { setTab(tb.dataset.tab); return; }
    const pb = e.target.closest('[data-pdf]'); if (pb) { helpSheet(pb); return; }
    const a = e.target.closest('a[href^="http"]');
    if (a) { const tp = a.closest('.tp'); track('open_link', { link_domain: host(a.href), link_area: tp ? tp.dataset.panel : (a.closest('.ticker') ? 'ticker' : 'other'), link_text: (a.textContent || '').trim().slice(0, 80) }); return; }
    const b = e.target.closest('[data-go],[data-cat]'); if (!b) return;
    if (b.dataset.cat) { view.cat = b.dataset.cat; view.limit = 20; renderChips(); renderFeed(); track('filter_feed', { category: view.cat }); return; }
    go(b.dataset.go, b.dataset.lga, b.dataset.town);
    if (b.dataset.lga && matchMedia('(max-width:760px)').matches) $('.ov-map').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#more-btn').addEventListener('click', () => { setDepth(2); setTab('incidents'); });
  $('.tabs').addEventListener('keydown', e => {
    if (!/^Arrow(Left|Right)$|^Home$|^End$/.test(e.key)) return;
    const vis = $$('.tabs [role=tab]').filter(tabOK);
    let i = vis.findIndex(b => b.dataset.tab === view.tab);
    i = e.key === 'Home' ? 0 : e.key === 'End' ? vis.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + vis.length) % vis.length;
    e.preventDefault(); setTab(vis[i].dataset.tab); vis[i].focus();
  });
  window.addEventListener('resize', () => requestAnimationFrame(() => { inkTo(); drawTowns(); }));
  $('#q').addEventListener('input', e => { view.q = e.target.value; view.limit = 20; renderFeed(); if (view.q.length > 2) trackLater('q', 'search', { search_term: view.q.slice(0, 60), area: 'feed' }); });
  $('#svc-q').addEventListener('input', e => { view.svcq = e.target.value; renderServices(); if (view.svcq.length > 2) trackLater('s', 'search', { search_term: view.svcq.slice(0, 60), area: 'accounts' }); });
  $('#raw-q').addEventListener('input', e => { view.rawq = e.target.value; renderTech(); });
  $('#more').addEventListener('click', () => { view.limit += 20; renderFeed(); });
  window.addEventListener('hashchange', () => {
    const prev = [view.state, view.lga, view.town && view.town.n]; readHash(); render(); zoomTo(false);
    const pill = $('#see-contacts'); if (pill) pill.hidden = true; const pc = $('#place-card'); if (pc) pc.hidden = true;
    if (revealNext && view.lga) requestAnimationFrame(revealContacts); else { revealNext = false; const sc = $('#scope'); if (sc && sc.scrollTop) sc.scrollTop = 0; }
    if (view.state && (view.state !== prev[0] || view.lga !== prev[1] || (view.town && view.town.n) !== prev[2])) track('select_place', { state: view.state, council: view.lga || '(none)', town: view.town ? view.town.n : '(none)' });
  });

  /* ---------- reveal on scroll ---------- */
  let io;
  function observe() {
    if (!('IntersectionObserver' in window)) { $$('.reveal').forEach(el => el.classList.add('in')); return; }
    io = io || new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { threshold: 0.08 });
    $$('.reveal:not(.in)').forEach(el => io.observe(el));
  }

  const tick = () => { $('#clock').textContent = new Date().toLocaleTimeString('en-AU', { timeZone: 'Australia/Melbourne', hour: '2-digit', minute: '2-digit', hour12: false }) + ' Melbourne'; };
  tick(); setInterval(tick, 15000);
  setDepth(view.depth, true); load(true);
  setInterval(() => { if (!document.hidden) load(false); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(false); });
  setInterval(() => { if (FEED.updated) $('#updated').textContent = 'updated ' + ago(Date.parse(FEED.updated)); }, 30000);
})();
