// The studio's one set of control parts, so every panel looks and works the same way:
// a slider with a typed readout and a reset, segmented keys, a switch, a swatch, a select,
// and "More", a section that opens in place and remembers whether it was open.
//
// Each control takes onLive (while dragging or typing: show the result, change nothing saved)
// and onCommit (once, when the drag or edit ends: one undo step). Labels are plain words.
// What's open is kept in the browser (localStorage), not in the .sing file.

const MORE_KEY = 'sws-studio-more';
let moreState = null;

function loadMore() {
  if (moreState) return moreState;
  try { moreState = JSON.parse(localStorage.getItem(MORE_KEY) || '{}') || {}; } catch { moreState = {}; }
  return moreState;
}

function saveMore() {
  try { localStorage.setItem(MORE_KEY, JSON.stringify(moreState)); } catch { /* private mode */ }
}

let uid = 0;
const nextId = (p) => `${p}-${++uid}`;

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('aria-') || k.startsWith('data-') || k === 'role' || k === 'for') e.setAttribute(k, v === true ? '' : String(v));
    else e[k] = v;
  }
  e.append(...kids.filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}

const decimals = (step) => (String(step).split('.')[1] || '').length;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// A heading for a group of controls: engraved, with a brass rule.
export function section(title, ...kids) {
  return el('section', { class: 'ctl-section' }, el('h4', { class: 'ctl-head', text: title }), ...kids);
}

// "More": opens in place; remembers open or shut by id across renders and visits.
export function more(id, title, ...kids) {
  const d = el('details', { class: 'ctl-more', 'data-more': id });
  d.open = Boolean(loadMore()[id]);
  const sum = el('summary', {}, el('span', { class: 'ctl-more-title', text: title }), el('span', { class: 'ctl-chev', 'aria-hidden': 'true' }));
  d.append(sum, el('div', { class: 'ctl-more-body' }, ...kids));
  // Kept as the click lands, not only on toggle (which fires later), so a redraw straight
  // after opening still finds it open.
  sum.addEventListener('click', () => { loadMore()[id] = !d.open; saveMore(); });
  d.addEventListener('toggle', () => { loadMore()[id] = d.open; saveMore(); });
  return d;
}

// A slider with a typed readout. The reset shows only when the value isn't the default.
// value null shows an empty readout with the word in empty (say "fit"); onReset, when given,
// runs in place of setting the default, and the reset shows whenever a value is set.
export function slider({ label, value, min, max, step = 1, unit = '', def, hint, empty, onReset, onLive, onCommit }) {
  const id = nextId('ctl');
  const dp = decimals(step);
  const fmt = (v) => Number(v).toFixed(dp);
  const unset = value === null || value === undefined || value === '';
  const start = !unset && Number.isFinite(Number(value)) ? Number(value) : (def ?? Math.round((min + max) / 2));
  const range = el('input', { type: 'range', id, min, max, step, value: start, class: 'ctl-range' });
  const read = el('input', { type: 'number', min, max, step, value: unset && empty ? '' : fmt(start), placeholder: empty || '', class: 'ctl-read', 'aria-label': `${label}${unit ? ` (${unit})` : ''}` });
  const reset = el('button', { type: 'button', class: 'ctl-reset', title: `Reset ${label.toLowerCase()}`, 'aria-label': `Reset ${label.toLowerCase()}`, text: '↺' });
  const wrap = el('div', { class: 'ctl ctl-slider' },
    el('div', { class: 'ctl-top' },
      el('label', { class: 'ctl-label', for: id, text: label }),
      el('span', { class: 'ctl-readout' }, read, unit ? el('span', { class: 'ctl-unit', text: unit, 'aria-hidden': 'true' }) : null),
      def !== undefined || onReset ? reset : null),
    range);
  if (hint) { range.setAttribute('aria-description', hint); wrap.title = hint; }
  const paint = (v) => {
    const p = max === min ? 0 : ((v - min) / (max - min)) * 100;
    range.style.setProperty('--fill', `${clamp(p, 0, 100)}%`);
    reset.hidden = onReset ? read.value === '' : (def === undefined || Number(fmt(v)) === Number(fmt(def)));
  };
  paint(start);
  if (unset && empty) wrap.classList.add('unset');
  let last = unset ? NaN : start;
  const live = (v) => { paint(v); onLive?.(v); };
  const done = (v) => { if (Number(fmt(v)) !== Number(fmt(last))) { last = v; onCommit?.(Number(fmt(v))); } };
  range.addEventListener('input', () => { const v = Number(range.value); read.value = fmt(v); live(v); });
  range.addEventListener('change', () => done(Number(range.value)));
  read.addEventListener('input', () => { const v = Number(read.value); if (read.value !== '' && Number.isFinite(v)) { range.value = String(clamp(v, min, max)); live(clamp(v, min, max)); } });
  read.addEventListener('change', () => {
    if (read.value === '' && onReset) { onReset(); return; }
    const v = clamp(Number(read.value) || 0, min, max);
    read.value = fmt(v); range.value = String(v); paint(v); done(v);
  });
  reset.addEventListener('click', () => {
    if (onReset) { read.value = ''; paint(Number(range.value)); onReset(); return; }
    range.value = String(def); read.value = fmt(def); live(def); done(def);
  });
  return wrap;
}

