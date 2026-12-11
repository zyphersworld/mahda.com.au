/* Australian Cyber Watch — mahda.com.au/cyber/
   Static, dependency-free. Data comes from data/*.json; feed.json is rebuilt
   by a GitHub Action every ~30 min and this page re-checks it every 5 min. */
(() => {
  'use strict';
  const POLL_MS = 5 * 60 * 1000;
  const DAY = 864e5;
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
  const CAT_LABEL = { all: 'All', attack: 'Attacks', breach: 'Breaches', ransomware: 'Ransomware', ai: 'AI threats', scam: 'Scams', vuln: 'Vulnerabilities', outage: 'Outages', advisory: 'Official alerts' };

  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => /^https:\/\//.test(u || '') ? u : '#';
  const slug = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const host = u => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return ''; } };
  const ago = ts => {
    const m = Math.round((Date.now() - ts) / 6e4);
    if (m < 1) return 'just now'; if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60); if (h < 48) return h + ' h ago';
    return Math.round(h / 24) + ' days ago';
  };

  let FEED = { items: [], sources: [] }, LGAS = {}, SVC = { groups: [] }, INC = { items: [] };
  const view = { state: null, lga: null, cat: 'all', q: '', limit: 25, svcq: '' };

  // ---------- routing: #/vic/warrnambool ----------
  function readHash() {
    const [, st, lg] = location.hash.split('/');
    const S = (st || '').toUpperCase();
    view.state = STATES[S] ? S : null;
    view.lga = null;
    if (view.state && lg) view.lga = (LGAS[view.state] || []).find(n => slug(n) === lg) || null;
  }
  function go(st, lga) { location.hash = st ? '/' + st.toLowerCase() + (lga ? '/' + slug(lga) : '') : '/'; }

  // ---------- data ----------
  async function getJSON(p) {
    const r = await fetch(p + (p.includes('feed') ? '?t=' + Date.now() : ''), { cache: 'no-store' });
    if (!r.ok) throw new Error(p + ' ' + r.status); return r.json();
  }
  async function load(first) {
    try {
      const jobs = [getJSON('data/feed.json')];
      if (first) jobs.push(getJSON('data/lgas.json'), getJSON('data/services.json'), getJSON('data/incidents.json'));
      const [f, l, s, i] = await Promise.all(jobs);
      FEED = f; if (first) { LGAS = l; SVC = s; INC = i; readHash(); }
      render();
    } catch (e) {
      $('#updated').textContent = 'could not load data';
      console.error(e);
    }
  }

  // ---------- filters ----------
  const within = (x, days) => Date.now() - x.ts < days * DAY;
  function scoped(items) {
    if (!view.state) return items;
    return items.filter(x => {
      if (view.lga) return (x.councils || []).some(c => c.n === view.lga && c.s === view.state);
      return (x.states || []).includes(view.state);
    });
  }

  // ---------- render ----------
  function render() {
    $('#updated').textContent = FEED.updated ? 'data ' + ago(Date.parse(FEED.updated)) : '—';
    renderCrumbs(); renderKpis(); renderTiles(); renderScope(); renderIncidents();
    renderChips(); renderFeed(); renderAI(); renderServices(); renderSources();
  }

  function renderCrumbs() {
    $('#crumb-state').innerHTML = view.state ? `<span class="sep">›</span> <button class="crumb" data-go="${view.state}">${esc(STATES[view.state].n)}</button>` : '';
    $('#crumb-lga').innerHTML = view.lga ? `<span class="sep">›</span> <span class="crumb">${esc(view.lga)}</span>` : '';
  }

  function levelOf(items) {
    const recent = items.filter(x => within(x, 3));
    const score = recent.reduce((a, x) => a + (x.sev || 1), 0);
    const lv = score >= 60 ? 4 : score >= 30 ? 3 : score >= 10 ? 2 : 1;
    return { lv, score, name: ['', 'Guarded', 'Elevated', 'High', 'Severe'][lv] };
  }

  function renderKpis() {
    const all = FEED.items || [];
    const items = scoped(all);
    const L = levelOf(view.state ? items : all);
    const el = $('#level'); el.textContent = L.name; el.className = 'big lv-' + L.lv;
    $('#level-bar').style.width = Math.min(100, L.lv * 25) + '%';
    $('#k-24').textContent = items.filter(x => within(x, 1)).length;
    $('#k-breach').textContent = items.filter(x => within(x, 7) && (x.cats || []).some(c => c === 'breach' || c === 'ransomware')).length;
    $('#k-ai').textContent = items.filter(x => within(x, 14) && x.ai).length;
    $('#k-adv').textContent = items.filter(x => within(x, 7) && x.official).length;
  }

  function renderTiles() {
    const wk = (FEED.items || []).filter(x => within(x, 7));
    const counts = Object.fromEntries(Object.keys(STATES).map(s => [s, wk.filter(x => (x.states || []).includes(s)).length]));
    const max = Math.max(1, ...Object.values(counts));
    $('#tilemap').innerHTML = Object.keys(STATES).map(s => {
      const a = counts[s] / max;
      const bg = `color-mix(in srgb, var(--crit) ${Math.round(a * 45)}%, var(--panel2))`;
      return `<button role="listitem" class="tile t-${s}${view.state === s ? ' sel' : ''}" data-go="${s}" style="background:${bg}" aria-label="${esc(STATES[s].n)}, ${counts[s]} items this week"><b>${s}</b><span>${counts[s]} this week</span></button>`;
    }).join('');
  }

  function feedItem(x) {
    const tags = (x.cats || []).filter(c => c !== 'general').slice(0, 3).map(c => `<span class="tag ${c === 'attack' ? 'breach' : c}">${esc(CAT_LABEL[c] || c)}</span>`).join('');
    const st = (x.states || []).map(s => `<span class="tag">${s}</span>`).join('');
    const cn = (x.councils || []).map(c => `<span class="tag">${esc(c.n)}</span>`).join('');
    return `<li class="sev${x.sev || 1}"><a class="t" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener nofollow">${esc(x.t)}</a>
      <div class="meta">${x.official ? '<span class="tag official">Official</span>' : ''}<span>${esc(x.pub)}</span><span>· ${ago(x.ts)}</span>${tags}${st}${cn}</div></li>`;
  }
  const list = (items, empty) => items.length ? items.map(feedItem).join('') : `<li class="empty">${esc(empty)}</li>`;

  function linksFor(state) {
    const svc = SVC.groups.flatMap(g => g.items).filter(i => (i.s || []).includes(state));
    const S = STATES[state];
    const rows = svc.map(i => `<li><a href="${esc(safeUrl(i.u))}" target="_blank" rel="noopener">${esc(i.n)}</a> <span class="muted small">${esc(i.d)}</span></li>`);
    rows.push(`<li><a href="${esc(S.police)}" target="_blank" rel="noopener">${esc(S.n)} Police</a> <span class="muted small">Non-urgent help; cybercrime goes to ReportCyber.</span></li>`);
    if (S.privacy) rows.push(`<li><a href="${esc(S.privacy[1])}" target="_blank" rel="noopener">${esc(S.privacy[0])}</a> <span class="muted small">State government privacy complaints.</span></li>`);
    return `<ul class="links">${rows.join('')}</ul>`;
  }

  function renderScope() {
    const p = $('#scope-panel'); p.className = 'panel scope';
    const all = FEED.items || [];
    if (!view.state) {
      const top = all.filter(x => within(x, 7)).sort((a, b) => (b.sev - a.sev) || (b.ts - a.ts)).slice(0, 6);
      p.innerHTML = `<h2>Australia: what matters this week</h2>
        <p class="muted small">Highest-severity items from the last 7 days. Choose a state for local detail and council views.</p>
        <ol class="feed compact">${list(top, 'No items in the last 7 days yet.')}</ol>`;
      return;
    }
    const S = STATES[view.state];
    const stItems = all.filter(x => (x.states || []).includes(view.state));
    const lgas = LGAS[view.state] || [];
    const hot = new Set(all.flatMap(x => (x.councils || []).filter(c => c.s === view.state).map(c => c.n)));
    const isACT = view.state === 'ACT';

    if (view.lga) {
      const mine = all.filter(x => (x.councils || []).some(c => c.n === view.lga && c.s === view.state));
      const q = encodeURIComponent(`${view.lga} ${isACT ? 'Canberra' : 'council'} site:gov.au`);
      p.innerHTML = `<h2>${esc(view.lga)} <span class="tag">${view.state}</span></h2>
        <p class="muted small">${isACT ? 'The ACT has no local councils; the ACT Government runs local services for every district.' : 'Local council area.'} Most cyber threats hit people through national companies and government services, so council-specific reports are rare. Anything that names this council appears first.</p>
        <div class="stats"><div><b>${mine.length}</b>items naming this ${isACT ? 'district' : 'council'}</div><div><b>${stItems.filter(x => within(x, 7)).length}</b>${view.state} items this week</div></div>
        <h3>Reports naming ${esc(view.lga)}</h3>
        <ol class="feed compact">${list(mine.slice(0, 10), 'Nothing in the last 30 days names this area. That is good news.')}</ol>
        <h3>Latest across ${esc(S.n)}</h3>
        <ol class="feed compact">${list(stItems.slice(0, 5), 'No state-tagged items yet.')}</ol>
        <h3>Local accounts to keep safe</h3>
        <ul class="links">
          <li>Council rates, pet registration, parking and permit portals. <a href="https://duckduckgo.com/?q=${q}" target="_blank" rel="noopener">Find ${esc(view.lga)}'s official website</a> <span class="muted small">(a web search; check the address ends in .gov.au)</span></li>
          <li>Councils never ask for passwords or card numbers by text. Treat rate-notice texts with links as suspect and pay through the council's own site.</li>
        </ul>
        <h3>${esc(S.n)} services</h3>${linksFor(view.state)}`;
      return;
    }

    p.innerHTML = `<h2>${esc(S.n)}</h2>
      <div class="stats">
        <div><b>${stItems.filter(x => within(x, 1)).length}</b>items, 24h</div>
        <div><b>${stItems.filter(x => within(x, 7)).length}</b>items, 7d</div>
        <div><b>${stItems.filter(x => within(x, 14) && x.ai).length}</b>AI threats, 14d</div>
        <div><b>${hot.size}</b>councils named, 30d</div>
      </div>
      <h3>Latest in ${esc(S.n)}</h3>
      <ol class="feed compact">${list(stItems.slice(0, 6), 'No items tagged to this state in the last 30 days.')}</ol>
      <h3>${isACT ? 'Districts' : 'Local council areas'} (${lgas.length})</h3>
      <input type="search" id="lga-q" placeholder="Find a ${isACT ? 'district' : 'council'}" aria-label="Find a council">
      <div class="lga-list" id="lga-list" style="margin-top:8px">${lgas.map(n => `<button class="lga${hot.has(n) ? ' has' : ''}" data-go="${view.state}" data-lga="${esc(n)}">${esc(n)}</button>`).join('')}</div>
      <p class="muted small">Red outline: named in the feed in the last 30 days.</p>
      <h3>${esc(S.n)} services and reporting</h3>${linksFor(view.state)}`;
    const box = $('#lga-q');
    box.addEventListener('input', () => {
      const v = box.value.toLowerCase();
      document.querySelectorAll('#lga-list .lga').forEach(b => { b.hidden = !b.textContent.toLowerCase().includes(v); });
    });
  }

  function renderIncidents() {
    const items = (INC.items || []).filter(i => !view.state || i.states.includes('ALL') || i.states.includes(view.state));
    $('#incidents').innerHTML = items.map(i => `<article class="card"><span class="sevlab ${esc(i.sev)}">${esc(i.sev)}</span>
      <h3>${esc(i.org)}</h3><div class="muted small">${esc(new Date(i.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }))} · ${i.states.includes('ALL') ? 'National' : esc(i.states.join(', '))}</div>
      <p>${esc(i.what)}</p><a class="small" href="${esc(safeUrl(i.src))}" target="_blank" rel="noopener">Source: ${esc(host(i.src))}</a></article>`).join('') || '<p class="empty">No confirmed incidents for this area.</p>';
  }

  function renderChips() {
    $('#chips').innerHTML = Object.entries(CAT_LABEL).map(([k, v]) => `<button class="chip" data-cat="${k}" aria-pressed="${view.cat === k}">${esc(v)}</button>`).join('');
  }
  function renderFeed() {
    let items = scoped(FEED.items || []);
    if (view.cat !== 'all') items = items.filter(x => (x.cats || []).includes(view.cat));
    if (view.q) { const q = view.q.toLowerCase(); items = items.filter(x => (x.t + ' ' + x.pub).toLowerCase().includes(q)); }
    $('#feed').innerHTML = list(items.slice(0, view.limit), view.state ? 'Nothing matches here. Try All, or go back to Australia.' : 'Nothing matches.');
    $('#more').hidden = items.length <= view.limit;
  }
  function renderAI() {
    const items = scoped(FEED.items || []).filter(x => x.ai).slice(0, 8);
    $('#ai-feed').innerHTML = list(items, 'No AI-related reports in the feed for this area yet.');
  }

  function renderServices() {
    const recent = (FEED.items || []).filter(x => within(x, 14));
    const hotOrg = new Map();
    for (const x of recent) for (const o of x.orgs || []) if (!hotOrg.has(o)) hotOrg.set(o, x);
    const q = view.svcq.toLowerCase();
    $('#services').innerHTML = SVC.groups.map(g => {
      let items = g.items.filter(i => !i.s || !view.state || i.s.includes(view.state));
      if (q) items = items.filter(i => (i.n + ' ' + i.d + ' ' + (i.k || []).join(' ')).toLowerCase().includes(q));
      items.sort((a, b) => (hotOrg.has(b.n) - hotOrg.has(a.n)));
      if (!items.length) return '';
      return `<div class="svc-group"><h3>${esc(g.title)}</h3>${items.map(i => {
        const h = hotOrg.get(i.n);
        return `<a class="svc${h ? ' hot' : ''}" href="${esc(safeUrl(i.u))}" target="_blank" rel="noopener"><b>${esc(i.n)}</b> ${h ? '<span class="tag hot">In the news</span>' : ''}
          <span class="d">${esc(i.d)}</span>${h ? `<span class="d">Latest: ${esc(h.t)} (${ago(h.ts)})</span>` : ''}<span class="host">${esc(host(i.u))}</span></a>`;
      }).join('')}</div>`;
    }).join('') || '<p class="empty">No match.</p>';
  }

  function renderSources() {
    $('#src-list').innerHTML = (FEED.sources || []).map(s => `<li class="${s.ok ? '' : 'bad'}">${esc(s.name)}: ${s.ok ? s.count + ' items' : 'unavailable this run'}</li>`).join('');
  }

  // ---------- events ----------
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-go],[data-cat]');
    if (!b) return;
    if (b.dataset.cat) { view.cat = b.dataset.cat; view.limit = 25; renderChips(); renderFeed(); return; }
    go(b.dataset.go, b.dataset.lga);
  });
  $('#q').addEventListener('input', e => { view.q = e.target.value; view.limit = 25; renderFeed(); });
  $('#svc-q').addEventListener('input', e => { view.svcq = e.target.value; renderServices(); });
  $('#more').addEventListener('click', () => { view.limit += 25; renderFeed(); });
  window.addEventListener('hashchange', () => { readHash(); render(); if (view.state) $('#scope-panel').scrollIntoView({ behavior: 'smooth', block: 'start' }); });

  const tick = () => { $('#clock').textContent = new Date().toLocaleTimeString('en-AU', { timeZone: 'Australia/Melbourne', hour12: false }); };
  tick(); setInterval(tick, 1000);
  load(true);
  setInterval(() => { if (!document.hidden) load(false); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(false); });
  setInterval(() => { if (FEED.updated) $('#updated').textContent = 'data ' + ago(Date.parse(FEED.updated)); }, 30000);
})();
