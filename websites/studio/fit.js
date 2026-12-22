// Fit-to-frame text, the csspos idea (textFit) made responsive: the words grow or shrink
// until they fill their box, and refit whenever the box changes size.
const observers = new WeakMap();

export function fitText(el, { min = 12, max = 220 } = {}) {
  const box = el.parentElement || el;
  let lo = min, hi = max, best = min;
  el.style.fontSize = `${max}px`;
  if (!box.clientWidth || !box.clientHeight) return;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    el.style.fontSize = `${mid}px`;
    if (el.scrollWidth <= box.clientWidth + 1 && el.scrollHeight <= box.clientHeight + 1) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  el.style.fontSize = `${best}px`;
}

export function keepFitted(el, opts) {
  fitText(el, opts);
  if (observers.has(el) || typeof ResizeObserver === 'undefined') return;
  let pending = 0;
  const ro = new ResizeObserver(() => { cancelAnimationFrame(pending); pending = requestAnimationFrame(() => fitText(el, opts)); });
  ro.observe(el.parentElement || el);
  observers.set(el, ro);
}
