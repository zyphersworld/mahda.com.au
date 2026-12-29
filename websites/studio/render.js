// Draws the client's site inside the studio from the document. It mirrors the template's
// structure (header, hero, about, services, contact) closely enough to edit on, and marks
// every editable field with data-edit, the same paths the Astro templates use.
//
// Everything is built with DOM calls and textContent, never innerHTML, so text a client types
// (or text inside an opened .sing file) can't become markup.

import { presenceLayers, LAYER_KINDS, motionId } from './model.js?v=f0e6095';
import { FONTS } from './lib/fonts.js?v=f0e6095';
import { fontStack } from './fonts.js?v=f0e6095';
import { countdownText, clockText } from './clock.js?v=f0e6095';
export { countdownText, clockText };

// The config being drawn, so a text style can name a font carried in the file.
let drawing = null;
import { onColour, contrast, mix } from './lib/color.js?v=f0e6095';
import { ICONS, SHAPES, BACKGROUNDS, SHAPE_FACE_DATA } from './library.js?v=f0e6095';
import { faceTransform, LOOK } from './library/check.js?v=f0e6095';
import { drawnScenes, sceneLabel, isBuiltIn, layerShown, isBlank, sceneKeepsLayout, sceneButton } from './scenes.js?v=f0e6095';

// A text style becomes CSS custom properties plus one data attribute per setting, so a style
// only changes what it sets (site.css reads them). CSSOM only: no style attributes or markup.
const TX = { font: '--tx-font', size: '--tx-size', align: '--tx-align', weight: '--tx-weight', italic: '--tx-style', underline: '--tx-deco' };
export function applyTypography(el, t) {
  if (!el) return;
  for (const [k, prop] of Object.entries(TX)) { el.style.removeProperty(prop); el.removeAttribute(`data-tx-${k}`); }
  if (!t) return;
  const set = (k, v) => { el.style.setProperty(TX[k], v); el.setAttribute(`data-tx-${k}`, ''); };
  if (t.font && (FONTS[t.font] || /^file-/.test(t.font))) set('font', fontStack(t.font, drawing));
  if (Number.isInteger(t.size)) set('size', `${t.size}px`);
  if (t.align) set('align', t.align);
  if (Number.isInteger(t.weight)) set('weight', String(t.weight));
  if (t.italic) set('italic', 'italic');
  if (t.underline) set('underline', 'underline');
}

export function applyTransform(el, tr, tilt) {
  el.style.setProperty('--rot', `${tr?.rotation || 0}deg`);
  el.style.setProperty('--skx', `${tr?.skewX || 0}deg`);
  el.style.setProperty('--sky', `${tr?.skewY || 0}deg`);
  el.style.setProperty('--tx', `${tilt?.x || 0}deg`);
  el.style.setProperty('--ty', `${tilt?.y || 0}deg`);
}

