// Shared fill schema for Studio round 6. Pure data helpers: no DOM, no GPU.
// Claude's property panel builds controls from each item's `params` list.

export const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX = /^#[0-9a-f]{6}$/i;
const KEY = /^[a-z][a-zA-Z0-9]{0,23}$/;
const TYPES = new Set(['range', 'color', 'toggle', 'select']);

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const text = (v, max = 80) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

export function selectOptions(param) {
  return (Array.isArray(param?.options) ? param.options : []).map((option) => (
    Array.isArray(option) ? [String(option[0]), String(option[1] ?? option[0])] : [String(option), String(option)]
  ));
}

export function checkParams(params, where = 'params') {
  if (!Array.isArray(params) || params.length < 4 || params.length > 8) {
    throw new Error(`${where}: fills need 4 to 8 params`);
  }
  const keys = new Set();
  for (const param of params) {
    if (!param || !KEY.test(param.key || '')) throw new Error(`${where}: param key "${param?.key}" must be camelCase`);
    if (keys.has(param.key)) throw new Error(`${where}: param "${param.key}" is listed twice`);
    keys.add(param.key);
    if (!text(param.label, 32)) throw new Error(`${where}: param "${param.key}" needs a label`);
    if (!TYPES.has(param.type)) throw new Error(`${where}: param "${param.key}" type must be range, color, toggle or select`);
    if (param.type === 'range') {
      if (![param.min, param.max, param.step, param.default].every(num) || param.min >= param.max || param.step <= 0) {
        throw new Error(`${where}: range "${param.key}" needs min < max, step > 0 and a default`);
      }
      if (param.default < param.min || param.default > param.max) {
        throw new Error(`${where}: range "${param.key}" default is outside min and max`);
      }
    } else if (param.type === 'color') {
      if (!HEX.test(param.default || '')) throw new Error(`${where}: colour "${param.key}" default must be #rrggbb`);
    } else if (param.type === 'toggle') {
      if (typeof param.default !== 'boolean') throw new Error(`${where}: toggle "${param.key}" default must be true or false`);
    } else {
      const options = selectOptions(param);
      if (!options.length || !options.some(([value]) => value === param.default)) {
        throw new Error(`${where}: select "${param.key}" needs options that include its default`);
      }
    }
  }
  return params;
}

export function checkFill(fill, where = 'fill') {
  if (!fill || typeof fill !== 'object') throw new Error(`${where}: not an object`);
  if (typeof fill.id !== 'string' || !ID.test(fill.id) || fill.id.length > 48) {
    throw new Error(`${where}: id "${fill?.id}" must be kebab-case`);
  }
  where = `${where} ${fill.id}`;
  if (!text(fill.name, 48)) throw new Error(`${where}: needs a short name`);
  if (!text(fill.group, 40)) throw new Error(`${where}: needs a group`);
  if (!Array.isArray(fill.tags) || fill.tags.length > 16 || !fill.tags.every((tag) => typeof tag === 'string' && /^[a-z0-9 -]{1,24}$/.test(tag))) {
    throw new Error(`${where}: tags must be lower-case words`);
  }
  checkParams(fill.params, where);
  const variations = fill.variations;
  if (!Array.isArray(variations) || variations.length < 2 || variations.length > 3) {
    throw new Error(`${where}: needs 2 or 3 named variations`);
  }
  const seen = new Set();
  const keys = new Set(fill.params.map((param) => param.key));
  for (const variation of variations) {
    if (!variation || typeof variation.id !== 'string' || !ID.test(variation.id)) {
      throw new Error(`${where}: variation id must be kebab-case`);
    }
    if (seen.has(variation.id)) throw new Error(`${where}: variation "${variation.id}" is used twice`);
    seen.add(variation.id);
    if (!text(variation.name, 48)) throw new Error(`${where}: variation "${variation.id}" needs a name`);
    if (!variation.values || typeof variation.values !== 'object' || Array.isArray(variation.values)) {
      throw new Error(`${where}: variation "${variation.id}" needs values`);
    }
    for (const key of Object.keys(variation.values)) {
      if (!keys.has(key)) throw new Error(`${where}: variation "${variation.id}" has unknown key "${key}"`);
    }
  }
  if (typeof fill.fallback !== 'string' || !fill.fallback.trim()) throw new Error(`${where}: needs a CSS fallback`);
  if (typeof fill.fragment !== 'string' || !fill.fragment.includes('void main')) {
    throw new Error(`${where}: needs original fragment source`);
  }
  return fill;
}

export function cleanValues(params = [], values = {}) {
  const out = {};
  for (const param of params) {
    const value = values?.[param.key];
    if (param.type === 'range') {
      const n = Number(value);
      out[param.key] = Number.isFinite(n) && value !== '' && value !== null ? Math.min(param.max, Math.max(param.min, n)) : param.default;
    } else if (param.type === 'color') {
      out[param.key] = HEX.test(value || '') ? String(value).toLowerCase() : param.default;
    } else if (param.type === 'toggle') {
      out[param.key] = typeof value === 'boolean' ? value : param.default;
    } else {
      out[param.key] = selectOptions(param).some(([option]) => option === value) ? value : param.default;
    }
  }
  return out;
}

export function defaultsOf(fill) {
  return cleanValues(fill.params, {});
}

export function hexToRgb(hex) {
  const value = HEX.test(hex || '') ? hex : '#000000';
  return [
    parseInt(value.slice(1, 3), 16) / 255,
    parseInt(value.slice(3, 5), 16) / 255,
    parseInt(value.slice(5, 7), 16) / 255,
  ];
}

export function fallbackFromFill(fill, values = {}) {
  const cleaned = cleanValues(fill.params, values);
  const colors = fill.params.filter((param) => param.type === 'color').map((param) => cleaned[param.key]);
  if (typeof fill.fallbackFor === 'function') return fill.fallbackFor(cleaned);
  if (colors.length >= 3) {
    return `radial-gradient(ellipse at 78% 18%, ${colors[2]}, transparent 42%), radial-gradient(ellipse at 22% 78%, ${colors[1]}, transparent 52%), linear-gradient(160deg, ${colors[0]}, ${colors[1]})`;
  }
  if (colors.length === 2) return `linear-gradient(150deg, ${colors[0]}, ${colors[1]})`;
  if (colors.length === 1) return `linear-gradient(160deg, ${colors[0]}, #10151c)`;
  return fill.fallback;
}

export function publicFill(fill) {
  return {
    id: fill.id,
    name: fill.name,
    group: fill.group,
    tags: [...fill.tags],
    params: fill.params.map((param) => {
      const item = { key: param.key, label: param.label, type: param.type, default: param.default };
      if (param.type === 'range') Object.assign(item, { min: param.min, max: param.max, step: param.step });
      if (param.type === 'select') item.options = selectOptions(param);
      return item;
    }),
    variations: fill.variations.map((variation) => ({ id: variation.id, name: variation.name, values: { ...variation.values } })),
    fallback: fill.fallback,
    // Legacy aliases so the current studio picker and asset demo keep working.
    label: fill.name,
    preset: fill.id,
    palettes: fill.palettes ? [...fill.palettes] : [],
  };
}
