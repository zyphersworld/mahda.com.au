/**
 * Shared helpers for the round-6 motion library. Pure data builders only:
 * no DOM, no window, no load-time side effects.
 */
export const SPLITS = Object.freeze(['whole', 'line', 'word', 'letter']);
export const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX = /^#[0-9a-f]{6}$/i;

export const freeze = (value) => {
  if (Array.isArray(value)) return Object.freeze(value.map(freeze));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = freeze(v);
    return Object.freeze(out);
  }
  return value;
};

export const kf = (offset, transform = 'none', opacity = 1, filter = 'none', clipPath = 'none') =>
  ({ offset, transform, opacity, filter, clipPath });

export const range = (key, label, min, max, step, def) =>
  ({ key, label, type: 'range', min, max, step, default: def });
export const color = (key, label, def) =>
  ({ key, label, type: 'color', default: def });
export const toggle = (key, label, def) =>
  ({ key, label, type: 'toggle', default: def });
export const select = (key, label, options, def) =>
  ({ key, label, type: 'select', options, default: def });

export const EASING_OPTIONS = Object.freeze([
  ['gentle', 'Gentle'], ['cinematic', 'Cinematic'], ['spring', 'Spring'], ['linear', 'Linear'],
  ['smooth', 'Smooth'], ['ease-out', 'Ease out'], ['cubic-out', 'Cubic out'], ['expo-out', 'Expo out'],
  ['sine-in-out', 'Sine in-out'], ['quad-out', 'Quad out'], ['back-out', 'Back out'],
]);

export const DIRECTION_OPTIONS = Object.freeze([
  ['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right'],
]);

export function timingParams({ durationMs, staggerMs, easing, distance = 1, intensity = 1, extra = [] }) {
  return [
    range('durationMs', 'Duration', 200, 3000, 20, durationMs),
    range('staggerMs', 'Stagger', 0, 120, 5, staggerMs),
    range('distance', 'Distance', 0.4, 1.8, 0.05, distance),
    range('intensity', 'Intensity', 0.4, 1.6, 0.05, intensity),
    select('easing', 'Easing', EASING_OPTIONS, easing),
    ...extra,
  ];
}

export function item(spec) {
  return freeze({
    id: spec.id,
    name: spec.name,
    group: spec.group,
    tags: spec.tags,
    split: spec.split,
    keyframes: spec.keyframes,
    durationMs: spec.durationMs,
    easing: spec.easing,
    staggerMs: spec.staggerMs,
    params: spec.params,
  });
}

const text = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const num = (v) => typeof v === 'number' && Number.isFinite(v);

export function checkMotionItem(entry, easings, where = 'motion') {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`${where}: not an object`);
  if (typeof entry.id !== 'string' || !ID.test(entry.id) || entry.id.length > 48) throw new Error(`${where}: id must be kebab-case`);
  where = `${where} ${entry.id}`;
  if (!text(entry.name, 48)) throw new Error(`${where}: needs a short name`);
  if (!text(entry.group, 40)) throw new Error(`${where}: needs a group`);
  if (!Array.isArray(entry.tags) || entry.tags.length > 16 || !entry.tags.every((t) => typeof t === 'string' && /^[a-z0-9 -]{1,24}$/.test(t))) {
    throw new Error(`${where}: tags must be lower-case words`);
  }
  if (!SPLITS.includes(entry.split)) throw new Error(`${where}: split must be whole, line, word or letter`);
  if (!Array.isArray(entry.keyframes) || entry.keyframes.length < 2) throw new Error(`${where}: needs at least two keyframes`);
  let prev = -1;
  for (const frame of entry.keyframes) {
    if (!frame || typeof frame !== 'object') throw new Error(`${where}: keyframe must be an object`);
    if (!num(frame.offset) || frame.offset < 0 || frame.offset > 1 || frame.offset < prev) throw new Error(`${where}: keyframe offset must rise from 0 to 1`);
    prev = frame.offset;
    for (const key of ['transform', 'filter', 'clipPath']) {
      if (typeof frame[key] !== 'string' || !frame[key]) throw new Error(`${where}: keyframe ${key} must be a string`);
    }
    if (!num(frame.opacity) || frame.opacity < 0 || frame.opacity > 1) throw new Error(`${where}: keyframe opacity must be 0 to 1`);
  }
  if (entry.keyframes[0].offset !== 0 || entry.keyframes.at(-1).offset !== 1) throw new Error(`${where}: keyframes must start at 0 and end at 1`);
  if (!Number.isInteger(entry.durationMs) || entry.durationMs < 100 || entry.durationMs > 3000) throw new Error(`${where}: durationMs must be 100 to 3000`);
  if (typeof entry.easing !== 'string' || !Object.hasOwn(easings, entry.easing)) throw new Error(`${where}: easing must be an EASINGS key`);
  if (!Number.isInteger(entry.staggerMs) || entry.staggerMs < 0 || entry.staggerMs > 120) throw new Error(`${where}: staggerMs must be 0 to 120`);
  if (entry.split === 'whole' && entry.staggerMs !== 0) throw new Error(`${where}: whole split cannot stagger`);
  if (!Array.isArray(entry.params) || entry.params.length < 4 || entry.params.length > 8) throw new Error(`${where}: params must list 4 to 8 controls`);
  const keys = new Set();
  for (const p of entry.params) {
    if (!p || !/^[a-z][a-zA-Z0-9]{0,23}$/.test(p.key || '')) throw new Error(`${where}: param key must be camelCase`);
    if (keys.has(p.key)) throw new Error(`${where}: param "${p.key}" is listed twice`);
    keys.add(p.key);
    if (!text(p.label, 32)) throw new Error(`${where}: param "${p.key}" needs a label`);
    if (p.type === 'range') {
      if (![p.min, p.max, p.step, p.default].every(num) || p.min >= p.max || p.step <= 0) throw new Error(`${where}: range "${p.key}" is invalid`);
      if (p.default < p.min || p.default > p.max) throw new Error(`${where}: range "${p.key}" default is outside min and max`);
    } else if (p.type === 'color') {
      if (!HEX.test(p.default || '')) throw new Error(`${where}: colour "${p.key}" default must be #rrggbb`);
    } else if (p.type === 'toggle') {
      if (typeof p.default !== 'boolean') throw new Error(`${where}: toggle "${p.key}" default must be boolean`);
    } else if (p.type === 'select') {
      if (!Array.isArray(p.options) || !p.options.length || !p.options.every((o) => Array.isArray(o) && o.length === 2 && typeof o[0] === 'string' && typeof o[1] === 'string')) {
        throw new Error(`${where}: select "${p.key}" options must be [value, label] pairs`);
      }
      if (!p.options.some(([v]) => v === p.default)) throw new Error(`${where}: select "${p.key}" default must be an option`);
    } else throw new Error(`${where}: param "${p.key}" type must be range, color, toggle or select`);
  }
  if (typeof entry === 'function' || entry.keyframes.some((f) => typeof f === 'function')) throw new Error(`${where}: items must be plain data`);
  return entry;
}

export function checkMotionLibrary(list, easings, where) {
  if (!Array.isArray(list) || !list.length) throw new Error(`${where}: expected a non-empty array`);
  const seen = new Set();
  for (const [i, entry] of list.entries()) {
    checkMotionItem(entry, easings, `${where}[${i}]`);
    if (seen.has(entry.id)) throw new Error(`${where}: id "${entry.id}" is used twice`);
    seen.add(entry.id);
  }
  return list;
}
