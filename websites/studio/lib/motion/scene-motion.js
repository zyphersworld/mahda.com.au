/**
 * Whole-scene motion for Studio round 6. Plain serializable data only.
 * Same item shape as TEXT_ANIMATIONS; split is always whole, stagger is 0.
 */
import { kf, item, timingParams, select, range, DIRECTION_OPTIONS } from './schema.js?v=9546a95';

const p3 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) =>
  `perspective(900px) translate3d(${x}px,${y}px,${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${s})`;

export const SCENE_MOTION = Object.freeze([
  item({
    id: 'cinema-fade-scale', name: 'Cinema fade-scale', group: 'Entrances', tags: ['entrance', 'cinema', 'fade'],
    split: 'whole', durationMs: 1100, easing: 'cinematic', staggerMs: 0,
    keyframes: [
      kf(0, 'scale(1.08)', 0),
      kf(1, 'scale(1)', 1),
    ],
    params: timingParams({ durationMs: 1100, staggerMs: 0, easing: 'cinematic' }),
  }),
  item({
    id: 'iris-reveal', name: 'Iris reveal', group: 'Entrances', tags: ['entrance', 'iris', 'clip'],
    split: 'whole', durationMs: 1200, easing: 'gentle', staggerMs: 0,
    keyframes: [
      kf(0, 'scale(1.02)', 0.35, 'none', 'circle(0% at 50% 50%)'),
      kf(0.7, 'scale(1)', 1, 'none', 'circle(78% at 50% 50%)'),
      kf(1, 'scale(1)', 1, 'none', 'circle(120% at 50% 50%)'),
    ],
    params: timingParams({ durationMs: 1200, staggerMs: 0, easing: 'gentle' }),
  }),
  item({
    id: 'editorial-curtain', name: 'Editorial curtain', group: 'Entrances', tags: ['entrance', 'curtain', 'editorial'],
    split: 'whole', durationMs: 980, easing: 'expo-out', staggerMs: 0,
    keyframes: [
      kf(0, 'translateY(1.2em)', 0.2, 'none', 'inset(0 0 100% 0)'),
      kf(1, 'translateY(0)', 1, 'none', 'inset(0 0 0 0)'),
    ],
    params: timingParams({ durationMs: 980, staggerMs: 0, easing: 'expo-out', extra: [select('direction', 'Direction', DIRECTION_OPTIONS, 'up')] }),
  }),
  item({
    id: 'gentle-rise', name: 'Gentle rise', group: 'Entrances', tags: ['entrance', 'rise', 'soft'],
    split: 'whole', durationMs: 860, easing: 'gentle', staggerMs: 0,
    keyframes: [
      kf(0, 'translateY(1.1em)', 0),
      kf(1, 'translateY(0)', 1),
    ],
    params: timingParams({ durationMs: 860, staggerMs: 0, easing: 'gentle' }),
  }),
  item({
    id: 'ken-burns-push', name: 'Ken Burns push', group: 'Camera', tags: ['camera', 'ken burns', 'push'],
    split: 'whole', durationMs: 2800, easing: 'sine-in-out', staggerMs: 0,
    keyframes: [
      kf(0, 'scale(1) translate3d(0,0,0)', 1),
      kf(1, 'scale(1.12) translate3d(-1.5%, -1%, 0)', 1),
    ],
    params: timingParams({ durationMs: 2800, staggerMs: 0, easing: 'sine-in-out', extra: [range('zoom', 'Zoom', 1.04, 1.22, 0.01, 1.12)] }),
  }),
  item({
    id: 'pan-drift', name: 'Pan drift', group: 'Camera', tags: ['camera', 'pan', 'drift'],
    split: 'whole', durationMs: 2400, easing: 'sine-in-out', staggerMs: 0,
    keyframes: [
      kf(0, 'translate3d(-2.4%, 0, 0) scale(1.06)', 1),
      kf(1, 'translate3d(2.4%, 0, 0) scale(1.06)', 1),
    ],
    params: timingParams({ durationMs: 2400, staggerMs: 0, easing: 'sine-in-out', extra: [select('direction', 'Direction', DIRECTION_OPTIONS, 'right')] }),
  }),
  item({
    id: 'parallax-tilt', name: 'Parallax tilt', group: 'Camera', tags: ['camera', 'parallax', 'tilt'],
    split: 'whole', durationMs: 1600, easing: 'gentle', staggerMs: 0,
    keyframes: [
      kf(0, p3(0, 10, -30, 6, -8, 0, 1.04), 1),
      kf(1, p3(0, 0, 0, 0, 0, 0, 1), 1),
    ],
    params: timingParams({ durationMs: 1600, staggerMs: 0, easing: 'gentle', extra: [range('tilt', 'Tilt', 2, 12, 0.5, 6)] }),
  }),
  item({
    id: 'rack-focus', name: 'Rack-focus settle', group: 'Camera', tags: ['camera', 'focus', 'rack'],
    split: 'whole', durationMs: 1400, easing: 'sine-in-out', staggerMs: 0,
    keyframes: [
      kf(0, 'scale(1.04)', 0.55, 'blur(12px)'),
      kf(0.65, 'scale(1.01)', 1, 'blur(2px)'),
      kf(1, 'scale(1)', 1, 'blur(0px)'),
    ],
    params: timingParams({ durationMs: 1400, staggerMs: 0, easing: 'sine-in-out', extra: [range('blur', 'Blur', 4, 18, 1, 12)] }),
  }),
  item({
    id: 'cross-dissolve', name: 'Cross-dissolve', group: 'Transitions', tags: ['transition', 'dissolve', 'fade'],
    split: 'whole', durationMs: 900, easing: 'smooth', staggerMs: 0,
    keyframes: [
      kf(0, 'none', 0),
      kf(1, 'none', 1),
    ],
    params: timingParams({ durationMs: 900, staggerMs: 0, easing: 'smooth' }),
  }),
  item({
    id: 'directional-whip', name: 'Directional whip', group: 'Transitions', tags: ['transition', 'whip', 'pan'],
    split: 'whole', durationMs: 720, easing: 'expo-out', staggerMs: 0,
    keyframes: [
      kf(0, 'translateX(-8%)', 0.2, 'blur(8px)'),
      kf(1, 'translateX(0)', 1, 'blur(0px)'),
    ],
    params: timingParams({ durationMs: 720, staggerMs: 0, easing: 'expo-out', extra: [select('direction', 'Direction', DIRECTION_OPTIONS, 'left')] }),
  }),
  item({
    id: 'broadcast-wipe', name: 'Broadcast wipe', group: 'Transitions', tags: ['transition', 'wipe', 'broadcast'],
    split: 'whole', durationMs: 780, easing: 'cubic-out', staggerMs: 0,
    keyframes: [
      kf(0, 'none', 1, 'none', 'inset(0 100% 0 0)'),
      kf(1, 'none', 1, 'none', 'inset(0 0 0 0)'),
    ],
    params: timingParams({ durationMs: 780, staggerMs: 0, easing: 'cubic-out', extra: [select('direction', 'Direction', DIRECTION_OPTIONS, 'left')] }),
  }),
  item({
    id: 'zoom-through', name: 'Zoom-through', group: 'Transitions', tags: ['transition', 'zoom', 'through'],
    split: 'whole', durationMs: 840, easing: 'cinematic', staggerMs: 0,
    keyframes: [
      kf(0, 'scale(0.72)', 0),
      kf(0.7, 'scale(1.04)', 1),
      kf(1, 'scale(1)', 1),
    ],
    params: timingParams({ durationMs: 840, staggerMs: 0, easing: 'cinematic' }),
  }),
]);
