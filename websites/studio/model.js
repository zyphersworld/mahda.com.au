import { validPaint } from './backdrops.js?v=30482f9';
// The studio's document model: making a document from a client config, the allowlist of
// fields a client may edit, and the Flair dial (called Presence in the saved file). No DOM here, so Node tests can run it.

import { ICONS, SHAPES, BACKGROUNDS } from './library.js?v=30482f9';
import { checkLook } from './library/check.js?v=30482f9';
import { checkStudioDoc, checkLayerFlags } from './scenes.js?v=30482f9';
import { FONTS } from './lib/fonts.js?v=30482f9';

export const PRESENCE = [
  { level: 0, name: 'Plain', blurb: 'Still and simple. Nothing moves.' },
  { level: 1, name: 'Polished', blurb: 'Gentle reveals as people scroll.' },
  { level: 2, name: 'Cinematic', blurb: 'Big titles, letterbox hero, a living backdrop.' },
  { level: 3, name: 'Showtime', blurb: 'The full package: lower third, ticker, live bug.' },
];

export const SECTIONS = ['hero', 'about', 'services', 'contact'];

// Layer geometry is in basis points (10000 = the whole scene), as in studio-lab/layout.
// A layer's words live in `content`, which studio-lab/document doesn't have yet (see CONTRACT.md).
// Broadcast templates use the existing plain-text layer editor and archive validation.
const panel = (label, fields, x = 800, y = 1400, w = 8400, h = 6500) => ({ label, fields, base: { x, y, w, h } });
export const LAYER_KINDS = {
  weather: panel('Forecast', { place: 'Place', temp: 'Temperature', detail: 'Conditions' }),
  results: panel('Election', { seat: 'Electorate', first: 'First candidate and votes', second: 'Second candidate and votes', note: 'Count status' }),
  quiz: panel('Quiz', { question: 'Question', a: 'Option A', b: 'Option B', c: 'Option C', d: 'Option D' }),
  credits: panel('Credits', { title: 'Production', names: 'Credits separated by |' }),
  race: panel('Race order', { lap: 'Lap', leader: 'Leader', next: 'Second', third: 'Third' }),
  match: panel('Match', { period: 'Period', home: 'Home and score', away: 'Away and score' }, 500, 500, 5200, 3200),
  guest: panel('Guest ID', { tag: 'Segment', name: 'Guest', role: 'Role' }, 400, 6700, 8000, 2700),
  bulletin: panel('Newswire', { tag: 'Desk', news: 'Ticker text' }, 0, 8100, 10000, 1700),
  alert: panel('News alert', { tag: 'Breaking label', headline: 'Headline' }, 0, 6600, 10000, 3000),
  onair: panel('Live bug', { status: 'Status', place: 'Location' }, 5600, 500, 3900, 2000),
  launch: panel('Start timer', { title: 'Event', to: 'Date and time (YYYY-MM-DDTHH:MM)' }),
  lineup: panel('Up next', { now: 'Now showing', next: 'Next programme', later: 'Later programme' }),

  title: { label: 'Fitted title', fields: { text: 'Title text' }, base: { x: 600, y: 5800, w: 6000, h: 1800 } },
  lowerThird: { label: 'Lower third', fields: { title: 'Name', subtitle: 'Line under it' }, base: { x: 400, y: 7400, w: 4600, h: 1400 } },
  ticker: { label: 'Ticker', fields: { text: 'Ticker text' }, base: { x: 0, y: 9200, w: 10000, h: 800 } },
  bug: { label: 'Corner bug', fields: { text: 'Bug text' }, base: { x: 8400, y: 500, w: 1200, h: 700 } },
  countdown: { label: 'Countdown', fields: { label: 'What it counts to', to: 'Date and time (YYYY-MM-DDTHH:MM)' }, base: { x: 6200, y: 800, w: 3200, h: 1600 } },
  scoreboard: { label: 'Scoreboard', fields: { home: 'Home team', homeScore: 'Home score', away: 'Away team', awayScore: 'Away score' }, base: { x: 500, y: 500, w: 4200, h: 1000 } },
  breaking: { label: 'Breaking banner', fields: { label: 'Banner word', text: 'Headline' }, base: { x: 0, y: 7600, w: 10000, h: 1100 } },
  clock: { label: 'Live clock', fields: { label: 'Place name' }, base: { x: 8000, y: 500, w: 1600, h: 1100 } },
  social: { label: 'Social handle', fields: { handle: 'Handle or web address' }, base: { x: 500, y: 8800, w: 3600, h: 800 } },
  // Not broadcast graphics: these come from the Symbols and 3D shapes tools.
  icon: { label: 'Symbol', group: 'icon', fields: { glyph: 'Symbol', label: 'Description for screen readers (leave blank if it is only decoration)' }, base: { x: 7000, y: 1500, w: 1600, h: 2400 } },
  shape: { label: '3D shape', group: 'shape', fields: { shape: 'Shape' }, base: { x: 6600, y: 1200, w: 2600, h: 4000 } },
};

