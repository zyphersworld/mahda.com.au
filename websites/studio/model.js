// The studio's document model: making a document from a client config, the allowlist of
// fields a client may edit, and the Presence dial. No DOM here, so Node tests can run it.

export const PRESENCE = [
  { level: 0, name: 'Plain', blurb: 'Still and simple. Nothing moves.' },
  { level: 1, name: 'Polished', blurb: 'Gentle reveals as people scroll.' },
  { level: 2, name: 'Cinematic', blurb: 'Big titles, letterbox hero, a living backdrop.' },
  { level: 3, name: 'Broadcast', blurb: 'The full package: lower third, ticker, live bug.' },
];

export const SECTIONS = ['hero', 'about', 'services', 'contact'];

// Layer geometry is in basis points (10000 = the whole scene), as in studio-lab/layout.
// A layer's words live in `content`, which studio-lab/document doesn't have yet (see CONTRACT.md).
export const LAYER_KINDS = {
  title: { label: 'Fitted title', fields: { text: 'Title text' }, base: { x: 600, y: 5800, w: 6000, h: 1800 } },
  lowerThird: { label: 'Lower third', fields: { title: 'Name', subtitle: 'Line under it' }, base: { x: 400, y: 7400, w: 4600, h: 1400 } },
  ticker: { label: 'Ticker', fields: { text: 'Ticker text' }, base: { x: 0, y: 9200, w: 10000, h: 800 } },
  bug: { label: 'Corner bug', fields: { text: 'Bug text' }, base: { x: 8400, y: 500, w: 1200, h: 700 } },
  countdown: { label: 'Countdown', fields: { label: 'What it counts to', to: 'Date and time (YYYY-MM-DDTHH:MM)' }, base: { x: 6200, y: 800, w: 3200, h: 1600 } },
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
  [/^services\.(\d{1,2})\.(title|price)$/, 'text', 80],
  [/^services\.(\d{1,2})\.body$/, 'rich', 600],
  [/^contactIntro$/, 'text', 300],
  [/^contact\.(email|phone)$/, 'text', 120],
  [/^location\.town$/, 'text', 60],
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
export function addLayer(doc, sceneId, kind) {
  const def = LAYER_KINDS[kind];
  if (!def) throw new Error(`Unknown layer kind ${kind}`);
  const s = scene(doc, sceneId);
  const c = doc.config;
  const content = {
    title: { text: c.hero?.heading || c.name || 'Your title' },
    lowerThird: { title: c.name || 'Your name', subtitle: [c.location?.town, c.location?.state].filter(Boolean).join(', ') || 'Your line' },
    ticker: { text: (c.services || []).map((x) => [x.title, x.price].filter(Boolean).join(' ')).join('   ·   ') || 'News goes here' },
    bug: { text: 'Open today' },
    countdown: { label: 'Opening day', to: '' },
  }[kind];
  const id = `${kind.toLowerCase()}-${Date.now().toString(36)}${(seq++).toString(36)}`;
  const layer = { id, base: { ...def.base, z: s.layers.length + 1 }, content: { kind, ...content } };
  s.layers.push(layer);
  return layer;
}

// Keep a box inside the scene, in whole basis points.
export function clampBase(g) {
  const c = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || 0));
  const w = c(g.w, 400, 10000), h = c(g.h, 300, 10000);
  return { x: c(g.x, 0, 10000 - w), y: c(g.y, 0, 10000 - h), w, h, z: c(g.z ?? 1, 0, 999) };
}

// Checks for layer words, the one part studio-lab/document doesn't cover yet.
export function checkLayerContent(content) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) throw new Error('A layer has no content');
  const def = LAYER_KINDS[content.kind];
  if (!def) throw new Error('A layer is of an unknown kind');
  for (const k of Object.keys(content)) {
    if (k === 'kind') continue;
    if (!(k in def.fields)) throw new Error(`A layer has an unknown field: ${k}`);
    if (typeof content[k] !== 'string' || content[k].length > 300) throw new Error('Layer text must be short plain text');
  }
  if (content.to && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(content.to)) throw new Error('A countdown date must look like 2027-01-06T10:00');
}

// Split a document into the part studio-lab/document checks and the layer words checked here.
export function splitLayerContent(doc) {
  const copy = structuredClone(doc);
  const contents = [];
  for (const s of Object.values(copy.creative?.scenes || {})) {
    for (const l of s.layers || []) { contents.push(l.content); delete l.content; }
  }
  return { doc: copy, contents };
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
