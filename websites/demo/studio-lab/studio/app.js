// South West Sites Studio: the shell. Simple mode edits the real page in place; Director
// mode shows scenes, layers and the cue timeline. Saves are .sing files (studio-lab/sing).

import { encodeSing, decodeSing, describeAsset, sniffMime, withBase64, SingError } from '../sing/sing.js';
import {
  PRESENCE, SECTIONS, LAYER_KINDS, CUE_PRESETS, newDocument, setField, getPath, fieldRule, scene,
  addLayer, clampBase, presenceCues, sceneCues, presenceLayers, presenceMaterial, budget, motionId,
  checkLayerContent, splitLayerContent,
} from './model.js';
import { renderSite, countdownText } from './render.js';
import { keepFitted } from './fit.js';
import { loadModules } from './modules.js';
import { contrast } from '../../src/lib/color.mjs';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = {
  doc: null,
  assets: new Map(),     // sha256 -> Uint8Array
  urls: new Map(),       // sha256 -> blob: URL
  history: [],           // earlier saved versions: [{doc, savedAt, label}]
  undo: [], redo: [],
  mode: 'simple',
  device: 'desktop',
  selected: { scene: 'hero', layer: null },
  forceReduced: false,
  live: [],              // running timelines and materials, torn down on each render
  fileName: 'my-site.sing',
};
let mods;
const media = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => state.forceReduced || media.matches;
const level = () => state.doc.creative?.presence ?? 0;

// ---------- feedback ----------
function say(msg, tone = 'info') {
  const el = $('#status');
  el.textContent = msg;
  el.dataset.tone = tone;
}

// ---------- undo ----------
function snapshot() { return JSON.stringify({ config: state.doc.config, creative: state.doc.creative, assets: state.doc.assets }); }
function commit(mutator, label) {
  const before = snapshot();
  mutator(state.doc);
  if (snapshot() === before) return;
  state.undo.push(before);
  if (state.undo.length > 200) state.undo.shift();
  state.redo = [];
  render();
  autosave();
  if (label) say(label);
}
function restore(snap) {
  const s = JSON.parse(snap);
  Object.assign(state.doc, s);
  render();
  autosave();
}
function undo() { if (!state.undo.length) return say('Nothing to undo'); state.redo.push(snapshot()); restore(state.undo.pop()); say('Undone'); }
function redo() { if (!state.redo.length) return say('Nothing to redo'); state.undo.push(snapshot()); restore(state.redo.pop()); say('Redone'); }

// ---------- assets ----------
// Only photos bundled in the file are shown. The studio never fetches a picture from elsewhere.
function assetUrl(path) {
  const meta = state.doc.assets.find((a) => a.path === path);
  if (!meta) return null;
  if (state.urls.has(meta.sha256)) return state.urls.get(meta.sha256);
  const bytes = state.assets.get(meta.sha256);
  if (!bytes) return null;
  const url = URL.createObjectURL(new Blob([bytes], { type: meta.mime }));
  state.urls.set(meta.sha256, url);
  return url;
}

// ---------- rendering ----------
function teardown() {
  for (const x of state.live) { try { x.destroy(); } catch { /* already gone */ } }
  state.live = [];
}

// Motion only runs on plain text, so editable fields stop being tab stops while their scene
// plays, and become tab stops again when it finishes.
function setTabStops(scope, on) {
  for (const el of $$('[data-edit]', scope)) {
    if (el.dataset.editType === 'image') continue;
    if (on) el.tabIndex = 0; else el.removeAttribute('tabindex');
  }
}

