// Checks for the shared library files beside this one (agents#16, CONTRACT.md "Round six").
// Every item is { id, name, group, tags } plus its kind's own fields; anything adjustable lists
// params. These checks run when the studio loads the library and in the test suite, so a bad
// item is caught in CI and skipped (not drawn) in the browser. Pure functions only.

export const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX = /^#[0-9a-f]{6}$/i;
const fail = (where, why) => { throw new Error(`${where}: ${why}`); };
const text = (v, max = 80) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const num = (v) => typeof v === 'number' && Number.isFinite(v);

export function checkItem(item, where = 'item') {
  if (!item || typeof item !== 'object') fail(where, 'not an object');
  if (typeof item.id !== 'string' || !ID.test(item.id) || item.id.length > 48) fail(where, `id "${item.id}" must be kebab-case`);
  where = `${where} ${item.id}`;
  if (!text(item.name, 48)) fail(where, 'needs a short name');
  if (!text(item.group, 40)) fail(where, 'needs a group');
  if (!Array.isArray(item.tags) || item.tags.length > 16 || !item.tags.every((t) => typeof t === 'string' && /^[a-z0-9 -]{1,24}$/.test(t))) fail(where, 'tags must be lower-case words');
  if (item.params !== undefined) checkParams(item.params, where);
  return item;
}

export function checkParams(params, where = 'params') {
  if (!Array.isArray(params) || params.length > 12) fail(where, 'params must be a list of at most 12');
  const keys = new Set();
  for (const p of params) {
    if (!p || !/^[a-z][a-zA-Z0-9]{0,23}$/.test(p.key || '')) fail(where, `param key "${p?.key}" must be camelCase`);
    if (keys.has(p.key)) fail(where, `param "${p.key}" is listed twice`);
    keys.add(p.key);
    if (!text(p.label, 32)) fail(where, `param "${p.key}" needs a label`);
    if (p.type === 'range') {
      if (![p.min, p.max, p.step, p.default].every(num) || p.min >= p.max || p.step <= 0) fail(where, `range "${p.key}" needs min < max, step > 0 and a default`);
      if (p.default < p.min || p.default > p.max) fail(where, `range "${p.key}" default is outside min and max`);
    } else if (p.type === 'color') {
      if (!HEX.test(p.default || '')) fail(where, `colour "${p.key}" default must be #rrggbb`);
    } else if (p.type === 'toggle') {
      if (typeof p.default !== 'boolean') fail(where, `toggle "${p.key}" default must be true or false`);
    } else if (p.type === 'select') {
      const opts = selectOptions(p);
      if (!opts.length || !opts.some(([v]) => v === p.default)) fail(where, `select "${p.key}" needs options that include its default`);
    } else fail(where, `param "${p.key}" type must be range, color, toggle or select`);
  }
  return params;
}

// Options may be ['a', 'b'] or [['a', 'Label A'], ...]; always returned as [value, label] pairs.
export function selectOptions(p) {
  return (Array.isArray(p.options) ? p.options : []).map((o) => (Array.isArray(o) ? [String(o[0]), String(o[1] ?? o[0])] : [String(o), String(o)]));
}

// The saved values for an item: only its own keys, each clamped or replaced by its default.
export function cleanValues(params = [], values = {}) {
  const out = {};
  for (const p of params) {
    const v = values?.[p.key];
    if (p.type === 'range') {
      const n = Number(v);
      out[p.key] = Number.isFinite(n) && v !== '' && v !== null ? Math.min(p.max, Math.max(p.min, n)) : p.default;
    } else if (p.type === 'color') out[p.key] = HEX.test(v || '') ? v.toLowerCase() : p.default;
    else if (p.type === 'toggle') out[p.key] = typeof v === 'boolean' ? v : p.default;
    else out[p.key] = selectOptions(p).some(([o]) => o === v) ? v : p.default;
  }
  return out;
}

// Keeps the good items of a list and reports the rest, so one bad item never hides the others.
export function goodItems(list, check, where, warn = () => {}) {
  const seen = new Set();
  const out = [];
  for (const [i, item] of (Array.isArray(list) ? list : []).entries()) {
    try {
      check(item, `${where}[${i}]`);
      if (seen.has(item.id)) throw new Error(`${where}: id "${item.id}" is used twice`);
      seen.add(item.id);
      out.push(item);
    } catch (e) { warn(e.message); }
  }
  return out;
}

