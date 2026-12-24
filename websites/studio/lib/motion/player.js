/**
 * Optional WAAPI player for compiled motion items. Seek with progress 0..1
 * so the same clip runs forwards and backwards. No GSAP. No load-time DOM.
 */
import { compileMotion } from './compile.js?v=110a354';

export function createMotionPlayer(node, item, options = {}) {
  if (!node || typeof node.animate !== 'function') throw new Error('Motion player needs an animatable node');
  const reduced = options.reducedMotion === true
    || (typeof options.matchMedia === 'function' && options.matchMedia('(prefers-reduced-motion: reduce)')?.matches);
  const compiled = compileMotion(item, options.values || {}, { reducedMotion: reduced });
  const animation = node.animate(compiled.keyframes, {
    duration: compiled.durationMs,
    easing: compiled.easing,
    fill: 'both',
  });
  animation.pause();
  animation.currentTime = 0;
  let progress = 0;
  const seek = (next) => {
    const p = Math.min(1, Math.max(0, Number(next) || 0));
    progress = p;
    animation.currentTime = p * compiled.durationMs;
    return progress;
  };
  return Object.freeze({
    compiled,
    play() { animation.play(); },
    pause() { animation.pause(); },
    seek,
    reverse() { animation.reverse(); },
    get progress() { return progress; },
    destroy() { animation.cancel(); },
  });
}
