// Draws the client's site inside the studio from the document. It mirrors the template's
// structure (header, hero, about, services, contact) closely enough to edit on, and marks
// every editable field with data-edit, the same paths the Astro templates use.
//
// Everything is built with DOM calls and textContent, never innerHTML, so text a client types
// (or text inside an opened .sing file) can't become markup.

import { presenceLayers, LAYER_KINDS, motionId } from './model.js?v=487ff5c';
import { FONTS } from './lib/fonts.js?v=487ff5c';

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
  const vars = { '--brand': t.brand, '--ink': t.text, '--paper': t.background, '--accent': t.accent || t.brand };
  for (const [k, v] of Object.entries(vars)) if (/^#[0-9a-f]{6}$/i.test(v || '')) root.style.setProperty(k, v);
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