// Groups for the asset browser, in first-seen order: [[group, items], ...].
export function grouped(items) {
  const m = new Map();
  for (const it of items) { if (!m.has(it.group)) m.set(it.group, []); m.get(it.group).push(it); }
  return [...m];
}

// ---------- themes: colours, fonts and the look (layout, type, shape) ----------
export const LOOK = Object.freeze({
  hero: ['left', 'centred', 'split', 'stacked', 'full-bleed', 'poster', 'top', 'beside'],
  section: ['single', 'two-column', 'cards', 'alternating', 'magazine'],
  services: ['cards', 'menu'],
  footer: ['simple', 'columns', 'centred', 'band'],
  spacing: ['tight', 'normal', 'airy'],
  button: ['pill', 'solid', 'outline', 'block', 'underline'],
  picture: ['plain', 'rounded', 'framed', 'duotone', 'polaroid', 'circle'],
  shadow: ['none', 'soft', 'lift', 'hard'],
  case: ['none', 'upper', 'title'],
  typeRoles: ['h1', 'h2', 'h3', 'body', 'small'],
});
const inRange = (v, lo, hi) => num(v) && v >= lo && v <= hi;

export function checkType(t, where) {
  if (!t || typeof t !== 'object') fail(where, 'type style must be an object');
  for (const k of Object.keys(t)) if (!['size', 'weight', 'tracking', 'leading', 'case'].includes(k)) fail(where, `unknown type setting "${k}"`);
  if (t.size !== undefined && !inRange(t.size, 10, 160)) fail(where, 'size must be 10 to 160 px');
  if (t.weight !== undefined && !(inRange(t.weight, 100, 900) && t.weight % 100 === 0)) fail(where, 'weight must be 100 to 900 in hundreds');
  if (t.tracking !== undefined && !inRange(t.tracking, -0.1, 0.4)) fail(where, 'tracking must be -0.1 to 0.4 em');
  if (t.leading !== undefined && !inRange(t.leading, 0.8, 2.2)) fail(where, 'leading must be 0.8 to 2.2');
  if (t.case !== undefined && !LOOK.case.includes(t.case)) fail(where, `case must be one of ${LOOK.case.join(', ')}`);
}

// The look as saved in a document (config.look, studio-only) and as a theme carries it.
export function checkLook(look, where = 'look') {
  if (!look || typeof look !== 'object' || Array.isArray(look)) fail(where, 'must be an object');
  const allowed = ['theme', 'layout', 'type', 'shape', 'spacing', 'button', 'picture'];
  for (const k of Object.keys(look)) if (!allowed.includes(k)) fail(where, `unknown look setting "${k}"`);
  if (look.theme !== undefined && !(typeof look.theme === 'string' && ID.test(look.theme))) fail(where, 'theme must be a theme id');
  if (look.layout !== undefined) {
    if (!look.layout || typeof look.layout !== 'object') fail(where, 'layout must be an object');
    for (const [k, v] of Object.entries(look.layout)) if (!['hero', 'section', 'services', 'footer'].includes(k) || !LOOK[k].includes(v)) fail(where, `layout ${k} "${v}" isn't one the studio draws`);
  }
  if (look.type !== undefined) {
    if (!look.type || typeof look.type !== 'object') fail(where, 'type must be an object');
    for (const [role, t] of Object.entries(look.type)) {
      if (!LOOK.typeRoles.includes(role)) fail(where, `unknown type role "${role}"`);
      checkType(t, `${where} type ${role}`);
    }
  }
  if (look.shape !== undefined) {
    const s = look.shape;
    if (!s || typeof s !== 'object') fail(where, 'shape must be an object');
    for (const k of Object.keys(s)) if (!['radius', 'border', 'shadow'].includes(k)) fail(where, `unknown shape setting "${k}"`);
    if (s.radius !== undefined && !inRange(s.radius, 0, 48)) fail(where, 'radius must be 0 to 48 px');
    if (s.border !== undefined && !inRange(s.border, 0, 6)) fail(where, 'border must be 0 to 6 px');
    if (s.shadow !== undefined && !LOOK.shadow.includes(s.shadow)) fail(where, `shadow must be one of ${LOOK.shadow.join(', ')}`);
  }
  for (const k of ['spacing', 'button', 'picture']) if (look[k] !== undefined && !LOOK[k].includes(look[k])) fail(where, `${k} must be one of ${LOOK[k].join(', ')}`);
  return look;
}