// ---------- 3D text ----------
// Light from one side; the extrusion runs the other way. Solid text uses stacked text shadows,
// which every word inherits, so word-by-word motion still works. Textured text paints the face
// with the texture's gradient and builds the sides from a few doubling drop shadows (at most five
// filter passes for 24 px), so it stays light on a slow laptop or phone.
const LIGHT_DIR = { 'top-left': [1, 1], top: [0, 1], 'top-right': [-1, 1], left: [1, 0.35], right: [-1, 0.35] };
// A texture's face may only be CSS gradients: no url(), no other CSS.
const SAFE_FACE = /^(?:\s*,?\s*(?:repeating-)?(?:linear|radial|conic)-gradient\((?:[#%.\w\s,+-]|\((?:[#%.\w\s,+-])*\))*\))+\s*$/;
let TEXTURES = {};
export function setTextures(t) { TEXTURES = t && typeof t === 'object' ? t : {}; }
export function textureOf(id) {
  const tx = id && Object.hasOwn(TEXTURES, id) ? TEXTURES[id] : null;
  if (!tx || typeof tx.face !== 'string' || !SAFE_FACE.test(tx.face) || /url\s*\(/i.test(tx.face)) return null;
  // The sides are one colour (they're drawn as shadows): the side's first #rrggbb, or the face's.
  const hex = (v) => { const m = typeof v === 'string' && v.match(/#([0-9a-f]{6})(?:[0-9a-f]{2})?(?![0-9a-f])/i); return m ? `#${m[1]}` : null; };
  return { ...tx, side: hex(tx.side) || hex(tx.face) || null };
}
export function applyPlace(el, p) {
  for (const k of ['--pdx', '--pdy', '--pw', '--prot']) el.style.removeProperty(k);
  if (!p) { delete el.dataset.place; delete el.dataset.placeW; return; }
  el.dataset.place = '';
  el.style.setProperty('--pdx', String(p.dx || 0));
  el.style.setProperty('--pdy', String(p.dy || 0));
  el.style.setProperty('--prot', String(p.rot || 0));
  if (p.w) { el.style.setProperty('--pw', String(p.w)); el.dataset.placeW = ''; } else delete el.dataset.placeW;
}
export function applyText3d(el, t) {
  if (!el) return;
  el.classList.remove('text3d');
  for (const p of ['--x3', '--x3-face', '--x3-filter']) el.style.removeProperty(p);
  el.removeAttribute('data-x3-face');
  if (!t || !t.depth) return;
  const [dx, dy] = LIGHT_DIR[t.light] || LIGHT_DIR['top-left'];
  const depth = Math.max(1, Math.min(24, t.depth)), bevel = Math.max(0, Math.min(4, t.bevel || 0));
  const tex = textureOf(t.texture);
  const side = /^#[0-9a-f]{6}$/i.test(t.side || '') ? t.side : (tex && /^#[0-9a-f]{6}$/i.test(tex.side || '') ? tex.side : null);
  const sideCol = side || 'color-mix(in srgb, currentColor 55%, #000)';
  const px = (n) => `${Math.round(n * 10) / 10}px`;
  el.classList.add('text3d');
  if (!tex) {
    const steps = Math.min(depth, 12), step = depth / steps, parts = [];
    if (bevel) parts.push(`${px(-dx * bevel / 2)} ${px(-dy * bevel / 2)} 0 rgba(255,255,255,.55)`, `${px(dx * bevel / 2)} ${px(dy * bevel / 2)} 0 color-mix(in srgb, ${sideCol} 70%, #fff)`);
    for (let i = 1; i <= steps; i++) parts.push(`${px(dx * step * i)} ${px(dy * step * i)} 0 color-mix(in srgb, ${sideCol}, #000 ${Math.round((i / steps) * 35)}%)`);
    parts.push(`${px(dx * depth + 2)} ${px(dy * depth + 4)} ${px(depth / 2 + 4)} rgba(0,0,0,.35)`);
    el.style.setProperty('--x3', parts.join(', '));
    return;
  }
  // Doubling shadows: 1, 2, 4, 8, 16 px together cover any depth up to 31 px with no gaps.
  const filters = [];
  if (bevel) filters.push(`drop-shadow(${px(-dx * bevel / 2)} ${px(-dy * bevel / 2)} 0 rgba(255,255,255,.6))`);
  let left = depth;
  for (let d = 1; left > 0 && filters.length < 6; d *= 2) { const s = Math.min(d, left); filters.push(`drop-shadow(${px(dx * s)} ${px(dy * s)} 0 ${sideCol})`); left -= s; }
  filters.push(`drop-shadow(${px(dx * depth + 2)} ${px(dy * depth + 4)} ${px(depth / 2 + 3)} rgba(0,0,0,.35))`);
  el.dataset.x3Face = t.texture;
  el.style.setProperty('--x3-face', tex.face);
  el.style.setProperty('--x3-filter', filters.join(' '));
}
// Layers with words or a symbol can be 3D text; shapes and library pieces can't.
export function canText3d(layer) {
  const k = layer?.content?.kind;
  return Boolean(k) && k !== 'shape' && k !== 'asset' && !(k === 'icon' && layer.content.glyph === 'au-aboriginal');
}

// Layers whose content has a shape of its own can be fitted to their box in four ways.
export function canFit(layer) {
  const c = layer?.content || {};
  return c.kind === 'icon' || c.kind === 'shape' || (c.kind === 'asset' && c.assetId === 'media-image');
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

// The menu: About, the services heading and Contact, each only when its section is on the page.
// With the services cards removed, the services heading points at the first scene added in their
// place (a design that shows its range as its own scenes).
export function navLinks(doc) {
  const c = doc.config, shown = drawnScenes(doc);
  const services = shown.includes('services') ? 'services' : shown.find((id) => !isBuiltIn(id));
  return [['About', 'about'], [c.servicesHeading || 'Services', services], [c.contactHeading || 'Contact', 'contact']]
    .filter(([, id]) => id && shown.includes(id)).map(([l, id]) => [l, `#${id}`]);
}

const DAY_NAMES = { Mo: 'Monday', Tu: 'Tuesday', We: 'Wednesday', Th: 'Thursday', Fr: 'Friday', Sa: 'Saturday', Su: 'Sunday' };
const dayRange = (days) => (days.length === 1 ? DAY_NAMES[days[0]] : `${DAY_NAMES[days[0]]} to ${DAY_NAMES[days[days.length - 1]]}`);
function time12(t) {
  const [hr, m] = String(t || '').split(':').map(Number);
  if (!Number.isFinite(hr)) return '';
  const h12 = hr % 12 || 12, suffix = hr >= 12 ? 'pm' : 'am';
  return m ? `${h12}:${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`;
}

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
  // The hero's words are white, so its base colour is the brand shaded until white reads on it
  // at 7:1 (AAA): a pale brand (a night theme's sky blue, a gig poster's amber) gets a deep shade.
  root.style.removeProperty('--hero-base');
  try {
    let pct = 85;
    while (pct > 10 && contrast(mix(t.brand, pct, '#0b0d10'), '#ffffff') < 7) pct -= 5;
    root.style.setProperty('--hero-base', mix(t.brand, pct, '#0b0d10'));
  } catch { /* theme still being typed */ }
  // The theme's fonts, as the built site would use them.
  drawing = c;
  root.style.setProperty('--font-body', fontStack(t.font, c));
  root.style.setProperty('--font-head', fontStack(t.headingFont || t.font, c));
  applyLook(root, c.look);

  const blank = isBlank(doc);
  root.classList.toggle('blank', blank);
  const initials = String(c.name || '?').split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w) && !/^(and|the|of)$/i.test(w)).map((w) => [...w][0]).join('').slice(0, 2).toUpperCase() || '?';
  if (!blank) root.append(h('header', { class: 'site-header' },
    h('a', { class: 'brand', href: '#hero' }, h('span', { class: 'mark', 'aria-hidden': 'true', text: initials }), h('span', { ...ed('name'), text: c.name || '' })),
    h('nav', { 'aria-label': 'Main' }, h('ul', {}, ...navLinks(doc).map(([l, href]) => h('li', {}, h('a', { href, text: l }))))),
    h('a', { class: 'button', href: '#contact', ...ed('cta'), text: c.cta || 'Get in touch' }),
  ));

  // A map link, checked here once: the hero and the contact section both offer directions.
  const loc = c.location || {};
  const maps = /^https:\/\/[^\s"'<>]+$/.test(loc.mapsUrl || '') ? loc.mapsUrl : null;

  // Hero: a backdrop (photo, shader canvas or plain colour), then the words, then layers.
  const hero = c.hero || {};
  const photo = hero.image ? assetUrl(hero.image) : null;
  const backdrop = h('div', { class: 'backdrop', 'aria-hidden': 'true' },
    photo ? h('img', { class: 'photo', src: photo, alt: '' }) : h('div', { class: 'photo empty' }),
    h('div', { class: 'material-host' }, h('canvas', { class: 'material', 'aria-hidden': 'true' })),
    h('div', { class: 'letterbox top' }), h('div', { class: 'letterbox bottom' }));
  // A blank page's first scene is a canvas: its backdrop and layers, no words of its own.
  const heroEl = blank
    ? h('section', { class: 'scene hero canvas', id: 'hero', 'data-scene': 'hero', 'aria-label': sceneLabel(doc, 'hero') }, backdrop, h('div', { class: 'layers' }))
    : h('section', { class: 'scene hero', id: 'hero', 'data-scene': 'hero', 'aria-label': 'Introduction', 'data-shade': hero.shade || 'dark' },
    backdrop,
    h('div', { class: 'hero-copy' },
      h('p', { class: 'eyebrow', ...ed('hero.eyebrow'), text: hero.eyebrow || '' }),
      // A long headline (over 40 letters) is marked, so a look can set it smaller.
      h('h1', { ...ed('hero.heading'), 'data-long': (hero.heading || c.name || '').length > 40 ? '' : null, text: hero.heading || c.name || '' }),
      h('p', { class: 'lede', ...ed('tagline'), text: c.tagline || '' }),
      // The header already has the site's button; a page with a menu or price list leads to that here.
      h('p', { class: 'hero-actions' }, c.look?.layout?.services === 'menu' && drawnScenes(doc).includes('services')
        ? h('a', { class: 'button big', href: '#services', text: `See the ${(c.servicesHeading || 'price list').toLowerCase()}` })
        : h('a', { class: 'button big', href: '#contact', ...ed('cta'), text: c.cta || 'Get in touch' }),
        maps ? h('a', { class: 'button big ghost', href: maps, rel: 'noopener', text: 'Get directions' }) : null)),
    h('button', { type: 'button', class: 'photo-slot', 'data-edit': 'hero.image', 'data-edit-type': 'image' },
      photo ? 'Change main photo' : 'Add main photo'),
    h('div', { class: 'layers' }));
  const sections = { hero: heroEl };

  const about = c.about || {};
  sections.about = (h('section', { class: 'scene', id: 'about', 'data-scene': 'about' },
    h('div', { class: 'wrap' },
      h('h2', { ...ed('about.heading'), text: about.heading || `About ${c.name || ''}` }),
      ...(about.body || []).map((p, i) => h('p', { ...ed(`about.body.${i}`, 'rich'), text: p }))),
    h('div', { class: 'layers' })));

  sections.services = (h('section', { class: 'scene alt', id: 'services', 'data-scene': 'services' },
    h('div', { class: 'wrap' },
      h('h2', { ...ed('servicesHeading'), text: c.servicesHeading || 'Services' }),
      h('p', { class: 'intro', ...ed('servicesIntro'), text: c.servicesIntro || '' }),
      h('div', { class: 'cards' }, ...(c.services || []).map((s, i) => h('article', { class: `card${s.featured ? ' featured' : ''}` },
        h('h3', { ...ed(`services.${i}.title`), text: s.title || '' }),
        h('p', { ...ed(`services.${i}.body`, 'rich'), text: s.body || '' }),
        s.price ? h('p', { class: 'price', ...ed(`services.${i}.price`), text: s.price }) : null)))),
    h('div', { class: 'layers' })));

  const ct = c.contact || {};
  const address = [loc.street, loc.town, [loc.state, loc.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const tel = ct.phone ? `tel:${String(ct.phone).replace(/[^\d+]/g, '')}` : null;
  const hours = (Array.isArray(c.hours) ? c.hours : []).filter((x) => Array.isArray(x?.days) && x.days.length && x.days.every((d) => Object.hasOwn(DAY_NAMES, d)));
  sections.contact = (h('section', { class: 'scene', id: 'contact', 'data-scene': 'contact' },
    h('div', { class: 'wrap' },
      h('h2', { ...ed('contactHeading'), text: c.contactHeading || 'Contact' }),
      h('p', { class: 'intro', ...ed('contactIntro'), text: c.contactIntro || '' }),
      // The opening hours table, as the template sites show it (edited in the file for now).
      hours.length ? h('table', { class: 'hours' },
        h('caption', { class: 'vh', text: 'Opening hours' }),
        h('tbody', {}, ...hours.map((x, i) => h('tr', {},
          h('th', { scope: 'row', text: dayRange(x.days) }),
          h('td', { text: x.closed ? 'Closed' : `${time12(x.opens)} to ${time12(x.closes)}` }))))) : null,
      h('ul', { class: 'contact-list' },
        // With no email, the line is only there to fill in: visitors (and Preview) don't see it.
        h('li', { class: ct.email ? null : 'empty' }, 'Email: ', ct.email ? h('a', { href: `mailto:${ct.email}`, ...ed('contact.email'), text: ct.email }) : h('span', { ...ed('contact.email'), text: '' })),
        ct.phone ? h('li', {}, 'Phone: ', h('a', { href: tel, ...ed('contact.phone'), text: ct.phone })) : null,
        // A full address when there is one; otherwise the town, which can be typed in place.
        loc.street ? h('li', {}, 'Address: ', h('span', { text: address })) : h('li', {}, 'Town: ', h('span', { ...ed('location.town'), text: loc.town || '' }))),
      // A phone number and a map link become buttons, the way most visitors on a phone use them.
      tel || maps ? h('p', { class: 'contact-actions' },
        tel ? h('a', { class: 'button', href: tel, text: `Call ${ct.phone}` }) : null,
        maps ? h('a', { class: 'button ghost', href: maps, rel: 'noopener', text: 'Get directions' }) : null) : null),
    h('div', { class: 'layers' })));

  // A section that ends with one of the site's buttons (set in the scenes drawer).
  for (const id of ['about', 'services']) {
    const want = sceneButton(doc, id), wrap = sections[id]?.querySelector('.wrap');
    const btn = want === 'call' && tel ? h('a', { class: 'button', href: tel, text: `Call ${ct.phone}` })
      : want === 'directions' && maps ? h('a', { class: 'button', href: maps, rel: 'noopener', text: 'Get directions' })
        : want === 'cta' ? h('a', { class: 'button', href: '#contact', text: c.cta || 'Get in touch' }) : null;
    if (btn && wrap) wrap.append(h('p', { class: 'section-actions' }, btn));
  }

  // Scenes added in the studio are free canvases: a backdrop and layers. Hidden and removed
  // scenes aren't drawn; the rest follow the scenes drawer's order.
  for (const id of drawnScenes(doc)) {
    if (!sections[id] && !isBuiltIn(id)) sections[id] = h('section', { class: 'scene canvas', id, 'data-scene': id, 'aria-label': sceneLabel(doc, id) }, h('div', { class: 'layers' }));
    if (sections[id]) root.append(sections[id]);
  }
  if (!blank) root.append(h('footer', { class: 'site-footer' }, h('p', { text: `${c.name || ''}${c.abn ? ` · ABN ${c.abn}` : ''}` }), hero.credit ? h('p', { class: 'credit', ...ed('hero.credit'), text: hero.credit }) : null, h('a', { class: 'to-top', href: '#hero', text: 'Back to top' })));

  for (const sceneId of Object.keys(doc.creative?.scenes || {})) {
    const host = root.querySelector(`[data-scene="${CSS.escape(sceneId)}"] .layers`);
    if (!host) continue;
    // The scene's background preset (not the hero, which has its photo or backdrop).
    const bg = doc.creative.scenes[sceneId].background?.preset;
    const sceneBox = host.closest('[data-scene]');
    if (sceneKeepsLayout(doc, sceneId)) sceneBox.dataset.phone = 'keep';
    // How the scene comes into view; the page plays it (live.js) unless motion is turned down.
    const entrance = doc.creative.scenes[sceneId].entrance;
    if (entrance && /^[a-z][a-z0-9-]{1,47}$/.test(entrance.preset || '')) {
      sceneBox.dataset.entrance = entrance.preset;
      if (Number.isInteger(entrance.durationMs)) sceneBox.dataset.entranceMs = String(entrance.durationMs);
    }
    if (bg && sceneId !== 'hero' && Object.hasOwn(BACKGROUNDS, bg)) {
      sceneBox.dataset.bg = bg;
      if (BACKGROUNDS[bg].dark) sceneBox.dataset.bgDark = '';
    }
    // Or a colour of the design's own; the words go light on a dark one.
    const ownColour = doc.creative.scenes[sceneId].background?.colour;
    if (!bg && sceneId !== 'hero' && /^#[0-9a-f]{6}$/i.test(ownColour || '')) {
      sceneBox.dataset.bg = 'colour';
      sceneBox.style.setProperty('--scene-colour', ownColour);
      if (contrast(ownColour, '#ffffff') > contrast(ownColour, '#111111')) sceneBox.dataset.bgDark = '';
    }
    // A living fill behind the whole scene: a canvas the studio mounts after drawing.
    const fill = doc.creative.scenes[sceneId].fill;
    if (fill && /^[a-z][a-z0-9-]{1,63}$/.test(fill.id || '')) {
      const fillHost = h('div', { class: 'fill-host', 'aria-hidden': 'true' }, h('canvas', { class: 'fill' }));
      if (typeof fill.opacity === 'number') fillHost.style.setProperty('--fill-opacity', String(fill.opacity));
      const back = sceneId === 'hero' ? sceneBox.querySelector('.backdrop') : sceneBox;
      back?.prepend(fillHost);
      sceneBox.dataset.fill = fill.id;
      // Words go light on a dark fill: judged from the fill's first colour.
      const first = Object.values(fill.values || {}).find((v) => /^#[0-9a-f]{6}$/i.test(String(v)));
      if (sceneId !== 'hero' && first && contrast(first, '#ffffff') > contrast(first, '#111111')) sceneBox.dataset.bgDark = '';
    }
    const own = doc.creative.scenes[sceneId].layers || [];
    const auto = sceneId === 'hero' && !blank ? presenceLayers(level, doc) : [];
    for (const layer of [...auto, ...own.filter((l) => layerShown(doc, l))]) host.append(renderLayer(layer, sceneId));
    // Whole-field text styles for the scene's own words.
    const sceneEl = host.closest('[data-scene]');
    for (const [target, style] of Object.entries(doc.creative.scenes[sceneId].textStyles || {})) {
      const el = [...sceneEl.querySelectorAll('[data-motion-id]')].find((e) => e.dataset.motionId === target);
      if (el && !el.closest('.layer')) applyTypography(el, style);
    }
    // The scene's own words, placed by hand: a move and a turn that don't push their neighbours
    // about (CSS translate and rotate, which add to any motion's transform), and a width.
    for (const [target, part] of Object.entries(doc.creative.scenes[sceneId].parts || {})) {
      const el = [...sceneBox.querySelectorAll('[data-motion-id]')].find((e) => e.dataset.motionId === target);
      if (el && !el.closest('.layer')) applyPlace(el, part.place);
    }
    // 3D text on the scene's own words.
    for (const [target, t3] of Object.entries(doc.creative.scenes[sceneId].text3d || {})) {
      const el = [...sceneBox.querySelectorAll('[data-motion-id]')].find((e) => e.dataset.motionId === target);
      if (el && !el.closest('.layer')) applyText3d(el, t3);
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
    // A photo that runs the scene's full height against its left or right edge bleeds off the
    // page's edge on a phone too, where the layers stack.
    if (c.assetId === 'media-image' && g.y <= 0 && g.h >= 10000 && (g.x <= 0 || g.x + g.w >= 10000)) el.dataset.bleed = '';
    applyTransform(el, layer.transform, layer.tilt);
    if (canFit(layer)) el.dataset.fit = layer.fit || 'contain';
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
  if (Object.hasOwn(BROADCAST, kind)) {
    const [heading, ...lines] = BROADCAST[kind](c);
    const panel = h('div', { class: 'tv-panel' }, h('strong', { ...mid, text: heading }));
    const body = h('div', { class: 'tv-lines' });
    for (const line of lines) body.append(h('span', { text: line, 'data-countdown': kind === 'launch' ? c.to || '' : null }));
    panel.append(body);
    el.append(panel);
  } else if (kind === 'title') {
    if ((c.text || '').length > 80) el.dataset.long = '';
    el.append(h('p', { class: 'fit', ...mid, text: c.text || '' }));
  }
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
  else if (kind === 'icon' && c.glyph === 'au-aboriginal') {
    el.append(h('img', { ...mid, class: 'local-flag', src: './aboriginal-flag.svg', alt: c.label || '' }));
  } else if (kind === 'icon') {
    const label = (c.label || '').trim();
    // A symbol with a description is a picture for screen readers; without one it's decoration.
    el.append(h('p', { class: 'fit glyph' + (/^\p{Regional_Indicator}/u.test(c.glyph) ? ' country-flag' : ''), ...mid, role: label ? 'img' : null, 'aria-label': label || null, 'aria-hidden': label ? null : 'true', text: ICONS.has(c.glyph) ? c.glyph : '' }));
    if (!label) el.removeAttribute('aria-label');
  } else if (kind === 'shape') {
    el.removeAttribute('aria-label');
    el.append(h('div', { class: 'shape-stage', ...mid, 'aria-hidden': 'true' }, buildShape(Object.hasOwn(SHAPES, c.shape) ? c.shape : 'pyramid')));
  }
  applyTransform(el, layer.transform, layer.tilt);
  if (canFit(layer)) el.dataset.fit = layer.fit || 'contain';
  if (canText3d(layer) && layer.text3d) applyText3d(el, layer.text3d);
  if (layer.typography) {
    applyTypography(el, layer.typography);
    for (const t of el.querySelectorAll('[data-motion-id], .tk-track')) applyTypography(t, layer.typography);
  }
  return el;
}

const BROADCAST = {
  weather: c => [c.place, c.temp, c.detail],
  results: c => [c.seat, c.first, c.second, c.note],
  quiz: c => [c.question, ...['a', 'b', 'c', 'd'].map(k => k.toUpperCase() + ' · ' + (c[k] || ''))],
  credits: c => [c.title, ...(c.names || '').split('|').map(name => name.trim()).filter(Boolean)],
  race: c => [c.lap, '01  ' + (c.leader || ''), '02  ' + (c.next || ''), '03  ' + (c.third || '')],
  match: c => [c.period, c.home, c.away],
  guest: c => [c.tag, c.name, c.role],
  bulletin: c => [c.tag, c.news],
  alert: c => [c.tag, c.headline],
  onair: c => [c.status, c.place],
  launch: c => [c.title, countdownText(c.to)],
  lineup: c => ['On air', 'Now · ' + (c.now || ''), 'Next · ' + (c.next || ''), 'Later · ' + (c.later || '')],
};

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
// Original lightweight sculptures. One rotating parent, at most twelve static faces.
const repeat = (count, make) => Array.from({ length: count }, (_, i) => make(i, i * 360 / count));
const ring = (size, t, shade = 0) => ({ w: size, h: size, y: -size / 2, t, shade, cls: 'hoop' });
const plate = (size, y, shade) => ({
  ...ring(size, 'rotateX(90deg)', shade), y: y - size / 2, cls: 'disc',
});
const SHAPE_FACES = {
  globe: () => [
    ...repeat(6, (_, angle) => ring(1.3, `rotateY(${angle / 2}deg)`)),
    ...[-.35, 0, .35].map(y => ring(2 * Math.sqrt(.65 ** 2 - y ** 2), `translateY(${S(y)}) rotateX(90deg)`, .2)),
  ],
  atom: () => [
    ...repeat(3, (_, a) => ({ ...ring(1.45, `rotateZ(${a}deg) rotateX(62deg)`), cls: 'hoop' })),
    ...repeat(3, (_, a) => ({ ...ring(.38, `rotateY(${a}deg)`), cls: 'disc' })),
  ],
  gyroscope: () => repeat(5, i => ring(1.5 - i * .26, `rotateY(${i * 39}deg) rotateX(${i * 23}deg)`, i * .1 - .2)),
  spring: () => repeat(8, i => ring(.86, `translateY(${S((i - 3.5) * .16)}) rotateX(82deg)`, i * .06 - .2)),
  lantern: () => repeat(8, (_, a) => ({ ...ring(.9, `rotateY(${a / 2}deg)`), h: 1.42, y: -.71, cls: 'disc' })),
  turbine: () => repeat(6, (_, a) => ({ w: .35, h: .76, y: -.76, origin: '50% 100%',
    t: `rotateZ(${a}deg) rotateY(32deg)`, cls: 'tri-down', shade: a / 720 - .2 })),
  flower: () => repeat(8, (_, a) => ({ w: .48, h: .8, y: -.8, origin: '50% 100%',
    t: `rotateZ(${a}deg) rotateX(-25deg)`, cls: 'disc', shade: a / 720 - .2 })),
  crown: () => repeat(9, (_, a) => ({ w: .4, h: .7, y: -.35,
    t: `rotateY(${a}deg) translateZ(${S(.55)}) rotateX(-15deg)`, cls: 'tri-up', shade: a / 720 - .2 })),
  fan: () => repeat(9, i => ({ w: .38, h: 1, y: -.55, origin: '50% 100%',
    t: `rotateZ(${(i - 4) * 14}deg) rotateY(${i % 2 ? 25 : -25}deg)`, cls: 'tri-down', shade: i % 2 ? .2 : -.2 })),
  helix: () => repeat(12, (i, a) => ({ w: .32, h: .65, y: (i - 5.5) * .112 - .325,
    t: `rotateY(${a}deg) translateZ(${S(.32)}) rotateX(90deg)`, shade: i / 24 - .25 })),
  reel: () => [plate(1.3, -.45, .2), plate(1.3, .45, -.3), ...repeat(7, i => plate(.73, (i - 3) * .12, -.1))],
  saucer: () => repeat(9, i => plate(1.55 - Math.abs(i - 5) * .24, (i - 4) * .08, .28 - i * .07)),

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
  const data = SHAPE_FACE_DATA.get(name);
  // Library shapes (./library/shapes3d.js) are checked data: numbers and allowlisted operations.
  const faces = data ? data.map((f) => ({ ...f, y: (f.y ?? 0) - f.h / 2, t: faceTransform(f.ops) })) : (SHAPE_FACES[name] || SHAPE_FACES.pyramid)();
  for (const f of faces) box.append(face(f));
  return box;
}

// ---------- the look: a theme's layout, type and shape (config.look, studio-only) ----------
// Each choice becomes a data attribute and each number a custom property, so site.css only
// changes what a look sets. The look is checked before it gets here (model.js checkLook).
const LOOK_ATTRS = ['hero', 'section', 'services', 'footer', 'spacing', 'button', 'picture', 'shadow'];
const TYPE_PROPS = ['size', 'weight', 'tracking', 'leading', 'case'];
const CASES = { none: 'none', upper: 'uppercase', title: 'capitalize' };
// Sizes are given at desktop width; on narrower pages they shrink, but never below 62%.
const fluid = (px) => `clamp(${+(px * 0.62).toFixed(1)}px, ${+(px / 12.8).toFixed(3)}cqi, ${px}px)`;
export function applyLook(root, look) {
  for (const a of LOOK_ATTRS) root.removeAttribute(`data-look-${a}`);
  for (const r of LOOK.typeRoles) for (const p of TYPE_PROPS) root.style.removeProperty(`--t-${r}-${p}`);
  for (const p of ['--look-radius', '--look-border']) root.style.removeProperty(p);
  if (!look || typeof look !== 'object') return;
  const set = (a, v) => { if (v && (LOOK[a] || []).includes(v)) root.setAttribute(`data-look-${a}`, v); };
  for (const a of ['hero', 'section', 'services', 'footer']) set(a, look.layout?.[a]);
  for (const a of ['spacing', 'button', 'picture']) set(a, look[a]);
  set('shadow', look.shape?.shadow);
  if (Number.isFinite(look.shape?.radius)) root.style.setProperty('--look-radius', `${look.shape.radius}px`);
  if (Number.isFinite(look.shape?.border)) root.style.setProperty('--look-border', `${look.shape.border}px`);
  for (const [role, t] of Object.entries(look.type || {})) {
    if (!LOOK.typeRoles.includes(role) || !t) continue;
    if (Number.isFinite(t.size)) root.style.setProperty(`--t-${role}-size`, role === 'body' || role === 'small' ? `${t.size}px` : fluid(t.size));
    if (Number.isFinite(t.weight)) root.style.setProperty(`--t-${role}-weight`, String(t.weight));
    if (Number.isFinite(t.tracking)) root.style.setProperty(`--t-${role}-tracking`, `${t.tracking}em`);
    if (Number.isFinite(t.leading)) root.style.setProperty(`--t-${role}-leading`, String(t.leading));
    if (CASES[t.case]) root.style.setProperty(`--t-${role}-case`, CASES[t.case]);
  }
}
