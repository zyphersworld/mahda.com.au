import { PAINTS, BLENDS, DEFAULT_PAINT, paintHero } from './backdrops.js?v=30482f9';
// Greene Sites Studio: the shell. Simple mode edits the real page in place; Director
// mode shows scenes, layers and the cue timeline. Saves are .sing files (studio-lab/sing).

import { encodeSing, decodeSing, describeAsset, sniffMime, withBase64, SingError } from './lib/sing/sing.js?v=30482f9';
import {
  PRESENCE, SECTIONS, LAYER_KINDS, CUE_PRESETS, newDocument, setField, getPath, fieldRule, scene,
  blankDocument, useTemplate, addLayer, addAssetLayer, assetBase, setPlace, cleanPlace, clampBase, presenceCues, sceneCues, presenceLayers, presenceMaterial, budget, motionId,
  checkLayerContent, splitLayerContent, checkStudioExtras, TEXT_FONTS, ALIGNS, WEIGHTS,
  checkTypography, cleanTypography, clampTransform, clampTilt, TILT_LIMIT, FITS, TEXT3D_LIGHTS, checkText3d, TRANSFORM_LIMITS,
  layersFrontToBack, restackLayers, moveLayer, removeLayer, splitStudioOnly, checkStudioOnly,
} from './model.js?v=30482f9';
import { isBlank, sceneOrder, drawnScenes, sceneLabel, sceneHidden, isBuiltIn, removedScenes, addCanvasScene, removeScene, restoreScene, setSceneHidden, addGroup, setLayerGroup, ungroup, setGroupHidden, renameGroup, groupsIn, setLayerHidden } from './scenes.js?v=30482f9';
import { PALETTES, PALETTE_TOOLS, ICON_GROUPS, ICONS, SHAPES, SHAPE_GROUPS, THEMES, BACKGROUNDS, STUDIO_SEQUENCES, studioSequenceCues, LIBRARY_WARNINGS, TEMPLATES } from './library.js?v=30482f9';
import { renderSite, countdownText, clockText, applyTypography, applyTransform, applyPlace, buildShape, canFit, canText3d, setTextures, textureOf } from './render.js?v=30482f9';
import { loadFonts, fontsIn, loadFileFonts, fileFonts, fontStack } from './fonts.js?v=30482f9';
import { FONTS } from './lib/fonts.js?v=30482f9';
import { keepFitted } from './fit.js?v=30482f9';
import { playableCues, fitScaled, watchScenes, playEntrance } from './live.js?v=30482f9';
import { loadTemplateList, fetchTemplateFile } from './template-list.js?v=30482f9';
import { loadModules } from './modules.js?v=30482f9';
import { contrast, onColour, mix } from './lib/color.js?v=30482f9';
import { initLayout } from './layout.js?v=30482f9';
import * as ui from './controls.js?v=30482f9';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = {
  doc: null,
  assets: new Map(),     // sha256 -> Uint8Array
  urls: new Map(),       // sha256 -> blob: URL
  history: [],           // earlier saved versions: [{doc, savedAt, label}]
  carried: [],           // parts of the file a newer studio wrote, kept unopened for the next save
  undo: [], redo: [],
  mode: 'simple',
  device: 'desktop',
  selected: { scene: 'hero', layer: null },
  forceReduced: false,
  live: [],              // running timelines and materials, torn down on each render
  motionErr: new Map(),  // scene id -> why its motion last refused to play
  fileName: 'my-site.sing',
  leftTab: 'scenes',     // the left drawer: 'scenes' (what's on the page) or 'add' (the library)
  rightTab: 'edit',      // the right drawer: 'edit' (what's selected) or 'site' (the whole site)
  preview: null,         // while previewing: where to put things back afterwards
};
let mods;
// The template menu, read from templates/index.json once the studio starts.
let templateList = [...TEMPLATES];
let layout; // the stage, drawers and timeline sizes (layout.js)
const media = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => state.forceReduced || media.matches;
// What to tell someone when the preview stays still.
const stillReason = () => (media.matches
  ? 'Your computer is set to reduce motion, so the preview stays still. Turn animation effects back on in your system settings to see it move.'
  : 'Showing the still version, as visitors who turn motion off will see it.');
const level = () => state.doc.creative?.presence ?? 0;

// ---------- feedback ----------
// Messages show for a few seconds (longer for a problem) and then fade, so they never sit over
// the page; a click dismisses one sooner.
let sayTimer = 0;
// Messages sit over the bottom of the stage, so they never cover the drawers or the timeline.
function placeStatus() {
  const el = $('#status');
  const st = $('#stage')?.getBoundingClientRect();
  if (!el || !st || st.width < 200 || st.height < 120) return;
  el.style.setProperty('--status-x', `${Math.round(st.left + st.width / 2)}px`);
  el.style.setProperty('--status-bottom', `${Math.round(Math.max(14, innerHeight - Math.min(innerHeight, st.bottom) + 12))}px`);
  el.style.setProperty('--status-w', `${Math.round(st.width - 24)}px`);
}
function say(msg, tone = 'info') {
  const el = $('#status');
  placeStatus();
  el.textContent = msg;
  el.dataset.tone = tone;
  el.classList.remove('gone');
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => el.classList.add('gone'), tone === 'warn' ? 9000 : 4500);
}

// ---------- undo ----------
// Studio settings (doc.studio: scene names, show/hide, groups) are part of every undo step too.
function snapshot() { return JSON.stringify({ config: state.doc.config, creative: state.doc.creative, assets: state.doc.assets, studio: state.doc.studio }); }
// Options: `then` runs after the change and before the redraw, so selecting what was just made
// costs no second redraw of the panels. `pageAsIs` is for a change the page already shows (a layer
// that was dragged, resized or turned on the page): only the panels are drawn again.
function commit(mutator, label, { then, pageAsIs = false } = {}) {
  const before = snapshot();
  mutator(state.doc);
  if (snapshot() === before) return;
  then?.();
  state.undo.push(before);
  if (state.undo.length > 200) state.undo.shift();
  state.redo = [];
  if (pageAsIs) renderChrome(); else render();
  autosave();
  if (label) say(label);
}
function restore(snap) {
  const s = JSON.parse(snap);
  // A key the older step didn't have (doc.studio before the first group) goes, not lingers.
  if (!('studio' in s)) delete state.doc.studio;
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
  state.fills = new Map();
}

// Motion only runs on plain text, so editable fields stop being tab stops while their scene
// plays, and become tab stops again when it finishes.
function setTabStops(scope, on) {
  // In preview the words are plain page text, never tab stops for editing.
  if (state.preview) on = false;
  for (const el of $$('[data-edit]', scope)) {
    if (el.dataset.editType === 'image') continue;
    if (on) el.tabIndex = 0; else el.removeAttribute('tabindex');
  }
}

function render() {
  state.renderRev = (state.renderRev || 0) + 1;
  teardown();
  const root = $('#site');
  setTextures(mods.textures);
  renderSite(root, state.doc, { assetUrl, level: level() });
  root.classList.toggle('directing', state.mode === 'director' && !state.preview);
  root.classList.toggle('previewing', !!state.preview);
  root.setAttribute('aria-label', state.preview ? 'Your page, as visitors see it' : 'Your page, editable');
  root.dataset.reduced = String(reduced());

  for (const el of $$('[data-edit]', root)) {
    if (el.dataset.editType !== 'image' && !state.preview) el.setAttribute('aria-description', 'Press Enter to edit');
  }
  setTabStops(root, true);
  loadFonts(fontsIn(state.doc));
  loadFileFonts(state.doc.config, (path) => { const a = state.doc.assets.find((x) => x.path === path); return a ? state.assets.get(a.sha256) : null; });
  mountLibraryPieces(root);
  // A title with its own size keeps it; otherwise it grows to fill its box.
  for (const el of $$('.layer .fit', root)) if (!el.hasAttribute('data-tx-size')) keepFitted(el, { max: 160 });
  fitScaled(root);

  paintHero($('.hero .backdrop', root), scene(state.doc, 'hero').background);
  showBlankStart();
  mountFills(root);
  // Backdrop material on the hero: the scene's own choice, or the one Presence suggests.
  const own = scene(state.doc, 'hero').material;
  const mat = own || (isBlank(state.doc) ? null : presenceMaterial(level()));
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
  // live site would; Play motion replays them. In Director mode the selected scene sits on
  // the playhead, which follows the runtime's own clock.
  state.motionErr = new Map();
  const timelines = new Map();
  for (const id of drawnScenes(state.doc)) {
    const el = $(`[data-scene="${CSS.escape(id)}"]`, root);
    if (!el) continue;
    const cues = playableCues(el, sceneCues(state.doc, id));
    if (!cues.length) continue;
    const onUpdate = (u) => {
      if (u.state === 'complete' || u.state === 'static') setTabStops(el, true);
      if (state.mode === 'director' && state.selected.scene === id) showPlayhead(u);
    };
    const onError = (e) => state.motionErr.set(id, e?.message || String(e));
    // The runtime only animates plain text, so the scene's tab stops are off while it looks.
    setTabStops(el, false);
    const tl = mods.timeline(el, cues, { reducedMotion: reduced(), onUpdate, onError });
    setTabStops(el, true);
    if (tl) { timelines.set(id, tl); state.live.push(tl); }
  }
  state.timelines = timelines;
  const playScene = (id) => {
    const el = $(`[data-scene="${id}"]`, root);
    // The scene's entrance plays first, with or without motion on its words.
    const entered = !reduced() && playEntrance(el, mods.library.scenes, mods.library.easingCss);
    const tl = timelines.get(id);
    if (!tl) return entered;
    setTabStops(el, false);
    state.motionErr.delete(id);
    tl.seek(0);
    const ok = tl.play() !== false;
    if (!ok) setTabStops(el, true);
    return ok;
  };
  state.playSceneNow = playScene;
  if (!reduced()) {
    // Each scene plays as it comes into view, and again whenever it comes back, scrolling up or
    // down. In Director the page redraws on every edit, so a scene only replays when it comes back
    // into view, not each time something on it changes.
    const stop = watchScenes(root, playScene, () => state.mode === 'simple' || !!state.preview);
    state.live.push({ destroy: stop });
  }

  const tick = setInterval(() => {
    for (const el of $$('[data-countdown]', root)) el.textContent = countdownText(el.dataset.countdown);
    for (const el of $$('[data-clock]', root)) el.textContent = clockText();
  }, 1000);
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
  $('#motion-note').textContent = reduced() ? stillReason() : 'Visitors who turn motion off get the still version';
  $('#motion-note').dataset.tone = media.matches ? 'warn' : '';
  $('#motion-off').hidden = !media.matches;
  $('#using').textContent = `Motion: ${mods.using.motion} · Shaders: ${mods.using.shaders} · Checks: ${mods.using.document}`;

  renderTabs();
  renderLook();
  renderLookThemes();
  requestAnimationFrame(placeStatus);
  // Again once the drawers have finished sliding, so the message stays centred on the stage.
  clearTimeout(state.statusPlaceTimer);
  state.statusPlaceTimer = setTimeout(placeStatus, 360);
  if (state.mode === 'director' && !state.preview) renderDirector();
  renderHistory();
}

// ---------- the Look panel: colours with a live contrast check ----------
// The theme picker shows the theme whose four colours match, or "Your own colours".
// Picking a theme sets its colours, its fonts when it has them, and its whole look (layout, type,
// shape); a theme without a look clears the last one, so nothing from it lingers.
function applyTheme(d, th) {
  const theme = { ...(d.config.theme || {}), brand: th.brand, text: th.text, background: th.background, accent: th.accent };
  if (th.font) theme.font = th.font;
  if (th.headingFont) theme.headingFont = th.headingFont;
  d.config.theme = theme;
  if (th.look) d.config.look = structuredClone(th.look); else delete d.config.look;
}
function matchingTheme(t) {
  return Object.entries(THEMES).find(([, th]) => ['brand', 'text', 'background', 'accent'].every((k) => (t[k] || '').toLowerCase() === th[k]))?.[0] || '';
}
function renderLook() {
  const t = state.doc.config.theme || {};
  const pick = $('#look-theme');
  if (pick && !pick.options.length) {
    for (const [v, l] of [['', 'Your own colours'], ...Object.entries(THEMES).map(([id, th]) => [id, th.label])]) {
      const o = document.createElement('option'); o.value = v; o.textContent = l; pick.append(o);
    }
  }
  if (pick) pick.value = matchingTheme(t);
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
  renderLookDesign();
}

