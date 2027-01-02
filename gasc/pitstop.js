import { scoreboard } from './bulbs.js';
import { readGrid, raceDays, nextMeet, raceDay, countdown } from './grids.js';

document.documentElement.classList.add('js');
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const get = async (url, ms = 9000) => { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(r.status); return r.json(); };
// ?at=2027-01-22T18:00+11:00 shows the page as it will look then
const pretend = Date.parse((new URLSearchParams(location.search).get('at') || '').replace(' ', '+')), shift = Number.isFinite(pretend) ? pretend - Date.now() : 0;
const now = () => Date.now() + shift;

/* A link straight to a section has to land there even though parts above it fill in later. Once the
   visitor touches anything, the page is theirs and this stops. */
let moved = false;
for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(e, () => { moved = true; }, { once: true, passive: true });
const settle = () => { const t = !moved && location.hash.length > 1 && document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView({ behavior: 'instant' }); };

/* ---------- the season list is the one source for dates: everything else reads it ---------- */
const meets = $$('.meet').map((el) => ({ el, gates: Date.parse(el.dataset.gates), race: Date.parse(el.dataset.race), end: Date.parse(el.dataset.end), long: el.dataset.long, short: el.dataset.short, when: el.dataset.when, title: $('h3', el).textContent, times: $$('.meet-time span', el).map((x) => x.textContent).join(', ').replace('Racing', 'racing'), classic: el.classList.contains('meet-classic'), tickets: $('.key-lit', el).href }));
const days = raceDays(meets);
function season() {
  const t = now(); let left = 0;
  for (const m of meets) { m.el.hidden = m.end <= t; if (!m.el.hidden) left++; }
  const d = raceDay(days, t); meets.forEach((m) => m.el.classList.toggle('is-today', d?.meet === m));
  $('#meets').hidden = !left; $('#seasonOver').hidden = !!left;
}

/* ---------- the bulb board ---------- */
const bulbs = scoreboard($('#bulbs'));
let face = 'next', quick = null;
const clock = (t) => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', hour: 'numeric', minute: '2-digit' }).format(t).replace(':00', '').replace(':', '.').replace(/\s/g, '');
function board() {
  const t = now(), d = raceDay(days, t), classic = meets.find((m) => m.classic);
  let wide, narrow, text, link;
  const meetFace = (m) => {
    const today = d?.meet === m;
    const last = today ? (t < d.gates ? `GATES ${clock(d.gates)}` : t < d.race ? 'GATES OPEN' : 'RACE NIGHT') : countdown(m.gates - t);
    wide = [today ? 'TODAY' : m.when, m.long, last]; narrow = [today ? 'TODAY' : m.when.replace(/^(\w+ \d+ \w{3})\w*/, '$1'), m.short, last];
    text = `${m.title}, ${today ? 'today' : m.el.querySelector('.meet-date').textContent.replace(/\s+/g, ' ').trim()}. ${today ? `Gates ${clock(d.gates)}, racing ${clock(d.race)}. Check the club’s page for weather calls.` : m.times + '.'}`;
    link = `<a class="key key-lit" href="${esc(m.tickets)}">Get tickets</a>`;
  };
  const m = nextMeet(meets, t);
  if (face === 'scream' || (face === 'next' && !m)) {
    wide = quick ? ['TRACK OPEN NOW', `BEST LAP ${quick.time}`, `#${quick.num} ${quick.name}`] : ['TRACK OPEN NOW', 'PLAY SCREAM', 'FREE'];
    narrow = quick ? ['TRACK OPEN', quick.time, quick.name] : ['TRACK OPEN', 'PLAY SCREAM', 'FREE'];
    text = quick ? `SCREAM’s quickest lap of Premier Speedway is ${quick.time}, by ${quick.name}. Go quicker and your name goes up here.` : 'SCREAM is a sprintcar game set at Premier Speedway. It’s free and it runs in your browser.';
    link = '<a class="key key-lit" href="/s2/play/">Play SCREAM</a>';
  } else if (face === 'classic') {
    if (classic.end > t) meetFace(classic);
    else { wide = ['54TH CLASSIC', 'IT\'S HISTORY', 'SEE YOU IN 2028']; narrow = ['54TH CLASSIC', 'ALL DONE', 'SEE YOU 2028']; text = 'The 2027 Classic has been run. Look back at every podium in Race control.'; link = '<a class="key key-lit" href="#race-control">See the podiums</a>'; }
  } else meetFace(m);
  bulbs.show(wide, narrow); $('#bulbs').setAttribute('aria-label', `Scoreboard: ${wide.join(', ')}`);
  if ($('#boardText').textContent !== text) { $('#boardText').textContent = text; $('#boardGo').innerHTML = link; }
}
$$('[data-board]').forEach((b) => b.addEventListener('click', () => { face = b.dataset.board; $$('[data-board]').forEach((x) => x.setAttribute('aria-pressed', x === b)); board(); }));