function render() {
  teardown();
  const root = $('#site');
  renderSite(root, state.doc, { assetUrl, level: level() });
  root.classList.toggle('directing', state.mode === 'director');
  root.dataset.reduced = String(reduced());

  for (const el of $$('[data-edit]', root)) {
    if (el.dataset.editType !== 'image') el.setAttribute('aria-description', 'Press Enter to edit');
  }
  setTabStops(root, true);
  for (const el of $$('.layer .fit', root)) keepFitted(el, { max: 160 });

  // Backdrop material on the hero: the scene's own choice, or the one Presence suggests.
  const own = scene(state.doc, 'hero').material;
  const mat = own || presenceMaterial(level());
  const canvas = $('.hero .material', root);
  if (mat && canvas) {
    const { preset, ...params } = mat;
    const m = mods.shaders.createMaterial(canvas, { preset, params: { ...params, motion: false } });
    if (m) {
      state.live.push(m);
      root.classList.add('has-material');
      if (mat.motion && !reduced()) m.start();
    }
  }

  // One timeline per scene. In Simple mode scenes play as they scroll into view, like the
  // live site would. In Director mode the selected scene sits on the playhead.
  const timelines = new Map();
  for (const id of SECTIONS) {
    const el = $(`[data-scene="${id}"]`, root);
    const onUpdate = (u) => { if (u.state === 'complete' || u.state === 'static') setTabStops(el, true); };
    const tl = mods.timeline(el, sceneCues(state.doc, id), { reducedMotion: reduced(), onUpdate });
    if (tl) { timelines.set(id, tl); state.live.push(tl); }
  }
  state.timelines = timelines;
  const playScene = (id) => {
    const tl = timelines.get(id);
    if (!tl) return;
    const el = $(`[data-scene="${id}"]`, root);
    setTabStops(el, false);
    if (!tl.play()) setTabStops(el, true);
  };
  state.playSceneNow = playScene;
  if (state.mode === 'simple' && !reduced()) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { playScene(e.target.dataset.scene); io.unobserve(e.target); }
    }, { root: $('#stage'), threshold: 0.25 });
    for (const el of $$('[data-scene]', root)) io.observe(el);
    state.live.push({ destroy: () => io.disconnect() });
  }

  const tick = setInterval(() => { for (const el of $$('[data-countdown]', root)) el.textContent = countdownText(el.dataset.countdown); }, 1000);
  state.live.push({ destroy: () => clearInterval(tick) });

  renderChrome();
}

function renderChrome() {
  document.body.dataset.mode = state.mode;
  $('#stage').dataset.device = state.device;
  for (const b of $$('[data-mode-btn]')) b.setAttribute('aria-pressed', String(b.dataset.modeBtn === state.mode));
  for (const b of $$('[data-device-btn]')) b.setAttribute('aria-pressed', String(b.dataset.deviceBtn === state.device));
  const p = PRESENCE[level()];
  $('#presence').value = String(level());
  $('#presence').setAttribute('aria-valuetext', p.name);
  $('#presence-name').textContent = p.name;
  $('#presence-blurb').textContent = p.blurb;
  $('#undo').disabled = !state.undo.length;
  $('#redo').disabled = !state.redo.length;

  const sizes = new Map([...state.assets].map(([k, v]) => [k, v.length]));
  const b = budget(state.doc, sizes);
  $('#budget').textContent = `${Math.round(b.bytes / 1024)} KB · about ${Math.max(1, Math.round(b.seconds))} s on a slow connection`;
  $('#budget').dataset.tone = b.seconds > 6 ? 'warn' : 'ok';
  $('#motion-note').textContent = reduced() ? 'Showing the still version (reduced motion)' : 'Visitors who turn motion off get the still version';
  $('#using').textContent = `Motion: ${mods.using.motion} · Shaders: ${mods.using.shaders} · Checks: ${mods.using.document}`;

  renderLook();
  if (state.mode === 'director') renderDirector();
  renderHistory();
}