// ---------- the colour design panel: palettes, each pairing's readability, and colour ideas ----------
// A palette's roles map onto the site theme: background and text as they are, the palette's
// accent (also its link ink) as the brand, and its highlight as the theme's accent.
const PALETTE_ROLE = { background: 'background', text: 'text', accent: 'brand', highlight: 'accent' };
function applyPalette(d, p) {
  const theme = { ...(d.config.theme || {}) };
  for (const [role, key] of Object.entries(PALETTE_ROLE)) theme[key] = p.roles[role];
  d.config.theme = theme;
}
function pairRow(label, fg, bg, need) {
  const row = document.createElement('li');
  row.className = 'pair';
  let r = 0;
  try { r = contrast(fg, bg); } catch { /* a colour still being typed */ }
  const sample = document.createElement('span');
  sample.className = 'pair-sample';
  sample.setAttribute('aria-hidden', 'true');
  sample.textContent = 'Aa';
  if (/^#[0-9a-f]{6}$/i.test(fg || '')) sample.style.setProperty('color', fg);
  if (/^#[0-9a-f]{6}$/i.test(bg || '')) sample.style.setProperty('background', bg);
  const name = document.createElement('span');
  name.className = 'pair-name';
  name.textContent = label;
  const verdict = document.createElement('span');
  verdict.className = 'pair-verdict';
  const ok = r >= need;
  verdict.dataset.tone = ok ? 'ok' : 'warn';
  verdict.textContent = `${r.toFixed(1)}:1 ${ok ? (r >= 7 ? 'excellent' : 'good') : 'too faint'}`;
  row.append(sample, name, verdict);
  return row;
}
// The hero's base colour, as render.js shades it: the brand darkened until white reads at 7:1.
function heroBase(brand) {
  try {
    let pct = 85;
    while (pct > 10 && contrast(mix(brand, pct, '#0b0d10'), '#ffffff') < 7) pct -= 5;
    return mix(brand, pct, '#0b0d10');
  } catch { return '#0b0d10'; }
}
function renderLookDesign() {
  const host = $('#look-design');
  if (!host) return;
  const open = host.querySelector('details[open]')?.dataset.part;
  host.replaceChildren();
  const t = state.doc.config.theme || {};

  // How each pairing reads, so a change shows its effect straight away.
  const pairs = document.createElement('ul');
  pairs.className = 'pairs';
  pairs.setAttribute('aria-label', 'How each colour pairing reads');
  let onBrand = '#ffffff';
  try { onBrand = onColour(t.brand); } catch { /* still typing */ }
  pairs.append(
    pairRow('Words on the background', t.text, t.background, 4.5),
    pairRow('Links on the background', t.brand, t.background, 4.5),
    pairRow('Button words on the brand', onBrand, t.brand, 4.5),
    pairRow('Accent words on the hero', t.accent || t.brand, heroBase(t.brand), 4.5));
  host.append(pairs);
  host.append(typeAndPhoto());

  const part = (key, title) => {
    const d = document.createElement('details');
    d.className = 'look-part';
    d.dataset.part = key;
    if (open === key) d.open = true;
    const s = document.createElement('summary');
    s.textContent = title;
    d.append(s);
    host.append(d);
    return d;
  };

  if (PALETTES.length) {
    const pal = part('palettes', `Palettes (${PALETTES.length})`);
    for (const g of [...new Set(PALETTES.map((p) => p.group))]) {
      pal.append(paletteSection(g, PALETTES.filter((p) => p.group === g).map((p) => {
        const prev = box('sw-palette');
        for (const role of ['background', 'surface', 'text', 'accent', 'highlight']) { const chip = box('sw-chip'); chip.style.setProperty('background', p.roles[role]); prev.append(chip); }
        const on = Object.entries(PALETTE_ROLE).every(([role, key]) => (t[key] || '').toLowerCase() === p.roles[role].toLowerCase());
        return swatch(p.name, prev, () => { commit((d) => applyPalette(d, p), `Palette: ${p.name}. Check how each pairing reads above.`); $(`#look-design [title="${CSS.escape(p.name)}"]`)?.focus(); }, { 'aria-pressed': String(on) });
      }), 'palettes'));
    }
  }

  if (PALETTE_TOOLS.harmony && /^#[0-9a-f]{6}$/i.test(t.brand || '')) {
    const ideas = part('ideas', 'Colour ideas from your brand');
    const kinds = [['complementary', 'Opposite'], ['analogous', 'Neighbours'], ['triadic', 'Three-way'], ['split', 'Split']];
    for (const [kind, label] of kinds) {
      let list = [];
      try { list = PALETTE_TOOLS.harmony(t.brand, kind).slice(1); } catch { list = []; }
      if (!list.length) continue;
      ideas.append(paletteSection(label, list.map((hex) => {
        const chip = box('sw-idea');
        chip.style.setProperty('background', hex);
        return swatch(`Use ${hex} as the accent`, chip, () => { commit((d) => { d.config.theme = { ...(d.config.theme || {}), accent: hex }; }, `Accent: ${hex}`); $('#look-design details[data-part="ideas"]')?.setAttribute('open', ''); }, { 'aria-pressed': String((t.accent || '').toLowerCase() === hex) });
      }), 'ideas'));
    }
    ideas.append(hintText('Each idea turns your brand colour around the colour wheel. Picking one sets the accent; Undo goes back.'));
  }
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
  const sceneId = sceneOf(el);
  // One thing is selected at a time: editing words lets go of a selected layer, so its handles
  // and its properties don't stay up beside the words being edited.
  if (state.selected.layer || state.selected.scene !== sceneId) {
    state.selected = { scene: sceneId, layer: null };
    refreshSelection();
  }
  const target = el.dataset.motionId || null;
  const styleBefore = target ? (scene(state.doc, sceneId).textStyles?.[target] || null) : null;
  editing = { el, path, before: getPath(state.doc.config, path) ?? el.textContent, sceneId, target, styleBefore, style: { ...(styleBefore || {}) } };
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
  const { el, path, before, sceneId, target, styleBefore, style } = editing;
  editing = null;
  el.contentEditable = 'false';
  el.removeAttribute('contenteditable');
  el.classList.remove('editing');
  hideBar();
  const value = el.innerText ?? el.textContent;
  let nextStyle = null;
  try { nextStyle = cleanTypography(style); } catch { nextStyle = styleBefore; }
  const styleChanged = JSON.stringify(nextStyle) !== JSON.stringify(styleBefore);
  if (!keep || (value === before && !styleChanged)) { el.textContent = before; applyTypography(el, styleBefore); return; }
  try {
    const next = value === before ? null : setField(state.doc.config, path, value);
    // Words and style land as one undo step.
    commit((d) => {
      if (next) d.config = next;
      if (styleChanged && target) {
        const sc = scene(d, sceneId);
        sc.textStyles = { ...(sc.textStyles || {}) };
        if (nextStyle) sc.textStyles[target] = nextStyle; else delete sc.textStyles[target];
        if (!Object.keys(sc.textStyles).length) delete sc.textStyles;
      }
    }, next ? 'Saved in this browser' : 'Text style changed');
  } catch (e) {
    el.textContent = before;
    applyTypography(el, styleBefore);
    say(e.message, 'warn');
  }
}

function sceneOf(el) { return el.closest('[data-scene]')?.dataset.scene || 'hero'; }

function showBar(el, path) {
  const bar = $('#context-bar');
  $('#cb-label').textContent = labelFor(path);
  $('#wp-label').textContent = labelFor(path);
  // The same trail as an object's: the scene, then these words; the scene goes back to it.
  const sc = sceneOf(el);
  $('#wp-scene').textContent = sceneLabel(state.doc, sc);
  $('#wp-scene').title = `Edit the ${sceneLabel(state.doc, sc)} scene instead`;
  $('#wp-scene').setAttribute('aria-label', $('#wp-scene').title);
  $('#wp-here').textContent = labelFor(path);
  bar.hidden = false;
  $('#word-panel').hidden = false;
  renderTabs();
  bar.dataset.path = path;
  bar.dataset.scene = sceneOf(el);
  syncStyleControls();
  syncAnimateControls();
  place(bar, el);
}

// The animation picker opens on what these words already do: their own cue, or the one the
// Presence dial gives them, and whether it plays whole, word by word or letter by letter.
function fieldCue() {
  const bar = $('#context-bar');
  const target = motionId(bar.dataset.path);
  if (!target) return { target: null, own: null, auto: null };
  const sceneId = bar.dataset.scene;
  const own = (scene(state.doc, sceneId).cues || []).find((c) => c.target === target) || null;
  const auto = own ? null : sceneCues(state.doc, sceneId).find((c) => c.target === target) || null;
  return { target, own, auto };
}
function syncAnimateControls() {
  const sel = $('#cb-animate');
  sel.querySelector('option[data-auto]')?.remove();
  const { target, own, auto } = fieldCue();
  sel.disabled = !target;
  const cue = own || auto;
  // A text animation brings its own split (whole, by word or by letter).
  $('#cb-split').disabled = !target || Boolean(textAnim(cue?.preset));
  if (auto) {
    const o = document.createElement('option');
    o.value = '__auto';
    o.dataset.auto = '';
    o.textContent = `${presetLabel(auto.preset)} (from Flair)`;
    sel.options[0].after(o);
  }
  if (own && ![...sel.options].some((o) => o.value === own.preset)) {
    const o = document.createElement('option');
    o.value = own.preset; o.dataset.auto = ''; o.textContent = presetLabel(own.preset);
    sel.options[0].after(o);
  }
  sel.value = own ? own.preset : auto ? '__auto' : '';
  $('#cb-split').value = cue?.split === 'words' || cue?.split === 'graphemes' ? cue.split : 'none';
}

// ---------- text style controls (context bar while editing a field) ----------
const FONT_LABELS = { sans: 'System sans', serif: 'Serif' };
const fontLabel = (k) => FONT_LABELS[k] || FONTS[k]?.family || k;
function fillFontSelect(sel, emptyLabel) {
  sel.replaceChildren();
  for (const [v, l] of [['', emptyLabel], ...TEXT_FONTS.map((k) => [k, fontLabel(k)])]) {
    const o = document.createElement('option'); o.value = v; o.textContent = l; sel.append(o);
  }
}
function syncStyleControls() {
  const on = Boolean(editing?.target);
  const st = editing?.style || {};
  $('#cb-style').hidden = !on;
  $('#wp-style').hidden = !on;
  $('#cb-style-off').hidden = on;
  if (!on) return;
  $('#cb-font').value = st.font || '';
  $('#cb-size').value = st.size ?? '';
  for (const b of $$('[data-align]', $('#cb-style'))) b.setAttribute('aria-pressed', String((st.align || '') === b.dataset.align));
  $('#cb-bold').setAttribute('aria-pressed', String((st.weight || 0) >= 700));
  $('#cb-italic').setAttribute('aria-pressed', String(Boolean(st.italic)));
  $('#cb-underline').setAttribute('aria-pressed', String(Boolean(st.underline)));
  const sel3 = $('#cb-3d');
  sel3.replaceChildren();
  for (const [v, l] of text3dPresets()) { const o = document.createElement('option'); o.value = v; o.textContent = l; sel3.append(o); }
  const now = scene(state.doc, editing.sceneId).text3d?.[editing.target];
  sel3.value = presetOf(now);
  if (sel3.value !== presetOf(now)) sel3.value = '';
}
// 3D text on words is kept per scene, by the words' motion name, and saved with them.
function text3dField(v) {
  if (!editing?.target) return;
  const { sceneId, target } = editing;
  const label = labelFor(editing.path);
  const next = cleanText3d(presetText3d(v));
  endEdit(true);
  commit((d) => {
    const s = scene(d, sceneId);
    const m = { ...(s.text3d || {}) };
    if (next) m[target] = next; else delete m[target];
    if (Object.keys(m).length) s.text3d = m; else delete s.text3d;
  }, next ? `${label}: ${text3dPresets().find(([k]) => k === v)?.[1]}` : `${label}: flat again`);
}
function styleField(change) {
  if (!editing?.target) return;
  const next = { ...editing.style, ...change };
  for (const k of Object.keys(change)) if (change[k] === undefined) delete next[k];
  try { checkTypography(cleanTypography(next) || undefined); } catch (e) { return say(e.message, 'warn'); }
  editing.style = next;
  const clean = cleanTypography(next);
  applyTypography(editing.el, clean);
  if (clean?.font) loadFonts([clean.font]);
  syncStyleControls();
  place($('#context-bar'), editing.el);
}

function hideBar() {
  $('#context-bar').hidden = true;
  $('#word-panel').hidden = true;
  renderTabs();
}
// The bar never sits on the words it edits: above them, else below, else beside them, else
// wherever it covers the least of them, inside the window.
function place(bar, el) {
  const r = el.getBoundingClientRect();
  const bw = bar.offsetWidth || 320, bh = bar.offsetHeight || 120;
  // Inside the stage, so the bar never covers the drawers, the top bar or the timeline.
  const st = $('#stage').getBoundingClientRect();
  const L = Math.max(0, st.left), T = Math.max(0, st.top), W = Math.min(innerWidth, st.right), H = Math.min(innerHeight, st.bottom), gap = 8;
  const clampX = (x) => Math.max(L + gap, Math.min(W - bw - gap, x));
  const clampY = (y) => Math.max(T + gap, Math.min(H - bh - gap, y));
  const spots = [
    [clampX(r.left), r.top - bh - gap],
    [clampX(r.left), r.bottom + gap],
    [r.right + gap, clampY(r.top)],
    [r.left - bw - gap, clampY(r.top)],
    [clampX(r.left), T + gap],
    [clampX(r.left), H - bh - gap],
  ];
  const cover = ([x, y]) => Math.max(0, Math.min(x + bw, r.right) - Math.max(x, r.left)) * Math.max(0, Math.min(y + bh, r.bottom) - Math.max(y, r.top));
  const fits = ([x, y]) => x >= L + gap - 0.5 && y >= T + gap - 0.5 && x + bw <= W - gap + 0.5 && y + bh <= H - gap + 0.5;
  const ok = spots.filter(fits);
  const best = ok.find((s) => cover(s) === 0) || [...(ok.length ? ok : spots)].sort((a, b) => cover(a) - cover(b))[0];
  bar.style.left = `${Math.round(clampX(best[0]))}px`;
  bar.style.top = `${Math.round(clampY(best[1]))}px`;
  bar.dataset.covers = String(cover([clampX(best[0]), clampY(best[1])]) > 0);
}
function labelFor(path) {
  const names = { name: 'Business name', tagline: 'Tagline', cta: 'Button', 'hero.heading': 'Main heading', 'hero.eyebrow': 'Small heading', servicesIntro: 'Services intro', contactIntro: 'Contact intro', servicesHeading: 'Services heading', contactHeading: 'Contact heading', 'about.heading': 'About heading', 'contact.email': 'Email', 'contact.phone': 'Phone', 'location.town': 'Town' };
  if (names[path]) return names[path];
  const m = /^services\.(\d+)\.(\w+)$/.exec(path);
  if (m) return `Service ${Number(m[1]) + 1}: ${m[2]}`;
  if (/^about\.body/.test(path)) return 'About paragraph';
  return path;
}

function animateField(preset, split = 'none') {
  const bar = $('#context-bar');
  const path = bar.dataset.path, sceneId = bar.dataset.scene;
  const target = motionId(path);
  endEdit(true);
  if (!target) return say(`${labelFor(path)} can't be animated (buttons and links stay still)`, 'warn');
  commit((d) => {
    const s = scene(d, sceneId);
    s.cues = s.cues.filter((c) => c.target !== target);
    if (preset) {
      const ends = sceneCues(d, sceneId).filter((c) => c.target !== target).map((c) => c.startMs + 200);
      const cue = { target, preset, startMs: Math.min(3000, Math.max(0, ...ends)), durationMs: 800, easing: 'cinematic' };
      const t = textAnim(preset);
      if (t) Object.assign(cue, textCue(t));
      else if (split === 'words') Object.assign(cue, { split: 'words', staggerMs: 80 });
      else if (split === 'graphemes') Object.assign(cue, { split: 'graphemes', staggerMs: 35 });
      s.cues.push(cue);
    }
  }, preset ? `${presetLabel(preset)}${splitLabel(split)} added to ${labelFor(path)}` : `Animation removed from ${labelFor(path)}`);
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
// Selecting something changes no words, colours or saved versions: only the Director panels
// (scenes, handles, properties, timeline) need drawing again.
function refreshSelection() {
  if (state.mode === 'director' && !state.preview) renderDirector();
}
function renderDirector() {
  // Picking something (a layer, a scene, an empty part of the page) shows it under Edit.
  const selKey = `${state.selected.scene}|${state.selected.layer || ''}|${state.selected.part || ''}`;
  if (selKey !== state.selKey) { state.selKey = selKey; state.rightTab = 'edit'; }
  renderTabs();
  renderSceneList();
  for (const el of $$('#site .layer')) el.classList.toggle('selected', el.dataset.layer === state.selected.layer);
  drawHandles();
  const layer = selectedLayer();
  const part = !layer && state.selected.part ? partEl() : null;
  if (state.selected.part && !part) state.selected.part = null;
  $('#inspector').hidden = !layer && !part;
  $('#scene-tools').hidden = Boolean(layer || part);
  if (part) renderPartPanel(part); else renderInspector();
  // The scene's style panel and the library only change with their scene, tab or the page itself.
  if (!layer && !part && state.sceneToolsKey !== `${state.selected.scene}|${state.sceneTool}|${state.renderRev}`) renderSceneTools();
  if (state.leftTab === 'add' && state.addKey !== `${state.selected.scene}|${state.tool}|${state.renderRev}`) renderAddPanel();
  renderTimeline();
}
// The two drawers' tabs: Scenes or Add on the left, Edit or Site on the right.
function renderTabs() {
  const director = state.mode === 'director' && !state.preview;
  for (const b of $$('[data-left-tab]')) { const on = b.dataset.leftTab === state.leftTab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
  for (const b of $$('[data-right-tab]')) { const on = b.dataset.rightTab === state.rightTab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
  $('#left-scenes').hidden = state.leftTab !== 'scenes';
  $('#add-panel').hidden = state.leftTab !== 'add';
  // Simple mode has no tabs: the right drawer is the site's settings. While words are edited,
  // their settings take the drawer, under Edit.
  const words = Boolean(editing);
  if (words) for (const b of $$('[data-right-tab]')) b.setAttribute('aria-selected', String(b.dataset.rightTab === 'edit'));
  $('#right-edit').hidden = words || !director || state.rightTab !== 'edit';
  $('#right-site').hidden = words || (director && state.rightTab !== 'site');
}
function showTab(side, tab) {
  state[side === 'left' ? 'leftTab' : 'rightTab'] = tab;
  if (side === 'left' && tab === 'add') state.addKey = null;
  if (side === 'right' && tab === 'edit') state.sceneToolsKey = null;
  renderTabs();
  refreshSelection();
}

// ---------- the scenes drawer: each scene opens to show its pieces ----------
// Layers are listed front to back. Drag one up or down (or use its arrows) to change what sits
// in front; the cross removes it (Undo brings it back). The scene's own words are listed too:
// pick one to edit it on the page.
function sceneName(id) { return sceneLabel(state.doc, id); }
function restackNow(sceneId, ids, label) { commit((d) => restackLayers(d, sceneId, ids), label); }
function moveNow(sceneId, id, step) {
  const l = (scene(state.doc, sceneId).layers || []).find((x) => x.id === id);
  commit((d) => moveLayer(d, sceneId, id, step), `${layerLabel(l)} moved ${step > 0 ? 'forward' : 'back'}`);
  $(`#scene-list [data-layer-id="${CSS.escape(id)}"] .layer-btn`)?.focus();
}
function removeNow(sceneId, id) {
  const l = (scene(state.doc, sceneId).layers || []).find((x) => x.id === id);
  if (state.selected.layer === id) state.selected.layer = null;
  commit((d) => removeLayer(d, sceneId, id), `${l ? layerLabel(l) : 'Layer'} removed. Undo brings it back.`);
}
function iconButton(text, label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'part-tool';
  b.textContent = text;
  b.setAttribute('aria-label', label);
  b.title = label;
  b.addEventListener('click', onClick);
  return b;
}

function renderSceneList() {
  const list = $('#scene-list');
  const keepFocus = document.activeElement?.closest?.('#scene-list') ? document.activeElement.dataset.focusKey : null;
  list.replaceChildren();
  // One scene open at a time: selecting something in another scene opens that one instead.
  if (state.selected.scene !== state.openFor) { state.openScene = state.selected.scene; state.openFor = state.selected.scene; }
  state.openGroups ??= new Set();
  const toggleOpen = (id) => { state.openScene = state.openScene === id ? null : id; renderSceneList(); };
  for (const id of sceneOrder(state.doc)) {
    const s = scene(state.doc, id);
    const open = state.openScene === id;
    const hidden = sceneHidden(state.doc, id);
    const name = sceneLabel(state.doc, id);
    const li = document.createElement('li');
    li.className = 'scene-item';
    li.dataset.open = String(open);
    li.dataset.scene = id;
    if (hidden) li.dataset.hidden = '';
    const row = document.createElement('div');
    row.className = 'scene-row';
    const twisty = document.createElement('button');
    twisty.type = 'button';
    twisty.className = 'twisty';
    twisty.setAttribute('aria-expanded', String(open));
    twisty.setAttribute('aria-controls', `parts-${id}`);
    twisty.setAttribute('aria-label', `${open ? 'Close' : 'Open'} ${name}`);
    twisty.dataset.focusKey = `twisty-${id}`;
    twisty.addEventListener('click', () => toggleOpen(id));
    const eye = eyeButton(!hidden, `${hidden ? 'Show' : 'Hide'} the ${name} scene`, () => commit((d) => setSceneHidden(d, id, !hidden), `${name} ${hidden ? 'shown' : 'hidden'} on the page`));
    eye.dataset.focusKey = `eye-${id}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scene-btn';
    btn.textContent = name;
    btn.title = 'Click to select, double-click to open or close';
    btn.dataset.focusKey = `scene-${id}`;
    btn.setAttribute('aria-pressed', String(state.selected.scene === id && !state.selected.layer));
    btn.addEventListener('click', () => {
      state.selected = { scene: id, layer: null };
      state.openScene = id;
      state.openFor = id;
      refreshSelection();
      if (!hidden) $(`#site [data-scene="${CSS.escape(id)}"]`)?.scrollIntoView?.({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
    });
    // A double click opens or closes, like a folder; the first click of it already selected.
    btn.addEventListener('dblclick', (e) => { e.preventDefault(); toggleOpen(id); });
    const own = layersFrontToBack(s);
    const auto = id === 'hero' ? presenceLayers(level(), state.doc) : [];
    const sceneEl = $(`#site [data-scene="${CSS.escape(id)}"]`);
    const words = sceneEl ? $$('[data-edit]', sceneEl).filter((el) => !el.closest('.layer')) : [];
    const count = document.createElement('span');
    count.className = 'part-count';
    count.textContent = String(own.length + auto.length + words.length);
    count.setAttribute('aria-label', `${own.length + auto.length + words.length} pieces`);
    row.append(twisty, eye, btn, count);
    if (id !== 'hero') {
      const rm = iconButton('\u2715', `Remove the ${name} scene`, () => commit((d) => removeScene(d, id), isBuiltIn(id) ? `${name} removed. Add scene brings it back, or Undo.` : `${name} removed. Undo brings it back.`));
      rm.classList.add('part-remove', 'scene-remove');
      rm.dataset.focusKey = `rm-${id}`;
      row.append(rm);
    }
    li.append(row);

    const parts = document.createElement('ul');
    parts.id = `parts-${id}`;
    parts.className = 'parts';
    parts.hidden = !open;
    if (own.length || auto.length) {
      const head = groupLabel('Layers, front to back');
      const mine = own.find((l) => l.id === state.selected.layer);
      const g = iconButton('\u29C9', mine ? `Put ${layerLabel(mine)} in a new group` : 'New layer group', () => {
        commit((d) => { const gid = addGroup(d, id, mine ? [mine.id] : []); state.openGroups.add(gid); }, mine ? `${layerLabel(mine)} is in a new group` : 'New group: drag layers onto it');
      });
      g.classList.add('new-group');
      g.dataset.focusKey = `group-new-${id}`;
      head.append(g);
      ungroupDrop(head, id);
      parts.append(head);
    }
    // Groups first, each with its layers, then the layers in no group; all front to back.
    const groups = groupsIn(state.doc, id);
    for (const gr of groups) {
      const members = own.filter((l) => l.group === gr.id);
      parts.append(groupItem(id, gr, members.length));
      if (state.openGroups.has(gr.id)) members.forEach((l) => parts.append(layerItem(id, l, own.indexOf(l), own, true)));
    }
    own.forEach((l, i) => { if (!groups.some((g) => g.id === l.group)) parts.append(layerItem(id, l, i, own)); });
    for (const l of auto) {
      const item = document.createElement('li');
      item.className = 'part auto';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'layer-btn auto';
      b.textContent = `${layerLabel(l)} (from Flair)`;
      b.disabled = true;
      item.append(b);
      parts.append(item);
    }
    if (words.length) parts.append(groupLabel('Words and pictures'));
    for (const el of words) {
      const item = document.createElement('li');
      item.className = 'part';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'field-btn';
      b.dataset.focusKey = `field-${el.dataset.edit}`;
      b.textContent = el.dataset.editType === 'image' ? 'Photo' : labelFor(el.dataset.edit);
      b.title = el.dataset.editType === 'image' ? 'Choose the photo' : 'Edit these words on the page';
      b.addEventListener('click', () => {
        el.scrollIntoView?.({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
        beginEdit(el);
      });
      item.append(b);
      parts.append(item);
    }
    if (!parts.children.length) parts.append(groupLabel(hidden ? 'Hidden on the page' : 'Nothing here yet: add things from the Add tab'));
    li.append(parts);
    list.append(li);
  }
  // Add a blank scene, or bring back a built-in one that was removed.
  const add = document.createElement('li');
  add.className = 'scene-add';
  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'add-scene';
  addBtn.textContent = '+ Add scene';
  addBtn.dataset.focusKey = 'add-scene';
  addBtn.addEventListener('click', () => {
    let made;
    try { commit((d) => { made = addCanvasScene(d); }, 'New scene added: a blank canvas for layers'); } catch (e) { return say(e.message, 'warn'); }
    state.selected = { scene: made, layer: null };
    renderChrome();
    $(`#site [data-scene="${CSS.escape(made)}"]`)?.scrollIntoView?.({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
  });
  const tplBtn = document.createElement('button');
  tplBtn.type = 'button';
  tplBtn.className = 'add-scene';
  tplBtn.textContent = 'Templates';
  tplBtn.dataset.focusKey = 'open-templates';
  tplBtn.addEventListener('click', () => openTemplates(tplBtn));
  add.append(addBtn, tplBtn);
  const gone = removedScenes(state.doc);
  if (gone.length) {
    const back = document.createElement('select');
    back.className = 'restore-scene';
    back.setAttribute('aria-label', 'Bring back a removed scene');
    for (const [v, l] of [['', 'Bring back…'], ...gone.map((g) => [g, sceneLabel(state.doc, g)])]) { const o = document.createElement('option'); o.value = v; o.textContent = l; back.append(o); }
    back.addEventListener('change', () => { const g = back.value; if (g) commit((d) => restoreScene(d, g), `${sceneLabel(state.doc, g)} is back`); });
    add.append(back);
  }
  list.append(add);
  if (keepFocus) $(`#scene-list [data-focus-key="${CSS.escape(keepFocus)}"]`)?.focus();
}

// An eye that shows or hides, like a paint program's layers.
function eyeButton(shown, label, onClick) {
  const b = iconButton(shown ? '\u25C9' : '\u25CB', label, onClick);
  b.classList.add('eye');
  b.setAttribute('aria-pressed', String(shown));
  return b;
}

function groupItem(sceneId, gr, n) {
  const item = document.createElement('li');
  item.className = 'part group-row';
  item.dataset.groupId = gr.id;
  if (gr.hidden) item.dataset.hidden = '';
  const open = state.openGroups.has(gr.id);
  const tw = document.createElement('button');
  tw.type = 'button';
  tw.className = 'twisty';
  tw.setAttribute('aria-label', `${open ? 'Close' : 'Open'} ${gr.name}`);
  tw.addEventListener('click', () => { if (open) state.openGroups.delete(gr.id); else state.openGroups.add(gr.id); renderSceneList(); });
  tw.setAttribute('aria-expanded', String(open));
  tw.dataset.focusKey = `gtw-${gr.id}`;
  const eye = eyeButton(!gr.hidden, `${gr.hidden ? 'Show' : 'Hide'} ${gr.name}`, () => commit((d) => setGroupHidden(d, gr.id, !gr.hidden), `${gr.name} ${gr.hidden ? 'shown' : 'hidden'}`));
  eye.dataset.focusKey = `geye-${gr.id}`;
  const label = document.createElement('input');
  label.className = 'group-name';
  label.value = gr.name;
  label.maxLength = 40;
  label.setAttribute('aria-label', 'Group name');
  label.addEventListener('change', () => commit((d) => renameGroup(d, gr.id, label.value), 'Group renamed'));
  const count = document.createElement('span');
  count.className = 'part-count';
  count.textContent = String(n);
  count.setAttribute('aria-label', `${n} layers`);
  const un = iconButton('\u2715', `Ungroup ${gr.name} (its layers stay)`, () => commit((d) => ungroup(d, gr.id), `${gr.name} ungrouped; its layers stay`));
  un.classList.add('part-remove');
  item.append(tw, eye, label, count, un);
  // Drop a layer here to put it in this group.
  item.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('text/x-sws-layer')) { e.preventDefault(); item.dataset.drop = 'into'; } });
  item.addEventListener('dragleave', () => { delete item.dataset.drop; });
  item.addEventListener('drop', (e) => {
    const [from, id] = (e.dataTransfer.getData('text/x-sws-layer') || '').split('|');
    delete item.dataset.drop;
    if (from !== sceneId || !id) return;
    e.preventDefault();
    e.stopPropagation();
    state.openGroups.add(gr.id);
    commit((d) => setLayerGroup(d, sceneId, id, gr.id), `Moved into ${gr.name}`);
  });
  return item;
}

// Dropping a layer on the scene's "Layers" heading takes it out of its group.
function ungroupDrop(el, sceneId) {
  el.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('text/x-sws-layer')) { e.preventDefault(); el.dataset.drop = 'into'; } });
  el.addEventListener('dragleave', () => { delete el.dataset.drop; });
  el.addEventListener('drop', (e) => {
    const [from, id] = (e.dataTransfer.getData('text/x-sws-layer') || '').split('|');
    delete el.dataset.drop;
    if (from !== sceneId || !id) return;
    e.preventDefault();
    commit((d) => setLayerGroup(d, sceneId, id, null), 'Out of its group');
  });
}

function groupLabel(text) {
  const li = document.createElement('li');
  li.className = 'part-group';
  li.textContent = text;
  return li;
}

function layerItem(sceneId, l, i, own, inGroup = false) {
  const item = document.createElement('li');
  item.className = `part${inGroup ? ' in-group' : ''}`;
  if (l.hidden) item.dataset.hidden = '';
  item.dataset.layerId = l.id;
  item.draggable = true;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'layer-btn';
  b.dataset.focusKey = `layer-${l.id}`;
  b.textContent = layerLabel(l);
  b.setAttribute('aria-pressed', String(state.selected.layer === l.id));
  b.setAttribute('aria-description', 'Alt and the up or down arrow moves it in front or behind; Delete removes it');
  b.addEventListener('click', () => { state.selected = { scene: sceneId, layer: l.id }; refreshSelection(); });
  b.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveNow(sceneId, l.id, e.key === 'ArrowUp' ? 1 : -1); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeNow(sceneId, l.id); }
  });
  const grip = document.createElement('span');
  grip.className = 'part-grip';
  grip.setAttribute('aria-hidden', 'true');
  const tools = document.createElement('span');
  tools.className = 'part-tools';
  const up = iconButton('\u2191', `Bring ${layerLabel(l)} forward`, () => moveNow(sceneId, l.id, 1));
  const down = iconButton('\u2193', `Send ${layerLabel(l)} back`, () => moveNow(sceneId, l.id, -1));
  up.disabled = i === 0;
  down.disabled = i === own.length - 1;
  const rm = iconButton('\u2715', `Remove ${layerLabel(l)}`, () => removeNow(sceneId, l.id));
  rm.classList.add('part-remove');
  tools.append(up, down, rm);
  const eye = eyeButton(!l.hidden, `${l.hidden ? 'Show' : 'Hide'} ${layerLabel(l)}`, () => commit((d) => setLayerHidden(d, sceneId, l.id, !l.hidden), `${layerLabel(l)} ${l.hidden ? 'shown' : 'hidden'}`));
  eye.dataset.focusKey = `leye-${l.id}`;
  item.append(grip, eye, b, tools);

  // Drag within the scene's list to restack.
  item.addEventListener('dragstart', (e) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/x-sws-layer', `${sceneId}|${l.id}`);
    item.classList.add('dragging');
  });
  item.addEventListener('dragend', () => item.classList.remove('dragging'));
  item.addEventListener('dragover', (e) => {
    if (![...e.dataTransfer.types].includes('text/x-sws-layer')) return;
    e.preventDefault();
    const r = item.getBoundingClientRect();
    item.dataset.drop = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
  });
  item.addEventListener('dragleave', () => { delete item.dataset.drop; });
  item.addEventListener('drop', (e) => {
    const [from, id] = (e.dataTransfer.getData('text/x-sws-layer') || '').split('|');
    const where = item.dataset.drop;
    delete item.dataset.drop;
    if (from !== sceneId || !id || id === l.id) return;
    e.preventDefault();
    e.stopPropagation();
    const ids = own.map((x) => x.id).filter((x) => x !== id);
    ids.splice(ids.indexOf(l.id) + (where === 'after' ? 1 : 0), 0, id);
    const moved = own.find((x) => x.id === id);
    restackNow(sceneId, ids, `${layerLabel(moved)} moved ${ids.indexOf(id) < own.findIndex((x) => x.id === id) ? 'forward' : 'back'}`);
  });
  return item;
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

