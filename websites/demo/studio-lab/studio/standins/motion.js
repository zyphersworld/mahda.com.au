// STAND-IN for studio-lab/motion (Saoirse's Forge desk, PR #6). Same cue shape, presets,
// easings and target rules, kept small, so the studio works before that PR is merged. Once it
// is, modules.js uses Saoirse's createDirector instead and this file can be deleted.
//
// Cue: { target, preset: lift|reveal|settle|fade, startMs, durationMs, split?: none|words,
//        staggerMs?, easing?: gentle|cinematic|spring|linear }
// Targets are data-motion-id values on plain, non-interactive text elements.

const PRESETS = {
  lift: [{ opacity: 0, transform: 'translateY(.72em)' }, { opacity: 1, transform: 'translateY(0)' }],
  reveal: [{ clipPath: 'inset(0 100% 0 0)', opacity: 0.25 }, { clipPath: 'inset(0 0% 0 0)', opacity: 1 }],
  settle: [{ opacity: 0, transform: 'translateY(.4em) scale(.88)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }],
  fade: [{ opacity: 0 }, { opacity: 1 }],
};
const EASINGS = { gentle: 'cubic-bezier(.22,.61,.36,1)', cinematic: 'cubic-bezier(.16,1,.3,1)', spring: 'cubic-bezier(.34,1.56,.64,1)', linear: 'linear' };
const FOCUSABLE = '[href],button,input,select,textarea,summary,[tabindex],[contenteditable],[role="button"],[role="link"]';

export function createDirector(scope, cues, { reducedMotion = false, onUpdate = () => {} } = {}) {
  let records = [], length = 0, raf = 0, time = 0, playing = false, last = 0;
  const release = () => {
    cancelAnimationFrame(raf); playing = false;
    for (const r of records) { for (const a of r.anims) a.cancel(); if (r.original) r.el.replaceChildren(...r.original); }
    records = [];
  };
  const prepare = () => {
    if (records.length) return true;
    if (reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    length = 0;
    for (const cue of cues) {
      const el = scope.querySelector(`[data-motion-id="${CSS.escape(cue.target)}"]`);
      if (!el || el.matches(FOCUSABLE) || el.closest(FOCUSABLE) || el.childElementCount) continue;
      const r = { el, anims: [], original: null };
      let nodes = [el];
      if (cue.split === 'words') {
        r.original = [...el.childNodes];
        const full = document.createElement('span'); full.className = 'motion-sr-only'; full.textContent = el.textContent;
        const visual = document.createElement('span'); visual.setAttribute('aria-hidden', 'true');
        nodes = [];
        for (const part of el.textContent.match(/\s+|\S+/gu) || []) {
          if (!part.trim()) { visual.append(part); continue; }
          const w = document.createElement('span'); w.className = 'motion-word'; w.textContent = part; visual.append(w); nodes.push(w);
        }
        el.replaceChildren(full, visual);
      }
      nodes.forEach((n, i) => {
        const a = n.animate(PRESETS[cue.preset] || PRESETS.fade, { delay: cue.startMs + i * (cue.staggerMs || 0), duration: cue.durationMs, easing: EASINGS[cue.easing] || EASINGS.gentle, fill: 'both' });
        a.pause(); a.currentTime = 0; r.anims.push(a);
      });
      length = Math.max(length, cue.startMs + cue.durationMs + Math.max(0, nodes.length - 1) * (cue.staggerMs || 0));
      records.push(r);
    }
    return records.length > 0;
  };
  const set = (t) => { time = Math.min(length, Math.max(0, t)); for (const r of records) for (const a of r.anims) a.currentTime = time; onUpdate({ timeMs: time, durationMs: length }); };
  const tick = (now) => {
    if (!playing) return;
    set(time + (last ? now - last : 0)); last = now;
    if (time >= length) { release(); onUpdate({ state: 'complete', timeMs: length, durationMs: length }); return; }
    raf = requestAnimationFrame(tick);
  };
  return {
    play() { if (!prepare()) return false; if (time >= length) time = 0; playing = true; last = 0; raf = requestAnimationFrame(tick); return true; },
    pause() { playing = false; cancelAnimationFrame(raf); },
    seek(ms) { if (!prepare()) return; playing = false; cancelAnimationFrame(raf); set(ms); if (time >= length) release(); },
    reset: release,
    durationMs() {
      let d = 0;
      for (const c of cues) {
        const el = scope.querySelector(`[data-motion-id="${CSS.escape(c.target)}"]`);
        const words = c.split === 'words' && el ? (el.textContent.match(/\S+/gu) || []).length : 1;
        d = Math.max(d, c.startMs + c.durationMs + Math.max(0, words - 1) * (c.staggerMs || 0));
      }
      return d;
    },
    dispose: release,
  };
}