// ---------- the Look panel: colours with a live contrast check ----------
function renderLook() {
  const t = state.doc.config.theme || {};
  for (const key of ['brand', 'text', 'background', 'accent']) {
    const input = $(`#look-${key}`);
    if (input && /^#[0-9a-f]{6}$/i.test(t[key] || '')) input.value = t[key];
  }
  const out = $('#contrast');
  try {
    const r = contrast(t.text, t.background);
    const rb = contrast(t.brand, t.background);
    const ok = r >= 4.5 && rb >= 4.5;
    out.textContent = `Text ${r.toFixed(1)}:1 · Brand ${rb.toFixed(1)}:1 ${ok ? '· easy to read' : '· too faint, pick a stronger colour'}`;
    out.dataset.tone = ok ? 'ok' : 'warn';
  } catch { out.textContent = ''; }
}

// ---------- in-place editing (Aloha, modernised) ----------
let editing = null;

function beginEdit(el) {
  if (editing) endEdit(true);
  const path = el.dataset.edit;
  if (el.dataset.editType === 'image') return pickPhoto();
  if (!fieldRule(path)) return say("That part can't be edited here", 'warn');
  state.timelines?.forEach((tl) => tl.finish?.());
  setTabStops($('#site'), true);
  editing = { el, path, before: getPath(state.doc.config, path) ?? el.textContent };
  el.textContent = editing.before; // undo any letter-splitting from motion
  try { el.contentEditable = 'plaintext-only'; } catch { el.contentEditable = 'true'; } // older browsers
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.classList.add('editing');
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
  showBar(el, path);
}

function endEdit(keep) {
  if (!editing) return;
  const { el, path, before } = editing;
  editing = null;
  el.contentEditable = 'false';
  el.removeAttribute('contenteditable');
  el.classList.remove('editing');
  hideBar();
  const value = el.innerText ?? el.textContent;
  if (!keep || value === before) { el.textContent = before; return; }
  try {
    const next = setField(state.doc.config, path, value);
    commit((d) => { d.config = next; }, 'Saved in this browser');
  } catch (e) {
    el.textContent = before;
    say(e.message, 'warn');
  }
}

function sceneOf(el) { return el.closest('[data-scene]')?.dataset.scene || 'hero'; }

function showBar(el, path) {
  const bar = $('#context-bar');
  $('#cb-label').textContent = labelFor(path);
  bar.hidden = false;
  bar.dataset.path = path;
  bar.dataset.scene = sceneOf(el);
  place(bar, el);
}
function hideBar() { $('#context-bar').hidden = true; }
function place(bar, el) {
  const r = el.getBoundingClientRect();
  const bw = bar.offsetWidth || 320;
  const left = Math.max(8, Math.min(innerWidth - bw - 8, r.left));
  const top = r.top > 64 ? r.top - bar.offsetHeight - 8 : r.bottom + 8;
  bar.style.left = `${left}px`;
  bar.style.top = `${Math.max(8, top)}px`;
}
function labelFor(path) {
  const names = { name: 'Business name', tagline: 'Tagline', cta: 'Button', 'hero.heading': 'Main heading', 'hero.eyebrow': 'Small heading', servicesIntro: 'Services intro', contactIntro: 'Contact intro', 'about.heading': 'About heading', 'contact.email': 'Email', 'contact.phone': 'Phone', 'location.town': 'Town' };
  if (names[path]) return names[path];
  const m = /^services\.(\d+)\.(\w+)$/.exec(path);
  if (m) return `Service ${Number(m[1]) + 1}: ${m[2]}`;
  if (/^about\.body/.test(path)) return 'About paragraph';
  return path;
}

function animateField(choice) {
  const bar = $('#context-bar');
  const path = bar.dataset.path, sceneId = bar.dataset.scene;
  const target = motionId(path);
  endEdit(true);
  if (!target) return say(`${labelFor(path)} can't be animated (buttons and links stay still)`, 'warn');
  const [preset, split] = choice.split(':');
  commit((d) => {
    const s = scene(d, sceneId);
    s.cues = s.cues.filter((c) => c.target !== target);
    if (preset) {
      const ends = sceneCues(d, sceneId).filter((c) => c.target !== target).map((c) => c.startMs + 200);
      const cue = { target, preset, startMs: Math.min(3000, Math.max(0, ...ends)), durationMs: 800, easing: 'cinematic' };
      if (split === 'words') Object.assign(cue, { split: 'words', staggerMs: 80 });
      s.cues.push(cue);
    }
  }, preset ? `${CUE_PRESETS[preset]}${split ? ' word by word' : ''} added to ${labelFor(path)}` : `Animation removed from ${labelFor(path)}`);
  state.playSceneNow?.(sceneId);
}

// ---------- photos ----------
// The hero photo is decorative, as in the templates (a background behind the words), so it
// needs no description. Real types are sniffed from the bytes, not trusted from the name.
function pickPhoto() { $('#photo-input').click(); }
async function addPhoto(file) {
  if (!file) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMime(bytes);
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) return say('That file is not a PNG, JPEG or WebP photo', 'warn');
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[mime];
  const stem = file.name.replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'photo';
  try {
    const meta = await describeAsset(bytes, mime, `/images/${stem}-${Date.now().toString(36)}.${ext}`);
    state.assets.set(meta.sha256, bytes);
    commit((d) => {
      const old = d.config.hero?.image;
      d.config.hero = { ...(d.config.hero || {}), image: meta.path };
      d.assets = [...d.assets.filter((a) => a.path !== old), meta];
    }, 'Photo added');
  } catch (e) { say(e.message, 'warn'); }
}