/* ---------- menu lamps follow the page ---------- */
const links = $$('.lamps a'), secs = links.map((a) => $(a.hash));
let busy = false;
const follow = () => { busy = false; const y = innerHeight * .4; let k = -1, best = -1e9; secs.forEach((s, i) => { const top = s.getBoundingClientRect().top - y; if (top <= 0 && top > best && s.getBoundingClientRect().bottom > y) { best = top; k = i; } }); links.forEach((a, i) => (i === k ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); };
addEventListener('scroll', () => { if (!busy) { busy = true; requestAnimationFrame(follow); } }, { passive: true }); follow();

/* ---------- race control: the Classic since 1973 ---------- */
const WHERE = { VIC: 'Victoria', NSW: 'New South Wales', SA: 'South Australia', QLD: 'Queensland', USA: 'United States' };
get('data/classic-results.json').then(({ results }) => {
  const wall = $('#wall'), by = new Map(), sel = $('#driver');
  for (const r of results) r.p.forEach((n, i) => { const d = by.get(n) || by.set(n, { n, w: 0, p: 0, ys: {} }).get(n); d.ys[r.y] = i + 1; d.p++; if (!i) d.w++; });
  const list = [...by.values()].sort((a, b) => b.w - a.w || b.p - a.p || a.n.localeCompare(b.n));
  sel.innerHTML = '<option value="">Everyone</option>' + list.map((d) => `<option value="${esc(d.n)}">${esc(d.n)}${d.w ? ` (${d.w} win${d.w > 1 ? 's' : ''})` : ''}</option>`).join('');
  $('#quick').innerHTML = list.slice(0, 5).map((d) => `<button type="button" class="key" data-d="${esc(d.n)}">${esc(d.n)}</button>`).join('');
  wall.innerHTML = results.map((r) => `<button type="button" data-y="${r.y}" aria-pressed="false">${r.y}</button>`).join('');
  const lamps = $$('button', wall); let year = results.at(-1).y;
  const light = () => {
    const d = by.get(sel.value);
    results.forEach((r, i) => { const k = d?.ys[r.y], b = lamps[i]; b.className = !r.p.length ? 'rain' : d ? (k === 1 ? 'win' : k ? 'pod' : '') : ''; b.setAttribute('aria-pressed', r.y === year); b.setAttribute('aria-label', `${r.y}${k ? `, ${d.n} finished ${['', 'first', 'second', 'third'][k]}` : !r.p.length ? ', rained off' : ''}`); if (!d && r.y === year) b.classList.add('win'); });
    $('#driverText').textContent = d ? `${d.n}: ${d.w ? `${d.w} win${d.w > 1 ? 's' : ''}` : 'no wins'} and ${d.p} podium${d.p > 1 ? 's' : ''}, ${Object.keys(d.ys)[0]}${d.p > 1 ? ` to ${Object.keys(d.ys).at(-1)}` : ''}.` : `${by.size} drivers have stood on the Classic podium. ${list.filter((x) => x.w).length} of them have won it.`;
  };
  const podium = () => { const r = results.find((x) => x.y === year); $('#podium').innerHTML = `<h3>${r.y}</h3>` + (r.p.length ? `<ol>${r.p.map((n, i) => `<li><b>${i + 1}</b>${esc(n)}${i ? '' : `<span>${WHERE[r.from]}</span>`}</li>`).join('')}</ol>` : '') + (r.note ? `<p>${esc(r.note)}</p>` : ''); };
  wall.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { year = +b.dataset.y; podium(); light(); } });
  const pick = (n) => { sel.value = n; const d = by.get(n); if (d) { year = +(Object.entries(d.ys).filter(([, k]) => !d.w || k === 1).at(-1)[0]); podium(); } light(); };
  sel.addEventListener('change', () => pick(sel.value)); $('#quick').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick(b.dataset.d); });
  pick('Garry Rush'); settle();
}).catch(() => { $('.results').hidden = true; $('#controlLead').textContent = 'Every Classic podium since 1973.'; $('.all').open = true; });