// ---------- the toolbox: a paint-program style rail of tools, each with its own palette ----------
// The rail stays put; the palette beside it changes with the tool. Picking a swatch adds that
// thing to the scene (or, for a selected symbol or shape, swaps it). Below the palette sit the
// selected layer's own settings.
const TOOLS = [
  ['text', 'T', 'Text', 'Titles and words'],
  ['pieces', '\u25C7', 'Pieces', 'Cards, quotes, links and pictures'],
  ['shapes', '\u2B22', '3D', '3D objects and shapes'],
  ['symbols', '\u2605', 'Symbols', 'Symbols and icons'],
  ['broadcast', '\u25AD', 'TV', 'Broadcast graphics'],
  ['backgrounds', '\u25A6', 'Fills', 'Backgrounds and colours'],
  ['themes', '\u25D0', 'Themes', 'Colour themes'],
  ['motion', '\u279A', 'Motion', 'Motion sequences'],
];
// Objects are added from the Add tab on the left. Fills and motion style one scene, so they are
// in that scene's Edit panel on the right; themes change the whole site, so they are under Site.
const OBJECT_TOOLS = TOOLS.filter(([id]) => ['text', 'pieces', 'shapes', 'symbols', 'broadcast'].includes(id));
const SCENE_TOOLS = TOOLS.filter(([id]) => ['backgrounds', 'motion'].includes(id));
function toolRail(tools = OBJECT_TOOLS, key = 'tool', rerender = renderAddPanel, where = '#add-panel', label = 'Things to add') {
  if (!tools.some(([id]) => id === state[key])) state[key] = tools[0][0];
  const rail = document.createElement('div');
  rail.className = 'toolrail';
  rail.setAttribute('role', 'toolbar');
  rail.setAttribute('aria-orientation', 'horizontal');
  rail.setAttribute('aria-label', label);
  for (const [id, glyph, short, long] of tools) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tool';
    b.dataset.tool = id;
    b.setAttribute('aria-pressed', String(state[key] === id));
    b.setAttribute('aria-label', long);
    b.title = long;
    b.tabIndex = state[key] === id ? 0 : -1;
    const g = document.createElement('span');
    g.className = 'tool-glyph';
    g.setAttribute('aria-hidden', 'true');
    g.textContent = glyph;
    const t = document.createElement('span');
    t.className = 'tool-name';
    t.setAttribute('aria-hidden', 'true');
    t.textContent = short;
    b.append(g, t);
    b.addEventListener('click', () => { state[key] = id; rerender(); $(`${where} [data-tool="${id}"]`)?.focus(); });
    rail.append(b);
  }
  // Up and down move between tools, as in a paint program's tool column.
  rail.addEventListener('keydown', (e) => {
    const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    if (!(e.key in keys) && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const tools = $$('.tool', rail);
    const i = tools.indexOf(document.activeElement);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? tools.length - 1 : (i + keys[e.key] + tools.length) % tools.length;
    for (const t of tools) t.tabIndex = -1;
    tools[j].tabIndex = 0;
    tools[j].focus();
  });
  return rail;
}