// ---------- Director mode ----------
function renderDirector() {
  const list = $('#scene-list');
  list.replaceChildren();
  for (const id of SECTIONS) {
    const s = scene(state.doc, id);
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scene-btn';
    btn.textContent = id[0].toUpperCase() + id.slice(1);
    btn.setAttribute('aria-pressed', String(state.selected.scene === id && !state.selected.layer));
    btn.addEventListener('click', () => { state.selected = { scene: id, layer: null }; renderChrome(); $(`#site [data-scene="${id}"]`)?.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); });
    li.append(btn);
    const ul = document.createElement('ul');
    const auto = id === 'hero' ? presenceLayers(level(), state.doc) : [];
    for (const l of [...auto, ...(s.layers || [])]) {
      const item = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `layer-btn${l.auto ? ' auto' : ''}`;
      b.textContent = `${LAYER_KINDS[l.content?.kind]?.label || 'Layer'}${l.auto ? ' (from Presence)' : ''}`;
      b.disabled = Boolean(l.auto);
      b.setAttribute('aria-pressed', String(state.selected.layer === l.id));
      b.addEventListener('click', () => { state.selected = { scene: id, layer: l.id }; renderChrome(); });
      item.append(b);
      ul.append(item);
    }
    li.append(ul);
    list.append(li);
  }
  for (const el of $$('#site .layer')) el.classList.toggle('selected', el.dataset.layer === state.selected.layer);
  renderInspector();
  renderTimeline();
}

function selectedLayer() {
  const s = scene(state.doc, state.selected.scene);
  return (s.layers || []).find((l) => l.id === state.selected.layer) || null;
}

function field(label, value, onChange, attrs = {}) {
  const wrap = document.createElement('label');
  wrap.className = 'field';
  const span = document.createElement('span');
  span.textContent = label;
  const input = document.createElement('input');
  Object.assign(input, { value: value ?? '', ...attrs });
  input.addEventListener('change', () => onChange(input.value));
  wrap.append(span, input);
  return wrap;
}

