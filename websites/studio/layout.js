// The studio's room: the page preview drawn at its real width and scaled to fit the stage,
// drawers that resize and fold away, and a timeline that does the same. Sizes are kept in the
// browser (localStorage), not in the .sing file, because they belong to the person, not the site.

const KEY = 'sws-studio-layout';
const PAGE_W = { desktop: 1280, phone: 375 };
// The screen each preview stands for: a 16:10 laptop, and a common phone. Best fit shows one
// screenful at that shape, and the page scrolls inside it like the real thing.
const VIEW_H = { desktop: 800, phone: 812 };
const LIMITS = { left: [160, 420], right: [240, 520], timeline: [96, 640] };
// The timeline starts at about a fifth of the window's height, so a laptop screen keeps most of
// its room for the page. On a short window (800 px or less, such as a 1366x768 laptop) it starts
// folded to its thin bar, and opens with one click; the person's own choice is kept after that.
const SHORT = (globalThis.innerHeight || 900) <= 800;
const DEFAULTS = { left: 240, right: 320, timeline: Math.round(Math.max(110, Math.min(220, (globalThis.innerHeight || 900) * 0.2))), leftOpen: true, rightOpen: true, timelineOpen: !SHORT, zoom: 'fit', v: 3 };

const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(v)));

function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* start fresh */ }
  // Before best fit existed every studio saved Fit width as its zoom; start those on best fit once.
  if (!saved.v || saved.v < 2) delete saved.zoom;
  // Before version 3 the timeline was saved open whether or not anyone chose it; a short window
  // starts it folded once.
  if (!saved.v || saved.v < 3) delete saved.timelineOpen;
  saved.v = 3;
  return { ...DEFAULTS, ...saved };
}

