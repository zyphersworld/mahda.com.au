/* Community impact — mahda.com.au/community/
   Reads community/events.json (relative) and renders incident cards.
   No trackers, no build step. Internal dataset fields are never shown. */
(() => {
  'use strict';

  const TYPES = ['fire', 'heat', 'flood', 'power', 'service', 'housing', 'other'];
  const STATUSES = ['active', 'monitoring', 'resolved'];
  const STATE_NAMES = {
    NSW: 'New South Wales', VIC: 'Victoria', QLD: 'Queensland', SA: 'South Australia',
    WA: 'Western Australia', TAS: 'Tasmania', NT: 'Northern Territory', ACT: 'Australian Capital Territory',
  };
  const TYPE_LABEL = { fire: 'Fire', heat: 'Heat', flood: 'Flood', power: 'Power', service: 'Service', housing: 'Housing', other: 'Other' };
  const STATUS_LABEL = { active: 'Active', monitoring: 'Monitoring', resolved: 'Resolved' };
  const VERIFY_LABEL = { official: 'Official', 'single-source': 'Single source', corroborated: 'Corroborated' };
  const SOURCE_LABEL = { official: 'Official', news: 'News', government: 'Government', utility: 'Utility' };
  const LOUD = { emergency: 'Emergency', warning: 'Warning', watch: 'Watch' };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const $ = (s) => document.querySelector(s);
  const filters = { q: '', type: '', status: '', state: '' };
  let DATA = null;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => {
    const s = String(u || '').trim();
    if (!/^https?:\/\//i.test(s) || /[\s"'<>]/.test(s)) return '';
    return s;
  };
  const known = (list, v) => (list.includes(v) ? v : '');
  const labelOf = (map, v, fallback) => map[v] || fallback || '';

  function formatWhen(s) {
    const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
    if (!m) return '';
    const mon = MONTHS[Number(m[2]) - 1];
    if (!mon) return '';
    let out = `${Number(m[3])} ${mon} ${m[1]}`;
    if (m[4]) {
      let h = Number(m[4]);
      const ap = h >= 12 ? 'pm' : 'am';
      h = h % 12 || 12;
      out += `, ${h}:${m[5]} ${ap}`;
    }
    return out;
  }

  function formatAsOf(s) {
    if (s == null || String(s).trim() === '') return '';
    const full = formatWhen(String(s).slice(0, 10));
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(s)) && full) return full;
    const ym = String(s).match(/^(\d{4})-(\d{2})$/);
    if (ym && MONTHS[Number(ym[2]) - 1]) return `${MONTHS[Number(ym[2]) - 1]} ${ym[1]}`;
    return String(s);
  }

  function stamp(s) {
    const t = Date.parse(s || '');
    return Number.isFinite(t) ? t : 0;
  }

  function eventsOf(data) {
    return (Array.isArray(data && data.events) ? data.events : []).filter((e) => e && typeof e === 'object');
  }

  function haystack(e) {
    const states = (e.states || []).flatMap((code) => [code, STATE_NAMES[code] || '']);
    const bits = [
      e.title, e.summary, e.subcategory, e.impact, e.official_warning_level, e.data_as_of_note,
      TYPE_LABEL[e.type] || e.type, STATUS_LABEL[e.status] || e.status, VERIFY_LABEL[e.verification] || e.verification,
      formatWhen(e.date), formatWhen(e.end_date), formatAsOf(e.data_as_of),
      ...(e.locations || []), ...states,
      ...(e.sources || []).map((s) => s && s.name),
      ...(e.help_links || []).map((s) => s && s.name),
    ];
    return bits.filter(Boolean).join(' ').toLowerCase();
  }

  const eventType = (e) => (TYPES.includes(e.type) ? e.type : 'other');
  const eventStatus = (e) => (STATUSES.includes(e.status) ? e.status : '');

  function matches(e, ignore) {
    if (ignore !== 'type' && filters.type && eventType(e) !== filters.type) return false;
    if (ignore !== 'status' && filters.status && eventStatus(e) !== filters.status) return false;
    if (ignore !== 'state' && filters.state && !(e.states || []).includes(filters.state)) return false;
    const terms = filters.q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return true;
    const hay = haystack(e);
    return terms.every((t) => hay.includes(t));
  }

  function readQuery() {
    const p = new URLSearchParams(location.search);
    filters.q = p.get('q') || '';
    filters.type = known(TYPES, p.get('type') || '');
    filters.status = known(STATUSES, p.get('status') || '');
    const st = (p.get('state') || '').toUpperCase();
    filters.state = STATE_NAMES[st] ? st : '';
    const q = $('#q');
    if (q) q.value = filters.q;
    const clear = $('#clear');
    if (clear) clear.disabled = !(filters.q || filters.type || filters.status || filters.state);
    for (const btn of document.querySelectorAll('#filters [data-filter]')) {
      const on = (filters[btn.dataset.filter] || '') === (btn.dataset.value || '');
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function writeQuery() {
    const p = new URLSearchParams();
    if (filters.q) p.set('q', filters.q);
    if (filters.type) p.set('type', filters.type);
    if (filters.status) p.set('status', filters.status);
    if (filters.state) p.set('state', filters.state);
    const s = p.toString();
    history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
  }

  function linkList(items, kind) {
    const rows = [];
    for (const item of items || []) {
      if (!item || typeof item !== 'object') continue;
      const name = String(item.name || '').trim();
      const url = safeUrl(item.url);
      if (!name && !url) continue;
      const text = name || url;
      const inner = url
        ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}<span class="vh"> (opens in a new tab)</span></a>`
        : esc(text);
      if (kind === 'help') rows.push(`<li>${inner}</li>`);
      else {
        const src = labelOf(SOURCE_LABEL, item.type);
        rows.push(`<li>${inner}${src ? ` <span class="src-type">${esc(src)}</span>` : ''}</li>`);
      }
    }
    return rows;
  }

  function cardHTML(e) {
    const type = known(TYPES, e.type) || 'other';
    const status = known(STATUSES, e.status) || '';
    const resolved = status === 'resolved';
    const sev = ['emergency', 'warning', 'watch', 'advisory', 'info'].includes(e.severity) ? e.severity : 'info';
    const verKey = e.verification === 'single-source' ? 'single-source' : (e.verification === 'official' || e.verification === 'corroborated' ? e.verification : '');
    const ver = labelOf(VERIFY_LABEL, e.verification, e.verification ? String(e.verification) : '');
    const states = Array.isArray(e.states) ? e.states.filter(Boolean) : [];
    const locs = (Array.isArray(e.locations) ? e.locations : []).filter(Boolean);
    const ended = e.end_date ? formatWhen(e.end_date) : '';
    const when = [formatWhen(e.date), ended ? (resolved ? `Ended ${ended}` : `Until ${ended}`) : ''].filter(Boolean).join(' · ');
    const loud = !e.official_warning_level && LOUD[e.severity]
      ? `<span class="sev sev-${esc(e.severity)}">${esc(LOUD[e.severity])}</span>` : '';
    const warning = e.official_warning_level
      ? `<p class="warn-level"><span class="k">Warning level</span>${esc(e.official_warning_level)}</p>` : '';
    const impact = e.impact ? `<p class="impact"><span class="k">Impact</span>${esc(e.impact)}</p>` : '';

    let snapshot = '';
    if (e.waiting_list_snapshot) {
      const asof = formatAsOf(e.data_as_of);
      const line = asof ? `Data as of ${asof}` : 'Data as of date not stated';
      const notes = [];
      if (e.data_as_of_note) notes.push(String(e.data_as_of_note));
      else if (e.outside_window_snapshot) notes.push('Older than the coverage window; kept as the latest published figure.');
      snapshot = `<p class="asof"><b>${esc(line)}</b>${notes.map((n) => `<span class="note">${esc(n)}</span>`).join('')}</p>`;
    }

    const sources = linkList(e.sources, 'source');
    const help = linkList(e.help_links, 'help');
    const sourceBlock = sources.length ? `<div class="links"><h4>Sources</h4><ul>${sources.join('')}</ul></div>` : '';
    const helpBlock = help.length ? `<div class="links"><h4>Get help</h4><ul class="help-list">${help.join('')}</ul></div>` : '';
    const stateItems = states.map((code) => {
      const name = STATE_NAMES[code] || code;
      return `<li><abbr title="${esc(name)}">${esc(code)}</abbr></li>`;
    }).join('') + (e.national ? '<li>National</li>' : '');

    const idAttr = e.id ? ` id="${esc(e.id)}"` : '';
    return `<article class="card sev-${esc(sev)}${resolved ? ' is-resolved' : ''}"${idAttr}>
      <div class="card-kicker">
        <span class="badge type-${esc(type)}">${esc(TYPE_LABEL[type] || type)}</span>
        ${e.subcategory ? `<span class="subcat">${esc(e.subcategory)}</span>` : ''}
        ${status ? `<span class="status status-${esc(status)}">${esc(STATUS_LABEL[status])}</span>` : ''}
        ${loud}
        ${ver ? `<span class="verif verif-${esc(verKey || 'other')}">${esc(ver)}</span>` : ''}
      </div>
      <h3>${esc(e.title || 'Untitled incident')}</h3>
      ${when ? `<p class="when">${esc(when)}</p>` : ''}
      ${stateItems ? `<ul class="states" aria-label="States and territories">${stateItems}</ul>` : ''}
      ${locs.length ? `<p class="locs">${esc(locs.join(' · '))}</p>` : ''}
      ${e.summary ? `<p class="summary">${esc(e.summary)}</p>` : ''}
      ${impact}${warning}${snapshot}${sourceBlock}${helpBlock}
    </article>`;
  }

  function paintChips(events) {
    for (const btn of document.querySelectorAll('#filters [data-filter]')) {
      const kind = btn.dataset.filter;
      const value = btn.dataset.value || '';
      const on = (filters[kind] || '') === value;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      const n = events.filter((e) => {
        if (!matches(e, kind)) return false;
        if (!value) return true;
        if (kind === 'state') return (e.states || []).includes(value);
        if (kind === 'type') return eventType(e) === value;
        return eventStatus(e) === value;
      }).length;
      const base = btn.dataset.label || value;
      if (!value) {
        btn.textContent = 'All';
        btn.setAttribute('aria-label', on ? `${base}, selected` : base);
      } else {
        btn.innerHTML = `${esc(base)} <span class="n">${n}</span>`;
        const place = kind === 'state' ? (STATE_NAMES[value] || value) : base;
        btn.setAttribute('aria-label', `${place}, ${n} ${n === 1 ? 'incident' : 'incidents'}${on ? ', selected' : ''}`);
      }
    }
  }

  function renderMeta(data, events) {
    const w = data.coverage_window || {};
    const bits = [`${events.length} ${events.length === 1 ? 'incident' : 'incidents'} in this update`];
    const from = formatWhen(w.from);
    const to = formatWhen(w.to);
    if (from && to) bits.push(`Coverage window ${from} – ${to}`);
    if (w.days) bits.push(w.type === 'rolling' ? `rolling ${w.days} days` : `${w.days} days`);
    if (data.generated_at) {
      const updated = formatWhen(data.generated_at);
      bits.push(`Last updated ${updated || data.generated_at}${data.timezone ? ` (${data.timezone})` : ''}`);
    } else bits.push('Last updated time not stated');
    $('#coverage').textContent = bits.join(' · ');

    const counts = { active: 0, monitoring: 0, resolved: 0 };
    for (const e of events) if (counts[e.status] != null) counts[e.status] += 1;
    $('#stats').hidden = false;
    $('#stats').innerHTML = [
      ['active', 'Active'],
      ['monitoring', 'Monitoring'],
      ['resolved', 'Resolved'],
    ].map(([k, name]) => `<li><b>${counts[k]}</b><span>${name}</span></li>`).join('');

    const rule = $('#rule');
    if (w.inclusion_rule) {
      rule.hidden = false;
      rule.querySelector('p').textContent = w.inclusion_rule;
    }
  }

  function render() {
    const events = eventsOf(DATA);
    paintChips(events);
    const shown = events.filter((e) => matches(e)).sort((a, b) => stamp(b.date) - stamp(a.date) || String(b.date || '').localeCompare(String(a.date || '')));
    const count = $('#count');
    const box = $('#incidents');
    $('#clear').disabled = !(filters.q || filters.type || filters.status || filters.state);
    if (!shown.length) {
      count.textContent = events.length ? `No incidents match. ${events.length} in this update.` : 'No incidents in this update.';
      box.innerHTML = '<p class="empty">No incidents match these filters.</p>';
      return;
    }
    count.textContent = shown.length === events.length
      ? `Showing ${shown.length} ${shown.length === 1 ? 'incident' : 'incidents'}`
      : `Showing ${shown.length} of ${events.length} incidents`;
    box.innerHTML = shown.map(cardHTML).join('');
  }

  function fail(message) {
    $('#coverage').textContent = 'The incident list could not be loaded.';
    $('#stats').hidden = true;
    $('#count').textContent = 'The incident list could not be loaded.';
    $('#incidents').innerHTML = '';
    $('#incidents').setAttribute('aria-busy', 'false');
    const err = $('#error');
    err.hidden = false;
    err.textContent = message;
  }

  async function load() {
    try {
      const res = await fetch('events.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('events.json ' + res.status);
      const data = await res.json();
      if (!data || !Array.isArray(data.events)) throw new Error('events.json has no events list');
      DATA = data;
      window.__COMMUNITY_DATA = data;
      document.dispatchEvent(new CustomEvent('community-data', { detail: data }));
      $('#error').hidden = true;
      $('#incidents').setAttribute('aria-busy', 'false');
      renderMeta(data, eventsOf(data));
      render();
    } catch (err) {
      console.error(err);
      fail('The incident list could not be loaded right now. Refresh the page to try again. In an emergency call 000.');
    }
  }

  function boot() {
    readQuery();
    const form = $('#filters');
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      filters[btn.dataset.filter] = btn.dataset.value || '';
      writeQuery();
      if (DATA) render();
    });
    $('#q').addEventListener('input', () => {
      filters.q = $('#q').value;
      writeQuery();
      if (DATA) render();
    });
    $('#clear').addEventListener('click', () => {
      filters.q = '';
      filters.type = '';
      filters.status = '';
      filters.state = '';
      $('#q').value = '';
      writeQuery();
      if (DATA) render();
    });
    window.addEventListener('popstate', () => {
      readQuery();
      if (DATA) render();
    });
    load();
  }

  boot();
})();