function renderInspector() {
  const box = $('#inspector');
  box.replaceChildren();
  const sceneId = state.selected.scene;
  const layer = selectedLayer();
  const h = document.createElement('h3');
  h.textContent = layer ? LAYER_KINDS[layer.content.kind].label : `Scene: ${sceneId}`;
  box.append(h);
  const edit = (fn, msg) => commit((d) => fn(scene(d, sceneId).layers.find((x) => x.id === layer.id)), msg);
  if (layer) {
    for (const [key, label] of Object.entries(LAYER_KINDS[layer.content.kind].fields)) {
      box.append(field(label, layer.content[key], (v) => {
        const next = { ...layer.content, [key]: String(v).slice(0, 300) };
        try { checkLayerContent(next); } catch (e) { return say(e.message, 'warn'); }
        edit((l) => { l.content = next; });
      }));
    }
    const geo = document.createElement('fieldset');
    const lg = document.createElement('legend');
    lg.textContent = 'Position and size (% of the scene)';
    geo.append(lg);
    for (const k of ['x', 'y', 'w', 'h']) {
      geo.append(field({ x: 'Left', y: 'Top', w: 'Width', h: 'Height' }[k], layer.base[k] / 100, (v) => edit((l) => {
        l.base = clampBase({ ...l.base, [k]: Number(v) * 100 });
      }), { type: 'number', min: 0, max: 100, step: 0.5 }));
    }
    box.append(geo);
    const tip = document.createElement('p');
    tip.className = 'hint';
    tip.textContent = 'Drag it on the page, or select it and use the arrow keys (Shift moves further). On phones, layers stack in order under the scene.';
    box.append(tip);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'danger';
    rm.textContent = 'Remove layer';
    rm.addEventListener('click', () => {
      commit((d) => { const s = scene(d, sceneId); s.layers = s.layers.filter((x) => x.id !== layer.id); s.cues = s.cues.filter((c) => c.target !== `layer-${layer.id}`); }, 'Layer removed');
      state.selected.layer = null;
      renderChrome();
    });
    box.append(rm);
  } else {
    const add = document.createElement('div');
    add.className = 'add-layer';
    const p = document.createElement('p');
    p.textContent = 'Add a layer to this scene:';
    add.append(p);
    for (const [kind, def] of Object.entries(LAYER_KINDS)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = def.label;
      b.addEventListener('click', () => {
        let made;
        commit((d) => {
          made = addLayer(d, sceneId, kind);
          if (kind !== 'ticker') scene(d, sceneId).cues.push({ target: `layer-${made.id}`, preset: kind === 'lowerThird' ? 'reveal' : 'lift', startMs: 600, durationMs: 700, easing: 'cinematic' });
        }, `${def.label} added`);
        state.selected.layer = made.id;
        renderChrome();
      });
      add.append(b);
    }
    box.append(add);
    if (sceneId === 'hero') {
      const sel = document.createElement('label');
      sel.className = 'field';
      const span = document.createElement('span');
      span.textContent = 'Backdrop';
      const s = document.createElement('select');
      const opts = [['', 'Follow the Presence dial'], ...(mods.shaders.listMaterials?.() || []).map((m) => [m.preset, m.label])];
      const cur = scene(state.doc, 'hero').material?.preset || '';
      for (const [v, l] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = l; o.selected = v === cur; s.append(o); }
      s.addEventListener('change', () => commit((d) => {
        const sc = scene(d, 'hero');
        if (!s.value) delete sc.material;
        else sc.material = { version: 1, preset: s.value, palette: sc.material?.palette || 'plum', intensity: 0.7, speed: 0.5, motion: true };
      }, 'Backdrop changed'));
      sel.append(span, s);
      box.append(sel);
    }
  }
}

function renderTimeline() {
  const sceneId = state.selected.scene;
  const own = scene(state.doc, sceneId).cues;
  const taken = new Set(own.map((c) => c.target));
  const auto = presenceCues(level(), sceneId).filter((c) => !taken.has(c.target));
  const rows = [...auto, ...own.map((c, i) => ({ ...c, ownIndex: i }))];
  const tl = state.timelines?.get(sceneId);
  const dur = Math.max(1000, tl?.duration || 0, ...rows.map((c) => c.startMs + c.durationMs));
  $('#tl-scene').textContent = `Scene: ${sceneId}`;
  const tracks = $('#tl-tracks');
  tracks.replaceChildren();
  const nameOf = (t) => (t.startsWith('layer-') ? 'Layer' : labelFor(Object.entries({ 'hero-eyebrow': 'hero.eyebrow', 'hero-heading': 'hero.heading', 'hero-tagline': 'tagline', 'about-heading': 'about.heading', 'services-intro': 'servicesIntro', 'contact-intro': 'contactIntro' }).find(([k]) => k === t)?.[1] || t));
  for (const c of rows) {
    const row = document.createElement('li');
    row.className = `track${c.auto ? ' auto' : ''}`;
    const name = document.createElement('span');
    name.className = 'track-name';
    name.textContent = `${nameOf(c.target)} · ${CUE_PRESETS[c.preset] || c.preset}${c.split === 'words' ? ' by word' : ''}${c.auto ? ' (Presence)' : ''}`;
    const lane = document.createElement('span');
    lane.className = 'lane';
    const bar = document.createElement('span');
    bar.className = 'cue-bar';
    bar.style.setProperty('--l', `${(c.startMs / dur) * 100}%`);
    bar.style.setProperty('--w', `${Math.max(2, (c.durationMs / dur) * 100)}%`);
    lane.append(bar);
    row.append(name, lane);
    if (!c.auto) {
      const at = document.createElement('input');
      Object.assign(at, { type: 'number', min: 0, max: 10000, step: 50, value: c.startMs, className: 'at' });
      at.setAttribute('aria-label', `Start time in milliseconds for ${name.textContent}`);
      at.addEventListener('change', () => commit((d) => { scene(d, sceneId).cues[c.ownIndex].startMs = Math.max(0, Math.min(10000, Math.round(Number(at.value) || 0))); }));
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'icon';
      rm.textContent = 'Remove';
      rm.setAttribute('aria-label', `Remove ${name.textContent}`);
      rm.addEventListener('click', () => commit((d) => { scene(d, sceneId).cues.splice(c.ownIndex, 1); }, 'Cue removed'));
      row.append(at, rm);
    }
    tracks.append(row);
  }
  const scrub = $('#tl-scrub');
  scrub.max = String(dur);
  scrub.value = String(dur);
  $('#tl-time').textContent = `${(dur / 1000).toFixed(1)} s`;
  state.tlDuration = dur;
}

