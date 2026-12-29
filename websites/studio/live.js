// What a visitor's page does once it is drawn: fit scaled symbols and shapes to their boxes,
// pick the motion cues that can play, and play each scene as it scrolls into view. The studio's
// preview and the published page (studio-lab/publish) both use these, so the two behave alike.

const all = (sel, scope) => [...scope.querySelectorAll(sel)];

// Cues the runtime can play here: up to four per target, and only where that target is on the
// page with words in it. An empty optional field (no eyebrow, say) must not stop the whole scene.
export function playableCues(scope, cues) {
  const seen = new Map();
  return cues.filter((c) => {
    if ((seen.get(c.target) || 0) >= 4) return false;
    const els = all('[data-motion-id]', scope).filter((e) => e.dataset.motionId === c.target);
    if (els.length !== 1) return false;
    if (!els[0].hasAttribute('data-motion-object') && !els[0].textContent.trim()) return false;
    seen.set(c.target, (seen.get(c.target) || 0) + 1);
    return true;
  });
}

// A symbol or shape set to cover or stretch is scaled to fill its box, measured once drawn.
export function fitScaled(root) {
  for (const el of all('.layer[data-fit="cover"], .layer[data-fit="stretch"]', root)) {
    const target = el.querySelector('.glyph, .shape-stage');
    if (!target) continue;
    target.classList.add('fit-scaled');
    target.style.setProperty('--fx', '1'); target.style.setProperty('--fy', '1');
    const keep = el.style.transform;
    el.style.transform = 'none';
    let cw, ch;
    if (target.classList.contains('glyph')) {
      const r = document.createRange();
      r.selectNodeContents(target);
      const b = r.getBoundingClientRect(), t = target.getBoundingClientRect();
      const k = target.offsetWidth ? t.width / target.offsetWidth : 1;
      cw = b.width / (k || 1); ch = b.height / (k || 1);
    } else {
      // A shape is drawn about twice its --s, which is 48% of the box's shorter side.
      cw = ch = Math.min(target.clientWidth, target.clientHeight) * 0.96;
    }
    el.style.transform = keep;
    const bw = el.clientWidth, bh = el.clientHeight;
    if (!cw || !ch || !bw || !bh) continue;
    const sx = bw / cw, sy = bh / ch;
    const fx = el.dataset.fit === 'stretch' ? sx : Math.max(sx, sy) / Math.min(sx, sy);
    const fy = el.dataset.fit === 'stretch' ? sy : fx;
    target.style.setProperty('--fx', String(+fx.toFixed(3)));
    target.style.setProperty('--fy', String(+fy.toFixed(3)));
  }
}

// Each scene plays when a quarter of it is in view, and again every time it comes back after
// going right out of view, scrolling up or down. firstTime() says whether a scene that hasn't
// left the view yet may play on its first sight. Returns a function that stops watching.
export function watchScenes(root, play, firstTime = () => true) {
  const out = new Set();
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const id = e.target.dataset.scene;
      if (!e.isIntersecting) { out.add(id); e.target.dataset.away = String(Number(e.target.dataset.away || 0) + 1); }
      else if (e.intersectionRatio >= 0.25 && (out.has(id) || (!e.target.dataset.plays && firstTime()))) {
        out.delete(id);
        // Counted here, so a check can see the scene was asked to play each time it came back.
        e.target.dataset.plays = String(Number(e.target.dataset.plays || 0) + 1);
        play(id);
      }
    }
  }, { threshold: [0, 0.25] });
  for (const el of all('[data-scene]', root)) io.observe(el);
  return () => io.disconnect();
}

// A scene's entrance (data-entrance, one of the motion library's scene entrances) plays once
// each time the scene comes into view. It leaves nothing behind, so the scene ends as drawn.
// Callers skip it when motion is turned down. Returns whether it played.
export function playEntrance(el, library, easings = {}) {
  const item = el?.dataset.entrance && (library || []).find((m) => m.id === el.dataset.entrance);
  if (!item || typeof el.animate !== 'function') return false;
  const ms = Number(el.dataset.entranceMs) || item.durationMs;
  el.getAnimations?.().filter((a) => a.id === 'entrance').forEach((a) => a.cancel());
  const a = el.animate(item.keyframes, { duration: ms, easing: easings[item.easing] || 'ease-out', fill: 'none' });
  a.id = 'entrance';
  return true;
}