// A row of keys; one is pressed. options: [[value, label, title?]].
export function keys({ label, options, value, onChange, compact = false }) {
  const group = el('div', { class: `ctl-keys${compact ? ' compact' : ''}`, role: 'group', 'aria-label': label });
  for (const [v, l, title] of options) {
    const b = el('button', { type: 'button', class: 'ctl-key', text: l, title: title || undefined, 'aria-pressed': String(String(v) === String(value ?? '')) });
    if (title) b.setAttribute('aria-label', title);
    b.addEventListener('click', () => onChange(v));
    group.append(b);
  }
  return el('div', { class: 'ctl ctl-keys-row' }, el('span', { class: 'ctl-label', text: label, 'aria-hidden': 'true' }), group);
}

// Keys that each switch something on or off on their own (bold, italic, underline).
export function toggles({ label, items }) {
  const group = el('div', { class: 'ctl-keys compact', role: 'group', 'aria-label': label });
  for (const { label: l, title, on, onChange, style } of items) {
    const b = el('button', { type: 'button', class: 'ctl-key', text: l, title, 'aria-label': title, 'aria-pressed': String(Boolean(on)) });
    if (style) b.style.cssText = style;
    b.addEventListener('click', () => onChange(!on));
    group.append(b);
  }
  return el('div', { class: 'ctl ctl-keys-row' }, el('span', { class: 'ctl-label', text: label, 'aria-hidden': 'true' }), group);
}

// A switch with a lamp.
export function toggle({ label, value, onChange }) {
  const b = el('button', { type: 'button', role: 'switch', class: 'ctl-switch', 'aria-checked': String(Boolean(value)) },
    el('span', { class: 'ctl-lamp', 'aria-hidden': 'true' }), el('span', { text: label }));
  b.addEventListener('click', () => onChange(!value));
  return el('div', { class: 'ctl ctl-switch-row' }, b);
}

// A select. options: [[value, label]] or groups: [{ group, options: [[value, label]] }].
export function choose({ label, options, value, onChange }) {
  const id = nextId('ctl');
  const sel = el('select', { id, class: 'ctl-select' });
  const add = (parent, [v, l]) => parent.append(el('option', { value: String(v), text: l, selected: String(v) === String(value ?? '') }));
  for (const o of options) {
    if (Array.isArray(o)) add(sel, o);
    else { const g = el('optgroup', { label: o.group }); for (const x of o.options) add(g, x); sel.append(g); }
  }
  sel.addEventListener('change', () => onChange(sel.value));
  return el('div', { class: 'ctl ctl-choose' }, el('label', { class: 'ctl-label', for: id, text: label }), sel);
}

// A colour swatch in a bezel, with the hex as a readout. blank allowed when allowBlank.
export function swatch({ label, value, def, onCommit, allowBlank = false, blankLabel = 'Auto' }) {
  const id = nextId('ctl');
  const color = el('input', { type: 'color', id, class: 'ctl-color', value: /^#[0-9a-f]{6}$/i.test(value || '') ? value : (def || '#888888') });
  const hex = el('input', { type: 'text', class: 'ctl-read ctl-hex', value: value || '', placeholder: allowBlank ? blankLabel : '', maxLength: 7, 'aria-label': `${label} as a hex colour` });
  const put = (v) => { const c = String(v).trim(); if (!c && allowBlank) return onCommit(''); if (/^#[0-9a-f]{6}$/i.test(c)) onCommit(c.toLowerCase()); };
  color.addEventListener('change', () => { hex.value = color.value; put(color.value); });
  hex.addEventListener('change', () => put(hex.value));
  return el('div', { class: 'ctl ctl-swatch' }, el('label', { class: 'ctl-label', for: id, text: label }), el('span', { class: 'ctl-bezel' }, color), hex);
}

// Numbers in a compact grid (position and size). fields: [{ label, value, min, max, step, unit, onCommit }].
export function numbers({ label, fields }) {
  const box = el('div', { class: 'ctl ctl-numbers', role: 'group', 'aria-label': label });
  for (const f of fields) {
    const id = nextId('ctl');
    const input = el('input', { type: 'number', id, class: 'ctl-read', value: f.value, min: f.min, max: f.max, step: f.step ?? 1 });
    input.addEventListener('input', () => f.onLive?.(Number(input.value)));
    input.addEventListener('change', () => f.onCommit(Number(input.value)));
    box.append(el('label', { class: 'ctl-num', for: id }, el('span', { class: 'ctl-label', text: f.label }), el('span', { class: 'ctl-readout' }, input, f.unit ? el('span', { class: 'ctl-unit', text: f.unit, 'aria-hidden': 'true' }) : null)));
  }
  return box;
}

// Which of an item's params show first: the ones marked tier 'main', or with no marks at all,
// the first four. The rest go behind More, grouped by their group name.
export function splitParams(params = []) {
  const marked = params.some((p) => p.tier === 'main' || p.tier === 'more');
  const main = marked ? params.filter((p) => p.tier !== 'more') : params.slice(0, 4);
  const rest = params.filter((p) => !main.includes(p));
  const groups = new Map();
  for (const p of rest) { const g = p.group || ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); }
  return { main, more: [...groups].map(([group, list]) => ({ group, params: list })) };
}
