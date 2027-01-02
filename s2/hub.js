// Invite links made before the hub went in point at /s2/?room=…; send them on to the game.
if (new URLSearchParams(location.search).has('room')) location.replace('play/' + location.search + location.hash);

// SCREAM 2 hub. Motion and backdrops come from the South West Sites studio modules in vendor/studio.
import { createDirector } from './vendor/studio/director.mjs?v=1a3cc9a';
import { mountMaterial } from './vendor/studio/material.mjs?v=1a3cc9a';

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const saveData = !!(navigator.connection && navigator.connection.saveData);

// Shader backdrop behind the hero (still picture when motion is off or WebGL is missing).
const hero = document.getElementById('hero');
try {
  mountMaterial(hero, { material: { version: 1, preset: 'embers', palette: 'gold', intensity: 0.6, speed: 0.45, motion: true }, lowPower: saveData });
} catch (e) { /* the CSS gradient stays as the backdrop */ }

// Every section plays its studio animation each time it comes into view, scrolling down or back up,
// and resets to its first frame once it has left the screen, ready to play again.
const heroCues = [
  { target: 'eyebrow', preset: 'slide-left', startMs: 0, durationMs: 450, easing: 'cubic-out' },
  { target: 'headline', preset: 'elastic', startMs: 120, durationMs: 1100, split: 'graphemes', staggerMs: 45, easing: 'cinematic' },
  { target: 'tagline', preset: 'reveal', startMs: 700, durationMs: 650, easing: 'gentle' },
  { target: 'copy', preset: 'focus', startMs: 950, durationMs: 700, easing: 'gentle' },
];
const looks = [['bounce', 'back-out'], ['flip-x', 'cubic-out'], ['drop', 'spring'], ['settle', 'gentle']];
const scenes = new Map();
const heroScene = document.getElementById('heroScene');
const ctas = document.querySelector('.ctas');
try { scenes.set(heroScene, createDirector(heroScene, heroCues)); } catch (e) {}
document.querySelectorAll('[data-scene]').forEach((el, i) => {
  const [preset, easing] = looks[i % looks.length];
  try {
    scenes.set(el, createDirector(el, [
      { target: 'kick', preset: 'fade', startMs: 0, durationMs: 400, easing: 'gentle' },
      { target: 'head', preset, startMs: 80, durationMs: 850, split: 'words', staggerMs: 90, easing },
    ]));
  } catch (e) {}
});
const replay = (el) => { el.classList.remove("in"); void el.offsetWidth; el.classList.add("in"); };
const sceneWatch = new IntersectionObserver((entries) => {
  for (const en of entries) {
    const d = scenes.get(en.target);
    if (!d) continue;
    if (en.isIntersecting) {
      if (!en.target.dataset.playing) { en.target.dataset.playing = '1'; d.play(); if (en.target === heroScene && ctas) replay(ctas); }
    } else {
      delete en.target.dataset.playing;
      d.seek(0);
    }
  }
}, { threshold: 0 });
scenes.forEach((d, el) => { if (el !== heroScene) d.seek(0); sceneWatch.observe(el); });

// Mode cards and links pop in one after another, and again each time they come back into view.
if (!reduce.matches && 'IntersectionObserver' in window) {
  const pops = [...document.querySelectorAll('.card, .links li')];
  pops.forEach((c) => c.classList.add('reveal'));
  const pop = new IntersectionObserver((entries) => {
    entries.filter((en) => en.isIntersecting).forEach((en, i) => {
      en.target.style.transitionDelay = (i * 80) + 'ms';
      en.target.classList.add('in');
    });
    entries.filter((en) => !en.isIntersecting).forEach((en) => {
      en.target.style.transitionDelay = '0ms';
      en.target.classList.remove('in');
    });
  }, { threshold: 0 });
  pops.forEach((c) => pop.observe(c));
}

// Phone menu.
const menu = document.querySelector('.menu');
const links = document.getElementById('navlinks');
menu.addEventListener('click', () => {
  const open = links.classList.toggle('open');
  menu.setAttribute('aria-expanded', String(open));
});
links.addEventListener('click', (e) => {
  if (e.target.closest('a')) { links.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); }
});