function scrubTo(ms) {
  const tl = state.timelines?.get(state.selected.scene);
  setTabStops($(`#site [data-scene="${state.selected.scene}"]`), false);
  tl?.seek?.(ms);
  $('#tl-time').textContent = `${(ms / 1000).toFixed(1)} s`;
}

function playScene() {
  const tl = state.timelines?.get(state.selected.scene);
  if (!tl) return;
  if (reduced()) return say('Motion is off (reduced motion), so the scene shows its final state');
  tl.seek(0);
  state.playSceneNow(state.selected.scene);
  const start = performance.now();
  const step = () => {
    const t = performance.now() - start;
    $('#tl-scrub').value = String(Math.min(t, state.tlDuration));
    $('#tl-time').textContent = `${(Math.min(t, state.tlDuration) / 1000).toFixed(1)} s`;
    if (t < state.tlDuration) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Dragging and nudging layers.
function layerFromEl(el) {
  const sceneId = el.dataset.sceneOf;
  return { sceneId, layer: (scene(state.doc, sceneId).layers || []).find((l) => l.id === el.dataset.layer) };
}
function startDrag(e, el) {
  const { sceneId, layer } = layerFromEl(el);
  if (!layer) return;
  e.preventDefault();
  state.selected = { scene: sceneId, layer: layer.id };
  const box = el.parentElement.getBoundingClientRect();
  const g0 = { ...layer.base };
  const x0 = e.clientX, y0 = e.clientY;
  el.setPointerCapture(e.pointerId);
  let g = g0;
  const move = (ev) => {
    g = clampBase({ ...g0, x: g0.x + ((ev.clientX - x0) / box.width) * 10000, y: g0.y + ((ev.clientY - y0) / box.height) * 10000 });
    el.style.setProperty('--x', `${g.x / 100}%`);
    el.style.setProperty('--y', `${g.y / 100}%`);
  };
  const up = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    commit((d) => { scene(d, sceneId).layers.find((l) => l.id === layer.id).base = g; });
    renderChrome();
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
}
function nudge(el, dx, dy) {
  const { sceneId, layer } = layerFromEl(el);
  if (!layer) return;
  commit((d) => { const l = scene(d, sceneId).layers.find((x) => x.id === layer.id); l.base = clampBase({ ...l.base, x: l.base.x + dx * 100, y: l.base.y + dy * 100 }); });
  $(`#site [data-layer="${CSS.escape(layer.id)}"]`)?.focus();
}

// ---------- history ----------
function renderHistory() {
  const ol = $('#history-list');
  ol.replaceChildren();
  const fmt = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Australia/Melbourne' });
  state.history.forEach((g, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `Version ${i + 1} · ${fmt.format(new Date(g.savedAt))}${g.label ? ` · ${g.label}` : ''}`;
    b.addEventListener('click', () => {
      const old = structuredClone(g.doc);
      commit((d) => { d.config = old.config; d.creative = old.creative; d.assets = old.assets; }, `Back to version ${i + 1}. Your newer work is still in the file and in Undo.`);
    });
    li.append(b);
    ol.append(li);
  });
  $('#history-empty').hidden = state.history.length > 0;
}

// ---------- saving and opening ----------
const DB = 'sws-studio';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbPut(key, value) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('files', 'readwrite'); tx.objectStore('files').put(value, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function idbGet(key) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('files'); const q = tx.objectStore('files').get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }

let saveTimer = 0;
function autosave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try { await idbPut('current', await encodeSing(state.doc, { assets: state.assets, history: state.history, label: 'Autosave' })); } catch (e) { say(`Couldn't keep a copy in this browser: ${e?.message || 'storage is off'}. Save the .sing file to keep your work.`, 'warn'); }
  }, 600);
}

