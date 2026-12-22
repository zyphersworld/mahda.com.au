// Studio motion for the hub, from South West Sites (warrnambool-sites public/motion.js), tuned
// for the manuscript look. The masthead sets itself word by word, the plaques rise in one after
// another, and a leaf's paragraphs and lists ease in as they reach the screen. Pieces play again
// each time they come back into view. Nothing moves for visitors who ask for less motion, and
// without this script the page reads exactly as written.
(() => {
  const d = document, root = d.documentElement;
  if (!('IntersectionObserver' in window) || !window.matchMedia) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.classList.add('m-on');
  const setI = (el, name, v) => el.style.setProperty(name, String(v));

  // Wrap each word of the title in a span, keeping the rubric span as it is. Screen readers get
  // one plain copy; the split copy is hidden from them.
  function splitTitle(h1) {
    if (!h1 || h1.classList.contains('m-split')) return 0;
    let i = 0;
    const shown = h1.cloneNode(true);
    const walk = (node) => {
      for (const n of [...node.childNodes]) {
        if (n.nodeType === 1) { walk(n); continue; }
        if (n.nodeType !== 3 || !n.textContent.trim()) continue;
        const frag = d.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(part); return; }
          const s = d.createElement('span');
          s.className = 'm-w'; setI(s, '--i', i++); s.textContent = part;
          frag.append(s);
        });
        n.replaceWith(frag);
      }
    };
    walk(shown);
    if (!i || i > 12) return 0;
    const said = d.createElement('span');
    said.className = 'm-sr'; said.textContent = h1.textContent.replace(/\s+/g, ' ').trim();
    // Hidden inline too, so a visitor whose browser still holds an older mahda.css never sees the title twice.
    said.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap';
    const wrap = d.createElement('span');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.append(...shown.childNodes);
    h1.replaceChildren(said, wrap);
    h1.classList.add('m-split');
    return i;
  }

  function masthead() {
    const head = d.querySelector('header.masthead');
    if (!head) return;
    const words = splitTitle(head.querySelector('h1.title'));
    const after = 260 + words * 90;
    const order = [['.eyebrow', 0], ['.crest', 120], ['.subtitle', after], ['.pronounce', after + 140]];
    for (const [sel, ms] of order) {
      const el = head.querySelector(sel);
      if (el) { el.classList.add('m-follow'); setI(el, '--d', ms + 'ms'); }
    }
    const pieces = [...head.querySelectorAll('.m-follow, h1.title')];
    // Once the masthead has scrolled right away it rests; coming back plays it again.
    let gone = false;
    new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting && !gone) { gone = true; pieces.forEach((p) => p.classList.add('m-rest')); }
      else if (e.isIntersecting && gone) { gone = false; pieces.forEach((p) => p.classList.remove('m-rest')); }
    }), { threshold: 0 }).observe(head);
  }

  // Each piece comes in when it is a little way up the screen, and is reset only once it has gone
  // right off screen, so nothing fades while it can still be seen.
  const inView = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) e.target.classList.add('m-in');
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
  const offScreen = new IntersectionObserver((es) => {
    for (const e of es) if (!e.isIntersecting) e.target.classList.remove('m-in');
  }, { threshold: 0 });
  function reveal(list) {
    for (const el of list) {
      if (el.classList.contains('m-reveal')) continue;
      el.classList.add('m-reveal');
      inView.observe(el); offScreen.observe(el);
    }
  }

  function plaques() {
    const host = d.getElementById('plaques');
    if (!host) return;
    const run = () => {
      const ps = [...host.querySelectorAll('.plaque')];
      // Two columns or one: stagger by position so a row arrives left to right.
      ps.forEach((p, i) => setI(p, '--i', i % 4));
      reveal(ps);
    };
    new MutationObserver(run).observe(host, { childList: true });
    run();
  }

  function leaves() {
    const host = d.getElementById('leaf');
    if (!host) return;
    const run = () => {
      const body = host.querySelector('.leaf-body');
      if (!body) return;
      const picks = [];
      for (const el of body.children) {
        if (/^(UL|OL)$/.test(el.tagName) && el.children.length > 1 && el.children.length <= 24) {
          [...el.children].forEach((li, i) => { setI(li, '--i', Math.min(i, 8)); picks.push(li); });
        } else picks.push(el);
      }
      const links = host.querySelector('.leaf-links');
      if (links) picks.push(links);
      reveal(picks.slice(0, 120));
    };
    new MutationObserver(run).observe(host, { childList: true });
    run();
  }

  function start() {
    try { masthead(); plaques(); leaves(); }
    catch (e) { root.classList.remove('m-on'); } // never leave anything hidden
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