/* ---------- race nights: links first, live grids once a feed is connected ---------- */
let feed = null, timer = 0;
function raceNight() {
  const d = raceDay(days, now()), box = $('#live'); clearTimeout(timer);
  if (!d) { box.hidden = true; return; }
  if (box.hidden) { box.hidden = false; }
  if (!box.dataset.grid) box.innerHTML = `<h3>${now() < d.race ? 'Racing today' : 'Race night'}: ${esc(d.meet.title)}</h3><p>Racing is down to start at ${clock(d.race)}. Follow the line-ups and lap times as they come in.</p><p class="links"><a class="key key-lit" href="https://www.myracepass.com/tracks/2366">Line-ups and live timing</a> <a class="key" href="https://www.clayperview.com/browse">Watch the stream</a></p>`;
  if (!feed?.source || document.hidden) return;
  get(feed.source).then((j) => {
    const g = readGrid(j, now()); if (!g) throw 0;
    box.dataset.grid = 1;
    box.innerHTML = `<h3>${esc(g.race)}</h3><p class="meta"><span>${esc(g.class)}</span>${g.laps ? `<span>${g.laps} laps</span>` : ''}<span>Updated ${clock(g.at)}${g.stale ? '. This grid is more than 15 minutes old.' : ''}</span></p><ol class="cars">${g.cars.map((c) => `<li><b>${c.pos}</b><em>${esc(c.no)}</em><span>${esc(c.name)}</span></li>`).join('')}</ol>`;
  }).catch(() => { if (box.dataset.grid) { delete box.dataset.grid; raceNight(); } }).finally(() => { clearTimeout(timer); timer = setTimeout(raceNight, Math.max(20, feed.every || 30) * 1000); });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) raceNight(); });
get('data/live.json').then((j) => { feed = j; raceNight(); }).catch(() => {});

/* ---------- SCREAM Quicktimes, the same board the game's own page shows ---------- */
const RUDE = /fuck|shit|cunt|bitch|pussy|nigg|faggot|slut|whore|wank|twat|rape|nazi|yamum|yourmum/;
const nice = (n) => (RUDE.test(String(n || '').toLowerCase().replace(/[^a-z]/g, '')) ? 'Driver' : String(n || 'Driver'));
const lap = (t) => (t >= 60 ? Math.floor(t / 60) + ':' + (t % 60).toFixed(3).padStart(6, '0') : Number(t).toFixed(3));
const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#F6E7C4');
const ink = (c) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex(c).slice(i, i + 2), 16)); return .2126 * r + .7152 * g + .0722 * b > 130 ? '#14101f' : '#fff'; };
get('https://scream-mp.mahda.workers.dev/lb?board=premier-1o6gq%3Apractice&period=all&dev=').then((j) => {
  const ids = new Set(), top = j.top.filter((e) => Number.isFinite(Number(e.t)) && (!e.id || (ids.has(e.id) ? false : ids.add(e.id)))).slice(0, 10);
  if (!top.length) { $('#times').innerHTML = '<li class="note">No laps on the board yet. <a href="/s2/play/">Set the first one.</a></li>'; return; }
  $('#times').innerHTML = top.map((e, i) => `<li><span class="rk">${i + 1}</span><span class="no" style="background:${hex(e.col)};color:${ink(e.col)}">${esc(String(e.num || '?').slice(0, 4))}</span><span class="nm">${esc(nice(e.name))}</span><span class="t">${lap(Number(e.t))}</span></li>`).join('');
  quick = { time: lap(Number(top[0].t)), num: String(top[0].num || '').slice(0, 4), name: nice(top[0].name).slice(0, 12) }; board(); settle();
}).catch(() => { $('#times').innerHTML = '<li class="note">The Quicktimes board didn’t answer. You’ll find the times in the game, under Race.</li>'; });

/* ---------- headlines ---------- */
get('headlines.json').then((j) => {
  const day = (d) => (Date.parse(d) ? new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Melbourne' }).format(new Date(d)) : '');
  const items = (j.items || []).filter((x) => /^https:\/\//.test(x.url)).sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0)), row = (x) => `<li><a href="${esc(x.url)}"><span>${esc(x.src)}<br>${day(x.date)}</span><b>${esc(x.t)}</b>${x.d ? `<p>${esc(x.d)}</p>` : ''}</a></li>`;
  const wire = $('#wire'); wire.innerHTML = items.slice(0, 6).map(row).join('') || '<li class="note">No stories right now.</li>';
  if (items.length > 6) { const b = document.createElement('button'); b.className = 'key wire-more'; b.textContent = `Show ${items.length - 6} more`; b.onclick = () => { wire.insertAdjacentHTML('beforeend', items.slice(6).map(row).join('')); b.remove(); }; wire.after(b); }
  $('#newsDate').textContent = `Stories about Premier Speedway and the Classic from around the web. Last checked ${day(j.builtAt)}.`;
}).catch(() => { $('#wire').innerHTML = '<li class="note">The headlines didn’t load. Try again in a minute.</li>'; });

season(); board(); raceNight(); settle(); document.fonts.ready.then(settle);
setInterval(() => { season(); board(); if (!feed?.source) raceNight(); }, 20000);

/* ---------- the map loads when you get near it, or when something asks for a pin ---------- */
let desk; const openMap = () => (desk ||= import('./map.js').then((m) => m.start()));
new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); openMap(); } }, { rootMargin: '900px' }).observe($('#map'));
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-pin],[data-layer]'); if (!b) return;
  $('.mapdesk').scrollIntoView({ block: 'start' }); const m = await openMap();
  if (b.dataset.pin) m.go(b.dataset.pin); else m.only(b.dataset.layer);
});