// Cue presets and easings follow studio-lab/motion (Saoirse's Forge desk), so a cue made here
// plays the same in her runtime. Split by words is an option on any preset.
export const CUE_PRESETS = { lift: 'Lift', reveal: 'Reveal', settle: 'Settle', fade: 'Fade in' };
export const EASINGS = ['gentle', 'cinematic', 'spring', 'linear'];

// Stable motion IDs for editable text (studio-lab/motion targets IDs, never selectors).
export const MOTION_IDS = {
  'hero.eyebrow': 'hero-eyebrow', 'hero.heading': 'hero-heading', tagline: 'hero-tagline',
  'about.heading': 'about-heading', servicesIntro: 'services-intro', contactIntro: 'contact-intro',
};
export function motionId(path) {
  if (MOTION_IDS[path]) return MOTION_IDS[path];
  const m = /^services\.(\d{1,2})\.(title|body|price)$/.exec(path);
  if (m) return `service-${m[1]}-${m[2]}`;
  const a = /^about\.body\.(\d{1,2})$/.exec(path);
  if (a) return `about-body-${a[1]}`;
  return null;
}

// Fields a client may edit in place, with their limits. Anything not matched here is
// refused, so a crafted path like "__proto__.x" or "forms.turnstileSiteKey" can't be set.
const FIELDS = [
  [/^name$/, 'text', 80],
  [/^tagline$/, 'text', 220],
  [/^cta$/, 'text', 40],
  [/^hero\.eyebrow$/, 'text', 60],
  [/^hero\.heading$/, 'text', 90],
  [/^about\.heading$/, 'text', 120],
  [/^about\.body\.(\d{1,2})$/, 'rich', 1200],
  [/^servicesIntro$/, 'text', 300],
  [/^(services|contact)Heading$/, 'text', 60],
  [/^services\.(\d{1,2})\.(title|price)$/, 'text', 80],
  [/^services\.(\d{1,2})\.body$/, 'rich', 600],
  [/^contactIntro$/, 'text', 300],
  [/^contact\.(email|phone)$/, 'text', 120],
  [/^location\.town$/, 'text', 60],
  [/^hero\.credit$/, 'text', 120],
];

export function fieldRule(path) {
  for (const [re, type, max] of FIELDS) if (re.test(path)) return { type, max };
  return null;
}

export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

// Returns a new config with one allowlisted field changed. Throws on anything else.
export function setField(config, path, value) {
  const rule = fieldRule(path);
  if (!rule) throw new Error(`"${path}" can't be edited here`);
  let v = String(value ?? '').replace(/\r\n?/g, '\n');
  if (rule.type === 'text') v = v.replace(/\s*\n\s*/g, ' ');
  v = v.trim();
  if (v.length > rule.max) v = v.slice(0, rule.max);
  if (path === 'contact.email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new Error('That email address looks incomplete');
  const next = structuredClone(config);
  const keys = path.split('.');
  let o = next;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    const nextIsIndex = /^\d+$/.test(keys[i + 1]);
    if (o[k] == null) o[k] = nextIsIndex ? [] : {};
    o = o[k];
  }
  o[keys.at(-1)] = v;
  return next;
}

export function newDocument(config) {
  return {
    format: 'sww-site',
    version: 1,
    config: structuredClone(config),
    assets: [],
    creative: { version: 1, presence: 1, scenes: Object.fromEntries(SECTIONS.map((s) => [s, { layers: [], cues: [] }])) },
  };
}

// The page a new studio opens on: nothing drawn, a quiet neutral theme, and the built-in
// sections marked removed, so a template or the user's own layers fill it.
export function blankDocument() {
  return {
    format: 'sww-site',
    version: 1,
    config: {
      name: '',
      theme: { brand: '#2f4a5c', text: '#17202a', background: '#fbfaf7', accent: '#e3a84a', font: 'inter', headingFont: 'inter' },
    },
    assets: [],
    creative: { version: 1, presence: 0, scenes: { hero: { layers: [], cues: [] } } },
    studio: { blank: true, scenes: { about: { removed: true }, services: { removed: true }, contact: { removed: true } } },
  };
}

// A template is a whole studio document; using one replaces the page (one undo step).
export function useTemplate(doc, template) {
  const t = structuredClone(template.doc);
  doc.config = t.config;
  doc.creative = t.creative;
  doc.assets = t.assets || [];
  if (t.studio) doc.studio = t.studio; else delete doc.studio;
  return doc;
}

export function scene(doc, id) {
  doc.creative ??= { version: 1, presence: 1, scenes: {} };
  doc.creative.scenes ??= {};
  doc.creative.scenes[id] ??= { layers: [], cues: [] };
  const s = doc.creative.scenes[id];
  s.layers ??= [];
  s.cues ??= [];
  return s;
}

