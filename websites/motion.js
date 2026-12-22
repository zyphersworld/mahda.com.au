// South West Sites motion: the hero heading rises word by word, sections ease in as they scroll
// into view, and a "cinematic" site opens with letterbox bars. No dependencies, nothing loaded
// from elsewhere. It does nothing for visitors who ask for less motion, or where the browser
// can't watch the page scroll, and the page reads the same without it.
// The look comes from <html data-motion="polished|lively|cinematic">; "calm" switches it off.
(() => {
  const d = document;
  const root = d.documentElement;
  const look = root.dataset.motion || 'polished';
  if (look === 'calm' || !('IntersectionObserver' in window)) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.classList.add('m-on');

  const setI = (el, name, v) => el.style.setProperty(name, String(v));

  function splitHeading(h1) {
    // Only plain text (with line breaks at most) is split; a heading with links or other markup
    // inside is left as it is.
    if (!h1 || [...h1.children].some((c) => c.tagName !== 'BR')) return 0;
    const lines = [];
    let cur = '';
    for (const n of h1.childNodes) {
      if (n.nodeType === 1) { lines.push(cur); cur = ''; } else cur += n.textContent;
    }
    lines.push(cur);
    const words = lines.map((l) => l.trim().split(/\s+/).filter(Boolean));
    const count = words.reduce((a, l) => a + l.length, 0);
    if (!count || count > 16) return 0;
    const said = d.createElement('span');
    said.className = 'm-sr';
    said.textContent = words.map((l) => l.join(' ')).join(' ');
    const shown = d.createElement('span');
    shown.setAttribute('aria-hidden', 'true');
    let i = 0;
    words.forEach((line, li) => {
      if (li) shown.append(d.createElement('br'));
      line.forEach((w, wi) => {
        if (wi) shown.append(' ');
        const s = d.createElement('span');
        s.className = 'm-w';
        setI(s, '--i', i++);
        s.textContent = w;
        shown.append(s);
      });
    });
    h1.replaceChildren(said, shown);
    h1.classList.add('m-split');
    return count;
  }

  function hero() {
    const h1 = d.querySelector('main h1') || d.querySelector('h1');
    if (!h1) return null;
    // The hero is the heading's own block: a .hero, or else just the box the heading sits in,
    // so a page whose heading shares a section with everything else still eases the rest in.
    const hero = h1.closest('.hero');
    const section = hero || h1.parentElement;
    const stage = hero || h1.closest('header, section') || section;
    const words = splitHeading(h1);
    // The words after the heading, and its buttons and side card, follow it in.
    const after = 160 + words * 70;
    // At most three blocks follow it in; on a long page the rest ease in on scroll instead.
    const isList = (el) => /^(UL|OL|DL)$/.test(el.tagName) || el.classList.contains('cards');
    const skip = [];
    let k = 0;
    for (let el = h1.nextElementSibling; el && k < 3 && !isList(el); el = el.nextElementSibling) {
      el.classList.add('m-follow');
      setI(el, '--d', `${after + k++ * 110}ms`);
      skip.push(el);
    }
    const prev = h1.previousElementSibling;
    if (prev) { prev.classList.add('m-follow'); setI(prev, '--d', '0ms'); skip.push(prev); }
    skip.push(h1);
    section.querySelectorAll('.hero-card, .card-float').forEach((el) => {
      el.classList.add('m-follow', 'm-from-side');
      setI(el, '--d', `${after + 180}ms`);
      skip.push(el);
    });
    if (look === 'cinematic') {
      const host = stage.querySelector('.hero-panel') || stage;
      if (getComputedStyle(host).position === 'static') host.classList.add('m-rel');
      for (const side of ['top', 'bottom']) {
        const bar = d.createElement('span');
        bar.className = `m-bar m-bar-${side}`;
        bar.setAttribute('aria-hidden', 'true');
        host.append(bar);
      }
    }
    if (hero) skip.push(hero);
    return skip;
  }

  function reveals(skip) {
    const picks = new Set();
    const scope = d.querySelector('main') || d.body;
    const out = (el) => skip.some((x) => x.contains(el)) || el.closest('nav, .site-header');
    scope.querySelectorAll('h2, h3').forEach((h) => { if (!out(h)) picks.add(h); });
    // Lists and grids come in one item after another.
    scope.querySelectorAll('ul, ol, dl, .cards, .grid').forEach((list) => {
      if (out(list)) return;
      const kids = [...list.children];
      if (kids.length < 2 || kids.length > 24) return;
      kids.forEach((k, i) => { setI(k, '--i', Math.min(i, 8)); picks.add(k); });
    });
    scope.querySelectorAll('figure, img').forEach((f) => { if (!out(f) && !f.closest('li')) picks.add(f); });
    const list = [...picks].slice(0, 160);
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('m-in');
        io.unobserve(e.target);
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    for (const el of list) {
      // Anything already on screen is shown at once rather than hidden for a frame.
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight * 0.92 && r.bottom > 0) { el.classList.add('m-reveal', 'm-in'); continue; }
      el.classList.add('m-reveal');
      io.observe(el);
    }
  }

  function start() {
    try {
      reveals(hero() || []);
    } catch (e) {
      // Never leave the page hidden: drop every motion class and show it as written.
      root.classList.remove('m-on');
    }
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
