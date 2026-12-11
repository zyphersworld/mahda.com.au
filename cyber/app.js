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
  const view = { tab: sessionStorage.getItem('cw-tab') || 'overview', depth: +(localStorage.getItem('cw-depth') || 1), state: null, lga: null, cat: 'all', q: '', limit: 20, svcq: '', rawq: '' };
  let vbNow = VB.slice(), vbAnim = 0;

  /* ---------- routing: #/vic/warrnambool ---------- */
  function readHash() {
    const [, st, lg] = location.hash.split('/');
    const S = (st || '').toUpperCase();
    view.state = STATES[S] ? S : null;
    view.lga = view.state && lg ? (LGAS[view.state] || []).find(n => slug(n) === lg) || null : null;
  }
  const go = (st, lga) => { location.hash = st ? '/' + st.toLowerCase() + (lga ? '/' + slug(lga) : '') : '/'; };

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
        drawMap(); readHash(); setDepth(view.depth, true); setTab(view.tab, true); render(); zoomTo(true);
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
    const pill = $('#place-pill'); pill.hidden = !view.state; pill.textContent = view.lga || (view.state ? STATES[view.state].n : '');
    renderTicker(); renderHero(); paintMap(); renderCrumbs(); renderScope(); renderIncidents();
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
    $('#where').textContent = view.lga || (view.state ? STATES[view.state].n : 'Australia');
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
    $('#map-back').addEventListener('click', () => go(''));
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
  }
  function zoomTo(instant) {
    let target = VB;
    if (view.state) {
      let [x, y, w, h] = MAP[view.state].bbox;
      const pad = Math.max(w, h) * (view.state === 'ACT' ? 1.6 : 0.22);
      x -= pad; y -= pad; w += pad * 2; h += pad * 2;
      const ar = VB[2] / VB[3];
      if (w / h > ar) { const nh = w / ar; y -= (nh - h) / 2; h = nh; } else { const nw = h * ar; x -= (nw - w) / 2; w = nw; }
      target = [x, y, w, h];
    }
    const svg = $('#map'), from = vbNow.slice(), t0 = performance.now(), dur = instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 850;
    cancelAnimationFrame(vbAnim);
    const step = t => {
      const k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 4);
      vbNow = from.map((v, i) => v + (target[i] - v) * e);
      svg.setAttribute('viewBox', vbNow.map(v => v.toFixed(1)).join(' '));
      if (k < 1) vbAnim = requestAnimationFrame(step);
    };
    vbAnim = requestAnimationFrame(step);
  }

  function renderCrumbs() {
    const c = [`<button class="crumb" data-go="">Australia</button>`];
    if (view.state) c.push(`<span class="sep">›</span><button class="crumb" data-go="${view.state}">${esc(STATES[view.state].n)}</button>`);
    if (view.lga) c.push(`<span class="sep">›</span><span class="crumb">${esc(view.lga)}</span>`);
    $('#crumbs').innerHTML = c.join('');
  }

  /* ---------- feed item templates ---------- */
  function item(x) {
    const tags = (x.cats || []).filter(c => c !== 'general' && CAT[c]).slice(0, 3).map(c => `<span class="tag ${c}">${esc(CAT[c])}</span>`).join('');
    const st = (x.states || []).map(s => `<span class="tag">${s}</span>`).join('');
    const cn = (x.councils || []).map(c => `<span class="tag">${esc(c.n)}</span>`).join('');
    const k = kindOf(x);
    return `<li class="s${x.sev || 1}"><div><a class="t" href="${esc(safe(x.url))}" target="_blank" rel="noopener nofollow">${k === 'video' ? '▶ ' : ''}${esc(x.t)}</a>
      <div class="meta">${k === 'official' ? '<span class="tag official">Official</span>' : ''}<span>${esc(x.pub)}</span><span>· ${ago(x.ts)}</span>${tags}${st}${cn}</div></div></li>`;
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
  const tel = (n, label, d) => `<li><a href="tel:${n.replace(/\s/g, '')}">${esc(label)} · ${esc(n)}<small>${esc(d)}</small></a></li>`;
  const ext = (u, label, d) => `<li><a href="${esc(safe(u))}" target="_blank" rel="noopener">${esc(label)}<small>${esc(d)}</small></a></li>`;
  function councilContacts(st, lga) {
    const isACT = st === 'ACT', c = (COUNCILS[st] || {})[lga];
    let h = `<h4>${isACT ? 'Local services' : 'Your council'}</h4><ul class="links council">`;
    if (isACT) h += ext('https://www.accesscanberra.act.gov.au/', 'Access Canberra', 'The ACT Government runs local services in every district. Call 13 22 81.') + tel('13 22 81', 'Access Canberra', 'Rates, bins, roads and local services.');
    else if (c) h += `<li><a class="primary" href="${esc(safe(c.u))}" target="_blank" rel="noopener">${esc(lga)} council website<small>${esc(host(c.u))} · phone numbers, opening hours and how to report a problem</small></a></li>` + (c.ph ? tel(c.ph, 'Call the council', 'Main switchboard.') : '');
    else h += ext(`https://duckduckgo.com/?q=${encodeURIComponent(lga + ' council site:gov.au')}`, `Find ${lga}'s website`, 'A web search. Check the address ends in .gov.au.');
    if (!isACT && STATE_COUNCILS[st]) h += ext(STATE_COUNCILS[st][1], STATE_COUNCILS[st][0], 'The state list of every council and its contacts.');
    h += `</ul><h4>Community help</h4><ul class="links">`;
    h += ext('https://beconnected.esafety.gov.au/', 'Be Connected (eSafety)', 'Free lessons on staying safe online, and local places that help in person.');
    if (st === 'VIC') h += ext('https://www.nhvic.org.au/find-a-neighbourhood-house', 'Find a neighbourhood house', 'Many run free computer and phone help sessions.');
    h += ext('https://clcs.org.au/legal-help', 'Community legal centres', 'Free legal help, including if a scam or breach has cost you money.');
    h += tel('1800 595 160', 'IDCARE', 'Free help if your identity or details were stolen.');
    h += tel('131 444', 'Police Assistance Line', 'Non-urgent police help. In an emergency call 000.');
    h += tel('1800 333 000', 'Crime Stoppers', 'Report information about a crime, without giving your name.');
    h += tel('13 11 14', 'Lifeline', 'If a scam has left you upset or worried, someone will listen, any time.');
    return h + '</ul>';
  }
  function bars(pairs) {
    const max = Math.max(1, ...pairs.map(p => p[1]));
    return pairs.map(([k, v]) => `<div class="bar-row"><span>${esc(k)}</span><span class="tr"><span class="fl" data-w="${Math.round(v / max * 100)}"></span></span><span>${v}</span></div>`).join('');
  }
  const growBars = root => requestAnimationFrame(() => root.querySelectorAll('.fl').forEach(f => { f.style.width = f.dataset.w + '%'; }));

  /* ---------- scope panel (gets deeper with place and depth) ---------- */
  function renderScope() {
    const p = $('#scope'), all = FEED.items || [], D = view.depth;
    const key = `${view.state}|${view.lga}|${D}`;
    let h = '';
    if (!view.state) {
      const wk = all.filter(x => within(x, 7));
      h = `<span class="kick">Australia</span><h3 class="title">The national picture</h3>
        <p>Most attacks hit big companies and government services that people use everywhere. Pick a state on the map to see local news.</p>
        <div class="stats">${stat(all.filter(x => within(x, 1)).length, 'reports today')}${stat(wk.filter(x => (x.cats || []).some(c => /breach|attack|ransomware/.test(c))).length, 'hacks and breaches, 7 days')}${stat(all.filter(x => within(x, 14) && x.ai).length, 'AI threats, 14 days')}</div>`;
      if (D >= 2) h += `<h4>Most serious this week</h4><ol class="feed compact">${list(wk.slice().sort((a, b) => (b.sev - a.sev) || (b.ts - a.ts)).slice(0, 5), 'Nothing yet this week.')}</ol>`;
      if (D >= 3) h += `<h4>Reports by state · 7 days</h4><div class="bars">${bars(Object.keys(STATES).map(s => [s, wk.filter(x => inState(x, s)).length]).sort((a, b) => b[1] - a[1]))}</div>`;
    } else if (!view.lga) {
      const S = STATES[view.state], st = all.filter(x => inState(x, view.state)), lgas = LGAS[view.state] || [];
      const hot = new Set(all.flatMap(x => (x.councils || []).filter(c => c.s === view.state).map(c => c.n)));
      const isACT = view.state === 'ACT';
      h = `<span class="kick">${view.state}</span><h3 class="title">${esc(S.n)}</h3>
        <div class="stats">${stat(st.filter(x => within(x, 1)).length, 'reports today')}${stat(st.filter(x => within(x, 7)).length, 'this week')}${stat(hot.size, isACT ? 'districts named' : 'councils named')}</div>
        <h4>${isACT ? 'Find your district' : 'Find your council'}</h4>
        <input class="search lga-search" id="lga-q" type="search" placeholder="Type your ${isACT ? 'suburb district' : 'council'}…" aria-label="Find your council">
        <div class="lga-list" id="lga-list">${lgas.map(n => `<button class="lga${hot.has(n) ? ' has' : ''}" data-go="${view.state}" data-lga="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
      if (D >= 2) h += `<h4>Latest in ${esc(S.n)}</h4><ol class="feed compact">${list(st.slice(0, 5), 'No reports name this state in the last 30 days.')}</ol><h4>State services and help</h4>${stateLinks(view.state)}`;
      if (D >= 3) {
        const wk = st.filter(x => within(x, 7)), cats = {};
        for (const x of wk) for (const c of x.cats || []) if (CAT[c]) cats[CAT[c]] = (cats[CAT[c]] || 0) + 1;
        h += `<h4>${view.state} by type · 7 days</h4><div class="bars">${bars(Object.entries(cats).sort((a, b) => b[1] - a[1]))}</div>
          <p class="small muted mono">Tagged when a headline matches the state name, its abbreviation or a major city, or names a council.</p>`;
      }
    } else {
      const S = STATES[view.state], mine = all.filter(x => inLga(x, view.state, view.lga)), isACT = view.state === 'ACT';
      const q = encodeURIComponent(`${view.lga} ${isACT ? 'ACT' : 'council'} site:gov.au`);
      h = `<span class="kick">${esc(S.n)}</span><h3 class="title">${esc(view.lga)}</h3>
        <p>${mine.length ? `${mine.length} report${mine.length === 1 ? ' names' : 's name'} this ${isACT ? 'district' : 'council'} in the last 30 days.` : `No news names this ${isACT ? 'district' : 'council'} right now. That's good.`} Local risks usually come from national companies and fake messages.</p>
        ` + councilContacts(view.state, view.lga) + `<p class="small muted">Councils never text you a payment link. Pay rates and fines only through the council's own website.</p>`;
      if (D >= 2) h += `<h4>Reports naming ${esc(view.lga)}</h4><ol class="feed compact">${list(mine.slice(0, 8), 'None in the last 30 days.')}</ol><h4>Latest in ${esc(S.n)}</h4><ol class="feed compact">${list(all.filter(x => inState(x, view.state)).slice(0, 4), 'No state reports yet.')}</ol><h4>${esc(S.n)} services</h4>${stateLinks(view.state)}`;
      if (D >= 3) h += `<h4>Matching</h4><p class="small mono muted">A report is tied to ${esc(view.lga)} when its headline says "${esc(view.lga.replace(/^Greater /, ''))} council", "city council" or "shire". Scanned across ${(FEED.items || []).length} items from ${(FEED.sources || []).length} sources.</p>`;
    }
    p.innerHTML = h;
    if (p.dataset.key !== key) { p.classList.remove('swap'); void p.offsetWidth; p.classList.add('swap'); p.dataset.key = key; countUp(p); }
    else p.querySelectorAll('[data-count]').forEach(el => { el.textContent = el.dataset.count; });
    growBars(p);
    const box = $('#lga-q');
    if (box) box.addEventListener('input', () => { const v = box.value.toLowerCase(); $$('#lga-list .lga').forEach(b => { b.hidden = !b.textContent.toLowerCase().includes(v); }); });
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

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const dep = e.target.closest('.depth button'); if (dep) { setDepth(+dep.dataset.depth); return; }
    const tb = e.target.closest('.tabs [role=tab]'); if (tb) { setTab(tb.dataset.tab); return; }
    const a = e.target.closest('a[href^="http"]');
    if (a) { const tp = a.closest('.tp'); track('open_link', { link_domain: host(a.href), link_area: tp ? tp.dataset.panel : (a.closest('.ticker') ? 'ticker' : 'other'), link_text: (a.textContent || '').trim().slice(0, 80) }); return; }
    const b = e.target.closest('[data-go],[data-cat]'); if (!b) return;
    if (b.dataset.cat) { view.cat = b.dataset.cat; view.limit = 20; renderChips(); renderFeed(); track('filter_feed', { category: view.cat }); return; }
    go(b.dataset.go, b.dataset.lga);
  });
  $('#more-btn').addEventListener('click', () => { setDepth(2); setTab('incidents'); });
  $('.tabs').addEventListener('keydown', e => {
    if (!/^Arrow(Left|Right)$|^Home$|^End$/.test(e.key)) return;
    const vis = $$('.tabs [role=tab]').filter(tabOK);
    let i = vis.findIndex(b => b.dataset.tab === view.tab);
    i = e.key === 'Home' ? 0 : e.key === 'End' ? vis.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + vis.length) % vis.length;
    e.preventDefault(); setTab(vis[i].dataset.tab); vis[i].focus();
  });
  window.addEventListener('resize', () => requestAnimationFrame(inkTo));
  $('#q').addEventListener('input', e => { view.q = e.target.value; view.limit = 20; renderFeed(); if (view.q.length > 2) trackLater('q', 'search', { search_term: view.q.slice(0, 60), area: 'feed' }); });
  $('#svc-q').addEventListener('input', e => { view.svcq = e.target.value; renderServices(); if (view.svcq.length > 2) trackLater('s', 'search', { search_term: view.svcq.slice(0, 60), area: 'accounts' }); });
  $('#raw-q').addEventListener('input', e => { view.rawq = e.target.value; renderTech(); });
  $('#more').addEventListener('click', () => { view.limit += 20; renderFeed(); });
  window.addEventListener('hashchange', () => {
    const prev = [view.state, view.lga]; readHash(); render(); zoomTo(false);
    if (view.state && (view.state !== prev[0] || view.lga !== prev[1])) track('select_place', { state: view.state, council: view.lga || '(none)' });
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
