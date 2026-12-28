// Fit-to-frame text, the csspos idea (textFit) made responsive: the words grow or shrink
// until they fill their box, and refit whenever the box changes size.
const observers = new WeakMap();
// A title is measured in the font it shows in, so each one is fitted again once a font finishes
// loading: measured in the fallback font, a wider display face would overflow its box.
const kept = new Map();
let watchingFonts = false;
function refitOnFonts() {
  if (watchingFonts || typeof document === 'undefined' || !document.fonts?.addEventListener) return;
  watchingFonts = true;
  document.fonts.addEventListener('loadingdone', () => {
    for (const [el, opts] of kept) { if (el.isConnected) fitText(el, opts); else kept.delete(el); }
  });
}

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
  kept.set(el, opts);
  refitOnFonts();
  if (observers.has(el) || typeof ResizeObserver === 'undefined') return;
  let pending = 0;
  const ro = new ResizeObserver(() => { cancelAnimationFrame(pending); pending = requestAnimationFrame(() => fitText(el, opts)); });
  ro.observe(el.parentElement || el);
  // The words' own size changes when a font swaps in, before the font set says it's done.
  if (el.parentElement) ro.observe(el);
  observers.set(el, ro);
}