async function saveFile() {
  try {
    const now = Date.now();
    const bytes = await encodeSing(state.doc, { assets: state.assets, history: state.history, savedAt: now, label: 'Saved' });
    state.history.push({ doc: structuredClone(state.doc), savedAt: now, label: 'Saved' });
    try { await idbPut('current', bytes); } catch { /* the download below still has everything */ }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.download = state.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    renderHistory();
    say(`Saved ${state.fileName} (${Math.round(bytes.length / 1024)} KB, ${state.history.length} version${state.history.length === 1 ? '' : 's'} inside). Keep it somewhere safe.`, 'ok');
  } catch (e) { say(`Couldn't save: ${e?.message || e}`, 'warn'); }
}

async function openBytes(bytes, name) {
  try {
    const out = await decodeSing(bytes);
    // Layer words are checked here; everything else by studio-lab/document when it is present.
    const { doc: rest, contents } = splitLayerContent(out.doc);
    for (const c of contents) checkLayerContent(c);
    if (mods.document) {
      const assets = new Map([...out.assets].map(([k, v]) => [k, v.bytes]));
      const v = await mods.document.validateDocument(withBase64(rest, assets));
      if (!v.ok) throw new SingError('INVALID', `The site document didn't pass its checks: ${(v.errors || []).slice(0, 2).join('; ')}`);
    }
    for (const u of state.urls.values()) URL.revokeObjectURL(u);
    state.urls.clear();
    state.assets = new Map([...out.assets].map(([k, v]) => [k, v.bytes]));
    const history = [];
    for (const g of out.generations.slice(0, -1)) history.push({ doc: await out.loadGeneration(g.gen), savedAt: g.savedAt, label: g.label });
    const last = out.generations.at(-1);
    history.push({ doc: structuredClone(out.doc), savedAt: last.savedAt, label: last.label });
    // Older versions may use photos the newest one dropped; keep their bytes so they reopen.
    for (const g of history) for (const a of g.doc.assets || []) {
      if (state.assets.has(a.sha256)) continue;
      const got = await out.loadAsset(a.sha256);
      if (got) state.assets.set(a.sha256, got.bytes);
    }
    state.doc = out.doc;
    state.history = history;
    state.undo = []; state.redo = [];
    if (name) state.fileName = name.endsWith('.sing') ? name : `${name}.sing`;
    render();
    say(`Opened ${name || 'your site'}${out.readOnly ? ' (read-only: made by a newer studio)' : ''}. ${history.length} saved version${history.length === 1 ? '' : 's'} inside.`, 'ok');
  } catch (e) {
    say(e instanceof SingError ? `Couldn't open that file: ${e.message}` : `Couldn't open that file: ${e.message}`, 'warn');
  }
}

// ---------- start ----------
async function start() {
  mods = await loadModules();
  let opened = false;
  try {
    const saved = await idbGet('current');
    if (saved) { await openBytes(saved, 'your last session'); opened = Boolean(state.doc); }
  } catch { /* no saved copy */ }
  if (!opened) {
    const res = await fetch('../../clients/examples/business.json');
    const config = await res.json();
    // The studio loads nothing from other servers, so remote demo photos are left out.
    if (config.hero && /^https?:/i.test(config.hero.image || '')) { delete config.hero.image; delete config.hero.credit; }
    state.doc = newDocument(config);
    state.fileName = `${String(config.name || 'my-site').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.sing`;
    render();
    say('Click any words on the page to change them. Turn the Presence dial for more or less flair.');
  }
  wire();
}