let seq = 0;
export function addLayer(doc, sceneId, kind, extra = {}) {
  const def = LAYER_KINDS[kind];
  if (!def) throw new Error(`Unknown layer kind ${kind}`);
  const s = scene(doc, sceneId);
  const c = doc.config;
  const content = {
    weather: { place: 'Your town', temp: '— °C', detail: 'Conditions' },
    results: { seat: 'Electorate', first: 'Candidate A · —', second: 'Candidate B · —', note: 'Count pending' },
    quiz: { question: 'Your question?', a: 'First', b: 'Second', c: 'Third', d: 'Fourth' },
    credits: { title: 'Thank you', names: 'Presenter | Camera | Sound | Production' },
    race: { lap: 'Lap —', leader: 'Driver A', next: 'Driver B', third: 'Driver C' },
    match: { period: 'Period —', home: 'Home · 0', away: 'Away · 0' },
    guest: { tag: 'Guest', name: 'Name', role: 'Role' },
    bulletin: { tag: 'Update', news: 'Your headlines · Your next story' },
    alert: { tag: 'Breaking', headline: 'Your headline' },
    onair: { status: 'LIVE', place: 'Location' },
    launch: { title: 'Starts in', to: '' },
    lineup: { now: 'Programme', next: 'Next show', later: 'Later show' },
    // Its own placeholder words, not a copy of the page's heading, so it never reads as a doubled heading.
    title: { text: 'Your title here' },
    lowerThird: { title: c.name || 'Your name', subtitle: [c.location?.town, c.location?.state].filter(Boolean).join(', ') || 'Your line' },
    ticker: { text: (c.services || []).map((x) => [x.title, x.price].filter(Boolean).join(' ')).join('   ·   ') || 'News goes here' },
    bug: { text: 'Open today' },
    countdown: { label: 'Opening day', to: '' },
    scoreboard: { home: 'Home', homeScore: '0', away: 'Away', awayScore: '0' },
    breaking: { label: 'Breaking', text: c.tagline || 'Your news here' },
    clock: { label: c.location?.town || 'Local time' },
    social: { handle: '@yourname' },
    icon: { glyph: '\u2605', label: '' },
    shape: { shape: 'pyramid' },
  }[kind];
  const id = `${kind.toLowerCase()}-${Date.now().toString(36)}${(seq++).toString(36)}`;
  const layer = { id, base: { ...def.base, z: s.layers.length + 1 }, content: { kind, ...content, ...extra } };
  checkLayerContent(layer.content);
  s.layers.push(layer);
  return layer;
}

// Keep a box inside the scene, in whole basis points.
export function clampBase(g) {
  const c = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || 0));
  const w = c(g.w, 400, 10000), h = c(g.h, 300, 10000);
  return { x: c(g.x, 0, 10000 - w), y: c(g.y, 0, 10000 - h), w, h, z: c(g.z ?? 1, 0, 999) };
}

// Library pieces from studio-lab/assets, placed as layers: content is
// { kind: 'asset', assetId, title?, text?, alt?, href?, digest?, motion? } (studio-lab/assets README).
// Starting words are plain placeholders for the client to replace; nothing is claimed for them.
const ASSET_FIELDS = { title: 300, text: 1200, alt: 300, href: 2048, digest: 64 };
const ASSET_START = {
  'web-profile': { title: 'Your name', text: 'Role and short introduction' },
  'web-feature': { title: 'Highlight', text: 'Your key idea' },
  'web-banner': { title: 'Announcement', text: 'Add your message' },
  'web-event': { title: 'Event name', text: 'Date · Place' },
  'web-gallery': { title: 'Collection', text: 'First | Second | Third' },
  'web-folio': { title: 'Selected work', text: 'One | Two | Three | Four' },
  'web-pull': { title: 'Attribution', text: 'Your quote' },
  'web-price': { title: 'Plan name', text: 'Price · What’s included' },
  'web-plans': { title: 'Choose a plan', text: 'Basic | Plus | Premium' },
  'web-enquiry': { title: 'Enquiry', text: 'Your question' },
  'web-signup': { title: 'Stay in touch', text: 'Email address' },
  'web-footer': { title: 'Business name', text: 'Contact · Location' },
  'web-links': { title: 'Explore', text: 'About | Services | Contact' },
  'web-rule': { title: 'Section', text: '' },
  'web-dots': { title: 'Next', text: '' },
  'web-steps': { title: 'How it works', text: 'Start | Review | Finish' },

  'web-callout': { title: 'Your announcement', text: 'Say it in a sentence or two.' },
  'web-quote': { text: 'Your quote goes here.', title: 'Who said it' },
  'web-card': { title: 'Your heading', text: 'A line or two about it.' },
  'web-link': { title: 'Your link', href: 'https://example.com/' },
};
export function assetBase(assetId) {
  if (assetId.startsWith('web-') && !['web-link','web-quote','web-card','web-callout'].includes(assetId)) return { x: 600, y: 1400, w: 8800, h: 6500 };
  if (assetId.startsWith('object-')) return { x: 6800, y: 1200, w: 2400, h: 4200 };
  if (assetId === 'media-image') return { x: 5600, y: 1500, w: 3600, h: 5000 };
  return { x: 5600, y: 1800, w: 3800, h: 3200 };
}
export function addAssetLayer(doc, sceneId, assetId, extra = {}) {
  const s = scene(doc, sceneId);
  const content = { kind: 'asset', assetId, ...(assetId.startsWith('object-') ? { motion: true } : {}), ...(ASSET_START[assetId] || {}), ...extra };
  checkLayerContent(content);
  const id = `${assetId}-${Date.now().toString(36)}${(seq++).toString(36)}`;
  const layer = { id, base: { ...assetBase(assetId), z: s.layers.length + 1 }, content };
  s.layers.push(layer);
  return layer;
}

