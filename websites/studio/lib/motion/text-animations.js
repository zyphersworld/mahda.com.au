/**
 * Text-layer animations for Studio round 6. Plain serializable data only.
 * Each item matches agents#16: id, name, group, tags, split, keyframes,
 * durationMs, easing, staggerMs, params. Keyframes are reversible (offset 0→1).
 */
import { kf, item, timingParams, select, toggle, range, DIRECTION_OPTIONS } from './schema.js?v=110a354';

const dir = select('direction', 'Direction', DIRECTION_OPTIONS, 'up');
const glow = (hex) => ({ key: 'glow', label: 'Glow colour', type: 'color', default: hex });

const p3 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) =>
  `perspective(700px) translate3d(${x}px,${y}px,${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${s})`;

export const TEXT_ANIMATIONS = Object.freeze([
  item({
    id: 'masked-rise', name: 'Masked rise', group: 'Reveals', tags: ['reveal', 'mask', 'rise'],
    split: 'word', durationMs: 780, easing: 'cinematic', staggerMs: 55,
    keyframes: [
      kf(0, 'translateY(0.85em)', 0, 'none', 'inset(100% 0 0 0)'),
      kf(0.55, 'translateY(0.12em)', 1, 'none', 'inset(18% 0 0 0)'),
      kf(1, 'translateY(0)', 1, 'none', 'inset(0 0 0 0)'),
    ],
    params: timingParams({ durationMs: 780, staggerMs: 55, easing: 'cinematic', extra: [dir] }),
  }),
  item({
    id: 'curtain-wipe', name: 'Curtain wipe', group: 'Reveals', tags: ['reveal', 'wipe', 'curtain'],
    split: 'line', durationMs: 820, easing: 'expo-out', staggerMs: 70,
    keyframes: [
      kf(0, 'translateX(-0.35em)', 0.2, 'none', 'inset(0 100% 0 0)'),
      kf(1, 'translateX(0)', 1, 'none', 'inset(0 0 0 0)'),
    ],
    params: timingParams({ durationMs: 820, staggerMs: 70, easing: 'expo-out', extra: [select('direction', 'Direction', DIRECTION_OPTIONS, 'left')] }),
  }),
  item({
    id: 'blur-to-sharp', name: 'Blur to sharp', group: 'Reveals', tags: ['reveal', 'blur', 'focus'],
    split: 'word', durationMs: 900, easing: 'gentle', staggerMs: 40,
    keyframes: [
      kf(0, 'scale(1.04)', 0, 'blur(10px)', 'none'),
      kf(0.6, 'scale(1.01)', 1, 'blur(2px)', 'none'),
      kf(1, 'scale(1)', 1, 'blur(0px)', 'none'),
    ],
    params: timingParams({ durationMs: 900, staggerMs: 40, easing: 'gentle', extra: [range('blur', 'Blur', 2, 16, 1, 10)] }),
  }),
  item({
    id: 'ink-bleed', name: 'Ink bleed', group: 'Reveals', tags: ['reveal', 'ink', 'organic'],
    split: 'letter', durationMs: 960, easing: 'sine-in-out', staggerMs: 22,
    keyframes: [
      kf(0, 'scale(1.18)', 0, 'blur(8px)', 'circle(0% at 50% 60%)'),
      kf(0.45, 'scale(1.04)', 0.7, 'blur(3px)', 'circle(55% at 50% 55%)'),
      kf(1, 'scale(1)', 1, 'blur(0px)', 'circle(120% at 50% 50%)'),
    ],
    params: timingParams({ durationMs: 960, staggerMs: 22, easing: 'sine-in-out', extra: [toggle('softEdge', 'Soft edge', true)] }),
  }),
  item({
    id: 'elastic-slam', name: 'Elastic slam', group: 'Kinetic type', tags: ['kinetic', 'elastic', 'slam'],
    split: 'word', durationMs: 980, easing: 'cinematic', staggerMs: 48,
    keyframes: [
      kf(0, 'translateY(-0.9em) scale(1.28)', 0),
      kf(0.42, 'translateY(0.08em) scale(0.94)', 1),
      kf(0.68, 'translateY(-0.03em) scale(1.04)', 1),
      kf(1, 'translateY(0) scale(1)', 1),
    ],
    params: timingParams({ durationMs: 980, staggerMs: 48, easing: 'cinematic', extra: [dir] }),
  }),
  item({
    id: 'cascade-tilt', name: 'Cascade tilt', group: 'Kinetic type', tags: ['kinetic', 'tilt', 'cascade'],
    split: 'letter', durationMs: 860, easing: 'cubic-out', staggerMs: 28,
    keyframes: [
      kf(0, 'translateY(0.55em) rotate(-14deg)', 0),
      kf(0.62, 'translateY(-0.04em) rotate(3deg)', 1),
      kf(1, 'translateY(0) rotate(0deg)', 1),
    ],
    params: timingParams({ durationMs: 860, staggerMs: 28, easing: 'cubic-out', extra: [range('tilt', 'Tilt', 4, 22, 1, 14)] }),
  }),
  item({
    id: 'tracking-breathe', name: 'Tracking breathe', group: 'Kinetic type', tags: ['kinetic', 'tracking', 'breathe'],
    split: 'whole', durationMs: 1100, easing: 'sine-in-out', staggerMs: 0,
    keyframes: [
      kf(0, 'scaleX(1.18)', 0, 'none', 'none'),
      kf(0.55, 'scaleX(0.98)', 1),
      kf(1, 'scaleX(1)', 1),
    ],
    params: timingParams({ durationMs: 1100, staggerMs: 0, easing: 'sine-in-out', extra: [range('tracking', 'Tracking', 0.04, 0.28, 0.01, 0.12)] }),
  }),
  item({
    id: 'stagger-scale', name: 'Staggered scale', group: 'Kinetic type', tags: ['kinetic', 'scale', 'stagger'],
    split: 'letter', durationMs: 740, easing: 'back-out', staggerMs: 24,
    keyframes: [
      kf(0, 'scale(0.35)', 0),
      kf(0.7, 'scale(1.08)', 1),
      kf(1, 'scale(1)', 1),
    ],
    params: timingParams({ durationMs: 740, staggerMs: 24, easing: 'back-out' }),
  }),
  item({
    id: 'typewriter-cursor', name: 'Typewriter cursor', group: 'Typewriter', tags: ['typewriter', 'cursor', 'reveal'],
    split: 'letter', durationMs: 1200, easing: 'linear', staggerMs: 38,
    keyframes: [
      kf(0, 'none', 0),
      kf(0.08, 'none', 1),
      kf(1, 'none', 1),
    ],
    params: timingParams({ durationMs: 1200, staggerMs: 38, easing: 'linear', extra: [toggle('caret', 'Show caret', true)] }),
  }),
  item({
    id: 'split-flap', name: 'Split-flap', group: 'Typewriter', tags: ['split flap', 'airport', 'flip'],
    split: 'letter', durationMs: 880, easing: 'cubic-out', staggerMs: 32,
    keyframes: [
      kf(0, p3(0, 0, 0, -92), 0.15),
      kf(0.55, p3(0, 0, 0, 12), 1),
      kf(1, p3(), 1),
    ],
    params: timingParams({ durationMs: 880, staggerMs: 32, easing: 'cubic-out', extra: [range('flip', 'Flip angle', 50, 100, 2, 92)] }),
  }),
  item({
    id: 'terminal-decode', name: 'Terminal decode', group: 'Typewriter', tags: ['scramble', 'decode', 'terminal'],
    split: 'letter', durationMs: 1040, easing: 'quad-out', staggerMs: 26,
    keyframes: [
      kf(0, 'translateY(0.12em)', 0.15, 'blur(4px)'),
      kf(0.35, 'translateY(-0.04em)', 0.55, 'blur(2px)'),
      kf(0.7, 'translateY(0.02em)', 0.85, 'blur(0.6px)'),
      kf(1, 'translateY(0)', 1, 'blur(0px)'),
    ],
    params: timingParams({ durationMs: 1040, staggerMs: 26, easing: 'quad-out', extra: [range('noise', 'Noise', 0.2, 1, 0.05, 0.65)] }),
  }),
  item({
    id: 'sine-wave', name: 'Sine wave float', group: 'Liquid and wave', tags: ['wave', 'float', 'sine'],
    split: 'letter', durationMs: 980, easing: 'sine-in-out', staggerMs: 30,
    keyframes: [
      kf(0, 'translateY(0.55em)', 0),
      kf(0.35, 'translateY(-0.18em)', 1),
      kf(0.7, 'translateY(0.08em)', 1),
      kf(1, 'translateY(0)', 1),
    ],
    params: timingParams({ durationMs: 980, staggerMs: 30, easing: 'sine-in-out', extra: [range('amplitude', 'Amplitude', 0.2, 1.2, 0.05, 0.55)] }),
  }),
  item({
    id: 'ripple-swell', name: 'Ripple swell', group: 'Liquid and wave', tags: ['wave', 'ripple', 'swell'],
    split: 'word', durationMs: 920, easing: 'sine-in-out', staggerMs: 50,
    keyframes: [
      kf(0, 'scale(0.82) translateY(0.3em)', 0),
      kf(0.5, 'scale(1.06) translateY(-0.06em)', 1),
      kf(1, 'scale(1) translateY(0)', 1),
    ],
    params: timingParams({ durationMs: 920, staggerMs: 50, easing: 'sine-in-out' }),
  }),
  item({
    id: 'fluid-drift', name: 'Fluid drift', group: 'Liquid and wave', tags: ['liquid', 'drift', 'fluid'],
    split: 'word', durationMs: 1080, easing: 'gentle', staggerMs: 60,
    keyframes: [
      kf(0, 'translateX(-0.7em) translateY(0.25em) rotate(-4deg)', 0, 'blur(3px)'),
      kf(0.58, 'translateX(0.08em) translateY(-0.04em) rotate(1deg)', 1, 'blur(0.4px)'),
      kf(1, 'translateX(0) translateY(0) rotate(0deg)', 1, 'blur(0px)'),
    ],
    params: timingParams({ durationMs: 1080, staggerMs: 60, easing: 'gentle', extra: [select('direction', 'Direction', DIRECTION_OPTIONS, 'left')] }),
  }),
  item({
    id: 'perspective-fold', name: 'Perspective fold-in', group: '3D flips', tags: ['3d', 'fold', 'perspective'],
    split: 'line', durationMs: 940, easing: 'cubic-out', staggerMs: 80,
    keyframes: [
      kf(0, p3(0, 18, -40, -78), 0),
      kf(0.72, p3(0, -2, 6, 8), 1),
      kf(1, p3(), 1),
    ],
    params: timingParams({ durationMs: 940, staggerMs: 80, easing: 'cubic-out', extra: [dir] }),
  }),
  item({
    id: 'card-tumble', name: 'Card tumble', group: '3D flips', tags: ['3d', 'tumble', 'card'],
    split: 'word', durationMs: 1020, easing: 'expo-out', staggerMs: 46,
    keyframes: [
      kf(0, p3(-20, 16, -80, 18, -55, -12, 0.82), 0),
      kf(0.6, p3(6, -4, 12, -4, 10, 3, 1.04), 1),
      kf(1, p3(), 1),
    ],
    params: timingParams({ durationMs: 1020, staggerMs: 46, easing: 'expo-out' }),
  }),
  item({
    id: 'hinge-drop', name: 'Hinge drop', group: '3D flips', tags: ['3d', 'hinge', 'drop'],
    split: 'line', durationMs: 900, easing: 'back-out', staggerMs: 75,
    keyframes: [
      kf(0, p3(0, -8, 0, -88), 0),
      kf(0.7, p3(0, 2, 0, 10), 1),
      kf(1, p3(), 1),
    ],
    params: timingParams({ durationMs: 900, staggerMs: 75, easing: 'back-out', extra: [select('direction', 'Direction', DIRECTION_OPTIONS, 'down')] }),
  }),
  item({
    id: 'lower-third-slash', name: 'Lower-third slash', group: 'Broadcast', tags: ['broadcast', 'slash', 'lower third'],
    split: 'whole', durationMs: 640, easing: 'expo-out', staggerMs: 0,
    keyframes: [
      kf(0, 'translateX(-1.4em) skewX(-12deg)', 0, 'none', 'inset(0 100% 0 0)'),
      kf(1, 'translateX(0) skewX(0deg)', 1, 'none', 'inset(0 0 0 0)'),
    ],
    params: timingParams({ durationMs: 640, staggerMs: 0, easing: 'expo-out', extra: [select('direction', 'Direction', DIRECTION_OPTIONS, 'left')] }),
  }),
  item({
    id: 'newsroom-bar', name: 'Newsroom bar reveal', group: 'Broadcast', tags: ['broadcast', 'bar', 'newsroom'],
    split: 'line', durationMs: 700, easing: 'cubic-out', staggerMs: 55,
    keyframes: [
      kf(0, 'translateY(0.4em)', 0, 'none', 'inset(0 0 100% 0)'),
      kf(1, 'translateY(0)', 1, 'none', 'inset(0 0 0 0)'),
    ],
    params: timingParams({ durationMs: 700, staggerMs: 55, easing: 'cubic-out' }),
  }),
  item({
    id: 'chyron-slide', name: 'Chyron slide', group: 'Broadcast', tags: ['broadcast', 'chyron', 'slide'],
    split: 'whole', durationMs: 680, easing: 'cinematic', staggerMs: 0,
    keyframes: [
      kf(0, 'translateX(1.8em)', 0),
      kf(1, 'translateX(0)', 1),
    ],
    params: timingParams({ durationMs: 680, staggerMs: 0, easing: 'cinematic', extra: [select('direction', 'Direction', DIRECTION_OPTIONS, 'right')] }),
  }),
  item({
    id: 'neon-flicker', name: 'Neon flicker', group: 'Neon', tags: ['neon', 'flicker', 'glow'],
    split: 'whole', durationMs: 860, easing: 'linear', staggerMs: 0,
    keyframes: [
      kf(0, 'none', 0, 'brightness(0.4)'),
      kf(0.12, 'none', 1, 'brightness(1.6)'),
      kf(0.2, 'none', 0.25, 'brightness(0.6)'),
      kf(0.34, 'none', 1, 'brightness(1.45)'),
      kf(0.48, 'none', 0.55, 'brightness(0.85)'),
      kf(0.62, 'none', 1, 'brightness(1.2)'),
      kf(1, 'none', 1, 'brightness(1)'),
    ],
    params: timingParams({ durationMs: 860, staggerMs: 0, easing: 'linear', extra: [glow('#7cf0ff')] }),
  }),
  item({
    id: 'glow-pulse', name: 'Glow pulse', group: 'Neon', tags: ['neon', 'glow', 'pulse'],
    split: 'word', durationMs: 1000, easing: 'sine-in-out', staggerMs: 40,
    keyframes: [
      kf(0, 'scale(0.96)', 0.2, 'brightness(0.7)'),
      kf(0.5, 'scale(1.04)', 1, 'brightness(1.35)'),
      kf(1, 'scale(1)', 1, 'brightness(1)'),
    ],
    params: timingParams({ durationMs: 1000, staggerMs: 40, easing: 'sine-in-out', extra: [glow('#ffd27a')] }),
  }),
  item({
    id: 'ink-settle', name: 'Ink settle', group: 'Ink', tags: ['ink', 'settle', 'organic'],
    split: 'word', durationMs: 980, easing: 'gentle', staggerMs: 52,
    keyframes: [
      kf(0, 'translateY(0.28em) scale(1.08)', 0, 'blur(6px)'),
      kf(0.62, 'translateY(-0.03em) scale(0.99)', 1, 'blur(1px)'),
      kf(1, 'translateY(0) scale(1)', 1, 'blur(0px)'),
    ],
    params: timingParams({ durationMs: 980, staggerMs: 52, easing: 'gentle', extra: [toggle('bleed', 'Ink bleed', true)] }),
  }),
  item({
    id: 'magnetic-snap', name: 'Magnetic snap', group: 'Magnetic', tags: ['magnetic', 'snap', 'pull'],
    split: 'letter', durationMs: 820, easing: 'back-out', staggerMs: 20,
    keyframes: [
      kf(0, 'translateX(0.7em) translateY(-0.35em) scale(1.12)', 0),
      kf(0.58, 'translateX(-0.06em) translateY(0.03em) scale(0.98)', 1),
      kf(1, 'translateX(0) translateY(0) scale(1)', 1),
    ],
    params: timingParams({ durationMs: 820, staggerMs: 20, easing: 'back-out', extra: [range('pull', 'Pull', 0.3, 1.4, 0.05, 0.7)] }),
  }),
  item({
    id: 'fade-drop', name: 'Fade drop', group: 'Exits', tags: ['exit', 'fade', 'drop'],
    split: 'word', durationMs: 640, easing: 'quad-out', staggerMs: 36,
    keyframes: [
      kf(0, 'translateY(0)', 1),
      kf(1, 'translateY(0.7em)', 0),
    ],
    params: timingParams({ durationMs: 640, staggerMs: 36, easing: 'quad-out', extra: [dir] }),
  }),
  item({
    id: 'shutter-out', name: 'Shutter out', group: 'Exits', tags: ['exit', 'shutter', 'wipe'],
    split: 'line', durationMs: 620, easing: 'cubic-out', staggerMs: 50,
    keyframes: [
      kf(0, 'none', 1, 'none', 'inset(0 0 0 0)'),
      kf(1, 'none', 0.15, 'none', 'inset(50% 0 50% 0)'),
    ],
    params: timingParams({ durationMs: 620, staggerMs: 50, easing: 'cubic-out' }),
  }),
  item({
    id: 'scatter-out', name: 'Scatter out', group: 'Exits', tags: ['exit', 'scatter', 'letters'],
    split: 'letter', durationMs: 760, easing: 'quad-out', staggerMs: 18,
    keyframes: [
      kf(0, 'translateX(0) translateY(0) rotate(0deg) scale(1)', 1),
      kf(1, 'translateX(0.8em) translateY(-0.9em) rotate(18deg) scale(0.7)', 0),
    ],
    params: timingParams({ durationMs: 760, staggerMs: 18, easing: 'quad-out', extra: [range('spread', 'Spread', 0.4, 1.6, 0.05, 1)] }),
  }),
  item({
    id: 'wipe-out', name: 'Wipe out', group: 'Exits', tags: ['exit', 'wipe', 'broadcast'],
    split: 'whole', durationMs: 580, easing: 'expo-out', staggerMs: 0,
    keyframes: [
      kf(0, 'translateX(0)', 1, 'none', 'inset(0 0 0 0)'),
      kf(1, 'translateX(0.6em)', 0.2, 'none', 'inset(0 0 0 100%)'),
    ],
    params: timingParams({ durationMs: 580, staggerMs: 0, easing: 'expo-out', extra: [select('direction', 'Direction', DIRECTION_OPTIONS, 'right')] }),
  }),
]);