export function checkTheme(th, where = 'theme', fontTokens = null) {
  checkItem(th, where);
  where = `${where} ${th.id}`;
  const c = th.colors || {};
  for (const k of ['brand', 'text', 'background', 'accent']) if (!HEX.test(c[k] || '')) fail(where, `colors.${k} must be #rrggbb`);
  if (c.surface !== undefined && !HEX.test(c.surface)) fail(where, 'colors.surface must be #rrggbb');
  if (th.fonts !== undefined) {
    for (const k of Object.keys(th.fonts)) if (!['heading', 'body'].includes(k)) fail(where, `unknown font role "${k}"`);
    for (const f of Object.values(th.fonts)) if (fontTokens && !fontTokens.has(f)) fail(where, `font "${f}" isn't one of the site's self-hosted fonts (src/lib/fonts.mjs)`);
  }
  const { theme, ...look } = { layout: th.layout, type: th.type, shape: th.shape, spacing: th.spacing, button: th.button, picture: th.picture };
  checkLook(Object.fromEntries(Object.entries(look).filter(([, v]) => v !== undefined)), where);
  return th;
}

// ---------- 3D objects drawn with CSS faces ----------
export const FACE_OPS = Object.freeze({ rotateX: 'deg', rotateY: 'deg', rotateZ: 'deg', translateX: 's', translateY: 's', translateZ: 's', scale: '' });
const FACE_CLASSES = ['flat', 'hoop', 'disc'];

export function checkShape(sh, where = 'shape') {
  checkItem(sh, where);
  where = `${where} ${sh.id}`;
  if (!Array.isArray(sh.faces) || !sh.faces.length || sh.faces.length > 12) fail(where, 'needs 1 to 12 faces');
  for (const f of sh.faces) {
    if (!inRange(f.w, 0.01, 3) || !inRange(f.h, 0.01, 3)) fail(where, 'face w and h must be 0.01 to 3 (units of the layer size)');
    if (f.y !== undefined && !inRange(f.y, -3, 3)) fail(where, 'face y must be -3 to 3');
    if (f.shade !== undefined && !inRange(f.shade, -1, 1)) fail(where, 'face shade must be -1 to 1');
    if (f.cls !== undefined && !FACE_CLASSES.includes(f.cls)) fail(where, `face cls must be one of ${FACE_CLASSES.join(', ')}`);
    if (!Array.isArray(f.ops) || f.ops.length > 8) fail(where, 'face ops must be a list of at most 8');
    for (const op of f.ops) {
      if (!Array.isArray(op) || op.length !== 2 || !Object.hasOwn(FACE_OPS, op[0]) || !num(op[1])) fail(where, `face op ${JSON.stringify(op)} isn't allowed`);
      if (op[0] === 'scale' ? !inRange(op[1], 0.05, 4) : FACE_OPS[op[0]] === 's' ? !inRange(op[1], -3, 3) : !inRange(op[1], -720, 720)) fail(where, `face op ${op[0]} ${op[1]} is out of range`);
    }
  }
  return sh;
}

// A checked face's ops as a CSS transform; sizes are in units of the layer (--s).
export function faceTransform(ops) {
  return ops.map(([op, n]) => {
    const unit = FACE_OPS[op];
    return unit === 's' ? `${op}(calc(var(--s) * ${n}))` : `${op}(${n}${unit})`;
  }).join(' ') || 'none';
}

// ---------- templates, palettes, symbols ----------
export function checkTemplate(t, where = 'template') {
  checkItem(t, where);
  if (t.theme !== undefined && !(typeof t.theme === 'string' && ID.test(t.theme))) fail(`${where} ${t.id}`, 'theme must be a theme id');
  if (!t.doc || typeof t.doc !== 'object' || !t.doc.config || !t.doc.creative) fail(`${where} ${t.id}`, 'doc must be a whole studio document (config and creative)');
  return t;
}

export function checkPalette(p, where = 'palette') {
  checkItem(p, where);
  for (const k of ['background', 'surface', 'text', 'accent', 'highlight']) if (!HEX.test(p.roles?.[k] || '')) fail(`${where} ${p.id}`, `roles.${k} must be #rrggbb`);
  return p;
}

export function checkSymbol(s, where = 'symbol') {
  checkItem(s, where);
  if (typeof s.char !== 'string' || !s.char || [...s.char].length > 8 || /[<>&"'\\]/.test(s.char) || /[\u0000-\u001f]/.test(s.char)) fail(`${where} ${s.id}`, 'char must be a short Unicode symbol');
  return s;
}
