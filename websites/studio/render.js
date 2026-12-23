// Draws the client's site inside the studio from the document. It mirrors the template's
// structure (header, hero, about, services, contact) closely enough to edit on, and marks
// every editable field with data-edit, the same paths the Astro templates use.
//
// Everything is built with DOM calls and textContent, never innerHTML, so text a client types
// (or text inside an opened .sing file) can't become markup.

import { presenceLayers, LAYER_KINDS, motionId } from './model.js?v=25f13b7';
import { FONTS } from './lib/fonts.js?v=25f13b7';
import { onColour } from './lib/color.js?v=25f13b7';
import { ICONS, SHAPES, BACKGROUNDS } from './library.js?v=25f13b7';

// A text style becomes CSS custom properties plus one data attribute per setting, so a style
// only changes what it sets (site.css reads them). CSSOM only: no style attributes or markup.
const TX = { font: '--tx-font', size: '--tx-size', align: '--tx-align', weight: '--tx-weight', italic: '--tx-style', underline: '--tx-deco' };
export function applyTypography(el, t) {
  if (!el) return;
  for (const [k, prop] of Object.entries(TX)) { el.style.removeProperty(prop); el.removeAttribute(`data-tx-${k}`); }
  if (!t) return;
  const set = (k, v) => { el.style.setProperty(TX[k], v); el.setAttribute(`data-tx-${k}`, ''); };
  if (t.font && FONTS[t.font]) set('font', FONTS[t.font].stack);
  if (Number.isInteger(t.size)) set('size', `${t.size}px`);
  if (t.align) set('align', t.align);
  if (Number.isInteger(t.weight)) set('weight', String(t.weight));
  if (t.italic) set('italic', 'italic');
  if (t.underline) set('underline', 'underline');
}

export function applyTransform(el, tr) {
  el.style.setProperty('--rot', `${tr?.rotation || 0}deg`);
  el.style.setProperty('--skx', `${tr?.skewX || 0}deg`);
  el.style.setProperty('--sky', `${tr?.skewY || 0}deg`);
}

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k);
  return el;
}

// An editable field: its template path, and a motion ID when it can carry a cue.
const ed = (path, type = 'text') => ({ 'data-edit': path, 'data-edit-type': type, 'data-motion-id': motionId(path) });

