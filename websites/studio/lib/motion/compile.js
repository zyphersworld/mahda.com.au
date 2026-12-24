/**
 * Compile a TEXT_ANIMATIONS / SCENE_MOTION item into WAAPI-ready timing.
 * Pure: no DOM. Params stay data; this only reads them.
 */
import { EASINGS } from './easings.js?v=9c3b0e2';

const own = (obj, key) => Object.hasOwn(obj, key);

export function cleanMotionValues(item, values = {}) {
  const out = {};
  for (const p of item.params || []) {
    const v = values?.[p.key];
    if (p.type === 'range') {
      const n = Number(v);
      out[p.key] = Number.isFinite(n) ? Math.min(p.max, Math.max(p.min, n)) : p.default;
    } else if (p.type === 'color') {
      out[p.key] = typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : p.default;
    } else if (p.type === 'toggle') {
      out[p.key] = typeof v === 'boolean' ? v : p.default;
    } else {
      out[p.key] = (p.options || []).some((o) => (Array.isArray(o) ? o[0] : o) === v) ? v : p.default;
    }
  }
  return out;
}

export function compileMotion(item, values = {}, { reducedMotion = false } = {}) {
  if (!item || !Array.isArray(item.keyframes)) throw new Error('Unknown motion item');
  const cleaned = cleanMotionValues(item, values);
  const easingKey = own(EASINGS, cleaned.easing) ? cleaned.easing : item.easing;
  const durationMs = Math.round(cleaned.durationMs ?? item.durationMs);
  const staggerMs = item.split === 'whole' ? 0 : Math.round(cleaned.staggerMs ?? item.staggerMs);
  const frames = reducedMotion
    ? [item.keyframes.at(-1), item.keyframes.at(-1)].map((frame, i) => ({ ...frame, offset: i }))
    : item.keyframes.map((frame) => ({ ...frame }));
  return Object.freeze({
    id: item.id,
    split: item.split,
    keyframes: Object.freeze(frames.map(Object.freeze)),
    durationMs: reducedMotion ? 1 : durationMs,
    staggerMs: reducedMotion ? 0 : staggerMs,
    easing: EASINGS[easingKey] || EASINGS.gentle,
    easingKey,
    values: Object.freeze(cleaned),
    reducedMotion: !!reducedMotion,
  });
}

export function findMotion(id, text = [], scene = []) {
  return text.find((entry) => entry.id === id) || scene.find((entry) => entry.id === id) || null;
}