export function initLayout({ getDevice, onChange = () => {} } = {}) {
  const prefs = load();
  const body = document.body;
  const root = document.documentElement;
  const stage = $('#stage');
  const frame = $('.frame', stage);
  const page = $('.page', stage);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };

  // In a narrow window (1100 px or less, such as a viewer panel or a small laptop) the scenes
  // drawer floats over the stage's left side instead of taking a column, so the stage always
  // comes first. It starts shut there and its open or shut state isn't saved, so the wide
  // layout keeps the person's own choice.
  const narrowQ = globalThis.matchMedia ? matchMedia('(max-width: 1100px)') : { matches: false, addEventListener() {} };
  let floatOpen = false;
  const floating = () => narrowQ.matches && body.dataset.mode === 'director';
  const isOpen = (which) => (which === 'left' && narrowQ.matches ? floatOpen : prefs[`${which}Open`]);

  // ---------- drawers and timeline ----------
  function apply() {
    root.style.setProperty('--left-w', `${isOpen('left') ? prefs.left : 0}px`);
    root.style.setProperty('--right-w', `${prefs.rightOpen ? prefs.right : 0}px`);
    root.style.setProperty('--tl-h', `${prefs.timelineOpen ? prefs.timeline : 0}px`);
    body.dataset.left = isOpen('left') ? 'open' : 'closed';
    body.dataset.narrow = narrowQ.matches ? 'on' : 'off';
    body.dataset.right = prefs.rightOpen ? 'open' : 'closed';
    body.dataset.timeline = prefs.timelineOpen ? 'open' : 'closed';
    for (const b of document.querySelectorAll('[data-fold]')) {
      const which = b.dataset.fold;
      const open = isOpen(which);
      b.setAttribute('aria-expanded', String(open));
      b.title = b.dataset[open ? 'hide' : 'show'];
      b.setAttribute('aria-label', b.title);
    }
    for (const s of document.querySelectorAll('[data-resize]')) {
      const which = s.dataset.resize;
      s.setAttribute('aria-valuenow', String(isOpen(which) ? prefs[which] : 0));
      s.setAttribute('aria-valuemin', '0');
      s.setAttribute('aria-valuemax', String(LIMITS[which][1]));
    }
  }

  function fold(which, open = !isOpen(which)) {
    if (which === 'left' && narrowQ.matches) {
      floatOpen = open;
      apply();
      onChange();
      return;
    }
    prefs[`${which}Open`] = open;
    apply();
    save();
    onChange();
  }

  for (const b of document.querySelectorAll('[data-fold]')) {
    b.addEventListener('click', () => {
      const which = b.dataset.fold;
      fold(which);
      // A floating drawer takes the focus when it opens and gives it back when it shuts.
      if (which === 'left' && floating()) {
        const to = floatOpen ? $('#drawer-left .drawer-close') : $('.split-left .fold');
        if (to) to.focus();
      }
    });
  }
  const closer = $('#drawer-left .drawer-close');
  if (closer) closer.addEventListener('click', () => { fold('left', false); const back = $('.split-left .fold'); if (back) back.focus(); });
  // Esc shuts a floating drawer (preview has its own Esc, and a dialog comes first).
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !floating() || !floatOpen || body.dataset.preview === 'on' || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    fold('left', false);
    const back = $('.split-left .fold');
    if (back) back.focus();
  });
  narrowQ.addEventListener('change', () => { floatOpen = false; apply(); onChange(); });

  // A splitter: drag it, or focus it and use the arrow keys; Enter folds the drawer.
  for (const s of document.querySelectorAll('[data-resize]')) {
    const which = s.dataset.resize;
    const vertical = which === 'timeline';
    // Moving right widens the left drawer and narrows the right one; moving up raises the timeline.
    const sign = which === 'left' ? 1 : -1;
    s.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      s.setPointerCapture(e.pointerId);
      body.classList.add('resizing');
      const start = vertical ? e.clientY : e.clientX;
      const from = isOpen(which) ? prefs[which] : 0;
      const move = (ev) => {
        const delta = ((vertical ? ev.clientY : ev.clientX) - start) * sign;
        const want = from + delta;
        // Pull it nearly shut and it folds away; pull it out again and it opens.
        if (want < LIMITS[which][0] * 0.5) prefs[`${which}Open`] = false;
        else { prefs[`${which}Open`] = true; prefs[which] = clamp(want, LIMITS[which]); }
        apply();
      };
      const up = () => {
        s.removeEventListener('pointermove', move);
        s.removeEventListener('pointerup', up);
        s.removeEventListener('pointercancel', up);
        body.classList.remove('resizing');
        save();
        onChange();
      };
      s.addEventListener('pointermove', move);
      s.addEventListener('pointerup', up);
      s.addEventListener('pointercancel', up);
    });
    s.addEventListener('dblclick', () => fold(which));
    s.addEventListener('keydown', (e) => {
      const keys = vertical ? { ArrowUp: 1, ArrowDown: -1 } : { ArrowRight: sign, ArrowLeft: -sign };
      if (keys[e.key] !== undefined) {
        e.preventDefault();
        prefs[`${which}Open`] = true;
        prefs[which] = clamp(prefs[which] + keys[e.key] * (e.shiftKey ? 64 : 16), LIMITS[which]);
        apply(); save(); onChange();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fold(which);
      }
    });
  }

  // ---------- the scaled page ----------
  // The page is laid out at a real screen width (1280 px, or 375 px for Phone) and scaled down
  // to the stage, so the client sees the whole design as visitors will, not a squashed one.
  let raf = 0;
  function fit() {
    raf = 0;
    const device = getDevice();
    // Preview: the page at the window's own width and full size, as a visitor gets it. On a wide
    // screen, Phone shows a phone-wide column.
    if (body.dataset.preview === 'on') {
      const narrow = device === 'phone' && stage.clientWidth > PAGE_W.phone + 40;
      frame.style.width = narrow ? `${PAGE_W.phone}px` : '100%';
      frame.style.height = '100%';
      frame.style.setProperty('--s', '1');
      page.style.width = `${frame.clientWidth}px`;
      return;
    }
    const w = PAGE_W[device] || PAGE_W.desktop;
    const cs = window.getComputedStyle(stage);
    const border = device === 'phone' ? 16 : 0;
    const roomW = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - border;
    const note = $('#motion-off');
    let roomH = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - border - (note && !note.hidden ? note.offsetHeight + 8 : 0);
    // On a narrow screen the whole studio scrolls and the stage has no height of its own.
    if (roomH < 240) roomH = Math.round((window.innerHeight || 800) * 0.78);
    const pageH = page.scrollHeight || 1;
    const fitMode = prefs.zoom === 'fit';
    stage.dataset.zoom = prefs.zoom;
    // In best fit the frame scrolls; room for its scrollbar comes off the page's width.
    const bar = fitMode ? Math.max(0, frame.offsetWidth - frame.clientWidth - border) : 0;
    const viewH = VIEW_H[device] || VIEW_H.desktop;
    let s = Math.min(1, (roomW - bar) / w);
    if (fitMode) s = Math.min(s, roomH / viewH);
    else if (prefs.zoom === 'page') s = Math.min(s, roomH / pageH);
    else if (prefs.zoom === 'actual') s = 1;
    s = Math.max(0.05, s);
    page.style.width = `${w}px`;
    frame.style.setProperty('--s', s.toFixed(4));
    frame.style.width = `${Math.round(w * s) + border + bar}px`;
    frame.style.height = `${Math.round((fitMode ? Math.min(pageH, viewH) : pageH) * s) + border}px`;
    const out = $('#zoom-level');
    if (out) out.textContent = `${Math.round(s * 100)}%`;
  }
  const refit = () => { if (!raf) raf = requestAnimationFrame(fit); };
  new ResizeObserver(refit).observe(stage);
  new ResizeObserver(refit).observe(page);

  // A change of device or zoom glides to the new size; the stage resizing follows every frame.
  function glide() {
    if (reduced.matches) return;
    frame.classList.add('gliding');
    clearTimeout(glide.t);
    glide.t = setTimeout(() => frame.classList.remove('gliding'), 400);
  }

  const zoom = $('#zoom');
  if (zoom) {
    zoom.value = prefs.zoom;
    zoom.addEventListener('change', () => { prefs.zoom = zoom.value; save(); glide(); fit(); });
  }

  apply();
  fit();
  return {
    refit: (smooth) => { if (smooth) glide(); refit(); },
    scale: () => Number(frame.style.getPropertyValue('--s')) || 1,
    fold,
  };
}