export function renderSite(root, doc, { assetUrl, level }) {
  const c = doc.config;
  const t = c.theme || {};
  root.replaceChildren();
  root.className = 'site';
  root.dataset.presence = String(level);
  const vars = { '--brand': t.brand, '--ink': t.text, '--paper': t.background, '--accent': t.accent || t.brand, '--theme-ink': t.text, '--theme-paper': t.background };
  for (const [k, v] of Object.entries(vars)) if (/^#[0-9a-f]{6}$/i.test(v || '')) root.style.setProperty(k, v);
  // Words on a brand-coloured background use the same colour as the site's buttons do.
  try { root.style.setProperty('--on-brand', onColour(t.brand)); } catch { /* theme still being typed */ }
  // The theme's fonts, as the built site would use them.
  root.style.setProperty('--font-body', (FONTS[t.font] || FONTS.sans).stack);
  root.style.setProperty('--font-head', (FONTS[t.headingFont || t.font] || FONTS.sans).stack);

  const initials = String(c.name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  root.append(h('header', { class: 'site-header' },
    h('a', { class: 'brand', href: '#hero' }, h('span', { class: 'mark', 'aria-hidden': 'true', text: initials }), h('span', { ...ed('name'), text: c.name || '' })),
    h('nav', { 'aria-label': 'Main' }, h('ul', {}, ...[['About', '#about'], ['Services', '#services'], ['Contact', '#contact']].map(([l, href]) => h('li', {}, h('a', { href, text: l }))))),
    h('a', { class: 'button', href: '#contact', ...ed('cta'), text: c.cta || 'Get in touch' }),
  ));

  // Hero: a backdrop (photo, shader canvas or plain colour), then the words, then layers.
  const hero = c.hero || {};
  const photo = hero.image ? assetUrl(hero.image) : null;
  const heroEl = h('section', { class: 'scene hero', id: 'hero', 'data-scene': 'hero', 'aria-label': 'Introduction' },
    h('div', { class: 'backdrop', 'aria-hidden': 'true' },
      photo ? h('img', { class: 'photo', src: photo, alt: '' }) : h('div', { class: 'photo empty' }),
      h('div', { class: 'material-host' }, h('canvas', { class: 'material', 'aria-hidden': 'true' })),
      h('div', { class: 'letterbox top' }), h('div', { class: 'letterbox bottom' })),
    h('div', { class: 'hero-copy' },
      h('p', { class: 'eyebrow', ...ed('hero.eyebrow'), text: hero.eyebrow || '' }),
      h('h1', { ...ed('hero.heading'), text: hero.heading || c.name || '' }),
      h('p', { class: 'lede', ...ed('tagline'), text: c.tagline || '' }),
      h('p', {}, h('a', { class: 'button big', href: '#contact', ...ed('cta'), text: c.cta || 'Get in touch' }))),
    h('button', { type: 'button', class: 'photo-slot', 'data-edit': 'hero.image', 'data-edit-type': 'image' },
      photo ? 'Change main photo' : 'Add main photo'),
    h('div', { class: 'layers' }));
  root.append(heroEl);

  const about = c.about || {};
  root.append(h('section', { class: 'scene', id: 'about', 'data-scene': 'about' },
    h('div', { class: 'wrap' },
      h('h2', { ...ed('about.heading'), text: about.heading || `About ${c.name || ''}` }),
      ...(about.body || []).map((p, i) => h('p', { ...ed(`about.body.${i}`, 'rich'), text: p }))),
    h('div', { class: 'layers' })));

  root.append(h('section', { class: 'scene alt', id: 'services', 'data-scene': 'services' },
    h('div', { class: 'wrap' },
      h('h2', { text: 'Services' }),
      h('p', { class: 'intro', ...ed('servicesIntro'), text: c.servicesIntro || '' }),
      h('div', { class: 'cards' }, ...(c.services || []).map((s, i) => h('article', { class: `card${s.featured ? ' featured' : ''}` },
        h('h3', { ...ed(`services.${i}.title`), text: s.title || '' }),
        h('p', { ...ed(`services.${i}.body`, 'rich'), text: s.body || '' }),
        s.price ? h('p', { class: 'price', ...ed(`services.${i}.price`), text: s.price }) : null)))),
    h('div', { class: 'layers' })));

  const ct = c.contact || {};
  root.append(h('section', { class: 'scene', id: 'contact', 'data-scene': 'contact' },
    h('div', { class: 'wrap' },
      h('h2', { text: 'Contact' }),
      h('p', { class: 'intro', ...ed('contactIntro'), text: c.contactIntro || '' }),
      h('ul', { class: 'contact-list' },
        h('li', {}, 'Email: ', h('span', { ...ed('contact.email'), text: ct.email || '' })),
        ct.phone ? h('li', {}, 'Phone: ', h('span', { ...ed('contact.phone'), text: ct.phone })) : null,
        h('li', {}, 'Town: ', h('span', { ...ed('location.town'), text: c.location?.town || '' })))),
    h('div', { class: 'layers' })));

  root.append(h('footer', { class: 'site-footer' }, h('p', { text: `${c.name || ''}${c.abn ? ` · ABN ${c.abn}` : ''}` })));

  for (const sceneId of Object.keys(doc.creative?.scenes || {})) {
    const host = root.querySelector(`[data-scene="${CSS.escape(sceneId)}"] .layers`);
    if (!host) continue;
    // The scene's background preset (not the hero, which has its photo or backdrop).
    const bg = doc.creative.scenes[sceneId].background?.preset;
    const sceneBox = host.closest('[data-scene]');
    if (bg && sceneId !== 'hero' && Object.hasOwn(BACKGROUNDS, bg)) {
      sceneBox.dataset.bg = bg;
      if (BACKGROUNDS[bg].dark) sceneBox.dataset.bgDark = '';
    }
    const own = doc.creative.scenes[sceneId].layers || [];
    const auto = sceneId === 'hero' ? presenceLayers(level, doc) : [];
    for (const layer of [...auto, ...own]) host.append(renderLayer(layer, sceneId));
    // Whole-field text styles for the scene's own words.
    const sceneEl = host.closest('[data-scene]');
    for (const [target, style] of Object.entries(doc.creative.scenes[sceneId].textStyles || {})) {
      const el = [...sceneEl.querySelectorAll('[data-motion-id]')].find((e) => e.dataset.motionId === target);
      if (el && !el.closest('.layer')) applyTypography(el, style);
    }
  }
  return root;
}

export function renderLayer(layer, sceneId) {
  const c = layer.content || {};
  const kind = c.kind;
  if (kind === 'asset') {
    // An empty host; app.js mounts the studio-lab/assets piece into it after rendering.
    const el = h('div', { class: `layer layer-asset asset-${c.assetId}`, 'data-layer': layer.id, 'data-scene-of': sceneId, 'data-asset': c.assetId },
      h('div', { class: 'asset-host' }));
    const g = layer.base || { x: 0, y: 0, w: 3000, h: 3000 };
    for (const k of ['x', 'y', 'w', 'h']) el.style.setProperty(`--${k}`, `${g[k] / 100}%`);
    el.style.setProperty('--z', String(g.z ?? 1));
    applyTransform(el, layer.transform);
    if (layer.typography) applyTypography(el, layer.typography);
    return el;
  }
  const g = layer.base || LAYER_KINDS[kind]?.base || { x: 0, y: 0, w: 3000, h: 1000 };
  const el = h('div', {
    class: `layer layer-${kind}${layer.auto ? ' auto' : ''}`,
    'data-layer': layer.id, 'data-scene-of': sceneId,
    'aria-label': layer.auto ? null : `${LAYER_KINDS[kind]?.label || 'Layer'}`,
  });
  el.style.setProperty('--x', `${g.x / 100}%`);
  el.style.setProperty('--y', `${g.y / 100}%`);
  el.style.setProperty('--w', `${g.w / 100}%`);
  el.style.setProperty('--h', `${g.h / 100}%`);
  el.style.setProperty('--z', String(g.z ?? 1));
  const mid = { 'data-motion-id': `layer-${layer.id}` };
  if (kind === 'title') el.append(h('p', { class: 'fit', ...mid, text: c.text || '' }));
  else if (kind === 'lowerThird') el.append(h('div', { class: 'lt-bar' }, h('p', { class: 'lt-name', ...mid, text: c.title || '' }), h('span', { text: c.subtitle || '' })));
  else if (kind === 'ticker') {
    // The moving copy is decorative; the full text is there once for screen readers.
    el.append(h('p', { class: 'vh', text: c.text || '' }),
      h('div', { class: 'tk-track', 'aria-hidden': 'true' }, h('span', { text: c.text || '' }), h('span', { text: c.text || '' })));
    el.querySelector('.tk-track').style.setProperty('--chars', String((c.text || '').length || 1));
  } else if (kind === 'bug') el.append(h('p', { ...mid, text: c.text || '' }));
  else if (kind === 'countdown') el.append(h('p', { class: 'cd-label', ...mid, text: c.label || '' }), h('p', { class: 'cd-time', 'data-countdown': c.to || '', text: countdownText(c.to) }));
  else if (kind === 'scoreboard') {
    el.append(h('div', { class: 'sb', ...mid },
      h('span', { class: 'sb-team', text: c.home || '' }), h('b', { class: 'sb-score', text: c.homeScore || '' }),
      h('span', { class: 'sb-sep', 'aria-hidden': 'true', text: '\u2013' }),
      h('b', { class: 'sb-score', text: c.awayScore || '' }), h('span', { class: 'sb-team', text: c.away || '' })));
  } else if (kind === 'breaking') el.append(h('div', { class: 'brk' }, h('b', { class: 'brk-label', text: c.label || '' }), h('p', { class: 'brk-text', ...mid, text: c.text || '' })));
  else if (kind === 'clock') el.append(h('p', { class: 'clk-label', ...mid, text: c.label || '' }), h('p', { class: 'clk-time', 'data-clock': '', text: clockText() }));
  else if (kind === 'social') el.append(h('p', { class: 'soc', ...mid }, h('span', { class: 'soc-mark', 'aria-hidden': 'true', text: '\u25CF' }), h('span', { text: c.handle || '' })));
  else if (kind === 'icon') {
    const label = (c.label || '').trim();
    // A symbol with a description is a picture for screen readers; without one it's decoration.
    el.append(h('p', { class: 'fit glyph', ...mid, role: label ? 'img' : null, 'aria-label': label || null, 'aria-hidden': label ? null : 'true', text: ICONS.has(c.glyph) ? c.glyph : '' }));
    if (!label) el.removeAttribute('aria-label');
  } else if (kind === 'shape') {
    el.removeAttribute('aria-label');
    el.append(h('div', { class: 'shape-stage', ...mid, 'aria-hidden': 'true' }, buildShape(Object.hasOwn(SHAPES, c.shape) ? c.shape : 'pyramid')));
  }
  applyTransform(el, layer.transform);
  if (layer.typography) {
    applyTypography(el, layer.typography);
    for (const t of el.querySelectorAll('[data-motion-id], .tk-track')) applyTypography(t, layer.typography);
  }
  return el;
}

export function countdownText(to, now = Date.now()) {
  const t = Date.parse(to || '');
  if (!Number.isFinite(t)) return 'Set a date';
  let s = Math.max(0, Math.floor((t - now) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const hr = Math.floor(s / 3600); s -= hr * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d}d ${pad(hr)}:${pad(m)}:${pad(s)}`;
}

export function clockText(now = new Date()) {
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ---------- 3D shapes from CSS faces ----------
// Each face is a box sized in units of --s (set in site.css from the layer's size), placed with
// a fixed transform from this table. Nothing here comes from the document but the shape's name.
const S = (n) => `calc(var(--s) * ${n})`;
function face(f) {
  const el = document.createElement('i');
  el.className = `face ${f.cls || ''}`.trim();
  el.style.setProperty('width', S(f.w));
  el.style.setProperty('height', S(f.h));
  el.style.setProperty('left', `calc(50% - ${S(f.w / 2)})`);
  el.style.setProperty('top', `calc(50% + ${S(f.y)})`);
  el.style.setProperty('transform-origin', f.origin || '50% 50%');
  el.style.setProperty('transform', f.t);
  el.style.setProperty('--shade', String(f.shade ?? 0));
  return el;
}
const cube = (c, yc, turn = 0) => [
  ['rotateY(0deg)', 0.15], ['rotateY(180deg)', -0.25], ['rotateY(90deg)', -0.05], ['rotateY(-90deg)', 0.05], ['rotateX(90deg)', 0.3], ['rotateX(-90deg)', -0.35],
].map(([r, shade]) => ({ w: c, h: c, y: yc - c / 2, t: `rotateY(${turn}deg) ${r} translateZ(${S(c / 2)})`, shade, cls: 'flat' }));
const SHAPE_FACES = {
  pyramid: () => [
    ...[0, 1, 2, 3].map((k) => ({ w: 1, h: 1.118, y: 0.5 - 1.118, origin: '50% 100%', t: `rotateY(${k * 90}deg) translateZ(${S(0.5)}) rotateX(26.57deg)`, cls: 'tri-up', shade: [0.2, -0.05, -0.25, 0.05][k] })),
    { w: 1, h: 1, y: -0.5, t: `translateY(${S(0.5)}) rotateX(90deg)`, cls: 'flat', shade: -0.4 },
  ],
  diamond: () => [
    ...[0, 1, 2, 3].map((k) => ({ w: 1, h: 0.86, y: -0.86, origin: '50% 100%', t: `rotateY(${k * 90}deg) translateZ(${S(0.5)}) rotateX(35.5deg)`, cls: 'tri-up', shade: [0.3, 0.05, -0.15, 0.15][k] })),
    ...[0, 1, 2, 3].map((k) => ({ w: 1, h: 0.86, y: 0, origin: '50% 0%', t: `rotateY(${k * 90}deg) translateZ(${S(0.5)}) rotateX(-35.5deg)`, cls: 'tri-down', shade: [-0.1, -0.3, -0.45, -0.2][k] })),
  ],
  hexprism: () => [
    ...[0, 1, 2, 3, 4, 5].map((k) => ({ w: 0.577, h: 1.2, y: -0.6, t: `rotateY(${k * 60}deg) translateZ(${S(0.5)})`, cls: 'flat', shade: [0.15, 0, -0.2, -0.3, -0.15, 0.05][k] })),
    { w: 1.155, h: 1, y: -0.5, t: `translateY(${S(-0.6)}) rotateX(90deg)`, cls: 'hex', shade: 0.35 },
    { w: 1.155, h: 1, y: -0.5, t: `translateY(${S(0.6)}) rotateX(90deg)`, cls: 'hex', shade: -0.4 },
  ],
  coin: () => [
    { w: 1, h: 1, y: -0.5, t: `translateZ(${S(0.08)})`, cls: 'disc', shade: 0.15 },
    { w: 1, h: 1, y: -0.5, t: `rotateY(180deg) translateZ(${S(0.08)})`, cls: 'disc', shade: -0.1 },
    ...Array.from({ length: 16 }, (_, k) => ({ w: 0.2, h: 0.16, y: -0.08, t: `rotateZ(${k * 22.5}deg) translateY(${S(-0.5)}) rotateX(90deg)`, cls: 'flat', shade: -0.35 })),
  ],
  tower: () => [...cube(0.6, 0.35), ...cube(0.45, -0.175, 25), ...cube(0.3, -0.55, 50)],
  star: () => [-0.06, -0.03, 0, 0.03, 0.06].map((z, i) => ({ w: 1, h: 1, y: -0.5, t: `translateZ(${S(z)})`, cls: 'star', shade: i === 4 ? 0.2 : i === 0 ? 0 : -0.35 })),
};
export function buildShape(name) {
  const box = document.createElement('div');
  box.className = `shape3d shape-${name}`;
  for (const f of SHAPE_FACES[name]()) box.append(face(f));
  return box;
}