function wire() {
  const site = $('#site');
  site.addEventListener('click', (e) => {
    const t = e.target.closest('[data-edit]');
    if (t && !t.classList.contains('editing')) { e.preventDefault(); beginEdit(t); return; }
    if (!t && e.target.closest('a')) e.preventDefault();
  });
  site.addEventListener('keydown', (e) => {
    const t = e.target;
    if (editing && t === editing.el) {
      if (e.key === 'Escape') { e.preventDefault(); endEdit(false); }
      else if (e.key === 'Enter' && (fieldRule(editing.path)?.type !== 'rich' || !e.shiftKey)) { e.preventDefault(); endEdit(true); }
      return;
    }
    if (t.matches?.('[data-edit]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); beginEdit(t); return; }
    if (state.mode === 'director' && t.classList?.contains('layer') && !t.classList.contains('auto')) {
      const step = e.shiftKey ? 5 : 1;
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (moves[e.key]) { e.preventDefault(); nudge(t, ...moves[e.key]); }
    }
  });
  site.addEventListener('focusout', (e) => { if (editing && e.target === editing.el && !$('#context-bar').contains(e.relatedTarget)) endEdit(true); });
  site.addEventListener('pointerdown', (e) => {
    const layer = e.target.closest('.layer');
    if (state.mode === 'director' && layer && !layer.classList.contains('auto')) startDrag(e, layer);
  });
  site.addEventListener('dragover', (e) => e.preventDefault());

  $('#cb-done').addEventListener('click', () => endEdit(true));
  $('#cb-animate').addEventListener('change', (e) => { const v = e.target.value; e.target.value = ''; if (v) animateField(v === 'none' ? '' : v); });
  $('#stage').addEventListener('scroll', () => { if (editing) place($('#context-bar'), editing.el); }, { passive: true });

  $('#presence').addEventListener('input', (e) => commit((d) => { d.creative.presence = Number(e.target.value); }, `Presence: ${PRESENCE[Number(e.target.value)].name}`));
  for (const b of $$('[data-mode-btn]')) b.addEventListener('click', () => { endEdit(true); state.mode = b.dataset.modeBtn; render(); });
  for (const b of $$('[data-device-btn]')) b.addEventListener('click', () => { state.device = b.dataset.deviceBtn; renderChrome(); });
  $('#undo').addEventListener('click', undo);
  $('#redo').addEventListener('click', redo);
  $('#save').addEventListener('click', saveFile);
  $('#open').addEventListener('click', () => $('#file-input').click());
  $('#file-input').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) await openBytes(new Uint8Array(await f.arrayBuffer()), f.name); e.target.value = ''; });
  $('#photo-input').addEventListener('change', async (e) => { await addPhoto(e.target.files[0]); e.target.value = ''; });
  $('#reduced').addEventListener('change', (e) => { state.forceReduced = e.target.checked; render(); });
  $('#tl-scrub').addEventListener('input', (e) => scrubTo(Number(e.target.value)));
  $('#tl-play').addEventListener('click', playScene);
  $('#export').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state.doc.config, null, 2)], { type: 'application/json' }));
    a.download = 'site.json';
    a.click();
    say('Downloaded the site settings as JSON, the file the website build uses');
  });
  for (const key of ['brand', 'text', 'background', 'accent']) {
    $(`#look-${key}`).addEventListener('change', (e) => commit((d) => { d.config.theme = { ...(d.config.theme || {}), [key]: e.target.value }; }, 'Colour changed'));
  }
  media.addEventListener?.('change', render);

  // Drop a .sing file anywhere to open it.
  addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file')) e.preventDefault(); });
  addEventListener('drop', async (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    if (/\.sing$/i.test(f.name)) await openBytes(new Uint8Array(await f.arrayBuffer()), f.name);
    else await addPhoto(f);
  });
  addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || editing) return;
    if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (e.key.toLowerCase() === 's') { e.preventDefault(); saveFile(); }
  });
}

start().catch((e) => say(`The studio couldn't start: ${e.message}`, 'warn'));