function swatch(label, preview, onClick, attrs = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'swatch';
  b.title = label;
  if (preview) { preview.setAttribute('aria-hidden', 'true'); b.append(preview); }
  const name = document.createElement('span');
  name.className = 'swatch-name';
  name.textContent = label;
  b.append(name);
  for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
  b.addEventListener('click', onClick);
  return b;
}
const box = (cls, text = '') => { const el = document.createElement('span'); el.className = cls; el.textContent = text; return el; };
function paletteSection(title, swatches, cls = '') {
  const wrap = document.createElement('section');
  wrap.className = `palette-group ${cls}`.trim();
  const h = document.createElement('h4');
  h.textContent = title;
  const grid = document.createElement('div');
  grid.className = 'swatches-grid';
  grid.append(...swatches);
  wrap.append(h, grid);
  return wrap;
}
// The theme's colours on a palette swatch, so previews look like the client's site.
function themeVars(el, t = state.doc.config.theme || {}) {
  for (const [k, v] of Object.entries({ '--brand': t.brand, '--ink': t.text, '--paper': t.background, '--accent': t.accent || t.brand, '--theme-ink': t.text, '--theme-paper': t.background })) {
    if (/^#[0-9a-f]{6}$/i.test(v || '')) el.style.setProperty(k, v);
  }
  return el;
}

// A new object goes where it covers the least of what is already in the scene (its words and
// its layers), as near its usual place as that allows, so it never lands on top of other words.
function clearSpot(sceneId, base) {
  const sc = $(`#site [data-scene="${CSS.escape(sceneId)}"]`);
  const r = sc?.getBoundingClientRect();
  if (!r || r.width < 10 || r.height < 10) return null;
  const toBp = (b) => ({ x: ((b.left - r.left) / r.width) * 10000, y: ((b.top - r.top) / r.height) * 10000, w: (b.width / r.width) * 10000, h: (b.height / r.height) * 10000 });
  const busy = [...sc.querySelectorAll('[data-edit], .layer, .btn, a.button')]
    .map((el) => el.getBoundingClientRect()).filter((b) => b.width > 2 && b.height > 2).map(toBp)
    .map((b) => ({ x: b.x - 150, y: b.y - 150, w: b.w + 300, h: b.h + 300 })); // a little room around each
  const w = Math.min(base.w, 10000), h = Math.min(base.h, 10000);
  const over = (x, y) => busy.reduce((sum, b) => sum + Math.max(0, Math.min(x + w, b.x + b.w) - Math.max(x, b.x)) * Math.max(0, Math.min(y + h, b.y + b.h) - Math.max(y, b.y)), 0);
  let best = null;
  for (let y = 300; y <= 10000 - h - 800; y += 250) {
    for (let x = 200; x <= 10000 - w - 200; x += 250) {
      const cost = over(x, y);
      const far = Math.hypot(x - base.x, y - base.y);
      if (!best || cost < best.cost - 1 || (Math.abs(cost - best.cost) <= 1 && far < best.far)) best = { x, y, cost, far };
    }
  }
  return best ? { x: Math.round(best.x), y: Math.round(best.y) } : null;
}
function placeClear(layer, spot) { if (spot) layer.base = { ...layer.base, ...spot }; }

function addLayerNow(sceneId, kind, extra, label, cue) {
  let made;
  const spot = LAYER_KINDS[kind] ? clearSpot(sceneId, LAYER_KINDS[kind].base) : null;
  try {
    commit((d) => {
      made = addLayer(d, sceneId, kind, extra);
      placeClear(made, spot);
      if (cue) scene(d, sceneId).cues.push({ target: `layer-${made.id}`, startMs: 400, durationMs: 800, easing: 'cinematic', ...cue });
    }, `${label} added. Drag it on the page to place it.`, { then: () => { state.selected.layer = made.id; } });
  } catch (e) { return say(e.message, 'warn'); }
}

// ---------- browsing a library: search, a group to show (View all first), grouped or A to Z ----------
// Every object tool lists entries { group, name, find, el }. The palette shows them under their
// group, or as one A to Z list; the search box hides what doesn't match without redrawing.
function browse(out, tool, entries, cls = '') {
  const st = (state.browse ??= {})[tool] ??= { group: '', sort: 'grouped', q: '' };
  const groups = [...new Set(entries.map((e) => e.group))];
  if (st.group && !groups.includes(st.group)) st.group = '';
  const bar = document.createElement('div');
  bar.className = 'browse';
  const find = document.createElement('input');
  find.type = 'search';
  find.className = 'browse-find';
  find.placeholder = 'Search';
  find.setAttribute('aria-label', `Search ${TOOLS.find(([id]) => id === tool)[3].toLowerCase()}`);
  find.value = st.q;
  const pick = document.createElement('select');
  pick.className = 'browse-group';
  pick.setAttribute('aria-label', 'Show');
  for (const [v, l] of [['', `View all (${entries.length})`], ...groups.map((g) => [g, `${g} (${entries.filter((e) => e.group === g).length})`])]) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = l;
    o.selected = st.group === v;
    pick.append(o);
  }
  // Fills and motion live in the scene's Edit panel, themes under Site, the rest under Add.
  const inScene = SCENE_TOOLS.some(([id]) => id === tool);
  const redraw = inScene ? renderSceneTools : tool === 'themes' ? renderLookThemes : renderAddPanel;
  const where = inScene ? '#scene-tools' : tool === 'themes' ? '#look-themes' : '#add-panel';
  pick.addEventListener('change', () => { st.group = pick.value; redraw(); $(`${where} .browse-group`)?.focus(); });
  const sort = document.createElement('div');
  sort.className = 'browse-sort';
  sort.setAttribute('role', 'group');
  sort.setAttribute('aria-label', 'Order');
  for (const [v, l] of [['grouped', 'Groups'], ['az', 'A\u2013Z']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = l;
    b.dataset.sort = v;
    b.setAttribute('aria-pressed', String(st.sort === v));
    b.addEventListener('click', () => { st.sort = v; redraw(); $(`${where} .browse-sort [data-sort="${v}"]`)?.focus(); });
    sort.append(b);
  }
  bar.append(find, pick, sort);
  out.append(bar);
  const shown = entries.filter((e) => !st.group || e.group === st.group);
  const body = document.createElement('div');
  body.className = 'browse-body';
  if (st.sort === 'az') {
    const sorted = [...shown].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
    body.append(paletteSection(st.group ? `${st.group}, A to Z` : 'All, A to Z', sorted.map((e) => e.el), cls));
  } else {
    for (const g of groups) {
      const list = shown.filter((e) => e.group === g);
      if (list.length) body.append(paletteSection(g, list.map((e) => e.el), list[0].cls ?? cls));
    }
  }
  for (const e of entries) e.el.dataset.find = `${e.name} ${e.group} ${e.find || ''}`.toLowerCase();
  const none = hintText('Nothing matches. Try another word, or View all.');
  none.classList.add('browse-none');
  none.hidden = true;
  body.append(none);
  out.append(body);
  const filter = () => {
    st.q = find.value;
    const words = st.q.toLowerCase().split(/\s+/).filter(Boolean);
    let any = false;
    for (const sec of $$('.palette-group', body)) {
      let seen = 0;
      for (const sw of $$('.swatch', sec)) { const ok = words.every((w) => sw.dataset.find.includes(w)); sw.hidden = !ok; if (ok) seen++; }
      sec.hidden = !seen;
      if (seen) any = true;
    }
    none.hidden = any;
  };
  find.addEventListener('input', filter);
  if (st.q) filter();
}

// A small drawing of a composition's layers, so a group reads at a glance before it's added.
function miniLayout(layers) {
  const prev = themeVars(box('sw-mini'));
  for (const l of layers) {
    const r = box(`sw-mini-l ${l.content.kind === 'asset' ? 'piece' : 'tv'}`);
    r.style.setProperty('left', `${l.base.x / 100}%`);
    r.style.setProperty('top', `${l.base.y / 100}%`);
    r.style.setProperty('width', `${l.base.w / 100}%`);
    r.style.setProperty('height', `${l.base.h / 100}%`);
    prev.append(r);
  }
  return prev;
}

// A composition goes in as its own named group of layers, in one undo step.
function addComposition(sceneId, category, item) {
  if (!mods.assets?.compose) return say('Ready-made groups aren\'t available here.', 'warn');
  let made = [];
  try {
    commit((d) => {
      const s = scene(d, sceneId);
      made = mods.assets.compose(category, item.id, s.layers);
      const gid = addGroup(d, sceneId, [], item.name.slice(0, 40));
      for (const l of made) { l.group = gid; s.layers.push(l); }
    }, `${item.name} added: ${made.length} layers in one group. Undo takes them all away.`, { then: () => {
      state.selected = { scene: sceneId, layer: made[0]?.id || null };
      state.openScene = sceneId;
    } });
  } catch (e) { return say(e.message, 'warn'); }
}

// ---------- living fills: WebGL shaders behind a whole scene, with their own controls ----------
function mountFills(root) {
  state.fills ??= new Map();
  for (const host of $$('.fill-host', root)) {
    const sceneId = host.closest('[data-scene]')?.dataset.scene;
    const f = sceneId && scene(state.doc, sceneId).fill;
    if (!f || !mods.shaders.getFill?.(f.id)) continue;
    let m = null;
    try { m = mods.shaders.createMaterial(host.querySelector('canvas'), { preset: f.id, params: { ...f.values, motion: false } }); } catch { m = null; }
    if (!m) continue;
    state.live.push(m);
    state.fills.set(sceneId, m);
    if (!reduced()) m.start();
  }
}
const fillDefaults = (fill) => Object.fromEntries(fill.params.map((p) => [p.key, p.default]));

// One control for one param of any library item: range, colour, on/off or a choice. `live` runs
// while a slider moves (no undo step); `done` runs once when the value is set.
// One setting of a library item (a fill, a motion, a 3D shape), drawn with the shared controls.
// live(patch) shows it while dragging; done(patch) keeps it, one undo step.
function paramControl(p, value, live, done) {
  let row;
  if (p.type === 'select') {
    row = ui.choose({ label: p.label, options: p.options, value: value ?? p.default, onChange: (v) => done({ [p.key]: v }) });
  } else if (p.type === 'toggle') {
    row = ui.toggle({ label: p.label, value: value === true, onChange: (on) => done({ [p.key]: on }) });
  } else if (p.type === 'color') {
    row = ui.swatch({ label: p.label, value: /^#[0-9a-f]{6}$/i.test(value || '') ? value : p.default, def: p.default, onCommit: (c) => done({ [p.key]: c }) });
    row.querySelector('input[type="color"]').addEventListener('input', (e) => live({ [p.key]: e.target.value }));
  } else {
    const pct = p.unit === '%';
    row = ui.slider({ label: p.label, value: value ?? p.default, min: p.min, max: p.max, step: p.step || 0.01, def: p.default, hint: p.hint, unit: pct ? '' : (p.unit || ''),
      onLive: (v) => live({ [p.key]: v }), onCommit: (v) => done({ [p.key]: v }) });
  }
  const input = row.querySelector('input[type="range"], input[type="color"], select, [role="switch"]');
  if (input) input.dataset.param = p.key;
  if (p.hint) row.title = p.hint;
  return row;
}

function livingFills(out, sceneId) {
  const list = mods.shaders.listFills?.() || [];
  if (!list.length) return;
  const cur = scene(state.doc, sceneId).fill;
  const curFill = cur && list.find((f) => f.id === cur.id);
  const wrap = document.createElement('section');
  wrap.className = 'living-fills';
  const h = document.createElement('h4');
  h.textContent = 'Living fills';
  wrap.append(h);
  const keepFocus = (sel) => $(`#scene-tools ${sel}`)?.focus();
  if (curFill) {
    const panel = document.createElement('div');
    panel.className = 'fill-settings';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', `${curFill.name} settings`);
    const top = document.createElement('div');
    top.className = 'fill-top';
    const nm = document.createElement('strong');
    nm.textContent = curFill.name;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'quiet small';
    rm.textContent = 'Remove';
    rm.addEventListener('click', () => commit((d) => { delete scene(d, sceneId).fill; }, `${curFill.name} removed from this scene`));
    top.append(nm, rm);
    panel.append(top);
    const values = { ...fillDefaults(curFill), ...(cur.values || {}) };
    if (curFill.variations?.length) {
      const vars = document.createElement('div');
      vars.className = 'fill-vars';
      vars.setAttribute('role', 'group');
      vars.setAttribute('aria-label', 'Variations');
      for (const v of [{ id: 'default', name: 'Default', values: {} }, ...curFill.variations]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = v.name;
        b.dataset.variation = v.id;
        const vals = { ...fillDefaults(curFill), ...v.values };
        b.setAttribute('aria-pressed', String(Object.entries(vals).every(([k, x]) => values[k] === x)));
        b.addEventListener('click', () => { commit((d) => { scene(d, sceneId).fill.values = vals; }, `${curFill.name}: ${v.name}`); keepFocus(`[data-variation="${v.id}"]`); });
        vars.append(b);
      }
      panel.append(vars);
    }
    const live = (patch) => state.fills?.get(sceneId)?.setParams(patch);
    const done = (patch) => {
      const [k] = Object.keys(patch);
      commit((d) => { const f = scene(d, sceneId).fill; f.values = { ...values, ...f.values, ...patch }; }, `${curFill.name}: ${curFill.params.find((p) => p.key === k)?.label || k}`);
      keepFocus(`[data-param="${k}"]`);
    };
    // The few settings people reach for first, then the rest behind More, by group.
    const { main, more } = ui.splitParams(curFill.params);
    for (const p of main) panel.append(paramControl(p, values[p.key], live, done));
    panel.append(paramControl({ key: 'opacity', label: 'Strength', type: 'range', min: 0.1, max: 1, step: 0.05, default: 1 }, cur.opacity ?? 1,
      (patch) => $(`#site [data-scene="${CSS.escape(sceneId)}"] .fill-host`)?.style.setProperty('--fill-opacity', String(patch.opacity)),
      (patch) => { commit((d) => { const f = scene(d, sceneId).fill; if (patch.opacity >= 1) delete f.opacity; else f.opacity = patch.opacity; }, `${curFill.name}: strength`); keepFocus('[data-param="opacity"]'); }));
    for (const { group, params } of more) {
      panel.append(ui.more(`fill-${group || 'more'}`, group ? `${group}` : `More ${curFill.name.toLowerCase()} settings`, ...params.map((p) => paramControl(p, values[p.key], live, done))));
    }
    wrap.append(panel);
  }
  const groups = [...new Set(list.map((f) => f.group))];
  for (const g of groups) {
    wrap.append(paletteSection(g, list.filter((f) => f.group === g).map((f) => {
      const sample = document.createElement('span');
      sample.className = 'sw-bg sw-fill';
      if (typeof f.fallback === 'string') sample.style.background = f.fallback;
      return swatch(f.name, sample, () => {
        if (cur?.id === f.id) return;
        commit((d) => { scene(d, sceneId).fill = { id: f.id, values: fillDefaults(f) }; }, `${f.name} fills this scene. Its settings are above the list.`);
        keepFocus('.fill-settings button');
      }, { 'aria-pressed': String(cur?.id === f.id) });
    }), 'fills'));
  }
  out.append(wrap);
}

function toolPalette(sceneId, tool = state.tool) {
  const sel = selectedLayer();
  const out = document.createElement('div');
  out.className = 'palette';
  out.setAttribute('role', 'region');
  out.setAttribute('aria-label', TOOLS.find(([id]) => id === tool)[3]);

  if (tool === 'text') {
    // Words to add: a title that fits its box, and the word pieces from the library.
    const words = [{ group: 'Titles', name: LAYER_KINDS.title.label, find: 'title heading fitted', el: tvSwatch(sceneId, 'title', LAYER_KINDS.title) }];
    for (const a of (mods.assets?.list('web') || []).filter((x) => x.portable && ['web-quote', 'web-callout'].includes(x.id))) {
      words.push({ group: 'Words', name: a.label, find: (a.tags || []).join(' '), el: swatch(a.label, box('sw-glyph', a.id === 'web-quote' ? '\u275D' : '\u2759'), () => addPiece(sceneId, a)) });
    }
    browse(out, 'text', words);
    out.append(hintText('To change the page\'s own words, click them on the page.'));
  } else if (tool === 'pieces') {
    if (!mods.assets) { out.append(hintText('The library pieces aren\'t available here.')); return out; }
    const entries = [];
    for (const [cat, title] of [['web', 'Building blocks'], ['media', 'Your media']]) {
      for (const a of mods.assets.list(cat)) {
        const glyph = { 'web-callout': '\u2759', 'web-quote': '\u275D', 'web-card': '\u25A4', 'web-link': '\u2197', 'media-image': '\u25A3', 'media-audio': '\u266A', 'media-video': '\u25B6' }[a.id] || '\u25C7';
        const el = a.portable
          ? swatch(a.label, box('sw-glyph', glyph), () => addPiece(sceneId, a))
          : swatch(`${a.label} (later)`, box('sw-glyph', glyph), () => say(`${a.label} can't be kept in a .sing file yet, so it isn't offered. Pictures work now.`, 'warn'), { 'aria-disabled': 'true' });
        entries.push({ group: title, name: a.label, find: (a.tags || []).join(' '), el });
      }
    }
    // Ready-made groups of pieces from the asset catalogue, by what they're for.
    for (const item of mods.assets.list('pieces') || []) {
      entries.push({ group: item.group, name: item.name, find: (item.tags || []).join(' '), cls: 'comps', el: swatch(item.name, miniLayout(item.layers), () => addComposition(sceneId, 'pieces', item)) });
    }
    browse(out, 'pieces', entries);
  } else if (tool === 'shapes') {
    const isShape = sel?.content?.kind === 'shape';
    if (isShape) out.append(hintText('Pick a shape to swap the selected one.'));
    const entries = [];
    const grouped = new Set();
    const shapeEntry = (id, group) => {
      const label = SHAPES[id];
      grouped.add(id);
      const prev = themeVars(box('sw-shape'));
      const stage = document.createElement('span');
      stage.className = 'shape-stage';
      stage.append(buildShape(id));
      prev.append(stage);
      entries.push({ group, name: label, find: id.replace(/-/g, ' '), cls: 'shapes', el: swatch(label, prev, () => {
        if (isShape) return commit((d) => { scene(d, sceneId).layers.find((l) => l.id === sel.id).content.shape = id; }, `Now a ${label.toLowerCase()}`);
        addLayerNow(sceneId, 'shape', { shape: id }, label, { preset: 'zoom' in mods.library.presets ? 'zoom' : 'lift' });
      }, { 'aria-pressed': String(isShape && sel.content.shape === id) }) });
    };
    for (const [group, ids] of SHAPE_GROUPS) for (const id of ids) if (SHAPES[id] && !grouped.has(id)) shapeEntry(id, group);
    for (const id of Object.keys(SHAPES)) if (!grouped.has(id)) shapeEntry(id, 'More shapes');
    if (mods.assets) {
      for (const a of mods.assets.list('objects').filter((x) => x.portable)) {
        entries.push({ group: 'Turning objects', name: a.label, find: (a.tags || []).join(' '), el: swatch(a.label, box('sw-glyph', { 'object-cube': '\u25A3', 'object-orb': '\u25CF', 'object-torus': '\u25CE', 'object-prism': '\u25C6' }[a.id] || '\u2B22'), () => addPiece(sceneId, a)) });
      }
    }
    browse(out, 'shapes', entries, 'shapes');
  } else if (tool === 'symbols') {
    const isIcon = sel?.content?.kind === 'icon';
    const iconPreview = (glyph) => {
      if (glyph === 'au-aboriginal') {
        const image = document.createElement('img');
        image.src = './aboriginal-flag.svg';
        image.alt = '';
        image.className = 'sw-icon local-flag';
        return image;
      }
      const preview = themeVars(box('sw-icon', glyph));
      if (/^\p{Regional_Indicator}/u.test(glyph)) preview.classList.add('country-flag');
      return preview;
    };
    if (isIcon) out.append(hintText('Pick a symbol to swap the selected one.'));
    const entries = [];
    for (const [title, list] of ICON_GROUPS) {
      for (const [glyph, label] of list) {
        entries.push({ group: title, name: label, el: swatch(label, iconPreview(glyph), () => {
          if (isIcon) return commit((d) => { scene(d, sceneId).layers.find((l) => l.id === sel.id).content.glyph = glyph; }, `Symbol: ${label}`);
          addLayerNow(sceneId, 'icon', { glyph, label: '' }, `${label} symbol`, { preset: 'zoom' in mods.library.presets ? 'zoom' : 'lift' });
        }, { 'aria-pressed': String(isIcon && sel.content.glyph === glyph) }) });
      }
    }
    browse(out, 'symbols', entries, 'icons');
  } else if (tool === 'broadcast') {
    // The fitted title is under Text, with the other words.
    const entries = Object.entries(LAYER_KINDS).filter(([kind, def]) => !def.group && kind !== 'title')
      .map(([kind, def]) => ({ group: 'Single graphics', name: def.label, find: kind, el: tvSwatch(sceneId, kind, def) }));
    // Ready-made broadcast packages: several graphics laid out together, added as one group.
    for (const item of mods.assets?.list('tv') || []) {
      entries.push({ group: item.group, name: item.name, find: (item.tags || []).join(' '), cls: 'comps', el: swatch(item.name, miniLayout(item.layers), () => addComposition(sceneId, 'tv', item)) });
    }
    browse(out, 'broadcast', entries);
  } else if (tool === 'backgrounds') {
    livingFills(out, sceneId);
    if (sceneId === 'hero') {
      out.append(hintText('Layer a fill over the photo or shader. Reduce opacity to see more of the base.'), backdropPanel());
    } else {
      const now = scene(state.doc, sceneId).background?.preset || '';
      const set = (preset, label) => commit((d) => { const s = scene(d, sceneId); if (preset) s.background = { preset }; else delete s.background; }, preset ? `Background: ${label}` : 'Background back to the theme\'s');
      const groups = {};
      for (const [id, b] of Object.entries(BACKGROUNDS)) (groups[b.group] ??= []).push([id, b]);
      out.append(paletteSection('Theme default', [swatch('Default', themeVars(box('sw-bg')), () => set('', ''), { 'aria-pressed': String(!now) })]));
      for (const [title, list] of Object.entries(groups)) {
        out.append(paletteSection(title, list.map(([id, b]) => {
          const prev = themeVars(box('sw-bg scene'));
          prev.dataset.bg = id;
          if (b.dark) prev.dataset.bgDark = '';
          prev.append(box('sw-bg-text', 'Aa'));
          return swatch(b.label, prev, () => set(id, b.label), { 'aria-pressed': String(now === id) });
        })));
      }
    }
  } else if (tool === 'themes') {
    const t = state.doc.config.theme || {};
    out.append(paletteSection('Colour themes', Object.entries(THEMES).map(([id, th]) => {
      const prev = box('sw-theme');
      for (const k of ['background', 'text', 'brand', 'accent']) { const chip = box('sw-chip'); chip.style.setProperty('background', th[k]); prev.append(chip); }
      const on = ['brand', 'text', 'background', 'accent'].every((k) => (t[k] || '').toLowerCase() === th[k]);
      return swatch(th.label, prev, () => commit((d) => applyTheme(d, th), `Theme: ${th.label}. Every theme passes the readability checks.`), { 'aria-pressed': String(on) });
    }), 'themes'));
    out.append(hintText('Fine-tune each colour above. Every theme here is easy to read.'));
  } else if (tool === 'motion') {
    const all = [
      ...Object.entries(mods.library.sequences).map(([id, label]) => [id, label, 'motion']),
      ...Object.entries(STUDIO_SEQUENCES).map(([id, label]) => [id, label, 'studio']),
    ];
    out.append(paletteSection('Motion sequences', all.map(([id, label, from]) => swatch(label, box('sw-motion', '\u279A'), () => applySequence(sceneId, id, label, from)))));
    // How the whole scene comes into view, each time a visitor scrolls to it.
    const cur = scene(state.doc, sceneId).entrance?.preset || '';
    const setEntrance = (id, label) => {
      commit((d) => { const sc = scene(d, sceneId); if (id) sc.entrance = { preset: id }; else delete sc.entrance; }, id ? `${label} set as this scene's entrance` : 'Scene entrance removed');
      if (id) state.playSceneNow?.(sceneId);
    };
    if ((mods.library.scenes || []).length) {
      out.append(paletteSection('Scene entrance', [
        swatch('None', box('sw-motion', '\u2013'), () => setEntrance('', ''), { 'aria-pressed': String(!cur) }),
        ...mods.library.scenes.map((m) => swatch(m.name, box('sw-motion', '\u2197'), () => setEntrance(m.id, m.name), { 'aria-pressed': String(cur === m.id) })),
      ]));
    }
    out.append(hintText('A sequence sets the motion for this scene\'s words and its first 3D object. Press Play scene to watch it. A selected object\'s own animation is in its own settings.'));
  }
  return out;
}

function tvSwatch(sceneId, kind, def) {
  const prev = themeVars(box(`sw-tv sw-tv-${kind}`));
  prev.append(box('sw-tv-a', { title: 'Aa', lowerThird: 'NAME', ticker: 'NEWS \u00B7 NEWS', bug: 'LIVE', countdown: '3d 04:12', scoreboard: '2 \u2013 1', breaking: 'BREAKING', clock: '9:41', social: '@you' }[kind] || def.label));
  return swatch(def.label, prev, () => addLayerNow(sceneId, kind, {}, def.label, kind === 'ticker' ? null : { preset: kind === 'lowerThird' || kind === 'breaking' ? 'reveal' : 'lift' }));
}
function hintText(text) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = text; return p; }

function addPiece(sceneId, a) {
  if (a.id === 'media-image') { state.pendingPicture = sceneId; $('#asset-photo-input').click(); return; }
  let made;
  const spot = clearSpot(sceneId, assetBase(a.id));
  commit((d) => {
    made = addAssetLayer(d, sceneId, a.id);
    placeClear(made, spot);
    if (a.id.startsWith('object-')) scene(d, sceneId).cues.push({ target: `layer-${made.id}`, preset: 'zoom' in mods.library.presets ? 'zoom' : 'lift', startMs: 300, durationMs: 900, easing: 'cinematic' });
  }, `${a.label} added. Click it to change its words or move it.`, { then: () => { state.selected.layer = made.id; } });
}

function applySequence(sceneId, name, label, from) {
  const s = scene(state.doc, sceneId);
  const obj = (s.layers || []).find((l) => (l.content?.kind === 'asset' && l.content.assetId.startsWith('object-')) || l.content?.kind === 'shape');
  const targets = { ...(SEQUENCE_SLOTS[sceneId] || {}), ...(obj ? { object: `layer-${obj.id}` } : {}) };
  let cues;
  try {
    const raw = from === 'studio' ? studioSequenceCues(name, targets) : mods.library.sequenceCues(name, targets);
    cues = mods.library.validateCues(raw).map((c) => ({ ...c }));
  } catch (e) { return say(`That sequence doesn't fit this scene: ${e.message}`, 'warn'); }
  if (!cues.length) return say('That sequence has nothing to move in this scene yet.', 'warn');
  const keep = s.cues.filter((c) => !cues.some((n) => n.target === c.target));
  commit((d) => { scene(d, sceneId).cues = [...keep, ...cues]; }, `${label} applied to ${sceneId[0].toUpperCase()}${sceneId.slice(1)}. Press Play scene to watch it.`);
}

function renderInspector() {
  const root = $('#inspector');
  const layer = selectedLayer();
  if (!layer) { root.replaceChildren(); return; }
  const panel = root.closest('.panel');
  const scrollTop = panel?.scrollTop || 0;
  const sceneId = state.selected.scene;
  // Where this object is, with its scene one click away.
  const crumbs = document.createElement('nav');
  crumbs.className = 'crumbs';
  crumbs.setAttribute('aria-label', 'Editing');
  const up = document.createElement('button');
  up.type = 'button';
  up.className = 'crumb';
  up.textContent = sceneLabel(state.doc, sceneId);
  up.title = `Edit the ${sceneLabel(state.doc, sceneId)} scene instead`;
  up.setAttribute('aria-label', up.title);
  up.addEventListener('click', () => { state.selected = { scene: sceneId, layer: null }; refreshSelection(); $('#scene-tools h3')?.focus?.(); });
  const here = document.createElement('span');
  here.className = 'crumb-here';
  here.textContent = layerLabel(layer);
  here.setAttribute('aria-current', 'true');
  crumbs.append(up, box('crumb-sep', '\u203A'), here);
  const body = document.createElement('div');
  body.className = 'props-body';
  body.append(layerSettings(sceneId, layer));
  root.replaceChildren(crumbs, body);
  if (panel) panel.scrollTop = scrollTop;
}

// The library of things to add, in the Add tab on the left.
function renderAddPanel() {
  const root = $('#add-panel');
  if (!root || root.hidden) return;
  if (!OBJECT_TOOLS.some(([id]) => id === state.tool)) state.tool = OBJECT_TOOLS[0][0];
  const sceneId = state.selected.scene;
  const h = document.createElement('h3');
  h.textContent = `Add to ${sceneLabel(state.doc, sceneId)}`;
  root.replaceChildren(toolRail(), h, toolPalette(sceneId));
  state.addKey = `${sceneId}|${state.tool}|${state.renderRev}`;
}

// Every colour theme as a swatch, under Look; drawn only while it is open.
function renderLookThemes() {
  const host = $('#look-themes');
  if (!host || !$('#theme-browse')?.open) return;
  host.replaceChildren(toolPalette(state.selected.scene, 'themes'));
}

// The scene's own style, under the scenes: fills, themes and motion sequences.
function renderSceneTools() {
  const host = $('#scene-tools');
  if (!host) return;
  const sceneId = state.selected.scene;
  host.replaceChildren();
  const h = document.createElement('h3');
  h.textContent = `Style ${sceneLabel(state.doc, sceneId)}`;
  h.tabIndex = -1;
  if (!SCENE_TOOLS.some(([id]) => id === state.sceneTool)) state.sceneTool = SCENE_TOOLS[0][0];
  host.append(h, toolRail(SCENE_TOOLS, 'sceneTool', renderSceneTools, '#scene-tools', 'Scene style tools'), toolPalette(sceneId, state.sceneTool));
  state.sceneToolsKey = `${sceneId}|${state.sceneTool}|${state.renderRev}`;
}

// Only objects with words get font settings: not pictures, symbols or 3D objects.
function hasWords(layer) {
  const c = layer.content || {};
  if (c.kind === 'asset') return c.assetId !== 'media-image' && !String(c.assetId).startsWith('object-');
  return !['shape', 'icon'].includes(c.kind);
}
// The selected object's settings, in the studio's one control pattern: what it is and its few
// everyday settings first, then a "More" for each family of finer settings. Every setting the
// old panel had is still here.
function layerSettings(sceneId, layer) {
  const name = layerLabel(layer);
  const wrap = document.createElement('section');
  wrap.className = 'layer-settings';
  wrap.setAttribute('aria-label', `Selected: ${name}`);
  const head = document.createElement('div');
  head.className = 'ls-head';
  const h = document.createElement('h3');
  const kicker = document.createElement('span');
  kicker.className = 'ls-kicker';
  kicker.textContent = 'Properties';
  const nm = document.createElement('span');
  nm.className = 'ls-name';
  nm.textContent = name;
  h.append(kicker, ' ', nm);
  const rm = document.createElement('button');
  rm.type = 'button';
  rm.className = 'ls-remove danger';
  rm.textContent = 'Remove';
  rm.setAttribute('aria-label', `Remove ${name}`);
  rm.addEventListener('click', () => removeNow(sceneId, layer.id));
  head.append(h, rm);
  wrap.append(head);

  const edit = (fn, msg) => commit((d) => fn(scene(d, sceneId).layers.find((x) => x.id === layer.id)), msg);
  const live = () => $(`#site .layer[data-layer="${CSS.escape(layer.id)}"]`);
  const kind = layer.content.kind;

  // What it is, or what it says.
  const what = [];
  if (kind === 'asset') what.push(...assetFields(layer, edit));
  else {
    for (const [key, label] of Object.entries(LAYER_KINDS[kind].fields)) {
      if (key === 'glyph') { what.push(hintText(`Symbol: ${layer.content.glyph}. Pick another under Symbols.`)); continue; }
      if (key === 'shape') {
        const groups = SHAPE_GROUPS.map(([group, ids]) => ({ group, options: ids.filter((id) => SHAPES[id]).map((id) => [id, SHAPES[id]]) })).filter((g) => g.options.length);
        what.push(ui.choose({ label, options: groups, value: layer.content.shape, onChange: (v) => edit((l) => { l.content = { ...l.content, shape: v }; }, `Now a ${SHAPES[v].toLowerCase()}`) }));
        continue;
      }
      what.push(field(label, layer.content[key], (v) => {
        const next = { ...layer.content, [key]: String(v).slice(0, 300) };
        try { checkLayerContent(next); } catch (e) { return say(e.message, 'warn'); }
        edit((l) => { l.content = next; });
      }));
    }
  }
  if (what.length) wrap.append(ui.section(kind === 'shape' ? 'Shape' : kind === 'icon' ? 'Symbol' : 'Content', ...what));

  // The everyday settings for this kind of object.
  if (hasWords(layer)) wrap.append(layerTextStyle(layer, edit));
  if (canFit(layer)) wrap.append(ui.section('Fit', layerFit(layer, edit)));
  wrap.append(layerAnimation(sceneId, layer));

  // Finer settings, each family behind its own More.
  const geo = ui.numbers({
    label: 'Position and size, as a percentage of the scene',
    fields: ['x', 'y', 'w', 'h'].map((k) => ({
      label: { x: 'Left', y: 'Top', w: 'Width', h: 'Height' }[k], value: layer.base[k] / 100, min: 0, max: 100, step: 0.5, unit: '%',
      onLive: (v) => { if (Number.isFinite(v)) live()?.style.setProperty(`--${k}`, `${Math.min(100, Math.max(0, v))}%`); },
      onCommit: (v) => edit((l) => { l.base = clampBase({ ...l.base, [k]: Number(v) * 100 }); }, `${name} moved`),
    })),
  });
  wrap.append(ui.more('layer-position', 'Position and size', geo,
    hintText('Or drag it on the page: the squares resize, the yellow knob turns, the purple knob tilts in 3D and the blue diamonds slant. Shift snaps. On phones, layers stack in order under the scene.')));
  wrap.append(layerTurn(layer, edit, live));
  if (canText3d(layer)) wrap.append(layerText3d(layer, edit));
  return wrap;
}

const EASING_GROUPS = [
  ['Feel', ['gentle', 'cinematic', 'spring', 'smooth', 'linear']],
  ['Standard', ['ease-in', 'ease-out', 'ease-in-out']],
  ['Soft', ['sine-in', 'sine-out', 'sine-in-out', 'quad-in', 'quad-out', 'quad-in-out']],
  ['Strong', ['cubic-in', 'cubic-out', 'cubic-in-out', 'quart-in', 'quart-out', 'quart-in-out', 'quint-in', 'quint-out', 'quint-in-out', 'expo-in', 'expo-out', 'expo-in-out', 'circ-in', 'circ-out', 'circ-in-out']],
  ['Overshoot', ['back-in', 'back-out', 'back-in-out']],
];
const easingLabel = (e) => e.charAt(0).toUpperCase() + e.slice(1).replace(/-/g, ' ');
function easingOptions(list) {
  const known = new Set(list);
  const groups = EASING_GROUPS.map(([group, ids]) => ({ group, options: ids.filter((e) => known.has(e)).map((e) => [e, easingLabel(e)]) })).filter((g) => g.options.length);
  const listed = new Set(EASING_GROUPS.flatMap(([, ids]) => ids));
  const other = list.filter((e) => !listed.has(e));
  if (other.length) groups.push({ group: 'Other', options: other.map((e) => [e, easingLabel(e)]) });
  return groups;
}

// A layer can stack up to four effects (a slide and a zoom, say). The first one plays as it
// always has; each later one adds its move to it.
const MAX_EFFECTS = 4;
function layerCues(sceneId, layer) {
  const target = `layer-${layer.id}`;
  return (scene(state.doc, sceneId).cues || []).map((c, i) => ({ c, i })).filter(({ c }) => c.target === target);
}
// Change, add (k = -1) or remove (change null) one of a layer's effects, by its place among them.
function setEffect(sceneId, layer, k, change, msg) {
  const target = `layer-${layer.id}`;
  commit((d) => {
    const s = scene(d, sceneId);
    const mine = s.cues.map((c, i) => [c, i]).filter(([c]) => c.target === target);
    if (k < 0) { s.cues.push({ target, startMs: 400, durationMs: 800, easing: 'cinematic', ...change }); return; }
    const at = mine[k]?.[1];
    if (at === undefined) return;
    if (change === null) s.cues.splice(at, 1);
    else {
      // A field set to undefined is taken off, so the cue keeps only what it uses.
      const next = { ...s.cues[at], ...change };
      for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
      s.cues[at] = next;
    }
  }, msg);
}
// Whether an effect moves the layer (as a slide, zoom or turn does), so two that move at the
// same time can be told apart from a move and a fade.
const moves = (preset) => (mods.library.frames?.[preset] || []).some((f) => 'transform' in f);

function layerAnimation(sceneId, layer) {
  const mine = layerCues(sceneId, layer);
  const name = layerLabel(layer);
  const presets = Object.entries(mods.library.presets);
  const box = ui.section('Animation');
  box.classList.add('layer-animation');
  const effect = ({ c: cue }, k) => {
    const list = presets.some(([id]) => id === cue?.preset) || !cue ? presets : [[cue.preset, presetLabel(cue.preset)], ...presets];
    const chip = document.createElement('div');
    chip.className = 'effect';
    chip.append(ui.choose({
      label: k === 0 ? 'Plays' : 'Also plays', options: [['', k === 0 ? 'No animation' : 'Remove this effect'], ...list], value: cue?.preset || '',
      onChange: (v) => {
        if (!cue) { if (v) setEffect(sceneId, layer, -1, { preset: v }, `${name}: ${presetLabel(v)}`); state.playSceneNow?.(sceneId); return; }
        if (!v) return setEffect(sceneId, layer, k, null, k === 0 && mine.length === 1 ? `Animation removed from ${name}` : `${name}: effect removed`);
        setEffect(sceneId, layer, k, { preset: v }, `${name}: ${presetLabel(v)}`);
        state.playSceneNow?.(sceneId);
      },
    }));
    if (!cue) return chip;
    // Two effects that both move the layer at the same time: offer to start this one when the
    // earlier one ends.
    const end = (x) => x.startMs + x.durationMs;
    const before = mine.slice(0, k).map((m) => m.c).filter((o) => (o.phase || 'in') === (cue.phase || 'in') && moves(o.preset) && moves(cue.preset) && o.startMs <= cue.startMs && end(o) > cue.startMs);
    if (before.length) {
      const last = Math.max(...before.map(end));
      const row = document.createElement('p');
      row.className = 'effect-overlap';
      row.append('Moves at the same time as an earlier effect. ');
      const chain = document.createElement('button');
      chain.type = 'button';
      chain.className = 'btn small';
      chain.textContent = 'Chain after';
      chain.title = `Start this one at ${last} ms, when the earlier one ends`;
      chain.addEventListener('click', () => setEffect(sceneId, layer, k, { startMs: clampMs(snapMs(last), CUE_LIMITS.start) }, `${name}: ${presetLabel(cue.preset)} now starts at ${last} ms`));
      row.append(chain);
      chip.append(row);
    }
    const ms = (label, key, [lo, hi], def) => ui.slider({
      label, value: cue[key], min: lo, max: hi, step: CUE_LIMITS.snap, unit: 'ms', def,
      onCommit: (v) => {
        const n = clampMs(snapMs(Number(v) || 0), [lo, hi]);
        setEffect(sceneId, layer, k, { [key]: n }, `${name}: ${label.toLowerCase()} ${n} ms`);
      },
    });
    // When it plays: as the scene comes in, over and over while it shows, or as an exit.
    const phase = cue.phase || 'in';
    chip.append(ui.choose({
      label: 'When', value: phase,
      options: [['in', 'As the scene comes in'], ['hold', 'Over and over while it shows'], ['exit', 'As an exit, when asked']],
      onChange: (v) => setEffect(sceneId, layer, k, { phase: v === 'in' ? undefined : v, iterations: v === 'hold' ? 'infinite' : undefined },
        `${name}: ${presetLabel(cue.preset)} ${v === 'hold' ? 'repeats while the scene shows' : v === 'exit' ? 'is now an exit' : 'plays as the scene comes in'}`),
    }));
    if (phase === 'hold') {
      chip.append(ui.choose({
        label: 'Repeats', value: String(cue.iterations ?? 'infinite'),
        options: [['infinite', 'Keeps going'], ['2', 'Twice'], ['3', '3 times'], ['5', '5 times']],
        onChange: (v) => setEffect(sceneId, layer, k, { iterations: v === 'infinite' ? v : Number(v) }, `${name}: ${presetLabel(cue.preset)} ${v === 'infinite' ? 'keeps going' : `repeats ${v} times`}`),
      }));
    }
    if (phase === 'exit') chip.append(hintText('Exits wait until asked: press Play exit under the timeline to watch.'));
    chip.append(ui.more(k === 0 ? 'layer-timing' : `layer-timing-${k}`, 'Timing',
      ms('Starts after', 'startMs', CUE_LIMITS.start, 400),
      ms('Lasts', 'durationMs', CUE_LIMITS.length, 800),
      ui.choose({ label: 'Easing', options: easingOptions(mods.library.easings), value: cue.easing || 'gentle', onChange: (v) => setEffect(sceneId, layer, k, { easing: v }, `${name}: ${easingLabel(v).toLowerCase()} easing`) })));
    return chip;
  };
  (mine.length ? mine : [{ c: null }]).forEach((m, k) => box.append(effect(m, k)));
  if (mine.length && mine.length < MAX_EFFECTS) {
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn small effect-add';
    add.textContent = '+ Add effect';
    add.title = 'Play another effect on this layer at the same time, such as a zoom with a slide';
    add.addEventListener('click', () => {
      const used = new Set(mine.map((m) => m.c.preset));
      const pick = ['zoom', 'fade', 'slide-right', 'lift'].find((id) => !used.has(id) && mods.library.presets[id]) || presets[0][0];
      const first = mine[0].c;
      setEffect(sceneId, layer, -1, { preset: pick, startMs: first.startMs, durationMs: first.durationMs, easing: first.easing || 'cinematic' }, `${name}: ${presetLabel(pick)} added`);
      state.playSceneNow?.(sceneId);
    });
    box.append(add);
  }
  return box;
}

function select(label, options, value, onChange) {
  const wrap = document.createElement('label');
  wrap.className = 'field';
  const span = document.createElement('span');
  span.textContent = label;
  const sel = document.createElement('select');
  for (const [v, l] of options) { const o = document.createElement('option'); o.value = String(v); o.textContent = l; o.selected = String(v) === String(value ?? ''); sel.append(o); }
  sel.addEventListener('change', () => onChange(sel.value));
  wrap.append(span, sel);
  return wrap;
}
function check(label, on, onChange) {
  const wrap = document.createElement('label');
  wrap.className = 'check';
  const box = document.createElement('input');
  box.type = 'checkbox'; box.checked = Boolean(on);
  box.addEventListener('change', () => onChange(box.checked));
  wrap.append(box, ` ${label}`);
  return wrap;
}

function layerTextStyle(layer, edit) {
  const t = layer.typography || {};
  const set = (change) => {
    let next;
    try { next = cleanTypography({ ...t, ...change }); } catch (e) { return say(e.message, 'warn'); }
    edit((l) => { if (next) l.typography = next; else delete l.typography; }, 'Text style changed');
  };
  const box = ui.section('Text style',
    ui.choose({ label: 'Font', options: [['', 'Theme font'], ...TEXT_FONTS.map((k) => [k, fontLabel(k)]), ...fileFonts(state.doc.config).map((f) => [f.id, `${f.name} (in this file)`])], value: t.font, onChange: (v) => set({ font: v || undefined }) }),
    ui.slider({ label: 'Size', value: t.size ?? null, min: 10, max: 160, step: 1, unit: 'px', empty: 'fit', hint: 'Leave it on fit and the words grow to fill their box', onReset: () => set({ size: undefined }), onCommit: (v) => set({ size: Math.round(v) }) }),
    ui.toggles({ label: 'Style', items: [
      { label: 'B', title: 'Bold', on: (t.weight || 0) >= 700, style: 'font-weight:800', onChange: (on) => set({ weight: on ? 700 : undefined }) },
      { label: 'I', title: 'Italic', on: t.italic, style: 'font-style:italic', onChange: (on) => set({ italic: on || undefined }) },
      { label: 'U', title: 'Underline', on: t.underline, style: 'text-decoration:underline', onChange: (on) => set({ underline: on || undefined }) },
    ] }),
    ui.keys({ label: 'Align', compact: true, value: t.align || '', onChange: (v) => set({ align: v || undefined }), options: [['', 'Auto', 'As designed'], ['start', '⇤', 'Left'], ['center', '↔', 'Centre'], ['end', '⇥', 'Right'], ['justify', '☰', 'Justified']] }),
    ui.more('layer-type-more', 'More text style',
      ui.choose({ label: 'Weight', options: [['', 'As designed'], ...WEIGHTS.map((w) => [w, { 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Heavy' }[w]])], value: t.weight, onChange: (v) => set({ weight: v ? Number(v) : undefined }) })));
  box.classList.add('layer-type');
  return box;
}

function layerTurn(layer, edit, live) {
  const tr = layer.transform || {};
  const tilt = layer.tilt || {};
  const cur = { tr: { ...tr }, tilt: { ...tilt } };
  const show = () => { const el = live?.(); if (el) applyTransform(el, cur.tr, cur.tilt); };
  const kids = [];
  for (const [k, label] of [['rotation', 'Turn'], ['skewX', 'Slant across'], ['skewY', 'Slant down']]) {
    const lim = TRANSFORM_LIMITS[k];
    kids.push(ui.slider({ label, value: tr[k] || 0, min: -lim, max: lim, step: 1, unit: '°', def: 0,
      onLive: (v) => { cur.tr[k] = v; show(); },
      onCommit: (v) => edit((l) => {
        const next = clampTransform({ ...(l.transform || {}), [k]: Number(v) });
        if (next) l.transform = next; else delete l.transform;
      }, 'Layer turned') }));
  }
  for (const [k, label, hint] of [['x', 'Tip in 3D', 'Back is more than 0, forward is less'], ['y', 'Turn in 3D', 'Right is more than 0, left is less']]) {
    kids.push(ui.slider({ label, value: tilt[k] || 0, min: -TILT_LIMIT, max: TILT_LIMIT, step: 1, unit: '°', def: 0, hint,
      onLive: (v) => { cur.tilt[k] = v; show(); },
      onCommit: (v) => edit((l) => {
        const next = clampTilt({ ...(l.tilt || {}), [k]: Number(v) });
        if (next) l.tilt = next; else delete l.tilt;
      }, 'Turned in 3D') }));
  }
  const turned = Object.values(tr).some(Boolean) || Object.values(tilt).some(Boolean);
  return ui.more('layer-turn', turned ? 'Turn, slant and 3D · set' : 'Turn, slant and 3D', ...kids);
}

// ---------- 3D text ----------
// Quick looks for the bar over words; the layer settings have every control.
function textureChoices() {
  return Object.entries(mods.textures || {}).filter(([id]) => textureOf(id)).map(([id, t]) => [id, String(t.label || id).slice(0, 40)]);
}
function text3dPresets() {
  const out = [['', 'Flat'], ['shallow', '3D, shallow'], ['deep', '3D, deep'], ['bevel', '3D, deep and bevelled']];
  for (const [id, label] of textureChoices()) out.push([`tx:${id}`, `3D, ${label}`]);
  return out;
}
function presetText3d(v) {
  if (!v) return null;
  if (v === 'shallow') return { depth: 5, light: 'top-left' };
  if (v === 'deep') return { depth: 12, light: 'top-left' };
  if (v === 'bevel') return { depth: 10, bevel: 2, light: 'top-left' };
  if (v.startsWith('tx:')) return { depth: 10, bevel: 1, light: 'top-left', texture: v.slice(3) };
  return null;
}
function presetOf(t) {
  if (!t) return '';
  if (t.texture) return `tx:${t.texture}`;
  if (t.bevel) return 'bevel';
  return t.depth >= 9 ? 'deep' : 'shallow';
}
function cleanText3d(t) {
  if (!t || !t.depth) return null;
  const out = { depth: Math.max(1, Math.min(24, Math.round(Number(t.depth)))) };
  if (t.bevel) out.bevel = Math.max(0, Math.min(4, Math.round(Number(t.bevel))));
  if (t.light && t.light !== 'top-left') out.light = t.light;
  if (t.side) out.side = t.side;
  if (t.texture) out.texture = t.texture;
  checkText3d(out);
  return out;
}
function layerText3d(layer, edit) {
  const t = layer.text3d || null;
  const set = (change, msg) => {
    let next;
    try { next = cleanText3d(change === null ? null : { depth: 10, ...(t || {}), ...change }); } catch (e) { return say(e.message, 'warn'); }
    edit((l) => { if (next) l.text3d = next; else delete l.text3d; }, msg);
  };
  const kids = [ui.choose({ label: 'Look', options: text3dPresets(), value: presetOf(t), onChange: (v) => {
    const p = presetText3d(v);
    if (!p) return set(null, '3D text off');
    edit((l) => { l.text3d = cleanText3d(p); }, `3D text: ${text3dPresets().find(([k]) => k === v)?.[1] || ''}`);
  } })];
  if (t) {
    kids.push(
      ui.slider({ label: 'Depth', value: t.depth, min: 1, max: 24, step: 1, unit: 'px', def: 10, onCommit: (v) => set({ depth: v }, `3D depth ${v} px`) }),
      ui.slider({ label: 'Bevel', value: t.bevel || 0, min: 0, max: 4, step: 1, unit: 'px', def: 0, onCommit: (v) => set({ bevel: v }, `Bevel ${v} px`) }),
      ui.choose({ label: 'Light', options: Object.entries(TEXT3D_LIGHTS), value: t.light || 'top-left', onChange: (v) => set({ light: v }, `Light ${TEXT3D_LIGHTS[v].toLowerCase()}`) }),
      ui.choose({ label: 'Face', options: [['', 'Text colour'], ...textureChoices()], value: t.texture || '', onChange: (v) => set({ texture: v || undefined }, v ? `Face: ${v}` : 'Face: text colour') }),
      ui.swatch({ label: 'Sides', value: t.side || '', def: '#7a5a12', allowBlank: true, blankLabel: 'Match', onCommit: (c) => set({ side: c || undefined }, c ? `Sides ${c}` : 'Sides match the face') }));
  }
  const m = ui.more('layer-text3d', t ? '3D text · on' : '3D text', ...kids);
  m.classList.add('layer-text3d');
  return m;
}

// How a picture, symbol or 3D shape sits in its box.
function layerFit(layer, edit) {
  return ui.choose({ label: 'Fit in its box', options: Object.entries(FITS), value: layer.fit || 'contain', onChange: (v) => edit((l) => {
    if (v === 'contain') delete l.fit; else l.fit = v;
  }, `${layerLabel(layer)}: ${FITS[v].toLowerCase()}`) });
}

// Fill and stretch scale the content from its fitted size to the box; measured flat, then turned back.
// ---------- handles on the selected layer: resize, turn, slant ----------
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rot', 'skx', 'sky', 'tilt'];
const HANDLE_TITLES = { rot: 'Drag to turn (Shift snaps to 15°)', skx: 'Drag sideways to slant', sky: 'Drag up or down to slant', tilt: 'Drag to turn it in 3D (Shift snaps to 15°)' };
// The page's own words take three handles: a width at each side and a turn above. A drag on the
// words themselves moves them.
const PART_HANDLES = ['nw', 'ne', 'se', 'sw', 'w', 'e', 'rot'];
const PART_TITLES = { w: 'Drag to change how wide the words run', e: 'Drag to change how wide the words run', rot: 'Drag to turn (Shift snaps to 15°; it settles straight near 0°)' };
for (const k of ['nw', 'ne', 'se', 'sw']) PART_TITLES[k] = 'Drag to make the words bigger or smaller';
function partEl(sceneId = state.selected.scene, name = state.selected.part) {
  if (!name) return null;
  const sc = $(`#site [data-scene="${CSS.escape(sceneId)}"]`);
  return sc ? [...sc.querySelectorAll('[data-motion-id]')].find((e) => e.dataset.motionId === name && !e.closest('.layer')) || null : null;
}
function partPlace(sceneId, name) { return scene(state.doc, sceneId).parts?.[name]?.place || null; }
// A press on the page in the Director: a handle, picked words or a layer.
function pressSite(e, target) {
  if (state.preview) return;
  let handle = target.closest('.handle');
  let layer = target.closest('.layer');
  // Pressing a layer while words are being edited keeps those words first. That redraws the
  // page, so the move goes on with the layer's new element.
  if (editing && state.mode === 'director' && (handle || layer) && !editing.el.contains(target)) {
    const id = layer?.dataset.layer, kind = handle?.dataset.handle;
    endEdit(true);
    layer = id ? $(`#site .layer[data-layer="${CSS.escape(id)}"]`) : null;
    handle = null;
    if (layer && kind) { drawHandles(); handle = $(`.handle[data-handle="${CSS.escape(kind)}"]`, layer); }
  }
  if (handle && state.mode === 'director' && handle.closest('[data-part-selected]')) { startPartHandle(e, handle); return; }
  const words = target.closest('[data-part-selected]');
  if (words && !editing && state.mode === 'director' && !handle) {
    // A drag moves the picked words; a click without a move goes on to the click handler.
    startPartDrag(e, words);
    return;
  }
  if (handle && state.mode === 'director') { startHandle(e, handle); return; }
  if (state.mode === 'director' && layer && !layer.classList.contains('auto')) startDrag(e, layer);
}

// A handle can sit past the edge of its section, where the section clips it and the stage
// behind would take the press. So each handle has a catcher above the stage, at the same
// spot, which is never clipped and passes the press on as if the handle had it.
function watchHandles() {
  const layer = document.createElement('div');
  layer.id = 'handle-catch';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  let hs = [];
  layer.addEventListener('pointerdown', (e) => {
    const c = e.target.closest('.catch');
    const h = c && hs[Number(c.dataset.i)];
    if (h?.isConnected) pressSite(e, h);
  });
  const sync = () => {
    hs = state.preview ? [] : $$('#site .handle');
    while (layer.children.length < hs.length) { const c = document.createElement('span'); c.className = 'catch'; layer.append(c); }
    while (layer.children.length > hs.length) layer.lastChild.remove();
    const stage = $('#stage')?.getBoundingClientRect();
    hs.forEach((h, i) => {
      const c = layer.children[i], r = h.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      c.hidden = !(r.width > 0 && stage && cx >= stage.left && cx <= stage.right && cy >= stage.top && cy <= stage.bottom);
      if (c.hidden) return;
      c.dataset.i = String(i);
      c.dataset.handle = h.dataset.handle;
      c.title = h.title;
      c.style.left = `${cx}px`;
      c.style.top = `${cy}px`;
    });
    requestAnimationFrame(sync);
  };
  requestAnimationFrame(sync);
}

function drawHandles() {
  for (const h of $$('#site .handle')) h.remove();
  for (const el of $$('#site [data-part-selected]')) delete el.dataset.partSelected;
  if (state.mode !== 'director') return;
  if (state.selected.part && !editing) {
    const el = partEl();
    if (!el) return;
    el.dataset.partSelected = '';
    for (const name of PART_HANDLES) {
      const h = document.createElement('span');
      h.className = 'handle';
      h.dataset.handle = name;
      h.setAttribute('aria-hidden', 'true');
      h.contentEditable = 'false';
      h.title = PART_TITLES[name];
      el.append(h);
    }
    return;
  }
  if (!state.selected.layer) return;
  const el = $(`#site .layer[data-layer="${CSS.escape(state.selected.layer)}"]`);
  if (!el || el.classList.contains('auto')) return;
  for (const name of HANDLES) {
    const h = document.createElement('span');
    h.className = 'handle';
    h.dataset.handle = name;
    h.setAttribute('aria-hidden', 'true');
    h.title = HANDLE_TITLES[name] || 'Drag to resize';
    el.append(h);
  }
}

// The Edit panel for some of the page's own words, picked but not being typed in.
function renderPartPanel(el) {
  const root = $('#inspector');
  const sceneId = state.selected.scene, name = state.selected.part, path = el.dataset.edit;
  const place = partPlace(sceneId, name);
  const crumbs = document.createElement('nav');
  crumbs.className = 'crumbs';
  crumbs.setAttribute('aria-label', 'Editing');
  const up = document.createElement('button');
  up.type = 'button';
  up.className = 'crumb';
  up.textContent = sceneLabel(state.doc, sceneId);
  up.title = `Edit the ${sceneLabel(state.doc, sceneId)} scene instead`;
  up.setAttribute('aria-label', up.title);
  up.addEventListener('click', () => { state.selected = { scene: sceneId, layer: null }; refreshSelection(); });
  const here = box('crumb-here', labelFor(path));
  here.setAttribute('aria-current', 'true');
  crumbs.append(up, box('crumb-sep', '\u203A'), here);
  const wrap = document.createElement('div');
  wrap.className = 'part-panel';
  const kick = document.createElement('p'); kick.className = 'ls-kicker'; kick.textContent = 'Words';
  const h = document.createElement('h3'); h.className = 'wp-label'; h.textContent = labelFor(path);
  const edit = document.createElement('button');
  edit.type = 'button'; edit.className = 'primary'; edit.id = 'part-edit'; edit.textContent = 'Edit the words';
  edit.addEventListener('click', () => { const t = partEl(sceneId, name); if (t) beginEdit(t); });
  const pos = document.createElement('div');
  pos.className = 'wp-group';
  const pt = document.createElement('p'); pt.className = 'wp-title'; pt.textContent = 'Place';
  const now = document.createElement('p'); now.className = 'hint';
  now.textContent = place ? 'Moved by hand. Its space on the page stays where it was.' : 'In its own place on the page. Drag the words to move them. The corners make them bigger or smaller, the sides change how wide they run, and the round handle turns them.';
  const num = (label, value, unit, onSet, attrs) => {
    const l = document.createElement('label'); l.className = 'field';
    const s = document.createElement('span'); s.textContent = label;
    const i = document.createElement('input'); i.type = 'number'; i.value = value; i.dataset.unit = unit;
    for (const [k, v] of Object.entries(attrs)) i.setAttribute(k, v);
    i.addEventListener('change', () => onSet(i.value === '' ? null : Number(i.value)));
    l.append(s, i); return l;
  };
  const setP = (change, msg) => {
    const next = { ...(place || {}), ...change };
    for (const k of Object.keys(change)) if (change[k] == null) delete next[k];
    try { cleanPlace(next); } catch (err) { return say(err.message, 'warn'); }
    commit((d) => setPlace(d, sceneId, name, next), msg);
  };
  const turn = num('Turn (°)', place?.rot ? Math.round(place.rot / 10) : 0, 'deg', (v) => setP({ rot: v == null ? null : Math.round(v * 10) }, `${labelFor(path)} turned`), { min: '-180', max: '180', step: '1' });
  const width = num('Width (% of page)', place?.w ? Math.round(place.w / 100) : '', 'pct', (v) => setP({ w: v == null ? null : Math.round(v * 100) }, `${labelFor(path)} width changed`), { min: '8', max: '100', step: '1', placeholder: 'Its own' });
  const reset = document.createElement('button');
  reset.type = 'button'; reset.className = 'quiet'; reset.id = 'part-reset'; reset.textContent = 'Reset position';
  reset.disabled = !place;
  reset.addEventListener('click', () => commit((d) => setPlace(d, sceneId, name, null), `${labelFor(path)} back in its own place`));
  const phone = document.createElement('p'); phone.className = 'hint small';
  phone.textContent = 'On phones, words always go back to their own place, so a small screen never breaks. Press Phone at the top to see it.';
  pos.append(pt, now, turn, width, reset, phone);
  wrap.append(kick, h, edit, pos);
  root.replaceChildren(crumbs, wrap);
}
function selectPart(el) {
  const sceneId = sceneOf(el);
  state.selected = { scene: sceneId, layer: null, part: el.dataset.motionId };
  refreshSelection();
}
// Moving the words: their space on the page stays put; only the words move (CSS translate).
function startPartDrag(e, el) {
  const sceneId = state.selected.scene, name = state.selected.part;
  const sc = el.closest('[data-scene]');
  const w = sc.getBoundingClientRect().width;
  const p0 = { ...(partPlace(sceneId, name) || {}) };
  const x0 = e.clientX, y0 = e.clientY;
  let p = p0, moved = false;
  e.preventDefault();
  gesture(e, el, {
    move: (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      p = { ...p0, dx: Math.round((p0.dx || 0) + (dx / w) * 10000), dy: Math.round((p0.dy || 0) + (dy / w) * 10000) };
      try { p = cleanPlace(p) || {}; } catch { return; }
      applyPlace(el, p);
    },
    // The click that follows a drag (or a cancelled one) mustn't start typing.
    keep: () => {
      state.partMoved = moved;
      if (!moved) return;
      commit((d) => setPlace(d, sceneId, name, p), `${labelFor(el.dataset.edit)} moved. Reset position puts it back.`, { pageAsIs: true });
    },
    undo: () => { state.partMoved = true; applyPlace(el, cleanPlace(p0)); say('Move cancelled'); },
  });
}
function startPartHandle(e, handle) {
  const el = handle.closest('[data-motion-id]');
  const sceneId = state.selected.scene, name = state.selected.part;
  e.preventDefault();
  e.stopPropagation();
  const kind = handle.dataset.handle;
  const sc = el.closest('[data-scene]');
  const W = sc.getBoundingClientRect().width;
  const p0 = { ...(partPlace(sceneId, name) || {}) };
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const x0 = e.clientX, y0 = e.clientY;
  // The words' own width before any change, in screen pixels.
  const scale = W / (sc.offsetWidth || W);
  const w0 = el.offsetWidth * scale;
  const rad = ((p0.rot || 0) / 10) * Math.PI / 180;
  let p = p0;
  // Corners change the text size, as a fitted title's do: in proportion to the distance from the
  // words' middle. The size is the words' own text style, kept with their other styles.
  if (['nw', 'ne', 'se', 'sw'].includes(kind)) {
    const st0 = scene(state.doc, sceneId).textStyles?.[name] || null;
    const px0 = parseFloat(getComputedStyle(el).fontSize) || 16;
    const d0 = Math.max(12, Math.hypot(x0 - cx, y0 - cy));
    let size = Math.round(px0);
    gesture(e, handle, {
      move: (ev) => {
        size = Math.max(10, Math.min(160, Math.round(px0 * Math.hypot(ev.clientX - cx, ev.clientY - cy) / d0)));
        el.style.fontSize = `${size}px`;
      },
      keep: () => {
        if (size === Math.round(px0)) { applyTypography(el, st0); return; }
        commit((d) => {
          const sc = scene(d, sceneId);
          sc.textStyles = { ...(sc.textStyles || {}), [name]: { ...(sc.textStyles?.[name] || {}), size } };
        }, `${labelFor(el.dataset.edit)}: ${size} px`);
      },
      undo: () => { el.style.removeProperty('font-size'); applyTypography(el, st0); say('Change cancelled'); },
    });
    return;
  }
  gesture(e, handle, {
    move: (ev) => {
      if (kind === 'rot') {
        let a = (p0.rot || 0) / 10 + (Math.atan2(ev.clientY - cy, ev.clientX - cx) - Math.atan2(y0 - cy, x0 - cx)) * 180 / Math.PI;
        if (ev.shiftKey) a = Math.round(a / 15) * 15;
        a = ((a + 540) % 360) - 180;
        // Near straight, it settles straight, so words are easy to put level again.
        if (Math.abs(a) < 3) a = 0;
        p = { ...p0, rot: Math.round(a * 10) };
      } else {
        // Along the words' own line, so a turned heading widens the way it points.
        const along = (ev.clientX - x0) * Math.cos(rad) + (ev.clientY - y0) * Math.sin(rad);
        const grow = kind === 'e' ? along : -along;
        p = { ...p0, w: Math.max(800, Math.min(10000, Math.round(((w0 + grow * 2) / W) * 10000))) };
      }
      try { applyPlace(el, cleanPlace(p)); } catch { /* out of range: keep the last good one */ }
    },
    keep: () => commit((d) => setPlace(d, sceneId, name, p), kind === 'rot' ? `Turned to ${Math.round((p.rot || 0) / 10)}°` : 'Width changed', { pageAsIs: true }),
    undo: () => { applyPlace(el, cleanPlace(p0)); say('Change cancelled'); },
  });
}
function nudgePart(el, dx, dy) {
  const sceneId = state.selected.scene, name = state.selected.part;
  const p0 = partPlace(sceneId, name) || {};
  commit((d) => setPlace(d, sceneId, name, { ...p0, dx: (p0.dx || 0) + dx, dy: (p0.dy || 0) + dy }));
  partEl(sceneId, name)?.focus();
}

function startHandle(e, handle) {
  const el = handle.closest('.layer');
  const { sceneId, layer } = layerFromEl(el);
  if (!layer) return;
  e.preventDefault();
  e.stopPropagation();
  const kind = handle.dataset.handle;
  const box = el.parentElement.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const g0 = { ...layer.base };
  const t0 = { rotation: 0, skewX: 0, skewY: 0, ...(layer.transform || {}) };
  const tl0 = { x: 0, y: 0, ...(layer.tilt || {}) };
  let tl = tl0;
  const x0 = e.clientX, y0 = e.clientY;
  const rad = (t0.rotation * Math.PI) / 180;
  const deg = (a) => (a * 180) / Math.PI;
  // A pointer move, turned into the layer's own unrotated directions.
  const local = (dx, dy) => [dx * Math.cos(rad) + dy * Math.sin(rad), -dx * Math.sin(rad) + dy * Math.cos(rad)];
  let g = g0, t = t0;
  const move = (ev) => {
    const dx = ev.clientX - x0, dy = ev.clientY - y0;
    if (kind === 'tilt') {
      // Sideways turns it left and right; up and down tips it back and forward.
      let ty = tl0.y + dx / 2, tx = tl0.x - dy / 2;
      if (ev.shiftKey) { ty = Math.round(ty / 15) * 15; tx = Math.round(tx / 15) * 15; }
      tl = clampTilt({ x: tx, y: ty }) || { x: 0, y: 0 };
      applyTransform(el, t, tl);
      return;
    } else if (kind === 'rot') {
      let a = t0.rotation + deg(Math.atan2(ev.clientY - cy, ev.clientX - cx) - Math.atan2(y0 - cy, x0 - cx));
      if (ev.shiftKey) a = Math.round(a / 15) * 15;
      t = { ...t0, ...(clampTransform({ ...t0, rotation: a }) || { rotation: 0 }) };
    } else if (kind === 'skx' || kind === 'sky') {
      const [lx, ly] = local(dx, dy);
      const half = kind === 'skx' ? (g0.h / 10000) * box.height / 2 : (g0.w / 10000) * box.width / 2;
      let a = (kind === 'skx' ? t0.skewX : t0.skewY) + deg(Math.atan2(kind === 'skx' ? lx : ly, Math.max(8, half)));
      if (ev.shiftKey) a = Math.round(a / 5) * 5;
      t = { ...t0, [kind === 'skx' ? 'skewX' : 'skewY']: Math.max(-45, Math.min(45, Math.round(a))) };
    } else {
      const [lx, ly] = local(dx, dy);
      const bx = (lx / box.width) * 10000, by = (ly / box.height) * 10000;
      const n = { ...g0 };
      if (kind.includes('e')) n.w = g0.w + bx;
      if (kind.includes('w')) { n.x = g0.x + bx; n.w = g0.w - bx; }
      if (kind.includes('s')) n.h = g0.h + by;
      if (kind.includes('n')) { n.y = g0.y + by; n.h = g0.h - by; }
      g = clampBase(n);
      setBox(el, g);
    }
    applyTransform(el, t, tl);
  };
  gesture(e, handle, {
    move,
    // One undo step for the whole gesture. The page already shows it, so only the panels redraw;
    // the layer then takes the saved (rounded) values.
    keep: () => { commit((d) => {
      const l = scene(d, sceneId).layers.find((x) => x.id === layer.id);
      l.base = g;
      const next = clampTransform(t);
      if (next) l.transform = next; else delete l.transform;
      const tilt = clampTilt(tl);
      if (tilt) l.tilt = tilt; else delete l.tilt;
    }, kind === 'tilt' ? `Turned in 3D: ${tl.x || 0}° back, ${tl.y || 0}° sideways` : kind === 'rot' ? `Turned to ${t.rotation || 0}°` : kind.startsWith('sk') ? 'Layer slanted' : 'Layer resized', { pageAsIs: true });
      const saved = scene(state.doc, sceneId).layers.find((x) => x.id === layer.id);
      if (saved) { setBox(el, saved.base); applyTransform(el, saved.transform, saved.tilt); }
    },
    undo: () => { setBox(el, g0); applyTransform(el, t0, tl0); say('Change cancelled'); },
  });
}

// ---------- the libraries: pieces, backdrops, motion ----------
const textAnim = (p) => mods.library.text?.find((t) => t.id === p) || null;
const presetLabel = (p) => mods.library.presets[p] || textAnim(p)?.name || CUE_PRESETS[p] || p;
// A text animation's own split and timing, in the document's terms.
const TEXT_SPLIT = { whole: 'none', word: 'words', line: 'words', letter: 'graphemes' };
function textCue(t) {
  const split = TEXT_SPLIT[t.split] || 'none';
  return { durationMs: t.durationMs, easing: t.easing, split, staggerMs: split === 'none' ? 0 : t.staggerMs };
}
const splitLabel = (sp) => (sp === 'words' ? ', word by word' : sp === 'graphemes' ? ', letter by letter' : '');
function assetInfo(id) { return mods.assets?.list().find((a) => a.id === id) || null; }
function layerLabel(l) {
  const c = l.content || {};
  if (c.kind === 'asset') return assetInfo(c.assetId)?.label || 'Library piece';
  // Shapes and symbols go by what they are, so a scene's list reads "Diamond", not "3D shape".
  if (c.kind === 'shape' && SHAPES[c.shape]) return SHAPES[c.shape];
  if (c.kind === 'icon' && ICONS.has(c.glyph)) return `${ICONS.get(c.glyph)} symbol`;
  return LAYER_KINDS[c.kind]?.label || 'Layer';
}

function fillAnimateSelect() {
  const sel = $('#cb-animate');
  sel.replaceChildren();
  const add = (v, t, parent = sel) => { const o = document.createElement('option'); o.value = v; o.textContent = t; parent.append(o); };
  add('', 'Animate…');
  const groups = { Entrances: [], '3D': [], 'Lively': [] };
  for (const [id, label] of Object.entries(mods.library.presets)) {
    (label.startsWith('3D') ? groups['3D'] : ['bounce', 'elastic', 'swing', 'pulse', 'shake', 'spotlight'].includes(id) ? groups.Lively : groups.Entrances).push([id, label]);
  }
  for (const [name, items] of Object.entries(groups)) {
    if (!items.length) continue;
    const g = document.createElement('optgroup'); g.label = name;
    for (const [id, label] of items) add(id, label, g);
    sel.append(g);
  }
  // The text animations, by their groups: each plays whole, by word or by letter as it was made.
  const textGroups = new Map();
  for (const t of mods.library.text || []) { if (!textGroups.has(t.group)) textGroups.set(t.group, []); textGroups.get(t.group).push(t); }
  for (const [name, items] of textGroups) {
    const g = document.createElement('optgroup'); g.label = `Text: ${name}`;
    for (const t of items) add(t.id, t.name, g);
    sel.append(g);
  }
}

// Library pieces (studio-lab/assets) are mounted into their empty hosts after each render and
// destroyed with everything else on the next one. Pictures come only from the file's own bytes.
function resolveAsset(digest, assetId) {
  const meta = state.doc.assets.find((a) => a.sha256 === digest);
  if (!meta || assetId !== 'media-image') return null;
  const url = assetUrl(meta.path);
  return url ? { url, mime: meta.mime } : null;
}
function mountLibraryPieces(root) {
  for (const el of $$('.layer-asset', root)) {
    const host = $('.asset-host', el);
    const s = scene(state.doc, el.dataset.sceneOf);
    const layer = (s.layers || []).find((l) => l.id === el.dataset.layer);
    if (!layer || !host) continue;
    if (!mods.assets) { host.textContent = 'This piece needs the studio library (studio-lab/assets).'; continue; }
    try {
      const piece = mods.assets.mount(host, layer.content, { resolveAsset, motionTarget: `layer-${layer.id}`, lowPower: false });
      state.live.push(piece);
    } catch (e) { host.textContent = `This piece couldn't be shown: ${e.message}`; }
  }
}

function tile(label, note, onClick, attrs = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.append(label);
  if (note) { const small = document.createElement('small'); small.textContent = note; b.append(small); }
  for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
  b.addEventListener('click', onClick);
  return b;
}

// ---------- fonts in the file, and the main photo ----------
// The theme's heading and body fonts, from the studio's own or ones carried in the file, a way to
// add a WOFF2 font to the file, and how much the hero photo is darkened behind its words.
function typeAndPhoto() {
  const c = state.doc.config, t = c.theme || {};
  const options = [...TEXT_FONTS.map((k) => [k, fontLabel(k)]), ...fileFonts(c).map((f) => [f.id, `${f.name} (in this file)`])];
  const setTheme = (k, v, msg) => commit((d) => { d.config.theme = { ...(d.config.theme || {}), [k]: v }; }, msg);
  const add = document.createElement('button');
  add.type = 'button';
  add.textContent = 'Add a font file';
  add.title = 'A WOFF2 font you have the licence for. It travels inside the .sing file.';
  add.addEventListener('click', () => $('#font-input').click());
  return ui.section('Fonts and main photo',
    ui.choose({ label: 'Headings', options, value: t.headingFont || t.font || 'sans', onChange: (v) => setTheme('headingFont', v, `Headings: ${options.find((o) => o[0] === v)?.[1] || v}`) }),
    ui.choose({ label: 'Body', options, value: t.font || 'sans', onChange: (v) => setTheme('font', v, `Body text: ${options.find((o) => o[0] === v)?.[1] || v}`) }),
    add,
    ui.choose({ label: 'Main photo', options: [['dark', 'Darkened, white words'], ['light', 'Lightly darkened'], ['none', 'As it is, theme-coloured words']], value: c.hero?.shade || 'dark',
      onChange: (v) => commit((d) => { d.config.hero = { ...(d.config.hero || {}), shade: v }; }, v === 'none' ? 'Main photo shown as it is; check the words read clearly on it' : 'Main photo darkened behind the words') }));
}
async function addFontFile(file) {
  if (!file) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (sniffMime(bytes) !== 'font/woff2') return say('That file is not a WOFF2 font', 'warn');
  const stem = file.name.replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'font';
  const name = file.name.replace(/\.[^.]*$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 60) || 'Font';
  let meta;
  try { meta = await describeAsset(bytes, 'font/woff2', `/fonts/${stem}.woff2`); } catch (e) { return say(e.message, 'warn'); }
  state.assets.set(meta.sha256, bytes);
  const id = `file-${stem}`;
  commit((d) => {
    d.assets = [...d.assets.filter((a) => a.path !== meta.path), meta];
    d.config.fonts = [...(d.config.fonts || []).filter((f) => f.id !== id), { id, name, file: meta.path, fallback: 'display' }];
    d.config.theme = { ...(d.config.theme || {}), headingFont: id };
  }, `${name} added to the file and used for headings. Check its licence lets you use it on a website.`);
}

// A picture placed as a layer needs a description first, so it never lands without one.
async function addPictureLayer(file) {
  const sceneId = state.pendingPicture || state.selected.scene;
  state.pendingPicture = null;
  if (!file) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMime(bytes);
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) return say('That file is not a PNG, JPEG or WebP picture', 'warn');
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[mime];
  const stem = file.name.replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'picture';
  let meta;
  try { meta = await describeAsset(bytes, mime, `/images/${stem}-${Date.now().toString(36)}.${ext}`); } catch (e) { return say(e.message, 'warn'); }
  const alt = await askAlt();
  if (!alt) return say('Picture not added: it needs a short description');
  state.assets.set(meta.sha256, bytes);
  let made;
  commit((d) => {
    if (!d.assets.some((x) => x.sha256 === meta.sha256)) d.assets = [...d.assets, meta];
    made = addAssetLayer(d, sceneId, 'media-image', { digest: meta.sha256, alt });
  }, 'Picture added', { then: () => { state.selected.layer = made.id; } });
}
function askAlt() {
  const dlg = $('#alt-dialog');
  const input = $('#alt-input');
  input.value = '';
  return new Promise((done) => {
    const close = () => { dlg.removeEventListener('close', close); done(dlg.returnValue === 'ok' ? input.value.trim().slice(0, 300) : ''); };
    dlg.addEventListener('close', close);
    dlg.returnValue = '';
    dlg.showModal();
    input.focus();
  });
}

// The words and switches a library piece has, checked by studio-lab/assets before they're kept.
function assetFields(layer, edit) {
  const c = layer.content;
  const id = c.assetId;
  const names = {
    title: id === 'web-quote' ? 'Who said it' : id === 'media-image' ? 'Caption heading' : 'Heading',
    text: id === 'web-quote' ? 'Quote' : 'Words',
    alt: 'Picture description',
    href: 'Link address (https://…)',
  };
  const keys = id === 'web-link' ? ['title', 'href', 'text'] : id === 'media-image' ? ['alt', 'title', 'text'] : ['title', 'text'];
  const put = (next) => {
    const v = mods.assets?.validate(next);
    if (v && !v.ok) return say(v.errors[0], 'warn');
    try { checkLayerContent(next); } catch (e) { return say(e.message, 'warn'); }
    edit((l) => { l.content = next; }, 'Updated');
  };
  const out = keys.map((k) => field(names[k], c[k], (val) => {
    const next = { ...c };
    const v = String(val).trim();
    if (v) next[k] = v.slice(0, k === 'text' ? 1200 : k === 'href' ? 2048 : 300); else delete next[k];
    put(next);
  }));
  if (id.startsWith('object-')) out.push(ui.toggle({ label: 'Turn slowly on its own', value: c.motion, onChange: (on) => put({ ...c, motion: on }) }));
  return out;
}

function backdropPanel() {
  const box = document.createElement('div');
  box.className = 'library';
  const h = document.createElement('h4');
  h.textContent = 'Backdrop behind the main heading';
  box.append(h);
  const active = scene(state.doc, 'hero').background;
  const paint = { ...DEFAULT_PAINT, ...active };
  const change = patch => commit(d => {
    const hero = scene(d, 'hero');
    if (patch) hero.background = { ...paint, ...patch };
    else delete hero.background;
  }, patch ? 'Heading backdrop changed' : 'Showing the base backdrop');
  const group = PAINTS[paint.preset]?.group || 'Colour';
  const groups = [...new Set(Object.values(PAINTS).map(p => p.group))];
  const choices = name => Object.entries(PAINTS).filter(([, p]) => p.group === name);
  box.append(tile('Clear fill', null, () => change(null)),
    field('Custom colour', paint.color, color => change({ preset:'custom', color }), { type:'color' }),
    select('Palette or design', groups.map(g => [g,g]), group, g => change({ preset:choices(g)[0][0] })));
  box.append(paletteSection(group, choices(group).map(([id, recipe]) => {
    const sample = document.createElement('span');
    sample.className = 'sw-bg';
    sample.style.setProperty('--turn', paint.angle + 'deg');
    sample.style.background = recipe.css || paint.color;
    return swatch(recipe.label, sample, () => change({ preset:id }), { 'aria-pressed':String(active?.preset === id) });
  })));
  if (active) {
    const slider = (title, key, max) => field(title + ' (' + paint[key] + ')', paint[key],
      value => change({ [key]:Number(value) }), { type:'range', min:0, max, step:1 });
    if (PAINTS[paint.preset]?.css?.includes('--turn')) box.append(slider('Angle °', 'angle', 360));
    box.append(slider('Opacity %', 'opacity', 100),
      select('Blend mode', BLENDS.map(b => [b,b]), paint.blend, blend => change({ blend })),
      check('Dark tint for light headings', paint.shade, shade => change({ shade })));
  }
  box.append(hintText('Base shader · clear the fill or lower opacity to reveal it'));
  const own = scene(state.doc, 'hero').material;
  const tiles = document.createElement('div');
  tiles.className = 'tiles';
  const setMat = (patch, msg) => commit((d) => {
    const sc = scene(d, 'hero');
    if (patch === null) { delete sc.material; return; }
    sc.material = { version: 1, preset: 'aurora', palette: 'plum', intensity: 0.7, speed: 0.5, motion: true, ...(sc.material || {}), ...patch };
  }, msg);
  tiles.append(tile('Follow Flair', null, () => setMat(null, 'Backdrop follows the Flair dial'), { 'aria-pressed': String(!own) }));
  // Only the original presets here: a saved site can store those as the hero's material. The new
  // living fills are listed above, with their own controls.
  const legacy = mods.shaders.PRESETS ? new Set(Object.keys(mods.shaders.PRESETS)) : null;
  for (const m of (mods.shaders.listMaterials?.() || []).filter((x) => !legacy || legacy.has(x.preset))) {
    tiles.append(tile(m.label, null, () => setMat({ preset: m.preset }, `Backdrop: ${m.label}`), { 'aria-pressed': String(own?.preset === m.preset) }));
  }
  box.append(tiles);
  if (own) {
    const mat = (mods.shaders.listMaterials?.() || []).find((m) => m.preset === own.preset);
    const palettes = mat?.palettes || ['slate', 'ocean', 'gold', 'plum'];
    box.append(
      select('Colours', palettes.map((p) => [p, p[0].toUpperCase() + p.slice(1)]), own.palette, (v) => setMat({ palette: v }, 'Backdrop colours changed')),
      field('Strength', Math.round(own.intensity * 100), (v) => setMat({ intensity: Math.max(0, Math.min(100, Number(v))) / 100 }, 'Backdrop strength changed'), { type: 'range', min: 0, max: 100, step: 5 }),
      field('Speed', Math.round(own.speed * 100), (v) => setMat({ speed: Math.max(0, Math.min(100, Number(v))) / 100 }, 'Backdrop speed changed'), { type: 'range', min: 0, max: 100, step: 5 }),
      check('Moving', own.motion, (on) => setMat({ motion: on }, on ? 'Backdrop moves' : 'Backdrop holds still')));
  }
  return box;
}

// Prebuilt scene sequences (studio-lab/motion): the recipe's slots point at this scene's words
// and its first 3D object, and replace the scene's own cues in one undo step.
const SEQUENCE_SLOTS = {
  hero: { eyebrow: 'hero-eyebrow', headline: 'hero-heading', copy: 'hero-tagline' },
  about: { headline: 'about-heading', copy: 'about-body-0' },
  services: { headline: 'services-intro', copy: 'service-0-title' },
  contact: { headline: 'contact-intro' },
};
// The cue timeline. Words come first, then the scene's layers front to back. Each own cue's bar
// can be dragged to move it and stretched at either end to change when it starts and how long
// it runs (arrow keys do the same: arrows move, Alt+arrows change the length). Layer rows can
// be dragged up or down, or moved with their arrows, to put one in front of or behind another.
const CUE_LIMITS = { start: [0, 10000], length: [100, 3000], snap: 50 };
const snapMs = (v) => Math.round(v / CUE_LIMITS.snap) * CUE_LIMITS.snap;
const clampMs = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));

function selectFromTimeline(sceneId, target, layerId) {
  if (layerId) {
    state.selected = { scene: sceneId, layer: layerId };
    refreshSelection();
    $(`#site .layer[data-layer="${CSS.escape(layerId)}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    say(`${layerLabel(scene(state.doc, sceneId).layers.find((l) => l.id === layerId))} selected`);
    return;
  }
  const el = target && $(`#site [data-scene="${CSS.escape(sceneId)}"] [data-motion-id="${CSS.escape(target)}"][data-edit]`);
  if (!el) return say('That one comes from Flair; pick a layer or words to edit');
  el.scrollIntoView?.({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
  beginEdit(el);
}
function renderTimeline() {
  const sceneId = state.selected.scene;
  const sc = scene(state.doc, sceneId);
  const own = sc.cues;
  const taken = new Set(own.map((c) => c.target));
  const auto = presenceCues(level(), sceneId).filter((c) => !taken.has(c.target));
  const cues = [...auto, ...own.map((c, i) => ({ ...c, ownIndex: i }))];
  const tl = state.timelines?.get(sceneId);
  const dur = Math.max(1000, tl?.duration || 0, ...cues.map((c) => c.startMs + c.durationMs));
  $('#tl-scene').textContent = `Scene: ${sceneId}`;
  $('#tl-exit').hidden = !own.some((c) => c.phase === 'exit');
  const tracks = $('#tl-tracks');
  tracks.replaceChildren();
  const autoLayers = presenceLayers(level(), state.doc);
  const layerName = (t) => { const l = sc.layers.find((x) => `layer-${x.id}` === t) || autoLayers.find((x) => `layer-${x.id}` === t); return l ? layerLabel(l) : 'Layer'; };
  const nameOf = (t) => (t.startsWith('layer-') ? layerName(t) : labelFor(Object.entries({ 'hero-eyebrow': 'hero.eyebrow', 'hero-heading': 'hero.heading', 'hero-tagline': 'tagline', 'about-heading': 'about.heading', 'services-intro': 'servicesIntro', 'contact-intro': 'contactIntro' }).find(([k]) => k === t)?.[1] || t));

  // Words first, then every layer front to back (with or without motion), so the list is also
  // the stacking order.
  const wordCues = cues.filter((c) => !c.target.startsWith('layer-'));
  const front = layersFrontToBack(sc);
  const rows = [
    ...wordCues.map((c) => ({ cue: c })),
    ...front.flatMap((l, i) => {
      const mine = cues.filter((c) => c.target === `layer-${l.id}`);
      return mine.length ? mine.map((c, j) => ({ cue: c, layer: l, index: i, sub: j > 0 })) : [{ layer: l, index: i }];
    }),
    ...cues.filter((c) => c.target.startsWith('layer-') && !front.some((l) => c.target === `layer-${l.id}`)).map((c) => ({ cue: c })),
  ];
  if (front.length) tracks.dataset.sortable = 'true'; else delete tracks.dataset.sortable;

  for (const r of rows) {
    const c = r.cue;
    const row = document.createElement('li');
    // A layer's second and later effects sit under its first, as sub-rows.
    row.className = `track${c?.auto ? ' auto' : ''}${r.layer ? ' layer-row' : ''}${c ? '' : ' still'}${r.sub ? ' sub' : ''}`;
    if (r.layer && !r.sub) row.dataset.layerId = r.layer.id;
    const grip = document.createElement('span');
    grip.className = 'track-grip';
    grip.setAttribute('aria-hidden', 'true');
    // The name selects what the row moves: a layer gets its handles and settings, words open
    // for editing on the page.
    const name = document.createElement('button');
    name.type = 'button';
    name.className = 'track-name';
    const who = c ? nameOf(c.target) : layerLabel(r.layer);
    const when = c?.phase === 'hold' ? ' · repeats' : c?.phase === 'exit' ? ' · exit' : '';
    name.textContent = r.sub ? `\u21b3 ${presetLabel(c.preset)}${splitLabel(c.split)}${when}` : c ? `${who} · ${presetLabel(c.preset)}${splitLabel(c.split)}${when}${c.auto ? ' (Flair)' : ''}` : `${who} · no motion yet`;
    name.title = `Select ${who}`;
    const target = r.layer ? `layer-${r.layer.id}` : c?.target;
    const layerId = r.layer?.id || (target?.startsWith('layer-') && sc.layers.some((l) => `layer-${l.id}` === target) ? target.slice(6) : null);
    if (layerId) name.setAttribute('aria-pressed', String(state.selected.layer === layerId));
    name.addEventListener('click', () => selectFromTimeline(sceneId, target, layerId));
    const lane = document.createElement('span');
    lane.className = 'lane';
    if (c) lane.append(cueBar(c, dur, name.textContent, sceneId));
    const controls = document.createElement('span');
    controls.className = 'track-controls';
    if (r.layer && !r.sub) {
      const up = iconButton('\u2191', `Bring ${who} forward`, () => moveNow(sceneId, r.layer.id, 1));
      const down = iconButton('\u2193', `Send ${who} back`, () => moveNow(sceneId, r.layer.id, -1));
      up.disabled = r.index === 0;
      down.disabled = r.index === front.length - 1;
      controls.append(up, down);
      row.draggable = true;
      sortableRow(row, sceneId, r.layer, front);
    }
    if (c && !c.auto) {
      const at = document.createElement('input');
      Object.assign(at, { type: 'number', min: 0, max: 10000, step: 50, value: c.startMs, className: 'at' });
      at.setAttribute('aria-label', `Start time in milliseconds for ${name.textContent}`);
      at.addEventListener('change', () => commit((d) => { scene(d, sceneId).cues[c.ownIndex].startMs = clampMs(Math.round(Number(at.value) || 0), CUE_LIMITS.start); }));
      const len = document.createElement('input');
      Object.assign(len, { type: 'number', min: 100, max: 3000, step: 50, value: c.durationMs, className: 'at' });
      len.setAttribute('aria-label', `Length in milliseconds for ${name.textContent}`);
      len.addEventListener('change', () => commit((d) => { scene(d, sceneId).cues[c.ownIndex].durationMs = clampMs(Math.round(Number(len.value) || 800), CUE_LIMITS.length); }));
      const ease = document.createElement('select');
      ease.className = 'at';
      ease.setAttribute('aria-label', `Easing for ${name.textContent}`);
      for (const e of mods.library.easings) { const o = document.createElement('option'); o.value = e; o.textContent = e; o.selected = e === (c.easing || 'gentle'); ease.append(o); }
      ease.addEventListener('change', () => commit((d) => { scene(d, sceneId).cues[c.ownIndex].easing = ease.value; }));
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'icon';
      rm.textContent = 'Remove';
      rm.setAttribute('aria-label', `Remove ${name.textContent}`);
      rm.addEventListener('click', () => commit((d) => { scene(d, sceneId).cues.splice(c.ownIndex, 1); }, 'Cue removed'));
      controls.append(at, len, ease, rm);
    }
    row.append(grip, name, lane, controls);
    tracks.append(row);
  }
  const scrub = $('#tl-scrub');
  scrub.max = String(dur);
  scrub.value = String(dur);
  $('#tl-time').textContent = `${(dur / 1000).toFixed(1)} s`;
  state.tlDuration = dur;
}

// One cue's bar: drag the middle to move it, either end to stretch it.
function cueBar(c, dur, label, sceneId) {
  const bar = document.createElement('span');
  bar.className = 'cue-bar';
  const place = (start, length) => {
    bar.style.setProperty('--l', `${(start / dur) * 100}%`);
    bar.style.setProperty('--w', `${Math.max(1.5, (length / dur) * 100)}%`);
    bar.setAttribute('aria-valuetext', `starts at ${(start / 1000).toFixed(2)} s, runs ${(length / 1000).toFixed(2)} s`);
  };
  place(c.startMs, c.durationMs);
  if (c.auto) return bar;
  bar.tabIndex = 0;
  bar.setAttribute('role', 'slider');
  bar.setAttribute('aria-label', `${label}: when it plays`);
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(CUE_LIMITS.start[1]));
  bar.setAttribute('aria-valuenow', String(c.startMs));
  bar.setAttribute('aria-description', 'Drag to move, drag an end to change the length. Arrow keys move it; Alt and arrow keys change the length');
  bar.title = 'Drag to move; drag an end to change the length';
  for (const edge of ['start', 'end']) {
    const h = document.createElement('span');
    h.className = `cue-edge cue-${edge}`;
    h.dataset.edge = edge;
    h.setAttribute('aria-hidden', 'true');
    bar.append(h);
  }
  const save = (start, length, how) => commit((d) => {
    const cue = scene(d, sceneId).cues[c.ownIndex];
    cue.startMs = start;
    cue.durationMs = length;
  }, how);

  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const edge = e.target.dataset.edge || 'move';
    const laneW = bar.parentElement.getBoundingClientRect().width || 1;
    const perPx = dur / laneW;
    const x0 = e.clientX;
    let start = c.startMs, length = c.durationMs;
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('dragging');
    const move = (ev) => {
      const dms = (ev.clientX - x0) * perPx;
      const end0 = c.startMs + c.durationMs;
      if (edge === 'move') {
        start = clampMs(snapMs(c.startMs + dms), CUE_LIMITS.start);
        length = c.durationMs;
      } else if (edge === 'start') {
        start = clampMs(snapMs(c.startMs + dms), [Math.max(0, end0 - CUE_LIMITS.length[1]), end0 - CUE_LIMITS.length[0]]);
        length = end0 - start;
      } else {
        start = c.startMs;
        length = clampMs(snapMs(c.durationMs + dms), CUE_LIMITS.length);
      }
      place(start, length);
    };
    const up = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
      bar.classList.remove('dragging');
      if (start !== c.startMs || length !== c.durationMs) save(start, length, edge === 'move' ? `Moved to ${(start / 1000).toFixed(2)} s` : `Now runs ${(length / 1000).toFixed(2)} s`);
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
  });
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = (e.shiftKey ? 250 : CUE_LIMITS.snap) * (e.key === 'ArrowRight' ? 1 : -1);
    if (e.altKey) save(c.startMs, clampMs(c.durationMs + step, CUE_LIMITS.length), 'Length changed');
    else save(clampMs(c.startMs + step, CUE_LIMITS.start), c.durationMs, 'Cue moved');
    // The timeline was drawn again: keep the keyboard on the same bar.
    [...$$('#tl-tracks .cue-bar[role="slider"]')].find((b) => b.getAttribute('aria-label') === bar.getAttribute('aria-label'))?.focus();
  });
  return bar;
}

// Drag a layer's row above or below another layer's row to restack them.
function sortableRow(row, sceneId, layer, front) {
  row.addEventListener('dragstart', (e) => {
    if (e.target.closest('.cue-bar, input, select, button')) { e.preventDefault(); return; }
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/x-sws-layer', `${sceneId}|${layer.id}`);
    row.classList.add('dragging');
  });
  row.addEventListener('dragend', () => row.classList.remove('dragging'));
  row.addEventListener('dragover', (e) => {
    if (![...e.dataTransfer.types].includes('text/x-sws-layer')) return;
    e.preventDefault();
    const r = row.getBoundingClientRect();
    row.dataset.drop = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
  });
  row.addEventListener('dragleave', () => { delete row.dataset.drop; });
  row.addEventListener('drop', (e) => {
    const [from, id] = (e.dataTransfer.getData('text/x-sws-layer') || '').split('|');
    const where = row.dataset.drop;
    delete row.dataset.drop;
    if (from !== sceneId || !id || id === layer.id) return;
    e.preventDefault();
    const ids = front.map((x) => x.id).filter((x) => x !== id);
    ids.splice(ids.indexOf(layer.id) + (where === 'after' ? 1 : 0), 0, id);
    const moved = front.find((x) => x.id === id);
    restackNow(sceneId, ids, `${layerLabel(moved)} moved ${ids.indexOf(id) < front.findIndex((x) => x.id === id) ? 'forward' : 'back'}`);
  });
}

function showPlayhead(u) {
  const t = u.state === 'complete' ? (u.durationMs || state.tlDuration) : u.timeMs;
  if (!Number.isFinite(t)) return;
  $('#tl-scrub').value = String(t);
  $('#tl-time').textContent = `${(t / 1000).toFixed(1)} s`;
  $('#tl-play').textContent = u.state === 'playing' ? 'Pause' : 'Play scene';
}

function scrubTo(ms) {
  const id = state.selected.scene;
  const tl = state.timelines?.get(id);
  if (!tl) return;
  setTabStops($(`#site [data-scene="${id}"]`), false);
  tl.seek(ms);
}

function whyStill(id) {
  if (reduced()) return stillReason();
  const err = state.motionErr.get(id);
  return err ? `This scene didn't play: ${err}` : 'This scene has nothing set to move yet. Pick some words and choose an animation, or turn Flair up.';
}

function playScene() {
  const id = state.selected.scene;
  const tl = state.timelines?.get(id);
  if ($('#tl-play').textContent === 'Pause' && tl) { tl.pause(); $('#tl-play').textContent = 'Play scene'; return; }
  if (reduced() || !tl || !state.playSceneNow(id)) say(whyStill(id), 'warn');
}

// Simple mode: replay every scene's motion, so the client can watch it again.
function replayAll() {
  if (reduced()) return say(stillReason(), 'warn');
  const ids = [...(state.timelines?.keys() || [])];
  const played = ids.filter((id) => state.playSceneNow(id));
  if (played.length) return say(`Playing the motion in ${played.length} ${played.length === 1 ? 'section' : 'sections'}`);
  const err = [...state.motionErr.values()][0];
  say(err ? `The motion didn't play: ${err}` : 'Nothing on this page is set to move yet. Turn Flair up, or click some words and choose an animation.', 'warn');
}

// Dragging and nudging layers.
function layerFromEl(el) {
  const sceneId = el.dataset.sceneOf;
  return { sceneId, layer: (scene(state.doc, sceneId).layers || []).find((l) => l.id === el.dataset.layer) };
}
// One pointer gesture on the stage: a move, resize, turn or slant. It ends exactly once. Letting go
// keeps the change as one undo step; Esc, a cancelled pointer (a touch turned into a scroll, say) or
// the window losing focus puts everything back as it was and keeps nothing.
function gesture(e, el, { move, keep, undo }) {
  const id = e.pointerId;
  const stop = new AbortController();
  const on = { signal: stop.signal };
  let done = false;
  const end = (kept) => {
    if (done) return;
    done = true;
    stop.abort();
    try { if (el.hasPointerCapture?.(id)) el.releasePointerCapture(id); } catch { /* already released */ }
    if (kept) keep(); else undo();
  };
  try { el.setPointerCapture(id); } catch { /* the pointer is already gone */ }
  el.addEventListener('pointermove', (ev) => { if (ev.pointerId === id) move(ev); }, on);
  el.addEventListener('pointerup', (ev) => { if (ev.pointerId === id) end(true); }, on);
  el.addEventListener('pointercancel', (ev) => { if (ev.pointerId === id) end(false); }, on);
  el.addEventListener('lostpointercapture', (ev) => { if (ev.pointerId === id) end(false); }, on);
  window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(false); } }, { ...on, capture: true });
  window.addEventListener('blur', () => end(false), on);
  document.addEventListener('visibilitychange', () => { if (document.hidden) end(false); }, on);
}
function setBox(el, g) { for (const k of ['x', 'y', 'w', 'h']) el.style.setProperty(`--${k}`, `${g[k] / 100}%`); }

function startDrag(e, el) {
  const { sceneId, layer } = layerFromEl(el);
  if (!layer) return;
  e.preventDefault();
  state.selected = { scene: sceneId, layer: layer.id };
  const box = el.parentElement.getBoundingClientRect();
  const g0 = { ...layer.base };
  const x0 = e.clientX, y0 = e.clientY;
  let g = g0;
  gesture(e, el, {
    move: (ev) => {
      g = clampBase({ ...g0, x: g0.x + ((ev.clientX - x0) / box.width) * 10000, y: g0.y + ((ev.clientY - y0) / box.height) * 10000 });
      el.style.setProperty('--x', `${g.x / 100}%`);
      el.style.setProperty('--y', `${g.y / 100}%`);
    },
    // A click with no move only selects; a real move is one undo step (and commit redraws).
    keep: () => {
      if (g.x === g0.x && g.y === g0.y) return refreshSelection();
      commit((d) => { scene(d, sceneId).layers.find((l) => l.id === layer.id).base = g; }, undefined, { pageAsIs: true });
    },
    undo: () => { setBox(el, g0); refreshSelection(); say('Move cancelled'); },
  });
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
  const n = state.history.length;
  $('#history-summary').textContent = n === 1 ? 'Show 1 saved version' : `Show ${n} saved versions`;
  $('#history-box').hidden = !n;
  state.history.map((g, i) => [g, i]).reverse().forEach(([g, i]) => {
    const li = document.createElement('li');
    li.value = i + 1;
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `Version ${i + 1} · ${fmt.format(new Date(g.savedAt))}${g.label ? ` · ${g.label}` : ''}`;
    b.addEventListener('click', () => {
      const old = structuredClone(g.doc);
      commit((d) => { d.config = old.config; d.creative = old.creative; d.assets = old.assets; if (old.studio) d.studio = old.studio; else delete d.studio; }, `Back to version ${i + 1}. Your newer work is still in the file and in Undo.`);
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
    try { await idbPut('current', await encodeSing(state.doc, { assets: state.assets, history: state.history, carried: state.carried, label: 'Autosave' })); } catch (e) { say(`Couldn't keep a copy in this browser: ${e?.message || 'storage is off'}. Save the .sing file to keep your work.`, 'warn'); }
  }, 600);
}

async function saveFile() {
  try {
    const now = Date.now();
    const bytes = await encodeSing(state.doc, { assets: state.assets, history: state.history, carried: state.carried, savedAt: now, label: 'Saved' });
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
    // Everything happens in temporary state first: the newest version and every older one are
    // checked with their own bytes, and the studio only changes once the newest one passes.
    const assets = new Map([...out.assets].map(([k, v]) => [k, v.bytes]));
    const older = [];
    for (const g of out.generations.slice(0, -1)) older.push({ doc: await out.loadGeneration(g.gen), savedAt: g.savedAt, label: g.label });
    for (const g of older) for (const a of g.doc.assets || []) {
      if (assets.has(a.sha256)) continue;
      const got = await out.loadAsset(a.sha256);
      if (got) assets.set(a.sha256, got.bytes);
    }
    await checkDocument(out.doc, assets);
    const history = [];
    let dropped = 0;
    for (const g of older) {
      try { await checkDocument(g.doc, assets); history.push(g); } catch { dropped += 1; }
    }
    const last = out.generations.at(-1);
    history.push({ doc: structuredClone(out.doc), savedAt: last.savedAt, label: last.label });

    for (const u of state.urls.values()) URL.revokeObjectURL(u);
    state.urls.clear();
    state.assets = assets;
    state.doc = out.doc;
    state.history = history;
    state.carried = out.carried || [];
    state.undo = []; state.redo = [];
    if (name) state.fileName = name.endsWith('.sing') ? name : `${name}.sing`;
    render();
    const leftOut = dropped ? ` ${dropped} older version${dropped === 1 ? " didn't" : "s didn't"} pass the checks and ${dropped === 1 ? 'was' : 'were'} left out.` : '';
    const kept = state.carried.length ? ` ${state.carried.length} part${state.carried.length === 1 ? '' : 's'} from a newer studio ${state.carried.length === 1 ? 'is' : 'are'} kept as ${state.carried.length === 1 ? 'it is' : 'they are'}.` : '';
    say(`Opened ${name || 'your site'}${out.readOnly ? ' (read-only: made by a newer studio)' : ''}. ${history.length} saved version${history.length === 1 ? '' : 's'} inside.${leftOut}${kept}`, dropped ? 'warn' : 'ok');
  } catch (e) {
    say(`Couldn't open that file: ${e.message}`, 'warn');
  }
}

// The whole document goes through studio-lab/document when it's there; without it, the studio's
// own checks cover the parts it knows (layer words, text styles, turns).
async function checkDocument(doc, assets) {
  for (const a of doc.assets || []) if (!assets.has(a.sha256)) throw new SingError('INVALID', `a picture (${a.path}) is missing from the file`);
  if (mods.document) {
    const own = splitStudioOnly(doc);
    try { checkStudioOnly(own); } catch (e) { throw new SingError('INVALID', `The site document didn't pass its checks: ${e.message}`); }
    const v = await mods.document.validateDocument(withBase64(own.doc, assets));
    if (!v.ok) throw new SingError('INVALID', `The site document didn't pass its checks: ${(v.errors || []).slice(0, 2).join('; ')}`);
    return;
  }
  checkStudioExtras(splitLayerContent(doc).extras);
}

// ---------- blank start and templates ----------
// The blank page shows a small prompt in the stage until it has something on it.
function pageIsEmpty(doc) {
  if (!isBlank(doc)) return false;
  return Object.values(doc.creative?.scenes || {}).every((s) => !(s.layers || []).length && !s.background && !s.material && !s.fill);
}
function showBlankStart() {
  const box = $('#blank-start');
  if (box) box.hidden = !(pageIsEmpty(state.doc) && !state.blankStarted);
}

let templatesReturn = null;
let templatesGroup = '';
function templateCard(t) {
  if (!t.doc) return fileTemplateCard(t);
  const th = t.doc.config.theme || {};
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tpl-card';
  b.dataset.template = t.id;
  const prev = document.createElement('span');
  prev.className = 'tpl-preview';
  prev.setAttribute('aria-hidden', 'true');
  for (const [k, v] of [['--tp-brand', th.brand], ['--tp-ink', th.text], ['--tp-paper', th.background], ['--tp-accent', th.accent || th.brand]]) if (/^#[0-9a-f]{6}$/i.test(v || '')) prev.style.setProperty(k, v);
  prev.style.setProperty('--tp-head', (FONTS[th.headingFont || th.font] || FONTS.sans).stack);
  prev.style.setProperty('--tp-body', (FONTS[th.font] || FONTS.sans).stack);
  const band = document.createElement('span');
  band.className = 'tpl-hero';
  const eb = document.createElement('span');
  eb.className = 'tpl-eyebrow';
  eb.textContent = t.doc.config.hero?.eyebrow || '';
  const hd = document.createElement('span');
  hd.className = 'tpl-heading';
  hd.textContent = t.doc.config.hero?.heading || t.name;
  band.append(eb, hd);
  const rows = document.createElement('span');
  rows.className = 'tpl-rows';
  for (let i = 0; i < 3; i++) rows.append(document.createElement('span'));
  prev.append(band, rows);
  const name = document.createElement('span');
  name.className = 'tpl-name';
  name.textContent = t.name;
  const meta = document.createElement('span');
  meta.className = 'tpl-meta';
  meta.textContent = [t.group, ...(t.tags || [])].join(' · ');
  b.append(prev, name, meta);
  b.addEventListener('click', () => chooseTemplate(t));
  return b;
}
// A finished design kept as a .sing file: its picture if the list gives one, and its name.
function fileTemplateCard(t) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tpl-card';
  b.dataset.template = t.id;
  const prev = document.createElement('span');
  prev.className = 'tpl-preview tpl-file';
  prev.setAttribute('aria-hidden', 'true');
  if (t.preview) { const img = document.createElement('img'); img.src = t.preview; img.alt = ''; img.loading = 'lazy'; prev.append(img); }
  const name = document.createElement('span');
  name.className = 'tpl-name';
  name.textContent = t.name;
  const meta = document.createElement('span');
  meta.className = 'tpl-meta';
  meta.textContent = t.description || [t.group, ...(t.tags || [])].join(' · ');
  b.append(prev, name, meta);
  b.addEventListener('click', () => chooseTemplate(t));
  return b;
}
function renderTemplates() {
  const groups = [...new Set(templateList.map((t) => t.group))];
  const bar = $('#templates-groups');
  bar.replaceChildren();
  for (const [g, label] of [['', 'All'], ...groups.map((x) => [x, x])]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('aria-pressed', String(templatesGroup === g));
    b.addEventListener('click', () => { templatesGroup = g; renderTemplates(); bar.querySelector('[aria-pressed="true"]')?.focus(); });
    bar.append(b);
  }
  const grid = $('#templates-grid');
  grid.replaceChildren();
  const blank = document.createElement('button');
  blank.type = 'button';
  blank.className = 'tpl-card tpl-blank';
  blank.dataset.template = '';
  const bp = document.createElement('span');
  bp.className = 'tpl-preview';
  bp.setAttribute('aria-hidden', 'true');
  const bn = document.createElement('span');
  bn.className = 'tpl-name';
  bn.textContent = 'Blank page';
  const bm = document.createElement('span');
  bm.className = 'tpl-meta';
  bm.textContent = 'Start from nothing';
  blank.append(bp, bn, bm);
  blank.addEventListener('click', () => chooseTemplate(null));
  grid.append(blank);
  for (const t of templateList) if (!templatesGroup || t.group === templatesGroup) grid.append(templateCard(t));
}
function openTemplates(from) {
  const dlg = $('#templates');
  templatesReturn = from || document.activeElement;
  loadFonts(new Set(templateList.flatMap((t) => [t.doc?.config.theme?.font, t.doc?.config.theme?.headingFont]).filter(Boolean)));
  renderTemplates();
  if (!dlg.open) dlg.showModal();
  dlg.querySelector('.tpl-card')?.focus();
}
// Business details that Start again can keep: who the business is and how to reach it.
const BUSINESS_DETAILS = ['name', 'abn', 'contact', 'location', 'hours', 'social', 'links', 'siteUrl', 'tier', 'provider', 'privacyUpdated', 'headerPhone', 'schemaType', 'forms', 'analytics'];
// Set while the Start again dialog's choice is being carried out.
let startingAgain = null;

// Replaces the page with a template (or a blank page). The page that was there is kept as a saved
// version first when it has anything on it, and Undo brings it back in one step. From Start again,
// the business details can be kept, and photos already added stay in the file to use again.
async function chooseTemplate(t) {
  endEdit(true);
  const dlg = $('#templates');
  if (dlg.open) dlg.close();
  const how = startingAgain || {};
  startingAgain = null;
  let next = t?.doc || null;
  if (t?.file) {
    try {
      say(`Opening the ${t.name} template…`);
      const out = await decodeSing(await fetchTemplateFile(t));
      const bytes = new Map([...out.assets].map(([k, v]) => [k, v.bytes]));
      await checkDocument(out.doc, bytes);
      for (const [k, v] of bytes) state.assets.set(k, v);
      next = out.doc;
    } catch (e) { return say(`Couldn't open the ${t.name} template: ${e.message}`, 'warn'); }
  }
  if (!pageIsEmpty(state.doc)) {
    state.history.push({ doc: structuredClone(state.doc), savedAt: Date.now(), label: 'Before starting again' });
    renderHistory();
  }
  const keep = how.keepDetails ? Object.fromEntries(BUSINESS_DETAILS.filter((k) => state.doc.config?.[k] !== undefined).map((k) => [k, structuredClone(state.doc.config[k])])) : null;
  const photos = (state.doc.assets || []).filter((a) => /^image\//.test(a.mime));
  const apply = (d) => {
    useTemplate(d, { doc: next || blankDocument() });
    if (keep) Object.assign(d.config, keep);
    if (how.fromStartAgain) for (const a of photos) if (!d.assets.some((x) => x.sha256 === a.sha256 || x.path === a.path)) d.assets.push(structuredClone(a));
  };
  const kept = keep ? ' Your business details are kept.' : '';
  if (!t) {
    commit(apply, `A blank page.${kept} Undo brings back what was here.`);
    state.blankStarted = false;
  } else {
    commit(apply, `Template: ${t.name}. Click any words to make them yours.${kept} Undo brings back what was here.`);
  }
  state.selected = { scene: 'hero', layer: null };
  state.fileName = t ? `${t.id}.sing` : 'my-site.sing';
  renderChrome();
  $('#stage').scrollTo?.({ top: 0 });
}

// Start again: a short confirm that says what goes and what stays, then a blank page or the
// template menu. The page is kept as a saved version and in Undo either way.
function openStartAgain(from) {
  endEdit(true);
  const dlg = $('#start-again-dialog');
  const c = state.doc.config || {};
  const details = [c.name, c.contact?.phone, c.contact?.email, c.location?.town].filter(Boolean);
  $('#keep-details-row').hidden = !details.length;
  $('#keep-details').checked = true;
  $('#keep-details-what').textContent = details.length ? ` (${details.join(', ')})` : '';
  dlg.returnTo = from || document.activeElement;
  dlg.returnValue = '';
  dlg.showModal();
  $('#start-template').focus();
}
function startAgainChosen() {
  const dlg = $('#start-again-dialog');
  const choice = dlg.returnValue;
  const keepDetails = !$('#keep-details-row').hidden && $('#keep-details').checked;
  if (choice === 'blank') { startingAgain = { fromStartAgain: true, keepDetails }; chooseTemplate(null); return; }
  if (choice === 'template') { startingAgain = { fromStartAgain: true, keepDetails }; openTemplates(dlg.returnTo); return; }
  dlg.returnTo?.focus?.();
}

// ---------- start ----------
async function start() {
  mods = await loadModules();
  const list = await loadTemplateList();
  templateList = list.templates;
  for (const n of list.notes) console.warn('Studio templates:', n);
  // A bad item in a shared library file is left out; say which, for whoever is editing it.
  for (const w of LIBRARY_WARNINGS) console.warn('Studio library:', w);
  layout = initLayout({ getDevice: () => state.device, onChange: () => requestAnimationFrame(placeStatus) });
  addEventListener('resize', () => requestAnimationFrame(placeStatus), { passive: true });
  let opened = false;
  try {
    const saved = await idbGet('current');
    // A browser copy from another version of the studio is kept aside, never opened half-way
    // or written over, and the studio starts afresh.
    let other = null;
    if (saved) { try { await decodeSing(saved); } catch (e) { if (e?.code === 'OTHER_VERSION') other = e; } }
    if (other) {
      await idbPut(`kept-${Date.now()}`, saved);
      state.keptNote = `${other.message.replace('This file was', 'Your last session was')} It's kept aside in this browser.`;
    } else if (saved) { await openBytes(saved, 'your last session'); opened = Boolean(state.doc); }
  } catch { /* no saved copy */ }
  // A new studio opens on a blank page. ?start=example (or <html data-start="example">)
  // opens the demo business site instead, as the browser checks and showcase do.
  const startOn = new URLSearchParams(location.search).get('start') || document.documentElement.dataset.start;
  if (!opened && startOn !== 'example') {
    state.doc = blankDocument();
    state.fileName = 'my-site.sing';
    render();
    say(state.keptNote || 'A blank page. Choose a template, or build it yourself from the left.', state.keptNote ? 'warn' : 'info');
    opened = true;
  }
  if (!opened) {
    const res = await fetch('./demo/business.json?v=30482f9');
    const config = await res.json();
    // The studio loads nothing from other servers, so remote demo photos are left out.
    if (config.hero && /^https?:/i.test(config.hero.image || '')) { delete config.hero.image; delete config.hero.credit; }
    state.doc = newDocument(config);
    // A demo page can open on a livelier look: <html data-start-presence="2">.
    const startAt = Number(document.documentElement.dataset.startPresence);
    if (Number.isInteger(startAt) && startAt >= 0 && startAt <= 3) state.doc.creative.presence = startAt;
    state.fileName = `${String(config.name || 'my-site').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.sing`;
    render();
    say('Click any words on the page to change them. Turn the Flair dial for a calmer or showier page.');
  }
  wire();
}

// ---------- preview: the site alone, as a visitor gets it ----------
// The panels, timeline and editing marks go away and the page fills the window at its real
// width, with links, scroll animations and motion live. Nothing here changes the work or the
// undo history. Esc or the small exit button puts the studio back as it was: the same mode,
// scene, selection and scroll position.
let previewCompact = 0;
function enterPreview() {
  if (state.preview || !state.doc) return;
  endEdit(true);
  const frame = $('.frame');
  state.preview = {
    stage: $('#stage').scrollTop, frame: frame.scrollTop, page: window.scrollY || 0,
    focus: document.activeElement,
  };
  document.body.dataset.preview = 'on';
  render();
  layout.refit();
  // A visitor arrives at the top of the page.
  frame.scrollTop = 0; $('#stage').scrollTop = 0; window.scrollTo?.(0, 0);
  const exit = $('#preview-exit');
  exit.hidden = false;
  exit.classList.toggle('compact', false);
  clearTimeout(previewCompact);
  // The label shows for a moment, then the button shrinks to a small cross until it's pointed at.
  previewCompact = setTimeout(() => exit.classList.toggle('compact', true), 2500);
  const site = $('#site');
  site.tabIndex = -1;
  site.focus({ preventScroll: true });
}

function exitPreview() {
  const was = state.preview;
  if (!was) return;
  clearTimeout(previewCompact);
  state.preview = null;
  document.body.dataset.preview = 'off';
  $('#preview-exit').hidden = true;
  $('#site').toggleAttribute('tabindex', false);
  render();
  layout.refit();
  // The page's size is worked out on the next frame; put the scroll back after it.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    $('.frame').scrollTop = was.frame; $('#stage').scrollTop = was.stage; window.scrollTo?.(0, was.page);
  }));
  const back = was.focus?.isConnected && !was.focus.closest('#site') ? was.focus : $('#preview');
  back.focus({ preventScroll: true });
  say('Back to editing');
}

// A link in preview goes where a visitor's would: in-page links scroll to their scene, and links
// to other places open in a new tab so the studio stays open.
function previewLink(e) {
  const a = e.target.closest('a[href]');
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute('href');
  if (href.startsWith('#')) {
    const id = href.slice(1);
    const to = id ? $('#site').querySelector(`#${CSS.escape(id)}`) : $('#site');
    to?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
  } else if (/^(https?:|mailto:|tel:)/i.test(href)) {
    window.open(href, '_blank', 'noopener');
  }
}

function wire() {
  const site = $('#site');
  site.addEventListener('click', (e) => {
    if (state.preview) { previewLink(e); return; }
    const t = e.target.closest('[data-edit]');
    if (e.target.closest('.handle')) return;
    // In Director a click picks the words (handles, and their settings on the right); a second
    // click, a double click, Enter or "Edit the words" types in them. Simple mode types at once.
    if (t && !t.classList.contains('editing') && state.mode === 'director' && t.dataset.motionId && !t.closest('.layer') && t.dataset.editType !== 'image') {
      e.preventDefault();
      if (state.selected.part === t.dataset.motionId && !state.partMoved) beginEdit(t); else selectPart(t);
      state.partMoved = false;
      return;
    }
    if (t && !t.classList.contains('editing')) { e.preventDefault(); beginEdit(t); return; }
    if (!t && e.target.closest('a')) e.preventDefault();
    // A click on the page itself, away from words and layers, selects its scene and lets go of
    // the selected layer.
    if (!t && !e.target.closest('.layer, .handle, a, button, input, select, textarea') && state.mode === 'director' && (state.selected.layer || state.selected.part)) {
      state.selected = { scene: sceneOf(e.target), layer: null };
      refreshSelection();
    }
  });
  site.addEventListener('keydown', (e) => {
    if (state.preview) return;
    const t = e.target;
    if (editing && t === editing.el) {
      if (e.key === 'Escape') { e.preventDefault(); endEdit(false); }
      else if (e.key === 'Enter' && (fieldRule(editing.path)?.type !== 'rich' || !e.shiftKey)) { e.preventDefault(); endEdit(true); }
      return;
    }
    if (state.mode === 'director' && t.matches?.('[data-edit]') && state.selected.part && t.dataset.motionId === state.selected.part) {
      const step = e.shiftKey ? 100 : 20;
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (moves[e.key]) { e.preventDefault(); nudgePart(t, ...moves[e.key]); return; }
    }
    if (t.matches?.('[data-edit]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); beginEdit(t); return; }
    if (state.mode === 'director' && t.classList?.contains('layer') && !t.classList.contains('auto')) {
      const step = e.shiftKey ? 5 : 1;
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (moves[e.key]) { e.preventDefault(); nudge(t, ...moves[e.key]); }
    }
  });
  const keepsEdit = (t) => t && (t === editing?.el || $('#context-bar').contains(t) || $('#word-panel').contains(t));
  site.addEventListener('focusout', (e) => { if (editing && e.target === editing.el && !keepsEdit(e.relatedTarget)) endEdit(true); });
  $('#word-panel').addEventListener('focusout', (e) => { if (editing && !keepsEdit(e.relatedTarget)) endEdit(true); });
  $('#word-panel').addEventListener('keydown', (e) => {
    if (!editing) return;
    if (e.key === 'Escape') { e.preventDefault(); const el = editing.el; endEdit(false); el.focus?.(); }
    else if (e.key === 'Enter' && e.target.tagName !== 'SELECT' && e.target.tagName !== 'BUTTON') { e.preventDefault(); endEdit(true); }
  });
  site.addEventListener('pointerdown', (e) => pressSite(e, e.target));
  watchHandles();
  site.addEventListener('dragover', (e) => e.preventDefault());

  $('#cb-done').addEventListener('click', () => endEdit(true));
  $('#blank-template').addEventListener('click', (e) => openTemplates(e.currentTarget));
  $('#blank-scratch').addEventListener('click', () => {
    state.blankStarted = true;
    state.mode = 'director';
    state.selected = { scene: 'hero', layer: null };
    render();
    $('[data-mode-btn="director"]').focus();
    say('Director mode: add words, shapes, pictures and fills from the left and right drawers');
  });
  $('#templates').addEventListener('close', () => { setTimeout(() => { startingAgain = null; }, 0); templatesReturn?.focus?.(); templatesReturn = null; });
  // Buttons in the bar keep the cursor in the words (some browsers would end the edit).
  $('#context-bar').addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  fillFontSelect($('#cb-font'), 'Theme font');
  $('#cb-font').addEventListener('change', (e) => styleField({ font: e.target.value || undefined }));
  $('#cb-size').addEventListener('change', (e) => styleField({ size: e.target.value === '' ? undefined : Math.round(Number(e.target.value)) }));
  for (const b of $$('[data-align]', $('#cb-style'))) b.addEventListener('click', () => styleField({ align: editing?.style.align === b.dataset.align ? undefined : b.dataset.align }));
  $('#cb-bold').addEventListener('click', () => styleField({ weight: (editing?.style.weight || 0) >= 700 ? undefined : 700 }));
  $('#cb-italic').addEventListener('click', () => styleField({ italic: editing?.style.italic ? undefined : true }));
  $('#cb-underline').addEventListener('click', () => styleField({ underline: editing?.style.underline ? undefined : true }));
  $('#cb-3d').addEventListener('change', (e) => text3dField(e.target.value));
  $('#cb-clear').addEventListener('click', () => styleField({ font: undefined, size: undefined, align: undefined, weight: undefined, italic: undefined, underline: undefined }));
  fillAnimateSelect();
  $('#cb-animate').addEventListener('change', (e) => { const v = e.target.value; if (v !== '__auto') animateField(v, $('#cb-split').value); });
  $('#cb-split').addEventListener('change', (e) => {
    const { own, auto } = fieldCue();
    const cue = own || auto;
    if (cue) animateField(cue.preset, e.target.value);
  });
  if (!mods.library.splits.includes('graphemes')) $('#cb-split option[value="graphemes"]').remove();
  $('#asset-photo-input').addEventListener('change', async (e) => { await addPictureLayer(e.target.files[0]); e.target.value = ''; });
  $('#font-input').addEventListener('change', async (e) => { await addFontFile(e.target.files[0]); e.target.value = ''; });
  $('#stage').addEventListener('scroll', () => { if (editing) place($('#context-bar'), editing.el); }, { passive: true });

  $('#presence').addEventListener('input', (e) => commit((d) => { d.creative.presence = Number(e.target.value); }, `Flair: ${PRESENCE[Number(e.target.value)].name}`));
  for (const b of $$('[data-mode-btn]')) b.addEventListener('click', () => { endEdit(true); state.mode = b.dataset.modeBtn; render(); });
  // Drawer tabs: a click picks one; the arrow keys move between them, as tabs do.
  for (const side of ['left', 'right']) {
    const tabs = $$(`[data-${side}-tab]`);
    for (const b of tabs) {
      b.addEventListener('click', () => showTab(side, b.dataset[`${side}Tab`]));
      b.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next = tabs[(tabs.indexOf(b) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        showTab(side, next.dataset[`${side}Tab`]);
        next.focus();
      });
    }
  }
  $('#theme-browse').addEventListener('toggle', renderLookThemes);
  $('#wp-scene').addEventListener('click', () => { endEdit(true); state.rightTab = 'edit'; refreshSelection(); $('#scene-tools h3')?.focus?.(); });
  for (const b of $$('[data-device-btn]')) b.addEventListener('click', () => { state.device = b.dataset.deviceBtn; renderChrome(); layout.refit(true); });
  $('#status').addEventListener('click', () => { clearTimeout(sayTimer); $('#status').classList.add('gone'); });
  $('#undo').addEventListener('click', undo);
  $('#start-again').addEventListener('click', (e) => openStartAgain(e.currentTarget));
  $('#start-again-dialog').addEventListener('close', startAgainChosen);
  $('#redo').addEventListener('click', redo);
  $('#save').addEventListener('click', saveFile);
  $('#open').addEventListener('click', () => $('#file-input').click());
  $('#file-input').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) await openBytes(new Uint8Array(await f.arrayBuffer()), f.name); e.target.value = ''; });
  $('#photo-input').addEventListener('change', async (e) => { await addPhoto(e.target.files[0]); e.target.value = ''; });
  $('#reduced').addEventListener('change', (e) => { state.forceReduced = e.target.checked; render(); });
  $('#tl-scrub').addEventListener('input', (e) => scrubTo(Number(e.target.value)));
  $('#tl-play').addEventListener('click', playScene);
  // A scene's exit effects play only when asked: here, or later from a broadcast deck.
  $('#tl-exit').addEventListener('click', () => {
    const id = state.selected.scene, tl = state.timelines?.get(id);
    if (reduced()) return say(stillReason(), 'warn');
    if (!tl?.exit?.()) say('Nothing in this scene is set to exit yet.', 'warn');
  });
  $('#replay').addEventListener('click', replayAll);
  $('#preview').addEventListener('click', enterPreview);
  $('#preview-exit').addEventListener('click', exitPreview);
  $('#open-director').addEventListener('click', () => { endEdit(true); state.mode = 'director'; render(); $('[data-mode-btn="director"]').focus(); say('Director mode: Add on the left has the library; pick anything on the page to edit it on the right'); });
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
  $('#look-theme').addEventListener('change', (e) => {
    const th = THEMES[e.target.value];
    if (!th) return renderLook();
    commit((d) => applyTheme(d, th), `Theme: ${th.label}. Every theme passes the readability checks.`);
  });
  media.addEventListener?.('change', render);

  // Drop a .sing file anywhere to open it.
  addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file')) e.preventDefault(); });
  addEventListener('drop', async (e) => {
    if (state.preview) { e.preventDefault(); return; }
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    if (/\.sing$/i.test(f.name)) await openBytes(new Uint8Array(await f.arrayBuffer()), f.name);
    else await addPhoto(f);
  });
  addEventListener('keydown', (e) => {
    if (state.preview) {
      // Esc leaves preview. Undo and redo wait until then, so nothing changes the work meanwhile.
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.preventDefault(); exitPreview(); }
      else if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) e.preventDefault();
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || editing) return;
    if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (e.key.toLowerCase() === 's') { e.preventDefault(); saveFile(); }
  });
}

start().catch((e) => say(`The studio couldn't start: ${e.message}`, 'warn'));