// High scores, read from the game's own Quicktimes board (default Premier track, practice laps).
const LB = 'https://scream-mp.mahda.workers.dev/lb';
const BOARD = 'premier-1o6gq:practice';
const board = document.getElementById('board');
const ticker = document.getElementById('ticker');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = (c) => (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c || '') ? c : '#9AA3B5');
const inkOn = (c) => {
  let h = hex(c).slice(1); if (h.length === 3) h = [...h].map((x) => x + x).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#0a0d1c' : '#F5F3EE';
};
// Names come from players, so hide rude ones on this front page.
const RUDE = /fuck|shit|cunt|bitch|pussy|nigg|faggot|slut|whore|wank|twat|rape|nazi|yamum|yourmum/;
const clean = (n) => (RUDE.test(String(n || '').toLowerCase().replace(/[^a-z]/g, '')) ? 'Driver' : (n || 'Driver'));
const fmt = (t) => (t >= 60 ? Math.floor(t / 60) + ':' + (t % 60).toFixed(3).padStart(6, '0') : Number(t).toFixed(3));
const rank = (i) => (i < 3 ? (i + 1) + ['ST', 'ND', 'RD'][i] : (i + 1) + 'TH');

async function loadScores(period) {
  board.setAttribute('aria-busy', 'true');
  try {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(`${LB}?board=${encodeURIComponent(BOARD)}&period=${period}&dev=`, { cache: 'no-store', signal: ctl.signal });
    clearTimeout(timer);
    const j = await r.json();
    if (!j || !Array.isArray(j.top)) throw new Error('no board');
    const ids = new Set();
    const top = j.top.filter((e) => Number.isFinite(Number(e.t)))
      .filter((e) => !e.id || (ids.has(e.id) ? false : ids.add(e.id)))
      .slice(0, 10);
    board.innerHTML = top.length
      ? top.map((e, i) => `<li><span class="rk">${rank(i)}</span><span class="no" style="background:${hex(e.col)};color:${inkOn(e.col)}">${esc(e.num || '?')}</span><span class="nm">${esc(clean(e.name))}</span><span class="t">${fmt(Number(e.t))}</span></li>`).join('')
      : `<li class="note">No practice laps on the board${period === 'month' ? ' this month' : ''} yet. <a href="play/">Set the first one.</a></li>`;
    if (period === 'all' && top.length) {
      ticker.textContent = 'Quicktimes  ' + top.slice(0, 3).map((e, i) => `${i + 1}. #${e.num || '?'} ${clean(e.name)} ${fmt(Number(e.t))}`).join('   ');
      ticker.hidden = false;
    }
  } catch (e) {
    board.innerHTML = '<li class="note">The Quicktimes board didn\'t answer just now. The times are still in the game: open the Race tab and pick Quicktimes.</li>';
  } finally {
    board.removeAttribute('aria-busy');
  }
}
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  loadScores(b.dataset.period);
}));
loadScores('all');

// Install for offline play. The manifest belongs to the game, so the installed icon opens the game itself.
// The game's service worker (play/sw.js) keeps the game on the device; it is only started from here once
// someone installs, so looking at this page never downloads the game.
const installBtn = document.getElementById('install');
const installNote = document.getElementById('installNote');
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(navigator.userAgent);
document.getElementById(isApple ? 'howIphone' : isAndroid ? 'howAndroid' : 'howComputer').classList.add('mine');
const gameHome = new URL('play/', location.href).href;
const isSaved = async () => { try { return !!(await caches.match(gameHome)); } catch (e) { return false; } };
const note = (text) => { installNote.textContent = text; };
if (isApple) note('On iPhone and iPad you add it yourself. It takes three taps, shown below.');
if (await isSaved()) note('SCREAM 2 is saved on this device. Solo racing works with no internet.');
let prompt = null;
addEventListener('beforeinstallprompt', async (e) => {
  e.preventDefault();
  prompt = e;
  installBtn.hidden = false;
  if (!(await isSaved())) note('Works with a keyboard, touch, gamepad or wheel, same as here.');
});
async function saveGame() {
  if (!('serviceWorker' in navigator)) return;
  if (await isSaved()) { note('Installed and saved. Solo racing works with no internet.'); return; }
  note('Downloading the game, about 4 MB. Keep this page open\u2026');
  try {
    await navigator.serviceWorker.register('play/sw.js', { scope: 'play/' });
    for (let i = 0; i < 600 && !(await isSaved()); i++) await new Promise((r) => setTimeout(r, 500));
    note(await isSaved() ? 'Installed and saved. Solo racing works with no internet.' : 'The download is slow. Open SCREAM from its icon while you still have internet and it will finish.');
  } catch (e) {
    note('The download stopped. Open SCREAM from its icon while you have internet and it will finish.');
  }
}
installBtn.addEventListener('click', async () => {
  if (!prompt) return;
  const p = prompt;
  prompt = null;
  p.prompt();
  const choice = await p.userChoice.catch(() => null);
  if (choice && choice.outcome === 'accepted') { installBtn.hidden = true; saveGame(); }
});
addEventListener('appinstalled', () => { installBtn.hidden = true; saveGame(); });
