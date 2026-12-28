/* Australian Cyber Watch — mahda.com.au/cyber/
   Static and dependency-free. data/feed.json is rebuilt by a GitHub Action about
   every 30 minutes; this page re-checks it every 2 minutes while open.
   Three depths (Simple / Detailed / Technical) and three places
   (Australia > state > council) decide how much is shown. */
(() => {
  'use strict';
  const POLL_MS = 60 * 1000, LIVE = 'https://raw.githubusercontent.com/zyphersworld/mahda.com.au/cyber-live/feed.json', FAST = 'https://cyber-fast.mahda.workers.dev/feed', DAY = 864e5, VB = [0, 0, 760, 700];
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

  let COUNCILS = {}, FEED = { items: [], sources: [] }, LGAS = {}, SVC = { groups: [] }, INC = { items: [] }, MAP = {}, LOGOS = { byHost: {}, byIncident: {} };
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
  // Newest of the live branch copy (rebuilt about every 2 minutes) and the site copy,
  // plus the cyber-fast Worker's last few hours of reports (refreshed every minute).
  async function getFeed() {
    const opts = { cache: 'no-store' };
    const [a, b, c] = await Promise.allSettled([
      fetch(LIVE + '?t=' + Date.now(), opts).then(r => r.ok ? r.json() : Promise.reject(r.status)),
      fetch('data/feed.json?t=' + Date.now(), opts).then(r => r.ok ? r.json() : Promise.reject(r.status)),
      fetch(FAST, { cache: 'default' }).then(r => r.ok ? r.json() : Promise.reject(r.status))]);
    const ok = [a, b].filter(x => x.status === 'fulfilled' && x.value && x.value.items).map(x => x.value);
    const fast = c.status === 'fulfilled' && c.value && Array.isArray(c.value.items) ? c.value : null;
    if (!ok.length && !fast) throw new Error('feed unavailable');
    ok.sort((x, y) => Date.parse(y.updated || 0) - Date.parse(x.updated || 0));
    const top = ok[0] || { updated: fast.updated, sources: [], items: [] };
    top._via = ok[0] && top === (a.value || null) ? 'live' : 'site';
    const tkey = x => String(x.t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 90);
    // add anything only another copy has (e.g. a newly added source, or the fast Worker's newest), newest first
    for (const other of [ok[1], fast]) {
      if (!other) continue;
      const seen = new Set(top.items.map(x => x.url)), titles = new Set(top.items.map(tkey));
      const extra = other.items.filter(x => x && x.url && /^https:\/\//.test(x.url) && x.t && !seen.has(x.url) && !titles.has(tkey(x)));
      if (extra.length) top.items = top.items.concat(extra).sort((x, y) => (y.ts || 0) - (x.ts || 0));
      const names = new Set((top.sources || []).map(x => x.name));
      top.sources = (top.sources || []).concat((other.sources || []).filter(x => x && !names.has(x.name)));
    }
    top._fast = fast ? fast.updated : null;
    if (fast && Date.parse(fast.updated || 0) > Date.parse(top.updated || 0)) top.updated = fast.updated;
    top._stamp = `${top.updated}|${top._fast}|${top.items.length}`;
    return top;
  }
  const getJSON = async p => { const r = await fetch(p + (p.includes('feed') ? '?t=' + Date.now() : ''), { cache: 'no-store' }); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); };
  async function load(first) {
    try {
      if (first) {
        [FEED, LGAS, SVC, INC, MAP] = await Promise.all([getFeed(), ...['data/lgas.json', 'data/services.json', 'data/incidents.json', 'data/map.json'].map(getJSON)]);
        getJSON('data/councils.json').then(j => { COUNCILS = j.councils || {}; if (view.lga) renderScope(); }).catch(() => {});
        getJSON('data/directories.json').then(j => { DIRS = j.directories || {}; if (view.lga) renderScope(); }).catch(() => {});
        getJSON('data/logos.json').then(j => { LOGOS = { byHost: j.byHost || {}, byIncident: j.byIncident || {} }; renderIncidents(); renderServices(); }).catch(() => {});
        drawMap(); setupPanZoom(); readHash(); setDepth(view.depth, true); setTab(view.tab, true); render(); zoomTo(true);
      } else {
        const f = await getFeed();
        if (f._stamp !== FEED._stamp) { FEED = f; render(); }
      }
    } catch (e) { $('#updated').textContent = 'could not load data'; console.error(e); }
  }


  /* ---------- incidents: old schema {items:[{org,date,sev,states,what,src,k}]} or v2 {incidents:[{organisation,date_disclosed,status,...}]} ---------- */
  const incStatus = i => {
    if (i.status == null && i.organisation == null) return 'confirmed';           // old schema: curated confirmed list
    return ['confirmed', 'claimed', 'media'].includes(i.status) ? i.status : 'unconfirmed';
  };
  const incNorm = list => list.map(i => {
    const states = Array.isArray(i.states) ? i.states : [];
    const sources = Array.isArray(i.sources) ? i.sources.filter(x => x && x.url).map(x => ({ name: x.name || host(x.url), url: x.url }))
      : (i.src ? [{ name: host(i.src), url: i.src }] : []);
    return {
      id: i.id || '', org: i.organisation ?? i.org ?? '', date: i.date_disclosed ?? i.date ?? '', status: incStatus(i),
      sev: i.severity ?? i.sev ?? '', states, national: i.national === true || states.includes('ALL'),
      what: i.summary ?? i.what ?? '', sources, k: i.legacy_key ?? i.k ?? [], data: i.data_exposed || [], scale: i.scale || '', type: i.type || ''
    };
  });
  const incAll = () => incNorm(Array.isArray(INC.incidents) ? INC.incidents : (INC.items || []));
  // Separate groups (e.g. retailers affected by the Yotpo third-party breach), listed apart from the main incidents.
  const incGroups = () => (Array.isArray(INC.separate_groups) ? INC.separate_groups : []).filter(g => g && Array.isArray(g.incidents))
    .map(g => ({ id: g.id || '', title: g.title || 'Related incidents', note: g.note || '', items: incNorm(g.incidents).filter(incInScope).sort((a, b) => b.date.localeCompare(a.date) || a.org.localeCompare(b.org)) }))
    .filter(g => g.items.length);
  const incInScope = i => !view.state || i.national || i.states.includes(view.state);
  const incScoped = () => incAll().filter(incInScope).sort((a, b) => b.date.localeCompare(a.date) || a.org.localeCompare(b.org));
  const incIsConfirmed = i => i.status === 'confirmed';
  // Incidents disclosed in the last `days` days. With a state, only incidents that name that state (national ones are left out).
  const incRecent = (days, st) => incAll().filter(i => i.date && Date.now() - Date.parse(i.date) < days * DAY && (!st || i.states.includes(st)));
  const stateIncidents = st => incRecent(30, st).filter(incIsConfirmed).length;
  const STATUS_LABEL = { confirmed: 'Confirmed', claimed: 'Claimed \u2013 unverified', media: 'Reported by media', unconfirmed: 'Unconfirmed' };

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
    for (const i of incAll().filter(incIsConfirmed)) if (within({ ts: Date.parse(i.date) }, 10)) c.set(i.org.replace(/\s*\(.*\)$/, ''), 5);
    for (const x of items.filter(x => within(x, 7))) for (const o of x.orgs || []) {
      const k = short(o); if (/ReportCyber|Scamwatch|IDCARE|OAIC|Pwned|Equifax|Experian|illion|myGov|IDMatch/.test(k)) continue;
      c.set(k, (c.get(k) || 0) + 1);
    }
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(e => e[0]);
  }

  /* ---------- render all ---------- */
  function render() {
    $('#updated').textContent = FEED.updated ? 'updated ' + ago(Date.parse(FEED.updated)) : '—';
    const inc = incScoped().filter(incIsConfirmed);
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
    else if (view.state) { const n = items.filter(x => within(x, 7)).length; txt = `<strong>${n}</strong> news article${n === 1 ? '' : 's'} mention ${esc(STATES[view.state].n)} this week. ` + txt; }
    $('#plain').innerHTML = txt;
  }

  /* ---------- Community Map embed: when the page has no map of its own (#map), the Community Map
     (/community/) sits in an iframe and follows the place picked here ---------- */
  const OWN_MAP = !!document.getElementById('map');
  const CM_VIEW = { WA: [5, -25.5, 122], NT: [5, -19.5, 133.5], SA: [5, -30.5, 135.5], QLD: [5, -21, 144.5], NSW: [6, -32.5, 147], VIC: [7, -36.9, 144.6], TAS: [7, -42, 146.6], ACT: [9, -35.45, 149.05] };
  const ACT_LGA = 'Australian Capital Territory';
  function cmapHash() {
    if (view.state && view.lga) {
      const enc = encodeURIComponent;
      if (view.state === 'ACT') return `places/ACT/${enc(ACT_LGA)}/district/${enc(view.lga)}`;
      return `places/${view.state}/${enc(view.lga)}${view.town ? '/' + enc(view.town.n) : ''}`;
    }
    const v = view.state && CM_VIEW[view.state];
    return v ? `map/${v.join('/')}` : '';
  }
  let cmapAt = null;
  function syncCmap() {
    const f = $('#cmap'); if (!f) return;
    const h = cmapHash();
    const open = $('#cm-open'); if (open) open.href = '/community/' + (h ? '#' + h : '');
    if (cmapAt === null) { cmapAt = h; if (h) f.src = '/community/#' + h; return; }   // first paint: just point it there
    if (h === cmapAt) return;
    cmapAt = h;
    // The Community Map reads its place from the address when it loads, so a new place means a reload.
    // Always change only the part after # (even to an empty one for all of Australia): that switch happens at once,
    // so the reload straight after it opens the new place. A switch to a plain /community/ would still be under way
    // when the reload ran, and the old place would come back.
    try { f.contentWindow.location.replace('/community/#' + h); f.contentWindow.location.reload(); }
    catch { f.src = `/community/?p=${Date.now().toString(36)}#` + h; }
  }
  function paintStateChips() {
    const box = $('#cm-states'); if (!box) return;
    const order = ['WA', 'NT', 'SA', 'QLD', 'NSW', 'VIC', 'TAS', 'ACT'];
    box.innerHTML = `<button type="button" class="cm-st" data-go="" aria-pressed="${!view.state}">Australia</button>` + order.map(s => {
      const n = stateIncidents(s);
      return `<button type="button" class="cm-st" data-go="${s}" aria-pressed="${view.state === s}" title="${esc(STATES[s].n)}: ${n} confirmed incident${n === 1 ? '' : 's'} in 30 days">${s}${n ? ` <b>${n}</b>` : ''}</button>`;
    }).join('');
  }

  /* ---------- map ---------- */
  function drawMap() {
    if (!OWN_MAP) return;
    const g = $('#states'), lab = $('#labels');
    const order = ['WA', 'NT', 'SA', 'QLD', 'NSW', 'VIC', 'TAS', 'ACT'];
    g.innerHTML = order.map(s => `<path class="st" data-st="${s}" d="${MAP[s].d}" tabindex="0" role="button" aria-label="${esc(STATES[s].n)}"></path>`).join('');
    lab.innerHTML = order.filter(s => s !== 'ACT').map(s => { const [x, y] = MAP[s].c; return `<text class="st-label" data-st="${s}" x="${x}" y="${y}">${s}<tspan class="n" x="${x}" dy="16"></tspan></text>`; }).join('');
    const tip = $('#tip'), stage = $('.map-stage');
    g.addEventListener('pointermove', e => {
      const p = e.target.closest('.st'); if (!p) { tip.hidden = true; return; }
      const s = p.dataset.st, n = stateIncidents(s), a = (FEED.items || []).filter(x => within(x, 7) && inState(x, s)).length;
      const r = stage.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(STATES[s].n)}</b>${n} confirmed incident${n === 1 ? '' : 's'} in 30 days · ${a} news article${a === 1 ? '' : 's'} this week`;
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
    tg.addEventListener('click', e => { const lp = e.target.closest('.lp,.lp-label'); if (lp) { e.stopPropagation(); tip.hidden = true; showPlace(+lp.dataset.pi); return; } const p = e.target.closest('.town'); if (p) { e.stopPropagation(); tip.hidden = true; revealNext = true; const tt = townsOf(view.state, view.lga).find(x => x.n === p.dataset.town); if (view.town && view.town.n === p.dataset.town) revealContacts(); else go(view.state, view.lga, p.dataset.town); openStreets(view.state, view.lga, tt); } });
    tg.addEventListener('keydown', e => { const lp = e.target.closest('.lp,.lp-label'); if (lp && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showPlace(+lp.dataset.pi); return; } const p = e.target.closest('.town'); if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(view.state, view.lga, p.dataset.town); openStreets(view.state, view.lga, townsOf(view.state, view.lga).find(x => x.n === p.dataset.town)); } });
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
    if (stacked && OWN_MAP) {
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
    if (!OWN_MAP) return;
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
    if (OWN_MAP && st && !SHAPES[st] && !shapeLoad[st]) {
      shapeLoad[st] = fetch(`data/lga/${st}.json`).then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(j => { SHAPES[st] = j.lgas || {}; if (view.state === st) { if (!view.lga && location.hash.split('/')[2]) { readHash(); render(); } else drawLgas(); zoomTo(false); } })
        .catch(() => { SHAPES[st] = {}; });
    }
    drawLgas(); drawTowns();
  }
  function drawLgas() {
    if (!OWN_MAP) return;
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
    if (!OWN_MAP) return;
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
    if (!OWN_MAP) { paintStateChips(); syncCmap(); return; }
    const counts = Object.fromEntries(Object.keys(STATES).map(s => [s, stateIncidents(s)]));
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
    if (!OWN_MAP) return;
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
    const box = $('#crumbs'); if (box) box.innerHTML = c.join('');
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
  const statInc = (n, label) => `<button type="button" class="stat stat-link" data-tab-go="incidents" title="Open the incident list"><b data-count="${n}">0</b><span>${esc(label)} →</span></button>`;
  const STAT_NOTE = '<p class="small muted stat-note">Incidents count each breach once, from the list checked by hand. News articles count every story, so one big breach can make dozens.</p>';
  function countUp(root) {
    for (const el of root.querySelectorAll('[data-count]')) {
      const end = +el.dataset.count, t0 = performance.now();
      const f = t => { const k = Math.max(0, Math.min(1, (t - t0) / 900)); /* a frame time from before t0 must not count below 0 */ el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); };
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
    return pairs.map(([k, v]) => `<div class="bar-row"><span>${esc(k)}</span><span class="tr"><span class="fl" data-w="${Math.round(v / max * 100)}" style="width:${Math.round(v / max * 100)}%"></span></span><span>${v}</span></div>`).join('');
  }
  const growBars = root => requestAnimationFrame(() => root.querySelectorAll('.fl').forEach(f => { f.style.width = f.dataset.w + '%'; }));

  /* ---------- scope panel (gets deeper with place and depth) ---------- */
  function renderScope() {
    const p = $('#scope'), all = FEED.items || [], D = view.depth;
    const key = `${view.state}|${view.lga}|${view.town ? view.town.n : ''}|${D}|${(TOWNS[view.state] || {}).updated || ''}|${(LIST[view.state] || {}).updated || ''}`;
    let h = '';
    if (!view.state) {
      const wk = all.filter(x => within(x, 7)), inc30 = incRecent(30);
      h = `<span class="kick">Australia</span><h3 class="title">The national picture</h3>
        <p>Most attacks hit big companies and government services that people use everywhere. Pick a state on the map to see local news.</p>
        ${pdfBtn('Australia')}<h4>Find your council</h4>
        <input class="search lga-search" id="lga-q" type="search" placeholder="Type your postcode, town or council…" aria-label="Find your council by postcode, town or name">
        <div class="pc-result" id="pc-result" aria-live="polite"></div><div class="stats">${statInc(inc30.filter(incIsConfirmed).length, 'confirmed incidents, 30 days')}${statInc(inc30.filter(i => i.status === 'claimed').length, 'hacker claims, 30 days')}${stat(all.filter(x => within(x, 1)).length, 'news articles today')}${stat(all.filter(x => within(x, 14) && x.ai).length, 'AI threat articles, 14 days')}</div>${STAT_NOTE}`;
      if (D >= 2) h += `<h4>Most serious this week</h4><ol class="feed compact">${list(wk.slice().sort((a, b) => (b.sev - a.sev) || (b.ts - a.ts)).slice(0, 5), 'Nothing yet this week.')}</ol>`;
      if (D >= 3) h += `<h4>Reports by state · 7 days</h4><div class="bars">${bars(Object.keys(STATES).map(s => [s, wk.filter(x => inState(x, s)).length]).sort((a, b) => b[1] - a[1]))}</div>`;
    } else if (!view.lga) {
      const S = STATES[view.state], st = all.filter(x => inState(x, view.state)), lgas = LGAS[view.state] || [];
      const hot = new Set(all.flatMap(x => (x.councils || []).filter(c => c.s === view.state).map(c => c.n)));
      const isACT = view.state === 'ACT';
      h = `<span class="kick">${view.state}</span><h3 class="title">${esc(S.n)}</h3>
        <div class="stats">${statInc(stateIncidents(view.state), `confirmed incidents in ${view.state}, 30 days`)}${stat(st.filter(x => within(x, 7)).length, 'news articles this week')}${stat(hot.size, isACT ? 'districts named' : 'councils named')}</div>${STAT_NOTE}
        ${pdfBtn(S.n)}
        <h4>${isACT ? 'Find your district' : 'Find your council'}</h4>
        <input class="search lga-search" id="lga-q" type="search" placeholder="Type your ${isACT ? 'suburb district or postcode' : 'postcode, town or council'}…" aria-label="Find your council by postcode, town or name">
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
        ${pdfBtn(t.n)}<button class="pdf-btn sm-btn" type="button" data-street="${esc(t.n)}"><span aria-hidden="true">🗺</span> ${OWN_MAP ? `Street map of ${esc(t.n)}` : `${esc(t.n)} on the Community Map`} <small>supermarkets, fuel, ATMs, toilets and more</small></button>` + communityBlock(view.state, view.lga, t.n) +
        `<h4>News mentioning ${esc(t.n)}</h4><ol class="feed compact">${list(news, `No current news mentions ${t.n}. That's good.`)}</ol>` +
        councilContacts(view.state, view.lga) + `<p class="small muted">Councils never text you a payment link. Pay rates and fines only through the council's own website.</p>`;
    } else {
      const S = STATES[view.state], mine = all.filter(x => inLga(x, view.state, view.lga)), isACT = view.state === 'ACT';
      const q = encodeURIComponent(`${view.lga} ${isACT ? 'ACT' : 'council'} site:gov.au`);
      h = `<span class="kick">${esc(S.n)}</span><h3 class="title">${esc(view.lga)}</h3>
        <p>${mine.length ? `${mine.length} report${mine.length === 1 ? ' names' : 's name'} this ${isACT ? 'district' : 'council'} in the last 30 days.` : `No news names this ${isACT ? 'district' : 'council'} right now. That's good.`} Local risks usually come from national companies and fake messages.</p>
        ${pdfBtn(view.lga)}` + townsBlock(view.state, view.lga) + communityBlock(view.state, view.lga) + councilContacts(view.state, view.lga) + `<p class="small muted">Councils never text you a payment link. Pay rates and fines only through the council's own website.</p>`;
      if (D >= 2) h += `<h4>Reports naming ${esc(view.lga)}</h4><ol class="feed compact">${list(mine.slice(0, 8), 'None in the last 30 days.')}</ol><h4>Latest in ${esc(S.n)}</h4><ol class="feed compact">${list(all.filter(x => inState(x, view.state)).slice(0, 4), 'No state reports yet.')}</ol><h4>${esc(S.n)} services</h4>${stateLinks(view.state)}`;
      if (D >= 3) h += `<h4>Matching</h4><p class="small mono muted">A report is tied to ${esc(view.lga)} when its headline says "${esc(view.lga.replace(/^Greater /, ''))} council", "city council" or "shire". Scanned across ${(FEED.items || []).length} items from ${(FEED.sources || []).length} sources.</p>`;
    }
    const ae = document.activeElement;
    if (p.dataset.key === key && ae && p.contains(ae) && /^(INPUT|SELECT)$/.test(ae.tagName)) { if (ae.id === 'cl-q' || ae.id === 'cl-sort') renderCL(); return; }
    p.innerHTML = h;
    renderCL();
    if (p.dataset.key !== key) { p.classList.remove('swap'); void p.offsetWidth; p.classList.add('swap'); p.dataset.key = key; countUp(p); }
    else p.querySelectorAll('[data-count]').forEach(el => { el.textContent = el.dataset.count; });
    growBars(p);
    const box = $('#lga-q');
    if (box) setupTypeahead(box);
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

  // Small official icon for an organisation, or its initials when there is none.
  // Icons are copies kept on this site (see scripts/build-logos.mjs).
  const initials = n => {
    const w = String(n || '').replace(/\(.*?\)/g, '').split(/[^A-Za-z0-9]+/).filter(x => x && !/^(the|of|and)$/i.test(x));
    return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
  };
  const bareHost = u => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
  const badge = (src, name) => src
    ? `<span class="mk has-logo" data-i="${esc(initials(name))}"><img src="${esc(src)}" alt="" width="28" height="28" loading="lazy" decoding="async"></span>`
    : `<span class="mk">${esc(initials(name))}</span>`;
  document.addEventListener('error', e => {
    const img = e.target;
    if (img && img.tagName === 'IMG' && img.parentElement && img.parentElement.classList.contains('has-logo')) {
      const box = img.parentElement; box.classList.remove('has-logo'); box.textContent = box.dataset.i || '?';
    }
  }, true);

  function renderIncidents() {
    const D = view.depth;
    const items = incScoped();
    const card = i => {
      const first = i.what.split(/(?<=\.)\s/)[0];
      const news = (FEED.items || []).filter(x => (x.orgs || []).some(o => (i.k || []).some(k => o.toLowerCase().includes(k)))).length;
      const srcs = i.sources.map(s => `<a class="small" href="${esc(safe(s.url))}" target="_blank" rel="noopener">${i.sources.length > 1 || s.name !== host(s.url) ? `Source: ${esc(s.name)}` : `Source: ${esc(host(s.url))}`} ↗</a>`).join(' ');
      const hz = window.cwHarm ? window.cwHarm.rate(i) : null;
      const harm = hz ? `<p class="harm harm-${hz.level}"><b>Risk to people: ${esc(window.cwHarm.LABEL[hz.level])}</b>${hz.level === 'unknown' ? '' : ` · ${esc(hz.why)}`}${hz.claimed && hz.level !== 'unknown' ? ' (if the claim is true)' : ''}</p>` : '';
      const extra = D >= 2 ? [i.data.length ? `Data involved: ${i.data.join(', ')}` : '', i.scale ? `Scale: ${i.scale}` : ''].filter(Boolean) : [];
      return `<article class="card ${esc(i.sev)} st-${esc(i.status)}"${i.id ? ` id="inc-${esc(i.id)}"` : ''}><div class="card-top"><span class="sev">${esc(i.sev)}</span><span class="st-badge st-${esc(i.status)}">${esc(STATUS_LABEL[i.status])}</span></div>
        <div class="inc-head">${badge(LOGOS.byIncident[i.id], i.org)}<h3>${esc(i.org)}</h3></div><div class="meta">${esc(new Date(i.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }))} · ${i.national ? 'National' : esc(i.states.join(', '))}${news ? ` · ${news} news article${news === 1 ? '' : 's'}` : ''}</div>
        ${harm}<p>${esc(D >= 2 ? i.what : first)}</p>${extra.length ? `<p class="small inc-extra">${extra.map(esc).join(' · ')}</p>` : ''}<span class="inc-srcs">${srcs}</span></article>`;
    };
    const conf = items.filter(incIsConfirmed), claimed = items.filter(i => i.status === 'claimed'), other = items.filter(i => !incIsConfirmed(i) && i.status !== 'claimed');
    let html = window.cwHarm ? '<p class="small muted harm-key"><b>Risk to people</b> rates what was taken from customers and staff, not what it cost the business. High: ID, bank, card or health details, or passwords, that can be used for fraud. Medium: names and contact details that make scam messages convincing. Low: business records only, or services down with no data taken.</p>' : '';
    const latest = (FEED.items || []).filter(x => ['news', 'official'].includes(kindOf(x)) && within(x, 2) && (x.cats || []).some(c => c === 'breach' || c === 'ransomware' || c === 'attack') && (!view.state || inState(x, view.state))).slice(0, D >= 2 ? 12 : 6);
    if (latest.length) html += `<div class="inc-latest" style="grid-column:1/-1"><h3>Newest reports · automatic</h3><p class="small muted">Headlines from the last 48 hours, found automatically and updated every few minutes. Some may be about incidents not yet on the checked list below. Each headline is the publisher's claim.</p><ul class="claims">${latest.map(x => `<li><a href="${esc(safe(x.url))}" target="_blank" rel="noopener nofollow">${esc(x.t)}</a> <span class="muted small">· ${esc(x.pub)} · ${esc(ago(x.ts))}</span></li>`).join('')}</ul></div>`;
    html += conf.map(card).join('') || '<p class="empty">No confirmed incidents for this area.</p>';
    if (claimed.length) html += `<div class="inc-sec"><h3>Claimed incidents · unverified</h3><p class="small muted">These are allegations, usually from a ransomware or extortion group's leak site, that the organisation has not confirmed. They are listed for awareness and should not be read as confirmed breaches.</p></div>` + claimed.map(card).join('');
    if (other.length) html += `<div class="inc-sec"><h3>Other reported incidents · not yet confirmed</h3><p class="small muted">Reported by media or other sources but not yet confirmed by the organisation or a regulator.</p></div>` + other.map(card).join('');
    const claims = (FEED.items || []).filter(x => kindOf(x) === 'claim' && within(x, 14) && (!view.state || inState(x, view.state) || !(x.states || []).length)).slice(0, D >= 2 ? 20 : 8);
    const checked = INC.updated || INC.generated;
    const sepOpen = new Set([...$('#incidents').querySelectorAll('details.inc-sep[open]')].map(d => d.dataset.g));
    for (const g of incGroups()) {
      const gc = g.items.filter(incIsConfirmed).length;
      html += `<details class="inc-sep" data-g="${esc(g.id)}"${sepOpen.has(g.id) ? ' open' : ''} style="grid-column:1/-1;margin-top:14px;padding-top:14px;border-top:1px dashed var(--line,#8884)"><summary style="cursor:pointer"><strong>${esc(g.title)}</strong> <span class="small muted">· ${g.items.length} ${g.items.length === 1 ? 'entry' : 'entries'}${gc !== g.items.length ? ` (${gc} confirmed)` : ''}, listed separately</span></summary>${g.note ? `<p class="small muted">${esc(g.note)}</p>` : ''}<div class="cards" style="margin-top:10px">${g.items.map(card).join('')}</div></details>`;
    }
    $('#incidents').innerHTML = html;
    $('#incidents').innerHTML += `<div class="inc-foot"><p class="small muted">Each confirmed card is checked by hand against the organisation's statement or major news, and the list was last checked ${checked ? esc(ago(Date.parse(checked))) : 'recently'}. ${claimed.length ? 'Cards marked "Claimed – unverified" are allegations the organisation has not confirmed. ' : ''}New reports land in the live feed first, about every 2 minutes.</p>` +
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
        return `<a class="svc${h ? ' hot' : ''}" href="${esc(safe(i.u))}" target="_blank" rel="noopener">${badge(LOGOS.byHost[bareHost(i.u)], short(i.n))}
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

  /* ---------- telemetry ---------- */
  let INTEL = null, intelAt = 0, intelLoad = null, pingTimer = 0, pingIdx = 0;
  const tl = { range: 1, kind: '', cat: '', sev: '', st: '', bt: 'brief', page: 0, sort: 'ts', dir: -1 };
  const SEVN = { 3: 'High', 2: 'Medium', 1: 'Low' }, SEVC = { 3: 'var(--crit)', 2: 'var(--high)', 1: 'var(--warn)' };
  const KINDN = { official: 'Official', news: 'News', claim: 'Ransom claim', video: 'TV clip', social: 'Social' };
  const CC = { US: 'United States', NL: 'Netherlands', DE: 'Germany', FR: 'France', GB: 'United Kingdom', RU: 'Russia', CN: 'China', SG: 'Singapore', CA: 'Canada', AU: 'Australia', JP: 'Japan', HK: 'Hong Kong', IN: 'India', BR: 'Brazil', UA: 'Ukraine', PL: 'Poland', RO: 'Romania', BG: 'Bulgaria', LT: 'Lithuania', SE: 'Sweden', FI: 'Finland', CH: 'Switzerland', IT: 'Italy', ES: 'Spain', TR: 'Turkey', KR: 'South Korea', VN: 'Vietnam', ID: 'Indonesia', MD: 'Moldova', SC: 'Seychelles', CZ: 'Czechia', AT: 'Austria', IR: 'Iran', ZA: 'South Africa', MX: 'Mexico', AR: 'Argentina', NZ: 'New Zealand', TH: 'Thailand', MY: 'Malaysia', LV: 'Latvia', EE: 'Estonia', BE: 'Belgium', IE: 'Ireland', PT: 'Portugal', GR: 'Greece', HU: 'Hungary', NO: 'Norway', DK: 'Denmark' };
  const PORTN = { 22: 'SSH', 23: 'Telnet', 25: 'SMTP', 53: 'DNS', 80: 'HTTP', 81: 'HTTP alt', 123: 'NTP', 443: 'HTTPS', 445: 'SMB', 1433: 'MS SQL', 2323: 'Telnet alt', 3389: 'Remote Desktop', 5060: 'SIP', 5555: 'Android debug', 5900: 'VNC', 6379: 'Redis', 8080: 'HTTP alt', 8443: 'HTTPS alt', 8888: 'HTTP alt', 9200: 'Elasticsearch', 37215: 'Huawei router', 52869: 'UPnP' };
  const ccName = c => CC[c] || c || '—';
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const nf = n => (n ?? 0).toLocaleString('en-AU');

  function loadIntel(force) {
    if (!force && INTEL && Date.now() - intelAt < 5 * 6e4) return Promise.resolve(INTEL);
    return intelLoad ||= fetch('data/intel.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(j => { INTEL = j; intelAt = Date.now(); return j; }).catch(() => INTEL).finally(() => { intelLoad = null; });
  }

  function tlBase() {
    let a = FEED.items || [];
    if (tl.kind) a = a.filter(x => kindOf(x) === tl.kind);
    if (tl.cat) a = a.filter(x => (x.cats || []).includes(tl.cat));
    if (tl.sev) a = a.filter(x => String(x.sev || 1) === tl.sev);
    if (tl.st) a = a.filter(x => inState(x, tl.st));
    return a;
  }
  const inRange = (x, days, off = 0) => { const age = Date.now() - x.ts; return age >= off * days * DAY && age < (off + 1) * days * DAY; };

  function spark(vals, color, w = 90, h = 26) {
    const max = Math.max(1, ...vals), n = vals.length;
    const pts = vals.map((v, i) => `${(i / Math.max(1, n - 1) * w).toFixed(1)},${(h - 2 - v / max * (h - 4)).toFixed(1)}`).join(' ');
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  }
  const kpiRow = (icon, label, val, color, title) => `<div class="kr"${title ? ` title="${esc(title)}"` : ''}><span><i aria-hidden="true">${icon}</i>${esc(label)}</span><b style="color:${color}">${esc(val)}</b></div>`;
  function buckets(items, days) {
    const n = days === 1 ? 24 : days === 7 ? 28 : 30, size = days * DAY / n, start = Date.now() - days * DAY;
    const b = [...Array(n)].map((_, i) => ({ t: start + i * size, all: 0, h: 0, m: 0 }));
    for (const x of items) { const i = Math.floor((x.ts - start) / size); if (i >= 0 && i < n) { b[i].all++; if (x.sev === 3) b[i].h++; else if (x.sev === 2) b[i].m++; } }
    return { b, size };
  }

  function renderKpis(cur, prev) {
    const R = tl.range, I = INTEL || {}, hi = cur.filter(x => x.sev === 3).length, hour = cur.filter(x => Date.now() - x.ts < 36e5).length;
    const diff = prev && prev.length ? Math.round((cur.length - prev.length) / prev.length * 100) : null;
    const { b } = buckets(cur, R), ok = (FEED.sources || []).filter(s => s.ok).length;
    $('#k-vol').innerHTML = `<div class="kh"><span>Report volume</span><i aria-hidden="true">◉</i></div>
      <div class="kbig"><b style="color:var(--accent)">${nf(cur.length)}</b>${spark(b.map(x => x.all), 'var(--accent)')}</div>
      <div class="ksub"><span>reports · current filter</span>${diff === null ? '' : `<span style="color:${diff > 0 ? 'var(--high)' : 'var(--ok)'}">${diff > 0 ? '▲' : diff < 0 ? '▼' : '•'} ${Math.abs(diff)}% vs previous</span>`}</div>
      ${kpiRow('⚠', 'High severity', nf(hi), 'var(--crit)')}${kpiRow('◷', 'In the last hour', nf(hour), 'var(--high)')}${kpiRow('✓', 'Sources working', `${ok}/${(FEED.sources || []).length}`, 'var(--ok)')}`;
    const kd = (I.kev && I.kev.byDay) || [], kr = kd.slice(-Math.min(R, 30)), kevN = kr.reduce((a, x) => a + x.n, 0), kevR = kr.reduce((a, x) => a + x.r, 0);
    const nv = I.nvd || {}, nd = nv.byDay || [], ndr = nd.slice(-Math.min(R, 7)), crit = ndr.reduce((a, x) => a + x.c, 0), allN = ndr.reduce((a, x) => a + x.c + x.h + x.m + x.l + x.n, 0);
    const claims = cur.filter(x => kindOf(x) === 'claim').length;
    $('#k-vuln').innerHTML = `<div class="kh"><span>New vulnerabilities</span><i aria-hidden="true">✶</i></div>
      <div class="kbig"><b style="color:var(--high)">${INTEL ? nf(allN) : '—'}</b>${spark(nd.map(x => x.c + x.h + x.m + x.l + x.n), 'var(--high)')}</div>
      <div class="ksub"><span>new CVEs published · ${R > 7 ? 'last 7 days (NVD keeps 7 here)' : R === 1 ? 'today' : 'last 7 days'}</span></div>
      ${kpiRow('⚡', 'Critical CVEs', INTEL ? nf(crit) : '—', 'var(--crit)', 'CVSS 9.0 to 10')}${kpiRow('☢', `Added to exploited list · ${R === 1 ? '24h' : R + 'd'}`, INTEL ? nf(kevN) : '—', 'var(--high)', 'CISA Known Exploited Vulnerabilities')}${kpiRow('🔒', 'Of those used by ransomware', INTEL ? nf(kevR) : '—', 'var(--ai)')}${kpiRow('☠', 'Ransomware claims on Australians', nf(claims), 'var(--crit)', 'Leak-site claims in the feed for this range')}`;
    const cats = {}; for (const x of cur) for (const c of x.cats || []) if (c !== 'general') cats[c] = (cats[c] || 0) + 1;
    const topCat = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
    const sts = Object.keys(STATES).map(s => [s, cur.filter(x => inState(x, s)).length]).sort((a, b) => b[1] - a[1]);
    const org = topOrgCounts(cur, 1)[0], c2 = I.c2 || {};
    const catTrend = topCat ? b.map((_, i) => 0) : [];
    if (topCat) { const { b: bb } = buckets(cur.filter(x => (x.cats || []).includes(topCat[0])), R); bb.forEach((x, i) => { catTrend[i] = x.all; }); }
    $('#k-land').innerHTML = `<div class="kh"><span>Threat landscape</span><i aria-hidden="true">◎</i></div>
      <div class="kbig"><b style="color:var(--ai)">${topCat ? esc(CAT[topCat[0]] || topCat[0]) : '—'}</b>${topCat ? spark(catTrend, 'var(--ai)') : ''}</div>
      <div class="ksub"><span>top category${topCat ? ` · ${pct(topCat[1], cur.length)}% of reports` : ''}</span></div>
      ${kpiRow('⌖', 'State named most', sts[0] && sts[0][1] ? STATES[sts[0][0]].n : '—', 'var(--high)')}${kpiRow('▣', 'Organisation named most', org ? org[0] : '—', 'var(--warn)')}${kpiRow('⛓', 'Botnet servers online', INTEL && c2.total !== undefined ? `${nf(c2.online)} of ${nf(c2.total)}` : '—', 'var(--ai)', 'abuse.ch Feodo Tracker, worldwide')}${kpiRow('☁', 'Critical CVEs this week', INTEL && I.nvd ? nf(I.nvd.bySev.CRITICAL) : '—', 'var(--accent)', 'NVD, worldwide, last 7 days')}`;
  }
  function topOrgCounts(items, n) {
    const c = new Map();
    for (const x of items) for (const o of x.orgs || []) { const k = short(o); if (/ReportCyber|Scamwatch|IDCARE|OAIC|Pwned|Equifax|Experian|illion|myGov|IDMatch/.test(k)) continue; c.set(k, (c.get(k) || 0) + 1); }
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  }

  function renderBrief(cur, prev) {
    const R = tl.range, I = INTEL || {}, span = R === 1 ? '24 hours' : R + ' days', body = $('#tl-brief-body');
    $$('.tl-brief-tabs [role=tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.bt === tl.bt)));
    const cats = {}; for (const x of cur) for (const c of x.cats || []) if (c !== 'general') cats[c] = (cats[c] || 0) + 1;
    const cs = Object.entries(cats).sort((a, b) => b[1] - a[1]);
    const sts = Object.keys(STATES).map(s => [s, cur.filter(x => inState(x, s)).length, prev ? prev.filter(x => inState(x, s)).length : 0]);
    if (tl.bt === 'brief') {
      const diff = prev && prev.length ? Math.round((cur.length - prev.length) / prev.length * 100) : null;
      const hi = cur.filter(x => x.sev === 3).length, top = sts.slice().sort((a, b) => b[1] - a[1]).filter(s => s[1]);
      let lead = cur.length ? `${nf(cur.length)} reports in the last ${span}${diff === null ? '' : diff === 0 ? ', the same as the ' + span + ' before' : `, ${diff > 0 ? 'up' : 'down'} ${Math.abs(diff)}% on the ${span} before`}, ${hi ? `with ${nf(hi)} rated high` : 'none rated high'}.` : `No reports match this filter in the last ${span}.`;
      let more = [];
      if (cs.length) more.push(`${CAT[cs[0][0]] || cs[0][0]} made up ${pct(cs[0][1], cur.length)}% of them${cs[1] ? `, then ${(CAT[cs[1][0]] || cs[1][0]).toLowerCase()} at ${pct(cs[1][1], cur.length)}%` : ''}.`);
      if (top.length) more.push(`${STATES[top[0][0]].n} was named most (${top[0][1]})${top[1] ? `, followed by ${STATES[top[1][0]].n} (${top[1][1]})` : ''}.`);
      if (I.kev) { const k = I.kev.byDay.slice(-Math.min(R, 30)), n = k.reduce((a, x) => a + x.n, 0), r = k.reduce((a, x) => a + x.r, 0); more.push(n ? `The US government added ${n} flaw${n > 1 ? 's' : ''} that criminals are already using to its exploited list${r ? `, ${r} linked to ransomware` : ''}.` : `No new flaws joined the US government's exploited list in this time.`); }
      if (I.c2 && I.c2.total) more.push(`abuse.ch is tracking ${nf(I.c2.total)} botnet control servers worldwide, ${nf(I.c2.online)} online now, most hosted in ${ccName((I.c2.byCountry[0] || [])[0])}.`);
      body.innerHTML = `<p class="tl-lead mono">${esc(lead)}</p><p class="small muted">${esc(more.join(' '))}</p>`;
    } else if (tl.bt === 'next') {
      if (!prev) { body.innerHTML = '<p class="small muted">Switch to 24H to see what is rising. News feeds drop older stories, so longer ranges can\'t be compared fairly.</p>'; return; }
      const rise = sts.map(([s, a, b]) => [s, a, b, a - b]).filter(x => x[3] > 0).sort((a, b) => b[3] - a[3]).slice(0, 4);
      const pc = {}; for (const x of prev) for (const c of x.cats || []) if (c !== 'general') pc[c] = (pc[c] || 0) + 1;
      const crise = cs.map(([c, n]) => [c, n, pc[c] || 0, n - (pc[c] || 0)]).filter(x => x[3] > 0).sort((a, b) => b[3] - a[3]).slice(0, 3);
      const po = new Map(topOrgCounts(prev, 50)), orgs = topOrgCounts(cur, 30).filter(([o, n]) => n >= 2 && n > (po.get(o) || 0) * 2).slice(0, 4);
      body.innerHTML = `<p class="small muted">What is rising compared with the ${span} before. A rise in reports can mean more attacks, or just more coverage.</p><div class="tl-next">
        <div><h4>States</h4>${rise.length ? `<ul>${rise.map(([s, a, b]) => `<li><b>${esc(STATES[s].n)}</b> <span class="mono">${b} → ${a}</span></li>`).join('')}</ul>` : '<p class="small muted">No state is rising.</p>'}</div>
        <div><h4>Categories</h4>${crise.length ? `<ul>${crise.map(([c, a, b]) => `<li><b>${esc(CAT[c] || c)}</b> <span class="mono">${b} → ${a}</span></li>`).join('')}</ul>` : '<p class="small muted">No category is rising.</p>'}</div>
        <div><h4>Organisations</h4>${orgs.length ? `<ul>${orgs.map(([o, n]) => `<li><b>${esc(o)}</b> <span class="mono">${po.get(o) || 0} → ${n}</span></li>`).join('')}</ul>` : '<p class="small muted">No organisation stands out.</p>'}</div></div>`;
    } else {
      const ic = (I.isc && I.isc.infocon) || '', lv = { green: ['Normal', 'var(--ok)'], yellow: ['Raised', 'var(--warn)'], orange: ['High', 'var(--high)'], red: ['Severe', 'var(--crit)'] }[ic];
      const ports = ((I.isc && I.isc.ports) || []).slice(0, 5);
      body.innerHTML = `<div class="tl-cond"><div class="tl-infocon" style="--c:${lv ? lv[1] : 'var(--dim)'}"><span class="mono small">Internet threat level · SANS ISC</span><b>${lv ? lv[0] : 'Not available'}</b>${ic ? `<span class="mono small muted">Infocon ${esc(ic)}</span>` : ''}</div>
        <div><p class="small muted">The SANS Internet Storm Center watches attack traffic around the world. Green means nothing unusual is going on.</p>${ports.length ? `<p class="small">Most scanned right now: ${ports.map(p => `<b>${esc(PORTN[p.port] || 'port ' + p.port)}</b>`).join(', ')}. Make sure anything you run on these is up to date and not open to the internet unless it has to be.</p>` : ''}</div></div>`;
    }
  }

  function renderTlMap(cur) {
    const g = $('#tl-states');
    if (!g.dataset.done && MAP.NSW) { g.innerHTML = Object.keys(STATES).map(s => `<path class="tls" data-st="${s}" d="${MAP[s].d}"><title>${esc(STATES[s].n)}</title></path>`).join(''); g.dataset.done = '1'; }
    const counts = Object.fromEntries(Object.keys(STATES).map(s => [s, cur.filter(x => inState(x, s))]));
    const max = Math.max(1, ...Object.values(counts).map(a => a.length));
    $$('#tl-states .tls').forEach(p => { const n = counts[p.dataset.st].length; p.style.setProperty('--k', (n / max).toFixed(3)); p.classList.toggle('sel', tl.st === p.dataset.st); p.querySelector('title').textContent = `${STATES[p.dataset.st].n}: ${n} reports`; });
    $('#tl-dots').innerHTML = Object.entries(counts).filter(([s, a]) => a.length && MAP[s]).map(([s, a]) => {
      const [x, y] = MAP[s].c, h = a.filter(i => i.sev === 3).length, m = a.filter(i => i.sev === 2).length, sev = h ? 3 : m ? 2 : 1, r = 6 + Math.sqrt(a.length / max) * 16;
      return `<g class="tld"><circle cx="${x}" cy="${y - 34}" r="${r.toFixed(1)}" fill="${SEVC[sev]}" fill-opacity=".22" stroke="${SEVC[sev]}"/><text x="${x}" y="${y - 30}" text-anchor="middle">${a.length}</text></g>`;
    }).join('');
    clearInterval(pingTimer);
    const live = cur.filter(x => (x.states || []).length).sort((a, b) => b.ts - a.ts).slice(0, 40);
    const step = () => {
      if (!live.length || document.hidden || view.tab !== 'tech') return;
      const x = live[pingIdx++ % live.length], s = x.states.find(s => MAP[s]); if (!s) return;
      const [cx, cy] = MAP[s].c, jx = cx + (Math.random() - .5) * 60, jy = cy + (Math.random() - .5) * 50, ang = Math.random() * Math.PI * 2, sx = jx + Math.cos(ang) * 420, sy = jy + Math.sin(ang) * 420;
      const col = SEVC[x.sev || 1], el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      el.innerHTML = `<line class="streak" x1="${sx.toFixed(0)}" y1="${sy.toFixed(0)}" x2="${jx.toFixed(0)}" y2="${jy.toFixed(0)}" stroke="${col}"/><circle class="hit" cx="${jx.toFixed(0)}" cy="${jy.toFixed(0)}" r="4" fill="${col}"/><circle class="hit-ring" cx="${jx.toFixed(0)}" cy="${jy.toFixed(0)}" r="5" stroke="${col}"/>`;
      $('#tl-pings').appendChild(el); setTimeout(() => el.remove(), 2600);
      $('#tl-live').innerHTML = `<span style="color:${col}">● ${esc(SEVN[x.sev || 1])}</span> ${esc(s)} · ${esc(ago(x.ts))} · ${esc(x.t)}`;
    };
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { step(); pingTimer = setInterval(step, 1800); }
    else if (live[0]) $('#tl-live').textContent = `Latest: ${live[0].t}`;
  }

  function renderFreq(cur) {
    const R = tl.range, { b, size } = buckets(cur, R), W = 640, H = 170, P = 22, n = b.length;
    const max = Math.max(1, ...b.map(x => x.all));
    const X = i => P + i / Math.max(1, n - 1) * (W - P * 2), Y = v => H - 18 - v / max * (H - 34);
    const line = k => b.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(x[k]).toFixed(1)}`).join('');
    const area = `${line('all')}L${X(n - 1).toFixed(1)},${H - 18}L${X(0).toFixed(1)},${H - 18}Z`;
    const lab = i => { const d = new Date(b[i].t + size); return R === 1 ? d.toLocaleTimeString('en-AU', { hour: 'numeric' }) : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }); };
    const ticks = [0, Math.floor(n / 3), Math.floor(2 * n / 3), n - 1];
    let grid = ''; for (const f of [0, .5, 1]) { const y = Y(max * f); grid += `<line x1="${P}" x2="${W - P}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="gl"/><text x="2" y="${(y + 3).toFixed(1)}">${Math.round(max * f)}</text>`; }
    $('#tl-freq').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Reports over time">${grid}<path d="${area}" class="ar"/><path d="${line('all')}" class="lt"/><path d="${line('h')}" class="lh"/><path d="${line('m')}" class="lm"/>${ticks.map(i => `<text x="${X(i).toFixed(1)}" y="${H - 3}" text-anchor="middle">${esc(lab(i))}</text>`).join('')}${b.map((x, i) => `<rect x="${(X(i) - (W - P * 2) / n / 2).toFixed(1)}" y="0" width="${((W - P * 2) / n).toFixed(1)}" height="${H}" fill="transparent"><title>${esc(lab(i))}: ${x.all} reports, ${x.h} high, ${x.m} medium</title></rect>`).join('')}</svg>`;
    const kinds = {}; for (const x of cur) { const k = kindOf(x); kinds[k] = (kinds[k] || 0) + 1; }
    const kc = { official: 'var(--accent)', news: 'var(--accent2)', claim: 'var(--crit)', video: 'var(--warn)', social: 'var(--ai)' }, tot = cur.length || 1;
    $('#tl-freq').insertAdjacentHTML('beforeend', R > 1 ? '<p class="mono small muted tl-fnote">Older days hold fewer reports because news feeds drop older stories.</p>' : '');
    $('#tl-kinds').innerHTML = `<div class="stk">${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span style="flex:${v};background:${kc[k] || 'var(--dim)'}" title="${esc(KINDN[k] || k)}: ${v}"></span>`).join('')}</div><div class="stk-l mono small">${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span><i style="background:${kc[k] || 'var(--dim)'}"></i>${esc(KINDN[k] || k)} ${pct(v, tot)}%</span>`).join('')}</div>`;
  }

  function renderIntelPanels() {
    const I = INTEL || {}, none = '<p class="empty small">Waiting for the next data run.</p>';
    const c2 = I.c2, isc = I.isc, kv = I.kev;
    $('#tl-c2cc').innerHTML = c2 && c2.byCountry.length ? bars(c2.byCountry.slice(0, 8).map(([c, n]) => [ccName(c), n])) : none;
    $('#tl-c2mw').innerHTML = c2 && c2.byMalware.length ? bars(c2.byMalware.slice(0, 8)) : none;
    $('#tl-uh').innerHTML = kv && kv.vendors && kv.vendors.length ? bars(kv.vendors.slice(0, 8)) : none;
    $('#tl-ports').innerHTML = isc && isc.ports.length ? bars(isc.ports.slice(0, 8).map(p => [`${p.port} ${PORTN[p.port] || ''}`.trim(), p.records])) : none;
    const kev = I.kev, nvd = I.nvd;
    $('#tl-kev-n').textContent = kev ? `${nf(kev.total)} in the catalogue` : '';
    $('#tl-kev').innerHTML = kev && kev.recent.length ? '<tr><th>Added</th><th>CVE</th><th>Product</th><th>Flaw</th><th>Ransomware</th></tr>' + kev.recent.map(v => `<tr><td>${esc(v.added.slice(5))}</td><td><a href="https://nvd.nist.gov/vuln/detail/${esc(encodeURIComponent(v.id))}" target="_blank" rel="noopener">${esc(v.id)}</a></td><td>${esc(v.vendor)} ${esc(v.product)}</td><td title="${esc(v.d)}">${esc(v.name)}</td><td class="${v.ransom ? 'bad' : ''}">${v.ransom ? 'Yes' : '—'}</td></tr>`).join('') : `<tr><td>${none}</td></tr>`;
    $('#tl-nvd-n').textContent = nvd ? `${nf(nvd.bySev.CRITICAL)} critical · ${nf(nvd.bySev.HIGH)} high · ${nf(nvd.total)} total` : '';
    $('#tl-nvd').innerHTML = nvd && nvd.critical.length ? '<tr><th>Published</th><th>CVE</th><th>Score</th><th>Summary</th></tr>' + nvd.critical.map(v => `<tr><td>${esc(String(v.pub || '').slice(5, 10))}</td><td><a href="https://nvd.nist.gov/vuln/detail/${esc(encodeURIComponent(v.id))}" target="_blank" rel="noopener">${esc(v.id)}</a></td><td class="bad">${esc(v.score ?? '')}</td><td>${esc(v.d)}</td></tr>`).join('') : `<tr><td>${none}</td></tr>`;
    $('#tl-c2-n').textContent = c2 ? `${nf(c2.new24)} new in 24h · not clickable on purpose` : '';
    $('#tl-c2').innerHTML = c2 && c2.recent.length ? '<tr><th>First seen</th><th>Address</th><th>Malware</th><th>Country</th><th>Status</th></tr>' + c2.recent.map(v => `<tr><td>${esc(String(v.first || '').slice(5, 16))}</td><td>${esc(v.ip)}:${esc(v.port)}</td><td>${esc(v.malware)}</td><td>${esc(ccName(v.cc))}</td><td class="${v.status === 'online' ? 'bad' : 'ok'}">${esc(v.status)}</td></tr>`).join('') : `<tr><td>${none}</td></tr>`;
  }

  function rawRows(cur) {
    let raw = cur.slice();
    if (view.rawq) { const q = view.rawq.toLowerCase(); raw = raw.filter(x => [x.t, x.pub, x.src, kindOf(x), ...(x.cats || []), ...(x.states || []), ...(x.orgs || []), ...(x.councils || []).map(c => c.n)].join(' ').toLowerCase().includes(q)); }
    const key = { ts: x => x.ts, sev: x => x.sev || 1, kind: x => kindOf(x), tags: x => (x.cats || []).join(' '), state: x => (x.states || []).join(' '), t: x => x.t, pub: x => x.pub || '' }[tl.sort];
    return raw.sort((a, b) => { const A = key(a), B = key(b); return (A > B ? 1 : A < B ? -1 : 0) * tl.dir; });
  }
  function renderRaw(cur) {
    const rows = rawRows(cur), per = 50, pages = Math.max(1, Math.ceil(rows.length / per));
    tl.page = Math.min(tl.page, pages - 1);
    const cols = [['ts', 'Time'], ['sev', 'Severity'], ['kind', 'Type'], ['tags', 'Category'], ['state', 'State'], ['t', 'Headline'], ['pub', 'Source']];
    $('#raw-n').textContent = `· ${nf(rows.length)}`;
    $('#raw').innerHTML = '<tr>' + cols.map(([k, n]) => `<th><button type="button" class="srt" data-sort="${k}" aria-sort="${tl.sort === k ? (tl.dir > 0 ? 'ascending' : 'descending') : 'none'}">${n}${tl.sort === k ? (tl.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`).join('') + '</tr>' +
      rows.slice(tl.page * per, tl.page * per + per).map(x => `<tr><td>${esc(new Date(x.ts).toLocaleString('en-AU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }))}</td><td><span class="sevp" style="--c:${SEVC[x.sev || 1]}">${esc(SEVN[x.sev || 1])}</span></td><td>${esc(KINDN[kindOf(x)] || kindOf(x))}</td><td>${esc((x.cats || []).map(c => CAT[c] || c).join(', '))}</td><td>${esc((x.states || []).join(' ') || '—')}</td><td><a href="${esc(safe(x.url))}" target="_blank" rel="noopener nofollow">${esc(x.t)}</a></td><td>${esc(x.pub)}</td></tr>`).join('');
    $('#raw-pg').textContent = `${tl.page + 1} / ${pages}`; $('#raw-prev').disabled = tl.page === 0; $('#raw-next').disabled = tl.page >= pages - 1;
  }
  function exportCsv() {
    const cur = tlBase().filter(x => inRange(x, tl.range)), rows = rawRows(cur);
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const csv = [['time_utc', 'severity', 'type', 'categories', 'states', 'headline', 'source', 'url'].join(','), ...rows.map(x => [new Date(x.ts).toISOString(), SEVN[x.sev || 1], kindOf(x), (x.cats || []).join(' '), (x.states || []).join(' '), x.t, x.pub, safe(x.url)].map(cell).join(','))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `cyber-watch-reports-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function renderTech() {
    if (!$('#tl-cat').options.length || $('#tl-cat').options.length < 2) {
      $('#tl-cat').innerHTML += Object.entries(CAT).filter(([k]) => k !== 'all').map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
      $('#tl-st').innerHTML += Object.entries(STATES).map(([k, v]) => `<option value="${k}">${esc(v.n)}</option>`).join('');
    }
    $$('.tl-seg button').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.range === tl.range)));
    const base = tlBase(), cur = base.filter(x => inRange(x, tl.range)), prev = tl.range === 1 ? base.filter(x => inRange(x, 1, 1)) : null;
    $('#tl-upd').textContent = `Reports ${FEED.updated ? ago(Date.parse(FEED.updated)) : '—'} · threat intel ${INTEL && INTEL.updated ? ago(Date.parse(INTEL.updated)) : 'loading'}`;
    renderKpis(cur, prev); renderBrief(cur, prev); renderTlMap(cur); renderFreq(cur);
    const cats = {}; for (const x of cur) for (const c of x.cats || []) cats[c] = (cats[c] || 0) + 1;
    $('#chart-cats').innerHTML = bars(Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, v]) => [CAT[k] || k, v]));
    $('#chart-states').innerHTML = bars(Object.keys(STATES).map(s => [s, cur.filter(x => inState(x, s)).length]).sort((a, b) => b[1] - a[1]));
    $('#tl-orgs').innerHTML = bars(topOrgCounts(cur, 8)) || '<p class="empty small">None named.</p>';
    const pubs = {}; for (const x of cur) if (x.pub) pubs[x.pub] = (pubs[x.pub] || 0) + 1;
    $('#tl-pubs').innerHTML = bars(Object.entries(pubs).sort((a, b) => b[1] - a[1]).slice(0, 8));
    renderIntelPanels(); renderRaw(cur);
    const ok = (FEED.sources || []).filter(s => s.ok).length, iok = INTEL ? INTEL.sources.filter(s => s.ok).length : 0;
    $('#pipeline').innerHTML = [
      ['reports built', FEED.updated ? new Date(FEED.updated).toISOString().replace('.000', '') : '—'],
      ['reports schedule', 'Cloudflare Worker every minute for the newest reports; GitHub Actions loop about every 2 min; site copy every 15 min'], ['served from', (FEED._via === 'live' ? 'cyber-live branch' : 'site copy (data/feed.json)') + (FEED._fast ? ' + fast Worker' : '')],
      ['intel built', INTEL && INTEL.updated ? new Date(INTEL.updated).toISOString().replace('.000', '') : '—'], ['intel schedule', 'every 30 min'],
      ['client poll', '60 s while visible'], ['sources ok', `${ok}/${(FEED.sources || []).length} reports · ${iok}/${INTEL ? INTEL.sources.length : 0} intel`], ['items held', `${(FEED.items || []).length} (30-day window)`],
      ['data', '<a href="data/feed.json" target="_blank">feed.json</a> · <a href="data/intel.json" target="_blank">intel.json</a> · <a href="data/services.json" target="_blank">services.json</a>'],
    ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${k === 'data' ? v : esc(v)}</dd>`).join('');
    $('#sources').innerHTML = '<tr><th>Source</th><th>Kind</th><th>Status</th><th>Items</th></tr>' + [...(FEED.sources || []), ...((INTEL && INTEL.sources) || []).map(s => ({ ...s, kind: 'intel · ' + s.licence }))].map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.kind || (s.official ? 'official' : 'news'))}</td><td class="${s.ok ? 'ok' : 'bad'}">${s.ok ? 'ok' : esc(s.error || 'failed')}</td><td>${s.ok ? nf(s.count) : '—'}</td></tr>`).join('');
    growBars($('[data-panel="tech"]'));
    if (!INTEL || Date.now() - intelAt > 5 * 6e4) loadIntel().then(j => { if (j && view.tab === 'tech' && view.depth === 3) { renderKpis(cur, prev); renderBrief(cur, prev); renderIntelPanels(); $('#tl-upd').textContent = `Reports ${FEED.updated ? ago(Date.parse(FEED.updated)) : '—'} · threat intel ${INTEL.updated ? ago(Date.parse(INTEL.updated)) : '—'}`; growBars($('[data-panel="tech"]')); } });
  }
  function wireTech() {
    $$('.tl-seg button').forEach(b => b.addEventListener('click', () => { tl.range = +b.dataset.range; tl.page = 0; renderTech(); }));
    [['#tl-kind', 'kind'], ['#tl-cat', 'cat'], ['#tl-sev', 'sev'], ['#tl-st', 'st']].forEach(([s, k]) => $(s).addEventListener('change', e => { tl[k] = e.target.value; tl.page = 0; renderTech(); }));
    $$('.tl-brief-tabs [role=tab]').forEach(b => b.addEventListener('click', () => { tl.bt = b.dataset.bt; renderTech(); }));
    $('#tl-states').addEventListener('click', e => { const p = e.target.closest('.tls'); if (!p) return; tl.st = tl.st === p.dataset.st ? '' : p.dataset.st; $('#tl-st').value = tl.st; tl.page = 0; renderTech(); });
    $('#raw').addEventListener('click', e => { const b = e.target.closest('.srt'); if (!b) return; if (tl.sort === b.dataset.sort) tl.dir *= -1; else { tl.sort = b.dataset.sort; tl.dir = b.dataset.sort === 'ts' || b.dataset.sort === 'sev' ? -1 : 1; } renderRaw(tlBase().filter(x => inRange(x, tl.range))); });
    $('#raw-prev').addEventListener('click', () => { tl.page--; renderRaw(tlBase().filter(x => inRange(x, tl.range))); });
    $('#raw-next').addEventListener('click', () => { tl.page++; renderRaw(tlBase().filter(x => inRange(x, tl.range))); });
    $('#tl-csv').addEventListener('click', exportCsv);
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
      const incsAll = incAll().filter(i => !st || i.national || i.states.includes(st)).sort((a, b) => b.date.localeCompare(a.date));
      const incs = incsAll.filter(incIsConfirmed).slice(0, 8), incsClaimed = incsAll.filter(i => !incIsConfirmed(i)).slice(0, 5);
      if (incs.length) {
        B.push({ h2: `Recent hacks and breaches${st ? ` affecting ${S.n}` : ''}` });
        incs.forEach(i => B.push({ link: `${i.org} (${new Date(i.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}${i.sev ? ', ' + i.sev : ''})`, url: (i.sources[0] || {}).url, d: i.what, showUrl: false }));
      }
      if (incsClaimed.length) {
        B.push({ h2: `Claimed incidents${st ? ` affecting ${S.n}` : ''}: unverified` });
        B.push({ small: 'These are allegations, usually from a ransomware or extortion group\'s leak site, that the organisation has not confirmed.' });
        incsClaimed.forEach(i => B.push({ link: `${i.org} (${new Date(i.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}, ${STATUS_LABEL[i.status].toLowerCase()})`, url: (i.sources[0] || {}).url, d: i.what, showUrl: false }));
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

  /* ---------- Community Resources: one list of local groups and services, searchable and sortable ---------- */
  const COMM = {}; let COMM_IDX = null, commIdxLoad = null, clEntries = [], clKey = '';
  const clState = { q: '', sort: 'rec', cat: 'all', limit: 15 };
  function loadCommIndex() {
    return commIdxLoad ||= fetch('data/community/index.json').then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(j => { COMM_IDX = j.councils || {}; return COMM_IDX; }).catch(() => { COMM_IDX = {}; return COMM_IDX; });
  }
  function ensureComm(st, lga) {
    const k = st + '|' + lga;
    if (!st || !lga || COMM[k]) return;
    COMM[k] = { loading: true, entries: [] };
    loadCommIndex().then(idx => {
      if (!(idx[st] || []).includes(lga)) { COMM[k] = { entries: [] }; return; }
      return fetch(`data/community/${st}/${slug(lga)}.json`).then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(j => { COMM[k] = j; if (view.state === st && view.lga === lga) renderScope(); });
    }).catch(() => { COMM[k] = { entries: [] }; });
  }
  const tidyCat = c => { c = String(c || 'Other'); return c.charAt(0).toUpperCase() + c.slice(1).replace(/\b(And|Of|The)\b/g, w => w.toLowerCase()).replace(/ ([A-Z])([a-z])/g, (m, a, b) => ' ' + a.toLowerCase() + b); };
  const OSM_CAT = { 'Police station': 'Emergency', 'Library': 'Libraries & learning', 'Neighbourhood house': 'Community houses', 'Service club': 'Service clubs', 'Council office': 'Council services' };
  const telHref = p => `tel:${esc(String(p).replace(/[^\d+]/g, ''))}`;
  const SRC_RANK = { checked: 0, council: 1, map: 2 };
  // the curated list, the council's own list and OpenStreetMap, merged into one set of entries
  function communityEntries(st, lga, town) {
    const out = [], seen = new Map();
    const add = e => {
      const key = e.n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + '|' + (e.town || '');
      const had = seen.get(key);
      if (had) { if (!had.ph && e.ph) had.ph = e.ph; return; }
      seen.set(key, e); out.push(e);
    };
    for (const e of (COMM[st + '|' + lga] || {}).entries || []) {
      if (town && e.town && e.town !== town) continue;
      add({ n: e.n, cat: e.cat, town: e.town || '', what: e.what || '', ph: e.ph || '', u: e.u, src: e.src || e.u, kind: 'checked' });
    }
    const C = listed(st, lga);
    for (const e of (C ? C.entries : [])) {
      if (town && e.town !== town) continue;
      add({ n: e.n, cat: tidyCat(e.type || e.grp || 'Community group'), town: e.town || '', ph: e.ph || '', em: e.em || '', u: /^https:/.test(e.web || '') ? e.web : '', src: e.u, fb: e.fb, ig: e.ig, held: e.held, kind: 'council' });
    }
    for (const p of local(st, lga).places) {
      if (town && p.town !== town) continue;
      add({ n: p.n, cat: OSM_CAT[p.t] || tidyCat(p.t), town: p.town || '', what: p.addr || '', ph: p.ph || '', em: p.em || '', u: /^https:/.test(p.web || '') ? p.web : '', src: osmUrl(p.osm), fb: p.fb, ig: p.ig, kind: 'map' });
    }
    return out;
  }
  function clSorted() {
    const { q, sort, cat } = clState, v = q.trim().toLowerCase();
    let es = clEntries.filter(e => (cat === 'all' || e.cat === cat) && (!v || `${e.n} ${e.cat} ${e.town} ${e.what}`.toLowerCase().includes(v)));
    const town = view.town ? view.town.n : '', nm = (a, b) => a.n.localeCompare(b.n);
    const cmp = {
      rec: (a, b) => ((b.town === town && !!town) - (a.town === town && !!town)) || (SRC_RANK[a.kind] - SRC_RANK[b.kind]) || a.cat.localeCompare(b.cat) || nm(a, b),
      name: nm,
      cat: (a, b) => a.cat.localeCompare(b.cat) || nm(a, b),
      town: (a, b) => ((a.town ? 0 : 1) - (b.town ? 0 : 1)) || a.town.localeCompare(b.town) || nm(a, b),
      phone: (a, b) => ((b.ph ? 1 : 0) - (a.ph ? 1 : 0)) || nm(a, b),
      src: (a, b) => (SRC_RANK[a.kind] - SRC_RANK[b.kind]) || nm(a, b),
    }[sort] || nm;
    return es.sort(cmp);
  }
  function clItem(e) {
    const name = e.u ? `<a href="${esc(safe(e.u))}" target="_blank" rel="noopener nofollow">${esc(e.n)}</a>` : esc(e.n);
    const bits = [];
    if (e.ph) bits.push(`<a href="${telHref(e.ph)}">${esc(e.ph)}</a>`);
    if (e.em) bits.push(`<a href="mailto:${esc(e.em)}">${esc(e.em)}</a>`);
    if (e.fb && /^https:/.test(e.fb)) bits.push(`<a href="${esc(e.fb)}" target="_blank" rel="noopener nofollow">Facebook</a>`);
    if (e.ig && /^https:/.test(e.ig)) bits.push(`<a href="${esc(e.ig)}" target="_blank" rel="noopener nofollow">Instagram</a>`);
    const srcLabel = e.kind === 'pin' ? 'OpenStreetMap' : e.kind === 'checked' ? 'checked source' : e.kind === 'council' ? (e.held ? "contacts on the council's page" : "council's page") : 'OpenStreetMap';
    if (/^https:/.test(e.src || '') && !(e.kind === 'checked' && e.src === e.u)) bits.push(`<a class="src" href="${esc(e.src)}" target="_blank" rel="noopener" title="Where this came from">${srcLabel}</a>`);
    else if (e.kind === 'checked') bits.push('<span class="src">checked</span>');
    const where = e.town || (view.lga ? (view.state === 'ACT' ? 'All districts' : 'Shire-wide') : '');
    return `<li class="cl-item k-${e.kind}"><span class="lp-name">${name}</span><span class="tag">${esc(e.cat)}</span>` +
      `<small>${esc(where)}${e.what ? ` · ${esc(e.what)}` : ''}</small><span class="lp-bits">${bits.join(' · ')}</span></li>`;
  }
  function renderCL(hit) {
    const list = $('#cl-list'); if (!list) return;
    const es = clSorted(); if (hit && hit.kind === 'pin') { es.splice(es.indexOf(hit), 1); es.unshift(hit); }
    const shown = es.slice(0, clState.limit);
    list.innerHTML = shown.length ? shown.map(e => e === hit ? clItem(e).replace('<li class="cl-item', '<li class="cl-item cl-hit') : clItem(e)).join('') : `<li class="muted small">Nothing matches${clState.q ? ` "${esc(clState.q)}"` : ''}. Try another word or pick All.</li>`;
    const more = $('#cl-more'); if (more) { more.hidden = es.length <= shown.length; more.textContent = `Show ${Math.min(30, es.length - shown.length)} more of ${es.length - shown.length}`; }
    const cnt = $('#cl-count'); if (cnt) cnt.textContent = `${es.length} of ${clEntries.length} shown${clState.cat !== 'all' ? ` in ${clState.cat}` : ''}${clState.q ? ` matching "${clState.q}"` : ''}.`;
    $$('#scope .cl-chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.clcat === clState.cat));
  }
  function communityBlock(st, lga, town) {
    const where = town || lga, key = `${st}|${lga}|${town || ''}`;
    if (key !== clKey) { clKey = key; clState.q = ''; clState.cat = 'all'; clState.limit = 15; }
    ensureComm(st, lga);
    if (townsOf(st, lga).length) prefetchStreets(st, lga);
    clEntries = communityEntries(st, lga, town);
    const T = TOWNS[st] || {}, Lst = LIST[st] || {}, CM = COMM[st + '|' + lga] || {};
    let h = `<h4>Local groups and contacts in ${esc(where)}${clEntries.length ? ` · ${clEntries.length}` : ''}</h4>`;
    if (!clEntries.length) {
      h += `<p class="small muted">${T.loading || Lst.loading || CM.loading ? 'Loading…' : `No local groups or contacts for ${esc(where)} are recorded yet. New ones are added as they're found.`}</p>`;
    } else {
      const cats = {}; clEntries.forEach(e => { cats[e.cat] = (cats[e.cat] || 0) + 1; });
      if (clState.cat !== 'all' && !cats[clState.cat]) clState.cat = 'all';
      const sorts = [['rec', 'Best match first'], ['name', 'Name A to Z'], ['cat', 'Type of group'], ['town', 'Town'], ['phone', 'Has a phone number'], ['src', 'Where it came from']];
      h += `<div class="cl-tools"><input class="search" id="cl-q" type="search" placeholder="Search ${clEntries.length} groups and services…" aria-label="Search local groups and services" value="${esc(clState.q)}">` +
        `<label class="cl-sort"><span>Sort</span><select id="cl-sort" aria-label="Sort the list">${sorts.map(([v, l]) => `<option value="${v}"${clState.sort === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>` +
        `<div class="cl-chips" role="group" aria-label="Show one type"><button type="button" class="cl-chip" data-clcat="all" aria-pressed="${clState.cat === 'all'}">All · ${clEntries.length}</button>` +
        Object.entries(cats).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c, n]) => `<button type="button" class="cl-chip" data-clcat="${esc(c)}" aria-pressed="${clState.cat === c}">${esc(c)} · ${n}</button>`).join('') + '</div>' +
        `<p class="small muted cl-count" id="cl-count" aria-live="polite"></p><ul class="local cl-list" id="cl-list"></ul><button type="button" class="more-local cl-more" id="cl-more" hidden></button>`;
    }
    const d = s => s ? new Date(s).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '';
    const parts = [];
    if (CM.entries && CM.entries.length) parts.push(`services checked by hand against each organisation's own site${CM.updated ? ` (${esc(d(CM.updated))})` : ''}`);
    if (listed(st, lga)) parts.push(`groups from the council's own directory${Lst.updated ? ` (${esc(d(Lst.updated))})` : ''}`);
    if (local(st, lga).places.length) parts.push(`places from OpenStreetMap${T.updated ? ` (${esc(d(T.updated))})` : ''}`);
    if (parts.length) h += `<p class="small muted src-note">This list joins ${listJoin(parts)}. Contact people's names, home addresses and mobile numbers stay on the source page. Details can change, so check before you go.</p>`;
    const q = encodeURIComponent(`${where} ${STATES[st] ? STATES[st].n : ''} community groups`);
    h += `<h4>Find more</h4><ul class="links search-links">` +
      `<li><a href="https://duckduckgo.com/?q=${q}" target="_blank" rel="noopener">Search the web for groups in ${esc(where)}<small>A web search, not a checked list.</small></a></li>` +
      `<li><a href="https://www.facebook.com/search/groups/?q=${encodeURIComponent(where + ' ' + (st || ''))}" target="_blank" rel="noopener">Search Facebook groups for ${esc(where)}<small>Local community pages often live here. Check a page is genuine before sharing details.</small></a></li></ul>`;
    return h;
  }
  const scopeEl = document.getElementById('scope');
  scopeEl.addEventListener('input', e => {
    if (e.target.id === 'cl-q') { clState.q = e.target.value; clState.limit = 15; renderCL(); if (clState.q.length > 2) trackLater('cl', 'search', { search_term: clState.q.slice(0, 60), area: 'community', council: view.lga || '' }); }
  });
  scopeEl.addEventListener('change', e => { if (e.target.id === 'cl-sort') { clState.sort = e.target.value; renderCL(); track('sort_community', { sort: clState.sort }); } });
  scopeEl.addEventListener('click', e => {
    const c = e.target.closest('.cl-chip'); if (c) { clState.cat = c.dataset.clcat; clState.limit = 15; renderCL(); return; }
    if (e.target.closest('#cl-more')) { clState.limit += 30; renderCL(); return; }
    const s = e.target.closest('[data-street]'); if (s) { const t = townsOf(view.state, view.lga).find(x => x.n === s.dataset.street); if (t) openStreets(view.state, view.lga, t); }
  });

  /* ---------- find your council or town: suggestions as you type, like tagging a friend ---------- */
  let taItems = [], taActive = -1;
  const shareWord = r => r >= 0.6 ? 'most of it' : r >= 0.4 ? 'about half' : r >= 0.15 ? 'part of it' : 'a small part';
  const mark = (s, v) => { const i = s.toLowerCase().indexOf(v); return i < 0 || !v ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + v.length)) + '</mark>' + esc(s.slice(i + v.length)); };
  async function taCandidates(raw) {
    const v = raw.toLowerCase(), out = [];
    if (/^\d{1,4}$/.test(raw)) {
      const pc = await loadPostcodes(); if (!pc) return [{ none: 'The postcode list didn\'t load. Try your council or town name.' }];
      const keys = Object.keys(pc).filter(k => k.startsWith(raw)).sort();
      for (const k of keys) {
        const hs = pc[k];
        for (const [st, n, r] of hs) {
          if (!STATES[st]) continue;
          out.push({ st, lga: n || '', main: `<b>${mark(k, raw)}</b> ${n ? esc(n) : esc(STATES[st].n)}`, sub: `${st}${hs.length > 1 ? ` · ${shareWord(r)}` : ''}${n ? '' : st === 'ACT' ? '' : " · council not on our map yet"}`, label: `${k} ${n || STATES[st].n}`, pc: k });
          if (out.length >= 8) break;
        }
        if (out.length >= 8) break;
      }
      if (!out.length) return [{ none: raw.length < 4 ? 'No postcodes start with ' + raw + '.' : `No council found for postcode ${raw}. It may be a PO box postcode.` }];
      return out;
    }
    if (v.length < 2) return [];
    const here = view.state;
    const lgas = Object.entries(LGAS).flatMap(([st, ns]) => (Array.isArray(ns) ? ns : []).map(n => ({ st, n })));
    const rank = (n) => { const l = n.toLowerCase(); return l.startsWith(v) ? 0 : l.split(/[\s-]+/).some(w => w.startsWith(v)) ? 1 : l.includes(v) ? 2 : 9; };
    const cs = lgas.map(x => ({ ...x, r: rank(x.n) })).filter(x => x.r < 9).sort((a, b) => a.r - b.r || ((b.st === here) - (a.st === here)) || a.n.localeCompare(b.n));
    const ts = [];
    for (const [st, T] of Object.entries(TOWNS)) for (const [lga, c] of Object.entries(T.councils || {})) for (const t of c.towns || []) { const r = rank(t.n); if (r < 2) ts.push({ st, lga, t, r }); }
    ts.sort((a, b) => a.r - b.r || ((b.st === here) - (a.st === here)) || ((b.t.pop || 0) - (a.t.pop || 0)));
    for (const x of ts.slice(0, 5)) out.push({ st: x.st, lga: x.lga, town: x.t.n, main: mark(x.t.n, v), sub: `${x.t.k === 'city' ? 'City' : x.t.k === 'town' ? 'Town' : x.t.k === 'suburb' ? 'Suburb' : 'Village'} in ${esc(x.lga)} · ${x.st}`, label: x.t.n });
    for (const x of cs.slice(0, 8 - out.length)) out.push({ st: x.st, lga: x.n, main: mark(x.n, v), sub: `Council · ${x.st}`, label: x.n });
    return out.length ? out : [{ none: `Nothing matches "${raw}". Try a postcode.` }];
  }
  function taShow(box, items) {
    let ul = $('#ta-list');
    if (!ul) { box.insertAdjacentHTML('afterend', '<ul class="ta" id="ta-list" role="listbox" aria-label="Suggestions" hidden></ul>'); ul = $('#ta-list'); ul.addEventListener('pointerdown', e => { const li = e.target.closest('[data-ti]'); if (li) { e.preventDefault(); taPick(+li.dataset.ti); } }); }
    taItems = items; taActive = items.length && !items[0].none ? 0 : -1;
    ul.innerHTML = items.map((x, i) => x.none ? `<li class="ta-none" role="presentation">${esc(x.none)}</li>` : `<li role="option" id="ta-${i}" data-ti="${i}" aria-selected="${i === taActive}"><span>${x.main}</span><small>${x.sub}</small></li>`).join('');
    ul.hidden = !items.length;
    box.setAttribute('aria-expanded', String(!!items.length));
    if (taActive >= 0) box.setAttribute('aria-activedescendant', 'ta-' + taActive); else box.removeAttribute('aria-activedescendant');
  }
  function taMove(d) {
    const opts = taItems.map((x, i) => x.none ? -1 : i).filter(i => i >= 0); if (!opts.length) return;
    const at = opts.indexOf(taActive); taActive = opts[(at + d + opts.length) % opts.length];
    $$('#ta-list [role=option]').forEach(li => li.setAttribute('aria-selected', String(+li.dataset.ti === taActive)));
    const box = $('#lga-q'); if (box) box.setAttribute('aria-activedescendant', 'ta-' + taActive);
    const li = $('#ta-' + taActive); if (li && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' });
  }
  function taPick(i) {
    const x = taItems[i]; if (!x || x.none) return;
    const ul = $('#ta-list'); if (ul) ul.hidden = true;
    track('pick_suggestion', { kind: x.town ? 'town' : x.pc ? 'postcode' : 'council', state: x.st, council: x.lga || '(none)' });
    revealNext = !!x.lga;
    go(x.st, x.lga, x.town);
    if (matchMedia('(max-width:760px)').matches) $('.ov-map').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  let taSeq = 0;
  function setupTypeahead(box) {
    box.setAttribute('role', 'combobox'); box.setAttribute('aria-autocomplete', 'list'); box.setAttribute('aria-controls', 'ta-list'); box.setAttribute('aria-expanded', 'false'); box.setAttribute('autocomplete', 'off');
    const run = async () => {
      const raw = box.value.trim(), n = ++taSeq;
      $$('#lga-list .lga').forEach(b => { b.hidden = /^\d+$/.test(raw) ? raw.length > 0 : !b.textContent.toLowerCase().includes(raw.toLowerCase()); });
      if (!raw) { taShow(box, []); return; }
      const items = await taCandidates(raw); if (n !== taSeq) return;
      taShow(box, items);
      if (/^\d{4}$/.test(raw)) trackLater('pc', 'search_postcode', { postcode: raw, matches: items.filter(x => !x.none).length, state: view.state || 'AU' });
    };
    box.addEventListener('input', run);
    box.addEventListener('focus', () => { loadPostcodes(); if (box.value.trim()) run(); });
    box.addEventListener('keydown', e => {
      const ul = $('#ta-list'), open = ul && !ul.hidden;
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) run(); else taMove(1); }
      else if (e.key === 'ArrowUp') { if (open) { e.preventDefault(); taMove(-1); } }
      else if (e.key === 'Enter') { if (open && taActive >= 0) { e.preventDefault(); taPick(taActive); } }
      else if (e.key === 'Escape') { if (open) { e.preventDefault(); ul.hidden = true; box.setAttribute('aria-expanded', 'false'); } }
    });
    box.addEventListener('blur', () => setTimeout(() => { const ul = $('#ta-list'); if (ul && document.activeElement !== box) { ul.hidden = true; box.setAttribute('aria-expanded', 'false'); } }, 150));
  }

  /* ---------- street map of a town: streets drawn as lines, with pins for everyday places ---------- */
  const PIN = {
    supermarket: ['🛒', 'Supermarkets', 1], 'food-shop': ['🥖', 'Food shops', 1], fuel: ['⛽', 'Fuel', 1], charging: ['🔌', 'EV charging', 1],
    atm: ['🏧', 'ATMs and banks', 1], toilets: ['🚻', 'Toilets', 1], pharmacy: ['💊', 'Pharmacies', 1], health: ['🩺', 'Doctors and hospital', 1],
    post: ['📮', 'Post office', 1], emergency: ['🚓', 'Police, fire, ambulance', 1], defib: ['❤️', 'Defibrillators', 1], library: ['📚', 'Library', 1],
    community: ['🏛️', 'Community halls', 1], info: ['ℹ️', 'Visitor info', 1], water: ['🚰', 'Drinking water', 0], playground: ['🛝', 'Playgrounds', 0],
    eat: ['☕', 'Cafés, food and pubs', 0], picnic: ['🧺', 'BBQ and picnic', 0], transport: ['🚌', 'Bus and train', 0], school: ['🏫', 'Schools and kinder', 0],
    stay: ['🛏️', 'Places to stay', 0], park: ['🌳', 'Parks', 0], sport: ['🏊', 'Sport and pools', 0], worship: ['⛪', 'Churches', 0], shop: ['🛍️', 'Other shops', 0],
  };
  // pins are grouped into a few kinds, each with its own colour, so the key stays short
  const PGRP = {
    shops: ['Shops & fuel', '🛒', ['supermarket', 'food-shop', 'fuel', 'atm', 'post'], 1],
    health: ['Health & help', '🩺', ['health', 'pharmacy', 'emergency', 'defib'], 1],
    loos: ['Toilets & water', '🚻', ['toilets', 'water'], 1],
    comm: ['Community', '🏛️', ['library', 'community', 'info'], 1],
    learn: ['Schools & churches', '🏫', ['school', 'worship'], 0],
    eat: ['Eat, stay & shop', '☕', ['eat', 'stay', 'shop'], 0],
    out: ['Parks & sport', '🌳', ['park', 'playground', 'picnic', 'sport'], 0],
    move: ['Getting around', '🚌', ['transport', 'charging'], 0],
  };
  const PG = {}; Object.entries(PGRP).forEach(([g, v]) => v[2].forEach(k => { PG[k] = g; }));
  const smOn = new Set(Object.keys(PGRP).filter(g => PGRP[g][3]));
  const pinOn = k => smOn.has(PG[k] || 'eat');
  const SM = { data: null, vb: null, full: null, town: null };
  const KX = Math.cos(26 * Math.PI / 180) * 20;
  const townLatLon = t => [-9.5 - t.y / 20, t.x / KX + 112.5];
  function pinCat(t) {
    const a = t.amenity, s = t.shop, tr = t.tourism, l = t.leisure;
    if (s === 'supermarket') return 'supermarket';
    if (/^(convenience|general|greengrocer|butcher|bakery)$/.test(s)) return 'food-shop';
    if (s === 'chemist' || a === 'pharmacy') return 'pharmacy';
    if (/^(hardware|newsagent)$/.test(s) || a === 'veterinary') return 'shop';
    if (a === 'fuel') return 'fuel'; if (a === 'charging_station') return 'charging';
    if (a === 'atm' || a === 'bank') return 'atm'; if (a === 'toilets') return 'toilets';
    if (/^(hospital|doctors|clinic|dentist)$/.test(a)) return 'health'; if (a === 'post_office') return 'post';
    if (/^(police|fire_station|ambulance_station)$/.test(a)) return 'emergency'; if (t.emergency === 'defibrillator') return 'defib';
    if (a === 'library') return 'library'; if (/^(community_centre|townhall|social_facility|marketplace)$/.test(a)) return 'community';
    if (/^(cafe|restaurant|fast_food|pub)$/.test(a)) return 'eat'; if (/^(school|kindergarten|childcare)$/.test(a)) return 'school';
    if (a === 'place_of_worship') return 'worship'; if (a === 'drinking_water') return 'water';
    if (a === 'bbq' || tr === 'picnic_site' || a === 'shelter') return 'picnic';
    if (a === 'bus_station' || t.highway === 'bus_stop' || t.railway === 'station') return 'transport';
    if (tr === 'information' || tr === 'museum') return 'info'; if (/^(camp_site|caravan_site|motel|hotel|guest_house)$/.test(tr)) return 'stay';
    if (l === 'playground') return 'playground'; if (l === 'park' || l === 'dog_park') return 'park'; if (/^(sports_centre|swimming_pool|pitch)$/.test(l)) return 'sport';
    return null;
  }
  const ROADC = { motorway: 1, trunk: 1, primary: 1, secondary: 2, tertiary: 2, unclassified: 3, residential: 3, living_street: 3, service: 4, track: 5, footway: 6, path: 6, cycleway: 6, pedestrian: 6, steps: 6, bridleway: 6 };
  // used only for towns without a prebuilt map: asks the public Overpass server directly
  async function liveStreets(t) {
    const [lat, lon] = townLatLon(t), r = { city: 3000, town: 1800, village: 1100 }[t.k] || 1000, A = `(around:${r},${lat.toFixed(6)},${lon.toFixed(6)})`;
    const q = `[out:json][timeout:60];(way["highway"]["highway"!~"^(proposed|construction|abandoned|platform|raceway)$"]${A};way["waterway"~"^(river|stream)$"]${A};way["natural"="coastline"]${A};way["railway"="rail"]${A};)->.w;.w out geom;` +
      `(nwr["shop"~"^(supermarket|convenience|general|bakery|butcher|greengrocer|chemist|hardware|newsagent)$"]${A};nwr["amenity"~"^(fuel|charging_station|atm|bank|toilets|pharmacy|post_office|hospital|doctors|clinic|dentist|police|fire_station|ambulance_station|library|community_centre|townhall|social_facility|cafe|restaurant|fast_food|pub|bus_station|drinking_water|bbq|place_of_worship|school|kindergarten|childcare)$"]${A};nwr["tourism"~"^(information|camp_site|caravan_site|picnic_site|motel|hotel|museum)$"]${A};nwr["leisure"="playground"]${A};nwr["leisure"~"^(park|sports_centre|swimming_pool)$"]["name"]${A};node["emergency"="defibrillator"]${A};nwr["railway"="station"]${A};);out center tags;`;
    const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    if (!res.ok) throw new Error(res.status);
    const els = (await res.json()).elements || [], mx = 111320 * Math.cos(lat * Math.PI / 180), my = 110540;
    const xy = (la, lo) => [Math.round((lo - lon) * mx), Math.round(-(la - lat) * my)];
    const ways = [], pois = [];
    for (const e of els) {
      const g = e.tags || {};
      if (e.type === 'way' && e.geometry) { ways.push([g.highway ? (ROADC[g.highway] || 4) : g.railway ? 8 : 7, g.name || '', e.geometry.flatMap(p => xy(p.lat, p.lon))]); continue; }
      const c = pinCat(g); if (!c) continue;
      const la = e.lat ?? (e.center || {}).lat, lo = e.lon ?? (e.center || {}).lon; if (la == null) continue;
      const [x, y] = xy(la, lo), o = { c, x, y, id: e.type[0] + e.id };
      if (g.name || g.brand) o.n = g.name || g.brand;
      const ad = [g['addr:housenumber'], g['addr:street']].filter(Boolean).join(' '); if (ad) o.a = ad;
      if (g.opening_hours) o.h = g.opening_hours;
      const ph = g.phone || g['contact:phone']; if (ph && !/^(\+?614|04)/.test(ph.replace(/\s/g, ''))) o.ph = ph;
      const w = g.website || g['contact:website']; if (/^https:\/\//.test(w || '')) o.w = w;
      if (g.wheelchair === 'yes') o.wc = 1; if (c === 'defib' && g['defibrillator:location']) o.l = g['defibrillator:location'];
      pois.push(o);
    }
    return { town: t.n, lat, lon, r, source: 'OpenStreetMap contributors, ODbL', updated: new Date().toISOString(), live: true, ways, pois };
  }
  function openStreets(st, lga, t) {
    if (!t) return;
    if (!OWN_MAP) {   // the Community Map shows the town, with its shops, fuel, ATMs and toilets, once zoomed in
      if (!view.town || view.town.n !== t.n || view.lga !== lga) go(st, lga, t.n);
      const m = $('.ov-map'); if (m) m.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    let box = $('#streets');
    const stage = $('.map-stage');
    if (!box) {
      stage.insertAdjacentHTML('beforeend', `<div class="streets" id="streets" role="dialog" aria-label="Street map" hidden>
        <div class="sm-head"><div><b id="sm-title"></b><small id="sm-sub">Street map with community places</small></div><button type="button" class="sm-x" data-smx aria-label="Close the street map">×</button></div>
        <div class="sm-cats" id="sm-cats" role="group" aria-label="Show or hide kinds of places"></div>
        <div class="sm-view"><svg id="sm-svg" role="img" aria-label="Street map"></svg>
          <div class="map-zoom sm-zoom" role="group" aria-label="Zoom the street map"><button type="button" data-smz="in" aria-label="Zoom in">+</button><button type="button" data-smz="out" aria-label="Zoom out">−</button><button type="button" data-smz="reset" aria-label="Reset view">⟲</button></div>
          <div class="sm-card" id="sm-card" hidden></div><p class="sm-msg" id="sm-msg" hidden></p></div>
        <p class="sm-attr">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> <span id="sm-upd"></span></p></div>`);
      box = $('#streets');
      box.addEventListener('click', e => {
        if (e.target.closest('[data-smx]')) { closeStreets(); return; }
        const c = e.target.closest('[data-smc]'); if (c) { const k = c.dataset.smc; smOn.has(k) ? smOn.delete(k) : smOn.add(k); SM.pinned = null; smHideCard(); drawStreets(); return; }
        const gl = e.target.closest('[data-cardlist]'); if (gl) { const i = +gl.dataset.cardlist; if (document.body.classList.contains('sm-open') && getComputedStyle($('#streets')).position === 'fixed') closeStreets(); smGoToListing(i, true); return; }
        const z = e.target.closest('[data-smz]'); if (z) { const k = z.dataset.smz; if (k === 'reset') { SM.vb = SM.full.slice(); smApply(); } else smZoom(k === 'in' ? 0.6 : 1.6); return; }
        if (e.target.closest('[data-cardx]')) { SM.pinned = null; smHideCard(); }
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) closeStreets(); });
      smPanZoom($('#sm-svg'));
    }
    $('#sm-title').textContent = t.n; smHideCard(); $('#sm-upd').textContent = '';
    const msg = $('#sm-msg'); msg.hidden = true;
    $('#sm-svg').innerHTML = ''; $('#sm-cats').innerHTML = '';
    box.hidden = false; SM.town = t.n; SM.data = null; SM.pinned = null;
    document.body.classList.add('sm-open');
    track('open_street_map', { state: st, council: lga, town: t.n });
    const t0 = performance.now();
    // only say "loading" if the map isn't already in memory a moment later
    const slow = setTimeout(() => { if (SM.town === t.n && !SM.data) { msg.textContent = `Loading the street map of ${t.n}…`; msg.hidden = false; } }, 120);
    smGet(st, lga, t).then(d => {
      clearTimeout(slow); if (SM.town !== t.n) return;
      smShow(d); SM.ms = Math.round(performance.now() - t0);
    }).catch(() => {
      clearTimeout(slow); if (SM.town !== t.n) return;
      const [la, lo] = townLatLon(t);
      const asked = askBuild(st, lga);
      msg.innerHTML = `<span>The street map of ${esc(t.n)} isn't ready yet. <span id="sm-ask">${asked ? 'I&#39;ve asked for it to be built now. It usually appears within 15 minutes.' : 'It&#39;s added when the weekly map update reaches this area.'}</span><br><br>` +
        `<button type="button" class="cl-more" id="sm-live">Load it live from OpenStreetMap</button><small>This can take 30 seconds or more.</small><br>` +
        `<a href="https://www.openstreetmap.org/#map=16/${la.toFixed(5)}/${lo.toFixed(5)}" target="_blank" rel="noopener">Open ${esc(t.n)} on openstreetmap.org</a></span>`;
      msg.hidden = false;
      $('#sm-live').addEventListener('click', () => {
        msg.textContent = `Asking OpenStreetMap for the streets of ${t.n}. This can take 30 seconds or more…`;
        liveStreets(t).then(d => { SMC.set(smKey(st, lga, t), Promise.resolve(d)); if (SM.town === t.n) smShow(d); })
          .catch(() => { if (SM.town === t.n) msg.textContent = `OpenStreetMap didn't answer just now. Try again in a minute.`; });
      });
    });
  }
  // when a visitor opens a town with no map yet, ask the build relay to make that council's maps.
  // The relay holds the GitHub token; the site only knows its address. Empty means off.
  const MAP_RELAY = (document.querySelector('meta[name="map-relay"]') || {}).content || '';
  const askedBuild = new Set();
  function askBuild(st, lga) {
    if (!/^https:\/\//.test(MAP_RELAY)) return false;
    const k = st + '|' + lga; if (askedBuild.has(k)) return true; askedBuild.add(k);
    fetch(MAP_RELAY, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ state: st, council: lga }) })
      .then(r => r.json()).then(j => { const el = $('#sm-ask'); if (!el) return;
        if (j.status === 'built') el.textContent = 'It was built recently. Reload the page to see it.';
        else if (j.status === 'busy' || j.status === 'error') el.textContent = 'It\'s added when the weekly map update reaches this area.'; })
      .catch(() => {});
    track('ask_map_build', { state: st, council: lga });
    return true;
  }
  // street maps are built ahead of time (weekly) and kept in memory once loaded
  const SMC = new Map(), smIdx = {};
  const smKey = (st, lga, t) => `data/streets/${st}/${slug(lga)}/${slug(t.n)}.json`;
  function smGet(st, lga, t) {
    const k = smKey(st, lga, t);
    if (!SMC.has(k)) { const p = fetch(k).then(r => r.ok ? r.json() : Promise.reject(r.status)); p.catch(() => SMC.delete(k)); SMC.set(k, p); }
    return SMC.get(k);
  }
  // when a council or town is opened, fetch its bigger towns' maps quietly in the background
  function prefetchStreets(st, lga) {
    const k = st + '|' + lga; if (!st || !lga || smIdx[k]) return;
    smIdx[k] = fetch(`data/streets/${st}/${slug(lga)}/index.json`).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(ix => {
      const have = new Set((ix.towns || []).map(x => x.n)), ts = townsOf(st, lga).filter(t => have.has(t.n) && (t.k === 'city' || t.k === 'town'));
      const save = navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || ''));
      if (save) return ix;
      let i = 0; const next = () => { if (i < ts.length) { smGet(st, lga, ts[i++]).finally(() => setTimeout(next, 50)); } };
      (window.requestIdleCallback || (f => setTimeout(f, 300)))(next);
      return ix;
    }).catch(() => null);
    smIdx[k].finally(() => setTimeout(() => prefetchNear(st, lga), 1500));
  }
  // then the councils next door: any council with a town within about 60 km of this one's towns
  const nearDone = new Set();
  function prefetchNear(st, lga) {
    if (nearDone.has(st + '|' + lga)) return; nearDone.add(st + '|' + lga);
    const save = navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || ''));
    const C = (TOWNS[st] || {}).councils || {}, mine = (C[lga] || {}).towns || []; if (save || !mine.length) return;
    const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2, R2 = 11 * 11; // 1 map unit is about 5.5 km
    const near = Object.entries(C).filter(([n, c]) => n !== lga && (c.towns || []).some(t => mine.some(m => d2(t, m) < R2)))
      .map(([n, c]) => [n, Math.min(...c.towns.map(t => Math.min(...mine.map(m => d2(t, m)))))]).sort((a, b) => a[1] - b[1]).slice(0, 6);
    // only the index files and the biggest town of each, so it stays light
    let i = 0; const next = () => {
      if (i >= near.length) return; const [n] = near[i++], k = st + '|' + n;
      if (!smIdx[k]) smIdx[k] = fetch(`data/streets/${st}/${slug(n)}/index.json`).then(r => r.ok ? r.json() : Promise.reject(r.status)).catch(() => null);
      smIdx[k].then(ix => {
        const have = new Set(((ix || {}).towns || []).map(x => x.n));
        const big = ((C[n] || {}).towns || []).filter(t => have.has(t.n)).sort((a, b) => (b.pop || 0) - (a.pop || 0))[0];
        return big ? smGet(st, n, big).catch(() => null) : null;
      }).finally(() => (window.requestIdleCallback || (f => setTimeout(f, 300)))(next));
    };
    (window.requestIdleCallback || (f => setTimeout(f, 300)))(next);
  }
  function smShow(d) {
    const msg = $('#sm-msg'); msg.hidden = true;
    SM.data = d; const R = d.r * 1.08; SM.full = [-R, -R, 2 * R, 2 * R]; SM.vb = SM.full.slice();
    drawStreets();
    $('#sm-upd').textContent = d.updated ? `· ${d.live ? 'loaded just now' : 'updated ' + new Date(d.updated).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}` : '';
  }
  function closeStreets() { const b = $('#streets'); if (b) b.hidden = true; SM.town = null; document.body.classList.remove('sm-open'); }
  function smUnit() { const svg = $('#sm-svg'), r = svg.getBoundingClientRect(); return Math.max(SM.vb[2] / (r.width || 360), SM.vb[3] / (r.height || 360)); }
  function drawStreets() {
    const d = SM.data, svg = $('#sm-svg'); if (!d) return;
    const counts = {}; d.pois.forEach(p => { counts[p.c] = (counts[p.c] || 0) + 1; });
    const gc = {}; Object.entries(counts).forEach(([k, n]) => { const g = PG[k] || 'eat'; gc[g] = (gc[g] || 0) + n; });
    $('#sm-cats').innerHTML = Object.keys(PGRP).filter(g => gc[g]).map(g => `<button type="button" class="sm-cat g-${g}" data-smc="${g}" aria-pressed="${smOn.has(g)}" title="${esc(PGRP[g][2].filter(k => counts[k]).map(k => PIN[k][1]).join(', '))}"><i aria-hidden="true"></i>${esc(PGRP[g][0])} <small>${gc[g]}</small></button>`).join('') || '<span class="small muted">No community places are mapped here yet.</span>';
    const cls = ['', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'wat', 'rail'];
    const path = a => { let s = ''; for (let i = 0; i < a.length; i += 2) s += (i ? 'L' : 'M') + a[i] + ' ' + a[i + 1]; return s; };
    const byC = {}; d.ways.forEach(w => { (byC[w[0]] ||= []).push(path(w[2])); });
    let h = `<rect class="sm-bg" x="${-d.r * 3}" y="${-d.r * 3}" width="${d.r * 6}" height="${d.r * 6}"/>`;
    for (const c of [7, 6, 5, 4, 3, 2, 1, 8]) if (byC[c]) h += `<path class="sm-w ${cls[c]}" d="${byC[c].join('')}"/>`;
    // one label for each named street, on its longest straight piece
    const best = {};
    d.ways.forEach(w => { if (w[0] > 3 || !w[1]) return; const a = w[2]; for (let i = 0; i + 3 < a.length; i += 2) { const L = Math.hypot(a[i + 2] - a[i], a[i + 3] - a[i + 1]); if (!best[w[1]] || L > best[w[1]].L) best[w[1]] = { L, x0: a[i], y0: a[i + 1], x1: a[i + 2], y1: a[i + 3], c: w[0] }; } });
    h += '<g id="sm-names">' + Object.entries(best).filter(([, b]) => b.L > 60).map(([n, b]) => { let ang = Math.atan2(b.y1 - b.y0, b.x1 - b.x0) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180; return `<text class="sm-name c${b.c}" data-len="${b.L.toFixed(0)}" transform="translate(${((b.x0 + b.x1) / 2).toFixed(0)} ${((b.y0 + b.y1) / 2).toFixed(0)}) rotate(${ang.toFixed(1)})">${esc(n)}</text>`; }).join('') + '</g>';
    h += `<g class="sm-centre"><circle r="1" cx="0" cy="0"/></g><g id="sm-pins">` + d.pois.map((p, i) => pinOn(p.c) ? `<g class="pin g-${PG[p.c] || 'eat'}" data-pin="${i}" role="button" tabindex="0" aria-label="${esc((p.n || PIN[p.c][1]) + ', ' + PIN[p.c][1])}" data-x="${p.x}" data-y="${p.y}"><circle r="11"/><text dy="4">${PIN[p.c][0]}</text></g>` : '').join('') + '</g>';
    svg.innerHTML = h;
    smApply();
  }
  function smApply() {
    const svg = $('#sm-svg'); if (!SM.vb) return;
    svg.setAttribute('viewBox', SM.vb.map(v => v.toFixed(1)).join(' '));
    const u = smUnit();
    svg.style.setProperty('--u', u);
    // when many pins are on screen, draw them as small coloured dots; zoom in to see their icons
    const v = SM.vb, pins = $$('#sm-pins .pin');
    let inView = 0; pins.forEach(g => { const x = +g.dataset.x, y = +g.dataset.y; if (x >= v[0] && x <= v[0] + v[2] && y >= v[1] && y <= v[1] + v[3]) inView++; });
    const dots = inView > 35, pg = $('#sm-pins'); if (pg) pg.classList.toggle('dots', dots);
    pins.forEach(g => { const big = !dots || g.classList.contains('sel') || g.classList.contains('hov'); g.setAttribute('transform', `translate(${g.dataset.x} ${g.dataset.y}) scale(${(u * (big ? 1 : 0.42)).toFixed(4)})`); });
    $$('#sm-names text').forEach(t => { const px = t.classList.contains('c1') ? 12 : 10.5; t.style.fontSize = (px * u).toFixed(2) + 'px'; t.style.strokeWidth = (3 * u).toFixed(2) + 'px'; t.style.display = (+t.dataset.len / u > t.textContent.length * px * 0.55) ? '' : 'none'; });
    const c = $('#streets .sm-centre circle'); if (c) c.setAttribute('r', (5 * u).toFixed(2));
    smPlaceCard();
  }
  function smZoom(f, cx, cy) {
    const v = SM.vb; if (!v) return;
    const w = Math.min(SM.full[2] * 1.6, Math.max(120, v[2] * f)), k = w / v[2];
    cx = cx ?? v[0] + v[2] / 2; cy = cy ?? v[1] + v[3] / 2;
    SM.vb = [cx - (cx - v[0]) * k, cy - (cy - v[1]) * k, w, v[3] * k]; smApply();
  }
  function smShowPin(i, hover) {
    const p = SM.data.pois[i], d = SM.data, card = $('#sm-card'); if (!p) return;
    const lat = d.lat - p.y / 110540, lon = d.lon + p.x / (111320 * Math.cos(d.lat * Math.PI / 180));
    const lines = [];
    if (p.a) lines.push(esc(p.a));
    if (p.h) lines.push('Hours: ' + esc(p.h));
    if (p.l) lines.push(esc(p.l));
    const flags = [p.wc && 'Wheelchair access', p.bc && 'Baby change', p.ds && 'Diesel'].filter(Boolean);
    const links = [];
    if (p.ph) links.push(`<a href="${telHref(p.ph)}">${esc(p.ph)}</a>`);
    if (p.w && /^https:/.test(p.w)) links.push(`<a href="${esc(p.w)}" target="_blank" rel="noopener nofollow">Website</a>`);
    links.push(`<a href="https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}" target="_blank" rel="noopener">Directions</a>`);
    if (p.id) links.push(`<a class="src" href="${osmUrl(p.id)}" target="_blank" rel="noopener nofollow">source</a>`);
    const open = p.h ? openNow(p.h) : null;
    card.innerHTML = `<button type="button" class="pc-x" data-cardx aria-label="Close">×</button><b><span aria-hidden="true">${PIN[p.c][0]}</span> ${esc(p.n || PIN[p.c][1].replace(/s$/, ''))}</b>` +
      `<span class="pc-tags"><span class="tag">${esc(PIN[p.c][1])}</span>${open === true ? '<span class="tag pc-open">Open now</span>' : open === false ? '<span class="tag pc-shut">Closed now</span>' : ''}</span>` +
      (lines.length ? `<small>${lines.join('<br>')}</small>` : '') + (flags.length ? `<small>${esc(flags.join(' · '))}</small>` : '') + `<span class="lp-bits">${links.join(' · ')}</span>` +
      (hover ? '<small class="pc-hint">Click the pin to see it in the list</small>' : `<button type="button" class="pc-list" data-cardlist="${i}">Show in the list →</button>`);
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', p.n || PIN[p.c][1]);
    card.hidden = false; SM.sel = i; card.classList.toggle('hover', !!hover);
    $$('#sm-pins .pin.sel').forEach(g => g.classList.remove('sel'));
    const g = $(`#sm-pins [data-pin="${i}"]`); if (g) { g.classList.add('sel'); g.parentNode.appendChild(g); }
    smApply();
    if (!hover) track('select_pin', { town: SM.town || '', kind: p.c });
  }
  // keep the pop-up next to its pin while the map is panned or zoomed
  function smPlaceCard() {
    const card = $('#sm-card'); if (!card || card.hidden || SM.sel == null) return;
    const g = $(`#sm-pins [data-pin="${SM.sel}"]`), view = card.parentNode;
    if (!g) { smHideCard(); return; }
    const pr = g.getBoundingClientRect(), vr = view.getBoundingClientRect();
    if (!vr.width) return;
    const x = pr.left + pr.width / 2 - vr.left, yTop = pr.top - vr.top, yBot = pr.bottom - vr.top;
    const off = x < 0 || x > vr.width || yBot < 0 || yTop > vr.height;
    card.style.visibility = off ? 'hidden' : '';
    const w = card.offsetWidth, h = card.offsetHeight;
    const left = Math.max(8, Math.min(vr.width - w - 8, x - w / 2));
    const below = yTop - h - 14 < 8;
    card.classList.toggle('below', below);
    card.style.left = left + 'px'; card.style.right = 'auto'; card.style.bottom = 'auto';
    card.style.top = (below ? yBot + 12 : yTop - h - 12) + 'px';
    card.style.setProperty('--ax', Math.max(14, Math.min(w - 14, x - left)) + 'px');
  }
  function smHideCard() { const c = $('#sm-card'); if (c) c.hidden = true; SM.sel = null; $$('#sm-pins .pin.sel').forEach(g => g.classList.remove('sel')); if (SM.vb) smApply(); }
  // find a map pin in the list on the right; if it isn't listed there, add it at the top for now
  const normN = s => (s || '').toLowerCase().replace(/&/g, 'and').replace(/\b(the|inc|ltd|pty|of)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  function smGoToListing(i, scroll) {
    const p = SM.data && SM.data.pois[i]; if (!p || !$('#cl-list')) return;
    const pn = normN(p.n || PIN[p.c][1]);
    let e = pn.length > 2 && clEntries.find(x => { const xn = normN(x.n); return xn === pn || (xn.length > 4 && pn.length > 4 && (xn.includes(pn) || pn.includes(xn))); });
    if (!e) {
      clEntries = clEntries.filter(x => x.kind !== 'pin');
      e = { n: p.n || PIN[p.c][1].replace(/s$/, ''), cat: PIN[p.c][1], town: SM.town || '', what: p.a || '', ph: p.ph || '', u: p.w && /^https:/.test(p.w) ? p.w : '', src: p.id ? osmUrl(p.id) : '', kind: 'pin' };
      clEntries.unshift(e);
    }
    clState.q = ''; clState.cat = 'all';
    const q = $('#cl-q'); if (q) q.value = '';
    const order = clSorted(); if (e.kind === 'pin') { order.splice(order.indexOf(e), 1); order.unshift(e); }
    const at = order.indexOf(e); clState.limit = Math.max(clState.limit, at + 1);
    renderCL(e);
    const li = $('#cl-list .cl-hit'); if (li && scroll) { li.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }
  // a simple reading of OpenStreetMap opening hours, e.g. "Mo-Fr 08:00-17:30; Sa 09:00-12:00" or "24/7".
  // Returns true or false, or null when the hours are written some other way.
  function openNow(h) {
    if (/^\s*24\/7\s*$/.test(h)) return true;
    const D = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Melbourne' }));
    const day = now.getDay(), mins = now.getHours() * 60 + now.getMinutes();
    let known = false, open = false;
    for (const part of h.split(';')) {
      const m = part.trim().match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?,?)+)\s+(off|closed|(?:\d\d:\d\d-\d\d:\d\d,?\s*)+)$/);
      if (!m) { if (part.trim()) return null; continue; }
      const days = new Set();
      m[1].split(',').filter(Boolean).forEach(r => { const [a, b] = r.split('-').map(x => D.indexOf(x)); if (b == null || b < 0) days.add(a); else for (let k = a; ; k = (k + 1) % 7) { days.add(k); if (k === b) break; } });
      if (!days.has(day)) continue;
      known = true; open = false;
      if (/off|closed/.test(m[2])) continue;
      for (const t of m[2].split(',')) { const q = t.trim().match(/(\d\d):(\d\d)-(\d\d):(\d\d)/); if (!q) continue; const a = +q[1] * 60 + +q[2], b = +q[3] * 60 + +q[4]; if (b > a ? mins >= a && mins < b : mins >= a || mins < b) open = true; }
    }
    return known ? open : false;
  }
  function smPanZoom(svg) {
    const pts = new Map(); let moved = 0, last = null, pinch = null;
    const toMap = (cx, cy) => { const r = svg.getBoundingClientRect(), u = smUnit(), v = SM.vb; return [v[0] + (cx - r.left - (r.width - v[2] / u) / 2) * u, v[1] + (cy - r.top - (r.height - v[3] / u) / 2) * u]; };
    svg.addEventListener('wheel', e => { if (!SM.vb) return; e.preventDefault(); const [x, y] = toMap(e.clientX, e.clientY); smZoom(e.deltaY > 0 ? 1.2 : 1 / 1.2, x, y); }, { passive: false });
    let downPin = null;
    svg.addEventListener('pointerdown', e => { downPin = e.target.closest && e.target.closest('[data-pin]'); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; last = [e.clientX, e.clientY]; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } try { svg.setPointerCapture(e.pointerId); } catch {} });
    svg.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId) || !SM.vb) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()], dd = Math.hypot(a[0] - b[0], a[1] - b[1]); const [x, y] = toMap((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); smZoom(pinch / dd, x, y); pinch = dd; moved = 99; return; }
      const u = smUnit(), dx = e.clientX - last[0], dy = e.clientY - last[1]; moved += Math.abs(dx) + Math.abs(dy); last = [e.clientX, e.clientY];
      if (moved > 4) { SM.vb[0] -= dx * u; SM.vb[1] -= dy * u; smApply(); }
    });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (pts.size === 1) last = [...pts.values()][0]; };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    svg.addEventListener('click', e => { if (moved > 6) return; const g = e.target.closest('[data-pin]') || downPin; downPin = null; if (g) { const i = +g.dataset.pin; SM.pinned = i; smShowPin(i); if (getComputedStyle($('#streets')).position !== 'fixed') smGoToListing(i, true); } else { SM.pinned = null; smHideCard(); } });
    // with a mouse, hovering a pin shows its card; moving away goes back to the pin that was clicked, if any
    let hovT = null;
    const unhover = () => { $$('#sm-pins .pin.hov').forEach(x => x.classList.remove('hov')); if (SM.pinned != null) smShowPin(SM.pinned); else smHideCard(); };
    svg.addEventListener('pointerover', e => {
      if (e.pointerType !== 'mouse' || pts.size) return;
      const g = e.target.closest && e.target.closest('[data-pin]'); if (!g) return;
      clearTimeout(hovT); const i = +g.dataset.pin; if (SM.sel === i) return;
      $$('#sm-pins .pin.hov').forEach(x => x.classList.remove('hov')); g.classList.add('hov');
      smShowPin(i, SM.pinned !== i);
    });
    svg.addEventListener('pointerout', e => {
      if (e.pointerType !== 'mouse') return;
      const g = e.target.closest && e.target.closest('[data-pin]'); if (!g || (e.relatedTarget && g.contains(e.relatedTarget))) return;
      clearTimeout(hovT); hovT = setTimeout(() => { if (+g.dataset.pin !== SM.pinned) unhover(); }, 220);
    });
    const cardEl = $('#sm-card');
    cardEl.addEventListener('pointerenter', () => clearTimeout(hovT));
    cardEl.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && SM.sel !== SM.pinned) hovT = setTimeout(unhover, 220); });
    svg.addEventListener('keydown', e => { const g = e.target.closest('[data-pin]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); SM.pinned = +g.dataset.pin; smShowPin(SM.pinned); } });
    window.addEventListener('resize', () => { if (SM.vb && !$('#streets').hidden) smApply(); });
  }

  /* ---------- Community Resources in fullscreen ---------- */
  function setupFullscreen() {
    const btn = $('#cr-full'), el = $('.ov'); if (!btn || !el) return;
    const set = on => { el.classList.toggle('cr-full', on); document.body.classList.toggle('cr-full-on', on); btn.setAttribute('aria-pressed', String(on)); btn.innerHTML = on ? '<span aria-hidden="true">✕</span> Exit fullscreen' : '<span aria-hidden="true">⛶</span> Fullscreen'; requestAnimationFrame(() => { drawTowns(); if (SM.vb) smApply(); }); };
    btn.addEventListener('click', () => {
      const on = !el.classList.contains('cr-full');
      track('fullscreen_community', { on });
      if (on) { if (el.requestFullscreen) el.requestFullscreen().catch(() => {}).finally(() => set(true)); else set(true); }
      else { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); set(false); }
    });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && el.classList.contains('cr-full')) set(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && el.classList.contains('cr-full') && !document.fullscreenElement && (!$('#streets') || $('#streets').hidden)) set(false); });
  }
  setupFullscreen();
  // start loading a town's street map as soon as a finger or pointer lands on it
  document.addEventListener('pointerover', e => {
    if (!OWN_MAP) return;
    const g = e.target.closest && e.target.closest('#towns .town, [data-town][data-lga], [data-street]'); if (!g || !view.state) return;
    const lga = g.dataset.lga || view.lga, n = g.dataset.town || g.dataset.street, t = n && townsOf(view.state, lga).find(x => x.n === n);
    if (t && smIdx[view.state + '|' + lga]) smIdx[view.state + '|' + lga].then(ix => { if (ix && (ix.towns || []).some(x => x.n === t.n)) smGet(view.state, lga, t); });
  }, { passive: true });

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const dep = e.target.closest('.depth button'); if (dep) { setDepth(+dep.dataset.depth); return; }
    const tb = e.target.closest('.tabs [role=tab]'); if (tb) { setTab(tb.dataset.tab); return; }
    const tg = e.target.closest('[data-tab-go]'); if (tg) { setTab(tg.dataset.tabGo); return; }
    const pb = e.target.closest('[data-pdf]'); if (pb) { helpSheet(pb); return; }
    const a = e.target.closest('a[href^="http"]');
    if (a) { const tp = a.closest('.tp'); track('open_link', { link_domain: host(a.href), link_area: tp ? tp.dataset.panel : (a.closest('.ticker') ? 'ticker' : 'other'), link_text: (a.textContent || '').trim().slice(0, 80) }); return; }
    const b = e.target.closest('[data-go],[data-cat]'); if (!b) return;
    if (b.dataset.cat) { view.cat = b.dataset.cat; view.limit = 20; renderChips(); renderFeed(); track('filter_feed', { category: view.cat }); return; }
    go(b.dataset.go, b.dataset.lga, b.dataset.town);
    if (b.dataset.town && b.dataset.lga) { openStreets(b.dataset.go, b.dataset.lga, townsOf(b.dataset.go, b.dataset.lga).find(x => x.n === b.dataset.town)); return; }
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
  $('#raw-q').addEventListener('input', e => { view.rawq = e.target.value; tl.page = 0; renderRaw(tlBase().filter(x => inRange(x, tl.range))); });
  wireTech();
  $('#more').addEventListener('click', () => { view.limit += 20; renderFeed(); });
  window.addEventListener('hashchange', () => {
    const prev = [view.state, view.lga, view.town && view.town.n]; readHash(); render(); zoomTo(false);
    const pill = $('#see-contacts'); if (pill) pill.hidden = true; const pc = $('#place-card'); if (pc) pc.hidden = true;
    if (SM.town && (!view.town || view.town.n !== SM.town)) closeStreets();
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