// Checks for layer words, used when studio-lab/document isn't there to check the whole file.
export function checkLayerContent(content) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) throw new Error('A layer has no content');
  if (content.kind === 'asset') {
    if (typeof content.assetId !== 'string' || !/^(object|web|media)-[a-z]+$/.test(content.assetId)) throw new Error('A library piece is of an unknown kind');
    for (const k of Object.keys(content)) {
      if (k === 'kind' || k === 'assetId') continue;
      if (k === 'motion') { if (typeof content.motion !== 'boolean') throw new Error('Motion is on or off'); continue; }
      if (!(k in ASSET_FIELDS)) throw new Error(`A library piece has an unknown field: ${k}`);
      if (typeof content[k] !== 'string' || content[k].length > ASSET_FIELDS[k]) throw new Error('Library text must be short plain text');
    }
    if (content.href !== undefined && !/^https:\/\/[^\s\\]+$/.test(content.href)) throw new Error('A link must start with https://');
    return;
  }
  const def = LAYER_KINDS[content.kind];
  if (!def) throw new Error('A layer is of an unknown kind');
  for (const k of Object.keys(content)) {
    if (k === 'kind') continue;
    if (!(k in def.fields)) throw new Error(`A layer has an unknown field: ${k}`);
    if (typeof content[k] !== 'string' || content[k].length > 300) throw new Error('Layer text must be short plain text');
  }
  if (content.to && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(content.to)) throw new Error('A countdown date must look like 2027-01-06T10:00');
  if (content.kind === 'icon' && !ICONS.has(content.glyph)) throw new Error('A symbol must be one from the studio\'s list');
  if (content.kind === 'shape' && !Object.hasOwn(SHAPES, content.shape)) throw new Error('A 3D shape must be one from the studio\'s list');
  for (const k of ['homeScore', 'awayScore']) if (content[k] !== undefined && content[k].length > 6) throw new Error('A score is a short number');
}

// Text styles and layer turns, in the shapes Saoirse (Scout) proposed on agents#15:
//   layer.typography / scene.textStyles[motionId] = { font, size, align, weight, italic, underline }
//   layer.transform = { rotation, skewX, skewY }
// A style covers a whole field, never part of one, and is data only: no CSS, no font URLs.
export const TEXT_FONTS = Object.keys(FONTS);
export const ALIGNS = ['start', 'center', 'end', 'justify'];
export const WEIGHTS = [400, 500, 600, 700, 800];
const TYPO_KEYS = ['font', 'size', 'align', 'weight', 'italic', 'underline'];
export const TRANSFORM_LIMITS = { rotation: 180, skewX: 45, skewY: 45 };

// Studio-only, until studio-lab/document carries them (see the note on agents#15):
//   layer.tilt = { x, y }  3D turn in whole degrees, seen with perspective
//   layer.fit = 'contain' | 'cover' | 'stretch' | 'none'
export const TILT_LIMIT = 80;
export const FITS = { contain: 'Fit inside (keep shape)', cover: 'Fill and crop (keep shape)', stretch: 'Stretch to the box', none: 'Original size' };
export function checkTilt(t) {
  if (t === undefined) return;
  if (!t || typeof t !== 'object' || Array.isArray(t)) throw new Error('A 3D turn must be a plain record');
  for (const [k, v] of Object.entries(t)) {
    if (k !== 'x' && k !== 'y') throw new Error(`A 3D turn has an unknown setting: ${k}`);
    if (!Number.isInteger(v) || Math.abs(v) > TILT_LIMIT) throw new Error(`3D turn ${k} must be a whole number from -${TILT_LIMIT} to ${TILT_LIMIT}`);
  }
}
// Whole degrees inside the limit; null when the layer faces straight on.
export function clampTilt(t) {
  const out = {};
  for (const k of ['x', 'y']) {
    const v = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, Math.round(Number(t?.[k]) || 0)));
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}
// 3D text, studio-only like tilt and fit: layer.text3d, and scene.text3d[motionId] for words.
//   { depth: 1-24 px, bevel: 0-4 px, light: one of TEXT3D_LIGHTS, side: '#rrggbb', texture: id }
// The texture is an id from the texture library; an unknown id falls back to the text colour.
export const TEXT3D_LIGHTS = { 'top-left': 'From top left', top: 'From above', 'top-right': 'From top right', left: 'From the left', right: 'From the right' };
const TEXT3D_KEYS = ['depth', 'bevel', 'light', 'side', 'texture'];
export function checkText3d(t) {
  if (t === undefined) return;
  if (!t || typeof t !== 'object' || Array.isArray(t)) throw new Error('3D text must be a plain record');
  for (const k of Object.keys(t)) if (!TEXT3D_KEYS.includes(k)) throw new Error(`3D text has an unknown setting: ${k}`);
  if (!(Number.isInteger(t.depth) && t.depth >= 1 && t.depth <= 24)) throw new Error('3D text depth must be a whole number from 1 to 24');
  if (t.bevel !== undefined && !(Number.isInteger(t.bevel) && t.bevel >= 0 && t.bevel <= 4)) throw new Error('3D text bevel must be a whole number from 0 to 4');
  if (t.light !== undefined && !Object.hasOwn(TEXT3D_LIGHTS, t.light)) throw new Error('Unknown light direction for 3D text');
  if (t.side !== undefined && !/^#[0-9a-f]{6}$/i.test(t.side)) throw new Error('3D text side colour must be a colour like #336699');
  if (t.texture !== undefined && !/^[a-z][a-z0-9-]{0,31}$/.test(t.texture)) throw new Error('3D text texture must be a library name');
}
export function checkText3dMap(m) {
  if (m === undefined) return;
  if (!m || typeof m !== 'object' || Array.isArray(m) || Object.keys(m).length > 150) throw new Error('A scene\'s 3D text must be a record of at most 150 words');
  for (const [k, v] of Object.entries(m)) {
    if (!/^[a-z][a-z0-9_-]{0,63}$/.test(k)) throw new Error('3D text is keyed by the words\' motion name');
    checkText3d(v);
  }
}
export function checkFit(f) {
  if (f !== undefined && !Object.hasOwn(FITS, f)) throw new Error('Unknown fit: pick fit inside, fill and crop, stretch or original size');
}
const TARGET = /^[a-z][a-z0-9_-]{0,63}$/;
const plain = (o) => o && typeof o === 'object' && !Array.isArray(o) && [Object.prototype, null].includes(Object.getPrototypeOf(o));

export function checkTypography(t) {
  if (t === undefined) return;
  if (!plain(t)) throw new Error('A text style must be a plain record');
  for (const k of Object.keys(t)) if (!TYPO_KEYS.includes(k)) throw new Error(`A text style has an unknown setting: ${k}`);
  if (t.font !== undefined && !TEXT_FONTS.includes(t.font)) throw new Error('A text style uses a font the sites don\'t have');
  if (t.size !== undefined && !(Number.isInteger(t.size) && t.size >= 10 && t.size <= 160)) throw new Error('Text size must be a whole number from 10 to 160');
  if (t.align !== undefined && !ALIGNS.includes(t.align)) throw new Error('Unknown text alignment');
  if (t.weight !== undefined && !WEIGHTS.includes(t.weight)) throw new Error('Unknown text weight');
  for (const k of ['italic', 'underline']) if (t[k] !== undefined && typeof t[k] !== 'boolean') throw new Error(`Text ${k} must be on or off`);
}

// Tidy a style after an edit: drop unset values, and return null when nothing is left.
export function cleanTypography(t) {
  const out = {};
  for (const k of TYPO_KEYS) {
    const v = t?.[k];
    if (v === undefined || v === null || v === '' || v === false) continue;
    out[k] = v;
  }
  checkTypography(out);
  return Object.keys(out).length ? out : null;
}

export function checkTransform(tr) {
  if (tr === undefined) return;
  if (!plain(tr)) throw new Error('A layer turn must be a plain record');
  for (const [k, v] of Object.entries(tr)) {
    if (!(k in TRANSFORM_LIMITS)) throw new Error(`A layer turn has an unknown setting: ${k}`);
    if (!Number.isInteger(v) || Math.abs(v) > TRANSFORM_LIMITS[k]) throw new Error(`Layer ${k} must be a whole number from -${TRANSFORM_LIMITS[k]} to ${TRANSFORM_LIMITS[k]}`);
  }
}

// Whole degrees inside the limits; rotation wraps round, slant stops at its limit. Null if flat.
export function clampTransform(tr) {
  const out = {};
  for (const [k, lim] of Object.entries(TRANSFORM_LIMITS)) {
    let v = Math.round(Number(tr?.[k]) || 0);
    if (k === 'rotation') v = ((((v + 180) % 360) + 360) % 360) - 180;
    else v = Math.max(-lim, Math.min(lim, v));
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

// Check the parts of a document only the studio knows yet (layer words, text styles, turns).
export function checkStudioExtras(extras) {
  for (const c of extras.contents) checkLayerContent(c);
  for (const b of extras.backgrounds || []) checkBackground(b);
  for (const t of extras.typography) checkTypography(t);
  for (const tr of extras.transforms) checkTransform(tr);
  for (const map of extras.textStyles) {
    if (!plain(map)) throw new Error('Text styles must be a plain record');
    const keys = Object.keys(map);
    if (keys.length > 100) throw new Error('Too many text styles in one scene');
    for (const k of keys) { if (!TARGET.test(k)) throw new Error('A text style names an unknown field'); checkTypography(map[k]); }
  }
}

// Split a document into the part studio-lab/document checks and the parts checked here.
export function splitLayerContent(doc) {
  const copy = structuredClone(doc);
  const extras = { contents: [], typography: [], transforms: [], textStyles: [], backgrounds: [] };
  for (const s of Object.values(copy.creative?.scenes || {})) {
    if (s.textStyles !== undefined) { extras.textStyles.push(s.textStyles); delete s.textStyles; }
    if (s.background !== undefined) { extras.backgrounds.push(s.background); delete s.background; }
    for (const l of s.layers || []) {
      extras.contents.push(l.content); delete l.content;
      if (l.typography !== undefined) { extras.typography.push(l.typography); delete l.typography; }
      if (l.transform !== undefined) { extras.transforms.push(l.transform); delete l.transform; }
    }
  }
  return { doc: copy, contents: extras.contents, extras };
}

// The cues the Presence dial adds by itself, in studio-lab/motion's cue shape. They are worked
// out, not stored, so turning the dial back never leaves stray animation behind.
export function presenceCues(level, sceneId) {
  if (level <= 0) return [];
  const T = (target, preset, startMs, durationMs, extra = {}) => ({ target, preset, startMs, durationMs, easing: 'cinematic', auto: true, ...extra });
  if (sceneId === 'hero') {
    if (level === 1) return [T('hero-eyebrow', 'fade', 0, 500, { easing: 'gentle' }), T('hero-heading', 'lift', 80, 700, { easing: 'gentle' }), T('hero-tagline', 'fade', 260, 600, { easing: 'gentle' })];
    return [
      T('hero-eyebrow', 'reveal', 0, 700),
      T('hero-heading', level === 3 ? 'settle' : 'lift', 200, 900, { split: 'words', staggerMs: level === 3 ? 70 : 90 }),
      T('hero-tagline', 'fade', 900, 700),
    ];
  }
  const head = { about: 'about-heading', services: 'services-intro', contact: 'contact-intro' }[sceneId];
  if (!head) return [];
  return [T(head, level >= 2 ? 'reveal' : 'lift', 0, level >= 2 ? 800 : 600, { easing: level >= 2 ? 'cinematic' : 'gentle' })];
}

// Cues ready for a runtime: Presence cues first, then the client's own, one per target.
export function sceneCues(doc, sceneId) {
  const own = scene(doc, sceneId).cues || [];
  const taken = new Set(own.map((c) => c.target));
  const auto = presenceCues(doc.creative?.presence ?? 0, sceneId).filter((c) => !taken.has(c.target));
  return [...auto, ...own].map(({ auto: _a, ...c }) => c);
}

// Broadcast layers the dial lays over the hero at level 3. Worked out, not stored.
export function presenceLayers(level, doc) {
  if (level < 3) return [];
  const c = doc.config;
  const ticker = (c.services || []).map((x) => [x.title, x.price].filter(Boolean).join(' ')).join('   ·   ');
  const layers = [
    { id: 'auto-lower', auto: true, base: { x: 400, y: 7000, w: 4400, h: 1400, z: 1 }, content: { kind: 'lowerThird', title: c.name || '', subtitle: [c.location?.town, c.location?.state].filter(Boolean).join(', ') } },
    { id: 'auto-bug', auto: true, base: { x: 8400, y: 500, w: 1200, h: 700, z: 2 }, content: { kind: 'bug', text: c.location?.town ? c.location.town.toUpperCase() : 'LIVE' } },
  ];
  if (ticker) layers.push({ id: 'auto-ticker', auto: true, base: { x: 0, y: 9200, w: 10000, h: 800, z: 3 }, content: { kind: 'ticker', text: ticker } });
  return layers;
}

// The backdrop the dial suggests, as a studio-lab/shaders material record.
export function presenceMaterial(level) {
  if (level < 2) return null;
  return { version: 1, preset: level === 3 ? 'signal' : 'aurora', palette: 'plum', intensity: level === 3 ? 0.85 : 0.6, speed: level === 3 ? 0.7 : 0.45, motion: true };
}

// Rough page weight, so the client can see what a visitor on a slow connection waits for.
export function budget(doc, assetSizes) {
  const base = 55 * 1024; // HTML, CSS and self-hosted fonts of a template page
  const motion = (doc.creative?.presence ?? 0) >= 1 ? 4 * 1024 : 0;
  const shader = (doc.creative?.presence ?? 0) >= 2 ? 3 * 1024 : 0;
  const assets = doc.assets.reduce((a, x) => a + (x.bytes || assetSizes.get(x.sha256) || 0), 0);
  const bytes = base + motion + shader + assets;
  const slowBitsPerSecond = 1.5e6; // a busy hotspot or weak 4G signal
  return { bytes, seconds: (bytes * 8) / slowBitsPerSecond };
}

// ---------- stacking order ----------
// A scene's layers from front to back: the highest z first; layers with the same z keep the
// later one in front, as the page draws them.
export function layersFrontToBack(s) {
  return (s.layers || []).map((l, i) => ({ l, i }))
    .sort((a, b) => (b.l.base?.z ?? 1) - (a.l.base?.z ?? 1) || b.i - a.i)
    .map((x) => x.l);
}

// Put a scene's layers in a new front-to-back order (ids, front first). Layers left out keep
// their place behind the ones named. z runs from the number of layers down to 1.
export function restackLayers(doc, sceneId, idsFrontToBack) {
  const s = scene(doc, sceneId);
  const named = idsFrontToBack.filter((id) => s.layers.some((l) => l.id === id));
  const rest = layersFrontToBack(s).map((l) => l.id).filter((id) => !named.includes(id));
  const order = [...named, ...rest];
  const n = order.length;
  for (const l of s.layers) l.base = { ...l.base, z: n - order.indexOf(l.id) };
}

// Move one layer forward (toward the viewer) or back by one place.
export function moveLayer(doc, sceneId, id, step) {
  const ids = layersFrontToBack(scene(doc, sceneId)).map((l) => l.id);
  const i = ids.indexOf(id);
  const j = Math.max(0, Math.min(ids.length - 1, i - step));
  if (i < 0 || i === j) return false;
  ids.splice(j, 0, ...ids.splice(i, 1));
  restackLayers(doc, sceneId, ids);
  return true;
}

// Remove a layer and the cues that animate it.
export function removeLayer(doc, sceneId, id) {
  const s = scene(doc, sceneId);
  const before = s.layers.length;
  s.layers = s.layers.filter((l) => l.id !== id);
  s.cues = s.cues.filter((c) => c.target !== `layer-${id}`);
  return s.layers.length < before;
}

// A scene's background: one of the studio's presets, made from the theme's colours.
//   scene.background = { preset }, or { colour: '#rrggbb' } for a colour of the design's own
export function checkBackground(b) {
  if (plain(b) && validPaint(b)) return;
  if (plain(b) && Object.keys(b).length === 1 && /^#[0-9a-f]{6}$/i.test(b.colour || '')) return;
  if (!plain(b) || Object.keys(b).some((k) => k !== 'preset') || !Object.hasOwn(BACKGROUNDS, b.preset)) throw new Error('A scene background must be one of the studio\'s');
}

// Layer kinds and scene settings that studio-lab/document doesn't know yet. Before the whole
// document goes through its checks, these are taken out and checked here instead, so a file
// with a scoreboard or a dotted background still opens. (Saoirse can add them to the shared
// checks later; then this list gets shorter.)
const SHARED_KINDS = new Set(['title', 'lowerThird', 'ticker', 'bug', 'countdown', 'asset']);
// A living (WebGL) fill behind a whole scene, from studio-lab/shaders: { id, values, opacity? }.
// The values are the fill's own params; the shader module cleans them against its list when it
// draws, so here only their shape is checked. Studio-only until document.mjs knows fill ids.
export function checkSceneFill(f) {
  const bad = (why) => { throw new Error(`scene fill: ${why}`); };
  if (!f || typeof f !== 'object' || Array.isArray(f)) bad('must be an object');
  for (const k of Object.keys(f)) if (!['id', 'values', 'opacity'].includes(k)) bad(`unknown setting "${k}"`);
  if (typeof f.id !== 'string' || !/^[a-z][a-z0-9-]{1,63}$/.test(f.id)) bad('id must be a fill id');
  const v = f.values ?? {};
  if (typeof v !== 'object' || Array.isArray(v) || Object.getPrototypeOf(v) !== Object.prototype) bad('values must be a plain object');
  if (Object.keys(v).length > 24) bad('too many values');
  for (const [k, x] of Object.entries(v)) {
    if (!/^[a-z][a-zA-Z0-9]{0,31}$/.test(k)) bad(`value name "${k}"`);
    const ok = (typeof x === 'number' && Number.isFinite(x)) || typeof x === 'boolean' || (typeof x === 'string' && /^(#[0-9a-f]{6}|[a-z0-9-]{1,32})$/i.test(x));
    if (!ok) bad(`value "${k}" must be a number, true or false, a #rrggbb colour or a short name`);
  }
  if (f.opacity !== undefined && !(typeof f.opacity === 'number' && f.opacity >= 0.1 && f.opacity <= 1)) bad('opacity must be 0.1 to 1');
}

// ---------- the page's own words, placed by hand ----------
// scene.parts[motionName] holds what the studio keeps for one of the page's own words (its motion
// name is its permanent id). For now that is place: { dx, dy, w?, rot? }. dx and dy are signed
// basis points of the scene's width (both, so a move keeps its shape at any width); w is the
// widest the words may run, in basis points of the scene's width; rot is tenths of a degree.
// Nothing set means the words sit where the page puts them. Phones (640 px or narrower) always
// put them back, so a desktop arrangement never breaks a small screen.
const PLACE_KEYS = ['dx', 'dy', 'w', 'rot'];
export function cleanPlace(p) {
  if (p == null) return null;
  if (!plain(p)) throw new Error('A place must be a plain record');
  for (const k of Object.keys(p)) if (!PLACE_KEYS.includes(k)) throw new Error(`A place has an unknown setting: ${k}`);
  const int = (v, lo, hi, what) => {
    if (v === undefined) return undefined;
    if (!Number.isInteger(v) || v < lo || v > hi) throw new Error(`${what} must be a whole number from ${lo} to ${hi}`);
    return v;
  };
  const out = {};
  const dx = int(p.dx, -10000, 10000, 'Moved across'), dy = int(p.dy, -20000, 20000, 'Moved down');
  const w = int(p.w, 800, 10000, 'Width'), rot = int(p.rot, -1800, 1800, 'Turn');
  if (dx) out.dx = dx;
  if (dy) out.dy = dy;
  if (w !== undefined) out.w = w;
  if (rot) out.rot = rot;
  return Object.keys(out).length ? out : null;
}
export function checkParts(map) {
  if (!plain(map)) throw new Error('A scene\'s parts must be a plain record');
  const keys = Object.keys(map);
  if (keys.length > 100) throw new Error('Too many parts in one scene');
  for (const k of keys) {
    if (!TARGET.test(k)) throw new Error('A part names an unknown field');
    const part = map[k];
    if (!plain(part)) throw new Error('A part must be a plain record');
    for (const f of Object.keys(part)) if (f !== 'place') throw new Error(`A part has an unknown setting: ${f}`);
    cleanPlace(part.place);
  }
}
// Set (or clear, with null) where one of the page's own words sits.
export function setPlace(doc, sceneId, name, place) {
  if (!TARGET.test(name)) throw new Error('Those words have no name to keep a place under');
  const s = scene(doc, sceneId);
  const clean = cleanPlace(place);
  const parts = { ...(s.parts || {}) };
  const part = { ...(parts[name] || {}) };
  if (clean) part.place = clean; else delete part.place;
  if (Object.keys(part).length) parts[name] = part; else delete parts[name];
  if (Object.keys(parts).length) s.parts = parts; else delete s.parts;
  return clean;
}

// scene.entrance: how the whole scene comes into view, one of the motion library's scene
// entrances by its ID, with an optional length. { preset: 'gentle-rise', durationMs?: 300-3000 }
export function checkEntrance(e) {
  if (!plain(e) || Object.keys(e).some((k) => !['preset', 'durationMs'].includes(k))) throw new Error('A scene entrance must be a preset and an optional length');
  if (typeof e.preset !== 'string' || !/^[a-z][a-z0-9-]{1,47}$/.test(e.preset)) throw new Error('A scene entrance needs a preset ID');
  if (e.durationMs !== undefined && !(Number.isInteger(e.durationMs) && e.durationMs >= 300 && e.durationMs <= 3000)) throw new Error('A scene entrance lasts 300 to 3000 ms');
}
export function splitStudioOnly(doc) {
  const copy = structuredClone(doc);
  const contents = [], backgrounds = [], tilts = [], fits = [], text3d = [], text3dMaps = [], looks = [], flags = [], fills = [], parts = [], entrances = [];
  if (copy.config && copy.config.look !== undefined) { looks.push(copy.config.look); delete copy.config.look; }
  const studio = copy.studio;
  delete copy.studio;
  for (const s of Object.values(copy.creative?.scenes || {})) {
    if (s.background !== undefined) { backgrounds.push(s.background); delete s.background; }
    if (s.text3d !== undefined) { text3dMaps.push(s.text3d); delete s.text3d; }
    if (s.fill !== undefined) { fills.push(s.fill); delete s.fill; }
    if (s.parts !== undefined) { parts.push(s.parts); delete s.parts; }
    if (s.entrance !== undefined) { entrances.push(s.entrance); delete s.entrance; }
    for (const l of s.layers || []) {
      if (l.content && !SHARED_KINDS.has(l.content.kind)) { contents.push(l.content); delete l.content; }
      if (l.tilt !== undefined) { tilts.push(l.tilt); delete l.tilt; }
      if (l.fit !== undefined) { fits.push(l.fit); delete l.fit; }
      if (l.text3d !== undefined) { text3d.push(l.text3d); delete l.text3d; }
      if (l.hidden !== undefined || l.group !== undefined) { flags.push({ hidden: l.hidden, group: l.group }); delete l.hidden; delete l.group; }
    }
  }
  return { doc: copy, contents, backgrounds, tilts, fits, text3d, text3dMaps, looks, studio, flags, fills, parts, entrances };
}
export function checkStudioOnly({ contents, backgrounds, tilts = [], fits = [], text3d = [], text3dMaps = [], looks = [], studio, flags = [], fills = [], parts = [], entrances = [] }) {
  for (const e of entrances) checkEntrance(e);
  for (const p of parts) checkParts(p);
  for (const f of fills) checkSceneFill(f);
  checkStudioDoc(studio);
  for (const f of flags) checkLayerFlags(f);
  for (const l of looks) checkLook(l);
  for (const t of text3d) checkText3d(t);
  for (const m of text3dMaps) checkText3dMap(m);
  for (const c of contents) checkLayerContent(c);
  for (const b of backgrounds) checkBackground(b);
  for (const t of tilts) checkTilt(t);
  for (const f of fits) checkFit(f);
}
